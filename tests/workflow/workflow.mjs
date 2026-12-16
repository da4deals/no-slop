import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as fx from "./fixture.mjs";

const skill = fileURLToPath(new URL("../..", import.meta.url));
const keep = process.env.NO_SLOP_KEEP === "1";
const root = mkdtempSync(join(tmpdir(), "no-slop-workflow-"));
const { FORCE_COLOR: _color, NODE_TEST_CONTEXT: _testContext, ...inherited } = process.env;
const env = { ...inherited, CI: "1", NO_COLOR: "1" };
const plain = (text) => text.replace(/\x1B\[[0-9;]*m/g, "");
const SLOW = { timeout: 600_000 };

function sh(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return { status: result.status, out: plain(`${result.stdout}\n${result.stderr}`) };
}

const git = (...args) => {
  const result = sh("git", args);
  assert.equal(result.status, 0, result.out);
  return result.out.trim();
};
const npm = (...args) => sh("npm", ["run", ...args]);
const tool = (name, ...args) => sh(process.execPath, [join(root, "tools/no-slop", name), ...args]);
const skillScript = (name, ...args) => sh(process.execPath, [join(skill, "scripts", name), ...args]);
const read = (path) => readFileSync(join(root, path), "utf8");

function write(files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

function stopHook(lastMessage = "") {
  rmSync(join(root, ".git/no-slop-stop-blocks"), { force: true });
  return sh(process.execPath, [join(root, "tools/no-slop/stop-verify.mjs"), "--root", root], {
    input: JSON.stringify({ hook_event_name: "Stop", last_assistant_message: lastMessage }),
  });
}

const prettier = (...paths) => {
  const result = sh(join(root, "node_modules/.bin/prettier"), ["--write", ...paths]);
  assert.equal(result.status, 0, result.out);
};

function branch(name, from = "main") {
  git("checkout", "-q", from);
  git("checkout", "-q", "-B", name);
}

function commit(message) {
  git("add", "-A");
  git("commit", "-q", "-m", message);
}

function gate(body, verify = "passed") {
  const file = join(root, "..", `${Date.now()}-pr.md`);
  writeFileSync(file, body);
  const result = tool("merge-gate.mjs", root, "--body", file, "--verify", verify, "--json");
  rmSync(file);
  return { status: result.status, ...JSON.parse(result.out.slice(result.out.indexOf("{"))) };
}

function mutate(files, check) {
  branch("guard", "feat/invoices");
  write(files);
  try {
    return check();
  } finally {
    git("reset", "-q", "--hard");
    git("clean", "-qfd");
  }
}

const gitleaks = spawnSync("gitleaks", ["version"]).status === 0;

before(() => {
  git("init", "-q", "-b", "main");
  git("config", "user.email", "workflow@example.invalid");
  git("config", "user.name", "workflow");
  write({ "package.json": `${JSON.stringify({ name: "workflow-app", private: true, type: "module" }, null, 2)}\n` });
});

after(() => {
  if (keep) console.log(`fixture kept at ${root}`);
  else rmSync(root, { recursive: true, force: true });
});

describe("no-slop workflow on a fresh TypeScript web project", { concurrency: false }, () => {
  it("init installs the constitution, tools and layout without overwriting", () => {
    const result = skillScript("init.mjs", root);
    assert.equal(result.status, 0, result.out);
    assert.equal(read("AGENTS.md"), readFileSync(join(skill, "templates/AGENTS.md"), "utf8"));
    for (const path of ["tools/no-slop/merge-gate.mjs", ".claude/settings.json", "docs/merge-policy.json", "src/features/.gitkeep"]) {
      assert.doesNotThrow(() => read(path), path);
    }
  });

  it("the Stop hook lets the agent stop while tool approval is pending after init", () => {
    const result = stopHook();
    assert.equal(
      result.status,
      0,
      "AGENTS.md requires owner approval before installing tools, but the Stop hook returns 2 ('the work is not finished') " +
        `and pushes the agent to keep working. Diagnostic given to the agent:\n${result.out}`,
    );
  });

  it("the owner-approved toolchain installs at exact versions and verify:setup passes", SLOW, () => {
    const pkg = JSON.parse(read("package.json"));
    pkg.scripts = JSON.parse(read("package.scripts.json")).scripts;
    write({ "package.json": `${JSON.stringify(pkg, null, 2)}\n` });
    rmSync(join(root, "package.scripts.json"));
    const specs = Object.entries(fx.TOOLCHAIN).map(([name, [version]]) => `${name}@${version}`);
    const install = sh("npm", ["install", "--save-dev", "--save-exact", "--no-audit", "--no-fund", ...specs]);
    assert.equal(install.status, 0, install.out);
    const rows = Object.entries(fx.TOOLCHAIN).map(([name, [version, scope]]) => `| ${name} | dev | ${version} | ${scope} | approved 2026-12-13 #1 |`);
    write({ "docs/deps.md": `${read("docs/deps.md")}${rows.join("\n")}\n` });
    assert.match(read("tsconfig.json"), /Bundler/);
    commit("chore: install no-slop and approved toolchain");
    const setup = npm("verify:setup");
    assert.equal(setup.status, 0, setup.out);
  });

  it("new-feature drafts a contract that the map check rejects until it is filled in", () => {
    branch("feat/invoices");
    const created = tool("new-feature.mjs", "invoices", root);
    assert.equal(created.status, 0, created.out);
    const map = tool("check-feature-map.mjs", root);
    assert.equal(map.status, 1);
    assert.match(map.out, /FEATURE\.md: complete the feature contract/);
    assert.match(map.out, /fill in screens and flows/);
    assert.match(map.out, /invoices\.test\.ts/);
  });

  it("the Stop hook lets the agent stop at the contract approval checkpoint, but not claim done", SLOW, () => {
    const done = stopHook("Drafted the invoices feature. Ready for review.");
    assert.equal(done.status, 2, "a red tree must not be handed off as ready");
    assert.match(done.out, /awaiting decision/);
    const waiting = stopHook("awaiting decision: approve the invoices contract in src/features/invoices/FEATURE.md?");
    assert.equal(
      waiting.status,
      0,
      "AGENTS.md step 3 says to draft FEATURE.md with new-feature and wait for owner approval, but the Stop hook blocks " +
        `that stop because the draft is incomplete:\n${waiting.out.split("\n").slice(-6).join("\n")}`,
    );
  });

  it("the first behavioral test fails on the intended assertion, not on setup", SLOW, () => {
    write({
      "src/features/invoices/FEATURE.md": fx.CONTRACT,
      "docs/feature-map.md": read("docs/feature-map.md").replace(/^\| invoices \|.*$/m, fx.MAP_ROW),
      "src/features/invoices/invoices.test.ts": fx.UNIT_TEST,
      "src/features/invoices/model/book.ts": fx.BUGGY_BOOK,
      "src/features/invoices/index.ts": fx.MODEL_INDEX,
    });
    const red = npm("check:feature-map", "--", "--run", "unit");
    assert.equal(red.status, 1, red.out);
    assert.match(red.out, /expected 20 to be 10/);
    assert.match(red.out, /5 failed \| 1 passed/);
  });

  it("the fix, screen, app wiring and smoke flows pass verify:fast with an approved baseline", SLOW, () => {
    for (const keepFile of ["model", "ui", "api"]) rmSync(join(root, "src/features/invoices", keepFile, ".gitkeep"), { force: true });
    rmSync(join(root, "src/app/.gitkeep"), { force: true });
    write({
      "src/features/invoices/model/book.ts": fx.FIXED_BOOK,
      "src/features/invoices/ui/invoice-list.ts": fx.UI,
      "src/features/invoices/index.ts": fx.FEATURE_INDEX,
      "src/app/main.ts": fx.APP,
      "index.html": fx.HTML,
      "e2e/invoices.spec.ts": fx.SMOKE,
    });
    prettier("src", "e2e", "index.html", "playwright.config.ts");
    const noBaseline = npm("check:quality");
    assert.equal(noBaseline.status, 1);
    assert.match(noBaseline.out, /no docs\/quality-baseline\.json/);
    assert.equal(tool("check-quality.mjs", root, "--write").status, 0);
    const fast = npm("verify:fast");
    assert.equal(fast.status, 0, fast.out.split("\n").slice(-30).join("\n"));
    commit("feat(invoices): reject duplicate numbers without overwriting");
  });

  it("browser smoke evidence exists for every mapped flow", SLOW, () => {
    const browser = sh(join(root, "node_modules/.bin/playwright"), ["install", "chromium"]);
    assert.equal(browser.status, 0, browser.out);
    const smoke = npm("check:feature-map", "--", "--run", "smoke");
    assert.equal(smoke.status, 0, smoke.out);
    assert.match(smoke.out, /\[invoices:save-invoice\]/);
    assert.match(smoke.out, /\[invoices:reject-duplicate\]/);
  });

  it("app-driver drives the feature and runs a mapped flow against the served app", SLOW, async () => {
    const url = "http://localhost:5174";
    const driver = (...args) => sh(process.execPath, [join(root, "tools/app-driver/app-driver.mjs"), ...args, "--url", url]);
    try {
      const started = driver("start", "--serve", "./node_modules/.bin/vite --port 5174 --strictPort");
      assert.equal(started.status, 0, started.out);
      for (const [number, amount] of [["42", "10"], ["42", "20"]]) {
        assert.equal(driver("fill", "Invoice number", number).status, 0);
        assert.equal(driver("fill", "Amount", amount).status, 0);
        assert.equal(driver("click", "button", "Save").status, 0);
      }
      const snapshot = driver("snapshot");
      assert.match(snapshot.out, /42: 10/);
      assert.match(snapshot.out, /Invoice number already exists/);
      assert.equal(driver("console").status, 0);
      const conflicting = sh(process.execPath, ["tools/app-driver/app-driver.mjs", "snapshot", "--url", "http://localhost:1"]);
      assert.equal(conflicting.status, 2, conflicting.out);
      const tools = npm("test:tools");
      assert.equal(tools.status, 0, tools.out);
      assert.match(tools.out, /app-driver drives a live page/);
      assert.match(driver("snapshot").out, /42: 10/);
      const flow = sh(process.execPath, ["tools/app-driver/app-driver.mjs", "flow", "invoices:reject-duplicate"]);
      assert.equal(flow.status, 0, flow.out);
      const wrongBuild = driver("flow", "invoices:save-invoice", "--build", "wrong-release");
      assert.equal(wrongBuild.status, 1, wrongBuild.out);
      const expectedBuild = driver("flow", "invoices:save-invoice", "--build", "invoices-v1");
      assert.equal(expectedBuild.status, 0, expectedBuild.out);
      const config = read("playwright.config.ts");
      try {
        write({ "playwright.config.ts": config.replace("process.env.APP_URL", '"http://127.0.0.1:1"') });
        const fallback = driver("flow", "invoices:save-invoice");
        assert.equal(fallback.status, 1, fallback.out);
        assert.match(fallback.out, /baseURL differs/);
      } finally {
        write({ "playwright.config.ts": config });
      }
      const unknown = driver("flow", "invoices:archive");
      assert.equal(unknown.status, 1);
      assert.match(unknown.out, /not mapped/);
      const file = "e2e/invoices.spec.ts";
      const original = read(file);
      try {
        for (const replacement of ['test.skip("@smoke', 'test("other']) {
          write({ [file]: fx.SMOKE.replace('test("@smoke', replacement) });
          const rejected = driver("flow", "invoices:save-invoice");
          assert.equal(rejected.status, 1, rejected.out);
        }
      } finally {
        write({ [file]: original });
      }
    } finally {
      assert.equal(driver("stop").status, 0);
    }
    const stillServing = await fetch(url).then(() => true, () => false);
    assert.equal(stillServing, false, "stop ends the app it started");
  });

  it("full verify passes on a fresh install with one correct feature", SLOW, (context) => {
    const verify = npm("verify");
    const tail = verify.out.split("\n").slice(-40).join("\n");
    if (!process.env.CI && !gitleaks && /gitleaks: (command )?not found/.test(verify.out)) {
      context.skip("Gitleaks missing locally. All earlier verification steps passed.");
      return;
    }
    assert.equal(verify.status, 0, `npm run verify failed on template-installed files:\n${tail}`);
    if (process.env.GITHUB_ACTIONS === "true") {
      for (const suite of ["unit", "smoke"]) {
        const evidence = JSON.parse(read("artifacts/no-slop/" + suite + ".json"));
        assert.equal(evidence.revision, git("rev-parse", "HEAD"));
        assert.ok(evidence.cases.length);
        if (suite === "smoke") {
          assert.equal(evidence.cases.length, 2);
          for (const item of evidence.cases) {
            assert.equal(item.origin, "http://localhost:4173");
            assert.equal(item.build, "invoices-v1");
            assert.ok(readFileSync(join(root, item.screenshot)).length);
          }
        }
      }
    }
  });

  it("the merge gate sends the feature PR to a human while stage is block", () => {
    const result = gate(fx.prBody({ criteria: [fx.AC1], plan: "src/features/invoices/FEATURE.md", testsAdded: "invoices.test.ts, e2e/invoices.spec.ts" }));
    assert.equal(result.decision, "human-review", JSON.stringify(result, null, 2));
    assert.deepEqual(result.blocked, []);
    assert.ok(result.human.some((reason) => /stage "block"/.test(reason)));
    assert.ok(result.human.some((reason) => /FEATURE\.md is new in this PR/.test(reason)));
  });

  it("after the owner merges and raises stage to approve, a low-risk fix is auto-approved", () => {
    git("checkout", "-q", "main");
    git("merge", "-q", "--ff-only", "feat/invoices");
    const policy = JSON.parse(read("docs/merge-policy.json"));
    write({ "docs/merge-policy.json": `${JSON.stringify({ ...policy, stage: "approve" }, null, 2)}\n` });
    commit("chore: owner raises stage to approve");
    branch("fix/invoices-third");
    write({
      "src/features/invoices/third.test.ts": `import { expect, it } from "vitest";
import { createInvoiceBook } from "./index";
it("keeps three different numbers", () => {
  const book = createInvoiceBook();
  book.save(1, 1);
  book.save(2, 2);
  expect(book.save(3, 3)).toBe("saved");
  expect(book.entries()).toHaveLength(3);
});
`,
    });
    const focused = npm("test", "--", "src/features/invoices/third.test.ts");
    assert.equal(focused.status, 0, focused.out);
    commit("test(invoices): cover three numbers");
    const result = gate(fx.prBody({ criteria: ["AC1 three different numbers are kept → third.test.ts / keeps three different numbers: passed"], testsAdded: "keeps three different numbers" }));
    assert.equal(result.decision, "auto-approve", JSON.stringify(result, null, 2));
    assert.equal(result.risk, "low");
    git("checkout", "-q", "main");
    git("reset", "-q", "--hard", "HEAD~1");
    git("branch", "-q", "-f", "feat/invoices", "main");
  });
});

describe("guards reject slop on the feature branch", { concurrency: false }, () => {
  const lint = () => sh(join(root, "node_modules/.bin/eslint"), ["src", "e2e", "--max-warnings=0"]);
  const ui = "src/features/invoices/ui/invoice-list.ts";

  it("the invoice tests detect deliberate faults in presence, retention and independence", SLOW, () => {
    const cases = [
      [fx.FIXED_BOOK.replace("amounts.has(number)", "amounts.get(number)"), /preserves original amount 0/],
      [fx.BUGGY_BOOK, /expected 20 to be 10/],
      [fx.FIXED_BOOK.replace("amounts.has(number)", "amounts.size > 0"), /still saves a different number/],
    ];
    for (const [code, expected] of cases) {
      const red = mutate({ "src/features/invoices/model/book.ts": code }, () => npm("check:feature-map", "--", "--run", "unit"));
      assert.equal(red.status, 1, red.out);
      assert.match(red.out, /AssertionError/);
      assert.match(red.out, expected);
    }
    const green = npm("check:feature-map", "--", "--run", "unit");
    assert.equal(green.status, 0, green.out);
    assert.match(green.out, /6 passed/);
  });

  it("a passing import or empty body cannot supply unit evidence", () => {
    const result = mutate({
      "src/features/invoices/invoices.test.ts": 'import { it } from "vitest"; it("does nothing", () => {});',
    }, () => npm("check:feature-map", "--", "--run", "unit"));
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /assertion|expect.*called/i);
  });

  it("an explanatory comment fails lint", () => {
    const result = mutate({ [ui]: `// render the list\n${fx.UI}` }, lint);
    assert.equal(result.status, 1);
    assert.match(result.out, /no-slop\/no-comments/);
  });

  it("an inline disable does not suppress a rule", () => {
    const result = mutate({ [ui]: `${fx.UI}// eslint-disable-next-line no-console\nconsole.log("debug");\n` }, lint);
    assert.equal(result.status, 1);
    assert.match(result.out, /no-console/);
  });

  it("fetch, setTimeout and process.env in a feature fail lint", () => {
    const code = `${fx.UI}\nexport async function load(): Promise<void> {\n  await fetch("/x");\n  setTimeout(() => undefined, 1);\n  void process.env.KEY;\n}\n`;
    const result = mutate({ [ui]: code }, lint);
    assert.match(result.out, /platform\/http/);
    assert.match(result.out, /timing fix/);
    assert.match(result.out, /platform\/env/);
  });

  it("module mocks and skipped tests fail lint and the test guard", () => {
    const test = "src/features/invoices/invoices.test.ts";
    const code = fx.UNIT_TEST.replace('it("still saves', 'it.skip("still saves').replace("describe(", 'vi.mock("./model/book");\ndescribe(').replace("import { describe", "import { vi, describe");
    const result = mutate({ [test]: code }, () => ({ lint: lint(), tests: tool("check-tests.mjs", root) }));
    assert.match(result.lint.out, /Module mocking/);
    assert.match(result.lint.out, /Do not skip tests/);
    assert.equal(result.tests.status, 1);
    assert.match(result.tests.out, /skip\/only added/);
  });

  it("deleting a test file fails the test guard and raises risk", () => {
    const result = mutate({}, () => {
      rmSync(join(root, "src/features/invoices/invoices.test.ts"));
      return { tests: tool("check-tests.mjs", root), risk: JSON.parse(tool("check-risk.mjs", root, "--json").out).risk };
    });
    assert.equal(result.tests.status, 1);
    assert.equal(result.risk, "high");
  });

  it("a cross-feature import fails boundaries", () => {
    const result = mutate(
      { "src/features/reports/index.ts": 'import { createInvoiceBook } from "../invoices/model/book";\nexport const book = createInvoiceBook();\n' },
      () => npm("boundaries"),
    );
    assert.equal(result.status, 1);
    assert.match(result.out, /no-cross-feature-imports/);
  });

  it("type-only feature edges, undeclared imports and dev tools in runtime code fail boundaries", () => {
    const file = "src/features/reports/index.ts";
    for (const [code, rule] of [
      ['import type { InvoiceBook } from "../invoices/model/book"; export type Book = InvoiceBook;', /no-cross-feature-imports/],
      ['import { green } from "picocolors"; export const text = green("saved");', /declare-direct-imports/],
      ['import { expect } from "vitest"; export const check = expect;', /no-dev-packages-at-runtime/],
    ]) {
      const result = mutate({ [file]: code }, () => npm("boundaries"));
      assert.equal(result.status, 1, result.out);
      assert.match(result.out, rule);
    }
    const types = mutate({ [file]: 'import type { Test } from "vitest"; export type Example = Test;' }, () => npm("boundaries"));
    assert.equal(types.status, 0, types.out);
  });

  it("an unapproved dependency fails check-deps", () => {
    const pkg = JSON.parse(read("package.json"));
    const result = mutate(
      { "package.json": JSON.stringify({ ...pkg, dependencies: { "left-pad": "1.3.0" } }) },
      () => npm("check:deps"),
    );
    assert.equal(result.status, 1);
    assert.match(result.out, /left-pad \(dependencies\) - no dep approval/);
  });

  it("a renamed failing flow cannot borrow a passing smoke marker", SLOW, () => {
    const renamed = fx.SMOKE.replace("[invoices:save-invoice]", "[invoices:save-invoice] [invoices:reject-duplicate]")
      .replace("@smoke [invoices:reject-duplicate]", "[invoices:reject-duplicate]");
    const result = mutate({
      [ui]: fx.UI.replace("Invoice number already exists", "Saved"),
      "e2e/invoices.spec.ts": renamed,
    }, () => ({
      smoke: npm("check:feature-map", "--", "--run", "smoke"),
      risk: JSON.parse(tool("check-risk.mjs", root, "--json").out).risk,
    }));
    assert.equal(result.smoke.status, 1, result.smoke.out);
    assert.match(result.smoke.out, /exactly one mapped/);
    assert.notEqual(result.risk, "low");
  });

  it("a mapped flow without a passing smoke case fails smoke evidence", SLOW, () => {
    const smoke = fx.SMOKE.replace(/\ntest\("@smoke \[invoices:reject-duplicate\][\s\S]*$/, "\n");
    const result = mutate({ "e2e/invoices.spec.ts": smoke }, () => npm("check:feature-map", "--", "--run", "smoke"));
    assert.equal(result.status, 1);
    assert.match(result.out, /\[invoices:reject-duplicate\]: no passing @smoke case/);
  });

  it("the merge gate blocks a criterion without proof and a plan-required change without a plan", () => {
    const result = mutate({ "src/features/invoices/model/invoice.schema.ts": "export const fields = [\"number\", \"amount\"] as const;\n" }, () =>
      gate(fx.prBody({ criteria: ["AC1 a duplicate is rejected"] })),
    );
    assert.equal(result.decision, "blocked");
    assert.ok(result.blocked.some((reason) => /criterion without proof/.test(reason)));
    assert.ok(result.blocked.some((reason) => /plan required/.test(reason)));
  });
});

describe("rules and tool messages agree", { concurrency: false }, () => {
  it("platform code has a permitted way to wait before a retry", () => {
    const platform = "src/platform/http/index.ts";
    const viaTimer = mutate(
      { [platform]: "export function backoff(ms: number): Promise<void> {\n  return new Promise((resolve) => setTimeout(resolve, ms));\n}\n" },
      () => sh(join(root, "node_modules/.bin/eslint"), [platform]),
    );
    const viaShared = mutate(
      {
        "src/shared/delay/index.ts": "export function delay(ms: number): Promise<void> {\n  return new Promise((resolve) => setTimeout(resolve, ms));\n}\n",
        [platform]: 'import { delay } from "../../shared/delay";\nexport const backoff = (ms: number): Promise<void> => delay(ms);\n',
      },
      () => npm("boundaries"),
    );
    assert.ok(
      viaTimer.status === 0 || viaShared.status === 0,
      "Lint bans timers in src/platform/ and says 'use the wrapper in src/shared/', but platform-is-leaf forbids importing src/shared/.\n" +
        `timer in platform:\n${viaTimer.out.trim()}\nshared import:\n${viaShared.out.trim()}`,
    );
  });

  it("ratchet and drift guidance does not tell the agent to split code to satisfy a metric", () => {
    const complex = "export function category(amount: number): string {\n  if (amount < 0) return \"refund\";\n  if (amount === 0) return \"empty\";\n  if (amount < 10) return \"small\";\n  if (amount < 100) return \"medium\";\n  if (amount < 1000) return \"large\";\n  return \"huge\";\n}\n";
    const result = mutate(
      {
        "src/features/invoices/model/category.ts": complex,
        "src/features/invoices/category.test.ts": 'import { expect, it } from "vitest";\nimport { category } from "./model/category";\nit("labels amounts", () => {\n  expect(category(5)).toBe("small");\n});\n',
      },
      () => ({ lint: sh(join(root, "node_modules/.bin/eslint"), ["src"]), quality: npm("check:quality") }),
    );
    assert.equal(result.lint.status, 0, `complexity 6 is within the documented lint limit of 10:\n${result.lint.out}`);
    assert.equal(result.quality.status, 1);
    assert.doesNotMatch(
      result.quality.out,
      /split the listed|extract the listed/,
      "AGENTS.md: \"Don't split logic to satisfy a metric\"; the ratchet tells the agent to split. Output:\n" + result.quality.out.trim(),
    );
  });
});

describe("adopting no-slop in a non-UI npm workspace", () => {
  it("checks an existing member and runs the root TypeScript build without browser tools", SLOW, (context) => {
    const dir = mkdtempSync(join(tmpdir(), "no-slop-library-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    const run = (cmd, ...args) => {
      const result = sh(cmd, args, { cwd: dir });
      assert.equal(result.status, 0, result.out);
      return result.out;
    };
    const put = (path, text) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    const get = (path) => readFileSync(join(dir, path), "utf8");
    const pkg = { name: "numbers", private: true, type: "module", workspaces: ["packages/*"] };
    const member = { name: "double", private: true, type: "module", scripts: { verify: "node --test double.check.js" } };
    run("git", "init", "-qb", "main");
    run("git", "config", "user.name", "workflow");
    run("git", "config", "user.email", "workflow@example.invalid");
    put("package.json", JSON.stringify(pkg));
    put("packages/double/package.json", JSON.stringify(member));
    put("packages/double/double.check.js", 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("double", () => assert.equal(2 * 2, 4));\n');
    run("git", "add", ".");
    run("git", "commit", "-qm", "existing workspace");
    run("git", "checkout", "-qb", "adopt");
    run(process.execPath, join(skill, "scripts/init.mjs"), dir, "--no-ui");
    assert.deepEqual(JSON.parse(get("packages/double/package.json")), member);
    put("packages/double/docs/deps.md", get("docs/deps.md"));
    pkg.scripts = JSON.parse(get("package.scripts.json")).scripts;
    put("package.json", JSON.stringify(pkg));
    rmSync(join(dir, "package.scripts.json"));
    assert.match(get("tsconfig.json"), /NodeNext/);
    const tools = Object.entries(fx.TOOLCHAIN).filter(([name]) => !["vite", "@playwright/test"].includes(name));
    run("npm", "install", "--no-audit", "--no-fund", "--save-dev", "--save-exact", ...tools.map(([name, [version]]) => name + "@" + version));
    put("docs/deps.md", get("docs/deps.md") + tools.map(([name, [v, scope]]) => `| ${name} | dev | ${v} | ${scope} | approved 2026-12-13 #1 |`).join("\n") + "\n");
    put(".github/CODEOWNERS", get(".github/CODEOWNERS").replaceAll("OWNER", "@example"));
    run("npm", "run", "verify:setup");
    put("src/index.ts", 'export { add } from "./features/add/index.js";\n');
    put("src/features/add/index.ts", "export const add = (a: number, b: number): number => a + b;");
    put("src/features/add/add.test.ts", 'import { it, expect } from "vitest";\nimport { add } from "./index.js";\nit("adds signed integers", () => { expect(add(-1, 2)).toBe(1); });');
    put("src/features/add/FEATURE.md", "Purpose: add two integers\n## Flows\n- none\n");
    put("docs/feature-map.md", get("docs/feature-map.md") + "| add | src/features/add | none | none |\n");
    run("./node_modules/.bin/prettier", "--write", "package.json", "packages", "tsconfig.json", "src");
    run(process.execPath, "tools/no-slop/check-quality.mjs", "--write");
    if (gitleaks || process.env.CI) run("npm", "run", "doctor");
    const output = run("npm", "run", gitleaks ? "verify" : "verify:fast");
    assert.match(output, /node --test double.check.js/);
    assert.doesNotMatch(output, /skipping running files/);
    run("npm", "run", "build");
    run("npm", "run", "test:built");
    run(process.execPath, "--input-type=module", "-e", 'import { add } from "./dist/index.js"; if(add(3,4)!==7)process.exit(1)');
    assert.throws(() => get("dist/features/add/add.test.js"), /ENOENT/);
    put("src/index.ts", 'export { add } from "./features/add";');
    const broken = sh("npm", ["run", "build"], { cwd: dir });
    assert.notEqual(broken.status, 0);
    assert.match(broken.out, /TS283[45]/);
    put("src/index.ts", 'export { add } from "./features/add/index.js";\n');
    assert.match(run("npm", "run", "check:feature-map", "--", "--run", "smoke"), /not applicable/);
    put("packages/double/src/helper.ts", 'import { green } from "picocolors"; export const label = green("ok");');
    const transitive = sh("npm", ["run", "boundaries"], { cwd: dir });
    assert.equal(transitive.status, 1, transitive.out);
    assert.match(transitive.out, /declare-direct-imports/);
    rmSync(join(dir, "packages/double/src"), { recursive: true });
    put("packages/double/double.check.js", get("packages/double/double.check.js").replace("2 * 2", "2 * 3"));
    const failed = sh("npm", ["run", "verify:fast"], { cwd: dir });
    assert.equal(failed.status, 1, failed.out);
    assert.match(failed.out, /6 !== 4/);
  });
});

describe("workspace-only adoption", () => {
  it("checks all 20 members, including the last failure and package-private imports", SLOW, (context) => {
    const dir = mkdtempSync(join(tmpdir(), "no-slop-members-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    function put(path, value) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n");
    }
    const run = (cmd, ...args) => {
      const result = sh(cmd, args, { cwd: dir });
      assert.equal(result.status, 0, result.out);
      return result.out;
    };
    const pkg = { name: "group", private: true, workspaces: ["packages/*"] };
    run("git", "init", "-qb", "main");
    run("git", "config", "user.email", "workflow@example.invalid");
    run("git", "config", "user.name", "workflow");
    put("package.json", pkg);
    run(process.execPath, join(skill, "scripts/init.mjs"), dir, "--workspace-root");
    const empty = readFileSync(join(dir, "docs/deps.md"), "utf8");
    for (let i = 0; i < 20; i++) {
      const name = "member-" + String(i).padStart(2, "0");
      const folder = "packages/" + name;
      put(folder + "/package.json", { name, private: true, scripts: { verify: "node --test check.cjs" } });
      put(folder + "/docs/deps.md", empty);
      put(folder + "/check.cjs", `require("node:test")("checked ${name}", () => require("node:assert/strict").equal(${i} + 1, ${i + 1}));`);
    }
    const tools = Object.entries(fx.TOOLCHAIN).filter(([name]) => !["vite", "vitest", "@playwright/test"].includes(name));
    pkg.scripts = JSON.parse(readFileSync(join(dir, "package.scripts.json"), "utf8")).scripts;
    put("package.json", pkg);
    rmSync(join(dir, "package.scripts.json"));
    run("npm", "install", "--save-dev", "--save-exact", "--no-audit", "--no-fund", ...tools.map(([name, [version]]) => name + "@" + version));
    put("docs/deps.md", empty + tools.map(([name, [version, use]]) => `| ${name} | dev | ${version} | ${use} | approved 2026-12-13 #1 |`).join("\n") + "\n");
    put("packages/member-00/src/index.ts", "export const price = 2;");
    put("packages/member-19/src/index.ts", "export const amount = 3;");
    put(".github/CODEOWNERS", readFileSync(join(dir, ".github/CODEOWNERS"), "utf8").replaceAll("OWNER", "@example"));
    run("./node_modules/.bin/prettier", "--write", "packages", "package.json");
    run("git", "add", ".");
    run("git", "commit", "-qm", "adopt workspace profile");
    if (gitleaks || process.env.CI) run("npm", "run", "doctor");
    const output = run("npm", "run", gitleaks ? "verify" : "verify:fast");
    for (let i = 0; i < 20; i++) assert.ok(output.includes("checked member-" + String(i).padStart(2, "0")), output);
    put("packages/member-19/check.cjs", 'throw new Error("last member failed");');
    const failure = sh("npm", ["run", "verify:fast"], { cwd: dir });
    assert.equal(failure.status, 1, failure.out);
    assert.match(failure.out, /last member failed/);
    put("packages/member-19/src/index.ts", 'export { price } from "../../member-00/src/index";');
    const edge = sh("npm", ["run", "boundaries"], { cwd: dir });
    assert.equal(edge.status, 1, edge.out);
    assert.match(edge.out, /no-private-workspace-imports/);
  });
});
