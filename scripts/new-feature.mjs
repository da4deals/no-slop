#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walk, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node new-feature.mjs <name> [project-path]

<name> - kebab-case, e.g. invoice-list.
Creates src/features/<name>/ (index.ts, FEATURE.md, ui/, model/, api/)
and appends a row to docs/feature-map.md. Exit: 0 - ok, 2 - error.
`;

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, HELP);

const [name, rootArg] = positional;
if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
  console.error("Feature name must be kebab-case, e.g. invoice-list");
  process.exit(2);
}

const root = resolve(rootArg ?? ".");
const scriptDir = dirname(fileURLToPath(import.meta.url));
const tpl = [join(scriptDir, "feature-template"), join(scriptDir, "..", "feature-template")].find(existsSync);
if (!tpl) {
  console.error("feature-template not found next to the script.");
  process.exit(2);
}

const dest = join(root, "src", "features", name);
if (existsSync(dest)) {
  console.error(`Feature already exists: src/features/${name}`);
  process.exit(2);
}

for (const rel of walk(tpl)) {
  const out = join(dest, rel.replaceAll("__NAME__", name));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, readFileSync(join(tpl, rel), "utf8").replaceAll("__NAME__", name));
  console.log(`+ src/features/${name}/${rel.replaceAll("__NAME__", name)}`);
}

const map = join(root, "docs", "feature-map.md");
if (existsSync(map)) {
  const text = readFileSync(map, "utf8");
  appendFileSync(map, `${text.endsWith("\n") ? "" : "\n"}| ${name} | \`src/features/${name}\` | <screens> | <flows> |\n`);
  console.log("+ row in docs/feature-map.md - fill in screens and flows");
} else {
  console.log("! docs/feature-map.md not found - add the feature to the map manually");
}
console.log(`Next: complete FEATURE.md, get owner approval, then write ${name}.test.ts and observe the first behavioral failure.`);
