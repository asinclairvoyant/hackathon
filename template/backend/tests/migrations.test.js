import sqlite3 from 'sqlite3';
import { describe, it, expect } from 'vitest';
import migrationsModule from '../src/database/migrations';

const { applyMigrations } = migrationsModule;

function inMemoryDatabase() {
  return new sqlite3.Database(':memory:');
}

function query(database, sql) {
  return new Promise((resolve, reject) => {
    database.all(sql, (error, rows) => error ? reject(error) : resolve(rows));
  });
}

function close(database) {
  return new Promise((resolve, reject) => {
    database.close((error) => error ? reject(error) : resolve());
  });
}

describe('optional SQLite migrations', () => {
  it('applies each migration once', async () => {
    const database = inMemoryDatabase();
    try {
      const migrations = [{ id: 'create-items', statements: ['CREATE TABLE items (name TEXT)'] }];
      await applyMigrations(database, migrations);
      await applyMigrations(database, migrations);
      expect(await query(database, 'SELECT id FROM schema_migrations')).toEqual([{ id: 'create-items' }]);
    } finally {
      await close(database);
    }
  });

  it('rolls back a partially failed migration', async () => {
    const database = inMemoryDatabase();
    try {
      await expect(applyMigrations(database, [{
        id: 'broken',
        statements: ['CREATE TABLE temporary_item (id INTEGER)', 'INVALID SQL'],
      }])).rejects.toThrow();
      expect(await query(database, "SELECT name FROM sqlite_master WHERE name = 'temporary_item'")).toEqual([]);
      expect(await query(database, 'SELECT id FROM schema_migrations')).toEqual([]);
    } finally {
      await close(database);
    }
  });
});
