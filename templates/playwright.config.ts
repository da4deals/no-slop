import { defineConfig } from "@playwright/test";

const appUrl = process.env.APP_URL;
const local = "http://localhost:4173";
const command = process.env.NO_SLOP_BUILT ? "vite preview" : "vite";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: true,
  use: { baseURL: appUrl ?? local, screenshot: "only-on-failure" },
  ...(appUrl
    ? {}
    : {
        webServer: {
          command: `${command} --port 4173 --strictPort`,
          url: local,
        },
      }),
});
