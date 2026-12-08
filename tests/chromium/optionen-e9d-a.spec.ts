// Chromium: Etappe 9 E9d (Strom A), die Einstellungsseite in ihrer neuen Gestalt (Startseite mit Zustand, Demo C1). Neue Faelle E1 bis E17, geschrieben gegen den Quelltext
// (entrypoints/options/index.html, uebersicht.ts, uebersicht-texte.ts, mia.ts, reiter.ts, grund.ts, pack-feld.ts, notiz-schalter.ts, schau-anker.ts, vorschau-platz.ts,
// src/oberflaeche/presets-ansicht.ts). Texte und Namen kommen ueber die exportierten Konstanten, nie als zweites Literal.
// Ein Pack steht als Kurzfassung in storage.local (wie reiter.spec.ts) und wird NACH dem Laden der Seite geschrieben, weil der Abgleich beim Laden eine blosse Kurzfassung loescht.
// E1 Aufbau, E2 Anker, E3 Zustandsliste, E4 voller Griff, E5 vierzehn Schalter, E6 Videos, E7 ein Kopf, E8 bis E14 Demo ohne Pack, E15 Mia, E16 Handy, E17 Dunkel, E26 Fokusring im Tab-Gang, E27 Kontrast hell vollstaendig.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STANDARD, vervollstaendige } from '../../src/einstellungen';
import { ROSE_DUNKEL, ROSE_HELL } from '../../src/oberflaeche/design/werte';
import { GRIFF_VOLL_SATZ } from '../../src/oberflaeche/abdeckung';
import { PACK_STILE_TEXTE, SCHAU_TEXTE } from '../../src/oberflaeche/bedienung-texte';
import {
  FEHLER_SPEICHERN,
  HINWEIS_WAHL_BLEIBT,
  HINWEIS_WORT_OHNE_PACK,
  NAME_ABDECKUNG,
  NAME_KONTROLLE,
  NAME_PACK,
  NAME_STIL,
  NAME_UEBER,
  NAME_UEBERSICHT,
  NAME_WO,
  NAME_LEDGER,
  VIDEO_WAHL_GANZ,
  VIDEO_WAHL_ZONEN,
  stimmungsWort,
} from '../../src/oberflaeche/gemeinsam';
import { FREISCHALTUNGEN, kurzAusRoh, type PackKurz } from '../../src/pack/vertrag';
import { PACK_NOTIZ_SCHLUESSEL, nachAbstellen, nachEinschalten } from '../../src/pack-notiz/logik';
import { presetDef } from '../../src/preset-def';
import { CUSTOM_ID, CUSTOM_STANDARD, FREI_OHNE_PACK, PRESET_IDS } from '../../src/presets';
import { packGruppenOhnePack } from '../../src/oberflaeche/preset-texte';
import { LEDGER_SCHLUESSEL } from '../../src/ledger/vertrag';
import { STEIGERUNG_SCHLUESSEL, MAX_STUFE } from '../../src/steigerung';
import { REITER } from '../../entrypoints/options/reiter-daten';
import { PACK_FELD_TEXTE, NOTIZ_SCHALTER_TEXTE, SCHAU_KAUF_TEXTE, UMSCHALTER_TEXTE } from '../../entrypoints/options/demo-texte';
import { PAUSE_KNOPF_AN, PAUSE_KNOPF_AUS, UEBERSICHT_TEXTE, ledgerZahlen, uebersichtWerte } from '../../entrypoints/options/uebersicht-texte';
import { reiter, type ReiterName } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');

let profil = '';
let context: BrowserContext;
let id = '';

const optionsUrl = (anker = '') => `chrome-extension://${id}/options.html${anker}`;
const lies = (seite: Page, k: string | null) =>
  seite.evaluate(async (k) => (await (globalThis as any).chrome.storage.local.get(k)) as Record<string, any>, k);
const schreibe = (seite: Page, o: Record<string, unknown>) => seite.evaluate((o) => (globalThis as any).chrome.storage.local.set(o), o);
const entferne = (seite: Page, k: string[]) => seite.evaluate((k) => (globalThis as any).chrome.storage.local.remove(k), k);
const einst = async (seite: Page) => (await lies(seite, 'einstellungen')).einstellungen;
const EINSTIEG_FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 };
const packMit = (freischaltungen: readonly string[]) => ({ id: 't', version: '1.0.0', titel: 'T', freischaltungen: [...freischaltungen], bilder: 7, groesse: 1, importiert: 1 });
const ALLE = FREISCHALTUNGEN;
const SCHLUESSEL_RESET = ['pack', 'einstellungen', 'einstieg', 'quizWarnungGesehen', 'spiraleWarnungGesehen', PACK_NOTIZ_SCHLUESSEL, STEIGERUNG_SCHLUESSEL, 'einrichtenFuer'];
const NAMEN = REITER.map((r) => r.name);

test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-optionen-e9d-a-'));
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

interface SeitenWunsch {
  vorher?: Record<string, unknown>; // Speicher vor dem Laden (zusaetzlich zum fertigen Einstieg)
  pack?: readonly string[] | null; // Freischaltungen eines Packs, das NACH dem Laden gesetzt wird
  breite?: number;
  hoehe?: number;
  anker?: string;
  dunkel?: boolean;
}

// Neue Seite mit gesetztem Speicher. Ein Pack kommt erst nach dem Laden (Kurzfassung), die Seite zeigt es, sobald `#erwachsen` nicht mehr zugeklappt ist.
async function frischeSeite(w: SeitenWunsch = {}): Promise<Page> {
  const seite = await context.newPage();
  await seite.setViewportSize({ width: w.breite ?? 1280, height: w.hoehe ?? 800 });
  if (w.dunkel) await seite.emulateMedia({ colorScheme: 'dark' });
  await seite.goto(optionsUrl());
  await entferne(seite, SCHLUESSEL_RESET);
  await schreibe(seite, { einstieg: EINSTIEG_FERTIG, ...(w.vorher ?? {}) });
  // Mit Anker ueber eine leere Seite: sonst waere der Wechsel nur ein hashchange auf der offenen Seite und das Neuladen danach kaeme ohne einen Anker,
  // den die Seite beim Lesen ersetzt (#schau-<kennung> wird zum Anker von Look). So ist es wirklich "beim Laden".
  if (w.anker) {
    await seite.goto('about:blank');
    await seite.goto(optionsUrl(w.anker));
  } else {
    await seite.goto(optionsUrl(''));
    await seite.reload();
  }
  await expect(seite.locator('#pack-status')).not.toHaveText('');
  await seite.waitForFunction(() => document.body.getAttribute('data-veil-ordnung') === 'bereit');
  if (w.pack) await setzePack(seite, w.pack);
  return seite;
}

async function setzePack(seite: Page, freischaltungen: readonly string[]): Promise<void> {
  await schreibe(seite, { pack: packMit(freischaltungen) });
  await expect(seite.locator('#erwachsen')).toHaveAttribute('data-zu', '0');
}
async function entfernePack(seite: Page): Promise<void> {
  await entferne(seite, ['pack']);
  await expect(seite.locator('#erwachsen')).toHaveAttribute('data-zu', '1');
}

const gewaehlt = (seite: Page) => seite.evaluate(() => [...document.querySelectorAll('[role=tab][aria-selected=true]')].map((t) => t.textContent));
const packKurz = (freischaltungen: readonly string[]): PackKurz => kurzAusRoh(packMit(freischaltungen))!;
// Alles im Speicher ausser dem, was der Hintergrund von selbst fuehrt (wie in den anderen Dateien).
const HINTERGRUND_SCHLUESSEL = ['ledger', 'ledgerMinute', 'steigerung', 'gesichterStand', 'besuchZeitplan', 'besuchZuletzt', 'meldungStand', 'blitzZeitplan'];
const speicherAlles = async (seite: Page) => {
  const a = (await lies(seite, null)) as Record<string, unknown>;
  for (const k of HINTERGRUND_SCHLUESSEL) delete a[k];
  return a;
};
// Die Namen der Karten stehen im Katalog, nicht in diesem Test (Stil von jetzt wie die Karte ihn nennt).
const stilName = (kennung: string) => presetDef({ preset: kennung }, null).gewaehlt.name;

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E1 bis E2: Aufbau und Anker
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

test('E1: ohne Anker ist Overview gewaehlt, acht Reiter in der Reihenfolge von REITER, je Reiter genau ein sichtbares Panel mit h1.titel gleich dem Namen', async () => {
  const seite = await frischeSeite();
  try {
    await expect(seite.locator('[role=tablist] [role=tab]')).toHaveText(NAMEN);
    expect(NAMEN.length).toBe(8);
    expect(await gewaehlt(seite)).toEqual([NAME_UEBERSICHT]);
    for (const r of REITER) {
      await reiter(seite, r.name);
      await expect(seite.locator('[role=tabpanel]:not([hidden])'), `${r.name}: genau ein Panel offen`).toHaveCount(1);
      await expect(seite.locator(`#panel-${r.id}`)).toBeVisible();
      await expect(seite.locator(`#panel-${r.id}`)).toHaveAttribute('aria-labelledby', `reiter-${r.id}`);
      await expect(seite.locator('h1.titel:visible'), `${r.name}: ein sichtbarer Titel`).toHaveCount(1);
      await expect(seite.locator(`#panel-${r.id} h1.titel`)).toHaveText(r.name);
    }
    // Der Titel der Seite im Kopf ist keine Ueberschrift mehr (die Marke), und nur ein Kopf klebt.
    await expect(seite.locator('header h1')).toHaveCount(0);
    await expect(seite.locator('#leiste')).toHaveCount(1);
  } finally {
    await seite.close();
  }
});

// Vertrag 2.1: jeder Anker und der Bereich, dessen Panel sein Element enthaelt.
const ANKER: [string, (typeof REITER)[number]['id']][] = [
  ['neu', 'pack'],
  ['stand', 'pack'],
  ['abschnitt-stil', 'stil'],
  ['kontrolle', 'extras'],
  ['ledger', 'ledger'],
  ['ueber', 'ueber'],
  ['erwachsen', 'erwachsen'],
  ['ton', 'extras'],
  ['covering', 'zonen'],
  ['abschnitt-zonen', 'zonen'],
  ['abschnitt-stimmung', 'zonen'],
  ['abschnitt-ausnahmen', 'erwachsen'],
  ['abschnitt-interview', 'ueber'],
];
const nameVon = (reiterId: string) => REITER.find((r) => r.id === reiterId)!.name;

// Das Ziel liegt im Blick und nicht unter dem klebenden Kopf (seine Oberkante liegt nicht oberhalb der Unterkante von #leiste).
async function pruefeZiel(seite: Page, anker: string, text: string) {
  await expect(seite.locator(`#${anker}`), `${text}: Ziel sichtbar`).toBeVisible();
  await expect(seite.locator(`#${anker}`), `${text}: Ziel im Blick`).toBeInViewport();
  await expect
    .poll(
      () =>
        seite.evaluate((a) => {
          const kopf = document.getElementById('leiste')!.getBoundingClientRect();
          const ziel = document.getElementById(a)!.getBoundingClientRect();
          return Math.round(ziel.top - kopf.bottom);
        }, anker),
      { message: `${text}: Ziel nicht unter dem klebenden Kopf` },
    )
    .toBeGreaterThanOrEqual(-1);
}

test('E2: jeder alte Anker oeffnet beim Laden und beim Wechsel das Panel seines Elements, das Element ist im Blick und nicht unter dem klebenden Kopf', async () => {
  for (const [anker, bereich] of ANKER) {
    const seite = await frischeSeite({ anker: `#${anker}` });
    try {
      expect(await gewaehlt(seite), `Bereich fuer #${anker}`).toEqual([nameVon(bereich)]);
      await expect(seite.locator(`#${anker}`).locator('xpath=ancestor-or-self::*[@role="tabpanel"]')).toHaveAttribute('id', `panel-${bereich}`);
      await pruefeZiel(seite, anker, `#${anker} beim Laden`);
    } finally {
      await seite.close();
    }
  }
  // Wechsel der Adresse bei offener Seite
  const seite = await frischeSeite();
  try {
    for (const [anker, bereich] of ANKER) {
      await seite.evaluate((a) => (location.hash = `#${a}`), anker);
      await expect.poll(() => gewaehlt(seite), { message: `Wechsel auf #${anker}` }).toEqual([nameVon(bereich)]);
      await pruefeZiel(seite, anker, `#${anker} beim Wechsel`);
    }
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E3: Zustandsliste der Uebersicht
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

// Die Zeilen der Liste folgen dem, was im Speicher steht: die reine Rechnung der Uebersicht, auf den gespeicherten Stand und das Pack angewendet.
async function pruefeListe(seite: Page, pack: PackKurz | null, text: string) {
  const soll = uebersichtWerte(vervollstaendige(await einst(seite)), pack);
  await expect(seite.locator('#stand-liste [data-zeile]'), `${text}: Zahl der Zeilen`).toHaveCount(soll.length);
  for (const [i, z] of soll.entries()) {
    const zeile = seite.locator('#stand-liste [data-zeile]').nth(i);
    await expect(zeile, `${text}: Zeile ${i}`).toHaveAttribute('data-zeile', z.id);
    await expect(zeile.locator('.stand-was'), `${text}: ${z.id} Was`).toContainText(z.was);
    if (z.teil) await expect(zeile.locator('.stand-teil'), `${text}: ${z.id} Teil`).toHaveText(z.teil);
    await expect(zeile.locator('.haupt'), `${text}: ${z.id} Wert`).toHaveText(z.wert);
    if (z.neben === null) await expect(zeile.locator('.neben'), `${text}: ${z.id} kein zweiter Wert`).toBeHidden();
    else await expect(zeile.locator('.neben'), `${text}: ${z.id} zweiter Wert`).toHaveText(z.neben);
    await expect(zeile.locator('button.weiter'), `${text}: ${z.id} Knopf`).toHaveAttribute('aria-label', UEBERSICHT_TEXTE.aendernLabel(z.was));
    await expect(zeile.locator('button.weiter .weiter-wort')).toHaveText(UEBERSICHT_TEXTE.aendern);
  }
}

test('E3: die Zustandsliste folgt dem Speicher (Stil, Stimmung, Ausnahme, Calm mode, Pack), "Change" oeffnet den richtigen Bereich, die Uebersicht schreibt nichts', async () => {
  // Zuerst: Laden und Ansehen schreiben nichts.
  const roh = { schwelle: 0.13 };
  const seite = await frischeSeite({ vorher: { einstellungen: roh } });
  try {
    await expect(seite.locator('#stand-liste')).toHaveAttribute('role', 'list');
    await expect(seite.locator('#stand-liste')).toHaveAttribute('aria-label', UEBERSICHT_TEXTE.listeLabel);
    await pruefeListe(seite, null, 'Ausgangsstand');
    expect(await einst(seite), 'Laden und Ansehen der Uebersicht schreiben nichts').toEqual(roh);
    // ohne Pack gibt es keine Zeile "Mia Pack" (dort steht das Feld), die fuenf Zeilen in dieser Reihenfolge
    await expect(seite.locator('#stand-liste [data-zeile]')).toHaveCount(5);
    await expect(seite.locator('[data-zeile="pack"]')).toHaveCount(0);

    // Stil wechseln: der Name steht in der Zeile Look
    await reiter(seite, NAME_STIL);
    await seite.locator('label.preset-karte:has(#preset-blur)').click();
    await expect.poll(async () => (await einst(seite)).preset).toBe('blur');
    await reiter(seite, NAME_UEBERSICHT);
    await expect(seite.locator('[data-zeile="stil"] .haupt')).toHaveText(stilName('blur'));
    await pruefeListe(seite, null, 'nach Stilwechsel');

    // Stimmung (von aussen geschrieben: die Liste folgt)
    await schreibe(seite, { einstellungen: { ...(await einst(seite)), schwelle: 0.22 } });
    await expect(seite.locator('[data-zeile="streng"] .haupt')).toHaveText(stimmungsWort(0.22));
    await pruefeListe(seite, null, 'nach Stimmung');

    // Ausnahme dazu: ueber das Feld im Bereich Where I watch
    await reiter(seite, NAME_WO);
    await seite.fill('#ausnahme-feld', 'example.com');
    await seite.click('#ausnahme-add');
    await expect.poll(async () => (await einst(seite)).ausnahmen).toEqual(['example.com']);
    await reiter(seite, NAME_UEBERSICHT);
    await expect(seite.locator('[data-zeile="wo"] .haupt')).toHaveText(UEBERSICHT_TEXTE.seitenLassen(1));
    await pruefeListe(seite, null, 'nach Ausnahme');

    // Calm mode
    await reiter(seite, NAME_KONTROLLE);
    await seite.locator('#ruhig').click();
    await expect.poll(async () => (await einst(seite)).ruhig).toBe(true);
    await reiter(seite, NAME_UEBERSICHT);
    await expect(seite.locator('[data-zeile="extras"] .haupt')).toHaveText(UEBERSICHT_TEXTE.calm(true));
    await expect(seite.locator('[data-zeile="extras"] .neben')).toHaveText(UEBERSICHT_TEXTE.extrasBrauchenPack);
    await pruefeListe(seite, null, 'nach Calm mode');

    // "Change" oeffnet den richtigen Bereich und rollt zum Ziel; dabei schreibt nichts
    const vorher = await speicherAlles(seite);
    const soll = uebersichtWerte(vervollstaendige(await einst(seite)), null);
    for (const z of soll) {
      await reiter(seite, NAME_UEBERSICHT);
      await seite.locator(`[data-zeile="${z.id}"] button.weiter`).click();
      await expect(seite.locator(`#reiter-${z.reiter}`), `Change ${z.id}`).toHaveAttribute('aria-selected', 'true');
      await expect(seite.locator(`#panel-${z.reiter}`)).toBeVisible();
      await expect(seite.locator(`#${z.ziel}`), `Change ${z.id}: Ziel ${z.ziel} im Blick`).toBeInViewport();
    }
    // Ledger-Zeile: Zahlen wie der Ledger sie liest, "See all" oeffnet den Ledger
    await reiter(seite, NAME_UEBERSICHT);
    const l = ledgerZahlen((await lies(seite, LEDGER_SCHLUESSEL))[LEDGER_SCHLUESSEL], new Date());
    await expect(seite.locator('#uebersicht-ledger .haupt')).toHaveText(UEBERSICHT_TEXTE.ledgerHeute(l.heute));
    await expect(seite.locator('#uebersicht-ledger .neben')).toHaveText(UEBERSICHT_TEXTE.ledgerGesamt(l.gesamt));
    await seite.locator('#uebersicht-ledger button.weiter').click();
    await expect(seite.locator('#reiter-ledger')).toHaveAttribute('aria-selected', 'true');
    await expect(seite.locator('#panel-ledger h1.titel')).toHaveText(NAME_LEDGER);
    // Alles, was die Seite nicht selbst fuehrt, ist nach dem Rundgang gleich
    expect(await speicherAlles(seite), 'der Rundgang ueber "Change" schreibt nichts').toEqual(vorher);

    // Mit Pack: die Zeile "Mia Pack" und die Zahl der Extras
    await reiter(seite, NAME_UEBERSICHT);
    await setzePack(seite, ALLE);
    await pruefeListe(seite, packKurz(ALLE), 'mit Pack');
    await expect(seite.locator('#stand-liste [data-zeile]')).toHaveCount(6);
    await expect(seite.locator('[data-zeile="pack"] .haupt')).toHaveText(UEBERSICHT_TEXTE.packDa);
    await expect(seite.locator('[data-zeile="pack"] .neben')).toHaveText(UEBERSICHT_TEXTE.packNurHier);
    await seite.locator('[data-zeile="pack"] button.weiter').click();
    await expect(seite.locator('#reiter-pack')).toHaveAttribute('aria-selected', 'true');
    await expect(seite.locator('#stand')).toBeInViewport();
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E4: F2, Mias Satz zum vollen Griff
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

// Stand der Steigerung auf Stufe `stufe`, gerade erst erreicht (der Abbau rechnet ab `abbauAb`; eine Stufe geht erst nach zwoelf Stunden).
const steigerungsStand = (stufe: number) => ({ version: 1, stufe, minutenSeitAnstieg: 0, naechsterAnstiegNach: 15, abbauAb: Date.now(), letzteMinute: -1, pauseSeit: null });

// Schreibt `aenderung` und wartet auf ein sicheres Zeichen, dass die Seite den neuen Stand verarbeitet hat: im selben Schreibzug wechselt der Schalter Calm mode (`#ruhig`),
// sein aria-checked folgt erst, wenn die Seite das Speicherereignis gelesen und gezeichnet hat. Erst danach darf eine negative Pruefung (toBeHidden) gelten.
async function schreibeVerarbeitet(seite: Page, aenderung: Record<string, unknown>): Promise<void> {
  const vorher = (await seite.locator('#ruhig').getAttribute('aria-checked')) === 'true';
  const rest = (await einst(seite)) ?? {};
  await schreibe(seite, { ...aenderung, einstellungen: { ...rest, ruhig: !vorher } });
  await expect(seite.locator('#ruhig'), 'die Seite hat den neuen Stand verarbeitet').toHaveAttribute('aria-checked', String(!vorher));
}

test('E4: #griff-voll ist ohne Steigerung verborgen, zeigt auf der hoechsten Stufe GRIFF_VOLL_SATZ und ist bei Pause wieder verborgen', async () => {
  const seite = await frischeSeite();
  const satz = seite.locator('#griff-voll');
  try {
    await expect(satz).toHaveAttribute('role', 'status');
    await expect(satz, 'ohne alles verborgen').toBeHidden();
    // Stufe 4, aber ohne Pack: kein Griff, kein Satz
    await schreibeVerarbeitet(seite, { [STEIGERUNG_SCHLUESSEL]: steigerungsStand(MAX_STUFE) });
    await expect(satz, 'Stufe 4 ohne Pack').toBeHidden();
    // Pack mit der Freischaltung der Steigerung: Stufe 3 reicht nicht, Stufe 4 zeigt den Satz
    await setzePack(seite, ['zensur:steigerung']);
    await schreibeVerarbeitet(seite, { [STEIGERUNG_SCHLUESSEL]: steigerungsStand(MAX_STUFE - 1) });
    await expect(satz, 'Stufe 3').toBeHidden();
    await schreibe(seite, { [STEIGERUNG_SCHLUESSEL]: steigerungsStand(MAX_STUFE) });
    await expect(satz, 'Stufe 4 mit Pack').toBeVisible();
    await expect(satz).toHaveText(GRIFF_VOLL_SATZ);
    // ein Pack ohne die Freischaltung der Steigerung: kein Satz
    await setzePack(seite, ['stil:mia-patch']);
    await expect(satz, 'Pack ohne zensur:steigerung').toBeHidden();
    await setzePack(seite, ['zensur:steigerung']);
    await expect(satz).toBeVisible();
    // Pause: der Satz verschwindet, nach dem Zurueck steht er wieder da
    await seite.locator('#pause').click();
    await expect.poll(async () => (await einst(seite))?.pause).toBe(true);
    await expect(satz, 'bei Pause verborgen').toBeHidden();
    await seite.locator('#pause').click();
    await expect.poll(async () => (await einst(seite))?.pause).toBe(false);
    await expect(satz, 'nach der Pause wieder da').toBeVisible();
    await expect(satz).toHaveText(GRIFF_VOLL_SATZ);
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E5: die Schalter
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

interface SchalterFall {
  id: string;
  bereich: ReiterName; // Name des Bereichs, in dem der Schalter steht
  wert: (e: ReturnType<typeof vervollstaendige>, rest: Record<string, any>) => boolean;
}
// Vierzehn Schalter: die zehn der Seite aus index.html, ton-an, die zwei des Einrichtens (nach einem Pack-Stand ohne echten Import erreichbar, weil der Block aus dem
// Kurzstand des Packs gezeichnet wird) und der Schalter fuer Mias Notiz (P5).
const SCHALTER: SchalterFall[] = [
  { id: 'augenbalken', bereich: NAME_STIL, wert: (e) => e.augenbalken },
  { id: 'strict', bereich: NAME_ABDECKUNG, wert: (e) => e.strict },
  { id: 'erw-ersatz', bereich: NAME_WO, wert: (e) => e.erwachsen.komplettErsatz },
  { id: 'erw-inhalt', bereich: NAME_WO, wert: (e) => e.erwachsen.erkennenAmInhalt },
  { id: 'ruhig', bereich: NAME_KONTROLLE, wert: (e) => e.ruhig },
  { id: 'kon-werbung', bereich: NAME_KONTROLLE, wert: (e) => e.kontrolle.werbung },
  { id: 'kon-leerlauf', bereich: NAME_KONTROLLE, wert: (e) => e.kontrolle.leerlauf },
  { id: 'kon-tabtitel', bereich: NAME_KONTROLLE, wert: (e) => e.kontrolle.tabtitel },
  { id: 'kon-meldungen', bereich: NAME_KONTROLLE, wert: (e) => e.kontrolle.meldungen },
  { id: 'kon-besuche', bereich: NAME_KONTROLLE, wert: (e) => e.kontrolle.besuche },
  { id: 'ton-an', bereich: NAME_KONTROLLE, wert: (e) => e.ton.an },
  { id: 'einrichten-erw-an', bereich: NAME_PACK, wert: (e) => e.erwachsen.an },
  { id: 'einrichten-leerlauf', bereich: NAME_PACK, wert: (e) => e.kontrolle.leerlauf },
  { id: 'notiz-schalter', bereich: NAME_UEBER, wert: (_e, rest) => !(rest[PACK_NOTIZ_SCHLUESSEL]?.aus ?? false) },
];

test('E5: alle vierzehn Schalter sind button[role=switch] mit aria-checked, per Leertaste umstellbar, der Speicher folgt, mindestens 44 Pixel hoch', async () => {
  expect(SCHALTER.length).toBe(14);
  const seite = await frischeSeite({ pack: ALLE });
  const stand = async () => {
    const a = await lies(seite, null);
    return { e: vervollstaendige(a.einstellungen), rest: a };
  };
  try {
    for (const s of SCHALTER) {
      await reiter(seite, s.bereich);
      const knopf = seite.locator(`#${s.id}`);
      await expect(knopf, `${s.id} ist ein Schalter`).toHaveCount(1);
      await expect(knopf).toHaveAttribute('role', 'switch');
      expect(await knopf.evaluate((e) => e.tagName), `${s.id}: button`).toBe('BUTTON');
      await expect(knopf).toBeVisible();
      const vorher = await stand();
      const an = s.wert(vorher.e, vorher.rest);
      await expect(knopf, `${s.id}: aria-checked zeigt den Speicher`).toHaveAttribute('aria-checked', String(an));
      const kasten = await knopf.boundingBox();
      expect(kasten!.height, `${s.id}: mindestens 44 Pixel hoch`).toBeGreaterThanOrEqual(43.5);
      await expect(knopf).not.toHaveAttribute('aria-disabled', 'true');
      // Leertaste stellt um, der Speicher folgt
      await knopf.focus();
      await seite.keyboard.press('Space');
      await expect(knopf, `${s.id}: aria-checked nach Leertaste`).toHaveAttribute('aria-checked', String(!an));
      await expect
        .poll(async () => {
          const n = await stand();
          return s.wert(n.e, n.rest);
        }, { message: `${s.id}: der Speicher folgt der Leertaste` })
        .toBe(!an);
      // und zurueck
      await seite.keyboard.press('Space');
      await expect(knopf, `${s.id}: aria-checked nach der zweiten Leertaste`).toHaveAttribute('aria-checked', String(an));
      await expect
        .poll(async () => {
          const n = await stand();
          return s.wert(n.e, n.rest);
        }, { message: `${s.id}: der Speicher folgt zurueck` })
        .toBe(an);
    }
    // kein altes Kontrollkaestchen mehr
    await expect(seite.locator('label.schalter, input[type=checkbox][role=switch], span.regler')).toHaveCount(0);
  } finally {
    await seite.close();
  }
});

test('E5: gesperrt (erw-ersatz bei erwachsen.an aus) hat aria-disabled, bleibt mit Tab erreichbar, ein Druck aendert den Speicher nicht', async () => {
  const aus = { erwachsen: { stufe: 'hot', an: false, komplettErsatz: false, erkennenAmInhalt: true, eigeneSeiten: [] } };
  const seite = await frischeSeite({ vorher: { einstellungen: aus }, pack: ALLE });
  try {
    await reiter(seite, NAME_WO);
    const ersatz = seite.locator('#erw-ersatz');
    await expect(ersatz).toHaveAttribute('aria-disabled', 'true');
    const vorher = await speicherAlles(seite);
    await ersatz.click({ force: true });
    await ersatz.focus();
    await expect(ersatz, 'bleibt mit Tab erreichbar').toBeFocused();
    await seite.keyboard.press('Space');
    await seite.waitForTimeout(200);
    await expect(ersatz).toHaveAttribute('aria-checked', 'false');
    expect(await speicherAlles(seite), 'ein Druck auf den gesperrten Schalter aendert nichts').toEqual(vorher);
    // der andere Schalter der Gruppe ist nicht gesperrt
    await expect(seite.locator('#erw-inhalt')).not.toHaveAttribute('aria-disabled', 'true');
    // Adult sites an (Schalter des Einrichtens): die Sperre faellt
    await reiter(seite, NAME_PACK);
    await seite.locator('#einrichten-erw-an').click();
    await expect.poll(async () => (await einst(seite)).erwachsen.an).toBe(true);
    await reiter(seite, NAME_WO);
    await expect(ersatz).not.toHaveAttribute('aria-disabled', 'true');
    // und umgekehrt: aus, wieder gesperrt
    await reiter(seite, NAME_PACK);
    await seite.locator('#einrichten-erw-an').click();
    await expect.poll(async () => (await einst(seite)).erwachsen.an).toBe(false);
    await reiter(seite, NAME_WO);
    await expect(ersatz).toHaveAttribute('aria-disabled', 'true');
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E6: Videos
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

test('E6: select#video-zonen zeigt den Speicher, der Wechsel schreibt video', async () => {
  const seite = await frischeSeite();
  try {
    await reiter(seite, NAME_STIL);
    const wahl = seite.locator('select#video-zonen');
    await expect(wahl).toHaveCount(1);
    await expect(wahl.locator('option')).toHaveText([VIDEO_WAHL_ZONEN, VIDEO_WAHL_GANZ]);
    await expect(wahl.locator('option')).toHaveCount(2);
    expect(await wahl.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).toEqual(['zonen', 'ganz']);
    await expect(wahl).toHaveValue(STANDARD.video);
    await wahl.selectOption('ganz');
    await expect.poll(async () => (await einst(seite)).video).toBe('ganz');
    await wahl.selectOption('zonen');
    await expect.poll(async () => (await einst(seite)).video).toBe('zonen');
    // von aussen geschrieben: die Auswahl folgt
    await schreibe(seite, { einstellungen: { ...(await einst(seite)), video: 'ganz' } });
    await expect(wahl).toHaveValue('ganz');
    await expect(seite.locator('#video-zeile input[type=checkbox], #video-zeile input[type=radio]')).toHaveCount(0);
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E7: ein Kopf
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

test('E7: #pause bleibt nach dem Rollen ans Seitenende im Blick und pausiert, #pause-leiste gibt es nicht, #speicher-meldung ist in jedem Bereich im Blick', async () => {
  const seite = await frischeSeite();
  try {
    await expect(seite.locator('#pause-leiste')).toHaveCount(0);
    await expect(seite.locator('#pause')).toHaveCount(1);
    for (const name of NAMEN) {
      await reiter(seite, name);
      await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await seite.waitForTimeout(250);
      const knopf = seite.locator('#pause');
      await expect(knopf, `Pause in ${name} im Blick`).toBeInViewport({ ratio: 1 });
      // nichts liegt darueber: der Punkt in der Mitte gehoert zum Knopf
      expect(
        await knopf.evaluate((e) => {
          const r = e.getBoundingClientRect();
          const oben = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !!oben && e.contains(oben);
        }),
        `Pause in ${name}: nicht verdeckt`,
      ).toBe(true);
      await expect(knopf).toHaveText(PAUSE_KNOPF_AUS);
      await knopf.click();
      await expect.poll(async () => (await einst(seite))?.pause, { message: `pausiert in ${name}` }).toBe(true);
      await expect(knopf).toHaveText(PAUSE_KNOPF_AN);
      await expect(knopf).toHaveAttribute('aria-pressed', 'true');
      await knopf.click();
      await expect.poll(async () => (await einst(seite))?.pause, { message: `zurueck in ${name}` }).toBe(false);
      await expect(knopf).toHaveText(PAUSE_KNOPF_AUS);
    }
    // Fehlersatz: Speichern scheitern lassen, im Bereich What I cover bedienen, in jedem Bereich steht der Satz im Blick (auch am Seitenende)
    await seite.evaluate(() => {
      const sl = (globalThis as any).chrome.storage.local;
      sl.__echtSet ??= sl.set.bind(sl);
      sl.set = (o: Record<string, unknown>) => ('einstellungen' in o ? Promise.reject(new Error('Test: Speichern scheitert')) : sl.__echtSet(o));
    });
    await reiter(seite, NAME_ABDECKUNG);
    await seite.locator('#strict').click();
    await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
    for (const name of NAMEN) {
      await reiter(seite, name);
      await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await seite.waitForTimeout(150);
      await expect(seite.locator('#speicher-meldung'), `Fehlersatz in ${name}`).toBeVisible();
      await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
      await expect(seite.locator('#speicher-meldung'), `Fehlersatz in ${name} im Blick`).toBeInViewport({ ratio: 1 });
    }
    // Ein Element, das im verborgenen Bereich speichert: der Satz steht im Kopf, auch wenn man gerade woanders ist
    await seite.evaluate(() => {
      const m = document.getElementById('speicher-meldung')!;
      m.textContent = '';
      m.hidden = true;
    });
    await reiter(seite, NAME_LEDGER);
    await seite.evaluate(() => document.getElementById('kon-leerlauf')!.click());
    await expect(seite.locator('#panel-extras')).toBeHidden();
    await expect(seite.locator('#speicher-meldung')).toBeVisible();
    await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
    await expect(seite.locator('#speicher-meldung')).toBeInViewport({ ratio: 1 });
    await seite.evaluate(() => ((globalThis as any).chrome.storage.local.set = (globalThis as any).chrome.storage.local.__echtSet));
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E8 bis E14: Demo ohne Pack
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

const BREIT = { breite: 1400, hoehe: 1500 };
const karte = (s: Page, k: string) => s.locator(`label.preset-karte:has(#preset-${k})`);
const schauKarte = (s: Page, k: string) => s.locator(`.preset-huelle:has(#preset-${k}) .preset-schau`);
const GESPERRT_OHNE_PACK = [...PRESET_IDS].filter((k) => !(FREI_OHNE_PACK as readonly string[]).includes(k)); // neun, dazu Custom

test('E8 (P2): ohne Pack drei freie Karten, die Gruppe "Needs the Mia Pack" mit zehn gesperrten Karten je mit Schloss und .preset-schau, mit Pack kein Kasten', async () => {
  const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik' } } });
  try {
    await reiter(seite, NAME_STIL);
    const kasten = seite.locator('#preset-karten .preset-pack-kasten');
    await expect(kasten).toBeVisible();
    await expect(seite.locator('#preset-pack-titel')).toHaveText(PACK_STILE_TEXTE.titel);
    // drei freie Karten, in der Gruppe Classic, alle waehlbar, ohne Schau-Knopf
    const frei = seite.locator('#preset-gruppe-klassisch').locator('xpath=..').locator('input[type=radio]');
    await expect(frei).toHaveCount(3);
    expect(await frei.evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual([...FREI_OHNE_PACK]);
    for (const k of FREI_OHNE_PACK) {
      await expect(seite.locator(`#preset-${k}`)).toBeEnabled();
      await expect(schauKarte(seite, k)).toBeHidden();
      await expect(kasten.locator(`#preset-${k}`)).toHaveCount(0);
    }
    // zehn gesperrte Karten im Kasten (neun Stile und Custom), jede mit Schloss und Schau-Knopf
    await expect(kasten.locator('input[type=radio]')).toHaveCount(10);
    expect(GESPERRT_OHNE_PACK.length).toBe(9);
    for (const k of [...GESPERRT_OHNE_PACK, CUSTOM_ID]) {
      await expect(kasten.locator(`#preset-${k}`), `${k} im Kasten`).toHaveCount(1);
      await expect(seite.locator(`#preset-${k}`), `${k} gesperrt`).toBeDisabled();
      await expect(seite.locator(`.preset-huelle:has(#preset-${k}) .preset-schloss`), `${k} Schloss`).toBeVisible();
      await expect(schauKarte(seite, k), `${k} Schau-Knopf`).toBeVisible();
    }
    // die Untergruppen in der Reihenfolge der Vorlage
    await expect(kasten.locator('.preset-gruppe-pack:visible .preset-gruppe-titel')).toHaveText(packGruppenOhnePack().map((g) => g.name));
    // mit Pack: kein Kasten, die Gruppen wie heute (kein Satz "Needs the Mia Pack")
    await setzePack(seite, ALLE);
    await expect(kasten).toBeHidden();
    await expect(seite.locator('#preset-pack-titel')).toBeHidden();
    await expect(seite.locator('.preset-schau:visible')).toHaveCount(0);
    await entfernePack(seite);
    await expect(kasten, 'ohne Pack wieder da').toBeVisible();
  } finally {
    await seite.close();
  }
});

test('E9 (K1, K2): Klick auf eine gesperrte Karte und auf ihren Schau-Knopf aendert einstellungen nicht, die Schau zeigt Satz mit Stilnamen, den Kaufweg, den Preis und "Back to yours"', async () => {
  const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik' } } });
  const schauSatz = seite.locator('.vorschau-spalte .v-vorschau-schau');
  const kaufen = seite.locator('.vorschau-spalte .v-vorschau-kaufen:visible');
  const preis = seite.locator('.vorschau-spalte .v-vorschau-preis:visible');
  const zurueck = seite.locator('.vorschau-spalte .v-vorschau-zurueck:visible');
  try {
    await reiter(seite, NAME_STIL);
    const vorher = await speicherAlles(seite);
    const k = 'mia-mosaik';
    // Klick auf die gesperrte Karte selbst (auch erzwungen) und Leertaste: nichts wird gewaehlt
    await karte(seite, k).click({ force: true });
    await seite.locator(`#preset-${k}`).click({ force: true });
    await seite.locator(`#preset-${k}`).focus();
    await seite.keyboard.press('Space');
    await seite.waitForTimeout(150);
    expect(await speicherAlles(seite), 'Klick auf die gesperrte Karte').toEqual(vorher);
    await expect(seite.locator(`#preset-${k}`), 'die gesperrte Karte ist nicht gewaehlt').not.toBeChecked();
    await expect(seite.locator('#preset-mosaik'), 'die gespeicherte Wahl bleibt angehakt').toBeChecked();
    // Der Schau-Knopf liegt ueber der ganzen gesperrten Karte (wie seit Runde B): ein Klick auf die Karte ist ein Klick auf die Schau, nie eine Wahl.
    await expect(schauSatz).toBeVisible();
    await zurueck.click();
    await expect(schauSatz).toBeHidden();
    // der Schau-Knopf startet nur die Schau
    await schauKarte(seite, k).click();
    await expect(schauSatz).toBeVisible();
    await expect(schauSatz).toHaveText(SCHAU_TEXTE.satzKarte(stilName('mosaik')));
    await expect(kaufen).toHaveText(SCHAU_KAUF_TEXTE.knopf);
    await expect(preis).toHaveText(SCHAU_KAUF_TEXTE.preis);
    await expect(zurueck).toHaveText(SCHAU_KAUF_TEXTE.zurueck);
    expect(await speicherAlles(seite), 'der Schau-Knopf schreibt nichts').toEqual(vorher);
    // "Get the Mia Pack" oeffnet den Kaufweg (Bereich Mia Pack), ohne etwas zu schreiben
    await kaufen.click();
    await expect(seite.locator('#reiter-pack')).toHaveAttribute('aria-selected', 'true');
    await expect(seite.locator('#neu-titel')).toBeInViewport();
    expect(await speicherAlles(seite), 'der Kaufweg schreibt nichts').toEqual(vorher);
    // zurueck zu Look: "Back to yours" beendet die Schau
    await reiter(seite, NAME_STIL);
    await expect(schauSatz).toBeVisible();
    await zurueck.click();
    await expect(schauSatz).toBeHidden();
    await expect(kaufen).toHaveCount(0);
    await expect(preis).toHaveCount(0);
    expect(await speicherAlles(seite), 'Back to yours schreibt nichts').toEqual(vorher);
    // mit gespeichertem Blur nennt der Satz Blur
    await schreibe(seite, { einstellungen: { ...(await einst(seite)), preset: 'blur' } });
    await schauKarte(seite, 'person-mosaik').click();
    await expect(schauSatz).toHaveText(SCHAU_TEXTE.satzKarte(stilName('blur')));
    await zurueck.click();
    await expect(schauSatz).toBeHidden();
    // die Wahl einer freien Karte beendet die Schau und waehlt wie immer
    await schauKarte(seite, 'person-mosaik').click();
    await expect(schauSatz).toBeVisible();
    await karte(seite, 'mosaik').click();
    await expect.poll(async () => (await einst(seite)).preset).toBe('mosaik');
    await expect(schauSatz).toBeHidden();
  } finally {
    await seite.close();
  }
});

test('E10 (P3): der Umschalter in #vorschau-wahl-ort nur ohne Pack, "With my Pack" startet die Schau, der Stilname beendet sie; das Feld "Mia Pack" nur ohne Pack, mit seinen Wegen', async () => {
  const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik' } } });
  const schauSatz = seite.locator('.vorschau-spalte .v-vorschau-schau');
  try {
    // Umschalter (Lauf 6: im Bereich Look, in dem die Vorschau-Spalte steht)
    await reiter(seite, NAME_STIL);
    const ort = seite.locator('#vorschau-wahl-ort');
    await expect(ort).toBeVisible();
    const knoepfe = ort.locator('.vorschau-wahl[role=group] button');
    await expect(knoepfe).toHaveCount(2);
    await expect(knoepfe.nth(0)).toHaveText(stilName('mosaik'));
    await expect(knoepfe.nth(1)).toHaveText(UMSCHALTER_TEXTE.mitPack);
    await expect(knoepfe.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(knoepfe.nth(1)).toHaveAttribute('aria-pressed', 'false');
    const vorher = await speicherAlles(seite);
    await knoepfe.nth(1).click();
    await expect(knoepfe.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(knoepfe.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(schauSatz).toHaveText(SCHAU_TEXTE.satzKarte(stilName('mosaik')));
    await knoepfe.nth(0).click();
    await expect(schauSatz).toBeHidden();
    await expect(knoepfe.nth(0)).toHaveAttribute('aria-pressed', 'true');
    expect(await speicherAlles(seite), 'der Umschalter schreibt nichts').toEqual(vorher);

    // Feld "Mia Pack" auf der Uebersicht
    await reiter(seite, NAME_UEBERSICHT);
    const feld = seite.locator('#pack-feld-ort .pack-feld');
    await expect(feld).toBeVisible();
    await expect(feld.locator('.pack-feld-titel')).toHaveText(PACK_FELD_TEXTE.titel);
    await expect(feld.locator('.pack-feld-status')).toHaveText(PACK_FELD_TEXTE.status);
    await expect(feld.locator('.pack-feld-preis')).toHaveText(PACK_FELD_TEXTE.preis);
    await expect(feld.locator('.pack-feld-liste li')).toHaveText([...PACK_FELD_TEXTE.liste]);
    await expect(seite.locator('#pack-feld-kaufen')).toHaveText(PACK_FELD_TEXTE.kaufen);
    await expect(seite.locator('#pack-feld-datei')).toHaveText(PACK_FELD_TEXTE.datei);
    await expect(seite.locator('#pack-feld-zeigen')).toHaveText(PACK_FELD_TEXTE.zeigen);
    // "Choose the pack file" fuehrt zu #neu
    await seite.locator('#pack-feld-datei').click();
    await expect(seite.locator('#reiter-pack')).toHaveAttribute('aria-selected', 'true');
    await expect(seite.locator('#neu')).toBeInViewport();
    await expect.poll(() => seite.evaluate(() => document.activeElement?.id)).toBe('neu');
    // "Get the Mia Pack" fuehrt zum Kaufblock
    await reiter(seite, NAME_UEBERSICHT);
    await seite.locator('#pack-feld-kaufen').click();
    await expect(seite.locator('#reiter-pack')).toHaveAttribute('aria-selected', 'true');
    await expect(seite.locator('#neu-titel')).toBeInViewport();
    // "See it with my Pack" oeffnet Look mit der Schau
    await reiter(seite, NAME_UEBERSICHT);
    await seite.locator('#pack-feld-zeigen').click();
    await expect(seite.locator('#reiter-stil')).toHaveAttribute('aria-selected', 'true');
    await expect(schauSatz).toBeVisible();
    await expect(schauSatz).toHaveText(SCHAU_TEXTE.satzKarte(stilName('mosaik')));
    expect(await speicherAlles(seite), 'das Feld schreibt nichts').toEqual(vorher);
    await seite.locator('.vorschau-spalte .v-vorschau-zurueck:visible').click();

    // mit Pack: weder Umschalter noch Feld
    // Lauf 6: das Feld wohnt im Bereich Overview, der Umschalter in der Vorschau-Spalte (Look); jedes in seinem offenen Bereich pruefen, sonst waere "verborgen" leer.
    await setzePack(seite, ALLE);
    await reiter(seite, NAME_UEBERSICHT);
    await expect(seite.locator('#panel-uebersicht'), 'Overview ist offen').toBeVisible();
    await expect(seite.locator('#pack-feld-ort'), 'mit Pack: Feld "Mia Pack" in Overview verborgen').toBeHidden();
    await expect(seite.locator('#pack-feld-ort .pack-feld'), 'mit Pack: kein Feld gebaut').toHaveCount(0);
    await reiter(seite, NAME_STIL);
    await expect(seite.locator('#panel-stil'), 'Look ist offen').toBeVisible();
    await expect(seite.locator('#vorschau-spalte'), 'die Vorschau-Spalte steht in Look').toBeVisible();
    await expect(ort, 'mit Pack: kein Umschalter').toBeHidden();
    await entfernePack(seite);
    await expect(ort, 'ohne Pack wieder da').toBeVisible();
    await reiter(seite, NAME_UEBERSICHT);
    await expect(seite.locator('#panel-uebersicht'), 'Overview ist offen').toBeVisible();
    await expect(seite.locator('#pack-feld-ort'), 'ohne Pack: Feld wieder da').toBeVisible();
    await expect(seite.locator('#pack-feld-ort .pack-feld'), 'ohne Pack: Feld gebaut').toHaveCount(1);
  } finally {
    await seite.close();
  }
});

test('E11 (R6): ein gespeicherter Pack-Stil ohne Pack steht angehakt und gesperrt, mit HINWEIS_WAHL_BLEIBT', async () => {
  for (const k of ['mosaik-wort', 'person-mosaik', 'person-blur', 'mia-wort']) {
    const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: k } } });
    try {
      await reiter(seite, NAME_STIL);
      const satz = seite.locator('#preset-wahl-bleibt');
      if (k === 'mia-wort') {
        // Mia-Stile gelten ohne Pack als Mosaic: die freie Karte steht angehakt, kein Satz
        await expect(seite.locator('#preset-mosaik')).toBeChecked();
        await expect(satz).toBeHidden();
        continue;
      }
      await expect(seite.locator(`#preset-${k}`), `${k} angehakt`).toBeChecked();
      await expect(seite.locator(`#preset-${k}`), `${k} gesperrt`).toBeDisabled();
      await expect(satz).toBeVisible();
      await expect(satz).toHaveText(HINWEIS_WAHL_BLEIBT);
      await expect(seite.locator(`#preset-${k}`)).toHaveAttribute('aria-describedby', 'preset-wahl-bleibt');
      // der Satz steht in der Gruppe der Karte
      expect(await seite.evaluate((kk) => document.getElementById('preset-wahl-bleibt')!.parentElement === document.getElementById(`preset-${kk}`)!.closest('.preset-gruppe'), k)).toBe(true);
      expect((await einst(seite)).preset, 'der Stil bleibt gespeichert').toBe(k);
      // eine freie Karte waehlen: der Satz verschwindet
      await karte(seite, 'blur').click();
      await expect.poll(async () => (await einst(seite)).preset).toBe('blur');
      await expect(satz).toBeHidden();
    } finally {
      await seite.close();
    }
  }
});

test('E12 (P4): Custom-Zeilen ohne Pack nur bei gespeichertem Custom, dann gesperrt mit Satz, und kein Klick schreibt', async () => {
  const mitCustom = { preset: CUSTOM_ID, custom: { ...CUSTOM_STANDARD } };
  const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: mitCustom } });
  try {
    await reiter(seite, NAME_STIL);
    const ort = seite.locator('#preset-custom-ort');
    await expect(ort).toBeVisible();
    await expect(seite.locator('#preset-custom')).toBeChecked();
    await expect(seite.locator('#preset-custom')).toBeDisabled();
    // Festlegung 42 (nimmt 36 zurueck): der Satz R6 steht unter der angehakten Karte Custom (`#preset-wahl-bleibt`, in ihrer Gruppe im Pack-Kasten, Bauplan Abschnitt 5.2) und,
    // wie schon vor dieser Nacht, in der Zeile Face des Baukastens, wenn Face an ist und der Baustein deckt (P4 "gesperrt mit Satz"; demo-karten S4 und W5 pruefen dieselbe Zeile).
    // Sagt die Zeile Face, dass nichts verdeckt wird (Nothing, Bar), weicht dieser Satz dem Satz R6 nie (W5): dann steht R6 nur unter der Karte.
    const pruefeBleibt = async (wo: string, inZeileFace: boolean) => {
      const satz = seite.locator('#preset-wahl-bleibt');
      await expect(satz, `${wo}: Satz sichtbar`).toBeVisible();
      await expect(satz, `${wo}: Satz genau`).toHaveText(HINWEIS_WAHL_BLEIBT);
      expect(
        await seite.evaluate(() => {
          const s = document.getElementById('preset-wahl-bleibt')!;
          const k = document.getElementById('preset-custom')!;
          return { gruppe: s.parentElement === k.closest('.preset-gruppe'), kasten: !!s.closest('.preset-pack-kasten'), beschreibt: (k.getAttribute('aria-describedby') ?? '').split(/\s+/).includes('preset-wahl-bleibt') };
        }),
        `${wo}: Satz in der Gruppe der Karte Custom, im Pack-Kasten, von #preset-custom genannt`,
      ).toEqual({ gruppe: true, kasten: true, beschreibt: true });
      const sichtbar = await seite.evaluate((t) => {
        const treffer = [...document.querySelectorAll<HTMLElement>('#panel-stil *')].filter((e) => e.getClientRects().length > 0 && !e.closest('[hidden]') && [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() === t));
        return treffer.map((e) => e.id || e.tagName.toLowerCase());
      }, HINWEIS_WAHL_BLEIBT);
      if (inZeileFace) {
        await expect(seite.locator('#baukasten-face .v-hinweis'), `${wo}: die Zeile Face traegt den Satz`).toHaveText(HINWEIS_WAHL_BLEIBT);
        expect(sichtbar.length, `${wo}: der Satz steht im Bereich Look genau zweimal sichtbar (Karte und Zeile Face): ${sichtbar.join(', ')}`).toBe(2);
        expect(sichtbar, `${wo}: einer davon ist der Satz unter der Karte`).toContain('preset-wahl-bleibt');
        expect(await seite.evaluate((t) => [...document.querySelectorAll('#baukasten-flaeche *, #baukasten-woerter *')].some((e) => (e.textContent ?? '').trim() === t), HINWEIS_WAHL_BLEIBT), `${wo}: die Zeilen Flaeche und Words tragen den Satz nicht`).toBe(false);
      } else {
        expect(sichtbar, `${wo}: der Satz steht im Bereich Look genau einmal sichtbar`).toEqual(['preset-wahl-bleibt']);
        await expect(ort, `${wo}: die Custom-Zeilen enthalten den Satz nicht`).not.toContainText(HINWEIS_WAHL_BLEIBT);
        await expect(seite.locator('#baukasten-face .v-hinweis'), `${wo}: die Zeile Face sagt, dass Gesichter offen bleiben`).toHaveText('Faces stay open. Face is off in your zones.');
      }
    };
    // erster Zustand: Zone Face aus (Standard): die Zeile Face sagt "Faces stay open", der Satz R6 steht nur unter der Karte
    await pruefeBleibt('Custom Standard', false);
    // zweiter Zustand: freier Gesichts-Baustein (blur, weder Nothing noch Bar) bei Zone Face an: die Zeile Face traegt den Satz R6
    {
      const jetzt = await einst(seite);
      // vollstaendige Zonen mit Face an (ohne gespeicherte `zonen` bliebe Face aus und `faceAnzeige` zeigte 'nothing')
      const zonen = { zonen: { ...STANDARD.zonen, ...(jetzt.zonen ?? {}), face: { ...STANDARD.zonen.face, ...(jetzt.zonen?.face ?? {}), an: true } } };
      await schreibe(seite, { einstellungen: { ...jetzt, ...zonen, preset: CUSTOM_ID, augenbalken: false, custom: { ...CUSTOM_STANDARD, gesicht: 'blur' } } });
      await expect(seite.locator('#baukasten-face .v-bk-knopf[data-id=blur]'), 'Face zeigt blur').toHaveAttribute('aria-checked', 'true');
      await pruefeBleibt('Custom mit Gesicht blur', true);
    }
    for (const zeile of ['baukasten-face', 'baukasten-flaeche']) {
      const knoepfe = seite.locator(`#${zeile} .v-bk-knopf`);
      expect(await knoepfe.count(), `${zeile}: Knoepfe da`).toBeGreaterThan(0);
      expect(await knoepfe.evaluateAll((l) => l.every((k) => (k as HTMLButtonElement).disabled)), `${zeile}: alle gesperrt`).toBe(true);
    }
    await expect(seite.locator('#baukasten-woerter [role=switch]')).toHaveAttribute('aria-disabled', 'true');
    const vorher = await speicherAlles(seite);
    for (const k of await seite.locator('#baukasten-face .v-bk-knopf, #baukasten-flaeche .v-bk-knopf').all()) await k.click({ force: true });
    await seite.locator('#baukasten-woerter [role=switch]').click({ force: true });
    await seite.waitForTimeout(200);
    expect(await speicherAlles(seite), 'Klicks auf gesperrte Zeilen schreiben nichts').toEqual(vorher);
    // mit gespeichertem Mosaic: die Zeilen sind verborgen
    await schreibe(seite, { einstellungen: { ...(await einst(seite)), preset: 'mosaik' } });
    await expect(ort).toBeHidden();
  } finally {
    await seite.close();
  }
});

test('E13 (P5): #notiz-schalter zeigt !packNotiz.aus, Aus schreibt nachAbstellen, An nachEinschalten, ein Speicherfehler wird gesagt', async () => {
  const seite = await frischeSeite();
  try {
    await reiter(seite, NAME_UEBER);
    const schalter = seite.locator('#notiz-schalter');
    await expect(seite.locator('#notiz-schalter-zeile')).toContainText(NOTIZ_SCHALTER_TEXTE.titel);
    await expect(seite.locator('#notiz-schalter-zeile')).toContainText(NOTIZ_SCHALTER_TEXTE.hinweis);
    await expect(schalter).toHaveAttribute('role', 'switch');
    await expect(schalter, 'ohne gespeicherten Stand ist die Notiz an').toHaveAttribute('aria-checked', 'true');
    expect((await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL], 'das Laden der Seite legt nichts an').toBeUndefined();
    expect(await einst(seite), 'das Laden schreibt keine Einstellungen').toBeUndefined();
    // Aus
    await schalter.click();
    await expect(schalter).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => (await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL]).toEqual(nachAbstellen(null));
    const aus = (await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL];
    expect(aus.aus).toBe(true);
    // An
    await schalter.click();
    await expect(schalter).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL]).toEqual(nachEinschalten(aus));
    expect((await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL].aus).toBe(false);
    // ein anderes Fenster (zum Beispiel das Popup) stellt ab: der Schalter folgt ohne Neuladen
    await schreibe(seite, { [PACK_NOTIZ_SCHLUESSEL]: { ...aus, aus: true } });
    await expect(schalter).toHaveAttribute('aria-checked', 'false');
    await schreibe(seite, { [PACK_NOTIZ_SCHLUESSEL]: { ...aus, aus: false } });
    await expect(schalter).toHaveAttribute('aria-checked', 'true');
    // Speicherfehler: der Satz steht im Kopf, der Schalter bleibt auf dem gespeicherten Stand
    await seite.evaluate((k) => {
      const sl = (globalThis as any).chrome.storage.local;
      sl.__echtSet ??= sl.set.bind(sl);
      sl.set = (o: Record<string, unknown>) => (k in o ? Promise.reject(new Error('Test: Speichern scheitert')) : sl.__echtSet(o));
    }, PACK_NOTIZ_SCHLUESSEL);
    await schalter.click();
    await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
    await expect(schalter, 'nach dem Fehler wieder der gespeicherte Stand').toHaveAttribute('aria-checked', 'true');
    expect((await lies(seite, PACK_NOTIZ_SCHLUESSEL))[PACK_NOTIZ_SCHLUESSEL].aus).toBe(false);
    await seite.evaluate(() => ((globalThis as any).chrome.storage.local.set = (globalThis as any).chrome.storage.local.__echtSet));
    // Notiz schreibt nie in die Einstellungen
    expect(await einst(seite)).toBeUndefined();
  } finally {
    await seite.close();
  }
});

test('E14: der Anker #schau-mia-wort oeffnet Look und startet ohne Pack die Schau, mit Pack nur Look; andere Kennungen oeffnen nur Look', async () => {
  const ankerLook = `#${REITER.find((r) => r.id === 'stil')!.anker}`;
  const schauSatz = (s: Page) => s.locator('.vorschau-spalte .v-vorschau-schau');
  // ohne Pack
  let seite = await frischeSeite({ ...BREIT, anker: '#schau-mia-wort', vorher: { einstellungen: { preset: 'mosaik' } } });
  try {
    expect(await gewaehlt(seite)).toEqual([NAME_STIL]);
    await expect(schauSatz(seite)).toBeVisible();
    await expect(schauSatz(seite)).toHaveText(SCHAU_TEXTE.satzKarte(stilName('mosaik')));
    expect(await seite.evaluate(() => location.hash), 'die Adresse zeigt den Anker von Look').toBe(ankerLook);
    expect((await einst(seite)).preset, 'der Anker waehlt nichts').toBe('mosaik');
    // Zurueck fuehrt nicht in eine Schleife: Overview ist der Reiter davor, nicht wieder #schau-mia-wort
    await seite.locator('.vorschau-spalte .v-vorschau-zurueck:visible').click();
    await expect(schauSatz(seite)).toBeHidden();
  } finally {
    await seite.close();
  }
  // ohne Pack, Wechsel der Adresse bei offener Seite
  seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik' } } });
  try {
    for (const k of ['mosaik', 'gibtsnicht', 'sticker']) {
      await reiter(seite, NAME_UEBERSICHT);
      await seite.evaluate((kk) => (location.hash = `#schau-${kk}`), k);
      await expect.poll(() => gewaehlt(seite), { message: `#schau-${k} oeffnet Look` }).toEqual([NAME_STIL]);
      if (k === 'sticker') await expect(schauSatz(seite), '#schau-sticker startet die Schau (gesperrte Karte)').toBeVisible();
      else {
        // das Zeichen, dass der Anker verarbeitet ist: Look ist gewaehlt (selber Zug wie der Start der Schau), die Adresse zeigt den Anker von Look
        await expect.poll(() => seite.evaluate(() => location.hash), { message: `#schau-${k}: Anker verarbeitet` }).toBe(ankerLook);
        await expect(schauSatz(seite), `#schau-${k}: keine Schau`).toBeHidden();
      }
      if (k === 'sticker') await seite.locator('.vorschau-spalte .v-vorschau-zurueck:visible').click();
    }
  } finally {
    await seite.close();
  }
  // mit Pack: nur Look
  seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik' } }, pack: ALLE });
  try {
    await seite.evaluate(() => (location.hash = '#schau-mia-wort'));
    await expect.poll(() => gewaehlt(seite)).toEqual([NAME_STIL]);
    await expect.poll(() => seite.evaluate(() => location.hash), { message: 'Anker verarbeitet' }).toBe(ankerLook);
    await expect(schauSatz(seite), 'mit Pack keine Schau').toBeHidden();
    expect((await einst(seite)).preset).toBe('mosaik');
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E15: Mia
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

test('E15: je Bereich hoechstens eine Figur mit alt="", die Blase der Uebersicht enthaelt #status, About and help ohne Figur', async () => {
  for (const pack of [null, ALLE] as const) {
    const seite = await frischeSeite(pack ? { pack } : {});
    try {
      for (const r of REITER) {
        await reiter(seite, r.name);
        const m = await seite.evaluate(() => {
          const p = document.querySelector('[role=tabpanel]:not([hidden])')!;
          const bilder = [...p.querySelectorAll<HTMLImageElement>('.mia img.mia-bild')];
          return {
            figuren: p.querySelectorAll('.mia').length,
            sichtbar: bilder.filter((b) => !b.hidden && b.getClientRects().length > 0).length,
            alts: bilder.map((b) => b.getAttribute('alt')),
            blasen: p.querySelectorAll('.mia .blase').length,
            statusImDokument: document.querySelectorAll('#status').length,
          };
        });
        const wo = `${r.name} (${pack ? 'mit' : 'ohne'} Pack)`;
        expect(m.figuren, `${wo}: hoechstens eine Figur`).toBeLessThanOrEqual(1);
        expect(m.sichtbar, `${wo}: hoechstens ein sichtbares Bild`).toBeLessThanOrEqual(1);
        expect(m.statusImDokument, `${wo}: #status genau einmal im Dokument`).toBe(1);
        if (r.id === 'ueber') expect(m.figuren, `${wo}: About and help hat keine Figur`).toBe(0);
        else {
          expect(m.blasen, `${wo}: eine Blase`).toBe(1);
          expect(m.figuren, `${wo}: genau eine Figur`).toBe(1);
          expect(m.alts, `${wo}: genau ein img.mia-bild mit alt leer`).toEqual(['']);
        }
      }
      await reiter(seite, NAME_UEBERSICHT);
      await expect(seite.locator('#panel-uebersicht .mia .blase #status')).toHaveCount(1);
      await expect(seite.locator('#status')).toHaveAttribute('role', 'status');
      await expect(seite.locator('#status')).toBeVisible();
      await expect(seite.locator('#status')).not.toHaveText('');
      // #status ist nur dort sichtbar: in den anderen Bereichen ist er verborgen
      await reiter(seite, NAME_STIL);
      await expect(seite.locator('#status')).toBeHidden();
    } finally {
      await seite.close();
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E16: Handy
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

test('E16: bei 360 Pixel kein waagrechter Ueberlauf in jedem der acht Bereiche, ohne und mit Pack; data-handy am Wurzelelement nur unter 700 Pixel', async () => {
  for (const pack of [null, ALLE] as const) {
    const seite = await frischeSeite({ breite: 360, hoehe: 800, ...(pack ? { pack } : {}) });
    try {
      expect(await seite.evaluate(() => document.documentElement.getAttribute('data-handy')), 'data-handy bei 360').toBe('1');
      for (const r of REITER) {
        await reiter(seite, r.name);
        const m = await seite.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, bw: document.body.scrollWidth }));
        expect(m.sw, `${r.name} ${pack ? 'mit' : 'ohne'} Pack: scrollWidth ${m.sw}`).toBeLessThanOrEqual(m.iw);
        expect(m.bw, `${r.name} ${pack ? 'mit' : 'ohne'} Pack: body ${m.bw}`).toBeLessThanOrEqual(m.iw);
        // kein Element im sichtbaren Panel ragt ueber das Fenster (ausser in einer Ahne, die selbst rollt oder abschneidet und im Fenster liegt)
        const zuBreit = await seite.evaluate(() => {
          const panel = document.querySelector('[role=tabpanel]:not([hidden])')!;
          const aus: string[] = [];
          for (const e of panel.querySelectorAll<HTMLElement>('*')) {
            const q = e.getBoundingClientRect();
            if (q.width <= 1 || q.height <= 1 || getComputedStyle(e).display === 'none') continue;
            if (q.right <= innerWidth + 1) continue;
            let x: HTMLElement | null = e.parentElement;
            let abgefangen = false;
            while (x && x !== panel.parentElement) {
              if (x.closest('#reiter-liste, #sprung')) { abgefangen = true; break; }
              if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(x).overflowX) && x.getBoundingClientRect().right <= innerWidth + 1) { abgefangen = true; break; }
              x = x.parentElement;
            }
            if (!abgefangen) aus.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${[...e.classList].join('.')} rechts ${Math.round(q.right)}`);
          }
          return aus.slice(0, 8);
        });
        expect(zuBreit, `${r.name} ${pack ? 'mit' : 'ohne'} Pack: Elemente breiter als das Fenster`).toEqual([]);
      }
    } finally {
      await seite.close();
    }
  }
  // 1280: kein data-handy; Grenze 700 genau
  const breit = await frischeSeite({ breite: 1280, hoehe: 900 });
  try {
    expect(await breit.evaluate(() => document.documentElement.hasAttribute('data-handy')), 'kein data-handy bei 1280').toBe(false);
    await breit.setViewportSize({ width: 699, height: 900 });
    await expect.poll(() => breit.evaluate(() => document.documentElement.getAttribute('data-handy')), { message: 'bei 699 gesetzt' }).toBe('1');
    await breit.setViewportSize({ width: 700, height: 900 });
    await expect.poll(() => breit.evaluate(() => document.documentElement.hasAttribute('data-handy')), { message: 'bei 700 wieder weg' }).toBe(false);
  } finally {
    await breit.close();
  }
});

// Nachtrag (Pruefer-Mutation M7): die Grenze 700 gilt auch fuer reiter.ts. `#reiter-liste` traegt `aria-orientation` aus `schmal()` (SCHMAL = max-width 699.98px):
// bei 700 die Rechner-Lage (vertical), bei 699 die schmale (horizontal). Mit `(max-width: 700px)` stuende bei 700 horizontal.
test('M7: #reiter-liste traegt bei 699 px aria-orientation horizontal und bei 700 vertical, beim Laden wie nach dem Wechsel der Fensterbreite', async () => {
  const ausrichtung = (s: Page) => s.evaluate(() => document.getElementById('reiter-liste')?.getAttribute('aria-orientation'));
  for (const [breite, soll] of [[699, 'horizontal'], [700, 'vertical']] as const) {
    const seite = await frischeSeite({ breite, hoehe: 900 });
    try {
      expect(await ausrichtung(seite), `beim Laden bei ${breite} px`).toBe(soll);
    } finally {
      await seite.close();
    }
  }
  const wechsel = await frischeSeite({ breite: 1280, hoehe: 900 });
  try {
    expect(await ausrichtung(wechsel), 'bei 1280 vertical').toBe('vertical');
    await wechsel.setViewportSize({ width: 699, height: 900 });
    await expect.poll(() => ausrichtung(wechsel), { message: 'nach dem Wechsel auf 699' }).toBe('horizontal');
    await wechsel.setViewportSize({ width: 700, height: 900 });
    await expect.poll(() => ausrichtung(wechsel), { message: 'nach dem Wechsel auf 700' }).toBe('vertical');
    await wechsel.setViewportSize({ width: 699, height: 900 });
    await expect.poll(() => ausrichtung(wechsel), { message: 'nach dem Wechsel zurueck auf 699' }).toBe('horizontal');
  } finally {
    await wechsel.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E17: Dunkel
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

const hexZuRgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const rgbAusCss = (c: string): [number, number, number] => {
  const m = c.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (!m) throw new Error(`Farbe nicht lesbar: ${c}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const leuchtdichte = ([r, g, b]: [number, number, number]) => {
  const k = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
};
const kontrast = (a: [number, number, number], b: [number, number, number]) => {
  const [hell, dunkel] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x);
  return (hell! + 0.05) / (dunkel! + 0.05);
};

test('E17: im Dunkeln ist der Hintergrund des body die dunkle Grundfarbe aus ROSE_DUNKEL, der Kontrast von Text zu Grund mindestens 4,5', async () => {
  const seite = await frischeSeite({ dunkel: true });
  try {
    const grund = hexZuRgb(ROSE_DUNKEL['f-grund']!);
    const m = await seite.evaluate(() => {
      const b = getComputedStyle(document.body);
      const titel = document.querySelector('[role=tabpanel]:not([hidden]) h1.titel');
      return { hintergrund: b.backgroundColor, text: b.color, titel: titel ? getComputedStyle(titel).color : null, schema: getComputedStyle(document.documentElement).colorScheme };
    });
    expect(rgbAusCss(m.hintergrund), 'Hintergrund des body ist f-grund (dunkel)').toEqual(grund);
    expect(m.schema, 'color-scheme folgt dem System').toContain('dark');
    expect(kontrast(rgbAusCss(m.text), grund), `Text ${m.text} auf Grund`).toBeGreaterThanOrEqual(4.5);
    expect(m.titel).not.toBeNull();
    expect(kontrast(rgbAusCss(m.titel!), grund), `Titel ${m.titel} auf Grund`).toBeGreaterThanOrEqual(4.5);
    // jeder Bereich im Dunkeln behaelt den Grund (kein heller Streifen: der Hintergrund der Wurzel ist der des body oder durchsichtig)
    for (const r of REITER) {
      await reiter(seite, r.name);
      const farben = await seite.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(rgbAusCss(farben), `${r.name}: Grund`).toEqual(grund);
      // jede sichtbare Karte oder Tafel des Bereichs hat im Dunkeln keinen hellen Grund (Leuchtdichte des ersten undurchsichtigen Grunds unter 0,2), `.hinweis` Kontrast >= 4,5
      const gruende = await seite.evaluate(() => {
        const erster = (e: Element) => {
          for (let x: Element | null = e; x; x = x.parentElement) {
            const c = getComputedStyle(x).backgroundColor;
            const z = c.match(/[\d.]+/g) ?? [];
            if (c !== 'transparent' && !(z.length === 4 && Number(z[3]) === 0)) return c;
          }
          return getComputedStyle(document.body).backgroundColor;
        };
        const panel = document.querySelector('[role=tabpanel]:not([hidden])')!;
        const sichtbar = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const karten = [...panel.querySelectorAll(".blase, .tafel-kopf, .abschnitt, section, .pack-karte, .karte, .v-wahl-karte:not([aria-checked='true']), .preset-karte")].filter(sichtbar)
          .map((e) => ({ wer: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${[...e.classList].join('.')}`, grund: erster(e) }));
        const hinweise = [...panel.querySelectorAll('.hinweis')].filter(sichtbar).map((e) => ({ wer: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}`, farbe: getComputedStyle(e).color, grund: erster(e) }));
        return { karten, hinweise };
      });
      for (const k of gruende.karten) expect(leuchtdichte(rgbAusCss(k.grund)), `${r.name}: ${k.wer} hat im Dunkeln einen hellen Grund ${k.grund}`).toBeLessThan(0.2);
      for (const h of gruende.hinweise) expect(kontrast(rgbAusCss(h.farbe), rgbAusCss(h.grund)), `${r.name}: ${h.wer} Kontrast`).toBeGreaterThanOrEqual(4.5);
    }
  } finally {
    await seite.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E18 bis E24: Faelle nach dem Pruefbericht (Fokus, Schau, Kaufweg, Navigation im niedrigen Fenster, Vorschau am Handy)
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

const aktivIst = (seite: Page, selektor: string) => seite.evaluate((s) => !!document.activeElement && document.activeElement !== document.body && document.activeElement === document.querySelector(s), selektor);
const aktivId = (seite: Page) => seite.evaluate(() => (document.activeElement === document.body ? '(body)' : (document.activeElement?.id || document.activeElement?.tagName.toLowerCase() || '(nichts)')));

// Je Zeile der Zustandsliste (Kennung `data-zeile`) der Bereich, den "Change" oeffnet, und der Titel, der laut `springe` (uebersicht.ts) den Fokus bekommt: bei einem Ziel gleich dem
// Anker des Bereichs der h1.titel des Panels, bei einem genaueren Ziel (zonen, streng) die Ueberschrift des Abschnitts.
const CHANGE_ZEILEN: { zeile: string; bereich: string; fokus: string }[] = [
  { zeile: 'stil', bereich: NAME_STIL, fokus: '#panel-stil h1.titel' },
  { zeile: 'zonen', bereich: NAME_ABDECKUNG, fokus: '#abschnitt-zonen h2' },
  { zeile: 'streng', bereich: NAME_ABDECKUNG, fokus: '#stimmung-titel' },
  { zeile: 'wo', bereich: NAME_WO, fokus: '#panel-erwachsen h1.titel' },
  { zeile: 'extras', bereich: NAME_KONTROLLE, fokus: '#panel-extras h1.titel' },
  { zeile: 'pack', bereich: NAME_PACK, fokus: '#panel-pack h1.titel' },
];

test('E18: "Change" in der Uebersicht mit der Tastatur: der richtige Bereich ist gewaehlt, der Fokus liegt auf dem Titel des Ziels, nichts wird geschrieben', async () => {
  for (const mitPack of [false, true]) {
    const seite = await frischeSeite(mitPack ? { pack: ['kontrolle:blitz'] } : {});
    try {
      await reiter(seite, NAME_UEBERSICHT);
      const vorher = JSON.stringify(await speicherAlles(seite));
      const zeilen = CHANGE_ZEILEN.filter((z) => z.zeile !== 'pack' || mitPack);
      await expect(seite.locator('#stand-liste [data-zeile]')).toHaveCount(zeilen.length);
      for (const z of zeilen) {
        const knopf = seite.locator(`#stand-liste [data-zeile="${z.zeile}"] button`);
        await knopf.focus();
        await expect(knopf).toBeFocused();
        await seite.keyboard.press('Enter');
        await expect.poll(() => gewaehlt(seite), { message: `${z.zeile}: Bereich` }).toEqual([z.bereich]);
        await expect.poll(() => aktivIst(seite, z.fokus), { message: `${z.zeile}: Fokus auf ${z.fokus}, ist ${'(siehe aktivId)'}` }).toBe(true);
        expect(await aktivId(seite), `${z.zeile}: Fokus nie auf body`).not.toBe('(body)');
        await reiter(seite, NAME_UEBERSICHT);
      }
      // "See all" im Ledger-Platz
      const alle = seite.locator('#uebersicht-ledger button').first();
      await alle.focus();
      await expect(alle).toBeFocused();
      await seite.keyboard.press('Enter');
      await expect.poll(() => gewaehlt(seite), { message: 'See all: Bereich' }).toEqual([NAME_LEDGER]);
      await expect.poll(() => aktivIst(seite, '#panel-ledger h1.titel'), { message: 'See all: Fokus auf dem Titel des Ledger-Bereichs' }).toBe(true);
      expect(JSON.stringify(await speicherAlles(seite)), `${mitPack ? 'mit' : 'ohne'} Pack: nichts geschrieben`).toBe(vorher);
    } finally {
      await seite.close();
    }
  }
});

test('E19: "See it with my Pack" oeffnet Look und startet die Schau (Fokus und aria-pressed am Umschalter), "Back to yours" beendet sie, der Fokus bleibt auf einem sichtbaren Element, nichts wird geschrieben', async () => {
  const seite = await frischeSeite(BREIT);
  try {
    await reiter(seite, NAME_UEBERSICHT);
    const vorher = JSON.stringify(await speicherAlles(seite));
    await seite.locator('#pack-feld-zeigen').click();
    await expect.poll(() => gewaehlt(seite)).toEqual([NAME_STIL]);
    await expect(seite.locator('.vorschau-spalte .v-vorschau-schau')).toBeVisible();
    await expect(seite.locator('#vorschau-mit-pack')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => aktivId(seite), { message: 'Fokus auf dem Umschalter' }).toBe('vorschau-mit-pack');
    await seite.locator('.vorschau-spalte .v-vorschau-zurueck:visible').click();
    await expect(seite.locator('.vorschau-spalte .v-vorschau-schau')).toBeHidden();
    await expect(seite.locator('#vorschau-mit-pack')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => aktivId(seite), { message: 'Fokus nach "Back to yours" nicht auf body' }).toBe('vorschau-mit-pack');
    await expect(seite.locator('#vorschau-mit-pack')).toBeVisible();
    expect(JSON.stringify(await speicherAlles(seite)), 'nichts geschrieben').toBe(vorher);
  } finally {
    await seite.close();
  }
});

test('E20: Kaufweg aus dem grossen Fenster der Schau: das Fenster ist zu, Mia Pack ist gewaehlt, der Fokus liegt auf #neu-titel und bleibt dort, nichts wird geschrieben', async () => {
  const seite = await frischeSeite(BREIT);
  try {
    await reiter(seite, NAME_STIL);
    const vorher = JSON.stringify(await speicherAlles(seite));
    await seite.locator('#vorschau-mit-pack').click();
    await expect(seite.locator('.vorschau-spalte .v-vorschau-schau')).toBeVisible();
    const fenster = seite.locator('.vorschau-spalte dialog.v-vorschau-dialog');
    await seite.locator('.vorschau-spalte .v-vorschau-kachel').click();
    await expect(fenster, 'das grosse Fenster ist offen (Beispielbilder im Testbau noetig)').toHaveAttribute('open', '');
    await fenster.locator('.v-vorschau-kaufen').click();
    await expect(fenster).not.toHaveAttribute('open', '');
    await expect.poll(() => gewaehlt(seite)).toEqual([NAME_PACK]);
    await expect(seite.locator('#reiter-pack')).toHaveAttribute('aria-selected', 'true');
    // der Fokus bleibt: mehrfach hintereinander gelesen (keine feste Wartezeit)
    let reihe = 0;
    await expect
      .poll(
        async () => {
          reihe = (await aktivId(seite)) === 'neu-titel' ? reihe + 1 : 0;
          return reihe;
        },
        { intervals: [100], timeout: 8000, message: 'Fokus bleibt auf #neu-titel' },
      )
      .toBeGreaterThanOrEqual(6);
    expect(JSON.stringify(await speicherAlles(seite)), 'nichts geschrieben').toBe(vorher);
  } finally {
    await seite.close();
  }
});

test('E21 (R6): gespeichert mosaik-wort ohne Pack zeigt den Satz "bleibt" und nicht den Pack-Hinweis, mit dem Pack umgekehrt; nie beide Saetze und nie derselbe Satz doppelt', async () => {
  const seite = await frischeSeite({ ...BREIT, vorher: { einstellungen: { preset: 'mosaik-wort' } } });
  try {
    await reiter(seite, NAME_STIL);
    const sichtbareSaetze = () =>
      seite.evaluate(() =>
        ['preset-wahl-bleibt', 'preset-pack-hinweis'].map((i) => {
          const e = document.getElementById(i);
          return e && e.getClientRects().length > 0 && !e.closest('[hidden]') && !e.hidden ? (e.textContent ?? '').trim() : null;
        }),
      );
    const pruefe = (s: (string | null)[], wo: string) => {
      expect(s[0] !== null && s[1] !== null, `${wo}: nicht beide Saetze`).toBe(false);
      const texte = s.filter((t): t is string => t !== null);
      expect(new Set(texte).size, `${wo}: kein Satz doppelt`).toBe(texte.length);
    };
    await expect(seite.locator('#preset-wahl-bleibt')).toBeVisible();
    await expect(seite.locator('#preset-pack-hinweis')).toBeHidden();
    pruefe(await sichtbareSaetze(), 'ohne Pack');
    await setzePack(seite, ALLE); // das Pack kommt bei offener Seite
    await expect(seite.locator('#preset-wahl-bleibt')).toBeHidden();
    // Mit Pack (ohne Wort-Themen im Pack) gilt mosaik-wort mit dem Wort MIA: der Code (hinweise.ts `waehleStilHinweise`, grund.ts `zeichnePreset`) zeigt den Pack-Hinweis dann NICHT
    // (art ist 'wort-ohne-pack', nicht 'pack') und sagt es in der Zeile `#wort-ohne-pack` mit HINWEIS_WORT_OHNE_PACK. Genau das wird verlangt.
    await expect(seite.locator('#preset-pack-hinweis'), 'mit Pack: kein Pack-Hinweis').toBeHidden();
    await expect(seite.locator('#wort-ohne-pack'), 'mit Pack: der Satz zum Wort steht da').toBeVisible();
    await expect(seite.locator('#wort-ohne-pack')).toHaveText(HINWEIS_WORT_OHNE_PACK);
    pruefe(await sichtbareSaetze(), 'mit Pack');
    expect((await einst(seite)).preset, 'der Stil bleibt gespeichert').toBe('mosaik-wort');
  } finally {
    await seite.close();
  }
});

// E22: kein neuer Fall. Der Fokus der Pack-Karte beim Neuzeichnen (Pack kommt, Fokus in `#stand` bleibt, Karte steht allein in Mia Pack) steht ganz in
// einstellungen-ordnung.spec.ts ("Fokus nach dem Verschieben", wartet auf `#pack-bilder` und `#pack-titel`, also auf das wirkliche Zeichnen).

test('E23: im niedrigen Fenster (1280 mal 500) sind in jedem der acht Bereiche, ganz unten gerollt, der erste und der letzte Reiter erreichbar und #sprung ist nie hoeher als das Fenster minus Kopf', async () => {
  const seite = await frischeSeite({ breite: 1280, hoehe: 500 });
  try {
    for (const r of REITER) {
      await reiter(seite, r.name);
      await seite.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect
        .poll(
          () =>
            seite.evaluate(() => {
              const kopf = document.getElementById('leiste')!.getBoundingClientRect();
              const sprung = document.getElementById('sprung')!;
              const tabs = [...sprung.querySelectorAll<HTMLElement>('[role=tab]')];
              // Die Navigation rollt selbst: "erreichbar" heisst fuer den ersten Reiter am Anfang ihres eigenen Rollwegs, fuer den letzten nach scrollIntoView.
              // Ohne das Zuruecksetzen stuende sie noch dort, wohin die Messung des vorigen Bereichs sie gerollt hat.
              sprung.scrollTop = 0;
              const erster = tabs[0]!.getBoundingClientRect();
              const imFenster = (q: DOMRect) => q.top >= kopf.bottom - 1 && q.bottom <= innerHeight + 1;
              const ersterOk = imFenster(erster);
              tabs[tabs.length - 1]!.scrollIntoView({ block: 'nearest' });
              const letzter = tabs[tabs.length - 1]!.getBoundingClientRect();
              const letzterOk = imFenster(letzter);
              const hoehe = sprung.getBoundingClientRect().height;
              return { ersterOk, letzterOk, sprungOk: hoehe <= innerHeight - kopf.height + 1, hoehe: Math.round(hoehe), fenster: innerHeight, kopf: Math.round(kopf.height), erster: Math.round(erster.top), letzter: `${Math.round(letzter.top)}-${Math.round(letzter.bottom)}` };
            }),
          { message: `${r.name}: Reiter erreichbar` },
        )
        .toMatchObject({ ersterOk: true, letzterOk: true, sprungOk: true });
    }
  } finally {
    await seite.close();
  }
});

test('E24: am Handy (360 mal 640) ist die Vorschau-Spalte nur in Look und What I cover im Bild und sonst kein Fokusziel, am Rechner (1280) in jedem Bereich sichtbar', async () => {
  const handy = await frischeSeite({ breite: 360, hoehe: 640 });
  try {
    for (const r of REITER) {
      await reiter(handy, r.name);
      const soll = r.id === 'stil' || r.id === 'zonen';
      const sichtbar = await handy.evaluate(() => { const s = document.querySelector('.vorschau-spalte'); return !!s && s.getClientRects().length > 0; });
      expect(sichtbar, `${r.name} bei 360: Spalte ${soll ? 'sichtbar' : 'verborgen'}`).toBe(soll);
      const anzeige = await handy.evaluate(() => getComputedStyle(document.getElementById('vorschau-spalte')!).display);
      if (soll) {
        await expect(handy.locator('#vorschau-spalte'), `${r.name} bei 360`).toBeVisible();
        expect(anzeige, `${r.name} bei 360: display`).not.toBe('none');
      } else expect(anzeige, `${r.name} bei 360: display none`).toBe('none');
      if (!soll) {
        // Tab durch die Seite trifft kein Element der Spalte
        await handy.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
        let getroffen: string | null = null;
        for (let i = 0; i < 80 && !getroffen; i++) {
          await handy.keyboard.press('Tab');
          getroffen = await handy.evaluate(() => (document.activeElement?.closest('.vorschau-spalte') ? document.activeElement.id || document.activeElement.className : null));
        }
        expect(getroffen, `${r.name} bei 360: Tab trifft die Vorschau-Spalte`).toBeNull();
      }
    }
  } finally {
    await handy.close();
  }
  const breit = await frischeSeite({ breite: 1280, hoehe: 900 });
  try {
    for (const r of REITER) {
      await reiter(breit, r.name);
      await expect(breit.locator('.vorschau-spalte'), `${r.name} bei 1280`).toBeVisible();
    }
  } finally {
    await breit.close();
  }
});

test('E25: Fehlersatz am Handy nach dem Rollen (360 x 640 und 320 x 568, Look): Satz und #pause im Bild und frei, #sprung schliesst unter dem Kopf mit Satz an, Fokusziele liegen nicht unter #sprung, nichts geschrieben', async () => {
  for (const [breite, hoehe] of [[360, 640], [320, 568]] as const) {
    const seite = await frischeSeite({ breite, hoehe });
    try {
      await reiter(seite, NAME_STIL);
      const vorher = JSON.stringify(await speicherAlles(seite));
      // Speicherfehler wie in E7 herstellen (Speichern der Einstellungen scheitert), bedienen, bis der Satz steht
      await seite.evaluate(() => {
        const sl = (globalThis as any).chrome.storage.local;
        sl.__echtSet ??= sl.set.bind(sl);
        sl.set = (o: Record<string, unknown>) => ('einstellungen' in o ? Promise.reject(new Error('Test: Speichern scheitert')) : sl.__echtSet(o));
      });
      await seite.locator('#augenbalken').click();
      await expect(seite.locator('#speicher-meldung')).toHaveText(FEHLER_SPEICHERN);
      await seite.evaluate(() => window.scrollTo(0, 2000));
      await expect.poll(() => seite.evaluate(() => window.scrollY), { message: `${breite}: die Seite ist gerollt` }).toBeGreaterThan(100);
      await expect(seite.locator('#speicher-meldung'), `${breite}: Satz im Bild`).toBeInViewport();
      await expect
        .poll(
          () =>
            seite.evaluate(() => {
              const frei = (el: HTMLElement) => {
                const q = el.getBoundingClientRect();
                const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
                return !!t && (t === el || el.contains(t));
              };
              const kopf = document.getElementById('leiste')!.getBoundingClientRect();
              const sprung = document.getElementById('sprung')!.getBoundingClientRect();
              const pause = document.getElementById('pause')!;
              const pq = pause.getBoundingClientRect();
              return {
                satzFrei: frei(document.getElementById('speicher-meldung')!),
                pauseImBild: pq.top >= 0 && pq.bottom <= innerHeight,
                pauseFrei: frei(pause),
                sprungAnKopf: Math.abs(sprung.top - kopf.bottom) <= 1,
              };
            }),
          { message: `${breite}: Satz und Pause frei, Reiterzeile unter dem Kopf mit Satz` },
        )
        .toEqual({ satzFrei: true, pauseImBild: true, pauseFrei: true, sprungAnKopf: true });
      // Fokusziele: Tab rueckwaerts von einem Element weiter unten, jedes Ziel im Bereich liegt mit der Oberkante nicht ueber der Unterkante von #sprung
      await seite.evaluate(() => {
        const ziele = [...document.querySelectorAll<HTMLElement>('[role=tabpanel]:not([hidden]) :is(button, input, select, a[href])')].filter((e) => e.getClientRects().length > 0);
        ziele[ziele.length - 1]!.focus();
      });
      let geprueft = 0;
      const fehler: string[] = [];
      for (let i = 0; i < 14; i++) {
        await seite.keyboard.press('Shift+Tab');
        const m = await seite.evaluate(
          () =>
            new Promise<{ sel: string; oben: number; grenze: number; imBereich: boolean }>((fertig) =>
              requestAnimationFrame(() => {
                const a = document.activeElement as HTMLElement;
                fertig({
                  sel: `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''}`,
                  oben: Math.round(a.getBoundingClientRect().top),
                  grenze: Math.round(document.getElementById('sprung')!.getBoundingClientRect().bottom),
                  imBereich: !!a.closest('[role=tabpanel]') && !a.closest('#leiste, #sprung'),
                });
              }),
            ),
        );
        if (!m.imBereich) continue;
        geprueft++;
        if (m.oben < m.grenze - 1) fehler.push(`${m.sel} oben ${m.oben} unter #sprung-Unterkante ${m.grenze}`);
      }
      expect(geprueft, `${breite}: mindestens ein Fokusziel im Bereich geprueft`).toBeGreaterThan(0);
      expect(fehler, `${breite}: Fokusziele ueber der Reiterzeile`).toEqual([]);
      expect(JSON.stringify(await speicherAlles(seite)), `${breite}: nichts geschrieben`).toBe(vorher);
    } finally {
      await seite.evaluate(() => { const sl = (globalThis as any).chrome.storage.local; if (sl.__echtSet) sl.set = sl.__echtSet; }).catch(() => undefined);
      await seite.close();
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// E26 und E27 (Strom A, Runde 2, Festlegungen 48 und 49): Fokusring im Tab-Gang und Kontrast hell vollstaendig, in allen acht Bereichen
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------

// Messer im Seitenskript (eine Stelle fuer E26 und E27). Er liegt nach dem Laden als window.__veilMessung an der Seite. `erster` wie in E17: der erste Hintergrund ab dem
// Element aufwaerts, der nicht ganz durchsichtig ist; ein halbdurchsichtiger Hintergrund wird ueber den naechsten gelegt, bis einer deckt (ohne Treffer: weiss).
function installiereMessung(): void {
  const W = globalThis as any;
  const farbe = (c: string): [number, number, number, number] => {
    const m = c.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4])];
    const z = document.createElement('canvas').getContext('2d')!;
    z.fillStyle = '#000';
    z.fillStyle = c;
    z.fillRect(0, 0, 1, 1);
    const d = z.getImageData(0, 0, 1, 1).data;
    return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
  };
  const druebergelegt = (v: [number, number, number, number], g: [number, number, number]): [number, number, number] =>
    [0, 1, 2].map((i) => v[i]! * v[3] + g[i]! * (1 - v[3])) as [number, number, number];
  // Grund eines Elements: der erste deckende Hintergrund ab dem Element selbst aufwaerts. `bild`: auf dem Weg dorthin liegt ein background-image.
  const erster = (e: Element): { grund: [number, number, number]; bild: boolean } => {
    const schichten: [number, number, number, number][] = [];
    let bild = false;
    let grund: [number, number, number] = [255, 255, 255];
    for (let x: Element | null = e; x; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.backgroundImage !== 'none') bild = true;
      const v = farbe(cs.backgroundColor);
      if (v[3] > 0) {
        schichten.push(v);
        if (v[3] >= 1) break;
      }
    }
    for (let i = schichten.length - 1; i >= 0; i--) grund = druebergelegt(schichten[i]!, grund);
    return { grund, bild };
  };
  const wer = (e: Element): string => {
    const t = ['BUTTON', 'A', 'SUMMARY', 'LABEL', 'H1', 'H2', 'H3'].includes(e.tagName) ? (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24) : '';
    const typ = e instanceof HTMLInputElement ? `[${e.type}]` : '';
    const kl = typeof (e as HTMLElement).className === 'string' ? [...e.classList].join('.') : '';
    return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${kl ? '.' + kl : ''}${typ}${t ? ` "${t}"` : ''}`;
  };
  // Der Inhalt eines zugeklappten <details> hat in Chromium noch Kasten (getClientRects ist nicht leer), ist aber weder zu sehen noch mit Tab erreichbar; die summary selbst schon.
  const imZugeklappten = (e: Element): boolean => {
    let kind: Element = e;
    for (let d = e.parentElement?.closest('details') ?? null; d; d = d.parentElement?.closest('details') ?? null) {
      if (!d.open && !(kind.tagName === 'SUMMARY' && kind.parentElement === d)) return true;
      kind = d;
    }
    return false;
  };
  const sichtbar = (e: Element): boolean => {
    if (e.getClientRects().length === 0 || imZugeklappten(e)) return false;
    const cs = getComputedStyle(e);
    return cs.visibility === 'visible' || cs.visibility === '';
  };
  const wirksameDeckkraft = (e: Element): number => {
    let o = 1;
    for (let x: Element | null = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
    return o;
  };
  // Karten und Huellen, in denen ein Ringtraeger zum aktiven Element gehoert (die neun Ring-Regeln der Seite und rose.css setzen den Ring am Eingabefeld selbst, an seinem
  // naechsten Geschwister oder an einem Knopf in derselben Huelle).
  // Zwei Grenzen dieser Zuordnung: Ein Ring an einem anderen Bedienelement derselben Huelle (label, Karte) gilt als zugehoerig und kann deshalb einen fehlenden Ring am aktiven
  // Element decken; und ein Ring, den `overflow` eines Vorfahren abschneidet, wird nicht erkannt (gemessen wird nur der berechnete Stil, nicht das Gezeichnete).
  const KARTE = '.preset-karte, .pack-wahl, .wort-chip, .v-bk-huelle, .preset-huelle, label';
  const beziehung = (a: Element, t: Element): string | null => {
    if (t === a) return 'selbst';
    if (a.nextElementSibling === t) return 'geschwister';
    const k = a.closest(KARTE);
    if (k && k.contains(t)) return 'karte';
    return null;
  };
  // Alle Elemente mit Ring (outline-style nicht none und Breite ueber 0)
  const ringtraeger = (): Element[] =>
    [document.documentElement, document.body, ...document.body.querySelectorAll('*')].filter((e) => {
      const cs = getComputedStyle(e);
      return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    });
  const schritt = () => {
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return { aktiv: null, ringe: [] as any[] };
    const ringe = ringtraeger().map((t) => {
      const cs = getComputedStyle(t);
      const eltern = t.parentElement ?? document.body;
      const g = erster(eltern);
      return {
        wer: wer(t),
        bezug: beziehung(a, t),
        stil: cs.outlineStyle,
        breite: cs.outlineWidth,
        abstand: cs.outlineOffset,
        farbe: cs.outlineColor,
        grund: g.grund,
        sichtbar: sichtbar(t) && wirksameDeckkraft(t) > 0.05,
      };
    });
    return { aktiv: wer(a), ringe };
  };
  // Elemente, die die Tab-Taste erreichen muss: sichtbar, nicht gesperrt, tabIndex mindestens 0, nicht in [hidden] oder inert; native Radiogruppen zaehlen einmal je Gruppe.
  const pflicht = (): Element[][] => {
    const kandidaten = [...document.querySelectorAll<HTMLElement>('a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]')];
    const gruppen = new Map<string, Element[]>();
    const liste: Element[][] = [];
    for (const e of kandidaten) {
      if (e.matches(':disabled') || e.tabIndex < 0 || (e instanceof HTMLInputElement && e.type === 'hidden')) continue;
      if (e.closest('[hidden], [inert]') || !sichtbar(e)) continue;
      if (e instanceof HTMLInputElement && e.type === 'radio' && e.name) {
        const schluessel = `${e.form ? [...document.forms].indexOf(e.form) : 'ohne'}|${e.name}`;
        const g = gruppen.get(schluessel);
        if (g) g.push(e);
        else {
          const neu = [e];
          gruppen.set(schluessel, neu);
          liste.push(neu);
        }
      } else liste.push([e]);
    }
    return liste;
  };
  // Text und Grund fuer E27: jedes sichtbare Element in body mit eigenem Textknoten, der nicht nur Leerraum ist; dazu sichtbare input (Textarten und Zeitfelder, auch leer), textarea und select
  // mit ihrer Farbe, der Platzhalter (::placeholder) wo einer gesetzt ist, und ::before und ::after sichtbarer Elemente mit Inhalt. Das Alpha der Textfarbe wird mit der wirksamen
  // Deckkraft (opacity des Elements und aller Vorfahren) malgenommen und erst dann ueber den Grund gelegt. NICHT gemessen (benannte Grenzen): Text in `option` der aufgeklappten
  // Liste (liegt im Browser, nicht im Dokument), Text in Bildern, Leinwaenden, Video und SVG-Grafik ohne Textknoten, ::marker, ::first-line und ::first-letter, Text im Schatten-DOM,
  // Zustaende Hover, Fokus und Gedrueckt, Text in zugeklappten Bereichen (zugeklappte details, hidden) und Elemente unter 2 mal 2 Pixel.
  const texte = () => {
    const medien = [...document.querySelectorAll('img, canvas, video')].filter((m) => m.getClientRects().length > 0);
    const aus: { wer: string; farbe: string; text: [number, number, number]; grund: [number, number, number]; bild: string | null; imPanel: boolean }[] = [];
    const verworfen = { unsichtbar: 0, winzig: 0, durchsichtig: 0 };
    const nimm = (e: Element, art: string, f: string, r: DOMRect) => {
      const g = erster(e);
      const v = farbe(f);
      v[3] *= wirksameDeckkraft(e);
      let bild: string | null = g.bild ? 'Hintergrundbild im Weg zum Grund' : null;
      if (!bild) {
        for (const m of medien) {
          if (m.contains(e) || e.contains(m)) continue;
          const b = m.getBoundingClientRect();
          if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1) {
            bild = `ueberlappt ${wer(m)}`;
            break;
          }
        }
      }
      aus.push({ wer: wer(e) + art, farbe: f, text: druebergelegt(v, g.grund), grund: g.grund, bild, imPanel: !!e.closest('[role=tabpanel]') });
    };
    for (const e of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(e.tagName)) continue;
      const feld = (e instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'time', 'date', 'datetime-local', 'month', 'week', ''].includes(e.type)) || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement;
      const eigen = [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '') && !(e instanceof HTMLSelectElement) && !(e instanceof HTMLTextAreaElement);
      const pseudo = (['::before', '::after'] as const).filter((q) => {
        const c = getComputedStyle(e, q).content;
        return c !== 'none' && c !== 'normal' && c !== '""' && c !== "''";
      });
      if (!eigen && !feld && pseudo.length === 0) continue;
      if (!sichtbar(e)) {
        verworfen.unsichtbar++;
        continue;
      }
      const r = e.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1) {
        verworfen.winzig++;
        continue;
      }
      if (wirksameDeckkraft(e) <= 0.05) {
        verworfen.durchsichtig++;
        continue;
      }
      const cs = getComputedStyle(e);
      if (eigen) {
        const f = e instanceof SVGElement ? cs.fill : cs.color;
        if (f !== 'none') nimm(e, '', f, r);
      }
      if (feld) {
        nimm(e, ' (Feld)', cs.color, r);
        if ((e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && e.placeholder) nimm(e, ' (Platzhalter)', getComputedStyle(e, '::placeholder').color, r);
      }
      for (const q of pseudo) nimm(e, ` ${q}`, getComputedStyle(e, q).color, r);
    }
    return { aus, verworfen };
  };
  // Karten wie in E17 (dieselbe Auswahl) mit ihrem Grund
  const karten = () => {
    const panel = document.querySelector('[role=tabpanel]:not([hidden])')!;
    return [...panel.querySelectorAll(".blase, .tafel-kopf, .abschnitt, section, .pack-karte, .karte, .v-wahl-karte:not([aria-checked='true']), .preset-karte")]
      .filter((e) => sichtbar(e))
      .map((e) => ({ wer: wer(e), grund: erster(e).grund }));
  };
  W.__veilMessung = { erster, wer, schritt, pflicht, texte, karten, ringtraeger };
}

const cssRgb = (hex: string): string => {
  const [r, g, b] = hexZuRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
};

// Setzt den Fokus an den Anfang des Dokuments (ein unsichtbarer, nicht tabbarer Anker als erstes Kind von body) und merkt sich die Pflichtliste.
async function tabGangStart(seite: Page): Promise<void> {
  await seite.evaluate(() => {
    const W = globalThis as any;
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
    const anker = document.createElement('span');
    anker.id = 'veil-test-anker';
    anker.tabIndex = -1;
    document.body.prepend(anker);
    anker.focus();
    W.__veilPflicht = W.__veilMessung.pflicht();
    W.__veilBesucht = new Set<Element>();
  });
}

interface RingMessung {
  schritte: number;
  schluss: string;
  ringtraeger: Set<string>;
  kleinsterKontrast: number;
  kleinsterWer: string;
  pflichtZahl: number;
  fehler: string[];
  beziehungen: Record<string, number>;
  pfad: string[];
}

// Ein Tab-Gang ueber die ganze Seite im geoeffneten Bereich. Alle Verstoesse werden gesammelt.
async function tabGang(seite: Page, bereich: string, schema: string, fokusFarbe: string): Promise<RingMessung> {
  await tabGangStart(seite);
  const soll = cssRgb(fokusFarbe);
  const m: RingMessung = { schritte: 0, schluss: 'deckel', ringtraeger: new Set(), kleinsterKontrast: Infinity, kleinsterWer: '', pflichtZahl: 0, fehler: [], beziehungen: {}, pfad: [] };
  let erstes: string | null = null;
  for (let i = 1; i <= 400; i++) {
    await seite.keyboard.press('Tab');
    const s = await seite.evaluate(
      () =>
        new Promise<{ aktiv: string | null; ringe: any[]; nummer: number }>((fertig) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const W = globalThis as any;
              const a = document.activeElement;
              const r = W.__veilMessung.schritt();
              if (a && a !== document.body && a !== document.documentElement) W.__veilBesucht.add(a);
              fertig({ ...r, nummer: a ? [...W.__veilBesucht].indexOf(a) : -1 });
            }),
          ),
        ),
    );
    if (s.aktiv === null) {
      m.schluss = 'verlassen';
      break;
    }
    if (erstes === null) erstes = s.aktiv + '#' + s.nummer;
    else if (s.aktiv + '#' + s.nummer === erstes) {
      m.schluss = 'zurueck';
      break;
    }
    m.schritte++;
    m.pfad.push(s.aktiv);
    const wo = `${bereich} (${schema}), Schritt ${i}, aktiv ${s.aktiv}`;
    if (s.ringe.length === 0) m.fehler.push(`${wo}: kein Ringtraeger`);
    else if (!s.ringe.some((r) => r.sichtbar)) m.fehler.push(`${wo}: kein sichtbarer Ringtraeger (alle ohne Deckkraft oder ohne Flaeche): ${s.ringe.map((r) => r.wer).join(' | ')}`);
    for (const r of s.ringe) {
      m.ringtraeger.add(r.wer);
      m.beziehungen[r.bezug ?? 'fremd'] = (m.beziehungen[r.bezug ?? 'fremd'] ?? 0) + 1;
      const k = kontrast(rgbAusCss(r.farbe), r.grund);
      if (r.sichtbar && k < m.kleinsterKontrast) {
        m.kleinsterKontrast = k;
        m.kleinsterWer = r.wer;
      }
      const werte = `Stil ${r.stil}, Breite ${r.breite}, Abstand ${r.abstand}, Farbe ${r.farbe} (soll ${soll}), Kontrast ${k.toFixed(2)} auf Grund rgb(${r.grund.map(Math.round).join(', ')})`;
      if (r.bezug === null) m.fehler.push(`${wo}: Ringtraeger ${r.wer} gehoert nicht zum aktiven Element: ${werte}`);
      if (r.stil !== 'solid' || r.breite !== '2px' || r.abstand !== '2px' || r.farbe !== soll) m.fehler.push(`${wo}: Ringtraeger ${r.wer} hat ein falsches Mass oder eine falsche Farbe: ${werte}`);
      if (k < 3) m.fehler.push(`${wo}: Ringtraeger ${r.wer} Kontrast unter 3: ${werte}`);
    }
  }
  if (m.schluss === 'deckel') m.fehler.push(`${bereich} (${schema}): nach 400 Schritten kein Ende des Gangs`);
  // Pflichtliste: jedes Element, das die Tab-Taste erreichen muss, kam im Gang vor
  const pflicht = await seite.evaluate(() => {
    const W = globalThis as any;
    const fehlt = (W.__veilPflicht as Element[][]).filter((g) => !g.some((e) => W.__veilBesucht.has(e))).map((g) => W.__veilMessung.wer(g[0]!));
    const hatPause = (W.__veilPflicht as Element[][]).some((g) => g[0]!.id === 'pause');
    const hatReiter = (W.__veilPflicht as Element[][]).some((g) => g[0]!.getAttribute('role') === 'tab');
    const imPanel = (W.__veilPflicht as Element[][]).filter((g) => g[0]!.closest('[role=tabpanel]')).length;
    const besuchtPause = W.__veilBesucht.has(document.getElementById('pause'));
    const besuchtReiter = [...W.__veilBesucht].some((e: Element) => e.getAttribute('role') === 'tab');
    const besuchtPanel = [...W.__veilBesucht].filter((e: Element) => e.closest('[role=tabpanel]')).length;
    document.getElementById('veil-test-anker')?.remove();
    return { fehlt, zahl: (W.__veilPflicht as Element[][]).length, hatPause, hatReiter, imPanel, besuchtPause, besuchtReiter, besuchtPanel };
  });
  m.pflichtZahl = pflicht.zahl;
  for (const w of pflicht.fehlt) m.fehler.push(`${bereich} (${schema}): Pflichtelement vom Tab-Gang nicht erreicht: ${w}`);
  if (!pflicht.hatPause || !pflicht.besuchtPause) m.fehler.push(`${bereich} (${schema}): der Pause-Knopf im Kopf fehlt in der Pflichtliste (${pflicht.hatPause}) oder im Gang (${pflicht.besuchtPause})`);
  if (!pflicht.hatReiter || !pflicht.besuchtReiter) m.fehler.push(`${bereich} (${schema}): kein Reiter in der Pflichtliste (${pflicht.hatReiter}) oder im Gang (${pflicht.besuchtReiter})`);
  if (pflicht.imPanel < 1 || pflicht.besuchtPanel < 1) m.fehler.push(`${bereich} (${schema}): kein Element im Panel in der Pflichtliste (${pflicht.imPanel}) oder im Gang (${pflicht.besuchtPanel})`);
  if (m.schritte < 3) m.fehler.push(`${bereich} (${schema}): der Gang hatte nur ${m.schritte} Schritte`);
  return m;
}

for (const dunkel of [false, true]) {
  const schema = dunkel ? 'dunkel' : 'hell';
  test(`E26 ${schema}: im Tab-Gang durch jeden der acht Bereiche hat jedes Fokusziel einen Ring (solid, 2 px, Abstand 2 px, Farbe f-fokus, Kontrast mindestens 3 gegen den Grund), jeder Ringtraeger gehoert zum aktiven Element, jedes Pflichtelement kommt im Gang vor`, async () => {
    test.setTimeout(300_000);
    const fokus = (dunkel ? ROSE_DUNKEL : ROSE_HELL)['f-fokus']!;
    const seite = await frischeSeite({ dunkel });
    try {
      await seite.evaluate(installiereMessung);
      expect(await seite.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), `${schema}: Farbschema der Seite`).toBe(dunkel);
      const alle: string[] = [];
      for (const r of REITER) {
        await reiter(seite, r.name);
        const m = await tabGang(seite, r.name, schema, fokus);
        console.log(`E26 ${schema} ${r.name}: ${m.schritte} Schritte, Schluss ${m.schluss}, ${m.ringtraeger.size} verschiedene Ringtraeger, Pflichtliste ${m.pflichtZahl}, kleinster Kontrast ${m.kleinsterKontrast.toFixed(2)} an ${m.kleinsterWer}, Beziehungen ${JSON.stringify(m.beziehungen)}`);
        if (m.fehler.length > 0) console.log(`E26 ${schema} ${r.name}: Pfad des Gangs: ${m.pfad.join(' > ')}`);
        alle.push(...m.fehler);
      }
      expect(alle).toEqual([]);
    } finally {
      await seite.close();
    }
  });
}

// E26 Streifen (Strom A, Runde 3 am 8.12.2026, Wunsch b-an-a-6): unter 1200 Breite steht die Vorschau als Streifen, ihr Rahmen schneidet ab (`overflow: hidden`).
// Unter 700 ist der Rahmen nur 64 hoch (reiter.css), dort braucht er die Mindestbreite fuer Kachel und Ring. Der Fokusring der Kachel (Breite plus Abstand
// ringsum) muss ganz im Rahmen und in jedem weiteren Vorfahren liegen, der abschneidet.
// Gemessen bei 1100 (Streifen am Rechner, Rahmen 88 breit) und 360 (Handy, Ziel 48, Rahmen 64 hoch), Bereich Look, die Kachel wird mit der Tab-Taste erreicht.
test('E26 Streifen (hell): die Vorschau-Kachel im schmalen Streifen (1100 und 360, Bereich Look) traegt im Tab-Gang den ganzen Ring (solid, 2 px, Abstand 2 px), kein Vorfahr schneidet ihn ab', async () => {
  test.setTimeout(180_000);
  const fehler: string[] = [];
  for (const breite of [1100, 360]) {
    const seite = await frischeSeite({ breite, hoehe: 800 });
    try {
      await seite.evaluate(installiereMessung);
      await reiter(seite, 'Look');
      await tabGangStart(seite);
      let erreicht = false;
      for (let i = 1; i <= 200 && !erreicht; i++) {
        await seite.keyboard.press('Tab');
        erreicht = await seite.evaluate(() => !!document.activeElement?.matches('.vorschau-spalte .v-vorschau-kachel'));
      }
      await seite.evaluate(() => document.getElementById('veil-test-anker')?.remove());
      if (!erreicht) {
        fehler.push(`${breite}: die Tab-Taste erreicht die Vorschau-Kachel im Streifen nicht (200 Schritte)`);
        continue;
      }
      const m = await seite.evaluate(
        () =>
          new Promise<any>((fertig) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                try {
                  const e = document.activeElement as HTMLElement;
                  const cs = getComputedStyle(e);
                  const aus = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
                  const b = e.getBoundingClientRect();
                  const ring = { l: b.left - aus, t: b.top - aus, r: b.right + aus, u: b.bottom + aus };
                  const schnitt = { l: 0, t: 0, r: 0, u: 0 };
                  const klemmer: string[] = [];
                  let vorfahren = 0;
                  for (let v = e.parentElement; v; v = v.parentElement) {
                    const s = getComputedStyle(v);
                    const x = s.overflowX !== 'visible';
                    const y = s.overflowY !== 'visible';
                    if (!x && !y) continue;
                    vorfahren++;
                    const q = v.getBoundingClientRect();
                    const kl = q.left + v.clientLeft;
                    const kt = q.top + v.clientTop;
                    const d = { l: x ? Math.max(0, kl - ring.l) : 0, t: y ? Math.max(0, kt - ring.t) : 0, r: x ? Math.max(0, ring.r - (kl + v.clientWidth)) : 0, u: y ? Math.max(0, ring.u - (kt + v.clientHeight)) : 0 };
                    if (Math.max(d.l, d.t, d.r, d.u) > 0.5) klemmer.push(`${v.tagName.toLowerCase()}${v.id ? '#' + v.id : ''}${typeof v.className === 'string' && v.className ? '.' + v.className.trim().split(/\s+/).join('.') : ''} (links ${d.l.toFixed(1)}, oben ${d.t.toFixed(1)}, rechts ${d.r.toFixed(1)}, unten ${d.u.toFixed(1)})`);
                    schnitt.l = Math.max(schnitt.l, d.l);
                    schnitt.t = Math.max(schnitt.t, d.t);
                    schnitt.r = Math.max(schnitt.r, d.r);
                    schnitt.u = Math.max(schnitt.u, d.u);
                  }
                  const fenster = { l: Math.max(0, -ring.l), r: Math.max(0, ring.r - document.documentElement.clientWidth) };
                  const rahmen = e.closest('.v-vorschau-rahmen')?.getBoundingClientRect();
                  fertig({ sichtbarFokus: e.matches(':focus-visible'), stil: cs.outlineStyle, breite: cs.outlineWidth, abstand: cs.outlineOffset, aus, kachel: [b.width, b.height], rahmen: rahmen ? [rahmen.width, rahmen.height] : null, rahmenKlemmt: rahmen ? getComputedStyle(e.closest('.v-vorschau-rahmen')!).overflowX : '', schnitt, klemmer, vorfahren, fenster });
                } catch (f) {
                  fertig({ messfehler: String(f) });
                }
              }),
            ),
          ),
      );
      if (m.messfehler) {
        fehler.push(`${breite}: der Messer wirft: ${m.messfehler}`);
        continue;
      }
      console.log(`E26 Streifen ${breite}: Rahmen ${m.rahmen?.map((z: number) => z.toFixed(1)).join(' x ')}, Kachel ${m.kachel.map((z: number) => z.toFixed(1)).join(' x ')}, Ring ragt ${m.aus} hinaus, beschnitten links ${m.schnitt.l.toFixed(1)}, oben ${m.schnitt.t.toFixed(1)}, rechts ${m.schnitt.r.toFixed(1)}, unten ${m.schnitt.u.toFixed(1)}, abschneidende Vorfahren ${m.vorfahren}`);
      if (!m.sichtbarFokus || m.stil !== 'solid' || m.breite !== '2px' || m.abstand !== '2px') fehler.push(`${breite}: die Kachel traegt nach der Tab-Taste nicht den einen Ring (focus-visible ${m.sichtbarFokus}, Stil ${m.stil}, Breite ${m.breite}, Abstand ${m.abstand})`);
      if (!m.rahmen || m.rahmenKlemmt === 'visible' || m.vorfahren < 1) fehler.push(`${breite}: der Rahmen der Vorschau fehlt oder schneidet nicht mehr ab (Rahmen ${JSON.stringify(m.rahmen)}, overflow ${m.rahmenKlemmt}, abschneidende Vorfahren ${m.vorfahren}): die Messung griffe ins Leere`);
      if (m.klemmer.length > 0) fehler.push(`${breite}: der Fokusring der Vorschau-Kachel ist beschnitten von ${m.klemmer.join(' | ')}`);
      if (m.fenster.l > 0.5 || m.fenster.r > 0.5) fehler.push(`${breite}: der Fokusring der Vorschau-Kachel ragt aus dem Fenster (links ${m.fenster.l.toFixed(1)}, rechts ${m.fenster.r.toFixed(1)})`);
    } finally {
      await seite.close();
    }
  }
  expect(fehler, fehler.join('\n')).toEqual([]);
});

// E27: Kontrast hell vollstaendig. Die Messung eines Bereichs: jedes sichtbare Element mit eigenem Text, Karten wie in E17.
async function textKontrast(seite: Page, schema: string, mitKarten: boolean, palette: Record<string, string>): Promise<{ fehler: string[]; zahlen: string[]; leise: number; ausnahmen: string[] }> {
  const fehler: string[] = [];
  const zahlen: string[] = [];
  const ausnahmen: string[] = [];
  let leise = 0;
  const leiseFarbe = cssRgb(palette['f-text-leise']!);
  for (const r of REITER) {
    await reiter(seite, r.name);
    await seite.evaluate(() => new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig))));
    const t = await seite.evaluate(() => (globalThis as any).__veilMessung.texte());
    let imPanel = 0;
    let kleinster = Infinity;
    let kleinsterWer = '';
    for (const x of t.aus) {
      if (x.bild) {
        ausnahmen.push(`${r.name} (${schema}): ${x.wer} (${x.bild}), Kontrast ${kontrast(x.text, x.grund).toFixed(2)}`);
        continue;
      }
      const k = kontrast(x.text, x.grund);
      if (k < kleinster) {
        kleinster = k;
        kleinsterWer = x.wer;
      }
      if (x.farbe === leiseFarbe) leise++;
      if (k < 4.5) fehler.push(`${r.name} (${schema}): ${x.wer} Text ${x.farbe} auf Grund rgb(${x.grund.map(Math.round).join(', ')}): Kontrast ${k.toFixed(2)}`);
    }
    imPanel = t.aus.filter((x: { imPanel: boolean; bild: string | null }) => x.imPanel && !x.bild).length; // aus der geprueften Menge, nicht aus allen Textelementen
    if (imPanel < 1) fehler.push(`${r.name} (${schema}): kein geprueftes Element mit Text im Panel`);
    if (t.aus.length < 5) fehler.push(`${r.name} (${schema}): nur ${t.aus.length} gepruefte Elemente im ganzen Bereich`);
    zahlen.push(`${r.name} (${schema}): ${t.aus.length} Elemente geprueft, ${imPanel} im Panel, kleinster Kontrast ${kleinster.toFixed(2)} an ${kleinsterWer}, verworfen ${JSON.stringify(t.verworfen)}`);
    if (mitKarten) {
      const karten = await seite.evaluate(() => (globalThis as any).__veilMessung.karten());
      if (karten.length < 1) fehler.push(`${r.name} (${schema}): keine Karte gemessen`);
      for (const k of karten) if (leuchtdichte(k.grund) < 0.5) fehler.push(`${r.name} (${schema}): ${k.wer} hat im Hellen einen dunklen Grund rgb(${k.grund.map(Math.round).join(', ')}), Leuchtdichte ${leuchtdichte(k.grund).toFixed(3)}`);
      zahlen.push(`${r.name} (${schema}): ${karten.length} Karten`);
    }
  }
  return { fehler, zahlen, leise, ausnahmen };
}

test('E27: hell ist der Grund des body f-grund aus ROSE_HELL und jedes sichtbare Element mit eigenem Text hat Kontrast mindestens 4,5 zu seinem Grund, auch gesperrte und leise Texte, in jedem der acht Bereiche; keine Karte hat einen dunklen Grund; dasselbe mit Pack und im Dunkeln', async () => {
  test.setTimeout(300_000);
  const fehler: string[] = [];
  // hell, ohne Pack: mit den Karten (E17 misst sie im Dunkeln)
  const seite = await frischeSeite();
  try {
    await seite.evaluate(installiereMessung);
    const grund = hexZuRgb(ROSE_HELL['f-grund']!);
    const b = await seite.evaluate(() => ({ hintergrund: getComputedStyle(document.body).backgroundColor, schema: getComputedStyle(document.documentElement).colorScheme }));
    expect(rgbAusCss(b.hintergrund), 'Hintergrund des body ist f-grund (hell)').toEqual(grund);
    expect(b.schema, 'color-scheme enthaelt light').toContain('light');
    const m = await textKontrast(seite, 'hell', true, ROSE_HELL);
    for (const z of m.zahlen) console.log(`E27 ${z}`);
    console.log(`E27 hell: ${m.leise} Elemente mit der Farbe f-text-leise ueber alle Bereiche; Ausnahmen (Text ueber Bild oder Leinwand): ${m.ausnahmen.length}`);
    for (const a of m.ausnahmen) console.log(`E27 Ausnahme ${a}`);
    expect(m.leise, 'mindestens ein Element mit f-text-leise ueber alle Bereiche').toBeGreaterThan(0);
    expect(m.ausnahmen, 'Text ueber Bild oder Leinwand (jede Ausnahme muss benannt und begruendet sein)').toEqual([]);
    fehler.push(...m.fehler);
  } finally {
    await seite.close();
  }
  // hell, mit Pack (alle Freischaltungen wie in E16): die zugeklappten Bereiche sind dann offen
  const mitPack = await frischeSeite({ pack: ALLE });
  try {
    await mitPack.evaluate(installiereMessung);
    const m = await textKontrast(mitPack, 'hell mit Pack', true, ROSE_HELL);
    for (const z of m.zahlen) console.log(`E27 ${z}`);
    console.log(`E27 hell mit Pack: ${m.leise} Elemente mit f-text-leise; Ausnahmen: ${m.ausnahmen.length}`);
    for (const a of m.ausnahmen) console.log(`E27 Ausnahme ${a}`);
    expect(m.ausnahmen, 'mit Pack: Text ueber Bild oder Leinwand').toEqual([]);
    fehler.push(...m.fehler);
  } finally {
    await mitPack.close();
  }
  // dunkel, ohne Pack: dieselbe Messung des Textes
  const nachts = await frischeSeite({ dunkel: true });
  try {
    await nachts.evaluate(installiereMessung);
    const m = await textKontrast(nachts, 'dunkel', false, ROSE_DUNKEL);
    for (const z of m.zahlen) console.log(`E27 ${z}`);
    console.log(`E27 dunkel: ${m.leise} Elemente mit f-text-leise; Ausnahmen: ${m.ausnahmen.length}`);
    for (const a of m.ausnahmen) console.log(`E27 Ausnahme ${a}`);
    // Festlegung 49 Punkt 5: die Messung im Dunkeln ist fest. Der Fund vom 8.12. (input#ausnahme-feld, Platzhalter: hell 4,61 und dunkel 3,78 mit der Vorgabefarbe des Browsers
    // rgb(117, 117, 117)) ist im Produkt behoben (module.css, Platzhalterfarbe f-text-leise); es gibt keine Ausnahme fuer Platzhalter.
    expect(m.ausnahmen, 'dunkel: Text ueber Bild oder Leinwand').toEqual([]);
    fehler.push(...m.fehler);
  } finally {
    await nachts.close();
  }
  expect(fehler).toEqual([]);
});
