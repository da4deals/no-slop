#!/usr/bin/env node
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { walk, readText, parseArgs, handleHelp } from "./lib.mjs";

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

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const TRIVIAL = /^[\s{}()[\];,]*$|^(import|export \{|\} from)\b/;
const large = [];
const seen = new Map();
const dupes = new Map();

for (const rel of walk(dir)) {
  if (!SOURCE.test(rel)) continue;
  const file = `${flags.dir ?? "src"}/${rel}`;
  const lines = (readText(join(dir, rel)) ?? "").split("\n");
  const nonBlank = lines.filter((l) => l.trim()).length;
  if (nonBlank >= ratio * maxLines) large.push({ file, lines: nonBlank });
  const code = lines.map((l, i) => ({ text: l.trim().replace(/\s+/g, " "), line: i + 1 })).filter((l) => !TRIVIAL.test(l.text));
  let lastEnd = -1;
  for (let i = 0; i + windowSize <= code.length; i++) {
    const key = code.slice(i, i + windowSize).map((l) => l.text).join("\n");
    const here = { file, line: code[i].line };
    const first = seen.get(key);
    if (!first) {
      seen.set(key, here);
      continue;
    }
    if (first.file === file && code[i].line <= lastEnd) continue;
    const pair = `${first.file}:${first.line} <-> ${file}:${here.line}`;
    const pairKey = `${first.file}|${file}`;
    if (!dupes.has(pairKey)) dupes.set(pairKey, pair);
    lastEnd = code[i + windowSize - 1].line;
  }
}

const result = { large, duplicates: [...dupes.values()] };
if (flags.json) console.log(JSON.stringify(result, null, 2));
else if (large.length || dupes.size) {
  console.log("check-drift: drift found");
  for (const l of large) console.log(`  x ${l.file}: ${l.lines} lines (limit ${maxLines}) - split before it hits the limit`);
  for (const d of result.duplicates) console.log(`  x duplicate ${windowSize}+ lines: ${d} - extract, or move to shared/ if 2+ features use it`);
} else console.log("check-drift: ok");
process.exit(large.length || dupes.size ? 1 : 0);
