from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import textwrap
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from openai_codex import ApprovalMode, Codex, CodexConfig, Sandbox

import yaml


@dataclass(frozen=True)
class RequirementModule:
    index: int
    total: int
    node_id: str
    name: str
    subtree: dict[str, Any]
    ancestor_path: tuple[dict[str, Any], ...] = ()


@dataclass(frozen=True)
class ScenarioTestSpec:
    scenario_id: str
    scenario_name: str
    test_file: str


_FAILURE_CONTEXT: dict[str, str | None] = {
    "node_id": None,
    "phase": None,
    "stage": "startup",
}


def _set_failure_context(
    *,
    stage: str,
    node_id: str | None = None,
    phase: str | None = None,
) -> None:
    _FAILURE_CONTEXT.update(node_id=node_id, phase=phase, stage=stage)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Implement an ARC-Bench task with Codex.")
    parser.add_argument("requirement_path", help="Directory containing requirements.yaml.")
    parser.add_argument("--output-dir", required=True, help="Target directory for the generated project.")
    parser.add_argument(
        "--type",
        dest="task_type",
        default=os.environ.get("ARCBENCH_TASK_TYPE", "web"),
        help="Task type supplied by ARC-Bench.",
    )
    return parser.parse_args()


def copy_template_contents(template_dir: Path, output_dir: Path) -> None:
    """Copy the bundled template's children into the output directory."""
    standard_app = all(
        (output_dir / directory / "package.json").is_file()
        for directory in ("frontend", "backend")
    )
    custom_app = (output_dir / "deploy.sh").is_file()
    if standard_app or custom_app:
        # ARC-Bench places an evolution baseline directly in output_dir. Never
        # merge starter files into an existing application: copytree's default
        # behavior would overwrite same-named product files before Git can
        # record or protect them.
        return

    if not template_dir.is_dir():
        # ARC-Bench assembles the authoritative task template before invoking
        # the agent (and evolution runs already contain the previous-stage
        # application). Reference archives intentionally omit a duplicate
        # template directory, so preserve the prepared output in that case.
        raise FileNotFoundError(f"Starter template directory not found: {template_dir}")

    output_dir.mkdir(parents=True, exist_ok=True)
    for source in sorted(template_dir.iterdir()):
        if source.name == "template.yaml":
            continue
        destination = output_dir / source.name
        if source.is_dir():
            shutil.copytree(source, destination, dirs_exist_ok=True)
        else:
            shutil.copy2(source, destination)


def copy_skills_to_output(skills_dir: Path, output_dir: Path) -> Path:
    """Make the bundled ARC-Bench skills available inside Codex's workspace."""
    if not skills_dir.is_dir():
        raise FileNotFoundError(f"Skills directory not found: {skills_dir}")
    destination = output_dir / ".codex" / "skills"
    shutil.copytree(skills_dir, destination, dirs_exist_ok=True)
    return destination


def load_root_modules(requirements_dir: Path) -> list[RequirementModule]:
    """Load every requirement leaf in stable dependency order.

    The public function name is kept for compatibility with existing runners,
    but a module now represents one leaf rather than one direct child of ROOT.
    Each leaf also carries its ancestor metadata so the model retains the
    business context that used to arrive as part of a whole subtree. Depth-first
    source order is used to break ties after leaf dependencies are honored.
    """
    requirements_path = requirements_dir / "requirements.yaml"
    if not requirements_path.is_file():
        raise FileNotFoundError(f"requirements.yaml not found: {requirements_path}")

    payload = yaml.safe_load(requirements_path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or str(payload.get("id") or "").strip() != "ROOT":
        raise ValueError("requirements.yaml must contain a ROOT mapping")

    children = [item for item in payload.get("children", []) if isinstance(item, dict)]
    if not children:
        raise ValueError("ROOT must contain at least one child requirement")

    leaves: list[tuple[dict[str, Any], tuple[dict[str, Any], ...]]] = []

    def without_children(node: dict[str, Any]) -> dict[str, Any]:
        return {key: value for key, value in node.items() if key != "children"}

    def walk(node: dict[str, Any], ancestors: tuple[dict[str, Any], ...]) -> None:
        node_id = str(node.get("id") or node.get("req_id") or "").strip()
        if not node_id:
            parent_id = str(ancestors[-1].get("id") or ancestors[-1].get("req_id") or "ROOT")
            raise ValueError(f"Requirement child of {parent_id} has no id")

        node_children = [item for item in node.get("children", []) if isinstance(item, dict)]
        if not node_children:
            leaves.append((node, ancestors))
            return

        next_ancestors = (*ancestors, without_children(node))
        for child in node_children:
            walk(child, next_ancestors)

    root_context = (without_children(payload),)
    for child in children:
        walk(child, root_context)

    leaf_by_id: dict[str, tuple[dict[str, Any], tuple[dict[str, Any], ...]]] = {}
    source_positions: dict[str, int] = {}
    for position, leaf_record in enumerate(leaves):
        leaf = leaf_record[0]
        leaf_id = str(leaf.get("id") or leaf.get("req_id") or "").strip()
        if leaf_id in leaf_by_id:
            raise ValueError(f"Duplicate leaf requirement id: {leaf_id}")
        leaf_by_id[leaf_id] = leaf_record
        source_positions[leaf_id] = position

    indegree = {leaf_id: 0 for leaf_id in leaf_by_id}
    dependents: dict[str, list[str]] = {leaf_id: [] for leaf_id in leaf_by_id}
    for leaf_id, (leaf, _) in leaf_by_id.items():
        dependency_ids = {
            str(value).strip()
            for value in (leaf.get("dependencies") or [])
            if str(value).strip()
        }
        for dependency_id in dependency_ids:
            if dependency_id not in leaf_by_id:
                raise ValueError(
                    f"Leaf requirement {leaf_id} depends on unknown or non-leaf "
                    f"requirement {dependency_id}"
                )
            indegree[leaf_id] += 1
            dependents[dependency_id].append(leaf_id)

    ready = sorted(
        (leaf_id for leaf_id, degree in indegree.items() if degree == 0),
        key=source_positions.__getitem__,
    )
    ordered_ids: list[str] = []
    while ready:
        leaf_id = ready.pop(0)
        ordered_ids.append(leaf_id)
        for dependent_id in sorted(dependents[leaf_id], key=source_positions.__getitem__):
            indegree[dependent_id] -= 1
            if indegree[dependent_id] == 0:
                ready.append(dependent_id)
        ready.sort(key=source_positions.__getitem__)

    if len(ordered_ids) != len(leaf_by_id):
        cycle_ids = sorted(
            (leaf_id for leaf_id, degree in indegree.items() if degree > 0),
            key=source_positions.__getitem__,
        )
        raise ValueError(f"Leaf requirement dependency cycle detected: {cycle_ids}")

    ordered_leaves = [leaf_by_id[leaf_id] for leaf_id in ordered_ids]
    total = len(ordered_leaves)
    return [
        RequirementModule(
            index=index,
            total=total,
            node_id=str(leaf.get("id") or leaf.get("req_id")).strip(),
            name=str(leaf.get("name") or leaf.get("id") or leaf.get("req_id")).strip(),
            subtree=leaf,
            ancestor_path=ancestors,
        )
        for index, (leaf, ancestors) in enumerate(ordered_leaves, start=1)
    ]


def _codex_config(CodexConfig: Any) -> Any:
    env = os.environ.copy()
    overrides: list[str] = []
    base_url = os.environ.get("OPENAI_BASE_URL", "").strip()
    if base_url:
        env["OPENAI_BASE_URL"] = base_url
        # A non-OpenAI endpoint must be registered as its own provider instead
        # of masquerading as the built-in OpenAI provider. Besides keeping the
        # authentication contract explicit, this lets Codex use its compatible
        # local history-compaction path when a provider does not implement the
        # exact OpenAI /responses/compact output contract (for example,
        # DeepSeek). Merely overriding openai_base_url makes Codex select the
        # OpenAI-specific remote compaction path.
        provider_id = "arcbench_compatible"
        overrides.extend(
            (
                f"model_provider={json.dumps(provider_id)}",
                f"model_providers.{provider_id}.name={json.dumps('ARC-Bench compatible provider')}",
                f"model_providers.{provider_id}.base_url={json.dumps(base_url)}",
                f"model_providers.{provider_id}.env_key={json.dumps('OPENAI_API_KEY')}",
                f"model_providers.{provider_id}.wire_api={json.dumps('responses')}",
                f"model_providers.{provider_id}.requires_openai_auth=false",
            )
        )
    return CodexConfig(env=env, config_overrides=tuple(overrides))


def _shared_developer_instructions(skills_dir: Path) -> str:
    return textwrap.dedent(
        f"""
        The directory already contains an initialized starter application. Preserve existing work.

        Each request supplies exactly one leaf requirement plus its ancestor path from ROOT.
        Work only within that leaf while honoring constraints inherited from its ancestors. Do not
        ask for or read the complete requirements.yaml. Preserve work completed for earlier leaves.

        This is a fresh session for the leaf. Before editing any file, inspect the handoff with
        `git status --short` and `git log -5 --oneline`. Treat the checked-in application and commit
        history as the source of truth for earlier leaves.

        ARC-Bench skills are available in {skills_dir}:
        - Read arcbench-runtime-signals/SKILL.md to report module progress when useful.
        - Read arcbench-traceability/SKILL.md when recording generated interfaces or tests.
        - Read arcbench-checkpoint/SKILL.md before creating a git checkpoint.
        Run their scripts from the current project with --project-dir .; do not hand-write
        runner events or traceability JSON when a bundled script covers the action.
        """
    ).strip()


def _test_developer_instructions(skills_dir: Path) -> str:
    return textwrap.dedent(
        f"""
        You are the test agent for one ARC-Bench requirement leaf. Your only product change is to
        create the prescribed JavaScript Playwright acceptance-test files. Do not implement or
        modify application behavior. Tests must express the supplied scenarios faithfully, not
        merely inspect that source files or strings exist.

        {_shared_developer_instructions(skills_dir)}

        Use the template's JavaScript Playwright framework. Each prescribed `.spec.js` file must
        contain at least one direct Playwright `test(...)` case. It may contain as many test cases
        as the matching scenario needs, but must not cover scenarios assigned to other files. Do
        not use focused, skipped, expected-failure, parameterized, generated, or placeholder cases.
        If dependencies are absent, use the existing backend and frontend lockfiles to install them;
        do not alter package manifests or lockfiles. Ensure the configured Playwright browser is
        available before running discovery.
        Register exactly one traceability test record per scenario and set its scenario_id.

        After checking test discovery, commit the tests and traceability records as one checkpoint.
        The one-line message must have the form `<requirement-id> (tests): <concise summary>`.
        The tests may fail before implementation; never weaken them to obtain a passing result.
        Do not edit anything after the commit. Report its message and hash.
        """
    ).strip()


def _implement_developer_instructions(skills_dir: Path) -> str:
    return textwrap.dedent(
        f"""
        You are the implementation agent for one ARC-Bench requirement leaf. Implement only that
        leaf and leave the application runnable.

        {_shared_developer_instructions(skills_dir)}

        The test agent has already committed immutable acceptance tests for this leaf. Do not edit,
        delete, rename, bypass, skip, or weaken those tests. During implementation and repair turns,
        you are not permitted to create a git commit. Leave product changes uncommitted until the
        runner independently executes every scenario test and explicitly authorizes a final commit.
        """
    ).strip()


def _requirement_record(item: RequirementModule) -> dict[str, Any]:
    return {
        "id": item.node_id,
        "name": item.name,
        "ancestor_path": list(item.ancestor_path),
        "requirement": item.subtree,
    }


def _requirements_yaml(
    module: RequirementModule,
    completed_modules: list[RequirementModule],
) -> tuple[str, str]:
    completed_yaml = yaml.safe_dump(
        [_requirement_record(item) for item in completed_modules],
        allow_unicode=True,
        sort_keys=False,
    ).strip()
    current_yaml = yaml.safe_dump(
        _requirement_record(module),
        allow_unicode=True,
        sort_keys=False,
    ).strip()
    return completed_yaml, current_yaml


def _safe_identifier(value: str) -> str:
    normalized = re.sub(r"[^0-9A-Za-z]+", "_", value).strip("_").lower()
    return normalized or "scenario"


def _scenario_test_specs(module: RequirementModule) -> list[ScenarioTestSpec]:
    raw_scenarios = module.subtree.get("scenarios")
    if not isinstance(raw_scenarios, list) or not raw_scenarios:
        raise ValueError(f"Requirement leaf {module.node_id} must contain at least one scenario")

    leaf_slug = _safe_identifier(module.node_id)
    explicit_ids: set[str] = set()
    for index, scenario in enumerate(raw_scenarios, start=1):
        if not isinstance(scenario, dict):
            raise ValueError(f"Scenario {index} in {module.node_id} must be a mapping")
        explicit_id = str(scenario.get("id") or scenario.get("scenario_id") or "").strip()
        if not explicit_id:
            continue
        if explicit_id in explicit_ids:
            raise ValueError(f"Duplicate scenario id in {module.node_id}: {explicit_id}")
        explicit_ids.add(explicit_id)

    seen_ids: set[str] = set()
    specs: list[ScenarioTestSpec] = []
    for index, scenario in enumerate(raw_scenarios, start=1):
        scenario_id = str(scenario.get("id") or scenario.get("scenario_id") or "").strip()
        if not scenario_id:
            base_id = f"{module.node_id}-SCN-{index}"
            scenario_id = base_id
            suffix = 2
            while scenario_id in explicit_ids or scenario_id in seen_ids:
                scenario_id = f"{base_id}-{suffix}"
                suffix += 1
        if scenario_id in seen_ids:
            raise ValueError(f"Duplicate scenario id in {module.node_id}: {scenario_id}")
        seen_ids.add(scenario_id)
        scenario_name = str(scenario.get("name") or scenario_id).strip()
        scenario_slug = _safe_identifier(scenario_id)
        stem = f"{index:03d}_{scenario_slug}"
        specs.append(
            ScenarioTestSpec(
                scenario_id=scenario_id,
                scenario_name=scenario_name,
                test_file=f"backend/test-e2e/requirements/{leaf_slug}/scenario_{stem}.spec.js",
            )
        )
    return specs


def _module_prompt(
    module: RequirementModule,
    requirements_dir: Path,
    completed_modules: list[RequirementModule],
    skills_dir: Path,
    git_handoff: str,
    test_specs: list[ScenarioTestSpec],
) -> str:
    completed_yaml, current_yaml = _requirements_yaml(module, completed_modules)
    test_command = _playwright_command_text(test_specs)
    tests_yaml = yaml.safe_dump(
        [
            {
                "scenario_id": spec.scenario_id,
                "test_file": spec.test_file,
            }
            for spec in test_specs
        ],
        allow_unicode=True,
        sort_keys=False,
    ).strip()
    return textwrap.dedent(
        f"""
        Implement requirement leaf {module.index}/{module.total}: {module.node_id} - {module.name}

        Requirement source directory: {requirements_dir}
        Skills directory: {skills_dir}

        Git handoff captured immediately before this session:
        ```text
        {git_handoff}
        ```

        The following is the requirements.yaml content visible up to this leaf in dependency-aware
        execution order. Requirements in the first section are already completed: do not
        reimplement them, but preserve their behavior and use their original text as compatibility
        context. The second section is the only requirement to implement in this session.

        Already completed requirements (original YAML content):
        ```yaml
        {completed_yaml}
        ```

        Requirement to complete now (original YAML content):
        ```yaml
        {current_yaml}
        ```

        Immutable scenario tests created by the test agent:
        ```yaml
        {tests_yaml}
        ```

        Leaf test command:
        ```text
        {test_command}
        ```

        Your first shell checks must be `git status --short` and `git log -5 --oneline`.
        Implement the requirement and run the leaf test command. Fix product code until all tests
        pass, but do not commit in this turn; the runner owns the pass gate. Do not start a
        long-running server.
        """
    ).strip()


def _test_prompt(
    module: RequirementModule,
    requirements_dir: Path,
    completed_modules: list[RequirementModule],
    skills_dir: Path,
    git_handoff: str,
    test_specs: list[ScenarioTestSpec],
) -> str:
    completed_yaml, current_yaml = _requirements_yaml(module, completed_modules)
    scenarios = module.subtree.get("scenarios", [])
    discovery_command = _playwright_list_command_text(test_specs)
    mappings = [
        {
            "scenario_id": spec.scenario_id,
            "scenario_name": spec.scenario_name,
            "test_file": spec.test_file,
        }
        for spec in test_specs
    ]
    return textwrap.dedent(
        f"""
        Create acceptance tests for requirement leaf {module.index}/{module.total}:
        {module.node_id} - {module.name}

        Requirement source directory: {requirements_dir}
        Skills directory: {skills_dir}

        Git handoff captured immediately before this session:
        ```text
        {git_handoff}
        ```

        Already completed requirements (original YAML content; compatibility context only):
        ```yaml
        {completed_yaml}
        ```

        Current leaf requirement (original YAML content; test this leaf only):
        ```yaml
        {current_yaml}
        ```

        Current leaf scenarios:
        ```yaml
        {yaml.safe_dump(scenarios, allow_unicode=True, sort_keys=False).strip()}
        ```

        Mandatory one-to-one scenario/test mapping:
        ```yaml
        {yaml.safe_dump(mappings, allow_unicode=True, sort_keys=False).strip()}
        ```

        Create every listed test file and no other `*.spec.js` file in this leaf's test directory.
        Each file must use CommonJS `require('@playwright/test')` and contain one or more direct
        `test(...)` cases covering only its matching scenario's GIVEN/WHEN/THEN behavior. Split a
        scenario into multiple test cases whenever useful. Use accessible roles and names from the
        requirement instead of implementation-specific selectors.

        Do not modify product implementation. Use the traceability skill to register one test row
        per mapping with req_id={module.node_id}, the exact scenario_id and file_path. Verify that
        Playwright `--list` discovers at least one test per file. Do not use `test.skip`,
        `test.fixme`, `test.fail`, `test.only`, or generated/parameterized cases. Commit the test
        phase only after this discovery command succeeds and lists every file:
        ```text
        {discovery_command}
        ```
        Your first shell checks must be `git status --short` and `git log -5 --oneline`.
        """
    ).strip()


def _checkpoint_script(skills_dir: Path) -> Path:
    script = skills_dir / "arcbench-checkpoint" / "scripts" / "arc_checkpoint.py"
    if not script.is_file():
        raise FileNotFoundError(f"Checkpoint script not found: {script}")
    return script


def _runtime_signal_script(skills_dir: Path) -> Path:
    return skills_dir / "arcbench-runtime-signals" / "scripts" / "arc_signal.py"


def _emit_runtime_signal(
    output_dir: Path,
    skills_dir: Path,
    action: str,
    *,
    message: str,
    node_id: str | None = None,
) -> None:
    """Best-effort event emission; logging must never hide the original failure."""
    script = _runtime_signal_script(skills_dir)
    if not output_dir.is_dir() or not script.is_file():
        return
    event_message = message
    if len(event_message) > 8000:
        event_message = (
            event_message[:1000]
            + "\n...[runtime event truncated; full error remains on stderr]...\n"
            + event_message[-6900:]
        )
    command = [
        sys.executable,
        str(script),
        action,
        "--project-dir",
        ".",
        "--message",
        event_message,
    ]
    if node_id:
        command.extend(("--node-id", node_id))
    try:
        completed = subprocess.run(
            command,
            cwd=str(output_dir),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if completed.returncode != 0:
            detail = completed.stderr.strip() or completed.stdout.strip() or "unknown signal error"
            print(f"[codex][log-warning] Runtime signal failed: {detail}", file=sys.stderr, flush=True)
            return
        refresh = subprocess.run(
            [
                sys.executable,
                str(script),
                "refresh",
                "--project-dir",
                ".",
                "--reason",
                "agent_log_updated",
                "--logs",
            ],
            cwd=str(output_dir),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if refresh.returncode != 0:
            detail = refresh.stderr.strip() or refresh.stdout.strip() or "unknown refresh error"
            print(f"[codex][log-warning] Log refresh failed: {detail}", file=sys.stderr, flush=True)
    except Exception as signal_error:
        print(
            f"[codex][log-warning] Could not emit runtime signal: "
            f"{type(signal_error).__name__}: {signal_error}",
            file=sys.stderr,
            flush=True,
        )


def _log_failure(
    output_dir: Path,
    skills_dir: Path,
    error: BaseException,
    *,
    stage: str,
    node_id: str | None = None,
    phase: str | None = None,
) -> None:
    if getattr(error, "_arcbench_logged", False):
        return
    label = " ".join(
        part
        for part in (
            f"node={node_id}" if node_id else None,
            f"phase={phase}" if phase else None,
            f"stage={stage}",
            f"error={type(error).__name__}",
        )
        if part
    )
    message = f"{label}: {error}"
    print(f"[codex][error] {message}", file=sys.stderr, flush=True)
    action = "run-failed"
    if node_id and phase == "test":
        action = "test-failed"
    elif node_id and phase == "implement":
        action = "implement-failed"
    _emit_runtime_signal(output_dir, skills_dir, action, message=message, node_id=node_id)
    try:
        setattr(error, "_arcbench_logged", True)
    except Exception:
        pass


def _log_test_attempt_failure(
    output_dir: Path,
    skills_dir: Path,
    module: RequirementModule,
    attempt: int,
    max_attempts: int,
    report: str,
) -> None:
    message = (
        f"node={module.node_id} phase=implement stage=scenario_test_gate "
        f"attempt={attempt}/{max_attempts}: scenario tests failed\n{report}"
    )
    print(f"[codex][test-failure] {message}", file=sys.stderr, flush=True)
    _emit_runtime_signal(
        output_dir,
        skills_dir,
        "test-failed",
        message=message,
        node_id=module.node_id,
    )


def _run_checkpoint(
    output_dir: Path,
    skills_dir: Path,
    action: str,
    *,
    message: str | None = None,
    no_initial_commit: bool = False,
) -> dict[str, Any]:
    command = [
        sys.executable,
        str(_checkpoint_script(skills_dir)),
        action,
        "--project-dir",
        ".",
    ]
    if message is not None:
        command.extend(("--message", message))
    if no_initial_commit:
        command.append("--no-initial-commit")
    completed = subprocess.run(
        command,
        cwd=str(output_dir),
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if completed.returncode != 0:
        detail = completed.stderr.strip() or completed.stdout.strip() or "checkpoint command failed"
        raise RuntimeError(f"Checkpoint {action} failed: {detail}")
    try:
        result = json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Checkpoint {action} returned invalid JSON: {completed.stdout!r}") from exc
    if not isinstance(result, dict) or result.get("ok") is not True:
        raise RuntimeError(f"Checkpoint {action} failed: {result!r}")
    return result


def _prepare_checkpoint_repo(output_dir: Path, skills_dir: Path) -> None:
    # A newly assembled target gets a clean baseline commit. Existing evolution
    # repositories retain their history; ensure-repo only refreshes identity and
    # the managed ignore rules without swallowing pending work into an "init" commit.
    existing_repo_has_head = False
    if (output_dir / ".git").exists():
        completed = subprocess.run(
            ["git", "rev-parse", "--verify", "HEAD"],
            cwd=str(output_dir),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        existing_repo_has_head = completed.returncode == 0 and bool(completed.stdout.strip())
    _run_checkpoint(
        output_dir,
        skills_dir,
        "ensure-repo",
        no_initial_commit=existing_repo_has_head,
    )


def _git_handoff(output_dir: Path) -> str:
    commands = (
        ("status", ["git", "status", "--short"]),
        ("recent commits", ["git", "log", "-5", "--oneline"]),
    )
    sections: list[str] = []
    for label, command in commands:
        completed = subprocess.run(
            command,
            cwd=str(output_dir),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        content = completed.stdout.strip()
        if completed.returncode != 0:
            content = completed.stderr.strip() or f"command exited {completed.returncode}"
            print(
                f"[codex][git-warning] Git handoff {label} failed "
                f"(exit={completed.returncode}): {content}",
                file=sys.stderr,
                flush=True,
            )
        sections.append(f"{label}:\n{content or '(clean/empty)'}")
    return "\n\n".join(sections)


def _head(output_dir: Path, skills_dir: Path) -> str | None:
    value = _run_checkpoint(output_dir, skills_dir, "head").get("head")
    return str(value).strip() if value else None


def _validate_scenario_tests(
    output_dir: Path,
    module: RequirementModule,
    test_specs: list[ScenarioTestSpec],
) -> None:
    expected_paths = {spec.test_file for spec in test_specs}
    leaf_dir = output_dir / Path(test_specs[0].test_file).parent
    actual_paths = {
        path.relative_to(output_dir).as_posix()
        for path in leaf_dir.rglob("*.spec.js")
        if path.is_file()
    } if leaf_dir.is_dir() else set()
    if actual_paths != expected_paths:
        raise RuntimeError(
            f"Scenario/test files for {module.node_id} are not one-to-one; "
            f"expected={sorted(expected_paths)}, actual={sorted(actual_paths)}"
        )

    for spec in test_specs:
        path = output_dir / spec.test_file
        source = path.read_text(encoding="utf-8")
        if "@playwright/test" not in source:
            raise RuntimeError(f"Playwright import is missing from {spec.test_file}")
        direct_test_cases = re.findall(r"(?m)(?<![\w.])test\s*\(", source)
        if not direct_test_cases:
            raise RuntimeError(
                f"{spec.scenario_id} must map to at least one test case in {spec.test_file}"
            )
        forbidden = re.search(
            r"\btest\s*\.\s*(?:skip|fixme|fail|only|each)\b|"
            r"\btest\s*\.\s*describe\s*\.\s*(?:skip|only)\b",
            source,
        )
        if forbidden:
            raise RuntimeError(
                f"Focused, skipped, expected-failure, or generated Playwright tests are not "
                f"allowed in {spec.test_file}: {forbidden.group(0)}"
            )


def _test_file_hashes(
    output_dir: Path,
    test_specs: list[ScenarioTestSpec],
) -> dict[str, str]:
    return {
        spec.test_file: hashlib.sha256((output_dir / spec.test_file).read_bytes()).hexdigest()
        for spec in test_specs
    }


def _changed_files(output_dir: Path, start_head: str, end_head: str = "HEAD") -> list[str]:
    completed = subprocess.run(
        ["git", "diff", "--name-only", f"{start_head}..{end_head}"],
        cwd=str(output_dir),
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr.strip() or "Unable to inspect committed test changes")
    return [line.strip() for line in completed.stdout.splitlines() if line.strip()]


def _assert_test_phase_scope(
    output_dir: Path,
    module: RequirementModule,
    test_specs: list[ScenarioTestSpec],
    start_head: str,
) -> None:
    test_prefix = str(Path(test_specs[0].test_file).parent.as_posix()) + "/"
    unexpected = [
        path
        for path in _changed_files(output_dir, start_head)
        if not path.startswith(test_prefix)
        and not path.startswith(".arc/traceability/")
        and not path.startswith(".codex/skills/")
        and path != ".gitignore"
    ]
    if unexpected:
        raise RuntimeError(
            f"Test agent modified files outside the {module.node_id} test scope: {unexpected}"
        )


def _playwright_targets(test_specs: list[ScenarioTestSpec]) -> list[str]:
    return [Path(spec.test_file).relative_to("backend").as_posix() for spec in test_specs]


def _playwright_report_paths(spec: ScenarioTestSpec) -> tuple[str, ...]:
    backend_relative = Path(spec.test_file).relative_to("backend").as_posix()
    test_dir_relative = Path(backend_relative).relative_to("test-e2e").as_posix()
    return backend_relative, test_dir_relative, Path(test_dir_relative).name


def _playwright_command(test_specs: list[ScenarioTestSpec]) -> list[str]:
    return [
        "npm",
        "run",
        "--silent",
        "test:e2e",
        "--",
        "--reporter=json",
        *_playwright_targets(test_specs),
    ]


def _playwright_list_command(test_specs: list[ScenarioTestSpec]) -> list[str]:
    return [
        "npm",
        "run",
        "--silent",
        "test:e2e",
        "--",
        "--list",
        *_playwright_targets(test_specs),
    ]


def _playwright_command_text(test_specs: list[ScenarioTestSpec]) -> str:
    return "cd backend && " + " ".join(_playwright_command(test_specs))


def _playwright_list_command_text(test_specs: list[ScenarioTestSpec]) -> str:
    return "cd backend && " + " ".join(_playwright_list_command(test_specs))


def _validate_playwright_discovery(
    output_dir: Path,
    test_specs: list[ScenarioTestSpec],
) -> None:
    timeout_seconds = max(1, int(os.environ.get("ARCBENCH_SCENARIO_TEST_TIMEOUT", "120")))
    command = _playwright_list_command(test_specs)
    try:
        completed = subprocess.run(
            command,
            cwd=str(output_dir / "backend"),
            env=os.environ.copy(),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_seconds,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(
            f"Playwright discovery could not run: {_playwright_list_command_text(test_specs)}: {exc}"
        ) from exc
    output = "\n".join(
        part for part in (completed.stdout.strip(), completed.stderr.strip()) if part
    )
    normalized_output = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", output).replace("\\", "/")
    missing_files = [
        spec.test_file
        for spec in test_specs
        if not any(path in normalized_output for path in _playwright_report_paths(spec))
    ]
    total_match = re.search(
        r"Total:\s+(\d+)\s+tests?\s+in\s+(\d+)\s+files?",
        normalized_output,
    )
    enough_tests = total_match is not None and int(total_match.group(1)) >= len(test_specs)
    exact_files = total_match is not None and int(total_match.group(2)) == len(test_specs)
    if completed.returncode != 0 or missing_files or not enough_tests or not exact_files:
        raise RuntimeError(
            f"Playwright discovery failed (exit={completed.returncode}, missing={missing_files}):\n"
            f"{output or '(no output)'}"
        )


def _parse_playwright_json(output: str) -> dict[str, Any] | None:
    decoder = json.JSONDecoder()
    for match in re.finditer(r"\{", output):
        try:
            payload, _ = decoder.raw_decode(output[match.start() :])
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict) and isinstance(payload.get("suites"), list):
            return payload
    return None


def _playwright_test_records(payload: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    records: list[tuple[str, dict[str, Any]]] = []

    def walk_suite(suite: dict[str, Any], inherited_file: str = "") -> None:
        suite_file = str(suite.get("file") or inherited_file)
        for spec_record in suite.get("specs", []):
            if not isinstance(spec_record, dict):
                continue
            spec_file = str(spec_record.get("file") or suite_file)
            for test_record in spec_record.get("tests", []):
                if isinstance(test_record, dict):
                    records.append((spec_file.replace("\\", "/"), test_record))
        for child in suite.get("suites", []):
            if isinstance(child, dict):
                walk_suite(child, suite_file)

    for suite in payload.get("suites", []):
        if isinstance(suite, dict):
            walk_suite(suite)
    return records


def _run_scenario_tests(
    output_dir: Path,
    test_specs: list[ScenarioTestSpec],
) -> tuple[bool, str]:
    timeout_seconds = max(1, int(os.environ.get("ARCBENCH_SCENARIO_TEST_TIMEOUT", "120")))
    command = _playwright_command(test_specs)
    try:
        completed = subprocess.run(
            command,
            cwd=str(output_dir / "backend"),
            env=os.environ.copy(),
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_seconds,
        )
    except subprocess.TimeoutExpired as exc:
        report = (
            f"$ {_playwright_command_text(test_specs)}\n"
            f"TIMEOUT after {timeout_seconds}s\n{(exc.stdout or '')}{(exc.stderr or '')}"
        )
        return False, report[-12000:]
    except OSError as exc:
        report = f"$ {_playwright_command_text(test_specs)}\nEXECUTION ERROR: {exc}"
        return False, report[-12000:]

    combined_output = "\n".join(
        part for part in (completed.stdout.strip(), completed.stderr.strip()) if part
    )
    payload = _parse_playwright_json(completed.stdout)
    if payload is None:
        report = (
            f"$ {_playwright_command_text(test_specs)}\nexit={completed.returncode}\n"
            f"Playwright JSON report was not found.\n{combined_output or '(no output)'}"
        )
        return False, report[-12000:]

    records = _playwright_test_records(payload)
    counts = {spec.test_file: 0 for spec in test_specs}
    all_records_passed = True
    for source_file, test_record in records:
        normalized_source = source_file.replace("\\", "/")
        for spec in test_specs:
            if any(
                normalized_source.endswith(path)
                for path in _playwright_report_paths(spec)
            ):
                counts[spec.test_file] += 1
                break
        results = [item for item in test_record.get("results", []) if isinstance(item, dict)]
        final_status = str(results[-1].get("status") or "") if results else ""
        expected_status = str(test_record.get("expectedStatus") or "passed")
        if expected_status != "passed" or final_status != "passed":
            all_records_passed = False

    stats = payload.get("stats") if isinstance(payload.get("stats"), dict) else {}
    no_skips_or_failures = all(int(stats.get(key) or 0) == 0 for key in ("skipped", "unexpected", "flaky"))
    each_file_ran = all(count >= 1 for count in counts.values())
    passed = (
        completed.returncode == 0
        and bool(records)
        and each_file_ran
        and all_records_passed
        and no_skips_or_failures
        and not payload.get("errors")
    )
    summary = (
        f"Playwright cases={len(records)}, per_file={counts}, stats={stats}, "
        f"all_passed={passed}"
    )
    report = (
        f"$ {_playwright_command_text(test_specs)}\nexit={completed.returncode}\n"
        f"{summary}\n{combined_output or '(no output)'}"
    )
    return passed, report[-12000:]


def _repair_prompt(test_report: str, test_specs: list[ScenarioTestSpec]) -> str:
    protected = ", ".join(spec.test_file for spec in test_specs)
    return textwrap.dedent(
        f"""
        The runner independently executed the scenario tests and they did not all pass.

        ```text
        {test_report}
        ```

        Diagnose and fix product implementation only. The protected tests are: {protected}
        Do not edit the tests and do not commit. Run every scenario test again and leave the
        corrected implementation uncommitted for another runner verification.
        """
    ).strip()


def _commit_authorization_prompt(module: RequirementModule, test_report: str) -> str:
    return textwrap.dedent(
        f"""
        The runner has independently verified that every scenario test for {module.node_id} passes:

        ```text
        {test_report}
        ```

        You are now authorized to commit. Do not change any file. Review the existing diff, compose
        one concise message in the form `{module.node_id} (implementation): <summary>`, and use the
        checkpoint skill to create exactly one commit. Confirm the final HEAD and clean status, then
        report the message and hash.
        """
    ).strip()


def _fallback_commit_message(module: RequirementModule, phase: str = "implementation") -> str:
    summary = " ".join(module.name.split()) or "complete requirement leaf"
    return f"{module.node_id} ({phase}): {summary}"[:160]


def implement_modules(
    requirements_dir: Path,
    output_dir: Path,
    modules: list[RequirementModule],
    skills_dir: Path,
) -> None:
    model = os.environ.get("MODEL", "").strip() or None
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    completed_modules: list[RequirementModule] = []

    _set_failure_context(stage="checkpoint_repository_setup")
    _prepare_checkpoint_repo(output_dir, skills_dir)

    _set_failure_context(stage="codex_client_startup")
    with Codex(config=_codex_config(CodexConfig)) as codex:
        if api_key:
            _set_failure_context(stage="codex_login")
            codex.login_api_key(api_key)
        for module in modules:
            _set_failure_context(
                stage="scenario_test_mapping",
                node_id=module.node_id,
                phase="test",
            )
            test_specs = _scenario_test_specs(module)
            print(
                f"[codex] Testing leaf {module.index}/{module.total}: {module.node_id} "
                f"({len(test_specs)} scenarios)",
                flush=True,
            )
            test_start_head = _head(output_dir, skills_dir)
            if test_start_head is None:
                raise RuntimeError("Checkpoint repository has no baseline commit")
            _set_failure_context(
                stage="test_agent_session_start",
                node_id=module.node_id,
                phase="test",
            )
            test_thread = codex.thread_start(
                cwd=str(output_dir),
                sandbox=Sandbox.full_access,
                approval_mode=ApprovalMode.deny_all,
                model=model,
                developer_instructions=_test_developer_instructions(skills_dir),
            )
            _set_failure_context(
                stage="test_agent_run",
                node_id=module.node_id,
                phase="test",
            )
            result = test_thread.run(
                _test_prompt(
                    module,
                    requirements_dir,
                    completed_modules,
                    skills_dir,
                    _git_handoff(output_dir),
                    test_specs,
                )
            )
            if getattr(result, "error", None) is not None:
                raise RuntimeError(f"Test agent failed on {module.node_id}: {result.error}")

            _set_failure_context(
                stage="scenario_test_structure_validation",
                node_id=module.node_id,
                phase="test",
            )
            _validate_scenario_tests(output_dir, module, test_specs)
            _set_failure_context(
                stage="scenario_test_discovery",
                node_id=module.node_id,
                phase="test",
            )
            _validate_playwright_discovery(output_dir, test_specs)
            _set_failure_context(
                stage="test_checkpoint",
                node_id=module.node_id,
                phase="test",
            )
            test_checkpoint = _run_checkpoint(
                output_dir,
                skills_dir,
                "commit",
                message=_fallback_commit_message(module, "tests"),
            )
            test_status = _run_checkpoint(output_dir, skills_dir, "status")
            if str(test_status.get("status") or "").strip():
                raise RuntimeError(
                    f"Workspace is dirty after test checkpoint for {module.node_id}: "
                    f"{test_status['status']}"
                )
            _set_failure_context(
                stage="test_scope_validation",
                node_id=module.node_id,
                phase="test",
            )
            try:
                _assert_test_phase_scope(output_dir, module, test_specs, test_start_head)
            except Exception as error:
                _log_failure(
                    output_dir,
                    skills_dir,
                    error,
                    stage="test_scope_validation",
                    node_id=module.node_id,
                    phase="test",
                )
                raise
            protected_hashes = _test_file_hashes(output_dir, test_specs)
            print(
                f"[codex] Test checkpoint for {module.node_id}: {test_checkpoint.get('head')}",
                flush=True,
            )

            print(f"[codex] Implementing leaf {module.index}/{module.total}: {module.node_id}", flush=True)
            _set_failure_context(
                stage="implementation_session_start",
                node_id=module.node_id,
                phase="implement",
            )
            implementation_start_head = _head(output_dir, skills_dir)
            implementation_thread = codex.thread_start(
                cwd=str(output_dir),
                sandbox=Sandbox.full_access,
                approval_mode=ApprovalMode.deny_all,
                model=model,
                developer_instructions=_implement_developer_instructions(skills_dir),
            )
            max_attempts = max(1, int(os.environ.get("ARCBENCH_TEST_REPAIR_ATTEMPTS", "3")))
            test_report = ""
            tests_passed = False
            for attempt in range(1, max_attempts + 1):
                if attempt == 1:
                    prompt = _module_prompt(
                        module,
                        requirements_dir,
                        completed_modules,
                        skills_dir,
                        _git_handoff(output_dir),
                        test_specs,
                    )
                else:
                    prompt = _repair_prompt(test_report, test_specs)
                    print(
                        f"[codex] Repairing {module.node_id} after failed scenario tests "
                        f"({attempt}/{max_attempts})",
                        flush=True,
                    )

                _set_failure_context(
                    stage=f"implementation_attempt_{attempt}",
                    node_id=module.node_id,
                    phase="implement",
                )
                result = implementation_thread.run(prompt)
                if getattr(result, "error", None) is not None:
                    raise RuntimeError(f"Implementation agent failed on {module.node_id}: {result.error}")
                if _head(output_dir, skills_dir) != implementation_start_head:
                    raise RuntimeError(
                        f"Implementation agent committed {module.node_id} before the test gate passed"
                    )
                _validate_scenario_tests(output_dir, module, test_specs)
                if _test_file_hashes(output_dir, test_specs) != protected_hashes:
                    raise RuntimeError(f"Implementation agent modified protected tests for {module.node_id}")

                _set_failure_context(
                    stage=f"scenario_test_gate_attempt_{attempt}",
                    node_id=module.node_id,
                    phase="implement",
                )
                tests_passed, test_report = _run_scenario_tests(output_dir, test_specs)
                if tests_passed:
                    break
                _log_test_attempt_failure(
                    output_dir,
                    skills_dir,
                    module,
                    attempt,
                    max_attempts,
                    test_report,
                )

            if not tests_passed:
                raise RuntimeError(
                    f"Scenario tests did not pass for {module.node_id} after {max_attempts} attempts:\n"
                    f"{test_report}"
                )

            _emit_runtime_signal(
                output_dir,
                skills_dir,
                "test-passed",
                message=f"All scenario test cases passed for {module.node_id}",
                node_id=module.node_id,
            )
            _set_failure_context(
                stage="implementation_commit_authorization",
                node_id=module.node_id,
                phase="implement",
            )
            commit_result = implementation_thread.run(
                _commit_authorization_prompt(module, test_report)
            )
            if getattr(commit_result, "error", None) is not None:
                raise RuntimeError(f"Implementation commit failed on {module.node_id}: {commit_result.error}")
            _validate_scenario_tests(output_dir, module, test_specs)
            if _test_file_hashes(output_dir, test_specs) != protected_hashes:
                raise RuntimeError(f"Protected tests changed during commit for {module.node_id}")
            _set_failure_context(
                stage="post_commit_test_gate",
                node_id=module.node_id,
                phase="implement",
            )
            passed_after_commit, final_report = _run_scenario_tests(output_dir, test_specs)
            if not passed_after_commit:
                raise RuntimeError(
                    f"Scenario tests stopped passing during commit for {module.node_id}:\n{final_report}"
                )

            _set_failure_context(
                stage="implementation_checkpoint",
                node_id=module.node_id,
                phase="implement",
            )
            checkpoint = _run_checkpoint(
                output_dir,
                skills_dir,
                "commit",
                message=_fallback_commit_message(module),
            )
            status = _run_checkpoint(output_dir, skills_dir, "status")
            if str(status.get("status") or "").strip():
                raise RuntimeError(
                    f"Workspace is still dirty after checkpointing {module.node_id}: "
                    f"{status['status']}"
                )
            commit_kind = "fallback commit" if checkpoint.get("committed") else "agent commit"
            print(
                f"[codex] Checkpointed {module.node_id} ({commit_kind}): {checkpoint.get('head')}",
                flush=True,
            )
            completed_modules.append(module)


def main() -> int:
    args = parse_args()
    requirements_dir = Path(args.requirement_path).expanduser().resolve()
    output_dir = Path(args.output_dir).expanduser().resolve()
    agent_root = Path(__file__).resolve().parent
    log_skills_dir = agent_root / "skills"
    try:
        _set_failure_context(stage="requirements_directory_validation")
        if not requirements_dir.is_dir():
            raise FileNotFoundError(f"Requirement directory not found: {requirements_dir}")

        _set_failure_context(stage="template_copy")
        copy_template_contents(agent_root / "template", output_dir)
        _set_failure_context(stage="skills_copy")
        skills_dir = copy_skills_to_output(log_skills_dir, output_dir)
        log_skills_dir = skills_dir
        _set_failure_context(stage="requirements_load")
        modules = load_root_modules(requirements_dir)
        implement_modules(requirements_dir, output_dir, modules, skills_dir)
        return 0
    except Exception as error:
        _log_failure(
            output_dir,
            log_skills_dir,
            error,
            stage=str(_FAILURE_CONTEXT.get("stage") or "unknown"),
            node_id=_FAILURE_CONTEXT.get("node_id"),
            phase=_FAILURE_CONTEXT.get("phase"),
        )
        raise


if __name__ == "__main__":
    raise SystemExit(main())
