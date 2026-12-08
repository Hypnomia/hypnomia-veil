// Kleines Etikett auf einem Video, das ganz verdeckt bleibt, obwohl "Only the naughty bits" gewaehlt ist (Bauplan Video-Zonen, Rueckfall).
// Es sagt, warum: Mia kann in dieses Video nicht hineinsehen (fremde Quelle, geschuetzte Wiedergabe) oder es ist zu knifflig fuer die Zonen-Leinwand.
// Aufbau wie das Etikett des Standbilds (src/player/standbild.ts): `pointer-events: none`, geschlossene Wurzel, Stile ueber CSSOM (eine strenge
// Seiten-CSP sperrt nur style-Attribute und -Elemente). Anders als dort steht der Host am Ende von html, nicht neben dem Video: das DOM der Seite
// (Kinder, Geschwister, :empty, :last-child) bleibt unberuehrt, wie bei Mias Meldungen und der Werbung. Die Lage folgt dem Video im Takt.

import { ROSE_HELL } from '../oberflaeche/design/werte';
import { ladeSchichtSchriften } from './rose-schrift';
import { baueMarke } from './rose-marke';
import { ROSE_WURZEL, SCHICHT_SANS, SCHICHT_SERIF } from './rose-wurzel';
import { eigeneWurzel } from './eigene';
import { istFestPositioniert, legeAufRechteck } from './lage';
import { TESTHAKEN } from './konstanten';
import { testhakenAktiv } from './status';
import type { EignungsGrund } from './video-zonen';

// Texte des Etiketts (Oberflaeche Englisch, Stimme von Mia; der Texter schaerft sie).
export const ETIKETT_UNLESBAR = 'I can’t see inside this one, so all of it stays hidden.';
export const ETIKETT_LANGSAM = 'Too slow to follow closely here. I’m covering the whole video.';
export const ETIKETT_ANDERE = 'One video at a time. I’m keeping this one covered for now.';
export const ETIKETT_KNIFFLIG = 'Too tricky to cover piece by piece, so all of it stays hidden.';

export function etikettTextFuer(grund: EignungsGrund): string | null {
  switch (grund) {
    case 'vorschau':
      return null; // Vorschauen und Anzeigen auf Erwachsenenseiten sind verdeckt, wie es dort immer war: kein Etikett
    case 'einstellung':
      return null; // "The whole video" gewaehlt: kein Etikett, so soll es sein
    case 'klein':
      return null; // kleine Videos (Werbeflaechen, Symbole): ein Etikett waere nur Laerm
    case 'andere':
      return ETIKETT_ANDERE; // ein anderes Video hat die Leinwand (E3a): dieses bleibt ganz verdeckt und sagt es
    case 'unlesbar':
    case 'drm':
      return ETIKETT_UNLESBAR;
    default:
      return ETIKETT_KNIFFLIG;
  }
}

const ATTR_ETIKETT = TESTHAKEN ? 'data-veil-video-etikett' : '';
// Stile adoptierter Blaetter (Standbild und Video-Etikett) tragen keine `:host`-Variablen: eine Seite koennte sie am Host ueberschreiben.
// Darum werden die Werte der Rose beim Bau des Blatts fest eingesetzt: jedes `var(--v-name)` wird aus `ROSE_HELL` aufgeloest.
export function roseAufgeloest(css: string): string {
  return css.replace(/var\(--v-([a-z0-9-]+)\)/g, (treffer: string, name: string) => {
    const wert = ROSE_HELL[name];
    if (wert === undefined) return treffer;
    return wert.replaceAll("'VEIL Serif'", `'${SCHICHT_SERIF}'`).replaceAll("'VEIL Sans'", `'${SCHICHT_SANS}'`);
  });
}

// Die Regeln der Zeichen und des Marken-Felds aus `ROSE_WURZEL` (ab `.v-ikon`), fest aufgeloest.
const ROSE_ZEICHEN: string = roseAufgeloest(ROSE_WURZEL.slice(ROSE_WURZEL.indexOf('.v-ikon')));

/** Stil des Etiketts mit Marke (Standbild und Video): `abstand` in px vom Rand, Container-Regel unter 240 px wortgleich. */
export function etikettStil(abstand: number): string {
  return (
    roseAufgeloest(
      '.h{position:absolute;inset:0;container-type:size;pointer-events:none}' +
        `.e{position:absolute;left:${abstand}px;top:${abstand}px;display:flex;align-items:center;gap:var(--v-ab-8);max-width:calc(100% - ${abstand * 2}px);box-sizing:border-box;padding:var(--v-ab-4) var(--v-ab-12) var(--v-ab-4) var(--v-ab-4);border-radius:var(--v-ecke-steuer);border:var(--v-strich) solid var(--v-f-linie-steuer);background:var(--v-f-flaeche);color:var(--v-f-text);font:var(--v-gw-stark) var(--v-g-12)/var(--v-z-12) var(--v-fam-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`,
    ) +
    ROSE_ZEICHEN +
    '@container (max-width:239px){.e{display:none}}'
  );
}

const STIL = etikettStil(8);

interface Eintrag {
  host: HTMLElement;
  text: HTMLElement;
  beob: ResizeObserver | null;
  aktuell: string;
}

export class VideoEtikett {
  private readonly eintraege = new Map<HTMLVideoElement, Eintrag>();
  private takt: ReturnType<typeof setInterval> | null = null;
  private readonly testAn = TESTHAKEN && testhakenAktiv();

  // Zeigt das Etikett mit diesem Text oder nimmt es weg (text null).
  setze(el: HTMLVideoElement, text: string | null): void {
    if (!text || !el.isConnected) return this.entferne(el);
    let e = this.eintraege.get(el);
    if (!e) {
      const neu = this.baue(el, text);
      if (!neu) return;
      e = neu;
      this.eintraege.set(el, e);
    }
    if (e.aktuell !== text) {
      e.aktuell = text;
      e.text.textContent = text;
    }
    if (e.host.parentNode !== document.documentElement) document.documentElement.append(e.host);
    this.lege(el, e);
    if (this.testAn && ATTR_ETIKETT) el.setAttribute(ATTR_ETIKETT, text);
    this.pflegeTakt();
  }

  entferne(el: HTMLVideoElement): void {
    const e = this.eintraege.get(el);
    if (!e) return;
    this.eintraege.delete(el);
    try {
      e.beob?.disconnect();
    } catch {
      // egal
    }
    e.host.remove();
    if (ATTR_ETIKETT) el.removeAttribute(ATTR_ETIKETT);
    this.pflegeTakt();
  }

  alleWeg(): void {
    for (const el of [...this.eintraege.keys()]) this.entferne(el);
  }

  hat(el: HTMLVideoElement): boolean {
    return this.eintraege.has(el);
  }

  private baue(el: HTMLVideoElement, text: string): Eintrag | null {
    const host = document.createElement('div');
    const s = host.style;
    for (const [n, w] of [
      ['all', 'initial'],
      ['position', 'absolute'],
      ['display', 'block'],
      ['margin', '0'],
      ['padding', '0'],
      ['border', '0'],
      ['overflow', 'hidden'],
      ['pointer-events', 'none'],
      ['visibility', 'visible'],
      ['opacity', '1'],
      ['box-sizing', 'border-box'],
      ['left', '0'],
      ['top', '0'],
      ['z-index', '2147483000'],
    ] as const) s.setProperty(n, w, 'important');
    const wurzel = eigeneWurzel(host);
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(STIL);
      wurzel.adoptedStyleSheets = [blatt];
    } catch {
      const stil = document.createElement('style');
      stil.textContent = STIL;
      wurzel.append(stil);
    }
    const huelle = document.createElement('div');
    huelle.className = 'h';
    const etikett = document.createElement('div');
    etikett.className = 'e';
    const t = document.createElement('span');
    t.textContent = text;
    etikett.append(baueMarke(true), t);
    huelle.append(etikett);
    wurzel.append(huelle);
    void ladeSchichtSchriften();
    document.documentElement.append(host);
    const e: Eintrag = { host, text: t, beob: null, aktuell: text };
    try {
      e.beob = new ResizeObserver(() => this.lege(el, e));
      e.beob.observe(el);
    } catch {
      e.beob = null;
    }
    return e;
  }

  private lege(el: HTMLVideoElement, e: Eintrag): void {
    if (!el.isConnected) return;
    const t = el.getBoundingClientRect();
    if (!(t.width > 0 && t.height > 0)) return;
    legeAufRechteck(e.host, t, istFestPositioniert(el));
  }

  private pflegeTakt(): void {
    if (this.eintraege.size && !this.takt) {
      this.takt = setInterval(() => {
        if (document.hidden) return;
        for (const [el, e] of this.eintraege) {
          if (!el.isConnected) {
            this.entferne(el);
            continue;
          }
          this.lege(el, e);
        }
      }, 400);
    } else if (!this.eintraege.size && this.takt) {
      clearInterval(this.takt);
      this.takt = null;
    }
  }
}
