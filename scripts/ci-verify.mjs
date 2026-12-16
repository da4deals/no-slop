#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { workspaceDirs } from "./workspaces.mjs";
import { readText, git, handleHelp, parseArgs } from "./lib.mjs";
import { loadPolicy } from "./risk.mjs";

const { flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, "Usage: node tools/no-slop/ci-verify.mjs --base <previous SHA>\nRun full verification, or setup and security on a first installation with no product edits.");
const root = process.cwd();
const base = flags.base;
const setupPath = /^(?:docs\/|tools\/(?:no-slop|app-driver|eslint-rules)\/|tools\/README\.md$|\.github\/|\.claude\/|src\/(?:app|platform|features|shared)\/\.gitkeep$|(?:AGENTS|CLAUDE)\.md$|(?:package(?:-lock|\.scripts)?|tsconfig(?:\.(?:strict|build))?)\.json$|\.(?:gitignore|prettierignore|env\.example|nvmrc|npmrc|dependency-cruiser\.cjs)$|playwright\.config\.[cm]?[jt]s$|eslint\.config\.mjs$)/;

function setupOnly() {
  if (!base || /^0+$/.test(base)) return false;
  const installed = git(["ls-tree", base, "--", "tools/no-slop/merge-gate.mjs", "docs/merge-policy.json"], root);
  if (installed === null) throw new Error("Cannot inspect the base revision");
  if (installed) return false;
  const diff = git(["diff", "--no-renames", "--name-only", "-z", base], root);
  const extra = git(["ls-files", "--others", "--exclude-standard", "-z"], root);
  if (diff === null || extra === null) throw new Error("Cannot inspect the installation diff");
  const paths = (diff + extra).split("\0").filter(Boolean);
  const members = workspaceDirs(root, JSON.parse(readText("package.json")));
  const memberSetup = new Set(members.flatMap((dir) => [dir + "/docs/deps.md", dir + "/package.json"]));
  return paths.includes("tools/no-slop/merge-gate.mjs") &&
    paths.every((file) => setupPath.test(file) || memberSetup.has(file));
}

const setup = setupOnly();
const { source, policy } = loadPolicy(root);
if (source === "default" || (setup && policy.stage !== "block")) throw new Error("Install a valid policy at stage block");
if (base && !/^0+$/.test(base)) process.env.NO_SLOP_BASE = base;
const mode = setup ? "setup" : "product";
const start = performance.now();
console.log(`CI verification mode: ${mode}`);
for (const script of setup ? ["verify:setup", "security"] : ["verify"]) {
  const result = spawnSync("npm", ["run", script], { stdio: "inherit" });
  if (result.status !== 0) {
    process.exitCode = result.status || 2;
    break;
  }
}
const seconds = ((performance.now() - start) / 1000).toFixed(2);
const summary = `Verification (${mode}) ${process.exitCode ? "failed" : "passed"} in ${seconds}s at ${git(["rev-parse", "HEAD"], root)?.trim()}\n`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
