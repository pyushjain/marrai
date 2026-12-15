import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./browser-tests",
  workers: 1,
  use: { baseURL: "http://localhost:3187" },
  webServer: {
    command: "pnpm exec next start --port 3187",
    url: "http://localhost:3187",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
