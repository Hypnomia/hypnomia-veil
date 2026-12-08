// Gemeinsame Messung fuer die Optik-Tests von Popup, Willkommen und Hilfe (Etappe 9 Schritt E9f, Regeln 2 und 10): Fokusring, Kontrast, Fingerziele.
// `MESS_QUELLE` ist Quelltext fuer den Seitenkontext (Playwright `evaluate(MESS_QUELLE)`, Selenium `executeScript(MESS_QUELLE)`): er legt
// `window.__veilMess` an. Die Messung hinterlaesst nichts in der Seite (eine Probe fuer die Soll-Farbe und eine Probe-Regel fuer den Platzhalter werden angelegt und sofort entfernt).
// Die Schwellen stehen hier und nur hier; sie kommen aus den Regeln (Plan Etappe 9 Abschnitt 3), nicht aus einer Messung.

export const TEXT_KONTRAST = 4.5; // Regel 2: Text gegen seinen Grund
export const RAND_KONTRAST = 3; // Regel 2: Rahmen, Symbole, Fokusring gegen den Grund
export const RING_BREITE = '2px'; // Regel 10
export const RING_ABSTAND = '2px'; // Regel 10
export const ZIEL = 44; // Regel 10: Fingerziel in CSS-Pixeln (am Handy 48, das misst E9g)

// Alles, was ein Mensch bedienen kann. Gesperrte und unsichtbare Elemente filtert die Messung.
export const BEDIENBAR = 'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"], [role="link"], [tabindex]:not([tabindex="-1"])';

// Reine Rechnung (Farbe lesen, mischen, Kontrast). Dieselben Funktionen laufen in Node (Einheitstest, Auswertung) und, als Quelltext
// eingesetzt, in der Seite. Sie duerfen deshalb nichts von aussen benutzen.
function rgb(s) {
  // rgb(r, g, b), rgba(r, g, b, a), rgb(r g b / a) und color(srgb r g b / a); alles andere ist ein Fehler (nie still eine Farbe raten)
  const t = String(s).trim();
  const deck = (a) => (a === undefined ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : +a);
  let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: deck(m[4]) };
  m = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (m) return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: deck(m[4]) };
  throw new Error('optik-mess: Farbe nicht lesbar: ' + t);
}
// vorn (mit Deckkraft) ueber einem deckenden Grund
function misch(v, h) {
  return { r: v.r * v.a + h.r * (1 - v.a), g: v.g * v.a + h.g * (1 - v.a), b: v.b * v.a + h.b * (1 - v.a), a: 1 };
}
function lum(c) {
  const k = (x) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : Math.pow((y + 0.055) / 1.055, 2.4); };
  return 0.2126 * k(c.r) + 0.7152 * k(c.g) + 0.0722 * k(c.b);
}
function kontrast(a, b) {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function alsText(c) { return 'rgb(' + Math.round(c.r) + ', ' + Math.round(c.g) + ', ' + Math.round(c.b) + ')'; }
const RECHNE_QUELLE = [rgb, misch, lum, kontrast, alsText].map(String).join('\n');

export const MESS_QUELLE = String.raw`(() => {
  ${RECHNE_QUELLE}
  const BEDIENBAR = ${JSON.stringify(BEDIENBAR)};
  const kennung = (e) => {
    const k = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '';
    const t = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + k + (t ? ' "' + t + '"' : '');
  };
  // Die Deckkraft, mit der ein Element gemalt wird: das Produkt der opacity von ihm und allen Vorfahren
  const deckkraft = (e) => {
    let d = 1;
    for (let x = e; x && x.nodeType === 1; x = x.parentElement) d *= parseFloat(getComputedStyle(x).opacity);
    return d;
  };
  // Sichtbar fuer das Auge: hat eine Flaeche, ist nicht ausgeblendet (visibility vererbt sich, der eigene Wert genuegt) und nicht ganz durchsichtig
  const sichtbar = (e) => {
    if (!e.getClientRects().length) return false;
    const v = getComputedStyle(e).visibility;
    if (v === 'hidden' || v === 'collapse') return false;
    return deckkraft(e) > 0;
  };
  // Der Grund, den das Auge hinter einem Element sieht: alle Hintergruende von der Wurzel bis zum Element uebereinander gelegt.
  // Ein Hintergrundbild oder Verlauf auf dem Weg macht die Messung ungueltig (bild: true); ohne deckenden Grund an der Wurzel ist sie ein Fehler.
  const grund = (e) => {
    const kette = [];
    for (let x = e; x && x.nodeType === 1; x = x.parentElement) kette.unshift(x);
    let g = null;
    let bild = false;
    for (const x of kette) {
      const c = getComputedStyle(x);
      const hatBild = !!c.backgroundImage && c.backgroundImage !== 'none';
      const f = rgb(c.backgroundColor);
      // Eine deckende Farbe verdeckt alles darunter (auch ein Bild weiter aussen); ein eigenes Bild liegt ueber der eigenen Farbe
      if (f.a === 1) { g = f; bild = hatBild; continue; }
      if (hatBild) bild = true;
      if (f.a === 0) continue;
      if (g === null) throw new Error('optik-mess: durchscheinender Grund ohne deckenden Grund darunter: ' + kennung(x));
      g = misch(f, g);
    }
    if (g === null) throw new Error('optik-mess: kein deckender Grund hinter ' + kennung(e));
    return { farbe: g, bild };
  };
  // Die Farbe, die ein Token (etwa --v-f-fokus) an diesem Element ergibt. Ein fehlendes Token ist ein Fehler (nie die geerbte Schriftfarbe).
  const soll = (e, token) => {
    const p = document.createElement('i');
    p.style.color = 'var(' + token + ', rgb(1, 2, 3))';
    e.append(p);
    const f = getComputedStyle(p).color;
    p.remove();
    if (f === 'rgb(1, 2, 3)') throw new Error('optik-mess: Token fehlt: ' + token);
    return f;
  };
  // Schneidet ein Vorfahr mit overflow den Ring ab? Der Ring reicht um Breite plus Abstand ueber das Element hinaus; jeder Vorfahr,
  // der in einer Richtung nicht "visible" ist, muss ihn in dieser Richtung ganz in seinem Innenkasten haben. Wurzel und body zaehlen nicht (Fenster).
  const beschnitten = (e, c) => {
    const ueber = (parseFloat(c.outlineWidth) || 0) + (parseFloat(c.outlineOffset) || 0);
    const r = e.getBoundingClientRect();
    for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) {
      const cx = getComputedStyle(x);
      const k = x.getBoundingClientRect();
      const links = k.left + x.clientLeft;
      const oben = k.top + x.clientTop;
      if (cx.overflowX !== 'visible' && (r.left - ueber < links - 0.5 || r.right + ueber > links + x.clientWidth + 0.5)) return kennung(x);
      if (cx.overflowY !== 'visible' && (r.top - ueber < oben - 0.5 || r.bottom + ueber > oben + x.clientHeight + 0.5)) return kennung(x);
    }
    return null;
  };
  // Der Fokusring eines Elements, so wie er gerade gezeichnet wird. Der Ring liegt ausserhalb des Elements, also auf dem Grund des Elternteils.
  // deckkraft unter 1 und beschnitten ungleich null machen die Messung ungueltig (die Wertung zaehlt beides als Fehler).
  const ring = (e) => {
    const c = getComputedStyle(e);
    const g = grund(e.parentElement || e);
    const stil = c.outlineStyle;
    const farbe = stil === 'none' ? null : misch(rgb(c.outlineColor), g.farbe);
    const sollFarbe = soll(e.parentElement || e, '--v-f-fokus');
    return {
      kennung: kennung(e), stil, breite: c.outlineWidth, abstand: c.outlineOffset, farbe: c.outlineColor, soll: sollFarbe,
      grund: alsText(g.farbe), bild: g.bild, deckkraft: deckkraft(e), beschnitten: stil === 'none' ? null : beschnitten(e, c),
      kontrast: farbe === null ? 0 : kontrast(farbe, g.farbe),
      sichtbarerFokus: e.matches(':focus-visible'),
    };
  };
  // Das Element, das gerade den Fokus hat (null, wenn der Fokus am Dokument oder ausserhalb liegt). Ist es selbst unsichtbar (ein Eingabefeld
  // mit opacity 0 unter einer gezeichneten Karte), dann traegt sein sichtbarer naechster Nachbar den Ring: gemessen wird der Traeger,
  // :focus-visible am Element mit Fokus. Ohne sichtbaren Traeger bleibt sichtbar false (die Wertung zaehlt das als Fehler).
  const fokus = () => {
    const e = document.activeElement;
    if (!e || e === document.body || e === document.documentElement) return null;
    const nachbar = e.nextElementSibling;
    const traeger = sichtbar(e) ? e : nachbar && sichtbar(nachbar) ? nachbar : e;
    const m = ring(traeger);
    return Object.assign(m, { kennung: kennung(e), traeger: traeger === e ? null : kennung(traeger), sichtbarerFokus: e.matches(':focus-visible'), bedienbar: e.matches(BEDIENBAR), sichtbar: sichtbar(traeger) });
  };
  // Alle sichtbaren, nicht gesperrten Bedienelemente unter einer Wurzel, mit Mass. Ein Verweis ueber mehrere Zeilen hat je Zeile ein Rechteck:
  // gemeldet wird das kleinste Mass (kleinste Breite, kleinste Hoehe), nie die Vereinigung. imText: ein Verweis mitten im Fliesstext.
  const ziele = (wurzelSel) => {
    const w = wurzelSel ? document.querySelector(wurzelSel) : document.body;
    if (!w) throw new Error('optik-mess: Wurzel fehlt: ' + wurzelSel);
    return [...w.querySelectorAll(BEDIENBAR)].filter((e) => sichtbar(e) && !e.matches(':disabled') && e.getAttribute('aria-disabled') !== 'true' && !e.closest('[inert]')).map((e) => {
      const kaesten = [...e.getClientRects()];
      const eltern = e.parentElement;
      const rest = eltern ? [...eltern.childNodes].some((n) => n !== e && n.nodeType === 3 && n.textContent.trim().length > 0) : false;
      return { kennung: kennung(e), b: Math.min(...kaesten.map((k) => k.width)), h: Math.min(...kaesten.map((k) => k.height)), zeilen: kaesten.length, imText: e.tagName === 'A' && getComputedStyle(e).display.startsWith('inline') && rest };
    });
  };
  // Liest der Browser die berechnete Farbe eines Platzhalters? Probe mit einer eigenen Regel; ohne sie wuerde ein Browser, der das
  // Pseudo-Element nicht kennt, still die Farbe des Feldes liefern.
  const platzhalterFarbe = (e) => {
    const blatt = new CSSStyleSheet();
    blatt.replaceSync('.veil-mess-probe::placeholder { color: rgb(1, 2, 3) !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, blatt];
    e.classList.add('veil-mess-probe');
    const probe = getComputedStyle(e, '::placeholder').color;
    e.classList.remove('veil-mess-probe');
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((b) => b !== blatt);
    if (probe !== 'rgb(1, 2, 3)') throw new Error('optik-mess: der Browser liest die Farbe des Platzhalters nicht (' + probe + ')');
    const c = getComputedStyle(e, '::placeholder');
    return { farbe: c.color, deckkraft: parseFloat(c.opacity) };
  };
  // Jeder sichtbare Text unter einer Wurzel, je Element einmal: Schriftfarbe gegen den Grund dahinter. Dazu der Platzhalter jedes leeren
  // Eingabefelds (Kennung mit dem Zusatz ::placeholder). deckkraft unter 1 macht die Messung ungueltig (die Wertung zaehlt es als Fehler).
  const texte = (wurzelSel) => {
    const w = wurzelSel ? document.querySelector(wurzelSel) : document.body;
    if (!w) throw new Error('optik-mess: Wurzel fehlt: ' + wurzelSel);
    const lauf = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
    const gesehen = new Set();
    const aus = [];
    for (let n = lauf.nextNode(); n; n = lauf.nextNode()) {
      const e = n.parentElement;
      if (!e || !n.textContent.trim() || gesehen.has(e) || !sichtbar(e) || e.closest('script, style, noscript')) continue;
      gesehen.add(e);
      const c = getComputedStyle(e);
      const g = grund(e);
      const f = misch(rgb(c.color), g.farbe);
      aus.push({ kennung: kennung(e), farbe: alsText(f), grund: alsText(g.farbe), bild: g.bild, deckkraft: deckkraft(e), kontrast: kontrast(f, g.farbe), groesse: parseFloat(c.fontSize), verweis: !!e.closest('a[href]'), platzhalter: false });
    }
    for (const e of w.querySelectorAll('input[placeholder], textarea[placeholder]')) {
      if (!sichtbar(e) || e.value !== '' || !e.getAttribute('placeholder').trim()) continue;
      const p = platzhalterFarbe(e);
      const g = grund(e);
      const f = misch(rgb(p.farbe), g.farbe);
      aus.push({ kennung: kennung(e) + ' ::placeholder', farbe: alsText(f), grund: alsText(g.farbe), bild: g.bild, deckkraft: deckkraft(e) * p.deckkraft, kontrast: kontrast(f, g.farbe), groesse: parseFloat(getComputedStyle(e).fontSize), verweis: false, platzhalter: true });
    }
    return aus;
  };
  // Der Rand eines Elements gegen den Grund um es herum (fuer Bedienraender, Regel 2)
  const rand = (e) => {
    const c = getComputedStyle(e);
    const g = grund(e.parentElement || e);
    const f = misch(rgb(c.borderTopColor), g.farbe);
    return { kennung: kennung(e), breite: c.borderTopWidth, farbe: alsText(f), grund: alsText(g.farbe), bild: g.bild, deckkraft: deckkraft(e), kontrast: kontrast(f, g.farbe) };
  };
  window.__veilMess = { rgb, misch, lum, kontrast, alsText, kennung, deckkraft, sichtbar, grund, soll, beschnitten, ring, fokus, ziele, texte, rand, BEDIENBAR };
  return true;
})()`;

// Die reine Rechnung fuer Node (Einheitstest und Auswertung im Test): dieselben Funktionen wie in der Seite.
export const rechne = { rgb, misch, lum, kontrast, alsText };

// Wertet einen gemessenen Ring aus. Leere Liste = in Ordnung. `m` ist ein Ergebnis von `__veilMess.fokus()` oder `ring()`.
export function wertungRing(m) {
  if (!m) return ['kein Element mit Fokus'];
  const f = [];
  const wo = m.traeger ? `${m.kennung} (Ring an ${m.traeger})` : m.kennung;
  if (m.sichtbar === false) f.push(`${wo}: weder das Element mit Fokus noch ein Traeger des Rings ist sichtbar`);
  if (!m.sichtbarerFokus) f.push(`${wo}: kein :focus-visible`);
  if (m.stil !== 'solid') f.push(`${wo}: Stil ${m.stil} statt solid`);
  if (m.breite !== RING_BREITE) f.push(`${wo}: Breite ${m.breite} statt ${RING_BREITE}`);
  if (m.abstand !== RING_ABSTAND) f.push(`${wo}: Abstand ${m.abstand} statt ${RING_ABSTAND}`);
  if (m.farbe !== m.soll) f.push(`${wo}: Farbe ${m.farbe} statt f-fokus ${m.soll}`);
  if (m.bild) f.push(`${wo}: Grund mit Bild oder Verlauf, Kontrast nicht messbar`);
  if (!(m.deckkraft >= 1)) f.push(`${wo}: Deckkraft ${m.deckkraft} unter 1, Kontrast nicht messbar`);
  if (m.beschnitten) f.push(`${wo}: Ring abgeschnitten von ${m.beschnitten}`);
  if (!(m.kontrast >= RAND_KONTRAST)) f.push(`${wo}: Ring ${m.farbe} auf ${m.grund} nur ${Number(m.kontrast).toFixed(2)} zu 1 (mindestens ${RAND_KONTRAST})`);
  return f;
}

// Wertet gemessene Texte aus (Ergebnis von `__veilMess.texte()`). Leere Liste = in Ordnung.
export function wertungTexte(liste) {
  const f = [];
  for (const t of liste) {
    if (t.bild) f.push(`${t.kennung}: Grund mit Bild oder Verlauf, Kontrast nicht messbar`);
    else if (!(t.deckkraft >= 1)) f.push(`${t.kennung}: Deckkraft ${t.deckkraft} unter 1, Kontrast nicht messbar`);
    else if (!(t.kontrast >= TEXT_KONTRAST)) f.push(`${t.kennung}: ${t.farbe} auf ${t.grund} nur ${Number(t.kontrast).toFixed(2)} zu 1 (mindestens ${TEXT_KONTRAST})`);
  }
  return f;
}

// Wertet gemessene Ziele aus (Ergebnis von `__veilMess.ziele()`): jedes mindestens `mindest` breit und hoch. Leere Liste = in Ordnung.
export function wertungZiele(liste, mindest = ZIEL) {
  return liste.filter((z) => !(z.b >= mindest - 0.01) || !(z.h >= mindest - 0.01)).map((z) => `${z.kennung}: ${Number(z.b).toFixed(1)} mal ${Number(z.h).toFixed(1)} (mindestens ${mindest})${z.zeilen > 1 ? ` [kleinstes von ${z.zeilen} Zeilenrechtecken]` : ''}${z.imText ? ' [Verweis im Fliesstext]' : ''}`);
}
