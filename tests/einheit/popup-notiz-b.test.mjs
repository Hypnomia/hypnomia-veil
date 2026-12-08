// Einheitstest Demo C2 (Vertrag B Abschnitt 5.3): Saetze der Pack-Zeile und von Mias Notiz, und Quelltextsuche in entrypoints/popup/pack-ort.ts:
// das Modul fragt `notizFuer` und entscheidet nicht selbst ueber Pause, Calm mode oder Zeiten; jedes `speicherePackNotiz` steht in einem `try`.
// Je Suche eine Gegenprobe auf einem veraenderten Text (die Suche muss den Verstoss finden).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RUNDEN } from '../../src/pack-notiz/logik.ts';
import { FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam.ts';
import {
  NOTIZ_ABSTELLEN,
  NOTIZ_NICHT_JETZT,
  NOTIZ_RUNDE,
  NOTIZ_WER,
  NOTIZ_WOCHE,
  NOTIZ_ZEIGEN,
  PACK_ZEILE_KNOPF,
  PACK_ZEILE_SATZ,
  zahlMitKomma,
} from '../../entrypoints/popup/notiz-texte.ts';

const lies = (pfad) => readFileSync(new URL(`../../${pfad}`, import.meta.url), 'utf8');
const QUELLE = lies('entrypoints/popup/pack-ort.ts');

// ---------- Saetze ----------

test('Zahlform: Tausenderkomma nach englischer Art', () => {
  assert.equal(zahlMitKomma(100), '100');
  assert.equal(zahlMitKomma(300), '300');
  assert.equal(zahlMitKomma(1000), '1,000');
  assert.equal(zahlMitKomma(3000), '3,000');
  assert.equal(zahlMitKomma(10000), '10,000');
  // Gegenprobe: kein Tausenderpunkt (deutsche Art), kein nacktes 1000
  assert.notEqual(zahlMitKomma(1000), '1.000');
  assert.notEqual(zahlMitKomma(1000), '1000');
});

test('Runden-Satz: jede Runde des Ledgers nennt ihre Zahl in englischer Form', () => {
  assert.deepEqual([...RUNDEN], [100, 300, 1000, 3000, 10000]);
  const soll = { 100: '100', 300: '300', 1000: '1,000', 3000: '3,000', 10000: '10,000' };
  for (const n of RUNDEN) {
    assert.equal(NOTIZ_RUNDE(n), `That’s ${soll[n]} pictures I covered for you. Want to see how I’d do it with my face?`);
  }
  // Gegenprobe: der Satz einer Runde ist nicht der Wochen-Satz und umgekehrt
  assert.notEqual(NOTIZ_RUNDE(100), NOTIZ_WOCHE);
  assert.ok(!/\d/.test(NOTIZ_WOCHE), 'der Wochen-Satz nennt keine Zahl');
});

test('Alle Saetze: kein Gedankenstrich, typografisches Apostroph, Mias Stimme, Knopftexte wie im Vertrag', () => {
  const alle = [NOTIZ_RUNDE(300), NOTIZ_RUNDE(1000), NOTIZ_WOCHE, NOTIZ_WER, NOTIZ_ZEIGEN, NOTIZ_NICHT_JETZT, NOTIZ_ABSTELLEN, PACK_ZEILE_SATZ, PACK_ZEILE_KNOPF];
  for (const s of alle) {
    assert.ok(!/[–—]/.test(s), `Gedankenstrich in: ${s}`);
    assert.ok(!s.includes("'"), `gerades Apostroph in: ${s}`);
    assert.ok(s.trim() === s && s.length > 0);
  }
  assert.equal(NOTIZ_WER, 'Mia');
  assert.equal(NOTIZ_ZEIGEN, 'Show me');
  assert.equal(NOTIZ_NICHT_JETZT, 'Not now');
  assert.equal(NOTIZ_ABSTELLEN, 'Don’t remind me again');
  assert.equal(PACK_ZEILE_SATZ, 'My face and nine more styles come with the Mia Pack.');
  assert.equal(PACK_ZEILE_KNOPF, 'Get the Mia Pack');
  // Gegenprobe: die Pruefung auf gerades Apostroph und Gedankenstrich schlaegt an
  assert.ok("Don't".includes("'") && /[–—]/.test('a – b'));
  // Der Speicherfehler-Satz, den das Popup bei einem Fehler sagt, steht in gemeinsam.ts (kein zweites Literal in pack-ort.ts)
  assert.ok(FEHLER_SPEICHERN.length > 0);
  assert.ok(!QUELLE.includes(FEHLER_SPEICHERN), 'pack-ort.ts nennt den Fehlersatz nicht selbst');
});

// ---------- Quelltextsuche ----------

// Entfernt Zeilenkommentare und Blockkommentare (die Suche gilt dem Code, nicht dem Kommentar).
const ohneKommentare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const RUFT_NOTIZ_FUER = (text) => /\bnotizFuer\s*\(/.test(ohneKommentare(text));
// Eigener Vergleich auf Pause, Calm mode oder Zeiten: ein Zugriff auf `.pause`, `.ruhig`, `.zeiten`, `.kontrolle` oder ein Wort `pause`, `ruhig`, `zeiten` im Code.
const ENTSCHEIDET_SELBST = (text) => /\.\s*(pause|ruhig|zeiten|kontrolle|streng)\b|\b(pause|ruhig|zeiten)\s*[=!<>]|[=!<>]\s*(pause|ruhig|zeiten)\b/i.test(ohneKommentare(text));

// Steht der Aufruf an Stelle `i` innerhalb eines `try { ... }`? Rueckwaerts ueber die Klammern bis zu jedem umschliessenden Block.
function imTry(text, i) {
  let tiefe = 0;
  for (let k = i - 1; k >= 0; k--) {
    const c = text[k];
    if (c === '}') tiefe++;
    else if (c === '{') {
      if (tiefe === 0) {
        if (/\btry\s*$/.test(text.slice(Math.max(0, k - 12), k))) return true;
      } else tiefe--;
    }
  }
  return false;
}
// Alle Aufrufe `speicherePackNotiz(` (nicht die Einfuehr-Zeile) und ob jeder in einem try steht.
function aufrufe(text) {
  const code = ohneKommentare(text);
  const liste = [];
  for (const m of code.matchAll(/\bspeicherePackNotiz\s*\(/g)) liste.push({ stelle: m.index, imTry: imTry(code, m.index) });
  return liste;
}

test('pack-ort.ts ruft notizFuer', () => {
  assert.ok(RUFT_NOTIZ_FUER(QUELLE));
  // Gegenprobe: ohne den Aufruf schlaegt die Suche an
  assert.ok(!RUFT_NOTIZ_FUER(QUELLE.replace(/notizFuer\(/g, 'etwasAnderes(')));
  // ein Kommentar zaehlt nicht als Aufruf
  assert.ok(!RUFT_NOTIZ_FUER('// notizFuer(x)\nconst a = 1;'));
});

test('pack-ort.ts entscheidet nicht selbst ueber Pause, Calm mode oder Zeiten', () => {
  assert.ok(!ENTSCHEIDET_SELBST(QUELLE), 'pack-ort.ts vergleicht selbst auf pause, ruhig oder zeiten');
  // Gegenproben: jede Schreibweise des Verstosses wird gefunden
  assert.ok(ENTSCHEIDET_SELBST(`${QUELLE}\nif (e.einstellungen?.pause) return;`));
  assert.ok(ENTSCHEIDET_SELBST(`${QUELLE}\nif (kontext.ruhig === true) return;`));
  assert.ok(ENTSCHEIDET_SELBST(`${QUELLE}\nconst z = e.einstellungen.kontrolle.zeiten;`));
  assert.ok(ENTSCHEIDET_SELBST(`${QUELLE}\nif (pause !== false) return;`));
  assert.ok(ENTSCHEIDET_SELBST(`${QUELLE}\nif (kontext.streng) return;`));
  // ein Kommentar ueber Pause ist kein Verstoss
  assert.ok(!ENTSCHEIDET_SELBST('// in der Pause und bei ruhig .pause\nconst a = 1;'));
});

// Felder, aus denen notizFuer entscheidet (NotizKontext in src/pack-notiz/logik.ts) und ihre Quellen (NotizEingabe): pack-ort.ts liest sie nur als Argument an notizKontext.
const ENTSCHEIDUNGSFELDER = /(?<![\w-])(pause|ruhig|streng|zeiten|kontrolle|packDa|einstiegZeit|zensiert|ledgerSeit|gesamt|seit|warnung|alter|einwilligung|einstellungen|steigerung|einstieg|ledger|pack)(?![\w-])/;
// Entfernt Importzeilen, den Block `interface PackOrtEingabe { ... }` und den Aufruf `notizKontext( ... )` (Klammern gezaehlt), dann bleiben die Zeilen mit einem der Felder.
function feldZeilen(text) {
  let code = ohneKommentare(text).replace(/^\s*import\b[^;]*;/gm, '');
  const kopf = code.indexOf('interface PackOrtEingabe');
  if (kopf >= 0) {
    let t = 0;
    let k = code.indexOf('{', kopf);
    const von = kopf;
    for (; k < code.length; k++) {
      if (code[k] === '{') t++;
      else if (code[k] === '}' && --t === 0) break;
    }
    code = code.slice(0, von) + code.slice(k + 1);
  }
  const ruf = code.indexOf('notizKontext(');
  if (ruf >= 0) {
    let t = 0;
    let k = ruf + 'notizKontext'.length;
    for (; k < code.length; k++) {
      if (code[k] === '(') t++;
      else if (code[k] === ')' && --t === 0) break;
    }
    code = code.slice(0, ruf) + code.slice(k + 1);
  }
  return code.split('\n').map((z) => z.trim()).filter((z) => ENTSCHEIDUNGSFELDER.test(z));
}
// Was heute rechtmaessig vorkommt, einzeln benannt (der Pruefer bekommt jede Zeile gemeldet):
// 1 und 2 laden Eingaben fuer notizKontext (Einstieg, Ledger), nur Lesen, keine Entscheidung; 3 ist die Kurzform "mit Pack bleibt der Platz leer" (N1), die vor notizFuer steht.
const ERLAUBTE_FELDZEILEN = [
  'const einstieg = await lies(() => ladeEinstieg());',
  'const ledger = await lies(async () => vervollstaendigeLedger((await browser.storage.local.get(LEDGER_SCHLUESSEL))[LEDGER_SCHLUESSEL], jetzt));',
  'if (e.pack !== null) {',
];

test('pack-ort.ts liest die Felder, aus denen notizFuer entscheidet, nur als Argument an notizKontext', () => {
  assert.deepEqual(feldZeilen(QUELLE), ERLAUBTE_FELDZEILEN);
  const fremd = (zusatz) => feldZeilen(`${QUELLE}\n${zusatz}`).filter((z) => !ERLAUBTE_FELDZEILEN.includes(z));
  // Gegenproben: entpackt, umbenannt, per Klammerzugriff, ueber den Kontext, ueber die Einstellungen
  assert.equal(fremd('const { ruhig } = kontext;\nif (ruhig) return;').length, 2);
  assert.equal(fremd('const { pause: p } = e.einstellungen;').length, 1);
  assert.equal(fremd('const x = e.pause;').length, 1);
  assert.equal(fremd("const y = e['pause'];").length, 1);
  assert.equal(fremd("if (e.einstellungen?.['ruhig']) return;").length, 1);
  assert.equal(fremd('const { streng } = kontext;').length, 1);
  assert.equal(fremd('const z = kontext.zensiert;').length, 1);
  assert.equal(fremd('if (e.steigerung) return;').length, 1);
  // Kommentare zaehlen nicht, Namen mit Bindestrich (pack-zeile) auch nicht, der rechtmaessige Bestand bleibt gruen
  assert.equal(fremd('// pause ruhig streng\nconst k = "pack-zeile";').length, 0);
  assert.deepEqual(fremd(''), []);
  // das Argument an notizKontext selbst darf weiter alle Felder nennen
  assert.deepEqual(feldZeilen('const kontext = notizKontext({ einstellungen: e.einstellungen, pause: 1, ruhig: 2 });'), []);
});

test('jedes speicherePackNotiz in pack-ort.ts steht in einem try', () => {
  const liste = aufrufe(QUELLE);
  assert.ok(liste.length >= 1, 'mindestens ein Schreibaufruf');
  for (const a of liste) assert.ok(a.imTry, `speicherePackNotiz an Stelle ${a.stelle} steht nicht in einem try`);
  // Gegenprobe 1: ein Aufruf ausserhalb jedes try wird gefunden
  const bloss = `${QUELLE}\nasync function schlecht() {\n  await speicherePackNotiz(stand);\n}\n`;
  const schlecht = aufrufe(bloss);
  assert.ok(schlecht.some((a) => !a.imTry));
  // Gegenprobe 2: aus dem try ein if gemacht, der Aufruf steht nackt
  const ohneTry = QUELLE.replace(/try \{\n(\s*)await speicherePackNotiz/g, 'if (true) {\n$1await speicherePackNotiz');
  assert.notEqual(ohneTry, QUELLE);
  assert.ok(aufrufe(ohneTry).some((a) => !a.imTry));
  // Gegenprobe 3: ein Aufruf im catch-Zweig zaehlt nicht als try
  const imCatch = `try {\n  x();\n} catch {\n  await speicherePackNotiz(s);\n}`;
  assert.ok(aufrufe(imCatch).some((a) => !a.imTry));
});

test('pack-ort.ts bleibt im Popup: nennt weder Netz noch Nachrichten noch Seiten-DOM', () => {
  const code = ohneKommentare(QUELLE);
  for (const verboten of ['fetch(', 'XMLHttpRequest', 'sendMessage', 'sendBeacon', 'executeScript', 'tabs.sendMessage']) {
    assert.ok(!code.includes(verboten), `pack-ort.ts nennt ${verboten}`);
  }
});

// ---------- Verhalten von pack-ort.ts mit falschem Speicher (Festlegung 1 und ihr Gegenfall) ----------
// pack-ort.ts laeuft hier wirklich: ein Lader loest die Importe ohne Endung auf, ersetzt die Stylesheets und die Zeichnung der Proben durch Stuebe und setzt den
// Testhaken der Uhr (`import.meta.env.WXT_TESTHAKEN`) auf an. DOM von linkedom, `browser.storage.local` ist ein Speicher im Test, dessen `set` auf Wunsch wirft.
import { register } from 'node:module';
import { parseHTML } from 'linkedom';
import { STANDARD } from '../../src/einstellungen.ts';
import { STAND_START } from '../../src/steigerung.ts';
import { PACK_NOTIZ_LEER } from '../../src/pack-notiz/logik.ts';

// Stub des Knopf-Bausteins (rose.ts nutzt Syntax, die der Typ-Strip von Node nicht kann): ein button mit Text und Klick, wie der Aufrufer ihn braucht.
const KNOPF_STUB = `export function baueKnopf(e) { const k = document.createElement('button'); k.setAttribute('class', 'v-knopf'); k.setAttribute('data-art', e.art ?? 'umriss'); k.textContent = e.text; k.addEventListener('click', () => { if (e.beiKlick) e.beiKlick(); }); return { wurzel: k, setzeLaedt() {}, setzeGesperrt() {} }; }`;
const LADER = `
const KNOPF_STUB = ${JSON.stringify(KNOPF_STUB)};
export async function resolve(spec, ctx, next) {
  if (spec.endsWith('.css')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  if (spec.endsWith('/bausteine/rose')) return { url: 'data:text/javascript,' + encodeURIComponent(KNOPF_STUB), shortCircuit: true };
  if (spec.endsWith('/presets-ansicht')) return { url: 'data:text/javascript,export const presetVorschau=()=>"<svg></svg>"', shortCircuit: true };
  if (spec.startsWith('.') && !/\\.[a-z]+$/.test(spec)) { try { return await next(spec + '.ts', ctx); } catch {} }
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  const r = await next(url, ctx);
  if (url.includes('/entrypoints/popup/') || url.includes('/src/pack-notiz/')) {
    r.source = String(r.source).replaceAll("import.meta.env.WXT_TESTHAKEN === '1'", 'true');
  }
  return r;
}`;
register('data:text/javascript,' + encodeURIComponent(LADER));

const TAG_MS = 24 * 60 * 60 * 1000;
const EINSTIEG_MS = new Date(2026, 11, 1, 10, 0).getTime();
const UHR_MS = new Date(2026, 11, 20, 10, 0).getTime();
const tagVon = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const kurz = () => new Promise((r) => setTimeout(r, 20));
async function bisDa(fn, text) {
  for (let i = 0; i < 100; i++) {
    if (fn()) return;
    await kurz();
  }
  assert.fail(text);
}

let zaehlerModul = 0;
// Ein frischer Lauf: eigene Kopie des Moduls (Zustand `lokalWeg` ist je Lauf neu), eigener Speicher, eigenes DOM.
async function neuerLauf({ gesetzt = {} } = {}) {
  const { document, window } = parseHTML('<!doctype html><html><body><div id="pack-ort" hidden></div></body></html>');
  globalThis.document = document;
  globalThis.window = window;
  const speicher = {
    'veil-pack-notiz': { uhr: UHR_MS },
    einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: EINSTIEG_MS },
    ledger: { version: 1, seit: 1000, tag: tagVon(UHR_MS), heute: {}, gesamt: { zensiert: 140 }, hoechsteStufe: 0 },
    ...gesetzt,
  };
  const zustand = { setWirft: false, schreibaufrufe: 0 };
  globalThis.browser = {
    storage: {
      local: {
        async get(k) {
          return { [k]: speicher[k] };
        },
        async set(o) {
          zustand.schreibaufrufe++;
          if (zustand.setWirft) throw new Error('kaputt');
          Object.assign(speicher, o);
        },
      },
    },
  };
  const modul = await import(`../../entrypoints/popup/pack-ort.ts?lauf=${++zaehlerModul}`);
  const fehler = [];
  const geoeffnet = [];
  const eingabe = {
    ort: document.getElementById('pack-ort'),
    einstellungen: structuredClone(STANDARD),
    pack: null,
    steigerung: structuredClone(STAND_START),
    oeffneOptionen: (anker) => geoeffnet.push(anker),
    zeigeFehler: (t) => fehler.push(t),
  };
  const klick = (id) => document.getElementById(id).dispatchEvent(new window.Event('click', { bubbles: true }));
  return { modul, eingabe, document, speicher, zustand, fehler, geoeffnet, klick, zeichne: () => modul.zeichnePackOrt(eingabe) };
}
const gesetzteTexte = (fehler) => fehler.filter((t) => typeof t === 'string' && t.length > 0);

test('Lauf ohne Fehler: die Notiz steht, "Not now" bucht und zeigt die Pack-Zeile (Grundlage der Fehlertests)', async () => {
  const l = await neuerLauf();
  l.zeichne();
  await bisDa(() => l.document.getElementById('pack-notiz'), 'Notiz erscheint');
  assert.equal(l.document.getElementById('pack-ort').hidden, false);
  assert.equal(l.document.querySelector('#pack-notiz .stimme').textContent, NOTIZ_RUNDE(100));
  assert.equal(l.document.getElementById('pack-zeile'), null);
  assert.equal(l.speicher.packNotiz.letzteAnzeige, UHR_MS, 'Anzeige gebucht');
  l.klick('notiz-nicht-jetzt');
  await bisDa(() => l.document.getElementById('pack-zeile'), 'Pack-Zeile nach "Not now"');
  assert.equal(l.document.getElementById('pack-notiz'), null);
  assert.equal(l.speicher.packNotiz.erledigtTag, tagVon(UHR_MS));
  assert.deepEqual(gesetzteTexte(l.fehler), []);
});

test('Buchen scheitert: keine Notiz, die Pack-Zeile steht, zeigeFehler nie mit einem Satz gerufen', async () => {
  const l = await neuerLauf();
  l.zustand.setWirft = true; // schon das Buchen der ersten Anzeige wirft
  l.zeichne();
  await bisDa(() => l.document.getElementById('pack-zeile'), 'Pack-Zeile statt Notiz');
  await kurz();
  assert.equal(l.document.getElementById('pack-notiz'), null, 'keine Notiz');
  assert.equal(l.document.getElementById('pack-ort').hidden, false);
  assert.ok(l.zustand.schreibaufrufe >= 1, 'das Buchen wurde versucht');
  assert.deepEqual(gesetzteTexte(l.fehler), [], 'kein Fehlersatz aus dem Nichts');
  assert.equal(l.speicher.packNotiz, undefined, 'nichts gespeichert');
});

for (const [name, knopf, anker, aus] of [
  ['Show me', 'notiz-zeigen', 'schau-mia-wort', false],
  ['Not now', 'notiz-nicht-jetzt', null, false],
  ['Don’t remind me again', 'notiz-abstellen', null, true],
]) {
  test(`Antwort "${name}" scheitert beim Speichern: FEHLER_SPEICHERN ueber zeigeFehler, die Notiz ist fuer dieses Oeffnen weg`, async () => {
    const l = await neuerLauf();
    l.zeichne();
    await bisDa(() => l.document.getElementById('pack-notiz'), 'Notiz erscheint');
    assert.equal(l.speicher.packNotiz.letzteAnzeige, UHR_MS, 'gebucht, bevor das Speichern kaputtgeht');
    l.zustand.setWirft = true; // jetzt scheitert die Antwort
    l.klick(knopf);
    await bisDa(() => l.document.getElementById('pack-zeile'), 'Pack-Zeile nach der Antwort');
    assert.equal(l.document.getElementById('pack-notiz'), null, 'Notiz weg');
    assert.deepEqual(gesetzteTexte(l.fehler), [FEHLER_SPEICHERN], 'genau der Fehlersatz');
    assert.deepEqual(l.geoeffnet, anker ? [anker] : [], anker ? 'Show me oeffnet die Adresse trotzdem' : 'kein Oeffnen');
    // nichts gespeichert: der Stand ist noch der gebuchte, nicht abgestellt und nicht erledigt
    assert.equal(l.speicher.packNotiz.aus, false);
    assert.equal(l.speicher.packNotiz.erledigtTag, null);
    // ein erneutes Zeichnen im selben Oeffnen zeigt die Notiz nicht wieder (nie eine Notiz, die sich nicht wegklicken laesst)
    l.zustand.setWirft = false;
    l.zeichne();
    await bisDa(() => l.document.getElementById('pack-zeile'), 'Pack-Zeile nach erneutem Zeichnen');
    await kurz();
    assert.equal(l.document.getElementById('pack-notiz'), null);
    void aus;
  });
}

test('Abstellen mit gutem Speicher bucht aus true (Gegenprobe zum Fehlerfall)', async () => {
  const l = await neuerLauf();
  l.zeichne();
  await bisDa(() => l.document.getElementById('pack-notiz'), 'Notiz erscheint');
  l.klick('notiz-abstellen');
  await bisDa(() => l.document.getElementById('pack-zeile'), 'Pack-Zeile');
  assert.equal(l.speicher.packNotiz.aus, true);
  assert.deepEqual(gesetzteTexte(l.fehler), []);
  void PACK_NOTIZ_LEER;
});
