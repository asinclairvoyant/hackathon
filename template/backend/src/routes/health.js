function registerHealthRoutes(app) {
  app.get('/api/health', (req, res) => {
    res.json({ code: 200, message: 'Backend Ready' });
  });
}

module.exports = { registerHealthRoutes };
