const { registerHealthRoutes } = require('./health');

function registerRoutes(app) {
  registerHealthRoutes(app);
}

module.exports = { registerRoutes };
