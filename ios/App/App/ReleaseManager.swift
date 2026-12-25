import Foundation
import Capacitor
import CryptoKit
import UIKit

public enum ReleaseManagerError: Error, LocalizedError {
    case invalidReleaseId
    case invalidState
    case invalidRelease
    case incompatibleRelease
    case healthMismatch

    public var errorDescription: String? {
        switch self {
        case .invalidReleaseId: return "Invalid release id"
        case .invalidState: return "Invalid native release state"
        case .invalidRelease: return "Invalid or incomplete release"
        case .incompatibleRelease: return "Release requires a newer native application"
        case .healthMismatch: return "Active release does not match the health report"
        }
    }
}

public struct ReleaseStartupSelection {
    public let releaseId: String?
    public let releasePath: String?
    public let release: [String: Any]?

    fileprivate init(releaseId: String?, releasePath: String?, release: [String: Any]?) {
        self.releaseId = releaseId
        self.releasePath = releasePath
        self.release = release
    }
}

/** Native private storage, validation, startup selection, and recovery for iOS. */
public enum ReleaseManager {
    public static let rootDirectory = "vietaa-releases"
    public static let healthTimeout: TimeInterval = 30

    private static let stateFile = "state.json"
    private static let releasesDirectory = "releases"
    private static let stagingDirectory = "staging"
    private static let lock = NSLock()
    private static let requiredFiles: Set<String> = [
        "index.html", "js/app.js", "css/style.css", "version.json", "js/lang/en.js", "js/lang/es.js"
    ]
    private static var healthWorkItem: DispatchWorkItem?

    private static func synchronized<T>(_ body: () throws -> T) rethrows -> T {
        lock.lock()
        defer { lock.unlock() }
        return try body()
    }

    private static var rootURL: URL {
        let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first!
        return library.appendingPathComponent("NoCloud", isDirectory: true)
            .appendingPathComponent(rootDirectory, isDirectory: true)
    }

    private static var releasesRootURL: URL {
        rootURL.appendingPathComponent(releasesDirectory, isDirectory: true)
    }

    private static var stateURL: URL {
        rootURL.appendingPathComponent(stateFile)
    }

    public static func nativeVersionCode() -> Int {
        guard let value = Bundle.main.infoDictionary?["CFBundleVersion"] else { return 0 }
        if let string = value as? String { return Int(string) ?? 0 }
        if let number = value as? NSNumber { return number.intValue }
        return 0
    }

    public static func nativeVersionName() -> String {
        guard let value = Bundle.main.infoDictionary?["CFBundleShortVersionString"] else { return "" }
        return (value as? String) ?? (value as? NSNumber)?.stringValue ?? ""
    }

    private static func emptyState() -> [String: Any] {
        ["schema": 1, "active": NSNull(), "previous": NSNull()]
    }

    private static func optionalRelease(_ state: [String: Any], _ key: String) -> [String: Any]? {
        state[key] as? [String: Any]
    }

    private static func jsonRelease(_ release: [String: Any]?) -> Any {
        if let release = release { return release }
        return NSNull()
    }

    private static func readState() throws -> [String: Any] {
        guard FileManager.default.fileExists(atPath: stateURL.path) else { return emptyState() }
        let data = try Data(contentsOf: stateURL)
        guard let state = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              (state["schema"] as? Int) == 1 else {
            throw ReleaseManagerError.invalidState
        }
        return state
    }

    private static func writeState(_ state: [String: Any]) throws {
        try FileManager.default.createDirectory(at: rootURL, withIntermediateDirectories: true)
        let data = try JSONSerialization.data(withJSONObject: state, options: [.sortedKeys])
        // Data's atomic write replaces the pointer without exposing a partial JSON document.
        try data.write(to: stateURL, options: .atomic)
    }

    private static func validReleaseId(_ id: String?) -> Bool {
        guard let id = id, !id.isEmpty, id.count <= 128,
              id.range(of: "^[A-Za-z0-9][A-Za-z0-9._-]*$", options: .regularExpression) != nil,
              id != ".", id != ".." else { return false }
        return true
    }

    private static func releaseDirectory(_ id: String) throws -> URL {
        guard validReleaseId(id) else { throw ReleaseManagerError.invalidReleaseId }
        let base = releasesRootURL.resolvingSymlinksInPath().standardizedFileURL
        let directory = base.appendingPathComponent(id, isDirectory: true).resolvingSymlinksInPath().standardizedFileURL
        guard directory.deletingLastPathComponent() == base else { throw ReleaseManagerError.invalidRelease }
        return directory
    }

    private static func fileInside(_ base: URL, _ relative: String) throws -> URL {
        guard !relative.isEmpty, !relative.hasPrefix("/"), !relative.contains("\\"), !relative.contains(":") else {
            throw ReleaseManagerError.invalidRelease
        }
        let parts = relative.split(separator: "/", omittingEmptySubsequences: false)
        guard parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }) else {
            throw ReleaseManagerError.invalidRelease
        }
        let canonicalBase = base.resolvingSymlinksInPath().standardizedFileURL
        let candidate = canonicalBase.appendingPathComponent(relative).resolvingSymlinksInPath().standardizedFileURL
        guard candidate.path.hasPrefix(canonicalBase.path + "/") else { throw ReleaseManagerError.invalidRelease }
        return candidate
    }

    private static func requireRegularFile(_ url: URL) throws {
        var directory: ObjCBool = false
        let values = try? url.resourceValues(forKeys: [.isSymbolicLinkKey])
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &directory), !directory.boolValue,
              values?.isSymbolicLink != true else {
            throw ReleaseManagerError.invalidRelease
        }
    }

    private static func sha256(_ url: URL) throws -> String {
        let digest = SHA256.hash(try Data(contentsOf: url))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    /** Reads release.json and optionally verifies every listed file before activation. */
    public static func releaseInfo(_ id: String, verifyHashes: Bool) throws -> [String: Any] {
        let directory = try releaseDirectory(id)
        let index = try fileInside(directory, "index.html")
        try requireRegularFile(index)
        let metadataURL = try fileInside(directory, "release.json")
        try requireRegularFile(metadataURL)
        guard let metadata = try JSONSerialization.jsonObject(with: Data(contentsOf: metadataURL)) as? [String: Any],
              metadata["id"] as? String == id,
              (metadata["version"] as? String ?? "").range(of: "^[vV]?[0-9]+([.][0-9]+)*$", options: .regularExpression) != nil,
              (metadata["versionCode"] as? Int ?? 0) > 0 else {
            throw ReleaseManagerError.invalidRelease
        }
        guard let minimum = metadata["minimumNativeVersion"] as? Int,
              nativeVersionCode() > 0, minimum >= 0, minimum <= nativeVersionCode() else {
            throw ReleaseManagerError.incompatibleRelease
        }
        guard let files = metadata["files"] as? [[String: Any]] else { throw ReleaseManagerError.invalidRelease }
        var listed: Set<String> = []
        for entry in files {
            guard let path = entry["path"] as? String, path != "release.json", !listed.contains(path),
                  let expectedHash = entry["sha256"] as? String,
                  expectedHash.range(of: "^[a-fA-F0-9]{64}$", options: .regularExpression) != nil else {
                throw ReleaseManagerError.invalidRelease
            }
            listed.insert(path)
            let file = try fileInside(directory, path)
            try requireRegularFile(file)
            if verifyHashes {
                let actualHash = try sha256(file)
                if actualHash.lowercased() != expectedHash.lowercased() {
                    throw ReleaseManagerError.invalidRelease
                }
            }
            if let size = entry["size"] as? Int {
                let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
                guard (attributes[.size] as? NSNumber)?.intValue == size else {
                    throw ReleaseManagerError.invalidRelease
                }
            }
        }
        guard requiredFiles.isSubset(of: listed) else { throw ReleaseManagerError.invalidRelease }
        return metadata
    }

    private static func knownGood(_ release: [String: Any]?) -> Bool {
        guard let release = release else { return false }
        return (release["status"] as? String == "healthy") || (release["lastHealthy"] as? Bool == true)
    }

    private static func usable(_ release: [String: Any]?) -> Bool {
        guard let release = release, let id = release["id"] as? String, validReleaseId(id) else { return false }
        do {
            let info = try releaseInfo(id, verifyHashes: true)
            return info["id"] as? String == release["id"] as? String
                && info["version"] as? String == release["version"] as? String
                && info["versionCode"] as? Int == release["versionCode"] as? Int
                && info["minimumNativeVersion"] as? Int == release["minimumNativeVersion"] as? Int
        } catch {
            return false
        }
    }

    private static func releaseState(_ info: [String: Any], _ status: String, _ attempts: Int, _ lastHealthy: Bool) -> [String: Any] {
        [
            "id": info["id"] as? String ?? "",
            "version": info["version"] as? String ?? "",
            "versionCode": info["versionCode"] as? Int ?? 0,
            "minimumNativeVersion": info["minimumNativeVersion"] as? Int ?? 0,
            "status": status,
            "attempts": attempts,
            "lastHealthy": lastHealthy
        ]
    }

    private static func selection(_ release: [String: Any]?) throws -> ReleaseStartupSelection {
        guard let release = release, let id = release["id"] as? String else {
            return ReleaseStartupSelection(releaseId: nil, releasePath: nil, release: nil)
        }
        return ReleaseStartupSelection(
            releaseId: id,
            releasePath: try releaseDirectory(id).path,
            release: release
        )
    }

    private static func setPersistedPath(_ path: String?) {
        if let path = path, !path.isEmpty {
            KeyValueStore.standard["serverBasePath"] = path
        } else {
            KeyValueStore.standard["serverBasePath"] = nil as String?
        }
    }

    private static func cleanupStaging() {
        try? FileManager.default.removeItem(at: rootURL.appendingPathComponent(stagingDirectory, isDirectory: true))
    }

    /** Removes abandoned downloads during cold-start selection, before the WebView uses them. */
    private static func cleanupReleases(_ state: [String: Any]) {
        let activeId = optionalRelease(state, "active")?.["id"] as? String
        let previousId = optionalRelease(state, "previous")?.["id"] as? String
        let preservedIds = [activeId, previousId].compactMap { $0 }
        guard let contents = try? FileManager.default.contentsOfDirectory(at: releasesRootURL, includingPropertiesForKeys: nil) else {
            return
        }
        for release in contents where release.hasDirectoryPath {
            if !preservedIds.contains(release.lastPathComponent) {
                try? FileManager.default.removeItem(at: release)
            }
        }
    }

    @discardableResult
    private static func recover(_ state: inout [String: Any]) throws -> ReleaseStartupSelection {
        let previous = optionalRelease(state, "previous")
        if knownGood(previous), usable(previous) {
            var next = previous!
            next["status"] = "starting"
            next["attempts"] = 1
            next["lastHealthy"] = true
            state["active"] = next
            state["previous"] = NSNull()
            try writeState(state)
            let path = try releaseDirectory(next["id"] as? String ?? "").path
            setPersistedPath(path)
            return try selection(next)
        }
        state["active"] = NSNull()
        state["previous"] = NSNull()
        try writeState(state)
        setPersistedPath(nil)
        return ReleaseStartupSelection(releaseId: nil, releasePath: nil, release: nil)
    }

    /** Selects the release before CAPBridgeViewController performs its first load. */
    public static func resolveStartup() -> ReleaseStartupSelection {
        synchronized {
            do {
                var state = try readState()
                if let active = optionalRelease(state, "active") {
                    let status = active["status"] as? String ?? "healthy"
                    let attempts = active["attempts"] as? Int ?? 0
                    let retryExhausted = status == "starting" && attempts >= 1
                    let validStatus = ["pending", "starting", "healthy"].contains(status)
                    if !usable(active) || retryExhausted || !validStatus {
                        let recovered = try recover(&state)
                        cleanupReleases(state)
                        return recovered
                    }
                    var next = active
                    let wasHealthy = knownGood(active)
                    next["status"] = "starting"
                    next["attempts"] = status == "starting" ? attempts + 1 : 1
                    next["lastHealthy"] = wasHealthy
                    state["active"] = next
                    try writeState(state)
                    cleanupStaging()
                    cleanupReleases(state)
                    let path = try releaseDirectory(next["id"] as? String ?? "").path
                    setPersistedPath(path)
                    return try selection(next)
                }
                state["previous"] = NSNull()
                try writeState(state)
                cleanupStaging()
                cleanupReleases(state)
                setPersistedPath(nil)
                return ReleaseStartupSelection(releaseId: nil, releasePath: nil, release: nil)
            } catch {
                setPersistedPath(nil)
                return ReleaseStartupSelection(releaseId: nil, releasePath: nil, release: nil)
            }
        }
    }

    private static func loadRelease(_ bridge: CAPBridgeProtocol?, path: String?) {
        guard let bridge = bridge else { return }
        if !Thread.isMainThread {
            DispatchQueue.main.async { loadRelease(bridge, path: path) }
            return
        }
        let destination: String?
        if let path = path {
            destination = path
        } else {
            destination = Bundle.main.url(forResource: "public", withExtension: nil)?.path
        }
        guard let destination = destination, FileManager.default.fileExists(atPath: destination) else { return }
        bridge.setServerBasePath(destination)
        let url = bridge.config.appStartServerURL
        bridge.webView?.load(URLRequest(url: url))
    }

    /** Validates and atomically makes a fully staged release active. */
    @discardableResult
    public static func activate(bridge: CAPBridgeProtocol?, id: String) throws -> [String: Any] {
        let result: [String: Any] = try synchronized {
            let info = try releaseInfo(id, verifyHashes: true)
            var state = try readState()
            let oldActive = optionalRelease(state, "active")
            var previous = optionalRelease(state, "previous")
            if knownGood(oldActive), usable(oldActive) {
                var healthy = oldActive!
                healthy["status"] = "healthy"
                healthy["attempts"] = 0
                healthy["lastHealthy"] = true
                previous = healthy
            } else if !knownGood(previous) || !usable(previous) {
                previous = nil
            }
            let next = releaseState(info, "pending", 0, false)
            state["active"] = next
            state["previous"] = jsonRelease(previous)
            try writeState(state)
            let path = try releaseDirectory(id).path
            setPersistedPath(path)
            loadRelease(bridge, path: path)
            return next
        }
        scheduleHealthCheck(bridge: bridge, releaseId: id)
        return result
    }

    /** Marks the active release healthy only after the web app initialized. */
    @discardableResult
    public static func markHealthy(id: String) throws -> [String: Any] {
        try synchronized {
            var state = try readState()
            guard var active = optionalRelease(state, "active"),
                  active["id"] as? String == id, usable(active) else {
                throw ReleaseManagerError.healthMismatch
            }
            active["status"] = "healthy"
            active["attempts"] = 0
            active["lastHealthy"] = true
            state["active"] = active
            try writeState(state)
            cleanupStaging()
            let activeId = active["id"] as? String ?? ""
            let previousId = optionalRelease(state, "previous")?.["id"] as? String ?? ""
            if let contents = try? FileManager.default.contentsOfDirectory(at: releasesRootURL, includingPropertiesForKeys: nil) {
                for release in contents where release.hasDirectoryPath {
                    let id = release.lastPathComponent
                    if id != activeId && id != previousId {
                        try? FileManager.default.removeItem(at: release)
                    }
                }
            }
            return active
        }
    }

    /** Rolls back once to the previous known-good release, or to bundled assets. */
    @discardableResult
    public static func rollback(bridge: CAPBridgeProtocol?) throws -> [String: Any]? {
        let selection: ReleaseStartupSelection = try synchronized {
            var state = try readState()
            return try recover(&state)
        }
        loadRelease(bridge, path: selection.releasePath)
        if let id = selection.releaseId { scheduleHealthCheck(bridge: bridge, releaseId: id) }
        return selection.release
    }

    public static func status() throws -> [String: Any] {
        try synchronized {
            let state = try readState()
            let native: [String: Any] = [
                "platform": "ios",
                "version": nativeVersionName(),
                "versionCode": nativeVersionCode()
            ]
            return [
                "native": native,
                "active": jsonRelease(optionalRelease(state, "active")),
                "previous": jsonRelease(optionalRelease(state, "previous"))
            ]
        }
    }

    /** Schedules one watchdog; an older timer is cancelled when a new release starts. */
    public static func scheduleHealthCheck(bridge: CAPBridgeProtocol?, releaseId: String?) {
        guard let releaseId = releaseId, !releaseId.isEmpty else { return }
        if !Thread.isMainThread {
            DispatchQueue.main.async { scheduleHealthCheck(bridge: bridge, releaseId: releaseId) }
            return
        }
        healthWorkItem?.cancel()
        let item = DispatchWorkItem {
            let selection: ReleaseStartupSelection? = synchronized {
                do {
                    var state = try readState()
                    guard let active = optionalRelease(state, "active"),
                          active["id"] as? String == releaseId,
                          active["status"] as? String != "healthy" else { return nil }
                    return try recover(&state)
                } catch {
                    return ReleaseStartupSelection(releaseId: nil, releasePath: nil, release: nil)
                }
            }
            guard let selection = selection else { return }
            loadRelease(bridge, path: selection.releasePath)
            if let id = selection.releaseId { scheduleHealthCheck(bridge: bridge, releaseId: id) }
        }
        healthWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + healthTimeout, execute: item)
    }
}

@objc(ReleaseManagerPlugin)
public final class ReleaseManagerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReleaseManagerPlugin"
    public let jsName = "ReleaseManager"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "validateRelease", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "activate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "markHealthy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rollback", returnType: CAPPluginReturnPromise)
    ]

    private func releaseId(_ call: CAPPluginCall) throws -> String {
        guard let id = call.getString("releaseId"), !id.isEmpty else { throw ReleaseManagerError.invalidReleaseId }
        return id
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        do { call.resolve(try ReleaseManager.status()) } catch { call.reject(error.localizedDescription) }
    }

    @objc func validateRelease(_ call: CAPPluginCall) {
        do {
            let id = try releaseId(call)
            let info = try ReleaseManager.releaseInfo(id, verifyHashes: true)
            call.resolve(["valid": true, "release": info])
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func activate(_ call: CAPPluginCall) {
        do {
            let id = try releaseId(call)
            let active = try ReleaseManager.activate(bridge: bridge, id: id)
            call.resolve(["active": active, "reloaded": bridge != nil])
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func markHealthy(_ call: CAPPluginCall) {
        do {
            let id = try releaseId(call)
            let active = try ReleaseManager.markHealthy(id: id)
            call.resolve(["active": active])
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func rollback(_ call: CAPPluginCall) {
        do {
            let active = try ReleaseManager.rollback(bridge: bridge)
            let value: Any
            if let active = active { value = active } else { value = NSNull() }
            call.resolve(["active": value])
        } catch { call.reject(error.localizedDescription) }
    }
}

/** Selects the release root before the superclass loads its first document. */
public final class VietaaBridgeViewController: CAPBridgeViewController {
    private var observedReleaseId: String?

    override public func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(ReleaseManagerPlugin())
        let selection = ReleaseManager.resolveStartup()
        observedReleaseId = selection.releaseId
        if let path = selection.releasePath { bridge?.setServerBasePath(path) }
    }

    override public func updateAppLocationIfNeeded() {
        // ReleaseManager performs selection; do not use Capacitor's legacy NoCloud restore path.
    }

    override public func viewDidLoad() {
        super.viewDidLoad()
        ReleaseManager.scheduleHealthCheck(bridge: bridge, releaseId: observedReleaseId)
    }
}
