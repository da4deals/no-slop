#!/usr/bin/env node
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { walk, readText, parseArgs, handleHelp, findDuplicates, SOURCE } from "./lib.mjs";

const HELP = `
Usage: node check-drift.mjs [project-path] [--dir src] [--max-lines 300] [--ratio 0.8] [--window 8] [--json]

Slow drift a single PR does not show. Used by the maintenance loop, not by verify.
  - files whose non-blank line count is >= ratio * max-lines (about to hit the lint limit)
  - duplicated blocks: --window consecutive non-trivial lines repeated in 2+ places
Exit: 0 - no drift, 1 - drift found, 2 - run error.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["dir", "max-lines", "ratio", "window"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");
const dir = join(root, flags.dir ?? "src");
const maxLines = Number(flags["max-lines"] ?? 300);
const ratio = Number(flags.ratio ?? 0.8);
const windowSize = Number(flags.window ?? 8);
if (!existsSync(dir)) {
  console.error(`check-drift: ${dir} not found`);
  process.exit(2);
}

const large = [];
for (const rel of walk(dir)) {
  if (!SOURCE.test(rel)) continue;
  const nonBlank = (readText(join(dir, rel)) ?? "").split("\n").filter((l) => l.trim()).length;
  if (nonBlank >= ratio * maxLines) large.push({ file: `${flags.dir ?? "src"}/${rel}`, lines: nonBlank });
}
const duplicates = findDuplicates(root, flags.dir ?? "src", windowSize);

const result = { large, duplicates };
if (flags.json) console.log(JSON.stringify(result, null, 2));
else if (large.length || duplicates.length) {
  console.log("check-drift: drift found");
  for (const l of large) console.log(`  x ${l.file}: ${l.lines} lines (limit ${maxLines}) - check for unrelated responsibilities; proximity alone does not require a split`);
  for (const d of result.duplicates) console.log(`  x duplicate ${windowSize}+ lines: ${d} - share only if both copies must change together (structure.md → Moves)`);
} else console.log("check-drift: ok");
process.exit(large.length || duplicates.length ? 1 : 0);
