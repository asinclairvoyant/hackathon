// Run the generated Express app and reset its own SQLite connection between
// Playwright cases. This file belongs to the runner, not the generated app.
const http = require('http');
const fs = require('fs');
const path = require('path');

const backendDir = path.resolve(process.argv[2] || process.cwd());
const token = process.env.ARC_E2E_RESET_TOKEN;
const port = Number(process.env.PORT || 3000);

if (!token || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('ARC_E2E_RESET_TOKEN and a valid PORT are required');
}

const { createRuntimeDatabaseHarness } = require(path.join(backendDir, 'src/database/test_harness.js'));
const seedDatabase = require(path.join(backendDir, 'src/database/seed_db.js'));
const seedMap = JSON.parse(process.env.ARC_E2E_SEED_MAP || '{}');
const testRoot = path.resolve(backendDir, 'test-e2e');
const seedFixtures = new Map();

for (const [testFile, seedFile] of Object.entries(seedMap)) {
  if (seedFile === null) {
    seedFixtures.set(testFile, null);
    continue;
  }
  if (typeof seedFile !== 'string') {
    throw new Error(`Invalid seed mapping for ${testFile}`);
  }
  const resolved = path.resolve(backendDir, seedFile);
  const real = fs.realpathSync(resolved);
  if (!resolved.startsWith(testRoot + path.sep) || !real.startsWith(testRoot + path.sep)
      || !fs.lstatSync(resolved).isFile()) {
    throw new Error(`Scenario seed must be a regular file under test-e2e: ${seedFile}`);
  }
  seedFixtures.set(testFile, JSON.parse(fs.readFileSync(resolved, 'utf8')));
}

async function resetSelection(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString('utf8');
    if (body.length > 65536) throw new Error('Reset request is too large');
  }
  const request = JSON.parse(body);
  if (!request || typeof request.file !== 'string' || typeof request.title !== 'string'
      || !seedFixtures.has(request.file)) {
    throw new Error('Unknown Playwright test file or title in reset request');
  }
  const seed = seedFixtures.get(request.file);
  if (seed === null) return null;
  if (!Object.prototype.hasOwnProperty.call(seed, 'cases')) return seed;
  if (Object.prototype.hasOwnProperty.call(seed.cases, request.title)) {
    return seed.cases[request.title];
  }
  if (Object.prototype.hasOwnProperty.call(seed, 'default')) return seed.default;
  throw new Error(`No scenario seed for test title ${JSON.stringify(request.title)} in ${request.file}`);
}

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function main() {
  const harness = createRuntimeDatabaseHarness({ seedDefault: false });
  await harness.setup();
  await harness.seed((db) => db.seedDefault());

  const app = require(path.join(backendDir, 'src/app.js'));
  if (typeof app !== 'function') {
    throw new Error('Generated backend/src/app.js must export the Express app');
  }

  let resetQueue = Promise.resolve();
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, `http://127.0.0.1:${port}`).pathname;
    if (pathname === '/__arcbench_e2e__/health' || pathname === '/__arcbench_e2e__/reset') {
      if (req.headers['x-arcbench-token'] !== token) {
        respond(res, 403, { error: 'Forbidden' });
        return;
      }
      if (pathname === '/__arcbench_e2e__/health' && req.method === 'GET') {
        respond(res, 200, { arcbench_e2e: true });
        return;
      }
      if (pathname === '/__arcbench_e2e__/reset' && req.method === 'POST') {
        resetSelection(req).then(
          (fixture) => {
            resetQueue = resetQueue.catch(() => {}).then(() => harness.reset(async (db) => {
              if (fixture === null) {
                await db.seedDefault();
              } else {
                if (typeof seedDatabase.seedScenario !== 'function') {
                  throw new Error('Custom scenario seed requires seedScenario(fixture, db) in backend/src/database/seed_db.js');
                }
                await seedDatabase.seedScenario(fixture, db);
              }
            }));
            resetQueue.then(
              () => respond(res, 200, { reset: true }),
              (error) => respond(res, 500, { error: String(error.stack || error) }),
            );
          },
          (error) => respond(res, 400, { error: String(error.stack || error) }),
        );
        return;
      }
      respond(res, 405, { error: 'Method not allowed' });
      return;
    }
    app(req, res);
  });

  server.on('error', (error) => {
    console.error('E2E server failed:', error);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1');
}

main().catch((error) => {
  console.error('E2E server startup failed:', error);
  process.exitCode = 1;
});
