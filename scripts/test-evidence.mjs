import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

function checkUnits(report, root, testFiles) {
  const problems = [];
  const passed = new Set();
  if (report.success !== true) problems.push("Vitest did not report success");
  for (const file of report.testResults) {
    const path = resolve(root, file.name);
    if (!existsSync(path)) {
      problems.push(`${file.name}: reported file not found`);
    } else if (file.status !== "passed" || !file.assertionResults.length || file.assertionResults.some((result) => result.status !== "passed")) {
      problems.push(`${file.name}: empty, failed or skipped cases`);
    } else {
      passed.add(realpathSync(path));
    }
  }
  if (!passed.size) problems.push("no passing unit tests");
  for (const file of testFiles) {
    if (!passed.has(realpathSync(file))) problems.push(`${relative(root, file)}: no passing test in this run`);
  }
  return problems;
}

function* specs(suites) {
  for (const suite of suites) {
    yield* suite.specs;
    if (suite.suites) yield* specs(suite.suites);
  }
}

function checkSmoke(report, required) {
  const problems = [];
  const passed = new Set();
  if (report.errors.length) problems.push("Playwright reported errors");
  for (const spec of specs(report.suites)) {
    const tokens = spec.title.split(/\s+/);
    if (!tokens.includes("@smoke") && !spec.tags?.includes("smoke")) continue;
    const success = spec.tests.length && spec.tests.every((test) =>
      test.expectedStatus === "passed" && test.status === "expected" &&
      test.results.length && test.results.every((result) => result.status === "passed"));
    if (!success) {
      problems.push(`${spec.title}: missing, skipped, failed or flaky run`);
      continue;
    }
    for (const token of tokens) passed.add(token);
  }
  if (!passed.size) problems.push("no passing @smoke tests");
  for (const flow of required) {
    if (!passed.has(flow)) problems.push(`${flow}: no passing @smoke case in this run`);
  }
  return problems;
}

export function verifySuite(root, suite, rows, testFiles) {
  const flows = [];
  for (const [feature, names] of rows) {
    for (const name of names) if (name !== "none") flows.push(`[${feature}:${name}]`);
  }
  if (suite === "smoke" && !flows.length && !existsSync(join(root, "e2e"))) {
    console.log("smoke: not applicable (no mapped flows or e2e directory)");
    return 0;
  }

  const directory = mkdtempSync(join(tmpdir(), "no-slop-run-"));
  try {
    const output = join(directory, "report.json");
    const unit = suite === "unit";
    const args = unit
      ? ["run", "test", "--", "--reporter=default", "--reporter=json", `--outputFile=${output}`]
      : ["run", "e2e", "--", "--reporter=list,json"];
    const env = unit ? process.env : { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: output };
    const result = spawnSync("npm", args, { cwd: root, env, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) return 1;
    const report = JSON.parse(readFileSync(output, "utf8"));
    const problems = unit ? checkUnits(report, root, testFiles) : checkSmoke(report, flows);
    for (const problem of problems) console.error(`${suite}: ${problem}`);
    return problems.length ? 1 : 0;
  } catch (error) {
    console.error(`${suite}: cannot verify runner evidence: ${error.message}`);
    return 2;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
