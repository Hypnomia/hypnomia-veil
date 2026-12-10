// Einheitstests ohne Browser: Klassen-Sucher (src/schleier/klasse.ts, Regel R6-O4) mit Attrappen fuer Elemente, Uhr, Zeitgeber, Wecker und Horcher,
// die Bremse des Netz-Durchgangs als Tabelle und der Zerleger der Hintergrund-Ebenen (src/schleier/pruefung.ts, W1: image-set, unbekannte
// Bildfunktion mit Adresse).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { KLASSE_NETZ_GRUND_MS, KLASSE_NETZ_MAX_WARTE_MS, KLASSE_NETZ_MIN_MS, KLASSE_NETZ_RUHE_MS, KLASSE_SOFORT_MAX, KLASSE_SOFORT_MAX_GLEICHZEITIG, KlassenSucher, klasseVeraltet, naechsterDurchgang, sofortErlaubt } from '../../src/schleier/klasse.ts';

// ---------- Bremse ----------

test('Sofortstart (O4-W2): zehn Wechsel hintereinander geben einem Element genau einen Sofortstart, der Rest kommt vorn in die Schlange', () => {
  // Nachbildung der Entscheidung in schleier.ts: eine alte Pruefung laeuft, jeder Wechsel fragt sofortErlaubt.
  let alteLaufen = 1;
  let hatSofort = false;
  let sofortGesamt = 0;
  let sofort = 0;
  let vorn = 0;
  for (let i = 0; i < 10; i++) {
    if (sofortErlaubt(alteLaufen, hatSofort, sofortGesamt)) {
      sofort++;
      alteLaufen++;
      hatSofort = true;
      sofortGesamt++;
    } else vorn++;
  }
  assert.equal(sofort, 1);
  assert.equal(vorn, 9);
  // Ohne laufende alte Pruefung gibt es keinen Sofortstart (die Schlange startet ohnehin).
  assert.equal(sofortErlaubt(0, false, 0), false);
});

test('Sofortstart (O4-W2): im Dokument hoechstens KLASSE_SOFORT_MAX_GLEICHZEITIG zugleich, danach vorn einreihen', () => {
  assert.equal(KLASSE_SOFORT_MAX_GLEICHZEITIG, 4);
  let gesamt = 0;
  let sofort = 0;
  for (let el = 0; el < 20; el++) {
    if (sofortErlaubt(1, false, gesamt)) {
      sofort++;
      gesamt++;
    }
  }
  assert.equal(sofort, KLASSE_SOFORT_MAX_GLEICHZEITIG);
  // Endet ein Sofortstart, wird wieder ein Platz frei.
  assert.equal(sofortErlaubt(1, false, gesamt - 1), true);
  // Dasselbe Element bekommt keinen zweiten, solange sein Sofortstart laeuft.
  assert.equal(sofortErlaubt(2, true, 1), false);
});

test('naechsterDurchgang: Ruhe, Mindestabstand, Zwanzigfaches, noch nie gelaufen', () => {
  const N = Number.NEGATIVE_INFINITY;
  assert.equal(KLASSE_NETZ_RUHE_MS, 300);
  assert.equal(KLASSE_NETZ_MIN_MS, 1000);
  const faelle = [
    ['noch nie gelaufen, Anlass eben: Ruhe 300', 1000, 1000, N, 0, 300],
    ['noch nie gelaufen, Anlass vor 300 ms: sofort', 1300, 1000, N, 0, 0],
    ['noch nie gelaufen, Anlass vor 1000 ms: sofort', 2000, 1000, N, 0, 0],
    ['Ruhe: Anlass vor 100 ms, Durchgang lange her', 5100, 5000, 0, 10, 200],
    ['Mindestabstand 1000 nach dem Ende (Dauer 10: Zwanzigfaches 200)', 1500, 0, 1000, 10, 500],
    ['Zwanzigfaches schlaegt Mindestabstand (Dauer 100: 2000)', 1500, 0, 1000, 100, 1500],
    ['Zwanzigfaches erreicht: sofort', 3000, 0, 1000, 100, 0],
    ['Dauer 0: Mindestabstand', 1200, 0, 1000, 0, 800],
    ['Anlass nach dem Ende bestimmt die Ruhe, wenn spaeter als der Abstand', 2100, 2000, 1000, 10, 200],
    ['Anlass vor dem Ende, Abstand ist massgeblich', 1100, 900, 1000, 10, 900],
    ['negative Dauer zaehlt wie 0', 1000, 0, 0, -5, 0],
  ];
  for (const [name, jetzt, anlass, ende, dauer, erwartet] of faelle) assert.equal(naechsterDurchgang(jetzt, anlass, ende, dauer), erwartet, name);
});

// ---------- Attrappen ----------

// Element mit Kindern; querySelectorAll und getElementsByTagName liefern alle Nachfahren in Dokumentreihenfolge.
function knoten(name = 'div', kinder = []) {
  const e = { localName: name, isConnected: true, parentElement: null, parentNode: null, kinder, children: kinder };
  const alle = () => kinder.flatMap((k) => [k, ...k.nachfahren()]);
  e.nachfahren = alle;
  e.querySelectorAll = () => alle();
  e.getElementsByTagName = () => alle();
  for (const k of kinder) {
    k.parentElement = e;
    k.parentNode = e;
  }
  return e;
}

function flach(n) {
  return Array.from({ length: n }, () => knoten('div'));
}

function umgebung(opt = {}) {
  const u = {
    t: 0,
    verborgenWert: false,
    liest: 0,
    kostMs: 0,
    werte: new Map(),
    ohneEigen: new Map(),
    standard: 'none',
    wurzelnListe: [],
    zeitgeber: [],
    bilder: [],
    horcher: new Map(),
    weckerAnmeldungen: [],
    weckerAbmeldungen: 0,
    abo: null,
    anlassHorcher: [],
    anlassAbmeldungen: 0,
  };
  const env = {
    jetzt: () => u.t,
    zeitgeber: (fn, ms) => {
      const eintrag = { at: u.t + ms, fn, aktiv: true };
      u.zeitgeber.push(eintrag);
      return () => {
        eintrag.aktiv = false;
      };
    },
    bild: (fn) => {
      const eintrag = { fn, aktiv: true };
      u.bilder.push(eintrag);
      return () => {
        eintrag.aktiv = false;
      };
    },
    verborgen: () => u.verborgenWert,
    lesen: (el) => {
      u.liest++;
      u.t += u.kostMs;
      return u.werte.has(el) ? u.werte.get(el) : u.standard;
    },
    wurzeln: () => u.wurzelnListe,
    horche: (wurzel, fn) => {
      u.horcher.set(wurzel, fn);
      return () => u.horcher.delete(wurzel);
    },
    horcheAnlass: (fn) => {
      u.anlassHorcher.push(fn);
      return () => {
        u.anlassAbmeldungen++;
        u.anlassHorcher = u.anlassHorcher.filter((f) => f !== fn);
      };
    },
    wecker: () =>
      opt.ohneWecker
        ? null
        : {
            melde: (a, wurzeln) => {
              u.abo = a;
              u.weckerAnmeldungen.push([...wurzeln]);
              return () => {
                u.weckerAbmeldungen++;
                if (u.abo === a) u.abo = null;
              };
            },
          },
  };
  // Zeit vorstellen: alle Zeitgeber, die bis `bis` faellig sind, in der Reihenfolge ihrer Faelligkeit ausfuehren.
  u.lauf = (bis) => {
    for (let i = 0; i < 100000; i++) {
      const dran = u.zeitgeber.filter((z) => z.aktiv && z.at <= bis).sort((a, b) => a.at - b.at)[0];
      if (!dran) break;
      dran.aktiv = false;
      u.t = Math.max(u.t, dran.at);
      dran.fn();
    }
    u.t = Math.max(u.t, bis);
  };
  u.bildLauf = () => {
    const l = u.bilder.filter((b) => b.aktiv);
    u.bilder = [];
    for (const b of l) b.fn();
  };
  return [env, u];
}

// Sucher mit Rueckrufen, die alles aufschreiben. `verfolgt`: Map Element -> { art: 'klasse'|'andere', wert }.
function sucher(opt = {}) {
  const [env, u] = umgebung(opt);
  const verfolgt = new Map();
  const log = { gefunden: [], geaendert: [], durchgaenge: [], angesehen: 0, ohneEigen: [] };
  const s = new KlassenSucher(
    {
      gefunden: (el) => log.gefunden.push(el),
      geaendert: (el, wert) => log.geaendert.push([el, wert]),
      verfolgung: (el) => (verfolgt.has(el) ? verfolgt.get(el).art : 'keine'),
      lesenOhneEigen: (el) => {
        log.ohneEigen.push(el);
        return u.ohneEigen.has(el) ? u.ohneEigen.get(el) : u.werte.get(el) ?? u.standard;
      },
      gemerkterWert: (el) => verfolgt.get(el)?.wert ?? null,
      schluessel: (wert) => (wert.includes('url(') ? wert : ''),
      lebt: () => true,
      beiAngesehen: (n) => {
        log.angesehen += n;
      },
      beiDurchgang: (ms) => log.durchgaenge.push(ms),
    },
    env,
    opt.grund ? undefined : Number.POSITIVE_INFINITY, // Grundtakt nur in den Tests, die ihn meinen
  );
  return { s, u, verfolgt, log };
}

const URL_A = 'url("https://x.test/a.jpg")';
const URL_B = 'url("https://x.test/b.jpg")';

// ---------- Sucher: finden und vergleichen ----------

test('Sucher: nicht verfolgtes Element mit pruefbarem Wert geht an gefunden, ohne Adresse nicht', () => {
  const { s, u, log } = sucher();
  const mit = knoten('div');
  const ohne = knoten('div');
  u.werte.set(mit, URL_A);
  s.planeKnoten(knoten('section', [mit, ohne]));
  u.lauf(10);
  assert.deepEqual(log.gefunden, [mit]);
  assert.equal(log.geaendert.length, 0);
});

test('Sucher: verfolgtes freies Element mit gleichem Wert: nichts, mit anderem Wert: geaendert genau einmal', () => {
  const { s, u, verfolgt, log } = sucher();
  const gleich = knoten('div');
  const anders = knoten('div');
  verfolgt.set(gleich, { art: 'klasse', wert: URL_A });
  verfolgt.set(anders, { art: 'klasse', wert: URL_A });
  u.werte.set(gleich, URL_A);
  u.werte.set(anders, URL_B);
  s.planeKnoten(knoten('section', [gleich, anders]));
  u.lauf(10);
  assert.deepEqual(log.geaendert, [[anders, URL_B]]);
  assert.equal(log.gefunden.length, 0);
  // Der Schleier merkt den neuen Wert erst bei seiner Bewertung: hier bleibt der alte gemerkt, ein zweiter Blick meldet erneut (der Schleier
  // verwirft das Urteil dabei, danach ist das Element nicht mehr 'klasse'-frei). Der Sucher selbst fuehrt keine Liste.
  s.planeKnoten(knoten('p', [anders]));
  u.lauf(20);
  assert.equal(log.geaendert.length, 2);
});

test('Sucher: ein verfolgtes Element anderer Art oder ohne freies Urteil wird nicht angesehen (Stil nicht gelesen)', () => {
  const { s, u, verfolgt, log } = sucher();
  const a = knoten('div');
  const b = knoten('div');
  verfolgt.set(a, { art: 'andere', wert: null });
  verfolgt.set(b, { art: 'andere', wert: null });
  u.werte.set(a, URL_B);
  s.planeKnoten(knoten('section', [a, b]));
  u.lauf(10);
  assert.equal(u.liest, 1, 'nur die section wurde gelesen');
  assert.equal(log.geaendert.length + log.gefunden.length, 0);
});

test('Sucher: ein nicht lesbarer Stil (null) meldet nichts', () => {
  const { s, u, verfolgt, log } = sucher();
  const a = knoten('div');
  verfolgt.set(a, { art: 'klasse', wert: URL_A });
  u.werte.set(a, null);
  s.planeKnoten(a);
  u.lauf(10);
  assert.equal(log.geaendert.length, 0);
});

test('Sucher: Elemente aus UEBERSPRINGEN werden nicht gelesen, html aber schon; getrennte Elemente nicht', () => {
  const { s, u, log } = sucher();
  const html = knoten('html');
  const img = knoten('img');
  const getrennt = knoten('div');
  getrennt.isConnected = false;
  for (const e of [html, img, getrennt]) u.werte.set(e, URL_A);
  s.planeKnoten(knoten('section', [html, img, getrennt]));
  u.lauf(10);
  assert.deepEqual(log.gefunden, [html]);
});

// ---------- Sucher: schnelle Wege ----------

test('planeKnoten: keine Grenze, alle Nachfahren kommen in die Schlange (1500 Nachfahren)', () => {
  const { s, u } = sucher();
  const wurzel = knoten('div', flach(1500));
  s.planeKnoten(wurzel);
  assert.equal(s.wartend, 1, 'nur der Knoten selbst steht in der Schlange, der Abstieg geschieht scheibenweise');
  u.lauf(10);
  assert.equal(u.liest, 1501);
  assert.equal(s.wartend, 0);
});

test('planeAttribut: bis 400 Nachfahren sofort, kein Netz-Durchgang', () => {
  const { s, u } = sucher();
  s.planeWurzel(knoten('html'));
  u.lauf(10); // Wurzel gelesen
  const vorher = u.liest;
  const el = knoten('div', flach(KLASSE_SOFORT_MAX));
  s.planeAttribut(el);
  assert.equal(s.wartend, KLASSE_SOFORT_MAX + 1);
  assert.equal(s.netzFaellig, false);
  u.lauf(20);
  assert.equal(u.liest - vorher, KLASSE_SOFORT_MAX + 1);
});

test('planeAttribut: 401 Nachfahren reihen nur das Element ein und merken den Netz-Durchgang vor', () => {
  const { s, u } = sucher();
  const el = knoten('div', flach(401));
  const wurzel = knoten('html', [el]);
  s.planeWurzel(wurzel);
  u.lauf(1);
  s.planeAttribut(el);
  assert.equal(s.wartend, 1, 'nur das Element selbst sofort');
  assert.equal(s.netzFaellig, true);
});

test('planeAttribut: Netz-Durchgang liest alle 402 Nachfahren der Wurzel', () => {
  const { s, u, log } = sucher();
  const el = knoten('div', flach(401));
  const wurzel = knoten('html', [el]);
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(10);
  const vorher = u.liest;
  u.t = 20000;
  s.planeAttribut(el);
  u.lauf(21000);
  assert.equal(log.durchgaenge.length, 1);
  assert.equal(u.liest - vorher, 1 + 402, 'das Element sofort, dann alle 402 Nachfahren der Wurzel (el und 401 Kinder) im Durchgang');
});

test('pointerover: je Bild hoechstens einmal, das letzte Ziel zaehlt; Ziel, Vorfahren und Teilbaeume bis 400', () => {
  const { s, u } = sucher();
  const kinderZiel = flach(3);
  const ziel = knoten('a', kinderZiel);
  const geschwister = flach(100);
  const mitte = knoten('div', [ziel, ...geschwister]);
  const grosse = flach(500);
  const wurzel = knoten('body', [mitte, ...grosse]);
  const ersteres = knoten('b');
  s.planeWurzel(knoten('html'));
  u.lauf(10);
  const vorher = u.liest;
  const h = u.horcher.get(null);
  assert.equal(typeof h, 'function', 'Horcher am Dokument');
  h(ersteres);
  h(ziel); // zweites Ereignis im selben Bild: nur das letzte Ziel
  assert.equal(u.bilder.filter((b) => b.aktiv).length, 1);
  u.bildLauf();
  // Kette: ziel, mitte, wurzel. Teilbaeume: ziel (3), mitte (3 + 100 + ziel = 104), wurzel hat 601 > Rest: Abbruch.
  const erwartet = new Set([ziel, ...kinderZiel, mitte, ...geschwister]);
  erwartet.add(wurzel);
  assert.equal(s.wartend, erwartet.size);
  u.lauf(30);
  assert.equal(u.liest - vorher, erwartet.size);
});

test('pointerover: kein Bild angefordert, wenn das Dokument verborgen ist; kein Ziel ohne Element', () => {
  const { s, u } = sucher();
  s.planeWurzel(knoten('html'));
  u.lauf(10);
  const h = u.horcher.get(null);
  u.verborgenWert = true;
  h(knoten('a'));
  assert.equal(u.bilder.length, 0);
  u.verborgenWert = false;
  h(null);
  assert.equal(u.bilder.length, 0);
});

test('Sucher: Wert ohne Pruefbares bei gemerktem Schluessel meldet geaendert mit leerem Schluessel', () => {
  const { s, u, verfolgt, log } = sucher();
  const el = knoten('div');
  verfolgt.set(el, { art: 'klasse', wert: URL_A });
  u.werte.set(el, 'none');
  s.planeKnoten(el);
  u.lauf(10);
  assert.deepEqual(log.geaendert, [[el, '']]);
});

test('style-Wechsel: nichts sofort eingereiht, der Netz-Durchgang ist vorgemerkt', () => {
  const { s, u, log } = sucher();
  const wurzel = knoten('html', flach(10));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1);
  const vorher = u.liest;
  assert.equal(s.netzFaellig, false);
  s.merkeNetz();
  assert.equal(s.wartend, 0);
  assert.equal(s.netzFaellig, true);
  u.lauf(u.t + 10);
  assert.equal(u.liest, vorher, 'nichts gelesen vor der Ruhe');
  assert.equal(log.durchgaenge.length, 0);
  u.lauf(u.t + 400);
  assert.equal(log.durchgaenge.length, 1);
});

// ---------- Sucher: Netz-Durchgang ----------

test('Netz: Anmeldung beim Wecker nach planeWurzel mit den Schattenwurzeln; ein Anlass loest nach der Ruhe einen Durchgang aus', () => {
  const { s, u, log } = sucher();
  const schatten = { name: 'schatten' };
  const wurzel = knoten('html', flach(10));
  u.wurzelnListe = [wurzel];
  s.merkeWurzel(schatten);
  s.planeWurzel(wurzel);
  u.lauf(1);
  assert.deepEqual(u.weckerAnmeldungen.at(-1), [schatten]);
  assert.ok(u.abo, 'angemeldet');
  assert.equal(u.abo.lebt(), true);
  u.t = 10000;
  u.abo.beiAnlass(false);
  assert.equal(log.durchgaenge.length, 0, 'nicht sofort: Ruhe');
  u.lauf(10000 + 299);
  assert.equal(log.durchgaenge.length, 0, 'noch in der Ruhe');
  u.lauf(10000 + 300);
  assert.equal(log.durchgaenge.length, 1);
  assert.equal(s.netzOffen, false);
});

test('Netz: ein spaeterer Anlass schiebt den Beginn (Ruhe ab dem letzten Anlass)', () => {
  const { s, u, log } = sucher();
  u.wurzelnListe = [knoten('html', flach(3))];
  s.planeWurzel(u.wurzelnListe[0]);
  u.lauf(1);
  u.t = 10000;
  u.abo.beiAnlass(false);
  u.lauf(10200);
  u.abo.beiAnlass(false); // Anlass bei 10200: frueheste Zeit 10500
  u.lauf(10499);
  assert.equal(log.durchgaenge.length, 0);
  u.lauf(10500);
  assert.equal(log.durchgaenge.length, 1);
});

test('Netz: Mindestabstand und Zwanzigfaches der Dauer nach dem Ende; ein Anlass waehrend des Durchgangs merkt den naechsten vor', () => {
  const { s, u, log } = sucher();
  u.kostMs = 1; // jedes gelesene Element kostet 1 ms Rechenzeit
  const wurzel = knoten('html', flach(99)); // 100 Elemente: Dauer rund 100 ms
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1000);
  const startErsterDurchgang = 20000;
  u.t = startErsterDurchgang;
  u.abo.beiAnlass(false);
  // mitten im Durchgang ein weiterer Anlass
  let laeuft = false;
  for (let t = startErsterDurchgang + 300; t < startErsterDurchgang + 600 && !laeuft; t += 1) {
    u.lauf(t);
    laeuft = s.netzOffen;
  }
  assert.equal(laeuft, true, 'Durchgang laeuft');
  u.abo.beiAnlass(false);
  u.lauf(startErsterDurchgang + 5000);
  assert.equal(log.durchgaenge.length, 2, 'der Anlass waehrend des Durchgangs hat den naechsten vorgemerkt');
  const dauer = log.durchgaenge[0];
  assert.ok(dauer >= 90 && dauer <= 130, `Dauer ${dauer}`);
  // Abstand: der zweite Durchgang begann fruehestens 20 mal Dauer nach dem Ende des ersten (mehr als der Mindestabstand 1000 ms).
});

test('Netz: zwei Durchgaenge nie zugleich, Abstand wird eingehalten', () => {
  const { s, u, log } = sucher();
  u.kostMs = 1;
  const wurzel = knoten('html', flach(199)); // 200 ms Rechenzeit, Zwanzigfaches 4000 ms
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1000);
  u.t = 30000;
  u.abo.beiAnlass(false);
  u.lauf(30000 + 300);
  // Ende des ersten Durchgangs abwarten
  for (let t = 30300; t < 31000 && log.durchgaenge.length < 1; t += 1) u.lauf(t);
  assert.equal(log.durchgaenge.length, 1);
  const ende = u.t;
  u.abo.beiAnlass(false);
  u.lauf(ende + 3900);
  assert.equal(log.durchgaenge.length, 1, 'Zwanzigfaches (4000 ms) noch nicht um');
  u.lauf(ende + 4300);
  assert.equal(log.durchgaenge.length, 2);
});

test('Netz: bei verborgenem Dokument kein Anlass und kein Durchgang; auch ein faelliger Durchgang wartet', () => {
  const { s, u, log } = sucher();
  u.wurzelnListe = [knoten('html', flach(3))];
  s.planeWurzel(u.wurzelnListe[0]);
  u.lauf(1);
  u.t = 10000;
  u.verborgenWert = true;
  u.abo.beiAnlass(false);
  u.lauf(12000);
  assert.equal(log.durchgaenge.length, 0);
  // Anlass vor dem Verbergen, Durchgang wird faellig, wenn das Dokument verborgen ist
  u.verborgenWert = false;
  u.abo.beiAnlass(false);
  u.verborgenWert = true;
  u.lauf(13000);
  assert.equal(log.durchgaenge.length, 0);
  // wieder sichtbar: der Anlass (visibilitychange) merkt den Durchgang vor
  u.verborgenWert = false;
  u.abo.beiAnlass(false);
  u.lauf(14000);
  assert.equal(log.durchgaenge.length, 1);
});

test('Netz: der Durchgang findet, was die schnellen Wege nicht sehen (neues Stylesheet: Wert eines freien Elements aendert sich)', () => {
  const { s, u, verfolgt, log } = sucher();
  const el = knoten('div');
  const wurzel = knoten('html', [knoten('body', [el])]);
  u.wurzelnListe = [wurzel];
  verfolgt.set(el, { art: 'klasse', wert: URL_A });
  u.werte.set(el, URL_A);
  s.planeWurzel(wurzel);
  u.lauf(10);
  assert.equal(log.geaendert.length, 0);
  u.werte.set(el, URL_B); // Stylesheet kam dazu: kein Mutationsereignis am Element
  u.t = 10000;
  u.abo.beiAnlass(false);
  u.lauf(11000);
  assert.deepEqual(log.geaendert, [[el, URL_B]]);
});

test('Netz: Schattenwurzel nach dem Start wird dem Wecker nachgemeldet und bekommt ihren Horcher', () => {
  const { s, u } = sucher();
  s.planeWurzel(knoten('html'));
  u.lauf(1);
  const w = { name: 'neu' };
  s.merkeWurzel(w);
  u.lauf(2);
  assert.deepEqual(u.weckerAnmeldungen.at(-1), [w]);
  assert.equal(typeof u.horcher.get(w), 'function');
  assert.ok(u.weckerAbmeldungen >= 1, 'die alte Anmeldung wurde abgemeldet');
});

test('stopp leert alles: Schlange, Zeitgeber, Horcher, Wecker; danach nimmt der Sucher nichts mehr an; erlaube holt per Durchgang nach', () => {
  const { s, u, log } = sucher();
  const wurzel = knoten('html', flach(50));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1);
  u.t = 10000;
  u.abo.beiAnlass(false);
  s.planeKnoten(knoten('div', flach(20)));
  const horcherH = u.horcher.get(null);
  horcherH(knoten('a'));
  assert.ok(s.wartend > 0);
  s.stopp();
  assert.equal(s.wartend, 0);
  assert.equal(s.netzFaellig, false);
  assert.equal(u.horcher.size, 0, 'Horcher abgemeldet');
  assert.equal(u.abo, null, 'Wecker abgemeldet');
  assert.equal(
    u.zeitgeber.filter((z) => z.aktiv).length + u.bilder.filter((b) => b.aktiv).length,
    0,
    'kein Zeitgeber und kein Bild mehr offen',
  );
  const vorher = u.liest;
  s.planeKnoten(knoten('div', flach(5)));
  s.planeAttribut(knoten('div'));
  s.planeWurzel(knoten('html'));
  u.lauf(20000);
  assert.equal(u.liest, vorher);
  assert.equal(log.durchgaenge.length, 0);
  s.erlaube();
  assert.equal(typeof u.horcher.get(null), 'function', 'Horcher wieder da');
  u.lauf(25000);
  assert.ok(u.abo, 'wieder beim Wecker');
  assert.equal(log.durchgaenge.length, 1, 'ein Durchgang holt nach');
});

test('Netz: ohne Wecker (null) laeuft der Sucher weiter, ohne Anmeldung', () => {
  const { s, u } = sucher({ ohneWecker: true });
  s.planeWurzel(knoten('html'));
  u.lauf(5);
  assert.equal(u.abo, null);
});

// ---------- Zerleger (W1) ----------

const quelle = readFileSync(new URL('../../src/schleier/pruefung.ts', import.meta.url), 'utf8');
const marke = '// ---------- Hintergrund-Ebenen ----------';
assert.ok(quelle.includes(marke), 'Abschnitt der Hintergrund-Ebenen in pruefung.ts');
globalThis.document = { baseURI: 'https://seite.test/dir/index.html' };
const zerleger = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(quelle.slice(quelle.indexOf(marke)))).toString('base64')}`);
const { analysiereEbene, hatPruefbareEbene, klasseSchluessel, urlAusEbene, zerlegeEbenen } = zerleger;

test('Zerleger: bestehendes Verhalten von zerlegeEbenen und urlAusEbene bleibt', () => {
  assert.deepEqual(zerlegeEbenen('url("a.png"), linear-gradient(red, blue)'), ['url("a.png")', 'linear-gradient(red, blue)']);
  assert.deepEqual(zerlegeEbenen('url(a,b.png)'), ['url(a,b.png)']);
  assert.equal(urlAusEbene('url("a.png")'), 'https://seite.test/dir/a.png');
  assert.equal(urlAusEbene("url('a b.png')"), 'https://seite.test/dir/a b.png'.replace(' ', '%20'));
  assert.equal(urlAusEbene('url(/x/a.png)'), 'https://seite.test/x/a.png');
  assert.equal(urlAusEbene('linear-gradient(red, blue)'), null);
  assert.equal(urlAusEbene('image-set(url(a.png) 1x)'), null);
});

test('Zerleger: url() hat genau eine Adresse, ist keine Menge und nicht unbekannt', () => {
  const i = analysiereEbene('url("https://x.test/a.png")');
  assert.deepEqual(i, { adressen: ['https://x.test/a.png'], menge: false, unbekannt: false });
});

test('Zerleger W1: image-set und -webkit-image-set (url und Zeichenkette) liefern jede Adresse der Menge', () => {
  for (const name of ['image-set', '-webkit-image-set', 'IMAGE-SET']) {
    const i = analysiereEbene(`${name}(url("a.png") 1x, url("b@2x.png") 2x)`);
    assert.deepEqual(i.adressen, ['https://seite.test/dir/a.png', 'https://seite.test/dir/b@2x.png'], name);
    assert.equal(i.menge, true);
    assert.equal(i.unbekannt, false);
  }
  const z = analysiereEbene('image-set("c.png" 1x, "d.png" 2x)');
  assert.deepEqual(z.adressen, ['https://seite.test/dir/c.png', 'https://seite.test/dir/d.png']);
  const t = analysiereEbene('image-set(url(e.avif) type("image/avif"), url(e.jpg) type("image/jpeg"))');
  assert.deepEqual(t.adressen, ['https://seite.test/dir/e.avif', 'https://seite.test/dir/e.jpg']);
  const komma = analysiereEbene('image-set(url("https://x.test/a,b.png") 1x)');
  assert.deepEqual(komma.adressen, ['https://x.test/a,b.png']);
});

test('Zerleger W1: image-set mit Verlauf ohne Adresse bleibt ohne Adresse und nicht unbekannt', () => {
  const i = analysiereEbene('image-set(linear-gradient(red, blue) 1x)');
  assert.deepEqual(i, { adressen: [], menge: true, unbekannt: false });
});

test('Zerleger W1: unbekannte Bildfunktion mit Adresse ist unbekannt (verdecken)', () => {
  for (const e of [
    'cross-fade(url(a.png) 50%, url(b.png))',
    '-webkit-cross-fade(url(a.png), url(b.png), 50%)',
    'image("a.png")',
    'image(url(a.png), red)',
    'element(url(x.svg))',
    'paint("x", url(a.png))',
  ]) {
    const i = analysiereEbene(e);
    assert.equal(i.unbekannt, true, e);
    assert.equal(i.menge, false, e);
  }
});

test('Zerleger W1: Verlaeufe und Schluesselwoerter ohne Adresse bleiben frei wie heute', () => {
  for (const e of [
    'none',
    'linear-gradient(red, blue)',
    'repeating-linear-gradient(45deg, red 0, blue 10px)',
    '-webkit-linear-gradient(top, red, blue)',
    'radial-gradient(circle at 50% 50%, red, blue)',
    'conic-gradient(from 0deg, red, blue)',
    'element(#spiegel)',
    'initial',
  ]) {
    const i = analysiereEbene(e);
    assert.deepEqual(i, { adressen: [], menge: false, unbekannt: false }, e);
  }
});

test('Zerleger W1: hatPruefbareEbene (Sucher und Bewertung): http, https, data, blob, image-set und Unbekanntes zaehlen; file und about nicht', () => {
  const ja = [
    'url("https://x.test/a.png")',
    'url("http://x.test/a.png")',
    'url("blob:https://x.test/uuid")',
    'url("data:image/png;base64,AAAA")',
    'linear-gradient(red, blue), url("https://x.test/a.png")',
    'image-set(url("https://x.test/a.png") 1x)',
    '-webkit-image-set(url("data:image/png;base64,AAAA") 1x)',
    'cross-fade(url(a.png), url(b.png))',
  ];
  for (const w of ja) assert.equal(hatPruefbareEbene(w), true, w);
  const nein = ['', 'none', 'linear-gradient(red, blue)', 'url("file:///x.png")', 'url("about:blank")', 'image-set(url("file:///x.png") 1x)', 'element(#a)'];
  for (const w of nein) assert.equal(hatPruefbareEbene(w), false, w);
});

test('Zerleger W2: data: in einem Klassen-Hintergrund zaehlt (der Sucher meldet es)', () => {
  assert.equal(hatPruefbareEbene('url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\'></svg>")'), true);
  assert.equal(hatPruefbareEbene('url(data:image/png;base64,AAAA)'), true);
});

test('klasseSchluessel: gleiche Adressen bei anderem Verlauf sind gleich; Verlaeufe und Wortloses gehen nicht ein', () => {
  const A = 'url("https://x.test/a.png")';
  assert.equal(klasseSchluessel(`${A}, linear-gradient(red, blue)`), klasseSchluessel(`${A}, linear-gradient(green, blue)`));
  assert.equal(klasseSchluessel(`linear-gradient(red, blue), ${A}`), klasseSchluessel(`${A}, radial-gradient(red, blue)`));
  assert.equal(klasseSchluessel('none'), '');
  assert.equal(klasseSchluessel(''), '');
  assert.equal(klasseSchluessel('linear-gradient(red, blue)'), '');
  assert.equal(klasseSchluessel('url("file:///x.png")'), '');
});

test('klasseSchluessel: andere Adresse, andere Reihenfolge, Adresse dazu oder weg sind ungleich', () => {
  const A = 'url("https://x.test/a.png")';
  const B = 'url("https://x.test/b.png")';
  assert.notEqual(klasseSchluessel(A), klasseSchluessel(B));
  assert.notEqual(klasseSchluessel(`${A}, ${B}`), klasseSchluessel(`${B}, ${A}`));
  assert.notEqual(klasseSchluessel(A), klasseSchluessel(`${A}, ${B}`));
  assert.notEqual(klasseSchluessel(`${A}, ${B}`), klasseSchluessel(B));
  assert.notEqual(klasseSchluessel(A), klasseSchluessel('none'));
});

test('klasseSchluessel: image-set mit anderer Menge ist ungleich, gleiche Menge gleich; unbekannte Bildfunktion hat eine Marke', () => {
  const m1 = 'image-set(url("https://x.test/a.png") 1x, url("https://x.test/b.png") 2x)';
  const m2 = 'image-set(url("https://x.test/a.png") 1x, url("https://x.test/c.png") 2x)';
  const m3 = 'image-set(url("https://x.test/a.png") 1x)';
  assert.equal(klasseSchluessel(m1), klasseSchluessel('-webkit-' + m1));
  assert.notEqual(klasseSchluessel(m1), klasseSchluessel(m2));
  assert.notEqual(klasseSchluessel(m1), klasseSchluessel(m3));
  assert.notEqual(klasseSchluessel(m3), klasseSchluessel('url("https://x.test/a.png")'), 'Menge und einzelne Adresse unterscheiden sich');
  const u1 = klasseSchluessel('cross-fade(url(a.png), url(b.png))');
  assert.notEqual(u1, '');
  assert.notEqual(u1, klasseSchluessel('none'));
});

// ---------- Nachbesserung O4-F1 bis F6 ----------

test('F1 klasseVeraltet: anderer Schluessel ist veraltet, gleicher nicht; eigener Tausch und nichts Gemerktes zaehlen nie', () => {
  assert.equal(klasseVeraltet('a', 'b', false), true);
  assert.equal(klasseVeraltet('a', 'a', false), false);
  assert.equal(klasseVeraltet('a', '', false), true, 'kein Bild mehr ist ein Wechsel');
  assert.equal(klasseVeraltet('a', 'b', true), false, 'eigener Inline-Tausch: der berechnete Wert ist unser eigener');
  assert.equal(klasseVeraltet(null, 'b', false), false, 'nichts gemerkt');
  assert.equal(klasseVeraltet('', '', false), false);
});

test('F2 naechsterDurchgang: Hoechstwartezeit bei dauernden Anlaessen, Mindestabstand geht vor', () => {
  assert.equal(KLASSE_NETZ_MAX_WARTE_MS, 2000);
  const N = Number.NEGATIVE_INFINITY;
  // aeltester Anlass vor 2000 ms, letzter eben: laeuft trotz fehlender Ruhe
  assert.equal(naechsterDurchgang(2000, 2000, N, 0, 0), 0);
  assert.equal(naechsterDurchgang(1900, 1900, N, 0, 0), 100);
  // ohne Angabe des aeltesten gilt der letzte (bisheriges Verhalten)
  assert.equal(naechsterDurchgang(1900, 1900, N, 0), 300);
  // Mindestabstand nach dem Ende geht vor: Ende 1500, Dauer 10: erst ab 2500
  assert.equal(naechsterDurchgang(2000, 2000, 1500, 10, 0), 500);
  // Zwanzigfaches geht vor: Dauer 200: ab 5500
  assert.equal(naechsterDurchgang(2000, 2000, 1500, 200, 0), 3500);
});

function dauerAnlaesse(kost, n) {
  const { s, u, log } = sucher();
  u.kostMs = kost;
  const wurzel = knoten('html', flach(n - 1));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1000);
  u.t = 50000;
  const starts = [];
  let zuvor = 0;
  for (let t = 50000; t < 60000; t += 100) {
    u.lauf(t);
    u.abo.beiAnlass(false);
    if (log.durchgaenge.length > zuvor) {
      zuvor = log.durchgaenge.length;
      starts.push(t);
    }
  }
  return { starts, log };
}

test('F2 Netz: Anlass alle 100 ms ueber 10 s ergibt Durchgaenge im Abstand von hoechstens rund 2000 ms', () => {
  const { starts, log } = dauerAnlaesse(0, 20);
  assert.ok(log.durchgaenge.length >= 3, `Durchgaenge ${log.durchgaenge.length}`);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] <= 2300, `Abstand ${starts[i] - starts[i - 1]}`);
  assert.ok(starts[0] - 50000 <= 2300, 'der erste nach hoechstens der Hoechstwartezeit');
});

test('F2 Netz: bei teurem Durchgang (200 ms) im Abstand von rund 4000 ms', () => {
  const { starts, log } = dauerAnlaesse(1, 200);
  assert.ok(log.durchgaenge.length >= 2, `Durchgaenge ${log.durchgaenge.length}`);
  for (let i = 1; i < starts.length; i++) {
    const d = starts[i] - starts[i - 1];
    assert.ok(d >= 3900 && d <= 4500, `Abstand ${d}`);
  }
});

test('F5 Anlaesse: focusin, focusout, change, hashchange merken nur den Netz-Durchgang vor; stopp meldet ab', () => {
  const { s, u, log } = sucher();
  const wurzel = knoten('html', flach(3));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1);
  assert.equal(u.anlassHorcher.length, 1, 'ein Horcher fuer die weiteren Anlaesse');
  assert.equal(s.netzFaellig, false);
  u.t = 10000;
  u.anlassHorcher[0]();
  assert.equal(s.wartend, 0, 'nichts sofort eingereiht');
  assert.equal(s.netzFaellig, true);
  u.lauf(10300);
  assert.equal(log.durchgaenge.length, 1);
  s.stopp();
  assert.equal(u.anlassHorcher.length, 0);
  assert.equal(u.anlassAbmeldungen, 1);
  s.erlaube();
  assert.equal(u.anlassHorcher.length, 1, 'nach der Pause wieder da');
});

test('F6a Abstieg: ein grosser eingefuegter Teilbaum wird in Scheiben gelesen, nie in einem Zug', () => {
  const { s, u } = sucher();
  u.kostMs = 1;
  const grosse = knoten('div', flach(3000));
  s.planeKnoten(grosse);
  u.lauf(u.t);
  assert.ok(u.liest > 0 && u.liest <= 12, `erste Scheibe las ${u.liest}`);
  u.lauf(u.t + 100000);
  assert.equal(u.liest, 3001);
});

test('F6a Abstieg: Teilbaeume unter head, script und style werden nicht betreten; Elemente aus UEBERSPRINGEN nicht gelesen', () => {
  const { s, u } = sucher();
  const kopf = knoten('head', [knoten('meta'), knoten('title')]);
  const seite = knoten('html', [kopf, knoten('body', flach(2))]);
  s.planeWurzel(knoten('x', [seite]));
  u.lauf(10);
  assert.equal(u.liest, 4, 'html, body und zwei div; head und seine Kinder nicht');
});

test('F6b klasseSchluessel: data:-Adresse geht als data#Laenge#Summe ein, gleiche Laenge mit anderem Inhalt ergibt anderen Schluessel', () => {
  const a = 'url("data:image/png;base64,AAAAAAAAAAAAAAAA")';
  const b = 'url("data:image/png;base64,AAAAAAAAAAAAAAAB")';
  const k = klasseSchluessel(a);
  assert.match(k, /^data#\d+#[0-9a-f]+$/);
  assert.equal(k, klasseSchluessel(a));
  assert.notEqual(k, klasseSchluessel(b));
  const lang = 'url("data:image/png;base64,' + 'A'.repeat(300000) + '")';
  assert.ok(klasseSchluessel(lang).length < 60, 'kurz trotz langer Adresse');
  const l2 = 'url("data:image/png;base64,' + 'A'.repeat(150000) + 'B' + 'A'.repeat(149999) + '")';
  assert.notEqual(klasseSchluessel(lang), klasseSchluessel(l2));
  assert.equal(klasseSchluessel('url("https://x.test/a.png")'), 'https://x.test/a.png', 'http bleibt in voller Laenge');
});

// ---------- Nachbesserung 2: Grundtakt (N2-1), Wert der Seite hinter eigenem Inline-Wert (N2-3) ----------

test('N2-1 naechsterDurchgang: Grundtakt ohne Anlass, Mindestabstand geht vor', () => {
  const inf = Number.POSITIVE_INFINITY;
  assert.equal(KLASSE_NETZ_GRUND_MS, 1500);
  assert.equal(naechsterDurchgang(1499, 0, 0, 0, inf), 1);
  assert.equal(naechsterDurchgang(1500, 0, 0, 0, inf), 0);
  assert.equal(naechsterDurchgang(1000, 0, 0, 0, inf), 500, 'ohne Anlass faellig nach 1500 ms');
  assert.equal(naechsterDurchgang(1500, 0, 0, 100, inf), 500, 'Dauer 100: Zwanzigfaches 2000, erst dann');
  assert.equal(naechsterDurchgang(2000, 0, 0, 100, inf), 0);
  assert.equal(naechsterDurchgang(0, 5, 0, 0, inf, Number.POSITIVE_INFINITY), Number.POSITIVE_INFINITY, 'Grundtakt aus');
});

test('N2-1 Sucher: ohne jeden Anlass laeuft ein Durchgang 1500 ms nach dem Start und dann alle 1500 ms', () => {
  const { s, u, log } = sucher({ grund: true });
  const wurzel = knoten('html', flach(5));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1499);
  assert.equal(log.durchgaenge.length, 0);
  u.lauf(1500);
  assert.equal(log.durchgaenge.length, 1);
  u.lauf(2999);
  assert.equal(log.durchgaenge.length, 1);
  u.lauf(3000);
  assert.equal(log.durchgaenge.length, 2);
});

test('N2-1 Sucher: Grundtakt findet den Wertwechsel ohne Anlass (insertRule, replaceSync, adoptedStyleSheets)', () => {
  const { s, u, verfolgt, log } = sucher({ grund: true });
  const el = knoten('div');
  const wurzel = knoten('html', [el]);
  u.wurzelnListe = [wurzel];
  verfolgt.set(el, { art: 'klasse', wert: URL_A });
  u.werte.set(el, URL_A);
  s.planeWurzel(wurzel);
  u.lauf(100);
  u.werte.set(el, URL_B);
  u.lauf(1600);
  assert.deepEqual(log.geaendert, [[el, URL_B]]);
});

test('N2-1 Sucher: mit langer Dauer (100 ms) erst nach 2000 ms; ein Anlass kuerzt den Grundtakt auf die Ruhe', () => {
  const { s, u, log } = sucher({ grund: true });
  u.kostMs = 1;
  const wurzel = knoten('html', flach(99));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.lauf(1500);
  for (let t = 1500; log.durchgaenge.length < 1 && t < 3000; t++) u.lauf(t);
  assert.equal(log.durchgaenge.length, 1);
  const ende = u.t;
  u.lauf(ende + 1900);
  assert.equal(log.durchgaenge.length, 1, 'Zwanzigfaches der Dauer (rund 2000) noch nicht um');
  u.lauf(ende + 2300);
  assert.equal(log.durchgaenge.length, 2);
  // Anlass: Frist 300 ms (Mindestabstand 2000 ab Ende des zweiten bleibt)
  const { s: s2, u: u2, log: log2 } = sucher({ grund: true });
  s2.planeWurzel(knoten('html', flach(3)));
  u2.lauf(10);
  u2.abo.beiAnlass(false);
  u2.lauf(309);
  assert.equal(log2.durchgaenge.length, 0);
  u2.lauf(310);
  assert.equal(log2.durchgaenge.length, 1, 'nach der Ruhe, nicht erst nach 1500');
});

test('N2-1 Sucher: verborgen nie (kein Grundtakt), beim Sichtbarwerden gilt der Anlass; nach Pause nie, danach wieder', () => {
  const { s, u, log } = sucher({ grund: true });
  const wurzel = knoten('html', flach(3));
  u.wurzelnListe = [wurzel];
  s.planeWurzel(wurzel);
  u.verborgenWert = true;
  u.lauf(10000);
  assert.equal(log.durchgaenge.length, 0);
  u.verborgenWert = false;
  u.abo.beiAnlass(false); // visibilitychange
  u.lauf(10300);
  assert.equal(log.durchgaenge.length, 1);
  s.stopp();
  u.lauf(30000);
  assert.equal(log.durchgaenge.length, 1, 'nach Pause nie');
  s.erlaube();
  u.lauf(31000);
  assert.equal(log.durchgaenge.length, 2);
});

test('N2-3 Sucher: ein Element mit eigenem Inline-Wert wird ueber lesenOhneEigen gelesen und bei anderem Wert der Seite gemeldet', () => {
  const { s, u, verfolgt, log } = sucher();
  const zensiert = knoten('div');
  const gleich = knoten('div');
  verfolgt.set(zensiert, { art: 'eigen', wert: URL_A });
  verfolgt.set(gleich, { art: 'eigen', wert: URL_A });
  u.werte.set(zensiert, 'url("data:unser-eigener-wert")'); // der berechnete Wert zeigt nur unseren Inline-Wert
  u.werte.set(gleich, 'url("data:unser-eigener-wert")');
  u.ohneEigen.set(zensiert, 'none'); // die Seite hat den Hintergrund weggenommen
  u.ohneEigen.set(gleich, URL_A);
  s.planeKnoten(knoten('section', [zensiert, gleich]));
  u.lauf(10);
  assert.deepEqual(log.geaendert, [[zensiert, '']], 'der Wert der Seite war leer');
  assert.equal(log.ohneEigen.length, 2);
  assert.equal(u.liest, 1, 'nur die section ueber den normalen Weg, die beiden eigenen ohne unseren Wert');
});
