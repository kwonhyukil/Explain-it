import { defineConfig, devices } from "@playwright/test";

const preview = process.env.EXPLAIN_IT_E2E_PREVIEW === "1";
const baseURL = process.env.EXPLAIN_IT_E2E_BASE_URL ?? `http://127.0.0.1:${preview ? 4173 : 5173}`;

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-mobile",
      use: { ...devices["iPhone 13"], browserName: "chromium" },
    },
  ],
  webServer: process.env.EXPLAIN_IT_E2E_EXTERNAL_SERVER ? undefined : {
    command: preview ? "npm run preview" : "npm run dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
