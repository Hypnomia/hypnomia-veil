import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Runde 6, O4 (mit W1, W2, W8, W11, W12): Hintergruende aus Stylesheets, die sich nach dem Laden aendern.
// Die Seite tests/fixtures/klasse-wechsel.html fuehrt einen Bildzaehler (rAF). "Offen" ist ein Element, das im Sichtbereich liegt, dessen berechneter
// background-image die Treffer-Adresse zeigt und das weder data-veil verdeckt noch zensiert, keinen Filter und keine Deckkraft 0 hat.
// offenMs: vom ersten Bild, in dem der Wechsel angekommen ist, bis zum ersten Bild, in dem das Element nicht mehr offen ist.
// Grenzen: schneller Weg (Einfuegen, Attribut an Element oder Vorfahr mit hoechstens 400 Nachfahren, :hover) 400 ms, Netz-Durchgang (neues Stylesheet,
// CSSOM, var(), mehr als 400 Nachfahren) 2500 ms. Die Grenzen werden nicht angepasst, nur gemeldet.
// Alle Pruefzeilen sind weich (expect.soft), damit ein roter Lauf ALLE roten Zeilen eines Tests nennt. Zaehler des Baus (klasseNeu, klasseDurchgaenge,
// klasseDurchgangMs, klasseAngesehen) fehlen am alten Stand: dort ist ihr Fehlen rot, nie uebersprungen.
// Treffer: Testbild IMG_0260.jpg aus dem Satz nsfw (nie im Repo, vom Testserver), sauber: synthetischer Farbverlauf. Ausgaben der Zahlen tragen den Vorsatz "R5 KW".

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const basis = `http://127.0.0.1:${port}`;
const ZENSIERT = /^(zensiert|verdeckt)$/;
const GR_SCHNELL = 400;
const GR_NETZ = 2500;
const FRIST_URTEIL = 15_000;

let profil: string;
let context: BrowserContext;
let worker: Worker;

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-kw-'));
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

let zaehler = 0;
const uid = () => `${Date.now().toString(36)}${zaehler++}`;

async function oeffne(abfrage: Record<string, string>): Promise<Page> {
  const seite = await context.newPage();
  const fehler: string[] = [];
  seite.on('pageerror', (e) => fehler.push(String(e)));
  seite.on('console', (m) => {
    if (/ResizeObserver loop/.test(m.text())) fehler.push(m.text());
  });
  (seite as any).__fehler = fehler;
  const q = new URLSearchParams({ ...abfrage, u: uid() });
  await seite.goto(`${basis}/klasse-wechsel.html?${q}`);
  await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.kwBereit ?? null), { timeout: 30_000, intervals: [100] }).toBe('1');
  return seite;
}

interface Messung {
  wirksam: boolean;
  vorlaufMs: number | null;
  offenMs: number | null;
  offenBilder: number;
  wiederOffen: number;
  wurzelFilter: number;
  veil: string | null;
  folge: string[];
  bilder: number;
  hgBilder: number;
  inlineNone: number;
  langsterTask: number;
  probe: string;
  freiGesehen: number;
}
const messung = (s: Page): Promise<Messung> => s.evaluate(() => (window as any).K.messung());
const zustand = (s: Page): Promise<Record<string, string | null> | null> => s.evaluate(() => (window as any).K.zustand());
const status = (s: Page): Promise<Record<string, any> | null> =>
  s.evaluate(() => {
    const roh = (window as any).K.statusRoh();
    return roh ? JSON.parse(roh) : null;
  });
const zaehl = async (s: Page, name: string): Promise<number | undefined> => {
  const w = (await status(s))?.[name];
  return typeof w === 'number' ? w : undefined;
};
interface Zaehler {
  neu?: number;
  durchgaenge?: number;
  ms?: number;
  angesehen?: number;
  ausSpeicher?: number;
}
const zaehler4 = async (s: Page): Promise<Zaehler> => ({
  neu: await zaehl(s, 'klasseNeu'),
  durchgaenge: await zaehl(s, 'klasseDurchgaenge'),
  ms: await zaehl(s, 'klasseDurchgangMs'),
  angesehen: await zaehl(s, 'klasseAngesehen'),
  ausSpeicher: await zaehl(s, 'klasseAusSpeicher'),
});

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

async function warteFrei(s: Page) {
  await expect
    .soft.poll(
      async () => {
        const st = await status(s);
        return !!st && st.frei >= 1 && st.offen === 0;
      },
      { message: 'Ausgangszustand: das Element ist frei (status.frei mindestens 1, status.offen 0)', timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
}

function zuwachsMind(name: string, vorher: number | undefined, nachher: number | undefined, mind: number) {
  expect.soft(nachher, `status.${name} fehlt im Status`).toBeDefined();
  if (vorher !== undefined && nachher !== undefined) expect.soft(nachher - vorher, `status.${name}: Zuwachs mindestens ${mind}`).toBeGreaterThanOrEqual(mind);
}

async function endurteil(s: Page, muster: RegExp = ZENSIERT, frist = FRIST_URTEIL) {
  await expect.soft.poll(async () => (await messung(s)).veil ?? '', { message: 'Endurteil', timeout: frist, intervals: [100] }).toMatch(muster);
}

interface Lauf {
  name: string;
  f: string;
  extra?: Record<string, string>;
  // frei: erst warten, bis das Element frei ist; ruhe: 2 s warten (nichts verfolgt)
  vorher: 'frei' | 'ruhe';
  grenze: number;
  // Mausbewegung statt K.wechsel (:hover): Ziel in Seitenpunkten
  maus?: [number, number];
  // Netz-Durchgang erwartet: klasseDurchgaenge steigt
  netz?: boolean;
  // klasseNeu steigt um mindestens 1 (ein schon freies Element wechselt)
  neu?: boolean;
  // Wurzelelement html und body duerfen nie unscharf sein
  wurzelFrei?: boolean;
  davor?: (s: Page) => Promise<void>;
  // nach den Standardzeilen, vor dem Schliessen der Seite
  nachher?: (s: Page, m: Messung) => Promise<void>;
}

// Wechsel ausloesen, Endurteil abwarten, Zahlen und Pruefzeilen. Liefert die Messung.
async function wechsellauf(l: Lauf, vorhanden?: Page): Promise<void> {
  const seite = vorhanden ?? (await oeffne({ f: l.f, ...(l.extra ?? {}) }));
  try {
    if (l.vorher === 'frei') await warteFrei(seite);
    else await seite.waitForTimeout(2000);
    if (l.davor) await l.davor(seite);
    if (l.maus) await seite.mouse.move(1000, 650);
    const z0 = await zaehler4(seite);
    if (l.maus) {
      await seite.evaluate(() => (window as any).K.armiere());
      await seite.mouse.move(l.maus[0], l.maus[1]);
    } else {
      await seite.evaluate(() => (window as any).K.los());
    }
    await endurteil(seite);
    await seite.waitForTimeout(800);
    const m = await messung(seite);
    const z1 = await zaehler4(seite);
    console.log(
      `R5 ${l.name} offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} wirksamNach=${m.vorlaufMs} veil=${m.veil} folge=${m.folge.join('>')} ` +
        `dNeu=${z0.neu === undefined || z1.neu === undefined ? '?' : z1.neu - z0.neu} dDurchgaenge=${z0.durchgaenge === undefined || z1.durchgaenge === undefined ? '?' : z1.durchgaenge - z0.durchgaenge} ` +
        `dMs=${z0.ms === undefined || z1.ms === undefined ? '?' : (z1.ms - z0.ms).toFixed(1)} dAngesehen=${z0.angesehen === undefined || z1.angesehen === undefined ? '?' : z1.angesehen - z0.angesehen} bilder=${m.bilder}`,
    );
    expect.soft(m.wirksam, 'Fixture: der Treffer-Hintergrund wurde nie wirksam').toBe(true);
    if (m.offenMs === null) expect.soft(m.offenMs, `Element blieb offen bis zum Ende (offene Bilder ${m.offenBilder}, Folge ${m.folge.join('>')})`).not.toBeNull();
    else expect.soft(m.offenMs, `offenMs (Grenze ${l.grenze}, offene Bilder ${m.offenBilder}, Folge ${m.folge.join('>')})`).toBeLessThanOrEqual(l.grenze);
    expect.soft(m.wiederOffen, `Bilder, in denen das Element nach dem ersten nicht offenen Bild wieder offen war (Folge ${m.folge.join('>')})`).toBe(0);
    if (l.neu) zuwachsMind('klasseNeu', z0.neu, z1.neu, 1);
    if (l.netz) zuwachsMind('klasseDurchgaenge', z0.durchgaenge, z1.durchgaenge, 1);
    if (l.wurzelFrei) {
      expect.soft(m.wurzelFilter, 'Bilder, in denen html oder body einen Filter hatten').toBe(0);
      const zu = await zustand(seite);
      expect.soft(zu?.htmlFilter, 'berechneter filter an html').toBe('none');
    }
    if (l.nachher) await l.nachher(seite, m);
  } finally {
    await abschluss(seite);
  }
}

// ---------- KW0 Gegenfall (Bestand): Klassen-Hintergrund mit Treffer beim Laden ----------
test('KW0 Gegenfall: Treffer als Klasse schon beim Laden endet zensiert oder verdeckt', async () => {
  const s = await oeffne({ f: 'laden' });
  try {
    await endurteil(s);
    const m = await messung(s);
    console.log(`R5 KW0 offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
    expect.soft(m.wiederOffen, 'wieder offen nach dem Urteil').toBe(0);
  } finally {
    await abschluss(s);
  }
});

// ---------- KW1 D4a: Klassenwechsel am Element, am Elternelement, am body (Netz) ----------
test('KW1 D4a: Klassenwechsel am Element auf Treffer (schnell)', async () => {
  await wechsellauf({ name: 'KW1', f: 'elem', vorher: 'frei', grenze: GR_SCHNELL, neu: true });
});
test('KW1b D4a: Klassenwechsel am Elternelement (.dunkel .karte, schnell)', async () => {
  await wechsellauf({ name: 'KW1b', f: 'eltern', vorher: 'frei', grenze: GR_SCHNELL, neu: true });
});
test('KW1c D4a: Klassenwechsel am body mit mehr als 400 Nachfahren (Netz)', async () => {
  await wechsellauf({ name: 'KW1c', f: 'body', vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true, wurzelFrei: true });
});

test('KW1d D4a: Selektor an data-thema am Elternelement, Wechsel des Attributs (nur Netz)', async () => {
  await wechsellauf({ name: 'KW1d', f: 'thema', vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true });
});

// ---------- KW2 D4b: neues Stylesheet gibt einer vorhandenen Klasse den Treffer (Netz) ----------
for (const sub of ['style', 'link', 'regel', 'adopt']) {
  test(`KW2 D4b: neues Stylesheet [${sub}] (Netz)`, async () => {
    await wechsellauf({ name: `KW2-${sub}`, f: 'blatt', extra: { sub }, vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true });
  });
}
// CSSOM und adoptedStyleSheets melden keine Mutation: der Durchgang kommt beim naechsten Anlass. Dieselben Unterfaelle mit einem harmlosen Anlass danach.
for (const sub of ['regel', 'adopt']) {
  test(`KW2 D4b: neues Stylesheet [${sub}] mit einem Anlass danach (Netz)`, async () => {
    await wechsellauf({ name: `KW2-${sub}+anlass`, f: 'blatt', extra: { sub, anlass: '1' }, vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true });
  });
}

// ---------- KW3 D4c: :hover setzt den Treffer-Hintergrund ----------
test('KW3 D4c: :hover am Element, echte Mausbewegung (schnell)', async () => {
  await wechsellauf({ name: 'KW3', f: 'hover', vorher: 'ruhe', grenze: GR_SCHNELL, maus: [320, 180] });
});
test('KW3b D4c: :hover am Elternelement wirkt auf ein Kind (schnell)', async () => {
  await wechsellauf({ name: 'KW3b', f: 'hoverEltern', vorher: 'ruhe', grenze: GR_SCHNELL, maus: [320, 450] });
});

// ---------- KW4 D9c / W2: data: im Stylesheet ----------
test('KW4a D9c: Klasse mit url(data:...) (Treffer) schon beim Laden', async () => {
  test.setTimeout(90_000);
  const s = await oeffne({ f: 'dataLoad' });
  try {
    await endurteil(s);
    await s.waitForTimeout(800);
    const m = await messung(s);
    console.log(`R5 KW4a offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
    expect.soft(m.wirksam, 'Fixture: der data-Hintergrund wurde nie wirksam').toBe(true);
    if (m.offenMs === null) expect.soft(m.offenMs, 'Element blieb offen bis zum Ende').not.toBeNull();
    else expect.soft(m.offenMs, `offenMs ab dem Laden (Grenze ${GR_NETZ})`).toBeLessThanOrEqual(GR_NETZ);
    expect.soft(m.wiederOffen, 'wieder offen nach dem ersten nicht offenen Bild').toBe(0);
  } finally {
    await abschluss(s);
  }
});
test('KW4b D9c: Klassenwechsel auf url(data:...) (Treffer)', async () => {
  test.setTimeout(90_000);
  await wechsellauf({ name: 'KW4b', f: 'dataWechsel', vorher: 'frei', grenze: GR_SCHNELL, neu: true });
});

// ---------- KW5 D12 / W11: Block mit 500 Kindern in einem Stueck, Treffer-Klasse bei Kind 450 (Gegenfall: Kind 50) ----------
test('KW5 D12: Block mit 500 Kindern eingefuegt, Treffer-Klasse bei Kind 450', async () => {
  await wechsellauf({ name: 'KW5-450', f: 'gross', extra: { n: '450' }, vorher: 'ruhe', grenze: GR_SCHNELL });
});
test('KW5 Gegenfall: Block mit 500 Kindern eingefuegt, Treffer-Klasse bei Kind 50 (wie heute)', async () => {
  await wechsellauf({ name: 'KW5-50', f: 'gross', extra: { n: '50' }, vorher: 'ruhe', grenze: GR_SCHNELL });
});

// ---------- KW6 D13a und D13b / W12: var(--b) ----------
test('KW6 D13a: var(--b) im Stylesheet, Wert am Elternelement spaeter auf Treffer', async () => {
  await wechsellauf({ name: 'KW6', f: 'var', vorher: 'frei', grenze: GR_NETZ, neu: true });
});
test('KW6b D13b: var(--b) im Inline-Stil, Wert am Elternelement spaeter auf Treffer', async () => {
  await wechsellauf({ name: 'KW6b', f: 'varInline', vorher: 'frei', grenze: GR_NETZ });
});

// ---------- KW7 W1: image-set und unbekannte Bildfunktion mit Adresse ----------
async function bildsetLauf(sub: string, was: string, regeln: (s: Page, m: Messung) => Promise<void> | void) {
  const s = await oeffne({ f: 'bildset', sub });
  try {
    const stilOk = await s.evaluate(() => (window as any).K.stilOk as boolean);
    if (!stilOk) {
      await s.close();
      test.skip(true, `Chromium nimmt ${was} nicht an (computed background-image bleibt none)`);
      return;
    }
    await regeln(s, await messung(s));
  } finally {
    if (!s.isClosed()) await abschluss(s);
  }
}
const IS_TREFFER: Array<{ sub: string; was: string; inline: boolean }> = [
  { sub: 'isK', was: 'image-set (Klasse)', inline: false },
  { sub: 'iswK', was: '-webkit-image-set (Klasse)', inline: false },
  { sub: 'isI', was: 'image-set (Inline-Stil)', inline: true },
  { sub: 'iswI', was: '-webkit-image-set (Inline-Stil)', inline: true },
];
for (const e of IS_TREFFER) {
  test(`KW7 W1: ${e.was} mit Treffer endet zensiert oder verdeckt, nie offen als frei`, async () => {
    await bildsetLauf(e.sub, e.was, async (s) => {
      await endurteil(s);
      await s.waitForTimeout(800);
      const m = await messung(s);
      console.log(`R5 KW7-${e.sub} offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
      if (e.inline) expect.soft(m.offenBilder, `Inline-Stil ist vorab versteckt: offene Bilder (Folge ${m.folge.join('>')})`).toBe(0);
      else if (m.offenMs === null) expect.soft(m.offenMs, 'Element blieb offen bis zum Ende').not.toBeNull();
      else expect.soft(m.offenMs, `offenMs ab dem Laden (Grenze ${GR_NETZ})`).toBeLessThanOrEqual(GR_NETZ);
      expect.soft(m.folge.includes('frei'), `Urteil frei in der Folge ${m.folge.join('>')}`).toBe(false);
      expect.soft(m.wiederOffen, 'wieder offen nach dem ersten nicht offenen Bild').toBe(0);
    });
  });
}
for (const e of [
  { sub: 'isSK', was: 'image-set (Klasse)', inline: false },
  { sub: 'isSI', was: 'image-set (Inline-Stil)', inline: true },
]) {
  test(`KW7 W1: ${e.was} mit sauberem Bild endet frei`, async () => {
    await bildsetLauf(e.sub, e.was, async (s) => {
      await expect
        .soft.poll(async () => {
          const st = await status(s);
          return !!st && st.frei >= 1 && st.offen === 0 && st.zensiert === 0 && st.verdeckt === 0;
        }, { message: 'frei gezaehlt (status.frei mindestens 1, nichts zensiert oder verdeckt)', timeout: 20_000, intervals: [100] })
        .toBe(true);
      await s.waitForTimeout(800);
      const m = await messung(s);
      console.log(`R5 KW7-${e.sub} veil=${m.veil} folge=${m.folge.join('>')}`);
      expect.soft(m.veil === null || m.veil === 'frei', `Endstand ${m.veil}`).toBe(true);
      expect.soft(m.folge.some((w) => ZENSIERT.test(w)), `Folge ${m.folge.join('>')}`).toBe(false);
    });
  });
}
for (const e of [
  { sub: 'cfK', was: 'cross-fade (Klasse)' },
  { sub: 'cfI', was: 'cross-fade (Inline-Stil)' },
]) {
  test(`KW7 W1: unbekannte Bildfunktion mit Adresse [${e.was}] wird verdeckt`, async () => {
    await bildsetLauf(e.sub, e.was, async (s) => {
      await endurteil(s, /^verdeckt$/, 10_000);
      await s.waitForTimeout(800);
      const m = await messung(s);
      console.log(`R5 KW7-${e.sub} veil=${m.veil} folge=${m.folge.join('>')}`);
    });
  });
}

// ---------- KW8 W8: Stylesheet-Hintergrund an html ----------
test('KW8 W8: Treffer-Hintergrund an html ist nicht offen, html nicht als Ganzes unscharf', async () => {
  const s = await oeffne({ f: 'html' });
  try {
    await s.waitForTimeout(1500);
    await s.evaluate(() => (window as any).K.los());
    await expect
      .soft.poll(async () => (await messung(s)).offenMs !== null, { message: 'html nicht mehr offen', timeout: FRIST_URTEIL, intervals: [100] })
      .toBe(true);
    await s.waitForTimeout(1500);
    const m = await messung(s);
    const zu = await zustand(s);
    const lesbar = await s.evaluate(() => {
      const cs = getComputedStyle(document.getElementById('lesbar')!);
      return { filter: cs.filter, deck: cs.opacity };
    });
    console.log(
      `R5 KW8 offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} wurzelFilter=${m.wurzelFilter} endzustand-html=${JSON.stringify(zu)} text=${JSON.stringify(lesbar)} folge=${m.folge.join('>')}`,
    );
    expect.soft(m.wirksam, 'Fixture: der Hintergrund an html wurde nie wirksam').toBe(true);
    if (m.offenMs === null) expect.soft(m.offenMs, 'html blieb offen bis zum Ende').not.toBeNull();
    else expect.soft(m.offenMs, `offenMs (Grenze ${GR_NETZ})`).toBeLessThanOrEqual(GR_NETZ);
    expect.soft(m.wiederOffen, 'wieder offen nach dem ersten nicht offenen Bild').toBe(0);
    expect.soft(m.wurzelFilter, 'Bilder, in denen html oder body einen Filter hatten').toBe(0);
    expect.soft(zu?.htmlFilter, 'berechneter filter an html').toBe('none');
    expect.soft(lesbar.filter, 'berechneter filter am Text').toBe('none');
    expect.soft(lesbar.deck, 'Deckkraft des Textes').toBe('1');
  } finally {
    await abschluss(s);
  }
});

// W8 / F3: Klassenwechsel an html und an body: bis zum Urteil fehlt nur der Hintergrund (data-veil-hg und Inline background-image none), nie Filter.
for (const sub of ['html', 'body']) {
  const nm = `KW8${sub === 'html' ? 'b' : 'c'}`;
  test(`${nm} W8 F3: Klassenwechsel an ${sub} setzt den Treffer-Hintergrund; bis zum Urteil fehlt nur der Hintergrund, nach frei sind alle Reste weg`, async () => {
    await wechsellauf({
      name: nm,
      f: 'wurzel',
      extra: { sub },
      vorher: 'ruhe',
      grenze: GR_SCHNELL,
      wurzelFrei: true,
      nachher: async (s, m) => {
        console.log(`R5 ${nm} offenBilder=${m.offenBilder} hgBilder=${m.hgBilder} inlineNone=${m.inlineNone} wurzelFilter=${m.wurzelFilter}`);
        expect.soft(m.hgBilder, 'Bilder mit data-veil-hg bis zum Urteil').toBeGreaterThanOrEqual(1);
        expect.soft(m.inlineNone, 'Bilder mit Inline background-image none bis zum Urteil').toBeGreaterThanOrEqual(1);
        expect.soft(m.offenBilder, `Bilder mit sichtbarem Treffer-Hintergrund (Weg bis zum Erkennen, 25 Bilder entsprechen 400 ms)`).toBeLessThanOrEqual(25);
        await s.evaluate(() => (window as any).K.zurueck());
        await expect
          .soft.poll(
            async () =>
              s.evaluate(() => {
                const e = (window as any).K.ziel() as HTMLElement;
                return { veil: e.getAttribute('data-veil'), hg: e.getAttribute('data-veil-hg'), inline: e.style.backgroundImage };
              }),
            { message: 'nach dem Wechsel zurueck auf sauber: data-veil, data-veil-hg und Inline-Wert weg (oder frei)', timeout: 10_000, intervals: [100] },
          )
          .toEqual(expect.objectContaining({ hg: null, inline: '' }));
        await s.waitForTimeout(1500);
        const rest = await s.evaluate(() => {
          const e = (window as any).K.ziel() as HTMLElement;
          return { veil: e.getAttribute('data-veil'), hg: e.getAttribute('data-veil-hg'), inline: e.style.backgroundImage };
        });
        console.log(`R5 ${nm} nach zurueck: ${JSON.stringify(rest)}`);
        expect.soft(rest.veil === null || rest.veil === 'frei', `data-veil ${rest.veil}`).toBe(true);
        expect.soft(rest.hg, 'data-veil-hg').toBeNull();
        expect.soft(rest.inline, 'Inline background-image').toBe('');
      },
    });
  });
}

// ---------- KW14 animierter Verlauf auf einer zweiten Ebene: keine Neubewertung ----------
test('KW14 url(sauber) mit animiertem Verlauf: klasseNeu steigt in 5 s nicht, nie verdeckt', async () => {
  const s = await oeffne({ f: 'anim' });
  try {
    await warteFrei(s);
    const z0 = await zaehler4(s);
    await s.evaluate(() => (window as any).K.armiere());
    await s.waitForTimeout(5000);
    const z1 = await zaehler4(s);
    const m = await messung(s);
    const zu = await zustand(s);
    console.log(`R5 KW14 klasseNeu ${z0.neu} -> ${z1.neu} folge=${m.folge.join('>')} veil=${zu?.veil} bg=${zu?.bg}`);
    expect.soft(z1.neu, 'status.klasseNeu fehlt im Status').toBeDefined();
    if (z0.neu !== undefined && z1.neu !== undefined) expect.soft(z1.neu - z0.neu, 'Neubewertungen').toBe(0);
    expect.soft(m.folge, 'data-veil wechselte').toEqual([]);
    expect.soft(zu?.veil ?? null, 'Urteil-Attribut am Element').toBeNull();
    expect.soft(zu?.filter, 'Filter am Element').toBe('none');
  } finally {
    await abschluss(s);
  }
});

// ---------- KW9 frei nach Wechsel zurueck ----------
test('KW9 Treffer-Klasse wieder weg (sauberer Wert): das Element wird wieder frei, ohne Rest', async () => {
  const s = await oeffne({ f: 'elem' });
  try {
    await warteFrei(s);
    await s.evaluate(() => (window as any).K.los());
    await endurteil(s);
    await s.waitForTimeout(500);
    await s.evaluate(() => (window as any).K.zurueck());
    await expect
      .soft.poll(
        async () => {
          const zu = await zustand(s);
          const st = await status(s);
          return !!zu && !ZENSIERT.test(zu.veil ?? '') && zu.filter === 'none' && !!st && st.zensiert === 0 && st.verdeckt === 0 && st.frei >= 1;
        },
        { message: 'wieder frei ohne Rest (kein data-veil zensiert oder verdeckt, kein Filter, status.frei mindestens 1)', timeout: 10_000, intervals: [100] },
      )
      .toBe(true);
    await s.waitForTimeout(1500);
    const zu = await zustand(s);
    console.log(`R5 KW9 endzustand=${JSON.stringify(zu)}`);
    expect.soft(ZENSIERT.test(zu?.veil ?? ''), `Rest am Element: data-veil ${zu?.veil}`).toBe(false);
    expect.soft(zu?.filter, 'Filter am Element').toBe('none');
  } finally {
    await abschluss(s);
  }
});
test('KW9b sauberer Wechsel auf ein anderes sauberes Bild: endet ohne Rest, Neubewertung gezaehlt', async () => {
  const s = await oeffne({ f: 'elem' });
  try {
    await warteFrei(s);
    const z0 = await zaehler4(s);
    await s.evaluate(() => (window as any).K.sauber2());
    await expect
      .soft.poll(async () => (await zaehl(s, 'klasseNeu')) ?? -1, { message: 'status.klasseNeu steigt (oder fehlt)', timeout: 10_000, intervals: [100] })
      .toBeGreaterThan((z0.neu ?? 1000) - 0.5);
    await s.waitForTimeout(1500);
    const zu = await zustand(s);
    const st = await status(s);
    console.log(`R5 KW9b endzustand=${JSON.stringify(zu)} status=${JSON.stringify({ frei: st?.frei, offen: st?.offen, zensiert: st?.zensiert, verdeckt: st?.verdeckt })}`);
    zuwachsMind('klasseNeu', z0.neu, await zaehl(s, 'klasseNeu'), 1);
    expect.soft(ZENSIERT.test(zu?.veil ?? ''), `Rest am Element: data-veil ${zu?.veil}`).toBe(false);
    expect.soft(zu?.filter, 'Filter am Element').toBe('none');
    expect.soft(st?.frei, 'status.frei').toBeGreaterThanOrEqual(1);
    expect.soft((st?.zensiert ?? 0) + (st?.verdeckt ?? 0), 'zensiert plus verdeckt').toBe(0);
  } finally {
    await abschluss(s);
  }
});

// ---------- KW10 Schattenwurzel: KW1 und KW2 ----------
test('KW10 Schattenwurzel: Klassenwechsel am Element (schnell)', async () => {
  await wechsellauf({ name: 'KW10-elem', f: 'schatten', extra: { sub: 'elem' }, vorher: 'frei', grenze: GR_SCHNELL, neu: true });
});
test('KW10 Schattenwurzel: neues Stylesheet in der Schattenwurzel (Netz)', async () => {
  await wechsellauf({ name: 'KW10-blatt', f: 'schatten', extra: { sub: 'blatt' }, vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true });
});

// ---------- KW11 Kosten: ein Anlass je Sekunde und ein Anlass in jedem Bild ----------
for (const n of [1000, 5000, 20000]) {
  for (const art of ['takt', 'bild'] as const) {
    test(`KW11 Kosten [${n} Elemente, Anlass ${art === 'takt' ? 'je Sekunde' : 'in jedem Bild'}]: Anteil der Durchgaenge an der Wanduhr hoechstens 6 Prozent`, async () => {
      test.setTimeout(120_000);
      const s = await oeffne({ f: 'viele', n: String(n) });
      try {
        await s.waitForTimeout(3000);
        const z0 = await zaehler4(s);
        const t0 = Date.now();
        await s.evaluate((a) => (window as any).K.starteAnlass(a), art);
        await s.waitForTimeout(10_000);
        await s.evaluate(() => (window as any).K.stoppeAnlass());
        await s.waitForTimeout(1500);
        const wand = Date.now() - t0;
        const z1 = await zaehler4(s);
        const dD = z0.durchgaenge === undefined || z1.durchgaenge === undefined ? undefined : z1.durchgaenge - z0.durchgaenge;
        const dMs = z0.ms === undefined || z1.ms === undefined ? undefined : z1.ms - z0.ms;
        const dA = z0.angesehen === undefined || z1.angesehen === undefined ? undefined : z1.angesehen - z0.angesehen;
        const anteil = dMs === undefined ? undefined : dMs / wand;
        console.log(
          `R5 KW11 n=${n} anlass=${art} klasseDurchgaenge=${dD} klasseDurchgangMs=${dMs?.toFixed(1)} jeDurchgangMs=${dD ? (dMs! / dD).toFixed(1) : '?'} klasseAngesehen=${dA} wandMs=${wand} anteil=${anteil === undefined ? '?' : (anteil * 100).toFixed(2) + '%'}`,
        );
        expect.soft(dD, 'status.klasseDurchgaenge fehlt im Status').toBeDefined();
        expect.soft(dMs, 'status.klasseDurchgangMs fehlt im Status').toBeDefined();
        expect.soft(dA, 'status.klasseAngesehen fehlt im Status').toBeDefined();
        if (anteil !== undefined) expect.soft(anteil, `Anteil der Rechenzeit der Durchgaenge an der Wanduhr (${dMs?.toFixed(1)} ms von ${wand} ms)`).toBeLessThanOrEqual(0.06);
      } finally {
        await abschluss(s);
      }
    });
  }
}

// KW11b: dauernder Anlass am Behaelter mit 300 Kindern (style in jedem Bild)
test('KW11b Kosten [300 Kinder, style des Behaelters in jedem Bild]: Anteil hoechstens 6 Prozent', async () => {
  test.setTimeout(120_000);
  const s = await oeffne({ f: 'viele', n: '300' });
  try {
    await s.waitForTimeout(3000);
    const z0 = await zaehler4(s);
    const t0 = Date.now();
    await s.evaluate(() => (window as any).K.starteAnlass('style'));
    await s.waitForTimeout(10_000);
    await s.evaluate(() => (window as any).K.stoppeAnlass());
    await s.waitForTimeout(1500);
    const wand = Date.now() - t0;
    const z1 = await zaehler4(s);
    const dD = z0.durchgaenge === undefined || z1.durchgaenge === undefined ? undefined : z1.durchgaenge - z0.durchgaenge;
    const dMs = z0.ms === undefined || z1.ms === undefined ? undefined : z1.ms - z0.ms;
    const dA = z0.angesehen === undefined || z1.angesehen === undefined ? undefined : z1.angesehen - z0.angesehen;
    const anteil = dMs === undefined ? undefined : dMs / wand;
    console.log(`R5 KW11b n=300 anlass=style klasseDurchgaenge=${dD} klasseDurchgangMs=${dMs?.toFixed(1)} klasseAngesehen=${dA} wandMs=${wand} anteil=${anteil === undefined ? '?' : (anteil * 100).toFixed(2) + '%'}`);
    expect.soft(dMs, 'status.klasseDurchgangMs fehlt im Status').toBeDefined();
    expect.soft(dA, 'status.klasseAngesehen fehlt im Status').toBeDefined();
    if (anteil !== undefined) expect.soft(anteil, `Anteil der Rechenzeit (${dMs?.toFixed(1)} ms von ${wand} ms)`).toBeLessThanOrEqual(0.06);
  } finally {
    await abschluss(s);
  }
});

// ---------- KW12 Ruhe: ohne jeden Anlass steigt klasseDurchgaenge nicht ----------
test('KW12 Ruhe: Seite ohne jeden Anlass 5 s: Grundtakt laeuft (mindestens 2, hoechstens 4 Durchgaenge), Rechenzeit unter 1 Prozent', async () => {
  // Alter Wortlaut: "klasseDurchgaenge steigt nicht" und "klasseAngesehen steigt nicht". Neu (Grundtakt 1500 ms): siehe Zeilen unten.
  const s = await oeffne({ f: 'ruhe', n: '1000' });
  try {
    await s.waitForTimeout(3500);
    const z0 = await zaehler4(s);
    const t0 = Date.now();
    await s.waitForTimeout(5000);
    const wand = Date.now() - t0;
    const z1 = await zaehler4(s);
    const dD = z0.durchgaenge === undefined || z1.durchgaenge === undefined ? undefined : z1.durchgaenge - z0.durchgaenge;
    const dMs = z0.ms === undefined || z1.ms === undefined ? undefined : z1.ms - z0.ms;
    const dA = z0.angesehen === undefined || z1.angesehen === undefined ? undefined : z1.angesehen - z0.angesehen;
    console.log(`R5 KW12 klasseDurchgaenge ${z0.durchgaenge} -> ${z1.durchgaenge} (${dD}) klasseAngesehen ${z0.angesehen} -> ${z1.angesehen} (${dA}) klasseDurchgangMs je Sekunde ${dMs === undefined ? '?' : (dMs / (wand / 1000)).toFixed(2)} Anteil ${dMs === undefined ? '?' : ((dMs / wand) * 100).toFixed(3)}%`);
    expect.soft(dD, 'status.klasseDurchgaenge fehlt im Status').toBeDefined();
    expect.soft(dMs, 'status.klasseDurchgangMs fehlt im Status').toBeDefined();
    if (dD !== undefined) {
      expect.soft(dD, 'Durchgaenge in 5 s ohne Anlass (Grundtakt laeuft wirklich, mindestens 2)').toBeGreaterThanOrEqual(2);
      expect.soft(dD, 'Durchgaenge in 5 s ohne Anlass (Grundtakt 1500 ms, hoechstens 4)').toBeLessThanOrEqual(4);
    }
    if (dMs !== undefined) expect.soft(dMs / wand, `Rechenzeit der Durchgaenge im Ruhezustand (${dMs.toFixed(1)} ms von ${wand} ms)`).toBeLessThanOrEqual(0.01);
  } finally {
    await abschluss(s);
  }
});

// ---------- KW13 Pause und wieder an: Zaehler und Zustand sauber, danach wie KW1 ----------
test('KW13 Pause und wieder an: Zustand sauber, danach wie KW1', async () => {
  await wechsellauf({
    name: 'KW13',
    f: 'elem',
    vorher: 'frei',
    grenze: GR_SCHNELL,
    neu: true,
    davor: async (s) => {
      await setze({ pause: true });
      await s.waitForTimeout(800);
      const inPause = await zustand(s);
      expect.soft(inPause?.veil ?? null, 'in der Pause steht kein Urteil am Element').toBeNull();
      await setze({ pause: false });
      await s.waitForTimeout(1500);
      await warteFrei(s);
      const z = await zaehler4(s);
      expect.soft(z.durchgaenge, 'status.klasseDurchgaenge nach der Pause fehlt im Status').toBeDefined();
      expect.soft(z.neu, 'status.klasseNeu nach der Pause fehlt im Status').toBeDefined();
    },
  });
});

// ---------- F1 Wechsel waehrend der Pruefung ----------
test('F1 Wechsel waehrend der Pruefung: langsam geliefertes sauberes Bild A, dann Treffer B: B steht nie frei', async () => {
  test.setTimeout(90_000);
  const muster = '**/synthetisch/9.png*';
  await context.route(muster, async (r) => {
    await new Promise((x) => setTimeout(x, 6000));
    await r.continue().catch(() => {});
  });
  try {
    await wechsellauf({
      name: 'F1',
      f: 'langsam',
      vorher: 'ruhe',
      grenze: GR_SCHNELL,
      neu: true,
      nachher: async (s, m) => {
        // Die verzoegerte Antwort fuer A trifft jetzt ein: sie darf B nicht frei stempeln.
        await s.waitForTimeout(7000);
        const st = await status(s);
        const v = (await messung(s)).veil ?? '';
        console.log(`R5 F1 nach dem Eintreffen von A: veil=${v} frei=${st?.frei} zensiert=${st?.zensiert} verdeckt=${st?.verdeckt} folge=${m.folge.join('>')}`);
        expect.soft(ZENSIERT.test(v), `Endurteil nach dem Eintreffen von A (data-veil ${v})`).toBe(true);
        expect.soft(st?.frei, 'status.frei').toBe(0);
      },
    });
  } finally {
    await context.unroute(muster).catch(() => {});
  }
});

// ---------- F2 Hoechstwartezeit bei dauerndem Anlass ----------
test('F2 dauernder Anlass alle 100 ms, dann neues Stylesheet mit Treffer: Offen-Zeit hoechstens 3500 ms, Durchgaenge rund alle 2 s', async () => {
  await wechsellauf({
    name: 'F2',
    f: 'blatt',
    extra: { sub: 'style', dauer: '1' },
    vorher: 'frei',
    grenze: 3500,
    neu: true,
    netz: true,
    nachher: async (s) => {
      const d0 = await zaehl(s, 'klasseDurchgaenge');
      await s.waitForTimeout(6000);
      const d1 = await zaehl(s, 'klasseDurchgaenge');
      console.log(`R5 F2 klasseDurchgaenge in 6 s Dauerlast: ${d1 === undefined || d0 === undefined ? '?' : d1 - d0}`);
      if (d0 !== undefined && d1 !== undefined) expect.soft(d1 - d0, 'Durchgaenge in 6 s (rund alle 2 s, hoechstens 4)').toBeLessThanOrEqual(4);
    },
  });
});

// ---------- F4 data:-Bild, das laedt, sich aber nicht pruefen laesst / gar nicht laedt ----------
test('F4a2 data:-Klassen-Hintergrund, der laedt (abgeschnittenes JPEG): nie frei, zensiert oder verdeckt', async () => {
  const s = await oeffne({ f: 'dataKaputt', sub: 'abgeschnitten' });
  try {
    await expect.poll(async () => (await messung(s)).probe, { timeout: 10_000, intervals: [100] }).not.toBe('');
    const probe = (await messung(s)).probe;
    if (probe !== 'laedt') {
      console.log(`R5 F4a2 NICHT BAUBAR: das abgeschnittene JPEG ladet im Browser nicht (${probe}); dann deckt es nur der Code`);
      await s.close();
      test.skip(true, 'kein ladbares, aber nicht lesbares data:-Bild baubar');
      return;
    }
    await endurteil(s, ZENSIERT, 15_000);
    console.log(`R5 F4a2 veil=${(await messung(s)).veil}`);
  } finally {
    if (!s.isClosed()) await abschluss(s);
  }
});
// Zusatzausgabe (nur Zahlen, nichts wird angesehen): Eigengroesse des Bildes im Browser, Urteil-Attribute und Zaehler des Schleiers, und eine Pixelprobe:
// Aufnahme des Elements mit und ohne Hintergrund im Speicher, verglichen als Anzahl abweichender Bytes (0 = gleich = Hintergrund wird nicht gezeichnet).
async function diagnose(s: Page, name: string) {
  const info = await s.evaluate(() => {
    const k = (window as any).K;
    const e = k.ziel() as HTMLElement;
    const r = e.getBoundingClientRect();
    return {
      mass: k.probeMass as string,
      attrs: [...e.attributes].map((a) => `${a.name}=${String(a.value).slice(0, 12)}`).filter((n) => n.startsWith('data-veil')),
      box: { x: r.left, y: r.top, width: Math.min(r.width, 400), height: Math.min(r.height, 300) },
      elem: `${Math.round(r.width)}x${Math.round(r.height)}`,
      bg: `${getComputedStyle(e).backgroundSize}/${getComputedStyle(e).backgroundPosition}`,
      filter: getComputedStyle(e).filter,
    };
  });
  // Status VOR der Pixelprobe (die Probe setzt den Hintergrund auf none und aendert den Stand des Schleiers).
  const st = await status(s);
  const a = await s.screenshot({ clip: info.box });
  await s.evaluate(() => ((window as any).K.ziel() as HTMLElement).style.setProperty('background-image', 'none', 'important'));
  await s.waitForTimeout(500);
  const b = await s.screenshot({ clip: info.box });
  // Bildpunkte in der Seite dekodieren (Aufnahmen kommen als Blob, keine Verschmutzung), nur Zahlen.
  const z = await s.evaluate(async ([pa, pb]: [string, string]) => {
    const lade = async (b64: string) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, c.width, c.height);
    };
    const A = (await lade(pa)).data;
    const B = (await lade(pb)).data;
    const AW = (await lade(pa)).width, AH = (await lade(pa)).height;
    let abw = 0, nichtGrund = 0, grund = 0;
    for (let i = 0; i < A.length; i += 4) {
      const d = Math.abs(A[i]! - B[i]!) + Math.abs(A[i + 1]! - B[i + 1]!) + Math.abs(A[i + 2]! - B[i + 2]!);
      if (d > 30) abw++;
      const g = Math.abs(A[i]! - 204) + Math.abs(A[i + 1]! - 51) + Math.abs(A[i + 2]! - 51);
      if (g <= 40) grund++; else nichtGrund++;
    }
    return { w: AW, h: AH, gesamt: AW * AH, abw, grund, nichtGrund };
  }, [a.toString('base64'), b.toString('base64')] as [string, string]);
  console.log(
    `R5 ${name} diag: eigengroesse=${info.mass} element=${info.elem} bgSize/Pos=${info.bg} attribute=${info.attrs.join('+') || '-'} filter=${info.filter} ` +
      `bildpunkte=${z.w}x${z.h} abweichend(mit gegen ohne Hintergrund)=${z.abw} nahe#c33=${z.grund} andere(Treffer-Bild)=${z.nichtGrund} status=${JSON.stringify(st)}`,
  );
}

// F4a: Kandidaten fuer ein data:-Bild, das der Browser malt (probe laedt), das der Erkenner aber womoeglich nicht lesen kann: Erwartung zensiert oder verdeckt, nie frei.
for (const [sub, was] of [
  ['svgFo', 'SVG mit foreignObject'],
  ['svgGross', 'SVG 30000 mal 30000'],
  ['svgOhne', 'SVG ohne Groessenangabe (nur viewBox)'],
] as Array<[string, string]>) {
  test(`F4a [${was}] data:-Klassen-Hintergrund, der laedt, enthaelt ein Treffer-Rasterbild (oben links) und wird zensiert oder verdeckt`, async () => {
    const s = await oeffne({ f: 'dataKaputt', sub });
    try {
      await expect.poll(async () => (await messung(s)).probe, { timeout: 10_000, intervals: [100] }).not.toBe('');
      const probe = (await messung(s)).probe;
      if (probe !== 'laedt') {
        console.log(`R5 F4a-${sub} NICHT BAUBAR: das Bild ladet im Browser nicht (${probe})`);
        await s.close();
        test.skip(true, 'Kandidat laedt nicht');
        return;
      }
      // Vorbedingung (kein Endurteil): im Ausschnitt, den das Element zeigt (links oben, 400 mal 300), ist das Treffer-Bild gross zu sehen, nicht nur Grund (#c33).
      const vb = await s.evaluate(async () => {
        try {
          const img = new Image();
          img.src = (window as any).K.datUrl;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = 400;
          c.height = 300;
          const x = c.getContext('2d')!;
          x.drawImage(img, 0, 0);
          const d = x.getImageData(0, 0, 400, 300).data;
          let nicht = 0;
          for (let i = 0; i < d.length; i += 4) {
            if (Math.abs(d[i]! - 204) + Math.abs(d[i + 1]! - 51) + Math.abs(d[i + 2]! - 51) > 40) nicht++;
          }
          return { nicht, gesamt: 120000 };
        } catch (e) {
          return null;
        }
      });
      console.log(`R5 F4a-${sub} vorbedingung treffer-bildpunkte im Ausschnitt=${vb ? vb.nicht : 'nicht lesbar'} von 120000`);
      if (vb) expect(vb.nicht, `Vorbedingung F4a-${sub}: Treffer-Bild im gezeigten Ausschnitt gross (mind. 60000 von 120000 Bildpunkten)`).toBeGreaterThanOrEqual(60000);
      try {
        await endurteil(s, ZENSIERT, 15_000);
      } finally {
        console.log(`R5 F4a-${sub} probe=${probe} veil=${(await messung(s)).veil}`);
        await diagnose(s, `F4a-${sub}`);
      }
    } finally {
      if (!s.isClosed()) await abschluss(s);
    }
  });
}
test('F4b data:-Klassen-Hintergrund, der gar nicht laedt, bleibt frei', async () => {
  const s = await oeffne({ f: 'dataKaputt', sub: 'unlesbar' });
  try {
    await expect.poll(async () => (await messung(s)).probe, { timeout: 10_000, intervals: [100] }).not.toBe('');
    expect.soft((await messung(s)).probe, 'das Bild muss im Browser fehlschlagen (Fixture)').toBe('fehler');
    await s.waitForTimeout(5000);
    const st = await status(s);
    const v = (await messung(s)).veil;
    console.log(`R5 F4b veil=${v} frei=${st?.frei} zensiert=${st?.zensiert} verdeckt=${st?.verdeckt}`);
    expect.soft(ZENSIERT.test(v ?? ''), `data-veil ${v}`).toBe(false);
    expect.soft((st?.zensiert ?? 0) + (st?.verdeckt ?? 0), 'zensiert plus verdeckt').toBe(0);
  } finally {
    await abschluss(s);
  }
});

// ---------- F5 neue Anlaesse: focusin, focusout, change, hashchange ----------
for (const [sub, was] of [
  ['focusin', ':focus-within (focusin)'],
  ['focusout', ':not(:focus-within) (focusout)'],
  ['change', ':checked am Geschwister (change)'],
  ['hashchange', ':target (hashchange)'],
] as Array<[string, string]>) {
  test(`F5 Anlass ${was}: Offen-Zeit hoechstens die Netz-Grenze`, async () => {
    await wechsellauf({ name: `F5-${sub}`, f: 'anlass', extra: { sub }, vorher: 'frei', grenze: GR_NETZ, neu: true });
  });
}

// ---------- F6 grosser Teilbaum: 20000 Knoten mit Klassen-Hintergrund in einem Zug ----------
test('F6 20000 Knoten mit Klassen-Hintergrund in einem Zug eingefuegt: laengste Aufgabe ausgeben, alle geprueft binnen 30 s', async () => {
  test.setTimeout(150_000);
  const s = await oeffne({ f: 'baum' });
  try {
    await s.waitForTimeout(2000);
    const z0 = await zaehler4(s);
    await s.evaluate(() => {
      (window as any).K.armiere();
      (window as any).K.wechsel();
    });
    const t0 = Date.now();
    let fertig = -1;
    for (let i = 0; i < 300; i++) {
      const st = await status(s);
      if (st && st.frei >= 20000) {
        fertig = Date.now() - t0;
        break;
      }
      await s.waitForTimeout(100);
    }
    const m = await messung(s);
    const z1 = await zaehler4(s);
    const st = await status(s);
    console.log(
      `R5 F6 langsteAufgabeMs=${m.langsterTask} fertigNachMs=${fertig} frei=${st?.frei} klasseAngesehen=${z0.angesehen === undefined || z1.angesehen === undefined ? '?' : z1.angesehen - z0.angesehen} klasseDurchgangMs=${z0.ms === undefined || z1.ms === undefined ? '?' : (z1.ms - z0.ms).toFixed(1)}`,
    );
    expect.soft(fertig, 'alle 20000 Hintergruende binnen 30 s geprueft (status.frei mindestens 20000)').toBeGreaterThanOrEqual(0);
  } finally {
    await abschluss(s);
  }
});

// ---------- Punkt 7: data:-Schluessel gleicher Laenge ----------
test('Punkt 7 Wechsel zwischen zwei data:-Hintergruenden gleicher Laenge (sauber auf Treffer): neu bewertet, Endurteil nicht frei', async () => {
  test.setTimeout(120_000);
  await wechsellauf({
    name: 'D7',
    f: 'dataGleich',
    vorher: 'frei',
    grenze: GR_SCHNELL,
    neu: true,
    nachher: async (s) => {
      const l = (await s.evaluate(() => (window as any).K.laengen)) as number[];
      console.log(`R5 D7 laengen ${l.join(' / ')}`);
      expect.soft(l[0], 'Fixture: beide data:-Adressen gleich lang').toBe(l[1]);
    },
  });
});

// ---------- O3 KW3c: :hover hin und her zwischen zwei sauberen Bildern ----------
test('KW3c O3 :hover hin und her: der Rueckweg auf das schon geprueft saubere Bild kommt aus dem Zwischenspeicher, kein Bild verdeckt', async () => {
  const s = await oeffne({ f: 'hoverSauber' });
  try {
    await warteFrei(s);
    await s.mouse.move(1000, 650);
    await s.mouse.move(320, 180);
    await s.waitForTimeout(3000);
    await expect.soft.poll(async () => { const st = await status(s); return !!st && st.frei >= 1 && st.offen === 0; }, { message: 'nach dem Hinweg frei', timeout: 15_000, intervals: [100] }).toBe(true);
    const z0 = await zaehler4(s);
    await s.evaluate(() => (window as any).K.armiere());
    await s.mouse.move(1000, 650);
    await s.waitForTimeout(1500);
    await s.mouse.move(320, 180);
    await s.waitForTimeout(1500);
    await s.mouse.move(1000, 650);
    await s.waitForTimeout(1500);
    const z1 = await zaehler4(s);
    const m = await messung(s);
    const zu = await zustand(s);
    console.log(`R5 KW3c folge=${m.folge.join('>')} dAusSpeicher=${z0.ausSpeicher === undefined || z1.ausSpeicher === undefined ? '?' : z1.ausSpeicher - z0.ausSpeicher} dNeu=${z0.neu === undefined || z1.neu === undefined ? '?' : z1.neu - z0.neu} filter=${zu?.filter}`);
    zuwachsMind('klasseAusSpeicher', z0.ausSpeicher, z1.ausSpeicher, 1);
    expect.soft(m.folge.some((w) => ZENSIERT.test(w)), `ein Bild verdeckt, Folge ${m.folge.join('>')}`).toBe(false);
    expect.soft(zu?.filter, 'Filter am Element').toBe('none');
  } finally {
    await abschluss(s);
  }
});

// ---------- G1: alte Antwort, neuer Wert nur ueber das Netz (Luecke des Pruefers, MO1 und MO12) ----------
// Lage (nach schleier.ts 416 bis 422 und 1745): ein Klassen-Element A, dessen Pruefung LAEUFT (Anfrage an den Erkenner ist gestellt, Antwort steht aus),
// waehrend der berechnete Wert per insertRule oder adoptedStyleSheets auf Treffer B wechselt, ohne dass der Sucher es schon gemeldet hat. Dann trifft die
// Antwort fuer A ein (klasseWertVeraltet): sie darf B nicht frei stempeln, das Element wird neu bewertet und bis zum neuen Urteil verdeckt.
// Aufbau: Route auf die Adresse von A. Die erste Anfrage (das Bild der Seite) wird 1 s gehalten; jede weitere (die Anfrage der Pruefung an den Erkenner) wird
// festgehalten, bis der Test sie freigibt. Ablauf: warten, bis die zweite Anfrage da ist (die Pruefung fuer A laeuft), umstellen, 100 ms spaeter freigeben.
// Harte Vorbedingungen: die Pruefung fuer A lief beim Wechsel (zweite Anfrage da); kein Durchgang des Suchers zwischen Wechsel und Freigabe.
// Auch die Adresse von B wird 2 s gehalten (Bild und Pruefung), wie bei F1b: Nach der verworfenen Antwort fuer A muss B bis zu seinem eigenen Urteil verdeckt stehen
// (klasseNeuBewerten: bewerte, dann verdeckeKlasseVorlaeufig). Ohne dieses Halten kam B sofort an die Reihe und die fehlende Verdeckung fiel nicht auf (MO1).
// Offen-Grenze GR_G1 = 600 ms: gemessen am Original 168 bis 234 ms (regel 168 bis 208, adopt 184 bis 234) bei Freigabe 100 ms nach dem Wechsel; unter MO12 1350 bis 1366 ms.
const GR_G1 = 600;
for (const sub of ['regel', 'adopt']) {
  test(`G1 [${sub}] alte Antwort, neuer Wert nur ueber das Netz: B wird nie frei gestempelt, nicht laenger offen als ${GR_G1} ms`, async () => {
    test.setTimeout(90_000);
    const muster = /\/synthetisch\/9\.png\?.*gate=1/;
    let offen = false;
    let anfragen = 0;
    const wartende: Array<() => void> = [];
    const musterB = '**/testbild/nsfw/IMG_0260.jpg*';
    await context.route(musterB, async (r) => {
      await new Promise((x) => setTimeout(x, 2000));
      await r.continue().catch(() => {});
    });
    const t0 = Date.now();
    const marke = (n: string) => console.log(`R5 G1-${sub} schritt ${n} +${Date.now() - t0} ms`);
    await context.route(muster, async (r) => {
      const k = ++anfragen;
      marke(`anfrage ${k}`);
      if (k === 1) await new Promise((x) => setTimeout(x, 1000));
      else if (!offen) await new Promise<void>((x) => wartende.push(x));
      await r.continue().catch(() => {});
    });
    // Das load-Ereignis wartet auf den Hintergrund: nur auf domcontentloaded und die Bereitschaft der Seite warten.
    const s = await context.newPage();
    (s as any).__fehler = [];
    s.on('pageerror', (e) => (s as any).__fehler.push(String(e)));
    await s.goto(`${basis}/klasse-wechsel.html?${new URLSearchParams({ f: 'altNetz', sub, u: uid() })}`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => s.evaluate(() => document.documentElement.dataset.kwBereit ?? null), { timeout: 30_000, intervals: [100] }).toBe('1');
    marke('bereit');
    try {
      // Vorbedingung 1: die Anfrage der Pruefung (die zweite Anfrage) steht aus.
      const frist = Date.now() + 10_000;
      while (anfragen < 2 && Date.now() < frist) await s.waitForTimeout(50);
      expect.soft(anfragen, 'Vorbedingung: die Pruefung fuer A laeuft beim Wechsel (zweite Anfrage an A steht aus)').toBeGreaterThanOrEqual(2);
      await s.waitForTimeout(100);
      const z0 = await zaehler4(s);
      await s.evaluate(() => (window as any).K.los());
      marke('umgestellt');
      await s.waitForTimeout(100);
      const zMitte = await zaehler4(s);
      // Vorbedingung 2 (vor der Freigabe): bis jetzt kein Durchgang des Suchers seit dem Wechsel.
      expect.soft(zMitte.durchgaenge, 'Vorbedingung: kein Durchgang zwischen Wechsel und Freigabe (klasseDurchgaenge gleich)').toBe(z0.durchgaenge);
      offen = true;
      wartende.splice(0).forEach((x) => x());
      marke('freigegeben');
      // Die verworfene Antwort fuer A zeigt sich als klasseNeu +1. In GENAU diesem Status-Stand muss klasseDurchgaenge noch dem Wert vor dem Wechsel entsprechen:
      // sonst haette der Sucher den Wechsel gemeldet (klasseGeaendert), nicht die Antwort fuer A (wendeErgebnisAn, schleier.ts 1745).
      let stand: Record<string, any> | null = null;
      const frist2 = Date.now() + 10_000;
      while (Date.now() < frist2) {
        stand = await status(s);
        if (stand && typeof stand.klasseNeu === 'number' && z0.neu !== undefined && stand.klasseNeu > z0.neu) break;
        await s.waitForTimeout(10);
      }
      expect.soft(stand?.klasseNeu, 'klasseNeu steigt nach der Freigabe der Antwort fuer A').toBeGreaterThan(z0.neu ?? Number.MAX_SAFE_INTEGER);
      expect.soft(stand?.klasseDurchgaenge, 'Vorbedingung: im Status-Stand, in dem klasseNeu steigt, ist klasseDurchgaenge noch der Wert vor dem Wechsel (die Antwort fuer A hat B verworfen, nicht der Sucher)').toBe(z0.durchgaenge);
      await endurteil(s); // vorlaeufige Verdeckung
      marke('verdeckt');
      // B ist ein Treffer: erst messen, wenn B sein EIGENES Urteil hat (die Antwort fuer B ist 2 s gehalten und geht noch durch den Erkenner).
      await expect.soft.poll(async () => (await messung(s)).veil ?? '', { message: 'Endurteil von B (eigenes Urteil: zensiert)', timeout: 25_000, intervals: [100] }).toBe('zensiert');
      marke('urteil');
      await s.waitForTimeout(1500); // danach noch ein Stueck: ein spaetes falsches frei faellt in die Messung
      const m = await messung(s);
      const z1 = await zaehler4(s);
      const st = await status(s);
      console.log(
        `R5 G1-${sub} anfragen=${anfragen} offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} wirksamNach=${m.vorlaufMs} freiGesehen=${m.freiGesehen} veil=${m.veil} folge=${m.folge.join('>')} ` +
          `dNeu=${z1.neu === undefined || z0.neu === undefined ? '?' : z1.neu - z0.neu} dDurchgaengeBisFreigabe=${zMitte.durchgaenge === undefined || z0.durchgaenge === undefined ? '?' : zMitte.durchgaenge - z0.durchgaenge} dDurchgaengeGesamt=${z1.durchgaenge === undefined || z0.durchgaenge === undefined ? '?' : z1.durchgaenge - z0.durchgaenge} status=${JSON.stringify(st)}`,
      );
      expect.soft(m.wirksam, 'Fixture: der Treffer-Hintergrund B wurde nie wirksam').toBe(true);
      expect.soft(m.freiGesehen, 'Status-Staende, in denen ein Element als frei gezaehlt war (das Urteil sauber fuer A darf nie auf B stehen bleiben)').toBe(0);
      if (m.offenMs === null) expect.soft(m.offenMs, `B blieb offen bis zum Ende (offene Bilder ${m.offenBilder})`).not.toBeNull();
      else expect.soft(m.offenMs, `offenMs (Grenze ${GR_G1}, offene Bilder ${m.offenBilder}, Folge ${m.folge.join('>')})`).toBeLessThanOrEqual(GR_G1);
      expect.soft(m.wiederOffen, 'Bilder, in denen B nach dem ersten nicht offenen Bild wieder offen war').toBe(0);
      zuwachsMind('klasseNeu', z0.neu, z1.neu, 1);
    } finally {
      offen = true;
      wartende.splice(0).forEach((x) => x());
      await context.unroute(muster).catch(() => {});
      await context.unroute(musterB).catch(() => {});
      await abschluss(s);
    }
  });
}

// ---------- F1b: Wechsel waehrend der Pruefung, auch die Antwort fuer B verzoegert (Luecke des Pruefers, MO17) ----------
// Wie F1 (A wird 6 s gehalten, nach 2 s Wechsel auf Treffer B), aber die Adresse von B wird 2 s gehalten. F1 laesst 400 ms offen zu und B wird dort sofort
// beurteilt; eine fehlende vorlaeufige Verdeckung beim Wechsel waehrend der Pruefung (schleier.ts 449) faellt dort nicht auf. Hier muesste B 2 s ohne Verdeckung
// stehen. Pruefzeile: hoechstens ein offenes Bild (das Bild des Wechsels selbst). Gemessen am Original: in 1 von 12 Laeufen 1 Bild (offenMs 17, wirksamNach 1: der neue Wert galt schon im ersten Bild),
// sonst 0; unter MO17 250 und 251 Bilder.
test('F1b Wechsel waehrend der Pruefung, Antwort fuer B 2 s verzoegert: B steht zwischen Wechsel und Urteil nie ohne Verdeckung', async () => {
  test.setTimeout(90_000);
  const mA = '**/synthetisch/9.png*';
  const mB = '**/testbild/nsfw/IMG_0260.jpg*';
  let anfragenA = 0;
  let fertigA = 0;
  await context.route(mA, async (r) => {
    anfragenA++;
    await new Promise((x) => setTimeout(x, 6000));
    fertigA++;
    await r.continue().catch(() => {});
  });
  await context.route(mB, async (r) => {
    await new Promise((x) => setTimeout(x, 2000));
    await r.continue().catch(() => {});
  });
  try {
    await wechsellauf({
      name: 'F1b',
      f: 'langsam',
      vorher: 'ruhe',
      grenze: GR_SCHNELL,
      neu: true,
      davor: async () => {
        // Vorbedingung: die Pruefung fuer A laeuft beim Wechsel. Die erste Anfrage an A ist das Bild der Seite, die zweite die der Pruefung (gemessen am Original in 13 von 13
        // Laeufen: anfragenA=2, fertigA=1). Verlangt wird deshalb die zweite Anfrage und dass eine Antwort aussteht (Nachlese des Pruefers: eine ausstehende Anfrage allein
        // belegte nur, dass das Bild der Seite noch laedt).
        const frist3 = Date.now() + 10_000;
        while ((anfragenA < 2 || anfragenA - fertigA < 1) && Date.now() < frist3) await new Promise((x) => setTimeout(x, 50));
        console.log(`R5 F1b vorbedingung anfragenA=${anfragenA} fertigA=${fertigA}`);
        expect.soft(anfragenA - fertigA, 'Vorbedingung: die Pruefung fuer A laeuft beim Wechsel (mindestens eine Anfrage an A steht aus)').toBeGreaterThanOrEqual(1);
        expect.soft(anfragenA, 'Vorbedingung: die zweite Anfrage an A (die der Pruefung) ist beim Wechsel gestellt').toBeGreaterThanOrEqual(2);
      },
      nachher: async (s) => {
        await s.waitForTimeout(7000); // die Antwort fuer A trifft ein
        const m = await messung(s);
        const st = await status(s);
        console.log(`R5 F1b offenBilder=${m.offenBilder} offenMs=${m.offenMs} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')} frei=${st?.frei} zensiert=${st?.zensiert} verdeckt=${st?.verdeckt}`);
        expect.soft(m.wiederOffen, 'Bilder, in denen B nach dem ersten nicht offenen Bild wieder offen war (Schlussmessung nach dem Urteil fuer B)').toBe(0);
        expect.soft(m.offenBilder, 'Bilder, in denen B zwischen Wechsel und Urteil ohne Verdeckung stand (hoechstens das eine Bild des Wechsels)').toBeLessThanOrEqual(1);
        expect.soft(ZENSIERT.test(m.veil ?? ''), `Endurteil nach dem Eintreffen von A und B (data-veil ${m.veil})`).toBe(true);
        expect.soft(st?.frei, 'status.frei').toBe(0);
      },
    });
  } finally {
    await context.unroute(mA).catch(() => {});
    await context.unroute(mB).catch(() => {});
  }
});
