#!/usr/bin/env node
import { readdirSync, statSync, existsSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { readText, parseArgs, handleHelp } from "./lib.mjs";
import { verifySuite } from "./test-evidence.mjs";

const HELP = `
Usage: node check-feature-map.mjs [project-path] [--features src/features] [--run unit|smoke] [--flow feature:id] [--built]

Checks one map row per feature, matching flow IDs, filled-in templates and a nonempty
colocated test file. With --run, execute the project's test or e2e script and
require passing cases for the mapped feature files or @smoke [feature:flow] titles.
Exit: 0 - ok, 1 - mismatches or failed tests, 2 - invalid input or missing report.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["features", "run", "flow"]);
handleHelp(flags, HELP);
if ("run" in flags && !["unit", "smoke"].includes(flags.run)) {
  console.error("check-feature-map: --run requires unit or smoke");
  process.exit(2);
}
if ("flow" in flags && (flags.run !== "smoke" || !/^[a-z0-9-]+:[\w-]+$/.test(flags.flow ?? ""))) {
  console.error("check-feature-map: --flow requires --run smoke and a feature:id");
  process.exit(2);
}
const root = resolve(positional[0] ?? ".");
const featuresRel = normalize(flags.features ?? "src/features").replace(/\/$/, "");
const featuresDir = join(root, featuresRel);

const map = readText(join(root, "docs", "feature-map.md"));
if (map === null) {
  console.error("check-feature-map: docs/feature-map.md not found");
  process.exit(2);
}

const folders = existsSync(featuresDir)
  ? readdirSync(featuresDir).filter((n) => !n.startsWith(".") && statSync(join(featuresDir, n)).isDirectory())
  : [];
const problems = [];
const rows = new Map();
const testFiles = new Set();

for (const line of map.split(/\r?\n/)) {
  if (!line.trim().startsWith("|")) continue;
  const cells = line.trim().slice(1).replace(/\|$/, "").split("|").map((cell) => cell.trim().replace(/^`(.*)`$/, "$1"));
  const [name, folder, screens, flows] = cells;
  if ((name === "Feature" && folder === "Folder") || cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
  if (cells.length !== 4 || !name || folder !== `${featuresRel}/${name}`) {
    problems.push(`invalid feature row: ${line.trim()}`);
    continue;
  }
  if (rows.has(name)) problems.push(`duplicate map row for ${name}`);
  if (!folders.includes(name)) problems.push(`${folder} in the map does not exist`);
  if (!screens || !flows || screens === "<screens>" || flows === "<flows>") {
    problems.push(`${name}: fill in screens and flows in the map`);
  } else if (screens !== "none" && flows === "none") {
    problems.push(`${name}: a listed screen needs at least one observable flow, even for a read-only view`);
  }
  rows.set(name, flows.split(",").map((flow) => flow.trim()).sort());
}

function checkContract(name, text, expected) {
  const path = `${featuresRel}/${name}/FEATURE.md`;
  if (!text || !/^Purpose:[ \t]*\S/m.test(text) || /\{\{.+?\}\}|<flow-id>/.test(text)) {
    problems.push(`${path}: complete the feature contract and replace template prompts`);
    return;
  }
  const section = text.split(/^## Flows\b.*$/m)[1]?.split(/^## /m)[0]?.trim() ?? "";
  if (section === "- none" && expected.length === 1 && expected[0] === "none") return;
  const flows = section.split(/\r?\n/)
    .filter((line) => /^[-*] /.test(line))
    .map((line) => line.match(/^[-*] ([\w-]+):\s*\S/)?.[1])
    .sort();
  if (flows.length !== expected.length || new Set(flows).size !== flows.length ||
      flows.some((flow, index) => flow === "none" || flow !== expected[index])) {
    problems.push(`${path}: list each map flow once under ## Flows as '- id: behavior' or use '- none'`);
  }
}

for (const name of folders) {
  const dir = join(featuresDir, name);
  if (!rows.has(name)) problems.push(`${featuresRel}/${name} is missing from the map`);
  else checkContract(name, readText(join(dir, "FEATURE.md")), rows.get(name));
  const files = ["ts", "tsx", "js", "jsx"].map((ext) => join(dir, `${name}.test.${ext}`));
  const tests = files.filter((file) => readText(file)?.trim());
  if (!tests.length) {
    problems.push(`${name}: write a behavioral test in ${name}.test.ts or its TSX/JS/JSX equivalent`);
  }
  for (const file of tests) testFiles.add(file);
}

if (problems.length) {
  console.log(`check-feature-map: ${problems.length} mismatch(es):`);
  for (const p of problems) console.log(`  x ${p}`);
  process.exit(1);
}
console.log(`check-feature-map: ok (${folders.length} features)`);
if (flags.run) process.exitCode = verifySuite(root, flags.run, rows, testFiles, flags.flow, flags.built);
