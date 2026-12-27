package dev.pages.vietaa;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.plugin.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** Native, platform-private storage and startup policy for immutable web releases. */
public final class ReleaseManager {
    public static final String ROOT_DIRECTORY = "vietaa-releases";
    public static final long HEALTH_TIMEOUT_MS = 30000;

    private static final String STATE_FILE = "state.json";
    private static final String RELEASES_DIRECTORY = "releases";
    private static final String STAGING_DIRECTORY = "staging";
    private static final Object LOCK = new Object();
    private static final Set<String> REQUIRED_FILES = new HashSet<>(Arrays.asList(
        "index.html", "js/app.js", "css/style.css", "version.json", "js/lang/en.js", "js/lang/es.js"
    ));

    private static Handler healthHandler;
    private static Runnable healthRunnable;

    private ReleaseManager() {}

    public static final class StartupSelection {
        public final String releaseId;
        public final String releasePath;
        public final JSONObject release;

        StartupSelection(String releaseId, String releasePath, JSONObject release) {
            this.releaseId = releaseId;
            this.releasePath = releasePath;
            this.release = release;
        }
    }

    private static File root(Context context) {
        return new File(context.getFilesDir(), ROOT_DIRECTORY);
    }

    private static File releasesRoot(Context context) {
        return new File(root(context), RELEASES_DIRECTORY);
    }

    private static File stateFile(Context context) {
        return new File(root(context), STATE_FILE);
    }

    public static int nativeVersionCode(Context context) {
        try {
            PackageManager manager = context.getPackageManager();
            PackageInfo info = manager.getPackageInfo(context.getPackageName(), 0);
            return (int) PackageInfoCompat.getLongVersionCode(info);
        } catch (Exception error) {
            return 0;
        }
    }

    public static String nativeVersionName(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception error) {
            return "";
        }
    }

    private static JSONObject emptyState() {
        try {
            return new JSONObject()
                .put("schema", 1)
                .put("active", JSONObject.NULL)
                .put("previous", JSONObject.NULL);
        } catch (JSONException error) {
            throw new IllegalStateException(error);
        }
    }

    private static JSONObject optionalRelease(JSONObject state, String key) {
        Object value = state.opt(key);
        return value instanceof JSONObject ? (JSONObject) value : null;
    }

    private static JSONObject copyRelease(JSONObject release) throws JSONException {
        return release == null ? null : new JSONObject(release.toString());
    }

    private static String readFile(File file) throws IOException {
        try (FileInputStream input = new FileInputStream(file);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString("UTF-8");
        }
    }

    private static void writeFile(File file, String value) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs() && !parent.isDirectory()) {
            throw new IOException("Unable to create release directory");
        }
        try (FileOutputStream output = new FileOutputStream(file)) {
            output.write(value.getBytes("UTF-8"));
            output.getFD().sync();
        }
    }

    private static JSONObject readState(Context context) throws IOException, JSONException {
        File file = stateFile(context);
        if (!file.isFile()) return emptyState();
        JSONObject state = new JSONObject(readFile(file));
        if (state.optInt("schema", 0) != 1) throw new JSONException("Unsupported release state schema");
        return state;
    }

    private static void writeState(Context context, JSONObject state) throws IOException {
        File destination = stateFile(context);
        File temporary = new File(root(context), STATE_FILE + ".tmp");
        writeFile(temporary, state.toString());
        try {
            Files.move(
                temporary.toPath(), destination.toPath(),
                StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING
            );
        } catch (java.nio.file.AtomicMoveNotSupportedException error) {
            Files.move(temporary.toPath(), destination.toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private static boolean validReleaseId(String id) {
        return id != null && id.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")
            && !id.equals(".") && !id.equals("..");
    }

    private static File releaseDirectory(Context context, String id) throws IOException {
        if (!validReleaseId(id)) throw new IOException("Invalid release id");
        File base = releasesRoot(context).getCanonicalFile();
        File directory = new File(base, id).getCanonicalFile();
        if (!base.equals(directory.getParentFile())) throw new IOException("Release path escapes its root");
        return directory;
    }

    private static File fileInside(File base, String relative) throws IOException {
        if (relative == null || relative.isEmpty() || relative.startsWith("/") || relative.contains("\\") || relative.contains(":")) {
            throw new IOException("Invalid release file path");
        }
        String[] parts = relative.split("/");
        for (String part : parts) {
            if (part.isEmpty() || part.equals(".") || part.equals("..")) throw new IOException("Unsafe release path");
        }
        File canonicalBase = base.getCanonicalFile();
        File candidate = new File(canonicalBase, relative).getCanonicalFile();
        if (!candidate.getPath().startsWith(canonicalBase.getPath() + File.separator)) {
            throw new IOException("Release file escapes its root");
        }
        return candidate;
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder result = new StringBuilder();
        for (byte value : digest.digest()) result.append(String.format("%02x", value & 0xff));
        return result.toString();
    }

    /** Reads and, when requested, verifies every file listed by release.json. */
    public static JSONObject releaseInfo(Context context, String id, boolean verifyHashes) throws Exception {
        File directory = releaseDirectory(context, id);
        File index = fileInside(directory, "index.html");
        if (!index.isFile() || Files.isSymbolicLink(index.toPath())) throw new IOException("Release entrypoint is missing");
        File metadataFile = fileInside(directory, "release.json");
        if (!metadataFile.isFile() || Files.isSymbolicLink(metadataFile.toPath())) throw new IOException("Release metadata is missing");
        JSONObject metadata = new JSONObject(readFile(metadataFile));
        if (!id.equals(metadata.optString("id"))) {
            throw new IOException("Release metadata id mismatch");
        }
        String version = metadata.optString("version");
        if (!validReleaseId(metadata.optString("id")) || !version.matches("[vV]?[0-9]+([.][0-9]+)*")
            || metadata.optInt("versionCode", -1) <= 0) {
            throw new IOException("Invalid release metadata");
        }
        int minimumNativeVersion = metadata.optInt("minimumNativeVersion", -1);
        int installedNativeVersion = nativeVersionCode(context);
        if (installedNativeVersion <= 0 || minimumNativeVersion < 0 || minimumNativeVersion > installedNativeVersion) {
            throw new IOException("Release is incompatible with this native application");
        }
        JSONArray files = metadata.optJSONArray("files");
        if (files == null) throw new IOException("Release metadata has no file list");
        Set<String> listed = new HashSet<>();
        for (int fileIndex = 0; fileIndex < files.length(); fileIndex++) {
            JSONObject entry = files.optJSONObject(fileIndex);
            if (entry == null) throw new IOException("Invalid release file entry");
            String path = entry.optString("path");
            if (path.equals("release.json") || !listed.add(path)) throw new IOException("Duplicate release path");
            File file = fileInside(directory, path);
            if (!file.isFile() || Files.isSymbolicLink(file.toPath())) throw new IOException("Release file is missing: " + path);
            String expectedHash = entry.optString("sha256");
            if (!expectedHash.matches("[a-fA-F0-9]{64}")) throw new IOException("Invalid release hash");
            if (verifyHashes && !sha256(file).equalsIgnoreCase(expectedHash)) {
                throw new IOException("Release hash mismatch: " + path);
            }
            if (entry.has("size") && entry.optLong("size", -1) != file.length()) {
                throw new IOException("Release size mismatch: " + path);
            }
        }
        for (String required : REQUIRED_FILES) {
            if (!listed.contains(required)) throw new IOException("Required release asset is missing: " + required);
        }
        return metadata;
    }

    private static boolean knownGood(JSONObject release) {
        return release != null && ("healthy".equals(release.optString("status")) || release.optBoolean("lastHealthy", false));
    }

    private static boolean usable(Context context, JSONObject release) {
        if (release == null || !validReleaseId(release.optString("id"))) return false;
        try {
            JSONObject info = releaseInfo(context, release.optString("id"), true);
            return info.optString("id").equals(release.optString("id"))
                && info.optString("version").equals(release.optString("version"))
                && info.optInt("versionCode", -1) == release.optInt("versionCode", -2)
                && info.optInt("minimumNativeVersion", -1) == release.optInt("minimumNativeVersion", -2);
        } catch (Exception error) {
            return false;
        }
    }

    private static JSONObject releaseState(JSONObject info, String status, int attempts, boolean lastHealthy) throws JSONException {
        return new JSONObject()
            .put("id", info.optString("id"))
            .put("version", info.optString("version"))
            .put("versionCode", info.optInt("versionCode"))
            .put("minimumNativeVersion", info.optInt("minimumNativeVersion"))
            .put("status", status)
            .put("attempts", attempts)
            .put("lastHealthy", lastHealthy);
    }

    private static StartupSelection selection(Context context, JSONObject release) throws IOException {
        if (release == null) return new StartupSelection(null, null, null);
        return new StartupSelection(
            release.optString("id"), releaseDirectory(context, release.optString("id")).getAbsolutePath(), release
        );
    }

    private static void setPersistedPath(Context context, String path) {
        context.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putString(WebView.CAP_SERVER_PATH, path == null ? "" : path).apply();
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteRecursively(child);
        // This method is only called for paths below the app-private release root.
        file.delete();
    }

    private static void cleanupStaging(Context context) {
        deleteRecursively(new File(root(context), STAGING_DIRECTORY));
    }

    /** Removes abandoned downloads during cold-start selection, before the WebView uses them. */
    private static void cleanupReleases(Context context, JSONObject state) {
        JSONObject active = optionalRelease(state, "active");
        JSONObject previous = optionalRelease(state, "previous");
        String activeId = active == null ? null : active.optString("id");
        String previousId = previous == null ? null : previous.optString("id");
        File[] releases = releasesRoot(context).listFiles();
        if (releases == null) return;
        for (File release : releases) {
            if (!release.isDirectory()) continue;
            String id = release.getName();
            if (!id.equals(activeId) && !id.equals(previousId)) deleteRecursively(release);
        }
    }

    private static StartupSelection recover(Context context, JSONObject state) throws Exception {
        JSONObject previous = optionalRelease(state, "previous");
        if (knownGood(previous) && usable(context, previous)) {
            JSONObject next = copyRelease(previous);
            next.put("status", "starting");
            next.put("attempts", 1);
            next.put("lastHealthy", true);
            state.put("active", next);
            state.put("previous", JSONObject.NULL);
            writeState(context, state);
            String path = releaseDirectory(context, next.optString("id")).getAbsolutePath();
            setPersistedPath(context, path);
            return selection(context, next);
        }
        state.put("active", JSONObject.NULL);
        state.put("previous", JSONObject.NULL);
        writeState(context, state);
        setPersistedPath(context, "");
        return new StartupSelection(null, null, null);
    }

    /** Selects the release before Bridge creates and loads the WebView. */
    public static StartupSelection resolveStartup(Context context) {
        synchronized (LOCK) {
            try {
                JSONObject state = readState(context);
                JSONObject active = optionalRelease(state, "active");
                if (active != null) {
                    String status = active.optString("status", "healthy");
                    int attempts = active.optInt("attempts", 0);
                    boolean retryExhausted = "starting".equals(status) && attempts >= 1;
                    boolean validStatus = status.equals("pending") || status.equals("starting") || status.equals("healthy");
                    if (!usable(context, active) || retryExhausted || !validStatus) {
                        StartupSelection recovered = recover(context, state);
                        cleanupReleases(context, state);
                        return recovered;
                    }
                    boolean wasHealthy = knownGood(active);
                    active.put("status", "starting");
                    active.put("attempts", "starting".equals(status) ? attempts + 1 : 1);
                    active.put("lastHealthy", wasHealthy);
                    state.put("active", active);
                    writeState(context, state);
                    cleanupStaging(context);
                    cleanupReleases(context, state);
                    String path = releaseDirectory(context, active.optString("id")).getAbsolutePath();
                    setPersistedPath(context, path);
                    return selection(context, active);
                }
                state.put("previous", JSONObject.NULL);
                writeState(context, state);
                cleanupStaging(context);
                cleanupReleases(context, state);
                setPersistedPath(context, "");
                return new StartupSelection(null, null, null);
            } catch (Exception error) {
                // A corrupt pointer or state file must never prevent bundled recovery.
                setPersistedPath(context, "");
                return new StartupSelection(null, null, null);
            }
        }
    }

    /** Validates and atomically makes a fully staged release active. */
    public static JSONObject activate(Context context, Bridge bridge, String id) throws Exception {
        JSONObject result;
        synchronized (LOCK) {
            JSONObject info = releaseInfo(context, id, true);
            JSONObject state = readState(context);
            JSONObject oldActive = optionalRelease(state, "active");
            JSONObject previous = optionalRelease(state, "previous");
            if (knownGood(oldActive) && usable(context, oldActive)) {
                previous = copyRelease(oldActive);
                previous.put("status", "healthy");
                previous.put("attempts", 0);
                previous.put("lastHealthy", true);
            } else if (!knownGood(previous) || !usable(context, previous)) {
                previous = null;
            }
            JSONObject next = releaseState(info, "pending", 0, false);
            state.put("active", next);
            state.put("previous", previous == null ? JSONObject.NULL : previous);
            writeState(context, state);
            scheduleHealthCheck(context, bridge, id);
            String path = releaseDirectory(context, id).getAbsolutePath();
            setPersistedPath(context, path);
            result = next;
            if (bridge != null) bridge.setServerBasePath(path);
        }
        return result;
    }

    /** Marks the active release healthy only after the web app initialized. */
    public static JSONObject markHealthy(Context context, String id) throws Exception {
        synchronized (LOCK) {
            JSONObject state = readState(context);
            JSONObject active = optionalRelease(state, "active");
            if (active == null || !id.equals(active.optString("id")) || !usable(context, active)) {
                throw new IOException("Active release does not match the health report");
            }
            active.put("status", "healthy");
            active.put("attempts", 0);
            active.put("lastHealthy", true);
            state.put("active", active);
            writeState(context, state);
            cleanupStaging(context);
            File[] releases = releasesRoot(context).listFiles();
            if (releases != null) {
                String previousId = optionalRelease(state, "previous") == null ? null : optionalRelease(state, "previous").optString("id");
                for (File release : releases) {
                    if (!release.isDirectory()) continue;
                    boolean keepPrevious = previousId != null && previousId.equals(release.getName());
                    if (!id.equals(release.getName()) && !keepPrevious) deleteRecursively(release);
                }
            }
            return active;
        }
    }

    /** Rolls back once to the previous known-good release, or to immutable bundled assets. */
    public static JSONObject rollback(Context context, Bridge bridge) throws Exception {
        StartupSelection selection;
        synchronized (LOCK) {
            JSONObject state = readState(context);
            selection = recover(context, state);
            if (bridge != null) {
                if (selection.releasePath != null) bridge.setServerBasePath(selection.releasePath);
                else bridge.setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
            }
        }
        if (selection.releaseId != null) scheduleHealthCheck(context, bridge, selection.releaseId);
        return selection.release;
    }

    public static JSONObject status(Context context) throws Exception {
        synchronized (LOCK) {
            JSONObject state = readState(context);
            JSONObject nativeInfo = new JSONObject()
                .put("platform", "android")
                .put("version", nativeVersionName(context))
                .put("versionCode", nativeVersionCode(context));
            return new JSONObject()
                .put("native", nativeInfo)
                .put("active", optionalRelease(state, "active") == null ? JSONObject.NULL : optionalRelease(state, "active"))
                .put("previous", optionalRelease(state, "previous") == null ? JSONObject.NULL : optionalRelease(state, "previous"));
        }
    }

    /** Schedules one watchdog; an older timer is cancelled when a new release starts. */
    public static void scheduleHealthCheck(Context context, Bridge bridge, String releaseId) {
        if (releaseId == null || releaseId.isEmpty()) return;
        Context applicationContext = context.getApplicationContext();
        synchronized (LOCK) {
            if (healthHandler != null && healthRunnable != null) healthHandler.removeCallbacks(healthRunnable);
            healthHandler = new Handler(Looper.getMainLooper());
            healthRunnable = () -> {
                StartupSelection selection;
                synchronized (LOCK) {
                    try {
                        JSONObject state = readState(applicationContext);
                        JSONObject active = optionalRelease(state, "active");
                        if (active == null || !releaseId.equals(active.optString("id")) || "healthy".equals(active.optString("status"))) return;
                        selection = recover(applicationContext, state);
                    } catch (Exception error) {
                        selection = new StartupSelection(null, null, null);
                    }
                }
                if (bridge != null) {
                    if (selection.releasePath != null) bridge.setServerBasePath(selection.releasePath);
                    else bridge.setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
                }
                if (selection.releaseId != null) scheduleHealthCheck(applicationContext, bridge, selection.releaseId);
            };
            healthHandler.postDelayed(healthRunnable, HEALTH_TIMEOUT_MS);
        }
    }
}
