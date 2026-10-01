// Template-only tests: verify reusable database and authorization mechanisms.
// These tests do not implement or validate requirements of any specific task.
import { afterEach, expect, test } from 'vitest';
import sqlite3 from 'sqlite3';
import path from 'node:path';
import os from 'node:os';
import database from '../src/database/init_db.js';
import migrationRunner from '../src/database/migration_runner.js';
import authorization from '../src/platform/authorization.js';
import request from 'supertest';
import app from '../src/app.js';

const dbPath = path.join(os.tmpdir(), `web-template-${process.pid}.sqlite`);

afterEach(async () => {
  await database.closeDb();
  await database.removeDatabaseFile(dbPath);
});

test('repeated initialization returns the active database connection', async () => {
  const first = await database.initializeDatabase({ dbPath, reset: true });
  const second = await database.initializeDatabase();
  expect(second).toBe(first);
});

test('a failed migration rolls back and may be retried', async () => {
  const connection = new sqlite3.Database(':memory:');
  const migration = {
    id: 'generic-example',
    up: async ({ run }) => {
      await run('CREATE TABLE sample_records (id INTEGER PRIMARY KEY)');
      throw new Error('deliberate failure');
    },
  };

  try {
    await expect(migrationRunner.applyMigrations(connection, [migration])).rejects.toThrow('deliberate failure');
    const table = await new Promise((resolve, reject) => {
      connection.get("SELECT name FROM sqlite_master WHERE name = 'sample_records'", (error, row) => {
        if (error) reject(error);
        else resolve(row);
      });
    });
    expect(table).toBeUndefined();
    await migrationRunner.applyMigrations(connection, [{ ...migration, up: async ({ run }) => {
      await run('CREATE TABLE sample_records (id INTEGER PRIMARY KEY)');
    } }]);
  } finally {
    await new Promise((resolve, reject) => {
      connection.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('declarative SQL migrations share the same transactional history', async () => {
  const connection = new sqlite3.Database(':memory:');
  try {
    const create = { id: 'create-items', statements: ['CREATE TABLE items (name TEXT)'] };
    await migrationRunner.applyMigrations(connection, [create]);
    await migrationRunner.applyMigrations(connection, [create]);
    const applied = await new Promise((resolve, reject) => {
      connection.all('SELECT id FROM schema_migrations', (error, rows) => error ? reject(error) : resolve(rows));
    });
    expect(applied).toEqual([{ id: 'create-items' }]);
    await expect(migrationRunner.applyMigrations(connection, [{
      id: 'invalid-items', statements: ['CREATE TABLE temporary_items (id INTEGER)', 'INVALID SQL'],
    }])).rejects.toThrow();
    const table = await new Promise((resolve, reject) => {
      connection.get("SELECT name FROM sqlite_master WHERE name = 'temporary_items'", (error, row) => {
        if (error) reject(error);
        else resolve(row);
      });
    });
    expect(table).toBeUndefined();
  } finally {
    await new Promise((resolve, reject) => connection.close((error) => error ? reject(error) : resolve()));
  }
});

test('importing the Express app does not start or seed the database', async () => {
  expect(app.ready).toBeUndefined();
  const health = await request(app).get('/api/health');
  expect(health.status).toBe(200);
  expect(health.body).toEqual({ code: 200, message: 'Backend Ready' });
  const missing = await request(app).get('/api/not-found');
  expect(missing.status).toBe(404);
  expect(missing.body).toEqual({ code: 404, message: 'Not found' });
});

test('the same decision function computes action results and guards writes', async () => {
  const decide = async ({ actor, action, resource }) =>
    actor === 'member' && resource === 'sample' && action === 'inspect';
  const context = { actor: 'member', resource: 'sample' };
  const result = await authorization.allowedActions(decide, {
    ...context, actions: ['inspect', 'change'],
  });
  expect({ ...result }).toEqual({ inspect: true, change: false });
  await expect(authorization.assertAllowed(decide, { ...context, action: 'change' }))
    .rejects.toMatchObject({ status: 403 });
});
