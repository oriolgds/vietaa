import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { crc32, extractZipArchive, validateExtractedRelease } from "../www/js/release-utils.js";

const SCHEMA = "vietaa-release@1";
const DEFAULT_BASE_URL = "https://vietaa.pages.dev";
const EXCLUDED_DIRECTORIES = new Set([".git", "node_modules", "release", "release-pages", "releases", "dist", "build"]);
const EXCLUDED_FILES = new Set([".DS_Store", ".env", "release.json"]);

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`Missing value for --${name}`);
  return value;
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function listFiles(root, relative = "") {
  const directory = path.join(root, relative);
  const output = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRECTORIES.has(entry.name) && !child.startsWith("releases/")) {
        output.push(...listFiles(root, child));
      }
    } else if (entry.isFile() && !EXCLUDED_FILES.has(entry.name) && !entry.name.endsWith(".map") && !entry.name.endsWith(".zip")) {
      output.push(child);
    }
  }
  return output.sort();
}

function fileRecord(root, relative) {
  const data = readFileSync(path.join(root, relative));
  return { path: relative, data, sha256: sha256(data), size: data.length };
}

function makeStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + file.data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function copyWebTree(source, destination) {
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  for (const relative of listFiles(source)) {
    const target = path.join(destination, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(path.join(source, relative), target);
  }
}

async function main() {
  const source = path.resolve(option("www", "www"));
  const output = path.resolve(option("output", "release"));
  const pagesOutputOption = option("pages-output", null);
  const pagesOutput = pagesOutputOption ? path.resolve(pagesOutputOption) : null;
  const baseUrl = option("base-url", DEFAULT_BASE_URL).replace(/\/+$/, "");
  const metadata = JSON.parse(readFileSync(path.join(source, "version.json"), "utf8"));
  if (typeof metadata.version !== "string" || !Number.isSafeInteger(metadata.versionCode)) {
    throw new Error("www/version.json must contain version and integer versionCode values.");
  }
  const minimumNativeVersion = metadata.minimumNativeVersion ?? metadata.versionCode;
  if (!Number.isSafeInteger(minimumNativeVersion) || minimumNativeVersion < 0) {
    throw new Error("minimumNativeVersion must be a non-negative integer.");
  }

  const sourceFiles = listFiles(source).map((relative) => fileRecord(source, relative));
  if (!sourceFiles.some((file) => file.path === "index.html")) throw new Error("www/index.html is missing.");
  const treeHash = createHash("sha256");
  for (const file of sourceFiles) {
    treeHash.update(file.path, "utf8");
    treeHash.update(Buffer.from([0]));
    treeHash.update(file.data);
    treeHash.update(Buffer.from([0]));
  }
  const version = metadata.version.trim().replace(/^v/i, "");
  const safeVersion = version.replace(/[^A-Za-z0-9._-]/g, "-");
  const id = `${safeVersion}-${treeHash.digest("hex").slice(0, 12)}`;
  const files = sourceFiles.map(({ path: filePath, sha256: hash, size }) => ({ path: filePath, sha256: hash, size }));
  const releaseMetadata = {
    id,
    version,
    versionCode: metadata.versionCode,
    minimumNativeVersion,
    files,
  };
  const releaseJson = Buffer.from(`${JSON.stringify(releaseMetadata, null, 2)}\n`, "utf8");
  const archiveFiles = [...sourceFiles, { path: "release.json", data: releaseJson }]
    .sort((a, b) => a.path.localeCompare(b.path));
  const archive = makeStoredZip(archiveFiles);
  const archiveHash = sha256(archive);
  const manifest = {
    schema: SCHEMA,
    id,
    version,
    versionCode: metadata.versionCode,
    minimumNativeVersion,
    bundleUrl: `${baseUrl}/releases/${id}.zip`,
    sha256: archiveHash,
    files,
  };

  // Verify the exact bytes that will be deployed before writing them.
  const entries = await extractZipArchive(archive);
  await validateExtractedRelease(entries, manifest);

  mkdirSync(path.join(output, "releases"), { recursive: true });
  writeFileSync(path.join(output, "releases", `${id}.zip`), archive);
  writeFileSync(path.join(output, "version.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  if (pagesOutput) {
    copyWebTree(source, pagesOutput);
    mkdirSync(path.join(pagesOutput, "releases"), { recursive: true });
    writeFileSync(path.join(pagesOutput, "releases", `${id}.zip`), archive);
    writeFileSync(path.join(pagesOutput, "version.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  }

  process.stdout.write(`${JSON.stringify({
    id,
    version,
    versionCode: metadata.versionCode,
    files: files.length + 1,
    archiveBytes: archive.length,
    sha256: archiveHash,
    manifest: path.join(output, "version.json"),
    archive: path.join(output, "releases", `${id}.zip`),
    pagesOutput: pagesOutput || undefined,
  }, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
