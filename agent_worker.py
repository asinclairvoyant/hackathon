"""Trusted SDK worker. Linux restrictions apply to it and every model tool child."""
from __future__ import annotations

import json
import os
import sys
import traceback
from pathlib import Path

from openai_codex import CodexConfig, Thread
from openai_codex.client import CodexClient
from agent_isolation import enforce_landlock, verify_linked_dependencies
from agent_review import REQUIREMENT_TOOL, REVIEW_TOOL, TestReviewControl, run_reviewable_turn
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
    if request["role"] == "test":
        os.environ["ARCBENCH_TEMPLATE_DIR"] = str(workspace / ".runtime/template")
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
    verified_dependencies = verify_linked_dependencies(workspace, request["role"])
    print(f"[codex][dependency-access] role={request['role']} "
          f"verified_links={json.dumps(verified_dependencies, sort_keys=True)}", file=sys.stderr, flush=True)
    control = TestReviewControl(request["role"], request.get("requirement_nodes"))
    with CodexClient(config=_codex_config(CodexConfig), approval_handler=control) as codex:
        codex.initialize()
        key = os.environ.get("OPENAI_API_KEY", "").strip()
        if key:
            codex.account_login_start({"type": "apiKey", "apiKey": key})
        params = {"cwd": str(workspace), "sandbox": "danger-full-access", "approvalPolicy": "never",
                  "model": request["model"], "developerInstructions": request["instructions"]}
        if request["role"] == "implement":
            params["dynamicTools"] = [REVIEW_TOOL]
        elif request["role"] == "test-review":
            params["dynamicTools"] = [REQUIREMENT_TOOL]
        started = codex.thread_start(params)
        thread = Thread(codex, started.thread.id)
        control.thread_id = thread.id
        print(json.dumps({"ready": True, "isolation": "landlock"}), flush=True)
        for line in sys.stdin:
            request = json.loads(line)
            if request["action"] == "close":
                return
            control.begin_turn(request.get("review_allowed", False))
            result = run_reviewable_turn(thread, codex, control, request["prompt"], run_with_transport_recovery)
            usage = result.usage.total.model_dump(by_alias=True) if getattr(result, "usage", None) else None
            print(json.dumps({"error": str(result.error) if result.error else None,
                "final_response": result.final_response, "duration_ms": result.duration_ms,
                "usage": usage, "test_review_request": control.request}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        worker()
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        print(json.dumps({"worker_error": f"{type(error).__name__}: {error}"}), flush=True)
        sys.exit(1)
