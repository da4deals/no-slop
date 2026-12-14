#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs, handleHelp, findBase, readText, git, parseArtifacts, isNone } from "./lib.mjs";
import { loadPolicy, assessRisk } from "./risk.mjs";

const HELP = `
Usage: node merge-gate.mjs [project-path] --body <pr-body-file> --verify <passed|failed> [--base main] [--json]

Decides from evidence, not from "tests ran". Reads the Artifacts block in the PR body,
the risk (see check-risk.mjs) and "stage" in docs/merge-policy.json as of the merge-base (block | approve | merge).
  blocked      - verify failed; Artifacts block missing or incomplete; no criteria;
                 a criterion without a proof ("ACn <criterion> -> <proof>");
                 a template placeholder left in; nothing under "ran";
                 a "planRequired" path changed with "plan: none"; plan file missing
  human-review - risk medium/high; stage "block"; unverified, tests changed, deps or
                 new checks not "none"; the plan file is new in this PR
  auto-approve - risk low, evidence clean, stage "approve"
  auto-merge   - risk low, evidence clean, stage "merge"
Writes decision=... and risk=... to $GITHUB_OUTPUT when set.
Exit: 0 - not blocked, 1 - blocked, 2 - run error.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["base", "body", "verify"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

const body = flags.body ? readText(resolve(flags.body)) : null;
if (body === null || !["passed", "failed"].includes(flags.verify)) {
  console.error("merge-gate: --body <existing file> and --verify passed|failed are required");
  process.exit(2);
}
const found = findBase(root, flags.base);
if (found.error) {
  console.error(`merge-gate: ${found.error}`);
  process.exit(2);
}
let policy;
try {
  ({ policy } = loadPolicy(root, found.mergeBase));
} catch (e) {
  console.error(`merge-gate: docs/merge-policy.json at the merge-base is invalid JSON: ${e.message}`);
  process.exit(2);
}
const { risk, reasons: riskReasons, planFiles, added, deleted } = assessRisk(root, found.mergeBase, policy);

const blocked = [];
const human = [];

function checkPlan(plan) {
  if (isNone(plan)) {
    if (planFiles.length) blocked.push(`plan required for ${planFiles.join(", ")}: write docs/decisions/NNN-x.md (Status: proposed) and get it approved before code`);
    return;
  }
  const path = plan[0].split(/\s/)[0];
  if (readText(join(root, path)) === null) blocked.push(`plan: ${path} not found`);
  else if (git(["cat-file", "-e", `${found.mergeBase}:${path}`], root) === null) human.push(`plan: ${path} is new in this PR; confirm prior owner approval and review the implementation separately`);
}
if (flags.verify !== "passed") blocked.push("verify failed");
const { fields, error } = parseArtifacts(body);
if (error) blocked.push(`Artifacts: ${error}`);
if (fields) {
  const criteria = fields.criteria ?? [];
  if (isNone(criteria)) blocked.push("criteria: none listed");
  for (const c of criteria) {
    const proof = c.split(/→|->/)[1]?.trim();
    if (/<[^>]*>/.test(c)) blocked.push(`template placeholder left in: ${c}`);
    else if (!proof || /^(none|unverified|tbd|-)$/i.test(proof)) blocked.push(`criterion without proof: ${c}`);
  }
  if (isNone(fields.ran ?? [])) blocked.push("ran: nothing listed");
  checkPlan(fields.plan ?? []);
  for (const key of ["unverified", "tests changed", "deps", "new checks"]) {
    if (key in fields && !isNone(fields[key])) human.push(`${key}: ${fields[key].join("; ")}`);
  }
}
if (risk !== "low") human.push(`risk ${risk}: ${riskReasons.join("; ")}`);
if (policy.stage === "block") human.push('stage "block": every PR needs a human approval');

const decision = blocked.length
  ? "blocked"
  : human.length
    ? "human-review"
    : policy.stage === "merge"
      ? "auto-merge"
      : "auto-approve";

if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `decision=${decision}\nrisk=${risk}\n`);
if (flags.json) console.log(JSON.stringify({ decision, risk, added, deleted, blocked, human }, null, 2));
else {
  console.log(`decision: ${decision} (risk ${risk}, stage ${policy.stage}, +${added} -${deleted} lines)`);
  for (const r of [...blocked, ...human]) console.log(`  - ${r}`);
}
process.exit(decision === "blocked" ? 1 : 0);
