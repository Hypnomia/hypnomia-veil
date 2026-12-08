// Einheitstests Demo C1 (Bauer D der Nacht 7. auf 8.12.2026): die reinen Teile der Oberflaeche ohne Pack. Welche Karte in welcher Gruppe steht (ohne und mit Pack), R6, P4, P3,
// der Anker `#schau-<kennung>`, die Texte gegen den Demo-Bauplan 322 Abschnitt 8, die Logik des Notiz-Schalters (P5) und der Waechter (nur `entrypoints/options/` und
// `entrypoints/popup/` nennen `src/pack-notiz/`). Die Ansicht selbst (DOM) prueft der Browser-Test.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { PRESET_IDS, CUSTOM_ID, FREI_OHNE_PACK } from '../../src/presets.ts';
import { waehlbarAus } from '../../src/preset-def.ts';
import { PACK_STILE_TEXTE, SCHAU_TEXTE } from '../../src/oberflaeche/bedienung-texte.ts';
import { HINWEIS_WAHL_BLEIBT, NAME_PACK } from '../../src/oberflaeche/gemeinsam.ts';
import { bleibtKarte, freieKartenOhnePack, gruppenMitPack, kartenName, packGruppenOhnePack } from '../../src/oberflaeche/preset-texte.ts';
import { customZeilenSichtbar } from '../../src/oberflaeche/baukasten.ts';
import { PACK_NOTIZ_LEER } from '../../src/pack-notiz/logik.ts';
import { STATUS_LEER, TEXT_KAUF_PREIS, TEXT_KAUF_TITEL, TEXT_KNOPF_DATEI } from '../../entrypoints/options/pack-texte.ts';
import {
  NOTIZ_SCHALTER_TEXTE,
  PACK_FELD_TEXTE,
  SCHAU_KAUF_TEXTE,
  SCHAU_VOREINSTELLUNG,
  UMSCHALTER_TEXTE,
  demoFelderSichtbar,
  notizSchalterWert,
  notizSchreibteil,
  schauKennungAusAdresse,
  schauMoeglich,
} from '../../entrypoints/options/demo-texte.ts';

const alle = (g) => g.flatMap((x) => [...x.kennungen]);
const lies = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------- P2: Gruppen ----------
test('P2: ohne Pack stehen oben genau die drei freien Karten in "Classic"', () => {
  const g = freieKartenOhnePack();
  assert.equal(g.name, 'Classic');
  assert.deepEqual([...g.kennungen], ['mosaik', 'blur', 'zensurbalken']);
  assert.deepEqual([...g.kennungen], [...FREI_OHNE_PACK]);
});

test('P2: die zehn Pack-Stile (neun Karten und Custom) stehen in fuenf Gruppen, keine doppelt, keine fehlt', () => {
  const g = packGruppenOhnePack();
  assert.deepEqual(g.map((x) => x.name), ['Classic, with words', 'Your own mix', 'Whole person', 'With my face', 'With my stickers']);
  const k = alle(g);
  assert.equal(k.length, 10);
  assert.equal(new Set(k).size, 10);
  assert.ok(k.includes(CUSTOM_ID));
  // zusammen mit den drei freien Karten bleiben genau die zwoelf Karten und Custom
  assert.deepEqual([...k, ...freieKartenOhnePack().kennungen].sort(), [...PRESET_IDS, CUSTOM_ID].sort());
  assert.deepEqual(g[0].kennungen, ['mosaik-wort']);
  assert.deepEqual(g[2].kennungen, ['person-mosaik', 'person-blur']);
  assert.deepEqual(g[3].kennungen, ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur']);
  assert.deepEqual(g[4].kennungen, ['mia-sticker', 'sticker']);
});

test('P2: jede Karte der Pack-Gruppe ist ohne Pack gesperrt, jede der freien waehlbar', () => {
  for (const k of alle(packGruppenOhnePack())) assert.equal(waehlbarAus(k, false, false, false), false, k);
  for (const k of freieKartenOhnePack().kennungen) assert.equal(waehlbarAus(k, false, false, false), true, k);
});

test('P2: mit Pack gelten die Gruppen wie heute (vier Gruppen der Karten, dazu Your own mix) und Classic hat vier Karten', () => {
  const g = gruppenMitPack();
  assert.deepEqual(g.map((x) => x.name), ['With my face', 'With my stickers', 'Classic', 'Whole person', 'Your own mix']);
  assert.deepEqual(g.find((x) => x.id === 'klassisch').kennungen, ['mosaik', 'mosaik-wort', 'blur', 'zensurbalken']);
  assert.deepEqual(alle(g).sort(), [...PRESET_IDS, CUSTOM_ID].sort());
});

test('P2: die Gruppe heisst "Needs the Mia Pack", die zweite Ueberschrift "Classic, with words"', () => {
  assert.equal(PACK_STILE_TEXTE.titel, 'Needs the Mia Pack');
  assert.equal(PACK_STILE_TEXTE.klassischMitWorten, 'Classic, with words');
});

// ---------- R6 ----------
test('R6: ohne Pack bleibt die gespeicherte Wahl angehakt und gesperrt in ihrer Gruppe, genau bei Mosaic and words, Whole person und Custom', () => {
  const bleibt = [];
  for (const k of [...PRESET_IDS, CUSTOM_ID]) if (bleibtKarte(k, false) !== null) bleibt.push(k);
  assert.deepEqual(bleibt.sort(), ['custom', 'mosaik-wort', 'person-blur', 'person-mosaik']);
  for (const k of bleibt) assert.equal(bleibtKarte(k, false), k);
  // die Karte, die bleibt, steht in der Pack-Gruppe und ist gesperrt
  for (const k of bleibt) assert.ok(alle(packGruppenOhnePack()).includes(k) && !waehlbarAus(k, false, false, false), k);
});

test('R6: freie Karten und gespeicherte Mia- und Sticker-Stile (dort gilt Mosaic) haben keinen Satz, mit Pack nie', () => {
  for (const k of ['mosaik', 'blur', 'zensurbalken', 'mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker']) assert.equal(bleibtKarte(k, false), null, k);
  for (const k of [...PRESET_IDS, CUSTOM_ID]) assert.equal(bleibtKarte(k, true), null, `mit Pack ${k}`);
  assert.equal(bleibtKarte(undefined, false), null);
  assert.equal(bleibtKarte('unbekannt', false), null);
});

test('R6: eine gespeicherte Mischung (`custom:...`) zaehlt als Custom', () => {
  assert.equal(bleibtKarte('custom:mia:schwarz:w', false), CUSTOM_ID);
  assert.equal(bleibtKarte('custom:gibtsnicht', false), null);
});

test('R6: der Satz ist der Wortlaut aus dem Bauplan', () => {
  assert.equal(HINWEIS_WAHL_BLEIBT, 'You keep this style until you switch. To pick it again, you need the Mia Pack.');
});

// ---------- P4 ----------
test('P4: die drei Zeilen des Baukastens stehen nur, solange Custom gespeichert ist', () => {
  assert.equal(customZeilenSichtbar('custom'), true);
  for (const k of PRESET_IDS) assert.equal(customZeilenSichtbar(k), false, k);
  assert.equal(customZeilenSichtbar(undefined), false);
});

// ---------- P3 ----------
test('P3: Feld "Mia Pack" und Umschalter nur ohne Pack', () => {
  assert.equal(demoFelderSichtbar(false), true);
  assert.equal(demoFelderSichtbar(true), false);
});

// ---------- Anker ----------
test('Anker: `#schau-<kennung>` liefert die Kennung, alles andere null', () => {
  assert.equal(schauKennungAusAdresse('#schau-mia-wort'), 'mia-wort');
  assert.equal(schauKennungAusAdresse('#schau-custom'), 'custom');
  for (const h of ['', '#', '#schau-', '#schau', '#abschnitt-stil', '#neu', 'schau-mia-wort', '#schau-MIA', '#schau-a b', '#schau-../x', '#schau-%6Dia', `#schau-${'a'.repeat(41)}`, '#schau-mia-wort#x']) {
    assert.equal(schauKennungAusAdresse(h), null, h);
  }
});

test('Anker: die Schau gibt es nur ohne Pack und nur fuer eine gesperrte Karte', () => {
  for (const k of [...PRESET_IDS, CUSTOM_ID]) {
    const frei = FREI_OHNE_PACK.includes(k);
    assert.equal(schauMoeglich(k, false), !frei, `ohne Pack ${k}`);
    assert.equal(schauMoeglich(k, true), false, `mit Pack ${k}`);
  }
  assert.equal(schauMoeglich(null, false), false);
  assert.equal(schauMoeglich('gibtsnicht', false), false);
  assert.equal(schauMoeglich('constructor', false), false);
  assert.equal(schauMoeglich('__proto__', false), false);
  assert.equal(schauMoeglich(SCHAU_VOREINSTELLUNG, false), true);
  assert.equal(SCHAU_VOREINSTELLUNG, 'mia-wort');
});

// ---------- Texte ----------
test('Texte: Wortlaut gegen Bauplan Abschnitt 8 und vorhandene Konstanten', () => {
  assert.equal(PACK_FELD_TEXTE.titel, 'Mia Pack');
  assert.equal(PACK_FELD_TEXTE.titel, NAME_PACK);
  assert.equal(PACK_FELD_TEXTE.status, STATUS_LEER);
  assert.equal(STATUS_LEER, 'No pack yet. Mosaic, Blur and Censor bars work without it.');
  assert.equal(PACK_FELD_TEXTE.preis, TEXT_KAUF_PREIS);
  assert.equal(PACK_FELD_TEXTE.kaufen, 'Get the Mia Pack');
  assert.equal(PACK_FELD_TEXTE.kaufen, TEXT_KAUF_TITEL);
  assert.equal(PACK_FELD_TEXTE.datei, TEXT_KNOPF_DATEI);
  assert.equal(PACK_FELD_TEXTE.datei, 'Choose the pack file');
  assert.deepEqual([...PACK_FELD_TEXTE.liste], ['Ten more styles, with my face and stickers', 'Your own mix of styles', 'My quiz and swaps on adult sites', 'My ads, flash words, spiral and sounds']);
  assert.equal(PACK_FELD_TEXTE.zeigen, 'See it with my Pack');
  assert.equal(UMSCHALTER_TEXTE.mitPack, 'With my Pack');
  assert.equal(NOTIZ_SCHALTER_TEXTE.titel, 'Mia’s notes about the Pack');
  assert.equal(NOTIZ_SCHALTER_TEXTE.hinweis, 'About once a week, only here in my popup.');
  assert.equal(SCHAU_KAUF_TEXTE.knopf, 'Get the Mia Pack');
  assert.equal(SCHAU_KAUF_TEXTE.preis, TEXT_KAUF_PREIS);
  assert.equal(SCHAU_KAUF_TEXTE.zurueck, 'Back to yours');
  assert.equal(SCHAU_TEXTE.zurueck, 'Back to yours');
  assert.equal(SCHAU_TEXTE.satzKarte('Blur'), 'With my Pack it looks like this. Right now I use Blur for you.');
});

test('Texte: kein neuer Betrag, nur der Satz der Pack-Karte; kein Gedankenstrich, typografisches Apostroph, Namen der Karten', () => {
  const alleTexte = JSON.stringify([PACK_FELD_TEXTE, UMSCHALTER_TEXTE, NOTIZ_SCHALTER_TEXTE, SCHAU_KAUF_TEXTE, PACK_STILE_TEXTE]);
  assert.equal(/[–—]/.test(alleTexte), false);
  assert.equal(alleTexte.includes("'"), false);
  const betraege = alleTexte.match(/€\s?\d+([.,]\d+)?/g) ?? [];
  assert.deepEqual(betraege.sort(), (TEXT_KAUF_PREIS.match(/€\s?\d+([.,]\d+)?/g) ?? []).concat(TEXT_KAUF_PREIS.match(/€\s?\d+([.,]\d+)?/g) ?? []).sort());
  assert.equal(kartenName('custom'), 'Custom');
  assert.equal(kartenName('mia-wort'), 'My face, black, words');
});

// ---------- P5: Notiz-Schalter ----------
test('P5: der Wert ist `!aus`, ein ungelesener Stand steht aus', () => {
  assert.equal(notizSchalterWert({ ...PACK_NOTIZ_LEER, aus: false }), true);
  assert.equal(notizSchalterWert({ ...PACK_NOTIZ_LEER, aus: true }), false);
  assert.equal(notizSchalterWert(null), false);
});

test('P5: Aus schreibt nachAbstellen (auch bei ungelesenem Stand), An nachEinschalten, bei ungelesenem Stand nichts', () => {
  const an = { ...PACK_NOTIZ_LEER, aus: false, letzteAnzeige: 5, anzeigeTag: '2026-12-01', runde: 100 };
  const aus = notizSchreibteil(false, an);
  assert.equal(aus.aus, true);
  assert.equal(aus.erledigtTag, '2026-12-01'); // wie "Not now"
  assert.equal(aus.letzteAnzeige, 5);
  const ausUngelesen = notizSchreibteil(false, null);
  assert.equal(ausUngelesen.aus, true);
  const wieder = notizSchreibteil(true, { ...an, aus: true });
  assert.equal(wieder.aus, false);
  assert.equal(wieder.letzteAnzeige, 5); // der Abstand laeuft weiter
  assert.equal(notizSchreibteil(true, null), null);
});

// ---------- Waechter N7 und Ansicht ohne Anforderung ----------
function dateien(ordner, aus = []) {
  for (const n of readdirSync(ordner)) {
    const p = join(ordner, n);
    if (statSync(p).isDirectory()) dateien(p, aus);
    else if (/\.(ts|mjs|js|css|html)$/.test(n)) aus.push(p);
  }
  return aus;
}

test('Waechter N7: nur entrypoints/options/ und entrypoints/popup/ (und das Modul selbst) nennen src/pack-notiz/', () => {
  const wurzel = fileURLToPath(new URL('../../', import.meta.url));
  const erlaubt = ['entrypoints/options/', 'entrypoints/popup/', 'src/pack-notiz/'];
  const verstoesse = [];
  for (const ordner of ['src', 'entrypoints']) {
    for (const p of dateien(join(wurzel, ordner))) {
      const rel = p.slice(wurzel.length);
      if (erlaubt.some((e) => rel.startsWith(e))) continue;
      if (/pack-notiz/.test(readFileSync(p, 'utf8'))) verstoesse.push(rel);
    }
  }
  assert.deepEqual(verstoesse, []);
});

test('Popup und Willkommen bleiben unveraendert: die neuen Teile der Karten und der Vorschau haengen an einer Angabe des Aufrufers', () => {
  const karten = lies('src/oberflaeche/presets-ansicht.ts');
  assert.match(karten, /demo\?: boolean/);
  assert.match(karten, /if \(!o\.demo\) return;/); // Schloss
  assert.match(karten, /if \(o\.demo\) \{\s*kasten = /); // Gruppe nur auf Anforderung
  assert.match(karten, /if \(o\.demo\) \{\s*ordneLage/); // Umordnen nur auf Anforderung
  const ansicht = lies('src/oberflaeche/vorschau/ansicht.ts');
  assert.match(ansicht, /schauKauf\?: SchauKauf/);
  assert.match(ansicht, /if \(!o\.schauKauf\) return null;/);
  // die Aufrufer ausser der Einstellungsseite nennen die Angaben nicht
  for (const p of ['entrypoints/willkommen/interview.ts', 'entrypoints/popup/main.ts']) {
    const s = lies(p);
    assert.equal(/demo:\s*true|schauKauf|beiSchauWechsel/.test(s), false, p);
  }
});

test('demo.css: nur Werte aus tokens-rose.css (kein Farbwert, keine freie Laenge, kein Verlauf, keine alten Namen)', () => {
  const css = lies('entrypoints/options/demo.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false);
  assert.equal(/\b(rgb|hsl)a?\(/.test(css), false);
  assert.equal(/gradient/.test(css), false);
  assert.equal(/\d(px|rem|em)\b/.test(css), false);
  assert.equal(/--v-(rosa|lav|a-|fingerziel|radius|schatten\b|verlauf)/.test(css), false);
  // jede Variable kommt in tokens-rose.css vor
  const tokens = lies('src/oberflaeche/design/tokens-rose.css');
  for (const m of css.matchAll(/var\((--v-[a-z0-9-]+)\)/g)) assert.ok(tokens.includes(`${m[1]}:`), m[1]);
  // kein Selektor zweimal
  const selektoren = [...css.matchAll(/(^|\})\s*([^{}]+)\{/g)].map((m) => m[2].trim());
  assert.equal(new Set(selektoren).size, selektoren.length);
});

// ---------- Nacharbeit nach dem Pruefbericht (F2, F3, H1, H8) ----------
test('F2: "Back to yours" gibt den Fokus nur an einen sichtbaren Ausloeser zurueck; der Feld-Knopf ist nie Ausloeser', () => {
  const a = lies('src/oberflaeche/vorschau/ansicht.ts');
  assert.match(a, /!ziel\.closest\('\[hidden\]'\)/);
  assert.match(a, /getClientRects\(\)\.length > 0/);
  const f = lies('entrypoints/options/pack-feld.ts');
  assert.match(f, /starteSchauMitKennung\(SCHAU_VOREINSTELLUNG\);\s*fokusUmschalter\(\);/);
  assert.match(lies('entrypoints/options/vorschau-platz.ts'), /ausloeser \?\? mitPackKnopf/);
});

test('F3: der Kaufknopf im Fenster schliesst es zuerst, das close-Ereignis zieht den Fokus dann nicht zurueck', () => {
  const a = lies('src/oberflaeche/vorschau/ansicht.ts');
  assert.match(a, /if \(imFenster && dialog\.open\) \{\s*kaufGeht = true;\s*dialog\.close\(\);\s*\}\s*k\.beiKlick\(\);/);
  assert.match(a, /if \(kaufGeht\) \{\s*kaufGeht = false;\s*return;\s*\}\s*kachel\.focus\(\);/);
});

test('H8: der Pack-Hinweis wird nur unterdrueckt, wenn der R6-Satz sichtbar ist', () => {
  assert.match(lies('entrypoints/options/grund.ts'), /karten\.bleibtSatz && !karten\.bleibtSatz\.hidden && packText0 === karten\.bleibtSatz\.textContent/);
});

test('H1: die Abfrage der klebenden Reiterleiste schliesst 700 nicht ein', () => {
  const g = lies('entrypoints/options/grund.ts');
  assert.match(g, /matchMedia\('\(max-width: 699\.98px\)'\)/);
  assert.equal(g.includes("(max-width: 700px)"), false);
});
