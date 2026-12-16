#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { join, resolve } from "node:path";
import { findBase, git, handleHelp, parseArgs, readText } from "./lib.mjs";
import { loadPolicy } from "./risk.mjs";
import { workspaceDirs } from "./workspaces.mjs";

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, "Usage: node tools/no-slop/doctor.mjs [project-path] [--json]\nRead-only installation diagnostics. Exit 1 for local gaps. Review remote settings separately.");
const root = resolve(positional[0] ?? ".");
const issues = [];
const manual = ["Confirm independent approval, stale review dismissal, CODEOWNERS enforcement and required verify and gate checks on the host."];
const file = (path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile();
const read = (path) => file(path) ? readText(join(root, path)) : null;
function json(path) {
  try {
    const value = JSON.parse(read(path));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    issues.push(path + " has invalid JSON");
    return {};
  }
  issues.push(path + " is missing or invalid");
  return {};
}
const expected = json("tools/no-slop/package.scripts.json").scripts ?? {};
const pkg = json("package.json");
const installation = json("tools/no-slop/installation.json");
const profile = installation.profile;
const web = profile === "web";
const aggregator = profile === "workspace-root";
if (installation.format !== 1 || !["workspace-root", "web", "non-ui"].includes(profile)) issues.push("Check the no-slop installation profile");
for (const path of Object.keys(installation.files ?? {})) {
  if (path.startsWith("tools/") && !file(path)) issues.push("Missing installed tool " + path);
}
const workspaces = [];
if (Number(process.versions.node.split(".")[0]) < 22) issues.push("Use Node 22 or newer");
if (findBase(root).error) issues.push("Commit a Git base branch (main or master)");
for (const path of [".env", ".env.local", "artifacts/probe", "prototypes/probe", "test-results/probe", "playwright-report/probe"]) {
  if (!git(["check-ignore", "--", path], root)) issues.push("Git must ignore " + path);
}
for (const path of ["AGENTS.md", "tsconfig.strict.json", ".npmrc", "package-lock.json", "eslint.config.mjs",
  ".dependency-cruiser.cjs", ".github/workflows/verify.yml", ".github/workflows/maintenance.yml", "docs/feature-map.md", "tools/no-slop/checklist.md"]) {
  if (!file(path)) issues.push("Missing " + path);
}
if (!read("AGENTS.md")?.includes("no-slop engineering constitution")) issues.push("Reconcile AGENTS.md with the constitution");
if (!aggregator && !read("tsconfig.json")?.includes("tsconfig.strict.json")) issues.push("Check tsconfig.json extends tsconfig.strict.json");
if (!read(".github/CODEOWNERS") || /\bOWNER\b/m.test(read(".github/CODEOWNERS").replace(/^#.*$/gm, ""))) issues.push("Configure .github/CODEOWNERS with real owners");
if (file("package.scripts.json")) issues.push("Reconcile the root package.scripts.json proposal and remove it");
for (const [name, value] of Object.entries(expected)) {
  if (!pkg.scripts?.[name]) issues.push("Missing script " + name);
  else if (pkg.scripts[name] !== value) {
    const message = name + " differs from the installed reference. Review both commands and preserve local coverage.";
    if (/^(verify|check:|security|boundaries|test:tools)/.test(name)) issues.push(message);
    else manual.push(message);
  }
}
try {
  if (loadPolicy(root).source === "default") issues.push("Missing docs/merge-policy.json");
  workspaces.push(...workspaceDirs(root, pkg));
  for (const dir of workspaces) {
    if (!json(dir + "/package.json").scripts?.verify) issues.push(dir + " needs its own verify script");
    if (!file(dir + "/docs/deps.md")) issues.push(dir + " needs its own docs/deps.md");
  }
  if (workspaces.length && !pkg.scripts?.["verify:fast"]?.includes("--workspaces")) issues.push("Verify each workspace from the root");
} catch (error) {
  issues.push(error.message);
}
const packages = ["typescript", "typescript-eslint", "eslint", "prettier", "dependency-cruiser"];
if (!aggregator) packages.push("vitest");
if (web) {
  packages.push("vite", "@playwright/test");
  if (!["ts", "js", "mts", "mjs", "cts", "cjs"].some((ext) => read("playwright.config." + ext)?.includes("APP_URL"))) {
    issues.push("Provide a playwright.config that reads APP_URL");
  }
  manual.push("Run app-driver doctor with the app running. Confirm Chromium and the target URL.");
}
for (const name of packages) {
  const declared = pkg.devDependencies?.[name] ?? pkg.dependencies?.[name];
  if (!declared) issues.push("Review and approve " + name + " for this profile");
  else if (json("node_modules/" + name + "/package.json").version !== declared) issues.push(name + " installed version differs from " + declared);
}
if (spawnSync("gitleaks", ["version"], { cwd: root }).status !== 0) issues.push("Check approval and installation of Gitleaks");
const deps = spawnSync(process.execPath, [join(import.meta.dirname, "check-deps.mjs"), root], { encoding: "utf8" });
if (deps.status !== 0) issues.push((deps.stdout + deps.stderr).trim() || "Unable to check dependency approvals");
const report = { profile, workspaces, issues, manual };
if (flags.json) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`Installation diagnostics (${report.profile}), ${issues.length} local gap(s)`);
  for (const message of issues) console.log("  - " + message);
  for (const message of manual) console.log("  review: " + message);
  console.log("Run npm run verify:setup for installation and npm run verify for product evidence.");
}
process.exitCode = issues.length ? 1 : 0;
