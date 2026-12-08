// Suchtest ohne Browser fuer die Seiten-CSS der drei Seiten Popup, Willkommen und Hilfe (Vertrag Strom B, Abschnitt 2.2).
// Liest ALLE .css in entrypoints/popup, entrypoints/willkommen und entrypoints/hilfe (zur Laufzeit gesucht). Jede Regel hat einen Test auf den echten
// Dateien und eine Gegenprobe auf einem veraenderten Text: die Regel muss den Verstoss finden. Eine kleine Rose-gerechte Probe-CSS muss alle Regeln passieren.
// Solange die Seiten alt sind, ist der Test rot: das ist richtig so.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const wurzel = fileURLToPath(new URL('../../', import.meta.url));
const ORDNER = ['popup', 'willkommen', 'hilfe'];

function alleDateien(dir) {
  const aus = [];
  if (!existsSync(dir)) return aus;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) aus.push(...alleDateien(p));
    else aus.push(p);
  }
  return aus;
}
const rel = (p) => p.slice(wurzel.length);
const dateien = (ordner) => alleDateien(join(wurzel, 'entrypoints', ordner)).map((pfad) => ({ pfad: rel(pfad), text: readFileSync(pfad, 'utf8') }));
const CSS = ORDNER.flatMap((o) => dateien(o).filter((d) => d.pfad.endsWith('.css')).map((d) => ({ ...d, ordner: o })));
const ALLE = ORDNER.flatMap((o) => dateien(o).map((d) => ({ ...d, ordner: o })));

// ---------- gueltige Namen aus tokens-rose.css (zur Laufzeit gelesen) ----------
const TOKENS = readFileSync(join(wurzel, 'src/oberflaeche/design/tokens-rose.css'), 'utf8');
const TOKEN_NAMEN = new Set([...TOKENS.matchAll(/(--v-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));

// ---------- ein kleiner Zerleger fuer CSS (abgeschrieben aus bausteine-rose.test.mjs) ----------
const ohneKommentare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

function deklarationen(text) {
  const aus = [];
  let tiefe = 0;
  let anfang = 0;
  const schnitt = (stueck) => {
    const i = stueck.indexOf(':');
    if (i > 0) {
      const prop = stueck.slice(0, i).trim();
      aus.push({ prop: prop.startsWith('--') ? prop : prop.toLowerCase(), wert: stueck.slice(i + 1).trim() });
    }
  };
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    if (z === '(') tiefe++;
    else if (z === ')') tiefe--;
    else if (z === ';' && tiefe === 0) {
      schnitt(text.slice(anfang, i));
      anfang = i + 1;
    }
  }
  if (text.slice(anfang).trim()) schnitt(text.slice(anfang));
  return aus;
}

const BLOCK_AT = /^@(media|supports|layer|container)\b/i;
function zerlege(css) {
  let text = ohneKommentare(css);
  const regeln = [];
  const bilder = [];
  const ats = [];
  // At-Regeln ohne Block (@import, @layer a, b; @charset, @namespace) vor dem Zerlegen heraus, sonst schlucken sie die naechste Regel
  text = text.replace(/@(import|layer|charset|namespace)\b[^{};]*;/gi, (m) => {
    ats.push({ kopf: m.trim().replace(/;$/, ''), innen: '' });
    return ' ';
  });
  const block = (t, lage) => {
    let i = 0;
    while (i < t.length) {
      const j = t.indexOf('{', i);
      if (j < 0) break;
      const kopf = t.slice(i, j).trim();
      let d = 1;
      let k = j + 1;
      while (k < t.length && d > 0) {
        if (t[k] === '{') d++;
        else if (t[k] === '}') d--;
        k++;
      }
      const innen = t.slice(j + 1, k - 1);
      // @media, @supports, @layer und @container: der Inhalt wird aufgeloest, die Lage ist die Reihe der Koepfe
      if (BLOCK_AT.test(kopf)) block(innen, lage ? `${lage} ${kopf}` : kopf);
      else if (/^@(-webkit-)?keyframes/i.test(kopf)) bilder.push({ kopf, innen });
      else regeln.push({ selektoren: kopf.split(',').map((x) => x.trim()).filter(Boolean), decls: deklarationen(innen), media: lage ?? null, kopf, verschachtelt: innen.includes('{') });
      i = k;
    }
  };
  block(text, null);
  return { regeln, bilder, ats, text };
}

const ohneVar = (wert) => wert.replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'VAR');
const ohneText = (wert) => wert.replace(/"[^"]*"|'[^']*'/g, '""');

// Rueckfaelle: var(--x, wert)
function rueckfaelle(wert) {
  const aus = [];
  for (const m of wert.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)\s*,/g)) {
    let d = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < wert.length && d > 0) {
      if (wert[i] === '(') d++;
      else if (wert[i] === ')') d--;
      i++;
    }
    aus.push({ name: m[1], rueckfall: wert.slice(start, i - 1).trim() });
  }
  return aus;
}

// Alle 148 benannten CSS-Farben, als ganzes Wort in jedem Wert (Gross und Klein egal; `tan(` ist die Funktion, kein Farbname)
export const FARB_LISTE = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' ');
const FARBNAMEN = new RegExp(`(?<![-\\w])(${FARB_LISTE.join('|')})(?![-\\w(])`, 'i');
const FARBFUNKTION = /\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;
const FREIE_LAENGE = /(?<![\w.-])-?\d*\.?\d+(px|rem|em|pt|ch|ex|cm|mm|in|pc|vmin|vmax|svh|lvh|dvh|vi|vb|ms|s)\b/i;
const letzterTeil = (sel) => sel.split(/[\s>+~]+/).filter(Boolean).pop() ?? '';
const grundKlasse = (sel) => letzterTeil(sel).replace(/\[[^\]]*\]/g, '').replace(/::?[a-z-]+(\([^)]*\))?/g, '');

// ---------- genaue Namen (Vertrag 2.2): ein einfaches Glied des Selektors (Klasse, Kennung oder Elementname) muss GANZ in der Liste stehen ----------
// Pille: nur Zustandszeichen (runder Haken der Checkliste), Fortschritt und Stufenmarken; der Schalter selbst kommt aus rose.css
export const PILLE_NAMEN = new Set(['zustand-zeichen', 'v-zustand-zeichen', 'v-haken', 'checkliste-punkt', 'fortschritt', 'v-fortschritt', 'v-fortschritt-fuellung', 'progress', 'stufenmarke', 'stufenmarken', 'griff-stufen']);
// Titelschrift (Serif): nur Ueberschriften und Mias grosser Satz und der kleine Titel auf dem Titelblatt
export const TITEL_NAMEN = new Set(['h1', 'h2', 'h3', 'satz', 'titel-klein', 'schritt-titel']);
// g-12: nur Etikett, Tastenkuerzel, Version
export const G12_NAMEN = new Set(['etikett', 'kuerzel', 'pause-kuerzel', 'version', 'taste']);
function gliederVon(sel) {
  const rein = sel.replace(/\[[^\]]*\]/g, '').replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, '');
  return [...rein.matchAll(/[.#]?([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
}
const gliederIn = (sel, liste) => gliederVon(sel).some((g) => liste.has(g));

const BEDIENBAR = /\.v-(knopf|schalter-knopf|auswahl-feld|regler-eingabe|feld-eingabe|wahl-karte|stufe|chip|auf-kopf|frage)(?![\w-])|^(button|input|select|textarea|a|summary)(?![\w-])/;
// Kennungen bedienbarer Elemente: aus den drei index.html (button, a, input, select, textarea, summary, [role=switch|radio|button|tab|checkbox]) und aus den .ts-Dateien, die Knoepfe bauen
// (baueKnopf, createElement('button'|'a'), haengeSchalter, .knopf.id, .auswahl.id). Zur Laufzeit gelesen; die Gegenprobe unten prueft die Leser an Textkopien.
const ohneKommentareAlle = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/(\s)\/\/\s.*$/gm, '$1');
export function kennungenAusHtml(html) {
  const ids = new Set();
  for (const m of ohneKommentareAlle(html).matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const [, tag, attr] = m;
    const id = attr.match(/\sid="([^"]+)"/)?.[1];
    if (!id) continue;
    if (/^(button|a|input|select|textarea|summary)$/i.test(tag) || /\srole="(switch|radio|button|tab|checkbox|menuitem)"/.test(attr)) ids.add(id);
  }
  return ids;
}
export function kennungenAusTs(ts) {
  const text = ohneKommentareAlle(ts);
  const ids = new Set();
  for (const m of text.matchAll(/haengeSchalter\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  // Hilfsfunktionen der Seiten, die einen Knopf mit Kennung bauen: knopf('id', ...) und linkKnopf('id', ...)
  for (const m of text.matchAll(/\b(?:knopf|linkKnopf)\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  for (const m of text.matchAll(/\bknoten\(\s*['"](?:button|a)['"]\s*,[^()]*?,\s*['"]([^'"]+)['"]\s*\)/g)) ids.add(m[1]);
  for (const m of text.matchAll(/\b\w+\.(?:knopf|auswahl)\.id\s*=\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  const knoepfe = [...text.matchAll(/const\s+(\w+)\s*=\s*(?:baueKnopf\(|(?:document\.)?createElement\(\s*['"](?:button|a)['"]\s*\))/g)].map((m) => m[1]);
  for (const n of knoepfe) {
    for (const m of text.matchAll(new RegExp(`\\b${n}\\.(?:wurzel\\.)?id\\s*=\\s*['"]([^'"]+)['"]`, 'g'))) ids.add(m[1]);
  }
  return ids;
}
const SEITEN_DATEIEN = ORDNER.flatMap((o) => dateien(o));
export const BEDIENBAR_IDS = new Set([
  ...SEITEN_DATEIEN.filter((d) => d.pfad.endsWith('/index.html')).flatMap((d) => [...kennungenAusHtml(d.text)]),
  ...SEITEN_DATEIEN.filter((d) => d.pfad.endsWith('.ts')).flatMap((d) => [...kennungenAusTs(d.text)]),
]);
const kennungenVon = (sel) => [...grundKlasse(letzterTeilMitId(sel)).matchAll(/#([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
function letzterTeilMitId(sel) {
  return letzterTeil(sel);
}
const bedienbar = (sel, ids = BEDIENBAR_IDS) => BEDIENBAR.test(grundKlasse(sel)) || kennungenVon(sel).some((k) => ids.has(k));

// ---------- die Regeln, jede liefert eine Liste von Texten (leer = gut) ----------
const FARB_PROPS = /^(color|background-color|border(-[a-z]+)?-color|fill|stroke|caret-color|outline-color|text-decoration-color|accent-color|background)$/;
const FARB_ERLAUBT = /var\(--v-f-[a-z0-9-]+\)|transparent|currentColor|inherit|none/gi;

function r1Farbe(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      const w = ohneVar(ohneText(d.wert));
      if (/#[0-9a-fA-F]{3,8}\b/.test(w) || FARBFUNKTION.test(w) || FARBNAMEN.test(w)) aus.push(`R1 Farbwert in ${r.kopf}: ${d.prop}: ${d.wert}`);
      if (/url\(/i.test(d.wert)) aus.push(`R1 url( in ${r.kopf}: ${d.prop}`);
      for (const f of rueckfaelle(d.wert)) if (f.name.startsWith('--v-f-')) aus.push(`R1 Rueckfall an Farbe ${f.name} in ${r.kopf}`);
      if (FARB_PROPS.test(d.prop) && d.wert.replace(FARB_ERLAUBT, '').trim() !== '') aus.push(`R1 Farbe nicht aus --v-f-..., transparent, currentColor, inherit, none in ${r.kopf}: ${d.prop}: ${d.wert}`);
    }
  }
  for (const a of z.ats) if (/@import/.test(a.kopf) && /url\(/.test(a.kopf)) aus.push(`R1 url( in ${a.kopf}`);
  if (/url\(/.test(ohneKommentare(css)) && !aus.length) aus.push('R1 url( im Text');
  return aus;
}
function r2Verlauf(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (/gradient\(/i.test(d.wert)) aus.push(`R2 Verlauf in ${r.kopf}: ${d.prop}`);
      if (d.prop === 'backdrop-filter' || d.prop === '-webkit-backdrop-filter') aus.push(`R2 backdrop-filter in ${r.kopf}`);
      if (d.prop === 'filter' && d.wert !== 'var(--v-schatten-figur)' && d.wert !== 'none') aus.push(`R2 filter ${d.wert} in ${r.kopf}`);
      if (d.prop === '-webkit-filter') aus.push(`R2 -webkit-filter in ${r.kopf}`);
      if (d.prop === 'box-shadow' && d.wert !== 'none' && d.wert !== 'var(--v-schatten-vorschau)') aus.push(`R2 box-shadow ${d.wert} in ${r.kopf}`);
      if (d.prop === 'text-shadow' && d.wert !== 'none') aus.push(`R2 text-shadow ${d.wert} in ${r.kopf}`);
    }
  }
  return aus;
}
const BREITEN_OK = new Set([699, 700, 999, 1000, 1099, 1100, 1199, 1200]);
const HOEHEN_OK = new Set([799, 800]);
function r3Laengen(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) if (FREIE_LAENGE.test(ohneVar(ohneText(d.wert)))) aus.push(`R3 freie Laenge oder Zeit in ${r.kopf}: ${d.prop}: ${d.wert}`);
    if (r.media) {
      for (const m of r.media.matchAll(/(min|max)-(width|height)\s*:\s*(\d+(?:\.\d+)?)px/g)) {
        const ok = m[2] === 'width' ? BREITEN_OK.has(Number(m[3])) : HOEHEN_OK.has(Number(m[3]));
        if (!ok) aus.push(`R3 Grenze ${m[0]} nicht erlaubt in ${r.media}`);
      }
      const rest = r.media.replace(/(min|max)-(width|height)\s*:\s*\d+(\.\d+)?px/g, '');
      if (FREIE_LAENGE.test(rest)) aus.push(`R3 freie Laenge in ${r.media}`);
    }
  }
  for (const b of z.bilder) aus.push(`R3 ${b.kopf}`);
  return aus;
}
function r4Schrift(css) {
  const aus = [];
  const ETIKETT = (sel) => gliederIn(sel, G12_NAMEN);
  const TITEL = (sel) => gliederIn(sel, TITEL_NAMEN);
  for (const r of zerlege(css).regeln) {
    const eigen = (p) => r.decls.find((d) => d.prop === p)?.wert;
    const sel = r.selektoren.join(',');
    for (const d of r.decls) {
      const ort = `in ${r.kopf}`;
      if (d.prop === 'font') aus.push(`R4 Kurzwert font ${ort}`);
      if (d.prop === 'font-family' && !/^var\(--v-fam-(titel|text|stimme)\)$/.test(d.wert)) aus.push(`R4 font-family ${d.wert} ${ort}`);
      if (d.prop === 'font-family' && d.wert === 'var(--v-fam-titel)' && !r.selektoren.every(TITEL)) aus.push(`R4 fam-titel nur fuer Titel und Mias grossen Satz ${ort}`);
      if (d.prop === 'font-size') {
        if (!/^var\(--v-g-(12|14|16|20|28|40|schau)\)$/.test(d.wert)) aus.push(`R4 font-size ${d.wert} ${ort}`);
        else if (d.wert === 'var(--v-g-12)' && !r.selektoren.every(ETIKETT)) aus.push(`R4 g-12 nur fuer Etikett, Kuerzel und Version ${ort}`);
      }
      if (d.prop === 'line-height' && !/^var\(--v-z-(\d+|schau)\)$/.test(d.wert)) aus.push(`R4 line-height ${d.wert} ${ort}`);
      if (d.prop === 'font-weight' && !/^var\(--v-gw-(text|mittel|stark|wort)\)$/.test(d.wert)) aus.push(`R4 font-weight ${d.wert} ${ort}`);
      if (d.prop === 'font-style' && d.wert === 'italic' && eigen('font-family') !== 'var(--v-fam-stimme)') aus.push(`R4 kursiv nur in Mias Stimme ${ort}`);
    }
    if (eigen('font-size') === 'var(--v-g-12)' && /^(p|span|li|div|body|main)$/.test(sel)) aus.push(`R4 g-12 als Lesetext in ${r.kopf}`);
  }
  return aus;
}
function r5Ecken(css) {
  const aus = [];
  const OK = new Set(['var(--v-ecke-steuer)', 'var(--v-ecke-flaeche)', 'var(--v-ecke-pille)', '0', 'inherit']);
  for (const r of zerlege(css).regeln) {
    for (const d of r.decls) {
      if (!/^border(-[a-z]+)*-radius$/.test(d.prop)) continue;
      if (!OK.has(d.wert)) aus.push(`R5 ${d.prop} ${d.wert} in ${r.kopf}`);
      if (d.wert === 'var(--v-ecke-pille)') for (const s of r.selektoren) if (!gliederIn(s, PILLE_NAMEN)) aus.push(`R5 Pille an ${s}`);
      if (d.wert === 'var(--v-ecke-flaeche)') for (const s of r.selektoren) if (bedienbar(s)) aus.push(`R5 bedienbar ${s} muss ecke-steuer tragen`);
    }
  }
  return aus;
}
function r6Opacity(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) if (d.prop === 'opacity' && !['0', '1'].includes(d.wert)) aus.push(`R6 opacity ${d.wert} in ${r.kopf}`);
  return aus;
}
function r7Bewegung(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) for (const d of r.decls) if (/^(transition|animation)(-|$)/.test(d.prop) && d.wert !== 'none') aus.push(`R7 ${d.prop} in ${r.kopf}`);
  for (const b of z.bilder) aus.push(`R7 ${b.kopf}`);
  return aus;
}
// Benannte Ausnahme: der Seitentitel der Willkommen-Seite (tabIndex -1, bekommt den Fokus nur fuer die Ansage des Seitenwechsels) ist kein Bedienelement und
// hat keinen Ring. Gilt nur fuer genau diese Datei, genau diesen Selektor (allein, nicht in @media) und genau diese eine Deklaration.
export const OUTLINE_AUSNAHME = { datei: 'entrypoints/willkommen/willkommen.css', selektor: '#schritt-titel:focus', prop: 'outline', wert: 'none' };
// Zweite benannte Ausnahme: der Fokusring schlichter Verweise ohne v-Klasse (Hilfe: Verweise im Text, Popup: Verweis im Fusssatz). Der gemeinsame Ring in
// rose.css nennt sie nicht; die Werte sind genau die des gemeinsamen Rings. Die Ausnahme faellt weg, sobald rose.css `a:focus-visible` selbst nennt.
// Gilt nur fuer genau die Datei und den Selektor des Eintrags (allein, nicht in @media) und nur, wenn die Regel genau diese zwei Deklarationen hat.
export const RING_AUSNAHMEN = {
  eintraege: [
    { datei: 'entrypoints/hilfe/hilfe.css', selektor: '#inhalt a:focus-visible' },
    { datei: 'entrypoints/popup/popup.css', selektor: '#fuss-satz a:focus-visible' },
  ],
  decls: [['outline', 'var(--v-fokus-breite) solid var(--v-f-fokus)'], ['outline-offset', 'var(--v-fokus-abstand)']],
};
const istRingAusnahme = (r, datei) => RING_AUSNAHMEN.eintraege.some((e) => datei === e.datei && !r.media && r.selektoren.length === 1 && r.selektoren[0] === e.selektor)
  && r.decls.length === RING_AUSNAHMEN.decls.length && RING_AUSNAHMEN.decls.every(([prop, wert], i) => r.decls[i].prop === prop && r.decls[i].wert === wert);
function r8Outline(css, _ids, datei = null) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const ring = istRingAusnahme(r, datei);
    for (const d of r.decls) {
      if (!d.prop.startsWith('outline')) continue;
      const ausnahme = ring || (datei === OUTLINE_AUSNAHME.datei && !r.media && r.selektoren.length === 1 && r.selektoren[0] === OUTLINE_AUSNAHME.selektor && d.prop === OUTLINE_AUSNAHME.prop && d.wert === OUTLINE_AUSNAHME.wert);
      if (!ausnahme) aus.push(`R8 ${d.prop} in ${r.kopf}`);
    }
  }
  return aus;
}
// R15: kein CSS-Nesting. Ein Regelrumpf mit '{' hat eine verschachtelte Regel, die R8 und R9 nicht sehen (zum Beispiel `& ~ * { outline: none; }`).
function r15Verschachtelt(css) {
  return zerlege(css).regeln.filter((r) => r.verschachtelt).map((r) => `R15 verschachtelte Regel in ${r.kopf}`);
}
// R16: der Ring der Bedienelemente (--v-fokus-breite, --v-fokus-abstand, --v-f-fokus) wird nur gelesen, nie in Seiten-CSS neu gesetzt.
function r16Ringwerte(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) if (/^--v-(f-fokus$|fokus)/.test(d.prop)) aus.push(`R16 ${d.prop} gesetzt in ${r.kopf}`);
  return aus;
}
const ZIEL_PROPS = /^(height|min-height|min-width|width|block-size|inline-size|min-block-size|min-inline-size)$/;
// Benannte Ausnahme (Entscheidung der Leitung B): ein Verweis mitten im Fliesstext eines Satzes ("Pausing and uninstalling are always allowed.").
// Am Rechner 24 hoch, bei data-handy gilt --v-ziel. Gilt nur fuer genau diese Datei und diesen Selektor, und nur, wenn die Handy-Regel in derselben Datei steht.
export const ZIEL_AUSNAHME = { datei: 'entrypoints/popup/popup.css', selektor: '#fuss-satz a', wert: 'var(--v-ab-24)', handy: ":root[data-handy='1'] #fuss-satz a" };
function r9Ziele(css, ids = BEDIENBAR_IDS, datei = null) {
  const aus = [];
  const z = zerlege(css);
  const handyOk = z.regeln.some((r) => r.selektoren.includes(ZIEL_AUSNAHME.handy) && r.decls.some((d) => d.prop === 'min-height' && d.wert === 'var(--v-ziel)'));
  for (const r of z.regeln) {
    if (!r.selektoren.some((s) => bedienbar(s, ids))) continue;
    for (const d of r.decls) {
      if (!ZIEL_PROPS.test(d.prop)) continue;
      const ort = `${d.prop}: ${d.wert} an Bedienbarem in ${r.kopf}`;
      const mitZiel = /--v-ziel/.test(d.wert);
      const ausnahme = datei === ZIEL_AUSNAHME.datei && !r.media && r.selektoren.length === 1 && r.selektoren[0] === ZIEL_AUSNAHME.selektor && d.prop === 'min-height' && d.wert === ZIEL_AUSNAHME.wert;
      if (ausnahme) {
        if (!handyOk) aus.push(`R9 Ausnahme ${ZIEL_AUSNAHME.selektor} ohne Handy-Regel ${ZIEL_AUSNAHME.handy} mit min-height: var(--v-ziel)`);
        continue;
      }
      if (/var\(--v-(ab|luft|ikon|zeichen|regler|schalter)/.test(d.wert) && !mitZiel) aus.push(`R9 Mass unter --v-ziel: ${ort}`);
      if (mitZiel && /calc\(/.test(d.wert) && (/\/|\s-\s|\*\s*(0?\.\d+|0)(?![\d.])/.test(d.wert.replace(/var\([^)]*\)/g, 'V')))) aus.push(`R9 Ziel kleiner gerechnet: ${ort}`);
      if (mitZiel && /\bmin\(/.test(d.wert)) aus.push(`R9 Ziel mit min() verkleinerbar: ${ort}`);
    }
  }
  return aus;
}
function r10Akzent(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const w = (p) => r.decls.find((d) => d.prop === p)?.wert;
    if (w('color') !== 'var(--v-f-akzent)') continue;
    const grund = w('background') ?? w('background-color') ?? '';
    if (/--v-f-(puder|blase)/.test(grund)) aus.push(`R10 Akzent-Text auf Puder oder Blase in ${r.kopf}`);
    if (r.selektoren.some((s) => /blase|puder/.test(s))) aus.push(`R10 Akzent-Text in einer Regel fuer Blase oder Puder: ${r.kopf}`);
  }
  return aus;
}
const STRICH = /^var\(--v-strich(-wahl)?\) solid var\(--v-f-[a-z0-9-]+\)$/;
function r11Linie(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const w = (p) => r.decls.find((d) => d.prop === p)?.wert;
    for (const d of r.decls) {
      if (!/^border(-top|-right|-bottom|-left|-inline|-block)*$/.test(d.prop)) continue;
      if (['none', '0', 'transparent'].includes(d.wert)) continue;
      if (!STRICH.test(d.wert)) aus.push(`R11 Rand ${d.prop}: ${d.wert} nicht als var(--v-strich) solid var(--v-f-...) in ${r.kopf}`);
      if (/--v-f-linie\)$/.test(d.wert) && r.selektoren.some((x) => bedienbar(x))) aus.push(`R11 Rand von Bedienbarem in f-linie statt f-linie-steuer in ${r.kopf}`);
    }
    if (w('background') === 'var(--v-f-flaeche)') {
      const rand = w('border');
      if (rand && rand !== 'none' && rand !== '0' && rand !== 'var(--v-strich) solid var(--v-f-karte-rand)') aus.push(`R11 Flaeche mit Rand ausser f-karte-rand in ${r.kopf}: ${rand}`);
    }
  }
  return aus;
}
function r12Doppelt(css) {
  const aus = [];
  const gesehen = new Set();
  for (const r of zerlege(css).regeln) {
    for (const s of new Set(r.selektoren)) {
      const schluessel = `${r.media ?? ''}||${s.replace(/\s+/g, ' ')}`;
      if (gesehen.has(schluessel)) aus.push(`R12 Selektor ${s} steht zweimal${r.media ? ` in ${r.media}` : ''}`);
      gesehen.add(schluessel);
    }
  }
  return aus;
}
// Namen, die an Elementen mit hidden vorkommen: aus html (Kennung oder Klasse mit hidden) und aus ts (Name und hidden in derselben Datei)
function hiddenNamen(quellen) {
  const ids = new Set();
  const klassen = new Set();
  for (const text of quellen) {
    for (const m of text.matchAll(/<[a-z0-9]+\b[^>]*>/gi)) {
      const tag = m[0];
      if (!/\shidden(\s|>|=|\/)/.test(tag)) continue;
      const id = tag.match(/\sid="([^"]+)"/);
      if (id) ids.add(id[1]);
      const kl = tag.match(/\sclass="([^"]+)"/);
      if (kl) for (const k of kl[1].split(/\s+/)) klassen.add(k);
    }
    if (/\bhidden\b/.test(text)) {
      for (const m of text.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) ids.add(m[1]);
      for (const m of text.matchAll(/['"`]#([a-zA-Z][\w-]*)['"`]/g)) ids.add(m[1]);
      for (const m of text.matchAll(/className\s*=\s*['"]([^'"]+)['"]|classList\.add\(\s*['"]([^'"]+)['"]/g)) for (const k of (m[1] ?? m[2]).split(/\s+/)) klassen.add(k);
    }
  }
  return { ids, klassen };
}
function r13Hidden(css, quellen) {
  const aus = [];
  const { ids, klassen } = hiddenNamen(quellen);
  const z = zerlege(css);
  // Eine allgemeine Regel [hidden] { display: none !important; } schuetzt alle Elemente
  const allgemein = z.regeln.some((r) => r.selektoren.includes('[hidden]') && r.decls.some((d) => d.prop === 'display' && /^none\s*!important$/.test(d.wert)));
  if (allgemein) return aus;
  const mitSchutz = (name) => z.regeln.some((r) => r.selektoren.some((s) => s.includes(name) && s.includes('[hidden]')) && r.decls.some((d) => d.prop === 'display' && d.wert === 'none'));
  for (const r of z.regeln) {
    const d = r.decls.find((x) => x.prop === 'display');
    if (!d || d.wert === 'none') continue;
    for (const s of r.selektoren) {
      if (s.includes('[hidden]') || s.includes(':not([hidden])')) continue;
      const teil = letzterTeil(s);
      const m = teil.match(/^(?:[a-z0-9]*)([#.])([a-zA-Z][\w-]*)/);
      if (!m) continue;
      const name = m[2];
      const betroffen = m[1] === '#' ? ids.has(name) : klassen.has(name);
      if (betroffen && !mitSchutz(`${m[1]}${name}`)) aus.push(`R13 ${s} traegt display: ${d.wert}, das hidden aushebelt (${m[1]}${name}[hidden] { display: none; } fehlt)`);
    }
  }
  return aus;
}
// Namen: nur bekannte Werte aus tokens-rose.css, oertliche Hilfsgroessen aus der Datei selbst
function r14Namen(css) {
  const aus = [];
  const z = zerlege(css);
  const oertlich = new Set();
  for (const r of z.regeln) for (const d of r.decls) if (d.prop.startsWith('--')) oertlich.add(d.prop);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      for (const f of rueckfaelle(d.wert)) {
        if (!/^-?\d+(\.\d+)?$/.test(f.rueckfall)) aus.push(`R14 Rueckfallwert in var(${f.name}, ${f.rueckfall}) in ${r.kopf}: nur eine Zahl`);
      }
      for (const m of d.wert.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
        const name = m[1];
        if (oertlich.has(name)) continue;
        if (!TOKEN_NAMEN.has(name)) aus.push(`R14 unbekannter Name ${name} in ${r.kopf} (nicht in tokens-rose.css, nicht in der Datei gesetzt)`);
      }
    }
  }
  return aus;
}

// Reihenfolge und Beschriftung der Regeln
const REGELN = [
  ['R1 Farbe nur --v-f-..., kein url(', r1Farbe],
  ['R2 kein Verlauf, backdrop-filter, filter, box-shadow nur Vorschau', r2Verlauf],
  ['R3 keine freie Laenge und Zeit, Breitengrenzen', r3Laengen],
  ['R4 Schrift nur ueber die Leitern', r4Schrift],
  ['R5 genau zwei Rundungen, Pille nur am Schalter und Zustand', r5Ecken],
  ['R6 opacity nur 0 oder 1', r6Opacity],
  ['R7 keine transition, keine animation', r7Bewegung],
  ['R8 kein outline', r8Outline],
  ['R9 Ziele nicht unter --v-ziel', r9Ziele],
  ['R10 Akzent als Text nie auf Puder oder Blase', r10Akzent],
  ['R11 Linie statt Schatten', r11Linie],
  ['R12 kein Selektor zweimal in derselben Lage', r12Doppelt],
  ['R14 nur bekannte Namen --v-...', r14Namen],
  ['R15 keine verschachtelten Regeln', r15Verschachtelt],
  ['R16 Ring-Werte --v-fokus-... und --v-f-fokus nicht neu setzen', r16Ringwerte],
];

const quellenVon = (ordner) => ALLE.filter((d) => d.ordner === ordner && !d.pfad.endsWith('.css')).map((d) => d.text);

// ---------- Vorbedingung: in jedem Ordner gibt es CSS ----------
for (const o of ORDNER) {
  test(`${o}: es gibt eine .css im Ordner`, () => {
    assert.ok(CSS.some((d) => d.ordner === o), `entrypoints/${o}/ enthaelt keine .css`);
  });
}

// ---------- jede Regel auf den echten Dateien ----------
for (const [name, fn] of REGELN) {
  test(`echte Dateien: ${name}`, () => {
    const funde = [];
    for (const d of CSS) for (const f of fn(d.text, undefined, d.pfad)) funde.push(`${d.pfad}: ${f}`);
    assert.deepEqual(funde, []);
  });
}
test('echte Dateien: R13 hidden wird nicht ausgehebelt', () => {
  const funde = [];
  for (const d of CSS) for (const f of r13Hidden(d.text, quellenVon(d.ordner))) funde.push(`${d.pfad}: ${f}`);
  assert.deepEqual(funde, []);
});

// ---------- Einbindung, alte Namen, Hauptknopf ----------
const ALT_DATEI = /(?<![-\w])(tokens|bausteine)\.css/;
for (const o of ORDNER) {
  test(`${o}: index.html bindet weder tokens.css noch bausteine.css ein (HTML, @import, import)`, () => {
    const index = ALLE.find((d) => d.pfad === `entrypoints/${o}/index.html`);
    assert.ok(index, `entrypoints/${o}/index.html fehlt`);
    const funde = ALLE.filter((d) => d.ordner === o && ALT_DATEI.test(d.text)).map((d) => d.pfad);
    assert.deepEqual(funde, []);
  });
  test(`${o}: Werte, Bausteine, Seite in dieser Reihenfolge und body.v-seite`, () => {
    const index = ALLE.find((d) => d.pfad === `entrypoints/${o}/index.html`);
    assert.ok(index, `entrypoints/${o}/index.html fehlt`);
    const gesamt = ALLE.filter((d) => d.ordner === o && /\.(html|ts)$/.test(d.pfad)).map((d) => d.text).join('\n');
    assert.match(gesamt, /tokens-rose\.css/, `${o}: tokens-rose.css wird nicht geladen`);
    assert.match(gesamt, /bausteine\/rose\.css/, `${o}: rose.css wird nicht geladen`);
    assert.ok(gesamt.search(/tokens-rose\.css/) < gesamt.search(/bausteine\/rose\.css/) || index.text.search(/tokens-rose/) < index.text.search(/rose\.css/), `${o}: Reihenfolge Werte vor Bausteinen`);
    assert.match(index.text, /<body[^>]*class="[^"]*\bv-seite\b/, `${o}: body ohne Klasse v-seite`);
  });
  test(`${o}: keine alte Schrift, kein augenpaar, kein alter Name`, () => {
    const funde = [];
    for (const d of ALLE.filter((x) => x.ordner === o)) {
      const t = d.text;
      for (const m of [
        /VEIL Rounded/, /VEIL Text/, /augenpaar/i,
        /--v-rosa-/, /--v-lav-/, /--v-a-[a-z0-9]/, /--v-fingerziel/, /--v-radius/, /--v-verlauf/, /--v-schrift-/,
      ]) if (m.test(t)) funde.push(`${d.pfad}: ${m}`);
      for (const m of t.matchAll(/--v-schatten-[a-z0-9-]+/g)) if (!['--v-schatten-vorschau', '--v-schatten-figur'].includes(m[0])) funde.push(`${d.pfad}: ${m[0]}`);
    }
    assert.deepEqual(funde, []);
  });
}
for (const o of ['popup', 'willkommen']) {
  test(`${o}: ein Haupt-Knopf mit data-groesse haupt oder gross`, () => {
    const gesamt = ALLE.filter((d) => d.ordner === o && /\.(html|ts)$/.test(d.pfad)).map((d) => d.text).join('\n');
    assert.match(gesamt, /data-groesse\s*=\s*["'](haupt|gross)["']|groesse:\s*['"](haupt|gross)['"]|dataset\.groesse\s*=\s*['"](haupt|gross)['"]/, `${o}: kein Haupt-Knopf gefunden`);
  });
}

// ---------- Gegenproben: jede Regel findet ihren Verstoss in einem veraenderten Text ----------
const GUT = `
.mia { display: flex; gap: var(--v-ab-16); padding: calc(var(--v-ab-8) + var(--v-ab-4)); }
.mia img { max-height: 30vh; object-fit: contain; filter: var(--v-schatten-figur); }
.blase { background: var(--v-f-blase); border: var(--v-strich) solid var(--v-f-blase-rand); border-radius: var(--v-ecke-flaeche); color: var(--v-f-text); }
.stimme { font-family: var(--v-fam-stimme); font-style: italic; font-size: var(--v-g-16); line-height: var(--v-z-16); font-weight: var(--v-gw-text); }
.etikett { font-size: var(--v-g-12); line-height: var(--v-z-12); color: var(--v-f-text-leise); }
h1 { font-family: var(--v-fam-titel); font-size: var(--v-g-28); line-height: var(--v-z-28); font-weight: var(--v-gw-text); }
.karte { background: var(--v-f-flaeche); border: var(--v-strich) solid var(--v-f-karte-rand); border-radius: var(--v-ecke-flaeche); box-shadow: none; }
.trenner { border-bottom: var(--v-strich) solid var(--v-f-linie); }
.knoepfe .v-knopf { min-height: var(--v-ziel); min-width: var(--v-ziel); border-radius: var(--v-ecke-steuer); color: var(--v-f-akzent); background: transparent; }
.zustand-zeichen { border-radius: var(--v-ecke-pille); background: var(--v-f-akzent); color: var(--v-f-auf-akzent); }
.leise { color: currentColor; opacity: 1; width: 100%; max-width: var(--v-prosa); grid-template-columns: 1fr 2fr; margin: 0; }
#fehler { color: var(--v-f-fehler); }
#fehler[hidden] { display: none; }
.zeile { --v-hilfs: 3; padding: calc(var(--v-hilfs) * var(--v-ab-4)); }
@media (max-width: 699px) { .mia { flex-direction: column; } }
@media (min-width: 1100px) and (min-height: 800px) { .mia { gap: var(--v-ab-32); } }
@media (prefers-color-scheme: dark) { .leise { color: inherit; } }
:root[data-handy='1'] .mia { width: 100%; }
`;
const HTML_GUT = '<div id="fehler" hidden></div><p class="leise">x</p>';

test('Gegenprobe: eine gute Probe-CSS laesst alle Regeln durch', () => {
  for (const [name, fn] of REGELN) assert.deepEqual(fn(GUT), [], name);
  assert.deepEqual(r13Hidden(GUT, [HTML_GUT]), []);
});
test('Gegenprobe: die Namen der Probe stehen in tokens-rose.css', () => {
  for (const n of ['--v-f-blase', '--v-f-akzent', '--v-ab-16', '--v-ziel', '--v-prosa', '--v-schatten-figur', '--v-ecke-pille', '--v-fam-stimme', '--v-g-12', '--v-z-12', '--v-strich']) assert.ok(TOKEN_NAMEN.has(n), n);
  assert.ok(!TOKEN_NAMEN.has('--v-xyz'));
  assert.ok(TOKEN_NAMEN.size > 80, `nur ${TOKEN_NAMEN.size} Namen gelesen`);
});

const veraendert = (alt, neu) => {
  assert.ok(GUT.includes(alt), `Probe enthaelt ${alt} nicht`);
  return GUT.replace(alt, neu);
};
const findet = (fn, text, muster) => {
  const funde = fn(text);
  assert.ok(funde.length > 0, 'Verstoss nicht gefunden');
  if (muster) assert.ok(funde.some((f) => muster.test(f)), `Fund passt nicht: ${funde.join(' | ')}`);
};

test('Gegenprobe R1: Hex, rgb, hsl, color-mix, Farbname, url(, Farbe ohne --v-f', () => {
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: #fff;'), /R1/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: rgb(1, 2, 3);'), /R1/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: hsl(10 20% 30%);'), /R1/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: color-mix(in srgb, red 50%, blue);'), /R1/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: white;'), /R1/);
  findet(r1Farbe, veraendert('background: transparent;', 'background: url(x.png);'), /R1/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: var(--v-ab-8);'), /nicht aus/);
  findet(r1Farbe, veraendert('color: var(--v-f-text);', 'color: var(--v-f-text, #fff);'), /R1/);
  // Gegenprobe der Gegenprobe: Farbnamen in Kennungen und Texten sind kein Farbwert
  assert.deepEqual(r1Farbe('.rot-feld { content: "red"; color: var(--v-f-text); }'), []);
});
test('Gegenprobe R2: Verlauf, backdrop-filter, filter, box-shadow', () => {
  findet(r2Verlauf, veraendert('box-shadow: none;', 'background: linear-gradient(red, blue);'), /Verlauf/);
  findet(r2Verlauf, veraendert('box-shadow: none;', 'backdrop-filter: blur(4px);'), /backdrop/);
  findet(r2Verlauf, veraendert('filter: var(--v-schatten-figur);', 'filter: blur(2px);'), /filter/);
  findet(r2Verlauf, veraendert('filter: var(--v-schatten-figur);', 'filter: drop-shadow(0 0 var(--v-ab-4) var(--v-f-text));'), /filter/);
  findet(r2Verlauf, veraendert('box-shadow: none;', 'box-shadow: var(--v-ab-4) var(--v-ab-4) var(--v-ab-8) var(--v-f-text);'), /box-shadow/);
  assert.deepEqual(r2Verlauf('.v { box-shadow: var(--v-schatten-vorschau); }'), []);
});
test('Gegenprobe R3: px, rem, em, pt, ms, s, ch, Breitengrenzen', () => {
  for (const wert of ['12px', '1rem', '2em', '10pt', '200ms', '1.5s', '60ch'])
    findet(r3Laengen, veraendert('gap: var(--v-ab-16);', `gap: ${wert};`), /R3/);
  findet(r3Laengen, veraendert('gap: var(--v-ab-16);', 'gap: calc(var(--v-ab-8) + 4px);'), /R3/);
  findet(r3Laengen, veraendert('(max-width: 699px)', '(max-width: 760px)'), /Grenze/);
  findet(r3Laengen, veraendert('(min-height: 800px)', '(min-height: 600px)'), /Grenze/);
  findet(r3Laengen, veraendert('margin: 0;', 'margin: 0px;'), /R3/);
  for (const g of ['699px', '700px', '999px', '1000px', '1099px', '1100px', '1199px', '1200px']) assert.deepEqual(r3Laengen(`@media (max-width: ${g}) { .a { margin: 0; } }`), [], g);
  findet(r3Laengen, '@keyframes x { from { margin: 0; } }', /keyframes/);
});
test('Gegenprobe R4: Kurzwert font, fremde Familie, Groesse, Zeile, Gewicht, Titel, g-12, kursiv', () => {
  findet(r4Schrift, veraendert('font-style: italic;', 'font: italic 16px serif;'), /Kurzwert/);
  findet(r4Schrift, veraendert('font-family: var(--v-fam-stimme);', 'font-family: Georgia;'), /font-family/);
  findet(r4Schrift, veraendert('font-size: var(--v-g-16);', 'font-size: var(--v-g-13);'), /font-size/);
  findet(r4Schrift, veraendert('line-height: var(--v-z-16);', 'line-height: 1.5;'), /line-height/);
  findet(r4Schrift, veraendert('font-weight: var(--v-gw-text);', 'font-weight: 700;'), /font-weight/);
  findet(r4Schrift, veraendert('.etikett { font-size: var(--v-g-12);', '.etikett { font-size: var(--v-g-12); font-family: var(--v-fam-titel);'), /fam-titel/);
  findet(r4Schrift, veraendert('.stimme { font-family: var(--v-fam-stimme);', '.stimme { font-family: var(--v-fam-text);'), /kursiv/);
  findet(r4Schrift, veraendert('.stimme { font-family: var(--v-fam-stimme); font-style: italic; font-size: var(--v-g-16);', '.stimme { font-family: var(--v-fam-stimme); font-style: italic; font-size: var(--v-g-12);'), /g-12/);
  findet(r4Schrift, veraendert('.stimme { font-family', '.beschreibung { font-family: var(--v-fam-titel); font-family'), /fam-titel/);
  findet(r4Schrift, veraendert('font-size: var(--v-g-28);', 'font-size: var(--v-g-11);'), /font-size/);
  // Teilwoerter gehen nicht mehr durch
  findet(r4Schrift, `${GUT}\n#fuss-satz { font-family: var(--v-fam-titel); }`, /fam-titel/);
  findet(r4Schrift, `${GUT}\n#grip-satz { font-family: var(--v-fam-titel); }`, /fam-titel/);
  findet(r4Schrift, `${GUT}\n.unterversion { font-size: var(--v-g-12); }`, /g-12/);
  findet(r4Schrift, `${GUT}\n.etikettenzeile { font-size: var(--v-g-12); }`, /g-12/);
  assert.deepEqual(r4Schrift('.satz { font-family: var(--v-fam-titel); } #version { font-size: var(--v-g-12); } #pause-kuerzel { font-size: var(--v-g-12); } #inhalt h2 { font-family: var(--v-fam-titel); } .marke h1 { font-family: var(--v-fam-titel); }'), []);
});
test('Gegenprobe R5: freie Rundung, Pille am falschen Ort, Flaeche am Bedienbaren', () => {
  findet(r5Ecken, veraendert('border-radius: var(--v-ecke-flaeche); box-shadow', 'border-radius: 12px; box-shadow'), /R5/);
  findet(r5Ecken, veraendert('border-radius: var(--v-ecke-flaeche); box-shadow', 'border-radius: 50%; box-shadow'), /R5/);
  findet(r5Ecken, veraendert('.karte { background', '.karte { border-radius: var(--v-ecke-pille); background'), /Pille/);
  // Teilwoerter gehen nicht mehr durch
  findet(r5Ecken, `${GUT}\n#marke { border-radius: var(--v-ecke-pille); }`, /Pille/);
  findet(r5Ecken, `${GUT}\n.marke img { border-radius: var(--v-ecke-pille); }`, /Pille/);
  findet(r5Ecken, `${GUT}\n.stufe-anzeige { border-radius: var(--v-ecke-pille); }`, /Pille/);
  assert.deepEqual(r5Ecken('.fortschritt progress::-webkit-progress-bar { border-radius: var(--v-ecke-pille); } .griff-stufen > span { border-radius: var(--v-ecke-pille); } .checkliste .checkliste-punkt { border-radius: var(--v-ecke-pille); }'), []);
  findet(r5Ecken, veraendert('border-radius: var(--v-ecke-steuer);', 'border-radius: var(--v-ecke-flaeche);'), /bedienbar/);
  // der Schalter kommt aus rose.css: in der Seiten-CSS ist die Pille an ihm ein Verstoss
  findet(r5Ecken, '.v-schalter-knopf .v-bahn { border-radius: var(--v-ecke-pille); }', /Pille/);
});
test('Gegenprobe R6: opacity nur 0 oder 1', () => {
  findet(r6Opacity, veraendert('opacity: 1;', 'opacity: 0.7;'), /opacity/);
  findet(r6Opacity, veraendert('opacity: 1;', 'opacity: .5;'), /opacity/);
  assert.deepEqual(r6Opacity('.a { opacity: 0; }'), []);
});
test('Gegenprobe R7: transition und animation', () => {
  findet(r7Bewegung, veraendert('margin: 0;', 'transition: opacity var(--v-dauer);'), /transition/);
  findet(r7Bewegung, veraendert('margin: 0;', 'animation: v-ring-dreht 1s infinite;'), /animation/);
  findet(r7Bewegung, veraendert('margin: 0;', 'transition-duration: 0s;'), /transition/);
  findet(r7Bewegung, `${GUT}\n@keyframes x { from { margin: 0; } }`, /keyframes/);
});
test('Gegenprobe R8: kein outline', () => {
  findet(r8Outline, veraendert('margin: 0;', 'outline: none;'), /outline/);
  findet(r8Outline, veraendert('margin: 0;', 'outline-offset: var(--v-ab-4);'), /outline/);
});
test('Gegenprobe R8: benannte Ausnahme nur fuer #schritt-titel:focus in willkommen.css', () => {
  const REGEL = '#schritt-titel:focus { outline: none; }';
  const mitDatei = (css, datei = OUTLINE_AUSNAHME.datei) => r8Outline(css, undefined, datei);
  assert.deepEqual(mitDatei(REGEL), [], 'genau die Regel in genau der Datei');
  assert.ok(mitDatei(REGEL, 'entrypoints/popup/popup.css').length > 0, 'andere Datei: popup.css');
  assert.ok(mitDatei(REGEL, 'entrypoints/hilfe/hilfe.css').length > 0, 'andere Datei: hilfe.css');
  assert.ok(mitDatei(REGEL, null).length > 0, 'ohne Dateiname');
  assert.ok(mitDatei('#schritt-titel:focus { outline: var(--v-strich) solid var(--v-f-akzent); }').length > 0, 'anderer Wert');
  assert.ok(mitDatei('#schritt-titel:focus { outline-style: none; }').length > 0, 'andere Eigenschaft: outline-style');
  assert.ok(mitDatei('#schritt-titel:focus { outline-width: none; }').length > 0, 'andere Eigenschaft: outline-width');
  assert.ok(mitDatei('#schritt-titel:focus { outline: none; outline-offset: var(--v-ab-4); }').some((x) => /outline-offset/.test(x)), 'zweite outline-Eigenschaft');
  assert.ok(mitDatei('#schritt-titel:focus, .v-knopf:focus { outline: none; }').length > 0, 'Selektorliste');
  assert.ok(mitDatei('h2:focus { outline: none; }').length > 0, 'anderer Selektor h2');
  assert.ok(mitDatei('#schritt-titel:focus-visible { outline: none; }').length > 0, 'anderer Selektor focus-visible');
  assert.ok(mitDatei(`@media (max-width: 699px) { ${REGEL} }`).length > 0, 'in @media');
});
test('echte willkommen.css enthaelt die Ausnahme-Regel genau einmal (sonst steht die Ausnahme tot im Test)', () => {
  const d = CSS.find((x) => x.pfad === OUTLINE_AUSNAHME.datei);
  assert.ok(d, `${OUTLINE_AUSNAHME.datei} nicht gefunden`);
  const treffer = zerlege(d.text).regeln.filter((r) => !r.media && r.selektoren.length === 1 && r.selektoren[0] === OUTLINE_AUSNAHME.selektor && r.decls.some((x) => x.prop === OUTLINE_AUSNAHME.prop && x.wert === OUTLINE_AUSNAHME.wert));
  assert.equal(treffer.length, 1);
});
test('Gegenprobe R8: benannte Ausnahme fuer den Ring schlichter Verweise', () => {
  const [HILFE, POPUP] = RING_AUSNAHMEN.eintraege;
  const WERTE = 'outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand);';
  const regel = (sel, rumpf = WERTE) => `${sel} { ${rumpf} }`;
  const mit = (e, css, datei = e.datei) => r8Outline(css, undefined, datei);
  for (const e of RING_AUSNAHMEN.eintraege) {
    const R = regel(e.selektor);
    assert.deepEqual(mit(e, R), [], `genau die Regel in genau der Datei: ${e.datei}`);
    assert.deepEqual(mit(e, `${e.selektor} {\n  outline: var(--v-fokus-breite) solid var(--v-f-fokus);\n  outline-offset: var(--v-fokus-abstand);\n}`), [], 'mehrzeilig');
    assert.ok(mit(e, R, 'entrypoints/willkommen/willkommen.css').length > 0, 'andere Datei: willkommen.css');
    assert.ok(mit(e, R, null).length > 0, 'ohne Dateiname');
    assert.ok(mit(e, regel('a:focus-visible')).length > 0, 'anderer Selektor a:focus-visible');
    assert.ok(mit(e, regel(e.selektor.replace(':focus-visible', ':focus'))).length > 0, 'anderer Selektor :focus');
    assert.ok(mit(e, regel(e.selektor.replace(':focus-visible', ''))).length > 0, 'anderer Selektor ohne Pseudoklasse');
    assert.ok(mit(e, regel(`${e.selektor}, .x`)).length > 0, 'Selektorliste');
    assert.ok(mit(e, `@media (max-width: 699px) { ${R} }`).length > 0, 'in @media');
    const mitWert = (alt, neu) => mit(e, regel(e.selektor, WERTE.replace(alt, neu)));
    assert.ok(mitWert('var(--v-fokus-breite)', 'var(--v-strich)').length > 0, 'andere Breite');
    assert.ok(mitWert(' solid ', ' dashed ').length > 0, 'anderer Stil');
    assert.ok(mitWert('var(--v-f-fokus)', 'var(--v-f-akzent)').length > 0, 'andere Farbe');
    assert.ok(mit(e, regel(e.selektor, 'outline: none;')).length > 0, 'outline: none');
    assert.ok(mitWert('var(--v-fokus-abstand)', '0').length > 0, 'anderer Abstand 0');
    assert.ok(mitWert('var(--v-fokus-abstand)', 'var(--v-ab-4)').length > 0, 'anderer Abstand v-ab-4');
    assert.ok(mit(e, regel(e.selektor, 'outline: var(--v-fokus-breite) solid var(--v-f-fokus);')).length > 0, 'fehlendes outline-offset');
    assert.ok(mit(e, regel(e.selektor, 'outline-offset: var(--v-fokus-abstand);')).length > 0, 'fehlendes outline');
    assert.ok(mit(e, regel(e.selektor, `${WERTE} outline-style: solid;`)).length > 0, 'zusaetzliches outline-style');
    assert.ok(mit(e, regel(e.selektor, `${WERTE} outline-color: red;`)).length > 0, 'zusaetzliches outline-color');
    assert.ok(mit(e, regel(e.selektor, `${WERTE} margin: 0;`)).length > 0, 'zusaetzliche fremde Deklaration');
    assert.ok(mit(e, regel(e.selektor, `margin: 0; ${WERTE}`)).length > 0, 'fremde Deklaration davor');
    assert.ok(mit(e, regel(e.selektor, `${WERTE} ${WERTE}`)).length > 0, 'doppelte Deklarationen');
    assert.ok(mit(e, regel(e.selektor, 'outline-offset: var(--v-fokus-abstand); outline: var(--v-fokus-breite) solid var(--v-f-fokus);')).length > 0, 'andere Reihenfolge');
    assert.ok(mit(e, regel(e.selektor, 'outline-offset: var(--v-fokus-breite) solid var(--v-f-fokus); outline: var(--v-fokus-abstand);')).length > 0, 'Werte den Eigenschaften vertauscht');
  }
  // der jeweils andere Eintrag gilt nicht
  assert.ok(mit(HILFE, regel(HILFE.selektor), POPUP.datei).length > 0, '#inhalt a:focus-visible in popup.css');
  assert.ok(mit(POPUP, regel(POPUP.selektor), HILFE.datei).length > 0, '#fuss-satz a:focus-visible in hilfe.css');
  // die erste Ausnahme (Willkommen) bleibt daneben unveraendert
  assert.deepEqual(r8Outline('#schritt-titel:focus { outline: none; }', undefined, OUTLINE_AUSNAHME.datei), []);
});
test('echte hilfe.css und popup.css enthalten die Ring-Ausnahme je genau einmal (sonst steht die Ausnahme tot im Test)', () => {
  assert.equal(RING_AUSNAHMEN.eintraege.length, 2);
  for (const e of RING_AUSNAHMEN.eintraege) {
    const d = CSS.find((x) => x.pfad === e.datei);
    assert.ok(d, `${e.datei} nicht gefunden`);
    const treffer = zerlege(d.text).regeln.filter((r) => istRingAusnahme(r, e.datei));
    assert.equal(treffer.length, 1, e.datei);
    assert.deepEqual(r8Outline(d.text, undefined, e.datei), [], `${e.datei}: R8 ohne Fund`);
  }
});
test('Gegenprobe R15: verschachtelte Regeln sind ein Fund, gewoehnliche Regeln und @media nicht', () => {
  assert.ok(r15Verschachtelt('#schritt-titel:focus { outline: none; & ~ * { outline: none; } }').length > 0, 'e22');
  assert.ok(r15Verschachtelt('.v-knopf { &:focus-visible { outline: none; } }').length > 0, 'e21');
  assert.deepEqual(r15Verschachtelt('#schritt-titel:focus { outline: none; }'), [], 'gewoehnliche Regel');
  assert.deepEqual(r15Verschachtelt('@media (max-width: 699px) { .a { margin: 0; } .b { margin: 0; } }'), [], '@media mit Regeln');
  assert.ok(r15Verschachtelt('@media (max-width: 699px) { .a { margin: 0; .b { margin: 0; } } }').length > 0, 'Nesting in @media');
});
test('Gegenprobe R16: Ring-Werte nicht neu setzen, Lesen und andere Nutzung erlaubt', () => {
  assert.ok(r16Ringwerte(':root { --v-fokus-breite: 0; }').length > 0, 'Breite');
  assert.ok(r16Ringwerte('.v-knopf { --v-f-fokus: transparent; }').length > 0, 'Farbe');
  assert.ok(r16Ringwerte('.a { --v-fokus-abstand: 0; }').length > 0, 'Abstand');
  assert.deepEqual(r16Ringwerte('.a { border-color: var(--v-f-fokus); padding: calc(var(--v-fokus-breite) + var(--v-fokus-abstand)); }'), [], 'Lesen');
});
test('Gegenprobe R9: Ziele unter --v-ziel', () => {
  findet(r9Ziele, veraendert('min-height: var(--v-ziel);', 'min-height: var(--v-ab-32);'), /R9/);
  findet(r9Ziele, veraendert('min-width: var(--v-ziel);', 'min-width: var(--v-ab-24);'), /R9/);
  findet(r9Ziele, '#x button { height: var(--v-luft-24); }', /R9/);
  assert.deepEqual(r9Ziele('.v-knopf { min-height: var(--v-ziel-haupt); } .icon { height: var(--v-ab-24); }'), []);
});
test('Gegenprobe R10: Akzent als Text auf Puder und Blase', () => {
  findet(r10Akzent, veraendert('.leise { color: currentColor;', '.leise { color: var(--v-f-akzent); background: var(--v-f-puder);'), /R10/);
  findet(r10Akzent, veraendert('.leise { color: currentColor;', '.leise { color: var(--v-f-akzent); background: var(--v-f-blase);'), /R10/);
  findet(r10Akzent, veraendert('.leise { color: currentColor;', '.blase .wer { color: var(--v-f-akzent);'), /R10/);
  assert.deepEqual(r10Akzent('.a { color: var(--v-f-akzent); background: var(--v-f-flaeche); }'), []);
});
test('Gegenprobe R11: Linie statt Schatten, Rand der Flaeche, Rand des Bedienbaren', () => {
  findet(r11Linie, veraendert('border: var(--v-strich) solid var(--v-f-karte-rand);', 'border: 1px solid var(--v-f-karte-rand);'), /R11/);
  findet(r11Linie, veraendert('border: var(--v-strich) solid var(--v-f-karte-rand);', 'border: var(--v-strich) solid var(--v-f-linie);'), /Flaeche/);
  findet(r11Linie, veraendert('border-radius: var(--v-ecke-steuer);', 'border: var(--v-strich) solid var(--v-f-linie); border-radius: var(--v-ecke-steuer);'), /Bedienbarem/);
  findet(r11Linie, veraendert('border-bottom: var(--v-strich) solid var(--v-f-linie);', 'border-bottom: thin solid var(--v-f-linie);'), /R11/);
});
test('Gegenprobe R12: derselbe Selektor zweimal', () => {
  findet(r12Doppelt, `${GUT}\n.mia { margin: 0; }`, /zweimal/);
  findet(r12Doppelt, `${GUT}\n@media (max-width: 699px) { .mia { margin: 0; } }`, /zweimal/);
  // Gegenprobe der Gegenprobe: andere Lage oder anderes :root ist kein Doppel
  assert.deepEqual(r12Doppelt('.a { margin: 0; } @media (max-width: 699px) { .a { margin: 0; } } :root[data-handy="1"] .a { margin: 0; }'), []);
});
test('Gegenprobe R13: display hebelt hidden aus', () => {
  const html = ['<div id="fehler" hidden></div><section class="karte" hidden></section>'];
  findet((c) => r13Hidden(c, html), '#fehler { display: flex; }', /hidden aushebelt/);
  findet((c) => r13Hidden(c, html), '.karte { display: grid; }', /hidden aushebelt/);
  findet((c) => r13Hidden(c, html), ':root[data-handy="1"] #fehler { display: block; }', /hidden aushebelt/);
  assert.deepEqual(r13Hidden('#fehler { display: flex; } #fehler[hidden] { display: none; }', html), []);
  assert.deepEqual(r13Hidden('[hidden] { display: none !important; } #fehler { display: flex; }', html), [], 'allgemeine Regel schuetzt');
  findet((c) => r13Hidden(c, html), '[hidden] { display: none; } #fehler { display: flex; }', /hidden aushebelt/);
  assert.deepEqual(r13Hidden('#fehler { display: flex; }', ['<div id="fehler"></div>']), [], 'ohne hidden am Element kein Fund');
  // ein Element, das im Skript ueber hidden verborgen wird, zaehlt auch
  findet((c) => r13Hidden(c, ["document.getElementById('x').hidden = true;"]), '#x { display: flex; }', /hidden aushebelt/);
});
test('Gegenprobe R14: unbekannte Namen und Rueckfaelle', () => {
  findet(r14Namen, veraendert('gap: var(--v-ab-16);', 'gap: var(--v-xyz);'), /unbekannt/);
  findet(r14Namen, veraendert('gap: var(--v-ab-16);', 'gap: var(--v-rosa-1);'), /unbekannt/);
  findet(r14Namen, veraendert('gap: var(--v-ab-16);', 'gap: var(--v-ab-99);'), /unbekannt/);
  findet(r14Namen, veraendert('gap: var(--v-ab-16);', 'gap: var(--v-ab-16, 12px);'), /Rueckfall/);
  assert.deepEqual(r14Namen('.a { --v-hilf: 2; margin: calc(var(--v-hilf) * var(--v-ab-4)); }'), []);
});
test('Gegenprobe Dateien: alte Namen und Einbindungen werden gefunden', () => {
  assert.match('@import "../../src/oberflaeche/design/tokens.css";', ALT_DATEI);
  assert.match('<link href="/bausteine.css">', ALT_DATEI);
  assert.match('import "../../src/oberflaeche/bausteine/bausteine.css";', ALT_DATEI);
  assert.doesNotMatch('import "../../src/oberflaeche/design/tokens-rose.css"; import "../../src/oberflaeche/bausteine/rose.css";', ALT_DATEI);
});

// ---------- Auflagen des Pruefers (Teil 1): Bloecke, Grossschreibung, alle Farbnamen, Ziele ueber Kennungen ----------
const alleRegeln = (css) => REGELN.map(([, fn]) => fn(css)).flat();
test('Gegenprobe Bloecke: @supports, @layer, @container und @media werden aufgeloest, alle Regeln gelten darin', () => {
  for (const kopf of ['@supports (display: grid)', '@layer seite', '@container (min-width: 699px)', '@media (max-width: 699px)', '@supports (display: grid) and (gap: 0)']) {
    for (const [innen, muster] of [
      ['color: #fff;', /R1/],
      ['color: hotpink;', /R1/],
      ['margin: 12px;', /R3/],
      ['opacity: 0.5;', /R6/],
      ['transition: opacity var(--v-dauer);', /R7/],
      ['outline: none;', /R8/],
      ['border-radius: 12px;', /R5/],
      ['background: linear-gradient(red, blue);', /R2/],
      ['gap: var(--v-xyz);', /R14/],
      ['font-size: var(--v-g-11);', /R4/],
    ]) {
      const css = `.gut { margin: 0; }\n${kopf} { .a { ${innen} } }`.replace('.a {', '.a {');
      // verschachtelt wie echtes CSS: Block, darin eine Regel
      const funde = alleRegeln(css);
      assert.ok(funde.some((f) => muster.test(f)), `${kopf} { ${innen} }: ${funde.join(' | ')}`);
    }
  }
  // das Aufloesen macht auch gute Bloecke nicht rot
  assert.deepEqual(alleRegeln('@supports (display: grid) { .a { display: grid; gap: var(--v-ab-8); } } @layer seite { .b { color: var(--v-f-text); } }'), []);
  // R12: derselbe Selektor in zwei @supports-Bloecken mit verschiedener Bedingung ist kein Doppel, in demselben schon
  assert.deepEqual(r12Doppelt('@supports (a: b) { .a { margin: 0; } } @supports (c: d) { .a { margin: 0; } }'), []);
  assert.ok(r12Doppelt('@supports (a: b) { .a { margin: 0; } .a { padding: 0; } }').length > 0);
});
test('Gegenprobe At-Regeln ohne Block: @import und @layer-Liste schlucken die naechste Regel nicht', () => {
  assert.ok(r1Farbe('@import url("x.css");\n.a { color: #fff; }').some((f) => /R1 Farbwert/.test(f)), 'Regel nach @import wird geprueft');
  assert.ok(r1Farbe('@import url("x.css");\n.a { color: var(--v-f-text); }').some((f) => /url\(/.test(f)), '@import url( ist ein Fund');
  assert.ok(r3Laengen('@layer a, b;\n.x { margin: 4px; }').length > 0, 'Regel nach @layer-Liste wird geprueft');
  assert.ok(r1Farbe('@font-face { font-family: X; src: url(x.woff2); }').length > 0, '@font-face mit url( ist ein Fund');
});
test('Gegenprobe Grossschreibung: Einheiten, Eigenschaften und Funktionen in Grossbuchstaben', () => {
  assert.ok(r3Laengen('.a { margin: 13PX; }').length > 0);
  assert.ok(r3Laengen('.a { margin: 2REM; }').length > 0);
  assert.ok(r3Laengen('.a { margin: 1.5Em; }').length > 0);
  assert.ok(r3Laengen('.a { transition-delay: 200MS; }').length > 0);
  assert.ok(r3Laengen('.a { width: 60CH; }').length > 0);
  assert.ok(r3Laengen('@MEDIA (MAX-WIDTH: 760PX) { .a { margin: 0; } }').length > 0);
  assert.ok(r6Opacity('.a { OPACITY: 0.5; }').length > 0, 'Eigenschaft gross');
  assert.ok(r8Outline('.a { OUTLINE: none; }').length > 0);
  assert.ok(r1Farbe('.a { color: RGB(1, 2, 3); }').length > 0);
  assert.ok(r1Farbe('.a { color: HSL(1 2% 3%); }').length > 0);
  assert.ok(r2Verlauf('.a { background: LINEAR-GRADIENT(red, blue); }').length > 0);
  assert.deepEqual(r1Farbe('.a { color: CURRENTCOLOR; background: TRANSPARENT; }'), [], 'erlaubte Woerter in Grossschrift bleiben erlaubt');
});
test('Farbnamen: die Liste hat 148 Namen und jeder wird in jedem Wert als Wort gefunden', () => {
  assert.equal(FARB_LISTE.length, 148);
  assert.equal(new Set(FARB_LISTE).size, 148);
  for (const n of FARB_LISTE) {
    for (const [prop, wert] of [['color', n], ['text-decoration', `underline ${n}`], ['border', `var(--v-strich) solid ${n}`], ['box-shadow', `none ${n}`], ['background', n.toUpperCase()], ['outline', `var(--v-strich) solid ${n}`]]) {
      assert.ok(r1Farbe(`.a { ${prop}: ${wert}; }`).length > 0, `${n} in ${prop}`);
    }
  }
  // keine Fehlalarme: Wortteile, Funktionen, Stichwoerter und Texte
  for (const w of ['var(--v-f-text)', 'transparent', 'currentColor', 'inherit', 'none', 'calc(var(--v-ab-8) * tan(1deg))', 'border-box', 'red-ish', 'solid', 'thin', 'auto', 'stretch', 'center', 'normal', 'underline']) {
    assert.deepEqual(r1Farbe(`.a { margin: ${w}; }`), [], w);
  }
  assert.deepEqual(r1Farbe('.a { content: "hotpink"; color: var(--v-f-text); }'), [], 'in Anfuehrungszeichen kein Wert');
  // Selektoren mit Farbnamen sind kein Wert
  assert.deepEqual(r1Farbe('.rebeccapurple { color: var(--v-f-text); }'), []);
});
test('Gegenprobe R9: Kennungen bedienbarer Elemente, kein kleiner gerechnetes Ziel', () => {
  const ids = new Set(['pause']);
  const f = (css) => r9Ziele(css, ids);
  assert.ok(f('#pause { min-height: var(--v-ab-24); }').length > 0, 'Kennung eines Knopfs');
  assert.ok(f('main #pause { height: var(--v-luft-16); }').length > 0, 'Kennung im Nachkommen-Selektor');
  assert.ok(f(":root[data-handy='1'] #pause { min-width: var(--v-ab-8); }").length > 0, 'Kennung mit Lage');
  assert.deepEqual(f('#anderes { min-height: var(--v-ab-24); }'), [], 'Kennung, die kein Knopf ist');
  assert.ok(f('#pause { min-height: calc(var(--v-ziel) / 2); }').length > 0, 'geteilt');
  assert.ok(f('#pause { min-height: calc(var(--v-ziel) - var(--v-ab-8)); }').length > 0, 'abgezogen');
  assert.ok(f('#pause { min-height: calc(var(--v-ziel) * 0.5); }').length > 0, 'mal Bruch');
  assert.ok(f('#pause { min-height: calc(var(--v-ziel) * .75); }').length > 0, 'mal Bruch ohne Null');
  assert.ok(f('#pause { min-height: min(var(--v-ziel), 10vh); }').length > 0, 'min()');
  assert.deepEqual(f('#pause { min-height: calc(var(--v-ziel) + var(--v-ab-8)); }'), [], 'groesser gerechnet');
  assert.deepEqual(f('#pause { min-height: calc(var(--v-ziel) * 2); }'), [], 'mal Zwei');
  assert.deepEqual(f('#pause { min-height: var(--v-ziel-gross); width: 100%; }'), []);
  assert.ok(f('#fuss-satz a { min-height: var(--v-ab-24); }').length > 0, 'der Elementname a zaehlt');
  assert.ok(f('.v-knopf { min-height: var(--v-ab-24); }').length > 0, 'Klasse bleibt');
  // benannte Ausnahme: nur diese Datei, dieser Selektor, dieser Wert und nur mit der Handy-Regel
  const AUS = '#fuss-satz a { min-height: var(--v-ab-24); }';
  const HANDY = ":root[data-handy='1'] #fuss-satz a { min-height: var(--v-ziel); }";
  const mitDatei = (css, datei = ZIEL_AUSNAHME.datei) => r9Ziele(css, new Set(['pause', 'fuss']), datei);
  assert.deepEqual(mitDatei(`${AUS}\n${HANDY}`), [], 'Ausnahme mit Handy-Regel');
  assert.ok(mitDatei(AUS).some((x) => /ohne Handy-Regel/.test(x)), 'Ausnahme ohne Handy-Regel ist ein Fund');
  assert.ok(mitDatei(`${AUS}\n:root[data-handy='1'] #fuss-satz a { min-height: var(--v-ab-24); }`).length > 0, 'Handy-Regel mit falschem Wert');
  assert.ok(mitDatei(`${AUS}\n:root[data-handy='1'] #fuss-satz a { margin-block: 0; }`).length > 0, 'Handy-Regel ohne min-height');
  assert.ok(mitDatei(`${AUS}\n${HANDY}`, 'entrypoints/popup/pack-ort.css').length > 0, 'andere Datei: Fund');
  assert.ok(mitDatei(`${AUS}\n${HANDY}`, null).length > 0, 'ohne Dateiname: Fund');
  assert.ok(mitDatei(`#fuss-satz a { min-height: var(--v-ab-16); }\n${HANDY}`).length > 0, 'anderer Wert: Fund');
  assert.ok(mitDatei(`#fuss-satz a, #pause { min-height: var(--v-ab-24); }\n${HANDY}`).length > 0, 'Selektorliste: Fund');
  assert.ok(mitDatei(`#pause { min-height: var(--v-ab-24); }\n${HANDY}`).length > 0, 'derselbe Wert an #pause bleibt ein Fund');
  assert.ok(mitDatei(`.v-knopf { min-height: var(--v-ab-24); }\n${HANDY}`).length > 0, 'an einem Knopf bleibt es ein Fund');
  assert.ok(mitDatei(`@media (max-width: 699px) { #fuss-satz a { min-height: var(--v-ab-24); } }\n${HANDY}`).length > 0, 'in einer anderen Lage: Fund');
});
test('Kennungen bedienbarer Elemente: gelesen aus den drei index.html und den .ts-Dateien', () => {
  const html = '<button id="a">x</button><a id="b" href="#">y</a><div id="c" role="switch"></div><div id="d" role="radio"></div><input id="e"><span id="f"></span><p id="g"></p><!-- <button id="h"> -->';
  assert.deepEqual([...kennungenAusHtml(html)].sort(), ['a', 'b', 'c', 'd', 'e']);
  const ts = "const k = baueKnopf({ text: 'x' });\nk.wurzel.id = 'k1';\nconst b = document.createElement('button');\nb.id = 'k2';\nconst z = baueZustand({});\nz.wurzel.id = 'nicht-bedienbar';\nhaengeSchalter('k3', {});\nh.knopf.id = 'k4';\nv.auswahl.id = 'k5';\nknopf('k7', 'Text', {}, f);\nlinkKnopf('k8', 'Text', '#');\nknoten('button', 'v-knopf', 'T', 'k9');\nknoten('div', 'x', 'T', 'k10');\n// k.id = 'k6'";
  assert.deepEqual([...kennungenAusTs(ts)].sort(), ['k1', 'k2', 'k3', 'k4', 'k5', 'k7', 'k8', 'k9']);
  // live: jede Kennung eines button, a, input, select, textarea oder [role=switch|radio] der drei HTML-Dateien steht in der Liste, und die Liste ist nicht leer
  const erwartet = [];
  for (const o of ORDNER) {
    const html = ohneKommentareStumm(readFileSync(join(wurzel, 'entrypoints', o, 'index.html'), 'utf8'));
    for (const m of html.matchAll(/<(button|a|input|select|textarea)\b[^>]*\sid="([^"]+)"/g)) erwartet.push(m[2]);
    for (const m of html.matchAll(/<\w+\b[^>]*\srole="(?:switch|radio)"[^>]*\sid="([^"]+)"/g)) erwartet.push(m[1]);
    for (const m of html.matchAll(/<\w+\b[^>]*\sid="([^"]+)"[^>]*\srole="(?:switch|radio)"/g)) erwartet.push(m[1]);
  }
  assert.ok(erwartet.length >= 10, `nur ${erwartet.length} Kennungen in den HTML-Dateien gefunden`);
  for (const id of erwartet) assert.ok(BEDIENBAR_IDS.has(id), `Kennung ${id} fehlt in der Liste`);
  for (const id of ['pause', 'aendern', 'ausnahme', 'pack-link', 'warnung-ok', 'zu-einstellungen']) assert.ok(BEDIENBAR_IDS.has(id), `${id} fehlt`);
  for (const id of ['notiz-zeigen', 'notiz-abstellen', 'pack-zeile-knopf', 'einstieg-knopf']) assert.ok(BEDIENBAR_IDS.has(id), `${id} (aus .ts) fehlt`);
  assert.ok(!BEDIENBAR_IDS.has('mia-zustand'));
});
function ohneKommentareStumm(t) {
  return t.replace(/<!--[\s\S]*?-->/g, '');
}
