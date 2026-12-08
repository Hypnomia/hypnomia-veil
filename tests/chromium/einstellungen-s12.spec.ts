// Chromium: Phase 6, Session 12, Auftrag O (UX-Funde der Einstellungsseite). Jeder Fund mit echten Klicks und einer Messzahl:
// klebender Kopf mit der einen Pause (5, 29; seit E9d ohne zweiten kleinen Pause-Knopf), Stimmungswort (6), Kontraste (9, 10), Fingerziele bei 360 px (11), Woerterbuch (14),
// Ueberschriften (15), "Hide pages until checked" in "What I cover" (16), Chip Interview (17), Tonprobe in der Pause (24), Ledger ohne Pack (25),
// Speicherfehler (26), Datum (28).
import { chromium, expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEHLER_SPEICHERN, NAME_KONTROLLE, NAME_LEDGER, NAME_PACK, NAME_STIL, NAME_STRICT, NAME_UEBER, NAME_WO, datumLang, stimmungsWort } from '../../src/oberflaeche/gemeinsam';
import { LEDGER_MEHR, LEDGER_MEHR_NEUER, ZAEHLER_NAMEN, stufeWert } from '../../src/ledger/texte';
import { TON_TEXTE } from '../../src/ton/texte';
import { oeffneZugeklapptes, mitReitern, reiter, reiterFuer, REITER_NAMEN, stufenKnopf, oeffneAuf, markiert, zonenChip } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');

let profil = '';
let context: BrowserContext;
let id = '';

const optionsUrl = () => `chrome-extension://${id}/options.html`;
const lies = (seite: Page, k: string) =>
  seite.evaluate(async (k) => ((await (globalThis as any).chrome.storage.local.get(k)) as Record<string, any>)[k], k);
const schreibe = (seite: Page, o: Record<string, unknown>) => seite.evaluate((o) => (globalThis as any).chrome.storage.local.set(o), o);
const einst = async (seite: Page) => (await lies(seite, 'einstellungen')) ?? {};
const packMit = (freischaltungen: string[]) => ({ id: 't', version: '1.0.0', titel: 'T', freischaltungen, bilder: 7, groesse: 1, importiert: 1 });
const EINSTIEG_FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 };
const zuruecksetzen = (seite: Page) =>
  seite.evaluate(() => (globalThis as any).chrome.storage.local.remove(['pack', 'einstellungen', 'einstieg', 'ledger', 'quizWarnungGesehen', 'spiraleWarnungGesehen']));
const taste = async (seite: Page, css: string, taste: string, n = 1) => {
  await seite.locator(css).focus();
  for (let i = 0; i < n; i++) await seite.keyboard.press(taste);
};

// Kontrast nach WCAG aus zwei CSS-Farben (rgb/rgba), im Seitenkontext gerechnet.
const kontrastIn = (seite: Page, a: string, b: string) =>
  seite.evaluate(
    ([a, b]) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (c: string) => {
        const [r, g, bl] = rgb(c).map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
      };
      const [hell, dunkel] = [lum(a!), lum(b!)].sort((x, y) => y - x);
      return (hell! + 0.05) / (dunkel! + 0.05);
    },
    [a, b],
  );

// E9d: Knoepfe, Felder und Bahnen der Gestalt Rose haben im Ruhezustand oft keinen eigenen Grund (transparent). Der Kontrast gilt gegen den Grund, auf dem sie liegen: der erste
// Vorfahr mit deckender Farbe, sonst der Seitengrund (strenger als der alte Griff nach dem Abschnitt, der jetzt selbst keinen Grund hat).
const grundVon = (ort: Locator) =>
  ort.evaluate((e) => {
    let x: Element | null = e;
    while (x) {
      const c = getComputedStyle(x).backgroundColor;
      const z = c.match(/[\d.]+/g) ?? [];
      if (c !== 'transparent' && !(z.length === 4 && Number(z[3]) === 0)) return c;
      x = x.parentElement;
    }
    return getComputedStyle(document.body).backgroundColor;
  });

// Ledger-Stand mit Nullen (der Hintergrund legt ihn erst beim ersten Ereignis an); Tag heute, damit nichts umgerollt wird.
const ZAEHLER = ['zensiert', 'quizGeloest', 'quizFalsch', 'quizVerweigert', 'erwachsenMinuten', 'werbung', 'blitzwoerter', 'spiralen', 'besuche'];
const nullen = () => Object.fromEntries(ZAEHLER.map((z) => [z, 0]));
const ledgerStand = (teil: Record<string, unknown> = {}) => {
  const d = new Date();
  const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { version: 1, seit: Date.now(), tag, heute: nullen(), gesamt: nullen(), hoechsteStufe: 0, ...teil };
};

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-einstellungen-s12-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

async function frischeSeite(vorher: Record<string, unknown> = {}, breite = 0): Promise<Page> {
  const seite = mitReitern(await context.newPage());
  await seite.goto(optionsUrl());
  await zuruecksetzen(seite);
  if (Object.keys(vorher).length) await schreibe(seite, vorher);
  if (breite) await seite.setViewportSize({ width: breite, height: 800 });
  await seite.reload();
  await expect(seite.locator('#pack-status')).not.toHaveText('');
  // Phase 9 (Fund 4): ohne Pack sind Adult sites, Mia’s extras und Sound zugeklappt; diese Tests bedienen sie wie die Person nach "Set them now".
  await oeffneZugeklapptes(seite);
  return seite;
}

test('Fund 5 und 29: der Kopf klebt oben, nach dem Scrollen sichtbar, die eine Pause darin schreibt pausiert', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    // E4d1: es ist nur ein Reiter sichtbar; gescrollt wird in einem hohen Bereich. E9d: Look (die Stilkarten) ist der sichere hohe Bereich, What I cover ist ohne die Ausnahmen kuerzer.
    // Ein niedriges Fenster (500 px) gibt dem Reiter genug Scrollweg.
    await seite.setViewportSize({ width: 1280, height: 500 });
    await reiter(seite, NAME_STIL);
    await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => seite.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const lage = await seite.evaluate(() => {
      const r = document.getElementById('leiste')!.getBoundingClientRect();
      return { oben: r.top, hoehe: r.height, scroll: window.scrollY };
    });
    console.log(`einstellungen-s12: Kopf nach Scroll ${Math.round(lage.scroll)} px: oben ${lage.oben}, Hoehe ${Math.round(lage.hoehe)}`);
    expect(Math.abs(lage.oben)).toBeLessThanOrEqual(1);
    // J6 (E9d): es gibt nur noch den einen Knopf #pause im klebenden Kopf (kein #pause-leiste, keine .leiste-karte). Nach dem Scrollen steht er sichtbar am oberen Rand und ist
    // bedienbar (die Mitte trifft den Knopf); ganz oben steht er ebenso im Bild (die Karte, die ganz oben verborgen war, gibt es nicht mehr).
    await expect(seite.locator('#pause-leiste')).toHaveCount(0);
    await expect(seite.locator('.leiste-karte')).toHaveCount(0);
    const pauseLage = () => seite.evaluate(() => {
      const p = document.getElementById('pause')!.getBoundingClientRect();
      const e = p.width > 0 ? document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2) : null;
      return { breit: p.width, oben: p.top, trifft: !!e?.closest('#pause') };
    });
    const unten = await pauseLage();
    expect(unten.breit, 'Pause sichtbar').toBeGreaterThan(0);
    expect(unten.oben, 'Pause am oberen Rand').toBeLessThan(80);
    expect(unten.trifft, 'Pause bedienbar (nichts liegt darueber)').toBe(true);
    await seite.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(async () => (await pauseLage()).trifft, 'ganz oben ist die Pause ebenso bedienbar').toBe(true);
    await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => (await pauseLage()).breit).toBeGreaterThan(0);
    await expect(seite.locator('#pause')).toBeInViewport();
    await expect(seite.locator('#sprung [role=tab]').first()).toBeInViewport();
    // die Pause: gleiche Woerter, aria-pressed
    await expect(seite.locator('#pause')).toHaveText('Pause Mia');
    // Nr. 10: der Klick nimmt den Hintergrundweg (runtime.sendMessage typ "pause" mit absolutem Zielwert), nicht den Ersatzweg ueber den Speicher
    await seite.evaluate(() => {
      const rt = (globalThis as any).chrome.runtime;
      (globalThis as any).__pause = [];
      const echt = rt.sendMessage.bind(rt);
      rt.sendMessage = (n: any, ...rest: any[]) => {
        if (n && n.typ === 'pause') (globalThis as any).__pause.push(n.an);
        return echt(n, ...rest);
      };
    });
    await seite.locator('#pause').click();
    await expect.poll(async () => (await einst(seite)).pause).toBe(true);
    expect(await seite.evaluate(() => (globalThis as any).__pause)).toEqual([true]);
    await expect(seite.locator('#pause')).toHaveText('Let Mia back in');
    await expect(seite.locator('#pause')).toHaveAttribute('aria-pressed', 'true');
    await seite.locator('#pause').click();
    await expect.poll(async () => (await einst(seite)).pause).toBe(false);
    expect(await seite.evaluate(() => (globalThis as any).__pause)).toEqual([true, false]);
    // Sprungziel rutscht nicht unter den Kopf: Reiter "About and help" anklicken, Ueberschrift liegt unter dem Kopf
    await seite.locator('#sprung [role=tab]', { hasText: NAME_UEBER }).click();
    await expect.poll(() => seite.evaluate(() => Math.round(document.getElementById('ueber-titel')!.getBoundingClientRect().top))).toBeGreaterThan(60);
    const leistenUnten = await seite.evaluate(() => document.getElementById('leiste')!.getBoundingClientRect().bottom);
    const titelOben = await seite.evaluate(() => document.getElementById('ueber-titel')!.getBoundingClientRect().top);
    console.log(`einstellungen-s12: About-Titel oben ${Math.round(titelOben)}, Kopf unten ${Math.round(leistenUnten)}`);
    expect(titelOben).toBeGreaterThanOrEqual(leistenUnten);
  } finally {
    await seite.close();
  }
});

test('Fund 5 bei 360 px: Reiterleiste als waagrecht scrollbare Zeile, Seite ohne Ueberlauf', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG }, 360);
  try {
    const m = await seite.evaluate(() => {
      const n = document.getElementById('reiter-liste')!;
      return { sw: n.scrollWidth, cw: n.clientWidth, ox: getComputedStyle(n).overflowX, seite: document.documentElement.scrollWidth, fenster: document.documentElement.clientWidth, hoehe: document.getElementById('leiste')!.getBoundingClientRect().height };
    });
    console.log(`einstellungen-s12: 360 px Sprungleiste scrollWidth ${m.sw} > clientWidth ${m.cw}, Leiste ${Math.round(m.hoehe)} px hoch, Seite ${m.seite}/${m.fenster}`);
    expect(m.ox).toBe('auto');
    expect(m.sw).toBeGreaterThan(m.cw);
    expect(m.seite).toBeLessThanOrEqual(m.fenster);
    // Festlegung 25 (E9d): am Handy klebt nur die zweite Zeile des Kopfs (Zustand und Pause), die Markenzeile rollt weg. Gemessen wird darum, was nach dem Rollen stehen bleibt
    // (vorher: die ganze Kopfhoehe < 90, jetzt ist der ganze Kopf zwei Zeilen hoch).
    await seite.evaluate(() => window.scrollTo(0, 2000));
    await expect.poll(() => seite.evaluate(() => window.scrollY), { message: 'die Seite ist gerollt' }).toBeGreaterThan(100);
    await expect(seite.locator('#pause')).toBeInViewport(); // E9d: die eine Pause im klebenden Kopf
    await expect
      .poll(
        () =>
          seite.evaluate(() => {
            const kopf = document.getElementById('leiste')!.getBoundingClientRect();
            const pause = document.getElementById('pause')!;
            const q = pause.getBoundingClientRect();
            const treffer = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
            const sprung = document.getElementById('sprung')!.getBoundingClientRect();
            const erster = document.querySelector('#sprung [role=tab]')!.getBoundingClientRect();
            return {
              kopfUnten: Math.round(kopf.bottom),
              unter90: kopf.bottom < 90,
              pauseBedienbar: !!treffer && (treffer === pause || pause.contains(treffer)),
              sprungAnKopf: Math.abs(sprung.top - kopf.bottom) <= 1,
              ersterImBild: erster.top >= kopf.bottom - 1 && erster.bottom <= innerHeight + 1,
            };
          }),
        { message: 'nach dem Rollen: Kopf-Unterkante unter 90, #pause bedienbar, erster Reiter direkt darunter im Bild' },
      )
      .toMatchObject({ unter90: true, pauseBedienbar: true, sprungAnKopf: true, ersterImBild: true });
  } finally {
    await seite.close();
  }
});

test('Fund 6: Stimmung als Wort im Kopf und als aria-valuetext des Reglers "Fine-tune", die Stufen tragen dieselben Woerter', async () => {
  const seite = await frischeSeite();
  try {
    const regler = '#stimmung-wahl input[type=range]';
    await oeffneAuf(seite, 'stimmung-wahl');
    await taste(seite, regler, 'Home');
    // Fund 28 (Phase 9): bei Mias Standard steht "(my default)" dabei.
    await expect(seite.locator('#stimmung-wert')).toHaveText(`${stimmungsWort(0.1)} (my default)`);
    await expect(seite.locator(regler)).toHaveAttribute('aria-valuetext', new RegExp(`${stimmungsWort(0.1)} \\(my default\\)$`));
    const gesehen: string[] = [(await seite.locator('#stimmung-wert').textContent()) ?? ''];
    let ziel = 10;
    for (const n of [3, 4, 4]) {
      ziel += n;
      await seite.locator(regler).focus();
      for (let i = 0; i < n; i++) await seite.keyboard.press('ArrowRight');
      await expect.poll(async () => Math.round(((await einst(seite)).schwelle ?? 0) * 100)).toBe(ziel);
      const wort = (await seite.locator('#stimmung-wert').textContent()) ?? '';
      const soll = stimmungsWort(Number(await seite.locator(regler).inputValue()));
      expect(wort).toBe(soll);
      expect(await seite.locator(regler).getAttribute('aria-valuetext')).toContain(soll);
      gesehen.push(wort);
    }
    console.log(`einstellungen-s12: Stimmungswoerter ${gesehen.join(', ')}`);
    expect(new Set(gesehen).size).toBe(4);
    expect(await seite.locator('#stimmung-wert').textContent()).not.toMatch(/\d/);
    // F3: die drei Stufen heissen wie die Woerter fuer ihre Werte (derselbe Wortschatz wie Kopf und Popup)
    const namen = await seite.locator('#stimmung-wahl button.v-stufe').allTextContents();
    expect(namen).toEqual([0.1, 0.15, 0.22].map((w) => stimmungsWort(w)));
  } finally {
    await seite.close();
  }
});

test('Fund 9 und 10: Kontraste aus getComputedStyle (Knopftext 4,5:1, Schalterbahn und Feldrand 3:1)', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    // Knopftext "Add" auf seinem Grund
    const knopf = { f: await seite.locator('#ausnahme-add').evaluate((e) => getComputedStyle(e).color), g: await grundVon(seite.locator('#ausnahme-add')) };
    const k1 = await kontrastIn(seite, knopf.f, knopf.g);
    // Bahn im Zustand aus gegen den weissen Kartengrund, Feldrand gegen den Kartengrund
    // Nr. 9: gemessen wird gegen Kartengrund UND Seitengrund (#fff5fa), Knopftext ueber alle sichtbaren button.klein
    const seitenGrund = await seite.evaluate(() => getComputedStyle(document.body).backgroundColor);
    // E4d1: sichtbar ist nur ein Reiter, darum je Reiter sammeln (ein Klick auf den Reiter wie bei der Person).
    const knoepfeKr: string[][] = [];
    for (const name of REITER_NAMEN) {
      await reiter(seite, name);
      knoepfeKr.push(
        ...(await seite.locator('button.klein').evaluateAll((l) =>
          l
            .filter((e) => e.getClientRects().length > 0)
            .map((e) => {
              let x: Element | null = e;
              let g = getComputedStyle(document.body).backgroundColor;
              while (x) {
                const c = getComputedStyle(x).backgroundColor;
                const z = c.match(/[\d.]+/g) ?? [];
                if (c !== 'transparent' && !(z.length === 4 && Number(z[3]) === 0)) {
                  g = c;
                  break;
                }
                x = x.parentElement;
              }
              return [getComputedStyle(e).color, g];
            }),
        )),
      );
    }
    await reiter(seite, NAME_STIL);
    const kmin = Math.min(...(await Promise.all(knoepfeKr.map(([f, g]) => kontrastIn(seite, f!, g!)))));
    console.log(`einstellungen-s12: ${knoepfeKr.length} sichtbare button.klein, kleinster Textkontrast ${kmin.toFixed(2)}`);
    expect(knoepfeKr.length).toBeGreaterThan(2);
    expect(kmin).toBeGreaterThanOrEqual(4.5);
    // E9d: die Bahn des Schalters ist `#strict .v-bahn` (Aus: Flaeche mit Rand); ihre sichtbare Kante ist der Rand, gemessen wird er (wie vorher die Bahn) gegen den Seitengrund.
    expect(await kontrastIn(seite, (await seite.locator('#strict .v-bahn').evaluate((e) => getComputedStyle(e).borderTopColor)), seitenGrund)).toBeGreaterThanOrEqual(3);
    expect(await kontrastIn(seite, (await seite.locator('#ausnahme-feld').evaluate((e) => getComputedStyle(e).borderTopColor)), seitenGrund)).toBeGreaterThanOrEqual(3);
    const bahn = { b: await seite.locator('#strict .v-bahn').evaluate((e) => getComputedStyle(e).borderTopColor), k: await grundVon(seite.locator('#strict')) };
    const k2 = await kontrastIn(seite, bahn.b, bahn.k);
    const feld = { r: await seite.locator('#ausnahme-feld').evaluate((e) => getComputedStyle(e).borderTopColor), k: await grundVon(seite.locator('#ausnahme-feld').locator('xpath=..')) };
    const k3 = await kontrastIn(seite, feld.r, feld.k);
    await seite.locator('#kon-blitz').scrollIntoViewIfNeeded();
    const auswahl = { r: await seite.locator('#kon-blitz').evaluate((e) => getComputedStyle(e).borderTopColor), k: await grundVon(seite.locator('#kon-blitz').locator('xpath=..')) };
    const k4 = await kontrastIn(seite, auswahl.r, auswahl.k);
    console.log(`einstellungen-s12: Kontraste Knopftext ${k1.toFixed(2)}, Bahn aus ${k2.toFixed(2)}, Textfeldrand ${k3.toFixed(2)}, Auswahlrand ${k4.toFixed(2)}`);
    expect(k1).toBeGreaterThanOrEqual(4.5);
    expect(k2).toBeGreaterThanOrEqual(3);
    expect(k3).toBeGreaterThanOrEqual(3);
    expect(k4).toBeGreaterThanOrEqual(3);
    // Der gewaehlte Reiter traegt Text auf seinem Grund (der Reiter hat im Ruhezustand keinen eigenen Grund)
    // (die Farbe des Reiters wechselt weich: erst messen, wenn der Wechsel durch ist)
    await expect
      .poll(async () => {
        const chip = { f: await seite.locator('#sprung [role=tab][aria-selected=true]').evaluate((e) => getComputedStyle(e).color), g: await grundVon(seite.locator('#sprung [role=tab][aria-selected=true]')) };
        return kontrastIn(seite, chip.f, chip.g);
      })
      .toBeGreaterThanOrEqual(4.5);
    // N6: auch ein nicht gewaehlter Reiter (ohne eigenen Grund, er liegt auf der Glaskarte): Text gegen Weiss und gegen den Seitengrund, gleiche Grenze.
    const unselected = await seite.locator('#sprung [role=tab][aria-selected=false]').first().evaluate((e) => getComputedStyle(e).color);
    expect(await kontrastIn(seite, unselected, 'rgb(255, 255, 255)'), 'nicht gewaehlter Reiter auf Weiss').toBeGreaterThanOrEqual(4.5);
    expect(await kontrastIn(seite, unselected, seitenGrund), 'nicht gewaehlter Reiter auf dem Seitengrund').toBeGreaterThanOrEqual(4.5);
  } finally {
    await seite.close();
  }
});

test('Fund 11: bei 360 px sind Chips, Listenknoepfe und Kaestchen mindestens 44 px hoch', async () => {
  const seite = await frischeSeite(
    {
      einstieg: EINSTIEG_FERTIG,
      pack: packMit(['stil:mia-patch', 'erwachsen:vorschau', 'kontrolle:zeitplan']),
      einstellungen: { ausnahmen: ['kurz.de'], erwachsen: { eigeneSeiten: ['adult.example'] } },
    },
    360,
  );
  try {
    await seite.locator('#kon-zeit-neu').click();
    // Runde 3, N6 (E9d): die eine Pause im klebenden Kopf ist auch nach dem Scrollen sichtbar (den zweiten Knopf der Leiste gibt es nicht mehr).
    await reiter(seite, NAME_STIL);
    await seite.evaluate(() => window.scrollTo(0, 1500));
    await expect(seite.locator('#pause')).toBeVisible();
    // E4d1: sichtbar ist nur ein Reiter; die Mindesthoehe gilt fuer alles Sichtbare in jedem Reiter, gesammelt mit einem Klick auf jeden Reiter.
    const hoehen: Record<string, { n: number; min: number }> = {};
    for (const name of REITER_NAMEN) {
      await reiter(seite, name);
      await seite.evaluate(() => window.scrollTo(0, 1500));
      const je = await seite.evaluate(() => {
        const h = (sel: string) => {
          const l = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length > 0);
          return { n: l.length, min: l.length ? Math.round(Math.min(...l.map((e) => e.getBoundingClientRect().height))) : 9999 };
        };
        return {
          chips: h('#sprung [role=tab]'),
          ausnahmeRemove: h('#ausnahmen-liste button'),
          seitenRemove: h('#seiten-liste button'),
          zeitRemove: h('#kon-zeiten .zeit-weg'),
          // E4d2: die Kaestchen "even when clothed" sind durch die Bausteine ersetzt (Stufen, Karten, Chips, "?", Aufklapper)
          bausteine: h('.v-stufe, .v-wahl-karte, .v-chip, .v-frage, .v-auf-kopf'),
          wochentage: h('.zeit-tage label'),
          // E9d: der Schalter ist der Knopf `.v-schalter-knopf` (statt `label.schalter`)
          schalter: h('.v-schalter-knopf'),
          knoepfe: h('button.klein'),
          pause: h('#pause'),
        };
      });
      for (const [k, v] of Object.entries(je)) {
        const alt = hoehen[k] ?? { n: 0, min: 9999 };
        hoehen[k] = { n: alt.n + v.n, min: Math.min(alt.min, v.min) };
      }
    }
    console.log(`einstellungen-s12: Mindesthoehen bei 360 px ${JSON.stringify(hoehen)}`);
    for (const [name, v] of Object.entries(hoehen)) {
      expect(v.n, name).toBeGreaterThan(0);
      expect(v.min, name).toBeGreaterThanOrEqual(44);
    }
  } finally {
    await seite.close();
  }
});

test('Fund 14: ein Wort je Ding, keine "skip" oder "exception" im sichtbaren Text, Stufe als "Level n of 4"', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG, pack: packMit(['stil:mia-patch', 'kontrolle:werbung']) });
  try {
    await schreibe(seite, { ledger: ledgerStand({ hoechsteStufe: 3 }) });
    await seite.reload();
    await expect(seite.locator('#pack-status')).not.toHaveText('');
    // E4d1: sichtbar ist immer nur ein Reiter; der sichtbare Text ist der aller acht Reiter, je Reiter mit einem Klick geoeffnet.
    let sichtbarRoh = '';
    for (const name of REITER_NAMEN) {
      await reiter(seite, name);
      sichtbarRoh += `\n${await seite.evaluate(() => document.body.innerText)}`;
    }
    const sichtbar = sichtbarRoh.toLowerCase();
    expect(sichtbar).not.toMatch(/\bskip/);
    expect(sichtbar).not.toMatch(/\bexception/);
    const h2 = await seite.locator('h2').allTextContents();
    const chips = await seite.locator('#sprung [role=tab]').allTextContents();
    console.log(`einstellungen-s12: Ueberschriften ${JSON.stringify(h2)}, Chips ${JSON.stringify(chips)}`);
    expect(h2).toContain('Sites I leave alone');
    // Phase 9 (Fund 5): eine Pack-Karte "Mia Pack" statt zwei Karten. E9d: der Titel jedes Bereichs ist der h1.titel im Kopf des Panels (nicht mehr ein h2 in der Karte).
    const h1 = await seite.locator('h1').allTextContents();
    expect(h1).toContain(NAME_PACK);
    expect(chips).toContain(NAME_PACK);
    expect(chips).toContain('What I cover');
    expect(chips).toContain(NAME_UEBER);
    expect(chips).not.toContain('Pack');
    expect(chips).not.toContain('Left alone');
    expect(sichtbar).not.toContain('your pack');
    expect(sichtbar).not.toContain('add a pack');
    await expect(seite.locator('#ledger-stufe')).toHaveText(stufeWert(3));
    expect(stufeWert(3)).toBe('Level 3 of 4');
  } finally {
    await seite.close();
  }
});

test('Fund 15: Abschnittstitel groesser als Unterueberschriften, in Textfarbe, nicht in Grossbuchstaben', async () => {
  const seite = await frischeSeite();
  try {
    const m = await seite.evaluate(() => {
      const h2 = document.getElementById('erw-titel')!;
      const h3 = document.querySelector('#erwachsen h3')!;
      const cs2 = getComputedStyle(h2);
      const cs3 = getComputedStyle(h3);
      return { g2: parseFloat(cs2.fontSize), g3: parseFloat(cs3.fontSize), farbe: cs2.color, text: getComputedStyle(document.body).color, gross: cs2.textTransform };
    });
    console.log(`einstellungen-s12: h2 ${m.g2} px, h3 ${m.g3} px, Farbe ${m.farbe}`);
    expect(m.g2).toBeGreaterThan(m.g3);
    expect(m.g2).toBeGreaterThanOrEqual(17);
    expect(m.farbe).toBe(m.text);
    expect(m.gross).toBe('none');
  } finally {
    await seite.close();
  }
});

test('Fund 16: "Hide pages until checked" ist ein Schalter in "What I cover", kein eigener Abschnitt und kein eigener Reiter', async () => {
  const seite = await frischeSeite();
  try {
    await expect(seite.locator('#abschnitt-strict')).toHaveCount(0);
    // E9d: der Schalter steht als letzte Zeile in "How strict I am" (`#abschnitt-stimmung`), im Bereich What I cover
    await expect(seite.locator('#covering #abschnitt-stimmung #strict')).toHaveCount(1);
    await expect(seite.locator('#strict-zeile .v-titeltext')).toHaveText(NAME_STRICT);
    expect(await seite.locator('#sprung [role=tab]').allTextContents()).not.toContain('Strict');
    expect(await seite.locator('#sprung [role=tab]').allTextContents()).not.toContain(NAME_STRICT);
    expect(await seite.locator('h2').allTextContents()).not.toContain('Strict');
    expect(await seite.locator('h2').allTextContents()).not.toContain(NAME_STRICT);
    await seite.locator('#abschnitt-stimmung #strict').click();
    await expect.poll(async () => (await einst(seite)).strict).toBe(true);
    await seite.locator('#abschnitt-stimmung #strict').click();
    await expect.poll(async () => (await einst(seite)).strict).toBe(false);
    console.log('einstellungen-s12: "Hide pages until checked" im Bereich "What I cover" geklickt, Speicher true dann false');
  } finally {
    await seite.close();
  }
});

test('Fund 22 (Phase 9): das Interview wohnt ganz unten in "About and help", vor dem Einstieg verborgen, kein eigener Chip mehr', async () => {
  const seite = await frischeSeite();
  try {
    await expect(seite.locator('#abschnitt-interview')).toBeHidden();
    await schreibe(seite, { einstieg: EINSTIEG_FERTIG });
    await reiter(seite, NAME_UEBER);
    await expect(seite.locator('#abschnitt-interview')).toBeVisible();
    await expect(seite.locator('#interview-neu')).toHaveText('Run the interview again');
    // E4d1 (D5): der alte verborgene Anker-Chip entfaellt mit der Sprungleiste; es gibt ihn nicht mehr.
    await expect(seite.locator('#chip-interview')).toHaveCount(0);
    // Letztes Kind von "About and help", unter Version, Links und Hilfe.
    expect(await seite.evaluate(() => document.getElementById('ueber')!.lastElementChild?.id)).toBe('abschnitt-interview');
    // Einstieg wieder offen: der Knopf verschwindet
    await seite.evaluate(() => (globalThis as any).chrome.storage.local.remove('einstieg'));
    await expect(seite.locator('#abschnitt-interview')).toBeHidden();
    console.log('einstellungen-s12: Interview-Knopf in About and help erscheint und verschwindet mit dem Einstieg');
  } finally {
    await seite.close();
  }
});

test('Fund 24: Tonprobe bleibt in der Pause frei, der Klick zeigt den Satz', async () => {
  // Pack erst nach dem Laden schreiben: der Abgleich des Pack-Teils raeumt beim Start ein Pack ohne Bilder in der Datenbank weg.
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    await schreibe(seite, { pack: packMit(['ton']), einstellungen: { pause: true } });
    await expect(seite.locator('#ton-probe')).toBeEnabled();
    await seite.locator('#ton-probe').click();
    await expect(seite.locator('#ton-probe-meldung')).toHaveText(TON_TEXTE.probePause);
    console.log(`einstellungen-s12: Probe in der Pause angeklickt, Satz ${TON_TEXTE.probePause.length} Zeichen`);
    // Mia zurueck: der Satz geht weg
    await seite.locator('#pause').click();
    await expect.poll(async () => (await einst(seite)).pause).toBe(false);
    await expect(seite.locator('#ton-probe-meldung')).not.toHaveText(TON_TEXTE.probePause);
  } finally {
    await seite.close();
  }
});

test('Fund 25: Ledger ohne Pack nur mit gezaehlten Zeilen und Sammelzeile, mit Pack alles', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    await reiter(seite, NAME_LEDGER);
    const sichtbareZeilen = () => seite.locator('#ledger .ledger-liste > li:not([hidden])').count();
    await expect(seite.locator('#ledger-mehr')).toBeVisible();
    await expect(seite.locator('#ledger-mehr')).toHaveText(LEDGER_MEHR);
    const ohne = await sichtbareZeilen();
    console.log(`einstellungen-s12: Ledger ohne Pack ${ohne} von 9 Zeilen sichtbar`);
    expect(ohne).toBe(1);
    await expect(seite.locator('#ledger-stufe-zeile')).toBeHidden(); // ohne Steigerung und ohne Stufe keine Zeile "Level 0 of 4"
    await expect(seite.locator('#ledger-zeile-zensiert')).toBeVisible();
    await expect(seite.locator('#ledger-zeile-quizGeloest')).toBeHidden();
    // Ein Zaehler ueber 0 bleibt sichtbar, auch ohne Pack
    await schreibe(seite, { ledger: ledgerStand({ gesamt: { ...nullen(), besuche: 3 } }) });
    await expect(seite.locator('#ledger-zeile-besuche')).toBeVisible();
    await expect(seite.locator('#ledger-gesamt-besuche')).toHaveText('3');
    expect(await sichtbareZeilen()).toBe(2);
    await expect(seite.locator('#ledger-mehr')).toBeVisible();
    // Nr. 1 und 13: Pack ohne zensur:steigerung: Minuten und Stufe bleiben weg, die Sammelzeile spricht von einem neueren Pack
    const ohneSteigerung = ['erwachsen:vorschau', 'erwachsen:quiz', 'kontrolle:werbung', 'kontrolle:blitz', 'kontrolle:leerlauf', 'kontrolle:besuche'];
    await schreibe(seite, { pack: packMit(ohneSteigerung) });
    await expect(seite.locator('#ledger-zeile-quizGeloest')).toBeVisible();
    expect(await sichtbareZeilen()).toBe(8);
    await expect(seite.locator('#ledger-zeile-erwachsenMinuten')).toBeHidden();
    await expect(seite.locator('#ledger-stufe-zeile')).toBeHidden();
    await expect(seite.locator('#ledger-mehr')).toHaveText(LEDGER_MEHR_NEUER);
    // Mit vollem Pack (auch zensur:steigerung): alle neun und die Stufenzeile, keine Sammelzeile
    await schreibe(seite, { pack: packMit([...ohneSteigerung, 'zensur:steigerung']) });
    await expect(seite.locator('#ledger-zeile-erwachsenMinuten')).toBeVisible();
    await expect(seite.locator('#ledger-stufe-zeile')).toBeVisible();
    expect(await sichtbareZeilen()).toBe(9);
    await expect(seite.locator('#ledger-mehr')).toBeHidden();
    await expect(seite.locator('#ledger-zeile-spiralen .ledger-name')).toHaveText(ZAEHLER_NAMEN.spiralen);
  } finally {
    await seite.close();
  }
});

// Speichern scheitern lassen: storage.local.set im Seitenkontext schlaegt fehl (nur fuer den Schluessel `einstellungen`).
const speichernKaputt = (seite: Page, kaputt: boolean) =>
  seite.evaluate((kaputt) => {
    const sl = (globalThis as any).chrome.storage.local;
    sl.__echtSet ??= sl.set.bind(sl);
    sl.set = (o: Record<string, unknown>) => (kaputt && 'einstellungen' in o ? Promise.reject(new Error('Test: Speichern scheitert')) : sl.__echtSet(o));
  }, kaputt);

test('Fund 26: je Element erscheint der Satz in der Leiste, der Wert springt zurueck, fremde Felder bleiben', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    await expect(seite.locator('#speicher-meldung')).toBeHidden();
    // unbeteiligte Felder mit getipptem Text: duerfen den Fehler ueberleben
    await seite.locator('#seite-feld').fill('getippt.example');
    await seite.locator('#ausnahme-feld').fill('auch-getippt.example');
    await speichernKaputt(seite, true);
    const meldung = seite.locator('#speicher-meldung');
    // Je Element: Meldung zuruecksetzen, Aktion, dann muss der Satz wieder da sein (nicht der vom Schritt davor)
    const fehlerBei = async (name: string, aktion: () => Promise<void>, zurueck: () => Promise<void>) => {
      await seite.evaluate(() => {
        const m = document.getElementById('speicher-meldung')!;
        m.textContent = '';
        m.hidden = true;
      });
      await expect(meldung).toBeHidden();
      await aktion();
      await expect(meldung, name).toHaveText(FEHLER_SPEICHERN);
      await expect(meldung, name).toBeInViewport();
      await zurueck();
    };
    const wert = (css: string) => seite.locator(css).inputValue();
    const gewaehlt = (css: string) => seite.locator(css).isChecked();
    // E9d: jeder Schalter ist der Knopf mit seiner Kennung (role=switch, aria-checked); der Klick geht auf den Knopf, der Rueckfall muss ihn auf den gespeicherten Stand stellen.
    const schalterFehler = async (name: string, css: string) => {
      const vorher = await gewaehlt(css);
      await fehlerBei(name, () => seite.locator(css).click(), async () => {
        await expect(seite.locator(css), name).toBeChecked({ checked: vorher });
        await expect(seite.locator(css), name).toHaveAttribute('aria-checked', String(vorher));
      });
    };
    await schalterFehler('Hide pages until checked', '#strict');
    await schalterFehler('Calm mode', '#ruhig');
    await schalterFehler('My ads', '#kon-werbung');
    await schalterFehler('Tab-Titel', '#kon-tabtitel');
    await schalterFehler('Ton', '#ton-an');
    await seite.locator('#kon-blitz').scrollIntoViewIfNeeded();
    const blitzVorher = await wert('#kon-blitz');
    await fehlerBei('Blitz-Auswahl', async () => void (await seite.locator('#kon-blitz').selectOption('oft')), async () => {
      await expect(seite.locator('#kon-blitz')).toHaveValue(blitzVorher);
    });
    // E4d2: Stufen (Klick) und Gruppe der Erwachsenenseiten: nach dem Fehler zeigt jedes Element wieder den gespeicherten Stand
    const stufeFehler = async (name: string, wahl: string, knopf: string) => {
      const vorher = await markiert(seite, wahl);
      const reglerVorher = (await seite.locator(`#${wahl} input[type=range]`).count()) ? await seite.locator(`#${wahl} input[type=range]`).inputValue() : null;
      await fehlerBei(name, () => stufenKnopf(seite, wahl, knopf).click(), async () => {
        await expect.poll(() => markiert(seite, wahl), name).toBe(vorher);
        if (reglerVorher !== null) await expect(seite.locator(`#${wahl} input[type=range]`), name).toHaveValue(reglerVorher);
      });
    };
    await stufeFehler('Adult-site Gruppe (Off)', 'erw-stufe-wahl', 'Off');
    await stufeFehler('Adult-site Gruppe (On)', 'erw-stufe-wahl', 'On'); // ohne Pack: `an` ist wie bei HEAD schaltbar
    await stufeFehler('Lautstaerke (Stufe)', 'lautstaerke-wahl', 'Loud');
    await stufeFehler('Stimmung (Stufe)', 'stimmung-wahl', 'Relaxed');
    await stufeFehler('Verweigern (Stufe)', 'verweigern-wahl', 'Often');
    await stufeFehler('Freilegen (Stufe)', 'freilegen-wahl', 'Long');
    const kleidungVorher = await markiert(seite, 'kleidung-frage');
    await fehlerBei('Kleidungsfrage', () => stufenKnopf(seite, 'kleidung-frage', 'Under clothes too').click(), async () => {
      await expect.poll(() => markiert(seite, 'kleidung-frage')).toBe(kleidungVorher);
    });
    const regler = async (name: string, wahl: string, taste: string, n: number) => {
      const css = `#${wahl} input[type=range]`;
      await oeffneAuf(seite, wahl);
      const vorher = await wert(css);
      await fehlerBei(name, async () => {
        await seite.locator(css).focus();
        for (let i = 0; i < n; i++) await seite.keyboard.press(taste);
      }, async () => {
        await expect(seite.locator(css), name).toHaveValue(vorher);
      });
    };
    await regler('Lautstaerke (Regler)', 'lautstaerke-wahl', 'ArrowRight', 1);
    await regler('Stimmung (Regler)', 'stimmung-wahl', 'ArrowRight', 2);
    await regler('Verweigern (Regler)', 'verweigern-wahl', 'End', 1);
    await regler('Freilegen (Regler)', 'freilegen-wahl', 'End', 1);
    const sw = Number(await wert('#stimmung-wahl input[type=range]'));
    await expect(seite.locator('#stimmung-wert')).toHaveText(stimmungsWort(sw) + (Math.round(sw * 100) === 10 ? ' (my default)' : ''));
    // Zonen (Chips)
    const chip = await zonenChip(seite, 'eyes');
    const zoneVorher = await chip.getAttribute('aria-pressed');
    await fehlerBei('Zone', () => chip.click(), async () => {
      await expect(chip).toHaveAttribute('aria-pressed', zoneVorher!);
    });
    // Nichts gespeichert, unbeteiligte Felder unveraendert
    const e = await einst(seite);
    expect(e.strict ?? false).toBe(false);
    expect(e.ruhig ?? false).toBe(false);
    await expect(seite.locator('#seite-feld')).toHaveValue('getippt.example');
    await expect(seite.locator('#ausnahme-feld')).toHaveValue('auch-getippt.example');
    console.log(`einstellungen-s12: Schalter, Stufen, Regler, Kleidungsfrage und Zone mit Speicherfehler, je Satz gesehen, gespeichert strict ${e.strict}, ruhig ${e.ruhig}, Felder bleiben`);
    // Nr. 7: ein zweiter Fehler wird neu angesagt (Text wechselt kurz, sonst meldet role=alert nichts)
    await seite.evaluate(() => {
      (globalThis as any).__aend = 0;
      new MutationObserver((l) => ((globalThis as any).__aend += l.length)).observe(document.getElementById('speicher-meldung')!, { childList: true, characterData: true, subtree: true });
    });
    await seite.locator('#strict').click();
    await expect(meldung).toHaveText(FEHLER_SPEICHERN);
    await seite.locator('#strict').click();
    await expect.poll(() => seite.evaluate(() => (globalThis as any).__aend)).toBeGreaterThanOrEqual(4);
    await expect(meldung).toHaveText(FEHLER_SPEICHERN);
    // Speichern geht wieder: Meldung verschwindet, Schalter haelt
    await speichernKaputt(seite, false);
    await seite.locator('#strict').click();
    await expect.poll(async () => (await einst(seite)).strict).toBe(true);
    await expect(meldung).toBeHidden();
    await expect(seite.locator('#strict')).toBeChecked();
  } finally {
    await seite.close();
  }
});

test('Fund 12: "I understand" der Warnung scheitert nicht still', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    await seite.evaluate(() => {
      const sl = (globalThis as any).chrome.storage.local;
      sl.__echtSet ??= sl.set.bind(sl);
      sl.set = () => Promise.reject(new Error('Test'));
    });
    await seite.locator('#kon-warnung-ok').scrollIntoViewIfNeeded();
    await reiter(seite, NAME_KONTROLLE);
    await expect(seite.locator('#kon-warnung')).toBeVisible();
    await seite.locator('#kon-warnung-ok').click();
    await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
    await expect(seite.locator('#kon-warnung')).toBeVisible();
    console.log('einstellungen-s12: Warnung bei Speicherfehler weiter sichtbar, Satz in der Leiste');
  } finally {
    await seite.close();
  }
});

test('Fund 3, 4, 5, 6: Reiter stehen am Desktop ganz im Bild, bei 360 px mit Fehlersatz verdecken Leiste und Reiterzeile weder Sprungziele noch Fokus', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    // Nr. 3: am Desktop liegt kein Reiter ausserhalb der Sicht (kein verstecktes Scrollen), alle Reiter voll im Bereich der Reiterleiste
    const d = await seite.evaluate(() => {
      const n = document.getElementById('sprung')!;
      const l = n.getBoundingClientRect();
      return { sw: n.scrollWidth, cw: n.clientWidth, ausserhalb: [...n.querySelectorAll('[role=tab]')].filter((a) => a.getClientRects().length && a.getBoundingClientRect().right > l.right + 1).length, ox: getComputedStyle(n).overflowX };
    });
    console.log(`einstellungen-s12: Desktop Sprungleiste scrollWidth ${d.sw}, clientWidth ${d.cw}, Chips rechts ausserhalb ${d.ausserhalb}`);
    expect(d.ausserhalb).toBe(0);
    expect(d.sw).toBeLessThanOrEqual(d.cw);
    // Nr. 5: Fokusrahmen eines Chips wird nicht abgeschnitten (Polster der Leiste mindestens 5 px oben und unten)
    await seite.locator('#sprung [role=tab]').first().focus();
    const polster = await seite.evaluate(() => {
      const n = document.getElementById('sprung')!.getBoundingClientRect();
      const a = document.querySelector<HTMLElement>('#sprung [role=tab]:focus')!.getBoundingClientRect();
      const o = parseFloat(getComputedStyle(document.querySelector('#sprung [role=tab]:focus')!).outlineWidth) + parseFloat(getComputedStyle(document.querySelector('#sprung [role=tab]:focus')!).outlineOffset);
      return { oben: a.top - n.top, unten: n.bottom - a.bottom, noetig: o };
    });
    console.log(`einstellungen-s12: Chip-Fokus Platz oben ${polster.oben}, unten ${polster.unten}, noetig ${polster.noetig}`);
    expect(polster.oben).toBeGreaterThanOrEqual(polster.noetig);
    expect(polster.unten).toBeGreaterThanOrEqual(polster.noetig);
    // Nr. 4 und 6 bei 360 px mit zweizeiligem Fehlersatz
    await seite.setViewportSize({ width: 360, height: 800 });
    await speichernKaputt(seite, true);
    await seite.locator('#strict').click();
    await expect(seite.locator('#speicher-meldung')).toBeVisible();
    // E4d1: bei 360 px klebt die Reiterzeile unter der Leiste; beide zusammen duerfen nichts verdecken.
    const leiste = () => seite.evaluate(() => Math.max(document.getElementById('leiste')!.getBoundingClientRect().bottom, document.getElementById('sprung')!.getBoundingClientRect().bottom));
    const hoehe = await seite.evaluate(() => Math.round(document.getElementById('leiste')!.getBoundingClientRect().height));
    console.log(`einstellungen-s12: 360 px Leiste mit Fehlersatz ${hoehe} px, scroll-padding-top ${await seite.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop)}`);
    await seite.locator('#sprung [role=tab]', { hasText: NAME_UEBER }).first().click();
    await expect.poll(async () => (await seite.evaluate(() => document.getElementById('ueber-titel')!.getBoundingClientRect().top)) >= (await leiste())).toBe(true);
    // Fokus per Tastatur nach oben (Shift+Tab): fokussiertes Element liegt unter Leiste und Reiterzeile, nicht dahinter.
    // Lauf 6: das Feld #ausnahme-feld wohnt im Bereich Where I watch; bei offenem About war focus() wirkungslos. Jetzt im offenen hohen Bereich, Fokus bewiesen.
    await reiter(seite, NAME_WO);
    await expect(seite.locator('#ausnahme-feld')).toBeVisible();
    await seite.locator('#ausnahme-feld').focus();
    expect(await seite.evaluate(() => document.activeElement?.id), 'der Fokus steht wirklich im Feld #ausnahme-feld').toBe('ausnahme-feld');
    await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => seite.evaluate(() => window.scrollY), 'der Bereich ist hoch genug zum Scrollen').toBeGreaterThan(100);
    expect(await seite.evaluate(() => document.activeElement?.id), 'Scrollen nimmt den Fokus nicht weg').toBe('ausnahme-feld');
    const name = () =>
      seite.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        if (!a || a === document.body) return 'BODY';
        return a.id ? `#${a.id}` : `${a.tagName.toLowerCase()} "${(a.textContent ?? '').trim().slice(0, 30)}"`;
      });
    let oben = false;
    for (let schritt = 1; schritt <= 80 && !oben; schritt++) {
      await seite.keyboard.press('Shift+Tab');
      const lage = await seite.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        const r = a.getBoundingClientRect();
        return {
          body: a === document.body,
          top: r.top,
          inLeiste: !!a.closest('#leiste') || !!a.closest('#sprung'),
          leiste: Math.max(document.getElementById('leiste')!.getBoundingClientRect().bottom, document.getElementById('sprung')!.getBoundingClientRect().bottom),
        };
      });
      const wer = await name();
      expect(lage.body, `Schritt ${schritt}: der Fokus ist nicht auf body gefallen (${wer})`).toBe(false);
      if (lage.inLeiste) {
        console.log(`einstellungen-s12: Shift+Tab Schritt ${schritt}: ${wer} in Leiste oder Reiterzeile, oben ${Math.round(lage.top)}`);
        expect(lage.top, `Schritt ${schritt}: ${wer} aus Leiste oder Reiterzeile steht voll im Fenster`).toBeGreaterThanOrEqual(0);
        oben = true;
      } else {
        expect(lage.top, `Schritt ${schritt}: ${wer} liegt unter Leiste (${Math.round(lage.leiste)} px) und Reiterzeile, nicht dahinter`).toBeGreaterThanOrEqual(lage.leiste);
      }
    }
    expect(oben, 'Shift+Tab hat in 80 Schritten Leiste oder Reiterzeile erreicht (ein Element oberhalb des Fensters)').toBe(true);
  } finally {
    await seite.close();
  }
});

test('Fund 28: Ledger-Datum amerikanisch mit ausgeschriebenem Monat', async () => {
  const seit = new Date(2026, 10, 5, 14, 3).getTime();
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG });
  try {
    await schreibe(seite, { ledger: ledgerStand({ seit }) });
    await expect(seite.locator('#ledger-seit')).toContainText(datumLang(seit));
    const text = (await seite.locator('#ledger-seit').textContent()) ?? '';
    console.log(`einstellungen-s12: Ledger-Datum "${text.slice(0, 32)}"`);
    expect(text).toContain('Nov 5, 2026');
    expect(text).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
  } finally {
    await seite.close();
  }
});

test('360 px mit klebender Leiste und Fehlersatz: kein waagrechter Ueberlauf', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG }, 360);
  try {
    await speichernKaputt(seite, true);
    await seite.locator('#strict').click();
    await expect(seite.locator('#speicher-meldung')).toBeVisible();
    const m = await seite.evaluate(() => ({ w: document.documentElement.scrollWidth, c: document.documentElement.clientWidth, leiste: document.getElementById('leiste')!.scrollWidth, leisteC: document.getElementById('leiste')!.clientWidth }));
    console.log(`einstellungen-s12: 360 px mit Fehlersatz scrollWidth ${m.w}, clientWidth ${m.c}, Leiste ${m.leiste}/${m.leisteC}`);
    expect(m.w).toBeLessThanOrEqual(m.c);
    expect(m.leiste).toBeLessThanOrEqual(m.leisteC);
  } finally {
    await seite.close();
  }
});

test('Runde 3 (zweite UX-Lesung N3 bis N12): Fokus, Escape, Leiste, Ablage-Satz, gesperrte Kaestchen, Regler, Interview im selben Tab', async () => {
  const seite = await frischeSeite({ einstieg: EINSTIEG_FERTIG }, 1280);
  try {
    // Lesung Runde 3, Nr. 3 (E4d1): direkt nach dem Laden ist genau ein Reiter gewaehlt.
    await expect.poll(() => seite.locator('#sprung [role=tab][aria-selected="true"]').count()).toBe(1);
    // N6 (E9d): es gibt nur die eine Pause im klebenden Kopf; sie ist oben im Bild und bleibt es nach dem Scrollen (den kleinen Knopf der Leiste gibt es nicht mehr).
    await expect(seite.locator('#pause-leiste')).toHaveCount(0);
    await expect(seite.locator('#pause')).toBeInViewport();
    // E9d: der Reiter Look ist der sichere hohe Bereich und gibt genug Scrollweg fuer die folgenden Schritte.
    await reiter(seite, NAME_STIL);
    // Lesung Runde 3, Nr. 2 (E9d): auch nach einem Teilstueck des Scrollwegs und ganz unten steht die Pause im Bild.
    await seite.evaluate(() => window.scrollTo(0, 400));
    await expect(seite.locator('#pause')).toBeInViewport();
    await seite.evaluate(() => window.scrollTo(0, 1500));
    await expect(seite.locator('#pause')).toBeInViewport();
    // N5: bei 1280 px ist die Leiste niedriger als vorher (128 px), der Chip des aktuellen Abschnitts ist markiert.
    const hoehe = await seite.evaluate(() => Math.round(document.getElementById('leiste')!.getBoundingClientRect().height));
    // Lesung Runde 3, Nr. 4 (E4d1): die acht Reiter stehen am Desktop in einer Spalte untereinander (eine Spalte statt hoechstens zwei Chip-Zeilen).
    const zeilen = await seite.evaluate(() => {
      const tabs = [...document.querySelectorAll('#sprung [role=tab]')].map((a) => a.getBoundingClientRect());
      return { zeilen: new Set(tabs.map((r) => Math.round(r.top))).size, spalten: new Set(tabs.map((r) => Math.round(r.left))).size };
    });
    expect(zeilen).toEqual({ zeilen: 8, spalten: 1 });
    expect(hoehe).toBeLessThan(128);
    await seite.locator('#sprung [role=tab]', { hasText: NAME_LEDGER }).click();
    await expect(seite.locator('#sprung [role=tab]', { hasText: NAME_LEDGER })).toHaveAttribute('aria-selected', 'true');
    expect(await seite.locator('#sprung [role=tab][aria-selected="true"]').count()).toBe(1);
    // N4: Escape schliesst die Frage des Ledgers, der Fokus kehrt zum Knopf zurueck.
    await seite.locator('#ledger-loeschen').click();
    await expect(seite.locator('#ledger-frage')).toBeVisible();
    await seite.keyboard.press('Escape');
    await expect(seite.locator('#ledger-frage')).toBeHidden();
    await expect(seite.locator('#ledger-loeschen')).toBeFocused();
    // N3 und N4: Pack-Rueckfrage, "Keep it" und Escape geben den Fokus an "Remove Mia Pack" zurueck.
    await schreibe(seite, { pack: packMit(['stil:mia-patch']) });
    await reiter(seite, NAME_PACK);
    await expect(seite.locator('#entfernen')).toBeVisible();
    await seite.locator('#entfernen').click();
    await expect(seite.locator('#entfernen-nein')).toBeFocused();
    await seite.keyboard.press('Escape');
    await expect(seite.locator('#entfernen-frage')).toBeHidden();
    await expect(seite.locator('#entfernen')).toBeFocused();
    await seite.locator('#entfernen').click();
    await seite.locator('#entfernen-nein').click();
    await expect(seite.locator('#entfernen')).toBeFocused();
    // Lesung Runde 3, Nr. 1: nach "Remove" steht der Fokus auf der Meldung, nicht auf dem verborgenen Knopf.
    await seite.locator('#entfernen').click();
    await seite.locator('#entfernen-ja').click();
    await expect(seite.locator('#entfernen-zeile')).toBeHidden();
    await expect(seite.locator('#meldung')).toBeFocused();
    // N7: mit Maus (pointer: fine) steht der Ablage-Satz da.
    await expect(seite.locator('#ablage-text')).toBeVisible();
    // N8 (E4d2), E9d: eine gesperrte Stufe der Gruppe der Erwachsenenseiten sieht gesperrt aus (ohne Pack sind die drei Stufen gesperrt). Die Rose sperrt ueber den Strichrand
    // (`.v-stufe:disabled`) und die leisere Textfarbe, nicht ueber Deckkraft (R10 verbietet sie): gemessen werden `disabled`, gestrichelter Rand, volle Deckkraft und der
    // Kontrast der leiseren Farbe gegen den Grund (mindestens 4,5).
    const gesperrt = seite.locator('#erw-stufe-wahl [role=radio]:disabled').first();
    const blass = await gesperrt.evaluate((e) => ({ deckkraft: Number(getComputedStyle(e).opacity), rand: getComputedStyle(e).borderTopStyle, farbe: getComputedStyle(e).color, grund: getComputedStyle(e).backgroundColor }));
    expect(blass.rand, 'gesperrte Stufe: gestrichelter Rand').toBe('dashed');
    expect(blass.deckkraft, 'gesperrte Stufe: keine Deckkraft (R10)').toBe(1);
    expect(await kontrastIn(seite, blass.farbe, blass.grund), 'gesperrte Stufe: leisere Farbe lesbar').toBeGreaterThanOrEqual(4.5);
    if ((await seite.locator('#erw-stufe-wahl [role=radio]:not(:disabled)').count()) > 0) {
      expect(await seite.locator('#erw-stufe-wahl [role=radio]:not(:disabled)').first().evaluate((e) => getComputedStyle(e).borderTopStyle), 'eine freie Stufe hat keinen gestrichelten Rand').not.toBe('dashed');
    }
    // N3: "I understand" der Warnkarte gibt den Fokus an die Blitzwort-Auswahl.
    await reiter(seite, NAME_KONTROLLE);
    await seite.evaluate(() => (globalThis as any).chrome.storage.local.remove(['quizWarnungGesehen', 'spiraleWarnungGesehen']));
    await expect(seite.locator('#kon-warnung')).toBeVisible();
    await seite.locator('#kon-warnung-ok').click();
    await expect(seite.locator('#kon-warnung')).toBeHidden();
    await expect(seite.locator('#kon-blitz')).toBeFocused();
    // N10: bei 360 px sind die Regler mindestens 44 px hoch.
    await seite.setViewportSize({ width: 360, height: 800 });
    const regler: number[] = [];
    for (const name of REITER_NAMEN) {
      await reiter(seite, name);
      regler.push(...(await seite.evaluate(() => [...document.querySelectorAll('input[type="range"]')].filter((e) => (e as HTMLElement).offsetParent).map((e) => Math.round(e.getBoundingClientRect().height)))));
    }
    for (const h of regler) expect(h).toBeGreaterThanOrEqual(44);
    // N12: "Redo the interview" laeuft im selben Tab.
    const tabsVorher = context.pages().length;
    await seite.locator('#interview-neu').click();
    await expect(seite).toHaveURL(/willkommen\.html#interview$/);
    expect(context.pages().length).toBe(tabsVorher);
    console.log(`einstellungen-s12: Runde 3 Leiste 1280 px ${hoehe} px hoch, ${zeilen.zeilen} Reiter-Zeilen, ${regler.length} Regler bei 360 px >= 44 px, Rand der gesperrten Stufe ${blass.rand}`);
  } finally {
    await seite.close();
  }
});
