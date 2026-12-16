import tseslint from "typescript-eslint";
import noSlop from "./tools/eslint-rules/index.mjs";

const skipTests =
  "Do not skip tests. If a test is wrong, fix it and attach an artifact to the PR.";
const timerFix =
  "A timer used as a timing fix hides an architecture clash. Find the cause; if a delay is genuinely needed, use the wrapper in src/shared/ (I/O timeouts and retries belong in src/platform/).";
const noEffect =
  "useEffect is banned in product code. Use a hook from src/shared/ or propose a new one.";
const noMock =
  "Module mocking ties tests to file layout and hides the real seam. Pass the dependency in, or fake it behind its src/platform/ wrapper.";
const parseAtBoundary =
  "Untyped values are parsed into typed values in src/platform/. Use the parsed type here.";
const languageOptions = {
  parser: tseslint.parser,
  parserOptions: { tsconfigRootDir: import.meta.dirname },
};

const restrictedSyntax = [
  {
    selector:
      "CallExpression[callee.object.name=/^(it|test|describe)$/][callee.property.name=/^(skip|only|todo)$/]",
    message: skipTests,
  },
  {
    selector: "CallExpression[callee.name=/^(xit|xdescribe|fit|fdescribe)$/]",
    message: skipTests,
  },
  {
    selector: "CatchClause > BlockStatement[body.length=0]",
    message:
      "An empty catch hides the error. Handle it or pass it to platform/logger.",
  },
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message:
      "XSS risk. Sanitize only with a library from docs/deps.md, through a wrapper in shared/.",
  },
  {
    selector:
      "CallExpression[callee.object.name=/^(vi|jest)$/][callee.property.name=/^(mock|doMock|unstable_mockModule)$/]",
    message: noMock,
  },
];

const untypedOutsidePlatform = [
  {
    selector:
      ":function > Identifier[name!=/^(cause|error)$/] > TSTypeAnnotation > TSUnknownKeyword",
    message: parseAtBoundary,
  },
  {
    selector: ":function > TSTypeAnnotation TSUnknownKeyword",
    message: parseAtBoundary,
  },
  {
    selector:
      "TSTypeReference[typeName.name='Record'] > TSTypeParameterInstantiation > :matches(TSUnknownKeyword, TSAnyKeyword, TSObjectKeyword)",
    message: parseAtBoundary,
  },
  {
    selector:
      "TSIndexSignature > TSTypeAnnotation > :matches(TSUnknownKeyword, TSAnyKeyword, TSObjectKeyword)",
    message: parseAtBoundary,
  },
];

const ioGlobals = [
  { name: "fetch", message: "Network access only through src/platform/http." },
  {
    name: "localStorage",
    message: "Storage only through src/platform/storage.",
  },
  {
    name: "sessionStorage",
    message: "Storage only through src/platform/storage.",
  },
];
const timers = [
  { name: "setTimeout", message: timerFix },
  { name: "setInterval", message: "Use the wrapper in src/shared/." },
  { name: "requestAnimationFrame", message: timerFix },
  { name: "requestIdleCallback", message: timerFix },
];

function globalProperties(globals) {
  return globals.flatMap(({ name, message }) =>
    ["window", "globalThis"].map((object) => ({
      object,
      property: name,
      message,
    })),
  );
}

const ioProperties = [
  ...globalProperties(ioGlobals),
  {
    object: "process",
    property: "env",
    message: "Env only through src/platform/env (it validates).",
  },
  { object: "Reflect", property: "get", message: parseAtBoundary },
  {
    object: "Reflect",
    property: "apply",
    message: "Call the typed function directly.",
  },
];
const effectProperties = [
  { object: "React", property: "useEffect", message: noEffect },
  { object: "React", property: "useLayoutEffect", message: noEffect },
];
const schedulingProperties = [...globalProperties(timers), ...effectProperties];

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "build/**",
      "coverage/**",
      "node_modules/**",
      "tools/**",
      "prototypes/**",
      "*.config.*",
      ".dependency-cruiser.cjs",
    ],
  },
  { linterOptions: { noInlineConfig: true } },
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    extends: [...tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
  },
  {
    files: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    languageOptions,
    plugins: { "no-slop": noSlop, "@typescript-eslint": tseslint.plugin },
    rules: {
      "no-slop/no-comments": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      "no-console": "error",
      "no-eval": "error",
      "no-new-func": "error",
      complexity: ["error", 10],
      "max-depth": ["error", 3],
      "max-lines": ["error", { max: 300, skipBlankLines: true }],
      "max-lines-per-function": ["error", { max: 50, skipBlankLines: true }],
      "no-restricted-syntax": [
        "error",
        ...restrictedSyntax,
        ...untypedOutsidePlatform,
      ],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],
      "no-restricted-globals": ["error", ...ioGlobals, ...timers],
      "no-restricted-properties": [
        "error",
        ...ioProperties,
        ...schedulingProperties,
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              importNames: ["useEffect", "useLayoutEffect"],
              message: noEffect,
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/shared/**"],
    rules: {
      "no-restricted-globals": ["error", ...ioGlobals],
      "no-restricted-properties": ["error", ...ioProperties],
      "no-restricted-imports": "off",
    },
  },
  {
    files: ["src/platform/**"],
    rules: {
      "no-restricted-globals": "off",
      "no-restricted-properties": ["error", ...effectProperties],
      "no-console": "off",
      "no-restricted-syntax": ["error", ...restrictedSyntax],
      "@typescript-eslint/consistent-type-assertions": "off",
    },
  },
  {
    files: ["src/**/*.test.*", "src/**/*.spec.*"],
    rules: {
      "max-lines-per-function": "off",
      "no-restricted-globals": "off",
      "@typescript-eslint/consistent-type-assertions": "off",
    },
  },
  {
    files: ["e2e/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    languageOptions,
    rules: { "no-restricted-syntax": ["error", ...restrictedSyntax] },
  },
);
