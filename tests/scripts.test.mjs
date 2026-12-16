import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { globToRegExp, parseArtifacts } from "../scripts/lib.mjs";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const policy = join(scripts, "..", "templates", "docs", "merge-policy.json");

function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), "no-slop-"));
  const sh = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  sh("init", "-q", "-b", "main");
  sh("config", "user.email", "t@t");
  sh("config", "user.name", "t");
  mkdirSync(join(dir, "docs"));
  copyFileSync(policy, join(dir, "docs", "merge-policy.json"));
  write(dir, { "src/features/a/a.test.ts": "it('x', () => { expect(1).toBe(1) })\n", ...files });
  sh("add", "-A");
  sh("commit", "-qm", "init");
  sh("checkout", "-qb", "work");
  return dir;
}

function write(dir, files) {
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
}

const run = (script, dir, ...args) => spawnSync("node", [join(scripts, script), dir, ...args], { encoding: "utf8" });
const risk = (dir) => JSON.parse(run("check-risk.mjs", dir, "--json").stdout).risk;

const body = (criteria, extra = {}) => {
  const f = { plan: "none", ran: "npm run verify → green", files: "none", "tests added": "none", "tests changed": "none", deps: "none", "new checks": "none", unverified: "none", ...extra };
  return ["## Artifacts", "- criteria:", ...criteria.map((c) => `  - ${c}`), ...Object.entries(f).map(([k, v]) => `- ${k}: ${v}`)].join("\n");
};

function gate(dir, text, verify = "passed") {
  const file = join(dir, "..", `${Math.random()}.md`);
  writeFileSync(file, text);
  const r = run("merge-gate.mjs", dir, "--body", file, "--verify", verify, "--json");
  if (!r.stdout) throw new Error(r.stderr);
  return { code: r.status, ...JSON.parse(r.stdout) };
}

test("init installs the portable constitution and flags divergent instructions without replacing them", (context) => {
  const dir = mkdtempSync(join(tmpdir(), "no-slop-init-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const installed = join(dir, "AGENTS.md");
  const original = readFileSync(join(scripts, "..", "templates", "AGENTS.md"), "utf8");
  const first = run("init.mjs", dir);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(readFileSync(installed, "utf8"), original);
  const repeat = run("init.mjs", dir);
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(repeat.stderr, "");

  const custom = "Owner instruction: preserve the existing public API.\n";
  writeFileSync(installed, custom);
  const update = run("init.mjs", dir);
  assert.equal(update.status, 0, update.stderr);
  assert.equal(readFileSync(installed, "utf8"), custom);
  assert.match(update.stderr, /AGENTS\.md/);
});

test("init warns without trying to read a directory named AGENTS.md", (context) => {
  const dir = mkdtempSync(join(tmpdir(), "no-slop-init-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "AGENTS.md"));
  const result = run("init.mjs", dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /AGENTS\.md/);
});

test("globToRegExp", () => {
  assert.ok(globToRegExp("src/features/**").test("src/features/a/b.ts"));
  assert.ok(globToRegExp("**/auth/**").test("src/features/auth/x.ts"));
  assert.ok(globToRegExp("tsconfig*.json").test("tsconfig.strict.json"));
  assert.ok(!globToRegExp("src/*.ts").test("src/a/b.ts"));
});

test("parseArtifacts reads fields and sub-bullets", () => {
  const { fields, error } = parseArtifacts(body(["AC1 x → test a"]));
  assert.equal(error, undefined);
  assert.deepEqual(fields.criteria, ["AC1 x → test a"]);
  assert.match(parseArtifacts("## Artifacts\n- ran: x").error, /missing fields/);
  assert.equal(parseArtifacts("nothing").error, "no Artifacts block");
});

test("risk: feature-only change is low", () => {
  const dir = repo({});
  write(dir, { "src/features/a/model/x.ts": "export const x = 1;\n" });
  assert.equal(risk(dir), "low");
});

test("risk: shared/ is medium, two features are medium", () => {
  const dir = repo({});
  write(dir, { "src/shared/x.ts": "export const x = 1;\n" });
  assert.equal(risk(dir), "medium");
  const dir2 = repo({});
  write(dir2, { "src/features/a/x.ts": "1\n", "src/features/b/x.ts": "1\n" });
  assert.equal(risk(dir2), "medium");
});

test("risk: auth path, lint config, changed assertion are high", () => {
  const dir = repo({});
  write(dir, { "src/features/auth/x.ts": "1\n" });
  assert.equal(risk(dir), "high");
  const dir2 = repo({});
  write(dir2, { "eslint.config.mjs": "export default [];\n" });
  assert.equal(risk(dir2), "high");
  const dir3 = repo({});
  write(dir3, { "src/features/a/a.test.ts": "it('x', () => { expect(1).toBe(2) })\n" });
  assert.equal(risk(dir3), "high");
});

test("merge-gate: blocked on failed verify, missing block, criterion without proof", () => {
  const dir = repo({});
  assert.equal(gate(dir, body(["AC1 x → t"]), "failed").decision, "blocked");
  assert.equal(gate(dir, "no artifacts").code, 1);
  assert.equal(gate(dir, body(["AC1 x → unverified"])).decision, "blocked");
  assert.equal(gate(dir, body(["AC1 x"])).decision, "blocked");
  assert.equal(gate(dir, body(["AC1 <criterion> → <proof: test name>"])).decision, "blocked");
  assert.equal(gate(dir, body(["AC1 x → t"], { ran: "none" })).decision, "blocked");
});

test("merge-gate: stage decides low-risk outcome; missing evidence blocks", () => {
  const dir = repo({});
  write(dir, { "src/features/a/x.ts": "1\n" });
  assert.equal(gate(dir, body(["AC1 x → t"])).decision, "human-review");
  write(dir, { "docs/merge-policy.json": JSON.stringify({ ...JSON.parse(readFileSync(policy)), stage: "merge" }) });
  execFileSync("git", ["commit", "-qam", "stage"], { cwd: dir });
  execFileSync("git", ["checkout", "-q", "main"], { cwd: dir });
  execFileSync("git", ["merge", "-q", "work"], { cwd: dir });
  execFileSync("git", ["checkout", "-q", "work"], { cwd: dir });
  assert.equal(gate(dir, body(["AC1 x → t"])).decision, "auto-merge");
  assert.equal(gate(dir, body(["AC1 x → t"], { unverified: "e2e: no browser" })).decision, "blocked");
});

test("check-drift finds duplicated blocks and near-limit files", () => {
  const dir = repo({});
  const block = Array.from({ length: 10 }, (_, i) => `const v${i} = compute(${i}) + offset;`).join("\n");
  write(dir, { "src/features/a/x.ts": block, "src/features/b/y.ts": block, "src/features/c/z.ts": "let a = 1;\n".repeat(250) });
  const r = run("check-drift.mjs", dir, "--json");
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.duplicates.length >= 1, true);
  assert.deepEqual(out.large.map((l) => l.file), ["src/features/c/z.ts"]);
});

test("check-tests still detects a removed test", () => {
  const dir = repo({});
  write(dir, { "src/features/a/a.test.ts": "\n" });
  assert.equal(run("check-tests.mjs", dir).status, 1);
});

test("check-tests: adding a test elsewhere cannot hide a lost case", () => {
  const dir = repo({});
  write(dir, {
    "src/features/a/a.test.ts": "\n",
    "src/features/a/other.test.ts": "test('unrelated', () => {})\n",
  });
  const result = run("check-tests.mjs", dir);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /a\.test\.ts.*1 -> 0/);
});

test("check-tests: a retirement record in the branch or base cannot authorize deletion", (context) => {
  const record = { "docs/decisions/045-retire.md": "Status: accepted\nOwner approval: #42\nRemove src/features/a/a.test.ts\n" };
  for (const atBase of [true, false]) {
    const dir = repo(atBase ? record : {});
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    if (!atBase) write(dir, record);
    rmSync(join(dir, "src/features/a/a.test.ts"));
    const result = run("check-tests.mjs", dir);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /test file deleted: src\/features\/a\/a.test.ts/);
  }
});

test("merge-gate: a branch cannot loosen its own policy", () => {
  const dir = repo({});
  write(dir, { "docs/merge-policy.json": JSON.stringify({ ...JSON.parse(readFileSync(policy)), stage: "merge", high: [], medium: [], low: ["**"] }) });
  const r = gate(dir, body(["AC1 x → t"]));
  assert.equal(r.decision, "human-review");
  assert.equal(r.risk, "high");
});

test("check-risk reports added, deleted and plan-required files", () => {
  const dir = repo({ "src/features/a/x.ts": "1\n2\n3\n" });
  write(dir, { "src/features/a/x.ts": "1\n", "db/migrations/001.sql": "create table t (id int);\n" });
  const out = JSON.parse(run("check-risk.mjs", dir, "--json").stdout);
  assert.equal(out.deleted, 2);
  assert.deepEqual(out.planFiles, ["db/migrations/001.sql"]);
});

test("merge-gate: plan-required change needs a plan; a new plan needs a human", () => {
  const dir = repo({ "docs/decisions/001-db.md": "Status: accepted\nOwner approval: 2026-10-10 #42\nApproved paths: src/platform/http/index.ts\n" });
  write(dir, { "src/platform/http/index.ts": "export const get = 1;\n" });
  assert.match(gate(dir, body(["AC1 x → t"])).blocked.join(), /plan required/);
  assert.match(gate(dir, body(["AC1 x → t"], { plan: "docs/decisions/009-x.md" })).blocked.join(), /not found/);
  const approved = gate(dir, body(["AC1 x → t"], { plan: "docs/decisions/001-db.md" }));
  assert.deepEqual(approved.blocked, []);
  assert.match(approved.human.join(), /confirm.*approval/);
  write(dir, { "docs/decisions/002-http.md": "Status: accepted\nOwner approval: 2026-10-11 #43\nApproved paths: src/platform/http/index.ts\n" });
  const fresh = gate(dir, body(["AC1 x → t"], { plan: "docs/decisions/002-http.md" }));
  assert.match(fresh.human.join("\n"), /^plan: .*prior owner approval/m);
});

function qualityRepo(files) {
  const dir = repo(files);
  symlinkSync(join(scripts, "..", "node_modules"), join(dir, "node_modules"));
  writeFileSync(join(dir, "package.json"), "{}\n");
  return dir;
}
const quality = (dir, ...args) => run("check-quality.mjs", dir, ...args);
const complexFn = (name) => `export function ${name}(a: number, b: number): number {
  if (a > 1 && b > 1) return 1;
  if (a < 0 || b < 0) return 2;
  for (const x of [a, b]) if (x === 3) return x;
  return a > b ? a : b;
}
`;

test("check-quality: no baseline fails once code exists; --write creates it", () => {
  const dir = qualityRepo({});
  assert.equal(quality(dir).status, 0);
  write(dir, { "src/features/a/index.ts": "export const used = 1;\n", "src/app/main.ts": "import { used } from '../features/a';\nexport const x = used;\n" });
  assert.equal(quality(dir).status, 1);
  assert.equal(quality(dir, "--write").status, 0);
  assert.equal(quality(dir).status, 0);
});

test("check-quality: counts complex functions and unused exports, ignores tests", () => {
  const dir = qualityRepo({});
  write(dir, {
    "src/features/a/model/calc.ts": complexFn("score") + "export const dead = 1;\n",
    "src/features/a/index.ts": "export { score } from './model/calc';\n",
    "src/app/main.ts": "import { score } from '../features/a';\nexport const s = score(1, 2);\n",
    "src/features/a/a.test.ts": complexFn("helper"),
  });
  const out = JSON.parse(quality(dir, "--json").stdout);
  assert.equal(out.metrics.complexFunctions, 1);
  assert.deepEqual(out.details.unused.map((u) => u.name), ["dead"]);
});

test("check-quality: regression fails, deletion passes, a branch cannot loosen the baseline", () => {
  const dir = qualityRepo({
    "src/features/a/model/calc.ts": "export const dead = 1;\n",
    "docs/quality-baseline.json": JSON.stringify({ complexFunctions: 0, longFunctions: 0, unusedExports: 1, duplicateBlocks: 0 }),
  });
  write(dir, { "src/features/a/model/more.ts": complexFn("score") });
  assert.equal(quality(dir).status, 1);
  write(dir, { "docs/quality-baseline.json": JSON.stringify({ complexFunctions: 5, longFunctions: 0, unusedExports: 5, duplicateBlocks: 0 }) });
  assert.equal(quality(dir).status, 1);
  assert.equal(quality(dir, "--write").status, 1);
  write(dir, { "src/features/a/model/more.ts": "", "src/features/a/model/calc.ts": "" });
  assert.equal(quality(dir).status, 1);
  assert.equal(quality(dir, "--write").status, 0);
  assert.equal(quality(dir).status, 0);
});

test("test guard understands each tables, code comments, and removed rows", () => {
  const file = "src/features/a/a.test.ts";
  const dir = repo({});
  write(dir, { [file]: "it.each([0, 10, 100])('x %i', (amount) => { expect(amount).toBe(amount) })\n" });
  assert.equal(run("check-tests.mjs", dir).status, 0);
  write(dir, { [file]: "// it('x', () => {})\n" });
  assert.equal(run("check-tests.mjs", dir).status, 1);
  const table = repo({ [file]: "it.each([1,2,3])('x', f)" });
  write(table, { [file]: "it.each([1,3])('x', f)" });
  assert.equal(run("check-tests.mjs", table).status, 1);
});

test("renames retain old risk and plan paths and changed assertion evidence", () => {
  const original = "src/features/a/auth/key.schema.ts";
  const testFile = "src/features/a/old.test.ts";
  const contents = "it('x', () => {\n  const amount = save(42);\n  expect(amount).toBe(42);\n  expect(get(42)).toEqual(amount);\n});\n";
  const dir = repo({ [original]: "export const x = 1;\n", [testFile]: contents });
  const move = (a, b) => execFileSync("git", ["mv", a, b], { cwd: dir });
  move(original, "src/features/a/key.ts");
  move(testFile, "src/features/a/new.test.ts");
  write(dir, { "src/features/a/new.test.ts": contents.replace("toBe(42)", "toBeDefined()") });
  const result = JSON.parse(run("check-risk.mjs", dir, "--json").stdout);
  assert.equal(result.risk, "high");
  assert.deepEqual(result.planFiles, [original]);
  assert.match(result.reasons.join(), /assertions/);
});

test("gate rejects unknown policy stages and unrelated or pending plans", () => {
  const invalid = repo({ "docs/merge-policy.json": JSON.stringify({ ...JSON.parse(readFileSync(policy)), stage: "blocked" }) });
  assert.equal(run("check-risk.mjs", invalid).status, 2);
  const dir = repo({
    "AGENTS.md": "unrelated", "docs/decisions/001-db.md": "Status: proposed\nOwner approval: pending",
    "src/features/b/FEATURE.md": "Owner approval: 2026-01-01 #23",
  });
  write(dir, { "src/features/a/invoice.schema.ts": "export const x = 2;" });
  for (const plan of ["AGENTS.md", "docs/decisions/001-db.md", "src/features/b/FEATURE.md", "docs/../AGENTS.md"]) {
    assert.equal(gate(dir, body(["AC1 x → t"], { plan })).decision, "blocked", plan);
  }
  assert.equal(gate(dir, body(["AC1 x → t"]) + "\n- unverified: none").decision, "blocked");
});

test("quality checks a proposed baseline even when code still meets the base", () => {
  const path = "docs/quality-baseline.json";
  const base = { complexFunctions: 0, longFunctions: 0, unusedExports: 0, duplicateBlocks: 0 };
  const dir = qualityRepo({ [path]: JSON.stringify(base) });
  write(dir, { [path]: JSON.stringify({ ...base, longFunctions: 999 }) });
  assert.equal(quality(dir).status, 1);
  rmSync(join(dir, path));
  assert.equal(quality(dir).status, 1);
});

test("the gate requires a new feature's own approval and a separate scoped decision for schemas", () => {
  const dir = repo({});
  const path = "src/features/add/FEATURE.md";
  const submit = (plan) => gate(dir, body(["AC1 x → addition passed"], { plan }));
  write(dir, { [path]: "Purpose: add\n" });
  assert.equal(submit("none").decision, "blocked");
  assert.equal(submit(path).decision, "blocked");
  write(dir, { [path]: "Purpose: add\nOwner approval: 2026-02-30 #5\n" });
  assert.equal(submit(path).decision, "blocked");
  write(dir, { [path]: "Purpose: add\nOwner approval: 2026-02-20 #5\n" });
  assert.equal(submit(path).decision, "human-review");
  write(dir, { "src/features/add/value.schema.ts": "export type Amount = number;" });
  assert.equal(submit(path).decision, "blocked");
  write(dir, { "docs/decisions/004-storage.md": "Status: accepted\nOwner approval: 2026-02-22 #6\nApproved paths: src/features/add/value.schema.ts\n" });
  assert.equal(submit("docs/decisions/004-storage.md").decision, "human-review");
});

test("sensitive filenames and changes to existing test selection cannot look low risk", () => {
  for (const name of ["permissions.ts", "auth.ts", "payment-service.js", "session.ts"]) {
    const dir = repo({});
    write(dir, { ["src/features/a/" + name]: "export const allowed = true;" });
    assert.equal(risk(dir), "high", name);
  }
  const file = "e2e/a.spec.ts";
  const dir = repo({ [file]: 'test("@smoke [a:save]", save);' });
  write(dir, { [file]: 'test("[a:save]", save);' });
  assert.notEqual(risk(dir), "low");
});

test("the test guard checks actual syntax, including aliases, chains and conditional skips", () => {
  const dir = repo({});
  const file = "src/features/a/extra.test.ts";
  const check = (code) => {
    write(dir, { [file]: code });
    return run("check-tests.mjs", dir);
  };
  assert.equal(check('// it.skip("old")\nit("documents test.only", f);').status, 0);
  for (const code of [
    'import {test as scenario} from "vitest"; scenario.skip("hidden", f);',
    'test.describe.only("one", f);', 'it["skip"]("gone", f);', 'test.fixme("later", f);',
    'it.skipIf(true)("never", f);', 'test.fails("ignored", f);', 'test.concurrent.only("one", f);',
  ]) {
    assert.match(check(code).stdout, /skip\/only added/, code);
  }
});
