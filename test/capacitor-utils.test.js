import { describe, expect, it, vi } from "vitest";
import { capacitorPlugin } from "../www/js/capacitor-utils.js";

describe("capacitorPlugin", () => {
  it("prefers registerPlugin when the runtime provides it", () => {
    const plugin = { getStatus: async () => ({}) };
    const registerPlugin = vi.fn(() => plugin);
    const capacitor = { registerPlugin, Plugins: { ReleaseManager: { injected: true } } };
    expect(capacitorPlugin("ReleaseManager", capacitor)).toBe(plugin);
    expect(registerPlugin).toHaveBeenCalledWith("ReleaseManager");
  });

  it("falls back to Capacitor.Plugins on the injected native bridge", () => {
    const plugin = { getStatus: async () => ({}) };
    const capacitor = { getPlatform: () => "android", Plugins: { ReleaseManager: plugin } };
    expect(capacitorPlugin("ReleaseManager", capacitor)).toBe(plugin);
  });

  it("returns null when the plugin is not exposed", () => {
    expect(capacitorPlugin("ReleaseManager", { Plugins: {} })).toBeNull();
    expect(capacitorPlugin("ReleaseManager", { Plugins: null })).toBeNull();
    expect(capacitorPlugin("ReleaseManager", null)).toBeNull();
    expect(capacitorPlugin("ReleaseManager")).toBeNull();
  });
});
