"""Private agent workspaces and an inherited Linux kernel filesystem allowlist.

Never mount or share the runner's Git object database: it may contain requirements
or application source which is not allowed for the receiving role.
"""
from __future__ import annotations

import ctypes
import hashlib
import io
import json
import os
import signal
import shutil
import subprocess
import sys
import tempfile
import tarfile
from pathlib import Path
from types import SimpleNamespace
from typing import Any

DESIGN_DOCUMENT = "docs/architecture.md"
NODE_DESIGN_DIRECTORY = "docs/node-designs"
EVOLUTION_PLAN_DOCUMENT = "docs/evolution-probe-plan.json"
IMPLEMENT_PROTECTED_INFRASTRUCTURE = (
    "backend/playwright.config.js",
    "backend/src/database/prepare_e2e.js",
    "backend/src/database/test_harness.js",
)


class AgentScopeViolation(RuntimeError):
    def __init__(self, role: str, paths: list[str]):
        self.paths = tuple(paths)
        super().__init__(f"{role} agent modified read-only files outside its allowed scope: {list(self.paths)}")


def _implement_protected_path(path: str) -> bool:
    name = Path(path).name.lower()
    return (
        path in IMPLEMENT_PROTECTED_INFRASTRUCTURE
        or path == DESIGN_DOCUMENT
        or path == EVOLUTION_PLAN_DOCUMENT
        or (path.startswith("docs/architecture-") and path.endswith(".md"))
        or path.startswith(NODE_DESIGN_DIRECTORY + "/")
        or path.startswith(("backend/test-e2e/", "requirements/", ".codex/"))
        or name in {"requirements.yaml", "requirements.yml"}
    )


def _implement_protected_workspace_files(workspace: Path) -> set[str]:
    """See protected files even if an edited .gitignore hides them from Git."""
    protected: set[str] = set()
    for directory in ("backend/test-e2e", "requirements", ".codex", NODE_DESIGN_DIRECTORY):
        root = workspace / directory
        if not root.is_dir():
            continue
        protected.update(
            path.relative_to(workspace).as_posix()
            for path in root.rglob("*")
            if path.is_file() or path.is_symlink()
        )
    for relative in (*IMPLEMENT_PROTECTED_INFRASTRUCTURE, DESIGN_DOCUMENT, EVOLUTION_PLAN_DOCUMENT,
                     "requirements.yaml", "requirements.yml"):
        path = workspace / relative
        if path.is_file() or path.is_symlink():
            protected.add(relative)
    docs = workspace / "docs"
    if docs.is_dir():
        protected.update(
            path.relative_to(workspace).as_posix()
            for path in docs.glob("architecture-*.md")
            if path.is_file() or path.is_symlink()
        )
    return protected


def enforce_landlock(workspace: Path, dependency_roots: list[Path]) -> None:
    if sys.platform != "linux":
        raise RuntimeError("Agent isolation requires Linux Landlock; refusing unrestricted execution")
    libc = ctypes.CDLL(None, use_errno=True)
    # Linux syscall numbers are identical on supported x86_64/aarch64 runners.
    abi = libc.syscall(444, 0, 0, 1)
    if abi < 3:
        raise RuntimeError(f"Landlock ABI >= 3 is required (detected {abi}, errno={ctypes.get_errno()})")
    read = (1 << 0) | (1 << 2) | (1 << 3)  # EXECUTE, READ_FILE, READ_DIR
    handled = (1 << 15) - 1  # through TRUNCATE (ABI 3), includes REFER
    if abi >= 5:
        handled |= 1 << 15  # IOCTL_DEV

    class Ruleset(ctypes.Structure):
        _fields_ = [("handled_access_fs", ctypes.c_uint64)]

    class PathRule(ctypes.Structure):
        _pack_ = 1
        _fields_ = [("allowed_access", ctypes.c_uint64), ("parent_fd", ctypes.c_int32)]

    ruleset = libc.syscall(444, ctypes.byref(Ruleset(handled)), ctypes.sizeof(Ruleset), 0)
    if ruleset < 0:
        raise OSError(ctypes.get_errno(), "landlock_create_ruleset failed")

    def grant(path: Path, permissions: int) -> None:
        if not path.exists():
            return
        fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
        try:
            allowed = permissions if path.is_dir() else permissions & ((1 << 0) | (1 << 1) | (1 << 2) | (1 << 14) | (1 << 15))
            rule = PathRule(allowed, fd)
            if libc.syscall(445, ruleset, 1, ctypes.byref(rule), 0) < 0:
                raise OSError(ctypes.get_errno(), f"landlock_add_rule failed: {path}")
        finally:
            os.close(fd)

    try:
        for root in ("/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc", "/ms-playwright"):
            grant(Path(root), read)
        # The local runner installs Python SDK packages here. On runners that
        # install them elsewhere, the absent path is ignored by grant().
        grant(Path("/tmp/arcbench-agent-deps"), read)
        grant(workspace, handled)
        grant(Path("/dev"), handled)
        # Chromium's child processes need their own dynamic /proc entries.
        # Landlock's ptrace-domain restrictions prevent access to the unconfined
        # runner's memory/fds; symlink targets still require their own file rule.
        grant(Path("/proc"), (1 << 2) | (1 << 3))
        grant(Path("/sys"), (1 << 2) | (1 << 3))
        for root in dependency_roots:
            grant(root, read)
        if libc.prctl(38, 1, 0, 0, 0) < 0:  # PR_SET_NO_NEW_PRIVS
            raise OSError(ctypes.get_errno(), "PR_SET_NO_NEW_PRIVS failed")
        if libc.syscall(446, ruleset, 0) < 0:
            raise OSError(ctypes.get_errno(), "landlock_restrict_self failed")
    finally:
        os.close(ruleset)


def git_files(root: Path) -> set[str]:
    result = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=root, capture_output=True, check=True)
    paths = {name.decode("utf-8", errors="surrogateescape") for name in result.stdout.split(b"\0") if name}
    # Runtime state is never a product change even if an agent edits .gitignore.
    return {path for path in paths if path not in {".runtime", "backend/node_modules", "frontend/node_modules"}
            and not path.startswith((".runtime/", "backend/node_modules/", "frontend/node_modules/"))}


def _raw_requirement(path: Path, source_dir: Path) -> bool:
    return path.name.lower() in {"requirements.yaml", "requirements.yml"} or path.resolve().is_relative_to(source_dir.resolve())


def _copy_file(source: Path, target: Path) -> None:
    if source.is_symlink() or any(parent.is_symlink() for parent in source.parents):
        raise RuntimeError(f"Agent projection rejects symlink to runner files: {source}")
    if target.is_symlink() or any(parent.is_symlink() for parent in target.parents):
        raise RuntimeError(f"Agent projection rejects destination symlink: {target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)


def _merge_test_traceability(source: Path, target: Path) -> None:
    incoming = json.loads(source.read_text(encoding="utf-8"))
    existing = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    if not isinstance(incoming, dict) or not isinstance(existing, dict):
        raise RuntimeError(f"Traceability table must contain an object: {source}")
    existing.update(incoming)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _initialize_sanitized_git(workspace: Path, original: Path, *, revision: str | None = None) -> None:
    def git(*args: str, input: str | None = None) -> str:
        result = subprocess.run(["git", *args], cwd=workspace, input=input, text=True, capture_output=True, check=True)
        return result.stdout.strip()

    git("init", "-q")
    git("config", "user.name", "ARC-Bench Agent")
    git("config", "user.email", "agent@arcbench.local")
    git("add", "-A")
    tree = git("write-tree")
    command = ["git", "log", "-5", "--format=%B%x00"]
    if revision is not None:
        command.append(revision)
    history = subprocess.run(command, cwd=original, text=True, capture_output=True, check=True).stdout
    messages = [message.strip() for message in history.split("\0") if message.strip()]
    parent: str | None = None
    for message in reversed(messages or ["ARC-Bench isolated baseline"]):
        args = ["commit-tree", tree]
        if parent:
            args.extend(("-p", parent))
        parent = git(*args, input=message + "\n")
    git("update-ref", "HEAD", parent)


def _link_dependency_packages(source: Path, target: Path) -> None:
    # Package code remains read-only; build-tool caches live in the private
    # node_modules root. Linking the entire root would break Vite's .vite-temp.
    target.mkdir(parents=True, exist_ok=True)
    for child in source.iterdir():
        destination = target / child.name
        if child.name.startswith(".vite") or child.name == ".cache":
            continue
        if child.name.startswith("@") and child.is_dir():
            _link_dependency_packages(child, destination)
        elif child.name == ".bin" and child.is_dir():
            destination.mkdir()
            for executable in child.iterdir():
                destination.joinpath(executable.name).symlink_to(executable.resolve())
        elif child.is_dir() or child.is_symlink():
            destination.symlink_to(child.resolve(), target_is_directory=child.is_dir())
        elif child.is_file():
            shutil.copy2(child, destination)


def verify_linked_dependencies(workspace: Path, role: str) -> list[str]:
    """Probe the package entrypoints actually needed by this role after sandboxing."""
    if role in {"probe", "design", "design-review"}:
        return []
    probes = [("backend", "@playwright/test", "cli.js")]
    if role != "test":
        probes.append(("frontend", "vite", "bin/vite.js"))
    verified: list[str] = []
    for project, package, entrypoint in probes:
        link = workspace / project / "node_modules" / package
        candidate = link / entrypoint
        if not link.is_symlink():
            raise RuntimeError(f"Required dependency link is missing: {link}")
        try:
            with candidate.open("rb") as package_file:
                package_file.read(1)
        except OSError as exc:
            raise RuntimeError(
                f"Sandbox cannot read linked dependency {candidate}: {type(exc).__name__}: {exc}"
            ) from exc
        verified.append(candidate.relative_to(workspace).as_posix())
    return verified


def _copy_test_tooling(source: Path, target: Path) -> None:
    """Freeze only Playwright tooling; a concurrent npm ci must not invalidate tests."""
    for package in ("@playwright/test", "playwright", "playwright-core"):
        installed = (source / package).resolve(strict=True)
        # Installed package contents are expected to be plain files, not links into product code.
        if any(path.is_symlink() for path in installed.rglob("*")):
            raise RuntimeError(f"Test tooling package contains a symlink: {package}")
        shutil.copytree(installed, target / package)
    executables = target / ".bin"
    executables.mkdir()
    (executables / "playwright").symlink_to("../playwright/cli.js")
    (executables / "playwright-test").symlink_to("../@playwright/test/cli.js")


def freeze_initial_template(output_dir: Path, requirements_dir: Path, *, revision: str | None = None,
                            tooling_source: Path | None = None) -> Path:
    """Freeze a sanitized application snapshot, optionally at an exact Git checkpoint."""
    snapshot = Path(tempfile.mkdtemp(prefix="arcbench-initial-template-"))
    try:
        requirement_prefix = requirements_dir.resolve().relative_to(output_dir.resolve()).parts
    except ValueError:
        requirement_prefix = ()
    if revision is None:
        for relative in sorted(git_files(output_dir)):
            source = output_dir / relative
            if (relative.startswith((".arc/", ".runtime/")) or source.name == ".env"
                    or source.name.startswith(".env.") or _raw_requirement(source, requirements_dir)):
                continue
            if source.is_file():
                _copy_file(source, snapshot / relative)
    else:
        archive = subprocess.run(
            ["git", "archive", "--format=tar", revision], cwd=output_dir, capture_output=True,
        )
        if archive.returncode != 0:
            raise RuntimeError(f"Cannot freeze Git revision {revision}: {archive.stderr.decode(errors='replace').strip()}")
        with tarfile.open(fileobj=io.BytesIO(archive.stdout), mode="r:") as tree:
            for member in tree:
                relative = member.name
                path = Path(relative)
                if (member.isdir() or relative.startswith((".arc/", ".runtime/"))
                        or (requirement_prefix and path.parts[:len(requirement_prefix)] == requirement_prefix)
                        or path.name == ".env" or path.name.startswith(".env.")
                        or path.name.lower() in {"requirements.yaml", "requirements.yml"}):
                    continue
                if (path.is_absolute() or ".." in path.parts or not member.isfile()):
                    raise RuntimeError(f"Unsafe file in Git snapshot {revision}: {relative}")
                target = snapshot / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                source = tree.extractfile(member)
                if source is None:
                    raise RuntimeError(f"Cannot read Git snapshot file: {relative}")
                with source, target.open("wb") as destination:
                    shutil.copyfileobj(source, destination)
    # A resumed run can select a pre-design Git revision for its two-leaf-lag
    # test snapshot. Designs are guidance, not product code: keep them visible
    # even when that older revision predates their commits.
    design_source = output_dir / DESIGN_DOCUMENT
    if design_source.is_file():
        _copy_file(design_source, snapshot / DESIGN_DOCUMENT)
    for source in sorted((output_dir / NODE_DESIGN_DIRECTORY).glob("*.md")):
        if source.is_file():
            _copy_file(source, snapshot / source.relative_to(output_dir))
    tooling = output_dir / "backend/node_modules"
    if tooling_source is not None and tooling_source.is_dir():
        # Snapshots live together under /tmp, so hard links avoid recopying Playwright
        # packages for every leaf while retaining immutable, sandbox-readable tooling.
        shutil.copytree(tooling_source, snapshot / "backend/node_modules",
                        symlinks=True, copy_function=os.link)
    elif tooling.is_dir():
        _copy_test_tooling(tooling, snapshot / "backend/node_modules")
    return snapshot


def initial_template_path(workspace: Path) -> Path | None:
    metadata = workspace / ".runtime/initial-template.json"
    return Path(json.loads(metadata.read_text())["path"]) if metadata.is_file() else None


def _test_snapshot_product_path(path: str) -> bool:
    name = Path(path).name
    return (
        not path.startswith((
            ".arc/", ".codex/", ".runtime/", "backend/test-e2e/",
            "backend/node_modules/", "frontend/node_modules/", "requirements/",
        ))
        and name not in {".env", ".gitignore"}
        and not name.startswith(".env.")
        and name.lower() not in {"requirements.yaml", "requirements.yml"}
    )


def prepare_agent_workspace(
    output_dir: Path,
    requirements_dir: Path,
    role: str,
    test_files: set[str],
    *,
    initial_template: Path | None = None,
    include_product_code: bool = False,
    snapshot_revision: str | None = None,
    review_yaml_files: dict[str, str] | None = None,
) -> Path:
    workspace = Path(tempfile.mkdtemp(prefix=f"arcbench-{role}-"))
    # Do not grant runtime directories which contain the authoritative project.
    for root in ("/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc", "/dev", "/ms-playwright", "/proc", "/sys"):
        if output_dir.resolve().is_relative_to(Path(root).resolve()) or requirements_dir.resolve().is_relative_to(Path(root).resolve()):
            raise RuntimeError(f"Authoritative project cannot be inside a sandbox runtime allowlist: {root}")
    if role == "test":
        initial_template = initial_template or freeze_initial_template(output_dir, requirements_dir)
        source_dir = initial_template
        paths = {
            path.relative_to(source_dir).as_posix() for path in source_dir.rglob("*")
            if path.is_file()
        }
        paths = {
            path for path in paths
            if path.startswith((".codex/skills/", NODE_DESIGN_DIRECTORY + "/"))
            or path in {".gitignore", DESIGN_DOCUMENT} or path in test_files
            or (include_product_code and (_test_snapshot_product_path(path) or path.startswith("backend/test-e2e/")))
        }
        product_paths = {path for path in paths if _test_snapshot_product_path(path)} if include_product_code else set()
        if include_product_code and not product_paths:
            raise RuntimeError("Test snapshot requested implementation code but contained no product files")
    elif role == "probe":
        # Comparison needs only the YAML inputs that the runner adds below.
        # Do not copy application source, tests, seeds, or a dependency inventory.
        source_dir = output_dir
        paths = set()
    else:
        source_dir = output_dir
        paths = git_files(output_dir)
        if role == "test-review":
            paths = {
                path for path in paths
                if not ((path.startswith("backend/test-e2e/requirements/") and path.endswith((".spec.js", ".json"))
                         or path.startswith("backend/test-e2e/seeds/") and path.endswith(".json"))
                        and path not in test_files)
            }
    for relative in sorted(paths):
        source = source_dir / relative
        if source.is_file() and not _raw_requirement(source, requirements_dir):
            _copy_file(source, workspace / relative)
    if role == "test":
        # Prior JSON fixtures are reusable even when the product-code snapshot
        # intentionally lags two leaves. Never project newer implementation.
        for relative in sorted(git_files(output_dir)):
            if relative.startswith("backend/test-e2e/seeds/") and relative.endswith(".json"):
                _copy_file(output_dir / relative, workspace / relative)
    if review_yaml_files is not None:
        if role != "test-review":
            raise RuntimeError("Only test reviewers may receive projected requirement YAML")
        for relative, content in review_yaml_files.items():
            path = Path(relative)
            if (path.is_absolute() or ".." in path.parts or len(path.parts) != 2
                    or path.parts[0] != "review-requirements" or path.suffix != ".yaml"):
                raise RuntimeError(f"Unsafe review requirement path: {relative}")
            target = workspace / path
            if target.exists() or target.is_symlink():
                raise RuntimeError(f"Review requirement projection collides with a product file: {relative}")
            if target.parent.is_symlink():
                raise RuntimeError(f"Review requirement projection collides with a symlink: {relative}")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
    if role == "test" and include_product_code:
        for relative in sorted(product_paths):
            if hashlib.sha256((source_dir / relative).read_bytes()).digest() != hashlib.sha256(
                (workspace / relative).read_bytes()
            ).digest():
                raise RuntimeError(f"Test workspace implementation snapshot differs: {relative}")
        print(f"[codex][test-snapshot] verified_product_files={len(product_paths)} "
              f"source={initial_template}", flush=True)

    if role == "test":
        backend = workspace / "backend"
        backend.mkdir(exist_ok=True)
        for relative in ("backend/package.json", "backend/playwright.config.js"):
            _copy_file(initial_template / relative, workspace / relative)
        runtime = workspace / ".runtime"
        runtime.mkdir()
        (runtime / "template").symlink_to(initial_template, target_is_directory=True)
        (runtime / "initial-template.json").write_text(json.dumps({"path": str(initial_template)}))
    ignore = workspace / ".gitignore"
    ignore.write_text((ignore.read_text() if ignore.exists() else "") + "\n.runtime/\nbackend/node_modules/\nfrontend/node_modules/\n")
    for relative in ("backend/node_modules", "frontend/node_modules"):
        if role in {"probe", "design", "design-review"} or (role == "test" and relative.startswith("frontend")):
            continue
        source = source_dir / relative
        if source.is_dir():
            target = workspace / relative
            if role == "test":
                _link_dependency_packages(source, target)
            else:
                _link_dependency_packages(source, target)
    _initialize_sanitized_git(workspace, output_dir, revision=snapshot_revision)
    return workspace


class IsolatedAgent:
    """One persistent Codex thread in a restricted worker process.

    The authoritative project is never accessible to the worker. Synchronization
    is performed by the trusted runner between turns; each test workspace receives
    a frozen snapshot through the leaf two positions before its own.
    """

    def __init__(self, workspace: Path, output_dir: Path, requirements_dir: Path, role: str, test_files: set[str], model: str | None, instructions: str):
        self.workspace = workspace
        self.output_dir = output_dir
        self.requirements_dir = requirements_dir
        self.role = role
        self.test_files = test_files
        self.authorize_commit = role == "test"
        self.closed = False
        self.commit_message: str | None = None
        self.baseline = self._snapshot()
        self.pending_snapshot: dict[str, str] | None = None
        self.process = subprocess.Popen(
            [sys.executable, "-u", str(Path(__file__).with_name("agent_worker.py"))],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True,
            cwd=workspace, start_new_session=True,
        )
        dependency_roots = [str((output_dir / path).resolve()) for path in ("backend/node_modules", "frontend/node_modules") if (output_dir / path).is_dir() and role not in {"probe", "test", "design", "design-review"}]
        if role == "test":
            frozen = initial_template_path(workspace)
            if frozen is None:
                self.close()
                raise RuntimeError("Test agent has no frozen initial template")
            dependency_roots.append(str(frozen.resolve()))
        browser_cache = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or str(Path.home() / ".cache/ms-playwright"))
        if role not in {"probe", "test", "design", "design-review"} and browser_cache.is_dir():
            dependency_roots.append(str(browser_cache.resolve()))
        for root in dependency_roots:
            if output_dir.resolve().is_relative_to(Path(root)) or requirements_dir.resolve().is_relative_to(Path(root)):
                self.close()
                raise RuntimeError(f"Unsafe dependency sandbox root contains authoritative files: {root}")
        try:
            self._request({"action": "start", "workspace": str(workspace), "dependency_roots": dependency_roots,
                           "model": model, "instructions": instructions, "role": role})
        except Exception:
            self.close()
            raise

    def _snapshot(self) -> dict[str, str]:
        hashes: dict[str, str] = {}
        paths = git_files(self.workspace)
        if self.role == "implement":
            paths.update(_implement_protected_workspace_files(self.workspace))
        for relative in paths:
            path = self.workspace / relative
            if path.is_symlink() or any(parent.is_symlink() for parent in path.parents):
                raise RuntimeError(f"Agent workspace rejects symlink: {relative}")
            if path.is_file():
                hashes[relative] = hashlib.sha256(path.read_bytes()).hexdigest()
        return hashes

    def _request(self, payload: dict[str, Any]) -> SimpleNamespace:
        self.process.stdin.write(json.dumps(payload) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError(f"Isolated {self.role} worker exited (status={self.process.poll()})")
        result = json.loads(line)
        if result.get("worker_error"):
            raise RuntimeError(f"Isolated {self.role} worker failed: {result['worker_error']}")
        return SimpleNamespace(**result)

    def run(self, prompt: str, *, sync: bool = True) -> SimpleNamespace:
        if self.pending_snapshot is not None:
            raise RuntimeError("Agent has unpromoted changes from an earlier turn")
        old_head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=self.workspace, text=True, capture_output=True, check=True).stdout.strip()
        result = self._request({"action": "run", "prompt": prompt,
                                "review_allowed": self.role == "implement" and not self.authorize_commit})
        print(f"[codex][agent-metrics] role={self.role} duration_ms={getattr(result, 'duration_ms', None)} "
              f"usage={json.dumps(getattr(result, 'usage', None))}", flush=True)
        new_head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=self.workspace, text=True, capture_output=True, check=True).stdout.strip()
        if new_head != old_head and not self.authorize_commit:
            raise RuntimeError(f"{self.role} agent committed before runner authorization")
        if new_head != old_head:
            count = subprocess.run(["git", "rev-list", "--count", f"{old_head}..{new_head}"], cwd=self.workspace, text=True, capture_output=True, check=True).stdout.strip()
            if count != "1":
                raise RuntimeError(f"{self.role} agent must create exactly one commit, got {count}")
            self.commit_message = subprocess.run(["git", "log", "-1", "--format=%s"], cwd=self.workspace, text=True, capture_output=True, check=True).stdout.strip()
        current = self._snapshot()
        self._changed_files(current)
        self.pending_snapshot = current
        if sync:
            self.sync_changes()
        return result

    def _changed_files(self, current: dict[str, str]) -> set[str]:
        changed = {path for path in self.baseline.keys() | current.keys() if self.baseline.get(path) != current.get(path)}
        if self.role == "probe":
            if changed:
                raise AgentScopeViolation("probe", sorted(changed))
            return changed
        if self.role in {"test", "test-review", "design", "design-review"}:
            allowed = self.test_files
            def new_seed(path: str) -> bool:
                return (self.role in {"test", "test-review"}
                        and path.startswith("backend/test-e2e/seeds/") and path.endswith(".json")
                        and path not in self.baseline and path in current)

            unexpected = {path for path in changed if path not in allowed and not new_seed(path)
                          and not (self.role == "test" and (path.startswith(".arc/traceability/") or path == ".gitignore"))}
            if self.role == "test":
                unexpected.update(path for path in changed if path.startswith("backend/test-e2e/seeds/")
                                  and path in self.baseline)
            if unexpected:
                raise RuntimeError(f"{self.role} agent modified files outside its leaf scope: {sorted(unexpected)}")
        elif self.role == "implement":
            forbidden = sorted(path for path in changed if _implement_protected_path(path))
            if forbidden:
                raise AgentScopeViolation("implement", forbidden)
        elif self.role == "final-review":
            def permitted(path: str) -> bool:
                if path == "requirements.yaml" or path.startswith("requirements/"):
                    return False
                if path.startswith((".arc/", ".codex/", ".runtime/", "docs/")):
                    return False
                if path in {".gitignore", "AGENTS.md", "ARCHITECTURE.md", "README.md"}:
                    return False
                if path.startswith("backend/test-e2e/seeds/"):
                    return path.endswith(".json") and path not in self.baseline and path in current
                if path.startswith("backend/test-e2e/"):
                    return (path.startswith("backend/test-e2e/requirements/")
                            and path.endswith(".spec.js") and path in current)
                if path.startswith("backend/"):
                    return path not in {
                        "backend/playwright.config.js",
                        "backend/src/database/prepare_e2e.js",
                        "backend/src/database/test_harness.js",
                    } and not path.startswith("backend/node_modules/")
                return path.startswith("frontend/") and not path.startswith("frontend/node_modules/")

            unexpected = sorted(path for path in changed if not permitted(path))
            if unexpected:
                raise RuntimeError(f"Final-review agent modified files outside implementation/test scope: {unexpected}")
        return changed

    def retry_unpromoted_final_review_turn(self) -> None:
        if self.role != "final-review":
            raise RuntimeError("Only final-review agents may retry an unpromoted turn")
        self.pending_snapshot = None

    def retry_unpromoted_probe_turn(self) -> None:
        if self.role != "probe":
            raise RuntimeError("Only probe agents may discard a read-only comparison turn")
        self.pending_snapshot = None

    def retry_unpromoted_design_turn(self) -> None:
        if self.role not in {"design", "design-review"}:
            raise RuntimeError("Only design agents or reviewers may retry an unpromoted design turn")
        self.pending_snapshot = None

    def retry_unpromoted_test_turn(self) -> None:
        """Allow one repair turn without promoting the earlier test-agent result."""
        if self.role != "test":
            raise RuntimeError("Only test agents may retry an unpromoted test turn")
        # Discovery can itself create temporary files while importing test modules.
        # Keep the original baseline so the final turn still checks/promotes every
        # change, including any artifacts left by that discovery command.
        self.pending_snapshot = None

    def sync_changes(self) -> None:
        """Promote a staged turn only when the runner reaches its topological slot."""
        if self.pending_snapshot is None:
            raise RuntimeError("Agent has no staged changes to promote")
        current = self._snapshot()
        if current != self.pending_snapshot:
            raise RuntimeError(f"{self.role} workspace changed after its staged turn")
        changed = self._changed_files(current)
        for relative in sorted(changed):
            if self.role == "test" and relative == ".gitignore":
                continue
            target = self.output_dir / relative
            if _raw_requirement(target, self.requirements_dir):
                raise RuntimeError(f"Agent attempted to write an original requirement file: {relative}")
            if target.is_symlink():
                raise RuntimeError(f"Agent synchronization rejects authoritative symlink: {relative}")
            source = self.workspace / relative
            if relative not in current:
                if self.role == "test" and relative.startswith(".arc/traceability/"):
                    raise RuntimeError(f"Test agent cannot delete shared traceability: {relative}")
                if target.is_file():
                    target.unlink()
            elif self.role == "test" and relative.startswith(".arc/traceability/") and source.suffix == ".json":
                if any(parent.is_symlink() for parent in target.parents):
                    raise RuntimeError(f"Traceability synchronization rejects destination symlink: {target}")
                _merge_test_traceability(source, target)
            else:
                if (self.role == "test" and relative.startswith("backend/test-e2e/seeds/")
                        and relative not in self.baseline and target.exists()):
                    if target.read_bytes() == source.read_bytes():
                        continue
                    raise RuntimeError(f"New seed filename collides with an existing fixture: {relative}")
                _copy_file(source, target)
        self.baseline = current
        self.pending_snapshot = None

    def refresh(self) -> None:
        # Reviewer changes must become visible to the existing implementation session.
        if self.pending_snapshot is not None:
            raise RuntimeError("Cannot refresh an agent with unpromoted changes")
        output_files = git_files(self.output_dir)
        for relative in sorted(git_files(self.workspace) - output_files):
            if relative.startswith("backend/test-e2e/") and relative.endswith((".spec.js", ".json")):
                (self.workspace / relative).unlink(missing_ok=True)
        for relative in sorted(output_files):
            source = self.output_dir / relative
            if source.is_file() and not _raw_requirement(source, self.requirements_dir):
                _copy_file(source, self.workspace / relative)
        ignore = self.workspace / ".gitignore"
        ignore.write_text((ignore.read_text() if ignore.exists() else "") + "\n.runtime/\n")
        self.baseline = self._snapshot()

    def abort(self) -> None:
        """Interrupt an outstanding request without racing its pipe reader/writer."""
        try:
            os.killpg(self.process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        self.process.wait(timeout=10)

    def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        if self.process.poll() is None:
            try:
                self.process.stdin.write('{"action":"close"}\n')
                self.process.stdin.flush()
                self.process.wait(timeout=10)
            except (OSError, subprocess.TimeoutExpired):
                pass
        # Also stop servers spawned by model tools in this process group.
        try:
            os.killpg(self.process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        self.process.stdin.close()
        self.process.stdout.close()
