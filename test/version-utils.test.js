import { describe, expect, it } from "vitest";
import { parseVersion, versionGreater, getNewVersions } from "../www/js/version-utils.js";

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
});
