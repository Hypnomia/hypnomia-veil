// Chromium: Auftrag E (Einstieg, Session 11). Testbau: nach der Installation gilt der Einstieg als erledigt und nichts oeffnet sich;
// `einstieg-test` setzt zurueck und oeffnet. Ganzer Durchgang mit echten Klicks, Ueberspringen, "I’m not", Popup-Hinweis, #interview, 360 px.
import { HINWEIS_FACE_EIN, HINWEIS_PACK_OHNE_STICKER } from '../../src/oberflaeche/gemeinsam';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../../src/einstieg/texte';
import { STANDARD } from '../../src/einstellungen';
import { FEHLER_SPEICHERN, stimmungsWort } from '../../src/oberflaeche/gemeinsam';
import { mitReitern } from './einstellungen-ordnung';
import { MESS_QUELLE, wertungRing, type FokusMass } from '../gemeinsam/optik-mess-b.mjs';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');

let profil = '';
let context: BrowserContext;
let id = '';
let messzahl = 0; // Zahl der gegen den Speicher geprueften Wirkungen

const url = (seite: string) => `chrome-extension://${id}/${seite}`;
const lies = (seite: Page, k: string) =>
  seite.evaluate(async (k) => ((await (globalThis as any).chrome.storage.local.get(k)) as Record<string, any>)[k], k);
const schreibe = (seite: Page, o: Record<string, unknown>) => seite.evaluate((o) => (globalThis as any).chrome.storage.local.set(o), o);
const entferne = (seite: Page, k: string[]) => seite.evaluate((k) => (globalThis as any).chrome.storage.local.remove(k), k);
const sende = (seite: Page, n: Record<string, unknown>) =>
  seite.evaluate((n) => (globalThis as any).chrome.runtime.sendMessage({ ziel: 'hintergrund', typ: 'einstieg-test', ...n }), n);
// Ein Pack im Speicher (Fund 7, E4e I1: mit Pack beim Einstieg hat das Interview 6 Seiten, ohne 4).
const PACK_KURZ = { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 };
const einst = async (s: Page) => (await lies(s, 'einstellungen')) ?? {};
// Schalter aus den Bausteinen (E4e): ein Knopf mit role="switch", geklickt wird der Knopf selbst.
const schalter = (s: Page, feld: string) => s.locator(feld).click();
// Karte einer Wahlgruppe der Bausteine (data-id) und Stufe der Stimmung.
const karte = (s: Page, gruppe: string, kartenId: string) => s.locator(`#${gruppe} [data-id="${kartenId}"]`);
const stufe = (s: Page, name: string) => s.locator('#iv-stimmung-wahl .v-stufe', { hasText: new RegExp(`^${name}$`) });
const exaktOeffnen = (s: Page) => s.locator('#iv-stimmung-wahl .v-auf-kopf').click();

// Eine Verwaltungsseite der Erweiterung, auf der Nachrichten und Speicher erreichbar sind.
async function verwaltung(seite = 'options.html'): Promise<Page> {
  const s = mitReitern(await context.newPage());
  await s.goto(url(seite));
  return s;
}

// Setzt den Einstieg zurueck und liefert die neu geoeffnete Willkommensseite.
async function oeffneNeu(v: Page): Promise<Page> {
  const neu = context.waitForEvent('page');
  const antwort = await sende(v, { zuruecksetzen: true, oeffne: true });
  expect(antwort.ok).toBe(true);
  expect(typeof antwort.tabId).toBe('number');
  const w = await neu;
  await w.waitForLoadState('domcontentloaded');
  await expect(w.locator('#schritt-titel')).toBeVisible();
  return w;
}

// Interview mit sechs Seiten, aber ohne Pack danach: das Pack liegt beim Eintritt im Speicher (Fund 7) und wird gleich wieder entfernt,
// damit die Hinweise "ohne Pack" auf Seite 5 und 6 sichtbar sind.
async function interviewSechs(v: Page, breite?: number): Promise<Page> {
  await schreibe(v, FERTIG);
  await schreibe(v, { pack: PACK_KURZ });
  const w = mitReitern(await context.newPage());
  if (breite) await w.setViewportSize({ width: breite, height: 700 });
  await w.goto(url('willkommen.html#interview'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 6));
  await entferne(v, ['pack']);
  return w;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-einstieg-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
});

test.afterAll(async () => {
  console.log(`chromium: einstieg ${messzahl} Wirkungen im Speicher gemessen`);
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

test('Testbau: Installation schreibt den Einstieg als erledigt, nichts oeffnet sich, einstieg-test setzt zurueck', async () => {
  const v = await verwaltung();
  await expect.poll(async () => (await lies(v, 'einstieg'))?.interview, { timeout: 15_000 }).toBe('uebersprungen');
  const s = await lies(v, 'einstieg');
  expect([s.warnung, s.alter, s.einwilligung]).toEqual([true, true, true]);
  expect(context.pages().filter((p) => p.url().includes('willkommen.html'))).toHaveLength(0);
  expect((await sende(v, { zuruecksetzen: true })).ok).toBe(true);
  const z = await lies(v, 'einstieg');
  expect([z.warnung, z.alter, z.einwilligung, z.interview, z.zeit]).toEqual([false, false, false, 'offen', null]);
  messzahl += 2;
  await v.close();
});

test('ganzer Durchgang mit echten Klicks: Einstellungen wie gewaehlt, einstieg fertig, interview fertig', async () => {
  // Die Verwaltungsseite ist hier nicht die Einstellungsseite, damit "All settings" eine neue Seite oeffnet (sonst springt Chrome zur offenen).
  const v = await verwaltung('popup.html');
  await entferne(v, ['einstellungen', 'pack', 'quizWarnungGesehen', 'spiraleWarnungGesehen']);
  await schreibe(v, { pack: PACK_KURZ }); // mit Pack beim Einstieg: sechs Seiten
  const w = await oeffneNeu(v);
  // a. Warnung
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'warnung');
  await expect(w.locator('#warnung-kern')).toHaveText(TEXT.warnungKern);
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(1, 9));
  await w.locator('#warnung-ok').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).warnung).toBe(true);
  expect(await lies(v, 'quizWarnungGesehen')).toBe(true);
  expect(await lies(v, 'spiraleWarnungGesehen')).toBe(true);
  messzahl += 3;
  // b. 18+
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  expect((await lies(v, 'einstieg')).alter).toBe(false);
  await w.locator('#alter-ja').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).alter).toBe(true);
  messzahl++;
  // c. Einwilligung
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'einwilligung');
  await expect(w.locator('#einwilligung-punkte li')).toHaveCount(TEXT.einwilligungPunkte.length);
  expect((await lies(v, 'einstieg')).einwilligung).toBe(false);
  await w.locator('#einwilligung-ok').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).einwilligung).toBe(true);
  const stand = await lies(v, 'einstieg');
  expect(typeof stand.zeit).toBe('number');
  expect(stand.interview).toBe('offen');
  messzahl += 3;
  // d1. Zones (E4e I2): der Standard markiert "Body"
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 6)); // Fund 19
  await expect(w.locator('#etappen li[aria-current="step"]')).toHaveText(TEXT.etappen.interview);
  await expect(w.locator('#iv-zurueck')).toHaveCount(0);
  await expect(w.locator('.iv-schritte li')).toHaveText(TEXT.schritteNamen); // sechs Schritte mit Pack
  await entferne(v, ['pack']); // ab hier wie ohne Pack; die Zahl der Seiten bleibt bei 6
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 6));
  await expect(karte(w, 'iv-zonen-wahl', 'koerper')).toHaveAttribute('aria-checked', 'true');
  await karte(w, 'iv-zonen-wahl', 'alles').click();
  await expect.poll(async () => Object.values((await einst(v)).zonen).every((z: any) => z.an)).toBe(true);
  await karte(w, 'iv-zonen-wahl', 'koerper-gesicht').click();
  await expect.poll(async () => (await einst(v)).zonen.face.an).toBe(true);
  expect((await einst(v)).zonen.feet.an).toBe(false);
  messzahl += 3;
  await w.locator('#iv-weiter').click();
  // d2. Clothes (I2): bei gemischtem Stand (Standard) ist keine Antwort markiert, der Hinweis nennt den gespeicherten Stand
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2');
  await expect(w.locator('#iv-kleidung-frage [role="radio"][aria-checked="true"]')).toHaveCount(0);
  await expect(w.locator('#iv-kleidung-frage .v-hinweis')).toContainText('Genitals');
  await karte(w, 'iv-kleidung-frage', 'auch-bedeckt').click();
  await expect.poll(async () => (await einst(v)).zonen.feet.bedeckt).toBe(true);
  await expect.poll(async () => (await einst(v)).zonen.breast.bedeckt).toBe(true);
  expect((await einst(v)).zonen.face.an).toBe(true); // Kleidung aendert nie ein `an`
  await karte(w, 'iv-kleidung-frage', 'haut').click();
  await expect.poll(async () => (await einst(v)).zonen.breast.bedeckt).toBe(false);
  await karte(w, 'iv-kleidung-frage', 'auch-bedeckt').click();
  await expect.poll(async () => (await einst(v)).zonen.breast.bedeckt).toBe(true);
  messzahl += 5;
  // Zurueck und wieder vor: Seite 1 zeigt die gespeicherten Werte
  await w.locator('#iv-zurueck').click();
  await expect(karte(w, 'iv-zonen-wahl', 'koerper-gesicht')).toHaveAttribute('aria-checked', 'true');
  await w.locator('#iv-weiter').click();
  await expect(karte(w, 'iv-kleidung-frage', 'auch-bedeckt')).toHaveAttribute('aria-checked', 'true');
  await w.locator('#iv-weiter').click();
  // d3. Style (Stilkarten und Eye bar wie heute)
  await expect(w.locator('#iv-preset-mosaik')).toBeChecked();
  await expect(w.locator('#iv-preset-mia-wort')).toBeDisabled();
  // Demo-Sperre (Entscheidung 322): ohne Pack sind auch mosaik-wort, person-mosaik und person-blur gesperrt
  for (const k of ['mosaik-wort', 'person-mosaik', 'person-blur']) await expect(w.locator(`#iv-preset-${k}`)).toBeDisabled();
  await expect(w.locator('#iv-stil-sperre')).toBeVisible();
  await expect(w.locator('#iv-preset-karten input[name="iv-preset"]')).toHaveCount(12); // dieselben Karten wie auf der Einstellungsseite
  await w.locator('label', { has: w.locator('#iv-preset-blur') }).click();
  await expect.poll(async () => (await einst(v)).preset).toBe('blur');
  await expect(w.locator('.iv-vorschau .v-vorschau-etikett')).toHaveText('Blur'); // der Platz der Vorschau folgt dem gespeicherten Stil
  // Eye bar (E4c): ein Schalter unter dem Raster, aendert nur sich selbst
  await expect(w.locator('#iv-augenbalken')).not.toBeChecked();
  await schalter(w, '#iv-augenbalken');
  await expect.poll(async () => (await einst(v)).augenbalken).toBe(true);
  expect((await einst(v)).preset).toBe('blur');
  await schalter(w, '#iv-augenbalken');
  await expect.poll(async () => (await einst(v)).augenbalken).toBe(false);
  await expect(w.locator('#iv-ruhig')).toHaveCount(0); // Calm mode steht mit Pack auf der letzten Seite (Fund 23)
  // Mit Pack werden die Presets mit meinem Gesicht waehlbar und der Hinweis verschwindet (folgt dem Speicher)
  await schreibe(v, { pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: ['stil:mia-patch'], bilder: 1, groesse: 1, importiert: 1 } });
  await expect(w.locator('#iv-preset-mia-wort')).toBeEnabled();
  // Pack ohne Sticker (wie vor 1.0): die Sticker-Karten bleiben gesperrt, der Hinweis sagt es
  await expect(w.locator('#iv-preset-sticker')).toBeDisabled();
  await expect(w.locator('#iv-preset-mia-sticker')).toBeDisabled();
  await expect(w.locator('#iv-stil-sperre')).toHaveText(HINWEIS_PACK_OHNE_STICKER);
  await schreibe(v, { pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: ['stil:mia-patch', 'zensur:sticker'], bilder: 1, sticker: 1, groesse: 1, importiert: 1 } });
  await expect(w.locator('#iv-preset-sticker')).toBeEnabled();
  await expect(w.locator('#iv-stil-sperre')).toBeHidden();
  // Face steht aus: das Mia-Preset schaltet es ein
  const vorMia = await einst(v);
  await schreibe(v, { einstellungen: { ...vorMia, zonen: { ...vorMia.zonen, face: { an: false } } } });
  await w.locator('label', { has: w.locator('#iv-preset-mia-wort') }).click();
  await expect.poll(async () => (await einst(v)).preset).toBe('mia-wort');
  // Entscheidung der Inhaberin: das Mia-Preset schaltet Face ein, mit kurzem Hinweis
  await expect.poll(async () => (await einst(v)).zonen.face.an).toBe(true);
  await expect(w.locator('#iv-stil-face')).toHaveText(HINWEIS_FACE_EIN);
  await expect(w.locator('#iv-preset-karten')).toHaveAttribute('role', 'radiogroup');
  await expect(w.locator('#iv-preset-karten')).toHaveAttribute('aria-labelledby', 'schritt-titel');
  await entferne(v, ['pack']);
  await expect(w.locator('#iv-preset-mia-wort')).toBeDisabled();
  await expect(w.locator('#iv-preset-mosaik')).toBeChecked();
  // Das Pack ist direkt aus dem Speicher weg (nicht ueber entfernePack): der gespeicherte Stil bleibt, also stellen wir ihn ausdruecklich auf Blur.
  await w.locator('label', { has: w.locator('#iv-preset-blur') }).click();
  await expect.poll(async () => (await einst(v)).preset).toBe('blur');
  messzahl += 6;
  await w.locator('#iv-weiter').click();
  // d4. Mood (I4): Stufen mit Namen, "Exact value", Strict als Schalter
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-4');
  await expect(stufe(w, stimmungsWort(0.1))).toHaveAttribute('aria-checked', 'true');
  await stufe(w, stimmungsWort(0.22)).click();
  await expect.poll(async () => (await einst(v)).schwelle).toBe(0.22);
  await exaktOeffnen(w);
  await w.locator('#iv-stimmung-wahl input[type=range]').fill('0.2');
  await expect.poll(async () => (await einst(v)).schwelle).toBe(0.2);
  await schalter(w, '#iv-strict');
  await expect.poll(async () => (await einst(v)).strict).toBe(true);
  messzahl += 3;
  await w.locator('#iv-weiter').click();
  // d5. Adult sites (I5, I5a): das Pack fehlt hier, also die Form ohne Freischaltung: Off und On waehlbar, die drei Stufen gesperrt
  await expect(w.locator('#iv-ohne-pack')).toBeVisible();
  await expect(karte(w, 'iv-erw-wahl', 'on')).toHaveAttribute('aria-checked', 'true'); // Standard: an
  await karte(w, 'iv-erw-wahl', 'off').click();
  await expect.poll(async () => (await einst(v)).erwachsen.an).toBe(false);
  expect((await einst(v)).erwachsen.stufe).toBe(STANDARD.erwachsen.stufe); // Off laesst die Stufe stehen
  await karte(w, 'iv-erw-wahl', 'on').click();
  await expect.poll(async () => (await einst(v)).erwachsen.an).toBe(true);
  messzahl += 3;
  await w.locator('#iv-weiter').click();
  // d6. Extras (I6): Calm mode oben, Flash words als Auswahl; Leerlauf, Zeiger und Ton werden nicht mehr gefragt
  await expect(w.locator('#iv-weiter')).toHaveText(TEXT.fertig);
  await schalter(w, '#iv-ruhig');
  await expect.poll(async () => (await einst(v)).ruhig).toBe(true);
  await w.locator('#iv-blitz').selectOption('oft');
  await expect.poll(async () => (await einst(v)).kontrolle.blitz).toBe('oft');
  for (const weg of ['#iv-leerlauf', '#iv-cursor', '#iv-ton', '#iv-verweigern', '#iv-erw-ersatz', '#iv-erw-an', '#iv-bedeckt']) await expect(w.locator(weg)).toHaveCount(0);
  messzahl += 2;
  // Abschluss
  await w.locator('#iv-weiter').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).interview).toBe('fertig');
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  await expect(w.locator('#fortschritt-zeile')).toBeHidden();
  messzahl++;
  // "All settings" geht im selben Tab zur Einstellungsseite (Fund 22), "Back" fuehrt zum Abschluss zurueck
  const seitenVorher = context.pages().length;
  await w.locator('#ende-einstellungen').click();
  await w.waitForURL(/options\.html$/);
  expect(context.pages().length).toBe(seitenVorher);
  await w.goBack();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  // "Add the Mia Pack" fuehrt zum Pack-Abschnitt, ebenfalls im selben Tab
  await w.locator('#ende-pack').click();
  await w.waitForURL(/options\.html#neu$/);
  expect(context.pages().length).toBe(seitenVorher);
  messzahl += 3;
  // Einstellungen blieben wie gewaehlt
  const e = await einst(v);
  // Was gefragt wurde, steht wie gewaehlt; was nicht mehr gefragt wird, bleibt beim Standard (I7).
  expect([e.schwelle, e.strict, e.preset, e.ruhig, e.erwachsen.an, e.kontrolle.blitz]).toEqual([0.2, true, 'blur', true, true, 'oft']);
  expect([e.erwachsen.komplettErsatz, e.quiz.verweigern, e.kontrolle.leerlauf, e.kontrolle.cursor, e.ton.an]).toEqual([
    STANDARD.erwachsen.komplettErsatz, STANDARD.quiz.verweigern, STANDARD.kontrolle.leerlauf, STANDARD.kontrolle.cursor, STANDARD.ton.an,
  ]);
  for (const p of context.pages()) if (p !== v) await p.close();
  await v.close();
});

test('Ueberspringen: interview uebersprungen, Einstellungen unveraendert, Gate und Einwilligung nie', async () => {
  const v = await verwaltung();
  await entferne(v, ['einstellungen', 'pack']);
  const w = await oeffneNeu(v);
  await expect(w.locator('#iv-ueberspringen')).toHaveCount(0); // am Gate gibt es kein Ueberspringen
  await w.locator('#warnung-ok').click();
  await w.locator('#alter-ja').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'einwilligung');
  await expect(w.locator('#iv-ueberspringen')).toHaveCount(0);
  await w.locator('#einwilligung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  // Erst eine Antwort geben, dann auf Seite 2 ueberspringen: die gesetzten Einstellungen bleiben, es wird nichts zurueckgesetzt.
  await karte(w, 'iv-zonen-wahl', 'alles').click();
  await expect.poll(async () => Object.values((await einst(v)).zonen).every((z: any) => z.an)).toBe(true);
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2'); // ohne Pack gibt es nur vier Seiten (Fund 7)
  const vorher = await lies(v, 'einstellungen');
  expect(Object.values(vorher.zonen).every((z: any) => z.an)).toBe(true);
  await w.locator('#iv-ueberspringen').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).interview).toBe('uebersprungen');
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  expect(await lies(v, 'einstellungen')).toEqual(vorher);
  messzahl += 5;
  await w.close();
  await v.close();
});

test('"I’m not" speichert nichts und bietet kein Weiter; "Not now" speichert die Einwilligung nicht', async () => {
  const v = await verwaltung();
  const w = await oeffneNeu(v);
  await w.locator('#warnung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  const vorher = await lies(v, 'einstieg');
  await w.locator('#alter-nein').click();
  await expect(w.locator('#alter-absage')).toBeVisible();
  await expect(w.locator('#alter-entfernen')).toHaveText(TEXT.entfernenChrome);
  await expect(w.locator('#alter-ja')).toBeHidden();
  await w.waitForTimeout(300);
  expect(await lies(v, 'einstieg')).toEqual(vorher);
  expect((await lies(v, 'einstieg')).alter).toBe(false);
  // Neu laden: die Seite fragt wieder (nichts gemerkt)
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  await w.locator('#alter-ja').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'einwilligung');
  const davor = await lies(v, 'einstieg');
  const zu = w.waitForEvent('close');
  await w.locator('#einwilligung-nein').click();
  await zu;
  expect(await lies(v, 'einstieg')).toEqual(davor);
  expect(davor.einwilligung).toBe(false);
  messzahl += 3;
  await v.close();
});

test('Popup: Hinweis "Meet Mia" bei offenem Einstieg sichtbar, bei fertigem weg, Knopf oeffnet die Willkommensseite', async () => {
  const v = await verwaltung();
  await sende(v, { zuruecksetzen: true });
  const p = mitReitern(await context.newPage());
  await p.goto(url('popup.html'));
  await expect(p.locator('#einstieg-hinweis')).toBeVisible();
  await expect(p.locator('#einstieg-knopf')).toHaveText('Meet Mia');
  const neu = context.waitForEvent('page');
  await p.locator('#einstieg-knopf').click();
  const w = await neu;
  await w.waitForLoadState('domcontentloaded');
  expect(w.url()).toContain('willkommen.html');
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'warnung');
  messzahl += 2;
  const p2 = mitReitern(await context.newPage());
  await p2.goto(url('popup.html'));
  await expect(p2.locator('#einstieg-hinweis')).toBeVisible();
  // Ist die Willkommensseite schon offen, holt "Meet Mia" sie nach vorn und oeffnet keine zweite
  const zaehle = () => context.pages().filter((s) => s.url().includes('willkommen.html')).length;
  expect(zaehle()).toBe(1);
  const pz = mitReitern(await context.newPage());
  await pz.goto(url('popup.html'));
  await expect(pz.locator('#einstieg-knopf')).toBeVisible();
  await pz.locator('#einstieg-knopf').click(); // das Popup schliesst sich danach selbst
  await v.waitForTimeout(1000);
  expect(zaehle()).toBe(1);
  messzahl++;
  // Fertig im Speicher: der offene Hinweis verschwindet von selbst
  await schreibe(v, { einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });
  await expect(p2.locator('#einstieg-hinweis')).toBeHidden();
  const p3 = mitReitern(await context.newPage());
  await p3.goto(url('popup.html'));
  await expect(p3.locator('#einstieg-hinweis')).toBeHidden();
  messzahl += 2;
  for (const s of context.pages()) if (s !== v) await s.close();
  await v.close();
});

test('Adresse: #interview springt bei fertigem Einstieg ins Interview, sonst zum Gate; Zonen ohne Wahl waehlen nichts vor', async () => {
  const v = await verwaltung();
  await schreibe(v, { einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });
  await entferne(v, ['einstellungen']);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html#interview'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  // Neuladen mitten im Interview bleibt auf der Seite
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2');
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2');
  // Interview erneut aufgerufen und ueberspringen: 'fertig' bleibt 'fertig'
  await w.locator('#iv-ueberspringen').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  expect((await lies(v, 'einstieg')).interview).toBe('fertig');
  messzahl += 2;
  await w.goto(url('willkommen.html'));
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  // Zonen, die zu keiner Wahl passen
  await schreibe(v, { einstellungen: { version: 1, zonen: { eyes: { an: true } } } });
  await w.goto(url('willkommen.html#interview'));
  await w.reload();
  await expect(w.locator('#iv-zonen-wahl .v-hinweis')).toHaveText(TEXT.wahlKeine);
  for (const f of ['koerper', 'koerper-gesicht', 'alles']) await expect(karte(w, 'iv-zonen-wahl', f)).toHaveAttribute('aria-checked', 'false');
  await karte(w, 'iv-zonen-wahl', 'koerper').click();
  await expect.poll(async () => (await einst(v)).zonen.eyes.an).toBe(false);
  await expect(w.locator('#iv-zonen-wahl .v-hinweis')).toHaveCount(0);
  messzahl += 4;
  // Einstieg offen: #interview kommt nicht am Gate vorbei
  await sende(v, { zuruecksetzen: true });
  await w.goto(url('willkommen.html#interview'));
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'warnung');
  messzahl++;
  await entferne(v, ['einstellungen']);
  await w.close();
  await v.close();
});

test('360 px: kein waagrechtes Scrollen in keinem Schritt', async () => {
  const v = await verwaltung();
  await schreibe(v, { einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });
  await schreibe(v, { pack: PACK_KURZ }); // sechs Seiten; unten wird das Pack entfernt, damit die Pack-Hinweise mitgemessen werden
  const w = mitReitern(await context.newPage());
  await w.setViewportSize({ width: 360, height: 700 });
  await w.goto(url('willkommen.html#interview'));
  let geprueft = 0;
  for (let i = 1; i <= 6; i++) {
    await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', `interview-${i}`);
    if (i === 1) await entferne(v, ['pack']);
    const m = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    expect(m.s, `Seite ${i}`).toBeLessThanOrEqual(m.c);
    geprueft++;
    await w.locator('#iv-weiter').click();
  }
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  {
    const m = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    expect(m.s, 'ende').toBeLessThanOrEqual(m.c);
    geprueft++;
  }
  // Fehlerzeile sichtbar (Speichern scheitert) auf Seite 4 (Strict), auch beim zweiten Fehler
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  for (let i = 0; i < 3; i++) await w.locator('#iv-weiter').click();
  await expect(w.locator('#iv-strict')).toBeVisible();
  await w.evaluate(() => {
    (globalThis as any).chrome.storage.local.set = () => Promise.reject(new Error('voll'));
  });
  await schalter(w, '#iv-strict');
  await expect(w.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
  await schalter(w, '#iv-strict');
  await expect(w.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
  {
    const m = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    expect(m.s, 'fehler').toBeLessThanOrEqual(m.c);
    geprueft++;
  }
  await sende(v, { zuruecksetzen: true });
  await w.reload();
  for (const s of ['warnung', 'alter', 'einwilligung']) {
    await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', s);
    const m = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    expect(m.s, s).toBeLessThanOrEqual(m.c);
    geprueft++;
    if (s === 'alter') {
      await w.locator('#alter-nein').click();
      await expect(w.locator('#alter-zurueck')).toBeVisible();
      const a = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
      expect(a.s, 'absage').toBeLessThanOrEqual(a.c);
      geprueft++;
      await w.locator('#alter-zurueck').click();
    }
    await w.locator(s === 'warnung' ? '#warnung-ok' : s === 'alter' ? '#alter-ja' : '#einwilligung-ok').click();
  }
  console.log(`chromium: einstieg 360 px, ${geprueft} Schritte ohne Ueberlauf`);
  messzahl += geprueft;
  await entferne(v, ['einstellungen']);
  await w.close();
  await v.close();
});

// ---------- Session 12, Auftrag W: UX-Funde ----------

const FERTIG = { einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } };
const PACK = { pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } };
// Kontrast nach WCAG aus berechneten Farben (rgb/rgba-Text), im Seitenkontext.
const kontrast = (s: Page, css: string, vorn: 'color' | 'borderTopColor' | 'backgroundColor', hinten: string) =>
  s.evaluate(
    ([css, vorn, hinten]) => {
      const rgb = (t: string) => (t.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (c: number[]) => {
        const l = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
        return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!;
      };
      const e = document.querySelector(css) as HTMLElement;
      const a = lum(rgb(getComputedStyle(e)[vorn as 'color']));
      const b = lum(rgb(hinten.startsWith('#') ? hinten.match(/\w\w/g)!.map((h) => String(parseInt(h, 16))).join(' ') : getComputedStyle(e).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    },
    [css, vorn, hinten] as const,
  );

// Kontrast gegen den ECHTEN Hintergrund: das erste Elternelement mit deckendem Grund (berechnete Farbe), bei `eigener` der Grund des Elements selbst.
// Die Seite folgt dem System (hell und dunkel); die Schwellen bleiben, gemessen wird in beiden Faellen mit `emulateMedia`.
const kontrastGrund = (s: Page, css: string, vorn: 'color' | 'borderTopColor' | 'backgroundColor') =>
  s.evaluate(
    ([css, vorn]) => {
      const teile = (t: string) => (t.match(/[\d.]+/g) ?? []).map(Number);
      const lum = (c: number[]) => {
        const l = c.slice(0, 3).map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
        return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!;
      };
      const e = document.querySelector(css) as HTMLElement;
      let g: HTMLElement | null = e.parentElement;
      let hinten: number[] | null = null;
      while (g) {
        const c = teile(getComputedStyle(g).backgroundColor);
        if (c.length >= 3 && (c.length < 4 || c[3]! > 0)) {
          hinten = c;
          break;
        }
        g = g.parentElement;
      }
      if (!hinten) throw new Error(`kein deckender Grund hinter ${css}`);
      const a = lum(teile(getComputedStyle(e)[vorn as 'color']));
      const b = lum(hinten);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    },
    [css, vorn] as const,
  );

test('Fund 2 und 18: Einwilligungsseite sagt, was schon laeuft und was bei "Not now" gilt; "I tapped the wrong one" fuehrt zur Frage zurueck', async () => {
  const v = await verwaltung();
  const w = await oeffneNeu(v);
  await w.locator('#warnung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  const vorher = await lies(v, 'einstieg');
  await w.locator('#alter-nein').click();
  await expect(w.locator('#alter-absage')).toBeVisible();
  await expect(w.locator('#alter-zurueck')).toHaveText(TEXT.alterZurueck);
  await w.locator('#alter-zurueck').click();
  await expect(w.locator('#alter-frage')).toBeVisible();
  await expect(w.locator('#alter-absage')).toBeHidden();
  await expect(w.locator('#alter-ja')).toBeFocused();
  await expect(w.locator('#fortschritt-zeile')).toBeVisible();
  expect(await lies(v, 'einstieg')).toEqual(vorher);
  messzahl += 3;
  await w.locator('#alter-ja').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'einwilligung');
  await expect(w.locator('#einwilligung-laeuft')).toHaveText(TEXT.einwilligungLaeuft);
  await expect(w.locator('#einwilligung-nein-hinweis')).toHaveText(TEXT.einwilligungNeinHinweis);
  await expect(w.locator('#einwilligung-nein')).toHaveAttribute('aria-describedby', 'einwilligung-nein-hinweis');
  messzahl += 3;
  await w.close();
  await v.close();
});

test('Wiederholen: "Question n of 6", Stimmung mit genauem Wert, Hinweis und Pack-Link auf Seite 5 und 6, Calm mode nur auf Seite 6, kein Ueberspringen auf Seite 6', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  await schreibe(v, PACK); // mit Pack beim Eintritt: sechs Fragen; nach Seite 1 faellt das Pack weg, damit die Pack-Hinweise sichtbar sind
  await schreibe(v, { einstellungen: { version: 1, schwelle: 0.2, kontrolle: { werbung: true } } }); // Werbung ist ab Werk aus (Opt-in), hier an, damit die Zeile alle drei nennt
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html#interview'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  await entferne(v, ['pack']);
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 6)); // Fund 19
  await expect(w.locator('#fortschritt')).toHaveAttribute('max', '6');
  await expect(w.locator('#iv-ueberspringen')).toBeVisible();
  await w.locator('#iv-weiter').click();
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#iv-ruhig')).toHaveCount(0); // Fund 23: nicht auf der Stil-Seite, wenn das Interview sechs Seiten hat
  await w.locator('#iv-weiter').click();
  // Seite 4: der gespeicherte Zwischenwert 0.2 markiert keine Stufe, "Exact value" ist offen und zeigt ihn genau (E4d2 F3), nichts wird geschrieben
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-4');
  await expect(w.locator('#iv-stimmung-wahl .v-stufe[aria-checked="true"]')).toHaveCount(0);
  await expect(w.locator('#iv-stimmung-wahl .v-wert')).toHaveText('0.2');
  await expect(w.locator('#iv-stimmung-wahl input[type=range]')).toBeVisible();
  await w.locator('#iv-stimmung-wahl input[type=range]').fill('0.11');
  await expect(w.locator('#iv-stimmung-wahl .v-wert')).toHaveText('0.11');
  await expect.poll(async () => (await einst(v)).schwelle).toBe(0.11);
  messzahl += 5;
  await w.locator('#iv-weiter').click();
  // Seite 5: Satz und Link (Fund 4)
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-5');
  await expect(w.locator('#iv-ohne-pack')).toContainText(TEXT.ohnePack5);
  await expect(w.locator('#iv-pack-link')).toHaveText(TEXT.packLink);
  await expect(w.locator('#iv-pack-link')).toHaveAttribute('href', `chrome-extension://${id}/options.html#neu`);
  messzahl += 3;
  await w.locator('#iv-weiter').click();
  // Seite 6
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(6, 6));
  await expect(w.locator('#iv-ohne-pack')).toContainText(TEXT.ohnePack6);
  const alle = [TEXT.auchAnNamen.werbung, TEXT.auchAnNamen.tabtitel, TEXT.auchAnNamen.meldungen];
  await expect(w.locator('#iv-auch-an')).toContainText(TEXT.auchAn(alle)); // Fund 3
  await expect(w.locator('#iv-auch-an-link')).toHaveText(TEXT.auchAnLink); // Fund 21
  await expect(w.locator('#iv-auch-an-link')).toHaveAttribute('href', `chrome-extension://${id}/options.html#kontrolle`);
  await expect(w.locator('#iv-auch-an-link')).toHaveAttribute('target', '_blank');
  await expect(w.locator('#iv-ohne-pack')).not.toContainText(TEXT.auchAnNamen.werbung);
  // Die Zeile folgt dem Speicher: ist etwas ausgeschaltet, wird es nicht genannt
  await schreibe(v, { einstellungen: { version: 1, kontrolle: { werbung: false, tabtitel: true, meldungen: false } } });
  await expect(w.locator('#iv-auch-an')).toContainText(TEXT.auchAn([TEXT.auchAnNamen.tabtitel]));
  await schreibe(v, { einstellungen: { version: 1, kontrolle: { werbung: false, tabtitel: false, meldungen: false } } });
  await expect(w.locator('#iv-auch-an')).toBeHidden();
  await schreibe(v, { einstellungen: { version: 1, kontrolle: { werbung: true } } });
  await expect(w.locator('#iv-auch-an')).toContainText(TEXT.auchAn(alle));
  await expect(w.locator('#iv-ueberspringen')).toHaveCount(0); // Fund 20
  await expect(w.locator('.ueberspringen')).toHaveCount(0);
  await schalter(w, '#iv-ruhig'); // Fund 23
  await expect.poll(async () => (await einst(v)).ruhig).toBe(true);
  messzahl += 5;
  // Mit Pack verschwindet der Link
  await schreibe(v, PACK);
  await expect(w.locator('#iv-ohne-pack')).toBeHidden();
  await entferne(v, ['pack']);
  await expect(w.locator('#iv-ohne-pack')).toBeVisible();
  messzahl += 1;
  await entferne(v, ['einstellungen']);
  await w.close();
  await v.close();
});

test('Abschluss: Satz folgt dem Pack (Fund 21)', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  await entferne(v, ['pack']);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  await expect(w.locator('#ende-text')).toHaveText(TEXT.endeText);
  await expect(w.locator('#ende-pack')).toHaveText(TEXT.endePack);
  await expect(w.locator('#ende-pack')).toHaveAttribute('data-groesse', /^(gross|haupt)$/); // Fund 1: ohne Pack der Hauptknopf (Rose: data-groesse statt Klasse gross)
  await schreibe(v, PACK);
  await expect(w.locator('#ende-text')).toHaveText(TEXT.endeTextMitPack);
  await expect(w.locator('#ende-pack')).toBeHidden();
  await entferne(v, ['pack']);
  await expect(w.locator('#ende-text')).toHaveText(TEXT.endeText);
  messzahl += 5;
  await w.close();
  await v.close();
});

test('Fund 26: scheitert das Speichern, steht der Fehlersatz da und jedes Element springt auf den gespeicherten Stand (Strict, Stimmung, Zonen)', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  await entferne(v, ['einstellungen']);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html#interview'));
  await w.evaluate(() => {
    (globalThis as any).chrome.storage.local.set = () => Promise.reject(new Error('Speicher voll'));
  });
  // Zones
  await karte(w, 'iv-zonen-wahl', 'alles').click();
  await expect(w.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
  await expect(karte(w, 'iv-zonen-wahl', 'koerper')).toHaveAttribute('aria-checked', 'true');
  await expect(karte(w, 'iv-zonen-wahl', 'alles')).toHaveAttribute('aria-checked', 'false');
  for (let i = 0; i < 3; i++) await w.locator('#iv-weiter').click();
  // Mood und Strict (Seite 4)
  await expect(w.locator('#iv-strict')).not.toBeChecked();
  await schalter(w, '#iv-strict');
  await expect(w.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
  await expect(w.locator('#iv-strict')).not.toBeChecked();
  expect((await einst(v)).strict ?? false).toBe(false);
  await stufe(w, stimmungsWort(0.22)).click();
  await expect(stufe(w, stimmungsWort(0.1))).toHaveAttribute('aria-checked', 'true');
  await expect(w.locator('#iv-stimmung-wahl input[type=range]')).toHaveValue('0.1');
  expect((await einst(v)).schwelle ?? 0.1).toBe(0.1);
  messzahl += 6;
  await w.close();
  await v.close();
});

test('Kontrast (Fund 9 und 10): kleine Knoepfe mindestens 4,5:1, Schalterbahn aus und Feldraender mindestens 3:1, gegen die echten Hintergruende, hell und dunkel', async () => {
  const v = await verwaltung();
  const w = await interviewSechs(v);
  const ergebnis: string[] = [];
  for (const schema of ['light', 'dark'] as const) {
    await w.emulateMedia({ colorScheme: schema });
    await w.waitForTimeout(600); // Farbuebergang abwarten, dann messen
    // beim zweiten Durchgang stehen wir auf Seite 6: zurueck bis Seite 1
    while ((await w.locator('#schritt').getAttribute('data-schritt')) !== 'interview-1') await w.locator('#iv-zurueck').click();
    // "Skip the rest" ist ein Textlink ohne eigenen Grund: gemessen gegen den Grund der Karte dahinter
    const knopf = await kontrastGrund(w, '#iv-ueberspringen', 'color');
    expect(knopf, `${schema} Knopf`).toBeGreaterThanOrEqual(4.5);
    const rand = await kontrastGrund(w, '.v-wahl-karte', 'borderTopColor'); // Seite 1: Wahlkarten
    expect(rand, `${schema} Rand`).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 2; i++) await w.locator('#iv-weiter').click(); // Seite 3: Eye bar (Schalter)
    // Rose: die Bahn aus zeigt sich ueber ihren Rand (Flaeche wie der Grund): gemessen wird eine Bahn, die wirklich aus ist, und ihr Rand ist breiter als 0
    const BAHN_AUS = '.v-schalter-knopf[aria-checked="false"] .v-bahn';
    await expect(w.locator(BAHN_AUS).first(), `${schema} Seite 3 hat eine Bahn aus`).toBeVisible();
    expect(await w.locator(BAHN_AUS).first().evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth)), `${schema} Bahn aus: Randbreite`).toBeGreaterThan(0);
    const bahn = await kontrastGrund(w, BAHN_AUS, 'borderTopColor');
    expect(bahn, `${schema} Bahn`).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 3; i++) await w.locator('#iv-weiter').click(); // Seite 6: Auswahlfeld
    const feld = await kontrastGrund(w, '#iv-blitz', 'borderTopColor');
    expect(feld, `${schema} Feld`).toBeGreaterThanOrEqual(3);
    ergebnis.push(`${schema}: Knopf ${knopf.toFixed(2)}, Bahn ${bahn.toFixed(2)}, Rand ${rand.toFixed(2)}, Feld ${feld.toFixed(2)}`);
    messzahl += 4;
  }
  console.log(`chromium: einstieg Kontrast gegen echte Hintergruende, ${ergebnis.join(' | ')}`);
  await w.close();
  await v.close();
});

test('Fund N9: Unterzeile der gewaehlten Karte mindestens 4,5:1 auf dem Kartengrund', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html#interview'));
  for (const schema of ['light', 'dark'] as const) {
  await w.emulateMedia({ colorScheme: schema });
  await w.waitForTimeout(600); // die Farben laufen nach dem Wechsel kurz in den neuen Stand (Uebergang der Karten), erst danach messen
  const m = await w.evaluate(() => {
    const rgb = (t: string) => (t.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const lum = (c: number[]) => {
      const l = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
      return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!;
    };
    const kontr = (a: string, b: string) => {
      const x = lum(rgb(a)), y = lum(rgb(b));
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const out: number[] = [];
    document.querySelectorAll('.v-wahl-karte[aria-checked="true"]').forEach((l) => {
      const sm = l.querySelector('.v-wahl-satz');
      if (!sm) return;
      out.push(kontr(getComputedStyle(sm).color, getComputedStyle(l).backgroundColor));
    });
    return out;
  });
  expect(m.length, schema).toBeGreaterThan(0);
  for (const k of m) expect(k, schema).toBeGreaterThanOrEqual(4.5);
  console.log(`chromium: einstieg N9 Kontrast gewaehlte Unterzeile ${schema} ${m.map((k) => k.toFixed(2)).join(', ')}`);
  messzahl += m.length;
  }
  await w.close();
  await v.close();
});

test('Fund N10: bei 360 px sind Auswahlen, Knoepfe, Schalter, Regler und der Pack-Link mindestens 44 px hoch', async () => {
  const v = await verwaltung();
  const w = await interviewSechs(v, 360);
  const hoehen: string[] = [];
  for (let i = 1; i <= 6; i++) {
    await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', `interview-${i}`);
    const kleinste = await w.evaluate(() => {
      const ziele = [...document.querySelectorAll<HTMLElement>('#schritt button, #schritt select, #schritt input[type=range], #schritt #iv-pack-link')];
      return ziele
        .filter((e) => e.offsetParent !== null)
        .map((e) => ({ id: e.id || e.className || e.tagName, h: e.getBoundingClientRect().height }));
    });
    for (const z of kleinste) expect(z.h, `Seite ${i}: ${z.id}`).toBeGreaterThanOrEqual(43.99);
    if (kleinste.length) hoehen.push(`${i}:${Math.min(...kleinste.map((z) => z.h)).toFixed(1)}`);
    messzahl += kleinste.length;
    if (i === 5) await expect(w.locator('#iv-pack-link')).toBeVisible();
    if (i < 6) await w.locator('#iv-weiter').click();
  }
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  const ende = await w.evaluate(() => [...document.querySelectorAll<HTMLElement>('#schritt button')].filter((e) => e.offsetParent !== null).map((e) => e.getBoundingClientRect().height));
  for (const h of ende) expect(h).toBeGreaterThanOrEqual(43.99);
  const m = await w.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  expect(m.s).toBeLessThanOrEqual(m.c);
  console.log(`chromium: einstieg N10 kleinste Trefferhoehe je Seite ${hoehen.join(' ')}, Ende ${Math.min(...ende).toFixed(1)}, scrollWidth ${m.s} von ${m.c}`);
  messzahl += ende.length;
  await w.close();
  await v.close();
});

test('Fund N11: Link "Add the Mia Pack" oeffnet einen neuen Tab mit options.html#neu, der Interview-Tab bleibt auf seiner Seite', async () => {
  const v = await verwaltung();
  const w = await interviewSechs(v);
  for (let i = 0; i < 4; i++) await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-5');
  const vorher = context.pages().length;
  const neu = context.waitForEvent('page');
  await w.locator('#iv-pack-link').click();
  const n = await neu;
  await n.waitForLoadState('domcontentloaded');
  await n.waitForURL(/options\.html#neu$/);
  expect(context.pages().length).toBe(vorher + 1);
  expect(w.url()).toContain('willkommen.html');
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-5');
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(5, 6));
  console.log(`chromium: einstieg N11 Tabs ${vorher} auf ${context.pages().length}, neuer Tab ${n.url().split('/').pop()}, Interview-Tab bleibt ${w.url().split('/').pop()}`);
  messzahl += 4;
  await n.close();
  await w.close();
  await v.close();
});

test('Fund N12: beim Wiederholen fuehrt "All settings" am Ende im selben Tab zur Einstellungsseite, kein zweiter Tab', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html#interview'));
  for (let i = 0; i < 4; i++) await w.locator('#iv-weiter').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  const vorher = context.pages().length;
  await w.locator('#ende-einstellungen').click();
  await w.waitForURL(/options\.html$/);
  expect(context.pages().length).toBe(vorher);
  console.log(`chromium: einstieg N12 Tabs ${vorher} auf ${context.pages().length}, Ziel ${w.url().split('/').pop()}`);
  messzahl += 2;
  await w.close();
  await v.close();
});

test('Fund 7, 8 und 19: ohne Pack vier Fragen mit Calm mode auf Seite 3, Etappen unter der Bahn, "Calm mode on, then continue" auf der Warnseite', async () => {
  const v = await verwaltung('popup.html');
  await entferne(v, ['einstellungen', 'pack', 'quizWarnungGesehen', 'spiraleWarnungGesehen']);
  const w = await oeffneNeu(v);
  // Warnseite: zwei gleich starke Knoepfe, Etappen mit der aktuellen fett
  await expect(w.locator('#warnung-ok')).toHaveAttribute('data-groesse', /^(gross|haupt)$/); // Rose: data-groesse statt Klasse gross
  await expect(w.locator('#warnung-ruhig')).toHaveAttribute('data-groesse', /^(gross|haupt)$/);
  // Fund 8: gleich stark heisst gleiche Groesse UND gleiche Art (Calm mode ist die vorsichtigere Wahl und darf nicht schwaecher aussehen)
  const okGroesse = await w.locator('#warnung-ok').getAttribute('data-groesse');
  await expect(w.locator('#warnung-ruhig')).toHaveAttribute('data-groesse', okGroesse!);
  await expect(w.locator('#warnung-ok')).toHaveAttribute('data-art', 'voll');
  await expect(w.locator('#warnung-ruhig')).toHaveAttribute('data-art', 'voll');
  await expect(w.locator('#warnung-ruhig')).toHaveText(TEXT.warnungRuhig);
  await expect(w.locator('#etappen li')).toHaveText([TEXT.etappen.warnung, TEXT.etappen.alter, TEXT.etappen.einwilligung, TEXT.etappen.interview]);
  await expect(w.locator('#etappen li[aria-current="step"]')).toHaveText(TEXT.etappen.warnung);
  // Rose: das staerkste Gewicht im Text ist --v-gw-stark (600). Die aktuelle Etappe wiegt mindestens 600, mehr als jede andere, und ist aria-current.
  const gewichte = await w.locator('#etappen li').evaluateAll((l) => l.map((e) => ({ jetzt: e.getAttribute('aria-current') === 'step', w: Number(getComputedStyle(e).fontWeight) })));
  const aktuell = gewichte.filter((g) => g.jetzt);
  expect(aktuell).toHaveLength(1);
  expect(aktuell[0]!.w).toBeGreaterThanOrEqual(600);
  for (const g of gewichte.filter((g) => !g.jetzt)) expect(aktuell[0]!.w).toBeGreaterThan(g.w);
  expect(((await einst(v)) as any).ruhig ?? false).toBe(false);
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(1, 7)); // ohne Pack: 3 Gate-Schritte + 4 Fragen
  await w.locator('#warnung-ruhig').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  await expect.poll(async () => (await einst(v)).ruhig).toBe(true);
  expect((await lies(v, 'einstieg')).warnung).toBe(true);
  expect(await lies(v, 'quizWarnungGesehen')).toBe(true);
  await expect(w.locator('#etappen li[aria-current="step"]')).toHaveText(TEXT.etappen.alter);
  await w.locator('#alter-ja').click();
  await expect(w.locator('#etappen li[aria-current="step"]')).toHaveText(TEXT.etappen.einwilligung);
  await w.locator('#einwilligung-ok').click();
  // vier Fragen
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 4));
  await expect(w.locator('.iv-schritte li')).toHaveText(TEXT.schritteNamen.slice(0, 4));
  await expect(w.locator('#etappen li[aria-current="step"]')).toHaveText(TEXT.etappen.interview);
  await expect(w.locator('#iv-ueberspringen')).toBeVisible();
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(2, 4));
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(3, 4));
  // Calm mode steht auf der Stil-Seite (Seite 3) und ist schon an (Warnseite), ausschalten wird gespeichert
  await expect(w.locator('#iv-ruhig')).toBeChecked();
  await schalter(w, '#iv-ruhig');
  await expect.poll(async () => (await einst(v)).ruhig).toBe(false);
  await schalter(w, '#iv-ruhig');
  await expect.poll(async () => (await einst(v)).ruhig).toBe(true);
  await w.locator('#iv-weiter').click();
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(4, 4));
  await expect(w.locator('#iv-weiter')).toHaveText(TEXT.fertig);
  await expect(w.locator('#iv-ueberspringen')).toHaveCount(0);
  await w.locator('#iv-weiter').click();
  await expect.poll(async () => (await lies(v, 'einstieg')).interview).toBe('fertig');
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  messzahl += 8;
  // Wer mit Pack kommt, bekommt alle sechs Fragen und Calm mode erst auf Seite 6; "I understand" laesst Calm mode aus
  await entferne(v, ['einstellungen']);
  await schreibe(v, { pack: PACK_KURZ });
  const w2 = await oeffneNeu(v);
  await w2.locator('#warnung-ok').click();
  await expect(w2.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  expect(((await einst(v)) as any).ruhig ?? false).toBe(false);
  await w2.locator('#alter-ja').click();
  await w2.locator('#einwilligung-ok').click();
  await expect(w2.locator('#fortschritt-text')).toHaveText(TEXT.frageVon(1, 6));
  await w2.locator('#iv-weiter').click();
  await w2.locator('#iv-weiter').click();
  await expect(w2.locator('#iv-ruhig')).toHaveCount(0);
  messzahl += 3;
  await entferne(v, ['pack']);
  for (const p of context.pages()) if (p !== v) await p.close();
  await v.close();
});

test('Fund 3: Abschluss zeigt Anheften, Pause mit Kuerzel und Ausprobieren, Hilfe-Link und Pack-Knopf', async () => {
  const v = await verwaltung();
  await schreibe(v, FERTIG);
  await entferne(v, ['pack']);
  const w = mitReitern(await context.newPage());
  await w.goto(url('willkommen.html'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'ende');
  await expect(w.locator('#ende-liste li')).toHaveCount(3);
  await expect(w.locator('#ende-pin')).toContainText(TEXT.endePinTitel);
  await expect(w.locator('#ende-pin')).toContainText(TEXT.endePinChrome); // Chromium: Puzzle-Teil neben der Adressleiste
  await expect(w.locator('#ende-pin-link')).toHaveAttribute('href', 'hilfe.html#pin');
  await expect(w.locator('#ende-pin-link')).toHaveAttribute('target', '_blank');
  await expect(w.locator('#ende-pin-link')).toHaveAttribute('rel', 'noopener');
  await expect(w.locator('#ende-pause')).toContainText(TEXT.endePauseTitel);
  // Das Kuerzel kommt aus browser.commands (in Chromium im Testbau gesetzt); steht keines da, bleibt das Popup
  const kuerzel = await w.evaluate(async () => {
    const alle = await (globalThis as any).chrome.commands.getAll();
    return (alle.find((c: any) => c.name === 'pause-umschalten')?.shortcut as string | undefined) ?? '';
  });
  await expect(w.locator('#ende-pause')).toContainText(kuerzel ? TEXT.endePauseKuerzel(kuerzel) : TEXT.endePauseNurPopup);
  await expect(w.locator('#ende-versuch')).toContainText(TEXT.endeVersuch);
  await expect(w.locator('#ende-hilfe')).toHaveText(TEXT.endeHilfe);
  await expect(w.locator('#ende-hilfe')).toHaveAttribute('href', 'hilfe.html');
  await expect(w.locator('#ende-pack')).toHaveText('Get the Mia Pack');
  messzahl += 9;
  await w.close();
  await v.close();
});

test('Fund 20: bei 360 px ist Mias Bild ein Band von hoechstens 160 px, "I agree" liegt hoch', async () => {
  const v = await verwaltung();
  await entferne(v, ['pack']);
  await sende(v, { zuruecksetzen: true });
  await schreibe(v, { einstieg: { version: 1, warnung: true, alter: true, einwilligung: false, interview: 'offen', zeit: null } });
  const w = mitReitern(await context.newPage());
  await w.setViewportSize({ width: 360, height: 700 });
  await w.goto(url('willkommen.html'));
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'einwilligung');
  // Das Bild ist im Testbau da, wenn Kern-Bilder gebaut sind; ohne sie bleibt der Platz weg und nichts ist zu messen.
  const bild = w.locator('#kern-bild');
  const da = await bild.isVisible().catch(() => false);
  if (da) {
    const h = await w.locator('#kern-bild img').evaluate((e) => e.getBoundingClientRect().height);
    expect(h).toBeLessThanOrEqual(160);
    messzahl++;
  }
  const y = await w.locator('#einwilligung-ok').evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
  expect(y).toBeLessThan(900);
  messzahl++;
  await w.close();
  await v.close();
});

// ---------- Nacht 7.12., Auftrag W: Zaehler mit der echten Zahl, Mia ganz im Bild ----------

// Stand der Bahn und des Zaehlers: die Zahlen kommen aus der Rechnung der Seite, nie aus dem HTML.
const bahn = (s: Page) =>
  s.evaluate(() => {
    const p = document.querySelector('#fortschritt') as HTMLProgressElement;
    return { max: p.max, wert: p.value, verborgen: document.getElementById('fortschritt-zeile')!.hidden, text: document.getElementById('fortschritt-text')!.textContent };
  });

test('Zaehler mit der echten Zahl in jeder Lage: ohne Pack 7 Schritte und 4 Fragen, mit Pack 9 und 6, Bahn max gleich, auch nach Back, Neuladen und "Pack kommt dazu"', async () => {
  const v = await verwaltung('popup.html');
  await entferne(v, ['einstellungen', 'pack']);
  // Lage 1: Gate ohne Pack
  let w = await oeffneNeu(v);
  expect(await bahn(w)).toEqual({ max: 7, wert: 1, verborgen: false, text: TEXT.schrittVon(1, 7) });
  // Pack kommt waehrend des Gates dazu: der Zaehler folgt sofort (9), und geht es wieder, zurueck auf 7
  await schreibe(v, { pack: PACK_KURZ });
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(1, 9));
  expect(await bahn(w)).toMatchObject({ max: 9, wert: 1 });
  await entferne(v, ['pack']);
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(1, 7));
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 1 });
  await w.locator('#warnung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 2, text: TEXT.schrittVon(2, 7) });
  await w.locator('#alter-ja').click();
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 3, text: TEXT.schrittVon(3, 7) });
  await w.locator('#einwilligung-ok').click();
  // Lage 2: Interview ohne Pack: Question n of 4, die Bahn zaehlt das Ganze (7)
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  expect(await bahn(w)).toEqual({ max: 7, wert: 4, verborgen: false, text: TEXT.frageVon(1, 4) });
  await w.locator('#iv-weiter').click();
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 5, text: TEXT.frageVon(2, 4) });
  await schreibe(v, { pack: PACK_KURZ }); // im Interview steht die Zahl fest (Fund 7)
  await w.locator('#iv-zurueck').click(); // nach Back
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 4, text: TEXT.frageVon(1, 4) });
  await w.locator('#iv-weiter').click();
  await entferne(v, ['pack']);
  await w.reload(); // mitten im Interview neu geladen
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2');
  expect(await bahn(w)).toMatchObject({ max: 7, wert: 5, text: TEXT.frageVon(2, 4) });
  await w.close();
  // Lage 3: Gate mit Pack und Interview mit Pack: 9 Schritte, 6 Fragen
  await schreibe(v, { pack: PACK_KURZ });
  w = await oeffneNeu(v);
  expect(await bahn(w)).toEqual({ max: 9, wert: 1, verborgen: false, text: TEXT.schrittVon(1, 9) });
  await w.locator('#warnung-ok').click();
  await w.locator('#alter-ja').click();
  await w.locator('#einwilligung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
  expect(await bahn(w)).toEqual({ max: 9, wert: 4, verborgen: false, text: TEXT.frageVon(1, 6) });
  await w.locator('#iv-weiter').click();
  await w.locator('#iv-weiter').click();
  expect(await bahn(w)).toMatchObject({ max: 9, wert: 6, text: TEXT.frageVon(3, 6) });
  await w.locator('#iv-zurueck').click();
  expect(await bahn(w)).toMatchObject({ max: 9, wert: 5, text: TEXT.frageVon(2, 6) });
  await w.reload();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-2');
  expect(await bahn(w)).toMatchObject({ max: 9, wert: 5, text: TEXT.frageVon(2, 6) });
  await w.close();
  // Lage 4: Wiederholen (#interview bei fertigem Einstieg): die Bahn zaehlt nur die Fragen, 6 mit Pack, 4 ohne
  await schreibe(v, FERTIG);
  for (const [mit, n] of [[true, 6], [false, 4]] as const) {
    if (mit) await schreibe(v, PACK);
    else await entferne(v, ['pack']);
    const r = mitReitern(await context.newPage());
    await r.goto(url('willkommen.html#interview'));
    await expect(r.locator('#schritt')).toHaveAttribute('data-schritt', 'interview-1');
    expect(await bahn(r)).toEqual({ max: n, wert: 1, verborgen: false, text: TEXT.frageVon(1, n) });
    await r.locator('#iv-weiter').click();
    expect(await bahn(r)).toMatchObject({ max: n, wert: 2, text: TEXT.frageVon(2, n) });
    await r.locator('#iv-zurueck').click();
    expect(await bahn(r)).toMatchObject({ max: n, wert: 1, text: TEXT.frageVon(1, n) });
    await r.close();
  }
  console.log('chromium: einstieg Zaehler ohne Pack 7 Schritte und 4 Fragen, mit Pack 9 und 6, Bahn max gleich in allen vier Lagen');
  messzahl += 40;
  await entferne(v, ['einstellungen', 'pack']);
  await v.close();
});

test('Mia ganz im Bild: auf Warnung, 18+, Einwilligung und Abschluss liegt das Bild ganz im Fenster und in seiner Flaeche, ohne Beschnitt, bei 1280, 360 und 320 Breite', async () => {
  test.setTimeout(240_000); // 20 Lagen, jede wartet hoechstens 5 s auf ein Bild
  const v = await verwaltung();
  await entferne(v, ['pack']);
  let gemessen = 0;
  const lagen = [[1280, 800], [360, 640], [360, 700], [320, 640], [320, 568]] as const;
  const schritte = ['warnung', 'alter', 'einwilligung', 'ende'] as const;
  for (const [b, h] of lagen) {
    for (const schritt of schritte) {
      await schreibe(v, {
        einstieg: {
          version: 1,
          warnung: schritt !== 'warnung',
          alter: schritt !== 'warnung' && schritt !== 'alter',
          einwilligung: schritt === 'ende',
          interview: schritt === 'ende' ? 'fertig' : 'offen',
          zeit: schritt === 'ende' ? 1 : null,
        },
      });
      const w = mitReitern(await context.newPage());
      await w.setViewportSize({ width: b, height: h });
      await w.goto(url('willkommen.html'));
      await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', schritt);
      // Das Bild laedt asynchron (Chibi oder Kern-Bild); ohne Demo-Chibis im Bau ist keines da: dann gibt es nichts zu messen (die Mindestzahl unten faengt das ab)
      const bildDa = await w.locator('.blatt-bild img:visible').first().waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
      if (!bildDa) {
        await w.close();
        continue;
      }
      const m = await w.evaluate(() => {
        const i = document.querySelector('.blatt-bild img:not([hidden])') as HTMLImageElement;
        const r = i.getBoundingClientRect();
        const f = (i.closest('.blatt-bild') as HTMLElement).getBoundingClientRect();
        return { oben: r.top + window.scrollY, unten: r.bottom + window.scrollY, links: r.left, rechts: r.right, fenster: window.innerHeight, breite: window.innerWidth, f: { o: f.top, u: f.bottom, l: f.left, r: f.right }, ri: { o: r.top, u: r.bottom, l: r.left, r: r.right }, w: r.width, h: r.height, nw: i.naturalWidth, nh: i.naturalHeight, fit: getComputedStyle(i).objectFit };
      });
      const name = `${b}x${h} ${schritt}`;
      expect(m.fit, name).toBe('contain');
      expect(m.oben, name).toBeGreaterThanOrEqual(0);
      expect(m.unten, `${name}: Unterkante ${m.unten} im Fenster ${m.fenster}`).toBeLessThanOrEqual(m.fenster + 1);
      expect(m.links, name).toBeGreaterThanOrEqual(-0.5);
      expect(m.rechts, name).toBeLessThanOrEqual(m.breite + 0.5);
      expect(m.ri.o, name).toBeGreaterThanOrEqual(m.f.o - 0.5);
      expect(m.ri.u, name).toBeLessThanOrEqual(m.f.u + 0.5);
      expect(m.ri.l, name).toBeGreaterThanOrEqual(m.f.l - 0.5);
      expect(m.ri.r, name).toBeLessThanOrEqual(m.f.r + 0.5);
      expect(Math.abs(m.w / m.h - m.nw / m.nh), `${name}: Seitenverhaeltnis ${m.w}x${m.h} gegen ${m.nw}x${m.nh}`).toBeLessThan(0.02);
      gemessen++;
      await w.close();
    }
  }
  console.log(`chromium: einstieg Mia ganz im Bild, ${gemessen} von ${lagen.length * schritte.length} Bildern gemessen`);
  // Nie still nichts pruefen: mit Kern-Bildern im Bau (VEIL_KERN_PFLICHT) jedes Bild, sonst mindestens die Haelfte (der Standardbau der Schlange zeigte 4 von 4 je Groesse)
  expect(gemessen, 'gemessene Bilder').toBeGreaterThanOrEqual(process.env.VEIL_KERN_PFLICHT === '1' ? lagen.length * schritte.length : (lagen.length * schritte.length) / 2);
  messzahl += gemessen;
  await v.close();
});

test('Absage beim Alter, dann kommt das Pack, dann "I tapped the wrong one": der Zaehler zaehlt das Pack sofort (Step 2 of 9)', async () => {
  const v = await verwaltung('popup.html');
  await entferne(v, ['einstellungen', 'pack']);
  const w = await oeffneNeu(v);
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(1, 7));
  await w.locator('#warnung-ok').click();
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', 'alter');
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(2, 7));
  await w.locator('#alter-nein').click();
  await expect(w.locator('#alter-zurueck')).toBeVisible();
  await expect(w.locator('#fortschritt-zeile')).toBeHidden(); // in der Absage steht kein Zaehler
  await schreibe(v, { pack: PACK_KURZ }); // das Pack kommt, waehrend die Absage da ist
  await w.locator('#alter-zurueck').click();
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(2, 9));
  expect(await bahn(w)).toEqual({ max: 9, wert: 2, verborgen: false, text: TEXT.schrittVon(2, 9) });
  // und zurueck: Absage, Pack weg, Zurueck: wieder 7
  await w.locator('#alter-nein').click();
  await entferne(v, ['pack']);
  await w.locator('#alter-zurueck').click();
  await expect(w.locator('#fortschritt-text')).toHaveText(TEXT.schrittVon(2, 7));
  expect(await bahn(w)).toEqual({ max: 7, wert: 2, verborgen: false, text: TEXT.schrittVon(2, 7) });
  messzahl += 6;
  await w.close();
  await entferne(v, ['einstellungen', 'pack']);
  await v.close();
});

test('Fokus und Haupt-Knopf: nach jedem Seitenwechsel hat #schritt-titel den Fokus, #iv-weiter ist ein Haupt-Knopf (haupt oder gross)', async () => {
  const v = await verwaltung('popup.html');
  await entferne(v, ['einstellungen', 'pack']);
  const w = await oeffneNeu(v);
  const fokus = () => expect.poll(() => w.evaluate(() => document.activeElement?.id ?? ''), { message: 'Fokus liegt auf #schritt-titel' }).toBe('schritt-titel');
  const schritt = (s: string) => expect(w.locator('#schritt')).toHaveAttribute('data-schritt', s);
  await schritt('warnung');
  await fokus();
  expect(await w.evaluate(() => getComputedStyle(document.getElementById('schritt-titel')!).outlineStyle), 'Titel mit Fokus: kein Ring (kein Bedienelement)').toBe('none');
  await w.locator('#warnung-ok').click();
  await schritt('alter');
  await fokus();
  await w.locator('#alter-ja').click();
  await schritt('einwilligung');
  await fokus();
  await w.locator('#einwilligung-ok').click();
  for (let n = 1; n <= 4; n++) {
    await schritt(`interview-${n}`);
    await fokus();
    await expect(w.locator('#iv-weiter'), `Frage ${n}: Haupt-Knopf`).toHaveAttribute('data-groesse', /^(haupt|gross)$/);
    await expect(w.locator('#iv-weiter'), `Frage ${n}: Art voll`).toHaveAttribute('data-art', 'voll');
    if (n === 2) {
      await w.locator('#iv-zurueck').click(); // auch nach Back
      await schritt('interview-1');
      await fokus();
      await w.locator('#iv-weiter').click();
      await schritt('interview-2');
      await fokus();
    }
    await w.locator('#iv-weiter').click();
  }
  await schritt('ende');
  await fokus();
  messzahl += 21;
  await w.close();
  await entferne(v, ['einstellungen', 'pack']);
  await v.close();
});

// ---------- E9f Regel 10: Fokusring im Tab-Gang auf jedem Schritt der Willkommensseite, hell und dunkel ----------
// Der Gang beginnt am Titel (`#schritt-titel`, Fokus per Programm, ohne Ring, nicht per Tab erreichbar) und drueckt Tab, bis der Fokus beim ersten
// Element wieder ankommt (einmal rund herum, ein Austritt aus dem Dokument zaehlt als Sprung in die Leiste des Browsers) oder die Obergrenze (Zahl der Ziele plus 8) erreicht ist.
async function tabGang(w: Page, schritt: string, schema: string, verlangt: string[], mindest: number): Promise<FokusMass[]> {
  const wo = `${schritt} (${schema})`;
  await expect(w.locator('#schritt')).toHaveAttribute('data-schritt', schritt);
  await w.evaluate(MESS_QUELLE);
  await w.evaluate(() => { delete (window as any).__gesehen; });
  await w.evaluate(() => (document.getElementById('schritt-titel') as HTMLElement).focus());
  expect(await w.evaluate(() => document.activeElement?.id), `${wo}: Start am Titel`).toBe('schritt-titel');
  const ziele = await w.evaluate(() => (window as any).__veilMess.ziele('body') as { kennung: string }[]);
  // Radiogruppen (input radio mit gleichem name, role="radio" im selben Elternteil oder radiogroup): der Browser darf alle bis auf eines auslassen
  const gruppen = await w.evaluate(() => {
    const m = (window as any).__veilMess;
    const g = new Map<string, string[]>();
    document.querySelectorAll('input[type="radio"], [role="radio"]').forEach((e, i) => {
      const schluessel = e instanceof HTMLInputElement ? `n:${e.name}` : `r:${(e.closest('[role="radiogroup"]') ?? e.parentElement)?.id || i}`;
      g.set(schluessel, [...(g.get(schluessel) ?? []), m.kennung(e) as string]);
    });
    return [...g.values()];
  });
  const radios = gruppen.flat();
  const grenze = ziele.length + 8;
  const gang: FokusMass[] = [];
  let draussen = 0;
  for (let i = 0; i < grenze; i++) {
    await w.keyboard.press('Tab');
    const r = await w.evaluate(() => {
      const m = (window as any).__veilMess;
      const e = document.activeElement;
      const w2 = window as any;
      const gesehen: WeakSet<Element> = (w2.__gesehen ??= new WeakSet());
      const schon = !!e && gesehen.has(e);
      if (e && e !== document.body) gesehen.add(e);
      return { m: m.fokus() as FokusMass | null, schon };
    });
    // Fokus verlaesst das Dokument (null): beim ersten Mal weiter (der Browser springt in seine Leiste und von dort an den Anfang), beim zweiten Mal Ende
    if (!r.m) {
      if (++draussen > 1) break;
      continue;
    }
    if (r.schon) break; // einmal rund herum
    gang.push(r.m);
  }
  const fehler = gang.flatMap((m) => wertungRing(m));
  expect.soft(fehler, `${wo}: Ring je erreichtem Element\n${fehler.join('\n')}`).toEqual([]);
  const namen = gang.map((m) => m.kennung);
  console.log(`chromium: tab-gang ${wo}: ${gang.length} Elemente: ${namen.join(' | ')}`);
  expect(gang.length, `${wo}: Zahl erreichter Elemente (${namen.join(' | ')})`).toBeGreaterThanOrEqual(mindest);
  for (const n of verlangt) expect(namen.some((k) => k.includes(n)), `${wo}: ${n} im Tab-Gang (erreicht: ${namen.join(' | ')})`).toBe(true);
  const fehlt = ziele.map((z) => z.kennung).filter((k) => !namen.includes(k) && !radios.includes(k));
  expect(fehlt, `${wo}: Bedienelemente, die per Tab nie erreicht wurden`).toEqual([]);
  for (const g of gruppen) expect(g.some((k) => namen.includes(k)), `${wo}: Radiogruppe ohne erreichtes Mitglied (${g.join(' | ')})`).toBe(true);
  messzahl += gang.length;
  return gang;
}

test('E9f Tab-Gang: Fokusring auf Warnung, Alter, Absage, Einwilligung und Abschluss, hell und dunkel', async () => {
  const v = await verwaltung('popup.html');
  const vorherEinstieg = await lies(v, 'einstieg'); // den Stand vor dem Test merken und im finally zurueckstellen
  const offen: Page[] = [];
  try {
    for (const schema of ['light', 'dark'] as const) {
      await entferne(v, ['einstellungen', 'pack']);
      const w = await oeffneNeu(v);
      offen.push(w);
      await w.emulateMedia({ colorScheme: schema });
      await w.waitForTimeout(600); // Farbuebergang abwarten, dann messen
      await tabGang(w, 'warnung', schema, ['#warnung-ok', '#warnung-ruhig'], 2);
      await w.locator('#warnung-ok').click();
      await tabGang(w, 'alter', schema, ['#alter-ja', '#alter-nein'], 2);
      await w.locator('#alter-nein').click();
      await expect(w.locator('#alter-zurueck')).toBeVisible();
      await tabGang(w, 'alter', `${schema}, Absage`, ['#alter-zurueck'], 1);
      await w.locator('#alter-zurueck').click();
      await w.locator('#alter-ja').click();
      await tabGang(w, 'einwilligung', schema, ['#einwilligung-ok', '#einwilligung-nein'], 2);
      await w.close();
      // Abschluss (ohne Pack): die Seite mit fertigem Einstieg
      await schreibe(v, FERTIG);
      await entferne(v, ['pack']);
      const e = mitReitern(await context.newPage());
      offen.push(e);
      await e.goto(url('willkommen.html'));
      await e.emulateMedia({ colorScheme: schema });
      await e.waitForTimeout(600);
      await tabGang(e, 'ende', schema, ['#ende-pack', '#ende-einstellungen', '#ende-schliessen', '#ende-hilfe'], 5);
      await e.close();
    }
  } finally {
    for (const p of offen) await p.emulateMedia({ colorScheme: null }).catch(() => {});
    for (const p of offen) await p.close().catch(() => {});
    if (vorherEinstieg === undefined) await entferne(v, ['einstieg']);
    else await schreibe(v, { einstieg: vorherEinstieg });
    await entferne(v, ['einstellungen', 'pack']);
    await v.close();
  }
});
