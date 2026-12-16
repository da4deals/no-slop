import { readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { execFileSync } from "node:child_process";

export const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".DS_Store", "dist", "build", "coverage", ".next", ".turbo", "target", ".venv", "venv", "__pycache__",
]);

export function* walk(dir, root = dir) {
  for (const name of readdirSync(dir)) {
    if (IGNORED_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full, root);
    else if (st.isFile()) yield relative(root, full).split(sep).join("/");
  }
}

export function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

export function readText(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

export function parseArgs(argv, valueFlags = []) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      if (valueFlags.includes(key)) flags[key] = argv[++i];
      else flags[key] = true;
    } else positional.push(a);
  }
  return { positional, flags };
}

export function handleHelp(flags, text) {
  if (flags.help || flags.h) {
    console.log(text.trim());
    process.exit(0);
  }
}

export const TEST_FILE = /(\.(test|spec)\.[cm]?[jt]sx?$)|(^|\/)test_[^/]*\.py$|(_test\.(py|go)$)/;

export function findBase(root, baseFlag) {
  const candidates = baseFlag ? [baseFlag] : ["main", "master", "origin/main", "origin/master"];
  const base = candidates.find((b) => git(["rev-parse", "--verify", "--quiet", b], root) !== null);
  if (!base) return { error: `base branch not found (${candidates.join(", ")})` };
  const mergeBase = git(["merge-base", base, "HEAD"], root)?.trim();
  if (!mergeBase) return { error: "no merge-base with the base branch" };
  return { base, mergeBase };
}

export function changedFiles(root, mergeBase) {
  const changed = new Map();
  const diff = git(["diff", "--name-status", "-z", "-M", mergeBase], root);
  const untracked = git(["ls-files", "-z", "--others", "--exclude-standard"], root);
  if (diff === null || untracked === null) throw new Error("cannot enumerate changed files");
  const parts = diff.split("\0");
  for (let i = 0; i < parts.length - 1;) {
    const status = parts[i++][0];
    const old = parts[i++];
    const file = status === "R" ? parts[i++] : old;
    changed.set(file, { status, old });
  }
  for (const file of untracked.split("\0").filter(Boolean)) changed.set(file, { status: "A", old: file });
  return changed;
}

export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export const matchesAny = (file, globs) => globs.some((g) => globToRegExp(g).test(file));

export const ARTIFACT_KEYS = ["criteria", "plan", "ran", "files", "tests added", "tests changed", "deps", "new checks", "unverified"];

export function parseArtifacts(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => /^\s*(#+\s*)?Artifacts\s*$/.test(l));
  if (start === -1) return { error: "no Artifacts block" };
  const fields = {};
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\s*#/.test(line) || /^```/.test(line.trim())) break;
    const top = line.match(/^- ([a-z ]+):\s*(.*)$/);
    if (top && ARTIFACT_KEYS.includes(top[1])) {
      if (top[1] in fields) return { error: "duplicate field: " + top[1] };
      current = top[1];
      fields[current] = top[2].trim() ? [top[2].trim()] : [];
      continue;
    }
    const sub = line.match(/^\s+- (.+)$/);
    if (sub && current) fields[current].push(sub[1].trim());
  }
  const missing = ARTIFACT_KEYS.filter((k) => !(k in fields));
  return missing.length ? { error: `missing fields: ${missing.join(", ")}`, fields } : { fields };
}

export const isNone = (values) => values.length === 0 || (values.length === 1 && /^none$/i.test(values[0]));

export const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const TRIVIAL = /^[\s{}()[\];,]*$|^(import|export \{|\} from)\b/;

export function findDuplicates(root, dirRel, windowSize, include = () => true) {
  const dir = join(root, dirRel);
  if (!existsSync(dir)) return [];
  const seen = new Map();
  const pairs = new Map();
  for (const rel of walk(dir)) {
    if (!SOURCE.test(rel) || !include(rel)) continue;
    const file = `${dirRel}/${rel}`;
    const code = (readText(join(dir, rel)) ?? "")
      .split("\n")
      .map((l, i) => ({ text: l.trim().replace(/\s+/g, " "), line: i + 1 }))
      .filter((l) => !TRIVIAL.test(l.text));
    let lastEnd = -1;
    for (let i = 0; i + windowSize <= code.length; i++) {
      const key = code.slice(i, i + windowSize).map((l) => l.text).join("\n");
      const first = seen.get(key);
      if (!first) {
        seen.set(key, { file, line: code[i].line });
        continue;
      }
      if (first.file === file && code[i].line <= lastEnd) continue;
      const pairKey = `${first.file}|${file}`;
      if (!pairs.has(pairKey)) pairs.set(pairKey, `${first.file}:${first.line} <-> ${file}:${code[i].line}`);
      lastEnd = code[i + windowSize - 1].line;
    }
  }
  return [...pairs.values()];
}
