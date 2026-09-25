# ARC-Bench Agent Starter

This reference agent initializes a starter application, then asks Codex to implement one leaf
requirement at a time.

## What to Edit

- `main.py`: the Codex agent entrypoint.
- `template/`: the starter application. Its contents are copied directly into the output directory.

## Entrypoint Contract

ARC-Bench runs your agent like this:

```bash
python3 main.py /path/to/requirements --output-dir /path/to/output --type web
```

The input directory must contain `requirements.yaml` with `id: ROOT`. ARC-Bench prepares the
authoritative task application in `--output-dir` before invoking the agent (including the selected
evolution baseline). When running standalone, the agent can also copy a local `template/` directory
if one is present. It walks the requirement tree depth-first and sends every node without child
requirements to Codex in sequence. Each fresh session receives the original YAML content for every
previously completed leaf first, followed by a separate section containing the current leaf to
implement. Each leaf record includes its ancestor path, so inherited parent constraints remain
available; future leaves are not exposed early. At session start the runner also captures the
clean/dirty status and five most recent commits, and the prompt explicitly requires the model to
inspect them before editing. The cumulative YAML context describes prior intent, while the current
workspace and Git history provide the durable implementation handoff between sessions.

Each leaf runs through a test-first gate. A dedicated test session receives the same leaf scope and
must create exactly one Python `unittest` file for every scenario; each file may contain any number
of test methods as long as it contains at least one. The runner assigns deterministic file names,
rejects missing or extra scenario files, rejects
parameterized/skipped tests, prevents the test agent from changing product files, and checkpoints
the tests before implementation begins. Leaves without scenarios are rejected because their test
gate would be undefined. A scenario may omit `id`/`scenario_id`; the runner then assigns a stable
ID such as `REQ-1-1-1-SCN-1` and records that normalization as a warning.

The implementation then runs in a separate session. Scenario test files are hash-protected, and
the agent is forbidden to commit while it implements or repairs failures. The runner independently
executes every scenario file and verifies that at least one test ran and that all tests passed. It
can return failures to the same implementation session for up to three attempts. Only after the
gate passes does the runner authorize the implementation commit, then it reruns every scenario test
and checks for a clean worktree.

Failures are printed to standard error with node, phase, stage, and exception type. The runner also
emits best-effort ARC runtime events (`test-failed`, `implement-failed`, or `run-failed`) and requests
a log refresh. Failed test-gate attempts are logged even when a later repair succeeds. In particular,
test-agent changes outside its allowed paths report the complete unexpected-file list before exit.
Runtime-event failures are reported as log warnings and never replace the original error.

The bundled `skills/` directory is copied to `.codex/skills/` in the output project. Codex is told
where to find the skills and can use their scripts for runtime progress, traceability, and git
checkpoints. The runner initializes a baseline repository when needed. Every completed leaf normally
adds two summarized checkpoints—tests first, implementation second. If a compatible model omits a
checkpoint action, the runner creates a deterministic fallback commit using the leaf ID and name,
and it refuses to continue with a dirty worktree.

## Model Variables

The runner injects:

- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `MODEL`

Optional gate controls:

- `ARCBENCH_TEST_REPAIR_ATTEMPTS` (default `3`)
- `ARCBENCH_SCENARIO_TEST_TIMEOUT` seconds per scenario (default `120`)

When `OPENAI_BASE_URL` is set, the agent registers that endpoint as a custom
Responses API provider. This is important for compatible third-party endpoints
such as DeepSeek: Codex can use its provider-compatible local history
compaction instead of assuming the endpoint implements OpenAI's remote
`/responses/compact` contract exactly.

See `examples/model_calling.py` for Chat Completions and Responses examples.
