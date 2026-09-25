const { defineConfig } = require('@playwright/test');

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL || process.env.ARC_WEB_BASE_URL;
const baseURL = externalBaseURL || `http://127.0.0.1:${process.env.PORT || 3000}`;

module.exports = defineConfig({
  testDir: './test-e2e',
  testMatch: /.*\.(js|jsx|ts|tsx)$/,
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  webServer: externalBaseURL
    ? undefined
    : {
        command: 'npm --prefix ../frontend run build && npm start',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120000,
      },
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
});
