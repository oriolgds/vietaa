import { describe, expect, it } from "vitest";
import { parseVersion, versionGreater, getNewVersions, sameMajorVersion } from "../www/js/version-utils.js";

describe("version utilities", () => {
  it("parses numeric versions safely", () => {
    expect(parseVersion("v1.2.3")).toEqual([1, 2, 3]);
    expect(parseVersion("")).toEqual([0]);
  });

  it("compares versions", () => {
    expect(versionGreater("1.10", "1.9")).toBe(true);
    expect(versionGreater("1.2", "1.2.0")).toBe(false);
  });

  it("filters newer changelog entries", () => {
    const versions = [{ version: "1.2" }, { version: "1.1" }, null];
    expect(getNewVersions("1.1", versions)).toEqual([{ version: "1.2" }]);
  });

  it("detects same major version", () => {
    expect(sameMajorVersion("3.1", "3.2")).toBe(true);
    expect(sameMajorVersion("3.1", "3.1.1")).toBe(true);
    expect(sameMajorVersion("3.1", "4.0")).toBe(false);
    expect(sameMajorVersion("2.0", "2.5")).toBe(true);
    expect(sameMajorVersion("2.0", "3.0")).toBe(false);
  });
});
