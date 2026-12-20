# Publishing Vietaa on F-Droid

This guide covers preparing this Capacitor project for the official F-Droid
repository. F-Droid builds and signs apps from their public source; uploading an
APK alone is not the inclusion process.

## Current project details

- Android application ID: `dev.pages.vietaa`
- Capacitor app ID: `dev.pages.vietaa`
- Android version name and version code: `android/app/build.gradle`
- Web app directory: `www/`
- Android project directory: `android/`
- Google Services/Firebase plugins and remote Google Fonts are not used by the app.
- F-Droid source repository: <https://github.com/oriolgds/vieta>

## Before requesting inclusion

### 1. Use the bundled app in every store build

[`capacitor.config.json`](../capacitor.config.json) points Capacitor to `www/`
and does not set `server.url`. Keep it that way for both Play Store and F-Droid
builds: Capacitor packages and loads the checked-in web app locally, so the app
can start without a network connection. Do not configure a remote page as the
app's runtime code source.

Both builds can keep the same application ID if they are intended to be the
same app. Android cannot install both at once, and because Play and F-Droid
sign their releases with different keys, switching between stores generally
requires uninstalling the existing app first. Use different IDs only if
side-by-side installation is a requirement.

The app uses system-font fallbacks and no longer fetches Google Fonts. It keeps
the Android `INTERNET` permission for user-selected external links; confirm
whether it can be removed without breaking those links and check the final
merged manifest. Verify the app in airplane mode after a clean install. The
Google Maven repository in Gradle is still needed to resolve Android/AndroidX
build dependencies; it does not add Google Play Services to the app.

After generating and committing `package-lock.json`, install the locked
dependencies and sync the Android project after changing Capacitor
configuration or web assets:

```sh
npm ci
npx cap sync android
```

Check that the synced Android assets contain the current `www/` application
and that `android/app/src/main/assets/capacitor.config.json` has no
`server.url`. Do not use `npx cap run` or a development server as the release
verification.

### 2. Establish licensing and dependency provenance

F-Droid requires a public source repository with a FOSS license and only
acceptable FOSS dependencies. There is currently no tracked root `LICENSE`
file or `package-lock.json` in this repository. Before submission:

1. Choose and add the correct license only after confirming you have rights to
   license the app and its included assets.
2. Audit the Capacitor/Android and web dependencies and the licenses for fonts
   and other assets. Document any third-party notices as needed.
3. Generate and commit `package-lock.json`, then use `npm ci` for repeatable
   local installs. Do not commit credentials, signing keys, or a developer
   keystore.
4. Prove that the F-Droid build can obtain every required dependency without
   accessing the network during the build. A lockfile alone does not provide
   npm packages to F-Droid's isolated build environment. The Android Gradle
   project references `node_modules/@capacitor/android`, so the build
   instructions and F-Droid metadata must provide that source reproducibly.
   Do not rely on checked-in build output or a prebuilt APK as a substitute
   for building from source.

This dependency/bootstrap step is the main item to resolve before writing a
final F-Droid build recipe. Test it in a clean F-Droid build environment; a
successful build on a developer machine is not sufficient.

### 3. Check release versions and build the APK

For each release, increment `versionCode` (it must always increase) and set
the matching `versionName` in `android/app/build.gradle`. Commit the source,
then create a public Git tag for that exact release commit, such as `v1.2`.
F-Droid metadata should point to the immutable commit hash, not a moving
branch.

Once the offline dependency setup is in place, build the release APK from the
Android project:

```sh
cd android
./gradlew clean assembleRelease
```

The expected output is
`android/app/build/outputs/apk/release/app-release.apk`. F-Droid needs an APK,
not an Android App Bundle (`.aab`); F-Droid handles signing its repository
builds. Verify the release on a clean device/emulator, including first launch,
offline use, and upgrade from the previous release. Check the final manifest
and permissions rather than assuming they match the source manifest.

### 4. Prepare store listing material

The English and Spanish listing text, app icons, version `9` changelogs, and
three compressed app screenshots per language are prepared under
`fastlane/metadata/android/`. Do not use promotional graphics in place of
screenshots. The recommended layout is:

```text
fastlane/metadata/android/
└── en-US/
    ├── short_description.txt
    ├── full_description.txt
    ├── images/
    │   ├── icon.png
    │   └── phoneScreenshots/
    │       ├── 1.png
    │       └── 2.png
    └── changelogs/
        └── <versionCode>.txt
```

The short description must be fewer than 80 characters and have no trailing
period. Keep each version changelog under 500 characters. Add translations in
separate locale directories if available. Use real screenshots and an icon
that you have the right to publish.

## Submit to the official repository

1. Review the [F-Droid inclusion policy](https://f-droid.org/docs/Inclusion_Policy/)
   and [quick-start guide](https://f-droid.org/docs/Submitting_to_F-Droid_Quick_Start_Guide/).
2. Confirm the source repository and release tag are public, the project
   license and dependency licenses are clear, and the app builds from source.
3. Fork the
   [F-Droid data repository](https://gitlab.com/fdroid/fdroiddata), create a
   branch, and add `metadata/dev.pages.vietaa.yml`. The file describes the
   app and its source (`RepoType`, `Repo`), plus each release's `versionName`,
   `versionCode`, and immutable `commit`. Its build instructions must implement
   the verified offline dependency setup above.
4. Use the F-Droid server tools to lint and build the metadata locally (for
   example, `fdroid lint dev.pages.vietaa` and `fdroid build
   dev.pages.vietaa`). Fix all errors and review scanner findings; do not
   suppress findings without understanding and documenting them.
5. Open a merge request against `fdroiddata` and respond to maintainer
   feedback. Inclusion and publication happen after their review and build
   process; approval is not immediate or guaranteed.

For full metadata field requirements and current command behavior, refer to
the [build metadata reference](https://f-droid.org/docs/Build_Metadata_Reference/).

## Release checklist

- [ ] Play and F-Droid builds use bundled `www/` files, not `server.url`.
- [ ] Offline launch works; network requests and permissions are understood.
- [ ] License and all bundled dependency/asset licenses are documented.
- [ ] Dependency install/build works in F-Droid's isolated environment.
- [ ] `versionCode` increases; public release tag points to the source commit.
- [ ] Release APK is tested; no developer keystore or build artifact is needed.
- [ ] Listing text, icon, screenshots, and version changelog are committed.
- [ ] F-Droid metadata lints and builds successfully before opening the MR.
