// Firefox: Sperre des Waehlens ohne Pack (Demo, Entscheidung 322, Regeln S1 bis S5, K1, W5, R6, R7, Auftrag A1U) ueber geckodriver/WebDriver, die echte Erweiterung, echte Klicks.
// Gegenstueck zu tests/chromium/demo-karten.spec.ts: ohne Pack sind nur Mosaic, Blur und Censor bars neu waehlbar; die anderen neun Karten und Custom sind `disabled` mit Schau-Knopf,
// ein Klick (auch erzwungen) aendert den Speicher nicht, der Baukasten schreibt nichts, Zonen und Eye bar bleiben schreibbar, eine gespeicherte gesperrte Wahl steht angehakt und gesperrt
// mit dem Satz R6, Saetze "nichts wird verdeckt" weichen dem Satz R6 nie (W5); mit dem Test-Pack (Pack da, nichts freigeschaltet) sind die vier Stile und Custom frei, Mia und Sticker nicht.
// Das Test-Pack kommt aus tests/gemeinsam/test-pack.mjs und wird ueber die Einstellungsseite importiert. Firefox stumm.
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mitReitern } from './reiter-hilfe.mjs';
import { baueTestPackNurDa, TEST_PACK_TITEL } from '../gemeinsam/test-pack.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 600 s ueberschritten');
  process.exit(1);
}, 600_000).unref();
process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();
const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:test:firefox)`);
  process.exit(1);
}
const { HINWEIS_MIA_PACK_FEHLT, HINWEIS_PACK_STILE, HINWEIS_WAHL_BLEIBT, HINWEIS_WORT_OHNE_PACK } = await import('../../src/oberflaeche/gemeinsam.ts');

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0;
const fehler = [];
function pruefe(bedingung, text) {
  if (bedingung) ok++;
  else {
    fehler.push(text);
    console.error(`firefox: ROT  ${text}`);
  }
}
let driver;
const js = (code, ...a) => driver.executeScript(code, ...a);
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function bis(beschreibung, fn, frist = 30_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(100);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)})`);
}
async function oeffne(seite) {
  const vorher = await driver.getAllWindowHandles();
  await driver.setContext(firefox.Context.CHROME);
  try {
    await driver.executeScript(
      `const w = Services.wm.getMostRecentWindow('navigator:browser');
       w.gBrowser.selectedTab = w.gBrowser.addTab(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      `moz-extension://${uuid}/${seite}`,
    );
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
  let neu;
  for (let i = 0; i < 100 && !neu; i++) {
    neu = (await driver.getAllWindowHandles()).find((h) => !vorher.includes(h));
    if (!neu) await warte(50);
  }
  if (!neu) throw new Error(`Erweiterungsseite ${seite} nicht geoeffnet`);
  await driver.switchTo().window(neu);
  return neu;
}
async function imSeitenkontext(code, ...args) {
  const text = await driver.executeAsyncScript(
    `const fertig = arguments[arguments.length - 1];
     const api = (window.wrappedJSObject && window.wrappedJSObject.browser) || window.browser || window.chrome;
     const args = JSON.parse(arguments[0]);
     const abschluss = (w) => fertig(JSON.stringify(w === undefined ? null : w));
     Promise.resolve((async () => { ${code} })()).then(abschluss, (e) => abschluss({ fehlerText: String(e) }));`,
    JSON.stringify(args),
  );
  return JSON.parse(text);
}
const HINTERGRUND_SCHLUESSEL = ['ledger', 'ledgerMinute', 'steigerung', 'gesichterStand', 'besuchZeitplan', 'besuchZuletzt', 'meldungStand', 'blitzZeitplan'];
const speicher = (k) => imSeitenkontext(`const r = await api.storage.local.get(args[0]); return JSON.parse(JSON.stringify(r[args[0]] ?? null));`, k);
const alles = async () => {
  const a = await imSeitenkontext(`return JSON.parse(JSON.stringify(await api.storage.local.get(null)));`);
  for (const k of HINTERGRUND_SCHLUESSEL) delete a[k];
  return a;
};
const setze = (o) => imSeitenkontext(`await api.storage.local.set(args[0]); return true;`, o);
const entferne = (k) => imSeitenkontext(`await api.storage.local.remove(args[0]); return true;`, k);
const einst = () => speicher('einstellungen');

const FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 };
const PRESETS = ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker', 'mosaik', 'mosaik-wort', 'blur', 'zensurbalken', 'person-mosaik', 'person-blur'];
const FREI_OHNE_PACK = ['mosaik', 'blur', 'zensurbalken'];
const GESPERRT_OHNE_PACK = PRESETS.filter((k) => !FREI_OHNE_PACK.includes(k)); // neun, dazu Custom
const MIA_UND_STICKER = ['mia-wort', 'mia-mosaik', 'mia-mosaik-wort', 'mia-blur', 'mia-sticker', 'sticker'];
const VIER_STILE = ['mosaik-wort', 'person-mosaik', 'person-blur'];
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ZONEN_FACE_AN = Object.fromEntries(['eyes', 'mouth', 'face', 'head', ...BEDECKBAR].map((n) => [n, BEDECKBAR.includes(n) ? { an: ['face', 'breast'].includes(n), bedeckt: true } : { an: n === 'face' }]));

async function oeffneReiter(name) {
  await js(`const t = [...document.querySelectorAll('[role=tab]')].find((e) => e.textContent === arguments[0]); if (t && t.getAttribute('aria-selected') !== 'true') t.click();`, name);
  await warte(150);
}
const sichtbar = (css) => js(`const e = document.querySelector(arguments[0]); if (!e) return false; return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.hidden;`, css);
const text = (css) => js(`const e = document.querySelector(arguments[0]); return e ? e.textContent : null`, css);
const haken = () => js(`const t = document.querySelector('[data-veil-vorschau]')?.getAttribute('data-veil-vorschau'); return t ? JSON.parse(t) : null;`);
const schauAngefordert = async () => (await haken())?.schauAngefordert === true;
const feld = (css, was) => js(`const e = document.querySelector(arguments[0]); return e ? !!e[arguments[1]] : null`, css, was);
const gesperrt = (css) => feld(css, 'disabled');
const angehakt = (css) => feld(css, 'checked');
const tippe = async (el) => {
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, el);
  await el.click();
};
const kartenLabel = (id, vor = 'preset') => js(`return document.getElementById(arguments[1] + '-' + arguments[0]).closest('label')`, id, vor);
const schauKnopf = (id, vor = 'preset') => js(`return document.getElementById(arguments[1] + '-' + arguments[0]).closest('.preset-huelle').querySelector('.preset-schau')`, id, vor);
const bausteinKnoepfe = (zeile) => js(`return [...document.querySelectorAll('#baukasten-' + arguments[0] + ' .v-bk-knopf')].map((e) => e.disabled)`, zeile);

// Frischer Stand: Einstieg fertig, Einstellungen nach Wunsch, ohne Pack; Einstellungsseite neu geladen, Reiter "Look".
// `strikt` falsch: der Stand darf sich beim Oeffnen aendern (die Seite setzt ein Mia-Preset ohne Pack zurueck).
async function stand(e, strikt = true) {
  for (let versuch = 0; versuch < 4; versuch++) {
    await setze({ einstieg: FERTIG });
    await entferne(['einstellungen', 'pack']);
    if (e) await setze({ einstellungen: { version: 1, ...e } });
    await driver.navigate().refresh();
    await bis('Seite bereit', async () => js(`return !!document.querySelector('#preset-karten input')`));
    await oeffneReiter('Look');
    await warte(500);
    if (!e || !strikt || (await einst())?.preset === e.preset) return;
  }
  throw new Error('Stand liess sich nicht setzen');
}
// Das Test-Pack (Pack da, nichts freigeschaltet) ueber die Oberflaeche importieren, wie eine Person es tut.
async function importiereTestPack() {
  const dir = mkdtempSync(path.join(tmpdir(), 'veil-demo-karten-'));
  const datei = path.join(dir, 'test-nur-da.miapack');
  writeFileSync(datei, await baueTestPackNurDa());
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#datei')`));
  await driver.findElement(By.css('#datei')).sendKeys(datei);
  await bis('Lizenz-Block', async () => sichtbar('#lizenz-block'));
  const annehmen = await driver.findElement(By.css('#annehmen'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, annehmen);
  await annehmen.click();
  await bis('Pack importiert', async () => (await text('#pack-titel')) === TEST_PACK_TITEL);
  await warte(500);
  await oeffneReiter('Look');
}
async function entfernePack() {
  if (!(await speicher('pack'))) return;
  const aus = await driver.findElement(By.css('#entfernen'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, aus);
  await aus.click();
  const ja = await driver.findElement(By.css('#entfernen-ja'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, ja);
  await ja.click();
  await bis('Pack entfernt', async () => (await speicher('pack')) === null);
  await warte(300);
}

let code = 0;
try {
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 120_000 });
  await driver.manage().window().setRect({ width: 1400, height: 1500 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));
  await oeffne('options.html');
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#preset-karten input')`));

  // ======================= S1 und K1 =======================
  await stand({ preset: 'mosaik' });
  pruefe((await js(`return document.querySelectorAll('input[name="preset"]').length`)) === 13, 'S1: dreizehn Karten');
  for (const k of FREI_OHNE_PACK) {
    pruefe((await gesperrt(`#preset-${k}`)) === false, `S1: ${k} ist ohne Pack waehlbar`);
    pruefe(!(await sichtbar(`.preset-huelle:has(#preset-${k}) .preset-schau`)), `S1: ${k} hat keinen Schau-Knopf`);
  }
  for (const k of [...GESPERRT_OHNE_PACK, 'custom']) {
    pruefe((await gesperrt(`#preset-${k}`)) === true, `S1: ${k} ist ohne Pack disabled`);
    pruefe((await js(`return document.getElementById('preset-' + arguments[0]).closest('label').classList.contains('gesperrt')`, k)) === true, `S1: ${k} traegt die Klasse gesperrt`);
    pruefe(await sichtbar(`.preset-huelle:has(#preset-${k}) .preset-schau`), `S1: ${k} hat einen sichtbaren Schau-Knopf`);
  }
  pruefe((await text('#preset-pack-hinweis')) === `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`, `S1: der Satz unter der Wahl nennt Mia und die Pack-Stile (${await text('#preset-pack-hinweis')})`);
  const vor = await alles();
  for (const k of [...GESPERRT_OHNE_PACK, 'custom']) {
    await js(`arguments[0].click()`, await kartenLabel(k));
    await js(`document.getElementById('preset-' + arguments[0]).click()`, k);
    await js(`document.getElementById('preset-' + arguments[0]).dispatchEvent(new Event('change', { bubbles: true }))`, k);
    await warte(100);
    pruefe(gleich(await alles(), vor), `K1: Klick auf ${k} laesst den Speicher gleich`);
    // eine Person tippt das Label der gesperrten Karte (der Treiber klickt auch auf ein gesperrtes Radio, ohne dass etwas passiert)
    try {
      await tippe(await kartenLabel(k));
    } catch {
      // ein nicht klickbares Label ist auch gut
    }
    await warte(100);
    pruefe(gleich(await alles(), vor), `K1: echter Klick auf die Karte ${k} laesst den Speicher gleich`);
    await tippe(await schauKnopf(k));
    await bis(`Schau von ${k}`, schauAngefordert, 60_000);
    pruefe(gleich(await alles(), vor), `K1: die Schau von ${k} schreibt nichts`);
    await tippe(await driver.findElement(By.css('.vorschau-spalte .v-vorschau-zurueck')));
    await bis('Schau beendet', async () => !(await schauAngefordert()), 60_000);
  }
  pruefe((await einst()).preset === 'mosaik', 'K1: der Stil ist weiter Mosaic');
  for (const k of ['blur', 'zensurbalken', 'mosaik']) {
    await tippe(await kartenLabel(k));
    await bis(`${k} gespeichert`, async () => (await einst()).preset === k);
    pruefe(true, `S1: die freie Karte ${k} waehlt`);
  }

  // ======================= S4: gespeichertes Custom ohne Pack =======================
  await stand({ preset: 'custom', custom: { gesicht: 'blur', flaeche: 'mosaik', woerter: true }, zonen: ZONEN_FACE_AN });
  pruefe((await angehakt('#preset-custom')) === true && (await gesperrt('#preset-custom')) === true, 'S4: die gespeicherte Wahl Custom steht angehakt und disabled da');
  // Custom mit Woertern ohne Pack: W21 geht vor R6 (hinweise.ts), der allgemeine Satz ist verborgen; R6 mit Woerter aus steht in W5 unten
  pruefe((await text('#wort-ohne-pack')) === HINWEIS_WORT_OHNE_PACK && !(await sichtbar('#preset-pack-hinweis')), 'S4: Custom mit Woertern: der Satz W21 steht, der Satz unter der Wahl ist verborgen');
  pruefe(await sichtbar('#preset-custom-ort'), 'S4: die Zeilen des Baukastens stehen da');
  pruefe((await text('#baukasten-face .v-hinweis')) === HINWEIS_WAHL_BLEIBT, 'S4: die Zeile Face zeigt bei Face an mit deckendem Baustein den Satz R6');
  for (const zeile of ['face', 'flaeche']) {
    const d = await bausteinKnoepfe(zeile);
    pruefe(d.length > 3 && d.every((x) => x === true), `S4: alle Knoepfe der Zeile ${zeile} sind disabled (${d})`);
  }
  pruefe((await js(`return document.querySelector('#baukasten-woerter .v-schalter-knopf').getAttribute('aria-disabled')`)) === 'true', 'S4: der Schalter Words ist nicht bedienbar');
  pruefe((await sichtbar('#baukasten-face .v-bk-schau[data-schau="mia"]')) && (await sichtbar('#baukasten-face .v-bk-schau[data-schau="sticker"]')) && (await sichtbar('#baukasten-flaeche .v-bk-schau[data-schau="sticker"]')), 'S4: Schau-Knoepfe bei Mias Gesicht und Sticker');
  pruefe(!(await sichtbar('#baukasten-face .v-bk-schau[data-schau="blur"]')) && !(await sichtbar('#baukasten-flaeche .v-bk-schau[data-schau="mosaik"]')), 'S4: kein Schau-Knopf bei Blur und Mosaic');
  const vorS4 = await alles();
  for (const zeile of ['face', 'flaeche']) await js(`document.querySelectorAll('#baukasten-' + arguments[0] + ' .v-bk-knopf').forEach((e) => e.click())`, zeile);
  await js(`const k = document.querySelector('#baukasten-woerter .v-schalter-knopf'); k.click(); k.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); k.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));`);
  await warte(400);
  pruefe(gleich(await alles(), vorS4), 'S4: kein Knopf des Baukastens und nicht der Schalter Words schreibt etwas');
  // Zonen bleiben schreibbar
  await oeffneReiter('What I cover');
  const gesichtVor = (await einst()).zonen.face.an;
  const chip = await driver.findElement(By.css(`#zonen-wahl [data-id="${gesichtVor ? 'koerper' : 'koerper-gesicht'}"]`));
  await tippe(chip);
  await bis('Zone geschrieben', async () => (await einst()).zonen.face.an === !gesichtVor);
  pruefe(true, 'S4: die Zonen bleiben schreibbar');
  pruefe((await einst()).preset === 'custom' && gleich((await einst()).custom, { gesicht: 'blur', flaeche: 'mosaik', woerter: true }), 'S4: Custom und die Mischung bleiben');
  await oeffneReiter('Look');
  await tippe(await driver.findElement(By.css('#augenbalken')));
  await bis('Eye bar geschrieben', async () => (await einst()).augenbalken === true);
  pruefe(true, 'S4: der Schalter Eye bar bleibt schreibbar');

  // ======================= M13: die Schutzabfragen halten die Wahl auf, auch wenn `disabled` per Skript fehlt =======================
  // (beiWahl und beiCustom in entrypoints/options/grund.ts, beiWahl in entrypoints/willkommen/interview.ts; je Stelle ein eigener Fall)
  const klickRadio = (id) => js(`document.getElementById(arguments[0]).click()`, id);
  const entsperre = (id) => js(`const e = document.getElementById(arguments[0]); e.disabled = false; e.removeAttribute('disabled');`, id);
  for (const [k, name] of [['person-blur', 'beiWahl'], ['custom', 'beiCustom']]) {
    await stand({ preset: 'mosaik' });
    const vorM = await alles();
    await entsperre(`preset-${k}`);
    pruefe((await gesperrt(`#preset-${k}`)) === false, `M13 ${name}: disabled ist per Skript entfernt`);
    await klickRadio(`preset-${k}`);
    await warte(500);
    pruefe(gleich(await alles(), vorM) && (await einst()).preset === 'mosaik', `M13 ${name}: ${k} ohne Pack, disabled entfernt und gewaehlt: der Speicher bleibt gleich`);
    pruefe((await angehakt(`#preset-${k}`)) === false, `M13 ${name}: die Karte ${k} ist nicht gewaehlt`);
  }

  // ======================= W5: Saetze "nichts wird verdeckt" weichen dem Satz R6 nie =======================
  const faceAus = { ...ZONEN_FACE_AN, face: { an: false } };
  const mischung = { gesicht: 'blur', flaeche: 'mosaik', woerter: false };
  await stand({ preset: 'custom', custom: mischung, zonen: faceAus, augenbalken: false });
  pruefe((await text('#baukasten-face .v-hinweis')) === 'Faces stay open. Face is off in your zones.', `W5: bei Face aus sagt die Zeile Face "Faces stay open" (${await text('#baukasten-face .v-hinweis')})`);
  await stand({ preset: 'custom', custom: mischung, zonen: faceAus, augenbalken: true });
  pruefe((await text('#baukasten-face .v-hinweis')) === 'Just a black bar over the eyes. The rest of the face stays open.', `W5: bei Eye bar der Bar-Satz (${await text('#baukasten-face .v-hinweis')})`);
  await stand({ preset: 'custom', custom: mischung, zonen: ZONEN_FACE_AN, augenbalken: false });
  pruefe((await text('#baukasten-face .v-hinweis')) === HINWEIS_WAHL_BLEIBT, 'W5: bei Face an mit deckendem Baustein steht der Satz R6');
  pruefe((await sichtbar('#preset-wahl-bleibt')) && (await text('#preset-wahl-bleibt')) === HINWEIS_WAHL_BLEIBT && !(await sichtbar('#preset-pack-hinweis')) && !(await sichtbar('#wort-ohne-pack')), 'W5: Custom ohne Woerter: der Satz R6 steht einmal, unter der angehakten Karte (kein W21)');

  // ======================= R6 und R7: gespeichertes person-blur ohne Pack =======================
  await stand({ preset: 'person-blur' });
  pruefe((await angehakt('#preset-person-blur')) === true && (await gesperrt('#preset-person-blur')) === true, 'R6: person-blur ist angehakt und disabled');
  pruefe((await js(`return document.getElementById('preset-person-blur').closest('label').classList.contains('gesperrt')`)) === true, 'R6: die Karte traegt die Klasse gesperrt');
  pruefe(await sichtbar('.preset-huelle:has(#preset-person-blur) .preset-schau'), 'R6: die Karte hat den Schau-Knopf');
  pruefe((await sichtbar('#preset-wahl-bleibt')) && (await text('#preset-wahl-bleibt')) === HINWEIS_WAHL_BLEIBT && !(await sichtbar('#preset-pack-hinweis')), 'R6: der Satz R6 steht einmal, unter der angehakten Karte');
  pruefe((await angehakt('#preset-mosaik')) === false, 'R6: nie die Karte von Mosaic (die gespeicherte Wahl wirkt selbst)');
  const vorR6 = await alles();
  await js(`document.getElementById('preset-person-blur').click()`);
  await warte(300);
  pruefe(gleich(await alles(), vorR6), 'R6: ein Klick auf die gesperrte angehakte Karte aendert nichts');
  await tippe(await kartenLabel('blur'));
  await bis('Wechsel auf Blur', async () => (await einst()).preset === 'blur');
  pruefe((await angehakt('#preset-blur')) === true && (await gesperrt('#preset-person-blur')) === true && (await angehakt('#preset-person-blur')) === false, 'R6: Wechsel auf Blur geht, person-blur ist nicht mehr angehakt');
  pruefe((await text('#preset-pack-hinweis')) === `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`, 'R7: nach dem Wechsel steht wieder der Satz zum fehlenden Pack');
  const nachR6 = await alles();
  await js(`document.getElementById('preset-person-blur').click()`);
  await js(`arguments[0].click()`, await kartenLabel('person-blur'));
  await warte(300);
  pruefe(gleich(await alles(), nachR6) && (await einst()).preset === 'blur', 'R6: zurueck geht nicht, auch nicht erzwungen');
  // gespeichertes mia-wort: wie bisher Mosaic angehakt, Satz der Mia-Sperre statt R6
  await stand({ preset: 'mia-wort' }, false);
  pruefe((await angehakt('#preset-mosaik')) === true && (await gesperrt('#preset-mia-wort')) === true, 'R6: gespeichertes mia-wort zeigt Mosaic angehakt');
  pruefe((await text('#preset-pack-hinweis')) !== HINWEIS_WAHL_BLEIBT && !(await sichtbar('#preset-wahl-bleibt')), 'R6: gespeichertes mia-wort bekommt nicht den Satz R6');

  // ======================= S2: mit dem Test-Pack sind die vier Stile und Custom frei =======================
  await stand({ preset: 'mosaik' });
  await importiereTestPack();
  pruefe((await speicher('pack')).freischaltungen.length === 0, 'S2: das Test-Pack hat keine Freischaltung');
  pruefe((await einst()).preset === 'mosaik', 'S2: der Import ohne Mia-Freischaltung stellt nichts um');
  for (const k of [...FREI_OHNE_PACK, ...VIER_STILE, 'custom']) pruefe((await gesperrt(`#preset-${k}`)) === false, `S2: ${k} ist mit dem Test-Pack waehlbar`);
  for (const k of MIA_UND_STICKER) pruefe((await gesperrt(`#preset-${k}`)) === true, `S2: ${k} bleibt ohne die Freischaltung gesperrt`);
  for (const k of [...VIER_STILE, 'custom']) pruefe(!(await sichtbar(`.preset-huelle:has(#preset-${k}) .preset-schau`)), `S2: ${k} hat keinen Schau-Knopf mehr`);
  for (const k of ['person-blur', 'mosaik-wort', 'person-mosaik', 'custom']) {
    await tippe(await kartenLabel(k));
    await bis(`${k} gewaehlt`, async () => (await einst()).preset === k);
    pruefe(true, `S2: ${k} laesst sich mit dem Test-Pack waehlen`);
  }
  pruefe((await text('#preset-pack-hinweis')) !== HINWEIS_WAHL_BLEIBT && !(await sichtbar('#preset-wahl-bleibt')), 'S2: mit Pack steht der Satz R6 nicht');
  for (const w of ['nothing', 'bar', 'mosaik', 'blur', 'schwarz']) pruefe((await js(`return document.querySelector('#baukasten-face .v-bk-knopf[data-id="' + arguments[0] + '"]').disabled`, w)) === false, `S2: Face ${w} ist mit dem Test-Pack frei`);
  for (const w of ['mia', 'sticker']) pruefe((await js(`return document.querySelector('#baukasten-face .v-bk-knopf[data-id="' + arguments[0] + '"]').disabled`, w)) === true, `S2: Face ${w} bleibt gesperrt`);
  await tippe(await js(`return document.querySelector('#baukasten-flaeche .v-bk-knopf[data-id="blur"]')`));
  await bis('Baukasten schreibt', async () => (await einst()).custom?.flaeche === 'blur');
  pruefe(true, 'S2: der Baukasten schreibt mit dem Test-Pack');
  // R7: Pack entfernt, der Stil bleibt
  await entfernePack();
  pruefe((await einst()).preset === 'custom' && (await einst()).custom.flaeche === 'blur', 'R7: nach dem Entfernen des Packs bleibt Custom samt Mischung');
  pruefe((await angehakt('#preset-custom')) === true && (await gesperrt('#preset-custom')) === true, 'R7: die Karte Custom steht angehakt und disabled');

  // ======================= S5: der Einstieg zeigt dieselbe Sperre =======================
  await setze({ einstieg: FERTIG });
  await entferne(['einstellungen', 'pack']);
  await setze({ einstellungen: { version: 1, preset: 'mosaik' } });
  await oeffne('willkommen.html#interview');
  await bis('Interview 1', async () => (await js(`return document.getElementById('schritt')?.dataset.schritt`)) === 'interview-1');
  for (let i = 0; i < 2; i++) {
    await tippe(await driver.findElement(By.css('#iv-weiter')));
    await warte(200);
  }
  await bis('Interview 3', async () => (await js(`return document.getElementById('schritt')?.dataset.schritt`)) === 'interview-3');
  await warte(400);
  pruefe((await js(`return document.querySelectorAll('#iv-preset-karten input[name="iv-preset"]').length`)) === 12, 'S5: zwoelf Karten im Einstieg (keine Karte Custom)');
  for (const k of FREI_OHNE_PACK) pruefe((await gesperrt(`#iv-preset-${k}`)) === false, `S5: ${k} ist im Einstieg waehlbar`);
  for (const k of GESPERRT_OHNE_PACK) {
    pruefe((await gesperrt(`#iv-preset-${k}`)) === true, `S5: ${k} ist im Einstieg disabled`);
    pruefe(await sichtbar(`#iv-preset-karten .preset-huelle:has(#iv-preset-${k}) .preset-schau`), `S5: ${k} hat im Einstieg den Schau-Knopf`);
  }
  pruefe((await text('#iv-stil-sperre')) === `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}`, 'S5: der Einstieg nennt beide Saetze');
  const vorS5 = await alles();
  for (const k of GESPERRT_OHNE_PACK) {
    await js(`arguments[0].click()`, await kartenLabel(k, 'iv-preset'));
    await js(`document.getElementById('iv-preset-' + arguments[0]).click()`, k);
    await tippe(await schauKnopf(k, 'iv-preset'));
    await warte(150);
  }
  pruefe(gleich(await alles(), vorS5), 'S5: Klicks und Schau im Einstieg aendern den Speicher nicht');
  // M13 Einstieg: disabled per Skript entfernt, gewaehlt: der Speicher bleibt gleich
  await js(`const e = document.getElementById('iv-preset-person-blur'); e.disabled = false; e.removeAttribute('disabled');`);
  await js(`document.getElementById('iv-preset-person-blur').click()`);
  await warte(500);
  pruefe(gleich(await alles(), vorS5) && (await angehakt('#iv-preset-person-blur')) === false, 'M13 Einstieg: person-blur ohne Pack, disabled entfernt und gewaehlt: der Speicher bleibt gleich, die Karte ist nicht gewaehlt');
  await tippe(await kartenLabel('blur', 'iv-preset'));
  await bis('Einstieg waehlt Blur', async () => (await einst()).preset === 'blur');
  pruefe(true, 'S5: eine freie Karte waehlt im Einstieg');
  // mit einem Pack ohne Freischaltung: die vier Stile frei
  await setze({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 0, groesse: 1, importiert: 1 } });
  await bis('Einstieg mit Pack', async () => (await gesperrt('#iv-preset-person-mosaik')) === false);
  for (const k of [...FREI_OHNE_PACK, ...VIER_STILE]) pruefe((await gesperrt(`#iv-preset-${k}`)) === false, `S5: ${k} ist im Einstieg mit Pack frei`);
  for (const k of MIA_UND_STICKER) pruefe((await gesperrt(`#iv-preset-${k}`)) === true, `S5: ${k} ist im Einstieg mit Pack ohne Freischaltung gesperrt`);
  await tippe(await kartenLabel('person-mosaik', 'iv-preset'));
  await bis('Einstieg waehlt person-mosaik', async () => (await einst()).preset === 'person-mosaik');
  pruefe(true, 'S5: im Einstieg mit Pack waehlt person-mosaik');
  // R6 im Einstieg
  await entferne(['pack']);
  await setze({ einstellungen: { version: 1, preset: 'person-blur' } });
  await driver.navigate().refresh();
  await bis('Interview-Seite neu', async () => (await js(`return document.getElementById('schritt')?.dataset.schritt`)) !== null);
  await js(`location.hash = '#interview'`);
  await bis('Karten im Einstieg', async () => js(`return !!document.querySelector('#iv-preset-karten input')`));
  for (let i = 0; i < 4; i++) {
    if ((await js(`return document.getElementById('schritt')?.dataset.schritt`)) === 'interview-3') break;
    const w = await js(`return document.getElementById('iv-weiter')`);
    if (!w) break;
    await tippe(w);
    await warte(200);
  }
  await bis('Interview 3 (R6)', async () => (await js(`return document.getElementById('schritt')?.dataset.schritt`)) === 'interview-3');
  pruefe((await angehakt('#iv-preset-person-blur')) === true && (await gesperrt('#iv-preset-person-blur')) === true, 'S5 und R6: gespeichertes person-blur im Einstieg angehakt und disabled');
  pruefe((await text('#iv-stil-sperre')) === HINWEIS_WAHL_BLEIBT, 'S5 und R6: der Satz R6 steht im Einstieg');
  pruefe((await angehakt('#iv-preset-mosaik')) === false, 'S5 und R6: nie die Karte von Mosaic');

  // ======================= Popup =======================
  await setze({ einstieg: FERTIG });
  await entferne(['pack']);
  await setze({ einstellungen: { version: 1, preset: 'person-blur' } });
  await oeffne('popup.html');
  await bis('Popup', async () => (await text('#preset-name')) === 'Whole person, blur');
  pruefe((await text('#pack-hinweis')) === HINWEIS_WAHL_BLEIBT, 'Popup: person-blur ohne Pack zeigt den Satz R6, der Stil gilt weiter');
  await setze({ einstellungen: { version: 1, preset: 'mia-wort' } });
  await driver.navigate().refresh();
  await bis('Popup mia-wort', async () => (await text('#preset-name')) === 'Mosaic');
  pruefe((await text('#pack-hinweis')) === `${HINWEIS_MIA_PACK_FEHLT} Until then I use Mosaic.`, `Popup: mia-wort zeigt den bisherigen Satz (${await text('#pack-hinweis')})`);
  await setze({ einstellungen: { version: 1, preset: 'person-blur' }, pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 0, groesse: 1, importiert: 1 } });
  await driver.navigate().refresh();
  await bis('Popup mit Pack', async () => (await text('#preset-name')) === 'Whole person, blur');
  pruefe((await text('#pack-hinweis')) !== HINWEIS_WAHL_BLEIBT, 'Popup: mit Pack geht der Satz R6');
  await entferne(['pack']);
} catch (f) {
  console.error('firefox: FEHLER', f);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
}
console.log(`firefox: demo-karten.test ${ok} gruen, ${fehler.length} rot`);
if (fehler.length) code = 1;
process.exit(code);
