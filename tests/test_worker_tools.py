"""Exercise native SDK dynamic tools against a local, deterministic Responses stub."""
from __future__ import annotations

import importlib.util
import json
import subprocess
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from agent_isolation import IsolatedAgent, prepare_agent_workspace


@unittest.skipUnless(importlib.util.find_spec("openai_codex"), "SDK is not installed")
class NativeToolIntegrationTests(unittest.TestCase):
    def test_real_worker_calls_review_tool_and_returns_handoff(self):
        requests = []
        mode = {"emit_tool": True}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                requests.append(body)
                number = len(requests)
                is_tool = mode["emit_tool"]
                mode["emit_tool"] = False
                if is_tool:
                    item = {"type": "function_call", "id": f"fc_review_{number}", "call_id": f"call_review_{number}",
                            "name": "request_test_review", "arguments": json.dumps({
                                "reason": "node=REQ-1 scenario=REQ-1-SCN-1: Test URL contradicts frozen runtime", "evidence": ["5173 vs 3000"]}),
                            "status": "completed"}
                else:
                    item = {"type": "message", "id": "msg_done", "role": "assistant", "status": "completed",
                            "content": [{"type": "output_text", "text": "Awaiting requested review", "annotations": []}]}
                response = {"id": f"resp_{number}", "object": "response", "status": "completed", "output": [item],
                            "usage": {"input_tokens": 10, "output_tokens": 5, "total_tokens": 15,
                                      "input_tokens_details": {"cached_tokens": 0}}}
                events = [
                    {"type": "response.created", "response": {**response, "status": "in_progress", "output": []}},
                    {"type": "response.output_item.added", "output_index": 0,
                     "item": {**item, "status": "in_progress", **({"arguments": ""} if is_tool else {})}},
                    {"type": "response.output_item.done", "output_index": 0, "item": item},
                    {"type": "response.completed", "response": response},
                ]
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                try:
                    for event in events:
                        self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass  # Expected when the accepted tool interrupts its turn.

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.daemon_threads = True
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        try:
            with tempfile.TemporaryDirectory() as directory:
                original = Path(directory) / "original"
                original.mkdir()
                requirements = Path(directory) / "requirements"
                requirements.mkdir()
                for args in (("init", "-q"), ("config", "user.name", "Test"),
                             ("config", "user.email", "test@localhost"), ("commit", "--allow-empty", "-qm", "baseline")):
                    subprocess.run(["git", *args], cwd=original, check=True)
                workspace = prepare_agent_workspace(original, requirements, "implement", set())
                with patch.dict("os.environ", {"OPENAI_BASE_URL": f"http://127.0.0.1:{server.server_port}/v1",
                        "OPENAI_API_KEY": "local-stub-not-a-real-key", "ARCBENCH_MODEL_TRANSPORT_RETRIES": "0"}):
                    agent = IsolatedAgent(workspace, original, requirements, "implement", set(), "deepseek-v4-flash",
                                          "For this local integration test, call request_test_review, then stop.")
                try:
                    with ThreadPoolExecutor(max_workers=1) as executor:
                        future = executor.submit(agent.run, "Request test review now.")
                        try:
                            result = future.result(timeout=20)
                        finally:
                            if not future.done():
                                agent.abort()
                    self.assertIsNone(result.error)
                    self.assertEqual(result.test_review_request["reason"], "node=REQ-1 scenario=REQ-1-SCN-1: Test URL contradicts frozen runtime")
                    self.assertIn("request_test_review", json.dumps(requests[0]["tools"]))
                    # A later implementation turn on the same SDK thread may request review again.
                    mode["emit_tool"] = True
                    with ThreadPoolExecutor(max_workers=1) as executor:
                        future = executor.submit(agent.run, "Request another review on this later turn.")
                        try:
                            final_result = future.result(timeout=20)
                        finally:
                            if not future.done():
                                agent.abort()
                    self.assertIsNone(final_result.error)
                    self.assertEqual(final_result.test_review_request["reason"],
                                     "node=REQ-1 scenario=REQ-1-SCN-1: Test URL contradicts frozen runtime")
                finally:
                    agent.close()
        finally:
            server.shutdown()
            server.server_close()
            serving.join(timeout=5)


if __name__ == "__main__":
    unittest.main()
