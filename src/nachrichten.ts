// Nachrichten-Vertrag zwischen Content-Script, Hintergrund und Erkenner (PHASE-2-BAUPLAN Abschnitt 2).
import type { Behandlung } from './presets';
// Alle Nachrichten sind reine JSON-Objekte (Chrome serialisiert runtime.sendMessage als JSON).
// Jeder Empfaenger antwortet nur auf sein `ziel`; auf fremde Ziele und unbekannte Typen gibt er undefined zurueck.

import type { Einstellungen, StufeWahl, Zone } from './einstellungen';
import type { QuizBank, Texte } from './quiz/vertrag';
import type { WerbeFormat } from './pack/vertrag';
import type { LedgerPlus } from './ledger/vertrag';
import type { TonName } from './ton/vertrag';

export type Ziel = 'hintergrund' | 'erkenner' | 'inhalt';

// ---------- Ziel hintergrund ----------
export interface NachrichtHintergrundWecke { ziel: 'hintergrund'; typ: 'wecke' }
// Der Erkenner meldet: die Gesichtssuche in den Patch-Bildern des Packs `importiert` ist fertig (`mit` Bilder mit Gesicht). Der Hintergrund legt es in storage.local ab.
export interface NachrichtHintergrundGesichter { ziel: 'hintergrund'; typ: 'gesichter-stand'; importiert: number; mit: number }
export interface NachrichtHintergrundReferer { ziel: 'hintergrund'; typ: 'referer'; host: string; referer: string }
export interface NachrichtHintergrundPause { ziel: 'hintergrund'; typ: 'pause'; an?: boolean }
// Adresse des Tabs, aus dem die Nachricht kommt (fuer eingebettete Frames: die oberste Seite). Eigene Ausnahmen gelten je Tab.
export interface NachrichtHintergrundTab { ziel: 'hintergrund'; typ: 'tab' }
// Die oberste Seite eines Tabs meldet einen Adresswechsel ohne Neuladen (pushState, hashchange), nur wenn eigene Ausnahmen existieren.
// Der Hintergrund reicht die neue Adresse per tabs.sendMessage als `inhalt/tab` an alle Frames dieses Tabs weiter (kein Takt in Frames).
export interface NachrichtHintergrundAdresse { ziel: 'hintergrund'; typ: 'adresse'; url: string }
// ---------- Phase 4 (PHASE-4-BAUPLAN Abschnitte 2, 8, 9) ----------
// Quiz-Bank oder Mias Saetze aus dem Pack (IndexedDB, geprueft mit src/quiz/vertrag.ts). Nur mit Freischaltung, sonst `daten: null`.
// Handler: src/hintergrund/quiz.ts (Auftrag Q).
export interface NachrichtHintergrundPackDaten { ziel: 'hintergrund'; typ: 'packdaten'; rolle: 'quiz' | 'texte' }
// Steigerung der Zensur: die oberste Seite eines sichtbaren Tabs meldet einmal je Minute, ob sie eine Erwachsenenseite ist und wie viele
// neue Urteile `zensiert` (nur Bilder und Videos dieses Tabs) es seit der letzten Meldung gab. Der Hintergrund zaehlt je Uhr-Minute
// hoechstens eine Minute (mehrere Fenster), schreibt den Stand nach storage.local (src/steigerung.ts). Handler: src/hintergrund/steigerung.ts
// (Auftrag S). Testhaken (nur WXT_TESTHAKEN): `typ: 'steigerung-uhr'` stellt die Uhr der Steigerung vor.
export interface NachrichtHintergrundSteigerungMinute { ziel: 'hintergrund'; typ: 'steigerung-minute'; erwachsen: boolean; zensiert: number }
export interface NachrichtHintergrundSteigerungUhr { ziel: 'hintergrund'; typ: 'steigerung-uhr'; vorMs: number }
// Komplett-Ersatz (Auftrag G): die Galerie schaltet den ganzen Tab stumm (auch Audio ohne Element, iframes, WebAudio) und danach wieder
// auf den vorherigen Stand. `abgang`: die Seite wird verlassen (pagehide); der Ton kommt erst zurueck, wenn die neue Seite geladen ist
// (Firefox setzt den Ton sonst waehrend der Navigation wieder stumm). Der Tab kommt aus sender.tab.id. Handler: src/hintergrund/ersatz-stumm.ts.
export interface NachrichtHintergrundErsatzStumm { ziel: 'hintergrund'; typ: 'ersatz-stumm'; an: boolean; abgang?: boolean }
// Leerlauf-Spirale (Auftrag L, Phase 5): der Hintergrund erkennt Leerlauf mit `browser.idle` und schickt der obersten Seite des aktiven Tabs im
// zuletzt fokussierten Fenster `NachrichtInhaltLeerlauf`. Testhaken (nur WXT_TESTHAKEN): `typ: 'leerlauf-test'` spielt einen Zustandswechsel
// vor (der Testbau wertet `browser.idle` sonst nicht aus, damit die Spirale nicht in fremde Tests faellt). Handler: src/hintergrund/leerlauf.ts.
export interface NachrichtHintergrundLeerlaufTest { ziel: 'hintergrund'; typ: 'leerlauf-test'; zustand: 'active' | 'idle' | 'locked' }
// Session 10, Auftrag M (Meldungen): der Hintergrund entscheidet ueber alle Tabs, ob ein Anlass faellig ist (hoechstens eine Meldung je
// 10 Minuten, src/kontrolle/grenzen.ts), und schickt der obersten Seite des Tabs `NachrichtInhaltMeldung`. Quelle der Zahlen: die
// Minutenmeldungen `steigerung-minute` (background.ts reicht sie an src/hintergrund/meldungen.ts weiter) und der Stand der Steigerung.
// Testhaken (nur WXT_TESTHAKEN): `meldung-test` loest einen Anlass fuer den Tab des Absenders sofort aus (`vergiss`: Abstand vergessen).
export type MeldungAnlass = 'zensiert' | 'stufe' | 'erwachsen' | 'streng';
export const MELDUNG_ANLAESSE: readonly MeldungAnlass[] = ['zensiert', 'stufe', 'erwachsen', 'streng'];
export interface NachrichtHintergrundMeldungTest { ziel: 'hintergrund'; typ: 'meldung-test'; anlass?: MeldungAnlass; zahl?: number; vergiss?: boolean }
// Session 10, Auftrag Z2 (Pflicht-Besuche): die oberste Seite des sichtbaren, fokussierten Tabs bittet nach dem Hinweis um einen Besuch; der
// Hintergrund prueft Pack, Schalter, Pause, Fenster (fokussiert, nicht Vollbild) und den harten Abstand von 2 Stunden und oeffnet dann einen
// Tab mit einem Link aus data/links.json neben dem Absender. Antwort `AntwortBesuch`. Im Testbau oeffnet er statt der echten Adresse
// `about:blank#veil-besuch` (kein Netz in Tests) und nennt die gewaehlte Adresse in der Antwort. Testhaken `besuch-test { vergiss }`: den
// zuletzt gespeicherten Besuch vergessen. Handler: src/hintergrund/besuche.ts.
export interface NachrichtHintergrundBesuch { ziel: 'hintergrund'; typ: 'besuch' }
export interface NachrichtHintergrundBesuchTest { ziel: 'hintergrund'; typ: 'besuch-test'; vergiss: boolean }
export type AntwortBesuch = { ok: true; url: string; tabId: number | null } | { ok: false; grund: string };

// Session 11 (PHASE-6-AUFTRAEGE-SESSION-11.md): Ledger (Auftrag L), Version (Auftrag V), Einstieg (Auftrag E), Ton (Auftrag T).
// `ledger`: Summe aus einem Content-Script (AntwortOk). `ledger-loeschen`: nur von Erweiterungsseiten (Einstellungsseite), setzt alles auf 0.
export interface NachrichtHintergrundLedger { ziel: 'hintergrund'; typ: 'ledger'; plus: LedgerPlus }
export interface NachrichtHintergrundLedgerLoeschen { ziel: 'hintergrund'; typ: 'ledger-loeschen' }
// `version`: Stand fuer Popup und Einstellungsseite; `pruefen: true` fragt (Chrome) neu an, wenn die letzte Pruefung aelter als 24 h ist,
// `erzwingen: true` auch frueher (Knopf "Check now"). Firefox: `requestUpdateCheck` statt Abruf. Antwort AntwortVersion.
export interface NachrichtHintergrundVersion { ziel: 'hintergrund'; typ: 'version'; pruefen?: boolean; erzwingen?: boolean }
// Testhaken (nur WXT_TESTHAKEN): andere Adresse fuer version.json (Testserver) bzw. gespeicherten Stand vergessen.
export interface NachrichtHintergrundVersionTest { ziel: 'hintergrund'; typ: 'version-test'; url?: string; vergiss?: boolean }
// Testhaken (nur WXT_TESTHAKEN): Einstieg zuruecksetzen (`zuruecksetzen`) und/oder die Willkommensseite wie nach einer Installation
// oeffnen (`oeffne`). Im Testbau gilt der Einstieg nach der Installation als erledigt und nichts oeffnet sich von selbst.
export interface NachrichtHintergrundEinstiegTest { ziel: 'hintergrund'; typ: 'einstieg-test'; zuruecksetzen?: boolean; oeffne?: boolean }
// `packton`: Klang der Rolle `ton` als Data-URL (nur mit Freischaltung `ton`, sonst `dataUrl: null`).
export interface NachrichtHintergrundPackTon { ziel: 'hintergrund'; typ: 'packton'; name: TonName }
export type AntwortVersion = {
  ok: true;
  browser: 'chrome' | 'firefox';
  aktuell: string;
  datum: string; // Baudatum
  neueste: string | null;
  neuer: boolean;
  geprueft: number | null;
  fehler: boolean;
  firefoxStatus?: 'update_available' | 'no_update' | 'throttled' | 'unbekannt';
};
export interface AntwortPackTon { ok: true; dataUrl: string | null }
// Phase 8b (Gestaltungs-System): eine Schriftdatei aus `public/schrift/` als Base64, damit Shadow Roots in fremden Seiten sie per `FontFace`
// aus einem ArrayBuffer laden koennen (kein `web_accessible_resources`, keine CSP der Seite betroffen). Nur Dateien aus `SCHRIFTEN` und `SCHRIFTEN_ROSE`
// (src/oberflaeche/design/werte.ts), sonst `ok: false`. Handler: src/hintergrund/schrift.ts.
export interface NachrichtHintergrundSchrift { ziel: 'hintergrund'; typ: 'schrift'; datei: string }
// Session 17 (Fund 24): die Hilfe-Seite am Anker in neuem Tab oeffnen (Content-Scripts duerfen die Adresse der Erweiterung nicht selbst oeffnen).
// Handler: src/hintergrund/hilfe.ts. Antwort `{ ok }`.
export interface NachrichtHintergrundHilfe { ziel: 'hintergrund'; typ: 'hilfe'; anker: string }
// Lesung 17 R2-4: Merker der Begruessung je Host im Hintergrund (storage.session). `merken`: jetzt als gezeigt merken. Antwort: war der Host in den
// letzten 30 Minuten schon begruesst (vor diesem Aufruf)? Handler: src/hintergrund/gruss.ts.
export interface NachrichtHintergrundGruss { ziel: 'hintergrund'; typ: 'gruss'; host: string; merken?: boolean }
export type AntwortGruss = { ok: true; gezeigt: boolean } | { ok: false };
export type AntwortSchrift = { ok: true; base64: string } | { ok: false };
export type AntwortEinstiegTest = { ok: true; tabId?: number | null } | { ok: false; fehler: string };
export type AntwortVersionTest = { ok: true } | { ok: false; fehler: string };

export type NachrichtHintergrund =
  | NachrichtHintergrundWecke
  | NachrichtHintergrundReferer
  | NachrichtHintergrundGesichter
  | NachrichtHintergrundPause
  | NachrichtHintergrundTab
  | NachrichtHintergrundAdresse
  | NachrichtHintergrundPackDaten
  | NachrichtHintergrundSteigerungMinute
  | NachrichtHintergrundSteigerungUhr
  | NachrichtHintergrundErsatzStumm
  | NachrichtHintergrundLeerlaufTest
  | NachrichtHintergrundMeldungTest
  | NachrichtHintergrundBesuch
  | NachrichtHintergrundBesuchTest
  | NachrichtHintergrundLedger
  | NachrichtHintergrundLedgerLoeschen
  | NachrichtHintergrundVersion
  | NachrichtHintergrundVersionTest
  | NachrichtHintergrundEinstiegTest
  | NachrichtHintergrundPackTon
  | NachrichtHintergrundSchrift
  | NachrichtHintergrundHilfe
  | NachrichtHintergrundGruss;

// Alle Typen, die der Hintergrund beantwortet (background.ts filtert damit; neue Typen hier und im Handler eintragen).
export const HINTERGRUND_TYPEN = [
  'wecke',
  'referer',
  'gesichter-stand',
  'pause',
  'tab',
  'adresse',
  'packdaten',
  'steigerung-minute',
  'steigerung-uhr',
  'ersatz-stumm',
  'leerlauf-test',
  'meldung-test',
  'besuch',
  'besuch-test',
  'ledger',
  'ledger-loeschen',
  'version',
  'version-test',
  'einstieg-test',
  'packton',
  'schrift',
  'hilfe',
  'gruss',
] as const satisfies readonly NachrichtHintergrund['typ'][];

export interface AntwortPackDaten { ok: true; daten: QuizBank | Texte | null }

export interface AntwortOk { ok: true }
export interface AntwortPause { ok: true; pause: boolean }
export interface AntwortTab { ok: true; url: string | null }
// Fehlerantworten tragen die id der Anfrage, wenn eine da war.
export interface AntwortFehler { ok: false; id?: string; fehler: string; status?: number }

// ---------- Ziel erkenner ----------
export interface QuelleDaten { art: 'daten'; dataUrl: string }
export interface QuelleUrl { art: 'url'; url: string; referer: string }
export type Quelle = QuelleDaten | QuelleUrl;

export type Box = [x: number, y: number, w: number, h: number];

export interface PruefEinstellungen {
  schwelle: number;
  zonen: Einstellungen['zonen'];
  rand: number;
  preset: Einstellungen['preset'];
  // Nur bei `preset: 'custom'` (E6a C7): die aufgeloeste Mischung (nach dem Pack ersetzt). Der Empfaenger prueft sie streng nach C4 (`presetDef`); fehlt sie oder ist
  // auch nur ein Feld ungueltig, malt er Mosaik.
  custom?: Einstellungen['custom'];
  // Schalter "Eye bar" (E4c): Balken ueber den Augen jedes erkannten Gesichts, in jedem Stil. Fehlt = aus (die Nachricht bleibt wie vorher).
  augenbalken?: boolean;
  // Wort-Themen (Kennungen), null = alle Themen des Packs, [] = keins (dann "MIA"). Nur fuer Presets mit Woertern.
  woerterThemen?: string[] | null;
  // Steigerung Stufe 4 (src/steigerung.ts): jedes Bild mit einer erkannten Frau wird ganz verdeckt. Fehlt = aus.
  ganzVerdecken?: boolean;
  // Nur bei Presets, die das Pack brauchen (Mias Gesicht, Woerter): `importiert` der Pack-Kurzfassung, die das Content-Script kennt (0 = kein Pack). Weicht der Stand im
  // Erkenner ab, liest er die Patch-Bilder neu, bevor er rendert (kein Rendern mit dem alten Pack nach einem Ersetzen).
  packStand?: number;
}

export interface NachrichtErkennerWecke { ziel: 'erkenner'; typ: 'wecke' }
export interface NachrichtErkennerStatus { ziel: 'erkenner'; typ: 'status' }
// Prueft alle Patch-Bilder des Packs einmal auf ein Gesicht (Mias Gesicht) und liefert die Zahlen: gesamt, geprueft, mit Gesicht.
export interface NachrichtErkennerGesichtsscan { ziel: 'erkenner'; typ: 'gesichtsscan'; packStand?: number }
export interface NachrichtErkennerPruefe {
  ziel: 'erkenner';
  typ: 'pruefe';
  id: string;
  quelle: Quelle;
  breite: number;
  hoehe: number;
  einstellungen: PruefEinstellungen;
  rendern: boolean;
  // Zonen-Video (Bauplan Video-Zonen): diese Pruefung geht in der Warteschlange des Erkenners vor (Interview Punkt 2: Sicherheit zuerst).
  vorrang?: true;
  // Nur der Bild-Weg setzt es (Phase 11 E1): gleichrangige Flaechen werden zu Huellen verschmolzen. Fehlt es (Video-Wege, Leinwand, Canvas, ungeklaerte
  // Aufrufer), liefert der Erkenner die Flaechen unverschmolzen wie vor E1: S1 gilt auch fuer Videos (boxenAnteil, Spuren).
  verschmelzen?: true;
}
// Phase 4: ein Bild aus dem Pack fuer das Content-Script (Pruefer-Fund 1, wie Mia-Patch Entscheidung 65): der Erkenner (Chrome Offscreen,
// Firefox Hintergrund) liest das Bild aus IndexedDB und liefert eine verkleinerte Data-URL (laengste Seite hoechstens PACKBILD_MAX_SEITE,
// hoechstens PACKBILD_MAX_BYTES Zeichen). Wahl: stabil je `schluessel` (z. B. Adresse des Vorschaubilds, Pose des Chibis), immer
// dasselbe Bild fuer denselben Schluessel. Vorschau nur mit Freischaltung `erwachsen:vorschau` im Meta (die Galerie liest ihre Bilder selbst), sonst
// `ok: false`. Chibi: `schluessel` ist die Pose (src/chibi.ts), bei Quiz-Reaktionen `quiz-<zustand>#<nummer>` (die Nummer wechselt je Frage);
// mit `chibi:pack` ein passendes Pack-Chibi (Quiz-Pose, sonst ihre Grundpose), sonst das Demo-Chibi aus `/chibi/<grundpose>.webp`, fehlt
// beides `ok: false`. Chibis behalten Transparenz (WebP oder PNG), Vorschau als JPEG.
// Handler: src/erkenner/packbild.ts (Auftrag E; Chibi-Zweig nutzt Auftrag Q fuer den Riegel).
// Phase 5 (Auftrag W): Rolle `werbung` nur mit `kontrolle:werbung` im Meta; `format` ist das Format der Flaeche, gewaehlt wird stabil per
// Schluessel unter den Werbebildern dieses Formats (fehlt es, unter dem naechstliegenden Seitenverhaeltnis); JPEG oder WebP ohne Transparenz,
// laengste Seite hoechstens PACKBILD_MAX_SEITE_WERBUNG.
export interface NachrichtErkennerPackBild {
  ziel: 'erkenner';
  typ: 'packbild';
  rolle: 'vorschau' | 'chibi' | 'werbung' | 'gesicht' | 'wort' | 'sticker';
  schluessel: string;
  maxSeite?: number;
  // Nur Rollen `gesicht` und `wort` (Preset-Behandlungen der Zonen-Videos): `importiert` des Packs, das der Absender kennt (wie bei `pruefe`), damit ein
  // ersetztes Pack sofort neu gelesen wird. Wahl stabil je `schluessel` (Video und Spur). `gesicht`: ein Patch-Bild mit Gesicht (src/pack/patches.ts,
  // waehleGesichtsPatch) mit laengster Seite hoechstens `maxSeite` und dem Gesichtsausschnitt in dessen Pixeln; ohne fertige Gesichtssuche `ok: false`.
  // `wort`: ein Wort aus den gewaehlten `themen` (null = alle, [] = keins; wie bei `pruefe`), ohne Pack oder Woerter "MIA".
  // `sticker` (Sticker-Zensur): ein Sticker des Packs (nur mit `zensur:sticker`), Wahl stabil je `schluessel` (src/pack/sticker.ts waehleSticker), als PNG mit
  // Transparenz, laengste Seite hoechstens `maxSeite`; ohne Sticker `ok: false` (die Flaeche steht dann ohne Sticker).
  packStand?: number;
  themen?: string[] | null;
  format?: WerbeFormat;
  // Phase 7 (Auftrag I2), nur Rolle `vorschau`: Masse der Zielflaeche in CSS-Pixeln (Wahl nach Seitenverhaeltnis) und die Intensitaet
  // `erwachsen.stufe`. Die Stufe schickt der Absender mit (das Content-Script liest `storage.local` ohnehin): das Chrome-Offscreen-Dokument
  // hat kein `storage`, und so braucht der Erkenner in keinem Browser ein neues Recht. Fehlt die Stufe oder ist sie unbekannt, gilt `tease`.
  breite?: number;
  hoehe?: number;
  stufe?: StufeWahl;
  // Phase 11 Etappe 2 (Regel O3), nur Rolle `vorschau`, alle optional (alte Absender bleiben gueltig): `ausschluss` sind die Namen aller auf der Seite
  // vergebenen Pack-Bilder (aelteste Vergabe zuerst), `sichtbar` die auf Kacheln im Blickfeld; daraus bildet die Wahl drei Raenge, innerhalb des Rangs
  // entscheidet das Format (src/pack/wahl.ts). Der Stufenfilter bleibt davor: die Liste ordnet nur um. `bevorzugt` ist der Name, den dieser Schluessel schon hatte
  // (zaehlt nur, wenn er in der erlaubten Wahl steht). `nurWahl`: nur den gewaehlten Namen melden (`dataUrl` leer, Masse 0), ohne das Bild zu lesen; so
  // vergibt das Content-Script die Bilder nacheinander und holt sie dann gleichzeitig. Die Namen bleiben im Content-Script, nie im Seiten-DOM.
  ausschluss?: string[];
  // Namen auf Kacheln, die gerade im Blickfeld stehen (Rang der Wahl, src/pack/wahl.ts).
  sichtbar?: string[];
  // Ausschnitt-Groesse in Kacheln, ceil(1,5 x Flaeche des Fensters / Flaeche der waehlenden Kachel); der Erkenner klemmt auf 24 bis 200 (Entscheidung 257).
  fenster?: number;
  bevorzugt?: string;
  nurWahl?: boolean;
}
export const PACKBILD_MAX_SEITE_PATCH = 256;
export const PACKBILD_MAX_SEITE_STICKER = 256;
export type NachrichtErkenner = NachrichtErkennerWecke | NachrichtErkennerStatus | NachrichtErkennerGesichtsscan | NachrichtErkennerPruefe | NachrichtErkennerPackBild;
export const PACKBILD_MAX_SEITE = 480;
export const PACKBILD_MAX_SEITE_CHIBI = 512;
export const PACKBILD_MAX_SEITE_WERBUNG = 970;
export const PACKBILD_MAX_BYTES = 600_000;
export interface AntwortPackBild { ok: true; dataUrl: string; breite: number; hoehe: number; name: string; ausschnitt?: Box }
// Rolle `wort`.
export interface AntwortPackWort { ok: true; wort: string }

// quelle: welches Modell den Treffer lieferte (fehlt = 320n). Gesichtszonen aus YuNet tragen 'yunet' (PHASE-2-BAUPLAN 10.4).
// weiblich: Klasse einer Frau (nur 320n); Steigerung Stufe 4 verdeckt dann das ganze Bild.
// winkel: nur bei YuNet-Augen und -Gesichtern: Neigung der Augenlinie in Bogenmass (Uhrzeigersinn positiv, in (-pi/2, pi/2]), fuer Augenbalken und Mias Gesicht.
export interface Treffer { zone: Zone; bedeckt: boolean; score: number; box: Box; quelle?: '320n' | 'yunet'; weiblich?: true; winkel?: number }
// balken: bei geneigter Augenlinie das gedrehte Rechteck (Augenbalken oder Mias Gesicht; Mitte, Mass vor der Drehung, Winkel in Bogenmass);
// `box` ist dann die umschliessende Box, auf das Bild begrenzt. Ohne `balken` ist `box` das achsenparallele Rechteck.
// behandlung: wie die Flaeche gezeichnet wird (src/presets.ts); fehlt sie, gilt die Behandlung des Presets fuer ein ganzes Bild.
// ersatz: nur bei `mia-gesicht`: Behandlung, wenn kein Gesichts-Patch passt oder keins zu haben ist.
export interface Augenbalken { mitte: [number, number]; breite: number; hoehe: number; winkel: number }
// wortBox: das groesste freie Rechteck der Flaeche, das keine aufgelegte Flaeche (Mias Gesicht, Augenbalken) schneidet; dort stehen Wort und
// Sticker. Fehlt das Feld, gilt `box`; null: kein freies Rechteck (kein Wort, kein Sticker, die Flaeche deckt trotzdem).
export interface Flaeche { zone: Zone; box: Box; balken?: Augenbalken; behandlung?: Behandlung; ersatz?: Behandlung; wortBox?: Box | null }

export interface ZeitenPruefung {
  netz: number;
  dekod: number;
  vor: number;
  warte: number;
  inf: number;
  nach: number;
  render: number;
  gesamt: number;
  // Gesichtsmodell YuNet (nur wenn eine Gesichtszone an ist), Vorverarbeitung plus Inferenz plus Nachverarbeitung.
  gesicht?: number;
}

export interface AntwortErkennerWecke { ok: true; bereit: boolean }
export interface AntwortErkennerStatus {
  ok: true;
  bereit: boolean;
  modell: '320n';
  kaltstartMs: number | null;
  // Gesichtsmodell YuNet: bereit und Kaltstart (Sitzung bauen), null solange nicht geladen.
  gesichtBereit?: boolean;
  gesichtKaltstartMs?: number | null;
  // Anzahl der YuNet-Laeufe seit Start (Beleg, dass ohne Gesichtszonen nichts rechnet).
  gesichtLaeufe?: number;
  // Mias Gesicht: wie viele Patch-Bilder schon auf ein Gesicht geprueft sind und wie viele eins haben.
  patchGesichter?: { gesamt: number; geprueft: number; mit: number; fertig: boolean };
  laeufe: number;
  warteschlange: number;
}
export interface AntwortPruefeOk {
  ok: true;
  id: string;
  breite: number;
  hoehe: number;
  treffer: Treffer[];
  flaechen: Flaeche[];
  bild?: string;
  // Nur bei bewegten Bildern (GIF mit mehreren Bildern, APNG, WebP mit Animation, AVIF-Folge, Runde 6 O3): das Bild bewegt sich. Sonst fehlt das Feld.
  bewegt?: true;
  // Nur bei bewegtem Bild ohne Flaechen und mit `rendern`: genau das gepruefte Bild als Daten-Adresse (das saubere Standbild).
  standbild?: string;
  ms: ZeitenPruefung;
  kalt: boolean;
}
export interface AntwortPruefeFehler { ok: false; id: string; fehler: string; status?: number }
export type AntwortPruefe = AntwortPruefeOk | AntwortPruefeFehler;

// ---------- Ziel inhalt (Content-Script, per tabs.sendMessage vom Hintergrund) ----------
// Neue Adresse des Tabs nach einem Adresswechsel der obersten Seite. Antwort: keine (undefined).
export interface NachrichtInhaltTab { ziel: 'inhalt'; typ: 'tab'; url: string }
// Phase 5 (Auftrag L): Leerlauf beginnt (`an: true`, Zustand idle) oder endet (`an: false`, active oder locked). Antwort: keine.
export interface NachrichtInhaltLeerlauf { ziel: 'inhalt'; typ: 'leerlauf'; an: boolean }
// Session 10 (Auftrag M): eine Meldung zeigen. `zahl`: zensierte Bilder heute (nur Anlass `zensiert`). Antwort `{ gezeigt: boolean }`
// (nicht gezeigt: Pause, Schalter aus, Ausnahme, Tab nicht sichtbar oder ohne Fokus, kein Satz; der Hintergrund zaehlt den Anlass dann nicht).
export interface NachrichtInhaltMeldung { ziel: 'inhalt'; typ: 'meldung'; anlass: MeldungAnlass; zahl?: number }
export type NachrichtInhalt = NachrichtInhaltTab | NachrichtInhaltLeerlauf | NachrichtInhaltMeldung;

export type Nachricht = NachrichtHintergrund | NachrichtErkenner | NachrichtInhalt;

// Typwaechter fuer Empfaenger: nur das eigene Ziel beantworten.
export function istFuer<Z extends Ziel>(n: unknown, ziel: Z): n is Extract<Nachricht, { ziel: Z }> {
  return !!n && typeof n === 'object' && (n as { ziel?: unknown }).ziel === ziel && typeof (n as { typ?: unknown }).typ === 'string';
}
