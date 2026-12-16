#!/usr/bin/env node
import { writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs, handleHelp, findBase, git, readText } from "./lib.mjs";
import { METRICS, loadParser, measure, compare } from "./quality.mjs";

const HELP = `
Usage: node check-quality.mjs [project-path] [--base main] [--write] [--list] [--json]

Quality ratchet for src/ (test files excluded). Counts, so deleting code never makes them worse:
${Object.entries(METRICS).map(([k, m]) => `  ${k.padEnd(16)} ${m.what}`).join("\n")}
and compares them with docs/quality-baseline.json as of the merge-base (a branch cannot
loosen its own baseline; a baseline added by this branch is read from the working tree).
  any metric worse than the baseline -> exit 1
  --write  writes the current values to docs/quality-baseline.json; refuses to loosen
  --list   prints the complex functions, unused exports and duplicate blocks
Needs typescript-eslint installed in the project (it is in the template deps).
Exit: 0 - no regression, 1 - regression or no baseline, 2 - run error.
`;

const BASELINE = "docs/quality-baseline.json";
const { positional, flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const parser = loadParser(root);
if (!parser) {
  console.error("check-quality: typescript-eslint not found; run npm ci");
  process.exit(2);
}
const result = measure(root, parser);
if (result.errors.length) {
  console.error(`check-quality: cannot parse:\n  ${result.errors.join("\n  ")}`);
  process.exit(2);
}

function readBaseline() {
  const found = findBase(root, flags.base ?? process.env.NO_SLOP_BASE);
  const atBase = found.error ? null : git(["show", `${found.mergeBase}:${BASELINE}`], root);
  const proposed = readText(join(root, BASELINE));
  function parse(text) {
    const values = JSON.parse(text);
    if (!values || Object.keys(METRICS).some((k) => !Number.isSafeInteger(values[k]) || values[k] < 0)) {
      throw new Error("expected a nonnegative integer for each metric");
    }
    return values;
  }
  try {
    const previous = atBase === null ? null : parse(atBase);
    if (!flags.write && proposed !== atBase) {
      if (proposed === null) throw new Error("cannot delete the existing baseline");
      const next = parse(proposed);
      if (previous && compare(next, previous).regressions.length) throw new Error("proposed baseline loosens the approved limits");
      if (Object.keys(METRICS).some((key) => next[key] !== result.metrics[key])) {
        throw new Error("changed baseline must match measured values. Run check-quality.mjs --write");
      }
    }
    if (previous) return { values: previous, source: BASELINE + " @ base" };
    return proposed === null ? null : { values: parse(proposed), source: BASELINE };
  } catch (e) {
    console.error(`check-quality: ${BASELINE}: ${e.message}`);
    process.exit(1);
  }
}

function printList() {
  const { complex, long, unused, duplicates } = result.details;
  for (const f of complex) console.log(`  complexity ${f.complexity}: ${f.file}:${f.line} ${f.name}`);
  for (const f of long) console.log(`  ${f.lines} lines: ${f.file}:${f.line} ${f.name}`);
  for (const u of unused) console.log(`  unused export: ${u.file}:${u.line} ${u.name}`);
  for (const d of duplicates) console.log(`  duplicate: ${d}`);
}

const baseline = readBaseline();
const { regressions, improvements } = baseline ? compare(result.metrics, baseline.values) : { regressions: [], improvements: [] };

if (flags.write) {
  if (regressions.length) {
    console.error(`check-quality: --write would loosen ${regressions.map((r) => r.key).join(", ")}. An increase requires a separate owner-approved policy change.`);
    process.exit(1);
  }
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, BASELINE), `${JSON.stringify(result.metrics, null, 2)}\n`);
  console.log(`check-quality: wrote ${BASELINE}: ${JSON.stringify(result.metrics)}`);
  process.exit(0);
}

const missing = !baseline && result.sourceFiles > 0;
if (flags.json) {
  console.log(JSON.stringify({ metrics: result.metrics, baseline: baseline?.values ?? null, regressions, improvements, details: result.details }, null, 2));
} else if (missing) {
  console.log(`check-quality: no ${BASELINE}. Run node tools/no-slop/check-quality.mjs --write and commit it; the human approves it.`);
} else {
  const status = regressions.length ? "regression" : "ok";
  console.log(`check-quality: ${status} (${baseline ? baseline.source : "no code yet"})`);
  for (const r of regressions) console.log(`  x ${r.key}: ${r.was} -> ${r.now}. ${METRICS[r.key].fix} (--list).`);
  for (const i of improvements) console.log(`  + ${i.key}: ${i.was} -> ${i.now}. Tighten the baseline with --write in a separate check change.`);
}
if (flags.list) printList();
process.exit(regressions.length || missing ? 1 : 0);
