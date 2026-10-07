from __future__ import annotations

import hashlib
import io
import json
import os
import shlex
import subprocess
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import yaml
import main
from agent_isolation import IsolatedAgent, prepare_agent_workspace, _merge_test_traceability, freeze_initial_template, initial_template_path, verify_linked_dependencies


def leaf(node_id: str, dependencies: list[str] | None = None, index: int = 1, total: int = 4) -> main.RequirementModule:
    node = {"id": node_id, "name": node_id, "dependencies": dependencies or [], "description": f"description {node_id}",
        "scenarios": [{"name": "flow", "steps": [{"keyword": "THEN", "content": "visible result"}]}]}
    return main.RequirementModule(index, total, node_id, node_id, node)


def seed_path(root: Path, name: str = "empty-state.json") -> Path:
    path = root / main.SEED_DIRECTORY / name
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def write_seeded_test(path: Path, source: str, name: str = "empty-state.json",
                      payload: dict | None = None) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"// ARC_BENCH_SEED: {name}\n" + source)
    fixture = seed_path(path.parents[4], name) if path.parts[-4] == "test-e2e" else None
    if fixture is None:
        raise AssertionError(f"Unexpected test location: {path}")
    fixture.write_text(json.dumps(payload if payload is not None else {}))
    return fixture


class TemplateCopyTests(unittest.TestCase):
    @staticmethod
    def commit_platform_baseline(output: Path) -> None:
        for command in (
            ["git", "init", "-q"],
            ["git", "config", "user.name", "Test"],
            ["git", "config", "user.email", "test@localhost"],
            ["git", "add", "-A"],
            ["git", "commit", "-qm", "implemented platform baseline"],
        ):
            subprocess.run(command, cwd=output, check=True)

    def test_platform_files_preserved_even_when_application_source_is_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            for base in (template, output):
                (base / 'frontend').mkdir(parents=True)
                (base / 'backend').mkdir()
            (template / 'frontend/package.json').write_text('bundled frontend')
            (template / 'backend/package.json').write_text('bundled backend')
            (template / 'ARCHITECTURE.md').write_text('generic architecture')
            (template / 'AGENTS.md').write_text('generic agent guidance')
            (template / 'template.yaml').write_text('metadata')
            (output / 'frontend/package.json').write_text('platform frontend')
            (output / 'backend/package.json').write_text('platform backend')
            (output / 'deploy.sh').write_text('platform deploy')
            (output / 'backend/keep.js').write_text('keep')

            with patch('sys.stdout', new_callable=io.StringIO) as log:
                state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'missing')
            self.assertIn('platform template preserved', log.getvalue())
            self.assertIn('platform_state=missing bundled_copy=skipped', log.getvalue())
            self.assertEqual((output / 'frontend/package.json').read_text(), 'platform frontend')
            self.assertEqual((output / 'backend/package.json').read_text(), 'platform backend')
            self.assertFalse((output / 'ARCHITECTURE.md').exists())
            self.assertFalse((output / 'AGENTS.md').exists())
            self.assertEqual((output / 'backend/keep.js').read_text(), 'keep')
            self.assertFalse((output / 'template.yaml').exists())

    def test_untouched_origin_application_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            (template / 'frontend/src').mkdir(parents=True)
            (output / 'frontend/src').mkdir(parents=True)
            (template / 'frontend/src/App.tsx').write_text('bundled app')
            (output / 'frontend/src/App.tsx').write_text('origin app')
            (output / 'requirements').mkdir()
            (output / 'requirements/requirements.yaml').write_text('task requirements')
            fingerprint = hashlib.sha256(b'origin app').hexdigest()

            with patch.object(main, 'PLATFORM_ORIGIN_SOURCE_SHA256', {'frontend/src/App.tsx': fingerprint}):
                state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'origin')
            self.assertEqual((output / 'frontend/src/App.tsx').read_text(), 'origin app')
            self.assertEqual((output / 'requirements/requirements.yaml').read_text(), 'task requirements')

    def test_implemented_platform_is_not_overlaid(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            (template / 'frontend/src').mkdir(parents=True)
            (output / 'frontend/src/pages').mkdir(parents=True)
            (template / 'frontend/src/App.tsx').write_text('bundled app')
            (output / 'frontend/src/App.tsx').write_text('origin app')
            (output / 'frontend/src/pages/Feature.tsx').write_text('implemented REQ-1/2')
            self.commit_platform_baseline(output)
            fingerprint = hashlib.sha256(b'origin app').hexdigest()

            with patch.object(main, 'PLATFORM_ORIGIN_SOURCE_SHA256', {'frontend/src/App.tsx': fingerprint}):
                with patch('sys.stdout', new_callable=io.StringIO) as log:
                    state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'existing')
            self.assertIn('platform template preserved', log.getvalue())
            self.assertIn('platform_state=existing bundled_copy=skipped', log.getvalue())
            self.assertIn('Git history is optional', log.getvalue())
            self.assertEqual((output / 'frontend/src/App.tsx').read_text(), 'origin app')
            self.assertEqual((output / 'frontend/src/pages/Feature.tsx').read_text(), 'implemented REQ-1/2')
            self.assertFalse((output / 'ARCHITECTURE.md').exists())
            original_head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=output, check=True,
                                           capture_output=True, text=True).stdout.strip()
            with patch('sys.stdout', new_callable=io.StringIO) as checkpoint_log:
                main._prepare_checkpoint_repo(output, Path(main.__file__).parent / 'skills')
            preserved_head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=output, check=True,
                                            capture_output=True, text=True).stdout.strip()
            self.assertEqual(preserved_head, original_head)
            self.assertIn('git_history=preserved', checkpoint_log.getvalue())

    def test_modified_origin_source_is_existing_platform_even_without_new_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            (template / 'backend/src').mkdir(parents=True)
            (output / 'backend/src').mkdir(parents=True)
            (template / 'backend/src/app.js').write_text('bundled app')
            (output / 'backend/src/app.js').write_text('implemented REQ-3/4')
            self.commit_platform_baseline(output)
            fingerprint = hashlib.sha256(b'origin app').hexdigest()

            with patch.object(main, 'PLATFORM_ORIGIN_SOURCE_SHA256', {'backend/src/app.js': fingerprint}):
                state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'existing')
            self.assertEqual((output / 'backend/src/app.js').read_text(), 'implemented REQ-3/4')

    def test_small_unimplemented_origin_variant_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            for base in (template, output):
                (base / 'backend/src').mkdir(parents=True)
                (base / 'frontend/src/pages').mkdir(parents=True)
            (template / 'backend/src/app.js').write_text('bundled backend' * 100)
            (template / 'frontend/src/App.tsx').write_text('bundled frontend' * 100)
            (output / 'backend/src/app.js').write_text("app.get('/api/health', healthHandler);\n")
            (output / 'frontend/src/App.tsx').write_text(
                '<Routes><Route path="/" element={<HomePage />} /></Routes>\n'
            )
            (output / 'frontend/src/pages/HomePage.tsx').write_text(
                'function HomePage() { return <main><div /></main>; }\n'
            )
            origin_fingerprints = {
                path.relative_to(output).as_posix(): hashlib.sha256(b'other origin revision').hexdigest()
                for path in (output / 'backend/src').rglob('*') if path.is_file()
            }
            origin_fingerprints.update({
                path.relative_to(output).as_posix(): hashlib.sha256(b'other origin revision').hexdigest()
                for path in (output / 'frontend/src').rglob('*') if path.is_file()
            })

            with patch.object(main, 'PLATFORM_ORIGIN_SOURCE_SHA256', origin_fingerprints):
                state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'origin-variant')
            self.assertEqual((output / 'frontend/src/App.tsx').read_text(),
                             '<Routes><Route path="/" element={<HomePage />} /></Routes>\n')

    def test_platform_project_does_not_require_any_bundled_template(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output = root / 'platform'
            output.mkdir()
            files = {'backend/src/app.js': 'platform application',
                     'docs/architecture.md': 'initial-round design',
                     'frontend/package.json': 'platform dependencies',
                     'requirements/requirements.yaml': 'platform task input'}
            for relative, content in files.items():
                path = output / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(content)
            before = {p.relative_to(output).as_posix(): p.read_bytes()
                      for p in output.rglob('*') if p.is_file()}
            with patch.object(main.shutil, 'copytree', side_effect=AssertionError('No template copy allowed')), \
                 patch.object(main.shutil, 'copy2', side_effect=AssertionError('No template copy allowed')):
                main.copy_template_contents(root / 'absent-bundled-template', output)
            after = {p.relative_to(output).as_posix(): p.read_bytes()
                     for p in output.rglob('*') if p.is_file()}
            self.assertEqual(after, before)

    def test_missing_or_empty_platform_project_fails_without_bundled_fallback(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'bundled-template'
            template.mkdir()
            (template / 'README.md').write_text('Do not install this')
            output = root / 'platform'
            with self.assertRaisesRegex(FileNotFoundError, 'Platform-prepared'):
                main.copy_template_contents(template, output)
            self.assertFalse(output.exists())
            output.mkdir()
            with self.assertRaisesRegex(RuntimeError, 'replacement is disabled'):
                main.copy_template_contents(template, output)
            self.assertEqual(list(output.iterdir()), [])

    def test_small_implemented_platform_is_preserved_despite_origin_layout(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            for base in (template, output):
                (base / 'backend/src').mkdir(parents=True)
                (base / 'frontend/src/pages').mkdir(parents=True)
            (template / 'backend/src/app.js').write_text('bundled backend' * 100)
            (template / 'frontend/src/App.tsx').write_text('bundled frontend' * 100)
            (output / 'backend/src/app.js').write_text("app.get('/api/health', healthHandler);\n")
            (output / 'frontend/src/App.tsx').write_text(
                '<Routes><Route path="/" element={<HomePage />} /></Routes>\n'
            )
            (output / 'frontend/src/pages/HomePage.tsx').write_text(
                'function HomePage() { return <main><button>Save</button></main>; }\n'
            )
            self.commit_platform_baseline(output)
            origin_fingerprints = {
                path.relative_to(output).as_posix(): hashlib.sha256(b'other origin revision').hexdigest()
                for source_root in ('backend/src', 'frontend/src')
                for path in (output / source_root).rglob('*') if path.is_file()
            }

            with patch.object(main, 'PLATFORM_ORIGIN_SOURCE_SHA256', origin_fingerprints):
                state = main.copy_template_contents(template, output)

            self.assertEqual(state, 'existing')
            self.assertIn('<button>Save</button>', (output / 'frontend/src/pages/HomePage.tsx').read_text())
            self.assertEqual((output / 'frontend/src/App.tsx').read_text(), '<Routes><Route path="/" element={<HomePage />} /></Routes>\n')

    def test_implemented_platform_without_git_history_gets_new_baseline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            (template / 'frontend/src').mkdir(parents=True)
            (output / 'frontend/src').mkdir(parents=True)
            (template / 'frontend/src/App.tsx').write_text('bundled app')
            (output / 'frontend/src/App.tsx').write_text('implemented app')

            self.assertEqual(main.copy_template_contents(template, output), 'existing')
            self.assertFalse((output / '.git').exists())
            with patch('sys.stdout', new_callable=io.StringIO) as log:
                main._prepare_checkpoint_repo(output, Path(main.__file__).parent / 'skills')

            self.assertEqual((output / 'frontend/src/App.tsx').read_text(), 'implemented app')
            self.assertIn('git_history=initialized', log.getvalue())
            head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=output, check=True,
                                  capture_output=True, text=True).stdout.strip()
            self.assertTrue(head)
            committed = subprocess.run(['git', 'show', 'HEAD:frontend/src/App.tsx'], cwd=output,
                                       check=True, capture_output=True, text=True).stdout
            self.assertEqual(committed, 'implemented app')

    def test_implemented_platform_with_unborn_git_repo_gets_baseline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            template = root / 'template'
            output = root / 'output'
            (template / 'frontend/src').mkdir(parents=True)
            (output / 'frontend/src').mkdir(parents=True)
            (template / 'frontend/src/App.tsx').write_text('bundled app')
            (output / 'frontend/src/App.tsx').write_text('implemented app')
            subprocess.run(["git", "init", "-q"], cwd=output, check=True)

            self.assertEqual(main.copy_template_contents(template, output), 'existing')
            main._prepare_checkpoint_repo(output, Path(main.__file__).parent / 'skills')
            head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=output, check=True,
                                  capture_output=True, text=True).stdout.strip()
            self.assertTrue(head)
            self.assertEqual((output / 'frontend/src/App.tsx').read_text(), 'implemented app')


class DesignPhaseTests(unittest.TestCase):
    def test_design_prompt_requires_bounded_structural_yaml_review(self):
        instructions = main._design_developer_instructions()
        prompt = main._design_prompt()
        self.assertIn("Never run `cat requirements.yaml`", instructions)
        self.assertIn("even in consecutive chunks", instructions)
        self.assertIn("under about 8,000 characters", instructions)
        self.assertIn("Parse its tree", prompt)
        self.assertIn("Read leaf descriptions without their", prompt)
        self.assertIn("Read the exact scenario steps only", prompt)
        self.assertIn("Loading the entire YAML internally with PyYAML is fine", prompt)
        self.assertIn("3,000 characters", prompt)
        self.assertRegex(main._design_developer_instructions(), r"3,000\s+characters")
        self.assertRegex(main._design_review_developer_instructions(), r"3,000\s+characters")
        self.assertIn("check docs/", prompt.lower())

    def test_design_budget_is_per_node(self):
        self.assertEqual(main.DESIGN_PROMPT_CHARS_PER_NODE, 3_000)
        self.assertEqual(main.DESIGN_MAX_CHARS_PER_NODE, 4_000)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / "docs/node-designs/req_1.md"
            target.parent.mkdir(parents=True)
            target.write_text("x" * 4_000)
            self.assertEqual(len(main._validate_design_document(root, str(target.relative_to(root)))), 4_000)
            target.write_text("x" * 4_001)
            with self.assertRaisesRegex(RuntimeError, "100-4000"):
                main._validate_design_document(root, str(target.relative_to(root)))

    def test_role_prompts_do_not_require_using_every_template_component(self):
        instructions = (
            main._design_developer_instructions(),
            main._test_developer_instructions(Path("/skills")),
            main._implement_developer_instructions(Path("/skills")),
        )
        for prompt in instructions:
            self.assertRegex(prompt, r"template scaffold and public\s+component libraries")
            self.assertRegex(prompt, r"(?:need not|do not need)(?: to)? use every supplied")

    def test_design_runs_before_leaf_work_and_commits_only_document(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            stage_document = "docs/node-designs/req_1.md"
            output.mkdir()
            requirements.mkdir()
            (requirements / "requirements.yaml").write_text(
                "id: ROOT\nchildren:\n- id: REQ-1\n  description: full design input\n"
            )
            (output / "README.md").write_text("starter application")
            (output / "docs").mkdir()
            (output / "docs/architecture-0.md").write_text("Earlier-stage design")
            (output / main.DESIGN_DOCUMENT).write_text("Existing overall architecture")
            for command in (
                ["git", "init", "-q"],
                ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "README.md", "docs"],
                ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=output, check=True)

            events = []

            class DesignAgent:
                def __init__(self, workspace, output_dir, requirements_dir, role,
                             allowed_files, model, instructions):
                    self.workspace, self.output_dir = workspace, output_dir
                    self.role = role
                    self.process = SimpleNamespace(poll=lambda: None)
                    self.assertEqual = unittest.TestCase().assertEqual
                    self.assertIn = unittest.TestCase().assertIn
                    self.assertIn(role, {"design", "design-review"})
                    self.assertEqual(allowed_files, {stage_document, main.DESIGN_DOCUMENT})
                    self.assertEqual((workspace / "README.md").read_text(), "starter application")
                    self.assertEqual((workspace / "docs/architecture-0.md").read_text(), "Earlier-stage design")
                    self.assertEqual(
                        (workspace / "requirements.yaml").read_bytes(),
                        (requirements_dir / "requirements.yaml").read_bytes(),
                    )
                    events.append(("start", role))

                def run(self, prompt, *, sync=True):
                    self.assertEqual(sync, False)
                    assert "./requirements.yaml" in prompt
                    assert "full design input" not in prompt
                    target = self.workspace / stage_document
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if self.role == "design":
                        target.write_text(
                            "# Architecture\n\nUse one authoritative state and atomic mutation boundary. "
                            "Every branch action creates a new commit. Preserve behavior across reloads.\n"
                        )
                        return SimpleNamespace(error=None)
                    self.assertIn("Every branch action", target.read_text())
                    target.write_text(target.read_text().replace(
                        "Every branch action creates a new commit.",
                        "Creating a branch points to an existing commit.",
                    ))
                    return SimpleNamespace(error=None, final_response=(
                        "Corrected the branch rule against REQ-1.\nDESIGN_REVIEW: REVISED"
                    ))

                def sync_changes(self):
                    target = self.output_dir / stage_document
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes((self.workspace / stage_document).read_bytes())

                def close(self):
                    pass

            with patch.object(main, "IsolatedAgent", DesignAgent):
                main._run_design_phase(requirements, output, "test-model",
                                       [{"node_id": "REQ-1", "document_path": stage_document}])
            self.assertTrue((output / stage_document).is_file())
            self.assertTrue((output / main.DESIGN_DOCUMENT).is_file())
            committed = subprocess.run(
                ["git", "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"],
                cwd=output, check=True, capture_output=True, text=True,
            ).stdout.splitlines()
            self.assertEqual(set(committed), {stage_document})
            self.assertEqual(events, [("start", "design"), ("start", "design-review")])
            self.assertIn("Creating a branch points to an existing commit.",
                          (output / stage_document).read_text())
            self.assertEqual((output / main.DESIGN_DOCUMENT).read_text(), "Existing overall architecture")
            self.assertEqual((output / "docs/architecture-0.md").read_text(), "Earlier-stage design")
            self.assertNotIn("Every branch action", (output / main.DESIGN_DOCUMENT).read_text())
            message = subprocess.run(
                ["git", "log", "-1", "--format=%s"], cwd=output,
                check=True, capture_output=True, text=True,
            ).stdout.strip()
            self.assertEqual(message, "design: review all node plans")
            self.assertFalse((output / "requirements.yaml").exists())

    def test_design_updates_overall_architecture_in_place_and_reviews_both_documents(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            (requirements / "requirements.yaml").write_text("id: ROOT\nchildren:\n- id: REQ-1\n")
            architecture = output / main.DESIGN_DOCUMENT
            architecture.parent.mkdir()
            inherited_detail = "Keep existing storage and API contracts.\n" * 150
            architecture.write_text("# Architecture\nAlways rebuild state.\n" + inherited_detail)
            historical = output / "docs/architecture-0.md"
            historical.write_text("Historical architecture")
            for command in (
                ["git", "init", "-q"], ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "docs"], ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=output, check=True)
            node_path = "docs/node-designs/req_1.md"
            case = self

            class DesignAgent(IsolatedAgent):
                def __init__(self, workspace, output_dir, requirements_dir, role,
                             allowed_files, model, instructions):
                    self.workspace, self.output_dir, self.requirements_dir = workspace, output_dir, requirements_dir
                    self.role, self.test_files = role, allowed_files
                    self.baseline, self.pending_snapshot = self._snapshot(), None
                    self.process = SimpleNamespace(poll=lambda: None)
                    case.assertEqual(allowed_files, {node_path, main.DESIGN_DOCUMENT})
                    case.assertIn("docs/architecture.md outdated", instructions)

                def run(self, prompt, *, sync=True):
                    target = self.workspace / main.DESIGN_DOCUMENT
                    if self.role == "design":
                        node = self.workspace / node_path
                        node.parent.mkdir(parents=True)
                        node.write_text("# REQ-1\nReuse existing modules and change only this node's state update.\n" * 3)
                        target.write_text(target.read_text().replace("Always rebuild state.", "Reuse state."))
                        response = "Updated an outdated state decision for REQ-1."
                    else:
                        target.write_text(target.read_text().replace("Reuse state.", "Reuse compatible state; invalidate changed entries."))
                        response = "Corrected only the overall state rule for REQ-1.\nDESIGN_REVIEW: REVISED"
                    current = self._snapshot()
                    self._changed_files(current)
                    self.pending_snapshot = current
                    return SimpleNamespace(error=None, final_response=response)

                def close(self):
                    pass

            with patch.object(main, "IsolatedAgent", DesignAgent):
                main._run_design_phase(requirements, output, None,
                                       [{"node_id": "REQ-1", "document_path": node_path}])
            self.assertIn("Reuse compatible state; invalidate changed entries.", architecture.read_text())
            self.assertIn(inherited_detail, architecture.read_text())
            self.assertGreater(len(architecture.read_text()), main.DESIGN_MAX_CHARS_PER_NODE)
            self.assertEqual(historical.read_text(), "Historical architecture")
            self.assertEqual(sorted(path.name for path in (output / "docs").glob("architecture-*.md")),
                             ["architecture-0.md"])
            committed = subprocess.run(
                ["git", "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"],
                cwd=output, check=True, capture_output=True, text=True,
            ).stdout.splitlines()
            self.assertEqual(set(committed), {node_path, main.DESIGN_DOCUMENT})

    def test_one_design_session_handles_all_nodes_before_one_unified_review(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            (requirements / "requirements.yaml").write_text("id: ROOT\nchildren:\n- id: A\n- id: B\n")
            architecture = output / main.DESIGN_DOCUMENT
            architecture.parent.mkdir()
            architecture.write_text("Existing overall architecture")
            for command in (
                ["git", "init", "-q"], ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "docs"], ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=output, check=True)
            targets = [{"node_id": node, "status": "new", "baseline_node_id": None,
                        "document_path": f"docs/node-designs/{node.lower()}.md"} for node in ("A", "B")]
            events, sessions = [], []
            case = self

            class DesignAgent(IsolatedAgent):
                def __init__(self, workspace, output_dir, requirements_dir, role,
                             allowed_files, model, instructions):
                    self.workspace, self.output_dir, self.requirements_dir = workspace, output_dir, requirements_dir
                    self.role, self.test_files = role, allowed_files
                    self.baseline, self.pending_snapshot = self._snapshot(), None
                    self.process = SimpleNamespace(poll=lambda: None)
                    sessions.append(self)
                    events.append(("start", role))
                    if role == "design":
                        case.assertIn("ONE persistent design session", instructions)
                    else:
                        case.assertIn("unified review", instructions)
                        for target in targets:
                            case.assertTrue((workspace / target["document_path"]).is_file())

                def run(self, prompt, *, sync=True):
                    if self.role == "design":
                        target = next(json.loads(line.strip()) for line in prompt.splitlines()
                                      if line.strip().startswith("{"))
                        node = target["node_id"]
                        events.append(("design", node))
                        case.assertEqual(self.test_files, {target["document_path"], main.DESIGN_DOCUMENT})
                        other = targets[1] if node == "A" else targets[0]
                        with case.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
                            self._changed_files({**self._snapshot(), other["document_path"]: "forbidden"})
                        if node == "B":
                            case.assertIn("SAME session", prompt)
                            case.assertTrue((self.workspace / targets[0]["document_path"]).is_file())
                        document = self.workspace / target["document_path"]
                        document.parent.mkdir(parents=True, exist_ok=True)
                        document.write_text(f"# Node {node}\nReuse existing interfaces for this node's minimal implementation.\n" * 3)
                        response = "Draft complete"
                    else:
                        events.append(("review", "A+B"))
                        case.assertIn('"node_id": "A"', prompt)
                        case.assertIn('"node_id": "B"', prompt)
                        document = self.workspace / targets[0]["document_path"]
                        document.write_text(document.read_text() + "Coordinate shared state with node B.\n")
                        response = "Checked both nodes and shared state.\nDESIGN_REVIEW: REVISED"
                    current = self._snapshot()
                    self._changed_files(current)
                    self.pending_snapshot = current
                    return SimpleNamespace(error=None, final_response=response)

                def close(self):
                    events.append(("close", self.role))

            with patch.object(main, "IsolatedAgent", DesignAgent):
                main._run_design_phase(requirements, output, None, targets)
            self.assertEqual([agent.role for agent in sessions], ["design", "design-review"])
            self.assertEqual(events, [("start", "design"), ("design", "A"), ("design", "B"),
                                     ("close", "design"), ("start", "design-review"),
                                     ("review", "A+B"), ("close", "design-review")])
            self.assertIn("Coordinate shared state with node B.",
                          (output / targets[0]["document_path"]).read_text())
            commit_count = subprocess.run(["git", "rev-list", "--count", "HEAD"], cwd=output,
                                          check=True, capture_output=True, text=True).stdout.strip()
            self.assertEqual(commit_count, "2")

    def test_existing_overall_design_cannot_be_deleted_or_emptied(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            node_path = "docs/node-designs/req_1.md"
            node = root / node_path
            node.parent.mkdir(parents=True)
            node.write_text("A complete minimal node plan. " * 6)
            architecture = root / main.DESIGN_DOCUMENT
            allowed = {node_path, main.DESIGN_DOCUMENT}
            for missing in (True, False):
                if not missing:
                    architecture.write_text("  \n")
                with self.assertRaisesRegex(RuntimeError, "must remain a nonempty regular file"):
                    main._validate_design_outputs(root, node_path, allowed)

    def test_design_review_requires_consistent_explicit_verdict(self):
        self.assertEqual(main._validate_design_review_response(
            "Checked constraints.\nDESIGN_REVIEW: PASS", changed=False,
        ), "PASS")
        self.assertEqual(main._validate_design_review_response(
            "Fixed a contradiction.\nDESIGN_REVIEW: REVISED", changed=True,
        ), "REVISED")
        with self.assertRaisesRegex(RuntimeError, "must end"):
            main._validate_design_review_response("Looks good", changed=False)
        with self.assertRaisesRegex(RuntimeError, "disagrees"):
            main._validate_design_review_response("DESIGN_REVIEW: PASS", changed=True)

    def test_failed_review_prevents_design_checkpoint(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            (requirements / "requirements.yaml").write_text(
                "id: ROOT\nchildren:\n- id: REQ-1\n"
            )
            (output / "README.md").write_text("starter")
            for command in (
                ["git", "init", "-q"],
                ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "README.md"],
                ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=output, check=True)

            class DesignAgent:
                def __init__(self, workspace, output_dir, *args):
                    self.workspace, self.output_dir = workspace, output_dir
                    self.process = SimpleNamespace(poll=lambda: None)

                def run(self, prompt, *, sync=True):
                    target = self.workspace / "docs/node-designs/req_1.md"
                    target.parent.mkdir(parents=True)
                    target.write_text("# Architecture\n" + "A valid design sentence. " * 8)
                    return SimpleNamespace(error=None)

                def sync_changes(self):
                    target = self.output_dir / "docs/node-designs/req_1.md"
                    target.parent.mkdir(parents=True)
                    target.write_bytes((self.workspace / "docs/node-designs/req_1.md").read_bytes())

                def close(self):
                    pass

            with patch.object(main, "IsolatedAgent", DesignAgent), \
                 patch.object(main, "_run_design_review_phase", side_effect=RuntimeError("review failed")):
                with self.assertRaisesRegex(RuntimeError, "review failed"):
                    main._run_design_phase(requirements, output, "test-model",
                                           [{"node_id": "REQ-1", "document_path": "docs/node-designs/req_1.md"}])
            message = subprocess.run(
                ["git", "log", "-1", "--format=%s"], cwd=output,
                check=True, capture_output=True, text=True,
            ).stdout.strip()
            self.assertEqual(message, "baseline")
            self.assertTrue((output / "docs/node-designs/req_1.md").is_file())

    def test_design_document_validation_rejects_missing_or_long_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaisesRegex(RuntimeError, "did not create"):
                main._validate_design_document(root)
            target = root / main.DESIGN_DOCUMENT
            target.parent.mkdir(parents=True)
            target.write_text("x" * 4_000)
            self.assertEqual(len(main._validate_design_document(root)), 4_000)
            target.write_text("x" * 4_001)
            with self.assertRaisesRegex(RuntimeError, "100-4000"):
                main._validate_design_document(root)

    def test_design_agent_is_document_only_and_implement_cannot_edit_it(self):
        agent = object.__new__(IsolatedAgent)
        agent.baseline = {
            "README.md": "original", "requirements.yaml": "original",
            main.DESIGN_DOCUMENT: "original",
        }
        agent.role, agent.test_files = "design", {main.DESIGN_DOCUMENT}
        self.assertEqual(
            agent._changed_files({**agent.baseline, main.DESIGN_DOCUMENT: "revised"}),
            {main.DESIGN_DOCUMENT},
        )
        with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
            agent._changed_files({**agent.baseline, "README.md": "revised"})
        with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
            agent._changed_files({**agent.baseline, "requirements.yaml": "revised"})
        agent.role = "implement"
        with self.assertRaisesRegex(RuntimeError, "read-only"):
            agent._changed_files({**agent.baseline, main.DESIGN_DOCUMENT: "revised"})
        with self.assertRaisesRegex(RuntimeError, "read-only"):
            agent._changed_files({**agent.baseline, "docs/architecture-1-2.md": "revised"})
        with self.assertRaisesRegex(RuntimeError, "read-only"):
            agent._changed_files({**agent.baseline, "docs/node-designs/req_1.md": "new"})
        self.assertEqual(agent._changed_files({**agent.baseline, "backend/src/app.js": "new"}),
                         {"backend/src/app.js"})
        self.assertEqual(agent._changed_files({**agent.baseline, ".gitignore": "new"}),
                         {".gitignore"})
        for protected in (
            "backend/playwright.config.js", "backend/src/database/prepare_e2e.js",
            "backend/src/database/test_harness.js", "backend/test-e2e/helpers/setup.js",
            "backend/test-e2e/requirements/req_1/scenario.spec.js",
            "backend/test-e2e/seeds/example.json", ".codex/skills/checkpoint/SKILL.md",
            "requirements/requirements.yaml",
        ):
            with self.subTest(protected=protected), self.assertRaises(main.AgentScopeViolation) as raised:
                agent._changed_files({**agent.baseline, protected: "changed"})
            self.assertIn(protected, raised.exception.paths)
        agent.role = "design-review"
        with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
            agent._changed_files({**agent.baseline, "README.md": "revised"})


class FinalReviewTests(unittest.TestCase):
    @staticmethod
    def write_stage_requirements(requirements: Path) -> None:
        requirements.mkdir(exist_ok=True)
        (requirements / "requirements.yaml").write_text(yaml.safe_dump({
            "id": "ROOT",
            "children": [{"id": "REQ-1", "scenarios": [{"name": "flow", "steps": []}]}],
        }))

    def test_audit_scope_requires_nonleaf_leaf_and_scenario_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            requirements = Path(directory)
            (requirements / "requirements.yaml").write_text(yaml.safe_dump({
                "id": "ROOT", "children": [{
                    "id": "REQ-1", "description": "parent contract", "children": [
                        {"id": "REQ-1-1", "scenarios": [{"name": "first"}, {"name": "second"}]},
                    ],
                }],
            }))
            scope = main._final_review_scopes(requirements)[0]
            self.assertEqual(scope.node_ids, ("REQ-1", "REQ-1-1"))
            self.assertEqual(scope.scenario_ids, ("REQ-1-1-SCN-1", "REQ-1-1-SCN-2"))
            last_leaf_only = (
                "NODE_CHECK: REQ-1-1 | PASS | leaf code found\n"
                "SCENARIO_CHECK: REQ-1-1-SCN-1 | PASS | test passed\n"
                "FINAL_REVIEW_AUDIT: NO_ISSUES"
            )
            with self.assertRaisesRegex(RuntimeError, "missing=.*REQ-1"):
                main._validate_final_review_audit(last_leaf_only, scope)
            complete = (
                "NODE_CHECK: REQ-1 | PASS | parent rule enforced\n"
                "NODE_CHECK: REQ-1-1 | PASS | leaf behavior observed\n"
                "SCENARIO_CHECK: REQ-1-1-SCN-1 | PASS | first flow observed\n"
                "SCENARIO_CHECK: REQ-1-1-SCN-2 | PASS | second flow observed\n"
                "FINAL_REVIEW_AUDIT: NO_ISSUES"
            )
            self.assertEqual(main._validate_final_review_audit(complete, scope), "NO_ISSUES")

    def test_multiple_top_level_requirements_use_one_review_session(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            requirements.mkdir()
            output.mkdir()
            workspace.mkdir()
            (requirements / "requirements.yaml").write_text(yaml.safe_dump({
                "id": "ROOT", "children": [
                    {"id": "REQ-1", "children": [
                        {"id": "REQ-1-1", "scenarios": [{"name": "first"}]},
                    ]},
                    {"id": "REQ-2", "scenarios": [{"name": "second"}]},
                ],
            }))
            modules = main.load_root_modules(requirements)
            events = []

            class ReviewAgent:
                def __init__(self, *args, **kwargs):
                    events.append("session-start")
                    self.baseline = {}
                    self.pending_snapshot = None

                def run(self, prompt, *, sync=True):
                    self.pending_snapshot = self.baseline
                    if "satisfies REQ-1," in prompt:
                        events.append("REQ-1")
                        response = (
                            "NODE_CHECK: REQ-1 | PASS | parent rule checked\n"
                            "NODE_CHECK: REQ-1-1 | PASS | leaf behavior checked\n"
                            "SCENARIO_CHECK: REQ-1-1-SCN-1 | PASS | first flow checked\n"
                        )
                    else:
                        events.append("REQ-2")
                        response = (
                            "NODE_CHECK: REQ-2 | PASS | second behavior checked\n"
                            "SCENARIO_CHECK: REQ-2-SCN-1 | PASS | second flow checked\n"
                        )
                    return SimpleNamespace(error=None, final_response=response + "FINAL_REVIEW_AUDIT: NO_ISSUES")

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    events.append("session-close")

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", ReviewAgent), \
                 patch.object(main, "_run_scenario_tests") as tests, \
                 patch.object(main, "_run_checkpoint") as checkpoint, \
                 patch("sys.stdout", new_callable=io.StringIO) as log:
                main._run_final_review_phase(requirements, output, modules, root, None)
            self.assertEqual(events, ["session-start", "REQ-1", "REQ-2", "session-close"])
            for scope in ("REQ-1", "REQ-2"):
                self.assertTrue(any(
                    "[audit-complete]" in line and f"scope={scope}" in line
                    and "attempt=1/2" in line and "verdict=NO_ISSUES" in line
                    for line in log.getvalue().splitlines()
                ))
            tests.assert_not_called()
            checkpoint.assert_not_called()

    def test_invalid_audit_is_retried_once_then_next_top_level_is_audited(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            requirements.mkdir()
            output.mkdir()
            workspace.mkdir()
            (requirements / "requirements.yaml").write_text(yaml.safe_dump({
                "id": "ROOT", "children": [
                    {"id": "REQ-1", "children": [
                        {"id": "REQ-1-1", "scenarios": [{"name": "first"}]},
                    ]},
                    {"id": "REQ-2", "scenarios": [{"name": "second"}]},
                ],
            }))
            turns = []

            class ReviewAgent:
                def __init__(self, *args, **kwargs):
                    self.baseline = {}
                    self.pending_snapshot = None

                def run(self, prompt, *, sync=True):
                    self.pending_snapshot = self.baseline
                    if "failed runner validation" in prompt:
                        turns.append("REQ-1-retry")
                        assert "missing=" in prompt
                        response = (
                            "NODE_CHECK: REQ-1-1 | PASS | only leaf checked\n"
                            "SCENARIO_CHECK: REQ-1-1-SCN-1 | PASS | first flow checked\n"
                        )
                    elif "satisfies REQ-1," in prompt:
                        turns.append("REQ-1-first")
                        response = (
                            "NODE_CHECK: REQ-1-1 | PASS | only leaf checked\n"
                            "SCENARIO_CHECK: REQ-1-1-SCN-1 | PASS | first flow checked\n"
                        )
                    else:
                        turns.append("REQ-2-first")
                        response = (
                            "NODE_CHECK: REQ-2 | PASS | second node checked\n"
                            "SCENARIO_CHECK: REQ-2-SCN-1 | PASS | second flow checked\n"
                        )
                    return SimpleNamespace(error=None, final_response=response + "FINAL_REVIEW_AUDIT: NO_ISSUES")

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", ReviewAgent), \
                 patch.object(main, "_run_scenario_tests") as tests, \
                 patch("sys.stdout", new_callable=io.StringIO) as stdout, \
                 patch("sys.stderr", new_callable=io.StringIO) as stderr:
                main._run_final_review_phase(
                    requirements, output, main.load_root_modules(requirements), root, None,
                )
            self.assertEqual(turns, ["REQ-1-first", "REQ-1-retry", "REQ-2-first"])
            self.assertIn("scope=REQ-1 moving_to_next_scope=true", stdout.getvalue())
            self.assertTrue(any(
                "[audit-complete]" in line and "scope=REQ-2" in line
                and "attempt=1/2" in line and "verdict=NO_ISSUES" in line
                for line in stdout.getvalue().splitlines()
            ))
            self.assertIn("unresolved=['REQ-1']", stderr.getvalue())
            self.assertNotIn("All top-level requirements audited: NO_ISSUES", stdout.getvalue())
            tests.assert_not_called()

    def test_audit_correction_is_accepted_in_same_session(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            self.write_stage_requirements(requirements)
            output.mkdir()
            workspace.mkdir()
            prompts = []

            class ReviewAgent:
                def __init__(self, *args, **kwargs):
                    self.baseline = {}
                    self.pending_snapshot = None

                def run(self, prompt, *, sync=True):
                    prompts.append(prompt)
                    self.pending_snapshot = self.baseline
                    if len(prompts) == 1:
                        return SimpleNamespace(error=None, final_response=(
                            "NODE_CHECK: REQ-1 | PASS | node checked\n"
                            "FINAL_REVIEW_AUDIT: NO_ISSUES"
                        ))
                    return SimpleNamespace(error=None, final_response=(
                        "NODE_CHECK: REQ-1 | PASS | node checked\n"
                        "SCENARIO_CHECK: REQ-1-SCN-1 | PASS | scenario checked\n"
                        "FINAL_REVIEW_AUDIT: NO_ISSUES"
                    ))

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", ReviewAgent), \
                 patch("sys.stdout", new_callable=io.StringIO) as stdout, \
                 patch("sys.stderr", new_callable=io.StringIO):
                main._run_final_review_phase(requirements, output, [leaf("REQ-1")], root, None)
            self.assertEqual(len(prompts), 2)
            self.assertIn("REQ-1-SCN-1", prompts[1])
            self.assertTrue(any(
                "[audit-complete]" in line and "attempt=2/2" in line
                and "verdict=NO_ISSUES" in line
                for line in stdout.getvalue().splitlines()
            ))

    def test_no_issues_ends_without_repair_tests_or_commit(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            self.write_stage_requirements(requirements)
            output.mkdir()
            workspace.mkdir()
            turns = []

            class NoIssuesAgent:
                def __init__(self, *args, **kwargs):
                    self.baseline = {}
                    self.pending_snapshot = None

                def run(self, prompt, *, sync=True):
                    turns.append(prompt)
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(
                        error=None,
                        final_response=(
                            "NODE_CHECK: REQ-1 | PASS | endpoint and UI match YAML\n"
                            "SCENARIO_CHECK: REQ-1-SCN-1 | PASS | scenario behavior verified\n"
                            "FINAL_REVIEW_AUDIT: NO_ISSUES"
                        ),
                    )

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", NoIssuesAgent), \
                 patch.object(main, "_run_scenario_tests") as tests, \
                 patch.object(main, "_run_checkpoint") as checkpoint, \
                 patch("sys.stdout", new_callable=io.StringIO) as log:
                main._run_final_review_phase(requirements, output, [leaf("REQ-1")], root, None)
            self.assertEqual(len(turns), 1)
            tests.assert_not_called()
            checkpoint.assert_not_called()
            self.assertIn("SKIPPED repair, tests, and commit", log.getvalue())

    def test_final_review_includes_existing_prior_stage_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            previous = root / "backend/test-e2e/requirements/req_1/scenario_001.spec.js"
            previous.parent.mkdir(parents=True)
            previous.write_text("test('prior', () => {});\n")
            specs = main._final_review_test_specs(root, [leaf("REQ-3")])
            self.assertIn(previous.relative_to(root).as_posix(), {spec.test_file for spec in specs})
            self.assertIn(main._scenario_test_specs(leaf("REQ-3"))[0].test_file,
                          {spec.test_file for spec in specs})

    def test_final_review_scope_allows_product_and_added_tests_but_protects_contracts(self):
        agent = object.__new__(IsolatedAgent)
        agent.role = "final-review"
        agent.baseline = {
            "backend/src/app.js": "old", "backend/test-e2e/seeds/old.json": "old",
            "backend/test-e2e/requirements/req_1/scenario_001.spec.js": "old",
            "docs/architecture.md": "old", "requirements.yaml": "old",
        }
        current = {**agent.baseline, "backend/src/app.js": "new",
                   "backend/test-e2e/requirements/req_1/scenario_001.spec.js": "new",
                   "backend/test-e2e/seeds/new.json": "new"}
        self.assertEqual(agent._changed_files(current), {
            "backend/src/app.js", "backend/test-e2e/requirements/req_1/scenario_001.spec.js",
            "backend/test-e2e/seeds/new.json",
        })
        for protected in ("requirements.yaml", "docs/architecture.md",
                          "backend/test-e2e/seeds/old.json", "backend/playwright.config.js"):
            with self.subTest(protected=protected), self.assertRaisesRegex(RuntimeError, "outside implementation/test scope"):
                agent._changed_files({**agent.baseline, protected: "changed"})

    def test_final_review_failure_does_not_block_official_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            self.write_stage_requirements(requirements)
            output.mkdir()
            workspace.mkdir()

            class BrokenAgent:
                def __init__(self, *args, **kwargs):
                    pass

                def run(self, *args, **kwargs):
                    return SimpleNamespace(error=RuntimeError("provider unavailable"))

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", BrokenAgent), \
                 patch("sys.stderr", new_callable=io.StringIO) as log:
                self.assertIsNone(main._run_final_review_phase(
                    requirements, output, [leaf("REQ-1")], root, None,
                ))
            self.assertIn("continuing to official tests", log.getvalue())
            self.assertIn("provider unavailable", log.getvalue())

    def test_final_review_logs_issues_before_repair_and_commits_after_gate(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            requirements = root / "requirements"
            output = root / "output"
            workspace = root / "workspace"
            self.write_stage_requirements(requirements)
            output.mkdir()
            workspace.mkdir()
            events = []

            class ReviewAgent:
                def __init__(self, *args, **kwargs):
                    self.baseline = {}
                    self.pending_snapshot = None
                    self.authorize_commit = False
                    self.commit_message = None

                def run(self, prompt, *, sync=True):
                    if not self.authorize_commit and self.pending_snapshot is None and not events:
                        events.append("audit")
                        self.pending_snapshot = self.baseline
                        return SimpleNamespace(error=None, final_response=(
                            "NODE_CHECK: REQ-1 | ISSUE | missing result\n"
                            "SCENARIO_CHECK: REQ-1-SCN-1 | ISSUE | result not observable\n"
                            "FINAL_REVIEW_AUDIT: ISSUES_FOUND"
                        ))
                    if self.authorize_commit:
                        events.append("commit")
                        self.commit_message = "Final review: verify current stage"
                    else:
                        events.append("repair")
                    self.pending_snapshot = self.baseline
                    return SimpleNamespace(error=None, final_response="done")

                def retry_unpromoted_final_review_turn(self):
                    self.pending_snapshot = None

                def sync_changes(self):
                    events.append("sync")

                def close(self):
                    pass

            with patch.object(main, "prepare_agent_workspace", return_value=workspace), \
                 patch.object(main, "IsolatedAgent", ReviewAgent), \
                 patch.object(main, "_final_review_old_test_changes", return_value={}), \
                 patch.object(main, "_validate_scenario_tests"), \
                 patch.object(main, "_run_scenario_tests", side_effect=lambda *args: (events.append("gate") or True, "passed")), \
                 patch.object(main, "_run_checkpoint", return_value={"committed": True, "head": "abc"}), \
                 patch("sys.stdout", new_callable=io.StringIO) as log:
                main._run_final_review_phase(requirements, output, [leaf("REQ-1")], root, None)
            self.assertEqual(events, ["audit", "repair", "gate", "commit", "sync"])
            self.assertLess(log.getvalue().index("[issues-before-fix]"), log.getvalue().index("[gate]"))

    def test_final_review_logs_necessary_old_test_changes_but_not_additions(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            workspace = root / "workspace"
            spec = main._scenario_test_specs(leaf("REQ-1"))[0]
            original = root / spec.test_file
            revised = workspace / spec.test_file
            original.parent.mkdir(parents=True)
            revised.parent.mkdir(parents=True)
            original.write_text("test('old', () => { expect(true).toBe(true); });\n")
            revised.write_text(original.read_text() + "test('new', () => {});\n")
            self.assertEqual(main._final_review_old_test_changes(root, workspace, [spec]), {})
            revised.write_text("test('old', () => { expect(false).toBe(true); });\n")
            changes = main._final_review_old_test_changes(root, workspace, [spec])
            self.assertIn("expect(false)", changes[spec.test_file])
            with patch("sys.stdout", new_callable=io.StringIO) as log:
                with self.assertRaisesRegex(RuntimeError, "without a per-file"):
                    main._log_final_review_old_test_changes(changes, "done", 1)
            self.assertIn("MISSING NECESSITY", log.getvalue())
            response = (
                f"OLD_TEST_CHANGE: {spec.test_file} | corrected an invented assertion | "
                "REQ-1 scenario flow says the opposite\n"
            )
            with patch("sys.stdout", new_callable=io.StringIO) as log:
                main._log_final_review_old_test_changes(changes, response, 2)
            self.assertIn("[OLD TEST MODIFIED]", log.getvalue())
            self.assertIn("WHY NECESSARY: REQ-1 scenario flow", log.getvalue())
            self.assertIn("ACTUAL DIFF:", log.getvalue())


class DependencySetupTests(unittest.TestCase):
    def setup_project(self, directory):
        root = Path(directory)
        for name in ('backend', 'frontend'):
            project = root / name
            project.mkdir()
            (project / 'node_modules').mkdir()
            manifest = {'name': name, 'dependencies': {'runtime': '^1.0.0'},
                        'devDependencies': {'vitest': '^4.0.16'}}
            (project / 'package.json').write_text(json.dumps(manifest))
            (project / 'package-lock.json').write_text(json.dumps({'lockfileVersion': 3,
                'packages': {'': manifest}}))
        return root

    def test_playwright_case_progress_is_logged_before_process_finishes(self):
        with tempfile.TemporaryDirectory() as directory:
            command = [sys.executable, "-u", "-c", (
                "import json,os,time; "
                "open(os.environ['ARCBENCH_CASE_PROGRESS_FILE'],'a').write("
                "json.dumps({'file':'a.spec.js','title':'first case','status':'passed',"
                "'duration_ms':12,'retry':0})+'\\n'); "
                "time.sleep(0.3); print('final json')"
            )]
            stream = io.StringIO()
            with patch('sys.stdout', stream):
                result, error = main._run_playwright_with_case_progress(
                    command, cwd=Path(directory), timeout_seconds=5, env=os.environ.copy(),
                )
            self.assertIsNone(error)
            self.assertEqual(result.stdout.strip(), 'final json')
            self.assertIn('[codex][case] status=passed file=a.spec.js', stream.getvalue())

    def test_stale_lock_is_repaired_and_existing_modules_are_reinstalled(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.setup_project(directory)
            project = root / 'frontend'
            lock = project / 'package-lock.json'
            lock.write_text(json.dumps({'lockfileVersion': 3, 'packages': {'': {
                'dependencies': {'runtime': '^1.0.0'}}}}))
            self.assertFalse(main._lockfile_matches_manifest(project / 'package.json', lock))
            calls = []

            def npm(command, *, cwd, **kwargs):
                if command[1] == 'ls':
                    return subprocess.CompletedProcess(command, 0, '', ''), None
                calls.append(command)
                if '--package-lock-only' in command:
                    lock.write_text(json.dumps({'lockfileVersion': 3,
                        'packages': {'': json.loads((project / 'package.json').read_text())}}))
                return subprocess.CompletedProcess(command, 0, '', ''), None

            with patch.object(main, '_run_captured', side_effect=npm):
                changed_locks = main._ensure_dependencies(root)
            self.assertEqual(changed_locks, {'frontend/package-lock.json'})
            self.assertEqual(calls[0][:3], ['npm', 'install', '--package-lock-only'])
            self.assertEqual(calls[1], ['npm', 'ci'])
            self.assertTrue(main._lockfile_matches_manifest(project / 'package.json', lock))
            self.assertTrue((project / 'node_modules/.arcbench-manifest-sha256').exists())
            with patch.object(main, '_run_captured') as runner:
                main._ensure_dependencies(root)
                runner.assert_not_called()

    def test_unsuccessful_lock_sync_does_not_install_or_write_stamp(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.setup_project(directory)
            project = root / 'backend'
            (project / 'package-lock.json').write_text(json.dumps({'lockfileVersion': 3, 'packages': {}}))
            failed = subprocess.CompletedProcess(['npm'], 1, '', 'download integrity failed')
            with patch.object(main, '_run_captured', return_value=(failed, None)) as runner:
                with self.assertRaisesRegex(RuntimeError, 'Lockfile synchronization failed'):
                    main._ensure_dependencies(root)
                self.assertEqual(runner.call_count, 1)
            self.assertFalse((project / 'node_modules/.arcbench-manifest-sha256').exists())

    def test_successful_command_must_actually_synchronize_the_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.setup_project(directory)
            (root / 'backend/package-lock.json').write_text(json.dumps({'lockfileVersion': 3, 'packages': {}}))
            result = subprocess.CompletedProcess(['npm'], 0, '', '')
            with patch.object(main, '_run_captured', return_value=(result, None)):
                with self.assertRaisesRegex(RuntimeError, 'remains inconsistent'):
                    main._ensure_dependencies(root)

    def test_incomplete_existing_node_modules_are_not_blindly_trusted(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.setup_project(directory)
            calls = []

            def npm(command, **kwargs):
                calls.append(command)
                code = 1 if command[1] == 'ls' else 0
                return subprocess.CompletedProcess(command, code, '', 'missing package' if code else ''), None

            with patch.object(main, '_run_captured', side_effect=npm):
                main._ensure_dependencies(root)
            self.assertEqual([command[1] for command in calls], ['ls', 'ci', 'ls', 'ci'])

    def test_dependency_checkpoint_commits_only_repaired_locks_and_preserves_staged_product_work(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.setup_project(directory)

            def git(*args):
                return subprocess.run(['git', *args], cwd=root, check=True,
                    capture_output=True, text=True).stdout.strip()

            git('init', '-q')
            git('config', 'user.name', 'Test')
            git('config', 'user.email', 'test@localhost')
            (root / 'app.js').write_text('baseline')
            git('add', '-A')
            git('commit', '-qm', 'baseline')
            (root / 'app.js').write_text('pre-existing staged user work')
            git('add', 'app.js')
            lock = root / 'frontend/package-lock.json'
            payload = json.loads(lock.read_text())
            payload['packages']['']['devDependencies']['testing-tool'] = '^1.0.0'
            lock.write_text(json.dumps(payload))
            main._checkpoint_dependency_repairs(root, {'frontend/package-lock.json'})
            self.assertEqual(git('diff', '--name-only', 'HEAD^', 'HEAD'), 'frontend/package-lock.json')
            self.assertEqual(git('diff', '--cached', '--name-only'), 'app.js')


class RequirementContextTests(unittest.TestCase):
    def test_commit_prompt_prohibits_all_worktree_edits_and_warns_of_abort(self):
        prompt = main._commit_authorization_prompt(leaf("CURRENT"), "all gates passed")
        self.assertRegex(prompt, r"not to implement or fix\s+anything further")
        self.assertIn("do not create, edit,", prompt)
        self.assertIn("including temporary files", prompt)
        self.assertIn("immediately terminates this leaf's workflow", prompt)
        self.assertIn("no repair or retest opportunity", prompt)

    def test_implementation_prompts_explicitly_list_protection_and_review_budget(self):
        current = leaf("CURRENT")
        specs = main._scenario_test_specs(current)
        prompts = [main._implement_developer_instructions(Path("/skills")),
                   main._module_prompt(current, Path("/requirements"), [], Path("/skills"), "handoff", specs),
                   main._repair_prompt("wrong URL", specs), main._post_review_repair_prompt("wrong URL", specs, "review findings")]
        for prompt in prompts:
            for path in main.PROTECTED_TEST_INFRASTRUCTURE_FILES:
                self.assertIn(path, prompt)
            self.assertIn("backend/test-e2e/**/*.spec.js", prompt)
            self.assertIn("request_test_review", prompt)
        self.assertIn("four counted turns", prompts[-1])
        self.assertIn("read README.md, ARCHITECTURE.md, and AGENTS.md", prompts[1])
        self.assertIn("request review on any implementation turn", prompts[-1])
        self.assertIn("review findings", prompts[-1])
        test_prompt = main._test_prompt(current, Path("/requirements"), [], Path("/skills"), "handoff", specs)
        test_instructions = main._test_developer_instructions(Path("/skills"))
        self.assertIn(main.DESIGN_DOCUMENT, test_instructions)
        self.assertIn("NOT an acceptance oracle", test_instructions)
        self.assertIn("avoid relying on behavior not", test_instructions)
        self.assertIn("even if the snapshot", test_instructions)
        self.assertIn("a later test reviewer can correct", test_instructions)
        self.assertIn(main.DESIGN_DOCUMENT, prompts[0])
        self.assertIn("Prefer reusing or extending suitable platform", prompts[0])
        self.assertIn(".runtime/template", test_prompt)
        self.assertIn("page.goto('/')", test_prompt)
        self.assertIn("getByLabel('...', { exact: true })", test_prompt)
        self.assertIn("case-insensitive", test_prompt)
        self.assertIn("contained in another", test_prompt)
        self.assertIn("strict mode", test_prompt)
        self.assertIn("no files or changes outside these listed test files", test_prompt)
        self.assertIn("Delete all temporary files you created", test_prompt)
        self.assertIn("leave no new or modified files outside the prescribed scenario", test_instructions)
        self.assertIn("Delete every temporary file you created", test_instructions)
        self.assertIn("unless the runner explicitly sends its single", test_instructions)
        boundary_prompt = main._test_prompt(
            current, Path("/requirements"), [], Path("/skills"), "handoff", specs,
            implementation_snapshot=True,
        )
        boundary_instructions = main._test_developer_instructions(
            Path("/skills"), implementation_snapshot=True,
        )
        self.assertIn("copy of product files and prior tests in this workspace", boundary_prompt)
        self.assertIn("two positions before this one", boundary_instructions)
        self.assertNotIn("never refreshes", boundary_instructions)

    def test_test_prompt_bounds_inspection_and_supplies_exact_checkpoint_commands(self):
        current = leaf("REQ-1-1-1")
        current.subtree["scenarios"].append({
            "name": "second flow",
            "steps": [{"keyword": "THEN", "content": "another visible result"}],
        })
        specs = main._scenario_test_specs(current)
        prompt = main._test_prompt(current, Path("/requirements"), [], Path("/skills"), "handoff", specs)
        instructions = main._test_developer_instructions(Path("/skills"))

        self.assertIn("Keep workspace inspection bounded", instructions)
        self.assertIn("Do not browse application routes, pages, UI components, migrations", instructions)
        self.assertIn("specific unresolved runtime/setup question", instructions)
        self.assertIn("one focused review", instructions)
        self.assertIn("Run Playwright `--list` once", instructions)
        self.assertIn("After a successful commit, do not reread files", instructions)
        self.assertIn("Playwright `--list` discovers", prompt)
        self.assertIn("On success, stop using tools immediately", prompt)

        commands = [shlex.split(line) for line in prompt.splitlines()
                    if "arc_traceability.py upsert-test" in line]
        self.assertEqual(len(commands), len(specs))
        for command, spec in zip(commands, specs):
            payload = json.loads(command[command.index("--payload-json") + 1])
            self.assertEqual(payload, {
                "test_id": f"{current.node_id}.TEST.{spec.scenario_id}",
                "req_id": current.node_id,
                "scenario_id": spec.scenario_id,
                "type": "e2e",
                "file_path": spec.test_file,
            })
        checkpoint = next(shlex.split(line) for line in prompt.splitlines()
                          if "arc_checkpoint.py commit" in line)
        self.assertEqual(checkpoint[-2:], ["--message", "REQ-1-1-1 (tests): cover 2 scenarios"])

    def test_regression_failure_prompts_explain_old_test_risk_and_review_request(self):
        specs = main._scenario_test_specs(leaf("CURRENT"))
        for gate_report in (
            "GATE: local-regression\nFILE: old.spec.js\nERROR STACK 1: old failure",
            "- GATE: global-regression; FILE: old.spec.js; TEST: old case",
        ):
            for prompt in (
                main._repair_prompt(gate_report, specs),
                main._post_review_repair_prompt(gate_report, specs),
            ):
                self.assertIn("REGRESSION TEST WARNING", prompt)
                self.assertIn("without knowing the contracts", prompt)
                self.assertIn("its own requirement never defined", prompt)
                self.assertIn("request_test_review(reason, evidence)", prompt)
                self.assertIn("node=<ID> scenario=<ID>", prompt)
        for prompt in (
            main._repair_prompt("GATE: current-leaf\nFILE: current.spec.js", specs),
            main._post_review_repair_prompt("", specs),
        ):
            self.assertNotIn("REGRESSION TEST WARNING", prompt)

    def test_implementation_repair_prompts_keep_complete_case_failures(self):
        specs = main._scenario_test_specs(leaf("CURRENT"))
        long_stack = "stack-start-" + "x" * 30000 + "-stack-end"
        report = (
            "GATE: current-leaf\nFILE: first.spec.js\nERROR STACK 1:\n"
            + long_stack
            + "\nERROR STACK 2:\nsecond stack"
            + "\n\nGATE: local-regression\nFILE: prior.spec.js\nERROR STACK 1:\nprior stack"
        )
        for prompt in (main._repair_prompt(report, specs), main._post_review_repair_prompt(report, specs)):
            self.assertIn(long_stack, prompt)
            self.assertIn("FILE: first.spec.js", prompt)
            self.assertIn("FILE: prior.spec.js", prompt)
            self.assertIn("ERROR STACK 2:\nsecond stack", prompt)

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

    def test_split_stage_omits_unavailable_prior_requirement_context(self):
        with tempfile.TemporaryDirectory() as directory:
            root = {"id": "ROOT", "children": [
                {"id": "REQ-3", "dependencies": ["REQ-1"], "children": [
                    {"id": "REQ-3-1", "dependencies": ["REQ-2-4"],
                     "scenarios": [{"name": "current flow"}]},
                ]},
                {"id": "REQ-4", "children": [
                    {"id": "REQ-4-1", "dependencies": ["REQ-3-1"],
                     "scenarios": [{"name": "later flow"}]},
                ]},
            ]}
            Path(directory, "requirements.yaml").write_text(yaml.safe_dump(root))
            modules = main.load_root_modules(Path(directory))
            self.assertEqual([module.node_id for module in modules], ["REQ-3-1", "REQ-4-1"])
            self.assertEqual([main._node_design_document(module) for module in modules],
                             ["docs/node-designs/req_3_1.md", "docs/node-designs/req_4_1.md"])
            self.assertEqual(modules[0].dependency_context, ())
            self.assertEqual(modules[0].prerequisite_ids, ())
            self.assertEqual([node["id"] for node in modules[1].dependency_context], ["REQ-3-1"])
            context, _ = main._requirements_yaml(modules[0], [])
            self.assertEqual(yaml.safe_load(context)["dependencies"], [])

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
        unselected = leaf("UNSELECTED")
        for index, total, global_expected in ((9, 12, False), (10, 12, True), (12, 12, True)):
            with self.subTest(index=index):
                current = leaf("CURRENT", ["PREVIOUS"], index, total)
                calls: list[list[str]] = []

                def run_tests(output, specs):
                    calls.append([spec.scenario_id for spec in specs])
                    return len(calls) < 3, "gate report"

                with patch.object(main, "_working_product_changes", return_value={"app.js"}), patch.object(main, "_run_scenario_tests", side_effect=run_tests):
                    passed, report = main._run_requirement_gates(
                        Path("/unused"), current, [previous, unselected],
                        main._scenario_test_specs(current), "head",
                        {"PREVIOUS": {"app.js"}, "UNSELECTED": {"other.js"}},
                    )
                self.assertEqual(len(calls), 3 if global_expected else 2)
                self.assertEqual(passed, not global_expected)
                self.assertIn("global-regression", report)
                self.assertEqual(calls[:2], [
                    [main._scenario_test_specs(current)[0].scenario_id],
                    [main._scenario_test_specs(previous)[0].scenario_id],
                ])
                if global_expected:
                    self.assertEqual(calls[2], [main._scenario_test_specs(unselected)[0].scenario_id])
                self.assertEqual(len({scenario for call in calls for scenario in call}), sum(map(len, calls)))

    def test_scheduled_global_gate_skips_files_already_covered_by_current_and_local(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT", ["PREVIOUS"], index=10, total=12)
        calls = []

        def run_tests(output, specs):
            calls.append([spec.test_file for spec in specs])
            return True, "passed"

        with patch.object(main, "_working_product_changes", return_value={"app.js"}), patch.object(main, "_run_scenario_tests", side_effect=run_tests):
            passed, report = main._run_requirement_gates(
                Path("/unused"), current, [previous], main._scenario_test_specs(current),
                "head", {"PREVIOUS": {"app.js"}},
            )
        self.assertTrue(passed)
        self.assertEqual(len(calls), 2)
        self.assertIn("global-regression: already executed in earlier gates (2 files)", report)

    def test_failed_earlier_gate_still_fails_when_global_files_are_deduplicated(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT", ["PREVIOUS"], index=10, total=12)
        with patch.object(main, "_working_product_changes", return_value={"app.js"}), \
             patch.object(main, "_run_scenario_tests", side_effect=[
                 (False, "current failed"), (True, "local passed"),
             ]) as run_tests:
            passed, report = main._run_requirement_gates(
                Path("/unused"), current, [previous], main._scenario_test_specs(current),
                "head", {"PREVIOUS": {"app.js"}},
            )
        self.assertFalse(passed)
        self.assertEqual(run_tests.call_count, 2)
        self.assertIn("All required gates passed=False", report)

    def test_review_collects_every_failed_case_from_current_local_and_global(self):
        local = leaf("LOCAL")
        global_only = leaf("GLOBAL")
        current = leaf("CURRENT", index=10, total=12)
        details = []

        def run_tests(output, specs, review_details=None, case_errors=None):
            self.assertIsNotNone(review_details)
            for spec in specs:
                review_details.append(f"FILE: {spec.test_file}\nERROR STACK 1:\nfailed")
            return False, "bounded implementation report"

        with patch.object(main, "_working_product_changes", return_value={"changed.js"}), \
             patch.object(main, "_run_scenario_tests", side_effect=run_tests):
            passed, _ = main._run_requirement_gates(
                Path("/unused"), current, [local, global_only], main._scenario_test_specs(current),
                "head", {"LOCAL": {"changed.js"}, "GLOBAL": {"other.js"}}, None, details,
            )
        self.assertFalse(passed)
        self.assertEqual(len(details), 3)
        self.assertTrue(details[0].startswith("GATE: current-leaf\nFILE:"))
        self.assertTrue(details[1].startswith("GATE: local-regression\nFILE:"))
        self.assertTrue(details[2].startswith("GATE: global-regression\nFILE:"))

    def test_same_error_first_line_groups_cases_across_gates_without_losing_distinct_errors(self):
        local = leaf("LOCAL")
        global_only = leaf("GLOBAL")
        current = leaf("CURRENT", index=10, total=12)
        details = []

        def run_tests(output, specs, review_details=None, case_errors=None):
            self.assertIsNotNone(case_errors)
            for spec in specs:
                case_errors.append(main.FailedPlaywrightCaseError(
                    spec.test_file, f"test for {spec.scenario_id}", "failed",
                    f"same first line\nstack from {spec.test_file}",
                ))
            return False, "bounded implementation report"

        with patch.object(main, "_working_product_changes", return_value={"changed.js"}), \
             patch.object(main, "_run_scenario_tests", side_effect=run_tests):
            passed, _ = main._run_requirement_gates(
                Path("/unused"), current, [local, global_only], main._scenario_test_specs(current),
                "head", {"LOCAL": {"changed.js"}, "GLOBAL": {"other.js"}}, None, details,
            )
        self.assertFalse(passed)
        self.assertEqual(len(details), 1)
        self.assertIn("COUNT: 3", details[0])
        for gate in ("current-leaf", "local-regression", "global-regression"):
            self.assertIn(f"GATE: {gate}", details[0])
        for node in ("CURRENT", "LOCAL", "GLOBAL"):
            self.assertIn(f"requirements/{node.lower()}/", details[0].lower())
        self.assertEqual(details[0].count("ERROR STACK 1:"), 1)

        grouped = main._group_failed_case_errors([
            ("current-leaf", main.FailedPlaywrightCaseError("one.spec.js", "first", "failed", "same first line\nframe one")),
            ("local-regression", main.FailedPlaywrightCaseError("two.spec.js", "second", "failed", "same first line\nframe two")),
            ("local-regression", main.FailedPlaywrightCaseError("two.spec.js", "second", "failed", "same first line\nanother frame")),
            ("local-regression", main.FailedPlaywrightCaseError("three.spec.js", "third", "failed", "different first line\nframe three")),
            ("global-regression", main.FailedPlaywrightCaseError("four.spec.js", "fourth", "failed", None)),
        ])
        self.assertEqual(len(grouped), 3)
        self.assertIn("one.spec.js", grouped[0])
        self.assertIn("two.spec.js", grouped[0])
        self.assertIn("COUNT: 2", grouped[0])
        self.assertIn("frame one", grouped[0])
        self.assertNotIn("frame two", grouped[0])
        self.assertIn("different first line\nframe three", grouped[1])
        self.assertIn("four.spec.js", grouped[2])
        self.assertIn("Playwright returned no stack", grouped[2])

    def test_local_failure_blocks_commit_gate(self):
        a, current = leaf("A"), leaf("CURRENT", ["A"], 2, 5)
        with patch.object(main, "_working_product_changes", return_value=set()), patch.object(main, "_run_scenario_tests", side_effect=[(True, "current passed"), (False, "local failed")]):
            passed, report = main._run_requirement_gates(Path("/unused"), current, [a], main._scenario_test_specs(current), "head", {"A": set()})
        self.assertFalse(passed)
        self.assertIn("local failed", report)

    def test_reviewed_prior_leaf_runs_even_without_product_file_impact(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT", index=2, total=5)
        calls = []

        def run_tests(output, specs):
            calls.append([spec.scenario_id for spec in specs])
            return True, "passed"

        with patch.object(main, "_working_product_changes", return_value=set()), patch.object(main, "_run_scenario_tests", side_effect=run_tests):
            passed, report = main._run_requirement_gates(
                Path("/unused"), current, [previous], main._scenario_test_specs(current),
                "head", {"PREVIOUS": {"unrelated.js"}}, [previous],
            )
        self.assertTrue(passed)
        self.assertEqual(calls, [
            [spec.scenario_id for spec in main._scenario_test_specs(current)],
            [spec.scenario_id for spec in main._scenario_test_specs(previous)],
        ])
        self.assertIn("local=['PREVIOUS']", report)


class TestReviewScopeTests(unittest.TestCase):
    def test_reviewer_workspace_contains_only_past_and_current_yaml_and_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            (requirements / "requirements.yaml").write_text("SECRET_FUTURE_TREE")
            (output / "backend/src").mkdir(parents=True)
            (output / "backend/src/app.js").write_text("implementation")
            previous, current, future = leaf("PREVIOUS"), leaf("CURRENT", index=2), leaf("FUTURE", index=3)
            for item in (previous, current, future):
                spec = main._scenario_test_specs(item)[0]
                test_file = output / spec.test_file
                write_seeded_test(test_file, item.node_id, f"{item.node_id.lower()}-state.json",
                                  {"given": item.node_id})
            for args in (("init", "-q"), ("config", "user.name", "Test"),
                         ("config", "user.email", "test@localhost"), ("add", "-A"),
                         ("commit", "-qm", "baseline")):
                subprocess.run(["git", *args], cwd=output, check=True)
            allowed = {path for item in (previous, current)
                       for path in main._scenario_artifact_paths(main._scenario_test_specs(item), output)}
            workspace = prepare_agent_workspace(
                output, requirements, "test-review", allowed,
                review_yaml_files=main._review_requirement_files(current, [previous]),
            )
            self.assertEqual((workspace / "backend/src/app.js").read_text(), "implementation")
            self.assertFalse((workspace / main._scenario_test_specs(future)[0].test_file).exists())
            self.assertFalse((workspace / main.SEED_DIRECTORY / "future-state.json").exists())
            self.assertFalse((workspace / "requirements/requirements.yaml").exists())
            projected = list((workspace / "review-requirements").glob("*.yaml"))
            self.assertEqual(len(projected), 2)
            self.assertIn("scenarios:", projected[0].read_text())
            self.assertNotIn("FUTURE", "".join(path.read_text() for path in projected))

    def test_prompt_contains_failure_but_no_previous_leaf_context(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT", index=2, total=5)
        previous.subtree["scenarios"][0]["steps"][0]["content"] = "previous leaf assertion"
        prompt = main._test_review_prompt(current, ["failure and implementation evidence"])
        self.assertIn("failure and implementation evidence", prompt)
        self.assertIn("review-requirements/", prompt)
        self.assertIn("Running tests is not", prompt)
        self.assertIn("recommended unless the reports and inspected evidence are insufficient", prompt)
        self.assertNotIn("PREVIOUS", prompt)
        self.assertNotIn("previous leaf assertion", prompt)
        self.assertNotIn("handoff", prompt)

    def test_reviewer_prompt_keeps_long_latest_failure_without_truncation(self):
        long_stack = "start-" + "x" * 30000 + "-end"
        prompt = main._test_review_prompt(
            leaf("CURRENT"), [f"FILE: current.spec.js\nERROR STACK 1:\n{long_stack}"],
            {"reason": "bad selector", "evidence": ["label mismatch"]},
        )
        self.assertIn(long_stack, prompt)
        self.assertIn("bad selector", prompt)
        self.assertNotIn("Attempt 1", prompt)

    def test_requirement_projection_excludes_future_leaf_but_preserves_scenarios(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT", index=2, total=3)
        future = leaf("FUTURE", index=3, total=3)
        files = main._review_requirement_files(current, [previous])
        self.assertEqual(len(files), 2)
        self.assertTrue(all(path.startswith("review-requirements/") for path in files))
        previous_yaml = next(content for content in files.values() if "id: PREVIOUS" in content)
        self.assertIn("description PREVIOUS", previous_yaml)
        self.assertIn("scenarios:", previous_yaml)
        self.assertIn(main._scenario_test_specs(previous)[0].test_file, previous_yaml)
        self.assertIn(main._scenario_test_specs(previous)[0].test_file, previous_yaml)
        self.assertNotIn(future.node_id, str(files))

    def test_scope_allows_prior_and_current_tests_but_not_future_tests(self):
        previous = main._scenario_test_specs(leaf("PREVIOUS"))[0].test_file
        current = main._scenario_test_specs(leaf("CURRENT"))[0].test_file
        future = main._scenario_test_specs(leaf("FUTURE"))[0].test_file
        before = {previous: "old", current: "old", future: "old"}
        after = {**before, previous: "fixed", current: "fixed"}
        main._assert_review_scope(before, after, {previous, current})
        after[future] = "modified"
        with self.assertRaisesRegex(RuntimeError, "outside the current or completed leaf"):
            main._assert_review_scope(before, after, {previous, current})

    def test_final_implementation_prompt_names_reviewed_prior_tests(self):
        previous = leaf("PREVIOUS")
        current = leaf("CURRENT")
        prompt = main._post_review_repair_prompt(
            "failure", main._scenario_test_specs(current), "corrected old selector", [previous],
        )
        self.assertIn(main._scenario_test_specs(previous)[0].test_file, prompt)
        self.assertIn("declared JSON seed", prompt)
        self.assertIn("corrected old selector", prompt)


class ScenarioSeedTests(unittest.TestCase):
    def test_prompts_use_requirement_derived_seed_without_task_examples(self):
        module = leaf("REQ-1-1-1")
        spec = main._scenario_test_specs(module)[0]
        prompt = main._test_prompt(module, Path("/requirements"), [], Path("/skills"), "handoff", [spec])
        instructions = main._test_developer_instructions(Path("/skills"))
        self.assertIn(main.SEED_DIRECTORY, prompt)
        self.assertIn("// ARC_BENCH_SEED:", prompt)
        self.assertIn("Never edit an old", prompt)
        self.assertIn("current-leaf, local-regression, and global-regression", instructions)
        for hardcoded in ("Q3 Sales", "Sheet1", "Region", "workbooks", "worksheets"):
            self.assertNotIn(hardcoded, prompt + instructions)

    def test_declared_seed_validation_is_task_neutral(self):
        module = leaf("REQ-1-1-1")
        spec = main._scenario_test_specs(module)[0]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            test_path = root / spec.test_file
            test_path.parent.mkdir(parents=True)
            test_path.write_text("const {test}=require('@playwright/test'); test('case',()=>{});\n")
            with self.assertRaisesRegex(RuntimeError, "ARC_BENCH_SEED"):
                main._validate_scenario_tests(root, module, [spec])
            seed_file = f"{main.SEED_DIRECTORY}/alice-state.json"
            test_path.write_text("// ARC_BENCH_SEED: alice-state.json\nconst {test}=require('@playwright/test'); test('case',()=>{});\n")
            with self.assertRaisesRegex(RuntimeError, "regular JSON file"):
                main._validate_scenario_tests(root, module, [spec])
            seed_fixture = seed_path(root, "alice-state.json")
            seed_fixture.write_text(json.dumps({"accounts": [{"username": "alice"}]}))
            main._validate_scenario_tests(root, module, [spec])
            seed_fixture.write_text(json.dumps({"cases": {"case": {"records": [1]}},
                                             "default": {"records": []}}))
            main._validate_scenario_tests(root, module, [spec])
            self.assertNotEqual(main._test_file_hashes(root, [spec])[seed_file], "<missing>")
            seed_fixture.write_text("not JSON")
            with self.assertRaisesRegex(RuntimeError, "Invalid scenario seed JSON"):
                main._validate_scenario_tests(root, module, [spec])
            seed_fixture.write_text(json.dumps({"cases": {"case": []}}))
            with self.assertRaisesRegex(RuntimeError, "must be a JSON object"):
                main._validate_scenario_tests(root, module, [spec])
            seed_fixture.write_text(json.dumps({"records": []}))
            extra = test_path.with_suffix(".seed.json")
            extra.write_text("{}")
            with self.assertRaisesRegex(RuntimeError, "Legacy per-scenario seeds"):
                main._validate_scenario_tests(root, module, [spec])

    def test_seed_declaration_rejects_unsafe_or_ambiguous_names(self):
        spec = main._scenario_test_specs(leaf("REQ"))[0]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / spec.test_file
            source.parent.mkdir(parents=True)
            for declaration in ("../outside.json", "a..b.json", "subdir/state.json",
                                "state.json\n// ARC_BENCH_SEED: other.json"):
                source.write_text(f"// ARC_BENCH_SEED: {declaration}\n")
                with self.assertRaisesRegex(RuntimeError, "exactly one"):
                    main._seed_file_for_spec(root, spec)

    def test_new_seed_must_be_referenced_and_not_duplicate_existing_json(self):
        module = leaf("REQ")
        spec = main._scenario_test_specs(module)[0]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            existing = seed_path(root, "existing.json")
            existing.write_text('{"accounts":[{"username":"alice"}]}')
            test_file = root / spec.test_file
            write_seeded_test(test_file, "const {test}=require('@playwright/test'); test('case',()=>{});\n",
                              "existing.json", {"accounts": [{"username": "alice"}]})

            class Agent:
                workspace = root
                baseline = {f"{main.SEED_DIRECTORY}/existing.json": "old"}

                def _snapshot(self):
                    return {}

                def _changed_files(self, current):
                    return {spec.test_file}

            agent = Agent()
            main._validate_new_test_seeds(agent, [spec])
            duplicate = seed_path(root, "duplicate.json")
            duplicate.write_text('{"accounts": [{"username": "alice"}]}')
            test_file.write_text(test_file.read_text().replace("existing.json", "duplicate.json"))
            agent._changed_files = lambda current: {spec.test_file, f"{main.SEED_DIRECTORY}/duplicate.json"}
            with self.assertRaisesRegex(RuntimeError, "duplicates existing"):
                main._validate_new_test_seeds(agent, [spec])
            test_file.write_text(test_file.read_text().replace("duplicate.json", "existing.json"))
            with self.assertRaisesRegex(RuntimeError, "not declared"):
                main._validate_new_test_seeds(agent, [spec])

    def test_seed_is_protected_and_test_scope_is_exact(self):
        module = leaf("REQ-1-1-1")
        spec = main._scenario_test_specs(module)[0]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            seed_file = f"{main.SEED_DIRECTORY}/records-state.json"
            seed_fixture = write_seeded_test(root / spec.test_file,
                "const {test}=require('@playwright/test'); test('case',()=>{});\n",
                "records-state.json", {"records": []})
            protected = main._protected_test_infrastructure_hashes(root)
            self.assertIn(seed_file, protected)
            seed_fixture.write_text(json.dumps({"records": [1]}))
            with self.assertRaisesRegex(RuntimeError, "Protected Playwright/DB test infrastructure changed"):
                main._assert_protected_test_infrastructure(root, protected)
            with patch.object(main, "_changed_files", return_value=[spec.test_file, seed_file]):
                main._assert_test_phase_scope(root, module, [spec], "head")
            with patch.object(main, "_changed_files", return_value=["backend/test-e2e/requirements/req_1_1_1/extra.txt"]):
                with self.assertRaisesRegex(RuntimeError, "outside"):
                    main._assert_test_phase_scope(root, module, [spec], "head")

    def test_wrapper_names_file_and_case_for_seed_selection(self):
        spec = main._scenario_test_specs(leaf("REQ-1-1-1"))[0]
        hook = main._playwright_reset_hook(spec).decode()
        self.assertIn(json.dumps(spec.test_file), hook)
        self.assertIn("title: testInfo.title", hook)
        self.assertIn("ARC_E2E_RESET_URL", hook)

    def test_gates_keep_file_to_seed_mapping(self):
        local = leaf("LOCAL")
        global_only = leaf("GLOBAL")
        current = leaf("CURRENT", index=10, total=12)
        calls = []

        def run_tests(output, specs):
            calls.append([spec.test_file for spec in specs])
            return True, "passed"

        with patch.object(main, "_working_product_changes", return_value={"changed.js"}), \
             patch.object(main, "_run_scenario_tests", side_effect=run_tests):
            passed, _ = main._run_requirement_gates(
                Path("/unused"), current, [local, global_only], main._scenario_test_specs(current),
                "head", {"LOCAL": {"changed.js"}, "GLOBAL": {"unrelated.js"}},
            )
        self.assertTrue(passed)
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[0], [main._scenario_test_specs(current)[0].test_file])

    def test_batch_selects_each_test_declared_json_seed(self):
        first, second = main._scenario_test_specs(main.RequirementModule(
            1, 1, "REQ", "REQ", {"id": "REQ", "scenarios": [
                {"name": "default"}, {"name": "custom"},
            ]},
        ))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "frontend").mkdir()
            write_seeded_test(root / first.test_file,
                "const {test}=require('@playwright/test'); test('case',()=>{});\n", "empty-state.json")
            write_seeded_test(root / second.test_file,
                "const {test}=require('@playwright/test'); test('case',()=>{});\n",
                "custom-account.json", {"accounts": [{"username": "custom"}]})
            server_env = {}
            calls = 0

            def captured(command, **kwargs):
                nonlocal calls
                calls += 1
                if calls == 1:
                    return subprocess.CompletedProcess(command, 0, "", ""), None
                listing = {"suites": [{"file": spec.test_file, "specs": [{
                    "file": spec.test_file, "line": 1, "title": "case",
                }]} for spec in (first, second)]}
                return subprocess.CompletedProcess(command, 0, json.dumps(listing), ""), None

            def run_cases(command, **kwargs):
                wrappers = [root / "backend" / path for path in command[-2:]]
                self.assertTrue(all("title: testInfo.title" in path.read_text() for path in wrappers))
                report = {"suites": [{"file": path.relative_to(root / "backend" / "test-e2e").as_posix(),
                    "specs": [{"title": "case", "tests": [{"expectedStatus": "passed",
                    "results": [{"status": "passed"}]}]}]} for path in wrappers],
                    "stats": {"skipped": 0, "unexpected": 0, "flaky": 0}}
                return subprocess.CompletedProcess(command, 0, json.dumps(report), ""), None

            class Server:
                stopped = False

                def poll(self):
                    return 0 if self.stopped else None

                def terminate(self):
                    self.stopped = True

                def wait(self, timeout=None):
                    return 0

            def start_server(*args, **kwargs):
                server_env.update(kwargs["env"])
                return Server()

            class Response(io.BytesIO):
                status = 200

                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    self.close()

            with patch.object(main, "_run_captured", side_effect=captured), \
                 patch.object(main, "_run_playwright_with_case_progress", side_effect=run_cases), \
                 patch.object(main.subprocess, "Popen", side_effect=start_server), \
                 patch.object(main.urllib.request, "urlopen", side_effect=lambda *args, **kwargs: Response(b'{"arcbench_e2e":true}')):
                passed, report = main._run_scenario_tests(root, [first, second])
            self.assertTrue(passed, report)
            self.assertEqual(json.loads(server_env["ARC_E2E_SEED_MAP"]), {
                first.test_file: "test-e2e/seeds/empty-state.json",
                second.test_file: "test-e2e/seeds/custom-account.json",
            })


class PlaywrightFailureDetailTests(unittest.TestCase):
    def test_retry_stacks_are_taken_latest_first(self):
        record = {"results": [
            {"status": "failed", "errors": [{"stack": "earlier retry stack"}]},
            {"status": "failed", "errors": [{"stack": "latest retry stack"}]},
        ]}
        self.assertEqual(main._playwright_error_stacks(record), [
            "latest retry stack", "earlier retry stack",
        ])

    def test_case_detail_uses_original_file_and_only_first_two_complete_stacks(self):
        first = "first-" + "a" * 12000
        second = "second-" + "b" * 15000
        record = {"results": [{"status": "failed", "errors": [
            {"stack": first}, {"stack": second}, {"stack": "third stack"},
        ]}]}
        detail = main._playwright_failed_case_detail(
            "backend/test-e2e/requirements/old/case.spec.js", "login case", "failed", record,
        )
        self.assertIn("FILE: backend/test-e2e/requirements/old/case.spec.js", detail)
        self.assertIn("TEST: login case", detail)
        self.assertIn(f"ERROR STACK 1:\n{first}", detail)
        self.assertIn(f"ERROR STACK 2:\n{second}", detail)
        self.assertNotIn("third stack", detail)

    def test_case_with_one_error_does_not_invent_second_stack(self):
        record = {"results": [{"status": "failed", "errors": [{"message": "locator missing"}]}]}
        detail = main._playwright_failed_case_detail("one.spec.js", "case", "failed", record)
        self.assertIn("ERROR STACK 1:\nlocator missing", detail)
        self.assertNotIn("ERROR STACK 2", detail)

    def test_batch_collector_maps_wrapper_back_to_source_and_keeps_two_stacks(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            spec = main.ScenarioTestSpec(
                "REQ-SCN-1", "case", "backend/test-e2e/requirements/req/scenario.spec.js",
            )
            source = output / spec.test_file
            write_seeded_test(source, "const {test}=require('@playwright/test'); test('case',()=>{});\n")
            (output / "frontend").mkdir()
            calls = []

            def captured(command, **kwargs):
                calls.append(command)
                if len(calls) == 1:
                    return subprocess.CompletedProcess(command, 0, "", ""), None
                if len(calls) == 2:
                    listed = {"suites": [{"file": spec.test_file, "specs": [
                        {"file": spec.test_file, "line": 1, "title": "case"},
                    ]}]}
                    return subprocess.CompletedProcess(command, 0, json.dumps(listed), ""), None
                wrapper = command[-1]
                payload = {"suites": [{"file": wrapper, "specs": [{"file": wrapper,
                    "title": "bad locator", "tests": [{"expectedStatus": "passed", "results": [{
                        "status": "failed", "errors": [
                            {"stack": "first stack"}, {"stack": "second stack"},
                            {"stack": "third stack"},
                        ],
                    }]}]}]}], "stats": {"unexpected": 1}}
                return subprocess.CompletedProcess(command, 1, json.dumps(payload), ""), None

            class Server:
                def __init__(self):
                    self.stopped = False

                def poll(self):
                    return 0 if self.stopped else None

                def terminate(self):
                    self.stopped = True

                def wait(self, timeout=None):
                    return 0

            class Response(io.BytesIO):
                status = 200

                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    self.close()

            review_details = []
            with patch.object(main, "_run_captured", side_effect=captured), \
                 patch.object(main, "_run_playwright_with_case_progress", side_effect=captured), \
                 patch.object(main.subprocess, "Popen", return_value=Server()), \
                 patch.object(main.urllib.request, "urlopen", side_effect=lambda *args, **kwargs: Response(b'{"arcbench_e2e":true}')):
                passed, _ = main._run_scenario_tests(output, [spec], review_details)
            self.assertFalse(passed)
            self.assertEqual(len(review_details), 1)
            self.assertIn(f"FILE: {spec.test_file}", review_details[0])
            self.assertIn("first stack", review_details[0])
            self.assertIn("second stack", review_details[0])
            self.assertNotIn("third stack", review_details[0])
            calls.clear()
            case_errors = []
            grouped_review_details = []
            with patch.object(main, "_run_captured", side_effect=captured), \
                 patch.object(main, "_run_playwright_with_case_progress", side_effect=captured), \
                 patch.object(main.subprocess, "Popen", return_value=Server()), \
                 patch.object(main.urllib.request, "urlopen", side_effect=lambda *args, **kwargs: Response(b'{"arcbench_e2e":true}')):
                passed, _ = main._run_scenario_tests(output, [spec], grouped_review_details, case_errors)
            self.assertFalse(passed)
            self.assertEqual(grouped_review_details, [])
            self.assertEqual([case.stack for case in case_errors], ["first stack", "second stack"])
            self.assertEqual({case.source_file for case in case_errors}, {spec.test_file})
            self.assertFalse(list(source.parent.glob("arcbench_batch_*.spec.js")))


class KernelIsolationTests(unittest.TestCase):
    def test_successive_snapshots_share_frozen_playwright_tooling(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, _ = self.staged_agent(directory)
            installed = agent.output_dir / "backend/node_modules"
            for package in ("@playwright/test", "playwright", "playwright-core"):
                folder = installed / package
                folder.mkdir(parents=True)
                (folder / "cli.js").write_text("frozen tooling")
            first = freeze_initial_template(agent.output_dir, agent.requirements_dir)
            second = freeze_initial_template(agent.output_dir, agent.requirements_dir,
                                             tooling_source=first / "backend/node_modules")
            for package in ("@playwright/test", "playwright", "playwright-core"):
                first_file = first / "backend/node_modules" / package / "cli.js"
                second_file = second / "backend/node_modules" / package / "cli.js"
                self.assertEqual(first_file.stat().st_ino, second_file.stat().st_ino)
                self.assertEqual(second_file.read_text(), "frozen tooling")

    def test_resume_snapshot_uses_checkpoint_before_preceding_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "output"
            output.mkdir()
            requirements = output / "requirements"
            requirements.mkdir()
            (requirements / "reference").mkdir()
            (requirements / "reference/private.txt").write_text("raw requirement reference")

            def git(*args):
                return subprocess.run(["git", *args], cwd=output, check=True,
                                      capture_output=True, text=True).stdout.strip()

            def commit(message):
                git("add", "-A")
                git("commit", "-qm", message)
                return git("rev-parse", "HEAD")

            git("init", "-q")
            git("config", "user.name", "Test")
            git("config", "user.email", "test@localhost")
            backend = output / "backend"
            backend.mkdir()
            (backend / "package.json").write_text('{"private":true}')
            (backend / "playwright.config.js").write_text("module.exports={};\n")
            app = backend / "app.js"
            app.write_text("baseline")
            baseline = commit("baseline")
            a, b = leaf("A", index=1, total=3), leaf("B", index=2, total=3)
            a_test = output / main._scenario_test_specs(a)[0].test_file
            b_test = output / main._scenario_test_specs(b)[0].test_file
            a_test.parent.mkdir(parents=True)
            a_test.write_text("test A")
            commit("custom tests A")
            app.write_text("implementation A")
            after_a = commit("custom implementation A")
            b_test.parent.mkdir(parents=True)
            b_test.write_text("test B")
            commit("custom tests B")
            app.write_text("implementation B")
            commit("custom implementation B")
            design = output / main.DESIGN_DOCUMENT
            design.parent.mkdir(parents=True)
            design.write_text("# Architecture\nShared run design\n")
            node_design = output / main._node_design_document(b)
            node_design.parent.mkdir(parents=True)
            node_design.write_text("Node B implementation plan")
            commit("design after old snapshot revision")

            self.assertEqual(main._resume_test_snapshot_revision(output, a), baseline)
            revision = main._resume_test_snapshot_revision(output, b)
            self.assertEqual(revision, after_a)
            snapshot = freeze_initial_template(output, requirements, revision=revision)
            self.assertFalse((snapshot / "requirements/reference/private.txt").exists())
            workspace = prepare_agent_workspace(
                output, requirements, "test", set(), initial_template=snapshot,
                include_product_code=True, snapshot_revision=revision,
            )
            self.assertEqual((workspace / "backend/app.js").read_text(), "implementation A")
            self.assertEqual((workspace / main.DESIGN_DOCUMENT).read_text(),
                             "# Architecture\nShared run design\n")
            self.assertEqual((workspace / node_design.relative_to(output)).read_text(),
                             "Node B implementation plan")
            self.assertEqual((workspace / a_test.relative_to(output)).read_text(), "test A")
            self.assertFalse((workspace / b_test.relative_to(output)).exists())
            self.assertNotIn("custom tests B", main._git_handoff(output, revision=revision))
            self.assertNotIn("custom tests B", git("-C", str(workspace), "log", "-5", "--oneline"))

    def test_dependency_startup_check_reads_link_targets_and_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertEqual(verify_linked_dependencies(root / "workspace", "design-review"), [])
            package = root / "shared/playwright-test"
            package.mkdir(parents=True)
            (package / "cli.js").write_text("// probe")
            modules = root / "workspace/backend/node_modules"
            (modules / "@playwright").mkdir(parents=True)
            (modules / "@playwright/test").symlink_to(package, target_is_directory=True)
            self.assertEqual(verify_linked_dependencies(root / "workspace", "test"),
                             ["backend/node_modules/@playwright/test/cli.js"])
            vite = root / "shared/vite"
            (vite / "bin").mkdir(parents=True)
            (vite / "bin/vite.js").write_text("// vite")
            frontend_modules = root / "workspace/frontend/node_modules"
            frontend_modules.mkdir(parents=True)
            (frontend_modules / "vite").symlink_to(vite, target_is_directory=True)
            self.assertEqual(verify_linked_dependencies(root / "workspace", "implement"), [
                "backend/node_modules/@playwright/test/cli.js",
                "frontend/node_modules/vite/bin/vite.js",
            ])
            (modules / "@playwright/test").unlink()
            (modules / "@playwright/test").symlink_to(root / "missing", target_is_directory=True)
            with self.assertRaisesRegex(RuntimeError, "Sandbox cannot read linked dependency"):
                verify_linked_dependencies(root / "workspace", "test")

    def test_leaf_snapshot_copies_completed_product_code_and_prior_tests(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            original = agent.output_dir
            product = original / "backend/src/app.js"
            product.parent.mkdir(parents=True)
            product.write_text("completed REQ1 implementation")
            old_test = original / "backend/test-e2e/requirements/old/scenario.spec.js"
            old_test.parent.mkdir(parents=True)
            old_test.write_text("prior acceptance test")
            (original / ".env").write_text("SECRET=fake")
            snapshot = freeze_initial_template(original, agent.requirements_dir)
            product.write_text("in-progress REQ2 implementation")
            workspace = prepare_agent_workspace(
                original, agent.requirements_dir, "test", {test_path},
                initial_template=snapshot, include_product_code=True,
            )
            self.assertEqual((workspace / "backend/src/app.js").read_text(),
                             "completed REQ1 implementation")
            self.assertEqual((workspace / ".runtime/template/backend/src/app.js").read_text(),
                             "completed REQ1 implementation")
            self.assertEqual((workspace / old_test.relative_to(original)).read_text(),
                             "prior acceptance test")
            self.assertFalse((workspace / ".env").exists())
            self.assertFalse((workspace / "requirements/requirements.yaml").exists())
            isolated = object.__new__(IsolatedAgent)
            isolated.workspace, isolated.role, isolated.test_files = workspace, "test", {test_path}
            isolated.baseline = isolated._snapshot()
            (workspace / "backend/src/app.js").write_text("unauthorized edit")
            with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
                isolated._changed_files(isolated._snapshot())

    def test_all_test_sessions_read_same_startup_snapshot_not_later_product_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            original = agent.output_dir
            source = original / "backend/src/app.js"
            source.parent.mkdir()
            source.write_text("original template implementation")
            (agent.requirements_dir / "requirements.yaml").write_text("secret original YAML")
            (original / ".env").write_text("SECRET=fake")
            frozen = freeze_initial_template(original, agent.requirements_dir)
            source.write_text("implementation from a later leaf")
            (original / "backend/playwright.config.js").write_text("wrong replacement config")
            for _ in range(2):
                workspace = prepare_agent_workspace(original, agent.requirements_dir, "test", {test_path}, initial_template=frozen)
                self.assertEqual((workspace / ".runtime/template/backend/src/app.js").read_text(), "original template implementation")
                self.assertIn("3000", (workspace / "backend/playwright.config.js").read_text())
                self.assertFalse((workspace / ".runtime/template/requirements/requirements.yaml").exists())
                self.assertFalse((workspace / ".runtime/template/.env").exists())
                self.assertEqual(initial_template_path(workspace), frozen)

    def test_abort_unblocks_outstanding_worker_request(self):
        agent = object.__new__(IsolatedAgent)
        agent.role, agent.closed = "test", False
        script = "import sys,time; sys.stdin.readline(); print('accepted',file=sys.stderr,flush=True); time.sleep(60)"
        agent.process = subprocess.Popen([sys.executable, "-u", "-c", script], stdin=subprocess.PIPE,
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                         start_new_session=True)
        try:
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(agent._request, {"action": "run", "prompt": "local fake turn"})
                self.assertEqual(agent.process.stderr.readline().strip(), "accepted")
                self.assertFalse(future.done())
                agent.abort()
                with self.assertRaisesRegex(RuntimeError, "worker exited"):
                    future.result(timeout=5)
        finally:
            agent.close()
            agent.process.stderr.close()

    def test_private_test_tooling_survives_authoritative_dependency_replacement(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, _ = self.staged_agent(directory)
            installed = agent.output_dir / "backend" / "node_modules"
            for package in ("@playwright/test", "playwright", "playwright-core"):
                source = installed / package
                source.mkdir(parents=True)
                (source / "index.js").write_text("original tooling")
            workspace = prepare_agent_workspace(agent.output_dir, agent.requirements_dir, "test", agent.test_files)
            (installed / "playwright" / "index.js").write_text("replacement during npm ci")
            self.assertEqual((workspace / "backend/node_modules/playwright/index.js").read_text(), "original tooling")
            self.assertTrue((workspace / "backend/node_modules/playwright").resolve().is_relative_to(initial_template_path(workspace)))

    def staged_agent(self, directory):
        original = Path(directory) / "original"
        original.mkdir()
        requirements = original / "requirements"
        requirements.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=original, check=True)
        subprocess.run(["git", "config", "user.name", "Test"], cwd=original, check=True)
        subprocess.run(["git", "config", "user.email", "test@localhost"], cwd=original, check=True)
        subprocess.run(["git", "commit", "--allow-empty", "-qm", "baseline"], cwd=original, check=True)
        backend = original / "backend"
        backend.mkdir()
        (backend / "package.json").write_text('{"private":true}')
        (backend / "playwright.config.js").write_text("module.exports={use:{baseURL:'http://127.0.0.1:3000'}};\n")
        test_path = "backend/test-e2e/requirements/current/scenario.spec.js"
        workspace = prepare_agent_workspace(original, requirements, "test", {test_path})
        # No model calls: exercise the real synchronization code with a local fake worker turn.
        agent = object.__new__(IsolatedAgent)
        agent.workspace, agent.output_dir, agent.requirements_dir = workspace, original, requirements
        agent.role, agent.test_files, agent.authorize_commit = "test", {test_path}, True
        agent.commit_message, agent.pending_snapshot = None, None
        agent.baseline = agent._snapshot()

        def turn(payload):
            target = workspace / test_path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("test('scenario',()=>{});\n")
            subprocess.run(["git", "add", "-A"], cwd=workspace, check=True)
            subprocess.run(["git", "commit", "-qm", "tests CURRENT"], cwd=workspace, check=True)
            return SimpleNamespace(error=None)

        agent._request = turn
        return agent, test_path

    def test_prefetched_turn_does_not_import_or_commit_until_promoted(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            agent.run("generate", sync=False)
            self.assertFalse((agent.output_dir / test_path).exists())
            self.assertEqual(agent.commit_message, "tests CURRENT")
            with self.assertRaisesRegex(RuntimeError, "unpromoted"):
                agent.run("second turn")
            agent.sync_changes()
            self.assertEqual((agent.output_dir / test_path).read_text(), "test('scenario',()=>{});\n")
            self.assertIsNone(agent.pending_snapshot)

    def test_test_agent_may_promote_new_seed_but_not_other_files(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            seed_path = f"{main.SEED_DIRECTORY}/test-state.json"
            target = agent.workspace / seed_path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps({"records": [1]}))
            current = agent._snapshot()
            self.assertEqual(agent._changed_files(current), {seed_path})
            agent.pending_snapshot = current
            agent.sync_changes()
            self.assertEqual((agent.output_dir / seed_path).read_text(), target.read_text())
            outsider = agent.workspace / test_path.replace(".spec.js", ".seed.json")
            outsider.parent.mkdir(parents=True, exist_ok=True)
            outsider.write_text("{}")
            with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
                agent._changed_files(agent._snapshot())

    def test_test_agent_cannot_modify_an_existing_seed(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, _ = self.staged_agent(directory)
            existing = seed_path(agent.workspace, "prior-state.json")
            existing.write_text('{"accounts":[]}')
            agent.baseline = agent._snapshot()
            existing.write_text('{"accounts":[{"username":"new"}]}')
            with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
                agent._changed_files(agent._snapshot())

    def test_test_agent_repair_keeps_original_promotion_baseline(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            agent.run("generate", sync=False)
            # A discovery command may create an artifact after the staged snapshot.
            (agent.workspace / "discovery_tmp.png").write_bytes(b"temporary")
            agent.retry_unpromoted_test_turn()
            self.assertIsNone(agent.pending_snapshot)
            self.assertFalse((agent.output_dir / test_path).exists())

            def repair(payload):
                (agent.workspace / "discovery_tmp.png").unlink()
                (agent.workspace / test_path).write_text("test('repaired scenario',()=>{});\n")
                subprocess.run(["git", "add", "--", test_path], cwd=agent.workspace, check=True)
                subprocess.run(["git", "commit", "--amend", "-qm", "tests CURRENT repaired"],
                               cwd=agent.workspace, check=True)
                return SimpleNamespace(error=None)

            agent._request = repair
            agent.run("repair", sync=False)
            agent.sync_changes()
            self.assertEqual((agent.output_dir / test_path).read_text(),
                             "test('repaired scenario',()=>{});\n")
            self.assertFalse((agent.output_dir / "discovery_tmp.png").exists())

    def test_scope_error_can_be_repaired_before_any_promotion(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            first_turn = agent._request

            def generate(payload):
                result = first_turn(payload)
                (agent.workspace / "signin_tmp.png").write_bytes(b"temporary screenshot")
                return result

            agent._request = generate
            with self.assertRaisesRegex(RuntimeError, "signin_tmp.png"):
                agent.run("generate", sync=False)
            agent.retry_unpromoted_test_turn()
            self.assertFalse((agent.output_dir / test_path).exists())

            def repair(payload):
                (agent.workspace / "signin_tmp.png").unlink()
                return SimpleNamespace(error=None)

            agent._request = repair
            agent.run("repair", sync=False)
            agent.sync_changes()
            self.assertTrue((agent.output_dir / test_path).is_file())
            self.assertFalse((agent.output_dir / "signin_tmp.png").exists())

    def test_implementation_scope_error_never_promotes_forbidden_files(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            agent.role = "implement"
            agent.authorize_commit = False
            product_path = "backend/src/app.js"

            def first_turn(payload):
                protected = agent.workspace / test_path
                protected.parent.mkdir(parents=True, exist_ok=True)
                protected.write_text("test('bad edit',()=>{});\n")
                product = agent.workspace / product_path
                product.parent.mkdir(parents=True, exist_ok=True)
                product.write_text("implementation\n")
                return SimpleNamespace(error=None)

            agent._request = first_turn
            with self.assertRaises(main.AgentScopeViolation):
                agent.run("implement")
            self.assertFalse((agent.output_dir / test_path).exists())
            self.assertFalse((agent.output_dir / product_path).exists())

            def correction(payload):
                (agent.workspace / test_path).unlink()
                return SimpleNamespace(error=None)

            agent._request = correction
            agent.run("restore protected file")
            self.assertFalse((agent.output_dir / test_path).exists())
            self.assertEqual((agent.output_dir / product_path).read_text(), "implementation\n")

    def test_edited_gitignore_cannot_hide_new_protected_test(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            agent.role = "implement"
            (agent.workspace / ".gitignore").write_text("backend/test-e2e/\n")
            hidden = agent.workspace / test_path
            hidden.parent.mkdir(parents=True, exist_ok=True)
            hidden.write_text("test('hidden',()=>{});\n")
            ignored = subprocess.run(["git", "check-ignore", test_path], cwd=agent.workspace,
                                     capture_output=True, text=True)
            self.assertEqual(ignored.returncode, 0)
            snapshot = agent._snapshot()
            self.assertIn(test_path, snapshot)
            with self.assertRaises(main.AgentScopeViolation):
                agent._changed_files(snapshot)

    def test_prefetch_detects_tampering_before_import(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            agent.run("generate", sync=False)
            (agent.workspace / test_path).write_text("tampered")
            with self.assertRaisesRegex(RuntimeError, "changed after its staged turn"):
                agent.sync_changes()
            self.assertFalse((agent.output_dir / test_path).exists())

    def test_prefetch_scope_violation_is_rejected_without_import(self):
        with tempfile.TemporaryDirectory() as directory:
            agent, test_path = self.staged_agent(directory)
            original_turn = agent._request

            def turn(payload):
                result = original_turn(payload)
                (agent.workspace / "unexpected.js").write_text("outside scope")
                return result

            agent._request = turn
            with self.assertRaisesRegex(RuntimeError, "outside its leaf scope"):
                agent.run("generate", sync=False)
            self.assertFalse((agent.output_dir / test_path).exists())
            self.assertFalse((agent.output_dir / "unexpected.js").exists())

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
            (original / "backend/package.json").write_text('{"private":true}')
            (original / "backend/playwright.config.js").write_text("module.exports={use:{baseURL:'http://127.0.0.1:3000'}};\n")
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
                frozen = initial_template_path(workspace)
                readonly_roots = [frozen] if frozen is not None else []
                frozen_check = (
                    "assert (w/'.runtime/template/backend/src/app.js').read_text()=='PRIVATE_PRODUCT_SOURCE'\n"
                    "assert not (w/'.runtime/template/requirements/requirements.yaml').exists()\n"
                    "try: (w/'.runtime/template/backend/src/app.js').write_text('tamper'); raise AssertionError('snapshot writable')\n"
                    "except PermissionError: pass\n"
                ) if role == "test" else ""
                script = (
                    "from pathlib import Path; from agent_isolation import enforce_landlock; "
                    f"w=Path({str(workspace)!r}); enforce_landlock(w, [Path(p) for p in {[str(path) for path in readonly_roots]!r}]); "
                    f"paths=[Path({str(raw)!r}),Path({str(source)!r}),w/'escape/backend/src/app.js', "
                    f"Path('/proc/{os.getpid()}/fd/{parent_descriptor}'), Path('/proc/{os.getpid()}/mem')]; "
                    "\nfor p in paths:\n try: p.read_bytes(); raise AssertionError('read escaped: '+str(p))\n except PermissionError: pass\n"
                    "assert (w/'backend/test-e2e/requirements/current/scenario.spec.js').read_text()=='test code'\n"
                    + frozen_check +
                    "import subprocess\n"
                    "r=subprocess.run(['git','log','-1','--format=%s'],cwd=w,capture_output=True,text=True)\n"
                    "assert r.returncode==0, r.stderr\n"
                    "(w/'allowed-output').write_text('okay')\nprint('kernel isolation passed')"
                )
                result = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True)
                os.close(parent_descriptor)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class TestAgentRepairTests(unittest.TestCase):
    def test_feedback_passes_plain_errors_and_keeps_only_two_latest_stacks(self):
        plain = "test agent modified files outside its leaf scope: ['signin_tmp.png']"
        self.assertEqual(main._test_agent_error_feedback(RuntimeError(plain)), plain)
        discovery = (
            "Playwright discovery failed (exit=1, missing=[]):\n"
            "TypeError: first problem\n    at first.js:1\n\n"
            "SyntaxError: second problem\n    at second.js:2\n\n"
            "Error: third problem\n    at third.js:3\n"
        )
        feedback = main._test_agent_error_feedback(RuntimeError(discovery))
        self.assertIn("Playwright discovery failed (exit=1, missing=[])", feedback)
        self.assertNotIn("first problem", feedback)
        self.assertIn("second problem\n    at second.js:2", feedback)
        self.assertIn("third problem\n    at third.js:3", feedback)
        self.assertEqual(feedback.count("    at "), 2)
        python_feedback = main._test_agent_error_feedback(RuntimeError(
            'test worker failed:\nTraceback (most recent call last):\n'
            '  File "worker.py", line 4, in run\n    fail()\nValueError: bad input'
        ))
        self.assertIn('File "worker.py", line 4', python_feedback)
        self.assertIn("ValueError: bad input", python_feedback)

    def test_test_agent_gets_one_repair_in_same_session_then_validates_again(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT")
            specs = main._scenario_test_specs(module)
            test_path = root / specs[0].test_file

            class Agent:
                workspace = root

                def __init__(self):
                    self.prompts = []
                    self.retries = 0
                    self.closes = 0

                def run(self, prompt, *, sync):
                    self.prompts.append(prompt)
                    test_path.parent.mkdir(parents=True, exist_ok=True)
                    source = "const {test}=require('@playwright/test');\n"
                    if len(self.prompts) == 2:
                        source += "test('scenario',()=>{});\n"
                    write_seeded_test(test_path, source)
                    return SimpleNamespace(error=None)

                def retry_unpromoted_test_turn(self):
                    self.retries += 1

                def close(self):
                    self.closes += 1

            agent = Agent()
            pipeline = main.LeafTestPipeline(root, root, root, None)
            try:
                with patch.object(main, "_validate_playwright_discovery"), \
                     patch.object(main, "_validate_new_test_seeds"):
                    pipeline._generate(module, specs, agent, "initial test prompt")
            finally:
                pipeline.close()
            self.assertEqual(len(agent.prompts), 2)
            self.assertEqual(agent.retries, 1)
            self.assertEqual(agent.closes, 1)
            self.assertIn("must map to at least one test case", agent.prompts[1])
            self.assertIn("only repair turn", agent.prompts[1])

    def test_missing_seed_declaration_is_returned_to_same_test_session(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT")
            specs = main._scenario_test_specs(module)
            test_path = root / specs[0].test_file

            class Agent:
                workspace = root
                process = None

                def __init__(self):
                    self.prompts = []
                    self.retries = 0

                def run(self, prompt, *, sync):
                    self.prompts.append(prompt)
                    if len(self.prompts) == 1:
                        test_path.parent.mkdir(parents=True, exist_ok=True)
                        test_path.write_text("const {test}=require('@playwright/test'); test('case',()=>{});\n")
                    else:
                        write_seeded_test(test_path,
                            "const {test}=require('@playwright/test'); test('case',()=>{});\n")
                    return SimpleNamespace(error=None)

                def retry_unpromoted_test_turn(self):
                    self.retries += 1

                def close(self):
                    pass

            agent = Agent()
            pipeline = main.LeafTestPipeline(root, root, root, None)
            try:
                with patch.object(main, "_validate_playwright_discovery"), \
                     patch.object(main, "_validate_new_test_seeds"):
                    pipeline._generate(module, specs, agent, "initial prompt")
            finally:
                pipeline.close()
            self.assertEqual(agent.retries, 1)
            self.assertEqual(len(agent.prompts), 2)
            self.assertIn("Missing JSON seed declaration", agent.prompts[1])
            self.assertIn(specs[0].test_file, agent.prompts[1])
            self.assertIn("ARC_BENCH_SEED", agent.prompts[1])

    def test_discovery_retry_prompt_contains_only_latest_two_stacks(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT")
            specs = main._scenario_test_specs(module)
            test_path = root / specs[0].test_file
            error = RuntimeError(
                "Playwright discovery failed (exit=1, missing=[]):\n"
                "Error: old failure\n    at old.js:1\n\n"
                "Error: newer failure\n    at newer.js:2\n\n"
                "Error: newest failure\n    at newest.js:3"
            )

            class Agent:
                workspace = root

                def __init__(self):
                    self.prompts = []
                    self.retries = 0

                def run(self, prompt, *, sync):
                    self.prompts.append(prompt)
                    test_path.parent.mkdir(parents=True, exist_ok=True)
                    write_seeded_test(test_path, "const {test}=require('@playwright/test'); test('x',()=>{});")
                    return SimpleNamespace(error=None)

                def retry_unpromoted_test_turn(self):
                    self.retries += 1

                def close(self):
                    pass

            agent = Agent()
            pipeline = main.LeafTestPipeline(root, root, root, None)
            try:
                with patch.object(main, "_validate_playwright_discovery", side_effect=[error, None]) as discovery, \
                     patch.object(main, "_validate_new_test_seeds"):
                    pipeline._generate(module, specs, agent, "initial test prompt")
            finally:
                pipeline.close()
            self.assertEqual(discovery.call_count, 2)
            self.assertEqual(agent.retries, 1)
            self.assertEqual(len(agent.prompts), 2)
            self.assertNotIn("old failure", agent.prompts[1])
            self.assertIn("newer failure", agent.prompts[1])
            self.assertIn("newest failure", agent.prompts[1])

    def test_second_validation_failure_exits_without_third_turn(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT")
            specs = main._scenario_test_specs(module)
            test_path = root / specs[0].test_file

            class Agent:
                workspace = root
                calls = 0

                def run(self, prompt, *, sync):
                    self.calls += 1
                    test_path.parent.mkdir(parents=True, exist_ok=True)
                    write_seeded_test(test_path, "const {test}=require('@playwright/test');\n")
                    return SimpleNamespace(error=None)

                def retry_unpromoted_test_turn(self):
                    pass

                def close(self):
                    pass

            agent = Agent()
            pipeline = main.LeafTestPipeline(root, root, root, None)
            try:
                with patch.object(main, "_log_failure") as failure_log, \
                     patch.object(main, "_validate_new_test_seeds"):
                    with self.assertRaisesRegex(RuntimeError, "must map to at least one test case"):
                        pipeline._generate(module, specs, agent, "initial test prompt")
                self.assertEqual(failure_log.call_args.kwargs["phase"], "test")
            finally:
                pipeline.close()
            self.assertEqual(agent.calls, 2)


class WorkflowTests(unittest.TestCase):
    def test_commit_scope_violation_retries_same_session_without_promotion(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            workspace = root / "workspace"
            output = root / "output"
            requirements = root / "requirements"
            for path in (workspace, output, requirements):
                path.mkdir()
            test_file = "backend/test-e2e/requirements/current/scenario.spec.js"
            product_file = "backend/src/app.js"
            for base in (workspace, output):
                test_path = base / test_file
                product_path = base / product_file
                test_path.parent.mkdir(parents=True)
                product_path.parent.mkdir(parents=True)
                test_path.write_text("original test\n")
                product_path.write_text("baseline product\n")
            (workspace / ".gitignore").write_text(".runtime/\n")
            for command in (
                ["git", "init", "-q"], ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "-A"], ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=workspace, check=True)
            original_head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=workspace,
                                           check=True, capture_output=True, text=True).stdout.strip()
            (workspace / product_file).write_text("verified implementation\n")
            (output / product_file).write_text("verified implementation\n")
            agent = object.__new__(IsolatedAgent)
            agent.workspace, agent.output_dir, agent.requirements_dir = workspace, output, requirements
            agent.role, agent.test_files, agent.authorize_commit = "implement", set(), True
            agent.commit_message, agent.pending_snapshot = None, None
            agent.baseline = agent._snapshot()
            prompts = []

            def turn(payload):
                prompts.append(payload["prompt"])
                if len(prompts) == 1:
                    (workspace / test_file).write_text("forbidden edit\n")
                    message = "rejected commit"
                else:
                    (workspace / test_file).write_text("original test\n")
                    message = "corrected commit"
                subprocess.run(["git", "add", "-A"], cwd=workspace, check=True)
                subprocess.run(["git", "commit", "-qm", message], cwd=workspace, check=True)
                return SimpleNamespace(error=None)

            agent._request = turn
            with patch('sys.stderr', new_callable=io.StringIO) as log:
                main._run_implementation_commit_with_repair(agent, "commit verified work", "CURRENT")
            self.assertEqual(len(prompts), 2)
            self.assertIn("请撤销", prompts[1])
            self.assertIn(test_file, prompts[1])
            self.assertIn("authoritative workspace remains unchanged", log.getvalue())
            self.assertEqual(agent.commit_message, "corrected commit")
            self.assertEqual(agent._snapshot(), agent.baseline)
            self.assertEqual((output / test_file).read_text(), "original test\n")
            self.assertEqual((output / product_file).read_text(), "verified implementation\n")
            final_count = subprocess.run(
                ["git", "rev-list", "--count", f"{original_head}..HEAD"], cwd=workspace,
                check=True, capture_output=True, text=True,
            ).stdout.strip()
            self.assertEqual(final_count, "1")

    def test_commit_phase_product_edit_also_gets_repair_prompt(self):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory)
            (workspace / ".gitignore").write_text(".runtime/\n")
            product = workspace / "backend/src/app.js"
            product.parent.mkdir(parents=True)
            product.write_text("verified code\n")
            for command in (
                ["git", "init", "-q"], ["git", "config", "user.name", "Test"],
                ["git", "config", "user.email", "test@localhost"],
                ["git", "add", "-A"], ["git", "commit", "-qm", "baseline"],
            ):
                subprocess.run(command, cwd=workspace, check=True)
            prompts = []

            class Agent:
                commit_message = None
                pending_snapshot = None

                def __init__(self):
                    self.workspace = workspace

                def run(self, prompt, *, sync):
                    self_outer.assertFalse(sync)
                    prompts.append(prompt)
                    product.write_text("unverified edit\n" if len(prompts) == 1 else "verified code\n")
                    return SimpleNamespace(error=None)

            self_outer = self
            with patch('sys.stderr', new_callable=io.StringIO):
                main._run_implementation_commit_with_repair(Agent(), "commit", "CURRENT")
            self.assertEqual(len(prompts), 2)
            self.assertIn("backend/src/app.js", prompts[1])
            self.assertEqual(product.read_text(), "verified code\n")

    def test_implementation_scope_violation_returns_to_same_session_before_gate(self):
        prompts = []

        class Agent:
            def run(self, prompt):
                prompts.append(prompt)
                if len(prompts) == 1:
                    raise main.AgentScopeViolation(
                        "implement", ["backend/test-e2e/requirements/req_1/scenario.spec.js"],
                    )
                return SimpleNamespace(error=None, test_review_request=None)

        with patch('sys.stderr', new_callable=io.StringIO) as log:
            result = main._run_implementation_with_scope_repair(Agent(), "implement leaf", "REQ-1")
        self.assertIsNone(result.error)
        self.assertEqual(len(prompts), 2)
        self.assertIn("请撤销", prompts[1])
        self.assertIn("scenario.spec.js", prompts[1])
        self.assertIn("changes were not synchronized", log.getvalue())

    def test_implementation_scope_repair_is_bounded(self):
        class Agent:
            def __init__(self):
                self.calls = 0

            def run(self, prompt):
                self.calls += 1
                raise main.AgentScopeViolation("implement", ["backend/playwright.config.js"])

        agent = Agent()
        with patch('sys.stderr', new_callable=io.StringIO):
            with self.assertRaisesRegex(RuntimeError, "repeatedly modified protected"):
                main._run_implementation_with_scope_repair(agent, "implement leaf", "REQ-1")
        self.assertEqual(agent.calls, 3)

    def exercise(self, gate_results: list[bool], *, request_on_attempt: int | None = None,
                 request_on_attempts: set[int] | None = None):
        events: list[tuple[str, bool]] = []
        self.review_prompts = []
        self.implement_prompts = []
        gate_outcomes = iter(gate_results)
        gate_count = 0

        def gates(*args):
            nonlocal gate_count
            gate_count += 1
            okay = next(gate_outcomes)
            if not okay and len(args) == 8:
                args[-1].extend([
                    f"GATE: current-leaf\nFILE: current.spec.js\nERROR STACK 1:\nlatest-error-{gate_count}"
                    f"\nERROR STACK 2:\nsecond-error-{gate_count}",
                    f"GATE: local-regression\nFILE: prior.spec.js\nERROR STACK 1:\nprior-error-{gate_count}",
                ])
            return okay, "gate report"

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module = leaf("CURRENT", index=1, total=1)

            class Agent:
                def __init__(self, workspace, output, requirements, role, test_files, model, instructions, **kwargs):
                    self.workspace = workspace
                    self.role = role
                    self.output = output
                    self.test_files = test_files
                    self.authorize_commit = role == "test"
                    self.commit_message = None
                    self.attempts = 0

                def run(self, prompt, *, sync=True):
                    events.append((self.role, self.authorize_commit))
                    if self.role == "test-review":
                        self_outer.review_prompts.append(prompt)
                    if self.role == "implement" and not self.authorize_commit:
                        self_outer.implement_prompts.append(prompt)
                    if self.role == "test":
                        for path in self.test_files:
                            target = self.output / path
                            write_seeded_test(target,
                                "const {test}=require('@playwright/test'); test('scenario',()=>{});\n")
                    request = None
                    if self.role == "implement" and not self.authorize_commit:
                        self.attempts += 1
                        requested_turns = (request_on_attempts or set()) | (
                            {request_on_attempt} if request_on_attempt is not None else set()
                        )
                        if self.attempts in requested_turns:
                            request = {"reason": "Test hardcodes the wrong port", "evidence": ["test uses 5173; config uses 3000"]}
                    return SimpleNamespace(error=None, test_review_request=request, final_response="review findings")

                def close(self):
                    pass

                def sync_changes(self):
                    pass

                def abort(self):
                    pass

                def refresh(self):
                    events.append(("refresh", False))

            self_outer = self
            with patch.object(main, "_prepare_checkpoint_repo"), patch.object(main, "_ensure_dependencies", return_value=set()), patch.object(main, "_ensure_playwright_browser"), \
                patch.object(main, "_run_design_phase"), \
                patch.object(main, "freeze_initial_template", return_value=root), \
                patch.object(main, "_head", return_value="baseline"), patch.object(main, "_git_handoff", return_value="handoff"), \
                patch.object(main, "prepare_agent_workspace", return_value=root), patch.object(main, "IsolatedAgent", Agent), \
                patch.multiple(main, _validate_playwright_discovery=lambda *args: None,
                               _validate_new_test_seeds=lambda *args: None,
                               _seed_library_hashes=lambda *args: {}), \
                patch.object(main, "_assert_test_phase_scope"), \
                patch.object(main, "_run_checkpoint", return_value={"head": "baseline", "status": "", "committed": True}), \
                patch.object(main, "_workspace_hashes", return_value={}), patch.object(main, "_working_product_changes", return_value={"app.js"}), \
                patch.object(main, "_run_requirement_gates", side_effect=gates), \
                patch.object(main, "_log_test_attempt_failure"), patch.object(main, "_emit_runtime_signal"):
                try:
                    main.implement_modules(root / "requirements", root, [module], root / "skills")
                except RuntimeError as error:
                    return events, error
        return events, None

    def test_first_pass_authorizes_only_after_gate(self):
        events, error = self.exercise([True])
        self.assertIsNone(error)
        self.assertEqual(events, [("test", True), ("implement", False), ("implement", True)])

    def test_two_failed_gates_trigger_one_automatic_review(self):
        events, error = self.exercise([False, False, True])
        self.assertIsNone(error)
        self.assertEqual(events, [("test", True), ("implement", False), ("implement", False),
            ("test-review", False), ("refresh", False), ("implement", False), ("implement", True)])
        self.assertIn("latest-error-2", self.review_prompts[0])
        self.assertNotIn("latest-error-1", self.review_prompts[0])
        self.assertIn("latest-error-1", self.implement_prompts[1])
        self.assertIn("latest-error-2", self.implement_prompts[2])
        self.assertNotIn("latest-error-1", self.implement_prompts[2])
        self.assertIn("FILE: prior.spec.js", self.implement_prompts[2])
        self.assertNotIn("gate report", self.implement_prompts[2])

    def test_fourth_failure_never_authorizes_commit(self):
        events, error = self.exercise([False, False, False, False])
        self.assertIsNotNone(error)
        self.assertIn("4 counted implementation attempts", str(error))
        self.assertEqual(events.count(("test-review", False)), 1)
        self.assertNotIn(("implement", True), events)

    def test_first_turn_review_is_free_and_leaves_four_gates(self):
        events, error = self.exercise([False, False, False, True], request_on_attempt=1)
        self.assertIsNone(error)
        self.assertEqual(events.count(("implement", False)), 5)
        self.assertEqual(events.count(("test-review", False)), 2)
        self.assertIn(("implement", True), events)

    def test_tool_request_before_first_gate_reviews_then_continues(self):
        events, error = self.exercise([True], request_on_attempt=1)
        self.assertIsNone(error)
        self.assertEqual(events, [("test", True), ("implement", False), ("test-review", False),
                                  ("refresh", False), ("implement", False), ("implement", True)])
        self.assertNotIn("Latest runner failure", self.review_prompts[0])
        self.assertIn("Test hardcodes the wrong port", self.review_prompts[0])
        self.assertNotIn("The runner's most recent failure report", self.implement_prompts[1])

    def test_tool_request_breaks_consecutive_failed_gate_streak(self):
        events, error = self.exercise([False, False, True], request_on_attempt=2)
        self.assertIsNone(error)
        self.assertEqual(events.count(("implement", False)), 4)
        self.assertEqual(events.count(("test-review", False)), 1)
        self.assertIn("latest-error-1", self.review_prompts[0])
        self.assertIn("Test hardcodes the wrong port", self.review_prompts[0])
        self.assertIn("latest-error-1", self.implement_prompts[2])
        self.assertIn("FILE: prior.spec.js", self.implement_prompts[2])

    def test_two_new_failures_after_tool_request_trigger_automatic_review(self):
        events, error = self.exercise([False, False, False], request_on_attempt=2)
        self.assertIn("4 counted implementation attempts", str(error))
        self.assertEqual(events.count(("implement", False)), 4)
        self.assertEqual(events.count(("test-review", False)), 2)
        self.assertIn("latest-error-3", self.review_prompts[-1])
        self.assertNotIn("latest-error-1", self.review_prompts[-1])

    def test_first_turn_review_then_four_failed_gates_exhausts_budget(self):
        events, error = self.exercise([False, False, False, False], request_on_attempt=1)
        self.assertIn("4 counted implementation attempts", str(error))
        self.assertEqual(events.count(("implement", False)), 5)
        self.assertNotIn(("implement", True), events)

    def test_multiple_manual_reviews_are_allowed_but_consume_later_turns(self):
        events, error = self.exercise([False, True], request_on_attempts={1, 2, 3})
        self.assertIsNone(error)
        self.assertEqual(events.count(("implement", False)), 5)
        self.assertEqual(events.count(("test-review", False)), 3)
        self.assertIn(("implement", True), events)

    def test_review_on_final_counted_turn_skips_reviewer_and_exits(self):
        events, error = self.exercise([], request_on_attempts={1, 2, 3, 4, 5})
        self.assertIn("Final counted review request", str(error))
        self.assertEqual(events.count(("implement", False)), 5)
        self.assertEqual(events.count(("test-review", False)), 4)
        self.assertNotIn(("implement", True), events)
        self.assertIn("final counted opportunity", self.implement_prompts[-1])

    def test_final_review_request_after_failed_gates_also_skips_reviewer(self):
        events, error = self.exercise([False, False, False], request_on_attempt=4)
        self.assertIn("Final counted review request", str(error))
        self.assertEqual(events.count(("implement", False)), 4)
        self.assertEqual(events.count(("test-review", False)), 1)  # Earlier automatic review only.
        self.assertNotIn(("implement", True), events)

    def test_third_turn_request_can_follow_automatic_review(self):
        events, error = self.exercise([False, False, True], request_on_attempt=3)
        self.assertIsNone(error)
        self.assertEqual(events.count(("implement", False)), 4)
        self.assertEqual(events.count(("test-review", False)), 2)


class PipelinedWorkflowTests(unittest.TestCase):
    def test_evolution_skip_prevents_test_implementation_and_unrestricted_final_repair(self):
        # Mock comparison MODEL output, not a production hard-coded selection.
        def selected(requirements, output, modules, model, **kwargs):
            return [main.replace(modules[-1], index=1, total=1)], True

        with patch.object(main, "_evolution_execution_modules", side_effect=selected), \
             patch.object(main, "_run_final_review_phase") as final_review:
            events, error, _ = self.exercise()
        self.assertIsNone(error)
        final_review.assert_not_called()
        for event in events:
            if event[0] == "run":
                self.assertEqual(event[2], "C")
            if event[0] == "generated":
                self.assertEqual(event[1], "C")
        self.assertFalse(any(event[0] == "checkpoint" and event[1] in {"implement A", "implement B"}
                             for event in events))

    def exercise(self, *, late_tests=False, implementation_error=False, test_error=False,
                 gate_failures=0, request_review=False, request_review_on="A",
                 review_changes_previous=False, resume_completed=0):
        events = []
        next_started, next_generated = threading.Event(), threading.Event()
        implement_started, release_tests = threading.Event(), threading.Event()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            output, requirements = root / "output", root / "requirements"
            output.mkdir()
            requirements.mkdir()
            # Deliberately not topological in the YAML: execution must be A, B, C.
            # A and B share a top-level group; C starts the next group.
            nodes = [
                {"id": "REQ2", "children": [leaf("C", ["B"]).subtree]},
                {"id": "REQ1", "children": [leaf("B", ["A"]).subtree, leaf("A").subtree]},
            ]
            (requirements / "requirements.yaml").write_text(yaml.safe_dump({"id": "ROOT", "children": nodes}))
            modules = main.load_root_modules(requirements)
            if resume_completed:
                for module in modules[:resume_completed + 1]:
                    for spec in main._scenario_test_specs(module):
                        target = output / spec.test_file
                        target.parent.mkdir(parents=True, exist_ok=True)
                        write_seeded_test(target,
                            "const {test}=require('@playwright/test'); test('scenario',()=>{});\n",
                            f"{module.node_id.lower()}-state.json", {"node": module.node_id})
            head = ["implement A" if resume_completed else "baseline"]
            counter = [0]
            gate_counts = {}
            snapshot_count = [0]

            def freeze(output_dir, requirements_dir, *, revision):
                snapshot_count[0] += 1
                snapshot = root / f"snapshot-{snapshot_count[0]}"
                events.append(("snapshot", snapshot_count[0], revision))
                return snapshot

            def prepare(output, requirements, role, test_files, **kwargs):
                counter[0] += 1
                workspace = root / f"{role}-{counter[0]}"
                workspace.mkdir()
                if role == "test":
                    for existing_seed in (output / main.SEED_DIRECTORY).glob("*.json"):
                        projected_seed = seed_path(workspace, existing_seed.name)
                        projected_seed.write_bytes(existing_seed.read_bytes())
                    node = next(module.node_id for module in modules
                                if main._scenario_artifact_paths(main._scenario_test_specs(module)) == test_files)
                    events.append(("test_workspace", node,
                                   kwargs.get("initial_template"), kwargs.get("include_product_code")))
                if role == "test-review":
                    node = next(
                        module.node_id for module in reversed(modules)
                        if {spec.test_file for spec in main._scenario_test_specs(module)} <= test_files
                    )
                    projected = kwargs["review_yaml_files"]
                    events.append(("review_nodes", node, {
                        yaml.safe_load(content)["id"] for content in projected.values()
                    }))
                return workspace

            class Agent:
                def __init__(self, workspace, output, requirements, role, test_files, model, instructions, **kwargs):
                    self.workspace, self.output, self.role, self.test_files = workspace, output, role, test_files
                    self.node = next(
                        module.node_id for module in reversed(modules)
                        if {spec.test_file for spec in main._scenario_test_specs(module)} <= test_files
                    )
                    self.authorize_commit, self.commit_message = role == "test", None
                    self.attempts = 0

                def run(self, prompt, *, sync=True):
                    events.append(("run", self.role, self.node, self.authorize_commit))
                    if self.role == "test":
                        events.append(("test_prompt", self.node, prompt))
                    if self.role == "test-review":
                        events.append(("review_prompt", self.node, prompt))
                    if self.role == "test":
                        if self.node == "B":
                            next_started.set()
                            if not implement_started.wait(5):
                                raise RuntimeError("Implementation did not overlap upcoming tests")
                            if late_tests or implementation_error:
                                if not release_tests.wait(5):
                                    raise RuntimeError("Upcoming tests were never released/cancelled")
                            if test_error:
                                raise RuntimeError("upcoming test failure")
                        for path in self.test_files:
                            target = self.workspace / path
                            write_seeded_test(target,
                                "const {test}=require('@playwright/test'); test('scenario',()=>{});\n",
                                f"{self.node.lower()}-state.json", {"node": self.node})
                        self.commit_message = f"tests {self.node}"
                        events.append(("generated", self.node))
                        if self.node == "B":
                            next_generated.set()
                    elif self.node == "A" and not self.authorize_commit:
                        implement_started.set()
                        if not next_started.wait(5):
                            raise RuntimeError("Next tests did not start during implementation")
                        if implementation_error:
                            raise RuntimeError("current implementation failure")
                        if not late_tests and not test_error and not next_generated.wait(5):
                            raise RuntimeError("Next tests did not complete during implementation")
                    if self.role == "implement" and self.authorize_commit:
                        self.commit_message = f"implement {self.node}"
                    if self.role == "test-review" and self.node == "B" and review_changes_previous:
                        previous = self.output / main._scenario_test_specs(next(item for item in modules if item.node_id == "A"))[0].test_file
                        previous.write_text(previous.read_text() + "// reviewed previous leaf\n")
                    review_request = None
                    if self.role == "implement" and not self.authorize_commit:
                        self.attempts += 1
                        if request_review and self.node == request_review_on and self.attempts == 1:
                            review_request = {"reason": "Wrong URL", "evidence": ["config uses 3000"]}
                    return SimpleNamespace(error=None, test_review_request=review_request)

                def sync_changes(self):
                    events.append(("promote", self.node, head[0]))
                    for path in self.test_files:
                        target = self.output / path
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.write_bytes((self.workspace / path).read_bytes())
                    source_seed = seed_path(self.workspace, f"{self.node.lower()}-state.json")
                    target_seed = seed_path(self.output, f"{self.node.lower()}-state.json")
                    target_seed.write_bytes(source_seed.read_bytes())

                def retry_unpromoted_test_turn(self):
                    events.append(("test-retry", self.node))

                def close(self):
                    pass

                def abort(self):
                    events.append(("abort", self.node))
                    release_tests.set()

                def refresh(self):
                    events.append(("refresh", self.node))

            def checkpoint(output_dir, skills_dir, action, **kwargs):
                if action == "commit":
                    message = kwargs["message"]
                    # No future leaf's tests may contaminate this authoritative commit.
                    current = message.split()[-1]
                    position = [module.node_id for module in modules].index(current)
                    for future in modules[position + 1:]:
                        for spec in main._scenario_test_specs(future):
                            if (output_dir / spec.test_file).exists():
                                raise RuntimeError("Future tests contaminated the current commit")
                    events.append(("checkpoint", message))
                    head[0] = message
                    if message == "implement A":
                        release_tests.set()
                return {"head": head[0], "status": "", "committed": True}

            def gates(output_dir, module, *args):
                count = gate_counts.get(module.node_id, 0) + 1
                gate_counts[module.node_id] = count
                passed = module.node_id != "A" or count > gate_failures
                events.append(("gate", module.node_id, count, passed))
                if len(args) >= 5 and args[4]:
                    events.append(("gate_reviewed", module.node_id, [item.node_id for item in args[4]]))
                return passed, "gate report"

            def workspace_hashes(output_dir):
                return {
                    path.relative_to(output_dir).as_posix(): path.read_text()
                    for path in output_dir.rglob("*.spec.js")
                }

            with patch.object(main, "_prepare_checkpoint_repo"), patch.object(main, "_ensure_dependencies", return_value=set()), patch.object(main, "_ensure_playwright_browser"), \
                patch.object(main, "_run_design_phase"), \
                patch.object(main, "freeze_initial_template", side_effect=freeze), \
                patch.multiple(main, _resume_test_snapshot_revision=lambda *args: "implement A",
                               _head=lambda *args: head[0], _git_handoff=lambda *args, **kwargs: head[0]), \
                patch.object(main, "prepare_agent_workspace", side_effect=prepare), patch.object(main, "IsolatedAgent", Agent), \
                patch.multiple(main, _validate_playwright_discovery=lambda *args: None,
                               _validate_new_test_seeds=lambda *args: None), \
                patch.object(main, "_assert_test_phase_scope"), \
                patch.object(main, "_run_checkpoint", side_effect=checkpoint), patch.object(main, "_workspace_hashes", side_effect=workspace_hashes), \
                patch.object(main, "_working_product_changes", return_value={"app.js"}), patch.object(main, "_run_requirement_gates", side_effect=gates), \
                patch.object(main, "_log_test_attempt_failure"), \
                patch.object(main, "_log_failure") as failure_log, patch.object(main, "_emit_runtime_signal"):
                error = None
                try:
                    main.implement_modules(requirements, output, modules, output / "skills",
                                           resume_completed=resume_completed)
                except RuntimeError as caught:
                    error = caught
                return events, error, list(failure_log.call_args_list)

    def test_topological_overlap_and_deferred_promotion_when_tests_finish_first(self):
        events, error, _ = self.exercise()
        self.assertIsNone(error)
        self.assertEqual([event[2] for event in events if event[:2] == ("run", "implement") and not event[3]], ["A", "B", "C"])
        self.assertLess(events.index(("generated", "B")), events.index(("checkpoint", "implement A")))
        self.assertIn(("promote", "B", "implement A"), events)
        self.assertEqual([event[1] for event in events if event[0] == "checkpoint"],
                         ["tests A", "implement A", "tests B", "implement B", "tests C", "implement C"])

    def test_each_leaf_uses_two_leaf_lag_across_top_level_boundary(self):
        events, error, _ = self.exercise()
        self.assertIsNone(error)
        snapshots = [event for event in events if event[0] == "snapshot"]
        self.assertEqual([(event[1], event[2]) for event in snapshots],
                         [(1, "baseline"), (2, "baseline"), (3, "implement A")])
        test_workspaces = [event for event in events if event[0] == "test_workspace"]
        self.assertEqual([(event[1], event[2].name, event[3]) for event in test_workspaces], [
            ("A", "snapshot-1", True),
            ("B", "snapshot-2", True),
            ("C", "snapshot-3", True),
        ])
        self.assertLess(events.index(test_workspaces[2]),
                        events.index(("checkpoint", "implement B")))
        self.assertLess(events.index(test_workspaces[2]), events.index(("generated", "C")))
        b_prompt = next(event[2] for event in events if event[:2] == ("test_prompt", "B"))
        c_prompt = next(event[2] for event in events if event[:2] == ("test_prompt", "C"))
        self.assertIn("preceding leaf may still be under implementation", b_prompt)
        self.assertIn("preceding leaf may still be under implementation", c_prompt)
        self.assertIn("copy of product files and prior tests in this workspace", c_prompt)

    def test_resume_reuses_current_tests_and_starts_next_prefetch(self):
        events, error, _ = self.exercise(resume_completed=1)
        self.assertIsNone(error)
        self.assertEqual([event[2] for event in events if event[:2] == ("run", "implement") and not event[3]],
                         ["B", "C"])
        self.assertEqual([event[1] for event in events if event[0] == "checkpoint"],
                         ["implement B", "tests C", "implement C"])
        self.assertIn(("generated", "C"), events)
        self.assertIn(("snapshot", 1, "implement A"), events)

    def test_next_implementation_waits_for_late_tests(self):
        events, error, _ = self.exercise(late_tests=True)
        self.assertIsNone(error)
        self.assertLess(events.index(("checkpoint", "implement A")), events.index(("generated", "B")))
        self.assertLess(events.index(("generated", "B")), events.index(("run", "implement", "B", False)))

    def test_failed_implementation_cancels_upcoming_tests_without_promotion(self):
        events, error, _ = self.exercise(implementation_error=True)
        self.assertIn("current implementation failure", str(error))
        self.assertIn(("abort", "B"), events)
        self.assertNotIn(("checkpoint", "implement A"), events)
        self.assertFalse(any(event[0] == "promote" and event[1] == "B" for event in events))

    def test_failed_prefetch_is_logged_for_correct_node_and_blocks_next_implementation(self):
        events, error, logs = self.exercise(test_error=True)
        self.assertIn("upcoming test failure", str(error))
        self.assertEqual(events.count(("run", "test", "B", True)), 2)
        self.assertEqual(events.count(("test-retry", "B")), 1)
        self.assertIn(("checkpoint", "implement A"), events)
        self.assertNotIn(("run", "implement", "B", False), events)
        self.assertTrue(any(call.kwargs.get("node_id") == "B" and call.kwargs.get("phase") == "test" for call in logs))

    def test_prefetched_tests_wait_through_three_repairs_review_and_final_success(self):
        events, error, _ = self.exercise(gate_failures=3)
        self.assertIsNone(error)
        self.assertLess(events.index(("generated", "B")), events.index(("gate", "A", 1, False)))
        self.assertEqual(events.count(("run", "implement", "A", False)), 4)
        self.assertIn(("run", "test-review", "A", False), events)
        self.assertIn(("refresh", "A"), events)
        self.assertIn(("promote", "B", "implement A"), events)
        self.assertFalse(any(event[0] == "abort" for event in events))

    def test_prefetched_tests_stay_staged_during_early_tool_requested_review(self):
        events, error, _ = self.exercise(request_review=True)
        self.assertIsNone(error)
        self.assertEqual(events.count(("run", "implement", "A", False)), 2)
        self.assertEqual(events.count(("run", "test-review", "A", False)), 1)
        self.assertEqual(events.count(("generated", "B")), 1)
        self.assertIn(("promote", "B", "implement A"), events)
        self.assertFalse(any(event[0] == "abort" for event in events))

    def test_review_of_second_leaf_can_change_first_leaf_and_forces_regression(self):
        events, error, _ = self.exercise(
            request_review=True, request_review_on="B", review_changes_previous=True,
        )
        self.assertIsNone(error)
        self.assertIn(("review_nodes", "B", {"A", "B"}), events)
        self.assertIn(("run", "test-review", "B", False), events)
        review_prompt = next(event[2] for event in events if event[:2] == ("review_prompt", "B"))
        self.assertNotIn("description A", review_prompt)
        self.assertEqual(events.count(("gate_reviewed", "B", ["A"])), 1)

    def test_final_fourth_gate_failure_never_promotes_prefetched_tests(self):
        events, error, _ = self.exercise(gate_failures=4)
        self.assertIn("4 counted implementation attempts", str(error))
        self.assertEqual(events.count(("run", "implement", "A", False)), 4)
        self.assertNotIn(("run", "implement", "A", True), events)
        self.assertFalse(any(event[0] == "promote" and event[1] == "B" for event in events))


if __name__ == "__main__":
    unittest.main()
