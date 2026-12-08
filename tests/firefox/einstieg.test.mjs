// Firefox-Test Auftrag E (Einstieg, Session 11): Testbau-Stand nach der Installation, einstieg-test, ganzer Durchgang mit Klicks, Ueberspringen,
// "I’m not", Popup-Hinweis, #interview. Hilfsfunktionen wie tests/firefox/kontrolle-optionen.test.mjs.
import { Builder, By, Key } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../../src/einstieg/texte.ts';
import { STANDARD } from '../../src/einstellungen.ts';
import { FEHLER_SPEICHERN, HINWEIS_PACK_OHNE_STICKER, stimmungsWort } from '../../src/oberflaeche/gemeinsam.ts';
import { mitReitern, oeffneReiter, oeffneReiterFuer } from './reiter-hilfe.mjs';
import { MESS_QUELLE, wertungRing } from '../gemeinsam/optik-mess-b.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 150 s ueberschritten');
  process.exit(1);
}, 150_000).unref();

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

// Erweiterung als temporaeres Add-on installieren, ueber den Pfad (nicht Base64 wie driver.installAddon): geckodriver 0.37 mit Firefox 128
// lehnt die Base64-Form ab (InvalidArgumentError), der Pfad geht in 128 und in neueren Versionen.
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

const speicher = (schluessel) => imSeitenkontext(`const a = await api.storage.local.get(args[0]); return a[args[0]] ?? null;`, schluessel);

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

const eigenschaft = (css, name) => driver.executeScript(`return document.querySelector(arguments[0])[arguments[1]]`, css, name);
const text = async (css) => (await driver.executeScript(`return document.querySelector(arguments[0]).textContent.trim()`, css));
const sichtbar = (css) => driver.executeScript(`const e = document.querySelector(arguments[0]); return !!e && !e.hidden && e.getClientRects().length > 0;`, css);
const klick = (css) => driver.executeScript(`document.querySelector(arguments[0]).click()`, css);
const setzeRange = (css, wert) =>
  driver.executeScript(`const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));`, css, String(wert));
const waehle = (css, wert) =>
  driver.executeScript(`const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event('change', { bubbles: true }));`, css, wert);
// Session 18: null-sicher, die Seite kann beim Abfragen noch laden (Gesamtlauf unter Last).
const schritt = () => driver.executeScript(`return document.querySelector('#schritt')?.dataset.schritt ?? null`);
const einst = async () => (await speicher('einstellungen')) ?? {};
const einstieg = () => speicher('einstieg');
const sende = (n) => imSeitenkontext(`return await api.runtime.sendMessage(args[0]);`, { ziel: 'hintergrund', typ: 'einstieg-test', ...n });
const imStand = async (h, fn) => {
  await driver.switchTo().window(h);
  return fn();
};
const bisSchritt = (soll) => bis(`Schritt ${soll}`, async () => (await schritt()) === soll);
// Neuladen mit Beleg: das alte Dokument bekommt eine Marke, gewartet wird auf den Schritt in einem Dokument OHNE Marke. Ohne sie sieht bisSchritt nach refresh()
// noch das alte Dokument, wenn es denselben Schritt zeigt, und die naechste Zeile liest die neue Seite mitten im Laden (Firefox-Lauf 8.12. 05:52, Zaehler aus dem rohen HTML).
const neuLaden = async (soll) => {
  await driver.executeScript(`document.documentElement.dataset.altesDokument = '1';`);
  await driver.navigate().refresh();
  await bis(`Schritt ${soll} nach dem Neuladen`, async () => (await driver.executeScript(`return document.documentElement.dataset.altesDokument ? null : (document.querySelector('#schritt')?.dataset.schritt ?? null);`).catch(() => null)) === soll);
};
// Bausteine (E4e): Karten einer Wahlgruppe ueber data-id, Stufen der Stimmung ueber ihren Namen, Schalter sind Knoepfe mit aria-checked.
const kartenKlick = (gruppe, kartenId) => klick(`#${gruppe} [data-id="${kartenId}"]`);
const gewaehlt = (gruppe, kartenId) => driver.executeScript(`return document.querySelector(arguments[0]).getAttribute('aria-checked')`, `#${gruppe} [data-id="${kartenId}"]`).then((a) => a === 'true');
const schalterAn = (css) => driver.executeScript(`return document.querySelector(arguments[0]).getAttribute('aria-checked') === 'true'`, css);
const stufeKlick = (name) => driver.executeScript(`[...document.querySelectorAll('#iv-stimmung-wahl .v-stufe')].find((b) => b.textContent === arguments[0]).click()`, name);
const stufeGewaehlt = (name) => driver.executeScript(`const b = [...document.querySelectorAll('#iv-stimmung-wahl .v-stufe')].find((b) => b.textContent === arguments[0]); return b.getAttribute('aria-checked') === 'true'`, name);
const exaktOeffnen = () => klick('#iv-stimmung-wahl .v-auf-kopf');
const exaktSetzen = (wert) => setzeRange('#iv-stimmung-wahl input[type=range]', wert);
let messzahl = 0;

let code = 0;
try {
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').setPreference('accessibility.tabfocus', 7).addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 30_000 });
  const version = (await driver.getCapabilities()).get('browserVersion');
  await installiere(driver, paket);
  console.log(`firefox: Version ${version}`);

  // Verwaltungsseite: Speicher und Nachrichten
  const v = await oeffne('options.html');

  // 1. Testbau: Installation schreibt den Einstieg als erledigt, nichts oeffnet sich
  await bis('Einstieg erledigt', async () => (await einstieg())?.interview === 'uebersprungen');
  let s = await einstieg();
  pruefe(s.warnung && s.alter && s.einwilligung, 'Testbau: Warnung, 18+ und Einwilligung nach der Installation wahr');
  pruefe((await driver.getAllWindowHandles()).length === 2, 'Testbau: keine Willkommensseite von selbst geoeffnet'); // Startfenster + Verwaltungsseite
  // 2. einstieg-test: zuruecksetzen und oeffnen
  const vorher = await driver.getAllWindowHandles();
  const antwort = await sende({ zuruecksetzen: true, oeffne: true });
  pruefe(antwort?.ok === true && typeof antwort.tabId === 'number', 'einstieg-test oeffne antwortet mit tabId');
  s = await einstieg();
  pruefe(!s.warnung && !s.alter && !s.einwilligung && s.interview === 'offen' && s.zeit === null, 'einstieg-test zuruecksetzen leert den Einstieg');
  let w;
  for (let i = 0; i < 100 && !w; i++) {
    w = (await driver.getAllWindowHandles()).find((h) => !vorher.includes(h));
    if (!w) await warte(50);
  }
  pruefe(!!w, 'einstieg-test oeffne oeffnet einen neuen Tab');
  await driver.switchTo().window(w);
  await bis('Warnung da', async () => (await schritt()) === 'warnung');
  pruefe((await driver.getCurrentUrl()).includes('willkommen.html'), 'der neue Tab ist die Willkommensseite');
  messzahl += 5;

  // 3. Ganzer Durchgang
  // Fund 7, E4e I1: mit Pack beim Einstieg hat das Interview sechs Seiten; das Pack faellt nach Seite 1 wieder weg, damit die Hinweise "ohne Pack" sichtbar sind.
  await imStand(v, () => imSeitenkontext(`await api.storage.local.remove(['einstellungen', 'quizWarnungGesehen', 'spiraleWarnungGesehen']); await api.storage.local.set({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } });`));
  await driver.switchTo().window(w);
  pruefe((await text('#warnung-kern')) === TEXT.warnungKern, 'Warnung zeigt den sachlichen Kern');
  await bis('Fortschritt folgt dem Pack', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(1, 9)); // Erwartung geaendert (Antwort 4: echte Zahl): alt 7, die Seite war vor dem Pack offen; neu 9, der Zaehler folgt dem Pack schon im Gate
  pruefe((await text('#fortschritt-text')) === TEXT.schrittVon(1, 9), 'Fortschritt Schritt 1 von 9 (das Pack kam bei offener Seite dazu, der Zaehler folgt)');
  await klick('#warnung-ok');
  await bis('warnung gespeichert', async () => (await einstieg()).warnung === true);
  pruefe((await speicher('quizWarnungGesehen')) === true && (await speicher('spiraleWarnungGesehen')) === true, 'Warnung zaehlt als gesehen fuer Quiz und Spirale');
  await bisSchritt('alter');
  await klick('#alter-ja');
  await bis('alter gespeichert', async () => (await einstieg()).alter === true);
  await bisSchritt('einwilligung');
  pruefe((await einstieg()).einwilligung === false, 'Einwilligung noch nicht gespeichert');
  await klick('#einwilligung-ok');
  await bis('einwilligung gespeichert', async () => (await einstieg()).einwilligung === true);
  pruefe(typeof (await einstieg()).zeit === 'number', 'I agree speichert die Zeit');
  await bisSchritt('interview-1');
  pruefe((await text('#fortschritt-text')) === TEXT.frageVon(1, 6), 'Fund 7 und 19: mit Pack sechs Fragen, Question 1 of 6');
  pruefe((await driver.executeScript(`return [...document.querySelectorAll('.iv-schritte li')].map((l) => l.textContent).join('|')`)) === TEXT.schritteNamen.join('|'), 'E4e I9: sechs Schritte links');
  pruefe((await text('#etappen li[aria-current="step"]')) === TEXT.etappen.interview, 'Fund 19: Etappe Questions fett');
  await imStand(v, () => imSeitenkontext(`await api.storage.local.remove('pack');`));
  await driver.switchTo().window(w);
  messzahl += 8;
  // Seite 1: Zones (E4e I2)
  pruefe(!(await sichtbar('#iv-zurueck')), 'Seite 1 hat kein Back');
  pruefe(await gewaehlt('iv-zonen-wahl', 'koerper'), 'Zonen ab Werk: Body vorgewaehlt');
  await kartenKlick('iv-zonen-wahl', 'alles');
  await bis('alle Zonen', async () => Object.values((await einst()).zonen).every((z) => z.an));
  await kartenKlick('iv-zonen-wahl', 'koerper-gesicht');
  await bis('Body and face', async () => (await einst()).zonen.face.an === true && (await einst()).zonen.feet.an === false);
  await klick('#iv-weiter');
  // Seite 2: Clothes, bei gemischtem Stand keine Antwort markiert
  await bisSchritt('interview-2');
  pruefe((await driver.executeScript(`return document.querySelectorAll('#iv-kleidung-frage [role=radio][aria-checked=true]').length`)) === 0, 'Clothes: bei gemischtem Stand keine Antwort markiert');
  pruefe((await text('#iv-kleidung-frage .v-hinweis')).includes('Genitals'), 'Clothes: der Hinweis nennt den gespeicherten Stand');
  await kartenKlick('iv-kleidung-frage', 'auch-bedeckt');
  await bis('alle bedeckt', async () => (await einst()).zonen.feet.bedeckt === true && (await einst()).zonen.breast.bedeckt === true);
  pruefe((await einst()).zonen.face.an === true, 'Clothes aendert kein `an`');
  messzahl += 6;
  await klick('#iv-zurueck');
  await bisSchritt('interview-1');
  pruefe(await gewaehlt('iv-zonen-wahl', 'koerper-gesicht'), 'Back zeigt die gespeicherten Werte');
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  pruefe(await gewaehlt('iv-kleidung-frage', 'auch-bedeckt'), 'Seite 2 vorbelegt');
  await klick('#iv-weiter');
  // Seite 3: Style
  await bisSchritt('interview-3');
  pruefe((await eigenschaft('#iv-preset-mia-wort', 'disabled')) === true && (await sichtbar('#iv-stil-sperre')), 'ohne Pack: Presets mit meinem Gesicht gesperrt mit Hinweis');
  // Demo-Sperre (Entscheidung 322): ohne Pack sind auch mosaik-wort, person-mosaik und person-blur gesperrt (neun Karten), frei bleiben Mosaic, Blur und Censor bars
  pruefe((await eigenschaft('#iv-preset-mosaik-wort', 'disabled')) === true && (await eigenschaft('#iv-preset-person-mosaik', 'disabled')) === true && (await eigenschaft('#iv-preset-person-blur', 'disabled')) === true && (await eigenschaft('#iv-preset-mosaik', 'disabled')) === false && (await eigenschaft('#iv-preset-blur', 'disabled')) === false && (await eigenschaft('#iv-preset-zensurbalken', 'disabled')) === false, 'ohne Pack: mosaik-wort, person-mosaik und person-blur gesperrt, Mosaic, Blur und Censor bars frei');
  pruefe((await driver.findElements(By.css('#iv-preset-karten input[name="iv-preset"]'))).length === 12, 'Seite 3 zeigt zwoelf Preset-Karten');
  await klick('#iv-preset-blur');
  await bis('preset blur', async () => (await einst()).preset === 'blur');
  // E5: die Vorschau zeichnet entprellt (rund 100 ms) und setzt das Etikett mit dem fertigen Bild, darum warten statt sofort lesen.
  await bis('Etikett Blur', async () => (await text('.iv-vorschau .v-vorschau-etikett')) === 'Blur').catch(() => {});
  pruefe((await text('.iv-vorschau .v-vorschau-etikett')) === 'Blur', 'E4e I9: der Platz der Vorschau zeigt den gespeicherten Stil');
  // Eye bar (E4c): ein Schalter unter dem Raster, aendert nur sich selbst
  await klick('#iv-augenbalken');
  await bis('Eye bar an', async () => (await einst()).augenbalken === true);
  pruefe((await einst()).preset === 'blur', 'Seite 3: der Schalter Eye bar laesst den Stil in Ruhe');
  await klick('#iv-augenbalken');
  await bis('Eye bar aus', async () => (await einst()).augenbalken === false);
  // Mit Pack: ein Mia-Preset schaltet Face ein (Entscheidung der Inhaberin), mit kurzem Hinweis; Radiogruppe mit Ueberschrift
  pruefe((await driver.findElement(By.css('#iv-preset-karten')).getAttribute('role')) === 'radiogroup' && (await driver.findElement(By.css('#iv-preset-karten')).getAttribute('aria-labelledby')) === 'schritt-titel', 'Seite 3: eine Radiogruppe mit Ueberschrift');
  await imSeitenkontext(`const a = (await api.storage.local.get('einstellungen')).einstellungen ?? {}; await api.storage.local.set({ einstellungen: { ...a, zonen: { ...(a.zonen ?? {}), face: { an: false } } }, pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: ['stil:mia-patch'], bilder: 1, groesse: 1, importiert: 1 } });`);
  await bis('Mia-Karte frei', async () => (await eigenschaft('#iv-preset-mia-wort', 'disabled')) === false);
  await klick('#iv-preset-mia-wort');
  await bis('Face an', async () => (await einst()).zonen?.face?.an === true && (await einst()).preset === 'mia-wort');
  // E4t X7: der Test kennt den Zustand (Mia-Stil, Face gerade eingeschaltet, Pack mit Patch aber ohne Sticker). Nach F2 geht die Sperre des Packs allen anderen Hinweisen vor:
  // genau ein gewoehnlicher Hinweis, der Satz zur Sperre; "Face ist eingeschaltet" steht dann nicht.
  await bis('Hinweis zur Sperre', async () => (await sichtbar('#iv-stil-sperre')) && (await text('#iv-stil-sperre')) === HINWEIS_PACK_OHNE_STICKER);
  pruefe(!(await sichtbar('#iv-stil-face')), 'X7/W5: "Face ist eingeschaltet" steht nicht neben dem Hinweis zur Sperre');
  pruefe(true, 'Mia-Preset schaltet Face ein, mit Hinweis');
  await imSeitenkontext(`await api.storage.local.remove('pack'); const a = (await api.storage.local.get('einstellungen')).einstellungen; await api.storage.local.set({ einstellungen: { ...a, preset: 'blur' } });`);
  await bis('wieder blur', async () => (await einst()).preset === 'blur');
  pruefe(!(await driver.executeScript(`return !!document.querySelector('#iv-ruhig')`)), 'Calm mode steht mit Pack nicht auf Seite 3');
  await klick('#iv-weiter');
  // Seite 4: Mood (E4e I4)
  await bisSchritt('interview-4');
  pruefe(await stufeGewaehlt(stimmungsWort(0.1)), 'Mood: Standard markiert die erste Stufe');
  await stufeKlick(stimmungsWort(0.22));
  await bis('schwelle 0.22', async () => (await einst()).schwelle === 0.22);
  await exaktOeffnen();
  await exaktSetzen(0.2);
  await bis('schwelle 0.2', async () => (await einst()).schwelle === 0.2);
  await klick('#iv-strict');
  await bis('strict', async () => (await einst()).strict === true);
  await klick('#iv-weiter');
  // Seite 5: Adult sites ohne Freischaltung (das Pack fehlt): Off und On waehlbar, Stufen gesperrt
  await bisSchritt('interview-5');
  pruefe(await sichtbar('#iv-ohne-pack'), 'Seite 5 ohne Pack: Hinweis');
  pruefe(await gewaehlt('iv-erw-wahl', 'on'), 'Adult sites: Standard an, Karte On markiert');
  pruefe((await driver.executeScript(`return [...document.querySelectorAll('#iv-erw-wahl [role=radio]')].filter((b) => b.disabled).map((b) => b.dataset.id).join(',')`)) === 'tease,hot,explicit', 'Adult sites ohne Freischaltung: drei Stufen gesperrt');
  await kartenKlick('iv-erw-wahl', 'off');
  await bis('erwachsen aus', async () => (await einst()).erwachsen.an === false);
  pruefe((await einst()).erwachsen.stufe === STANDARD.erwachsen.stufe, 'Off laesst die Stufe stehen');
  await kartenKlick('iv-erw-wahl', 'on');
  await bis('erwachsen an', async () => (await einst()).erwachsen.an === true);
  await klick('#iv-weiter');
  // Seite 6: Extras (E4e I6)
  await bisSchritt('interview-6');
  pruefe((await text('#iv-weiter')) === TEXT.fertig, 'letzte Seite: Knopf Finish');
  await klick('#iv-ruhig');
  await bis('ruhig', async () => (await einst()).ruhig === true);
  await waehle('#iv-blitz', 'oft');
  await bis('blitz', async () => (await einst()).kontrolle.blitz === 'oft');
  pruefe((await driver.executeScript(`return ['#iv-leerlauf', '#iv-cursor', '#iv-ton', '#iv-verweigern', '#iv-erw-ersatz', '#iv-erw-an', '#iv-bedeckt'].filter((c) => document.querySelector(c)).length`)) === 0, 'Leerlauf, Zeiger, Ton, Verweigern und Komplett-Ersatz werden nicht mehr gefragt');
  messzahl += 25;
  await klick('#iv-weiter');
  await bis('interview fertig', async () => (await einstieg()).interview === 'fertig');
  await bisSchritt('ende');
  pruefe(!(await sichtbar('#fortschritt-zeile')), 'Abschluss ohne Fortschritt');
  pruefe((await eigenschaft('#ende-pack', 'hidden')) === false, 'Abschluss bietet das Pack an');
  messzahl += 2;
  // Pack da: der Knopf verschwindet
  await imStand(v, () => imSeitenkontext(`await api.storage.local.set({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } });`));
  await driver.switchTo().window(w);
  await bis('Pack-Knopf weg', async () => (await eigenschaft('#ende-pack', 'hidden')) === true);
  await imStand(v, () => imSeitenkontext(`await api.storage.local.remove('pack');`));
  await driver.switchTo().window(w);
  await bis('Pack-Knopf da', async () => (await eigenschaft('#ende-pack', 'hidden')) === false);
  // Beide Abschluss-Knoepfe gehen im selben Tab zur Einstellungsseite (Fund 22)
  const tabsDavor = (await driver.getAllWindowHandles()).length;
  await klick('#ende-einstellungen');
  await bis('Einstellungsseite', async () => (await driver.getCurrentUrl()).endsWith('options.html'));
  pruefe((await driver.getAllWindowHandles()).length === tabsDavor, 'All settings oeffnet keinen neuen Tab');
  await driver.navigate().back();
  await bisSchritt('ende');
  await klick('#ende-pack');
  pruefe((await driver.getAllWindowHandles()).length === tabsDavor, 'Add the Mia Pack oeffnet keinen neuen Tab');
  await bis('Pack-Abschnitt', async () => (await driver.getCurrentUrl()).endsWith('options.html#neu'));
  const e = await imStand(w, () => einst());
  pruefe(e.schwelle === 0.2 && e.strict && e.ruhig && e.erwachsen.an === true && e.kontrolle.blitz === 'oft', 'Einstellungen wie gewaehlt');
  pruefe(e.erwachsen.komplettErsatz === STANDARD.erwachsen.komplettErsatz && e.quiz.verweigern === STANDARD.quiz.verweigern && e.kontrolle.leerlauf === STANDARD.kontrolle.leerlauf && e.kontrolle.cursor === STANDARD.kontrolle.cursor && e.ton.an === STANDARD.ton.an, 'I7: nicht gefragte Werte bleiben beim Standard');
  messzahl += 3;
  await driver.close();

  // 4. Ueberspringen
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.remove(['einstellungen', 'pack']);`);
  await sende({ zuruecksetzen: true });
  await driver.switchTo().window(v);
  await oeffne('willkommen.html');
  await bisSchritt('warnung');
  pruefe(!(await sichtbar('#iv-ueberspringen')), 'am Gate kein Ueberspringen');
  await klick('#warnung-ok');
  await bisSchritt('alter');
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  pruefe(!(await sichtbar('#iv-ueberspringen')), 'bei der Einwilligung kein Ueberspringen');
  await klick('#einwilligung-ok');
  await bisSchritt('interview-1');
  // Erst eine Antwort geben, dann auf Seite 2 ueberspringen (ohne Pack gibt es nur vier Seiten): gesetzte Einstellungen bleiben, nichts wird zurueckgesetzt
  await kartenKlick('iv-zonen-wahl', 'alles');
  await bis('alle Zonen', async () => Object.values((await einst()).zonen).every((z) => z.an));
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  const vorEinst = JSON.stringify(await speicher('einstellungen'));
  pruefe(Object.values((await einst()).zonen).every((z) => z.an), 'vor dem Ueberspringen steht die Antwort im Speicher');
  await klick('#iv-ueberspringen');
  await bis('uebersprungen', async () => (await einstieg()).interview === 'uebersprungen');
  await bisSchritt('ende');
  pruefe(JSON.stringify(await speicher('einstellungen')) === vorEinst, 'Ueberspringen laesst die gesetzten Einstellungen unveraendert');
  messzahl += 6;
  await driver.close();

  // 5. "I’m not"
  await driver.switchTo().window(v);
  await sende({ zuruecksetzen: true });
  await oeffne('willkommen.html');
  await bisSchritt('warnung');
  await klick('#warnung-ok');
  await bisSchritt('alter');
  const davor = JSON.stringify(await einstieg());
  await klick('#alter-nein');
  pruefe(await sichtbar('#alter-absage'), 'I’m not zeigt die Absage');
  pruefe((await text('#alter-entfernen')) === TEXT.entfernenFirefox, 'Absage nennt den Weg zum Entfernen in Firefox');
  pruefe(!(await sichtbar('#alter-ja')), 'nach I’m not kein Weiter');
  await warte(300);
  pruefe(JSON.stringify(await einstieg()) === davor, 'I’m not speichert nichts');
  messzahl += 4;
  await driver.close();

  // 6. Popup-Hinweis
  await driver.switchTo().window(v);
  await sende({ zuruecksetzen: true });
  const p = await oeffne('popup.html');
  await bis('Hinweis sichtbar', async () => sichtbar('#einstieg-hinweis'));
  pruefe((await text('#einstieg-knopf')) === 'Meet Mia', 'Popup zeigt Meet Mia bei offenem Einstieg');
  await imStand(v, () => imSeitenkontext(`await api.storage.local.set({ einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });`));
  await driver.switchTo().window(p);
  await bis('Hinweis weg', async () => !(await sichtbar('#einstieg-hinweis')));
  pruefe(true, 'Popup-Hinweis verschwindet bei fertigem Einstieg');
  await driver.switchTo().window(v);
  await sende({ zuruecksetzen: true });
  await driver.switchTo().window(p);
  await bis('Hinweis wieder da', async () => sichtbar('#einstieg-hinweis'));
  const vorKnopf = await driver.getAllWindowHandles();
  await klick('#einstieg-knopf');
  let w2;
  for (let i = 0; i < 100 && !w2; i++) {
    w2 = (await driver.getAllWindowHandles()).find((h) => !vorKnopf.includes(h));
    if (!w2) await warte(50);
  }
  pruefe(!!w2, 'Meet Mia oeffnet die Willkommensseite');
  await driver.switchTo().window(w2);
  await bisSchritt('warnung');
  pruefe((await driver.getCurrentUrl()).includes('willkommen.html'), 'Meet Mia: Willkommensseite beginnt bei der Warnung');
  messzahl += 5;
  // Zweites Popup bei offener Willkommensseite: kein neuer Tab
  await driver.switchTo().window(v);
  const p3 = await oeffne('popup.html');
  await bis('Hinweis im zweiten Popup', async () => sichtbar('#einstieg-hinweis'));
  const vorZwei = await driver.getAllWindowHandles();
  await klick('#einstieg-knopf');
  await warte(1000);
  pruefe((await driver.getAllWindowHandles()).filter((x) => !vorZwei.includes(x)).length === 0, 'Meet Mia bei offener Willkommensseite oeffnet keinen zweiten Tab');
  messzahl++;
  if ((await driver.getAllWindowHandles()).includes(p3)) {
    await driver.switchTo().window(p3);
    await driver.close();
  }
  await driver.switchTo().window(w2);
  await driver.close();
  // Das Popup schliesst sich nach dem Knopf selbst (window.close); steht es noch da, wird es hier geschlossen.
  if ((await driver.getAllWindowHandles()).includes(p)) {
    await driver.switchTo().window(p);
    await driver.close();
  }

  // 7. #interview
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.set({ einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });`);
  const h = await oeffne('willkommen.html#interview');
  await bisSchritt('interview-1');
  pruefe(true, '#interview bei fertigem Einstieg: Interview-Seite 1');
  await driver.get(`moz-extension://${uuid}/willkommen.html`);
  await bisSchritt('ende');
  pruefe(true, 'ohne Anker und mit beendetem Interview: Abschluss');
  await driver.switchTo().window(v);
  await sende({ zuruecksetzen: true });
  await driver.switchTo().window(h);
  await driver.get(`moz-extension://${uuid}/willkommen.html#interview`);
  await neuLaden('warnung');
  pruefe(true, '#interview bei offenem Einstieg: bleibt am Gate');
  messzahl += 3;

  // 8. Session 12 (Auftrag W): Funde 2, 3, 4, 6, 9, 10, 18, 19, 20, 21, 22, 23, 26
  await driver.switchTo().window(h);
  await driver.get(`moz-extension://${uuid}/willkommen.html`);
  await bisSchritt('warnung');
  await klick('#warnung-ok');
  await bisSchritt('alter');
  const stand18 = JSON.stringify(await einstieg());
  await klick('#alter-nein');
  pruefe((await text('#alter-zurueck')) === TEXT.alterZurueck, 'Fund 18: Absage hat den Knopf I tapped the wrong one');
  await klick('#alter-zurueck');
  pruefe((await sichtbar('#alter-frage')) && !(await sichtbar('#alter-absage')), 'Fund 18: Knopf fuehrt zur Frage zurueck');
  pruefe(JSON.stringify(await einstieg()) === stand18, 'Fund 18: nichts gespeichert');
  // Auflage Pruefer 1: Absage beim Alter, dann kommt das Pack, dann "I tapped the wrong one": der Zaehler zaehlt es sofort (Step 2 of 9).
  // Das Pack wird beim Klick frisch gelesen (der Speicher-Horcher kann in Firefox zu spaet sein), darum auf den Text warten. Ende: kein Pack, Frage sichtbar, wie vorher.
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.remove(['pack']);`);
  await driver.switchTo().window(h);
  await bis('Zaehler ohne Pack 2 von 7', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(2, 7));
  await klick('#alter-nein');
  await bis('Absage da', async () => await sichtbar('#alter-absage'));
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.set({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } });`);
  await driver.switchTo().window(h);
  await klick('#alter-zurueck');
  await bis('Zaehler folgt dem Pack 2 von 9', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(2, 9));
  pruefe((await text('#fortschritt-text')) === TEXT.schrittVon(2, 9), 'Absage, Pack kommt, Zurueck: Step 2 of 9');
  await klick('#alter-nein');
  await bis('Absage wieder da', async () => await sichtbar('#alter-absage'));
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.remove(['pack']);`);
  await driver.switchTo().window(h);
  await klick('#alter-zurueck');
  await bis('Zaehler ohne Pack 2 von 7 nach Zurueck', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(2, 7));
  pruefe((await text('#fortschritt-text')) === TEXT.schrittVon(2, 7), 'Absage, Pack weg, Zurueck: Step 2 of 7');
  pruefe((await sichtbar('#alter-frage')) && !(await sichtbar('#alter-absage')), 'Absage: danach steht die Frage wieder da');
  messzahl += 4;
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  pruefe((await text('#einwilligung-laeuft')) === TEXT.einwilligungLaeuft, 'Fund 2: Satz zum laufenden Schleier');
  pruefe((await text('#einwilligung-nein-hinweis')) === TEXT.einwilligungNeinHinweis, 'Fund 2: Satz unter Not now');
  messzahl += 6;
  // Wiederholen: fertiger Einstieg, #interview
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.set({ einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } }); await api.storage.local.set({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } }); await api.storage.local.set({ einstellungen: { version: 1, schwelle: 0.2, kontrolle: { werbung: true } } });`);
  await driver.switchTo().window(h);
  await driver.get(`moz-extension://${uuid}/willkommen.html#interview`);
  await neuLaden('interview-1');
  await bis('Pack da', async () => (await text('#fortschritt-text')) === TEXT.frageVon(1, 6));
  await imStand(v, () => imSeitenkontext(`await api.storage.local.remove('pack');`));
  await driver.switchTo().window(h);
  pruefe((await text('#fortschritt-text')) === TEXT.frageVon(1, 6), 'Fund 19: Wiederholen zaehlt Question 1 of 6');
  const kontrastCode = `const rgb = (t) => (t.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = (c) => { const l = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
    const e = document.querySelector(arguments[0]); const st = getComputedStyle(e);
    const a = lum(rgb(st[arguments[1]])); const b = lum(arguments[2] ? rgb(arguments[2]) : rgb(st.backgroundColor));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);`;
  // Rose: gemessen gegen den ECHTEN Hintergrund (erstes Elternelement mit deckendem Grund, berechnete Farbe), nicht gegen feste Farben der alten Gestalt.
  // `kontrastGrund`: Schluessel wie `kontrastCode`, kein dritter Wert.
  const kontrastGrund = `const teile = (t) => (t.match(/[\\d.]+/g) || []).map(Number);
    const lum = (c) => { const l = c.slice(0, 3).map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
    const e = document.querySelector(arguments[0]); let g = e.parentElement; let hinten = null;
    while (g) { const c = teile(getComputedStyle(g).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0)) { hinten = c; break; } g = g.parentElement; }
    if (!hinten) throw new Error('kein deckender Grund');
    const a = lum(teile(getComputedStyle(e)[arguments[1]])); const b = lum(hinten);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);`;
  const knopfKontrast = await driver.executeScript(kontrastGrund, '#iv-ueberspringen', 'color');
  pruefe(knopfKontrast >= 4.5, `Fund 9: kleiner Knopf ${knopfKontrast.toFixed(2)}:1`);
  // Seite 1: Wahlkarten (Rand, gewaehlte Unterzeile, Trefferhoehe)
  const rand = await driver.executeScript(kontrastGrund, '.v-wahl-karte', 'borderTopColor');
  pruefe(rand >= 3, `Fund 10: Rand ${rand.toFixed(2)}:1`);
  // Fund N9: Unterzeile der gewaehlten Karte
  const gewaehltK = await driver.executeScript(
    `const rgb = (t) => (t.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
     const lum = (c) => { const l = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
     return [...document.querySelectorAll('.v-wahl-karte[aria-checked=true]')].filter((l) => l.querySelector('.v-wahl-satz')).map((l) => { const a = lum(rgb(getComputedStyle(l.querySelector('.v-wahl-satz')).color)); const b = lum(rgb(getComputedStyle(l).backgroundColor)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });`,
  );
  pruefe(gewaehltK.length > 0 && gewaehltK.every((k) => k >= 4.5), `Fund N9: gewaehlte Unterzeile ${gewaehltK.map((k) => k.toFixed(2)).join(',')}:1`);
  // Fund N10: Trefferhoehe der Bedienelemente
  const kleinste = await driver.executeScript(
    `return Math.min(...[...document.querySelectorAll('#schritt button, #schritt select, #schritt input[type=range]')].filter((e) => e.offsetParent !== null).map((e) => e.getBoundingClientRect().height));`,
  );
  pruefe(kleinste >= 43.99, `Fund N10: kleinste Trefferhoehe Seite 1 ${kleinste}`);
  await klick('#iv-weiter');
  await klick('#iv-weiter');
  await bisSchritt('interview-3');
  // Die gemessene Bahn ist wirklich "aus" (aria-checked false) und hat einen Rand: die Bahn aus zeigt sich in Rose nur ueber ihn
  const BAHN_AUS = '.v-schalter-knopf[aria-checked="false"] .v-bahn';
  pruefe((await driver.executeScript(`return document.querySelectorAll('${BAHN_AUS}').length`)) > 0, 'Fund 10: Seite 3 hat eine Bahn aus (aria-checked false)');
  const bahnRand = await driver.executeScript(`return parseFloat(getComputedStyle(document.querySelector('${BAHN_AUS}')).borderTopWidth)`);
  pruefe(bahnRand > 0, `Fund 10: die Bahn aus hat einen Rand (${bahnRand} px)`);
  const bahn = await driver.executeScript(kontrastGrund, BAHN_AUS, 'borderTopColor');
  pruefe(bahn >= 3, `Fund 10: Bahn ${bahn.toFixed(2)}:1`);
  messzahl += 2;
  for (let i = 0; i < 2; i++) await klick('#iv-weiter');
  await bisSchritt('interview-5');
  pruefe((await sichtbar('#iv-ohne-pack')) && (await text('#iv-ohne-pack')).includes(TEXT.ohnePack5), 'Fund 4: Satz auf Seite 5');
  pruefe((await eigenschaft('#iv-pack-link', 'href')) === `moz-extension://${uuid}/options.html#neu`, 'Fund 4: Link Add the Mia Pack fuehrt zu options.html#neu');
  // Fund N11: der Link oeffnet einen neuen Tab, der Interview-Tab bleibt auf Schritt 5
  const vorN11 = await driver.getAllWindowHandles();
  await klick('#iv-pack-link');
  await bis('Fund N11: neuer Tab', async () => (await driver.getAllWindowHandles()).length === vorN11.length + 1);
  const nachN11 = await driver.getAllWindowHandles();
  const neuerTab = nachN11.find((x) => !vorN11.includes(x));
  await driver.switchTo().window(neuerTab);
  await bis('Fund N11: Ziel options.html#neu', async () => (await driver.getCurrentUrl()).endsWith('options.html#neu'));
  pruefe(nachN11.length === vorN11.length + 1, `Fund N11: Tabs ${vorN11.length} auf ${nachN11.length}`);
  await driver.close();
  await driver.switchTo().window(h);
  pruefe((await schritt()) === 'interview-5' && (await driver.getCurrentUrl()).includes('willkommen.html'), 'Fund N11: Interview-Tab bleibt auf Schritt 5');
  messzahl += 2;
  await bisSchritt('interview-5');
  await klick('#iv-weiter');
  await bisSchritt('interview-6');
  pruefe((await text('#fortschritt-text')) === TEXT.frageVon(6, 6), 'Fund 19: Question 6 of 6');
  pruefe((await text('#iv-ohne-pack')).includes(TEXT.ohnePack6), 'Fund 4: Satz auf Seite 6');
  pruefe((await text('#iv-auch-an')).startsWith(TEXT.auchAn([TEXT.auchAnNamen.werbung, TEXT.auchAnNamen.tabtitel, TEXT.auchAnNamen.meldungen])), 'Fund 3: Zeile zu Werbung, Tab-Titeln, Notizen');
  pruefe((await text('#iv-auch-an-link')) === TEXT.auchAnLink && (await eigenschaft('#iv-auch-an-link', 'href')) === `moz-extension://${uuid}/options.html#kontrolle`, 'Fund 21: Link zu den Einstellungen');
  pruefe(!(await sichtbar('#iv-ueberspringen')), 'Fund 20: Seite 6 ohne Ueberspringen');
  await klick('#iv-ruhig');
  await bis('ruhig auf Seite 6', async () => (await einst()).ruhig === true);
  // Fund 26: Speichern scheitert
  await driver.executeScript(`const a = (window.wrappedJSObject && window.wrappedJSObject.browser) || window.browser; a.storage.local.set = () => Promise.reject(new Error('voll'));`);
  await klick('#iv-ruhig');
  await bis('Fehlersatz', async () => (await text('#fehler')) === FEHLER_SPEICHERN);
  pruefe((await schalterAn('#iv-ruhig')) === true, 'Fund 26: Schalter springt auf den gespeicherten Stand');
  pruefe((await imStand(v, () => einst())).ruhig === true, 'Fund 26: Speicher unveraendert');
  await driver.switchTo().window(h);
  messzahl += 13;
  // Fund 21: Abschluss mit Pack
  await driver.get(`moz-extension://${uuid}/willkommen.html`);
  await bisSchritt('ende');
  pruefe((await text('#ende-text')) === TEXT.endeText, 'Fund 21: ohne Pack der Satz zum Pack');
  // Fund 3: Checkliste im Abschluss, Firefox desktop: Rechtsklick auf mein Symbol; Kuerzel aus browser.commands
  pruefe((await driver.executeScript(`return document.querySelectorAll('#ende-liste li').length`)) === 3, 'Fund 3: drei Zeilen in der Checkliste');
  pruefe((await text('#ende-pin')).includes(TEXT.endePinFirefox), 'Fund 3: Firefox-Satz zum Anheften');
  pruefe((await eigenschaft('#ende-pin-link', 'target')) === '_blank' && (await driver.executeScript(`return document.querySelector('#ende-pin-link').getAttribute('href')`)) === 'hilfe.html#pin', 'Fund 3: Hilfe-Link zum Anheften');
  const kuerzel = await imSeitenkontext(`const alle = await api.commands.getAll(); return (alle.find((c) => c.name === 'pause-umschalten') || {}).shortcut || '';`);
  await bis('Fund 3: Pause-Zeile', async () => (await text('#ende-pause')).includes(kuerzel ? TEXT.endePauseKuerzel(kuerzel) : TEXT.endePauseNurPopup));
  pruefe((await text('#ende-versuch')).includes(TEXT.endeVersuch), 'Fund 3: Try me');
  pruefe((await text('#ende-pack')) === 'Get the Mia Pack', 'Fund 1: Abschluss bietet Get the Mia Pack');
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.set({ pack: { id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 } });`);
  await driver.switchTo().window(h);
  await bis('Satz mit Pack', async () => (await text('#ende-text')) === TEXT.endeTextMitPack);
  messzahl += 2;

  // Fund 7 und 8: ohne Pack vier Fragen, Calm mode auf Seite 3 (Style), "Calm mode on, then continue" auf der Warnseite
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.remove(['pack', 'einstellungen']);`);
  await sende({ zuruecksetzen: true });
  await oeffne('willkommen.html');
  await bisSchritt('warnung');
  pruefe((await text('#fortschritt-text')) === TEXT.schrittVon(1, 7), 'Fund 7: ohne Pack Step 1 of 7');
  pruefe((await text('#warnung-ruhig')) === TEXT.warnungRuhig && (await driver.executeScript(`return document.querySelector('#warnung-ruhig').dataset.groesse`)) === 'gross' && (await driver.executeScript(`return document.querySelector('#warnung-ok').dataset.groesse`)) === 'gross' && (await driver.executeScript(`return document.querySelector('#warnung-ok').dataset.art + '|' + document.querySelector('#warnung-ruhig').dataset.art`)) === 'voll|voll', 'Fund 8: zweiter, gleich starker Knopf (Rose: data-groesse gross und data-art voll bei beiden)');
  pruefe(((await einst()).ruhig ?? false) === false, 'Fund 8: Calm mode vorher aus');
  await klick('#warnung-ruhig');
  await bisSchritt('alter');
  await bis('Calm mode an', async () => (await einst()).ruhig === true);
  pruefe((await einstieg()).warnung === true && (await speicher('quizWarnungGesehen')) === true, 'Fund 8: Warnung zaehlt als gesehen');
  pruefe((await text('#etappen li[aria-current="step"]')) === TEXT.etappen.alter, 'Fund 19: Etappe Age');
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  await klick('#einwilligung-ok');
  await bisSchritt('interview-1');
  pruefe((await text('#fortschritt-text')) === TEXT.frageVon(1, 4), 'Fund 7 und 19: Question 1 of 4');
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  await klick('#iv-weiter');
  await bisSchritt('interview-3');
  pruefe((await schalterAn('#iv-ruhig')) === true, 'Fund 8: Calm mode auf Seite 3 steht auf an');
  await klick('#iv-ruhig');
  await bis('Calm mode aus', async () => (await einst()).ruhig === false);
  await klick('#iv-weiter');
  await bisSchritt('interview-4');
  pruefe((await text('#iv-weiter')) === TEXT.fertig && !(await sichtbar('#iv-ueberspringen')), 'Fund 7: Seite 4 ist die letzte');
  await klick('#iv-weiter');
  await bis('interview fertig (4 Seiten)', async () => (await einstieg()).interview === 'fertig');
  await bisSchritt('ende');
  messzahl += 9;
  // Nacht 7.12., Auftrag W: Zaehler mit der echten Zahl, Bahn max gleich (ohne Pack 7 Schritte und 4 Fragen, mit Pack 9 und 6)
  // Der Treiber liefert beim Laden eines Tabs null als ganze Antwort; fehlt ein Element, liefert das Skript auch null, dann wartet bis weiter.
  const bahnF = () => driver.executeScript(`const p = document.querySelector('#fortschritt'); const t = document.getElementById('fortschritt-text'); const z = document.getElementById('fortschritt-zeile'); if (!p || !t || !z) return null; return { max: p.max, wert: p.value, text: t.textContent, verborgen: z.hidden };`);
  const bahnIst = async (max, wert, txt, was) => {
    const b = await bis(`Zaehler lesbar (${was})`, async () => (await bahnF()) ?? null);
    pruefe(b.max === max && b.wert === wert && b.text === txt && !b.verborgen, `Zaehler ${was}: ${JSON.stringify(b)} statt max ${max} wert ${wert} "${txt}"`);
  };
  const PACK_F = `{ id: 't', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 1, groesse: 1, importiert: 1 }`;
  await driver.switchTo().window(v);
  await imSeitenkontext(`await api.storage.local.remove(['pack', 'einstellungen']);`);
  await sende({ zuruecksetzen: true });
  await oeffne('willkommen.html');
  await bisSchritt('warnung');
  await bahnIst(7, 1, TEXT.schrittVon(1, 7), 'Gate ohne Pack');
  await imSeitenkontext(`await api.storage.local.set({ pack: ${PACK_F} });`); // Pack kommt dazu
  await bis('Zaehler folgt dem Pack', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(1, 9));
  await bahnIst(9, 1, TEXT.schrittVon(1, 9), 'Gate, Pack kommt dazu');
  await imSeitenkontext(`await api.storage.local.remove('pack');`);
  await bis('Zaehler folgt dem Pack zurueck', async () => (await text('#fortschritt-text')) === TEXT.schrittVon(1, 7));
  await klick('#warnung-ok');
  await bisSchritt('alter');
  await bahnIst(7, 2, TEXT.schrittVon(2, 7), 'Alter ohne Pack');
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  await klick('#einwilligung-ok');
  await bisSchritt('interview-1');
  await bahnIst(7, 4, TEXT.frageVon(1, 4), 'Interview ohne Pack');
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  await bahnIst(7, 5, TEXT.frageVon(2, 4), 'Seite 2 ohne Pack');
  await klick('#iv-zurueck');
  await bisSchritt('interview-1');
  await bahnIst(7, 4, TEXT.frageVon(1, 4), 'nach Back');
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  await neuLaden('interview-2');
  await bahnIst(7, 5, TEXT.frageVon(2, 4), 'nach Neuladen');
  await imSeitenkontext(`await api.storage.local.set({ pack: ${PACK_F} });`);
  await sende({ zuruecksetzen: true });
  await neuLaden('warnung');
  await bahnIst(9, 1, TEXT.schrittVon(1, 9), 'Gate mit Pack');
  await klick('#warnung-ok');
  await bisSchritt('alter');
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  await klick('#einwilligung-ok');
  await bisSchritt('interview-1');
  await bahnIst(9, 4, TEXT.frageVon(1, 6), 'Interview mit Pack');
  await klick('#iv-weiter');
  await bisSchritt('interview-2');
  await neuLaden('interview-2');
  await bahnIst(9, 5, TEXT.frageVon(2, 6), 'Neuladen mit Pack');
  await imSeitenkontext(`await api.storage.local.set({ einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 } });`);
  for (const [mitPack, n] of [[true, 6], [false, 4]]) {
    if (!mitPack) await imSeitenkontext(`await api.storage.local.remove('pack');`);
    await driver.get(`moz-extension://${uuid}/willkommen.html#interview`);
    await neuLaden('interview-1');
    await bahnIst(n, 1, TEXT.frageVon(1, n), `Wiederholen ${mitPack ? 'mit' : 'ohne'} Pack`);
    await klick('#iv-weiter');
    await bisSchritt('interview-2');
    await klick('#iv-zurueck');
    await bisSchritt('interview-1');
    await bahnIst(n, 1, TEXT.frageVon(1, n), `Wiederholen nach Back ${mitPack ? 'mit' : 'ohne'} Pack`);
  }
  messzahl += 30;
  // E9f Regel 10: Tab-Gang auf der Warnseite (hell): beide Knoepfe per Tab erreicht, jeder Ring in Ordnung. `accessibility.tabfocus` 7 (oben bei den
  // Optionen): Firefox auf dem Mac springt sonst nicht auf alle Bedienelemente.
  await imSeitenkontext(`await api.storage.local.remove(['pack', 'einstellungen']);`);
  await sende({ zuruecksetzen: true });
  await driver.get(`moz-extension://${uuid}/willkommen.html`);
  await neuLaden('warnung');
  await driver.executeScript(`return ${MESS_QUELLE}`);
  await driver.executeScript(`document.getElementById('schritt-titel').focus()`);
  pruefe((await driver.executeScript(`return document.activeElement && document.activeElement.id`)) === 'schritt-titel', 'Tab-Gang Warnung: Start am Titel');
  const gangZiele = await driver.executeScript(`return window.__veilMess.ziele('body').map((z) => z.kennung)`);
  const gang = [];
  for (let i = 0; i < gangZiele.length + 5; i++) {
    await driver.actions().sendKeys(Key.TAB).perform();
    const r = await bis('Fokus nach Tab', async () =>
      driver.executeScript(`const e = document.activeElement; const m = window.__veilMess.fokus(); return { m, ende: !m, wieder: !!e && e === window.__erster };`).catch(() => null));
    if (r.ende) break;
    if (r.wieder) break;
    await driver.executeScript(`if (!window.__erster) window.__erster = document.activeElement;`);
    gang.push(r.m);
  }
  const ringFehler = gang.flatMap((m) => wertungRing(m));
  pruefe(ringFehler.length === 0, `Tab-Gang Warnung: Ring je Element\n${ringFehler.join('\n')}`);
  const gangNamen = gang.map((m) => m.kennung);
  pruefe(gang.length >= 2, `Tab-Gang Warnung: mindestens 2 Elemente erreicht (erreicht: ${gangNamen.join(' | ')})`);
  for (const n of ['#warnung-ok', '#warnung-ruhig']) pruefe(gangNamen.some((k) => k.includes(n)), `Tab-Gang Warnung: ${n} erreicht (erreicht: ${gangNamen.join(' | ')})`);
  const gangFehlt = gangZiele.filter((k) => !gangNamen.includes(k));
  pruefe(gangFehlt.length === 0, `Tab-Gang Warnung: nie erreicht: ${gangFehlt.join(' | ')}`);
  messzahl += gang.length;
  await driver.close();
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) {
    try {
      const hs = await driver.getAllWindowHandles();
      await driver.switchTo().window(hs[hs.length - 1]);
      await imSeitenkontext(`await api.storage.local.remove(['pack', 'einstellungen', 'quizWarnungGesehen', 'spiraleWarnungGesehen']);`);
    } catch {}
    await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  }
}
console.log(`firefox: einstieg.test ${ok} gruen, ${rot} rot, ${messzahl} Wirkungen im Speicher gemessen`);
process.exit(code || (rot > 0 ? 1 : 0));
