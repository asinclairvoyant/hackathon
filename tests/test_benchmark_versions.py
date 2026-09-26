from __future__ import annotations

import ast
import json
from pathlib import Path
import tempfile
import unittest

from scripts.benchmark_versions import instrument, summarize


def metric(role, thread, duration, usage):
    return (f"[codex][agent-metrics] role={role} thread_id={thread} "
            f"duration_ms={duration} usage={json.dumps(usage)}\n")


class BenchmarkMetricsTests(unittest.TestCase):
    def test_persistent_thread_totals_and_interleaved_threads_are_not_double_counted(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first = {"totalTokens": 120, "inputTokens": 100, "outputTokens": 20, "cachedInputTokens": 40}
            second = {"totalTokens": 180, "inputTokens": 150, "outputTokens": 30, "cachedInputTokens": 70}
            test = {"totalTokens": 60, "inputTokens": 50, "outputTokens": 10, "cachedInputTokens": 20}
            (root / "agent.log").write_text(
                metric("implement", "thread-a", 2000, first) +
                metric("test", "thread-b", 1000, test) +
                metric("implement", "thread-a", 500, second) +
                "[codex] Checkpointed REQ-1 (agent commit): abc\n")
            result = summarize(root)
            self.assertEqual(result["sdk_tokens"], {
                "totalTokens": 240, "inputTokens": 200, "outputTokens": 40, "cachedInputTokens": 90})
            self.assertEqual(result["sdk_roles"]["implement"]["tokens"]["totalTokens"], 180)
            self.assertEqual(result["sdk_cumulative_model_seconds"], 3.5)
            self.assertEqual(result["completed_leaf_ids"], ["REQ-1"])
            self.assertEqual(result["sdk_metrics_calls"], 3)

    def test_unknown_usage_is_reported_as_missing_instead_of_zero(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "agent.log").write_text(metric("test", "a", 100, None))
            result = summarize(root)
            self.assertIsNone(result["sdk_tokens"])
            self.assertEqual(result["sdk_missing_usage_calls"], 1)

    def test_decreasing_cumulative_counter_rejects_invalid_summary(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "agent.log").write_text(
                metric("implement", "a", 100, {"totalTokens": 100}) +
                metric("implement", "a", 100, {"totalTokens": 50}))
            with self.assertRaisesRegex(ValueError, "counter decreased"):
                summarize(root)

    def test_instrumentation_preserves_sdk_run_arguments_with_shared_recovery(self):
        source = '''from __future__ import annotations
def load_root_modules(path):
    return []
def run(module):
    result = test_thread.run(test_prompt(module))
    result = implementation_thread.run(prompt)
    commit_result = implementation_thread.run(commit_prompt(module))
if __name__ == "__main__":
    main()
'''
        observed = instrument(source, 10, False)
        def calls(text):
            result = []
            for node in ast.walk(ast.parse(text)):
                if not isinstance(node, ast.Call):
                    continue
                if isinstance(node.func, ast.Attribute) and node.func.attr == 'run':
                    result.append((ast.unparse(node.func.value), [ast.unparse(arg) for arg in node.args]))
                elif isinstance(node.func, ast.Name) and node.func.id == '_benchmark_run_with_transport_recovery':
                    result.append((ast.unparse(node.args[0]), [ast.unparse(arg) for arg in node.args[1:]]))
            return result
        self.assertEqual(calls(source), calls(observed))
        self.assertEqual(observed.count("_benchmark_metrics(result,"), 3)
        self.assertIn("replace(module, index=index, total=10)", observed)


if __name__ == "__main__":
    unittest.main()
