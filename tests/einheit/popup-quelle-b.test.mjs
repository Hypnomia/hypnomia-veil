// Einmalige Quelle der Popup-Texte (ohne Browser). Zog aus tests/einheit/hinweise.test.mjs um ("Quelle: ..." und X6, Popup-Zeilen):
// das Popup baut seine Schalter im TS aus Konstanten, also pruefen wir hier die Quelltexte in entrypoints/popup/.
// (1) Ueberschriften mit Kennung aus gemeinsam.ts, (2) Konstanten werden benutzt und stehen nie ein zweites Mal als Literal,
// (3) die Saetze, die das Popup selbst haelt, stehen genau einmal und gleichen der Einstellungsseite, (4) der alte Satz A82 ist weg.
// Jede Pruefung hat eine Gegenprobe an einer Probe-Zeichenkette.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const g = await import('../../src/oberflaeche/gemeinsam.ts');
const { STIMMUNG_HINWEIS } = await import('../../src/oberflaeche/bedienung-texte.ts');
const { TEXT } = await import('../../src/einstieg/texte.ts');

const wurzel = fileURLToPath(new URL('../../', import.meta.url));
const lies = (p) => readFileSync(join(wurzel, p), 'utf8');
function alle(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? alle(p) : [p];
  });
}

// ---------- Hilfen (mit Gegenprobe unten) ----------
export const ohneKommentare = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/(\s)\/\/\s.*$/gm, '$1');
// Wie ohneKommentare, aber die Zeilen bleiben erhalten (fuer Zeilennummern in Meldungen)
const ohneKommentareZeilen = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, (m) => m.replace(/./g, ' '))
    .replace(/(\s)\/\/\s.*$/gm, '$1');
const maskiere = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const zaehle = (text, teil) => (teil === '' ? 0 : text.split(teil).length - 1);

/** Steht der Wortlaut als eigenes Literal oder als Elementtext da? Kurze Namen nur ganz, lange auch als Teil eines Satzes. */
export function steht(text, wert) {
  if (wert.length >= 13) return text.includes(wert);
  const w = maskiere(wert);
  return new RegExp(`'${w}'|"${w}"|\`${w}\`|>\\s*${w}\\s*<`).test(text);
}
/** Anzahl der Stellen, an denen der Wortlaut steht (wie `steht`). */
export function anzahl(text, wert) {
  if (wert.length >= 13) return zaehle(text, wert);
  const w = maskiere(wert);
  return (text.match(new RegExp(`'${w}'|"${w}"|\`${w}\`|>\\s*${w}\\s*<`, 'g')) ?? []).length;
}
/** Importiert `quelle` den Namen aus einem Modul, dessen Pfad auf `modul` endet, und benutzt ihn (oder seinen Alias) ausserhalb der Importzeile? Gibt den Alias oder null. */
export function importiertUndNutzt(quelle, name, modul) {
  const text = ohneKommentare(quelle);
  const m = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*['"][^'"]*${maskiere(modul)}(?:\\.ts)?['"]`, 'g');
  for (const treffer of text.matchAll(m)) {
    const spec = treffer[1].split(',').map((x) => x.trim()).find((x) => new RegExp(`^${maskiere(name)}(\\s+as\\s+\\w+)?$`).test(x));
    if (!spec) continue;
    const alias = spec.includes(' as ') ? spec.split(/\s+as\s+/)[1] : name;
    const rest = text.replace(treffer[0], '');
    if (new RegExp(`\\b${alias}\\b`).test(rest)) return alias;
  }
  return null;
}
/** Quelle einer Ueberschrift mit Kennung: woertlich im HTML oder von main.ts aus genau dieser Konstante gesetzt, dann ohne anderen Wortlaut im HTML. */
export function titelQuelle(html, ts, id, konstante, wert) {
  const m = html.match(new RegExp(`id="${maskiere(id)}"[^>]*>([^<]*)<`));
  if (!m) return `${id}: Element fehlt im HTML`;
  const text = m[1].trim();
  if (text === wert) return null;
  if (text !== '') return `${id}: im HTML steht "${text}", erwartet "${wert}" oder leer mit Konstante`;
  const setzt = new RegExp(`\\w+\\(\\s*['"]${maskiere(id)}['"]\\s*\\)\\.textContent\\s*=\\s*${konstante}\\s*;`).test(ts);
  return setzt ? null : `${id}: main.ts setzt ihn nicht aus ${konstante}`;
}
/** 'gleich', 'nur Satzanfang' (Gross und Klein des ersten Buchstabens) oder 'verschieden'. */
export function vergleiche(a, b) {
  if (a === b) return 'gleich';
  return a.slice(1) === b.slice(1) && a[0].toLowerCase() === b[0].toLowerCase() ? 'nur Satzanfang' : 'verschieden';
}

// ---------- Quellen ----------
const POPUP = alle(join(wurzel, 'entrypoints/popup')).filter((p) => /\.(ts|html|css)$/.test(p));
const QUELLEN = POPUP.map((p) => ({ pfad: p.slice(wurzel.length), text: ohneKommentare(readFileSync(p, 'utf8')) }));
const ALLES = QUELLEN.map((q) => q.text).join('\n');
const HTML = lies('entrypoints/popup/index.html');
const MAIN = lies('entrypoints/popup/main.ts');
const TS = QUELLEN.filter((q) => q.pfad.endsWith('.ts'));
const lieseKonst = (quelle, name) => {
  const m = quelle.match(new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*\\n?\\s*'((?:[^'\\\\]|\\\\.)*)'`));
  assert.ok(m, `${name} nicht gefunden`);
  return m[1];
};

// ---------- (1) Ueberschriften ----------
const TITEL = [
  ['stil-titel', 'NAME_STIL', g.NAME_STIL],
  ['stimmung-titel', 'NAME_STIMMUNG', g.NAME_STIMMUNG],
  ['zonen-titel', 'NAME_ZONEN', g.NAME_ZONEN],
  ['erwachsen-titel', 'NAME_ERWACHSEN', g.NAME_ERWACHSEN],
  ['heiss-titel', 'NAME_HITZE', g.NAME_HITZE],
];
test('Quelle (1): die Ueberschriften des Popups kommen aus gemeinsam.ts', () => {
  for (const [id, konst, wert] of TITEL) {
    assert.equal(typeof wert, 'string', konst);
    assert.equal(titelQuelle(HTML, MAIN, id, konst, wert), null);
    // und die Konstante kommt in main.ts wirklich aus gemeinsam.ts, wenn main.ts sie setzt
    if (!HTML.includes(`id="${id}">${wert}<`)) assert.ok(importiertUndNutzt(MAIN, konst, 'gemeinsam'), `${konst}: nicht aus gemeinsam importiert`);
  }
});
test('Gegenprobe (1): ein anderer Wortlaut oder eine fremde Quelle faellt auf', () => {
  const html = '<h2 id="stil-titel"></h2><h2 id="zonen-titel">Zones</h2><h2 id="x-titel">Other</h2>';
  assert.equal(titelQuelle(html, "el('stil-titel').textContent = NAME_STIL;", 'stil-titel', 'NAME_STIL', 'Look'), null);
  assert.match(titelQuelle(html, '', 'stil-titel', 'NAME_STIL', 'Look'), /setzt ihn nicht/);
  assert.match(titelQuelle(html, "el('stil-titel').textContent = 'Look';", 'stil-titel', 'NAME_STIL', 'Look'), /setzt ihn nicht/);
  assert.match(titelQuelle(html, '', 'zonen-titel', 'NAME_ZONEN', 'Where'), /im HTML steht "Zones"/);
  assert.match(titelQuelle(html, '', 'fehlt-titel', 'NAME_X', 'X'), /fehlt/);
  assert.equal(titelQuelle('<h2 id="a">Look</h2>', '', 'a', 'NAME_STIL', 'Look'), null);
});

// ---------- (2) Konstanten benutzt, nie ein zweites Mal als Literal ----------
const KONSTANTEN = [
  ['A33 STIMMUNG_HINWEIS', 'STIMMUNG_HINWEIS', 'bedienung-texte', STIMMUNG_HINWEIS],
  ['NAME_STRICT', 'NAME_STRICT', 'gemeinsam', g.NAME_STRICT],
  ['NAME_ERSATZ', 'NAME_ERSATZ', 'gemeinsam', g.NAME_ERSATZ],
  ['NAME_VIDEO', 'NAME_VIDEO', 'gemeinsam', g.NAME_VIDEO],
  ['VIDEO_WAHL_ZONEN', 'VIDEO_WAHL_ZONEN', 'gemeinsam', g.VIDEO_WAHL_ZONEN],
  ['VIDEO_WAHL_GANZ', 'VIDEO_WAHL_GANZ', 'gemeinsam', g.VIDEO_WAHL_GANZ],
  ['NAME_ERWACHSEN', 'NAME_ERWACHSEN', 'gemeinsam', g.NAME_ERWACHSEN],
  ['NAME_WO', 'NAME_WO', 'gemeinsam', g.NAME_WO],
  ['NAME_STIL', 'NAME_STIL', 'gemeinsam', g.NAME_STIL],
];
for (const [titel, name, modul, wert] of KONSTANTEN) {
  test(`Quelle (2): ${titel} kommt im Popup aus der Konstante und steht kein zweites Mal als Literal`, () => {
    assert.equal(typeof wert, 'string', `${name} ist keine Zeichenkette`);
    const nutzer = TS.filter((q) => importiertUndNutzt(q.text, name, modul));
    assert.ok(nutzer.length > 0, `${name}: in keiner ts-Datei des Popups importiert und benutzt`);
    assert.equal(anzahl(ALLES, wert), 0, `${name} (${wert}) steht als Literal im Popup`);
  });
}
test('Quelle (2): A88 TEXT.strictText kommt aus src/einstieg/texte.ts und steht kein zweites Mal als Literal', () => {
  assert.equal(typeof TEXT.strictText, 'string');
  const alias = TS.map((q) => importiertUndNutzt(q.text, 'TEXT', 'texte')).find(Boolean);
  assert.ok(alias, 'TEXT nicht aus einstieg/texte importiert');
  assert.match(ohneKommentare(MAIN), new RegExp(`\\b${alias}\\.strictText\\b`), 'strictText wird nicht benutzt');
  assert.equal(anzahl(ALLES, TEXT.strictText), 0);
});
test('Gegenprobe (2): Import ohne Nutzung, Nutzung ohne Import und ein Literal fallen auf', () => {
  const gut = "import { NAME_STIL } from '../../src/oberflaeche/gemeinsam.ts';\nel('x').textContent = NAME_STIL;";
  assert.equal(importiertUndNutzt(gut, 'NAME_STIL', 'gemeinsam'), 'NAME_STIL');
  assert.equal(importiertUndNutzt("import { NAME_STIL } from '../../src/oberflaeche/gemeinsam.ts';", 'NAME_STIL', 'gemeinsam'), null, 'nur importiert');
  assert.equal(importiertUndNutzt("el('x').textContent = NAME_STIL;", 'NAME_STIL', 'gemeinsam'), null, 'nur benutzt');
  assert.equal(importiertUndNutzt("import { NAME_STIL } from './andere.ts';\nNAME_STIL;", 'NAME_STIL', 'gemeinsam'), null, 'falsches Modul');
  assert.equal(importiertUndNutzt("import { TEXT as ET } from '../../src/einstieg/texte';\nET.strictText;", 'TEXT', 'texte'), 'ET', 'Alias');
  assert.equal(importiertUndNutzt("// import { NAME_STIL } from 'gemeinsam';\nNAME_STIL;", 'NAME_STIL', 'gemeinsam'), null, 'Kommentar zaehlt nicht');
  // Literale: lange Saetze als Teil, kurze Namen nur ganz
  assert.equal(anzahl('<small>Hide pages until checked</small>', 'Hide pages until checked'), 1);
  assert.equal(anzahl("const a = 'Look'; const b = \"Look\"; <h2>Look</h2>", 'Look'), 3);
  assert.equal(anzahl('in your Look and Looks', 'Look'), 0, 'Teil eines Satzes ist kein eigenes Literal');
  assert.equal(anzahl('Only the spots', 'Only the spots'), 1);
  assert.equal(anzahl("'Videos'", 'Videos'), 1);
  assert.equal(anzahl('// Hide pages until checked im Kommentar', 'Hide pages until checked'), 1, 'anzahl selbst kennt keine Kommentare');
  assert.equal(anzahl(ohneKommentare('// Hide pages until checked im Kommentar\nx'), 'Hide pages until checked'), 0, 'ohneKommentare entfernt sie');
  assert.equal(anzahl(ohneKommentare('<!-- Look --><p>x</p>'), 'Look'), 0);
});

// ---------- (2b) Schalter und Hinweis im TS gebunden: haengeSchalter('<id>', { titel: <Ausdruck>, hinweis: <Ausdruck> }) ----------
/** Liefert den Ausdruck eines Feldes im haengeSchalter-Aufruf der Kennung (bis zum Komma oder zur Klammer auf oberster Ebene), sonst null. */
export function schalterFeld(ts, id, feld) {
  const text = ohneKommentare(ts);
  const kopf = new RegExp(`haengeSchalter\\(\\s*['"]${maskiere(id)}['"]\\s*,\\s*\\{`).exec(text);
  if (!kopf) return null;
  let tiefe = 1;
  let i = kopf.index + kopf[0].length;
  const start = i;
  while (i < text.length && tiefe > 0) {
    if ('{([`'.includes(text[i])) tiefe++;
    else if ('})]'.includes(text[i])) tiefe--;
    i++;
  }
  const koerper = text.slice(start, i - 1);
  const f = new RegExp(`(?:^|[\\s,{])${feld}\\s*:\\s*([^,\\n]+)`).exec(koerper);
  return f ? f[1].trim() : null;
}
const SCHALTER = [
  ['strict', 'titel', 'NAME_STRICT', 'gemeinsam', 'A88: Titel des Schalters strict'],
  ['strict', 'hinweis', 'EINSTIEG_TEXT.strictText', 'texte', 'A88: Hinweis des Schalters strict'],
  ['erw-an', 'titel', 'NAME_ERWACHSEN', 'gemeinsam', 'der Schalter heisst wie die Ueberschrift (W9)'],
  ['erw-ersatz', 'titel', 'NAME_ERSATZ', 'gemeinsam', 'Titel des Schalters erw-ersatz'],
  ['erw-ersatz', 'hinweis', 'T.ERSATZ_HINWEIS', null, 'A92: Hinweis des Schalters erw-ersatz'],
  ['erw-inhalt', 'titel', 'T.ERW_INHALT_TITEL', null, 'A94: Titel des Schalters erw-inhalt'],
];
for (const [id, feld, ausdruck, modul, was] of SCHALTER) {
  test(`Quelle (2b): ${was}: haengeSchalter('${id}') traegt ${feld} ${ausdruck}, kein Literal`, () => {
    assert.equal(schalterFeld(MAIN, id, feld), ausdruck);
    if (modul) assert.ok(importiertUndNutzt(MAIN, ausdruck.split('.')[0] === 'EINSTIEG_TEXT' ? 'TEXT' : ausdruck, modul), `${ausdruck}: nicht aus ${modul} importiert`);
  });
}
test('Quelle (2b): A33 main.ts setzt stimmung-hinweis aus STIMMUNG_HINWEIS', () => {
  assert.match(ohneKommentare(MAIN), /\w+\(\s*['"]stimmung-hinweis['"]\s*\)\.textContent\s*=\s*STIMMUNG_HINWEIS\s*;/);
});
test('Gegenprobe (2b): ein Literal, eine andere Konstante oder ein fehlender Aufruf machen es rot', () => {
  const gut = "const a = haengeSchalter('erw-an', {\n  titel: NAME_ERWACHSEN,\n  beiAenderung: (w) => void x({ a: { b: w } }),\n});";
  assert.equal(schalterFeld(gut, 'erw-an', 'titel'), 'NAME_ERWACHSEN');
  assert.equal(schalterFeld(gut.replace('NAME_ERWACHSEN', "'Adult sites'"), 'erw-an', 'titel'), "'Adult sites'");
  assert.equal(schalterFeld(gut.replace('NAME_ERWACHSEN', 'NAME_WO'), 'erw-an', 'titel'), 'NAME_WO');
  assert.equal(schalterFeld(gut.replace("'erw-an'", "'erw-aus'"), 'erw-an', 'titel'), null);
  assert.equal(schalterFeld(gut.replace('titel:', 'name:'), 'erw-an', 'titel'), null);
  assert.equal(schalterFeld(`// ${gut.replace(/\n/g, '\n// ')}`, 'erw-an', 'titel'), null, 'Kommentar zaehlt nicht');
  // dieselbe Pruefung wie im echten Test faengt das Literal ab
  assert.notEqual(schalterFeld(gut.replace('NAME_ERWACHSEN', "'Adult sites'"), 'erw-an', 'titel'), 'NAME_ERWACHSEN');
  assert.doesNotMatch("el('stimmung-hinweis').textContent = 'Fixed text';", /textContent\s*=\s*STIMMUNG_HINWEIS/);
});

// ---------- (3) Saetze des Popups: genau einmal, gleich der Einstellungsseite ----------
const GRUND_ERW = lies('entrypoints/options/grund-erwachsen.ts');
const PACK_TEXTE = lies('entrypoints/options/pack-texte.ts');
const TEXTE = lies('entrypoints/popup/texte.ts');
const SAETZE = [
  ['A92 Ersatz-Warnsatz', 'ERSATZ_HINWEIS', lieseKonst(TEXTE, 'ERSATZ_HINWEIS'), lieseKonst(GRUND_ERW, 'HINWEIS_ERSATZ'), 'entrypoints/options/grund-erwachsen.ts HINWEIS_ERSATZ'],
  ['A94 Inhalt, Hinweis', 'ERW_INHALT_HINWEIS', lieseKonst(TEXTE, 'ERW_INHALT_HINWEIS'), lieseKonst(GRUND_ERW, 'HINWEIS_INHALT'), 'entrypoints/options/grund-erwachsen.ts HINWEIS_INHALT'],
  ['C42 Unterzeile Erwachsen an', 'ERW_AN_HINWEIS', lieseKonst(TEXTE, 'ERW_AN_HINWEIS'), lieseKonst(PACK_TEXTE, 'TEXT_EINRICHTEN_ERW_HINWEIS'), 'entrypoints/options/pack-texte.ts TEXT_EINRICHTEN_ERW_HINWEIS'],
];
for (const [titel, name, popup, optionen, fundstelle] of SAETZE) {
  test(`Quelle (3): ${titel} steht genau einmal im Popup und gleicht ${fundstelle}`, () => {
    assert.equal(anzahl(ALLES, popup), 1, `${name} steht nicht genau einmal im Ordner des Popups`);
    assert.equal(vergleiche(popup, optionen), 'gleich', `${name}: ${vergleiche(popup, optionen)} (Popup "${popup}", Einstellungsseite "${optionen}")`);
    assert.ok(TS.some((q) => new RegExp(`\\bT\\.${name}\\b|\\b${name}\\b`).test(q.text.replace(new RegExp(`const\\s+${name}\\b`), ''))), `${name} wird nicht benutzt`);
  });
}
test('Gegenprobe (3): zwei Stellen, ein Wortlaut daneben und ein anderer Satzanfang fallen auf', () => {
  const satz = 'Careful: listed and your own sites show my gallery instead.';
  assert.equal(anzahl(`a = '${satz}'; b = '${satz}';`, satz), 2);
  assert.equal(anzahl(`a = '${satz}';`, satz), 1);
  assert.equal(vergleiche(satz, satz), 'gleich');
  assert.equal(vergleiche('Only for quiz and reveal', 'only for quiz and reveal'), 'nur Satzanfang');
  assert.equal(vergleiche('Only for quiz and reveal', 'Only for quiz and reveals'), 'verschieden');
  assert.equal(vergleiche('Only for quiz', 'ONLY for quiz'), 'verschieden');
  // die Einstellungsseite wird wirklich gelesen: ein erfundener Name scheitert laut
  assert.throws(() => lieseKonst(GRUND_ERW, 'GIBT_ES_NICHT'));
});

// ---------- (5) Kein Name aus gemeinsam.ts als Literal: nicht im HTML (E3), nicht in den .ts-Dateien des Popups (E4, E5) ----------
// Alle exportierten NAME_* und VIDEO_WAHL_* aus gemeinsam.ts. Kurze Namen (Look, Zones, Videos, Overview) gelten nur als ganzes Wort.
const NAMEN = Object.entries(g).filter(([k, v]) => /^(NAME_|VIDEO_WAHL_)/.test(k) && typeof v === 'string');
const wortRe = (wert) => new RegExp(`(?<![\\w’])${maskiere(wert)}(?![\\w])`);
/** Zeichenketten-Inhalte eines ts-Textes (ohne Kommentare); bei Schablonen ohne die `${...}`-Teile. */
export function literale(ts) {
  const text = ohneKommentareZeilen(ts);
  const aus = [];
  let i = 0;
  while (i < text.length) {
    const z = text[i];
    if (z === "'" || z === '"' || z === '`') {
      let j = i + 1;
      let inhalt = '';
      while (j < text.length && text[j] !== z) {
        if (text[j] === '\\') { inhalt += text[j + 1] ?? ''; j += 2; continue; }
        if (z === '`' && text[j] === '$' && text[j + 1] === '{') {
          let t = 1;
          j += 2;
          while (j < text.length && t > 0) { if (text[j] === '{') t++; else if (text[j] === '}') t--; j++; }
          inhalt += '\u0000';
          continue;
        }
        if (z !== '`' && text[j] === '\n') break; // kein offenes Literal ueber Zeilen
        inhalt += text[j];
        j++;
      }
      aus.push({ inhalt, zeile: text.slice(0, i).split('\n').length });
      i = j + 1;
    } else i++;
  }
  return aus;
}
/** Treffer "<Konstante> in <Literal>" einer ts-Quelle. */
export function namenInLiteralen(ts) {
  const treffer = [];
  for (const l of literale(ts)) for (const [k, v] of NAMEN) if (wortRe(v).test(l.inhalt)) treffer.push(`Zeile ${l.zeile}: ${k} "${v}" in "${l.inhalt.replace(/\u0000/g, '${..}').slice(0, 80)}"`);
  return treffer;
}
/** Treffer in einem HTML-Text (Text und Attributwerte; Kommentare ausgenommen). */
export function namenImHtml(html) {
  const text = ohneKommentareZeilen(html);
  const treffer = [];
  text.split('\n').forEach((zeile, n) => { for (const [k, v] of NAMEN) if (wortRe(v).test(zeile)) treffer.push(`Zeile ${n + 1}: ${k} "${v}" in ${zeile.trim().slice(0, 100)}`); });
  return treffer;
}
test('Quelle (5): es gibt Namen zu pruefen', () => {
  assert.ok(NAMEN.length >= 20, `nur ${NAMEN.length} Namen gelesen`);
  assert.ok(NAMEN.some(([k]) => k === 'NAME_HITZE') && NAMEN.some(([k]) => k === 'VIDEO_WAHL_ZONEN'));
});
test('Quelle (5) E3: kein Name aus gemeinsam.ts steht als Text oder Attributwert in entrypoints/popup/index.html', () => {
  assert.deepEqual(namenImHtml(HTML).map((t) => `index.html ${t}`), []);
});
test('Quelle (5) E4: kein Name aus gemeinsam.ts steht als Literal oder Teil eines Literals in den .ts-Dateien des Popups', () => {
  const funde = [];
  for (const d of alle(join(wurzel, 'entrypoints/popup')).filter((x) => x.endsWith('.ts'))) for (const t of namenInLiteralen(readFileSync(d, 'utf8'))) funde.push(`${d.slice(wurzel.length)} ${t}`);
  assert.deepEqual(funde, []);
});
test('Quelle (5) E5: AENDERN_STIL_LABEL ist aus NAME_STIL gebaut, kein "Change Look"', () => {
  const m = ohneKommentare(TEXTE).match(/export const AENDERN_STIL_LABEL\s*=\s*([^;\n]+);/);
  assert.ok(m, 'AENDERN_STIL_LABEL fehlt in texte.ts');
  assert.match(m[1], /\$\{NAME_STIL\}/);
  assert.ok(importiertUndNutzt(TEXTE, 'NAME_STIL', 'gemeinsam'));
  assert.equal(namenInLiteralen(`export const X = '${g.NAME_STIL}';`).length > 0, true);
});
test('Gegenprobe (5): ein Name als Text im HTML, als Literal oder in einem Satz im TS macht es rot', () => {
  // E3
  assert.equal(namenImHtml('<h3 id="heiss-titel">How hot I get</h3>').length, 1);
  assert.equal(namenImHtml('<h3 id="heiss-titel"></h3>').length, 0);
  assert.equal(namenImHtml('<button aria-label="Change Look"></button>').length, 1, 'Attributwert, kurzer Name als Wort');
  assert.equal(namenImHtml('<div id="video-zeile" class="Lookup">x</div>').length, 0, 'Teil eines Wortes ist kein Treffer');
  assert.equal(namenImHtml('<!-- How hot I get -->\n<p>x</p>').length, 0, 'Kommentar zaehlt nicht');
  // E4
  assert.equal(namenInLiteralen("const a = 'Tight hours right now';").length, 1);
  assert.equal(namenInLiteralen('const a = "Tight hours";').length, 1);
  assert.equal(namenInLiteralen('const a = `${NAME_STRENG} right now`;').length, 0, 'aus der Konstante gebaut');
  assert.equal(namenInLiteralen('const a = `Tight hours until ${x}`;').length, 1, 'Schablone mit festem Namen');
  assert.equal(namenInLiteralen("// 'Tight hours'\nconst a = 1;").length, 0, 'Kommentar zaehlt nicht');
  assert.equal(namenInLiteralen("const a = 'Get the Mia Pack';").length, 1, 'Name als Teil eines Satzes');
  assert.equal(namenInLiteralen("const a = 'Looks fine';").length, 0, 'Looks ist nicht Look');
  assert.equal(namenInLiteralen("const a = 'Zones';").length, 1);
  assert.equal(namenInLiteralen("const a = 'Only the spots';").length, 1);
  // E5: die Mutation "Change Look" statt Change ${NAME_STIL}
  assert.equal(namenInLiteralen("export const AENDERN_STIL_LABEL = 'Change Look';").length, 1);
  assert.equal(namenInLiteralen('export const AENDERN_STIL_LABEL = `Change ${NAME_STIL}`;').length, 0);
  // ein Name als Literal in gutem Code mit Konstante daneben bleibt rot
  assert.equal(namenInLiteralen("el('x').textContent = NAME_STIL; const y = 'Look';").length, 1);
});
// A94 Titel und "My grip": der Wortlaut steht einmal in gemeinsam.ts (NAME_ERW_INHALT, NAME_GRIFF); Popup und Einstellungsseite binden sich daran, kein eigenes Literal.
// (Vorher verglich diese Stelle zwei Literale, ERW_INHALT_TITEL im Popup und TITEL_INHALT auf der Einstellungsseite; die Erwartung, derselbe Wortlaut, bleibt.)
const GEMEINSAM = lies('src/oberflaeche/gemeinsam.ts');
const ORDNUNG = lies('entrypoints/options/ordnung.ts');
const bindung = (text, konst, name) => new RegExp(`export const ${konst}\\s*=\\s*${name}\\s*;`).test(text);
const BINDUNGEN = [
  ['A94 Inhalt, Titel', 'NAME_ERW_INHALT', 'Spot adult pages by content'],
  ['My grip, Titel', 'NAME_GRIFF', 'My grip'],
];
test('Quelle (3): A94 Titel: ERW_INHALT_TITEL ist an NAME_ERW_INHALT gebunden, Einstellungsseite und Popup lesen dieselbe Konstante', () => {
  assert.equal(lieseKonst(GEMEINSAM, 'NAME_ERW_INHALT'), 'Spot adult pages by content');
  assert.ok(bindung(TEXTE, 'ERW_INHALT_TITEL', 'NAME_ERW_INHALT'), 'ERW_INHALT_TITEL ist nicht NAME_ERW_INHALT');
  assert.ok(/\btitel:\s*NAME_ERW_INHALT\b/.test(GRUND_ERW), 'grund-erwachsen.ts nimmt NAME_ERW_INHALT nicht');
  assert.ok(/name:\s*NAME_ERW_INHALT\b/.test(ORDNUNG), 'ordnung.ts nimmt NAME_ERW_INHALT nicht');
});
test('Quelle (3): der Wortlaut der Namen steht in Popup und Einstellungsseite nirgends als eigenes Literal', () => {
  for (const [titel, , wortlaut] of BINDUNGEN) {
    for (const [datei, text] of [['grund-erwachsen.ts', GRUND_ERW], ['ordnung.ts', ORDNUNG], ['popup/texte.ts', TEXTE], ['popup/index.html', lies('entrypoints/popup/index.html')], ['popup/main.ts', lies('entrypoints/popup/main.ts')]]) {
      assert.equal(literale(text).some((l) => l.inhalt === wortlaut) || new RegExp(`>\\s*${maskiere(wortlaut)}\\s*<`).test(text), false, `${titel}: das Literal "${wortlaut}" steht in ${datei}`);
    }
  }
});
test('Quelle (3): #grip-titel steht leer im HTML und bekommt NAME_GRIFF beim Laden des Moduls', () => {
  assert.equal(lieseKonst(GEMEINSAM, 'NAME_GRIFF'), 'My grip');
  assert.ok(/<h3 id="grip-titel"><\/h3>/.test(lies('entrypoints/popup/index.html')), '#grip-titel ist im HTML nicht leer');
  assert.ok(/^el\('grip-titel'\)\.textContent = NAME_GRIFF;$/m.test(lies('entrypoints/popup/main.ts')), 'main.ts setzt #grip-titel nicht aus NAME_GRIFF auf oberster Ebene');
});
test('Gegenprobe (3): die Bindung faellt auf, wenn ein Literal daneben steht oder die Bindung fehlt', () => {
  assert.equal(bindung("export const ERW_INHALT_TITEL = NAME_ERW_INHALT;", 'ERW_INHALT_TITEL', 'NAME_ERW_INHALT'), true);
  assert.equal(bindung("export const ERW_INHALT_TITEL = 'Spot adult pages by content';", 'ERW_INHALT_TITEL', 'NAME_ERW_INHALT'), false);
  assert.equal(literale("const t = 'My grip';").some((l) => l.inhalt === 'My grip'), true);
  assert.equal(literale('const t = NAME_GRIFF;').some((l) => l.inhalt === 'My grip'), false);
});

// ---------- (4) A82 ist weg ----------
test('Quelle (4): der alte Satz A82 ("On: just the naughty bits ...") steht im Popup nicht mehr', () => {
  const alt = 'On: just the naughty bits, in your cover style (a bit more battery). Off: the whole video.';
  assert.equal(ALLES.includes(alt), false);
  assert.equal(/just the naughty bits/i.test(ALLES), false, 'Bruchstueck "just the naughty bits"');
  assert.equal(/Only the naughty bits/i.test(ALLES), false, 'alter Schaltername "Only the naughty bits"');
  assert.equal(/<small>On: /.test(ALLES), false);
});
test('Gegenprobe (4): der alte Satz wird gefunden, wenn er da ist', () => {
  const alt = 'On: just the naughty bits, in your cover style (a bit more battery). Off: the whole video.';
  assert.equal(`<small>${alt}</small>`.includes(alt), true);
  assert.equal(/just the naughty bits/i.test(`x ${alt}`), true);
  assert.equal(/Only the naughty bits/i.test("'Only the naughty bits in videos'"), true);
  // ein Kommentar ist kein Fund
  assert.equal(/just the naughty bits/i.test(ohneKommentare(`// ${alt}\nconst a = 1;`)), false);
});

test('Popup-Ordner wird gelesen (Gegenprobe gegen leeres Suchen)', () => {
  assert.ok(QUELLEN.some((q) => q.pfad === 'entrypoints/popup/index.html'));
  assert.ok(QUELLEN.some((q) => q.pfad === 'entrypoints/popup/main.ts'));
  assert.ok(QUELLEN.some((q) => q.pfad === 'entrypoints/popup/texte.ts'));
  assert.ok(ALLES.length > 5000);
});
