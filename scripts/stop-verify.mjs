#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { git, parseArgs, handleHelp, readText } from "./lib.mjs";

const HELP = `
Usage: node stop-verify.mjs [--root <path>] [--command "npm run verify:fast"] [--max-blocks 3]

Claude Code Stop hook: runs verify:fast before the reply ends.
  - verify green, or this repo state (HEAD + uncommitted changes) already verified -> stop
  - no verify:fast script yet (setup not finished)                                 -> stop
  - verify red and the reply starts a line with "awaiting decision" or "incomplete"  -> stop
  - verify red otherwise -> exit 2, the output goes to the agent, and it keeps working
Reads the hook payload (last_assistant_message or transcript_path) from stdin.
After --max-blocks consecutive failures it lets the agent stop, to avoid a loop, and says so.
Exit: 0 - the agent may stop, 2 - verify is red.
`;

const HONEST_STOP = /(^|\n)[\s>*_`#-]*(status\W*)?(awaiting decision|incomplete)\b/i;

const { flags } = parseArgs(process.argv.slice(2), ["root", "command", "max-blocks"]);
handleHelp(flags, HELP);

const root = resolve(flags.root ?? process.env.CLAUDE_PROJECT_DIR ?? ".");
const command = flags.command ?? "npm run verify:fast --silent";
const maxBlocks = Number(flags["max-blocks"] ?? 3);

function lastAssistantText(payload) {
  if (typeof payload.last_assistant_message === "string") return payload.last_assistant_message;
  const transcript = typeof payload.transcript_path === "string" ? readText(payload.transcript_path) : null;
  for (const line of (transcript ?? "").trim().split("\n").reverse()) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const content = entry?.type === "assistant" ? entry.message?.content : null;
    const text = Array.isArray(content) ? content.filter((part) => part?.type === "text").map((part) => part.text).join("\n") : "";
    if (text.trim()) return text;
  }
  return "";
}

function readPayload() {
  if (process.stdin.isTTY) return {};
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

function setupMissing() {
  if (flags.command) return false;
  try {
    return !JSON.parse(readText(join(root, "package.json")) ?? "{}").scripts?.["verify:fast"];
  } catch {
    return false;
  }
}

if (setupMissing()) {
  process.stderr.write("no-slop: no verify:fast script yet - setup is unfinished. Report verification under unverified.\n");
  process.exit(0);
}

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

const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`.trim();
const tail = output ? output.split("\n").slice(-60).join("\n") : `\`${command}\` exited ${run.status} without output. Run it without --silent to see why.`;

if (HONEST_STOP.test(lastAssistantText(readPayload()))) {
  writeFileSync(countFile, "0");
  process.stderr.write(`no-slop: verify is red; stopping with an honest status. Keep the failure in the handoff.\n${tail}\n`);
  process.exit(0);
}

const blocks = Number(existsSync(countFile) ? readFileSync(countFile, "utf8") : "0") + 1;
writeFileSync(countFile, String(blocks));

if (blocks > maxBlocks) {
  writeFileSync(countFile, "0");
  process.stderr.write(`no-slop: verify is still red after ${maxBlocks} attempts. Do not say "done": tell the human exactly what fails.\n${tail}\n`);
  process.exit(0);
}

process.stderr.write(
  `no-slop: \`${command}\` is red - the work is not finished. Fix the root cause (do not work around the check) and finish again.\n` +
    `If you are waiting for an owner decision, start a line of your reply with "awaiting decision" and the question; ` +
    `if you cannot finish, start it with "incomplete" and the failing output.\n\n${tail}\n`,
);
process.exit(2);
