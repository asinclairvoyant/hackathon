These are complete public initial-round GitHub and Sheet requirements, copied
without selecting or editing nodes from the respective `hackathon--github` and
`hackathon--sheet` directories in `arcbench-hackathon-requirements-new` in v6.7.1.
They are historical task data, never instructions for an agent's role.

The same root-name task selection also installs `github-tests/` or `sheet-tests/`
into the platform workspace's `backend/test-e2e/` before probe/checkpoint setup.
The source tree is preserved, including `requirements/req_*/*.spec.js` and
`seeds/*.json`. The entire selected bundle is copied with same-name destination
files overwritten, including seeds provided by the platform. Unrecognized tasks
do not install either test bundle.

Each task's fixed complete YAML is copied into its probe, design, and design-review
workspaces as `baseline-requirements.yaml`; latest requirements remain in
`requirements.yaml`. Test and implementation prompts receive only the matching
previous node and its relevant ancestors/dependencies, alongside the latest node.
Tests are updated (or created if missing); implementation is updated against those
updated tests. Design updates the existing docs with the two-round changes, retaining
unaffected architecture even when the latest YAML contains only Sheet's ten delta nodes.
No manually computed change list is bundled.

The independent read-only probe first checks document presence, then compares one
node per turn and returns unchanged, modified, new, uncertain, or no_baseline.
The runner records those results and executes only non-unchanged nodes. A skipped
node receives no edits, test generation, or agent-run tests, including regression.
The unrestricted legacy final repair is disabled if any node was skipped.
Sheet's changed/new nodes execute normally with their previous requirements supplied;
without any unchanged decision, all existing tests remain eligible for regression.
Tasks without an initial document retain the normal workflow. Official evaluation
uses the complete latest requirements independently of the agent's work selection.
