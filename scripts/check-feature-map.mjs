#!/usr/bin/env node
import { readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { readText, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node check-feature-map.mjs [project-path] [--features src/features]

Fails if a feature folder is not mentioned in docs/feature-map.md as features/<name>,
or if the map points to features/<name> that does not exist.
Exit: 0 - ok, 1 - mismatches, 2 - no map.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["features"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");
const featuresRel = flags.features ?? "src/features";
const featuresDir = join(root, featuresRel);

const map = readText(join(root, "docs", "feature-map.md"));
if (map === null) {
  console.error("check-feature-map: docs/feature-map.md not found");
  process.exit(2);
}

const folders = existsSync(featuresDir)
  ? readdirSync(featuresDir).filter((n) => !n.startsWith(".") && statSync(join(featuresDir, n)).isDirectory())
  : [];
const mentioned = new Set([...map.matchAll(/features\/([a-z0-9][a-z0-9-_]*)/gi)].map((m) => m[1]));

const problems = [
  ...folders.filter((f) => !mentioned.has(f)).map((f) => `${featuresRel}/${f} is missing from the map`),
  ...[...mentioned].filter((m) => !folders.includes(m)).map((m) => `the map points to features/${m}, but the folder does not exist`),
];

if (problems.length) {
  console.log(`check-feature-map: ${problems.length} mismatch(es):`);
  for (const p of problems) console.log(`  x ${p}`);
  process.exit(1);
}
console.log(`check-feature-map: ok (${folders.length} features)`);
