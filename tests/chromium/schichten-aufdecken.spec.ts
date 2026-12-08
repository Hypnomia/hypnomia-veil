// Chromium: Aufdecken in zwei Schritten (Vertrag F1, Entscheidung 308, Antwort 6 vom 7.12.2026). Am Rechner zeigt erst das Draufzeigen das Wort, am Handy zeigt
// der erste Tipp ein Zeichen ohne Wort, das erst nach SCHARF_MS anklickbar wird; der zweite Tipp oeffnet nur den Riegel, aufgedeckt wird erst nach dem Quiz.
// Beruehrungen sind echte Touch-Ereignisse (hasTouch, Playwright touchscreen und CDP Input.dispatchTouchEvent). Das Abbild data-veil-freilegen hat dazu das
// Feld `zeigt`. Fixture wie tests/chromium/freilegen.spec.ts, braucht ../05 Testbilder (sonst VEIL_OHNE_TESTBILDER=1).
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { mitReitern } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const SEITE = `http://127.0.0.1:${port}/freilegen.html`;
const FREILEGEN_MS = 3000;
const bauModul = '../../scripts/pack/baue-pack.mjs';
const inhaltModul = '../../scripts/pack/dummy-inhalte.mjs';

test.describe.configure({ mode: 'serial' });

let profil: string | undefined;
let ordner: string;
let packPfad: string;
let context: BrowserContext;
let erweiterungsId = '';
let fragen: any[] = [];
let texte: { gruppen: Record<string, string[]> };

type Knopf = { id: string; x: number; y: number; w: number; h: number };
type Zeigt = { id: string; art: 'wort' | 'zeichen'; scharf: boolean; x: number; y: number; w: number; h: number } | null;
// Dieselben Zahlen wie src/schleier/freilegen-rein.ts (der Test haengt nicht am Quelltext, sondern misst: 500 ms bis scharf, 4000 ms bis weg).
const SCHARF_MS = 500;
const ZEIGE_MS = 4000;
const knoepfe = async (s: Page): Promise<Knopf[]> =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-freilegen');
    return a ? JSON.parse(a).knoepfe : [];
  });
const meldung = (s: Page) => s.evaluate(() => document.documentElement.getAttribute('data-veil-freilegen-meldung'));
const veil = (s: Page, id: string) => s.evaluate((id) => document.getElementById(id)?.getAttribute('data-veil') ?? null, id);
const riegel = (s: Page) =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-riegel');
    return a ? JSON.parse(a) : null;
  });
// Service Worker der Erweiterung: Speicher lesen und aendern, ohne eine Einstellungsseite (und ihren Abgleich) zu oeffnen. Frisch geholt, weil ein schlafender Worker als neues Objekt wiederkommt.
const dienst = async () => context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
const extSeite = async () => {
  const s = mitReitern(await context.newPage());
  await s.goto(`chrome-extension://${erweiterungsId}/options.html`);
  return s;
};
// teil: oberste Felder; `quiz` wird mit dem alten Wert verschmolzen.
async function aendereEinstellungen(teil: Record<string, any>): Promise<void> {
  const e = await extSeite();
  try {
    await e.evaluate(async (teil) => {
      const c = (globalThis as any).chrome;
      const alt = ((await c.storage.local.get('einstellungen')) as Record<string, any>).einstellungen ?? {};
      const neu = { ...alt, ...teil };
      if (teil.quiz) neu.quiz = { ...(alt.quiz ?? {}), ...teil.quiz };
      await c.storage.local.set({ einstellungen: neu });
    }, teil);
  } finally {
    await e.close();
  }
}
const klickeMitte = async (s: Page, r: { x: number; y: number; w: number; h: number }) => s.mouse.click(r.x + r.w / 2, r.y + r.h / 2);

async function frischeSeite(url = SEITE): Promise<Page> {
  const s = mitReitern(await context.newPage());
  await s.goto(url);
  await expect.poll(() => s.evaluate(() => document.documentElement.hasAttribute('data-veil-status')), { timeout: 10_000 }).toBe(true);
  // Verdeckt-Fall schnell erreichen (zweiter Versuch nach einem Fehler)
  await s.evaluate(() => document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ zweiterVersuchMs: 500 }) })));
  return s;
}
async function warteZensiert(s: Page, ids = ['a', 'hg']): Promise<void> {
  for (const id of ids) await expect.poll(() => veil(s, id), { timeout: 40_000, intervals: [100] }).toBe('zensiert');
}

test.beforeAll(async () => {
  const datei = path.join(wurzel, '..', '05 Testbilder', 'nsfw', 'IMG_0260.jpg');
  if (!existsSync(datei) && process.env.VEIL_OHNE_TESTBILDER !== '1') throw new Error('Freilegen-Test braucht ../05 Testbilder/nsfw/IMG_0260.jpg');
  profil = await mkdtemp(path.join(tmpdir(), 'veil-freilegen-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-freilegen-datei-'));
  packPfad = path.join(ordner, 'dummy.miapack');
  const bau = (await import(bauModul)) as any;
  const inhalt = (await import(inhaltModul)) as any;
  fragen = inhalt.DUMMY_QUIZ.fragen.filter((q: any) => q.art === 'wissen' || q.art === 'allgemein');
  texte = inhalt.DUMMY_TEXTE;
  await writeFile(packPfad, (await bau.baueDummyPack({ quiz: { version: 1, fragen } })).bytes);
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    hasTouch: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  erweiterungsId = new URL((await dienst()).url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});
async function importierePack(): Promise<void> {
  const e = await extSeite();
  try {
    await e.locator('#datei').setInputFiles(packPfad);
    await e.locator('#annehmen').click();
    await expect(e.locator('#pack-titel')).toHaveText('Dummy pack (synthetic pictures)');
    await e.evaluate(() => (globalThis as any).chrome.storage.local.set({ quizWarnungGesehen: true }));
  } finally {
    await e.close();
  }
}

const zeigt = (s: Page): Promise<Zeigt> =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-freilegen');
    return a ? (JSON.parse(a).zeigt ?? null) : null;
  });
const flaeche = (s: Page, id: string) =>
  s.evaluate((id) => {
    const b = document.getElementById(id)!.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  }, id);
const mitte = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
// Was liegt an diesem Punkt obenauf: das Bild selbst, unser Host (Knopf ist treffbar) oder etwas anderes.
const treffer = (s: Page, x: number, y: number) =>
  s.evaluate(
    (p: { x: number; y: number }) => {
      const e = document.elementFromPoint(p.x, p.y);
      if (!e) return 'nichts';
      if (e.id) return e.id;
      return e.parentElement === document.documentElement ? 'host' : e.tagName;
    },
    { x, y },
  );
const AUSSEN = { x: 900, y: 600 }; // ausserhalb aller Flaechen der Fixture (Seitenflaeche)
const bereit = async (s: Page) => {
  await warteZensiert(s);
  await expect.poll(async () => (await knoepfe(s)).length, { timeout: 10_000 }).toBe(2);
};
const bild = async (s: Page, k: Knopf) => (await s.waitForTimeout(450), s.screenshot({ clip: { x: k.x - 4, y: k.y - 4, width: k.w + 8, height: k.h + 8 } }));
// Zahl der Bildpunkte, die sich zwischen zwei Aufnahmen desselben Ausschnitts deutlich unterscheiden (groesster Kanalabstand ueber 40). Die Aufnahme einer ruhenden
// Flaeche ist nicht bytegleich wiederholbar (Sonde vom 8.12.2026: 28 schwach abweichende Bildpunkte in rund der Haelfte der Aufnahmen, nie ein deutlicher); ein Knopf
// mit Wort aendert dagegen den ganzen Ausschnitt (gemessen 812 und 1584 deutliche Bildpunkte). Darum gilt als "Wort zu sehen" erst WORT_PIXEL_MIN deutliche Bildpunkte.
const WORT_PIXEL_MIN = 200;
async function deutlichAnders(a: Buffer, b: Buffer): Promise<number> {
  const ra = await sharp(a).raw().toBuffer({ resolveWithObject: true });
  const rb = await sharp(b).raw().toBuffer({ resolveWithObject: true });
  expect([rb.info.width, rb.info.height, rb.info.channels]).toEqual([ra.info.width, ra.info.height, ra.info.channels]);
  const k = ra.info.channels;
  let n = 0;
  for (let i = 0; i < ra.data.length; i += k) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(ra.data[i + c]! - rb.data[i + c]!));
    if (d > 40) n++;
  }
  return n;
}
const tippe = (s: Page, p: { x: number; y: number }) => s.touchscreen.tap(p.x, p.y);
async function cdpTouch(s: Page, schritte: Array<{ type: 'touchStart' | 'touchMove' | 'touchEnd'; punkte: Array<{ x: number; y: number; id: number }> }>) {
  const cdp = await context.newCDPSession(s);
  try {
    for (const st of schritte) await cdp.send('Input.dispatchTouchEvent', { type: st.type, touchPoints: st.punkte.map((p) => ({ x: p.x, y: p.y, id: p.id })) });
  } finally {
    await cdp.detach();
  }
}

test('Pack importieren, Quiz ohne Verweigern', async () => {
  await importierePack();
  await aendereEinstellungen({ pause: false, quiz: { verweigern: 0, freilegenMs: 3000 } });
});

test('1 Ruhe: Zeiger ausserhalb, nichts gezeigt, zwei Knoepfe da, nicht treffbar', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    await s.mouse.move(AUSSEN.x, AUSSEN.y);
    await s.waitForTimeout(300);
    expect(await zeigt(s)).toBeNull();
    const k = await knoepfe(s);
    expect(k.map((x) => x.id).sort()).toEqual(['a', 'hg']);
    // in der Ruhe liegt an der Knopfmitte das Bild, nicht der Host
    for (const x of k) expect(await treffer(s, x.x + x.w / 2, x.y + x.h / 2)).toBe(x.id);
  } finally {
    await s.close();
  }
});

test('2 Draufzeigen: Wort am Knopf unter dem Zeiger, wechselt, geht weg, Knopf nur dann treffbar', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ra = await flaeche(s, 'a');
    const rh = await flaeche(s, 'hg');
    const ka = (await knoepfe(s)).find((x) => x.id === 'a')!;
    await s.mouse.move(AUSSEN.x, AUSSEN.y);
    const ruhe = await bild(s, ka);
    await s.mouse.move(ra.x + 12, ra.y + 12); // in der Ecke, nicht auf dem Knopf
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'a', art: 'wort', scharf: false });
    const z = (await zeigt(s))!;
    expect({ x: z.x, y: z.y, w: z.w, h: z.h }).toEqual({ x: ka.x, y: ka.y, w: ka.w, h: ka.h });
    expect(await treffer(s, ka.x + ka.w / 2, ka.y + ka.h / 2)).toBe('host');
    expect(await deutlichAnders(ruhe, await bild(s, ka)), 'das Wort ist zu sehen').toBeGreaterThanOrEqual(WORT_PIXEL_MIN);
    await s.mouse.move(rh.x + 12, rh.y + 12);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'hg', art: 'wort' });
    await s.mouse.move(AUSSEN.x, AUSSEN.y);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toBeNull();
    expect(await treffer(s, ka.x + ka.w / 2, ka.y + ka.h / 2)).toBe('a');
  } finally {
    await s.close();
  }
});

test('3 Klick auf das Wort nach dem Draufzeigen oeffnet nur den Riegel, aufgedeckt wird erst nach dem Quiz', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ra = await flaeche(s, 'a');
    await s.mouse.move(ra.x + 12, ra.y + 12);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'a', art: 'wort' });
    const z = (await zeigt(s))!;
    await s.mouse.click(z.x + z.w / 2, z.y + z.h / 2);
    await expect.poll(async () => (await riegel(s))?.zustand, { timeout: 15_000 }).toBe('frage');
    expect(await veil(s, 'a')).toBe('zensiert');
    await s.waitForTimeout(500);
    expect(await veil(s, 'a')).toBe('zensiert');
    expect(await zeigt(s)).toBeNull(); // beim offenen Riegel traegt kein Knopf Wort oder Zeichen
  } finally {
    await s.close();
  }
});

test('4 Tastatur: Tab erreicht den Knopf im Host, Wort sichtbar, Enter oeffnet den Riegel', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    await s.mouse.move(AUSSEN.x, AUSSEN.y);
    // Die Knoepfe stehen im Host in der Reihenfolge, in der ihre Flaechen verdeckt wurden: kommt das Bild `a` spaeter als der Hintergrund `hg`, ist der erste Halt
    // der Tab-Taste der Knopf von `hg` (Sonde vom 8.12.2026, 10 von 10 mit verzoegertem Bild). Darum gilt je Halt: genau EIN Knopf zeigt sein Wort, und der Knopf
    // von `a` wird mit Tab erreicht, gleich an welcher Stelle er steht.
    const alle = await knoepfe(s);
    expect(alle.map((k) => k.id).sort()).toEqual(['a', 'hg']);
    const ruhe = new Map<string, Buffer>();
    for (const k of alle) ruhe.set(k.id, await bild(s, k));
    const imHost = () =>
      s.evaluate(() => {
        const e = document.activeElement;
        return !!e && e !== document.body && e.parentElement === document.documentElement && e.tagName === 'DIV';
      });
    const mitWort = async (): Promise<string[]> => {
      const ids: string[] = [];
      for (const k of alle) if ((await deutlichAnders(ruhe.get(k.id)!, await bild(s, k))) >= WORT_PIXEL_MIN) ids.push(k.id);
      return ids;
    };
    let drin = false;
    for (let i = 0; i < 12 && !drin; i++) {
      await s.keyboard.press('Tab');
      drin = await imHost();
    }
    expect(drin, 'Fokus liegt im Host').toBe(true);
    expect(await zeigt(s)).toBeNull(); // Fokus zeigt das Wort ueber CSS, `zeigt` gilt nur Zeiger und Tipp
    let sichtbar = await mitWort();
    expect(sichtbar, 'genau ein Knopf zeigt das Wort mit Fokusring').toHaveLength(1);
    if (sichtbar[0] !== 'a') {
      await s.keyboard.press('Tab');
      expect(await imHost(), 'der zweite Halt liegt auch im Host').toBe(true);
      sichtbar = await mitWort();
    }
    expect(sichtbar, 'das Wort mit Fokusring ist am Knopf von a zu sehen, an keinem anderen').toEqual(['a']);
    await s.keyboard.press('Enter');
    await expect.poll(async () => (await riegel(s))?.zustand, { timeout: 15_000 }).toBe('frage');
    expect(await veil(s, 'a')).toBe('zensiert');
  } finally {
    await s.close();
  }
});

test('5 Erster Tipp zeigt nur das Zeichen, kein Riegel, Flaeche bleibt zensiert, Knopf noch nicht treffbar', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ra = await flaeche(s, 'a');
    const m = mitte(ra);
    // Zustand (scharf) und Treffer an der Zeichenmitte in EINEM evaluate lesen. War das Zeichen schon scharf (Last), erst daneben tippen (das loescht es
    // und setzt die Uhr zurueck), dann neu auf die Flaeche tippen und erneut messen. Die Pruefung muss mindestens einmal gegriffen haben.
    let geprueft = 0;
    for (let versuch = 0; versuch < 6 && geprueft === 0; versuch++) {
      await tippe(s, m);
      await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'a', art: 'zeichen' });
      const m1 = await s.evaluate(() => {
        const z = JSON.parse(document.documentElement.getAttribute('data-veil-freilegen') ?? '{}').zeigt;
        if (!z || z.art !== 'zeichen') return null;
        const e = document.elementFromPoint(z.x + z.w / 2, z.y + z.h / 2);
        return { scharf: z.scharf as boolean, w: z.w as number, h: z.h as number, treffer: !e ? 'nichts' : e.id ? e.id : e.parentElement === document.documentElement ? 'host' : e.tagName };
      });
      if (m1 && !m1.scharf) {
        expect({ w: m1.w, h: m1.h }).toEqual({ w: 48, h: 48 });
        expect(m1.treffer).toBe('a'); // unscharfes Zeichen: an der Mitte liegt das Bild, nicht der Host
        geprueft++;
      } else {
        await tippe(s, AUSSEN);
        await expect.poll(() => zeigt(s), { timeout: 3000 }).toBeNull();
      }
    }
    expect(geprueft, 'Treffer-Pruefung am unscharfen Zeichen hat gegriffen').toBeGreaterThan(0);
    await s.waitForTimeout(350); // der nachgereichte Klick des Browsers kam laengst an
    expect(await riegel(s)).toBeNull();
    expect(await veil(s, 'a')).toBe('zensiert');
  } finally {
    await s.close();
  }
});

test('6 Zweiter Tipp sofort (unter SCHARF_MS) loest nichts aus', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const m = mitte(await flaeche(s, 'a'));
    await tippe(s, m);
    await tippe(s, m);
    await tippe(s, m);
    await s.waitForTimeout(450);
    expect(await riegel(s)).toBeNull();
    expect(await veil(s, 'a')).toBe('zensiert');
    expect(await zeigt(s)).toMatchObject({ art: 'zeichen' });
  } finally {
    await s.close();
  }
});

test('7 Warten bis scharf, zweiter Tipp auf das Zeichen oeffnet den Riegel, aufgedeckt erst nach dem Quiz', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    await tippe(s, mitte(await flaeche(s, 'a')));
    await expect.poll(() => zeigt(s), { timeout: 5000 }).toMatchObject({ art: 'zeichen', scharf: true });
    const z = (await zeigt(s))!;
    expect(await treffer(s, z.x + z.w / 2, z.y + z.h / 2)).toBe('host'); // scharf: der Knopf ist treffbar
    await tippe(s, mitte(z));
    await expect.poll(async () => (await riegel(s))?.zustand, { timeout: 15_000 }).toBe('frage');
    expect(await veil(s, 'a')).toBe('zensiert');
    await s.waitForTimeout(500);
    expect(await veil(s, 'a')).toBe('zensiert');
  } finally {
    await s.close();
  }
});

test('8 Nach ZEIGE_MS ohne zweiten Tipp weg, ein neuer Tipp zeigt wieder nur das Zeichen', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const m = mitte(await flaeche(s, 'a'));
    await tippe(s, m);
    const t0 = Date.now();
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ art: 'zeichen' });
    await s.waitForTimeout(ZEIGE_MS - 1200 - (Date.now() - t0));
    expect(await zeigt(s), 'nach 2,8 s noch da').toMatchObject({ art: 'zeichen', scharf: true });
    await expect.poll(() => zeigt(s), { timeout: 6000, intervals: [50] }).toBeNull();
    const dauer = Date.now() - t0;
    expect(dauer).toBeGreaterThanOrEqual(ZEIGE_MS - 300);
    expect(dauer).toBeLessThan(ZEIGE_MS + 1500);
    await tippe(s, m);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ art: 'zeichen', scharf: false });
    await s.waitForTimeout(350);
    expect(await riegel(s)).toBeNull();
    console.log(`chromium aufdecken: Zeichen ${dauer} ms sichtbar (Soll ${ZEIGE_MS})`);
  } finally {
    await s.close();
  }
});

test('9 Tipp neben die Flaechen: ein gezeigtes Zeichen verschwindet sofort', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    await tippe(s, mitte(await flaeche(s, 'a')));
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ art: 'zeichen' });
    await tippe(s, AUSSEN);
    await expect.poll(() => zeigt(s), { timeout: 1500, intervals: [30] }).toBeNull();
    // ein Tipp auf die andere Flaeche gibt das Zeichen dorthin (jeder andere verliert es)
    await tippe(s, mitte(await flaeche(s, 'a')));
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'a', art: 'zeichen' });
    await tippe(s, mitte(await flaeche(s, 'hg')));
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'hg', art: 'zeichen', scharf: false });
  } finally {
    await s.close();
  }
});

test('10 Rollen mit dem Finger (Weg weit ueber 12 px) und zweiter Finger zeigen nichts', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const m = mitte(await flaeche(s, 'a'));
    await cdpTouch(s, [
      { type: 'touchStart', punkte: [{ x: m.x, y: m.y, id: 1 }] },
      { type: 'touchMove', punkte: [{ x: m.x, y: m.y - 30, id: 1 }] },
      { type: 'touchMove', punkte: [{ x: m.x, y: m.y - 70, id: 1 }] },
      { type: 'touchEnd', punkte: [] },
    ]);
    await s.waitForTimeout(600);
    expect(await zeigt(s)).toBeNull();
    // zwei Finger: der zweite kommt dazwischen, beide heben kurz darauf ab
    await cdpTouch(s, [
      { type: 'touchStart', punkte: [{ x: m.x, y: m.y, id: 1 }] },
      { type: 'touchStart', punkte: [{ x: m.x, y: m.y, id: 1 }, { x: m.x + 60, y: m.y + 40, id: 2 }] },
      { type: 'touchEnd', punkte: [] },
    ]);
    await s.waitForTimeout(600);
    expect(await zeigt(s)).toBeNull();
    // Ohne Bildlauf (touch-action: none) bricht der Browser die Beruehrung nicht ab: dann entscheidet allein der Weg ueber 12 px, dass es kein Tipp ist.
    await s.addStyleTag({ content: 'html, body, img { touch-action: none !important; }' });
    await cdpTouch(s, [
      { type: 'touchStart', punkte: [{ x: m.x, y: m.y, id: 1 }] },
      { type: 'touchMove', punkte: [{ x: m.x, y: m.y - 30, id: 1 }] },
      { type: 'touchMove', punkte: [{ x: m.x, y: m.y - 70, id: 1 }] },
      { type: 'touchEnd', punkte: [] },
    ]);
    await s.waitForTimeout(600);
    expect(await zeigt(s)).toBeNull();
    // danach zeigt ein ruhiger Tipp zeigt danach doch das Zeichen
    await tippe(s, m);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ art: 'zeichen' });
  } finally {
    await s.close();
  }
});

test('11 Unechte Ereignisse der Seite zeigen nichts', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ra = await flaeche(s, 'a');
    const m = mitte(ra);
    await s.evaluate(
      (p: { x: number; y: number }) => {
        const x = p.x;
        const y = p.y;
        const bild = document.getElementById('a')!;
        const opt = (pointerType: string) => ({ bubbles: true, composed: true, cancelable: true, pointerType, pointerId: 77, isPrimary: true, clientX: x, clientY: y });
        for (const t of ['pointerover', 'pointerenter', 'pointermove']) bild.dispatchEvent(new PointerEvent(t, opt('mouse')));
        bild.dispatchEvent(new PointerEvent('pointerdown', opt('touch')));
        bild.dispatchEvent(new PointerEvent('pointerup', opt('touch')));
        for (const t of ['pointermove', 'pointerdown', 'pointerup']) window.dispatchEvent(new PointerEvent(t, opt('mouse')));
      },
      { x: m.x, y: m.y },
    );
    await s.waitForTimeout(700);
    expect(await zeigt(s)).toBeNull();
    expect(await riegel(s)).toBeNull();
  } finally {
    await s.close();
  }
});

test('12 Kein button im offenen DOM, der Host hat keine offene Wurzel', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ra = await flaeche(s, 'a');
    await s.mouse.move(ra.x + 12, ra.y + 12);
    await expect.poll(() => zeigt(s), { timeout: 3000 }).toMatchObject({ id: 'a', art: 'wort' });
    expect(await s.evaluate(() => document.querySelectorAll('button').length)).toBe(0);
    const ka = (await knoepfe(s)).find((x) => x.id === 'a')!;
    const host = await s.evaluate((p: { x: number; y: number }) => {
      const e = document.elementFromPoint(p.x, p.y)!;
      return { eltern: e.parentElement === document.documentElement, offen: e.shadowRoot !== null, kinder: e.childElementCount };
    }, { x: ka.x + ka.w / 2, y: ka.y + ka.h / 2 });
    expect(host).toEqual({ eltern: true, offen: false, kinder: 0 });
  } finally {
    await s.close();
  }
});

test('14 Klick ohne vorherige Bewegung deckt nie auf, nach einer Bewegung oeffnet er den Riegel', async () => {
  const s = await frischeSeite();
  try {
    await bereit(s);
    const ka = (await knoepfe(s)).find((x) => x.id === 'a')!;
    await s.mouse.click(ka.x + ka.w / 2, ka.y + ka.h / 2);
    await expect.poll(async () => (await riegel(s))?.zustand, { timeout: 15_000 }).toBe('frage');
    await s.reload(); // der Zeiger steht noch an der Knopfmitte und bewegt sich nicht
    await expect.poll(() => s.evaluate(() => document.documentElement.hasAttribute('data-veil-status')), { timeout: 10_000 }).toBe(true);
    await s.evaluate(() => document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ zweiterVersuchMs: 500 }) })));
    await bereit(s);
    await s.mouse.down();
    await s.mouse.up();
    await s.waitForTimeout(1500);
    // Sicher in jedem Fall: die Flaeche bleibt zensiert; ob Chromium ohne Bewegung ein Wort zeigt, wird nur gemeldet.
    expect(await veil(s, 'a')).toBe('zensiert');
    console.log(`chromium aufdecken: Klick ohne Bewegung, Riegel ${(await riegel(s))?.zustand ?? 'zu'}`);
    await s.mouse.click(ka.x + ka.w / 2, ka.y + ka.h / 2);
    await expect.poll(async () => (await riegel(s))?.zustand, { timeout: 15_000 }).toBe('frage');
  } finally {
    await s.close();
  }
});
