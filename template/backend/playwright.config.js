const { defineConfig } = require('@playwright/test');

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL || process.env.ARC_WEB_BASE_URL;
const baseURL = externalBaseURL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const prebuiltFrontend = process.env.ARC_E2E_PREBUILT === '1';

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
        command: prebuiltFrontend
          ? 'npm start'
          : 'node ../frontend/node_modules/vite/bin/vite.js build ../frontend && npm start',
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120000,
      },
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
});
