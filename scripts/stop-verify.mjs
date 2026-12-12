#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { git, parseArgs, handleHelp } from "./lib.mjs";

const HELP = `
Usage: node stop-verify.mjs [--root <path>] [--command "npm run verify:fast"] [--max-blocks 3]

Claude Code Stop hook: runs verify:fast before the reply ends.
Red verify -> exit 2, the output goes to the agent, and it keeps working.
Skips the run if this repo state (HEAD + uncommitted changes) was already verified green.
After --max-blocks consecutive failures it lets the agent stop, to avoid a loop, and says so.
Exit: 0 - the agent may stop, 2 - verify is red.
`;

const { flags } = parseArgs(process.argv.slice(2), ["root", "command", "max-blocks"]);
handleHelp(flags, HELP);

const root = resolve(flags.root ?? process.env.CLAUDE_PROJECT_DIR ?? ".");
const command = flags.command ?? "npm run verify:fast --silent";
const maxBlocks = Number(flags["max-blocks"] ?? 3);

const gitDir = git(["rev-parse", "--absolute-git-dir"], root)?.trim();
const stateDir = gitDir ?? root;
const okFile = join(stateDir, "no-slop-verified");
const countFile = join(stateDir, "no-slop-stop-blocks");

const fingerprint = createHash("sha256")
  .update(git(["rev-parse", "HEAD"], root) ?? "")
  .update(git(["status", "--porcelain"], root) ?? "")
  .update(git(["diff"], root) ?? "")
  .digest("hex");

if (gitDir && existsSync(okFile) && readFileSync(okFile, "utf8") === fingerprint) process.exit(0);

const run = spawnSync(command, { cwd: root, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (run.status === 0) {
  writeFileSync(okFile, fingerprint);
  writeFileSync(countFile, "0");
  process.exit(0);
}

const blocks = Number(existsSync(countFile) ? readFileSync(countFile, "utf8") : "0") + 1;
writeFileSync(countFile, String(blocks));
const tail = `${run.stdout ?? ""}\n${run.stderr ?? ""}`.trim().split("\n").slice(-60).join("\n");

if (blocks > maxBlocks) {
  writeFileSync(countFile, "0");
  process.stderr.write(`no-slop: verify is still red after ${maxBlocks} attempts. Do not say "done": tell the human exactly what fails.\n${tail}\n`);
  process.exit(0);
}

process.stderr.write(`no-slop: \`${command}\` is red - the work is not finished. Fix the root cause (do not work around the check) and finish again.\n\n${tail}\n`);
process.exit(2);
