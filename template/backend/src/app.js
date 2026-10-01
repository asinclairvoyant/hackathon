const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { errorHandler } = require('./platform/http');
const { registerRoutes } = require('./routes');
const { serveFrontend } = require('./core/serve_frontend');

const app = express();
app.use(cors());
app.use(bodyParser.json());

registerRoutes(app);
app.use('/api', (req, res) => {
  res.status(404).json({ code: 404, message: 'Not found' });
});
serveFrontend(app);
app.use(errorHandler);

// The production entrypoint and E2E harness own initialization and seeding.
// Importing the Express app must not mutate the database behind a test reset.
module.exports = app;
