"""A native Codex dynamic tool for bounded, runner-owned test reviews."""
from __future__ import annotations

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from types import SimpleNamespace
from typing import Any
from agent_transport import _safe_error_summary

REVIEW_TOOL_NAME = "request_test_review"
REQUIREMENT_TOOL_NAME = "read_requirement_node"
REVIEW_TOOL = {
    "type": "function",
    "name": REVIEW_TOOL_NAME,
    "description": (
        "Request independent test review for the current leaf when a test appears "
        "to contradict its scenario or the frozen test runtime contract. Include concrete evidence. "
        "This ends the current implementation turn. The runner tracks the four counted turns; "
        "only a first-turn request before any gate is free. Review may be requested again on a "
        "later implementation turn, but a request on the final counted turn exits without "
        "running the reviewer. Never edit protected tests yourself."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "reason": {"type": "string", "minLength": 1, "maxLength": 2000},
            "evidence": {"type": "array", "items": {"type": "string", "maxLength": 4000}, "maxItems": 10},
        },
        "required": ["reason", "evidence"],
        "additionalProperties": False,
    },
}
REQUIREMENT_TOOL = {
    "type": "function",
    "name": REQUIREMENT_TOOL_NAME,
    "description": (
        "Read one authorized requirement node for test review. Omit node_id to list available "
        "current and previously completed nodes with their test and optional seed paths; provide node_id to "
        "receive that node's authoritative YAML. Future nodes are unavailable."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {"node_id": {"type": "string", "minLength": 1}},
        "required": [],
        "additionalProperties": False,
    },
}


class TestReviewControl:
    def __init__(self, role: str, requirement_nodes: dict[str, dict[str, Any]] | None = None):
        self.role = role
        self.requirement_nodes = requirement_nodes or {}
        self.thread_id: str | None = None
        self.enabled = False
        self.request: dict[str, Any] | None = None
        self.requested = Event()

    def begin_turn(self, allowed: bool) -> None:
        self.enabled = self.role == "implement" and allowed
        self.request = None
        self.requested.clear()

    @staticmethod
    def response(success: bool, **details: Any) -> dict[str, Any]:
        return {"success": success, "contentItems": [{"type": "inputText", "text": json.dumps(details)}]}

    def __call__(self, method: str, params: dict[str, Any] | None) -> dict[str, Any]:
        if method in {"item/commandExecution/requestApproval", "item/fileChange/requestApproval"}:
            return {"decision": "decline"}
        if method != "item/tool/call":
            return {}
        params = params or {}
        if params.get("tool") == REQUIREMENT_TOOL_NAME:
            if self.role != "test-review" or params.get("threadId") != self.thread_id:
                return self.response(False, error="Requirement reader is unavailable for this role or thread")
            arguments = params.get("arguments")
            if not isinstance(arguments, dict) or set(arguments) - {"node_id"}:
                return self.response(False, error="Expected optional node_id only")
            if "node_id" not in arguments:
                return self.response(True, available_nodes=[
                    {"id": node_id, "name": node["name"], "test_files": node["test_files"],
                     "seed_files": node.get("seed_files", [])}
                    for node_id, node in self.requirement_nodes.items()
                ])
            node_id = arguments["node_id"]
            if not isinstance(node_id, str) or node_id not in self.requirement_nodes:
                return self.response(False, error="Requirement node is not authorized")
            node = self.requirement_nodes[node_id]
            print(f"[codex][test-review] read_requirement_node={node_id}", file=sys.stderr, flush=True)
            return self.response(True, node_id=node_id, yaml=node["yaml"],
                                 test_files=node["test_files"], seed_files=node.get("seed_files", []),
                                 scenario_tests=node.get("scenario_tests", []))
        if params.get("tool") != REVIEW_TOOL_NAME or params.get("threadId") != self.thread_id:
            return self.response(False, error="Unknown tool or wrong thread")
        if self.request is not None:
            return self.response(True, accepted=True, already_requested=True)
        if not self.enabled:
            return self.response(False, error="Test review is unavailable for this role or commit phase")
        arguments = params.get("arguments")
        if not isinstance(arguments, dict) or set(arguments) != {"reason", "evidence"}:
            return self.response(False, error="Expected reason and evidence only")
        reason, evidence = arguments["reason"], arguments["evidence"]
        if (not isinstance(reason, str) or not reason.strip() or len(reason) > 2000
                or not isinstance(evidence, list) or len(evidence) > 10
                or any(not isinstance(item, str) or len(item) > 4000 for item in evidence)
                or not isinstance(params.get("turnId"), str) or not params["turnId"]):
            return self.response(False, error="Invalid review reason, evidence or turn ID")
        self.request = {"reason": reason.strip(), "evidence": evidence, "turn_id": params["turnId"]}
        self.enabled = False
        print(f"[codex][test-review-request] thread={self.thread_id} "
              f"reason={json.dumps(reason.strip())} evidence={json.dumps(evidence)}", file=sys.stderr, flush=True)
        self.requested.set()
        return self.response(True, accepted=True,
                             instruction="Stop work now; the runner will review only if a counted opportunity remains")


def run_reviewable_turn(thread: Any, client: Any, control: TestReviewControl, prompt: str, run: Any) -> Any:
    """Handle tool requests without calling RPC synchronously inside its reader callback."""
    class ReviewableThread:
        id = thread.id

        def run(self, text: str) -> Any:
            started = time.monotonic()
            try:
                result = thread.run(text)
            except Exception as error:
                if control.request is None:
                    raise
                # A handoff already accepted by the runner must not trigger connection recovery
                # and accidentally resume implementation before the review has happened.
                print(f"[codex][review-warning] Turn ended after an accepted review request: "
                      f"{type(error).__name__}: {_safe_error_summary(error)}", file=sys.stderr, flush=True)
                return SimpleNamespace(error=None, final_response=None,
                                       duration_ms=round((time.monotonic() - started) * 1000), usage=None)
            status = getattr(result, "status", None)
            if control.request is not None and getattr(status, "value", status) == "interrupted":
                # A deliberate handoff is not a transport failure and must not resume this task.
                return SimpleNamespace(error=None, final_response=getattr(result, "final_response", None),
                    duration_ms=getattr(result, "duration_ms", None), usage=getattr(result, "usage", None))
            return result

    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="implementation-turn") as executor:
        future = executor.submit(run, ReviewableThread(), prompt)
        interrupted = False
        while not future.done():
            if control.requested.wait(timeout=0.1) and not interrupted:
                interrupted = True
                try:
                    client.turn_interrupt(thread.id, control.request["turn_id"])
                except Exception as error:
                    # A naturally completed turn may race the interruption; no extra turn is started.
                    print(f"[codex][review-warning] Could not interrupt requested review turn: "
                          f"{type(error).__name__}: {_safe_error_summary(error)}", file=sys.stderr, flush=True)
            if interrupted:
                return future.result()
        return future.result()
