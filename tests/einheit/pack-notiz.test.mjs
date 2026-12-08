// Test E2 (Demo-Bauplan 322 Abschnitt 6.2): Mias Notiz, reine Logik, Speicher-Vertrag und Waechter (N1 bis N7).
// Alle Daten in Ortszeit (new Date(JJJJ, M, T, h, m)), damit der Test in jeder Zeitzone gilt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ABSTAND_MS,
  RUNDEN,
  PACK_NOTIZ_LEER,
  vervollstaendigePackNotiz,
  notizFuer,
  nachAnzeige,
  nachNichtJetzt,
  nachShowMe,
  nachAbstellen,
  nachEinschalten,
  notizKontext,
} from '../../src/pack-notiz/logik.ts';
import { STANDARD } from '../../src/einstellungen.ts';
import { STAND_START } from '../../src/steigerung.ts';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SEITE = 7 * 24 * 60 * 60 * 1000;
const D = (monat, tag, h = 10, min = 0) => new Date(2026, monat - 1, tag, h, min);
const EINSTIEG = D(12, 1, 10, 0).getTime();

const kontext = (teil = {}) => ({ packDa: false, pause: false, ruhig: false, streng: false, einstiegZeit: EINSTIEG, zensiert: 140, ledgerSeit: 1000, ...teil });
const leer = () => ({ ...PACK_NOTIZ_LEER });
const roh = (e) => JSON.parse(JSON.stringify(e));

// Ein Besuch: fragt die Notiz, bucht die Anzeige (wie der Aufrufer in Runde C) und gibt Ergebnis und neuen Stand zurueck.
function besuch(stand, k, jetzt) {
  const e = notizFuer(stand, k, jetzt);
  return { e, stand: nachAnzeige(stand, e, k, jetzt) };
}

test('Konstanten: sieben Tage und die Rundenliste', () => {
  assert.equal(ABSTAND_MS, 604_800_000);
  assert.equal(SEITE, ABSTAND_MS);
  assert.deepEqual([...RUNDEN], [100, 300, 1000, 3000, 10000]);
});

test('Rechenbeispiel Plan 5.4: Schritt fuer Schritt', () => {
  let s = leer();
  // 05.12.: erst vier Tage seit dem Einstieg
  let r = besuch(s, kontext({ zensiert: 50 }), D(12, 5, 10, 0));
  assert.deepEqual(r.e, { zeigen: false, art: null, zahl: null });
  s = r.stand;
  assert.equal(s.letzteAnzeige, null);
  // 08.12. 10:05, Ledger 140: Runde 100
  r = besuch(s, kontext({ zensiert: 140 }), D(12, 8, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 100 });
  s = r.stand;
  assert.equal(s.letzteAnzeige, D(12, 8, 10, 5).getTime());
  assert.equal(s.runde, 100);
  // 08.12. 18:00: steht noch, wieder Runde 100, Beginn unveraendert
  r = besuch(s, kontext({ zensiert: 140 }), D(12, 8, 18, 0));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 100 });
  s = r.stand;
  assert.equal(s.letzteAnzeige, D(12, 8, 10, 5).getTime());
  // 10.12., Ledger 320: nichts
  r = besuch(s, kontext({ zensiert: 320 }), D(12, 10, 10, 0));
  assert.equal(r.e.zeigen, false);
  s = r.stand;
  // 15.12. 10:04: nichts (6 Tage 23 Stunden 59 Minuten)
  r = besuch(s, kontext({ zensiert: 320 }), D(12, 15, 10, 4));
  assert.equal(r.e.zeigen, false);
  s = r.stand;
  // 15.12. 10:06: Runde 300
  r = besuch(s, kontext({ zensiert: 320 }), D(12, 15, 10, 6));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 300 });
  s = r.stand;
  assert.equal(s.runde, 300);
  // 22.12. 10:07, Ledger 900: Wochen-Satz (keine neue Runde erreicht)
  r = besuch(s, kontext({ zensiert: 900 }), D(12, 22, 10, 7));
  assert.deepEqual(r.e, { zeigen: true, art: 'woche', zahl: null });
  s = r.stand;
  assert.equal(s.runde, 300);
  assert.equal(s.anzeigeZahl, null);
});

test('N1: mit Pack nie, in jedem sonst zeigenden Zustand (auch am Anzeigetag)', () => {
  const jetzt = D(12, 8, 10, 5);
  const k = kontext({ packDa: true });
  assert.equal(notizFuer(leer(), k, jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), kontext(), jetzt).zeigen, true);
  // am Anzeigetag, auch wenn die Anzeige offen ist
  const s = nachAnzeige(leer(), notizFuer(leer(), kontext(), jetzt), kontext(), jetzt);
  assert.equal(notizFuer(s, kontext(), D(12, 8, 18, 0)).zeigen, true);
  assert.deepEqual(notizFuer(s, k, D(12, 8, 18, 0)), { zeigen: false, art: null, zahl: null });
  // Runde und Wochen-Satz
  assert.equal(notizFuer(leer(), { ...k, zensiert: 20000 }, D(12, 20)).zeigen, false);
  assert.equal(notizFuer(leer(), { ...k, zensiert: 0 }, D(12, 20)).zeigen, false);
});

test('N2: nach Abstellen nie, nach Einschalten wieder, wenn der Abstand erfuellt ist', () => {
  const k = kontext();
  let s = besuch(leer(), k, D(12, 8, 10, 5)).stand;
  s = nachAbstellen(s);
  assert.equal(s.aus, true);
  assert.equal(notizFuer(s, k, D(12, 8, 18, 0)).zeigen, false);
  assert.equal(notizFuer(s, k, D(12, 30, 10, 0)).zeigen, false);
  assert.equal(notizFuer(s, k, new Date(2027, 5, 1, 10, 0)).zeigen, false);
  // wieder an: Abstand laeuft ab letzteAnzeige weiter
  const an = nachEinschalten(s);
  assert.equal(an.aus, false);
  assert.equal(an.letzteAnzeige, s.letzteAnzeige);
  assert.equal(notizFuer(an, k, D(12, 10, 10, 0)).zeigen, false);
  assert.equal(notizFuer(an, k, D(12, 15, 10, 6)).zeigen, true);
  // am Anzeigetag selbst bleibt die Anzeige erledigt (Abstellen ist wie "Not now")
  assert.equal(nachEinschalten(s).erledigtTag, s.anzeigeTag);
  assert.equal(notizFuer(an, k, D(12, 8, 19, 0)).zeigen, false);
});

test('N3: Pause, Calm mode und strenge Zeit je einzeln verbergen', () => {
  const jetzt = D(12, 8, 10, 5);
  assert.equal(notizFuer(leer(), kontext(), jetzt).zeigen, true);
  for (const f of ['pause', 'ruhig', 'streng']) {
    assert.deepEqual(notizFuer(leer(), kontext({ [f]: true }), jetzt), { zeigen: false, art: null, zahl: null }, f);
  }
});

test('N3: Einstieg vor 6 Tagen 23:59 nichts, genau sieben Tage zeigen; null, NaN, Zukunft nichts', () => {
  const k = (z) => kontext({ einstiegZeit: z });
  const jetzt = D(12, 8, 10, 0);
  const t = jetzt.getTime();
  assert.equal(notizFuer(leer(), k(t - SEITE + 60_000), jetzt).zeigen, false); // 6 Tage 23:59
  assert.equal(notizFuer(leer(), k(t - SEITE + 1), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(t - SEITE), jetzt).zeigen, true);
  assert.equal(notizFuer(leer(), k(null), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(Number.NaN), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(Infinity), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(0), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(-5), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k(t + 1), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), k('x'), jetzt).zeigen, false);
  // gilt auch am Anzeigetag
  const s = nachAnzeige(leer(), notizFuer(leer(), kontext(), jetzt), kontext(), jetzt);
  assert.equal(notizFuer(s, k(null), D(12, 8, 12, 0)).zeigen, false);
});

test('N4: genau 604 799 999 ms nach Beginn nichts, genau 604 800 000 ms zeigen; Uhr zurueck nichts', () => {
  const k = kontext({ zensiert: 5000 });
  const beginn = D(12, 8, 10, 5);
  const s = nachAnzeige(leer(), notizFuer(leer(), k, beginn), k, beginn);
  assert.equal(s.letzteAnzeige, beginn.getTime());
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() + SEITE - 1)).zeigen, false);
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() + SEITE)).zeigen, true);
  // Uhr zurueckgestellt: jetzt vor letzteAnzeige, anderer Tag
  assert.equal(notizFuer(s, k, D(12, 5, 10, 0)).zeigen, false);
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() - 24 * 3600_000)).zeigen, false);
  // am selben Ortstag bleibt es der Anzeigetag (Schritt 5 vor Schritt 6): die offene Anzeige steht weiter
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() - 1)).zeigen, true);
  assert.equal(notizFuer(s, k, D(11, 1, 10, 0)).zeigen, false);
});

test('N5: jede Runde hoechstens einmal, danach Wochen-Satz', () => {
  const k = kontext({ zensiert: 140 });
  let r = besuch(leer(), k, D(12, 8, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 100 });
  r = besuch(r.stand, k, D(12, 15, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'woche', zahl: null });
  r = besuch(r.stand, k, D(12, 22, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'woche', zahl: null });
});

test('N5: Sprung ueber zwei Runden nennt 1000, danach nie 100 oder 300', () => {
  let r = besuch(leer(), kontext({ zensiert: 1200 }), D(12, 8, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 1000 });
  assert.equal(r.stand.runde, 1000);
  for (let i = 1; i <= 4; i++) {
    r = besuch(r.stand, kontext({ zensiert: 1200 }), D(12, 8 + 7 * i, 10, 5));
    assert.deepEqual(r.e, { zeigen: true, art: 'woche', zahl: null }, `Woche ${i}`);
  }
});

test('N5: Ledger unter 100 gibt den Wochen-Satz, Grenzen der Runden', () => {
  const jetzt = D(12, 8, 10, 5);
  assert.deepEqual(notizFuer(leer(), kontext({ zensiert: 0 }), jetzt), { zeigen: true, art: 'woche', zahl: null });
  assert.deepEqual(notizFuer(leer(), kontext({ zensiert: 99 }), jetzt), { zeigen: true, art: 'woche', zahl: null });
  const erwartet = [[100, 100], [299, 100], [300, 300], [999, 300], [1000, 1000], [2999, 1000], [3000, 3000], [9999, 3000], [10000, 10000], [250000, 10000]];
  for (const [z, runde] of erwartet) {
    assert.deepEqual(notizFuer(leer(), kontext({ zensiert: z }), jetzt), { zeigen: true, art: 'runde', zahl: runde }, String(z));
  }
  // nach 10000 nur noch der Wochen-Satz
  const s = { ...leer(), runde: 10000, ledgerSeit: 1000, letzteAnzeige: D(12, 1, 10, 0).getTime(), anzeigeTag: '2026-12-01', erledigtTag: '2026-12-01' };
  assert.deepEqual(notizFuer(s, kontext({ zensiert: 99999 }), jetzt), { zeigen: true, art: 'woche', zahl: null });
});

test('N5: kaputter Zaehler zensiert zaehlt als 0', () => {
  const jetzt = D(12, 8, 10, 5);
  for (const z of [Number.NaN, -5, '500', null, undefined, Infinity, {}]) {
    assert.deepEqual(notizFuer(leer(), kontext({ zensiert: z }), jetzt), { zeigen: true, art: 'woche', zahl: null }, String(z));
  }
});

test('N6: am Anzeigetag nach Not now nichts mehr, nach Show me nichts mehr, am Folgetag nichts', () => {
  const k = kontext();
  for (const antwort of [nachNichtJetzt, nachShowMe]) {
    let s = besuch(leer(), k, D(12, 8, 10, 5)).stand;
    assert.equal(s.erledigtTag, null);
    s = antwort(s);
    assert.equal(s.erledigtTag, '2026-12-08');
    assert.equal(notizFuer(s, k, D(12, 8, 10, 6)).zeigen, false);
    assert.equal(notizFuer(s, k, D(12, 8, 23, 59)).zeigen, false);
    assert.equal(notizFuer(s, k, D(12, 9, 10, 0)).zeigen, false);
    // nachAnzeige am erledigten Tag aendert nichts
    const e = notizFuer(s, k, D(12, 8, 10, 6));
    assert.deepEqual(nachAnzeige(s, e, k, D(12, 8, 10, 6)), s);
  }
  assert.deepEqual(nachNichtJetzt(besuch(leer(), k, D(12, 8, 10, 5)).stand), nachShowMe(besuch(leer(), k, D(12, 8, 10, 5)).stand));
  // ohne Anzeigetag aendern die Antworten nichts
  assert.deepEqual(nachNichtJetzt(leer()), leer());
  assert.deepEqual(nachShowMe(leer()), leer());
});

test('N6: gleicher Tag, Ledger steigt ueber die naechste Runde: derselbe Satz, die Runde kommt am naechsten Anzeigetag', () => {
  let r = besuch(leer(), kontext({ zensiert: 140 }), D(12, 8, 10, 5));
  assert.equal(r.e.zahl, 100);
  r = besuch(r.stand, kontext({ zensiert: 450 }), D(12, 8, 15, 0));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 100 });
  // Wochen-Satz bleibt Wochen-Satz, auch wenn inzwischen eine Runde erreicht ist
  let w = besuch({ ...leer(), runde: 100, ledgerSeit: 1000, letzteAnzeige: D(12, 1, 10, 0).getTime(), anzeigeTag: '2026-12-01', erledigtTag: '2026-12-01' }, kontext({ zensiert: 140 }), D(12, 8, 10, 5));
  assert.deepEqual(w.e, { zeigen: true, art: 'woche', zahl: null });
  w = besuch(w.stand, kontext({ zensiert: 5000 }), D(12, 8, 20, 0));
  assert.deepEqual(w.e, { zeigen: true, art: 'woche', zahl: null });
  // naechster Anzeigetag: die erreichte Runde kommt
  r = besuch(r.stand, kontext({ zensiert: 450 }), D(12, 15, 10, 5));
  assert.deepEqual(r.e, { zeigen: true, art: 'runde', zahl: 300 });
});

test('N6: Pause am Anzeigetag verbirgt, nach der Pause am selben Tag wieder da', () => {
  const k = kontext();
  const s = besuch(leer(), k, D(12, 8, 10, 5)).stand;
  assert.equal(notizFuer(s, kontext({ pause: true }), D(12, 8, 11, 0)).zeigen, false);
  assert.deepEqual(notizFuer(s, k, D(12, 8, 12, 0)), { zeigen: true, art: 'runde', zahl: 100 });
  // Verbergen veraendert den Stand nicht
  const e = notizFuer(s, kontext({ pause: true }), D(12, 8, 11, 0));
  assert.deepEqual(nachAnzeige(s, e, k, D(12, 8, 11, 0)), s);
});

test('Ledger geloescht: Runde 100 kann erneut kommen, nach Wochen-Anzeige steht runde 0', () => {
  let r = besuch(leer(), kontext({ zensiert: 350, ledgerSeit: 1000 }), D(12, 8, 10, 5));
  assert.equal(r.e.zahl, 300);
  assert.equal(r.stand.runde, 300);
  // Ledger geloescht (neues seit), wieder 140 gezaehlt: Runde 100 von vorn
  let neu = besuch(r.stand, kontext({ zensiert: 140, ledgerSeit: 2000 }), D(12, 15, 10, 5));
  assert.deepEqual(neu.e, { zeigen: true, art: 'runde', zahl: 100 });
  assert.equal(neu.stand.runde, 100);
  assert.equal(neu.stand.ledgerSeit, 2000);
  // Wochen-Anzeige mit geloeschtem Ledger: runde 0
  const w = besuch(r.stand, kontext({ zensiert: 20, ledgerSeit: 3000 }), D(12, 15, 10, 5));
  assert.deepEqual(w.e, { zeigen: true, art: 'woche', zahl: null });
  assert.equal(w.stand.runde, 0);
  assert.equal(w.stand.ledgerSeit, 3000);
  assert.equal(w.stand.anzeigeZahl, null);
  // ledgerSeit null im Stand und im Kontext zaehlt als gleich
  const n = besuch(leer(), kontext({ zensiert: 120, ledgerSeit: null }), D(12, 8, 10, 5));
  assert.equal(n.stand.ledgerSeit, null);
  assert.equal(n.stand.runde, 100);
  assert.deepEqual(notizFuer(n.stand, kontext({ zensiert: 120, ledgerSeit: null }), D(12, 15, 10, 5)), { zeigen: true, art: 'woche', zahl: null });
});

test('nachAnzeige: Felder nach der ersten Anzeige', () => {
  const k = kontext({ zensiert: 140, ledgerSeit: 77 });
  const jetzt = D(12, 8, 10, 5);
  const s = nachAnzeige(leer(), notizFuer(leer(), k, jetzt), k, jetzt);
  assert.deepEqual(s, { version: 1, aus: false, letzteAnzeige: jetzt.getTime(), anzeigeTag: '2026-12-08', erledigtTag: null, runde: 100, ledgerSeit: 77, anzeigeZahl: 100 });
  // bei nicht zeigen unveraendert
  assert.deepEqual(nachAnzeige(leer(), { zeigen: false, art: null, zahl: null }, k, jetzt), leer());
});

test('Kaputter Speicher: vervollstaendigePackNotiz wirft nie und faellt je Feld auf die Voreinstellung', () => {
  for (const x of [null, undefined, 5, 'text', [], [1, 2], true, Symbol.iterator.toString(), () => 1, {}]) {
    assert.deepEqual(vervollstaendigePackNotiz(x), PACK_NOTIZ_LEER);
  }
  assert.deepEqual(PACK_NOTIZ_LEER, { version: 1, aus: false, letzteAnzeige: null, anzeigeTag: null, erledigtTag: null, runde: 0, ledgerSeit: null, anzeigeZahl: null });
  // falsche Typen
  const falsch = vervollstaendigePackNotiz({ version: 'x', aus: 'ja', letzteAnzeige: '5', anzeigeTag: 5, erledigtTag: {}, runde: '100', ledgerSeit: 'a', anzeigeZahl: '300' });
  assert.deepEqual(falsch, PACK_NOTIZ_LEER);
  // runde nur aus der Liste
  for (const r of [150, -1, 99, 100.5, NaN, 20000, null]) assert.equal(vervollstaendigePackNotiz({ runde: r }).runde, 0, String(r));
  for (const r of [0, 100, 300, 1000, 3000, 10000]) assert.equal(vervollstaendigePackNotiz({ runde: r }).runde, r);
  // Zeitstempel nur endliche Zahlen groesser 0
  for (const z of [0, -1, NaN, Infinity, -Infinity, '5']) {
    assert.equal(vervollstaendigePackNotiz({ letzteAnzeige: z, anzeigeTag: '2026-12-08' }).letzteAnzeige, null, String(z));
    assert.equal(vervollstaendigePackNotiz({ ledgerSeit: z }).ledgerSeit, null, String(z));
  }
  // Tage nur im Muster
  const t = (x) => vervollstaendigePackNotiz({ letzteAnzeige: 5, anzeigeTag: x }).anzeigeTag;
  assert.equal(t('2026-12-08'), '2026-12-08');
  for (const x of ['2026-1-8', '08.12.2026', '2026-12-08x', '', 20261208, null]) assert.equal(t(x), null, String(x));
  // anzeigeTag ohne letzteAnzeige: alle drei null
  assert.deepEqual(
    vervollstaendigePackNotiz({ anzeigeTag: '2026-12-08', erledigtTag: '2026-12-08', anzeigeZahl: 100 }),
    PACK_NOTIZ_LEER,
  );
  // erledigtTag ungleich anzeigeTag
  const e = vervollstaendigePackNotiz({ letzteAnzeige: 5, anzeigeTag: '2026-12-08', erledigtTag: '2026-12-07' });
  assert.equal(e.erledigtTag, null);
  assert.equal(e.anzeigeTag, '2026-12-08');
  // anzeigeZahl nur aus der Liste ohne 0
  for (const z of [0, 150, -100, NaN, '100']) assert.equal(vervollstaendigePackNotiz({ letzteAnzeige: 5, anzeigeZahl: z }).anzeigeZahl, null, String(z));
  assert.equal(vervollstaendigePackNotiz({ letzteAnzeige: 5, anzeigeZahl: 1000 }).anzeigeZahl, 1000);
  // aus nur bei true
  assert.equal(vervollstaendigePackNotiz({ aus: true }).aus, true);
  assert.equal(vervollstaendigePackNotiz({ aus: 1 }).aus, false);
});

test('Rundlauf: ein gueltiger Stand bleibt gleich, auch durch JSON', () => {
  const gut = { version: 1, aus: true, letzteAnzeige: D(12, 8, 10, 5).getTime(), anzeigeTag: '2026-12-08', erledigtTag: '2026-12-08', runde: 300, ledgerSeit: 1234, anzeigeZahl: 300 };
  assert.deepEqual(vervollstaendigePackNotiz(gut), gut);
  assert.deepEqual(vervollstaendigePackNotiz(roh(gut)), gut);
  const wochen = { ...gut, anzeigeZahl: null, erledigtTag: null, aus: false };
  assert.deepEqual(vervollstaendigePackNotiz(wochen), wochen);
  assert.deepEqual(vervollstaendigePackNotiz(vervollstaendigePackNotiz(gut)), gut);
  // notizFuer nimmt auch einen kaputten Stand nach vervollstaendige
  assert.equal(notizFuer(vervollstaendigePackNotiz(null), kontext(), D(12, 8, 10, 5)).zeigen, true);
});

test('Reinheit: Uebergaenge veraendern ihre Eingabe nicht (eingefroren)', () => {
  const k = Object.freeze(kontext());
  const jetzt = D(12, 8, 10, 5);
  const frisch = Object.freeze(leer());
  const e = notizFuer(frisch, k, jetzt);
  const nach = nachAnzeige(frisch, e, k, jetzt);
  assert.notEqual(nach, frisch);
  assert.deepEqual(frisch, PACK_NOTIZ_LEER);
  const eingefroren = Object.freeze({ ...nach });
  for (const f of [nachNichtJetzt, nachShowMe, nachAbstellen, nachEinschalten]) {
    const kopie = { ...eingefroren };
    const neu = f(eingefroren);
    assert.notEqual(neu, eingefroren);
    assert.deepEqual(eingefroren, kopie);
  }
  // auch wenn nichts zu aendern ist: kein Wurf bei gefrorener Eingabe
  assert.doesNotThrow(() => nachAnzeige(eingefroren, { zeigen: false, art: null, zahl: null }, k, jetzt));
  assert.doesNotThrow(() => nachNichtJetzt(frisch));
  assert.doesNotThrow(() => nachEinschalten(frisch));
  assert.equal(Object.isFrozen(PACK_NOTIZ_LEER), true);
  // PACK_NOTIZ_LEER selbst darf nie verandert werden
  const v = vervollstaendigePackNotiz(null);
  v.runde = 300;
  assert.equal(vervollstaendigePackNotiz(null).runde, 0);
  assert.equal(PACK_NOTIZ_LEER.runde, 0);
});

// Einstellungen in einer strengen Zeit: jeden Tag ganztags.
const STRENG_ZEITEN = [{ tage: [0, 1, 2, 3, 4, 5, 6], von: 0, bis: 0 }];
const einst = (teil = {}) => ({ ...STANDARD, kontrolle: { ...STANDARD.kontrolle, zeiten: STRENG_ZEITEN }, ...teil });
const PACK = { id: 'p', version: '1.0.0', titel: 't', freischaltungen: ['kontrolle:zeitplan', 'zensur:steigerung'], bilder: 0, vorschau: 0, chibis: 0, werbung: 0, pauseSeit: null };
const EINSTIEG_STAND = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: EINSTIEG };
const LEDGER = { version: 1, seit: 1000, tag: '2026-12-08', heute: {}, gesamt: { zensiert: 140 }, hoechsteStufe: 0 };
const eingabe = (teil = {}) => ({ einstellungen: einst(), pack: null, steigerung: STAND_START, einstieg: EINSTIEG_STAND, ledger: LEDGER, jetzt: D(12, 8, 10, 5), ...teil });

test('notizKontext: strenge Zeit ohne Pack zaehlt nicht, mit Pack ist packDa wahr', () => {
  const ohne = notizKontext(eingabe({ pack: null }));
  assert.equal(ohne.streng, false);
  assert.equal(ohne.packDa, false);
  assert.equal(ohne.pause, false);
  assert.equal(ohne.ruhig, false);
  assert.equal(ohne.einstiegZeit, EINSTIEG);
  assert.equal(ohne.zensiert, 140);
  assert.equal(ohne.ledgerSeit, 1000);
  assert.deepEqual(notizFuer(leer(), ohne, D(12, 8, 10, 5)), { zeigen: true, art: 'runde', zahl: 100 });
  // Pack ohne die Freischaltung: auch nicht streng
  const nurPack = notizKontext(eingabe({ pack: { ...PACK, freischaltungen: [] } }));
  assert.equal(nurPack.streng, false);
  assert.equal(nurPack.packDa, true);
  // mit Pack und Freischaltung: streng und packDa
  const mit = notizKontext(eingabe({ pack: PACK }));
  assert.equal(mit.packDa, true);
  assert.equal(mit.streng, true);
  assert.equal(notizFuer(leer(), mit, D(12, 8, 10, 5)).zeigen, false);
});

test('notizKontext: Pause und Calm mode kommen aus den Einstellungen', () => {
  assert.equal(notizKontext(eingabe({ einstellungen: einst({ pause: true }) })).pause, true);
  assert.equal(notizKontext(eingabe({ einstellungen: einst({ ruhig: true }) })).ruhig, true);
  assert.equal(notizKontext(eingabe({ einstellungen: einst({ ruhig: false }) })).ruhig, false);
});

test('notizKontext: ungelesene oder kaputte Werte fuehren zu nicht zeigen', () => {
  const jetzt = D(12, 8, 10, 5);
  const zeigt = (teil) => notizFuer(leer(), notizKontext(eingabe(teil)), jetzt).zeigen;
  assert.equal(zeigt({}), true);
  assert.equal(zeigt({ pack: undefined }), false); // Pack ungelesen zaehlt als da
  assert.equal(notizKontext(eingabe({ pack: undefined })).packDa, true);
  assert.equal(zeigt({ einstellungen: undefined }), false);
  assert.equal(zeigt({ einstellungen: null }), false);
  assert.equal(zeigt({ einstellungen: 'x' }), false);
  assert.equal(zeigt({ einstieg: undefined }), false);
  assert.equal(notizKontext(eingabe({ einstieg: undefined })).einstiegZeit, null);
  assert.equal(zeigt({ einstieg: { ...EINSTIEG_STAND, zeit: NaN } }), false);
  assert.equal(zeigt({ einstieg: { ...EINSTIEG_STAND, zeit: null } }), false);
  assert.equal(zeigt({ einstieg: 'x' }), false);
  assert.equal(zeigt({ einstieg: { ...EINSTIEG_STAND, einwilligung: false } }), false);
  assert.equal(zeigt({ steigerung: undefined }), false);
  assert.equal(zeigt({ ledger: undefined }), false);
  assert.equal(zeigt({ ledger: null }), false);
  assert.equal(zeigt({ ledger: 'x' }), false);
  assert.equal(zeigt({ jetzt: undefined }), false);
  assert.equal(zeigt({ jetzt: new Date(NaN) }), false);
  assert.equal(zeigt({ jetzt: 'x' }), false);
  // kaputter Zaehler im Ledger zaehlt als 0 (Wochen-Satz), kaputtes seit wird null
  const k = notizKontext(eingabe({ ledger: { ...LEDGER, seit: 'x', gesamt: { zensiert: -3 } } }));
  assert.equal(k.zensiert, 0);
  assert.equal(k.ledgerSeit, null);
  assert.equal(notizKontext(eingabe({ ledger: { ...LEDGER, gesamt: null } })).zensiert, 0);
  // wirft nie
  assert.doesNotThrow(() => notizKontext(undefined));
  assert.doesNotThrow(() => notizKontext(null));
  assert.doesNotThrow(() => notizKontext({}));
  assert.equal(notizFuer(leer(), notizKontext(undefined), jetzt).zeigen, false);
  assert.equal(notizFuer(leer(), notizKontext({}), jetzt).zeigen, false);
});

test('notizFuer wirft nie bei kaputtem Kontext oder Datum', () => {
  assert.equal(notizFuer(leer(), undefined, D(12, 8)).zeigen, false);
  assert.equal(notizFuer(leer(), null, D(12, 8)).zeigen, false);
  assert.equal(notizFuer(leer(), kontext(), new Date(NaN)).zeigen, false);
  assert.equal(notizFuer(undefined, kontext(), D(12, 8, 10, 5)).zeigen, false); // ungelesener Stand (Nachtrag 1, K1)
});

// ---- Waechter ----
function alleDateien(ordner, liste = []) {
  for (const name of readdirSync(ordner)) {
    const voll = path.join(ordner, name);
    if (statSync(voll).isDirectory()) alleDateien(voll, liste);
    else if (/\.(ts|tsx|js|mjs|html|css|json)$/.test(name)) liste.push(voll);
  }
  return liste;
}

test('N7 Waechter: nur Popup und Uebersicht nennen pack-notiz', () => {
  // Nur Popup und Uebersicht. `src/oberflaeche/` ist NICHT erlaubt, weil auch Content-Scripts Module von dort laden. Wer in Runde C ein gemeinsames
  // Ansichts-Modul unter `src/oberflaeche/` braucht, erweitert diese Liste nur zusammen mit einer Pruefung, dass kein Content-Script-Einstieg es erreicht.
  const erlaubt = ['src/pack-notiz/', 'entrypoints/popup/', 'entrypoints/options/'].map((p) => path.join(WURZEL, p));
  const verstoesse = [];
  for (const wurzel of ['src', 'entrypoints']) {
    for (const datei of alleDateien(path.join(WURZEL, wurzel))) {
      if (erlaubt.some((e) => datei.startsWith(e))) continue;
      if (readFileSync(datei, 'utf8').includes('pack-notiz')) verstoesse.push(path.relative(WURZEL, datei));
    }
  }
  assert.deepEqual(verstoesse, []);
});

test('N7 Waechter: logik.ts ist rein (kein browser, document, fetch, chrome)', () => {
  const q = readFileSync(path.join(WURZEL, 'src/pack-notiz/logik.ts'), 'utf8');
  for (const verboten of ['browser.', 'document', 'fetch(', 'chrome.', 'window', 'XMLHttpRequest', 'WebSocket', 'localStorage']) {
    assert.equal(q.includes(verboten), false, verboten);
  }
  // Importe nur aus reinen Modulen (relativ, mit .ts)
  for (const m of q.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)) {
    assert.match(m[1], /^\.\.?\/.+\.ts$/, m[1]);
  }
});

test('Testhaken: Spur veil-pack-notiz steht in der Liste des Release-Baus und, weil Popup und Einstellungsseite das Modul binden, in der des Testbaus', async () => {
  const { TESTHAKEN_SPUREN, SPUREN_IM_TESTBAU } = await import('../../scripts/testhaken-spuren.mjs');
  assert.ok(TESTHAKEN_SPUREN.includes('veil-pack-notiz'));
  // das Modul steckt jetzt im Popup und auf der Einstellungsseite (Demo C1 und C2): der Testbau schreibt die Spur, die Gegenprobe verlangt sie dort (im Release fehlt sie)
  assert.equal(SPUREN_IM_TESTBAU.includes('veil-pack-notiz'), true);
});

test('Testhaken: speicher.ts nennt veil-pack-notiz nur hinter der Testbau-Bedingung', () => {
  const q = readFileSync(path.join(WURZEL, 'src/pack-notiz/speicher.ts'), 'utf8');
  assert.ok(q.split('\n').includes("const TESTBAU = import.meta.env.WXT_TESTHAKEN === '1';"), 'Konstante TESTBAU woertlich');
  assert.equal(q.split('\n').filter((z) => !/^\s*\/\//.test(z) && z.includes('WXT_TESTHAKEN')).length, 1);
  // jede Zeile mit dem Text steht in einem Block, der mit `if (TESTBAU)` beginnt (dieselbe Form wie src/hintergrund/version.ts)
  const zeilen = q.split('\n');
  const stellen = zeilen.map((z, i) => (z.includes('veil-pack-notiz') ? i : -1)).filter((i) => i >= 0);
  assert.ok(stellen.length >= 1);
  for (const i of stellen) {
    if (/^\s*\/\//.test(zeilen[i])) continue; // Kommentare fallen im Bau weg
    // Block `if (TESTBAU) {` suchen: Klammertiefe vom Beginn des Blocks bis zur Zeile muss offen sein
    let ok = false;
    for (let j = i; j >= 0 && !/^(export )?(async )?function /.test(zeilen[j]); j--) {
      if (!/^\s*if \(TESTBAU\) \{\s*$/.test(zeilen[j])) continue;
      let tiefe = 0;
      for (let m = j; m <= i; m++) {
        const z = zeilen[m].replace(/\/\/.*$/, '').replace(/'[^']*'/g, "''");
        tiefe += (z.match(/\{/g) ?? []).length - (z.match(/\}/g) ?? []).length;
      }
      if (tiefe > 0) ok = true;
      break;
    }
    assert.ok(ok, `Zeile ${i + 1} nennt veil-pack-notiz ausserhalb von if (TESTBAU)`);
  }
});

// ---- Nachtrag 1 ----
test('T3: Tageswechsel waehrend der Anzeige: um 00:10 unbeantwortet nichts, nach sieben Tagen wieder', () => {
  const k = kontext({ zensiert: 5000 });
  const beginn = D(12, 8, 23, 50);
  const s = nachAnzeige(leer(), notizFuer(leer(), k, beginn), k, beginn);
  assert.equal(s.anzeigeTag, '2026-12-08');
  assert.equal(s.erledigtTag, null);
  assert.equal(notizFuer(s, k, D(12, 8, 23, 55)).zeigen, true);
  assert.deepEqual(notizFuer(s, k, D(12, 9, 0, 10)), { zeigen: false, art: null, zahl: null });
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() + SEITE - 1)).zeigen, false);
  assert.equal(notizFuer(s, k, new Date(beginn.getTime() + SEITE)).zeigen, true);
});

test('T3: Sommerzeit: der Abstand zaehlt in Millisekunden, nicht in Kalendertagen', () => {
  // Ende Maerz und Ende Oktober 2027 (Umstellung in Europa und in den USA liegt in diesen Wochen; ohne Umstellung gilt der Fall trotzdem)
  for (const start of [new Date(2027, 2, 23, 10, 0), new Date(2027, 2, 27, 2, 30), new Date(2027, 9, 24, 10, 0), new Date(2027, 9, 28, 1, 30)]) {
    const k = kontext({ zensiert: 5000, einstiegZeit: start.getTime() - 30 * 86_400_000 });
    const s = nachAnzeige(leer(), notizFuer(leer(), k, start), k, start);
    assert.equal(s.letzteAnzeige, start.getTime());
    assert.equal(notizFuer(s, k, new Date(start.getTime() + SEITE - 1)).zeigen, false, String(start));
    assert.equal(notizFuer(s, k, new Date(start.getTime() + SEITE)).zeigen, true, String(start));
  }
});

test('Reinheit mit nicht eingefrorener Eingabe: Kopie vorher, deepStrictEqual nachher, je Uebergang', () => {
  const k = kontext();
  const jetzt = D(12, 8, 10, 5);
  const stand = nachAnzeige(leer(), notizFuer(leer(), k, jetzt), k, jetzt);
  // Jeder Fall bekommt GENAU das Objekt, das danach verglichen wird (kein zweites, frisch gebautes).
  const faelle = [
    ['nachAnzeige (neuer Tag)', (s) => nachAnzeige(s, notizFuer(s, k, jetzt), k, jetzt), leer()],
    ['nachAnzeige (gleicher Tag)', (s) => nachAnzeige(s, notizFuer(s, k, jetzt), k, jetzt), { ...stand }],
    ['nachNichtJetzt', (s) => nachNichtJetzt(s), { ...stand }],
    ['nachShowMe', (s) => nachShowMe(s), { ...stand }],
    ['nachAbstellen', (s) => nachAbstellen(s), { ...stand }],
    ['nachEinschalten', (s) => nachEinschalten(s), { ...stand, aus: true }],
  ];
  for (const [name, lauf, eingabeStand] of faelle) {
    assert.equal(Object.isFrozen(eingabeStand), false, `${name}: Eingabe nicht eingefroren`);
    const vorher = structuredClone(eingabeStand);
    const kv = structuredClone(k);
    const ergebnis = lauf(eingabeStand);
    assert.deepStrictEqual(eingabeStand, vorher, name);
    assert.deepStrictEqual(k, kv, name);
    assert.notEqual(ergebnis, eingabeStand, `${name}: gibt ein neues Objekt zurueck`);
  }
  // die Eingabe selbst als Objekt, das der Uebergang bekommt
  for (const f of [nachNichtJetzt, nachShowMe, nachAbstellen, nachEinschalten]) {
    const eingabeStand = { ...stand };
    const vorher = structuredClone(eingabeStand);
    f(eingabeStand);
    assert.deepStrictEqual(eingabeStand, vorher, f.name);
  }
});

test('K1: ungelesener Stand (null, undefined) zeigt nie, die Uebergaenge buchen nichts', () => {
  const k = kontext();
  const jetzt = D(12, 8, 10, 5);
  assert.equal(notizFuer(leer(), k, jetzt).zeigen, true); // dieselbe Lage mit gelesenem Stand zeigt
  for (const x of [null, undefined]) {
    assert.deepEqual(notizFuer(x, k, jetzt), { zeigen: false, art: null, zahl: null });
    assert.equal(nachAnzeige(x, { zeigen: true, art: 'runde', zahl: 100 }, k, jetzt), null);
    assert.equal(nachNichtJetzt(x), null);
    assert.equal(nachShowMe(x), null);
    assert.equal(nachEinschalten(x), null);
    assert.deepEqual(nachAbstellen(x), { ...PACK_NOTIZ_LEER, aus: true });
  }
  // ein gelesener, aber kaputter Stand ist dagegen die Voreinstellung (zeigt)
  assert.equal(notizFuer({}, k, jetzt).zeigen, true);
  assert.equal(notizFuer('x', k, jetzt).zeigen, true);
});

test('K2: kontext.ledgerSeit ohne gueltige Zeit zaehlt als null', () => {
  const jetzt = D(12, 8, 10, 5);
  // Stand mit ledgerSeit null und runde 100: Kontext mit NaN, 0, -1, Text zaehlt als null, also gleich: Runde 100 gilt als genannt
  const s = { ...leer(), runde: 100, ledgerSeit: null, letzteAnzeige: D(12, 1, 10, 0).getTime(), anzeigeTag: '2026-12-01', erledigtTag: '2026-12-01' };
  for (const seit of [Number.NaN, 0, -1, 'x', undefined, Infinity]) {
    assert.deepEqual(notizFuer(s, kontext({ zensiert: 140, ledgerSeit: seit }), jetzt), { zeigen: true, art: 'woche', zahl: null }, String(seit));
  }
  // mit gueltigem, anderem seit beginnt die Zaehlung von vorn
  assert.deepEqual(notizFuer(s, kontext({ zensiert: 140, ledgerSeit: 5 }), jetzt), { zeigen: true, art: 'runde', zahl: 100 });
});

// speicher.ts ohne Browser: eine Kopie mit gesetzter Testbau-Konstante und absolutem Import in einem Wegwerf-Ordner, `globalThis.browser` nachgebildet.
async function ladeSpeicher() {
  let q = readFileSync(path.join(WURZEL, 'src/pack-notiz/speicher.ts'), 'utf8');
  q = q.replace("import.meta.env.WXT_TESTHAKEN === '1'", "'' === '1'").replace("'./logik.ts'", `'${pathToFileURL(path.join(WURZEL, 'src/pack-notiz/logik.ts')).href}'`);
  const ordner = mkdtempSync(path.join(tmpdir(), 'pack-notiz-'));
  try {
    writeFileSync(path.join(ordner, 'speicher.ts'), q);
    return await import(pathToFileURL(path.join(ordner, 'speicher.ts')).href);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

test('K1: ladePackNotiz gibt bei einem Lesefehler null, bei fehlendem Schluessel die Voreinstellung', async () => {
  const { ladePackNotiz, speicherePackNotiz, jetztFuerNotiz } = await ladeSpeicher();
  const alt = globalThis.browser;
  try {
    globalThis.browser = { storage: { local: { get: async () => { throw new Error('kaputt'); } } } };
    assert.equal(await ladePackNotiz(), null);
    globalThis.browser = { storage: { local: { get: async () => ({}) } } };
    assert.deepEqual(await ladePackNotiz(), PACK_NOTIZ_LEER);
    const gut = { version: 1, aus: true, letzteAnzeige: 5, anzeigeTag: '2026-12-08', erledigtTag: null, runde: 100, ledgerSeit: 7, anzeigeZahl: 100 };
    globalThis.browser = { storage: { local: { get: async () => ({ packNotiz: gut }) } } };
    assert.deepEqual(await ladePackNotiz(), gut);
    // Schreiben unter dem Schluessel packNotiz
    let geschrieben = null;
    globalThis.browser = { storage: { local: { set: async (o) => { geschrieben = o; } } } };
    await speicherePackNotiz(gut);
    assert.deepEqual(geschrieben, { packNotiz: gut });
    // Release-Bedingung (hier: Konstante falsch): die Uhr ist die echte, der Speicher wird nicht einmal gelesen
    globalThis.browser = { storage: { local: { get: async () => { throw new Error('nicht lesen'); } } } };
    const t = Date.now();
    const j = await jetztFuerNotiz();
    assert.ok(j instanceof Date && Math.abs(j.getTime() - t) < 5000);
  } finally {
    globalThis.browser = alt;
  }
});
