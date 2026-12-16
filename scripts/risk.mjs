import { join } from "node:path";
import { git, readText, changedFiles, matchesAny, TEST_FILE } from "./lib.mjs";

export const DEFAULT_POLICY = {
  stage: "block",
  maxChangedLines: 400,
  high: [],
  medium: [],
  low: ["src/features/**"],
  planRequired: [],
};

const LOCKFILES = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|npm-shrinkwrap\.json)$/;
const ASSERTION = /\b(expect|assert)\w*\s*\(|\.to[A-Z]\w*\(|\.(toBe|toEqual|toMatch)\w*/;

export function loadPolicy(root, baseRef) {
  const text = baseRef ? git(["show", `${baseRef}:docs/merge-policy.json`], root) : readText(join(root, "docs", "merge-policy.json"));
  if (text === null) return { policy: DEFAULT_POLICY, source: "default" };
  const policy = JSON.parse(text);
  if (!["block", "approve", "merge"].includes(policy?.stage)) throw new Error("stage must be block, approve or merge");
  if (!Number.isSafeInteger(policy.maxChangedLines) || policy.maxChangedLines < 1) throw new Error("invalid maxChangedLines");
  for (const key of ["high", "medium", "low", "planRequired"]) {
    if (!Array.isArray(policy[key]) || policy[key].some((g) => typeof g !== "string" || !g.trim())) throw new Error("invalid " + key + " globs");
  }
  return { policy, source: `docs/merge-policy.json${baseRef ? " @ base" : ""}` };
}

function changedLines(root, mergeBase, changed) {
  let added = 0;
  let deleted = 0;
  for (const line of (git(["diff", "--numstat", mergeBase], root) ?? "").split("\n")) {
    const [add, del, file] = line.split("\t");
    if (!file || LOCKFILES.test(file) || add === "-") continue;
    added += Number(add);
    deleted += Number(del);
  }
  for (const [file, { status }] of changed) {
    if (status !== "A" || LOCKFILES.test(file)) continue;
    if (git(["ls-files", "--error-unmatch", file], root) !== null) continue;
    added += (readText(join(root, file)) ?? "").split("\n").length;
  }
  return { added, deleted };
}

function removedAssertions(root, mergeBase, file, old) {
  const diff = git(["diff", "-M", "-U0", mergeBase, "--", old, file], root);
  if (diff === null) throw new Error("cannot compare assertions in " + file);
  return diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---") && ASSERTION.test(l)).length;
}

export function assessRisk(root, mergeBase, policy) {
  const changed = changedFiles(root, mergeBase);
  const reasons = { high: [], medium: [] };
  const features = new Set();
  const paths = new Set();
  for (const [file, { status, old }] of changed) {
    paths.add(file);
    paths.add(old);
    if (["M", "R"].includes(status) && TEST_FILE.test(old) && removedAssertions(root, mergeBase, file, old) > 0) {
      reasons.high.push(`${file}: existing assertions changed or removed`);
    }
    if (status !== "A" && TEST_FILE.test(old)) {
      reasons.medium.push(`${old}: review existing test changes, including selection and fixtures`);
    }
    if ((status === "D" || !TEST_FILE.test(file)) && TEST_FILE.test(old)) reasons.high.push(`${old}: test file deleted`);
  }
  for (const file of paths) {
    const feature = file.match(/^src\/features\/([^/]+)\//)?.[1];
    if (feature) features.add(feature);
    if (matchesAny(file, policy.high)) reasons.high.push(`${file}: high path`);
    else if (matchesAny(file, policy.medium)) reasons.medium.push(`${file}: medium path`);
    else if (!matchesAny(file, policy.low)) reasons.medium.push(`${file}: not in any low path`);
    if (file.endsWith("/FEATURE.md")) reasons.high.push(`${file}: feature contract changed`);
  }
  if (features.size > 1) reasons.medium.push(`touches ${features.size} features: ${[...features].join(", ")}`);
  const { added, deleted } = changedLines(root, mergeBase, changed);
  const lines = added + deleted;
  if (lines > policy.maxChangedLines) reasons.medium.push(`${lines} changed lines > ${policy.maxChangedLines}`);
  const risk = reasons.high.length ? "high" : reasons.medium.length ? "medium" : "low";
  const planFiles = [...paths].filter((f) => matchesAny(f, policy.planRequired));
  return { risk, reasons: [...reasons.high, ...reasons.medium], files: [...paths], changedLines: lines, added, deleted, planFiles };
}
