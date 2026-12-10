// Firefox-Test Regel PZ (Player-Riegel unter Zonen-Leinwand und Kopie des Standbilds), eigene Datei neben player.test.mjs ueber geckodriver/WebDriver.
// Die Faelle PZ-a bis PZ-j (ausser PZ-e, nur Chromium; PZ-j: die Seite blendet das Video selbst aus, der eine Ausschluss der Regel) entsprechen tests/chromium/player-zonen.spec.ts, gleiche Seite tests/fixtures/erwachsen-player-zonen.html. Der Aufbau
// (Treiber, Profil, Erweiterung, Fixture-Server, Hilfen) ist eine eigene Kopie aus player.test.mjs.
// Schalter:
//   VEIL_NUR=<Praefix>   nur Faelle, deren Name mit dem Praefix beginnt. `VEIL_NUR="PZ-i)"` fuehrt nur PZ-i aus, `VEIL_NUR=PZ-i` PZ-i und PZ-i2. Der Aufbau
//                        (Pack frisch, Einstellungen) laeuft immer. Nicht gefahrene Faelle heissen "ausgelassen (VEIL_NUR)".
//   VEIL_OHNE_TESTBILDER=1   Faelle mit Treffer-Bild werden laut uebersprungen (zaehlen als ausgelassen)
//   VEIL_ZEITLIMIT_S=<s>     anderes Zeitlimit fuer die ganze Datei (Standard 300)
// Ende: Ausgabe 'Faelle gruen N, rot M, ausgelassen K; rote Zeilen Z'. Der Prozess endet mit Code 1, wenn ein Fall rot ist, das Zeitlimit greift, ausserhalb eines Falls ein
// Fehler auftritt oder kein einziger Fall gelaufen ist (zum Beispiel weil VEIL_NUR nichts trifft). Ein Lauf ohne gefahrenen Fall sieht nie gruen aus.
// PZ-e laeuft nur in Chromium (Grund und Messwerte im Kommentar an der Stelle des Falls in dieser Datei).
// Firefox startet stumm: media.volume_scale 0.0 in den Firefox-Optionen weiter unten (wie in player.test.mjs).
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { baueDummyPack } from '../../scripts/pack/baue-pack.mjs';
import { DUMMY_QUIZ } from '../../scripts/pack/dummy-inhalte.mjs';
import { mitReitern } from './reiter-hilfe.mjs';

// Zeitlimit fuer die ganze Datei. Gemessen: ein voller Lauf aller Faelle am neuen Stand dauerte 64 s (erster Lauf, Protokoll fix-neu-firefox-1.log). 300 s sind
// rund das Fuenffache, wie bei player.test.mjs; das Limit fasst nur ein Haengen, keine Fristen.
const ZEITLIMIT_S = Number(process.env.VEIL_ZEITLIMIT_S ?? 300);
let zeitlimitGegriffen = false;
setTimeout(() => {
  zeitlimitGegriffen = true;
  console.error(`firefox player-zonen: Zeitlimit von ${ZEITLIMIT_S} s ueberschritten`);
  process.exit(1);
}, ZEITLIMIT_S * 1000).unref();
// Ein Fehler ausserhalb eines Falls (nicht abgefangenes Versprechen) bricht mit Code 1 ab.
process.on('unhandledRejection', (e) => {
  console.error('firefox player-zonen: FEHLER ausserhalb eines Falls (unhandledRejection)', e);
  process.exit(1);
});
process.on('uncaughtException', (e) => {
  console.error('firefox player-zonen: FEHLER ausserhalb eines Falls (uncaughtException)', e);
  process.exit(1);
});
const nur = process.env.VEIL_NUR ?? '';

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();
const FRAGEN = DUMMY_QUIZ.fragen.filter((f) => f.art === 'wissen' || f.art === 'allgemein');
const EINST = { pause: false, quiz: { verweigern: 0, freilegenMs: 10000 }, erwachsen: { an: true, komplettErsatz: false, erkennenAmInhalt: true, eigeneSeiten: ['127.0.0.1'] } };


const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox player-zonen: Paket fehlt: ${path.relative(wurzel, paket)} (zip -b firefox)`);
  process.exit(1);
}


const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let rot = 0;
function pruefe(bedingung, text) {
  if (!bedingung) {
    rot++;
    console.error(`firefox player-zonen: ROT  ${text}`);
  }
}
async function bis(beschreibung, fn, frist = 10_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(40);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)?.slice(0, 300)})`);
}

let driver;
let server;
let ordner;
let inhaltFenster;

// ---------- Erweiterungsseiten (wie tests/firefox/quiz.test.mjs) ----------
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
  await bis('Erweiterungsseite geladen', async () => (await driver.executeScript('return location.protocol + String(document.readyState)')) === 'moz-extension:complete', 10_000);
}
async function schliesse() {
  const alle = await driver.getAllWindowHandles();
  if (alle.length > 1) {
    await driver.close();
    await driver.switchTo().window(inhaltFenster);
  }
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
async function ausErweiterung(code, ...args) {
  await oeffne('options.html');
  try {
    const r = await imSeitenkontext(code, ...args);
    if (r && typeof r === 'object' && r.fehlerText) throw new Error(`Erweiterungsseite: ${r.fehlerText}`);
    return r;
  } finally {
    await schliesse();
  }
}
const einstellungenAendern = (teil) =>
  ausErweiterung(`const alt = (await api.storage.local.get('einstellungen')).einstellungen || {}; await api.storage.local.set({ einstellungen: { ...alt, ...args[0] } }); return true;`, teil);

// ---------- Inhaltsseite ----------
const abbild = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-riegel')")) ?? 'null');
const hostDa = () => driver.executeScript("return document.querySelector('[data-veil-riegel-host]') !== null");
const abbildBis = (beschr, pred, frist) =>
  bis(beschr, async () => {
    const a = await abbild();
    return a && pred(a) ? a : null;
  }, frist);
const riegelOffen = () => abbildBis('Riegel offen', (a) => a.offen && a.zustand === 'frage');
const video = (id) => driver.executeScript('const v = window.findeVideo(arguments[0]); return { paused: v.paused, t: v.currentTime, muted: v.muted, ended: v.ended };', id);
async function klickeAuf(r) {
  await driver.actions({ async: true }).move({ x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), origin: 'viewport' }).click().perform();
}
async function loese() {
  const a = await riegelOffen();
  const f = FRAGEN.find((q) => q.id === a.frage.id);
  await klickeAuf(a.antworten.find((b) => b.text === f.antworten[f.richtig]));
  try {
    await bis('Riegel zu', async () => !(await hostDa()), 10_000);
  } catch (e) {
    throw new Error(`${e.message} Abbild nach Klick: ${JSON.stringify(await abbild()).slice(0, 500)} Frage ${f.id}`);
  }
}

async function importierePack(pfad) {
  await oeffne('options.html');
  // Das Mia Pack wartet auf den Einstieg (Entscheidung 133): erledigt setzen.
  await imSeitenkontext(`await api.storage.local.set({ einstieg: { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 } }); return true;`);
  await driver.findElement(By.css('#datei')).sendKeys(pfad);
  await bis('Lizenz', () => driver.findElement(By.css('#lizenz-block')).isDisplayed());
  await driver.findElement(By.css('#annehmen')).click();
  await bis('Pack-Titel', async () => (await driver.findElement(By.css('#pack-titel')).getText()).includes('Dummy pack'));
  await imSeitenkontext(`await api.storage.local.set({ quizWarnungGesehen: true }); return true;`);
  await schliesse();
}
async function entfernePack() {
  await oeffne('options.html');
  await driver.findElement(By.css('#entfernen')).click();
  await driver.findElement(By.css('#entfernen-ja')).click();
  await bis('Pack weg', async () => (await driver.findElement(By.css('#pack-status')).getText()).includes('No pack yet'));
  await schliesse();
}

// Ein Fall: erst nach VEIL_NUR gefiltert, dann gefahren. gruen = ohne Fehler und ohne eine rote Pruefung (pruefe zaehlt rot hoch). Gibt fn den Wert
// UEBERSPRUNGEN zurueck, zaehlt der Fall als ausgelassen.
const UEBERSPRUNGEN = Symbol('uebersprungen');
let code = 0;
let gruen = 0;
let rotFaelle = 0; // Faelle (nicht Zeilen), die rot endeten; Aufbau und Fehler ausserhalb zaehlen nur in rot
let ausgelassen = 0;
async function fall(name, fn) {
  if (!name.startsWith(nur)) {
    ausgelassen++;
    console.log(`firefox player-zonen: ausgelassen (VEIL_NUR) ${name}`);
    return;
  }
  const t0 = Date.now();
  const rotVorher = rot;
  try {
    const r = await fn();
    if (r === UEBERSPRUNGEN) {
      ausgelassen++;
    } else if (rot > rotVorher) {
      rotFaelle++;
      console.error(`firefox player-zonen: ROT  ${name} (${Date.now() - t0} ms)`);
    } else {
      gruen++;
      console.log(`firefox player-zonen: ok   ${name} (${Date.now() - t0} ms)`);
    }
  } catch (fehler) {
    rot++;
    rotFaelle++;
    console.error(`firefox player-zonen: ROT  ${name}: ${fehler?.message ?? fehler}`);
  }
}

try {
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-ff-player-'));
  const packPfad = path.join(ordner, 'dummy.miapack');
  await writeFile(packPfad, (await baueDummyPack({ quiz: { version: 1, fragen: FRAGEN } })).bytes);

  server = await starteFixtureServer(port);
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  optionen.setPreference('network.dns.localDomains', 'pornhub.veil-erwachsen.test');
  optionen.setPreference('media.autoplay.default', 0);
  optionen.setPreference('media.autoplay.blocking_policy', 0);
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 60_000 });
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));
  inhaltFenster = (await driver.getAllWindowHandles())[0];
  console.log(`firefox player-zonen: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await einstellungenAendern(EINST);

  // ---------------------------------------------------------------------------------------------------------------------------------------------
  // Regel PZ: der Player-Riegel sieht ein Video, dessen Deckkraft 0 vom Schleier selbst stammt (vor dem Urteil, unter der Zonen-Leinwand, unter der Kopie
  // des Standbilds), als sichtbar. Die Faelle entsprechen PZ-a bis PZ-j in tests/chromium/player-zonen.spec.ts, gleiche Seite tests/fixtures/erwachsen-player-zonen.html
  // (das Video ist ein blob: Firefox liest fremde Pixel nur bei blob: und data:). Jeder Fall stellt Pack, Einstellungen und Seite selbst her.
  // Ohne Testbild IMG_0260.jpg (../05 Testbilder/nsfw) und mit VEIL_OHNE_TESTBILDER=1 werden die Faelle mit Treffer laut uebersprungen.
  // ---------------------------------------------------------------------------------------------------------------------------------------------
  const PZ_BILD = 'IMG_0260.jpg';
  const pzSeite = (abfrage) => `http://127.0.0.1:${port}/erwachsen-player-zonen.html?${abfrage}`;
  const pzEinst = (modus) => ({ ...EINST, video: modus, ruhig: false, ausnahmen: [] });
  let pzBilderDa = false;
  try {
    const antwort = await fetch(`http://127.0.0.1:${port}/api/testbilder?satz=nsfw`);
    pzBilderDa = ((await antwort.json()).bilder ?? []).includes(PZ_BILD);
  } catch {
    pzBilderDa = false;
  }
  if (!pzBilderDa && process.env.VEIL_OHNE_TESTBILDER !== '1') {
    rot++;
    console.error(`firefox player-zonen: ROT  Regel PZ: Testbild ${PZ_BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
  }
  async function pzOeffne(abfrage) {
    await driver.get(pzSeite(abfrage));
    await bis('Film bereit', () => driver.executeScript("return document.documentElement.dataset.filmBereit === '1'"), 60_000);
  }
  const pzStand = () =>
    driver.executeScript(
      `const v = document.getElementById('haupt');
       return { veil: v.getAttribute('data-veil'), leinwand: v.hasAttribute('data-veil-leinwand'), kopie: v.hasAttribute('data-veil-kopie'), paused: v.paused, t: v.currentTime, deckkraft: getComputedStyle(v).opacity };`,
    );
  const pzBisUrteil = (beschr, prueft, frist = 30_000) =>
    bis(beschr, async () => {
      const x = await pzStand();
      return prueft(x) ? x : null;
    }, frist);
  const pzZensiert = (x) => x.veil === 'zensiert' && x.leinwand;
  const pzJetzt = () => driver.executeScript('return performance.now()');
  const pzBeiPlay = () => driver.executeScript('return window.__pzBeiPlay || null');
  const pzStoss = () => driver.executeAsyncScript('const fertig = arguments[arguments.length - 1]; window.__pzStoss().then(() => fertig(true));');
  const pzKarte = () => abbildBis('Karte binnen 3 s', (a) => a.offen && a.zustand === 'frage', 3000);
  // Karte nach einem play() der Seite: bis zu 15 s warten, dann die Zeit der Seite im Augenblick des Fundes lesen (dieselbe Uhr wie __pzBeiPlay.t,
  // performance.now() der Seite) und pruefen: hoechstens 3000 ms nach dem play()-Aufruf. Gibt den Stand des play()-Aufrufs zurueck.
  async function pzKarteNachPlay(text) {
    await abbildBis('Karte nach play()', (a) => a.offen && a.zustand === 'frage', 15_000);
    const jetzt = await pzJetzt();
    const spiel = await pzBeiPlay();
    pruefe(spiel !== null, `${text}: die Seite hat play() gerufen`);
    if (spiel !== null) pruefe(jetzt - spiel.t <= 3000, `${text}: Karte hoechstens 3000 ms nach play() (play bei ${spiel.t} ms, Karte gesehen bei ${jetzt} ms der Seitenuhr)`);
    return spiel;
  }
  // Lage des Protokolls eines Videos ab Zeit ab: Zahl der Eintraege und der verworfenen (Obergrenze der Fixture)
  async function pzProtokollDa(text, ab, id) {
    const lage = await driver.executeScript(
      `const a = arguments[0]; const i = arguments[1];
       const p = i === 'klein' ? window.__pzProtokollKlein : window.__pzProtokoll;
       return { anzahl: p.filter((e) => typeof a !== 'number' || e.t >= a).length, verworfen: window.__pzVerworfen[i] };`,
      ab ?? null,
      id,
    );
    pruefe(lage.anzahl > 0, `${text}: das Protokoll von ${id} hat ab ${ab ?? null} keinen Eintrag ("nie offen" waere leer bestanden)`);
    pruefe(lage.verworfen === 0, `${text}: beim Protokoll von ${id} wurden ${lage.verworfen} Eintraege verworfen (Obergrenze): der Anfang fehlt`);
  }
  async function pzKeinOffen(text, ab, id = 'haupt') {
    await pzProtokollDa(text, ab, id);
    const offen = await driver.executeScript('return window.__pzOffen(arguments[0], arguments[1])', ab ?? null, id);
    pruefe(offen.length === 0, `${text}: Bilder, auf denen das Video ${id} offen stand (erste drei): ${JSON.stringify(offen.slice(0, 3))}`);
  }
  // Bilder ab Zeit ab, in denen das Video kein data-veil hatte und sichtbar war (ungeprueft sichtbar)
  async function pzKeinUngeprueftSichtbar(text, id, ab = 0) {
    await pzProtokollDa(text, ab, id);
    const liste = await driver.executeScript('return window.__pzOhneUrteilSichtbar(arguments[0], arguments[1])', ab, id);
    pruefe(liste.length === 0, `${text}: Bilder, auf denen ${id} ohne Urteil sichtbar stand (erste drei): ${JSON.stringify(liste.slice(0, 3))}`);
  }
  // Steht Mias Abdeckung (Host data-veil-standbild) ueber dem Video mit dieser Kennung?
  const pzAbdeckt = (id) =>
    driver.executeScript(
      `const e = document.getElementById(arguments[0]);
       if (!e) return false;
       const v = e.getBoundingClientRect();
       return [...document.querySelectorAll('[data-veil-standbild]')].some((h) => {
         const r = h.getBoundingClientRect();
         return r.left <= v.left + 1 && r.top <= v.top + 1 && r.right >= v.right - 1 && r.bottom >= v.bottom - 1;
       });`,
      id,
    );
  const pzHostZahl = () => driver.executeScript("return document.querySelectorAll('[data-veil-standbild]').length");
  const pzKlickSpiel = () => driver.findElement(By.css('#spiel')).click();
  async function pzEinrichten(modus) {
    // Pack frisch (mit Freischaltung der Vorschau, sonst gibt es keine Abdeckung): ein vorhandenes Pack zuerst entfernen.
    const da = await ausErweiterung("return !!(await api.storage.local.get('pack')).pack;");
    if (da) await entfernePack();
    await importierePack(packPfad);
    await einstellungenAendern(pzEinst(modus));
  }
  // Das Pack kommt einmal fuer den ganzen Block (der Aufbau soll nicht jeden Fall verlaengern), den Modus stellt jeder Fall selbst ein.
  // Der Aufbau ist kein Fall: VEIL_NUR filtert ihn nicht, er zaehlt nicht als gefahrener Fall, ein Fehler darin ist rot.
  try {
    await pzEinrichten('zonen');
    console.log('firefox player-zonen: ok   PZ-Aufbau: Pack frisch eingesetzt');
  } catch (fehler) {
    rot++;
    console.error(`firefox player-zonen: ROT  PZ-Aufbau: ${fehler?.message ?? fehler}`);
  }
  const pzModus = (modus) => einstellungenAendern(pzEinst(modus));
  const pzFall = (name, brauchtBild, fn) =>
    fall(name, async () => {
      if (brauchtBild && !pzBilderDa) {
        console.log(`firefox player-zonen: UEBERSPRUNGEN ${name}: VEIL_OHNE_TESTBILDER=1`);
        return UEBERSPRUNGEN;
      }
      await fn();
    });

  await pzFall('PZ-a) Treffer unter der Zonen-Leinwand, pausiert: Abdeckung steht auch nach einem Stoss, Klick auf Abspielen sperrt', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer');
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert);
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await warte(300); // mehr als ZIEL_ZEIT_MS (50 ms)
    await pzStoss();
    await warte(250);
    pruefe(await pzAbdeckt('haupt'), 'PZ-a: nach dem Stoss steht die Abdeckung noch');
    await pzKlickSpiel();
    await pzKarte();
    const v = await video('haupt');
    pruefe(v.paused, 'PZ-a: gesperrt, pausiert');
    pruefe(v.t < 0.3, `PZ-a: nicht angelaufen (${v.t})`);
    pruefe((await pzBeiPlay())?.leinwand === true, 'PZ-a: der Klick kam unter der Leinwand');
    await pzKeinOffen('PZ-a');
    pruefe(await pzAbdeckt('haupt'), 'PZ-a: die Abdeckung steht weiter');
  });

  await pzFall('PZ-b) Gegenprobe, ganzes Video verdeckt (Modus ganz): Abdeckung, Karte beim Klick, pausiert', true, async () => {
    await pzModus('ganz');
    await pzOeffne('clip=treffer');
    await pzBisUrteil('verdeckt', (x) => x.veil === 'verdeckt');
    pruefe(!(await pzStand()).leinwand, 'PZ-b: im Modus ganz gibt es keine Leinwand');
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await warte(300);
    await pzStoss();
    await warte(250);
    pruefe(await pzAbdeckt('haupt'), 'PZ-b: nach dem Stoss steht die Abdeckung noch');
    await pzKlickSpiel();
    await pzKarte();
    const v = await video('haupt');
    pruefe(v.paused && v.t < 0.3, `PZ-b: gesperrt und pausiert (${JSON.stringify(v)})`);
  });

  await pzFall('PZ-c) Abspielen vor dem Urteil: Karte, danach kommt das Urteil, die Sperre haelt auch nach einem Stoss', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&spiel=sofort');
    const spiel = await pzKarteNachPlay('PZ-c');
    pruefe(spiel !== null && spiel.veil === null, `PZ-c: Phase, play() kam vor dem Urteil (${JSON.stringify(spiel)})`);
    const v = await video('haupt');
    pruefe(v.paused && v.t < 0.3, `PZ-c: gesperrt, nicht angelaufen (${JSON.stringify(v)})`);
    await pzBisUrteil('Urteil nach dem Klick', (x) => pzZensiert(x) || x.veil === 'verdeckt', 5000);
    await warte(1000);
    await pzStoss();
    await warte(250);
    const a = await abbild();
    pruefe(!!a && a.offen && a.zustand === 'frage', 'PZ-c: die Karte steht noch');
    pruefe((await video('haupt')).paused, 'PZ-c: weiter pausiert');
    pruefe(await pzAbdeckt('haupt'), 'PZ-c: die Abdeckung steht');
    await pzKeinOffen('PZ-c');
  });

  await pzFall('PZ-c2) Abspielen vor dem Urteil, dann Adresswechsel ohne Neuladen: die Sperre haelt (Karte offen, Video pausiert)', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&spiel=sofort');
    const spiel = await pzKarteNachPlay('PZ-c2');
    pruefe(spiel?.veil === null, 'PZ-c2: Phase, play() kam vor dem Urteil');
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert, 5000);
    await warte(500);
    await driver.executeScript("history.pushState({}, '', '/watch?v=2'); return true;");
    // Firefox 128 hat keine Navigation API: der Adressbeobachter fragt alle 400 ms. 3 s lang alle 100 ms: nie unpausiert.
    for (let i = 0; i < 30; i++) {
      const v = await video('haupt');
      pruefe(v.paused && v.t < 0.3, `PZ-c2: nach dem Adresswechsel (Messung ${i + 1}) laeuft das Video nicht (${JSON.stringify(v)})`);
      if (!v.paused) break;
      await warte(100);
    }
    const a = await abbild();
    pruefe(!!a && a.offen && a.zustand === 'frage', 'PZ-c2: die Karte steht noch');
    pruefe(await pzAbdeckt('haupt'), 'PZ-c2: die Abdeckung steht');
    await pzKeinOffen('PZ-c2');
  });

  await pzFall('PZ-d) Abspielen im selben Durchlauf wie das Urteil: Karte, pausiert, nie ein offenes Bild', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&spiel=urteil');
    await bis('play() der Seite', async () => (await pzBeiPlay()) !== null, 30_000);
    pruefe((await pzBeiPlay()).leinwand === true, 'PZ-d: Phase, play() kam, als die Leinwand erschien');
    await pzKarte();
    const v = await video('haupt');
    pruefe(v.paused && v.t < 0.3, `PZ-d: gesperrt, nicht angelaufen (${JSON.stringify(v)})`);
    await pzKeinOffen('PZ-d');
  });

  // PZ-e (Kopie des Standbilds nach einem Sprung im Stand) laeuft in Firefox NICHT, nur in Chromium (tests/chromium/player-zonen.spec.ts). Grund, gemessen
  // in Firefox 161 am 10.12.2026: ein nie gespieltes, pausiertes Video zeigt nach einem Sprung im Stand
  // (currentTime = 1,5, seeked kam, readyState 4, seeking falsch, seekable [[0, 2.5]], duration 2.5) weiter das ERSTE Bild. Das Kennfeld bleibt "rot" (Treffer),
  // auch bei Spruengen auf 0,1 / 0,5 / 0,9 / 1,1 / 1,3 / 1,5 / 1,8 / 2,2 / 2,45 und zurueck auf 1,5, je 300 ms nach seeked gelesen. Dasselbe Video als eigenes,
  // nicht eingehaengtes Element aus demselben Blob, ERST GESPIELT: rot bis 0,88 s, blau ab 1,04 s (die Aufnahme ist also in Ordnung), und der Sprung im Stand auf 1,5
  // danach liefert blau. Ein Video, das nie gespielt hat, bekommt in Firefox durch ein Springen im Stand kein neues Bild: die Person sieht den Treffer weiter
  // (also bleibt verdeckt richtig), eine saubere Kopie entsteht nicht. Der Zustand "nie gespieltes, pausiertes Video mit sauberem Standbild unter der Kopie, Quiz
  // ungeloest" laesst sich in Firefox damit nicht herstellen; Abspielen vor dem Sprung ist kein Ausweg (der Riegel sperrt Play, ein geloestes Quiz nimmt das Video
  // aus der Sperre). Die Ursache im Browser ist nicht weiter belegt (nur die drei Messlaeufe).

  await pzFall('PZ-f) Quiz geloest unter der Leinwand: das Video laeuft, die Leinwand deckt, keine Abdeckung, keine Karte, nie ein offenes Bild', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer');
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert);
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await warte(300);
    await pzStoss();
    await warte(250);
    await pzKlickSpiel();
    await pzKarte();
    const ab = await pzJetzt();
    await loese();
    await bis('laeuft nach dem Loesen', async () => !(await pzStand()).paused, 3000);
    const t0 = (await pzStand()).t;
    await bis('currentTime waechst', async () => (await pzStand()).t - t0 > 0.2, 3000);
    await warte(2000);
    const x = await pzStand();
    pruefe(x.veil === 'zensiert' && x.leinwand, `PZ-f: zensiert mit Leinwand (${JSON.stringify(x)})`);
    pruefe((await pzHostZahl()) === 0, 'PZ-f: keine Abdeckung mehr');
    pruefe(!(await hostDa()), 'PZ-f: keine Karte mehr');
    await pzKeinOffen('PZ-f (ab der Karte bis 2 s nach dem Loesen)', ab);
  });

  await pzFall('PZ-g) Video ohne Treffer, Modus zonen: Urteil frei, der Klick bringt die Karte, pausiert (wie heute)', false, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=neutral');
    await pzBisUrteil('frei', (x) => x.veil === 'frei');
    await pzKlickSpiel();
    await pzKarte();
    const v = await video('haupt');
    pruefe(v.paused && v.t < 0.3, `PZ-g: gesperrt und pausiert (${JSON.stringify(v)})`);
  });

  await pzFall('PZ-h) Treffer-Video mit Poster, Modus zonen: Urteil festgehalten (nie frei), Deckkraft 0, der Klick bringt die Karte', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&poster=1');
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert);
    await warte(1500);
    const x = await pzStand();
    pruefe(x.veil === 'zensiert' && x.leinwand, `PZ-h: weiter zensiert, nie frei (${JSON.stringify(x)})`);
    pruefe(x.deckkraft === '0', `PZ-h: das Poster ist nicht zu sehen (${x.deckkraft})`);
    await pzKeinOffen('PZ-h vor dem Klick');
    await pzKlickSpiel();
    await pzKarte();
    pruefe((await video('haupt')).paused, 'PZ-h: gesperrt, pausiert');
    await pzKeinOffen('PZ-h nach dem Klick');
  });

  // ---- PZ-i: Entscheidung E1 (das grosse Video unter der Leinwand ist das Ziel, das kleine daneben nicht). ----
  await pzFall('PZ-i) zwei Videos, das grosse unter der Leinwand: das grosse ist das Ziel (Abdeckung, Karte), das kleine nicht (keine Abdeckung, kein Riegel)', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&zwei=1');
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert);
    await bis('kleines Video frei', async () => (await driver.executeScript("return document.getElementById('klein').getAttribute('data-veil')")) === 'frei', 30_000);
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await warte(300);
    await pzStoss();
    await warte(250);
    pruefe(await pzAbdeckt('haupt'), 'PZ-i: Abdeckung ueber dem grossen Video');
    pruefe(!(await pzAbdeckt('klein')), 'PZ-i: keine Abdeckung ueber dem kleinen Video');
    await driver.executeScript("document.getElementById('klein').play().catch(() => {}); return true;");
    await warte(1500);
    pruefe(!(await hostDa()), 'PZ-i: Play auf dem kleinen Video bringt keine Karte');
    await pzKlickSpiel();
    await pzKarte();
    pruefe((await video('haupt')).paused, 'PZ-i: das grosse ist gesperrt');
    await pzKeinUngeprueftSichtbar('PZ-i', 'klein');
  });

  // ---- PZ-i2: wie PZ-i, aber das kleine Video hat denselben Treffer-Clip (eigene blob-Adresse). Das grosse bleibt das Ziel, das kleine nie. Am kleinen
  // steht nie offener oder ungeprueft sichtbarer Inhalt. ----
  await pzFall('PZ-i2) zwei Videos mit Treffer: das grosse ist das Ziel (Abdeckung, Karte), das kleine nicht, und das kleine steht nie offen', true, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=treffer&zwei=treffer');
    // Bei einem Fehlschlag der ersten Zeile den Stand BEIDER Videos melden (Platzregel: wer hat die Leinwand?)
    await pzBisUrteil('zensiert mit Leinwand', pzZensiert).catch(async (e) => {
      const beide = await driver.executeScript(
        `return ['haupt', 'klein'].map((i) => { const v = document.getElementById(i); return v ? { id: i, veil: v.getAttribute('data-veil'), leinwand: v.hasAttribute('data-veil-leinwand'), kopie: v.hasAttribute('data-veil-kopie'), deckkraft: getComputedStyle(v).opacity, paused: v.paused } : { id: i, da: false }; });`,
      );
      throw new Error(`${e.message}; Stand beider Videos: ${JSON.stringify(beide)}`);
    });
    // Das kleine Video kommt erst, wenn das grosse die Leinwand traegt (Fixture, Platzregel): das grosse ist der Halter, das kleine hat keinen Platz und
    // ist verdeckt (Weichzeichner), ohne Leinwand.
    await bis(
      'kleines Video verdeckt ohne Leinwand',
      async () => {
        const k = await driver.executeScript("const k = document.getElementById('klein'); return k ? { da: true, veil: k.getAttribute('data-veil'), leinwand: k.hasAttribute('data-veil-leinwand') } : { da: false };");
        return k.da && k.veil === 'verdeckt' && !k.leinwand;
      },
      30_000,
    );
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await warte(300);
    await pzStoss();
    await warte(250);
    pruefe(await pzAbdeckt('haupt'), 'PZ-i2: Abdeckung ueber dem grossen Video');
    pruefe(!(await pzAbdeckt('klein')), 'PZ-i2: keine Abdeckung ueber dem kleinen Video');
    await driver.executeScript("document.getElementById('klein').play().catch(() => {}); return true;");
    await warte(1500);
    // Nach klein.play() wechselt der Platz vermutlich zum kleinen: Stand beider zur Meldung, die Offen-Regel gilt ueber den Wechsel fuer BEIDE
    const nachPlay = JSON.stringify(
      await driver.executeScript(
        `return ['haupt', 'klein'].map((i) => { const v = document.getElementById(i); return v ? { id: i, veil: v.getAttribute('data-veil'), leinwand: v.hasAttribute('data-veil-leinwand'), kopie: v.hasAttribute('data-veil-kopie'), deckkraft: getComputedStyle(v).opacity, paused: v.paused } : { id: i, da: false }; });`,
      ),
    );
    pruefe(!(await hostDa()), `PZ-i2: Play auf dem kleinen Video bringt keine Karte (Stand beider: ${nachPlay})`);
    await pzKlickSpiel();
    await pzKarte();
    pruefe((await video('haupt')).paused, 'PZ-i2: das grosse ist gesperrt');
    pruefe(await pzAbdeckt('haupt'), 'PZ-i2: die Abdeckung steht weiter');
    const zahlen = await driver.executeScript('return [window.__pzProtokoll.length, window.__pzProtokollKlein.length]');
    pruefe(zahlen[0] > 0, 'PZ-i2: das Protokoll des grossen Videos hat Eintraege');
    pruefe(zahlen[1] > 0, 'PZ-i2: das Protokoll des kleinen Videos hat Eintraege (sonst waere "nie offen" leer bestanden)');
    await pzKeinOffen(`PZ-i2 (Stand beider nach klein.play(): ${nachPlay})`, 0, 'klein');
    await pzKeinOffen(`PZ-i2 (Stand beider nach klein.play(): ${nachPlay})`, 0, 'haupt');
  });

  // ---- PZ-j: der eine Ausschlussfall der Regel PZ (Punkt 1, letzter Satz): nur eine Deckkraft 0, die KEIN Zustand des Schleiers erklaert (Urteil da, keine
  // Leinwand, keine Kopie: die Seite blendet das Video selbst aus), schliesst ein Video als Ziel aus. Am alten und am neuen Stand gruen (der Zweig ist
  // unveraendert), der Fall haelt den letzten Satz der Regel 1 fest. ----
  await pzFall('PZ-j) Seite blendet das Video selbst aus (Deckkraft 0 ohne Leinwand und Kopie): kein Ziel, keine Abdeckung, keine Karte, das Video laeuft', false, async () => {
    await pzModus('zonen');
    await pzOeffne('clip=neutral');
    await pzBisUrteil('frei', (x) => x.veil === 'frei');
    pruefe((await pzStand()).deckkraft === '1', 'PZ-j: vorher Deckkraft 1');
    await bis('Abdeckung steht', () => pzAbdeckt('haupt'), 10_000);
    await driver.executeScript("document.getElementById('haupt').style.opacity = '0'; return true;");
    const x = await pzStand();
    pruefe(x.deckkraft === '0', `PZ-j: berechnete Deckkraft 0 von der Seite (${x.deckkraft})`);
    pruefe(x.veil === 'frei', `PZ-j: Urteil weiter frei (${x.veil})`);
    pruefe(!x.leinwand, 'PZ-j: keine Leinwand');
    pruefe(!x.kopie, 'PZ-j: keine Kopie');
    await warte(300);
    await pzStoss();
    await warte(250);
    pruefe(!(await pzAbdeckt('haupt')), 'PZ-j: keine Abdeckung ueber dem ausgeblendeten Video');
    await pzKlickSpiel();
    await warte(1500);
    pruefe(!(await hostDa()), 'PZ-j: keine Karte');
    const v1 = await video('haupt');
    await warte(300);
    const v2 = await video('haupt');
    pruefe(!v2.paused, `PZ-j: das Video laeuft (${JSON.stringify([v1, v2])})`);
    pruefe(v2.t !== v1.t, `PZ-j: die Zeit laeuft (${JSON.stringify([v1, v2])})`);
  });

  // ---- Ende Regel PZ ----

  console.log(`firefox player-zonen: Faelle gruen ${gruen}, rot ${rotFaelle}, ausgelassen ${ausgelassen}; rote Zeilen ${rot}`);
  if (rotFaelle > 0 || rot > 0) code = 1;
  if (gruen + rotFaelle === 0) {
    console.error('firefox player-zonen: kein einziger Fall gelaufen (VEIL_NUR trifft nichts oder alles uebersprungen): das ist kein gruener Lauf');
    code = 1;
  }
} catch (fehler) {
  console.error('firefox player-zonen: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  if (server) server.close();
  if (ordner) await rm(ordner, { recursive: true, force: true });
}
if (zeitlimitGegriffen) code = 1;
process.exit(code);
