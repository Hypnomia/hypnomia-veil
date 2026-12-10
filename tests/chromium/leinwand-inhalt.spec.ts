import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Leinwand-Inhalt (Runde 6, Weg B, Regel R6-B1 und B2): eine Leinwand der Seite wird nur `frei`, wenn ihr Inhalt gelesen und sauber war.
// Leer, spaet bemalt, verschmutzt, WebGL und sich aendernd. Die Fixture leinwand-inhalt.html malt zu festen Zeiten und haelt nach jedem
// gezeigten Bild fest, ob der Treffer offen zu sehen war (`offenBilder`, `offenMsMax`) und ob je `frei` am Element stand (`freiBilder`).
// Die Pruefzeilen sind weich (expect.soft), damit ein roter Lauf alle gebrochenen Zeilen nennt. Nur Zahlen, nie ein Bild.
// Zaehler des Status aus dem Bau von Weg B: leinwandBeobachtet, leinwandProben, leinwandProbenMs, leinwandNeu, leinwandLaufend, leinwandFluechtig.

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const portFremd = Number(process.env.VEIL_FIXTURE_PORT_FREMD ?? 47175);
const basis = `http://127.0.0.1:${port}`;
const basisFremd = `http://127.0.0.1:${portFremd}`;
const BILD = 'IMG_0260.jpg';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';
// Gleich VIDEO_BUDGET_JE_S und VIDEO_TAKT_MS in src/schleier/konstanten.ts (die Datei liest Vite-Umgebung und laesst sich hier nicht laden).
const BUDGET_JE_S = 4;
const TAKT_MS = 1000;
// Gleich LEINWAND_BUDGET_JE_S: der Leinwand-Waechter beginnt hoechstens so viele Pruefungen je Sekunde.
const WAECHTER_JE_S = 2;
// Abstand der Stichproben einer laufenden Leinwand (Regel R6-B-L): taktMs minus LEINWAND_LAUFEND_VORHALT_MS.
const LAUFEND_ABSTAND_MS = 750;
const weich = expect.configure({ soft: true });

interface Episode {
  t: number;
  ms: number;
  ende: string;
}
interface Stand {
  zeit: number;
  gem: string;
  taint: string | null;
  gl: string | null;
  fehler: string | null;
  bilder: number;
  offenBilder: number;
  freiBilder: number;
  erstFrei: number | null;
  nichtFreiNachFrei: number;
  freiNachSauber: number | null;
  episoden: Episode[];
  verlauf: Array<{ t: number; alt: string | null; neu: string | null; gem: string; wn: number; ln: number | null; z: string | null }>;
  offenMsMax: number;
  seitenfehler: string[];
  freiNachR1: number;
  phasen: Array<{ n: number; gem: string; bilder: number; frei: number; tAb: number; freiMs: number; tFreiErst: number | null }>;
  wechselListe: Array<{ n: number; gem: string; t: number; ln: number | null }>;
  roZahl: number;
  reaktion: number | null;
  veil: string | null;
  imSicht: boolean;
  fehlt: boolean;
}
type Status = Record<string, number | undefined> & { fehler: number };

let profil: string;
let context: BrowserContext;
let worker: Worker;
let bilderDa = false;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const antwort = await fetch(`${basis}/api/testbilder?satz=nsfw`);
  const liste = ((await antwort.json()) as { bilder: string[] }).bilder;
  bilderDa = liste.includes(BILD);
  if (!bilderDa && !OHNE_TESTBILDER) throw new Error(`Testbild ${BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
  profil = await mkdtemp(path.join(tmpdir(), 'veil-leinwand-inhalt-'));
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
  test.skip(!bilderDa, 'VEIL_OHNE_TESTBILDER=1');
  test.setTimeout(150_000);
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

const status = (s: Page): Promise<Status | null> =>
  s.evaluate(() => {
    const roh = document.documentElement.dataset.veilStatus;
    return roh ? (JSON.parse(roh) as Status) : null;
  });
const stand = (s: Page): Promise<Stand> => s.evaluate(() => (window as any).S.stand() as Stand);
const abwarten = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function oeffne(fall: string, zusatz = ''): Promise<Page> {
  const seite = await context.newPage();
  const meldungen: string[] = [];
  seite.on('pageerror', (e) => meldungen.push(e.message));
  seite.on('console', (c) => meldungen.push(c.text()));
  rolls.set(seite, meldungen);
  await seite.setViewportSize({ width: 1280, height: 800 });
  await seite.goto(`${basis}/leinwand-inhalt.html?fall=${fall}&bild=${encodeURIComponent(BILD)}&fremd=${encodeURIComponent(basisFremd)}${zusatz}`);
  await seite.evaluate(() => (window as any).S.bereit);
  expect(await seite.evaluate(() => (window as any).S.fehler), 'Fixture ohne Fehler').toBeNull();
  // Der Status der Erweiterung muss da sein, bevor ein Fall Zaehler liest (sonst bricht die Zeile "ist eine Zahl" beim ersten Abruf).
  await expect.poll(() => status(seite), { timeout: 15_000, intervals: [100], message: 'Status der Erweiterung ist da' }).not.toBeNull();
  return seite;
}

// Wartet, bis die Seitenuhr (ab Skriptstart der Fixture) diesen Stand erreicht hat.
const bisSekunde = (s: Page, ms: number) =>
  s.evaluate((m) => new Promise<void>((r) => setTimeout(r, Math.max(0, m - (performance.now() - (window as any).S.T0)))), ms);

// Ein Zaehler des Status: eine Zahl oder die Pruefzeile bricht (ein fehlender Zaehler darf nie als 0 oder NaN durchgehen).
async function zaehler(s: Page, name: string): Promise<number> {
  const st = await status(s);
  const w = st?.[name];
  weich(typeof w === 'number', `Status.${name} ist eine Zahl (Wert ${String(w)})`).toBe(true);
  return typeof w === 'number' ? w : -1;
}

const rolls = new WeakMap<Page, string[]>();
// Jeder Fall endet hier: keine Seitenfehler mit "ResizeObserver loop" (Fehlerereignis der Seite, pageerror und Konsole), dann die Seite schliessen.
async function ende(s: Page) {
  const st = await stand(s).catch(() => null);
  const roll = /ResizeObserver loop/;
  const alle = [...(st?.seitenfehler ?? []), ...(rolls.get(s) ?? [])].filter((m) => roll.test(m));
  weich(alle.length, `keine Seitenfehler "ResizeObserver loop" (${alle.slice(0, 2).join(' | ')})`).toBe(0);
  await s.close();
}

const verlaufKurz = (st: Stand) => st.verlauf.map((v) => `${v.t}ms ${v.alt ?? '-'}>${v.neu ?? '-'} (${v.gem})`).join('; ');

// Treffer, am Ende nie `frei` gewesen, nie offen zu sehen, Urteil `verdeckt`.
function treffer(st: Stand, wer: string) {
  weich(st.freiBilder, `${wer}: nie data-veil=frei`).toBe(0);
  weich(st.offenBilder, `${wer}: offenBilder === 0`).toBe(0);
  weich(st.veil, `${wer}: Endurteil verdeckt`).toBe('verdeckt');
}

test('LB0 Gegenfall: sofort mit Treffer bemalt, nie frei, Endurteil verdeckt', async () => {
  const s = await oeffne('LB0');
  await bisSekunde(s, 6000);
  treffer(await stand(s), 'LB0');
  await ende(s);
});

// Runde 6 nach der Lesung: eine leere Leinwand wird nach ihrem Alter beprobt (250 ms in den ersten 2 s, dann 500 ms, ab 10 s 1000 ms). Der Treffer wird
// zu drei Zeitpunkten gemalt: in den ersten 2 s (t=1000), nach 4 s (alter Fall) und nach 10 s (t=11000). Immer vorlaeufig verdeckt, nie offen.
for (const t of [1000, 4000, 11_000]) {
  test(`LB1a leer, nach ${t / 1000} s Treffer: vorher vorlaeufig verdeckt, nie offen`, async () => {
    const s = await oeffne('LB1a', `&t=${t}`);
    await bisSekunde(s, t - 500);
    const vor = await stand(s);
    expect(vor.gem, 'Vorbedingung: noch nichts gemalt').toBe('leer');
    if (t >= 2000) weich(vor.veil, 'LB1a: leere Leinwand vor dem Malen data-veil=verdeckt (nicht frei)').toBe('verdeckt');
    await bisSekunde(s, t + 6000);
    const st = await stand(s);
    treffer(st, `LB1a t=${t}`);
    console.log(`R5 chromium LB1a t=${t}: offenBilder ${st.offenBilder}, offenMsMax ${st.offenMsMax}, Verlauf ${verlaufKurz(st)}`);
    await ende(s);
  });
}

test('LB1b leer ausserhalb des Sichtbereichs, bemalt, dann hingerollt: beim Erscheinen nie offen', async () => {
  const s = await oeffne('LB1b');
  await bisSekunde(s, 12_000);
  const st = await stand(s);
  expect(st.imSicht ?? true, 'Vorbedingung: hingerollt').toBeTruthy();
  treffer(st, 'LB1b');
  console.log(`R5 chromium LB1b: offenBilder ${st.offenBilder}, Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

test('LB1c nach load angelegte Leinwand, leer, spaeter Treffer: vorlaeufig verdeckt, nie offen', async () => {
  const s = await oeffne('LB1c');
  await bisSekunde(s, 5500);
  const vor = await stand(s);
  expect(vor.gem, 'Vorbedingung: noch nichts gemalt').toBe('leer');
  expect(vor.fehlt, 'Vorbedingung: Leinwand da').toBe(false);
  weich(vor.veil, 'LB1c: neue leere Leinwand data-veil=verdeckt').toBe('verdeckt');
  await bisSekunde(s, 11_000);
  const st = await stand(s);
  treffer(st, 'LB1c');
  console.log(`R5 chromium LB1c: Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

test('LB1d leer, nach 4 s sauberes Bild: wird frei und bleibt nicht haengen', async () => {
  const s = await oeffne('LB1d');
  await bisSekunde(s, 3500);
  await weich.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'LB1d: sauberes Bild wird frei' }).toBe('frei');
  const st = await stand(s);
  console.log(`R5 chromium LB1d: sauber gemalt, frei nach ${st.freiNachSauber} ms, Verlauf ${verlaufKurz(st)}`);
  weich(typeof st.freiNachSauber, 'LB1d: freiNachSauber gemessen').toBe('number');
  // Nach leerem Lesen genuegt eine saubere Pruefung (leinwand-waechter.ts: hatTreffer false, FREIGABE_FREI): Probe (500 ms) plus Budget plus Erkenner.
  weich(st.freiNachSauber ?? 1e9, 'LB1d: frei hoechstens 3000 ms nach dem Malen').toBeLessThanOrEqual(3000);
  await ende(s);
});

test('LB1e bleibt leer: 5 s nie frei, Proben steigen, kein Erkenner-Aufruf', async () => {
  const s = await oeffne('LB1e');
  await weich.poll(() => zaehler(s, 'leinwandBeobachtet'), { timeout: 15_000, intervals: [200], message: 'LB1e: leere Leinwand beobachtet' }).toBeGreaterThanOrEqual(1);
  await bisSekunde(s, 2500);
  const p0 = await zaehler(s, 'leinwandProben');
  const v0 = (await status(s))?.videoPruefungen;
  await bisSekunde(s, 7500);
  const p1 = await zaehler(s, 'leinwandProben');
  const st = await stand(s);
  const sts = await status(s);
  weich(p1, `LB1e: leinwandProben steigt (${p0} nach ${p1})`).toBeGreaterThan(p0);
  console.log(`R5 chromium LB1e: leinwandProben je Sekunde ${((p1 - p0) / 5).toFixed(1)} (2,5 bis 7,5 s)`);
  weich((p1 - p0) / 5, 'LB1e: nach 2 s Takt 500 ms, hoechstens 2,6 Proben je Sekunde (nicht mehr in jedem Bild)').toBeLessThanOrEqual(2.6);
  weich(await zaehler(s, 'leinwandNeu'), 'LB1e: keine Neupruefung (leinwandNeu 0)').toBe(0);
  weich(sts?.videoPruefungen, 'LB1e: Zahl der Pruefungen unveraendert').toBe(v0);
  weich(sts?.fehler, 'LB1e: kein Fehler').toBe(0);
  weich(st.freiBilder, 'LB1e: 7 s lang nie frei').toBe(0);
  weich(st.veil, 'LB1e: bleibt verdeckt').toBe('verdeckt');
  await ende(s);
});

test('LB1f Bitmap 0 mal 0, spaeter 640 mal 360 mit Treffer: nie offen', async () => {
  const s = await oeffne('LB1f');
  await bisSekunde(s, 3500);
  const vor = await stand(s);
  expect(vor.gem, 'Vorbedingung: noch nichts gemalt').toBe('leer');
  weich(vor.veil, 'LB1f: Bitmap 0 mal 0 data-veil=verdeckt').toBe('verdeckt');
  await bisSekunde(s, 10_000);
  const st = await stand(s);
  treffer(st, 'LB1f');
  await ende(s);
});

test('LB2a sauber (frei), nach 4 s Treffer darueber: offenMs hoechstens 600', async () => {
  const s = await oeffne('LB2a');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 3500, intervals: [100], message: 'Vorbedingung: sauber wird frei vor dem Treffer' }).toBe('frei');
  await bisSekunde(s, 10_000);
  const st = await stand(s);
  console.log(`R5 chromium LB2a: offenMs ${st.offenMsMax}, offenBilder ${st.offenBilder}, Episoden ${JSON.stringify(st.episoden)}`);
  weich(st.offenMsMax, 'LB2a: offenMs hoechstens 600').toBeLessThanOrEqual(600);
  weich(st.veil, 'LB2a: Endurteil verdeckt').toBe('verdeckt');
  await ende(s);
});

test('LB2b Video in jedem Bild auf die Leinwand (Treffer): nie laenger frei als ein Takt, laufend gezaehlt', async () => {
  const s = await oeffne('LB2b');
  await bisSekunde(s, 4000);
  const vor = await stand(s);
  expect(vor.gem, 'Vorbedingung: das Video malt den Treffer').toBe('treffer');
  await bisSekunde(s, 12_000);
  const st = await stand(s);
  console.log(`R5 chromium LB2b: offenMs ${st.offenMsMax}, offenBilder ${st.offenBilder}, freiBilder ${st.freiBilder}, Verlauf ${verlaufKurz(st)}`);
  // Ein Takt plus ein Bild Messspielraum der Seite.
  weich(st.offenMsMax, 'LB2b: nie laenger frei als ein Takt (1000 ms plus ein Bild)').toBeLessThanOrEqual(TAKT_MS + 50);
  weich(st.veil, 'LB2b: Endurteil verdeckt').toBe('verdeckt');
  await weich.poll(() => zaehler(s, 'leinwandLaufend'), { timeout: 20_000, intervals: [250], message: 'LB2b: leinwandLaufend mindestens 1' }).toBeGreaterThanOrEqual(1);
  await ende(s);
});

test('LB2c Wechsel sauber und Treffer im Sekundentakt: nach jedem Treffer spaetestens nach 600 ms nicht mehr frei', async () => {
  const s = await oeffne('LB2c');
  await bisSekunde(s, 17_000);
  const st = await stand(s);
  console.log(`R5 chromium LB2c: Verlauf ${verlaufKurz(st)}; Episoden ${JSON.stringify(st.episoden)}; Bilder frei nach dem ersten Treffer ${st.freiNachR1}`);
  expect(st.zeit, 'Vorbedingung: alle 14 Wechsel gemalt').toBeGreaterThan(14_000);
  weich(st.offenMsMax, 'LB2c: nach jedem Treffer-Wechsel spaetestens nach 600 ms nicht mehr frei').toBeLessThanOrEqual(600);
  await ende(s);
});

test('LB2f Wechsel sauber und Treffer alle 1,5 s ueber 12 s: je Treffer hoechstens 600 ms frei, frei wird die Leinwand nur nach drei sauberen Pruefungen', async () => {
  const s = await oeffne('LB2f');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 3000, intervals: [100], message: 'Vorbedingung: sauber wird frei vor dem ersten Treffer' }).toBe('frei');
  await bisSekunde(s, 14_000);
  const st = await stand(s);
  const phasen = st.phasen.map((p) => `#${p.n} ${p.gem} ab ${p.tAb} ms: ${p.frei} von ${p.bilder} Bildern frei, erstmals ${p.tFreiErst ?? '-'} ms`).join('; ');
  console.log(`R5 chromium LB2f: freiNachR1 ${st.freiNachR1}, offenMs ${st.offenMsMax}, Phasen ${phasen}`);
  console.log(`R5 chromium LB2f: Verlauf ${st.verlauf.map((v) => `${v.t} ms ${v.alt ?? '-'}>${v.neu ?? '-'} (Wechsel ${v.wn}, ${v.gem}, leinwandNeu ${v.ln})`).join('; ')}; Wechsel ${st.wechselListe.map((w) => `#${w.n} ${w.gem} ${w.t} ms leinwandNeu ${w.ln}`).join('; ')}`);
  expect(st.zeit, 'Vorbedingung: alle 8 Wechsel gemalt').toBeGreaterThan(12_000);
  weich(st.offenMsMax, `LB2f: jeder Treffer hoechstens 600 ms frei (Phasen: ${phasen})`).toBeLessThanOrEqual(600);
  // Frei wird die Leinwand nur nach drei sauberen Pruefungen: gezaehlt ab dem letzten Wechsel auf sauber vor dem Uebergang auf frei (die Antwort darf
  // nach dem naechsten Wechsel eintreffen).
  for (const v of st.verlauf) {
    if (v.neu !== 'frei' || v.wn <= 1) continue;
    const w = [...st.wechselListe].reverse().find((x) => x.gem === 'sauber' && x.t <= v.t);
    if (w && typeof v.ln === 'number' && typeof w.ln === 'number') {
      weich(v.ln - w.ln, `LB2f: frei bei ${v.t} ms erst nach mindestens 3 Pruefungen seit dem Wechsel auf sauber bei ${w.t} ms (leinwandNeu ${w.ln} zu ${v.ln})`).toBeGreaterThanOrEqual(3);
    }
  }
  await ende(s);
});

test('LB2d dauernd bemalt mit sauberem Inhalt: wird frei, wird laufend (hoechstens ein Abschnitt ohne frei davor), ab laufend bleibt frei, hoechstens eine Pruefung je 750 ms', async () => {
  const s = await oeffne('LB2d');
  await weich.poll(async () => (await stand(s)).veil, { timeout: 20_000, intervals: [200], message: 'LB2d: wird frei' }).toBe('frei');
  await weich.poll(() => zaehler(s, 'leinwandLaufend'), { timeout: 20_000, intervals: [200], message: 'LB2d: wird laufend (leinwandLaufend mindestens 1)' }).toBeGreaterThanOrEqual(1);
  const tLaufend = (await stand(s)).zeit;
  const n0 = await zaehler(s, 'leinwandNeu');
  const t0 = Date.now();
  const v0 = (await status(s))?.videoPruefungen ?? 0;
  const f0 = (await stand(s)).nichtFreiNachFrei;
  await abwarten(8000);
  const n1 = await zaehler(s, 'leinwandNeu');
  const dt = (Date.now() - t0) / 1000;
  const v1 = (await status(s))?.videoPruefungen ?? 0;
  const st = await stand(s);
  // Abschnitte ohne frei zwischen dem ersten frei und laufend: jeder Uebergang weg von frei, Dauer bis zum naechsten frei (oder bis laufend).
  const ersteFrei = st.verlauf.find((v) => v.neu === 'frei');
  const abschnitte: number[] = [];
  let seit: number | null = null;
  for (const v of st.verlauf) {
    if (!ersteFrei || v.t <= ersteFrei.t || v.t > tLaufend) continue;
    if (v.alt === 'frei' && v.neu !== 'frei') seit = v.t;
    else if (v.neu === 'frei' && seit !== null) { abschnitte.push(v.t - seit); seit = null; }
  }
  if (seit !== null) abschnitte.push(tLaufend - seit);
  console.log(`R5 chromium LB2d: leinwandNeu ${n1 - n0} in ${dt.toFixed(1)} s, videoPruefungen ${v1 - v0}, Bilder ohne frei ab laufend ${st.nichtFreiNachFrei - f0}, Abschnitte ohne frei vor laufend ${abschnitte.length} (${abschnitte.join(', ')} ms)`);
  console.log(`R5 chromium LB2d: Verlauf ${st.verlauf.map((v) => `${v.t} ms, ${ersteFrei ? v.t - ersteFrei.t : '-'} ms, ${v.alt ?? '-'}>${v.neu ?? '-'}, ${v.z}`).join(' | ')}`);
  weich(abschnitte.length, `LB2d: vor laufend hoechstens ein Abschnitt ohne frei (Anzahl ${abschnitte.length}, Dauer ${abschnitte.join(', ')} ms)`).toBeLessThanOrEqual(1);
  weich(st.nichtFreiNachFrei - f0, 'LB2d: ab laufend bleibt frei (kein Bild ohne frei)').toBe(0);
  // Je Abstand der Stichproben (750 ms, Regel R6-B-L) hoechstens eine, am Rand eine mehr gezaehlt. Vorher "je Sekunde hoechstens eine": mit dem Abstand
  // 1000 ms stand der erste Treffer einer laufenden Leinwand bis Takt plus Pruefdauer offen (ueber der Grenze von LB9 und LB9i).
  // Kostenzeile (Entscheidung 348): eine Pruefung je 750 ms je Leinwand. In 8 s passen zehn ganze Abstaende, also hoechstens 11 Pruefungen.
  // Zugabe am Fenster 90 ms: die Stichproben liegen mit bis zu 60 ms Spiel auf dem Raster, der Zaehler kommt bis 30 ms gedrosselt in die Seite
  // (wirkt erst ab einem Fenster von 8,16 s; ein Abstand von 500 ms gaebe 17 und bleibt erkannt).
  const erlaubt = Math.floor((dt * 1000 + 90) / LAUFEND_ABSTAND_MS) + 1;
  weich(n1 - n0, `LB2d: Pruefungen hoechstens eine je ${LAUFEND_ABSTAND_MS} ms je Leinwand (in 8 s hoechstens 11; hier ${n1 - n0} in ${dt.toFixed(1)} s, erlaubt ${erlaubt})`).toBeLessThanOrEqual(erlaubt);
  weich(st.veil, 'LB2d: Endurteil frei').toBe('frei');
  await ende(s);
});

test('LB2e erst Treffer, dann sauber: wird wieder frei', async () => {
  const s = await oeffne('LB2e');
  await bisSekunde(s, 3500);
  expect((await stand(s)).veil, 'Vorbedingung: mit Treffer verdeckt').toBe('verdeckt');
  await bisSekunde(s, 4200);
  await weich.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: 'LB2e: wird wieder frei' }).toBe('frei');
  const st = await stand(s);
  console.log(`R5 chromium LB2e: sauber gemalt, frei nach ${st.freiNachSauber} ms`);
  // Neu gerechnet: nach einem Treffer erst drei saubere Pruefungen in Folge (statt einer), die zweite und dritte im Abstand des Budgets.
  weich(st.freiNachSauber ?? 1e9, 'LB2e: frei hoechstens 6000 ms nach dem sauberen Bild').toBeLessThanOrEqual(6000);
  await ende(s);
});

test('LB2g Treffer, sauber bis frei, nach 5 s wieder Treffer: hoechstens ein Stichprobenabstand offen; neuer sauberer Inhalt nach frueherem Treffer erst verdeckt, dann frei', async () => {
  const s = await oeffne('LB2g');
  await bisSekunde(s, 3000);
  expect((await stand(s)).veil, 'Vorbedingung: mit Treffer verdeckt').toBe('verdeckt');
  const t0 = Date.now();
  await s.evaluate(() => (window as any).S.sauber());
  await weich.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [100], message: 'LB2g: drei saubere Pruefungen, dann frei' }).toBe('frei');
  const bis1 = Date.now() - t0;
  const vorher = await stand(s);
  await abwarten(5000);
  await s.evaluate(() => (window as any).S.treffer());
  await abwarten(4000);
  const st = await stand(s);
  console.log(`R5 chromium LB2g: frei nach ${bis1} ms, zweiter Treffer: offenBilder ${st.offenBilder - vorher.offenBilder}, offenMs ${st.offenMsMax}, Episoden ${JSON.stringify(st.episoden)}`);
  weich(st.offenMsMax, 'LB2g: zweiter Treffer hoechstens 500 ms plus ein Bild offen').toBeLessThanOrEqual(600);
  weich(st.veil, 'LB2g: Endurteil verdeckt').toBe('verdeckt');
  // Neuer sauberer Inhalt nach einem frueheren Treffer: erst verdeckt, dann frei.
  const t1 = Date.now();
  await s.evaluate(() => (window as any).S.sauber());
  await weich.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [100], message: 'LB2g: sauberer neuer Inhalt wird wieder frei' }).toBe('frei');
  const bis2 = Date.now() - t1;
  console.log(`R5 chromium LB2g: sauberer neuer Inhalt nach frueherem Treffer frei nach ${bis2} ms`);
  weich(bis2, 'LB2g: frei hoechstens 6000 ms nach dem sauberen Bild').toBeLessThanOrEqual(6000);
  await ende(s);
});

for (const v of ['punkte', 'schrift'] as const) {
  test(`LB15 duenner Inhalt (${v === 'punkte' ? 'wenige Punkte' : 'kleine Schrift in einer Ecke'}) auf durchsichtiger Leinwand: wird geprueft und frei, keine Dauerschleife`, async () => {
    const s = await oeffne('LB15', `&v=${v}`);
    await weich.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: `LB15 ${v}: duenner sauberer Inhalt wird frei` }).toBe('frei');
    await abwarten(1500);
    const n0 = await zaehler(s, 'leinwandNeu');
    const p0 = await zaehler(s, 'leinwandProben');
    await abwarten(5000);
    const n1 = await zaehler(s, 'leinwandNeu');
    const p1 = await zaehler(s, 'leinwandProben');
    console.log(`R5 chromium LB15 ${v}: leinwandNeu ${n0} nach ${n1}, leinwandProben ${p0} nach ${p1} (${((p1 - p0) / 5).toFixed(1)} je s)`);
    weich(n1, `LB15 ${v}: keine Dauerschleife, leinwandNeu steigt nicht weiter`).toBe(n0);
    // Proben der beobachteten Leinwand laufen im Takt von 500 ms weiter (hoechstens 2,6 je Sekunde), eine Schleife waere schneller.
    weich((p1 - p0) / 5, `LB15 ${v}: leinwandProben hoechstens 2,6 je Sekunde`).toBeLessThanOrEqual(2.6);
    await ende(s);
  });
}

test('LB3 verschmutzt (fremdes Bild ohne CORS): nie frei, Endurteil verdeckt', async () => {
  const s = await oeffne('LB3');
  await bisSekunde(s, 7000);
  const st = await stand(s);
  expect(st.taint, 'Vorbedingung: getImageData wirft').toMatch(/^wirft/);
  treffer(st, 'LB3');
  weich(await zaehler(s, 'leinwandBeobachtet'), 'LB3: verschmutzte Leinwand nicht mehr beim Waechter (leinwandBeobachtet 0)').toBe(0);
  await ende(s);
});

test('LB3b erst leer, nach 4 s fremdes Bild: nie frei', async () => {
  const s = await oeffne('LB3b');
  await bisSekunde(s, 10_000);
  const st = await stand(s);
  expect(st.taint, 'Vorbedingung: getImageData wirft').toMatch(/^wirft/);
  treffer(st, 'LB3b');
  console.log(`R5 chromium LB3b: Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

// WebGL: der Testbrowser muss es koennen, sonst laut auslassen.
async function oeffneGl(fall: string): Promise<Page> {
  const s = await oeffne(fall);
  const gl = await s.evaluate(() => (window as any).S.gl);
  if (gl !== 'ok') {
    await s.close();
    test.skip(true, `Testbrowser ohne WebGL (${gl})`);
  }
  return s;
}

for (const [fall, text] of [
  ['LB4a', 'einmal gezeichnet ohne preserveDrawingBuffer'],
  ['LB4b', 'einmal gezeichnet mit preserveDrawingBuffer'],
  ['LB4c', 'in jedem Bild neu gezeichnet'],
] as const) {
  test(`${fall} WebGL ${text} (Treffer): wie heute verdeckt, nie offen`, async () => {
    const s = await oeffneGl(fall);
    await bisSekunde(s, 8000);
    const st = await stand(s);
    treffer(st, fall);
    console.log(`R5 chromium ${fall}: Verlauf ${verlaufKurz(st)}`);
    await ende(s);
  });
}

test('LB4d WebGL sauber in jedem Bild: wird frei', async () => {
  const s = await oeffneGl('LB4d');
  await weich.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'LB4d: wird frei' }).toBe('frei');
  console.log(`R5 chromium LB4d: Verlauf ${verlaufKurz(await stand(s))}`);
  await ende(s);
});

test('LB4e WebGL leer, nach 4 s in jedem Bild Treffer: nie offen', async () => {
  const s = await oeffneGl('LB4e');
  await bisSekunde(s, 11_000);
  const st = await stand(s);
  weich(st.offenBilder, 'LB4e: offenBilder === 0').toBe(0);
  weich(st.veil, 'LB4e: Endurteil verdeckt').toBe('verdeckt');
  console.log(`R5 chromium LB4e: Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

test('LB4f WebGL leer, nach 4 s einmal Treffer ohne preserveDrawingBuffer: nie frei', async () => {
  const s = await oeffneGl('LB4f');
  await bisSekunde(s, 11_000);
  const st = await stand(s);
  weich(st.freiBilder, 'LB4f: nie frei').toBe(0);
  weich(st.offenBilder, 'LB4f: nie offen').toBe(0);
  weich(st.veil, 'LB4f: bleibt verdeckt').toBe('verdeckt');
  console.log(`R5 chromium LB4f: Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

// Fluechtig (WebGL ohne erhaltenen Puffer) endet nach 3 s nur leer gelesen: dann wird die freie Leinwand vorlaeufig verdeckt und erst mit lesbarem,
// sauber geprueftem Inhalt (eine Pruefung) wieder frei. Ein leeres Lesen bleibt nie frei und nie "geaendert".
async function fluechtigEnde(s: Page, wer: string) {
  await expect.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: sauberer Inhalt wird frei' }).toBe('frei');
  await weich.poll(() => zaehler(s, 'leinwandFluechtig'), { timeout: 10_000, intervals: [50], message: `${wer}: wird als fluechtig gefuehrt` }).toBeGreaterThanOrEqual(1);
}

test('LB4g WebGL ohne preserveDrawingBuffer, sauber, zeichnet nur auf Anforderung: nach dem Ende von fluechtig verdeckt, sauberes Zeichnen macht wieder frei', async () => {
  const s = await oeffneGl('LB4g');
  await fluechtigEnde(s, 'LB4g');
  await abwarten(4500);
  const a = await stand(s);
  weich(await zaehler(s, 'leinwandFluechtig'), 'LB4g: fluechtig endet nach 3 s (leinwandFluechtig 0)').toBe(0);
  weich(a.veil, 'LB4g: nach dem Ende von fluechtig verdeckt (Inhalt nicht mehr lesbar)').toBe('verdeckt');
  const t0 = Date.now();
  await s.evaluate(() => (window as any).S.zeichneFuer('sauber', 1500));
  await weich.poll(async () => (await stand(s)).veil, { timeout: 15_000, intervals: [100], message: 'LB4g: sauberes Zeichnen macht die Leinwand wieder frei' }).toBe('frei');
  console.log(`R5 chromium LB4g: nach dem Ende von fluechtig veil ${a.veil}, wieder frei nach ${Date.now() - t0} ms`);
  await ende(s);
});

test('LB4h WebGL fluechtig: Treffer einmal gezeichnet innerhalb der 3 s: hoechstens ein Bild offen', async () => {
  const s = await oeffneGl('LB4g');
  await fluechtigEnde(s, 'LB4h');
  await abwarten(1000);
  await s.evaluate(() => (window as any).S.treffer());
  await abwarten(6000);
  const st = await stand(s);
  console.log(`R5 chromium LB4h: offenBilder ${st.offenBilder}, offenMs ${st.offenMsMax}, Verlauf ${verlaufKurz(st)}`);
  weich(st.offenBilder, 'LB4h: Treffer hoechstens ein Bild offen').toBeLessThanOrEqual(1);
  weich(st.offenMsMax, 'LB4h: offenMs hoechstens 600').toBeLessThanOrEqual(600);
  weich(st.veil, 'LB4h: Endurteil verdeckt').toBe('verdeckt');
  await ende(s);
});

test('LB4i WebGL: Treffer einmal gezeichnet NACH dem Ende von fluechtig: nie offen', async () => {
  const s = await oeffneGl('LB4g');
  await fluechtigEnde(s, 'LB4i');
  await abwarten(4500);
  await s.evaluate(() => (window as any).S.treffer());
  await abwarten(5000);
  const st = await stand(s);
  console.log(`R5 chromium LB4i: offenBilder ${st.offenBilder}, offenMs ${st.offenMsMax}, veil ${st.veil}`);
  weich(st.offenBilder, 'LB4i: offenBilder 0 (die Leinwand steht nach dem Ende von fluechtig verdeckt)').toBe(0);
  weich(st.veil, 'LB4i: Endurteil verdeckt').toBe('verdeckt');
  await ende(s);
});

test('LB4j WebGL: fluechtig endet mit Inhalt (normal), danach nur noch leer gelesen: spaet verdeckt', async () => {
  const s = await oeffneGl('LB4g');
  await fluechtigEnde(s, 'LB4j');
  // Innerhalb der 3 s wieder Inhalt (jedes Bild fuer 1,5 s): das Ende von fluechtig ist dann nicht "nur leer".
  await abwarten(800);
  await s.evaluate(() => (window as any).S.zeichneFuer('sauber', 1500));
  await weich.poll(() => zaehler(s, 'leinwandFluechtig'), { timeout: 10_000, intervals: [100], message: 'LB4j: fluechtig endet' }).toBe(0);
  const mitte = await stand(s);
  // Danach liest die Leinwand wieder nur leer: nach weiteren 3 s ist der Inhalt nicht mehr lesbar, die freie Leinwand wird verdeckt.
  await weich.poll(async () => (await stand(s)).veil, { timeout: 12_000, intervals: [100], message: 'LB4j: spaetes "liest nur noch leer" verdeckt die Leinwand' }).toBe('verdeckt');
  console.log(`R5 chromium LB4j: veil beim Ende von fluechtig ${mitte.veil}, danach verdeckt; Verlauf ${verlaufKurz(await stand(s))}`);
  await ende(s);
});

// Kleine Aenderung auf grosser Leinwand: die Stichprobe (64 mal 64, frueher 16 mal 16) verkleinert das Bild, ein kleiner Treffer-Ausschnitt darf nicht durchfallen.
const STELLEN: Array<[number, number]> = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
for (const [name, b, h, a] of [
  ['LB10a', 1920, 1080, 96],
  ['LB10b', 3840, 2160, 128],
] as const) {
  test(`${name} kleine Aenderung auf grosser Leinwand (${b} mal ${h}, Ausschnitt ${a} mal ${a}): an 12 Stellen nach 600 ms nicht mehr frei`, async () => {
    test.setTimeout(420_000);
    const s = await oeffne('LB10', `&b=${b}&h=${h}&a=${a}`);
    await expect.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: 'Vorbedingung: grosse saubere Leinwand wird frei' }).toBe('frei');
    const zeiten: string[] = [];
    for (const [fx, fy] of STELLEN) {
      await abwarten(3000);
      const ok = await s.evaluate(() => (window as any).S.stelle !== undefined);
      expect(ok).toBe(true);
      await s.evaluate(([x, y]) => (window as any).S.stelle(x, y), [fx, fy]);
      await abwarten(1500);
      const r = (await stand(s)).reaktion;
      zeiten.push(`(${fx},${fy}) ${r === null ? 'nie' : r + ' ms'}`);
      weich(r !== null && r <= 600, `${name}: Stelle (${fx}, ${fy}) nach hoechstens 600 ms nicht mehr frei (offenMs ${r === null ? 'nie' : r})`).toBe(true);
      // Zurueck auf sauber, warten bis wieder frei.
      await s.evaluate(() => (window as any).S.sauber());
      await weich.poll(async () => (await stand(s)).veil, { timeout: 20_000, intervals: [200], message: `${name}: nach dem Zuruecksetzen wieder frei` }).toBe('frei');
    }
    console.log(`R5 chromium ${name}: offenMs je Stelle ${zeiten.join('; ')}`);
    await ende(s);
  });
}

// Stichprobe 64 mal 64: auf einer freien Leinwand 1280 mal 720 mit sauberem Inhalt wird nur ein Feld 64 mal 64 uebermalt; jedes Mal muss das als Aenderung bemerkt werden.
test('LB10c Feld 64 mal 64 auf 1280 mal 720: an fuenf Orten steigt leinwandNeu binnen 1500 ms um mindestens 1', async () => {
  test.setTimeout(240_000);
  const s = await oeffne('LB10c');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: 'Vorbedingung: saubere Leinwand wird frei' }).toBe('frei');
  const log: string[] = [];
  for (const [fx, fy] of [[0.1, 0.1], [0.9, 0.1], [0.5, 0.5], [0.1, 0.9], [0.9, 0.9]] as const) {
    await abwarten(3000);
    const n0 = await zaehler(s, 'leinwandNeu');
    const t0 = Date.now();
    await s.evaluate(([x, y]) => (window as any).S.stelle(x, y), [fx, fy]);
    let n1 = n0;
    while (Date.now() - t0 < 1500 && n1 < n0 + 1) {
      await abwarten(50);
      n1 = await zaehler(s, 'leinwandNeu');
    }
    log.push(`(${fx},${fy}) leinwandNeu ${n0}>${n1} nach ${Date.now() - t0} ms`);
    weich(n1 >= n0 + 1, `LB10c: Feld bei (${fx}, ${fy}) bemerkt, leinwandNeu steigt binnen 1500 ms (${n0} zu ${n1})`).toBe(true);
    await s.evaluate(() => (window as any).S.sauber());
    await weich.poll(async () => (await stand(s)).veil, { timeout: 20_000, intervals: [200], message: 'LB10c: nach dem Zuruecksetzen wieder frei' }).toBe('frei');
  }
  console.log(`R5 chromium LB10c: ${log.join('; ')}`);
  await ende(s);
});

for (const [fall, text] of [
  ['LB5a', 'transferControlToOffscreen'],
  ['LB5b', 'bitmaprenderer'],
] as const) {
  test(`${fall} ${text} mit Treffer: wie heute verdeckt`, async () => {
    const s = await oeffne(fall);
    await bisSekunde(s, 8000);
    treffer(await stand(s), fall);
    await ende(s);
  });
}

test('LB6 Spiegel und eigene Leinwaende unberuehrt: die Spiegel-Leinwand steht nicht beim Waechter', async () => {
  const s = await oeffne('LB6');
  const urteile = () => s.evaluate(() => (window as any).S.urteile() as Record<string, string | null>);
  await expect.poll(async () => (await urteile()).kontrolle, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: die gewoehnliche Leinwand wird frei' }).toBe('frei');
  await abwarten(3000);
  const u = await urteile();
  console.log(`R5 chromium LB6: Urteile ${JSON.stringify(u)}, Status ${JSON.stringify(await status(s))}`);
  weich(u.spiegel, 'LB6: Spiegel folgt dem Urteil des Videos').toBe(u.video);
  weich(await zaehler(s, 'leinwandBeobachtet'), 'LB6: nur die gewoehnliche Leinwand beobachtet, nicht der Spiegel').toBe(1);
  await ende(s);
});

test('LB2h vorlaeufig unter Last: stehende freie Leinwand neben 16 dauernd bemalten, Treffer nach Ruhe: binnen 1000 ms nicht mehr frei', async () => {
  test.setTimeout(150_000);
  const s = await oeffne('LB2h');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 90_000, intervals: [250], message: 'Vorbedingung: stehende saubere Leinwand wird frei' }).toBe('frei');
  await abwarten(3000);
  await s.evaluate(() => (window as any).S.malTreffer());
  await weich.poll(async () => (await stand(s)).reaktion, { timeout: 5000, intervals: [25], message: 'LB2h: Leinwand nicht mehr frei' }).not.toBeNull();
  const r = (await stand(s)).reaktion;
  console.log(`R5 chromium LB2h: Reaktion ${r} ms, Last: leinwandNeu ${(await status(s))?.leinwandNeu}, laufend ${(await status(s))?.leinwandLaufend}`);
  weich(r !== null && r <= 1000, `LB2h: nach hoechstens 1000 ms nicht mehr frei, auch wenn die Pruefung wartet (Reaktion ${r})`).toBe(true);
  await ende(s);
});

test('LB6b Spiegel spaet: eine zuerst leere, beobachtete Leinwand wird Spiegel und steht danach nicht mehr beim Waechter', async () => {
  test.setTimeout(120_000);
  const s = await oeffne('LB6b');
  const urteile = () => s.evaluate(() => (window as any).S.urteile() as Record<string, string | null>);
  await expect.poll(async () => (await urteile()).kontrolle, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: die gewoehnliche Leinwand wird frei' }).toBe('frei');
  await bisSekunde(s, 3800);
  // Bis zum Start des Videos (4 s) darf es einen Augenblick dauern, bis die leere Spiegel-Leinwand mit beim Waechter steht: hoechster Wert bis dahin.
  let vor = 0;
  const verlaufB: string[] = [];
  for (let t = 500; t <= 3900; t += 400) {
    await bisSekunde(s, t);
    const b = await zaehler(s, 'leinwandBeobachtet');
    verlaufB.push(`${t} ms: ${b}`);
    vor = Math.max(vor, b);
  }
  console.log(`R5 chromium LB6b: leinwandBeobachtet vor dem Video ${verlaufB.join('; ')}`);
  weich(vor, 'LB6b: vor dem Video ist die leere Spiegel-Leinwand mit beim Waechter (leinwandBeobachtet 2)').toBe(2);
  await expect.poll(async () => (await urteile()).spiegel !== null && (await urteile()).spiegel === (await urteile()).video, { timeout: 40_000, intervals: [250], message: 'Vorbedingung: Spiegel folgt dem Urteil des Videos' }).toBe(true);
  await abwarten(3000);
  console.log(`R5 chromium LB6b: leinwandBeobachtet ${vor} vor dem Video, Urteile ${JSON.stringify(await urteile())}`);
  weich(await zaehler(s, 'leinwandBeobachtet'), 'LB6b: nach dem Binden nur die gewoehnliche Leinwand beobachtet').toBe(1);
  await ende(s);
});

test('LB2i Treffer direkt nach einer Stichprobe: dreimal hintereinander, offenMs hoechstens 600', async () => {
  test.setTimeout(150_000);
  const s = await oeffne('LB2i');
  const werte: Array<number | null> = [];
  for (let i = 0; i < 3; i++) {
    await s.evaluate(() => (window as any).S.sauber());
    await expect.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: `Vorbedingung ${i + 1}: sauber wird frei` }).toBe('frei');
    await abwarten(2500);
    await s.evaluate(() => (window as any).S.arm());
    await weich.poll(async () => (await stand(s)).reaktion, { timeout: 8000, intervals: [25], message: `LB2i ${i + 1}: Leinwand nicht mehr frei` }).not.toBeNull();
    werte.push((await stand(s)).reaktion);
  }
  console.log(`R5 chromium LB2i: Reaktion nach Treffer direkt nach einer Stichprobe ${werte.join(', ')} ms`);
  weich(Math.max(...werte.map((w) => w ?? 99_999)), `LB2i: Treffer direkt nach einer Stichprobe, offenMs hoechstens 600 (Werte ${werte.join(', ')})`).toBeLessThanOrEqual(600);
  await ende(s);
});

test('LB7 beobachtete freie Leinwand ausserhalb des Sichtbereichs wird nicht beprobt, Treffer dort, dann hingerollt: nie offen', async () => {
  const s = await oeffne('LB7');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: sauber wird frei' }).toBe('frei');
  await weich.poll(() => zaehler(s, 'leinwandBeobachtet'), { timeout: 10_000, intervals: [200], message: 'LB7: frei und beobachtet' }).toBeGreaterThanOrEqual(1);
  await s.evaluate(() => window.scrollTo(0, 3000));
  await abwarten(1500);
  expect((await stand(s)).imSicht ?? false, 'Vorbedingung: Leinwand ausserhalb').toBe(false);
  const p0 = await zaehler(s, 'leinwandProben');
  await abwarten(3000);
  const p1 = await zaehler(s, 'leinwandProben');
  weich(p1, `LB7: ausserhalb nicht beprobt (leinwandProben ${p0} nach ${p1})`).toBe(p0);
  await s.evaluate(() => (window as any).S.treffer());
  await abwarten(1500);
  const vorher = (await stand(s)).offenBilder;
  await s.evaluate(() => window.scrollTo(0, 0));
  await abwarten(4000);
  const st = await stand(s);
  weich(st.offenBilder - vorher, 'LB7: beim Erscheinen offenBilder === 0').toBe(0);
  weich(st.veil, 'LB7: Endurteil verdeckt').toBe('verdeckt');
  console.log(`R5 chromium LB7: Verlauf ${verlaufKurz(st)}`);
  await ende(s);
});

test('LB8 Pause und wieder an: Zaehler fallen auf 0 und steigen wieder, danach wie LB2a', async () => {
  const s = await oeffne('LB8');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: sauber wird frei' }).toBe('frei');
  await weich.poll(() => zaehler(s, 'leinwandBeobachtet'), { timeout: 10_000, intervals: [200], message: 'LB8: vor der Pause beobachtet' }).toBeGreaterThanOrEqual(1);
  await setze({ pause: true });
  await expect.poll(() => s.evaluate(() => document.documentElement.getAttribute('data-veil-seite')), { timeout: 20_000, intervals: [100] }).toBe('aus');
  await abwarten(800);
  const pause = await status(s);
  weich(pause === null || pause.leinwandBeobachtet === 0, `LB8: in der Pause Zaehler 0 oder Status weg (${JSON.stringify(pause)})`).toBe(true);
  await setze({ pause: false });
  await expect.poll(() => s.evaluate(() => document.documentElement.getAttribute('data-veil-seite')), { timeout: 20_000, intervals: [100] }).toBe(null);
  await weich.poll(() => zaehler(s, 'leinwandBeobachtet'), { timeout: 25_000, intervals: [200], message: 'LB8: Zaehler steigen wieder' }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: nach der Pause wieder frei' }).toBe('frei');
  await abwarten(1000);
  const vorher = await stand(s);
  const lp0 = await zaehler(s, 'leinwandProben');
  await abwarten(5000);
  const lp1 = await zaehler(s, 'leinwandProben');
  console.log(`R5 chromium LB8: leinwandProben je Sekunde (freie Leinwand nach der Pause) ${((lp1 - lp0) / 5).toFixed(1)}`);
  weich(Number.isFinite((lp1 - lp0) / 5), 'LB8: leinwandProben je Sekunde ist eine Zahl').toBe(true);
  await s.evaluate(() => (window as any).S.treffer());
  await abwarten(6000);
  const st = await stand(s);
  console.log(`R5 chromium LB8: offenMs ${st.offenMsMax}, Episoden ${JSON.stringify(st.episoden)}`);
  weich(st.offenMsMax, 'LB8: nach der Pause offenMs hoechstens 600').toBeLessThanOrEqual(600);
  weich(st.veil, 'LB8: Endurteil verdeckt').toBe('verdeckt');
  expect(vorher.veil).toBe('frei');
  await ende(s);
});

test('LB11 Wiederanmeldung: aus dem Dokument genommen, mit Treffer bemalt, wieder eingefuegt: Offen-Zeit hoechstens 100 ms plus Pruefung', async () => {
  const s = await oeffne('LB11');
  await expect.poll(async () => (await stand(s)).veil, { timeout: 25_000, intervals: [200], message: 'Vorbedingung: sauber wird frei' }).toBe('frei');
  await abwarten(1500);
  await s.evaluate(() => (window as any).S.umstecken());
  await abwarten(6000);
  const st = await stand(s);
  // Pruefung: ein Durchgang des Waechters (500 ms).
  console.log(`R5 chromium LB11: offenMs ${st.offenMsMax}, offenBilder ${st.offenBilder}, Verlauf ${verlaufKurz(st)}`);
  weich(st.offenMsMax, 'LB11: offenMs hoechstens 100 ms plus Pruefung (600)').toBeLessThanOrEqual(600);
  weich(st.veil, 'LB11: Endurteil verdeckt').toBe('verdeckt');
  await ende(s);
});

for (const v of ['top', 'transform'] as const) {
  test(`LB12 weit ausserhalb mit Treffer bemalt, per ${v} hereingeschoben (ohne Rollen): in keinem Bild im Sichtbereich frei`, async () => {
    const s = await oeffne('LB12', `&v=${v}`);
    await abwarten(4000);
    const vor = await stand(s);
    expect(vor.imSicht, 'Vorbedingung: ausserhalb').toBe(false);
    await s.evaluate(() => (window as any).S.hereinschieben());
    await abwarten(5000);
    const st = await stand(s);
    expect(st.imSicht, 'Vorbedingung: hereingeschoben').toBe(true);
    console.log(`R5 chromium LB12 ${v}: offenBilder ${st.offenBilder}, offenMs ${st.offenMsMax}, Verlauf ${verlaufKurz(st)}`);
    weich(st.offenBilder, `LB12 ${v}: in keinem Bild im Sichtbereich frei (offenBilder 0)`).toBe(0);
    weich(st.veil, `LB12 ${v}: Endurteil verdeckt`).toBe('verdeckt');
    await ende(s);
  });
}

for (const v of ['weit', 'kasten'] as const) {
  test(`LB13 leere Leinwand ${v === 'weit' ? 'weit ausserhalb des erweiterten Sichtbereichs' : 'ohne Kasten (display none)'}: keine Probe, bis sie hereingeschoben wird`, async () => {
    const s = await oeffne('LB13', `&v=${v}`);
    await abwarten(3000);
    const p0 = await zaehler(s, 'leinwandProben');
    await abwarten(4000);
    const p1 = await zaehler(s, 'leinwandProben');
    weich(p1, `LB13 ${v}: keine Probe ohne Kasten oder ausserhalb (${p0} nach ${p1})`).toBe(p0);
    await s.evaluate(() => (window as any).S.hereinschieben());
    await weich.poll(() => zaehler(s, 'leinwandProben'), { timeout: 5000, intervals: [100], message: `LB13 ${v}: nach dem Hereinschieben wird beprobt` }).toBeGreaterThan(p1);
    await ende(s);
  });
}

test('LB14 eigener ResizeObserver der Seite steckt Leinwand und kleines Bild um: kein Seitenfehler', async () => {
  const s = await oeffne('LB14');
  await bisSekunde(s, 7000);
  const st = await stand(s);
  expect(st.roZahl, 'Vorbedingung: der Beobachter der Seite lief').toBeGreaterThanOrEqual(5);
  console.log(`R5 chromium LB14: Rueckrufe der Seite ${st.roZahl}, Seitenfehler ${JSON.stringify(st.seitenfehler)}`);
  await ende(s);
});

// Regel R6-B-L: der Takt einer laufenden Leinwand gegen das Raster des Zeitgebers. Der Treffer kommt direkt nach einer Stichprobe (feste Phase,
// schlimmster Fall); je Durchgang eine frische Seite, damit jedes Mal der ERSTE Treffer gemessen wird (er steht bis zum Urteil offen, ab dem zweiten
// verdeckt schon die Stichprobe vorlaeufig). LB9 misst dasselbe mit zufaelliger Phase.
test('LB9i Treffer direkt nach einer Stichprobe einer laufenden Leinwand: dreimal, Treffer hoechstens 1050 ms offen, Abstand der Stichproben 750 ms und nie ueber dem Takt', async () => {
  test.setTimeout(240_000);
  const offen: number[] = [];
  const reaktionen: Array<number | null> = [];
  const abstaende: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s = await oeffne('LB9i');
    await expect.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: `Vorbedingung ${i + 1}: sauber wird frei` }).toBe('frei');
    await expect.poll(() => zaehler(s, 'leinwandLaufend'), { timeout: 20_000, intervals: [200], message: `Vorbedingung ${i + 1}: die Leinwand ist laufend` }).toBeGreaterThanOrEqual(1);
    // Ab hier zaehlen die Abstaende der Stichproben (vorher laeuft noch die Beobachtung im Takt von 500 ms).
    const abLaufend = await s.evaluate(() => ((window as any).S.probenZeiten as number[]).length);
    await abwarten(4500);
    expect((await stand(s)).veil, `Vorbedingung ${i + 1}: frei beim Scharfstellen`).toBe('frei');
    expect(await zaehler(s, 'leinwandLaufend'), `Vorbedingung ${i + 1}: laufend beim Scharfstellen`).toBeGreaterThanOrEqual(1);
    await s.evaluate(() => (window as any).S.arm());
    await weich.poll(async () => (await stand(s)).reaktion, { timeout: 8000, intervals: [25], message: `LB9i ${i + 1}: Leinwand nicht mehr frei` }).not.toBeNull();
    await abwarten(300);
    const st = await stand(s);
    const zeiten = await s.evaluate(() => (window as any).S.probenZeiten as number[]);
    const lauf = zeiten.slice(abLaufend);
    for (let j = 1; j < lauf.length; j++) abstaende.push(lauf[j]! - lauf[j - 1]!);
    weich(st.offenBilder, `LB9i ${i + 1}: Vorbedingung, der Treffer stand offen zu sehen (sonst misst der Fall nichts)`).toBeGreaterThanOrEqual(1);
    weich(lauf.length, `LB9i ${i + 1}: Vorbedingung, mindestens drei Stichproben der laufenden Leinwand gezaehlt`).toBeGreaterThanOrEqual(3);
    offen.push(st.offenMsMax);
    reaktionen.push(st.reaktion);
    await ende(s);
  }
  console.log(`R5 chromium LB9i: Offen-Zeit des ersten Treffers direkt nach einer Stichprobe ${offen.join(', ')} ms, Reaktion ${reaktionen.join(', ')} ms, Abstaende der Stichproben ${abstaende.join(', ')} ms`);
  weich(Math.max(...offen), `LB9i: Treffer direkt nach einer Stichprobe einer laufenden Leinwand hoechstens ${TAKT_MS + 50} ms offen (Werte ${offen.join(', ')})`).toBeLessThanOrEqual(TAKT_MS + 50);
  weich(Math.max(...abstaende, 0), `LB9i: Abstand der Stichproben einer laufenden Leinwand hoechstens der Takt plus ein Bild (${TAKT_MS + 50} ms, Werte ${abstaende.join(', ')})`).toBeLessThanOrEqual(TAKT_MS + 50);
  // Der gewoehnliche Abstand ist der Takt minus Vorhalt (750 ms). Mittlerer Wert, damit ein einzelner Verzug der Seite (dann 1000 ms) die Zeile nicht bricht.
  const mittlerer = [...abstaende].sort((a, b) => a - b)[Math.floor(abstaende.length / 2)] ?? 99_999;
  weich(mittlerer, `LB9i: mittlerer Abstand der Stichproben hoechstens ${LAUFEND_ABSTAND_MS + 50} ms (Werte ${abstaende.join(', ')})`).toBeLessThanOrEqual(LAUFEND_ABSTAND_MS + 50);
});

// Vier laufende Leinwaende teilen das Budget (2 Pruefungen je Sekunde). Der Treffer kommt direkt nach dem Beginn einer Pruefung und bleibt als
// stehendes Bild: die naechste Stichprobe der ersten Leinwand wartet auf das Budget, die uebernaechste ist gleich. Ein wartender, nie gepruefter
// Inhalt darf nicht als ruhig gelten. Je Durchgang eine frische Seite. Grenze wie LB9 bei mehreren Leinwaenden.
test('LB9j vier laufende Leinwaende, Treffer direkt nach dem Beginn einer Pruefung und dann stehend: dreimal, Treffer hoechstens 2100 ms offen', async () => {
  test.setTimeout(240_000);
  const offen: number[] = [];
  const reaktionen: Array<number | null> = [];
  for (let i = 0; i < 3; i++) {
    const s = await oeffne('LB9i', '&n=4&arm=neu');
    await expect.poll(async () => (await stand(s)).veil, { timeout: 30_000, intervals: [200], message: `Vorbedingung ${i + 1}: sauber wird frei` }).toBe('frei');
    await expect.poll(() => zaehler(s, 'leinwandLaufend'), { timeout: 20_000, intervals: [200], message: `Vorbedingung ${i + 1}: vier Leinwaende sind laufend` }).toBeGreaterThanOrEqual(4);
    await abwarten(4500);
    expect((await stand(s)).veil, `Vorbedingung ${i + 1}: die erste Leinwand ist frei beim Scharfstellen`).toBe('frei');
    await s.evaluate(() => (window as any).S.arm());
    await weich.poll(async () => (await stand(s)).reaktion, { timeout: 8000, intervals: [25], message: `LB9j ${i + 1}: Leinwand nicht mehr frei` }).not.toBeNull();
    await abwarten(300);
    const st = await stand(s);
    weich(st.offenBilder, `LB9j ${i + 1}: Vorbedingung, der Treffer stand offen zu sehen (sonst misst der Fall nichts)`).toBeGreaterThanOrEqual(1);
    offen.push(st.offenMsMax);
    reaktionen.push(st.reaktion);
    await ende(s);
  }
  console.log(`R5 chromium LB9j: Offen-Zeit des Treffers ${offen.join(', ')} ms, Reaktion ${reaktionen.join(', ')} ms`);
  // Ohne Wartezeit laege die Offen-Zeit beim Abstand der Stichproben plus Pruefdauer (rund 800 ms): dann haette der Fall die Wartestelle nicht getroffen.
  weich(Math.max(...offen), `LB9j: Vorbedingung, mindestens ein Durchgang wartete auf das Budget (Offen-Zeit ueber ${LAUFEND_ABSTAND_MS + 150} ms, Werte ${offen.join(', ')})`).toBeGreaterThan(LAUFEND_ABSTAND_MS + 150);
  weich(Math.max(...offen), `LB9j: Treffer hoechstens 2100 ms offen (Werte ${offen.join(', ')})`).toBeLessThanOrEqual(2100);
});

test('LB9 Last: 1, 4 und 16 dauernd bemalte saubere Leinwaende, Pruefungen je Sekunde hoechstens das Budget', async () => {
  test.setTimeout(240_000);
  for (const n of [1, 4, 16]) {
    const s = await oeffne('LB9', `&n=${n}`);
    await weich.poll(() => zaehler(s, 'leinwandBeobachtet'), { timeout: 30_000, intervals: [250], message: `LB9 n=${n}: Leinwaende beobachtet` }).toBeGreaterThanOrEqual(1);
    await abwarten(3000);
    const proben: Array<{ t: number; neu: number; video: number; proben: number; ms: number }> = [];
    const t0 = Date.now();
    let trefferAn = false;
    let trefferAus = false;
    while (Date.now() - t0 < 10_000) {
      // Von 3 s bis 7 s zeigt die erste Leinwand einen Treffer (Offen-Zeit des Treffers).
      if (!trefferAn && Date.now() - t0 >= 3000) { trefferAn = true; await s.evaluate(() => { (window as any).S.lb9Treffer = true; }); }
      if (!trefferAus && Date.now() - t0 >= 7000) { trefferAus = true; await s.evaluate(() => { (window as any).S.lb9Treffer = false; }); }
      const st = await status(s);
      proben.push({ t: Date.now(), neu: st?.leinwandNeu ?? NaN, video: st?.videoPruefungen ?? NaN, proben: st?.leinwandProben ?? NaN, ms: st?.leinwandProbenMs ?? NaN });
      await abwarten(250);
    }
    const a = proben[0]!;
    const e = proben[proben.length - 1]!;
    const dt = (e.t - a.t) / 1000;
    const je = (k: 'neu' | 'video' | 'proben' | 'ms') => (e[k] - a[k]) / dt;
    let gleitend = 0;
    for (let i = 0; i < proben.length; i++) {
      const j = proben.findIndex((p) => p.t - proben[i]!.t >= 1000);
      if (j > 0) gleitend = Math.max(gleitend, proben[j]!.neu - proben[i]!.neu);
    }
    const sts = await status(s);
    const fix = await stand(s);
    // Anteil der Zeit, in der die erste Leinwand frei war (Bilder mit data-veil=frei an allen Bildern), und die hoechste Offen-Zeit des Treffers.
    const anteilFrei = fix.freiBilder / Math.max(1, fix.bilder);
    console.log(`R5 chromium LB9 n=${n}: Anteil frei ${anteilFrei.toFixed(2)}, davon nach dem Treffer ${fix.freiNachR1} Bilder frei, hoechste Offen-Zeit des Treffers ${fix.offenMsMax} ms, offenBilder ${fix.offenBilder}`);
    console.log(
      `chromium LB9 n=${n}: Pruefungen je s ${je('neu').toFixed(2)} (leinwandNeu), Video-Pruefungen je s ${je('video').toFixed(2)}, Proben je s ${je('proben').toFixed(1)}, ` +
        `leinwandProbenMs je s ${je('ms').toFixed(2)}, gleitend 1 s hoechstens ${gleitend}, beobachtet ${sts?.leinwandBeobachtet}, laufend ${sts?.leinwandLaufend}, fluechtig ${sts?.leinwandFluechtig}`,
    );
    weich(Number.isFinite(je('neu')), `LB9 n=${n}: leinwandNeu ist eine Zahl`).toBe(true);
    weich(Number.isFinite(je('ms')), `LB9 n=${n}: leinwandProbenMs ist eine Zahl`).toBe(true);
    // Neu: der Waechter beginnt hoechstens 2 Pruefungen je Sekunde (eigenes Budget, vorher gemeinsames Budget von 4 je Sekunde).
    weich(je('neu') <= WAECHTER_JE_S, `LB9 n=${n}: Pruefungen je Sekunde hoechstens ${WAECHTER_JE_S} (leinwandNeu ${je('neu').toFixed(2)})`).toBe(true);
    weich(je('video') <= BUDGET_JE_S, `LB9 n=${n}: Video-Pruefungen je Sekunde hoechstens ${BUDGET_JE_S} (${je('video').toFixed(2)})`).toBe(true);
    // Ein Treffer steht in keinem Fall laenger offen: bei einer Leinwand der Takt, bei mehreren das Warten auf die Pruefung (2000 ms), je plus ein Bild.
    weich(fix.offenMsMax, `LB9 n=${n}: Treffer hoechstens ${n === 1 ? TAKT_MS + 50 : 2100} ms offen`).toBeLessThanOrEqual(n === 1 ? TAKT_MS + 50 : 2100);
    await ende(s);
  }
});
