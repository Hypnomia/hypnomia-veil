// Einheitstests der Schichten in der Gestalt "Rose" (Etappe 9, E9e, Strom C): Suchtest ueber den ganzen Bereich C (kein Farbwert, kein alter
// Gestaltungs-Name, kein alter Zugriff auf Werte), dazu die Rechnung `rose-farbe.ts` und die Wurzel `ROSE_WURZEL`.
// Der Suchtest ist die Spezifikation: wer eine Ausnahme ergaenzt, aendert einen Test und braucht einen Grund.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ROSE_HANDY, ROSE_HELL, deklarationenRose } from '../../src/oberflaeche/design/werte.ts';
import { mische, mitDeckkraft, rose } from '../../src/schleier/rose-farbe.ts';
import { HANDY_ZUFALL, ROSE_WURZEL, SCHICHT_SANS, SCHICHT_SERIF, roseFest } from '../../src/schleier/rose-wurzel.ts';
import { HOST_ZUFALL } from '../../src/oberflaeche/design/familie.ts';
import { RIEGEL_CSS } from '../../src/riegel/stil.ts';

const wurzel = fileURLToPath(new URL('../../', import.meta.url));

const BEREICH = [
  'entrypoints/content',
  'src/riegel',
  'src/quiz',
  'src/meldungen',
  'src/cursor',
  'src/spirale',
  'src/blitz',
  'src/titel',
  'src/tabtitel',
  'src/werbung',
  'src/player',
  'src/ersatz',
  'src/schleier',
  'src/besuche',
];
const ENDUNGEN = /\.(ts|css|js|mjs|html)$/;

// Die erlaubten Namen der Gestalt, gerechnet aus werte.ts (nie abgetippt).
function namenAus(deklarationen) {
  return [...deklarationen.matchAll(/--v-([a-z0-9-]+)\s*:/g)].map((m) => m[1]);
}
const ERLAUBTE_NAMEN = new Set([...namenAus(deklarationenRose(ROSE_HELL)), ...namenAus(deklarationenRose(ROSE_HANDY))]);

// Kommentare zaehlen nicht: Blockkommentare, ganze Kommentarzeilen und Kommentare am Zeilenende (nur nach Leerraum, damit `https://` bleibt).
function ohneKommentare(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((z) => (/^\s*\/\//.test(z) ? '' : z.replace(/\s\/\/\s.*$/, '')))
    .join('\n');
}

const HEX = /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/g;
const FUNKTION = /(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/g;
// Benannte CSS-Farben (ohne transparent, currentColor, inherit, none: die bleiben erlaubt) und die Eigenschaften, in denen sie als Farbe stehen.
const FARBNAMEN = new Set(
  ('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '),
);
const FARB_EIGENSCHAFT =
  /(?<![\w-])(?:color|background|background-color|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|-webkit-text-stroke(?:-color)?|text-decoration-color)\s*:\s*([^;}`\n]*)/gi;
/** Farbnamen in den Werten von Farb-Eigenschaften; Variablen (`var(--v-...)`) und Namen mit Bindestrich zaehlen nicht. */
function farbnamen(t) {
  const aus = [];
  for (const m of t.matchAll(FARB_EIGENSCHAFT)) {
    const wert = m[1].replace(/var\([^)]*\)/g, ' ');
    for (const w of wert.matchAll(/(?<![\w-])([a-z]+)(?![\w-])/gi)) {
      if (FARBNAMEN.has(w[1].toLowerCase())) aus.push(w[1]);
    }
  }
  return aus;
}

const ALTER_NAME = /var\(\s*--v-([a-zA-Z0-9-]+)/g;
const VERBOTEN = [
  ['SEITEN_TOKENS', /\bSEITEN_TOKENS\b/g],
  ['SEITEN_TEXT', /\bSEITEN_TEXT\b/g],
  ['SEITEN_ROUNDED', /\bSEITEN_ROUNDED\b/g],
  ['ladeSeitenSchriften', /\bladeSeitenSchriften\b/g],
  ['seitenFamilie', /\bseitenFamilie\b/g],
  ['FARBEN[', /(?<![A-Z_])FARBEN\[/g],
  ['FARBEN.', /(?<![A-Z_])FARBEN\./g],
  ['WERTE[', /(?<![A-Z_])WERTE\[/g],
  ['AKZENT_STUFEN', /\bAKZENT_STUFEN\b/g],
  ['Verlauf', /(?:linear|radial|conic)-gradient/g],
  ['prefers-color-scheme', /prefers-color-scheme/g],
];

// ---------- Regeln S1 bis S6 (Etappe 9, Runde 2): freie Laenge, Rundung, Schatten, Schriftgroesse, Zeit, Akzent auf Puder ----------
// Bekannte Grenzen, mit Absicht nicht gebaut: (1) Werte, die aus Konstanten gerechnet werden (`${X}px`, `${KNOPF_BREITE + 7}px`) sieht S1 nicht, gerechnete Lagen sind gewollt;
// nur bei der Zeit (S5) zaehlt die eingesetzte Konstante `${X}ms` als Fund. (2) Zuweisungen in JS (`el.style.animationDuration = ...`, `style.setProperty(...)` mit anderem Namen als einer
// Deklaration) sieht keine Regel ausser S1 am woertlichen Wert. (3) Schreibweisen mit anderen Vorsilben als `-webkit-` (`-moz-`) sind nicht erfasst.
const norm = (s) => s.replace(/\s+/g, ' ').trim();
// Wert einer Deklaration: bis `;`, `}` oder Gravis, eingesetzte Teile `${...}` bleiben ganz drin.
const DEKL_WERT = '((?:\\$\\{[^}]*\\}|[^;{}`])*)';
/** Alle Deklarationen mit einer der Eigenschaften (Muster) im Text: { prop, wert, index }. */
function dekls(t, propMuster) {
  const aus = [];
  for (const m of t.matchAll(new RegExp(`(?<![\\w-])(${propMuster})\\s*:\\s*${DEKL_WERT}`, 'gi'))) aus.push({ prop: m[1].toLowerCase(), wert: norm(m[2]), index: m.index });
  return aus;
}
/** Kontext eines Treffers an Stelle idx: die Deklaration, in der er steht (ab der Eigenschaft, bis `;`, `{`, `}` oder Gravis), Leerraum vereinheitlicht; dazu ihr Anfang. */
function deklKontext(t, idx) {
  const pre = t.slice(Math.max(0, idx - 300), idx);
  let letzte = null;
  for (const p of pre.matchAll(/(?<![\w-])(-{0,2}[a-z][a-z-]*)\s*:/gi)) letzte = p;
  let start = idx;
  if (letzte && !/[;}`]/.test(pre.slice(letzte.index).replace(/\$\{[^}]*\}/g, ''))) start = idx - pre.length + letzte.index;
  const rohr = t.slice(start, idx + 100);
  return { start, kontext: norm(/^(?:\$\{[^}]*\}|[^;{}`])*/.exec(rohr)[0]).replace(/^(-{0,2}[a-z][a-z-]*)\s*:\s*/i, '$1: ').slice(0, 120) };
}
const FREI_PX = /(?<![\w.#])-?\d*\.?\d+px\b/gi;
const RUND_ERLAUBT = new Set(['var(--v-ecke-steuer)', 'var(--v-ecke-flaeche)', '0']);
const SCHRIFT_ERLAUBT = /^var\(--v-g-(?:12|14|16|20|28|40)\)$/;
/** Teilt einen Wert an Leerraum ausserhalb von Klammern. */
function stuecke(wert) {
  const aus = [];
  let tiefe = 0;
  let a = 0;
  for (let i = 0; i < wert.length; i++) {
    if (wert[i] === '(') tiefe++;
    else if (wert[i] === ')') tiefe--;
    else if (wert[i] === ' ' && tiefe === 0) {
      if (i > a) aus.push(wert.slice(a, i));
      a = i + 1;
    }
  }
  if (a < wert.length) aus.push(wert.slice(a));
  return aus;
}
/** Teil vor dem ersten Schraegstrich ausserhalb von Klammern. */
function vorSchraeg(wort) {
  let tiefe = 0;
  for (let i = 0; i < wort.length; i++) {
    if (wort[i] === '(') tiefe++;
    else if (wort[i] === ')') tiefe--;
    else if (wort[i] === '/' && tiefe === 0) return wort.slice(0, i);
  }
  return wort;
}
/** Groessenteil der Kurzform `font`: das erste Stueck, das weder Gewicht noch Stil ist, vor einem Schraegstrich. Leer, wenn es keins gibt. */
function schriftGroesse(wert) {
  for (const s of stuecke(wert)) {
    if (/^(?:italic|oblique|normal|bold|bolder|lighter|small-caps)$/i.test(s) || /^\d+$/.test(s) || /^var\(--v-gw-[a-z0-9-]+\)$/.test(s)) continue;
    return vorSchraeg(s);
  }
  return '';
}
/** S6: Regeln, die Text in f-akzent auf einen Grund f-puder, f-puder-zart oder f-blase setzen (Selektor als Treffer). */
function akzentAufPuder(t) {
  const aus = [];
  const flach = t.replace(/\$\{[^}]*\}/g, '$X');
  for (const m of flach.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const wert = (p) => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]*)`, 'gi');
    const farbe = [...m[2].matchAll(wert('color'))].map((x) => norm(x[1]).replace(/\s*!important$/i, ''));
    const grund = [...m[2].matchAll(wert('background(?:-color)?'))].map((x) => norm(x[1])).join(' ');
    if (farbe.includes('var(--v-f-akzent)') && /var\(--v-f-(?:puder|puder-zart|blase)\)/.test(grund)) aus.push(norm(m[1].split('`').pop()));
  }
  return aus;
}

/** Sucht in einem Quelltext (Kommentare zaehlen nicht) und gibt Funde als { art, treffer } zurueck. */
function suche(text) {
  const t = ohneKommentare(text);
  const funde = [];
  // `kontext` ist der Text ab dem Treffer (bis 60 Zeichen): Ausnahmen gelten je Treffer, nie je Datei.
  const kon = (m) => t.slice(m.index, m.index + 60);
  for (const m of t.matchAll(HEX)) funde.push({ art: 'Farbwert', treffer: m[0], kontext: kon(m) });
  for (const m of t.matchAll(FUNKTION)) funde.push({ art: 'Farbfunktion', treffer: m[0], kontext: kon(m) });
  for (const n of farbnamen(t)) funde.push({ art: 'Farbname', treffer: n, kontext: n });
  for (const m of t.matchAll(ALTER_NAME)) {
    if (!ERLAUBTE_NAMEN.has(m[1])) funde.push({ art: 'alter Name', treffer: `--v-${m[1]}`, kontext: kon(m) });
  }
  for (const [art, muster] of VERBOTEN) {
    for (const m of t.matchAll(muster)) funde.push({ art, treffer: m[0], kontext: kon(m) });
  }
  // S1 freie Laenge (Regeln 6 und 18): jeder woertliche Pixelwert, auch in clamp(), calc(), blur(), Media-Abfragen; 0px zaehlt mit.
  // Ein Fund je Deklaration (mehrere Werte in einer Deklaration stehen im Treffer), denn eine Ausnahme nennt die ganze Deklaration.
  const frei = new Map();
  for (const m of t.matchAll(FREI_PX)) {
    const { start, kontext } = deklKontext(t, m.index);
    if (!frei.has(start)) frei.set(start, { art: 'freie Laenge', treffer: [], kontext });
    frei.get(start).treffer.push(m[0]);
  }
  for (const f of frei.values()) funde.push({ ...f, treffer: f.treffer.join(' ') });
  // S2 Rundung (Regel 4): nur Steuerelement, Flaeche und 0; Pille und 50% sind Funde (Pille nur am Schalter).
  for (const d of dekls(t, '(?:-webkit-)?border(?:-[a-z]+)*-radius')) {
    if (stuecke(d.wert.replace(/\//g, ' / ')).some((s) => s !== '/' && !RUND_ERLAUBT.has(s))) funde.push({ art: 'Rundung', treffer: `${d.prop}: ${d.wert}`, kontext: `${d.prop}: ${d.wert}` });
  }
  // S3 Schatten (Regel 5): jede Deklaration mit einem Wert ausser none.
  for (const d of dekls(t, 'box-shadow|text-shadow|(?:-webkit-)?(?:backdrop-)?filter')) {
    if (d.wert !== 'none') funde.push({ art: 'Schatten', treffer: `${d.prop}: ${d.wert}`, kontext: `${d.prop}: ${d.wert}` });
  }
  // S4 Schriftgroesse (Regel 6): font-size nur var(--v-g-12|14|16|20|28|40) oder inherit; die Kurzform font mit Groesse nur aus var(--v-g-...).
  for (const d of dekls(t, 'font-size|font')) {
    if (d.wert === 'inherit') continue;
    const ok = d.prop === 'font-size' ? SCHRIFT_ERLAUBT.test(d.wert) : SCHRIFT_ERLAUBT.test(schriftGroesse(d.wert));
    if (!ok) funde.push({ art: 'Schriftgroesse', treffer: `${d.prop}: ${d.wert}`, kontext: `${d.prop}: ${d.wert}` });
  }
  // S5 Zeit (Regel 12): woertliche Zeit (auch 0s) oder eingesetzte Konstante; erlaubt sind nur var(--v-dauer) und none.
  for (const d of dekls(t, '(?:-webkit-)?(?:transition(?:-duration)?|animation(?:-duration)?)')) {
    if (/(?<![\w.-])\d*\.?\d+m?s\b/i.test(d.wert) || /\$\{[^}]*\}\s*m?s\b/i.test(d.wert)) funde.push({ art: 'Zeit', treffer: `${d.prop}: ${d.wert}`, kontext: `${d.prop}: ${d.wert}` });
  }
  // S6 Akzent auf Puder (Regel 1): Text in f-akzent in einer Regel mit Grund f-puder, f-puder-zart oder f-blase.
  for (const sel of akzentAufPuder(t)) funde.push({ art: 'Akzent auf Puder', treffer: sel, kontext: sel });
  return funde;
}

// Benannte Ausnahmen, jede einzeln mit Datei und Grund. `treffer` ist eine Zeichenkette, die im Quelltext der Datei stehen muss.
const AUSNAHMEN = [
  {
    datei: 'src/schleier/rose-farbe.ts',
    art: 'FARBEN.',
    grund: 'ZENSUR_SCHWARZ und PRUEF_WEISS lesen FARBEN.schwarz und FARBEN.weiss: deckendes Schwarz der Zensur und reines Weiss der Bildpruefung, nie ein Ton der Gestalt.',
    muster: ['FARBEN.schwarz', 'FARBEN.weiss'],
    anzahl: 2,
  },
  {
    datei: 'src/schleier/rose-farbe.ts',
    art: 'Farbfunktion',
    grund: 'mitDeckkraft baut den Text `rgba(r, g, b, a)` aus Kanaelen eines Tons der Rose: eine Rechnung, kein Gestaltungswert.',
    muster: ['rgba(${r}, ${g}, ${b}, ${a})'],
    anzahl: 1,
  },
  {
    datei: 'src/schleier/video-zeichner.ts',
    art: 'seitenFamilie',
    grund: 'Die Zensur malt ihr Wort weiter in der alten Wort-Schrift (Vertrag E9e Abschnitt 2), nicht Teil der Gestalt.',
    muster: ['seitenFamilie }', "seitenFamilie('VEIL Rounded')"],
    anzahl: 4,
  },
  {
    datei: 'src/schleier/video-zonen-verwalter.ts',
    art: 'ladeSeitenSchriften',
    grund: 'Der Verwalter laedt die alte Wort-Schrift der Zensur, die der Zeichner (seitenFamilie) malt.',
    muster: ['ladeSeitenSchriften, ', 'ladeSeitenSchriften()'],
    anzahl: 2,
  },
  {
    datei: 'entrypoints/content/style.css',
    art: 'Farbwert',
    grund: 'Seitengrund unter der Galerie: eine feste CSS-Datei ohne Import, kann keine Variable und kein TypeScript lesen. Erlaubt nur, wenn der Hexwert gleich ROSE_HELL[f-grund] ist (eigener Test).',
    muster: ['#'],
    gleich: 'f-grund',
  },
  {
    datei: 'src/schleier/video-kopie.ts',
    art: 'Farbfunktion',
    grund: "Vergleich eines berechneten Stils mit 'rgba(0, 0, 0, 0)' (nicht gesetzt): kein Gestaltungswert.",
    muster: ["rgba(0, 0, 0, 0)'"],
    anzahl: 1,
  },
  {
    datei: 'src/schleier/video-leinwand.ts',
    art: 'Farbfunktion',
    grund: "Vergleich eines berechneten Stils mit 'rgba(0, 0, 0, 0)' und 'transparent' (nicht gesetzt): kein Gestaltungswert.",
    muster: ["rgba(0, 0, 0, 0)'"],
    anzahl: 1,
  },
];

// Neue Ausnahmen der Runde 2 (Regeln S1 bis S6), getrennt von den alten. Jeder Treffer einzeln: `muster` ist [Deklaration, Anzahl] mit der GANZEN Deklaration ("eigenschaft: wert", Leerraum vereinheitlicht; bei Zeichenketten der Treffer samt Umgebung), gleich und nie nur der Anfang, und die Anzahl gilt je Muster.
const AUSNAHMEN_R2 = [
  {
    datei: 'src/riegel/stil.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/spirale/ansicht.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/meldungen/ansicht.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/werbung/etikett-menue.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/schleier/meldung.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/besuche/besuche.ts',
    art: 'Schatten',
    grund: 'Schwebende helle Karte (Regel 5: Schatten nur fuer Schwebendes): genau der eine weiche Schatten der Rose, var(--v-schatten-vorschau), nie ein eigener Wert.',
    muster: [
      ['box-shadow: var(--v-schatten-vorschau)', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'Schatten',
    grund: 'Unschaerfe hinter dem Riegel (Entscheidung C6): sie verdeckt die Seite, Sicherheit vor Gestalt. Die erste Zeile ist die Merkmalsabfrage @supports, keine Deklaration.',
    muster: [
      ['backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))', 1],
      ['-webkit-backdrop-filter: blur(10px) saturate(1.2)', 1],
      ['backdrop-filter: blur(10px) saturate(1.2)', 1],
    ],
  },
  {
    datei: 'entrypoints/content/style.css',
    art: 'Schatten',
    grund: 'filter: blur(40px) IST das Verdecken der Galerie unter dem Schleier, kein Gestaltungswert.',
    muster: [
      ['filter: blur(40px) !important', 1],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'Schatten',
    grund: 'Lesehilfe: dunkler Saum um Schrift ueber Mias eigenem Werbebild (C17, C18), die Flaeche hat fremde, feste Hintergruende.',
    muster: [
      ['text-shadow: 0 1px 4px color-mix(in srgb, var(--v-f-schleier-schwarz) 60%, transparent)', 1],
      ['text-shadow: 0 1px 4px color-mix(in srgb, var(--v-f-schleier-schwarz) 70%, transparent)', 2],
    ],
  },
  {
    datei: 'src/blitz/blitz.ts',
    art: 'Schatten',
    grund: 'text-shadow ist die Kontur des Blitzworts ueber beliebigen Seiten (hell oder dunkel), keine Gestaltung einer Flaeche.',
    muster: [
      ['text-shadow: 0 0 0.06em ${KONTUR}', 1],
    ],
  },
  {
    datei: 'src/schleier/freilegen.ts',
    art: 'Schatten',
    grund: 'box-shadow: 0 0 0 ... am Fokus ist ein zweiter Ring ohne Unschaerfe (Doppelring, sichtbar auf hellem und dunklem Grund), kein Schatten.',
    muster: [
      ['box-shadow: 0 0 0 var(--v-fokus-breite) var(--v-f-schleier-schwarz)', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'Rundung',
    grund: 'Runde Zeichen (.tippbar, .kreis), keine Flaeche und kein Steuerelement; 50% ist hier der Kreis.',
    muster: [
      ['border-radius: 50%', 2],
    ],
  },
  {
    datei: 'src/schleier/rose-wurzel.ts',
    art: 'Rundung',
    grund: 'Marke (.v-marke-feld) ist ein rundes Zeichen, keine Flaeche und kein Steuerelement: die Pille gehoert hier der Marke.',
    muster: [
      ['border-radius: var(--v-ecke-pille)', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'Zeit',
    grund: 'transition: background-color 0s gegen Blitze beim Faerben der Karte: gerade KEINE Bewegung, die Null ist die Absicht.',
    muster: [
      ['transition: background-color 0s', 1],
    ],
  },
  {
    datei: 'src/titel/frueh.ts',
    art: 'Zeit',
    grund: 'Sicherheitsfrist des Titel-Verbergens (FRIST_MS), keine Bewegung der Gestalt.',
    muster: [
      ['animation: veilTitelFrei ${FRIST_MS}ms linear 1 forwards', 1],
    ],
  },
  {
    datei: 'src/spirale/ansicht.ts',
    art: 'Schriftgroesse',
    grund: 'Der Satz der Spirale waechst mit dem Fenster (clamp mit vw), eine Stufe der Leiter passt nicht zu einem Satz ueber dem ganzen Bild.',
    muster: [
      ['font: var(--v-gw-text) clamp(18px, 3vw, 28px)/1.3 var(--v-fam-titel)', 1],
    ],
  },
  {
    datei: 'src/blitz/blitz.ts',
    art: 'Schriftgroesse',
    grund: 'Die Groesse des Blitzworts folgt dem Fenster (clamp mit vw), nicht der Leiter der Rose.',
    muster: [
      ['font: 400 clamp(32px, 8vw, 96px)/1.1 \'${SCHICHT_SERIF}\', system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif', 1],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'Schriftgroesse',
    grund: 'Die Schrift der Werbeflaeche skaliert mit der Flaeche (clamp mit Container-Einheiten), eine Stufe der Leiter passt nicht.',
    muster: [
      ['font-size: clamp(14px,8.5cqmin,34px)', 1],
      ['font-size: clamp(12px,4.6cqmin,16px)', 1],
      ['font-size: clamp(12px,5cqmin,16px)', 1],
      ['font-size: clamp(14px,11cqw,32px)', 1],
      ['font-size: clamp(11px,7.5cqw,15px)', 1],
      ['font-size: clamp(12px,8.5cqw,16px)', 1],
      ['font-size: clamp(13px,24cqh,30px)', 1],
      ['font-size: clamp(11px,14cqh,15px)', 1],
      ['font-size: clamp(12px,16cqh,16px)', 1],
      ['font-size: clamp(11px,34cqh,18px)', 1],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'Schriftgroesse',
    grund: 'Kennzeichnung und Fusszeile der Werbeflaeche tragen 12px (C17), fremde, feste Masse der Flaeche.',
    muster: [
      ['font-size: 12px', 1],
      ['font: var(--v-gw-stark) 12px/16px var(--v-fam-text)', 1],
    ],
  },
  {
    datei: 'entrypoints/content/style.css',
    art: 'freie Laenge',
    grund: 'blur(40px) ist das Verdecken der Galerie, kein Gestaltungswert.',
    muster: [
      ['filter: blur(40px) !important', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Unschaerfe hinter dem Riegel (Entscheidung C6, sie verdeckt die Seite); die beiden Werte in der Merkmalsabfrage @supports sind die Probe, ob der Browser sie kann.',
    muster: [
      ['backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))', 1],
      ['-webkit-backdrop-filter: blur(1px)))', 1],
      ['-webkit-backdrop-filter: blur(10px) saturate(1.2)', 1],
      ['backdrop-filter: blur(10px) saturate(1.2)', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Figur und Bildmasse des Riegels (Chibi 72, 96 px, Kreis 150 px, Sprechblasen-Hoehe 64 und Wortfeld 84 px): feste Masse einer Zeichnung, keine Abstandsleiter.',
    muster: [
      ['min-height: 64px', 1],
      ['width: 72px', 1],
      ['max-height: 96px', 1],
      ['height: 96px', 1],
      ['min-height: 84px', 1],
      ['width: 150px', 1],
      ['height: 150px', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Kartenbreite 480px ist gleich var(--v-dialog-breite): koennte auf den Namen umziehen, nach 1.0.',
    muster: [
      ['max-width: 480px', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Antwortzaehler 28px ist gleich var(--v-zeichen-mass): koennte auf den Namen umziehen, nach 1.0.',
    muster: [
      ['width: 28px', 1],
      ['height: 28px', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Feinmasse am Zeichen: Spitze der Sprechblase (-4px, gleich negativ var(--v-ab-4)), Atemraum des Hilfe-Links in der Erklaerung (2px), Unterstreichung des pinken Worts (4px, 6px) und 1px der verborgenen Ansage.',
    muster: [
      ['left: -4px', 1],
      ['text-decoration-thickness: 4px', 1],
      ['text-underline-offset: 6px', 1],
      ['padding: 2px 0', 1],
      ['width: 1px', 1],
      ['height: 1px', 1],
    ],
  },
  {
    datei: 'src/riegel/stil.ts',
    art: 'freie Laenge',
    grund: 'Media-Grenze 520px des Riegels (Karte fuellt das Fenster); eine Grenze der Rose gibt es dafuer nicht.',
    muster: [
      ['max-width: 520px)', 1],
    ],
  },
  {
    datei: 'src/meldungen/ansicht.ts',
    art: 'freie Laenge',
    grund: 'Randbalken der Karte (4px, gleich var(--v-ab-4): koennte auf den Namen umziehen, nach 1.0) und das Chibi (56px), feste Masse einer Zeichnung.',
    muster: [
      ['width: 4px', 1],
      ['width: 56px', 1],
      ['height: 56px', 1],
    ],
  },
  {
    datei: 'src/spirale/ansicht.ts',
    art: 'freie Laenge',
    grund: 'Satz der Spirale und Karte folgen dem Fenster (min mit vw, clamp), Kartenbreite 440px, Knopfbasis 140px: Masse einer Flaeche ueber dem ganzen Bild.',
    muster: [
      ['max-width: min(80vw, 560px)', 1],
      ['font: var(--v-gw-text) clamp(18px, 3vw, 28px)/1.3 var(--v-fam-titel)', 1],
      ['max-width: 440px', 1],
      ['flex: 1 1 140px', 1],
    ],
  },
  {
    datei: 'src/blitz/blitz.ts',
    art: 'freie Laenge',
    grund: 'Die Groesse des Blitzworts folgt dem Fenster (clamp mit vw), nicht der Leiter.',
    muster: [
      ['font: 400 clamp(32px, 8vw, 96px)/1.1 \'${SCHICHT_SERIF}\', system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif', 1],
    ],
  },
  {
    datei: 'src/werbung/etikett-menue.ts',
    art: 'freie Laenge',
    grund: 'Kennzeichnung (button.k) bleibt klein, damit sie den Werbe-Knopf nicht verdeckt (C17): 24px liegen unter var(--v-ziel), auch am Finger; als Fund der Runde 2 gemeldet, Entscheidung nach 1.0. Das Menue (200 bis 280px, Knopf 36px, am Finger var(--v-ziel)) hat feste Masse wie die Werbeflaeche. Die beiden 0px sind der Messausgangspunkt vor dem Platzieren des Menues.',
    muster: [
      ['min-height: 24px', 1],
      ['min-width: 24px', 1],
      ['min-width: 200px', 1],
      ['max-width: min(280px,calc(100vw - 16px))', 1],
      ['min-height: 36px', 1],
      ['0px\'', 2],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'freie Laenge',
    grund: 'Die Werbeflaeche hat fremde, feste Masse: Breiten, Hoehen und Abstaende der Zeichen und Zeilen in Pixeln, 12px an Kennzeichnung und Fusszeile (C17).',
    muster: [
      ['padding: 26px 5cqmin 4cqmin', 1],
      ['width: 30px', 1],
      ['height: 30px', 1],
      ['font-size: 12px', 1],
      ['width: 14px', 1],
      ['height: 14px', 1],
      ['padding-top: 28px', 1],
      ['padding: 44px 8cqw 14px', 1],
      ['width: 26px', 1],
      ['height: 26px', 1],
      ['padding: 12px 14px 0', 1],
      ['padding: 25px 8px 0 8px', 1],
      ['width: 24px', 1],
      ['height: 24px', 1],
      ['padding-top: 26px', 1],
      ['font: var(--v-gw-stark) 12px/16px var(--v-fam-text)', 1],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'freie Laenge',
    grund: 'Die Schrift der Werbeflaeche skaliert mit der Flaeche (clamp mit Container-Einheiten).',
    muster: [
      ['font-size: clamp(14px,8.5cqmin,34px)', 1],
      ['font-size: clamp(12px,4.6cqmin,16px)', 1],
      ['font-size: clamp(12px,5cqmin,16px)', 1],
      ['font-size: clamp(14px,11cqw,32px)', 1],
      ['font-size: clamp(11px,7.5cqw,15px)', 1],
      ['font-size: clamp(12px,8.5cqw,16px)', 1],
      ['font-size: clamp(13px,24cqh,30px)', 1],
      ['font-size: clamp(11px,14cqh,15px)', 1],
      ['font-size: clamp(12px,16cqh,16px)', 1],
      ['font-size: clamp(11px,34cqh,18px)', 1],
    ],
  },
  {
    datei: 'src/werbung/werbung.ts',
    art: 'freie Laenge',
    grund: 'Lesehilfe: dunkler Saum um Schrift ueber Mias eigenem Werbebild (C17, C18), die Flaeche hat fremde, feste Hintergruende.',
    muster: [
      ['text-shadow: 0 1px 4px color-mix(in srgb, var(--v-f-schleier-schwarz) 60%, transparent)', 1],
      ['text-shadow: 0 1px 4px color-mix(in srgb, var(--v-f-schleier-schwarz) 70%, transparent)', 2],
    ],
  },
  {
    datei: 'src/ersatz/galerie.ts',
    art: 'freie Laenge',
    grund: 'Spaltenbreite der Galerie (980px), Chibi (150px), Kachelbreite des Rasters (190px) und Media-Grenze 480px: Masse der Seite, keine Abstandsleiter. 480px koennte auf var(--v-dialog-breite) umziehen, nach 1.0.',
    muster: [
      ['max-width: 980px', 1],
      ['max-width: 150px', 1],
      ['max-height: 150px', 1],
      ['grid-template-columns: repeat(auto-fill, minmax(190px, 1fr))', 1],
      ['max-width: 480px)', 1],
    ],
  },
  {
    datei: 'src/schleier/konstanten.ts',
    art: 'freie Laenge',
    grund: 'Rand der Beobachtung (rootMargin `.. % 0px`), eine Rechnung des Beobachters, keine Gestalt.',
    muster: [
      ['0px', 1],
    ],
  },
  {
    datei: 'src/schleier/lage.ts',
    art: 'freie Laenge',
    grund: 'Messbild der Lage: der Host wird kurz auf 100 mal 100 px gesetzt und das Verhaeltnis gemessen, keine sichtbare Gestalt.',
    muster: [
      ['100px\', \'important\')', 2],
    ],
  },
  {
    datei: 'src/schleier/meldung.ts',
    art: 'freie Laenge',
    grund: 'Ort der Meldung (16px vom Rand, Breite bis 320px) und Chibi (48px): feste Masse einer schwebenden Karte und einer Zeichnung.',
    muster: [
      ['right: 16px', 1],
      ['bottom: 16px', 1],
      ['max-width: min(320px, calc(100vw - 32px))', 1],
      ['width: 48px', 1],
      ['height: 48px', 1],
    ],
  },
  {
    datei: 'src/schleier/rose-wurzel.ts',
    art: 'freie Laenge',
    grund: 'SCHICHT_HANDY: die eine Handy-Grenze 699px der Schichten (Media-Abfrage als Text), die die Wurzel und die Bestandstests teilen.',
    muster: [
      ['max-width: 699px)\'', 1],
    ],
  },
  {
    datei: 'src/schleier/video-etikett.ts',
    art: 'freie Laenge',
    grund: 'Container-Abfrage 239px: ab dieser Breite des Videos bleibt das Etikett weg, Platzregel des Etiketts, keine Gestalt.',
    muster: [
      ['max-width: 239px)', 1],
    ],
  },
  {
    datei: 'src/besuche/besuche.ts',
    art: 'freie Laenge',
    grund: 'Media-Grenze 420px der Karte und Ort des Hosts (24px vom unteren Rand, Breite bis Fenster minus 32px): feste Masse einer schwebenden Karte.',
    muster: [
      ['max-width: 420px)', 1],
      ['24px\'], [\'top\', \'auto\'], [\'right\', \'auto\'], [\'width\', \'max-content\'], [\'max-width\', \'calc(10', 1],
      ['32px)\'], [\'height\', \'auto\'], [\'margin\', \'0\'], [\'padding\', \'0\'], [\'border\', \'0\'], [\'overflo', 1],
    ],
  },
];

// Zaehlung der Ausnahmen der Runde 2 des letzten Aufrufs von `filtere`: Schluessel `datei|art|muster`.
let letzteR2 = new Map();
/** Nimmt einen Fund aus, wenn seine ganze Deklaration (kontext) gleich einem Muster ist und die Zahl dieses Musters noch nicht verbraucht ist. */
function nimmR2(datei, f, verbraucht) {
  for (const a of AUSNAHMEN_R2) {
    if (a.datei !== datei || a.art !== f.art) continue;
    for (const [m, n] of a.muster) {
      const k = `${a.datei}|${a.art}|${m}`;
      if (f.kontext === m && (verbraucht.get(k) ?? 0) < n) {
        verbraucht.set(k, (verbraucht.get(k) ?? 0) + 1);
        return true;
      }
    }
  }
  return false;
}

function dateien(ordner) {
  const aus = [];
  const abs = join(wurzel, ordner);
  for (const name of readdirSync(abs)) {
    const p = join(abs, name);
    const st = statSync(p);
    if (st.isDirectory()) aus.push(...dateien(join(ordner, name)));
    else if (ENDUNGEN.test(name)) aus.push(join(ordner, name));
  }
  return aus;
}

/**
 * Zieht die Ausnahmen je TREFFER ab: ein Fund ist erlaubt, wenn sein Kontext mit einem Muster der Ausnahme beginnt, und nur so oft, wie die
 * Ausnahme `anzahl` nennt (ohne `anzahl`: der Hexwert-Fall `gleich`, der seinen eigenen Test hat). Jeder weitere Treffer bleibt ein Fund.
 */
function filtere(datei, text) {
  const rest = [];
  const verbraucht = new Map();
  const verbrauchtR2 = (letzteR2 = new Map());
  for (const f of suche(text)) {
    const ausnahme = AUSNAHMEN.find(
      (a) => a.datei === datei && a.art === f.art && (a.gleich ? f.treffer.toLowerCase() === ROSE_HELL[a.gleich].toLowerCase() : a.muster.some((m) => f.kontext.startsWith(m))) && (a.gleich || (verbraucht.get(a) ?? 0) < a.anzahl),
    );
    if (ausnahme) {
      verbraucht.set(ausnahme, (verbraucht.get(ausnahme) ?? 0) + 1);
      continue;
    }
    if (nimmR2(datei, f, verbrauchtR2)) continue;
    rest.push(f);
  }
  return { rest, verbraucht };
}

/** Alle Funde je Datei, Ausnahmen abgezogen. Dazu die Zahl der je Ausnahme verbrauchten Treffer. */
function alleFunde() {
  const je = new Map();
  const benutzt = new Map();
  for (const ordner of BEREICH) {
    for (const datei of dateien(ordner)) {
      const text = readFileSync(join(wurzel, datei), 'utf8');
      const { rest, verbraucht } = filtere(datei, text);
      for (const [a, n] of verbraucht) benutzt.set(a, (benutzt.get(a) ?? 0) + n);
      if (rest.length > 0) je.set(datei, rest);
    }
  }
  return { je, benutzt };
}

test('Suche: Gegenproben, jeder Verstoss einzeln wird gemeldet, ein sauberer Text nicht', () => {
  const sauber = "const css = `.a { color: var(--v-f-text); background: color-mix(in srgb, var(--v-f-grund) 92%, transparent); } #frage { margin: var(--v-ab-8); }`;";
  assert.deepEqual(suche(sauber), []);
  const verstoesse = [
    ['Farbwert', "const c = '#fff';"],
    ['Farbwert', "const c = '#ABCD';"],
    ['Farbwert', 'a { color: #ff4fa3; }'],
    ['Farbwert', 'a { color: #ff4fa3cc; }'],
    ['Farbfunktion', 'a { color: rgb(1, 2, 3); }'],
    ['Farbfunktion', 'a { color: rgba(1, 2, 3, 0.5); }'],
    ['Farbfunktion', 'a { color: hsl(10 20% 30%); }'],
    ['Farbfunktion', 'a { color: hsla(10, 20%, 30%, 0.5); }'],
    ['alter Name', 'a { color: var(--v-rosa-700); }'],
    ['alter Name', 'a { color: var( --v-text ); }'],
    ['SEITEN_TOKENS', "import { SEITEN_TOKENS } from 'x';"],
    ['SEITEN_TEXT', 'const f = SEITEN_TEXT;'],
    ['SEITEN_ROUNDED', 'const f = SEITEN_ROUNDED;'],
    ['ladeSeitenSchriften', 'void ladeSeitenSchriften();'],
    ['FARBEN[', "const c = FARBEN['x'];"],
    ['FARBEN.', 'const c = FARBEN.weiss;'],
    ['WERTE[', "const c = WERTE['x'];"],
    ['AKZENT_STUFEN', 'const c = AKZENT_STUFEN[0];'],
    ['Verlauf', 'a { background: linear-gradient(red, blue); }'],
    ['Verlauf', 'a { background: radial-gradient(red, blue); }'],
    ['Verlauf', 'a { background: conic-gradient(red, blue); }'],
    ['prefers-color-scheme', '@media (prefers-color-scheme: dark) { a { top: 0; } }'],
    // Fund W2: weitere Farbfunktionen und Farbnamen in Farb-Eigenschaften
    ['Farbfunktion', 'a { color: oklch(60% 0.2 10); }'],
    ['Farbfunktion', 'a { color: oklab(60% 0.1 0.1); }'],
    ['Farbfunktion', 'a { color: lab(50% 20 30); }'],
    ['Farbfunktion', 'a { color: lch(50% 20 30); }'],
    ['Farbfunktion', 'a { color: hwb(10 20% 30%); }'],
    ['Farbfunktion', 'a { color: color(display-p3 1 0 0); }'],
    ['Farbname', 'a { color: white; background: black; }'],
    ['Farbname', 'a { background-color: hotpink; }'],
    ['Farbname', 'a { border: 1px solid red; }'],
    ['Farbname', 'a { outline-color: gold }'],
    ['Farbname', 'a { fill: tomato; stroke: navy; }'],
    ['Farbname', 'a { box-shadow: 0 0 4px gray; text-shadow: 0 0 2px silver; }'],
    ['Farbname', "const s = { caret-color: pink, accent-color: teal };"],
  ];
  for (const [art, text] of verstoesse) {
    const funde = suche(text);
    assert.ok(
      funde.some((f) => f.art === art),
      `nicht gemeldet (${art}): ${text} -> ${JSON.stringify(funde)}`,
    );
  }
  // Kommentare zaehlen nicht, Zeichenketten schon.
  assert.deepEqual(suche('// color: #ff00aa;\n/* rgba(0,0,0,1) und var(--v-rosa-700) */\nconst a = 1;'), []);
  assert.equal(suche("const u = 'https://example.org/#ff00aa'; const x = 1; // rgb(0,0,0)").some((f) => f.art === 'Farbfunktion'), false);
  // Erlaubte Rose-Namen werden nicht gemeldet, ein erfundener schon.
  assert.deepEqual(suche('a { color: var(--v-f-text); gap: var(--v-ab-8); }'), []);
  assert.equal(suche('a { color: var(--v-f-gibtsnicht); }').length, 1);
  // Erlaubte Werte bleiben ohne Fund: Variablen, transparent, currentColor, inherit, none, color-mix mit Variablen, Woerter ausserhalb von Farb-Eigenschaften.
  const erlaubt = [
    'a { color: var(--v-f-text); background: transparent; border: var(--v-strich) solid var(--v-f-linie-steuer); }',
    'a { fill: currentColor; stroke: none; color: inherit; outline: none; box-shadow: none; }',
    'a { background: color-mix(in srgb, var(--v-f-grund) 92%, transparent); }',
    "const t = 'Test red line'; const lokalAb = 1; lokalAb(2); label('x'); a { margin: 0 }",
  ];
  for (const text of erlaubt) assert.deepEqual(suche(text), [], text);
});

test('Suche: Gegenproben S1 bis S6, jeder Verstoss wird gemeldet, die erlaubten Texte nicht', () => {
  const arten = (text) => suche(text).map((f) => f.art);
  const verstoesse = [
    // S1 freie Laenge
    ['freie Laenge', '.a { min-height:44px; }'],
    ['freie Laenge', '.a { padding: 0 12px; }'],
    ['freie Laenge', '.a { margin: 0px; }'],
    ['freie Laenge', '.a { width: calc(100% - 20px); }'],
    ['freie Laenge', '.a { font-size: clamp(14px, 3vw, 28px); }'],
    ['freie Laenge', '.a { filter: blur(4px); }'],
    ['freie Laenge', '@media (max-width: 520px) { .a { top: 0; } }'],
    ['freie Laenge', '.a { left: -4px; }'],
    // S2 Rundung
    ['Rundung', '.a { border-radius: 6px; }'],
    ['Rundung', '.a { border-radius: 50%; }'],
    ['Rundung', '.a { border-radius: var(--v-ecke-pille); }'],
    ['Rundung', '.a { border-top-left-radius: 8px; }'],
    ['Rundung', '.a { border-radius: var(--v-ecke-steuer) 4px; }'],
    // S3 Schatten
    ['Schatten', '.a { box-shadow: 0 2px 8px var(--v-f-text); }'],
    ['Schatten', '.a { filter: blur(4px); }'],
    ['Schatten', '.a { text-shadow: 0 1px var(--v-ab-4) var(--v-f-text); }'],
    ['Schatten', '.a { backdrop-filter: blur(var(--v-ab-8)); }'],
    ['Schatten', '.a { -webkit-backdrop-filter: blur(var(--v-ab-8)); }'],
    ['Schatten', '.a { box-shadow: var(--v-schatten-klein); }'],
    // S4 Schriftgroesse
    ['Schriftgroesse', '.a { font-size: 13px; }'],
    ['Schriftgroesse', '.a { font: 600 15px/1 x; }'],
    ['Schriftgroesse', '.a { font-size: 1rem; }'],
    ['Schriftgroesse', '.a { font-size: var(--v-g-13); }'],
    ['Schriftgroesse', '.a { font: var(--v-gw-stark) clamp(1rem, 2vw, 2rem)/1.2 var(--v-fam-text); }'],
    // S5 Zeit
    ['Zeit', '.a { transition: opacity 250ms ease-out; }'],
    ['Zeit', 'const css = `.a { transition: opacity ${EINBLEND_MS}ms ease-out; }`;'],
    ['Zeit', '.a { animation: a 2s linear; }'],
    ['Zeit', '.a { transition: background-color 0s; }'],
    ['Zeit', '.a { transition-duration: .3s; }'],
    ['Zeit', '.a { animation-duration: 1.5s; }'],
    // S6 Akzent auf Puder
    ['Akzent auf Puder', '.a { background: var(--v-f-puder); color: var(--v-f-akzent); }'],
    ['Akzent auf Puder', '.a { color: var(--v-f-akzent); background-color: var(--v-f-puder-zart); }'],
    ['Akzent auf Puder', '.a { background: var(--v-f-blase); color: var(--v-f-akzent); }'],
    ['Akzent auf Puder', 'const c = `.k.richtig .w { color: var(--v-f-akzent); background: var(--v-f-puder); }`;'],
    // K1: Gross- und Kleinschreibung, Vorsilbe -webkit-, !important
    ['freie Laenge', '.a { MIN-HEIGHT: 44PX; }'],
    ['freie Laenge', '.a { width: 44Px; }'],
    ['Rundung', '.a { BORDER-RADIUS: 50%; }'],
    ['Rundung', '.a { -webkit-border-radius: 50%; }'],
    ['Rundung', '.a { -webkit-border-top-left-radius: 6px; }'],
    ['Schatten', '.a { BOX-SHADOW: 0 2px var(--v-f-text); }'],
    ['Schatten', '.a { FILTER: blur(4px); }'],
    ['Schriftgroesse', '.a { FONT-SIZE: 13px; }'],
    ['Schriftgroesse', '.a { FONT: 600 15px/1 x; }'],
    ['Zeit', '.a { TRANSITION: opacity 200ms; }'],
    ['Zeit', '.a { transition: opacity 200MS; }'],
    ['Zeit', '.a { -webkit-transition: opacity 200ms; }'],
    ['Zeit', '.a { -webkit-animation: a 2s linear; }'],
    ['Zeit', '.a { -webkit-animation-duration: 2S; }'],
    ['Akzent auf Puder', '.a { BACKGROUND: var(--v-f-puder); COLOR: var(--v-f-akzent); }'],
    ['Akzent auf Puder', '.a { background: var(--v-f-puder); color: var(--v-f-akzent) !important; }'],
    ['Akzent auf Puder', '.a { background: var(--v-f-blase) !important; color: var(--v-f-akzent)!important; }'],
  ];
  for (const [art, text] of verstoesse) assert.ok(arten(text).includes(art), `nicht gemeldet (${art}): ${text} -> ${JSON.stringify(suche(text))}`);
  // jede Art meldet mindestens zwei Verstoesse, sonst waere eine Gegenprobe zu schmal
  for (const art of ['freie Laenge', 'Rundung', 'Schatten', 'Schriftgroesse', 'Zeit', 'Akzent auf Puder']) assert.ok(verstoesse.filter((v) => v[0] === art).length >= 2, art);
  // die Meldung nennt den Treffer
  assert.equal(suche('.a { padding: 0 12px; }').find((f) => f.art === 'freie Laenge').treffer, '12px');
  assert.equal(suche('.a { font: 600 15px/1 x; }').find((f) => f.art === 'Schriftgroesse').treffer, 'font: 600 15px/1 x');
  assert.equal(suche('.a { margin: 0 4px 8px; }').find((f) => f.art === 'freie Laenge').treffer, '4px 8px');
  // der alte Wortlaut der beiden von C gerichteten Stellen wird gemeldet, der neue nicht
  assert.ok(arten('.d .kn { min-height:44px; }').includes('freie Laenge'));
  assert.ok(arten('const css = `.m { transition: opacity ${EINBLEND_MS}ms ease-out; }`;').includes('Zeit'));
  // Erlaubtes bleibt ohne Fund
  const erlaubt = [
    '.a { min-height: var(--v-ziel); }',
    '.a { border-radius: var(--v-ecke-steuer); }',
    '.a { border-radius: var(--v-ecke-flaeche) 0 0 var(--v-ecke-flaeche); }',
    '.a { border-radius: 0; }',
    '.a { box-shadow: none; text-shadow: none; filter: none; backdrop-filter: none; -webkit-backdrop-filter: none; }',
    '.a { font-size: var(--v-g-14); } .b { font-size: inherit; } .c { font-size: var(--v-g-40); }',
    '.a { font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); }',
    '.a { font: inherit; }',
    '.a { transition: opacity var(--v-dauer) var(--v-kurve); }',
    '.a { transition: none; animation: none; }',
    '.a { animation: dreh linear infinite; }',
    '.a { transition: opacity calc(var(--v-dauer) * 2) var(--v-kurve); }',
    '.a { background: var(--v-f-puder); color: var(--v-f-akzent-tief); }',
    '.a { background: var(--v-f-flaeche); color: var(--v-f-akzent); }',
    '.a { background: var(--v-f-puder); color: var(--v-f-text); } .b { color: var(--v-f-akzent); }',
    '.a { padding: var(--v-ab-8) var(--v-ab-16); margin: 0; width: 100%; max-width: var(--v-dialog-breite); }',
  ];
  for (const text of erlaubt) assert.deepEqual(suche(text), [], text);
  // eine Regel mit Akzent und eine mit Puder, getrennt, ist kein Fund
  assert.deepEqual(arten('.a { color: var(--v-f-akzent); } .b { background: var(--v-f-puder); }'), []);
  // Kommentare zaehlen nicht
  assert.deepEqual(suche('/* width: 12px; border-radius: 6px; */\n// transition: opacity 250ms;\nconst a = 1;'), []);
});

test('Suche: S1 bis S5 je Datei, eine neue Abweichung in einer Datei mit Ausnahmen wird gemeldet, eine bekannte nicht', () => {
  // bekannte Deklaration: gemeldet wird erst der Treffer ueber die Zahl hinaus
  assert.equal(filtere('src/riegel/stil.ts', '.a { width: 72px; }').rest.length, 0);
  // die Zahl gilt je Muster: die zweite Kopie derselben Deklaration ist ein Fund, auch wenn die Gruppe noch Platz haette (K3)
  assert.equal(filtere('src/riegel/stil.ts', '.a { width: 72px; }\n.b { width: 72px; }').rest.length, 1);
  // ein Tausch innerhalb einer Gruppe wird gemeldet: `padding: 2px 0` weg und dafuer ein zweites `left: -4px`
  assert.equal(filtere('src/riegel/stil.ts', '.a { left: -4px; }\n.b { left: -4px; }').rest.length, 1);
  // ein Muster gilt nur ganz (K2): ein Anhang hinter dem erlaubten Schatten oder am Blitzwort ist ein Fund
  assert.equal(filtere('src/spirale/ansicht.ts', '.a { box-shadow: var(--v-schatten-vorschau), 0 0 0 var(--v-ab-8) var(--v-f-akzent); }').rest.filter((f) => f.art === 'Schatten').length, 1);
  assert.equal(filtere('src/blitz/blitz.ts', 'a { text-shadow: 0 0 0.06em ${KONTUR}, 0 0 4px red; }').rest.filter((f) => f.art === 'Schatten').length, 1);
  assert.equal(filtere('src/riegel/stil.ts', '.a { width: 72px !important; }').rest.length, 1);
  // anderer Wert: Fund
  assert.equal(filtere('src/riegel/stil.ts', '.a { width: 73px; }').rest.length, 1);
  assert.equal(filtere('src/werbung/werbung.ts', '.a { padding: 3px; }').rest.length, 1);
  // dieselbe Deklaration in einer anderen Datei: Fund
  assert.equal(filtere('src/quiz/quiz.ts', '.a { width: 72px; }').rest.length, 1);
  // der eine weiche Schatten der Rose steht nur in sechs Dateien; ein anderer Schatten oder eine siebte Datei ist ein Fund
  assert.equal(filtere('src/spirale/ansicht.ts', '.a { box-shadow: var(--v-schatten-vorschau); }').rest.length, 0);
  assert.equal(filtere('src/spirale/ansicht.ts', '.a { box-shadow: 0 2px 8px var(--v-f-text); }').rest.filter((f) => f.art === 'Schatten').length, 1);
  assert.equal(filtere('src/riegel/riegel.ts', '.a { box-shadow: var(--v-schatten-vorschau); }').rest.length, 1);
  // Zeit: weder 250ms noch die eingesetzte Konstante noch 0s in einer Datei ohne Ausnahme
  assert.equal(filtere('src/meldungen/ansicht.ts', '.a { transition: opacity ${EINBLEND_MS}ms ease-out; }').rest.filter((f) => f.art === 'Zeit').length, 1);
  assert.equal(filtere('src/meldungen/ansicht.ts', '.a { transition: opacity 250ms; }').rest.filter((f) => f.art === 'Zeit').length, 1);
  assert.equal(filtere('src/riegel/stil.ts', '.a { transition: background-color 0s; }').rest.filter((f) => f.art === 'Zeit').length, 0);
  assert.equal(filtere('src/riegel/stil.ts', '.a { transition: opacity 0s; }').rest.filter((f) => f.art === 'Zeit').length, 1);
  // Rundung: die Pille gehoert nur der Marke
  assert.equal(filtere('src/schleier/rose-wurzel.ts', '.a { border-radius: var(--v-ecke-pille); }').rest.length, 0);
  assert.equal(filtere('src/schleier/meldung.ts', '.a { border-radius: var(--v-ecke-pille); }').rest.length, 1);
  // Schrift: eine Stufe der Leiter in jeder Datei erlaubt, eine freie Groesse nicht
  assert.equal(filtere('src/quiz/quiz.ts', '.a { font-size: var(--v-g-20); }').rest.length, 0);
  assert.equal(filtere('src/quiz/quiz.ts', '.a { font-size: 17px; }').rest.length, 2);
});

test('Ausnahmen je Treffer: ein zusaetzlicher Treffer in einer Datei mit Ausnahme wird gemeldet (Fund W2)', () => {
  for (const a of AUSNAHMEN.filter((x) => !x.gleich)) {
    const m = a.muster[0];
    const genau = Array.from({ length: a.anzahl }, () => `x = ${m};`).join('\n');
    // die erlaubte Zahl gilt, ein Treffer mehr (auch mit anderem Wert) nicht
    assert.deepEqual(filtere(a.datei, genau).rest, [], `${a.datei}: erlaubte Zahl wird gemeldet`);
    assert.equal(filtere(a.datei, `${genau}\nx = ${m};`).rest.length, 1, `${a.datei}: ein Treffer mehr wird nicht gemeldet`);
  }
  assert.equal(filtere('src/schleier/video-kopie.ts', "bg !== 'rgba(0, 0, 0, 0)'; const c = 'rgba(255, 0, 0, 1)';").rest.length, 1);
  assert.equal(filtere('src/schleier/rose-farbe.ts', 'const z = FARBEN.rosa; const s = FARBEN.schwarz;').rest.length, 1);
  assert.equal(filtere('src/schleier/rose-farbe.ts', 'const c = `rgba(255, 0, 0, 1)`;').rest.length, 1);
  // eine Ausnahme gilt nie fuer eine andere Datei
  assert.equal(filtere('src/riegel/riegel.ts', "bg !== 'rgba(0, 0, 0, 0)'").rest.length, 1);
});

test('Suche: Namen kommen aus werte.ts und enthalten die Rose, nicht die alten', () => {
  for (const n of ['f-text', 'f-akzent', 'ab-8', 'ecke-flaeche', 'ziel', 'fam-titel', 'gw-stark', 'schatten-vorschau', 'ikon-mass']) {
    assert.ok(ERLAUBTE_NAMEN.has(n), n);
  }
  for (const n of ['rosa-700', 'text', 'leise', 'glas', 'verlauf-akzent', 'schatten', 'r-m', 'fingerziel', 'schrift-text']) {
    assert.equal(ERLAUBTE_NAMEN.has(n), false, n);
  }
});

test('Suche: jede benannte Ausnahme hat einen Grund und trifft wirklich etwas', () => {
  for (const a of AUSNAHMEN) assert.ok(a.grund.length > 20 && a.muster.length > 0, a.datei);
  const { benutzt } = alleFunde();
  for (const a of AUSNAHMEN.filter((x) => !x.gleich)) assert.equal(benutzt.get(a), a.anzahl, `Ausnahme ohne genaue Wirkung (veraltet oder zu weit?): ${a.datei} ${a.art}`);
});

test('Suche R2: jede benannte Ausnahme der Runde 2 hat einen Grund und trifft wirklich etwas, je Muster genau', () => {
  for (const a of AUSNAHMEN_R2) assert.ok(a.grund.length > 20 && a.muster.length > 0 && a.muster.every(([m, n]) => m.length > 0 && n >= 1), `${a.datei} ${a.art}`);
  const benutzt = new Map();
  for (const ordner of BEREICH) {
    for (const datei of dateien(ordner)) {
      filtere(datei, readFileSync(join(wurzel, datei), 'utf8'));
      for (const [k, n] of letzteR2) benutzt.set(k, (benutzt.get(k) ?? 0) + n);
    }
  }
  for (const a of AUSNAHMEN_R2) for (const [m, n] of a.muster) assert.equal(benutzt.get(`${a.datei}|${a.art}|${m}`) ?? 0, n, `Ausnahme ohne genaue Wirkung (veraltet oder zu weit?): ${a.datei} ${a.art} ${m}`);
  // jeder verbrauchte Schluessel gehoert zu einem Muster, und kein Muster steht zweimal in derselben Datei und Art
  const schluessel = AUSNAHMEN_R2.flatMap((a) => a.muster.map(([m]) => `${a.datei}|${a.art}|${m}`));
  assert.equal(new Set(schluessel).size, schluessel.length, 'ein Muster steht zweimal');
  assert.equal([...benutzt.keys()].every((k) => schluessel.includes(k)), true);
});

test('Ausnahmen R2 je Treffer: die Zahl je Muster gilt genau, ein Treffer mehr (auch mit anderem Muster der Gruppe) wird gemeldet', () => {
  for (const a of AUSNAHMEN_R2) {
    const eigene = (r) => r.filter((f) => f.art === a.art);
    for (const [m, n] of a.muster) {
      const genau = Array.from({ length: n }, () => `x = ${m};`).join('\n');
      assert.deepEqual(eigene(filtere(a.datei, genau).rest), [], `${a.datei}: erlaubte Zahl wird gemeldet: ${m}`);
      // ein Probetext kann mehrere Funde der Art tragen (die Merkmalsabfrage @supports hat zwei Pixelwerte): jeder Fund der zusaetzlichen Kopie zaehlt
      const proKopie = eigene(suche(`x = ${m};`)).length;
      assert.ok(proKopie >= 1, `${a.datei}: das Muster loest keinen Fund aus: ${m}`);
      assert.equal(eigene(filtere(a.datei, `${genau}\nx = ${m};`).rest).length, proKopie, `${a.datei}: ein Treffer mehr wird nicht gemeldet: ${m}`);
      // dasselbe Muster in einer Datei ohne diese Ausnahme ist ein Fund
      assert.ok(eigene(filtere('src/quiz/quiz.ts', `x = ${m};`).rest).length >= 1, `${m}: in quiz.ts nicht gemeldet`);
    }
  }
});

test('Ausnahme style.css: der Hexwert des Seitengrunds ist gleich ROSE_HELL[f-grund]', () => {
  const text = ohneKommentare(readFileSync(join(wurzel, 'entrypoints/content/style.css'), 'utf8'));
  const werte = [...text.matchAll(HEX)].map((m) => m[0].toLowerCase());
  assert.ok(werte.length > 0, 'Gegenprobe: die Ausnahme hat einen Gegenstand');
  for (const w of werte) assert.equal(w, ROSE_HELL['f-grund'].toLowerCase());
});

test('Suche Bereich C: Riegel und Quiz sind sauber', () => {
  const { je } = alleFunde();
  for (const [datei, funde] of je) {
    if (datei.startsWith('src/riegel/') || datei.startsWith('src/quiz/')) assert.fail(`${datei}: ${JSON.stringify(funde)}`);
  }
});

test('Suche Bereich C: kein Farbwert, kein alter Name, kein alter Zugriff', () => {
  const { je } = alleFunde();
  const zeilen = [];
  for (const [datei, funde] of je) {
    const zaehl = new Map();
    for (const f of funde) zaehl.set(`${f.art} ${f.treffer}`, (zaehl.get(`${f.art} ${f.treffer}`) ?? 0) + 1);
    zeilen.push(`${datei}: ${funde.length} (${[...zaehl].map(([k, n]) => `${k} x${n}`).join(', ')})`);
  }
  assert.equal(zeilen.length, 0, `Treffer in ${zeilen.length} Dateien:\n${zeilen.join('\n')}`);
});

// ---------- rose-farbe.ts ----------

test('rose: liefert den festen Wert der hellen Rose', () => {
  assert.equal(rose('f-text'), '#2e1824');
  assert.equal(rose('f-akzent'), '#c2186b');
  assert.equal(rose('f-flaeche'), '#ffffff');
  assert.equal(rose('f-schleier-schwarz'), '#24101b');
});

test('mische: an den Enden gleich dem Eingang, in der Mitte gerundet', () => {
  assert.equal(mische('f-schleier-schwarz', 'f-flaeche', 0), rose('f-schleier-schwarz'));
  assert.equal(mische('f-schleier-schwarz', 'f-flaeche', 1), '#ffffff');
  // (36+255)/2 = 145,5 -> 146 = 0x92; (16+255)/2 = 135,5 -> 136 = 0x88; (27+255)/2 = 141 = 0x8d
  assert.equal(mische('f-schleier-schwarz', 'f-flaeche', 0.5), '#92888d');
  // ausserhalb von 0 bis 1 wird begrenzt
  assert.equal(mische('f-schleier-schwarz', 'f-flaeche', -3), rose('f-schleier-schwarz'));
  assert.equal(mische('f-schleier-schwarz', 'f-flaeche', 7), '#ffffff');
  assert.match(mische('f-schleier-wort', 'f-akzent', 0.35), /^#[0-9a-f]{6}$/);
});

test('mitDeckkraft: rgba aus dem Hexwert, Deckkraft auf 0 bis 1 begrenzt, Fehler bei kaputtem Hexwert', () => {
  assert.equal(mitDeckkraft('#24101b', 0.5), 'rgba(36, 16, 27, 0.5)');
  assert.equal(mitDeckkraft('#24101b', 1), 'rgba(36, 16, 27, 1)');
  assert.equal(mitDeckkraft('#24101b', 0), 'rgba(36, 16, 27, 0)');
  assert.equal(mitDeckkraft('#24101b', 2), 'rgba(36, 16, 27, 1)');
  assert.equal(mitDeckkraft('#24101b', -1), 'rgba(36, 16, 27, 0)');
  assert.equal(mitDeckkraft(rose('f-flaeche'), 0.7), 'rgba(255, 255, 255, 0.7)');
  for (const kaputt of ['#fff', 'rot', '', '#24101', '#24101bff', '24101b', '#gg0000', 'transparent']) {
    assert.throws(() => mitDeckkraft(kaputt, 0.5), /rose-farbe/, kaputt);
  }
});

// ---------- ROSE_WURZEL ----------

// Fund N1: eine Seite kann Namen der Rose registrieren (`CSS.registerProperty`, `@property`) und Werte am Host auslesen. Darum: feste Werte als Text,
// nur die Handy-Groessen bleiben Variablen, mit Zufallsnamen, innerhalb der Wurzel deklariert.
const HANDY_SCHLUESSEL = Object.keys(ROSE_HANDY);

/** Meldet Stil-Texte, in denen noch eine Variable der Rose mit festem Namen (`--v-`) steht. */
function ohneFesteNamen(text) {
  return [...text.matchAll(/--v-[a-z0-9-]+/g)].map((m) => m[0]);
}

test('roseFest: jeder Schluessel aus ROSE_HELL wird ersetzt, danach steht kein --v- mehr', () => {
  const probe = Object.keys(ROSE_HELL)
    .map((k) => `a { x: var(--v-${k}); }`)
    .join('\n');
  const fest = roseFest(probe);
  assert.deepEqual(ohneFesteNamen(fest), []);
  assert.equal(ohneFesteNamen(probe).length, Object.keys(ROSE_HELL).length, 'Gegenprobe: der Probetext selbst traegt alle Namen');
  // Farben fest
  assert.ok(fest.includes(`a { x: ${ROSE_HELL['f-akzent']}; }`));
  assert.ok(fest.includes(`a { x: ${ROSE_HELL['ab-8']}; }`));
  // Schriftnamen auf die Namen dieser Seite
  assert.ok(fest.includes(`'${SCHICHT_SERIF}', Georgia, serif`));
  assert.ok(fest.includes(`'${SCHICHT_SANS}'`));
  assert.equal(fest.includes("'VEIL Serif'"), false);
  // Handy-Namen behalten eine Variable mit Zufallsteil
  for (const k of HANDY_SCHLUESSEL) assert.ok(fest.includes(`var(--v${HANDY_ZUFALL}-${k})`), k);
  assert.equal(HANDY_SCHLUESSEL.length > 10, true);
  // Mischung bleibt gueltig
  assert.equal(roseFest('a { background: color-mix(in srgb, var(--v-f-grund) 92%, transparent); }'), `a { background: color-mix(in srgb, ${ROSE_HELL['f-grund']} 92%, transparent); }`);
});

test('roseFest: idempotent, unbekannter Name bleibt stehen und wird gemeldet', () => {
  const t = 'a { w: var(--v-ziel); c: var(--v-f-text); f: var(--v-fam-titel); }';
  assert.equal(roseFest(roseFest(t)), roseFest(t));
  assert.equal(roseFest('a { c: var(--v-gibtsnicht); }'), 'a { c: var(--v-gibtsnicht); }');
  assert.deepEqual(ohneFesteNamen(roseFest('a { c: var(--v-gibtsnicht); }')), ['--v-gibtsnicht']);
});

test('Zufallsteil: lang genug, nur Kleinbuchstaben und Ziffern, nicht HOST_ZUFALL, nicht in den Schriftnamen', () => {
  assert.match(HANDY_ZUFALL, /^[a-z0-9]{26,}$/);
  assert.notEqual(HANDY_ZUFALL, HOST_ZUFALL);
  assert.equal(HANDY_ZUFALL.includes(HOST_ZUFALL), false);
  assert.equal(HOST_ZUFALL.includes(HANDY_ZUFALL), false);
  assert.equal(SCHICHT_SERIF.includes(HANDY_ZUFALL), false);
  assert.equal(SCHICHT_SANS.includes(HANDY_ZUFALL), false);
});

test('ROSE_WURZEL: am :host kein Wert der Rose, nur color-scheme light', () => {
  const hostBloecke = [...ROSE_WURZEL.matchAll(/:host\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(hostBloecke.length, 1);
  assert.equal(hostBloecke[0].trim(), 'color-scheme: light !important;');
  for (const b of hostBloecke) assert.equal(b.includes('--v'), false);
  assert.equal(ROSE_WURZEL.includes('color-scheme: dark'), false);
});

test('ROSE_WURZEL: Handy-Namen mit Zufallsteil an *, einmal mit Rechner-Wert, einmal im @media mit Handy-Wert; kein --v- ohne Zufallsteil', () => {
  assert.deepEqual(ohneFesteNamen(ROSE_WURZEL), []);
  const deklariert = [...ROSE_WURZEL.matchAll(new RegExp(`--v${HANDY_ZUFALL}-([a-z0-9-]+):\\s*([^;]+);`, 'g'))];
  assert.equal(deklariert.length, 2 * HANDY_SCHLUESSEL.length, 'genau je Schluessel zwei Deklarationen');
  const medienStart = ROSE_WURZEL.indexOf('@media (pointer: coarse), (max-width: 699px)');
  assert.ok(medienStart > 0);
  const fest = ROSE_WURZEL.slice(0, medienStart);
  const handy = ROSE_WURZEL.slice(medienStart, ROSE_WURZEL.indexOf('.v-ikon {'));
  for (const k of HANDY_SCHLUESSEL) {
    assert.ok(fest.includes(`--v${HANDY_ZUFALL}-${k}: ${ROSE_HELL[k]};`), `Rechner-Wert ${k}`);
    assert.ok(handy.includes(`--v${HANDY_ZUFALL}-${k}: ${ROSE_HANDY[k]};`), `Handy-Wert ${k}`);
  }
  // an allen Knoten innerhalb der Wurzel, nicht am :host; Reihenfolge: Handy nach Rechner (gleiche Spezifitaet, spaeter gewinnt)
  assert.ok(fest.includes('*, *::before, *::after { --v'));
  assert.ok(handy.includes('*, *::before, *::after { --v'));
});

test('ROSE_WURZEL: Zeichen-Regeln fest, ruhige Bewegung, keine Regel auf prefers-color-scheme', () => {
  assert.equal(ROSE_WURZEL.includes('prefers-color-scheme'), false);
  for (const regel of ['.v-ikon {', '.v-ikon-klein {', '.v-marke-feld {', '.v-marke-feld.klein {']) assert.ok(ROSE_WURZEL.includes(regel), regel);
  assert.ok(ROSE_WURZEL.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(ROSE_WURZEL.includes(`background: ${ROSE_HELL['f-akzent']};`), 'Marke-Feld traegt den festen Akzent');
});

test('Stil-Text der Schichten, der sich importieren laesst (Riegel): kein --v- ohne Zufallsteil', () => {
  for (const [name, text] of [['RIEGEL_CSS', RIEGEL_CSS]]) {
    assert.ok(text.length > 500, name);
    assert.deepEqual(ohneFesteNamen(text), [], name);
    assert.ok(text.includes(`var(--v${HANDY_ZUFALL}-ziel)`), `${name} liest die Handy-Groesse mit Zufallsnamen`);
  }
  assert.ok(RIEGEL_CSS.includes(`:host { color-scheme: light !important; }`));
});

/** Quelltext-Regel: jede Datei, in der `var(--v-` vorkommt, schickt ihren Stil durch roseFest( oder roseAufgeloest(; bei roseFest darf `var(--v-` nur innerhalb des Aufrufs stehen. */
function stilPruefung(text) {
  if (!text.includes('var(--v-')) return [];
  const probleme = [];
  if (!/\broseFest\(|\broseAufgeloest\(/.test(text)) return ['kein roseFest( oder roseAufgeloest('];
  if (/\broseFest\(/.test(text) && !/\broseAufgeloest\(/.test(text)) {
    const rest = text.replace(/roseFest\(`[\s\S]*?`\)/g, '');
    if (ohneKommentare(rest).includes('var(--v-')) probleme.push('var(--v- ausserhalb von roseFest(`...`)');
  }
  return probleme;
}

test('Quelltext: jede Datei des Bereichs C mit var(--v- schickt den Stil durch roseFest oder roseAufgeloest', () => {
  const mit = [];
  for (const ordner of BEREICH) {
    for (const datei of dateien(ordner)) {
      const text = readFileSync(join(wurzel, datei), 'utf8');
      if (!ohneKommentare(text).includes('var(--v-')) continue;
      mit.push(datei);
      assert.deepEqual(stilPruefung(ohneKommentare(text)), [], datei);
    }
  }
  // die erwarteten Dateien (alle Schichten mit eigenem Stil), damit ein stilles Wegfallen der Suche auffaellt
  for (const d of ['src/riegel/stil.ts', 'src/spirale/ansicht.ts', 'src/meldungen/ansicht.ts', 'src/schleier/meldung.ts', 'src/schleier/freilegen.ts', 'src/besuche/besuche.ts', 'src/werbung/werbung.ts', 'src/werbung/etikett-menue.ts', 'src/ersatz/galerie.ts', 'src/schleier/video-etikett.ts', 'src/schleier/rose-wurzel.ts']) {
    assert.ok(mit.includes(d), `Suche findet ${d} nicht`);
  }
  console.log(`Quelltext-Pruefung (nicht importiert): ${mit.filter((d) => d !== 'src/riegel/stil.ts').join(', ')}`);
});

test('Gegenprobe: ein Stil-Text ohne roseFest wird gemeldet', () => {
  assert.equal(stilPruefung('const CSS = `a { color: var(--v-f-text); }`;').length, 1);
  assert.equal(stilPruefung('const CSS = roseFest(`a { color: var(--v-f-text); }`);').length, 0);
  assert.equal(stilPruefung('const A = roseFest(`a { color: var(--v-f-text); }`);\nconst B = `b { color: var(--v-f-text); }`;').length, 1);
  assert.deepEqual(ohneFesteNamen('a { color: var(--v-f-text); }'), ['--v-f-text']);
  assert.deepEqual(ohneFesteNamen(roseFest('a { color: var(--v-f-text); }')), []);
});
