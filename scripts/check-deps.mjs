#!/usr/bin/env node
import { join, resolve } from "node:path";
import { readText, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node check-deps.mjs [project-path]

Fails if package.json (dependencies, devDependencies, optionalDependencies,
peerDependencies) contains a package missing from the first column of the
table in docs/deps.md, or if direct dependencies exceed "limit: N" in docs/deps.md.
Exit: 0 - ok, 1 - violations, 2 - files missing.
`;

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const pkgText = readText(join(root, "package.json"));
const depsText = readText(join(root, "docs", "deps.md"));
if (!pkgText || !depsText) {
  console.error(`package.json and docs/deps.md are required in ${root}`);
  process.exit(2);
}

const pkg = JSON.parse(pkgText);
const allowed = new Set();
for (const line of depsText.split("\n")) {
  const m = line.match(/^\|\s*`?([^|`\s]+)`?\s*\|/);
  if (m && !/^-+$/.test(m[1]) && m[1].toLowerCase() !== "package") allowed.add(m[1]);
}
const limit = Number(depsText.match(/^limit:\s*(\d+)/m)?.[1] ?? Infinity);

const problems = [];
for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
  for (const name of Object.keys(pkg[field] ?? {})) {
    if (!allowed.has(name)) problems.push(`${name} (${field}) - not in docs/deps.md`);
  }
}
const direct = Object.keys(pkg.dependencies ?? {}).length;
if (direct > limit) problems.push(`dependencies: ${direct} > limit ${limit} - remove dependencies; only the human raises the limit`);

if (problems.length) {
  console.log(`check-deps: ${problems.length} violation(s):`);
  for (const p of problems) console.log(`  x ${p}`);
  console.log("\nDo not edit docs/deps.md to pass. Remove the package, or propose it to the human (no-slop references/dependencies.md).");
  process.exit(1);
}
console.log(`check-deps: ok (${allowed.size} allowlisted, ${direct} direct dependencies)`);
