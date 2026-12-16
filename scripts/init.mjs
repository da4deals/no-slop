#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdirSync, existsSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walk, parseArgs, handleHelp, readText } from "./lib.mjs";

const HELP = `
Usage: node init.mjs [project-path] [--no-ui | --workspace-root] [--dry-run] [--json]

--workspace-root verifies npm members without a root app. --dry-run previews managed files and upgrades without writing.
--no-ui suggests a TypeScript build without Vite or Playwright. Keep existing build scripts where appropriate.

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

const tools = join(target, "tools/no-slop");
const manifest = join(tools, "installation.json");
const previous = JSON.parse(readText(manifest) ?? "null");
const profile = flags["workspace-root"] ? "workspace-root" : flags["no-ui"] ? "non-ui" : previous?.profile ?? "web";
if (previous && (previous.format !== 1 || previous.profile !== profile)) {
  console.error("Existing installation has a different profile or manifest format. Reconcile the installation before changing profiles.");
  process.exit(2);
}
let pkg;
try {
  pkg = JSON.parse(readText(join(target, "package.json")) ?? "{}");
} catch {
  console.warn("Invalid package.json. Run doctor after repairing the manifest.");
}
const aggregator = profile === "workspace-root";
if (aggregator && !pkg?.workspaces) {
  console.error("--workspace-root needs npm workspaces in package.json");
  process.exit(2);
}

const templates = join(skillDir, "templates");
const files = new Map();
const text = (path) => readText(join(skillDir, path));
const json = (data) => JSON.stringify(data, null, 2) + "\n";
const undot = (rel) => rel.split("/").map((seg) => seg.replace(/^dot-/, ".")).join("/");
const otherBrowserConfig = readdirSync(target).some((file) =>
  file !== "playwright.config.ts" && /^playwright\.config\.[cm]?[jt]s$/.test(file));
for (const rel of walk(templates)) {
  if (rel === "package.scripts.json" || rel === "tsconfig.node.json") continue;
  if (rel === "tsconfig.build.json" && profile !== "non-ui") continue;
  if (rel === "tsconfig.json" && profile !== "web") continue;
  if (rel === "playwright.config.ts" && (profile !== "web" || otherBrowserConfig)) continue;
  files.set(undot(rel), text("templates/" + rel));
}
files.set("tools/no-slop/checklist.md", text("references/checklist.md"));
for (const name of readdirSync(join(skillDir, "scripts"))) {
  if (name.endsWith(".mjs") && name !== "init.mjs") files.set("tools/no-slop/" + name, text("scripts/" + name));
}
for (const rel of walk(join(skillDir, "feature-template"))) {
  files.set("tools/no-slop/feature-template/" + rel, text("feature-template/" + rel));
}

const defaults = JSON.parse(text("templates/package.scripts.json"));
const scripts = defaults.scripts;
if (profile !== "web") {
  delete scripts.dev;
  delete scripts.e2e;
}
if (aggregator) {
  for (const key of ["typecheck", "lint", "test", "build", "check:quality"]) delete scripts[key];
  scripts["verify:fast"] = "npm run verify:setup && npm run boundaries";
  scripts.verify = "npm run verify:fast && npm run format:check && npm run security";
} else if (profile === "non-ui") {
  files.set("tsconfig.json", text("templates/tsconfig.node.json"));
  scripts.build = "tsc -p tsconfig.build.json";
  scripts["test:built"] = 'node --input-type=module -e "await import(\'./dist/index.js\')"';
  scripts.verify = scripts.verify.replace("npm run build", "npm run build && npm run test:built");
}
if (pkg?.workspaces) scripts["verify:fast"] += " && npm run verify --workspaces --include-workspace-root=false";
files.set("tools/no-slop/package.scripts.json", json(defaults));

const hash = (content) => createHash("sha256").update(content).digest("hex");
const fingerprints = {};
const report = { profile, missing: [], local: [], update: [], conflict: [], obsolete: [] };
for (const [path, content] of files) {
  const dest = join(target, path);
  const expected = hash(content);
  fingerprints[path] = expected;
  if (!existsSync(dest)) {
    report.missing.push(path);
    if (!flags["dry-run"]) {
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, content, { flag: "wx" });
    }
    continue;
  }
  const actual = statSync(dest).isFile() ? hash(readText(dest)) : null;
  if (actual === expected) continue;
  const prior = previous?.files?.[path];
  const group = prior === actual ? "update" : prior && prior !== expected ? "conflict" : "local";
  report[group].push(path);
}
report.obsolete = Object.keys(previous?.files ?? {}).filter((path) => !files.has(path));
const snapshot = hash(json(fingerprints));
if (!flags["dry-run"]) {
  if (!previous) writeFileSync(manifest, json({ format: 1, profile, snapshot, files: fingerprints }), { flag: "wx" });
  const proposal = join(target, "package.scripts.json");
  if (!pkg?.scripts?.["verify:fast"] && !existsSync(proposal)) writeFileSync(proposal, json(defaults), { flag: "wx" });
  if (!aggregator) for (const dir of ["app", "features", "shared", "platform"]) {
    const path = join(target, "src", dir);
    if (existsSync(path)) continue;
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, ".gitkeep"), "");
  }
}
if (flags.json) {
  console.log(json({ ...report, snapshot, dryRun: Boolean(flags["dry-run"]) }).trim());
  process.exit(0);
}
console.log(`no-slop ${profile} -> ${target} (${flags["dry-run"] ? "preview" : "existing files preserved"})`);
for (const [group, paths] of Object.entries(report)) {
  if (group === "profile" || !paths.length) continue;
  console.log(`${group === "missing" && !flags["dry-run"] ? "created" : group} (${paths.length}): ${paths.join(", ")}`);
}
if (report.local.includes("AGENTS.md") || report.conflict.includes("AGENTS.md")) {
  console.warn(`AGENTS.md differs from ${join(templates, "AGENTS.md")}. Preserved project instructions; review the constitution with the owner before adopting conflicting rules.`);
}
if (flags["dry-run"]) process.exit(0);
console.log(`
Next: run node tools/no-slop/doctor.mjs and work through tools/no-slop/checklist.md.
  - Reconcile tools/no-slop/package.scripts.json with package.json. Preserve existing builds and test coverage.
  - Remove the root package.scripts.json proposal after merging. Keep the installed reference.
  - Extend tsconfig.strict.json and obtain scoped tool approval before installing packages.
  - Record approvals in docs/deps.md and in each npm workspace's docs/deps.md.
  - Use verify:setup for installation and verify for product evidence. Require independent review of the first installation.`);
