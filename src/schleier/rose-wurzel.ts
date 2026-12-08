// Gestalt "Rose" fuer die Schichten auf fremden Seiten (Etappe 9, Schritt E9e): Riegel, Quiz, Meldungen, Aufdecken, Spirale, Blitz, Werbung,
// Standbild, Galerie und Besuche lesen ihre Werte hier. EINE feste, helle Gestalt: die Schichten folgen dem dunklen System nicht (Antwort 5 der
// Inhaberin vom 7.12.2026), darum steht hier nur der Satz ROSE_HELL und keine Regel auf `prefers-color-scheme`.
// Einsatz: der fertige Stil-Text jeder Schicht laeuft durch `roseFest()`. Grund (Fund N1): eine Seite kann Namen der Rose selbst registrieren
// (`CSS.registerProperty`, `@property`) und liest Werte am Host-Element aus (`getComputedStyle(host)`); der Host steht im Seiten-DOM. Darum gibt es
// am :host keinen Wert der Rose mehr: feste Werte (Farben, Ecken, Abstaende, Schriften ...) werden als Text eingesetzt, und nur die vom Geraet
// abhaengigen Groessen (die Schluessel von ROSE_HANDY) bleiben Variablen, mit einem Zufallsteil im Namen, den die Seite nicht kennt, und
// deklariert INNERHALB der geschlossenen Wurzel. Quelle aller Werte bleibt `src/oberflaeche/design/werte.ts`; in den Schichten steht kein Farbwert.
// Durchscheinende Toene entstehen in CSS mit `color-mix(in srgb, var(--v-f-...) N%, transparent)`, in Leinwand und SVG mit `rose-farbe.ts`.
import { ROSE_HANDY, ROSE_HELL } from '../oberflaeche/design/werte.ts';
import { HOST_ZUFALL } from '../oberflaeche/design/familie.ts';

// Wie in Phase 8b (Lesung S2/R Nr. 1): in fremden Seiten tragen die Schriften einen zufaelligen Familiennamen je Content-Script, damit eine Seite
// sie nicht mit eigenen @font-face-Regeln gleichen Namens ueberschreiben kann.
export const SCHICHT_SERIF = `VEIL Serif ${HOST_ZUFALL}`;
export const SCHICHT_SANS = `VEIL Sans ${HOST_ZUFALL}`;

/** Fester Name aus werte.ts (VEIL Serif, VEIL Sans) auf den Namen dieser Seite abbilden. */
export function schichtFamilie(familie: string): string {
  if (familie === 'VEIL Serif') return SCHICHT_SERIF;
  if (familie === 'VEIL Sans') return SCHICHT_SANS;
  return familie;
}

function mitSeitenNamen(text: string): string {
  return text.replaceAll("'VEIL Serif'", `'${SCHICHT_SERIF}'`).replaceAll("'VEIL Sans'", `'${SCHICHT_SANS}'`);
}

// Zufallsteil der Handy-Namen: eigener Wert je Content-Script (mindestens 64 Bit), NICHT HOST_ZUFALL (der steckt in den Schriftnamen, die die
// Seite ueber document.fonts lesen kann). Kleinbuchstaben und Ziffern.
function neuerZufallsteil(): string {
  const n = new Uint32Array(4);
  crypto.getRandomValues(n);
  return Array.from(n, (x) => x.toString(36).padStart(7, '0')).join('');
}
export const HANDY_ZUFALL: string = neuerZufallsteil();
const HANDY_NAMEN: ReadonlySet<string> = new Set(Object.keys(ROSE_HANDY));

/**
 * Macht den fertigen Stil-Text unabhaengig von der Seite: jedes `var(--v-NAME)` wird durch den festen Wert aus ROSE_HELL ersetzt (Schriftnamen auf die
 * Namen dieser Seite), ausser die Schluessel von ROSE_HANDY: die werden `var(--v<Zufall>-NAME)`. Unbekannte Namen bleiben stehen (der Test faengt sie).
 * Idempotent.
 */
export function roseFest(css: string): string {
  return css.replace(/var\(--v-([a-z0-9-]+)\)/g, (treffer: string, name: string) => {
    if (HANDY_NAMEN.has(name)) return `var(--v${HANDY_ZUFALL}-${name})`;
    const wert = ROSE_HELL[name];
    return wert === undefined ? treffer : mitSeitenNamen(wert);
  });
}

/** Bedingung der Handy-Werte in den Schichten (Vorlage Runde 9: unter 700 px Breite oder Fingerbedienung). */
export const SCHICHT_HANDY = '(pointer: coarse), (max-width: 699px)';

const handyDeklarationen = (satz: Record<string, string>): string =>
  Object.keys(ROSE_HANDY)
    .map((k) => `--v${HANDY_ZUFALL}-${k}: ${satz[k]};`)
    .join(' ');
const ALLE = '*, *::before, *::after';

/**
 * Die Gestalt der Rose fuer eine geschlossene Wurzel: am :host nur `color-scheme`, die geraeteabhaengigen Groessen mit Zufallsnamen an allen Knoten
 * INNERHALB der Wurzel (Handy-Werte bei Finger oder schmalem Fenster danach im @media, gleiche Spezifitaet, die spaetere gewinnt), Zeichen-Regeln,
 * ruhige Bewegung. Alle anderen Werte setzt `roseFest()` fest ein.
 */
export const ROSE_WURZEL: string = roseFest(`:host { color-scheme: light !important; }
${ALLE} { ${handyDeklarationen(ROSE_HELL)} }
@media ${SCHICHT_HANDY} { ${ALLE} { ${handyDeklarationen(ROSE_HANDY)} } }
.v-ikon { flex: none; display: block; width: var(--v-ikon-mass); height: var(--v-ikon-mass); fill: none; stroke: currentColor; stroke-width: var(--v-ikon-strich); stroke-linecap: round; stroke-linejoin: round; }
.v-ikon-klein { width: var(--v-ikon-mass-klein); height: var(--v-ikon-mass-klein); }
.v-marke-feld { flex: none; display: inline-grid; place-items: center; box-sizing: border-box; width: calc(var(--v-ikon-mass) + var(--v-ab-8)); height: calc(var(--v-ikon-mass) + var(--v-ab-8)); border-radius: var(--v-ecke-pille); background: var(--v-f-akzent); color: var(--v-f-auf-akzent); }
.v-marke-feld.klein { width: calc(var(--v-ikon-mass-klein) + var(--v-ab-4)); height: calc(var(--v-ikon-mass-klein) + var(--v-ab-4)); }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`);
