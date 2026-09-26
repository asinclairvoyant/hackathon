from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import yaml
import main
from agent_isolation import prepare_agent_workspace, _merge_test_traceability


def leaf(node_id: str, dependencies: list[str] | None = None, index: int = 1, total: int = 4) -> main.RequirementModule:
    node = {"id": node_id, "name": node_id, "dependencies": dependencies or [], "description": f"description {node_id}",
        "scenarios": [{"name": "flow", "steps": [{"keyword": "THEN", "content": "visible result"}]}]}
    return main.RequirementModule(index, total, node_id, node_id, node)


class RequirementContextTests(unittest.TestCase):
    def test_inherited_folder_dependency_expands_all_nested_leaves(self):
        with tempfile.TemporaryDirectory() as directory:
            a, b, c = (leaf(name) for name in ("A", "B", "C"))
            prerequisites = {"id": "GROUP", "description": "group context", "children": [
                a.subtree, {"id": "NESTED", "description": "nested context", "children": [b.subtree]}]}
            consumer = {"id": "CONSUMER", "dependencies": ["GROUP"], "children": [c.subtree]}
            root = {"id": "ROOT", "children": [consumer, prerequisites]}
            Path(directory, "requirements.yaml").write_text(yaml.safe_dump(root))
            modules = main.load_root_modules(Path(directory))
            self.assertEqual([item.node_id for item in modules], ["A", "B", "C"])
            current = modules[-1]
            self.assertEqual(set(current.prerequisite_ids), {"A", "B"})
            self.assertEqual({node["id"] for node in current.dependency_context}, {"GROUP", "NESTED", "A", "B"})
            for node in current.dependency_context:
                self.assertNotIn("children", node)
                self.assertNotIn("scenarios", node)

    def test_transitive_dependencies_and_no_unrelated_scenarios(self):
        with tempfile.TemporaryDirectory() as directory:
            a, b, c, unrelated = (leaf(name) for name in ("A", "B", "C", "UNRELATED"))
            b.subtree["dependencies"] = ["A"]
            c.subtree["dependencies"] = ["B"]
            root = {"id": "ROOT", "scenarios": [{"secret": "parent scenario"}], "children": [a.subtree, b.subtree, unrelated.subtree, c.subtree]}
            Path(directory, "requirements.yaml").write_text(yaml.safe_dump(root))
            modules = main.load_root_modules(Path(directory))
            current = next(item for item in modules if item.node_id == "C")
            self.assertEqual([node["id"] for node in current.dependency_context], ["A", "B"])
            context, current_yaml = main._requirements_yaml(current, modules[:-1])
            self.assertNotIn("scenarios:", context)
            self.assertNotIn("children:", context)
            self.assertNotIn("UNRELATED", context)
            self.assertIn("scenarios:", current_yaml)
            for function in (main._test_prompt, main._module_prompt):
                prompt = function(current, Path(directory), modules[:-1], Path("/skills"), "status", main._scenario_test_specs(current))
                self.assertNotIn("UNRELATED", prompt)
                self.assertNotIn("parent scenario", prompt)
                self.assertNotIn(directory, prompt)


class RegressionGateTests(unittest.TestCase):
    def test_file_intersection_and_transitive_consumers(self):
        a = leaf("A")
        b = leaf("B", ["A"])
        c = leaf("C", ["B"])
        d = leaf("D")
        current = leaf("CURRENT")
        impacted = main._select_local_regression(current, [a, b, c, d], {"backend/shared.js"},
            {"A": {"backend/shared.js"}, "B": {"backend/b.js"}, "C": {"frontend/c.tsx"}, "D": {"frontend/d.tsx"}})
        self.assertEqual([item.node_id for item in impacted], ["A", "B", "C"])

    def test_prerequisites_always_regress_and_unrelated_leaf_does_not(self):
        a, d = leaf("A"), leaf("D", ["A"])
        current = leaf("CURRENT", ["A"])
        impacted = main._select_local_regression(current, [a, d], {"new.js"}, {"A": {"a.js"}, "D": {"d.js"}})
        self.assertEqual([item.node_id for item in impacted], ["A"])

    def test_every_tenth_and_final_leaf_require_global_pass(self):
        previous = leaf("PREVIOUS")
        for index, total, global_expected in ((9, 12, False), (10, 12, True), (12, 12, True)):
            with self.subTest(index=index):
                current = leaf("CURRENT", ["PREVIOUS"], index, total)
                calls: list[list[str]] = []

                def run_tests(output, specs):
                    calls.append([spec.scenario_id for spec in specs])
                    return len(calls) < 3, "gate report"

                with patch.object(main, "_working_product_changes", return_value={"app.js"}), patch.object(main, "_run_scenario_tests", side_effect=run_tests):
                    passed, report = main._run_requirement_gates(Path("/unused"), current, [previous], main._scenario_test_specs(current), "head", {"PREVIOUS": {"app.js"}})
                self.assertEqual(len(calls), 3 if global_expected else 2)
                self.assertEqual(passed, not global_expected)
                self.assertIn("global-regression", report)

    def test_local_failure_blocks_commit_gate(self):
        a, current = leaf("A"), leaf("CURRENT", ["A"], 2, 5)
        with patch.object(main, "_working_product_changes", return_value=set()), patch.object(main, "_run_scenario_tests", side_effect=[(True, "current passed"), (False, "local failed")]):
            passed, report = main._run_requirement_gates(Path("/unused"), current, [a], main._scenario_test_specs(current), "head", {"A": set()})
        self.assertFalse(passed)
        self.assertIn("local failed", report)


class KernelIsolationTests(unittest.TestCase):
    def test_test_traceability_merge_preserves_previous_leaf_records(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "incoming.json"
            target = Path(directory) / "existing.json"
            target.write_text(json.dumps({"previous": {"req_id": "A"}}))
            source.write_text(json.dumps({"current": {"req_id": "B"}}))
            _merge_test_traceability(source, target)
            self.assertEqual(set(json.loads(target.read_text())), {"previous", "current"})

    def test_test_and_implementation_visibility_and_git_history(self):
        with tempfile.TemporaryDirectory() as directory:
            original = Path(directory) / "original"
            original.mkdir()
            requirements = original / "requirements"
            requirements.mkdir()
            raw = requirements / "requirements.yaml"
            raw.write_text("PRIVATE_FULL_REQUIREMENTS")
            source = original / "backend" / "src" / "app.js"
            source.parent.mkdir(parents=True)
            source.write_text("PRIVATE_PRODUCT_SOURCE")
            test_path = "backend/test-e2e/requirements/current/scenario.spec.js"
            test_file = original / test_path
            test_file.parent.mkdir(parents=True)
            test_file.write_text("test code")
            subprocess.run(["git", "init", "-q"], cwd=original, check=True)
            subprocess.run(["git", "config", "user.name", "Test"], cwd=original, check=True)
            subprocess.run(["git", "config", "user.email", "test@localhost"], cwd=original, check=True)
            subprocess.run(["git", "add", "-A"], cwd=original, check=True)
            subprocess.run(["git", "commit", "-qm", "original handoff"], cwd=original, check=True)
            for role in ("test", "implement"):
                workspace = prepare_agent_workspace(original, requirements, role, {test_path})
                self.assertFalse((workspace / "requirements/requirements.yaml").exists())
                self.assertEqual((workspace / "backend/src/app.js").exists(), role == "implement")
                history = subprocess.run(["git", "log", "-1", "--format=%s"], cwd=workspace, capture_output=True, text=True, check=True).stdout
                self.assertIn("original handoff", history)
                show = subprocess.run(["git", "show", "HEAD:requirements/requirements.yaml"], cwd=workspace, capture_output=True)
                self.assertNotEqual(show.returncode, 0)
                # The symlink demonstrates a kernel-level denial, not merely a hidden filename.
                (workspace / "escape").symlink_to(original, target_is_directory=True)
                parent_descriptor = os.open(raw, os.O_RDONLY)
                script = (
                    "from pathlib import Path; from agent_isolation import enforce_landlock; "
                    f"w=Path({str(workspace)!r}); enforce_landlock(w, []); "
                    f"paths=[Path({str(raw)!r}),Path({str(source)!r}),w/'escape/backend/src/app.js', "
                    f"Path('/proc/{os.getpid()}/fd/{parent_descriptor}'), Path('/proc/{os.getpid()}/mem')]; "
                    "\nfor p in paths:\n try: p.read_bytes(); raise AssertionError('read escaped: '+str(p))\n except PermissionError: pass\n"
                    "assert (w/'backend/test-e2e/requirements/current/scenario.spec.js').read_text()=='test code'\n"
                    "import subprocess\n"
                    "r=subprocess.run(['git','log','-1','--format=%s'],cwd=w,capture_output=True,text=True)\n"
                    "assert r.returncode==0, r.stderr\n"
                    "(w/'allowed-output').write_text('okay')\nprint('kernel isolation passed')"
                )
                result = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True)
                os.close(parent_descriptor)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class WorkflowTests(unittest.TestCase):
    def exercise(self, gate_results: list[bool]):
        events: list[tuple[str, bool]] = []
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT", index=1, total=1)

            class Agent:
                def __init__(self, workspace, output, requirements, role, test_files, model, instructions):
                    self.role = role
                    self.output = output
                    self.test_files = test_files
                    self.authorize_commit = role == "test"
                    self.commit_message = None

                def run(self, prompt):
                    events.append((self.role, self.authorize_commit))
                    if self.role == "test":
                        for path in self.test_files:
                            target = self.output / path
                            target.parent.mkdir(parents=True, exist_ok=True)
                            target.write_text("const {test}=require('@playwright/test'); test('scenario',()=>{});\n")
                    return SimpleNamespace(error=None)

                def close(self):
                    pass

                def refresh(self):
                    events.append(("refresh", False))

            with patch.object(main, "_prepare_checkpoint_repo"), patch.object(main, "_ensure_dependencies"), patch.object(main, "_ensure_playwright_browser"), \
                patch.object(main, "_head", return_value="baseline"), patch.object(main, "_git_handoff", return_value="handoff"), \
                patch.object(main, "prepare_agent_workspace", return_value=root), patch.object(main, "IsolatedAgent", Agent), \
                patch.object(main, "_validate_playwright_discovery"), patch.object(main, "_assert_test_phase_scope"), \
                patch.object(main, "_run_checkpoint", return_value={"head": "baseline", "status": "", "committed": True}), \
                patch.object(main, "_workspace_hashes", return_value={}), patch.object(main, "_working_product_changes", return_value={"app.js"}), \
                patch.object(main, "_run_requirement_gates", side_effect=[(okay, "gate report") for okay in gate_results]), \
                patch.object(main, "_log_test_attempt_failure"), patch.object(main, "_emit_runtime_signal"):
                try:
                    main.implement_modules(root / "requirements", root, [module], root / "skills")
                except RuntimeError as error:
                    return events, error
        return events, None

    def test_first_pass_authorizes_only_after_gate(self):
        events, error = self.exercise([True, True])
        self.assertIsNone(error)
        self.assertEqual(events, [("test", True), ("implement", False), ("implement", True)])

    def test_three_failures_review_then_one_final_implementation(self):
        events, error = self.exercise([False, False, False, True, True])
        self.assertIsNone(error)
        self.assertEqual(events, [("test", True), ("implement", False), ("implement", False),
            ("implement", False), ("test-review", False), ("refresh", False), ("implement", False), ("implement", True)])

    def test_fourth_failure_never_authorizes_commit(self):
        events, error = self.exercise([False, False, False, False])
        self.assertIsNotNone(error)
        self.assertIn("4 implementation attempts", str(error))
        self.assertNotIn(("implement", True), events)


if __name__ == "__main__":
    unittest.main()
