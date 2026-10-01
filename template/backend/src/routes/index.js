const { registerHealthRoutes } = require('./health');

function registerRoutes(app) {
  registerHealthRoutes(app);
  // Register requirement-derived feature routes here, before the API 404 handler.
}

module.exports = { registerRoutes };
