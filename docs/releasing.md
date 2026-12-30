# Releasing

## Test APK

`.github/workflows/android-apk.yml` builds a signed production APK (64-bit ARM) for every push to `main` and
every version tag. Download it from the artifacts of the
[latest run](https://github.com/garritfra/pudding/actions/workflows/android-apk.yml); GitHub deletes artifacts
after 90 days by default.

- The APK is signed with the upload key, the Play Store version with the Play app signing key. Android does not
  install one over the other: uninstall the Play Store version first.
- Google Sign-In needs the upload key's SHA-1 (shown in the summary of each run) to be registered for
  `de.garritfra.fling` in the Firebase project `fling-list`.

## Release (Google Play)

GitHub Actions builds and uploads the app with fastlane (`fastlane/Fastfile`). It is signed with the
upload key of the previous Flutter app; the key and Play credentials are in the repository's secrets.

1. Increase `version` in `package.json` (`npm version <version> --no-git-tag-version`) and `versionCode` in
   `app.config.ts`. Google Play accepts each `versionCode` only once.
2. Update `CHANGELOG.md` and commit with the name of the version.
3. Push the commit to `main` and wait until its CI run is green. It deploys the rules and functions that the app needs.
4. `git tag -a v<version> -m "$(git shortlog <last tag>..HEAD)"` and `git push origin v<version>`. Pushing the tag builds
   the app and uploads it to the beta track. If that fails, repeat it with
   `gh workflow run release-android.yml --ref v<version> -f lane=beta`.
5. Test the beta, then release it to everyone:
   `gh workflow run release-android.yml --ref v<version> -f lane=promote_to_production`
6. Create a GitHub release with the version's changelog.

Google Sign-In only works if the SHA-1 of the Play app signing key is registered in the Firebase project
`fling-list` (it has been since 1.0.0). After that, `firebase/prod/google-services.json` must be
downloaded again.

Links to shared recipes and invitations only open in the app if the SHA-256 of the Play app signing key is registered
there as well, see “Links and public pages” in [`development.md`](development.md).

The icons are stored as SVG in `assets/icon-src/`. The PNGs of the same name in `assets/images/` are generated from them
with `rsvg-convert -w 1024 -h 1024`, except for the notification icon with 560 px. `icon.svg` is also the source of
`public/icon-192.png` and `public/icon-512.png`. The logo and the graphics for Google Play are in the
[brand kit](../brand/README.md).

Security rules, indexes, Cloud Functions and the web app are deployed by GitHub Actions only, on every push to
`main`. Stages, sign-in and the one-time
setup are described in [`deployment.md`](deployment.md).

EAS is not set up; `eas.json` only contains a profile for development builds. EAS Update
(hotfixes without the Play Store) is enabled in `app.config.ts` as soon as `EAS_PROJECT_ID` is set.

## Store listing (Google Play)

The texts, icon, feature graphic and screenshots are in `fastlane/metadata/android/`. The
[brand kit](../brand/README.md#google-play) says how the pictures are made. A release leaves the listing as it is. To
publish a change, get it to `main` and run:

```sh
gh workflow run release-android.yml -f lane=listing
```

- It replaces the listing in English (`en-US`) and German (`de-DE`). Google reviews the change before it is visible.
- It needs exactly one release on the production track, and fails while a release is rolled out in stages.
- If the listing names something new, publish it when the version with it is in production, not before.

## Cloud Functions

The Cloud Functions in `functions/` report additions to the shopping list, tell the maintainers about new feedback,
serve the public pages of shared recipes and invitations, and delete households that everyone has left. CI tests them (`npm run test:functions`) and deploys them together with the rules, see
[`deployment.md`](deployment.md).

They are a codebase of their own (`notifications`), so deploying them leaves the functions of the old app
alone. They need the Blaze plan, the Cloud Tasks API and the Cloud Scheduler API.

Households that were left before the functions could delete them need a one-time cleanup, after deploying. It
signs in with `gcloud auth application-default login`. The first command only lists the households, the second
one deletes them for good:

```sh
npm --prefix functions run delete-empty-households -- --project fling-list
npm --prefix functions run delete-empty-households -- --project fling-list --delete
```
