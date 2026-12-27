import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("Capacitor config", () => {
  it("loads Android signing options from key.properties", async () => {
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const fixtureRoot = mkdtempSync(path.join(tmpdir(), "vietaa-capacitor-"));

    try {
      copyFileSync(
        path.join(projectRoot, "capacitor.config.js"),
        path.join(fixtureRoot, "capacitor.config.js"),
      );
      writeFileSync(path.join(fixtureRoot, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(path.join(fixtureRoot, "capacitor.config.json"), JSON.stringify({
        appId: "dev.pages.vietaa.test",
        appName: "Vieta Test",
        webDir: "www",
      }));
      mkdirSync(path.join(fixtureRoot, "android"));
      writeFileSync(path.join(fixtureRoot, "android", "key.properties"), [
        "storePassword=store-test-password",
        "keyPassword=key-test-password",
        "keyAlias=upload",
        "storeFile=/tmp/upload-test.jks",
      ].join("\r\n"));

      const configUrl = pathToFileURL(path.join(fixtureRoot, "capacitor.config.js")).href;
      const { default: config } = await import(configUrl);

      expect(config.loggingBehavior).toBe("none");
      expect(config.android.webContentsDebuggingEnabled).toBe(false);
      expect(config.android.buildOptions).toEqual({
        keystorePath: "/tmp/upload-test.jks",
        keystorePassword: "store-test-password",
        keystoreAlias: "upload",
        keystoreAliasPassword: "key-test-password",
      });
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });
});
