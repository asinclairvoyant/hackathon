"""Offline checks of two-round input delivery and preservation of inherited design."""
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import hashlib
import json
import re
import shutil
import tempfile
import unittest

import yaml
import main
from test_evolution_test_reuse import commit_baseline


SOURCE = Path(main.__file__).resolve().parent


class EvolutionUpdateTests(unittest.TestCase):
    def latest(self, directory, task, nodes):
        names = {"sheet": "Evolution Requirements for an Online Spreadsheet Data Workspace",
                 "github": "GitHub Collaboration Platform Core Requirements"}
        directory.mkdir()
        (directory / "requirements.yaml").write_text(yaml.safe_dump({
            "id": "ROOT", "name": names[task], "children": nodes,
        }), encoding="utf-8")
        return main.load_root_modules(directory)

    def test_both_initial_documents_are_unmodified_complete_copies(self):
        for task, leaves in [("sheet", 24), ("github", 47)]:
            bundled = SOURCE / f"baseline-requirements/{task}/requirements.yaml"
            original = SOURCE / f"arcbench-hackathon-requirements-new/hackathon--{task}/requirements.yaml"
            self.assertEqual(bundled.read_bytes(), original.read_bytes())
            self.assertEqual(len(main.load_root_modules(bundled.parent)), leaves)

    def test_both_test_and_implement_receive_only_the_matching_previous_node(self):
        for task in ["sheet", "github"]:
            with self.subTest(task=task), tempfile.TemporaryDirectory() as directory:
                old = main.load_root_modules(SOURCE / f"baseline-requirements/{task}")
                previous = old[0]
                node = {**previous.subtree, "description": "NEW unique latest contract",
                        "scenarios": [{"id": previous.node_id + "-SCN-1", "name": "new behavior"}]}
                req = Path(directory) / "requirements"
                module = self.latest(req, task, [node])[0]
                specs = main._scenario_test_specs(module)
                prompts = [main._test_prompt(module, req, [], Path("/skills"), "handoff", specs,
                                             has_existing_tests=True),
                           main._module_prompt(module, req, [], Path("/skills"), "handoff", specs)]
                for prompt in prompts:
                    self.assertIn("Previous node requirement (initial-round YAML", prompt)
                    old_yaml = re.search(r"Previous node requirement \(initial-round YAML[^\n]*\n```yaml\n(.*?)\n```",
                                         prompt, re.S).group(1)
                    self.assertEqual(yaml.safe_load(old_yaml)["description"], previous.subtree["description"])
                    self.assertIn("NEW unique latest contract", prompt)
                    self.assertNotIn(old[-1].subtree["description"], prompt)
                self.assertIn("UPDATE this node's tests", prompts[0])
                self.assertIn("test phase has already updated", prompts[1])

    def test_new_sheet_node_does_not_inherit_an_unrelated_old_contract(self):
        with tempfile.TemporaryDirectory() as directory:
            req = Path(directory) / "requirements"
            module = self.latest(req, "sheet", [{"id": "REQ-6-1-1", "name": "Freeze headings",
                "description": "New freezing contract", "scenarios": [{"name": "freeze"}]}])[0]
            prompt = main._test_prompt(module, req, [], Path("/skills"), "handoff",
                                       main._scenario_test_specs(module), has_existing_tests=False)
            self.assertIn("no same-ID initial-round node exists for REQ-6-1-1", prompt)
            self.assertIn("Current-node tests are absent: create", prompt)
            self.assertNotIn("Previous ancestors", prompt)

    def test_sheet_probe_receives_the_initial_document_for_every_evolution_node(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            old = main.load_root_modules(SOURCE / "baseline-requirements/sheet")
            nodes = [{**item.subtree, "description": "Latest updated contract"} for item in old[:10]]
            req, output = root / "requirements", root / "output"
            modules = self.latest(req, "sheet", nodes)
            output.mkdir()
            (output / "app.js").write_text("inherited")
            commit_baseline(output)
            calls = []
            case = self

            class Probe:
                def __init__(self, workspace, *args):
                    self.workspace = workspace
                    self.process = SimpleNamespace(poll=lambda: None)
                    self.baseline, self.pending_snapshot = {}, None
                    case.assertEqual((workspace / "baseline-requirements.yaml").read_bytes(),
                                     (SOURCE / "baseline-requirements/sheet/requirements.yaml").read_bytes())
                    case.assertFalse((workspace / "app.js").exists())

                def run(self, prompt, sync=False):
                    node = prompt.split("Probe node ", 1)[1].split(".", 1)[0]
                    calls.append(node)
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(error=None, final_response=json.dumps({
                        "node_id": node, "baseline_present": True, "baseline_node_id": node,
                        "status": "modified", "reason": "Compared this fixture's two contracts",
                    }))

                def retry_unpromoted_probe_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "IsolatedAgent", Probe):
                selected, _ = main._evolution_execution_modules(req, output, modules, None)
            self.assertEqual(calls, [module.node_id for module in modules])
            self.assertEqual(len(selected), 10)
            self.assertIsNone(main._probe_test_directories(output))
            plan = json.loads((output / main.EVOLUTION_PLAN_PATH).read_text())
            self.assertEqual(plan["baseline_sha256"], hashlib.sha256(
                (SOURCE / "baseline-requirements/sheet/requirements.yaml").read_bytes()).hexdigest())

    def test_design_and_reviewer_get_both_rounds_and_preserve_previous_docs(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            req, output = root / "requirements", root / "output"
            self.latest(req, "sheet", [{"id": "REQ-6", "name": "New navigation",
                "children": [{"id": "REQ-6-1-1", "name": "Freeze rows", "description": "Latest freeze"}]}])
            output.mkdir()
            old_path = output / "docs/architecture-1-2-3-4-5.md"
            old_path.parent.mkdir()
            old_path.write_text("# Previous design\nKeep formula engine and workbook persistence.")
            (output / "app.js").write_text("inherited application")
            commit_baseline(output)
            old_bytes = old_path.read_bytes()
            stage = "docs/node-designs/req_6_1_1.md"
            target_node = {"node_id": "REQ-6-1-1", "status": "new", "baseline_node_id": None, "document_path": stage}
            events = []
            case = self

            class Design:
                def __init__(self, workspace, target, requirements, role, allowed, model, instructions):
                    self.workspace, self.output, self.role = workspace, target, role
                    self.process = SimpleNamespace(poll=lambda: None)
                    case.assertEqual((workspace / "baseline-requirements.yaml").read_bytes(),
                                     (SOURCE / "baseline-requirements/sheet/requirements.yaml").read_bytes())
                    case.assertEqual((workspace / "requirements.yaml").read_bytes(),
                                     (req / "requirements.yaml").read_bytes())
                    case.assertEqual((workspace / old_path.relative_to(output)).read_bytes(), old_bytes)
                    case.assertEqual(allowed, {stage})
                    case.assertIn("smallest, simplest change", instructions)
                    if role == "design":
                        case.assertIn("Write a separate design for this target node", instructions)
                    else:
                        case.assertIn("unified review", instructions)
                    case.assertIn('"node_id": "REQ-6-1-1"', instructions)
                    events.append(role)

                def run(self, prompt, sync=False):
                    case.assertIn("baseline-requirements.yaml", prompt)
                    case.assertIn("not the complete application", prompt)
                    case.assertIn('"status": "new"', prompt)
                    if self.role == "design":
                        (self.workspace / stage).parent.mkdir(parents=True, exist_ok=True)
                        (self.workspace / stage).write_text(
                            "# Updated design\nKeep the inherited formula engine and workbook persistence. "
                            "Extend worksheet view state to handle frozen headings; preserve existing editing contracts.\n")
                    return SimpleNamespace(error=None, final_response="DESIGN_REVIEW: PASS")

                def sync_changes(self):
                    (self.output / stage).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(self.workspace / stage, self.output / stage)

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "IsolatedAgent", Design):
                main._run_design_phase(req, output, None, [target_node])
            self.assertEqual(events, ["design", "design-review"])
            self.assertEqual(old_path.read_bytes(), old_bytes)
            self.assertFalse((output / "baseline-requirements.yaml").exists())
            self.assertFalse((output / "requirements.yaml").exists())
            self.assertFalse((output / main.DESIGN_DOCUMENT).exists())
            self.assertIn("inherited formula engine", (output / stage).read_text())


if __name__ == "__main__":
    unittest.main()
