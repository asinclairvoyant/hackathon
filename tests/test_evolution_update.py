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
from dataclasses import replace

import yaml
import main
from test_evolution_test_reuse import commit_baseline


SOURCE = Path(main.__file__).resolve().parent


class NodeRequirementPromptTests(unittest.TestCase):
    def node(self, node_id, description, **fields):
        return {"id": node_id, "name": node_id, "description": description,
                "scenarios": [{"name": "scenario"}], **fields}

    def document(self, directory, children, **fields):
        directory.mkdir()
        (directory / "requirements.yaml").write_text(yaml.safe_dump(
            self.node("ROOT", "shared root", children=children, **fields), sort_keys=False), encoding="utf-8")
        return main.load_root_modules(directory)

    def blocks(self, module, latest, baseline):
        specs = main._scenario_test_specs(module)
        with patch.object(main, "_initial_baseline_requirements", return_value=baseline / "requirements.yaml"):
            prompts = [main._test_prompt(module, latest, [], Path("/skills"), "handoff", specs),
                       main._module_prompt(module, latest, [], Path("/skills"), "handoff", specs)]
        results = []
        for prompt in prompts:
            blocks = [(title.strip(), yaml.safe_load(content)) for title, content in re.findall(
                r"([^\n]+):\n```yaml\n(.*?)\n```", prompt, re.S)]
            results.append([(title, value) for title, value in blocks
                            if "ancestors" in title.lower() or "node requirement" in title.lower()])
        self.assertEqual(results[0], results[1])
        return results[0]

    def test_modified_context_changes_are_displayed_before_their_own_leaf(self):
        for changed in ["ancestor", "dependency"]:
            with self.subTest(changed=changed), tempfile.TemporaryDirectory() as directory:
                old, latest = Path(directory) / "old", Path(directory) / "latest"
                dependency = self.node("DEP", "old dependency", dependencies=[], scenarios=[{"name": "dep"}])
                leaf = self.node("REQ-1-1", "old leaf", dependencies=["DEP"], scenarios=[{"name": "old"}])
                parent = self.node("REQ-1", "old ancestor", children=[leaf])
                self.document(old, [dependency, parent])
                new_parent = {**parent, "description": "new ancestor" if changed == "ancestor" else "old ancestor",
                              "children": [{**leaf, "description": "new leaf", "scenarios": [{"name": "new"}]}]}
                modules = self.document(latest, [
                    {**dependency, "description": "new dependency" if changed == "dependency" else "old dependency"},
                    new_parent])
                blocks = self.blocks(modules[-1], latest, old)
                self.assertEqual(len(blocks), 4)
                self.assertTrue(blocks[0][0].startswith("Previous ancestors"))
                self.assertTrue(blocks[1][0].startswith("Previous node"))
                self.assertTrue(blocks[2][0].startswith("New ancestors"))
                self.assertTrue(blocks[3][0].startswith("New node"))
                self.assertEqual(blocks[1][1]["scenarios"], leaf["scenarios"])
                self.assertEqual(blocks[3][1]["scenarios"], [{"name": "new"}])
                for index in [0, 2]:
                    for node in blocks[index][1]["ancestors"] + blocks[index][1]["dependencies"]:
                        self.assertNotIn("scenarios", node)
                        self.assertNotIn("children", node)

    def test_identical_or_missing_context_is_shared_and_displayed_once(self):
        for missing in ["none", "ancestors", "dependencies", "both"]:
            with self.subTest(missing=missing), tempfile.TemporaryDirectory() as directory:
                old, latest = Path(directory) / "old", Path(directory) / "latest"
                dependency = self.node("DEP", "dependency")
                leaf = self.node("REQ-1-1", "old leaf", dependencies=["DEP"])
                parent = self.node("REQ-1", "ancestor", children=[leaf])
                self.document(old, [dependency, parent])
                module = self.document(latest, [dependency, {**parent, "children": [{**leaf, "description": "new leaf"}]}])[-1]
                if missing in {"ancestors", "both"}:
                    module = replace(module, ancestor_path=())
                if missing in {"dependencies", "both"}:
                    module = replace(module, dependency_context=(),
                                     subtree={key: value for key, value in module.subtree.items() if key != "dependencies"})
                blocks = self.blocks(module, latest, old)
                self.assertEqual(len(blocks), 3)
                self.assertTrue(blocks[0][0].startswith("Common ancestors"))
                self.assertEqual([node["id"] for node in blocks[0][1]["dependencies"]], ["DEP"])
                self.assertEqual(blocks[1][1]["description"], "old leaf")
                self.assertEqual(blocks[2][1]["description"], "new leaf")

    def test_dependency_order_does_not_duplicate_equivalent_context(self):
        with tempfile.TemporaryDirectory() as directory:
            old, latest = Path(directory) / "old", Path(directory) / "latest"
            leaf = self.node("REQ-1", "leaf", dependencies=["DEP-A", "DEP-B"])
            dependencies = [self.node("DEP-A", "a"), self.node("DEP-B", "b")]
            self.document(old, [*dependencies, leaf])
            module = self.document(latest, [*dependencies, {**leaf, "dependencies": ["DEP-B", "DEP-A"]}])[-1]
            blocks = self.blocks(module, latest, old)
            self.assertEqual(len(blocks), 3)
            self.assertTrue(blocks[0][0].startswith("Common ancestors"))

    def test_modified_node_with_dependency_absent_from_latest_document_uses_common_context(self):
        with tempfile.TemporaryDirectory() as directory:
            old, latest = Path(directory) / "old", Path(directory) / "latest"
            leaf = self.node("REQ-1", "old leaf", dependencies=["DEP"])
            self.document(old, [self.node("DEP", "dependency"), leaf])
            module = self.document(latest, [{**leaf, "description": "new leaf"}])[0]
            self.assertEqual(module.dependency_context, ())
            blocks = self.blocks(module, latest, old)
            self.assertEqual(len(blocks), 3)
            self.assertTrue(blocks[0][0].startswith("Common ancestors"))
            self.assertEqual(blocks[0][1]["dependencies"][0]["id"], "DEP")

    def test_new_node_recovers_missing_numbered_ancestors_and_transitive_dependencies(self):
        with tempfile.TemporaryDirectory() as directory:
            old, latest = Path(directory) / "old", Path(directory) / "latest"
            self.document(old, [self.node("BASE", "base dependency"),
                self.node("DEP", "dependency", dependencies=["BASE"]),
                self.node("REQ-1", "ancestor", dependencies=["DEP"], children=[self.node("REQ-1-1", "unrelated old leaf")])])
            module = self.document(latest, [self.node("REQ-1-2", "new leaf", dependencies=["DEP"])])[0]
            blocks = self.blocks(module, latest, old)
            self.assertEqual(len(blocks), 2)
            self.assertTrue(blocks[0][0].startswith("New ancestors"))
            self.assertEqual([node["id"] for node in blocks[0][1]["ancestors"]], ["ROOT", "REQ-1"])
            self.assertEqual([node["id"] for node in blocks[0][1]["dependencies"]], ["BASE", "DEP"])
            self.assertNotIn("unrelated old leaf", str(blocks))
            self.assertEqual(blocks[1][1]["id"], "REQ-1-2")

    def test_new_context_and_explicit_dependency_removal_take_precedence(self):
        with tempfile.TemporaryDirectory() as directory:
            old, latest = Path(directory) / "old", Path(directory) / "latest"
            leaf = self.node("REQ-1", "old leaf", dependencies=["DEP"])
            self.document(old, [self.node("DEP", "old dependency"), leaf])
            module = self.document(latest, [self.node("DEP", "new dependency"), {**leaf, "dependencies": []}])[-1]
            blocks = self.blocks(module, latest, old)
            self.assertEqual(len(blocks), 4)
            self.assertEqual(blocks[2][1]["dependencies"], [])
            new_module = replace(module, node_id="REQ-2", subtree=self.node("REQ-2", "new leaf", dependencies=["DEP"]))
            blocks = self.blocks(new_module, latest, old)
            self.assertEqual(blocks[0][1]["dependencies"][0]["description"], "new dependency")

    def test_no_baseline_has_only_latest_context_and_node(self):
        with tempfile.TemporaryDirectory() as directory:
            latest = Path(directory) / "latest"
            module = self.document(latest, [self.node("REQ-1", "latest leaf")])[0]
            with patch.object(main, "_initial_baseline_requirements", return_value=None):
                prompt = main._node_requirement_prompt(module, latest)
            self.assertEqual(prompt.count("```yaml"), 2)
            self.assertNotIn("Previous", prompt)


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
            self.assertIn("New ancestors and transitive prerequisite nodes", prompt)
            self.assertIn("Current-node tests are absent: create", prompt)
            self.assertNotIn("Previous ancestors", prompt)

    def test_sheet_probe_compares_every_evolution_node_in_one_turn(self):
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
                    calls.append(prompt)
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(error=None, final_response=json.dumps({
                        "skipped_node_ids": [], "decisions": [
                            {"node_id": module.node_id, "baseline_present": False,
                             "baseline_node_id": module.node_id, "status": "modified"} for module in modules],
                    }))

                def retry_unpromoted_probe_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    shutil.rmtree(self.workspace)

            with patch.object(main, "IsolatedAgent", Probe):
                selected, _ = main._evolution_execution_modules(req, output, modules, None)
            self.assertEqual(len(calls), 1)
            self.assertEqual(json.loads(calls[0].splitlines()[-1]),
                             [{"node_id": module.node_id, "name": module.name} for module in modules])
            self.assertEqual(len(selected), 10)
            self.assertIsNone(main._probe_test_directories(output))
            plan = json.loads((output / main.EVOLUTION_PLAN_PATH).read_text())
            self.assertEqual(plan["baseline_sha256"], hashlib.sha256(
                (SOURCE / "baseline-requirements/sheet/requirements.yaml").read_bytes()).hexdigest())
            self.assertTrue(all(item["baseline_present"] is True for item in plan["decisions"]))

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
