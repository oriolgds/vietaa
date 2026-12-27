import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

describe("OTA architecture regressions", () => {
  it("keeps the canonical updater away from destructive document replacement", () => {
    const app = read("www/js/app.js");
    expect(app).not.toMatch(/document\.(open|write|close)\s*\(/);
    expect(app).not.toMatch(/localStorage\.setItem\(UPDATE_HTML_KEY/);
    expect(app).toContain("createNativeReleaseManager");
    expect(app).toContain("reportStartupHealth");
  });

  it("selects a verified release before both native first navigations", () => {
    const android = read("android/app/src/main/java/dev/pages/vietaa/MainActivity.java");
    const iosView = read("ios/App/App/CapacitorView.swift");
    const iosManager = read("ios/App/App/ReleaseManager.swift");
    expect(android).toContain("ReleaseManager.resolveStartup(this)");
    expect(android).toContain("bridgeBuilder.setServerPath");
    expect(iosView).toContain("VietaaBridgeViewController()");
    expect(iosManager).toContain("override public func capacitorDidLoad()");
    expect(iosManager).toContain("bridge.setServerBasePath(destination)");
    expect(iosManager).toContain("appStartServerURL");
  });

  it("generates integrity metadata instead of maintaining HTML-only release state", () => {
    const script = read("scripts/generate-release.js");
    expect(script).toContain("createHash(\"sha256\")");
    expect(script).toContain("release.json");
    expect(script).toContain("validateExtractedRelease");
    expect(script).toContain("bundleUrl");
  });
});
