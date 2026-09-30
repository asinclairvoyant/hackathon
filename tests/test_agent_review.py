from __future__ import annotations

import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from agent_review import REVIEW_TOOL_NAME, TestReviewControl, run_reviewable_turn
from agent_transport import run_with_transport_recovery


class ReviewToolTests(unittest.TestCase):
    def control(self, role="implement"):
        control = TestReviewControl(role)
        control.thread_id = "thread"
        control.begin_turn(True)
        return control

    def call(self, control, **kwargs):
        params = {"tool": REVIEW_TOOL_NAME, "threadId": "thread", "turnId": "turn",
                  "arguments": {"reason": "node=REQ-1 scenario=REQ-1-SCN-1: Absolute URL contradicts the config", "evidence": ["5173 vs 3000"]}}
        params.update(kwargs)
        return control("item/tool/call", params)

    def test_request_is_idempotent_per_turn_and_reusable_on_later_turns(self):
        control = self.control()
        self.assertTrue(self.call(control)["success"])
        initial = control.request
        self.assertTrue(control.requested.is_set())
        self.assertTrue(self.call(control)["success"])
        self.assertIs(control.request, initial)
        control.begin_turn(True)
        self.assertTrue(self.call(control)["success"])
        self.assertIsNot(control.request, initial)
        control.begin_turn(False)
        self.assertFalse(self.call(control)["success"])
        self.assertIsNone(control.request)

    def test_wrong_role_thread_tool_and_bad_arguments_cannot_request_review(self):
        for role in ("test", "test-review"):
            self.assertFalse(self.call(self.control(role))["success"])
        for override in ({"threadId": "other"}, {"tool": "other"}, {"turnId": ""},
                         {"arguments": {"reason": "", "evidence": []}},
                         {"arguments": {"reason": "reason", "evidence": []}},
                         {"arguments": {"reason": "reason", "evidence": "not a list"}},
                         {"arguments": {"reason": "reason", "evidence": [], "extra": True}}):
            control = self.control()
            self.assertFalse(self.call(control, **override)["success"])
            self.assertFalse(control.requested.is_set())

    def test_commit_phase_denies_review(self):
        control = self.control()
        control.begin_turn(False)
        self.assertFalse(self.call(control)["success"])

    def test_other_approvals_are_never_granted(self):
        control = self.control()
        self.assertEqual(control("item/fileChange/requestApproval", {}), {"decision": "decline"})
        self.assertEqual(control("item/commandExecution/requestApproval", {}), {"decision": "decline"})

    def test_reviewer_has_no_native_requirement_reader(self):
        control = TestReviewControl("test-review")
        control.thread_id = "thread"
        control.begin_turn(False)
        self.assertFalse(control("item/tool/call", {"tool": "read_requirement_node",
            "threadId": "thread", "arguments": {"node_id": "OLD"}})["success"])

    def test_tool_handoff_interrupts_turn_without_transport_recovery(self):
        control = self.control()
        stopped = threading.Event()
        calls = []

        def run(text):
            calls.append(text)
            self.call(control)
            if not stopped.wait(5):
                raise AssertionError("Review request did not interrupt the turn")
            return SimpleNamespace(status="interrupted", error="deliberate interruption",
                                   final_response=None, usage=None, duration_ms=100)

        def interrupt(thread_id, turn_id):
            self.assertEqual((thread_id, turn_id), ("thread", "turn"))
            stopped.set()

        thread = SimpleNamespace(id="thread", run=run)
        client = SimpleNamespace(turn_interrupt=interrupt)
        with patch("agent_transport.time.sleep") as sleep:
            result = run_reviewable_turn(thread, client, control, "implement", run_with_transport_recovery)
        self.assertIsNone(result.error)
        self.assertEqual(calls, ["implement"])
        sleep.assert_not_called()

    def test_transport_failure_after_accepted_review_does_not_resume_implementation(self):
        control = self.control()
        calls = []

        def run(text):
            calls.append(text)
            self.call(control)
            raise RuntimeError("stream disconnected after review handoff")

        thread = SimpleNamespace(id="thread", run=run)
        with patch("agent_transport.time.sleep") as sleep:
            result = run_reviewable_turn(thread, SimpleNamespace(turn_interrupt=lambda *args: None), control,
                                         "implement", run_with_transport_recovery)
        self.assertIsNone(result.error)
        self.assertEqual(calls, ["implement"])
        sleep.assert_not_called()

    def test_error_without_review_request_is_not_hidden(self):
        thread = SimpleNamespace(id="thread", run=lambda text: (_ for _ in ()).throw(ValueError("invalid input")))
        with self.assertRaisesRegex(ValueError, "invalid input"):
            run_reviewable_turn(thread, None, self.control(), "implement", run_with_transport_recovery)


if __name__ == "__main__":
    unittest.main()
