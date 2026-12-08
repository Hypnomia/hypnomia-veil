// Einheit: Uebersicht der Einstellungsseite (E9d, Vertrag Abschnitt 2.4). Die reine Rechnung der Zustandsliste, die Zahlen des Ledgers, Mias Satz zum vollen Griff (F2) und die Texte.
// Die Rechnung liest nur: der Test prueft, dass sie nichts am Eingabestand aendert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STANDARD } from '../../src/einstellungen.ts';
import { GRIFF_VOLL_SATZ } from '../../src/oberflaeche/abdeckung.ts';
import { ZEICHEN_NAMEN } from '../../src/oberflaeche/bausteine/zeichen.ts';
import { REITER } from '../../entrypoints/options/reiter-daten.ts';
import {
  UEBERSICHT_TEXTE,
  ZUSTAND_AN,
  ZUSTAND_PAUSE,
  extrasZahl,
  griffSatz,
  ledgerAnzeige,
  ledgerZahlen,
  uebersichtWerte,
} from '../../entrypoints/options/uebersicht-texte.ts';

const kopie = (x) => JSON.parse(JSON.stringify(x));
const mitPack = (...freischaltungen) => ({ id: 'p', version: '1.0.0', titel: 'Pack', freischaltungen, bilder: 1, vorschau: 0, chibis: 0, werbung: 0, sticker: 0, groesse: 1, importiert: 1 });
const zeile = (liste, id) => liste.find((z) => z.id === id);
const JETZT = new Date(2026, 11, 7, 12, 0, 0);

test('U1: ohne Pack fuenf Zeilen in der Reihenfolge der Vorlage, jede mit Zeichen, Bereich und Ziel', () => {
  const z = uebersichtWerte(STANDARD, null);
  assert.deepEqual(z.map((r) => r.id), ['stil', 'zonen', 'streng', 'wo', 'extras']);
  assert.deepEqual(z.map((r) => r.was), ['Look', 'What I cover', 'How strict I am', 'Where I watch', 'Mia’s extras']);
  assert.deepEqual(z.map((r) => `${r.reiter}:${r.ziel}`), ['stil:abschnitt-stil', 'zonen:abschnitt-zonen', 'zonen:abschnitt-stimmung', 'erwachsen:wo', 'extras:kontrolle']);
  for (const r of z) {
    assert.ok(ZEICHEN_NAMEN.includes(r.zeichen), `Zeichen ${r.zeichen}`);
    assert.ok(REITER.some((b) => b.id === r.reiter), `Bereich ${r.reiter}`);
  }
  assert.equal(zeile(z, 'streng').teil, 'in What I cover');
  assert.equal(zeile(z, 'stil').teil, null);
});

test('U2: die Werte des Standards ohne Pack', () => {
  const z = uebersichtWerte(STANDARD, null);
  assert.equal(zeile(z, 'stil').wert, 'Mosaic');
  assert.equal(zeile(z, 'zonen').wert, 'Body');
  assert.equal(zeile(z, 'streng').wert, 'Very suspicious');
  assert.equal(zeile(z, 'wo').wert, 'All sites');
  assert.equal(zeile(z, 'wo').neben, 'Adult sites: On');
  assert.equal(zeile(z, 'extras').wert, 'Calm mode is off');
  assert.equal(zeile(z, 'extras').neben, 'Needs the Mia Pack');
});

test('U3: Zonen-Wahl mit ihrem Namen, bei eigener Mischung die Zahl der Zonen', () => {
  const alle = { ...STANDARD, zonen: Object.fromEntries(Object.entries(STANDARD.zonen).map(([k, v]) => [k, { ...v, an: true }])) };
  assert.equal(zeile(uebersichtWerte(alle, null), 'zonen').wert, 'Everything');
  const nurEine = { ...STANDARD, zonen: Object.fromEntries(Object.entries(STANDARD.zonen).map(([k, v]) => [k, { ...v, an: k === 'face' }])) };
  assert.equal(zeile(uebersichtWerte(nurEine, null), 'zonen').wert, '1 zone');
  const zwei = { ...STANDARD, zonen: Object.fromEntries(Object.entries(STANDARD.zonen).map(([k, v]) => [k, { ...v, an: k === 'face' || k === 'feet' }])) };
  assert.equal(zeile(uebersichtWerte(zwei, null), 'zonen').wert, '2 zones');
});

test('U4: Stimmungswort, gespeicherter Stil (auch Custom) und Ausnahmen', () => {
  assert.equal(zeile(uebersichtWerte({ ...STANDARD, schwelle: 0.22 }, null), 'streng').wert, 'Relaxed');
  assert.equal(zeile(uebersichtWerte({ ...STANDARD, preset: 'blur' }, null), 'stil').wert, 'Blur');
  assert.equal(zeile(uebersichtWerte({ ...STANDARD, preset: 'custom' }, null), 'stil').wert, 'Custom');
  assert.equal(zeile(uebersichtWerte({ ...STANDARD, ausnahmen: ['a.com'] }, null), 'wo').wert, '1 site left alone');
  assert.equal(zeile(uebersichtWerte({ ...STANDARD, ausnahmen: ['a.com', 'b.com', 'c.com'] }, null), 'wo').wert, '3 sites left alone');
});

test('U5: Adult sites ohne Pack On oder Off, mit Stufen-Pack Off, Tease, Hot oder Explicit', () => {
  const mit = (an, stufe) => ({ ...STANDARD, erwachsen: { ...STANDARD.erwachsen, an, stufe } });
  assert.equal(zeile(uebersichtWerte(mit(false, 'hot'), null), 'wo').neben, 'Adult sites: Off');
  assert.equal(zeile(uebersichtWerte(mit(true, 'hot'), null), 'wo').neben, 'Adult sites: On');
  const stufen = mitPack('erwachsen:vorschau');
  assert.equal(zeile(uebersichtWerte(mit(false, 'hot'), stufen), 'wo').neben, 'Adult sites: Off');
  assert.equal(zeile(uebersichtWerte(mit(true, 'tease'), stufen), 'wo').neben, 'Adult sites: Tease');
  assert.equal(zeile(uebersichtWerte(mit(true, 'hot'), stufen), 'wo').neben, 'Adult sites: Hot');
  assert.equal(zeile(uebersichtWerte(mit(true, 'explicit'), stufen), 'wo').neben, 'Adult sites: Explicit');
  // ein Pack ohne die Stufen-Freischaltung zeigt nur On
  assert.equal(zeile(uebersichtWerte(mit(true, 'explicit'), mitPack('ton')), 'wo').neben, 'Adult sites: On');
});

test('U6: mit Pack die Zeile Mia Pack, Calm mode und die Zahl der Extras (nur freigeschaltete zaehlen)', () => {
  const p = mitPack('kontrolle:werbung', 'kontrolle:blitz', 'kontrolle:leerlauf', 'ton');
  const e = { ...STANDARD, ruhig: true, kontrolle: { ...STANDARD.kontrolle, werbung: true, blitz: 'oft', leerlauf: true, tabtitel: true, cursor: 'aus', meldungen: false, besuche: true }, ton: { an: true, lautstaerke: 0.5 } };
  const z = uebersichtWerte(e, p);
  assert.deepEqual(z.map((r) => r.id), ['stil', 'zonen', 'streng', 'wo', 'extras', 'pack']);
  assert.equal(zeile(z, 'extras').wert, 'Calm mode is on');
  // werbung, blitz, leerlauf und ton zaehlen; tabtitel und besuche sind an, aber nicht freigeschaltet
  assert.equal(extrasZahl(e, p), 4);
  assert.equal(zeile(z, 'extras').neben, '4 extras on');
  assert.equal(zeile(z, 'pack').wert, 'Pack in place');
  assert.equal(zeile(z, 'pack').neben, 'Stored on this device only');
  assert.equal(`${zeile(z, 'pack').reiter}:${zeile(z, 'pack').ziel}`, 'pack:stand');
  assert.equal(zeile(uebersichtWerte(STANDARD, mitPack()), 'extras').neben, '0 extras on');
  assert.equal(extrasZahl({ ...e, kontrolle: { ...e.kontrolle, blitz: 'aus', leerlauf: false, werbung: false }, ton: { an: false, lautstaerke: 0 } }, p), 0);
  assert.equal(zeile(uebersichtWerte({ ...e, kontrolle: { ...e.kontrolle, leerlauf: false, werbung: false, blitz: 'aus' }, ton: { an: false, lautstaerke: 0 } }, p), 'extras').neben, '0 extras on');
  const eins = { ...STANDARD, kontrolle: { ...STANDARD.kontrolle, werbung: true, blitz: 'aus', leerlauf: false, tabtitel: false, cursor: 'aus', meldungen: false, besuche: false, zeiten: [] }, ton: { an: false, lautstaerke: 0 } };
  assert.equal(zeile(uebersichtWerte(eins, p), 'extras').neben, '1 extra on');
});

test('U7: die Rechnung schreibt nichts und aendert ihre Eingaben nicht', () => {
  const e = kopie({ ...STANDARD, ausnahmen: ['x.com'], preset: 'custom' });
  const p = mitPack('ton', 'erwachsen:vorschau');
  const vorher = [kopie(e), kopie(p)];
  uebersichtWerte(Object.freeze(e), Object.freeze(p));
  assert.deepEqual([e, p], vorher);
  // gleiche Eingabe, gleiche Antwort
  assert.deepEqual(uebersichtWerte(e, p), uebersichtWerte(kopie(e), kopie(p)));
});

test('U8: Ledger-Zahlen wie ledger.ts: ohne Stand null, gleicher Tag zaehlt, neuer Tag setzt heute auf null', () => {
  assert.deepEqual(ledgerZahlen(undefined, JETZT), { heute: 0, gesamt: 0 });
  const roh = { version: 1, seit: JETZT.getTime(), tag: '2026-12-07', heute: { zensiert: 12 }, gesamt: { zensiert: 340 }, hoechsteStufe: 0 };
  assert.deepEqual(ledgerZahlen(roh, JETZT), { heute: 12, gesamt: 340 });
  assert.deepEqual(ledgerZahlen(roh, new Date(2026, 11, 8, 9, 0, 0)), { heute: 0, gesamt: 340 });
  assert.deepEqual(ledgerZahlen('kaputt', JETZT), { heute: 0, gesamt: 0 });
});

const STAND4 = { version: 1, stufe: 4, minutenSeitAnstieg: 0, naechsterAnstiegNach: 15, abbauAb: JETZT.getTime() - 60_000, letzteMinute: 1, pauseSeit: null };

test('U9: der Satz zum vollen Griff steht nur, wenn alles gelesen ist, die Stufe 4 wirkt und nicht pausiert ist', () => {
  const p = mitPack('zensur:steigerung');
  assert.equal(griffSatz(STANDARD, p, true, STAND4, true, JETZT), GRIFF_VOLL_SATZ);
  // ungelesen heisst: kein Satz
  assert.equal(griffSatz(null, p, true, STAND4, true, JETZT), null);
  assert.equal(griffSatz(STANDARD, p, false, STAND4, true, JETZT), null);
  assert.equal(griffSatz(STANDARD, p, true, STAND4, false, JETZT), null);
  // ohne Freischaltung der Steigerung, bei Pause, bei Stufe 3, ohne Stand
  assert.equal(griffSatz(STANDARD, mitPack('ton'), true, STAND4, true, JETZT), null);
  assert.equal(griffSatz(STANDARD, null, true, STAND4, true, JETZT), null);
  assert.equal(griffSatz({ ...STANDARD, pause: true }, p, true, STAND4, true, JETZT), null);
  assert.equal(griffSatz(STANDARD, p, true, { ...STAND4, stufe: 3 }, true, JETZT), null);
  assert.equal(griffSatz(STANDARD, p, true, undefined, true, JETZT), null);
});

test('U10: die Texte (Zustand, Knopf, Ledger-Zeile, Navigation) und ihre Einzahl', () => {
  assert.equal(ZUSTAND_AN, 'Mia is on');
  assert.equal(ZUSTAND_PAUSE, 'Mia is paused');
  assert.equal(UEBERSICHT_TEXTE.listeLabel, 'What Mia does right now');
  assert.equal(UEBERSICHT_TEXTE.aendern, 'Change');
  assert.equal(UEBERSICHT_TEXTE.aendernLabel('Look'), 'Change Look');
  assert.equal(UEBERSICHT_TEXTE.ledgerHeute(12), '12 pictures covered today');
  assert.equal(UEBERSICHT_TEXTE.ledgerHeute(1), '1 picture covered today');
  assert.equal(UEBERSICHT_TEXTE.ledgerHeute(0), '0 pictures covered today');
  assert.equal(UEBERSICHT_TEXTE.ledgerGesamt(340), '340 in all, in Mia’s Ledger');
  assert.equal(UEBERSICHT_TEXTE.alleAnsehen, 'See all');
  assert.equal(UEBERSICHT_TEXTE.navHeute(12), 'Today 12');
  // keine Gedankenstriche, nur typografische Apostrophe
  const alle = JSON.stringify([ZUSTAND_AN, ZUSTAND_PAUSE, UEBERSICHT_TEXTE.ledgerGesamt(1), UEBERSICHT_TEXTE.alleAnsehenLabel, UEBERSICHT_TEXTE.extrasBrauchenPack]);
  assert.doesNotMatch(alle, /[–—]|'/);
});

test('U11 (H4): ein Pack, das nicht gelesen werden konnte, wird nicht behauptet: keine Nebenzeilen zu Adult sites und Extras, keine Pack-Zeile', () => {
  const an = { ...STANDARD, erwachsen: { ...STANDARD.erwachsen, an: true } };
  const z = uebersichtWerte(an, null, false);
  assert.equal(zeile(z, 'wo').neben, null);
  assert.equal(zeile(z, 'extras').neben, null);
  assert.equal(zeile(z, 'pack'), undefined);
  // was aus den gelesenen Einstellungen sicher ist, bleibt
  assert.equal(zeile(z, 'extras').wert, `Calm mode is ${an.ruhig ? 'on' : 'off'}`);
  assert.equal(zeile(z, 'wo').wert, 'All sites');
  // Gegenprobe: gelesen ohne Pack sagt es wie vorher
  assert.equal(zeile(uebersichtWerte(an, null, true), 'wo').neben, 'Adult sites: On');
  assert.equal(zeile(uebersichtWerte(an, null), 'extras').neben, 'Needs the Mia Pack');
});

test('U12 (H5): ein Ledger, der nicht gelesen werden konnte, zeigt keine Zahl (nicht 0); gelesen ohne Stand sind es Nullen', () => {
  assert.equal(ledgerAnzeige(undefined, false, JETZT), null);
  assert.equal(ledgerAnzeige({ kaputt: 1 }, false, JETZT), null);
  assert.deepEqual(ledgerAnzeige(undefined, true, JETZT), { heute: 0, gesamt: 0 });
});
