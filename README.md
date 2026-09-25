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
requirements to Codex in sequence. Each request contains one leaf plus its ancestor path, so parent
constraints remain available without sending sibling subtrees. Codex modifies the same output
directory for every leaf.

The bundled `skills/` directory is copied to `.codex/skills/` in the output project. Codex is told
where to find the skills and can use their scripts for runtime progress, traceability, and git
checkpoints when those actions are useful.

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
