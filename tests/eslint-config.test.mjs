import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), "no-slop-lint-"));
  execFileSync("node", [join(skill, "scripts", "init.mjs"), dir], { stdio: "ignore" });
  symlinkSync(join(skill, "node_modules"), join(dir, "node_modules"));
  const tsconfig = {
    extends: "./tsconfig.strict.json",
    compilerOptions: { target: "es2022", module: "esnext", moduleResolution: "bundler", jsx: "react-jsx", lib: ["es2023", "dom"], types: [] },
    include: ["src"],
  };
  files["tsconfig.json"] = JSON.stringify(tsconfig);
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
  return dir;
}

async function lint(files) {
  const dir = project(files);
  const results = await new ESLint({ cwd: dir }).lintFiles(Object.keys(files).filter((file) => file !== "tsconfig.json"));
  const byFile = {};
  for (const r of results) byFile[r.filePath.slice(dir.length + 1)] = r.messages.map((m) => m.ruleId ?? m.message);
  return byFile;
}

test("template lint: anti-slop bans outside platform, allowed inside", async () => {
  const out = await lint({
    "src/features/a/model/x.ts": [
      "export const n = JSON.parse('1') as number;",
      "export const k = [1] as const;",
      "export function f(input: unknown): number { return input === 1 ? 1 : 0; }",
      "export function g(cause: unknown): string { return String(cause); }",
      "export function h(): Promise<unknown> { return Promise.resolve(1); }",
      "export type Bag = Record<string, unknown>;",
      "export const r = Reflect.get({ a: 1 }, 'a');",
      "",
    ].join("\n"),
    "src/platform/parse/index.ts": [
      "export function isNumber(value: unknown): value is number { return typeof value === 'number'; }",
      "export const n = JSON.parse('1') as number;",
      "",
    ].join("\n"),
  });
  const model = out["src/features/a/model/x.ts"];
  assert.equal(model.filter((r) => r === "@typescript-eslint/consistent-type-assertions").length, 1, model.join());
  assert.equal(model.filter((r) => r === "no-restricted-syntax").length, 3, model.join());
  assert.ok(model.includes("no-restricted-properties"), model.join());
  assert.deepEqual(out["src/platform/parse/index.ts"], []);
});

test("template lint: module mocking is banned in tests", async () => {
  const out = await lint({
    "src/features/a/a.test.ts": "import { vi, it } from 'vitest';\nvi.mock('./model/x');\nit('x', () => undefined);\n",
  });
  assert.ok(out["src/features/a/a.test.ts"].includes("no-restricted-syntax"), out["src/features/a/a.test.ts"].join());
});

test("template lint: shared owns scheduling, platform owns I/O and its timeouts", async () => {
  const out = await lint({
    "src/shared/io.ts": "export const load = () => fetch('/data');\nconsole.log('data');\n",
    "src/shared/delay.ts": "export const delay = () => setTimeout(() => undefined, 10);\n",
    "src/platform/http.ts": "export const load = () => fetch('/data');\n",
    "src/platform/delay.ts": "export const delay = () => setTimeout(() => undefined, 10);\n",
    "src/platform/effect.ts": "import { useEffect } from 'react';\nexport const use = useEffect;\n",
  });
  assert.ok(out["src/shared/io.ts"].includes("no-restricted-globals"));
  assert.ok(out["src/shared/io.ts"].includes("no-console"));
  assert.deepEqual(out["src/shared/delay.ts"], []);
  assert.deepEqual(out["src/platform/http.ts"], []);
  assert.deepEqual(out["src/platform/delay.ts"], []);
  assert.ok(out["src/platform/effect.ts"].includes("no-restricted-imports"), out["src/platform/effect.ts"].join());
});

test("template lint: JS features and browser tests receive the relevant rules", async () => {
  const out = await lint({
    "src/features/a/load.js": "export const load = () => fetch('/data');\n",
    "src/features/a/view.jsx": "export const View = () => <button onClick={() => window.fetch('/data')} />;\n",
    "e2e/save.spec.ts": "test.only('save', async () => {});\n",
  });
  assert.deepEqual(out["src/features/a/load.js"], ["no-restricted-globals"]);
  assert.deepEqual(out["src/features/a/view.jsx"], ["no-restricted-properties"]);
  assert.deepEqual(out["e2e/save.spec.ts"], ["no-restricted-syntax"]);
});
