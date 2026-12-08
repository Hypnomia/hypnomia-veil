// Einheitstests ohne Browser: reine Logik des zweiten Durchgangs fuer Fuesse (src/erkenner/fuss-zweitlauf.ts, Fund F4, Entscheidung 313).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { vervollstaendige } from '../../src/einstellungen.ts';
import { NMS_IOU, iou } from '../../src/erkenner/modell.ts';
import { berechneBildFlaechen } from '../../src/erkenner/zonen.ts';
import {
  FUSS_AUSSCHNITT_GLEICH,
  FUSS_MAX_AUSSCHNITTE,
  FUSS_MIN_GEWINN,
  FUSS_MIN_SEITE,
  FUSS_RAND_HOCH,
  FUSS_RAND_SEITE,
  FUSS_STANDARD,
  bildFlaechenNurDazu,
  brauchtFussZweitlauf,
  flaechenNurDazu,
  fussAusschnitte,
  laeuftFussZweitlauf,
  neueFussTreffer,
  verschiebeTreffer,
  zeitenMitZweitlauf,
  zweiterDurchgang,
} from '../../src/erkenner/fuss-zweitlauf.ts';

const fuss = (box, score = 0.5, bedeckt = false) => ({ zone: 'feet', bedeckt, score, box });
const treffer = (zone, box, score = 0.5, extra = {}) => ({ zone, bedeckt: false, score, box, ...extra });

// Alle Tests ausser dem einen "Standard" rechnen mit ausdruecklich genannten Raendern und Grenzen, nicht mit den Zahlen aus fuss-zweitlauf.ts: wer eine Konstante dreht,
// bricht dann genau den Test "Standard" und nicht ein Dutzend anderer. minSeite steht hier auf 0, damit kleine Rechenbeispiele nicht an der Mindestseite haengen.
const EIGEN = { randSeite: 1.25, randHoch: 0.5, maxAusschnitte: 3, minGewinn: 1.25, gleich: 0.5, minSeite: 0 };
const aus = (t, b, h, extra = {}) => fussAusschnitte(t, b, h, { ...EIGEN, ...extra });

test('Standard: Konstanten, Standardobjekt und die gemessenen Ausschnitte (Treffer im Bild 640 x 960) an einer Stelle', () => {
  assert.equal(FUSS_RAND_SEITE, 1.0);
  assert.equal(FUSS_RAND_HOCH, 0.2);
  assert.equal(FUSS_MAX_AUSSCHNITTE, 3);
  assert.equal(FUSS_MIN_GEWINN, 1.25);
  assert.equal(FUSS_AUSSCHNITT_GLEICH, 0.5);
  assert.equal(FUSS_MIN_SEITE, 64);
  assert.deepEqual({ ...FUSS_STANDARD }, { randSeite: 1.0, randHoch: 0.2, maxAusschnitte: 3, minGewinn: 1.25, gleich: 0.5, minSeite: 64 });
  // Erster Fall: links an den Rand begrenzt, rechts 19 + 183 + 183 = 385, oben 682 - 0,2 * 256 = 630,8 (nach aussen 630), unten an den Rand (960).
  assert.deepEqual(fussAusschnitte([fuss([19, 682, 183, 256])], 640, 960), [[0, 630, 385, 330]]);
  // Zweiter Fall [329,748,133,210]: x 196 bis 595, y 706 (748 - 42) bis 960.
  assert.deepEqual(fussAusschnitte([fuss([329, 748, 133, 210])], 640, 960), [[196, 706, 399, 254]]);
});

test('fussAusschnitte: Mindestseite (63 faellt, 64 bleibt), ein kleiner Fuss mit Rand bleibt', () => {
  const mit = (b) => aus([fuss(b)], 1000, 1000, { randSeite: 0, randHoch: 0, minGewinn: 1, minSeite: 64 });
  assert.deepEqual(mit([10, 10, 63, 10]), [], 'laengere Seite 63: weg');
  assert.deepEqual(mit([10, 10, 64, 10]), [[10, 10, 64, 10]], 'laengere Seite 64: bleibt');
  assert.deepEqual(mit([10, 10, 10, 63]), [], 'auch die Hoehe zaehlt');
  assert.deepEqual(mit([10, 10, 10, 64]), [[10, 10, 10, 64]]);
  // nach dem Zusammenfuehren: zwei kleine, nahe Fuesse werden ein Ausschnitt ueber der Mindestseite
  const zwei = aus([fuss([100, 100, 50, 40], 0.4), fuss([120, 100, 50, 40], 0.5)], 1000, 1000, { randSeite: 0, randHoch: 0, minGewinn: 1, minSeite: 64 });
  assert.deepEqual(zwei, [[100, 100, 70, 40]]);
  // mit minSeite 0 bleibt auch der kleine Ausschnitt
  assert.equal(aus([fuss([10, 10, 20, 10])], 1000, 1000, { randSeite: 0, randHoch: 0, minGewinn: 1, minSeite: 0 }).length, 1);
});

test('fussAusschnitte: Obergrenze 0 gibt keinen Ausschnitt, in beiden Reihenfolgen', () => {
  const schwach = fuss([100, 100, 40, 40], 0.4);
  const stark = fuss([1500, 1200, 40, 40], 0.6);
  assert.equal(aus([schwach, stark], 3000, 3000).length, 2, 'Voraussetzung: ohne Obergrenze zwei Ausschnitte');
  assert.deepEqual(aus([schwach, stark], 3000, 3000, { maxAusschnitte: 0 }), []);
  assert.deepEqual(aus([stark, schwach], 3000, 3000, { maxAusschnitte: 0 }), []);
});

test('fussAusschnitte: Obergrenze 1 (der Parameter bleibt) behaelt nur den Ausschnitt des staerkeren Fusses', () => {
  const schwach = fuss([100, 100, 40, 40], 0.4);
  const stark = fuss([1500, 1200, 40, 40], 0.6);
  const alle = aus([schwach, stark], 3000, 3000);
  const eins = aus([schwach, stark], 3000, 3000, { maxAusschnitte: 1 });
  assert.deepEqual(eins, [alle[0]]);
  assert.ok(eins[0][0] > 1000, 'der Ausschnitt des staerkeren Fusses (rechts unten)');
  assert.deepEqual(aus([stark, schwach], 3000, 3000, { maxAusschnitte: 1 }), eins);
});

test('fussAusschnitte: Raender nach Konstanten, Begrenzung am Bildrand, ganze Pixel', () => {
  // Mitten im Bild, keine Begrenzung: 100 x 40 Treffer, Rand 125 seitlich, 20 oben und unten.
  assert.deepEqual(aus([fuss([300, 400, 100, 40])], 1000, 1000), [[175, 380, 350, 80]]);
  // Gegenprobe mit eigenen Raendern (vierter Parameter).
  assert.deepEqual(aus([fuss([300, 400, 100, 40])], 1000, 1000, { randSeite: 0.5, randHoch: 1 }), [[250, 360, 200, 120]]);
  // Rechter und unterer Rand: nie ueber das Bild hinaus.
  const r = aus([fuss([900, 950, 100, 50])], 1000, 1000, { minGewinn: 1 });
  assert.deepEqual(r, [[775, 925, 225, 75]]);
  for (const [x, y, w, h] of r) assert.ok(x >= 0 && y >= 0 && x + w <= 1000 && y + h <= 1000);
  // Kommazahlen werden auf ganze Pixel nach aussen gerundet.
  const k = aus([fuss([300.5, 400.5, 10.2, 10.2])], 1000, 1000)[0];
  assert.ok(k.every(Number.isInteger));
});

test('fussAusschnitte: sichtbare und bedeckte Fuss-Treffer zaehlen, andere Zonen nie, ohne Fuss keine Liste', () => {
  const z = [fuss([100, 100, 50, 50], 0.5, true), treffer('face', [400, 400, 60, 60]), treffer('breast', [600, 600, 60, 60])];
  assert.equal(aus(z, 1000, 1000).length, 1);
  assert.deepEqual(aus([treffer('face', [400, 400, 60, 60])], 1000, 1000), []);
  assert.deepEqual(aus([], 1000, 1000), []);
});

test('fussAusschnitte: zwei nahe Fuesse werden ein Ausschnitt, ferne bleiben zwei', () => {
  const nah = [fuss([300, 400, 60, 80], 0.4), fuss([380, 410, 60, 80], 0.6)];
  const eins = aus(nah, 2000, 2000);
  assert.equal(eins.length, 1);
  // umschliessende Box beider Rechtecke
  assert.deepEqual(eins[0], [225, 360, 290, 170]);
  const fern = [fuss([100, 400, 60, 80], 0.4), fuss([1500, 400, 60, 80], 0.6)];
  assert.equal(aus(fern, 2000, 2000).length, 2);
  // Gegenprobe: mit gleich 1 (nie mehr als alles) wird nicht zusammengefuehrt, auch wenn sie sich stark schneiden
  assert.equal(aus(nah, 2000, 2000, { gleich: 1 }).length, 2);
});

test('fussAusschnitte: Zusammenfuehren bis zum Fixpunkt (Kette)', () => {
  // A und B schneiden sich, B und C schneiden sich, A und C nicht: am Ende einer.
  const kette = [fuss([100, 500, 100, 100], 0.3), fuss([260, 500, 100, 100], 0.4), fuss([420, 500, 100, 100], 0.5)];
  const r = aus(kette, 3000, 3000);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], [0, 450, 645, 200]);
});

test('fussAusschnitte: kein Ausschnitt ohne Gewinn (Fuss fuellt das Bild)', () => {
  assert.deepEqual(aus([fuss([0, 0, 400, 590])], 400, 600), []);
  // Gegenprobe: derselbe Fuss im grossen Bild gibt einen Ausschnitt
  assert.equal(aus([fuss([100, 100, 40, 59])], 4000, 6000).length, 1);
  // Grenze: Gewinn genau 1,25 lohnt noch (>=), knapp darunter nicht
  assert.equal(aus([fuss([0, 0, 100, 100])], 600, 100, { randSeite: 0, randHoch: 0, minGewinn: 6 }).length, 1);
  assert.equal(aus([fuss([0, 0, 100, 100])], 600, 100, { randSeite: 0, randHoch: 0, minGewinn: 6.01 }).length, 0);
});

test('fussAusschnitte: Obergrenze und feste Reihenfolge (hoechster Wert zuerst, dann kleineres x, dann y)', () => {
  const vier = [fuss([100, 100, 40, 40], 0.2), fuss([1000, 100, 40, 40], 0.9), fuss([100, 1000, 40, 40], 0.5), fuss([1000, 1000, 40, 40], 0.7)];
  const r = aus(vier, 3000, 3000);
  assert.equal(r.length, 3);
  // 0,9 (x 1000, y 100), 0,7 (x 1000, y 1000), 0,5 (x 100, y 1000); der Schwache (0,2) faellt an der Obergrenze weg
  assert.deepEqual(r.map((b) => [b[0] <= 900 ? 'links' : 'rechts', b[1] <= 900 ? 'oben' : 'unten']), [['rechts', 'oben'], ['rechts', 'unten'], ['links', 'unten']]);
  // Gegenprobe: maxAusschnitte 1 behaelt nur den hoechsten, 0 gibt nichts
  assert.deepEqual(aus(vier, 3000, 3000, { maxAusschnitte: 1 }), [r[0]]);
  assert.deepEqual(aus(vier, 3000, 3000, { maxAusschnitte: 0 }), []);
  // Gleichstand: kleineres x zuerst, dann kleineres y
  const gleich = [fuss([1000, 1000, 40, 40], 0.5), fuss([100, 1000, 40, 40], 0.5), fuss([100, 100, 40, 40], 0.5)];
  assert.deepEqual(aus(gleich, 3000, 3000).map((b) => [b[0] <= 900 ? 'l' : 'r', b[1] <= 900 ? 'o' : 'u']), [['l', 'o'], ['l', 'u'], ['r', 'u']]);
  // Eingabereihenfolge ohne Wirkung
  assert.deepEqual(aus([...vier].reverse(), 3000, 3000), r);
});

test('verschiebeTreffer: Ursprung dazu, am Rand begrenzt, sonst unveraendert', () => {
  const t = [{ zone: 'feet', bedeckt: true, score: 0.59, box: [10, 20, 30, 40], quelle: '320n', winkel: 0.2 }];
  const r = verschiebeTreffer(t, [100, 200, 300, 300], 640, 960);
  assert.deepEqual(r, [{ zone: 'feet', bedeckt: true, score: 0.59, box: [110, 220, 30, 40], quelle: '320n', winkel: 0.2 }]);
  assert.deepEqual(t[0].box, [10, 20, 30, 40], 'Eingabe bleibt unberuehrt');
  // Rand: eine Box, die nach dem Verschieben ueber den Rand reicht, wird gekuerzt
  const rand = verschiebeTreffer([treffer('feet', [250, 100, 100, 50])], [400, 800, 240, 160], 640, 960);
  assert.deepEqual(rand[0].box, [639, 900, 1, 50]);
  assert.deepEqual(verschiebeTreffer([], [1, 2, 3, 4], 10, 10), []);
});

test('neueFussTreffer: Doppelte fallen weg, Nicht-Fuss-Zonen nie, bestehende bleiben unberuehrt', () => {
  const bestehend = [fuss([100, 100, 100, 200], 0.6), treffer('face', [0, 0, 50, 50])];
  const vorher = JSON.stringify(bestehend);
  const kand = [
    fuss([102, 102, 100, 200], 0.5), // fast gleich, schwaecher: weg
    fuss([400, 100, 100, 200], 0.4), // neu
    fuss([402, 102, 100, 200], 0.3), // Doppel des vorigen Kandidaten: weg
    treffer('face', [600, 100, 50, 50], 0.9), // keine Fuss-Zone: nie
    treffer('breast', [700, 100, 50, 50], 0.9),
  ];
  const r = neueFussTreffer(bestehend, kand);
  assert.deepEqual(r.map((t) => t.box), [[400, 100, 100, 200]]);
  assert.equal(JSON.stringify(bestehend), vorher);
  // Ein Gesicht an der Stelle eines Kandidaten verdraengt den Kandidaten nicht (nur Fuss-Treffer zaehlen als bestehend)
  assert.equal(neueFussTreffer([treffer('face', [400, 100, 100, 200], 0.9)], [fuss([400, 100, 100, 200], 0.4)]).length, 1);
  assert.deepEqual(neueFussTreffer([], []), []);
});

test('neueFussTreffer: (a) hoeherer Wert als der ueberlappende bestehende bleibt, (b) gleicher oder kleinerer entfaellt', () => {
  const alt = fuss([100, 100, 100, 200], 0.24);
  const ueber = fuss([105, 100, 100, 200], 0.59);
  assert.equal(NMS_IOU, 0.45);
  assert.deepEqual(neueFussTreffer([alt], [ueber]), [ueber]);
  assert.deepEqual(neueFussTreffer([alt], [fuss([105, 100, 100, 200], 0.24)]), [], 'gleicher Wert entfaellt');
  assert.deepEqual(neueFussTreffer([alt], [fuss([105, 100, 100, 200], 0.2)]), []);
  // Kein Ueberlapp ueber NMS_IOU: bleibt, auch mit kleinerem Wert
  const daneben = fuss([100 + 150, 100, 100, 200], 0.1);
  assert.deepEqual(neueFussTreffer([alt], [daneben]), [daneben]);
  // Unter den Kandidaten gilt NMS nach Wert: der hoehere bleibt, der niedrigere (ueberlappend) faellt
  const k1 = fuss([100, 100, 100, 200], 0.3);
  const k2 = fuss([110, 100, 100, 200], 0.7);
  assert.deepEqual(neueFussTreffer([], [k1, k2]), [k2]);
  // Ergebnis: Wert absteigend, Gleichstand nach Eingabe
  const a = fuss([0, 0, 10, 10], 0.4);
  const b = fuss([100, 0, 10, 10], 0.4);
  const c = fuss([200, 0, 10, 10], 0.8);
  assert.deepEqual(neueFussTreffer([], [a, b, c]), [c, a, b]);
});

test('neueFussTreffer: (c) das Ergebnis haengt nicht von der Reihenfolge von `bestehend` ab', () => {
  const zufall = zahlenstrom(7);
  for (let n = 0; n < 200; n++) {
    const bestehend = Array.from({ length: 1 + Math.floor(zufall() * 4) }, () => fuss(zufallsBox(zufall, 300, 300), Math.round((0.1 + zufall() * 0.6) * 1000) / 1000));
    const kand = Array.from({ length: 1 + Math.floor(zufall() * 4) }, () => fuss(zufallsBox(zufall, 300, 300), Math.round((0.1 + zufall() * 0.6) * 1000) / 1000));
    const eins = neueFussTreffer(bestehend, kand);
    assert.deepEqual(neueFussTreffer([...bestehend].reverse(), kand), eins);
  }
});

// ---------- flaechenNurDazu ----------

const fl = (zone, box, extra = {}) => ({ zone, box, ...extra });

test('flaechenNurDazu: gedeckt gibt `mit` zurueck (gleiche Flaeche, oder Box ganz in einer Flaeche ohne Balken)', () => {
  const basis = [fl('feet', [10, 10, 20, 20], { behandlung: 'mosaik' })];
  const zusatz = [fl('feet', [100, 100, 20, 20], { behandlung: 'mosaik' })];
  // gleiche Flaeche
  const mit1 = [...basis, ...zusatz];
  assert.equal(flaechenNurDazu(basis, mit1, zusatz), mit1);
  // Basis liegt ganz in einer groesseren Flaeche von `mit`
  const mit2 = [fl('feet', [0, 0, 60, 60], { behandlung: 'mosaik' }), ...zusatz];
  assert.equal(flaechenNurDazu(basis, mit2, zusatz), mit2);
  // Gegenprobe: liegt die Basis nur zum Teil in der Flaeche, gilt der Rueckweg
  const mit3 = [fl('feet', [15, 15, 60, 60], { behandlung: 'mosaik' }), ...zusatz];
  assert.deepEqual(flaechenNurDazu(basis, mit3, zusatz), [...basis, ...zusatz]);
});

test('flaechenNurDazu: eine Flaeche mit Balken deckt ihre Box nicht, es sei denn, die Basisflaeche ist genau sie', () => {
  const balken = { mitte: [50, 50], breite: 40, hoehe: 10, winkel: 0.5 };
  const gross = fl('eyes', [20, 20, 60, 60], { balken, behandlung: 'balken' });
  const basis = [fl('feet', [30, 30, 10, 10], { behandlung: 'mosaik' })];
  const zusatz = [fl('feet', [200, 200, 10, 10], { behandlung: 'mosaik' })];
  assert.deepEqual(flaechenNurDazu(basis, [gross, ...zusatz], zusatz), [...basis, ...zusatz]);
  // dieselbe gedrehte Flaeche in basis und mit (alle Felder gleich): gedeckt
  assert.equal(flaechenNurDazu([gross], [{ ...gross, balken: { ...balken } }, ...zusatz], zusatz).length, 2);
  // Gegenprobe: ein Feld verschieden (Behandlung), und die Box liegt in einer Balken-Flaeche: nicht gedeckt
  const anders = { ...gross, behandlung: 'schwarz' };
  assert.deepEqual(flaechenNurDazu([gross], [anders, ...zusatz], zusatz), [gross, ...zusatz]);
});

test('flaechenNurDazu: leere Basis ist gedeckt, mit leerem `mit` gilt der Rueckweg', () => {
  const mit = [fl('feet', [0, 0, 5, 5])];
  assert.equal(flaechenNurDazu([], mit, [fl('feet', [9, 9, 1, 1])]), mit);
  const basis = [fl('feet', [0, 0, 5, 5])];
  const zusatz = [fl('feet', [9, 9, 1, 1])];
  assert.deepEqual(flaechenNurDazu(basis, [], zusatz), [...basis, ...zusatz]);
});

test('flaechenNurDazu: Mias Gesicht (runde Ecken) deckt eine Basisflaeche nur bei Gleichheit', () => {
  const basis = [fl('feet', [30, 30, 10, 10], { behandlung: 'mosaik' })];
  const zusatz = [fl('feet', [200, 200, 10, 10], { behandlung: 'mosaik' })];
  const mia = fl('face', [20, 20, 60, 60], { behandlung: 'mia-gesicht' });
  // Box der Basis liegt ganz in der Mia-Box: nicht gedeckt, Rueckweg
  assert.deepEqual(flaechenNurDazu(basis, [mia, ...zusatz], zusatz), [...basis, ...zusatz]);
  // Gegenprobe: dieselbe Box mit einer vollen Behandlung deckt
  const voll = [{ ...mia, behandlung: 'mosaik' }, ...zusatz];
  assert.equal(flaechenNurDazu(basis, voll, zusatz), voll);
  // Gleichheit genuegt: dieselbe Mia-Flaeche in basis und mit
  const mitMia = [{ ...mia }, ...zusatz];
  assert.equal(flaechenNurDazu([mia], mitMia, zusatz), mitMia);
  // eine Basisflaeche mit Mia-Behandlung, die nur in einer groesseren Mia-Flaeche liegt: nicht gedeckt
  const gross = fl('face', [10, 10, 100, 100], { behandlung: 'mia-gesicht' });
  assert.deepEqual(flaechenNurDazu([mia], [gross, ...zusatz], zusatz), [mia, ...zusatz]);
});

test('flaechenNurDazu: jede Basisflaeche zaehlt, nicht nur die letzte (Mutation W3) - Reihenfolge nach vorn und hinten', () => {
  const zusatz = [fl('feet', [300, 300, 10, 10])];
  const a = fl('feet', [10, 10, 20, 20]);
  const b = fl('feet', [100, 100, 20, 20]);
  // nur `a` (die erste) ist nicht gedeckt
  assert.deepEqual(flaechenNurDazu([a, b], [b, ...zusatz], zusatz), [a, b, ...zusatz]);
  // nur `b` (die letzte) ist nicht gedeckt
  assert.deepEqual(flaechenNurDazu([a, b], [a, ...zusatz], zusatz), [a, b, ...zusatz]);
  // eine in der Mitte von dreien
  const c = fl('feet', [150, 10, 20, 20]);
  assert.deepEqual(flaechenNurDazu([a, b, c], [a, c, ...zusatz], zusatz), [a, b, c, ...zusatz]);
  // alle gedeckt: `mit`
  const mit = [a, b, c, ...zusatz];
  assert.equal(flaechenNurDazu([a, b, c], mit, zusatz), mit);
});

test('flaechenNurDazu: "liegt in" prueft x UND y, auch Breite und Hoehe (Mutation W5)', () => {
  const zusatz = [fl('feet', [300, 300, 10, 10])];
  const basis = [fl('feet', [30, 30, 10, 30])];
  const erwartet = [...basis, ...zusatz];
  // x innen, y ragt oben und unten heraus
  assert.deepEqual(flaechenNurDazu(basis, [fl('feet', [20, 40, 40, 10]), ...zusatz], zusatz), erwartet);
  // y innen, x ragt links heraus, dann rechts heraus
  assert.deepEqual(flaechenNurDazu(basis, [fl('feet', [35, 20, 30, 50]), ...zusatz], zusatz), erwartet);
  assert.deepEqual(flaechenNurDazu(basis, [fl('feet', [10, 20, 29, 50]), ...zusatz], zusatz), erwartet);
  // y oben innen, unten heraus; y unten innen, oben heraus
  assert.deepEqual(flaechenNurDazu(basis, [fl('feet', [20, 20, 40, 30]), ...zusatz], zusatz), erwartet);
  assert.deepEqual(flaechenNurDazu(basis, [fl('feet', [20, 40, 40, 30]), ...zusatz], zusatz), erwartet);
  // Gegenprobe: ganz innen, Kante an Kante
  const ganz = [fl('feet', [30, 30, 10, 30]), ...zusatz];
  assert.equal(flaechenNurDazu(basis, ganz, zusatz), ganz);
  const innen = [fl('feet', [20, 20, 40, 50]), ...zusatz];
  assert.equal(flaechenNurDazu(basis, innen, zusatz), innen);
});

test('flaechenNurDazu: Gleichheit prueft die Felder und ihre Zahl, ein Praefix genuegt nicht (Mutation W14)', () => {
  const zusatz = [fl('feet', [300, 300, 10, 10])];
  const balken = { mitte: [35, 35], breite: 10, hoehe: 10, winkel: 0.3 };
  const basis = [fl('feet', [30, 30, 10, 10], { behandlung: 'mosaik' })];
  const erwartet = [...basis, ...zusatz];
  // `mit` hat dieselbe Flaeche, aber ein Feld mehr (gedreht): sie fuellt ihre Box nicht, gleich ist sie nicht, also nicht gedeckt
  assert.deepEqual(flaechenNurDazu(basis, [{ ...basis[0], balken }, ...zusatz], zusatz), erwartet);
  // dasselbe bei Listen: die Box in `mit` hat ein Element mehr, die ersten vier sind gleich
  assert.deepEqual(flaechenNurDazu(basis, [{ ...basis[0], box: [30, 30, 10, 10, 7], balken }, ...zusatz], zusatz), erwartet);
  // Gegenprobe: voellig gleich (auch mit demselben Feld) ist gedeckt
  const gleichMit = [{ ...basis[0], balken }, ...zusatz];
  assert.equal(flaechenNurDazu([{ ...basis[0], balken }], gleichMit, zusatz), gleichMit);
});

test('fussAusschnitte: Zusammenfuehren erst bei Schnitt UEBER dem Anteil gleich (genau an der Grenze bleiben es zwei, Mutation A7)', () => {
  const eigen = { randSeite: 0, randHoch: 0, minGewinn: 1, minSeite: 0, gleich: 0.5 };
  // zwei 100 x 100 Rechtecke, die sich um 50 Breite schneiden: Schnitt 5000 = 0,5 * 10000 genau
  const grenze = aus([fuss([100, 100, 100, 100], 0.4), fuss([150, 100, 100, 100], 0.5)], 1000, 1000, eigen);
  assert.equal(grenze.length, 2, 'genau auf der Grenze: nicht zusammengefuehrt');
  // knapp darueber (Schnitt 5100): ein Ausschnitt
  const darueber = aus([fuss([100, 100, 100, 100], 0.4), fuss([149, 100, 100, 100], 0.5)], 1000, 1000, eigen);
  assert.deepEqual(darueber, [[100, 100, 149, 100]]);
});

test('neueFussTreffer: Doppelung erst bei IoU UEBER NMS_IOU (genau gleich: der Kandidat bleibt, Mutation N7)', () => {
  const a = fuss([0, 0, 29, 10], 0.5);
  const b = fuss([11, 0, 29, 10], 0.3);
  assert.equal(iou(a.box, b.box), NMS_IOU, 'Voraussetzung: IoU genau gleich der Grenze (180 von 400)');
  // gegen einen bestehenden Fuss mit hoeherem Wert
  assert.deepEqual(neueFussTreffer([a], [b]), [b]);
  // unter den Kandidaten untereinander
  assert.deepEqual(neueFussTreffer([], [a, b]), [a, b]);
  // Gegenprobe: ein wenig mehr Ueberlappung (IoU ueber der Grenze) laesst ihn entfallen
  assert.deepEqual(neueFussTreffer([a], [fuss([10, 0, 29, 10], 0.3)]), []);
});

// ---------- Eigenschaftstest: nie weniger verdeckt ----------

// Fester Zufallsgenerator (mulberry32), kein Math.random.
function zahlenstrom(start) {
  let a = start >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function zufallsBox(z, b, h) {
  const w = 10 + Math.floor(z() * 80);
  const hh = 10 + Math.floor(z() * 110);
  return [Math.floor(z() * (b - w)), Math.floor(z() * (h - hh)), w, hh];
}

const B = 200;
const H = 300;
const ZONEN_ZUFALL = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'feet', 'feet', 'armpits', 'face', 'face', 'head', 'eyes', 'mouth'];

function zufallsTreffer(z) {
  const zone = ZONEN_ZUFALL[Math.floor(z() * ZONEN_ZUFALL.length)];
  const t = { zone, bedeckt: z() < 0.4, score: Math.round((0.1 + z() * 0.8) * 1000) / 1000, box: zufallsBox(z, B, H) };
  if (['head', 'eyes', 'mouth'].includes(zone)) t.quelle = 'yunet';
  if (zone === 'face' && z() < 0.5) t.quelle = 'yunet';
  if (t.quelle === 'yunet' && (zone === 'face' || zone === 'eyes') && z() < 0.4) t.winkel = 0.1 + z() * 0.5;
  if ((zone === 'breast' || zone === 'face') && z() < 0.15) t.weiblich = true;
  return t;
}

// Ein Fuss, der ein Gesicht oder einen Kopf ueberlappt (oder nahe an einem Fuss liegt), damit Schluck- und Verschmelzregeln greifen.
function fussNahe(z, liste) {
  const ziel = liste[Math.floor(z() * liste.length)];
  const [x, y, w, h] = ziel ? ziel.box : zufallsBox(z, B, H);
  const bw = Math.max(8, Math.round(w * (0.3 + z())));
  const bh = Math.max(8, Math.round(h * (0.3 + z())));
  const bx = Math.max(0, Math.min(B - bw, Math.round(x + (z() - 0.5) * w * 1.2)));
  const by = Math.max(0, Math.min(H - bh, Math.round(y + (z() - 0.5) * h * 1.2)));
  return { zone: 'feet', bedeckt: z() < 0.5, score: Math.round((0.1 + z() * 0.8) * 1000) / 1000, box: [bx, by, bw, bh] };
}

const EINSTELLUNGEN = [
  ['Standard (Mosaik)', { preset: 'mosaik' }],
  ['Ganze Person', { preset: 'person-mosaik' }],
  ['Mias Gesicht', { preset: 'mia-wort' }],
  ['Eye bar (Schalter)', { preset: 'mosaik', augenbalken: true }],
  ['Zensurbalken', { preset: 'zensurbalken' }],
];

function zufallsZonen(z, bedeckt) {
  const zonen = {};
  for (const n of ['eyes', 'mouth', 'face', 'head']) zonen[n] = { an: z() < 0.8 };
  for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'armpits']) zonen[n] = { an: z() < 0.8, bedeckt: z() < 0.5 };
  zonen.feet = { an: true, bedeckt };
  return zonen;
}

function maske(flaechen) {
  const m = new Uint8Array(B * H);
  for (const f of flaechen) {
    const [x, y, w, h] = f.box;
    for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) m.fill(1, j * B + Math.max(0, x), j * B + Math.min(B, x + w));
  }
  return m;
}

function pruefeEigenschaft({ faelle, start, mitZusatz = true }) {
  const z = zahlenstrom(start);
  let gerechnet = 0;
  let rueckweg = 0;
  const rueckfaelle = [];
  for (let n = 0; n < faelle; n++) {
    const erster = Array.from({ length: 1 + Math.floor(z() * 6) }, () => zufallsTreffer(z));
    // Fuesse, die Gesichter, Koepfe und andere Fuesse ueberlappen
    for (let i = 0; i < 2; i++) if (z() < 0.7) erster.push(fussNahe(z, erster));
    const kandidaten = Array.from({ length: 1 + Math.floor(z() * 3) }, () => fussNahe(z, erster));
    const neue = neueFussTreffer(erster, kandidaten);
    const alle = [...erster, ...neue];
    const bedeckt = z() < 0.5;
    const zonen = zufallsZonen(z, bedeckt);
    const rand = [0, 0.15, 0.3][Math.floor(z() * 3)];
    for (const [name, roh] of EINSTELLUNGEN) {
      const e = vervollstaendige({ ...roh, zonen, rand });
      const einst = { zonen: e.zonen, rand: e.rand, preset: e.preset, augenbalken: e.augenbalken };
      for (const verschmelzen of [true, false]) {
        for (const ganz of [true, false]) {
          const basis = berechneBildFlaechen(erster, erster, einst, ganz, B, H, verschmelzen);
          const mit = berechneBildFlaechen(alle, erster, einst, ganz, B, H, verschmelzen);
          // Ende zu Ende ueber die Funktion, die der Erkenner benutzt
          const ergebnis = bildFlaechenNurDazu(erster, neue, erster, einst, ganz, B, H, verschmelzen);
          gerechnet++;
          const mb = maske(basis);
          const me = maske(ergebnis);
          let verloren = 0;
          for (let p = 0; p < mb.length; p++) if (mb[p] === 1 && me[p] === 0) verloren++;
          assert.equal(verloren, 0, `${name}, verschmelzen ${verschmelzen}, ganz ${ganz}, Fall ${n}: ${verloren} Pixel weniger verdeckt`);
          if (JSON.stringify(ergebnis) !== JSON.stringify(mit)) {
            rueckweg++;
            if (rueckfaelle.length < 3) rueckfaelle.push({ name, verschmelzen, ganz, erster, neue, zonen, rand });
          }
        }
      }
    }
  }
  return { gerechnet, rueckweg, rueckfaelle };
}

test('Eigenschaft: nach dem Waechter ist kein Pixel weniger verdeckt als mit dem ersten Durchgang allein (zufaellige Saetze)', () => {
  const r = pruefeEigenschaft({ faelle: 300, start: 20261207 });
  console.log(`fuss-zweitlauf: Eigenschaftstest ${r.gerechnet} Rechnungen, Waechter nahm den Rueckweg [...basis, ...zusatz] in ${r.rueckweg} Faellen`);
  assert.ok(r.gerechnet >= 3000);
});

// Von Hand gebauter Fall, in dem `mit` eine Basisflaeche nicht deckt: die Schluck-Regel (SCHLUCK_ANTEIL in zonen.ts) laesst eine Fuss-Box weg, die zu mehr als
// 0,8 in einem Kopf liegt, und prueft nach dem Zusammenfuehren erneut. Der Fuss A liegt zu 0,75 im Kopf und bleibt allein. Der neue Fuss N liegt zu 0,73 im Kopf
// und schneidet A stark: beide werden eine Box, die zu 0,81 im Kopf liegt und fortan als verschluckt gilt. Ergebnis ohne Waechter: A und N fehlen ganz.
test('Waechter: Schluck-Regel verschluckt durch Vereinigung eine bestehende Fuss-Box, der Waechter faengt es auf', () => {
  const zonen = {};
  for (const n of ['eyes', 'mouth', 'face', 'head']) zonen[n] = { an: true };
  for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits']) zonen[n] = { an: true, bedeckt: true };
  const einst = { zonen, rand: 0, preset: 'mosaik' };
  const kopf = { zone: 'head', bedeckt: false, score: 0.9, box: [100, 100, 100, 100], quelle: 'yunet' };
  const a = fuss([126, 150, 84, 59], 0.5);
  const n = fuss([168, 101, 41, 106], 0.6);
  const rechne = (t) => berechneBildFlaechen(t, t, einst, false, 400, 400, false);
  const basis = rechne([kopf, a]);
  const mit = rechne([kopf, a, n]);
  const zusatz = berechneBildFlaechen([n], [], einst, false, 400, 400, false);
  assert.deepEqual(basis.map((f) => f.zone), ['head', 'feet']);
  // ohne Waechter: der Fuss A ist weg, Pixel rechts vom Kopf sind weniger verdeckt als vorher
  assert.deepEqual(mit.map((f) => f.zone), ['head']);
  const mb = maske(basis);
  const mm = maske(mit);
  let verloren = 0;
  for (let p = 0; p < mb.length; p++) if (mb[p] === 1 && mm[p] === 0) verloren++;
  assert.ok(verloren > 0, `ohne Waechter fehlen ${verloren} Pixel`);
  // mit Waechter: Rueckweg, kein Pixel weniger
  const erg = bildFlaechenNurDazu([kopf, a], [n], [kopf, a], einst, false, 400, 400, false);
  assert.notEqual(JSON.stringify(erg), JSON.stringify(mit));
  assert.deepEqual(erg, [...basis, ...zusatz]);
  const me = maske(erg);
  for (let p = 0; p < mb.length; p++) if (mb[p] === 1) assert.equal(me[p], 1);
});

// ---------- Zweite Reihe: dichte, kleine, randnahe Fuesse, hoher Rand, oft ohne Kopfzone: trifft den Rueckweg nachweislich ----------

// Der Generator ist so gebaut, dass der Waechter oft gebraucht wird (belegt durch die Zaehlung unten): kleine Fuesse nahe an Kopf, Gesicht und anderen Boxen, Boxen an der
// Bildkante, Rand 0,3 und 0,5 haeufig, Kopf- und Gesichtszonen oft aus (dann gibt es keine Schluck-Regel, nur die Reihenfolge beim Zusammenfuehren).
function serieKl(x, y, w, h) {
  w = Math.max(4, Math.min(B, w));
  h = Math.max(4, Math.min(H, h));
  return [Math.max(0, Math.min(B - w, Math.round(x))), Math.max(0, Math.min(H - h, Math.round(y))), w, h];
}
const serieRi = (z, a, b) => a + Math.floor(z() * (b - a + 1));
const serieWert = (z) => Math.round((0.1 + z() * 0.8) * 1000) / 1000;

function serieFall(z) {
  const erster = [];
  const kopfBox = serieKl(serieRi(z, 20, 120), serieRi(z, 20, 150), serieRi(z, 40, 100), serieRi(z, 40, 110));
  if (z() < 0.6) erster.push({ zone: 'head', bedeckt: false, score: serieWert(z), box: kopfBox, quelle: 'yunet' });
  if (z() < 0.5) {
    const t = { zone: 'face', bedeckt: false, score: serieWert(z), box: serieKl(kopfBox[0] + serieRi(z, 0, 20), kopfBox[1] + serieRi(z, 0, 20), serieRi(z, 20, 60), serieRi(z, 20, 60)) };
    if (z() < 0.5) t.quelle = 'yunet';
    erster.push(t);
  }
  if (z() < 0.5) {
    erster.push({ zone: ['breast', 'belly', 'genitals', 'armpits', 'buttocks'][serieRi(z, 0, 4)], bedeckt: z() < 0.4, score: serieWert(z), box: serieKl(serieRi(z, 0, 150), serieRi(z, 0, 250), serieRi(z, 15, 80), serieRi(z, 15, 80)) });
  }
  const um = () => {
    const r = z();
    return r < 0.5 ? kopfBox : erster.length && z() < 0.5 ? erster[serieRi(z, 0, erster.length - 1)].box : [serieRi(z, 0, B), serieRi(z, 0, H), 30, 30];
  };
  const fussNaheBox = () => {
    const t = um();
    const w = serieRi(z, 8, 60);
    const h = serieRi(z, 8, 60);
    const kante = z() < 0.25;
    return serieKl(kante ? (z() < 0.5 ? 0 : B) : t[0] + (z() - 0.3) * t[2] * 1.3, kante && z() < 0.5 ? (z() < 0.5 ? 0 : H) : t[1] + (z() - 0.3) * t[3] * 1.3, w, h);
  };
  const nAlt = serieRi(z, 2, 6);
  for (let i = 0; i < nAlt; i++) erster.push({ zone: 'feet', bedeckt: z() < 0.5, score: serieWert(z), box: fussNaheBox() });
  const kand = [];
  const nK = serieRi(z, 2, 5);
  for (let i = 0; i < nK; i++) kand.push({ zone: 'feet', bedeckt: z() < 0.5, score: serieWert(z), box: fussNaheBox() });
  const neue = neueFussTreffer(erster, kand);
  const zonen = {};
  for (const n of ['eyes', 'mouth', 'face', 'head']) zonen[n] = { an: z() < 0.6 };
  for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'armpits']) zonen[n] = { an: z() < 0.7, bedeckt: z() < 0.5 };
  zonen.feet = { an: true, bedeckt: z() < 0.7 };
  const rand = [0, 0.15, 0.3, 0.5, 0.5, 0.3][serieRi(z, 0, 5)];
  const preset = ['mosaik', 'mosaik', 'mosaik', 'mosaik', 'mosaik', 'blur', 'zensurbalken', 'mia-wort'][serieRi(z, 0, 7)];
  return { erster, neue, zonen, rand, preset, ganz: z() < 0.2, verschmelzen: z() < 0.5 };
}

function serieRechne(f) {
  const e = vervollstaendige({ preset: f.preset, zonen: f.zonen, rand: f.rand });
  const einst = { zonen: e.zonen, rand: e.rand, preset: e.preset, augenbalken: e.augenbalken };
  const basis = berechneBildFlaechen(f.erster, f.erster, einst, f.ganz, B, H, f.verschmelzen);
  const mit = berechneBildFlaechen([...f.erster, ...f.neue], f.erster, einst, f.ganz, B, H, f.verschmelzen);
  const ergebnis = bildFlaechenNurDazu(f.erster, f.neue, f.erster, einst, f.ganz, B, H, f.verschmelzen);
  return { basis, mit, ergebnis };
}

function pixelVerloren(a, b) {
  const ma = maske(a);
  const mb = maske(b);
  let n = 0;
  for (let i = 0; i < ma.length; i++) if (ma[i] === 1 && mb[i] === 0) n++;
  return n;
}

test('Zweite Reihe (dicht, klein, randnah, Rand bis 0,5): der Waechter nimmt den Rueckweg oft, ohne ihn fehlen Pixel, mit ihm nie', () => {
  const z = zahlenstrom(31337);
  const N = 20000;
  let rueckweg = 0;
  let ohneWaechterVerloren = 0;
  for (let i = 0; i < N; i++) {
    const f = serieFall(z);
    const { basis, mit, ergebnis } = serieRechne(f);
    // Mit Waechter: nie ein Pixel weniger als im ersten Durchgang.
    assert.equal(pixelVerloren(basis, ergebnis), 0, `Fall ${i}: mit Waechter fehlen Pixel`);
    if (JSON.stringify(ergebnis) !== JSON.stringify(mit)) {
      rueckweg++;
      if (pixelVerloren(basis, mit) > 0) ohneWaechterVerloren++;
    }
  }
  console.log(`fuss-zweitlauf: zweite Reihe ${N} Faelle, Rueckweg ${rueckweg} mal, davon ${ohneWaechterVerloren} mal mit echtem Pixelverlust ohne Waechter`);
  // Feste Startzahl, die Reihe ist deterministisch: die Zahlen sind Untergrenzen mit Luft, damit die Reihe den Waechter nachweislich trifft.
  assert.ok(rueckweg >= 20, `Rueckweg nur ${rueckweg} mal`);
  assert.ok(ohneWaechterVerloren >= 15, `echter Verlust ohne Waechter nur ${ohneWaechterVerloren} mal`);
});

// ---------- zweiterDurchgang und zeitenMitZweitlauf ----------

const stumm = (t) => t.mock.method(console, 'warn', () => {});
const lauf = (treffer = [], vorMs = 0, infMs = 0, warteMs = 0) => ({ treffer, vorMs, infMs, warteMs });

test('zweiterDurchgang: Obergrenze 0 ruft den Modelllauf nie, es kommt nichts dazu, Zeiten null', async () => {
  const ausloeser = [fuss([100, 100, 40, 40], 0.4), fuss([1500, 1200, 40, 40], 0.6)];
  assert.equal(aus(ausloeser, 3000, 3000).length, 2, 'Voraussetzung: im Bild-Weg zwei Ausschnitte');
  let aufrufe = 0;
  const laufe = async () => {
    aufrufe++;
    return lauf([fuss([5, 5, 20, 20], 0.5)], 1, 1, 1);
  };
  const r = await zweiterDurchgang(ausloeser, 3000, 3000, 0.1, laufe, { ...EIGEN, maxAusschnitte: 0 });
  assert.equal(aufrufe, 0);
  assert.deepEqual(r, { neu: [], vorMs: 0, infMs: 0, warteMs: 0 });
  // keine neuen Treffer: die Treffer des ersten Durchgangs bleiben genau sie selbst
  assert.deepEqual([...ausloeser, ...r.neu], ausloeser);
});

test('zweiterDurchgang: ohne Fuss oder ohne lohnenden Ausschnitt wird `laufe` nie gerufen', async () => {
  let aufrufe = 0;
  const laufe = async () => {
    aufrufe++;
    return lauf();
  };
  const r1 = await zweiterDurchgang([treffer('face', [100, 100, 60, 60])], 1000, 1000, 0.1, laufe, EIGEN);
  assert.deepEqual(r1, { neu: [], vorMs: 0, infMs: 0, warteMs: 0 });
  // Fuss fuellt das Bild: kein Gewinn
  const r2 = await zweiterDurchgang([fuss([0, 0, 400, 590])], 400, 600, 0.1, laufe, EIGEN);
  assert.deepEqual(r2.neu, []);
  assert.equal(aufrufe, 0);
});

test('zweiterDurchgang: Aufrufe in der Reihenfolge der Ausschnitte, Treffer in Bildkoordinaten, Zeiten summiert', async () => {
  const ausloeser = [fuss([100, 100, 40, 40], 0.4), fuss([1500, 1200, 40, 40], 0.6)];
  const boxen = aus(ausloeser, 3000, 3000);
  assert.equal(boxen.length, 2);
  const gerufen = [];
  const laufe = async (box) => {
    gerufen.push(box);
    const i = gerufen.length;
    return lauf([fuss([5, 6, 20, 30], 0.3 + i / 100)], i, 10 * i, 100 * i);
  };
  const r = await zweiterDurchgang(ausloeser, 3000, 3000, 0.1, laufe, EIGEN);
  assert.deepEqual(gerufen, boxen);
  assert.deepEqual([r.vorMs, r.infMs, r.warteMs], [3, 30, 300]);
  assert.deepEqual(
    r.neu.map((t) => t.box),
    [
      [boxen[1][0] + 5, boxen[1][1] + 6, 20, 30],
      [boxen[0][0] + 5, boxen[0][1] + 6, 20, 30],
    ],
  );
  assert.deepEqual(r.neu.map((t) => t.score), [0.32, 0.31]);
});

test('zweiterDurchgang: Schwelle der Nutzerin ist nur der letzte Filter (genau auf der Schwelle bleibt, knapp darunter faellt)', async () => {
  const ausloeser = [fuss([1000, 1000, 40, 40], 0.5)];
  const [ausschnitt] = aus(ausloeser, 3000, 3000);
  const kandidaten = [0.5, 0.3, 0.299, 0.25, 0.1].map((s, i) => fuss([i * 80, 10, 40, 40], s));
  const laufe = async () => lauf(kandidaten);
  const bei = async (s) => (await zweiterDurchgang(ausloeser, 3000, 3000, s, laufe, EIGEN)).neu;
  const alle = await bei(0.1);
  assert.equal(alle.length, 5);
  assert.deepEqual(alle.map((t) => t.box[0]), kandidaten.map((t) => t.box[0] + ausschnitt[0]));
  for (const s of [0.1, 0.2, 0.25, 0.3, 0.35, 0.5]) {
    const hier = await bei(s);
    assert.deepEqual(hier, alle.filter((t) => t.score >= s), `Schwelle ${s}`);
  }
  assert.ok((await bei(0.3)).some((t) => t.score === 0.3), 'genau auf der Schwelle bleibt');
  assert.ok(!(await bei(0.3)).some((t) => t.score === 0.299), 'knapp darunter faellt');
  assert.deepEqual(await bei(0.51), []);
});

test('zweiterDurchgang: ein Kandidat, der einen bestehenden schwachen Fuss deckt und staerker ist, bleibt auch bei hoher Schwelle', async () => {
  // Der bestehende Treffer 0,15 liegt unter der Schwelle 0,3 (waere gefiltert), der Kandidat 0,4 ueberdeckt ihn: er bleibt, weil er staerker ist.
  const ausloeser = [fuss([1000, 1000, 100, 100], 0.15)];
  const [ausschnitt] = aus(ausloeser, 3000, 3000);
  const laufe = async () => lauf([fuss([1000 - ausschnitt[0] + 2, 1000 - ausschnitt[1], 100, 100], 0.4)]);
  const r = await zweiterDurchgang(ausloeser, 3000, 3000, 0.3, laufe, EIGEN);
  assert.equal(r.neu.length, 1);
});

test('zweiterDurchgang: Fehler im ersten Lauf: keine Ausnahme, leere Liste, Zeiten null', async (t) => {
  stumm(t);
  const r = await zweiterDurchgang([fuss([1000, 1000, 40, 40], 0.5)], 3000, 3000, 0.1, async () => {
    throw new Error('Modell kaputt');
  }, EIGEN);
  assert.deepEqual(r, { neu: [], vorMs: 0, infMs: 0, warteMs: 0 });
});

test('zweiterDurchgang: Fehler im zweiten Lauf: keine Ausnahme, leere Liste, die bis dahin gemessenen Zeiten bleiben', async (t) => {
  stumm(t);
  const ausloeser = [fuss([100, 100, 40, 40], 0.4), fuss([1500, 1200, 40, 40], 0.6)];
  let n = 0;
  const laufe = async () => {
    n++;
    if (n === 2) throw new Error('zweiter Lauf kaputt');
    return lauf([fuss([5, 5, 20, 20], 0.5)], 2, 20, 200);
  };
  const r = await zweiterDurchgang(ausloeser, 3000, 3000, 0.1, laufe, EIGEN);
  assert.equal(n, 2);
  assert.deepEqual(r, { neu: [], vorMs: 2, infMs: 20, warteMs: 200 });
});

test('zeitenMitZweitlauf: Summen, `nach` um den zweiten Durchgang gekuerzt, nie unter null', () => {
  const basis = { vor: 10, warte: 20, inf: 30, nach: 500 };
  assert.deepEqual(zeitenMitZweitlauf(basis, { vorMs: 1, infMs: 2, warteMs: 3 }), { vor: 11, warte: 23, inf: 32, nach: 494 });
  assert.deepEqual(zeitenMitZweitlauf(basis, { vorMs: 0, infMs: 0, warteMs: 0 }), basis);
  assert.deepEqual(zeitenMitZweitlauf({ vor: 0, warte: 0, inf: 0, nach: 5 }, { vorMs: 4, infMs: 4, warteMs: 4 }), { vor: 4, warte: 4, inf: 4, nach: 0 });
});

// ---------- Phase 2: Ende zu Ende und Verdrahtung ----------

const alleZonen = (feetAn) => {
  const z = {};
  for (const n of ['eyes', 'mouth', 'face', 'head']) z[n] = { an: true };
  for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'armpits']) z[n] = { an: true, bedeckt: true };
  z.feet = { an: feetAn, bedeckt: true };
  return z;
};

test('bildFlaechenNurDazu: ohne neue Treffer genau die Flaechen des ersten Durchgangs, mit neuen Treffern dazu', () => {
  const einst = { zonen: alleZonen(true), rand: 0.15, preset: 'mosaik' };
  const erster = [fuss([19, 100, 80, 120]), treffer('breast', [100, 40, 60, 40])];
  const neu = [fuss([200, 100, 80, 120], 0.6)];
  const nur = berechneBildFlaechen(erster, erster, einst, false, 400, 400, true);
  assert.deepEqual(bildFlaechenNurDazu(erster, [], erster, einst, false, 400, 400, true), nur);
  const mit = bildFlaechenNurDazu(erster, neu, erster, einst, false, 400, 400, true);
  assert.ok(mit.length > nur.length);
  assert.ok(mit.some((f) => f.zone === 'feet' && f.box[0] >= 150), 'die neue Fuss-Flaeche ist da');
  // Gegenprobe: feet aus, kein Personen-Preset: keine Fuss-Flaeche, auch mit neuen Treffern
  const aus = { zonen: alleZonen(false), rand: 0.15, preset: 'mosaik' };
  assert.equal(bildFlaechenNurDazu(erster, neu, erster, aus, false, 400, 400, true).filter((f) => f.zone === 'feet').length, 0);
});

test('bildFlaechenNurDazu: Stufe 4 (ganzVerdecken) bleibt eine Flaeche ueber alles', () => {
  const einst = { zonen: alleZonen(true), rand: 0.15, preset: 'mosaik' };
  const erster = [treffer('breast', [100, 40, 60, 40], 0.5, { weiblich: true })];
  const r = bildFlaechenNurDazu(erster, [fuss([200, 100, 80, 120], 0.6)], erster, einst, true, 400, 400, true);
  assert.deepEqual(r.map((f) => f.box), [[0, 0, 400, 400]]);
});

test('brauchtFussZweitlauf: Zone feet an ODER Preset mit ganzer Person (vier Kombinationen)', () => {
  const z = (an) => alleZonen(an);
  assert.equal(brauchtFussZweitlauf({ zonen: z(true), preset: 'mosaik' }), true, 'feet an, kein Personen-Preset');
  assert.equal(brauchtFussZweitlauf({ zonen: z(false), preset: 'mosaik' }), false, 'feet aus, kein Personen-Preset');
  assert.equal(brauchtFussZweitlauf({ zonen: z(true), preset: 'person-mosaik' }), true, 'feet an, Personen-Preset');
  assert.equal(brauchtFussZweitlauf({ zonen: z(false), preset: 'person-mosaik' }), true, 'feet aus, Personen-Preset');
  assert.equal(brauchtFussZweitlauf({ zonen: z(false), preset: 'person-blur' }), true);
});

test('laeuftFussZweitlauf: nur im Bild-Weg (verschmelzen, ohne vorrang), nie bei animiertem SVG, und nur wenn brauchtFussZweitlauf gilt', () => {
  const bild = { verschmelzen: true, vorrang: false, bewegtesSvg: false };
  const feetAn = { zonen: alleZonen(true), preset: 'mosaik' };
  const feetAus = { zonen: alleZonen(false), preset: 'mosaik' };
  assert.equal(laeuftFussZweitlauf(feetAn, bild), true, 'Bild-Weg, feet an');
  assert.equal(laeuftFussZweitlauf({ zonen: alleZonen(false), preset: 'person-mosaik' }, bild), true, 'Bild-Weg, feet aus, Personen-Preset');
  assert.equal(laeuftFussZweitlauf(feetAus, bild), false, 'Bild-Weg im Standard: feet aus, kein Personen-Preset');
  assert.equal(laeuftFussZweitlauf(feetAn, { ...bild, verschmelzen: false }), false, 'ohne verschmelzen (Video-Anfang, Canvas)');
  assert.equal(laeuftFussZweitlauf(feetAn, { ...bild, verschmelzen: false, vorrang: true }), false, 'Zonen-Video');
  assert.equal(laeuftFussZweitlauf(feetAn, { ...bild, vorrang: true }), false, 'verschmelzen und vorrang');
  assert.equal(laeuftFussZweitlauf(feetAn, { ...bild, bewegtesSvg: true }), false, 'animiertes SVG');
  assert.equal(laeuftFussZweitlauf({ zonen: alleZonen(false), preset: 'person-mosaik' }, { ...bild, bewegtesSvg: true }), false, 'animiertes SVG, Personen-Preset');
});

// Waechter wie in pack-notiz.test.mjs: Suche im Quelltext. Der Erkenner rechnet Flaechen nur ueber die Funktion "nur dazu".
test('Suchtest: erkenner.ts nennt die Flaechenrechnung des ersten Durchgangs nicht mehr, nur bildFlaechenNurDazu', () => {
  const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const erkenner = readFileSync(path.join(wurzel, 'src/erkenner/erkenner.ts'), 'utf8');
  const zonen = readFileSync(path.join(wurzel, 'src/erkenner/zonen.ts'), 'utf8');
  const suche = /\bberechneBildFlaechen\b/;
  assert.equal(suche.test(zonen), true, 'Gegenprobe: der Suchausdruck findet den Namen in zonen.ts');
  assert.equal(suche.test('x = berechneBildFlaechen(a);'), true, 'Gegenprobe: er findet auch einen Aufruf');
  assert.equal(suche.test(erkenner), false, 'erkenner.ts nennt berechneBildFlaechen weder als Import noch als Aufruf');
  assert.equal(/\bbildFlaechenNurDazu\(/.test(erkenner), true, 'erkenner.ts ruft bildFlaechenNurDazu');
});
