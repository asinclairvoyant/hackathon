"""Regression for gates resetting the application's delivered SQLite database."""
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch

import main


class GateDatabaseIsolationTests(unittest.TestCase):
    def test_all_gate_stages_use_disposable_database_on_success_and_failure(self):
        paths_used = set()
        for inherited in ('default', 'arc', 'database', 'both'):
            for outcome in ('passed', 'build-failed', 'discovery-failed',
                            'startup-failed', 'case-failed', 'exception'):
                with self.subTest(inherited=inherited, outcome=outcome), \
                     tempfile.TemporaryDirectory() as temporary:
                    root = Path(temporary)
                    (root / 'frontend').mkdir()
                    backend = root / 'backend'
                    source = backend / 'test-e2e/requirements/req/scenario.spec.js'
                    source.parent.mkdir(parents=True)
                    source.write_text('// ARC_BENCH_SEED: empty.json\n', encoding='utf-8')
                    seeds = backend / 'test-e2e/seeds'
                    seeds.mkdir()
                    (seeds / 'empty.json').write_text('{}', encoding='utf-8')
                    spec = main.ScenarioTestSpec('REQ-SCN-1', 'case', source.relative_to(root).as_posix())
                    protected = [backend / 'database.db', root / 'arc.sqlite', root / 'database.sqlite']
                    for i, db in enumerate(protected):
                        with closing(sqlite3.connect(db)) as conn:
                            conn.execute('create table sentinel(value text)')
                            conn.execute('insert into sentinel values (?)', (f'keep-{i}',))
                            conn.commit()
                    hashes = [hashlib.sha256(p.read_bytes()).hexdigest() for p in protected]
                    parent_env = {k: v for k, v in os.environ.items()
                                  if k not in ('ARC_DB_FILE', 'DATABASE_FILE')}
                    if inherited in ('arc', 'both'):
                        parent_env['ARC_DB_FILE'] = str(protected[1])
                    if inherited in ('database', 'both'):
                        parent_env['DATABASE_FILE'] = str(protected[2])
                    observed = []

                    def touch_database(env, stage):
                        db = Path(env['ARC_DB_FILE'])
                        self.assertEqual(env['DATABASE_FILE'], str(db))
                        self.assertTrue(db.is_absolute())
                        self.assertNotIn(db, protected)
                        self.assertNotIn(root, db.parents)
                        if observed:
                            self.assertEqual(db, observed[0][1])
                        with closing(sqlite3.connect(db)) as conn:
                            conn.execute('create table if not exists touched(stage text)')
                            conn.execute('insert into touched values (?)', (stage,))
                            conn.commit()
                        observed.append((stage, db))

                    def captured(command, **kwargs):
                        stage = 'build' if kwargs['cwd'] == root / 'frontend' else 'discovery'
                        touch_database(kwargs['env'], stage)
                        if outcome == 'exception':
                            raise RuntimeError('unexpected gate exception')
                        if outcome == f'{stage}-failed':
                            return subprocess.CompletedProcess(command, 1, '', 'failed'), None
                        listing = {'suites': [{'file': spec.test_file, 'specs': [
                            {'file': spec.test_file, 'line': 2, 'title': 'case'}]}]}
                        return subprocess.CompletedProcess(command, 0, json.dumps(listing), ''), None

                    class Server:
                        stopped = False
                        def poll(self): return 0 if self.stopped else None
                        def terminate(self): self.stopped = True
                        def wait(self, timeout=None): return 0
                    server = Server()

                    def start_server(*args, **kwargs):
                        touch_database(kwargs['env'], 'server')
                        if outcome == 'startup-failed':
                            raise OSError('cannot start server')
                        return server

                    def run_cases(command, **kwargs):
                        touch_database(kwargs['env'], 'cases')
                        status = 'failed' if outcome == 'case-failed' else 'passed'
                        report = {'suites': [{'file': command[-1], 'specs': [{'title': 'case',
                            'tests': [{'expectedStatus': 'passed', 'results': [{'status': status}]}]}]}],
                            'stats': {'unexpected': int(status == 'failed')}}
                        return subprocess.CompletedProcess(command, int(status == 'failed'), json.dumps(report), ''), None

                    class Response(io.BytesIO):
                        status = 200

                    with patch.dict(os.environ, parent_env, clear=True), \
                         patch.object(main, '_run_captured', side_effect=captured), \
                         patch.object(main, '_run_playwright_with_case_progress', side_effect=run_cases), \
                         patch.object(main.subprocess, 'Popen', side_effect=start_server), \
                         patch.object(main.urllib.request, 'urlopen', side_effect=lambda *a, **k: Response(b'{"arcbench_e2e":true}')):
                        if outcome == 'exception':
                            with self.assertRaisesRegex(RuntimeError, 'unexpected gate exception'):
                                main._run_scenario_tests(root, [spec])
                        else:
                            passed, report = main._run_scenario_tests(root, [spec])
                            self.assertEqual(passed, outcome == 'passed', report)
                        self.assertEqual(dict(os.environ), parent_env)
                    self.assertTrue(observed)
                    db = observed[0][1]
                    self.assertNotIn(db, paths_used)
                    paths_used.add(db)
                    self.assertFalse(db.parent.exists(), f'temporary DB leaked after {outcome}')
                    self.assertEqual(hashes, [hashlib.sha256(p.read_bytes()).hexdigest() for p in protected])
                    self.assertFalse(list(source.parent.glob('arcbench_batch_*')))
                    if outcome in ('passed', 'case-failed'):
                        self.assertTrue(server.stopped)
                        self.assertEqual([s for s, _ in observed], ['build', 'discovery', 'server', 'cases'])


if __name__ == '__main__':
    unittest.main()
