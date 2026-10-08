# ARC-Bench Agent Starter

This reference agent initializes a starter application, then asks Codex to implement one leaf
requirement at a time.

## What to Edit

- `main.py`: the Codex agent entrypoint.
- `template/`: the starter application. Its contents are copied directly into the output directory.

The template scaffold and public component libraries are optional building blocks. Agents should
reuse suitable parts when helpful, but are not required to use every supplied module or component.

## Entrypoint Contract

ARC-Bench runs your agent like this:

```bash
python3 main.py /path/to/requirements --output-dir /path/to/output --type web
```

The input directory must contain `requirements.yaml` with `id: ROOT`. ARC-Bench prepares the
authoritative task application in `--output-dir` before invoking the agent (including the selected
evolution baseline). When running standalone, the agent can also copy a local `template/` directory
if one is present. It discovers leaf nodes depth-first, then applies a stable topological order so
every leaf dependency runs first while source order breaks ties. Test and implementation prompts
contain only the current leaf's complete YAML, ancestor metadata, and recursively collected
prerequisite nodes. Ancestor and prerequisite records omit `scenarios` and `children`. Unrelated
completed leaves are not included. At session start the runner provides a Git handoff and requires
the model to inspect its local Git status/log. Test-agent handoffs stop at their allowed snapshot.

Test and implementation prompts compare the same-ID initial-round leaf with the latest leaf.
When ancestor/dependency context differs, they show old context, old leaf, new context, and new
leaf in that order. Identical context, or missing latest context inherited from the initial round,
appears once as common context before both leaves. New leaves receive only their context and
latest YAML; missing numbered ancestor folders and referenced dependency contracts are recovered
by exact ID from the initial-round YAML. Explicit empty dependency declarations remain empty.

Before design or tests, one read-only probe turn compares all current leaves with the initial-round
YAML, including their ancestor/dependency constraints and scenarios. It returns one combined JSON
result with a status for every leaf (without reasons) and `skipped_node_ids` containing exactly the unchanged
leaves. The runner validates complete coverage and consistency, saves the plan, and continues with
the remaining leaves in dependency order. A malformed result gets one correction turn for the
complete result. With no initial-round document, the skip list is empty. Resume reuses a validated
plan whose input hashes still match, including existing version-2 plans from earlier runs.
The runner supplies document availability and fills `baseline_present` in the saved decisions;
the probe does not report that field.

Before the first remaining leaf, ONE persistent design session designs the probe-selected nodes
in dependency order, one node per turn, skipping unchanged nodes. The design agent receives byte-for-byte copies of the current
`requirements.yaml` and available initial-round YAML in its private workspace and reads them with
bounded file queries; the YAML is not embedded in its initial prompt. It still reads existing
design documents, `ARCHITECTURE.md`, and relevant application code. For a modified node, it compares
that node's old and new requirements and proposes the smallest, simplest compatible change within
the existing architecture. For a new node, it directly explains how to implement it using existing
capabilities. It writes `docs/node-designs/<normalized-node-id>.md` and may directly update the
existing `docs/architecture.md` if requirement changes make that overall design outdated. Such
updates preserve compatible architecture and explain the requirement change that necessitates
them; a still-valid overall design stays unchanged. No new numbered `docs/architecture-*.md`
document is generated, and node documents are never copied over the overall design.
Only after ALL node design turns finish, a separate reviewer performs ONE unified review of all
target node plans, their cross-node contracts, and the existing overall architecture. It may correct
the target node documents and necessary changes to `docs/architecture.md`.
Each node document has a 3,000-character prompt limit and a 4,000-character validation limit;
these limits do not truncate the existing overall design. Shorter complete node plans are preferred.
The runner requires an explicit review verdict covering all target documents and the overall design,
then validates and checkpoints all design changes together before starting leaf agents.
A resumed run reuses valid node documents, creates missing ones in one persistent session, and
then reviews all target documents together. Node designs are
read-only to later agents and remain visible in test snapshots, including older revisions that
predate their commits. Requirement YAML takes precedence over design choices; test agents may use
designs to understand structure, never as an acceptance oracle.

After the selected leaves finish, final review performs one combined audit of the probe-selected
nodes and their scenarios, rather than one audit per top-level requirement. Unchanged probe nodes
remain context and do not cause the entire final review to be skipped. The reviewer retains global
product-code and scenario-test editing access for shared implementations; its prompts limit audit
and repairs to the listed target behaviors and require preserving unrelated contracts. It reads
the full current YAML selectively. A complete audit with no issues ends without repairs; otherwise
repairs run in the same session, must pass the probe-filtered scenario gate, and are committed only
after the passing gate. `--final-review-only` uses the same target selection. Without a probe plan,
the supplied current leaves are reviewed together.

Every agent runs in a private workspace under an inherited Linux Landlock filesystem allowlist.
Test agents can inspect a sanitized, read-only application snapshot at `.runtime/template`,
including source, prior acceptance tests, fixtures and testing configuration. Each leaf gets a
snapshot from the Git checkpoint immediately before the preceding leaf's tests were committed.
For leaf N, this includes implementation and tests only through leaf N-2; the first two leaves see
the baseline. Product code and prior tests from that snapshot are copied into the test workspace.
The JSON seed library is an explicit exception: already committed fixtures are projected from
the authoritative workspace so a prefetched test can reuse the immediately preceding leaf's seed.
If review changes that library during prefetch, the runner regenerates the upcoming tests.
Original requirements, environment/secret files, runtime events
and original Git objects are excluded. Implementation agents read the latest application and tests.
Both roles are denied access to the authoritative project and original requirements files through
absolute paths, symlinks, and original Git objects. Their Git histories preserve recent commit
messages using sanitized trees; local hashes differ from the authoritative runner handoff.
The runner imports permitted changes and records the real project commits. Linux with Landlock
ABI >= 3 is required; unavailable isolation is a fatal setup error, never an unrestricted fallback.

Test generation uses a one-leaf pipeline in this same stable topological order: while leaf N is
being implemented (including repair/review and test gates), the test agent prepares leaf N+1 in
its own restricted workspace, including across top-level requirement boundaries. The first leaf's
tests run before its implementation. Future test
files, traceability changes and local test commits remain private until leaf N passes all required
gates and its authoritative implementation checkpoint is complete. Only then does the runner await
and promote leaf N+1's validated tests, checkpoint them, and start its implementation from the
latest application state. The prefetched test agent's Git handoff is limited to its frozen Git
revision; it is told that the preceding leaf may still be unfinished. There is at most one
upcoming test job, not speculative implementation or reordering of dependent leaves. A current
implementation's retryable test failures leave prefetched tests staged throughout its counted
opportunities and any test reviews. Only a terminal run failure cancels unfinished
prefetch work; a prefetch failure logs its own leaf/phase and prevents
that leaf's implementation. Pipeline preparation/readiness/wait/promotion/cancellation are logged
as `[codex][pipeline]` events. Authoritative tests and Git checkpoints remain strictly ordered.
Within `node_modules`, each frozen snapshot includes only the required Playwright packages. Test workspaces
link to this read-only tooling rather than live application dependencies, so concurrent `npm ci`
cannot break discovery. Their local Playwright configuration is copied from the initial template,
including its original `use.baseURL` contract. Prompts require relative navigation such as
`page.goto('/')`, prohibit invented localhost URLs/ports, and prohibit editing test infrastructure.

Each leaf runs through a test-first gate. A dedicated test session receives the same leaf scope and
must create exactly one JavaScript Playwright `.spec.js` file for every scenario; each file may
contain any number of direct `test(...)` cases as long as it contains at least one. The runner
assigns deterministic file names, rejects missing or extra scenario files, rejects focused,
generated, or skipped tests, prevents the test agent from changing product files, and checkpoints
the tests before implementation begins. Leaves without scenarios are rejected because their test
gate would be undefined. When a requirement tree omits scenario IDs, the runner silently assigns
stable IDs such as `REQ-1-1-1-SCN-1`.
Test agents default to a bounded read of the design and E2E runtime/seed contracts, with targeted
extra reads only for a concrete setup question. Their prompts supply exact traceability and
checkpoint commands. They still run Playwright `--list`, then make one scope check and commit;
after a successful commit they return immediately without repeated file or Git inspection.
Every scenario test declares `// ARC_BENCH_SEED: <name>.json` in its `.spec.js` and receives
its complete starting state from `backend/test-e2e/seeds/<name>.json`. Test agents inspect the
existing seed library and reuse an exact match; otherwise they create a new descriptive JSON
file, never changing an old one. `{}` explicitly means an empty state. The JSON contains
requirement-derived data, without SQL, implementation IDs, or a runner-imposed product schema.
One file may map exact Playwright case titles to different fixtures. The implementation agent
provides only the generic schema-specific `seedScenario(fixture, db)` import adapter in
`backend/src/database/seed_db.js`, not any scenario records. The runner selects the declared
JSON in current-leaf, local-regression, and global-regression gates.
If the test agent's first turn fails scope, structure, or Playwright discovery validation, the
runner sends a concise error back to the same session for exactly one repair turn. Plain errors
are passed directly; errors containing stacks include only the two most recent stacks. The
workspace stays private until the repaired tests pass every validation. A second failure ends
the test phase and is logged.

The implementation runs in a separate persistent session. All scenario tests and JSON seed files and Playwright/DB
test infrastructure are hash-protected. The runner calls the Playwright CLI directly, builds the
frontend fresh, then runs each gate in one Playwright process with one worker. Temporary copies of
the scenario files add a `beforeEach` hook that resets the database inside the running app
process and imports that file's declared JSON seed, by exact case
title when needed. The original scenario files are unchanged and the copies are removed after the gate. The
runner parses JSON reports to reject missing, failed, flaky, or skipped cases. Dependencies and
browser installation are managed by the trusted runner.

Each gate allocates a private temporary SQLite file before build and discovery.
Both `ARC_DB_FILE` and `DATABASE_FILE` are set to that absolute path for all gate
subprocesses; inherited deployment database paths are never passed to the reset
harness. The server is stopped before its temporary database is removed, including
on failure. The caller's environment and delivered database are left unchanged.

These gates exercise `src/app.js` through the runner's fixture/reset server. They
do not establish that `npm start` / `src/index.js` prepares the required initial
state, or that an external evaluator uses the same database and page entry.
Deployment startup and requirement-defined initial data need separate verification.
Do not treat a passing gate, or its final test fixture, as a deployable initial state.

Design, implementation and final-review instructions now distinguish test-only
fixtures from requirement-defined product initial data. When the requirement says
the system pre-provisions records, the application must provide them through its
ordinary startup unless a supplied public contract explicitly assigns that work
elsewhere. Product JSON lives outside `backend/test-e2e/`; do not merge the fixture
library or preload expected operation results. Initialization must preserve inherited
records and use persistent, transactional dataset keys so restarts cannot undo user
edits, renames or deletions. Final review must separately verify real startup on
fresh and inherited database copies and preservation after edit/save/restart;
unexecuted checks are UNVERIFIED, even when the seeded gates pass.
`examples/startup_data.cjs` demonstrates schema-neutral transactional import receipts
with the existing SQLite facade. It is an optional implementation pattern, not an
automatic import of any task data; applications still need a requirement-derived
manifest and an explicit call from their normal startup entrypoint.

Each implementation attempt must pass:

- Current leaf tests, on every attempt.
- Local regression tests selected from completed leaves by intersections between the current
  Git product diff and each leaf's recorded modified files, plus the transitive prerequisite and
  consumer graph. Missing impact metadata conservatively selects the earlier leaf.
- Global regression of all completed leaves plus the current leaf on every tenth leaf and on
  the final leaf. On other leaves this gate is explicitly logged as not scheduled. Within one
  attempt, test files already run by the current-leaf or local gate are counted as covered and
  excluded from later gates, so each test file executes at most once.

Implementation developer, initial-task and repair prompts explicitly forbid changes to
`backend/playwright.config.js`, `backend/src/database/prepare_e2e.js`,
`backend/src/database/test_harness.js`, and every `backend/test-e2e/**/*.spec.js` and
`backend/test-e2e/seeds/*.json` file.

On any implementation turn, the implementation agent can call the native Codex dynamic tool
`request_test_review(reason, evidence)` to report a concrete contradiction between a test and its
scenario or runtime contract. The reason must name each disputed test as
`node=<requirement ID> scenario=<scenario ID>`, including current-leaf tests. The worker interrupts the implementation turn and returns the request
to the runner; requesting review cannot authorize test edits or a commit. Each leaf has up to four
counted implementation turns: a runner gate or an explicit review request consumes one. If the
very first turn requests review before any runner gate, that request is free once and four counted
turns remain. After two consecutive failed implementation gates with no intervening review request,
the runner also triggers one automatic review
without using a counted turn. Explicit review requests can recur on later turns; neither kind of
review resets the budget. An independent review session may correct the current
leaf's tests and tests for previously completed leaves. Its initial prompt contains only the
latest failed gate attempt and any implementation-agent review reason; if review is requested
before a gate fails, there is no runner error report. Every failed Playwright case in that attempt
is identified by its original test file and up to two available, untruncated error stacks,
including failures from local or global regression. The prompt contains no earlier-leaf YAML or
test mapping.
Implementation repair prompts use the same complete, per-case details from only the latest failed
gate attempt, both before and after review. A review requested before any gate failure leaves the
post-review repair prompt without a runner error report.
It selects relevant tests and projected YAML files under `review-requirements/` using ordinary
Codex file tools. The workspace contains complete current and completed leaf requirements,
their tests and declared JSON seeds, and product code, but no future-leaf requirements or tests. Test infrastructure
remains protected. The reviewer logs changed
test paths. Scope, structure and discovery are revalidated, and any changed earlier leaf is
forced into subsequent implementation gates, then the original implement session continues
while counted turns remain, even if review changes nothing. A review request on the final counted
turn exits immediately without running the reviewer. Accepted handoffs never
trigger connection recovery that resumes implementation before review. Reviewer findings are
included in the next implementation prompt. Only after all required
gates pass is the implementation commit authorized; content changes during authorization are
rejected. There is no post-commit test run.

Failures are printed to standard error with node, phase, stage, and exception type. The runner also
emits best-effort ARC runtime events (`test-failed`, `implement-failed`, or `run-failed`) and requests
a log refresh. Failed test-gate attempts are logged even when a later repair succeeds. In particular,
test-agent changes outside its allowed paths report the complete unexpected-file list to its one
repair turn, or before exit if that repair also fails.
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

- `ARCBENCH_SCENARIO_TEST_TIMEOUT` seconds for build, discovery, and app startup (default `120`);
  the batched test process allows at least `60 + 45 × case count` seconds
- `ARCBENCH_MODEL_TRANSPORT_RETRIES` additional same-thread recovery turns after transient
  provider connection failures (default `2`, range `0`–`10`; `0` disables recovery)

When a provider turn fails with a connection reset, stream interruption or a supported
temporary HTTP failure, the worker waits with exponential backoff and jitter, then continues
the existing thread and private workspace. It instructs the model to inspect completed work
and preserve the original role, test protection and commit restrictions, instead of replaying
the original task. Authentication, quota, context-length and invalid-parameter failures are
not retried. Persistent failures still stop the run after the recovery limit. These transport
recoveries are separate from the implementation repair/test-review policy.

The trusted runner synchronizes lockfiles whose root dependency records differ from
`package.json`, then installs the matching dependency tree. Existing `node_modules` without
an install stamp must pass `npm ls`; an interrupted installation cannot be accepted merely
because its directory exists. The bundled frontend lockfile includes all declared test tools.

The repair policy permits up to three pre-review attempts, one requested/automatic review, and
exactly one post-review final attempt. Protected-file violations remain fatal; requesting review
does not bypass scope checks, test protection, or current/local/global commit gates.
Agent SDK duration and token usage are emitted as `[codex][agent-metrics]` logs.

When `OPENAI_BASE_URL` is set, the agent registers that endpoint as a custom
Responses API provider. This is important for compatible third-party endpoints
such as DeepSeek: Codex can use its provider-compatible local history
compaction instead of assuming the endpoint implements OpenAI's remote
`/responses/compact` contract exactly.

See `examples/model_calling.py` for Chat Completions and Responses examples.

## Version Benchmark

`scripts/benchmark_versions.py` compares the committed v3.3 (`261bedf`) and v3.6.1
(`ff72996`) runners in the same Docker image. Each version runs once, sequentially,
from its original starter template with a shared validated dependency baseline.
Before any model calls, a preflight synchronizes the starter lockfiles, verifies
clean dependency installation for both projects, and builds the frontend. Both
versions receive the same corrected lockfiles; their hashes and preflight logs
are recorded under the run's `baseline/` directory. The requirement tree is preserved; only the
dependency-ordered leaf prefix is executed, with its leaf count adjusted so the
final regression gate runs on leaf 10. Benchmark copies add metrics logging without
changing task prompts, model settings, implementation repair policies, isolation, or test gates.
Both test copies also receive the same bounded transport recovery used by the current runner,
with its source hash and retry limit recorded. This compares the version-specific orchestration
after fixing the shared dependency and connection-recovery issues.
The preflight uses explicit npm command-line registry options because the runner image's
uppercase `NPM_CONFIG_REGISTRY` can override a lowercase environment override. Its default
is the official npm registry; `ARCBENCH_BENCHMARK_NPM_REGISTRY` selects another registry.

```bash
python3 scripts/benchmark_versions.py prepare \
  --output benchmarks/runs/task-10 \
  --requirements /path/to/requirements \
  --env-file /path/to/model.env \
  --local-submit /path/to/hackathon-local-simulation/local_submit.py \
  --leaves 10
python3 scripts/benchmark_versions.py run --output benchmarks/runs/task-10
python3 scripts/benchmark_versions.py report --output benchmarks/runs/task-10
```

The image must already contain the Python SDK, ARC runtime, Node, npm, and browser
tooling. Its immutable image ID, installed SDK version, model name, commit hashes,
and requirement hash are recorded. Raw logs and generated projects stay under the
ignored `benchmarks/runs/` directory. `comparison.md` and `comparison.json` report
completed leaves, end-to-end time, per-role model time, and token usage. SDK totals
are counted once per persistent thread; subsequent turns contribute only their
increments. Concurrent model durations in v3.6 are reported separately from wall
time. Meter usage is an auxiliary account-wide delta and may include other calls
using the same key. Failed runs retain their completed-leaf count and failure reason.
