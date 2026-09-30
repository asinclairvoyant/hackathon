const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { registerRoutes } = require('./routes');
const { serveFrontend } = require('./core/serve_frontend');
const app = express();
app.use(cors());
app.use(bodyParser.json());

const { initializeDatabase } = require('./database/init_db');
initializeDatabase().catch((error) => {
  console.error('Database initialization failed:', error);
});

registerRoutes(app);
serveFrontend(app);

module.exports = app;
