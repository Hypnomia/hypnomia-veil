// Chromium: Waechter gegen feindliche Seitenregeln auf den Rose-Farbwerten (Nacharbeit Runde 1, B1). Eine Seite darf mit eigenen Regeln auf html oder *
// die Eigenschaften `--v-f-*` ueberschreiben: sie erben ueber die Shadow-Grenze in die Schichten. Gilt `:host` nur normal, schlaegt die Seitenregel
// den Wert und die Huelle wird durchsichtig. Gemessen wird an den echten Schichten (Riegel: data-veil-riegel, Spirale: data-veil-spirale-huelle),
// jeweils ohne und mit feindlicher Regel; beide Zahlen stehen in der Meldung. Zwei Regelformen (`html > div` und `* ... !important`), jede VOR dem
// Erscheinen der Schicht und NACH dem Erscheinen eingefuegt. Runde 2 (Fund N1): die Seite registriert die Namen selbst (`CSS.registerProperty`, `@property`),
// auch mit fremder Syntax; und am Host der Schichten steht kein Wert der Rose (die Seite liest ihn sonst dort ab).
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

test.describe.configure({ mode: 'serial' });

let profil: string;
let ordner: string;
let packPfad: string;
let context: BrowserContext;
let erweiterungsId = '';
let namen: string[] = [];
const abwarten = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Alle Farbnamen der Rose (ohne Sticker, die gehoeren nicht zu den Schichten) aus dem Quelltext der Werte: keine zweite Liste, die altern koennte.
async function leseNamen(): Promise<string[]> {
  const text = await readFile(path.join(wurzel, 'src/oberflaeche/design/werte.ts'), 'utf8');
  const block = /ROSE_FARBEN_HELL\s*=\s*\{([\s\S]*?)\}\s*as const/.exec(text)?.[1] ?? '';
  return [...block.matchAll(/'(f-[a-z-]+)'\s*:/g)].map((m) => m[1]!);
}

// Zwei Regelformen. Die Selektoren nennen zusaetzlich die Host-Kennungen der Schichten, damit die Regel sicher am Host haengt.
const HOSTEN = '[data-veil-riegel-host], [data-veil-spirale-host]';
const regel = (form: 'html-div' | 'stern'): string => {
  const deklarationen = (wichtig: boolean) => namen.map((n) => `--v-${n}: transparent${wichtig ? ' !important' : ''};`).join(' ');
  return form === 'html-div' ? `html > div, ${HOSTEN} { ${deklarationen(false)} }` : `* { ${deklarationen(true)} }`;
};
const FORMEN = ['html-div', 'stern'] as const;

const alphaVon = (farbe: string): number => {
  const m = /\/\s*([\d.]+%?)\s*\)/.exec(farbe);
  if (m) return m[1]!.endsWith('%') ? parseFloat(m[1]!) / 100 : parseFloat(m[1]!);
  const k = /^rgba\(([^)]*)\)$/.exec(farbe);
  if (k) return parseFloat(k[1]!.split(',')[3] ?? '1');
  return /^rgb\(/.test(farbe) ? 1 : 0;
};

test.beforeAll(async () => {
  namen = await leseNamen();
  profil = await mkdtemp(path.join(tmpdir(), 'veil-werte-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-werte-datei-'));
  packPfad = path.join(ordner, 'dummy.miapack');
  const bau = (await import(bauModul)) as { baueDummyPack(): Promise<{ bytes: Uint8Array }> };
  await writeFile(packPfad, (await bau.baueDummyPack()).bytes);
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  erweiterungsId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});

const extSeite = async () => {
  const s = mitReitern(await context.newPage());
  await s.goto(`chrome-extension://${erweiterungsId}/options.html`);
  return s;
};
const speichern = async (teil: Record<string, unknown>) => {
  const s = await extSeite();
  try {
    await s.evaluate(async (t) => (globalThis as any).chrome.storage.local.set(t), teil);
  } finally {
    await s.close();
  }
};
const einstellungenSetzen = async (neu: Record<string, unknown>) => {
  const s = await extSeite();
  try {
    await s.evaluate(async (n) => {
      const api = (globalThis as any).chrome;
      const alt = (await api.storage.local.get('einstellungen')).einstellungen ?? {};
      await api.storage.local.set({ einstellungen: { ...alt, ...n } });
    }, neu);
  } finally {
    await s.close();
  }
};
const befehl = (s: Page, d: Record<string, unknown>) => s.evaluate((x) => document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify(x) })), d);
const stilEinfuegen = (s: Page, css: string) => s.evaluate((c) => {
  const e = document.createElement('style');
  e.setAttribute('data-feind', '1');
  e.textContent = c;
  document.head.appendChild(e);
}, css);

// ---------- Riegel ----------
type Abbild = any;
const riegelAbbild = (s: Page): Promise<Abbild | null> =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-riegel');
    return a ? JSON.parse(a) : null;
  });
async function riegelBis(s: Page, pruefer: (a: Abbild) => boolean, frist = 8000): Promise<Abbild> {
  let letzter: Abbild | null = null;
  await expect
    .poll(
      async () => {
        letzter = await riegelAbbild(s);
        return !!letzter && pruefer(letzter);
      },
      { timeout: frist, intervals: [50] },
    )
    .toBe(true);
  return letzter;
}
async function frischeSeite(): Promise<Page> {
  const s = mitReitern(await context.newPage());
  await s.goto(`${basis}/quiz-tasten.html`);
  await expect.poll(() => s.evaluate(() => document.documentElement.hasAttribute('data-veil-status')), { timeout: 10_000 }).toBe(true);
  return s;
}
// Ein Riegel mit Frage; wer will, bekommt die feindliche Regel vor dem Erscheinen (`vorher`) oder danach (`nachher`).
type Anwender = (s: Page) => Promise<void>;
const stilAnwender = (form: 'html-div' | 'stern'): Anwender => (s) => stilEinfuegen(s, regel(form));
async function messeRiegel(form: Anwender | null, wann: 'vorher' | 'nachher'): Promise<Abbild> {
  const s = await frischeSeite();
  try {
    if (form && wann === 'vorher') await form(s);
    await befehl(s, { riegel: { oeffne: { frage: 'test-w1' } } });
    let a = await riegelBis(s, (x) => x.offen && x.zustand === 'frage' && !!x.huelle);
    if (form && wann === 'nachher') {
      const nr = a.messNr;
      await form(s);
      await befehl(s, { riegel: { abbild: true } });
      a = await riegelBis(s, (x) => x.messNr > nr && x.zustand === 'frage');
    }
    return a;
  } finally {
    await s.close();
  }
}

let basisRiegel: Abbild;

test('Pack importieren, Farbnamen lesen', async () => {
  expect(namen.length, 'Farbnamen aus werte.ts').toBeGreaterThanOrEqual(20);
  const s = await extSeite();
  try {
    await s.locator('#datei').setInputFiles(packPfad);
    await s.locator('#annehmen').click();
    await expect(s.locator('#pack-titel')).toHaveText('Dummy pack (synthetic pictures)');
  } finally {
    await s.close();
  }
  await speichern({ quizWarnungGesehen: true, spiraleWarnungGesehen: true });
});

test('Riegel ohne feindliche Regel: Huelle deckt (Grundzahl)', async () => {
  basisRiegel = await messeRiegel(null, 'vorher');
  expect(alphaVon(basisRiegel.huelleFarbe), `Huelle ${basisRiegel.huelleFarbe}`).toBeGreaterThanOrEqual(0.9);
  expect(basisRiegel.huelleDeckkraft).toBe(1);
});

for (const form of FORMEN) {
  for (const wann of ['vorher', 'nachher'] as const) {
    test(`Riegel: feindliche Regel ${form} ${wann} aendert die Huelle nicht`, async () => {
      const a = await messeRiegel(stilAnwender(form), wann);
      const zahlen = `ohne Regel ${basisRiegel.huelleFarbe}, mit Regel ${a.huelleFarbe}; Karte ohne ${basisRiegel.kartenFarbe}, mit ${a.kartenFarbe}`;
      expect(alphaVon(a.huelleFarbe), `Huelle verdeckt nicht mehr: ${zahlen}`).toBeGreaterThanOrEqual(0.9);
      expect(a.huelleFarbe, `Huellenfarbe weicht ab: ${zahlen}`).toBe(basisRiegel.huelleFarbe);
      expect(a.kartenFarbe, `Kartenfarbe weicht ab: ${zahlen}`).toBe(basisRiegel.kartenFarbe);
      expect(a.huelleDeckkraft, `Deckkraft ${JSON.stringify(a.huelleKette)}`).toBe(1);
      for (const k of a.huelleKette) {
        expect(k.visibility, `${k.name} visibility`).toBe('visible');
        expect(k.display, `${k.name} display`).not.toBe('none');
      }
      const t = a.huelleTreffer;
      expect([t.obenLinks, t.obenRechts, t.untenLinks, t.untenRechts], `Ecken in der Wurzel ${JSON.stringify(t)}`).toEqual(['huelle', 'huelle', 'huelle', 'huelle']);
    });
  }
}

// ---------- Spirale ----------
const spiraleHuelle = (s: Page): Promise<{ farbe: string; deckkraft: string; sichtbar: string; anzeige: string } | null> =>
  s.evaluate(() => {
    const a = document.documentElement.getAttribute('data-veil-spirale-huelle');
    return a ? JSON.parse(a) : null;
  });
async function sendeZustand(s: Page, zustand: 'idle' | 'active', nr: number): Promise<{ gesendet?: boolean }> {
  await befehl(s, { spirale: { zustand, nr } });
  const t0 = Date.now();
  while (Date.now() - t0 < 10_000) {
    const a = await s.evaluate(() => document.documentElement.getAttribute('data-veil-spirale-antwort'));
    if (a && JSON.parse(a).nr === nr) return JSON.parse(a).antwort ?? {};
    await abwarten(10);
  }
  throw new Error('keine Antwort des Hintergrunds');
}
let zaehlNr = 500;
let letzteLesung: any = null;
async function messeSpirale(form: Anwender | null, wann: 'vorher' | 'nachher', lies?: (s: Page) => Promise<any>): Promise<{ farbe: string; deckkraft: string; sichtbar: string; anzeige: string }> {
  await einstellungenSetzen({ kontrolle: { werbung: false, blitz: 'aus', leerlauf: true, leerlaufMinuten: 2 } });
  const s = mitReitern(await context.newPage());
  try {
    await s.goto(`${basis}/spirale.html`);
    await s.bringToFront();
    await s.mouse.move(150, 130);
    await s.waitForFunction(() => document.documentElement.hasAttribute('data-veil-spirale'));
    await abwarten(150);
    if (form && wann === 'vorher') await form(s);
    const antwort = await sendeZustand(s, 'idle', ++zaehlNr);
    expect(antwort.gesendet, 'Spirale wurde angefordert').toBe(true);
    await expect.poll(async () => (await spiraleHuelle(s))?.farbe ?? '', { timeout: 15_000, intervals: [30] }).not.toBe('');
    if (form && wann === 'nachher') {
      await form(s);
      await abwarten(400); // die Spirale schreibt die Huelle in jedem Bild neu
    }
    const h = (await spiraleHuelle(s))!;
    if (lies) letzteLesung = await lies(s);
    await sendeZustand(s, 'active', ++zaehlNr);
    await abwarten(400);
    return h;
  } finally {
    await s.close();
  }
}

let basisSpirale: { farbe: string; deckkraft: string; sichtbar: string; anzeige: string };

test('Spirale ohne feindliche Regel: Huelle deckt mit Alpha 1 (Grundzahl)', async () => {
  basisSpirale = await messeSpirale(null, 'vorher');
  expect(alphaVon(basisSpirale.farbe), `Spirale-Huelle ${basisSpirale.farbe}`).toBe(1);
});

for (const form of FORMEN) {
  for (const wann of ['vorher', 'nachher'] as const) {
    test(`Spirale: feindliche Regel ${form} ${wann} aendert die Huelle nicht`, async () => {
      const h = await messeSpirale(stilAnwender(form), wann);
      const zahlen = `ohne Regel ${basisSpirale.farbe}, mit Regel ${h.farbe}`;
      expect(alphaVon(h.farbe), `Spirale deckt nicht mehr: ${zahlen}`).toBe(1);
      expect(h.farbe, `Spirale-Farbe weicht ab: ${zahlen}`).toBe(basisSpirale.farbe);
      expect(h.sichtbar, 'visibility').toBe('visible');
      expect(h.anzeige, 'display').not.toBe('none');
    });
  }
}

// ---------- Runde 2: Seite registriert die Namen der Rose (Fund N1) ----------
// Alle Schluessel von ROSE_HELL (nicht nur Farben), aus werte.ts selbst.
const ALLE_NAMEN = Object.keys(ROSE_HELL);
const DREI = ['f-grund', 'f-flaeche', 'f-schleier-schwarz'];

type Angriff = { art: 'stern' | 'laenge' | 'at-property'; namen: string[] };
// Setzt den Angriff und prueft zuerst, dass er wirklich gesetzt ist (sonst rot, nie still gruen).
const angriffAnwender = (a: Angriff): Anwender => async (s) => {
  const r = await s.evaluate(
    ([art, namen]) => {
      const vorher = getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund');
      const fehler: string[] = [];
      if (art === 'at-property') {
        const e = document.createElement('style');
        e.setAttribute('data-feind', '1');
        e.textContent = namen.map((n) => `@property --v-${n} { syntax: '<color>'; inherits: false; initial-value: transparent; }`).join('\n');
        document.head.appendChild(e);
      } else {
        if (typeof (CSS as any).registerProperty !== 'function') return { vorher, nachher: '', fehler: ['CSS.registerProperty fehlt'] };
        for (const n of namen) {
          try {
            (CSS as any).registerProperty(art === 'stern' ? { name: `--v-${n}`, syntax: '*', inherits: false, initialValue: 'transparent' } : { name: `--v-${n}`, syntax: '<length>', inherits: false, initialValue: '0px' });
          } catch (e) {
            fehler.push(`${n}: ${String(e)}`);
          }
        }
      }
      return { vorher, nachher: getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund'), fehler };
    },
    [a.art, a.namen] as const,
  );
  expect(r.fehler, 'Angriff ist gesetzt (Fehler beim Registrieren)').toEqual([]);
  expect(r.vorher, 'vor dem Angriff hat die Seite keinen Wert').toBe('');
  expect(r.nachher, `Angriff ${a.art} ist gesetzt: die Seite liefert ihren Wert fuer --v-f-grund`).not.toBe('');
};

const pruefeRiegelFest = (a: Abbild, titel: string) => {
  const zahlen = `ohne Angriff ${basisRiegel.huelleFarbe}, mit Angriff ${a.huelleFarbe}; Karte ohne ${basisRiegel.kartenFarbe}, mit ${a.kartenFarbe}`;
  expect(alphaVon(a.huelleFarbe), `${titel}: Huelle verdeckt nicht mehr: ${zahlen}`).toBeGreaterThanOrEqual(0.9);
  expect(a.huelleFarbe, `${titel}: Huellenfarbe weicht ab: ${zahlen}`).toBe(basisRiegel.huelleFarbe);
  expect(a.kartenFarbe, `${titel}: Kartenfarbe weicht ab: ${zahlen}`).toBe(basisRiegel.kartenFarbe);
  expect(a.huelleDeckkraft, `${titel}: Deckkraft ${JSON.stringify(a.huelleKette)}`).toBe(1);
  for (const k of a.huelleKette) {
    expect(k.visibility, `${titel}: ${k.name} visibility`).toBe('visible');
    expect(k.display, `${titel}: ${k.name} display`).not.toBe('none');
  }
  const t = a.huelleTreffer;
  expect([t.obenLinks, t.obenRechts, t.untenLinks, t.untenRechts], `${titel}: Ecken in der Wurzel ${JSON.stringify(t)}`).toEqual(['huelle', 'huelle', 'huelle', 'huelle']);
};
const pruefeSpiraleFest = (h: { farbe: string; sichtbar: string; anzeige: string }, titel: string) => {
  const zahlen = `ohne Angriff ${basisSpirale.farbe}, mit Angriff ${h.farbe}`;
  expect(alphaVon(h.farbe), `${titel}: Spirale deckt nicht mehr: ${zahlen}`).toBe(1);
  expect(h.farbe, `${titel}: Spirale-Farbe weicht ab: ${zahlen}`).toBe(basisSpirale.farbe);
  expect(h.sichtbar, `${titel}: visibility`).toBe('visible');
  expect(h.anzeige, `${titel}: display`).not.toBe('none');
};

const ANGRIFFE: { titel: string; angriff: Angriff }[] = [
  { titel: 'registriert alle Namen (Syntax *, erbt nicht)', angriff: { art: 'stern', namen: ALLE_NAMEN } },
  { titel: 'registriert mit fremder Syntax (<length>)', angriff: { art: 'laenge', namen: ALLE_NAMEN } },
  { titel: '@property-Regel (<color>, erbt nicht)', angriff: { art: 'at-property', namen: DREI } },
];

test('Namen der Rose aus werte.ts gelesen', () => {
  expect(ALLE_NAMEN.length, 'Schluessel von ROSE_HELL').toBeGreaterThanOrEqual(60);
  for (const n of DREI) expect(ALLE_NAMEN).toContain(n);
});

for (const { titel, angriff } of ANGRIFFE) {
  for (const wann of ['vorher', 'nachher'] as const) {
    test(`Riegel: Seite ${titel} ${wann}`, async () => {
      pruefeRiegelFest(await messeRiegel(angriffAnwender(angriff), wann), `Riegel ${angriff.art} ${wann}`);
    });
    test(`Spirale: Seite ${titel} ${wann}`, async () => {
      pruefeSpiraleFest(await messeSpirale(angriffAnwender(angriff), wann), `Spirale ${angriff.art} ${wann}`);
    });
  }
}

// ---------- Runde 2: am Host steht kein Wert der Rose ----------
const hostLesen = (s: Page, selektor: string, namen: string[]) =>
  s.evaluate(
    ([sel, ns]) => {
      const host = document.querySelector(sel as string);
      if (!host) return { fehlt: true as const };
      const st = getComputedStyle(host);
      // Das Lebenszeichen der Manifest-CSS (`html { --veil-lebt: 1 }`, entrypoints/content/style.css) erbt jeder Host; es ist kein Wert der Rose.
      const LEBENSZEICHEN = '--veil-lebt';
      const nichtLeer = (ns as string[]).filter((n) => st.getPropertyValue(`--v-${n}`) !== '');
      const ausZaehlung: string[] = [];
      for (let i = 0; i < st.length; i++) if (st.item(i).startsWith('--v') && st.item(i) !== LEBENSZEICHEN) ausZaehlung.push(st.item(i));
      let ausKarte: string[] = [];
      const karte = (host as any).computedStyleMap?.();
      if (karte) ausKarte = Array.from(karte as Iterable<[string, unknown]>, ([k]) => k).filter((k) => k.startsWith('--v') && k !== LEBENSZEICHEN);
      return { fehlt: false as const, nichtLeer, ausZaehlung, ausKarte, hatKarte: !!karte };
    },
    [selektor, namen] as const,
  );
const hostBefund = (b: any, titel: string) => {
  expect(b.fehlt, `${titel}: Host da`).toBe(false);
  expect(b.nichtLeer, `${titel}: Namen der Rose am Host (leer erwartet)`).toEqual([]);
  expect(b.ausZaehlung, `${titel}: Durchzaehlen von getComputedStyle(host)`).toEqual([]);
  expect(b.hatKarte, `${titel}: computedStyleMap vorhanden`).toBe(true);
  expect(b.ausKarte, `${titel}: computedStyleMap des Hosts`).toEqual([]);
};

test('Riegel: am Host steht kein Wert der Rose', async () => {
  const s = await frischeSeite();
  try {
    await befehl(s, { riegel: { oeffne: { frage: 'test-w1' } } });
    await riegelBis(s, (x) => x.offen && x.zustand === 'frage' && !!x.huelle);
    hostBefund(await hostLesen(s, '[data-veil-riegel-host]', ALLE_NAMEN), 'Riegel-Host');
  } finally {
    await s.close();
  }
});

test('Spirale: am Host steht kein Wert der Rose', async () => {
  await messeSpirale(null, 'vorher', (s) => hostLesen(s, '[data-veil-spirale-host]', ALLE_NAMEN));
  hostBefund(letzteLesung, 'Spirale-Host');
});
