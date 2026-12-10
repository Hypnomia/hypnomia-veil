// Leinwand-Waechter (Regel R6-B1 und B2): eine Leinwand der Seite wird nur dann `frei`, wenn ihr Inhalt gelesen und geprueft wurde, und sie
// bleibt danach in Beobachtung.
//
// Zustaende je Leinwand:
// - leer: die erste Pruefung las nichts (Bitmap 0, durchsichtig oder einfarbig). Die Leinwand ist vorlaeufig verdeckt (der Schleier hat das
//   schon getan), der Waechter beprobt sie nach ihrem Alter: alle 250 ms in den ersten 2 s, dann alle 500 ms, ab 10 s alle 1000 ms (leerAbstand);
//   ohne Kasten oder ausserhalb des erweiterten Sichtbereichs gar nicht, sie kommt dran, sobald sie sichtbar wird. Zeigt die Stichprobe Inhalt,
//   startet die Pruefung (der Schleier liest im selben Rueckruf das ganze Bild).
// - beobachtet: die Leinwand hat ein Urteil (frei oder verdeckt) aus gelesenem Inhalt. Der Waechter merkt sich die Stichprobe 64 mal 64 und
//   proebelt alle LEINWAND_BEOBACHTUNG_MS, aber nur, solange die Leinwand sichtbar ist. Weicht die Stichprobe ab: neue Pruefung. War die
//   Leinwand vorher mindestens LEINWAND_RUHE_MS unveraendert, ist sie bis zum Urteil vorlaeufig verdeckt. Nach einem Treffer wird sie erst nach
//   LEINWAND_SAUBER_N sauberen Pruefungen in Folge wieder frei (entscheideFreigabe); die 2. und 3. folgen auch ohne neue Aenderung. Bleibt eine
//   Pruefung ohne Ergebnis (Fehler, Erkenner nicht erreichbar, Frist, leeres Bild), wird eine freie Leinwand vorlaeufig verdeckt und die Pruefung nach
//   1 s, 2 s, 4 s, dann alle 8 s wiederholt. Wartet neuer Inhalt laenger als LEINWAND_WARTE_MAX_MS auf sein Budget (auch das eigene von
//   LEINWAND_BUDGET_JE_S Starts je Sekunde), gilt dasselbe bis zur Pruefung.
// - laufend: die Stichprobe weicht in drei Durchgaengen hintereinander ab (Spiel, Diagramm, Player auf Leinwand). Dann wie ein laufendes
//   Video: Pruefung im Takt, Treffer verdeckt sofort, `frei` erst nach `freiNach` sauberen Pruefungen in Folge (entscheideHysterese).
//   Bleibt die Stichprobe in drei Durchgaengen gleich, ist die Leinwand nicht mehr laufend.
// - fluechtig: eine Leinwand mit Urteil liest wieder leer (2D geloescht oder WebGL ohne preserveDrawingBuffer, beides sieht von aussen gleich
//   aus). Sie wird in jedem Bild beprobt, solange sie sichtbar ist, hoechstens LEINWAND_FLUECHTIG_ENDE_MS lang; die erste nicht leere Stichprobe,
//   die von der gemerkten abweicht, loest die Pruefung aus. Eine leere Stichprobe aendert dort nichts. Danach gilt der Abstand einer leeren
//   Leinwand (war die ganze Zeit nur leer gelesen worden) oder der gewoehnliche von 500 ms; das Urteil bleibt, wie es ist.
//
// Sichtbar heisst: Rechteck mit Flaeche im Sichtbereich, nach allen Seiten um die halbe Hoehe und Breite erweitert (haken.sichtbar). Der Waechter
// meldet sich beim Lagewecker an (jeder Anlass und jedes Bild, solange er wach ist, kann eine Leinwand ins Bild gebracht haben) und beim Wechsel des
// Dokuments auf sichtbar; beobachtet (observe) wird nie im Aufruf von melde, sondern erst im naechsten rAF.
//
// Jeder Durchgang laeuft im Rueckruf eines ResizeObserver (Sonde C2: eine WebGL-Leinwand ohne preserveDrawingBuffer liest sich nur dort nicht
// leer, im Zeitgeber nie). Ein Zeitgeber fordert dazu requestAnimationFrame an, dort wird ein Hilfsziel neu beobachtet, der Rueckruf kommt nach
// allen rAF-Rueckrufen der Seite und vor dem Malen. Ein laufendes Lesen kann ueberholt werden: jede Pruefung traegt eine Marke, ein Ergebnis
// mit alter Marke (Leinwand abgemeldet, neu angemeldet, neue Pruefung) wird verworfen.
//
// Reine Logik ohne Browser-Globale: Umgebung (Uhr, Zeitgeber, rAF, Beobachter) und Haken (Stichprobe, Urteil, Pruefung, Budget) werden
// hereingereicht, die Browser-Umgebung steht in schleier.ts.

import { Budget, entscheideHysterese, type HystereseStand } from './video.ts';
import type { GroessenBeobachter, WeckerAnschluss } from './klein-waechter';
import type { Abonnent } from './lagewecker';

export const LEINWAND_PROBE_KANTE = 64; // Kante der Stichprobe in Bildpunkten (64 mal 64: Firefox tastet je Punkt nur wenige Quellpunkte ab, ein Feld ab dieser Kante trifft immer einen)
export const LEINWAND_PROBE_MS = 250; // Takt fuer leere Leinwaende und Zeitgeber des Waechters
export const LEINWAND_LEER_FRUEH_MS = 2000; // eine leere Leinwand wird in den ersten zwei Sekunden alle LEINWAND_PROBE_MS beprobt
export const LEINWAND_LEER_SPAET_MS = 10_000; // ab dieser Zeit nur noch alle LEINWAND_LEER_LANG_MS
export const LEINWAND_LEER_MITTEL_MS = 500; // Abstand einer leeren Leinwand zwischen LEER_FRUEH_MS und LEER_SPAET_MS
export const LEINWAND_LEER_LANG_MS = 1000; // Abstand einer leeren Leinwand nach LEER_SPAET_MS
export const LEINWAND_FLUECHTIG_ENDE_MS = 3000; // so lange hoechstens wird eine fluechtige Leinwand in jedem Bild beprobt
export const LEINWAND_SAUBER_N = 3; // saubere Pruefungen in Folge, bevor eine Leinwand nach einem Treffer wieder frei wird
export const LEINWAND_BUDGET_JE_S = 2; // eigene Obergrenze: hoechstens so viele Pruefungsstarts je Sekunde (zusaetzlich zum gemeinsamen Budget)
export const LEINWAND_WARTE_MAX_MS = 2000; // so lange darf neuer Inhalt auf seine Pruefung warten, dann gilt die Leinwand als vorlaeufig verdeckt
export const LEINWAND_FEHLER_MS: readonly number[] = [1000, 2000, 4000, 8000]; // Abstaende der Wiederholung ohne Ergebnis, danach immer der letzte
export const LEINWAND_BEOBACHTUNG_MS = 500; // Abstand der Stichproben bei einer Leinwand mit Urteil
// Spiel des Zeitgebers fuer die Abstaende der Beobachtung (nicht fuer Fristen): die Stichprobe laeuft im Bildrueckruf etwas nach dem Tick, der sie
// ausloeste; ohne Spiel verfehlte der naechste Tick `naechste` knapp und der wirksame Abstand waere um einen ganzen Takt zu lang (750 statt 500 ms).
// Muss unter LEINWAND_BEOBACHTUNG_MS - LEINWAND_PROBE_MS liegen, sonst waere ein Tick doppelt dran.
export const LEINWAND_TAKT_SPIEL_MS = 60;
// Vorhalt fuer den Takt laufender Leinwaende (Regel R6-B-L). Der Takt (taktMs) ist die Zusage "ein Treffer steht hoechstens einen Takt plus ein Bild
// offen". Der erste Treffer einer laufenden Leinwand steht bis zum Urteil offen: Abstand der Stichproben plus Pruefdauer plus zwei Bilder. Damit die
// Zusage mit der Pruefdauer haelt, ist die naechste Stichprobe einen Schritt des Zeitgebers VOR dem Takt dran (Abstand taktMs minus Vorhalt). Der
// Abstand ist ein Abstand der Beobachtung und hat das Spiel LEINWAND_TAKT_SPIEL_MS: ohne Spiel verfehlte der Tick den Takt knapp (die Stichprobe
// laeuft im Bildrueckruf etwas nach dem Tick), der wirksame Abstand war einen ganzen Schritt zu lang (1250 statt 1000 ms).
export const LEINWAND_LAUFEND_VORHALT_MS = LEINWAND_PROBE_MS;
export const LEINWAND_RUHE_MS = 2000; // so lange unveraendert, dann gilt die erste Aenderung als Aenderung eines stehenden Bildes
export const LEINWAND_LAUFEND_N = 3; // Durchgaenge in Folge, die laufend machen oder beenden
export const LEINWAND_VERLOREN_MS = 200; // ein angeforderter Rueckruf, der so lange ausbleibt, gilt als verloren
export const LEINWAND_PRUEF_MAX_MS = 45_000; // eine Pruefung ohne Ergebnis nach so langer Zeit gilt als gescheitert (Gurt gegen ein Haengen)

export type Stichprobe = ArrayLike<number>;
export type LeinwandUrteil = 'frei' | 'verdeckt';
// 'leer': das ganze Bild las sich leer (wie eine leere Stichprobe: weder sauber noch Aenderung, kein Erkenner).
export type LeinwandErgebnis = 'treffer' | 'sauber' | 'fehler' | 'unlesbar' | 'leer';

// ---------- reine Logik ----------

// Ist die Stichprobe (RGBA, 64 mal 64) leer? Leer heisst: voellig durchsichtig oder alle Bildpunkte gleich (auch halbdurchsichtig einfarbig).
// Eine Stichprobe ohne Bildpunkte (Bitmap 0) ist leer. Dieselbe Regel wie `leinwandLeer` in spiegel.ts.
export function probeLeer(bytes: Stichprobe): boolean {
  const n = bytes.length - (bytes.length % 4);
  if (n <= 0) return true;
  let sichtbar = false;
  let gleich = true;
  for (let i = 0; i < n; i += 4) {
    if (bytes[i + 3] !== 0) sichtbar = true;
    if (bytes[i] !== bytes[0] || bytes[i + 1] !== bytes[1] || bytes[i + 2] !== bytes[2] || bytes[i + 3] !== bytes[3]) gleich = false;
    if (sichtbar && !gleich) return false;
  }
  return !sichtbar || gleich;
}

export function probeGleich(a: Stichprobe, b: Stichprobe): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// Ende des Zustands fluechtig: null = nicht beendet, 'normal' = nie so lange nur leer gelesen (gewoehnlicher Abstand), 'leer' = so lange nur leer
// gelesen (Abstand einer leeren Leinwand, nach dem Alter der Leere). Nach einem Ende beginnt fluechtig nicht von vorn.
export type FluechtigEnde = null | 'normal' | 'leer';

export interface BeobStand {
  // Gemerkte Stichprobe: die letzte nicht leere (die des zuletzt geprueften Bildes); eine leere Lesung aendert sie nie.
  probe: Stichprobe;
  fluechtig: boolean;
  laufend: boolean;
  // Durchgaenge in Folge mit abweichender, nicht leerer Stichprobe.
  aenderungen: number;
  // Durchgaenge in Folge mit gleicher, nicht leerer Stichprobe.
  gleiche: number;
  // Zeit der letzten abweichenden Stichprobe. Ohne beobachtete Aenderung gilt die Leinwand als ruhig (Anfang minus unendlich).
  aenderungMs: number;
  // Seit wann ist die Leinwand fluechtig (erste leere Lesung nach Inhalt); null, wenn sie es nicht ist.
  fluechtigSeit: number | null;
  // Anfang der laufenden Reihe leerer Lesungen; null, wenn die letzte Lesung Inhalt hatte.
  leerSeit: number | null;
  ende: FluechtigEnde;
}

export function neuerBeobStand(probe: Stichprobe): BeobStand {
  return {
    probe,
    fluechtig: false,
    laufend: false,
    aenderungen: 0,
    gleiche: 0,
    aenderungMs: Number.NEGATIVE_INFINITY,
    fluechtigSeit: null,
    leerSeit: null,
    ende: null,
  };
}

export interface BeobEntscheidung {
  stand: BeobStand;
  // pruefe: neue Pruefung jetzt (nur ausserhalb von laufend, dort steuert der Takt).
  aktion: 'nichts' | 'pruefe';
  // Bis zum Urteil vorlaeufig verdecken (die Leinwand stand vorher mindestens `ruheMs` still).
  vorlaeufig: boolean;
  // Die nicht leere Stichprobe gleicht der gemerkten.
  gleich: boolean;
}

export interface BeobGrenzen {
  ruheMs: number;
  laufendN: number;
  // So lange hoechstens wird eine fluechtige Leinwand in jedem Bild beprobt.
  fluechtigEndeMs?: number;
}

const STANDARD_GRENZEN: BeobGrenzen = { ruheMs: LEINWAND_RUHE_MS, laufendN: LEINWAND_LAUFEND_N, fluechtigEndeMs: LEINWAND_FLUECHTIG_ENDE_MS };

// Das Ende von fluechtig: nach `fluechtigEndeMs` ab der ersten leeren Lesung. Wurde seit `fluechtigEndeMs` nur leer gelesen: Abstand einer leeren
// Leinwand ('leer'), sonst der gewoehnliche ('normal'). Das Urteil bleibt in beiden Faellen, wie es ist.
function beendeFluechtig(s: BeobStand, jetzt: number, endeMs: number): BeobStand {
  if (!s.fluechtig || s.fluechtigSeit === null || jetzt - s.fluechtigSeit < endeMs) return s;
  const nurLeer = s.leerSeit !== null && jetzt - s.leerSeit >= endeMs;
  return { ...s, fluechtig: false, fluechtigSeit: null, ende: nurLeer ? 'leer' : 'normal' };
}

// Vergleich einer neuen Stichprobe mit dem Stand einer beobachteten Leinwand.
export function entscheideBeobachtung(stand: BeobStand, neu: Stichprobe, jetzt: number, g: BeobGrenzen = STANDARD_GRENZEN): BeobEntscheidung {
  const endeMs = g.fluechtigEndeMs ?? LEINWAND_FLUECHTIG_ENDE_MS;
  if (probeLeer(neu)) {
    // Eine leere Lesung ist nie eine Aenderung und nie "gleich" (sie zaehlt weder fuer laufend noch dagegen): 2D heisst geloescht (nichts zu sehen,
    // das Urteil bleibt), WebGL heisst fluechtig; beides wird ab jetzt in jedem Bild beprobt, hoechstens `fluechtigEndeMs` lang. Die gemerkte
    // Stichprobe bleibt die letzte NICHT leere (die des geprueften Bildes): liest die Leinwand wieder genau diesen Inhalt, passiert nichts.
    let s = stand;
    if (s.leerSeit === null) s = { ...s, leerSeit: jetzt };
    if (!s.fluechtig && s.ende === null) s = { ...s, fluechtig: true, fluechtigSeit: jetzt };
    else if (s.ende === 'normal' && jetzt - (s.leerSeit ?? jetzt) >= endeMs) s = { ...s, ende: 'leer' };
    s = beendeFluechtig(s, jetzt, endeMs);
    return { stand: s, aktion: 'nichts', vorlaeufig: false, gleich: false };
  }
  // Inhalt: die Reihe leerer Lesungen ist zu Ende; ein Ende 'leer' wird zum gewoehnlichen Abstand.
  const ohneLeere: BeobStand = { ...stand, leerSeit: null, ende: stand.ende === 'leer' ? 'normal' : stand.ende };
  if (probeGleich(stand.probe, neu)) {
    const gleiche = stand.gleiche + 1;
    const laufend = stand.laufend && gleiche < g.laufendN;
    const s = beendeFluechtig({ ...ohneLeere, gleiche, aenderungen: 0, laufend }, jetzt, endeMs);
    return { stand: s, aktion: 'nichts', vorlaeufig: false, gleich: true };
  }
  const aenderungen = stand.aenderungen + 1;
  const ruhe = jetzt - stand.aenderungMs;
  const laufend = stand.laufend || aenderungen >= g.laufendN;
  const neuerStand = beendeFluechtig({ ...ohneLeere, probe: neu, laufend, aenderungen, gleiche: 0, aenderungMs: jetzt }, jetzt, endeMs);
  if (laufend) return { stand: neuerStand, aktion: 'nichts', vorlaeufig: false, gleich: false };
  return { stand: neuerStand, aktion: 'pruefe', vorlaeufig: ruhe >= g.ruheMs, gleich: false };
}

// Abstand der Stichproben einer leeren Leinwand nach ihrem Alter (Zeit seit sie leer ist): 250 ms in den ersten 2 s, dann 500 ms, ab 10 s 1000 ms.
export function leerAbstand(alterMs: number): number {
  if (alterMs < LEINWAND_LEER_FRUEH_MS) return LEINWAND_PROBE_MS;
  if (alterMs < LEINWAND_LEER_SPAET_MS) return LEINWAND_LEER_MITTEL_MS;
  return LEINWAND_LEER_LANG_MS;
}

// Abstand bis zur naechsten Stichprobe einer beobachteten Leinwand ausserhalb von laufend. Fluechtig: 0 (jedes Bild). Nach einem Ende 'leer' der
// Abstand einer leeren Leinwand, sonst der gewoehnliche.
export function beobAbstand(s: BeobStand, jetzt: number): number {
  if (s.fluechtig) return 0;
  if (s.ende === 'leer' && s.leerSeit !== null) return leerAbstand(jetzt - s.leerSeit);
  return LEINWAND_BEOBACHTUNG_MS;
}

// ---------- Lesen fuer die Pruefung ----------

// Liest das Bild fuer eine Pruefung. `leer` kommt nur, wenn auch die Stichprobe leer ist: liest das ganze Bild mit Leererkennung `leer`, die Stichprobe
// desselben Durchgangs hat aber Inhalt (duenner Inhalt, zum Beispiel eine feine Linie), ist Inhalt da und das Bild wird im selben Task noch einmal
// ohne Leererkennung gelesen und gewoehnlich geprueft. null: nicht lesbar.
export function lesePruefBild<T>(liesMitErkennung: () => T | 'leer' | null, liesOhne: () => T | null, probe: () => Stichprobe | null): T | 'leer' | null {
  const px = liesMitErkennung();
  if (px !== 'leer') return px;
  const p = probe();
  if (p === null) return null;
  if (probeLeer(p)) return 'leer';
  return liesOhne();
}

// ---------- Freigabe nach einem Treffer ----------

// Nach einem Treffer wird die Leinwand erst nach `LEINWAND_SAUBER_N` sauberen Pruefungen in Folge wieder frei, jede mit eigener Stichprobe.
// Ohne Treffer davor gibt eine saubere Pruefung sofort frei.
export interface FreigabeStand {
  nachTreffer: boolean;
  sauber: number;
}

export const FREIGABE_FREI: FreigabeStand = { nachTreffer: false, sauber: 0 };
export const FREIGABE_TREFFER: FreigabeStand = { nachTreffer: true, sauber: 0 };

export function entscheideFreigabe(stand: FreigabeStand, r: 'treffer' | 'sauber', n: number = LEINWAND_SAUBER_N): { stand: FreigabeStand; soll: LeinwandUrteil } {
  if (r === 'treffer') return { stand: FREIGABE_TREFFER, soll: 'verdeckt' };
  if (!stand.nachTreffer) return { stand: FREIGABE_FREI, soll: 'frei' };
  const sauber = stand.sauber + 1;
  if (sauber >= n) return { stand: FREIGABE_FREI, soll: 'frei' };
  return { stand: { nachTreffer: true, sauber }, soll: 'verdeckt' };
}

// Abstand der Wiederholung einer Pruefung ohne Ergebnis: 1 s, 2 s, 4 s, danach alle 8 s (`n`: wie viele Fehlschlaege schon waren).
export function fehlerAbstand(n: number): number {
  return LEINWAND_FEHLER_MS[Math.min(Math.max(0, n), LEINWAND_FEHLER_MS.length - 1)]!;
}

// ---------- Umgebung und Haken ----------

export interface LeinwandUmgebung {
  jetzt(): number;
  // Gemeinsamer Groessenbeobachter; der Rueckruf kommt nach dem Layout und nach allen rAF-Rueckrufen. null: nicht verfuegbar.
  beobachter(fn: () => void): GroessenBeobachter | null;
  intervall(fn: () => void, ms: number): () => void;
  bild(fn: () => void): number;
  bildAb(handle: number): void;
  verborgen(): boolean;
  // Dauerhaft beobachteter Anker mit Kasten (das Wurzelelement), ueber den der Rueckruf kommt. null: kein Anker.
  anker(): Element | null;
  // Lagewecker (wie beim Klein-Waechter): jeder Anlass und jedes Bild, solange er wach ist, kann ein Hinrollen oder eine Layout-Aenderung bedeuten.
  wecker(): WeckerAnschluss;
  // Schattenwurzeln, in denen die Leinwand liegt (der Wecker sieht ihre Mutationen sonst nicht).
  wurzeln(el: Element): readonly object[];
  // Das Dokument wird sichtbar (visibilitychange auf sichtbar); gibt die Loesung zurueck.
  beiSichtbar(fn: () => void): () => void;
}

export interface LeinwandBudget {
  // Millisekunden, bis ein Start erlaubt ist (0 = jetzt).
  wartezeit(jetzt: number): number;
  nimm(jetzt: number): void;
}

export interface LeinwandHaken {
  // Stichprobe 64 mal 64 (RGBA, LEINWAND_PROBE_KANTE). Eine Liste ohne Bildpunkte: Bitmap 0. null: nicht lesbar (verschmutzt).
  stichprobe(el: Element): Stichprobe | null;
  haengt(el: Element): boolean;
  // Sichtbar im Sinn des Waechters: Rechteck mit Flaeche im Sichtbereich, erweitert um die halbe Hoehe und Breite nach allen Seiten.
  sichtbar(el: Element): boolean;
  // Vorlaeufig verdecken (bis zum Urteil).
  verdecke(el: Element): void;
  // Urteil aus gelesenem Inhalt anwenden (beendet auch den vorlaeufigen Zustand).
  urteil(el: Element, u: LeinwandUrteil): void;
  // Nicht lesbar: verdeckt, der Waechter meldet die Leinwand danach ab.
  unlesbar(el: Element): void;
  // Pruefung starten: im SELBEN Aufruf das ganze Bild lesen, den Erkenner fragen und das Ergebnis spaeter mit der Marke an `ergebnis` melden.
  pruefe(el: Element, marke: number): void;
  budget: LeinwandBudget;
  lebt(): boolean;
  // Zaehler haben sich geaendert (Anmeldungen, Proben, Pruefungen, Zustaende).
  beiZaehler?(): void;
}

export interface LeinwandGrenzen {
  taktMs: number;
  freiNach: number;
}

interface Eintrag {
  el: Element;
  phase: 'leer' | 'beobachtet';
  // Was die Leinwand gerade zeigt: frei oder verdeckt (leer und vorlaeufig: verdeckt).
  verdikt: LeinwandUrteil;
  vorlaeufig: boolean;
  stand: BeobStand | null;
  // Das Urteil ist nicht abgesichert (Fehler, Budget): die naechste nicht leere Stichprobe prueft, auch wenn sie gleich ist.
  unsicher: boolean;
  laeuft: boolean;
  marke: number;
  startMs: number;
  pruefProbe: Stichprobe | null;
  pruefLaufend: boolean;
  hys: HystereseStand;
  // Freigabe nach einem Treffer (LEINWAND_SAUBER_N saubere Pruefungen in Folge).
  freigabe: FreigabeStand;
  // Seit der Anmeldung gab es einen Treffer (oder das Urteil bei der Anmeldung war `verdeckt`, Herkunft unbekannt, wie Treffer). Wird nur mit
  // `vergiss` geloescht: jede erkannte Aenderung verdeckt die Leinwand sofort vorlaeufig, auch nach dem Wiederfreiwerden.
  hatTreffer: boolean;
  // Pruefungen ohne Ergebnis in Folge (bestimmt den Abstand der Wiederholung).
  fehlerN: number;
  // Seit wann wartet der neue Inhalt auf seine Pruefung (Budget); null: er wartet nicht.
  wartetSeit: number | null;
  // Die Leinwand war beim letzten Durchgang sichtbar (Rechteck im erweiterten Sichtbereich).
  warSichtbar: boolean;
  naechste: number;
  // Spiel, mit dem `naechste` gilt (faellig ab naechste minus spiel): nur fuer Abstaende der Beobachtung (LEINWAND_TAKT_SPIEL_MS), 0 fuer Fristen
  // (Budget, Ruhe, Fehlerabstand, sofort), die eine Mindestwartezeit zusichern.
  spiel: number;
  // Seit wann ist die Leinwand leer (bestimmt den Abstand der Stichproben).
  leerAb: number;
  nichtVor: number;
  takt: number;
  // Spiel, mit dem `takt` gilt (faellig ab takt minus taktSpiel): LEINWAND_TAKT_SPIEL_MS fuer den Abstand der Stichproben einer laufenden Leinwand,
  // 0 fuer die Frist des Budgets.
  taktSpiel: number;
}

// Nach einem Treffer laufen die Pruefungen weiter, solange erst ein Teil der sauberen Folge erreicht ist (auch ohne neue Aenderung der Stichprobe).
function folgt(e: Eintrag): boolean {
  return e.freigabe.nachTreffer && e.freigabe.sauber > 0;
}

let markenNr = 0;

export class LeinwandWaechter {
  private readonly eintraege = new Map<Element, Eintrag>();
  private beob: GroessenBeobachter | null = null;
  private ankerEl: Element | null = null;
  private zeitgeberAb: (() => void) | null = null;
  private weckerAb: (() => void) | null = null;
  private sichtAb: (() => void) | null = null;
  private readonly wurzelnBekannt = new Set<object>();
  private bildH: number | null = null;
  private angefordert = false;
  private angefordertMs = 0;
  // Eigene Obergrenze der Pruefungsstarts, zusaetzlich zum gemeinsamen Budget der Haken.
  private readonly eigenBudget = new Budget(LEINWAND_BUDGET_JE_S);

  // Zaehler (Einheitstests, Status): Stichproben, begonnene Pruefungen, Durchgaenge.
  proben = 0;
  neu = 0;
  durchgaenge = 0;

  private readonly u: LeinwandUmgebung;
  private readonly haken: LeinwandHaken;
  private readonly g: LeinwandGrenzen;

  constructor(u: LeinwandUmgebung, haken: LeinwandHaken, g: LeinwandGrenzen) {
    this.u = u;
    this.haken = haken;
    this.g = g;
  }

  get beobachtet(): number {
    return this.eintraege.size;
  }

  get laufendZahl(): number {
    let n = 0;
    for (const e of this.eintraege.values()) if (e.stand?.laufend) n++;
    return n;
  }

  get fluechtigZahl(): number {
    let n = 0;
    for (const e of this.eintraege.values()) if (e.stand?.fluechtig) n++;
    return n;
  }

  hat(el: Element): boolean {
    return this.eintraege.has(el);
  }

  // Gemerkte Stichprobe (zum Sichern, wenn die Leinwand aus dem Dokument faellt). null: keine (leer oder nicht angemeldet).
  probeVon(el: Element): Stichprobe | null {
    return this.eintraege.get(el)?.stand?.probe ?? null;
  }

  // Meldet eine leere Leinwand an (die erste Pruefung las nichts). Der Aufrufer hat sie schon vorlaeufig verdeckt.
  // `sofort` (Wiederanmeldung): ein Durchgang wird noch fuer dieses Bild angefordert, in dem die Leinwand beprobt wird.
  melde(el: Element, sofort = false): void {
    if (this.eintraege.has(el)) return;
    const jetzt = this.u.jetzt();
    this.fuegeEin(
      {
        el,
        phase: 'leer',
        verdikt: 'verdeckt',
        vorlaeufig: true,
        stand: null,
        unsicher: false,
        laeuft: false,
        marke: 0,
        startMs: 0,
        pruefProbe: null,
        pruefLaufend: false,
        hys: { soll: 'verdeckt', sauber: 0 },
        freigabe: FREIGABE_FREI,
        hatTreffer: false,
        fehlerN: 0,
        wartetSeit: null,
        warSichtbar: true,
        naechste: sofort ? Number.NEGATIVE_INFINITY : jetzt + LEINWAND_PROBE_MS,
        spiel: 0,
        leerAb: jetzt,
        nichtVor: 0,
        takt: 0,
        taktSpiel: 0,
      },
      sofort,
    );
  }

  // Meldet eine Leinwand mit Urteil aus gelesenem Inhalt an, mit der Stichprobe des geprueften Bildes.
  // `sofort` (Wiederanmeldung): ein Durchgang wird noch fuer dieses Bild angefordert, in dem die Leinwand beprobt wird.
  beobachte(el: Element, urteil: LeinwandUrteil, probe: Stichprobe, unsicher = false, sofort = false): void {
    const jetzt = this.u.jetzt();
    this.fuegeEin(
      {
        el,
        phase: 'beobachtet',
        verdikt: urteil,
        vorlaeufig: false,
        stand: neuerBeobStand(probe),
        unsicher,
        laeuft: false,
        marke: 0,
        startMs: 0,
        pruefProbe: null,
        pruefLaufend: false,
        hys: { soll: urteil, sauber: 0 },
        // Ein Urteil `verdeckt` gilt als Treffer: frei wird die Leinwand erst nach LEINWAND_SAUBER_N sauberen Pruefungen in Folge.
        freigabe: urteil === 'verdeckt' ? FREIGABE_TREFFER : FREIGABE_FREI,
        hatTreffer: urteil === 'verdeckt',
        fehlerN: 0,
        wartetSeit: null,
        warSichtbar: this.haken.sichtbar(el),
        naechste: sofort ? Number.NEGATIVE_INFINITY : jetzt + LEINWAND_BEOBACHTUNG_MS,
        spiel: 0,
        leerAb: jetzt,
        nichtVor: 0,
        takt: 0,
        taktSpiel: 0,
      },
      sofort,
    );
  }

  private fuegeEin(e: Eintrag, sofort: boolean): void {
    const erst = this.eintraege.size === 0;
    let neueWurzel = false;
    try {
      for (const w of this.u.wurzeln(e.el)) {
        if (!this.wurzelnBekannt.has(w)) {
          this.wurzelnBekannt.add(w);
          neueWurzel = true;
        }
      }
    } catch {
      // egal
    }
    this.eintraege.set(e.el, e);
    if (erst) this.starte();
    else if (neueWurzel) this.registriereWecker();
    if (sofort) this.fordere();
    this.meldeZaehler();
  }

  // Meldet eine Leinwand ab (Urteil verworfen oder ersetzt, Leinwand aufgeraeumt). Ohne angemeldete Leinwaende ruht alles.
  vergiss(el: Element): void {
    if (!this.eintraege.delete(el)) return;
    this.meldeZaehler();
    if (!this.eintraege.size) this.stoppe();
  }

  // Pause, Ausnahme, Abbau: alles trennen. Ein spaeteres `melde` startet neu.
  stoppe(): void {
    const hatte = this.eintraege.size > 0;
    this.eintraege.clear();
    this.wurzelnBekannt.clear();
    try {
      this.beob?.disconnect();
    } catch {
      // egal
    }
    this.beob = null;
    this.ankerEl = null;
    try {
      this.zeitgeberAb?.();
    } catch {
      // egal
    }
    this.zeitgeberAb = null;
    try {
      this.weckerAb?.();
    } catch {
      // egal
    }
    this.weckerAb = null;
    try {
      this.sichtAb?.();
    } catch {
      // egal
    }
    this.sichtAb = null;
    if (this.bildH !== null) {
      try {
        this.u.bildAb(this.bildH);
      } catch {
        // egal
      }
    }
    this.bildH = null;
    this.angefordert = false;
    if (hatte) this.meldeZaehler();
  }

  // Gibt es eine angemeldete Leinwand, die beim letzten Durchgang nicht sichtbar war (auch eine leere)?
  private hatUnsichtbare(): boolean {
    for (const e of this.eintraege.values()) if (!e.warSichtbar) return true;
    return false;
  }

  // Rollen oder Aenderung des Layouts (Horcher am Dokument, Anlass und Bild des Lageweckers): gibt es eine Leinwand, die beim letzten Durchgang
  // nicht sichtbar war, wird fuer dieses Bild ein Durchgang angefordert (rAF aus dem Ereignis laeuft im selben Bild, dann der Rueckruf nach dem
  // Layout). Dort wird genau, was jetzt sichtbar und vorher nicht sichtbar war, sofort beprobt. Ohne solche Leinwaende kostet das nur diesen Vergleich.
  sichtWechsel(): void {
    if (this.hatUnsichtbare()) this.fordere();
  }

  // Die Leinwand ist (wieder) sichtbar geworden: der naechste Durchgang gilt sofort, im naechsten Rueckruf nach dem Layout.
  sichtbarWurde(el: Element): void {
    const e = this.eintraege.get(el);
    if (!e) return;
    e.naechste = Number.NEGATIVE_INFINITY;
    e.spiel = 0;
    e.takt = Math.min(e.takt, this.u.jetzt());
    this.fordere();
  }

  // Ergebnis einer Pruefung. Gilt nur mit der Marke der laufenden Pruefung dieser Leinwand: wurde sie inzwischen abgemeldet, neu angemeldet
  // oder neu geprueft, ist das Ergebnis ueberholt und wird verworfen.
  ergebnis(el: Element, marke: number, r: LeinwandErgebnis): void {
    const e = this.eintraege.get(el);
    if (!e || !e.laeuft || e.marke !== marke) return;
    e.laeuft = false;
    const jetzt = this.u.jetzt();
    if (r === 'unlesbar') {
      this.haken.unlesbar(el);
      this.eintraege.delete(el);
      this.meldeZaehler();
      if (!this.eintraege.size) this.stoppe();
      return;
    }
    if (r === 'treffer') e.hatTreffer = true;
    if (e.pruefLaufend) {
      // Ein leeres Bild ist kein Ergebnis: wie ein Fehler (verdeckt, keine Folge sauberer Pruefungen).
      e.hys = entscheideHysterese(e.hys, r === 'treffer' ? 'treffer' : r === 'sauber' ? 'sauber' : 'fehler', this.g.freiNach);
      this.zeige(e, e.hys.soll);
      e.unsicher = false;
      if (r === 'treffer') e.freigabe = FREIGABE_TREFFER;
      else if (e.hys.soll === 'frei') e.freigabe = FREIGABE_FREI;
      if (r === 'treffer' || r === 'sauber') e.fehlerN = 0;
    } else if (r === 'fehler' || r === 'leer') {
      this.ohneErgebnis(e, jetzt, r === 'fehler');
    } else {
      const f = entscheideFreigabe(e.freigabe, r);
      e.freigabe = f.stand;
      this.zeige(e, f.soll);
      e.unsicher = false;
      e.fehlerN = 0;
      e.hys = { soll: e.verdikt, sauber: 0 };
      // Mitten in der sauberen Folge: die naechste Pruefung folgt ohne neue Aenderung (das Budget bestimmt den Abstand).
      if (folgt(e)) {
        e.naechste = jetzt;
        e.spiel = 0;
      }
    }
    if (e.phase === 'leer' && !e.unsicher) {
      e.phase = 'beobachtet';
      e.stand = neuerBeobStand(e.pruefProbe ?? []);
      e.naechste = folgt(e) ? jetzt : jetzt + LEINWAND_BEOBACHTUNG_MS;
      e.spiel = folgt(e) ? 0 : LEINWAND_TAKT_SPIEL_MS;
    }
    this.meldeZaehler();
  }

  // Die Pruefung brachte kein Ergebnis (Fehler, Erkenner nicht erreichbar, Frist, leeres Bild). Neuer Inhalt, der nie geprueft wurde, darf nicht frei
  // stehen: eine freie Leinwand wird vorlaeufig verdeckt (bleibt es, bis ein Ergebnis kommt). Die Pruefung wird wiederholt: nach 1 s, 2 s, 4 s, dann
  // alle 8 s (`zaehle`); ein leeres Bild wiederholt im Takt der Stichproben.
  private ohneErgebnis(e: Eintrag, jetzt: number, zaehle: boolean): void {
    this.verdeckeFrei(e);
    e.unsicher = true;
    e.naechste = jetzt + (zaehle ? fehlerAbstand(e.fehlerN++) : LEINWAND_PROBE_MS);
    e.spiel = zaehle ? 0 : LEINWAND_TAKT_SPIEL_MS; // Fehlerabstand ist eine Frist; ein leeres Bild wiederholt im Takt der Stichproben
  }

  private verdeckeFrei(e: Eintrag): void {
    if (e.verdikt !== 'frei') return;
    this.haken.verdecke(e.el);
    e.vorlaeufig = true;
    e.verdikt = 'verdeckt';
  }

  // ---------- Antrieb ----------

  // Beobachtet wird erst im naechsten rAF (`fordere`), nie hier: der Aufruf kann in einem Rueckruf eines ResizeObserver der Seite stehen.
  private starte(): void {
    try {
      this.beob = this.u.beobachter(this.beiGroesse);
    } catch {
      this.beob = null;
    }
    try {
      this.ankerEl = this.u.anker();
    } catch {
      this.ankerEl = null;
    }
    this.zeitgeberAb = this.u.intervall(this.beiTakt, LEINWAND_PROBE_MS);
    try {
      this.sichtAb = this.u.beiSichtbar(this.beiSichtbar);
    } catch {
      this.sichtAb = null;
    }
    this.registriereWecker();
    this.fordere();
  }

  // Der Wecker bekommt bei jeder neuen Schattenwurzel ein neues Abonnement (erst anmelden, dann das alte loesen, damit er dazwischen nicht abbaut).
  private registriereWecker(): void {
    const alt = this.weckerAb;
    const abo: Abonnent = {
      lebt: () => this.eintraege.size > 0 && this.haken.lebt(),
      jeBild: () => this.beiWeckerBild(),
      beiAnlass: () => this.sichtWechsel(),
    };
    try {
      this.weckerAb = this.u.wecker().melde(abo, [...this.wurzelnBekannt]);
    } catch {
      this.weckerAb = null;
    }
    try {
      alt?.();
    } catch {
      // egal
    }
  }

  // Je Bild, solange der Wecker wach ist (im rAF): gibt es eine Leinwand ausserhalb, holt sich der Waechter gleich hier den Rueckruf nach dem Layout.
  private beiWeckerBild(): void {
    if (this.angefordert || !this.hatUnsichtbare()) return;
    this.angefordert = true;
    this.angefordertMs = this.u.jetzt();
    this.loeseNachLayout();
  }

  // Das Dokument wird sichtbar: alle angemeldeten Leinwaende sind sofort dran.
  private readonly beiSichtbar = (): void => {
    if (!this.eintraege.size) return;
    const jetzt = this.u.jetzt();
    for (const e of this.eintraege.values()) {
      e.naechste = Number.NEGATIVE_INFINITY;
      e.spiel = 0;
      e.takt = Math.min(e.takt, jetzt);
    }
    this.fordere();
  };

  private readonly beiTakt = (): void => {
    if (!this.eintraege.size || this.u.verborgen()) return;
    const jetzt = this.u.jetzt();
    if (this.angefordert && jetzt - this.angefordertMs >= LEINWAND_VERLOREN_MS) {
      // Der Rueckruf nach dem Layout blieb aus (der Anker hat keinen Kasten): direkt pruefen.
      this.angefordert = false;
      this.bildH = null;
      this.durchgang();
      return;
    }
    if (this.irgendwoFaellig(jetzt)) this.fordere();
  };

  private readonly beiGroesse = (): void => {
    this.angefordert = false;
    this.durchgang();
  };

  // Hoechstens eine Anforderung zugleich: rAF, dort unobserve und observe des Ankers loest den Rueckruf nach dem Layout desselben Bildes aus.
  private fordere(): void {
    if (this.angefordert || !this.eintraege.size) return;
    this.angefordert = true;
    this.angefordertMs = this.u.jetzt();
    try {
      this.bildH = this.u.bild(() => {
        this.bildH = null;
        this.loeseNachLayout();
      });
    } catch {
      this.angefordert = false;
    }
  }

  // Im rAF: den Anker neu beobachten (der erste Aufruf beobachtet ihn erstmals). Ohne Beobachter oder Anker wird direkt geprueft.
  private loeseNachLayout(): void {
    const ziel = this.ankerEl?.isConnected ? this.ankerEl : null;
    if (!this.beob || !ziel) {
      this.angefordert = false;
      this.durchgang();
      return;
    }
    try {
      this.beob.unobserve(ziel);
      this.beob.observe(ziel);
    } catch {
      this.angefordert = false;
      this.durchgang();
    }
  }

  private durchgang(): void {
    if (!this.eintraege.size || this.u.verborgen()) return;
    this.durchgaenge++;
    const jetzt = this.u.jetzt();
    for (const e of [...this.eintraege.values()]) {
      if (this.eintraege.get(e.el) !== e) continue;
      if (e.laeuft && jetzt - e.startMs >= LEINWAND_PRUEF_MAX_MS) {
        // Gurt: die Pruefung hat nie geantwortet. Wie ein Fehler (eine freie Leinwand wird vorlaeufig verdeckt); ein spaetes Ergebnis ist mit der
        // neuen Marke ueberholt.
        this.ergebnis(e.el, e.marke, 'fehler');
        e.marke = ++markenNr;
      }
      try {
        this.bearbeite(e, jetzt);
      } catch {
        // eine Leinwand stoert die anderen nicht
      }
      if (this.eintraege.get(e.el) === e) e.warSichtbar = this.haken.sichtbar(e.el);
    }
    this.meldeZaehler();
    if (!this.eintraege.size) return this.stoppe();
    if (this.eintraege.size && this.brauchtJedesBild(jetzt)) this.fordere();
  }

  // ---------- je Leinwand ----------

  // Ist die Leinwand dran? Ohne Probe zu lesen (nur Uhr und Sichtbarkeit). Eine Leinwand ohne Kasten oder ausserhalb des erweiterten Sichtbereichs
  // wird nie beprobt (auch eine leere nicht); sie kommt dran, sobald sie sichtbar wird.
  // `merke` (nur die Frage des Ticks): sieht die Frage die Leinwand ausserhalb (haengt nicht oder nicht sichtbar), gilt sie ab da als "war nicht
  // sichtbar", ohne zusaetzliche Messung. Sonst bliebe der Merker bei einer einzigen weggerollten Leinwand wahr (kein Durchgang mehr), das Hinrollen
  // fordere nichts an und der Treffer stuende mindestens ein Bild offen. Steigt die Frage vorher aus (`laeuft`, `nichtVor`), wird nichts gemerkt:
  // dort bleibt der alte Merker bis zum naechsten Tick ohne diese Ausstiege (die Pruefung endet oder die Wartezeit laeuft ab); ein Fenster bleibt also
  // nur, wenn die Leinwand waehrend einer Pruefung oder Wartezeit hinaus und zurueck rollt. Aus `bearbeite` (merke aus) wirkt nichts anders als vorher.
  private faellig(e: Eintrag, jetzt: number, merke = false): boolean {
    if (e.laeuft || jetzt < e.nichtVor) return false;
    if (!this.haken.haengt(e.el) || !this.haken.sichtbar(e.el)) {
      if (merke) e.warSichtbar = false;
      return false;
    }
    if (!e.warSichtbar) return true; // gerade sichtbar geworden: sofort, unabhaengig vom Takt
    if (e.phase === 'leer') return jetzt >= e.naechste - e.spiel;
    const st = e.stand!;
    if (st.laufend) return jetzt >= e.takt - e.taktSpiel;
    if (e.unsicher || folgt(e)) return jetzt >= e.naechste - e.spiel;
    if (st.fluechtig) return true;
    return jetzt >= e.naechste - e.spiel;
  }

  // Auch eine Pruefung, die ihre Frist ueberschritten hat, macht einen Durchgang noetig (dort greift der Gurt); sonst bliebe sie bei einer einzigen
  // angemeldeten Leinwand fuer immer haengen.
  private irgendwoFaellig(jetzt: number): boolean {
    for (const e of this.eintraege.values()) {
      if (this.faellig(e, jetzt, true)) return true;
      if (e.laeuft && jetzt - e.startMs >= LEINWAND_PRUEF_MAX_MS) return true;
    }
    return false;
  }

  // Muss im naechsten Bild wieder ein Durchgang laufen? Fluechtig (hoechstens LEINWAND_FLUECHTIG_ENDE_MS lang) und laufend (bis zum ersten nicht
  // leeren Bild nach dem Takt), solange sichtbar.
  private brauchtJedesBild(jetzt: number): boolean {
    for (const e of this.eintraege.values()) {
      if (e.laeuft || jetzt < e.nichtVor || !this.haken.haengt(e.el)) continue;
      if (e.phase === 'leer') continue;
      if (!this.haken.sichtbar(e.el)) continue;
      const st = e.stand!;
      if (st.laufend) {
        if (jetzt >= e.takt - e.taktSpiel) return true;
      } else if (st.fluechtig && !e.unsicher && !folgt(e)) return true;
    }
    return false;
  }

  private lies(e: Eintrag): Stichprobe | null {
    this.proben++;
    return this.haken.stichprobe(e.el);
  }

  private bearbeite(e: Eintrag, jetzt: number): void {
    if (!this.faellig(e, jetzt)) return;
    const el = e.el;
    const b = this.lies(e);
    if (b === null) {
      this.haken.unlesbar(el);
      this.eintraege.delete(el);
      return;
    }
    if (e.phase === 'leer') {
      e.naechste = jetzt + leerAbstand(jetzt - e.leerAb);
      e.spiel = LEINWAND_TAKT_SPIEL_MS;
      if (probeLeer(b)) return;
      this.starteDurchgang(e, b, false, false);
      return;
    }
    const alt = e.stand!;
    const d = entscheideBeobachtung(alt, b, jetzt, { ruheMs: LEINWAND_RUHE_MS, laufendN: LEINWAND_LAUFEND_N, fluechtigEndeMs: LEINWAND_FLUECHTIG_ENDE_MS });
    e.stand = d.stand;
    if (alt.ende !== 'leer' && d.stand.ende === 'leer') {
      // Jeder Uebergang in "liest nur noch leer" (Ende von fluechtig nach 3 s nur leer, auch das spaete nach einem Ende 'normal'): der Inhalt ist nicht mehr lesbar, also nicht mehr geprueft. Eine freie Leinwand wird vorlaeufig verdeckt
      // und bleibt es, bis wieder Inhalt lesbar und eine saubere Pruefung da ist (die naechste nicht leere Stichprobe prueft, auch wenn sie gleich ist).
      this.verdeckeFrei(e);
      e.unsicher = true;
    }
    if (probeLeer(b)) {
      e.naechste = jetzt + beobAbstand(d.stand, jetzt);
      e.spiel = LEINWAND_TAKT_SPIEL_MS;
      return; // leer: das Urteil bleibt (laufend: der Takt bleibt faellig und zieht im naechsten Bild nach)
    }
    if (d.stand.laufend) {
      if (!alt.laufend) e.hys = { soll: e.verdikt, sauber: 0 };
      const ruhig = d.gleich && alt.laufend && e.hys.soll === 'frei' && e.verdikt === 'frei' && !e.unsicher;
      e.takt = jetzt + Math.max(LEINWAND_PROBE_MS, this.g.taktMs - LEINWAND_LAUFEND_VORHALT_MS);
      e.taktSpiel = LEINWAND_TAKT_SPIEL_MS;
      if (ruhig) return;
      this.starteDurchgang(e, b, e.hatTreffer && !d.gleich, true);
      return;
    }
    e.naechste = jetzt + beobAbstand(d.stand, jetzt);
    e.spiel = LEINWAND_TAKT_SPIEL_MS;
    if (alt.laufend && e.verdikt === 'verdeckt') e.unsicher = true; // laufend endete unter einem Verdeckt: der Inhalt wird einmal frisch beurteilt
    if (e.unsicher) return void this.starteDurchgang(e, b, false, false);
    if (d.aktion === 'pruefe') this.starteDurchgang(e, b, d.vorlaeufig || e.hatTreffer, false);
    else if (folgt(e)) this.starteDurchgang(e, b, false, false); // mitten in der sauberen Folge nach einem Treffer
  }

  // Beginnt eine Pruefung. Das vorlaeufige Verdecken geschieht sofort (vor dem Budget); ohne Budget wartet die Pruefung. Wartet neuer Inhalt einer
  // freien Leinwand laenger als LEINWAND_WARTE_MAX_MS auf seine Pruefung, wird sie bis dahin vorlaeufig verdeckt.
  private starteDurchgang(e: Eintrag, bytes: Stichprobe, vorlaeufig: boolean, laufend: boolean): void {
    if (e.stand) e.stand = { ...e.stand, probe: bytes };
    if (vorlaeufig && !e.vorlaeufig) {
      this.haken.verdecke(e.el);
      e.vorlaeufig = true;
      e.verdikt = 'verdeckt';
    }
    const jetzt = this.u.jetzt();
    const w = Math.max(this.haken.budget.wartezeit(jetzt), this.eigenBudget.wartezeit(jetzt));
    if (w > 0) {
      if (e.wartetSeit === null) e.wartetSeit = jetzt;
      const rest = LEINWAND_WARTE_MAX_MS - (jetzt - e.wartetSeit);
      if (rest <= 0) this.verdeckeFrei(e);
      // Eine freie Leinwand wacht genau zur Frist wieder auf (dann wird sie verdeckt), sonst nach der Wartezeit.
      const bis = jetzt + (e.verdikt === 'frei' && rest > 0 ? Math.min(w, rest) : w);
      e.nichtVor = bis;
      if (laufend) {
        e.takt = bis;
        e.taktSpiel = 0;
        // Der neue Inhalt wartet ungeprueft auf das Budget. Bleibt er danach stehen, ist die naechste Stichprobe gleich: ohne diesen Merker gaelte die
        // freie laufende Leinwand als ruhig (keine Pruefung) und der nie gepruefte Inhalt bliebe frei.
        e.unsicher = true;
      } else {
        e.unsicher = true;
        e.naechste = bis;
        e.spiel = 0;
      }
      return;
    }
    this.haken.budget.nimm(jetzt);
    this.eigenBudget.nimm(jetzt);
    this.neu++;
    e.laeuft = true;
    e.pruefLaufend = laufend;
    e.pruefProbe = bytes;
    e.marke = ++markenNr;
    e.startMs = jetzt;
    e.nichtVor = 0;
    e.wartetSeit = null;
    try {
      this.haken.pruefe(e.el, e.marke);
    } catch {
      this.ergebnis(e.el, e.marke, 'fehler');
    }
  }

  // Zeigt das Urteil, wenn es sich vom gezeigten unterscheidet oder die Leinwand vorlaeufig verdeckt war.
  private zeige(e: Eintrag, u: LeinwandUrteil): void {
    if (e.verdikt !== u || e.vorlaeufig) this.haken.urteil(e.el, u);
    e.verdikt = u;
    e.vorlaeufig = false;
  }

  private meldeZaehler(): void {
    try {
      this.haken.beiZaehler?.();
    } catch {
      // egal
    }
  }
}
