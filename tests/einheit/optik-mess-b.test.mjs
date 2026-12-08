// Einheitstest fuer tests/gemeinsam/optik-mess-b.mjs: die Rechnung (Farbe lesen, mischen, Kontrast), die drei Wertungen mit ihren
// Grenzen und jede Messfunktion der Seite (ring, fokus, texte, ziele, rand, soll, sichtbar, deckkraft, beschnitten, grund), mit einer
// Attrappe der Seite statt eines Browsers: MESS_QUELLE laeuft darin wirklich. Die Pruefwerte sind so gewaehlt, dass sich verwechselbare
// Dinge unterscheiden (Ringbreite 3px gegen Abstand 2px, Schriftfarbe gegen Hintergrund gegen Rand gegen Ring, Hoehe gegen Breite,
// Grund des Elements gegen Grund des Elternteils, zwei Zeilenrechtecke mit verschiedenem Mass).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEDIENBAR, MESS_QUELLE, RAND_KONTRAST, RING_ABSTAND, RING_BREITE, TEXT_KONTRAST, ZIEL, rechne, wertungRing, wertungTexte, wertungZiele } from '../gemeinsam/optik-mess-b.mjs';

const { rgb, misch, kontrast, alsText } = rechne;
const WEISS = { r: 255, g: 255, b: 255, a: 1 };

test('Schwellen sind die der Regeln 2 und 10', () => {
  assert.equal(TEXT_KONTRAST, 4.5);
  assert.equal(RAND_KONTRAST, 3);
  assert.equal(RING_BREITE, '2px');
  assert.equal(RING_ABSTAND, '2px');
  assert.equal(ZIEL, 44);
});

test('rgb liest jede Schreibweise, die ein Browser als berechnete Farbe liefert', () => {
  assert.deepEqual(rgb('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(rgb('rgba(10, 20, 30, 0.5)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(rgb('rgb(10 20 30 / 50%)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(rgb('rgba(0, 0, 0, 0)'), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(rgb('color(srgb 1 0.5 0 / 0.25)'), { r: 255, g: 127.5, b: 0, a: 0.25 });
  assert.deepEqual(rgb('color(srgb 0 0 0)'), { r: 0, g: 0, b: 0, a: 1 });
});

test('rgb raet nie: unbekannte Schreibweisen sind ein Fehler', () => {
  for (const s of ['oklch(0.5 0.1 20)', 'transparent', '', 'red', '#ff0000', 'rgb(1, 2)']) assert.throws(() => rgb(s), /Farbe nicht lesbar/, s);
});

test('misch legt eine durchscheinende Farbe ueber einen deckenden Grund', () => {
  assert.deepEqual(misch({ r: 0, g: 0, b: 0, a: 0.5 }, WEISS), { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  assert.deepEqual(misch({ r: 10, g: 20, b: 30, a: 1 }, WEISS), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(misch({ r: 10, g: 20, b: 30, a: 0 }, WEISS), WEISS);
  assert.equal(alsText({ r: 127.5, g: 0.4, b: 254.6, a: 1 }), 'rgb(128, 0, 255)');
});

test('kontrast: bekannte Werte und die Grenze 4,5', () => {
  assert.equal(kontrast({ r: 0, g: 0, b: 0, a: 1 }, WEISS).toFixed(2), '21.00');
  assert.equal(kontrast(WEISS, WEISS), 1);
  // #767676 auf Weiss ist das bekannte dunkelste Grau, das 4,5 gerade schafft; #777777 schafft es nicht
  assert.ok(kontrast(rgb('rgb(118, 118, 118)'), WEISS) >= TEXT_KONTRAST);
  assert.ok(kontrast(rgb('rgb(119, 119, 119)'), WEISS) < TEXT_KONTRAST);
  // die Reihenfolge ist gleichgueltig
  assert.equal(kontrast(WEISS, rgb('rgb(118, 118, 118)')), kontrast(rgb('rgb(118, 118, 118)'), WEISS));
});

const RING_GUT = { kennung: 'button#x', stil: 'solid', breite: '2px', abstand: '2px', farbe: 'rgb(1, 2, 3)', soll: 'rgb(1, 2, 3)', grund: 'rgb(255, 255, 255)', bild: false, deckkraft: 1, beschnitten: null, kontrast: 3, sichtbarerFokus: true, traeger: null, sichtbar: true };

test('wertungRing: ein Ring nach Regel 10 besteht, jede einzelne Abweichung faellt auf', () => {
  assert.deepEqual(wertungRing(RING_GUT), []);
  assert.deepEqual(wertungRing(null), ['kein Element mit Fokus']);
  // Felder, die ein Ergebnis von ring() nicht hat (traeger, sichtbar), sind keine Abweichung
  const { traeger, sichtbar, ...nurRing } = RING_GUT;
  assert.deepEqual(wertungRing(nurRing), []);
  const faelle = [
    [{ stil: 'auto' }, /Stil auto statt solid/],
    [{ stil: 'none' }, /Stil none/],
    [{ breite: '1px' }, /Breite 1px statt 2px/],
    [{ breite: '3px' }, /Breite 3px/],
    [{ abstand: '0px' }, /Abstand 0px statt 2px/],
    [{ abstand: '-2px' }, /Abstand -2px/],
    [{ farbe: 'rgb(9, 9, 9)' }, /Farbe rgb\(9, 9, 9\) statt f-fokus/],
    [{ kontrast: 2.99 }, /nur 2\.99 zu 1/],
    [{ kontrast: Number.NaN }, /mindestens 3/],
    [{ bild: true }, /nicht messbar/],
    [{ sichtbarerFokus: false }, /kein :focus-visible/],
    [{ deckkraft: 0.99 }, /Deckkraft 0\.99 unter 1/],
    [{ deckkraft: 0 }, /Deckkraft 0 unter 1/],
    [{ deckkraft: Number.NaN }, /Deckkraft NaN unter 1/],
    [{ beschnitten: 'div#kasten.rahmen' }, /Ring abgeschnitten von div#kasten\.rahmen/],
    [{ sichtbar: false }, /weder das Element mit Fokus noch ein Traeger des Rings ist sichtbar/],
  ];
  for (const [anders, muster] of faelle) {
    const f = wertungRing({ ...RING_GUT, ...anders });
    assert.equal(f.length, 1, JSON.stringify(anders));
    assert.match(f[0], muster);
    assert.match(f[0], /button#x/);
  }
  // Deckkraft genau 1 und Kontrast genau 3 sind in Ordnung
  assert.deepEqual(wertungRing({ ...RING_GUT, deckkraft: 1, kontrast: 3 }), []);
});

test('wertungRing: mit Traeger nennt jede Meldung beide Kennungen, ohne Traeger keine', () => {
  const mit = wertungRing({ ...RING_GUT, traeger: 'span#t', stil: 'auto', beschnitten: 'div#k', sichtbar: false, deckkraft: 0.5 });
  assert.equal(mit.length, 4);
  for (const z of mit) assert.match(z, /^button#x \(Ring an span#t\): /);
  assert.deepEqual(wertungRing({ ...RING_GUT, traeger: 'span#t' }), []);
  const ohne = wertungRing({ ...RING_GUT, stil: 'auto' });
  assert.deepEqual(ohne, ['button#x: Stil auto statt solid']);
});

test('wertungRing: genauer Wortlaut der neuen Meldungen', () => {
  assert.deepEqual(wertungRing({ ...RING_GUT, deckkraft: 0.5 }), ['button#x: Deckkraft 0.5 unter 1, Kontrast nicht messbar']);
  assert.deepEqual(wertungRing({ ...RING_GUT, beschnitten: 'nav#n' }), ['button#x: Ring abgeschnitten von nav#n']);
  assert.deepEqual(wertungRing({ ...RING_GUT, sichtbar: false }), ['button#x: weder das Element mit Fokus noch ein Traeger des Rings ist sichtbar']);
});

const TEXT_GUT = { kennung: 'p', farbe: 'rgb(0, 0, 0)', grund: 'rgb(255, 255, 255)', bild: false, deckkraft: 1, kontrast: 4.5, groesse: 16, verweis: false, platzhalter: false };

test('wertungTexte: Grenze genau bei 4,5, ein Grund mit Bild ist nie in Ordnung', () => {
  const t = (anders) => ({ ...TEXT_GUT, ...anders });
  assert.deepEqual(wertungTexte([]), []);
  assert.deepEqual(wertungTexte([t({}), t({ kontrast: 21 })]), []);
  assert.equal(wertungTexte([t({ kontrast: 4.49 })]).length, 1);
  assert.match(wertungTexte([t({ kontrast: 4.49 })])[0], /nur 4\.49 zu 1/);
  assert.equal(wertungTexte([t({ kontrast: Number.NaN })]).length, 1);
  assert.match(wertungTexte([t({ kontrast: 21, bild: true })])[0], /nicht messbar/);
  assert.equal(wertungTexte([t({}), t({ kontrast: 1 }), t({ kontrast: 2 })]).length, 2);
});

test('wertungTexte: Deckkraft unter 1 macht die Messung ungueltig, auch NaN', () => {
  const t = (anders) => ({ ...TEXT_GUT, ...anders });
  assert.deepEqual(wertungTexte([t({ deckkraft: 0.5 })]), ['p: Deckkraft 0.5 unter 1, Kontrast nicht messbar']);
  assert.deepEqual(wertungTexte([t({ deckkraft: 0.99 })]), ['p: Deckkraft 0.99 unter 1, Kontrast nicht messbar']);
  assert.equal(wertungTexte([t({ deckkraft: Number.NaN })]).length, 1);
  assert.deepEqual(wertungTexte([t({ deckkraft: 1 })]), []);
  // je Text genau eine Meldung: Bild geht vor Deckkraft, Deckkraft vor Kontrast
  const nurBild = wertungTexte([t({ bild: true, deckkraft: 0.5, kontrast: 1 })]);
  assert.equal(nurBild.length, 1);
  assert.match(nurBild[0], /Grund mit Bild/);
  const nurDeck = wertungTexte([t({ deckkraft: 0.5, kontrast: 1 })]);
  assert.equal(nurDeck.length, 1);
  assert.match(nurDeck[0], /Deckkraft 0\.5/);
});

test('wertungZiele: Breite und Hoehe je mindestens 44, eine eigene Grenze ist moeglich', () => {
  const z = (b, h, imText = false, zeilen = 1) => ({ kennung: 'a', b, h, imText, zeilen });
  assert.deepEqual(wertungZiele([z(44, 44), z(300, 44), z(43.995, 44)]), []);
  assert.equal(wertungZiele([z(43.9, 44)]).length, 1);
  assert.equal(wertungZiele([z(44, 43.9)]).length, 1);
  assert.equal(wertungZiele([z(Number.NaN, 44)]).length, 1);
  assert.equal(wertungZiele([z(44, Number.NaN)]).length, 1);
  assert.match(wertungZiele([z(44, 20, true)])[0], /44\.0 mal 20\.0 \(mindestens 44\) \[Verweis im Fliesstext\]/);
  assert.equal(wertungZiele([z(44, 44)], 48).length, 1);
});

test('wertungZiele: bei mehreren Zeilenrechtecken steht der Zusatz, bei einem nicht', () => {
  const z = (zeilen, imText = false) => ({ kennung: 'a', b: 30, h: 44, imText, zeilen });
  assert.deepEqual(wertungZiele([z(2)]), ['a: 30.0 mal 44.0 (mindestens 44) [kleinstes von 2 Zeilenrechtecken]']);
  assert.deepEqual(wertungZiele([z(3, true)]), ['a: 30.0 mal 44.0 (mindestens 44) [kleinstes von 3 Zeilenrechtecken] [Verweis im Fliesstext]']);
  assert.deepEqual(wertungZiele([z(1)]), ['a: 30.0 mal 44.0 (mindestens 44)']);
});

test('BEDIENBAR: der ganze Wortlaut', () => {
  assert.equal(BEDIENBAR, 'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"], [role="link"], [tabindex]:not([tabindex="-1"])');
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Attrappe der Seite: Elemente als schlichte Objekte. Je Element eine Tabelle der Selektoren, die treffen (matches und closest fragen
// nur diese Tabelle, mit dem genauen Selektor-Text des Helfers), eine Tabelle der Tokens und die Stilangaben, aus denen
// getComputedStyle liest. Rechtecke, Kastenmasse und Kinder (Elemente und Textknoten) gibt der Test vor.
// ---------------------------------------------------------------------------------------------------------------------------------
const RECHTECK = { left: 0, top: 0, right: 100, bottom: 50, width: 100, height: 50 };
const KASTEN = { left: 0, top: 0, right: 100, bottom: 50 };

const el = (stil = {}, eltern = null, extra = {}) => {
  const e = {
    nodeType: 1, tagName: 'DIV', id: '', className: '', textContent: '', value: '', parentElement: eltern,
    attrs: {}, treffer: new Set(), tokens: {}, kinder: [], style: {}, platzhalter: null,
    clientLeft: 0, clientTop: 0, clientWidth: 100, clientHeight: 50, rects: [RECHTECK], box: KASTEN,
    stil: { ...stil },
    ...extra,
    get childNodes() { return e.kinder; },
    get nextElementSibling() {
      const p = e.parentElement;
      if (!p || !p.kinder) return null;
      const alle = p.kinder.filter((k) => k.nodeType === 1);
      return alle[alle.indexOf(e) + 1] || null;
    },
    getAttribute: (n) => (n in e.attrs ? e.attrs[n] : null),
    matches: (s) => e.treffer.has(s),
    closest: (s) => { for (let x = e; x && x.treffer; x = x.parentElement) if (x.treffer.has(s)) return x; return null; },
    querySelectorAll: (s) => {
      const aus = [];
      const geh = (x) => { for (const k of x.kinder) if (k.nodeType === 1) { if (k.treffer.has(s)) aus.push(k); geh(k); } };
      geh(e);
      return aus;
    },
    getClientRects: () => e.rects,
    getBoundingClientRect: () => e.box,
    classList: {
      add: (c) => { e.className = (e.className + ' ' + c).trim(); },
      remove: (c) => { e.className = e.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
    },
    append: (x) => { x.parentElement = e; e.kinder.push(x); },
    remove: () => { const p = e.parentElement; if (p) p.kinder.splice(p.kinder.indexOf(e), 1); e.parentElement = null; },
  };
  if (eltern) eltern.kinder.push(e);
  return e;
};
const text = (s, eltern) => { const t = { nodeType: 3, textContent: s, parentElement: eltern }; if (eltern) eltern.kinder.push(t); return t; };
const treffer = (...s) => new Set(s);

const STANDARD = {
  opacity: '1', visibility: 'visible', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', color: 'rgb(0, 0, 0)', display: 'block', fontSize: '16px',
  outlineStyle: 'none', outlineWidth: '0px', outlineOffset: '0px', outlineColor: 'rgb(0, 0, 0)', borderTopColor: 'rgb(0, 0, 0)', borderTopWidth: '0px', overflowX: 'visible', overflowY: 'visible',
};

// Eine ganze Seite: html (deckend weiss, Token f-fokus), body, getComputedStyle und die Klassen, die die Messung braucht.
const baue = () => {
  const html = el({ backgroundColor: 'rgb(255, 255, 255)' }, null, { tagName: 'HTML', tokens: { '--v-f-fokus': 'rgb(7, 8, 9)' } });
  const body = el({}, html, { tagName: 'BODY' });
  const wurzeln = {};
  const doc = {
    activeElement: body, body, documentElement: html, adoptedStyleSheets: [], wurzeln, pseudoKennt: true,
    createElement: (tag) => el({}, null, { tagName: tag.toUpperCase(), rects: [] }),
    querySelector: (s) => wurzeln[s] || null,
    createTreeWalker: (w, was) => {
      assert.equal(was, 4, 'NodeFilter.SHOW_TEXT');
      const liste = [];
      const geh = (x) => { for (const k of x.kinder) { if (k.nodeType === 3) liste.push(k); else geh(k); } };
      geh(w);
      let i = 0;
      return { nextNode: () => liste[i++] || null };
    },
  };
  const tokenVon = (e, name) => { for (let x = e; x && x.tokens; x = x.parentElement) if (name in x.tokens) return x.tokens[name]; return null; };
  const stilVon = (e, pseudo) => {
    if (!e || e.nodeType !== 1) throw new Error('Attrappe: getComputedStyle auf einem Knoten, der kein Element ist');
    if (pseudo === '::placeholder') {
      const kennt = doc.pseudoKennt && e.className.split(/\s+/).includes('veil-mess-probe')
        && doc.adoptedStyleSheets.some((b) => b.text.includes('.veil-mess-probe::placeholder') && b.text.includes('color: rgb(1, 2, 3)'));
      if (kennt) return { color: 'rgb(1, 2, 3)', opacity: '1' };
      return { color: 'rgb(117, 117, 117)', opacity: '1', ...(e.platzhalter || {}) };
    }
    const s = { ...STANDARD, ...e.stil };
    const f = e.style.color;
    if (typeof f === 'string' && f.startsWith('var(')) {
      const m = /^var\((--[\w-]+),\s*(.+)\)$/.exec(f);
      const t = tokenVon(e, m[1]);
      s.color = t === null ? m[2] : t;
    } else if (typeof f === 'string') s.color = f;
    return s;
  };
  class CSSStyleSheet { replaceSync(t) { this.text = t; } }
  const fenster = {};
  const wert = new Function('window', 'document', 'getComputedStyle', 'NodeFilter', 'CSSStyleSheet', `return ${MESS_QUELLE};`)(fenster, doc, stilVon, { SHOW_TEXT: 4 }, CSSStyleSheet);
  assert.equal(wert, true);
  return { m: fenster.__veilMess, doc, html, body };
};
const seite = () => baue().m;
const nur = (o, ...k) => Object.fromEntries(k.map((n) => [n, o[n]]));
const RING = { outlineStyle: 'solid', outlineWidth: '3px', outlineOffset: '2px', outlineColor: 'rgb(200, 0, 0)' };

test('MESS_QUELLE legt die Messung am Fenster an und liefert true', () => {
  const m = seite();
  for (const name of ['rgb', 'misch', 'lum', 'kontrast', 'alsText', 'kennung', 'deckkraft', 'sichtbar', 'grund', 'soll', 'beschnitten', 'ring', 'fokus', 'ziele', 'texte', 'rand']) assert.equal(typeof m[name], 'function', name);
  assert.equal(m.BEDIENBAR, BEDIENBAR);
  assert.deepEqual(Object.keys(m).sort(), ['BEDIENBAR', 'alsText', 'beschnitten', 'deckkraft', 'fokus', 'grund', 'kennung', 'kontrast', 'lum', 'misch', 'rand', 'rgb', 'ring', 'sichtbar', 'soll', 'texte', 'ziele']);
});

test('die Rechnung in der Seite ist dieselbe wie in Node', () => {
  const m = seite();
  assert.deepEqual(m.rgb('rgba(10, 20, 30, 0.5)'), rgb('rgba(10, 20, 30, 0.5)'));
  assert.throws(() => m.rgb('red'), /Farbe nicht lesbar/);
  const v = { r: 10, g: 20, b: 30, a: 0.5 };
  assert.deepEqual(m.misch(v, WEISS), misch(v, WEISS));
  assert.equal(m.kontrast(WEISS, v), kontrast(WEISS, v));
  assert.equal(m.lum(WEISS), 1);
  assert.equal(m.alsText({ r: 1.4, g: 2.6, b: 3, a: 1 }), 'rgb(1, 3, 3)');
});

test('kennung: Tag, id, Klassen, Beschriftung oder Text (gekuerzt)', () => {
  const m = seite();
  assert.equal(m.kennung(el({}, null, { tagName: 'BUTTON', id: 'x', className: ' eins   zwei ', textContent: '  Hallo \n  Welt ' })), 'button#x.eins.zwei "Hallo Welt"');
  assert.equal(m.kennung(el({}, null, { tagName: 'A', attrs: { 'aria-label': 'Schliessen' }, textContent: 'X' })), 'a "Schliessen"');
  assert.equal(m.kennung(el({}, null, { tagName: 'P', textContent: 'a'.repeat(40) })), 'p "' + 'a'.repeat(30) + '"');
  assert.equal(m.kennung(el({}, null, { tagName: 'SPAN' })), 'span');
  // ein SVG hat ein Objekt als className: keine Klassen
  assert.equal(m.kennung(el({}, null, { tagName: 'SVG', className: { baseVal: 'x' } })), 'svg');
  assert.equal(m.kennung(el({}, null, { tagName: 'I', className: '   ' })), 'i');
});

test('grund: Schichten von der Wurzel bis zum Element', () => {
  const m = seite();
  const wurzel = el({ backgroundColor: 'rgb(255, 255, 255)' });
  const karte = el({ backgroundColor: 'rgba(0, 0, 0, 0.5)' }, wurzel);
  const knopf = el({}, karte);
  assert.deepEqual(m.grund(wurzel), { farbe: { r: 255, g: 255, b: 255, a: 1 }, bild: false });
  assert.deepEqual(m.grund(knopf), { farbe: { r: 127.5, g: 127.5, b: 127.5, a: 1 }, bild: false });
  // eine deckende Flaeche verdeckt alles darunter
  const deckend = el({ backgroundColor: 'rgb(10, 20, 30)' }, karte);
  assert.deepEqual(m.grund(el({}, deckend)).farbe, { r: 10, g: 20, b: 30, a: 1 });
});

test('grund: ein Bild oder Verlauf macht die Messung ungueltig, ausser eine deckende Flaeche liegt darueber', () => {
  const m = seite();
  const wurzel = el({ backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'linear-gradient(red, blue)' });
  assert.equal(m.grund(wurzel).bild, true);
  assert.equal(m.grund(el({}, wurzel)).bild, true);
  const deckend = el({ backgroundColor: 'rgb(0, 0, 0)' }, wurzel);
  assert.equal(m.grund(el({}, deckend)).bild, false);
  const mitBild = el({ backgroundImage: 'url(x)' }, deckend);
  assert.equal(m.grund(mitBild).bild, true);
});

test('grund: ohne deckenden Grund ist die Messung ein Fehler (nie still Weiss annehmen)', () => {
  const m = seite();
  assert.throws(() => m.grund(el({})), /kein deckender Grund/);
  assert.throws(() => m.grund(el({ backgroundColor: 'rgba(0, 0, 0, 0.5)' })), /ohne deckenden Grund darunter/);
});

test('deckkraft: das Produkt der opacity von Element und Vorfahren, ein Fragment oberhalb zaehlt nicht', () => {
  const m = seite();
  const a = el({ opacity: '0.5' });
  const b = el({ opacity: '0.5' }, a);
  const c = el({ opacity: '1' }, b);
  assert.equal(m.deckkraft(a), 0.5);
  assert.equal(m.deckkraft(b), 0.25);
  assert.equal(m.deckkraft(c), 0.25);
  assert.equal(m.deckkraft(el({})), 1);
  // der Vorfahr allein (das Element selbst ist deckend) reicht
  assert.equal(m.deckkraft(el({}, a)), 0.5);
  // oberhalb endet die Kette bei einem Knoten, der kein Element ist (Shadow Root)
  const unten = el({ opacity: '0.5' });
  unten.parentElement = { nodeType: 11 };
  assert.equal(m.deckkraft(unten), 0.5);
});

test('sichtbar: Flaeche, visibility, Deckkraft (auch die eines Vorfahren)', () => {
  const { m, body } = baue();
  const ok = el({}, body);
  assert.equal(m.sichtbar(ok), true);
  assert.equal(m.sichtbar(el({}, body, { rects: [] })), false);
  assert.equal(m.sichtbar(el({ visibility: 'hidden' }, body)), false);
  assert.equal(m.sichtbar(el({ visibility: 'collapse' }, body)), false);
  assert.equal(m.sichtbar(el({ opacity: '0' }, body)), false);
  const duenn = el({ opacity: '0.01' }, body);
  assert.equal(m.sichtbar(duenn), true);
  // opacity 0 an einem Vorfahren macht auch das Kind unsichtbar
  const weg = el({ opacity: '0' }, body);
  assert.equal(m.sichtbar(el({}, weg)), false);
  // visibility erbt der Browser selbst: der eigene Wert genuegt, ein sichtbares Kind unter einem hidden-Element ist sichtbar
  const versteckt = el({ visibility: 'hidden' }, body);
  assert.equal(m.sichtbar(el({ visibility: 'visible' }, versteckt)), true);
});

test('soll: das Token an diesem Element, nahester Wert gewinnt, fehlendes Token ist ein Fehler, die Probe ist danach weg', () => {
  const { m, body } = baue();
  const aussen = el({}, body, { tokens: { '--v-f-x': 'rgb(11, 12, 13)' } });
  const innen = el({}, aussen, { tokens: { '--v-f-x': 'rgb(21, 22, 23)' } });
  const leer = el({}, aussen);
  assert.equal(m.soll(innen, '--v-f-x'), 'rgb(21, 22, 23)');
  assert.equal(m.soll(leer, '--v-f-x'), 'rgb(11, 12, 13)');
  assert.equal(m.soll(leer, '--v-f-fokus'), 'rgb(7, 8, 9)');
  assert.equal(innen.kinder.length, 0);
  assert.equal(leer.kinder.length, 0);
  assert.throws(() => m.soll(leer, '--v-f-fehlt'), /Token fehlt: --v-f-fehlt/);
  assert.equal(leer.kinder.length, 0, 'auch nach dem Fehler ist die Probe entfernt');
  assert.equal(aussen.kinder.length, 2);
});

// Ein Kasten mit overflow: Rand 1 px links, 3 px oben, Innenkasten links 1 bis 199, oben 3 bis 97
const kasten = (eltern, stil, extra = {}) => el(stil, eltern, { id: 'kasten', className: 'rahmen', box: { left: 0, top: 0, right: 200, bottom: 100 }, clientLeft: 1, clientTop: 3, clientWidth: 198, clientHeight: 94, ...extra });
const kind = (eltern, box) => el({}, eltern, { box: { left: 20, top: 20, right: 100, bottom: 60, ...box } });
const C = { outlineWidth: '3px', outlineOffset: '2px' };

test('beschnitten: waagerecht, senkrecht, gerade noch passend, nur die Richtung mit overflow', () => {
  const { m, body } = baue();
  const x = kasten(body, { overflowX: 'hidden' });
  // Ring reicht 3 + 2 = 5 px hinaus; Innenkasten links 1, Toleranz 0,5: links 5,5 passt, 5,4 nicht
  assert.equal(m.beschnitten(kind(x, { left: 5.5 }), C), null);
  assert.equal(m.beschnitten(kind(x, { left: 5.4 }), C), 'div#kasten.rahmen');
  // rechts endet der Innenkasten bei 199: 194,5 passt, 194,6 nicht
  assert.equal(m.beschnitten(kind(x, { right: 194.5 }), C), null);
  assert.equal(m.beschnitten(kind(x, { right: 194.6 }), C), 'div#kasten.rahmen');
  // nur waagerecht gesperrt: senkrechtes Ueberstehen ist erlaubt
  assert.equal(m.beschnitten(kind(x, { top: -50, bottom: 500 }), C), null);
  const y = kasten(body, { overflowY: 'auto' }, { id: 'senk' });
  // Innenkasten oben 3, unten 97: oben 7,5 passt, 7,4 nicht; unten 92,5 passt, 92,6 nicht
  assert.equal(m.beschnitten(kind(y, { top: 7.5 }), C), null);
  assert.equal(m.beschnitten(kind(y, { top: 7.4 }), C), 'div#senk.rahmen');
  assert.equal(m.beschnitten(kind(y, { bottom: 92.5 }), C), null);
  assert.equal(m.beschnitten(kind(y, { bottom: 92.6 }), C), 'div#senk.rahmen');
  // nur senkrecht gesperrt: waagerechtes Ueberstehen ist erlaubt
  assert.equal(m.beschnitten(kind(y, { left: -50, right: 500 }), C), null);
  // die Summe aus Breite und Abstand zaehlt, nicht eines von beiden
  assert.equal(m.beschnitten(kind(x, { left: 4 }), C), 'div#kasten.rahmen');
  assert.equal(m.beschnitten(kind(x, { left: 4 }), { outlineWidth: '3px', outlineOffset: '0px' }), null);
  assert.equal(m.beschnitten(kind(x, { left: 4 }), { outlineWidth: '0px', outlineOffset: '2px' }), null);
  // nicht lesbare Mass-Angaben zaehlen als 0
  assert.equal(m.beschnitten(kind(x, { left: 1 }), { outlineWidth: '', outlineOffset: 'auto' }), null);
});

test('beschnitten: jeder Vorfahr zaehlt (naechster zuerst), body und html nicht', () => {
  const { m, body, html } = baue();
  const aussen = kasten(body, { overflowX: 'hidden' }, { id: 'aussen' });
  const mitte = kasten(aussen, {}, { id: 'mitte' });
  assert.equal(m.beschnitten(kind(mitte, { left: 0 }), C), 'div#aussen.rahmen');
  const innen = kasten(aussen, { overflowX: 'scroll' }, { id: 'innen' });
  assert.equal(m.beschnitten(kind(innen, { left: 0 }), C), 'div#innen.rahmen');
  // body und html mit overflow schneiden nicht (das Fenster ist die Grenze)
  body.stil.overflowX = 'hidden';
  body.stil.overflowY = 'hidden';
  html.stil.overflowX = 'hidden';
  html.stil.overflowY = 'hidden';
  assert.equal(m.beschnitten(el({}, body, { box: { left: -50, top: -50, right: 500, bottom: 500 } }), C), null);
});

test('ring: Stil, Breite, Abstand, Farbe, Soll, Grund des Elternteils, Kontrast', () => {
  const { m, body } = baue();
  const eltern = el({ backgroundColor: 'rgb(10, 20, 30)', opacity: '0.5' }, body);
  const knopf = el({ ...RING, outlineColor: 'rgba(200, 0, 0, 0.5)', backgroundColor: 'rgb(250, 250, 250)', color: 'rgb(90, 91, 92)', borderTopColor: 'rgb(60, 61, 62)', opacity: '0.5' }, eltern,
    { tagName: 'BUTTON', id: 'k', textContent: 'Los', tokens: { '--v-f-fokus': 'rgb(9, 9, 9)' }, treffer: treffer(':focus-visible') });
  const r = m.ring(knopf);
  const erwartet = { kennung: 'button#k "Los"', stil: 'solid', breite: '3px', abstand: '2px', farbe: 'rgba(200, 0, 0, 0.5)', soll: 'rgb(7, 8, 9)', grund: 'rgb(10, 20, 30)', bild: false, deckkraft: 0.25, beschnitten: null, sichtbarerFokus: true };
  assert.deepEqual(nur(r, ...Object.keys(erwartet)), erwartet);
  // Kontrast der gemischten Ringfarbe (105, 10, 15) gegen den Grund des Elternteils (10, 20, 30)
  const g = { r: 10, g: 20, b: 30, a: 1 };
  assert.equal(r.kontrast, kontrast(misch({ r: 200, g: 0, b: 0, a: 0.5 }, g), g));
  assert.equal(r.kontrast.toFixed(2), '1.46');
  assert.deepEqual(eltern.kinder, [knopf], 'die Probe fuer das Soll ist wieder entfernt');
  // ohne :focus-visible
  knopf.treffer = treffer();
  assert.equal(m.ring(knopf).sichtbarerFokus, false);
});

test('ring: ein Element ohne Elternteil misst sich selbst; ein Bild im Grund und ein fehlendes Token werden gemeldet', () => {
  const { m, html } = baue();
  html.stil = { ...html.stil, ...RING, outlineColor: 'rgb(0, 0, 0)' };
  const r = m.ring(html);
  assert.equal(r.grund, 'rgb(255, 255, 255)');
  assert.equal(r.soll, 'rgb(7, 8, 9)');
  assert.equal(r.kontrast, 21);
  const bild = el({ backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'url(x)' }, html);
  assert.equal(m.ring(el(RING, bild)).bild, true);
  const ohneToken = el({ backgroundColor: 'rgb(255, 255, 255)' }, null);
  assert.throws(() => m.ring(el(RING, ohneToken)), /Token fehlt: --v-f-fokus/);
});

test('ring: beschnitten nennt den Vorfahren mit overflow, Stil none gibt Kontrast 0 und beschnitten null', () => {
  const { m, body } = baue();
  const k = kasten(body, { overflowX: 'hidden', backgroundColor: 'rgb(255, 255, 255)' });
  const knopf = kind(k, { left: 4 });
  knopf.stil = { ...RING };
  assert.equal(m.ring(knopf).beschnitten, 'div#kasten.rahmen');
  // Ring weiter innen: nicht beschnitten
  const innen = kind(k, { left: 30 });
  innen.stil = { ...RING };
  assert.equal(m.ring(innen).beschnitten, null);
  // ohne Ring (Stil none) nichts zu beschneiden und kein Kontrast
  const keiner = kind(k, { left: 0 });
  keiner.stil = { outlineStyle: 'none', outlineWidth: '3px', outlineOffset: '2px', outlineColor: 'rgb(250, 0, 0)' };
  const r = m.ring(keiner);
  assert.equal(r.stil, 'none');
  assert.equal(r.beschnitten, null);
  assert.equal(r.kontrast, 0);
  assert.equal(r.farbe, 'rgb(250, 0, 0)');
});

test('ring und wertungRing: ein echter Ring besteht, ein Ring mit Deckkraft unter 1 faellt auf', () => {
  const { m, body } = baue();
  const eltern = el({ backgroundColor: 'rgb(255, 255, 255)' }, body);
  const gut = el({ outlineStyle: 'solid', outlineWidth: '2px', outlineOffset: '2px', outlineColor: 'rgb(7, 8, 9)' }, eltern, { treffer: treffer(':focus-visible') });
  assert.deepEqual(wertungRing(m.ring(gut)), []);
  const blass = el({ outlineStyle: 'solid', outlineWidth: '2px', outlineOffset: '2px', outlineColor: 'rgb(7, 8, 9)', opacity: '0.5' }, eltern, { treffer: treffer(':focus-visible') });
  assert.match(wertungRing(m.ring(blass))[0], /Deckkraft 0\.5 unter 1/);
});

test('fokus: nichts bei body, html und ohne Element; das sichtbare Element misst sich selbst', () => {
  const { m, doc, body, html } = baue();
  assert.equal(m.fokus(), null);
  doc.activeElement = html;
  assert.equal(m.fokus(), null);
  doc.activeElement = null;
  assert.equal(m.fokus(), null);
  const eltern = el({ backgroundColor: 'rgb(10, 20, 30)' }, body);
  const knopf = el(RING, eltern, { tagName: 'BUTTON', id: 'k', textContent: 'Los', treffer: treffer(':focus-visible', BEDIENBAR) });
  el(RING, eltern, { tagName: 'BUTTON', id: 'nach', textContent: 'Nach' });
  doc.activeElement = knopf;
  const f = m.fokus();
  assert.deepEqual(nur(f, 'kennung', 'traeger', 'sichtbarerFokus', 'bedienbar', 'sichtbar', 'breite', 'abstand', 'grund'),
    { kennung: 'button#k "Los"', traeger: null, sichtbarerFokus: true, bedienbar: true, sichtbar: true, breite: '3px', abstand: '2px', grund: 'rgb(10, 20, 30)' });
  // nicht bedienbar, kein :focus-visible
  knopf.treffer = treffer();
  const g = m.fokus();
  assert.equal(g.bedienbar, false);
  assert.equal(g.sichtbarerFokus, false);
});

test('fokus: ist das Element unsichtbar, traegt der sichtbare naechste Nachbar den Ring', () => {
  const { m, doc, body } = baue();
  const eltern = el({ backgroundColor: 'rgb(10, 20, 30)' }, body);
  el({ ...RING, outlineWidth: '5px' }, eltern, { tagName: 'SPAN', id: 'davor', textContent: 'Davor' });
  const feld = el({ opacity: '0', outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '0px', outlineColor: 'rgb(1, 1, 1)' }, eltern, { tagName: 'INPUT', id: 'f', treffer: treffer(':focus-visible', BEDIENBAR) });
  text('zwischen', eltern);
  const karte = el(RING, eltern, { tagName: 'LABEL', id: 'karte', textContent: 'Karte' });
  doc.activeElement = feld;
  const f = m.fokus();
  assert.deepEqual(nur(f, 'kennung', 'traeger', 'breite', 'abstand', 'sichtbarerFokus', 'bedienbar', 'sichtbar'),
    { kennung: 'input#f', traeger: 'label#karte "Karte"', breite: '3px', abstand: '2px', sichtbarerFokus: true, bedienbar: true, sichtbar: true });
  assert.deepEqual(wertungRing(f).filter((z) => /Ring an label#karte/.test(z)).length, wertungRing(f).length);
  // ohne Flaeche, mit visibility hidden: ebenso unsichtbar
  feld.stil = { visibility: 'hidden' };
  assert.equal(m.fokus().traeger, 'label#karte "Karte"');
  feld.stil = {};
  feld.rects = [];
  assert.equal(m.fokus().traeger, 'label#karte "Karte"');
  // ein unsichtbarer Nachbar traegt nichts
  karte.stil = { ...RING, opacity: '0' };
  const leer = m.fokus();
  assert.equal(leer.traeger, null);
  assert.equal(leer.sichtbar, false);
  assert.equal(leer.kennung, 'input#f');
  assert.match(wertungRing(leer).join('\n'), /weder das Element mit Fokus noch ein Traeger/);
});

test('fokus: unsichtbar ohne naechsten Nachbarn (auch mit sichtbarem Vorgaenger) gibt sichtbar false', () => {
  const { m, doc, body } = baue();
  const eltern = el({ backgroundColor: 'rgb(10, 20, 30)' }, body);
  el(RING, eltern, { tagName: 'SPAN', id: 'davor' });
  const feld = el({ opacity: '0', outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '0px', outlineColor: 'rgb(1, 1, 1)' }, eltern, { tagName: 'INPUT', id: 'f' });
  doc.activeElement = feld;
  const f = m.fokus();
  assert.equal(f.traeger, null);
  assert.equal(f.sichtbar, false);
  assert.equal(f.breite, '1px');
});

test('texte: Schriftfarbe gegen den Grund, Mischung, Deckkraft, Verweis, jedes Element einmal, Leeres und Verstecktes fehlt', () => {
  const { m, doc, body } = baue();
  const w = el({}, body, { tagName: 'SECTION', id: 'w' });
  doc.wurzeln['#w'] = w;
  const a = el({ color: 'rgb(10, 20, 30)', backgroundColor: 'rgb(200, 210, 220)', borderTopColor: 'rgb(1, 1, 1)', fontSize: '18px' }, w, { tagName: 'P', id: 'a', textContent: 'Hallo' });
  text('Hallo', a);
  const b = el({ color: 'rgba(0, 0, 0, 0.5)' }, w, { tagName: 'P', id: 'b', textContent: 'Halb' });
  text('Halb', b);
  const c = el({ opacity: '0.5' }, w, { tagName: 'DIV', id: 'c' });
  const d = el({ opacity: '0.5' }, c, { tagName: 'P', id: 'd', textContent: 'Tief' });
  text('Tief', d);
  const l = el({}, w, { tagName: 'A', id: 'l', textContent: 'DirektLink', treffer: treffer('a[href]') });
  text('Direkt', l);
  const s = el({}, l, { tagName: 'SPAN', id: 's', textContent: 'Link' });
  text('Link', s);
  const mm = el({}, w, { tagName: 'P', id: 'm', textContent: 'ABC' });
  text('A', mm);
  const n = el({}, mm, { tagName: 'B', id: 'n', textContent: 'B' });
  text('B', n);
  text('C', mm);
  text('   \n ', el({}, w, { tagName: 'P', id: 'leer' }));
  text('Weg', el({}, w, { tagName: 'P', id: 'weg', rects: [] }));
  text('Versteckt', el({ visibility: 'hidden' }, w, { tagName: 'P', id: 'versteckt' }));
  text('Klecks', el({}, w, { tagName: 'STYLE', id: 'st', treffer: treffer('script, style, noscript') }));
  text('Skript', el({}, w, { tagName: 'SCRIPT', id: 'sk', treffer: treffer('script, style, noscript') }));
  w.kinder.push({ nodeType: 3, textContent: 'Waise', parentElement: null });
  const liste = m.texte('#w');
  assert.deepEqual(liste.map((t) => t.kennung.split(' ')[0]), ['p#a', 'p#b', 'p#d', 'a#l', 'span#s', 'p#m', 'b#n']);
  const von = (id) => liste.find((t) => t.kennung.startsWith(id));
  assert.deepEqual(von('p#a'), { kennung: 'p#a "Hallo"', farbe: 'rgb(10, 20, 30)', grund: 'rgb(200, 210, 220)', bild: false, deckkraft: 1, kontrast: kontrast(rgb('rgb(10, 20, 30)'), rgb('rgb(200, 210, 220)')), groesse: 18, verweis: false, platzhalter: false });
  assert.equal(von('p#a').kontrast.toFixed(2), '12.11');
  // durchscheinende Schrift (50 Prozent Schwarz auf Weiss) wird ueber den Grund gemischt
  assert.equal(von('p#b').farbe, 'rgb(128, 128, 128)');
  assert.equal(von('p#b').grund, 'rgb(255, 255, 255)');
  assert.equal(von('p#b').kontrast, kontrast({ r: 127.5, g: 127.5, b: 127.5, a: 1 }, WEISS));
  assert.equal(von('p#b').groesse, 16);
  // die Deckkraft ist das Produkt ueber die Vorfahren
  assert.equal(von('p#d').deckkraft, 0.25);
  assert.equal(von('p#a').deckkraft, 1);
  // Verweis: das Element im Verweis und der Verweis selbst
  assert.deepEqual(liste.map((t) => t.verweis), [false, false, false, true, true, false, false]);
  // ohne Wurzelangabe gilt der ganze body
  assert.equal(m.texte().length, 7);
  assert.throws(() => m.texte('#nix'), /Wurzel fehlt: #nix/);
});

test('texte: der Platzhalter eines leeren Feldes, mit der Farbe des Platzhalters, dem Grund des Feldes und der Deckkraft beider', () => {
  const { m, doc, body } = baue();
  const w = el({}, body, { tagName: 'SECTION', id: 'w' });
  doc.wurzeln['#w'] = w;
  const felder = treffer('input[placeholder], textarea[placeholder]');
  const eigen = { color: 'rgb(0, 0, 0)', backgroundColor: 'rgb(240, 240, 240)', opacity: '0.5', fontSize: '14px' };
  const i1 = el(eigen, w, { tagName: 'INPUT', id: 'i1', className: 'feld', treffer: felder, attrs: { placeholder: 'Name' }, platzhalter: { color: 'rgba(100, 100, 100, 0.5)', opacity: '0.6', fontSize: '20px' } });
  el({}, w, { tagName: 'INPUT', id: 'i2', treffer: felder, attrs: { placeholder: 'Voll' }, value: 'x' });
  el({}, w, { tagName: 'INPUT', id: 'i3', treffer: felder, attrs: { placeholder: '   ' } });
  el({}, w, { tagName: 'INPUT', id: 'i4', treffer: felder, attrs: { placeholder: 'Weg' }, rects: [] });
  el({ opacity: '0' }, w, { tagName: 'INPUT', id: 'i5', treffer: felder, attrs: { placeholder: 'Durchsichtig' } });
  el({}, w, { tagName: 'TEXTAREA', id: 't', treffer: felder, attrs: { placeholder: 'Text' } });
  doc.adoptedStyleSheets = [{ text: 'vorhanden' }];
  const liste = m.texte('#w');
  assert.deepEqual(liste.map((t) => t.kennung), ['input#i1.feld ::placeholder', 'textarea#t ::placeholder']);
  assert.deepEqual(liste[0], {
    kennung: 'input#i1.feld ::placeholder', farbe: 'rgb(170, 170, 170)', grund: 'rgb(240, 240, 240)', bild: false, deckkraft: 0.3,
    kontrast: kontrast({ r: 170, g: 170, b: 170, a: 1 }, { r: 240, g: 240, b: 240, a: 1 }), groesse: 14, verweis: false, platzhalter: true,
  });
  assert.equal(liste[0].kontrast.toFixed(2), '2.04');
  assert.equal(liste[1].platzhalter, true);
  assert.equal(liste[1].farbe, 'rgb(117, 117, 117)');
  // die Probe hinterlaesst nichts: Klasse weg, die eigene Regel weg, ein vorhandenes Blatt bleibt
  assert.equal(i1.className, 'feld');
  assert.deepEqual(doc.adoptedStyleSheets, [{ text: 'vorhanden' }]);
  // die Wertung zaehlt die Deckkraft unter 1 als Fehler
  assert.match(wertungTexte(liste).join('\n'), /input#i1\.feld ::placeholder: Deckkraft 0\.3 unter 1/);
});

test('texte: liest der Browser die Farbe des Platzhalters nicht, ist die Messung ein Fehler und die Probe ist trotzdem weg', () => {
  const { m, doc, body } = baue();
  const w = el({}, body, { tagName: 'SECTION', id: 'w' });
  doc.wurzeln['#w'] = w;
  const i = el({ backgroundColor: 'rgb(240, 240, 240)' }, w, { tagName: 'INPUT', id: 'i', className: 'feld', treffer: treffer('input[placeholder], textarea[placeholder]'), attrs: { placeholder: 'Name' }, platzhalter: { color: 'rgb(100, 100, 100)' } });
  doc.pseudoKennt = false;
  assert.throws(() => m.texte('#w'), /Browser liest die Farbe des Platzhalters nicht \(rgb\(100, 100, 100\)\)/);
  assert.equal(i.className, 'feld');
  assert.deepEqual(doc.adoptedStyleSheets, []);
  doc.pseudoKennt = true;
  assert.equal(m.texte('#w').length, 1);
});

test('rand: die Randfarbe gegen den Grund des Elternteils, mit Deckkraft', () => {
  const { m, body } = baue();
  const eltern = el({ backgroundColor: 'rgb(30, 40, 50)', opacity: '0.5' }, body);
  const knopf = el({ borderTopColor: 'rgba(255, 0, 0, 0.5)', borderTopWidth: '1px', color: 'rgb(9, 9, 9)', backgroundColor: 'rgb(5, 5, 5)', outlineColor: 'rgb(8, 8, 8)', opacity: '0.5' }, eltern, { tagName: 'BUTTON', id: 'r', textContent: 'Rand' });
  const r = m.rand(knopf);
  assert.deepEqual(r, { kennung: 'button#r "Rand"', breite: '1px', farbe: 'rgb(143, 20, 25)', grund: 'rgb(30, 40, 50)', bild: false, deckkraft: 0.25, kontrast: r.kontrast });
  const g = { r: 30, g: 40, b: 50, a: 1 };
  assert.equal(r.kontrast, kontrast(misch({ r: 255, g: 0, b: 0, a: 0.5 }, g), g));
  assert.equal(r.kontrast.toFixed(2), '1.62');
  // ohne Elternteil misst es den Grund des Elements selbst
  assert.equal(m.rand(el({ backgroundColor: 'rgb(1, 2, 3)', borderTopColor: 'rgb(4, 5, 6)' })).grund, 'rgb(1, 2, 3)');
});

test('ziele: nur sichtbare, nicht gesperrte Bedienelemente, das kleinste Zeilenrechteck, imText nur fuer a inline mit Text daneben', () => {
  const { m, doc, body } = baue();
  const w = el({}, body, { tagName: 'SECTION', id: 'w' });
  doc.wurzeln['#w'] = w;
  const B = () => treffer(BEDIENBAR);
  const rk = (b, h) => ({ left: 0, top: 0, right: b, bottom: h, width: b, height: h });
  el({}, w, { tagName: 'BUTTON', id: 'ok', textContent: 'OK', treffer: B(), rects: [rk(50, 40)] });
  // zwei Zeilenrechtecke: kleinste Breite 60, kleinste Hoehe 20, aus verschiedenen Rechtecken
  const pA = el({}, w, { tagName: 'P', id: 'pa' });
  text('Vorher ', pA);
  el({ display: 'inline' }, pA, { tagName: 'A', id: 'in', treffer: B(), rects: [rk(120, 20), rk(60, 30)] });
  // kein Fliesstext: nur Leerraum, Block, Schaltflaeche, anderes display, allein
  const pB = el({}, w, { tagName: 'P', id: 'pb' });
  text('  \n ', pB);
  el({ display: 'inline' }, pB, { tagName: 'A', id: 'leer', treffer: B() });
  const pC = el({}, w, { tagName: 'P', id: 'pc' });
  text('x', pC);
  el({ display: 'block' }, pC, { tagName: 'A', id: 'blk', treffer: B() });
  const pD = el({}, w, { tagName: 'P', id: 'pd' });
  text('x', pD);
  el({ display: 'inline' }, pD, { tagName: 'BUTTON', id: 'btn', treffer: B() });
  const pE = el({}, w, { tagName: 'P', id: 'pe' });
  text('x', pE);
  el({ display: 'flex' }, pE, { tagName: 'A', id: 'flex', treffer: B() });
  el({ display: 'inline' }, el({}, w, { tagName: 'P', id: 'pf' }), { tagName: 'A', id: 'solo', treffer: B() });
  // gesperrt oder unsichtbar: fehlt in der Liste
  el({}, w, { tagName: 'BUTTON', id: 'aus', treffer: treffer(BEDIENBAR, ':disabled') });
  el({}, w, { tagName: 'BUTTON', id: 'aria', treffer: B(), attrs: { 'aria-disabled': 'true' } });
  el({}, w, { tagName: 'BUTTON', id: 'aria2', treffer: B(), attrs: { 'aria-disabled': 'false' } });
  const sperre = el({}, w, { tagName: 'DIV', id: 'sperre', treffer: treffer('[inert]') });
  el({}, sperre, { tagName: 'BUTTON', id: 'drin', treffer: B() });
  el({}, w, { tagName: 'BUTTON', id: 'norect', treffer: B(), rects: [] });
  el({ visibility: 'hidden' }, w, { tagName: 'BUTTON', id: 'hid', treffer: B() });
  const duenn = el({ opacity: '0' }, w, { tagName: 'DIV', id: 'op0' });
  el({}, duenn, { tagName: 'BUTTON', id: 'imop0', treffer: B() });
  el({}, w, { tagName: 'DIV', id: 'plain' });
  const liste = m.ziele('#w');
  assert.deepEqual(liste.map((z) => z.kennung.split(' ')[0]), ['button#ok', 'a#in', 'a#leer', 'a#blk', 'button#btn', 'a#flex', 'a#solo', 'button#aria2']);
  const von = (id) => liste.find((z) => z.kennung.startsWith(id));
  assert.deepEqual(von('button#ok'), { kennung: 'button#ok "OK"', b: 50, h: 40, zeilen: 1, imText: false });
  assert.deepEqual(von('a#in'), { kennung: 'a#in', b: 60, h: 20, zeilen: 2, imText: true });
  for (const id of ['a#leer', 'a#blk', 'button#btn', 'a#flex', 'a#solo']) assert.equal(von(id).imText, false, id);
  // ohne Wurzelangabe gilt der ganze body; eine fehlende Wurzel ist ein Fehler
  assert.equal(m.ziele().length, liste.length);
  assert.throws(() => m.ziele('#nix'), /Wurzel fehlt: #nix/);
  // die Wertung zeigt das kleinste Mass und die Zeilenzahl
  assert.deepEqual(wertungZiele([von('a#in')]), ['a#in: 60.0 mal 20.0 (mindestens 44) [kleinstes von 2 Zeilenrechtecken] [Verweis im Fliesstext]']);
});
