#!/usr/bin/env node
import { join, resolve } from "node:path";
import { git, readText, parseArgs, handleHelp, TEST_FILE, findBase, changedFiles } from "./lib.mjs";

const HELP = `
Usage: node check-tests.mjs [project-path] [--base main]

Compares the working tree (including uncommitted changes) with the merge-base
of --base (default: main, then master). Fails if:
  - a test file was deleted
  - the number of tests (it/test/def test_) in any changed test file went down
  - skip/only/xit/xdescribe/test.todo/@pytest.mark.skip was added
Exit: 0 - ok, 1 - violations (needs human review), 2 - not a git repo / no base.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

if (git(["rev-parse", "--is-inside-work-tree"], root) === null) {
  console.error("check-tests: not a git repository");
  process.exit(2);
}
const found = findBase(root, flags.base);
if (found.error) {
  console.error(`check-tests: ${found.error}`);
  process.exit(2);
}
const { base, mergeBase } = found;

const countTests = (text) =>
  (text.match(/(^|[^.\w])(it|test)\s*\(/gm) ?? []).length + (text.match(/^\s*(async\s+)?def\s+test_/gm) ?? []).length;
const SKIP = /\b(it|test|describe)\.(skip|only|todo)\b|\b(xit|xdescribe|fit|fdescribe)\s*\(|@pytest\.mark\.(skip|xfail)/;

const problems = [];

const changed = changedFiles(root, mergeBase);

for (const [file, { status, old }] of changed) {
  if (!TEST_FILE.test(file) && !TEST_FILE.test(old)) continue;
  const prev = status === "A" ? "" : git(["show", `${mergeBase}:${old}`], root) ?? "";
  const curr = status === "D" ? "" : readText(join(root, file)) ?? "";
  if (status === "D") problems.push(`test file deleted: ${old}`);
  if (status === "R" && !TEST_FILE.test(file)) problems.push(`test file renamed to a non-test file: ${old} -> ${file}`);
  const before = countTests(prev);
  const after = countTests(curr);
  if (status !== "D" && TEST_FILE.test(file) && after < before) {
    problems.push(`fewer tests in ${file}: ${before} -> ${after}`);
  }
  const prevLines = new Set(prev.split("\n"));
  curr.split("\n").forEach((line, i) => {
    if (SKIP.test(line) && !prevLines.has(line)) problems.push(`skip/only added: ${file}:${i + 1}: ${line.trim()}`);
  });
}

if (problems.length) {
  console.log(`check-tests (base ${base}): ${problems.length} violation(s) - needs human review:`);
  for (const p of problems) console.log(`  x ${p}`);
  console.log("\nRestore required coverage. For intentional retirement, document the exact cases and retained guarantees for the owner. A decision record does not override this check.");
  process.exit(1);
}
console.log(`check-tests (base ${base}): ok`);
