// End-to-end tests: the browser demo (same interface code) and the real unpacked extension.
// Locally, set CHROME_PATH to a Chrome for Testing or Chromium binary if Playwright's own isn't installed.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
    testDir: "e2e",
    timeout: 60000,
    workers: 1,
    reporter: [["list"]],
    use: {
        baseURL: "http://127.0.0.1:8766",
        viewport: { width: 1440, height: 900 },
        launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}
    },
    webServer: { command: "node e2e/serve.js", url: "http://127.0.0.1:8766/demo/index.html", reuseExistingServer: true }
});
