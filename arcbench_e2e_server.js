// Run the generated Express app and reset its own SQLite connection between
// Playwright cases. This file belongs to the runner, not the generated app.
const http = require('http');
const path = require('path');

const backendDir = path.resolve(process.argv[2] || process.cwd());
const token = process.env.ARC_E2E_RESET_TOKEN;
const port = Number(process.env.PORT || 3000);

if (!token || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('ARC_E2E_RESET_TOKEN and a valid PORT are required');
}

const { createRuntimeDatabaseHarness } = require(path.join(backendDir, 'src/database/test_harness.js'));

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function main() {
  const harness = createRuntimeDatabaseHarness({ seedDefault: true });
  await harness.setup();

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
        resetQueue = resetQueue.catch(() => {}).then(() => harness.reset());
        resetQueue.then(
          () => respond(res, 200, { reset: true }),
          (error) => respond(res, 500, { error: String(error.stack || error) }),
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
