# Fling

Haushalts-App für Garrit und Lia: gemeinsame Einkaufsliste und Rezepte, später Wochenplan.
Expo (React Native, TypeScript) + Firebase Auth/Firestore über `react-native-firebase`.

Die Spezifikation liegt in [`docs/spezifikation.md`](docs/spezifikation.md).
Umgesetzt sind die **Roadmap-Schritte 1 und 2**:

1. Einkaufsliste mit Google-Login, Haushalt, Personen, Einladungscode, Artikel-Katalog mit freien
   Labels, Listen als Sichten auf den gemeinsamen Bedarf (z. B. eine pro Laden), Parser und
   Offline-Betrieb.
2. Rezepte: von Hand schreiben (ein Formular, durch das die Tastatur führt) oder per URL
   importieren (schema.org-JSON-LD) und prüfen, Portionen skalieren, Kochmodus, Zutaten
   ausgewählter Rezepte auf die Einkaufsliste übernehmen.

Module werden pro Haushalt im Tab „Haushalt“ ein- und ausgeschaltet (`household.activeModules`).
Bestehende Haushalte müssen „Rezepte“ dort einmal aktivieren; neue haben es von Anfang an.

## Struktur

```
schema/                  Zod-Datenmodell (einzige Quelle der Wahrheit)
firestore.rules          Security Rules
src/app/                 Routen (Expo Router) – nur dünne Re-Exports
src/core/                Kern: Firebase, Login, Session, Haushalt, Personen, Einladung
src/catalog/             Katalog (geteilt von allen Modulen): Artikel, Labels, Listen, Artikel-Blatt
src/lib/                 Reine Logik: Parser, Einheiten, Katalog-Abgleich, Listen, Startinhalt
src/modules/shopping/    Modul Einkaufsliste (api.ts = öffentliche Schnittstelle für andere Module)
src/modules/recipes/     Modul Rezepte: Import, Formular, Skalieren, Kochmodus, Übernahme auf die Einkaufsliste
src/legacy/              Begrüßung und Übernahme von Listen und Vorlagen aus der Flutter-App
src/modules/index.ts     Modul-Registry (Tab pro Modul, gesteuert über household.activeModules)
test/unit/               Unit-Tests (vitest)
test/rules/              Security-Rules-Tests gegen den Firestore-Emulator
```

## Entwicklung

Voraussetzungen: Node 22, Java 21 (Firestore-Emulator), Android SDK für lokale Builds
oder ein EAS-Account für Cloud-Builds.

```bash
npm install
npm run typecheck && npm run lint
npm test                # Parser, Einheiten, Listen, Katalog-Abgleich, Rezepte
npm run test:rules      # Security Rules im Emulator
```

### Firebase-Projekte

| Variante | `APP_VARIANT` | Firebase-Projekt | Android-Paket | Konfiguration |
|---|---|---|---|---|
| development (Standard) | `development` | neues `dev`-Projekt | `de.garritfra.fling.dev` | `firebase/dev/google-services.json` |
| production | `production` | `fling-list` | `de.garritfra.fling` | `firebase/prod/google-services.json` |

Einmalig für das **dev-Projekt**:

1. Firebase-Projekt anlegen, Firestore in **`europe-west3`** erstellen (nicht nachträglich änderbar).
2. Authentication → Google als Anbieter aktivieren.
3. Android-App `de.garritfra.fling.dev` registrieren, SHA-1 des Debug-/EAS-Keystores eintragen
   (`npx eas-cli credentials` zeigt den EAS-Fingerprint).
4. `google-services.json` nach `firebase/dev/google-services.json` legen.
5. `.firebaserc` um `"dev": "<projekt-id>"` ergänzen, Rules deployen:
   `npx firebase deploy --only firestore --project dev`.

Die Web-Client-ID für Google Sign-In wird beim Build automatisch aus der jeweiligen
`google-services.json` gelesen (siehe `app.config.ts`).

### App starten

Die App braucht einen Development Build (native Module), Expo Go reicht nicht.

```bash
npx expo run:android          # lokal bauen und installieren
npm start                     # Metro für den Development Build
```

### Mit Emulator

```bash
npx firebase emulators:start --project <dev-projekt-id>
EXPO_PUBLIC_USE_EMULATOR=true npm start
# Physisches Gerät statt Android-Emulator: EXPO_PUBLIC_EMULATOR_HOST=<IP des Rechners>
```

## Release (Google Play)

Gebaut und hochgeladen wird in GitHub Actions mit fastlane (`fastlane/Fastfile`). Signiert wird mit dem
Upload-Key der bisherigen Flutter-App; Schlüssel und Play-Zugang liegen in den Secrets des Repositorys.

1. `version` in `package.json` (`npm version <version> --no-git-tag-version`) und `versionCode` in
   `app.config.ts` erhöhen. Google Play nimmt jeden `versionCode` nur einmal an.
2. `CHANGELOG.md` ergänzen und mit dem Namen der Version committen.
3. `git tag -a v<version> -m "$(git shortlog <letzter Tag>..HEAD)"` und `git push --follow-tags`.
4. In den Beta-Track laden: `gh workflow run release-android.yml --ref v<version> -f lane=beta`
5. Beta testen, dann für alle freigeben:
   `gh workflow run release-android.yml --ref v<version> -f lane=promote_to_production`
6. GitHub-Release mit dem Changelog der Version anlegen.

Google Sign-In funktioniert nur, wenn der SHA-1 des Play-App-Signing-Keys im Firebase-Projekt
`fling-list` eingetragen ist (ist er seit 1.0.0). Danach muss `firebase/prod/google-services.json` neu
heruntergeladen werden.

Das App-Icon liegt als SVG in `assets/icon-src/`; die PNGs in `assets/images/` sind mit
`rsvg-convert -w 1024 -h 1024` daraus erzeugt.

Security Rules und Indizes deployt der CI-Workflow bei jedem Push auf `main` nach `fling-list`.

EAS ist nicht eingerichtet; `eas.json` enthält nur ein Profil für Development Builds. EAS Update
(Hotfixes ohne Play Store) schaltet sich in `app.config.ts` ein, sobald `EAS_PROJECT_ID` gesetzt ist.

## Hinweise

- **Die bisherige Flutter-App (0.11.x) läuft auf demselben Projekt `fling-list` weiter**, als App und im
  Web. Ihre Daten (`users`, `households/{id}/members`, `lists`, `templates`) liest die neue App nur für die
  Übernahme (`src/legacy/`, Spezifikation 6.6) und löscht sie nie; sie ergänzt am alten Haushalt nur
  `importedInto`. Die Indizes in `firestore.indexes.json` und die deployten Cloud Functions werden nur noch
  für die alte App gebraucht, die mit „Legacy“ markierten Teile von `firestore.rules` für beides.
- Der Firestore-Emulator-Test nutzt `firebase@13.1.0` als devDependency. Die Version muss zu der von
  `@react-native-firebase/app` mitgebrachten passen, sonst lädt `@firebase/rules-unit-testing` zwei
  Kopien des compat-SDKs.
- iOS ist nicht eingerichtet (fehlende `GoogleService-Info.plist`, „Sign in with Apple“ für den App Store).
