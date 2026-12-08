// Firefox, Test E6 (Demo-Bauplan 322 Abschnitt 6, Vertrag B Abschnitt 5.3): Pack-Zeile und Mias Notiz im Popup, ueber geckodriver/WebDriver.
// Die Uhr stellt der Testhaken `veil-pack-notiz` ({ uhr: ms } in storage.local), Ledger und Einstieg werden gesetzt. Das Popup wird als Tab geoeffnet
// (moz-extension://<uuid>/popup.html), eine zweite Erweiterungsseite (hilfe.html) setzt und liest den Speicher. Muster wie tests/firefox/popup.test.mjs.
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ankerFuerReiter } from '../../entrypoints/options/reiter-daten.ts';
import { FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam.ts';
import { NOTIZ_ABSTELLEN, NOTIZ_NICHT_JETZT, NOTIZ_RUNDE, NOTIZ_WOCHE, NOTIZ_ZEIGEN, PACK_ZEILE_KNOPF, PACK_ZEILE_SATZ } from '../../entrypoints/popup/notiz-texte.ts';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 420 s ueberschritten');
  process.exit(1);
}, 420_000).unref();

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

const TAG = 24 * 60 * 60 * 1000;
const EINSTIEG_ZEIT = new Date(2026, 11, 1, 10, 0).getTime();
const UHR = new Date(2026, 11, 20, 10, 0).getTime();
const LEDGER_SEIT = 1000;
const ortsTag = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const GANZER_TAG = [{ tage: [0, 1, 2, 3, 4, 5, 6], von: 0, bis: 0 }];
const packMit = (freischaltungen) => ({ id: 't', version: '1.0.0', titel: 'T', freischaltungen, bilder: 3, groesse: 1, importiert: 1 });
const SCHLUESSEL = ['pack', 'steigerung', 'einstellungen', 'einstieg', 'ledger', 'packNotiz', 'veil-pack-notiz'];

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
const ANKER_LOOK = `#${ankerFuerReiter('stil')}`; // der Anker, den options.html nach dem Lesen von #schau-<kennung> setzt (schau-anker.ts)
let wache = null; // Erweiterungsseite zum Setzen und Lesen des Speichers
let popup = null; // das gerade offene Popup

async function oeffneSeite(seite) {
  const vorher = await driver.getAllWindowHandles();
  await driver.setContext(firefox.Context.CHROME);
  try {
    await driver.executeScript(
      `const w = Services.wm.getMostRecentWindow('navigator:browser');
       w.gBrowser.selectedTab = w.gBrowser.addTab(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      seite.startsWith('http') ? seite : `moz-extension://${uuid}/${seite}`,
    );
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
  let neu;
  for (let i = 0; i < 100 && !neu; i++) {
    neu = (await driver.getAllWindowHandles()).find((h) => !vorher.includes(h));
    if (!neu) await warte(50);
  }
  if (!neu) throw new Error(`Seite ${seite} nicht geoeffnet`);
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

async function bis(beschreibung, fn, frist = 30_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    try {
      letzter = await fn();
    } catch (fehler) {
      letzter = String(fehler?.name ?? fehler);
      await warte(50);
      continue;
    }
    if (letzter) return letzter;
    await warte(50);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)})`);
}

// Speicher ueber die Wache lesen und schreiben (die Wache ist nie die Seite, die gerade geprueft wird).
const mitWache = async (fn) => {
  let zurueck = null;
  try {
    zurueck = await driver.getWindowHandle();
  } catch {
    // das gewaehlte Fenster ist zu
  }
  await driver.switchTo().window(wache);
  try {
    return await fn();
  } finally {
    // Danach wieder im Fenster, in dem der Aufrufer war (meist das Popup)
    if (zurueck && zurueck !== wache) await driver.switchTo().window(zurueck).catch(() => {});
  }
};
const liesSpeicher = (k) => mitWache(() => imSeitenkontext(`const a = await api.storage.local.get(args[0]); return a[args[0]] ?? null;`, k));
const schreibeSpeicher = (o) => mitWache(() => imSeitenkontext(`await api.storage.local.set(args[0]); return true;`, o));

// Setzt den ganzen Zustand neu (nie Reste eines Tests).
async function lege(l = {}) {
  // Erst das alte Popup schliessen: ein offenes Popup rechnet beim Umstellen (remove, dann set) mit seinen Einstellungen von eben und dem frisch gelesenen
  // Einstieg und Ledger, zeigt dann kurz die Notiz und bucht die Anzeige in den neuen Zustand (Firefox-Lauf 8.12. 05:50: "nie: Calm mode: nichts gebucht" rot).
  await schliesse(popup);
  popup = null;
  const uhr = l.uhr ?? UHR;
  const o = {
    'veil-pack-notiz': { uhr },
    einstellungen: { version: 1, ...(l.einstellungen ?? {}) },
    ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(uhr), heute: {}, gesamt: { zensiert: l.zensiert ?? 140 }, hoechsteStufe: 0 },
  };
  if (l.einstieg !== false) o.einstieg = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: EINSTIEG_ZEIT };
  if (l.pack) o.pack = packMit(l.pack);
  if (l.packNotiz) o.packNotiz = l.packNotiz;
  await mitWache(() => imSeitenkontext(`await api.storage.local.remove(args[0]); await api.storage.local.set(args[1]); return true;`, SCHLUESSEL, o));
}

async function schliesse(h) {
  if (!h) return;
  try {
    if ((await driver.getAllWindowHandles()).includes(h)) {
      await driver.switchTo().window(h);
      await driver.close();
    }
  } catch {
    // schon zu
  }
  await driver.switchTo().window(wache);
}

// Ein frisches Popup (das alte wird geschlossen), gezeichnet, wenn die Statuszeile Text hat.
async function neuesPopup() {
  await schliesse(popup);
  popup = await oeffneSeite('popup.html');
  await bis('Popup gezeichnet', async () => (await driver.findElement(By.css('#status')).getText()).length > 0);
  return popup;
}
// Sichtbare Bedienelemente (Knopf oder Verweis), die das Wort "Mia Pack" tragen: der Weg zum Pack (ein Weg ohne Pack, abgenommene Vorlage).
const wegeZumPack = () =>
  driver.executeScript(
    `return [...document.querySelectorAll('button, a')].filter((e) => /Mia Pack/.test(e.textContent || '') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.id);`,
  );
const text = (css) => driver.findElement(By.css(css)).getText();
const anzahl = async (css) => (await driver.findElements(By.css(css))).length;
const sichtbar = async (css) => {
  const e = await driver.findElements(By.css(css));
  return e.length > 0 && (await e[0].isDisplayed());
};
// Platz gezeichnet: Pack-Zeile oder Notiz steht
const gezeichnet = () => bis('Platz gezeichnet', async () => (await anzahl('#pack-zeile, #pack-notiz')) === 1);
// Mit Pack: der Platz bleibt leer und verborgen (nach Wartezeit, in der ein falscher Platz erschiene)
const leerGeblieben = async () => {
  await warte(700);
  return (await anzahl('#pack-zeile, #pack-notiz')) === 0 && !(await sichtbar('#pack-ort')) && (await driver.executeScript(`return document.getElementById('pack-ort').childElementCount`)) === 0;
};

let code = 0;
try {
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 30_000 });
  const version = (await driver.getCapabilities()).get('browserVersion');
  await installiere(driver, paket);
  wache = await oeffneSeite('hilfe.html');
  console.log(`firefox: Version ${version}`);

  // 1. Die Notiz erscheint mit dem Satz der Runde, in Mias Blase, mit drei Knoepfen; gebucht; derselbe Satz beim erneuten Oeffnen (N6)
  await lege({ zensiert: 140 });
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  pruefe((await driver.findElement(By.css('#pack-notiz')).getAttribute('role')) === 'note', 'Notiz hat role=note');
  pruefe((await text('#pack-notiz p.wer')) === 'Mia', 'Mia als Absender');
  pruefe((await text('#pack-notiz p.stimme')) === NOTIZ_RUNDE(100), `Satz der Runde 100: "${await text('#pack-notiz p.stimme')}"`);
  pruefe((await text('#notiz-zeigen')) === NOTIZ_ZEIGEN && (await text('#notiz-nicht-jetzt')) === NOTIZ_NICHT_JETZT && (await text('#notiz-abstellen')) === NOTIZ_ABSTELLEN, 'drei Knoepfe mit den Texten');
  pruefe((await anzahl('#pack-zeile')) === 0, 'Pack-Zeile entfaellt, solange die Notiz steht');
  pruefe(JSON.stringify(await wegeZumPack()) === '[]', `mit Notiz kein sichtbarer Weg zum Pack (${JSON.stringify(await wegeZumPack())})`);
  const gebucht = await bis('gebucht', async () => (await liesSpeicher('packNotiz'))?.letzteAnzeige === UHR && (await liesSpeicher('packNotiz')));
  pruefe(gebucht.anzeigeTag === ortsTag(UHR) && gebucht.anzeigeZahl === 100 && gebucht.runde === 100 && gebucht.erledigtTag === null && gebucht.aus === false, 'Anzeige gebucht (Tag, Zahl, Runde)');
  console.log(`firefox: Notiz Runde 100 gezeigt und gebucht (letzteAnzeige ${gebucht.letzteAnzeige})`);
  // N6: acht Stunden spaeter, Ledger gewachsen: derselbe Satz, Beginn unveraendert
  await schreibeSpeicher({ ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR), heute: {}, gesamt: { zensiert: 400 }, hoechsteStufe: 0 }, 'veil-pack-notiz': { uhr: UHR + 8 * 60 * 60 * 1000 } });
  await neuesPopup();
  await bis('Notiz wieder', async () => sichtbar('#pack-notiz'));
  pruefe((await text('#pack-notiz p.stimme')) === NOTIZ_RUNDE(100), 'N6: derselbe Satz beim erneuten Oeffnen');
  pruefe((await liesSpeicher('packNotiz')).letzteAnzeige === UHR, 'N6: Beginn der Anzeige bleibt');

  // 2. Gleichwertigkeit, Ziele, Lage von "Mia is on" und "Pause Mia"
  const mass = (css) =>
    driver.executeScript(
      `const el = document.querySelector(arguments[0]); const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
       return { h: r.height, b: r.width, art: el.getAttribute('data-art'), groesse: el.getAttribute('data-groesse'), klasse: el.className,
                schrift: s.fontSize + '|' + s.fontWeight + '|' + s.fontFamily, farbe: s.color, rand: s.borderTopWidth + '|' + s.borderTopColor, grund: s.backgroundColor, ecke: s.borderTopLeftRadius };`,
      css,
    );
  const nicht = await mass('#notiz-nicht-jetzt');
  const aus = await mass('#notiz-abstellen');
  pruefe(Math.abs(aus.h - nicht.h) < 0.5, `gleiche Hoehe (${aus.h} und ${nicht.h})`);
  pruefe(aus.art === 'still' && nicht.art === 'still' && aus.groesse === nicht.groesse && aus.klasse === nicht.klasse, 'gleiche Art, Groesse und Klasse');
  pruefe(aus.schrift === nicht.schrift && aus.farbe === nicht.farbe && aus.rand === nicht.rand && aus.grund === nicht.grund && aus.ecke === nicht.ecke, 'gleiche Schrift, Farbe, Rand, Grund und Ecke');
  pruefe(aus.b >= nicht.b, `Breite von "Don’t remind me again" (${aus.b}) mindestens die von "Not now" (${nicht.b})`);
  pruefe(nicht.h >= 44, `Ziel mindestens 44 hoch (${nicht.h})`);
  pruefe((await driver.findElement(By.css('#notiz-zeigen')).getAttribute('data-art')) === 'umriss', '"Show me" ist umrandet');
  const reihe = await driver.executeScript(`const r = (id) => document.getElementById(id).getBoundingClientRect(); const ids = ['notiz-zeigen', 'notiz-nicht-jetzt', 'notiz-abstellen'];
    return { tops: ids.map((i) => r(i).top), hoehen: ids.map((i) => r(i).height), rechts: r('notiz-abstellen').right, gesamt: Math.ceil(document.body.getBoundingClientRect().height), ort: r('pack-ort').height, breit: document.documentElement.scrollWidth, fenster: window.innerWidth };`);
  // Das Firefox-Fenster ist breiter als ein Popup: die Knoepfe stehen in einer Reihe und das Popup ist knapp
  pruefe(Math.max(...reihe.tops) - Math.min(...reihe.tops) <= 1 && Math.max(...reihe.hoehen) - Math.min(...reihe.hoehen) <= 0.5, `drei Knoepfe in einer Reihe, gleich hoch (${reihe.tops}, ${reihe.hoehen})`);
  console.log(`firefox: Hoehe des Platzes ${reihe.ort}, des ganzen Popups ${reihe.gesamt}, Fenster ${reihe.fenster} breit`);
  const lageMit = await driver.executeScript(`return { zustand: document.getElementById('mia-zustand').getBoundingClientRect().top, pause: document.getElementById('pause').getBoundingClientRect().top }`);
  // Ohne Notiz, aber mit erledigtem Einstieg (sonst stuende der Einstiegs-Hinweis ueber Mia und schoebe alles nach unten)
  await lege({ uhr: EINSTIEG_ZEIT + 3 * TAG });
  await neuesPopup();
  await bis('Pack-Zeile da', async () => sichtbar('#pack-zeile'));
  const lageOhne = await driver.executeScript(`return { zustand: document.getElementById('mia-zustand').getBoundingClientRect().top, pause: document.getElementById('pause').getBoundingClientRect().top }`);
  pruefe(Math.abs(lageMit.zustand - lageOhne.zustand) <= 1 && Math.abs(lageMit.pause - lageOhne.pause) <= 1, `P1: Oberkante Zustand ${lageMit.zustand}/${lageOhne.zustand}, Pause ${lageMit.pause}/${lageOhne.pause} (mit/ohne Notiz)`);
  console.log(`firefox: Not now ${nicht.b}x${nicht.h}, Don't remind me again ${aus.b}x${aus.h}; Oberkante Zustand ${lageMit.zustand}/${lageOhne.zustand}, Pause ${lageMit.pause}/${lageOhne.pause}`);

  // 3. Pack-Zeile: drei Proben, Satz, Knopf; auch in Pause und bei Calm mode; nichts gebucht
  const zeilen = [
    ['Einstieg erst vor wenigen Tagen', { uhr: EINSTIEG_ZEIT + 3 * TAG }],
    ['Pause', { einstellungen: { pause: true } }],
    ['Calm mode', { einstellungen: { ruhig: true } }],
    ['Tight hours ohne faellige Notiz', { einstieg: false, einstellungen: { kontrolle: { zeiten: GANZER_TAG } } }],
  ];
  for (const [name, lage] of zeilen) {
    await lege(lage);
    await neuesPopup();
    await bis(`Pack-Zeile (${name})`, async () => sichtbar('#pack-zeile'));
    pruefe((await anzahl('#pack-notiz')) === 0, `${name}: keine Notiz`);
    pruefe((await anzahl('#pack-zeile .pack-probe svg')) === 3, `${name}: drei Proben`);
    pruefe((await driver.findElement(By.css('#pack-zeile .pack-proben')).getAttribute('aria-hidden')) === 'true', `${name}: Proben aria-hidden`);
    pruefe((await text('#pack-zeile .pack-zeile-satz')) === PACK_ZEILE_SATZ && (await text('#pack-zeile-knopf')) === PACK_ZEILE_KNOPF, `${name}: Satz und Knopf`);
    pruefe((await driver.findElement(By.css('#pack-zeile-knopf')).getAttribute('data-art')) === 'umriss', `${name}: Knopf ist umrandet`);
    pruefe(JSON.stringify(await wegeZumPack()) === '["pack-zeile-knopf"]', `${name}: ohne Pack genau ein Weg zum Pack (${JSON.stringify(await wegeZumPack())})`);
    pruefe((await liesSpeicher('packNotiz')) === null, `${name}: nichts gebucht`);
  }
  // Der Knopf oeffnet options.html#neu
  {
    const vorher = await driver.getAllWindowHandles();
    await driver.switchTo().window(popup);
    await driver.findElement(By.css('#pack-zeile-knopf')).click();
    const neu = await bis('Optionen offen', async () => (await driver.getAllWindowHandles()).find((h) => !vorher.includes(h)));
    await driver.switchTo().window(neu);
    const url = await bis('Adresse', async () => ((await driver.getCurrentUrl()).includes('options.html') ? await driver.getCurrentUrl() : null));
    pruefe(url === `moz-extension://${uuid}/options.html#neu`, `Pack-Zeile oeffnet #neu (${url})`);
    await schliesse(neu);
    popup = null;
  }

  // 4. Nie: Pause, Calm mode, ohne Einstieg, abgestellt; nie mit Pack (auch mit strengen Zeiten)
  const nie = [
    ['Pause', { einstellungen: { pause: true } }],
    ['Calm mode', { einstellungen: { ruhig: true } }],
    ['Einstieg fehlt', { einstieg: false }],
    ['abgestellt', { packNotiz: { version: 1, aus: true } }],
  ];
  for (const [name, lage] of nie) {
    await lege(lage);
    await neuesPopup();
    await bis(`Pack-Zeile (${name})`, async () => sichtbar('#pack-zeile'));
    pruefe((await anzahl('#pack-notiz')) === 0, `nie: ${name}`);
    pruefe(((await liesSpeicher('packNotiz'))?.letzteAnzeige ?? null) === null, `nie: ${name}: nichts gebucht`);
  }
  for (const [name, lage] of [
    ['Pack', { pack: ['stil:mia-patch'] }],
    ['Pack und Tight hours', { pack: ['kontrolle:zeitplan', 'zensur:steigerung'], einstellungen: { kontrolle: { zeiten: GANZER_TAG } } }],
  ]) {
    await lege(lage);
    await neuesPopup();
    await bis('Name gezeigt', async () => (await text('#preset-name')).length > 0);
    pruefe(await leerGeblieben(), `nie: ${name}: der Platz bleibt leer und verborgen`);
    pruefe(((await liesSpeicher('packNotiz'))?.letzteAnzeige ?? null) === null, `nie: ${name}: nichts gebucht`);
  }
  // Das Pack kommt dazu, waehrend die Notiz steht: sie verschwindet
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  await schreibeSpeicher({ pack: packMit(['stil:mia-patch']) });
  await driver.switchTo().window(popup);
  await bis('Platz leer', async () => (await anzahl('#pack-notiz, #pack-zeile')) === 0);
  pruefe(true, 'Pack kommt dazu: Notiz verschwindet');

  // 5. Unlesbarer Stand: die Notiz steht, dann wird das Lesen von packNotiz gestoert und das Popup zeichnet neu: keine Notiz, nichts geschrieben
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  const gestoert = await driver.executeScript(`try { const a = (window.wrappedJSObject && window.wrappedJSObject.browser) || window.browser; const echt = a.storage.local.get.bind(a.storage.local); a.storage.local.get = (k, ...r) => (k === 'packNotiz' ? Promise.reject(new Error('unlesbar')) : echt(k, ...r)); return true; } catch (e) { return String(e); }`);
  if (gestoert === true) {
    const vorStand = JSON.stringify(await liesSpeicher('packNotiz'));
    await schreibeSpeicher({ einstellungen: { version: 1, preset: 'blur' } }); // ein Zeichnen des Popups ausloesen
    await driver.switchTo().window(popup);
    await bis('Pack-Zeile statt Notiz', async () => (await anzahl('#pack-notiz')) === 0 && (await sichtbar('#pack-zeile')));
    pruefe(true, 'Lesefehler des Stands: keine Notiz, die Pack-Zeile steht');
    pruefe(JSON.stringify(await liesSpeicher('packNotiz')) === vorStand, 'Lesefehler: nichts geschrieben');
  } else {
    pruefe(false, `Lesefehler-Override nicht moeglich (${gestoert})`);
  }

  // 6. "Not now": Notiz weg, Pack-Zeile da, am selben Tag nicht wieder; nach einer Woche mit naechster Runde wieder
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  await driver.findElement(By.css('#notiz-nicht-jetzt')).click();
  await bis('Notiz weg', async () => (await anzahl('#pack-notiz')) === 0 && (await sichtbar('#pack-zeile')));
  const nj = await bis('erledigt', async () => ((await liesSpeicher('packNotiz'))?.erledigtTag === ortsTag(UHR) ? await liesSpeicher('packNotiz') : null));
  pruefe(nj.aus === false && nj.letzteAnzeige === UHR, '"Not now": erledigt, nicht abgestellt, Beginn bleibt');
  await driver.switchTo().window(popup);
  pruefe(!(await sichtbar('#fehler')), '"Not now": kein Fehlersatz');
  await neuesPopup();
  await bis('Pack-Zeile', async () => sichtbar('#pack-zeile'));
  pruefe((await anzahl('#pack-notiz')) === 0, '"Not now": am selben Tag keine Notiz beim erneuten Oeffnen');
  await schreibeSpeicher({ 'veil-pack-notiz': { uhr: UHR + 7 * TAG + 60_000 }, ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR + 8 * TAG), heute: {}, gesamt: { zensiert: 350 }, hoechsteStufe: 0 } });
  await neuesPopup();
  await bis('Notiz nach einer Woche', async () => sichtbar('#pack-notiz'));
  pruefe((await text('#pack-notiz p.stimme')) === NOTIZ_RUNDE(300), 'nach einer Woche kommt Runde 300');
  // Wochen-Satz ohne Zahl
  const alt = UHR - 8 * TAG;
  await lege({ zensiert: 140, packNotiz: { version: 1, aus: false, letzteAnzeige: alt, anzeigeTag: ortsTag(alt), erledigtTag: ortsTag(alt), runde: 100, ledgerSeit: LEDGER_SEIT, anzeigeZahl: 100 } });
  await neuesPopup();
  await bis('Wochen-Notiz', async () => sichtbar('#pack-notiz'));
  pruefe((await text('#pack-notiz p.stimme')) === NOTIZ_WOCHE && !/\d/.test(NOTIZ_WOCHE), 'Wochen-Satz ohne Zahl');
  await lege({ zensiert: 1200 });
  await neuesPopup();
  await bis('Notiz 1,000', async () => sichtbar('#pack-notiz'));
  pruefe((await text('#pack-notiz p.stimme')) === NOTIZ_RUNDE(1000) && (await text('#pack-notiz p.stimme')).includes('1,000'), 'Runde 1,000 mit Komma');

  // 7. "Show me": bucht die Antwort und oeffnet options.html#schau-mia-wort (die Seite setzt danach den Anker von Look und startet die Schau)
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  {
    const vorher = await driver.getAllWindowHandles();
    await driver.findElement(By.css('#notiz-zeigen')).click();
    const neu = await bis('Optionen offen', async () => (await driver.getAllWindowHandles()).find((h) => !vorher.includes(h)));
    await driver.switchTo().window(neu);
    // Die Seite ersetzt den Anker beim Lesen durch den von Look (schau-anker.ts): geprueft wird der Endzustand, nicht der Augenblick. Null vom Treiber beim Laden: weiter warten.
    // Welche Karte die Schau zeigt, steht nur im Testhaken der Vorschau (data-veil-vorschau: stil, schau); Adresse und Satz sind fuer alle gesperrten Karten gleich.
    const OPTIONEN_LOOK = `moz-extension://${uuid}/options.html${ANKER_LOOK}`;
    let gelesen = null;
    const stimmt = (r) => !!r && r.url === OPTIONEN_LOOK && r.satz === true && r.stil === 'mia-wort' && r.schau === true;
    await bis('Show me: Look offen und die Schau von mia-wort laeuft', async () => {
      const r = await driver.executeScript(`if (!location.pathname.endsWith('/options.html')) return null; const s = document.querySelector('.vorschau-spalte .v-vorschau-schau'); const t = document.querySelector('.vorschau-spalte [data-veil-vorschau]')?.getAttribute('data-veil-vorschau'); const h = t ? JSON.parse(t) : null; return { url: location.href, satz: s ? !s.hidden : null, stil: h ? h.stil : null, schau: h ? h.schau : null };`);
      if (r) gelesen = r;
      return stimmt(r);
    }).catch(() => {}); // die Frist wirft nicht, die Pruefzeile meldet die letzten Werte
    pruefe(stimmt(gelesen), `"Show me" oeffnet Look und die Schau von mia-wort laeuft (${JSON.stringify(gelesen)})`);
    await schliesse(neu);
    popup = null;
    const sm = await bis('erledigt', async () => ((await liesSpeicher('packNotiz'))?.erledigtTag === ortsTag(UHR) ? await liesSpeicher('packNotiz') : null));
    pruefe(sm.aus === false, '"Show me": erledigt, nicht abgestellt');
  }

  // 8. Speicherfehler: beim Abstellen und bei "Not now" der Fehlersatz, die Notiz ist trotzdem weg
  for (const knopf of ['#notiz-abstellen', '#notiz-nicht-jetzt']) {
    await lege({});
    await neuesPopup();
    await bis('Notiz da', async () => sichtbar('#pack-notiz'));
    await bis('gebucht', async () => (await liesSpeicher('packNotiz'))?.letzteAnzeige === UHR);
    await driver.switchTo().window(popup);
    const u = await driver.executeScript(`try { const a = (window.wrappedJSObject && window.wrappedJSObject.browser) || window.browser; a.storage.local.set = () => Promise.reject(new Error('kaputt')); return true; } catch (e) { return String(e); }`);
    if (u !== true) {
      pruefe(false, `Speicher-Override nicht moeglich (${u})`);
      continue;
    }
    await driver.findElement(By.css(knopf)).click();
    await bis('Fehlersatz', async () => (await text('#fehler')) === FEHLER_SPEICHERN);
    pruefe((await anzahl('#pack-notiz')) === 0 && (await sichtbar('#pack-zeile')), `${knopf}: Fehlersatz, Notiz weg, Pack-Zeile da`);
    if (knopf === '#notiz-abstellen') pruefe((await liesSpeicher('packNotiz')).aus === false, 'Abstellen: nichts gespeichert');
  }

  // 9. "Don’t remind me again" haelt nach Neustart
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  await driver.findElement(By.css('#notiz-abstellen')).click();
  await bis('Notiz weg', async () => (await anzahl('#pack-notiz')) === 0 && (await sichtbar('#pack-zeile')));
  await bis('aus gespeichert', async () => (await liesSpeicher('packNotiz'))?.aus === true);
  for (const nach of [8 * TAG, 40 * TAG]) {
    await schreibeSpeicher({ 'veil-pack-notiz': { uhr: UHR + nach }, ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR + nach), heute: {}, gesamt: { zensiert: 20000 }, hoechsteStufe: 0 } });
    await neuesPopup();
    await bis('Pack-Zeile', async () => sichtbar('#pack-zeile'));
    pruefe((await anzahl('#pack-notiz')) === 0 && (await liesSpeicher('packNotiz')).aus === true, `Abstellen haelt nach ${nach / TAG} Tagen (aus bleibt true)`);
  }

  // 10. Seiten-DOM einer Fixture ohne Notiz-Text (N7), waehrend die Notiz faellig ist
  await lege({});
  await neuesPopup();
  await bis('Notiz da', async () => sichtbar('#pack-notiz'));
  const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47533);
  const web = createServer((_, antwort) => antwort.end('<!doctype html><title>t</title><p>hi</p>')).listen(port, '127.0.0.1');
  try {
    const seite = await oeffneSeite(`http://127.0.0.1:${port}/`);
    await warte(1000); // Zeit genug fuer Content-Scripts
    const alles = await driver.executeScript(`
      const texte = []; const ids = [];
      const geh = (w) => { const t = document.createTreeWalker(w, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        for (let n = t.currentNode; n; n = t.nextNode()) { if (n.nodeType === 3) texte.push(n.textContent || ''); else { if (n.id) ids.push(n.id); if (n.shadowRoot) geh(n.shadowRoot); } } };
      geh(document); return { text: texte.join('\\n'), ids };`);
    for (const s of [NOTIZ_RUNDE(100), 'pictures I covered', NOTIZ_ZEIGEN, NOTIZ_NICHT_JETZT, NOTIZ_ABSTELLEN, PACK_ZEILE_SATZ, PACK_ZEILE_KNOPF, 'Mia Pack']) {
      pruefe(!alles.text.includes(s), `N7: Seiten-DOM nennt "${s}"`);
    }
    pruefe(!['pack-notiz', 'pack-zeile', 'pack-ort', 'notiz-zeigen', 'notiz-abstellen', 'notiz-nicht-jetzt'].some((k) => alles.ids.includes(k)), 'N7: keine Kennung der Notiz im Seiten-DOM');
    console.log(`firefox: Seiten-DOM ohne Notiz-Text (${alles.text.length} Zeichen Text, ${alles.ids.length} Kennungen gelesen)`);
    await schliesse(seite);
  } finally {
    web.close();
  }
  await schliesse(popup);
  popup = null;
  await mitWache(() => imSeitenkontext(`await api.storage.local.remove(args[0]); return true;`, SCHLUESSEL)).catch(() => {});
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
}
console.log(`firefox: popup-notiz.test ${ok} gruen, ${rot} rot`);
process.exit(code || (rot > 0 ? 1 : 0));
