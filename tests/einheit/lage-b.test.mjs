// Einheitstest fuer src/einstieg/lage.ts: die reine Rechnung lageFuer (Grenzen genau) und der Folger folgeLage
// mit einer kleinen Attrappe von document und window (ohne Browser).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folgeLage, lageFuer } from '../../src/einstieg/lage.ts';

test('Seite: dicht genau unter 1100 Breite', () => {
  assert.equal(lageFuer('seite', 1099, 900, true).dicht, true);
  assert.equal(lageFuer('seite', 1100, 900, true).dicht, false);
  assert.equal(lageFuer('seite', 1101, 900, true).dicht, false);
  assert.equal(lageFuer('seite', 400, 900, true).dicht, true);
});

test('Seite: dicht genau unter 800 Hoehe', () => {
  assert.equal(lageFuer('seite', 1400, 799, true).dicht, true);
  assert.equal(lageFuer('seite', 1400, 800, true).dicht, false);
  assert.equal(lageFuer('seite', 1400, 801, true).dicht, false);
  assert.equal(lageFuer('seite', 1400, 100, true).dicht, true);
});

test('Seite: Handy genau unter 700 Breite, unabhaengig vom Zeiger und der Hoehe', () => {
  assert.equal(lageFuer('seite', 699, 900, true).handy, true);
  assert.equal(lageFuer('seite', 700, 900, true).handy, false);
  assert.equal(lageFuer('seite', 701, 900, true).handy, false);
  assert.equal(lageFuer('seite', 699, 900, false).handy, true);
  // Gegenprobe: ein grober Zeiger macht eine breite Seite nicht zum Handy
  assert.equal(lageFuer('seite', 1400, 900, false).handy, false);
  // Gegenprobe: eine niedrige Seite ist nicht Handy
  assert.equal(lageFuer('seite', 1400, 300, true).handy, false);
});

test('Popup: nie dicht', () => {
  for (const [b, h] of [[320, 200], [360, 600], [1099, 799], [1400, 900], [10, 10]]) {
    for (const fein of [true, false]) assert.equal(lageFuer('popup', b, h, fein).dicht, false);
  }
});

test('Popup: Handy genau dann, wenn kein feiner Zeiger mit Hover da ist', () => {
  assert.equal(lageFuer('popup', 360, 600, false).handy, true);
  assert.equal(lageFuer('popup', 360, 600, true).handy, false);
  // die Breite zaehlt im Popup nicht
  assert.equal(lageFuer('popup', 300, 600, true).handy, false);
  assert.equal(lageFuer('popup', 1400, 900, false).handy, true);
});

test('Seite und Popup unterscheiden sich bei gleichen Eingaben', () => {
  assert.notDeepEqual(lageFuer('seite', 1000, 700, true), lageFuer('popup', 1000, 700, true));
});

// ---------- folgeLage mit Attrappe ----------
function baue(breite, hoehe, fein) {
  const attribute = new Map();
  const horcherFenster = [];
  const horcherAbfrage = [];
  const abfrage = {
    matches: fein,
    addEventListener: (art, f) => { if (art === 'change') horcherAbfrage.push(f); },
  };
  const geraet = { breite, hoehe, abfrage };
  globalThis.document = {
    documentElement: {
      setAttribute: (n, w) => attribute.set(n, w),
      removeAttribute: (n) => attribute.delete(n),
    },
  };
  globalThis.window = {
    get innerWidth() { return geraet.breite; },
    get innerHeight() { return geraet.hoehe; },
    matchMedia: (q) => {
      assert.match(q, /pointer: fine/);
      assert.match(q, /hover: hover/);
      return abfrage;
    },
    addEventListener: (art, f) => { if (art === 'resize') horcherFenster.push(f); },
  };
  return { attribute, horcherFenster, horcherAbfrage, geraet };
}

test('folgeLage Seite: setzt sofort, folgt resize und entfernt statt auf leer zu setzen', () => {
  const a = baue(1000, 700, true);
  folgeLage('seite');
  assert.equal(a.attribute.get('data-luft'), 'dicht');
  assert.equal(a.attribute.has('data-handy'), false);
  a.geraet.breite = 600;
  a.horcherFenster.forEach((f) => f());
  assert.equal(a.attribute.get('data-handy'), '1');
  a.geraet.breite = 1400;
  a.geraet.hoehe = 900;
  a.horcherFenster.forEach((f) => f());
  assert.equal(a.attribute.has('data-luft'), false, 'Attribut wird entfernt');
  assert.equal(a.attribute.has('data-handy'), false, 'Attribut wird entfernt');
});

test('folgeLage Popup: folgt dem Wechsel des Zeigers', () => {
  const a = baue(360, 600, true);
  folgeLage('popup');
  assert.equal(a.attribute.has('data-handy'), false);
  assert.equal(a.attribute.has('data-luft'), false);
  a.geraet.abfrage.matches = false;
  a.horcherAbfrage.forEach((f) => f());
  assert.equal(a.attribute.get('data-handy'), '1');
  assert.equal(a.attribute.has('data-luft'), false);
});

test('folgeLage zweimal gerufen haengt keine zweiten Horcher an', () => {
  const a = baue(500, 500, true);
  folgeLage('seite');
  const n1 = a.horcherFenster.length;
  const m1 = a.horcherAbfrage.length;
  assert.equal(n1, 1);
  assert.equal(m1, 1);
  folgeLage('seite');
  assert.equal(a.horcherFenster.length, n1);
  assert.equal(a.horcherAbfrage.length, m1);
});
