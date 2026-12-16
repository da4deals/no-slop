import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const init = fileURLToPath(new URL("../scripts/init.mjs", import.meta.url));
const unitFile = "src/features/invoices/invoices.test.ts";

function project(context, flow = "save") {
  const root = mkdtempSync(join(tmpdir(), "no-slop-proof-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync(process.execPath, [init, root]);
  const write = (file, text) => writeFileSync(join(root, file), text);
  const { scripts } = JSON.parse(readFileSync(join(root, "package.scripts.json"), "utf8"));
  scripts.test = "node runner.mjs";
  scripts.e2e = "node runner.mjs";
  write("package.json", JSON.stringify({ private: true, scripts }));
  write("runner.mjs", `
    import { readFileSync, writeFileSync } from "node:fs";
    const { report, code } = JSON.parse(readFileSync("run.json", "utf8"));
    const prefix = "--outputFile=";
    const file = process.argv.find(arg => arg.startsWith(prefix))?.slice(prefix.length) ?? process.env.PLAYWRIGHT_JSON_OUTPUT_FILE;
    if (report?.suites?.length && report.suites[0].suites) {
      for (const spec of report.suites[0].suites[0].specs) {
        const result = spec.tests[0].results[0];
        if (result.attachments) continue;
        writeFileSync("outcome.png", "fixture");
        result.attachments = [
          { name: "no-slop", contentType: "application/json", body: Buffer.from(JSON.stringify({run: process.env.NO_SLOP_RUN, origin:"http://localhost:4173"})).toString("base64") },
          { name: "outcome", contentType: "image/png", path: "outcome.png" },
        ];
      }
    }
    if (report) writeFileSync(file, JSON.stringify(report));
    process.exitCode = code;
  `);
  mkdirSync(join(root, "src/features/invoices"));
  write("docs/feature-map.md", `| invoices | src/features/invoices | none | ${flow} |\n`);
  const description = flow === "none" ? "none" : `${flow}: save an invoice`;
  write("src/features/invoices/FEATURE.md", `Purpose: save invoices\n## Flows\n- ${description}\n`);
  write(unitFile, "test('saves invoices', () => expect(save(4)).toBe(4));\n");
  function run(suite, report, code = 0) {
    write("run.json", JSON.stringify({ report, code }));
    const result = spawnSync(process.execPath, ["tools/no-slop/check-feature-map.mjs", ".", "--run", suite], { cwd: root, encoding: "utf8" });
    return { code: result.status, output: result.stdout + result.stderr };
  }
  return { root, run, write, scripts };
}

function unit(name, status = "passed") {
  return { success: true, testResults: [{ name, status: "passed", assertionResults: [{ status }] }] };
}

function smoke(title, status = "passed") {
  const results = [{ status }];
  const spec = { file: "e2e/invoices.spec.ts", title, tests: [{ expectedStatus: "passed", status: "expected", results }] };
  return { errors: [], suites: [{ specs: [], suites: [{ specs: [spec] }] }] };
}

test("unit verification needs a fresh passing case in the mapped file", (context) => {
  const { root, run, write } = project(context);
  const passing = unit(join(root, unitFile));
  const result = run("unit", passing);
  assert.equal(result.code, 0, result.output);
  assert.notEqual(run("unit", null).code, 0);
  assert.notEqual(run("unit", passing, 1).code, 0);
  mkdirSync(join(root, "other"));
  write("other/invoices.test.ts", "test('other outcome', () => {});");
  for (const report of [unit("other/invoices.test.ts"), unit(unitFile, "pending"), { success: true, testResults: [] }]) {
    const failed = run("unit", report);
    assert.equal(failed.code, 1, failed.output);
    assert.match(failed.output, /invoices/);
  }
});

test("installed verify runs both evidence checks; setup alone requires neither product suite", (context) => {
  const { root, scripts, write } = project(context);
  mkdirSync(join(root, "e2e"));
  write("e2e/invoices.spec.ts", "test()");
  for (const command of ["typecheck", "lint", "boundaries", "check:deps", "check:tests", "check:quality", "test:tools", "format:check", "build", "security"]) {
    scripts[command] = "node --version";
  }
  write("package.json", JSON.stringify({ private: true, scripts }));
  const run = (command) => spawnSync("npm", ["run", command], { cwd: root, encoding: "utf8" });
  assert.equal(run("verify:setup").status, 0);
  write("run.json", JSON.stringify({ report: unit(unitFile) }));
  const missingSmoke = run("verify");
  assert.notEqual(missingSmoke.status, 0);
  assert.match(missingSmoke.stdout, /--run smoke/);
  write("run.json", JSON.stringify({ report: { ...unit(unitFile), ...smoke("@smoke [invoices:save]") } }));
  const complete = run("verify");
  assert.equal(complete.status, 0, complete.stdout + complete.stderr);
});

test("smoke verification matches exact feature and flow, not a similar title or skipped case", (context) => {
  const { root, run, write } = project(context);
  mkdirSync(join(root, "e2e"));
  write("e2e/invoices.spec.ts", "test()");
  const title = "@smoke [invoices:save] keeps the amount";
  const result = run("smoke", smoke(title));
  assert.equal(result.code, 0, result.output);
  const missing = smoke(title);
  missing.suites[0].suites[0].specs[0].tests[0].results[0].attachments = [];
  const outside = smoke(title);
  outside.suites[0].suites[0].specs[0].file = "runner.mjs";
  for (const report of [missing, outside, smoke("@smoke [quotes:save]"), smoke("@smoke [invoices:save-as]"), smoke(title, "skipped"), { suites: [], errors: [] }]) {
    const failed = run("smoke", report);
    assert.equal(failed.code, 1, failed.output);
    assert.match(failed.output, /invoices:save/);
  }
});

test("a declared screen cannot opt out of smoke verification by listing no flows", (context) => {
  const { run, write } = project(context, "none");
  write("docs/feature-map.md", "| invoices | src/features/invoices | Invoices | none |\n");
  const result = run("smoke", null);
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /invoices:.*screen.*flow/i);
});

test("non-UI projects report smoke as inapplicable but still run existing browser suites", (context) => {
  const { root, run, write } = project(context, "none");
  const result = run("smoke", null);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /not applicable/i);
  mkdirSync(join(root, "e2e"));
  write("e2e/extra.spec.ts", "test('@smoke existing flow', () => {});");
  assert.notEqual(run("smoke", null).code, 0);
});

test("one successful test cannot stand in for two mapped flows or a missing browser observation", (t) => {
  const { run, write } = project(t);
  write("docs/feature-map.md", "| invoices | src/features/invoices | list | save, reject |\n");
  write("src/features/invoices/FEATURE.md", "Purpose: invoices\n## Flows\n- save: save\n- reject: conflict\n");
  const both = smoke("@smoke [invoices:save] [invoices:reject] lists the saved amount");
  const result = run("smoke", both);
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /exactly one/);
});
