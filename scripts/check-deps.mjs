#!/usr/bin/env node
import { join, resolve } from "node:path";
import { readText, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node check-deps.mjs [project-path]

Match each direct declaration in package.json to one docs/deps.md row by name,
type and exact version. Require scope and a dated approval reference. Check
limit: N against dependencies only. Does not authenticate approval or inspect imports.
Exit: 0 - ok, 1 - violations, 2 - missing files or invalid package.json.
`;

const fields = new Map([
  ["dep", "dependencies"],
  ["dev", "devDependencies"],
  ["optional", "optionalDependencies"],
  ["peer", "peerDependencies"],
]);

function exactVersion(version) {
  const match = version.match(/^(\d+\.\d+\.\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);
  if (!match) return false;
  const [, core, prerelease] = match;
  const identifiers = prerelease ? `${core}.${prerelease}` : core;
  return identifiers.split(".").every((part) => part !== "" && !/^0\d+$/.test(part));
}

function hasApproval(value) {
  const match = value.match(/^approved (\d{4}-\d{2}-\d{2}) (?:#[1-9]\d*|https:\/\/\S+|docs\/decisions\/\d{3,}-[\w-]+\.md)$/);
  if (!match) return false;
  const date = new Date(match[1]);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(match[1]);
}

function readRegister(lines, problems) {
  const rows = new Map();
  const start = lines.findIndex((line) => line.startsWith("|"));
  const cells = (line) => line.slice(1, -1).split("|").map((cell) => cell.trim());
  const header = lines[start];
  const divider = lines[start + 1];
  if (!header?.endsWith("|") || cells(header).join("|") !== "Package|Type|Version|Scope|Approval" ||
      !/^\|(?:\s*:?-{3,}:?\s*\|){5}$/.test(divider)) {
    problems.push("docs/deps.md: expected Package | Type | Version | Scope | Approval. Migrate old registers with the owner (references/dependencies.md).");
    return rows;
  }
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    const columns = cells(line);
    const [name, type, version, scope, approval] = columns;
    if (!line.endsWith("|") || columns.length !== 5 || !name || !fields.has(type)) {
      problems.push(`invalid dependency row: ${line}`);
      continue;
    }
    const key = `${type}:${name}`;
    if (rows.has(key)) problems.push(`${key} - duplicate approval row`);
    if (!exactVersion(version)) problems.push(`${key} - expected an exact version, got '${version}'`);
    if (!scope || /^(?:none|pending|tbd|-|<.*>)$/i.test(scope)) problems.push(`${key} - missing scope`);
    if (!hasApproval(approval)) problems.push(`${key} - missing or invalid approval; expected approved YYYY-MM-DD and a reference`);
    rows.set(key, version);
  }
  return rows;
}

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const pkgText = readText(join(root, "package.json"));
const depsText = readText(join(root, "docs", "deps.md"));
if (!pkgText || !depsText) {
  console.error(`package.json and docs/deps.md are required in ${root}`);
  process.exit(2);
}

let pkg;
try {
  pkg = JSON.parse(pkgText);
} catch {
  console.error("check-deps: invalid JSON in package.json");
  process.exit(2);
}
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
if (!isObject(pkg) || [...fields.values()].some((field) => field in pkg && !isObject(pkg[field]))) {
  console.error("check-deps: expected package.json and its dependency sections to be objects");
  process.exit(2);
}

const problems = [];
const lines = depsText.split(/\r?\n/).map((line) => line.trim());
const approvals = readRegister(lines, problems);
const count = approvals.size;
for (const [type, field] of fields) {
  for (const [name, version] of Object.entries(pkg[field] ?? {})) {
    const key = `${type}:${name}`;
    const approved = approvals.get(key);
    if (approved === undefined) problems.push(`${name} (${field}) - no ${type} approval in docs/deps.md`);
    else if (approved !== version) problems.push(`${name} (${field}) - declared ${version}, approved ${approved}`);
    approvals.delete(key);
  }
}
for (const key of approvals.keys()) problems.push(`${key} - approval has no matching declaration in package.json`);

const direct = Object.keys(pkg.dependencies ?? {}).length;
const limits = lines.filter((line) => /^limit\s*:/.test(line));
const limit = Number(limits[0]?.match(/^limit:\s*(\d+)$/)?.[1]);
if (limits.length !== 1 || !Number.isSafeInteger(limit)) problems.push("docs/deps.md: expected exactly one limit: N (nonnegative integer)");
else if (direct > limit) problems.push(`dependencies: ${direct} > limit ${limit} - only the owner can raise the limit`);

if (problems.length) {
  console.log(`check-deps: ${problems.length} violation(s):`);
  for (const problem of problems) console.log(`  x ${problem}`);
  console.log("\nDo not invent approvals. Reconcile changes with the owner (no-slop references/dependencies.md).");
  process.exit(1);
}
console.log(`check-deps: ok (${count} declarations matched, dependencies: ${direct}/${limit})`);
