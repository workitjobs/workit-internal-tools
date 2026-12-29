import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:17862"
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  workers: 1,
  use: { baseURL, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
  webServer: {
    command: "cd ../backend && PYTHONPATH=src .venv/bin/python -B tests/browser_server.py",
    url: baseURL,
    reuseExistingServer: false,
  },
})
