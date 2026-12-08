// Suchtest ohne Browser fuer die Gestaltung "Rose" der Bausteine (E9c): rose.css wird nach den Regeln 1 bis 13 des Plans durchsucht, jede Regel hat eine
// Gegenprobe auf einem veraenderten Text. Dazu: rose.css gestaltet jede Klasse, die bausteine.css gestaltet; zeichen.ts hat Formen fuer jeden Namen;
// rose.ts und zeichen.ts enthalten keine Saetze. Die Regeln unten sind die Spezifikation: wer sie aendert, aendert einen Test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ROSE_HELL, WERTE } from '../../src/oberflaeche/design/werte.ts';

const wurzel = new URL('../../', import.meta.url);
const lies = (p) => readFileSync(new URL(p, wurzel), 'utf8');
const ROSE_CSS = lies('src/oberflaeche/bausteine/rose.css');
const ALTE_CSS = lies('src/oberflaeche/bausteine/bausteine.css');

// ---------- ein kleiner Zerleger fuer CSS ----------
const ohneKommentare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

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

/** Liefert Regeln { selektoren, decls, media } und Schluesselbilder { keyframes }. */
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
      if (kopf.startsWith('@media')) block(innen, kopf);
      else if (kopf.startsWith('@keyframes')) bilder.push({ kopf, innen });
      else regeln.push({ selektoren: kopf.split(',').map((s) => s.trim()).filter(Boolean), decls: deklarationen(innen), media: media ?? null, kopf });
      i = k;
    }
  };
  block(text, null);
  return { regeln, bilder, text };
}

/** Liefert zu jedem var( mit Rueckfall { name, rueckfall }. */
function rueckfaelle(wert) {
  const aus = [];
  for (const m of wert.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)\s*,/g)) {
    let d = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < wert.length && d > 0) {
      if (wert[i] === '(') d++;
      else if (wert[i] === ')') d--;
      i++;
    }
    aus.push({ name: m[1], rueckfall: wert.slice(start, i - 1).trim() });
  }
  return aus;
}
const ohneVar = (wert) => wert.replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'VAR');
const ROSE_SCHLUESSEL = new Set(Object.keys(ROSE_HELL));
const ALTE_SCHLUESSEL = new Set(Object.keys(WERTE));
// Oertliche Hilfsgroessen: --v-spalten und --v-spalten-schmal setzt bausteine.ts, --wert setzt regler.ts, --rand setzt rose.css selbst.
const OERTLICH = new Set(['--v-spalten', '--v-spalten-schmal', '--wert', '--rand']);

// Die bedienbaren Klassen (Regel 9 und 10)
const ZIELE = ['.v-knopf', '.v-schalter-knopf', '.v-stufe', '.v-wahl-karte', '.v-chip', '.v-frage', '.v-auf-kopf', '.v-regler-eingabe', '.v-auswahl-feld', '.v-feld-eingabe', '.v-reiter', '.v-vorschau-kachel', '.v-vorschau-punkt', '.v-vorschau-zu', '.v-vorschau-zurueck'];
// Pille nur hier (Regel 5): Schalter-Bahn und ihr Knopf, Regler-Spur, Fuellung und Griff, Zustandszeichen, runder Haken, Punkte der Vorschau, Fortschrittsbahn, Lade-Ring
const PILLE_ERLAUBT = new Set([
  '.v-bahn', '.v-bahn::after',
  ".v-regler-eingabe[type='range']::-webkit-slider-runnable-track", ".v-regler-eingabe[type='range']::-webkit-slider-thumb",
  ".v-regler-eingabe[type='range']::-moz-range-track", ".v-regler-eingabe[type='range']::-moz-range-progress", ".v-regler-eingabe[type='range']::-moz-range-thumb",
  '.v-zustand-zeichen', '.v-haken', '.v-vorschau-punkt-marke', '.v-fortschritt', '.v-fortschritt-fuellung', '.v-knopf-ring', '.v-meldung-ring',
]);
// Zierlinien (Trennlinien, nie ein Bedienrand): hier darf f-linie stehen
const LINIE_ERLAUBT = new Set(['.v-aufklapper', '.v-gruppe-titel', '.v-zeile', ".v-reiterleiste[data-lage='unten']"]);
const AUSNAHME_VERLAUF = "linear-gradient(to right, var(--v-f-akzent) var(--wert), var(--v-f-linie-steuer) var(--wert))";
const AUSNAHME_BACKDROP = 'color-mix(in srgb, var(--v-f-schleier-schwarz) 60%, transparent)';
const SPUR = ".v-regler-eingabe[type='range']::-webkit-slider-runnable-track";
const ERLAUBTE_BREITEN = new Set(['700px', '1000px', '1200px']);

const FARBNAMEN = /(?<![-\w])(white|black|red|green|blue|gray|grey|pink|purple|orange|yellow|silver|navy|teal|maroon|lime|aqua|fuchsia|olive|cyan|magenta|brown|gold|violet|rebeccapurple|crimson|coral|salmon|tomato)(?![-\w])/i;
const FARBFUNKTION = /\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/;
const FREIE_LAENGE = /(?<![\w.-])-?\d*\.?\d+(px|rem|em|pt|ch|ex|cm|mm|in|pc|vmin|vmax|svh|lvh|vi|vb|ms|s)\b/;
const grundKlasse = (sel) => sel.replace(/\[[^\]]*\]/g, '').replace(/::?[a-z-]+(\([^)]*\))?/g, '').trim().split(/\s+/).pop();

// ---------- die dreizehn Regeln, jede liefert eine Liste von Texten (leer = gut) ----------
function regel1(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    for (const d of r.decls) {
      const w = ohneVar(d.wert);
      const ausnahme = d.prop === 'background' && r.selektoren.every((s) => s.endsWith('::backdrop')) && d.wert === AUSNAHME_BACKDROP;
      if (ausnahme) continue;
      if (/#[0-9a-fA-F]{3,8}\b/.test(w) || FARBFUNKTION.test(w) || FARBNAMEN.test(w)) aus.push(`R1 Farbwert in ${r.kopf}: ${d.prop}: ${d.wert}`);
      for (const f of rueckfaelle(d.wert)) {
        if (/#[0-9a-fA-F]{3,8}\b/.test(f.rueckfall) || FARBFUNKTION.test(f.rueckfall) || FARBNAMEN.test(f.rueckfall)) aus.push(`R1 Farbwert als Rueckfall von ${f.name} in ${r.kopf}: ${f.rueckfall}`);
      }
      if (/url\(/.test(d.wert)) aus.push(`R1 url( in ${r.kopf}: ${d.prop}`);
    }
  }
  return aus;
}
function regel2(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) if (FREIE_LAENGE.test(ohneVar(d.wert))) aus.push(`R2 freie Laenge oder Zeit in ${r.kopf}: ${d.prop}: ${d.wert}`);
    if (r.media) for (const m of r.media.matchAll(/(\d+(?:\.\d+)?px)/g)) if (!ERLAUBTE_BREITEN.has(m[1])) aus.push(`R2 Breitenstufe ${m[1]} nicht erlaubt in ${r.media}`);
  }
  for (const b of z.bilder) if (FREIE_LAENGE.test(b.innen)) aus.push(`R2 freie Laenge in ${b.kopf}`);
  return aus;
}
function regel3(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (d.prop.startsWith('--') && !OERTLICH.has(d.prop)) aus.push(`R3 unbekannte Hilfsgroesse ${d.prop} in ${r.kopf}`);
      for (const f of rueckfaelle(d.wert)) {
        if (!OERTLICH.has(f.name) || !/^-?\d+(\.\d+)?$/.test(f.rueckfall)) aus.push(`R3 Rueckfallwert in var(${f.name}, ${f.rueckfall}) in ${r.kopf}: nur eine Zahl ohne Einheit und nur bei oertlichen Hilfsvariablen`);
      }
      for (const m of d.wert.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
        const name = m[1];
        if (OERTLICH.has(name)) continue;
        if (!name.startsWith('--v-')) {
          aus.push(`R3 unbekannter Name ${name} in ${r.kopf}`);
          continue;
        }
        const schluessel = name.slice(4);
        if (ALTE_SCHLUESSEL.has(schluessel)) aus.push(`R3 alter Name ${name} in ${r.kopf}`);
        else if (!ROSE_SCHLUESSEL.has(schluessel)) aus.push(`R3 unbekannter Schluessel ${name} in ${r.kopf}`);
      }
    }
  }
  return aus;
}
function regel4(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    const titel = r.selektoren.every((s) => s === '.v-gruppe-titel' || s === '.v-dialog-titel');
    const eigen = (p) => r.decls.find((d) => d.prop === p)?.wert;
    for (const d of r.decls) {
      const ort = `in ${r.kopf}`;
      if (d.prop === 'font') aus.push(`R4 Kurzwert font ${ort}`);
      if (d.prop === 'font-family' && !/^var\(--v-fam-(titel|text|stimme)\)$/.test(d.wert)) aus.push(`R4 font-family ${d.wert} ${ort}`);
      if (d.prop === 'font-family' && d.wert === 'var(--v-fam-titel)' && !titel) aus.push(`R4 fam-titel nur fuer Gruppentitel und Dialogtitel ${ort}`);
      if (d.prop === 'font-size' && !/^var\(--v-g-(14|16|20|28|40|schau)\)$/.test(d.wert)) aus.push(`R4 font-size ${d.wert} ${ort} (nur g-14 und groesser, Lesetext mindestens g-14)`);
      if (d.prop === 'line-height' && !/^var\(--v-z-(\d+|schau)\)$/.test(d.wert)) aus.push(`R4 line-height ${d.wert} ${ort}`);
      if (d.prop === 'font-weight' && !/^var\(--v-gw-(text|mittel|stark|wort)\)$/.test(d.wert)) aus.push(`R4 font-weight ${d.wert} ${ort}`);
      if (d.prop === 'letter-spacing' && d.wert !== 'var(--v-titel-laufweite)') aus.push(`R4 letter-spacing ${d.wert} ${ort}`);
      if (d.prop === 'font-style' && d.wert === 'italic' && eigen('font-family') !== 'var(--v-fam-stimme)') aus.push(`R4 kursiv nur in Mias Stimme ${ort}`);
    }
    if (titel) {
      if (eigen('font-family') !== 'var(--v-fam-titel)') aus.push(`R4 Titel ohne fam-titel in ${r.kopf}`);
      if (eigen('font-weight') !== 'var(--v-gw-text)') aus.push(`R4 Titel nicht in gw-text in ${r.kopf}`);
    }
  }
  return aus;
}
function regel5(css) {
  const aus = [];
  const OK = new Set(['var(--v-ecke-steuer)', 'var(--v-ecke-flaeche)', 'var(--v-ecke-pille)', '0', 'inherit']);
  for (const r of zerlege(css).regeln) {
    const d = r.decls.find((x) => x.prop === 'border-radius');
    if (!d) continue;
    if (!OK.has(d.wert)) aus.push(`R5 border-radius ${d.wert} in ${r.kopf}`);
    if (d.wert === 'var(--v-ecke-pille)') for (const s of r.selektoren) if (!PILLE_ERLAUBT.has(s)) aus.push(`R5 Pille an ${s}`);
    for (const s of r.selektoren) {
      if (!s.includes('::') && ZIELE.includes(grundKlasse(s)) && !['var(--v-ecke-steuer)', '0', 'inherit'].includes(d.wert)) aus.push(`R5 bedienbar ${s} nicht in ecke-steuer`);
    }
  }
  return aus;
}
function regel6(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (/gradient\(/.test(d.wert)) {
        const ok = d.prop === 'background' && d.wert === AUSNAHME_VERLAUF && r.selektoren.length === 1 && r.selektoren[0] === SPUR;
        if (!ok) aus.push(`R6 Verlauf in ${r.kopf}: ${d.prop}`);
      }
      if (d.prop === 'backdrop-filter' || d.prop === '-webkit-backdrop-filter') aus.push(`R6 backdrop-filter in ${r.kopf}`);
      if (d.prop === 'filter' && /blur\(/.test(d.wert)) aus.push(`R6 filter blur in ${r.kopf}`);
    }
  }
  return aus;
}
function regel7(css) {
  const aus = [];
  const z = zerlege(css);
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (d.prop !== 'box-shadow') continue;
      if (d.wert === 'none') continue;
      if (d.wert !== 'var(--v-schatten-vorschau)') aus.push(`R7 box-shadow ${d.wert} in ${r.kopf}`);
      else for (const s of r.selektoren) if (!s.startsWith('.v-vorschau-')) aus.push(`R7 Schatten an ${s}, erlaubt nur an der Vorschau`);
    }
  }
  const dialog = z.regeln.find((r) => r.selektoren.includes('.v-dialog'));
  const wert = (r, p) => r?.decls.find((d) => d.prop === p)?.wert;
  if (!dialog) aus.push('R7 Regel fuer .v-dialog fehlt');
  else {
    if (wert(dialog, 'border') !== 'var(--v-strich) solid var(--v-f-linie-steuer)') aus.push('R7 Dialog ohne Linie strich in f-linie-steuer');
    if (wert(dialog, 'border-radius') !== 'var(--v-ecke-flaeche)') aus.push('R7 Dialog nicht in ecke-flaeche');
    if (wert(dialog, 'background') !== 'var(--v-f-flaeche)') aus.push('R7 Dialog nicht auf Flaeche');
  }
  const schleier = z.regeln.find((r) => r.selektoren.includes('.v-dialog::backdrop'));
  if (!schleier || wert(schleier, 'background') !== AUSNAHME_BACKDROP) aus.push('R7 ::backdrop nicht als color-mix mit 60 Prozent f-schleier-schwarz');
  return aus;
}
function regel8(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) for (const d of r.decls) if (d.prop === 'opacity' && !['0', '1'].includes(d.wert)) aus.push(`R8 opacity ${d.wert} in ${r.kopf}`);
  return aus;
}
function regel9(css) {
  const aus = [];
  const regeln = zerlege(css).regeln.filter((r) => !r.media);
  for (const klasse of ZIELE) {
    // Die GRUNDREGEL: Selektor genau die Klasse (bei Reglern mit [type='range']); eine Variante wie [data-groesse='haupt'] ersetzt sie nicht
    const grund = regeln.filter((r) => r.selektoren.some((s) => s === klasse || s === `${klasse}[type='range']`));
    const hat = (p) => grund.some((r) => r.decls.some((d) => d.prop === p && /^var\(--v-ziel(-haupt|-gross)?\)$|^calc\(var\(--v-ziel(-haupt|-gross)?\) [+*] /.test(d.wert)));
    if (!hat('min-height')) aus.push(`R9 ${klasse}: min-height aus --v-ziel fehlt in der Grundregel`);
    if (!hat('min-width')) aus.push(`R9 ${klasse}: min-width aus --v-ziel fehlt in der Grundregel`);
  }
  for (const [sel, ziel] of [["[data-groesse='haupt']", 'var(--v-ziel-haupt)'], ["[data-groesse='gross']", 'var(--v-ziel-gross)']]) {
    const r = regeln.find((x) => x.selektoren.includes(`.v-knopf${sel}`));
    if (!r || r.decls.find((d) => d.prop === 'min-height')?.wert !== ziel) aus.push(`R9 Knopf ${sel} ohne min-height ${ziel}`);
  }
  return aus;
}
function regel10(css) {
  const aus = [];
  const regeln = zerlege(css).regeln;
  const hatOutline = (r) => r.decls.some((d) => d.prop.startsWith('outline'));
  const fokus = regeln.filter((r) => r.selektoren.some((s) => s.includes(':focus-visible') && !s.includes(':has(')) && hatOutline(r));
  if (fokus.length !== 1) aus.push(`R10 ${fokus.length} Fokusregeln statt einer gemeinsamen`);
  // Weitere :focus-visible-Regeln ohne outline sind nur erlaubt, um eine alte Regel in tokens.css zu uebersteuern (N1: Radius des Reglers), und setzen dann nur border-radius
  for (const r of regeln) {
    if (!r.selektoren.some((s) => s.includes(':focus-visible')) || hatOutline(r)) continue;
    if (!r.decls.every((d) => d.prop === 'border-radius' && d.wert === 'var(--v-ecke-steuer)')) aus.push(`R10 Fokusregel ohne outline mit anderem Inhalt in ${r.kopf}`);
  }
  const f = fokus[0];
  if (f) {
    const wert = (p) => f.decls.find((d) => d.prop === p)?.wert;
    if (wert('outline') !== 'var(--v-fokus-breite) solid var(--v-f-fokus)') aus.push(`R10 outline ${wert('outline')}`);
    if (wert('outline-offset') !== 'var(--v-fokus-abstand)') aus.push(`R10 outline-offset ${wert('outline-offset')}`);
    for (const k of ZIELE) {
      const hat = f.selektoren.some((s) => s.replace(/\[[^\]]*\]/g, '') === `${k}:focus-visible`);
      if (!hat) aus.push(`R10 ${k} fehlt in der gemeinsamen Fokusregel`);
    }
  }
  for (const r of regeln) {
    if (r === f) continue;
    for (const d of r.decls) {
      if (!d.prop.startsWith('outline')) continue;
      const zeile = r.selektoren.every((s) => s.includes(':has(:focus-visible)'));
      const gleich = d.prop === 'outline' && d.wert === 'var(--v-fokus-breite) solid var(--v-f-fokus)';
      if (!(zeile && gleich)) aus.push(`R10 ${d.prop}: ${d.wert} ausserhalb der Fokusregel in ${r.kopf}`);
    }
  }
  return aus;
}
const REIHE_OK = /^(background-color|border-color|color|transform|opacity|VAR|,|\s)+$/;
function regel11(css) {
  const aus = [];
  const z = zerlege(css);
  const mitUebergang = new Set();
  const mitAnimation = new Set();
  for (const r of z.regeln) {
    for (const d of r.decls) {
      if (d.prop === 'transition') {
        if (!r.media) for (const s of r.selektoren) mitUebergang.add(s);
        for (const teil of d.wert.split(',')) {
          if (!teil.includes('var(--v-dauer)') || !teil.includes('var(--v-kurve)')) aus.push(`R11 transition ohne dauer und kurve in ${r.kopf}: ${teil.trim()}`);
        }
        const rest = d.wert.replace(/var\(--v-dauer\)|var\(--v-kurve\)/g, 'VAR');
        if (!REIHE_OK.test(rest)) aus.push(`R11 transition mit Fremdem in ${r.kopf}: ${d.wert}`);
      }
      if (d.prop === 'animation') {
        if (!r.media) for (const s of r.selektoren) mitAnimation.add(s);
        const ok = d.wert === 'v-ring-dreht calc(var(--v-dauer) * 5) linear infinite' || d.wert === 'none';
        if (!ok) aus.push(`R11 animation ${d.wert} in ${r.kopf}`);
      }
      if (d.prop === 'animation-duration' || d.prop === 'transition-duration' || d.prop === 'transition-delay' || d.prop === 'animation-delay') aus.push(`R11 ${d.prop} in ${r.kopf}`);
    }
  }
  for (const b of z.bilder) if (b.kopf !== '@keyframes v-ring-dreht') aus.push(`R11 unbekannte Bewegung ${b.kopf}`);
  const still = z.regeln.filter((r) => r.media && /prefers-reduced-motion:\s*reduce/.test(r.media));
  if (!still.length) aus.push('R11 kein Block fuer prefers-reduced-motion');
  const gedeckt = new Set(still.filter((r) => r.decls.some((d) => d.prop === 'transition-property' && d.wert === 'opacity')).flatMap((r) => r.selektoren));
  const ohneAnimation = new Set(still.filter((r) => r.decls.some((d) => d.prop === 'animation' && d.wert === 'none')).flatMap((r) => r.selektoren));
  for (const s of mitUebergang) if (!gedeckt.has(s)) aus.push(`R11 ${s} hat eine transition, aber im Block fuer reduzierte Bewegung fehlt transition-property: opacity`);
  for (const s of mitAnimation) if (!ohneAnimation.has(s)) aus.push(`R11 ${s} dreht auch bei reduzierter Bewegung`);
  return aus;
}
function regel12(css) {
  const aus = [];
  for (const r of zerlege(css).regeln) {
    for (const s of r.selektoren) {
      if (!s.startsWith('.v-')) aus.push(`R12 Selektor beginnt nicht mit einer Klasse .v-: ${s}`);
      if (/^\.v-baustein\s/.test(s)) aus.push(`R12 Sammelregel auf Nachkommen von .v-baustein: ${s}`);
      if (/^\*|^[^.]*\*/.test(s)) aus.push(`R12 Stern in ${s}`);
    }
  }
  return aus;
}
const PUDER_GRUND = new Set(['.v-reiter', '.v-reiter-text', '.v-zustand', '.v-zustand-text', '.v-erklaerung']);
// Zeichen (Symbole) brauchen 3 zu 1, nicht 4,5 zu 1: f-akzent auf f-puder (hell 4,39) ist dort erlaubt (Entscheidung der Leitung N2); Text nie
const ZEICHEN_AUF_PUDER = new Set(['.v-reiter-zeichen']);
// Zeichen mit eigenem Grund (f-akzent mit f-auf-akzent) liegen nicht auf f-puder, auch wenn ihr Halter es tut
const ZEICHEN_EIGENER_GRUND = new Set(['.v-zustand-zeichen']);
const teile = (sel) => sel.split(/[\s>+~]+/).filter(Boolean).map((t) => t.replace(/\[[^\]]*\]/g, '').replace(/::?[a-z-]+(\([^)]*\))?/g, ''));
function regel13(css) {
  const aus = [];
  const regeln = zerlege(css).regeln;
  for (const r of regeln) {
    const wert = (p) => r.decls.find((d) => d.prop === p)?.wert;
    const hintergrund = `${wert('background') ?? ''} ${wert('background-color') ?? ''}`;
    if (wert('color') === 'var(--v-f-akzent)') {
      if (/var\(--v-f-(puder|blase)\)/.test(hintergrund) && !r.selektoren.every((s) => ZEICHEN_AUF_PUDER.has(grundKlasse(s)))) aus.push(`R13 f-akzent als Text auf f-puder oder f-blase in ${r.kopf}`);
      // Auch Nachkommen eines Puder-Grundes zaehlen (F3: Text in f-akzent in einem Nachkommen von .v-zustand)
      for (const s of r.selektoren) if (teile(s).some((t) => PUDER_GRUND.has(t)) && !ZEICHEN_EIGENER_GRUND.has(grundKlasse(s)) && !ZEICHEN_AUF_PUDER.has(grundKlasse(s))) aus.push(`R13 f-akzent als Text an ${s} (liegt auf f-puder)`);
    }
    for (const d of r.decls) {
      if (/^(border|outline)/.test(d.prop) && /var\(--v-f-linie\)/.test(d.wert)) {
        for (const s of r.selektoren) if (!LINIE_ERLAUBT.has(s)) aus.push(`R13 f-linie (Zierde) als Rand an ${s}, Bedienraender sind f-linie-steuer`);
      }
    }
  }
  for (const [sel, merke] of [[".v-wahl-karte[aria-checked='true']", 'Karte'], [".v-chip[aria-pressed='true']", 'Chip']]) {
    const r = regeln.find((x) => x.selektoren.includes(sel));
    const w = (p) => r?.decls.find((d) => d.prop === p)?.wert;
    if (w('--rand') !== 'var(--v-strich-wahl)' || w('border-color') !== 'var(--v-f-akzent)') aus.push(`R13 gewaehlte ${merke} ohne Rand strich-wahl in f-akzent`);
  }
  return aus;
}

const REGELN = { 1: regel1, 2: regel2, 3: regel3, 4: regel4, 5: regel5, 6: regel6, 7: regel7, 8: regel8, 9: regel9, 10: regel10, 11: regel11, 12: regel12, 13: regel13 };
/** Alle Regeln auf einem Text; liefert die Verstoesse (leer = gut), jeder beginnt mit "R<Nummer> ". */
function verstoesse(css) {
  return Object.values(REGELN).flatMap((f) => f(css));
}
const nummern = (liste) => [...new Set(liste.map((t) => /^R(\d+) /.exec(t)[1]))].sort();
function mit(css, von, nach) {
  assert.equal(css.split(von).length - 1, 1, `Stelle fuer die Gegenprobe nicht eindeutig: ${von}`);
  return css.replace(von, nach);
}

// ---------- die Pruefungen ----------
test('Zerleger: findet Regeln, Medien und Schluesselbilder in rose.css', () => {
  const z = zerlege(ROSE_CSS);
  assert.ok(z.regeln.length > 150, `nur ${z.regeln.length} Regeln`);
  assert.ok(z.regeln.some((r) => r.media && r.media.includes('700px')));
  assert.ok(z.regeln.some((r) => r.media && r.media.includes('prefers-reduced-motion')));
  assert.equal(z.bilder.length, 1);
  assert.deepEqual(deklarationen('a: b(c; d); e: f'), [{ prop: 'a', wert: 'b(c; d)' }, { prop: 'e', wert: 'f' }]);
});

test('rose.css: alle dreizehn Regeln halten, kein Verstoss', () => {
  assert.deepEqual(verstoesse(ROSE_CSS), []);
});

test('Regel 1: kein Farbwert, kein url(, mit Gegenprobe', () => {
  assert.deepEqual(regel1(ROSE_CSS), []);
  for (const t of ['color: #fff', 'color: #ab12cd', 'color: rgb(1 2 3)', 'color: hsl(10 20% 30%)', 'color: red', 'background: white', 'background: url(x.png)', 'color: color-mix(in srgb, red, blue)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['1'], `${t}: ${v.join(' | ')}`);
  }
  for (const t of ['color: var(--v-f-text, #abc)', 'color: var(--v-f-text, red)', 'color: var(--v-f-text, rgb(1 2 3))', 'color: var(--v-f-text, var(--v-f-grund, #fff))']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.ok(v.some((x) => x.startsWith('R1 ')), `${t}: Rueckfallfarbe nicht gefangen`);
  }
  const ok = verstoesse(`${ROSE_CSS}\n.v-x { color: transparent; border-color: currentColor; }`);
  assert.deepEqual(ok, []);
});

test('Regel 2: keine freie Laenge, keine freie Zeit, Breitenstufen nur 700, 1000, 1200, mit Gegenprobe', () => {
  assert.deepEqual(regel2(ROSE_CSS), []);
  for (const t of ['width: 10px', 'margin: 1rem', 'padding: 0.5em', 'font-size: 12pt', 'max-width: 60ch', 'transition-delay: 100ms', 'animation-delay: 1s', 'top: -2px']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.ok(v.some((x) => x.startsWith('R2 ')), `${t} nicht gefangen`);
    assert.ok(!v.some((x) => !x.startsWith('R2 ') && !x.startsWith('R4 ') && !x.startsWith('R11 ')), `${t}: fremder Verstoss ${v.join(' | ')}`);
  }
  const erlaubt = verstoesse(`${ROSE_CSS}\n.v-x { width: 0; height: 100%; flex: 1 1 0; grid-template-columns: 1fr 2fr; transform: rotate(45deg); max-height: 92vh; width: min(92vw, var(--v-dialog-breite)); }`);
  assert.deepEqual(erlaubt, []);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n@media (width < 800px) { .v-x { display: none; } }`)), ['2']);
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n@media (width < 1200px) { .v-x { display: none; } }`), []);
});

test('Regel 3: jedes var(--v-x) nennt einen Schluessel aus ROSE_HELL oder eine feste oertliche Hilfsgroesse, kein alter Name', () => {
  assert.deepEqual(regel3(ROSE_CSS), []);
  const benutzt = new Set([...ohneKommentare(ROSE_CSS).matchAll(/var\(\s*(--v-[a-z0-9-]+)/g)].map((m) => m[1]));
  assert.ok(benutzt.size > 60, `nur ${benutzt.size} Namen benutzt`);
  for (const alt of ['--v-rosa-500', '--v-a-3', '--v-r-s', '--v-fingerziel', '--v-schrift-text', '--v-verlauf-akzent', '--v-glas', '--v-spur-b', '--v-schatten', '--v-text', '--v-rand', '--v-weiss', '--v-lav-500', '--v-dauer-kurz']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { color: var(${alt}); }`);
    assert.deepEqual(nummern(v), ['3'], `${alt}: ${v.join(' | ')}`);
  }
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x { color: var(--v-gibt-es-nicht); }`)), ['3']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x { color: var(--frei); }`)), ['3']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x { --frei: 1; }`)), ['3']);
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { width: var(--v-spalten, 3); height: var(--wert); }`), []);
  // N11: ein Rueckfallwert ist nur bei den oertlichen Hilfsvariablen und nur als Zahl ohne Einheit erlaubt
  for (const t of ['color: var(--v-f-text, 1)', 'width: var(--v-spalten, 3px)', 'width: var(--v-spalten, var(--v-ab-8))', 'width: var(--wert, 0%)', 'width: var(--v-ziel, 44)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.ok(v.some((x) => x.startsWith('R3 ')), `${t}: Rueckfall nicht gefangen`);
  }
});

test('Regel 4: Schrift nur ueber Familien, Groessen, Zeilen und Gewichte der Leitern, Titel in der Titelschrift, mit Gegenprobe', () => {
  assert.deepEqual(regel4(ROSE_CSS), []);
  const z = zerlege(ROSE_CSS);
  for (const t of ['.v-gruppe-titel', '.v-dialog-titel']) {
    const r = z.regeln.find((x) => x.selektoren.includes(t));
    assert.equal(r.decls.find((d) => d.prop === 'font-family').wert, 'var(--v-fam-titel)', t);
    assert.equal(r.decls.find((d) => d.prop === 'font-weight').wert, 'var(--v-gw-text)', t);
  }
  const faelle = [
    'font: 700 var(--v-g-16) var(--v-fam-text)',
    'font-family: var(--v-ab-8)',
    'font-family: serif',
    'font-family: var(--v-fam-titel)',
    'font-size: var(--v-g-12)',
    'font-size: var(--v-ab-8)',
    'line-height: 1.5',
    'line-height: var(--v-g-16)',
    'font-weight: 700',
    'font-weight: var(--v-ab-8)',
    'letter-spacing: 0',
    'font-style: italic',
  ];
  for (const t of faelle) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['4'], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { font-family: var(--v-fam-stimme); font-style: italic; font-weight: var(--v-gw-mittel); }`), []);
  // Titel: Gewicht oder Familie umgestellt
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, 'font-family: var(--v-fam-titel); font-size: var(--v-g-28); line-height: var(--v-z-28); font-weight: var(--v-gw-text); letter-spacing: var(--v-titel-laufweite); }\n.v-gruppe-info', 'font-family: var(--v-fam-text); font-size: var(--v-g-28); line-height: var(--v-z-28); font-weight: var(--v-gw-text); letter-spacing: var(--v-titel-laufweite); }\n.v-gruppe-info'))), ['4']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, 'font-family: var(--v-fam-titel); font-size: var(--v-g-28); line-height: var(--v-z-28); font-weight: var(--v-gw-text); letter-spacing: var(--v-titel-laufweite); }\n.v-dialog-inhalt', 'font-family: var(--v-fam-titel); font-size: var(--v-g-28); line-height: var(--v-z-28); font-weight: var(--v-gw-stark); letter-spacing: var(--v-titel-laufweite); }\n.v-dialog-inhalt'))), ['4']);
});

test('Regel 5: Ecken nur steuer, flaeche, pille, 0 oder inherit, die Pille nur an der festen Liste, mit Gegenprobe', () => {
  assert.deepEqual(regel5(ROSE_CSS), []);
  for (const t of ['border-radius: var(--v-ab-8)', 'border-radius: var(--v-ecke-pille)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['5'], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { border-radius: 0; } .v-y { border-radius: inherit; } .v-z { border-radius: var(--v-ecke-flaeche); }`), []);
  // ein Bedienelement in Pille oder Flaeche
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-chip { border-radius: var(--v-ecke-pille); }`)), ['5']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-knopf { border-radius: var(--v-ecke-flaeche); }`)), ['5']);
  // die Pille am Stufenknopf, wie es die alte Gestalt hatte
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, '.v-stufe { --rand: var(--v-strich); min-width: var(--v-ziel);', '.v-stufe { --rand: var(--v-strich); border-radius: var(--v-ecke-pille); min-width: var(--v-ziel);'))), ['5']);
  // die Pille an der Bahn bleibt erlaubt
  const bahn = zerlege(ROSE_CSS).regeln.find((r) => r.selektoren.includes('.v-bahn'));
  assert.equal(bahn.decls.find((d) => d.prop === 'border-radius').wert, 'var(--v-ecke-pille)');
});

test('Regel 6: kein Verlauf ausser der einen Spur in Chromium in genau dieser Form, kein backdrop-filter, kein filter blur, mit Gegenprobe', () => {
  assert.deepEqual(regel6(ROSE_CSS), []);
  const spur = zerlege(ROSE_CSS).regeln.find((r) => r.selektoren.includes(SPUR));
  assert.equal(spur.decls.find((d) => d.prop === 'background').wert, AUSNAHME_VERLAUF);
  for (const t of ['background: linear-gradient(to right, var(--v-f-akzent), var(--v-f-text))', 'background: radial-gradient(var(--v-f-akzent), var(--v-f-text))', 'backdrop-filter: none', 'filter: blur(var(--v-ab-4))']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['6'], `${t}: ${v.join(' | ')}`);
  }
  // die Ausnahme ist eng: eine andere Form in der Spur oder dieselbe Form an anderer Stelle faellt auf
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, AUSNAHME_VERLAUF, 'linear-gradient(to left, var(--v-f-akzent) var(--wert), var(--v-f-linie-steuer) var(--wert))'))), ['6']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x { background: ${AUSNAHME_VERLAUF}; }`)), ['6']);
});

test('Regel 7: Schatten nur none oder der Vorschau-Schatten an .v-vorschau-*, der Dialog mit Linie und Schleier ohne Unschaerfe, mit Gegenprobe', () => {
  assert.deepEqual(regel7(ROSE_CSS), []);
  for (const t of ['box-shadow: var(--v-schatten-vorschau)', 'box-shadow: var(--v-schatten-figur)', 'box-shadow: 0 0 var(--v-ab-4) var(--v-f-text)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['7'], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-vorschau-x { box-shadow: var(--v-schatten-vorschau); } .v-y { box-shadow: none; }`), []);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-dialog { box-shadow: var(--v-schatten-vorschau); }`)), ['7']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, 'border: var(--v-strich) solid var(--v-f-linie-steuer); border-radius: var(--v-ecke-flaeche); background: var(--v-f-flaeche); color: var(--v-f-text); font-family: var(--v-fam-text);', 'border: var(--v-strich) solid var(--v-f-linie); border-radius: var(--v-ecke-flaeche); background: var(--v-f-flaeche); color: var(--v-f-text); font-family: var(--v-fam-text);'))).filter((n) => n !== '13'), ['7']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, AUSNAHME_BACKDROP, 'color-mix(in srgb, var(--v-f-schleier-schwarz) 90%, transparent)'))).filter((n) => n !== '1'), ['7']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-dialog::backdrop { backdrop-filter: blur(var(--v-ab-4)); }`)), ['6']);
});

test('Regel 8: opacity nur 0 oder 1, mit Gegenprobe', () => {
  assert.deepEqual(regel8(ROSE_CSS), []);
  for (const w of ['0.5', '0.55', '.9', 'var(--v-ab-4)']) assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x { opacity: ${w}; }`)), ['8'], w);
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { opacity: 0; } .v-y { opacity: 1; }`), []);
});

test('Regel 9: jede bedienbare Klasse hat min-height und min-width aus --v-ziel, Haupt- und Grossknopf die ihren, mit Gegenprobe', () => {
  assert.deepEqual(regel9(ROSE_CSS), []);
  const ohneHoehe = mit(ROSE_CSS, '.v-chip { --rand: var(--v-strich); display: inline-flex; align-items: center; gap: var(--v-ab-8); min-width: var(--v-ziel); min-height: var(--v-ziel);', '.v-chip { --rand: var(--v-strich); display: inline-flex; align-items: center; gap: var(--v-ab-8); min-width: var(--v-ziel);');
  const v = verstoesse(ohneHoehe);
  assert.deepEqual(nummern(v), ['9']);
  assert.ok(v.some((t) => t.includes('.v-chip: min-height aus --v-ziel fehlt')), v.join(' | '));
  const ohneBreite = mit(ROSE_CSS, '.v-reiter { display: flex; align-items: center; gap: var(--v-ab-12); min-width: var(--v-ziel); min-height: var(--v-ziel);', '.v-reiter { display: flex; align-items: center; gap: var(--v-ab-12); min-height: var(--v-ziel);');
  const w = verstoesse(ohneBreite);
  assert.deepEqual(nummern(w), ['9']);
  assert.ok(w.some((t) => t.includes('.v-reiter: min-width aus --v-ziel fehlt')), w.join(' | '));
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, "{ min-height: var(--v-ziel-haupt); font-size", "{ min-height: var(--v-ziel); font-size"))), ['9']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, 'min-width: var(--v-ziel); min-height: var(--v-ziel); padding: 0; border: 0; background: transparent; cursor: pointer; }\n.v-vorschau-punkt-marke', 'min-width: var(--v-ziel); padding: 0; border: 0; background: transparent; cursor: pointer; }\n.v-vorschau-punkt-marke'))), ['9']);
  // N10: min-height an der Grundregel von .v-knopf entfernt faellt auf, auch wenn die Varianten [data-groesse] ihre eigene Hoehe haben
  const knopfGrund = mit(ROSE_CSS, '.v-knopf { --rand: var(--v-strich); display: inline-flex; align-items: center; justify-content: center; gap: var(--v-ab-8); min-width: var(--v-ziel); min-height: var(--v-ziel);', '.v-knopf { --rand: var(--v-strich); display: inline-flex; align-items: center; justify-content: center; gap: var(--v-ab-8); min-width: var(--v-ziel);');
  assert.ok(regel9(knopfGrund).some((t) => t.includes('.v-knopf: min-height aus --v-ziel fehlt')), 'Grundregel ohne min-height gefangen');
  assert.ok(regel9(`${knopfGrund}\n.v-knopf[data-art='voll'] { min-height: var(--v-ziel); }`).some((t) => t.includes('.v-knopf: min-height')), 'eine Variante ersetzt die Grundregel nicht');
  assert.deepEqual(regel9(`${ROSE_CSS}\n.v-knopf[data-art='voll'] { padding: 0; }`), []);
});

test('Regel 10: eine gemeinsame Fokusregel fuer alles Bedienbare, kein outline none oder 0 sonst, mit Gegenprobe', () => {
  assert.deepEqual(regel10(ROSE_CSS), []);
  const f = zerlege(ROSE_CSS).regeln.filter((r) => r.selektoren.some((s) => s.includes(':focus-visible')) && r.decls.some((d) => d.prop === 'outline'));
  assert.equal(f.length, 1);
  // N1: die alte Regel input[type='range']:focus-visible (tokens.css) setzt border-radius 999px; die Rose-Regel mit hoeherer Spezifitaet holt den Radius zurueck
  assert.match(ohneKommentare(ROSE_CSS), /\.v-regler-eingabe\[type='range'\]:focus-visible \{ border-radius: var\(--v-ecke-steuer\); \}/);
  assert.match(ohneKommentare(readFileSync(new URL('src/oberflaeche/design/tokens.css', wurzel), 'utf8')), /input\[type='range'\]:focus-visible \{[^}]*border-radius: 999px/);
  assert.deepEqual(nummern(verstoesse(ROSE_CSS.replace(/\.v-regler-eingabe\[type='range'\]:focus-visible \{ border-radius: var\(--v-ecke-steuer\); \}/, ''))).length, 0);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-regler-eingabe[type='range']:focus-visible { border-radius: var(--v-ecke-pille); }`)), ['10', '5']);
  assert.equal(f[0].selektoren.length, ZIELE.length);
  for (const t of ['outline: none', 'outline: 0', 'outline-style: none']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['10'], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-x:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); }`)), ['10']);
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-zeile:has(:focus-visible) { outline: var(--v-fokus-breite) solid var(--v-f-fokus); }`), []);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-zeile:has(:focus-visible) { outline: 0; }`)), ['10']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, 'outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand);', 'outline: var(--v-fokus-breite) solid var(--v-f-akzent); outline-offset: var(--v-fokus-abstand);'))), ['10']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, '.v-feld-eingabe:focus-visible {', ':focus-visible {'))), ['10', '12']);
  assert.ok(regel10(mit(ROSE_CSS, ', .v-reiter:focus-visible,', ',')).some((t) => t.includes('.v-reiter fehlt')));
});

test('Regel 11: Bewegung nur mit dauer und kurve, der Lade-Ring in der einen Form, ein Block fuer reduzierte Bewegung deckt alle Uebergaenge, mit Gegenprobe', () => {
  assert.deepEqual(regel11(ROSE_CSS), []);
  for (const t of ['transition: color var(--v-dauer) ease', 'transition: color var(--v-kurve)', 'transition: all var(--v-dauer) var(--v-kurve)', 'animation: v-ring-dreht var(--v-dauer) ease infinite', 'transition-duration: var(--v-dauer)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.ok(v.some((x) => x.startsWith('R11 ')), `${t} nicht gefangen`);
    assert.deepEqual(nummern(v).filter((n) => n !== '11'), [], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { transition: color var(--v-dauer) var(--v-kurve), transform var(--v-dauer) var(--v-kurve); }\n@media (prefers-reduced-motion: reduce) { .v-x { transition-property: opacity; } }`), []);
  // ein neuer Uebergang ohne Eintrag im Block fuer reduzierte Bewegung
  const v = regel11(`${ROSE_CSS}\n.v-neu { transition: color var(--v-dauer) var(--v-kurve); }`);
  assert.equal(v.length, 1);
  assert.ok(v[0].includes('.v-neu'));
  // der Ring ohne die Zeile "animation: none" im Block
  assert.ok(regel11(mit(ROSE_CSS, '.v-knopf-ring, .v-meldung-ring { animation: none; }', '')).some((t) => t.includes('dreht auch bei reduzierter Bewegung')));
  assert.ok(regel11(mit(ROSE_CSS, '@media (prefers-reduced-motion: reduce)', '@media (prefers-contrast: more)')).some((t) => t.includes('prefers-reduced-motion')));
  assert.ok(regel11(`${ROSE_CSS}\n@keyframes v-blitz { to { opacity: 0; } }`).some((t) => t.includes('v-blitz')));
});

test('Regel 12: jede Regel beginnt mit einer Klasse, keine nackten Elemente, kein Stern, keine Sammelregel auf Nachkommen von .v-baustein, mit Gegenprobe', () => {
  assert.deepEqual(regel12(ROSE_CSS), []);
  for (const s of ['button', 'input[type=range]', 'select', '*', '.v-baustein button', '.v-baustein :is(.v-chip)', ':root', '[aria-checked=true] > .v-haken', 'p']) {
    const v = verstoesse(`${ROSE_CSS}\n${s} { color: var(--v-f-text); }`);
    assert.deepEqual(nummern(v), ['12'], `${s}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x .v-y > button { color: var(--v-f-text); }`), []);
});

test('Regel 13: f-akzent nie als Text auf f-puder oder f-blase, Bedienraender in f-linie-steuer, Gewaehltes mit Rand strich-wahl in f-akzent, mit Gegenprobe', () => {
  assert.deepEqual(regel13(ROSE_CSS), []);
  for (const t of ['color: var(--v-f-akzent); background: var(--v-f-puder)', 'color: var(--v-f-akzent); background-color: var(--v-f-blase)', 'border: var(--v-strich) solid var(--v-f-linie)', 'border-color: var(--v-f-linie)']) {
    const v = verstoesse(`${ROSE_CSS}\n.v-x { ${t}; }`);
    assert.deepEqual(nummern(v), ['13'], `${t}: ${v.join(' | ')}`);
  }
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-x { color: var(--v-f-akzent-tief); background: var(--v-f-puder); border-color: var(--v-f-linie-steuer); }`), []);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-zustand-text { color: var(--v-f-akzent); }`)), ['13']);
  assert.deepEqual(nummern(verstoesse(`${ROSE_CSS}\n.v-zustand .v-knopf[data-art='text'] { color: var(--v-f-akzent); }`)), ['13']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, ".v-zustand .v-knopf[data-art='text'] { color: var(--v-f-akzent-tief); }", ".v-zustand .v-knopf[data-art='text'] { color: var(--v-f-akzent); }"))), ['13']);
  assert.deepEqual(verstoesse(`${ROSE_CSS}\n.v-zustand .v-knopf[data-art='text'] { color: var(--v-f-akzent-tief); }`), []);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, ".v-chip[aria-pressed='true'] { --rand: var(--v-strich-wahl); border-color: var(--v-f-akzent); }", ".v-chip[aria-pressed='true'] { --rand: var(--v-strich-wahl); border-color: var(--v-f-text); }"))), ['13']);
  assert.deepEqual(nummern(verstoesse(mit(ROSE_CSS, ".v-wahl-karte[aria-checked='true'] { --rand: var(--v-strich-wahl); border-color: var(--v-f-akzent); }", ".v-wahl-karte[aria-checked='true'] { --rand: var(--v-strich); border-color: var(--v-f-akzent); }"))), ['13']);
});

// ---------- Klassen, Schalter, Zeichen, Saetze ----------
const klassen = (css) => new Set([...ohneKommentare(css).matchAll(/\.(v-[a-z0-9-]+)/g)].map((m) => m[1]));

test('rose.css gestaltet jede Klasse, die bausteine.css gestaltet (Mengenvergleich der Klassennamen)', () => {
  const alt = klassen(ALTE_CSS);
  const neu = klassen(ROSE_CSS);
  assert.ok(alt.size >= 40, `nur ${alt.size} alte Klassen gefunden`);
  const fehlt = [...alt].filter((k) => !neu.has(k)).sort();
  assert.deepEqual(fehlt, [], `Klassen ohne Rose-Gestalt: ${fehlt.join(', ')}`);
  // Gegenprobe: ohne die Regel einer Klasse faellt sie auf
  const ohne = ROSE_CSS.split('\n').filter((z) => !z.startsWith('.v-wert ')).join('\n');
  assert.ok(![...klassen(ohne)].includes('v-wert'));
  // die neuen Klassen aus rose.ts sind alle gestaltet
  const quelle = readFileSync(new URL('src/oberflaeche/bausteine/rose.ts', wurzel), 'utf8');
  const benutzt = new Set([...quelle.matchAll(/'(v-[a-z0-9-]+)(?: v-[a-z0-9-]+)*'/g)].map((m) => m[1]));
  const ohneStil = [...benutzt].filter((k) => !neu.has(k));
  assert.deepEqual(ohneStil, [], `Klassen aus rose.ts ohne Gestalt: ${ohneStil.join(', ')}`);
  assert.ok(benutzt.size >= 25, `nur ${benutzt.size} Klassen in rose.ts gefunden`);
});

test('rose.css hat keine Regel fuer .schalter oder label.schalter (eine Bauweise statt zwei), und gestaltet button.v-schalter-knopf mit span.v-bahn', () => {
  const css = ohneKommentare(ROSE_CSS);
  assert.doesNotMatch(css, /(^|[^-\w])\.schalter\b/);
  assert.doesNotMatch(css, /label\.schalter|input\.schalter/);
  assert.match(css, /\.v-schalter-knopf\[aria-checked='true'\] \.v-bahn/);
  // Gegenprobe des Suchers
  assert.match(`${css}\nlabel.schalter { color: var(--v-f-text); }`, /label\.schalter/);
  assert.match(`${css}\n.schalter { color: var(--v-f-text); }`, /(^|[^-\w])\.schalter\b/);
});

test('zeichen.ts: jeder Name hat mindestens eine Form, die Namen sind die der Vorlage plus achtung, die Daten sind wohlgeformt', async () => {
  const { ZEICHEN_NAMEN, ZEICHEN_FORMEN } = await import('../../src/oberflaeche/bausteine/zeichen.ts');
  assert.deepEqual([...ZEICHEN_NAMEN].sort(), ['achtung', 'auge', 'buch', 'haken', 'haus', 'info', 'mehr', 'pause', 'paket', 'regler', 'schloss', 'spiel', 'stil', 'unten', 'weg', 'weiter', 'welt', 'zurueck'].sort());
  for (const n of ZEICHEN_NAMEN) {
    const formen = ZEICHEN_FORMEN[n];
    assert.ok(Array.isArray(formen) && formen.length >= 1, `${n} ohne Form`);
    for (const f of formen) {
      if (f.art === 'pfad') assert.match(f.d, /^M[\d. -]/, `${n}: Pfad ${f.d}`);
      else if (f.art === 'kreis') assert.ok([f.cx, f.cy, f.r].every(Number.isFinite) && f.r > 0 && f.cx >= 0 && f.cx <= 20 && f.cy >= 0 && f.cy <= 20, `${n}: Kreis`);
      else if (f.art === 'rechteck') assert.ok([f.x, f.y, f.breite, f.hoehe, f.rx].every(Number.isFinite) && f.breite > 0 && f.hoehe > 0, `${n}: Rechteck`);
      else assert.fail(`${n}: unbekannte Form ${f.art}`);
    }
  }
  // die Form des neuen Zeichens achtung ist die aus dem Auftrag
  assert.deepEqual(ZEICHEN_FORMEN.achtung, [{ art: 'kreis', cx: 10, cy: 10, r: 7 }, { art: 'pfad', d: 'M10 6.5v4.5M10 13.5v.01' }]);
  assert.equal(Object.keys(ZEICHEN_FORMEN).length, ZEICHEN_NAMEN.length);
});

const SATZ = /(['"`])(?:(?!\1)[^\\\n])*?\b[A-Za-z]{3,}[ ]+[A-Za-z]{3,}\b(?:(?!\1)[^\\\n])*\1/;
function saetze(quelle) {
  return quelle
    .replace(/\/\/.*$/gm, '')
    .split('\n')
    .filter((z) => SATZ.test(z) && !/^\s*import /.test(z) && !/^\s*export .* from /.test(z));
}

test('rose.ts und zeichen.ts enthalten keine Saetze der Oberflaeche (alle Texte kommen vom Aufrufer), mit Gegenprobe des Suchers', () => {
  // E9d: die Zeichen liegen in design/zeichen.ts, bausteine/zeichen.ts reicht nur weiter; beide Dateien werden geprueft.
  for (const d of ['rose.ts', 'zeichen.ts', '../design/zeichen.ts']) {
    const q = readFileSync(new URL(`src/oberflaeche/bausteine/${d}`, wurzel), 'utf8');
    assert.deepEqual(saetze(q), [], `${d} enthaelt Saetze`);
    assert.doesNotMatch(q.replace(/\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|outerHTML|\b(browser|chrome)\.(storage|runtime|tabs)/, d);
    assert.doesNotMatch(q, /[\u00e4\u00f6\u00fc\u00c4\u00d6\u00dc\u00df\u2013\u2014]/, `${d}: Umlaut oder Gedankenstrich`);
  }
  assert.equal(saetze("const t = 'Please try again later';").length, 1);
  assert.equal(saetze('const t = "Something went wrong";').length, 1);
  assert.equal(saetze("const k = 'v-knopf v-knopf-ring';").length, 0);
  assert.equal(saetze("// Ein Satz im Kommentar bleibt erlaubt\nconst k = 1;").length, 0);
});
