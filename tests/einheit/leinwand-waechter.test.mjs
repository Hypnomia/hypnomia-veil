// Einheitstests ohne Browser: Leinwand-Waechter (src/schleier/leinwand-waechter.ts, Regel R6-B1 und B2) mit Attrappen fuer Uhr, Zeitgeber,
// rAF, Groessenbeobachter, Stichprobe, Pruefung und Budget.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FREIGABE_FREI,
  LEINWAND_BEOBACHTUNG_MS,
  LEINWAND_FLUECHTIG_ENDE_MS,
  LEINWAND_PROBE_KANTE,
  LEINWAND_PROBE_MS,
  LEINWAND_SAUBER_N,
  LEINWAND_TAKT_SPIEL_MS,
  LeinwandWaechter,
  beobAbstand,
  entscheideBeobachtung,
  entscheideFreigabe,
  fehlerAbstand,
  lesePruefBild,
  leerAbstand,
  neuerBeobStand,
  probeGleich,
  probeLeer,
} from '../../src/schleier/leinwand-waechter.ts';
import { Budget } from '../../src/schleier/video.ts';
// Ganzes Modul: eine neue Konstante fehlt am alten Stand, dann bricht die Pruefzeile (nicht der Import).
import * as LW from '../../src/schleier/leinwand-waechter.ts';

// ---------- Stichproben ----------

const N = LEINWAND_PROBE_KANTE * LEINWAND_PROBE_KANTE * 4;
function fuelle(r, g, b, a) {
  const d = new Uint8ClampedArray(N);
  for (let i = 0; i < N; i += 4) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = a;
  }
  return d;
}
// Ein Bild mit Inhalt; `n` unterscheidet verschiedene Bilder.
function bild(n) {
  const d = new Uint8ClampedArray(N);
  for (let i = 0; i < N; i += 4) {
    d[i] = (i * 7 + n * 31) % 256;
    d[i + 1] = (i * 3 + n * 17) % 256;
    d[i + 2] = (i + n * 5) % 256;
    d[i + 3] = 255;
  }
  return d;
}
const LEER = fuelle(0, 0, 0, 0);

test('probeLeer: durchsichtig, einfarbig, ein abweichender Bildpunkt, halbdurchsichtig einfarbig, ohne Bildpunkte', () => {
  assert.equal(probeLeer(LEER), true, 'ganz durchsichtig');
  assert.equal(probeLeer(fuelle(255, 255, 255, 255)), true, 'einfarbig weiss');
  assert.equal(probeLeer(fuelle(10, 200, 30, 255)), true, 'einfarbig gruen');
  const eins = fuelle(255, 255, 255, 255);
  eins[4 * 100] = 0;
  assert.equal(probeLeer(eins), false, 'ein abweichender Bildpunkt');
  assert.equal(probeLeer(fuelle(10, 20, 30, 128)), true, 'halbdurchsichtig einfarbig');
  const nurAlpha = fuelle(255, 255, 255, 255);
  nurAlpha[4 * 7 + 3] = 0;
  assert.equal(probeLeer(nurAlpha), false, 'ein durchsichtiger Bildpunkt im weissen Bild');
  assert.equal(probeLeer(new Uint8ClampedArray(0)), true, 'Bitmap 0 (keine Bildpunkte)');
  assert.equal(probeLeer(bild(1)), false, 'Bild mit Inhalt');
});

test('probeGleich', () => {
  assert.equal(probeGleich(bild(1), bild(1)), true);
  assert.equal(probeGleich(bild(1), bild(2)), false);
  assert.equal(probeGleich(bild(1), new Uint8ClampedArray(0)), false);
});

// ---------- Zustandsuebergaenge (reine Funktion) ----------

test('entscheideBeobachtung: gleiche Stichprobe tut nichts', () => {
  const s = neuerBeobStand(bild(1));
  const d = entscheideBeobachtung(s, bild(1), 1000);
  assert.equal(d.aktion, 'nichts');
  assert.equal(d.gleich, true);
});

test('entscheideBeobachtung: Ruhe unter und ueber 2 s (vorlaeufig nur bei vorheriger Ruhe)', () => {
  // ohne beobachtete Aenderung gilt die Leinwand als ruhig
  const erst = entscheideBeobachtung(neuerBeobStand(bild(1)), bild(2), 500);
  assert.equal(erst.aktion, 'pruefe');
  assert.equal(erst.vorlaeufig, true, 'erste Aenderung einer stehenden Leinwand: vorlaeufig verdeckt');
  // zweite Aenderung 1500 ms spaeter: nicht ruhig
  const kurz = entscheideBeobachtung(erst.stand, bild(3), 2000);
  assert.equal(kurz.aktion, 'pruefe');
  assert.equal(kurz.vorlaeufig, false, '1500 ms nach der letzten Aenderung: nicht vorlaeufig');
  // knapp unter 2 s
  const knapp = entscheideBeobachtung(erst.stand, bild(3), 500 + 1999);
  assert.equal(knapp.vorlaeufig, false, '1999 ms');
  // genau 2 s
  const genau = entscheideBeobachtung(erst.stand, bild(3), 500 + 2000);
  assert.equal(genau.vorlaeufig, true, '2000 ms');
  const lang = entscheideBeobachtung(erst.stand, bild(3), 500 + 5000);
  assert.equal(lang.vorlaeufig, true, '5000 ms');
});

test('entscheideBeobachtung: drei Aenderungen in Folge machen laufend, drei gleiche beenden es', () => {
  let s = neuerBeobStand(bild(0));
  let d = entscheideBeobachtung(s, bild(1), 100);
  assert.equal(d.stand.laufend, false);
  assert.equal(d.aktion, 'pruefe');
  d = entscheideBeobachtung(d.stand, bild(2), 600);
  assert.equal(d.stand.laufend, false);
  d = entscheideBeobachtung(d.stand, bild(3), 1100);
  assert.equal(d.stand.laufend, true, 'dritte Aenderung hintereinander');
  assert.equal(d.aktion, 'nichts', 'im Zustand laufend steuert der Takt');
  // eine gleiche dazwischen unterbricht die Folge (vor dem dritten Mal)
  let s2 = neuerBeobStand(bild(0));
  s2 = entscheideBeobachtung(s2, bild(1), 100).stand;
  s2 = entscheideBeobachtung(s2, bild(1), 600).stand;
  s2 = entscheideBeobachtung(s2, bild(2), 1100).stand;
  s2 = entscheideBeobachtung(s2, bild(3), 1600).stand;
  assert.equal(s2.laufend, false, 'Folge unterbrochen: zwei Aenderungen nach der gleichen');
  // drei gleiche beenden laufend
  let e = d.stand;
  e = entscheideBeobachtung(e, bild(3), 1600).stand;
  assert.equal(e.laufend, true);
  e = entscheideBeobachtung(e, bild(3), 2100).stand;
  assert.equal(e.laufend, true);
  e = entscheideBeobachtung(e, bild(3), 2600);
  assert.equal(e.stand.laufend, false, 'drei gleiche Durchgaenge');
  // zwei gleiche, dann eine Aenderung: bleibt laufend
  let f = d.stand;
  f = entscheideBeobachtung(f, bild(3), 1600).stand;
  f = entscheideBeobachtung(f, bild(3), 2100).stand;
  f = entscheideBeobachtung(f, bild(4), 2600).stand;
  assert.equal(f.laufend, true);
});

test('entscheideBeobachtung: leere Stichprobe an beobachteter Leinwand (Urteil bleibt, gemerkte wird die leere, danach fluechtig)', () => {
  const s = neuerBeobStand(bild(1));
  const d = entscheideBeobachtung(s, LEER, 1000);
  assert.equal(d.aktion, 'nichts');
  assert.equal(d.stand.fluechtig, true);
  assert.equal(probeGleich(d.stand.probe, bild(1)), true, 'die gemerkte Stichprobe bleibt die letzte nicht leere');
  // fluechtig: eine weitere leere Stichprobe aendert nichts
  const d2 = entscheideBeobachtung(d.stand, LEER, 1016);
  assert.equal(d2.stand, d.stand, 'derselbe Stand');
  // die erste nicht leere Stichprobe, die von der gemerkten abweicht, loest die Pruefung aus
  const d3 = entscheideBeobachtung(d.stand, bild(2), 1032);
  assert.equal(d3.aktion, 'pruefe');
  // liest sie wieder genau den geprueften Inhalt: nichts (kein Verdecken, keine Pruefung)
  const d4 = entscheideBeobachtung(d.stand, bild(1), 1032);
  assert.equal(d4.aktion, 'nichts');
  assert.equal(d4.vorlaeufig, false);
  assert.equal(d4.gleich, true);
});

test('entscheideBeobachtung: ein leeres Lesen zaehlt nie als Aenderung und nie als gleiche Stichprobe (laufend bleibt, wie es ist)', () => {
  let s = neuerBeobStand(bild(0));
  for (const n of [1, 2, 3]) s = entscheideBeobachtung(s, bild(n), n * 500).stand;
  assert.equal(s.laufend, true);
  // zwei gleiche, dazwischen viele leere: die leeren zaehlen nicht als dritte gleiche
  s = entscheideBeobachtung(s, bild(3), 2000).stand;
  s = entscheideBeobachtung(s, bild(3), 2500).stand;
  const vor = { gleiche: s.gleiche, aenderungen: s.aenderungen };
  for (let i = 0; i < 10; i++) {
    const d = entscheideBeobachtung(s, LEER, 3000 + i);
    assert.equal(d.aktion, 'nichts');
    assert.equal(d.gleich, false, 'leer ist nie gleich');
    s = d.stand;
  }
  assert.equal(s.laufend, true, 'leere Lesungen beenden laufend nicht');
  assert.equal(s.gleiche, vor.gleiche);
  assert.equal(s.aenderungen, vor.aenderungen);
  // und sie zaehlen nicht als Aenderung: zwei Aenderungen, leere dazwischen, keine dritte
  let t = neuerBeobStand(bild(0));
  t = entscheideBeobachtung(t, bild(1), 100).stand;
  t = entscheideBeobachtung(t, LEER, 200).stand;
  t = entscheideBeobachtung(t, bild(2), 300).stand;
  t = entscheideBeobachtung(t, LEER, 400).stand;
  assert.equal(t.laufend, false);
  assert.equal(t.aenderungen, 2);
});

// ---------- Waechter mit Attrappen ----------

function aufbau(opt = {}) {
  const w = { t: 1000, intervalle: [], rafs: [], beob: null, ankerBeobachtet: 0, abos: [], sichtHoerer: [] };
  const anker = { isConnected: true, name: 'anker' };
  const beob = {
    fn: null,
    pending: false,
    getrennt: false,
    observe() {
      this.pending = true;
      w.ankerBeobachtet++;
    },
    unobserve() {},
    disconnect() {
      this.getrennt = true;
    },
  };
  const u = {
    jetzt: () => w.t,
    beobachter: (fn) => {
      beob.fn = fn;
      beob.getrennt = false;
      w.beob = beob;
      return beob;
    },
    intervall: (fn, ms) => {
      const i = { fn, ms, aktiv: true };
      w.intervalle.push(i);
      return () => {
        i.aktiv = false;
      };
    },
    bild: (fn) => {
      w.rafs.push(fn);
      return w.rafs.length;
    },
    bildAb: () => {},
    verborgen: () => w.verborgen === true,
    anker: () => anker,
    wecker: () => ({
      melde: (a, wurzeln = []) => {
        const e = { a, wurzeln, aktiv: true };
        w.abos.push(e);
        return () => {
          e.aktiv = false;
        };
      },
    }),
    wurzeln: (e) => e.wurzeln ?? [],
    beiSichtbar: (fn) => {
      const h = { fn, aktiv: true };
      w.sichtHoerer.push(h);
      return () => {
        h.aktiv = false;
      };
    },
  };
  const el = (name) => ({ name, isConnected: true });
  const stich = new Map();
  const log = { urteile: [], verdeckt: [], unlesbar: [], pruefungen: [], zaehler: 0 };
  const sichtbar = new Set();
  const budget = opt.budget ?? new Budget(4);
  const haken = {
    stichprobe: (e) => (stich.has(e) ? stich.get(e) : bild(0)),
    haengt: (e) => e.isConnected,
    sichtbar: (e) => !sichtbar.has('nie:' + e.name),
    verdecke: (e) => log.verdeckt.push(e.name),
    urteil: (e, urteil) => log.urteile.push([e.name, urteil]),
    unlesbar: (e) => log.unlesbar.push(e.name),
    pruefe: (e, marke) => log.pruefungen.push({ e, marke }),
    budget: { wartezeit: (j) => budget.wartezeit(j), nimm: (j) => budget.nimm(j) },
    lebt: () => true,
    beiZaehler: () => {
      log.zaehler++;
    },
  };
  const waechter = new LeinwandWaechter(u, haken, { taktMs: 1000, freiNach: 3 });
  // Ein Bild: rAF-Rueckrufe laufen, danach der Rueckruf des Groessenbeobachters (wenn der Anker neu beobachtet wurde).
  const frame = () => {
    const q = w.rafs.splice(0);
    for (const f of q) f();
    if (beob.pending && beob.fn && !beob.getrennt) {
      beob.pending = false;
      beob.fn();
    }
  };
  // Zeit vergeht, der Zeitgeber tickt einmal, ein Bild folgt.
  const schritt = (ms) => {
    w.t += ms;
    for (const i of w.intervalle) if (i.aktiv) i.fn();
    frame();
  };
  // Ein Bild ohne Zeitgeber (16 ms).
  const bildSchritt = () => {
    w.t += 16;
    frame();
  };
  return { w, u, el, stich, log, sichtbar, budget, haken, waechter, frame, schritt, bildSchritt, beob, anker };
}

test('Takt nur mit angemeldeten Leinwaenden; vergiss der letzten und stoppe raeumen alles', () => {
  const a = aufbau();
  assert.equal(a.w.intervalle.length, 0, 'ohne Leinwand kein Zeitgeber');
  assert.equal(a.w.beob, null, 'ohne Leinwand kein Beobachter');
  const c = a.el('c1');
  a.waechter.melde(c);
  assert.equal(a.w.intervalle.length, 1);
  assert.equal(a.w.intervalle[0].ms, LEINWAND_PROBE_MS);
  assert.equal(a.w.intervalle[0].aktiv, true);
  assert.equal(a.waechter.beobachtet, 1);
  a.waechter.vergiss(c);
  assert.equal(a.waechter.beobachtet, 0);
  assert.equal(a.w.intervalle[0].aktiv, false, 'Zeitgeber geloescht');
  assert.equal(a.beob.getrennt, true, 'Beobachter getrennt');
  // neue Anmeldung startet neu
  a.waechter.melde(a.el('c2'));
  assert.equal(a.w.intervalle.length, 2);
  assert.equal(a.w.intervalle[1].aktiv, true);
  // stoppe raeumt alles, auch mehrere
  a.waechter.melde(a.el('c3'));
  a.waechter.stoppe();
  assert.equal(a.waechter.beobachtet, 0);
  assert.equal(a.w.intervalle[1].aktiv, false);
  a.stich.set(a.el('x'), bild(1));
  const proben = a.waechter.proben;
  for (let i = 0; i < 5; i++) a.schritt(250);
  assert.equal(a.waechter.proben, proben, 'nach stoppe wird nichts mehr gelesen');
});

test('Durchgang nur im Rueckruf des Beobachters, nicht im Zeitgeber oder im rAF', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, LEER);
  a.waechter.melde(c);
  assert.equal(a.w.ankerBeobachtet, 0, 'beim Anmelden wird nichts beobachtet');
  assert.equal(a.w.rafs.length, 1, 'der Anker wird erst im naechsten rAF beobachtet');
  a.frame(); // erstes Bild: Anker beobachtet, erster Durchgang (noch nicht dran)
  assert.equal(a.w.ankerBeobachtet, 1);
  assert.equal(a.waechter.proben, 0);
  a.w.t += 250;
  a.w.intervalle[0].fn(); // Zeitgeber tickt
  assert.equal(a.waechter.proben, 0, 'im Zeitgeber wird nicht gelesen');
  assert.equal(a.w.rafs.length, 1, 'der Zeitgeber fordert ein Bild an');
  a.w.rafs.splice(0)[0](); // rAF laeuft: unobserve und observe des Ankers
  assert.equal(a.waechter.proben, 0, 'im rAF wird nicht gelesen');
  assert.equal(a.beob.pending, true, 'der Anker ist neu beobachtet');
  a.beob.pending = false;
  a.beob.fn(); // Rueckruf nach dem Layout
  assert.equal(a.waechter.proben, 1, 'erst im Rueckruf des Beobachters wird gelesen');
  assert.equal(a.waechter.durchgaenge, 2, 'der erste Durchgang des Anmeldebildes und dieser');
});

test('leere Leinwand: leer lesen tut nichts, Inhalt loest genau eine Pruefung aus, das Ergebnis macht sie frei und beobachtet', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, LEER);
  a.waechter.melde(c);
  for (let i = 0; i < 4; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 0, 'solange leer, keine Pruefung');
  assert.deepEqual(a.log.urteile, []);
  a.stich.set(c, bild(1));
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1, 'Inhalt: genau eine Pruefung');
  // weitere Durchgaenge starten keine zweite, solange die erste laeuft
  for (let i = 0; i < 6; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1, 'laeuft: keine zweite Pruefung');
  const { marke } = a.log.pruefungen[0];
  a.waechter.ergebnis(c, marke, 'sauber');
  assert.deepEqual(a.log.urteile, [['c1', 'frei']]);
  assert.equal(a.waechter.hat(c), true, 'bleibt beobachtet');
  // gleiches Bild: nichts mehr
  for (let i = 0; i < 6; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1);
});

test('leere Leinwand mit Treffer: verdeckt', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(2));
  a.waechter.melde(c);
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'treffer');
  assert.deepEqual(a.log.urteile, [['c1', 'verdeckt']]);
});

test('Bitmap 0 (keine Bildpunkte) zaehlt als leer', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, new Uint8ClampedArray(0));
  a.waechter.melde(c);
  for (let i = 0; i < 4; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 0);
  assert.deepEqual(a.log.unlesbar, []);
  assert.equal(a.waechter.hat(c), true);
});

test('leere Leinwand: Abstand 250 ms in den ersten 2 s, danach 500 ms, ab 10 s 1000 ms (keine Probe je Bild)', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, LEER);
  a.waechter.melde(c);
  // je Bild keine Probe: viele Bilder ohne Zeitgeber lesen nichts
  const vor = a.waechter.proben;
  for (let i = 0; i < 10; i++) a.bildSchritt();
  assert.equal(a.waechter.proben, vor, 'ohne Zeitgeber keine Proben, auch nicht je Bild');
  // Zeit seit der Anmeldung zaehlt ab melde: Ticks im Takt von 250 ms, die Probe richtet sich nach dem Alter
  const zeiten = [];
  const messe = () => {
    const n = a.waechter.proben;
    a.schritt(250);
    if (a.waechter.proben > n) zeiten.push(a.w.t - 1000);
  };
  for (let i = 0; i < 60; i++) messe();
  const luecken = zeiten.slice(1).map((t, i) => t - zeiten[i]);
  // das Alter beim Lesen bestimmt den Abstand danach: unter 2 s 250, bis 10 s 500, danach 1000
  for (let i = 0; i < zeiten.length - 1; i++) {
    const alter = zeiten[i] - 160; // die zehn Bilder oben haben 160 ms verbraucht
    const erwartet = alter < 2000 ? 250 : alter < 10000 ? 500 : 1000;
    assert.equal(luecken[i], Math.max(erwartet, 250), 'Abstand nach der Probe bei Alter ' + alter);
  }
  assert.ok(luecken.some((l) => l === 250) && luecken.some((l) => l === 500) && luecken.some((l) => l === 1000), 'alle drei Stufen kommen vor: ' + luecken.join(','));
});

test('leere Leinwand ohne Kasten oder ausserhalb des erweiterten Sichtbereichs wird nie beprobt, sie wird beim Erscheinen sofort beprobt', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, LEER);
  a.sichtbar.add('nie:c1');
  a.waechter.melde(c);
  for (let i = 0; i < 12; i++) a.schritt(250);
  assert.equal(a.waechter.proben, 0, 'unsichtbar: keine einzige Probe');
  // sie erscheint (Layout-Aenderung): sichtWechsel (vom Wecker gerufen) fordert einen Durchgang an, die Probe folgt im selben Bild
  a.sichtbar.delete('nie:c1');
  a.stich.set(c, bild(3));
  a.waechter.sichtWechsel();
  a.frame();
  assert.equal(a.waechter.proben, 1, 'sofort beprobt, ohne auf den Takt zu warten');
  assert.equal(a.log.pruefungen.length, 1, 'Inhalt: Pruefung gestartet');
});

test('nach vergiss nichts mehr: kein Lesen, kein Ergebnis', () => {
  const a = aufbau();
  const c = a.el('c1');
  const d = a.el('c2');
  a.stich.set(c, bild(1));
  a.stich.set(d, LEER);
  a.waechter.melde(c);
  a.waechter.melde(d);
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1);
  const { marke } = a.log.pruefungen[0];
  a.waechter.vergiss(c);
  a.waechter.ergebnis(c, marke, 'sauber'); // ueberholt: Leinwand abgemeldet
  assert.deepEqual(a.log.urteile, [], 'ein Ergebnis nach vergiss wird verworfen');
  // neu angemeldet: das alte Ergebnis (alte Marke) gilt nicht fuer die neue Anmeldung
  a.waechter.melde(c);
  a.waechter.ergebnis(c, marke, 'treffer');
  assert.deepEqual(a.log.urteile, []);
  a.stich.delete(c);
  a.waechter.vergiss(d);
  a.waechter.vergiss(c);
  const proben = a.waechter.proben;
  a.schritt(250);
  assert.equal(a.waechter.proben, proben);
});

test('beobachtete Leinwand: nur sichtbare werden beprobt, sichtbarWurde macht den naechsten Durchgang sofort', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.sichtbar.add('nie:c1'); // nicht sichtbar
  for (let i = 0; i < 6; i++) a.schritt(500);
  assert.equal(a.waechter.proben, 0, 'unsichtbar: nie gelesen');
  a.sichtbar.delete('nie:c1');
  a.stich.set(c, bild(2)); // ausserhalb geaendert
  a.waechter.sichtbarWurde(c);
  assert.equal(a.w.rafs.length > 0, true, 'fordert ein Bild an');
  a.frame();
  assert.equal(a.waechter.proben, 1, 'sofort gelesen, nicht erst nach 500 ms');
  assert.equal(a.log.pruefungen.length, 1, 'geaendert: neue Pruefung');
});

test('beobachtet: Abstand 500 ms; gleiche Stichprobe tut nichts, Aenderung nach Ruhe verdeckt vorlaeufig sofort', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.schritt(250);
  assert.equal(a.waechter.proben, 0, 'vor 500 ms keine Probe');
  a.schritt(250);
  assert.equal(a.waechter.proben, 1, 'nach 500 ms eine Probe');
  assert.equal(a.log.pruefungen.length, 0, 'gleich: nichts');
  a.stich.set(c, bild(2));
  a.schritt(LEINWAND_BEOBACHTUNG_MS);
  assert.deepEqual(a.log.verdeckt, ['c1'], 'stehende Leinwand: sofort vorlaeufig verdeckt');
  assert.equal(a.log.pruefungen.length, 1);
  assert.deepEqual(a.log.urteile, []);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  assert.deepEqual(a.log.urteile, [['c1', 'frei']], 'Urteil beendet das Vorlaeufige');
});

test('beobachtet: eine Aenderung kurz nach der letzten verdeckt nicht vorlaeufig; Treffer verdeckt', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  a.schritt(500);
  assert.deepEqual(a.log.verdeckt, ['c1']);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  a.log.verdeckt.length = 0;
  a.stich.set(c, bild(3));
  a.schritt(500); // 500 ms nach der letzten Aenderung (unter 2 s)
  assert.equal(a.log.pruefungen.length, 2);
  assert.deepEqual(a.log.verdeckt, [], 'unter 2 s: nicht vorlaeufig');
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'treffer');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'verdeckt']);
});

test('leere Stichprobe an beobachteter Leinwand: kein Urteilswechsel, danach in jedem Bild beprobt (fluechtig)', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, LEER);
  a.schritt(500);
  assert.equal(a.waechter.fluechtigZahl, 1);
  assert.deepEqual(a.log.urteile, []);
  assert.equal(a.log.pruefungen.length, 0);
  const vor = a.waechter.proben;
  for (let i = 0; i < 8; i++) a.bildSchritt();
  assert.equal(a.waechter.proben - vor, 8, 'fluechtig: jedes Bild');
  // dasselbe Bild erscheint wieder (WebGL zeichnet den geprueften Inhalt): nichts
  a.stich.set(c, bild(1));
  a.bildSchritt();
  assert.equal(a.log.pruefungen.length, 0);
  assert.deepEqual(a.log.verdeckt, []);
  // ein anderes Bild: Aenderung, Pruefung
  a.stich.set(c, LEER);
  a.bildSchritt();
  a.stich.set(c, bild(2));
  a.bildSchritt();
  assert.equal(a.log.pruefungen.length, 1);
});

test('leeres Lesen einer laufenden Leinwand im Takt: keine Pruefung, kein Ergebnis fuer die Hysterese', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  const erg = (r) => {
    const p = a.log.pruefungen.at(-1);
    a.waechter.ergebnis(p.e, p.marke, r);
  };
  for (const n of [1, 2, 3]) {
    a.stich.set(c, bild(n));
    a.schritt(500);
    erg('sauber');
  }
  assert.equal(a.waechter.laufendZahl, 1);
  const geprueft = a.log.pruefungen.length;
  a.stich.set(c, LEER);
  for (let i = 0; i < 6; i++) a.schritt(1000);
  assert.equal(a.log.pruefungen.length, geprueft, 'leer: keine Pruefung, nichts wird als sauber gewertet');
  assert.equal(a.waechter.laufendZahl, 1, 'leere Lesungen beenden laufend nicht');
  assert.deepEqual(a.log.urteile.filter((x) => x[1] === 'verdeckt'), []);
});

test('Hinrollen: sichtWechsel fordert einen Durchgang im selben Bild an, beprobt genau die gerade sichtbar gewordenen Leinwaende, verdeckt vor dem Malen und prueft', () => {
  const a = aufbau();
  const aussen = a.el('aussen');
  const innen = a.el('innen');
  a.sichtbar.add('nie:aussen');
  a.waechter.beobachte(aussen, 'frei', bild(1));
  a.waechter.beobachte(innen, 'frei', bild(5));
  a.stich.set(aussen, bild(1));
  a.stich.set(innen, bild(5));
  a.schritt(500); // innen wird beprobt (gleich), aussen nicht
  const proben = a.waechter.proben;
  a.stich.set(aussen, bild(2)); // ausserhalb gemalt
  a.schritt(100); // kein Takt faellig
  a.waechter.sichtWechsel(); // noch unsichtbar, aber es gibt eine Leinwand, die nicht sichtbar war: Durchgang angefordert, nichts zu tun
  a.frame();
  assert.equal(a.log.pruefungen.length, 0, 'unsichtbar: nicht beprobt');
  // Rollen: aussen ist jetzt sichtbar
  a.sichtbar.delete('nie:aussen');
  a.waechter.sichtWechsel();
  assert.equal(a.w.rafs.length, 1, 'ein Durchgang fuer dieses Bild angefordert');
  const vorher = a.waechter.proben;
  a.frame(); // rAF und Rueckruf nach dem Layout im selben Bild
  assert.equal(a.waechter.proben - vorher, 1, 'genau die neu sichtbare Leinwand beprobt, nicht innen (Takt nicht faellig)');
  assert.deepEqual(a.log.verdeckt, ['aussen'], 'sofort vorlaeufig verdeckt, im selben Rueckruf');
  assert.equal(a.log.pruefungen.length, 1);
  assert.equal(a.log.pruefungen[0].e, aussen);
  assert.ok(proben >= 1);
  // sichtWechsel ohne unsichtbare Leinwaende: nur ein Vergleich, keine Anforderung
  const b = aufbau();
  b.waechter.beobachte(b.el('x'), 'frei', bild(1));
  b.frame(); // das Bild der Anmeldung
  b.waechter.sichtWechsel();
  assert.equal(b.w.rafs.length, 0);
});

test('drei Aenderungen in Folge machen laufend: Takt, Treffer sofort verdeckt, frei erst nach drei sauberen', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  const erg = (r) => {
    const p = a.log.pruefungen.at(-1);
    a.waechter.ergebnis(p.e, p.marke, r);
  };
  a.stich.set(c, bild(1));
  a.schritt(500);
  erg('sauber');
  a.stich.set(c, bild(2));
  a.schritt(500);
  erg('sauber');
  a.stich.set(c, bild(3));
  a.schritt(500); // dritte Aenderung: laufend, Pruefung im Takt
  assert.equal(a.waechter.laufendZahl, 1);
  assert.equal(a.log.pruefungen.length, 3);
  erg('treffer');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'verdeckt'], 'Treffer: sofort verdeckt');
  // naechster Takt nach 1000 ms
  a.stich.set(c, bild(4));
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 3, 'vor dem Takt keine Pruefung');
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 4);
  erg('sauber');
  const frei = () => a.log.urteile.filter((u) => u[1] === 'frei').length;
  const wechsel = frei();
  a.stich.set(c, bild(5));
  a.schritt(1000);
  erg('sauber');
  a.stich.set(c, bild(6));
  a.schritt(1000);
  assert.equal(frei(), wechsel, 'zwei saubere: noch verdeckt');
  erg('sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'drei saubere in Folge: frei');
});

test('laufend endet nach drei unveraenderten Durchgaengen; eine freie laufende bleibt frei und wird dann nicht mehr geprueft', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  const erg = (r) => {
    const p = a.log.pruefungen.at(-1);
    a.waechter.ergebnis(p.e, p.marke, r);
  };
  for (const n of [1, 2, 3]) {
    a.stich.set(c, bild(n));
    a.schritt(500);
    erg('sauber');
  }
  assert.equal(a.waechter.laufendZahl, 1);
  const geprueft = a.log.pruefungen.length;
  // das Bild steht still: im Takt drei gleiche Stichproben, frei und gleich: keine Pruefung noetig
  for (let i = 0; i < 3; i++) a.schritt(1000);
  assert.equal(a.waechter.laufendZahl, 0, 'drei gleiche Durchgaenge beenden laufend');
  assert.equal(a.log.pruefungen.length, geprueft, 'gleich und frei: keine Pruefung');
  assert.deepEqual(a.log.urteile.filter((x) => x[1] === 'verdeckt'), []);
});

test('Budget erschoepft: eine Pruefung wartet, eine vorlaeufig verdeckte Leinwand bleibt verdeckt', () => {
  const budget = new Budget(4);
  const a = aufbau({ budget });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  for (let i = 0; i < 4; i++) budget.nimm(a.w.t + 400); // Budget bis nach dem Durchgang verbraucht
  a.stich.set(c, bild(2));
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 0, 'ohne Budget keine Pruefung');
  assert.deepEqual(a.log.verdeckt, ['c1'], 'trotzdem sofort vorlaeufig verdeckt');
  a.schritt(500);
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 1, 'nach dem Fenster kommt die Pruefung dran');
  assert.deepEqual(a.log.urteile, [], 'bis dahin bleibt es vorlaeufig verdeckt');
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  assert.deepEqual(a.log.urteile, [['c1', 'frei']]);
});

test('Budget erschoepft bei leerer Leinwand mit Inhalt: bleibt vorlaeufig verdeckt, kommt im naechsten Durchgang dran', () => {
  const budget = new Budget(1);
  const a = aufbau({ budget });
  budget.nimm(a.w.t);
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.melde(c);
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 0);
  a.schritt(250);
  a.schritt(250);
  a.schritt(250);
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1);
});

test('Fehler der Pruefung: die freie Leinwand ist vorlaeufig verdeckt, nach 1 s prueft der Waechter wieder (auch bei gleicher Stichprobe)', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'fehler');
  assert.deepEqual(a.log.urteile, [], 'kein Urteil');
  assert.deepEqual(a.log.verdeckt, ['c1'], 'neuer Inhalt ohne Ergebnis: vorlaeufig verdeckt');
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1, 'vor Ablauf der Sekunde keine Wiederholung');
  a.schritt(750);
  assert.equal(a.log.pruefungen.length, 2, 'nach einer Sekunde prueft der Waechter wieder');
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'sauber');
  assert.deepEqual(a.log.urteile, [['c1', 'frei']]);
});

test('nicht lesbar heisst verdeckt und wird abgemeldet', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, null);
  a.schritt(500);
  assert.deepEqual(a.log.unlesbar, ['c1']);
  assert.equal(a.waechter.hat(c), false);
  assert.equal(a.waechter.beobachtet, 0);
  assert.equal(a.w.intervalle[0].aktiv, false, 'alles ruht');
  // Ergebnis 'unlesbar' der Pruefung selbst
  const b = aufbau();
  const d = b.el('d1');
  b.waechter.beobachte(d, 'frei', bild(1));
  b.stich.set(d, bild(2));
  b.schritt(500);
  b.waechter.ergebnis(d, b.log.pruefungen[0].marke, 'unlesbar');
  assert.deepEqual(b.log.unlesbar, ['d1']);
  assert.equal(b.waechter.hat(d), false);
});

test('Leinwand, die nicht im Dokument haengt, wird nicht gelesen; verborgenes Dokument ruht', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, LEER);
  a.waechter.melde(c);
  c.isConnected = false;
  for (let i = 0; i < 3; i++) a.schritt(250);
  assert.equal(a.waechter.proben, 0);
  c.isConnected = true;
  a.w.verborgen = true;
  for (let i = 0; i < 3; i++) a.schritt(250);
  assert.equal(a.waechter.proben, 0, 'Dokument verborgen');
  a.w.verborgen = false;
  a.schritt(250);
  assert.ok(a.waechter.proben >= 1);
});

test('Zaehler: beobachtet, Proben, Neupruefungen; keine Endlosschleife (Pruefung endet in einem Zustand, den der naechste Durchgang nicht verwirft)', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.melde(c);
  a.schritt(250);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  const neu = a.waechter.neu;
  // 40 Durchgaenge mit unveraendertem Bild: keine weitere Pruefung
  for (let i = 0; i < 40; i++) a.schritt(500);
  assert.equal(a.waechter.neu, neu);
  assert.equal(a.waechter.beobachtet, 1);
  assert.ok(a.waechter.proben >= 40);
});

// ---------- Nachbesserung 2: reine Entscheidungen ----------

test('entscheideFreigabe: nach einem Treffer frei erst nach drei sauberen in Folge, ein Treffer setzt zurueck (Treffer, sauber, sauber, Treffer, sauber, sauber, sauber)', () => {
  assert.equal(LEINWAND_SAUBER_N, 3);
  const folge = ['treffer', 'sauber', 'sauber', 'treffer', 'sauber', 'sauber', 'sauber'];
  let st = FREIGABE_FREI;
  const soll = [];
  for (const r of folge) {
    const d = entscheideFreigabe(st, r);
    st = d.stand;
    soll.push(d.soll);
  }
  assert.deepEqual(soll, ['verdeckt', 'verdeckt', 'verdeckt', 'verdeckt', 'verdeckt', 'verdeckt', 'frei'], 'frei erst nach dem dritten sauberen in Folge');
  assert.equal(st.nachTreffer, false, 'danach wieder ohne Treffer');
  // ohne Treffer davor gibt eine saubere sofort frei
  assert.equal(entscheideFreigabe(FREIGABE_FREI, 'sauber').soll, 'frei');
});

test('Abstaende: Wiederholung ohne Ergebnis 1 s, 2 s, 4 s, dann 8 s; leere Leinwand 250 ms, 500 ms, 1000 ms', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(fehlerAbstand), [1000, 2000, 4000, 8000, 8000, 8000]);
  assert.deepEqual([0, 1999, 2000, 9999, 10000, 60000].map(leerAbstand), [250, 250, 500, 500, 1000, 1000]);
});

test('fluechtig endet nach 3 s: nur leer gelesen gibt den Abstand einer leeren Leinwand, sonst den gewoehnlichen von 500 ms', () => {
  // nur leer: jede 16 ms eine leere Lesung
  let s = neuerBeobStand(bild(1));
  let t = 1000;
  s = entscheideBeobachtung(s, LEER, t).stand;
  assert.equal(s.fluechtig, true);
  assert.equal(beobAbstand(s, t), 0, 'fluechtig: jedes Bild');
  for (t = 1016; t < 1000 + LEINWAND_FLUECHTIG_ENDE_MS; t += 16) s = entscheideBeobachtung(s, LEER, t).stand;
  assert.equal(s.fluechtig, true, 'vor 3 s noch fluechtig');
  s = entscheideBeobachtung(s, LEER, 1000 + LEINWAND_FLUECHTIG_ENDE_MS).stand;
  assert.equal(s.fluechtig, false, 'nach 3 s nur leer: nicht mehr fluechtig');
  assert.equal(s.ende, 'leer');
  assert.equal(beobAbstand(s, 4000), 500, 'Alter der Leere 3 s: 500 ms');
  assert.equal(beobAbstand(s, 1000 + 10_000), 1000, 'Alter der Leere 10 s: 1000 ms');
  // weitere leere Lesungen fangen fluechtig nicht von vorn an
  s = entscheideBeobachtung(s, LEER, 4016).stand;
  assert.equal(s.fluechtig, false);
  // die gemerkte Stichprobe blieb die letzte nicht leere
  assert.equal(probeGleich(s.probe, bild(1)), true);

  // nie 3 s lang nur leer (Inhalt dazwischen): gewoehnlicher Abstand
  let f = neuerBeobStand(bild(1));
  f = entscheideBeobachtung(f, LEER, 1000).stand;
  f = entscheideBeobachtung(f, bild(1), 1500).stand; // Inhalt unterbricht die Reihe
  f = entscheideBeobachtung(f, LEER, 2000).stand;
  assert.equal(f.fluechtig, true);
  f = entscheideBeobachtung(f, LEER, 1000 + LEINWAND_FLUECHTIG_ENDE_MS).stand;
  assert.equal(f.fluechtig, false);
  assert.equal(f.ende, 'normal');
  assert.equal(beobAbstand(f, 4000), LEINWAND_BEOBACHTUNG_MS, 'gewoehnlicher Abstand');
  // und danach beginnt fluechtig nicht erneut
  f = entscheideBeobachtung(f, LEER, 4100).stand;
  assert.equal(f.fluechtig, false);
  // Inhalt nach einem Ende 'leer' gibt wieder den gewoehnlichen Abstand
  const g = entscheideBeobachtung({ ...s }, bild(1), 6000).stand;
  assert.equal(beobAbstand(g, 6000), LEINWAND_BEOBACHTUNG_MS);
});

// ---------- Nachbesserung 2: Waechter ----------

// Laesst Zeit im Takt von 250 ms vergehen, bis die n-te Pruefung gestartet ist (hoechstens `max` Schritte). Gibt die Startzeiten aller Pruefungen zurueck.
function bisPruefung(a, n, max = 80) {
  for (let i = 0; i < max && a.log.pruefungen.length < n; i++) a.schritt(250);
  assert.ok(a.log.pruefungen.length >= n, `Pruefung ${n} kam nicht (${a.log.pruefungen.length})`);
}

test('B-F1: nach einem Treffer frei erst nach drei sauberen Pruefungen, die 2. und 3. folgen ohne weitere Aenderung', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'treffer');
  assert.equal(a.log.urteile.at(-1)[1], 'verdeckt');
  // gleiche Stichprobe nach einem Treffer: keine weitere Pruefung (sonst Endlosschleife an einer stehenden Treffer-Leinwand)
  for (let i = 0; i < 12; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 1, 'Treffer-Inhalt steht still: keine Wiederholung');
  // neuer, sauberer Inhalt: erste saubere Pruefung, noch verdeckt
  a.stich.set(c, bild(3));
  bisPruefung(a, 2);
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'sauber');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'nach der ersten sauberen noch nicht frei');
  // die zweite und dritte folgen ohne weitere Aenderung (gleiche Stichprobe), jede mit eigener Stichprobe
  const probenVor = a.waechter.proben;
  bisPruefung(a, 3);
  a.waechter.ergebnis(c, a.log.pruefungen[2].marke, 'sauber');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'nach der zweiten sauberen noch nicht frei');
  bisPruefung(a, 4);
  assert.ok(a.waechter.proben - probenVor >= 2, 'jede Pruefung nach eigener Stichprobe');
  a.waechter.ergebnis(c, a.log.pruefungen[3].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'frei erst nach der dritten sauberen');
  // danach Ruhe
  for (let i = 0; i < 12; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 4);
});

test('B-F1: ein Treffer mitten in der Folge setzt sie zurueck (Treffer, sauber, Treffer, sauber, sauber, sauber)', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  const antworte = (n, r) => a.waechter.ergebnis(c, a.log.pruefungen[n - 1].marke, r);
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  antworte(1, 'treffer');
  a.stich.set(c, bild(3));
  bisPruefung(a, 2);
  antworte(2, 'sauber');
  bisPruefung(a, 3); // Folgepruefung
  antworte(3, 'treffer'); // der zweite Durchgang trifft
  for (let i = 0; i < 8; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 3, 'nach dem Treffer keine Folgepruefungen ohne Aenderung');
  a.stich.set(c, bild(4));
  bisPruefung(a, 4);
  antworte(4, 'sauber');
  bisPruefung(a, 5);
  antworte(5, 'sauber');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'zwei saubere nach dem zweiten Treffer: noch nicht frei');
  bisPruefung(a, 6);
  antworte(6, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei']);
});

test('B-F2: ohne Ergebnis (Fehler) wird neuer Inhalt vorlaeufig verdeckt, Wiederholung nach 1 s, 2 s, 4 s, dann alle 8 s, nie frei ohne Ergebnis', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  const starts = [];
  const merke = () => {
    while (starts.length < a.log.pruefungen.length) starts.push(a.w.t);
  };
  bisPruefung(a, 1);
  merke();
  for (let i = 1; i <= 5; i++) {
    a.waechter.ergebnis(c, a.log.pruefungen[i - 1].marke, 'fehler');
    bisPruefung(a, i + 1, 120);
    merke();
  }
  const abstaende = starts.slice(1).map((t, i) => t - starts[i]);
  assert.deepEqual(abstaende, [1000, 2000, 4000, 8000, 8000]);
  assert.equal(a.log.verdeckt.length, 1, 'einmal vorlaeufig verdeckt');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'nie frei ohne Ergebnis');
  a.waechter.ergebnis(c, a.log.pruefungen[5].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'erst das Ergebnis gibt frei');
});

test('B-F2: eine Pruefung, die nie antwortet (Frist 45 s), verdeckt eine freie Leinwand und wird wiederholt', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  assert.deepEqual(a.log.verdeckt, ['c1'], 'stehendes Bild: bei der Aenderung vorlaeufig verdeckt');
  for (let i = 0; i < 190; i++) a.schritt(250); // knapp 47 s ohne Antwort
  assert.ok(a.log.pruefungen.length >= 2, 'nach der Frist neue Pruefung');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'kein frei ohne Ergebnis');
});

test('B-F2: Haken pruefe wirft: wie ein Fehler (verdeckt, Wiederholung)', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  let wirft = true;
  const echt = a.haken.pruefe;
  a.haken.pruefe = (e, marke) => {
    if (wirft) throw new Error('weg');
    echt(e, marke);
  };
  a.stich.set(c, bild(2));
  a.schritt(500);
  assert.equal(a.log.verdeckt.length >= 1, true);
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0);
  wirft = false;
  bisPruefung(a, 1, 60);
});

test('Budget: eigene Obergrenze von 2 Pruefungsstarts je Sekunde, auch bei grossem gemeinsamem Budget', () => {
  const a = aufbau({ budget: new Budget(100) });
  const cs = [1, 2, 3, 4, 5].map((n) => a.el('c' + n));
  for (const c of cs) {
    a.waechter.beobachte(c, 'frei', bild(1));
    a.stich.set(c, bild(2));
  }
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 2, 'in der ersten Sekunde nur zwei Starts');
  a.schritt(250);
  a.schritt(250);
  assert.equal(a.log.pruefungen.length, 2, 'noch keine weiteren innerhalb der Sekunde');
  a.schritt(250);
  a.schritt(250);
  assert.ok(a.log.pruefungen.length >= 3, 'nach der Sekunde geht es weiter');
  assert.ok(a.log.pruefungen.length <= 4);
});

test('Warte-Grenze: neuer Inhalt, der laenger als 2 s auf seine Pruefung wartet, verdeckt die freie Leinwand bis zur Pruefung', () => {
  const a = aufbau({ budget: new Budget(1, 10_000) }); // ein Start je 10 s: die zweite Pruefung wartet lange
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  a.stich.set(c, bild(1));
  a.schritt(500);
  assert.equal(a.log.pruefungen.length, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber'); // stehendes Bild: war vorlaeufig verdeckt, jetzt frei
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei']);
  const verdecktVor = a.log.verdeckt.length;
  // neue Aenderung kurz danach (nicht mehr "stehend"): vorlaeufig verdeckt wird erst nach der Warte-Grenze
  a.stich.set(c, bild(2));
  a.schritt(500);
  const t0 = a.w.t;
  assert.equal(a.log.pruefungen.length, 1, 'Budget leer: wartet');
  assert.equal(a.log.verdeckt.length, verdecktVor, 'noch nicht verdeckt (Wartezeit unter 2 s)');
  let verdecktBei = null;
  for (let i = 0; i < 20 && verdecktBei === null; i++) {
    a.schritt(250);
    if (a.log.verdeckt.length > verdecktVor) verdecktBei = a.w.t - t0;
  }
  assert.ok(verdecktBei !== null, 'wurde verdeckt');
  assert.ok(verdecktBei >= 1500 && verdecktBei <= 2250, 'nach der Warte-Grenze von 2 s (ab dem Beginn des Wartens): ' + verdecktBei);
  // das Budget wird frei: die Pruefung laeuft, das Ergebnis macht wieder frei
  for (let i = 0; i < 60 && a.log.pruefungen.length < 2; i++) a.schritt(250);
  assert.equal(a.log.pruefungen.length, 2, 'bedient');
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'bedient: wieder frei');
});

test('B-F3: Wiederanmeldung fordert sofort ein Bild an, in dem die Leinwand beprobt wird (beobachtet und leer)', () => {
  const a = aufbau();
  const erste = a.el('erste');
  a.waechter.beobachte(erste, 'frei', bild(1));
  a.frame();
  assert.equal(a.w.rafs.length, 0);
  // beobachtete Leinwand kehrt mit neuem Inhalt zurueck
  const c = a.el('c1');
  a.stich.set(c, bild(5));
  a.waechter.beobachte(c, 'frei', bild(1), false, true);
  assert.equal(a.w.rafs.length, 1, 'ein Bild angefordert');
  const vor = a.waechter.proben;
  a.frame(); // im selben Bild: rAF, Rueckruf nach dem Layout, Probe
  assert.equal(a.waechter.proben - vor, 1, 'nur die wiederangemeldete Leinwand beprobt');
  assert.equal(a.log.pruefungen.length, 1, 'neuer Inhalt: Pruefung im selben Durchgang');
  // leer angemeldet, mit Inhalt zurueck
  const d = a.el('d1');
  a.stich.set(d, bild(6));
  a.waechter.melde(d, true);
  assert.equal(a.w.rafs.length, 1);
  a.frame();
  assert.equal(a.log.pruefungen.length, 2, 'Inhalt der leeren Leinwand im selben Bild geprueft');
  // ohne sofort: kein Bild
  const f = a.el('f1');
  a.waechter.beobachte(f, 'frei', bild(1));
  assert.equal(a.w.rafs.length, 0);
});

test('Lagewecker: Anmeldung beim Wecker, jeder Anlass und jedes Bild fordern bei einer unsichtbaren Leinwand einen Durchgang, sonst nichts; lebt folgt den Leinwaenden', () => {
  const a = aufbau();
  assert.equal(a.w.abos.length, 0, 'ohne Leinwand kein Abonnement');
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  assert.equal(a.w.abos.length, 1);
  const abo = a.w.abos[0].a;
  assert.equal(abo.lebt(), true);
  a.frame();
  // alles sichtbar: Anlass und Bild kosten nichts
  abo.beiAnlass(true);
  abo.jeBild();
  assert.equal(a.w.rafs.length, 0);
  assert.equal(a.beob.pending, false);
  // eine Leinwand ausserhalb
  const aussen = a.el('aussen');
  a.sichtbar.add('nie:aussen');
  a.waechter.beobachte(aussen, 'frei', bild(2));
  a.schritt(500);
  assert.equal(a.w.rafs.length, 0);
  abo.beiAnlass(false); // Anlass (zum Beispiel Layout-Aenderung): Durchgang fuer dieses Bild angefordert
  assert.equal(a.w.rafs.length, 1);
  a.w.rafs.splice(0);
  a.waechter.stoppe();
  assert.equal(a.w.abos[0].aktiv, false, 'stoppe loest das Abonnement');
  assert.equal(abo.lebt(), false, 'ohne Leinwaende lebt der Abonnent nicht');
  // jeBild im rAF-Takt des Weckers: direkt den Rueckruf holen (kein eigener rAF)
  const b = aufbau();
  b.waechter.beobachte(b.el('x'), 'frei', bild(1));
  b.frame();
  b.sichtbar.add('nie:y');
  const y = b.el('y');
  b.waechter.beobachte(y, 'frei', bild(2));
  b.frame();
  b.schritt(500);
  b.w.rafs.splice(0);
  b.beob.pending = false;
  b.w.abos[0].a.jeBild();
  assert.equal(b.beob.pending, true, 'im Bild des Weckers: Anker neu beobachtet');
  assert.equal(b.w.rafs.length, 0, 'ohne eigenen rAF');
});

test('Lagewecker: eine neue Schattenwurzel meldet den Wecker neu an (erst neu, dann das alte loesen)', () => {
  const a = aufbau();
  const wurzel = { name: 'w1' };
  const c1 = a.el('c1');
  a.waechter.beobachte(c1, 'frei', bild(1));
  const c2 = { ...a.el('c2'), wurzeln: [wurzel] };
  a.waechter.beobachte(c2, 'frei', bild(2));
  assert.equal(a.w.abos.length, 2);
  assert.equal(a.w.abos[0].aktiv, false, 'altes Abonnement geloest');
  assert.equal(a.w.abos[1].aktiv, true);
  assert.deepEqual(a.w.abos[1].wurzeln, [wurzel]);
});

test('visibilitychange auf sichtbar: sofort ein Durchgang, in dem alle angemeldeten Leinwaende beprobt werden', () => {
  const a = aufbau();
  const cs = [1, 2, 3].map((n) => a.el('c' + n));
  for (const c of cs) {
    a.waechter.beobachte(c, 'frei', bild(1));
    a.stich.set(c, bild(1));
  }
  a.frame();
  assert.equal(a.w.sichtHoerer.length, 1);
  a.stich.set(cs[1], bild(9));
  const vor = a.waechter.proben;
  a.w.sichtHoerer[0].fn(); // das Dokument wird sichtbar
  assert.equal(a.w.rafs.length, 1, 'Durchgang angefordert');
  a.frame();
  assert.equal(a.waechter.proben - vor, 3, 'alle drei beprobt, ohne auf den Takt zu warten');
  assert.equal(a.log.pruefungen.length, 1, 'die geaenderte wird geprueft');
  a.waechter.stoppe();
  assert.equal(a.w.sichtHoerer[0].aktiv, false, 'Horcher geloest');
});

test('Ergebnis leer (das ganze Bild liest sich leer): nie sauber, nie Aenderung; eine freie Leinwand wird vorlaeufig verdeckt, die leere bleibt leer', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'leer');
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'nie sauber');
  assert.ok(a.log.verdeckt.length >= 1, 'neuer ungepruefter Inhalt: vorlaeufig verdeckt');
  bisPruefung(a, 2); // eine neue Pruefung im Takt der Stichproben
  // eine leere Leinwand, deren erstes Lesen leer war: bleibt leer, kein Urteil
  const d = a.el('d1');
  a.stich.set(d, bild(3));
  a.waechter.melde(d);
  bisPruefung(a, 3);
  a.waechter.ergebnis(d, a.log.pruefungen[2].marke, 'leer');
  assert.equal(a.waechter.hat(d), true);
  assert.equal(a.log.urteile.filter((u) => u[0] === 'd1').length, 0, 'leer: weder frei noch verdeckt entschieden');
});

test('fluechtig: jedes Bild nur bis 3 s, danach der Abstand einer leeren Leinwand; das Urteil bleibt, nie frei ohne gelesenen Inhalt', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'verdeckt', bild(1));
  a.stich.set(c, LEER);
  a.schritt(500); // erste leere Lesung: fluechtig
  assert.equal(a.waechter.fluechtigZahl, 1);
  const vor = a.waechter.proben;
  for (let i = 0; i < 10; i++) a.bildSchritt();
  assert.ok(a.waechter.proben - vor >= 9, 'fluechtig: in jedem Bild eine Probe');
  // 3 s nur leer
  for (let i = 0; i < 200; i++) a.bildSchritt();
  assert.equal(a.waechter.fluechtigZahl, 0, 'nach 3 s ist fluechtig vorbei');
  const nach = a.waechter.proben;
  for (let i = 0; i < 10; i++) a.bildSchritt();
  assert.equal(a.waechter.proben, nach, 'ohne Zeitgeber keine Proben mehr je Bild');
  a.schritt(500);
  a.schritt(500);
  assert.ok(a.waechter.proben - nach <= 3, 'danach im Takt einer leeren Leinwand');
  assert.deepEqual(a.log.urteile, [], 'kein Urteil ohne gelesenen Inhalt');
});

test('Anmelden beobachtet nichts sofort: der Anker wird erst im naechsten rAF beobachtet (einmal fuer alle)', () => {
  const a = aufbau();
  a.waechter.melde(a.el('c1'));
  a.waechter.melde(a.el('c2'));
  a.waechter.beobachte(a.el('c3'), 'frei', bild(1));
  assert.equal(a.w.ankerBeobachtet, 0, 'beim Anmelden kein observe');
  assert.equal(a.w.rafs.length, 1, 'ein rAF fuer alle');
  a.w.rafs.splice(0)[0]();
  assert.equal(a.w.ankerBeobachtet, 1);
});

test('B-F2: auch eine Aenderung kurz nach der letzten (nicht vorlaeufig verdeckt) wird bei einem Fehler verdeckt, nie frei mit ungeprueftem Inhalt', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  a.stich.set(c, bild(1));
  bisPruefung(a, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  const verdecktVor = a.log.verdeckt.length;
  const urteileVor = a.log.urteile.length;
  a.stich.set(c, bild(2)); // 500 ms nach der letzten Aenderung: nicht stehend, kein vorlaeufiges Verdecken beim Start
  bisPruefung(a, 2);
  assert.equal(a.log.verdeckt.length, verdecktVor, 'beim Start nicht verdeckt');
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'fehler');
  assert.equal(a.log.verdeckt.length, verdecktVor + 1, 'ohne Ergebnis: vorlaeufig verdeckt');
  assert.equal(a.log.urteile.length, urteileVor, 'kein Urteil frei');
  bisPruefung(a, 3, 20);
  a.waechter.ergebnis(c, a.log.pruefungen[2].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei']);
});

// ---------- Nachbesserung 3 ----------

test('B-F1: nach einem Treffer verdeckt jede erkannte Aenderung sofort vorlaeufig, auch nach drei sauberen (frei) und ausserhalb der Ruhe', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'treffer');
  a.stich.set(c, bild(3));
  for (let n = 2; n <= 4; n++) {
    bisPruefung(a, n);
    a.waechter.ergebnis(c, a.log.pruefungen[n - 1].marke, 'sauber');
  }
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'nach drei sauberen frei');
  const verdecktVor = a.log.verdeckt.length;
  const t0 = a.w.t;
  a.stich.set(c, bild(4)); // Aenderung kurz nach der letzten Pruefung: ausserhalb der Ruhe von 2 s
  a.schritt(500);
  assert.ok(a.w.t - t0 <= 500);
  assert.equal(a.log.verdeckt.length, verdecktVor + 1, 'sofort vorlaeufig verdeckt, im selben Durchgang');
  assert.equal(a.log.pruefungen.length, 5, 'und die Pruefung des neuen Inhalts laeuft');
  // ohne Treffer in der Geschichte bleibt es bei der Ruhe-Regel
  const b = aufbau({ budget: new Budget(100) });
  const d = b.el('d1');
  b.waechter.beobachte(d, 'frei', bild(1));
  b.stich.set(d, bild(2));
  bisPruefung(b, 1);
  b.waechter.ergebnis(d, b.log.pruefungen[0].marke, 'sauber');
  const vor = b.log.verdeckt.length;
  b.stich.set(d, bild(3));
  bisPruefung(b, 2);
  assert.equal(b.log.verdeckt.length, vor, 'ohne Treffer: nicht verdeckt ausserhalb der Ruhe');
});

test('Freigabe: drei saubere nur nach einem echten Treffer, nach nur vorlaeufigem Verdecken genuegt eine', () => {
  // vorlaeufig verdeckt, weil der Erkenner nicht antwortete: eine saubere genuegt
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, bild(2));
  bisPruefung(a, 1);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'fehler');
  bisPruefung(a, 2);
  a.waechter.ergebnis(c, a.log.pruefungen[1].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'nach Fehler: eine saubere');
  // leer angemeldet (vorlaeufig verdeckt): eine saubere genuegt
  const d = a.el('d1');
  a.stich.set(d, bild(5));
  a.waechter.melde(d);
  bisPruefung(a, 3);
  a.waechter.ergebnis(d, a.log.pruefungen[2].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['d1', 'frei'], 'leer gewesen: eine saubere');
  // zu lange gewartet: eine saubere genuegt
  const b = aufbau({ budget: new Budget(1, 10_000) });
  const w = b.el('w1');
  b.waechter.beobachte(w, 'frei', bild(0));
  b.stich.set(w, bild(1));
  b.schritt(500);
  b.waechter.ergebnis(w, b.log.pruefungen[0].marke, 'sauber');
  b.stich.set(w, bild(2));
  for (let i = 0; i < 12 && b.log.verdeckt.length < 2; i++) b.schritt(250);
  for (let i = 0; i < 60 && b.log.pruefungen.length < 2; i++) b.schritt(250);
  b.waechter.ergebnis(w, b.log.pruefungen[1].marke, 'sauber');
  assert.deepEqual(b.log.urteile.at(-1), ['w1', 'frei'], 'nach Warte-Grenze: eine saubere');
  // nach einem echten Treffer: drei (Gegenprobe)
  const t = aufbau({ budget: new Budget(100) });
  const x = t.el('x1');
  t.waechter.beobachte(x, 'frei', bild(1));
  t.stich.set(x, bild(2));
  bisPruefung(t, 1);
  t.waechter.ergebnis(x, t.log.pruefungen[0].marke, 'treffer');
  t.stich.set(x, bild(3));
  bisPruefung(t, 2);
  t.waechter.ergebnis(x, t.log.pruefungen[1].marke, 'sauber');
  assert.equal(t.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'nach Treffer eine saubere nicht genug');
  // Urteil bei der Anmeldung verdeckt (Herkunft unbekannt): wie Treffer
  const u = aufbau({ budget: new Budget(100) });
  const y = u.el('y1');
  u.waechter.beobachte(y, 'verdeckt', bild(1));
  u.stich.set(y, bild(2));
  bisPruefung(u, 1);
  u.waechter.ergebnis(y, u.log.pruefungen[0].marke, 'sauber');
  assert.equal(u.log.urteile.filter((v) => v[1] === 'frei').length, 0, 'unbekannte Herkunft: wie Treffer');
});

test('B2-F2: eine freie fluechtige Leinwand, die 3 s nur leer liest, wird verdeckt; Inhalt und eine saubere Pruefung machen sie wieder frei', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  a.stich.set(c, LEER);
  a.schritt(500);
  assert.equal(a.waechter.fluechtigZahl, 1);
  assert.deepEqual(a.log.verdeckt, [], 'solange fluechtig: noch frei');
  const t0 = a.w.t;
  for (let i = 0; i < 400 && a.log.verdeckt.length === 0; i++) a.bildSchritt();
  assert.deepEqual(a.log.verdeckt, ['c1'], 'nach 3 s nur leer: vorlaeufig verdeckt');
  assert.equal(a.waechter.fluechtigZahl, 0);
  assert.ok(a.w.t - t0 >= 2900 && a.w.t - t0 <= 3100, 'nach rund 3 s: ' + (a.w.t - t0));
  for (let i = 0; i < 12; i++) a.schritt(250);
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0, 'ohne lesbaren Inhalt bleibt sie verdeckt');
  // gleicher Inhalt wie vorher wieder lesbar: wird trotzdem geprueft (unsicher)
  a.stich.set(c, bild(1));
  bisPruefung(a, 1, 40);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'frei nach einer Pruefung');
});

test('B2-F2: eine fluechtige Leinwand, die nie 3 s nur leer liest, bleibt im gewoehnlichen Takt und wird nicht verdeckt', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  for (let i = 0; i < 12; i++) {
    a.stich.set(c, i % 2 === 0 ? LEER : bild(1));
    for (let k = 0; k < 8; k++) a.bildSchritt();
    a.schritt(250);
  }
  assert.deepEqual(a.log.verdeckt, []);
  assert.equal(a.waechter.fluechtigZahl, 0);
});

test('B2-F1: lesePruefBild: leer nur, wenn auch die Stichprobe leer ist; duenner Inhalt wird ohne Leererkennung gelesen und geprueft', () => {
  const px = { dataUrl: 'x' };
  let ohne = 0;
  const duenn = lesePruefBild(() => 'leer', () => (ohne++, px), () => bild(1));
  assert.equal(duenn, px, 'Inhalt da: gewoehnlich gelesen');
  assert.equal(ohne, 1);
  ohne = 0;
  assert.equal(lesePruefBild(() => 'leer', () => (ohne++, px), () => LEER), 'leer', 'beide leer');
  assert.equal(lesePruefBild(() => 'leer', () => (ohne++, px), () => fuelle(9, 9, 9, 255)), 'leer', 'einfarbig zaehlt als leer');
  assert.equal(ohne, 0, 'bei leerer Stichprobe kein zweites Lesen');
  assert.equal(lesePruefBild(() => px, () => (ohne++, px), () => bild(1)), px, 'normal: ein Lesen');
  assert.equal(ohne, 0);
  assert.equal(lesePruefBild(() => null, () => px, () => bild(1)), null, 'nicht lesbar');
  assert.equal(lesePruefBild(() => 'leer', () => px, () => null), null, 'Stichprobe nicht lesbar');
  assert.equal(lesePruefBild(() => 'leer', () => null, () => bild(1)), null, 'zweites Lesen scheitert: nicht lesbar');
});

test('B3-R1: auch das spaete Uebergehen in "nur noch leer" (fluechtig endete mit Inhalt, danach 3 s nur leer) verdeckt die freie Leinwand', () => {
  const a = aufbau({ budget: new Budget(100) });
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(1));
  // fluechtig beginnt, dazwischen Inhalt, Ende nach 3 s als 'normal'
  a.stich.set(c, LEER);
  a.schritt(500);
  a.stich.set(c, bild(1));
  a.bildSchritt();
  a.stich.set(c, LEER);
  for (let i = 0; i < 300 && a.waechter.fluechtigZahl > 0; i++) {
    if (i === 100) a.stich.set(c, bild(1));
    if (i === 101) a.stich.set(c, LEER);
    a.bildSchritt();
  }
  assert.equal(a.waechter.fluechtigZahl, 0, 'fluechtig ist zu Ende');
  assert.deepEqual(a.log.verdeckt, [], 'Ende mit Inhalt: noch frei');
  // danach 3 s nur leer
  const t0 = a.w.t;
  for (let i = 0; i < 60 && a.log.verdeckt.length === 0; i++) a.schritt(250);
  assert.deepEqual(a.log.verdeckt, ['c1'], 'nach 3 s nur leer verdeckt');
  assert.ok(a.w.t - t0 <= 3250, 'spaetestens 3 s nach Beginn der Leere: ' + (a.w.t - t0));
  assert.equal(a.log.urteile.filter((u) => u[1] === 'frei').length, 0);
  a.stich.set(c, bild(1));
  bisPruefung(a, 1, 40);
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'sauber');
  assert.deepEqual(a.log.urteile.at(-1), ['c1', 'frei'], 'Inhalt und eine saubere: frei');
});

test('Stichprobe 64 mal 64: Kante, 4096 Punkte, eine Aenderung in genau einem Punkt gilt als Aenderung, Leer-Erkennung ueber alle Punkte', () => {
  assert.equal(LEINWAND_PROBE_KANTE, 64);
  assert.equal(N, 64 * 64 * 4);
  const a = bild(1);
  for (const punkt of [0, 1, 2047, 2048, 4095]) {
    const b = new Uint8ClampedArray(a);
    b[punkt * 4] = (b[punkt * 4] + 1) % 256;
    assert.equal(probeGleich(a, b), false, 'Punkt ' + punkt);
    const d = entscheideBeobachtung(neuerBeobStand(a), b, 1000);
    assert.equal(d.aktion, 'pruefe', 'ein Punkt von 4096 ist eine Aenderung: Punkt ' + punkt);
  }
  // Leer-Erkennung: ein einziger abweichender Punkt (letzter) macht die Stichprobe nicht leer, ein einziger sichtbarer Punkt in durchsichtigem Bild auch nicht
  const eins = fuelle(7, 7, 7, 255);
  eins[4095 * 4 + 1] = 8;
  assert.equal(probeLeer(eins), false);
  const sichtbar = fuelle(0, 0, 0, 0);
  sichtbar[4095 * 4 + 3] = 255;
  assert.equal(probeLeer(sichtbar), false);
  assert.equal(probeLeer(fuelle(7, 7, 7, 255)), true);
});

// ---------- R6-B-T: wirksamer Abstand mit dem Raster des Zeitgebers (Stichprobe kommt nach dem Tick) ----------

// Echte Folge: der Zeitgeber tickt alle 250 ms, die Stichprobe laeuft `verzug` ms nach dem Tick im Bildrueckruf. Liefert die Zeiten (seit Start) der
// Stichproben je Tick; `vorTick` laeuft vor jedem Tick (k ab 0).
function echteFolge(a, ticks, verzug, vorTick = () => {}) {
  const t0 = a.w.t;
  const zeiten = [];
  for (let k = 1; k <= ticks; k++) {
    a.w.t = t0 + 250 * k;
    vorTick(k);
    for (const i of a.w.intervalle) if (i.aktiv) i.fn();
    a.w.t += verzug;
    const n = a.waechter.proben;
    a.frame();
    const d = a.waechter.proben - n;
    assert.ok(d <= 1, 'je Tick hoechstens eine Probe (kein Tick doppelt), Tick ' + k);
    if (d === 1) zeiten.push(a.w.t - t0);
  }
  return zeiten;
}
const luecken = (z) => z.slice(1).map((t, i) => t - z[i]);

test('R6-B-T: stehende freie Leinwand wird alle 500 ms beprobt, nicht alle 750 (Stichprobe 16 und 40 ms nach dem Tick)', () => {
  for (const verzug of [0, 16, 40]) {
    const a = aufbau();
    const c = a.el('c1');
    a.stich.set(c, bild(1));
    a.waechter.beobachte(c, 'frei', bild(1));
    const z = echteFolge(a, 16, verzug);
    assert.ok(z.length >= 7, 'Verzug ' + verzug + ': Proben ' + z.join(','));
    assert.ok(luecken(z).every((l) => l === 500), 'Verzug ' + verzug + ': Abstand 500 ms: ' + luecken(z).join(','));
  }
});

test('R6-B-T: leere Leinwand in den ersten 2 s wird alle 250 ms beprobt, nicht alle 500 (Stichprobe 16 und 40 ms nach dem Tick)', () => {
  for (const verzug of [0, 16, 40]) {
    const a = aufbau();
    const c = a.el('c1');
    a.stich.set(c, LEER);
    a.waechter.melde(c);
    const z = echteFolge(a, 7, verzug); // bis 1750 ms nach der Anmeldung
    // der erste Tick beobachtet den Anker erst (kein Durchgang), danach beprobt jeder Tick
    assert.ok(z.length >= 6, 'Verzug ' + verzug + ': jeder Tick beprobt: ' + z.join(','));
    assert.ok(luecken(z).every((l) => l === 250), 'Verzug ' + verzug + ': Abstand 250 ms: ' + luecken(z).join(','));
  }
});

test('R6-B-T: das Spiel gilt nicht fuer Fristen: ein Fehlerabstand von 1 s wird nie unterschritten', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.schritt(500); // erste Probe, gleich
  a.stich.set(c, bild(2));
  a.schritt(500); // Aenderung: Pruefung laeuft
  assert.equal(a.log.pruefungen.length, 1);
  // Das Ergebnis kommt 20 ms nach einem Tick: ein Tick 980 ms spaeter lag innerhalb des Spiels, darf aber noch nicht pruefen.
  a.w.t += 20;
  const tFehler = a.w.t;
  a.waechter.ergebnis(c, a.log.pruefungen[0].marke, 'fehler');
  const vor = a.log.pruefungen.length;
  let tNeu = null;
  for (let k = 1; k <= 8 && tNeu === null; k++) {
    a.w.t = tFehler - 20 + 250 * k;
    for (const i of a.w.intervalle) if (i.aktiv) i.fn();
    a.w.t += 16;
    a.frame();
    if (a.log.pruefungen.length > vor) tNeu = a.w.t - tFehler;
  }
  assert.ok(tNeu !== null && tNeu >= 1000, 'neue Pruefung fruehestens nach 1000 ms: ' + tNeu);
  assert.ok(LEINWAND_TAKT_SPIEL_MS < LEINWAND_BEOBACHTUNG_MS - LEINWAND_PROBE_MS, 'das Spiel laesst keinen Tick doppelt dran');
});

// ---------- R6-B-S: eine Leinwand ausserhalb gilt ab dem naechsten Tick als "war nicht sichtbar" ----------

// Eine stehende freie Leinwand, sichtbar beobachtet (zwei Proben), dann weggerollt; `ticks` Takte ausserhalb, dabei aendert sich ihr Inhalt.
function weggerollt(a, c, ticks, neuesBild) {
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.schritt(500);
  a.schritt(500);
  a.sichtbar.add('nie:' + c.name);
  a.waechter.sichtWechsel();
  for (let i = 0; i < ticks; i++) a.schritt(250);
  if (neuesBild !== undefined) a.stich.set(c, bild(neuesBild));
}

test('R6-B-S (a): nach dem Wegrollen und einem Tick fordert das Hinrollen genau einen Durchgang an, die Leinwand wird sofort beprobt und vorlaeufig verdeckt', () => {
  const a = aufbau();
  const c = a.el('c1');
  weggerollt(a, c, 0);
  a.stich.set(c, bild(2));
  a.schritt(500); // ein Tick ausserhalb
  const vor = a.waechter.proben;
  assert.equal(a.w.rafs.length, 0);
  a.sichtbar.delete('nie:c1');
  a.waechter.sichtWechsel();
  assert.equal(a.w.rafs.length, 1, 'genau ein Durchgang angefordert');
  a.frame();
  assert.equal(a.waechter.proben, vor + 1, 'genau diese Leinwand beprobt');
  assert.deepEqual(a.log.verdeckt, ['c1'], 'sofort vorlaeufig verdeckt (Ruhe ueber 2 s)');
  assert.equal(a.log.pruefungen.length, 1, 'eine Pruefung gestartet');
});

test('R6-B-S (b): dasselbe ohne Aenderung ausserhalb: eine Probe, nichts verdeckt, keine Pruefung', () => {
  const a = aufbau();
  const c = a.el('c1');
  weggerollt(a, c, 1);
  const vor = a.waechter.proben;
  a.sichtbar.delete('nie:c1');
  a.waechter.sichtWechsel();
  assert.equal(a.w.rafs.length, 1);
  a.frame();
  assert.equal(a.waechter.proben, vor + 1);
  assert.deepEqual(a.log.verdeckt, []);
  assert.equal(a.log.pruefungen.length, 0);
});

test('R6-B-S (c): Wegrollen und Zurueck ohne Tick dazwischen: wie durchgehend sichtbar (Restfenster bis zum Takt, hier 500 ms nach der letzten Probe)', () => {
  const a = aufbau();
  const c = a.el('c1');
  a.stich.set(c, bild(1));
  a.waechter.beobachte(c, 'frei', bild(1));
  a.schritt(500);
  a.schritt(500);
  a.stich.set(c, bild(2));
  a.sichtbar.add('nie:c1');
  a.sichtbar.delete('nie:c1'); // weg und zurueck, kein Tick dazwischen
  a.waechter.sichtWechsel();
  assert.equal(a.w.rafs.length, 0, 'kein Durchgang angefordert');
  const p0 = a.waechter.proben;
  a.schritt(250);
  assert.equal(a.waechter.proben - p0, 0, 'nach 250 ms noch keine Probe (Takt)');
  a.schritt(250);
  assert.equal(a.waechter.proben - p0, 1, 'nach 500 ms die Probe nach Takt');
  assert.deepEqual(a.log.verdeckt, ['c1']);
});

test('R6-B-S (d): ausserhalb bleibt die Zahl der Proben ueber viele Ticks gleich (die neue Regel beprobt nie)', () => {
  const a = aufbau();
  const c = a.el('c1');
  weggerollt(a, c, 0, 2);
  const vor = a.waechter.proben;
  for (let i = 0; i < 40; i++) a.schritt(250);
  assert.equal(a.waechter.proben, vor);
  assert.deepEqual(a.log.verdeckt, []);
  assert.equal(a.log.pruefungen.length, 0);
});

// ---------- Regel R6-B-L: Takt laufender Leinwaende gegen das Raster des Zeitgebers ----------

// Wie im Browser: der Zeitgeber tickt alle LEINWAND_PROBE_MS, das Bild (rAF und Rueckruf nach dem Layout) folgt `verzug` ms spaeter. Der Inhalt
// aendert sich in jedem Bild, jede Pruefung antwortet sofort sauber. `zeiten` haelt fest, wann eine Stichprobe gelesen wurde.
function rasterLauf(verzug, opt = {}) {
  const a = aufbau(opt);
  const c = a.el('c1');
  a.waechter.beobachte(c, 'frei', bild(0));
  let n = 0;
  let beantwortet = 0;
  const zeiten = [];
  const lage = { steht: false }; // steht: der Inhalt aendert sich nicht mehr
  const tick = () => {
    a.w.t += LEINWAND_PROBE_MS - verzug;
    for (const i of a.w.intervalle) if (i.aktiv) i.fn();
    a.w.t += verzug;
    if (!lage.steht) a.stich.set(c, bild(++n));
    const vor = a.waechter.proben;
    a.frame();
    if (a.waechter.proben > vor) zeiten.push(a.w.t);
    while (beantwortet < a.log.pruefungen.length) {
      const p = a.log.pruefungen[beantwortet++];
      a.waechter.ergebnis(p.e, p.marke, 'sauber');
    }
  };
  const bisLaufend = () => {
    for (let i = 0; i < 40 && a.waechter.laufendZahl < 1; i++) tick();
    assert.equal(a.waechter.laufendZahl, 1, 'Vorbedingung: die Leinwand ist laufend');
    tick();
    zeiten.length = 0;
  };
  return { a, c, tick, zeiten, bisLaufend, lage };
}
const abstaendeVon = (zeiten) => zeiten.slice(1).map((t, i) => t - zeiten[i]);
const TAKT_TEST_MS = 1000; // taktMs des Aufbaus

test('R6-B-L: Stichprobe einer laufenden Leinwand etwas nach dem Tick (0, 12 und 50 ms): Abstand taktMs minus Vorhalt, nie ein ganzer Schritt mehr', () => {
  for (const verzug of [12, 50, 0]) {
    const r = rasterLauf(verzug);
    r.bisLaufend();
    for (let i = 0; i < 48; i++) r.tick();
    const ab = abstaendeVon(r.zeiten);
    assert.ok(ab.length >= 8, `Verzug ${verzug}: genug Stichproben gezaehlt (${ab.length})`);
    assert.ok(Math.max(...ab) <= TAKT_TEST_MS, `Verzug ${verzug}: kein Abstand ueber dem Takt (Werte ${ab.join(', ')})`);
    assert.equal(typeof LW.LEINWAND_LAUFEND_VORHALT_MS, 'number', 'LEINWAND_LAUFEND_VORHALT_MS ist eine Zahl');
    assert.equal(LW.LEINWAND_LAUFEND_VORHALT_MS, LEINWAND_PROBE_MS, 'der Vorhalt ist ein Schritt des Zeitgebers');
    const soll = TAKT_TEST_MS - LEINWAND_PROBE_MS;
    assert.deepEqual([...new Set(ab)], [soll], `Verzug ${verzug}: jeder Abstand ist ${soll} ms (Werte ${ab.join(', ')})`);
  }
});

test('R6-B-L: Verzug ueber dem Spiel (100 ms): der Abstand faellt auf den Takt zurueck, nie darueber', () => {
  const r = rasterLauf(100);
  r.bisLaufend();
  for (let i = 0; i < 48; i++) r.tick();
  const ab = abstaendeVon(r.zeiten);
  assert.ok(ab.length >= 8, `genug Stichproben gezaehlt (${ab.length})`);
  assert.ok(Math.max(...ab) <= TAKT_TEST_MS, `kein Abstand ueber dem Takt (Werte ${ab.join(', ')})`);
});

test('R6-B-L Regel 4: liest die Stichprobe im Spiel vor dem Takt leer, kommt die naechste im naechsten Bild (nicht erst beim naechsten Tick)', () => {
  const r = rasterLauf(12);
  r.bisLaufend();
  while (r.zeiten.length < 1) r.tick();
  const s = r.zeiten.at(-1);
  r.tick();
  r.tick();
  assert.equal(r.zeiten.at(-1), s, 'Vorbedingung: vor dem Takt keine Stichprobe');
  const a = r.a;
  // Dritter Tick, das Bild folgt diesmal ohne Verzug: 12 ms vor dem Takt, innerhalb des Spiels.
  a.w.t += LEINWAND_PROBE_MS - 12;
  for (const i of a.w.intervalle) if (i.aktiv) i.fn();
  assert.equal(a.w.t, s + TAKT_TEST_MS - LEINWAND_PROBE_MS - 12, 'Vorbedingung: 12 ms vor dem Takt');
  a.stich.set(r.c, LEER);
  let vor = a.waechter.proben;
  a.frame();
  assert.equal(a.waechter.proben, vor + 1, 'Vorbedingung: im Spiel vor dem Takt wird beprobt (leer gelesen)');
  a.w.t += 16;
  a.stich.set(r.c, bild(9999));
  vor = a.waechter.proben;
  a.frame();
  assert.equal(a.waechter.proben, vor + 1, 'nach leerem Lesen im Spiel vor dem Takt: im naechsten Bild wieder beprobt');
});

// Die Frist selbst haelt `nichtVor` (faellig und brauchtJedesBild steigen vorher aus); `taktSpiel = 0` an der Wartestelle ist der zweite Riegel.
test('R6-B-L: an der Frist des Budgets wartet die laufende Leinwand die ganze Wartezeit (das Spiel verkuerzt sie nicht)', () => {
  const budget = new Budget(4);
  const r = rasterLauf(0, { budget });
  r.bisLaufend();
  while (r.zeiten.length < 2) r.tick();
  const letzte = r.zeiten.at(-1);
  const abstand = r.zeiten[1] - r.zeiten[0];
  // Die naechste Stichprobe kommt bei letzte + abstand; dort soll das Budget noch 300 ms gesperrt sein.
  for (let i = 0; i < 4; i++) budget.nimm(letzte + abstand - 700);
  const pruefungen = () => r.a.log.pruefungen.length;
  while (r.zeiten.at(-1) === letzte) r.tick();
  const t0 = r.zeiten.at(-1);
  assert.equal(t0, letzte + abstand, 'Vorbedingung: die Stichprobe kam im gewohnten Abstand');
  const vor = pruefungen();
  const probenVor = r.a.waechter.proben;
  r.tick(); // 250 ms spaeter: 50 ms vor der Frist, innerhalb des Spiels von 60 ms
  assert.equal(r.a.w.t, t0 + LEINWAND_PROBE_MS);
  assert.equal(pruefungen(), vor, '50 ms vor der Frist des Budgets beginnt keine Pruefung');
  assert.equal(r.a.waechter.proben, probenVor, '50 ms vor der Frist wird nicht beprobt');
  r.tick(); // 500 ms spaeter: die Frist ist vorbei
  assert.equal(pruefungen(), vor + 1, 'nach der Frist beginnt die Pruefung');
});

test('laufende freie Leinwand wartet mit neuem Inhalt auf das Budget, danach bleibt das Bild stehen: der Inhalt wird trotzdem geprueft (nie ruhig ohne Pruefung)', () => {
  const budget = new Budget(4);
  const r = rasterLauf(0, { budget });
  r.bisLaufend();
  while (r.zeiten.length < 2) r.tick();
  const letzte = r.zeiten.at(-1);
  const abstand = r.zeiten[1] - r.zeiten[0];
  for (let i = 0; i < 4; i++) budget.nimm(letzte + abstand - 700); // bei der naechsten Stichprobe ist das Budget noch 300 ms gesperrt
  const pruefungen = () => r.a.log.pruefungen.length;
  const vor = pruefungen();
  while (r.zeiten.at(-1) === letzte) r.tick();
  assert.equal(pruefungen(), vor, 'Vorbedingung: die Stichprobe mit neuem Inhalt wartet auf das Budget');
  assert.deepEqual(r.a.log.urteile.filter((x) => x[1] === 'verdeckt'), [], 'Vorbedingung: die Leinwand ist frei');
  r.lage.steht = true; // das neue Bild bleibt stehen: jede weitere Stichprobe ist gleich
  for (let i = 0; i < 12; i++) r.tick();
  assert.ok(pruefungen() > vor, 'der wartende Inhalt wird geprueft, sobald das Budget frei ist');
});
