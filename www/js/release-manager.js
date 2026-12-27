import { capacitorPlugin } from "./capacitor-utils.js";
import {
  LEGACY_UPDATE_KEYS,
  RELEASE_MANIFEST_URL,
  ReleaseError,
  bytesToBase64,
  extractZipArchive,
  isCompatibleUpdate,
  sha256Hex,
  validateExtractedRelease,
  validateReleaseManifest,
} from "./release-utils.js";

export const RELEASE_STORAGE_DIRECTORY = "LIBRARY_NO_CLOUD";
export const ANDROID_RELEASE_STORAGE_DIRECTORY = "DATA";
export const RELEASE_ROOT = "vietaa-releases";
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function isMissingPathError(error) {
  return /not[_ ]found|no[_ ]such|does not exist|missing|enoent/i.test(errorMessage(error));
}

function requireSecureResponse(response, fallbackUrl) {
  const responseUrl = new URL(response.url || fallbackUrl);
  if (responseUrl.protocol !== "https:") {
    throw new ReleaseError("insecure_download", "Release downloads must remain on HTTPS.");
  }
}

async function pathExists(filesystem, path, directory) {
  try {
    await filesystem.stat({ path, directory });
    return true;
  } catch (error) {
    if (isMissingPathError(error)) return false;
    throw error;
  }
}

async function ensureDirectory(filesystem, path, directory) {
  if (await pathExists(filesystem, path, directory)) return;
  await filesystem.mkdir({ path, directory, recursive: true });
}

async function removeDirectory(filesystem, path, directory) {
  if (!await pathExists(filesystem, path, directory)) return;
  await filesystem.rmdir({ path, directory, recursive: true });
}

async function readResponseBytes(response, onProgress) {
  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body || typeof response.body.getReader !== "function") {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_ARCHIVE_BYTES) throw new ReleaseError("archive_too_large", "Release archive is too large.");
    onProgress?.({ loaded: buffer.byteLength, total: total || buffer.byteLength });
    return new Uint8Array(buffer);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    loaded += value.byteLength;
    if (loaded > MAX_ARCHIVE_BYTES) throw new ReleaseError("archive_too_large", "Release archive is too large.");
    chunks.push(value);
    onProgress?.({ loaded, total });
  }
  const output = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.({ loaded, total: total || loaded });
  return output;
}

function makeSuffix() {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID().replace(/-/g, "").slice(0, 16);
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class NativeReleaseManager {
  constructor(options = {}) {
    this.capacitor = options.capacitor ?? globalThis.Capacitor;
    this.filesystem = options.filesystem ?? null;
    this.plugin = options.plugin ?? null;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.storage = options.storage ?? globalThis.localStorage;
    this.storageDirectory = options.storageDirectory ?? (
      this.capacitor?.getPlatform?.() === "android" ? ANDROID_RELEASE_STORAGE_DIRECTORY : RELEASE_STORAGE_DIRECTORY
    );
    this.onProgress = options.onProgress ?? null;
  }

  static async create(options = {}) {
    const manager = new NativeReleaseManager(options);
    if (!manager.capacitor) {
      throw new ReleaseError("native_unavailable", "The native release manager is not available.");
    }
    manager.plugin = manager.plugin ?? capacitorPlugin("ReleaseManager", manager.capacitor);
    manager.filesystem = manager.filesystem ?? capacitorPlugin("Filesystem", manager.capacitor);
    if (!manager.plugin || !manager.filesystem) {
      throw new ReleaseError("native_unavailable", "Native release plugins are not available.");
    }
    return manager;
  }

  migrateLegacy() {
    if (!this.storage) return;
    for (const key of LEGACY_UPDATE_KEYS) {
      try {
        this.storage.removeItem(key);
      } catch (error) {
        // A denied storage access must not prevent the application from starting.
      }
    }
  }

  async getStatus() {
    if (!this.plugin) throw new ReleaseError("native_unavailable", "The native release manager is not available.");
    const status = await this.plugin.getStatus();
    if (!status?.native || !Number.isSafeInteger(status.native.versionCode) || status.native.versionCode <= 0) {
      throw new ReleaseError("invalid_native_info", "Native release information is invalid.");
    }
    return status;
  }

  async fetchManifest() {
    if (!this.fetchImpl) throw new ReleaseError("offline", "Network access is unavailable.");
    const status = await this.getStatus();
    const response = await this.fetchImpl(RELEASE_MANIFEST_URL, { cache: "no-store", redirect: "error" });
    if (!response.ok) throw new ReleaseError("manifest_fetch_failed", "Unable to download the release manifest.");
    requireSecureResponse(response, RELEASE_MANIFEST_URL);
    let value;
    try {
      value = await response.json();
    } catch (error) {
      throw new ReleaseError("invalid_manifest", "The release manifest is not valid JSON.", error);
    }
    return {
      manifest: validateReleaseManifest(value, { nativeVersionCode: status.native.versionCode }),
      status,
    };
  }

  async checkForUpdate(currentVersion) {
    try {
      const { manifest, status } = await this.fetchManifest();
      const activeVersion = status.active?.version || currentVersion;
      if (!isCompatibleUpdate(manifest, activeVersion, status.native.versionCode)) return null;
      return { manifest, status };
    } catch (error) {
      if (["incompatible_release", "unsupported_manifest", "invalid_manifest", "invalid_path"].includes(error?.code)) {
        return null;
      }
      throw error;
    }
  }

  async stageRelease(candidate, onProgress = this.onProgress) {
    const status = await this.getStatus();
    const manifest = validateReleaseManifest(candidate, {
      nativeVersionCode: status.native.versionCode,
    });
    const suffix = makeSuffix();
    const stagingPath = `${RELEASE_ROOT}/staging/${manifest.id}-${suffix}`;
    const finalPath = `${RELEASE_ROOT}/releases/${manifest.id}`;
    let renamed = false;
    try {
      await ensureDirectory(this.filesystem, stagingPath, this.storageDirectory);
      if (!this.fetchImpl) throw new ReleaseError("offline", "Network access is unavailable.");
      const response = await this.fetchImpl(manifest.bundleUrl, { cache: "no-store", redirect: "error" });
      if (!response.ok) throw new ReleaseError("download_failed", "Unable to download the complete release archive.");
      requireSecureResponse(response, manifest.bundleUrl);
      const archive = await readResponseBytes(response, onProgress);
      if (await sha256Hex(archive) !== manifest.sha256) {
        throw new ReleaseError("hash_mismatch", "The release archive SHA-256 does not match the manifest.");
      }
      const entries = await extractZipArchive(archive);
      const files = await validateExtractedRelease(entries, manifest);
      let written = 0;
      for (const [path, data] of files) {
        await this.filesystem.writeFile({
          path: `${stagingPath}/${path}`,
          data: bytesToBase64(data),
          directory: this.storageDirectory,
          recursive: true,
        });
        written += 1;
        onProgress?.({ phase: "writing", written, total: files.size });
      }

      if (await pathExists(this.filesystem, finalPath, this.storageDirectory)) {
        const isProtected = status.active?.id === manifest.id || status.previous?.id === manifest.id;
        if (isProtected) {
          await this.plugin.validateRelease({ releaseId: manifest.id });
          await removeDirectory(this.filesystem, stagingPath, this.storageDirectory);
          return { releaseId: manifest.id, manifest, existing: true };
        }
        await removeDirectory(this.filesystem, finalPath, this.storageDirectory);
      }
      await ensureDirectory(this.filesystem, `${RELEASE_ROOT}/releases`, this.storageDirectory);
      await this.filesystem.rename({
        from: stagingPath,
        to: finalPath,
        directory: this.storageDirectory,
        toDirectory: this.storageDirectory,
      });
      renamed = true;
      await this.plugin.validateRelease({ releaseId: manifest.id });
      return { releaseId: manifest.id, manifest, existing: false };
    } catch (error) {
      await removeDirectory(this.filesystem, stagingPath, this.storageDirectory).catch(() => {});
      if (renamed) {
        const isProtected = status.active?.id === manifest.id || status.previous?.id === manifest.id;
        if (!isProtected) await removeDirectory(this.filesystem, finalPath, this.storageDirectory).catch(() => {});
      }
      if (error instanceof ReleaseError) throw error;
      throw new ReleaseError("staging_failed", `Unable to stage the release: ${errorMessage(error)}`, error);
    }
  }

  async activate(releaseId) {
    if (!this.plugin) throw new ReleaseError("native_unavailable", "The native release manager is not available.");
    return this.plugin.activate({ releaseId });
  }

  async reportStartupHealthy() {
    if (!this.plugin || !this.fetchImpl) return false;
    let status;
    try {
      status = await this.getStatus();
    } catch (error) {
      return false;
    }
    const active = status.active;
    if (!active?.id) return false;
    let response;
    try {
      response = await this.fetchImpl("release.json", { cache: "no-store" });
    } catch (error) {
      return false;
    }
    if (!response.ok) return false;
    let identity;
    try {
      identity = await response.json();
    } catch (error) {
      return false;
    }
    if (identity.id !== active.id || identity.version !== active.version) return false;
    await this.plugin.markHealthy({ releaseId: active.id });
    return true;
  }

  async rollback() {
    if (!this.plugin) throw new ReleaseError("native_unavailable", "The native release manager is not available.");
    return this.plugin.rollback();
  }
}

export async function createNativeReleaseManager(options = {}) {
  return NativeReleaseManager.create(options);
}
