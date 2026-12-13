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
      else regeln.push({ selektoren: kopf.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean), decls: deklarationen(innen), media: media ?? null, kopf, verschachtelt: innen.includes('{'), atRegel: kopf.startsWith('@') });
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
// Benannte Ausnahme (Entscheidung der Leitung der Nacht zu Abgleich Nr. 11): der Schatten an Mias Figur. Genau diese zwei Stellen, jeweils als einziger Selektor der Regel, ausserhalb von @media:
// `.mia img` in seite.css (das Bild `img.mia-bild` in den Mia-Bereichen von index.html) und `.chibi` in module.css (das Bild `img.chibi` mit der Kennung begruessung-chibi, das zeigeChibi mit Mias Chibi fuellt).
// Belegt am Quelltext im Test "r10Linie: die zwei Stellen der Figur gibt es".
export const FIGUR_SCHATTEN = { wert: 'var(--v-schatten-figur)', stellen: [{ datei: 'entrypoints/options/seite.css', selektor: '.mia img' }, { datei: 'entrypoints/options/module.css', selektor: '.chibi' }] };
const istFigurStelle = (r, d, datei) => d.prop.toLowerCase() === 'filter' && d.wert === FIGUR_SCHATTEN.wert && !r.media && r.selektoren.length === 1 && FIGUR_SCHATTEN.stellen.some((s) => s.datei === datei && s.selektor === r.selektoren[0]);
function r10Linie(css, datei = null) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (d.prop === 'box-shadow' && d.wert !== 'none') aus.push(`R10 box-shadow in ${r.kopf}`);
    if (d.prop === 'text-shadow' && d.wert !== 'none') aus.push(`R10 text-shadow in ${r.kopf}`);
    // jeder filter und -webkit-filter ausser none ist rot, ausser dem Schatten an Mias Figur an den zwei benannten Stellen
    if (/^(-webkit-)?filter$/i.test(d.prop) && d.wert !== 'none' && !istFigurStelle(r, d, datei)) aus.push(`R10 ${d.prop} ${d.wert} in ${r.kopf}`);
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

// ---------- E9d, Runde 2 (Strom A): Ring, Ringwerte, Verschachtelung, Ziele, Lesetext ----------
// r17Ring (Festlegung 45): jede Deklaration, deren Eigenschaft mit outline beginnt, gehoert dem einen Ring. Die Regel hat genau `outline` und `outline-offset` mit den Werten des Rings,
// keine weitere outline-Eigenschaft, und JEDER Selektor der Regel hat :focus oder :focus-visible (auch in :has(...); in :not(...) zaehlt es nicht, dort nimmt es den Ring weg).
const RING = { outline: 'var(--v-fokus-breite) solid var(--v-f-fokus)', versatz: 'var(--v-fokus-abstand)' };
const ohneNicht = (sel) => {
  let aus = '';
  for (let i = 0; i < sel.length; i++) {
    if (sel.slice(i, i + 5).toLowerCase() === ':not(') {
      let tiefe = 0;
      let k = i + 4;
      for (; k < sel.length; k++) { if (sel[k] === '(') tiefe++; else if (sel[k] === ')' && --tiefe === 0) break; }
      i = k;
    } else aus += sel[i];
  }
  return aus;
};
const hatFokus = (sel) => /:focus(?:-visible)?(?![\w-])/i.test(ohneNicht(sel));
const gleich = (a, b) => a.replace(/\s+/g, ' ').trim() === b;
const istRing = (r) => {
  const o = r.decls.filter((d) => d.prop.toLowerCase().startsWith('outline'));
  return o.length === 2 && o.filter((d) => d.prop.toLowerCase() === 'outline' && gleich(d.wert, RING.outline)).length === 1 && o.filter((d) => d.prop.toLowerCase() === 'outline-offset' && gleich(d.wert, RING.versatz)).length === 1;
};
function r17Ring(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const o = r.decls.filter((d) => d.prop.toLowerCase().startsWith('outline'));
    if (!o.length) continue;
    if (!istRing(r)) aus.push(`R17 outline ausser dem einen Ring in ${r.kopf}: ${o.map((d) => `${d.prop}: ${d.wert}`).join('; ')}`);
    else if (!r.selektoren.every(hatFokus)) aus.push(`R17 Ring ohne :focus oder :focus-visible in jedem Selektor von ${r.kopf}`);
  }
  return aus;
}
// r17RingDa: die Einstiegsdatei hat ausserhalb jeder @media-Lage die Regel `:focus-visible` (allein) mit dem Ring, damit jedes Bedienelement ihn bekommt
function r17RingDa(css) {
  const da = zerlege(css).regeln.some((r) => !r.media && r.selektoren.length === 1 && r.selektoren[0] === ':focus-visible' && istRing(r));
  return da ? [] : ['R17 :focus-visible { Ring } fehlt (allein, ausserhalb von @media)'];
}
// r18Ringwerte: der Ring wird nur gelesen, nie in Seiten-CSS neu gesetzt
function r18Ringwerte(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) if (/^--v-(f-fokus$|fokus)/.test(d.prop)) aus.push(`R18 ${d.prop} gesetzt in ${r.kopf}`);
  return aus;
}
// r20Verschachtelt: kein CSS-Nesting und keine @-Regel, die der Zerleger nicht liest (alles ausser @media, @keyframes, @import), sonst sehen r17 und r19 den Inhalt nicht
function r20Verschachtelt(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    if (r.atRegel) aus.push(`R20 @-Regel ausser @media, @keyframes, @import: ${r.kopf.slice(0, 60)}`);
    else if (r.verschachtelt) aus.push(`R20 verschachtelte Regel in ${r.kopf}`);
  }
  return aus;
}
// r21Lesetext (Festlegung 46): g-12 nur fuer das, was in der benannten Liste steht. Heute ein Eintrag: `.hilfe-rund`, der Hilfe-Knopf, ein `a` mit dem einen Zeichen "?" (ordnung.ts, neu('a', 'hilfe-rund', '?')): ein Kuerzel, kein Lesetext.
export const G12_LISTE = new Set(['.hilfe-rund']);
function r21Lesetext(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) {
    if (/--v-g-12(?![\w-])/.test(d.wert) && !r.selektoren.every((s) => G12_LISTE.has(s))) aus.push(`R21 g-12 ausser fuer ${[...G12_LISTE].join(', ')} in ${r.kopf}: ${d.prop}: ${d.wert}`);
  }
  return aus;
}

// r19Ziele (entspricht R9 von Strom B, ueber alle Dateien, weil eine Variable der Seite in einer anderen Datei gesetzt sein kann): an einem bedienbaren Element sind Mass-Eigenschaften unter --v-ziel rot.
const ZIEL_PROPS = /^(height|min-height|min-width|width|block-size|inline-size|min-block-size|min-inline-size)$/;
const MASS_NAME = /^--v-(ab|luft|ikon|zeichen|regler|schalter)/;
// Abzug, Teilung, Faktor unter 1, jede negative Zahl, jedes Minus vor einer Variable oder Klammer: alles, was ein Ziel verkleinern kann (auf dem Wert ohne var())
const KLEINER = /\/|\s-\s|(?<![\w.)-])-\s*(?:\d|\.\d|VAR|\()|\*\s*(?:0?\.\d+(?![\d.])|0(?![\d.]))/;
// Elemente und Rollen wie bei Strom B; dazu die benannte Liste der Klassen und Auswahlen dieser Seite (am Quelltext belegt, siehe Test "r19Ziele: die benannte Liste"):
// .hilfe-rund und .hilfe-link (a), .weiter, .pack-wahl-knopf (Teil des Dateiwahl-Knopfs), .kauf-knopf (a), .kauf-verweis (a, Textzeile unter dem Kauf-Knopf), .preset-box (Karte der Auswahl), .preset-schau und .v-bk-schau (Knopf Schau), .v-bk-knopf (Baustein-Knopf), .v-reiter (Reiter)
export const BEDIENBAR_KLASSEN = new Set(['hilfe-rund', 'hilfe-link', 'weiter', 'pack-wahl-knopf', 'kauf-knopf', 'kauf-verweis', 'preset-box', 'preset-schau', 'v-bk-knopf', 'v-bk-schau', 'v-reiter']);
// ganze Auswahlen, bei denen das letzte Glied ein span oder label ist: .wort-chip span (Chip), .wahl.stufen span (Stufe), .zeit-tage label (Wochentag)
export const BEDIENBAR_AUSWAHLEN = new Set(['.wort-chip span', '.wahl.stufen span', '.zeit-tage label']);
const BEDIENBAR_ELEMENT = /^(button|input|select|textarea|a|summary)(?![\w-])/i;
const BEDIENBAR_V = /\.v-(knopf|schalter-knopf|auswahl-feld|regler-eingabe|feld-eingabe|wahl-karte|stufe|chip|auf-kopf|frage)(?![\w-])/;
const ohnePseudo = (sel) => sel.replace(/\[[^\]]*\]/g, '').replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, '');
const letztesGlied = (sel) => sel.split(/[\s>+~]+/).filter(Boolean).pop() ?? '';
const ohneKomm = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/(\s)\/\/\s.*$/gm, '$1');
// Kennungen bedienbarer Elemente aus index.html (button, a, input, select, textarea, summary, Rollen) und aus den .ts-Dateien der Seite (baueKnopf, createElement, haengeSchalter, knopf, .id =)
export function kennungenAusHtml(html) {
  const ids = new Set();
  for (const m of ohneKomm(html).matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const id = m[2].match(/\sid="([^"]+)"/)?.[1];
    if (id && (/^(button|a|input|select|textarea|summary)$/i.test(m[1]) || /\srole="(switch|radio|button|tab|checkbox|menuitem)"/.test(m[2]))) ids.add(id);
  }
  return ids;
}
export function kennungenAusTs(ts) {
  const text = ohneKomm(ts);
  const ids = new Set();
  for (const m of text.matchAll(/haengeSchalter\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  for (const m of text.matchAll(/\b(?:knopf|linkKnopf)\(\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  for (const m of text.matchAll(/\b\w+\.(?:knopf|auswahl)\.id\s*=\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  // e('button' | 'a' | 'input' | 'select' | 'summary' | 'textarea', { id: '...' }) und createElement('button'|'a'|...) mit anschliessendem x.id = '...'
  for (const m of text.matchAll(/\b(?:e|neu|knoten|el)\(\s*['"](?:button|a|input|select|summary|textarea)['"]\s*,[^)]*?\bid:\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  const knoepfe = [...text.matchAll(/const\s+(\w+)\s*=\s*(?:baueKnopf\(|(?:document\.)?createElement\(\s*['"](?:button|a|input|select|summary|textarea)['"]\s*\))/g)].map((m) => m[1]);
  for (const n of knoepfe) for (const m of text.matchAll(new RegExp(`\\b${n}\\.(?:wurzel\\.)?id\\s*=\\s*['"]([^'"]+)['"]`, 'g'))) ids.add(m[1]);
  return ids;
}
const SEITEN_TS = readdirSync(new URL(OPTIONEN, wurzel)).filter((n) => n.endsWith('.ts')).map((n) => lies(OPTIONEN + n));
export const BEDIENBAR_IDS = new Set([...kennungenAusHtml(lies(`${OPTIONEN}index.html`)), ...SEITEN_TS.flatMap((t) => [...kennungenAusTs(t)])]);
// :is(...) und :where(...) zaehlen mit (jede Alternative ist ein Kandidat), :not(...) faellt weg
function erweitere(sel) {
  const s = ohneNicht(sel);
  const m = /:(?:is|where)\(/i.exec(s);
  if (!m) return [s];
  let tiefe = 0;
  let k = m.index + m[0].length - 1;
  for (; k < s.length; k++) { if (s[k] === '(') tiefe++; else if (s[k] === ')' && --tiefe === 0) break; }
  const innen = s.slice(m.index + m[0].length, k);
  const teile = [];
  let t = 0;
  let a = 0;
  for (let i = 0; i < innen.length; i++) {
    if (innen[i] === '(') t++;
    else if (innen[i] === ')') t--;
    else if (innen[i] === ',' && t === 0) { teile.push(innen.slice(a, i)); a = i + 1; }
  }
  teile.push(innen.slice(a));
  return teile.flatMap((te) => erweitere(s.slice(0, m.index) + te.trim() + s.slice(k + 1)));
}
// Glieder einer Auswahl als Mengen einfacher Selektoren (Klassen, Kennungen, Elementnamen klein), ohne Attribute und Pseudos
const gliederMengen = (sel) => ohnePseudo(sel).split(/\s*[>+~]\s*|\s+/).filter(Boolean).map((g) => (g.match(/[.#]?[A-Za-z_][\w-]*/g) ?? []).map((x) => (/^[.#]/.test(x) ? x : x.toLowerCase())));
// Das Muster steht am ENDE der Auswahl: die letzten Glieder enthalten die Klassen und Elemente der Glieder des Musters (beliebiger Vorfahr, beliebiger Kombinator)
const endetMit = (sel, muster) => {
  const g = gliederMengen(sel);
  const m = gliederMengen(muster);
  if (g.length < m.length) return false;
  return m.every((teil, i) => teil.every((x) => g[g.length - m.length + i].includes(x)));
};
function bedienbarEinzel(sel, ids) {
  const letzt = letztesGlied(sel);
  if (/::file-selector-button/i.test(letzt)) return true;
  // ein dekoratives Pseudoelement (::before, ::after, ::marker) eines Bedienelements ist nicht das Ziel, das Ziel ist das Element selbst (zum Beispiel der Pfeil in summary::after)
  if (/::(before|after|marker|placeholder|selection|first-line|first-letter)(?![\w-])/i.test(letzt)) return false;
  if (/\[role=['"]?(switch|radio|button|tab|checkbox|menuitem)/i.test(letzt)) return true;
  const grund = ohnePseudo(letzt);
  if (BEDIENBAR_ELEMENT.test(grund) || BEDIENBAR_V.test(grund)) return true;
  if ([...grund.matchAll(/\.([A-Za-z_][\w-]*)/g)].some((m) => BEDIENBAR_KLASSEN.has(m[1]))) return true;
  if ([...grund.matchAll(/#([A-Za-z_][\w-]*)/g)].some((m) => ids.has(m[1]))) return true;
  return [...BEDIENBAR_AUSWAHLEN].some((a) => endetMit(sel, a));
}
const bedienbar = (sel, ids = BEDIENBAR_IDS) => erweitere(sel).some((k) => bedienbarEinzel(k, ids));
// Die eine Ausnahme (Festlegung 33 der Nacht, im Browser von einstellungen-ordnung.spec.ts gemessen): der Hilfe-Knopf "?" ist am Rechner mit feinem Zeiger 24 Pixel.
// Gilt nur in module.css, nur fuer diese Variable und diesen Wert, und nur, wenn dieselbe Datei die Handy-Regel und die Regel fuer groben Zeiger mit --v-ziel hat.
export const ZIEL_AUSNAHME = { datei: 'entrypoints/options/module.css', selektor: ':root:not([data-handy])', name: '--b-hilfe', wert: 'var(--v-ab-24)', handy: ":root[data-handy='1']", media: '@media (pointer: coarse)' };
const istAusnahmeStelle = (datei, r, d) => datei === ZIEL_AUSNAHME.datei && !r.media && r.selektoren.length === 1 && normSel(r.selektoren[0]) === normSel(ZIEL_AUSNAHME.selektor) && d.prop === ZIEL_AUSNAHME.name && d.wert === ZIEL_AUSNAHME.wert;
function ausnahmeBedingungen(z) {
  const setzt = (r) => r.decls.some((d) => d.prop === ZIEL_AUSNAHME.name && d.wert === 'var(--v-ziel)');
  const handy = z.regeln.some((r) => !r.media && r.selektoren.length === 1 && normSel(r.selektoren[0]) === normSel(ZIEL_AUSNAHME.handy) && setzt(r));
  const grob = z.regeln.some((r) => r.media && normMedia(r.media) === normMedia(ZIEL_AUSNAHME.media) && r.selektoren.length === 1 && normSel(r.selektoren[0]) === normSel(ZIEL_AUSNAHME.selektor) && setzt(r));
  return { handy, grob };
}
// Werte vor dem Pruefen vereinheitlichen: klein, kein Leerraum nach var( (var(  --x ) wird var(--x))
const normWert = (w) => w.toLowerCase().replace(/var\(\s+/g, 'var(').replace(/\s+\)/g, ')');
// Alle var(...)-Stellen eines normierten Werts mit Name und Lage des Rueckfalls
function varStellen(w) {
  const aus = [];
  let i = 0;
  while ((i = w.indexOf('var(', i)) >= 0) {
    if (/[\w-]/.test(w[i - 1] ?? ' ')) { i += 4; continue; }
    let tiefe = 0;
    let komma = -1;
    let k = i + 3;
    for (; k < w.length; k++) {
      const z = w[k];
      if (z === '(') tiefe++;
      else if (z === ')' && --tiefe === 0) break;
      else if (z === ',' && tiefe === 1 && komma < 0) komma = k;
    }
    aus.push({ name: w.slice(i + 4, komma >= 0 ? komma : k).trim(), start: i, komma });
    i += 4;
  }
  return aus.map((o, _, alle) => ({ ...o, rueckfall: alle.some((p) => p.komma >= 0 && o.start > p.komma && o.start < w.length && p !== o && o.start > p.start && istInnen(w, p, o)) }));
}
// o liegt im Rueckfall von p: zwischen dem Komma von p und der schliessenden Klammer von p
function istInnen(w, p, o) {
  let tiefe = 0;
  for (let k = p.start + 3; k < w.length; k++) {
    if (w[k] === '(') tiefe++;
    else if (w[k] === ')' && --tiefe === 0) return o.start < k && o.start > p.komma;
  }
  return false;
}
function pruefeZiele(texte, ids = BEDIENBAR_IDS) {
  const aus = new Set();
  let geprueft = 0;
  const zerlegt = new Map([...texte].map(([datei, css]) => [datei, zerlege(css)]));
  // alle Stellen, die irgendeine Variable der Seite setzen: jede in den Dateien gesetzte Variable ist eine eigene, auch mit dem Praefix --v-
  const vars = new Map();
  for (const [datei, z] of zerlegt) for (const r of z.regeln) for (const d of r.decls) if (d.prop.startsWith('--')) vars.set(d.prop.toLowerCase(), [...(vars.get(d.prop.toLowerCase()) ?? []), { datei, r, d }]);
  const eigene = (n) => vars.has(n) || !n.startsWith('--v-');
  const zielBezug = (w, besucht = new Set()) => {
    for (const o of varStellen(w)) {
      if (o.rueckfall) continue;
      if (o.name.startsWith('--v-ziel')) return true;
      if (!eigene(o.name) || besucht.has(o.name)) continue;
      besucht.add(o.name);
      if ((vars.get(o.name) ?? []).some((s) => zielBezug(normWert(s.d.wert), besucht))) return true;
    }
    return false;
  };
  const pruefeWert = (wert, ort) => {
    const w = normWert(wert);
    const st = varStellen(w);
    const bezug = zielBezug(w);
    // ein kleines Mass ist rot, auch wenn --v-ziel nur im Rueckfall steht; ein kleines Mass im Rueckfall ist immer rot
    if (st.some((o) => MASS_NAME.test(o.name) && (o.rueckfall || !bezug))) aus.add(`R19 Mass unter --v-ziel: ${ort}`);
    // eine Variable, die kein Teil der Seite setzt (nur der Code), liefert kein bewertbares Ziel
    if (!bezug && st.some((o) => !o.rueckfall && eigene(o.name) && !vars.has(o.name))) aus.add(`R19 Zielmass nicht bewertbar (Variable ohne Setzung in den Dateien der Seite): ${ort}`);
    if (bezug && /(?<![\w-])calc\(/.test(w) && KLEINER.test(ohneVar(w))) aus.add(`R19 Ziel kleiner gerechnet: ${ort}`);
    if (bezug && /(?<![\w-])(min|clamp)\(/.test(w)) aus.add(`R19 Ziel mit min() oder clamp() verkleinerbar: ${ort}`);
  };
  // jede Stelle, die eine benutzte eigene Variable setzt, zaehlt wie das Mass selbst (auch ueber Ketten); die Ausnahme gilt nur, wenn die Variable allein an .hilfe-rund gelesen wird
  const pruefeVariablen = (wert, ort, besucht, sels) => {
    for (const o of varStellen(normWert(wert))) {
      if (!eigene(o.name) || besucht.has(o.name)) continue;
      besucht.add(o.name);
      for (const s of vars.get(o.name) ?? []) {
        if (istAusnahmeStelle(s.datei, s.r, s.d) && sels.every((x) => normSel(x) === '.hilfe-rund')) continue;
        pruefeWert(s.d.wert, `${s.d.prop}: ${s.d.wert} in ${s.datei} ${s.r.kopf} (benutzt ueber ${ort})`);
        pruefeVariablen(s.d.wert, ort, besucht, sels);
      }
    }
  };
  for (const [datei, z] of zerlegt) {
    const { handy, grob } = ausnahmeBedingungen(z);
    for (const r of z.regeln) {
      for (const d of r.decls) if (istAusnahmeStelle(datei, r, d)) {
        if (!handy) aus.add(`R19 Ausnahme ${ZIEL_AUSNAHME.name} ohne Handy-Regel ${ZIEL_AUSNAHME.handy} mit ${ZIEL_AUSNAHME.name}: var(--v-ziel) in ${datei}`);
        if (!grob) aus.add(`R19 Ausnahme ${ZIEL_AUSNAHME.name} ohne ${ZIEL_AUSNAHME.media} mit ${ZIEL_AUSNAHME.selektor} und var(--v-ziel) in ${datei}`);
      }
      if (!r.selektoren.some((s) => bedienbar(s, ids))) continue;
      for (const d of r.decls) {
        if (!ZIEL_PROPS.test(d.prop.toLowerCase())) continue;
        geprueft++;
        const ort = `${d.prop}: ${d.wert} an Bedienbarem in ${datei} ${r.kopf}`;
        pruefeWert(d.wert, ort);
        pruefeVariablen(d.wert, ort, new Set(), r.selektoren);
      }
    }
  }
  return { aus: [...aus], geprueft };
}
const r19Ziele = (texte, ids) => pruefeZiele(texte, ids).aus;
// Damit die Liste nicht still veraltet: jede Regel mit cursor: pointer muss von bedienbar() erkannt werden (jeder Selektor), sonst "unbekanntes Bedienelement".
// Eigene Regel und nicht Teil von r19Ziele, weil die gute Probe GUT eine Klasse .b mit cursor: pointer hat.
function r19Erkennung(texte, ids = BEDIENBAR_IDS) {
  const aus = [];
  let zahl = 0;
  for (const [datei, css] of texte) for (const r of zerlege(css).regeln) {
    if (!r.decls.some((d) => d.prop.toLowerCase() === 'cursor' && /^pointer\b/i.test(d.wert))) continue;
    zahl++;
    for (const s of r.selektoren) if (!bedienbar(s, ids)) aus.push(`R19 unbekanntes Bedienelement mit cursor: pointer: ${s} in ${datei}`);
  }
  return { aus, zahl };
}

// Regeln je Datei
const JE_DATEI = { r1Farbe, r2Verlauf, r3Laenge, r4Zeit, r5AlteNamen, r8Ecken, r9Schalter, r10Linie, r11HiddenRein, r12Akzent, r13Schrift, r14Bewegung, r17Ring, r18Ringwerte, r20Verschachtelt, r21Lesetext };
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
    for (const [datei, css] of TEXTE) for (const v of f(css, datei)) alle.push(`${datei}: ${v}`);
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
  r10Linie: ['.a { box-shadow: 0 1px var(--v-ab-4) var(--v-f-linie); }', '.a { filter: blur(var(--v-ab-4)); }', '.a { opacity: 0.5; }', '.a { text-shadow: var(--v-ab-4) var(--v-ab-4) var(--v-f-text); }', '.a { filter: var(--v-schatten-figur); }', '.a { filter: var(--v-schatten-vorschau); }', '.a { filter: var(--x, drop-shadow(0 0 var(--v-ab-4) var(--v-f-text))); }', '.a { filter: grayscale(1); }', '.a { FILTER: grayscale(1); }', '.a { -webkit-filter: var(--v-schatten-figur); }', '.a { -webkit-filter: grayscale(1); }', '.a { box-shadow: var(--v-schatten-vorschau); }'],
  r11HiddenRein: ['[hidden] { display: block !important; }', '[hidden] { display: none; }', '.a { display: flex !important; }', '.a[hidden] { display: grid !important; }', '@media (max-width: 700px) { .a { display: none !important; } .b { display: block !important; } }'],
  r12Akzent: ['.a { background: var(--v-f-puder); color: var(--v-f-akzent); }', '.a { background-color: var(--v-f-blase); color: var(--v-f-akzent); }'],
  r13Schrift: ['.a { font: 700 14px/1.2 sans-serif; }', '.a { font-size: 14px; }', '.a { line-height: 1.5; }', '.a { font-weight: 700; }', '.a { font-family: system-ui; }'],
  r14Bewegung: ['.a { transition: color var(--v-dauer) var(--v-kurve); }', '@keyframes x { from { opacity: 0; } to { opacity: 1; } }'],
  r17Ring: ['.a { outline: none; }', '.a:focus-visible { outline: none; }', '.a { outline: 0; }', '.a:focus-visible { outline: 0; outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline: 3px solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-akzent); outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline: var(--v-fokus-breite) dashed var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline-offset: var(--v-ab-4); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-ab-4); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: 0; }', '.a { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:hover { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible, .b { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a, .b:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:not(:focus-visible) { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:focus-within { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); outline-color: var(--v-f-akzent); }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); outline-width: 4px; }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); outline-style: dotted; }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); outline: none; }', '.a:focus-visible { OUTLINE: none; }', '.a:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus) !important; outline-offset: var(--v-fokus-abstand); }', '.a:focus-visible { outline-color: transparent; }', '@media (max-width: 700px) { .a { outline: none; } }', '.a:focus-visible { outline: calc(var(--v-fokus-breite) / 2) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }'],
  r18Ringwerte: ['.a { --v-f-fokus: var(--v-f-akzent); }', ':root { --v-fokus-breite: var(--v-ab-4); }', ':root { --v-fokus-abstand: 0; }', '.a { --v-fokus-neu: var(--v-ab-4); }', '@media (max-width: 700px) { :root { --v-f-fokus: var(--v-f-text); } }', '.a { --v-fokusring: 1; }'],
  r20Verschachtelt: ['.a { & ~ * { outline: none; } }', '.a { .b { color: var(--v-f-text); } }', '.a { &:hover { color: var(--v-f-text); } }', '.a { @media (max-width: 700px) { margin: 0; } }', '@supports (display: grid) { .a { outline: none; } }', '@layer basis { .a { margin: 0; } }', '@scope (.a) { .b { margin: 0; } }', '@container (min-width: 20em) { .a { margin: 0; } }', '@font-face { font-family: x; }', '@page { margin: 0; }', '@media (max-width: 700px) { .a { .b { margin: 0; } } }', '@layer a, b; .x { margin: 0; }'],
  r21Lesetext: ['.a { font-size: var(--v-g-12); }', 'p { font-size: var(--v-g-12); }', '.hinweis { font-size: var(--v-g-12); }', '.hilfe-rund, .hinweis { font-size: var(--v-g-12); }', '.hinweis, .hilfe-rund { font-size: var(--v-g-12); }', '.hilfe-rund.x { font-size: var(--v-g-12); }', '.hilfe-rund p { font-size: var(--v-g-12); }', '@media (max-width: 700px) { p { font-size: var(--v-g-12); } }', '.a { --b-klein: var(--v-g-12); }', '.a { font-size: var(--v-g-12) !important; }'],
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

// ---------- E9d, Runde 2 (Strom A): echte Dateien und Gegenproben der neuen Regeln r17 bis r21 und der Erweiterung von r10Linie ----------
const SEITE = 'entrypoints/options/seite.css';
const MODUL = 'entrypoints/options/module.css';
test('r17RingDa: seite.css (die Einstiegsdatei) setzt den Ring fuer :focus-visible', () => {
  assert.deepEqual(r17RingDa(TEXTE.get(SEITE)), []);
});
test('r17Ring: die Seite setzt den Ring an genau diesen neun Stellen, jede mit beiden Deklarationen und Fokus im Selektor', () => {
  const stellen = [];
  for (const [datei, css] of TEXTE) for (const r of zerlege(css).regeln) if (r.decls.some((d) => d.prop.toLowerCase().startsWith('outline'))) stellen.push(`${datei} ${r.kopf}`);
  assert.equal(stellen.length, 9, stellen.join('\n'));
});
test('r19Ziele: die Dateien der Seite halten die Ziele (Hilfe-Knopf mit der einen Ausnahme)', () => {
  const { aus, geprueft } = pruefeZiele(TEXTE);
  assert.deepEqual(aus, []);
  assert.ok(geprueft >= 35, `nur ${geprueft} Mass-Deklarationen an Bedienbarem geprueft: die Erkennung ist zu eng`);
});
test('r19Erkennung: jede Regel mit cursor: pointer wird von bedienbar erkannt', () => {
  const { aus, zahl } = r19Erkennung(TEXTE);
  assert.deepEqual(aus, []);
  assert.ok(zahl >= 15, `nur ${zahl} Regeln mit cursor: pointer gefunden`);
});
test('r19Ziele: die benannte Liste ist am Quelltext belegt, jede Klasse steht in den CSS-Dateien der Seite (auch v-reiter in reiter.css, preset-box in presets-rose.css, hilfe-link in seite.css) und als Bedienelement im Quelltext', () => {
  const belege = {
    'hilfe-rund': [`${OPTIONEN}ordnung.ts`, /neu\('a', 'hilfe-rund', '\?'\)/],
    'hilfe-link': [`${OPTIONEN}index.html`, /<a id="hilfe-link" class="hilfe-link/],
    weiter: [`${OPTIONEN}uebersicht.ts`, /neu\('button', 'weiter'\)/],
    'pack-wahl-knopf': [`${OPTIONEN}pack-karte.ts`, /e\('span', \{ klasse: 'pack-wahl-knopf'/],
    'kauf-knopf': [`${OPTIONEN}pack-karte.ts`, /e\('a', \{ id, klasse: 'kauf-knopf'/],
    'kauf-verweis': [`${OPTIONEN}pack-karte.ts`, /e\('a', \{ id: 'kauf-subscribestar', klasse: 'kauf-verweis'/],
    'preset-box': ['src/oberflaeche/presets-ansicht.ts', /neu\('span', 'preset-box'\)/],
    'preset-schau': ['src/oberflaeche/presets-ansicht.ts', /neu\('button', 'preset-schau'\)/],
    'v-bk-knopf': ['src/oberflaeche/baukasten-ansicht.ts', /knopf\('v-bk-knopf'/],
    'v-bk-schau': ['src/oberflaeche/baukasten-ansicht.ts', /knopf\('v-bk-schau'/],
    'v-reiter': ['src/oberflaeche/bausteine/rose.ts', /knopf\('v-reiter'\)/],
  };
  assert.deepEqual([...BEDIENBAR_KLASSEN].sort(), Object.keys(belege).sort());
  const alleCss = [...TEXTE.values()].join('\n');
  for (const [k, [datei, muster]] of Object.entries(belege)) {
    assert.match(lies(datei), muster, `${k} steht nicht mehr in ${datei}`);
    assert.ok(new RegExp(`\\.${k}(?![\\w-])`).test(alleCss), `${k} steht in keinem CSS der Seite`);
  }
  const auswahl = { '.wort-chip span': [`${OPTIONEN}grund.ts`, /li\.className = 'wort-chip'/], '.wahl.stufen span': [`${OPTIONEN}pack-einrichten.ts`, /wahl\.className = 'wahl stufen'/], '.zeit-tage label': [`${OPTIONEN}kontrolle.ts`, /tage\.className = 'zeit-tage'/] };
  assert.deepEqual([...BEDIENBAR_AUSWAHLEN].sort(), Object.keys(auswahl).sort());
  for (const [sel, [datei, muster]] of Object.entries(auswahl)) assert.match(lies(datei), muster, `${sel} steht nicht mehr in ${datei}`);
  // die Kennungen aus index.html und den .ts-Dateien der Seite werden gefunden (Mindestzahl), darunter die bekannten Bedienelemente
  assert.ok(BEDIENBAR_IDS.size >= 40, `nur ${BEDIENBAR_IDS.size} Kennungen bedienbarer Elemente`);
  for (const id of ['hilfe-link', 'datei']) assert.ok(BEDIENBAR_IDS.has(id), `Kennung ${id} fehlt`);
});
test('r21Lesetext: die Liste hat genau einen Eintrag und das Kuerzel "?" steht im Quelltext', () => {
  assert.deepEqual([...G12_LISTE], ['.hilfe-rund']);
  assert.match(lies(`${OPTIONEN}ordnung.ts`), /neu\('a', 'hilfe-rund', '\?'\)/);
  // die Liste greift am echten CSS: .hilfe-rund hat g-12, sonst nirgends
  const mit = [];
  for (const [datei, css] of TEXTE) for (const r of zerlege(css).regeln) if (r.decls.some((d) => /--v-g-12(?![\w-])/.test(d.wert))) mit.push(`${datei} ${r.kopf}`);
  assert.deepEqual(mit, [`${MODUL} .hilfe-rund`]);
});
test('r10Linie: die zwei Stellen der Figur gibt es, sind die Ausnahme und die einzigen mit filter ausser none', () => {
  assert.ok(TOKEN_NAMEN.has('--v-schatten-figur'));
  const filter = [];
  for (const [datei, css] of TEXTE) for (const r of zerlege(css).regeln) for (const d of r.decls) if (/^(-webkit-)?filter$/i.test(d.prop) && d.wert !== 'none') filter.push(`${datei} ${r.selektoren.join(',')} ${d.wert}`);
  assert.deepEqual(filter.sort(), [`${MODUL} .chibi ${FIGUR_SCHATTEN.wert}`, `${SEITE} .mia img ${FIGUR_SCHATTEN.wert}`].sort());
  // .mia img: das Bild img.mia-bild in den Mia-Bereichen; .chibi: das Bild img.chibi der Begruessung, gefuellt mit Mias Chibi
  assert.match(lies(`${OPTIONEN}index.html`), /<div class="mia [^"]*"[^>]*>[\s\S]*?<img class="mia-bild"/);
  assert.match(lies(`${OPTIONEN}pack-karte.ts`), /e\('img', \{ id: 'begruessung-chibi', klasse: 'chibi'/);
  assert.match(lies(`${OPTIONEN}main.ts`), /zeigeChibi\(/);
  for (const [datei, css] of TEXTE) assert.deepEqual(r10Linie(css, datei), [], datei);
});

// gute Faelle, die jede neue Regel durchlaesst (GUT bleibt unveraendert; diese Probe kommt dazu)
const GUT_NEU = `:focus-visible { ${'outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand);'} }
.a:has(input:focus-visible) .b { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); border-radius: var(--v-ecke-steuer); }
#x h2:focus, .t:focus { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }
@media (max-width: 700px) { .c:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); } }
.d:not(:focus-visible) { outline-offset: 0; }
.hilfe-rund { font-size: var(--v-g-12); }
.e { font-size: var(--v-g-14); filter: none; box-shadow: none; }
@keyframes k { from { opacity: 0; } to { opacity: 1; } }
.f { color: var(--v-f-fokus); border-width: var(--v-fokus-breite); }`;
test('Gegenprobe neue Regeln: GUT und GUT_NEU gehen durch jede neue Regel und durch r10Linie', () => {
  // :not(:focus-visible) zaehlt nicht als Fokus, also ist ".d:not(:focus-visible) { outline-offset: 0 }" hier nur gut fuer r18, r20, r21 und r10Linie; fuer r17Ring steht sie in der schlechten Liste
  const gut = GUT_NEU.replace(/\.d:not\(:focus-visible\) \{ outline-offset: 0; \}\n/, '');
  for (const [name, f] of Object.entries({ r17Ring, r18Ringwerte, r20Verschachtelt, r21Lesetext, r10Linie })) {
    for (const text of [GUT, gut]) assert.deepEqual(f(text, 'entrypoints/options/x.css'), [], name);
  }
  assert.deepEqual(r17RingDa(gut), []);
  assert.deepEqual(r19Ziele(new Map([['entrypoints/options/x.css', GUT]])), []);
  assert.deepEqual(r19Ziele(new Map([['entrypoints/options/x.css', gut]])), []);
  assert.ok(r17Ring(GUT_NEU).length > 0, ':not(:focus-visible) mit outline-offset allein ist rot');
});
test('Gegenprobe r17RingDa: ohne die Regel :focus-visible allein ausserhalb von @media ist rot', () => {
  const ring = 'outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand);';
  assert.deepEqual(r17RingDa(`:focus-visible { ${ring} }`), []);
  assert.deepEqual(r17RingDa(`.a { margin: 0; }\n:focus-visible { ${ring} border-radius: var(--v-ecke-steuer); }`), []);
  for (const rot of ['.a { margin: 0; }', `.a:focus-visible { ${ring} }`, `:focus-visible, .a { ${ring} }`, `:focus { ${ring} }`, `@media (max-width: 700px) { :focus-visible { ${ring} } }`, ':focus-visible { outline: none; }', `:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); }`, `:focus-visible { outline: 2px solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }`, `:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: 0; }`, `:focus-visible { ${ring} outline-color: red; }`]) {
    assert.ok(r17RingDa(rot).length > 0, rot);
  }
});
test('Gegenprobe r10Linie: der Schatten an Mias Figur geht nur an den zwei benannten Stellen durch', () => {
  const figur = (sel, datei, pre = '', post = '') => r10Linie(`${pre}${sel} { filter: var(--v-schatten-figur); }${post}`, datei);
  assert.deepEqual(figur('.mia img', SEITE), []);
  assert.deepEqual(figur('.chibi', MODUL), []);
  assert.deepEqual(r10Linie('.mia img { filter: var(--v-schatten-figur); }\n.x { filter: none; }', SEITE), []);
  // die zwei Stellen vertauscht, in anderer Datei, an anderem Selektor
  assert.ok(figur('.chibi', SEITE).length > 0);
  assert.ok(figur('.mia img', MODUL).length > 0);
  assert.ok(figur('.mia img', 'entrypoints/options/pack.css').length > 0);
  assert.ok(figur('.chibi', 'src/oberflaeche/design/presets-rose.css').length > 0);
  assert.ok(figur('.mia', SEITE).length > 0);
  assert.ok(figur('.a', SEITE).length > 0);
  assert.ok(figur('.mia img', null).length > 0);
  assert.ok(figur('.mia img', undefined).length > 0);
  // in @media
  assert.ok(r10Linie('@media (max-width: 700px) { .mia img { filter: var(--v-schatten-figur); } }', SEITE).length > 0);
  assert.ok(r10Linie('@media (prefers-reduced-motion: reduce) { .chibi { filter: var(--v-schatten-figur); } }', MODUL).length > 0);
  // in einer Regel mit zweitem Selektor, auch mit dem Selektor der Ausnahme als zweitem
  assert.ok(r10Linie('.mia img, .a { filter: var(--v-schatten-figur); }', SEITE).length > 0);
  assert.ok(r10Linie('.a, .chibi { filter: var(--v-schatten-figur); }', MODUL).length > 0);
  // anderer Wert, Vorfahre oder Zusatz an derselben Stelle, auch mit Vorsilbe
  for (const rot of ['filter: var(--v-schatten-vorschau)', 'filter: var(--x, drop-shadow(0 0 var(--v-ab-4) var(--v-f-text)))', 'filter: grayscale(1)', '-webkit-filter: var(--v-schatten-figur)', 'filter: var(--v-schatten-figur) grayscale(1)', 'filter: var(--v-schatten-figur) !important', 'filter: blur(var(--v-ab-4))', 'FILTER: grayscale(1)']) {
    assert.ok(r10Linie(`.mia img { ${rot}; }`, SEITE).length > 0, rot);
    assert.ok(r10Linie(`.chibi { ${rot}; }`, MODUL).length > 0, rot);
  }
  // none bleibt erlaubt; box-shadow und text-shadow bleiben wie bisher (alles ausser none rot, auch der Schatten der Vorschau)
  assert.deepEqual(r10Linie('.a { filter: none; }', SEITE), []);
  assert.ok(r10Linie('.a { box-shadow: var(--v-schatten-vorschau); }', SEITE).length > 0);
  assert.ok(r10Linie('.mia img { box-shadow: var(--v-schatten-figur); }', SEITE).length > 0);
  assert.ok(r10Linie('.mia img { text-shadow: var(--v-schatten-figur); }', SEITE).length > 0);
  // die Ausnahme erlaubt nur die Deklaration filter: die zweite Deklaration derselben Regel bleibt rot
  assert.ok(r10Linie('.mia img { filter: var(--v-schatten-figur); box-shadow: 0 0 var(--v-ab-4) var(--v-f-text); }', SEITE).length > 0);
});
test('Gegenprobe r19Ziele: Masse unter --v-ziel an Bedienbarem, ueber eigene Variablen, mit Abzug, Teilung, Faktor, min()', () => {
  const z19 = (css, datei = MODUL) => r19Ziele(new Map([[datei, css]]));
  const alle = ":root:not([data-handy]) { --b-hilfe: var(--v-ab-24); }\n:root[data-handy='1'] { --b-hilfe: var(--v-ziel); }\n@media (pointer: coarse) { :root:not([data-handy]) { --b-hilfe: var(--v-ziel); } }\n.hilfe-rund { width: var(--b-hilfe); height: var(--b-hilfe); }";
  for (const gut of [
    'button { min-height: var(--v-ziel); min-width: var(--v-ziel); }', 'button.gross { min-height: var(--v-ziel-haupt); }', 'button { min-height: calc(var(--v-ziel) + var(--v-ab-16)); }', 'button { width: 100%; height: auto; }',
    '.hilfe-rund { width: var(--b-hilfe); height: var(--b-hilfe); }\n:root { --b-hilfe: var(--v-ziel); }', '.x { width: var(--v-ab-8); height: calc(var(--v-ab-8) / 2); }', 'input { width: var(--v-feld-zahl); }',
    '.marke img { width: var(--b-zeichen); }\n:root { --b-zeichen: var(--v-ab-32); }', 'button { min-height: var(--b-z); }\n:root { --b-z: var(--v-ziel); }\n@media (max-width: 700px) { :root { --b-z: var(--v-ziel-haupt); } }',
    'button { min-height: var(--b-a); }\n:root { --b-a: var(--b-b); --b-b: var(--v-ziel); }', alle,
  ]) assert.deepEqual(z19(gut), [], gut);
  // die Ausnahme ist wirklich eine: ohne ihre Teile oder an anderer Stelle ist der Hilfe-Knopf rot
  const ohneHandy = alle.replace(":root[data-handy='1'] { --b-hilfe: var(--v-ziel); }\n", '');
  const ohneGrob = alle.replace('@media (pointer: coarse) { :root:not([data-handy]) { --b-hilfe: var(--v-ziel); } }\n', '');
  assert.notEqual(ohneHandy, alle);
  assert.notEqual(ohneGrob, alle);
  for (const rot of [
    ohneHandy, ohneGrob, alle.replace(/:root:not\(\[data-handy\]\) \{ --b-hilfe: var\(--v-ab-24\)/, ':root:not([data-handy]) { --b-hilfe: var(--v-ab-16)'), alle.replace(/^:root:not\(\[data-handy\]\) \{ --b-hilfe: var\(--v-ab-24\); \}/, ':root:not([data-handy]) { --b-andere: var(--v-ab-24); }').replace('var(--b-hilfe)', 'var(--b-andere)'),
    ":root:not([data-handy]) { --b-hilfe: var(--v-ab-24); }\n.hilfe-rund { width: var(--b-hilfe); }", alle.replace("[data-handy='1'] { --b-hilfe: var(--v-ziel)", "[data-handy='1'] { --b-hilfe: var(--v-ab-24)"),
    alle.replace('@media (pointer: coarse)', '@media (pointer: fine)'), alle.replace('@media (pointer: coarse) {', '@media (pointer: coarse) { .z { color: var(--v-f-text); }').replace(/:root:not\(\[data-handy\]\) \{ --b-hilfe: var\(--v-ziel\); \} \}/, ':root { --b-hilfe: var(--v-ziel); } }'),
    `@media (max-width: 700px) { ${alle.split('\n')[0]} }\n${alle.split('\n').slice(1).join('\n')}`,
  ]) assert.ok(z19(rot).length > 0, rot);
  // in einer anderen Datei gilt die Ausnahme nicht
  assert.ok(z19(alle, SEITE).length > 0);
  // Masse unter dem Ziel, direkt, ueber eigene Variablen (auch in Ketten und in anderen Dateien), mit Abzug, Teilung, Faktor, min()
  const rot = [
    '.hilfe-rund { width: var(--v-ab-24); }', '.hilfe-link { min-height: var(--v-ab-32); }', 'button { min-height: var(--v-ab-32); }', 'a.x { height: var(--v-luft-16); }', 'input { width: var(--v-ikon-mass); }', 'select { min-width: var(--v-zeichen-mass); }',
    'textarea { block-size: var(--v-regler-hoehe); }', 'summary { inline-size: var(--v-schalter-breite); }', 'button { min-block-size: var(--v-ab-16); }', 'button { min-inline-size: var(--v-ab-16); }', 'button { MIN-HEIGHT: var(--v-ab-16); }',
    'button { min-height: var(--x, var(--v-ab-8)); }', 'button { height: calc(var(--v-ab-8) * 2); }', '.a, button { width: var(--v-ab-8); }', '@media (max-width: 700px) { button { min-height: var(--v-ab-16); } }',
    ':root { --b-x: var(--v-ab-24); }\n.hilfe-rund { width: var(--b-x); }', ':root { --b-a: var(--b-b); --b-b: var(--v-luft-8); }\nbutton { width: var(--b-a); }', ':root { --b-x: var(--v-ab-24); }\n@media (max-width: 700px) { :root { --b-x: var(--v-ziel); } }\nbutton { width: var(--b-x); }',
    ':root { --b-x: calc(var(--v-ziel) - var(--v-ab-8)); }\nbutton { min-height: var(--b-x); }', ':root { --b-x: min(var(--v-ziel), 100%); }\nbutton { min-height: var(--b-x); }', 'button { min-height: calc(var(--b-z) / 2); }\n:root { --b-z: var(--v-ziel); }', 'button { min-height: calc(var(--b-z) * 0.5); }\n:root { --b-z: var(--v-ziel); }',
    'button { min-height: calc(var(--v-ziel) - var(--v-ab-8)); }', 'button { min-height: calc(var(--v-ziel) / 2); }', 'button { min-height: calc(var(--v-ziel) * 0.5); }', 'button { min-height: calc(var(--v-ziel) * .75); }', 'button { min-height: calc(var(--v-ziel) * 0); }', 'button { min-height: calc(var(--v-ziel) * -1); }', 'button { min-height: calc(var(--v-ziel) * 1 / 2); }',
    'button { min-height: min(var(--v-ziel), 100%); }', 'button { min-height: min(100%, var(--v-ziel)); }', 'button { height: calc(min(var(--v-ziel), 5em) + var(--v-ab-8)); }',
  ];
  for (const t of rot) assert.ok(z19(t).length > 0, t);
  // eine Variable in einer anderen Datei gesetzt zaehlt auch
  assert.ok(r19Ziele(new Map([[MODUL, 'button { min-height: var(--b-x); }'], [SEITE, ':root { --b-x: var(--v-ab-24); }']])).length > 0);
  assert.deepEqual(r19Ziele(new Map([[MODUL, 'button { min-height: var(--b-x); }'], [SEITE, ':root { --b-x: var(--v-ziel); }']])), []);
  // die benannte Liste greift: jede Klasse und jede Auswahl der Liste ist bedienbar, ebenso Kennungen, Rollen und ::file-selector-button
  for (const k of BEDIENBAR_KLASSEN) assert.ok(z19(`.${k} { min-height: var(--v-ab-16); }`).length > 0, k);
  for (const k of BEDIENBAR_KLASSEN) assert.ok(z19(`.x .${k}:hover { min-height: var(--v-ab-16); }`).length > 0, k);
  for (const a of BEDIENBAR_AUSWAHLEN) assert.ok(z19(`${a} { min-height: var(--v-ab-16); }`).length > 0, a);
  assert.ok(z19('#datei { min-height: var(--v-ab-16); }').length > 0);
  assert.ok(z19('#datei::file-selector-button { min-height: var(--v-ab-16); }').length > 0);
  assert.ok(z19("div[role='tab'] { min-height: var(--v-ab-16); }").length > 0);
  assert.ok(z19("div[role='switch'] { min-height: var(--v-ab-16); }").length > 0);
  // dekorative Pseudoelemente sind kein Ziel, ::file-selector-button schon
  assert.deepEqual(z19('summary::after { width: var(--v-ab-8); height: calc(var(--v-ikon-mass-klein) / 2); }'), []);
  assert.deepEqual(z19('button::before { width: var(--v-ab-8); }'), []);
  assert.ok(z19('summary { width: var(--v-ab-8); }').length > 0);
  assert.ok(z19('summary:hover { width: var(--v-ab-8); }').length > 0);
  assert.deepEqual(z19('#unbekannt-xyz { min-height: var(--v-ab-16); }'), []);
  assert.deepEqual(z19('.unbekannt { min-height: var(--v-ab-16); }'), []);
});
test('Gegenprobe r19Erkennung: eine unbekannte Regel mit cursor: pointer ist rot', () => {
  const k = (css) => r19Erkennung(new Map([[MODUL, css]])).aus;
  assert.deepEqual(k('button { cursor: pointer; }'), []);
  assert.deepEqual(k('.weiter { cursor: pointer; }'), []);
  assert.deepEqual(k('.wort-chip span { cursor: pointer; }'), []);
  assert.deepEqual(k('#datei::file-selector-button { cursor: pointer; }'), []);
  assert.deepEqual(k('.a { cursor: default; }'), []);
  assert.ok(k('.unbekannt { cursor: pointer; }').length > 0);
  assert.ok(k('.a, .weiter { cursor: pointer; }').length > 0);
  assert.ok(k('div { cursor: pointer; }').length > 0);
  assert.ok(k('@media (max-width: 700px) { .unbekannt { cursor: pointer; } }').length > 0);
  assert.ok(k('.unbekannt { CURSOR: pointer; }').length > 0);
  assert.equal(r19Erkennung(new Map([[MODUL, 'button { cursor: pointer; }\n.a { cursor: pointer; }']])).zahl, 2);
});
test('Gegenprobe Kennungen: der Leser findet Kennungen bedienbarer Elemente in index.html und im Quelltext', () => {
  assert.deepEqual([...kennungenAusHtml('<button id="a">x</button><a id="b" href="#">y</a><div id="c"></div><div id="d" role="switch"></div><!-- <button id="e"> --><p id="f"></p>')].sort(), ['a', 'b', 'd']);
  assert.deepEqual([...kennungenAusTs("const k = document.createElement('button');\nk.id = 'x1';\nhaengeSchalter('x2', 1);\ne('button', { id: 'x3', text: 'a' });\n// e('button', { id: 'x4' });\nconst p = document.createElement('p');\np.id = 'x5';")].sort(), ['x1', 'x2', 'x3']);
});

test('Gegenprobe r19Ziele Runde 2: Schreibweisen, Rueckfaelle, clamp, negative Faktoren, Elementnamen, :is, Auswahlen am Ende, gesetzte --v-Variablen, Ausnahme nur an .hilfe-rund', () => {
  const z19 = (css, datei = MODUL) => r19Ziele(new Map([[datei, css]]));
  // die sechs gemessenen Faelle des Pruefers, an button.klein wie in module.css
  for (const wert of ['var( --v-ab-16)', 'VAR(--v-ab-16)', 'var(--v-ab-16, var(--v-ziel))', 'clamp(var(--v-ab-16), 50%, var(--v-ziel))', 'calc(var(--v-ziel) + -1 * var(--v-ab-8))', 'MIN(var(--v-ziel), 50%)']) {
    assert.ok(z19(`button.klein { min-height: ${wert}; }`).length > 0, wert);
  }
  for (const wert of [
    'var(--v-ab-16 )', 'Var(  --V-AB-16  )', 'var(--v-ziel, var(--v-ab-8))', 'var(--x, var(--v-ab-8))', 'var(--v-luft-8, var(--v-ziel))', 'CALC(var(--v-ziel) - var(--v-ab-8))', 'Calc(var(--v-ziel) / 2)', 'CLAMP(0px, var(--v-ziel), 100%)', 'clamp(var(--v-ziel), 1vw, 100%)',
    'calc(-1 * var(--v-ab-8) + var(--v-ziel))', 'calc(var(--v-ziel) * -1)', 'calc(var(--v-ziel) + -8 * var(--v-ab-4))', 'calc(var(--v-ziel) - -1 * var(--v-ab-8))', 'calc(var(--v-ziel) * -0.5)', 'Min(var(--v-ziel), 100%)', 'calc(var(--v-ziel) * 0.5)',
  ]) assert.ok(z19(`button { min-height: ${wert}; }`).length > 0, wert);
  // gute Schreibweisen bleiben gut
  for (const wert of ['VAR(--V-ZIEL)', 'var( --v-ziel )', 'calc(var(--v-ziel) + var(--v-ab-16))', 'CALC(var(--v-ziel) + var(--v-ab-16))', 'var(--v-ziel-haupt)', 'max(var(--v-ziel), 10%)']) assert.deepEqual(z19(`button { min-height: ${wert}; }`), [], wert);
  // Elementnamen in jeder Schreibweise und Inhalt von :is und :where, :not zaehlt nicht
  for (const sel of ['BUTTON.zzz', 'Button', ':is(button).zzz', ':is(.x, A).zzz', ':where(a)', ':is(:where(input)) .y > :is(select, .q)', 'div > :is(button, a)', 'INPUT[type="text"]']) assert.ok(z19(`${sel} { min-height: var(--v-ab-16); }`).length > 0, sel);
  for (const sel of ['.zzz:not(button)', ':not(button).zzz', 'div:not(:is(button))', ':is(div, p).zzz']) assert.deepEqual(z19(`${sel} { min-height: var(--v-ab-16); }`), [], sel);
  // die Auswahlen der Liste am Ende, mit beliebigem Vorfahren und Kombinator
  for (const sel of ['.liste .wort-chip span', '.wort-chip > span', '.liste > .wort-chip > span', '.wort-chip.x span.y', '.wahl.stufen > span', '.a .wahl.stufen span', '.zeit-tage > label', 'fieldset .zeit-tage label:hover']) assert.ok(z19(`${sel} { min-height: var(--v-ab-16); }`).length > 0, sel);
  for (const sel of ['.wort-chip', '.wort-chip span .x', '.wort-chip p', 'span', '.liste span', '.zeit-tage legend']) assert.deepEqual(z19(`${sel} { min-height: var(--v-ab-16); }`), [], sel);
  // jede in den Dateien gesetzte Variable ist eine eigene, auch mit dem Praefix --v-
  assert.ok(z19('button.klein { --v-meins: var(--v-ab-16); min-height: var(--v-meins); }').length > 0);
  assert.ok(z19(':root { --v-meins: var(--v-luft-8); }\nbutton { min-height: var(--v-meins); }').length > 0);
  assert.ok(r19Ziele(new Map([[MODUL, 'button { min-height: var(--v-meins); }'], [SEITE, ':root { --v-meins: var(--v-ab-16); }']])).length > 0);
  assert.deepEqual(z19('button.klein { --v-meins: var(--v-ziel); min-height: var(--v-meins); }'), []);
  // ein Zielmass nur aus einer Variable, die nur der Code setzt, ist nicht bewertbar
  assert.ok(z19('button { min-height: var(--kopf-hoehe); }').length > 0);
  assert.ok(z19('button { min-height: var(--polster-oben, var(--v-ziel)); }').length > 0);
  assert.ok(z19('button { min-height: calc(var(--kopf-hoehe) + var(--v-ziel)); }').length === 0);
  assert.match(z19('button { min-height: var(--kopf-hoehe); }')[0], /nicht bewertbar/);
  assert.deepEqual(z19('button { width: 100%; height: auto; min-width: var(--v-feld-zahl); }'), []);
  // die Ausnahme --b-hilfe gilt nur, wenn die Variable allein an .hilfe-rund gelesen wird
  const alle = ":root:not([data-handy]) { --b-hilfe: var(--v-ab-24); }\n:root[data-handy='1'] { --b-hilfe: var(--v-ziel); }\n@media (pointer: coarse) { :root:not([data-handy]) { --b-hilfe: var(--v-ziel); } }\n";
  assert.deepEqual(z19(`${alle}.hilfe-rund { width: var(--b-hilfe); height: var(--b-hilfe); }`), []);
  for (const nutzer of ['button { min-height: var(--b-hilfe); }', '.hilfe-rund, .x { width: var(--b-hilfe); }', '.hilfe-rund, button { width: var(--b-hilfe); }', '.hilfe-link { min-width: var(--b-hilfe); }', '.hilfe-rund.x { width: var(--b-hilfe); }', 'button { min-height: calc(var(--b-hilfe) + var(--v-ab-8)); }']) {
    assert.ok(z19(`${alle}${nutzer}`).length > 0, nutzer);
  }
  // die zweite Variable ueber die Ausnahme hinweg: eine Kette aus einer Variablen, die --b-hilfe liest
  assert.ok(z19(`${alle}:root { --b-x: var(--b-hilfe); }\nbutton { min-height: var(--b-x); }`).length > 0);
});

// r22 (Runde 3 am 8.12.2026, Regel N7): der Satz fuer die Maus im Bereich Mia Pack (`#ablage-text`) ist in pack.css in genau EINER Medienabfrage verborgen,
// mit genau der Bedingung `not ((pointer: fine) and (hover: hover))`. Die Bedingung braucht beide Teile: Firefox fuer Android meldet einen feinen Zeiger
// ohne Hover, eine Regel nur auf `pointer: coarse` liesse den Satz dort stehen. Der Browsertest (handy.spec.ts, Faelle N7) kann diese Lage nicht nachstellen.
// Ausserhalb dieser Medienabfrage setzt keine Regel mit der Kennung `#ablage-text` im Selektor display, visibility oder opacity.
// Grenze: eine Regel ohne die Kennung im Selektor (etwa `#ablage > p`) oder mit einer anderen Eigenschaft (`all`, `content-visibility`) sieht der Suchtest nicht;
// am Rechner faengt das der Browsertest (einstellungen-s12, Satz sichtbar), am Handy der Android-Durchlauf.
const PACK_CSS = 'entrypoints/options/pack.css';
const N7_BEDINGUNG = 'not ((pointer: fine) and (hover: hover))';
function r22AblageNurMaus(texte) {
  const aus = [];
  const eng = (t) => t.replace(/\s+/g, '').toLowerCase();
  const block = /@media([^{]*)\{\s*#ablage-text\s*\{\s*display\s*:\s*none\s*;?\s*\}\s*\}/gi;
  let zahl = 0;
  for (const [datei, roh] of texte) {
    const css = roh.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const t of css.matchAll(block)) {
      zahl++;
      if (datei !== PACK_CSS) aus.push(`${datei}: die Regel N7 steht nicht in pack.css`);
      if (eng(t[1]) !== eng(N7_BEDINGUNG)) aus.push(`${datei}: die Bedingung der Regel N7 lautet "${t[1].trim()}", soll "${N7_BEDINGUNG}"`);
    }
    const rest = css.replace(block, '');
    for (const m of rest.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      if (!/#ablage-text(?![\w-])/.test(m[1])) continue;
      if (/(^|;)\s*(display|visibility|opacity)\s*:/i.test(m[2])) aus.push(`${datei}: "${m[1].trim()}" setzt display, visibility oder opacity am Ablage-Satz ausserhalb der Regel N7`);
    }
  }
  if (zahl !== 1) aus.push(`die Regel N7 (#ablage-text ohne Maus verborgen, allein in ihrer Medienabfrage) steht ${zahl}-mal, soll genau einmal`);
  return aus;
}
test('r22AblageNurMaus: pack.css verbirgt den Ablage-Satz genau einmal, mit der Bedingung "nicht (feiner Zeiger und Hover)", keine andere Regel mit seiner Kennung setzt seine Anzeige', () => {
  assert.deepEqual(r22AblageNurMaus(TEXTE), []);
  assert.match(TEXTE.get(PACK_CSS), /#ablage-text/);
});
test('Gegenprobe r22AblageNurMaus: fehlende Regel, schwaechere oder andere Bedingung, falsche Datei, zweite Regel, Anzeige ausserhalb', () => {
  const gut = `#ablage-text { margin: 0; }\n@media ${N7_BEDINGUNG} {\n  #ablage-text { display: none; }\n}\n`;
  const mit = (css, datei = PACK_CSS) => r22AblageNurMaus(new Map([[datei, css]]));
  assert.deepEqual(mit(gut), []);
  assert.deepEqual(mit('@media NOT ((pointer:fine) AND (hover:hover)){#ablage-text{display:none}}'), [], 'Schreibweise ohne Leerzeichen');
  assert.deepEqual(mit(`/* @media (pointer: coarse) { #ablage-text { display: none; } } */\n${gut}`), [], 'Kommentar zaehlt nicht');
  for (const [name, css] of [
    ['Regel fehlt', '#ablage-text { margin: 0; }'],
    ['nur grober Zeiger', gut.replace(N7_BEDINGUNG, '(pointer: coarse)')],
    ['nur ohne Hover', gut.replace(N7_BEDINGUNG, '(hover: none)')],
    ['ohne not', gut.replace(N7_BEDINGUNG, '((pointer: fine) and (hover: hover))')],
    ['oder statt und', gut.replace(N7_BEDINGUNG, 'not ((pointer: fine) or (hover: hover))')],
    ['nur Breite', gut.replace(N7_BEDINGUNG, '(width < 700px)')],
    ['zweimal', gut + gut],
    ['zweite Regel mit anderer Bedingung', `${gut}@media (pointer: coarse) { #ablage-text { display: none; } }`],
    ['immer verborgen', `${gut}#ablage-text { display: none; }`],
    ['wieder gezeigt', `${gut}#ablage #ablage-text { display: block; }`],
    ['in anderer Medienabfrage gezeigt', `${gut}@media (width < 700px) { .x, #ablage-text { display: block; } }`],
    ['unsichtbar ueber Deckkraft', `${gut}#ablage-text { opacity: 0; }`],
    ['nicht allein in der Medienabfrage', `@media ${N7_BEDINGUNG} { #ablage-text, #datei-name { display: none; } }`],
  ]) assert.ok(mit(css).length > 0, name);
  assert.ok(mit(gut, 'entrypoints/options/module.css').length > 0, 'falsche Datei');
  assert.deepEqual(mit(`${gut}#ablage-text-neu { display: none; }\n.x { display: none; }`), [], 'andere Kennung und andere Regeln bleiben frei');
});
