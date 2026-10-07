These are complete public initial-round requirements, copied without selecting or
editing requirement nodes from `arcbench-hackathon-requirements-new/hackathon--github/requirements.yaml`
in the v6.7.1 repository. They are data supplied to the runtime comparison agent.

This fixed complete YAML is copied into the probe workspace for GitHub. Sheet
receives no initial-round document. No manually computed change list is bundled.

The independent read-only probe first checks document presence, then compares one
node per turn and returns unchanged, modified, new, uncertain, or no_baseline.
The runner records those results and executes only non-unchanged nodes. A skipped
node receives no edits, test generation, or agent-run tests, including regression.
The unrestricted legacy final repair is disabled if any node was skipped.
Sheet/no_baseline retains the normal workflow. Official evaluation uses the
complete latest requirements independently of the agent's work selection.
