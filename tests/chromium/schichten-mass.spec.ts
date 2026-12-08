// Chromium: Kontrast (Regel 2) und Fingerziele (Regel 10, Rechner 44) an den ECHTEN Schichten auf Testseiten (Runde 2, Strom C, Auftrag MASS).
// Fenster 1280 mal 800, Rechner (kein Beruehrungsschirm, Zeiger fein). Die Wurzeln der Schichten sind geschlossen: gelesen wird ueber das
// Entwicklerprotokoll (DOM.getDocument mit pierce, CSS.getComputedStyleForNode, DOM.getBoxModel). Das Produkt wird nicht veraendert; nur die
// Zustaende `falsch` und `richtig` der Quiz-Karte setzt der Test ueber das Entwicklerprotokoll als Klasse an der Karte (ein Testbefehl dafuer fehlt).
// Schwellen: Text 4,5; gezeichneter Bedienrand 3 (die Fuellung rettet ihn nicht, Regel (a) bis (c) am Abschnitt "Bedienbares"); Zeichen 3; Ziel 44. Jede Zahl steht als Zeile mit dem Kennwort MASS in der Ausgabe.
// Grund eines Elements: Vorfahren INNERHALB der Wurzel, halbdurchsichtige Gruende uebereinander bis einer deckt. Ohne deckenden Grund zaehlt der
// schlechtere Fall von Weiss und Schwarz. In der Werbung liegt alles ueber Mias Werbebild: dort zaehlt die Schicht `.vl` ueber Weiss und Schwarz.
import { chromium, expect, test, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mitReitern } from './einstellungen-ordnung';
import { ROSE_HELL } from '../../src/oberflaeche/design/werte';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const basis = `http://127.0.0.1:${port}`;
const bauModul = '../../scripts/pack/baue-pack.mjs';

const TEXT = 4.5;
const RAND = 3;
const ZEICHEN = 3;
const ZIEL = 44;

let profil: string;
let ordner: string;
let packPfad: string;
let context: BrowserContext;
let erweiterungsId = '';
const abwarten = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Farben ----------
type Farbe = { r: number; g: number; b: number; a: number };
const WEISS: Farbe = { r: 255, g: 255, b: 255, a: 1 };
const SCHWARZ: Farbe = { r: 0, g: 0, b: 0, a: 1 };
const zahlOderAnteil = (x: string): number => (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x));
// Liest `rgb(...)`, `rgba(...)`, `color(srgb r g b / a)` und `transparent`. Unbekannte Formen geben null (der Aufrufer meldet sie).
function farbe(t: string | undefined): Farbe | null {
  if (!t) return null;
  const s = t.trim();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^rgba?\((.*)\)$/.exec(s);
  if (m) {
    const z = m[1]!.split(/[\s,/]+/).filter(Boolean);
    if (z.length < 3) return null;
    const k = z.slice(0, 3).map((x) => (x.endsWith('%') ? (parseFloat(x) / 100) * 255 : parseFloat(x)));
    const a = z[3] !== undefined ? zahlOderAnteil(z[3]) : 1;
    if ([...k, a].some((x) => Number.isNaN(x))) return null;
    return { r: k[0]!, g: k[1]!, b: k[2]!, a };
  }
  m = /^color\(srgb\s+(\S+)\s+(\S+)\s+([^\s/)]+)\s*(?:\/\s*([^\s)]+))?\s*\)$/.exec(s);
  if (m) {
    const k = [m[1]!, m[2]!, m[3]!].map((x) => zahlOderAnteil(x) * 255);
    const a = m[4] !== undefined ? zahlOderAnteil(m[4]) : 1;
    if ([...k, a].some((x) => Number.isNaN(x))) return null;
    return { r: k[0]!, g: k[1]!, b: k[2]!, a };
  }
  return null;
}
// Oben ueber unten (unten deckt).
const ueber = (o: Farbe, u: Farbe): Farbe => ({ r: o.r * o.a + u.r * (1 - o.a), g: o.g * o.a + u.g * (1 - o.a), b: o.b * o.a + u.b * (1 - o.a), a: 1 });
const kanal = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const leucht = (f: Farbe) => 0.2126 * kanal(f.r) + 0.7152 * kanal(f.g) + 0.0722 * kanal(f.b);
const verh = (a: Farbe, b: Farbe) => {
  const [h, d] = [leucht(a), leucht(b)].sort((x, y) => y - x) as [number, number];
  return (h + 0.05) / (d + 0.05);
};
// Farben der Rose (alle Hex-Werte von ROSE_HELL), fuer die Erkennung fremder Markenzeichen in der Werbung.
const ROSE_FARBEN: Farbe[] = Object.values(ROSE_HELL)
  .filter((v): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))
  .map((v) => ({ r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16), a: 1 }));
const istRoseFarbe = (c: Farbe) => ROSE_FARBEN.some((r) => Math.abs(r.r - c.r) <= 1 && Math.abs(r.g - c.g) <= 1 && Math.abs(r.b - c.b) <= 1);
const hex = (f: Farbe | null) => {
  if (!f) return '?';
  const h = (x: number) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0');
  return `#${h(f.r)}${h(f.g)}${h(f.b)}${f.a < 0.999 ? `/${Math.round(f.a * 1000) / 1000}` : ''}`;
};
const zwei = (x: number) => Math.round(x * 100) / 100;

// ---------- Lesen ueber das Entwicklerprotokoll ----------
interface K {
  nodeId: number;
  tag: string;
  attrs: Record<string, string>;
  klassen: Set<string>;
  eltern: K | null;
  kinder: K[];
  eigenText: string;
  pseudo: string | null;
  stil: Record<string, string>;
  box: { x: number; y: number; w: number; h: number } | null;
}
const knotenName = (k: K) => `${k.tag.toLowerCase()}${[...k.klassen].map((c) => `.${c}`).join('')}${k.eigenText ? ` "${k.eigenText.trim().slice(0, 32)}"` : ''}`;
const name = knotenName;
const hatVorfahr = (k: K, p: (x: K) => boolean): K | null => {
  for (let n: K | null = k; n; n = n.eltern) if (p(n)) return n;
  return null;
};
const nachfahren = (k: K): K[] => [k, ...k.kinder.flatMap(nachfahren)];

// Alle eigenen Wurzeln (keine des Browsers) als Baum; `waehle` sucht die Wurzel der Schicht. Danach Stil und Masse jedes Knotens.
async function liesWurzel(cdp: CDPSession, waehle: (alle: K[]) => boolean): Promise<K[] | null> {
  const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as any;
  const wurzeln: K[][] = [];
  const baue = (n: any, eltern: K | null, liste: K[]): void => {
    if (n.nodeType === 3) {
      if (eltern && (n.nodeValue ?? '').trim()) eltern.eigenText += n.nodeValue;
      return;
    }
    if (n.nodeType !== 1) return;
    const attrs: Record<string, string> = {};
    for (let i = 0; i < (n.attributes ?? []).length; i += 2) attrs[n.attributes[i]] = n.attributes[i + 1];
    const k: K = { nodeId: n.nodeId, tag: n.nodeName, attrs, klassen: new Set((attrs.class ?? '').split(/\s+/).filter(Boolean)), eltern, kinder: [], eigenText: '', pseudo: null, stil: {}, box: null };
    eltern?.kinder.push(k);
    liste.push(k);
    for (const p of n.pseudoElements ?? []) {
      const pk: K = { nodeId: p.nodeId, tag: `::${p.pseudoType}`, attrs: {}, klassen: new Set(), eltern: k, kinder: [], eigenText: '', pseudo: p.pseudoType, stil: {}, box: null };
      k.kinder.push(pk);
      liste.push(pk);
    }
    for (const c of n.children ?? []) baue(c, k, liste);
  };
  const suche = (n: any): void => {
    for (const w of n.shadowRoots ?? []) {
      if (w.shadowRootType === 'user-agent') continue;
      const liste: K[] = [];
      for (const c of w.children ?? []) baue(c, null, liste);
      wurzeln.push(liste);
      suche(w);
    }
    for (const c of n.children ?? []) suche(c);
    if (n.contentDocument) suche(n.contentDocument);
  };
  suche(root);
  const liste = wurzeln.find(waehle);
  if (!liste) return null;
  await Promise.all(
    liste.map(async (k) => {
      try {
        const { computedStyle } = (await cdp.send('CSS.getComputedStyleForNode', { nodeId: k.nodeId })) as any;
        for (const e of computedStyle) k.stil[e.name] = e.value;
      } catch {
        // ohne Stil: gilt als unsichtbar
      }
      try {
        const { model } = (await cdp.send('DOM.getBoxModel', { nodeId: k.nodeId })) as any;
        const q = model.border as number[];
        k.box = { x: q[0]!, y: q[1]!, w: zwei(q[2]! - q[0]!), h: zwei(q[7]! - q[1]!) };
      } catch {
        k.box = null; // kein Layout (display none, auch ueber einen Vorfahren)
      }
    }),
  );
  return liste;
}
async function mitCdp<T>(s: Page, f: (cdp: CDPSession) => Promise<T>): Promise<T> {
  const cdp = await context.newCDPSession(s);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    return await f(cdp);
  } finally {
    await cdp.detach();
  }
}

// ---------- Messen ----------
interface Eintrag { schicht: string; art: 'text' | 'bedien' | 'zeichen' | 'ohne Rand' | 'Markenzeichen'; rolle: string; stelle: string; farbe: string; grund: string; wert: number; schwelle: number; weg: string }
interface Ziel { schicht: string; rolle: string; stelle: string; w: number; h: number; soll: boolean }
const deckkraft = (k: K): number => {
  let o = 1;
  for (let n: K | null = k; n; n = n.eltern) o *= Number(n.stil.opacity ?? '1');
  return o;
};
const sichtbar = (k: K): boolean =>
  !!k.box && k.box.w > 0 && k.box.h > 0 && k.stil.visibility === 'visible' && k.stil.display !== 'none' && deckkraft(k) > 0 && !k.klassen.has('ansage') && !('hidden' in k.attrs);
const istBedien = (k: K) => !k.pseudo && (['BUTTON', 'A', 'INPUT'].includes(k.tag) || k.attrs.role === 'button' || 'tabindex' in k.attrs);
const FORMEN = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon', 'polyline', 'line', 'text']);

function messeSchicht(schicht: string, liste: K[], rolle: (k: K) => string, werbung = false, vorsatz: (k: K) => string = () => ''): Eintrag[] {
  const name = (k: K) => vorsatz(k) + knotenName(k);
  const aus: Eintrag[] = [];
  const vlVon = (n: K): Farbe | null => {
    const d = n.klassen.has('d') ? n : nachfahren(n).find((x) => x.klassen.has('d'));
    const vl = d?.kinder.find((x) => x.klassen.has('vl'));
    return vl ? farbe(vl.stil['background-color']) : null;
  };
  // Grund ab einem Knoten (einschliesslich): moegliche deckende Ergebnisse und der Weg.
  const grundAb = (start: K | null): { basen: Farbe[]; weg: string } => {
    const schichten: Farbe[] = [];
    let basen: Farbe[] | null = null;
    let weg = '';
    for (let n = start; n; n = n.eltern) {
      if (werbung && (n.klassen.has('d') || n.klassen.has('f'))) {
        const vl = vlVon(n);
        if (vl) schichten.push(vl);
        basen = [WEISS, SCHWARZ];
        weg = `Werbebild unter .vl ${hex(vl)} (Weiss und Schwarz)`;
        break;
      }
      if ((n.stil['background-image'] ?? 'none') !== 'none') weg += `[Bild im Grund an ${name(n)}] `;
      const bg = farbe(n.stil['background-color']);
      if (bg && bg.a > 0) {
        if (bg.a >= 0.999) {
          basen = [{ ...bg, a: 1 }];
          weg += `deckt an ${name(n)}`;
          break;
        }
        schichten.push(bg);
      }
    }
    if (!basen) {
      basen = [WEISS, SCHWARZ];
      weg += 'kein deckender Grund in der Wurzel (Weiss und Schwarz)';
    }
    return { basen: basen.map((b) => schichten.reduceRight((u, s) => ueber(s, u), b)), weg };
  };
  const fallsTextfarbe = (k: K) => farbe(k.stil.color);
  for (const k of liste) {
    if (!sichtbar(k)) continue;
    const hatText = k.pseudo ? !['none', 'normal', '""', "''", ''].includes((k.stil.content ?? 'none').trim()) : k.eigenText.trim() !== '';
    // Text
    if (hatText) {
      const fg = fallsTextfarbe(k);
      const g = grundAb(k);
      const o = deckkraft(k);
      let min = Infinity;
      let schlecht = g.basen[0]!;
      for (const b of g.basen) {
        const eff = fg ? ueber({ ...fg, a: fg.a * o }, b) : null;
        const v = eff ? verh(eff, b) : 0;
        if (v < min) [min, schlecht] = [v, b];
      }
      aus.push({ schicht, art: 'text', rolle: rolle(k), stelle: name(k), farbe: hex(fg), grund: hex(schlecht), wert: zwei(min), schwelle: TEXT, weg: g.weg + (o < 1 ? ` Deckkraft ${o}` : '') + (fg ? '' : ` Farbe unlesbar: ${k.stil.color}`) });
    }
    // Bedienbares (Klarstellung von C zu Regel 2, "Rahmen, Symbole, Fokusring mindestens 3"):
    // (a) Ist ein Rand GEZEICHNET (Breite groesser 0, Stil nicht none, Alpha groesser 0), muss DIESER Rand mindestens 3 gegen den Grund ausserhalb haben. Die Fuellung rettet einen zu blassen Rand nicht.
    // (b) Ist kein Rand gezeichnet, gilt das Element als ueber seinen Text oder sein Zeichen erkennbar: Pflicht ist dann der Text mit 4,5 bzw. das Zeichen mit 3 auf der eigenen Fuellung bzw. dem Grund (die Faelle Text und Zeichen); Fuellung gegen Grund wird nur gemessen (Kennwort "ohne Rand").
    // (c) Hat eine Stelle keinen deckenden Grund in der Wurzel, zaehlt der Rand gegen den schlechtesten Fall (Weiss und Schwarz); ohne Rand greift (b).
    if (istBedien(k)) {
      const g = grundAb(k.eltern);
      const fuell = farbe(k.stil['background-color']) ?? { r: 0, g: 0, b: 0, a: 0 };
      const seite = ['top', 'right', 'bottom', 'left'].find(
        (s) => parseFloat(k.stil[`border-${s}-width`] ?? '0') > 0 && (k.stil[`border-${s}-style`] ?? 'none') !== 'none' && (farbe(k.stil[`border-${s}-color`])?.a ?? 0) > 0,
      );
      const rand = seite ? farbe(k.stil[`border-${seite}-color`]) : null;
      let min = Infinity;
      let schlecht = g.basen[0]!;
      for (const b of g.basen) {
        const v = rand ? verh(ueber(rand, b), b) : verh(ueber(fuell, b), b);
        if (v < min) [min, schlecht] = [v, b];
      }
      if (rand) aus.push({ schicht, art: 'bedien', rolle: rolle(k), stelle: name(k), farbe: `Rand ${hex(rand)} (${seite})`, grund: hex(schlecht), wert: zwei(min), schwelle: RAND, weg: g.weg });
      else aus.push({ schicht, art: 'ohne Rand', rolle: rolle(k), stelle: name(k), farbe: `Fuellung ${hex(fuell)}`, grund: hex(schlecht), wert: zwei(min), schwelle: 0, weg: g.weg });
    }
    // Zeichen: Striche und Fuellungen der Formen im svg gegen den Grund des svg.
    // Benannte Ausnahme (zweite Klarstellung von C): runde Plaketten und Knopf-Zeichen der Werbung (svg in `.d` mit einem `circle` in einer Farbe, die nicht
    // aus der Rose kommt) sind fremde Markenzeichen in festen Markenfarben; Logos sind in WCAG 1.4.11 ausgenommen. Sie werden nur gemessen (Kennwort
    // "Markenzeichen"): der Kreis gegen den Grund und das Zeichen im Kreis gegen die Kreisfarbe. Alle Zeichen der Rose bleiben Pflicht mit 3.
    if (k.tag.toLowerCase() === 'svg') {
      const g = grundAb(k.eltern);
      const formen = nachfahren(k).filter((x) => FORMEN.has(x.tag.toLowerCase()) && x.stil.display !== 'none' && x.stil.visibility === 'visible');
      const farben = (f: K): { art: string; c: Farbe }[] => {
        const aus2: { art: string; c: Farbe }[] = [];
        for (const art of ['stroke', 'fill'] as const) {
          const roh = f.stil[art] ?? 'none';
          if (roh === 'none') continue;
          if (art === 'stroke' && parseFloat(f.stil['stroke-width'] ?? '1') <= 0) continue;
          const c = farbe(roh.toLowerCase() === 'currentcolor' ? f.stil.color : roh);
          if (!c) continue;
          const a = c.a * Number(f.stil[`${art}-opacity`] ?? '1') * deckkraft(f);
          if (a > 0) aus2.push({ art, c: { ...c, a } });
        }
        return aus2;
      };
      const kreis = formen.find((f) => f.tag.toLowerCase() === 'circle' && farben(f).some((x) => x.art === 'fill'));
      const kreisFarbe = kreis ? farben(kreis).find((x) => x.art === 'fill')!.c : null;
      const marke = werbung && !!hatVorfahr(k, (x) => x.klassen.has('d')) && !!kreisFarbe && !istRoseFarbe(kreisFarbe);
      let min = Infinity;
      let was = '';
      let schlecht = g.basen[0]!;
      for (const f of marke ? [kreis!] : formen) {
        for (const { art, c } of farben(f)) {
          for (const b of g.basen) {
            const v = verh(ueber(c, b), b);
            if (v < min) [min, schlecht, was] = [v, b, `${art} ${hex(c)} an ${f.tag}`];
          }
        }
      }
      if (marke) {
        aus.push({ schicht, art: 'Markenzeichen', rolle: `${rolle(k)} Kreis`, stelle: name(k), farbe: was, grund: hex(schlecht), wert: zwei(min), schwelle: 0, weg: g.weg });
        let innen = Infinity;
        let innenWas = '';
        for (const f of formen.filter((x) => x !== kreis)) {
          for (const { art, c } of farben(f)) {
            for (const b of g.basen) {
              const unten = ueber(kreisFarbe!, b);
              const v = verh(ueber(c, unten), unten);
              if (v < innen) [innen, innenWas] = [v, `${art} ${hex(c)} an ${f.tag}`];
            }
          }
        }
        if (innen < Infinity) aus.push({ schicht, art: 'Markenzeichen', rolle: `${rolle(k)} im Kreis`, stelle: name(k), farbe: innenWas, grund: hex(kreisFarbe), wert: zwei(innen), schwelle: 0, weg: 'Kreis des Zeichens' });
      } else if (min < Infinity) aus.push({ schicht, art: 'zeichen', rolle: rolle(k), stelle: name(k), farbe: was, grund: hex(schlecht), wert: zwei(min), schwelle: ZEICHEN, weg: g.weg });
    }
  }
  return aus;
}

const zeile = (e: Eintrag) => `MASS ${e.schicht} | ${e.art} | ${e.rolle} | ${e.stelle} | ${e.farbe} | Grund ${e.grund} | ${e.wert} (${e.schwelle > 0 ? `Schwelle ${e.schwelle}` : 'nur gemessen'}) | ${e.weg}`;
const zielZeile = (z: Ziel) => `MASS ${z.schicht} | ziel | ${z.rolle} | ${z.stelle} | ${z.w} x ${z.h} | ${z.soll ? `Soll ${ZIEL}` : 'nur gemessen'}`;
function bewerte(eintraege: Eintrag[], ziele: Ziel[], mindest: { rolle: string; art: Eintrag['art']; anzahl?: number }[]): void {
  for (const e of eintraege) console.log(zeile(e));
  for (const z of ziele) console.log(zielZeile(z));
  for (const m of mindest) {
    const n = eintraege.filter((e) => e.art === m.art && e.rolle === m.rolle).length;
    expect.soft(n, `Mindestliste: ${m.art} ${m.rolle} gemessen`).toBeGreaterThanOrEqual(m.anzahl ?? 1);
  }
}
const unter = (e: Eintrag) => !(e.wert >= e.schwelle);
const zuKlein = (z: Ziel) => z.soll && !(z.w >= ZIEL && z.h >= ZIEL);
const ziel = (schicht: string, rolle: string, k: K, soll: boolean): Ziel => ({ schicht, rolle, stelle: name(k), w: k.box?.w ?? 0, h: k.box?.h ?? 0, soll });

// ---------- Aufbau ----------
const dienst = async () => context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
const speichern = async (teil: Record<string, unknown>) => (await dienst()).evaluate(async (t) => (globalThis as any).chrome.storage.local.set(t), teil);
const entfernen = async (schluessel: string) => (await dienst()).evaluate(async (k) => (globalThis as any).chrome.storage.local.remove(k), schluessel);
async function einstellungenSetzen(neu: Record<string, any>) {
  await (await dienst()).evaluate(async (n) => {
    const api = (globalThis as any).chrome;
    const alt = (await api.storage.local.get('einstellungen')).einstellungen ?? {};
    const neu = { ...alt, ...n };
    if (n.quiz) neu.quiz = { ...(alt.quiz ?? {}), ...n.quiz };
    await api.storage.local.set({ einstellungen: neu });
  }, neu);
}
const KONTROLLE = { werbung: false, blitz: 'aus', leerlauf: false, leerlaufMinuten: 2, tabtitel: false, cursor: 'aus', meldungen: false, besuche: false, zeiten: [] };
const befehl = (s: Page, d: Record<string, unknown>) => s.evaluate((x) => document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify(x) })), d);
const attributJson = (s: Page, a: string) => s.evaluate((n) => { const t = document.documentElement.getAttribute(n); return t ? JSON.parse(t) : null; }, a);
async function bis<T = any>(f: () => Promise<T>, p: (x: T) => boolean, frist = 15_000, text = ''): Promise<T> {
  const t0 = Date.now();
  let x: T = await f();
  while (!p(x)) {
    if (Date.now() - t0 > frist) throw new Error(`Frist abgelaufen ${text}: ${JSON.stringify(x)?.slice(0, 400)}`);
    await abwarten(30);
    x = await f();
  }
  return x;
}

async function starte(): Promise<void> {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-mass-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-mass-datei-'));
  packPfad = path.join(ordner, 'dummy.miapack');
  const bau = (await import(bauModul)) as { baueDummyPack(): Promise<{ bytes: Uint8Array }> };
  await writeFile(packPfad, (await bau.baueDummyPack()).bytes);
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  erweiterungsId = new URL((await dienst()).url()).host;
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(`chrome-extension://${erweiterungsId}/options.html`);
    await s.locator('#datei').setInputFiles(packPfad);
    await s.locator('#annehmen').click();
    await expect(s.locator('#pack-titel')).toHaveText('Dummy pack (synthetic pictures)', { timeout: 30_000 });
  } finally {
    await s.close();
  }
  await speichern({ quizWarnungGesehen: true, spiraleWarnungGesehen: true });
  await einstellungenSetzen({ pause: false, ruhig: false, ausnahmen: [], kontrolle: KONTROLLE, quiz: { verweigern: 0, freilegenMs: 3000 } });
}
async function stoppe(): Promise<void> {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
}
type Ergebnis = { eintraege: Eintrag[]; ziele: Ziel[] };

// ---------- Riegel und Quiz ----------
const riegelRolle = (k: K): string => {
  const v = (c: string) => !!hatVorfahr(k, (x) => x.klassen.has(c));
  if (v('antworten')) return k.pseudo ? 'Antwort Zahlenfeld' : 'Antwort';
  if (v('pause')) return 'Pause';
  if (v('frage')) return 'Frage';
  if (v('satz')) return 'Satz';
  if (v('marke')) return 'Marke';
  if (v('fuss-nr')) return 'Fusszeile';
  if (v('hilfe-link')) return 'Hilfe';
  if (v('erklaerung')) return 'Erklaerung';
  if (v('karte')) return 'Karte';
  return 'anderes';
};
const istRiegel = (alle: K[]) => alle.some((k) => k.klassen.has('huelle')) && alle.some((k) => k.klassen.has('pause'));

async function messeRiegel(): Promise<Ergebnis> {
  let ergebnis: Ergebnis | undefined;
  await einstellungenSetzen({ kontrolle: KONTROLLE });
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(`${basis}/quiz-tasten.html`);
    await bis(() => s.evaluate(() => document.documentElement.hasAttribute('data-veil-status')), (x) => x, 10_000, 'Status');
    await befehl(s, { riegel: { oeffne: { frage: 'test-w1', verweigern: 0 } } });
    const a = await bis(() => attributJson(s, 'data-veil-riegel'), (x) => !!x && x.offen && x.zustand === 'frage' && !!x.huelle && !!x.satz, 10_000, 'Riegel');
    expect(a.antworten.length).toBeGreaterThanOrEqual(2);
    await abwarten(400);
    const eintraege: Eintrag[] = [];
    const ziele: Ziel[] = [];
    await mitCdp(s, async (cdp) => {
      const liste = (await liesWurzel(cdp, istRiegel))!;
      expect(liste, 'Wurzel des Riegels gefunden').not.toBeNull();
      eintraege.push(...messeSchicht('Riegel', liste, riegelRolle));
      for (const k of liste) {
        if (k.tag === 'BUTTON' && k.klassen.has('pause')) ziele.push(ziel('Riegel', 'Pause', k, true));
        if (k.tag === 'BUTTON' && k.eltern?.klassen.has('antworten')) ziele.push(ziel('Riegel', 'Antwort', k, true));
        // Runde 3: der Verweis in der Erklaerzeile ist Pflicht (Soll 44); der im Fuss wird weiter nur gemessen.
        if (k.klassen.has('hilfe-link') && sichtbar(k)) {
          const imFuss = !!hatVorfahr(k, (x) => x.klassen.has('fuss'));
          ziele.push(ziel('Riegel', `Hilfe-Verweis${imFuss ? ' Fuss' : ' Erklaerung'}`, k, !imFuss));
        }
      }
      // Runde 3, Lage des Verweises in der Erklaerzeile: die Trefferflaeche bleibt im Absatz, beruehrt keine Antwort, und der Absatz ist so hoch
      // wie mit dem Verweis in alter Gestalt (Vergleich im selben Lauf: der Test stellt den Verweis kurz ueber das Entwicklerprotokoll zurueck).
      const satz = liste.find((k) => k.klassen.has('erklaerung') && sichtbar(k));
      const verweis = satz?.kinder.find((k) => k.klassen.has('hilfe-link') && sichtbar(k));
      expect.soft(!!satz?.box && !!verweis?.box, 'Erklaerzeile mit Verweis gemessen').toBe(true);
      if (satz?.box && verweis?.box) {
        const hoehe = async (id: number): Promise<number> => {
          const { model } = (await cdp.send('DOM.getBoxModel', { nodeId: id })) as any;
          const q = model.border as number[];
          return zwei(q[7]! - q[1]!);
        };
        const unten = (b: { y: number; h: number }) => b.y + b.h;
        const antworten = liste.filter((k) => k.tag === 'BUTTON' && k.eltern?.klassen.has('antworten') && !!k.box);
        const tiefste = Math.max(...antworten.map((k) => unten(k.box!)));
        expect.soft(verweis.box.y, 'Verweis der Erklaerzeile ragt nicht ueber den Absatz').toBeGreaterThanOrEqual(satz.box.y - 0.5);
        expect.soft(unten(verweis.box), 'Verweis der Erklaerzeile ragt nicht unter den Absatz').toBeLessThanOrEqual(unten(satz.box) + 0.5);
        expect.soft(antworten.length, 'Antworten fuer die Lage gemessen').toBeGreaterThanOrEqual(2);
        expect.soft(verweis.box.y, 'Verweis der Erklaerzeile beruehrt keine Antwort').toBeGreaterThanOrEqual(tiefste);
        const neu = await hoehe(satz.nodeId);
        await cdp.send('DOM.setAttributeValue', { nodeId: verweis.nodeId, name: 'style', value: 'display: inline-block; min-height: 0; margin-top: 0' });
        await abwarten(100);
        const alt = await hoehe(satz.nodeId);
        const altVerweis = await hoehe(verweis.nodeId);
        await cdp.send('DOM.removeAttribute', { nodeId: verweis.nodeId, name: 'style' });
        await abwarten(100);
        const wieder = await hoehe(satz.nodeId);
        console.log(`MASS Riegel | lage | Erklaerzeile | Absatz ${neu} hoch, mit Verweis in alter Gestalt ${alt} (Verweis dann ${altVerweis}), Verweis ${verweis.box.w} x ${verweis.box.h}, oben ${zwei(verweis.box.y - satz.box.y)} unter der Absatzkante, ${zwei(verweis.box.y - tiefste)} unter der tiefsten Antwort`);
        expect.soft(altVerweis, 'Vergleich: Verweis in alter Gestalt ist kleiner als das Ziel').toBeLessThan(ZIEL);
        expect.soft(neu, 'Erklaerzeile so hoch wie mit dem Verweis in alter Gestalt').toBe(alt);
        expect.soft(wieder, 'Verweis nach dem Vergleich wieder in neuer Gestalt').toBe(neu);
      }
      // Zustaende falsch und richtig: Klasse an der Karte ueber das Entwicklerprotokoll (kein Produktcode)
      for (const zustand of ['falsch', 'richtig'] as const) {
        const karte = (await liesWurzel(cdp, istRiegel))!.find((k) => k.klassen.has('karte'))!;
        await cdp.send('DOM.setAttributeValue', { nodeId: karte.nodeId, name: 'class', value: `karte ${zustand}` });
        await abwarten(100);
        const l2 = (await liesWurzel(cdp, istRiegel))!;
        const k2 = l2.find((k) => k.klassen.has('karte'))!;
        expect(k2.klassen.has(zustand), `Karte im Zustand ${zustand}`).toBe(true);
        eintraege.push(...messeSchicht(`Riegel ${zustand}`, l2, riegelRolle));
        await cdp.send('DOM.setAttributeValue', { nodeId: k2.nodeId, name: 'class', value: 'karte' });
      }
    });
    const pause = ziele.find((z) => z.rolle === 'Pause');
    console.log(`MASS Riegel | Pause-Knopf fuer quiz.spec: ${pause?.w} x ${pause?.h}`);
    bewerte(eintraege, ziele, [
      { rolle: 'Frage', art: 'text' },
      { rolle: 'Antwort', art: 'text', anzahl: 2 },
      { rolle: 'Pause', art: 'text' },
      { rolle: 'Pause', art: 'bedien' },
      { rolle: 'Pause', art: 'zeichen' },
      { rolle: 'Satz', art: 'text' },
      { rolle: 'Marke', art: 'text' },
      { rolle: 'Fusszeile', art: 'text' },
      { rolle: 'Hilfe', art: 'text' },
    ]);
    ergebnis = { eintraege, ziele };
    expect.soft(eintraege.filter((e) => e.schicht === 'Riegel falsch' && e.rolle === 'Frage').length, 'Zustand falsch gemessen').toBe(1);
    expect.soft(eintraege.filter((e) => e.schicht === 'Riegel richtig' && e.rolle === 'Frage').length, 'Zustand richtig gemessen').toBe(1);
    expect.soft(ziele.filter((z) => z.rolle === 'Antwort').length, 'Antworten als Ziel gemessen').toBeGreaterThanOrEqual(2);
    expect.soft(!!pause, 'Pause als Ziel gemessen').toBe(true);
    expect.soft(ziele.filter((z) => z.rolle === 'Hilfe-Verweis Erklaerung' && z.soll).length, 'Verweis der Erklaerzeile als Pflichtziel gemessen').toBe(1);
  } finally {
    await s.close();
  }
  return ergebnis!;
}

// ---------- Meldung ----------
const meldungRolle = (k: K): string => {
  if (k.tag === 'BUTTON' && k.attrs['aria-label'] === 'Close note') return 'Schliessen';
  if (hatVorfahr(k, (x) => x.klassen.has('weniger'))) return k.tag === 'BUTTON' ? 'Aus-Knopf' : 'Frage';
  if (k.klassen.has('satz')) return 'Satz';
  return 'anderes';
};
const istMeldung = (alle: K[]) => alle.some((k) => k.klassen.has('karte') && k.attrs.role === 'status');

async function messeMeldung(): Promise<Ergebnis> {
  let ergebnis: Ergebnis | undefined;
  await einstellungenSetzen({ kontrolle: { ...KONTROLLE, meldungen: true } });
  await entfernen('meldungStand');
  await speichern({ meldungWeniger: { folge: 0, seit: 0, fragt: true, gefragt: 0 } });
  const p = mitReitern(await context.newPage());
  try {
    await p.goto(`${basis}/meldungen.html`);
    await p.bringToFront();
    await p.mouse.move(150, 130);
    await bis(() => p.evaluate(() => document.documentElement.hasAttribute('data-veil-meldung')), (x) => x, 10_000, 'Meldung bereit');
    await abwarten(150);
    const nr = 4242;
    await p.evaluate((i) => document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ meldung: { anlass: 'zensiert', zahl: 50, vergiss: true, nr: i } }) })), nr);
    const antwort = await bis(() => attributJson(p, 'data-veil-meldung-antwort'), (x) => !!x && x.nr === nr, 15_000, 'Antwort');
    expect(antwort.antwort?.gezeigt, `Meldung gezeigt ${JSON.stringify(antwort)}`).toBe(true);
    const m = await bis(() => attributJson(p, 'data-veil-meldung'), (x) => !!x && x.phase === 'steht' && (x.deckkraft ?? 0) >= 0.999 && x.wenigerFrage && !!x.weniger, 15_000, 'Meldung steht');
    // Zeiger auf die Karte (nicht auf einen Knopf): verlaengert die Sichtzeit
    await p.mouse.move(m.host.x + 8, m.host.y + m.host.h / 2);
    await abwarten(300);
    const eintraege: Eintrag[] = [];
    const ziele: Ziel[] = [];
    await mitCdp(p, async (cdp) => {
      const liste = await liesWurzel(cdp, istMeldung);
      expect(liste, 'Wurzel der Meldung gefunden').not.toBeNull();
      eintraege.push(...messeSchicht('Meldung', liste!, meldungRolle));
      for (const k of liste!) if (k.tag === 'BUTTON') ziele.push(ziel('Meldung', meldungRolle(k), k, true));
    });
    // Das Kreuz ist Text und Zeichen: als Zeichen gilt dieselbe Zahl gegen die Schwelle 3
    for (const e of eintraege.filter((x) => x.rolle === 'Schliessen' && x.art === 'text')) eintraege.push({ ...e, art: 'zeichen', schwelle: ZEICHEN });
    bewerte(eintraege, ziele, [
      { rolle: 'Satz', art: 'text' },
      { rolle: 'Frage', art: 'text' },
      { rolle: 'Aus-Knopf', art: 'text' },
      { rolle: 'Aus-Knopf', art: 'bedien' },
      { rolle: 'Schliessen', art: 'zeichen' },
      { rolle: 'Schliessen', art: 'bedien' },
    ]);
    ergebnis = { eintraege, ziele };
    expect.soft(ziele.map((z) => z.rolle).sort(), 'Ziele der Meldung').toEqual(['Aus-Knopf', 'Schliessen']);
  } finally {
    await p.close();
    await einstellungenSetzen({ kontrolle: KONTROLLE });
  }
  return ergebnis!;
}

// ---------- Werbung ----------
const werbungRolle = (k: K): string => {
  const v = (c: string) => !!hatVorfahr(k, (x) => x.klassen.has(c));
  if (v('m')) return 'Menue';
  if (k.klassen.has('k')) return 'Kennzeichnung';
  if (v('kn')) return 'Knopf';
  if (v('ti')) return 'Titel';
  if (v('un')) return 'Unterzeile';
  if (v('fu')) return 'Fusszeile';
  if (v('pl')) return 'Plakette';
  if (k.klassen.has('l')) return 'Link';
  return 'anderes';
};
const istWerbung = (alle: K[]) => alle.some((k) => k.klassen.has('f')) && alle.some((k) => k.klassen.has('vl'));
const formVon = (k: K): string => {
  const f = hatVorfahr(k, (x) => x.klassen.has('f'));
  return f?.box ? `${Math.round(f.box.w)}x${Math.round(f.box.h)}` : '?';
};

async function messeWerbung(): Promise<Ergebnis> {
  let ergebnis: Ergebnis | undefined;
  await einstellungenSetzen({ kontrolle: { ...KONTROLLE, werbung: true } });
  const s = mitReitern(await context.newPage());
  try {
    const ids = ['f-728', 'f-468', 'f-320', 'f-970', 'f-300', 'f-336', 'f-160', 'f-300h'];
    await s.goto(`${basis}/werbung-formate.html`);
    await bis(
      async () => ((await attributJson(s, 'data-veil-werbung'))?.flaechen ?? []).filter((f: any) => f.sichtbar && ids.includes(f.id)).length,
      (n) => n === ids.length,
      20_000,
      'Werbeflaechen',
    );
    await abwarten(600);
    const eintraege: Eintrag[] = [];
    const ziele: Ziel[] = [];
    await mitCdp(s, async (cdp) => {
      const liste = (await liesWurzel(cdp, istWerbung))!;
      expect(liste, 'Wurzel der Werbung gefunden').not.toBeNull();
      eintraege.push(...messeSchicht('Werbung', liste, werbungRolle, true, (k) => `[${formVon(k)}] `));
      for (const k of liste) {
        if (k.klassen.has('kn') && sichtbar(k)) ziele.push({ ...ziel('Werbung', 'Knopf', k, true), stelle: `[${formVon(k)}] ${name(k)}` });
        if (k.tag === 'BUTTON' && k.klassen.has('k') && sichtbar(k)) ziele.push({ ...ziel('Werbung', 'Kennzeichnung', k, false), stelle: `[${formVon(k)}] ${name(k)}` });
      }
    });
    // Etikett-Menue: Klick auf die Kennzeichnung der Flaeche 300 mal 250
    await s.evaluate(() => document.getElementById('f-300')!.scrollIntoView({ block: 'center' }));
    await abwarten(500);
    const etikett = await mitCdp(s, async (cdp) => {
      const liste = (await liesWurzel(cdp, istWerbung))!;
      return liste.find((k) => k.tag === 'BUTTON' && k.klassen.has('k') && formVon(k) === '300x250')?.box ?? null;
    });
    expect(etikett, 'Kennzeichnung der Flaeche 300 mal 250').not.toBeNull();
    await s.mouse.move(etikett!.x + etikett!.w / 2, etikett!.y + etikett!.h / 2);
    await s.mouse.click(etikett!.x + etikett!.w / 2, etikett!.y + etikett!.h / 2);
    await abwarten(400);
    await mitCdp(s, async (cdp) => {
      const liste = (await liesWurzel(cdp, istWerbung))!;
      const m = liste.find((k) => k.klassen.has('m'));
      console.log(`MASS Werbung | Menue offen: ${!!m?.klassen.has('offen')}`);
      for (const e of messeSchicht('Werbung Menue', liste, werbungRolle, true, (k) => `[${formVon(k)}] `)) if (e.rolle === 'Menue') eintraege.push(e);
      for (const k of liste) if (k.tag === 'BUTTON' && k.eltern && hatVorfahr(k, (x) => x.klassen.has('m')) && sichtbar(k)) ziele.push(ziel('Werbung', 'Menue-Eintrag', k, false));
    });
    const formen = new Set(ziele.filter((z) => z.rolle === 'Knopf').map((z) => /^\[(\S+)\]/.exec(z.stelle)?.[1]));
    console.log(`MASS Werbung | Knopf gemessen in den Formen ${[...formen].join(', ')}`);
    bewerte(eintraege, ziele, [
      { rolle: 'Kennzeichnung', art: 'text' },
      { rolle: 'Titel', art: 'text' },
      { rolle: 'Knopf', art: 'text' },
      { rolle: 'Fusszeile', art: 'text' },
    ]);
    ergebnis = { eintraege, ziele };
    expect.soft(formen.has('300x250'), 'Knopf in der Form 300 mal 250 gemessen').toBe(true);
    expect.soft(formen.has('160x600'), 'Knopf in der Form 160 mal 600 gemessen').toBe(true);
  } finally {
    await s.close();
    await einstellungenSetzen({ kontrolle: KONTROLLE });
  }
  return ergebnis!;
}

// ---------- Aufdecken ----------
const istAufdecken = (alle: K[]) => alle.some((k) => k.klassen.has('flaeche')) && alle.some((k) => k.tag === 'BUTTON');

async function messeAufdecken(): Promise<Ergebnis> {
  let ergebnis: Ergebnis | undefined;
  const bilddatei = path.join(wurzel, '..', '05 Testbilder', 'nsfw', 'IMG_0260.jpg');
  expect(existsSync(bilddatei), 'Aufdecken braucht ../05 Testbilder/nsfw/IMG_0260.jpg').toBe(true);
  await einstellungenSetzen({ pause: false, kontrolle: KONTROLLE, quiz: { verweigern: 0, freilegenMs: 3000 } });
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(`${basis}/freilegen.html`);
    await bis(() => s.evaluate(() => document.documentElement.hasAttribute('data-veil-status')), (x) => x, 10_000, 'Status');
    await befehl(s, { zweiterVersuchMs: 500 });
    for (const id of ['a', 'hg']) await bis(() => s.evaluate((i) => document.getElementById(i)?.getAttribute('data-veil') ?? null, id), (x) => x === 'zensiert', 40_000, `zensiert ${id}`);
    const knoepfe = await bis(async () => (await attributJson(s, 'data-veil-freilegen'))?.knoepfe ?? [], (x: any[]) => x.length === 2, 10_000, 'Knoepfe');
    const ka = knoepfe.find((x: any) => x.id === 'a');
    const ra = await s.evaluate(() => { const b = document.getElementById('a')!.getBoundingClientRect(); return { x: b.left, y: b.top }; });
    const eintraege: Eintrag[] = [];
    const ziele: Ziel[] = [];
    const lese = async (schicht: string, rolle: string) =>
      mitCdp(s, async (cdp) => {
        const liste = (await liesWurzel(cdp, istAufdecken))!;
        expect(liste, 'Wurzel des Aufdeckens gefunden').not.toBeNull();
        const wort = liste.find((k) => k.tag === 'BUTTON' && k.klassen.has('wort'));
        console.log(`MASS ${schicht} | Knopf mit Wort: ${wort ? name(wort) : 'keiner'} Farbe ${wort?.stil.color}`);
        const r = (k: K) => (hatVorfahr(k, (x) => x === wort) ? rolle : 'anderes');
        eintraege.push(...messeSchicht(schicht, liste, r));
        if (wort && schicht === 'Aufdecken Ruhe') ziele.push(ziel('Aufdecken', 'Knopf', wort, false));
      });
    await s.mouse.move(ra.x + 12, ra.y + 12); // in der Ecke der Flaeche, nicht auf dem Knopf
    await bis(async () => (await attributJson(s, 'data-veil-freilegen'))?.zeigt ?? null, (z: any) => !!z && z.id === 'a' && z.art === 'wort', 3000, 'Wort');
    await abwarten(500);
    await lese('Aufdecken Ruhe', 'Wort Ruhe');
    await s.mouse.move(ka.x + ka.w / 2, ka.y + ka.h / 2);
    await abwarten(500);
    await lese('Aufdecken Zeiger', 'Wort Zeiger');
    bewerte(eintraege, ziele, [
      { rolle: 'Wort Ruhe', art: 'text' },
      { rolle: 'Wort Zeiger', art: 'text' },
    ]);
    ergebnis = { eintraege, ziele };
  } finally {
    await s.close();
  }
  return ergebnis!;
}

// ---------- Faelle ----------
// Gemessen wird einmal (Fall "Messung"); die Zahlen liegen fuer die Faelle je Schicht und Art in einer Datei des Laufs (Kennung des Playwright-Laufs),
// damit ein roter Fall die anderen nicht verdeckt (nach einem roten Fall startet Playwright einen neuen Arbeiter).
const standDatei = path.join(tmpdir(), `veil-schichten-mass-${process.ppid}.json`);
const SCHICHTEN = { Riegel: messeRiegel, Meldung: messeMeldung, Werbung: messeWerbung, Aufdecken: messeAufdecken } as const;
type Schicht = keyof typeof SCHICHTEN;
async function liesStand(schicht: Schicht): Promise<Ergebnis> {
  expect(existsSync(standDatei), `Zahlen des Falls "Messung" fehlen (${path.basename(standDatei)})`).toBe(true);
  const stand = JSON.parse(await readFile(standDatei, 'utf8')) as Record<string, Ergebnis | { fehler: string }>;
  const e = stand[schicht];
  expect(e && !('fehler' in e), `${schicht} gemessen: ${e && 'fehler' in e ? e.fehler : 'fehlt'}`).toBe(true);
  return e as Ergebnis;
}

test('Messung: Riegel und Quiz, Meldung, Werbung, Aufdecken (Zahlen mit Kennwort MASS, Mindestlisten)', async () => {
  test.setTimeout(300_000);
  const stand: Record<string, Ergebnis | { fehler: string }> = {};
  await starte();
  try {
    for (const [schicht, messe] of Object.entries(SCHICHTEN)) {
      try {
        stand[schicht] = await messe();
      } catch (e) {
        stand[schicht] = { fehler: String(e).slice(0, 600) };
        expect.soft(String(e), `${schicht} gemessen`).toBe('');
      }
      await writeFile(standDatei, JSON.stringify(stand));
    }
  } finally {
    await stoppe();
  }
});

const ARTEN = [
  ['text', 'Text mindestens 4,5'],
  ['bedien', 'Bedienrand oder Fuellung mindestens 3'],
  ['zeichen', 'Zeichen mindestens 3'],
] as const;
for (const schicht of Object.keys(SCHICHTEN) as Schicht[]) {
  for (const [art, titel] of ARTEN) {
    if (schicht === 'Aufdecken' && art === 'zeichen') continue; // am Rechner zeigt der Knopf nur das Wort, kein Zeichen
    test(`${schicht}: ${titel}`, async () => {
      const r = await liesStand(schicht);
      const alle = r.eintraege.filter((e) => e.art === art);
      // Bedienbares ohne gezeichneten Rand und Markenzeichen zaehlen als gemessen (nur Zahl), damit der Fall nie leer besteht
      const neben = r.eintraege.filter((e) => (art === 'bedien' && e.art === 'ohne Rand') || (art === 'zeichen' && e.art === 'Markenzeichen'));
      expect(alle.length + neben.length, `gemessene Stellen (${art})`).toBeGreaterThan(0);
      if (alle.length > 0) {
        const min = alle.reduce((m, e) => (e.wert < m.wert ? e : m));
        console.log(`MASS ${schicht} | ${art} | kleinstes Verhaeltnis ${min.wert} an ${min.stelle} (${alle.length} Stellen mit Erwartung, ${neben.length} nur gemessen)`);
      } else console.log(`MASS ${schicht} | ${art} | keine Stelle mit Erwartung, ${neben.length} nur gemessen`);
      expect(alle.filter(unter).map(zeile), `Stellen unter ${art === 'text' ? TEXT : art === 'bedien' ? RAND : ZEICHEN}`).toEqual([]);
    });
  }
  if (schicht === 'Aufdecken') continue; // der Aufdecken-Knopf wird nur gemessen (Fund, kein Auftrag)
  test(`${schicht}: Fingerziele mindestens 44`, async () => {
    const r = await liesStand(schicht);
    const soll = r.ziele.filter((z) => z.soll);
    expect(soll.length, 'gemessene Ziele').toBeGreaterThan(0);
    expect(soll.filter(zuKlein).map(zielZeile), 'Ziele unter 44').toEqual([]);
  });
}

test('Aufdecken: Knopf gemessen (nur Zahl), Zahlen des Laufs aufgeraeumt', async () => {
  try {
    const r = await liesStand('Aufdecken');
    for (const z of r.ziele) console.log(zielZeile(z));
    expect(r.ziele.length, 'Aufdecken-Knopf gemessen').toBe(1);
  } finally {
    await rm(standDatei, { force: true });
  }
});
