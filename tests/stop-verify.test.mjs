import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/stop-verify.mjs", import.meta.url));

function project(context, scripts = { "verify:fast": "node -e \"process.exit(1)\"" }) {
  const dir = mkdtempSync(join(tmpdir(), "no-slop-stop-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts }));
  return dir;
}

function stop(dir, payload = {}, ...args) {
  const result = spawnSync(process.execPath, [script, "--root", dir, ...args], { input: JSON.stringify(payload), encoding: "utf8" });
  return { status: result.status, err: result.stderr };
}

const red = ["--command", "node -e \"console.log('typecheck failed'); process.exit(1)\""];

test("stop-verify lets setup finish before verify exists", (context) => {
  const dir = project(context, {});
  const result = stop(dir);
  assert.equal(result.status, 0);
  assert.match(result.err, /setup is unfinished/);
});

test("stop-verify blocks a red stop and explains how to stop honestly", (context) => {
  const dir = project(context);
  const result = stop(dir, { last_assistant_message: "Done. Ready for review." }, ...red);
  assert.equal(result.status, 2);
  assert.match(result.err, /typecheck failed/);
  assert.match(result.err, /awaiting decision/);
});

test("stop-verify allows awaiting decision or incomplete while red", (context) => {
  const dir = project(context);
  assert.equal(stop(dir, { last_assistant_message: "awaiting decision: approve the invoices contract?" }, ...red).status, 0);
  assert.equal(stop(dir, { last_assistant_message: "Summary of work.\n\n**Status: incomplete** - smoke flow fails" }, ...red).status, 0);
  assert.equal(stop(dir, { last_assistant_message: "The contract is incomplete, so I filled it in. Ready for review." }, ...red).status, 2);
});

test("stop-verify reads the last assistant text from the transcript", (context) => {
  const dir = project(context);
  const transcript = join(dir, "transcript.jsonl");
  const entry = (type, text) => JSON.stringify({ type, message: { role: type, content: [{ type: "text", text }] } });
  writeFileSync(transcript, [entry("assistant", "Ready for review."), entry("user", "ok"), entry("assistant", "Incomplete: smoke fails.")].join("\n"));
  assert.equal(stop(dir, { transcript_path: transcript }, ...red).status, 0);
  writeFileSync(transcript, [entry("assistant", "Incomplete: smoke fails."), entry("assistant", "All done.")].join("\n"));
  assert.equal(stop(dir, { transcript_path: transcript }, ...red).status, 2);
});

test("stop-verify explains a command that fails without output", (context) => {
  const dir = project(context);
  const result = stop(dir, {}, "--command", "node -e \"process.exit(3)\"");
  assert.equal(result.status, 2);
  assert.match(result.err, /exited 3 without output/);
});

test("stop-verify rechecks the command, staged files and untracked contents", (context) => {
  const dir = project(context);
  const check = ["--command", "node check.cjs"];
  const file = join(dir, "check.cjs");
  const write = (status) => writeFileSync(file, "process.exit(" + status + ")");
  for (const staged of [false, true]) {
    for (const status of [0, 1]) {
      write(status);
      if (staged) execFileSync("git", ["add", "check.cjs"], { cwd: dir });
      assert.equal(stop(dir, {}, ...check).status, status ? 2 : 0);
    }
  }
  write(0);
  assert.equal(stop(dir, {}, ...check).status, 0);
  assert.equal(stop(dir, {}, ...red).status, 2);
});

test("an explicit pause avoids running the whole workspace and conflicting readiness claims still verify", (context) => {
  const dir = project(context);
  const check = ["--command", 'node -e "require(\'fs\').writeFileSync(\'ran\',\'yes\');process.exit(1)"'];
  assert.equal(stop(dir, { last_assistant_message: "awaiting decision\nWhich contract?" }, ...check).status, 0);
  assert.equal(existsSync(join(dir, "ran")), false);
  assert.equal(stop(dir, { last_assistant_message: "ready for review\nIncomplete test history" }, ...check).status, 2);
  assert.equal(existsSync(join(dir, "ran")), true);
});
