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

The bundled `skills/` directory is copied to `.codex/skills/` in the output project. Codex is told
where to find the skills and can use their scripts for runtime progress, traceability, and git
checkpoints. The runner initializes a baseline repository when needed. Every completed leaf must
end with one summarized checkpoint commit; if a compatible model omits that last action, the runner
creates a deterministic fallback commit using the leaf ID and name and refuses to continue with a
dirty worktree.

## Model Variables

The runner injects:

- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `MODEL`

When `OPENAI_BASE_URL` is set, the agent registers that endpoint as a custom
Responses API provider. This is important for compatible third-party endpoints
such as DeepSeek: Codex can use its provider-compatible local history
compaction instead of assuming the endpoint implements OpenAI's remote
`/responses/compact` contract exactly.

See `examples/model_calling.py` for Chat Completions and Responses examples.
