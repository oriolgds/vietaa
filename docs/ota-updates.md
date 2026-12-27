# Native OTA release updates

Vietaa uses immutable, complete web releases on Android and iOS. The browser/PWA deployment does not use the native release manager.

## Release format

`www/version.json` contains only the version metadata used to build the bundled application. It is not a list of manually maintained hashes. Keep `minimumNativeVersion` at the oldest native binary that includes the release plugin; it is independent of the web release's `versionCode`, so a web-only release can remain installable on an older native shell.

Generate a release with:

```bash
npm run release:generate
```

This writes `release/version.json` and `release/releases/<release-id>.zip`. To produce a complete static Pages directory instead, run:

```bash
npm run release:pages
```

That command writes `release-pages/`, containing the normal `www/` application, the generated root `version.json` manifest, and the versioned ZIP under `releases/`. Deploy that directory as the Pages static output for OTA releases and keep the existing root `functions/` directory. Ordinary browser/PWA deployments can continue to use `www/`; native OTA distribution requires the generated manifest and archive files. The default archive URL is `https://vietaa.pages.dev/releases/<release-id>.zip`; use `--base-url` when generating for another origin.

`www/_headers` grants public CORS access to the manifest and versioned archives because native WebViews use a different local origin. It also prevents manifest caching and marks versioned archives immutable. Keep this file in the deployed static root.

The generator:

- recursively packages the complete `www/` tree, excluding development artifacts and previous archives;
- calculates SHA-256 for every runtime file and for the ZIP;
- writes `release.json` inside the archive with the release identity and file list;
- verifies the exact generated ZIP with the same parser and validator used on devices;
- never requires hashes to be edited by hand.

The ZIP writer uses stored entries so extraction does not depend on a WebView compression API. The device parser also accepts deflated entries when `DecompressionStream` is available. Archives are limited to 64 MB compressed and 128 MB extracted, with path, entry-count, CRC, and hash checks.

The remote manifest has this shape:

```json
{
  "schema": "vietaa-release@1",
  "id": "3.5-example",
  "version": "3.5",
  "versionCode": 22,
  "minimumNativeVersion": 21,
  "bundleUrl": "https://vietaa.pages.dev/releases/3.5-example.zip",
  "sha256": "<zip-sha256>",
  "files": [
    { "path": "index.html", "sha256": "<file-sha256>", "size": 100 }
  ]
}
```

`release.json` intentionally does not contain its own hash or the ZIP hash, avoiding a self-referential archive. It contains the same runtime file list as the manifest. The native plugin verifies those hashes again before activation.

## Device lifecycle

1. The shared JavaScript manager fetches and validates the manifest, including same-major compatibility and `minimumNativeVersion` against the installed native binary.
2. It downloads the complete ZIP into memory with progress reporting, verifies the archive SHA-256, extracts it into a new private `vietaa-releases/staging/` directory (`DATA` on Android and `LibraryNoCloud` on iOS), and verifies every file.
3. The staging directory is renamed to `releases/<release-id>/`. The active directory is never overwritten during download or extraction.
4. The native `ReleaseManager` plugin validates `release.json`, required entrypoints/assets, native compatibility, paths, sizes, and SHA-256 hashes. It then atomically replaces the small native `state.json` pointer and reloads the existing Capacitor WebView.
5. The new document loads from the same local origin (`https://localhost` on Android and `capacitor://localhost` on iOS). No remote HTML, remote `<base>`, `document.write`, or `file://` navigation is used.
6. After the application initializes, it reads its own `release.json` and calls `markHealthy`. Health confirmation triggers obsolete-release and staging cleanup. Cold starts also remove abandoned downloads while preserving the selected active and previous releases.

The bundled `public/` application is never copied into writable storage or modified. It remains the immutable last-resort fallback.

## Startup and rollback

The native state file contains only small release identities and health metadata, not application progress or HTML. A downloaded release moves through `pending`, `starting`, and `healthy` states.

- Android selects the release in `MainActivity.load()` before creating the bridge, using `Bridge.Builder.setServerPath`.
- iOS selects it in `VietaaBridgeViewController.capacitorDidLoad()` before the superclass performs its first navigation. The legacy NoCloud restore behavior is deliberately disabled in favor of this selector.
- A cold start marks a downloaded release as starting and starts a 30-second native watchdog. A release that does not report successful initialization is rolled back once to the previous known-good release, or to bundled assets if none is usable.
- A release that was already starting on the next process launch is not retried indefinitely. Recovery falls back instead.
- Native binary compatibility and release hashes are checked again during startup. Invalid state, missing or corrupted files, or an incompatible release falls back safely.

## Native integration

The custom plugin is registered in app source, not in generated Capacitor plugin lists:

- Android: `MainActivity` registers `ReleaseManagerPlugin` before `super.onCreate()` and supplies the selected `ServerPath` before `super.load()`.
- iOS: `CapacitorView` returns `VietaaBridgeViewController`; that controller registers `ReleaseManagerPlugin` with the existing bridge and selects the release root before `viewDidLoad()`.

Both platforms use Capacitor's existing local scheme handler and bridge. The plugin does not replace the WebView or duplicate application business logic.

The injected native bridge exposes plugin proxies at `Capacitor.Plugins.<name>`; it does not provide `Capacitor.registerPlugin`. `www/js/capacitor-utils.js` resolves plugins through `Capacitor.registerPlugin` when a runtime provides it and falls back to `Capacitor.Plugins` on the injected bridge. The same resolver is used for `ReleaseManager`, `Filesystem`, and `LocalNotifications`.

After changing canonical files in `www/`, use the normal Capacitor synchronization workflow when preparing a native build. Generated `android/app/src/main/assets/public/` and `ios/App/App/public/` copies are not edited manually.

## Migration and data

The old `vietaa:update:cachedVersion` and `vietaa:update:cachedHtml` values are removed at startup. They are never read as a release. User state under `vietaa:state:v2`, sync data, settings, statistics, and other application keys are left untouched. Release metadata is independent of `localStorage`.
