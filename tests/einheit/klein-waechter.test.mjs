// Einheitstests ohne Browser: Klein-Waechter (src/schleier/klein-waechter.ts, Regel R6-A) mit Attrappen fuer Beobachter, Wecker und Zeitgeber,
// dazu der wahlfreie Rueckruf `beiAnlass` des Lageweckers (src/schleier/lagewecker.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KLEIN_JE_BILD_MAX, KLEIN_NETZ_MS, KleinWaechter, nochKleinNach } from '../../src/schleier/klein-waechter.ts';
import { Lagewecker } from '../../src/schleier/lagewecker.ts';

// ---------- nochKleinNach ----------

test('nochKleinNach: Tabelle (Eigengroesse, Rechteck, Grenze 32)', () => {
  const G = 32;
  const faelle = [
    ['Eigengroesse 24x24, Rechteck 800x800: klein', 24, 24, 800, 800, true],
    ['Eigengroesse 640x360, Rechteck 20x20: klein', 640, 360, 20, 20, true],
    ['Eigengroesse 640x360, Rechteck 640x360: gewachsen', 640, 360, 640, 360, false],
    ['Eigengroesse 640x360, Rechteck 0x0: klein (nichts dargestellt)', 640, 360, 0, 0, true],
    ['Eigengroesse 0, Rechteck 640x360: gewachsen', 0, 0, 640, 360, false],
    ['Rechteck 31x400: gewachsen (nur eine kleine Kante reicht nicht)', 0, 0, 31, 400, false],
    ['Rechteck 400x31: gewachsen', 0, 0, 400, 31, false],
    ['Rechteck genau 32x32: gewachsen', 0, 0, 32, 32, false],
    ['Rechteck 31,9x31,9: klein', 0, 0, 31.9, 31.9, true],
    ['Eigengroesse 0, Rechteck 0x0: klein', 0, 0, 0, 0, true],
    ['Eigengroesse 16x640 (eine Kante gross), Rechteck 640x360: gewachsen', 16, 640, 640, 360, false],
    ['Eigengroesse 31x31, Rechteck 640x360: klein', 31, 31, 640, 360, true],
    ['Rechteck 0x100 (eine Kante 0): klein, nichts dargestellt', 0, 0, 0, 100, true],
    ['Rechteck 0,4x100 (unter einem halben Bildpunkt): klein', 0, 0, 0.4, 100, true],
    ['Rechteck 1x400: gewachsen', 0, 0, 1, 400, false],
    ['Rechteck 31x400: gewachsen', 0, 0, 31, 400, false],
    ['Eigengroesse 640x360, Rechteck 0,4x100: klein', 640, 360, 0.4, 100, true],
  ];
  for (const [name, eb, eh, rb, rh, erwartet] of faelle) assert.equal(nochKleinNach(eb, eh, rb, rh, G), erwartet, name);
});

// Folgerung gegen die Schleife: jeder Weg in urteilFreiKlein (Kleinregel der Erstbewertung wahr oder Groesse unter 1 Bildpunkt nach Runden, wie
// bildMass in schleier.ts) ergibt unmittelbar danach nochKleinNach wahr.
test('nochKleinNach: wo die Kleinregel der Erstbewertung oder bildMass unter 1 gilt, ist das Element auch nach dem Waechter klein (Raster)', () => {
  const G = 32;
  const werte = [0, 0.2, 0.4, 0.49, 0.5, 0.6, 0.99, 1, 1.5, 16, 31, 31.9, 32, 33, 100, 400, 640, 800];
  const istKlein = (eb, eh, rb, rh) => (eb > 0 && eh > 0 && eb < G && eh < G) || (rb > 0 && rh > 0 && rb < G && rh < G);
  const bildMassUnter1 = (eb, eh, rb, rh) => {
    const [b, h] = eb > 0 && eh > 0 ? [eb, eh] : [Math.round(rb), Math.round(rh)];
    return b < 1 || h < 1;
  };
  let geprueft = 0;
  for (const eb of werte) for (const eh of werte) for (const rb of werte) for (const rh of werte) {
    if (istKlein(eb, eh, rb, rh) || (!(eb > 0 && eh > 0) && bildMassUnter1(eb, eh, rb, rh))) {
      geprueft++;
      assert.equal(nochKleinNach(eb, eh, rb, rh, G), true, `Eigen ${eb}x${eh}, Rechteck ${rb}x${rh}`);
    }
  }
  assert.ok(geprueft > 1000);
});

// ---------- Attrappen ----------

function umgebung() {
  const u = {
    beobachter: null,
    beobachterZahl: 0,
    intervalle: [],
    verborgenWert: false,
    wecker: { abos: [], meldungen: 0, abmeldungen: 0 },
    wurzelnVon: () => [],
    ankerEl: null,
    beobachter_: (fn) => {
      const b = {
        fn,
        beobachtet: new Set(),
        getrennt: false,
        beobachtungen: 0,
        observe(el) {
          this.beobachtet.add(el);
          this.beobachtungen++;
        },
        unobserve(el) {
          this.beobachtet.delete(el);
        },
        disconnect() {
          this.getrennt = true;
          this.beobachtet.clear();
        },
      };
      u.beobachter = b;
      u.beobachterZahl++;
      return b;
    },
    intervall: (fn, ms) => {
      const t = { fn, ms, aktiv: true };
      u.intervalle.push(t);
      return () => (t.aktiv = false);
    },
    verborgen: () => u.verborgenWert,
    rafs: [],
    rafAbgebrochen: 0,
    // Ein Bild: die angeforderten rAF-Rueckrufe laufen (der Beobachter liefert danach, siehe `liefere`).
    bildLaeuft: () => {
      const q = u.rafs.splice(0);
      for (const f of q) if (f) f();
    },
    weckerAnschluss: {
      melde: (a, wurzeln = []) => {
        const e = { a, wurzeln, aktiv: true };
        u.wecker.abos.push(e);
        u.wecker.meldungen++;
        return () => {
          if (e.aktiv) u.wecker.abmeldungen++;
          e.aktiv = false;
        };
      },
    },
    aktiveAbos: () => u.wecker.abos.filter((e) => e.aktiv),
    aktiveIntervalle: () => u.intervalle.filter((t) => t.aktiv),
  };
  return {
    ...u,
    // Die Umgebung, wie der Waechter sie erwartet.
    env: {
      beobachter: (fn) => u.beobachter_(fn),
      intervall: u.intervall,
      verborgen: u.verborgen,
      wecker: () => u.weckerAnschluss,
      wurzeln: (el) => u.wurzelnVon(el),
      anker: () => u.ankerEl,
      bild: (fn) => {
        u.rafs.push(fn);
        return u.rafs.length;
      },
      bildAb: (h) => {
        u.rafs[h - 1] = null;
        u.rafAbgebrochen++;
      },
    },
    roh: u,
  };
}

function aufbau() {
  const g = umgebung();
  const kleinMenge = new Set(); // Elemente, die noch klein sind
  const gewachsenListe = [];
  const prueft = [];
  let durchgaenge = 0;
  const zahlen = [];
  const haken = {
    nochKlein: (el) => {
      prueft.push(el);
      return kleinMenge.has(el);
    },
    gewachsen: (el) => {
      gewachsenListe.push(el);
      w.vergiss(el); // wie schleier.ts: das verworfene Urteil meldet ab
    },
    lebt: () => true,
    beiZahl: (n) => zahlen.push(n),
    beiDurchgang: () => durchgaenge++,
  };
  const w = new KleinWaechter(g.env, haken);
  const el = (name = 'e') => {
    const e = { name, isConnected: true };
    kleinMenge.add(e);
    return e;
  };
  return { g, w, kleinMenge, gewachsenListe, prueft, zahlen, el, durchgaenge: () => durchgaenge };
}

// ---------- Waechter ----------

test('Anmelden beobachtet das Element, startet Beobachter, Netz und Wecker; mehrfaches Anmelden ist unschaedlich', () => {
  const { g, w, el, zahlen } = aufbau();
  const a = el();
  assert.equal(g.roh.beobachterZahl, 0, 'ohne angemeldete Elemente nichts');
  w.melde(a);
  w.melde(a);
  assert.equal(w.beobachtet, 1);
  assert.equal(g.roh.beobachter.beobachtet.has(a), false, 'observe erst im naechsten rAF');
  g.roh.bildLaeuft();
  assert.equal(g.roh.beobachter.beobachtet.has(a), true);
  assert.equal(g.roh.beobachter.beobachtungen, 1);
  assert.equal(g.aktiveIntervalle().length, 1);
  assert.equal(g.aktiveIntervalle()[0].ms, KLEIN_NETZ_MS);
  assert.equal(g.aktiveAbos().length, 1);
  assert.deepEqual(zahlen, [1]);
  const b = el('b');
  w.melde(b);
  assert.equal(g.roh.beobachterZahl, 1, 'ein gemeinsamer Beobachter');
  assert.equal(g.aktiveIntervalle().length, 1);
  assert.equal(g.aktiveAbos().length, 1, 'ein Abonnement am Wecker');
  assert.deepEqual(zahlen, [1, 2]);
});

test('Rueckruf des Beobachters: gewachsenes Element ruft gewachsen genau einmal, kleine bleiben', () => {
  const { g, w, el, kleinMenge, gewachsenListe } = aufbau();
  const a = el('a');
  const b = el('b');
  w.melde(a);
  w.melde(b);
  g.roh.beobachter.fn();
  assert.equal(gewachsenListe.length, 0, 'beide klein: nichts');
  kleinMenge.delete(a);
  g.roh.beobachter.fn();
  assert.deepEqual(gewachsenListe, [a]);
  g.roh.beobachter.fn();
  assert.deepEqual(gewachsenListe, [a], 'danach nicht noch einmal');
  assert.equal(w.hat(a), false);
  assert.equal(w.hat(b), true);
});

test('nach vergiss kein Rueckruf mehr; das letzte vergiss raeumt alles', () => {
  const { g, w, el, kleinMenge, gewachsenListe, zahlen } = aufbau();
  const a = el('a');
  w.melde(a);
  const beob = g.roh.beobachter;
  w.vergiss(a);
  assert.equal(beob.getrennt, true);
  assert.equal(g.aktiveIntervalle().length, 0, 'Netz gestoppt');
  assert.equal(g.aktiveAbos().length, 0, 'Wecker abgemeldet');
  kleinMenge.delete(a);
  beob.fn();
  g.intervalle[0].fn();
  assert.equal(gewachsenListe.length, 0);
  assert.equal(zahlen.at(-1), 0);
  // Neues Anmelden startet neu.
  const b = el('b');
  w.melde(b);
  assert.equal(g.roh.beobachterZahl, 2);
  assert.equal(g.aktiveIntervalle().length, 1);
  assert.equal(g.aktiveAbos().length, 1);
});

test('vergiss eines von zwei Elementen laesst Beobachter, Netz und Wecker stehen', () => {
  const { g, w, el } = aufbau();
  const a = el('a');
  const b = el('b');
  w.melde(a);
  w.melde(b);
  g.roh.bildLaeuft();
  w.vergiss(a);
  assert.equal(g.roh.beobachter.getrennt, false);
  assert.equal(g.roh.beobachter.beobachtet.has(a), false);
  assert.equal(g.roh.beobachter.beobachtet.has(b), true);
  assert.equal(g.aktiveIntervalle().length, 1);
  assert.equal(g.aktiveAbos().length, 1);
  w.vergiss({}); // unbekanntes Element: nichts
  assert.equal(w.beobachtet, 1);
});

test('Netz: nur mit angemeldeten Elementen, alle KLEIN_NETZ_MS, nur bei sichtbarem Dokument', () => {
  const { g, w, el, kleinMenge, gewachsenListe, durchgaenge } = aufbau();
  assert.equal(g.aktiveIntervalle().length, 0);
  const a = el('a');
  w.melde(a);
  const netz = g.aktiveIntervalle()[0];
  g.roh.verborgenWert = true;
  kleinMenge.delete(a);
  netz.fn();
  assert.equal(gewachsenListe.length, 0, 'verborgen: kein Durchgang');
  assert.equal(durchgaenge(), 0);
  g.roh.verborgenWert = false;
  netz.fn();
  assert.deepEqual(gewachsenListe, [a], 'sichtbar: das Netz faengt das gewachsene Element');
  assert.equal(durchgaenge(), 1);
  assert.equal(g.aktiveIntervalle().length, 0, 'ohne Elemente stoppt das Netz');
});

test('Wecker: jeBild holt einen Rueckruf nach dem Layout (unobserve und observe), geprueft wird im Rueckruf, hoechstens eine Anforderung je Bild', () => {
  const { g, w, el, kleinMenge, gewachsenListe, durchgaenge } = aufbau();
  const a = el('a');
  w.melde(a);
  g.roh.bildLaeuft();
  const beob = g.roh.beobachter;
  const abo = g.aktiveAbos()[0].a;
  assert.equal(beob.beobachtungen, 1);
  abo.jeBild();
  assert.equal(beob.beobachtungen, 2, 'observe erneut angefordert');
  assert.equal(durchgaenge(), 0, 'im rAF selbst wird nicht gemessen');
  abo.jeBild();
  assert.equal(beob.beobachtungen, 2, 'Sperre: nicht mehrfach im selben Bild');
  abo.beiAnlass(false);
  assert.equal(beob.beobachtungen, 2, 'beiAnlass beobachtet nie neu');
  assert.equal(durchgaenge(), 0, 'im Bildtakt (nach jeBild) tut beiAnlass(false) nichts');
  kleinMenge.delete(a);
  beob.fn(); // Rueckruf nach dem Layout
  assert.deepEqual(gewachsenListe, [a]);
  assert.equal(durchgaenge(), 1);
});

test('Wecker: beiAnlass(true) prueft synchron und beobachtet nichts neu; weitere beiAnlass(false) pruefen bis zum ersten Bild synchron, danach tut beiAnlass(false) nichts', () => {
  const { g, w, el, kleinMenge, gewachsenListe, durchgaenge } = aufbau();
  const a = el('a');
  w.melde(a);
  g.roh.bildLaeuft();
  const beob = g.roh.beobachter;
  const abo = g.aktiveAbos()[0].a;
  abo.beiAnlass(true);
  assert.equal(durchgaenge(), 1, 'synchroner Durchgang');
  assert.equal(beob.beobachtungen, 1, 'kein unobserve und observe');
  abo.beiAnlass(false);
  assert.equal(durchgaenge(), 2, 'noch kein Bild gehabt: weiter synchron');
  kleinMenge.delete(a);
  abo.beiAnlass(false);
  assert.deepEqual(gewachsenListe, [a], 'ein Wachstum vor dem ersten Bild steht nicht offen');
  assert.equal(beob.beobachtungen, 1);
});

test('Wecker: nach dem ersten Bild tut beiAnlass(false) nichts, beiAnlass(true) (Wecker schlief) oeffnet den synchronen Weg wieder', () => {
  const { g, w, el, durchgaenge } = aufbau();
  const a = el('a');
  w.melde(a);
  const abo = g.aktiveAbos()[0].a;
  abo.jeBild();
  abo.beiAnlass(false);
  abo.beiAnlass(false);
  assert.equal(durchgaenge(), 0);
  abo.beiAnlass(true);
  assert.equal(durchgaenge(), 1);
  abo.beiAnlass(false);
  assert.equal(durchgaenge(), 2);
  abo.jeBild();
  abo.beiAnlass(false);
  assert.equal(durchgaenge(), 2);
});

test('Wecker: ein nie gekommener Rueckruf (Element ohne Kasten, kein Anker) wird im uebernaechsten Bild direkt geprueft', () => {
  const { g, w, el, kleinMenge, gewachsenListe } = aufbau();
  const a = el('a');
  w.melde(a);
  g.roh.bildLaeuft();
  const beob = g.roh.beobachter;
  const abo = g.aktiveAbos()[0].a;
  abo.jeBild();
  assert.equal(beob.beobachtungen, 2);
  kleinMenge.delete(a);
  abo.jeBild(); // Anforderung steht noch, der Rueckruf kommt in diesem Bild
  assert.equal(gewachsenListe.length, 0);
  abo.jeBild(); // veraltet: direkt pruefen
  assert.deepEqual(gewachsenListe, [a]);
});

test('Anker: der Anker wird dauerhaft mitbeobachtet, jeBild fordert ueber ihn an, auch wenn alle angemeldeten Elemente keinen Kasten haben', () => {
  const g = umgebung();
  const anker = { name: 'html', isConnected: true };
  g.roh.ankerEl = anker;
  const kleinMenge = new Set();
  const liste = [];
  const w = new KleinWaechter(g.env, { nochKlein: (e) => kleinMenge.has(e), gewachsen: (e) => (liste.push(e), w.vergiss(e)), lebt: () => true });
  const a = { name: 'a', isConnected: true };
  kleinMenge.add(a);
  w.melde(a);
  assert.equal(g.roh.beobachter.beobachtet.has(anker), false, 'Anker erst im naechsten rAF beobachtet');
  g.roh.bildLaeuft();
  const beob = g.roh.beobachter;
  assert.equal(beob.beobachtet.has(anker), true, 'Anker beobachtet');
  const unob = [];
  const alt = beob.unobserve.bind(beob);
  beob.unobserve = (e) => (unob.push(e), alt(e));
  const abo = g.aktiveAbos()[0].a;
  abo.beiAnlass(false);
  assert.deepEqual(unob, [], 'beiAnlass beobachtet nie neu');
  abo.jeBild();
  assert.deepEqual(unob, [anker], 'Anforderung ueber den Anker, nicht ueber das Element');
  assert.equal(beob.beobachtet.has(anker), true);
  assert.equal(beob.beobachtet.has(a), true);
  kleinMenge.delete(a);
  beob.fn();
  assert.deepEqual(liste, [a]);
  w.vergiss(a);
  assert.equal(beob.getrennt, true, 'ohne Elemente wird auch der Anker losgelassen');
});

test('Wecker: ohne Rueckruf des Beobachters (nicht verfuegbar) tragen Wecker und Netz allein', () => {
  const g = umgebung();
  const kleinMenge = new Set();
  const liste = [];
  const w = new KleinWaechter(
    { ...g.env, beobachter: () => null },
    { nochKlein: (e) => kleinMenge.has(e), gewachsen: (e) => (liste.push(e), w.vergiss(e)), lebt: () => true },
  );
  const a = { isConnected: true };
  kleinMenge.add(a);
  w.melde(a);
  const abo = g.aktiveAbos()[0].a;
  abo.beiAnlass(true);
  abo.jeBild();
  assert.equal(liste.length, 0);
  kleinMenge.delete(a);
  g.aktiveIntervalle()[0].fn();
  assert.deepEqual(liste, [a]);
});

test('Wecker: lebt() folgt dem Haken und den angemeldeten Elementen', () => {
  const g = umgebung();
  let lebt = true;
  const w = new KleinWaechter(g.env, { nochKlein: () => true, gewachsen: () => {}, lebt: () => lebt });
  const a = { isConnected: true };
  w.melde(a);
  const abo = g.aktiveAbos()[0].a;
  assert.equal(abo.lebt(), true);
  lebt = false;
  assert.equal(abo.lebt(), false);
});

test('Getrennte Elemente bleiben angemeldet (der Beobachter meldet das Umstecken), das Netz prueft sie weiter', () => {
  const { g, w, el, kleinMenge, gewachsenListe } = aufbau();
  const a = el('a');
  w.melde(a);
  a.isConnected = false;
  g.roh.beobachter.fn();
  assert.equal(w.hat(a), true);
  assert.equal(gewachsenListe.length, 0);
  // Keine Anforderung an ein getrenntes Element (es meldete nie).
  const abo = g.aktiveAbos()[0].a;
  const vorher = g.roh.beobachter.beobachtungen;
  abo.jeBild();
  assert.equal(g.roh.beobachter.beobachtungen, vorher);
  a.isConnected = true;
  kleinMenge.delete(a);
  g.roh.beobachter.fn();
  assert.deepEqual(gewachsenListe, [a]);
});

test('Schattenwurzeln: eine neue Wurzel meldet den Wecker neu an (erst neu, dann das alte Abonnement loesen)', () => {
  const { g, w, el } = aufbau();
  const wurzelA = { name: 'wa' };
  const wurzelB = { name: 'wb' };
  const a = el('a');
  const b = el('b');
  const c = el('c');
  g.roh.wurzelnVon = (e) => (e === a ? [wurzelA] : e === b ? [wurzelA, wurzelB] : []);
  w.melde(a);
  assert.deepEqual(g.aktiveAbos()[0].wurzeln, [wurzelA]);
  w.melde(c); // keine neue Wurzel: keine neue Anmeldung
  assert.equal(g.roh.wecker.meldungen, 1);
  w.melde(b);
  assert.equal(g.roh.wecker.meldungen, 2);
  assert.equal(g.aktiveAbos().length, 1);
  assert.deepEqual(g.aktiveAbos()[0].wurzeln, [wurzelA, wurzelB]);
});

test('stoppe raeumt alles (Beobachter getrennt, Netz aus, Wecker abgemeldet, Zahl 0), danach ist kein Rueckruf mehr wirksam', () => {
  const { g, w, el, kleinMenge, gewachsenListe, zahlen } = aufbau();
  const a = el('a');
  const b = el('b');
  w.melde(a);
  w.melde(b);
  const beob = g.roh.beobachter;
  w.stoppe();
  assert.equal(beob.getrennt, true);
  assert.equal(g.aktiveIntervalle().length, 0);
  assert.equal(g.aktiveAbos().length, 0);
  assert.equal(w.beobachtet, 0);
  assert.equal(zahlen.at(-1), 0);
  kleinMenge.clear();
  beob.fn();
  g.intervalle[0].fn();
  assert.equal(gewachsenListe.length, 0);
  w.stoppe(); // zweites stoppe ist unschaedlich
});

test('pruefe: prueft ein einzelnes angemeldetes Element (Eigengroesse eines Videos)', () => {
  const { w, el, kleinMenge, gewachsenListe, prueft } = aufbau();
  const a = el('a');
  const b = el('b');
  w.melde(a);
  w.pruefe(b); // nicht angemeldet: nichts
  assert.equal(prueft.length, 0);
  w.pruefe(a);
  assert.equal(gewachsenListe.length, 0);
  kleinMenge.delete(a);
  w.pruefe(a);
  assert.deepEqual(gewachsenListe, [a]);
});

test('ein Fehler in nochKlein stoert die anderen Elemente nicht', () => {
  const g = umgebung();
  const liste = [];
  const w = new KleinWaechter(g.env, {
    nochKlein: (e) => {
      if (e.boese) throw new Error('x');
      return false;
    },
    gewachsen: (e) => (liste.push(e), w.vergiss(e)),
    lebt: () => true,
  });
  const boese = { boese: true, isConnected: true };
  const gut = { isConnected: true };
  w.melde(boese);
  w.melde(gut);
  g.roh.beobachter.fn();
  assert.deepEqual(liste, [gut]);
});

// ---------- Lagewecker: beiAnlass ----------

function weckerUmgebung() {
  const u = {
    zeit: 0,
    rafs: new Map(),
    naechste: 1,
    verborgenWert: false,
    jetzt: () => u.zeit,
    bild: (fn) => {
      const h = u.naechste++;
      u.rafs.set(h, fn);
      return h;
    },
    bildAb: (h) => u.rafs.delete(h),
    verborgen: () => u.verborgenWert,
    animationLaeuft: () => false,
    beobachte: () => () => {},
    horche: () => () => {},
  };
  return u;
}

test('Lagewecker.beiAnlass: wahlfrei, synchron je Anlass, nach den Pruefungen abos.size und verborgen, Fehler stoeren nicht', () => {
  const u = weckerUmgebung();
  const w = new Lagewecker(u);
  const aufrufe = [];
  const a = { lebt: () => true, jeBild: () => {}, beiAnlass: () => aufrufe.push('a') };
  const ohne = { lebt: () => true, jeBild: () => {} };
  const boese = {
    lebt: () => true,
    jeBild: () => {},
    beiAnlass: () => {
      aufrufe.push('boese');
      throw new Error('x');
    },
  };
  w.anlass();
  assert.deepEqual(aufrufe, [], 'ohne Abonnenten kein Rueckruf');
  w.melde(a);
  w.melde(ohne);
  w.melde(boese);
  w.anlass();
  assert.deepEqual(aufrufe, ['a', 'boese'], 'je Anlass sofort, der Fehler eines Abonnenten stoert die anderen nicht');
  w.anlass();
  assert.equal(aufrufe.length, 4);
  u.verborgenWert = true;
  w.anlass();
  assert.equal(aufrufe.length, 4, 'verborgen: kein Anlass, kein Rueckruf');
});

test('Lagewecker.beiAnlass: bestehende Abonnenten (nur jeBild) laufen unveraendert, das Wachfenster bleibt', () => {
  const u = weckerUmgebung();
  const w = new Lagewecker(u);
  let bilder = 0;
  w.melde({ lebt: () => true, jeBild: () => bilder++ });
  w.anlass();
  assert.equal(w.wach, true);
  assert.equal(w.anlaesse, 1);
  const alle = [...u.rafs.values()];
  u.rafs.clear();
  u.zeit += 16;
  for (const f of alle) f();
  assert.equal(bilder, 1);
});

test('Lagewecker.beiAnlass: schlief ist beim ersten Anlass wahr, ein zweiter vor dem Bild falsch, nach dem Einschlafen wieder wahr', () => {
  const u = weckerUmgebung();
  const w = new Lagewecker(u);
  const schlief = [];
  w.melde({ lebt: () => true, jeBild: () => {}, beiAnlass: (s) => schlief.push(s) });
  w.anlass();
  w.anlass();
  assert.deepEqual(schlief, [true, false]);
  // Bild vor Ablauf des Fensters: der Wecker bleibt wach, ein Bild ist angefordert.
  const bild = () => {
    const alle = [...u.rafs.values()];
    u.rafs.clear();
    u.zeit += 16;
    for (const f of alle) f();
  };
  bild();
  w.anlass();
  assert.equal(schlief.at(-1), false, 'wach und im Bildtakt: ein Bild ist angefordert');
  u.zeit += 600; // Fenster abgelaufen
  bild();
  assert.equal(w.wach, false);
  w.anlass();
  assert.equal(schlief.at(-1), true, 'nach dem Einschlafen wieder wahr');
});

// ---------- Beobachtung erst im naechsten rAF (A-F6, B-F5) ----------

test('melde beobachtet nie sofort: ein rAF fuer alle neu angemeldeten Elemente und den Anker, die erste Auslieferung kommt im selben Bild', () => {
  const g = umgebung();
  const anker = { name: 'html', isConnected: true };
  g.roh.ankerEl = anker;
  const kleinMenge = new Set();
  const liste = [];
  const w = new KleinWaechter(g.env, { nochKlein: (e) => kleinMenge.has(e), gewachsen: (e) => (liste.push(e), w.vergiss(e)), lebt: () => true });
  const a = { name: 'a', isConnected: true };
  const b = { name: 'b', isConnected: true };
  kleinMenge.add(a).add(b);
  w.melde(a);
  w.melde(b);
  const beob = g.roh.beobachter;
  assert.equal(beob.beobachtungen, 0, 'im Aufruf von melde kein observe (er koennte im Rueckruf eines ResizeObserver der Seite stehen)');
  assert.equal(g.roh.rafs.length, 1, 'ein einziger rAF fuer beide Elemente');
  assert.equal(w.beobachtet, 2, 'angemeldet sind beide sofort');
  // Bild: erst die rAF-Rueckrufe (dort observe), dann das Layout, dann die Auslieferung des Beobachters, dann das Malen
  g.roh.bildLaeuft();
  assert.equal(beob.beobachtet.has(a) && beob.beobachtet.has(b) && beob.beobachtet.has(anker), true, 'beide Elemente und der Anker beobachtet');
  assert.equal(beob.beobachtungen, 3);
  // Ein Element, das zwischen Anmeldung und Bild gewachsen ist, wird in der Auslieferung desselben Bildes geprueft (vor dem Malen)
  kleinMenge.delete(a);
  beob.fn();
  assert.deepEqual(liste, [a], 'vor dem Malen verworfen');
  // ein weiteres Anmelden plant wieder genau einen rAF
  const c = { name: 'c', isConnected: true };
  kleinMenge.add(c);
  w.melde(c);
  assert.equal(g.roh.rafs.length, 1);
  assert.equal(beob.beobachtungen, 3, 'wieder nichts sofort');
});

test('vergiss vor dem rAF nimmt die Vormerkung weg (kein observe), das letzte vergiss bricht den rAF ab', () => {
  const g = umgebung();
  const w = new KleinWaechter(g.env, { nochKlein: () => true, gewachsen: () => {}, lebt: () => true });
  const a = { name: 'a', isConnected: true };
  const b = { name: 'b', isConnected: true };
  w.melde(a);
  w.melde(b);
  w.vergiss(a);
  g.roh.bildLaeuft();
  assert.equal(g.roh.beobachter.beobachtet.has(a), false, 'vergessen vor dem rAF: nie beobachtet');
  assert.equal(g.roh.beobachter.beobachtet.has(b), true);
  const c = { name: 'c', isConnected: true };
  w.melde(c);
  w.vergiss(b);
  w.vergiss(c);
  assert.equal(g.roh.rafAbgebrochen, 1, 'ohne Elemente wird der angeforderte rAF abgebrochen');
  g.roh.bildLaeuft();
  assert.equal(g.roh.beobachter.getrennt, true);
  assert.equal(g.roh.beobachter.beobachtet.has(c), false);
});

test('beiAnlass vor dem rAF prueft auch die vorgemerkten Elemente (synchron, ohne observe)', () => {
  const g = umgebung();
  const kleinMenge = new Set();
  const liste = [];
  const w = new KleinWaechter(g.env, { nochKlein: (e) => kleinMenge.has(e), gewachsen: (e) => (liste.push(e), w.vergiss(e)), lebt: () => true });
  const a = { name: 'a', isConnected: true };
  kleinMenge.add(a);
  w.melde(a);
  const abo = g.aktiveAbos()[0].a;
  kleinMenge.delete(a); // gewachsen, bevor der rAF kam
  abo.beiAnlass(true);
  assert.deepEqual(liste, [a], 'schon im Anlass geprueft, nicht erst im Bild');
  assert.equal(g.roh.beobachter.beobachtungen, 0, 'und ohne observe');
  // auch das Netz prueft vorgemerkte Elemente
  const g2 = umgebung();
  const k2 = new Set();
  const l2 = [];
  const w2 = new KleinWaechter(g2.env, { nochKlein: (e) => k2.has(e), gewachsen: (e) => (l2.push(e), w2.vergiss(e)), lebt: () => true });
  const b = { name: 'b', isConnected: true };
  k2.add(b);
  w2.melde(b);
  k2.delete(b);
  g2.aktiveIntervalle()[0].fn();
  assert.deepEqual(l2, [b]);
});

test('Frist: ohne rAF (Anforderung wirft) wird sofort beobachtet; stoppe bricht den rAF ab und ein spaeteres melde plant neu', () => {
  const g = umgebung();
  const w = new KleinWaechter({ ...g.env, bild: () => { throw new Error('kein rAF'); } }, { nochKlein: () => true, gewachsen: () => {}, lebt: () => true });
  const a = { name: 'a', isConnected: true };
  w.melde(a);
  assert.equal(g.roh.beobachter.beobachtet.has(a), true, 'ohne rAF geht es nicht anders');
  const h = umgebung();
  const v = new KleinWaechter(h.env, { nochKlein: () => true, gewachsen: () => {}, lebt: () => true });
  const b = { name: 'b', isConnected: true };
  v.melde(b);
  v.stoppe();
  assert.equal(h.roh.rafAbgebrochen, 1);
  h.roh.bildLaeuft();
  assert.equal(h.roh.beobachter.beobachtet.has(b), false, 'nach stoppe nichts mehr beobachtet');
  v.melde(b);
  assert.equal(h.roh.rafs.length, 1, 'neu geplant');
  h.roh.bildLaeuft();
  assert.equal(h.roh.beobachter.beobachtet.has(b), true);
});

test('verborgenes Dokument: der rAF kommt erst im naechsten sichtbaren Bild, bis dahin bleibt die Vormerkung stehen und das Netz ruht', () => {
  const g = umgebung();
  g.roh.verborgenWert = true;
  const w = new KleinWaechter(g.env, { nochKlein: () => true, gewachsen: () => {}, lebt: () => true });
  const a = { name: 'a', isConnected: true };
  w.melde(a);
  g.aktiveIntervalle()[0].fn();
  assert.equal(g.roh.rafs.length, 1, 'der rAF wartet (im verborgenen Dokument laeuft keiner)');
  assert.equal(g.roh.beobachter.beobachtungen, 0);
  g.roh.verborgenWert = false;
  g.roh.bildLaeuft(); // erstes sichtbares Bild
  assert.equal(g.roh.beobachter.beobachtet.has(a), true);
});

// ---------- Deckel je Bild (K1) ----------

let letzteWaechter = null;
function grossRunden() {
  return () => letzteWaechter.rundenGebaut;
}

function grossAufbau(n) {
  const g = umgebung();
  g.roh.ankerEl = { name: 'html', isConnected: true };
  const kleinMenge = new Set();
  const gepruft = [];
  const gewachsen = [];
  const w = new KleinWaechter(g.env, {
    nochKlein: (e) => (gepruft.push(e), kleinMenge.has(e)),
    gewachsen: (e) => (gewachsen.push(e), w.vergiss(e)),
    lebt: () => true,
  });
  letzteWaechter = w;
  const els = [];
  for (let i = 0; i < n; i++) {
    const e = { name: 'e' + i, isConnected: true };
    kleinMenge.add(e);
    els.push(e);
    w.melde(e);
  }
  // Ein Bild: rAF-Rueckrufe, danach die Auslieferung des Beobachters, wenn der Anker neu beobachtet wurde.
  const bild = () => {
    const b = g.roh.beobachter;
    const vor = b.beobachtungen;
    g.roh.bildLaeuft();
    if (b.beobachtungen > vor) b.fn();
  };
  // Die Bilder der Anmeldung: Beobachtung beginnt, die erste Auslieferung startet eine Runde, sie wird zu Ende gefuehrt.
  for (let i = 0; i < 6; i++) bild();
  gepruft.length = 0;
  return { g, w, els, kleinMenge, gepruft, gewachsen, bild };
}

test('Deckel: bis 400 gemeldete Elemente prueft jeder Durchgang alle, in der Reihenfolge der Anmeldung', () => {
  assert.equal(KLEIN_JE_BILD_MAX, 400);
  const { g, els, gepruft } = grossAufbau(400);
  const abo = g.aktiveAbos()[0].a;
  abo.beiAnlass(true);
  assert.deepEqual(gepruft, els, 'ein Durchgang: alle 400, gleiche Reihenfolge');
  gepruft.length = 0;
  g.aktiveIntervalle()[0].fn();
  assert.deepEqual(gepruft, els, 'auch das Netz in einem Zug');
});

test('Deckel: 1000 Elemente, nach einem Anlass drei Bilder bis jedes einmal geprueft ist, keines doppelt, reihum', () => {
  const { g, els, gepruft, bild } = grossAufbau(1000);
  const abo = g.aktiveAbos()[0].a;
  abo.beiAnlass(true); // synchroner Schritt
  assert.equal(gepruft.length, 400);
  bild();
  assert.equal(gepruft.length, 800);
  bild();
  assert.equal(gepruft.length, 1000);
  assert.equal(new Set(gepruft).size, 1000, 'keines doppelt vor Ende der Runde');
  assert.deepEqual(gepruft, els, 'reihum in der Reihenfolge der Anmeldung');
  bild();
  assert.equal(g.roh.rafs.length <= 1, true);
  // die naechste Runde setzt am Zeiger fort (nach dem zuletzt geprueften)
  gepruft.length = 0;
  abo.beiAnlass(true);
  assert.equal(gepruft[0], els[0], 'Zeiger lief ueber das Ende: von vorn');
});

test('Deckel: das Netz bei schlafendem Wecker fordert eine Runde, sie laeuft ueber drei Bildrueckrufe zu Ende, danach ist kein Rueckruf offen', () => {
  const { g, els, gepruft, bild } = grossAufbau(1000);
  g.aktiveIntervalle()[0].fn(); // Netz
  assert.equal(gepruft.length, 0, 'das Netz prueft nicht in einem Zug');
  assert.equal(g.roh.rafs.length, 1, 'ein Bildrueckruf offen');
  const staende = [];
  for (let i = 0; i < 3; i++) {
    bild();
    staende.push(gepruft.length);
  }
  assert.deepEqual(staende, [400, 800, 1000]);
  assert.deepEqual(gepruft, els);
  bild();
  assert.equal(g.roh.rafs.length, 0, 'danach kein offener Rueckruf');
  assert.equal(gepruft.length, 1000, 'und keine weitere Pruefung');
});

test('Deckel: ein Element Nummer 900 von 1000, das nur per Messwert waechst (ohne Groessen-Rueckruf), wird spaetestens im dritten Bild nach dem Anlass gemeldet', () => {
  const { g, els, kleinMenge, gewachsen, bild } = grossAufbau(1000);
  const abo = g.aktiveAbos()[0].a;
  kleinMenge.delete(els[899]);
  abo.beiAnlass(true);
  let bilder = 0;
  while (!gewachsen.length && bilder < 3) {
    bild();
    bilder++;
  }
  assert.deepEqual(gewachsen, [els[899]]);
  assert.ok(bilder <= 3);
});

test('Deckel: Abmelden und Anmelden mitten in der Runde ueberspringt keines und hungert keines aus', () => {
  const { g, w, els, gepruft, kleinMenge, bild } = grossAufbau(1000);
  g.aktiveIntervalle()[0].fn(); // Runde angefordert
  bild(); // 0 bis 399
  w.vergiss(els[500]); // abgemeldet, noch nicht dran
  w.vergiss(els[10]); // abgemeldet, schon geprueft
  const neu = { name: 'neu', isConnected: true };
  kleinMenge.add(neu);
  w.melde(neu);
  bild();
  bild();
  const erwartet = els.filter((e) => e !== els[500] && e !== els[10]);
  for (const e of erwartet) assert.ok(gepruft.includes(e), 'geprueft: ' + e.name);
  assert.ok(gepruft.includes(neu), 'das neu gemeldete Element kommt in derselben Runde dran');
  assert.equal(gepruft.includes(els[500]), false, 'abgemeldet: nicht mehr geprueft');
  assert.equal(new Set(gepruft).size, gepruft.length, 'keines doppelt');
});

test('Deckel: stoppe raeumt den offenen Bildrueckruf der Runde ab', () => {
  const { g, w, gepruft, bild } = grossAufbau(1000);
  g.aktiveIntervalle()[0].fn();
  assert.equal(g.roh.rafs.filter(Boolean).length, 1);
  const abgebrochen = g.roh.rafAbgebrochen;
  w.stoppe();
  assert.equal(g.roh.rafAbgebrochen, abgebrochen + 1);
  bild();
  assert.equal(gepruft.length, 0, 'nach stoppe wird nichts mehr geprueft');
});

test('Deckel: Rueckruf mit Ziel Nummer 900 von 1000 meldet es im selben Rueckruf (ohne Deckel) und macht danach den gedeckelten Schritt, ohne ein Element doppelt zu pruefen', () => {
  const { g, els, kleinMenge, gewachsen, gepruft } = grossAufbau(1000);
  const b = g.roh.beobachter;
  kleinMenge.delete(els[899]);
  b.fn([els[899]]);
  assert.deepEqual(gewachsen, [els[899]], 'sofort, im selben Rueckruf');
  assert.equal(gepruft.length, 401, 'das Ziel einzeln plus der gedeckelte Schritt (400)');
  gepruft.length = 0;
  b.fn([g.roh.ankerEl]);
  assert.equal(gepruft.length, 400, 'Anker: gedeckelter Schritt');
});

test('Deckel: liegt das Ziel im Bereich des Schritts, wird es in diesem Rueckruf nur einmal geprueft', () => {
  const { g, els, gepruft } = grossAufbau(1000);
  g.roh.beobachter.fn([els[5], g.roh.ankerEl]);
  assert.equal(gepruft.length, 401, 'Ziel 5 einzeln plus 400 andere aus dem Schritt');
  assert.equal(new Set(gepruft).size, gepruft.length, 'keines doppelt');
  assert.ok(gepruft.includes(els[5]));
});

test('Deckel: 300 Elemente, Rueckruf nur mit Ziel 7, Element 200 ist per Messwert gewachsen: im selben Rueckruf gemeldet (voller Durchgang wie vor dem Deckel)', () => {
  const { g, els, kleinMenge, gewachsen, gepruft } = grossAufbau(300);
  kleinMenge.delete(els[200]);
  g.roh.beobachter.fn([els[7]]);
  assert.deepEqual(gewachsen, [els[200]]);
  assert.equal(gepruft.length, 300, 'jedes Element einmal');
});

test('Deckel: zwei Anforderungen ohne Schritt dazwischen: die zweite baut die Runde nicht neu', () => {
  const { g, bild } = grossAufbau(1000);
  const netz = g.aktiveIntervalle()[0];
  const vor = g.roh.rafs.length;
  const runden = grossRunden(g);
  const r0 = runden();
  netz.fn();
  netz.fn();
  assert.equal(runden() - r0, 1, 'nur eine Runde gebaut');
  assert.ok(g.roh.rafs.length - vor <= 1, 'hoechstens ein offener Rueckruf');
  bild(); // ein Schritt
  netz.fn();
  assert.equal(runden() - r0, 2, 'nach einem Schritt baut die naechste Anforderung wieder');
});

test('Deckel: Anforderung, dann stoppe, neu melden von 1000, Anlass: prueft sofort 400', () => {
  const { g, w, els, gepruft } = grossAufbau(1000);
  g.aktiveIntervalle()[0].fn(); // Anforderung ohne Schritt
  w.stoppe();
  for (const e of els) w.melde(e);
  gepruft.length = 0;
  g.aktiveAbos()[0].a.beiAnlass(true);
  assert.equal(gepruft.length, 400);
});

test('Deckel: Anforderung ohne Schritt, Abmelden bis 300, Durchgang (alle 300), wieder 1000 melden, Anforderung: baut eine Runde', () => {
  const { g, w, els, gepruft } = grossAufbau(1000);
  g.aktiveIntervalle()[0].fn(); // Anforderung ohne Schritt
  for (const e of els.slice(300)) w.vergiss(e);
  gepruft.length = 0;
  g.aktiveIntervalle()[0].fn(); // bis 400: voller Durchgang
  assert.equal(gepruft.length, 300);
  for (const e of els.slice(300)) w.melde(e);
  const r0 = letzteWaechter.rundenGebaut;
  g.aktiveIntervalle()[0].fn();
  assert.equal(letzteWaechter.rundenGebaut - r0, 1, 'die Anforderung baut eine Runde');
});
