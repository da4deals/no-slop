import { randomUUID } from "node:crypto";
import { git } from "./lib.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";

function checkUnits(report, root, testFiles) {
  const problems = [];
  const passed = new Set();
  if (!testFiles.size) problems.push("no mapped feature test files. Use verify:setup during installation");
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

function checkSmoke(report, required, root, run, observations) {
  const problems = [];
  const passed = new Set();
  if (report.errors.length) problems.push("Playwright reported errors");
  for (const spec of specs(report.suites)) {
    const tokens = spec.title.split(/\s+/);
    if (!tokens.includes("@smoke")) continue;
    const ids = tokens.filter((token) => /^\[[a-z0-9-]+:[\w-]+\]$/.test(token));
    if (ids.length !== 1 || !required.includes(ids[0])) {
      problems.push(`${spec.title}: use exactly one mapped [feature:flow] per @smoke test`);
      continue;
    }
    const file = resolve(report.config?.rootDir ?? root, spec.file ?? "");
    if (!existsSync(file) || !realpathSync(file).startsWith(realpathSync(root) + sep + "e2e" + sep)) {
      problems.push(`${spec.title}: smoke case must come from e2e/`);
      continue;
    }
    const success = spec.tests.length && spec.tests.every((test) =>
      test.expectedStatus === "passed" && test.status === "expected" &&
      test.results.length === 1 && test.results[0].status === "passed");
    if (!success) {
      problems.push(`${spec.title}: missing, skipped, failed or flaky run`);
      continue;
    }
    for (const test of spec.tests) {
      const attachments = test.results[0].attachments ?? [];
      const proof = attachments.find((a) => a.name === "no-slop" && a.contentType === "application/json");
      const image = attachments.find((a) => a.name === "outcome" && a.contentType === "image/png");
      const data = proof?.body ? JSON.parse(Buffer.from(proof.body, "base64")) : null;
      const screenshot = image?.path && resolve(root, image.path);
      if (!data || data.run !== run || !/^https?:\/\//.test(data.origin) ||
          (process.env.APP_URL && data.origin !== new URL(process.env.APP_URL).origin) ||
          (process.env.APP_BUILD_ID && data.build !== process.env.APP_BUILD_ID) ||
          !screenshot || !existsSync(screenshot) || !statSync(screenshot).size) {
        problems.push(`${spec.title}: missing or mismatched target, build or screenshot. Import test from tools/app-driver/smoke`);
        continue;
      }
      observations.push({ flow: ids[0], file: relative(root, file), title: spec.title, project: test.projectName,
        origin: data.origin, build: data.build, screenshot: relative(root, screenshot) });
      passed.add(ids[0]);
    }
  }
  if (!passed.size) problems.push("no passing @smoke tests");
  for (const flow of required) {
    if (!passed.has(flow)) problems.push(`${flow}: no passing @smoke case in this run`);
  }
  return problems;
}

export function verifySuite(root, suite, rows, testFiles, flow, built) {
  const flows = [];
  for (const [feature, names] of rows) {
    for (const name of names) if (name !== "none") flows.push(`[${feature}:${name}]`);
  }
  if (flow && !flows.includes(`[${flow}]`)) {
    console.error(`smoke: [${flow}] is not mapped in docs/feature-map.md`);
    return 1;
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
      ? ["run", "test", "--", "--expect.requireAssertions", "--allowOnly=false", "--reporter=default", "--reporter=json", `--outputFile=${output}`]
      : ["run", "e2e", "--", "--forbid-only", "--reporter=list,json"];
    if (flow) args.push("--grep", `(?=.*(?:^|\\s)@smoke(?:\\s|$))(?=.*\\[${flow}\\](?:\\s|$))`);
    const run = randomUUID();
    const env = { ...process.env, NO_SLOP_RUN: run };
    if (!unit) {
      env.PLAYWRIGHT_JSON_OUTPUT_FILE = output;
      if (built) {
        if (env.APP_URL) throw new Error("Unset APP_URL to verify the local build. Use app-driver flow for an external target.");
        env.NO_SLOP_BUILT = "1";
      }
      if (env.APP_URL && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.APP_URL).hostname)) {
        if (!flow || !env.APP_BUILD_ID) throw new Error("Remote verification needs a named @deploy-safe flow and --build");
        args[args.length - 1] += "(?=.*(?:^|\\s)@deploy-safe(?:\\s|$))";
      }
    }
    const result = spawnSync("npm", args, { cwd: root, env, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) return 1;
    const report = JSON.parse(readFileSync(output, "utf8"));
    const cases = [];
    const problems = unit ? checkUnits(report, root, testFiles) : checkSmoke(report, flow ? [`[${flow}]`] : flows, root, run, cases);
    if (!problems.length && process.env.GITHUB_ACTIONS === "true") {
      if (unit) {
        for (const file of report.testResults) {
          cases.push({ file: relative(root, resolve(root, file.name)), tests: file.assertionResults.map((t) => t.fullName) });
        }
      }
      const dir = join(root, "artifacts/no-slop");
      mkdirSync(dir, { recursive: true });
      const revision = git(["rev-parse", "HEAD"], root)?.trim();
      writeFileSync(join(dir, suite + ".json"), JSON.stringify({ revision, suite, cases }, null, 2) + "\n");
    }
    for (const problem of problems) console.error(`${suite}: ${problem}`);
    return problems.length ? 1 : 0;
  } catch (error) {
    console.error(`${suite}: cannot verify runner evidence: ${error.message}`);
    return 2;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
