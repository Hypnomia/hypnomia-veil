// Zeichen der Gestaltung "Rose" (E9c): ein Symbolsatz, eine Strichart (Regel 13 des Plans). Gebaut mit createElementNS, nie mit innerHTML.
// Liegt seit E9d in design/ (wie motive.ts und logos.ts), weil auch die Seitenschichten (Content-Scripts) die Zeichen brauchen und die Bausteine nicht laden duerfen
// (Importverbot in tests/einheit/bausteine.test.mjs). Ohne Importe, ohne Erweiterungs-API. bausteine/zeichen.ts reicht nur weiter.
// Fuellung, Strichfarbe, Strichstaerke und Mass setzt nur rose.css (fill none, stroke currentColor, stroke-width var(--v-ikon-strich)).
// Die Formen stehen als Daten (Tabelle Name zu Formen), kein Satz der Oberflaeche steht hier.

const SVG = 'http://www.w3.org/2000/svg';

export type FormTeil =
  | { art: 'pfad'; d: string }
  | { art: 'kreis'; cx: number; cy: number; r: number }
  | { art: 'rechteck'; x: number; y: number; breite: number; hoehe: number; rx: number };

const pfad = (d: string): FormTeil => ({ art: 'pfad', d });
const kreis = (cx: number, cy: number, r: number): FormTeil => ({ art: 'kreis', cx, cy, r });
const rechteck = (x: number, y: number, breite: number, hoehe: number, rx: number): FormTeil => ({ art: 'rechteck', x, y, breite, hoehe, rx });

export const ZEICHEN_NAMEN = [
  'haus',
  'stil',
  'auge',
  'welt',
  'regler',
  'paket',
  'buch',
  'info',
  'pause',
  'spiel',
  'weiter',
  'zurueck',
  'mehr',
  'unten',
  'haken',
  'schloss',
  'weg',
  'achtung',
] as const;

export type ZeichenName = (typeof ZEICHEN_NAMEN)[number];

// Formen im Raster 20 mal 20, wie die Vorlage der Rose.
export const ZEICHEN_FORMEN: Record<ZeichenName, readonly FormTeil[]> = {
  haus: [pfad('M3.5 9L10 3.5 16.5 9v7a.5.5 0 0 1-.5.5h-3.5v-5h-5v5H4a.5.5 0 0 1-.5-.5z')],
  stil: [rechteck(3.5, 3.5, 13, 13, 2), pfad('M3.5 13l3.5-3.5 3 3 2-2 4.5 4.5'), kreis(12.5, 7.5, 1.25)],
  auge: [pfad('M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z'), kreis(10, 10, 2.25)],
  welt: [kreis(10, 10, 7), pfad('M3 10h14M10 3c1.9 2.1 2.8 4.5 2.8 7s-.9 4.9-2.8 7c-1.9-2.1-2.8-4.5-2.8-7S8.1 5.1 10 3z')],
  regler: [pfad('M3.5 6h7M15.5 6h1M3.5 14h1M8.5 14h8'), kreis(13, 6, 2), kreis(6.5, 14, 2)],
  paket: [pfad('M3.5 6.5L10 3.5l6.5 3v7L10 16.5l-6.5-3z'), pfad('M3.5 6.5L10 9.5l6.5-3M10 9.5v7')],
  buch: [pfad('M4.5 15.5v-11a1 1 0 0 1 1-1h10v12h-9.5a1.5 1.5 0 0 0 0 3h9.5')],
  info: [kreis(10, 10, 7), pfad('M10 9v4.5M10 6.5v.01')],
  pause: [pfad('M7.5 5v10M12.5 5v10')],
  spiel: [pfad('M7 5.5v9l7-4.5z')],
  weiter: [pfad('M7 5l5 5-5 5')],
  zurueck: [pfad('M12.5 5l-5 5 5 5')],
  mehr: [kreis(4.5, 10, 1.25), kreis(10, 10, 1.25), kreis(15.5, 10, 1.25)],
  unten: [pfad('M5 7.5l5 5 5-5')],
  haken: [pfad('M4.5 10.5l3.5 3.5 7.5-8')],
  schloss: [rechteck(5, 9, 10, 7.5, 1.5), pfad('M7 9V7a3 3 0 0 1 6 0v2')],
  weg: [pfad('M6 6l8 8M14 6l-8 8')],
  achtung: [kreis(10, 10, 7), pfad('M10 6.5v4.5M10 13.5v.01')],
};

/** Baut ein Zeichen als eigenstaendiges SVG. `klein` haengt `v-ikon-klein` an (16 statt 20 Pixel, setzt rose.css). */
export function baueZeichen(name: ZeichenName, klein = false): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', klein ? 'v-ikon v-ikon-klein' : 'v-ikon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.dataset.zeichen = name;
  for (const t of ZEICHEN_FORMEN[name]) {
    if (t.art === 'pfad') {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', t.d);
      svg.append(p);
    } else if (t.art === 'kreis') {
      const c = document.createElementNS(SVG, 'circle');
      c.setAttribute('cx', String(t.cx));
      c.setAttribute('cy', String(t.cy));
      c.setAttribute('r', String(t.r));
      svg.append(c);
    } else {
      const r = document.createElementNS(SVG, 'rect');
      r.setAttribute('x', String(t.x));
      r.setAttribute('y', String(t.y));
      r.setAttribute('width', String(t.breite));
      r.setAttribute('height', String(t.hoehe));
      r.setAttribute('rx', String(t.rx));
      svg.append(r);
    }
  }
  return svg;
}
