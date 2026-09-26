"""Container-side observer; no model or orchestration substitutions."""
from datetime import datetime, timezone
import importlib.metadata
import json
import os
from pathlib import Path
import subprocess
import sys
import time

root = Path("/workspace")
output = root / "template"
output.mkdir(exist_ok=True)
env = dict(os.environ)
Path(env["HOME"]).mkdir(parents=True, exist_ok=True)
env.update(ARCBENCH_OUTPUT_DIR=str(output), ARCBENCH_PROJECT_DIR=str(output),
    ARCBENCH_TEMPLATE_DIR=str(output), ARCBENCH_RUNNER_EVENTS_PATH=".arc/runner-events.jsonl",
    ARCBENCH_TRACEABILITY_DIR=".arc/traceability", PYTHONUNBUFFERED="1")
metadata = {"model": env.get("MODEL"), "python": sys.version,
    "sdk": importlib.metadata.version("openai-codex"),
    "node": subprocess.check_output(["node", "--version"], text=True).strip(),
    "npm": subprocess.check_output(["npm", "--version"], text=True).strip()}
(root / "environment.json").write_text(json.dumps(metadata, indent=2) + "\n")
started_at = datetime.now(timezone.utc).isoformat()
start = time.monotonic()
process = subprocess.Popen([sys.executable, "-u", str(root / "submission/main.py"),
    "/requirements", "--output-dir", str(output), "--type", "web"],
    cwd=root / "submission", env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
with (root / "agent.log").open("w", buffering=1) as log, (root / "events.jsonl").open("w", buffering=1) as events:
    for line in process.stdout:
        log.write(line)
        events.write(json.dumps({"elapsed_seconds": round(time.monotonic() - start, 3),
            "time": datetime.now(timezone.utc).isoformat(), "line": line.rstrip("\n")}, ensure_ascii=False) + "\n")
        print(line, end="", flush=True)
code = process.wait()
result = {"status": "completed" if code == 0 else "failed", "exit_code": code,
    "started_at": started_at, "finished_at": datetime.now(timezone.utc).isoformat(),
    "duration_seconds": round(time.monotonic() - start, 3)}
(root / "agent-execution.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps(result), flush=True)
sys.exit(code)
