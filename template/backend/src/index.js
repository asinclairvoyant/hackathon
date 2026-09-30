const app = require('./app');
const defaultPort = 3000;
const port = Number(process.env.PORT || defaultPort);

(app.ready || Promise.resolve()).then(() => {
  app.listen(port, () => {
    console.log(`Backend listening at http://127.0.0.1:${port}`);
  });
}).catch((error) => {
  console.error('Database initialization failed:', error);
  process.exitCode = 1;
});
