"""Validate a common starter dependency baseline before timed model runs."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

source = Path('/baseline')
work = Path('/tmp/arcbench-benchmark-preflight')
shutil.copytree(source, work)
results = {}
registry = os.environ.get('ARCBENCH_BENCHMARK_NPM_REGISTRY', 'https://registry.npmjs.org/')
for directory in ('backend', 'frontend'):
    root = work / directory
    for command in (
        ['npm', 'install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund',
         '--registry=' + registry, '--replace-registry-host=never'],
        ['npm', 'ci', '--no-audit', '--no-fund', '--registry=' + registry, '--replace-registry-host=never'],
    ):
        print(f'[preflight] {directory}: {" ".join(command)}', flush=True)
        subprocess.run(command, cwd=root, check=True)
    if directory == 'frontend':
        subprocess.run(['npm', 'run', 'build'], cwd=root, check=True)
    else:
        subprocess.run(['node', '-e', "require('sqlite3'); require('@playwright/test'); console.log('Backend native module and Playwright loaded')"], cwd=root, check=True)
    lock = root / 'package-lock.json'
    shutil.copy2(lock, source / directory / lock.name)
    results[directory] = {'package_lock_sha256': hashlib.sha256(lock.read_bytes()).hexdigest()}
(source / 'preflight.json').write_text(json.dumps({'status': 'passed',
    'finished_at': datetime.now(timezone.utc).isoformat(), 'registry': registry,
    'projects': results}, indent=2) + '\n')
