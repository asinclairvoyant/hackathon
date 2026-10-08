"""Offline coverage of inherited regression and agent-decided evolution scheduling."""
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import io
import json
import shutil
import subprocess
import tempfile
import unittest

import main
from agent_isolation import (
    IsolatedAgent, prepare_agent_workspace, verify_linked_dependencies,
    _implement_protected_path, _implement_protected_workspace_files,
)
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
        plan = {"version": 2, "decision_source": "probe", **hashes, "skipped_node_ids": ["A"], "decisions": [
            {"node_id": node, "baseline_node_id": None if node == "D" else node,
             "baseline_present": True, "status": status}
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
            with patch.object(main, "_initial_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent") as agent:
                selected, planned = main._evolution_execution_modules(latest, output, modules, None)
                again, _ = main._evolution_execution_modules(latest, output, modules, None, resume_completed=1)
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
                lambda value: value["decisions"][0].update(status="invalid"),
                lambda value: value["decisions"][3].update(status="unchanged", baseline_node_id="D"),
                lambda value: value["decisions"][0].update(baseline_node_id="B"),
                lambda value: value.update(skipped_node_ids=["B"]),
                lambda value: value.update(skipped_node_ids=["A", "A"]),
                lambda value: value.update(skipped_node_ids="A"),
                lambda value: value.update(skipped_node_ids=[{}]),
                lambda value: value.update(skipped_node_ids=[]),
            ]
            for mutate in mutations:
                changed = json.loads(json.dumps(plan))
                mutate(changed)
                target.write_text(json.dumps(changed))
                with self.assertRaises(RuntimeError):
                    main._validate_evolution_plan(target, modules, baseline, hashes)

    def test_existing_plan_without_explicit_skip_list_can_resume(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, hashes, plan = self.fixture(root)
            del plan["skipped_node_ids"]
            output = root / "project"
            target = output / main.EVOLUTION_PLAN_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(plan))
            with patch.object(main, "_initial_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent") as agent:
                selected, _ = main._evolution_execution_modules(latest, output, modules, None, resume_completed=1)
            agent.assert_not_called()
            self.assertEqual([module.node_id for module in selected], ["B", "C", "D"])

    def test_unified_probe_requires_explicit_skip_list(self):
        with tempfile.TemporaryDirectory() as directory:
            _, _, modules, _, plan = self.fixture(Path(directory))
            del plan["skipped_node_ids"]
            with self.assertRaisesRegex(RuntimeError, "skipped_node_ids"):
                main._validate_probe_result(plan, modules, {"A", "B", "C"})

    def test_incomplete_unified_probe_gets_one_complete_correction_before_scheduling(self):
        for repaired in [True, False]:
            with self.subTest(repaired=repaired), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                latest, baseline, modules, hashes, plan = self.fixture(root)
                output = root / "project"
                output.mkdir()
                (output / "app.js").write_text("inherited")
                commit_baseline(output)
                prompts, retries, closed = [], [], []
                incomplete = {"skipped_node_ids": ["A"], "decisions": plan["decisions"][:-1]}
                complete = {"skipped_node_ids": ["A"], "decisions": plan["decisions"]}
                case = self

                class Probe:
                    def __init__(self, workspace, *args):
                        self.workspace = workspace
                        self.process = SimpleNamespace(poll=lambda: None)
                        self.baseline, self.pending_snapshot = {}, None

                    def run(self, prompt, sync=False):
                        case.assertFalse((output / main.EVOLUTION_PLAN_PATH).exists())
                        prompts.append(prompt)
                        self.pending_snapshot = self.baseline
                        response = complete if repaired and len(prompts) == 2 else incomplete
                        return SimpleNamespace(error=None, final_response=json.dumps(response))

                    def retry_unpromoted_probe_turn(self):
                        retries.append(True)
                        self.pending_snapshot = None

                    def close(self):
                        closed.append(True)
                        shutil.rmtree(self.workspace)

                with patch.object(main, "_initial_baseline_requirements", return_value=baseline), \
                     patch.object(main, "IsolatedAgent", Probe):
                    if repaired:
                        selected, _ = main._evolution_execution_modules(latest, output, modules, None)
                        self.assertEqual([module.node_id for module in selected], ["B", "C", "D"])
                        saved = json.loads((output / main.EVOLUTION_PLAN_PATH).read_text())
                        self.assertEqual(saved["decisions"], plan["decisions"])
                    else:
                        with self.assertRaisesRegex(RuntimeError, "Incomplete probe plan"):
                            main._evolution_execution_modules(latest, output, modules, None)
                        self.assertFalse((output / main.EVOLUTION_PLAN_PATH).exists())
                self.assertEqual(len(prompts), 2)
                self.assertIn(prompts[0], prompts[1])
                self.assertIn("ALL listed nodes", prompts[1])
                self.assertEqual(len(retries), 2 if repaired else 1)
                self.assertEqual(closed, [True])

    def test_probe_reads_both_files_and_returns_all_decisions_in_one_turn(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, hashes, plan = self.fixture(root)
            output = root / "project"
            output.mkdir()
            (output / "app.js").write_text("inherited")
            commit_baseline(output)
            events = []
            prompts = []

            class ModelStub:
                def __init__(self, workspace, target, _, role, allowed, model, instructions):
                    self.workspace, self.target = workspace, target
                    self.process = SimpleNamespace(poll=lambda: None)
                    self.baseline, self.pending_snapshot = {}, None
                    if role != "probe" or allowed != set():
                        raise AssertionError("Probe must have its own read-only role")
                    events.append((workspace / "requirements.yaml").read_bytes())
                    events.append((workspace / "baseline-requirements.yaml").read_bytes())
                    self.assertions(instructions)

                def assertions(self, instructions):
                    if "READ-ONLY probe agent" not in instructions:
                        raise AssertionError("Missing runtime-agent comparison instruction")

                def run(self, prompt, sync=False):
                    prompts.append(prompt)
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(error=None, final_response=json.dumps({
                        "skipped_node_ids": plan["skipped_node_ids"], "decisions": [
                            {key: value for key, value in decision.items() if key != "baseline_present"}
                            for decision in plan["decisions"]]}))

                def retry_unpromoted_probe_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "_initial_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent", ModelStub):
                selected, _ = main._evolution_execution_modules(latest, output, modules, None)
            self.assertEqual(events, [(latest / "requirements.yaml").read_bytes(), baseline.read_bytes()])
            self.assertEqual(len(prompts), 1)
            self.assertEqual(json.loads(prompts[0].splitlines()[-1]),
                             [{"node_id": module.node_id, "name": module.name} for module in modules])
            self.assertEqual([item.node_id for item in selected], ["B", "C", "D"])
            self.assertTrue((output / main.EVOLUTION_PLAN_PATH).is_file())
            saved = json.loads((output / main.EVOLUTION_PLAN_PATH).read_text())
            self.assertEqual(saved["skipped_node_ids"], ["A"])
            self.assertEqual(saved["decisions"], plan["decisions"])
            self.assertIn("runner confirms ./baseline-requirements.yaml exists", prompts[0])
            self.assertFalse((output / "baseline-requirements.yaml").exists())
            self.assertFalse((output / "requirements.yaml").exists())
            self.assertEqual((output / "app.js").read_text(), "inherited")

    def test_no_baseline_probe_reports_missing_document_once_and_keeps_all_nodes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, _, modules, _, _ = self.fixture(root)
            payload = json.loads((latest / "requirements.yaml").read_text())
            payload["name"] = "Evolution Requirements for an Online Spreadsheet Data Workspace"
            (latest / "requirements.yaml").write_text(json.dumps(payload))
            output = root / "project"
            output.mkdir()
            (output / "app.js").write_text("inherited Sheet")
            commit_baseline(output)
            turns = []

            class SheetProbe:
                def __init__(self, workspace, target, _, role, allowed, model, instructions):
                    if role != "probe" or (workspace / "baseline-requirements.yaml").exists():
                        raise AssertionError("Sheet must not receive a baseline document")
                    if (workspace / "app.js").exists():
                        raise AssertionError("Probe does not need product code")
                    self.workspace = workspace
                    self.process = SimpleNamespace(poll=lambda: None)
                    self.baseline, self.pending_snapshot = {}, None

                def run(self, prompt, sync=False):
                    turns.append(prompt)
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(error=None, final_response=json.dumps({
                        "skipped_node_ids": [], "decisions": [
                            {"node_id": module.node_id, "baseline_present": True,
                             "baseline_node_id": None, "status": "no_baseline"}
                            for module in modules],
                    }))

                def retry_unpromoted_probe_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "_initial_baseline_requirements", return_value=None), \
                 patch.object(main, "IsolatedAgent", SheetProbe):
                selected, _ = main._evolution_execution_modules(latest, output, modules, None,
                                                                       resume_completed=2)
            self.assertEqual(len(turns), 1)
            self.assertEqual([item.node_id for item in selected], [item.node_id for item in modules])
            self.assertIsNone(main._probe_test_directories(output))
            plan = json.loads((output / main.EVOLUTION_PLAN_PATH).read_text())
            self.assertEqual(plan["baseline_sha256"], None)
            self.assertEqual({item["status"] for item in plan["decisions"]}, {"no_baseline"})
            self.assertTrue(all(item["baseline_present"] is False for item in plan["decisions"]))

    def test_skipped_nodes_are_not_reintroduced_by_initialized_global_regression(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            _, _, modules, _, plan = self.fixture(root)
            project = root / "project"
            target = project / main.EVOLUTION_PLAN_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(plan))
            policy = project / main.REGRESSION_POLICY_PATH
            policy.parent.mkdir(parents=True)
            policy.write_text(json.dumps({"version": 1, "initial_git_history_available": False,
                                          "git_history_at_setup": "initialized"}))
            for module in modules[:3]:
                write_spec(project, main._scenario_test_specs(module)[0].test_file)
            skipped_path = main._scenario_test_specs(modules[0])[0].test_file
            current = main.replace(modules[1], index=1, total=3)
            calls = []
            with patch.object(main, "_working_product_changes", return_value={"app.js"}), \
                 patch.object(main, "_run_scenario_tests", side_effect=lambda _, specs: (
                     calls.extend(spec.test_file for spec in specs) or True, "passed")):
                passed, _ = main._run_requirement_gates(project, current, [],
                    main._scenario_test_specs(current), "head", {})
            self.assertTrue(passed)
            self.assertNotIn(skipped_path, calls)
            self.assertEqual(set(calls), {main._scenario_test_specs(module)[0].test_file for module in modules[1:3]})

    def test_node_designs_follow_probe_scope_and_resume_missing_documents(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, _, modules, _, plan = self.fixture(root)
            output = root / "project"
            plan_path = output / main.EVOLUTION_PLAN_PATH
            plan_path.parent.mkdir(parents=True)
            plan_path.write_text(json.dumps(plan))
            global_design = output / main.DESIGN_DOCUMENT
            global_design.write_text("Existing overall architecture")
            calls = []

            batches = []

            def design(requirements, target, model, targets, *, pending_node_ids):
                batches.append([item["node_id"] for item in targets])
                for item in targets:
                    if item["node_id"] not in pending_node_ids:
                        continue
                    calls.append(item)
                    destination = target / item["document_path"]
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    destination.write_text("A concise node implementation plan. " * 5)

            with patch.object(main, "_run_design_phase", side_effect=design):
                main._ensure_node_designs(latest, output, modules, None)
                self.assertEqual([item["node_id"] for item in calls], ["B", "C", "D"])
                self.assertEqual([item["status"] for item in calls], ["modified", "uncertain", "new"])
                self.assertEqual(calls[0]["baseline_node_id"], "B")
                self.assertEqual(batches, [["B", "C", "D"]])
                self.assertFalse((output / main._node_design_document(modules[0])).exists())
                self.assertEqual(global_design.read_text(), "Existing overall architecture")
                calls.clear()
                main._ensure_node_designs(latest, output, modules, None, resume_completed=1)
                self.assertEqual(calls, [])
                (output / main._node_design_document(modules[2])).unlink()
                main._ensure_node_designs(latest, output, modules, None, resume_completed=1)
                self.assertEqual([item["node_id"] for item in calls], ["C"])
                self.assertEqual(batches, [["B", "C", "D"], ["B", "C", "D"]])

    def test_probe_workspace_has_no_source_tests_seeds_or_node_dependencies(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "project", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            for relative in ["backend/src/app.js", "frontend/src/App.tsx",
                             "backend/test-e2e/requirements/req_1/old.spec.js",
                             "backend/test-e2e/seeds/old.json"]:
                write_spec(output, relative)
            commit_baseline(output)
            workspace = prepare_agent_workspace(output, requirements, "probe", set())
            try:
                self.assertFalse((workspace / "backend").exists())
                self.assertFalse((workspace / "frontend").exists())
                self.assertEqual(verify_linked_dependencies(workspace, "probe"), [])
            finally:
                shutil.rmtree(workspace)

    def test_probe_role_rejects_all_edits_even_if_a_path_was_accidentally_allowed(self):
        scope = SimpleNamespace(role="probe", baseline={"requirements.yaml": "old"},
                                test_files={"requirements.yaml"})
        with self.assertRaises(RuntimeError):
            IsolatedAgent._changed_files(scope, {"requirements.yaml": "new"})
        with self.assertRaises(RuntimeError):
            IsolatedAgent._changed_files(scope, {"requirements.yaml": "old", "new.spec.js": "test"})

    def test_model_presence_field_is_ignored_but_actual_baseline_controls_skipping(self):
        for reported_presence in [None, False, True, "true"]:
            decision = {"node_id": "A", "baseline_present": reported_presence,
                        "baseline_node_id": "A", "status": "unchanged"}
            main._validate_probe_decision(decision, "A", {"A"})
            with self.assertRaises(RuntimeError):
                main._validate_probe_decision(decision, "A", None)
            with self.assertRaises(RuntimeError):
                main._validate_probe_decision(decision, "A", {"B"})

    def test_all_unchanged_nodes_do_not_start_design_dependencies_tests_or_final_repair(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            original = root / "app.js"
            original.write_text("unchanged application")
            with patch.object(main, "_prepare_checkpoint_repo"), \
                 patch.object(main, "_evolution_execution_modules", return_value=([], True)), \
                 patch.object(main, "_run_design_phase") as design, \
                 patch.object(main, "_ensure_dependencies") as dependencies, \
                 patch.object(main, "_ensure_playwright_browser") as browser, \
                 patch.object(main, "LeafTestPipeline") as tests, \
                 patch.object(main, "_run_final_review_phase") as final_review:
                main.implement_modules(root, root, [requirement("UNCHANGED")], root)
            for check in [design, dependencies, browser, tests, final_review]:
                check.assert_not_called()
            self.assertEqual(original.read_text(), "unchanged application")

    def test_direct_final_review_audits_probe_targets_instead_of_skipping_everything(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, _, modules, _, plan = self.fixture(root)
            target = root / main.EVOLUTION_PLAN_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(plan))
            workspace = root / "workspace"
            workspace.mkdir()
            prompts = []
            selected = main._final_review_modules(root, modules)
            case = self

            class ReviewAgent:
                def __init__(self, *args):
                    self.baseline, self.pending_snapshot = {}, None
                    case.assertIn("global product-code", args[-1])

                def run(self, prompt, sync=False):
                    prompts.append(prompt)
                    self.pending_snapshot = self.baseline
                    case.assertNotIn('"node_id": "A"', prompt)
                    case.assertIn('"node_id": "B"', prompt)
                    report = []
                    for module in selected:
                        report.append(f"NODE_CHECK: {module.node_id} | PASS | implemented behavior checked")
                        report.extend(f"SCENARIO_CHECK: {spec.scenario_id} | PASS | scenario checked"
                                      for spec in main._scenario_test_specs(module))
                    report.append("FINAL_REVIEW_AUDIT: NO_ISSUES")
                    return SimpleNamespace(error=None, final_response="\n".join(report))

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    pass

            with patch.object(main, "IsolatedAgent", ReviewAgent), \
                 patch.object(main, "_run_scenario_tests") as tests, \
                 patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 redirect_stdout(io.StringIO()):
                main._run_final_review_phase(latest, root, modules, root, None)
            self.assertEqual([module.node_id for module in selected], ["B", "C", "D"])
            self.assertEqual(len(prompts), 1)
            tests.assert_not_called()

    def test_final_review_only_entrypoint_keeps_probe_selected_nodes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, _, modules, _, plan = self.fixture(root)
            target = root / main.EVOLUTION_PLAN_PATH
            target.parent.mkdir(parents=True)
            target.write_text(json.dumps(plan))
            args = SimpleNamespace(requirement_path=str(latest), output_dir=str(root), final_review_only=True)
            with patch.object(main, "parse_args", return_value=args), \
                 patch.object(main, "copy_skills_to_output", return_value=root), \
                 patch.object(main, "_prepare_checkpoint_repo"), \
                 patch.object(main, "_ensure_dependencies", return_value=set()), \
                 patch.object(main, "_checkpoint_dependency_repairs"), \
                 patch.object(main, "_ensure_playwright_browser"), \
                 patch.object(main, "_run_final_review_phase") as review:
                self.assertEqual(main.main(), 0)
            review.assert_called_once()
            self.assertEqual([module.node_id for module in review.call_args.args[2]], ["B", "C", "D"])

    def test_final_review_repairs_shared_code_and_gates_only_probe_allowed_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, _, modules, _, plan = self.fixture(root)
            output = root / "project"
            plan_path = output / main.EVOLUTION_PLAN_PATH
            plan_path.parent.mkdir(parents=True)
            plan_path.write_text(json.dumps(plan))
            shared = output / "backend/src/shared.js"
            shared.parent.mkdir(parents=True)
            shared.write_text("// existing shared implementation\n")
            seed = output / main.SEED_DIRECTORY / "empty.json"
            seed.parent.mkdir(parents=True)
            seed.write_text("{}")
            for module in modules:
                for spec in main._scenario_test_specs(module):
                    test = output / spec.test_file
                    test.parent.mkdir(parents=True)
                    test.write_text("// ARC_BENCH_SEED: empty.json\n"
                                    "const {test}=require('@playwright/test'); test('flow',()=>{});\n")
            commit_baseline(output)
            selected = main._final_review_modules(output, modules)
            events, workspaces = [], []
            case = self

            class ReviewAgent(IsolatedAgent):
                def __init__(self, workspace, target, requirements, role, files, model, instructions):
                    self.workspace, self.output_dir, self.requirements_dir = workspace, target, requirements
                    self.role, self.test_files = role, files
                    self.authorize_commit, self.commit_message = False, None
                    self.baseline, self.pending_snapshot = self._snapshot(), None
                    workspaces.append(workspace)

                def run(self, prompt, sync=False):
                    case.assertIn("['B', 'C', 'D']", prompt)
                    if not events:
                        events.append("audit")
                        report = []
                        for module in selected:
                            status = "ISSUE" if module.node_id == "B" else "PASS"
                            report.append(f"NODE_CHECK: {module.node_id} | {status} | checked behavior")
                            report.extend(f"SCENARIO_CHECK: {spec.scenario_id} | {status} | checked scenario"
                                          for spec in main._scenario_test_specs(module))
                        report.append("FINAL_REVIEW_AUDIT: ISSUES_FOUND")
                        response = "\n".join(report)
                    elif self.authorize_commit:
                        events.append("commit")
                        self.commit_message = "Final review: fix probe-selected nodes"
                        subprocess.run(["git", "add", "backend/src/shared.js"], cwd=self.workspace, check=True)
                        subprocess.run(["git", "commit", "-qm", self.commit_message], cwd=self.workspace, check=True)
                        response = "Committed verified repair"
                    else:
                        events.append("repair")
                        (self.workspace / "backend/src/shared.js").write_text("// shared fix required by node B\n")
                        response = "Fixed node B through its shared implementation"
                    current = self._snapshot()
                    self._changed_files(current)
                    self.pending_snapshot = current
                    return SimpleNamespace(error=None, final_response=response)

                def close(self):
                    pass

            def gate(workspace, specs):
                events.append("gate")
                expected = {spec.test_file for module in selected for spec in main._scenario_test_specs(module)}
                case.assertEqual({spec.test_file for spec in specs}, expected)
                return True, "selected tests passed"

            try:
                with patch.object(main, "IsolatedAgent", ReviewAgent), \
                     patch.object(main, "_run_scenario_tests", side_effect=gate), \
                     redirect_stdout(io.StringIO()):
                    main._run_final_review_phase(latest, output, modules, Path(main.__file__).parent / "skills", None)
                self.assertEqual(events, ["audit", "repair", "gate", "commit"])
                self.assertEqual(shared.read_text(), "// shared fix required by node B\n")
                message = subprocess.run(["git", "log", "-1", "--format=%s"], cwd=output,
                                         check=True, capture_output=True, text=True).stdout.strip()
                self.assertEqual(message, "Final review: fix probe-selected nodes")
                self.assertEqual(json.loads(plan_path.read_text()), plan)
            finally:
                for workspace in workspaces:
                    shutil.rmtree(workspace)

    def test_resume_without_original_plan_stops_before_paid_agent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            latest, baseline, modules, _, _ = self.fixture(root)
            with patch.object(main, "_initial_baseline_requirements", return_value=baseline), \
                 patch.object(main, "IsolatedAgent") as agent:
                with self.assertRaisesRegex(RuntimeError, "Cannot resume optimized"):
                    main._evolution_execution_modules(latest, root, modules, None, resume_completed=1)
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
