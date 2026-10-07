// Run with ARCBENCH_TEST_BACKEND pointing to a disposable installed template/backend.
// No network or model is used. The real SQLite facade verifies rollback semantics.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { applyStartupData } = require('../examples/startup_data.cjs');
const backend = process.env.ARCBENCH_TEST_BACKEND;
if (!backend) throw new Error('ARCBENCH_TEST_BACKEND is required');
const init = require(path.join(backend, 'src/database/init_db.js'));
const db = require(path.join(backend, 'src/database/db_runtime.js'));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-startup-helper-test-'));
const dataset = (key, value) => ({key, requirementIds:['REQ-TEST'], data:{value}});
const manifest = datasets => ({version:1, datasets});
let calls = 0;
const importData = async (data, scoped) => scoped.withTransaction(async tx => {
  calls++;
  await tx.run('INSERT INTO startup_probe VALUES (?, ?)', [data.value, 'initial']);
  if (data.value === 'fail') throw new Error('injected adapter failure');
});

(async () => {
  try {
    await init.setDbPath(path.join(folder, 'probe.sqlite'));
    await init.initializeDatabase();
    await db.run('CREATE TABLE startup_probe (id TEXT PRIMARY KEY, value TEXT)');
    const original = manifest([dataset('first', 'a')]);
    assert.deepEqual(await applyStartupData(original, db, importData), ['first']);
    assert.equal(calls, 1);
    await db.run('UPDATE startup_probe SET value=? WHERE id=?', ['user edit', 'a']);
    assert.deepEqual(await applyStartupData(original, db, importData), []);
    assert.equal((await db.get('SELECT value FROM startup_probe WHERE id=?',['a'])).value,'user edit');
    assert.equal(calls, 1);
    await db.run('DELETE FROM startup_probe WHERE id=?',['a']);
    await init.closeDb(); // Simulate process restart: receipt must be durable.
    await init.initializeDatabase();
    await applyStartupData(original, db, importData);
    assert.equal(await db.get('SELECT * FROM startup_probe WHERE id=?',['a']),null);
    assert.equal(calls,1);

    await assert.rejects(applyStartupData(manifest([dataset('first','changed')]),db,importData),/explicit compatible migration/);
    assert.equal(calls,1);
    await assert.rejects(applyStartupData(manifest([dataset('second','b'),dataset('third','fail')]),db,importData),/injected adapter failure/);
    assert.deepEqual(await db.all('SELECT * FROM startup_probe'),[]);
    assert.deepEqual((await db.all('SELECT dataset_key FROM arc_startup_datasets')).map(r=>r.dataset_key),['first']);
    assert.deepEqual(await applyStartupData(manifest([dataset('second','b')]),db,importData),['second']);
    assert.equal((await db.get('SELECT value FROM startup_probe WHERE id=?',['b'])).value,'initial');

    const before = calls;
    await assert.rejects(applyStartupData(manifest([dataset('duplicate','x'),dataset('duplicate','y')]),db,importData),/unique key/);
    await assert.rejects(applyStartupData(manifest([{key:'invalid',data:{value:'z'}}]),db,importData),/requirementIds/);
    assert.equal(calls,before);
    console.log('PASS: first import, repeat, edit preservation, deletion/restart, changed-content rejection, rollback/retry, manifest validation');
  } finally {
    await init.closeDb();
    fs.rmSync(folder,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
