const { closeDb } = require('./init_db');

async function seedDatabase() {
  // Kept for generic tooling compatibility. Scenario records must not live here.
}

// E2E starting records live only in test-e2e/seeds/*.json. Implement agents may
// extend this adapter for the chosen schema, but must not put fixture data here.
async function seedScenario(fixture, db) {
  if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture)) {
    throw new TypeError('Scenario seed fixture must be a JSON object');
  }
  if (Object.keys(fixture).length > 0) {
    throw new Error('Implement the generic JSON seed adapter for this schema');
  }
  void db;
}

if (require.main === module) {
  seedDatabase()
    .then(() => closeDb())
    .catch((error) => {
      console.error('Database seed failed:', error);
      process.exitCode = 1;
    });
}

module.exports = seedDatabase;
module.exports.seedDatabase = seedDatabase;
module.exports.seed = seedDatabase;
module.exports.seedScenario = seedScenario;
