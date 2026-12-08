// Firefox: Etappe 9 E9d (Strom A), die Einstellungsseite in ihrer neuen Gestalt, knappe Form der Faelle aus tests/chromium/optionen-e9d-a.spec.ts:
// E1 Aufbau, E2 Anker, E3 Zustandsliste, E5 vierzehn Schalter, E6 Videos, E7 ein Kopf, E8 bis E10 Demo ohne Pack, E13 Notiz, E14 Schau-Anker, E16 Handy.
// Nicht in Firefox: E4 (voller Griff), E11, E12, E15, E17 (siehe funde-t4.md). Namen und Texte ueber die Konstanten, ein Pack steht als Kurzfassung in storage.local
// und wird NACH dem Laden geschrieben (der Abgleich beim Laden loescht eine blosse Kurzfassung). Stumm gestartet (media.volume_scale 0.0), wie alle Firefox-Tests.
import { Builder, By, Key } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vervollstaendige } from '../../src/einstellungen.ts';
import { PACK_STILE_TEXTE, SCHAU_TEXTE } from '../../src/oberflaeche/bedienung-texte.ts';
import { FEHLER_SPEICHERN, NAME_ABDECKUNG, NAME_KONTROLLE, NAME_LEDGER, NAME_PACK, NAME_STIL, NAME_UEBER, NAME_UEBERSICHT, NAME_WO, VIDEO_WAHL_GANZ, VIDEO_WAHL_ZONEN} from '../../src/oberflaeche/gemeinsam.ts';
import { FREISCHALTUNGEN, kurzAusRoh } from '../../src/pack/vertrag.ts';
import { PACK_NOTIZ_SCHLUESSEL, nachAbstellen, nachEinschalten } from '../../src/pack-notiz/logik.ts';
import { presetDef } from '../../src/preset-def.ts';
import { FREI_OHNE_PACK, PRESET_IDS, CUSTOM_ID } from '../../src/presets.ts';
import { STEIGERUNG_SCHLUESSEL } from '../../src/steigerung.ts';
import { REITER } from '../../entrypoints/options/reiter-daten.ts';
import { ROSE_HELL } from '../../src/oberflaeche/design/werte.ts';
import { PACK_FELD_TEXTE, NOTIZ_SCHALTER_TEXTE, SCHAU_KAUF_TEXTE, UMSCHALTER_TEXTE } from '../../entrypoints/options/demo-texte.ts';
import { PAUSE_KNOPF_AN, PAUSE_KNOPF_AUS, UEBERSICHT_TEXTE, uebersichtWerte } from '../../entrypoints/options/uebersicht-texte.ts';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 240 s ueberschritten');
  process.exit(1);
}, 240_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const GECKO_ID = 'veil@hypnomia';

const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:firefox)`);
  process.exit(1);
}

async function installiere(treiber, paketPfad) {
  await treiber.execute(new Command('install addon').setParameter('path', paketPfad).setParameter('temporary', true));
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0;
let rot = 0;
function pruefe(bedingung, text) {
  if (bedingung) ok++;
  else {
    rot++;
    console.error(`firefox: ROT  ${text}`);
  }
}
const gleich = (a, b, text) => pruefe(JSON.stringify(a) === JSON.stringify(b), `${text}: ${JSON.stringify(a)} statt ${JSON.stringify(b)}`);

let driver;
const uuid = randomUUID();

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

async function bis(beschreibung, fn, frist = 15_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(50);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)})`);
}

const js = (code, ...args) => driver.executeScript(code, ...args);
// Ein Skript im Chrome-Kontext des Browsers (fuer Einstellungen des Browsers), danach zurueck in den Seitenkontext.
const imChrome = async (code) => {
  await driver.setContext(firefox.Context.CHROME);
  try {
    return await driver.executeScript(code);
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
};
const speicher = (schluessel) => imSeitenkontext(`const a = await api.storage.local.get(args[0]); return a[args[0]] ?? null;`, schluessel);
const setze = (o) => imSeitenkontext(`await api.storage.local.set(args[0]);`, o);
const entferne = (k) => imSeitenkontext(`await api.storage.local.remove(args[0]);`, k);
const einst = () => speicher('einstellungen');
const alles = async () => {
  const a = await imSeitenkontext(`return await api.storage.local.get(null);`);
  for (const k of ['ledger', 'ledgerMinute', 'steigerung', 'gesichterStand', 'besuchZeitplan', 'besuchZuletzt', 'meldungStand', 'blitzZeitplan']) delete a[k];
  return a;
};
const EINSTIEG_FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 };
const packMit = (freischaltungen) => ({ id: 't', version: '1.0.0', titel: 'T', freischaltungen: [...freischaltungen], bilder: 7, groesse: 1, importiert: 1 });
const ALLE = FREISCHALTUNGEN;
const RESET = ['pack', 'einstellungen', 'einstieg', 'quizWarnungGesehen', 'spiraleWarnungGesehen', PACK_NOTIZ_SCHLUESSEL, STEIGERUNG_SCHLUESSEL, 'einrichtenFuer'];
const NAMEN = REITER.map((r) => r.name);
const stilName = (k) => presetDef({ preset: k }, null).gewaehlt.name;

const text = async (css) => (await js(`const e = document.querySelector(arguments[0]); return e ? e.textContent.trim() : null`, css));
const sichtbar = (css) => js(`const e = document.querySelector(arguments[0]); return !!e && !e.hidden && e.getClientRects().length > 0;`, css);
const anzahlSichtbar = (css) => js(`return [...document.querySelectorAll(arguments[0])].filter((e) => !e.hidden && e.getClientRects().length > 0).length`, css);
const anzahl = (css) => js(`return document.querySelectorAll(arguments[0]).length`, css);
const attr = (css, a) => js(`const e = document.querySelector(arguments[0]); return e ? e.getAttribute(arguments[1]) : null`, css, a);
const imBlick = (css) =>
  js(`const e = document.querySelector(arguments[0]); if (!e || e.getClientRects().length === 0) return false; const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight;`, css);
const unterKopf = (css) =>
  js(`const e = document.querySelector(arguments[0]); const k = document.getElementById('leiste').getBoundingClientRect(); return Math.round(e.getBoundingClientRect().top - k.bottom);`, css);
const klick = async (css) => (await driver.findElement(By.css(css))).click();
const gewaehlt = () => js(`return [...document.querySelectorAll('[role=tab][aria-selected=true]')].map((t) => t.textContent)`);
const tabKlick = async (name) => {
  await (await driver.findElement(By.xpath(`//*[@role='tab'][normalize-space(.)='${name}']`))).click();
  await bis(`Reiter ${name}`, async () => (await gewaehlt())[0] === name);
};
const warteBereit = () => bis('Seite gezeichnet', async () => js(`return document.body.getAttribute('data-veil-ordnung') === 'bereit'`).catch(() => false));
const url = (anker = '') => `moz-extension://${uuid}/options.html${anker}`;
const setzePack = async (f) => {
  await setze({ pack: packMit(f) });
  await bis('Pack gezeigt', async () => (await attr('#erwachsen', 'data-zu')) === '0');
};
const entfernePack = async () => {
  await entferne(['pack']);
  await bis('Pack weg', async () => (await attr('#erwachsen', 'data-zu')) === '1');
};
// Frische Seite mit gesetztem Speicher (Pack nach dem Laden).
async function lade({ anker = '', vorher = {}, pack = null } = {}) {
  await driver.get(url());
  await entferne(RESET);
  await setze({ einstieg: EINSTIEG_FERTIG, ...vorher });
  if (anker.startsWith('#schau-')) {
    // Der Anker #schau-<kennung> wird beim Laden ausgewertet und in der Adresse durch den von Look ersetzt (schau-anker.ts): ein Neuladen danach braeuchte ihn nicht mehr.
    // Darum frisch aus about:blank mit dem Anker laden, ohne Neuladen.
    await driver.get('about:blank');
    await driver.get(url(anker));
  } else {
    await driver.get(url(anker));
    await driver.navigate().refresh();
  }
  await warteBereit();
  if (pack) await setzePack(pack);
}
const ANKER = [
  ['neu', 'pack'], ['stand', 'pack'], ['abschnitt-stil', 'stil'], ['kontrolle', 'extras'], ['ledger', 'ledger'], ['ueber', 'ueber'], ['erwachsen', 'erwachsen'],
  ['ton', 'extras'], ['covering', 'zonen'], ['abschnitt-zonen', 'zonen'], ['abschnitt-stimmung', 'zonen'], ['abschnitt-ausnahmen', 'erwachsen'], ['abschnitt-interview', 'ueber'],
];
const nameVon = (rid) => REITER.find((r) => r.id === rid).name;
const kartenLabel = (k) => driver.findElement(By.css(`label.preset-karte:has(#preset-${k})`));
const schauKnopf = (k) => driver.findElement(By.css(`.preset-huelle:has(#preset-${k}) .preset-schau`));
const schauSatz = () => text('.vorschau-spalte .v-vorschau-schau');
const schauSichtbar = () => sichtbar('.vorschau-spalte .v-vorschau-schau');
// Den Knopf "Back to yours" gibt es zweimal (Spalte und grosses Fenster): der Klick geht an den, der wirklich zu sehen ist (nicht hidden, nicht im geschlossenen Fenster).
const zurueck = async () => {
  const knoepfe = await driver.findElements(By.css('#vorschau-spalte button.v-vorschau-zurueck'));
  for (const k of knoepfe) {
    if (await k.isDisplayed()) {
      await driver.executeScript(`arguments[0].scrollIntoView({ block: 'center' })`, k);
      return k.click();
    }
  }
  throw new Error('kein sichtbarer Knopf Back to yours');
};

// Die Zeilen der Zustandsliste aus dem DOM
const listeImDom = () =>
  js(`return [...document.querySelectorAll('#stand-liste [data-zeile]')].map((z) => ({ id: z.dataset.zeile, was: z.querySelector('.stand-was').textContent, haupt: z.querySelector('.haupt').textContent, neben: z.querySelector('.neben').hidden ? null : z.querySelector('.neben').textContent, label: z.querySelector('button.weiter').getAttribute('aria-label') }))`);
async function pruefeListe(pack, beschr) {
  const soll = uebersichtWerte(vervollstaendige(await einst()), pack);
  const ist = await bis(`Liste ${beschr}`, async () => {
    const l = await listeImDom();
    const stimmt = l.length === soll.length && soll.every((z, i) => l[i].id === z.id && l[i].haupt === z.wert && l[i].neben === z.neben);
    return stimmt ? l : false;
  }).catch(() => null);
  pruefe(ist !== null, `E3 Liste ${beschr}: ${JSON.stringify(await listeImDom())} statt ${JSON.stringify(soll.map((z) => [z.id, z.wert, z.neben]))}`);
  if (ist) pruefe(soll.every((z, i) => ist[i].was.includes(z.was) && ist[i].label === UEBERSICHT_TEXTE.aendernLabel(z.was)), `E3 Liste ${beschr}: Was und Knopf-Name`);
}

// Vierzehn Schalter
const SCHALTER = [
  ['augenbalken', NAME_STIL, (e) => e.augenbalken],
  ['strict', NAME_ABDECKUNG, (e) => e.strict],
  ['erw-ersatz', NAME_WO, (e) => e.erwachsen.komplettErsatz],
  ['erw-inhalt', NAME_WO, (e) => e.erwachsen.erkennenAmInhalt],
  ['ruhig', NAME_KONTROLLE, (e) => e.ruhig],
  ['kon-werbung', NAME_KONTROLLE, (e) => e.kontrolle.werbung],
  ['kon-leerlauf', NAME_KONTROLLE, (e) => e.kontrolle.leerlauf],
  ['kon-tabtitel', NAME_KONTROLLE, (e) => e.kontrolle.tabtitel],
  ['kon-meldungen', NAME_KONTROLLE, (e) => e.kontrolle.meldungen],
  ['kon-besuche', NAME_KONTROLLE, (e) => e.kontrolle.besuche],
  ['ton-an', NAME_KONTROLLE, (e) => e.ton.an],
  ['einrichten-erw-an', NAME_PACK, (e) => e.erwachsen.an],
  ['einrichten-leerlauf', NAME_PACK, (e) => e.kontrolle.leerlauf],
  ['notiz-schalter', NAME_UEBER, (_e, a) => !(a[PACK_NOTIZ_SCHLUESSEL]?.aus ?? false)],
];
const standAlles = async () => {
  const a = await imSeitenkontext(`return await api.storage.local.get(null);`);
  return { e: vervollstaendige(a.einstellungen), a };
};

let code = 0;
try {
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 30_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await installiere(driver, paket);
  await oeffne('options.html');

  // ---- E1: Aufbau ----
  await lade();
  gleich(await js(`return [...document.querySelectorAll('[role=tablist] [role=tab]')].map((t) => t.textContent)`), NAMEN, 'E1 acht Reiter in der Reihenfolge');
  gleich(await gewaehlt(), [NAME_UEBERSICHT], 'E1 ohne Anker ist Overview gewaehlt');
  for (const r of REITER) {
    await tabKlick(r.name);
    pruefe((await anzahlSichtbar('[role=tabpanel]')) === 1, `E1 ${r.name}: genau ein Panel sichtbar`);
    pruefe((await anzahlSichtbar('h1.titel')) === 1 && (await text(`#panel-${r.id} h1.titel`)) === r.name, `E1 ${r.name}: h1.titel gleich dem Namen`);
  }
  pruefe((await anzahl('header h1')) === 0 && (await anzahl('#leiste')) === 1, 'E1 kein h1 im Kopf, ein klebender Kopf');

  // ---- E2: Anker beim Laden und beim Wechsel ----
  for (const [anker, bereich] of ANKER) {
    await lade({ anker: `#${anker}` });
    await bis(`Reiter fuer #${anker}`, async () => (await gewaehlt())[0] === nameVon(bereich));
    await bis(`Ziel #${anker} im Blick`, () => imBlick(`#${anker}`));
    pruefe((await sichtbar(`#${anker}`)) && (await unterKopf(`#${anker}`)) >= -1, `E2 #${anker} beim Laden: sichtbar und nicht unter dem Kopf (${await unterKopf(`#${anker}`)})`);
  }
  await lade();
  for (const [anker, bereich] of ANKER) {
    await js(`location.hash = '#' + arguments[0]`, anker);
    await bis(`Wechsel auf #${anker}`, async () => (await gewaehlt())[0] === nameVon(bereich));
    await bis(`Ziel #${anker} nach Wechsel im Blick`, () => imBlick(`#${anker}`));
    pruefe((await unterKopf(`#${anker}`)) >= -1, `E2 #${anker} beim Wechsel: nicht unter dem Kopf`);
  }

  // ---- E3: Zustandsliste ----
  const roh = { schwelle: 0.13 };
  await lade({ vorher: { einstellungen: roh } });
  await pruefeListe(null, 'Ausgangsstand');
  gleich(await einst(), roh, 'E3 Laden und Ansehen schreiben nichts');
  pruefe((await anzahl('[data-zeile="pack"]')) === 0 && (await anzahl('#stand-liste [data-zeile]')) === 5, 'E3 ohne Pack fuenf Zeilen, keine Zeile Mia Pack');
  await tabKlick(NAME_STIL);
  await (await kartenLabel('blur')).click();
  await bis('Stil blur', async () => (await einst()).preset === 'blur');
  await tabKlick(NAME_UEBERSICHT);
  await pruefeListe(null, 'nach Stilwechsel');
  pruefe((await text('[data-zeile="stil"] .haupt')) === stilName('blur'), 'E3 Zeile Look nennt den Stil');
  await setze({ einstellungen: { ...(await einst()), schwelle: 0.22 } });
  await pruefeListe(null, 'nach Stimmung');
  await tabKlick(NAME_WO);
  await driver.findElement(By.css('#ausnahme-feld')).sendKeys('example.com');
  await klick('#ausnahme-add');
  await bis('Ausnahme', async () => ((await einst()).ausnahmen ?? []).length === 1);
  await tabKlick(NAME_UEBERSICHT);
  await pruefeListe(null, 'nach Ausnahme');
  pruefe((await text('[data-zeile="wo"] .haupt')) === UEBERSICHT_TEXTE.seitenLassen(1), 'E3 Zeile Where I watch nennt die Ausnahme');
  await tabKlick(NAME_KONTROLLE);
  await klick('#ruhig');
  await bis('Calm mode', async () => (await einst()).ruhig === true);
  await tabKlick(NAME_UEBERSICHT);
  await pruefeListe(null, 'nach Calm mode');
  pruefe((await text('[data-zeile="extras"] .haupt')) === UEBERSICHT_TEXTE.calm(true), 'E3 Zeile Extras nennt Calm mode');
  const vorRundgang = await alles();
  for (const z of uebersichtWerte(vervollstaendige(await einst()), null)) {
    await tabKlick(NAME_UEBERSICHT);
    await klick(`[data-zeile="${z.id}"] button.weiter`);
    // Jede Bedingung ist ein eigener Fall: scheitert das Warten, zaehlt ein roter Fall, der Lauf bricht nicht ab.
    const reiterOffen = await bis(`Change ${z.id}`, async () => (await gewaehlt())[0] === nameVon(z.reiter)).then(() => true, () => false);
    pruefe(reiterOffen, `E3 Change ${z.id} oeffnet ${z.reiter} (gewaehlt: ${JSON.stringify(await gewaehlt())})`);
    const zielImBlick = await bis(`Ziel ${z.ziel}`, () => imBlick(`#${z.ziel}`)).then(() => true, () => false);
    pruefe(zielImBlick, `E3 Change ${z.id}: das Ziel #${z.ziel} steht im Blick`);
  }
  gleich(await alles(), vorRundgang, 'E3 der Rundgang ueber Change schreibt nichts');
  await tabKlick(NAME_UEBERSICHT);
  await setzePack(ALLE);
  await pruefeListe(kurzAusRoh(packMit(ALLE)), 'mit Pack');
  pruefe((await anzahl('#stand-liste [data-zeile]')) === 6 && (await text('[data-zeile="pack"] .haupt')) === UEBERSICHT_TEXTE.packDa, 'E3 mit Pack sechs Zeilen, Mia Pack in place');

  // ---- E5: vierzehn Schalter ----
  await lade({ pack: ALLE });
  for (const [sid, bereich, wert] of SCHALTER) {
    await tabKlick(bereich);
    const css = `#${sid}`;
    pruefe((await attr(css, 'role')) === 'switch' && (await js(`return document.querySelector(arguments[0]).tagName`, css)) === 'BUTTON', `E5 ${sid} ist button[role=switch]`);
    const v = await standAlles();
    const an = wert(v.e, v.a);
    pruefe((await attr(css, 'aria-checked')) === String(an), `E5 ${sid}: aria-checked zeigt den Speicher`);
    const hoehe = await js(`return document.querySelector(arguments[0]).getBoundingClientRect().height`, css);
    pruefe(hoehe >= 43.5, `E5 ${sid}: mindestens 44 Pixel hoch (${hoehe})`);
    await js(`document.querySelector(arguments[0]).scrollIntoView({ block: 'center' })`, css);
    await driver.findElement(By.css(css)).sendKeys(' ');
    const flipp = await bis(`${sid} nach Leertaste`, async () => {
      const n = await standAlles();
      return wert(n.e, n.a) === !an && (await attr(css, 'aria-checked')) === String(!an);
    }).catch(() => false);
    pruefe(flipp === true, `E5 ${sid}: Leertaste stellt um, der Speicher folgt`);
    await driver.findElement(By.css(css)).sendKeys(' ');
    const zurueckErg = await bis(`${sid} zurueck`, async () => {
      const n = await standAlles();
      return wert(n.e, n.a) === an && (await attr(css, 'aria-checked')) === String(an);
    }).catch(() => false);
    pruefe(zurueckErg === true, `E5 ${sid}: zweite Leertaste stellt zurueck`);
  }
  pruefe((await anzahl('label.schalter, input[type=checkbox][role=switch], span.regler')) === 0, 'E5 keine alte Schalter-Bauweise');
  // gesperrt
  await lade({ vorher: { einstellungen: { erwachsen: { stufe: 'hot', an: false, komplettErsatz: false, erkennenAmInhalt: true, eigeneSeiten: [] } } }, pack: ALLE });
  await tabKlick(NAME_WO);
  pruefe((await attr('#erw-ersatz', 'aria-disabled')) === 'true', 'E5 erw-ersatz ist bei erwachsen.an aus gesperrt');
  const vorGesperrt = await alles();
  await js(`document.getElementById('erw-ersatz').scrollIntoView({ block: 'center' })`);
  await driver.findElement(By.css('#erw-ersatz')).sendKeys(' ');
  await warte(250);
  gleich(await alles(), vorGesperrt, 'E5 ein Druck auf den gesperrten Schalter aendert nichts');
  // zusaetzlich ein echter Mausklick: aria-checked und Speicher bleiben, der Schalter bleibt gesperrt
  const checkedVor = await attr('#erw-ersatz', 'aria-checked');
  await driver.findElement(By.css('#erw-ersatz')).click();
  await warte(250);
  pruefe((await attr('#erw-ersatz', 'aria-checked')) === checkedVor && (await attr('#erw-ersatz', 'aria-disabled')) === 'true', 'E5 ein Klick auf den gesperrten Schalter laesst aria-checked und die Sperre');
  gleich(await alles(), vorGesperrt, 'E5 ein Klick auf den gesperrten Schalter aendert den Speicher nicht');

  // ---- E6: Videos ----
  await lade();
  await tabKlick(NAME_STIL);
  gleich(await js(`return [...document.querySelectorAll('select#video-zonen option')].map((o) => [o.value, o.textContent])`), [['zonen', VIDEO_WAHL_ZONEN], ['ganz', VIDEO_WAHL_GANZ]], 'E6 Auswahl mit zwei Wahlen');
  pruefe((await js(`return document.getElementById('video-zonen').value`)) === vervollstaendige(null).video, 'E6 zeigt den Speicher');
  await js(`const s = document.getElementById('video-zonen'); s.value = 'ganz'; s.dispatchEvent(new Event('change', { bubbles: true }));`);
  await bis('video ganz', async () => (await einst()).video === 'ganz');
  await setze({ einstellungen: { ...(await einst()), video: 'zonen' } });
  await bis('Auswahl folgt', async () => (await js(`return document.getElementById('video-zonen').value`)) === 'zonen');
  pruefe(true, 'E6 Wechsel schreibt video, die Auswahl folgt dem Speicher');

  // ---- E7: ein Kopf ----
  await lade();
  pruefe((await anzahl('#pause-leiste')) === 0 && (await anzahl('#pause')) === 1, 'E7 ein Pause-Knopf, keine #pause-leiste');
  const pausenWechsel = async (ziel) => {
    await klick('#pause');
    await bis(`pause ${ziel}`, async () => ((await einst()) ?? {}).pause === ziel);
  };
  for (const name of NAMEN) {
    await tabKlick(name);
    await js(`window.scrollTo(0, document.documentElement.scrollHeight)`);
    await warte(300);
    pruefe(
      await js(`const e = document.getElementById('pause'); const r = e.getBoundingClientRect(); const o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && !!o && e.contains(o);`),
      `E7 #pause in ${name} im Blick und nicht verdeckt`,
    );
    pruefe((await text('#pause')) === PAUSE_KNOPF_AUS, `E7 ${name}: Knopf heisst ${PAUSE_KNOPF_AUS}`);
    await pausenWechsel(true);
    pruefe((await text('#pause')) === PAUSE_KNOPF_AN, `E7 ${name}: nach Pause heisst er ${PAUSE_KNOPF_AN}`);
    await pausenWechsel(false);
  }
  await js(`const sl = (window.wrappedJSObject && window.wrappedJSObject.browser ? window.wrappedJSObject.browser : (window.browser || window.chrome)).storage.local; window.__echt = sl.set.bind(sl); sl.set = (o) => ('einstellungen' in o ? Promise.reject(new Error('Test')) : window.__echt(o));`);
  await tabKlick(NAME_ABDECKUNG);
  await klick('#strict');
  await bis('Fehlersatz', async () => (await sichtbar('#speicher-meldung')) && (await text('#speicher-meldung')) === FEHLER_SPEICHERN);
  for (const name of NAMEN) {
    await tabKlick(name);
    await js(`window.scrollTo(0, document.documentElement.scrollHeight)`);
    await warte(150);
    pruefe((await sichtbar('#speicher-meldung')) && (await text('#speicher-meldung')) === FEHLER_SPEICHERN && (await imBlick('#speicher-meldung')), `E7 Fehlersatz in ${name} im Blick`);
  }
  // wie Chromium E7: ein Element, das im verborgenen Bereich speichert; der Satz steht im Kopf, auch wenn man gerade woanders ist
  await js(`const m = document.getElementById('speicher-meldung'); m.textContent = ''; m.hidden = true;`);
  await tabKlick(NAME_LEDGER);
  await js(`document.getElementById('kon-leerlauf').click()`);
  const verborgen = await bis('Fehlersatz aus verborgenem Bereich', async () => (await sichtbar('#speicher-meldung')) && (await text('#speicher-meldung')) === FEHLER_SPEICHERN).then(() => true, () => false);
  pruefe(verborgen && !(await sichtbar('#panel-extras')) && (await imBlick('#speicher-meldung')), 'E7 Fehlersatz aus einem verborgenen Bereich steht im Kopf, im Blick');
  await js(`const sl = (window.wrappedJSObject && window.wrappedJSObject.browser ? window.wrappedJSObject.browser : (window.browser || window.chrome)).storage.local; sl.set = window.__echt;`);

  // ---- E8: Look ohne Pack ----
  await lade({ vorher: { einstellungen: { preset: 'mosaik' } } });
  await tabKlick(NAME_STIL);
  pruefe((await sichtbar('#preset-karten .preset-pack-kasten')) && (await text('#preset-pack-titel')) === PACK_STILE_TEXTE.titel, 'E8 Gruppe "Needs the Mia Pack" sichtbar');
  gleich(await js(`return [...document.querySelectorAll('#preset-gruppe-klassisch')][0].parentElement.querySelectorAll('input[type=radio]').length`), 3, 'E8 drei freie Karten');
  const gesperrt = [...PRESET_IDS].filter((k) => !FREI_OHNE_PACK.includes(k)).concat(CUSTOM_ID);
  gleich(await js(`return [...document.querySelectorAll('.preset-pack-kasten input[type=radio]')].map((r) => [r.value, r.disabled])`).then((l) => l.map((x) => x[0]).sort()), [...gesperrt].sort(), 'E8 zehn Karten im Kasten');
  for (const k of gesperrt) {
    pruefe(
      (await js(`const h = document.getElementById('preset-' + arguments[0]).closest('.preset-huelle'); const s = h.querySelector('.preset-schloss'); const b = h.querySelector('.preset-schau'); return document.getElementById('preset-' + arguments[0]).disabled && !s.hidden && !b.hidden && s.getClientRects().length > 0 && b.getClientRects().length > 0`, k)) === true,
      `E8 ${k}: gesperrt, mit Schloss und Schau-Knopf`,
    );
  }
  for (const k of FREI_OHNE_PACK) pruefe((await js(`const b = document.getElementById('preset-' + arguments[0]).closest('.preset-huelle').querySelector('.preset-schau'); return !b || b.hidden`, k)) === true, `E8 ${k}: kein Schau-Knopf`);
  await setzePack(ALLE);
  pruefe(!(await sichtbar('#preset-karten .preset-pack-kasten')), 'E8 mit Pack kein Kasten');
  await entfernePack();
  pruefe(await sichtbar('#preset-karten .preset-pack-kasten'), 'E8 ohne Pack wieder da');

  // ---- E9: Schau und Kaufweg ----
  await lade({ vorher: { einstellungen: { preset: 'mosaik' } } });
  await tabKlick(NAME_STIL);
  const vorSchau = await alles();
  await js(`const r = document.getElementById('preset-mia-mosaik'); r.click(); r.closest('label').click();`);
  await warte(200);
  gleich(await alles(), vorSchau, 'E9 Klick auf die gesperrte Karte aendert nichts');
  await js(`document.getElementById('preset-mia-mosaik').closest('.preset-huelle').querySelector('.preset-schau').scrollIntoView({ block: 'center' })`);
  await (await schauKnopf('mia-mosaik')).click();
  await bis('Schau', schauSichtbar);
  pruefe((await schauSatz()) === SCHAU_TEXTE.satzKarte(stilName('mosaik')), `E9 Satz der Schau: ${await schauSatz()}`);
  pruefe((await text('.vorschau-spalte .v-vorschau-kaufen')) === SCHAU_KAUF_TEXTE.knopf && (await text('.vorschau-spalte .v-vorschau-preis')) === SCHAU_KAUF_TEXTE.preis, 'E9 Kaufweg und Preis');
  pruefe((await text('.vorschau-spalte .v-vorschau-zurueck')) === SCHAU_KAUF_TEXTE.zurueck, 'E9 Back to yours');
  gleich(await alles(), vorSchau, 'E9 der Schau-Knopf schreibt nichts');
  await js(`document.querySelector('.vorschau-spalte .v-vorschau-kauf:not([hidden]) .v-vorschau-kaufen').click()`);
  await bis('Kaufweg', async () => (await gewaehlt())[0] === NAME_PACK);
  pruefe((await imBlick('#neu-titel')) && (await js(`return document.activeElement.id`)) === 'neu-titel', 'E9 Get the Mia Pack oeffnet den Kaufblock');
  gleich(await alles(), vorSchau, 'E9 der Kaufweg schreibt nichts');
  await tabKlick(NAME_STIL);
  await zurueck();
  await bis('Schau beendet', async () => !(await schauSichtbar()));
  gleich(await alles(), vorSchau, 'E9 Back to yours schreibt nichts');

  // ---- E10: Umschalter und Feld Mia Pack ----
  pruefe(await sichtbar('#vorschau-wahl-ort'), 'E10 Umschalter ohne Pack sichtbar');
  const knoepfe = () => js(`return [...document.querySelectorAll('#vorschau-wahl-ort .vorschau-wahl[role=group] button')].map((b) => [b.textContent.trim(), b.getAttribute('aria-pressed')])`);
  gleich(await knoepfe(), [[stilName('mosaik'), 'true'], [UMSCHALTER_TEXTE.mitPack, 'false']], 'E10 zwei Knoepfe');
  await (await driver.findElements(By.css('#vorschau-wahl-ort button')))[1].click();
  await bis('Schau ueber Umschalter', schauSichtbar);
  gleich(await knoepfe(), [[stilName('mosaik'), 'false'], [UMSCHALTER_TEXTE.mitPack, 'true']], 'E10 With my Pack gedrueckt');
  await (await driver.findElements(By.css('#vorschau-wahl-ort button')))[0].click();
  await bis('Schau beendet', async () => !(await schauSichtbar()));
  gleich(await alles(), vorSchau, 'E10 der Umschalter schreibt nichts');
  await tabKlick(NAME_UEBERSICHT);
  pruefe((await text('#pack-feld-ort .pack-feld-titel')) === PACK_FELD_TEXTE.titel && (await text('#pack-feld-ort .pack-feld-status')) === PACK_FELD_TEXTE.status && (await text('#pack-feld-ort .pack-feld-preis')) === PACK_FELD_TEXTE.preis, 'E10 Feld Mia Pack mit Titel, Status und Preis');
  gleich(await js(`return [...document.querySelectorAll('#pack-feld-ort .pack-feld-liste li')].map((l) => l.textContent)`), [...PACK_FELD_TEXTE.liste], 'E10 die vier Listenpunkte');
  pruefe((await text('#pack-feld-kaufen')) === PACK_FELD_TEXTE.kaufen && (await text('#pack-feld-datei')) === PACK_FELD_TEXTE.datei && (await text('#pack-feld-zeigen')) === PACK_FELD_TEXTE.zeigen, 'E10 die drei Knoepfe des Feldes');
  await klick('#pack-feld-datei');
  await bis('Dateiweg', async () => (await gewaehlt())[0] === NAME_PACK);
  pruefe((await imBlick('#neu')) && (await js(`return document.activeElement.id`)) === 'neu', 'E10 Choose the pack file fuehrt zu #neu');
  await tabKlick(NAME_UEBERSICHT);
  await klick('#pack-feld-zeigen');
  await bis('See it with my Pack', async () => (await gewaehlt())[0] === NAME_STIL);
  await bis('Schau vom Feld', schauSichtbar);
  pruefe((await schauSatz()) === SCHAU_TEXTE.satzKarte(stilName('mosaik')), 'E10 See it with my Pack oeffnet Look mit der Schau');
  gleich(await alles(), vorSchau, 'E10 das Feld schreibt nichts');
  await setzePack(ALLE);
  pruefe(!(await sichtbar('#vorschau-wahl-ort')) && !(await sichtbar('#pack-feld-ort')), 'E10 mit Pack weder Umschalter noch Feld');

  // ---- E13: Notiz-Schalter ----
  await lade();
  await tabKlick(NAME_UEBER);
  pruefe((await attr('#notiz-schalter', 'aria-checked')) === 'true', 'E13 ohne Stand ist die Notiz an');
  pruefe((await speicher(PACK_NOTIZ_SCHLUESSEL)) === null && (await einst()) === null, 'E13 Laden schreibt nichts');
  pruefe((await text('#notiz-schalter-zeile')).includes(NOTIZ_SCHALTER_TEXTE.titel) && (await text('#notiz-schalter-zeile')).includes(NOTIZ_SCHALTER_TEXTE.hinweis), 'E13 Titel und Hinweis');
  await klick('#notiz-schalter');
  await bis('Notiz aus', async () => (await speicher(PACK_NOTIZ_SCHLUESSEL))?.aus === true);
  const aus = await speicher(PACK_NOTIZ_SCHLUESSEL);
  gleich(aus, nachAbstellen(null), 'E13 Aus schreibt nachAbstellen');
  await klick('#notiz-schalter');
  await bis('Notiz an', async () => (await speicher(PACK_NOTIZ_SCHLUESSEL))?.aus === false);
  gleich(await speicher(PACK_NOTIZ_SCHLUESSEL), nachEinschalten(aus), 'E13 An schreibt nachEinschalten');
  await setze({ [PACK_NOTIZ_SCHLUESSEL]: { ...aus, aus: true } });
  await bis('Schalter folgt', async () => (await attr('#notiz-schalter', 'aria-checked')) === 'false');
  pruefe(true, 'E13 der Schalter folgt einer fremden Aenderung');
  await setze({ [PACK_NOTIZ_SCHLUESSEL]: { ...aus, aus: false } });
  await bis('Schalter folgt zurueck', async () => (await attr('#notiz-schalter', 'aria-checked')) === 'true');
  await js(`const sl = (window.wrappedJSObject && window.wrappedJSObject.browser ? window.wrappedJSObject.browser : (window.browser || window.chrome)).storage.local; window.__echt = sl.set.bind(sl); sl.set = (o) => ('${PACK_NOTIZ_SCHLUESSEL}' in o ? Promise.reject(new Error('Test')) : window.__echt(o));`);
  await klick('#notiz-schalter');
  await bis('Fehlersatz der Notiz', async () => (await text('#speicher-meldung')) === FEHLER_SPEICHERN);
  await bis('Schalter steht wieder', async () => (await attr('#notiz-schalter', 'aria-checked')) === 'true');
  pruefe((await einst()) === null, 'E13 die Notiz schreibt nie in die Einstellungen');

  // ---- E14: Anker #schau-<kennung> ----
  await lade({ anker: '#schau-mia-wort', vorher: { einstellungen: { preset: 'mosaik' } } });
  await bis('Look offen', async () => (await gewaehlt())[0] === NAME_STIL);
  await bis('Schau gestartet', schauSichtbar);
  pruefe((await js(`return location.hash`)) === `#${REITER.find((r) => r.id === 'stil').anker}`, 'E14 die Adresse zeigt den Anker von Look');
  pruefe((await einst()).preset === 'mosaik', 'E14 der Anker waehlt nichts');
  await tabKlick(NAME_UEBERSICHT);
  await zurueckSchau();
  for (const k of ['mosaik', 'gibtsnicht']) {
    await tabKlick(NAME_UEBERSICHT);
    await js(`location.hash = '#schau-' + arguments[0]`, k);
    await bis(`#schau-${k} oeffnet Look`, async () => (await gewaehlt())[0] === NAME_STIL);
    await warte(300);
    pruefe(!(await schauSichtbar()), `E14 #schau-${k}: nur Look, keine Schau`);
  }
  await setzePack(ALLE);
  await tabKlick(NAME_UEBERSICHT);
  await js(`location.hash = '#schau-mia-wort'`);
  await bis('mit Pack Look offen', async () => (await gewaehlt())[0] === NAME_STIL);
  await warte(300);
  pruefe(!(await schauSichtbar()), 'E14 mit Pack nur Look');

  // ---- E16: Handy, Seite im Iframe von 360 Pixel (das Fenster wird nicht schmaler als 500) ----
  async function handy(mitPack) {
    return driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const f = document.createElement('iframe');
       f.style.cssText = 'width:360px;height:800px;position:fixed;left:0;top:0;border:0';
       f.src = location.href.split('#')[0];
       f.onload = () => setTimeout(() => {
         const d = f.contentDocument;
         const aus = { handy: d.documentElement.getAttribute('data-handy'), breiten: [] };
         (async () => {
           for (const t of d.querySelectorAll('[role=tab]')) {
             t.click();
             // erst warten, bis das Panel sichtbar ist (hoechstens 3 s), dann messen: Wurzel UND body
             const p = d.getElementById(t.getAttribute('aria-controls'));
             for (let i = 0; i < 60 && (p.hidden || p.getClientRects().length === 0); i++) await new Promise((r) => setTimeout(r, 50));
             await new Promise((r) => setTimeout(r, 100));
             aus.breiten.push({ n: t.textContent, sichtbar: !p.hidden && p.getClientRects().length > 0, sw: d.documentElement.scrollWidth, iw: d.documentElement.clientWidth, bsw: d.body.scrollWidth, biw: d.body.clientWidth });
           }
           f.remove();
           fertig(aus);
         })();
       }, 1000);
       document.body.append(f);`,
    ).then((r) => ({ ...r, mitPack }));
  }
  await lade();
  const ohne = await handy(false);
  pruefe(ohne.handy === '1', 'E16 data-handy bei 360 Pixel');
  pruefe(ohne.breiten.length === 8 && ohne.breiten.every((b) => b.sichtbar && b.sw <= b.iw && b.bsw <= b.biw), `E16 ohne Pack kein waagrechter Ueberlauf ${JSON.stringify(ohne.breiten.map((b) => b.sw))}`);
  await setzePack(ALLE);
  const mit = await handy(true);
  pruefe(mit.breiten.length === 8 && mit.breiten.every((b) => b.sichtbar && b.sw <= b.iw && b.bsw <= b.biw), `E16 mit Pack kein waagrechter Ueberlauf ${JSON.stringify(mit.breiten.map((b) => b.sw))}`);
  pruefe((await js(`return document.documentElement.hasAttribute('data-handy')`)) === (await js(`return innerWidth < 700`)), 'E16 data-handy am Hauptfenster folgt der Breite');

  // ---- E18 bis E24: Faelle nach dem Pruefbericht (sinngemaess wie tests/chromium/optionen-e9d-a.spec.ts) ----
  const aktivIst = (css) => js(`const a = document.activeElement; return !!a && a !== document.body && a === document.querySelector(arguments[0]);`, css);
  const aktivName = () => js(`const a = document.activeElement; return !a ? '(nichts)' : a === document.body ? '(body)' : (a.id || a.tagName.toLowerCase());`);
  const gelingt = (beschreibung, fn, frist) => bis(beschreibung, fn, frist).then(() => true, () => false);
  const enter = () => driver.actions().sendKeys(Key.ENTER).perform();
  const fokussiere = (css) => js(`document.querySelector(arguments[0]).focus()`, css);

  // E18: "Change" und "See all" mit der Tastatur: Bereich, Fokus auf dem Titel des Ziels, nichts geschrieben
  const CHANGE_ZEILEN = [
    { zeile: 'stil', bereich: NAME_STIL, fokus: '#panel-stil h1.titel' },
    { zeile: 'zonen', bereich: NAME_ABDECKUNG, fokus: '#abschnitt-zonen h2' },
    { zeile: 'streng', bereich: NAME_ABDECKUNG, fokus: '#stimmung-titel' },
    { zeile: 'wo', bereich: NAME_WO, fokus: '#panel-erwachsen h1.titel' },
    { zeile: 'extras', bereich: NAME_KONTROLLE, fokus: '#panel-extras h1.titel' },
    { zeile: 'pack', bereich: NAME_PACK, fokus: '#panel-pack h1.titel' },
  ];
  for (const mitPack of [false, true]) {
    const wo = mitPack ? 'mit Pack' : 'ohne Pack';
    await lade({ pack: mitPack ? ALLE : null });
    await tabKlick(NAME_UEBERSICHT);
    const vorher = await alles();
    const zeilen = CHANGE_ZEILEN.filter((z) => z.zeile !== 'pack' || mitPack);
    pruefe((await anzahl('#stand-liste [data-zeile]')) === zeilen.length, `E18 ${wo}: ${zeilen.length} Zeilen in der Zustandsliste`);
    for (const z of zeilen) {
      const knopf = `#stand-liste [data-zeile="${z.zeile}"] button.weiter`;
      await fokussiere(knopf);
      pruefe(await aktivIst(knopf), `E18 ${wo} ${z.zeile}: der Knopf hat den Fokus`);
      await enter();
      pruefe(await gelingt(`E18 ${z.zeile} Bereich`, async () => JSON.stringify(await gewaehlt()) === JSON.stringify([z.bereich])), `E18 ${wo} ${z.zeile}: Bereich ${z.bereich} gewaehlt (ist ${JSON.stringify(await gewaehlt())})`);
      pruefe(await gelingt(`E18 ${z.zeile} Fokus`, () => aktivIst(z.fokus)), `E18 ${wo} ${z.zeile}: Fokus auf ${z.fokus}, ist ${await aktivName()}`);
      pruefe((await aktivName()) !== '(body)', `E18 ${wo} ${z.zeile}: Fokus nie auf body`);
      await tabKlick(NAME_UEBERSICHT);
    }
    await fokussiere('#uebersicht-ledger button');
    pruefe(await aktivIst('#uebersicht-ledger button'), `E18 ${wo}: "See all" hat den Fokus`);
    await enter();
    pruefe(await gelingt('E18 See all Bereich', async () => JSON.stringify(await gewaehlt()) === JSON.stringify([NAME_LEDGER])), `E18 ${wo} See all: Bereich ${NAME_LEDGER} (ist ${JSON.stringify(await gewaehlt())})`);
    pruefe(await gelingt('E18 See all Fokus', () => aktivIst('#panel-ledger h1.titel')), `E18 ${wo} See all: Fokus auf dem Titel des Ledger-Bereichs, ist ${await aktivName()}`);
    gleich(await alles(), vorher, `E18 ${wo}: nichts geschrieben`);
  }

  // E19: "See it with my Pack" im Feld "Mia Pack": Look, Schau, Fokus und aria-pressed; "Back to yours" beendet sie, Fokus bleibt sichtbar
  await lade();
  await tabKlick(NAME_UEBERSICHT);
  {
    const vorher = await alles();
    await klick('#pack-feld-zeigen');
    pruefe(await gelingt('E19 Look', async () => (await gewaehlt())[0] === NAME_STIL), 'E19 "See it with my Pack" waehlt Look');
    pruefe(await gelingt('E19 Schau', schauSichtbar), 'E19 die Schau ist sichtbar');
    pruefe((await attr('#vorschau-mit-pack', 'aria-pressed')) === 'true', 'E19 aria-pressed ist true');
    pruefe(await gelingt('E19 Fokus', () => aktivIst('#vorschau-mit-pack')), `E19 Fokus auf #vorschau-mit-pack, ist ${await aktivName()}`);
    await zurueck();
    pruefe(await gelingt('E19 Schau weg', async () => !(await schauSichtbar())), 'E19 nach "Back to yours" ist die Schau weg');
    pruefe((await attr('#vorschau-mit-pack', 'aria-pressed')) === 'false', 'E19 aria-pressed ist wieder false');
    pruefe(await gelingt('E19 Fokus danach', () => aktivIst('#vorschau-mit-pack')), `E19 Fokus nach "Back to yours" auf einem sichtbaren Element (#vorschau-mit-pack), ist ${await aktivName()}`);
    pruefe((await aktivName()) !== '(body)' && (await sichtbar('#vorschau-mit-pack')), 'E19 der Fokus liegt nie auf body');
    gleich(await alles(), vorher, 'E19 nichts geschrieben');
  }

  // E20: Kaufweg aus dem grossen Fenster der Schau
  await lade();
  await tabKlick(NAME_STIL);
  {
    const vorher = await alles();
    await klick('#vorschau-mit-pack');
    pruefe(await gelingt('E20 Schau', schauSichtbar), 'E20 die Schau ist sichtbar');
    const fenster = '.vorschau-spalte dialog.v-vorschau-dialog';
    let offen = false;
    try {
      await klick('.vorschau-spalte .v-vorschau-kachel');
      offen = await gelingt('E20 Fenster offen', () => js(`const d = document.querySelector(arguments[0]); return !!d && d.hasAttribute('open')`, fenster), 4000);
    } catch (e) {
      offen = false;
    }
    pruefe(offen, 'E20 das grosse Fenster oeffnet nicht (Beispielbilder im Testbau noetig), der Kaufweg ist nicht geprueft');
    if (offen) {
      await klick(`${fenster} .v-vorschau-kaufen`);
      pruefe(await gelingt('E20 Fenster zu', () => js(`return !document.querySelector(arguments[0]).hasAttribute('open')`, fenster)), 'E20 das Fenster ist nach dem Kauf-Knopf zu');
      pruefe(await gelingt('E20 Pack gewaehlt', async () => JSON.stringify(await gewaehlt()) === JSON.stringify([NAME_PACK])), `E20 Mia Pack ist gewaehlt (ist ${JSON.stringify(await gewaehlt())})`);
      pruefe((await attr('#reiter-pack', 'aria-selected')) === 'true', 'E20 #reiter-pack ist aria-selected');
      let reihe = 0;
      const t0 = Date.now();
      while (reihe < 6 && Date.now() - t0 < 8000) {
        reihe = (await aktivName()) === 'neu-titel' ? reihe + 1 : 0;
        if (reihe < 6) await warte(100);
      }
      pruefe(reihe >= 6, `E20 der Fokus liegt auf #neu-titel und bleibt dort (zuletzt ${await aktivName()})`);
    }
    gleich(await alles(), vorher, 'E20 nichts geschrieben');
  }

  // E21 (R6): nie beide Saetze, nie derselbe Satz doppelt
  await lade({ vorher: { einstellungen: { preset: 'mosaik-wort' } } });
  await tabKlick(NAME_STIL);
  {
    const saetze = () =>
      js(`return ['preset-wahl-bleibt', 'preset-pack-hinweis'].map((i) => { const e = document.getElementById(i); return e && e.getClientRects().length > 0 && !e.closest('[hidden]') && !e.hidden ? e.textContent.trim() : null; })`);
    const doppelt = (a, wo) => {
      pruefe(!(a[0] !== null && a[1] !== null), `E21 ${wo}: nicht beide Saetze ${JSON.stringify(a)}`);
      const t = a.filter((x) => x !== null);
      pruefe(new Set(t).size === t.length, `E21 ${wo}: kein Satz doppelt ${JSON.stringify(a)}`);
    };
    pruefe((await sichtbar('#preset-wahl-bleibt')) && !(await sichtbar('#preset-pack-hinweis')), 'E21 ohne Pack: "bleibt" sichtbar, Pack-Hinweis verborgen');
    doppelt(await saetze(), 'ohne Pack');
    await setzePack(ALLE);
    pruefe(await gelingt('E21 bleibt weg', async () => !(await sichtbar('#preset-wahl-bleibt'))), 'E21 mit Pack ist der Satz "bleibt" verborgen');
    doppelt(await saetze(), 'mit Pack');
    // Mit Pack (alle Freischaltungen, mosaik-wort waehlbar): grund.ts zeigt den Pack-Hinweis nur bei art 'pack' (bleibende Wahl ohne Pack oder Sperre des Packs); beides trifft hier nicht zu, also ist er verborgen und leer
    pruefe(await gelingt('E21 Pack-Hinweis weg', async () => !(await sichtbar('#preset-pack-hinweis'))), 'E21 mit Pack ist #preset-pack-hinweis verborgen');
    pruefe((await text('#preset-pack-hinweis')) === '', `E21 mit Pack ist #preset-pack-hinweis leer (${JSON.stringify(await text('#preset-pack-hinweis'))})`);
    gleich(await saetze(), [null, null], 'E21 mit Pack ist kein Satz der beiden sichtbar');
    pruefe((await einst()).preset === 'mosaik-wort', 'E21 der Stil bleibt gespeichert');
  }

  // E23 und E24: Seite im Iframe (das Fenster bleibt, wie bei E16); je Bereich wird der Reiter geklickt, auf das sichtbare Panel gewartet, dann gemessen
  async function imRahmen(breite, hoehe, proReiter) {
    return driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const f = document.createElement('iframe');
       f.style.cssText = 'width:${breite}px;height:${hoehe}px;position:fixed;left:0;top:0;border:0;z-index:99999';
       f.src = location.href.split('#')[0];
       const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));
       f.onload = async () => {
         try {
           const d = f.contentDocument;
           const w = f.contentWindow;
           for (let i = 0; i < 200 && d.body.getAttribute('data-veil-ordnung') !== 'bereit'; i++) await schlaf(50);
           const aus = [];
           for (const t of d.querySelectorAll('[role=tab]')) {
             t.click();
             const p = d.getElementById(t.getAttribute('aria-controls'));
             for (let i = 0; i < 60 && (p.hidden || p.getClientRects().length === 0); i++) await schlaf(50);
             aus.push(await (async () => { ${proReiter} })());
           }
           f.remove();
           fertig(aus);
         } catch (e) {
           f.remove();
           fertig({ fehlerText: String(e) });
         }
       };
       document.body.append(f);`,
    );
  }
  const REIHE = REITER.map((r) => r.id);
  // E23: 1280 mal 500, unten gerollt: erster Reiter unter dem Kopf im Fenster, letzter nach scrollIntoView im Fenster, #sprung hoechstens Fenster minus Kopf
  const niedrig = await imRahmen(1280, 500, `
    w.scrollTo(0, d.documentElement.scrollHeight);
    let m;
    for (let i = 0; i < 40; i++) {
      await schlaf(75);
      const kopf = d.getElementById('leiste').getBoundingClientRect();
      const sprung = d.getElementById('sprung');
      const tabs = [...sprung.querySelectorAll('[role=tab]')];
      const imFenster = (q) => q.top >= kopf.bottom - 1 && q.bottom <= w.innerHeight + 1;
      sprung.scrollTop = 0; // die Navigation rollt selbst: der erste Reiter zaehlt am Anfang ihres eigenen Rollwegs (sonst stuende sie noch, wohin die vorige Messung sie gerollt hat)
      const ersterOk = imFenster(tabs[0].getBoundingClientRect());
      tabs[tabs.length - 1].scrollIntoView({ block: 'nearest' });
      const letzter = tabs[tabs.length - 1].getBoundingClientRect();
      const hoehe = sprung.getBoundingClientRect().height;
      m = { name: t.textContent, ersterOk, letzterOk: imFenster(letzter), sprungOk: hoehe <= w.innerHeight - kopf.height + 1, hoehe: Math.round(hoehe), fenster: w.innerHeight, kopf: Math.round(kopf.height), letzter: Math.round(letzter.top) + '-' + Math.round(letzter.bottom) };
      if (m.ersterOk && m.letzterOk && m.sprungOk) break;
    }
    return m;`);
  pruefe(Array.isArray(niedrig) && niedrig.length === 8, `E23 acht Bereiche gemessen ${JSON.stringify(niedrig)}`);
  if (Array.isArray(niedrig)) for (const m of niedrig) pruefe(m.ersterOk && m.letzterOk && m.sprungOk, `E23 ${m.name}: erster und letzter Reiter im Fenster, #sprung nicht hoeher als Fenster minus Kopf ${JSON.stringify(m)}`);
  // E24: 360 mal 640: Spalte nur in Look und What I cover sichtbar (sonst display none, also kein Fokusziel), bei 1280 in jedem Bereich
  const spalte = `const s = d.querySelector('.vorschau-spalte'); return { name: t.textContent, sichtbar: !!s && s.getClientRects().length > 0, anzeige: s ? w.getComputedStyle(s).display : null };`;
  const schmal = await imRahmen(360, 640, spalte);
  pruefe(Array.isArray(schmal) && schmal.length === 8, `E24 acht Bereiche bei 360 gemessen ${JSON.stringify(schmal)}`);
  if (Array.isArray(schmal)) schmal.forEach((m, i) => { const soll = REIHE[i] === 'stil' || REIHE[i] === 'zonen'; pruefe(m.sichtbar === soll && (soll || m.anzeige === 'none'), `E24 ${m.name} bei 360: Spalte ${soll ? 'sichtbar' : 'verborgen (display none)'} ${JSON.stringify(m)}`); });
  const breit = await imRahmen(1280, 900, spalte);
  pruefe(Array.isArray(breit) && breit.length === 8 && breit.every((m) => m.sichtbar), `E24 bei 1280 in jedem Bereich sichtbar ${JSON.stringify(breit)}`);

  // E25 (Festlegung 25): Fehlersatz am Handy nach dem Rollen. 360 mal 640 im Rahmen, Bereich Look; der Speicherfehler wie in E7 (set lehnt Einstellungen ab), ein Klick auf einen Schalter loest ihn aus.
  const e25 = await driver.executeAsyncScript(
    `const fertig = arguments[arguments.length - 1];
     const f = document.createElement('iframe');
     f.style.cssText = 'width:360px;height:640px;position:fixed;left:0;top:0;border:0;z-index:99999';
     f.src = location.href.split('#')[0];
     const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));
     f.onload = async () => {
       let sl = null;
       let echt = null;
       try {
         const d = f.contentDocument;
         const w = f.contentWindow;
         for (let i = 0; i < 200 && d.body.getAttribute('data-veil-ordnung') !== 'bereit'; i++) await schlaf(50);
         const look = [...d.querySelectorAll('[role=tab]')].find((t) => t.dataset.reiter === 'stil');
         look.click();
         const p = d.getElementById(look.getAttribute('aria-controls'));
         for (let i = 0; i < 60 && (p.hidden || p.getClientRects().length === 0); i++) await schlaf(50);
         const api = (w.wrappedJSObject && w.wrappedJSObject.browser) || w.browser || w.chrome;
         sl = api.storage.local;
         echt = sl.set.bind(sl);
         sl.set = (o) => ('einstellungen' in o ? Promise.reject(new Error('Test')) : echt(o));
         d.getElementById('augenbalken').click();
         const m = d.getElementById('speicher-meldung');
         let da = false;
         for (let i = 0; i < 60 && !da; i++) { da = !m.hidden && m.getClientRects().length > 0 && m.textContent.trim() !== ''; if (!da) await schlaf(50); }
         w.scrollTo(0, 2000);
         for (let i = 0; i < 40 && w.scrollY <= 100; i++) await schlaf(50);
         await schlaf(100);
         const r = m.getBoundingClientRect();
         const mitte = d.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
         const pause = d.getElementById('pause');
         const pq = pause.getBoundingClientRect();
         const pm = d.elementFromPoint(pq.left + pq.width / 2, pq.top + pq.height / 2);
         const kopf = d.getElementById('leiste').getBoundingClientRect();
         const sprung = d.getElementById('sprung').getBoundingClientRect();
         const aus = {
           da, text: m.textContent.trim(), gerollt: Math.round(w.scrollY),
           meldungImFenster: r.top >= 0 && r.bottom <= w.innerHeight && r.left >= 0 && r.right <= w.innerWidth, meldungOben: Math.round(r.top), meldungUnten: Math.round(r.bottom),
           meldungFrei: !!mitte && (mitte === m || m.contains(mitte)),
           pauseImBild: pause.getClientRects().length > 0 && pq.top >= 0 && pq.bottom <= w.innerHeight, pauseBedienbar: !!pm && (pm === pause || pause.contains(pm)),
           sprungOben: Math.round(sprung.top), leisteUnten: Math.round(kopf.bottom), sprungAnschluss: sprung.top - kopf.bottom >= -0.01 && sprung.top - kopf.bottom <= 1,
         };
         sl.set = echt;
         f.remove();
         fertig(aus);
       } catch (e) {
         if (sl && echt) sl.set = echt;
         f.remove();
         fertig({ fehlerText: String(e) });
       }
     };
     document.body.append(f);`,
  );
  pruefe(!e25.fehlerText, `E25 Rahmen: ${e25.fehlerText}`);
  pruefe(e25.da === true && (e25.text ?? '') === FEHLER_SPEICHERN, `E25 der Fehlersatz ist sichtbar (${JSON.stringify(e25.text)})`);
  pruefe(e25.gerollt > 100, `E25 die Seite ist gerollt (${e25.gerollt})`);
  pruefe(e25.meldungImFenster === true && e25.meldungFrei === true, `E25 (a) der Fehlersatz liegt nach dem Rollen ganz im Fenster und nichts deckt ihn ${JSON.stringify(e25)}`);
  pruefe(e25.pauseImBild === true && e25.pauseBedienbar === true, `E25 (b) #pause im Bild und bedienbar ${JSON.stringify(e25)}`);
  pruefe(e25.sprungAnschluss === true, `E25 (c) #sprung schliesst unter #leiste an: oben ${e25.sprungOben}, Unterkante Kopf ${e25.leisteUnten}`);

  // ---- E26 (Festlegung 48): Fokusring im Tab-Gang, hell, Bereich Look (dort liegen die Karten mit verborgenem Eingabefeld), ohne Pack, Masse wie in Chromium ----
  // Der Messer steht als Text und wird mit jedem Aufruf neu in die Seite gelegt (der Sandbox des Treibers bleibt nichts zwischen zwei Aufrufen); Elemente werden ueber ihre
  // Stelle in `querySelectorAll('*')` gefuehrt. Der Grund ist der erste deckende Hintergrund ab dem ELTERNELEMENT des Ringtraegers aufwaerts.
  // Der Treiber startet Firefox mit dem Farbschema des Systems (hier dunkel); "hell" heisst darum: das Schema der Seiten fuer die Dauer des Falls auf hell zwingen.
  const schemaVorher = await imChrome(`const n = 'layout.css.prefers-color-scheme.content-override'; const v = Services.prefs.getIntPref(n, 2); Services.prefs.setIntPref(n, 1); return v;`);
  try {
  await lade();
  await tabKlick(nameVon('stil'));
  pruefe((await js(`return matchMedia('(prefers-color-scheme: light)').matches`)) === true, 'E26 Look: das Farbschema der Seite ist hell');
  const MESSER = `const M = (() => {
    const farbe = (c) => { const m = c.match(/rgba?\\(\\s*([\\d.]+)[ ,]+([\\d.]+)[ ,]+([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+)(%?))?/); if (!m) throw new Error('Farbe nicht lesbar: ' + c); return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4])]; };
    const drueber = (v, g) => [0, 1, 2].map((i) => v[i] * v[3] + g[i] * (1 - v[3]));
    const erster = (e) => { const s = []; for (let x = e; x; x = x.parentElement) { const v = farbe(getComputedStyle(x).backgroundColor); if (v[3] > 0) { s.push(v); if (v[3] >= 1) break; } } let g = [255, 255, 255]; for (let i = s.length - 1; i >= 0; i--) g = drueber(s[i], g); return g; };
    const wer = (e) => { const t = ['BUTTON', 'A', 'SUMMARY', 'LABEL', 'H1', 'H2', 'H3'].includes(e.tagName) ? (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 24) : ''; const typ = e.tagName === 'INPUT' ? '[' + e.type + ']' : ''; const kl = typeof e.className === 'string' ? [...e.classList].join('.') : ''; return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (kl ? '.' + kl : '') + typ + (t ? ' "' + t + '"' : ''); };
    const imZugeklappten = (e) => { let kind = e; for (let d = e.parentElement ? e.parentElement.closest('details') : null; d; d = d.parentElement ? d.parentElement.closest('details') : null) { if (!d.open && !(kind.tagName === 'SUMMARY' && kind.parentElement === d)) return true; kind = d; } return false; };
    const sichtbar = (e) => e.getClientRects().length > 0 && !imZugeklappten(e) && getComputedStyle(e).visibility === 'visible';
    const deckkraft = (e) => { let o = 1; for (let x = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity); return o; };
    const KARTE = '.preset-karte, .pack-wahl, .wort-chip, .v-bk-huelle, .preset-huelle, label';
    const bezug = (a, t) => { if (t === a) return 'selbst'; if (a.nextElementSibling === t) return 'geschwister'; const k = a.closest(KARTE); return k && k.contains(t) ? 'karte' : null; };
    // Zuordnung Element zu Nummer, haelt ueber die Skriptaufrufe (das DOM aendert sich im Gang, die Stelle in querySelectorAll waere nicht stabil): die Nummer steht als Attribut
    // data-veil-gang am Element selbst (ein Expando am Fenster haelt zwischen zwei Aufrufen des Treibers nicht); am Ende des Falls werden alle Attribute entfernt.
    const nummer = (e) => { let n = e.getAttribute('data-veil-gang'); if (n === null) { const z = Number(document.documentElement.getAttribute('data-veil-zaehler') || 0) + 1; document.documentElement.setAttribute('data-veil-zaehler', String(z)); e.setAttribute('data-veil-gang', String(z)); n = String(z); } return Number(n); };
    const elemente = () => new Map([...document.querySelectorAll('[data-veil-gang]')].map((e) => [Number(e.getAttribute('data-veil-gang')), e]));
    const schritt = () => {
      const a = document.activeElement;
      if (!a || a === document.body || a === document.documentElement) return { aktiv: null, ringe: [] };
      const ringe = [...document.querySelectorAll('*')].filter((e) => { const cs = getComputedStyle(e); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0; }).map((t) => {
        const cs = getComputedStyle(t);
        return { wer: wer(t), bezug: bezug(a, t), stil: cs.outlineStyle, breite: cs.outlineWidth, abstand: cs.outlineOffset, farbe: cs.outlineColor, grund: erster(t.parentElement || document.body), sichtbar: sichtbar(t) && deckkraft(t) > 0.05 };
      });
      return { aktiv: wer(a), nummer: nummer(a), ringe };
    };
    const pflicht = () => {
      const liste = []; const gruppen = {};
      for (const e of document.querySelectorAll('a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]')) {
        if (e.matches(':disabled') || e.tabIndex < 0 || (e.tagName === 'INPUT' && e.type === 'hidden')) continue;
        if (e.closest('[hidden], [inert]') || !sichtbar(e)) continue;
        const i = nummer(e);
        if (e.tagName === 'INPUT' && e.type === 'radio' && e.name) {
          const k = (e.form ? [...document.forms].indexOf(e.form) : 'ohne') + '|' + e.name;
          if (gruppen[k]) gruppen[k].push(i); else { gruppen[k] = [i]; liste.push(gruppen[k]); }
        } else liste.push([i]);
      }
      const el = elemente();
      return liste.map((g) => ({ nummern: g, wer: wer(el.get(g[0])) }));
    };
    return { schritt, pflicht, wer, elemente };
  })();`;
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const leucht = ([r, g, b]) => { const k = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b); };
  const kontr = (a, b) => { const [h, d] = [leucht(a), leucht(b)].sort((x, y) => y - x); return (h + 0.05) / (d + 0.05); };
  const fokusSoll = `rgb(${hexRgb(ROSE_HELL['f-fokus']).join(', ')})`;
  const fehler26 = [];
  const besucht = new Set();
  const ringtraeger = new Set();
  let schritte26 = 0;
  let schluss26 = 'deckel';
  let kleinster26 = Infinity;
  let kleinsterWer26 = '';
  const beziehungen26 = {};
  await js(`window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); const a = document.createElement('span'); a.id = 'veil-test-anker'; a.tabIndex = -1; document.body.prepend(a); a.focus();`);
  const pflicht26 = await js(`${MESSER} return M.pflicht();`);
  let erstes26 = null;
  const pfad26 = [];
  for (let i = 1; i <= 400; i++) {
    await driver.actions().sendKeys(Key.TAB).perform();
    // Ein Fehler im Messer muss als Fehler ankommen, nicht als Zeitlimit des Treibers (der Rueckruf laeuft ausserhalb der Promise).
    const s = await js(`${MESSER} return new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(() => { try { fertig(M.schritt()); } catch (e) { fertig({ messfehler: String(e) }); } })));`);
    if (s.messfehler) throw new Error(`E26 Look (hell), Schritt ${i}: Messer wirft: ${s.messfehler}`);
    if (s.aktiv === null) { schluss26 = 'verlassen'; break; }
    if (erstes26 === null) erstes26 = s.nummer;
    else if (s.nummer === erstes26) { schluss26 = 'zurueck'; break; }
    schritte26++;
    pfad26.push(s.aktiv);
    besucht.add(s.nummer);
    const wo = `E26 Look (hell), Schritt ${i}, aktiv ${s.aktiv}`;
    if (s.ringe.length === 0) fehler26.push(`${wo}: kein Ringtraeger`);
    else if (!s.ringe.some((r) => r.sichtbar)) fehler26.push(`${wo}: kein sichtbarer Ringtraeger: ${s.ringe.map((r) => r.wer).join(' | ')}`);
    for (const r of s.ringe) {
      ringtraeger.add(r.wer);
      beziehungen26[r.bezug ?? 'fremd'] = (beziehungen26[r.bezug ?? 'fremd'] ?? 0) + 1;
      const f = r.farbe.match(/\d+/g).slice(0, 3).map(Number);
      const k = kontr(f, r.grund);
      if (r.sichtbar && k < kleinster26) { kleinster26 = k; kleinsterWer26 = r.wer; }
      const werte = `Stil ${r.stil}, Breite ${r.breite}, Abstand ${r.abstand}, Farbe ${r.farbe} (soll ${fokusSoll}), Kontrast ${k.toFixed(2)} auf Grund rgb(${r.grund.map(Math.round).join(', ')})`;
      if (r.bezug === null) fehler26.push(`${wo}: Ringtraeger ${r.wer} gehoert nicht zum aktiven Element: ${werte}`);
      if (r.stil !== 'solid' || r.breite !== '2px' || r.abstand !== '2px' || r.farbe !== fokusSoll) fehler26.push(`${wo}: Ringtraeger ${r.wer} hat ein falsches Mass oder eine falsche Farbe: ${werte}`);
      if (k < 3) fehler26.push(`${wo}: Ringtraeger ${r.wer} Kontrast unter 3: ${werte}`);
    }
  }
  if (schluss26 === 'deckel') fehler26.push('E26 Look (hell): nach 400 Schritten kein Ende des Gangs');
  for (const g of pflicht26) if (!g.nummern.some((n) => besucht.has(n + 0))) fehler26.push(`E26 Look (hell): Pflichtelement vom Tab-Gang nicht erreicht: ${g.wer}`);
  const wersBesucht = await js(`${MESSER} const a = M.elemente(); return arguments[0].map((n) => { const e = a.get(n); if (!e) return { pause: false, reiter: false, panel: false }; return { pause: e.id === 'pause', reiter: e.getAttribute('role') === 'tab', panel: !!e.closest('[role=tabpanel]') }; });`, [...besucht]);
  const inPflicht = await js(`${MESSER} const a = M.elemente(); return arguments[0].map((g) => { const e = a.get(g.nummern[0]); if (!e) return { pause: false, reiter: false, panel: false }; return { pause: e.id === 'pause', reiter: e.getAttribute('role') === 'tab', panel: !!e.closest('[role=tabpanel]') }; });`, pflicht26);
  await js(`const a = document.getElementById('veil-test-anker'); if (a) a.remove(); document.querySelectorAll('[data-veil-gang]').forEach((e) => e.removeAttribute('data-veil-gang')); document.documentElement.removeAttribute('data-veil-zaehler');`);
  pruefe(inPflicht.some((x) => x.pause) && wersBesucht.some((x) => x.pause), 'E26 Look (hell): der Pause-Knopf im Kopf steht in der Pflichtliste und kam im Gang vor');
  pruefe(inPflicht.some((x) => x.reiter) && wersBesucht.some((x) => x.reiter), 'E26 Look (hell): ein Reiter steht in der Pflichtliste und kam im Gang vor');
  pruefe(inPflicht.filter((x) => x.panel).length >= 1 && wersBesucht.filter((x) => x.panel).length >= 1, 'E26 Look (hell): mindestens ein Element im Panel in der Pflichtliste und im Gang');
  pruefe(schritte26 >= 3, `E26 Look (hell): der Gang hatte ${schritte26} Schritte`);
  console.log(`firefox: E26 Look (hell): ${schritte26} Schritte, Schluss ${schluss26}, ${ringtraeger.size} verschiedene Ringtraeger, Pflichtliste ${pflicht26.length}, kleinster Kontrast ${kleinster26.toFixed(2)} an ${kleinsterWer26}, Beziehungen ${JSON.stringify(beziehungen26)}`);
  if (fehler26.length > 0) console.log(`firefox: E26 Look (hell): Pfad des Gangs: ${pfad26.join(' > ')}`);
  gleich(fehler26, [], 'E26 Look (hell): Fokusring im Tab-Gang');
  } finally {
    // das Schema des Browsers zurueck, auch wenn der Fall mit einem Fehler endet
    await imChrome(`Services.prefs.setIntPref('layout.css.prefers-color-scheme.content-override', ${Number(schemaVorher)});`);
  }
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await entferne(RESET).catch(() => {});
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
}
console.log(`firefox: optionen-e9d-a.test ${ok} gruen, ${rot} rot`);
process.exit(code || (rot > 0 ? 1 : 0));

async function zurueckSchau() {
  await tabKlick(NAME_STIL);
  if (await schauSichtbar()) {
    await zurueck();
    await bis('Schau beendet', async () => !(await schauSichtbar()));
  }
}
