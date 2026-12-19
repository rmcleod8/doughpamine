import { defineConfig } from "@playwright/test";
import { readFileSync } from "node:fs";

const html = readFileSync("dist/index.html", "utf8");
const path = html.match(/data-base="([^"]+)"/)![1];
const origin = "http://127.0.0.1:8078";
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 2,
  reporter: "list",
  use: { baseURL: origin + path },
  projects: [
    {
      name: "desktop",
      use: { browserName: "chromium", viewport: { width: 1340, height: 900 } },
    },
    {
      name: "phone",
      use: {
        browserName: "webkit",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command:
      (process.platform === "win32"
        ? ".venv/Scripts/python.exe"
        : ".venv/bin/python") + " -m scripts.serve --port 8078",
    url: origin + path,
    stderr: "ignore",
    timeout: 15000,
  },
});
