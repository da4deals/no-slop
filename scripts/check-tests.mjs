#!/usr/bin/env node
import ts from "typescript";
import { join, resolve } from "node:path";
import { git, readText, parseArgs, handleHelp, TEST_FILE, findBase, changedFiles } from "./lib.mjs";

const HELP = `
Usage: node check-tests.mjs [project-path] [--base main]

Compares the working tree (including uncommitted changes) with the merge-base
of --base (default: main, then master). Fails if:
  - a test file was deleted
  - the number of tests (it/test/def test_) in any changed test file went down
  - skip/only/xit/xdescribe/test.todo/@pytest.mark.skip was added
Exit: 0 - ok, 1 - violations (needs human review), 2 - not a git repo / no base.
`;

const { positional, flags } = parseArgs(process.argv.slice(2), ["base"]);
handleHelp(flags, HELP);
const root = resolve(positional[0] ?? ".");

if (git(["rev-parse", "--is-inside-work-tree"], root) === null) {
  console.error("check-tests: not a git repository");
  process.exit(2);
}
const found = findBase(root, flags.base ?? process.env.NO_SLOP_BASE);
if (found.error) {
  console.error(`check-tests: ${found.error}`);
  process.exit(2);
}
const { base, mergeBase } = found;

const DISABLED = new Set(["only", "skip", "skipIf", "runIf", "todo", "fixme", "fails", "fail"]);
const SHORTCUT = new Set(["xit", "xdescribe", "fit", "fdescribe"]);

function inspect(path, text) {
  const disabled = [];
  if (path.endsWith(".py")) {
    for (const match of text.matchAll(/@pytest\.mark\.(?:skip|xfail)\w*/g)) {
      disabled.push({ marker: match[0], line: text.slice(0, match.index).split("\n").length });
    }
    return { count: (text.match(/^\s*(async\s+)?def\s+test_/gm) ?? []).length, disabled };
  }
  if (path.endsWith(".go")) return { count: (text.match(/^func Test\w*\s*\(/gm) ?? []).length, disabled };
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  const aliases = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const entry of bindings.elements) aliases.set(entry.name.text, entry.propertyName?.text ?? entry.name.text);
    }
  }
  let count = 0;
  function inspectCall(node) {
    let callee = node.expression;
    const table = ts.isCallExpression(callee) ? callee.arguments[0] : undefined;
    if (ts.isCallExpression(callee)) callee = callee.expression;
    const chain = [];
    while (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
      const key = ts.isPropertyAccessExpression(callee) ? callee.name : callee.argumentExpression;
      if (!ts.isIdentifier(key) && !ts.isStringLiteral(key)) return;
      chain.unshift(key.text);
      callee = callee.expression;
    }
    if (!ts.isIdentifier(callee)) return;
    const name = aliases.get(callee.text) ?? callee.text;
    if (!["it", "test", "describe", "suite"].includes(name) && !SHORTCUT.has(name)) return;
    const marker = SHORTCUT.has(name) ? name : chain.find((key) => DISABLED.has(key));
    if (marker) {
      if (!ts.isCallExpression(node.expression)) {
        disabled.push({ marker, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
      }
      return;
    }
    if (!["test", "it"].includes(name)) return;
    if (table && chain.at(-1) === "each") count += ts.isArrayLiteralExpression(table) ? table.elements.length : 1;
    else if (!table && chain.every((key) => ["concurrent", "sequential"].includes(key))) count++;
  }
  function visit(node) {
    if (ts.isCallExpression(node)) inspectCall(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { count, disabled };
}

const problems = [];

const changed = changedFiles(root, mergeBase);

for (const [file, { status, old }] of changed) {
  if (!TEST_FILE.test(file) && !TEST_FILE.test(old)) continue;
  const prev = status === "A" ? "" : git(["show", `${mergeBase}:${old}`], root) ?? "";
  const curr = status === "D" ? "" : readText(join(root, file)) ?? "";
  if (status === "D") problems.push(`test file deleted: ${old}`);
  if (status === "R" && !TEST_FILE.test(file)) problems.push(`test file renamed to a non-test file: ${old} -> ${file}`);
  const { count: before, disabled: prior } = inspect(old, prev);
  const { count: after, disabled } = inspect(file, curr);
  if (status !== "D" && TEST_FILE.test(file) && after < before) {
    problems.push(`fewer tests in ${file}: ${before} -> ${after}`);
  }
  for (const { marker, line } of disabled) {
    const existing = prior.findIndex((entry) => entry.marker === marker);
    if (existing < 0) problems.push(`skip/only added: ${file}:${line}: ${marker}`);
    else prior.splice(existing, 1);
  }
}

if (problems.length) {
  console.log(`check-tests (base ${base}): ${problems.length} violation(s) - needs human review:`);
  for (const p of problems) console.log(`  x ${p}`);
  console.log("\nRestore required coverage. For intentional retirement, document the exact cases and retained guarantees for the owner. A decision record does not override this check.");
  process.exit(1);
}
console.log(`check-tests (base ${base}): ok`);
