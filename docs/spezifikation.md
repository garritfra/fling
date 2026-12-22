# Haushalts-App – Spezifikation

Stand: 22. Dezember 2026

## 1. Ziel und Rahmen

Eine Haushaltsverwaltungs-App für zwei Personen (Garrit und Lia), crossplattform, mit gemeinsamer Einkaufsliste, Rezepten und Wochenplan. Später um weitere Module erweiterbar.

- Gebaut für den eigenen Haushalt. SaaS ist eine mögliche Ausbaustufe, aber kein Ziel.
- Der **Haushalt** ist von Anfang an die zentrale Einheit: Jedes Datum gehört genau einem Haushalt.
- Eingekauft wird in mehreren Läden: Es gibt einen gemeinsamen Einkaufsbedarf; Listen wie „Supermarkt“, „dm“ oder „Hornbach“ sind Sichten darauf.
- Leitprinzip: **so einfach wie möglich**. Kein zusätzlicher Dienst im Kern.

### Offline-Definition

Im Supermarkt ohne Empfang muss Folgendes funktionieren: Liste lesen, Einträge abhaken, Einträge hinzufügen. Alles synchronisiert sich, sobald wieder Netz da ist. Konflikte werden pro Feld nach „letzter Schreibzugriff gewinnt“ aufgelöst.

## 2. Nicht-Ziele

Bewusst nicht Teil des Projekts (bis auf Weiteres):

- SaaS-Funktionen: Billing, Signup-Flows jenseits Google-Login, Admin-Oberflächen
- CRDTs oder eigene Sync-Engine
- Vorratsverwaltung mit Beständen und Mengen
- Kaufvorhersagen, Preisvergleiche
- Nährwerte, Schwierigkeitsgrade, Timer pro Schritt
- Feste Mahlzeiten-Slots (Frühstück/Mittag/Abend)
- Globale Lebensmitteldatenbank
- Automatisches Zuordnen von Labels oder Vorrat-Status (Vorschläge für Labels sind eine mögliche Ausbaustufe)
- Listen mit eigenen Einträgen, die kein Einkauf sind, z. B. Packlisten (siehe Abschnitt 9)
- Von der AI frei erfundene Rezepte
- Plugin-System mit dynamisch nachladbaren Modulen
- Cloud Functions und Cloud Storage im MVP

## 3. Architekturentscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Client | Expo (React Native) mit TypeScript, Development Build | Eine Sprache für App und Schema, Android/iOS/Web möglich |
| Backend | Firebase: Auth + Firestore | Offline-Cache, Schreib-Queue und Realtime eingebaut, kein zusätzlicher Dienst |
| Firebase-SDK | `react-native-firebase` | Das Web-SDK hat in React Native keine echte Offline-Persistenz |
| Login | Nur Google Sign-In | Beide nutzen Android, kein Passwort nötig |
| Firestore-Region | `europe-west3` (Frankfurt) | **Nicht nachträglich änderbar** |
| Tarif | Spark (kostenlos) | Kein Bedarf an Functions oder Storage im MVP |
| Umgebungen | Zwei Projekte: `dev` und `prod`, lokal Firebase Emulator | Keine Tests an der produktiv genutzten Liste |
| Rezeptformat | schema.org/Recipe plus dokumentierte Erweiterung | Etablierter Standard, Rezeptseiten liefern ihn bereits |
| Schema-Definition | Einmal in Zod, daraus JSON Schema generiert | Eine Quelle der Wahrheit für App, n8n und LLM-Ausgabe |
| AI/Automatisierung | n8n als optionaler Zulieferer | App funktioniert vollständig ohne n8n |
| Verteilung | Google Play, Beta-Track, dann Produktion; Build mit GitHub Actions und fastlane | Normale Installation und automatische Updates; derselbe Weg und dieselben Schlüssel wie bei der Flutter-App. EAS Update für schnelle Hotfixes ist vorbereitet, aber nicht eingerichtet |

## 4. Grundregeln

Diese Regeln gelten für den Kern und jedes Modul:

1. **Alles liegt unter `households/{householdId}/`.** Keine haushaltsübergreifenden Daten außer Einladungen.
2. **Einträge werden angehängt, Summen und Zustände berechnet.** Mengen auf der Einkaufsliste, Salden, Fortschritt werden nie als gemeinsam bearbeitetes Feld gespeichert. Neue Dokumente kollidieren offline nie.
3. **Module verweisen auf Personen (`personId`), nie direkt auf Accounts (`uid`).**
4. **Module ändern keine Daten anderer Module.** Einzige Ausnahme: Die Einkaufsliste stellt eine definierte Funktion zum Hinzufügen bereit, die Rezepte und Wochenplan nutzen (siehe 6.2).
   Die einmalige Übernahme aus der alten App (siehe 6.6) ist kein Modul und legt Artikel, Einträge und Rezepte direkt an.
5. **Alles, was von außen kommt (URL-Import, n8n), ist zuerst ein Entwurf** und wird vor dem Speichern geprüft. Von Hand Angelegtes und die eigenen Vorlagen aus der alten App werden direkt gespeichert.

## 5. Datenmodell (Firestore)

### Übersicht

```
households/{householdId}
  people/{personId}
  ingredients/{ingredientId}
  labels/{labelId}
  lists/{listId}
  shoppingItems/{itemId}
  recipes/{recipeId}
  recipeDrafts/{draftId}
  mealPlanEntries/{entryId}
  private/integration
invites/{code}
```

### Typen

```ts
type Unit =
  | 'g' | 'kg' | 'ml' | 'l'
  | 'stk' | 'bund' | 'dose' | 'packung'
  | 'el' | 'tl' | 'prise';

// Umrechnung nur innerhalb einer Dimension:
// Masse: g <-> kg, Volumen: ml <-> l. Alle anderen Einheiten werden nie umgerechnet.
// Gespeichert wird in Basiseinheit (g, ml), angezeigt sinnvoll gerundet (1500 g -> 1,5 kg).

interface Household {
  name: string;
  memberUids: string[];        // Zugriff, Grundlage der Security Rules
  activeModules: string[];     // z. B. ['shopping', 'recipes', 'mealplan']
  labelsSeeded?: boolean;      // Startzustand der Labels und Listen ist hergestellt (siehe 6.2)
  deletedAt?: Timestamp;       // Soft Delete, wenn das letzte Mitglied verlässt
  createdAt: Timestamp;
}

interface Person {
  displayName: string;
  uid?: string;                // verknüpfter Account; fehlt bei Gästen ohne App
}

interface Label {
  name: string;
  createdAt: Timestamp;
}

interface List {
  name: string;
  labelIds: string[];          // Labels dieser Liste in Laufreihenfolge
  createdAt: Timestamp;
}
// lists/all ist eingebaut: enthält immer alle Labels, labelIds bestimmt nur die Reihenfolge.

interface Ingredient {         // in der Oberfläche: "Artikel"
  name: string;
  nameNormalized: string;      // klein, getrimmt, für Abgleich
  aliases: string[];           // normalisiert
  labelIds: string[];          // beliebig viele, leer = "Ohne Label"
  defaultUnit?: Unit;
  pantryStaple: boolean;       // Vorrat: im Prüfschritt vor der Einkaufsliste abgewählt
}

type ShoppingSource =
  | { type: 'manual' }
  | { type: 'recipe'; recipeId: string }
  | { type: 'mealPlan'; mealPlanEntryId: string; recipeId: string };

interface ShoppingItem {
  ingredientId: string;
  amount?: number;             // in Basiseinheit; optional ("Brot" ohne Menge ist gültig)
  unit?: Unit;
  source: ShoppingSource;
  checkedAt?: Timestamp | null;
  checkedBy?: string;          // personId
  createdAt: Timestamp;
  createdBy: string;           // personId
}

type MealPlanStatus = 'suggested' | 'planned' | 'transferred' | 'cooked';

interface MealPlanEntry {
  recipeId?: string;           // gesetzt bei Rezept
  recipeDraftId?: string;      // gesetzt, wenn n8n ein neues Rezept vorschlägt
  title?: string;              // Freitext ohne Rezept ("Pizza bestellen")
  servings?: number;
  date?: string;               // 'YYYY-MM-DD', optional
  status: MealPlanStatus;
  suggestedBy?: 'n8n';
  createdAt: Timestamp;
}

interface Invite {
  householdId: string;
  createdBy: string;           // uid
  expiresAt: Timestamp;        // wenige Stunden
  usedAt?: Timestamp;
}
```

Rezepte und Rezept-Entwürfe: siehe Abschnitt 7.

Benennung: In der Oberfläche heißen die Einträge des Katalogs „Artikel“ und die Zeilen eines Rezepts „Zutaten“. In Code und Firestore bleibt es bewusst bei `ingredients`, `Ingredient` und `ingredientId`.

Welcher Haushalt aktiv und welche Liste gerade gewählt ist, steht nicht in Firestore; das merkt sich jedes Gerät lokal.

### Security Rules (Grundidee)

```
function isMember(hid) {
  return request.auth != null
    && request.auth.uid in get(/databases/$(database)/documents/households/$(hid)).data.memberUids;
}

match /households/{hid}/{document=**} {
  allow read, write: if isMember(hid);
}
```

Beitritt per Einladung: Ein Nicht-Mitglied darf nur seine eigene `uid` zu `memberUids` hinzufügen und muss dabei den Einladungscode mitschreiben. Die Rule prüft per `get()` auf `invites/{code}`, dass `householdId` passt und `expiresAt` in der Zukunft liegt.

## 6. Features

### 6.1 Haushalt, Personen, Einladung

- Beim ersten Login wird automatisch ein Haushalt angelegt, mit einer Person für den Nutzer.
- Einladen: Mitglied erzeugt einen kurzen Code oder QR-Code. Die andere Person meldet sich an und gibt den Code ein.
- Ein beim ersten Login automatisch angelegter, noch leerer Haushalt wird beim Beitritt verworfen.
- Ein Nutzer kann mehrere Haushalte haben, z. B. einen eigenen für einen Urlaub mit Freunden. Im Haushalt-Tab legt er weitere an, wechselt und verlässt sie. Ein Beitritt fügt einen Haushalt hinzu, die bisherigen bleiben.
- Der aktive Haushalt gilt pro Gerät. Bei mehreren Haushalten steht sein Name über der Einkaufsliste. Ohne Netz lässt sich nur zu einem Haushalt wechseln, der auf dem Gerät schon einmal geladen war.
- Verlässt das letzte Mitglied einen Haushalt, wird er als gelöscht markiert (`deletedAt`). Den einzigen Haushalt kann man nicht verlassen.
- Personen ohne Account (z. B. Freunde im Urlaub) können angelegt werden. Tritt eine solche Person später bei, wird `uid` an ihrer bestehenden Person gesetzt; alle bisherigen Einträge gehören damit automatisch ihr.
- Module (z. B. Rezepte) werden pro Haushalt im Haushalt-Tab ein- und ausgeschaltet (`activeModules`).
- **Feedback:** Ein Knopf im Haushalt-Tab öffnet im Browser ein neues GitHub-Issue im Repository der App, vorausgefüllt mit App-Version, Update-Stand und Gerät und mit dem Label `feedback` versehen. Abgeschickt wird dort mit dem eigenen GitHub-Konto; Screenshots hängt man von Hand an. Weil das Repository öffentlich ist, enthält der vorausgefüllte Text nichts aus dem Haushalt. Später denkbar: Feedback ohne GitHub-Konto und mit automatischem Screenshot (z. B. über Sentry).

### 6.2 Einkaufsliste (MVP)

- Es gibt **einen gemeinsamen Einkaufsbedarf** pro Haushalt (`shoppingItems`). Listen sind Sichten darauf (siehe „Listen“); beim Hinzufügen wird nie eine Liste gewählt.
- Eingabe als Freitext, z. B. „2 l Milch“. Ein **gemeinsamer Parser** zerlegt in Menge, Einheit und Name. Derselbe Parser wird für die Zutatenzeilen von Rezepten verwendet.
- Der Name wird über `nameNormalized` und `aliases` im Artikel-Katalog gesucht (siehe 6.5). Gibt es keinen Treffer, wird ohne Rückfrage ein neuer Artikel ohne Label angelegt.
- Tippen auf einen Eintrag öffnet sein Artikel-Blatt (siehe 6.5). Dort stehen auch die Quellen des Eintrags.
- **Gespeichert wird ein Eintrag pro Herkunft. Zusammengefasst wird nur in der Anzeige:**
  - Gruppierung nach `ingredientId`, innerhalb davon Summe pro Dimension.
  - Nicht umrechenbare Einheiten erscheinen nebeneinander: „Petersilie – 200 g + 1 Bund“.
  - Die Quellen einer Gruppe (Menge, Herkunft, Person) zeigt das Artikel-Blatt. Dort lässt sich die Menge jedes Eintrags ändern und der Eintrag löschen; die Herkunft „Rezept“ führt zum Rezept.
- Abhaken einer Gruppe setzt `checkedAt` auf allen offenen Einträgen der Gruppe. Abgehakt wird im gemeinsamen Bedarf und damit in allen Listen.
- Abgehakte Einträge stehen unter „Erledigt“; eine Liste zeigt dort nur, was zu ihr gehört. Sie verschwinden per „Erledigte leeren“. Geleert wird, was die aktuelle Liste zeigt.
- Braucht ein Rezept einen bereits abgehakten Artikel, entsteht ein neuer, offener Eintrag.
- Für andere Module stellt die Einkaufsliste Funktionen bereit, z. B. `addShoppingItems(items, source)` und `removeShoppingItemsBySource(mealPlanEntryId)`. Andere Module schreiben nie direkt in `shoppingItems`.

#### Listen

- Eine Liste ist eine benannte, geordnete Auswahl von Labels (`lists/{listId}`), z. B. „Supermarkt“, „dm“, „Hornbach“. Listen gehören dem Haushalt.
- Eine Liste zeigt die offenen Einträge, deren Artikel mindestens eines ihrer Labels trägt, in Abschnitten je Label in der Reihenfolge der Liste.
- Ein Artikel erscheint in einer Liste genau einmal: unter dem ersten Label der Liste, das er trägt.
- Ein Artikel mit mehreren Labels erscheint in jeder Liste, die eines davon führt: „Waschmittel“ mit den Labels „Drogerie“ und „Haushalt“ steht in jeder Liste mit „Drogerie“ oder „Haushalt“.
- Artikel ohne Label erscheinen in jeder Liste am Ende im Abschnitt „Ohne Label“. Dort beginnt „Einsortieren“ (siehe 6.5).
- Einträge, deren Artikel Labels trägt, aber keines der gewählten Liste, zeigt die Liste nicht. Eine Hinweiszeile am Ende nennt ihre Anzahl („3 weitere Einträge in anderen Listen“); ein Tipp darauf wechselt zu „Alle“.
- „Alle“ ist eine eingebaute, nicht löschbare Liste (`lists/all`), die immer jedes Label enthält. Ihre Reihenfolge ist wie bei jeder Liste einstellbar; Labels, die in ihrer gespeicherten Reihenfolge fehlen, hängen hinten an.
- Gewechselt wird über eine Chip-Leiste über der Einkaufsliste. Langes Drücken auf einen Chip öffnet die Liste zum Bearbeiten. Von dort aus werden Listen auch angelegt, bearbeitet und gelöscht: Name, Auswahl der Labels und deren Reihenfolge per Ziehen (Drag-and-drop). Ein neues Label lässt sich dort direkt anlegen; es wird sofort in die Liste aufgenommen. Wird eine Liste gelöscht, bleiben die Einträge im gemeinsamen Bedarf.
- Fügt jemand einen Artikel hinzu, den die gewählte Liste nicht zeigt, weist die App kurz darauf hin.
- Welche Liste gerade gewählt ist, merkt sich jedes Gerät lokal.

#### Startzustand

- Ein Haushalt startet mit den Labels „Obst & Gemüse“, „Brot & Backwaren“, „Kühlregal“, „Fleisch & Fisch“, „Tiefkühl“, „Nudeln, Reis & Konserven“, „Gewürze & Backen“, „Süßes & Snacks“, „Getränke“, „Drogerie“, „Haushalt“ und einer Liste „Supermarkt“ mit diesen Labels in dieser Reihenfolge. Alles davon ist frei änderbar.
- Die Start-Labels haben feste IDs, damit zwei Geräte nichts doppelt anlegen. `labelsSeeded` am Haushalt markiert, dass der Startzustand hergestellt ist.
- Haushalte, deren Artikel noch ein einzelnes Feld `category` tragen, werden beim ersten Start einmalig umgestellt: Die Kategorie jedes Artikels wird sein erstes Label. Die Kategorie „Vorrat“ wird dabei zum Label „Nudeln, Reis & Konserven“, die Kategorie „Sonstiges“ zu „kein Label“.

### 6.3 Rezepte

- Rezepte entstehen **von Hand oder per URL-Import**. Der Hauptweg ist Tippen am Handy; der Import ist der Nebenweg. Gespeicherte Rezepte sind bearbeitbar.
- **Anlegen:** Das Plus im Rezepte-Tab öffnet sofort das leere Formular, der Cursor steht im Namen. Solange nichts getippt ist, bietet das Formular oben „Aus Link importieren“ an.
- **Import per URL, komplett in der App:** HTML laden, schema.org-JSON-LD auslesen, Zutatenzeilen mit dem gemeinsamen Parser zerlegen, auf den Katalog abbilden. Ergebnis ist ein Entwurf, der im selben Formular geprüft wird.
- **Ein gemeinsames Formular** dient zum Anlegen, zum Prüfen eines Entwurfs und zum Bearbeiten. Nur was von außen kommt, ist zuerst ein Entwurf; von Hand angelegte Rezepte werden direkt gespeichert. Beim Annehmen eines Entwurfs bekommt das Rezept die ID des Entwurfs.
  - Eine Seite, keine erzwungenen Schritte. Die Tastatur führt hindurch: Enter im Namen springt zu den Zutaten, Enter in einer Zutat legt die nächste an, Enter in einer leeren Zutat springt in die Zubereitung.
  - Felder: Name, Portionen, Gesamtzeit in Minuten, Zutaten, Zubereitung, Quelle (Link oder freier Text wie „Kochbuch, S. 84“), Notiz.
  - Gespeichert wird über einen Knopf. Wer das Formular mit ungespeicherten Änderungen verlässt, wird gefragt: speichern, verwerfen oder weiter schreiben.
  - „Rezept löschen“ bzw. „Entwurf verwerfen“ steht am Ende des Formulars. In der Rezeptansicht führt ein Stift in der Kopfzeile zum Bearbeiten.
- **Zutatenzeilen** sind Freitext wie auf der Einkaufsliste („200 g Mehl“). Menge und Artikel werden mit dem gemeinsamen Parser daraus abgeleitet.
  - Jede Zeile ist ein Textfeld und wird direkt geändert. Enter fügt die neue Zeile unter der aktuellen ein, eine geleerte Zeile verschwindet, ein Griff sortiert um.
  - Unter jeder Zeile steht klein, was erkannt wurde („200 g · Mehl“). Ein Tipp darauf öffnet die Zuordnung zu einem anderen Artikel.
  - Nichts muss von Hand zugeordnet werden: Gibt es keinen passenden Artikel, wird beim Speichern ein neuer Artikel ohne Label angelegt. Solche Zeilen sind als „neu“ markiert.
  - Gibt es zu einer „neuen“ Zeile einen ähnlichen Artikel, steht er als Vorschlag daneben („oder Weizenmehl?“). Zugeordnet wird nur, wenn der Nutzer ihn antippt; beim Tippen selbst erscheint nichts.
  - Ordnet der Nutzer eine Zeile von Hand einem vorhandenen Artikel zu, wird der aus der Zeile abgeleitete Name als Alias an diesem Artikel gespeichert. Spätere Rezepte treffen dann automatisch. Aliase sind im Artikel-Blatt sichtbar und löschbar (siehe 6.5).
  - Eine Zuordnung von Hand bleibt, solange sich in der Zeile nur die Menge ändert. Ändert sich der Name, wird neu aus dem Text abgeleitet.
- Zubereitung im Formular: ein Textfeld, jeder Absatz ist ein Schritt. Darunter steht, wie viele Schritte der Kochmodus daraus macht.
- Der Rezepte-Tab hat eine Suche über Rezeptnamen und Zutaten. Eigene Labels für Rezepte kommen erst mit dem Wochenplan.
- Portionen skalieren: Jedes Rezept hat Basis-Portionen; skaliert wird in der Anzeige und bei der Übernahme auf die Einkaufsliste.
- **Übernahme auf die Einkaufsliste**, direkt aus den Rezepten und ohne Wochenplan:
  1. Ein oder mehrere Rezepte wählen.
  2. Prüfschritt: Portionen pro Rezept, Häkchen pro Artikel. Vorbelegt ist alles außer Artikeln mit Vorrat; diese sind abgewählt, aber sichtbar.
  3. Steht ein Artikel schon offen auf der Einkaufsliste, zeigt die Zeile das an („schon auf der Liste: 500 g“).
  4. Mengen: Gleiche Artikel eines Rezepts werden addiert, Stückzahlen aufgerundet. Küchenmaße (EL, TL, Prise) und Kleinstmengen („2 Zehen Knoblauch“) kommen ohne Menge auf die Liste.
  5. Pro Artikel und Rezept entsteht ein `ShoppingItem` mit `source: { type: 'recipe', recipeId }`, angelegt über die Funktion der Einkaufsliste (siehe 6.2).
- **Kochmodus:** ein Schritt pro Bildschirm, große Schrift, Display bleibt an, Wischen zum nächsten Schritt. Oben die Zutaten des Schritts. Fehlt die Verknüpfung im Rezept, wird sie per Namensabgleich im Schritttext ermittelt.
- Bild: Link aus den schema.org-Daten. Eigene Fotos erst später (erfordert Bildauswahl, Storage und einen neuen nativen Build).
- Später denkbar: Links aus dem Browser über „Teilen“ an die App geben; einen kopierten Rezepttext als Ganzes einfügen.

### 6.4 Wochenplan

- Liste geplanter Gerichte, Datum optional. Freitext-Einträge ohne Rezept sind erlaubt und erzeugen keine Einkaufsliste-Einträge.
- Status-Übergänge:
  - `suggested` → `planned` (annehmen) oder löschen
  - `planned` → `transferred` (auf Einkaufsliste übernommen)
  - `transferred` → `cooked`
- **Übernahme auf die Einkaufsliste:**
  1. Alle Einträge mit Status `planned` und Rezept sammeln.
  2. Zutatenmengen mit `servings / recipe.servings` skalieren.
  3. Prüfschritt wie in 6.3: Häkchen pro Artikel, Artikel mit Vorrat sind abgewählt, aber sichtbar. Mengenregeln und der Hinweis auf offene Einträge gelten wie dort.
  4. Pro Artikel und Plan-Eintrag ein `ShoppingItem` mit `source.type = 'mealPlan'` anlegen.
  5. Plan-Einträge auf `transferred` setzen.
- Wird ein Plan-Eintrag entfernt, werden seine Einkaufsliste-Einträge gelöscht. Einträge anderer Herkunft bleiben unberührt.
- Geschrieben und gelöscht wird über die Funktionen der Einkaufsliste (siehe 6.2).

### 6.5 Artikel und Labels

- Es gibt **einen Katalog für alles Kaufbare** (Lebensmittel, Drogerie, Baumarkt …). Die Einträge heißen „Artikel“. Die Zutaten eines Rezepts sind mit Artikeln verknüpft.
- Ein Artikel trägt beliebig viele Labels. Labels gehören dem Haushalt und sind frei anlegbar, umbenennbar und löschbar.
  - Umbenennen wirkt überall.
  - Löschen entfernt das Label nach Rückfrage von allen Artikeln und aus allen Listen.
  - Labels haben kein verstecktes Verhalten.
- **Vorrat** ist ein eigener Schalter am Artikel (`pantryStaple`), kein Label. Bedeutung: Im Prüfschritt vor der Einkaufsliste ist der Artikel abgewählt, aber sichtbar (siehe 6.3).
- Die App rät weder Labels noch Vorrat. Neue Artikel starten ohne Label; beim Anlegen gibt es keinen Pflichtdialog.
- **Alles ist bearbeitbar und löschbar** oder führt zu der Seite, auf der das geht. Das gilt für Artikel, Labels, Listen, Einträge der Einkaufsliste und Rezepte.
- **Felder ohne Speichern-Knopf** (Namen von Artikeln, Labels, Listen, Personen und des Haushalts, Menge eines Eintrags) übernehmen den Text, sobald das Feld den Cursor abgibt, die Tastatur zugeht oder der Bildschirm verlassen wird.
- **Artikel-Blatt:** alles zu einem Artikel an einer Stelle. Änderungen gelten sofort, ohne Speichern. Dasselbe Blatt wird aus Einkaufsliste, Artikel-Tab und Rezept geöffnet.
  - Name, Labels als Chips (mehrere wählbar, neues Label direkt dort anlegbar, Verweis zur Label-Verwaltung), Vorrat-Schalter.
  - Aliase: anzeigen, entfernen, von Hand hinzufügen.
  - Rezepte, die den Artikel verwenden, als Verweise.
  - Zusammenführen mit einem anderen Artikel.
  - Löschen: Seine Einträge auf der Einkaufsliste werden mit entfernt. Rezepte behalten ihre Zutatenzeilen; für eine Zeile, deren Artikel fehlt, zählt der Name aus der Zeile. Gibt es (wieder) einen Artikel dieses Namens, gilt der, sonst entsteht er neu, sobald das Rezept auf die Einkaufsliste kommt.
- **Einsortieren:** ein Durchlauf, der nacheinander alle Artikel ohne Label im Artikel-Blatt zeigt.
- Doppelte Artikel können zusammengeführt werden; einer wird zum Alias des anderen.
- **Artikel-Tab:** Katalog mit Suche, Filter nach Label (inklusive „Ohne Label“) und Artikel anlegen; dazu die Label-Verwaltung. Dort führt die Artikelzahl eines Labels zum darauf gefilterten Katalog.

### 6.6 Begrüßung und Übernahme aus der alten App

- Beim ersten Start stellt ein Pop-up die neue App vor: gemeinsame Einkaufsliste, Rezepte, gemeinsamer Haushalt. Es führt auch zur Eingabe eines Einladungscodes. Es erscheint einmal je Gerät und Account; ohne Netz wartet es auf den nächsten Start.
- Hat der Account Daten aus der Flutter-App (0.11.x), bietet das Pop-up an, sie in den aktuellen Haushalt zu übernehmen. Wer mehrere alte Haushalte hat, wählt aus. Wer ablehnt, findet die Übernahme weiter im Haushalt-Tab.

| Alt | Neu |
|---|---|
| Liste | Label und Liste mit diesem Namen |
| Offener Eintrag | Artikel mit diesem Label, dazu ein Eintrag auf der Einkaufsliste |
| Erledigter Eintrag | nur der Artikel |
| Tag | weiteres Label |
| Vorlage | Rezept ohne Zubereitung, mit den Basis-Portionen eines leeren Formulars |

- Vorhandene Labels, Listen und Artikel werden am Namen erkannt und weiterverwendet.
- Tags, die wie eine Vorlage heißen, werden nicht zu Labels: Die alte App hat sie beim Anwenden der Vorlage selbst vergeben.
- **Die alten Daten werden nicht gelöscht.** Der alte Haushalt merkt sich in `importedInto`, in welche neuen Haushalte er übernommen wurde, und wird dort nicht mehr angeboten. Gelöscht wird alles auf einmal, wenn die alte App abgeschaltet ist.
- Übernommen wird in den aktiven Haushalt. Bei mehreren Haushalten nennt das Pop-up ihn beim Namen.
- Wurde der alte Haushalt schon in einen anderen neuen übernommen, ist er nicht vorausgewählt. Ist der Nutzer dort Mitglied, nennt die App den Namen dieses Haushalts; sonst rät sie, sich dorthin einladen zu lassen.
- Eine abgebrochene Übernahme lässt sich wiederholen, ohne dass etwas doppelt entsteht.
- Gefunden werden die Daten nur, wenn der Google-Login zum selben Firebase-Account führt. Für Gmail-Adressen verknüpft Firebase das von selbst.

## 7. Rezeptformat

### Vertrag

**Jede Quelle liefert ein schema.org/Recipe als JSON-LD.** URL-Import, n8n-Foto-Parsing und alle späteren Quellen nutzen dasselbe Format. Eine neue Quelle anzubinden heißt immer: schema.org/Recipe erzeugen und als Entwurf ablegen. Von Hand angelegte Rezepte werden im selben Format gespeichert, aber ohne Entwurf.

### Gespeicherte Felder

Aus schema.org (Auszug):

- `name`
- `description` (im Formular die „Notiz“; beim Import der Beschreibungstext der Seite)
- `image` (URL)
- `recipeYield`
- `totalTime` (Gesamtzeit als ISO-8601-Dauer, z. B. `PT1H15M`; der Import nimmt ersatzweise `prepTime` plus `cookTime`)
- `recipeIngredient: string[]` (Zutatenzeilen, wie sie im Rezept stehen; identisch mit `ext.ingredients[].raw`)
- `recipeInstructions: HowToStep[]`
- `isBasedOn` (Quelle: die Adresse der Rezeptseite oder freier Text)

Erweiterung unter einem eigenen Schlüssel, z. B. `ext`:

```ts
interface RecipeExtension {
  servings: number;                    // Basis-Portionen, normalisiert aus recipeYield
  ingredients: Array<{
    raw: string;                       // Zeile, wie sie im Rezept steht; identisch mit recipeIngredient
    ingredientId: string | null;       // null nur im Entwurf: kein passender Artikel gefunden
    suggestedName?: string;            // aus der Zeile abgeleiteter Name für den neuen Artikel
    amount?: number;                   // pro Basis-Portionen, in Basiseinheit
    unit?: Unit;
    stepIndices?: number[];            // optional: in welchen Schritten gebraucht
  }>;
}
```

Bearbeitet der Nutzer eine Zutatenzeile, ändern sich `recipeIngredient` und `raw` gemeinsam.

### Entwürfe

```ts
interface RecipeDraft {
  recipe: SchemaOrgRecipe & { ext: RecipeExtension };
  source:
    | { type: 'url'; url: string }
    | { type: 'n8n'; input: 'image' | 'text' | 'url' | 'search' };
  status: 'pending' | 'accepted' | 'discarded';
  createdAt: Timestamp;
}
```

Beim Annehmen werden alle `ingredientId: null` automatisch aufgelöst: Passt ein vorhandener Artikel über Name oder Alias, wird er verknüpft; sonst wird ein neuer Artikel ohne Label angelegt. Der Nutzer kann die Zuordnung im Formular korrigieren (siehe 6.3). Dann wird ein `Recipe` unter der ID des Entwurfs gespeichert.

### Schema als Code

- Definition einmal in Zod (z. B. Paket `schema/` im Repo).
- Daraus generiertes JSON Schema für n8n und als Structured-Output-Schema für LLMs.
- Die Dokumentation des Formats ist dieses Schema plus dieser Abschnitt.

## 8. n8n-Integration (nach dem MVP)

### Muster

1. Die App (oder eine andere Quelle) ruft einen n8n-Webhook auf und wartet nicht auf das Ergebnis.
2. n8n verarbeitet und schreibt per Service-Account direkt in Firestore.
3. Die App zeigt das Ergebnis per Realtime-Listener an.

### Absicherung

- Der Service-Account umgeht die Security Rules. Deshalb hat jeder Haushalt ein geheimes Token in `households/{id}/private/integration`.
- Die App schickt `householdId` und Token mit; n8n liest das Dokument und vergleicht, bevor es schreibt.
- n8n schreibt ausschließlich in den Haushalt des geprüften Tokens.

### Geplante Workflows

**Rezept parsen**
- Eingabe: Foto, Text oder URL
- Ausgabe: `recipeDrafts` mit vollständigem schema.org/Recipe inklusive `ext` (gern mit `stepIndices`)

**Wochenplan vorschlagen**
- Eingabe: Anzahl Gerichte und freie Vorgabe, z. B. `{ count: 4, constraints: "ballaststoffreich" }`
- Ausgabe: `mealPlanEntries` mit Status `suggested`
- Quellen, in dieser Rangfolge:
  1. Eigene Rezeptsammlung. Abwechslung über die zuletzt als `cooked` markierten Einträge.
  2. Nur wenn die Sammlung nicht reicht: Web-Suche nach echten Rezeptseiten, Import per schema.org, Ablage als `recipeDraft`. Der Plan-Eintrag verweist dann über `recipeDraftId` darauf.

## 9. Modul-Konvention

Ein Modul besteht aus:

- einem Ordner im Code (Screens, Logik)
- einer oder mehreren Collections unter `households/{id}/`
- optional eigenen n8n-Workflows nach dem Muster aus Abschnitt 8
- einem Eintrag in `household.activeModules`

Der Kern umfasst nur Login, Haushalt, Personen, den Artikel-Katalog mit Labels und die Navigation. Der Katalog wird von allen Modulen genutzt, die mit Kaufbarem arbeiten.

### Navigation

Vier Tabs:

| Tab | Inhalt |
|---|---|
| Einkauf | Einkaufsliste mit Chip-Leiste der Listen; Listen werden von dort aus bearbeitet (siehe 6.2) |
| Rezepte | Rezeptsammlung mit Suche, Formular, Kochmodus und Übernahme auf die Einkaufsliste (siehe 6.3) |
| Artikel | Katalog und Label-Verwaltung (siehe 6.5) |
| Haushalt | Haushalte anlegen, wechseln und verlassen, Personen, Einladung, Module ein- und ausschalten (siehe 6.1) |

### Absehbare Module (nicht im MVP)

| Modul | Skizze | Interaktion |
|---|---|---|
| Notizen | Eigene Collection | Optionaler Verweis auf Rezept o. Ä. |
| Finanzen/Schulden | Jede Ausgabe ein Eintrag (wer zahlte, Aufteilung auf `personId`s); Salden nur berechnet | „Ausgabe erfassen?“ nach abgeschlossenem Einkauf; relevant für Urlaubs-Haushalte mit Freunden |
| Pflanzen gießen | Wiederkehrende Aufgaben, lokale Benachrichtigungen auf dem Gerät | Baustein „wiederkehrende Aufgabe“ wird erst herausgelöst, wenn ein zweites Modul (z. B. Putzplan) ihn braucht |
| Packlisten | Zweite Art von Liste für alles, was kein Einkauf ist: eigene Einträge, eigenes Abhaken | Unabhängig vom gemeinsamen Einkaufsbedarf |

## 10. Technische Hinweise

- **Firestore-Schreibvorgänge im UI nicht `await`en.** Das Promise löst erst nach Server-Bestätigung auf und hängt offline. Lokaler Cache und Listener zeigen die Änderung sofort.
- Offline-Persistenz ist in `react-native-firebase` standardmäßig aktiv. Der Cache ist erst nach dem ersten Online-Laden gefüllt.
- Transaktionen funktionieren offline nicht und sollten in Offline-Pfaden (Einkaufsliste) nicht verwendet werden.
- Google Sign-In über `@react-native-google-signin/google-signin` mit Firebase Auth.
- Soll die App für iOS in den App Store, ist zusätzlich „Sign in with Apple“ nötig.
- Beim Wechsel auf den Blaze-Tarif sofort ein Budget-Limit mit Alarm setzen.

## 11. Roadmap

Jeder Schritt ist erst fertig, wenn sein Erfolgskriterium im Alltag erfüllt ist.

1. **Einkaufsliste mit Login und Einladungscode**
   - Umfang: Haushalt, Personen, Artikel-Katalog mit Artikel-Tab, Parser, Labels, Listen, Offline
   - Erfolg: Lia nutzt die App statt der bisherigen Listen-Lösung.
2. **Rezepte**
   - Umfang: URL-Import und Anlegen von Hand über ein gemeinsames Formular, Bearbeiten, Suche, Portionen, Kochmodus, Übernahme auf die Einkaufsliste mit Prüfschritt
   - Erfolg: Ihr kocht mindestens ein Rezept aus der App.
3. **Wochenplan**
   - Umfang: Plan-Einträge, Übernahme mit demselben Prüfschritt, Labels für Rezepte
   - Erfolg: Eine komplette Woche läuft über die App.
4. **n8n-Workflows**
   - Umfang: Foto- und Text-Parsing, automatischer Wochenplan
   - Erfolg: Ein Plan aus „4 Gerichte, ballaststoffreich“ wird angenommen und gekocht.
5. **Weitere Module**
   - Umfang: Finanzen, Notizen, Pflanzen, Packlisten
   - Erfolg: jeweils bei Bedarf festlegen

## 12. Offene Punkte

Keiner davon blockiert Schritt 1.

- Welches LLM n8n für Parsing und Planvorschläge nutzt.
- Ob mehrtägiges Offline-Arbeiten (z. B. Urlaub ohne Netz) unterstützt werden muss, das über das Supermarkt-Szenario hinausgeht.
- Ob neben Abendessen auch Mittagessen oder Meal Prep geplant werden.
