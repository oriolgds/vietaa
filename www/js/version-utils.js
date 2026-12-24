export function parseVersion(value) {
  return String(value || "")
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function versionGreater(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const leftPart = left[i] || 0;
    const rightPart = right[i] || 0;
    if (leftPart !== rightPart) return leftPart > rightPart;
  }
  return false;
}

export function sameMajorVersion(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  return (left[0] || 0) === (right[0] || 0);
}

export function getNewVersions(sinceVersion, versions) {
  if (!Array.isArray(versions)) return [];
  return versions.filter((entry) => (
    entry &&
    typeof entry.version === "string" &&
    versionGreater(entry.version, sinceVersion)
  ));
}
