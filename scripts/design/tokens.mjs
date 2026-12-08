// Erzeugt src/oberflaeche/design/tokens.css aus src/oberflaeche/design/werte.ts (eine Quelle, Phase 8b).
// Aufruf: node --experimental-strip-types scripts/design/tokens.mjs [--pruefen]
// --pruefen: schreibt nichts, Exit 1 wenn die Datei nicht dem erzeugten Stand entspricht (auch als Einheitstest).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WERTE, SCHRIFTEN, GEMEINSAM, ERWEITERUNG, ROSE_HELL, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY, SCHRIFTEN_ROSE } from '../../src/oberflaeche/design/werte.ts';


export function erzeugeTokensCss() {
  const zeilen = [
    '/* ERZEUGT aus werte.ts durch scripts/design/tokens.mjs, nicht von Hand aendern (Phase 8b, Entscheidung 161). */',
    '',
  ];
  for (const s of SCHRIFTEN) {
    zeilen.push(`@font-face { font-family: '${s.familie}'; font-style: normal; font-weight: ${s.gewicht}; font-display: swap; src: url('/${s.datei}') format('woff2'); }`);
  }
  zeilen.push('', ':root {');
  for (const [k, v] of Object.entries(WERTE)) zeilen.push(`  --v-${k}: ${v};`);
  zeilen.push('}', '');
  zeilen.push('/* Funkel-Stern: langsamer Zyklus (6 s), nur Deckkraft und Groesse, keine Helligkeitsblitze. */');
  zeilen.push('@keyframes v-funkeln { 0%, 100% { opacity: 0.35; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.05); } }');
  zeilen.push('@keyframes v-dreh { to { transform: rotate(360deg); } }');
  zeilen.push(GEMEINSAM);
  zeilen.push('/* Nur Erweiterungsseiten: gemeinsamer Regler (regler.ts setzt --wert fuer Chromium). */');
  zeilen.push(ERWEITERUNG);
  zeilen.push('@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; } }');
  zeilen.push('');
  // Etappe 9 "Rose" (E9b): neue Werte NEBEN den alten, angehaengt, der Anfang oben bleibt bytegleich.
  zeilen.push('/* Etappe 9 "Rose" (E9b): neue Werte und Schriften, liegen bis E9c bis E9e neben den alten. */');
  zeilen.push(...roseZeilen());
  zeilen.push('');
  return zeilen.join('\n');
}

// Der Teil "Rose" allein: Schriften, helle Werte, Dunkel nach dem System, dichte Luft und Handy.
function roseZeilen() {
  const zeilen = [];
  for (const s of SCHRIFTEN_ROSE) {
    zeilen.push(`@font-face { font-family: '${s.familie}'; font-style: ${s.stil}; font-weight: ${s.gewicht}; font-display: swap; src: url('/${s.datei}') format('woff2'); }`);
  }
  const block = (satz, einzug) => Object.entries(satz).map(([k, v]) => `${einzug}--v-${k}: ${v};`);
  zeilen.push('', ':root {', ...block(ROSE_HELL, '  '), '}');
  zeilen.push('/* Dunkel "Nachtschwarz": eigene Palette, folgt dem System. */');
  zeilen.push('@media (prefers-color-scheme: dark) {', '  :root {', ...block(ROSE_DUNKEL, '    '), '  }', '}');
  zeilen.push('/* Dichtere Luft und Handy: die Seite setzt das Attribut an der Wurzel (kommt mit E9d). */');
  zeilen.push(":root[data-luft='dicht'] {", ...block(ROSE_DICHT, '  '), '}');
  zeilen.push(":root[data-handy='1'] {", ...block(ROSE_HANDY, '  '), '}');
  return zeilen;
}

// Etappe 9 (E9d): dieselben Rose-Werte als eigene Datei tokens-rose.css fuer Seiten, die ganz auf Rose stehen. Sie enthaelt keinen alten Wert und keine der alten
// Regeln auf nackte Elemente (select, input range); eine Seite laedt tokens-rose.css ODER tokens.css. Faellt der alte Teil, bleibt nur diese Datei.
export function erzeugeTokensRoseCss() {
  return ['/* ERZEUGT aus werte.ts durch scripts/design/tokens.mjs, nicht von Hand aendern (Etappe 9 "Rose", E9d): nur die Rose-Werte, ohne den alten Teil. */', '', ...roseZeilen(), ''].join('\n');
}

const ZIELE = [
  { datei: 'tokens.css', erzeuge: erzeugeTokensCss },
  { datei: 'tokens-rose.css', erzeuge: erzeugeTokensRoseCss },
];
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let passt = true;
  for (const z of ZIELE) {
    const ziel = fileURLToPath(new URL(`../../src/oberflaeche/design/${z.datei}`, import.meta.url));
    const neu = z.erzeuge();
    if (process.argv.includes('--pruefen')) {
      let alt = '';
      try {
        alt = readFileSync(ziel, 'utf8');
      } catch {
        alt = '';
      }
      if (alt !== neu) {
        console.error(`${z.datei} passt nicht zu werte.ts: node --experimental-strip-types scripts/design/tokens.mjs`);
        passt = false;
      }
    } else {
      writeFileSync(ziel, neu);
      console.log('geschrieben:', ziel.split('/veil.nosync/')[1] ?? z.datei);
    }
  }
  if (!passt) process.exit(1);
}
