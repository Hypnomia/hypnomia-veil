// Ansicht der Leerlauf-Spirale (Auftrag L): ein Host mit geschlossener Shadow Root ueber der ganzen Seite, in der obersten Ebene per Popover
// (die Seite kann ihn nicht ueberdecken). Zwei Gestalten: die Spirale (Leinwand mit Mias Satz) und die ruhige Warnkarte ohne Bewegung.
// Texte nur ueber textContent. Klicks und Tasten auf der eigenen Oberflaeche erreichen die Seite nicht (Host-Hoerer, Tasten ueber den
// Tastenschutz in src/riegel/tastatur.ts).
import type { Drehung } from './logik';
import { SpiralenZeichner, type Bildstand } from './zeichne';
import { HOST_MARKE, testSpirale } from './testspur';
import { TESTHAKEN } from '../schleier/konstanten';
import { ROSE_WURZEL, roseFest } from '../schleier/rose-wurzel';
import { ladeSchichtSchriften } from '../schleier/rose-schrift';
import { eigeneWurzel } from '../schleier/eigene';

export const WARN_TEXT = 'Before my spiral and flash words: not for you if you have photosensitive epilepsy or are prone to seizures.';
export const WARN_OK = 'I understand';
export const WARN_NEIN = 'No spiral for me';

const CSS = roseFest(`
:host { all: initial; }
${ROSE_WURZEL}
* { box-sizing: border-box; }
/* Gestalt "Rose" (E9e): die Spirale deckt wie bisher (deckendes Schleier-Schwarz); die Warnkarte ist eine schwebende Karte ohne Bewegung. */
.huelle { position: fixed; inset: 0; background: var(--v-f-schleier-schwarz); opacity: 0; overflow: hidden; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.satz { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: min(80vw, 560px); margin: 0; padding: var(--v-ab-16) var(--v-ab-24);
  text-align: center; color: var(--v-f-flaeche); background: color-mix(in srgb, var(--v-f-schleier-schwarz) 72%, transparent); border: var(--v-strich) solid var(--v-f-schleier-wort);
  border-radius: var(--v-ecke-flaeche); font: var(--v-gw-text) clamp(18px, 3vw, 28px)/1.3 var(--v-fam-titel); outline: none; }
.fang { position: fixed; inset: 0; background: transparent; display: flex; align-items: center; justify-content: center; padding: var(--v-ab-16); }
.karte { width: 100%; max-width: 440px; padding: var(--v-ab-24); background: var(--v-f-flaeche); color: var(--v-f-text);
  border: var(--v-strich) solid var(--v-f-linie-steuer); border-radius: var(--v-ecke-flaeche); box-shadow: var(--v-schatten-vorschau); outline: none;
  font: var(--v-gw-text) var(--v-g-16)/var(--v-z-16) var(--v-fam-text); }
.marke { display: flex; align-items: center; gap: var(--v-ab-8); font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); letter-spacing: 0.14em; color: var(--v-f-akzent-tief); margin: 0 0 var(--v-ab-12); }
.text { margin: 0 0 var(--v-ab-16); }
.knoepfe { display: flex; flex-wrap: wrap; gap: var(--v-ab-8); }
button { font: var(--v-gw-stark) var(--v-g-16)/1 var(--v-fam-text); color: var(--v-f-text); background: var(--v-f-flaeche); border: var(--v-strich) solid var(--v-f-linie-steuer);
  border-radius: var(--v-ecke-steuer); padding: 0 var(--v-ab-24); min-height: var(--v-ziel-haupt); cursor: pointer; transition: background var(--v-dauer) var(--v-kurve); }
button:hover { background: var(--v-f-puder-zart); }
button:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }
/* UX-Pruefung 8b Nr. 2: bei der Anfallswarnung stehen Zustimmen und Ablehnen gleich stark nebeneinander. */
.knoepfe button { flex: 1 1 140px; }
`);

// Nur Testbau: gemessene Farbe und Sichtbarkeit der deckenden Huelle (Waechter gegen feindliche Seitenregeln auf die Werte der Rose).
const HUELLE_ABBILD: string = TESTHAKEN ? 'data-veil-spirale-huelle' : '';
function schreibeHuelle(huelle: HTMLElement): void {
  if (!TESTHAKEN || !testSpirale()) return;
  const st = getComputedStyle(huelle);
  try {
    document.documentElement.setAttribute(HUELLE_ABBILD, JSON.stringify({ farbe: st.backgroundColor, deckkraft: st.opacity, sichtbar: st.visibility, anzeige: st.display }));
  } catch {
    // Dokument weg
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
};


export class LeerlaufAnsicht {
  readonly host: HTMLDivElement;
  private readonly wurzel: ShadowRoot;
  private huelle: HTMLDivElement | null = null;
  private zeichner: SpiralenZeichner | null = null;
  private fokusZiel: HTMLElement | null = null;
  private vorherFokus: Element | null = null;
  satz = '';
  knoepfe: { ja: HTMLButtonElement; nein: HTMLButtonElement } | null = null;
  private karte: HTMLDivElement | null = null;

  constructor() {
    const host = document.createElement('div');
    host.setAttribute('popover', 'manual');
    if (HOST_MARKE) host.setAttribute(HOST_MARKE, '');
    this.wurzel = eigeneWurzel(host);
    void ladeSchichtSchriften();
    const stil = el('style');
    stil.textContent = CSS;
    this.wurzel.append(stil);
    this.host = host;
    this.legeLage();
  }

  // Inline und wichtig: schlaegt Seitenregeln auf Popover, div und *.
  private legeLage(): void {
    const s = this.host.style;
    const setze = (k: string, v: string) => s.setProperty(k, v, 'important');
    setze('all', 'initial');
    setze('position', 'fixed');
    setze('inset', '0');
    setze('width', '100vw');
    setze('height', '100vh');
    setze('max-width', 'none');
    setze('max-height', 'none');
    setze('margin', '0');
    setze('padding', '0');
    setze('border', '0');
    setze('overflow', 'hidden');
    setze('display', 'block');
    setze('visibility', 'visible');
    setze('opacity', '1');
    setze('pointer-events', 'auto');
    setze('zoom', '1');
    setze('background', 'transparent');
    setze('z-index', '2147483647');
  }

  private haengeEin(): void {
    this.vorherFokus = document.activeElement;
    const wurzel = document.documentElement;
    if (!this.host.isConnected) wurzel.append(this.host);
    try {
      if (typeof this.host.showPopover === 'function' && !this.host.matches(':popover-open')) this.host.showPopover();
    } catch {
      // ohne Popover bleibt die feste Lage mit hohem z-index
    }
    try {
      this.fokusZiel?.focus({ preventScroll: true });
    } catch {
      // egal
    }
  }

  // Die Spirale mit Mias Satz. Beginnt unsichtbar (Deckkraft 0) und blendet ueber den Zeichner ein.
  zeigeSpirale(satz: string, dreh: Drehung, beiBild: (s: Bildstand) => void): void {
    this.satz = satz;
    const huelle = el('div', 'huelle');
    const leinwand = el('canvas');
    leinwand.setAttribute('aria-hidden', 'true');
    const text = el('p', 'satz', satz);
    text.tabIndex = -1;
    this.fokusZiel = text;
    huelle.append(leinwand, text);
    this.wurzel.append(huelle);
    this.huelle = huelle;
    this.zeichner = new SpiralenZeichner(leinwand, dreh, (s) => {
      huelle.style.opacity = String(s.deckkraft);
      schreibeHuelle(huelle);
      beiBild(s);
    });
    this.haengeEin();
    this.zeichner.starte();
  }

  get aufloesung(): { breite: number; hoehe: number } | null {
    return this.zeichner?.aufloesung ?? null;
  }

  stand(): Bildstand | null {
    return this.zeichner?.stand() ?? null;
  }

  // Die ruhige Warnkarte: keine Bewegung, durchsichtiger Fang ueber der Seite. Klicks und Tasten wertet spirale.ts aus (frueher Schutz-Horcher
  // am Fenster, siehe dort); hier gibt es nur die Lage-Abfrage (`trifft`) und die Fokus-Fuehrung.
  zeigeWarnung(): void {
    const fang = el('div', 'fang');
    const karte = el('div', 'karte');
    karte.tabIndex = -1;
    karte.setAttribute('role', 'dialog');
    karte.setAttribute('aria-label', 'Mia');
    const ja = el('button', 'ja', WARN_OK);
    ja.type = 'button';
    const nein = el('button', undefined, WARN_NEIN);
    nein.type = 'button';
    const reihe = el('div', 'knoepfe');
    reihe.append(ja, nein);
    karte.append(el('p', 'marke', 'HYPNOMIA VEIL'), el('p', 'text', WARN_TEXT), reihe);
    fang.append(karte);
    this.wurzel.append(fang);
    this.knoepfe = { ja, nein };
    this.karte = karte;
    this.fokusZiel = karte;
    this.haengeEin();
  }

  // Was liegt an dieser Stelle (Fensterkoordinaten)? Knopf, Karte oder daneben.
  trifft(x: number, y: number): 'ja' | 'nein' | 'karte' | 'daneben' {
    const innen = (e: Element | null | undefined): boolean => {
      if (!e) return false;
      const b = e.getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    };
    if (innen(this.knoepfe?.ja)) return 'ja';
    if (innen(this.knoepfe?.nein)) return 'nein';
    return innen(this.karte) ? 'karte' : 'daneben';
  }

  // Welcher Knopf hat den Fokus (fuer Enter und Leertaste)?
  aktiverKnopf(): 'ja' | 'nein' | null {
    const a = this.wurzel.activeElement;
    if (a && a === this.knoepfe?.ja) return 'ja';
    if (a && a === this.knoepfe?.nein) return 'nein';
    return null;
  }

  // Tab bleibt auf der Karte: Karte, Ja, Nein, Karte ...
  fokusWeiter(rueckwaerts: boolean): void {
    const reihe: HTMLElement[] = this.karte && this.knoepfe ? [this.karte, this.knoepfe.ja, this.knoepfe.nein] : [];
    if (reihe.length === 0) return;
    const jetzt = reihe.findIndex((e) => e === this.wurzel.activeElement);
    const neu = (jetzt + (rueckwaerts ? -1 : 1) + reihe.length) % reihe.length;
    try {
      reihe[neu]!.focus({ preventScroll: true });
    } catch {
      // egal
    }
  }

  rect(e: Element | null | undefined): { x: number; y: number; w: number; h: number } | null {
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
  }

  knopfRechtecke(): { ja: ReturnType<LeerlaufAnsicht['rect']>; nein: ReturnType<LeerlaufAnsicht['rect']> } | null {
    return this.knoepfe ? { ja: this.rect(this.knoepfe.ja), nein: this.rect(this.knoepfe.nein) } : null;
  }

  // Sofort weg (ein einziger Wechsel, kein Ausblenden). Fokus zurueck auf das, was ihn vorher hatte.
  entferne(): void {
    this.zeichner?.stoppe();
    this.zeichner = null;
    try {
      if (this.host.matches(':popover-open')) this.host.hidePopover();
    } catch {
      // egal
    }
    this.host.remove();
    const f = this.vorherFokus;
    this.vorherFokus = null;
    try {
      if (f instanceof HTMLElement && f.isConnected && f !== document.body) f.focus({ preventScroll: true });
    } catch {
      // egal
    }
  }
}
