// Suchtest ohne Browser fuer das CSS der Einstellungsseite in der Gestalt "Rose" (E9d, Vertrag Strom A Abschnitt 4): alle .css in entrypoints/options/ und presets-rose.css
// werden nach den Regeln unten durchsucht, jede Regel hat eine Gegenprobe auf einem kurzen CSS-Text, der sie verletzt. Muster wie bausteine-rose.test.mjs.
// Die Regeln unten sind die Spezifikation: wer sie aendert, aendert einen Test.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const wurzel = new URL('../../', import.meta.url);
const lies = (p) => readFileSync(new URL(p, wurzel), 'utf8');
const OPTIONEN = 'entrypoints/options/';
const DATEIEN = [...readdirSync(new URL(OPTIONEN, wurzel)).filter((n) => n.endsWith('.css')).map((n) => OPTIONEN + n), 'src/oberflaeche/design/presets-rose.css'].sort();
const TEXTE = new Map(DATEIEN.map((d) => [d, lies(d)]));
const TOKENS = lies('src/oberflaeche/design/tokens-rose.css');

// ---------- ein kleiner Zerleger fuer CSS (wie im Test der Bausteine) ----------
const ohneKommentare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import\s+[^;]+;/g, '');

function deklarationen(text) {
  const aus = [];
  let tiefe = 0;
  let anfang = 0;
  const schnitt = (stueck) => {
    const i = stueck.indexOf(':');
    if (i > 0) aus.push({ prop: stueck.slice(0, i).trim(), wert: stueck.slice(i + 1).trim() });
  };
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    if (z === '(') tiefe++;
    else if (z === ')') tiefe--;
    else if (z === ';' && tiefe === 0) {
      schnitt(text.slice(anfang, i));
      anfang = i + 1;
    }
  }
  if (text.slice(anfang).trim()) schnitt(text.slice(anfang));
  return aus;
}

/** Liefert { regeln: [{ selektoren, decls, media, kopf }], bilder: [{ kopf, innen }] }. */
function zerlege(css) {
  const text = ohneKommentare(css);
  const regeln = [];
  const bilder = [];
  const block = (t, media) => {
    let i = 0;
    while (i < t.length) {
      const j = t.indexOf('{', i);
      if (j < 0) break;
      const kopf = t.slice(i, j).trim();
      let d = 1;
      let k = j + 1;
      while (k < t.length && d > 0) {
        if (t[k] === '{') d++;
        else if (t[k] === '}') d--;
        k++;
      }
      const innen = t.slice(j + 1, k - 1);
      if (kopf.startsWith('@media')) block(innen, kopf.replace(/\s+/g, ' '));
      else if (kopf.startsWith('@keyframes')) bilder.push({ kopf, innen });
      else regeln.push({ selektoren: kopf.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean), decls: deklarationen(innen), media: media ?? null, kopf });
      i = k;
    }
  };
  block(text, null);
  return { regeln, bilder };
}

// Ersetzt jede aeusserste var(...) durch VAR (mit ausgeglichenen Klammern, auch bei tiefer Verschachtelung)
function ohneVar(wert) {
  const klein = wert.toLowerCase();
  let aus = '';
  let i = 0;
  while (i < wert.length) {
    if (klein.startsWith('var(', i) && !/[\w-]/.test(wert[i - 1] ?? ' ')) {
      let tiefe = 0;
      let k = i + 3;
      for (; k < wert.length; k++) {
        if (wert[k] === '(') tiefe++;
        else if (wert[k] === ')' && --tiefe === 0) break;
      }
      aus += 'VAR';
      i = k + 1;
    } else aus += wert[i++];
  }
  return aus;
}
// Alle Rueckfallwerte aller var(--x, WERT) in einem Wert, auch die verschachtelten (jedes var( wird einzeln gefunden)
function rueckfaelle(wert) {
  const klein = wert.toLowerCase();
  const aus = [];
  let i = 0;
  while ((i = klein.indexOf('var(', i)) >= 0) {
    if (/[\w-]/.test(wert[i - 1] ?? ' ')) { i += 4; continue; }
    let tiefe = 0;
    let komma = -1;
    let k = i + 3;
    for (; k < wert.length; k++) {
      const z = wert[k];
      if (z === '(') tiefe++;
      else if (z === ')' && --tiefe === 0) break;
      else if (z === ',' && tiefe === 1 && komma < 0) komma = k;
    }
    if (komma >= 0) aus.push(wert.slice(komma + 1, k).trim());
    i += 4;
  }
  return aus;
}
// Die vollstaendige Liste der benannten Farben aus CSS Color 4 (148 Namen). transparent und currentColor sind keine Namen dieser Liste und bleiben erlaubt.
const FARBNAMEN_LISTE = `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan
darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet
deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki
lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow
lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue
saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.split(/\s+/);
// nur ganze Woerter im Wert: nicht in Namen mit Bindestrich, nicht in laengeren Woertern (inline-flex, reddish)
const FARBNAMEN = new RegExp(`(?<![-\\w])(?:${FARBNAMEN_LISTE.join('|')})(?![-\\w])`, 'i');
const FARBFUNKTION = /(?<![-\w])(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|device-cmyk|contrast-color)\(/i;
const FARBHEX = /#[0-9a-fA-F]{3,8}\b/;
const FREIE_LAENGE = /(?<![\w.-])-?\d*\.?\d+(px|rem|em|pt|ch|ex|cm|mm|in|pc|q|lh|rlh|cap|ic|vmin|vmax|dvmin|dvmax|svmin|svmax|lvmin|lvmax|vw|vh|svh|lvh|dvh|svw|lvw|dvw|vi|vb|cqw|cqh|cqi|cqb|cqmin|cqmax|ms|s)\b/i;
// Ein Wert (oder ein Rueckfallwert) enthaelt eine Farbe: Hex, Farbfunktion oder Farbname. Der Rest von var() zaehlt nicht, seine Rueckfaelle werden einzeln geprueft.
const hatFarbe = (w) => { const o = ohneVar(w); return FARBHEX.test(o) || FARBFUNKTION.test(o) || FARBNAMEN.test(o); };
const hatFreieLaenge = (w) => FREIE_LAENGE.test(ohneVar(w));
// Die eine erlaubte Fenstergroesse: das Seitenmass `--b-fenster` (Hoehe des Fensters), aus dem die Navigation ihre groesste Hoehe rechnet.
const FENSTERMASS = { prop: '--b-fenster', wert: '100dvh' };
const istFenstermass = (d) => d.prop === FENSTERMASS.prop && d.wert.trim() === FENSTERMASS.wert;
const ERLAUBTE_BREITEN = new Set(['700px', '1000px', '1100px', '1200px']);
const ERLAUBTE_HOEHEN = new Set(['800px']);

// Namen, die das CSS selbst setzt oder die der Code setzt (grund.ts setzt --kopf-hoehe und --polster-oben an der Wurzel)
const vonCode = new Set(['--polster-oben', '--kopf-hoehe']);
const gesetzt = (css) => new Set([...ohneKommentare(css).matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1]));
const TOKEN_NAMEN = gesetzt(TOKENS);

// ---------- die Regeln, jede liefert eine Liste von Texten (leer = gut) ----------
function r1Farbe(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (hatFarbe(d.wert)) aus.push(`R1 Farbwert in ${r.kopf}: ${d.prop}: ${d.wert}`);
      // jeder Rueckfallwert (auch verschachtelt) wird wie eine Deklaration geprueft
      for (const f of rueckfaelle(d.wert)) if (hatFarbe(f)) aus.push(`R1 Farbwert als Rueckfall in ${r.kopf}: ${d.prop}: ${d.wert}`);
    }
  }
  for (const b of z.bilder) if (hatFarbe(b.innen) || rueckfaelle(b.innen).some(hatFarbe)) aus.push(`R1 Farbwert in ${b.kopf}`);
  return aus;
}
function r2Verlauf(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (/gradient\(/.test(d.wert)) aus.push(`R2 Verlauf in ${r.kopf}: ${d.prop}`);
    if (/^(-webkit-)?mask(-image)?$/.test(d.prop) || /^(-webkit-)?backdrop-filter$/.test(d.prop)) aus.push(`R2 ${d.prop} in ${r.kopf}`);
  }
  return aus;
}
// Grenzen einer @media-Zeile: jede Klammer ist Breite oder Hoehe, jede Zahl mit Einheit (px, em, rem, was auch immer) muss in der Liste stehen
function medienGrenzen(media) {
  const aus = [];
  for (const g of media.matchAll(/\(([^()]*)\)/g)) {
    const hoehe = /height/i.test(g[1]);
    for (const m of g[1].matchAll(/(\d*\.?\d+)\s*([a-zA-Z]+)/g)) aus.push({ grenze: `${parseFloat(m[1])}${m[2].toLowerCase()}`, hoehe });
  }
  return aus;
}
// Die Fenstergroesse gilt nur als `--b-fenster: 100dvh` in :root ausserhalb jeder @media-Lage; jede andere Fenstereinheit ist eine freie Laenge
const istFenstermassStelle = (r, d) => istFenstermass(d) && !r.media && r.selektoren.length === 1 && r.selektoren[0] === ':root';
function r3Laenge(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (!istFenstermassStelle(r, d) && hatFreieLaenge(d.wert)) aus.push(`R3 freie Laenge in ${r.kopf}: ${d.prop}: ${d.wert}`);
      for (const f of rueckfaelle(d.wert)) if (hatFreieLaenge(f)) aus.push(`R3 freie Laenge als Rueckfall in ${r.kopf}: ${d.prop}: ${d.wert}`);
    }
    if (r.media) {
      for (const m of medienGrenzen(r.media)) {
        if (!(m.hoehe ? ERLAUBTE_HOEHEN : ERLAUBTE_BREITEN).has(m.grenze)) aus.push(`R3 Grenze ${m.grenze} nicht erlaubt in ${r.media}`);
      }
    }
  }
  for (const b of z.bilder) if (hatFreieLaenge(b.innen) || rueckfaelle(b.innen).some(hatFreieLaenge)) aus.push(`R3 freie Laenge in ${b.kopf}`);
  if (/@container\b/i.test(ohneKommentare(css))) aus.push('R3 @container wird nicht geprueft und ist nicht erlaubt');
  return aus;
}
// Die eine Fenstergroesse kommt in allen Dateien zusammen genau einmal vor: in seite.css, in :root
const FENSTERDATEI = 'entrypoints/options/seite.css';
function r3Fenster(texte) {
  const stellen = [];
  for (const [datei, css] of texte) for (const r of zerlege(css).regeln) for (const d of r.decls) if (istFenstermass(d)) stellen.push({ datei, wo: `${r.media ?? ''} ${r.selektoren.join(', ')}`.trim() });
  if (stellen.length !== 1) return [`R3 ${FENSTERMASS.prop}: ${FENSTERMASS.wert} steht ${stellen.length} mal (erlaubt genau einmal): ${stellen.map((x) => `${x.datei} ${x.wo}`).join('; ')}`];
  const [s] = stellen;
  return s.datei === FENSTERDATEI && s.wo === ':root' ? [] : [`R3 ${FENSTERMASS.prop} steht in ${s.datei} bei "${s.wo}" (erlaubt: ${FENSTERDATEI}, :root)`];
}
function r4Zeit(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) for (const d of r.decls) {
    if (!/^(transition|animation)(-duration|-delay)?$/.test(d.prop)) continue;
    // jede Zeit ist --v-dauer, ein Vielfaches davon oder fehlt
    const rest = d.wert.replace(/calc\(var\(--v-dauer\) \* \d+\)/g, 'ZEIT').replace(/var\(--v-dauer\)/g, 'ZEIT');
    if (/\d+m?s\b/.test(rest) || FREIE_LAENGE.test(rest)) aus.push(`R4 freie Zeit in ${r.kopf}: ${d.prop}: ${d.wert}`);
    if (d.prop.endsWith('duration') || d.prop.endsWith('delay')) aus.push(`R4 ${d.prop} nur im Kurzwert, in ${r.kopf}`);
  }
  for (const b of z.bilder) if (/\d+m?s\b/.test(b.innen)) aus.push(`R4 freie Zeit in ${b.kopf}`);
  return aus;
}
const ALTE_NAMEN = [
  /--v-rosa-/, /--v-lav-/, /--v-a-\d/, /--v-r-(?:s|m|l|voll)\b/, /--v-fingerziel/, /--v-radius/, /--v-schatten(?!-vorschau\b|-figur\b)/, /--v-verlauf/,
  /VEIL Rounded/, /VEIL Text/, /--v-glas/, /--v-schrift-/, /--v-weiss/, /--v-leise/, /--v-rand\b/, /--v-dauer-kurz/,
  /(?<![\w-])--(?:grund|karte|text|leise|akzent|akzent-hell|pastell|linie|fokus|fehler|akzent-text|feld-rand|bahn-aus|leiste-hoehe|karte-platz)(?![\w-])/,
];
function r5AlteNamen(css) {
  const t = ohneKommentare(css);
  return ALTE_NAMEN.filter((re) => re.test(t)).map((re) => `R5 alter Name ${re}`);
}
// Alle Dateien zusammen: jede benutzte var(--v-...) steht in tokens-rose.css; jede andere var(--x) wird in den Dateien gesetzt oder vom Code (vonCode)
function r6Namen(css, bekannt) {
  const aus = [];
  const eigene = gesetzt(css);
  for (const m of ohneKommentare(css).matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
    const n = m[1];
    if (n.startsWith('--v-')) {
      if (!TOKEN_NAMEN.has(n) && !eigene.has(n) && !(bekannt ?? new Set()).has(n)) aus.push(`R6 unbekannte Variable ${n}`);
    } else if (!eigene.has(n) && !(bekannt ?? new Set()).has(n) && !vonCode.has(n)) aus.push(`R6 Variable ${n} wird nirgends gesetzt`);
  }
  return aus;
}
function r8Ecken(css) {
  const aus = [];
  const OK = new Set(['var(--v-ecke-steuer)', 'var(--v-ecke-flaeche)', '0', 'inherit']);
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (d.prop !== 'border-radius') continue;
    if (d.wert === 'var(--v-ecke-pille)') aus.push(`R8 Pille in ${r.kopf} (die Pille gehoert dem Schalter in rose.css)`);
    else if (!OK.has(d.wert)) aus.push(`R8 border-radius ${d.wert} in ${r.kopf}`);
  }
  return aus;
}
function r9Schalter(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const s of r.selektoren) {
    if (/label\.schalter(?![-\w])/.test(s) || /(?<![-\w])\.schalter(?![-\w])/.test(s) || /\.schalter\s+\.?(regler|text)\b/.test(s) || /(?<![-\w])\.regler(?![-\w])/.test(s)) aus.push(`R9 Regel der zweiten Schalter-Bauweise: ${s}`);
  }
  return aus;
}
function r10Linie(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (d.prop === 'box-shadow' && d.wert !== 'none') aus.push(`R10 box-shadow in ${r.kopf}`);
    if (d.prop === 'text-shadow' && d.wert !== 'none') aus.push(`R10 text-shadow in ${r.kopf}`);
    if (d.prop === 'filter' && /blur\(|drop-shadow\(/.test(d.wert)) aus.push(`R10 filter in ${r.kopf}`);
    if (d.prop === 'opacity' && !['0', '1'].includes(d.wert)) aus.push(`R10 opacity ${d.wert} in ${r.kopf} (gesperrt wird nie blass gemacht)`);
  }
  return aus;
}
// R11 hat zwei Teile. Der Sinn: das Attribut hidden verbirgt immer, auch gegen jede display-Regel der Seite.
// (a) Es gibt die Regel [hidden] { display: none !important; } einmal in seite.css, der Einstiegsdatei, die alle anderen Dateien einbindet; sie muss ausserhalb jeder @media-Lage stehen.
//     Die anderen Dateien brauchen sie nicht noch einmal (eine zweite Regel waere ausserdem ein Doppel nach R7).
// (b) In JEDER Datei: eine Regel mit dem Selektor [hidden] sagt nur display: none !important, und kein anderer Selektor setzt display mit !important auf etwas anderes als none,
//     denn bei gleichem !important entscheidet die Spezifitaet, und .x { display: flex !important } wuerde hidden schlagen.
function r11Hidden(css) {
  const r = zerlege(css).regeln.find((x) => x.selektoren.includes('[hidden]') && !x.media);
  const d = r?.decls.find((x) => x.prop === 'display');
  return d?.wert === 'none !important' ? [] : ['R11 [hidden] { display: none !important; } fehlt'];
}
function r11HiddenRein(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    for (const d of r.decls) {
      if (d.prop !== 'display') continue;
      const inkl = r.selektoren.includes('[hidden]');
      if (inkl && d.wert !== 'none !important') aus.push(`R11 [hidden] mit display: ${d.wert} in ${r.kopf}`);
      else if (!inkl && /!\s*important/i.test(d.wert) && !/^none\b/.test(d.wert)) aus.push(`R11 display ${d.wert} in ${r.kopf} schlaegt hidden`);
    }
  }
  return aus;
}
function r12Akzent(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const wert = (p) => r.decls.find((d) => d.prop === p)?.wert ?? '';
    if (wert('color') === 'var(--v-f-akzent)' && /var\(--v-f-(puder|blase)\)/.test(`${wert('background')} ${wert('background-color')}`)) aus.push(`R12 f-akzent als Text auf f-puder oder f-blase in ${r.kopf}`);
  }
  return aus;
}
function r13Schrift(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (d.prop === 'font' && d.wert !== 'inherit') aus.push(`R13 Kurzwert font in ${r.kopf}`);
    if (d.prop === 'font-size' && !/^var\(--v-g-[a-z0-9]+\)$/.test(d.wert)) aus.push(`R13 font-size ${d.wert} in ${r.kopf}`);
    if (d.prop === 'line-height' && !/^var\(--v-z-[a-z0-9]+\)$/.test(d.wert)) aus.push(`R13 line-height ${d.wert} in ${r.kopf}`);
    if (d.prop === 'font-weight' && !/^var\(--v-gw-[a-z]+\)$/.test(d.wert)) aus.push(`R13 font-weight ${d.wert} in ${r.kopf}`);
    if (d.prop === 'font-family' && !/^var\(--v-fam-(titel|text|stimme)\)$/.test(d.wert)) aus.push(`R13 font-family ${d.wert} in ${r.kopf}`);
  }
  return aus;
}
function r14Bewegung(css) {
  const z = zerlege(css);
  const hat = z.regeln.some((r) => r.media && /prefers-reduced-motion:\s*reduce/.test(r.media));
  const bewegt = z.regeln.some((r) => r.decls.some((d) => d.prop === 'transition' || d.prop === 'animation')) || z.bilder.length > 0;
  return bewegt && !hat ? ['R14 Bewegung ohne Block fuer prefers-reduced-motion'] : [];
}

// Regeln je Datei
const JE_DATEI = { r1Farbe, r2Verlauf, r3Laenge, r4Zeit, r5AlteNamen, r8Ecken, r9Schalter, r10Linie, r11HiddenRein, r12Akzent, r13Schrift, r14Bewegung };
// Regel ueber alle Dateien: kein Selektor zweimal in derselben Lage
// Schreibweise vereinheitlichen, damit dieselbe Auswahl in zwei Schreibweisen als Doppel zaehlt: Leerraum um > + ~ und Komma, Klammerinneres, Gross/Klein bei Elementnamen und Pseudonamen,
// Attribute ([a = 'b'] gleich [a="b"]). Klassen, IDs und Attributwerte bleiben Gross/Klein-genau, denn .A und .a sind verschiedene Klassen.
function normSel(sel) {
  const attr = [];
  let t = sel.replace(/\[([^\]]*)\]/g, (_, inner) => {
    const i = inner.trim().replace(/\s*([~|^$*]?=)\s*/, '$1').replace(/='([^']*)'/, '="$1"').replace(/=([A-Za-z_][\w-]*)(\s+[iIsS])?$/, '="$1"$2');
    attr.push(i);
    return `\u0001${attr.length - 1}\u0002`;
  });
  t = t.replace(/\s*([>+~,])\s*/g, '$1').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+/g, ' ').trim();
  t = t.replace(/(^|[ >+~(,])([A-Za-z][\w-]*)/g, (_, v, n) => v + n.toLowerCase()).replace(/(::?)([A-Za-z][\w-]*)/g, (_, c, n) => c + n.toLowerCase());
  return t.replace(/\u0001(\d+)\u0002/g, (_, n) => `[${attr[Number(n)]}]`);
}
const normMedia = (m) => (m ?? '').replace(/\s*([:()<>=,])\s*/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase();
// Regel ueber alle Dateien: kein Selektor zweimal in derselben Lage
function r7Doppelt(texte) {
  const aus = [];
  const gesehen = new Map();
  for (const [datei, css] of texte) {
    for (const r of zerlege(css).regeln) {
      for (const s of r.selektoren) {
        const schluessel = `${normMedia(r.media)} | ${normSel(s)}`;
        if (gesehen.has(schluessel)) aus.push(`R7 Selektor zweimal in derselben Lage: ${s}${r.media ? ` in ${r.media}` : ''} (${gesehen.get(schluessel)} und ${datei})`);
        else gesehen.set(schluessel, datei);
      }
    }
  }
  return aus;
}

// ---------- die echten Dateien ----------
test('Es gibt CSS-Dateien der Seite und presets-rose.css, style.css gibt es nicht mehr', () => {
  assert.ok(DATEIEN.includes('entrypoints/options/seite.css'));
  assert.ok(DATEIEN.includes('entrypoints/options/module.css'));
  assert.ok(DATEIEN.includes('src/oberflaeche/design/presets-rose.css'));
  assert.equal(existsSync(new URL(`${OPTIONEN}style.css`, wurzel)), false, 'style.css muss geloescht sein');
});

for (const [name, f] of Object.entries(JE_DATEI)) {
  test(`${name}: keine Datei verstoesst`, () => {
    const alle = [];
    for (const [datei, css] of TEXTE) for (const v of f(css)) alle.push(`${datei}: ${v}`);
    assert.deepEqual(alle, []);
  });
}
test('r6Namen: jede benutzte Variable ist bekannt', () => {
  const bekannt = new Set([...TEXTE.values()].flatMap((css) => [...gesetzt(css)]));
  const alle = [];
  for (const [datei, css] of TEXTE) for (const v of r6Namen(css, bekannt)) alle.push(`${datei}: ${v}`);
  assert.deepEqual(alle, []);
});
test('r7Doppelt: kein Selektor steht zweimal in derselben Lage', () => {
  assert.deepEqual(r7Doppelt(TEXTE), []);
});
test('r11Hidden: seite.css (die Einstiegsdatei) laesst hidden wirken', () => {
  assert.deepEqual(r11Hidden(TEXTE.get(FENSTERDATEI)), []);
});
test('r3Fenster: die Fenstergroesse steht genau einmal, in seite.css, in :root', () => {
  assert.deepEqual(r3Fenster(TEXTE), []);
});
test('Farbnamen-Liste: 148 Namen aus CSS Color 4, ohne Doppelte', () => {
  assert.equal(FARBNAMEN_LISTE.length, 148);
  assert.equal(new Set(FARBNAMEN_LISTE).size, 148);
});

test('R15: seite.css importiert in der festen Reihenfolge, keine Datei der Seite holt die alten Dateien', () => {
  const seite = TEXTE.get('entrypoints/options/seite.css');
  const imports = [...seite.matchAll(/@import\s+['"]([^'"]+)['"]\s*;/g)].map((m) => m[1]);
  assert.deepEqual(imports, [
    '../../src/oberflaeche/design/tokens-rose.css',
    '../../src/oberflaeche/bausteine/rose.css',
    '../../src/oberflaeche/design/presets-rose.css',
    './module.css',
    './demo.css',
  ]);
  assert.ok(/^\s*\/\*[\s\S]*?\*\/\s*@import/.test(seite) || seite.trimStart().startsWith('@import'), '@import steht vor den Regeln');
  for (const [datei, css] of TEXTE) {
    for (const m of css.matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
      assert.ok(!/\/(tokens|bausteine|presets)\.css$/.test(m[1]), `${datei} importiert die alte Datei ${m[1]}`);
    }
  }
  for (const i of imports) if (i !== './demo.css') assert.ok(existsSync(new URL(i, new URL(OPTIONEN, wurzel))), `${i} fehlt`);
});
test('R16: index.html bindet genau ./seite.css ein, nichts Altes', () => {
  const html = lies(`${OPTIONEN}index.html`);
  const links = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/g)].map((m) => /href=["']([^"']+)["']/.exec(m[0])?.[1]);
  assert.deepEqual(links, ['./seite.css']);
  assert.ok(!/style\.css|tokens\.css|bausteine\.css|presets\.css/.test(html));
  assert.ok(/<body[^>]*class=["'][^"']*\bv-seite\b/.test(html), 'body traegt die Klasse v-seite');
});

// ---------- Gegenproben: jede Regel findet einen kurzen Text, der sie verletzt, und laesst einen guten durch ----------
const GUT = '.red-box.gold > .tan { content: ""; }\n.b { margin: var(--x, 0); color: var(--v-f-text, var(--v-f-akzent)); border-color: var(--x, currentColor); background: var(--x, transparent); display: var(--x, inline-flex); width: calc(var(--x, var(--y, 0)) + var(--v-ab-8)); text-decoration: underline; cursor: pointer; white-space: nowrap; border: 0 solid var(--v-f-linie); }\n@media (max-width: 700px) and (max-height: 800px) { .b { margin: 0; } }\n@media (min-width: 1000px) and (max-width: 1200px) { .b { margin: 0; } }\n.a { color: var(--v-f-text); border-radius: var(--v-ecke-steuer); padding: 0 var(--v-ab-8); transition: color var(--v-dauer) var(--v-kurve); }\n@media (prefers-reduced-motion: reduce) { .a { transition-property: opacity; } }';
const GEGEN = {
  r1Farbe: ['.a { color: var(--v-f-text, rgb(1 2 3)); }', '.a { color: var(--v-f-text, rgba(0, 0, 0, .5)); }', '.a { color: var(--v-f-text, hsl(0 0% 0%)); }', '.a { color: var(--x, oklch(50% 0.1 20)); }', '.a { color: var(--x, color-mix(in srgb, red, blue)); }', '.a { color: var(--v-f-text, #abc); }', '.a { color: var(--v-f-text, rebeccapurple); }', '.a { color: var(--x, var(--y, tomato)); }', '.a { width: calc(var(--x, var(--y, lightgoldenrodyellow)) + 0); }', '.a { color: aliceblue; }', '.a { color: LightSlateGrey; }', '.a { color: darkolivegreen; }', '.a { color: whitesmoke; }', '.a { border: 0 solid yellowgreen; }', '.a { --x: papayawhip; }', '.a { background: light-dark(#fff, #000); }', '@keyframes k { from { color: red; } to { color: var(--v-f-text); } }', '.a { color: #fff; }', '.a { background: rgb(1 2 3); }', '.a { color: white; }', '.a { color: var(--v-f-text, #000); }', '.a { border: 1px solid hsl(0 0% 0%); }'],
  r2Verlauf: ['.a { background: linear-gradient(red, blue); }', '.a { mask-image: linear-gradient(black, transparent); }', '.a { backdrop-filter: blur(var(--v-ab-8)); }'],
  r3Laenge: ['.a { padding: var(--x, 12px); }', '.a { padding: var(--x, 1.5rem); }', '.a { padding: var(--x, 2em); }', '.a { padding: var(--x, var(--y, 3px)); }', '.a { padding: calc(var(--x, 0) + var(--y, 3px)); }', '.a { height: var(--x, 100vh); }', '.a { height: 100dvh; }', '.a { height: 50svh; }', '.a { width: 100vw; }', '.a { width: 10vmin; }', '.a { --b-x: 100dvh; }', '.a { --b-fenster: 100dvh; }', '@media (prefers-reduced-motion: reduce) { :root { --b-fenster: 100dvh; } }', ':root { --b-fenster: 90dvh; }', ':root { --b-fenster: 100vh; }', ':root { --b-fenster: calc(100dvh - 1px); }', '@keyframes k { from { width: var(--x, 4px); } to { width: 0; } }', '@media (max-width: 40em) { .a { color: var(--v-f-text); } }', '@media (min-width: 50rem) { .a { color: var(--v-f-text); } }', '@media (max-width: 700em) { .a { color: var(--v-f-text); } }', '@media (max-width: 43.75rem) { .a { color: var(--v-f-text); } }', '@media (max-width: 700px) and (max-height: 600px) { .a { color: var(--v-f-text); } }', '@media (max-height: 50em) { .a { color: var(--v-f-text); } }', '@media (width >= 700px) and (width <= 900px) { .a { color: var(--v-f-text); } }', '@media (min-width: 800px) { .a { color: var(--v-f-text); } }', '@container (min-width: 20em) { .a { color: var(--v-f-text); } }', '.a { padding: 12px; }', '.a { margin: 1.5rem; }', '.a { width: calc(100% - 20px); }', '.a { max-width: 60ch; }', '@media (max-width: 600px) { .a { color: var(--v-f-text); } }', '@media (height < 900px) { .a { color: var(--v-f-text); } }'],
  r4Zeit: ['.a { transition: color 200ms ease; }', '.a { animation: x 1s linear; }', '.a { transition-duration: var(--v-dauer); }', '.a { transition: color calc(var(--v-dauer) * 2) var(--v-kurve), opacity .3s; }'],
  r5AlteNamen: ['.a { color: var(--v-rosa-700); }', '.a { color: var(--v-lav-500); }', '.a { padding: var(--v-a-3); }', '.a { min-height: var(--v-fingerziel); }', '.a { border-radius: var(--v-r-m); }', '.a { box-shadow: var(--v-schatten); }', '.a { background: var(--v-verlauf-akzent); }', '.a { font-family: "VEIL Rounded"; }', '.a { font-family: "VEIL Text"; }', '.a { color: var(--grund); }', '.a { color: var(--karte); }', '.a { color: var(--akzent); }', '.a { color: var(--leise); }'],
  r8Ecken: ['.a { border-radius: 12px; }', '.a { border-radius: 50%; }', '.a { border-radius: var(--v-ecke-pille); }', '.a { border-radius: var(--v-ab-8); }'],
  r9Schalter: ['label.schalter { display: flex; }', '.schalter input { opacity: 0; }', '.schalter .regler { width: 1px; }', '.regler::after { content: ""; }'],
  r10Linie: ['.a { box-shadow: 0 1px var(--v-ab-4) var(--v-f-linie); }', '.a { filter: blur(var(--v-ab-4)); }', '.a { opacity: 0.5; }', '.a { text-shadow: var(--v-ab-4) var(--v-ab-4) var(--v-f-text); }'],
  r11HiddenRein: ['[hidden] { display: block !important; }', '[hidden] { display: none; }', '.a { display: flex !important; }', '.a[hidden] { display: grid !important; }', '@media (max-width: 700px) { .a { display: none !important; } .b { display: block !important; } }'],
  r12Akzent: ['.a { background: var(--v-f-puder); color: var(--v-f-akzent); }', '.a { background-color: var(--v-f-blase); color: var(--v-f-akzent); }'],
  r13Schrift: ['.a { font: 700 14px/1.2 sans-serif; }', '.a { font-size: 14px; }', '.a { line-height: 1.5; }', '.a { font-weight: 700; }', '.a { font-family: system-ui; }'],
  r14Bewegung: ['.a { transition: color var(--v-dauer) var(--v-kurve); }', '@keyframes x { from { opacity: 0; } to { opacity: 1; } }'],
};
for (const [name, f] of Object.entries(JE_DATEI)) {
  test(`Gegenprobe ${name}: gute Probe geht durch, jede schlechte wird gefunden`, () => {
    assert.deepEqual(f(GUT), [], `${name} meldet an der guten Probe`);
    for (const schlecht of GEGEN[name]) assert.ok(f(schlecht).length > 0, `${name} uebersieht: ${schlecht}`);
  });
}
test('Gegenprobe r6Namen: unbekannte Variablen werden gefunden', () => {
  assert.deepEqual(r6Namen('.a { color: var(--v-f-text); padding: var(--v-ab-8); width: var(--b-x); }\n:root { --b-x: var(--v-ab-8); }', new Set()), []);
  assert.deepEqual(r6Namen('.a { color: var(--v-f-text); }', new Set()), []);
  assert.ok(r6Namen('.a { color: var(--v-f-erfunden); }', new Set()).length > 0);
  assert.ok(r6Namen('.a { width: var(--b-nirgends); }', new Set()).length > 0);
  assert.deepEqual(r6Namen('.a { scroll-margin-top: var(--polster-oben); }', new Set()), []);
});
test('Gegenprobe r7Doppelt: derselbe Selektor in derselben Lage wird gefunden, in anderer Lage nicht', () => {
  assert.ok(r7Doppelt(new Map([['a.css', '.x { color: var(--v-f-text); }'], ['b.css', '.x { margin: 0; }']])).length > 0);
  assert.ok(r7Doppelt(new Map([['a.css', '.x { color: var(--v-f-text); }\n.y { margin: 0; }\n.x { margin: 0; }']])).length > 0);
  assert.ok(r7Doppelt(new Map([['a.css', '.x, .y { margin: 0; }\n.z, .y { margin: 0; }']])).length > 0);
  assert.deepEqual(r7Doppelt(new Map([['a.css', '.x { color: var(--v-f-text); }\n@media (width < 700px) { .x { margin: 0; } }'], ['b.css', '.x .y { margin: 0; }']])), []);
});
test('Gegenprobe r11Hidden: ohne die Regel wird gemeldet', () => {
  assert.deepEqual(r11Hidden('[hidden] { display: none !important; }'), []);
  assert.ok(r11Hidden('[hidden] { display: none; }').length > 0);
  assert.ok(r11Hidden('.a { color: var(--v-f-text); }').length > 0);
});

test('Gegenprobe r3Laenge: erlaubte Grenzen und die eine Fenstergroesse gehen durch', () => {
  assert.deepEqual(r3Laenge(':root { --b-fenster: 100dvh; }'), []);
  assert.deepEqual(r3Laenge(':root { --b-fenster: 100dvh; }\n.a { max-height: calc(var(--b-fenster) - var(--kopf-hoehe, var(--v-kopf-hoehe))); }'), []);
  for (const b of ['700px', '1000px', '1100px', '1200px']) assert.deepEqual(r3Laenge(`@media (min-width: ${b}) { .a { margin: 0; } }`), [], b);
  assert.deepEqual(r3Laenge('@media (max-height: 800px) { .a { margin: 0; } }'), []);
  assert.deepEqual(r3Laenge('@media (width >= 700px) and (height <= 800px) { .a { margin: 0; } }'), []);
  assert.deepEqual(r3Laenge('@media ( max-width : 700.0px ) { .a { margin: 0; } }'), []);
  // die Grenze 800 px gilt nur fuer die Hoehe, 700 px nur fuer die Breite
  assert.ok(r3Laenge('@media (max-width: 800px) { .a { margin: 0; } }').length > 0);
  assert.ok(r3Laenge('@media (max-height: 700px) { .a { margin: 0; } }').length > 0);
});
test('Gegenprobe r3Laenge: Meldung nennt Rueckfall und Einheit, die Grenze mit em wird genau benannt', () => {
  assert.match(r3Laenge('.a { padding: var(--x, 12px); }')[0], /Rueckfall/);
  assert.match(r3Laenge('@media (max-width: 43.75rem) { .a { margin: 0; } }')[0], /43\.75rem/);
  assert.match(r3Laenge('@media (max-width: 40em) { .a { margin: 0; } }')[0], /40em/);
});
test('Gegenprobe r1Farbe: Farbnamen nur als ganze Woerter im Wert, nicht in Namen, Klassen oder Schluesselwoertern', () => {
  // transparent und currentColor bleiben erlaubt; inline-flex, reddish, Namen mit Bindestrich, Klassen und Eigenschaftsnamen treffen nichts
  assert.deepEqual(r1Farbe('.red .blue-box #tan { border-color: currentColor; background: transparent; display: inline-flex; animation-name: reddish; --v-f-green: var(--v-f-text); content: ""; }'), []);
  // jeder Name der Liste wird als Wert gefunden, jeder als Rueckfall, jeder in Gross-Schrift
  for (const n of FARBNAMEN_LISTE) {
    assert.ok(r1Farbe(`.a { color: ${n}; }`).length > 0, `Wert ${n}`);
    assert.ok(r1Farbe(`.a { color: var(--x, ${n}); }`).length > 0, `Rueckfall ${n}`);
    assert.ok(r1Farbe(`.a { color: ${n.toUpperCase()}; }`).length > 0, `Gross ${n}`);
  }
});
test('Gegenprobe Rueckfallwerte: erlaubt sind var(), 0, Schluesselwoerter; verboten Farbfunktion, Laenge, Hex, Name, auch verschachtelt', () => {
  assert.deepEqual(rueckfaelle('var(--a, var(--b, 0))'), ['var(--b, 0)', '0']);
  assert.deepEqual(rueckfaelle('calc(var(--a, 1) + var(--b))'), ['1']);
  assert.deepEqual(rueckfaelle('var(--a)'), []);
  assert.deepEqual(rueckfaelle('var(--a, rgb(1, 2, 3))'), ['rgb(1, 2, 3)']);
  for (const gut of ['var(--x, 0)', 'var(--x, none)', 'var(--x, auto)', 'var(--x, var(--v-ab-8))', 'var(--x, currentColor)', 'var(--x, transparent)', 'var(--x,)', 'var(--x, var(--y, var(--z, inherit)))']) {
    assert.deepEqual([...r1Farbe(`.a { color: ${gut}; }`), ...r3Laenge(`.a { margin: ${gut}; }`)], [], gut);
  }
  for (const schlecht of ['var(--x, rgb(1 2 3))', 'var(--x, #fff)', 'var(--x, red)', 'var(--x, var(--y, hsl(0 0% 0%)))', 'var(--x, var(--y, var(--z, #123456)))']) assert.ok(r1Farbe(`.a { color: ${schlecht}; }`).length > 0, schlecht);
  for (const schlecht of ['var(--x, 4px)', 'var(--x, 2rem)', 'var(--x, 1em)', 'var(--x, var(--y, 3px))', 'var(--x, var(--y, var(--z, 100vh)))', 'var(--x, calc(1px + 2px))']) assert.ok(r3Laenge(`.a { margin: ${schlecht}; }`).length > 0, schlecht);
  // ohneVar haelt auch tiefe Verschachtelung aus: kein Rest von var( im Ergebnis
  assert.equal(ohneVar('calc(var(--a, calc(var(--b, rgb(1 2 3)) + 1px)) + 2px)'), 'calc(VAR + 2px)');
});
test('Gegenprobe r3Fenster: genau eine Stelle, in seite.css, in :root; jede andere ist rot', () => {
  const gut = new Map([[FENSTERDATEI, ':root { --b-fenster: 100dvh; }\n.a { margin: 0; }'], ['entrypoints/options/module.css', '.b { max-height: calc(var(--b-fenster) - var(--v-ab-8)); }']]);
  assert.deepEqual(r3Fenster(gut), []);
  // fehlt
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, ':root { --v-x: 0; }']])).length > 0);
  // zweimal (gleiche Datei, andere Datei)
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, ':root { --b-fenster: 100dvh; }\n.a { --b-fenster: 100dvh; }']])).length > 0);
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, ':root { --b-fenster: 100dvh; }'], ['entrypoints/options/module.css', ':root { --b-fenster: 100dvh; }']])).length > 0);
  // in der falschen Datei, in falscher Auswahl, in einer @media-Lage
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, '.a { margin: 0; }'], ['entrypoints/options/module.css', ':root { --b-fenster: 100dvh; }']])).length > 0);
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, 'html { --b-fenster: 100dvh; }']])).length > 0);
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, '.a { --b-fenster: 100dvh; }']])).length > 0);
  assert.ok(r3Fenster(new Map([[FENSTERDATEI, '@media (max-width: 700px) { :root { --b-fenster: 100dvh; } }']])).length > 0);
  // jede andere Fenstereinheit oder ein anderer Wert der Ausnahme ist in r3Laenge rot (keine zweite Ausnahme)
  for (const rot of ['.a { height: 100vh; }', '.a { height: 100dvh; }', '.a { height: 100svh; }', '.a { height: 100lvh; }', '.a { width: 100vw; }', '.a { width: 100dvw; }', '.a { width: 50vmin; }', '.a { width: 50vmax; }', ':root { --b-hoch: 100dvh; }', ':root { --b-fenster: 100vh; }', ':root { --b-fenster: 99dvh; }']) assert.ok(r3Laenge(rot).length > 0, rot);
  // die Ausnahme selbst: in :root geht sie durch, an jeder anderen Stelle nicht
  assert.deepEqual(r3Laenge(':root { --b-fenster: 100dvh; }'), []);
  for (const rot of ['.a { --b-fenster: 100dvh; }', 'html { --b-fenster: 100dvh; }', ':root, .a { --b-fenster: 100dvh; }', '@media (max-width: 700px) { :root { --b-fenster: 100dvh; } }']) assert.ok(r3Laenge(rot).length > 0, rot);
});
test('Gegenprobe r7Doppelt: dieselbe Auswahl in anderer Schreibweise ist ein Doppel', () => {
  const doppel = (a, b) => r7Doppelt(new Map([['a.css', `${a} { margin: 0; }`], ['b.css', `${b} { margin: 0; }`]])).length > 0;
  assert.ok(doppel('.a>.b', '.a > .b'));
  assert.ok(doppel('.a  >  .b', '.a>.b'));
  assert.ok(doppel('.a+.b', '.a + .b'));
  assert.ok(doppel('.a~.b', '.a  ~  .b'));
  assert.ok(doppel('.a   .b', '.a .b'));
  assert.ok(doppel('.a,.b', '.b , .a'));
  assert.ok(doppel('A .b', 'a .b'));
  assert.ok(doppel('DIV.a', 'div.a'));
  assert.ok(doppel('.a:HOVER', '.a:hover'));
  assert.ok(doppel('.a::BEFORE', '.a::before'));
  assert.ok(doppel('.a:not( .b )', '.a:not(.b)'));
  assert.ok(doppel('.a:not(.b,.c)', '.a:not(.b, .c)'));
  assert.ok(doppel('.a[ data-x = "1" ]', '.a[data-x="1"]'));
  assert.ok(doppel(".a[data-x='1']", '.a[data-x="1"]'));
  assert.ok(doppel('.a[data-x=b]', '.a[data-x="b"]'));
  // dieselbe Auswahl in einer anderen Schreibweise der @media-Zeile
  const lage = (m1, m2) => r7Doppelt(new Map([['a.css', `${m1} { .x { margin: 0; } }`], ['b.css', `${m2} { .x { margin: 0; } }`]])).length > 0;
  assert.ok(lage('@media (max-width:700px)', '@media ( max-width: 700px )'));
  assert.ok(lage('@media (max-width: 700px) and (max-height: 800px)', '@media (max-width:700px) AND (max-height:800px)'));
});
test('Gegenprobe r7Doppelt: verschiedene Auswahlen bleiben verschieden (keine Ueber-Vereinheitlichung)', () => {
  const doppel = (a, b) => r7Doppelt(new Map([['a.css', `${a} { margin: 0; }`], ['b.css', `${b} { margin: 0; }`]])).length > 0;
  assert.equal(doppel('.A', '.a'), false);
  assert.equal(doppel('#Id', '#id'), false);
  assert.equal(doppel('.a[data-x="A"]', '.a[data-x="a"]'), false);
  assert.equal(doppel('.a > .b', '.a .b'), false);
  assert.equal(doppel('.a + .b', '.a ~ .b'), false);
  assert.equal(doppel('.a .b', '.a.b'), false);
  assert.equal(doppel('.a:hover', '.a:focus'), false);
  assert.equal(doppel('.a:not(.b)', '.a:not(.c)'), false);
  assert.equal(r7Doppelt(new Map([['a.css', '.x { margin: 0; }\n@media (max-width: 700px) { .x { margin: 0; } }'], ['b.css', '@media (max-width: 1000px) { .x { margin: 0; } }']])).length, 0);
});
test('Gegenprobe r11HiddenRein und r11Hidden: Zweck von hidden, saubere Faelle gehen durch', () => {
  assert.deepEqual(r11HiddenRein('[hidden] { display: none !important; }\n.a { display: flex; }\n.a[hidden] { display: none !important; }\n.b:not([hidden]) { display: grid; }'), []);
  assert.deepEqual(r11HiddenRein('.a { display: none !important; }'), []);
  assert.ok(r11HiddenRein('.a { display: flex !important; }').length > 0);
  assert.ok(r11HiddenRein('.a { display: flex ! important; }').length > 0);
  assert.ok(r11HiddenRein('[hidden] { display: none; }').length > 0);
  // die Regel muss ausserhalb jeder @media-Lage stehen
  assert.ok(r11Hidden('@media (max-width: 700px) { [hidden] { display: none !important; } }').length > 0);
  assert.deepEqual(r11Hidden('.a { margin: 0; }\n[hidden] { display: none !important; }'), []);
});
