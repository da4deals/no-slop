import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

function project(context) {
  const root = mkdtempSync(join(tmpdir(), "no-slop-feature-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const init = fileURLToPath(new URL("../scripts/init.mjs", import.meta.url));
  execFileSync(process.execPath, [init, root]);
  const tools = join(root, "tools/no-slop");
  const check = () => spawnSync(process.execPath, [join(tools, "check-feature-map.mjs"), root], { encoding: "utf8" });
  const create = () => execFileSync(process.execPath, [join(tools, "new-feature.mjs"), "invoices", root]);
  return { check, create, tools, map: join(root, "docs/feature-map.md"), feature: join(root, "src/features/invoices") };
}

test("an empty project is valid, but scaffolding is not a completed feature", (context) => {
  const { check, create, tools, feature } = project(context);
  assert.equal(check().status, 0);
  create();
  assert.equal(existsSync(join(tools, "feature-template/__NAME__.test.ts")), false);
  assert.equal(existsSync(join(feature, "invoices.test.ts")), false);
  const result = check();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /FEATURE\.md/);
  assert.match(result.stdout, /invoices\.test/);
  assert.match(result.stdout, /screens.*flows/i);
});

test("the map requires one actual row, a matching contract and a colocated test", (context) => {
  const { check, create, map, feature } = project(context);
  create();
  const row = "| invoices | `src/features/invoices` | Invoices | save |";
  const header = readFileSync(map, "utf8").split("| invoices |")[0];
  const setRows = (rows) => writeFileSync(map, `${header}${rows}\n`);
  setRows(row);
  const spec = join(feature, "FEATURE.md");
  const testPath = join(feature, "invoices.test.ts");
  const contract = "# invoices\n\nPurpose: Save invoices\n\n## Flows\n- save: Submit → invoice is saved\n";
  writeFileSync(spec, contract);
  writeFileSync(testPath, "  \n");
  assert.equal(check().status, 1);
  writeFileSync(join(feature, "index.ts"), "export const save = (amount: number) => ({ amount });\n");
  writeFileSync(testPath, [
    "import { it, expect } from 'vitest';",
    "import { save } from './index';",
    "it('preserves the amount', () => expect(save(10).amount).toBe(10));",
  ].join("\n"));
  assert.equal(check().status, 0);
  setRows(`${row}\n${row}`);
  assert.match(check().stdout, /duplicate/i);
  setRows("See src/features/invoices for details.");
  assert.equal(check().status, 1);
  setRows(row.replace("save", "delete"));
  assert.equal(check().status, 1);
  setRows(row.replace("save", "save, delete"));
  writeFileSync(spec, contract.replace("- save:", "- delete: Remove → invoice is gone\n- save:"));
  assert.equal(check().status, 0);
  setRows(row.replace("Invoices | save", "none | none"));
  writeFileSync(spec, contract.replace("- save: Submit → invoice is saved", "- none"));
  assert.equal(check().status, 0);
  writeFileSync(spec, `${contract}- broken flow\n`);
  setRows(row);
  assert.equal(check().status, 1);
  rmSync(spec);
  assert.equal(check().status, 1);
  rmSync(feature, { recursive: true });
  assert.equal(check().status, 1);
});
