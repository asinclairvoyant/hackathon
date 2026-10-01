function run(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, params, function onRun(error) {
      if (error) return reject(error);
      return resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, params, (error, row) => error ? reject(error) : resolve(row || null));
  });
}

function all(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows || []));
  });
}

function exec(database, sql) {
  return new Promise((resolve, reject) => {
    database.exec(sql, (error) => error ? reject(error) : resolve());
  });
}

async function applyMigrations(database, migrations = []) {
  const seen = new Set();
  const steps = migrations.map((migration) => {
    if (!migration || typeof migration.id !== 'string' || !migration.id.trim() ||
        seen.has(migration.id)) {
      throw new TypeError('Each schema migration needs a unique non-empty id');
    }
    const hasUp = Object.hasOwn(migration, 'up');
    const hasStatements = Object.hasOwn(migration, 'statements');
    if (hasUp === hasStatements) {
      throw new TypeError(`Migration ${migration.id} needs exactly one of up or statements`);
    }
    let up = migration.up;
    if (hasStatements) {
      if (!Array.isArray(migration.statements) || !migration.statements.length ||
          migration.statements.some((statement) => typeof statement !== 'string' || !statement.trim())) {
        throw new TypeError(`Migration ${migration.id} needs non-empty SQL statements`);
      }
      up = async ({ run }) => {
        for (const statement of migration.statements) await run(statement);
      };
    }
    if (typeof up !== 'function') {
      throw new TypeError(`Migration ${migration.id} needs an up function`);
    }
    seen.add(migration.id);
    return { id: migration.id, up };
  });

  await exec(database, `CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`);

  for (const migration of steps) {
    if (await get(database, 'SELECT id FROM schema_migrations WHERE id = ?', [migration.id])) {
      continue;
    }

    await exec(database, 'BEGIN IMMEDIATE TRANSACTION;');
    try {
      const connection = {
        run: (sql, params) => run(database, sql, params),
        get: (sql, params) => get(database, sql, params),
        all: (sql, params) => all(database, sql, params),
        exec: (sql) => exec(database, sql),
      };
      await migration.up(connection);
      await run(database, 'INSERT INTO schema_migrations (id) VALUES (?)', [migration.id]);
      await exec(database, 'COMMIT;');
    } catch (error) {
      await exec(database, 'ROLLBACK;').catch(() => {});
      throw error;
    }
  }
}

module.exports = { applyMigrations };
