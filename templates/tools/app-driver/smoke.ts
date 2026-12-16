import { expect, test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

export const test = base.extend({
  page: async ({ page, baseURL }, use, info) => {
    const { APP_URL, APP_BUILD_ID, NO_SLOP_RUN } = process.env;
    if (!baseURL) throw new Error("Configure Playwright use.baseURL");
    const target = new URL(baseURL);
    if (APP_URL && new URL(APP_URL).href !== target.href) {
      throw new Error("Playwright baseURL differs from APP_URL");
    }
    const remote = !["localhost", "127.0.0.1", "[::1]"].includes(
      target.hostname,
    );
    if (remote && (!APP_BUILD_ID || !info.tags.includes("@deploy-safe"))) {
      throw new Error("Remote flows require @deploy-safe and APP_BUILD_ID");
    }

    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("framenavigated", (frame) => {
      if (
        frame === page.mainFrame() &&
        new URL(frame.url()).origin !== target.origin
      )
        errors.push("Unexpected navigation away from " + target.origin);
    });

    const build = page.locator('meta[name="build-id"]');
    if (APP_BUILD_ID) {
      const response = await page.goto(target.href);
      expect(response?.ok()).toBe(true);
      expect(new URL(page.url()).origin).toBe(target.origin);
      await expect(build).toHaveAttribute("content", APP_BUILD_ID);
    }

    await use(page);

    const origin = new URL(page.url()).origin;
    expect(origin).toBe(target.origin);
    if (APP_BUILD_ID)
      await expect(build).toHaveAttribute("content", APP_BUILD_ID);
    const screenshot = info.outputPath("outcome.png");
    await page.screenshot({ path: screenshot, fullPage: true });
    await info.attach("outcome", {
      path: screenshot,
      contentType: "image/png",
    });
    expect(errors, "Browser console and page errors").toEqual([]);
    await info.attach("no-slop", {
      contentType: "application/json",
      body: JSON.stringify({
        run: NO_SLOP_RUN,
        origin,
        build: (await build.count())
          ? await build.first().getAttribute("content")
          : null,
      }),
    });
  },
});
