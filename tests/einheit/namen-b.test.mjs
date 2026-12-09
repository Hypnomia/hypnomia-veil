// Runde 4 Strom B: die alten Namen sind aus Popup, Willkommensseite, Hilfe und Einstieg verschwunden, und die Interview-Texte
// stammen aus den Namens-Konstanten (ein Name je Sache, Festlegung der Inhaberin). Drei Teile:
// (a) Quelltextsuche ohne Kommentare, (b) Suche in den fertigen Texten, (c) Gleichheit mit den Einstellungen.
// Nicht in Node ladbar: entrypoints/options/bedienung-texte.ts (importiert einen Pfad ohne Endung), darum belegt Teil (c)
// dort den Ausdruck im Quelltext. reiter-daten.ts ist ladbar und wird geladen.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const g = await import('../../src/oberflaeche/gemeinsam.ts');
const { TEXT } = await import('../../src/einstieg/texte.ts');
const popupTexte = await import('../../entrypoints/popup/texte.ts');
const notizTexte = await import('../../entrypoints/popup/notiz-texte.ts');
const { VORSCHAU_LABEL } = await import('../../entrypoints/options/reiter-daten.ts');

const wurzel = fileURLToPath(new URL('../../', import.meta.url));
const lies = (p) => readFileSync(join(wurzel, p), 'utf8');
function alle(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? alle(p) : [p];
  });
}

/**
 * Entfernt Kommentare in .ts-Dateien (blockweise, HTML-Kommentare und // bis Zeilenende), laesst Zeichenketten ('', "", ``) unberuehrt,
 * damit das // in https:// bleibt, und behaelt alle Zeilenumbrueche (Zeilennummern bleiben fuer die Meldung).
 */
export function ohneKommentareZeilen(text) {
  let aus = '';
  let i = 0;
  const leer = (s) => s.replace(/[^\n]/g, ' ');
  while (i < text.length) {
    const c = text[i];
    const zwei = text.slice(i, i + 2);
    if (zwei === '/*') {
      const e = text.indexOf('*/', i + 2);
      const ende = e < 0 ? text.length : e + 2;
      aus += leer(text.slice(i, ende));
      i = ende;
    } else if (text.startsWith('<!--', i)) {
      const e = text.indexOf('-->', i + 4);
      const ende = e < 0 ? text.length : e + 3;
      aus += leer(text.slice(i, ende));
      i = ende;
    } else if (zwei === '//') {
      let e = text.indexOf('\n', i);
      if (e < 0) e = text.length;
      aus += leer(text.slice(i, e));
      i = e;
    } else if (c === '\\') {
      // Rueckstrich im Code (etwa in /^https?:\/\//): das naechste Zeichen unveraendert uebernehmen, kein Kommentaranfang
      aus += text.slice(i, i + 2);
      i += 2;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) {
        if (text[j] === '\\') j++;
        else if (c !== '`' && text[j] === '\n') break;
        j++;
      }
      aus += text.slice(i, j + 1);
      i = j + 1;
    } else {
      aus += c;
      i++;
    }
  }
  return aus;
}

/**
 * Entfernt in .html-Dateien NUR <!-- ... --> (Zeilenumbrueche bleiben). Kein Zeilenkommentar, kein Blockkommentar, keine Logik fuer Zeichenketten:
 * ein Satz wie <a>Skip (https://x.de) or Full replacement</a> darf nicht hinter // verschwinden.
 */
export function ohneKommentareHtml(text) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, (m) => m.replace(/[^\n]/g, ' '));
}

/**
 * Bildet HTML-Entitaeten und Escapes des Quelltexts auf die Zeichen ab, die in der Oberflaeche stehen. Die Laenge je Zeile
 * darf sich aendern, die Zeilenzahl nicht.
 */
export function abbilden(text) {
  return text
    .replace(/&rsquo;|&#8217;|&#x2019;/gi, '\u2019')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;|&#160;|&#xa0;|\u00a0/gi, ' ')
    .replace(/\\u2019/g, '\u2019')
    .replace(/\\u00a0/gi, ' ')
    .replace(/\\x27/g, "'")
    .replace(/\\'/g, "'");
}

/** Quelltext einer Datei fuer die Suche: Kommentare weg (je nach Dateiart), dann abbilden. */
export function vorbereitet(pfad, roh) {
  return abbilden(pfad.endsWith('.html') ? ohneKommentareHtml(roh) : ohneKommentareZeilen(roh));
}

// Die erlaubte beschreibende Wendung: derselbe Satz steht auf der Einstellungsseite (grund-erwachsen.ts), dort ist es kein Name.
export const ERLAUBTE_WENDUNG = 'listed and your own sites show my gallery';

// Tabelle der alten Namen (alt zu neu, Liste im Kopf von src/oberflaeche/gemeinsam.ts). `ohne` nimmt vorher eine erlaubte Wendung heraus.
export const ALTE_NAMEN = [
  { muster: /cover style/i, neu: 'Look (NAME_STIL)' }, // Cover style zu Look
  { muster: /Mia[’']s mood/i, neu: 'How strict I am (NAME_STIMMUNG)' }, // Mia's mood zu How strict I am
  { muster: /Mia[’']s control/i, neu: 'Mia’s extras (NAME_KONTROLLE)' }, // Mia's control zu Mia's extras
  { muster: /Pack and sound/i, neu: 'Mia Pack (NAME_PACK)' }, // Pack and sound zu Mia Pack
  { muster: /(?<!Mia[’'][sS] )\bLedger\b/, neu: 'Mia’s Ledger (NAME_LEDGER)' }, // Ledger zu Mia's Ledger (Gross- und Kleinschreibung zaehlt)
  { muster: /\bAbout\b(?! and help)/, neu: 'About and help (NAME_UEBER)' }, // About zu About and help (Gross- und Kleinschreibung zaehlt)
  { muster: /\bStrict\b/, neu: 'Hide pages until checked (NAME_STRICT)' }, // Strict zu Hide pages until checked (Gross- und Kleinschreibung zaehlt)
  { muster: /Full replacement/i, neu: 'Swap the whole site for my gallery (NAME_ERSATZ)' }, // Full replacement zu Swap the whole site for my gallery
  { muster: /Exact (mood )?value/i, neu: 'Fine-tune (NAME_FEIN)' }, // Exact value zu Fine-tune
  { muster: /naughty bits/i, neu: 'Only the spots / The whole video (Videoauswahl)' }, // Only the naughty bits in videos zu der Auswahl Only the spots oder The whole video
  { muster: /your own sites?/i, ohne: ERLAUBTE_WENDUNG, neu: 'More adult sites (NAME_EIGENE_SEITEN)' }, // Your own sites zu More adult sites
];

/** Alle Treffer in einem Text als { zeile, muster, stelle }. */
export function treffer(text, tabelle = ALTE_NAMEN) {
  const aus = [];
  for (const { muster, ohne } of tabelle) {
    const t = ohne ? text.split(ohne).join(' '.repeat(ohne.length)) : text;
    const m = new RegExp(muster.source, muster.flags.includes('g') ? muster.flags : `${muster.flags}g`);
    for (const x of t.matchAll(m)) {
      aus.push({ zeile: t.slice(0, x.index).split('\n').length, muster: String(muster), stelle: x[0] });
    }
  }
  return aus;
}

// Teil (b) prueft zusaetzlich das klein geschriebene ledger (ausser in Mia’s Ledger) in den fertigen Texten.
export const TABELLE_TEXTE = [...ALTE_NAMEN, { muster: /(?<!Mia[’']s )\bledger\b/i, neu: 'Mia’s Ledger (NAME_LEDGER)' }];

const WURZELN = ['entrypoints/popup', 'entrypoints/willkommen', 'entrypoints/hilfe', 'src/einstieg', 'src/hilfe', 'src/pack-notiz'];
const dateien = WURZELN.flatMap((w) => alle(join(wurzel, w))).filter((p) => /\.(ts|html)$/.test(p)).sort();

// ---------- Hilfen: Gegenprobe ----------
test('R4 Hilfe: Kommentar-Entferner behaelt Zeichenketten und Zeilen', () => {
  const probe = "const a = 'https://x.de'; // Full replacement\n/* cover style\nExact value */\nconst b = `x // y`;\n<!-- About -->\n";
  const aus = ohneKommentareZeilen(probe);
  assert.ok(aus.includes("'https://x.de'"));
  assert.ok(aus.includes('`x // y`'));
  assert.ok(!/Full replacement|cover style|Exact value|About/.test(aus));
  assert.equal(aus.split('\n').length, probe.split('\n').length);
  // Regex mit \/\/ ist kein Kommentaranfang: der alte Name dahinter bleibt sichtbar
  const rx = 'const r = /^https?:\\/\\//; const s = "Full replacement";\n';
  assert.ok(ohneKommentareZeilen(rx).includes('Full replacement'));
  assert.equal(treffer(ohneKommentareZeilen(rx)).length, 1);
  // HTML: nur <!-- --> faellt weg, // nicht
  const html = '<a>Skip (https://x.de) or Full replacement</a>\n<!-- About\nExact value -->\n<p>Cover style</p>\n';
  const h = ohneKommentareHtml(html);
  assert.ok(h.includes('Full replacement') && h.includes('Cover style'));
  assert.ok(!/About|Exact value/.test(h));
  assert.equal(h.split('\n').length, html.split('\n').length);
  assert.equal(treffer(vorbereitet('x.html', html)).length, 2);
  // Entitaeten und Escapes werden abgebildet, Zeilenzahl bleibt
  const ent = "Mia&rsquo;s mood &#8217; &#X2019; &apos; &#39; &amp; a&nbsp;b&#160;c&#xA0;d\n";
  assert.equal(abbilden(ent), "Mia\u2019s mood \u2019 \u2019 ' ' & a b c d\n");
  const esc = 'Mia\\u2019s control \\u00A0 \\u00a0 \\x27\n';
  assert.equal(abbilden(esc), "Mia\u2019s control     '\n");
  assert.equal(treffer(vorbereitet('x.html', ent)).length, 1);
  assert.equal(treffer(vorbereitet('x.ts', esc)).length, 1);
  // Rueckstrich plus Apostroph, &#x27; und das Zeichen geschuetztes Leerzeichen (als Escape geschrieben)
  assert.equal(abbilden("'Mia\\'s control' &#x27; &#X27;"), "'Mia's control' ' '");
  assert.equal(treffer(vorbereitet('x.ts', "const a = 'Mia\\'s control';")).length, 1);
  assert.equal(abbilden('Full\u00a0replacement'), 'Full replacement');
  assert.equal(treffer(abbilden('Full\u00a0replacement')).length, 1);
  assert.equal(treffer(vorbereitet('x.html', 'Pack\u00a0and sound')).length, 1);
});

test('R4 Hilfe: jedes Muster trifft sein altes Beispiel und laesst das neue Wort in Ruhe', () => {
  const alt = ['Cover style', 'Mia’s mood', "Mia's control", 'Pack and sound', 'the Ledger', 'About', 'Strict', 'Full replacement', 'Exact value', 'Exact mood value', 'naughty bits', 'your own sites', 'Your own site'];
  const neu = ['Look', 'How strict I am', 'Mia’s extras', 'Mia Pack', 'Mia’s Ledger', 'About and help', 'Hide pages until checked', 'Swap the whole site for my gallery', 'Fine-tune', 'More adult sites', `${ERLAUBTE_WENDUNG}`];
  assert.ok(treffer('the ledger', TABELLE_TEXTE).length >= 1 && treffer('Mia’s Ledger', TABELLE_TEXTE).length === 0);
  for (const a of alt) assert.ok(treffer(a).length >= 1, `Muster verfehlt: ${a}`);
  for (const n of neu) assert.equal(treffer(n).length, 0, `Muster trifft neuen Namen: ${n}`);
});

// ---------- (a) Quelltext ----------
test('R4 (a): in Popup, Willkommen, Hilfe, Einstieg und Pack-Notiz steht kein alter Name (ohne Kommentare)', () => {
  assert.ok(dateien.length > 20, `zu wenige Dateien gefunden: ${dateien.length}`);
  const funde = [];
  for (const p of dateien) {
    const text = vorbereitet(p, readFileSync(p, 'utf8'));
    for (const t of treffer(text)) funde.push(`${p.slice(wurzel.length)}:${t.zeile} ${t.muster} -> "${t.stelle}"`);
  }
  assert.deepEqual(funde, [], `alte Namen im Quelltext:\n${funde.join('\n')}`);
});

// ---------- (b) fertige Texte ----------
/** Sammelt jede Zeichenkette rekursiv (Felder, Listen), Funktionen werden uebersprungen. */
export function zeichenketten(wert, pfad, aus = []) {
  if (typeof wert === 'string') aus.push({ pfad, text: wert });
  else if (Array.isArray(wert)) wert.forEach((w, i) => zeichenketten(w, `${pfad}[${i}]`, aus));
  else if (wert && typeof wert === 'object') for (const [k, w] of Object.entries(wert)) zeichenketten(w, `${pfad}.${k}`, aus);
  return aus;
}

test('R4 Hilfe: der Sammler findet Zeichenketten in Feldern und Listen und ueberspringt Funktionen', () => {
  const s = zeichenketten({ a: 'x', b: ['y', { c: 'z' }], f: () => 'nie' }, 'T');
  assert.deepEqual(s.map((x) => x.text), ['x', 'y', 'z']);
});

test('R4 (b): in den fertigen Texten (TEXT, Popup-Texte, Notiz-Texte) steht kein alter Name', () => {
  const quellen = { TEXT, ...Object.fromEntries(Object.entries(popupTexte).map(([k, v]) => [`popup/texte.${k}`, v])), ...Object.fromEntries(Object.entries(notizTexte).map(([k, v]) => [`popup/notiz-texte.${k}`, v])) };
  const alleTexte = zeichenketten(quellen, '').map((x) => ({ ...x, text: x.text.replace(/\u00a0/g, ' ') }));
  assert.ok(alleTexte.length > 80, `zu wenige Texte gesammelt: ${alleTexte.length}`);
  const funde = [];
  for (const { pfad, text } of alleTexte) for (const t of treffer(text, TABELLE_TEXTE)) funde.push(`${pfad} ${t.muster} -> "${t.stelle}" in "${text}"`);
  assert.deepEqual(funde, [], `alte Namen in fertigen Texten:\n${funde.join('\n')}`);
});

// ---------- (c) Gleichheit mit den Einstellungen ----------
test('R4 (c): Interview und Einstellungen nennen dieselben Dinge gleich', () => {
  assert.equal(TEXT.stimmungExakt.titel, g.NAME_FEIN);
  assert.equal(TEXT.stimmungExakt.reglerLabel, `${g.NAME_FEIN}: ${g.NAME_STIMMUNG}`);
  // bedienung-texte.ts ist in Node nicht ladbar: der Quelltext belegt denselben Ausdruck
  const bed = ohneKommentareZeilen(lies('entrypoints/options/bedienung-texte.ts'));
  assert.match(bed, /exakt:\s*\{\s*titel:\s*NAME_FEIN,[^}]*reglerLabel:\s*`\$\{NAME_FEIN\}: \$\{NAME_STIMMUNG\}`/, 'Einstellungen bauen Fein-Regler anders');
  assert.equal(TEXT.vorschauLabel, VORSCHAU_LABEL);
  assert.equal(TEXT.vorschauLabel, `Preview of your ${g.NAME_STIL}`);
  assert.ok(TEXT.i5Mehr.includes(g.NAME_ERSATZ), 'i5Mehr ohne NAME_ERSATZ');
  assert.ok(TEXT.i5Mehr.includes(g.NAME_EIGENE_SEITEN), 'i5Mehr ohne NAME_EIGENE_SEITEN');
  assert.equal(TEXT.i5Mehr, `My quiz, ${g.NAME_EIGENE_SEITEN} and ${g.NAME_ERSATZ} wait in the settings.`);
  assert.ok(!TEXT.i5Text.includes(g.NAME_ERSATZ) && !TEXT.i5Text.includes(g.NAME_EIGENE_SEITEN), 'i5Text (Sprechblase) nennt einen der Namen');
  assert.ok(TEXT.ersatzAn.startsWith(`${g.NAME_ERSATZ} is on:`), 'ersatzAn beginnt anders');
});

test('R4 (c): im Quelltext von texte.ts steht kein Namenswert ausgeschrieben', () => {
  const q = vorbereitet('src/einstieg/texte.ts', lies('src/einstieg/texte.ts'));
  for (const name of ['NAME_FEIN', 'NAME_ERSATZ', 'NAME_EIGENE_SEITEN', 'NAME_STIL', 'NAME_STIMMUNG']) {
    const wert = g[name];
    assert.ok(typeof wert === 'string' && wert.length >= 4, `${name} fehlt`);
    const m = new RegExp('\\b' + wert.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
    assert.ok(!m.test(q), `${name} steht ausgeschrieben in src/einstieg/texte.ts: "${wert}"`);
  }
});
