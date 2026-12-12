#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { git, parseArgs, handleHelp, findBase, changedFiles } from "./lib.mjs";

const HELP = `
Usage: node check-overlap.mjs [project-path] [--base main] [--json]

Lists open PRs (via gh) that change the same files as this branch.
Run before opening a PR. Overlap -> say so in the PR, and rebase after the other PR merges.
Exit: 0 - no overlap, 1 - overlap found, 2 - run error (no gh, no git base).
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const found = findBase(root, flags.base);
if (found.error) {
  console.error(`check-overlap: ${found.error}`);
  process.exit(2);
}
const mine = new Set(changedFiles(root, found.mergeBase).keys());
const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], root)?.trim();

let prs;
try {
  const out = execFileSync("gh", ["pr", "list", "--state", "open", "--limit", "200", "--json", "number,title,headRefName,files"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  prs = JSON.parse(out);
} catch (e) {
  console.error(`check-overlap: gh pr list failed: ${(e.stderr ?? e.message).toString().trim()}`);
  process.exit(2);
}

const overlaps = prs
  .filter((pr) => pr.headRefName !== branch)
  .map((pr) => ({ number: pr.number, title: pr.title, files: (pr.files ?? []).map((f) => f.path).filter((p) => mine.has(p)) }))
  .filter((pr) => pr.files.length);

if (flags.json) console.log(JSON.stringify(overlaps, null, 2));
else if (overlaps.length) {
  console.log(`check-overlap: ${overlaps.length} open PR(s) touch the same files:`);
  for (const o of overlaps) console.log(`  x #${o.number} ${o.title}: ${o.files.join(", ")}`);
} else console.log(`check-overlap: ok (${mine.size} files, ${prs.length} open PRs checked)`);
process.exit(overlaps.length ? 1 : 0);
