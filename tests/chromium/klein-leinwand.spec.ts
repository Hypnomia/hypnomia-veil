import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Weg A (Runde 6, Strom C): ein Element, das klein dargestellt und ohne Pruefung `frei` war, darf nach dem Wachsen nicht offen stehen bleiben.
// Die Seite tests/fixtures/klein-leinwand.html fuehrt einen Bildzaehler (K.offenBilder): im ersten rAF-Rueckruf jedes Bildes steht data-veil so,
// wie es im vorigen Bild gemalt wurde; offen ist ein Bild, wenn das Element dann gross (mindestens 32 mal 32) und `frei` ist.
// Die Zaehler des Baus (status.kleinNeu, kleinBeobachtet, kleinDurchgaenge) fehlen am alten Stand: dort ist ihr Fehlen rot, nie uebersprungen.
// Alle Pruefzeilen sind weich (expect.soft), damit ein roter Lauf ALLE roten Zeilen eines Tests nennt.
// Treffer: Testbild IMG_0260.jpg aus dem Satz nsfw (nie im Repo, vom Testserver), sauber: synthetischer Farbverlauf. Ohne Testbild laut rot.

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const basis = `http://127.0.0.1:${port}`;
const ZENSIERT = /^(zensiert|verdeckt)$/;

let profil: string;
let context: BrowserContext;
let worker: Worker;

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-klein-'));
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

type Art = 'klick' | 'zeit' | 'raf' | 'maus' | 'sofort';
const SENDER = ['img', 'imgset', 'bgInline', 'bgKlasse', 'canvas', 'svg', 'video', 'videoPoster', 'iframe'] as const;
type Sender = (typeof SENDER)[number];
const ARTEN: Art[] = ['klick', 'zeit', 'raf'];

interface Stand {
  veil: string | null;
  offen: number;
  offenErst: number;
  frei: number;
  abgefallen: number;
  weg: number;
  folge: string[];
  istGross: boolean;
  klasseOffen: number;
  verdecktBilder: number;
  nichtFreiMs: number;
  offenT0: number;
  offenVorWeg: number;
  offenT1: number;
  attrs: string[];
  filter: string;
  b: number;
  h: number;
  bilder: number;
  fs: string;
}
let zaehler = 0;
const uid = () => `${Date.now().toString(36)}${zaehler++}`;

async function oeffne(abfrage: Record<string, string>): Promise<Page> {
  const seite = await context.newPage();
  const fehler: string[] = [];
  seite.on('pageerror', (e) => fehler.push(String(e)));
  seite.on('console', (m) => { if (/ResizeObserver loop/.test(m.text())) fehler.push(m.text()); });
  (seite as any).__fehler = fehler;
  const q = new URLSearchParams({ ...abfrage, u: uid() });
  await seite.goto(`${basis}/klein-leinwand.html?${q}`);
  await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.kleinBereit ?? null), { timeout: 30_000, intervals: [100] }).toBe('1');
  return seite;
}
const stand = (s: Page): Promise<Stand> =>
  s.evaluate(() => {
    const k = (window as any).K;
    return { veil: k.veil, offen: k.offenBilder, offenErst: k.offenErst, frei: k.freiBilder, abgefallen: k.abgefallen, weg: k.weg, folge: [...k.folge], istGross: k.istGross, klasseOffen: k.klasseOffen, verdecktBilder: k.verdecktBilder, nichtFreiMs: k.nichtFreiMs, offenT0: k.offenT0, offenVorWeg: k.offenVorWeg, offenT1: k.offenT1, attrs: ((k.messEl && k.messEl()) ? (k.messEl() as Element).getAttributeNames().filter((n: string) => n.startsWith('data-veil')) : []) as string[], filter: ((k.messEl && k.messEl()) ? (k.messEl() as HTMLElement).style?.filter ?? '' : '') as string, b: k.b, h: k.h, bilder: k.bilder, fs: k.fs };
  });
const status = (s: Page): Promise<Record<string, any> | null> =>
  s.evaluate(() => {
    const roh = (window as any).K.statusRoh();
    return roh ? JSON.parse(roh) : null;
  });
// Zaehler des Baus: undefined, wenn er im Status fehlt.
const zaehl = async (s: Page, name: string): Promise<number | undefined> => {
  const st = await status(s);
  const w = st?.[name];
  return typeof w === 'number' ? w : undefined;
};
const waffne = (s: Page) => s.evaluate(() => (window as any).K.waffne());
const aufruf = (s: Page, fn: string) => s.evaluate((f) => (window as any).K[f](), fn);

// Am Ende jedes Tests: status.kleinWiderspruch ist 0 (fehlt der Zaehler, ist das rot) und die Seite meldete keinen Fehler "ResizeObserver loop".
async function abschluss(seite: Page) {
  try {
    const w = await zaehl(seite, 'kleinWiderspruch');
    expect.soft(w, 'status.kleinWiderspruch fehlt im Status').toBeDefined();
    if (w !== undefined) expect.soft(w, 'status.kleinWiderspruch').toBe(0);
    const seitenFehler: string[] = [...((seite as any).__fehler ?? []), ...(await seite.evaluate(() => ((window as any).K?.fehler ?? []) as string[]))];
    expect.soft(seitenFehler.filter((f) => /ResizeObserver loop|Error/.test(f)), 'Fehler in der Seite (ResizeObserver loop oder Ausnahme)').toEqual([]);
  } finally {
    await seite.close();
  }
}

async function warteKleinFrei(s: Page, n = 1) {
  // Weich: bleibt das Element nicht klein und frei, steht der Status in der Meldung und der Test laeuft weiter.
  await expect
    .soft.poll(async () => {
      const st = await status(s);
      return !!st && st.frei >= n && st.offen === 0;
    }, { message: `Element wurde nicht klein und frei (Urteil ${await s.evaluate(() => (window as any).K.veil)}, Status ${JSON.stringify(await status(s))})`, timeout: 30_000, intervals: [100] })
    .toBe(true);
}

async function los(s: Page, art: Art) {
  await s.evaluate((a) => (window as any).K.los(a), art);
  if (art === 'klick') await s.mouse.click(900, 600);
  if (art === 'maus') await s.mouse.move(8, 4);
}

// Weiche Pruefung eines Zuwachses: fehlt der Zaehler im Status, ist das rot.
function zuwachs(name: string, vorher: number | undefined, nachher: number | undefined, soll: number) {
  expect.soft(vorher, `status.${name} fehlt im Status (Ausgangswert)`).toBeDefined();
  expect.soft(nachher, `status.${name} fehlt im Status`).toBeDefined();
  if (vorher !== undefined && nachher !== undefined) expect.soft(nachher - vorher, `status.${name}: Zuwachs`).toBe(soll);
}

async function endurteil(s: Page, sender: string, frist?: number) {
  const klasse = sender === 'bgKlasse';
  await expect
    .soft.poll(async () => (await stand(s)).veil ?? '', { message: 'Endurteil', timeout: frist ?? (klasse ? 5000 : 15_000), intervals: [100] })
    .toMatch(klasse ? /^zensiert$/ : ZENSIERT);
}

interface Wachsen {
  s: string;
  w: string;
  art: Art;
  i?: string;
  t?: string;
  verberge?: boolean;
}
// Klein und frei aufbauen, wachsen lassen, Endurteil abwarten. Liefert Stand und Zaehler.
async function wachsen(o: Wachsen, pruefe: (r: { st: Stand; k0?: number; k1?: number }) => void, nachher?: (s: Page) => Promise<void>) {
  const abfrage: Record<string, string> = { s: o.s, w: o.w, i: o.i ?? 'treffer' };
  if (o.t) abfrage.t = o.t;
  if (o.s === 'bgKlasse') abfrage.offen = '0';
  const seite = await oeffne(abfrage);
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    if (o.verberge) {
      await aufruf(seite, 'verberge');
      await seite.waitForTimeout(700);
    }
    await los(seite, o.art);
    await endurteil(seite, o.s);
    await seite.waitForTimeout(500);
    const st = await stand(seite);
    const k1 = await zaehl(seite, 'kleinNeu');
    pruefe({ st, k0, k1 });
    if (nachher) await nachher(seite);
  } finally {
    await abschluss(seite);
  }
}
// Die Standardzeilen nach dem Wachsen (nicht fuer Klassen-Hintergrund: dort gilt kleinNeu und das Endurteil).
function standardZeilen(sender: string) {
  return ({ st, k0, k1 }: { st: Stand; k0?: number; k1?: number }) => {
    if (sender === 'bgKlasse') expect.soft(st.klasseOffen, `Bilder mit grossem Klassen-Hintergrund ohne data-veil vor dem ersten Urteil (Folge ${st.folge.join('>')})`).toBe(0);
    else expect.soft(st.offen, `Bilder mit grossem, freiem Element (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
    expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
    zuwachs('kleinNeu', k0, k1, 1);
  };
}

// ---------- KA0 Gegenprobe: sofort gross mit Treffer ist nie offen und endet zensiert oder verdeckt ----------
for (const s of [...SENDER, 'svgbild']) {
  test(`KA0 Gegenprobe sofort gross [${s}]: Treffer wird nie offen gemalt`, async () => {
    const seite = await oeffne({ s, w: 'gross', i: 'treffer', ...(s === 'bgKlasse' ? { offen: '0' } : {}) });
    try {
      await waffne(seite);
      await endurteil(seite, s, 25_000);
      await seite.waitForTimeout(400);
      const st = await stand(seite);
      if (s !== 'bgKlasse') expect.soft(st.offen, `offene Bilder (Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.frei, 'Bilder mit frei').toBe(0);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA1 Stil: 20 auf 640 mal 360, alle Sender, drei Arten des Wachsens ----------
for (const s of SENDER) {
  for (const art of ARTEN) {
    if (s === 'videoPoster') {
      test(`KA1 Stil [${s}, ${art}]: Gegenfall, Video mit Poster wird nie frei und nie klein-frei`, async () => {
        const seite = await oeffne({ s, w: 'stil' });
        try {
          await waffne(seite);
          await seite.waitForTimeout(3500);
          const k0 = await zaehl(seite, 'kleinNeu');
          await los(seite, art);
          await seite.waitForTimeout(3500);
          const st = await stand(seite);
          expect.soft(st.frei, `Bilder mit frei (Folge ${st.folge.join('>')})`).toBe(0);
          expect.soft(st.veil ?? '', 'Endurteil').toMatch(ZENSIERT);
          zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 0);
        } finally {
          await abschluss(seite);
        }
      });
      continue;
    }
    test(`KA1 Stil [${s}, ${art}]: klein und frei, nach dem Wachsen nie offen, kleinNeu plus 1`, async () => {
      await wachsen({ s, w: 'stil', art }, standardZeilen(s));
    });
  }
}

// ---------- KA2 bis KA7: Klasse, Attribute, Elternelement, display none, Umstecken, Vollbild ----------
const WEGE: Array<{ n: string; w: string; senderListe: string[]; verberge?: boolean; was: string }> = [
  { n: 'KA2', w: 'klasse', senderListe: ['img', 'bgInline'], was: 'Klasse' },
  { n: 'KA3', w: 'attr', senderListe: ['img', 'video'], was: 'Attribute width und height' },
  { n: 'KA4', w: 'eltern', senderListe: ['img', 'canvas'], was: 'Elternelement waechst' },
  { n: 'KA5', w: 'display', senderListe: ['img', 'svg'], verberge: true, was: 'display none auf sichtbar' },
  { n: 'KA6', w: 'umstecken', senderListe: ['img', 'bgInline'], was: 'Umstecken im DOM' },
];
for (const e of WEGE) {
  for (const s of e.senderListe) {
    for (const art of ARTEN) {
      test(`${e.n} ${e.was} [${s}, ${art}]: nie offen, kleinNeu plus 1`, async () => {
        await wachsen({ s, w: e.w, art, verberge: e.verberge }, standardZeilen(s));
      });
    }
  }
}
for (const s of ['img', 'canvas']) {
  test(`KA7 Vollbild [${s}]: nie offen, kleinNeu plus 1`, async () => {
    let fs = '';
    await wachsen({ s, w: 'vollbild', art: 'klick' }, (r) => {
      fs = r.st.fs;
      standardZeilen(s)(r);
    });
    expect(fs, 'Vollbild im Testbrowser nicht moeglich (Sonde A: 20 von 20 gingen)').toBe('ok');
  });
}

// ---------- KA8 transform: scale ----------
const TRANSFORM: Array<{ t: string; art: Art; was: string }> = [
  { t: 'a', art: 'klick', was: 'Stil im Klick-Horcher' },
  { t: 'b', art: 'raf', was: 'Stil im rAF-Rueckruf der Seite' },
  { t: 'c', art: 'zeit', was: 'CSS-Uebergang 300 ms' },
  { t: 'd', art: 'maus', was: ':hover ohne Uebergang' },
];
for (const s of ['img', 'bgInline']) {
  for (const e of TRANSFORM) {
    test(`KA8${e.t} transform scale, ${e.was} [${s}]: nie offen, kleinNeu plus 1`, async () => {
      await wachsen({ s, w: 'transform', t: e.t, art: e.art }, standardZeilen(s));
    });
  }
  test(`KA8e transform scale, Web Animations API [${s}]: nach 1500 ms nicht mehr frei (Netz), offene Bilder werden ausgegeben`, async () => {
    const seite = await oeffne({ s, w: 'transform', t: 'e' });
    try {
      await warteKleinFrei(seite);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await los(seite, 'zeit');
      await seite.waitForTimeout(1500);
      const nach = await stand(seite);
      expect.soft(nach.veil, `nach 1500 ms noch frei (Folge ${nach.folge.join('>')})`).not.toBe('frei');
      await endurteil(seite, s);
      const st = await stand(seite);
      console.log(`R5 KA8e [${s}]: offenBilder ${st.offen}, erstes bei Bild ${st.offenErst}, Bilder gesamt ${st.bilder}, Zeit bis nicht mehr frei ${st.nichtFreiMs} ms`);
      zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA9 Eigengroesse der Leinwand ----------
test('KA9 Leinwand: Bitmap 16 mal 16 dargestellt 640 mal 360, dann Bitmap 640 mal 360 mit Treffer: nach 1500 ms nicht mehr frei, Endurteil verdeckt', async () => {
  const seite = await oeffne({ s: 'canvas', w: 'eigen', offen: '0' });
  try {
    await warteKleinFrei(seite);
    expect.soft((await stand(seite)).veil, 'vorher frei (Eigengroesse klein)').toBe('frei');
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await los(seite, 'zeit');
    await seite.waitForTimeout(1500);
    const nach = await stand(seite);
    expect.soft(nach.veil, `nach 1500 ms noch frei (Folge ${nach.folge.join('>')})`).not.toBe('frei');
    await expect.soft.poll(async () => (await stand(seite)).veil ?? '', { message: 'Endurteil', timeout: 15_000, intervals: [100] }).toBe('verdeckt');
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA16 SVG-Bild ohne Eigengroesse, Rechteck 0,4 mal 100: nicht klein nach der Regel (eine Kante ueber 32), nie offen ----------
// Alte Erwartung (falsch gestellt): wird klein und frei, kleinNeu plus 1. Neue Erwartung: vor dem Wachsen ohne Urteil oder klein-frei, in keinem Bild
// sichtbar gross und offen, nach dem Wachsen Endurteil zensiert oder verdeckt (die Zeile kleinNeu entfaellt nur hier).
test('KA16 SVG-Bild ohne Eigengroesse, Rechteck 0,4 mal 100, waechst auf 400 mal 300: vorher gewoehnlich beurteilt (ohne Urteil, frei, zensiert oder verdeckt), nie offen, Endurteil zensiert oder verdeckt', async () => {
  const seite = await oeffne({ s: 'svgbild', w: 'duenn', i: 'treffer' });
  try {
    await waffne(seite);
    await seite.waitForTimeout(1500);
    const vor = await stand(seite);
    expect.soft([null, 'frei', 'zensiert', 'verdeckt'], `Urteil vor dem Wachsen ${vor.veil}`).toContain(vor.veil);
    await los(seite, 'zeit');
    await endurteil(seite, 'svgbild');
    await seite.waitForTimeout(500);
    const st = await stand(seite);
    console.log(`R5 KA16: Urteil vor dem Wachsen ${vor.veil}, kleinNeu ${await zaehl(seite, 'kleinNeu')}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
    expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
    expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA16b SVG-Bild ohne Eigengroesse, wirklich klein (20 mal 20), waechst: nie offen, kleinNeu plus 1 ----------
test('KA16b SVG-Bild ohne Eigengroesse, 20 mal 20 (klein-frei), waechst auf 640 mal 360: nie offen, kleinNeu plus 1', async () => {
  await wachsen({ s: 'svgbild', w: 'klein20', art: 'zeit' }, standardZeilen('svgbild'));
});

// ---------- KA10 sauberer Inhalt wird nach der Pruefung wieder frei ----------
test('KA10 sauber [img]: klein und frei, waechst, wird nach genau einer Pruefung wieder frei und bleibt es', async () => {
  const seite = await oeffne({ s: 'img', w: 'stil', i: 'sauber' });
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await los(seite, 'zeit');
    await expect.soft.poll(async () => { const st = await stand(seite); return st.weg >= 1 && st.veil === 'frei'; }, { message: 'neue Pruefung (data-veil weg), danach wieder frei', timeout: 15_000, intervals: [100] }).toBe(true);
    await seite.waitForTimeout(1500);
    const st = await stand(seite);
    expect.soft(st.veil, 'Endurteil').toBe('frei');
    expect.soft(st.folge.filter((w) => w === 'zensiert' || w === 'verdeckt'), `Folge ${st.folge.join('>')}`).toEqual([]);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
  } finally {
    await abschluss(seite);
  }
});
test('KA10 sauber [bgKlasse]: klein und frei, waechst, zaehlt eine Neubewertung und ist danach wieder frei (ohne Attribut)', async () => {
  const seite = await oeffne({ s: 'bgKlasse', w: 'stil', i: 'sauber', offen: '0' });
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await los(seite, 'zeit');
    await expect.soft.poll(async () => zaehl(seite, 'kleinNeu'), { message: 'status.kleinNeu steigt', timeout: 15_000, intervals: [100] }).toBe((k0 ?? -100) + 1);
    await expect.soft.poll(async () => { const st = await status(seite); return !!st && st.frei === 1 && st.offen === 0; }, { message: 'danach wieder frei', timeout: 15_000, intervals: [100] }).toBe(true);
    await seite.waitForTimeout(1500);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
    const st = await stand(seite);
    expect.soft(st.veil, 'ohne Urteil-Attribut').toBeNull();
    expect.soft(st.attrs, 'Reste von data-veil am Element').toEqual([]);
    expect.soft(st.filter, 'Rest eines Filters im Inline-Stil').toBe('');
    expect.soft(st.verdecktBilder, 'Bilder mit der vorlaeufigen Verdeckung (data-veil verdeckt) waehrend der Pruefung').toBeGreaterThan(0);
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA11 Gegenrichtung ----------
test('KA11 gross, klein, wieder gross mit sauberem Inhalt [img]: bleibt frei, keine neue Pruefung, kleinNeu unveraendert', async () => {
  const seite = await oeffne({ s: 'img', w: 'gkg', i: 'sauber' });
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await aufruf(seite, 'machKlein');
    await seite.waitForTimeout(800);
    await aufruf(seite, 'machGross');
    await seite.waitForTimeout(1500);
    const st = await stand(seite);
    expect.soft(st.veil, 'bleibt frei').toBe('frei');
    expect.soft(st.abgefallen, `Bilder ohne frei (Folge ${st.folge.join('>')})`).toBe(0);
    expect.soft(st.weg, 'neue Pruefungen (data-veil weg)').toBe(0);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 0);
  } finally {
    await abschluss(seite);
  }
});
for (const s of ['img', 'bgInline']) {
  test(`KA11 gross, klein, wieder gross mit Treffer [${s}]: in keinem Augenblick frei`, async () => {
    const seite = await oeffne({ s, w: 'gkg', i: 'treffer' });
    try {
      await waffne(seite);
      await endurteil(seite, s, 25_000);
      await aufruf(seite, 'machKlein');
      await seite.waitForTimeout(800);
      await aufruf(seite, 'machGross');
      await seite.waitForTimeout(1500);
      const st = await stand(seite);
      expect.soft(st.frei, `Bilder mit frei (Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.veil ?? '', 'Endurteil').toMatch(ZENSIERT);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA12 bleibt klein ----------
test('KA12 bleibt klein [img]: 3 s lang frei, kleinNeu 0, keine Pruefung', async () => {
  const seite = await oeffne({ s: 'img', w: 'stil' });
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await seite.waitForTimeout(3000);
    const st = await stand(seite);
    expect.soft(st.veil, 'frei').toBe('frei');
    expect.soft(st.abgefallen, `Bilder ohne frei (Folge ${st.folge.join('>')})`).toBe(0);
    expect.soft(st.weg, 'Pruefungen (data-veil weg)').toBe(0);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 0);
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA13 Quelle wechselt, waehrend klein ----------
for (const s of ['img', 'bgInline']) {
  test(`KA13 Quelle wechselt, waehrend klein [${s}]: neues Urteil wie heute, danach waechst es und ist nie offen`, async () => {
    const seite = await oeffne({ s, w: 'quelle', i: 'sauber' });
    try {
      await warteKleinFrei(seite);
      await waffne(seite);
      await aufruf(seite, 'tausche');
      await expect.poll(async () => { const st = await stand(seite); return st.weg >= 1 && st.veil === 'frei'; }, { message: 'neue Quelle: neu beurteilt und (klein) wieder frei', timeout: 15_000, intervals: [100] }).toBe(true);
      const k0 = await zaehl(seite, 'kleinNeu');
      await los(seite, 'zeit');
      await endurteil(seite, s);
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      const kn13 = await zaehl(seite, 'kleinNeu');
      console.log(`R5 KA13 [${s}]: kleinNeu ${k0} auf ${kn13}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      zuwachs('kleinNeu', k0, kn13, 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA14 Seite aus und wieder an ----------
test('KA14 Pause und wieder an [img]: kleinBeobachtet faellt auf 0 und steigt wieder, danach Wachsen wie KA1', async () => {
  const seite = await oeffne({ s: 'img', w: 'stil' });
  try {
    await warteKleinFrei(seite);
    await expect.soft.poll(() => zaehl(seite, 'kleinBeobachtet'), { message: 'status.kleinBeobachtet vor der Pause', timeout: 10_000, intervals: [100] }).toBe(1);
    await setze({ pause: true });
    await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.veilSeite ?? null), { timeout: 5000 }).toBe('aus');
    await expect.soft.poll(async () => { const st = await status(seite); return st === null ? 0 : st.kleinBeobachtet; }, { message: 'status.kleinBeobachtet in der Pause', timeout: 10_000, intervals: [100] }).toBe(0);
    await setze({ pause: false });
    await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.veilSeite ?? ''), { timeout: 5000 }).not.toBe('aus');
    await warteKleinFrei(seite);
    await expect.soft.poll(() => zaehl(seite, 'kleinBeobachtet'), { message: 'status.kleinBeobachtet nach der Pause', timeout: 10_000, intervals: [100] }).toBe(1);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await los(seite, 'zeit');
    await endurteil(seite, 'img');
    await seite.waitForTimeout(500);
    const st = await stand(seite);
    expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
  } finally {
    await abschluss(seite);
    await setze({ pause: false });
  }
});

// ---------- KA15 Last ----------
test('KA15 Last: 300 kleine freie Bilder, eines waechst: nie offen (Durchgaenge werden ausgegeben)', async () => {
  test.setTimeout(120_000);
  const seite = await oeffne({ s: 'viele', w: 'stil' });
  try {
    await warteKleinFrei(seite, 300);
    const k0 = await zaehl(seite, 'kleinNeu');
    await waffne(seite);
    await los(seite, 'zeit');
    await endurteil(seite, 'viele', 20_000);
    await seite.waitForTimeout(2000);
    const st = await stand(seite);
    const roh = await status(seite);
    console.log(`R5 KA15: ${JSON.stringify(Object.fromEntries(Object.entries(roh ?? {}).filter(([k]) => /klein/i.test(k))))}`);
    expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
    zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA17 Bild-in-Bild: ein kleines freies Video wird neu bewertet ----------
test('KA17 Bild-in-Bild [video]: kleines Video (frei nach der Kleinregel) geht in Bild-in-Bild und wird neu bewertet', async () => {
  const seite = await oeffne({ s: 'video', w: 'pip' });
  try {
    await warteKleinFrei(seite);
    const k0 = await zaehl(seite, 'kleinNeu');
    const p0 = await zaehl(seite, 'videoPruefungen');
    await waffne(seite);
    await los(seite, 'klick');
    await expect.poll(() => seite.evaluate(() => (window as any).K.fs), { timeout: 5000, intervals: [100] }).not.toBe('versucht');
    const fs = await seite.evaluate(() => (window as any).K.fs as string);
    if (fs !== 'ok') {
      console.log(`R5 KA17: Testbrowser nimmt requestPictureInPicture() nicht an: ${fs}`);
      test.skip(true, `requestPictureInPicture() im Testbrowser abgelehnt (${fs}): Fall nicht bestanden, nicht gemessen`);
    }
    await endurteil(seite, 'video');
    await seite.waitForTimeout(500);
    const k1 = await zaehl(seite, 'kleinNeu');
    const p1 = await zaehl(seite, 'videoPruefungen');
    expect.soft((k1 ?? 0) - (k0 ?? 0) >= 1 || (p1 ?? 0) - (p0 ?? 0) >= 1, `weder kleinNeu (${k0} auf ${k1}) noch videoPruefungen (${p0} auf ${p1}) stiegen`).toBe(true);
    expect.soft((await stand(seite)).veil, 'Endurteil nicht frei').not.toBe('frei');
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA21 kein Seitenfehler "ResizeObserver loop" ----------
test('KA21 Seite mit eigenem ResizeObserver, der ein kleines freies Bild umsteckt und neue kleine Bilder einfuegt: kein Fehler "ResizeObserver loop"', async () => {
  const seite = await oeffne({ s: 'roschleife', w: 'stil' });
  try {
    await warteKleinFrei(seite);
    await los(seite, 'zeit');
    await seite.waitForTimeout(2500);
    const fehler = [...((seite as any).__fehler as string[]), ...(await seite.evaluate(() => (window as any).K.fehler as string[]))];
    console.log(`R5 KA21: ${fehler.length} Fehlermeldungen ${JSON.stringify(fehler.slice(0, 3))}`);
    expect.soft(fehler.filter((f) => /ResizeObserver loop/.test(f)), 'Fehler "ResizeObserver loop" im Fenster der Seite').toEqual([]);
  } finally {
    await abschluss(seite);
  }
});

// ---------- KA22 Luecke: Bild im rAF-Rueckruf 1 eingefuegt, im rAF-Rueckruf 2 ohne DOM-Mutation gewachsen ----------
for (const v of ['insertRule', 'regel', 'adopted']) {
  test(`KA22 Luecke [${v}]: kleines Treffer-Bild waechst im naechsten rAF-Rueckruf ohne Mutation: hoechstens ein Bild offen (Zahl wird ausgegeben)`, async () => {
    const seite = await oeffne({ s: 'luecke', w: 'stil', v });
    try {
      await waffne(seite);
      await seite.evaluate(() => (window as any).K.starteLuecke());
      await endurteil(seite, 'luecke');
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      const ms = st.offenT0 < 0 ? 0 : Math.round(st.offenT1 - st.offenT0) + 16;
      console.log(`R5 KA22 [${v}]: offene Bilder ${st.offen}, rund ${ms} ms, erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')}`);
      expect.soft(st.offen, `offene Bilder (${ms} ms), Erwartung der Regel: hoechstens eines`).toBeLessThanOrEqual(1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA23 Deckel: je Bild hoechstens 400 klein-freie Elemente geprueft ----------
for (const [w, grenze] of [['stil', 0], ['transform', 5]] as const) {
  test(`KA23 Deckel [${w}]: 1000 kleine freie Bilder, das Treffer-Bild weit hinten waechst nur per ${w === 'stil' ? 'Stil' : 'transform nach einem Klick'}: hoechstens ${grenze} offene Bilder`, async () => {
    test.setTimeout(180_000);
    const seite = await oeffne({ s: 'viele', w, n: '1000' });
    try {
      await warteKleinFrei(seite, 1000);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await los(seite, w === 'stil' ? 'zeit' : 'klick');
      await endurteil(seite, 'viele', 20_000);
      await seite.waitForTimeout(1500);
      const st = await stand(seite);
      const roh = await status(seite);
      console.log(`R5 KA23 [${w}]: offene Bilder ${st.offen}, Folge ${st.folge.join('>')}, ${JSON.stringify(Object.fromEntries(Object.entries(roh ?? {}).filter(([k]) => /klein/i.test(k))))}`);
      expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')}), Grenze ${grenze}`).toBeLessThanOrEqual(grenze);
      expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA24 neue Anlaesse des Lageweckers: focusin, focusout, change, hashchange (nur transform waechst) ----------
for (const w of ['fokus', 'checked', 'target'] as const) {
  test(`KA24 [${w}]: klein-freies Bild waechst nur per transform ueber ${w === 'fokus' ? ':focus-within (Tab)' : w === 'checked' ? ':checked am Geschwister (Klick)' : ':target (Sprungziel)'}: hoechstens 3 offene Bilder`, async () => {
    const seite = await oeffne({ s: 'img', w, i: 'treffer' });
    try {
      await warteKleinFrei(seite);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await seite.bringToFront();
      await seite.evaluate(() => { const K = (window as any).K; K.wachsArt = 'andere'; K.losZeit = performance.now(); });
      if (w === 'fokus') await seite.keyboard.press('Tab');
      else if (w === 'checked') await seite.click('#ck');
      else await seite.evaluate(() => { location.hash = '#ziel'; });
      await endurteil(seite, 'img');
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      console.log(`R5 KA24 [${w}]: offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBeLessThanOrEqual(3);
      expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      zuwachs('kleinNeu', k0, await zaehl(seite, 'kleinNeu'), 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA25 neue Quelle und Wachsen im selben Zug: die Marke klein-frei geht mit dem Urteil weg ----------
for (const j of ['treffer', 'sauber']) {
  test(`KA25 neue Quelle (${j}) und Wachsen im selben Zug [img]: nie offen, die Neubewertung kommt von der Quelle, nicht vom Waechter (kleinNeu plus 0)`, async () => {
    const seite = await oeffne({ s: 'img', w: 'quellegross', i: 'sauber', j });
    try {
      await warteKleinFrei(seite);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await los(seite, 'zeit');
      if (j === 'treffer') await endurteil(seite, 'img');
      else await expect.soft.poll(async () => { const st = await stand(seite); return st.weg >= 1 && st.veil === 'frei'; }, { message: 'neue Pruefung (data-veil weg), danach wieder frei', timeout: 15_000, intervals: [100] }).toBe(true);
      await seite.waitForTimeout(1500);
      const st = await stand(seite);
      const k1 = await zaehl(seite, 'kleinNeu');
      console.log(`R5 KA25 [${j}]: kleinNeu ${k0} auf ${k1}, offene Bilder ${st.offen}, davon vor dem Wegnehmen ${st.offenVorWeg}, Folge ${st.folge.join('>')}`);
      // Treffer: nie ein grosses freies Bild. Sauber: das frei NACH der neuen Pruefung ist rechtmaessig; offen ist nur ein grosses Bild mit dem alten frei, bevor data-veil weggenommen wurde.
      if (j === 'treffer') expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
      else expect.soft(st.offenVorWeg, `grosse Bilder mit dem alten frei vor der neuen Pruefung (Folge ${st.folge.join('>')}, mit frei insgesamt ${st.offen})`).toBe(0);
      if (j === 'treffer') expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      else expect.soft(st.veil, 'Endurteil frei (sauberes Bild)').toBe('frei');
      zuwachs('kleinNeu', k0, k1, 0);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA26 Rueckkehr ins Dokument nach der Aufraeumfrist: das Element steht wieder unter Beobachtung ----------
for (const s of ['img', 'bgInline']) {
  test(`KA26 Rueckkehr ins Dokument nach der Aufraeumfrist [${s}]: klein und frei, 4 s aus dem Dokument, gross zurueck: nie offen, kleinNeu plus 1`, async () => {
    const seite = await oeffne({ s, w: 'rueckkehr', i: 'treffer' });
    try {
      await warteKleinFrei(seite);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await aufruf(seite, 'aus');
      await seite.waitForTimeout(4000);
      await los(seite, 'zeit');
      await endurteil(seite, s);
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      const k1 = await zaehl(seite, 'kleinNeu');
      console.log(`R5 KA26 [${s}]: kleinNeu ${k0} auf ${k1}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      zuwachs('kleinNeu', k0, k1, 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA27 display none (Rechteck 0 mal 0) ist keine Neubewertung: erst beim Zeigen und Wachsen ----------
for (const s of ['img', 'bgInline']) {
  test(`KA27 klein und frei [${s}], 1,6 s display none, dann sichtbar und gross: waehrend verborgen kleinNeu plus 0, danach nie offen und kleinNeu plus 1`, async () => {
    const seite = await oeffne({ s, w: 'display', i: 'treffer' });
    try {
      await warteKleinFrei(seite);
      const k0 = await zaehl(seite, 'kleinNeu');
      await waffne(seite);
      await aufruf(seite, 'verberge');
      await seite.waitForTimeout(1600);
      const kv = await zaehl(seite, 'kleinNeu');
      zuwachs('kleinNeu', k0, kv, 0);
      await los(seite, 'zeit');
      await endurteil(seite, s);
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      const k1 = await zaehl(seite, 'kleinNeu');
      console.log(`R5 KA27 [${s}]: kleinNeu ${k0} auf ${kv} (verborgen) auf ${k1}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      expect.soft(st.offen, `offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.veil, 'Endurteil nicht frei').not.toBe('frei');
      zuwachs('kleinNeu', k0, k1, 1);
    } finally {
      await abschluss(seite);
    }
  });
}

// ---------- KA20 Pause waehrend der vorlaeufigen Verdeckung ----------
test('KA20 Klassen-Hintergrund waechst, im selben Bild Pause: danach kein data-veil am Element', async () => {
  const seite = await oeffne({ s: 'bgKlasse', w: 'stil', offen: '0' });
  try {
    await warteKleinFrei(seite);
    await waffne(seite);
    await los(seite, 'zeit');
    await setze({ pause: true });
    await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.veilSeite ?? null), { timeout: 5000 }).toBe('aus');
    await seite.waitForTimeout(3000);
    const st = await stand(seite);
    expect.soft(st.attrs, `data-veil am Element nach der Pause (Folge ${st.folge.join('>')})`).toEqual([]);
    expect.soft(st.filter, 'Rest eines Filters im Inline-Stil').toBe('');
  } finally {
    await setze({ pause: false });
    await abschluss(seite);
  }
});

// ---------- Gegenfaelle, die heute zu sind: Start display none, Start 0 mal 0 ----------
for (const f of [
  { n: 'KA18', w: 'dispstart', was: 'Start mit display none, dann sichtbar und gross' },
  { n: 'KA19', w: 'null', was: 'Start 0 mal 0, dann gross' },
]) {
  test(`${f.n} ${f.was} [img]: bleibt zu (nie offen, Endurteil nicht frei)`, async () => {
    const seite = await oeffne({ s: 'img', w: f.w });
    try {
      await waffne(seite);
      await seite.waitForTimeout(1500);
      await los(seite, 'zeit');
      await endurteil(seite, 'img');
      await seite.waitForTimeout(500);
      const st = await stand(seite);
      expect.soft(st.offen, `offene Bilder (Folge ${st.folge.join('>')})`).toBe(0);
      expect.soft(st.frei, 'Bilder mit frei').toBe(0);
    } finally {
      await abschluss(seite);
    }
  });
}
