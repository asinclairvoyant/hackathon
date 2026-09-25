from __future__ import annotations

import argparse
import json
import os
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
    if not template_dir.is_dir():
        # ARC-Bench assembles the authoritative task template before invoking
        # the agent (and evolution runs already contain the previous-stage
        # application). Reference archives intentionally omit a duplicate
        # template directory, so preserve the prepared output in that case.
        if output_dir.is_dir() and any(output_dir.iterdir()):
            return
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
    """Load every requirement leaf in depth-first source order.

    The public function name is kept for compatibility with existing runners,
    but a module now represents one leaf rather than one direct child of ROOT.
    Each leaf also carries its ancestor metadata so the model retains the
    business context that used to arrive as part of a whole subtree.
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

    total = len(leaves)
    return [
        RequirementModule(
            index=index,
            total=total,
            node_id=str(leaf.get("id") or leaf.get("req_id")).strip(),
            name=str(leaf.get("name") or leaf.get("id") or leaf.get("req_id")).strip(),
            subtree=leaf,
            ancestor_path=ancestors,
        )
        for index, (leaf, ancestors) in enumerate(leaves, start=1)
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


def _developer_instructions(skills_dir: Path) -> str:
    return textwrap.dedent(
        f"""
        You implement an ARC-Bench application in the current working directory.
        The directory already contains an initialized starter application. Preserve existing work.

        Each request supplies exactly one leaf requirement plus its ancestor path from ROOT.
        Implement only that leaf while honoring constraints inherited from its ancestors. Do not
        ask for or read the complete requirements.yaml. Preserve work completed for earlier leaves,
        make practical code changes, and leave the application runnable.

        This is a fresh session for the leaf. Before editing any file, inspect the handoff with
        `git status --short` and `git log -5 --oneline`. Treat the checked-in application and commit
        history as the source of truth for earlier leaves.

        ARC-Bench skills are available in {skills_dir}:
        - Read arcbench-runtime-signals/SKILL.md to report module progress when useful.
        - Read arcbench-traceability/SKILL.md when recording generated interfaces or tests.
        - Read arcbench-checkpoint/SKILL.md before creating the required git checkpoint.
        Run their scripts from the current project with --project-dir .; do not hand-write
        runner events or traceability JSON when a bundled script covers the action.

        At the very end, after relevant validation, review the diff and create exactly one coherent
        checkpoint for this leaf. Use a one-line message in the form
        `<requirement-id> (implementation): <concise summary>`. Run the checkpoint skill's commit
        command, then confirm the resulting HEAD and clean status. Do not edit files after that
        final commit. Report the commit message and hash in the final response.
        """
    ).strip()


def _module_prompt(
    module: RequirementModule,
    requirements_dir: Path,
    completed_modules: list[RequirementModule],
    skills_dir: Path,
    git_handoff: str,
) -> str:
    def requirement_record(item: RequirementModule) -> dict[str, Any]:
        return {
            "id": item.node_id,
            "name": item.name,
            "ancestor_path": list(item.ancestor_path),
            "requirement": item.subtree,
        }

    completed_yaml = yaml.safe_dump(
        [requirement_record(item) for item in completed_modules],
        allow_unicode=True,
        sort_keys=False,
    ).strip()
    current_yaml = yaml.safe_dump(
        requirement_record(module),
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

        The following is the requirements.yaml content visible up to this leaf in depth-first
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

        Your first shell checks must be `git status --short` and `git log -5 --oneline`.
        Finish by validating the work, committing this leaf with the checkpoint skill, and
        summarizing the files changed plus the final commit. Do not start a long-running server.
        """
    ).strip()


def _checkpoint_script(skills_dir: Path) -> Path:
    script = skills_dir / "arcbench-checkpoint" / "scripts" / "arc_checkpoint.py"
    if not script.is_file():
        raise FileNotFoundError(f"Checkpoint script not found: {script}")
    return script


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
    _run_checkpoint(
        output_dir,
        skills_dir,
        "ensure-repo",
        no_initial_commit=(output_dir / ".git").exists(),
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
        sections.append(f"{label}:\n{content or '(clean/empty)'}")
    return "\n\n".join(sections)


def _fallback_commit_message(module: RequirementModule) -> str:
    summary = " ".join(module.name.split()) or "complete requirement leaf"
    return f"{module.node_id} (implementation): {summary}"[:160]


def implement_modules(
    requirements_dir: Path,
    output_dir: Path,
    modules: list[RequirementModule],
    skills_dir: Path,
) -> None:
    model = os.environ.get("MODEL", "").strip() or None
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    completed_modules: list[RequirementModule] = []

    _prepare_checkpoint_repo(output_dir, skills_dir)

    with Codex(config=_codex_config(CodexConfig)) as codex:
        if api_key:
            codex.login_api_key(api_key)
        for module in modules:
            print(f"[codex] Implementing leaf {module.index}/{module.total}: {module.node_id}", flush=True)
            handoff = _git_handoff(output_dir)
            thread = codex.thread_start(
                cwd=str(output_dir),
                sandbox=Sandbox.full_access,
                approval_mode=ApprovalMode.deny_all,
                model=model,
                developer_instructions=_developer_instructions(skills_dir),
            )
            result = thread.run(
                _module_prompt(module, requirements_dir, completed_modules, skills_dir, handoff)
            )
            if getattr(result, "error", None) is not None:
                raise RuntimeError(f"Codex failed on {module.node_id}: {result.error}")

            # The leaf agent is required to commit its own summarized checkpoint.
            # This fallback captures any remaining changes if a compatible model
            # omitted that final tool action, so the next isolated session always
            # receives a committed handoff.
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
    if not requirements_dir.is_dir():
        raise FileNotFoundError(f"Requirement directory not found: {requirements_dir}")

    agent_root = Path(__file__).resolve().parent
    copy_template_contents(agent_root / "template", output_dir)
    skills_dir = copy_skills_to_output(agent_root / "skills", output_dir)
    implement_modules(requirements_dir, output_dir, load_root_modules(requirements_dir), skills_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
