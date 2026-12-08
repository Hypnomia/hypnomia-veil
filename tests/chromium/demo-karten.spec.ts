// Chromium: Sperre des Waehlens ohne Pack (Demo, Entscheidung 322, Regeln S1 bis S5, K1, R6, R7), echte Erweiterung, echte Klicks. Ohne Pack sind nur Mosaic, Blur und Censor bars
// NEU waehlbar; die anderen neun Karten und Custom sind `disabled` und haben einen Schau-Knopf. Alles Gespeicherte wirkt wie bisher (die Wirkung prueft demo-wirkung.spec.ts).
// Das Test-Pack "nur da" (tests/gemeinsam/test-pack.mjs) hat keine Freischaltung; das Dummy-Pack (scripts/pack/baue-pack.mjs) hat Mias Gesicht und Sticker.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HINWEIS_MIA_PACK_FEHLT, HINWEIS_PACK_STILE, HINWEIS_WAHL_BLEIBT, HINWEIS_WORT_OHNE_PACK } from '../../src/oberflaeche/gemeinsam';
import { baueTestPackNurDa, TEST_PACK_TITEL } from '../gemeinsam/test-pack.mjs';
import { DUMMY_TITEL, dummyPack, entfernePackUeberOberflaeche as entfernePack, importiere as importiereDatei } from './demo-hilfen';
import { mitReitern, reiter } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');

let profil = '';
let ordner = '';
let context: BrowserContext;
let id = '';
const url = (seite: string) => `chrome-extension://${id}/${seite}`;
const lies = (s: Page, k: string | null) => s.evaluate((x) => (globalThis as any).chrome.storage.local.get(x), k);
const schreibe = (s: Page, o: Record<string, unknown>) => s.evaluate((x) => (globalThis as any).chrome.storage.local.set(x), o);
const entferne = (s: Page, k: string[]) => s.evaluate((x) => (globalThis as any).chrome.storage.local.remove(x), k);
const einst = async (s: Page) => (await lies(s, 'einstellungen')).einstellungen;

const FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 };
const PRESETS = ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker', 'mosaik', 'mosaik-wort', 'blur', 'zensurbalken', 'person-mosaik', 'person-blur'];
const FREI_OHNE_PACK = ['mosaik', 'blur', 'zensurbalken'];
const GESPERRT_OHNE_PACK = PRESETS.filter((k) => !FREI_OHNE_PACK.includes(k)); // neun, dazu Custom
const MIA_UND_STICKER = ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker'];
const VIER_STILE = ['mosaik-wort', 'person-mosaik', 'person-blur'];
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ZONEN_FACE_AN = Object.fromEntries(['eyes', 'mouth', 'face', 'head', ...BEDECKBAR].map((n) => [n, BEDECKBAR.includes(n) ? { an: ['face', 'breast'].includes(n), bedeckt: true } : { an: n === 'face' }]));
const HINTERGRUND_SCHLUESSEL = ['ledger', 'ledgerMinute', 'steigerung', 'gesichterStand', 'besuchZeitplan', 'besuchZuletzt', 'meldungStand', 'blitzZeitplan'];
const speicherAlles = async (s: Page) => {
  const a = (await lies(s, null)) as Record<string, unknown>;
  for (const k of HINTERGRUND_SCHLUESSEL) delete a[k];
  return a;
};

// Frischer Stand: Einstieg fertig, Einstellungen nach Wunsch, ohne Pack; die Seite zeigt den Reiter "Look".
async function oeffneSeite(e: Record<string, unknown> | null, breite = 1400): Promise<Page> {
  const v = await context.newPage();
  await v.goto(url('hilfe.html'));
  await schreibe(v, { einstieg: FERTIG });
  await entferne(v, ['einstellungen', 'pack']);
  if (e) await schreibe(v, { einstellungen: { version: 1, ...e } });
  await v.close();
  const s = mitReitern(await context.newPage());
  await s.setViewportSize({ width: breite, height: 1500 });
  await s.goto(url('options.html'));
  await reiter(s, 'Look');
  await expect(s.locator('#preset-karten input').first()).toBeAttached();
  await s.waitForTimeout(500); // die Seite hat gelesen und gezeichnet; danach darf nichts mehr geschrieben werden
  return s;
}
const karte = (s: Page, k: string) => s.locator(`label.preset-karte:has(#preset-${k})`);
const schauKarte = (s: Page, k: string) => s.locator(`.preset-huelle:has(#preset-${k}) .preset-schau`);
const baustein = (s: Page, zeile: string, wert: string) => s.locator(`#baukasten-${zeile} .v-bk-knopf[data-id="${wert}"]`);
const bausteinSchau = (s: Page, zeile: string, wert: string) => s.locator(`#baukasten-${zeile} .v-bk-schau[data-schau="${wert}"]`);
const schauAngefordert = (s: Page) =>
  s.evaluate(() => {
    const t = document.querySelector('[data-veil-vorschau]')?.getAttribute('data-veil-vorschau');
    return t ? (JSON.parse(t).schauAngefordert as boolean) : false;
  });

// Das Pack ueber die Oberflaeche importieren (der Abgleich loescht eine blosse Kurzfassung): Seite mit Pack, Reiter "Look".
async function mitPackSeite(bytes: Uint8Array, name: string, titel: string, e: Record<string, unknown> | null): Promise<Page> {
  const s = await oeffneSeite(e);
  await importiereDatei(s, ordner, bytes, name, titel);
  await reiter(s, 'Look');
  return s;
}
test.setTimeout(300_000);

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-demo-karten-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-demo-karten-datei-'));
  context = await chromium.launchPersistentContext(profil, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`] });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
});
test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});

test('S1 und K1: ohne Pack genau drei Karten frei, neun plus Custom disabled mit sichtbarem Schau-Knopf; Klicks (auch erzwungen) aendern den Speicher nicht', async () => {
  const s = await oeffneSeite({ preset: 'mosaik' });
  await expect(s.locator('input[name="preset"]')).toHaveCount(13);
  for (const k of FREI_OHNE_PACK) {
    await expect(s.locator(`#preset-${k}`)).toBeEnabled();
    await expect(schauKarte(s, k)).toBeHidden();
  }
  for (const k of [...GESPERRT_OHNE_PACK, 'custom']) {
    await expect(s.locator(`#preset-${k}`), k).toBeDisabled();
    await expect(karte(s, k), k).toHaveClass(/gesperrt/);
    await expect(schauKarte(s, k), k).toBeVisible();
  }
  // Satz unter der Wahl: der Hinweis nennt beides (Mia und Gesicht, dazu Whole person, Words und Custom)
  await expect(s.locator('#preset-pack-hinweis')).toHaveText(`${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
  const vor = await speicherAlles(s);
  for (const k of [...GESPERRT_OHNE_PACK, 'custom']) {
    await karte(s, k).click({ force: true });
    await s.locator(`#preset-${k}`).click({ force: true });
    await s.locator(`#preset-${k}`).focus();
    await s.keyboard.press('Space');
    await s.waitForTimeout(80);
    expect(await speicherAlles(s), `Klick auf ${k}`).toEqual(vor);
    // der Schau-Knopf waehlt nicht: er startet nur die Schau (nichts wird gespeichert, nichts gesendet)
    await schauKarte(s, k).click();
    await expect.poll(() => schauAngefordert(s), { timeout: 30_000 }).toBe(true);
    expect(await speicherAlles(s), `Schau von ${k}`).toEqual(vor);
    await s.locator('.v-vorschau-zurueck').click({ timeout: 60_000 }).catch(() => undefined);
    await expect.poll(() => schauAngefordert(s)).toBe(false);
  }
  expect((await einst(s)).preset).toBe('mosaik');
  // die freie Karte waehlt wie immer
  await karte(s, 'blur').click();
  await expect.poll(async () => (await einst(s)).preset).toBe('blur');
  await karte(s, 'zensurbalken').click();
  await expect.poll(async () => (await einst(s)).preset).toBe('zensurbalken');
  await karte(s, 'mosaik').click();
  await expect.poll(async () => (await einst(s)).preset).toBe('mosaik');
  await s.close();
});

// M13 (Fund des Pruefers): die Schutzabfragen `waehlbar(...)` in `beiWahl` und `beiCustom` (entrypoints/options/grund.ts) und in `beiWahl` des Einstiegs (interview.ts) halten die Wahl auf, wenn jemand
// das Attribut `disabled` mit den Entwicklerwerkzeugen entfernt. Je Stelle ein eigener Test, damit jede Abfrage ihren Waechter hat.
// Ein Klick wie mit den Entwicklerwerkzeugen: das Radio selbst (Click und change), ohne die Bedienbarkeitspruefung von Playwright (die Karte traegt `gesperrt`).
const klickeProgrammatisch = (s: Page, id: string) => s.evaluate((i) => (document.getElementById(i) as HTMLInputElement).click(), id);
const entsperre = (s: Page, id: string) =>
  s.evaluate((i) => {
    const e = document.getElementById(i) as HTMLInputElement;
    e.disabled = false;
    e.removeAttribute('disabled');
  }, id);

test('M13 beiWahl: person-blur ohne Pack, disabled per Skript entfernt, dann gewaehlt: der Speicher bleibt gleich, die Karte ist nicht gewaehlt', async () => {
  const s = await oeffneSeite({ preset: 'mosaik' });
  const vor = await speicherAlles(s);
  await entsperre(s, 'preset-person-blur');
  await expect(s.locator('#preset-person-blur')).toBeEnabled();
  await klickeProgrammatisch(s, 'preset-person-blur');
  await s.waitForTimeout(500);
  expect(await speicherAlles(s)).toEqual(vor);
  expect((await einst(s)).preset).toBe('mosaik');
  await expect(s.locator('#preset-person-blur')).not.toBeChecked();
  await expect(s.locator('#preset-mosaik')).toBeChecked();
  await s.close();
});

test('M13 beiCustom: die Karte Custom ohne Pack, disabled per Skript entfernt, dann gewaehlt: der Speicher bleibt gleich, die Karte ist nicht gewaehlt', async () => {
  const s = await oeffneSeite({ preset: 'mosaik' });
  const vor = await speicherAlles(s);
  await entsperre(s, 'preset-custom');
  await expect(s.locator('#preset-custom')).toBeEnabled();
  await klickeProgrammatisch(s, 'preset-custom');
  await s.waitForTimeout(500);
  expect(await speicherAlles(s)).toEqual(vor);
  expect((await einst(s)).preset).toBe('mosaik');
  await expect(s.locator('#preset-custom')).not.toBeChecked();
  await s.close();
});

test('S4: gespeichertes Custom ohne Pack: kein Knopf des Baukastens und nicht der Schalter Words schreibt etwas; Zonen bleiben schreibbar; Karte angehakt und disabled mit dem Satz R6', async () => {
  const s = await oeffneSeite({ preset: 'custom', custom: { gesicht: 'blur', flaeche: 'mosaik', woerter: true }, zonen: ZONEN_FACE_AN });
  // R6: die gespeicherte Wahl steht angehakt UND gesperrt da, mit dem Satz
  await expect(s.locator('#preset-custom')).toBeChecked();
  await expect(s.locator('#preset-custom')).toBeDisabled();
  await expect(karte(s, 'custom')).toHaveClass(/gesperrt/);
  await expect(schauKarte(s, 'custom')).toBeVisible();
  // Custom mit Woertern ohne Pack: W21 ("my word is MIA") geht vor R6 (hinweise.ts), der allgemeine Satz ist verborgen; R6 mit Woerter aus steht im Test W5 unten
  await expect(s.locator('#wort-ohne-pack')).toHaveText(HINWEIS_WORT_OHNE_PACK);
  await expect(s.locator('#preset-pack-hinweis')).toBeHidden();
  await expect(s.locator('#preset-custom-ort')).toBeVisible();
  await expect(s.locator('#baukasten-face .v-hinweis')).toHaveText(HINWEIS_WAHL_BLEIBT);
  // alle Knoepfe beider Zeilen disabled, der Schalter Words nicht bedienbar
  for (const zeile of ['face', 'flaeche']) {
    const knoepfe = s.locator(`#baukasten-${zeile} .v-bk-knopf`);
    const n = await knoepfe.count();
    expect(n).toBeGreaterThan(3);
    for (let i = 0; i < n; i++) await expect(knoepfe.nth(i)).toBeDisabled();
  }
  await expect(s.locator('#baukasten-woerter .v-schalter-knopf')).toHaveAttribute('aria-disabled', 'true');
  // Schau-Knoepfe behalten nur die Bausteine, die sie heute schon haben (Mias Gesicht, Sticker)
  await expect(bausteinSchau(s, 'face', 'mia')).toBeVisible();
  await expect(bausteinSchau(s, 'face', 'sticker')).toBeVisible();
  await expect(bausteinSchau(s, 'flaeche', 'sticker')).toBeVisible();
  await expect(bausteinSchau(s, 'face', 'blur')).toBeHidden();
  await expect(bausteinSchau(s, 'flaeche', 'mosaik')).toBeHidden();
  const vor = await speicherAlles(s);
  for (const zeile of ['face', 'flaeche']) {
    const knoepfe = s.locator(`#baukasten-${zeile} .v-bk-knopf`);
    for (let i = 0; i < (await knoepfe.count()); i++) await knoepfe.nth(i).click({ force: true });
  }
  await s.locator('#baukasten-woerter .v-schalter-knopf').click({ force: true });
  await s.locator('#baukasten-woerter .v-schalter-knopf').focus();
  await s.keyboard.press('Space');
  await s.waitForTimeout(400);
  expect(await speicherAlles(s)).toEqual(vor);
  // Zonen ("What I cover") bleiben frei schreibbar
  await reiter(s, 'What I cover');
  const gesicht = (await einst(s)).zonen.face.an as boolean;
  await s.locator(`#zonen-wahl [data-id="${gesicht ? 'koerper' : 'koerper-gesicht'}"]`).click();
  await expect.poll(async () => (await einst(s)).zonen.face.an).toBe(!gesicht);
  expect((await einst(s)).preset).toBe('custom');
  expect((await einst(s)).custom).toEqual({ gesicht: 'blur', flaeche: 'mosaik', woerter: true });
  // der Schalter Eye bar bleibt frei schreibbar
  await reiter(s, 'Look');
  await s.locator('#augenbalken').click();
  await expect.poll(async () => (await einst(s)).augenbalken).toBe(true);
  await s.close();
});

test('S4 und W5: gespeichertes Custom ohne Pack: bei Face aus sagt die Zeile Face "Faces stay open", bei Eye bar der Bar-Satz (Saetze, die sagen, dass nichts verdeckt wird, weichen nie); mit Face an und deckendem Baustein steht der Satz R6', async () => {
  const faceAus = { ...ZONEN_FACE_AN, face: { an: false } };
  const custom = { gesicht: 'blur', flaeche: 'mosaik', woerter: false };
  // Face aus, Eye bar aus: "Nothing"
  let s = await oeffneSeite({ preset: 'custom', custom, zonen: faceAus, augenbalken: false });
  await expect(s.locator('#baukasten-face .v-hinweis')).toHaveText('Faces stay open. Face is off in your zones.');
  await s.close();
  // Face aus, Eye bar an: "Bar"
  s = await oeffneSeite({ preset: 'custom', custom, zonen: faceAus, augenbalken: true });
  await expect(s.locator('#baukasten-face .v-hinweis')).toHaveText('Just a black bar over the eyes. The rest of the face stays open.');
  await s.close();
  // Face an mit deckendem Baustein: der Satz R6
  s = await oeffneSeite({ preset: 'custom', custom, zonen: ZONEN_FACE_AN, augenbalken: false });
  await expect(s.locator('#baukasten-face .v-hinweis')).toHaveText(HINWEIS_WAHL_BLEIBT);
  // Custom ohne Woerter: der Satz R6 steht unter der Wahl (kein W21)
  // E9d (Demo C1, Bauplan 5.2): der Satz R6 steht genau einmal, unter der angehakten Karte (#preset-wahl-bleibt); der Satz unter der Wahl bleibt dann verborgen.
  await expect(s.locator('#preset-wahl-bleibt')).toBeVisible();
  await expect(s.locator('#preset-wahl-bleibt')).toHaveText(HINWEIS_WAHL_BLEIBT);
  await expect(s.locator('#preset-pack-hinweis')).toBeHidden();
  await expect(s.locator('#wort-ohne-pack')).toBeHidden();
  await s.close();
});

test('R6 und R7: gespeichertes person-blur ohne Pack: Karte angehakt und disabled, Satz R6, Wechsel auf Blur geht, zurueck nicht', async () => {
  const s = await oeffneSeite({ preset: 'person-blur' });
  await expect(s.locator('#preset-person-blur')).toBeChecked();
  await expect(s.locator('#preset-person-blur')).toBeDisabled();
  await expect(karte(s, 'person-blur')).toHaveClass(/gesperrt/);
  await expect(schauKarte(s, 'person-blur')).toBeVisible();
  // E9d (Demo C1, Bauplan 5.2): der Satz R6 steht genau einmal, unter der angehakten Karte (#preset-wahl-bleibt); der Satz unter der Wahl bleibt dann verborgen.
  await expect(s.locator('#preset-wahl-bleibt')).toBeVisible();
  await expect(s.locator('#preset-wahl-bleibt')).toHaveText(HINWEIS_WAHL_BLEIBT);
  await expect(s.locator('#preset-pack-hinweis')).toBeHidden();
  await expect(s.locator('#preset-mosaik')).not.toBeChecked(); // nie die Karte von Mosaik: die gespeicherte Wahl wirkt selbst
  // ein Klick auf die gesperrte (angehakte) Karte aendert nichts
  const vor = await speicherAlles(s);
  await karte(s, 'person-blur').click({ force: true });
  await s.waitForTimeout(300);
  expect(await speicherAlles(s)).toEqual(vor);
  // Wechsel auf Blur geht
  await karte(s, 'blur').click();
  await expect.poll(async () => (await einst(s)).preset).toBe('blur');
  await expect(s.locator('#preset-blur')).toBeChecked();
  await expect(s.locator('#preset-person-blur')).toBeDisabled();
  await expect(s.locator('#preset-person-blur')).not.toBeChecked();
  await expect(s.locator('#preset-pack-hinweis')).toHaveText(`${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
  // zurueck geht nicht (auch nicht erzwungen)
  const nach = await speicherAlles(s);
  await karte(s, 'person-blur').click({ force: true });
  await s.waitForTimeout(300);
  expect(await speicherAlles(s)).toEqual(nach);
  expect((await einst(s)).preset).toBe('blur');
  await s.close();
});

test('R6: gespeichertes mia-wort ohne Pack: wie bisher Mosaik angehakt, Satz der Mia-Sperre statt R6', async () => {
  const s = await oeffneSeite({ preset: 'mia-wort' });
  await expect(s.locator('#preset-mosaik')).toBeChecked();
  await expect(s.locator('#preset-mia-wort')).toBeDisabled();
  await expect(s.locator('#preset-pack-hinweis')).not.toHaveText(HINWEIS_WAHL_BLEIBT);
  await expect(s.locator('#preset-wahl-bleibt')).toBeHidden();
  await s.close();
});

test('S2: mit einem Pack ohne Freischaltung sind die vier Stile und Custom waehlbar, Mia und Sticker nicht; mit Patch auch Mia, mit beiden alle', async () => {
  const s = await mitPackSeite(await baueTestPackNurDa(), 'nur-da.miapack', TEST_PACK_TITEL, { preset: 'mosaik' });
  try {
    expect((await lies(s, 'pack')).pack.freischaltungen).toEqual([]);
    expect((await einst(s)).preset).toBe('mosaik'); // ohne stil:mia-patch stellt der Import nichts um
    for (const k of [...FREI_OHNE_PACK, ...VIER_STILE, 'custom']) await expect(s.locator(`#preset-${k}`), k).toBeEnabled();
    for (const k of MIA_UND_STICKER) await expect(s.locator(`#preset-${k}`), k).toBeDisabled();
    for (const k of [...VIER_STILE, 'custom']) await expect(schauKarte(s, k), k).toBeHidden();
    for (const k of MIA_UND_STICKER) await expect(schauKarte(s, k), k).toBeVisible();
    // gewaehlt wird wirklich: person-blur, dann Custom (mit allen Baukasten-Knoepfen frei bis auf Mia und Sticker)
    await karte(s, 'person-blur').click();
    await expect.poll(async () => (await einst(s)).preset).toBe('person-blur');
    await expect(s.locator('#preset-pack-hinweis')).not.toHaveText(HINWEIS_WAHL_BLEIBT);
    await expect(s.locator('#preset-wahl-bleibt')).toBeHidden();
    await karte(s, 'mosaik-wort').click();
    await expect.poll(async () => (await einst(s)).preset).toBe('mosaik-wort');
    await karte(s, 'custom').click();
    await expect.poll(async () => (await einst(s)).preset).toBe('custom');
    for (const w of ['nothing', 'bar', 'mosaik', 'blur', 'schwarz']) await expect(baustein(s, 'face', w), w).toBeEnabled();
    for (const w of ['schwarz', 'mosaik', 'blur']) await expect(baustein(s, 'flaeche', w), w).toBeEnabled();
    await expect(baustein(s, 'face', 'mia')).toBeDisabled();
    await expect(baustein(s, 'face', 'sticker')).toBeDisabled();
    await expect(baustein(s, 'flaeche', 'sticker')).toBeDisabled();
    await baustein(s, 'flaeche', 'blur').click();
    await expect.poll(async () => (await einst(s)).custom.flaeche).toBe('blur');
    await baustein(s, 'face', 'schwarz').click();
    await expect.poll(async () => (await einst(s)).custom.gesicht).toBe('schwarz');
    await entfernePack(s);
    // R7: der Stil bleibt, bis er gewechselt wird (das Pack ist weg, Custom und seine Mischung bleiben stehen)
    expect((await einst(s)).preset).toBe('custom');
    expect((await einst(s)).custom).toMatchObject({ gesicht: 'schwarz', flaeche: 'blur' });
    await expect(s.locator('#preset-custom')).toBeChecked();
    await expect(s.locator('#preset-custom')).toBeDisabled();
    // Pack mit Patch, ohne Sticker
    await importiereDatei(s, ordner, await dummyPack({ ohneSticker: true }), 'dummy-ohne-sticker.miapack', DUMMY_TITEL);
    await reiter(s, 'Look');
    for (const k of ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', ...FREI_OHNE_PACK, ...VIER_STILE, 'custom']) await expect(s.locator(`#preset-${k}`), k).toBeEnabled();
    for (const k of ['mia-sticker', 'sticker']) await expect(s.locator(`#preset-${k}`), k).toBeDisabled();
    await entfernePack(s);
    await importiereDatei(s, ordner, await dummyPack(), 'dummy.miapack', DUMMY_TITEL);
    await reiter(s, 'Look');
    for (const k of [...PRESETS, 'custom']) await expect(s.locator(`#preset-${k}`), k).toBeEnabled();
  } finally {
    await s.close();
  }
});

// ---------- S5: dieselbe Sperre im Einstieg (Willkommensseite, Seite Style des Interviews) ----------
async function interviewStil(e: Record<string, unknown> | null, pack: unknown | null): Promise<Page> {
  const v = await context.newPage();
  await v.goto(url('hilfe.html'));
  await schreibe(v, { einstieg: FERTIG });
  await entferne(v, ['einstellungen', 'pack']);
  if (e) await schreibe(v, { einstellungen: { version: 1, ...e } });
  if (pack) await schreibe(v, { pack });
  await v.close();
  const w = mitReitern(await context.newPage());
  await w.setViewportSize({ width: 1280, height: 900 });
  await w.goto(url('willkommen.html#interview'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  await w.locator('#iv-weiter').click();
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-3');
  await expect(w.locator('#iv-preset-karten input[name="iv-preset"]').first()).toBeAttached();
  await w.waitForTimeout(400);
  return w;
}
const ivKarte = (w: Page, k: string) => w.locator(`#iv-preset-karten label.preset-karte:has(#iv-preset-${k})`);
const ivSchau = (w: Page, k: string) => w.locator(`#iv-preset-karten .preset-huelle:has(#iv-preset-${k}) .preset-schau`);

test('S5: der Einstieg zeigt dieselbe Sperre: drei Karten frei, neun disabled mit Schau, Klick aendert den Speicher nicht; mit Pack ohne Freischaltung die vier Stile frei', async () => {
  const w = await interviewStil({ preset: 'mosaik' }, null);
  const v = await context.newPage();
  await v.goto(url('hilfe.html'));
  try {
    await expect(w.locator('#iv-preset-karten input[name="iv-preset"]')).toHaveCount(12); // im Einstieg keine Karte Custom
    for (const k of FREI_OHNE_PACK) await expect(w.locator(`#iv-preset-${k}`), k).toBeEnabled();
    for (const k of GESPERRT_OHNE_PACK) {
      await expect(w.locator(`#iv-preset-${k}`), k).toBeDisabled();
      await expect(ivSchau(w, k), k).toBeVisible();
    }
    await expect(w.locator('#iv-stil-sperre')).toHaveText(`${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`);
    const vor = await speicherAlles(v);
    for (const k of GESPERRT_OHNE_PACK) {
      await ivKarte(w, k).click({ force: true });
      await w.locator(`#iv-preset-${k}`).click({ force: true });
      await w.waitForTimeout(60);
      expect(await speicherAlles(v), `Klick auf ${k}`).toEqual(vor);
      await ivSchau(w, k).click();
      await w.waitForTimeout(150);
      expect(await speicherAlles(v), `Schau von ${k}`).toEqual(vor);
    }
    // eine freie Karte waehlt
    await ivKarte(w, 'blur').click();
    await expect.poll(async () => (await einst(v)).preset).toBe('blur');
    // mit einem Pack ohne Freischaltung: die vier Stile frei, Mia und Sticker nicht
    await schreibe(v, { pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 0, groesse: 1, importiert: 1 } });
    for (const k of [...FREI_OHNE_PACK, ...VIER_STILE]) await expect(w.locator(`#iv-preset-${k}`), k).toBeEnabled();
    for (const k of MIA_UND_STICKER) await expect(w.locator(`#iv-preset-${k}`), k).toBeDisabled();
    await ivKarte(w, 'person-mosaik').click();
    await expect.poll(async () => (await einst(v)).preset).toBe('person-mosaik');
  } finally {
    await v.close();
    await w.close();
  }
});

test('M13 Einstieg: eine gesperrte Karte (person-blur) im Einstieg ohne Pack, disabled per Skript entfernt, dann gewaehlt: der Speicher bleibt gleich', async () => {
  const w = await interviewStil({ preset: 'mosaik' }, null);
  const v = await context.newPage();
  await v.goto(url('hilfe.html'));
  try {
    const vor = await speicherAlles(v);
    await entsperre(w, 'iv-preset-person-blur');
    await expect(w.locator('#iv-preset-person-blur')).toBeEnabled();
    await klickeProgrammatisch(w, 'iv-preset-person-blur');
    await w.waitForTimeout(500);
    expect(await speicherAlles(v)).toEqual(vor);
    expect((await einst(v)).preset).toBe('mosaik');
    await expect(w.locator('#iv-preset-person-blur')).not.toBeChecked();
  } finally {
    await v.close();
    await w.close();
  }
});

test('S5 und R6: gespeichertes person-blur im Einstieg ohne Pack: angehakt und disabled, Satz R6', async () => {
  const w = await interviewStil({ preset: 'person-blur' }, null);
  try {
    await expect(w.locator('#iv-preset-person-blur')).toBeChecked();
    await expect(w.locator('#iv-preset-person-blur')).toBeDisabled();
    await expect(w.locator('#iv-stil-sperre')).toHaveText(HINWEIS_WAHL_BLEIBT);
    await expect(w.locator('#iv-preset-mosaik')).not.toBeChecked();
  } finally {
    await w.close();
  }
});

// ---------- Popup: die Zeile unter dem Stil ----------
test('Popup: gespeichertes person-blur ohne Pack zeigt den Satz R6 (der Stil gilt weiter), gespeichertes mia-wort den bisherigen Satz mit "Until then I use Mosaic."', async () => {
  const v = await context.newPage();
  await v.goto(url('hilfe.html'));
  await schreibe(v, { einstieg: FERTIG });
  await entferne(v, ['einstellungen', 'pack']);
  await schreibe(v, { einstellungen: { version: 1, preset: 'person-blur' } });
  const p = await context.newPage();
  try {
    await p.goto(url('popup.html'));
    await expect(p.locator('#preset-name')).toHaveText('Whole person, blur');
    await expect(p.locator('#pack-hinweis')).toHaveText(HINWEIS_WAHL_BLEIBT);
    await schreibe(v, { einstellungen: { version: 1, preset: 'mia-wort' } });
    await expect(p.locator('#preset-name')).toHaveText('Mosaic');
    await expect(p.locator('#pack-hinweis')).toHaveText(`${HINWEIS_MIA_PACK_FEHLT} Until then I use Mosaic.`);
    await schreibe(v, { einstellungen: { version: 1, preset: 'blur' } });
    await expect(p.locator('#pack-hinweis')).not.toHaveText(HINWEIS_WAHL_BLEIBT);
    // mit einem Pack: der Stil bleibt, der Satz R6 geht
    await schreibe(v, { einstellungen: { version: 1, preset: 'person-blur' }, pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 0, groesse: 1, importiert: 1 } });
    await expect(p.locator('#pack-hinweis')).not.toHaveText(HINWEIS_WAHL_BLEIBT);
    await expect(p.locator('#preset-name')).toHaveText('Whole person, blur');
  } finally {
    await p.close();
    await v.close();
  }
});
