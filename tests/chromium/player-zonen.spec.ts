// Chromium: Regel PZ (Player-Riegel unter Zonen-Leinwand und Kopie des Standbilds), eigene Datei neben player.spec.ts. Die Faelle stehen hier und nicht in
// player.spec.ts, weil diese Datei seriell laeuft (ein roter Fall ueberspringt dort die folgenden) und die Faelle hier einzeln belegt werden sollen.
// Diese Datei laeuft NICHT seriell: kein `test.describe.configure({ mode: 'serial' })`. playwright.config.ts hat workers: 1; nach einem roten Fall startet
// Playwright den Arbeiter neu und faehrt die beforeAll-Haken erneut. Das traegt, weil beforeAll Profil, Kontext, Erweiterung und Pack frisch herstellt,
// afterAll alles aufraeumt und jeder Fall seine Einstellungen (setzeEinstellungen) und seine Seite (pzOeffne) selbst herstellt und nichts von einem
// vorangehenden Fall erbt. Die Haken der Hilfen (importierePack, entfernePack) sind hier eigene Kopien aus player.spec.ts.
// Befehle: ein Fall `npx playwright test tests/chromium/player-zonen.spec.ts -g "PZ-a\)"` (die Klammer trennt `PZ-i\)` von `PZ-i2)`, `PZ-c\)` von `PZ-c2)`),
// alle Faelle `npx playwright test tests/chromium/player-zonen.spec.ts`.
// Faelle: PZ-a bis PZ-h, PZ-c2, PZ-i, PZ-i2 und PZ-j (die Seite blendet das Video selbst aus: der eine Ausschluss der Regel).
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mitReitern } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const EINST = { pause: false, quiz: { verweigern: 0, freilegenMs: 10000 }, erwachsen: { an: true, komplettErsatz: false, erkennenAmInhalt: true, eigeneSeiten: ['127.0.0.1'] } };
const bauModul = '../../scripts/pack/baue-pack.mjs';
const inhaltModul = '../../scripts/pack/dummy-inhalte.mjs';

let profil: string;
let ordner: string;
let packPfad: string;
let context: BrowserContext;
let worker: Worker;
let erweiterungsId = '';
let fragen: any[] = [];
const optionsUrl = () => `chrome-extension://${erweiterungsId}/options.html`;

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-player-zonen-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-player-zonen-pack-'));
  const bau = (await import(bauModul)) as { baueDummyPack(o?: unknown): Promise<{ bytes: Uint8Array }> };
  const inhalt = (await import(inhaltModul)) as { DUMMY_QUIZ: { fragen: any[] } };
  fragen = inhalt.DUMMY_QUIZ.fragen.filter((f) => f.art === 'wissen' || f.art === 'allgemein');
  packPfad = path.join(ordner, 'dummy.miapack');
  await writeFile(packPfad, (await bau.baueDummyPack({ quiz: { version: 1, fragen } })).bytes);
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`, '--host-resolver-rules=MAP *.veil-erwachsen.test 127.0.0.1', '--autoplay-policy=no-user-gesture-required'],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  erweiterungsId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});

async function setzeEinstellungen(neu: Record<string, unknown>) {
  await worker.evaluate(async (n) => {
    const api = (globalThis as any).chrome;
    const alt = (await api.storage.local.get('einstellungen')).einstellungen ?? {};
    await api.storage.local.set({ einstellungen: { ...alt, ...n } });
  }, neu);
}
async function importierePack(pfad: string = packPfad) {
  // Das Mia Pack wartet auf den Einstieg (Entscheidung 133): erledigt setzen.
  await worker.evaluate((e) => (globalThis as any).chrome.storage.local.set({ einstieg: e }), { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 });
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(optionsUrl());
    await s.locator('#datei').setInputFiles(pfad);
    await s.locator('#annehmen').click();
    await expect(s.locator('#meldung')).toContainText('The pack is in', { timeout: 30_000 });
    await s.evaluate(() => (globalThis as any).chrome.storage.local.set({ quizWarnungGesehen: true }));
  } finally {
    await s.close();
  }
}
async function entfernePack() {
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(optionsUrl());
    await s.locator('#entfernen').click();
    await s.locator('#entfernen-ja').click();
    await expect(s.locator('#entfernen')).toBeHidden({ timeout: 15_000 });
  } finally {
    await s.close();
  }
}

type Abbild = any;
const abbild = (s: Page): Promise<Abbild | null> =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-riegel');
    return a ? JSON.parse(a) : null;
  });
const hostDa = (s: Page) => s.evaluate(() => document.querySelector('[data-veil-riegel-host]') !== null);
async function bis(s: Page, prueft: (a: Abbild) => boolean, frist = 10_000): Promise<Abbild> {
  let letzter: Abbild | null = null;
  await expect
    .poll(async () => ((letzter = await abbild(s)), !!letzter && prueft(letzter)), { timeout: frist, intervals: [50] })
    .toBe(true);
  return letzter;
}
const riegelOffen = (s: Page) => bis(s, (a) => a.offen && a.zustand === 'frage');
const mitte = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
async function loese(s: Page) {
  const a = await riegelOffen(s);
  const f = fragen.find((q) => q.id === a.frage.id);
  const ziel = a.antworten.find((b: any) => b.text === f.antworten[f.richtig]);
  const m = mitte(ziel);
  await s.mouse.click(m.x, m.y);
  await expect.poll(() => hostDa(s), { timeout: 10_000 }).toBe(false);
}
const video = (s: Page, id: string) =>
  s.evaluate((i) => {
    const v = (window as any).findeVideo(i) as HTMLVideoElement;
    return { paused: v.paused, t: v.currentTime, muted: v.muted, ended: v.ended };
  }, id);

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Regel PZ: der Player-Riegel sieht ein Video, dessen Deckkraft 0 vom Schleier selbst stammt (vor dem Urteil, unter der Zonen-Leinwand, unter der Kopie
// des Standbilds), als sichtbar. Seite: tests/fixtures/erwachsen-player-zonen.html (ein Hauptvideo #haupt, Film zur Laufzeit aufgenommen, blob), auf
// 127.0.0.1 (dort gibt es das Riegel-Abbild). Das Treffer-Video braucht das Testbild IMG_0260.jpg aus ../05 Testbilder/nsfw (wie video-zonen.spec.ts);
// ohne Testbilder (VEIL_OHNE_TESTBILDER=1) werden die Faelle mit Treffer laut uebersprungen.
// Jeder Titel beginnt mit "PZ-" und einem Buchstaben, danach eine schliessende Klammer: `-g "PZ-a\)"` trifft genau einen Fall, `-g "PZ-"` alle.
// Die Datei laeuft nicht seriell (siehe Kopf): ein roter Fall ueberspringt die folgenden nicht. Jeder Fall stellt Einstellungen und Seite selbst her und
// verlaesst sich auf keinen vorangehenden Fall; das Pack stellt der beforeAll des describe frisch her.
// `-g "PZ-i\)"` trifft nur PZ-i, nicht PZ-i2 (die Klammer folgt dem Buchstaben); `-g "PZ-i"` traefe beide.
// ---------------------------------------------------------------------------------------------------------------------------------------------
const PZ_BILD = 'IMG_0260.jpg';
const PZ_OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';
let pzBilderDa = false;
const pzSeite = (abfrage: string) => `http://127.0.0.1:${port}/erwachsen-player-zonen.html?${abfrage}`;
const pzEinst = (modus: 'zonen' | 'ganz') => ({ ...EINST, video: modus, ruhig: false, ausnahmen: [] as string[] });

async function pzOeffne(abfrage: string): Promise<Page> {
  const s = mitReitern(await context.newPage());
  await s.goto(pzSeite(abfrage));
  await s.waitForFunction(() => document.documentElement.dataset.filmBereit === '1', null, { timeout: 60_000 });
  return s;
}
const pzStand = (s: Page) =>
  s.evaluate(() => {
    const v = document.getElementById('haupt') as HTMLVideoElement;
    return { veil: v.getAttribute('data-veil'), leinwand: v.hasAttribute('data-veil-leinwand'), kopie: v.hasAttribute('data-veil-kopie'), paused: v.paused, t: v.currentTime, deckkraft: getComputedStyle(v).opacity };
  });
async function pzBisUrteil(s: Page, prueft: (x: Awaited<ReturnType<typeof pzStand>>) => boolean, frist = 30_000) {
  await expect.poll(async () => prueft(await pzStand(s)), { timeout: frist, intervals: [50] }).toBe(true);
}
const pzZensiert = (x: { veil: string | null; leinwand: boolean }) => x.veil === 'zensiert' && x.leinwand;
const pzJetzt = (s: Page) => s.evaluate(() => performance.now());
const pzBeiPlay = (s: Page) => s.evaluate(() => (window as any).__pzBeiPlay ?? null);
const pzStoss = (s: Page) => s.evaluate(() => (window as any).__pzStoss());
const pzKarte = (s: Page, frist = 3000) => bis(s, (a) => a.offen && a.zustand === 'frage', frist);
// Karte nach einem play() der Seite: bis zu 15 s warten, dann die Zeit der Seite im Augenblick des Fundes lesen (dieselbe Uhr wie __pzBeiPlay.t,
// performance.now() der Seite) und pruefen: hoechstens 3000 ms nach dem play()-Aufruf. Gibt den Stand des play()-Aufrufs zurueck.
async function pzKarteNachPlay(s: Page, text: string) {
  await pzKarte(s, 15_000);
  const jetzt = await pzJetzt(s);
  const spiel = await pzBeiPlay(s);
  expect(spiel, `${text}: die Seite hat play() gerufen`).not.toBeNull();
  expect(jetzt - spiel.t, `${text}: Karte hoechstens 3000 ms nach play() (play bei ${spiel.t} ms, Karte gesehen bei ${jetzt} ms der Seitenuhr)`).toBeLessThanOrEqual(3000);
  return spiel;
}
// Lage des Protokolls eines Videos ab Zeit ab: Zahl der Eintraege und der verworfenen (Obergrenze der Fixture)
const pzProtokollLage = (s: Page, ab: number | null, id: 'haupt' | 'klein') =>
  s.evaluate(
    ([a, i]) => {
      const w = window as any;
      const p = (i === 'klein' ? w.__pzProtokollKlein : w.__pzProtokoll) as { t: number }[];
      return { anzahl: p.filter((e) => typeof a !== 'number' || e.t >= a).length, verworfen: w.__pzVerworfen[i as string] as number };
    },
    [ab, id],
  );
async function pzProtokollDa(s: Page, text: string, ab: number | null, id: 'haupt' | 'klein') {
  const lage = await pzProtokollLage(s, ab, id);
  expect(lage.anzahl, `${text}: das Protokoll von ${id} hat ab ${ab} keinen Eintrag ("nie offen" waere leer bestanden)`).toBeGreaterThan(0);
  expect(lage.verworfen, `${text}: beim Protokoll von ${id} wurden Eintraege verworfen (Obergrenze): der Anfang fehlt`).toBe(0);
}
async function pzKeinOffen(s: Page, text: string, ab?: number, id: 'haupt' | 'klein' = 'haupt') {
  await pzProtokollDa(s, text, ab ?? null, id);
  const offen = (await s.evaluate(([a, i]) => (window as any).__pzOffen(a, i), [ab ?? null, id])) as unknown[];
  expect(offen.length, `${text}: Bilder, auf denen das Video ${id} offen stand (erste drei): ${JSON.stringify(offen.slice(0, 3))}`).toBe(0);
}
// Bilder ab Zeit ab, in denen das Video kein data-veil hatte und sichtbar war (ungeprueft sichtbar)
async function pzKeinUngeprueftSichtbar(s: Page, text: string, id: 'haupt' | 'klein', ab = 0) {
  await pzProtokollDa(s, text, ab, id);
  const liste = (await s.evaluate(([a, i]) => (window as any).__pzOhneUrteilSichtbar(a, i), [ab, id])) as unknown[];
  expect(liste.length, `${text}: Bilder, auf denen ${id} ohne Urteil sichtbar stand (erste drei): ${JSON.stringify(liste.slice(0, 3))}`).toBe(0);
}
// Steht Mias Abdeckung (Host data-veil-standbild) ueber dem Video mit dieser Kennung?
const pzAbdeckt = (s: Page, id: string) =>
  s.evaluate((i) => {
    const e = document.getElementById(i);
    if (!e) return false;
    const v = e.getBoundingClientRect();
    return [...document.querySelectorAll('[data-veil-standbild]')].some((h) => {
      const r = h.getBoundingClientRect();
      return r.left <= v.left + 1 && r.top <= v.top + 1 && r.right >= v.right - 1 && r.bottom >= v.bottom - 1;
    });
  }, id);
// Stand beider Videos (Urteil, Leinwand, Kopie, Deckkraft, Spielstand), nur fuer Fehlermeldungen
const pzBeide = (s: Page) =>
  s.evaluate(() =>
    ['haupt', 'klein'].map((i) => {
      const v = document.getElementById(i) as HTMLVideoElement | null;
      return v ? { id: i, veil: v.getAttribute('data-veil'), leinwand: v.hasAttribute('data-veil-leinwand'), kopie: v.hasAttribute('data-veil-kopie'), deckkraft: getComputedStyle(v).opacity, paused: v.paused } : { id: i, da: false };
    }),
  );
const pzHostZahl = (s: Page) => s.evaluate(() => document.querySelectorAll('[data-veil-standbild]').length);

// Pack frisch einsetzen (mit Freischaltung der Vorschau, sonst gibt es keine Abdeckung): ein vorhandenes Pack zuerst entfernen.
async function pzPackFrisch() {
  const da = await worker.evaluate(async () => !!(await (globalThis as any).chrome.storage.local.get('pack')).pack);
  if (da) await entfernePack();
  await importierePack(packPfad);
}

test.describe('Regel PZ: Riegel unter Leinwand und Kopie', () => {
  test.beforeAll(async () => {
    const antwort = await fetch(`http://127.0.0.1:${port}/api/testbilder?satz=nsfw`);
    const liste = ((await antwort.json()) as { bilder: string[] }).bilder;
    pzBilderDa = liste.includes(PZ_BILD);
    if (!pzBilderDa && !PZ_OHNE_TESTBILDER) throw new Error(`Testbild ${PZ_BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
    await pzPackFrisch();
  });

  // Grundlage der Faelle a, b, e: Abdeckung steht (auch nach einem Stoss), Klick auf Abspielen sperrt.
  test('PZ-a) Treffer unter der Zonen-Leinwand, pausiert: die Abdeckung steht auch nach einem Stoss, der Klick auf Abspielen sperrt', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer');
    try {
      await pzBisUrteil(s, pzZensiert);
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.waitForTimeout(300); // mehr als ZIEL_ZEIT_MS (50 ms): die Zielmenge des Players ist neu zu rechnen
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'nach dem Stoss steht die Abdeckung noch').toBe(true);
      await s.locator('#spiel').click();
      await pzKarte(s);
      const v = await video(s, 'haupt');
      expect(v.paused, 'gesperrt, pausiert').toBe(true);
      expect(v.t, 'nicht angelaufen').toBeLessThan(0.3);
      expect((await pzBeiPlay(s))?.leinwand, 'der Klick kam unter der Leinwand').toBe(true);
      await pzKeinOffen(s, 'PZ-a');
      expect(await pzAbdeckt(s, 'haupt'), 'die Abdeckung steht weiter').toBe(true);
    } finally {
      await s.close();
    }
  });

  test('PZ-b) Gegenprobe, ganzes Video verdeckt (Modus ganz, keine Leinwand): Abdeckung, Karte beim Klick, pausiert', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('ganz'));
    const s = await pzOeffne('clip=treffer');
    try {
      await pzBisUrteil(s, (x) => x.veil === 'verdeckt');
      expect((await pzStand(s)).leinwand, 'im Modus ganz gibt es keine Leinwand').toBe(false);
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'nach dem Stoss steht die Abdeckung noch').toBe(true);
      await s.locator('#spiel').click();
      await pzKarte(s);
      const v = await video(s, 'haupt');
      expect(v.paused).toBe(true);
      expect(v.t).toBeLessThan(0.3);
    } finally {
      await s.close();
    }
  });

  // Das Urteil kommt NACH dem Klick (play() bei loadeddata). Die Sperre haelt, auch wenn das Urteil danach die Leinwand bringt.
  test('PZ-c) Abspielen vor dem Urteil: Karte, danach kommt das Urteil, die Sperre haelt auch nach einem Stoss', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&spiel=sofort');
    try {
      const spiel = await pzKarteNachPlay(s, 'PZ-c');
      expect(spiel.veil, 'Phase: play() kam vor dem Urteil (kein data-veil)').toBeNull();
      const v = await video(s, 'haupt');
      expect(v.paused).toBe(true);
      expect(v.t, 'nicht angelaufen').toBeLessThan(0.3);
      await pzBisUrteil(s, (x) => pzZensiert(x) || x.veil === 'verdeckt', 5000);
      await s.waitForTimeout(1000);
      await pzStoss(s);
      await s.waitForTimeout(250);
      const a = await abbild(s);
      expect(a?.offen && a?.zustand === 'frage', 'die Karte steht noch').toBe(true);
      expect((await video(s, 'haupt')).paused, 'weiter pausiert').toBe(true);
      expect(await pzAbdeckt(s, 'haupt'), 'die Abdeckung steht').toBe(true);
      await pzKeinOffen(s, 'PZ-c');
    } finally {
      await s.close();
    }
  });

  // Adresswechsel ohne Neuladen nach dem Urteil. Player: adressWechsel setzt haltefest auf falsch, die Zielmenge wird ohne die Gesperrten gerechnet
  // (player.ts, bestimmeZiele und durchsuche). Ist das Video unter der Leinwand kein Ziel, gibt entsperre es mit Selbststart frei (Karte weg, Video laeuft).
  test('PZ-c2) Abspielen vor dem Urteil, dann Adresswechsel ohne Neuladen: die Sperre haelt (Karte offen, Video pausiert)', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&spiel=sofort');
    try {
      const spiel = await pzKarteNachPlay(s, 'PZ-c2');
      expect(spiel.veil, 'Phase: play() kam vor dem Urteil').toBeNull();
      // Das Urteil muss das zensierte mit Leinwand sein: nur dort ist die Deckkraft 0 (bei verdeckt gilt der Fall am alten Stand schon als gruen)
      await pzBisUrteil(s, pzZensiert, 5000);
      await s.waitForTimeout(500);
      await s.evaluate(() => history.pushState({}, '', '/watch?v=2'));
      // 2,5 s lang alle 100 ms: nie unpausiert
      for (let i = 0; i < 25; i++) {
        const v = await video(s, 'haupt');
        expect(v.paused, `nach dem Adresswechsel (Messung ${i + 1}) laeuft das Video nicht`).toBe(true);
        expect(v.t).toBeLessThan(0.3);
        await s.waitForTimeout(100);
      }
      const a = await abbild(s);
      expect(a?.offen && a?.zustand === 'frage', 'die Karte steht noch').toBe(true);
      expect(await pzAbdeckt(s, 'haupt'), 'die Abdeckung steht').toBe(true);
      await pzKeinOffen(s, 'PZ-c2');
    } finally {
      await s.close();
    }
  });

  // Der Klick faellt in denselben Durchlauf wie das Urteil: play() im Rueckruf, in dem data-veil-leinwand zum ersten Mal erscheint.
  test('PZ-d) Abspielen im selben Durchlauf wie das Urteil: Karte, pausiert, nie ein offenes Bild', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&spiel=urteil');
    try {
      await expect.poll(async () => (await pzBeiPlay(s)) !== null, { timeout: 30_000, intervals: [50] }).toBe(true);
      expect((await pzBeiPlay(s)).leinwand, 'Phase: play() kam, als die Leinwand erschien').toBe(true);
      await pzKarte(s);
      const v = await video(s, 'haupt');
      expect(v.paused).toBe(true);
      expect(v.t, 'nicht angelaufen').toBeLessThan(0.3);
      await pzKeinOffen(s, 'PZ-d');
    } finally {
      await s.close();
    }
  });

  // Kopie-Weg: ein nie gespieltes, verdecktes Video bekommt nach einem Sprung im Stand auf eine saubere Stelle nach drei sauberen Pruefungen seine Kopie
  // (video.ts: Pruefung des Standbilds hoechstens eine je Sekunde, VIDEO_TAKT_MS 1000; Nachschau alle 250 ms, STAND_NACHSCHAU_MS; das Zeigen der Kopie
  // steht unter den Bremsen jeder Freigabe, VIDEO_WECHSEL_MIN_MS 1000). Die Frist von 25 s liegt weit darueber.
  test('PZ-e) Kopie des Standbilds nach einem Sprung im Stand: Abdeckung steht nach einem Stoss, der Klick sperrt und nimmt die Kopie weg', async () => {
    test.setTimeout(120_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('ganz'));
    const s = await pzOeffne('clip=wechsel');
    try {
      await pzBisUrteil(s, (x) => x.veil === 'verdeckt');
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      // Sprung im Stand (kein Play) auf die saubere Stelle
      await s.evaluate(
        () =>
          new Promise<void>((fertig) => {
            const v = document.getElementById('haupt') as HTMLVideoElement;
            v.addEventListener('seeked', () => fertig(), { once: true });
            v.currentTime = 1.5;
          }),
      );
      expect(await s.evaluate(() => (window as any).__pzKennfeld()), 'gelandet im sauberen Abschnitt').toBe('blau');
      await pzBisUrteil(s, (x) => x.kopie, 25_000);
      const k = await pzStand(s);
      expect(k.veil, 'das Urteil bleibt verdeckt, das Video wird nie frei').toBe('verdeckt');
      expect(k.deckkraft, 'unter der Kopie ist das Video unsichtbar').toBe('0');
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'nach dem Stoss steht die Abdeckung noch').toBe(true);
      await s.locator('#spiel').click();
      await pzKarte(s);
      const v = await pzStand(s);
      expect(v.paused, 'gesperrt, pausiert').toBe(true);
      expect(v.kopie, 'die Kopie ist weg').toBe(false);
      await pzKeinOffen(s, 'PZ-e');
    } finally {
      await s.close();
    }
  });

  test('PZ-f) Quiz geloest unter der Leinwand: das Video laeuft, die Leinwand deckt, keine Abdeckung, keine Karte, nie ein offenes Bild', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer');
    try {
      await pzBisUrteil(s, pzZensiert);
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      await s.locator('#spiel').click();
      await pzKarte(s);
      const ab = await pzJetzt(s);
      await loese(s);
      await expect.poll(async () => (await pzStand(s)).paused, { timeout: 3000, intervals: [50] }).toBe(false);
      const t0 = (await pzStand(s)).t;
      await expect.poll(async () => (await pzStand(s)).t - t0, { timeout: 3000, intervals: [50] }).toBeGreaterThan(0.2);
      await s.waitForTimeout(2000);
      const x = await pzStand(s);
      expect(x.veil, 'das Urteil bleibt zensiert').toBe('zensiert');
      expect(x.leinwand, 'mit Leinwand').toBe(true);
      expect(await pzHostZahl(s), 'keine Abdeckung mehr').toBe(0);
      expect(await hostDa(s), 'keine Karte mehr').toBe(false);
      await pzKeinOffen(s, 'PZ-f (ab der Karte bis 2 s nach dem Loesen)', ab);
    } finally {
      await s.close();
    }
  });

  test('PZ-g) Video ohne Treffer, Modus zonen: Urteil frei, der Klick bringt die Karte, pausiert (wie heute)', async () => {
    test.setTimeout(90_000);
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=neutral');
    try {
      await pzBisUrteil(s, (x) => x.veil === 'frei');
      await s.locator('#spiel').click();
      await pzKarte(s);
      const v = await video(s, 'haupt');
      expect(v.paused).toBe(true);
      expect(v.t).toBeLessThan(0.3);
    } finally {
      await s.close();
    }
  });

  test('PZ-h) Treffer-Video mit Poster, Modus zonen: das Urteil wird festgehalten (nie frei), Deckkraft 0, der Klick bringt die Karte', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&poster=1');
    try {
      await pzBisUrteil(s, pzZensiert);
      await s.waitForTimeout(1500);
      const x = await pzStand(s);
      expect(x.veil, 'weiter zensiert, nie frei').toBe('zensiert');
      expect(x.leinwand).toBe(true);
      expect(x.deckkraft, 'das Poster ist nicht zu sehen').toBe('0');
      await pzKeinOffen(s, 'PZ-h vor dem Klick');
      await s.locator('#spiel').click();
      await pzKarte(s);
      const v = await video(s, 'haupt');
      expect(v.paused).toBe(true);
      await pzKeinOffen(s, 'PZ-h nach dem Klick');
    } finally {
      await s.close();
    }
  });

  // ---- PZ-i: Entscheidung E1 (das grosse Video unter der Leinwand ist das Ziel, das kleinere, saubere daneben nicht). ----
  test('PZ-i) zwei Videos, das grosse unter der Leinwand: das grosse ist das Ziel (Abdeckung, Karte), das kleine nicht (keine Abdeckung, kein Riegel)', async () => {
    test.setTimeout(90_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&zwei=1');
    try {
      await pzBisUrteil(s, pzZensiert);
      await expect.poll(() => s.evaluate(() => document.getElementById('klein')!.getAttribute('data-veil')), { timeout: 30_000, intervals: [50] }).toBe('frei');
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'Abdeckung ueber dem grossen Video').toBe(true);
      expect(await pzAbdeckt(s, 'klein'), 'keine Abdeckung ueber dem kleinen Video').toBe(false);
      // das kleine Video spielt ohne Riegel (ob es laeuft, haengt am Schleier und zaehlt hier nicht)
      await s.evaluate(() => (document.getElementById('klein') as HTMLVideoElement).play().catch(() => {}));
      await s.waitForTimeout(1500);
      expect(await hostDa(s), 'Play auf dem kleinen Video bringt keine Karte').toBe(false);
      await s.locator('#spiel').click();
      await pzKarte(s);
      expect((await video(s, 'haupt')).paused, 'das grosse ist gesperrt').toBe(true);
      await pzKeinUngeprueftSichtbar(s, 'PZ-i', 'klein');
    } finally {
      await s.close();
    }
  });

  // ---- PZ-i2: wie PZ-i, aber das kleine Video hat denselben Treffer-Clip (eigene blob-Adresse). Das grosse bleibt das Ziel, das kleine nie. Am kleinen
  // steht nie offener oder ungeprueft sichtbarer Inhalt. ----
  test('PZ-i2) zwei Videos mit Treffer: das grosse ist das Ziel (Abdeckung, Karte), das kleine nicht, und das kleine steht nie offen', async () => {
    test.setTimeout(120_000);
    test.skip(!pzBilderDa, 'VEIL_OHNE_TESTBILDER=1');
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=treffer&zwei=treffer');
    try {
      // Bei einem Fehlschlag der ersten Zeile den Stand BEIDER Videos melden (Platzregel: wer hat die Leinwand?)
      await pzBisUrteil(s, pzZensiert).catch(async (e) => {
        throw new Error(`${e.message}; Stand beider Videos: ${JSON.stringify(await pzBeide(s))}`);
      });
      // Das kleine Video kommt erst, wenn das grosse die Leinwand traegt (Fixture, Platzregel): das grosse ist der Halter, das kleine hat keinen Platz und
      // ist verdeckt (Weichzeichner), ohne Leinwand.
      const kleinStand = () =>
        s.evaluate(() => {
          const k = document.getElementById('klein');
          return k ? { da: true, veil: k.getAttribute('data-veil'), leinwand: k.hasAttribute('data-veil-leinwand') } : { da: false, veil: null, leinwand: false };
        });
      await expect.poll(async () => { const k = await kleinStand(); return k.da && k.veil === 'verdeckt' && !k.leinwand; }, { timeout: 30_000, intervals: [50] }).toBe(true);
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'Abdeckung ueber dem grossen Video').toBe(true);
      expect(await pzAbdeckt(s, 'klein'), 'keine Abdeckung ueber dem kleinen Video').toBe(false);
      await s.evaluate(() => (document.getElementById('klein') as HTMLVideoElement).play().catch(() => {}));
      await s.waitForTimeout(1500);
      // Nach klein.play() wechselt der Platz vermutlich zum kleinen: Stand beider zur Meldung, die Offen-Regel gilt ueber den Wechsel fuer BEIDE
      const nachPlay = JSON.stringify(await pzBeide(s));
      expect(await hostDa(s), `Play auf dem kleinen Video bringt keine Karte (Stand beider: ${nachPlay})`).toBe(false);
      await s.locator('#spiel').click();
      await pzKarte(s);
      expect((await video(s, 'haupt')).paused, 'das grosse ist gesperrt').toBe(true);
      expect(await pzAbdeckt(s, 'haupt'), 'die Abdeckung steht weiter').toBe(true);
      const zahlen = (await s.evaluate(() => [(window as any).__pzProtokoll.length, (window as any).__pzProtokollKlein.length])) as number[];
      expect(zahlen[0], 'das Protokoll des grossen Videos hat Eintraege').toBeGreaterThan(0);
      expect(zahlen[1], 'das Protokoll des kleinen Videos hat Eintraege (sonst waere "nie offen" leer bestanden)').toBeGreaterThan(0);
      await pzKeinOffen(s, `PZ-i2 (Stand beider nach klein.play(): ${nachPlay})`, 0, 'klein');
      await pzKeinOffen(s, `PZ-i2 (Stand beider nach klein.play(): ${nachPlay})`, 0, 'haupt');
    } finally {
      await s.close();
    }
  });

  // ---- PZ-j: der eine Ausschlussfall der Regel PZ (Punkt 1, letzter Satz): nur eine Deckkraft 0, die KEIN Zustand des Schleiers erklaert (Urteil da, keine
  // Leinwand, keine Kopie: die Seite blendet das Video selbst aus), schliesst ein Video als Ziel aus. Am alten und am neuen Stand gruen (der Zweig ist
  // unveraendert), der Fall haelt den letzten Satz der Regel 1 fest. ----
  test('PZ-j) Seite blendet das Video selbst aus (Deckkraft 0 ohne Leinwand und Kopie): kein Ziel, keine Abdeckung, keine Karte, das Video laeuft', async () => {
    test.setTimeout(90_000);
    await setzeEinstellungen(pzEinst('zonen'));
    const s = await pzOeffne('clip=neutral');
    try {
      await pzBisUrteil(s, (x) => x.veil === 'frei');
      expect((await pzStand(s)).deckkraft, 'vorher Deckkraft 1').toBe('1');
      await expect.poll(() => pzAbdeckt(s, 'haupt'), { timeout: 10_000, intervals: [50] }).toBe(true);
      await s.evaluate(() => { document.getElementById('haupt')!.style.opacity = '0'; });
      const x = await pzStand(s);
      expect(x.deckkraft, 'berechnete Deckkraft 0 (von der Seite)').toBe('0');
      expect(x.veil, 'Urteil weiter frei').toBe('frei');
      expect(x.leinwand, 'keine Leinwand').toBe(false);
      expect(x.kopie, 'keine Kopie').toBe(false);
      await s.waitForTimeout(300);
      await pzStoss(s);
      await s.waitForTimeout(250);
      expect(await pzAbdeckt(s, 'haupt'), 'keine Abdeckung ueber dem ausgeblendeten Video').toBe(false);
      await s.locator('#spiel').click();
      await s.waitForTimeout(1500);
      expect(await hostDa(s), 'keine Karte').toBe(false);
      const v1 = await video(s, 'haupt');
      await s.waitForTimeout(300);
      const v2 = await video(s, 'haupt');
      expect(v2.paused, `das Video laeuft (${JSON.stringify([v1, v2])})`).toBe(false);
      expect(v2.t, `die Zeit laeuft (${JSON.stringify([v1, v2])})`).not.toBe(v1.t);
    } finally {
      await s.close();
    }
  });
});
