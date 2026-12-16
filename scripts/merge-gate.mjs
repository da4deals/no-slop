#!/usr/bin/env node
import { appendFileSync, realpathSync, statSync } from "node:fs";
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
                 a "planRequired" path changed with "plan: none"; missing or invalid approval record, or unverified work
  human-review - risk medium/high; stage "block"; scoped plan, tests changed, deps or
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
  const trusted = loadPolicy(root, found.mergeBase);
  if (trusted.source === "default") throw new Error("base policy missing, bootstrap under owner review first");
  policy = trusted.policy;
  if (loadPolicy(root).source === "default") throw new Error("cannot delete merge policy");
} catch (e) {
  console.error(`merge-gate: docs/merge-policy.json is invalid: ${e.message}`);
  process.exit(2);
}
const { risk, reasons: riskReasons, planFiles, files, added, deleted } = assessRisk(root, found.mergeBase, policy);

const blocked = [];
const human = [];

function checkApproval(path) {
  const file = join(root, path);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile() || realpathSync(file) !== join(realpathSync(root), path)) {
    blocked.push(`plan: ${path} not found or not a regular project file`);
    return null;
  }
  const text = readText(file);
  const lines = text.match(/^Owner approval:.*$/gm) ?? [];
  const date = lines[0]?.match(/\b(\d{4}-\d{2}-\d{2})\b.*(?:#[1-9]\d*|https:\/\/\S+)/)?.[1];
  if (lines.length !== 1 || !date || !Number.isFinite(Date.parse(date)) ||
      !new Date(date).toISOString().startsWith(date) || /\bpending\b/i.test(lines[0])) {
    blocked.push(`plan: ${path} needs dated owner approval with a reference`);
  }
  return text;
}

const contracts = files.filter((path) => /^src\/features\/[^/]+\/FEATURE\.md$/.test(path) &&
  git(["cat-file", "-e", `${found.mergeBase}:${path}`], root) === null);
const approvals = new Map(contracts.map((path) => [path, checkApproval(path)]));

function checkPlan(plan) {
  if (isNone(plan)) {
    if (contracts.length) blocked.push("plan required for new feature contracts: " + contracts.join(", "));
    if (planFiles.length) blocked.push(`plan required for ${planFiles.join(", ")}: write docs/decisions/NNN-x.md (Status: proposed) and get it approved before code`);
    return;
  }
  const path = plan[0];
  const feature = path.match(/^src\/features\/([a-z][a-z0-9-]*)\/FEATURE\.md$/)?.[1];
  if (plan.length !== 1 || (!feature && !/^docs\/decisions\/(?!000-)\d{3,}-[\w-]+\.md$/.test(path))) {
    blocked.push("plan: use one feature contract or numbered decision record");
    return;
  }
  const text = approvals.has(path) ? approvals.get(path) : checkApproval(path);
  if (text === null) return;
  if (feature) {
    const covers = (name) => name.startsWith(`src/features/${feature}/`);
    if (planFiles.length) blocked.push("plan-required files need a numbered decision with exact approved paths");
    if (!files.some(covers) || !contracts.every(covers)) blocked.push(`plan: ${path} does not cover this change`);
  } else {
    if (!/\bStatus: accepted[ \t]*$/m.test(text)) blocked.push(`plan: ${path} must be accepted`);
    const scope = text.match(/^Approved paths:[ \t]*(.+)$/m)?.[1].split(",").map((p) => p.trim()) ?? [];
    if (!files.some((name) => scope.includes(name)) || !planFiles.every((name) => scope.includes(name))) {
      blocked.push(`plan: ${path} must list the affected paths, including every plan-required file, under Approved paths`);
    }
  }
  const fresh = git(["cat-file", "-e", `${found.mergeBase}:${path}`], root) === null;
  human.push(`plan: ${path}${fresh ? " is new in this PR" : ""}, confirm prior owner approval, scope and implementation`);
}
if (flags.verify !== "passed") blocked.push("verify failed");
const { fields, error } = parseArtifacts(body);
if (error) blocked.push(`Artifacts: ${error}`);
if (fields) {
  const criteria = fields.criteria ?? [];
  if (isNone(criteria)) blocked.push("criteria: none listed");
  for (const c of criteria) {
    const parts = c.split(/→|->/);
    const proof = parts.length === 2 && /^AC[1-9]\d*\s+\S/.test(parts[0]) ? parts[1].trim() : "";
    if (/<[^>]*>/.test(c)) blocked.push(`template placeholder left in: ${c}`);
    else if (!proof || /^(none|unverified|tbd|-)$/i.test(proof)) blocked.push(`criterion without proof: ${c}`);
  }
  if (isNone(fields.ran ?? [])) blocked.push("ran: nothing listed");
  checkPlan(fields.plan ?? []);
  if (fields.unverified?.length !== 1 || !/^none$/i.test(fields.unverified[0])) blocked.push("unverified: complete the missing evidence");
  for (const key of ["tests changed", "deps", "new checks"]) {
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
