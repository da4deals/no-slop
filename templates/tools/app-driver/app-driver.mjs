#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HELP = `
Usage: node tools/app-driver/app-driver.mjs <command> [args] [--url <base>] [--json] [--dry-run]

Drive the running app the way a user does, from one session that persists across calls.

Health:      doctor                     check Playwright, the browser, the app URL and the session
Session:     start [--serve "<cmd>"]    open a browser on --url (default $APP_URL or http://localhost:5173);
                                        --serve starts the app first if nothing answers
             stop                       close the browser and end the session
Navigation:  open <path-or-url>          stay on the active origin
Inspection:  snapshot                   accessibility tree of the page (YAML)
             screenshot <file>          default artifacts/app-driver/screenshot.png
             console                    console and page errors since start; exit 1 if any
Interaction: click <role> <name>        e.g. click button Save
             fill <label> <text>        e.g. fill "Invoice number" 42
             press <key>                e.g. press Meta+KeyN
Flows:       flow <feature:flow-id> [--build <id>]     run the matching @smoke test (npm run e2e) against --url

--json prints machine-readable results. --dry-run prints what a command would do and exits 0.
Exit: 0 - ok, 1 - problem found (console errors, failed action or check), 2 - usage or session error.
`;

const COMMANDS = [
  "doctor",
  "start",
  "stop",
  "open",
  "snapshot",
  "screenshot",
  "console",
  "click",
  "fill",
  "press",
  "flow",
];
const ARITY = { open: 1, click: 2, fill: 2, press: 1, flow: 1 };
const root = process.cwd();
const projectId = createHash("sha256").update(root).digest("hex");
const stateDir =
  process.env.NO_SLOP_DRIVER_STATE ??
  join(homedir(), ".no-slop", "app-driver", projectId);
const sessionFile = join(stateDir, "session.json");
const IDLE_MS = 30 * 60 * 1000;

function parse(argv) {
  const args = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) args.push(arg);
    else if (["url", "serve", "app-pid", "build"].includes(arg.slice(2)))
      flags[arg.slice(2)] = argv[++i];
    else flags[arg.slice(2)] = true;
  }
  return { command: args[0], args: args.slice(1), flags };
}

const { command, args, flags } = parse(process.argv.slice(2));
const requestedUrl = flags.url ?? process.env.APP_URL;
let baseUrl = requestedUrl ?? "http://localhost:5173";

function finish(result, code = result.ok ? 0 : 1) {
  if (flags.json) console.log(JSON.stringify(result, null, 2));
  else if (result.ok) console.log(result.text ?? "ok");
  else
    console.error(
      `app-driver: ${result.error}${result.next ? `\n  next: ${result.next}` : ""}`,
    );
  process.exit(code);
}

const usage = (error, next) => finish({ ok: false, error, next }, 2);

function loadPlaywright() {
  try {
    return createRequire(join(root, "package.json"))("@playwright/test");
  } catch {
    return null;
  }
}

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    await response.body?.cancel();
    return response.ok && new URL(response.url).origin === new URL(url).origin;
  } catch {
    return false;
  }
}

function readSession() {
  if (!existsSync(sessionFile)) return null;
  try {
    return JSON.parse(readFileSync(sessionFile, "utf8"));
  } catch {
    return null;
  }
}

async function send(session, name, commandArgs) {
  const response = await fetch(`http://127.0.0.1:${session.port}/`, {
    method: "POST",
    headers: { authorization: `Bearer ${session.token}` },
    body: JSON.stringify({ name, args: commandArgs }),
    signal: AbortSignal.timeout(60_000),
  });
  return response.json();
}

async function alive(session) {
  try {
    return session ? (await send(session, "ping", [])).ok === true : false;
  } catch {
    return false;
  }
}

async function doctor() {
  const playwright = loadPlaywright();
  const checks = [];
  const executable = playwright?.chromium.executablePath();
  checks.push({
    check: "@playwright/test",
    ok: Boolean(playwright),
    next: "approve and install @playwright/test (docs/deps.md)",
  });
  checks.push({
    check: "chromium",
    ok: Boolean(executable && existsSync(executable)),
    next: "./node_modules/.bin/playwright install chromium",
  });
  checks.push({
    check: `app at ${baseUrl}`,
    ok: await reachable(baseUrl),
    next: "start the app (npm run dev) or pass --url",
  });
  checks.push({
    check: "session",
    ok: await alive(readSession()),
    optional: true,
    next: "node tools/app-driver/app-driver.mjs start",
  });
  const ok = checks.every((c) => c.ok || c.optional);
  const text = checks
    .map(
      (c) =>
        `${c.ok ? "ok  " : "fail"} ${c.check}${c.ok ? "" : ` - next: ${c.next}`}`,
    )
    .join("\n");
  finish(
    ok
      ? { ok, checks, text }
      : { ok, checks, error: `doctor found problems:\n${text}` },
  );
}

function stopApp(pid) {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    return;
  }
}

async function waitFor(check, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((done) => setTimeout(done, 250));
  }
  return false;
}

async function start(active) {
  if (active)
    return finish({
      ok: true,
      text: `session already running on ${baseUrl}`,
    });
  if (!loadPlaywright())
    return usage(
      "@playwright/test is not installed",
      "approve and install it, then run doctor",
    );
  let appPid = [];
  if (!(await reachable(baseUrl))) {
    if (!flags.serve)
      return usage(
        `nothing answers at ${baseUrl}`,
        `start the app (npm run dev), pass --url, or add --serve "npm run dev"`,
      );
    const app = spawn(flags.serve, {
      cwd: root,
      shell: true,
      detached: true,
      stdio: "ignore",
    });
    app.unref();
    appPid = ["--app-pid", String(app.pid)];
    if (!(await waitFor(() => reachable(baseUrl), 60_000))) {
      stopApp(app.pid);
      return usage(
        `"${flags.serve}" did not serve ${baseUrl} within 60s`,
        "run the command by hand and read its output",
      );
    }
  }
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  rmSync(sessionFile, { force: true });
  const self = fileURLToPath(import.meta.url);
  spawn(
    process.execPath,
    [
      self,
      "__serve",
      "--url",
      baseUrl,
      ...appPid,
      ...(flags.headed ? ["--headed"] : []),
    ],
    { cwd: root, detached: true, stdio: "ignore" },
  ).unref();
  if (!(await waitFor(async () => alive(readSession()), 30_000))) {
    if (appPid.length) stopApp(Number(appPid[1]));
    return usage("the browser session did not start within 30s", "run doctor");
  }
  finish({ ok: true, url: baseUrl, text: `session started on ${baseUrl}` });
}

function flow(id) {
  if (!/^[a-z0-9-]+:[\w-]+$/.test(id))
    return usage(
      `expected <feature:flow-id>, got '${id}'`,
      "use the names in docs/feature-map.md",
    );
  const run = spawnSync(
    process.execPath,
    [
      join(root, "tools/no-slop/check-feature-map.mjs"),
      root,
      "--run",
      "smoke",
      "--flow",
      id,
    ],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        APP_URL: baseUrl,
        APP_BUILD_ID: flags.build ?? process.env.APP_BUILD_ID,
      },
    },
  );
  if (run.error) throw run.error;
  if (run.status === 0)
    return finish({
      ok: true,
      flow: id,
      url: baseUrl,
      build: flags.build ?? process.env.APP_BUILD_ID,
      text: `flow ${id} passed on ${baseUrl}`,
    });
  const output = `${run.stdout}\n${run.stderr}`
    .trim()
    .split("\n")
    .slice(-30)
    .join("\n");
  finish(
    {
      ok: false,
      flow: id,
      url: baseUrl,
      error: `flow ${id} failed on ${baseUrl}\n${output}`,
      next: "check the feature map and Playwright evidence",
    },
    run.status === 2 ? 2 : 1,
  );
}

async function serve() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: !flags.headed });
  const page = await browser.newPage({ baseURL: baseUrl });
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const origin = new URL(baseUrl).origin;
  const assertOrigin = (url) => {
    if (new URL(url, baseUrl).origin !== origin)
      throw new Error(
        "Unexpected app origin. Stop the session before changing environments.",
      );
  };
  await page.goto(baseUrl);
  assertOrigin(page.url());
  const token = randomBytes(24).toString("hex");
  let idle;
  const shutdown = async () => {
    rmSync(sessionFile, { force: true });
    if (flags["app-pid"]) stopApp(Number(flags["app-pid"]));
    await browser.close();
    process.exit(0);
  };
  const handlers = {
    ping: async () => ({ ok: true }),
    stop: async () => {
      setImmediate(shutdown);
      return { ok: true, text: "session stopped" };
    },
    open: async ([target]) => {
      assertOrigin(target);
      const response = await page.goto(target);
      assertOrigin(page.url());
      if (response && !response.ok())
        throw new Error("HTTP " + response.status());
      return { ok: true, url: page.url(), text: `opened ${page.url()}` };
    },
    snapshot: async () => {
      const tree = await page.locator("body").ariaSnapshot();
      return { ok: true, url: page.url(), snapshot: tree, text: tree };
    },
    screenshot: async ([file]) => {
      const path = resolve(
        root,
        file ?? join(root, "artifacts/app-driver/screenshot.png"),
      );
      mkdirSync(dirname(path), { recursive: true });
      await page.screenshot({ path, fullPage: true });
      return { ok: true, path, text: path };
    },
    console: async () =>
      errors.length
        ? {
            ok: false,
            errors,
            error: `${errors.length} console error(s):\n  ${errors.join("\n  ")}`,
          }
        : { ok: true, errors, text: "no console errors" },
    click: async ([role, name]) => {
      await page
        .getByRole(role, { name, exact: true })
        .click({ timeout: 5000 });
      return { ok: true, text: `clicked ${role} "${name}"` };
    },
    fill: async ([label, text]) => {
      await page
        .getByLabel(label, { exact: true })
        .fill(text, { timeout: 5000 });
      return { ok: true, text: `filled "${label}"` };
    },
    press: async ([key]) => {
      await page.keyboard.press(key);
      return { ok: true, text: `pressed ${key}` };
    },
  };
  const server = createServer(async (request, response) => {
    clearTimeout(idle);
    idle = setTimeout(shutdown, IDLE_MS);
    let body = "";
    for await (const chunk of request) body += chunk;
    let result;
    if (request.headers.authorization !== `Bearer ${token}`)
      result = { ok: false, error: "invalid session token" };
    else {
      try {
        const { name, args: commandArgs } = JSON.parse(body || "{}");
        const interactive = ["click", "fill", "press"].includes(name);
        if (interactive) assertOrigin(page.url());
        result = Object.hasOwn(handlers, name)
          ? await handlers[name](commandArgs)
          : { ok: false, error: `unknown command ${name}` };
        if (interactive) assertOrigin(page.url());
      } catch (error) {
        result = {
          ok: false,
          error: error.message.split("\n")[0],
          next: "run snapshot to see what the page offers",
        };
      }
    }
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(result));
  });
  server.listen(0, "127.0.0.1", () => {
    writeFileSync(
      sessionFile,
      JSON.stringify({
        port: server.address().port,
        token,
        url: baseUrl,
        pid: process.pid,
      }),
      { mode: 0o600 },
    );
    idle = setTimeout(shutdown, IDLE_MS);
  });
}

async function main() {
  if (command === "__serve") return serve();
  if (!command || flags.help || flags.h) {
    console.log(HELP.trim());
    process.exit(command || flags.help || flags.h ? 0 : 2);
  }
  if (!COMMANDS.includes(command))
    return usage(
      `unknown command '${command}'`,
      `one of: ${COMMANDS.join(", ")} (see --help)`,
    );
  if ((ARITY[command] ?? 0) > args.length)
    return usage(
      `${command} needs ${ARITY[command]} argument(s)`,
      "see --help",
    );
  if ("url" in flags && !flags.url)
    return usage("--url requires an HTTP(S) URL");
  const target = new URL(baseUrl);
  if (
    !["https:", "http:"].includes(target.protocol) ||
    target.username ||
    target.password
  )
    return usage("Use an HTTP(S) app URL without embedded credentials");
  if ("build" in flags && (command !== "flow" || !flags.build))
    return usage("flow --build requires a build identifier");
  if (flags["dry-run"])
    return finish({
      ok: true,
      dryRun: true,
      command,
      args,
      url: baseUrl,
      text: `would run: ${command} ${args.join(" ")} on ${baseUrl}`,
    });
  const session = readSession();
  const active = await alive(session);
  if (active) {
    if (
      requestedUrl &&
      new URL(requestedUrl).href !== new URL(session.url).href &&
      command !== "stop"
    ) {
      return usage(
        `session is on ${session.url}, requested ${requestedUrl}`,
        "stop it before changing environments",
      );
    }
    baseUrl = session.url;
  }
  if (command === "doctor") return doctor();
  if (command === "start") return start(active);
  if (command === "flow") return flow(args[0]);
  if (!active) {
    if (command === "stop")
      return finish({ ok: true, text: "no session running" });
    return usage(
      "no running session",
      "node tools/app-driver/app-driver.mjs start",
    );
  }
  const result = await send(session, command, args);
  finish(result);
}

main().catch((error) => usage(error.message));
