// Optional schema-neutral pattern for requirement-defined product initial data.
// Call after migrations and before listening; never call from the test reset hook.
const crypto = require('node:crypto');

async function applyStartupData(manifest, db, importData) {
  if (manifest?.version !== 1 || !Array.isArray(manifest.datasets)) {
    throw new TypeError('Startup manifest must have version=1 and a datasets array');
  }
  const keys = new Set();
  for (const item of manifest.datasets) {
    if (!item || typeof item.key !== 'string' || !item.key.trim() || keys.has(item.key)
        || !Array.isArray(item.requirementIds) || !item.requirementIds.length
        || item.requirementIds.some(id => typeof id !== 'string' || !id.trim())
        || !item.data || typeof item.data !== 'object' || Array.isArray(item.data)) {
      throw new TypeError('Each startup dataset needs a unique key, requirementIds and data object');
    }
    keys.add(item.key);
  }
  // The caller's db facade is the same connection/path used by the application.
  // One transaction covers both the imported records and the durable receipt.
  return db.withTransaction(async tx => {
    await tx.run('CREATE TABLE IF NOT EXISTS arc_startup_datasets (dataset_key TEXT PRIMARY KEY, content_hash TEXT NOT NULL)');
    const imported = [];
    for (const item of manifest.datasets) {
      const hash = crypto.createHash('sha256').update(JSON.stringify(item.data)).digest('hex');
      const previous = await tx.get('SELECT content_hash FROM arc_startup_datasets WHERE dataset_key = ?', [item.key]);
      if (previous) {
        if (previous.content_hash !== hash) {
          throw new Error(`Startup dataset ${item.key} changed; an explicit compatible migration is required`);
        }
        continue;
      }
      // Reuse an import adapter that itself expects withTransaction, without
      // opening a nested SQLite transaction or letting it use another DB path.
      await importData(item.data, { ...tx, withTransaction: work => work(tx) });
      await tx.run('INSERT INTO arc_startup_datasets (dataset_key, content_hash) VALUES (?, ?)', [item.key, hash]);
      imported.push(item.key);
    }
    return imported;
  });
}

module.exports = { applyStartupData };
