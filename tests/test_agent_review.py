from __future__ import annotations

import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from agent_review import REQUIREMENT_TOOL_NAME, REVIEW_TOOL_NAME, TestReviewControl, run_reviewable_turn
from agent_transport import run_with_transport_recovery


class ReviewToolTests(unittest.TestCase):
    def control(self, role="implement"):
        control = TestReviewControl(role)
        control.thread_id = "thread"
        control.begin_turn(True)
        return control

    def call(self, control, **kwargs):
        params = {"tool": REVIEW_TOOL_NAME, "threadId": "thread", "turnId": "turn",
                  "arguments": {"reason": "Absolute URL contradicts the config", "evidence": ["5173 vs 3000"]}}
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

    def test_reviewer_can_list_and_read_only_authorized_nodes(self):
        nodes = {
            "OLD": {"name": "Old leaf", "yaml": "id: OLD\nscenarios: [old]", "test_files": ["old.spec.js"],
                    "seed_files": ["old.seed.json"]},
            "CURRENT": {"name": "Current leaf", "yaml": "id: CURRENT", "test_files": ["current.spec.js"]},
        }
        control = TestReviewControl("test-review", nodes)
        control.thread_id = "thread"
        control.begin_turn(False)

        def read(arguments, *, thread_id="thread"):
            return control("item/tool/call", {"tool": REQUIREMENT_TOOL_NAME,
                "threadId": thread_id, "arguments": arguments})

        listing = read({})
        self.assertTrue(listing["success"])
        self.assertNotIn("scenarios", str(listing))
        self.assertIn("old.seed.json", str(listing))
        old = read({"node_id": "OLD"})
        self.assertTrue(old["success"])
        self.assertIn("scenarios", str(old))
        self.assertIn("old.seed.json", str(old))
        self.assertFalse(read({"node_id": "FUTURE"})["success"])
        self.assertFalse(read({"node_id": "OLD"}, thread_id="wrong")["success"])
        self.assertFalse(read({"node_id": "OLD", "extra": True})["success"])
        other_role = self.control("implement")
        self.assertFalse(other_role("item/tool/call", {"tool": REQUIREMENT_TOOL_NAME,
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
