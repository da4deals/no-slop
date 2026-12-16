import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

function project(t, pkg = {}) {
  const root = mkdtempSync(join(tmpdir(), "no-slop-install-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const read = (p) => readFileSync(join(root, p), "utf8");
  const write = (p, content) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), typeof content === "string" ? content : JSON.stringify(content));
  };
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const commit = () => { git("add", "-A"); git("commit", "-qm", "fixture"); return git("rev-parse", "HEAD"); };
  const run = (tool, ...args) => spawnSync(process.execPath, [tool, ...args], {
    cwd: root, encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: join(root, ".git", "summary") },
  });
  git("init", "-qb", "main");
  git("config", "user.email", "review@example.invalid");
  git("config", "user.name", "test");
  write("package.json", { name: "example", private: true, ...pkg });
  const base = commit();
  git("checkout", "-qb", "adopt");
  const init = (...args) => run(fileURLToPath(new URL("../scripts/init.mjs", import.meta.url)), root, ...args);
  const tool = (name, ...args) => run("tools/no-slop/" + name + ".mjs", ...args);
  return { root, read, write, git, commit, base, init, tool };
}

test("doctor surfaces script collisions, incomplete Git ignores and owner setup without overwriting", (t) => {
  const p = project(t, { scripts: { test: "node --test" } });
  p.write(".gitignore", "node_modules/\n");
  assert.equal(p.init().status, 0);
  assert.equal(p.init().status, 0);
  assert.equal(JSON.parse(p.read("package.json")).scripts.test, "node --test");
  assert.equal(p.read(".gitignore"), "node_modules/\n");
  const result = p.tool("doctor", "--json");
  assert.equal(result.status, 1);
  const issues = JSON.parse(result.stdout).issues.join("\n");
  assert.match(JSON.parse(result.stdout).manual.join(), /test differs/);
  assert.match(issues, /artifacts/);
  assert.match(issues, /CODEOWNERS/);
  assert.match(p.read("playwright.config.ts"), /APP_URL/);
  assert.match(p.read("tools/no-slop/checklist.md"), /Day 0/);
});

test("non-UI setup omits Vite and browser requirements and keeps the smoke guard", (t) => {
  const p = project(t);
  assert.equal(p.init("--no-ui").status, 0);
  const { scripts } = JSON.parse(p.read("package.scripts.json"));
  assert.equal(scripts.e2e, undefined);
  assert.match(scripts.build, /tsc/);
  assert.match(scripts.verify, /--run smoke/);
  assert.doesNotMatch(p.tool("doctor", "--json").stdout, /playwright.config|@playwright\/test|vite build/);
});

test("workspaces need independent registers and verification", (t) => {
  const p = project(t, { workspaces: ["packages/*"] });
  p.write("packages/api/package.json", { name: "api", dependencies: { ledger: "1.2.3" } });
  assert.equal(p.init().status, 0);
  assert.match(p.tool("doctor").stdout, /packages\/api.*verify/);
  assert.notEqual(p.tool("check-deps").status, 0);
  p.write("packages/api/docs/deps.md", p.read("docs/deps.md"));
  assert.match(p.tool("check-deps").stdout, /ledger/);
  p.write("packages/api/docs/deps.md", p.read("docs/deps.md") + "| ledger | dep | 1.2.3 | totals | approved 2026-01-10 #1 |\n");
  assert.equal(p.tool("check-deps").status, 0);
  assert.match(JSON.parse(p.read("package.scripts.json")).scripts["verify:fast"], /--workspaces/);
});

test("bootstrap verifies setup and security once, product edits and later changes require full verification", (t) => {
  const p = project(t);
  assert.equal(p.init().status, 0);
  p.write("package.json", { scripts: { "verify:setup": "node --version", security: "node --version", verify: "node -e \"process.exit(1)\"" } });
  const installed = p.commit();
  const first = p.tool("ci-verify", "--base", p.base);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /verify:setup/);
  assert.match(first.stdout, /security/);
  assert.match(p.read(".git/summary"), /setup.*passed in/);
  p.write("src/app/main.ts", "export const x = 1;");
  p.commit();
  for (const base of [p.base, installed]) {
    const result = p.tool("ci-verify", "--base", base);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, /product/);
  }
});

test("metrics distinguish missing observations, aggregate reviewed outcomes and reject duplicates", (t) => {
  const p = project(t);
  p.init();
  const report = () => JSON.parse(p.tool("metrics", "--json").stdout);
  assert.equal(report().sampleSize, 0);
  assert.equal(report().meanVerifySeconds, null);
  const row = { pr: 9, stage: "block", escapedDefects: 1, falseBlocks: 0, reviewCorrections: 2, verifySeconds: 12 };
  const file = "docs/workflow-metrics.json";
  p.write(file, [row, { ...row, pr: 10, falseBlocks: 1, verifySeconds: 18 }]);
  assert.deepEqual(report(), {
    sampleSize: 2, escapedDefects: 2, falseBlocks: 1, reviewCorrections: 4,
    meanVerifySeconds: 15, stages: { block: 2, approve: 0, merge: 0 },
  });
  p.write(file, [row, row]);
  assert.equal(p.tool("metrics").status, 1);
  p.write(file, [{ ...row, escapedDefects: null }]);
  assert.equal(p.tool("metrics").status, 1);
});

test("the actual gate step uses the base checker and never auto-approves first adoption", (t) => {
  const p = project(t);
  p.init();
  const base = p.commit();
  const yaml = p.read(".github/workflows/verify.yml");
  const script = yaml.split("      - name: merge gate\n")[1].split("        run: |\n")[1].split("\n  publish:")[0];
  const dir = join(p.root, ".git");
  const gate = (sha, verify) => spawnSync("bash", ["-ec", script], {
    cwd: p.root, encoding: "utf8",
    env: { ...process.env, BASE_SHA: sha, VERIFY: verify, RUNNER_TEMP: dir, PR_BODY: "no evidence",
      GITHUB_OUTPUT: join(dir, "output"), GITHUB_STEP_SUMMARY: join(dir, "summary") },
  });
  const bootstrap = gate(p.base, "passed");
  assert.equal(bootstrap.status, 0, bootstrap.stderr);
  assert.equal(p.read(".git/output"), "decision=human-review\n");
  assert.notEqual(gate(p.base, "failed").status, 0);
  p.write("tools/no-slop/merge-gate.mjs", "process.exit(0)");
  p.commit();
  const result = gate(base, "passed");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /no Artifacts block/);
  assert.match(yaml, /commit_id="\$HEAD_SHA"/);
  assert.match(yaml, /--match-head-commit "\$HEAD_SHA"/);
});

test("upgrade previews distinguish local changes from missing files and never write", (t) => {
  const p = project(t);
  const preview = () => JSON.parse(p.init("--dry-run", "--json").stdout);
  assert.ok(preview().missing.includes("AGENTS.md"));
  assert.equal(p.git("status", "--porcelain"), "");
  assert.equal(p.init("--no-ui").status, 0);
  const manifest = JSON.parse(p.read("tools/no-slop/installation.json"));
  assert.equal(manifest.profile, "non-ui");
  assert.equal(manifest.format, 1);
  assert.deepEqual(preview().missing, []);
  p.write("AGENTS.md", "Local policy");
  rmSync(join(p.root, "tools/no-slop/doctor.mjs"));
  const before = p.git("status", "--porcelain", "-uall");
  const diff = preview();
  assert.ok(diff.local.includes("AGENTS.md"));
  assert.deepEqual(diff.missing, ["tools/no-slop/doctor.mjs"]);
  assert.equal(p.git("status", "--porcelain", "-uall"), before);
  assert.equal(p.init().status, 0);
  assert.equal(p.read("AGENTS.md"), "Local policy");
  assert.equal(p.tool("doctor", "--json").stdout.includes("playwright.config"), false);
});

test("workspace-only root verifies members without inventing root product tests", (t) => {
  const p = project(t, { workspaces: ["packages/*"] });
  p.write("packages/service/package.json", { name: "service", scripts: { verify: "node --version" } });
  assert.equal(p.init("--workspace-root").status, 0);
  const { scripts } = JSON.parse(p.read("package.scripts.json"));
  assert.ok(scripts["verify:fast"].includes("--workspaces"));
  assert.doesNotMatch(scripts["verify:fast"], /--run unit/);
  assert.match(scripts.verify, /security/);
  p.write("packages/service/docs/deps.md", p.read("docs/deps.md"));
  assert.equal(p.tool("check-deps").status, 0);
  p.write("src/features/hidden/index.ts", "export const x = 1;");
  assert.notEqual(p.tool("check-deps").status, 0);
});

test("first adoption includes existing member setup and local untracked code selects product verification", (t) => {
  const p = project(t, { workspaces: ["packages/*"] });
  p.write("packages/api/package.json", { name: "api" });
  const base = p.commit();
  p.init();
  p.write("packages/api/docs/deps.md", p.read("docs/deps.md"));
  p.write("packages/api/package.json", { name: "api", scripts: { verify: "node --version" } });
  p.write("package.json", { workspaces: ["packages/*"], scripts: { "verify:setup": "node --version", security: "node --version", verify: "node -e \"process.exit(1)\"" } });
  p.commit();
  const ci = () => p.tool("ci-verify", "--base", base);
  assert.match(ci().stdout, /mode: setup/);
  p.write("packages/api/src/edit.ts", "export const change = 1;");
  assert.match(ci().stdout, /mode: product/);
});

test("upgrade comparison separates clean upstream updates, conflicts and removed templates", (t) => {
  const p = project(t);
  p.init();
  const path = "tools/no-slop/installation.json";
  const previous = JSON.parse(p.read(path));
  previous.files["AGENTS.md"] = "old-template";
  previous.files["tools/removed.mjs"] = "retired";
  p.write("AGENTS.md", "local instructions");
  p.write("tools/no-slop/doctor.mjs", "old doctor");
  previous.files["tools/no-slop/doctor.mjs"] = createHash("sha256").update("old doctor").digest("hex");
  p.write(path, previous);
  const diff = JSON.parse(p.init("--dry-run", "--json").stdout);
  assert.deepEqual(diff.update, ["tools/no-slop/doctor.mjs"]);
  assert.deepEqual(diff.conflict, ["AGENTS.md"]);
  assert.deepEqual(diff.obsolete, ["tools/removed.mjs"]);
  assert.equal(p.read("tools/no-slop/doctor.mjs"), "old doctor");
  assert.equal(p.read("AGENTS.md"), "local instructions");
});

test("a custom Playwright configuration is preserved without a competing default", (t) => {
  const p = project(t);
  p.write("playwright.config.mjs", "export default {}");
  p.init();
  assert.equal(p.read("playwright.config.mjs"), "export default {}");
  assert.throws(() => p.read("playwright.config.ts"), /ENOENT/);
  assert.match(p.tool("doctor").stdout, /APP_URL/);
});
