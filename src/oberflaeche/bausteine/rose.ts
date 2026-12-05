// Neue Bausteine der Gestaltung "Rose" (E9c): Knopf, Feld, Zeile, Gruppe, Meldung, Dialog, Reiterleiste, Zustand. Reine DOM-Erzeuger wie bausteine.ts und dom.ts:
// kein Zugriff auf browser oder chrome, kein innerHTML, kein Satz der Oberflaeche (jeder Text kommt vom Aufrufer), Importe nur aus diesem Ordner.
// Gestaltet werden sie von rose.css. Der eine Schalter bleibt baueSchalter aus bausteine.ts (eine Bauweise statt zwei).
import { el, knopf, neueKennung } from './dom.ts';
import { baueZeichen, type ZeichenName } from './zeichen.ts';

export { baueZeichen, ZEICHEN_NAMEN, type ZeichenName } from './zeichen.ts';

// ---------- Knopf ----------
export type KnopfArt = 'umriss' | 'voll' | 'still' | 'text';
export type KnopfGroesse = 'normal' | 'haupt' | 'gross';

export interface KnopfEingabe {
  text: string;
  art?: KnopfArt; // Standard umriss
  groesse?: KnopfGroesse; // Standard normal
  zeichen?: ZeichenName;
  beiKlick?: () => void;
}
export interface KnopfHandle {
  wurzel: HTMLButtonElement;
  setzeLaedt(an: boolean): void; // aria-busy, Klicks wirken nicht, ein Ring dreht, der Text bleibt
  setzeGesperrt(an: boolean): void; // disabled
}

export function baueKnopf(e: KnopfEingabe): KnopfHandle {
  const k = knopf('v-knopf');
  k.dataset.art = e.art ?? 'umriss';
  k.dataset.groesse = e.groesse ?? 'normal';
  if (e.zeichen) k.append(baueZeichen(e.zeichen, true));
  k.append(el('span', 'v-knopf-text', e.text));
  let ring: HTMLElement | null = null;
  // Als erster Horcher: waehrend des Ladens erreicht ein Klick weder den Rueckruf noch spaeter angehaengte Horcher.
  k.addEventListener('click', (ev) => {
    if (k.getAttribute('aria-busy') === 'true') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    e.beiKlick?.();
  });
  return {
    wurzel: k,
    setzeLaedt: (an) => {
      if (an) {
        k.setAttribute('aria-busy', 'true');
        if (!ring) {
          ring = el('span', 'v-knopf-ring');
          ring.setAttribute('aria-hidden', 'true');
          k.prepend(ring);
        }
      } else {
        k.removeAttribute('aria-busy');
        ring?.remove();
        ring = null;
      }
    },
    setzeGesperrt: (an) => {
      k.disabled = an;
    },
  };
}

// ---------- Feld ----------
export type FeldArt = 'text' | 'zahl' | 'zeit' | 'mehrzeilig';

export interface FeldEingabe {
  etikett: string;
  art?: FeldArt; // Standard text
  wert?: string;
  platzhalter?: string;
  hilfe?: string;
  beiEingabe?: (wert: string) => void;
}
export interface FeldHandle {
  wurzel: HTMLDivElement;
  eingabe: HTMLInputElement | HTMLTextAreaElement;
  setzeFehler(text: string | null): void; // Fehler: aria-invalid, aria-describedby mit Fehler zuerst, dann Hilfe; null nimmt aria-invalid weg und laesst die Hilfe stehen
  setzeGesperrt(an: boolean): void;
}

export function baueFeld(e: FeldEingabe): FeldHandle {
  const art = e.art ?? 'text';
  const w = el('div', 'v-feld');
  w.dataset.art = art;
  const eingabe = art === 'mehrzeilig' ? el('textarea', 'v-feld-eingabe') : el('input', 'v-feld-eingabe');
  eingabe.id = neueKennung('feld');
  if (eingabe instanceof HTMLInputElement) {
    if (art === 'zeit') eingabe.type = 'time';
    else {
      eingabe.type = 'text';
      if (art === 'zahl') eingabe.inputMode = 'numeric';
    }
  }
  if (e.wert !== undefined) eingabe.value = e.wert;
  if (e.platzhalter !== undefined) eingabe.placeholder = e.platzhalter;
  const etikett = el('label', 'v-feld-etikett', e.etikett);
  etikett.htmlFor = eingabe.id;
  w.append(etikett, eingabe);
  let hilfeId: string | null = null;
  if (e.hilfe) {
    const h = el('p', 'v-feld-hilfe', e.hilfe);
    h.id = neueKennung('feld-hilfe');
    hilfeId = h.id;
    eingabe.setAttribute('aria-describedby', hilfeId);
    w.append(h);
  }
  eingabe.addEventListener('input', () => e.beiEingabe?.(eingabe.value));
  let fehler: HTMLElement | null = null;
  let fehlerText: HTMLElement | null = null;
  return {
    wurzel: w,
    eingabe,
    setzeFehler: (text) => {
      if (!text) {
        fehler?.remove();
        fehler = null;
        fehlerText = null;
        eingabe.removeAttribute('aria-invalid');
        if (hilfeId) eingabe.setAttribute('aria-describedby', hilfeId);
        else eingabe.removeAttribute('aria-describedby');
        return;
      }
      if (!fehler) {
        fehler = el('p', 'v-feld-fehler');
        fehler.id = neueKennung('feld-fehler');
        fehler.setAttribute('aria-live', 'polite');
        fehlerText = el('span', 'v-feld-fehler-text');
        fehler.append(baueZeichen('achtung', true), fehlerText);
        w.append(fehler);
      }
      if (fehlerText) fehlerText.textContent = text;
      eingabe.setAttribute('aria-invalid', 'true');
      eingabe.setAttribute('aria-describedby', hilfeId ? `${fehler.id} ${hilfeId}` : fehler.id);
    },
    setzeGesperrt: (an) => {
      eingabe.disabled = an;
    },
  };
}

// ---------- Zeile und Gruppe ----------
export interface ZeileEingabe {
  titel: string;
  info?: string;
  steuer?: HTMLElement; // das Steuerelement rechts, an einer gemeinsamen Kante
}

export function baueZeile(e: ZeileEingabe): HTMLElement {
  const z = el('div', 'v-zeile');
  const titel = el('span', 'v-zeile-titel', e.titel);
  titel.id = neueKennung('zeile-titel');
  z.append(titel);
  if (e.info) z.append(el('span', 'v-zeile-info', e.info));
  if (e.steuer) {
    const s = el('div', 'v-zeile-steuer');
    s.append(e.steuer);
    z.append(s);
    // Ein einzelnes Steuerelement ohne eigenen Namen heisst wie die Zeile.
    const einfach = e.steuer instanceof HTMLButtonElement || e.steuer instanceof HTMLInputElement || e.steuer instanceof HTMLSelectElement || e.steuer instanceof HTMLTextAreaElement;
    if (einfach && !e.steuer.hasAttribute('aria-label') && !e.steuer.hasAttribute('aria-labelledby') && !e.steuer.textContent?.trim()) e.steuer.setAttribute('aria-labelledby', titel.id);
  }
  return z;
}

export interface GruppeEingabe {
  titel: string;
  info?: string;
}
export interface GruppeHandle {
  wurzel: HTMLElement;
  inhalt: HTMLElement; // hier hinein kommen die Zeilen (eine Liste, keine Karte)
}

export function baueGruppe(e: GruppeEingabe): GruppeHandle {
  const w = el('section', 'v-gruppe');
  const titel = el('h2', 'v-gruppe-titel', e.titel);
  titel.id = neueKennung('gruppe');
  w.setAttribute('aria-labelledby', titel.id);
  w.append(titel);
  if (e.info) w.append(el('p', 'v-gruppe-info', e.info));
  const inhalt = el('div', 'v-gruppe-inhalt');
  w.append(inhalt);
  return { wurzel: w, inhalt };
}

// ---------- Meldung ----------
export type MeldungsArt = 'hinweis' | 'fehler' | 'erfolg' | 'gesperrt' | 'leer' | 'laedt';

export interface MeldungEingabe {
  art: MeldungsArt;
  text: string;
  weg?: { text: string; beiKlick: () => void }; // gesperrt: der Weg; leer: der naechste Schritt
}

const MELDUNG_ZEICHEN: Record<Exclude<MeldungsArt, 'leer' | 'laedt'>, ZeichenName> = {
  hinweis: 'info',
  fehler: 'achtung',
  erfolg: 'haken',
  gesperrt: 'schloss',
};

export function baueMeldung(e: MeldungEingabe): HTMLElement {
  const m = el('div', 'v-meldung');
  m.dataset.art = e.art;
  m.setAttribute('role', e.art === 'fehler' ? 'alert' : 'status');
  if (e.art === 'laedt') {
    const z = el('span', 'v-meldung-zeichen');
    const ring = el('span', 'v-meldung-ring');
    ring.setAttribute('aria-hidden', 'true');
    z.append(ring);
    m.append(z);
  } else if (e.art !== 'leer') {
    const z = el('span', 'v-meldung-zeichen');
    z.append(baueZeichen(MELDUNG_ZEICHEN[e.art]));
    m.append(z);
  }
  const inhalt = el('div', 'v-meldung-inhalt');
  inhalt.append(el('p', 'v-meldung-text', e.text));
  if (e.weg) {
    const art: KnopfArt = e.art === 'gesperrt' || e.art === 'leer' ? 'umriss' : 'still';
    inhalt.append(baueKnopf({ text: e.weg.text, art, beiKlick: e.weg.beiKlick }).wurzel);
  }
  m.append(inhalt);
  return m;
}

// ---------- Dialog ----------
export interface DialogEingabe {
  titel: string;
  inhalt: Node;
  knoepfe: readonly HTMLElement[];
}
export interface DialogHandle {
  wurzel: HTMLDialogElement;
  oeffne(): void; // modal; merkt sich das Element mit dem Fokus
  schliesse(): void;
}

export function baueDialog(e: DialogEingabe): DialogHandle {
  const d = el('dialog', 'v-dialog');
  const titel = el('h2', 'v-dialog-titel', e.titel);
  titel.id = neueKennung('dialog-titel');
  d.setAttribute('aria-labelledby', titel.id);
  const inhalt = el('div', 'v-dialog-inhalt');
  inhalt.append(e.inhalt);
  const reihe = el('div', 'v-dialog-knoepfe');
  reihe.append(...e.knoepfe);
  d.append(titel, inhalt, reihe);
  let zurueck: HTMLElement | null = null;
  // Escape und schliesse() enden beide im close-Ereignis: dort geht der Fokus zurueck.
  d.addEventListener('close', () => {
    const z = zurueck;
    zurueck = null;
    if (z && z.isConnected) z.focus();
  });
  return {
    wurzel: d,
    oeffne: () => {
      if (d.open) return;
      const a = document.activeElement;
      zurueck = a instanceof HTMLElement && a !== document.body ? a : null;
      d.showModal();
    },
    schliesse: () => {
      if (d.open) d.close();
    },
  };
}

// ---------- Reiterleiste ----------
export interface ReiterEingabe {
  kennung: string;
  text: string;
  zeichen: ZeichenName;
}
export interface ReiterleisteEingabe {
  etikett: string;
  lage: 'seite' | 'unten';
  reiter: readonly ReiterEingabe[];
  gewaehlt: string;
  beiWahl?: (kennung: string) => void;
}
export interface ReiterleisteHandle {
  wurzel: HTMLElement;
  waehle(kennung: string): void; // zeigt die Wahl, ruft beiWahl nie
}

export function baueReiterleiste(e: ReiterleisteEingabe): ReiterleisteHandle {
  const w = el('div', 'v-reiterleiste');
  w.setAttribute('role', 'tablist');
  w.dataset.lage = e.lage;
  w.setAttribute('aria-label', e.etikett);
  w.setAttribute('aria-orientation', e.lage === 'seite' ? 'vertical' : 'horizontal');
  const knoepfe = e.reiter.map((r) => {
    const k = knopf('v-reiter');
    k.setAttribute('role', 'tab');
    k.dataset.kennung = r.kennung;
    const z = el('span', 'v-reiter-zeichen');
    z.append(baueZeichen(r.zeichen));
    k.append(z, el('span', 'v-reiter-text', r.text));
    return k;
  });
  w.append(...knoepfe);
  let gewaehlt = e.gewaehlt;
  const index = () => Math.max(0, e.reiter.findIndex((r) => r.kennung === gewaehlt));
  // Der eine Tab-Halt liegt auf dem Reiter mit dem Fokus, sonst auf dem gewaehlten.
  const halt = (i: number) => knoepfe.forEach((k, j) => (k.tabIndex = j === i ? 0 : -1));
  const zeige = () => {
    knoepfe.forEach((k, i) => k.setAttribute('aria-selected', String(e.reiter[i]!.kennung === gewaehlt)));
    halt(index());
  };
  zeige();
  knoepfe.forEach((k, i) =>
    k.addEventListener('click', () => {
      gewaehlt = e.reiter[i]!.kennung;
      zeige();
      e.beiWahl?.(gewaehlt);
    }),
  );
  const zurueckKey = e.lage === 'seite' ? 'ArrowUp' : 'ArrowLeft';
  const vorKey = e.lage === 'seite' ? 'ArrowDown' : 'ArrowRight';
  w.addEventListener('keydown', (ev) => {
    const aktuell = knoepfe.findIndex((k) => k === ev.target || k.contains(ev.target as Node));
    if (aktuell < 0 || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    let ziel = -1;
    if (ev.key === vorKey) ziel = (aktuell + 1) % knoepfe.length;
    else if (ev.key === zurueckKey) ziel = (aktuell - 1 + knoepfe.length) % knoepfe.length;
    else if (ev.key === 'Home') ziel = 0;
    else if (ev.key === 'End') ziel = knoepfe.length - 1;
    if (ziel < 0) return;
    ev.preventDefault();
    halt(ziel);
    knoepfe[ziel]?.focus();
  });
  w.addEventListener('focusout', (ev) => {
    if (ev.relatedTarget instanceof Node && w.contains(ev.relatedTarget)) return;
    halt(index());
  });
  return {
    wurzel: w,
    waehle: (kennung) => {
      gewaehlt = kennung;
      zeige();
    },
  };
}

// ---------- Zustand ----------
export type ZustandsStand = 'an' | 'pause' | 'ok';

export interface ZustandEingabe {
  stand: ZustandsStand;
  text: string;
}
export interface ZustandHandle {
  wurzel: HTMLElement;
  setze(stand: ZustandsStand, text: string): void;
}

const ZUSTAND_ZEICHEN: Record<ZustandsStand, ZeichenName> = { an: 'auge', pause: 'pause', ok: 'haken' };

export function baueZustand(e: ZustandEingabe): ZustandHandle {
  const w = el('div', 'v-zustand');
  w.setAttribute('role', 'status');
  w.setAttribute('aria-live', 'polite');
  const zeichen = el('span', 'v-zustand-zeichen');
  const text = el('strong', 'v-zustand-text');
  w.append(zeichen, text);
  const setze = (stand: ZustandsStand, t: string) => {
    w.dataset.stand = stand;
    zeichen.replaceChildren(baueZeichen(ZUSTAND_ZEICHEN[stand]));
    text.textContent = t;
  };
  setze(e.stand, e.text);
  return { wurzel: w, setze };
}
