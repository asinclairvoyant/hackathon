const express = require('express');
const fs = require('fs');
const path = require('path');

function serveFrontend(app) {
  const frontendDistPath = path.resolve(__dirname, '../../../frontend/dist');
  if (fs.existsSync(frontendDistPath)) {
    app.use(express.static(frontendDistPath));
    // Leave /api to the backend; serve the SPA for other GET routes.
    app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
      res.sendFile(path.join(frontendDistPath, 'index.html'));
    });
    return;
  }

  app.get('/', (req, res) => {
    res.status(503).type('html').send(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Frontend Build Missing</title></head>
  <body style="font-family:ui-sans-serif,system-ui,sans-serif;margin:12vh auto;max-width:720px;padding:24px;color:#1f2937">
    <h1>Frontend build missing</h1>
    <p>The backend is running, but <code>frontend/dist</code> is not available yet.</p>
    <p>Build the frontend first, then start the backend so it can host the compiled site on the same port.</p>
  </body>
</html>`);
  });
}

module.exports = { serveFrontend };
