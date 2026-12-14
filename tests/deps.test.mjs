import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const init = fileURLToPath(new URL("../scripts/init.mjs", import.meta.url));
const approval = "approved 2026-01-12 #42";
const row = `| ledger | dep | 1.2.3 | invoice totals | ${approval} |`;
const manifest = { dependencies: { ledger: "1.2.3" } };

function project(context) {
  const root = mkdtempSync(join(tmpdir(), "no-slop-deps-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const install = () => execFileSync(process.execPath, [init, root]);
  install();
  const register = join(root, "docs/deps.md");
  const template = readFileSync(register, "utf8");
  function check(packages, text = template) {
    writeFileSync(join(root, "package.json"), JSON.stringify(packages));
    writeFileSync(register, text);
    const result = spawnSync(process.execPath, [join(root, "tools/no-slop/check-deps.mjs"), root], { encoding: "utf8" });
    return { code: result.status, output: result.stdout + result.stderr };
  }
  return { check, template, register, install };
}

test("a fresh register grants no approvals, including for suggested tools", (context) => {
  const { check } = project(context);
  assert.equal(check({}).code, 0);
  const result = check({ devDependencies: { typescript: "5.1.0" } });
  assert.equal(result.code, 1);
  assert.match(result.output, /typescript.*devDependencies/);
});

test("each declaration needs its own approved category and exact version", (context) => {
  const { check, template } = project(context);
  const packages = {
    ...manifest,
    devDependencies: { "@tools/check": "2.0.0-rc.1" },
    optionalDependencies: { native: "0.8.0" },
    peerDependencies: { "@tools/check": "2.0.0-rc.1" },
  };
  const rows = [
    row,
    `| @tools/check | dev | 2.0.0-rc.1 | test runner | ${approval} |`,
    `| native | optional | 0.8.0 | local rendering | approved 2026-01-15 docs/decisions/002-render.md |`,
    `| @tools/check | peer | 2.0.0-rc.1 | plugin host | approved 2026-01-12 https://example.org/42 |`,
  ];
  const text = template + rows.join("\n");
  const approved = check(packages, text);
  assert.equal(approved.code, 0, approved.output);
  for (const field of Object.keys(packages)) {
    const name = Object.keys(packages[field])[0];
    const changed = check({ ...packages, [field]: { [name]: "3.0.0" } }, text);
    assert.equal(changed.code, 1, field);
    assert.match(changed.output, /3\.0\.0/);
    assert.ok(changed.output.includes(field));
  }
  const missingPeer = check(packages, template + rows.slice(0, -1).join("\n"));
  assert.equal(missingPeer.code, 1);
  assert.match(missingPeer.output, /@tools\/check.*peerDependencies/);
  const moved = check(manifest, template + row.replace(" dep ", " dev "));
  assert.equal(moved.code, 1);
  assert.match(moved.output, /ledger.*dependencies/);
});

test("matching unpinned or invalid versions cannot authorize a package", (context) => {
  const { check, template } = project(context);
  for (const version of ["^1.2.3", "latest", "file:../ledger", "npm:other@1.2.3", "1.2", "01.2.3", "1.2.3-01"]) {
    const result = check({ dependencies: { ledger: version } }, template + row.replace("1.2.3", version));
    assert.equal(result.code, 1, version);
    assert.match(result.output, /exact version/i);
  }
});

test("missing evidence, ambiguous rows and stale approvals fail closed", (context) => {
  const { check, template } = project(context);
  for (const reference of ["", "pending", "no-slop template", "approved 2026-01-12", "approved 2026-02-30 #42"]) {
    const result = check(manifest, template + row.replace(approval, reference));
    assert.equal(result.code, 1, reference);
    assert.match(result.output, /approval/i);
  }
  assert.equal(check(manifest, template + row.replace("invoice totals", "")).code, 1);
  assert.equal(check(manifest, template + row.replace(" dep ", " other ")).code, 1);
  assert.equal(check(manifest, template + row + "\n" + row).code, 1);
  assert.equal(check({}, template + row).code, 1);
});

test("a historical example outside the approval table is not a live grant", (context) => {
  const { check, template } = project(context);
  const result = check(manifest, `${template}\nRetired example:\n\n${row}`);
  assert.equal(result.code, 1);
  assert.match(result.output, /ledger.*dependencies/);
});

test("malformed dependency sections are input errors, not empty projects", (context) => {
  const { check } = project(context);
  for (const invalid of [null, { dependencies: [] }, { devDependencies: null }, { peerDependencies: "invalid" }]) {
    const result = check(invalid);
    assert.equal(result.code, 2);
    assert.match(result.output, /package\.json/);
  }
});

test("the runtime limit cannot be omitted, duplicated or silently widened by malformed text", (context) => {
  const { check, template } = project(context);
  for (const limit of ["", "limit: 15\nlimit: 0", "limit: 15x", "limit: 0"]) {
    const result = check(manifest, template.replace("limit: 15", limit) + row);
    assert.equal(result.code, 1, limit);
    assert.match(result.output, /limit/);
  }
  const devOnly = template.replace("limit: 15", "limit: 0") + row.replace(" dep ", " dev ");
  assert.equal(check({ devDependencies: manifest.dependencies }, devOnly).code, 0);
});

test("legacy rows need explicit migration, not an automatic grant on reinstall", (context) => {
  const { check, register, install, template } = project(context);
  const legacy = "limit: 15\n| Package | Type | Why | Approved |\n| --- | --- | --- | --- |\n| ledger | dep | invoice totals | no-slop template |\n";
  const result = check(manifest, legacy);
  assert.equal(result.code, 1);
  assert.match(result.output, /migrat/i);
  install();
  assert.equal(readFileSync(register, "utf8"), legacy);
  assert.equal(check(manifest, template + row).code, 0);
});
