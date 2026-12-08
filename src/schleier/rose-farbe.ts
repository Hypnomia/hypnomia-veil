// Farben der Rose fuer Stellen ohne CSS-Variablen (Leinwand, SVG-Attribute, Mauszeiger als Daten-Adresse): reine Rechnung aus den Werten in
// `src/oberflaeche/design/werte.ts`, ohne DOM, unter Node testbar. In den Schichten selbst steht kein Farbwert (E9e).
import { FARBEN, ROSE_FARBEN_HELL } from '../oberflaeche/design/werte.ts';

export type RoseFarbe = keyof typeof ROSE_FARBEN_HELL;

/** Fester Wert der hellen Rose (die Schichten folgen dem dunklen System nicht). */
export function rose(name: RoseFarbe): string {
  return ROSE_FARBEN_HELL[name];
}

/** Deckendes Schwarz der Zensur und reines Weiss der Bildpruefung: unveraendert aus FARBEN, nie ein Ton der Gestalt. */
export const ZENSUR_SCHWARZ: string = FARBEN.schwarz;
export const PRUEF_WEISS: string = FARBEN.weiss;

function kanaele(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`rose-farbe: kein sechsstelliger Hexwert: ${hex}`);
  const zahl = parseInt(m[1] ?? '', 16);
  return [(zahl >> 16) & 255, (zahl >> 8) & 255, zahl & 255];
}

/** Ein Ton (sechsstelliger Hexwert aus `rose()` oder `mische()`) mit Deckkraft 0 bis 1 als `rgba(...)`, fuer Leinwand und SVG. */
export function mitDeckkraft(hex: string, deckkraft: number): string {
  const [r, g, b] = kanaele(hex);
  const a = Math.min(1, Math.max(0, deckkraft));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Mischt zwei Toene der Rose: `anteil` 0 gibt den ersten, 1 den zweiten. Ergebnis als sechsstelliger Hexwert. */
export function mische(erster: RoseFarbe, zweiter: RoseFarbe, anteil: number): string {
  const a = kanaele(rose(erster));
  const b = kanaele(rose(zweiter));
  const t = Math.min(1, Math.max(0, anteil));
  const teil = (von: number, bis: number): string =>
    Math.round(von + (bis - von) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${teil(a[0], b[0])}${teil(a[1], b[1])}${teil(a[2], b[2])}`;
}
