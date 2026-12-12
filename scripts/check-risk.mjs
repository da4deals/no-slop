#!/usr/bin/env node
import { resolve } from "node:path";
import { parseArgs, handleHelp, findBase } from "./lib.mjs";
import { loadPolicy, assessRisk } from "./risk.mjs";

const HELP = `
Usage: node check-risk.mjs [project-path] [--base main] [--json]

Classifies the change (working tree vs merge-base of --base) as low, medium or high risk
using docs/merge-policy.json as of the merge-base (a branch cannot loosen its own policy):
  high   - a file matches "high", a test file is deleted, or existing assertions changed
  medium - a file matches "medium" or no "low" glob, 2+ features touched,
           or changed lines (lockfiles excluded) exceed "maxChangedLines"
  low    - everything else
Also prints added/deleted/net lines, and the files that match "planRequired".
Exit: 0 - classified (any risk), 2 - run error.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const found = findBase(root, flags.base);
if (found.error) {
  console.error(`check-risk: ${found.error}`);
  process.exit(2);
}
let loaded;
try {
  loaded = loadPolicy(root, found.mergeBase);
} catch (e) {
  console.error(`check-risk: docs/merge-policy.json is invalid JSON: ${e.message}`);
  process.exit(2);
}
const result = assessRisk(root, found.mergeBase, loaded.policy);

if (flags.json) {
  console.log(JSON.stringify({ ...result, base: found.base, policy: loaded.source }, null, 2));
} else {
  console.log(`risk: ${result.risk} (base ${found.base}, ${result.files.length} files, +${result.added} -${result.deleted} lines, net ${result.added - result.deleted}, policy ${loaded.source})`);
  for (const r of result.reasons) console.log(`  - ${r}`);
  if (result.planFiles.length) console.log(`  plan required (Artifacts "plan:"): ${result.planFiles.join(", ")}`);
}
