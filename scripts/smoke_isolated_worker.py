"""Exercise the real isolated SDK worker with a minimal model turn."""
import os
from pathlib import Path
import subprocess
import tempfile

from agent_isolation import IsolatedAgent, prepare_agent_workspace

with tempfile.TemporaryDirectory(prefix='arcbench-smoke-') as directory:
    original = Path(directory) / 'project'
    original.mkdir()
    requirements = Path(directory) / 'requirements'
    requirements.mkdir()
    (requirements / 'requirements.yaml').write_text('id: ROOT\n')
    for args in (['init', '-q'], ['config', 'user.name', 'Smoke Test'],
                 ['config', 'user.email', 'smoke@localhost'],
                 ['commit', '--allow-empty', '-qm', 'smoke baseline']):
        subprocess.run(['git', *args], cwd=original, check=True)
    workspace = prepare_agent_workspace(original, requirements, 'implement', set())
    agent = IsolatedAgent(workspace, original, requirements, 'implement', set(),
        os.environ['MODEL'], 'For this connection smoke test, reply OK without using tools or changing files.')
    try:
        result = agent.run('Reply OK. Do not use tools or modify files.')
        if result.error:
            raise RuntimeError(result.error)
        print('Isolated worker model turn passed:', result.final_response, flush=True)
    finally:
        agent.close()
