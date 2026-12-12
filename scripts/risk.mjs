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
  return { policy: { ...DEFAULT_POLICY, ...JSON.parse(text) }, source: `docs/merge-policy.json${baseRef ? " @ base" : ""}` };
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

function removedAssertions(root, mergeBase, file) {
  const diff = git(["diff", "-U0", mergeBase, "--", file], root) ?? "";
  return diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---") && ASSERTION.test(l)).length;
}

export function assessRisk(root, mergeBase, policy) {
  const changed = changedFiles(root, mergeBase);
  const reasons = { high: [], medium: [] };
  const features = new Set();
  for (const [file, { status }] of changed) {
    const feature = file.match(/^src\/features\/([^/]+)\//)?.[1];
    if (feature) features.add(feature);
    if (matchesAny(file, policy.high)) reasons.high.push(`${file}: high path`);
    else if (matchesAny(file, policy.medium)) reasons.medium.push(`${file}: medium path`);
    else if (!matchesAny(file, policy.low)) reasons.medium.push(`${file}: not in any low path`);
    if (status === "M" && TEST_FILE.test(file) && removedAssertions(root, mergeBase, file) > 0) {
      reasons.high.push(`${file}: existing assertions changed or removed`);
    }
    if (status === "D" && TEST_FILE.test(file)) reasons.high.push(`${file}: test file deleted`);
  }
  if (features.size > 1) reasons.medium.push(`touches ${features.size} features: ${[...features].join(", ")}`);
  const { added, deleted } = changedLines(root, mergeBase, changed);
  const lines = added + deleted;
  if (lines > policy.maxChangedLines) reasons.medium.push(`${lines} changed lines > ${policy.maxChangedLines}`);
  const risk = reasons.high.length ? "high" : reasons.medium.length ? "medium" : "low";
  const planFiles = [...changed.keys()].filter((f) => matchesAny(f, policy.planRequired));
  return { risk, reasons: [...reasons.high, ...reasons.medium], files: [...changed.keys()], changedLines: lines, added, deleted, planFiles };
}
