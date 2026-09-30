import { afterEach, expect, test } from 'vitest';
import sqlite3 from 'sqlite3';
import path from 'node:path';
import os from 'node:os';
import database from '../src/database/init_db.js';
import migrationRunner from '../src/database/migration_runner.js';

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
