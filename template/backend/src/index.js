const app = require('./app');
const { initializeDatabase } = require('./database/init_db');
const seedDatabase = require('./database/seed_db');

const defaultPort = 3000;
const port = Number(process.env.PORT || defaultPort);

async function start() {
  await initializeDatabase();
  await seedDatabase();
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      console.log(`Backend listening at http://127.0.0.1:${port}`);
      resolve(server);
    });
    server.once('error', reject);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Backend startup failed:', error);
    process.exitCode = 1;
  });
}

module.exports = { start };
