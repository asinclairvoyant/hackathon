"""Offline coverage of inherited regression and agent-decided evolution scheduling."""
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import io
import json
import shutil
import tempfile
import unittest

import main
from agent_isolation import IsolatedAgent, _implement_protected_path, _implement_protected_workspace_files
from test_evolution_test_reuse import requirement, commit_baseline


def write_spec(root, relative):
    target = root / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("// test placeholder")


class InheritedRegressionTests(unittest.TestCase):
    def test_initial_tests_outside_delta_yaml_are_required_every_leaf(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            policy = root / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            policy.write_text(json.dumps({"version": 1, "initial_git_history_available": False}))
            current = requirement("MODIFIED", index=1, total=10)
            own = main._scenario_test_specs(current)[0].test_file
            inherited = "backend/test-e2e/requirements/initial_only/old_name.spec.js"
            extra = "backend/test-e2e/legacy_original.spec.js"
            future = main._scenario_test_specs(requirement("FUTURE_NEW"))[0].test_file
            for relative in [own, inherited, extra]:
                write_spec(root, relative)
            calls = []

            def run_tests(_, specs):
                calls.extend(spec.test_file for spec in specs)
                return inherited not in [spec.test_file for spec in specs], "old feature regressed"

            with patch.object(main, "_working_product_changes", return_value={"unrelated.js"}), \
                 patch.object(main, "_run_scenario_tests", side_effect=run_tests):
                passed, report = main._run_requirement_gates(root, current, [],
                    main._scenario_test_specs(current), "head", {})
            self.assertFalse(passed)
            self.assertEqual(set(calls), {own, inherited, extra})
            self.assertEqual(len(calls), 3)
            self.assertNotIn(future, calls)
            self.assertIn("global_due=True", report)

    def test_written_old_test_for_not_yet_processed_modified_node_is_included(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            current = requirement("CURRENT")
            future = requirement("MODIFIED_LATER")
            future_spec = main._scenario_test_specs(future)[0]
            write_spec(root, future_spec.test_file)
            wrapper = str(Path(future_spec.test_file).with_name("arcbench_batch_abcdef_legacy.spec.js"))
            write_spec(root, wrapper)
            specs = main._global_regression_specs(root, [current])
            self.assertIn(future_spec.test_file, [item.test_file for item in specs])
            self.assertNotIn(wrapper.replace("\\", "/"), [item.test_file for item in specs])

    def test_initialized_log_and_policy_use_same_probe_and_resume_keeps_global(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "app.js").write_text("inherited app without git")
            skills = Path(main.__file__).parent / "skills"
            output = io.StringIO()
            with redirect_stdout(output):
                main._prepare_checkpoint_repo(root, skills)
            self.assertIn("git_history=initialized", output.getvalue())
            policy = json.loads((root / main.REGRESSION_POLICY_PATH).read_text())
            self.assertEqual(policy["git_history_at_setup"], "initialized")
            self.assertTrue(main._requires_full_regression(root))
            with redirect_stdout(io.StringIO()):
                main._prepare_checkpoint_repo(root, skills)
            self.assertTrue(main._requires_full_regression(root))

    def test_initialized_marker_never_allows_impact_mode_even_with_contradictory_flag(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / main.REGRESSION_POLICY_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps({"version": 1, "initial_git_history_available": True,
                                          "git_history_at_setup": "initialized"}))
            self.assertTrue(main._requires_full_regression(root))


class AgentEvolutionPlanTests(unittest.TestCase):
    def fixture(self, root):
        latest_dir, baseline_dir = root / "latest", root / "baseline"
        latest_dir.mkdir()
        baseline_dir.mkdir()
        for target, leaves in [(baseline_dir, ["A", "B", "C"]), (latest_dir, ["A", "B", "C", "D"])]:
            payload = {"id": "ROOT", "name": "GitHub Fixture", "children": [
                {"id": item, "name": item, "description": "baseline contract" if item == "A" else "contract",
                 "scenarios": [{"id": item + "-SCN-1", "name": "scenario"}]} for item in leaves]}
            (target / "requirements.yaml").write_text(json.dumps(payload))
        modules = main.load_root_modules(latest_dir)
        baseline = baseline_dir / "requirements.yaml"
        hashes = main._evolution_input_hashes(latest_dir, baseline)
        # This is mocked MODEL output. The production runner has no such list.
        plan = {"version": 1, **hashes, "decisions": [
            {"node_id": node, "baseline_node_id": None if node == "D" else node,
             "status": status, "reason": "Compared old and latest contracts for this fixture"}
            for node, status in [("A", "unchanged"), ("B", "modified"), ("C", "uncertain"), ("D", "new")]]}
        return latest_dir, baseline, modules, hashes, plan

    def test_only_agent_unchanged_decisions_are_skipped(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, hashes, plan = self.fixture(root)
            output = root / "project"
            target = output / main.EVOLUTION_PLAN_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(plan))
            with patch.object(main, "_github_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent") as agent:
                selected, planned = main._github_evolution_execution_modules(latest, output, modules, None)
                again, _ = main._github_evolution_execution_modules(latest, output, modules, None, resume_completed=1)
            agent.assert_not_called()
            self.assertTrue(planned)
            self.assertEqual([item.node_id for item in selected], ["B", "C", "D"])
            self.assertEqual([item.node_id for item in again], ["B", "C", "D"])
            self.assertEqual([(item.index, item.total) for item in selected], [(1, 3), (2, 3), (3, 3)])
            self.assertEqual([item.node_id for item in modules], ["A", "B", "C", "D"])

    def test_invalid_or_stale_plan_cannot_silently_skip(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            _, baseline, modules, hashes, plan = self.fixture(root)
            target = root / "plan.json"
            mutations = [
                lambda value: value.update(requirements_sha256="stale"),
                lambda value: value["decisions"].pop(),
                lambda value: value["decisions"].append(value["decisions"][0]),
                lambda value: value["decisions"][0].update(node_id="UNKNOWN"),
                lambda value: value["decisions"][0].update(reason=""),
                lambda value: value["decisions"][3].update(status="unchanged", baseline_node_id="D"),
                lambda value: value["decisions"][0].update(baseline_node_id="B"),
            ]
            for mutate in mutations:
                changed = json.loads(json.dumps(plan))
                mutate(changed)
                target.write_text(json.dumps(changed))
                with self.assertRaises(RuntimeError):
                    main._validate_evolution_plan(target, modules, baseline, hashes)

    def test_fresh_comparison_reads_both_files_in_private_workspace_and_commits_only_plan(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, hashes, plan = self.fixture(root)
            output = root / "project"
            output.mkdir()
            (output / "app.js").write_text("inherited")
            commit_baseline(output)
            events = []

            class ModelStub:
                def __init__(self, workspace, target, _, role, allowed, model, instructions):
                    self.workspace, self.target = workspace, target
                    self.process = SimpleNamespace(poll=lambda: None)
                    self.scope = SimpleNamespace(role=role, test_files=allowed, baseline={})
                    events.append((workspace / "requirements.yaml").read_bytes())
                    events.append((workspace / "baseline-requirements.yaml").read_bytes())
                    self.assertions(instructions)

                def assertions(self, instructions):
                    if "YOU must compare both trees" not in instructions:
                        raise AssertionError("Missing runtime-agent comparison instruction")

                def run(self, prompt, sync=False):
                    self.prompt = prompt
                    target = self.workspace / main.EVOLUTION_PLAN_PATH
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(json.dumps(plan))
                    return SimpleNamespace(error=None)

                def sync_changes(self):
                    changed = IsolatedAgent._changed_files(self.scope, {main.EVOLUTION_PLAN_PATH: "hash"})
                    for path in changed:
                        target = self.target / path
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(self.workspace / path, target)

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "_github_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent", ModelStub):
                selected, _ = main._github_evolution_execution_modules(latest, output, modules, None)
            self.assertEqual(events, [(latest / "requirements.yaml").read_bytes(), baseline.read_bytes()])
            self.assertEqual([item.node_id for item in selected], ["B", "C", "D"])
            self.assertTrue((output / main.EVOLUTION_PLAN_PATH).is_file())
            self.assertFalse((output / "baseline-requirements.yaml").exists())
            self.assertFalse((output / "requirements.yaml").exists())
            self.assertEqual((output / "app.js").read_text(), "inherited")

    def test_resume_without_original_plan_stops_before_paid_agent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, _, _ = self.fixture(root)
            with patch.object(main, "_github_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent") as agent:
                with self.assertRaisesRegex(RuntimeError, "Cannot resume optimized"):
                    main._github_evolution_execution_modules(latest, root, modules, None, resume_completed=1)
            agent.assert_not_called()

    def test_implementation_agent_cannot_mutate_evolution_decisions(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            write_spec(root, main.EVOLUTION_PLAN_PATH)
            self.assertTrue(_implement_protected_path(main.EVOLUTION_PLAN_PATH))
            self.assertIn(main.EVOLUTION_PLAN_PATH, _implement_protected_workspace_files(root))
            scope = SimpleNamespace(role="implement", baseline={main.EVOLUTION_PLAN_PATH: "before"})
            with self.assertRaises(RuntimeError):
                IsolatedAgent._changed_files(scope, {main.EVOLUTION_PLAN_PATH: "after"})

    def test_final_gate_requires_active_scenarios_plus_inherited_tests_not_unwritten_skips(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            active, skipped = requirement("ACTIVE"), requirement("SKIPPED")
            old_path = "backend/test-e2e/requirements/original_node/original.spec.js"
            write_spec(root, old_path)
            specs = main._final_review_test_specs(root, [active])
            self.assertIn(old_path, [item.test_file for item in specs])
            self.assertIn(main._scenario_test_specs(active)[0].test_file, [item.test_file for item in specs])
            self.assertNotIn(main._scenario_test_specs(skipped)[0].test_file, [item.test_file for item in specs])

    def test_final_repair_does_not_require_unwritten_skips_and_executes_newly_added_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements, output, workspace = root / "requirements", root / "output", root / "workspace"
            for target in [requirements, output, workspace]:
                target.mkdir()
            module = requirement("SKIPPED")
            (requirements / "requirements.yaml").write_text(json.dumps({"id": "ROOT", "children": [module.subtree]}))
            added = "backend/test-e2e/requirements/extra/added_in_review.spec.js"

            class ReviewStub:
                def __init__(self, *args):
                    self.baseline, self.pending_snapshot = {}, None
                    self.authorize_commit, self.commit_message = False, None

                def run(self, prompt, sync=False):
                    if "Read-only audit" in prompt:
                        self.pending_snapshot = self.baseline
                        report = ("NODE_CHECK: SKIPPED | ISSUE | app needs correction\n"
                                  "SCENARIO_CHECK: SKIPPED-SCN-1 | ISSUE | observed defect\n"
                                  "FINAL_REVIEW_AUDIT: ISSUES_FOUND")
                    else:
                        write_spec(workspace, added)
                        self.pending_snapshot = {added: "hash"}
                        report = "implementation and additional coverage repaired"
                        if self.authorize_commit:
                            self.commit_message = "review: fix observed inherited behavior"
                    return SimpleNamespace(error=None, final_response=report)

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def sync_changes(self):
                    pass

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", ReviewStub), \
                 patch.object(main, "_validate_scenario_tests") as validate, \
                 patch.object(main, "_run_scenario_tests", return_value=(True, "passed")) as run_tests, \
                 patch.object(main, "_run_checkpoint", return_value={"committed": True, "head": "checked"}), \
                 redirect_stdout(io.StringIO()):
                main._run_final_review_phase(requirements, output, [module], root, None, test_modules=[])
            validate.assert_not_called()
            run_tests.assert_called_once()
            self.assertEqual([spec.test_file for spec in run_tests.call_args.args[1]], [added])
