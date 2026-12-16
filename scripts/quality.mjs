import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, posix } from "node:path";
import { walk, readText, TEST_FILE, SOURCE, matchesAny, findDuplicates } from "./lib.mjs";

export const HIGH_COMPLEXITY = 5;
export const DUPLICATE_WINDOW = 8;
export const ENTRY_GLOBS = ["src/main.*", "src/index.*", "src/app/**"];

export const LONG_FUNCTION = 30;

export const METRICS = {
  complexFunctions: {
    what: `functions with cyclomatic complexity above ${HIGH_COMPLEXITY}`,
    fix: "remove the redundant decisions this change added or extract a cohesive responsibility; don't split only to lower the count; if the complexity is essential, show it to the owner, who decides on the baseline",
  },
  longFunctions: {
    what: `functions longer than ${LONG_FUNCTION} lines`,
    fix: "remove what the change made redundant or extract a cohesive responsibility; don't split only to lower the count; if the complexity is essential, show it to the owner, who decides on the baseline",
  },
  unusedExports: {
    what: "exports nothing in src/ imports",
    fix: "delete the listed exports, or stop exporting them",
  },
  duplicateBlocks: {
    what: `${DUPLICATE_WINDOW}-line blocks repeated in 2+ places`,
    fix: "share a block only if both copies must change together (structure.md → Moves); similar code that evolves independently stays separate",
  },
};

const DECISIONS = new Set([
  "IfStatement", "ConditionalExpression", "ForStatement", "ForInStatement", "ForOfStatement",
  "WhileStatement", "DoWhileStatement", "CatchClause", "LogicalExpression", "AssignmentPattern",
]);
const LOGICAL_ASSIGN = new Set(["&&=", "||=", "??="]);
const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
const RESOLVE_EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];

export function loadParser(root) {
  try {
    return createRequire(join(root, "package.json"))("typescript-eslint").parser;
  } catch {
    return null;
  }
}

function children(node) {
  const out = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent" || key === "loc" || key === "range") continue;
    if (Array.isArray(value)) out.push(...value.filter((v) => v && typeof v.type === "string"));
    else if (value && typeof value.type === "string") out.push(value);
  }
  return out;
}

function isDecision(node) {
  if (node.type === "SwitchCase") return node.test !== null;
  if (node.type === "AssignmentExpression") return LOGICAL_ASSIGN.has(node.operator);
  return DECISIONS.has(node.type);
}

function functionName(node, parent) {
  if (node.id?.name) return node.id.name;
  if (parent?.type === "VariableDeclarator" && parent.id.type === "Identifier") return parent.id.name;
  if (["MethodDefinition", "Property", "PropertyDefinition"].includes(parent?.type)) return parent.key.name ?? "<computed>";
  return "<anonymous>";
}

function collectFunctions(ast, file) {
  const functions = [];
  const visit = (node, parent, current) => {
    let owner = current;
    if (FUNCTIONS.has(node.type)) {
      owner = { file, line: node.loc.start.line, lines: node.loc.end.line - node.loc.start.line + 1, name: functionName(node, parent), complexity: 1 };
      functions.push(owner);
    } else if (owner && isDecision(node)) owner.complexity += 1;
    for (const child of children(node)) visit(child, node, owner);
  };
  visit(ast, null, null);
  return functions;
}

const nameOf = (n) => n.name ?? n.value;

function declaredNames(node) {
  if (node.type === "VariableDeclaration") return node.declarations.filter((d) => d.id.type === "Identifier").map((d) => d.id.name);
  return node.id?.name ? [node.id.name] : [];
}

function collectModuleEdges(ast) {
  const exports = [];
  const imports = [];
  const visit = (node) => {
    if (node.type === "ImportDeclaration") {
      for (const s of node.specifiers) {
        if (s.type === "ImportSpecifier") imports.push({ source: node.source.value, name: nameOf(s.imported) });
        if (s.type === "ImportNamespaceSpecifier") imports.push({ source: node.source.value, name: "*" });
      }
    } else if (node.type === "ExportNamedDeclaration") {
      if (node.declaration) for (const name of declaredNames(node.declaration)) exports.push({ name, line: node.loc.start.line });
      for (const s of node.specifiers) {
        exports.push({ name: nameOf(s.exported), line: node.loc.start.line });
        if (node.source) imports.push({ source: node.source.value, name: nameOf(s.local) });
      }
    } else if (node.type === "ExportAllDeclaration") imports.push({ source: node.source.value, name: "*" });
    else if (node.type === "ImportExpression" && node.source.type === "Literal") imports.push({ source: node.source.value, name: "*" });
    for (const child of children(node)) visit(child);
  };
  visit(ast);
  return { exports, imports };
}

function resolveImport(from, spec, files) {
  if (!spec.startsWith(".")) return null;
  const base = posix.join(posix.dirname(from), spec);
  const stem = base.replace(/\.(m|c)?jsx?$/, "");
  const candidates = [base, ...RESOLVE_EXTS.map((e) => stem + e), ...RESOLVE_EXTS.map((e) => `${base}/index${e}`)];
  return candidates.find((c) => files.has(c)) ?? null;
}

function findUnusedExports(modules) {
  const files = new Set(modules.keys());
  const used = new Set();
  const looseNames = new Set();
  for (const [file, { imports }] of modules) {
    for (const { source, name } of imports) {
      const target = resolveImport(file, source, files);
      if (target) used.add(`${target}#${name}`);
      else looseNames.add(name);
    }
  }
  const unused = [];
  for (const [file, { exports, test }] of modules) {
    if (test || matchesAny(file, ENTRY_GLOBS) || used.has(`${file}#*`)) continue;
    for (const { name, line } of exports) {
      if (!used.has(`${file}#${name}`) && !looseNames.has(name)) unused.push({ file, line, name });
    }
  }
  return unused;
}

export function measure(root, parser) {
  const src = join(root, "src");
  const modules = new Map();
  const functions = [];
  const errors = [];
  for (const rel of existsSync(src) ? walk(src) : []) {
    if (!SOURCE.test(rel) || rel.endsWith(".d.ts")) continue;
    const file = `src/${rel}`;
    const code = readText(join(src, rel)) ?? "";
    let ast;
    try {
      ast = parser.parseForESLint(code, { filePath: file, jsx: /x$/.test(rel), loc: true, range: true }).ast;
    } catch (e) {
      errors.push(`${file}: ${e.message}`);
      continue;
    }
    const test = TEST_FILE.test(rel);
    modules.set(file, { ...collectModuleEdges(ast), test });
    if (test) continue;
    functions.push(...collectFunctions(ast, file));
  }
  const complex = functions.filter((f) => f.complexity > HIGH_COMPLEXITY).sort((a, b) => b.complexity - a.complexity);
  const long = functions.filter((f) => f.lines > LONG_FUNCTION).sort((a, b) => b.lines - a.lines);
  const unused = findUnusedExports(modules);
  const duplicates = findDuplicates(root, "src", DUPLICATE_WINDOW, (rel) => !TEST_FILE.test(rel));
  return {
    sourceFiles: [...modules.values()].filter((m) => !m.test).length,
    errors,
    metrics: {
      complexFunctions: complex.length,
      longFunctions: long.length,
      unusedExports: unused.length,
      duplicateBlocks: duplicates.length,
    },
    details: { complex, long, unused, duplicates },
  };
}

export function compare(current, baseline) {
  const regressions = [];
  const improvements = [];
  for (const key of Object.keys(METRICS)) {
    const was = baseline[key];
    if (typeof was !== "number") {
      regressions.push({ key, was: "missing", now: current[key] });
      continue;
    }
    if (current[key] > was) regressions.push({ key, was, now: current[key] });
    else if (current[key] < was) improvements.push({ key, was, now: current[key] });
  }
  return { regressions, improvements };
}
