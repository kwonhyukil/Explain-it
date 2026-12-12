import { defineConfig, devices } from "@playwright/test";

const preview = process.env.EXPLAIN_IT_E2E_PREVIEW === "1";
const legacy = process.env.EXPLAIN_IT_E2E_SUITE === "legacy";
const baseURL = process.env.EXPLAIN_IT_E2E_BASE_URL ?? `http://127.0.0.1:${preview ? 4173 : 5183}`;

export default defineConfig({
  testDir: "./e2e",
  ...(legacy ? { testIgnore: "**/v4[23]_*.spec.ts" } : { testMatch: "**/v4[23]_*.spec.ts" }),
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-mobile",
      use: { ...devices["iPhone 13"], browserName: "chromium" },
    },
  ],
  webServer: process.env.EXPLAIN_IT_E2E_EXTERNAL_SERVER ? undefined : {
    command: (preview ? "npm run preview" : "npm run dev") + " -- --port " + Number(new URL(baseURL).port) + " --strictPort",
    env: { VITE_LEGACY_OLLAMA: legacy ? "true" : "false" },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
