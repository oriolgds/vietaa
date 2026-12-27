import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  RELEASE_SCHEMA,
  ReleaseError,
  base64ToBytes,
  bytesToBase64,
  crc32,
  extractZipArchive,
  isCompatibleUpdate,
  sha256Hex,
  validateExtractedRelease,
  validateReleaseManifest,
} from "../www/js/release-utils.js";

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

function applicationFiles() {
  return [
    { path: "index.html", data: encoder.encode("<!doctype html><script type=\"module\" src=\"js/app.js\"></script>") },
    { path: "js/app.js", data: encoder.encode("export const ready = true;") },
    { path: "css/style.css", data: encoder.encode("body { color: black; }") },
    { path: "version.json", data: encoder.encode("{\"version\":\"3.5\",\"versionCode\":22}") },
    { path: "js/lang/en.js", data: encoder.encode("window.__I18N_EN = {};") },
    { path: "js/lang/es.js", data: encoder.encode("window.__I18N_ES = {};") },
  ];
}

function releaseFixture() {
  const files = applicationFiles().map((entry) => ({
    path: entry.path,
    data: entry.data,
    sha256: hash(entry.data),
    size: entry.data.length,
  }));
  const metadata = {
    id: "3.5-test1234",
    version: "3.5",
    versionCode: 22,
    minimumNativeVersion: 21,
    files: files.map(({ path, sha256, size }) => ({ path, sha256, size })),
  };
  const entries = [...files, { path: "release.json", data: encoder.encode(JSON.stringify(metadata)) }];
  const archive = zip(entries);
  const manifest = {
    schema: RELEASE_SCHEMA,
    id: metadata.id,
    version: metadata.version,
    versionCode: metadata.versionCode,
    minimumNativeVersion: metadata.minimumNativeVersion,
    bundleUrl: "https://vietaa.pages.dev/releases/3.5-test1234.zip",
    sha256: hash(archive),
    files: metadata.files,
  };
  return { archive, entries, files, manifest, metadata };
}

describe("release utilities", () => {
  it("hashes and round-trips binary data", async () => {
    const bytes = encoder.encode("Vietaa release");
    expect(await sha256Hex(bytes)).toBe(hash(bytes));
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    expect(crc32(encoder.encode("123456789"))).toBe(0xcbf43926);
  });

  it("accepts a complete compatible manifest and rejects incompatible updates", () => {
    const { manifest } = releaseFixture();
    const normalized = validateReleaseManifest(manifest, { nativeVersionCode: 21 });
    expect(normalized.id).toBe(manifest.id);
    expect(isCompatibleUpdate(normalized, "3.4", 21)).toBe(true);
    expect(isCompatibleUpdate(normalized, "3.5", 21)).toBe(false);
    expect(isCompatibleUpdate(normalized, "4.0", 21)).toBe(false);
    expect(isCompatibleUpdate(normalized, "3.4", 20)).toBe(false);
  });

  it("rejects malformed manifests and insecure or traversing paths", () => {
    const { manifest } = releaseFixture();
    expect(() => validateReleaseManifest({ ...manifest, sha256: "bad" })).toThrowError(ReleaseError);
    expect(() => validateReleaseManifest({ ...manifest, bundleUrl: "http://example.com/release.zip" })).toThrowError(/HTTPS/);
    expect(() => validateReleaseManifest({
      ...manifest,
      files: [{ path: "../escape.js", sha256: "0".repeat(64) }],
    })).toThrowError(/Unsafe release path/);
  });

  it("extracts and verifies every file in a complete release", async () => {
    const { archive, manifest } = releaseFixture();
    expect(await sha256Hex(archive)).toBe(manifest.sha256);
    const entries = await extractZipArchive(archive);
    const files = await validateExtractedRelease(entries, manifest);
    expect(files.has("index.html")).toBe(true);
    expect(files.has("release.json")).toBe(true);
  });

  it("rejects a SHA-256 mismatch in a listed file", async () => {
    const { archive, manifest } = releaseFixture();
    const entries = await extractZipArchive(archive);
    const altered = {
      ...manifest,
      files: manifest.files.map((entry) => entry.path === "js/app.js" ? { ...entry, sha256: "0".repeat(64) } : entry),
    };
    await expect(validateExtractedRelease(entries, altered)).rejects.toMatchObject({ code: "hash_mismatch" });
  });

  it("rejects a missing entrypoint", async () => {
    const { entries, manifest } = releaseFixture();
    const withoutIndex = entries.filter((entry) => entry.path !== "index.html");
    await expect(validateExtractedRelease(withoutIndex, manifest)).rejects.toMatchObject({ code: "missing_entrypoint" });
  });

  it("rejects ZIP path traversal and CRC corruption", async () => {
    const traversal = zip([{ path: "../escape.js", data: encoder.encode("bad") }]);
    await expect(extractZipArchive(traversal)).rejects.toMatchObject({ code: "invalid_path" });
    const { archive } = releaseFixture();
    const corrupted = archive.slice();
    const index = corrupted.findIndex((value, index) => value === 0x3c && corrupted[index + 1] === 0x21);
    corrupted[index + 2] ^= 1;
    await expect(extractZipArchive(corrupted)).rejects.toMatchObject({ code: "invalid_archive" });
  });

  it("rejects release metadata that does not match the manifest", async () => {
    const { archive, manifest, metadata } = releaseFixture();
    const entries = await extractZipArchive(archive);
    const altered = entries.map((entry) => entry.path === "release.json"
      ? { ...entry, data: encoder.encode(JSON.stringify({ ...metadata, version: "3.6" })) }
      : entry);
    await expect(validateExtractedRelease(altered, manifest)).rejects.toMatchObject({ code: "invalid_release_metadata" });
  });
});
