# Android-Test (Firefox fuer Android im Emulator)

Aufruf: `npm run test:android` (Emulator laeuft, `adb` und `geckodriver` im PATH, `ANDROID_HOME` gesetzt).

- Umgebung: `VEIL_ANDROID_SERIAL` (Standard `emulator-5554`), `VEIL_ANDROID_PACKAGE` (Standard `org.mozilla.firefox`), `VEIL_GECKODRIVER` (Pfad, sonst aus dem PATH).
- Schritt 1 laedt `http://10.0.2.2:47175/hello.html` und liest die Ueberschrift. Schritt 2 installiert die neueste `.output/signed/*.xpi` per `installAddon(pfad, false)` und prueft `dataset.hypnomiaVeil === "hello"`. Fehlt die XPI, wird Schritt 2 mit Meldung uebersprungen.
- Gemessen (Release-Fenix 159.0, Android 15 arm64): Schritt 1 etwa 120 bis 250 ms, Schritt 2 etwa 85 ms. Ein Release-Build genuegt, geckodriver schaltet Marionette selbst ueber die Intent-Argumente frei.
- Falle 1: Selenium Manager traegt sonst ein Desktop-Firefox als `binary` ein, das schliesst sich mit `androidPackage` aus. Darum wird der geckodriver-Pfad ueber `ServiceBuilder` selbst gesetzt.
- Falle 2: `-headless` stuerzt Fenix ab ("headless mode is not currently supported"). Nicht setzen.
- Falle 3: geckodriver loescht bei jedem Start die App-Daten, die Erweiterung ist also pro Lauf neu zu installieren.
- Nicht noetig, aber beobachtet: `am start ... --es args "-marionette"` startet Fenix nur normal, ohne sichtbare Wirkung.
- Fehlt der Test auf echten Geraeten: dort `adb -s <Seriennummer>` freigeben und `VEIL_ANDROID_SERIAL` setzen. Alternative waere Remote-Debugging ueber `adb forward` (nicht noetig, nicht geprueft).

## Phase 8 (Session 14): Durchlauf und Update-Test
- `VEIL_AUSGABE=.output-test node tests/android/durchlauf.mjs --alle` (oder `--schritt apis,einstieg,schleier,ziele,aufdecken,bedienung,pack,sticker,besuch,pause,speicher`,
  elf Schritte; `--alle` faehrt `ziele`, `aufdecken` und `bedienung` zweimal, ohne Pack vor dem Schritt `pack` und mit Pack danach; Waechter des Laufs 20 Minuten): Weg einer Nutzerin im Emulator mit dem Testbau aus `.output-test` (`VEIL_AUSGABE=.output-test WXT_TESTHAKEN=1 npm run zip:test:firefox`),
  temporaer installiert. Ohne `VEIL_AUSGABE` sucht das Skript in `.output-android`. Echtes Pack ueber `VEIL_ECHTES_PACK=<pfad>` (Pfad nie in Dateien); es
  wird nur nach `/sdcard/Download/` im Emulator geschoben und im Android-Dateiwaehler gewaehlt. Der Dateiname im Emulator ist fest
  `mia-pack-0.7.0.miapack`, ganz gleich, welche Pack-Version die Quelle hat (das Skript sucht im Waehler nur nach diesem Namen). Der Schritt `speicher`
  wird uebersprungen (braucht eine signierte XPI). Fotos nach `../03 Recherche/emulator/phase8-*.png`, Zahlen nach
  `scripts/messung/ergebnis-android-*.json` (ignoriert). Ports 47420 bis 47422 per `adb reverse` (Testhaken greifen nur auf 127.0.0.1).
- Die Einstellungsseite hat acht Bereiche (`REITER` in `entrypoints/options/reiter-daten.ts`: uebersicht, stil, zonen, erwachsen, extras, pack, ledger, ueber), sichtbar ist nur
  einer, Standard ist die Uebersicht; der eine Pause-Knopf steht im klebenden Kopf `#leiste`. Der Pack-Knopf (`#datei`) und "Accept and add" liegen im Bereich "Mia Pack":
  der Schritt `pack` waehlt ihn ueber `reiter-pack` und wartet, bis `#datei` sichtbar ist. Die Presetkarten (Schritt `sticker`) liegen im Bereich "Look" (`reiter-stil`).
  Jeder Schritt, der etwas auf der Einstellungsseite antippt, muss zuerst den Bereich waehlen (`waehleReiter`).
- `tippeElement` wartet nach dem Scrollen (weiches Scrollen von Fenix), bis das Rechteck des Elements ruhig steht, und tippt dann auf die frisch gelesene Mitte.
- Hilfen in `tests/android/lib.mjs`. Der Firefox-Willkommensdialog ("Terms of Use") kommt bei jedem geckodriver-Start wieder (App-Daten werden
  geloescht); `raeumeFirefoxDialogeWeg()` bestaetigt ihn im Emulator (Entscheidung 152 der Inhaberin, nur Emulator) und lehnt Einrichtungskarten ab; den Android-Systemdialog
  "Set Firefox as your default browser app?" schliesst es ueber "Cancel" (nie "Set as default").
  `VEIL_ANDROID_DIALOG_STOPP=1` bricht stattdessen ab (gilt nur fuer den Terms-Dialog; Einrichtungskarten und den Standardbrowser-Dialog raeumt das Skript trotzdem weg).
- Falle: nach dem Start steht der Startbildschirm von Fenix vorn; eine geladene Seite laeuft dann unsichtbar (`innerWidth` 0). Das Skript holt sie
  ueber die Tab-Uebersicht nach vorn (`seiteNachVorn`).
- Falle: Popup oeffnet auf Android als ganze Seite ueber "More options", "Extensions", "HYPNOMIA VEIL"; der WebDriver-Inhaltskontext bleibt die Webseite.
- Update-Test: `node tests/android/update-test/erzeuge.mjs 1.0.0` und `1.1.0`, signieren mit `scripts/release/signieren.mjs` (nur mit Ok),
  dann `node tests/android/update-test/lauf.mjs` (https-Testserver auf 47177 mit eigenem Zertifikat, Ausnahme im Testprofil).

## Phase 11 (Handy): Schritte `ziele` und `aufdecken`
- `--schritt ziele`: Fingerziele am echten Handy-Browser. Gemessen wird mit `MESS_SKRIPT` aus `tests/gemeinsam/handy-mess.mjs` (dieselbe Definition von Ziel und
  Trefferflaeche wie Regel H-b, nur mit scrollen ohne Wartezeit: das Skript wird zur Laufzeit per Text-Ersatz auf `behavior: 'instant'` gestellt, die Datei bleibt
  unberuehrt). Grenze `FINGERZIEL_HANDY = 48` CSS-Pixel der kleineren wirksamen Seite; Stellen unter 44 (`BESTAND_ALT`, frueher die Grenze der gemeinsamen Messung) tragen den Marker `UNTER44`; eine Wache bricht ab, wenn `FINGERZIEL` in `handy-mess.mjs` nicht 48 ist.
  Ansichten: Einstellungsseite (alle acht Bereiche), `popup.html` als ganze Seite (normal, pausiert, `abdeckung-offen`: `#aendern` klappt Stimmung, Zonen und Strict auf; die Look-Wahl `#preset-aendern` oeffnet die Einstellungen und ist kein Zustand der Seite), Willkommen (Warnung, Alter, Einwilligung, jede
  Interview-Frage, Ende; die Zaehler "Step n of 7/9" und "Question n of 4/6" werden dabei geprueft), Hilfe, die Ledger-Rueckfrage (oeffnen, messen, mit "Keep them" schliessen), der Warnblock `pack-sperre` (vor dem Einstieg, sonst als nicht herbeigefuehrt gelistet), und mit Pack die Schichten in `freilegen.html`
  (Auge und Quiz-Riegel ueber die Abbilder `data-veil-freilegen` und `data-veil-riegel`; ihre Masse sind Kasten aus dem Abbild, Art `abbild-kasten`, keine Trefferflaeche; griff das viewport-Meta nicht, werden sie nicht gewertet). Eine Ansicht ohne Ziele oder ohne Breite gilt als nicht gemessen. Meldungen, Besuch-Hinweis, Player-Riegel, Werbung, Galerie und Spirale
  stehen als "nicht messbar im Emulator ohne Eingriff" im Ergebnis, nicht als gruen. Eine Zeile je Fund: `ZIEL <seite> | <bereich> | <element> | <breite>x<hoehe>`.
  Rueckgabe ungleich 0 bei Funden unter 48 oder wenn eine Seite nicht gemessen werden konnte. Je Seite im Ergebnis: `innerWidth`, `dpr`, `pointer: coarse`,
  `pointer: fine`, `data-handy` an der Wurzel. Fenix meldet `pointer: fine`: ohne `data-handy` am Popup gibt der Schritt einen Befund aus (die Handy-Lage des Popups
  schaltet `src/einstieg/lage.ts` nach dem Zeiger, Willkommen und Hilfe nach der Breite).
- `--schritt aufdecken`: der Zwei-Tipp-Weg mit echten adb-Tipps auf `freilegen.html` (Rekorder in der Seite mit `performance.now`, Umrechnung ueber die Seitenansicht und
  das visuelle Fenster; stimmt der gelesene Tippunkt nicht auf 12 CSS-Pixel, bricht der Schritt ab). Mit Pack mit der Freischaltung `quiz:freilegen`: a vor dem Tipp
  nichts, b erster Tipp zeigt das Auge ohne Quiz, c das Auge geht nach rund 4 s wieder (3700 bis 5500 ms), d zweiter Tipp nach dem Scharfwerden oeffnet das Quiz,
  das Bild bleibt verdeckt, e zweiter Tipp unter 500 ms Abstand loest nichts aus (ein Tipp ueber 12 px daneben: Versuch verworfen; nur gewertet, wenn adb den Abstand unterschreitet, sonst "nicht-pruefbar", das ist
  nicht gruen), f ein verlinktes Bild: der Tipp folgt dem Link (der Schritt stellt den Link der Fixture dafuer auf `/hello.html`). Ohne Pack gilt nur g: kein Knopf,
  kein Auge, kein Riegel. Der Schritt stellt das Quiz fuer den Lauf ein (nicht verweigern, Warnung gesehen) und danach den alten Stand wieder her.
- Die Fixture hat kein viewport-Meta: der Schritt traegt es ein (Fenix legt sie sonst mit 980 px aus); das Ergebnis nennt, ob es griff.
- `bedienung` ist eine Pruefung (Ergebnis auch unter `bedienung-<lage>`, alle Beanstandungen in `beanstandet` gesammelt, ein Wurf am Ende): Standardbereich, ein Pause-Knopf, keine Desktop-Woerter in
  den acht Bereichen und kein sichtbarer Maus-Satz `#ablage-text`, solange das Geraet keine Maus meldet (`pointer: fine` und `hover: hover`); meldet es eine, ist der Ablage-Satz
  "nicht geprueft" und der Schritt rot.
- Die Wortsuche der Desktop-Woerter in `bedienung` nutzt Muster (`DESKTOP_MUSTER`, mit Selbstpruefung beim Laden): "drop" nur als ganzes Wort und nicht vor "by" (Mias Ledger-Saetze "dropped by" und "drop by" sind keine Ablage-Sprache), dazu "drag" als Teilwort.
