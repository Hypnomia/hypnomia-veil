// Freilegen (Auftrag F): reine Teile ohne DOM und ohne Imports, damit der Einheitstest sie unter Node laden kann.

// Kleinste Kante einer Flaeche, an der ein Knopf erscheint.
export const FREILEGEN_MIN_KANTE = 80;
// Hoechstens so viele Knoepfe gleichzeitig (die groessten Flaechen zuerst).
export const FREILEGEN_MAX_KNOEPFE = 24;
// Groesse des Knopfs und Abstand zur Ecke der Flaeche in CSS-Pixeln.
export const KNOPF_BREITE = 68;
export const KNOPF_HOEHE = 28;
export const KNOPF_RAND = 4;
// Aufdecken in zwei Schritten (Vertrag F1): Kante des Zeichens fuer den Finger, so lange es nach dem ersten Tipp steht, wie lange es noch nicht
// anklickbar ist, und die Grenzen eines Tipps (Weg in Pixeln, Dauer in Millisekunden).
export const ZEICHEN_KANTE = 48;
export const ZEIGE_MS = 4000;
export const SCHARF_MS = 500;
export const TIPP_WEG_MAX = 12;
export const TIPP_DAUER_MAX_MS = 700;

export interface FlaechenInfo {
  art: string;
  urteil: string | null;
  // Vorschau-Bild der Erwachsenenseiten statt des Seitenbilds (Auftrag E): nie freilegen.
  ersetzt: boolean;
  freigelegt: boolean;
  breite: number;
  hoehe: number;
}

// Darf an dieser Flaeche ein Knopf stehen? Nur zensierte Bilder und Inline-Hintergruende ab 80 px Kante, keine eingesetzten Vorschauen,
// nie Videos und nie `verdeckt`; eine gerade freigelegte Flaeche braucht keinen Knopf.
export function istFreilegbar(f: FlaechenInfo): boolean {
  if (f.art !== 'bild' && f.art !== 'hintergrund') return false;
  if (f.urteil !== 'zensiert' || f.ersetzt || f.freigelegt) return false;
  return f.breite >= FREILEGEN_MIN_KANTE && f.hoehe >= FREILEGEN_MIN_KANTE;
}

export interface Rechteck {
  links: number;
  oben: number;
  rechts: number;
  unten: number;
}

export interface Anwaerter<T> {
  ziel: T;
  rechteck: Rechteck;
}

// Sichtbarer Teil eines Rechtecks im Fenster (null = nichts sichtbar).
export function beschneide(r: Rechteck, fensterBreite: number, fensterHoehe: number): Rechteck | null {
  const links = Math.max(0, r.links);
  const oben = Math.max(0, r.oben);
  const rechts = Math.min(fensterBreite, r.rechts);
  const unten = Math.min(fensterHoehe, r.unten);
  return rechts > links && unten > oben ? { links, oben, rechts, unten } : null;
}

// Position des Knopfs (linke obere Ecke): Mitte des sichtbaren Teils, waagerecht und senkrecht. null, wenn der sichtbare Teil den Knopf samt Rand
// nicht fasst (dann scrollt die Seite erst weiter, bevor ein Knopf erscheint). Breite und Hoehe: Wort (Standard) oder Zeichen.
export function knopfPosition(sichtbar: Rechteck, breite = KNOPF_BREITE, hoehe = KNOPF_HOEHE): { x: number; y: number } | null {
  const b = sichtbar.rechts - sichtbar.links;
  const h = sichtbar.unten - sichtbar.oben;
  if (b < breite + 2 * KNOPF_RAND || h < hoehe + 2 * KNOPF_RAND) return null;
  return { x: sichtbar.links + (b - breite) / 2, y: sichtbar.oben + (h - hoehe) / 2 };
}

// Liegt der Punkt im Rechteck? Links und oben gehoeren dazu, rechts und unten nicht.
export function enthaelt(r: Rechteck, x: number, y: number): boolean {
  return x >= r.links && x < r.rechts && y >= r.oben && y < r.unten;
}

// Eintraege, deren sichtbares Rechteck den Punkt enthaelt, die kleinste Flaeche zuerst (bei Gleichstand bleibt die Reihenfolge der Liste).
export function unterZeiger<T>(liste: Anwaerter<T>[], x: number, y: number): Anwaerter<T>[] {
  const flaeche = (r: Rechteck) => (r.rechts - r.links) * (r.unten - r.oben);
  return liste
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => enthaelt(a.rechteck, x, y))
    .sort((p, q) => flaeche(p.a.rechteck) - flaeche(q.a.rechteck) || p.i - q.i)
    .map(({ a }) => a);
}

export interface ZeigerPunkt {
  id: number;
  x: number;
  y: number;
  zeitMs: number;
}

// Ein Tipp: derselbe Zeiger, kurzer Weg, kurze Dauer. Rollen mit dem Finger oder langes Halten ist keiner.
export function istTipp(ab: ZeigerPunkt, auf: ZeigerPunkt): boolean {
  if (ab.id !== auf.id) return false;
  const dauer = auf.zeitMs - ab.zeitMs;
  if (!(dauer >= 0 && dauer <= TIPP_DAUER_MAX_MS)) return false;
  return Math.hypot(auf.x - ab.x, auf.y - ab.y) <= TIPP_WEG_MAX;
}

// Zustand des Zeichens nach dem ersten Tipp: erst sichtbar, aber noch nicht anklickbar, dann scharf, danach weg. Eine Uhr, die rueckwaerts geht, heisst weg.
export function tippStand(seitMs: number, jetztMs: number): 'weg' | 'sichtbar' | 'scharf' {
  const d = jetztMs - seitMs;
  if (!(d >= 0)) return 'weg';
  if (d < SCHARF_MS) return 'sichtbar';
  return d < ZEIGE_MS ? 'scharf' : 'weg';
}

// Auswahl der Knoepfe: nur Flaechen mit mindestens 80 px Kante (ganze Flaeche, nicht der sichtbare Teil), die grossen zuerst, hoechstens `max`.
// Bei gleicher Flaeche gewinnt die weiter oben liegende, danach die weiter links (stabile Reihenfolge, damit Knoepfe beim Scrollen nicht tauschen).
export function waehleKnoepfe<T>(liste: Anwaerter<T>[], max = FREILEGEN_MAX_KNOEPFE): Anwaerter<T>[] {
  const flaeche = (r: Rechteck) => (r.rechts - r.links) * (r.unten - r.oben);
  return liste
    .filter((a) => a.rechteck.rechts - a.rechteck.links >= FREILEGEN_MIN_KANTE && a.rechteck.unten - a.rechteck.oben >= FREILEGEN_MIN_KANTE)
    .sort((a, b) => flaeche(b.rechteck) - flaeche(a.rechteck) || a.rechteck.oben - b.rechteck.oben || a.rechteck.links - b.rechteck.links)
    .slice(0, Math.max(0, max));
}

// Zeitrechnung: Millisekunden bis zum Ende (nie negativ) und ob die Frist abgelaufen ist.
export function restMs(bisMs: number, jetztMs: number): number {
  return Math.max(0, bisMs - jetztMs);
}
export function istAbgelaufen(bisMs: number, jetztMs: number): boolean {
  return jetztMs >= bisMs;
}
// Sekunden fuer Mias Satz (`{{seconds}}`): gerundet, mindestens 1.
export function sekundenFuerSatz(dauerMs: number): number {
  return Math.max(1, Math.round(dauerMs / 1000));
}
