import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(path.join(root, "www/js/app.js"), "utf8");

describe("top bar responsive layout", () => {
  it("re-measures after fonts and load so the compact state cannot stick", () => {
    expect(app).toContain("function applyTopbarLayout()");
    expect(app).toContain("document.fonts.ready.then");
    expect(app).toContain('window.addEventListener("load", settleTopbar');
    expect(app).toContain("settleTopbar");
  });
});
