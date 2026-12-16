#!/usr/bin/env node
import { join, resolve } from "node:path";
import { handleHelp, parseArgs, readText } from "./lib.mjs";

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, "Usage: node tools/no-slop/metrics.mjs [project-path] [--json]\nSummarize the last 20 reviewed PRs in docs/workflow-metrics.json, in merge order. Never changes the stage.");
const file = join(resolve(positional[0] ?? "."), "docs/workflow-metrics.json");
const counts = ["escapedDefects", "falseBlocks", "reviewCorrections"];

function summarize(rows) {
  if (!Array.isArray(rows)) throw new Error("expected an array in merge order");
  const stages = { block: 0, approve: 0, merge: 0 };
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    if (!Number.isSafeInteger(row?.pr) || row.pr < 1 || seen.has(row.pr)) throw new Error("missing or duplicate PR at row " + (index + 1));
    seen.add(row.pr);
    if (!Object.hasOwn(stages, row.stage) || typeof row.stage !== "string" ||
        !Number.isFinite(row.verifySeconds) || row.verifySeconds <= 0 ||
        counts.some((key) => !Number.isSafeInteger(row[key]) || row[key] < 0)) {
      throw new Error(`incomplete observation for PR #${row.pr}`);
    }
  }
  const sample = rows.slice(-20);
  const sum = (key) => sample.reduce((total, row) => total + row[key], 0);
  for (const row of sample) stages[row.stage]++;
  return {
    sampleSize: sample.length,
    ...Object.fromEntries(counts.map((key) => [key, sum(key)])),
    meanVerifySeconds: sample.length ? Number((sum("verifySeconds") / sample.length).toFixed(2)) : null,
    stages,
  };
}

try {
  const report = summarize(JSON.parse(readText(file) ?? "[]"));
  if (flags.json) console.log(JSON.stringify(report, null, 2));
  else if (!report.sampleSize) console.log("No observations. Record reviewed PRs in docs/workflow-metrics.json before considering more autonomy.");
  else {
    console.log(`${report.sampleSize} reviewed PRs, stages ${JSON.stringify(report.stages)}`);
    console.log(`${report.escapedDefects} escaped defects, ${report.falseBlocks} false blocks, ${report.reviewCorrections} review corrections, mean verification ${report.meanVerifySeconds}s`);
  }
} catch (error) {
  console.error("metrics: " + error.message);
  process.exitCode = 1;
}
