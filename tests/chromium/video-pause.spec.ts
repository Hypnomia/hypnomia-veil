import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import sharp from 'sharp';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Regel PS (Pruefung beim Anhalten eines freien Videos, src/schleier/video-standbild.ts und video.ts): ein Video im Urteil `frei` (ohne Zonen-Leinwand), das an einem Bild anhaelt,
// das seit der letzten Pruefung neu ist, wird im Stand geprueft und im Treffer-Fall im Stand `verdeckt`. Die schlechteste Phase wird FEST eingestellt: beim Anhalten haengt eine
// Pruefung (Verzoegerung hinter dem Lesen der Pixel), deren Aufnahme VOR dem Treffer lag. Aufbau, Hilfen und Einstellung `video: 'ganz'` wie video.spec.ts.
// Bildschirmfotos werden nur im Speicher in Zahlen ausgewertet, nie auf Platte geschrieben.

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const basis = `http://127.0.0.1:${port}`;
const BILD = 'IMG_0260.jpg';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';

interface Status {
  videoPruefungen: number;
  videoZeiten: Array<{ t: number; art: 'erst' | 'takt'; kennung?: string }>;
}
interface Wechsel {
  t: number;
  id: string;
  v: string | null;
  ct: number;
}
interface Ereignis {
  n: string;
  t: number;
  id: string;
  ct: number;
  paused: boolean;
  ended: boolean;
}
interface Anhalten {
  // Medienzeit des angehaltenen Bilds (Wert von spieleBis); `ct` ist currentTime nach pause().
  bild: number;
  ct: number;
  t: number;
  paused: boolean;
  ended: boolean;
  // Nur mit `lies`: Urteil und Kante (kanteJetzt der Fixture) im selben Seitenaufruf, synchron direkt nach dem Anhalten.
  urteilJetzt?: string;
  vorlageJetzt?: number;
}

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
  profil = await mkdtemp(path.join(tmpdir(), 'veil-video-pause-'));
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
  await worker.evaluate(async () => {
    await (globalThis as any).chrome.storage.local.set({ einstellungen: { video: 'ganz' } });
  });
});

async function status(seite: Page): Promise<Status | null> {
  return seite.evaluate(() => {
    const roh = document.documentElement.dataset.veilStatus;
    return roh ? (JSON.parse(roh) as Status) : null;
  });
}
const pruefungen = async (seite: Page) => (await status(seite))?.videoPruefungen ?? 0;
const zeiten = async (seite: Page) => (await status(seite))?.videoZeiten ?? [];
const wechsel = (seite: Page, id: string): Promise<Wechsel[]> => seite.evaluate((i) => ((window as any).__wechsel as Wechsel[]).filter((w) => w.id === i), id);
const ereignisse = (seite: Page, id: string): Promise<Ereignis[]> => seite.evaluate((i) => ((window as any).__ereignisse as Ereignis[]).filter((e) => e.id === i), id);
const urteil = (seite: Page, id: string) => seite.evaluate((i) => document.getElementById(i)?.getAttribute('data-veil') ?? '', id);
const abwarten = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jetztSeite = (seite: Page) => seite.evaluate(() => performance.now());
const setzeTest = (seite: Page, detail: Record<string, unknown>) =>
  seite.evaluate((d) => void document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify(d) })), detail);
const neuesVideo = (seite: Page, opt: Record<string, unknown>) => seite.evaluate((o) => void (window as any).neuesVideo(o), opt);

async function oeffne(modus = ''): Promise<Page> {
  const seite = await context.newPage();
  await seite.goto(`${basis}/video-lauf.html?bild=${encodeURIComponent(BILD)}${modus ? `&modus=${modus}` : ''}`);
  await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.filmBereit ?? null), { timeout: 40_000, intervals: [200] }).toBe('1');
  return seite;
}

// Ein nie gespieltes, stehendes Video bis zu seinem ersten Urteil `frei`.
async function steheFrei(seite: Page, id: string, opt: Record<string, unknown> = {}) {
  await neuesVideo(seite, { id, abspielen: false, ...opt });
  await expect.poll(() => urteil(seite, id), { timeout: 30_000, intervals: [100] }).toBe('frei');
}

// Wartet, bis der letzte Pruefungsstart im Dokument mindestens `ms` her ist (sonst wird die Pruefung bei play aufgeschoben und der Aufbau stimmt nicht).
async function ruheSeitLetztemStart(seite: Page, ms: number) {
  await expect
    .poll(
      async () => {
        const z = await zeiten(seite);
        return z.length ? (await jetztSeite(seite)) - z[z.length - 1]!.t : Number.POSITIVE_INFINITY;
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBeGreaterThanOrEqual(ms);
}

// Mittlerer Helligkeitsunterschied benachbarter Bildpunkte im Rechteck (dasselbe Mass wie "kante" in video-platz.spec.ts, F6: ein weichgezeichnetes Bild liegt unter 1,5,
// ein scharfes Testbild deutlich darueber). Das Bildschirmfoto bleibt im Speicher.
async function kante(seite: Page, id: string): Promise<number> {
  const r = await seite.evaluate((i) => {
    const b = document.getElementById(i)!.getBoundingClientRect();
    return { x: Math.round(b.left), y: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height) };
  }, id);
  const png = await seite.screenshot({ type: 'png', clip: r });
  const { data, info } = await sharp(png).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  let summe = 0;
  let n = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width - 1; x++) {
    summe += Math.abs(data[y * info.width + x]! - data[y * info.width + x + 1]!);
    n++;
  }
  return summe / n;
}

// Das Hauptvideo wird bei Medienzeit >= schwelle angehalten; im selben Aufruf bekommen die `sprung`-Videos (Stand, nie gespielt) eine neue currentTime (je eine Sofortpruefung
// durch seeked), danach wird die Verzoegerung auf 0 gesetzt (die laufende, haengende Pruefung behaelt ihre Verzoegerung).
function haltAn(seite: Page, o: { id: string; schwelle: number; rate: number; sprung?: string[]; lies?: boolean }): Promise<Anhalten> {
  return seite.evaluate(
    async ({ id, schwelle, rate, sprung, lies }) => {
      const v = document.getElementById(id) as HTMLVideoElement;
      v.playbackRate = rate;
      const a = await (window as any).spieleBis(v, schwelle);
      const gelesen = lies ? { urteilJetzt: document.getElementById(id)?.getAttribute('data-veil') ?? '', vorlageJetzt: (window as any).kanteJetzt(v) as number } : {};
      (sprung ?? []).forEach((s, i) => ((document.getElementById(s) as HTMLVideoElement).currentTime = 1 + i * 0.3));
      document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 0 }) }));
      return { bild: a.ct as number, ct: v.currentTime, t: a.t as number, paused: v.paused, ended: v.ended, ...gelesen };
    },
    { sprung: [], ...o },
  );
}

// Voraussetzungen des festen Aufbaus (harte Pruefungen): ein Start seit play, noch keine Antwort darauf, Urteil frei, Zeit im Treffer-Abschnitt.
async function pruefeAufbau(seite: Page, id: string, p0: number, a: Anhalten, was: string) {
  expect(a.paused, `${was}: Video steht`).toBe(true);
  expect(await urteil(seite, id), `${was}: Urteil beim Anhalten`).toBe('frei');
  expect(a.ct, `${was}: Zeit beim Anhalten im Treffer-Abschnitt`).toBeGreaterThanOrEqual(UNTERGRENZE_HALT);
  expect(a.ct).toBeLessThanOrEqual(5.5);
  expect(await pruefungen(seite), `${was}: genau ein Pruefungsstart seit play`).toBe(p0 + 1);
  const z = await zeiten(seite);
  const seitStart = a.t - z[z.length - 1]!.t;
  expect(seitStart, `${was}: noch keine Antwort auf die haengende Pruefung (${seitStart.toFixed(0)} ms seit ihrem Start, Verzoegerung 1500 ms)`).toBeLessThan(1400);
}

// Verlangt: `verdeckt` im Stand, spaetestens `frist` ms nach dem Anhalten, hoechstens `startsMax` Pruefungsstarts nach der haengenden; danach Ruhe.
async function pruefeVerdeckt(seite: Page, id: string, pAnhalten: number, a: Anhalten, o: { frist: number; startsMax: number; zerlege?: { p0: number } }) {
  await expect.poll(() => urteil(seite, id), { timeout: 12_000, intervals: [50] }).toBe('verdeckt');
  const w = (await wechsel(seite, id)).filter((x) => x.v === 'verdeckt').pop()!;
  const dt = w.t - a.t;
  const nach = (await pruefungen(seite)) - pAnhalten;
  console.log(`chromium: ${id} verdeckt im Stand ${dt.toFixed(0)} ms nach dem Anhalten, ${nach} Pruefungsstart(s) danach`);
  expect(dt, 'verdeckt spaetestens nach der Frist').toBeLessThanOrEqual(o.frist);
  expect(nach, 'Pruefungsstarts nach dem Anhalten (Zaehler)').toBeLessThanOrEqual(o.startsMax);
  if (o.zerlege) {
    // Zeitzerlegung: die Wartezeit bis `verdeckt` kommt vom Test (Verzoegerung 1500 ms der haengenden Pruefung ab ihrem Start s1), nicht vom Produkt. Die Stand-Pruefung startet, sobald die
    // haengende beantwortet ist (Verzoegerung plus eine Antwortzeit des Erkenners), und ist eine Antwortzeit nach ihrem Start verdeckt.
    const gesamt = (await pruefungen(seite)) - o.zerlege.p0;
    const z = await zeiten(seite);
    const st = z.slice(z.length - gesamt).map((x) => x.t);
    expect(st.length, 'Zeitzerlegung: mindestens zwei Starts seit play (haengende Pruefung und Stand-Pruefung)').toBeGreaterThanOrEqual(2);
    const s1 = st[0]!;
    const s2 = st[1]!;
    console.log(`chromium: ${id} kuenstlich bis zur Antwort der haengenden Pruefung: ${(s1 + 1500 - a.t).toFixed(0)} ms; Stand-Pruefung startet ${(s2 - (s1 + 1500)).toFixed(0)} ms danach; verdeckt ${(w.t - s2).toFixed(0)} ms nach ihrem Start`);
    expect(s2 - (s1 + 1500), 'Stand-Pruefung startet, sobald die haengende beantwortet ist').toBeGreaterThanOrEqual(0);
    expect(s2 - (s1 + 1500)).toBeLessThanOrEqual(400);
    expect(w.t - s2, 'verdeckt hoechstens eine Antwortzeit nach dem Start der Stand-Pruefung').toBeLessThanOrEqual(600);
  }
  const stand = await seite.evaluate((i) => {
    const v = document.getElementById(i) as HTMLVideoElement;
    return { paused: v.paused, ct: v.currentTime, ended: v.ended };
  }, id);
  expect(stand.paused || stand.ended, 'das Video steht noch').toBe(true);
  expect(stand.ct).toBe(a.ct);
  // kein Pruefkreis: danach 2500 ms kein Start
  const p2 = await pruefungen(seite);
  await abwarten(2500);
  expect(await pruefungen(seite), 'kein weiterer Pruefungsstart im Stand').toBe(p2);
  const nachAnhalten = (await ereignisse(seite, id)).filter((e) => e.t > a.t && (e.n === 'play' || e.n === 'playing'));
  expect(nachAnhalten, 'das Video lief nach dem Anhalten nicht weiter').toEqual([]);
}

// Volles Trefferbild ab 3,5 s (Ende der Blende); currentTime liegt nach pause() bis rund 0,07 s Medienzeit unter der Medienzeit des angehaltenen Bilds, Schwelle 3,8 laesst 0,3 s Spiel.
const SCHWELLE_HALT = 3.8;
const UNTERGRENZE_HALT = 3.5;
const VORLAGE_MIN = 2.5; // ein weichgezeichnetes Bild liegt unter 1,5 (video-platz.spec.ts F6); gemessen war die scharfe Vorlage 3,46: 2,5 sichert sie als scharf
const VORLAGE_GEGEN_NEUTRAL = 2; // und die Vorlage hat mindestens die doppelte Kante des stehenden neutralen Bilds vor dem Abspielen
const SCHWELLE_HALT_STANDARD = 3.03; // PS-b: erstes Bild nach dem harten Schnitt bei 3,0 s (Standard-Modus)
// PS-b misst die Vorlage mit `kanteJetzt` der Fixture (sieht nur das Videobild, nie die Weichzeichnung): gemessen Trefferbild 2,44, neutrales Bild 0,13 bis 0,16. Eigene Untergrenze in diesem Mass.
const VORLAGE_MIN_JETZT = 1.5;
const NACH_VERDECKT_MAX = 1.5; // Bildschirmfoto nach verdeckt unter 1,5 (wie PS-f, video-platz.spec.ts F6: ein weichgezeichnetes Bild liegt darunter)
const VERHAELTNIS_MAX = 0.5; // nach `verdeckt` hoechstens die Haelfte der Kantenstaerke der Vorlage

// Harte Pruefung der Vorlage: scharf in Zahlen (Mindestwert und Vielfaches des neutralen Bilds), sonst ist der Fall ungueltig.
function pruefeVorlage(vorlage: number, neutral: number, was: string) {
  console.log(`chromium: ${was} neutral Kante ${neutral.toFixed(2)}, Vorlage (frei, Stand) Kante ${vorlage.toFixed(2)}`);
  expect(vorlage, `${was}: die Vorlage ist scharf (sonst ist der Fall ungueltig)`).toBeGreaterThanOrEqual(VORLAGE_MIN);
  expect(vorlage, `${was}: die Vorlage hat mindestens die doppelte Kante des neutralen Bilds`).toBeGreaterThanOrEqual(VORLAGE_GEGEN_NEUTRAL * neutral);
}

test('PS-a: Pause am neuen Bild bei haengender Pruefung: verdeckt im Stand mit hoechstens einem weiteren Start, Pixelbeleg', async () => {
  test.setTimeout(120_000);
  const seite = await oeffne('blende');
  await steheFrei(seite, 'a1');
  const neutral = await kante(seite, 'a1');
  await ruheSeitLetztemStart(seite, 1200);
  await setzeTest(seite, { videoVerzoegerungMs: 1500 });
  const p0 = await pruefungen(seite);
  const a = await haltAn(seite, { id: 'a1', schwelle: SCHWELLE_HALT, rate: 4 });
  await pruefeAufbau(seite, 'a1', p0, a, 'PS-a');
  const vorlage = await kante(seite, 'a1');
  expect(await urteil(seite, 'a1'), 'PS-a: die Vorlage entstand noch im Urteil frei').toBe('frei');
  pruefeVorlage(vorlage, neutral, 'PS-a');
  await pruefeVerdeckt(seite, 'a1', p0 + 1, a, { frist: 4000, startsMax: 1, zerlege: { p0 } });
  await abwarten(400);
  const nach = await kante(seite, 'a1');
  console.log(`chromium: PS-a Kante nach verdeckt ${nach.toFixed(2)} (Vorlage ${vorlage.toFixed(2)}, Verhaeltnis ${(nach / vorlage).toFixed(3)})`);
  expect(nach, 'PS-a: nach verdeckt deutlich unschaerfer').toBeLessThanOrEqual(vorlage * VERHAELTNIS_MAX);
  // das Video bleibt mindestens 6 s pausiert
  const bis = a.t + 6000;
  const rest = bis - (await jetztSeite(seite));
  if (rest > 0) await abwarten(rest);
  expect(await seite.evaluate(() => (document.getElementById('a1') as HTMLVideoElement).paused)).toBe(true);
  expect(await urteil(seite, 'a1')).toBe('verdeckt');
  await seite.close();
});

// PS-b ist eine Bestaetigung ohne Testhaken und NICHT trennscharf: der Fall kann auch ohne die Regel gruen sein, wenn eine laufende Pruefung oder die Schnitterkennung das Trefferbild vor dem
// Anhalten schon gelesen bzw. gemeldet hat. Die Ausgabe nennt den Weg ("Start vor dem Anhalten" oder "Start im Stand"); trennscharf sind PS-a, PS-e, PS-v, PS-r und PS-f.
test('PS-b: harter Schnitt, Pause am ersten Trefferbild ohne Verzoegerung, Geschwindigkeit 1: verdeckt im Stand spaetestens 3000 ms nach dem Anhalten, Pixelbeleg (Bestaetigung ohne Testhaken, nicht trennscharf)', async () => {
  test.setTimeout(180_000);
  let geprueft = false;
  for (const versatz of [0, 350]) {
    const seite = await oeffne();
    await steheFrei(seite, 'b1');
    // Neutrale Kante im selben Mass wie die Vorlage (kanteJetzt der Fixture), beide im Seitenaufruf gelesen.
    const neutral = await seite.evaluate(() => (window as any).kanteJetzt(document.getElementById('b1')) as number);
    await ruheSeitLetztemStart(seite, 1200);
    if (versatz) await abwarten(versatz);
    const a = await haltAn(seite, { id: 'b1', schwelle: SCHWELLE_HALT_STANDARD, rate: 1, lies: true });
    const pAnhalten = await pruefungen(seite);
    expect(a.bild, 'PS-b: Medienzeit des angehaltenen Bilds im ersten Trefferbild').toBeGreaterThanOrEqual(3.0);
    expect(a.bild).toBeLessThanOrEqual(3.3);
    expect(a.paused).toBe(true);
    if (a.urteilJetzt === 'verdeckt') {
      // Die Takt-Pruefung (oder die Schnitterkennung) kam vor dem Anhalten: kein Fehler des Produkts, Fall mit versetztem Start wiederholen.
      console.log(`chromium: PS-b war beim Anhalten schon verdeckt (Versatz ${versatz} ms)`);
      await seite.close();
      continue;
    }
    // Urteil und Vorlage stammen aus demselben Seitenaufruf wie das Anhalten (die Antwort kommt 70 bis 95 ms danach, mehrere Aufrufe des Tests waeren zu spaet).
    const vorlage = a.vorlageJetzt!;
    expect(a.urteilJetzt, 'PS-b: die Vorlage entstand noch im Urteil frei').toBe('frei');
    console.log(`chromium: PS-b neutral Kante (kanteJetzt) ${neutral.toFixed(2)}, Vorlage (kanteJetzt) ${vorlage.toFixed(2)}`);
    expect(vorlage, 'PS-b: die Vorlage ist scharf (kanteJetzt, sonst ist der Fall ungueltig)').toBeGreaterThanOrEqual(VORLAGE_MIN_JETZT);
    expect(vorlage, 'PS-b: die Vorlage hat mindestens die doppelte Kante des neutralen Bilds (kanteJetzt)').toBeGreaterThanOrEqual(VORLAGE_GEGEN_NEUTRAL * neutral);
    await pruefeVerdeckt(seite, 'b1', pAnhalten, a, { frist: 3000, startsMax: 2 });
    {
      const tv = (await wechsel(seite, 'b1')).filter((x) => x.v === 'verdeckt').pop()!.t;
      const z = (await zeiten(seite)).map((x) => x.t);
      const deckend = z.filter((t) => t <= tv).pop();
      console.log(`chromium: PS-b letzte zwei Starts relativ zum Anhalten (ms): ${JSON.stringify(z.slice(-2).map((t) => Math.round(t - a.t)))}; Weg: ${deckend !== undefined && deckend >= a.t ? 'Start im Stand' : 'Start vor dem Anhalten'}`);
    }
    await abwarten(400);
    const nach = await kante(seite, 'b1');
    console.log(`chromium: PS-b Kante nach verdeckt ${nach.toFixed(2)} (Bildschirmfoto, Grenze ${NACH_VERDECKT_MAX}), Vorlage ${vorlage.toFixed(2)} (kanteJetzt)`);
    expect(nach, 'PS-b: nach verdeckt weichgezeichnet (Bildschirmfoto unter 1,5, wie PS-f, video-platz.spec.ts F6)').toBeLessThan(NACH_VERDECKT_MAX);
    geprueft = true;
    await seite.close();
    break;
  }
  expect(geprueft, 'PS-b: beide Versuche fanden das Video beim Anhalten schon verdeckt (Taktpruefung kam zuvor): der Aufbau trifft die schlechteste Phase nicht, Versatz aendern').toBe(true);
});

test('PS-e: Ende der Aufnahme bei haengender Pruefung: verdeckt im Stand mit hoechstens einem weiteren Start', async () => {
  test.setTimeout(120_000);
  const seite = await oeffne('ende');
  await steheFrei(seite, 'e1', { schleife: false });
  await ruheSeitLetztemStart(seite, 1200);
  await setzeTest(seite, { videoVerzoegerungMs: 1500 });
  const p0 = await pruefungen(seite);
  const a = await seite.evaluate(async () => {
    const v = document.getElementById('e1') as HTMLVideoElement;
    v.playbackRate = 4;
    const ende = new Promise<number>((fertig) => v.addEventListener('ended', () => fertig(performance.now()), { once: true }));
    v.play().catch(() => {});
    const t = await Promise.race([ende, new Promise<number>((f) => setTimeout(() => f(-1), 15_000))]);
    document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 0 }) }));
    return { bild: v.currentTime, ct: v.currentTime, t, paused: v.paused, ended: v.ended };
  });
  expect(a.t, 'PS-e: das Video lief ins Ende').toBeGreaterThan(0);
  expect(a.ended, 'PS-e: ended wahr').toBe(true);
  expect(await urteil(seite, 'e1'), 'PS-e: Urteil beim Ende').toBe('frei');
  expect(await pruefungen(seite), 'PS-e: genau ein Pruefungsstart seit play').toBe(p0 + 1);
  const z = await zeiten(seite);
  expect(a.t - z[z.length - 1]!.t, 'PS-e: noch keine Antwort auf die haengende Pruefung').toBeLessThan(1400);
  console.log(`chromium: PS-e Ereignisfolge ${JSON.stringify((await ereignisse(seite, 'e1')).map((e) => [e.n, Math.round(e.t), +e.ct.toFixed(2), e.paused, e.ended]))}`);
  await pruefeVerdeckt(seite, 'e1', p0 + 1, a, { frist: 4000, startsMax: 1, zerlege: { p0 } });
  await seite.close();
});

test('PS-5: kein Pruefkreis: Pause im sauberen Abschnitt gibt genau eine Pruefung, danach Ruhe und pause() auf dem stehenden Video ohne Start', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne();
  await neuesVideo(seite, { id: 'k1', autoplay: true });
  await expect.poll(() => urteil(seite, 'k1'), { timeout: 30_000, intervals: [100] }).toBe('frei');
  // Pause im neutralen Abschnitt (Abspielposition 0,3 bis 1,8 s), einige hundert Millisekunden nach dem letzten Start (die Pruefung ist dann meist fertig).
  await expect
    .poll(
      async () => {
        const ct = await seite.evaluate(() => (document.getElementById('k1') as HTMLVideoElement).currentTime);
        const z = await zeiten(seite);
        const her = z.length ? (await jetztSeite(seite)) - z[z.length - 1]!.t : 0;
        return ct >= 0.3 && ct <= 1.8 && her >= 450 && her <= 700;
      },
      { timeout: 30_000, intervals: [20] },
    )
    .toBe(true);
  const p0 = await pruefungen(seite);
  await seite.evaluate(() => (document.getElementById('k1') as HTMLVideoElement).pause());
  await abwarten(1800);
  expect(await pruefungen(seite) - p0, '(1) pause(): genau ein neuer Pruefungsstart').toBe(1);
  expect(await urteil(seite, 'k1'), '(1) Urteil bleibt frei').toBe('frei');
  // (3) 2500 ms Ruhe im Stand
  const p3 = await pruefungen(seite);
  await abwarten(2500);
  expect(await pruefungen(seite), '(3) Ruhe im Stand: kein Start').toBe(p3);
  // (4) pause() auf dem stehenden Video
  await seite.evaluate(() => (document.getElementById('k1') as HTMLVideoElement).pause());
  await abwarten(1500);
  expect(await pruefungen(seite), '(4) pause() auf dem stehenden Video: kein Start').toBe(p3);
  expect(await urteil(seite, 'k1')).toBe('frei');
  await seite.close();
});

test('PS-k: Riegel-Folge: fuenfmal play und pause im selben Aufruf (Abstand 1300 ms) gibt je Runde hoechstens einen Pruefungsstart', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne();
  await neuesVideo(seite, { id: 'k2', autoplay: true });
  await expect.poll(() => urteil(seite, 'k2'), { timeout: 30_000, intervals: [100] }).toBe('frei');
  // Pause im neutralen Abschnitt (Abspielposition 0,3 bis 1,8 s), einige hundert Millisekunden nach dem letzten Start (die Pruefung ist dann meist fertig).
  await expect
    .poll(
      async () => {
        const ct = await seite.evaluate(() => (document.getElementById('k2') as HTMLVideoElement).currentTime);
        const z = await zeiten(seite);
        const her = z.length ? (await jetztSeite(seite)) - z[z.length - 1]!.t : 0;
        return ct >= 0.3 && ct <= 1.8 && her >= 450 && her <= 700;
      },
      { timeout: 30_000, intervals: [20] },
    )
    .toBe(true);
  await seite.evaluate(() => (document.getElementById('k2') as HTMLVideoElement).pause());
  await abwarten(1800); // die Stand-Pruefung dieser Pause ist fertig, das Video steht still
  expect(await urteil(seite, 'k2'), 'Urteil bleibt frei').toBe('frei');
  for (let i = 0; i < 5; i++) {
    const vor = await pruefungen(seite);
    await seite.evaluate(() => {
      const v = document.getElementById('k2') as HTMLVideoElement;
      void v.play().catch(() => {});
      v.pause();
    });
    await abwarten(1300);
    const n = (await pruefungen(seite)) - vor;
    console.log(`chromium: PS-k Runde ${i + 1}: ${n} Pruefungsstart(s)`);
    expect(n, `Runde ${i + 1}: hoechstens ein Start`).toBeLessThanOrEqual(1);
    expect(await urteil(seite, 'k2')).toBe('frei');
  }
  await seite.close();
});

test('PS-n: ein nie gespieltes, stehendes, freies Video: pause() und 2500 ms Ruhe geben keinen Pruefungsstart', async () => {
  test.setTimeout(90_000);
  const seite = await oeffne();
  await steheFrei(seite, 'n1');
  await ruheSeitLetztemStart(seite, 1200);
  const p0 = await pruefungen(seite);
  await seite.evaluate(() => (document.getElementById('n1') as HTMLVideoElement).pause());
  await abwarten(2500);
  expect(await pruefungen(seite)).toBe(p0);
  expect(await urteil(seite, 'n1')).toBe('frei');
  await seite.close();
});

test('PS-v: volles Budget: die Schuld geht nicht verloren, die Pruefung im Stand laeuft nach, verdeckt spaetestens 5000 ms nach dem Anhalten', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne('blende');
  await steheFrei(seite, 'v1');
  const extras = ['x1', 'x2', 'x3', 'x4'];
  for (const x of extras) {
    await steheFrei(seite, x);
    await seite.evaluate((i) => {
      const v = document.getElementById(i) as HTMLVideoElement;
      v.style.width = '100px';
      v.style.height = '75px';
      v.style.marginBottom = '4px';
    }, x);
  }
  const neutral = await kante(seite, 'v1');
  await ruheSeitLetztemStart(seite, 1200);
  await setzeTest(seite, { videoVerzoegerungMs: 1500 });
  const p0 = await pruefungen(seite);
  const a = await haltAn(seite, { id: 'v1', schwelle: SCHWELLE_HALT, rate: 4, sprung: extras });
  await pruefeAufbau(seite, 'v1', p0, a, 'PS-v');
  const vorlage = await kante(seite, 'v1');
  expect(await urteil(seite, 'v1'), 'PS-v: die Vorlage entstand noch im Urteil frei').toBe('frei');
  pruefeVorlage(vorlage, neutral, 'PS-v');
  await expect.poll(() => urteil(seite, 'v1'), { timeout: 12_000, intervals: [50] }).toBe('verdeckt');
  const w = (await wechsel(seite, 'v1')).filter((x) => x.v === 'verdeckt').pop()!;
  const dt = w.t - a.t;
  // Der Status nennt keine Video-Kennung je Start: Beleg ueber die Reihenfolge der Starts nach der haengenden Pruefung. Die ersten vier Starts nach dem Anhalten gehoeren den
  // vier Spruengen im Stand (je eine Sofortpruefung, sie fuellen das Budget), der fuenfte ist die Stand-Pruefung des Hauptvideos (Schuld).
  const alle = await zeiten(seite);
  const danach = alle.filter((z) => z.t >= a.t - 20).map((z) => z.t);
  console.log(`chromium: PS-v Starts nach dem Anhalten (ms nach dem Anhalten): ${JSON.stringify(danach.map((t) => Math.round(t - a.t)))}, verdeckt nach ${dt.toFixed(0)} ms`);
  expect(danach.length, 'PS-v: mindestens fuenf Starts nach dem Anhalten (vier Spruenge, eine Stand-Pruefung)').toBeGreaterThanOrEqual(5);
  const stand = danach[4]!;
  // Das Budget erlaubt hoechstens vier Starts in 1000 ms: der fuenfte Start ist fruehestens 1000 ms nach dem ersten der vier, also liegt dieser immer mindestens 1000 ms vor der
  // Stand-Pruefung. (1a) Vier andere Starts im Fenster [stand - 1050, stand) und (1b) der vierte Start davor ist mindestens 990 ms alt: das Budget hat die Pruefung zurueckgehalten.
  const vierVor = danach.slice(0, 4);
  expect(vierVor.filter((t) => stand - t < 1050).length, '(1a) vier andere Starts im Fenster von 1050 ms vor der Stand-Pruefung').toBeGreaterThanOrEqual(4);
  expect(stand - vierVor[0]!, '(1b) das Budget hat die Stand-Pruefung zurueckgehalten (vierter Start davor mindestens 990 ms alt)').toBeGreaterThanOrEqual(990);
  console.log(`chromium: PS-v (1c) die Stand-Pruefung startete ${Math.round(stand - a.t)} ms nach dem Anhalten`);
  expect(w.t, '(2) verdeckt erst nach dem Start der Stand-Pruefung').toBeGreaterThan(stand);
  const ereig = (await ereignisse(seite, 'v1')).filter((e) => e.t > a.t && (e.n === 'play' || e.n === 'playing'));
  expect(ereig, '(2) das Video stand die ganze Zeit').toEqual([]);
  expect(await seite.evaluate(() => { const v = document.getElementById('v1') as HTMLVideoElement; return v.paused && v.currentTime; }), '(2) Zeit unveraendert').toBe(a.ct);
  expect(dt, '(3) verdeckt im Stand spaetestens 5000 ms nach dem Anhalten').toBeLessThanOrEqual(5000);
  await abwarten(400);
  const nach = await kante(seite, 'v1');
  console.log(`chromium: PS-v Kante nach verdeckt ${nach.toFixed(2)} (Vorlage ${vorlage.toFixed(2)})`);
  expect(nach, '(4) nach verdeckt deutlich unschaerfer').toBeLessThanOrEqual(vorlage * VERHAELTNIS_MAX);
  await seite.close();
});

// PS-m: die Pruefung im Stand wartet nicht auf den Mindestabstand je Video und verschiebt den Bezug des Takts nicht. Rechnung: s1 ist die Sofortpruefung bei play, ta der Zeitpunkt der
// Pause rund 500 ms danach. Mit Mindestabstand startete die Stand-Pruefung erst bei s1 + 1000, also rund 500 ms nach der Pause; ohne ihn startet sie sofort (s2 - ta <= 300 ms).
// Verschobe sie den Bezug, startete die Pruefung nach dem Weiterspielen bei s2 + 1000 (rund s1 + 1510); ohne Verschiebung bei s1 + 1000 (s3 - s1 zwischen 990 und 1250 ms).
test('PS-m: Pruefung im Stand ohne Mindestabstand und ohne Verschiebung des Bezugs', async () => {
  test.setTimeout(120_000);
  const seite = await oeffne();
  await steheFrei(seite, 'm1');
  await ruheSeitLetztemStart(seite, 1200);
  const p0 = await pruefungen(seite);
  const r = await seite.evaluate(async () => {
    const v = document.getElementById('m1') as HTMLVideoElement;
    const warte = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
    const spielt = new Promise<number>((f) => v.addEventListener('play', () => f(performance.now()), { once: true }));
    void v.play().catch(() => {});
    const tp = await spielt;
    await warte(500);
    v.pause();
    const ct = v.currentTime;
    await warte(200);
    void v.play().catch(() => {});
    // Nach dem zweiten play nur 1500 ms weiterlaufen (neutraler Abschnitt), dann anhalten: der harte Schnitt bei 3,0 s liegt ausserhalb des Falls.
    await warte(1500);
    v.pause();
    return { tp, ct, tpEnde: performance.now(), ctEnde: v.currentTime };
  });
  await abwarten(300);
  const pause = (await ereignisse(seite, 'm1')).find((e) => e.n === 'pause');
  expect(pause, 'PS-m: das Ereignis pause kam').toBeTruthy();
  const ta = pause!.t;
  const n = (await pruefungen(seite)) - p0;
  const z = await zeiten(seite);
  const starts = z.slice(z.length - n).map((x) => x.t);
  expect(starts.length, 'PS-m: mindestens drei Starts seit dem ersten play').toBeGreaterThanOrEqual(3);
  const [s1, s2, s3] = starts as [number, number, number];
  console.log(`chromium: PS-m s1-tp ${(s1 - r.tp).toFixed(0)} ms, ta-s1 ${(ta - s1).toFixed(0)} ms, s2-ta ${(s2 - ta).toFixed(0)} ms, s3-s1 ${(s3 - s1).toFixed(0)} ms, Starts bis s3: 3 von ${n}, currentTime bei der Pause ${r.ct.toFixed(2)}`);
  // Voraussetzungen (hart)
  // Der Start wird vor dem Lesen der Pixel gestempelt, der Horcher der Seite laeuft danach: darum ab -50 ms.
  expect(s1 - r.tp, 'PS-m: die Sofortpruefung bei play startete gleich').toBeGreaterThanOrEqual(-50);
  expect(s1 - r.tp).toBeLessThanOrEqual(80);
  expect(ta - s1, 'PS-m: Pause 450 bis 700 ms nach dem ersten Start').toBeGreaterThanOrEqual(450);
  expect(ta - s1).toBeLessThanOrEqual(700);
  expect(r.ct, 'PS-m: Pause im neutralen Abschnitt').toBeLessThan(2.5);
  expect(r.ctEnde, 'PS-m: auch das Anhalten am Ende liegt im neutralen Abschnitt').toBeLessThan(2.5);
  expect((await wechsel(seite, 'm1')).filter((w) => w.v === 'verdeckt' && w.t <= r.tpEnde), 'PS-m: das Urteil blieb bis zum Anhalten am Ende frei').toEqual([]);
  // Verlangt
  expect(s2 - ta, '(1) die Stand-Pruefung startet gleich nach dem Anhalten').toBeLessThanOrEqual(300);
  expect(s2, '(1) und nicht vor der Pause').toBeGreaterThanOrEqual(ta - 5);
  expect(s3 - s1, '(2) nach dem Weiterspielen startet die Pruefung eine Taktzeit nach s1').toBeGreaterThanOrEqual(990);
  expect(s3 - s1).toBeLessThanOrEqual(1250);
  await seite.close();
});

// PS-r: im vollen Budget kommt die Stand-Pruefung vor wartenden Pruefungen anderer Videos (F11). Rechnung: die haengende Pruefung antwortet bei tA = tPlay + 1500. Eine Pruefung startet nach einem
// Sprung erst 100 bis 140 ms nach dem Setzen von currentTime; die Spruenge x1 bis x4 (tA - 600 bis tA - 320) fuellen darum das Budget mit vier Starts S[0] bis S[3] vor tA, x5 und x6 (tA - 250) und die
// Stand-Pruefung von r1 (ab tA) warten. Plaetze werden frei bei S[0] + 1000, S[1] + 1000, S[2] + 1000, S[3] + 1000: mit Vorrang ist r1 der fuenfte Start (S[4]), danach folgen x5 und x6, ohne Vorrang
// kaemen x5 und x6 zuerst und r1 als siebter Start (aelteste letzte Pruefung zuerst).
test('PS-r: im vollen Budget kommt die Stand-Pruefung vor wartenden Pruefungen anderer Videos', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne('blende');
  await steheFrei(seite, 'r1');
  const extras = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'];
  for (const x of extras) {
    await steheFrei(seite, x);
    await seite.evaluate((i) => {
      const v = document.getElementById(i) as HTMLVideoElement;
      v.style.width = '100px';
      v.style.height = '75px';
      v.style.marginBottom = '2px';
    }, x);
  }
  await ruheSeitLetztemStart(seite, 1200);
  await setzeTest(seite, { videoVerzoegerungMs: 1500 });
  const p0 = await pruefungen(seite);
  const a = await seite.evaluate(
    async ({ schwelle, extras }) => {
      const v = document.getElementById('r1') as HTMLVideoElement;
      v.playbackRate = 4;
      const versatz = [-600, -450, -330, -320, -250, -250];
      let tPlay = 0;
      v.addEventListener(
        'play',
        () => {
          tPlay = performance.now();
          const tA = tPlay + 1500;
          extras.forEach((id, i) => setTimeout(() => ((document.getElementById(id) as HTMLVideoElement).currentTime = 1 + i * 0.3), Math.max(0, tA + versatz[i]! - performance.now())));
        },
        { once: true },
      );
      const h = await (window as any).spieleBis(v, schwelle);
      document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 0 }) }));
      return { bild: h.ct as number, ct: v.currentTime, t: h.t as number, paused: v.paused, ended: v.ended, tPlay };
    },
    { schwelle: SCHWELLE_HALT, extras },
  );
  const tA = a.tPlay + 1500;
  expect(a.paused, 'PS-r: Video steht').toBe(true);
  expect(await urteil(seite, 'r1'), 'PS-r: r1 frei beim Anhalten').toBe('frei');
  expect(a.t, 'PS-r: das Anhalten kam vor tA - 200 (r1 steht und ist frei bei tA - 200)').toBeLessThan(tA - 200);
  expect(a.ct).toBeGreaterThanOrEqual(UNTERGRENZE_HALT);
  expect(a.ct).toBeLessThanOrEqual(5.5);
  await expect.poll(() => urteil(seite, 'r1'), { timeout: 12_000, intervals: [50] }).toBe('verdeckt');
  const w = (await wechsel(seite, 'r1')).filter((x) => x.v === 'verdeckt').pop()!;
  await abwarten(2500);
  const alle = await zeiten(seite);
  const gesamt = (await pruefungen(seite)) - p0;
  const starts = alle.slice(alle.length - gesamt).map((x) => x.t);
  // starts[0] ist die haengende Pruefung (bei play), S sind alle Starts danach.
  const S = starts.slice(1);
  console.log(`chromium: PS-r Starts S relativ zu tA (ms): ${JSON.stringify(S.map((t) => Math.round(t - tA)))}, verdeckt bei ${Math.round(w.t - tA)} ms, Anhalten bei ${Math.round(a.t - tA)} ms`);
  expect(S.length, 'PS-r: mindestens fuenf Starts nach der haengenden Pruefung').toBeGreaterThanOrEqual(5);
  expect(Math.max(S[0]!, S[1]!, S[2]!, S[3]!), 'PS-r: die ersten vier Starts (x1 bis x4) liegen vor tA - 30').toBeLessThan(tA - 30);
  expect(S[4]! - S[0]!, 'PS-r: der fuenfte Start kam fruehestens 990 ms nach dem ersten (das Budget hielt zurueck)').toBeGreaterThanOrEqual(990);
  const erster = S[0]!;
  // Verlangt
  const bisVerdeckt = S.filter((t) => t <= w.t).length;
  console.log(`chromium: PS-r Starts vom ersten der vier bis verdeckt: ${bisVerdeckt}`);
  expect(bisVerdeckt, '(1) hoechstens sechs Starts bis verdeckt (mit Vorrang fuenf, ohne sieben)').toBeLessThanOrEqual(6);
  expect(w.t - a.t, '(2) verdeckt im Stand spaetestens 5000 ms nach dem Anhalten').toBeLessThanOrEqual(5000);
  const stand = await seite.evaluate(() => { const v = document.getElementById('r1') as HTMLVideoElement; return { paused: v.paused, ct: v.currentTime }; });
  expect(stand.paused && stand.ct === a.ct, '(2) r1 steht noch am selben Bild').toBe(true);
  expect(S.filter((t) => t >= erster).length, '(3) 2500 ms nach verdeckt genau sieben Starts ab S[0]').toBe(7);
  await seite.close();
});

// PS-f: natuerlicher Fall ohne Verzoegerung und ohne Testhaken. Das Video laeuft mit Geschwindigkeit 16 (Modus endbild: Testbild 0,5 bis 1,0 s, Ende bei 1,0 s; Schnitt und Ende liegen rund 31 und 62 ms nach play) so kurz, dass sein Ende in die
// Antwortzeit der Pruefung beim Abspielen faellt. Ohne die Regel bliebe das Endbild in diesem Aufbau offen: die Pruefung beim Abspielen hat das neutrale Anfangsbild gelesen, die Schnitterkennung
// laeuft waehrend einer Pruefung nicht und hat direkt danach kein Bezugsbild, im Stand prueft der Takt nicht. Mit der Regel braucht es die Antwort der laufenden Pruefung plus eine Antwortzeit des
// Erkenners (gemessen 80 bis 100 ms); 500 ms lassen Spiel unter Last. Dass das stehende Bild das Trefferbild ist, belegt das Kennfeld oben links (rot im Treffer-Abschnitt), gelesen im Ereignis `ended`.
const kennArt = (k: { r: number; g: number; b: number; rot: boolean; blau: boolean }) => (k.rot ? 'rot' : k.blau ? 'blau' : `anderes(${k.r},${k.g},${k.b})`);

test('PS-f: Trefferbild nur in den letzten Bildern, ohne Verzoegerung, Geschwindigkeit 16: verdeckt im Stand spaetestens 500 ms nach dem Ende', async () => {
  test.setTimeout(240_000);
  // Einmal vorab: enthaelt die Aufnahme das Trefferbild am Ende ueberhaupt? (f0: nie gespielt, Geschwindigkeit 1, bis ended, 300 ms warten, Kennfeld lesen.)
  {
    const s0 = await oeffne('endbild');
    await steheFrei(s0, 'f0', { schleife: false });
    const info = await s0.evaluate(async () => {
      const v = document.getElementById('f0') as HTMLVideoElement;
      v.playbackRate = 1;
      const ende = new Promise<boolean>((f) => v.addEventListener('ended', () => f(true), { once: true }));
      void v.play().catch(() => {});
      const ok = await Promise.race([ende, new Promise<boolean>((f) => setTimeout(() => f(false), 15_000))]);
      await new Promise((f) => setTimeout(f, 300));
      return { ok, k: (window as any).kennfeldJetzt(v) as { r: number; g: number; b: number; rot: boolean; blau: boolean }, duration: v.duration, ct: v.currentTime };
    });
    console.log(`chromium: PS-f Aufnahme endet mit Kennfeld ${kennArt(info.k)}, duration ${info.duration}, currentTime ${info.ct}`);
    await s0.close();
    expect(info.ok, 'PS-f: f0 lief nicht ins Ende').toBe(true);
    expect(info.k.rot, 'PS-f: die Aufnahme enthaelt das Trefferbild am Ende nicht').toBe(true);
  }
  let geprueft = false;
  const gruende: string[] = [];
  for (let versuch = 1; versuch <= 5 && !geprueft; versuch++) {
    const seite = await oeffne('endbild');
    await steheFrei(seite, 'f1', { schleife: false });
    const neutral = await kante(seite, 'f1'); // Bildschirmfoto des stehenden neutralen Bilds vor dem Abspielen (Vergleichswert)
    await ruheSeitLetztemStart(seite, 1200);
    const p0 = await pruefungen(seite);
    const r = await seite.evaluate(async () => {
      type Kenn = { r: number; g: number; b: number; rot: boolean; blau: boolean };
      const v = document.getElementById('f1') as HTMLVideoElement;
      v.playbackRate = 16;
      const lies = () => ({ k: (window as any).kennfeldJetzt(v) as Kenn, ct: v.currentTime, kante: (window as any).kanteJetzt(v) as number });
      const diag: Array<{ ms: number; k: Kenn; ct: number; kante: number }> = [];
      const ende = new Promise<{ te: number; urteil: string }>((fertig) =>
        v.addEventListener(
          'ended',
          () => {
            const te = performance.now();
            const urteil = v.getAttribute('data-veil') ?? '';
            diag.push({ ms: 0, ...lies() });
            for (const ms of [30, 60, 120, 250, 500]) setTimeout(() => diag.push({ ms, ...lies() }), ms);
            fertig({ te, urteil });
          },
          { once: true },
        ),
      );
      void v.play().catch(() => {});
      const rate = v.playbackRate;
      const e = await Promise.race([ende, new Promise<null>((f) => setTimeout(() => f(null), 15_000))]);
      await new Promise((f) => setTimeout(f, 600));
      return e ? { ...e, ct: v.currentTime, ended: v.ended, rate, diag } : null;
    });
    if (r) console.log(`chromium: PS-f Diagnose Versuch ${versuch}: ${r.diag.map((d) => `+${d.ms} ms ${kennArt(d.k)} ct ${d.ct.toFixed(3)} Kante ${d.kante.toFixed(2)}`).join(' | ')}`);
    let s1 = 0;
    if (!r || !r.ended) {
      gruende.push(`Versuch ${versuch}: das Video lief nicht ins Ende`);
    } else if (r.rate !== 16) {
      gruende.push(`Versuch ${versuch}: playbackRate ist ${r.rate}, nicht 16`);
    } else if (r.urteil !== 'frei') {
      gruende.push(`Versuch ${versuch}: beim Ereignis ended war das Urteil schon "${r.urteil}"`);
    } else if (!r.diag[0]!.k.rot) {
      const spaet = r.diag.find((d) => d.k.rot);
      if (spaet) {
        console.log(`chromium: PS-f SPAETES BILD: Kennfeld bei ended ${kennArt(r.diag[0]!.k)}, rot ab +${spaet.ms} ms`);
        gruende.push(`Versuch ${versuch}: SPAETES BILD, Kennfeld bei ended ${kennArt(r.diag[0]!.k)}, rot ab +${spaet.ms} ms`);
      } else {
        gruende.push(`Versuch ${versuch}: Kennfeld bei ended nicht rot (${kennArt(r.diag[0]!.k)}) und auch in den 500 ms danach nicht`);
      }
    } else {
      const z = await zeiten(seite);
      const n = (await pruefungen(seite)) - p0;
      const st = z.slice(z.length - n).map((x) => x.t);
      // Das Ereignis pause kommt unmittelbar vor ended: die Pruefung im Stand darf dort schon starten, darum zaehlt nur ein Start zwischen s1 und te - 5 ms als ungueltig.
      const zwischen = st.slice(1).filter((t) => t < r.te - 5);
      if (st.length === 0) gruende.push(`Versuch ${versuch}: kein Pruefungsstart seit play`);
      else if (zwischen.length > 0) gruende.push(`Versuch ${versuch}: ${zwischen.length} Pruefungsstart(s) zwischen s1 und te - 5 ms`);
      else if (r.te - st[0]! > 250) gruende.push(`Versuch ${versuch}: te - s1 = ${(r.te - st[0]!).toFixed(0)} ms (hoechstens 250)`);
      else s1 = st[0]!;
    }
    if (gruende.length >= versuch) {
      await seite.close();
      continue;
    }
    const te = r!.te;
    await expect.poll(() => urteil(seite, 'f1'), { timeout: 8000, intervals: [20] }).toBe('verdeckt');
    const w = (await wechsel(seite, 'f1')).filter((x) => x.v === 'verdeckt').pop()!;
    const z = await zeiten(seite);
    const n = (await pruefungen(seite)) - p0;
    const st = z.slice(z.length - n).map((x) => x.t);
    const s2 = st[1];
    expect(s2, 'ein zweiter Start nach dem der Pruefung beim Abspielen').toBeDefined();
    console.log(`chromium: PS-f te-s1 ${(te - s1).toFixed(0)} ms, s2-te ${(s2! - te).toFixed(0)} ms, tv-s2 ${(w.t - s2!).toFixed(0)} ms, tv-te ${(w.t - te).toFixed(0)} ms`);
    expect(w.t - te, 'verdeckt spaetestens 500 ms nach dem Ende').toBeLessThanOrEqual(500);
    expect(s2, 's2 liegt im Stand (nicht vor dem Ende)').toBeGreaterThanOrEqual(te - 5);
    // Ohne die Regel kaeme die Pruefung im Stand erst ueber eine gemeldete Schnittpruefung, fruehestens 300 ms (schnittMinMs) nach s1; mit der Regel startet sie beim Ende oder bei der Antwort von s1.
    expect(s2! - s1, `s2 - s1 unter 300 ms (s1 ${s1.toFixed(0)}, s2 ${s2!.toFixed(0)}, te ${te.toFixed(0)})`).toBeLessThan(300);
    expect(st.filter((t) => t > s1 && t <= w.t).length, 'hoechstens zwei Starts nach s1 bis verdeckt').toBeLessThanOrEqual(2);
    const stand = await seite.evaluate(() => { const v = document.getElementById('f1') as HTMLVideoElement; return { ended: v.ended, ct: v.currentTime }; });
    expect(stand.ended && stand.ct === r!.ct, 'das Video steht am selben Bild').toBe(true);
    const p2 = await pruefungen(seite);
    await abwarten(2500);
    expect(await pruefungen(seite), 'danach 2500 ms kein Start').toBe(p2);
    const nach = await kante(seite, 'f1');
    console.log(`chromium: PS-f Kante nach verdeckt ${nach.toFixed(2)} (Bildschirmfoto, neutrales Bild vor dem Abspielen ${neutral.toFixed(2)})`);
    expect(nach, 'nach verdeckt weichgezeichnet (unter 1,5, video-platz.spec.ts F6)').toBeLessThan(1.5);
    geprueft = true;
    await seite.close();
  }
  expect(geprueft, `PS-f: kein gueltiger Versuch in fuenf Laeufen: ${JSON.stringify(gruende)}`).toBe(true);
});

// PS-w (Regel PS7): zwei freie Videos in einem Dokument, beide im neutralen Abschnitt. w2 spielt ununterbrochen (Geschwindigkeit 0,8: in 3 s hoechstens 2,4 s Medienzeit, das Trefferbild
// beginnt bei 3,0 s). w1 wechselt alle 100 ms zwischen play() und pause() (30 Aufrufe in 3 s, 15 Pausen, der letzte Aufruf ist pause()).
// Rechnung ohne PS7: jede Pause gaebe eine Schuld mit Abstand 0 und Vorrang im Budget, ihr Ende reihte sofort die naechste ein; das Budget (4 Starts je 1000 ms je Dokument) liesse w1 alles
// ausser dem einen Start von w2 je Sekunde, also rund 3 je Sekunde, in 3 s etwa 9 bis 12 Starts (und w2 bekaeme nur Reste). Mit PS7 gilt: Stopp-Starts hoechstens einer je Taktzeit
// (bei t0, t0 + 1000, t0 + 2000, t0 + 3000 am Rand) und alte Starts (Sofortpruefung bei play, Abstand eine Taktzeit nach dem letzten Start) ebenso: hoechstens 7 in 3 s.
test('PS-w: Folge aus pause und play alle 100 ms: hoechstens sieben Starts des Wechslers in 3 s, das andere Video behaelt seinen Takt, die Schuld des letzten Anhaltens geht nicht verloren', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne();
  await steheFrei(seite, 'w1');
  await steheFrei(seite, 'w2');
  await ruheSeitLetztemStart(seite, 1200);
  const r = await seite.evaluate(async () => {
    const w1 = document.getElementById('w1') as HTMLVideoElement;
    const w2 = document.getElementById('w2') as HTMLVideoElement;
    const warte = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
    w2.playbackRate = 0.8;
    const t0 = performance.now();
    void w2.play().catch(() => {});
    const pausen: number[] = [];
    for (let k = 0; k < 30; k++) {
      if (k % 2 === 0) void w1.play().catch(() => {});
      else {
        w1.pause();
        pausen.push(performance.now());
      }
      await warte(100);
    }
    const gelesen = { t0, tEnde: performance.now(), pausen, ct1: w1.currentTime, ct2: w2.currentTime, w2Spielt: !w2.paused && !w2.ended, w1Steht: w1.paused };
    // w2 steht ab hier im neutralen Abschnitt: waehrend der Wartezeit nach der Folge erreichte es sonst das Trefferbild bei 3,0 s.
    const tW2Pause = performance.now();
    w2.pause();
    return { ...gelesen, tW2Pause };
  });
  // Die geschuldete Pruefung des letzten Anhaltens darf bis zu einer Taktzeit spaeter starten: erst nach 1400 ms lesen.
  await abwarten(1400);
  const z = await zeiten(seite);
  const von = r.t0 - 20;
  const bis = r.t0 + 3000;
  const s1 = z.filter((x) => x.kennung === 'w1' && x.t >= von && x.t <= bis).map((x) => x.t);
  const s2 = z.filter((x) => x.kennung === 'w2' && x.t >= von && x.t <= bis).map((x) => x.t);
  const luecken = s2.slice(1).map((t, i) => t - s2[i]!);
  console.log(`chromium: PS-w Starts w1 im Fenster: ${s1.length} (ohne PS7 etwa 9 bis 12), w2: ${s2.length}, Luecken w2 ${JSON.stringify(luecken.map(Math.round))}, Pausen ${r.pausen.length}`);
  // Harte Voraussetzungen
  const ev = await ereignisse(seite, 'w1');
  expect(ev.filter((e) => e.n === 'pause' && e.t >= von && e.t <= r.tEnde + 50).length, 'PS-w: mindestens 12 pause-Ereignisse von w1 im Fenster').toBeGreaterThanOrEqual(12);
  expect(r.w2Spielt, 'PS-w: w2 lief die ganze Zeit').toBe(true);
  expect((await ereignisse(seite, 'w2')).filter((e) => e.n === 'pause' && e.t >= von && e.t < r.tW2Pause), 'PS-w: w2 wurde vor dem Ende der Folge nie angehalten').toEqual([]);
  expect(r.ct1, 'PS-w: w1 blieb im neutralen Abschnitt').toBeLessThan(2.5);
  expect(r.ct2, 'PS-w: w2 blieb im neutralen Abschnitt').toBeLessThan(2.8);
  expect((await wechsel(seite, 'w1')).concat(await wechsel(seite, 'w2')).filter((w) => w.v === 'verdeckt'), 'PS-w: beide Videos blieben frei, kein Treffer').toEqual([]);
  expect(await urteil(seite, 'w1')).toBe('frei');
  expect(await urteil(seite, 'w2')).toBe('frei');
  // Verlangt
  expect(s1.length, '(1) hoechstens sieben Starts von w1 in 3 s').toBeLessThanOrEqual(7);
  expect(s2.length, '(2) mindestens zwei Starts von w2').toBeGreaterThanOrEqual(2);
  for (const l of luecken) expect(l, '(2) keine Luecke von w2 ueber eine Taktzeit plus 250 ms').toBeLessThanOrEqual(1000 + 250);
  const letzte = ev.filter((e) => e.n === 'pause').pop()!;
  const nachLetzter = z.filter((x) => x.kennung === 'w1' && x.t >= letzte.t - 5).map((x) => x.t);
  expect(nachLetzter.length, '(3) nach dem letzten pause() startet eine Pruefung von w1').toBeGreaterThanOrEqual(1);
  const sStand = nachLetzter[0]!;
  console.log(`chromium: PS-w (3) erster Start nach dem letzten pause: ${Math.round(sStand - letzte.t)} ms danach`);
  expect(sStand - letzte.t, '(3) und zwar spaetestens eine Taktzeit plus 300 ms danach').toBeLessThanOrEqual(1000 + 300);
  // Die vom letzten play offene Sofortpruefung (alter Grund) bleibt bestehen und darf nach dem Stopp-Start noch einmal starten (PS6): hoechstens ein weiterer Start, danach 1500 ms Ruhe.
  await abwarten(2800);
  const alle3 = (await zeiten(seite)).filter((x) => x.kennung === 'w1' && x.t >= letzte.t - 5).map((x) => x.t);
  console.log(`chromium: PS-w (3) Starts nach dem letzten pause: ${alle3.length}, ms nach dem Ereignis ${JSON.stringify(alle3.map((t) => Math.round(t - letzte.t)))}`);
  expect(alle3.length, '(3) hoechstens ein weiterer Start nach dem ersten').toBeLessThanOrEqual(2);
  expect(await jetztSeite(seite) - alle3[alle3.length - 1]!, '(3) ab dem letzten Start mindestens 1500 ms keiner mehr').toBeGreaterThanOrEqual(1500);
  await seite.close();
});

// PS-x (Regel PS7): Spruenge im Stand bei offener Schuld. x1 laeuft frei im neutralen Abschnitt und wird angehalten; im selben Aufruf kommt der erste Sprung, danach alle 30 ms einer (Schrittweite
// 0,01 s, 2 s lang, alle im neutralen Abschnitt). 30 ms liegen unter jeder Antwortzeit einer Pruefung (rund 80 ms): jede Antwort trifft auf einen neuen Sprung und tilgt die Schuld nicht
// (tilgtStoppSchuld verlangt unveraenderten Sprungzaehler), die Schuld bleibt die ganze Zeit offen. Rechnung mit PS7: Stopp-Starts bei etwa t0 und t0 + 1000 (und t0 + 2000 am Rand), Starts
// nach alter Regel (Sofortpruefung des seeked) bei fruehAlt und eine Taktzeit danach: hoechstens 5 in 2000 ms. Ohne PS7 nimmt jede Antwort sofort den naechsten Stopp-Start, bis das Budget
// greift (4 je Sekunde): rund 8.
test('PS-x: Spruenge im Stand bei offener Schuld: hoechstens fuenf Starts in 2000 ms, nichts startet spaeter als vor der Regel, danach holt eine Pruefung die Schuld nach und es herrscht Ruhe', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne();
  await neuesVideo(seite, { id: 'x1', autoplay: true });
  await expect.poll(() => urteil(seite, 'x1'), { timeout: 30_000, intervals: [100] }).toBe('frei');
  await expect
    .poll(
      async () => {
        const ct = await seite.evaluate(() => (document.getElementById('x1') as HTMLVideoElement).currentTime);
        const zz = await zeiten(seite);
        const her = zz.length ? (await jetztSeite(seite)) - zz[zz.length - 1]!.t : 0;
        return ct >= 0.3 && ct <= 1.0 && her >= 450 && her <= 700;
      },
      { timeout: 30_000, intervals: [20] },
    )
    .toBe(true);
  const r = await seite.evaluate(async () => {
    const v = document.getElementById('x1') as HTMLVideoElement;
    const warte = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
    const st = JSON.parse(document.documentElement.dataset.veilStatus ?? '{}') as { videoZeiten?: Array<{ t: number; kennung?: string }> };
    const letzter = (st.videoZeiten ?? []).filter((x) => x.kennung === 'x1').pop();
    v.pause();
    const t0 = performance.now();
    const her = letzter ? t0 - letzter.t : -1; // Zeit seit dem letzten Start beim Anhalten (die Status-Eintraege tragen die Kennung)
    const basis = Math.min(v.currentTime, 1.0);
    v.currentTime = basis + 0.3; // der erste Sprung im selben Aufruf
    let k = 1;
    while (performance.now() - t0 < 2000) {
      await warte(30);
      v.currentTime = basis + 0.3 + 0.01 * (k++ % 50);
    }
    return { t0, tEnde: performance.now(), spruenge: k, her, ctEnde: v.currentTime };
  });
  // Die geschuldete Pruefung darf bis zu einer Taktzeit spaeter starten: erst nach 1400 ms lesen.
  await abwarten(1400);
  const zz = await zeiten(seite);
  const x1 = zz.filter((x) => x.kennung === 'x1').map((x) => x.t);
  const starts = x1.filter((t) => t >= r.t0 - 5 && t <= r.t0 + 2000);
  console.log(`chromium: PS-x her ${r.her.toFixed(0)} ms, Starts in 2000 ms nach dem Anhalten: ${starts.length} (ohne PS7 etwa 8), Spruenge ${r.spruenge}, ms nach dem Anhalten ${JSON.stringify(x1.filter((t) => t >= r.t0 - 5).map((t) => Math.round(t - r.t0)))}`);
  expect(r.her, 'PS-x: beim Anhalten war ein letzter Start bekannt').toBeGreaterThanOrEqual(0);
  expect(r.ctEnde, 'PS-x: alle Spruenge im neutralen Abschnitt').toBeLessThan(2.5);
  expect((await wechsel(seite, 'x1')).filter((w) => w.v === 'verdeckt'), 'PS-x: kein Treffer, das Video blieb frei').toEqual([]);
  const seeked = (await ereignisse(seite, 'x1')).filter((e) => e.n === 'seeked' && e.t >= r.t0);
  expect(seeked.length, 'PS-x: mindestens zehn seeked im Fenster').toBeGreaterThanOrEqual(10);
  expect(starts.length, 'hoechstens fuenf Starts in 2000 ms nach dem Anhalten').toBeLessThanOrEqual(5);
  // Nichts startet spaeter als vor der Regel: der erste Start spaetestens bei t0 + (1000 - her) + 250, kein Abstand im Fenster der Spruenge ueber eine Taktzeit plus 250 ms.
  const ab = x1.filter((t) => t >= r.t0 - 5);
  expect(ab.length, 'PS-x: mindestens ein Start nach dem Anhalten').toBeGreaterThanOrEqual(1);
  expect(ab[0]! - r.t0, 'der erste Start spaetestens eine Taktzeit nach dem letzten Start plus 250 ms').toBeLessThanOrEqual(Math.max(0, 1000 - r.her) + 250);
  const imFenster = ab.filter((t) => t <= r.tEnde);
  for (let i = 1; i < imFenster.length; i++) expect(imFenster[i]! - imFenster[i - 1]!, 'kein Abstand ueber eine Taktzeit plus 250 ms im Fenster der Spruenge').toBeLessThanOrEqual(1000 + 250);
  const letztes = seeked[seeked.length - 1]!;
  const nach = x1.filter((t) => t >= letztes.t - 5);
  expect(nach.length, 'nach dem letzten seeked startet eine Pruefung').toBeGreaterThanOrEqual(1);
  expect(nach[0]! - letztes.t, 'und zwar spaetestens eine Taktzeit plus 300 ms danach').toBeLessThanOrEqual(1000 + 300);
  // Die vom letzten seeked offene Sofortpruefung (alter Grund) darf nach dem Stopp-Start noch einmal starten (PS6): hoechstens ein weiterer Start, danach 1500 ms Ruhe.
  await abwarten(1500);
  const alle3 = (await zeiten(seite)).filter((x) => x.kennung === 'x1' && x.t >= letztes.t - 5).map((x) => x.t);
  console.log(`chromium: PS-x Starts nach dem letzten seeked: ${alle3.length}, ms nach dem Ereignis ${JSON.stringify(alle3.map((t) => Math.round(t - letztes.t)))}`);
  expect(alle3.length, 'hoechstens ein weiterer Start nach dem ersten').toBeLessThanOrEqual(2);
  expect(await jetztSeite(seite) - alle3[alle3.length - 1]!, 'ab dem letzten Start mindestens 1500 ms keiner mehr').toBeGreaterThanOrEqual(1500);
  await seite.close();
});

// PS-y (Regel PS7): eine Schuld, die allein auf ihren Stopp-Zeitpunkt wartet. y1 laeuft frei im neutralen Abschnitt (Geschwindigkeit 1). Festgelegte Phase: auf einen Start s1 warten, dann in einem
// Seitenaufruf mit Zeitgebern: pause() bei ta (ta - s1 zwischen 780 und 980 ms), play() bei ta + 300, pause() bei ta + 600, danach 3000 ms nichts.
// Rechnung: der erste Stopp-Start kommt bei ta (letzterStopp = ta, der Bezug bleibt s1); play bei ta + 300 liegt nach s1 + 1000, seine Pruefung startet sofort nach der alten Regel; das zweite
// Anhalten erzeugt eine Schuld ohne alten Grund, ihr Start ist fruehestens ta + 1000. Ohne PS7 ist (3) rot (Start beim zweiten Anhalten), fehlt der Zeitgeber fuer den Stopp-Grund, ist (4) rot.
test('PS-y: Schuld ohne alten Grund wartet auf ihren Stopp-Zeitpunkt (ta + 1000) und startet dann genau einmal', async () => {
  test.setTimeout(240_000);
  let gueltig = false;
  const gruende: string[] = [];
  for (let versuch = 0; versuch < 3 && !gueltig; versuch++) {
    const seite = await oeffne();
    await neuesVideo(seite, { id: 'y1', autoplay: true });
    await expect.poll(() => urteil(seite, 'y1'), { timeout: 30_000, intervals: [100] }).toBe('frei');
    // Ein Start, der hoechstens 120 ms her ist, im neutralen Anfang des Films (Medienzeit 0,2 bis 1,3 s).
    let her = -1;
    await expect
      .poll(
        async () => {
          const zz = (await zeiten(seite)).filter((x) => x.kennung === 'y1');
          if (!zz.length) return false;
          const h = (await jetztSeite(seite)) - zz[zz.length - 1]!.t;
          const ct = await seite.evaluate(() => (document.getElementById('y1') as HTMLVideoElement).currentTime);
          her = h;
          return h >= 0 && h <= 120 && ct >= 0.2 && ct <= 1.3;
        },
        { timeout: 40_000, intervals: [10] },
      )
      .toBe(true);
    const r = await seite.evaluate(async (h) => {
      const v = document.getElementById('y1') as HTMLVideoElement;
      const warte = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
      const delay = 880 - h;
      setTimeout(() => v.pause(), delay);
      setTimeout(() => void v.play().catch(() => {}), delay + 300);
      setTimeout(() => v.pause(), delay + 600);
      await warte(delay + 600 + 3000);
      return { ct: v.currentTime, steht: v.paused };
    }, her);
    const ev = (await ereignisse(seite, 'y1')).filter((e) => e.n === 'pause' || e.n === 'play');
    const pausen = ev.filter((e) => e.n === 'pause');
    const ta = pausen[0]?.t;
    const tPlay = ev.find((e) => ta !== undefined && e.n === 'play' && e.t > ta)?.t;
    const tPause2 = pausen[1]?.t;
    const z = (await zeiten(seite)).filter((x) => x.kennung === 'y1').map((x) => x.t);
    const vor = z.filter((t) => ta !== undefined && t < ta - 5);
    const s1 = vor[vor.length - 1];
    if (ta === undefined || tPlay === undefined || tPause2 === undefined || s1 === undefined || ta - s1 < 780 || ta - s1 > 980 || r.ct >= 2.8) {
      gruende.push(`Versuch ${versuch + 1}: ta - s1 = ${ta !== undefined && s1 !== undefined ? Math.round(ta - s1) : 'n/a'}, ct ${r.ct.toFixed(2)}`);
      await seite.close();
      continue;
    }
    gueltig = true;
    console.log(`chromium: PS-y ta - s1 ${Math.round(ta - s1)} ms, Starts relativ zu ta: ${JSON.stringify(z.filter((t) => t >= ta - 5).map((t) => Math.round(t - ta)))}, tPlay ${Math.round(tPlay - ta)}, tPause2 ${Math.round(tPause2 - ta)}`);
    expect(z.some((t) => t >= ta - 5 && t <= ta + 150), '(1) ein Start in [ta - 5, ta + 150]').toBe(true);
    expect(z.some((t) => t >= tPlay - 5 && t <= tPlay + 150), '(2) ein Start in [tPlay - 5, tPlay + 150]').toBe(true);
    expect(z.filter((t) => t >= tPause2 - 5 && t <= ta + 990), '(3) kein Start zwischen dem zweiten Anhalten und ta + 990').toEqual([]);
    const sStopp = z.find((t) => t >= ta + 995 && t <= ta + 1300);
    expect(sStopp, '(4) ein Start in [ta + 995, ta + 1300]').toBeDefined();
    expect(z.filter((t) => t > sStopp! + 5 && t <= sStopp! + 1500), '(5) danach 1500 ms kein weiterer Start').toEqual([]);
    expect(await urteil(seite, 'y1'), '(6) y1 blieb frei').toBe('frei');
    expect((await wechsel(seite, 'y1')).filter((w) => w.v === 'verdeckt'), '(6) kein Treffer').toEqual([]);
    await seite.close();
  }
  expect(gueltig, `PS-y: kein gueltiger Versuch in drei Laeufen: ${JSON.stringify(gruende)}`).toBe(true);
});

// PS-z (Regel PS7): eine nachgeholte Schuld verschiebt den Bezug nicht. z1 laeuft frei im neutralen Abschnitt (Geschwindigkeit 1) und wird aus dem Bild gescrollt (tAus); 150 ms spaeter pause()
// (tPause, kaum Medienlauf, damit der Bildwaechter nach dem Wiedereintritt keinen Schnitt meldet: mit Schnitt galte der Abstand 300 ms statt einer Taktzeit und der Fall trennte nicht), 1450 ms
// warten, wieder ins Bild (tEin), 400 ms danach play() (tPlay), 300 ms danach pause(), 1400 ms warten. Rechnung: ausserhalb des Bilds ist das Video nicht pruefbar, die Schuld des Anhaltens bleibt
// bestehen (PS4); beim Sichtbarwerden holt fordereStopp sie als Stopp-Start nach, der den Bezug nicht verschiebt. Der letzte gewoehnliche Start liegt dann mehr als 1600 ms zurueck, die Pruefung
// bei play startet also sofort, wie vor der Regel PS. Mit verschobenem Bezug (der behobene Fehler) laege der Start bei play erst bei tEin + 1000, also rund 600 ms nach tPlay.
test('PS-z: eine beim Sichtbarwerden nachgeholte Schuld verschiebt den Bezug nicht, die Pruefung bei play startet sofort', async () => {
  test.setTimeout(150_000);
  const seite = await oeffne();
  await neuesVideo(seite, { id: 'z1', autoplay: true });
  await expect.poll(() => urteil(seite, 'z1'), { timeout: 30_000, intervals: [100] }).toBe('frei');
  await expect
    .poll(async () => seite.evaluate(() => { const ct = (document.getElementById('z1') as HTMLVideoElement).currentTime; return ct >= 0.2 && ct <= 0.5; }), { timeout: 30_000, intervals: [20] })
    .toBe(true);
  const r = await seite.evaluate(async () => {
    const v = document.getElementById('z1') as HTMLVideoElement;
    const warte = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
    window.scrollTo(0, 2800); // das Video liegt oben, der Abstand darunter ist 3000 px hoch (wie video.spec.ts e)
    const tAus = performance.now();
    await warte(150);
    v.pause();
    const tPause = performance.now();
    const ctPause = v.currentTime;
    await warte(1450);
    window.scrollTo(0, 0);
    const tEin = performance.now();
    await warte(400);
    void v.play().catch(() => {});
    const tPlay = performance.now();
    const ctPlay = v.currentTime;
    await warte(300);
    v.pause();
    await warte(1400);
    return { tAus, tPause, tEin, tPlay, ctPause, ctPlay, ctEnde: v.currentTime };
  });
  await abwarten(300);
  const z = (await zeiten(seite)).filter((x) => x.kennung === 'z1').map((x) => x.t);
  console.log(`chromium: PS-z Starts von z1 relativ zu tEin (ms): ${JSON.stringify(z.filter((t) => t >= r.tAus - 1500).map((t) => Math.round(t - r.tEin)))}, tAus ${Math.round(r.tAus - r.tEin)}, tPause ${Math.round(r.tPause - r.tEin)}, tPlay ${Math.round(r.tPlay - r.tEin)}, Medienzeit bei tPause ${r.ctPause.toFixed(2)}, bei tPlay ${r.ctPlay.toFixed(2)}`);
  expect(z.filter((t) => t >= r.tAus + 300 && t <= r.tEin - 5), '(1) Voraussetzung: kein Start von z1 ausserhalb des Bilds (tAus + 300 bis tEin - 5)').toEqual([]);
  const beiEin = z.filter((t) => t >= r.tEin - 5 && t <= r.tPlay - 5);
  expect(beiEin.length, '(2) genau ein Start zwischen dem Sichtbarwerden und play').toBe(1);
  expect(beiEin[0]! <= r.tEin + 300, '(2) und er liegt beim Sichtbarwerden (nachgeholte Schuld)').toBe(true);
  const beiPlay = z.filter((t) => t >= r.tPlay - 5 && t <= r.tPlay + 150);
  expect(beiPlay.length, '(3) die Pruefung bei play startet sofort').toBeGreaterThanOrEqual(1);
  expect(z.filter((t) => t > beiPlay[0]! && t <= r.tPlay + 290), '(3b) Schnitt-Weg aktiv, Aufbau trennt nicht').toEqual([]);
  expect(r.ctEnde, '(4) z1 blieb im neutralen Abschnitt').toBeLessThan(2.5);
  expect((await wechsel(seite, 'z1')).filter((w) => w.v === 'verdeckt'), '(4) z1 blieb frei').toEqual([]);
  await seite.close();
});
