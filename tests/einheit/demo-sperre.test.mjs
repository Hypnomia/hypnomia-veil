// Einheitstests der Sperre des Waehlens ohne Pack (Demo, Entscheidung 322, Regeln S1 bis S4, R1 bis R6, K1, F7, F8): die Wirkung bleibt fuer jede gespeicherte Wahl wie vor dem Umbau
// (R1: feste Tabelle aus `data`, erzeugt aus dem Stand 2c74157, nie zur Laufzeit aus dem Code), nur das NEU-Waehlen haengt an "irgendein Pack da" (`waehlbar`).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { STANDARD, vervollstaendige, waehleBeimErstenPack, waehlePreset } from '../../src/einstellungen.ts';
import { CUSTOM_FLAECHE, CUSTOM_GESICHT, FREI_OHNE_PACK, PRESET_IDS, presetFuerPack } from '../../src/presets.ts';
import { presetDef, waehlbar, wahlBleibt } from '../../src/preset-def.ts';
import { kurzAusRoh, presetFuerPackKurz } from '../../src/pack/vertrag.ts';
import { FACE_WAHLEN, FLAECHE_WAHLEN, faceGesperrt, faceSchreibteil, flaecheGesperrt, flaecheSchreibteil, gespeichertGesperrt, woerterSchreibteil } from '../../src/oberflaeche/baukasten.ts';
import { SCHAU_TEXTE } from '../../src/oberflaeche/bedienung-texte.ts';
import { HINWEIS_MIA_PACK_FEHLT, HINWEIS_PACK_OHNE_PATCH, HINWEIS_PACK_STILE, HINWEIS_WAHL_BLEIBT, HINWEIS_WORT_OHNE_PACK } from '../../src/oberflaeche/gemeinsam.ts';
import { waehleStilHinweise } from '../../src/oberflaeche/hinweise.ts';
import { packHinweis, popupStilText } from '../../src/oberflaeche/preset-texte.ts';
import { STATUS_LEER } from '../../entrypoints/options/pack-texte.ts';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOLL = JSON.parse(readFileSync(join(WURZEL, 'tests', 'einheit', 'daten', 'demo-sperre-r1-soll.json'), 'utf8'));

// Pack-Stufen als Kurzfassung (nur die Freischaltungen zaehlen).
const STUFEN = {
  keins: null,
  nurPatch: ['stil:mia-patch'],
  nurSticker: ['zensur:sticker'],
  beide: ['stil:mia-patch', 'zensur:sticker'],
};
const packVon = (freischaltungen) => (freischaltungen ? { id: 'test', freischaltungen } : null);
const MISCHUNGEN = [];
for (const g of CUSTOM_GESICHT) for (const f of CUSTOM_FLAECHE) for (const w of [false, true]) MISCHUNGEN.push({ gesicht: g, flaeche: f, woerter: w });
const mischungsKennung = (m) => `custom:${m.gesicht}:${m.flaeche}:${m.woerter ? 'w' : '-'}`;
const ALLE_52 = [...PRESET_IDS, ...MISCHUNGEN.map(mischungsKennung)];

// ---------- R1: die Wirkung ist fuer jede der 52 Kennungen mal vier Pack-Stufen mal Eye bar wie vor dem Umbau ----------
test('R1: presetFuerPack und presetDef(...).gilt fuer 52 Kennungen mal 4 Pack-Stufen mal Eye bar gleich der festen Tabelle (416 Zeilen)', () => {
  assert.equal(SOLL.kennungen, 52);
  assert.equal(ALLE_52.length, 52);
  assert.equal(Object.keys(SOLL.zeilen).length, 52 * 4 * 2);
  let n = 0;
  for (const k of ALLE_52) {
    for (const [stufe, fs] of Object.entries(STUFEN)) {
      for (const balken of [false, true]) {
        const soll = SOLL.zeilen[`${k}|${stufe}|${balken ? 'balken' : 'ohne'}`];
        assert.ok(soll, `${k}/${stufe}: Zeile fehlt`);
        const pack = packVon(fs);
        assert.equal(presetFuerPack(k, !!fs?.includes('stil:mia-patch'), !!fs?.includes('zensur:sticker')), soll.fuerPack, `${k}/${stufe}: presetFuerPack`);
        const d = presetDef({ preset: k, augenbalken: balken }, pack).gilt;
        assert.deepEqual({ id: d.id, gesicht: d.gesicht, koerper: d.koerper, augen: d.augen, person: d.person }, { id: soll.id, gesicht: soll.gesicht, koerper: soll.koerper, augen: soll.augen, person: soll.person }, `${k}/${stufe}/${balken}: gilt`);
        n++;
      }
    }
  }
  assert.equal(n, 416);
});

// ---------- R2: was keine Pack-Daten braucht, wirkt ohne Pack genau wie gespeichert ----------
test('R2: person-mosaik, person-blur, mosaik-wort und Custom ohne Mia und Sticker: gilt ist ohne Pack die gespeicherte Wahl (gewaehlt gleich gilt)', () => {
  for (const preset of ['person-mosaik', 'person-blur', 'mosaik-wort', 'mosaik', 'blur', 'zensurbalken']) {
    for (const balken of [false, true]) {
      const r = presetDef({ preset, augenbalken: balken }, null);
      assert.equal(r.gilt, r.gewaehlt, `${preset}/${balken}`);
      assert.equal(r.gilt.id, preset);
    }
  }
  let n = 0;
  for (const m of MISCHUNGEN) {
    if (m.gesicht === 'mia' || m.gesicht === 'sticker' || m.flaeche === 'sticker') continue;
    const r = presetDef({ preset: 'custom', custom: m }, null);
    assert.equal(r.gilt.id, mischungsKennung(m), `custom ${mischungsKennung(m)}`);
    assert.equal(r.gilt, r.gewaehlt);
    assert.deepEqual({ ...r.gilt.mischung }, m);
    n++;
  }
  assert.equal(n, 3 * 3 * 2); // Gesicht mosaik, blur, schwarz; Flaeche schwarz, mosaik, blur; Woerter aus und an
});

test('R2: Mia und Sticker ohne Pack gelten weiter als Mosaik (bisheriger Satz), Custom bausteinweise', () => {
  for (const preset of ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker']) assert.equal(presetDef({ preset }, null).gilt.id, 'mosaik', preset);
  assert.equal(presetDef({ preset: 'custom', custom: { gesicht: 'mia', flaeche: 'blur', woerter: false } }, null).gilt.id, 'custom:mosaik:blur:-');
  assert.equal(presetDef({ preset: 'custom', custom: { gesicht: 'blur', flaeche: 'sticker', woerter: true } }, null).gilt.id, 'custom:blur:mosaik:w');
});

// ---------- R3: die geltende Definition hat nie ein leeres Gesicht oder einen leeren Koerper ----------
test('R3: gilt.gesicht und gilt.koerper sind nie null (52 Kennungen mal 4 Pack-Stufen, dazu unbekannte und fehlende Kennungen)', () => {
  for (const k of [...ALLE_52, undefined, null, '', 'gibt-es-nicht', 'custom', 'constructor']) {
    for (const fs of Object.values(STUFEN)) {
      for (const balken of [false, true]) {
        const d = presetDef({ preset: k, augenbalken: balken }, packVon(fs)).gilt;
        assert.notEqual(d.gesicht, null, `${String(k)}: gesicht`);
        assert.notEqual(d.koerper, null, `${String(k)}: koerper`);
      }
    }
  }
});

// ---------- waehlbar: feste Tabelle ----------
const ZWOELF_FREI_OHNE_PACK = ['mosaik', 'blur', 'zensurbalken'];
const MIT_PACK_OHNE_FREISCHALTUNG = [...ZWOELF_FREI_OHNE_PACK, 'mosaik-wort', 'person-mosaik', 'person-blur', 'custom'];
const PACK_LAGEN = {
  'kein Pack': { pack: null, soll: ZWOELF_FREI_OHNE_PACK },
  'Pack ohne Freischaltungen': { pack: { id: 'p', freischaltungen: [] }, soll: MIT_PACK_OHNE_FREISCHALTUNG },
  nurPatch: { pack: { id: 'p', freischaltungen: ['stil:mia-patch'] }, soll: [...MIT_PACK_OHNE_FREISCHALTUNG, 'mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur'] },
  nurSticker: { pack: { id: 'p', freischaltungen: ['zensur:sticker'] }, soll: [...MIT_PACK_OHNE_FREISCHALTUNG, 'mia-sticker', 'sticker'] },
  beide: { pack: { id: 'p', freischaltungen: ['stil:mia-patch', 'zensur:sticker'] }, soll: [...MIT_PACK_OHNE_FREISCHALTUNG, 'mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker'] },
};

test('waehlbar: die zwoelf Presets und Custom mal fuenf Pack-Lagen als feste Tabelle (S1, S2)', () => {
  assert.deepEqual([...FREI_OHNE_PACK], ZWOELF_FREI_OHNE_PACK);
  assert.ok(Object.isFrozen(FREI_OHNE_PACK));
  for (const [lage, { pack, soll }] of Object.entries(PACK_LAGEN)) {
    for (const k of [...PRESET_IDS, 'custom']) assert.equal(waehlbar(k, pack), soll.includes(k), `${lage}: ${k}`);
    // S1: ohne Pack genau drei Karten frei, neun plus Custom gesperrt
    if (pack === null) assert.equal([...PRESET_IDS, 'custom'].filter((k) => waehlbar(k, pack)).length, 3);
    // jede Mischungs-Kennung folgt Custom
    for (const m of MISCHUNGEN) assert.equal(waehlbar(mischungsKennung(m), pack), pack !== null, `${lage}: ${mischungsKennung(m)}`);
    // undefined zaehlt wie kein Pack
    if (pack === null) for (const k of PRESET_IDS) assert.equal(waehlbar(k, undefined), soll.includes(k));
  }
});

test('waehlbar: unbekannte Kennung ist nie waehlbar', () => {
  for (const k of ['gibt-es-nicht', '', undefined, null, 42, 'constructor', '__proto__', 'custom:nix:nix:-']) {
    for (const { pack } of Object.values(PACK_LAGEN)) assert.equal(waehlbar(k, pack), false, `${String(k)}`);
  }
});

// ---------- F7: "Pack da" ist die Kurzfassung, nicht die Freischaltung stil:mia-patch ----------
test('F7: Pack ohne stil:mia-patch: Wirkung wie ohne Pack, die vier Stile und Custom waehlbar, Mia und Sticker nicht', () => {
  const ohneFreischaltung = { id: 'p', freischaltungen: [] };
  const nurAnderes = { id: 'p', freischaltungen: ['erwachsen:vorschau'] };
  for (const pack of [ohneFreischaltung, nurAnderes]) {
    for (const k of ALLE_52) assert.equal(presetFuerPackKurz(k, pack), presetFuerPackKurz(k, null), `Wirkung ${k}`);
    for (const k of ['mosaik-wort', 'person-mosaik', 'person-blur', 'custom']) assert.equal(waehlbar(k, pack), true, k);
    for (const k of ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker']) assert.equal(waehlbar(k, pack), false, k);
  }
});

test('F7: Kurzfassung mit `freischaltungen`, das kein Feld ist (kein Array, fehlt, Muell): direkt und ueber kurzAusRoh gilt "Pack da" und keine Freischaltung', () => {
  for (const kaputt of [undefined, null, 'stil:mia-patch', 42, {}, { 0: 'stil:mia-patch' }]) {
    const roh = { id: 'p', version: '1', ...(kaputt === undefined ? {} : { freischaltungen: kaputt }) };
    const kurz = kurzAusRoh(roh);
    for (const pack of [roh, kurz]) {
      assert.ok(pack);
      for (const k of ALLE_52) assert.equal(presetFuerPackKurz(k, pack), presetFuerPackKurz(k, null), `Wirkung ${k}`);
      for (const k of ['mosaik', 'blur', 'zensurbalken', 'mosaik-wort', 'person-mosaik', 'person-blur', 'custom']) assert.equal(waehlbar(k, pack), true, `${String(kaputt)}: ${k}`);
      for (const k of ['mia-wort', 'mia-blur', 'mia-sticker', 'sticker']) assert.equal(waehlbar(k, pack), false, `${String(kaputt)}: ${k}`);
    }
    assert.deepEqual(kurz.freischaltungen, [], 'kurzAusRoh macht daraus eine leere Liste');
  }
  // ohne `id` ist es kein Pack (kurzAusRoh liefert null): dann wie ohne Pack
  assert.equal(kurzAusRoh({ freischaltungen: ['stil:mia-patch'] }), null);
  assert.equal(waehlbar('person-blur', kurzAusRoh({ freischaltungen: ['stil:mia-patch'] })), false);
});

// ---------- R6: die gespeicherte Wahl bleibt, auch wenn sie nicht neu waehlbar ist ----------
test('wahlBleibt: wahr genau ohne Pack, bei nicht waehlbarer gespeicherter Wahl, die selbst weiter wirkt (Custom und die Stile mit braucht null ausserhalb der drei)', () => {
  const soll = { 'mosaik-wort': true, 'person-mosaik': true, 'person-blur': true, custom: true, mosaik: false, blur: false, zensurbalken: false };
  for (const preset of PRESET_IDS) {
    const erwartet = soll[preset] ?? false; // Mia- und Sticker-Stile: dort gilt Mosaik und der bisherige Satz
    assert.equal(wahlBleibt({ preset }, null), erwartet, `ohne Pack: ${preset}`);
    assert.equal(wahlBleibt({ preset }, undefined), erwartet, `undefined: ${preset}`);
    for (const lage of ['Pack ohne Freischaltungen', 'nurPatch', 'nurSticker', 'beide']) assert.equal(wahlBleibt({ preset }, PACK_LAGEN[lage].pack), false, `${lage}: ${preset}`);
  }
  assert.equal(wahlBleibt({ preset: 'custom' }, null), true);
  assert.equal(wahlBleibt({ preset: 'custom', custom: { gesicht: 'mia', flaeche: 'blur', woerter: false } }, null), true);
  for (const lage of ['Pack ohne Freischaltungen', 'nurPatch', 'beide']) assert.equal(wahlBleibt({ preset: 'custom' }, PACK_LAGEN[lage].pack), false);
  // unbekannt oder fehlend: gilt als Mosaik, das frei waehlbar ist, also bleibt nichts
  for (const preset of [undefined, null, '', 'gibt-es-nicht']) assert.equal(wahlBleibt({ preset }, null), false, String(preset));
});

// ---------- F8 als Einheit: erstes Pack ----------
test('F8: waehleBeimErstenPack stellt von mosaik, blur und zensurbalken auf mia-wort um (Face wird mit eingeschaltet), gespeichertes mia-wort laeuft wie vor der Demo durch waehlePreset, sonst bleibt alles', () => {
  for (const preset of [...PRESET_IDS, 'custom']) {
    for (const faceAn of [false, true]) {
      const alt = { preset, zonen: { ...STANDARD.zonen, face: { ...STANDARD.zonen.face, an: faceAn } }, custom: { gesicht: 'blur', flaeche: 'blur', woerter: false } };
      const r = waehleBeimErstenPack(alt);
      const label = `${preset}/face ${faceAn ? 'an' : 'aus'}`;
      if (FREI_OHNE_PACK.includes(preset)) {
        assert.equal(r.teil.preset, 'mia-wort', label);
        if (faceAn) {
          assert.deepEqual(r.teil, { preset: 'mia-wort' }, label);
          assert.equal(r.faceEingeschaltet, false, label);
        } else {
          assert.equal(r.faceEingeschaltet, true, label);
          assert.equal(r.teil.zonen.face.an, true, label);
        }
      } else if (preset === 'mia-wort') {
        // K2: gespeichertes mia-wort wie vor der Demo (HEAD): dasselbe Ergebnis wie waehlePreset(alt, 'mia-wort')
        assert.deepEqual(r, waehlePreset(alt, 'mia-wort'), label);
      } else {
        assert.deepEqual(r, { teil: {}, faceEingeschaltet: false }, label);
      }
      // fuer jede Kennung genau eines von beiden: nichts, oder das Ergebnis von waehlePreset(alt, 'mia-wort')
      assert.ok(JSON.stringify(r) === JSON.stringify({ teil: {}, faceEingeschaltet: false }) || JSON.stringify(r) === JSON.stringify(waehlePreset(alt, 'mia-wort')), `${label}: nichts oder waehlePreset`);
      assert.equal('augenbalken' in r.teil, false, `${label}: Eye bar bleibt unberuehrt`);
    }
  }
});

// ---------- Schreibteile des Baukastens (S4) ----------
const alt = { zonen: { ...STANDARD.zonen, face: { an: true } }, augenbalken: false, custom: { gesicht: 'blur', flaeche: 'blur', woerter: true } };
const OHNE_PACK = { mia: false, sticker: false, packDa: false };
const PACK_OHNE_ALLES = { mia: false, sticker: false, packDa: true };
const ALLES = { mia: true, sticker: true, packDa: true };

test('S4: ohne Pack (packDa falsch) schreiben Face, Everything else und Words nichts, auch mit gesetzten Freischaltungen', () => {
  for (const frei of [OHNE_PACK, { mia: true, sticker: true, packDa: false }]) {
    for (const wahl of FACE_WAHLEN) assert.equal(faceSchreibteil(alt, wahl, frei), null, `face ${wahl}`);
    for (const wahl of FLAECHE_WAHLEN) assert.equal(flaecheSchreibteil(alt, wahl, frei), null, `flaeche ${wahl}`);
    for (const an of [true, false]) assert.equal(woerterSchreibteil(alt, an, frei), null, `woerter ${an}`);
  }
});

test('S4: mit Pack schreiben die Zeilen wie bisher, Mia und Sticker nur mit ihrer Freischaltung', () => {
  for (const wahl of FACE_WAHLEN) {
    assert.ok(faceSchreibteil(alt, wahl, ALLES), wahl);
    const ohne = faceSchreibteil(alt, wahl, PACK_OHNE_ALLES);
    assert.equal(ohne === null, wahl === 'mia' || wahl === 'sticker', `Pack ohne Freischaltung: ${wahl}`);
  }
  for (const wahl of FLAECHE_WAHLEN) {
    assert.ok(flaecheSchreibteil(alt, wahl, ALLES), wahl);
    assert.equal(flaecheSchreibteil(alt, wahl, PACK_OHNE_ALLES) === null, wahl === 'sticker', `Pack ohne Freischaltung: ${wahl}`);
  }
  assert.deepEqual(woerterSchreibteil(alt, false, PACK_OHNE_ALLES), { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'blur', woerter: false } });
  assert.deepEqual(woerterSchreibteil(alt, true, ALLES), { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'blur', woerter: true } });
  assert.equal(woerterSchreibteil(alt, 'ja', ALLES), null, 'kein Boolean schreibt nichts');
});

test('Sperren des Baukastens behalten ihre Bedeutung und fragen packDa nicht (Baustein braucht Freischaltung, Wirkung)', () => {
  for (const packDa of [true, false]) {
    assert.equal(faceGesperrt('mia', { mia: false, sticker: false, packDa }), true);
    assert.equal(faceGesperrt('mia', { mia: true, sticker: false, packDa }), false);
    assert.equal(faceGesperrt('sticker', { mia: true, sticker: false, packDa }), true);
    assert.equal(faceGesperrt('mosaik', { mia: false, sticker: false, packDa }), false);
    assert.equal(flaecheGesperrt('sticker', { mia: true, sticker: false, packDa }), true);
    assert.equal(flaecheGesperrt('blur', { mia: false, sticker: false, packDa }), false);
    const s = { zonen: { ...STANDARD.zonen, face: { an: true } }, augenbalken: false, custom: { gesicht: 'blur', flaeche: 'blur', woerter: false } };
    assert.deepEqual(gespeichertGesperrt(s, { mia: false, sticker: false, packDa }), { face: false, flaeche: false });
  }
});

// ---------- Texte (Entwuerfe, Plan Abschnitt 8) ----------
test('Texte: neue Saetze woertlich, packHinweis ohne Angabe nennt beide Saetze, mit Angabe wie bisher', () => {
  assert.equal(HINWEIS_PACK_STILE, 'Whole person, my words and your own mix come with the Mia Pack.');
  assert.equal(HINWEIS_WAHL_BLEIBT, 'You keep this style until you switch. To pick it again, you need the Mia Pack.');
  assert.equal(STATUS_LEER, 'No pack yet. Mosaic, Blur and Censor bars work without it.');
  assert.equal(HINWEIS_PACK_OHNE_PATCH, 'No usable face of mine here, so my face styles stay locked. Classic and Whole person work.');
  // alle Karten gezeigt, kein Pack
  assert.equal(packHinweis(false, null, false), `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
  assert.equal(packHinweis(false, undefined, true), `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
  // mit Angabe `braucht` (Popup): der bisherige Satz
  assert.equal(packHinweis(false, null, false, 'pack'), HINWEIS_MIA_PACK_FEHLT);
  assert.equal(packHinweis(false, null, false, 'sticker'), HINWEIS_MIA_PACK_FEHLT);
  // mit Pack: unveraendert
  assert.equal(packHinweis(false, { id: 'p' }, true), HINWEIS_PACK_OHNE_PATCH);
  assert.equal(packHinweis(true, { id: 'p' }, true), '');
});

test('Texte: SCHAU_TEXTE.satzKarte nennt den Stil, der jetzt gilt; satzBaustein bleibt', () => {
  assert.equal(typeof SCHAU_TEXTE.satzKarte, 'function');
  assert.equal(SCHAU_TEXTE.satzKarte('Mosaic'), 'With my Pack it looks like this. Right now I use Mosaic for you.');
  assert.equal(SCHAU_TEXTE.satzKarte('Whole person, blur'), 'With my Pack it looks like this. Right now I use Whole person, blur for you.');
  assert.equal(SCHAU_TEXTE.satzKarte('your own mix'), 'With my Pack it looks like this. Right now I use your own mix for you.');
  assert.equal(SCHAU_TEXTE.satzBaustein, 'With my Pack it looks like this. Right now that part is Mosaic.');
});

const zustand = (extra) => ({ gilt: { gesicht: 'mosaik', woerter: false }, frei: false, mitSticker: false, pack: null, faceAn: false, faceGeradeEingeschaltet: false, gesichter: null, woerterOhneThemen: false, ...extra });

test('Texte: waehleStilHinweise: W21 geht vor R6, R6 geht vor dem allgemeinen Pack-Satz, vor kein-gesicht und face-ein; ohne das Feld bleibt jede heutige Antwort', () => {
  assert.deepEqual(waehleStilHinweise(zustand({ wahlBleibt: true })).gewoehnlich, { art: 'pack', text: HINWEIS_WAHL_BLEIBT });
  // W21: kein Pack und Stil mit Woertern geht vor R6
  const mitWort = zustand({ gilt: { gesicht: 'mosaik-wort', woerter: true } });
  assert.deepEqual(waehleStilHinweise(mitWort).gewoehnlich, { art: 'wort-ohne-pack', text: HINWEIS_WORT_OHNE_PACK });
  assert.deepEqual(waehleStilHinweise({ ...mitWort, wahlBleibt: true }).gewoehnlich, { art: 'wort-ohne-pack', text: HINWEIS_WORT_OHNE_PACK });
  // R6 vor kein-gesicht und face-ein (Mias Gesicht, Pack da, frei)
  const ausPack = { frei: true, mitSticker: true, pack: { freischaltungen: ['stil:mia-patch'] }, gilt: { gesicht: 'mia-gesicht', woerter: false }, faceAn: true };
  assert.equal(waehleStilHinweise(zustand({ ...ausPack, gesichter: { fertig: true, gesamt: 3, mit: 0 } })).gewoehnlich?.art, 'kein-gesicht');
  assert.deepEqual(waehleStilHinweise(zustand({ ...ausPack, gesichter: { fertig: true, gesamt: 3, mit: 0 }, wahlBleibt: true })).gewoehnlich, { art: 'pack', text: HINWEIS_WAHL_BLEIBT });
  assert.equal(waehleStilHinweise(zustand({ ...ausPack, faceGeradeEingeschaltet: true })).gewoehnlich?.art, 'face-ein');
  assert.deepEqual(waehleStilHinweise(zustand({ ...ausPack, faceGeradeEingeschaltet: true, wahlBleibt: true })).gewoehnlich, { art: 'pack', text: HINWEIS_WAHL_BLEIBT });
  // Face an mit Mias Gesicht: der Satz "nie" bleibt daneben
  const mia = waehleStilHinweise(zustand({ gilt: { gesicht: 'mia-gesicht', woerter: false }, wahlBleibt: true }));
  assert.equal(mia.gewoehnlich.text, HINWEIS_WAHL_BLEIBT);
  assert.notEqual(mia.nie, '');
  // falsch oder fehlend: wie heute
  for (const z of [zustand({}), zustand({ wahlBleibt: false })]) {
    assert.equal(waehleStilHinweise(z).gewoehnlich?.art, 'pack');
    assert.equal(waehleStilHinweise(z).gewoehnlich?.text, `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
  }
});

const popup = (e, pack, extra = {}) => {
  const def = presetDef(e, pack);
  const frei = !!pack?.freischaltungen?.includes('stil:mia-patch');
  const mitSticker = !!pack?.freischaltungen?.includes('zensur:sticker');
  return popupStilText({ def, frei, mitSticker, pack, faceAn: false, gesichterMit: null, bisDahin: ' Until then I use Mosaic.', wahlBleibt: wahlBleibt(e, pack), ...extra });
};

test('Texte: popupStilText: R6-Satz bei bleibender Wahl, gesperrt bleibt falsch; " Until then I use Mosaic." nur bei Mia- und Sticker-Stilen', () => {
  for (const preset of ['person-blur', 'person-mosaik', 'mosaik-wort']) {
    const r = popup({ preset }, null);
    assert.deepEqual(r, { text: HINWEIS_WAHL_BLEIBT, gesperrt: false }, preset);
  }
  // Custom ohne Mia und Sticker: bleibt, kein Baustein ersetzt
  assert.deepEqual(popup({ preset: 'custom', custom: { gesicht: 'blur', flaeche: 'mosaik', woerter: true } }, null), { text: HINWEIS_WAHL_BLEIBT, gesperrt: false });
  // Custom mit Mia-Gesicht und Face an: ein Baustein wird ersetzt, dann gilt der Satz dazu (nicht R6)
  const mitMia = popup({ preset: 'custom', custom: { gesicht: 'mia', flaeche: 'mosaik', woerter: false } }, null, { faceAn: true });
  assert.equal(mitMia.gesperrt, true);
  assert.notEqual(mitMia.text, HINWEIS_WAHL_BLEIBT);
  // Mia- und Sticker-Stile ohne Pack: bisheriger Satz mit "Until then"
  for (const preset of ['mia-wort', 'mia-sticker', 'sticker']) {
    const r = popup({ preset }, null);
    assert.equal(r.gesperrt, true, preset);
    assert.equal(r.text, `${HINWEIS_MIA_PACK_FEHLT} Until then I use Mosaic.`, preset);
  }
  // mit Pack nie R6
  for (const preset of ['person-blur', 'mosaik-wort', 'custom']) assert.notEqual(popup({ preset }, { id: 'p', freischaltungen: [] }).text, HINWEIS_WAHL_BLEIBT, preset);
  // freie Stile ohne Pack: der Satz des Stils
  assert.equal(popup({ preset: 'blur' }, null).gesperrt, false);
  assert.notEqual(popup({ preset: 'blur' }, null).text, HINWEIS_WAHL_BLEIBT);
});

test('vervollstaendige: ein gespeicherter Stil bleibt beim Laden, wie er steht (kein Rueckschreiben im Speicher)', () => {
  for (const preset of ['person-blur', 'person-mosaik', 'mosaik-wort', 'custom']) assert.equal(vervollstaendige({ preset }).preset, preset);
});
