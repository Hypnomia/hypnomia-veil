// Lage der Seite: Luft (dicht) und Handy als Attribute an der Wurzel.
// Reine Rechnung (lageFuer) plus ein Folger (folgeLage). Kein Speicher, keine Nachricht.

export type LageArt = 'seite' | 'popup';

export interface Lage {
  dicht: boolean;
  handy: boolean;
}

/**
 * Seite: dicht unter 1100 Breite oder unter 800 Hoehe, Handy unter 700 Breite.
 * Popup: nie dicht; Handy genau dann, wenn kein feiner Zeiger mit Hover da ist.
 */
export function lageFuer(art: LageArt, breite: number, hoehe: number, fein: boolean): Lage {
  if (art === 'popup') {
    return { dicht: false, handy: !fein };
  }
  return {
    dicht: breite < 1100 || hoehe < 800,
    handy: breite < 700,
  };
}

const FEIN = '(pointer: fine) and (hover: hover)';

// Je Fenster und Art ein Folger, damit ein zweiter Aufruf keine zweiten Horcher anhaengt.
const laufende = new WeakMap<object, Set<LageArt>>();

function setzeAttribut(wurzel: HTMLElement, name: string, an: boolean): void {
  if (an) wurzel.setAttribute(name, name === 'data-luft' ? 'dicht' : '1');
  else wurzel.removeAttribute(name);
}

export function folgeLage(art: LageArt): void {
  const wurzel = document.documentElement;
  const abfrage = window.matchMedia(FEIN);

  const anwenden = (): void => {
    const lage = lageFuer(art, window.innerWidth, window.innerHeight, abfrage.matches);
    setzeAttribut(wurzel, 'data-luft', lage.dicht);
    setzeAttribut(wurzel, 'data-handy', lage.handy);
  };

  anwenden();
  const arten = laufende.get(window) ?? new Set<LageArt>();
  laufende.set(window, arten);
  if (arten.has(art)) return;
  arten.add(art);
  window.addEventListener('resize', anwenden);
  abfrage.addEventListener('change', anwenden);
}
