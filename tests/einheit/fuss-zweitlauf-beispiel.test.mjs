// Einheitstest (Fund F4, Entscheidung 313): die Live-Vorschau rechnet ihre Flaechen aus den abgelegten Treffern der vier Beispielbilder (data/beispiel-treffer.json) mit
// `berechneBildFlaechen`, ohne den Waechter "nur dazu" des Erkenners (src/oberflaeche/vorschau/rechnung.ts). Die abgelegten Listen enthalten nach der naechsten Neumessung
// (scripts/messung/vorschau-treffer.mjs) die Treffer des zweiten Durchgangs am Ende; vorn stehen die des ersten Durchgangs, ihre Anzahl steht je Bild in
// `ersterDurchgangMitGesicht` und `ersterDurchgangOhneGesicht`. Hier gilt: die Flaechen der Vorschau mit allen Treffern decken jede Stelle, die die Flaechen allein aus den
// Treffern des ersten Durchgangs decken (exakt gerechnet, nicht abgetastet), fuer vier Bilder, mit und ohne Gesichtssuche, alle zwoelf Presets und zwei Mischungen von Custom,
// die Schwellen 0,10, 0,15, 0,20 und 0,25, vier Raender und viele Zonenmischungen (alle an, jede einzelne aus, Kopf und Gesicht aus, alle Gesichtszonen aus, nur Fuesse, Fuesse
// plus je eine andere Zone, 150 Mischungen einer festen Zufallsreihe); ganzVerdecken an in der Mischung "alle an". Die Vorschau rechnet mit den Einstellungen der Nutzerin, also mit jeder
// Zonenmischung. Wird das rot, ist das ein Fund an der Vorschau (dort fehlt der Waechter), der Test wird nicht gelockert.
// Fehlen die Felder in der Datendatei, ist der Test rot (Datendatei neu messen mit scripts/messung/vorschau-treffer.mjs). Er ist auch rot, wenn nie mit neuen Treffern gerechnet wird.
// Die Vorschau (rechneVorschau) holt ihre Treffer fest aus src/beispiel.ts, ihr laesst sich kein anderer Treffersatz geben; darum rechnet der Test selbst und prueft in einer eigenen
// Probe, dass seine Rechnung mit allen Treffern dieselben Flaechen gibt wie rechneVorschau. VEIL_BEISPIEL_TREFFER waehlt eine andere Datendatei (nur fuer Proben, dann entfaellt diese Probe).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ZONEN, BEDECKBARE_ZONEN, vervollstaendige } from '../../src/einstellungen.ts';
import { berechneBildFlaechen } from '../../src/erkenner/zonen.ts';
import { PRESETS } from '../../src/presets.ts';
import { rechneVorschau } from '../../src/oberflaeche/vorschau/rechnung.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const datei = process.env.VEIL_BEISPIEL_TREFFER ? path.resolve(process.env.VEIL_BEISPIEL_TREFFER) : path.join(wurzel, 'data/beispiel-treffer.json');
const daten = JSON.parse(readFileSync(datei, 'utf8'));
const RAENDER = [0, 0.15, 0.3, 0.5];
const SCHWELLEN = [0.1, 0.15, 0.2, 0.25];
const MISCHUNGEN = [
  { gesicht: 'mia', flaeche: 'sticker', woerter: false },
  { gesicht: 'mosaik', flaeche: 'schwarz', woerter: true },
];
const EINSTELLUNGEN = [...Object.keys(PRESETS).map((p) => ({ name: p, wahl: { preset: p } })), ...MISCHUNGEN.map((m) => ({ name: `custom ${JSON.stringify(m)}`, wahl: { preset: 'custom', custom: m } }))];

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

// Zonenmischungen: Name und Zonen. `an` ist die Liste der eingeschalteten Zonen, `bedeckt` je bedeckbarer Zone.
function zonenAus(an, bedeckt = () => true) {
  return Object.fromEntries(ZONEN.map((z) => [z, BEDECKBARE_ZONEN.has(z) ? { an: an.includes(z), bedeckt: bedeckt(z) } : { an: an.includes(z) }]));
}
function zonenMischungen() {
  const liste = [{ name: 'alle an', zonen: zonenAus(ZONEN), ganz: true }];
  for (const z of ZONEN) liste.push({ name: `${z} aus`, zonen: zonenAus(ZONEN.filter((x) => x !== z)) });
  liste.push({ name: 'head und face aus', zonen: zonenAus(ZONEN.filter((x) => x !== 'head' && x !== 'face')) });
  liste.push({ name: 'Gesichtszonen aus', zonen: zonenAus(ZONEN.filter((x) => !['head', 'face', 'eyes', 'mouth'].includes(x))) });
  liste.push({ name: 'nur feet', zonen: zonenAus(['feet']) });
  for (const z of ZONEN) if (z !== 'feet') liste.push({ name: `feet und ${z}`, zonen: zonenAus(['feet', z]) });
  liste.push({ name: 'alle an, nicht bedeckt', zonen: zonenAus(ZONEN, () => false) });
  const zufall = zahlenstrom(4711);
  for (let i = 0; i < 150; i++) {
    const an = ZONEN.filter(() => zufall() < 0.6);
    const bed = Object.fromEntries(ZONEN.map((z) => [z, zufall() < 0.6]));
    liste.push({ name: `Zufall ${i} (${an.join(',')})`, zonen: zonenAus(an, (z) => bed[z]) });
  }
  return liste;
}

// ---------- exakte Deckung ----------

function wertGleich(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => wertGleich(a[k], b[k]));
}

// Voll gemalt: die Flaeche fuellt ihre ganze Box (nicht: gedrehter Balken, Mias Gesicht mit runden Ecken).
const vollGemalt = (f) => f.balken === undefined && f.behandlung !== 'mia-gesicht';

// Liegt das Rechteck `box` ganz in der Vereinigung der Rechtecke `rechtecke`? Exakt: Koordinatengitter aus allen Kanten, jede Zelle in `box` muss in einem Rechteck liegen.
function inVereinigung(box, rechtecke) {
  const [x, y, w, h] = box;
  if (rechtecke.some(([a, b, c, d]) => x >= a && y >= b && x + w <= a + c && y + h <= b + d)) return true;
  const kante = (von, bis, lo, hi) => [...new Set([von, bis, ...rechtecke.flatMap((r) => [r[lo], r[lo] + r[hi]]).filter((v) => v > von && v < bis)])].sort((p, q) => p - q);
  const xs = kante(x, x + w, 0, 2);
  const ys = kante(y, y + h, 1, 3);
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const mx = (xs[i] + xs[i + 1]) / 2;
      const my = (ys[j] + ys[j + 1]) / 2;
      if (!rechtecke.some(([a, b, c, d]) => mx > a && mx < a + c && my > b && my < b + d)) return false;
    }
  }
  return true;
}

// Die erste Flaeche aus `basis`, die `mit` nicht deckt (null: alle gedeckt). Gedeckt heisst: eine Flaeche in `mit` ist in allen Feldern gleich, oder die Box liegt ganz in der
// Vereinigung der voll gemalten Flaechen von `mit`. Gedrehte Balken und Mias Gesicht zaehlen als Flaeche nur bei Gleichheit (ihre Box ist nicht voll gemalt).
function ersteUngedeckte(basis, mit) {
  const voll = mit.filter(vollGemalt).map((f) => f.box);
  return basis.find((f) => !mit.some((m) => wertGleich(f, m)) && !inVereinigung(f.box, voll)) ?? null;
}

const felder = daten.bilder.flatMap((b) => [b.ersterDurchgangMitGesicht, b.ersterDurchgangOhneGesicht]);
const FEHLT = 'data/beispiel-treffer.json hat die Felder ersterDurchgangMitGesicht und ersterDurchgangOhneGesicht nicht (alle vier Bilder, beide Saetze): Datendatei neu messen mit scripts/messung/vorschau-treffer.mjs';
function pruefeFelder() {
  assert.ok(felder.every((f) => f !== undefined), FEHLT);
}

test('Beispieltreffer: Feld "ersterDurchgang" je Bild und Satz da, ganzzahlig, hoechstens so lang wie die Liste', () => {
  pruefeFelder();
  for (const b of daten.bilder) {
    for (const [feld, liste] of [['ersterDurchgangMitGesicht', b.trefferMitGesicht], ['ersterDurchgangOhneGesicht', b.trefferOhneGesicht]]) {
      const n = b[feld];
      assert.ok(Number.isInteger(n) && n >= 0 && n <= liste.length, `${b.kennung}: ${feld} ${n} bei ${liste.length} Treffern`);
      // Hinter den Treffern des ersten Durchgangs stehen nur neue Fuss-Treffer.
      assert.ok(liste.slice(n).every((x) => x.zone === 'feet'), `${b.kennung} ${feld}: hinter dem ersten Durchgang stehen nur Fuss-Treffer`);
    }
  }
});

test('Beispieltreffer: die Flaechen der Vorschau mit den Treffern des zweiten Durchgangs decken, was der erste Durchgang allein deckt (exakt)', () => {
  pruefeFelder();
  const mischungen = zonenMischungen();
  const luecken = [];
  let verglichen = 0;
  let gerechnet = 0;
  let mitNeuen = 0;
  let verschieden = 0;
  const t0 = Date.now();
  for (const b of daten.bilder) {
    for (const mitGesicht of [true, false]) {
      const alle = mitGesicht ? b.trefferMitGesicht : b.trefferOhneGesicht;
      const n = mitGesicht ? b.ersterDurchgangMitGesicht : b.ersterDurchgangOhneGesicht;
      const erster = alle.slice(0, n);
      if (alle.length > n) mitNeuen++;
      for (const { name: zname, zonen, ganz } of mischungen) {
        for (const { name, wahl } of EINSTELLUNGEN) {
          for (const rand of RAENDER) {
            for (const schwelle of SCHWELLEN) {
              const e = vervollstaendige({ zonen, rand, schwelle, ...wahl });
              // wie rechneVorschau: Modell-Treffer nach Schwelle, YuNet-Treffer bleiben
              const filter = (liste) => liste.filter((x) => x.quelle === 'yunet' || x.score >= e.schwelle);
              const tErster = filter(erster);
              const tAlle = filter(alle);
              for (const ganzVerdecken of ganz ? [false, true] : [false]) {
                verglichen++;
                // Ohne neue Treffer nach dem Schwellenfilter sind beide Rechnungen dieselbe: nichts zu rechnen.
                if (tErster.length === tAlle.length) continue;
                gerechnet++;
                const basis = berechneBildFlaechen(tErster, tErster, e, ganzVerdecken, b.breite, b.hoehe, true);
                const mit = berechneBildFlaechen(tAlle, tAlle, e, ganzVerdecken, b.breite, b.hoehe, true);
                if (JSON.stringify(basis) !== JSON.stringify(mit)) verschieden++;
                const f = ersteUngedeckte(basis, mit);
                if (f) luecken.push(`${b.kennung} ${mitGesicht ? 'mit' : 'ohne'} Gesicht, ${name}, Zonen "${zname}", Rand ${rand}, Schwelle ${schwelle}, ganz ${ganzVerdecken}: ungedeckt ${JSON.stringify(f)}; Flaechen mit allen Treffern ${JSON.stringify(mit.map((m) => [m.zone, m.box, m.behandlung, m.balken ? 'gedreht' : '']))}`);
              }
            }
          }
        }
      }
    }
  }
  console.log(`fuss-zweitlauf-beispiel: ${verglichen} Vergleiche, davon ${gerechnet} mit neuen Treffern gerechnet, ${mitNeuen} von 8 Treffersaetzen mit neuen Fuss-Treffern, ${verschieden} mit verschiedenen Flaechen, ${luecken.length} Luecken, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // 4 Bilder, 2 Saetze, 14 Einstellungen, 4 Raender, 4 Schwellen, Zonenmischungen (ganzVerdecken zusaetzlich in "alle an")
  // Mindestmass: der Test muss wirklich mit neuen Treffern rechnen. Sonst ist er leer (zum Beispiel wenn die Basis versehentlich aus allen Treffern gebildet wird oder eine Messung
  // keine neuen Fuss-Treffer mehr hat): dann die Bedingung des Tests pruefen oder die Zusicherung bewusst anpassen, nicht stillschweigend lockern.
  assert.ok(mitNeuen > 0, 'kein Treffersatz mit neuen Fuss-Treffern in der Datendatei: Bedingung pruefen oder die Zusicherung bewusst anpassen');
  assert.ok(gerechnet > 0, 'keine einzige Rechnung mit neuen Treffern: der Test ist leer, Bedingung pruefen oder die Zusicherung bewusst anpassen');
  assert.ok(verschieden > 0, 'die Flaechen mit allen Treffern sind nie von denen des ersten Durchgangs verschieden: der Vergleich zeigt nichts');
  assert.equal(verglichen, 4 * 2 * 14 * 4 * 4 * (mischungen.length + 1));
  assert.deepEqual(luecken, [], `${luecken.length} Luecken:\n${luecken.slice(0, 5).join('\n')}`);
});

// ---------- Probe: die Rechnung des Tests gleicht der der Vorschau (merkt eine Aenderung an rechnung.ts) ----------

test('Beispieltreffer: die eigene Rechnung mit allen Treffern gibt dieselben Flaechen wie rechneVorschau', (t) => {
  if (process.env.VEIL_BEISPIEL_TREFFER) {
    t.skip('VEIL_BEISPIEL_TREFFER gesetzt: rechneVorschau liest die Datei im Repo, kein Vergleich');
    return;
  }
  const mischungen = zonenMischungen().filter((_, i) => i % 9 === 0);
  let verglichen = 0;
  for (const b of daten.bilder) {
    for (const { name: zname, zonen } of mischungen) {
      for (const { name, wahl } of EINSTELLUNGEN) {
        for (const schwelle of [0.1, 0.25]) {
          const einst = vervollstaendige({ zonen, rand: 0.15, schwelle, ...wahl });
          const r = rechneVorschau({ einstellungen: einst, pack: null, gesichter: null, bild: b.kennung, breite: b.breite, hoehe: b.hoehe });
          const alle = r.mitGesichtssuche ? b.trefferMitGesicht : b.trefferOhneGesicht;
          const treffer = alle.filter((x) => x.quelle === 'yunet' || x.score >= r.e.schwelle);
          const eigen = berechneBildFlaechen(treffer, treffer, r.e, false, b.breite, b.hoehe, true);
          assert.deepEqual(eigen, r.flaechen, `${b.kennung}, ${name}, Zonen "${zname}", Schwelle ${schwelle}`);
          verglichen++;
        }
      }
    }
  }
  assert.ok(verglichen >= 4 * 14 * 2 * 5, `zu wenige Vergleiche: ${verglichen}`);
});

// ---------- Gegenprobe: die Deckungsrechnung findet einen echten Verlust (laeuft immer) ----------

test('Beispieltreffer: die Deckungsrechnung meldet "nicht gedeckt" bei einem echten Verlust und "gedeckt" sonst (Gegenprobe)', () => {
  // Fall aus fuss-zweitlauf.test.mjs (Schluck-Regel): der Fuss A liegt zu 0,75 im Kopf und bleibt allein; mit dem neuen Fuss N werden beide eine Box, die zu mehr als 0,8 im
  // Kopf liegt und verschluckt wird: A ist ohne Waechter nicht mehr gedeckt.
  const zonen = zonenAus(ZONEN);
  const e = vervollstaendige({ zonen, rand: 0, schwelle: 0.1, preset: 'mosaik' });
  const kopf = { zone: 'head', bedeckt: false, score: 0.9, box: [100, 100, 100, 100], quelle: 'yunet' };
  const a = { zone: 'feet', bedeckt: true, score: 0.5, box: [126, 150, 84, 59] };
  const neuerFuss = { zone: 'feet', bedeckt: true, score: 0.6, box: [168, 101, 41, 106] };
  const basis = berechneBildFlaechen([kopf, a], [kopf, a], e, false, 400, 400, false);
  const mit = berechneBildFlaechen([kopf, a, neuerFuss], [kopf, a, neuerFuss], e, false, 400, 400, false);
  assert.deepEqual(basis.map((f) => f.zone), ['head', 'feet']);
  assert.deepEqual(mit.map((f) => f.zone), ['head']);
  assert.deepEqual(ersteUngedeckte(basis, mit)?.zone, 'feet', 'der verlorene Fuss wird gefunden');
  // Gegenproben: dieselben Flaechen decken sich, `mit` mit dem Fuss dazu deckt, eine Flaeche ueber beiden deckt, leere Basis ist gedeckt
  assert.equal(ersteUngedeckte(basis, basis), null);
  assert.equal(ersteUngedeckte(basis, [...mit, basis[1]]), null);
  assert.equal(ersteUngedeckte(basis, [{ zone: 'head', box: [0, 0, 400, 400] }]), null);
  assert.equal(ersteUngedeckte([], mit), null);
  // Vereinigung statt einzelner Box: zwei Flaechen nebeneinander decken eine Box, die in keiner allein liegt; mit einer Luecke dazwischen nicht
  const quer = [{ zone: 'feet', box: [10, 10, 40, 20] }];
  assert.equal(ersteUngedeckte(quer, [{ zone: 'feet', box: [0, 0, 30, 40] }, { zone: 'feet', box: [30, 0, 30, 40] }]), null);
  assert.notEqual(ersteUngedeckte(quer, [{ zone: 'feet', box: [0, 0, 30, 40] }, { zone: 'feet', box: [31, 0, 30, 40] }]), null);
  assert.notEqual(ersteUngedeckte(quer, [{ zone: 'feet', box: [0, 0, 60, 25] }]), null, 'in y nicht ganz gedeckt');
  // gedrehter Balken und Mias Gesicht decken nur bei Gleichheit
  const balken = { mitte: [30, 20], breite: 40, hoehe: 10, winkel: 0.4 };
  const gedreht = { zone: 'eyes', box: [10, 10, 40, 20], balken, behandlung: 'balken' };
  assert.notEqual(ersteUngedeckte([quer[0]], [gedreht]), null, 'ein gedrehter Balken fuellt seine Box nicht');
  assert.equal(ersteUngedeckte([gedreht], [{ ...gedreht, balken: { ...balken } }]), null, 'gleich: gedeckt');
  const mia = { zone: 'face', box: [10, 10, 40, 20], behandlung: 'mia-gesicht' };
  assert.notEqual(ersteUngedeckte([quer[0]], [mia]), null, 'Mias Gesicht fuellt seine Box nicht');
  assert.equal(ersteUngedeckte([mia], [{ ...mia }]), null);
  assert.equal(ersteUngedeckte([mia], [{ ...mia, behandlung: 'mosaik' }]), null, 'eine voll gemalte Flaeche ueber Mias Box deckt');
});
