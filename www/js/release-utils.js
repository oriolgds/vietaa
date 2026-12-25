import { sameMajorVersion, versionGreater } from "./version-utils.js";

export const RELEASE_SCHEMA = "vietaa-release@1";
export const RELEASE_MANIFEST_URL = "https://vietaa.pages.dev/version.json";
export const LEGACY_UPDATE_KEYS = [
  "vietaa:update:cachedVersion",
  "vietaa:update:cachedHtml",
];

const HEX_SHA256 = /^[a-f0-9]{64}$/i;
const SAFE_RELEASE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 128 * 1024 * 1024;
const MAX_ENTRIES = 4096;
const APPLICATION_ENTRYPOINTS = [
  "index.html",
  "js/app.js",
  "css/style.css",
  "version.json",
  "js/lang/en.js",
  "js/lang/es.js",
];

export class ReleaseError extends Error {
  constructor(code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = "ReleaseError";
    this.code = code;
  }
}

function asBytes(value) {
  if (value instanceof Uint8Array) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new ReleaseError("invalid_bytes", "Expected binary data.");
}

function fail(code, message) {
  throw new ReleaseError(code, message);
}

export function isSafeReleaseId(value) {
  return typeof value === "string" && SAFE_RELEASE_ID.test(value) && value !== "." && value !== "..";
}

export function validateRelativePath(value, { allowDirectory = false } = {}) {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) {
    fail("invalid_path", "Release contains an invalid file path.");
  }
  if (value.includes("\0") || value.includes("\\") || value.startsWith("/") || value.includes(":")) {
    fail("invalid_path", `Unsafe release path: ${value}`);
  }
  const directory = value.endsWith("/");
  const normalized = directory ? value.slice(0, -1) : value;
  if (!normalized || (directory && !allowDirectory)) fail("invalid_path", `Invalid release path: ${value}`);
  const parts = normalized.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) {
    fail("invalid_path", `Unsafe release path: ${value}`);
  }
  return normalized;
}

function normalizeHash(value, label) {
  if (typeof value !== "string" || !HEX_SHA256.test(value)) {
    fail("invalid_manifest", `${label} must be a SHA-256 hexadecimal hash.`);
  }
  return value.toLowerCase();
}

function normalizeFiles(files) {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_ENTRIES) {
    fail("invalid_manifest", "Release manifest must contain a non-empty files array.");
  }
  const seen = new Set();
  return files.map((entry) => {
    if (!entry || typeof entry !== "object") fail("invalid_manifest", "Invalid release file entry.");
    const path = validateRelativePath(entry.path);
    if (path === "release.json" || seen.has(path)) {
      fail("invalid_manifest", `Duplicate or reserved release path: ${path}`);
    }
    seen.add(path);
    const normalized = {
      path,
      sha256: normalizeHash(entry.sha256, `Hash for ${path}`),
    };
    if (entry.size !== undefined) {
      if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_EXTRACTED_BYTES) {
        fail("invalid_manifest", `Invalid size for ${path}.`);
      }
      normalized.size = entry.size;
    }
    return normalized;
  });
}

export function validateReleaseManifest(manifest, options = {}) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    fail("invalid_manifest", "Release manifest must be a JSON object.");
  }
  if (manifest.schema !== undefined && manifest.schema !== RELEASE_SCHEMA) {
    fail("unsupported_manifest", "Unsupported release manifest schema.");
  }
  const id = manifest.id ?? manifest.releaseId;
  if (!isSafeReleaseId(id)) fail("invalid_manifest", "Release manifest has an invalid release id.");
  if (typeof manifest.version !== "string" || !/^v?\d+(?:\.\d+)*$/.test(manifest.version.trim())) {
    fail("invalid_manifest", "Release manifest has an invalid version.");
  }
  const version = manifest.version.trim().replace(/^v/i, "");
  if (!Number.isSafeInteger(manifest.versionCode) || manifest.versionCode <= 0) {
    fail("invalid_manifest", "Release manifest has an invalid versionCode.");
  }
  const minimumNativeVersion = manifest.minimumNativeVersion ?? 0;
  if (!Number.isSafeInteger(minimumNativeVersion) || minimumNativeVersion < 0) {
    fail("invalid_manifest", "Release manifest has an invalid minimumNativeVersion.");
  }
  if (options.nativeVersionCode !== undefined) {
    if (!Number.isSafeInteger(options.nativeVersionCode) || options.nativeVersionCode < 0) {
      fail("invalid_native_info", "Native version information is invalid.");
    }
    if (minimumNativeVersion > options.nativeVersionCode) {
      fail("incompatible_release", "This release requires a newer native application.");
    }
  }
  let bundleUrl;
  try {
    bundleUrl = new URL(manifest.bundleUrl);
  } catch (error) {
    throw new ReleaseError("invalid_manifest", "Release manifest has an invalid bundleUrl.", error);
  }
  if (bundleUrl.protocol !== "https:" || bundleUrl.username || bundleUrl.password) {
    fail("invalid_manifest", "Release archives must use a secure HTTPS URL.");
  }
  const files = normalizeFiles(manifest.files);
  if (!files.some((entry) => entry.path === "index.html")) {
    fail("invalid_manifest", "Release manifest is missing index.html.");
  }
  return {
    ...manifest,
    schema: RELEASE_SCHEMA,
    id,
    releaseId: id,
    version,
    minimumNativeVersion,
    bundleUrl: bundleUrl.href,
    sha256: normalizeHash(manifest.sha256, "Archive sha256"),
    files,
  };
}

export function isCompatibleUpdate(manifest, currentVersion, nativeVersionCode) {
  if (!manifest || !currentVersion) return false;
  if (!Number.isSafeInteger(nativeVersionCode) || manifest.minimumNativeVersion > nativeVersionCode) return false;
  return versionGreater(manifest.version, currentVersion) && sameMajorVersion(manifest.version, currentVersion);
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotateRight(value, amount) {
  return (value >>> amount) | (value << (32 - amount));
}

function sha256Fallback(input) {
  const bytes = asBytes(input);
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 9) + 63) >> 6) << 6;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  view.setUint32(paddedLength - 8, high, false);
  view.setUint32(paddedLength - 4, low, false);
  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const words = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const x = words[i - 15];
      const y = words[i - 2];
      const s0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
      const s1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + choose + SHA256_K[i] + words[i]) >>> 0;
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }
  return hash.map((value) => value.toString(16).padStart(8, "0")).join("");
}

export async function sha256Hex(value) {
  const bytes = asBytes(value);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return sha256Fallback(bytes);
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64(value) {
  const bytes = asBytes(value);
  const output = [];
  for (let offset = 0; offset < bytes.length; offset += 3) {
    const a = bytes[offset];
    const b = bytes[offset + 1];
    const c = bytes[offset + 2];
    const remaining = bytes.length - offset;
    output.push(BASE64_ALPHABET[a >> 2]);
    output.push(BASE64_ALPHABET[((a & 3) << 4) | ((b || 0) >> 4)]);
    output.push(remaining > 1 ? BASE64_ALPHABET[((b & 15) << 2) | ((c || 0) >> 6)] : "=");
    output.push(remaining > 2 ? BASE64_ALPHABET[c & 63] : "=");
  }
  return output.join("");
}

export function base64ToBytes(value) {
  if (typeof value !== "string") fail("invalid_bytes", "Expected base64 data.");
  const clean = value.replace(/\s/g, "");
  if (clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    fail("invalid_bytes", "Invalid base64 data.");
  }
  const output = new Uint8Array((clean.length / 4) * 3 - (clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0));
  let outputOffset = 0;
  for (let offset = 0; offset < clean.length; offset += 4) {
    const a = BASE64_ALPHABET.indexOf(clean[offset]);
    const b = BASE64_ALPHABET.indexOf(clean[offset + 1]);
    const c = clean[offset + 2] === "=" ? 0 : BASE64_ALPHABET.indexOf(clean[offset + 2]);
    const d = clean[offset + 3] === "=" ? 0 : BASE64_ALPHABET.indexOf(clean[offset + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) fail("invalid_bytes", "Invalid base64 data.");
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (outputOffset < output.length) output[outputOffset++] = (triple >>> 16) & 255;
    if (outputOffset < output.length) output[outputOffset++] = (triple >>> 8) & 255;
    if (outputOffset < output.length) output[outputOffset++] = triple & 255;
  }
  return output;
}

let crcTable;
function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

export function crc32(value) {
  const bytes = asBytes(value);
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined" || typeof Blob === "undefined" || typeof Response === "undefined") {
    fail("unsupported_compression", "This WebView cannot inflate compressed release archives. Use a stored ZIP archive.");
  }
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (error) {
    throw new ReleaseError("invalid_archive", "Unable to inflate a release archive entry.", error);
  }
}

function decodeName(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw new ReleaseError("invalid_archive", "Release archive contains a non-UTF-8 path.", error);
  }
}

export async function extractZipArchive(value) {
  const bytes = asBytes(value);
  if (bytes.length > MAX_ARCHIVE_BYTES) fail("archive_too_large", "Release archive is too large.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset) => {
    if (offset < 0 || offset + 2 > bytes.length) fail("invalid_archive", "Truncated ZIP archive.");
    return view.getUint16(offset, true);
  };
  const u32 = (offset) => {
    if (offset < 0 || offset + 4 > bytes.length) fail("invalid_archive", "Truncated ZIP archive.");
    return view.getUint32(offset, true);
  };
  let eocd = -1;
  const minimum = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= minimum; offset--) {
    if (u32(offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) fail("invalid_archive", "ZIP end record was not found.");
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0) fail("unsupported_archive", "Multi-disk ZIP archives are not supported.");
  const count = u16(eocd + 10);
  const centralSize = u32(eocd + 12);
  let centralOffset = u32(eocd + 16);
  if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    fail("unsupported_archive", "ZIP64 release archives are not supported.");
  }
  if (centralOffset + centralSize > bytes.length || count > MAX_ENTRIES) fail("invalid_archive", "Invalid ZIP directory.");
  const entries = [];
  const paths = new Set();
  let totalSize = 0;
  for (let index = 0; index < count; index++) {
    if (centralOffset + 46 > bytes.length || u32(centralOffset) !== 0x02014b50) {
      fail("invalid_archive", "Invalid ZIP central directory entry.");
    }
    const flags = u16(centralOffset + 8);
    const method = u16(centralOffset + 10);
    const expectedCrc = u32(centralOffset + 16);
    const compressedSize = u32(centralOffset + 20);
    const uncompressedSize = u32(centralOffset + 24);
    const nameLength = u16(centralOffset + 28);
    const extraLength = u16(centralOffset + 30);
    const commentLength = u16(centralOffset + 32);
    const localOffset = u32(centralOffset + 42);
    const nameStart = centralOffset + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > bytes.length) fail("invalid_archive", "Truncated ZIP file name.");
    if ((flags & 1) !== 0) fail("unsupported_archive", "Encrypted release archives are not supported.");
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      fail("unsupported_archive", "ZIP64 release archives are not supported.");
    }
    const name = decodeName(bytes.subarray(nameStart, nameStart + nameLength));
    const isDirectory = name.endsWith("/");
    const path = validateRelativePath(name, { allowDirectory: true });
    if (!isDirectory) {
      if (paths.has(path)) fail("invalid_archive", `Duplicate ZIP entry: ${path}`);
      paths.add(path);
      totalSize += uncompressedSize;
      if (totalSize > MAX_EXTRACTED_BYTES) fail("archive_too_large", "Extracted release is too large.");
    }
    if (localOffset + 30 > bytes.length || u32(localOffset) !== 0x04034b50) {
      fail("invalid_archive", `Invalid local ZIP entry: ${path}`);
    }
    const localNameLength = u16(localOffset + 26);
    const localExtraLength = u16(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (dataOffset + compressedSize > bytes.length) fail("invalid_archive", `Truncated ZIP entry: ${path}`);
    if (!isDirectory) {
      let data;
      if (method === 0) {
        if (compressedSize !== uncompressedSize) fail("invalid_archive", `Invalid stored ZIP entry: ${path}`);
        data = bytes.slice(dataOffset, dataOffset + compressedSize);
      } else if (method === 8) {
        data = await inflateRaw(bytes.subarray(dataOffset, dataOffset + compressedSize));
      } else {
        fail("unsupported_compression", `Unsupported ZIP compression method for ${path}.`);
      }
      if (data.length !== uncompressedSize) fail("invalid_archive", `Size mismatch for ZIP entry: ${path}`);
      if (crc32(data) !== expectedCrc) fail("invalid_archive", `CRC mismatch for ZIP entry: ${path}`);
      entries.push({ path, data });
    }
    centralOffset = next;
  }
  return entries;
}

export async function validateExtractedRelease(entries, manifest, options = {}) {
  const requireApplicationAssets = options.requireApplicationAssets ?? true;
  const byPath = new Map(entries.map((entry) => [entry.path, entry.data]));
  const expectedPaths = new Set(manifest.files.map((entry) => entry.path));
  for (const entry of manifest.files) {
    const data = byPath.get(entry.path);
    if (!data) fail("missing_entrypoint", `Release is missing ${entry.path}.`);
    if (entry.size !== undefined && data.length !== entry.size) {
      fail("hash_mismatch", `Size mismatch for ${entry.path}.`);
    }
    if (await sha256Hex(data) !== entry.sha256) fail("hash_mismatch", `SHA-256 mismatch for ${entry.path}.`);
  }
  for (const path of byPath.keys()) {
    if (!expectedPaths.has(path) && path !== "release.json") {
      fail("unexpected_file", `Release contains an unlisted file: ${path}`);
    }
  }
  if (requireApplicationAssets) {
    for (const path of APPLICATION_ENTRYPOINTS) {
      if (!byPath.has(path)) fail("missing_entrypoint", `Release is missing required application asset ${path}.`);
    }
    const metadataBytes = byPath.get("release.json");
    if (!metadataBytes) fail("missing_entrypoint", "Release is missing release.json.");
    let metadata;
    try {
      metadata = JSON.parse(new TextDecoder().decode(metadataBytes));
    } catch (error) {
      throw new ReleaseError("invalid_release_metadata", "release.json is not valid JSON.", error);
    }
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      fail("invalid_release_metadata", "release.json must contain a JSON object.");
    }
    if (metadata.id !== manifest.id || metadata.version !== manifest.version
      || metadata.versionCode !== manifest.versionCode
      || metadata.minimumNativeVersion !== manifest.minimumNativeVersion) {
      fail("invalid_release_metadata", "release.json does not match the release manifest.");
    }
    if (!Array.isArray(metadata.files)) fail("invalid_release_metadata", "release.json is missing its file list.");
    const metadataFiles = normalizeFiles(metadata.files).map((entry) => `${entry.path}:${entry.sha256}`).sort().join("|");
    const manifestFiles = manifest.files.map((entry) => `${entry.path}:${entry.sha256}`).sort().join("|");
    if (metadataFiles !== manifestFiles) fail("invalid_release_metadata", "release.json file hashes do not match the manifest.");
  }
  return byPath;
}
