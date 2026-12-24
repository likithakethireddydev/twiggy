import { defineConfig, devices } from "@playwright/test";
const base = process.env.BASE_URL ?? "http://localhost:3000";
/** Runs against a live stack: start the server and the web app first (npm run dev), or set BASE_URL. */
export default defineConfig({
  testDir: "./e2e", timeout: 60_000, retries: process.env.CI ? 1 : 0, workers: 1, reporter: process.env.CI ? "github" : "list",
  use: { baseURL: base, channel: process.env.PW_CHANNEL, reducedMotion: "reduce", screenshot: "only-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }, { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone/ }],
});
