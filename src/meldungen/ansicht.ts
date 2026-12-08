// Ansicht einer Meldung (Auftrag M): ein Host am Ende von `html` (nie Kind von Seitenelementen) mit geschlossener Shadow Root, unten rechts,
// in der obersten Ebene per Popover (die Seite kann ihn nicht ueberdecken). Mini-Chibi links (nur wenn ein Bild da ist), Satz rechts, Knopf zum
// Schliessen. Texte nur per textContent. Die Meldung nimmt nie den Fokus (kein focus()-Aufruf, Popover ohne autofocus).
import { HOST_MARKE, ZEIT_MARKE } from './testspur';
import { ROSE_WURZEL, roseFest } from '../schleier/rose-wurzel';
import { ladeSchichtSchriften } from '../schleier/rose-schrift';
import { eigeneWurzel } from '../schleier/eigene';

export const SCHLIESSEN_LABEL = 'Close note';
export const WENIGER_FRAGE = 'Had enough of my notes?';
export const WENIGER_KNOPF = 'Turn my notes off';
const BREITE = 360;
const RAND = 16;
const EINBLEND_MS = 250;

const CSS = roseFest(`
:host { all: initial; }
${ROSE_WURZEL}
* { box-sizing: border-box; }
/* Gestalt "Rose" (E9e): schwebende Karte mit Mini-Chibi und quadratischem Schliessen-Knopf. Nur Deckkraft blendet ein. */
.karte { position: relative; display: flex; align-items: center; gap: var(--v-ab-12); width: 100%; padding: var(--v-ab-8) var(--v-ab-8) var(--v-ab-8) var(--v-ab-12);
  background: var(--v-f-flaeche); color: var(--v-f-text); border: var(--v-strich) solid var(--v-f-linie-steuer); border-radius: var(--v-ecke-flaeche);
  box-shadow: var(--v-schatten-vorschau); opacity: 0; font: var(--v-gw-text) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); }
.karte::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; border-radius: var(--v-ecke-flaeche) 0 0 var(--v-ecke-flaeche); background: var(--v-f-akzent); }
.karte.sanft { transition: opacity ${EINBLEND_MS}ms ease-out; }
.chibi { flex: none; width: 56px; height: 56px; object-fit: contain; display: block; }
.chibi[hidden] { display: none; }
.satz { flex: 1 1 auto; margin: 0; min-width: 0; overflow-wrap: anywhere; color: var(--v-f-text); font-style: italic; font-weight: var(--v-gw-mittel); }
button { flex: none; align-self: center; font: var(--v-gw-text) var(--v-g-20)/1 var(--v-fam-text); color: var(--v-f-text); background: var(--v-f-flaeche); border: var(--v-strich) solid var(--v-f-linie-steuer);
  border-radius: var(--v-ecke-steuer); width: var(--v-ziel); height: var(--v-ziel); padding: 0; cursor: pointer; transition: background var(--v-dauer) var(--v-kurve); }
button:hover { background: var(--v-f-puder-zart); }
.spalte { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: var(--v-ab-8); }
.weniger { display: flex; flex-wrap: wrap; align-items: center; gap: var(--v-ab-8); font: var(--v-gw-text) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); color: var(--v-f-text-leise); }
.weniger button { width: auto; height: auto; min-height: var(--v-ziel); padding: 0 var(--v-ab-12); font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); }
button:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }
`);

export class MeldungAnsicht {
  readonly host: HTMLDivElement;
  private readonly wurzel: ShadowRoot;
  readonly karte: HTMLDivElement;
  private readonly bild: HTMLImageElement;
  private readonly schliessen: HTMLButtonElement;
  private wenigerKnopf: HTMLButtonElement | null = null;
  satz = '';

  constructor(satz: string, anlass: string, ruhig: boolean) {
    this.satz = satz;
    void ladeSchichtSchriften();
    const host = document.createElement('div');
    host.setAttribute('popover', 'manual');
    if (HOST_MARKE) host.setAttribute(HOST_MARKE, anlass);
    if (ZEIT_MARKE) host.setAttribute(ZEIT_MARKE, String(Date.now()));
    this.wurzel = eigeneWurzel(host);
    const stil = document.createElement('style');
    stil.textContent = CSS;
    const karte = document.createElement('div');
    karte.className = ruhig ? 'karte' : 'karte sanft';
    karte.setAttribute('role', 'status');
    const bild = document.createElement('img');
    bild.className = 'chibi';
    bild.alt = '';
    bild.hidden = true;
    const text = document.createElement('p');
    text.className = 'satz';
    text.textContent = satz;
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.tabIndex = -1; // nimmt nie den Fokus (geschlossen wird per Klick)
    knopf.setAttribute('aria-label', SCHLIESSEN_LABEL);
    knopf.textContent = '×';
    karte.append(bild, text, knopf);
    this.wurzel.append(stil, karte);
    this.host = host;
    this.karte = karte;
    this.bild = bild;
    this.schliessen = knopf;
    this.legeLage();
  }

  // Inline und wichtig: schlaegt Seitenregeln auf Popover, div und *. Lage aus Fenster-Koordinaten (fixed, rechts unten).
  private legeLage(): void {
    const s = this.host.style;
    const setze = (k: string, v: string) => s.setProperty(k, v, 'important');
    setze('all', 'initial');
    setze('position', 'fixed');
    setze('right', `${RAND}px`);
    setze('bottom', `${RAND}px`);
    setze('left', 'auto');
    setze('top', 'auto');
    setze('width', `min(${BREITE}px, calc(100vw - ${2 * RAND}px))`);
    setze('height', 'auto');
    setze('max-width', `${BREITE}px`);
    setze('margin', '0');
    setze('padding', '0');
    setze('border', '0');
    setze('overflow', 'visible');
    setze('display', 'block');
    setze('visibility', 'visible');
    setze('opacity', '1');
    setze('pointer-events', 'auto');
    setze('zoom', '1');
    setze('background', 'transparent');
    setze('z-index', '2147483647');
  }

  // Am Ende von `html` einhaengen, in die oberste Ebene heben und ruhig einblenden (nur Deckkraft).
  zeige(ruhig: boolean): void {
    const wurzel = document.documentElement;
    if (!this.host.isConnected) wurzel.append(this.host);
    try {
      if (typeof this.host.showPopover === 'function' && !this.host.matches(':popover-open')) this.host.showPopover();
    } catch {
      // ohne Popover bleibt die feste Lage mit hohem z-index
    }
    if (!ruhig) void this.karte.offsetWidth; // Ausgangszustand (Deckkraft 0) festhalten, damit der Uebergang laeuft
    this.karte.style.opacity = '1';
  }

  // Fund 25: Zeile "Fewer notes?" mit Knopf unter dem Satz (die Meldung nimmt auch damit nie den Fokus).
  zeigeWeniger(): void {
    if (this.wenigerKnopf) return;
    const text = this.karte.querySelector('.satz');
    if (!text) return;
    const spalte = document.createElement('div');
    spalte.className = 'spalte';
    text.replaceWith(spalte);
    const zeile = document.createElement('div');
    zeile.className = 'weniger';
    const frage = document.createElement('span');
    frage.textContent = WENIGER_FRAGE;
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.tabIndex = -1;
    knopf.textContent = WENIGER_KNOPF;
    zeile.append(frage, knopf);
    spalte.append(text, zeile);
    this.wenigerKnopf = knopf;
  }

  trifftWeniger(x: number, y: number): boolean {
    const k = this.wenigerKnopf;
    if (!k) return false;
    const b = k.getBoundingClientRect();
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }

  wenigerRect(): { x: number; y: number; w: number; h: number } | null {
    return this.wenigerKnopf ? this.rect(this.wenigerKnopf) : null;
  }

  setzeBild(url: string): void {
    this.bild.src = url;
    this.bild.hidden = false;
  }

  get hatBild(): boolean {
    return !this.bild.hidden;
  }

  // Liegt der Punkt (Fensterkoordinaten) auf dem Schliessen-Knopf?
  trifftSchliessen(x: number, y: number): boolean {
    const b = this.schliessen.getBoundingClientRect();
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }

  // Zeiger auf der Karte (Verlaengerung der Sichtzeit).
  beiZeiger(ein: () => void, aus: () => void): void {
    this.karte.addEventListener('pointerenter', ein);
    this.karte.addEventListener('pointerleave', aus);
  }

  zeigerDrauf(): boolean {
    try {
      return this.karte.matches(':hover');
    } catch {
      return false;
    }
  }

  rect(e: Element = this.host): { x: number; y: number; w: number; h: number } {
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
  }

  schliessenRect(): { x: number; y: number; w: number; h: number } {
    return this.rect(this.schliessen);
  }

  deckkraft(): number {
    return Number(getComputedStyle(this.karte).opacity);
  }

  entferne(): void {
    try {
      if (this.host.matches(':popover-open')) this.host.hidePopover();
    } catch {
      // egal
    }
    this.host.remove();
  }
}
