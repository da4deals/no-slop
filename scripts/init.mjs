#!/usr/bin/env node
import { mkdirSync, copyFileSync, existsSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walk, parseArgs, handleHelp, readText } from "./lib.mjs";

const HELP = `
Usage: node init.mjs [project-path]

Copies into the project (default: current directory):
  templates/*            -> project root (AGENTS.md, CLAUDE.md, docs/, .github/, .claude/, .npmrc, configs)
  scripts/*.mjs          -> tools/no-slop/
  feature-template/      -> tools/no-slop/feature-template/
  src/{app,features,shared,platform}/
Template names starting with "dot-" become ".". Existing files are never overwritten.
If AGENTS.md differs from the portable constitution, init warns and leaves reconciliation to the owner.
Exit: 0 - ok, 2 - error.
`;

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, HELP);

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(positional[0] ?? ".");
if (!existsSync(target) || !statSync(target).isDirectory()) {
  console.error(`Directory not found: ${target}`);
  process.exit(2);
}

const created = [];
const skipped = [];

function copy(from, to) {
  if (existsSync(to)) return skipped.push(to);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  created.push(to);
}

const templates = join(skillDir, "templates");
const undot = (rel) => rel.split("/").map((seg) => seg.replace(/^dot-/, ".")).join("/");
for (const rel of walk(templates)) copy(join(templates, rel), join(target, undot(rel)));

for (const name of readdirSync(join(skillDir, "scripts"))) {
  if (name.endsWith(".mjs")) copy(join(skillDir, "scripts", name), join(target, "tools/no-slop", name));
}

const featureTpl = join(skillDir, "feature-template");
for (const rel of walk(featureTpl)) copy(join(featureTpl, rel), join(target, "tools/no-slop/feature-template", rel));

for (const dir of ["app", "features", "shared", "platform"]) {
  const keep = join(target, "src", dir, ".gitkeep");
  if (!existsSync(join(target, "src", dir))) {
    mkdirSync(dirname(keep), { recursive: true });
    writeFileSync(keep, "");
    created.push(keep);
  }
}

const rel = (p) => p.slice(target.length + 1);
console.log(`no-slop init -> ${target}\n`);
console.log(`Created (${created.length}):`);
for (const p of created) console.log(`  + ${rel(p)}`);
if (skipped.length) {
  console.log(`\nAlready present, left untouched (${skipped.length}):`);
  for (const p of skipped) console.log(`  = ${rel(p)}`);
}
const instructions = join(target, "AGENTS.md");
if (skipped.includes(instructions) && (!statSync(instructions).isFile() || readText(instructions) !== readText(join(templates, "AGENTS.md")))) {
  console.warn(`AGENTS.md differs from ${join(templates, "AGENTS.md")}. Preserved project instructions; review the constitution with the owner before adopting conflicting rules.`);
}
console.log(`
Next: work through references/checklist.md in the no-slop skill, starting with Day 0.
  - Merge every script in package.scripts.json into package.json, then delete package.scripts.json.
  - tsconfig.json extends tsconfig.strict.json.
  - Get owner approval for exact tool versions and scopes before installation. Record them in docs/deps.md.
  - Existing project? Review the register and installed checker together (references/dependencies.md → Migrate an existing project).`);
