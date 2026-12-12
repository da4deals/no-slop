import { describe, it, expect } from "vitest";

describe("__NAME__", () => {
  it("has a public API", async () => {
    const api = await import("./index");
    expect(api).toBeDefined();
  });
});
