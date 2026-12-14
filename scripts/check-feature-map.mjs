#!/usr/bin/env node
import { readdirSync, statSync, existsSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { readText, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node check-feature-map.mjs [project-path] [--features src/features]

Checks one map row per feature, matching flow IDs, filled-in templates and a nonempty
colocated test file. Run the test suite separately to verify behavior.
Exit: 0 - ok, 1 - mismatches, 2 - no map.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["features"]);
handleHelp(flags, HELP);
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
  if (!["ts", "tsx", "js", "jsx"].some((ext) => readText(join(dir, `${name}.test.${ext}`))?.trim())) {
    problems.push(`${name}: write a behavioral test in ${name}.test.ts or its TSX/JS/JSX equivalent`);
  }
}

if (problems.length) {
  console.log(`check-feature-map: ${problems.length} mismatch(es):`);
  for (const p of problems) console.log(`  x ${p}`);
  process.exit(1);
}
console.log(`check-feature-map: ok (${folders.length} features)`);
