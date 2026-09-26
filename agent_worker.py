"""Trusted SDK worker. Linux restrictions apply to it and every model tool child."""
from __future__ import annotations

import json
import os
import sys
import traceback
from pathlib import Path

from openai_codex import ApprovalMode, Codex, CodexConfig, Sandbox
from agent_isolation import enforce_landlock
from agent_transport import run_with_transport_recovery
from main import _codex_config


def worker() -> None:
    request = json.loads(sys.stdin.readline())
    workspace = Path(request["workspace"])
    runtime = workspace / ".runtime"
    codex_home = runtime / "codex"
    temporary = runtime / "tmp"
    codex_home.mkdir(parents=True)
    temporary.mkdir()
    os.environ["CODEX_HOME"] = str(codex_home)
    os.environ["TMPDIR"] = str(temporary)
    for variable in ("ARCBENCH_OUTPUT_DIR", "ARCBENCH_PROJECT_DIR", "ARCBENCH_TEMPLATE_DIR"):
        os.environ[variable] = str(workspace)
    os.environ["ARCBENCH_TRACEABILITY_DIR"] = ".arc/traceability"
    os.environ["ARCBENCH_RUNNER_EVENTS_PATH"] = ".arc/runner-events.jsonl"
    enforce_landlock(workspace, [Path(path) for path in request["dependency_roots"]])
    # Verify the kernel blocks real filesystem reads before making any model call.
    try:
        Path(__file__).read_bytes()
    except PermissionError:
        pass
    else:
        raise RuntimeError("Kernel isolation self-test failed: worker source is readable")
    with Codex(config=_codex_config(CodexConfig)) as codex:
        key = os.environ.get("OPENAI_API_KEY", "").strip()
        if key:
            codex.login_api_key(key)
        thread = codex.thread_start(cwd=str(workspace), sandbox=Sandbox.full_access,
            approval_mode=ApprovalMode.deny_all, model=request["model"],
            developer_instructions=request["instructions"])
        print(json.dumps({"ready": True, "isolation": "landlock"}), flush=True)
        for line in sys.stdin:
            request = json.loads(line)
            if request["action"] == "close":
                return
            result = run_with_transport_recovery(thread, request["prompt"])
            usage = result.usage.total.model_dump(by_alias=True) if getattr(result, "usage", None) else None
            print(json.dumps({"error": str(result.error) if result.error else None,
                "final_response": result.final_response, "duration_ms": result.duration_ms,
                "usage": usage}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        worker()
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        print(json.dumps({"worker_error": f"{type(error).__name__}: {error}"}), flush=True)
        sys.exit(1)
