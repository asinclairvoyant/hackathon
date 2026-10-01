/** Optional, application-neutral ordered SQLite migrations. */
function run(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, params, (error) => error ? reject(error) : resolve());
  });
}

function get(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, params, (error, row) => error ? reject(error) : resolve(row));
  });
}

async function applyMigrations(database, migrations = []) {
  const ids = new Set();
  for (const migration of migrations) {
    if (!migration || typeof migration.id !== 'string' || !migration.id.trim() || ids.has(migration.id)) {
      throw new Error('Each migration needs a unique non-empty string id');
    }
    if (!Array.isArray(migration.statements) || !migration.statements.length ||
        migration.statements.some((statement) => typeof statement !== 'string' || !statement.trim())) {
      throw new Error(`Migration ${migration.id} needs non-empty SQL statements`);
    }
    ids.add(migration.id);
  }

  await run(database, `CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  for (const migration of migrations) {
    if (await get(database, 'SELECT id FROM schema_migrations WHERE id = ?', [migration.id])) continue;
    await run(database, 'BEGIN IMMEDIATE TRANSACTION');
    try {
      for (const statement of migration.statements) await run(database, statement);
      await run(database, 'INSERT INTO schema_migrations (id) VALUES (?)', [migration.id]);
      await run(database, 'COMMIT');
    } catch (error) {
      try {
        await run(database, 'ROLLBACK');
      } catch (rollbackError) {
        error.rollbackError = rollbackError;
      }
      throw error;
    }
  }
}

module.exports = { applyMigrations };
