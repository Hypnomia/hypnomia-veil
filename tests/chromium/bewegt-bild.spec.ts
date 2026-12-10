import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import sharp from 'sharp';
import { mitReitern } from './einstellungen-ordnung';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Runde 6, O3 (Strom C): ein bewegtes Bild (GIF, APNG, WebP) zeigt nach dem Urteil nur noch das gepruefte Einzelbild (Standbild).
// Die Seite tests/fixtures/bewegt-bild.html baut je Fall ein Element auf; die Bilder erzeugt der Testserver zur Laufzeit (/bewegt/<name>): Bild 1 mit
// GRUENER Marke oben links, jedes weitere Bild mit ROTER Marke, Bildzeit 200 ms. Gemessen wird von aussen: Aufnahme des Ausschnitts der Marke (8 mal 8
// Bildpunkte, nur als Zahlen, nie gespeichert) alle 100 ms. "Bewegt offen" heisst: die Marke wird ROT gemessen (das Element zeigt ein Bild, das nie geprueft wurde).
// Die Zaehler des Baus (status.standbilder, status.bewegtUnklar) fehlen am alten Stand: dort ist ihr Fehlen rot, ausser in den Gegenfaellen (BB0).
// Alle Pruefzeilen sind weich (expect.soft), damit ein roter Lauf ALLE roten Zeilen eines Tests nennt. Treffer: Testbild IMG_0260.jpg (nie im Repo, vom Testserver).

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const portFremd = Number(process.env.VEIL_FIXTURE_PORT_FREMD ?? 47175);
const basis = `http://127.0.0.1:${port}`;
const fremdUrsprung = `http://127.0.0.1:${portFremd}`;
const ZENSIERT = /^(zensiert|verdeckt)$/;
const bauModul = '../../scripts/pack/baue-pack.mjs';
const inhaltModul = '../../scripts/pack/dummy-inhalte.mjs';
const SLOT_X = (slot: number) => 20 + slot * 230;

let profil: string;
let context: BrowserContext;
let worker: Worker;

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-bewegt-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

test.beforeEach(async () => {
  await worker.evaluate(async () => {
    await (globalThis as any).chrome.storage.local.remove('einstellungen');
  });
});

async function setze(neu: Record<string, unknown>) {
  await worker.evaluate(async (n) => {
    const c = (globalThis as any).chrome;
    const alt = (await c.storage.local.get('einstellungen')).einstellungen ?? {};
    await c.storage.local.set({ einstellungen: { ...alt, ...n } });
  }, neu);
}

// Das Laufskript der Runde 5 zeigt nur Zeilen, die mit "R5 " beginnen: Messzeilen tragen deshalb diesen Anfang.
const log = (t: string) => console.log(`R5 ${t}`);
const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let zaehler = 0;
const uid = () => `${Date.now().toString(36)}${zaehler++}`;

async function oeffne(kontext: BrowserContext = context): Promise<Page> {
  const seite = await kontext.newPage();
  const fehler: string[] = [];
  seite.on('pageerror', (e) => fehler.push(String(e)));
  seite.on('console', (m) => {
    if (/ResizeObserver loop/.test(m.text())) fehler.push(m.text());
  });
  (seite as any).__fehler = fehler;
  await seite.goto(`${basis}/bewegt-bild.html?f=${encodeURIComponent(fremdUrsprung)}&u=${uid()}`);
  await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.bbBereit ?? null), { timeout: 30_000, intervals: [100] }).toBe('1');
  await expect.poll(() => seite.evaluate(() => !!(window as any).B.status()), { timeout: 20_000, intervals: [100] }).toBe(true);
  return seite;
}

const status = (s: Page): Promise<Record<string, any> | null> => s.evaluate(() => (window as any).B.status());
// Zaehler des Baus: undefined, wenn er im Status fehlt.
const zaehl = async (s: Page, name: string): Promise<number | undefined> => {
  const w = (await status(s))?.[name];
  return typeof w === 'number' ? w : undefined;
};

interface Lesung {
  veil: string;
  standbild: string;
  src: string;
  seite: string;
  b: number;
  h: number;
  frei: number;
}
const lies = (s: Page, slot = 0): Promise<Lesung | null> => s.evaluate((k) => (window as any).B.lies(k), slot);
const seitenSrc = (s: Page, slot = 0): Promise<string> => s.evaluate((k) => (window as any).B.seitenSrc[k] ?? '', slot);
const fuege = (s: Page, o: Record<string, unknown>) => s.evaluate((x) => (window as any).B.fuege(x), o);

// Wartet, bis das Element ein Urteil hat; liefert die atomare Lesung und die Zeit seit dem Aufruf.
async function warteUrteil(s: Page, slot = 0, frist = 20_000): Promise<{ l: Lesung; ms: number }> {
  const t0 = Date.now();
  let l = await lies(s, slot);
  while (Date.now() - t0 < frist && !(l && l.veil)) {
    await warte(40);
    l = await lies(s, slot);
  }
  return { l: l ?? { veil: '', standbild: '', src: '', seite: '', b: 0, h: 0, frei: 0 }, ms: Date.now() - t0 };
}

// ---------- Messen der Marke ----------

type Farbe = 'rot' | 'gruen' | 'andere';
interface Probe {
  t: number;
  slot: number;
  farbe: Farbe;
  rgb: number[];
}

async function klassifiziere(png: Buffer): Promise<{ farbe: Farbe; rgb: number[] }> {
  const st = await sharp(png).stats();
  const rgb = st.channels.slice(0, 3).map((c) => Math.round(c.mean));
  const r = rgb[0] ?? 0;
  const g = rgb[1] ?? 0;
  const b = rgb[2] ?? 0;
  const farbe: Farbe = r > 150 && g < 110 && b < 110 ? 'rot' : g > 150 && r < 110 && b < 110 ? 'gruen' : 'andere';
  return { farbe, rgb };
}

class Messer {
  proben: Probe[] = [];
  private lauf = false;
  private p?: Promise<void>;
  constructor(
    private seite: Page,
    private slots: number[] = [0],
  ) {}
  start(): void {
    this.lauf = true;
    this.p = (async () => {
      while (this.lauf) {
        const t = Date.now();
        for (const slot of this.slots) {
          try {
            const png = await this.seite.screenshot({ clip: { x: SLOT_X(slot) + 3, y: 23, width: 8, height: 8 }, type: 'png' });
            const k = await klassifiziere(png);
            this.proben.push({ t: Date.now(), slot, ...k });
          } catch {
            // Seite geschlossen oder im Umbau: diese Messung entfaellt
          }
        }
        const rest = 100 - (Date.now() - t);
        if (rest > 0) await warte(rest);
      }
    })();
  }
  async stop(): Promise<void> {
    this.lauf = false;
    await this.p;
  }
  rot(slot?: number, ab = 0): number {
    return this.proben.filter((p) => p.farbe === 'rot' && p.t >= ab && (slot === undefined || p.slot === slot)).length;
  }
  // Messungen ab `ab`, deren Farbe nicht gruen ist.
  nichtGruen(slot: number, ab: number): Probe[] {
    return this.proben.filter((p) => p.slot === slot && p.t >= ab && p.farbe !== 'gruen');
  }
  zahl(slot: number, ab: number): number {
    return this.proben.filter((p) => p.slot === slot && p.t >= ab).length;
  }
  verteilung(slot: number, ab = 0): string {
    const z: Record<string, number> = { rot: 0, gruen: 0, andere: 0 };
    for (const p of this.proben) if (p.slot === slot && p.t >= ab) z[p.farbe] = (z[p.farbe] ?? 0) + 1;
    return `rot ${z.rot}, gruen ${z.gruen}, andere ${z.andere}`;
  }
}

// Am Ende jedes Tests: status.kleinWiderspruch ist 0 (wo der Bau den Zaehler kennt: er fehlt am alten Stand, dort ist sein Fehlen kein Fehler)
// und die Seite meldete keinen Fehler "ResizeObserver loop".
async function abschluss(seite: Page, messer?: Messer[]) {
  try {
    for (const m of messer ?? []) await m.stop();
    const st = await status(seite);
    const kennt = !!st && ['kleinNeu', 'kleinBeobachtet', 'kleinDurchgaenge'].some((k) => k in st);
    const w = st?.kleinWiderspruch;
    if (kennt) {
      expect.soft(typeof w, 'status.kleinWiderspruch fehlt im Status').toBe('number');
      if (typeof w === 'number') expect.soft(w, 'status.kleinWiderspruch').toBe(0);
    } else if (typeof w === 'number') {
      expect.soft(w, 'status.kleinWiderspruch').toBe(0);
    }
    const seitenFehler: string[] = [...((seite as any).__fehler ?? []), ...(await seite.evaluate(() => ((window as any).B?.fehler ?? []) as string[]))];
    expect.soft(seitenFehler.filter((f) => /ResizeObserver loop|Error|Ablehnung/.test(f)), 'Fehler in der Seite (ResizeObserver loop oder Ausnahme)').toEqual([]);
  } finally {
    await seite.close();
  }
}

// ---------- Gemeinsame Faelle ----------

interface FallOptionen {
  titel: string;
  fuege: Record<string, unknown>;
  // standbild: sauberes bewegtes Bild, Standbild erwartet; zensiert: Treffer in Bild 1; still: stilles Bild, nichts zu tun
  erwarte: 'standbild' | 'zensiert' | 'still';
  gruen?: boolean; // Marke nach dem Urteil gruen (Standard: ja, ausser bei widerrufener blob:-Adresse)
  nachMs?: number;
}

async function fall(o: FallOptionen): Promise<{ seite: Page; messer: Messer; tEin: number; tUrteil: number; l: Lesung }> {
  const seite = await oeffne();
  const st0 = await zaehl(seite, 'standbilder');
  const m = new Messer(seite);
  m.start();
  const tEin = Date.now();
  await fuege(seite, o.fuege);
  const { l, ms } = await warteUrteil(seite);
  const tUrteil = Date.now();
  const src0 = await seitenSrc(seite);
  await warte(o.nachMs ?? 3000);
  await m.stop();
  const st1 = await zaehl(seite, 'standbilder');
  const unbewegt = src0.startsWith(l.src) && l.src.length > 0;
  const frei = (await lies(seite))?.frei ?? 0;
  const aufblitz = await seite.evaluate(() => (window as any).__aufblitzen ?? -1);
  log(
    `BB ${o.titel} chromium: urteil=${l.veil || 'keins'} standbild=${l.standbild || '-'} src=${unbewegt ? 'wie Seite' : 'eigene'} ${m.verteilung(0)} (${m.proben.length} Messungen) ` +
      `standbilder ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'} freiOhneStandbild=${frei} aufblitzen=${aufblitz} nach ${ms} ms`,
  );
  if (o.erwarte === 'standbild') {
    expect.soft(l.veil, `${o.titel}: Urteil`).toBe('frei');
    expect.soft(l.standbild, `${o.titel}: data-veil-bewegt-standbild beim Urteil`).toBe('1');
    expect.soft(m.rot(0), `${o.titel}: rote Messungen (ab Einfuegen)`).toBe(0);
    if (o.gruen !== false) {
      const spaet = m.nichtGruen(0, tUrteil + 300);
      expect.soft(m.zahl(0, tUrteil + 300), `${o.titel}: Messungen nach dem Urteil`).toBeGreaterThan(10);
      expect.soft(spaet.length, `${o.titel}: Messungen nach dem Urteil, die nicht gruen sind (${spaet.map((p) => p.rgb.join('/')).slice(0, 4).join(' ')})`).toBe(0);
    }
    expect.soft(st1, 'status.standbilder fehlt im Status').toBeDefined();
    if (st0 !== undefined && st1 !== undefined) expect.soft(st1 - st0, 'status.standbilder: Zuwachs').toBeGreaterThan(0);
    expect.soft(frei, `${o.titel}: Bilder, in denen ein bewegtes Bild frei stand ohne Standbild`).toBe(0);
  } else if (o.erwarte === 'zensiert') {
    expect.soft(l.veil, `${o.titel}: Urteil`).toMatch(ZENSIERT);
    expect.soft(m.rot(0), `${o.titel}: rote Messungen`).toBe(0);
    expect.soft(frei, `${o.titel}: Bilder, in denen ein bewegtes Bild frei stand ohne Standbild`).toBe(0);
  } else {
    expect.soft(l.veil, `${o.titel}: Urteil`).toBe('frei');
    expect.soft(l.standbild, `${o.titel}: data-veil-bewegt-standbild`).toBe('');
    expect.soft(unbewegt, `${o.titel}: src unveraendert`).toBe(true);
    expect.soft((st1 ?? 0) - (st0 ?? 0), 'status.standbilder: Zuwachs').toBe(0);
    expect.soft(m.rot(0), `${o.titel}: rote Messungen`).toBe(0);
    expect.soft(m.nichtGruen(0, tUrteil + 300).length, `${o.titel}: Messungen nach dem Urteil, die nicht gruen sind`).toBe(0);
  }
  return { seite, messer: m, tEin, tUrteil, l };
}

// ---------- Sonden (zuerst, nur Messung) ----------

// Pause: die Seite zeigt ihre Originale (der Schleier schweigt); Voraussetzung fuer reine Browser-Messungen.
async function pausiert(seite: Page): Promise<boolean> {
  try {
    await expect.poll(() => seite.evaluate(() => document.documentElement.getAttribute('data-veil-seite')), { timeout: 10_000, intervals: [100] }).toBe('aus');
    return true;
  } catch {
    return false;
  }
}

async function neueSeiteInPause(): Promise<{ seite: Page; ok: boolean }> {
  await setze({ pause: true });
  const seite = await oeffne();
  const ok = await pausiert(seite);
  return { seite, ok };
}

test('S0 Vorbedingung: der Browser bewegt GIF, APNG und WebP wirklich (Pause, Marke wird rot gemessen)', async () => {
  for (const datei of ['gif2.gif', 'apng.png', 'webpanim.webp']) {
    const { seite, ok } = await neueSeiteInPause();
    const m = new Messer(seite);
    m.start();
    await fuege(seite, { art: 'img', datei, quelle: 'a' });
    await warte(2500);
    await m.stop();
    log(`S0 chromium: ${datei} Pause wirksam=${ok}: ${m.verteilung(0)} (${m.proben.length} Messungen)`);
    expect.soft(ok, `S0 ${datei}: Pause wirksam`).toBe(true);
    expect.soft(m.rot(0), `S0 ${datei}: Vorbedingung, der Browser zeigt das Format bewegt (rote Messungen)`).toBeGreaterThan(0);
    expect.soft(m.proben.some((p) => p.farbe === 'gruen'), `S0 ${datei}: auch Bild 1 (gruen) kommt vor`).toBe(true);
    await abschluss(seite);
  }
});

let svgGifBewegt: boolean | undefined;
async function messeSvgGif(): Promise<boolean> {
  const { seite, ok } = await neueSeiteInPause();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'svgDatei', datei: 'svggif.svg', quelle: 'a' });
  await warte(2500);
  await m.stop();
  log(`S1 chromium: SVG als img mit eingebettetem bewegtem GIF (Daten-Adresse in image), Pause wirksam=${ok}: ${m.verteilung(0)} (${m.proben.length} Messungen)`);
  const bewegt = m.rot(0) > 0 && m.proben.some((p) => p.farbe === 'gruen');
  log(`S1 chromium: Browser zeichnet das GIF im SVG ${bewegt ? 'BEWEGT' : 'nicht bewegt (Bild 1 oder gar nichts)'}`);
  await abschluss(seite);
  await setze({ pause: false });
  return bewegt;
}

test('S1 Sonde: bewegt Chromium ein GIF als Daten-Adresse in einem image innerhalb eines SVG, das als img geladen ist?', async () => {
  svgGifBewegt = await messeSvgGif();
});

test('S2 Sonde: was zeichnet drawImage eines bewegten img auf eine Leinwand (gerade gezeigtes Bild oder Bild 1)?', async () => {
  const { seite, ok } = await neueSeiteInPause();
  for (const datei of ['gif2.gif', 'webpanim.webp', 'apng.png']) {
    const r = (await seite.evaluate((d) => (window as any).B.sondeZeichnen(d, 24, 100), datei)) as { losesBild: string; eingehaengt: string };
    const deutung = (s: string) => (s.includes('g') && s.includes('r') ? 'gerade gezeigtes Bild' : s.includes('r') ? 'nur Bild 2 (rot)' : s.includes('g') ? 'nur Bild 1 (gruen)' : 'unklar');
    log(`S2 chromium: ${datei} Pause=${ok}: los ${r.losesBild} -> ${deutung(r.losesBild)}; eingehaengt ${r.eingehaengt} -> ${deutung(r.eingehaengt)}`);
  }
  await abschluss(seite);
});

test('S3 Sonde: Zeit bis zum Urteil fuer ein bewegtes GIF von 200 mal 150 und von 1280 mal 720 (je 3 Laeufe)', async () => {
  for (const [datei, name] of [['gif2.gif', '200x150'], ['gifhd.gif', '1280x720']]) {
    const zeiten: string[] = [];
    for (let i = 0; i < 3; i++) {
      const seite = await oeffne();
      const t0 = Date.now();
      await fuege(seite, { art: 'img', datei, quelle: 'a', css: 'width:200px;height:113px' });
      const { l, ms } = await warteUrteil(seite, 0, 30_000);
      zeiten.push(`${ms} ms (${l?.veil || 'keins'}${l?.standbild ? ', Standbild' : ''})`);
      expect.soft(l?.veil, `S3 ${name}: Urteil`).not.toBe('');
      await abschluss(seite);
    }
    log(`S3 chromium: ${name}: Zeit bis Urteil ${zeiten.join('; ')}`);
  }
});

// ---------- BB0: Gegenfaelle (am alten Stand gruen) ----------

for (const [datei, was] of [['gif1.gif', 'stilles GIF'], ['png1.png', 'PNG'], ['webp1.webp', 'stilles WebP']]) {
  test(`BB0 ${was} sauber: frei, kein Standbild, src unveraendert, Zaehler steigt nicht`, async () => {
    const r = await fall({ titel: `BB0 ${was}`, fuege: { art: 'img', datei, quelle: 'a', bewegt: false }, erwarte: 'still' });
    await abschluss(r.seite);
  });
}

// ---------- BB1: bewegtes GIF sauber als img, je Quelle ----------

const QUELLEN: [string, string][] = [
  ['a', 'gleicher Ursprung (Pixelweg)'],
  ['b', 'fremder Ursprung ohne CORS (Url-Weg)'],
  ['c', 'fremder Ursprung mit crossorigin und CORS'],
  ['d', 'data:-Adresse'],
  ['e', 'blob:-Adresse'],
  ['f', 'blob:-Adresse nach dem Laden widerrufen'],
];
for (const [q, was] of QUELLEN) {
  test(`BB1${q} bewegtes GIF als img, ${was}: Standbild, nie rot`, async () => {
    const r = await fall({ titel: `BB1${q}`, fuege: { art: 'img', datei: 'gif2.gif', quelle: q }, erwarte: 'standbild', gruen: q !== 'f' });
    if (q === 'f') {
      log(`BB1f chromium: gelesenes Bild nach dem Widerruf: ${r.messer.verteilung(0, r.tUrteil + 300)} (gruen heisst Bild 1)`);
    }
    await abschluss(r.seite);
  });
}

// ---------- BB2 und BB3: APNG und bewegtes WebP ----------

for (const [datei, kenn, was] of [['apng.png', 'BB2', 'APNG'], ['webpanim.webp', 'BB3', 'bewegtes WebP']]) {
  for (const [q, quelle] of [['a', 'gleicher Ursprung'], ['b', 'fremder Ursprung ohne CORS']]) {
    test(`${kenn}${q} ${was}, ${quelle}: Standbild, nie rot`, async () => {
      const r = await fall({ titel: `${kenn}${q}`, fuege: { art: 'img', datei, quelle: q }, erwarte: 'standbild' });
      await abschluss(r.seite);
    });
  }
}

// ---------- BB4: Treffer in Bild 1 ----------

test('BB4 bewegtes GIF mit Treffer in Bild 1: zensiert wie heute, nie rot', async () => {
  const r = await fall({ titel: 'BB4', fuege: { art: 'img', datei: 'treffer.gif', quelle: 'a' }, erwarte: 'zensiert' });
  await abschluss(r.seite);
});

// ---------- BB5: erst Art, dann frei (verzoegerte Antwort) ----------

for (const [q, was] of [['a', 'gleicher Ursprung'], ['b', 'fremder Ursprung']]) {
  test(`BB5${q} verzoegerte Antwort (erste 2 kB, Rest nach 1500 ms), ${was}: nie sichtbar mit roter Marke, nie frei ohne Standbild`, async () => {
    test.setTimeout(90_000);
    const r = await fall({ titel: `BB5${q}`, fuege: { art: 'img', datei: 'giflang.gif', quelle: q, langsam: 1500 }, erwarte: 'standbild' });
    await abschluss(r.seite);
  });
}

// ---------- BB6: srcset und picture ----------

for (const art of ['srcset', 'picture']) {
  test(`BB6 ${art} (beide Kandidaten bewegt): Standbild, nie rot, auch nach dem Wechsel des Kandidaten durch die Fensterbreite`, async () => {
    test.setTimeout(90_000);
    const r = await fall({ titel: `BB6 ${art}`, fuege: { art, datei: 'gif2.gif', datei2: 'gif2b.gif', quelle: 'a' }, erwarte: 'standbild' });
    const { seite } = r;
    const vorher = await lies(seite);
    const m2 = new Messer(seite);
    m2.start();
    const t1 = Date.now();
    await seite.setViewportSize({ width: 800, height: 720 });
    await warte(3500);
    await m2.stop();
    const nachher = await lies(seite);
    log(
      `BB6 ${art} chromium: nach der Aenderung der Fensterbreite (1280 auf 800): urteil=${nachher?.veil || 'keins'} standbild=${nachher?.standbild || '-'} ` +
        `src ${nachher?.src.startsWith('data:') ? 'eigene Daten-Adresse (Standbild bleibt oder neu)' : 'Adresse der Seite'} (vorher ${vorher?.src.startsWith('data:') ? 'eigene' : 'Seite'}) ${m2.verteilung(0)} ` +
        `freiOhneStandbild=${nachher?.frei ?? 0}`,
    );
    expect.soft(m2.rot(0, t1), `BB6 ${art}: rote Messungen nach der Aenderung der Fensterbreite`).toBe(0);
    expect.soft(nachher?.frei ?? 0, `BB6 ${art}: Bilder mit frei ohne Standbild (gesamt)`).toBe(0);
    await abschluss(seite);
  });
}

// ---------- BB7: Hintergrund inline und per Klasse ----------

for (const art of ['bgInline', 'bgKlasse']) {
  test(`BB7 ${art} mit bewegtem GIF sauber: frei mit Standbild, Marke gruen, nie rot`, async () => {
    const r = await fall({ titel: `BB7 ${art}`, fuege: { art, datei: 'gif2.gif', quelle: 'a' }, erwarte: 'standbild' });
    await abschluss(r.seite);
  });
  test(`BB7 ${art} mit Treffer in Bild 1: zensiert oder verdeckt wie heute, nie rot`, async () => {
    const r = await fall({ titel: `BB7 ${art} Treffer`, fuege: { art, datei: 'treffer.gif', quelle: 'a' }, erwarte: 'zensiert' });
    await abschluss(r.seite);
  });
}

// ---------- BB8: Bild in Inline-SVG ----------

test('BB8 Bild in Inline-SVG (svg, image, bewegtes GIF): nie rot, Endurteil ausgeben', async () => {
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'svgBild', datei: 'gif2.gif', quelle: 'a' });
  const { l, ms } = await warteUrteil(seite);
  await warte(3000);
  await m.stop();
  const end = await lies(seite);
  log(`BB8 chromium: Endurteil ${end?.veil || 'keins'} standbild=${end?.standbild || '-'} (erstes Urteil ${l.veil} nach ${ms} ms) ${m.verteilung(0)}`);
  expect.soft(m.rot(0), 'BB8: rote Messungen').toBe(0);
  expect.soft(end?.veil, 'BB8: Endurteil').toMatch(/^(frei|verdeckt|zensiert)$/);
  if (end?.veil === 'frei') expect.soft(end.standbild, 'BB8: frei nur mit Standbild').toBe('1');
  await abschluss(seite, [m]);
});

// ---------- BB9: SVG als img mit eingebettetem bewegtem GIF ----------

test('BB9 SVG als img mit bewegtem GIF in image (Daten-Adresse): wenn der Browser es bewegt zeichnet, nie rot', async () => {
  const bewegt = svgGifBewegt ?? (await messeSvgGif());
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'svgDatei', datei: 'svggif.svg', quelle: 'a' });
  const { l, ms } = await warteUrteil(seite);
  await warte(3000);
  await m.stop();
  const end = await lies(seite);
  log(`BB9 chromium: Browser zeichnet bewegt=${bewegt}; Endurteil ${end?.veil || 'keins'} standbild=${end?.standbild || '-'} (erstes Urteil ${l.veil} nach ${ms} ms) ${m.verteilung(0)}`);
  if (bewegt) expect.soft(m.rot(0), 'BB9: rote Messungen (der Browser zeichnet das SVG bewegt)').toBe(0);
  else log('BB9 chromium: Befund, der Browser zeichnet das GIF im SVG nicht bewegt: Pruefzeile entfaellt');
  expect.soft(end?.veil, 'BB9: Endurteil vorhanden').not.toBe('');
  await abschluss(seite, [m]);
});

test('BB9b dasselbe SVG (bewegtes GIF in image) als Hintergrund inline: wenn der Browser es bewegt zeichnet, nie rot', async () => {
  const bewegt = svgGifBewegt ?? (await messeSvgGif());
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'bgInline', datei: 'svggif.svg', quelle: 'a' });
  const { l, ms } = await warteUrteil(seite);
  await warte(3000);
  await m.stop();
  const end = await lies(seite);
  log(`BB9b chromium: Browser zeichnet bewegt=${bewegt}; Endurteil ${end?.veil || 'keins'} standbild=${end?.standbild || '-'} (erstes Urteil ${l.veil} nach ${ms} ms) ${m.verteilung(0)}`);
  if (bewegt) expect.soft(m.rot(0), 'BB9b: rote Messungen (der Browser zeichnet das SVG bewegt)').toBe(0);
  expect.soft(end?.veil, 'BB9b: Endurteil vorhanden').not.toBe('');
  await abschluss(seite, [m]);
});

// ---------- BB10: Quellwechsel ----------

test('BB10 Quellwechsel: Standbild, dann anderes bewegtes GIF, dann stilles PNG: jedes Mal neu beurteilt, nie rot, am Ende frei ohne Standbild', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a' });
  const erst = await warteUrteil(seite);
  expect.soft(erst.l.standbild, 'BB10: erstes Standbild').toBe('1');
  await warte(1000);
  // 1. Wechsel auf ein anderes bewegtes GIF: wieder Standbild (eigene Daten-Adresse an der Seite, die Adresse der Seite ist weg).
  const gif3 = await seite.evaluate(() => (window as any).B.setzeSrc(0, 'gif3.gif', true));
  let zwei: Lesung | null = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 15_000) {
    zwei = await lies(seite);
    if (zwei && zwei.veil === 'frei' && zwei.standbild === '1' && zwei.src !== gif3) break;
    await warte(50);
  }
  log(`BB10 chromium: nach dem Wechsel auf gif3: urteil=${zwei?.veil} standbild=${zwei?.standbild || '-'} src ${zwei?.src === gif3 ? 'Adresse der Seite' : 'eigene'} nach ${Date.now() - t0} ms`);
  expect.soft(zwei?.standbild, 'BB10: Standbild nach dem Wechsel auf ein anderes bewegtes GIF').toBe('1');
  expect.soft(zwei?.src === gif3, 'BB10: nach dem Wechsel steht nicht mehr die Adresse der Seite').toBe(false);
  await warte(1500);
  // 2. Wechsel auf ein stilles PNG: frei ohne Standbild, mit der Adresse der Seite.
  const png = await seite.evaluate(() => (window as any).B.setzeSrc(0, 'png1.png', false));
  let drei: Lesung | null = null;
  const t1 = Date.now();
  while (Date.now() - t1 < 15_000) {
    drei = await lies(seite);
    if (drei && drei.veil === 'frei' && drei.standbild === '' && drei.src === png) break;
    await warte(50);
  }
  await warte(1500);
  drei = await lies(seite);
  await m.stop();
  log(`BB10 chromium: am Ende urteil=${drei?.veil} standbild=${drei?.standbild || '-'} src ${drei?.src === png ? 'Adresse der Seite' : 'eigene'} ${m.verteilung(0)}`);
  expect.soft(drei?.veil, 'BB10: Endurteil').toBe('frei');
  expect.soft(drei?.standbild, 'BB10: kein Standbild am stillen PNG').toBe('');
  expect.soft(drei?.src === png, 'BB10: die Adresse der Seite steht').toBe(true);
  expect.soft(m.rot(0), 'BB10: rote Messungen (ganzer Verlauf)').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB11: Pause und wieder an ----------

test('BB11 Pause und wieder an: in der Pause das Original (bewegt), danach wieder Standbild, nie rot bei aktivem Schleier', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a' });
  const erst = await warteUrteil(seite);
  expect.soft(erst.l.standbild, 'BB11: Standbild vor der Pause').toBe('1');
  await warte(500);
  const original = await seitenSrc(seite);
  await setze({ pause: true });
  let inPause: Lesung | null = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 10_000) {
    inPause = await lies(seite);
    if (inPause && inPause.seite === 'aus' && inPause.src === original) break;
    await warte(50);
  }
  const tPause = Date.now();
  await warte(1500);
  const rotInPause = m.rot(0, tPause);
  log(`BB11 chromium: in der Pause seite=${inPause?.seite} src ${inPause?.src === original ? 'Original der Seite' : 'eigene'} rote Messungen in der Pause ${rotInPause} nach ${tPause - t0} ms`);
  expect.soft(inPause?.src === original, 'BB11: in der Pause steht das Original').toBe(true);
  expect.soft(rotInPause, 'BB11: in der Pause bewegt sich das Original (rote Messungen)').toBeGreaterThan(0);
  await setze({ pause: false });
  let aktiv = 0;
  const t1 = Date.now();
  while (Date.now() - t1 < 10_000) {
    const l = await lies(seite);
    if (l && l.seite !== 'aus') {
      aktiv = Date.now();
      break;
    }
    await warte(30);
  }
  expect.soft(aktiv, 'BB11: der Schleier wird wieder aktiv').toBeGreaterThan(0);
  let danach: Lesung | null = null;
  while (Date.now() - t1 < 15_000) {
    danach = await lies(seite);
    if (danach && danach.veil === 'frei' && danach.standbild === '1' && danach.src !== original) break;
    await warte(50);
  }
  await warte(3000);
  await m.stop();
  danach = await lies(seite);
  const rotAktiv = m.rot(0, aktiv || tPause);
  log(`BB11 chromium: nach der Pause urteil=${danach?.veil} standbild=${danach?.standbild || '-'} src ${danach?.src === original ? 'Original' : 'eigene'} rote Messungen bei aktivem Schleier ${rotAktiv}`);
  expect.soft(danach?.standbild, 'BB11: nach der Pause wieder Standbild').toBe('1');
  expect.soft(rotAktiv, 'BB11: rote Messungen bei aktivem Schleier').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB12: zweites Element mit derselben Adresse ----------

test('BB12 zweites Element mit derselben Adresse (Zwischenspeicher): ebenfalls Standbild, nie frei als bewegtes Bild', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const st0 = await zaehl(seite, 'standbilder');
  const m = new Messer(seite, [0, 1]);
  m.start();
  await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a', slot: 0 });
  const eins = await warteUrteil(seite, 0);
  await warte(500);
  const adresse = await seitenSrc(seite, 0);
  await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a', slot: 1, adresse });
  const zwei = await warteUrteil(seite, 1);
  const tUrteil = Date.now();
  await warte(3000);
  await m.stop();
  const l0 = await lies(seite, 0);
  const l1 = await lies(seite, 1);
  const st1 = await zaehl(seite, 'standbilder');
  log(
    `BB12 chromium: Element 1 urteil=${l0?.veil} standbild=${l0?.standbild || '-'} ${m.verteilung(0)}; Element 2 urteil=${l1?.veil} standbild=${l1?.standbild || '-'} ${m.verteilung(1)} nach ${zwei.ms} ms; standbilder ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'}`,
  );
  expect.soft(eins.l.standbild, 'BB12: Element 1 Standbild').toBe('1');
  expect.soft(l1?.veil, 'BB12: Element 2 Urteil').toBe('frei');
  expect.soft(l1?.standbild, 'BB12: Element 2 Standbild').toBe('1');
  expect.soft(m.rot(0), 'BB12: rote Messungen Element 1').toBe(0);
  expect.soft(m.rot(1), 'BB12: rote Messungen Element 2').toBe(0);
  expect.soft(m.nichtGruen(1, tUrteil + 300).length, 'BB12: Element 2 nach dem Urteil nicht gruen').toBe(0);
  expect.soft(l0?.frei ?? 0, 'BB12: Element 1 frei ohne Standbild').toBe(0);
  expect.soft(l1?.frei ?? 0, 'BB12: Element 2 frei ohne Standbild').toBe(0);
  expect.soft(st1, 'status.standbilder fehlt im Status').toBeDefined();
  await abschluss(seite, [m]);
});

// ---------- BB13: klein ----------

test('BB13 klein: bewegtes GIF dargestellt 24 mal 24 bleibt unberuehrt; waechst es auf 200 mal 150: Standbild, nie rot ab dem Wachsen', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const st0 = await zaehl(seite, 'standbilder');
  await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a', css: 'width:24px;height:24px' });
  const klein = await warteUrteil(seite);
  await warte(1500);
  const kleinSpaet = await lies(seite);
  const st1 = await zaehl(seite, 'standbilder');
  log(`BB13 chromium: klein urteil=${klein.l.veil} standbild=${kleinSpaet?.standbild || '-'} src ${kleinSpaet?.src === (await seitenSrc(seite)) ? 'Adresse der Seite' : 'eigene'} standbilder ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'}`);
  expect.soft(klein.l.veil, 'BB13: klein frei').toBe('frei');
  expect.soft(kleinSpaet?.standbild, 'BB13: klein kein Standbild').toBe('');
  expect.soft(kleinSpaet?.src === (await seitenSrc(seite)), 'BB13: klein src unveraendert').toBe(true);
  expect.soft((st1 ?? 0) - (st0 ?? 0), 'BB13: klein status.standbilder steigt nicht').toBe(0);
  const m = new Messer(seite);
  m.start();
  const t1 = Date.now();
  await seite.evaluate(() => (window as any).B.wachse(0, 200, 150));
  let gross: Lesung | null = null;
  while (Date.now() - t1 < 15_000) {
    gross = await lies(seite);
    if (gross && gross.standbild === '1') break;
    await warte(50);
  }
  const tStand = Date.now();
  await warte(3000);
  await m.stop();
  gross = await lies(seite);
  const st2 = await zaehl(seite, 'standbilder');
  log(
    `BB13 chromium: nach dem Wachsen urteil=${gross?.veil} standbild=${gross?.standbild || '-'} nach ${tStand - t1} ms, rote Messungen ab dem Wachsen ${m.rot(0)} (${m.verteilung(0)}), freiOhneStandbild=${gross?.frei ?? 0} standbilder ${st1 ?? 'fehlt'}->${st2 ?? 'fehlt'}`,
  );
  expect.soft(gross?.standbild, 'BB13: nach dem Wachsen Standbild').toBe('1');
  expect.soft(m.rot(0), 'BB13: rote Messungen ab dem Wachsen').toBe(0);
  expect.soft(m.nichtGruen(0, tStand + 300).length, 'BB13: nach dem Standbild nicht gruen').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB14: Haeufigkeit "Art nicht feststellbar" (nur Zahlen, keine Pruefzeile) ----------

test('BB14 Haeufigkeit: status.bewegtUnklar und status.standbilder auf den lokalen Bestandsseiten (nur Zahlen)', async () => {
  test.setTimeout(240_000);
  const seiten = ['hello.html', 'seite-instagram.html', 'seite-tiktok.html', 'svg-logo.html?lesbar=1', 'svg-inline.html', 'erwachsen-dynamisch.html'];
  for (const p of seiten) {
    const s = await context.newPage();
    const fehler: string[] = [];
    s.on('pageerror', (e) => fehler.push(String(e)));
    try {
      await s.goto(`${basis}/${p}${p.includes('?') ? '&' : '?'}u=${uid()}`, { waitUntil: 'load', timeout: 30_000 });
      await warte(7000);
      const st = await s.evaluate(() => { const r = document.documentElement.dataset.veilStatus; return r ? (JSON.parse(r) as Record<string, any>) : null; });
      log(`BB14 chromium: ${p}: bewegtUnklar=${st?.bewegtUnklar ?? 'fehlt'} standbilder=${st?.standbilder ?? 'fehlt'} (Status ${st ? 'vorhanden' : 'fehlt'})`);
      const alle = Object.entries(st ?? {}).filter(([k]) => /unklar|standbild|verdeckt|lesbar|klasseAus/i.test(k)).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ');
      log(`BB14 chromium: ${p}: alle passenden Zaehler: ${alle || 'keine'}`);
    } catch (e) {
      log(`BB14 chromium: ${p}: nicht geladen (${String(e).slice(0, 120)})`);
    } finally {
      await s.close();
    }
  }
});

// ---------- BB15: Art nicht feststellbar und nichts lesbar ----------

test('BB15 bewegtes GIF fremd ohne CORS, Abruf des Erkenners verweigert (403): nie frei bewegt, Urteil ausgeben', async () => {
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  // Die Seite bekommt das Bild nicht einmal selbst (403): das Element bleibt ein defektes Bild; geprueft wird nur, dass nichts offen steht.
  await fuege(seite, { art: 'img', datei: 'gif2.gif?immer403=1&x=1', quelle: 'b' });
  const { l, ms } = await warteUrteil(seite, 0, 15_000);
  await warte(2500);
  await m.stop();
  const st = await status(seite);
  log(`BB15 chromium: Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms ${m.verteilung(0)} bewegtUnklar=${st?.bewegtUnklar ?? 'fehlt'} standbilder=${st?.standbilder ?? 'fehlt'}`);
  expect.soft(m.rot(0), 'BB15: rote Messungen').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB16: Wechsel von still auf bewegt (Auflage b: erst Art, dann frei) ----------

test('BB16 Wechsel von src von still auf bewegt: nie sichtbar rot, nie frei ohne Standbild, danach Standbild', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'img', datei: 'png1.png', quelle: 'a', bewegt: false });
  const still = await warteUrteil(seite);
  expect.soft(still.l.veil, 'BB16: stilles Bild frei').toBe('frei');
  expect.soft(still.l.standbild, 'BB16: stilles Bild ohne Standbild').toBe('');
  await warte(800);
  const t0 = Date.now();
  const gif = await seite.evaluate(() => (window as any).B.setzeSrc(0, 'gif2.gif', true));
  let l: Lesung | null = null;
  while (Date.now() - t0 < 15_000) {
    l = await lies(seite);
    if (l && l.veil === 'frei' && l.standbild === '1' && l.src !== gif) break;
    await warte(40);
  }
  const tStand = Date.now();
  await warte(3000);
  await m.stop();
  l = await lies(seite);
  log(`BB16 chromium: nach dem Wechsel urteil=${l?.veil} standbild=${l?.standbild || '-'} nach ${tStand - t0} ms ${m.verteilung(0)} freiOhneStandbild=${l?.frei ?? 0}`);
  expect.soft(l?.standbild, 'BB16: Standbild nach dem Wechsel').toBe('1');
  expect.soft(m.rot(0), 'BB16: rote Messungen').toBe(0);
  expect.soft(l?.frei ?? 0, 'BB16: Bilder mit frei ohne Standbild').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB17: image-set ----------

test('BB17 Hintergrund mit image-set und bewegtem GIF: verdeckt (kein Tausch), nie rot', async () => {
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'bgImageSet', datei: 'gif2.gif', quelle: 'a' });
  const { l, ms } = await warteUrteil(seite);
  await warte(3000);
  await m.stop();
  log(`BB17 chromium: Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms ${m.verteilung(0)}`);
  expect.soft(l.veil, 'BB17: Urteil').toBe('verdeckt');
  expect.soft(m.rot(0), 'BB17: rote Messungen').toBe(0);
  await abschluss(seite, [m]);
});

// ---------- BB18: feImage mit Sonde ----------

test('BB18 feImage mit bewegtem GIF: Sonde (zeichnet der Browser es bewegt?), dann verdeckt und nie rot', async () => {
  test.setTimeout(90_000);
  const { seite: sonde, ok } = await neueSeiteInPause();
  const ms0 = new Messer(sonde);
  ms0.start();
  await fuege(sonde, { art: 'feImage', datei: 'gif2.gif', quelle: 'a' });
  await warte(2500);
  await ms0.stop();
  const bewegt = ms0.rot(0) > 0 && ms0.proben.some((p) => p.farbe === 'gruen');
  log(`BB18 chromium: Sonde feImage, Pause wirksam=${ok}: ${ms0.verteilung(0)} => Browser zeichnet ${bewegt ? 'BEWEGT' : 'nicht bewegt (Bild 1 oder gar nichts)'}`);
  await abschluss(sonde);
  await setze({ pause: false });
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'feImage', datei: 'gif2.gif', quelle: 'a' });
  const { l, ms } = await warteUrteil(seite, 0, 15_000);
  await warte(3000);
  await m.stop();
  log(`BB18 chromium: Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms ${m.verteilung(0)}`);
  expect.soft(l.veil, 'BB18: Urteil').toBe('verdeckt');
  if (bewegt) expect.soft(m.rot(0), 'BB18: rote Messungen (der Browser zeichnet feImage bewegt)').toBe(0);
  await abschluss(seite, [m]);
});

// BB20 steht vor BB19: nach dem Laden der riesigen GIF-Datei (BB19) war der Browser in zwei Laeufen nicht mehr in der Lage, ein neues Tab zu oeffnen.
// ---------- BB20: Standbild bekommt keinen Freilegen-Knopf (mit Pack) ----------

test('BB20 mit Pack: ein zensiertes Bild bekommt den Freilegen-Knopf, ein Standbild nie', async () => {
  test.setTimeout(150_000);
  // Eigener frischer Kontext samt Profil (wie die Dateien fuer Pack-Faelle): in drei Laeufen scheiterte schon das Oeffnen eines Tabs im gemeinsamen
  // Kontext ("Target page, context or browser has been closed"). Ein Halter-Tab bleibt offen, damit der Browser nie ohne Seite dasteht.
  const bau = (await import(bauModul)) as any;
  const inhalt = (await import(inhaltModul)) as any;
  const fragen = inhalt.DUMMY_QUIZ.fragen.filter((q: any) => q.art === 'wissen' || q.art === 'allgemein');
  const ordner = await mkdtemp(path.join(tmpdir(), 'veil-bewegt-pack-'));
  const profil20 = await mkdtemp(path.join(tmpdir(), 'veil-bewegt-kontext-'));
  const packPfad = path.join(ordner, 'dummy.miapack');
  await writeFile(packPfad, (await bau.baueDummyPack({ quiz: { version: 1, fragen } })).bytes);
  const ctx20 = await chromium.launchPersistentContext(profil20, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  try {
    const w20 = ctx20.serviceWorkers()[0] ?? (await ctx20.waitForEvent('serviceworker', { timeout: 15_000 }));
    const id = new URL(w20.url()).host;
    const halter = await ctx20.newPage();
    await halter.goto('about:blank');
    // Ursache der drei Fehlschlaege: die Einstellungsseite zeigt nur den gewaehlten Reiter, der Klick auf #annehmen wartete bis zum Zeitlimit auf einen
    // unsichtbaren Knopf (danach scheiterte das Aufraeumen mit "context has been closed"). mitReitern oeffnet vor jeder Bedienung den Reiter des Elements, wie die Bestandstests.
    log('BB20 schritt 1: Einstellungsseite oeffnen');
    const e = mitReitern(await ctx20.newPage());
    await e.goto(`chrome-extension://${id}/options.html`);
    log('BB20 schritt 2: Pack waehlen und annehmen');
    await e.locator('#datei').setInputFiles(packPfad);
    await e.locator('#annehmen').click();
    log('BB20 schritt 3: Import abwarten');
    await expect(e.locator('#pack-titel')).toHaveText('Dummy pack (synthetic pictures)');
    await e.evaluate(() => (globalThis as any).chrome.storage.local.set({ quizWarnungGesehen: true }));
    // Einstellungen wie in freilegen.spec.ts: Quiz ohne Verweigern, kurze Freilegen-Dauer, nicht pausiert.
    log('BB20 schritt 3b: Einstellungen setzen');
    await e.evaluate(async () => {
      const c = (globalThis as any).chrome;
      const alt = ((await c.storage.local.get('einstellungen')) as Record<string, any>).einstellungen ?? {};
      await c.storage.local.set({ einstellungen: { ...alt, pause: false, quiz: { ...(alt.quiz ?? {}), verweigern: 0, freilegenMs: 3000 } } });
    });
    log('BB20 schritt 4: Seite mit Bildern oeffnen');
    await e.close();
    const seite = await oeffne(ctx20);
    await fuege(seite, { art: 'img', datei: 'treffer.gif', quelle: 'a', slot: 0 });
    await fuege(seite, { art: 'img', datei: 'gif2.gif', quelle: 'a', slot: 1 });
    log('BB20 schritt 5: Urteile abwarten');
    const z = await warteUrteil(seite, 0, 20_000);
    const s1 = await warteUrteil(seite, 1, 20_000);
    await warte(2500);
    const knoepfe = (await seite.evaluate(() => {
      const a = document.documentElement.getAttribute('data-veil-freilegen');
      return a ? JSON.parse(a).knoepfe : [];
    })) as { id: string }[];
    log(`BB20 chromium: e0 ${z.l.veil}, e1 ${s1.l.veil} standbild=${s1.l.standbild || '-'}; Knoepfe an ${knoepfe.map((k) => k.id).join(', ') || 'keinen'}`);
    expect.soft(s1.l.veil, 'BB20: Element 1 Urteil').toBe('frei');
    expect.soft(knoepfe.map((k) => k.id), 'BB20: kein Knopf am Standbild').not.toContain('e1');
    expect.soft(knoepfe.map((k) => k.id), 'BB20: Kontrolle, das zensierte Bild hat einen Knopf').toContain('e0');
    await abschluss(seite);
  } finally {
    await ctx20.close().catch(() => {});
    await rm(ordner, { recursive: true, force: true });
    await rm(profil20, { recursive: true, force: true });
  }
});

// ---------- BB19: grosse Datei (ueber 12 MB) ----------

for (const [q, was] of [['a', 'gleicher Ursprung'], ['b', 'fremder Ursprung']]) {
  test(`BB19${q} bewegtes GIF ueber 12 MB (${was}): Standbild oder verdeckt, nie frei bewegt`, async () => {
    test.setTimeout(180_000);
    const seite = await oeffne();
    const m = new Messer(seite);
    m.start();
    const t0 = Date.now();
    await fuege(seite, { art: 'img', datei: 'gifgross.gif', quelle: q, css: 'height:150px' });
    const { l, ms } = await warteUrteil(seite, 0, 90_000);
    const tUrteil = Date.now();
    await warte(3000);
    await m.stop();
    const st = await status(seite);
    const end = await lies(seite);
    log(`BB19${q} chromium: Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms (Gesamt ${tUrteil - t0} ms) ${m.verteilung(0)} bewegtUnklar=${st?.bewegtUnklar ?? 'fehlt'} standbilder=${st?.standbilder ?? 'fehlt'} freiOhneStandbild=${end?.frei ?? 0}`);
    expect.soft(l.veil === 'verdeckt' || (l.veil === 'frei' && l.standbild === '1') || ZENSIERT.test(l.veil), `BB19${q}: Urteil ${l.veil} Standbild ${l.standbild}`).toBe(true);
    expect.soft(m.rot(0), `BB19${q}: rote Messungen`).toBe(0);
    expect.soft(end?.frei ?? 0, `BB19${q}: frei ohne Standbild`).toBe(0);
    await abschluss(seite, [m]);
  });
}

// ---------- BB21: Klassen-Hintergrund mit Standbild, die Seite wechselt danach die Klasse (nur Messung, keine Pruefzeile) ----------

test('BB21 Messung: Klassen-Hintergrund mit Standbild, die Seite wechselt die Klasse auf ein anderes bewegtes GIF', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  const m = new Messer(seite);
  m.start();
  await fuege(seite, { art: 'bgKlasse', datei: 'gif2.gif', quelle: 'a' });
  const erst = await warteUrteil(seite);
  await warte(800);
  const t0 = Date.now();
  await seite.evaluate(() => (window as any).B.klasseWechsel(0, 'gif3.gif'));
  await warte(4000);
  await m.stop();
  const l = await lies(seite);
  log(`BB21 chromium: vor dem Wechsel urteil=${erst.l.veil} standbild=${erst.l.standbild || '-'}; nach dem Wechsel urteil=${l?.veil} standbild=${l?.standbild || '-'} rote Messungen ab dem Wechsel ${m.rot(0, t0)} (${m.verteilung(0, t0)}) freiOhneStandbild=${l?.frei ?? 0}`);
  await abschluss(seite, [m]);
});

// ---------- BB22 bis BB24 (Nachtrag O3b): drei Luecken, die der Pruefer mit ueberlebenden Mutationen belegt hat ----------

// Zaehlt die Bilder eines GIF (und ob die Endmarke da ist): Vorbedingung "das Bild ist wirklich bewegt".
function gifBefund(b: Buffer): { bilder: number; endmarke: boolean } {
  let pos = 13;
  if ((b[10] ?? 0) & 0x80) pos += 3 * (1 << (((b[10] ?? 0) & 7) + 1));
  const unterbloecke = (p: number): number => {
    while (p < b.length && b[p] !== 0) p += 1 + (b[p] ?? 0);
    return p + 1;
  };
  let bilder = 0;
  while (pos < b.length) {
    const k = b[pos];
    if (k === 0x3b) return { bilder, endmarke: true };
    if (k === 0x21) pos = unterbloecke(pos + 2);
    else if (k === 0x2c) {
      bilder++;
      const lokal = b[pos + 9] ?? 0;
      pos += 10;
      if (lokal & 0x80) pos += 3 * (1 << ((lokal & 7) + 1));
      pos = unterbloecke(pos + 1);
    } else break;
  }
  return { bilder, endmarke: false };
}

// BB22 (MS3): die Art bleibt offen. Das bewegte GIF ist groesser als 12 MiB (gifgross, rund 24 MB) und kommt als data:- oder blob:-Adresse: der Schleier
// liest die Bytes nicht (Grenze BEWEGT_BYTES_MAX), kann die Art also nicht feststellen, und die Pixel sind lesbar (Fall c: Standbild aus dem Bild selbst).
// Der Browser zeigt es bewegt. (Ein abgeschnittenes GIF taugt nicht: am Ende der Bytes gilt "unklar" als bewegt, der Erkenner stellt es dann fest.)
for (const [q, was] of [['d', 'data:-Adresse'], ['e', 'blob:-Adresse']]) {
  test(`BB22${q} bewegtes GIF ueber 12 MiB (${was}): Art offen, nie frei ohne Standbild`, async () => {
    test.setTimeout(240_000);
    const bytes = Buffer.from(await (await fetch(`${basis}/bewegt/gifgross.gif`)).arrayBuffer());
    const bf = gifBefund(bytes);
    const seite = await oeffne();
    const st0 = await zaehl(seite, 'bewegtUnklar');
    const m = new Messer(seite);
    m.start();
    await fuege(seite, { art: 'img', datei: 'gifgross.gif', quelle: q, css: 'height:150px' });
    const { l, ms } = await warteUrteil(seite, 0, 120_000);
    await warte(3000);
    await m.stop();
    const st1 = await zaehl(seite, 'bewegtUnklar');
    const end = await lies(seite);
    const nat = await seite.evaluate(() => (document.getElementById('e0') as HTMLImageElement | null)?.naturalWidth ?? 0);
    log(`BB22${q} chromium: Bytes ${bytes.length} Bilder=${bf.bilder} Endmarke=${bf.endmarke} naturalWidth=${nat}; Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms, am Ende ${end?.veil}/${end?.standbild || '-'} ${m.verteilung(0)} bewegtUnklar ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'} freiOhneStandbild=${end?.frei ?? 0}`);
    expect.soft(bytes.length, `BB22${q}: Vorbedingung, Bytes ueber 12 MiB (Art nicht feststellbar)`).toBeGreaterThan(12 * 1024 * 1024);
    expect.soft(bf.bilder, `BB22${q}: Vorbedingung, das GIF ist bewegt (Bilder)`).toBeGreaterThan(1);
    expect.soft(nat, `BB22${q}: Vorbedingung, der Browser zeigt das Bild (naturalWidth)`).toBeGreaterThan(0);
    expect.soft(st0, 'status.bewegtUnklar fehlt im Status (vorher)').toBeDefined();
    expect.soft(st1, 'status.bewegtUnklar fehlt im Status').toBeDefined();
    expect.soft((st1 ?? Number.NaN) - (st0 ?? Number.NaN), `BB22${q}: status.bewegtUnklar, Zuwachs`).toBe(1);
    expect.soft(end?.frei ?? 0, `BB22${q}: Bilder, in denen frei stand ohne Standbild`).toBe(0);
    expect.soft(end?.veil === 'verdeckt' || (end?.veil === 'frei' && end?.standbild === '1'), `BB22${q}: Endzustand Standbild oder verdeckt (war ${end?.veil}/${end?.standbild})`).toBe(true);
    expect.soft(m.rot(0), `BB22${q}: rote Messungen`).toBe(0);
    await abschluss(seite, [m]);
  });
}

// BB23 (MS8): nicht lesbar und Art offen. Ein SVG mit foreignObject als blob:-Adresse, nach dem Laden widerrufen: die Bytes lassen sich nicht mehr holen,
// das Canvas wird beim Zeichnen verschmutzt. Der Schleier darf es nicht frei lassen. (Fremder Ursprung ohne CORS geht den Url-Weg und trifft diese Stelle nie:
// dort setzt der Schleier "Art offen" nur fuer data: und blob:; das deckt BB15.)
test('BB23 blob:-SVG widerrufen und nicht lesbar: Art offen, verdeckt, nie frei', async () => {
  const seite = await oeffne();
  await fuege(seite, { art: 'blobWiderrufen' });
  const vorb = await seite.evaluate(() => (window as any).B.vorb?.[0] ?? null);
  const { l, ms } = await warteUrteil(seite);
  await warte(3000);
  const end = await lies(seite);
  const st = await status(seite);
  log(`BB23 chromium: Vorbedingung ${JSON.stringify(vorb)}; Urteil ${l.veil || 'keins'} nach ${ms} ms, am Ende ${end?.veil}/${end?.standbild || '-'} freiOhneStandbild=${end?.frei ?? 0} freiAlle=${(end as any)?.freiAlle ?? 'fehlt'} bewegtUnklar=${st?.bewegtUnklar ?? 'fehlt'}`);
  expect.soft(vorb?.geladen, 'BB23: Vorbedingung, der Browser hat das Bild geladen').toBe(true);
  expect.soft(String(vorb?.holbar), 'BB23: Vorbedingung, die Bytes sind nicht holbar').toMatch(/^nein/);
  expect.soft(vorb?.lesbar, 'BB23: Vorbedingung, die Pixel sind nicht lesbar').toBe('nein');
  expect.soft(end?.veil, 'BB23: Endurteil').toBe('verdeckt');
  expect.soft(end?.frei ?? 0, 'BB23: Bilder, in denen frei stand ohne Standbild').toBe(0);
  expect.soft((end as any)?.freiAlle ?? Number.NaN, 'BB23: Bilder, in denen data-veil frei stand (mit oder ohne Standbild)').toBe(0);
  await abschluss(seite);
});

// BB24 (MS6): Kosten. Klassen-Hintergrund mit bewegtem GIF; nach dem Urteil 6 s warten: der eigene Wert des Schleiers (Standbild) darf der Klassen-Suche
// nie als Wechsel der Seite gelten.
test('BB24 Kosten: Klassen-Hintergrund mit Standbild, 6 s nach dem Urteil kein klasseNeu, Urteil und Standbild bleiben', async () => {
  test.setTimeout(60_000);
  const seite = await oeffne();
  // Zaehler VOR dem Einsetzen: auch ein klasseNeu direkt nach dem Tausch faellt ins Fenster.
  const kVor = await zaehl(seite, 'klasseNeu');
  await fuege(seite, { art: 'bgKlasse', datei: 'gif2.gif', quelle: 'a' });
  const { l } = await warteUrteil(seite);
  const kUrteil = await zaehl(seite, 'klasseNeu');
  const dUrteil = await zaehl(seite, 'klasseDurchgaenge');
  const vor = await lies(seite);
  await warte(6000);
  const nach = await lies(seite);
  const k1 = await zaehl(seite, 'klasseNeu');
  const d1 = await zaehl(seite, 'klasseDurchgaenge');
  log(`BB24 chromium: Urteil ${l.veil}/${l.standbild || '-'} eigen=${(vor as any)?.eigen}; klasseNeu vor dem Einsetzen ${kVor ?? 'fehlt'}, beim Urteil ${kUrteil ?? 'fehlt'}, nach 6 s ${k1 ?? 'fehlt'}; klasseDurchgaenge beim Urteil ${dUrteil ?? 'fehlt'} -> ${d1 ?? 'fehlt'}; danach ${nach?.veil}/${nach?.standbild || '-'} eigen=${(nach as any)?.eigen}`);
  expect.soft((vor as any)?.eigen, 'BB24: Vorbedingung, der Schleier hat einen eigenen Wert gesetzt (Standbild-Tausch)').toBe(true);
  expect.soft(vor?.standbild, 'BB24: Vorbedingung, Standbild-Marke gesetzt').toBe('1');
  expect.soft(kVor, 'status.klasseNeu fehlt im Status (vor dem Einsetzen)').toBeDefined();
  expect.soft(dUrteil, 'status.klasseDurchgaenge fehlt im Status').toBeDefined();
  expect.soft((d1 ?? Number.NaN) - (dUrteil ?? Number.NaN), 'BB24: Vorbedingung, status.klasseDurchgaenge: Zuwachs in 6 s (der Klassen-Sucher lief)').toBeGreaterThanOrEqual(2);
  expect.soft((k1 ?? Number.NaN) - (kVor ?? Number.NaN), 'BB24: status.klasseNeu, Zuwachs ab vor dem Einsetzen bis 6 s nach dem Urteil').toBe(0);
  expect.soft(nach?.veil, 'BB24: data-veil unveraendert').toBe(vor?.veil);
  expect.soft(nach?.standbild, 'BB24: Standbild-Marke unveraendert').toBe(vor?.standbild);
  await abschluss(seite);
});
