export const TOOLCHAIN = {
  "@playwright/test": ["1.66.0", "smoke flows"],
  "dependency-cruiser": ["18.9.1", "import boundaries"],
  eslint: ["10.15.0", "lint"],
  prettier: ["3.10.2", "formatting"],
  typescript: ["6.0.3", "typecheck"],
  "typescript-eslint": ["8.74.0", "lint parser and quality ratchet"],
  vite: ["8.4.2", "build and dev server"],
  vitest: ["5.1.2", "unit tests"],
};

export const TSCONFIG = `{
  "extends": "./tsconfig.strict.json",
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM"],
    "types": [],
    "noEmit": true
  },
  "include": ["src", "e2e"]
}
`;

export const CONTRACT = `# invoices

Purpose: a clerk records invoices by number and amount and sees what is stored.

Out of scope: editing or deleting stored invoices.

## Contract

| Decision | Choice | Alternative and cost to change later |
| --- | --- | --- |
| Public API (\`index.ts\`) | \`createInvoiceBook()\` with \`save(number, amount)\` returning \`saved\` or \`conflict\` | throwing on conflict; callers need try/catch |
| Data ownership | in-memory book owned by this feature; no external effects | persistence needs an owner decision |

Owner approval: 2026-12-13 #2

## Flows (each has an @smoke [invoices:flow-id] e2e test)

- save-invoice: empty book → submit 42 for 10 → "42: 10" is listed
- reject-duplicate: 42 stored for 10 → submit 42 for 20 → conflict shown and "42: 10" still listed

## Invariants (check each across inputs)

- a stored amount never changes after a successful save

## Failure behavior

- duplicate number → conflict message, stored amount unchanged

## Flags (each: name · owner · removal date)

- none
`;

export const MAP_ROW = "| invoices | `src/features/invoices` | invoice-list | save-invoice, reject-duplicate |";

export const UNIT_TEST = `import { describe, expect, it } from "vitest";
import { createInvoiceBook } from "./index";

describe("invoice book", () => {
  it("rejects a duplicate number without overwriting the stored amount", () => {
    const book = createInvoiceBook();
    expect(book.save(42, 10)).toBe("saved");
    expect(book.save(42, 20)).toBe("conflict");
    expect(book.amountOf(42)).toBe(10);
  });

  it("still saves a different number", () => {
    const book = createInvoiceBook();
    book.save(42, 10);
    expect(book.save(43, 20)).toBe("saved");
    expect(book.amountOf(42)).toBe(10);
    expect(book.amountOf(43)).toBe(20);
  });
});
`;

const bookWith = (save) => `export type SaveResult = "saved" | "conflict";

export interface InvoiceBook {
  save: (number: number, amount: number) => SaveResult;
  amountOf: (number: number) => number | undefined;
  entries: () => readonly (readonly [number, number])[];
}

export function createInvoiceBook(): InvoiceBook {
  const amounts = new Map<number, number>();
  return {
    save(number, amount) {
${save}
    },
    amountOf: (number) => amounts.get(number),
    entries: () => [...amounts.entries()],
  };
}
`;

export const BUGGY_BOOK = bookWith(`      const existed = amounts.has(number);
      amounts.set(number, amount);
      return existed ? "conflict" : "saved";`);

export const FIXED_BOOK = bookWith(`      if (amounts.has(number)) return "conflict";
      amounts.set(number, amount);
      return "saved";`);

export const MODEL_INDEX = `export { createInvoiceBook } from "./model/book";
export type { InvoiceBook, SaveResult } from "./model/book";
`;

export const FEATURE_INDEX = `export { createInvoiceBook } from "./model/book";
export { mountInvoiceList } from "./ui/invoice-list";
export type { InvoiceBook, SaveResult } from "./model/book";
`;

export const UI = `import type { InvoiceBook } from "../model/book";

function field(name: string, label: string): HTMLInputElement {
  const input = document.createElement("input");
  input.name = name;
  input.type = "number";
  input.setAttribute("aria-label", label);
  return input;
}

function renderList(list: HTMLUListElement, book: InvoiceBook): void {
  list.replaceChildren(
    ...book.entries().map(([number, amount]) => {
      const item = document.createElement("li");
      item.textContent = \`\${String(number)}: \${String(amount)}\`;
      return item;
    }),
  );
}

export function mountInvoiceList(root: HTMLElement, book: InvoiceBook): void {
  const form = document.createElement("form");
  const number = field("number", "Invoice number");
  const amount = field("amount", "Amount");
  const submit = document.createElement("button");
  submit.textContent = "Save";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const list = document.createElement("ul");
  form.append(number, amount, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = book.save(number.valueAsNumber, amount.valueAsNumber);
    status.textContent = result === "conflict" ? "Invoice number already exists" : "Saved";
    renderList(list, book);
  });
  root.append(form, status, list);
}
`;

export const APP = `import { createInvoiceBook, mountInvoiceList } from "../features/invoices";

const root = document.getElementById("app");
if (root) mountInvoiceList(root, createInvoiceBook());
`;

export const HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Invoices</title>
  </head>
  <body>
    <main id="app"></main>
    <script type="module" src="/src/app/main.ts"></script>
  </body>
</html>
`;

export const PLAYWRIGHT_CONFIG = `import { defineConfig } from "@playwright/test";

const appUrl = process.env.APP_URL;

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: appUrl ?? "http://localhost:4173", screenshot: "on" },
  ...(appUrl
    ? {}
    : {
        webServer: {
          command: "./node_modules/.bin/vite --port 4173 --strictPort",
          url: "http://localhost:4173",
        },
      }),
});
`;

export const SMOKE = `import { expect, test, type Page } from "@playwright/test";

async function submit(page: Page, number: string, amount: string): Promise<void> {
  await page.getByLabel("Invoice number").fill(number);
  await page.getByLabel("Amount").fill(amount);
  await page.getByRole("button", { name: "Save" }).click();
}

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("@smoke [invoices:save-invoice] lists the saved amount", async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto("/");
  await submit(page, "42", "10");
  await expect(page.getByRole("listitem")).toHaveText(["42: 10"]);
  expect(errors).toEqual([]);
});

test("@smoke [invoices:reject-duplicate] keeps the original amount", async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto("/");
  await submit(page, "42", "10");
  await submit(page, "42", "20");
  await expect(page.getByRole("status")).toHaveText("Invoice number already exists");
  await expect(page.getByRole("listitem")).toHaveText(["42: 10"]);
  expect(errors).toEqual([]);
});
`;

export function prBody({ criteria, plan = "none", unverified = "none", testsAdded = "none" }) {
  return [
    "## Purpose",
    "feat: record invoices; a duplicate number is rejected without overwriting.",
    "",
    "## Artifacts",
    "- criteria:",
    ...criteria.map((line) => `  - ${line}`),
    `- plan: ${plan}`,
    "- ran: npm run verify → passed",
    "- files: none",
    `- tests added: ${testsAdded}`,
    "- tests changed: none",
    "- deps: none",
    "- new checks: none",
    `- unverified: ${unverified}`,
    "",
  ].join("\n");
}

export const AC1 =
  "AC1 given 42 stored for 10, saving 42 for 20 returns conflict and 42 still reads 10 → invoices.test.ts / rejects a duplicate number: before 20 stored; after conflict, 10 retained";
