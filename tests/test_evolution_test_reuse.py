"""Offline checks for inherited test reuse and missing-history regression coverage."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import main
from agent_isolation import freeze_initial_template, prepare_agent_workspace


def requirement(node_id, index=1, total=5):
    return main.RequirementModule(index, total, node_id, node_id, {
        "id": node_id, "name": node_id, "description": "Modified Feature Description: new behavior",
        "scenarios": [{"id": node_id + "-SCN-1", "name": "latest behavior",
                       "steps": [{"keyword": "THEN", "content": "new behavior"}]}],
    })


def commit_baseline(root):
    for args in [("init", "-q"), ("config", "user.name", "Test"),
                 ("config", "user.email", "test@localhost"), ("add", "-A"),
                 ("commit", "-qm", "inherited baseline")]:
        subprocess.run(["git", *args], cwd=root, check=True, capture_output=True)


class EvolutionTestReuseTests(unittest.TestCase):
    def test_inherited_node_test_reaches_frozen_workspace_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            project, requirements = root / "project", root / "requirements"
            project.mkdir()
            requirements.mkdir()
            for relative, content in {
                "backend/package.json": "{}",
                "frontend/package.json": "{}",
                "backend/playwright.config.js": "module.exports = {};",
                "backend/src/app.js": "const original = true;",
            }.items():
                target = project / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(content)
            module = requirement("REQ-1")
            specs = main._scenario_test_specs(module)
            existing = project / specs[0].test_file
            existing.parent.mkdir(parents=True)
            existing.write_text("// inherited setup\nconst originalAssertion = 'old behavior';\n")
            commit_baseline(project)
            snapshot = freeze_initial_template(project, requirements)
            workspace = None
            try:
                workspace = prepare_agent_workspace(
                    project, requirements, "test", {specs[0].test_file},
                    initial_template=snapshot, include_product_code=True,
                )
                self.assertEqual((workspace / specs[0].test_file).read_bytes(), existing.read_bytes())
                prompt = main._test_prompt(module, requirements, [], Path("/skills"), "handoff",
                                           specs, existing_test_files=[specs[0].test_file])
                self.assertIn(json.dumps([specs[0].test_file]), prompt)
                self.assertIn("new behavior", prompt)
                self.assertIn("update obsolete expectations", prompt)
                self.assertIn("update\n        an existing mapped file in place", prompt)
            finally:
                for target in [workspace, snapshot]:
                    if target is not None:
                        self.assertTrue(target.name.startswith("arcbench-"))
                        shutil.rmtree(target)

    def test_missing_tests_are_generated_without_accepting_old_tests_as_oracle(self):
        module = requirement("REQ-NEW")
        prompt = main._test_prompt(module, Path("/requirements"), [], Path("/skills"), "handoff",
                                   main._scenario_test_specs(module))
        self.assertIn("```json\n        []", prompt)
        self.assertIn("Create missing", prompt)
        self.assertIn("not as an acceptance oracle", prompt)


class MissingHistoryRegressionTests(unittest.TestCase):
    skills = Path(main.__file__).resolve().parent / "skills"

    def test_initialized_git_does_not_disable_full_regression_on_resume(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "app.js").write_text("original app")
            main._prepare_checkpoint_repo(root, self.skills)
            self.assertTrue(main._requires_full_regression(root))
            main._prepare_checkpoint_repo(root, self.skills)
            self.assertTrue(main._requires_full_regression(root))
            self.assertEqual(subprocess.run(["git", "status", "--porcelain"], cwd=root,
                                           capture_output=True, text=True).stdout, "")

    def test_valid_inherited_history_keeps_impact_selection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "app.js").write_text("original app")
            commit_baseline(root)
            original = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root,
                                      capture_output=True, text=True, check=True).stdout
            main._prepare_checkpoint_repo(root, self.skills)
            self.assertFalse(main._requires_full_regression(root))
            self.assertEqual(subprocess.run(["git", "rev-parse", "HEAD"], cwd=root,
                                           capture_output=True, text=True, check=True).stdout, original)

    def test_export_with_old_policy_but_lost_git_reverts_to_full(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "app.js").write_text("exported app")
            policy = root / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            policy.write_text(json.dumps({"version": 1, "initial_git_history_available": True}))
            main._prepare_checkpoint_repo(root, self.skills)
            self.assertTrue(main._requires_full_regression(root))

    def test_corrupt_policy_is_conservative(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            policy = root / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            for content in ["broken json", "[]", '{"version": 1, "initial_git_history_available": "true"}']:
                policy.write_text(content)
                self.assertTrue(main._requires_full_regression(root))

    def test_unaffected_prior_failure_is_caught_on_every_leaf_without_history(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            policy = root / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            policy.write_text(json.dumps({"version": 1, "initial_git_history_available": False}))
            previous = requirement("PREVIOUS")
            previous_path = main._scenario_test_specs(previous)[0].test_file
            for index in (2, 3):
                with self.subTest(index=index):
                    current = requirement("CURRENT", index=index)
                    calls = []

                    def run_tests(output, specs):
                        paths = [spec.test_file for spec in specs]
                        calls.extend(paths)
                        return previous_path not in paths, "prior feature broke"

                    with patch.object(main, "_working_product_changes", return_value={"new.js"}), \
                         patch.object(main, "_run_scenario_tests", side_effect=run_tests):
                        passed, report = main._run_requirement_gates(
                            root, current, [previous], main._scenario_test_specs(current),
                            "head", {"PREVIOUS": {"untouched.js"}},
                        )
                    self.assertFalse(passed)
                    self.assertIn("full_every_leaf=True", report)
                    self.assertEqual(calls.count(previous_path), 1)

    def test_available_history_keeps_unaffected_tests_out_of_local_gate(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            policy = root / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            policy.write_text(json.dumps({"version": 1, "initial_git_history_available": True}))
            previous, current = requirement("PREVIOUS"), requirement("CURRENT", index=2)
            calls = []
            with patch.object(main, "_working_product_changes", return_value={"new.js"}), \
                 patch.object(main, "_run_scenario_tests", side_effect=lambda _, specs: (
                     calls.extend(spec.test_file for spec in specs) or True, "passed")):
                passed, report = main._run_requirement_gates(
                    root, current, [previous], main._scenario_test_specs(current),
                    "head", {"PREVIOUS": {"untouched.js"}},
                )
            self.assertTrue(passed)
            self.assertEqual(calls, [main._scenario_test_specs(current)[0].test_file])
            self.assertIn("full_every_leaf=False", report)
