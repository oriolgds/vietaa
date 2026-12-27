import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { NativeReleaseManager, RELEASE_ROOT } from "../www/js/release-manager.js";
import { RELEASE_MANIFEST_URL, base64ToBytes, crc32 } from "../www/js/release-utils.js";

const encoder = new TextEncoder();
const hash = (data) => createHash("sha256").update(data).digest("hex");

function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path);
    const data = Buffer.from(entry.data);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, data);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0);
    directory.writeUInt16LE(20, 4);
    directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0x0800, 8);
    directory.writeUInt32LE(crc, 16);
    directory.writeUInt32LE(data.length, 20);
    directory.writeUInt32LE(data.length, 24);
    directory.writeUInt16LE(name.length, 28);
    directory.writeUInt32LE(offset, 42);
    central.push(directory, name);
    offset += header.length + name.length + data.length;
  }
  const centralData = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralData.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, centralData, end]));
}

function fixture() {
  const files = [
    ["index.html", "<!doctype html>"],
    ["js/app.js", "export const ready = true;"],
    ["css/style.css", "body{}"],
    ["version.json", "{\"version\":\"3.5\",\"versionCode\":22}"],
    ["js/lang/en.js", "window.__I18N_EN={};"],
    ["js/lang/es.js", "window.__I18N_ES={};"],
  ].map(([path, value]) => ({ path, data: encoder.encode(value) }));
  const records = files.map((entry) => ({ path: entry.path, sha256: hash(entry.data), size: entry.data.length }));
  const metadata = { id: "3.5-manager", version: "3.5", versionCode: 22, minimumNativeVersion: 21, files: records };
  const entries = [...files, { path: "release.json", data: encoder.encode(JSON.stringify(metadata)) }];
  const archive = zip(entries);
  const manifest = {
    schema: "vietaa-release@1",
    id: metadata.id,
    version: metadata.version,
    versionCode: 22,
    minimumNativeVersion: 21,
    bundleUrl: "https://vietaa.pages.dev/releases/3.5-manager.zip",
    sha256: hash(archive),
    files: records,
  };
  return { archive, manifest, metadata };
}

function response(value, binary = false) {
  const data = binary ? Buffer.from(value) : Buffer.from(JSON.stringify(value));
  return {
    ok: true,
    headers: { get: () => String(data.length) },
    body: null,
    arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    json: async () => JSON.parse(data.toString("utf8")),
  };
}

function filesystemFake() {
  const files = new Map();
  const directories = new Set();
  const missing = () => {
    const error = new Error("File not found");
    error.code = "NOT_FOUND";
    return error;
  };
  const directoryExists = (path) => directories.has(path) || [...directories].some((dir) => dir.startsWith(`${path}/`));
  return {
    files,
    directories,
    async mkdir({ path }) {
      if (directoryExists(path)) {
        throw new Error(`Directory at '/data/user/0/dev.pages.vietaa/files/${path}/' already exists, cannot be overwritten.`);
      }
      directories.add(path);
    },
    async stat({ path }) {
      if (files.has(path)) return { type: "file" };
      if (directoryExists(path)) return { type: "directory" };
      throw missing();
    },
    async writeFile({ path, data }) { files.set(path, base64ToBytes(data)); },
    async rename({ from, to }) {
      const parent = to.includes("/") ? to.slice(0, to.lastIndexOf("/")) : "";
      if (parent && !directoryExists(parent)) throw new Error(`Missing directory ${parent}`);
      for (const [path, data] of [...files]) {
        if (path.startsWith(`${from}/`)) {
          files.delete(path);
          files.set(`${to}/${path.slice(from.length + 1)}`, data);
        }
      }
      for (const path of [...directories]) {
        if (path === from || path.startsWith(`${from}/`)) {
          directories.delete(path);
          directories.add(path === from ? to : `${to}/${path.slice(from.length + 1)}`);
        }
      }
      directories.add(to);
    },
    async rmdir({ path }) {
      for (const key of [...files.keys()]) if (key === path || key.startsWith(`${path}/`)) files.delete(key);
      for (const key of [...directories]) if (key === path || key.startsWith(`${path}/`)) directories.delete(key);
    },
  };
}

function pluginFake() {
  const status = { native: { platform: "android", version: "3.4", versionCode: 21 }, active: null, previous: null };
  return {
    status,
    getStatus: vi.fn(async () => status),
    validateRelease: vi.fn(async () => ({ valid: true })),
    activate: vi.fn(async ({ releaseId }) => ({ active: { id: releaseId, status: "pending" }, reloaded: true })),
    markHealthy: vi.fn(async ({ releaseId }) => ({ active: { id: releaseId, status: "healthy" } })),
    rollback: vi.fn(async () => ({ active: null })),
  };
}

function managerFor({ archive, manifest, metadata }, overrides = {}) {
  const filesystem = filesystemFake();
  const plugin = pluginFake();
  const values = new Map([
    ["vietaa:update:cachedVersion", "3.5"],
    ["vietaa:update:cachedHtml", "<html>old</html>"],
    ["vietaa:state:v2", "user-progress"],
  ]);
  const storage = { removeItem: vi.fn((key) => values.delete(key)), getItem: (key) => values.get(key) ?? null };
  const fetchImpl = vi.fn(async (url) => {
    if (url === RELEASE_MANIFEST_URL) return response(manifest);
    if (url === manifest.bundleUrl) return response(archive, true);
    if (url === "release.json") return response(metadata);
    throw new Error(`Unexpected URL ${url}`);
  });
  const manager = new NativeReleaseManager({ filesystem, plugin, fetchImpl, storage, ...overrides });
  return { manager, filesystem, plugin, storage, values, fetchImpl };
}

describe("native release manager", () => {
  it("stages a complete release and requires native activation", async () => {
    const fixtureValue = fixture();
    const { manager, filesystem, plugin } = managerFor(fixtureValue);
    const staged = await manager.stageRelease(fixtureValue.manifest);
    expect(staged.releaseId).toBe(fixtureValue.manifest.id);
    expect(plugin.validateRelease).toHaveBeenCalledWith({ releaseId: staged.releaseId });
    expect(plugin.activate).not.toHaveBeenCalled();
    expect(filesystem.directories.has(`${RELEASE_ROOT}/releases`)).toBe(true);
    expect([...filesystem.directories].some((path) => path.endsWith(`/releases/${staged.releaseId}`))).toBe(true);
    await manager.activate(staged.releaseId);
    expect(plugin.activate).toHaveBeenCalledWith({ releaseId: staged.releaseId });
  });

  it("stages a release when the releases directory already exists", async () => {
    const fixtureValue = fixture();
    const { manager, plugin } = managerFor(fixtureValue);
    await manager.stageRelease(fixtureValue.manifest);
    await expect(manager.stageRelease(fixtureValue.manifest)).resolves.toMatchObject({
      releaseId: fixtureValue.manifest.id,
      existing: false,
    });
    expect(plugin.validateRelease).toHaveBeenCalledTimes(2);
  });

  it("leaves the active release untouched after an interrupted download", async () => {
    const fixtureValue = fixture();
    const { manager, plugin } = managerFor(fixtureValue, {
      fetchImpl: vi.fn(async (url) => {
        if (url === RELEASE_MANIFEST_URL) return response(fixtureValue.manifest);
        return { ok: true, headers: { get: () => "100" }, body: null, arrayBuffer: async () => { throw new Error("interrupted"); } };
      }),
    });
    await expect(manager.stageRelease(fixtureValue.manifest)).rejects.toMatchObject({ code: "staging_failed" });
    expect(plugin.validateRelease).not.toHaveBeenCalled();
    expect(plugin.activate).not.toHaveBeenCalled();
    expect(plugin.status.active).toBeNull();
  });

  it("rejects an archive hash mismatch before extraction or activation", async () => {
    const fixtureValue = fixture();
    const { manager, plugin } = managerFor(fixtureValue);
    await expect(manager.stageRelease({ ...fixtureValue.manifest, sha256: "0".repeat(64) })).rejects.toMatchObject({ code: "hash_mismatch" });
    expect(plugin.validateRelease).not.toHaveBeenCalled();
    expect(plugin.activate).not.toHaveBeenCalled();
  });

  it("does not offer the legacy HTML-only manifest", async () => {
    const fixtureValue = fixture();
    const { manager } = managerFor(fixtureValue, {
      fetchImpl: vi.fn(async () => response({ version: "3.5", htmlUrl: "https://vietaa.pages.dev/index.html" })),
    });
    await expect(manager.checkForUpdate("3.4")).resolves.toBeNull();
  });

  it("reports health only for the active release identity", async () => {
    const fixtureValue = fixture();
    const { manager, plugin } = managerFor(fixtureValue);
    plugin.status.active = { id: fixtureValue.metadata.id, version: fixtureValue.metadata.version, status: "starting" };
    await expect(manager.reportStartupHealthy()).resolves.toBe(true);
    expect(plugin.markHealthy).toHaveBeenCalledWith({ releaseId: fixtureValue.metadata.id });
    plugin.status.active = { id: "another-release", version: "3.5", status: "starting" };
    await expect(manager.reportStartupHealthy()).resolves.toBe(false);
    expect(plugin.markHealthy).toHaveBeenCalledTimes(1);
  });

  it("resolves plugins from Capacitor.Plugins when registerPlugin is unavailable", async () => {
    const fixtureValue = fixture();
    const filesystem = filesystemFake();
    const plugin = pluginFake();
    const capacitor = {
      getPlatform: () => "android",
      Plugins: { ReleaseManager: plugin, Filesystem: filesystem },
    };
    const fetchImpl = vi.fn(async (url) => {
      if (url === RELEASE_MANIFEST_URL) return response(fixtureValue.manifest);
      if (url === fixtureValue.manifest.bundleUrl) return response(fixtureValue.archive, true);
      throw new Error(`Unexpected URL ${url}`);
    });
    const manager = await NativeReleaseManager.create({ capacitor, fetchImpl, storage: { removeItem() {} } });
    const staged = await manager.stageRelease(fixtureValue.manifest);
    expect(staged.releaseId).toBe(fixtureValue.manifest.id);
    expect(plugin.validateRelease).toHaveBeenCalledWith({ releaseId: staged.releaseId });
  });

  it("reports native_unavailable when the bridge exposes no plugins", async () => {
    await expect(NativeReleaseManager.create({ capacitor: { getPlatform: () => "android" } }))
      .rejects.toMatchObject({ code: "native_unavailable" });
    await expect(NativeReleaseManager.create({}))
      .rejects.toMatchObject({ code: "native_unavailable" });
  });

  it("migrates only obsolete update keys and preserves user data", () => {
    const fixtureValue = fixture();
    const { manager, values } = managerFor(fixtureValue);
    manager.migrateLegacy();
    expect(values.has("vietaa:update:cachedVersion")).toBe(false);
    expect(values.has("vietaa:update:cachedHtml")).toBe(false);
    expect(values.get("vietaa:state:v2")).toBe("user-progress");
  });

  it("does not report health or mutate state while offline", async () => {
    const fixtureValue = fixture();
    const { manager, plugin } = managerFor(fixtureValue, { fetchImpl: vi.fn(async () => { throw new Error("offline"); }) });
    plugin.status.active = { id: fixtureValue.metadata.id, version: fixtureValue.metadata.version, status: "starting" };
    await expect(manager.reportStartupHealthy()).resolves.toBe(false);
    expect(plugin.markHealthy).not.toHaveBeenCalled();
  });
});
