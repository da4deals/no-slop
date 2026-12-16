import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const driver = fileURLToPath(new URL("./app-driver.mjs", import.meta.url));

const state = mkdtempSync(join(tmpdir(), "no-slop-driver-"));
after(() => rmSync(state, { recursive: true, force: true }));

function run(...args) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [driver, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, NO_SLOP_DRIVER_STATE: state, APP_URL: undefined },
    });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (status) => done({ status, out }));
  });
}

const PAGE = `<!doctype html><title>t</title>
<label>Name <input></label>
<button onclick="console.error('boom ' + document.querySelector('input').value)">Save</button>`;

function serveApp() {
  return new Promise((done) => {
    const server = createServer((request, response) => {
      if (request.url === "/missing") response.statusCode = 404;
      response.setHeader("content-type", "text/html");
      response.end(PAGE);
    });
    server.listen(0, "127.0.0.1", () =>
      done({ server, url: `http://127.0.0.1:${server.address().port}` }),
    );
  });
}

function browserInstalled() {
  try {
    const { chromium } = createRequire(join(process.cwd(), "package.json"))(
      "@playwright/test",
    );
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

test("app-driver explains usage errors and what to do next", async () => {
  assert.equal((await run("--help")).status, 0);
  assert.equal((await run("start", "--url")).status, 2);
  assert.equal((await run("flow", "a:b", "--build")).status, 2);
  assert.equal(
    (await run("start", "--url", "file:///tmp", "--dry-run")).status,
    2,
  );
  const unknown = await run("teleport");
  assert.equal(unknown.status, 2);
  assert.match(unknown.out, /one of: doctor/);
  const missing = await run("click", "button");
  assert.equal(missing.status, 2);
  assert.match(missing.out, /needs 2 argument/);
});

test("app-driver --dry-run reports the action without a session", async () => {
  const result = await run(
    "click",
    "button",
    "Save",
    "--dry-run",
    "--json",
    "--url",
    "http://127.0.0.1:9",
  );
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.out), {
    ok: true,
    dryRun: true,
    command: "click",
    args: ["button", "Save"],
    url: "http://127.0.0.1:9",
    text: "would run: click button Save on http://127.0.0.1:9",
  });
});

test(
  "app-driver drives a live page, or doctor says how to install the browser",
  { timeout: 120_000 },
  async (context) => {
    const { server, url } = await serveApp();
    context.after(async () => {
      await run("stop");
      server.close();
    });
    const missingPage = await run(
      "doctor",
      "--json",
      "--url",
      url + "/missing",
    );
    assert.equal(
      JSON.parse(missingPage.out).checks.find((entry) =>
        entry.check.startsWith("app at "),
      ).ok,
      false,
    );
    if (!browserInstalled()) {
      const doctor = await run("doctor", "--url", url);
      assert.equal(doctor.status, 1);
      assert.match(doctor.out, /playwright install chromium/);
      return;
    }
    assert.equal((await run("snapshot")).status, 2, "no session yet");
    const started = await run("start", "--url", url);
    assert.equal(started.status, 0, started.out);
    assert.equal((await run("doctor", "--url", url)).status, 0);
    const other = await run("open", "http://127.0.0.1:1");
    assert.equal(other.status, 1);
    assert.match(other.out, /Unexpected app origin/);
    assert.match((await run("snapshot")).out, /button "Save"/);
    assert.equal((await run("fill", "Name", "ada")).status, 0);
    assert.equal((await run("click", "button", "Save")).status, 0);
    const missing = await run("click", "button", "Delete");
    assert.equal(missing.status, 1);
    assert.match(missing.out, /next: run snapshot/);
    const errors = await run("console", "--json");
    assert.equal(errors.status, 1);
    assert.deepEqual(JSON.parse(errors.out).errors, ["boom ada"]);
    assert.equal((await run("stop")).status, 0);
    assert.equal((await run("snapshot")).status, 2, "session ended");
  },
);
