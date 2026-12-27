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
    expect(app).not.toContain("registerPlugin(");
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

  it("exposes a manual native update check in settings", () => {
    const html = read("www/index.html");
    const app = read("www/js/app.js");
    const en = read("www/js/lang/en.js");
    const es = read("www/js/lang/es.js");
    expect(html).toContain('id="sec-update"');
    expect(html).toContain('id="btn-manual-update"');
    expect(html).toContain('id="manual-update-status"');
    expect(app).toContain("manualUpdateCheck");
    expect(app).toContain("btnManualUpdate");
    expect(app).toContain("fetchUpdateState");
    expect(app).toContain('capacitorPlugin("LocalNotifications"');
    const manager = read("www/js/release-manager.js");
    expect(manager).toContain('capacitorPlugin("ReleaseManager"');
    expect(manager).toContain('capacitorPlugin("Filesystem"');
    expect(en).toContain("checkNow");
    expect(es).toContain("checkNow");
  });

  it("renders the install progress as an animated accessible bar", () => {
    const html = read("www/index.html");
    const app = read("www/js/app.js");
    const css = read("www/css/style.css");
    expect(html).toContain('id="update-progress"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("update-progress-fill");
    expect(html).toContain("update-progress-sheen");
    expect(app).toContain("setUpdateProgress");
    expect(css).toContain("@keyframes update-progress-flow");
    expect(css).toContain("is-indeterminate");
  });
});
