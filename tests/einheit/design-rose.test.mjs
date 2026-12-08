// Einheitstests Gestaltung "Rose" (Etappe 9, E9b): Kontraste, Leitern, Rundungen, Schriftdateien, Pruefsummen, tokens.css.
// Die Paare unten sind die Spezifikation: wer sie aendert, aendert einen Test.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { erzeugeTokensCss } from '../../scripts/design/tokens.mjs';
import {
  ROSE_DICHT,
  ROSE_DUNKEL,
  ROSE_FARBEN_DUNKEL,
  ROSE_FARBEN_HELL,
  ROSE_HANDY,
  ROSE_HELL,
  SCHRIFTEN,
  SCHRIFTEN_ROSE,
  WERTE,
  deklarationen,
} from '../../src/oberflaeche/design/werte.ts';

const wurzel = new URL('../../', import.meta.url);

// WCAG 2.x, eigene Kopie (design.test.mjs wird nicht importiert, sonst liefen dessen Tests doppelt).
function lum(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function kontrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const HELL = { ...ROSE_FARBEN_HELL };
const DUNKEL = { ...ROSE_FARBEN_HELL, ...ROSE_FARBEN_DUNKEL };

// Regeln: je Gruppe ein Mindestwert und Paare [Vordergrund, [Gruende]].
const TEXT = {
  name: 'Text',
  min: 4.5,
  paare: [
    ['f-text', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-text-leise', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-akzent-tief', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-fehler', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-akzent', ['f-grund', 'f-flaeche', 'f-puder-zart']],
    ['f-auf-akzent', ['f-akzent', 'f-akzent-tief']],
    ['f-schleier-wort', ['f-schleier-schwarz']],
    ['f-sticker-text', ['f-sticker-flaeche']],
  ],
};
const ZEICHEN = {
  name: 'Zeichen',
  min: 3,
  paare: [
    ['f-linie-steuer', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-fokus', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-akzent', ['f-grund', 'f-flaeche', 'f-puder', 'f-puder-zart', 'f-blase']],
    ['f-sticker-rand', ['f-sticker-flaeche']],
    ['f-sticker-rand-leise', ['f-sticker-flaeche']],
  ],
};
const REGELN = [TEXT, ZEICHEN];
// Zierde: vom 3-zu-1 ausgenommen, traegt keine Bedienung.
const ZIERDE = ['f-linie', 'f-karte-rand', 'f-blase-rand'];

/** Liefert eine Liste von Texten (leer = gut). */
function verstoesse(palette, regeln) {
  const aus = [];
  for (const r of regeln) {
    for (const [vorn, gruende] of r.paare) {
      for (const grund of gruende) {
        const k = kontrast(palette[vorn], palette[grund]);
        if (!(k >= r.min)) aus.push(`${r.name}: ${vorn} auf ${grund} gerechnet ${k.toFixed(2)}, verlangt ${r.min.toFixed(1)}`);
      }
    }
  }
  return aus;
}

const px = (w) => {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(w);
  assert.ok(m, `kein px-Wert: ${w}`);
  return Number(m[1]);
};
const SAETZE = { ROSE_HELL, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY };

test('Rechnung stimmt: Schwarz auf Weiss ist 21, Akzent auf Puder rund 4,39', () => {
  assert.ok(Math.abs(kontrast('#000000', '#ffffff') - 21) < 1e-9);
  const k = kontrast('#c2186b', '#fbd7e5');
  assert.ok(k > 4.38 && k < 4.4, k.toFixed(4));
});

test('Hell: alle Text- und Zeichenpaare halten ihre Kontraste', () => {
  assert.deepEqual(verstoesse(HELL, REGELN), []);
});

test('Dunkel: alle Text- und Zeichenpaare halten ihre Kontraste', () => {
  assert.deepEqual(verstoesse(DUNKEL, REGELN), []);
});

test('Regel: f-akzent ist nie Text auf f-puder oder f-blase, und das Verbot ist begruendet', () => {
  const grundeAkzent = TEXT.paare.filter(([v]) => v === 'f-akzent').flatMap(([, g]) => g);
  assert.ok(!grundeAkzent.includes('f-puder'));
  assert.ok(!grundeAkzent.includes('f-blase'));
  const k = kontrast(HELL['f-akzent'], HELL['f-puder']);
  assert.ok(k < 4.5, `f-akzent auf f-puder hell ${k.toFixed(2)}; wird der Akzent dunkler, Regel neu entscheiden`);
  assert.ok(kontrast(HELL['f-akzent'], HELL['f-blase']) < 4.5);
});

test('Vollstaendigkeit: jede Farbe ist in einem Paar oder Zierde, Dunkel hat die richtigen Schluessel, Werte sind klein geschriebenes Hex', () => {
  const imPaar = new Set();
  const vorn = new Set();
  for (const r of REGELN) {
    for (const [v, gs] of r.paare) {
      imPaar.add(v);
      vorn.add(v);
      gs.forEach((g) => imPaar.add(g));
    }
  }
  for (const k of Object.keys(ROSE_FARBEN_HELL)) assert.ok(imPaar.has(k) || ZIERDE.includes(k), `ohne Paar und nicht Zierde: ${k}`);
  for (const z of ZIERDE) {
    assert.ok(z in ROSE_FARBEN_HELL, z);
    assert.ok(!vorn.has(z), `${z} ist Zierde und steht als Vordergrund`);
  }
  const hellOhneSticker = Object.keys(ROSE_FARBEN_HELL).filter((k) => !k.startsWith('f-sticker-'));
  assert.deepEqual(Object.keys(ROSE_FARBEN_DUNKEL).sort(), hellOhneSticker.sort());
  assert.equal(Object.keys(ROSE_FARBEN_HELL).length - hellOhneSticker.length, 4);
  for (const pal of [ROSE_FARBEN_HELL, ROSE_FARBEN_DUNKEL]) {
    for (const [k, v] of Object.entries(pal)) {
      const ok = /^#[0-9a-f]{6}$/.test(v) || (v === 'transparent' && ZIERDE.includes(k));
      assert.ok(ok, `${k}: ${v}`);
    }
  }
});

test('Gegenprobe: der Pruefer faengt Fehler, die echte Palette besteht', () => {
  assert.deepEqual(verstoesse(HELL, REGELN), []);
  assert.deepEqual(verstoesse(DUNKEL, REGELN), []);
  const nur = (liste, schluessel) => {
    assert.ok(liste.length > 0, `kein Verstoss gemeldet fuer ${schluessel}`);
    for (const t of liste) assert.ok(t.includes(` ${schluessel} auf `), `fremder Verstoss: ${t}`);
  };
  // a) f-text-leise hell auf den Wert von f-linie
  const a = { ...HELL, 'f-text-leise': HELL['f-linie'] };
  const va = verstoesse(a, REGELN);
  nur(va, 'f-text-leise');
  assert.ok(va.some((t) => t.startsWith('Text: f-text-leise auf f-flaeche')), va.join('\n'));
  // b) f-linie-steuer hell auf den Wert von f-linie
  const b = { ...HELL, 'f-linie-steuer': HELL['f-linie'] };
  const vb = verstoesse(b, REGELN);
  nur(vb, 'f-linie-steuer');
  assert.ok(vb.some((t) => t.startsWith('Zeichen: f-linie-steuer auf f-flaeche')), vb.join('\n'));
  // c) f-fokus dunkel auf den Wert von f-grund dunkel
  const c = { ...DUNKEL, 'f-fokus': DUNKEL['f-grund'] };
  const vc = verstoesse(c, REGELN);
  nur(vc, 'f-fokus');
  assert.ok(vc.some((t) => t.includes('f-fokus auf f-grund gerechnet 1.00')), vc.join('\n'));
  // d) Regelkopie mit f-akzent als Text auf f-puder, echte helle Palette
  const regelnD = [
    { ...TEXT, paare: [...TEXT.paare, ['f-akzent', ['f-puder']]] },
    ZEICHEN,
  ];
  const vd = verstoesse(HELL, regelnD);
  assert.equal(vd.length, 1, vd.join('\n'));
  assert.ok(vd[0].includes('f-akzent auf f-puder gerechnet 4.39'), vd[0]);
  // e) f-auf-akzent dunkel auf Weiss
  const e = { ...DUNKEL, 'f-auf-akzent': '#ffffff' };
  const ve = verstoesse(e, REGELN);
  nur(ve, 'f-auf-akzent');
  assert.ok(ve.some((t) => t.includes('f-auf-akzent auf f-akzent gerechnet')), ve.join('\n'));
  // f) f-fehler dunkel auf den hellen Wert (E9c)
  const f = { ...DUNKEL, 'f-fehler': HELL['f-fehler'] };
  const vf = verstoesse(f, REGELN);
  nur(vf, 'f-fehler');
  assert.ok(vf.some((t) => t.startsWith('Text: f-fehler auf f-grund')), vf.join('\n'));
  // Die echten Objekte blieben unberuehrt.
  assert.equal(ROSE_FARBEN_HELL['f-text-leise'], '#74435a');
  assert.equal(ROSE_FARBEN_DUNKEL['f-fokus'], '#f3eef1');
});

test('Leitern: Abstaende, Luft, Schriftgroessen und Zeilenhoehen bleiben auf den Stufen', () => {
  const ABSTAND = [4, 8, 12, 16, 24, 32, 48, 64];
  for (const [name, satz] of Object.entries(SAETZE)) {
    for (const [k, v] of Object.entries(satz)) {
      if (k.startsWith('ab-') || k.startsWith('luft-')) assert.ok(ABSTAND.includes(px(v)), `${name} ${k}: ${v}`);
    }
  }
  const gHell = Object.entries(ROSE_HELL).filter(([k]) => /^g-\d/.test(k));
  assert.equal(gHell.length, 6);
  for (const [k, v] of gHell) assert.ok([12, 14, 16, 20, 28, 40].includes(px(v)), `hell ${k}: ${v}`);
  assert.equal(ROSE_HELL['g-schau'], '64px');
  for (const [k, v] of Object.entries(ROSE_HANDY)) {
    if (k.startsWith('g-')) {
      assert.ok([16, 18, 24, 32, 40].includes(px(v)), `handy ${k}: ${v}`);
      assert.ok(px(v) >= 16, `handy ${k} unter 16: ${v}`);
    }
  }
  const stufen = ['12', '14', '16', '20', '28', '40', 'schau'];
  const wirksam = {
    hell: ROSE_HELL,
    dicht: { ...ROSE_HELL, ...ROSE_DICHT },
    handy: { ...ROSE_HELL, ...ROSE_HANDY },
  };
  for (const [name, satz] of Object.entries(wirksam)) {
    for (const n of stufen) {
      assert.ok(px(satz[`z-${n}`]) >= px(satz[`g-${n}`]), `${name}: z-${n} ${satz[`z-${n}`]} kleiner als g-${n} ${satz[`g-${n}`]}`);
    }
  }
});

test('Rundungen: genau drei Ecken (8, 16, Pille), kein radius und kein r-', () => {
  const ecken = Object.entries(ROSE_HELL).filter(([k]) => k.startsWith('ecke-'));
  assert.deepEqual(Object.fromEntries(ecken), { 'ecke-steuer': '8px', 'ecke-flaeche': '16px', 'ecke-pille': '999px' });
  for (const [name, satz] of Object.entries(SAETZE)) {
    for (const k of Object.keys(satz)) {
      assert.ok(!k.includes('radius') && !k.startsWith('r-'), `${name}: ${k}`);
      if (k.startsWith('ecke-')) assert.ok(name === 'ROSE_HELL', `${name} aendert ${k}`);
    }
  }
});

// Wirksame Saetze: hell, dicht, handy, dicht mit handy, je auch mit ROSE_DUNKEL darueber.
function wirksameSaetze(hell = ROSE_HELL, dicht = ROSE_DICHT, handy = ROSE_HANDY, dunkel = ROSE_DUNKEL) {
  const basis = {
    hell: { ...hell },
    dicht: { ...hell, ...dicht },
    handy: { ...hell, ...handy },
    'dicht+handy': { ...hell, ...dicht, ...handy },
  };
  const aus = { ...basis };
  for (const [n, satz] of Object.entries(basis)) aus[`${n}+dunkel`] = { ...satz, ...dunkel };
  return aus;
}

/** Ziele, Fokusring und Dauer in jedem wirksamen Satz; liefert Verstoesse (leer = gut). */
function bedienungVerstoesse(saetze) {
  const aus = [];
  const zahl = (w) => {
    const m = /^(\d+(?:\.\d+)?)px$/.exec(String(w));
    return m ? Number(m[1]) : NaN;
  };
  for (const [name, satz] of Object.entries(saetze)) {
    const handy = name.includes('handy');
    const min = handy ? 48 : 44;
    for (const k of Object.keys(satz).filter((x) => x.startsWith('ziel'))) {
      if (!(zahl(satz[k]) >= min)) aus.push(`${name}: ${k} ${satz[k]} unter ${min}px`);
    }
    if (!(zahl(satz['ziel-haupt']) >= zahl(satz.ziel))) aus.push(`${name}: ziel-haupt ${satz['ziel-haupt']} kleiner als ziel ${satz.ziel}`);
    if (!(zahl(satz['ziel-gross']) >= zahl(satz['ziel-haupt']))) aus.push(`${name}: ziel-gross ${satz['ziel-gross']} kleiner als ziel-haupt ${satz['ziel-haupt']}`);
    for (const k of ['fokus-breite', 'fokus-abstand']) if (satz[k] !== '2px') aus.push(`${name}: ${k} ${satz[k]} statt 2px`);
    const m = /^(\d+)ms$/.exec(satz.dauer);
    if (!m || Number(m[1]) < 120 || Number(m[1]) > 240) aus.push(`${name}: dauer ${satz.dauer} ausserhalb 120 bis 240ms`);
    // Jeder weitere Zeitwert (Schluessel mit dauer im Namen oder Wert in ms oder s) steht unter derselben Grenze.
    for (const k of Object.keys(satz)) {
      if (k === 'dauer') continue;
      const w = String(satz[k]).trim();
      if (!k.includes('dauer') && !/^-?\d*\.?\d+m?s$/i.test(w)) continue;
      const z = /^(\d+)ms$/.exec(w);
      if (!z || Number(z[1]) < 120 || Number(z[1]) > 240) aus.push(`${name}: ${k} ${w} ausserhalb 120 bis 240ms`);
    }
  }
  return aus;
}

test('Bedienung: Ziele, Fokusring und Dauer in jedem wirksamen Satz', () => {
  const saetze = wirksameSaetze();
  assert.equal(Object.keys(saetze).length, 8);
  assert.deepEqual(bedienungVerstoesse(saetze), []);
});

test('Gegenprobe Bedienung: die Pruefung faengt zu kleine Ziele und einen falschen Fokusring', () => {
  const faelle = [
    ['ziel 40px in dicht', wirksameSaetze(ROSE_HELL, { ...ROSE_DICHT, ziel: '40px' })],
    ['fokus-breite 1px in handy', wirksameSaetze(ROSE_HELL, ROSE_DICHT, { ...ROSE_HANDY, 'fokus-breite': '1px' })],
    ['ziel-haupt 40px in hell', wirksameSaetze({ ...ROSE_HELL, 'ziel-haupt': '40px' })],
    ['ziel-gross 40px in hell', wirksameSaetze({ ...ROSE_HELL, 'ziel-gross': '40px' })],
    ['ziel 44px in handy', wirksameSaetze(ROSE_HELL, ROSE_DICHT, { ...ROSE_HANDY, ziel: '44px' })],
  ];
  for (const [name, saetze] of faelle) assert.ok(bedienungVerstoesse(saetze).length >= 1, `nicht gefangen: ${name}`);
  assert.deepEqual(bedienungVerstoesse(wirksameSaetze()), []);
});

test('Gegenprobe Bedienung: Dauer 100ms und 300ms werden gefangen, 120ms und 240ms gehen durch', () => {
  const mitDauer = (d) => wirksameSaetze({ ...ROSE_HELL, dauer: d });
  for (const d of ['100ms', '119ms', '241ms', '300ms', '0.2s']) {
    const v = bedienungVerstoesse(mitDauer(d));
    // Die Dauer steht im Grundsatz, also melden alle acht wirksamen Saetze.
    assert.equal(v.filter((t) => t.includes(`dauer ${d} ausserhalb`)).length, 8, `Dauer ${d} nicht in allen Saetzen gefangen: ${v.join(' | ')}`);
  }
  for (const d of ['120ms', '180ms', '240ms']) assert.deepEqual(bedienungVerstoesse(mitDauer(d)), [], `Dauer ${d} muss durchgehen`);
  // Eine Dauer nur im dunklen Satz zaehlt auch.
  const dunkelNur = wirksameSaetze(ROSE_HELL, ROSE_DICHT, ROSE_HANDY, { ...ROSE_DUNKEL, dauer: '300ms' });
  assert.equal(bedienungVerstoesse(dunkelNur).filter((t) => t.includes('dauer 300ms')).length, 4);
  // Ein zweiter Zeitwert unter anderem Schluessel faellt unter dieselbe Grenze, am Namen oder am Wert erkannt.
  for (const [k, w] of [['dauer-lang', '400ms'], ['dauer-kurz', '80ms'], ['dauer-lang', 'none'], ['uebergang', '400ms'], ['uebergang', '0.4s']]) {
    const v = bedienungVerstoesse(wirksameSaetze({ ...ROSE_HELL, [k]: w }));
    assert.equal(v.filter((t) => t.includes(`${k} ${w} ausserhalb`)).length, 8, `${k} ${w} nicht gefangen: ${v.join(' | ')}`);
  }
  assert.deepEqual(bedienungVerstoesse(wirksameSaetze({ ...ROSE_HELL, 'dauer-lang': '240ms', uebergang: '120ms' })), []);
  // Mindestzahl: die echte Tabelle hat genau einen Zeitwert, sonst waere die Schleife ohne Treffer gruen oder die Liste veraltet.
  const zeit = (satz) => Object.keys(satz).filter((k) => k.includes('dauer') || /^-?\d*\.?\d+m?s$/i.test(String(satz[k]).trim()));
  for (const [name, satz] of Object.entries(wirksameSaetze())) assert.deepEqual(zeit(satz), ['dauer'], name);
});

test('Gegenprobe Bedienung n5: ziel-haupt nie unter ziel, ziel-gross nie unter ziel-haupt, in jedem wirksamen Satz', () => {
  // Echte Tabelle: ziel <= ziel-haupt <= ziel-gross in allen acht wirksamen Saetzen (gemessen, nicht nur der Mindestwert).
  const px2 = (w) => Number(/^(\d+)px$/.exec(w)[1]);
  for (const [name, satz] of Object.entries(wirksameSaetze())) {
    assert.ok(px2(satz['ziel-haupt']) >= px2(satz.ziel), `${name}: ziel-haupt unter ziel`);
    assert.ok(px2(satz['ziel-gross']) >= px2(satz['ziel-haupt']), `${name}: ziel-gross unter ziel-haupt`);
  }
  // hell: ziel 48, ziel-haupt 46 (ueber dem Minimum 44, aber unter ziel): nur die Ordnung kann es fangen
  const a = bedienungVerstoesse(wirksameSaetze({ ...ROSE_HELL, ziel: '48px', 'ziel-haupt': '46px' }));
  assert.ok(a.some((t) => t.startsWith('hell: ziel-haupt 46px kleiner als ziel 48px')), a.join(' | '));
  assert.ok(!a.some((t) => t.includes('unter 44px')), 'der Fall darf nur die Ordnung verletzen: ' + a.join(' | '));
  // ziel-gross 50 unter ziel-haupt 52 (beide ueber dem Minimum)
  const b = bedienungVerstoesse(wirksameSaetze({ ...ROSE_HELL, 'ziel-haupt': '52px', 'ziel-gross': '50px' }));
  assert.ok(b.some((t) => t.startsWith('hell: ziel-gross 50px kleiner als ziel-haupt 52px')), b.join(' | '));
  assert.ok(!b.some((t) => t.includes('unter 44px')), b.join(' | '));
  // Handy: ziel-haupt 48 bei ziel 50 (Minimum am Handy 48); beide Werte stehen im Fall, er haengt nicht an der Tabelle
  const c = bedienungVerstoesse(wirksameSaetze(ROSE_HELL, ROSE_DICHT, { ...ROSE_HANDY, ziel: '50px', 'ziel-haupt': '48px' }));
  assert.ok(c.some((t) => t.startsWith('handy: ziel-haupt 48px kleiner als ziel 50px')), c.join(' | '));
  assert.ok(!c.some((t) => t.includes('unter 48px')), c.join(' | '));
});

/** Familien: Titel endet auf serif und nicht auf sans-serif, Text und Stimme enden auf sans-serif; liefert Verstoesse (leer = gut). */
function familienVerstoesse(satz) {
  const aus = [];
  if (!satz['fam-titel'].endsWith(', serif') || satz['fam-titel'].endsWith('sans-serif')) aus.push(`fam-titel endet nicht auf serif: ${satz['fam-titel']}`);
  for (const k of ['fam-text', 'fam-stimme']) if (!satz[k].endsWith(', sans-serif')) aus.push(`${k} endet nicht auf sans-serif: ${satz[k]}`);
  return aus;
}

test('Schema und Familien', () => {
  assert.equal(ROSE_HELL.schema, 'light');
  assert.equal(ROSE_DUNKEL.schema, 'dark');
  assert.ok(ROSE_HELL['fam-titel'].startsWith("'VEIL Serif'") && ROSE_HELL['fam-titel'].endsWith(', serif') && !ROSE_HELL['fam-titel'].endsWith('sans-serif'));
  for (const k of ['fam-text', 'fam-stimme']) {
    assert.ok(ROSE_HELL[k].startsWith("'VEIL Sans'") && ROSE_HELL[k].endsWith(', sans-serif'), k);
  }
  assert.deepEqual(familienVerstoesse(ROSE_HELL), []);
  // Gegenprobe: die Titelschrift mit sans-serif als Rueckfall faellt auf, auch die Textschriften mit serif
  assert.ok(familienVerstoesse({ ...ROSE_HELL, 'fam-titel': "'VEIL Serif', sans-serif" }).length === 1);
  assert.ok(familienVerstoesse({ ...ROSE_HELL, 'fam-text': "'VEIL Sans', serif" }).length === 1);
  assert.ok(familienVerstoesse({ ...ROSE_HELL, 'fam-stimme': "'VEIL Sans', Georgia" }).length === 1);
  const rose = new Set(SCHRIFTEN_ROSE.map((s) => s.familie));
  for (const k of ['fam-titel', 'fam-text', 'fam-stimme']) {
    const erste = /^'([^']+)'/.exec(ROSE_HELL[k])[1];
    assert.ok(rose.has(erste), `${k}: ${erste} fehlt in SCHRIFTEN_ROSE`);
  }
  const alt = new Set(SCHRIFTEN.map((s) => s.familie));
  for (const f of rose) assert.ok(!alt.has(f), `${f} heisst wie eine alte Familie`);
});

// E9c: Einzelwerte der Bausteine. Die neuen Mass-Schluessel stehen nur in ROSE_HELL.
const NEUE_MASSE = ['regler-spur', 'regler-griff', 'zeichen-mass', 'feld-zahl', 'feld-text', 'dialog-breite', 'prosa', 'ikon-strich', 'ikon-strich-stark'];

/** Pruefung der Einzelwerte an einem Satz von Saetzen; liefert Verstoesse (leer = gut). */
function einzelVerstoesse(hell, dicht, handy, dunkel) {
  const aus = [];
  const n = (w) => {
    const m = /^(\d+(?:\.\d+)?)px$/.exec(String(w));
    return m ? Number(m[1]) : NaN;
  };
  const gleich = (k, soll) => {
    if (hell[k] !== soll) aus.push(`${k} ist ${hell[k]} statt ${soll}`);
  };
  gleich('strich', '1px');
  gleich('strich-wahl', '2px');
  gleich('regler-spur', '4px');
  gleich('zeichen-mass', '28px');
  gleich('ikon-mass', '20px');
  gleich('ikon-mass-klein', '16px');
  if (!(n(hell['schalter-knopf']) < n(hell['schalter-h']))) aus.push('schalter-knopf nicht kleiner als schalter-h');
  if (!(n(hell['schalter-h']) < n(hell['schalter-b']))) aus.push('schalter-h nicht kleiner als schalter-b');
  const weg = n(hell['schalter-b']) - n(hell['schalter-knopf']) - (n(hell['schalter-h']) - n(hell['schalter-knopf']));
  if (n(hell['schalter-weg']) !== weg) aus.push(`schalter-weg ${hell['schalter-weg']} statt ${weg}px`);
  if (!(n(hell['regler-griff']) >= 20)) aus.push(`regler-griff ${hell['regler-griff']} unter 20px`);
  if (!(n(hell['regler-griff']) <= n(hell.ziel))) aus.push(`regler-griff ${hell['regler-griff']} ueber ziel`);
  for (const k of ['ikon-strich', 'ikon-strich-stark']) {
    const z = /^\d+(\.\d+)?$/.test(String(hell[k])) ? Number(hell[k]) : NaN;
    if (!(z >= 1 && z <= 2.5)) aus.push(`${k} ${hell[k]} ist keine Zahl zwischen 1 und 2,5`);
  }
  for (const [name, satz] of Object.entries(wirksameSaetze(hell, dicht, handy, dunkel))) {
    const min = n(satz.ziel) + 16;
    if (!(n(satz['kopf-hoehe']) >= min)) aus.push(`${name}: kopf-hoehe ${satz['kopf-hoehe']} unter ziel plus 16 (${min}px)`);
  }
  for (const [name, satz] of Object.entries({ ROSE_DICHT: dicht, ROSE_HANDY: handy, ROSE_DUNKEL: dunkel })) {
    for (const k of NEUE_MASSE) if (k in satz) aus.push(`${name} enthaelt ${k}`);
  }
  return aus;
}

test('Einzelwerte: Striche, Schalter, Regler, Zeichen, Kopfhoehe, neue Masse nur im Grundsatz', () => {
  assert.deepEqual(einzelVerstoesse(ROSE_HELL, ROSE_DICHT, ROSE_HANDY, ROSE_DUNKEL), []);
  for (const k of NEUE_MASSE) assert.ok(k in ROSE_HELL, `${k} fehlt in ROSE_HELL`);
  assert.equal(ROSE_HELL.strich, '1px');
  assert.equal(ROSE_HELL['strich-wahl'], '2px');
  assert.equal(ROSE_HELL['regler-spur'], '4px');
  assert.equal(ROSE_HELL['zeichen-mass'], '28px');
  assert.equal(ROSE_HELL['ikon-mass'], '20px');
  assert.equal(ROSE_HELL['ikon-mass-klein'], '16px');
  // Gegenproben auf Kopien: jede Abweichung wird gefangen und nennt den richtigen Wert
  const faelle = [
    ['strich 2px', { ...ROSE_HELL, strich: '2px' }, 'strich '],
    ['strich-wahl 3px', { ...ROSE_HELL, 'strich-wahl': '3px' }, 'strich-wahl'],
    ['schalter-knopf 24px', { ...ROSE_HELL, 'schalter-knopf': '24px' }, 'schalter-knopf'],
    ['schalter-h 50px', { ...ROSE_HELL, 'schalter-h': '50px' }, 'schalter-h'],
    ['schalter-weg 19px', { ...ROSE_HELL, 'schalter-weg': '19px' }, 'schalter-weg'],
    ['regler-griff 18px', { ...ROSE_HELL, 'regler-griff': '18px' }, 'regler-griff'],
    ['regler-griff 50px', { ...ROSE_HELL, 'regler-griff': '50px' }, 'regler-griff'],
    ['regler-spur 6px', { ...ROSE_HELL, 'regler-spur': '6px' }, 'regler-spur'],
    ['zeichen-mass 30px', { ...ROSE_HELL, 'zeichen-mass': '30px' }, 'zeichen-mass'],
    ['ikon-mass 24px', { ...ROSE_HELL, 'ikon-mass': '24px' }, 'ikon-mass '],
    ['ikon-mass-klein 14px', { ...ROSE_HELL, 'ikon-mass-klein': '14px' }, 'ikon-mass-klein'],
    ['ikon-strich 3', { ...ROSE_HELL, 'ikon-strich': '3' }, 'ikon-strich '],
    ['ikon-strich-stark 0.5', { ...ROSE_HELL, 'ikon-strich-stark': '0.5' }, 'ikon-strich-stark'],
    ['ikon-strich als Laenge', { ...ROSE_HELL, 'ikon-strich': '2px' }, 'ikon-strich '],
    ['kopf-hoehe 50px in hell', { ...ROSE_HELL, 'kopf-hoehe': '50px' }, 'kopf-hoehe'],
  ];
  for (const [name, hell, schluessel] of faelle) {
    const v = einzelVerstoesse(hell, ROSE_DICHT, ROSE_HANDY, ROSE_DUNKEL);
    assert.ok(v.some((t) => t.includes(schluessel)), `nicht gefangen: ${name} (${v.join(' | ')})`);
  }
  const vk = einzelVerstoesse(ROSE_HELL, ROSE_DICHT, { ...ROSE_HANDY, 'kopf-hoehe': '60px' }, ROSE_DUNKEL);
  assert.ok(vk.some((t) => t.startsWith('handy: kopf-hoehe')), vk.join(' | '));
  const vd = einzelVerstoesse(ROSE_HELL, { ...ROSE_DICHT, 'kopf-hoehe': '50px' }, ROSE_HANDY, ROSE_DUNKEL);
  assert.ok(vd.some((t) => t.startsWith('dicht: kopf-hoehe')), vd.join(' | '));
  for (const k of NEUE_MASSE) {
    for (const [satz, args] of [
      ['ROSE_DICHT', [ROSE_HELL, { ...ROSE_DICHT, [k]: '1px' }, ROSE_HANDY, ROSE_DUNKEL]],
      ['ROSE_HANDY', [ROSE_HELL, ROSE_DICHT, { ...ROSE_HANDY, [k]: '1px' }, ROSE_DUNKEL]],
      ['ROSE_DUNKEL', [ROSE_HELL, ROSE_DICHT, ROSE_HANDY, { ...ROSE_DUNKEL, [k]: '1px' }]],
    ]) {
      const v = einzelVerstoesse(...args);
      assert.ok(v.some((t) => t === `${satz} enthaelt ${k}`), `${satz} mit ${k} nicht gefangen`);
    }
  }
  // Die echten Objekte blieben unberuehrt.
  for (const k of NEUE_MASSE) assert.ok(!(k in ROSE_DICHT) && !(k in ROSE_HANDY) && !(k in ROSE_DUNKEL), k);
});

/** Erlaubte Schluessel je Satz; liefert Verstoesse (leer = gut). */
function schluesselVerstoesse(dicht, handy, dunkel) {
  const aus = [];
  const dunkelOk = new Set(['schema', ...Object.keys(ROSE_FARBEN_DUNKEL), 'schatten-vorschau', 'schatten-figur']);
  for (const k of Object.keys(dicht)) {
    if (!(k.startsWith('z-') || k.startsWith('luft-') || k === 'kopf-hoehe')) aus.push(`ROSE_DICHT: ${k} nicht erlaubt`);
  }
  for (const k of Object.keys(handy)) {
    if (!(k.startsWith('ziel') || k.startsWith('g-') || k.startsWith('z-') || k === 'kopf-hoehe')) aus.push(`ROSE_HANDY: ${k} nicht erlaubt`);
  }
  for (const k of Object.keys(dunkel)) if (!dunkelOk.has(k)) aus.push(`ROSE_DUNKEL: ${k} nicht erlaubt`);
  return aus;
}

test('Erlaubte Schluessel je Satz, mit Gegenprobe auf Kopien', () => {
  assert.deepEqual(schluesselVerstoesse(ROSE_DICHT, ROSE_HANDY, ROSE_DUNKEL), []);
  const v1 = schluesselVerstoesse({ ...ROSE_DICHT, 'ab-24': '16px' }, ROSE_HANDY, ROSE_DUNKEL);
  assert.ok(v1.length >= 1 && v1[0].includes('ab-24'), v1.join('\n'));
  const v2 = schluesselVerstoesse(ROSE_DICHT, { ...ROSE_HANDY, 'f-grund': '#000000' }, ROSE_DUNKEL);
  assert.ok(v2.length >= 1 && v2[0].includes('f-grund'), v2.join('\n'));
  const v3 = schluesselVerstoesse(ROSE_DICHT, ROSE_HANDY, { ...ROSE_DUNKEL, ziel: '44px' });
  assert.ok(v3.length >= 1);
});

test('Sauberkeit: keine Namen der alten Werte, nichts Fremdes, keine Verlaeufe, fremde Seiten unveraendert', () => {
  const alt = new Set(Object.keys(WERTE));
  for (const [name, satz] of Object.entries(SAETZE)) {
    for (const k of Object.keys(satz)) assert.ok(!alt.has(k), `${name}: ${k} gibt es schon in WERTE`);
  }
  for (const [name, satz] of Object.entries({ ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY })) {
    for (const k of Object.keys(satz)) assert.ok(k in ROSE_HELL, `${name}: ${k} fehlt in ROSE_HELL`);
  }
  for (const [name, satz] of Object.entries(SAETZE)) {
    for (const [k, v] of Object.entries(satz)) assert.ok(!/gradient\(|blur\(/.test(v), `${name} ${k}: ${v}`);
  }
  const d = deklarationen();
  for (const k of Object.keys(ROSE_HELL)) assert.ok(!new RegExp(`(^| )--v-${k}:`).test(d), `deklarationen() enthaelt --v-${k}`);
});

// Je Datei alles, was erwartet wird: Familie, Gewicht, Stil und Pruefsumme.
const ERWARTET = [
  { datei: 'schrift/serif-400.woff2', familie: 'VEIL Serif', gewicht: '400', stil: 'normal', sha256: 'b0a09e8fda805f4812ce74094c28da331b00a5c6633a25dd26aef7f5703381da' },
  { datei: 'schrift/sans-400.woff2', familie: 'VEIL Sans', gewicht: '400', stil: 'normal', sha256: 'faed39dfebd457a413ba0dbbf8066f52373fd3fe07805d889e10b1c0a6264641' },
  { datei: 'schrift/sans-500.woff2', familie: 'VEIL Sans', gewicht: '500', stil: 'normal', sha256: '41cffa0e4167a54cb2c9e0c095fcf67c4da83466bcb092ec09bed21a48d6af42' },
  { datei: 'schrift/sans-600.woff2', familie: 'VEIL Sans', gewicht: '600', stil: 'normal', sha256: '960f6ed3275e44704350112665f2c95b6342e5c9efefd0e08278cb335d46988a' },
  { datei: 'schrift/sans-700.woff2', familie: 'VEIL Sans', gewicht: '700', stil: 'normal', sha256: '21234b32dc14d88141363eeb7b51554e2d06f03abf7011388d256ddc96626cf7' },
  { datei: 'schrift/sans-500-kursiv.woff2', familie: 'VEIL Sans', gewicht: '500', stil: 'italic', sha256: '9bce943ef1390352233c9c7d7c430a1e2177036255f75c08628fb5243c542517' },
];

/** Vergleicht SCHRIFTEN_ROSE mit der festen Liste; liefert Verstoesse (leer = gut). */
function schriftVerstoesse(eintraege) {
  const aus = [];
  if (eintraege.length !== ERWARTET.length) aus.push(`${eintraege.length} Eintraege statt ${ERWARTET.length}`);
  for (const e of ERWARTET) {
    const gleiche = eintraege.filter((x) => x.datei === e.datei);
    if (gleiche.length !== 1) {
      aus.push(`${e.datei}: ${gleiche.length} Eintraege statt 1`);
      continue;
    }
    for (const f of ['familie', 'gewicht', 'stil']) if (gleiche[0][f] !== e[f]) aus.push(`${e.datei}: ${f} ${gleiche[0][f]} statt ${e[f]}`);
  }
  return aus;
}

test('Schriften: Familie, Gewicht und Stil gehoeren zur Datei, Gegenprobe mit vertauschten Dateien', () => {
  assert.deepEqual(schriftVerstoesse(SCHRIFTEN_ROSE), []);
  const kopie = SCHRIFTEN_ROSE.map((x) => ({ ...x }));
  const i = kopie.findIndex((x) => x.datei === 'schrift/serif-400.woff2');
  const j = kopie.findIndex((x) => x.datei === 'schrift/sans-400.woff2');
  [kopie[i].datei, kopie[j].datei] = [kopie[j].datei, kopie[i].datei];
  assert.ok(schriftVerstoesse(kopie).length >= 1);
  const doppelt = [...SCHRIFTEN_ROSE.slice(0, 5), { ...SCHRIFTEN_ROSE[0] }];
  assert.ok(schriftVerstoesse(doppelt).length >= 1);
  // n4: Tausch zweier Dateien gleicher Familie und gleichen Gewichts, nur der Stil ist verschieden (normal gegen kursiv)
  const stil = SCHRIFTEN_ROSE.map((x) => ({ ...x }));
  const n = stil.findIndex((x) => x.datei === 'schrift/sans-500.woff2');
  const k = stil.findIndex((x) => x.datei === 'schrift/sans-500-kursiv.woff2');
  assert.ok(n >= 0 && k >= 0 && n !== k, 'beide Dateien muessen in SCHRIFTEN_ROSE stehen');
  assert.equal(stil[n].familie, stil[k].familie);
  assert.equal(stil[n].gewicht, stil[k].gewicht);
  assert.notEqual(stil[n].stil, stil[k].stil);
  [stil[n].datei, stil[k].datei] = [stil[k].datei, stil[n].datei];
  const vs = schriftVerstoesse(stil);
  assert.equal(vs.length, 2, vs.join(' | '));
  assert.ok(vs.every((t) => t.includes(' stil ')), vs.join(' | '));
});

// g10: die beiden Schatten sind fest (Regel 5: ein weicher Schatten nur an der Vorschau, die Figur hell ohne).
const SCHATTEN_SOLL = {
  hell: {
    'schatten-vorschau': '0 1px 2px rgb(150 20 80 / 0.06), 0 16px 32px rgb(150 20 80 / 0.08)',
    'schatten-figur': 'none',
  },
  dunkel: {
    'schatten-vorschau': '0 1px 2px rgb(0 0 0 / 0.6), 0 16px 32px rgb(0 0 0 / 0.5)',
    'schatten-figur': 'drop-shadow(0 6px 14px rgb(0 0 0 / 0.6))',
  },
};

const SCHATTEN_WERT = /drop-shadow\(|-?\d+(?:\.\d+)?(?:px)?\s+-?\d+(?:\.\d+)?(?:px)?\s+\d+(?:\.\d+)?(?:px)?[^,]*(?:rgb|hsl|#)/i;

/** Schatten in den Rose-Saetzen gegen das Soll; liefert Verstoesse (leer = gut). */
function schattenVerstoesse(hell, dunkel, dicht, handy) {
  const aus = [];
  // Ein Schatten ist jeder Schluessel mit schatten im Namen und jeder Wert, der wie ein Schatten gebaut ist (drop-shadow oder drei Laengen mit Farbe).
  const schluessel = (satz) => Object.keys(satz).filter((k) => k.includes('schatten') || SCHATTEN_WERT.test(String(satz[k])));
  for (const [name, satz, soll] of [
    ['ROSE_HELL', hell, SCHATTEN_SOLL.hell],
    ['ROSE_DUNKEL', dunkel, SCHATTEN_SOLL.dunkel],
  ]) {
    const ist = schluessel(satz).sort();
    const erwartet = Object.keys(soll).sort();
    if (ist.join(',') !== erwartet.join(',')) aus.push(`${name}: Schatten-Schluessel ${ist.join(',')} statt ${erwartet.join(',')}`);
    for (const k of erwartet) if (satz[k] !== soll[k]) aus.push(`${name}: ${k} ist ${satz[k]} statt ${soll[k]}`);
  }
  for (const [name, satz] of [['ROSE_DICHT', dicht], ['ROSE_HANDY', handy]]) {
    for (const k of schluessel(satz)) aus.push(`${name}: ${k} nicht erlaubt`);
  }
  if (hell['schatten-figur'] === undefined || hell['schatten-figur'] !== 'none') aus.push('ROSE_HELL: schatten-figur ist nicht none');
  return aus;
}

test('Schatten: schatten-vorschau und schatten-figur mit festen Werten, hell und dunkel, sonst kein Schluessel mit schatten', () => {
  assert.deepEqual(schattenVerstoesse(ROSE_HELL, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), []);
  // Mindestzahl: genau zwei Schatten-Schluessel je Grundsatz und Dunkelsatz, sonst waere die Liste ohne Treffer gruen
  assert.equal(Object.keys(ROSE_HELL).filter((k) => k.startsWith('schatten')).length, 2);
  assert.equal(Object.keys(ROSE_DUNKEL).filter((k) => k.startsWith('schatten')).length, 2);
  // auch in den Farbtabellen steht keiner
  for (const k of [...Object.keys(ROSE_FARBEN_HELL), ...Object.keys(ROSE_FARBEN_DUNKEL)]) assert.ok(!k.includes('schatten'), k);
  for (const t of [ROSE_FARBEN_HELL, ROSE_FARBEN_DUNKEL]) for (const [k, w] of Object.entries(t)) assert.ok(!SCHATTEN_WERT.test(String(w)), `${k}: ${w}`);
  const treffer = (v, text) => assert.ok(v.some((t) => t.includes(text)), `nicht gefangen: ${text} (${v.join(' | ')})`);
  // ein geaenderter Wert, je Satz und Schluessel
  treffer(schattenVerstoesse({ ...ROSE_HELL, 'schatten-vorschau': '0 1px 2px rgb(150 20 80 / 0.07), 0 16px 32px rgb(150 20 80 / 0.08)' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: schatten-vorschau');
  treffer(schattenVerstoesse(ROSE_HELL, { ...ROSE_DUNKEL, 'schatten-vorschau': '0 1px 2px rgb(0 0 0 / 0.6), 0 16px 32px rgb(0 0 0 / 0.4)' }, ROSE_DICHT, ROSE_HANDY), 'ROSE_DUNKEL: schatten-vorschau');
  treffer(schattenVerstoesse(ROSE_HELL, { ...ROSE_DUNKEL, 'schatten-figur': 'drop-shadow(0 6px 14px rgb(0 0 0 / 0.5))' }, ROSE_DICHT, ROSE_HANDY), 'ROSE_DUNKEL: schatten-figur');
  // schatten-figur hell ungleich none
  const figur = schattenVerstoesse({ ...ROSE_HELL, 'schatten-figur': 'drop-shadow(0 2px 4px rgb(0 0 0 / 0.1))' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY);
  treffer(figur, 'ROSE_HELL: schatten-figur ist');
  treffer(figur, 'schatten-figur ist nicht none');
  // ein dritter Schatten-Schluessel in jedem Satz
  treffer(schattenVerstoesse({ ...ROSE_HELL, 'schatten-karte': 'none' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: Schatten-Schluessel');
  treffer(schattenVerstoesse(ROSE_HELL, { ...ROSE_DUNKEL, 'schatten-karte': 'none' }, ROSE_DICHT, ROSE_HANDY), 'ROSE_DUNKEL: Schatten-Schluessel');
  treffer(schattenVerstoesse(ROSE_HELL, ROSE_DUNKEL, { ...ROSE_DICHT, 'schatten-karte': 'none' }, ROSE_HANDY), 'ROSE_DICHT: schatten-karte');
  treffer(schattenVerstoesse(ROSE_HELL, ROSE_DUNKEL, ROSE_DICHT, { ...ROSE_HANDY, 'schatten-vorschau': 'none' }), 'ROSE_HANDY: schatten-vorschau');
  // ein fehlender Schluessel
  const ohne = { ...ROSE_HELL };
  delete ohne['schatten-figur'];
  treffer(schattenVerstoesse(ohne, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: Schatten-Schluessel');
  // ein Schatten unter anderem Namen: schatten nicht am Anfang, oder nur am Wert erkennbar
  treffer(schattenVerstoesse({ ...ROSE_HELL, 'karte-schatten': '0 1px 2px rgb(0 0 0 / 0.1)' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: Schatten-Schluessel');
  treffer(schattenVerstoesse({ ...ROSE_HELL, 'karte-schatten': 'none' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: Schatten-Schluessel');
  treffer(schattenVerstoesse({ ...ROSE_HELL, hebung: '0 1px 2px rgb(0 0 0 / 0.1)' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), 'ROSE_HELL: Schatten-Schluessel');
  treffer(schattenVerstoesse(ROSE_HELL, { ...ROSE_DUNKEL, hebung: 'drop-shadow(0 2px 4px #000)' }, ROSE_DICHT, ROSE_HANDY), 'ROSE_DUNKEL: Schatten-Schluessel');
  treffer(schattenVerstoesse(ROSE_HELL, ROSE_DUNKEL, { ...ROSE_DICHT, hebung: '0 4px 8px 0 #0003' }, ROSE_HANDY), 'ROSE_DICHT: hebung');
  treffer(schattenVerstoesse(ROSE_HELL, ROSE_DUNKEL, ROSE_DICHT, { ...ROSE_HANDY, hebung: '0 0 12px hsl(0 0% 0% / 0.2)' }), 'ROSE_HANDY: hebung');
  // kein Schatten: ein gewoehnlicher Wert unter neuem Namen bleibt unberuehrt
  assert.deepEqual(schattenVerstoesse({ ...ROSE_HELL, neu: '12px' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), []);
  assert.deepEqual(schattenVerstoesse({ ...ROSE_HELL, neu: '0 16px 0 24px' }, ROSE_DUNKEL, ROSE_DICHT, ROSE_HANDY), []);
});

test('Schriften: sechs woff2 mit Pruefsumme, zwei Lizenzen, Gewichte lieferbar, Summe im Rahmen', () => {
  let summe = 0;
  const dateien = new Set();
  for (const s of SCHRIFTEN_ROSE) {
    const p = new URL(`public/${s.datei}`, wurzel);
    assert.ok(existsSync(p), s.datei);
    const daten = readFileSync(p);
    assert.equal(daten.subarray(0, 4).toString('latin1'), 'wOF2', s.datei);
    summe += statSync(p).size;
    dateien.add(s.datei);
    const soll = ERWARTET.find((e) => e.datei === s.datei);
    assert.ok(soll, `unerwartete Datei ${s.datei}`);
    assert.equal(createHash('sha256').update(daten).digest('hex'), soll.sha256, `Pruefsumme ${s.datei}`);
  }
  assert.deepEqual([...dateien].sort(), ERWARTET.map((e) => e.datei).sort());
  for (const l of ['OFL-youngserif.txt', 'OFL-figtree.txt']) {
    const p = new URL(`public/schrift/${l}`, wurzel);
    assert.ok(existsSync(p), l);
    assert.match(readFileSync(p, 'utf8'), /SIL Open Font License/, l);
  }
  const alteSumme = SCHRIFTEN.reduce((a, s) => a + statSync(new URL(`public/${s.datei}`, wurzel)).size, 0);
  assert.ok(summe <= alteSumme + 150_000, `neue Dateien ${summe} Bytes, alte ${alteSumme}`);
  for (const [k, v] of Object.entries(ROSE_HELL)) {
    if (!k.startsWith('gw-')) continue;
    assert.ok(
      SCHRIFTEN_ROSE.some((s) => s.familie === 'VEIL Sans' && s.stil === 'normal' && s.gewicht === v),
      `${k} ${v}: kein Schnitt VEIL Sans normal`,
    );
  }
  assert.ok(SCHRIFTEN_ROSE.some((s) => s.familie === 'VEIL Sans' && s.gewicht === '500' && s.stil === 'italic'));
  assert.ok(SCHRIFTEN_ROSE.some((s) => s.familie === 'VEIL Serif' && s.gewicht === '400' && s.stil === 'normal'));
});

test('tokens.css: Schriften, helle Werte, dunkler Block nur im Dunkelblock, Luft und Handy da', () => {
  const css = readFileSync(new URL('src/oberflaeche/design/tokens.css', wurzel), 'utf8');
  assert.equal(css, erzeugeTokensCss());
  for (const s of SCHRIFTEN_ROSE) {
    const zeile = `@font-face { font-family: '${s.familie}'; font-style: ${s.stil}; font-weight: ${s.gewicht}; font-display: swap; src: url('/${s.datei}') format('woff2'); }`;
    assert.equal(css.split(zeile).length - 1, 1, zeile);
  }
  for (const [k, v] of Object.entries(ROSE_HELL)) assert.ok(css.includes(`  --v-${k}: ${v};\n`), `--v-${k}`);
  const von = css.indexOf('@media (prefers-color-scheme: dark) {');
  assert.ok(von > 0);
  const bis = css.indexOf('\n}\n', von);
  const dunkelBlock = css.slice(von, bis + 3);
  const ausserhalb = css.slice(0, von) + css.slice(bis + 3);
  for (const [k, v] of Object.entries(ROSE_DUNKEL)) {
    assert.ok(dunkelBlock.includes(`    --v-${k}: ${v};\n`), `dunkel --v-${k}`);
    if (v !== ROSE_HELL[k]) assert.ok(!ausserhalb.includes(`--v-${k}: ${v};`), `dunkler Wert von --v-${k} ausserhalb des Dunkelblocks`);
  }
  const dunkelGrund = ROSE_FARBEN_DUNKEL['f-grund'];
  assert.equal(dunkelGrund, '#131114');
  assert.ok(dunkelBlock.includes(dunkelGrund));
  assert.ok(!ausserhalb.includes(dunkelGrund), 'dunkler Grund ausserhalb des Dunkelblocks');
  for (const [attr, satz] of [
    [":root[data-luft='dicht'] {", ROSE_DICHT],
    [":root[data-handy='1'] {", ROSE_HANDY],
  ]) {
    const a = css.indexOf(attr);
    assert.ok(a > 0, attr);
    const e = css.indexOf('\n}', a);
    const block = css.slice(a, e);
    for (const [k, v] of Object.entries(satz)) assert.ok(block.includes(`  --v-${k}: ${v};`), `${attr} --v-${k}`);
  }
});
