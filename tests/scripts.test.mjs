import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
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
  const f = { ran: "npm run verify → green", files: "none", "tests added": "none", "tests changed": "none", deps: "none", "new checks": "none", unverified: "none", ...extra };
  return ["## Artifacts", "- criteria:", ...criteria.map((c) => `  - ${c}`), ...Object.entries(f).map(([k, v]) => `- ${k}: ${v}`)].join("\n");
};

function gate(dir, text, verify = "passed") {
  const file = join(dir, "..", `${Math.random()}.md`);
  writeFileSync(file, text);
  const r = run("merge-gate.mjs", dir, "--body", file, "--verify", verify, "--json");
  return { code: r.status, ...JSON.parse(r.stdout) };
}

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

test("merge-gate: stage decides low-risk outcome; open evidence needs a human", () => {
  const dir = repo({});
  write(dir, { "src/features/a/x.ts": "1\n" });
  assert.equal(gate(dir, body(["AC1 x → t"])).decision, "human-review");
  write(dir, { "docs/merge-policy.json": JSON.stringify({ stage: "merge" }) });
  execFileSync("git", ["commit", "-qam", "stage"], { cwd: dir });
  execFileSync("git", ["checkout", "-q", "main"], { cwd: dir });
  execFileSync("git", ["merge", "-q", "work"], { cwd: dir });
  execFileSync("git", ["checkout", "-q", "work"], { cwd: dir });
  assert.equal(gate(dir, body(["AC1 x → t"])).decision, "auto-merge");
  assert.equal(gate(dir, body(["AC1 x → t"], { unverified: "e2e: no browser" })).decision, "human-review");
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

test("merge-gate: a branch cannot loosen its own policy", () => {
  const dir = repo({});
  write(dir, { "docs/merge-policy.json": JSON.stringify({ stage: "merge", high: [], medium: [], low: ["**"] }) });
  const r = gate(dir, body(["AC1 x → t"]));
  assert.equal(r.decision, "human-review");
  assert.equal(r.risk, "high");
});
