// Einheitstest Freilegen (Auftrag F): Auswahl der Knoepfe, Position, Zeitrechnung (reine Teile ohne DOM).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beschneide,
  istAbgelaufen,
  istFreilegbar,
  istTipp,
  knopfPosition,
  restMs,
  sekundenFuerSatz,
  tippStand,
  unterZeiger,
  waehleKnoepfe,
  enthaelt,
  SCHARF_MS,
  ZEICHEN_KANTE,
  ZEIGE_MS,
  TIPP_DAUER_MAX_MS,
  TIPP_WEG_MAX,
} from '../../src/schleier/freilegen-rein.ts';

const basis = { art: 'bild', urteil: 'zensiert', ersetzt: false, freigelegt: false, breite: 200, hoehe: 150 };
const rr = (links, oben, b, h) => ({ links, oben, rechts: links + b, unten: oben + h });

test('freilegbar: nur zensierte Bilder und Hintergruende ab 80 px', () => {
  assert.equal(istFreilegbar(basis), true);
  assert.equal(istFreilegbar({ ...basis, art: 'hintergrund' }), true);
  assert.equal(istFreilegbar({ ...basis, art: 'video' }), false);
  assert.equal(istFreilegbar({ ...basis, art: 'canvas' }), false);
  assert.equal(istFreilegbar({ ...basis, urteil: 'verdeckt' }), false);
  assert.equal(istFreilegbar({ ...basis, urteil: 'frei' }), false);
  assert.equal(istFreilegbar({ ...basis, urteil: null }), false);
  assert.equal(istFreilegbar({ ...basis, ersetzt: true }), false);
  assert.equal(istFreilegbar({ ...basis, freigelegt: true }), false);
  assert.equal(istFreilegbar({ ...basis, breite: 79 }), false);
  assert.equal(istFreilegbar({ ...basis, hoehe: 79 }), false);
  assert.equal(istFreilegbar({ ...basis, breite: 80, hoehe: 80 }), true);
});

test('Auswahl: die groessten zuerst, hoechstens 24, kleine fliegen raus', () => {
  const liste = Array.from({ length: 40 }, (_, i) => ({ ziel: i, rechteck: rr(0, i * 10, 100 + i, 100 + i) }));
  liste.push({ ziel: 'klein', rechteck: rr(0, 0, 79, 500) });
  const w = waehleKnoepfe(liste);
  assert.equal(w.length, 24);
  assert.equal(w[0].ziel, 39);
  assert.equal(w[23].ziel, 16);
  assert.ok(!w.some((x) => x.ziel === 'klein'));
  assert.equal(waehleKnoepfe(liste, 3).length, 3);
  assert.equal(waehleKnoepfe(liste, 0).length, 0);
});

test('Auswahl: gleiche Groesse ordnet nach oben, dann links', () => {
  const w = waehleKnoepfe([
    { ziel: 'b', rechteck: rr(200, 0, 100, 100) },
    { ziel: 'c', rechteck: rr(0, 50, 100, 100) },
    { ziel: 'a', rechteck: rr(0, 0, 100, 100) },
  ]);
  assert.deepEqual(w.map((x) => x.ziel), ['a', 'b', 'c']);
});

test('Beschneiden und Knopfposition', () => {
  assert.equal(beschneide(rr(-500, -500, 100, 100), 800, 600), null);
  const s = beschneide(rr(700, 500, 300, 300), 800, 600);
  assert.deepEqual(s, { links: 700, oben: 500, rechts: 800, unten: 600 });
  const p = knopfPosition(rr(0, 0, 300, 200));
  assert.deepEqual(p, { x: (300 - 68) / 2, y: (200 - 28) / 2 }); // Mitte {x:116,y:86}; vorher oben rechts {x:228,y:4}
  assert.equal(knopfPosition(rr(0, 0, 60, 200)), null);
  assert.equal(knopfPosition(rr(0, 0, 300, 20)), null);
  assert.ok(knopfPosition(rr(0, 0, 80, 80)));
});

test('Zeitrechnung', () => {
  assert.equal(restMs(1000, 400), 600);
  assert.equal(restMs(1000, 2000), 0);
  assert.equal(istAbgelaufen(1000, 999), false);
  assert.equal(istAbgelaufen(1000, 1000), true);
  assert.equal(sekundenFuerSatz(10000), 10);
  assert.equal(sekundenFuerSatz(3000), 3);
  assert.equal(sekundenFuerSatz(100), 1);
});

test('knopfPosition: Mitte des sichtbaren Teils, Wort und Zeichen, Passgrenzen', () => {
  // Wort (Standard 68 x 28, Rand 4): passt ab 76 x 36
  assert.deepEqual(knopfPosition(rr(10, 20, 76, 36)), { x: 10 + 4, y: 20 + 4 });
  assert.equal(knopfPosition(rr(0, 0, 75, 36)), null);
  assert.equal(knopfPosition(rr(0, 0, 76, 35)), null);
  // sichtbarer Teil nicht am Ursprung: Mitte bezieht sich auf links und oben
  assert.deepEqual(knopfPosition(rr(100, 300, 200, 100)), { x: 100 + 66, y: 300 + 36 });
  // Zeichen (48 x 48): passt ab 56 x 56
  assert.equal(ZEICHEN_KANTE, 48);
  assert.deepEqual(knopfPosition(rr(0, 0, 56, 56), ZEICHEN_KANTE, ZEICHEN_KANTE), { x: 4, y: 4 });
  assert.equal(knopfPosition(rr(0, 0, 55, 56), ZEICHEN_KANTE, ZEICHEN_KANTE), null);
  assert.equal(knopfPosition(rr(0, 0, 56, 55), ZEICHEN_KANTE, ZEICHEN_KANTE), null);
  assert.deepEqual(knopfPosition(rr(0, 0, 300, 200), ZEICHEN_KANTE, ZEICHEN_KANTE), { x: 126, y: 76 });
  // ein Wort passt dort, wo das Zeichen nicht passt (sichtbarer Streifen 80 x 40)
  assert.ok(knopfPosition(rr(0, 0, 80, 40)));
  assert.equal(knopfPosition(rr(0, 0, 80, 40), ZEICHEN_KANTE, ZEICHEN_KANTE), null);
});

test('enthaelt: links und oben gehoeren dazu, rechts und unten nicht', () => {
  const r = rr(10, 10, 100, 50);
  assert.equal(enthaelt(r, 10, 10), true);
  assert.equal(enthaelt(r, 109.9, 59.9), true);
  assert.equal(enthaelt(r, 110, 30), false);
  assert.equal(enthaelt(r, 50, 60), false);
  assert.equal(enthaelt(r, 9.9, 30), false);
  assert.equal(enthaelt(r, 50, 9.9), false);
});

test('unterZeiger: nur Treffer, kleinste Flaeche zuerst, stabil bei Gleichstand', () => {
  const liste = [
    { ziel: 'gross', rechteck: rr(0, 0, 400, 400) },
    { ziel: 'klein', rechteck: rr(50, 50, 100, 100) },
    { ziel: 'daneben', rechteck: rr(300, 300, 50, 50) },
    { ziel: 'gleich1', rechteck: rr(60, 60, 100, 100) },
  ];
  assert.deepEqual(unterZeiger(liste, 70, 70).map((x) => x.ziel), ['klein', 'gleich1', 'gross']);
  assert.deepEqual(unterZeiger(liste, 320, 320).map((x) => x.ziel), ['daneben', 'gross']);
  assert.deepEqual(unterZeiger(liste, 500, 500), []);
  assert.deepEqual(unterZeiger([], 1, 1), []);
});

test('istTipp: Weg, Dauer, gleicher Zeiger', () => {
  const ab = { id: 3, x: 100, y: 100, zeitMs: 1000 };
  assert.equal(istTipp(ab, { id: 3, x: 100, y: 100, zeitMs: 1050 }), true);
  assert.equal(istTipp(ab, { id: 3, x: 100 + TIPP_WEG_MAX, y: 100, zeitMs: 1050 }), true); // Grenze gilt
  assert.equal(istTipp(ab, { id: 3, x: 100 + TIPP_WEG_MAX + 1, y: 100, zeitMs: 1050 }), false); // Rollen
  assert.equal(istTipp(ab, { id: 3, x: 109, y: 109, zeitMs: 1050 }), false); // Schraegweg 12,7
  assert.equal(istTipp(ab, { id: 3, x: 100, y: 100, zeitMs: 1000 + TIPP_DAUER_MAX_MS }), true);
  assert.equal(istTipp(ab, { id: 3, x: 100, y: 100, zeitMs: 1000 + TIPP_DAUER_MAX_MS + 1 }), false); // Halten
  assert.equal(istTipp(ab, { id: 4, x: 100, y: 100, zeitMs: 1050 }), false); // zweiter Finger
  assert.equal(istTipp(ab, { id: 3, x: 100, y: 100, zeitMs: 900 }), false); // Uhr rueckwaerts
});

test('tippStand: sichtbar, scharf, weg an den Grenzen', () => {
  assert.equal(SCHARF_MS, 500);
  assert.equal(ZEIGE_MS, 4000);
  assert.equal(tippStand(1000, 1000), 'sichtbar'); // 0
  assert.equal(tippStand(1000, 1000 + SCHARF_MS - 1), 'sichtbar');
  assert.equal(tippStand(1000, 1000 + SCHARF_MS), 'scharf');
  assert.equal(tippStand(1000, 1000 + ZEIGE_MS - 1), 'scharf');
  assert.equal(tippStand(1000, 1000 + ZEIGE_MS), 'weg');
  assert.equal(tippStand(1000, 999), 'weg'); // Uhr rueckwaerts: im Zweifel weg
  assert.equal(tippStand(NaN, 5), 'weg');
});
