#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { handleHelp, parseArgs, readText } from "./lib.mjs";
import { workspaceDirs } from "./workspaces.mjs";

const { positional, flags } = parseArgs(process.argv.slice(2));
handleHelp(flags, "Usage: node tools/no-slop/check-boundaries.mjs [project-path]\nCheck src/ imports relative to each npm package with the root dependency-cruiser policy.");
const root = resolve(positional[0] ?? ".");
const members = workspaceDirs(root, JSON.parse(readText(join(root, "package.json"))));
const config = join(root, ".dependency-cruiser.cjs");
const binary = join(root, "node_modules/.bin/depcruise");
for (const dir of [".", ...members]) {
  const cwd = join(root, dir);
  if (!existsSync(join(cwd, "src"))) continue;
  console.log("boundaries: " + dir);
  const result = spawnSync(binary, ["src", "--config", config], { cwd, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 2);
}
