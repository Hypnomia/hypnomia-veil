// Firefox-Test der laufenden Video-Nachpruefung ueber geckodriver/WebDriver (PHASE-2-BAUPLAN 10.1, Punkt 9). Gleiche Faelle wie
// tests/chromium/video.spec.ts. Die Fixture video-lauf.html nimmt zur Laufzeit ein Video auf: neutral 0 bis 3 s, Testbild (Satz nsfw)
// 3 bis 6 s, neutral 6 bis 10 s, als blob: mit loop. Firefox ab 132 taktet ueber requestVideoFrameCallback, Firefox 128 ueber timeupdate.
// Einstellungen setzt die Seite ueber das CustomEvent `veil-test` (nur auf 127.0.0.1).
import { Builder } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';

// Globaler Waechter: haengt irgendetwas, endet der Lauf nach 400 Sekunden mit Fehler.
setTimeout(() => {
  console.error('firefox: Zeitlimit von 400 s ueberschritten');
  process.exit(1);
}, 400_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const portFremd = port + 2;
const basis = `http://127.0.0.1:${port}`;
// Testbild, das der Erkenner mit den Standard-Zonen sicher trifft (belegt durch die Positivkontrolle unten).
const BILD = 'IMG_0260.jpg';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';

const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:test:firefox)`);
  process.exit(1);
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehlerListe = [];
let driver;
const server = [];
let letzterStatus = null;

async function bis(beschreibung, fn, frist = 30_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(100);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)}, Status ${JSON.stringify(letzterStatus)})`);
}

const status = async () => {
  const roh = await driver.executeScript('return document.documentElement.dataset.veilStatus ?? null');
  letzterStatus = roh ? JSON.parse(roh) : null;
  return letzterStatus;
};
const pruefungen = async () => (await status())?.videoPruefungen ?? 0;
const urteil = (id) => driver.executeScript("const e = document.getElementById(arguments[0]); return e ? (e.getAttribute('data-veil') ?? '') : ''", id);
const wechsel = (id) => driver.executeScript('return window.__wechsel.filter((w) => w.id === arguments[0])', id);
const attribut = (name) => driver.executeScript('return document.documentElement.getAttribute(arguments[0])', name);

async function setze(einstellungen) {
  await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify({ einstellungen }));
}

// Auswertung der Urteilsfolge eines Videos: Abstand jeder Freigabe zum vorigen Wechsel (Verdecken ist nie gebremst) und zwischen zwei Freigaben.
function freigabeAbstaende(eintraege) {
  const liste = eintraege.filter((w) => w.v !== null);
  let nachWechsel = Infinity;
  let zwischenFreigaben = Infinity;
  let letzteFreigabe = null;
  for (let i = 0; i < liste.length; i++) {
    if (liste[i].v !== 'frei') continue;
    if (i > 0) nachWechsel = Math.min(nachWechsel, liste[i].t - liste[i - 1].t);
    if (letzteFreigabe !== null) zwischenFreigaben = Math.min(zwischenFreigaben, liste[i].t - letzteFreigabe);
    letzteFreigabe = liste[i].t;
  }
  return { nachWechsel, zwischenFreigaben };
}

async function oeffne(modus = '') {
  await driver.get(`${basis}/video-lauf.html?bild=${encodeURIComponent(BILD)}${modus ? `&modus=${modus}` : ''}`);
  await bis('Film bereit', () => driver.executeScript('return document.documentElement.dataset.filmBereit ?? null'), 40_000);
  // Diese Faelle pruefen das Verhalten "ganzes Video" (Blur, Hysterese, Takt); die Zonen-Leinwand hat eigene Faelle (video-zonen.test.mjs).
  await setze({ video: 'ganz' });
}

const neuesVideo = (opt) => driver.executeScript('window.neuesVideo(arguments[0])', opt);

async function waechterOk() {
  const [blitz, unsichtbar, wer] = await driver.executeScript('return [window.__aufblitzen, window.__unsichtbar, window.__wer]');
  if (blitz !== 0 || unsichtbar !== 0) throw new Error(`Waechter: ${blitz} Aufblitzen, ${unsichtbar} unsichtbar ${JSON.stringify(wer)}`);
}

function pruefe(bedingung, text) {
  if (!bedingung) throw new Error(text);
}

async function test(name, fn) {
  if (process.env.VEIL_NUR && !name.startsWith(process.env.VEIL_NUR)) return; // zum Eingrenzen: nur Faelle, deren Name so beginnt
  const t0 = Date.now();
  try {
    await fn();
    console.log(`firefox: OK     ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    console.error(`firefox: FEHLER ${name}:`, fehler?.message ?? fehler);
    fehlerListe.push(name);
  }
}

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(portFremd));

  const liste = (await (await fetch(`${basis}/api/testbilder?satz=nsfw`)).json()).bilder;
  const bilderDa = liste.includes(BILD);
  if (!bilderDa && !OHNE_TESTBILDER) throw new Error(`Testbild ${BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
  if (!bilderDa) {
    console.log('firefox: AUSNAHME VEIL_OHNE_TESTBILDER=1: Video-Tests uebersprungen');
    process.exit(0);
  }

  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(treiberDienst()).build();
  await driver.manage().setTimeouts({ pageLoad: 20_000, script: 20_000 });
  const version = (await driver.getCapabilities()).get('browserVersion');
  console.log(`firefox: Version ${version}`);
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));

  let verlaufA = [];
  let rateA = 0;

  await test('Positivkontrolle: dasselbe Testbild als img wird zensiert', async () => {
    await driver.get(`${basis}/video-lauf.html?bild=${encodeURIComponent(BILD)}`);
    await driver.executeScript(
      "const i = document.createElement('img'); i.id = 'kontrolle'; i.style.width = '240px'; i.src = '/testbild/nsfw/' + encodeURIComponent(arguments[0]); document.getElementById('platz').appendChild(i);",
      BILD,
    );
    await bis('Testbild zensiert', async () => (await urteil('kontrolle')) === 'zensiert', 30_000);
  });

  await test('a) beginnt frei, wird im Treffer-Abschnitt verdeckt (spaetestens 1,5 s nach dessen Beginn) und danach wieder frei', async () => {
    await oeffne();
    const taktart = await driver.executeScript("return 'requestVideoFrameCallback' in HTMLVideoElement.prototype ? 'requestVideoFrameCallback' : 'timeupdate'");
    console.log(`firefox: Takt ueber ${taktart}`);
    await neuesVideo({ id: 'v1', autoplay: true });
    await bis(
      'frei, verdeckt, frei',
      async () => (await wechsel('v1')).filter((w) => w.v !== null).slice(0, 3).map((w) => w.v).join(',') === 'frei,verdeckt,frei',
      45_000,
    );
    const p0 = await pruefungen();
    const t0 = Date.now();
    await warte(10_000);
    rateA = ((await pruefungen()) - p0) / ((Date.now() - t0) / 1000);
    verlaufA = await wechsel('v1');
    const erstes = verlaufA.filter((w) => w.v !== null);
    const bisVerdeckt = erstes[1].ct - 3;
    console.log(`firefox: Zeit bis verdeckt ${bisVerdeckt.toFixed(2)} s nach Beginn des Treffer-Abschnitts (Abspielposition ${erstes[1].ct.toFixed(2)} s), wieder frei bei ${erstes[2].ct.toFixed(2)} s`);
    pruefe(erstes[1].ct >= 2.9, `verdeckt schon bei ${erstes[1].ct}`);
    pruefe(bisVerdeckt <= 1.5, `verdeckt erst ${bisVerdeckt.toFixed(2)} s nach Beginn des Treffer-Abschnitts`);
    await waechterOk();
  });

  await test('b) Freigaben desselben Videos nie unter 1000 ms nach dem vorigen Wechsel', async () => {
    const e = verlaufA.filter((w) => w.v !== null);
    pruefe(e.length >= 3, `nur ${e.length} Urteile`);
    const { nachWechsel } = freigabeAbstaende(verlaufA);
    console.log(`firefox: ${e.length - 1} Wechsel, kleinster Abstand einer Freigabe zum vorigen Wechsel ${nachWechsel.toFixed(0)} ms`);
    pruefe(nachWechsel >= 1000, `Abstand ${nachWechsel} ms`);
  });

  await test('c) Pruefungen je Sekunde und Video im Mittel ueber 10 s hoechstens 1,1', async () => {
    console.log(`firefox: ${rateA.toFixed(2)} Pruefungen je Sekunde bei einem Video`);
    pruefe(rateA > 0.5, `Rate ${rateA}`);
    pruefe(rateA <= 1.1, `Rate ${rateA}`);
  });

  // Firefox springt in einer Aufnahme ohne Suchindex nicht bildgenau (jeder Sprung landet auf demselben neutralen Bild): der Sprung auf den
  // Treffer-Abschnitt ist dort nicht pruefbar (Chromium prueft ihn). Hier: ein pausiertes Video wird durch drei Spruenge mit sauberem Bild
  // (jeder loest eine Sofortpruefung aus) nach der Hysterese wieder frei, und im Stand gibt es sonst keine Pruefungen.
  // E3c (Pause nach Regel S2, Regel K): ein verdecktes, pausiertes Video prueft sein Standbild (hoechstens eine Pruefung je Sekunde) und bekommt nach drei sauberen Pruefungen DESSELBEN
  // Standbilds eine Kopie; das Video selbst wird in der Pause nie frei, in allen Browsern (V3, auch ohne requestVideoFrameCallback, Firefox 128). Jeder Sprung beginnt ein neues
  // Standbild: drei Spruenge mit je einer sauberen Pruefung geben keine Kopie und nie frei. Alter Soll: "im Stand keine Pruefungen, drei saubere Spruenge geben frei".
  await test('d) pausiertes Video: im Stand die Pruefungen des Standbilds und seine Kopie, nie frei; jeder Sprung (seeked) loest eine Pruefung aus und beginnt ein neues Standbild', async () => {
    await oeffne();
    await neuesVideo({ id: 'p1' });
    await bis('frei', async () => (await urteil('p1')) === 'frei', 30_000);
    await bis('verdeckt im Treffer-Abschnitt', async () => (await urteil('p1')) === 'verdeckt', 20_000);
    await driver.executeScript("document.getElementById('p1').pause()");
    await warte(500);
    const p0 = await pruefungen();
    await warte(3500);
    // Hoechstens die eine Pruefung des Standbilds (ein Treffer beendet sie).
    pruefe((await pruefungen()) <= p0 + 1, `Pruefungen im Stand (${p0} auf ${await pruefungen()})`);
    const kopie = () => driver.executeScript("return document.getElementById('p1').getAttribute('data-veil-video-standbild')");
    let letzte = await pruefungen();
    // Ziele nahe dem Anfang: dort liegt das erste Schluesselbild (neutral). Wohin Firefox bei anderen Zielen springt, haengt von der
    // Aufnahme ab (ohne Suchindex landet es auf irgendeinem Schluesselbild, auch im Treffer-Abschnitt): die Landestelle wird darum geprueft.
    const ziele = [0.5, 0.4, 0.3];
    for (let i = 0; i < 3; i++) {
      const rot = await driver.executeAsyncScript(
        "const fertig = arguments[arguments.length - 1]; const v = document.getElementById('p1'); v.addEventListener('seeked', () => fertig(window.kennfeldRot(v)), { once: true }); v.currentTime = arguments[0];",
        ziele[i],
      );
      pruefe(rot === false, `Sprung ${i + 1} landete im Treffer-Abschnitt (Landestelle rot)`);
      await bis(`Pruefung nach Sprung ${i + 1}`, async () => (await pruefungen()) > letzte, 5000);
      letzte = await pruefungen();
      await warte(600); // weniger als der Takt von einer Sekunde: das neue Standbild hat erst eine saubere Pruefung
      pruefe((await urteil('p1')) === 'verdeckt', `nach ${i + 1} sauberer Pruefung schon ${await urteil('p1')}`);
      pruefe((await kopie()) === null, `nach Sprung ${i + 1} steht schon eine Kopie`);
    }
    const t0 = Date.now();
    await bis('Kopie nach drei sauberen Pruefungen desselben Standbilds', async () => (await kopie()) === 'kopie', 10_000);
    console.log(`firefox: drei Spruenge im Stand, dann Kopie nach ${Date.now() - t0} ms`);
    pruefe((await urteil('p1')) === 'verdeckt', 'mit der Kopie ist das Urteil nicht mehr verdeckt (das Video wird nie frei)');
    const p2 = await pruefungen();
    await warte(2500);
    pruefe((await pruefungen()) === p2, 'Pruefungen im Stand nach der Kopie');
  });

  // Firefox springt in einer Aufnahme ohne Suchindex nur auf ein Schluesselbild, in dieser Aufnahme auf das erste. Darum liegt der Treffer in der
  // Fixture-Variante "zuerst" am Anfang (0 bis 1,5 s): der Sprung landet auf einem Bild des Treffer-Abschnitts (das rote Kennfeld belegt es).
  await test('d3) Sprung im Stand auf ein Bild des Treffer-Abschnitts verdeckt ein freies Video', async () => {
    await oeffne('zuerst');
    await neuesVideo({ id: 'z1' });
    await bis('verdeckt (Treffer am Anfang)', async () => (await urteil('z1')) === 'verdeckt', 30_000);
    await bis('frei (neutraler Abschnitt)', async () => (await urteil('z1')) === 'frei', 20_000);
    await driver.executeScript("document.getElementById('z1').pause()");
    await warte(600);
    const t0 = Date.now();
    const rot = await driver.executeAsyncScript(
      "const fertig = arguments[arguments.length - 1]; const v = document.getElementById('z1'); v.addEventListener('seeked', () => fertig(window.kennfeldRot(v)), { once: true }); v.currentTime = 0.5;",
    );
    pruefe(rot === true, 'Landestelle zeigt nicht das Kennfeld des Treffer-Abschnitts');
    await bis('verdeckt nach dem Sprung', async () => (await urteil('z1')) === 'verdeckt', 10_000);
    console.log(`firefox: Sprung auf den Treffer, verdeckt nach ${Date.now() - t0} ms`);
  });

  await test('e) unsichtbar gescrolltes Video: keine Pruefungen; beim Zurueckscrollen geht es weiter', async () => {
    await oeffne();
    await neuesVideo({ id: 's1' });
    await bis('frei', async () => (await urteil('s1')) === 'frei', 30_000);
    await driver.executeScript('window.scrollTo(0, 2800)');
    await warte(1500);
    const p0 = await pruefungen();
    await warte(3500);
    const p1 = await pruefungen();
    console.log(`firefox: unsichtbar, Pruefungen in 3,5 s: ${p1 - p0} (sichtbar waeren etwa 3)`);
    pruefe(p1 === p0, `${p1 - p0} Pruefungen bei unsichtbarem Video`);
    await driver.executeScript('window.scrollTo(0, 0)');
    await bis('Pruefungen gehen weiter', async () => (await pruefungen()) - p1 >= 1, 8000);
  });

  await test('e2) Video weit ausserhalb des Sichtbereichs: nach dem ersten Urteil keine Pruefungen', async () => {
    await oeffne();
    await neuesVideo({ id: 'weit', unten: true });
    await bis('Urteil', async () => /^(frei|verdeckt)$/.test(await urteil('weit')), 30_000);
    await warte(500);
    const p0 = await pruefungen();
    await warte(4000);
    pruefe((await pruefungen()) === p0, 'Pruefungen bei weit entferntem Video');
  });

  await test('f) Autoplay-Video, dessen Quelle 1,5 s nach load kommt: nie verdeckt vor dem ersten Urteil frei', async () => {
    await oeffne('spaet');
    pruefe((await driver.executeScript('return document.documentElement.dataset.filmQuelle')) === 'speicher', 'Film nicht aus dem Speicher');
    await bis('Quelle gesetzt', () => driver.executeScript('return document.documentElement.dataset.spaetQuelle ?? null'), 10_000);
    const abstand = await driver.executeScript('return Number(document.documentElement.dataset.spaetQuelle) - window.__load');
    pruefe(abstand > 1400, `Quelle nur ${abstand} ms nach load`);
    await bis('frei', async () => (await urteil('spaet')) === 'frei', 20_000);
    const folge = (await wechsel('spaet')).map((w) => w.v);
    console.log(`firefox: Quelle ${abstand.toFixed(0)} ms nach load, Urteilsfolge ${JSON.stringify(folge)}`);
    pruefe(folge[0] === 'frei', `erstes Urteil ${folge[0]}`);
    await waechterOk();
  });

  await test('g) Pause der Erweiterung stoppt den Takt, Pause aus nimmt ihn wieder auf', async () => {
    await oeffne();
    await neuesVideo({ id: 'g1' });
    await bis('frei', async () => (await urteil('g1')) === 'frei', 30_000);
    await setze({ video: 'ganz', pause: true });
    await bis('Pause gilt', async () => (await attribut('data-veil-seite')) === 'aus', 5000);
    await warte(500);
    const p0 = await pruefungen();
    await warte(3500);
    pruefe((await pruefungen()) === p0, 'Pruefungen waehrend der Pause');
    pruefe((await driver.executeScript("return document.getElementById('g1').hasAttribute('data-veil')")) === false, 'data-veil nach Pause');
    await setze({ video: 'ganz', pause: false });
    await bis('Urteil nach Pause', async () => /^(frei|verdeckt)$/.test(await urteil('g1')), 30_000);
    await bis('Takt laeuft wieder', async () => (await pruefungen()) - p0 >= 3, 10_000);
  });

  await test('h) acht Videos gleichzeitig: in jedem Fenster von 1000 ms hoechstens vier Nachpruefungen, im Mittel nahe vier', async () => {
    await oeffne();
    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']) await neuesVideo({ id });
    await warte(14_000);
    // Beginn jeder Pruefung mit Art, vom Content-Script selbst gestempelt (die letzten 64). Erst-Pruefungen zaehlen im Budget mit, warten aber
    // nicht darauf: gemessen werden nur die Nachpruefungen (Art takt).
    const alle = (await status()).videoZeiten;
    pruefe(alle.filter((z) => z.art === 'erst').length >= 8, 'weniger als acht Erst-Pruefungen');
    const nach = alle.filter((z) => z.art === 'takt').map((z) => z.t);
    pruefe(nach.length > 30, `nur ${nach.length} Nachpruefungen`);
    let spitze = 0;
    for (let i = 0; i < nach.length; i++) {
      let n = 0;
      for (let j = i; j < nach.length && nach[j] - nach[i] < 1000; j++) n++;
      spitze = Math.max(spitze, n);
    }
    const rate = (nach.length - 1) / ((nach[nach.length - 1] - nach[0]) / 1000);
    console.log(`firefox: acht Videos, ${nach.length} Nachpruefungen, ${rate.toFixed(2)} je Sekunde, groesste Zahl in einem Fenster von 1000 ms ${spitze}`);
    pruefe(spitze <= 4, `${spitze} Pruefungen in einem Fenster`);
    pruefe(rate >= 3.2, `nur ${rate.toFixed(2)} Pruefungen je Sekunde`);
  });

  await test('i) Quellenwechsel: Urteil verworfen, wieder verdeckt (unsichtbar), neu geprueft, Freigabe fruehestens 1000 ms nach dem Verbergen', async () => {
    await oeffne();
    await neuesVideo({ id: 'q1' });
    await bis('frei', async () => (await urteil('q1')) === 'frei', 30_000);
    await driver.executeScript("document.getElementById('q1').src = window.neueQuelle()");
    await bis('frei, entfernt, frei', async () => (await wechsel('q1')).slice(0, 3).map((w) => w.v).join(',') === 'frei,,frei', 20_000);
    const e = await wechsel('q1');
    const abstand = e[2].t - e[1].t;
    console.log(`firefox: Quellenwechsel, Freigabe ${abstand.toFixed(0)} ms nach dem Verbergen`);
    // Firefox rundet die Zeitstempel der Seite auf ganze Millisekunden (wie in j), darum 1 ms Spielraum: die Sperre im Code bleibt 1000 ms
    // (VIDEO_WECHSEL_MIN_MS). Gemessen in 16 Laeufen der Session 21: dreimal genau 1000 ms, im Hook-Lauf 13 einmal 999 ms.
    pruefe(abstand >= 999, `Freigabe schon ${abstand} ms nach dem Verbergen`);
    await waechterOk();
  });

  await test('j) schnelle Quellenwechsel: nie zwei Freigaben desselben Videos unter 1000 ms, nie zwei Freigaben im Dokument unter 334 ms', async () => {
    await oeffne();
    const ids = ['r1', 'r2', 'r3'];
    for (const id of ids) await neuesVideo({ id });
    for (const id of ids) await bis(`${id} frei`, async () => (await urteil(id)) === 'frei', 30_000);
    const wechsleAlle = () =>
      driver.executeScript('for (const id of arguments[0]) document.getElementById(id).src = window.neueQuelle()', ids);
    // Erst mehrmals je Sekunde (die Freigabe verhungert, das Verbergen bleibt sofort), dann etwa im Sekundentakt (Freigaben kommen durch).
    for (let i = 0; i < 12; i++) {
      await wechsleAlle();
      await warte(300);
    }
    for (let i = 0; i < 6; i++) {
      await wechsleAlle();
      await warte(1150);
    }
    for (const id of ids) await bis(`${id} frei am Ende`, async () => (await urteil(id)) === 'frei', 30_000);
    let kleinsterJeVideo = Infinity;
    let freigaben = [];
    for (const id of ids) {
      const verlauf = await wechsel(id);
      const frei = verlauf.filter((w) => w.v === 'frei').map((w) => w.t);
      freigaben = freigaben.concat(frei);
      for (let i = 1; i < frei.length; i++) kleinsterJeVideo = Math.min(kleinsterJeVideo, frei[i] - frei[i - 1]);
      const { nachWechsel } = freigabeAbstaende(verlauf);
      pruefe(nachWechsel >= 1000, `${id}: Freigabe nur ${nachWechsel} ms nach dem vorigen Wechsel`);
    }
    freigaben.sort((a, b) => a - b);
    let kleinsterImDokument = Infinity;
    for (let i = 1; i < freigaben.length; i++) kleinsterImDokument = Math.min(kleinsterImDokument, freigaben[i] - freigaben[i - 1]);
    console.log(`firefox: ${freigaben.length} Freigaben bei schnellen Quellenwechseln, kleinster Abstand je Video ${kleinsterJeVideo.toFixed(0)} ms, im Dokument ${kleinsterImDokument.toFixed(0)} ms`);
    pruefe(freigaben.length >= 6, `nur ${freigaben.length} Freigaben`);
    pruefe(kleinsterJeVideo >= 1000, `je Video ${kleinsterJeVideo} ms`);
    // Firefox rundet die Zeitstempel der Seite auf ganze Millisekunden, darum 1 ms Spielraum: die Sperre im Code ist 334 ms, die Grenze
    // (hoechstens 3 Wechsel je Sekunde) verlangt 333,3 ms. Im Gesamtlauf Session 8 einmal 333 ms gemessen, einzeln zweimal 334 ms.
    pruefe(kleinsterImDokument >= 333, `im Dokument ${kleinsterImDokument} ms`);
    await waechterOk();
  });
  const setzeTest = (detail) => driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify(detail));

  // Firefox springt in dieser Aufnahme nur auf ein neutrales Schluesselbild: der Sprung kann den Treffer nicht erreichen. Belegt wird darum, dass die
  // erste Pruefung wiederholt wird (zwei Erst-Pruefungen), in Chromium zusaetzlich, dass das Video nie frei war und am Ende verdeckt ist.
  await test('k) Sprung waehrend der ersten Pruefung: ein "sauber" von vor dem Sprung wird verworfen, das Video bleibt verborgen und wird neu geprueft', async () => {
    await oeffne();
    await neuesVideo({ id: 'k1', abspielen: false, springe: 4 });
    await bis('Urteil', async () => /^(frei|verdeckt)$/.test(await urteil('k1')), 30_000);
    await warte(1500);
    const folge = (await wechsel('k1')).map((w) => w.v);
    const erst = (await status()).videoZeiten.filter((z) => z.art === 'erst').length;
    console.log(`firefox: Sprung waehrend der ersten Pruefung, Urteilsfolge ${JSON.stringify(folge)}, ${erst} Erst-Pruefungen`);
    pruefe(erst >= 2, `nur ${erst} Erst-Pruefung`);
  });

  await test('l) Entfernen waehrend einer wartenden Erst-Freigabe: beim Wiedereinhaengen wird das Video neu bewertet', async () => {
    await oeffne();
    await neuesVideo({ id: 'e1' });
    await bis('frei', async () => (await urteil('e1')) === 'frei', 30_000);
    await driver.executeScript("document.getElementById('e1').src = window.neueQuelle()");
    await warte(450);
    await driver.executeScript("window.__knoten = document.getElementById('e1'); window.__knoten.remove()");
    await warte(1500);
    await driver.executeScript("document.getElementById('platz').appendChild(window.__knoten)");
    await bis('frei nach dem Wiedereinhaengen', async () => (await urteil('e1')) === 'frei', 15_000);
  });

  await test('m) Pause der Erweiterung, waehrend die Erst-Pruefung auf eine offene Pruefung wartet: danach keine weitere Pruefung', async () => {
    await oeffne();
    await neuesVideo({ id: 'w1' });
    await bis('frei', async () => (await urteil('w1')) === 'frei', 30_000);
    await setzeTest({ videoVerzoegerungMs: 6000 });
    const p0 = await pruefungen();
    await bis('haengende Nachpruefung gestartet', async () => (await pruefungen()) > p0, 5000);
    await driver.executeScript("document.getElementById('w1').src = window.neueQuelle()");
    await warte(300);
    await setze({ video: 'ganz', pause: true });
    await bis('Pause gilt', async () => (await attribut('data-veil-seite')) === 'aus', 5000);
    const p1 = await pruefungen();
    await warte(4000);
    pruefe((await pruefungen()) === p1, 'Pruefung nach der Pause');
    await setze({ video: 'ganz', pause: false }); // die Einstellungen bleiben im Browser stehen: fuer die folgenden Faelle zuruecknehmen
    await bis('Pause aus', async () => (await attribut('data-veil-seite')) === null, 5000);
  });

  await test('n) haengender Erkenner: eine Nachpruefung ueber 2 Taktzeiten verdeckt das Video, ohne zweite Anfrage', async () => {
    await oeffne();
    await neuesVideo({ id: 'h1' });
    await bis('frei', async () => (await urteil('h1')) === 'frei', 30_000);
    await setzeTest({ videoVerzoegerungMs: 6000 });
    const p0 = await pruefungen();
    await bis('haengende Nachpruefung gestartet', async () => (await pruefungen()) > p0, 5000);
    const start = (await status()).videoZeiten.filter((z) => z.art === 'takt').pop().t;
    await bis('verdeckt', async () => (await urteil('h1')) === 'verdeckt', 5000);
    const verdeckt = (await wechsel('h1')).filter((w) => w.v === 'verdeckt')[0].t;
    console.log(`firefox: haengende Antwort, verdeckt ${(verdeckt - start).toFixed(0)} ms nach Beginn der Pruefung`);
    pruefe(verdeckt - start >= 1900 && verdeckt - start <= 3000, `verdeckt nach ${verdeckt - start} ms`);
    const p1 = await pruefungen();
    await warte(2500);
    pruefe((await pruefungen()) === p1, 'zweite Anfrage waehrend die erste offen ist');
  });

  await test('o) Wiedereinhaengen mit anderer Quelle: Urteil verworfen, Video neu bewertet', async () => {
    await oeffne();
    await neuesVideo({ id: 'a1' });
    await bis('frei', async () => (await urteil('a1')) === 'frei', 30_000);
    await driver.executeScript("const v = document.getElementById('a1'); window.__knoten = v; v.remove(); v.src = window.neueQuelle()");
    await warte(1500);
    await driver.executeScript("document.getElementById('platz').appendChild(window.__knoten)");
    await bis('frei, entfernt, frei', async () => (await wechsel('a1')).slice(0, 3).map((w) => w.v).join(',') === 'frei,,frei', 20_000);
  });

  await test('p) vorlaeufig verdecktes Video: das echte Urteil "verdeckt" ist kein Wechsel', async () => {
    await oeffne('zuerst');
    await neuesVideo({ id: 'vl', abspielen: false, preload: 'none' });
    await bis('vorlaeufig verdeckt', async () => (await urteil('vl')) === 'verdeckt', 15_000);
    await bis('ein Wechsel', async () => (await status())?.videoWechsel === 1, 3000);
    await driver.executeScript("document.getElementById('vl').play().catch(() => {})");
    await bis('geprueft', async () => (await pruefungen()) >= 1, 15_000);
    await warte(2500);
    pruefe((await urteil('vl')) === 'verdeckt', 'nicht mehr verdeckt');
    pruefe((await status()).videoWechsel === 1, `videoWechsel ${(await status()).videoWechsel}`);
  });

  // ---------- Regel PS: Pruefung beim Anhalten eines freien Videos (Namen beginnen mit "ps", VEIL_NUR=ps faehrt nur sie) ----------
  // Sinngemaess wie tests/chromium/video-pause.spec.ts. Kein Seek ausser den vier Spruengen im Stand von ps-v (egal, wohin Firefox springt: jede Landung loest ein seeked und eine
  // Sofortpruefung aus). Einen Pixelbeleg gibt es hier nicht: diese Datei hat kein Schaerfemass (Belegt wird ueber das Urteil im Stand und die Zaehler).
  // Volles Trefferbild ab 3,5 s (Ende der Blende); currentTime liegt nach pause() bis rund 0,07 s Medienzeit unter der Medienzeit des angehaltenen Bilds, Schwelle 3,8 laesst 0,3 s Spiel.
  const SCHWELLE_HALT = 3.8;
  const UNTERGRENZE_HALT = 3.5;
  const jetzt = () => driver.executeScript('return performance.now()');
  const zeiten = async () => (await status())?.videoZeiten ?? [];
  const ereignisse = (id) => driver.executeScript('return window.__ereignisse.filter((e) => e.id === arguments[0])', id);
  const steheFrei = async (id, opt = {}) => {
    await neuesVideo({ id, abspielen: false, ...opt });
    await bis(`frei ${id}`, async () => (await urteil(id)) === 'frei', 30_000);
  };
  const ruheSeitStart = async (ms) =>
    bis(`letzter Start mindestens ${ms} ms her`, async () => {
      const z = await zeiten();
      return z.length === 0 || (await jetzt()) - z[z.length - 1].t >= ms;
    }, 20_000);
  const haltAn = (o) =>
    driver.executeAsyncScript(
      `const o = arguments[0]; const fertig = arguments[arguments.length - 1];
       const v = document.getElementById(o.id); v.playbackRate = o.rate;
       window.spieleBis(v, o.schwelle).then((a) => {
         (o.sprung || []).forEach((s, i) => { document.getElementById(s).currentTime = 1 + i * 0.3; });
         document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 0 }) }));
         fertig({ ct: v.currentTime, t: a.t, paused: v.paused, ended: v.ended });
       });`,
      o,
    );
  const pruefeAufbau = async (id, p0, a, was) => {
    pruefe(a.paused, `${was}: Video steht nicht`);
    pruefe((await urteil(id)) === 'frei', `${was}: Urteil beim Anhalten nicht frei`);
    pruefe(a.ct >= UNTERGRENZE_HALT && a.ct <= 5.5, `${was}: Zeit beim Anhalten ${a.ct}`);
    const n = (await pruefungen()) - p0;
    pruefe(n === 1, `${was}: ${n} Pruefungsstarts seit play (verlangt genau einer)`);
    const z = await zeiten();
    pruefe(a.t - z[z.length - 1].t < 1400, `${was}: die haengende Pruefung war schon beantwortet`);
  };
  const pruefeVerdeckt = async (id, pAnhalten, a, frist, startsMax, was, zerlegeP0 = null) => {
    await bis(`${was}: verdeckt im Stand`, async () => (await urteil(id)) === 'verdeckt', 12_000);
    const w = (await wechsel(id)).filter((x) => x.v === 'verdeckt').pop();
    const dt = w.t - a.t;
    const nach = (await pruefungen()) - pAnhalten;
    console.log(`firefox: ${was} verdeckt im Stand ${dt.toFixed(0)} ms nach dem Anhalten, ${nach} Pruefungsstart(s) danach`);
    pruefe(dt <= frist, `${was}: verdeckt erst ${dt} ms nach dem Anhalten (Frist ${frist})`);
    pruefe(nach <= startsMax, `${was}: ${nach} Starts nach dem Anhalten (hoechstens ${startsMax})`);
    if (zerlegeP0 !== null) {
      // Zeitzerlegung: die Wartezeit bis `verdeckt` kommt vom Test (Verzoegerung 1500 ms der haengenden Pruefung ab ihrem Start s1), nicht vom Produkt. Die Stand-Pruefung startet, sobald die
      // haengende beantwortet ist (Verzoegerung plus eine Antwortzeit des Erkenners), und ist eine Antwortzeit nach ihrem Start verdeckt.
      const gesamt = (await pruefungen()) - zerlegeP0;
      const z = await zeiten();
      const st = z.slice(z.length - gesamt).map((x) => x.t);
      pruefe(st.length >= 2, `${was}: Zeitzerlegung: nur ${st.length} Starts seit play`);
      const s1 = st[0];
      const s2 = st[1];
      console.log(`firefox: ${was} kuenstlich bis zur Antwort der haengenden Pruefung: ${(s1 + 1500 - a.t).toFixed(0)} ms; Stand-Pruefung startet ${(s2 - (s1 + 1500)).toFixed(0)} ms danach; verdeckt ${(w.t - s2).toFixed(0)} ms nach ihrem Start`);
      pruefe(s2 - (s1 + 1500) >= 0 && s2 - (s1 + 1500) <= 400, `${was}: Stand-Pruefung startete ${s2 - (s1 + 1500)} ms nach der Antwort der haengenden`);
      pruefe(w.t - s2 <= 600, `${was}: verdeckt ${w.t - s2} ms nach dem Start der Stand-Pruefung`);
    }
    const st = await driver.executeScript("const v = document.getElementById(arguments[0]); return [v.paused || v.ended, v.currentTime]", id);
    pruefe(st[0] === true && st[1] === a.ct, `${was}: das Video steht nicht mehr am selben Bild ${JSON.stringify(st)}`);
    const p2 = await pruefungen();
    await warte(2500);
    pruefe((await pruefungen()) === p2, `${was}: Pruefkreis, weiterer Start im Stand`);
    const lauf = (await ereignisse(id)).filter((e) => e.t > a.t && (e.n === 'play' || e.n === 'playing'));
    pruefe(lauf.length === 0, `${was}: das Video lief nach dem Anhalten weiter`);
  };

  await test('ps-a) Pause am neuen Bild bei haengender Pruefung: verdeckt im Stand mit hoechstens einem weiteren Start', async () => {
    await oeffne('blende');
    await steheFrei('a1');
    await ruheSeitStart(1200);
    await setzeTest({ videoVerzoegerungMs: 1500 });
    const p0 = await pruefungen();
    const a = await haltAn({ id: 'a1', schwelle: SCHWELLE_HALT, rate: 4 });
    await pruefeAufbau('a1', p0, a, 'ps-a');
    await pruefeVerdeckt('a1', p0 + 1, a, 4000, 1, 'ps-a', p0);
  });

  await test('ps-e) Ende der Aufnahme bei haengender Pruefung: verdeckt im Stand mit hoechstens einem weiteren Start', async () => {
    await oeffne('ende');
    await steheFrei('e1', { schleife: false });
    await ruheSeitStart(1200);
    await setzeTest({ videoVerzoegerungMs: 1500 });
    const p0 = await pruefungen();
    const a = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const v = document.getElementById('e1'); v.playbackRate = 4;
       const ende = new Promise((f) => v.addEventListener('ended', () => f(performance.now()), { once: true }));
       v.play().catch(() => {});
       Promise.race([ende, new Promise((f) => setTimeout(() => f(-1), 15000))]).then((t) => {
         document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 0 }) }));
         fertig({ ct: v.currentTime, t, paused: v.paused, ended: v.ended });
       });`,
    );
    pruefe(a.t > 0 && a.ended, 'ps-e: das Video lief nicht ins Ende');
    pruefe((await urteil('e1')) === 'frei', 'ps-e: Urteil beim Ende nicht frei');
    pruefe((await pruefungen()) - p0 === 1, 'ps-e: nicht genau ein Pruefungsstart seit play');
    const z = await zeiten();
    pruefe(a.t - z[z.length - 1].t < 1400, 'ps-e: die haengende Pruefung war schon beantwortet');
    console.log(`firefox: ps-e Ereignisfolge ${JSON.stringify((await ereignisse('e1')).map((e) => [e.n, Math.round(e.t), e.paused, e.ended]))}`);
    await pruefeVerdeckt('e1', p0 + 1, a, 4000, 1, 'ps-e', p0);
  });

  await test('ps-5) kein Pruefkreis: Pause im sauberen Abschnitt gibt genau eine Pruefung, danach Ruhe und pause() auf dem stehenden Video ohne Start', async () => {
    await oeffne();
    await neuesVideo({ id: 'k1', autoplay: true });
    await bis('frei', async () => (await urteil('k1')) === 'frei', 30_000);
    await bis('neutraler Abschnitt, Pruefung meist fertig', async () => {
      const ct = await driver.executeScript("return document.getElementById('k1').currentTime");
      const z = await zeiten();
      const her = z.length ? (await jetzt()) - z[z.length - 1].t : 0;
      return ct >= 0.3 && ct <= 1.8 && her >= 450 && her <= 700;
    }, 30_000);
    const p0 = await pruefungen();
    await driver.executeScript("document.getElementById('k1').pause()");
    await warte(1800);
    pruefe((await pruefungen()) - p0 === 1, `ps-5 (1): pause() gab ${(await pruefungen()) - p0} Starts`);
    pruefe((await urteil('k1')) === 'frei', 'ps-5 (1): Urteil nicht mehr frei');
    const p3 = await pruefungen();
    await warte(2500);
    pruefe((await pruefungen()) === p3, 'ps-5 (3): Start in der Ruhe im Stand');
    await driver.executeScript("document.getElementById('k1').pause()");
    await warte(1500);
    pruefe((await pruefungen()) === p3, 'ps-5 (4): pause() auf dem stehenden Video gab einen Start');
  });

  await test('ps-k) Riegel-Folge: fuenfmal play und pause im selben Aufruf (Abstand 1300 ms) gibt je Runde hoechstens einen Pruefungsstart', async () => {
    await oeffne();
    await neuesVideo({ id: 'k2', autoplay: true });
    await bis('frei', async () => (await urteil('k2')) === 'frei', 30_000);
    await bis('neutraler Abschnitt, Pruefung meist fertig', async () => {
      const ct = await driver.executeScript("return document.getElementById('k2').currentTime");
      const z = await zeiten();
      const her = z.length ? (await jetzt()) - z[z.length - 1].t : 0;
      return ct >= 0.3 && ct <= 1.8 && her >= 450 && her <= 700;
    }, 30_000);
    await driver.executeScript("document.getElementById('k2').pause()");
    await warte(1800);
    pruefe((await urteil('k2')) === 'frei', 'ps-k: Urteil nach der Pause nicht frei');
    for (let i = 0; i < 5; i++) {
      const vor = await pruefungen();
      await driver.executeScript("const v = document.getElementById('k2'); v.play().catch(() => {}); v.pause();");
      await warte(1300);
      const n = (await pruefungen()) - vor;
      console.log(`firefox: ps-k Runde ${i + 1}: ${n} Pruefungsstart(s)`);
      pruefe(n <= 1, `ps-k: Runde ${i + 1} gab ${n} Starts`);
      pruefe((await urteil('k2')) === 'frei', 'ps-k: Urteil nicht mehr frei');
    }
  });

  // ps-m: die Pruefung im Stand wartet nicht auf den Mindestabstand je Video und verschiebt den Bezug des Takts nicht. Rechnung: s1 ist die Sofortpruefung bei play, ta die Pause rund 500 ms danach.
  // Mit Mindestabstand startete die Stand-Pruefung erst bei s1 + 1000 (rund 500 ms nach der Pause); ohne ihn sofort (s2 - ta <= 300 ms). Verschobe sie den Bezug, startete die Pruefung nach
  // dem Weiterspielen bei s2 + 1000 (rund s1 + 1510); ohne Verschiebung bei s1 + 1000 (s3 - s1 zwischen 990 und 1250 ms).
  await test('ps-m) Pruefung im Stand ohne Mindestabstand und ohne Verschiebung des Bezugs', async () => {
    await oeffne();
    await steheFrei('m1');
    await ruheSeitStart(1200);
    const p0 = await pruefungen();
    const r = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const v = document.getElementById('m1');
       const warte = (ms) => new Promise((f) => setTimeout(f, ms));
       const spielt = new Promise((f) => v.addEventListener('play', () => f(performance.now()), { once: true }));
       v.play().catch(() => {});
       spielt.then(async (tp) => {
         await warte(500);
         v.pause();
         const ct = v.currentTime;
         await warte(200);
         v.play().catch(() => {});
         // Nach dem zweiten play nur 1500 ms weiterlaufen (neutraler Abschnitt), dann anhalten: der harte Schnitt bei 3,0 s liegt ausserhalb des Falls.
         await warte(1500);
         v.pause();
         fertig({ tp, ct, tpEnde: performance.now(), ctEnde: v.currentTime });
       });`,
    );
    await warte(300);
    const pause = (await ereignisse('m1')).find((e) => e.n === 'pause');
    pruefe(!!pause, 'ps-m: das Ereignis pause kam nicht');
    const ta = pause.t;
    const n = (await pruefungen()) - p0;
    const z = await zeiten();
    const starts = z.slice(z.length - n).map((x) => x.t);
    pruefe(starts.length >= 3, `ps-m: nur ${starts.length} Starts seit dem ersten play`);
    const [s1, s2, s3] = starts;
    console.log(`firefox: ps-m s1-tp ${(s1 - r.tp).toFixed(0)} ms, ta-s1 ${(ta - s1).toFixed(0)} ms, s2-ta ${(s2 - ta).toFixed(0)} ms, s3-s1 ${(s3 - s1).toFixed(0)} ms, Starts seit play: ${n}, currentTime bei der Pause ${r.ct}`);
    pruefe(s1 - r.tp >= -50 && s1 - r.tp <= 80, `ps-m Voraussetzung: s1 - tp = ${s1 - r.tp} ms`);
    pruefe(ta - s1 >= 450 && ta - s1 <= 700, `ps-m Voraussetzung: ta - s1 = ${ta - s1} ms`);
    pruefe(r.ct < 2.5 && r.ctEnde < 2.5, `ps-m Voraussetzung: currentTime bei der Pause ${r.ct}, am Ende ${r.ctEnde}`);
    pruefe((await wechsel('m1')).filter((w) => w.v === 'verdeckt' && w.t <= r.tpEnde).length === 0, 'ps-m Voraussetzung: das Urteil wurde vor dem Anhalten am Ende verdeckt');
    pruefe(s2 - ta <= 300 && s2 >= ta - 5, `ps-m (1): s2 - ta = ${s2 - ta} ms`);
    pruefe(s3 - s1 >= 990 && s3 - s1 <= 1250, `ps-m (2): s3 - s1 = ${s3 - s1} ms`);
  });

  // ps-f: natuerlicher Fall ohne Verzoegerung und ohne Testhaken. Das Video laeuft mit Geschwindigkeit 16 (Modus endbild: Testbild 0,5 bis 1,0 s, Ende bei 1,0 s; Schnitt und Ende liegen rund 31 und 62 ms nach play) so kurz, dass sein Ende in die
  // Antwortzeit der Pruefung beim Abspielen faellt. Ohne die Regel bliebe das Endbild in diesem Aufbau offen: die Pruefung beim Abspielen hat das neutrale Anfangsbild gelesen, die Schnitterkennung
  // laeuft waehrend einer Pruefung nicht und hat direkt danach kein Bezugsbild, im Stand prueft der Takt nicht. Mit der Regel braucht es die Antwort der laufenden Pruefung plus eine Antwortzeit des
  // Erkenners; 500 ms lassen Spiel unter Last. Kein Pixelbeleg (diese Datei hat kein Schaerfemass).
  await test('ps-f) Trefferbild nur in den letzten Bildern, ohne Verzoegerung, Geschwindigkeit 16: verdeckt im Stand spaetestens 500 ms nach dem Ende', async () => {
    const gruende = [];
    let geprueft = false;
    for (let versuch = 1; versuch <= 5 && !geprueft; versuch++) {
      await oeffne('endbild');
      await steheFrei('f1', { schleife: false });
      await ruheSeitStart(1200);
      const p0 = await pruefungen();
      const r = await driver.executeAsyncScript(
        `const fertig = arguments[arguments.length - 1];
         const v = document.getElementById('f1'); v.playbackRate = 16;
         const ende = new Promise((f) => v.addEventListener('ended', () => f({ te: performance.now(), urteil: v.getAttribute('data-veil') || '', kenn: window.kennfeldJetzt(v) }), { once: true }));
         v.play().catch(() => {});
         const rate = v.playbackRate;
         Promise.race([ende, new Promise((f) => setTimeout(() => f(null), 15000))]).then((e) => fertig(e ? { te: e.te, urteil: e.urteil, kenn: e.kenn, ct: v.currentTime, ended: v.ended, rate } : null));`,
      );
      let s1 = 0;
      if (!r || !r.ended) gruende.push(`Versuch ${versuch}: das Video lief nicht ins Ende`);
      else if (r.rate !== 16) gruende.push(`Versuch ${versuch}: playbackRate ist ${r.rate}, nicht 16`);
      else if (r.urteil !== 'frei') gruende.push(`Versuch ${versuch}: beim Ereignis ended war das Urteil schon "${r.urteil}"`);
      else if (!r.kenn.rot) gruende.push(`Versuch ${versuch}: Kennfeld bei ended nicht rot (${r.kenn.blau ? 'blau' : `anderes(${r.kenn.r},${r.kenn.g},${r.kenn.b})`}): das stehende Bild ist nicht das Trefferbild`);
      else {
        const z = await zeiten();
        const n = (await pruefungen()) - p0;
        const st = z.slice(z.length - n).map((x) => x.t);
        // Das Ereignis pause kommt unmittelbar vor ended: die Pruefung im Stand darf dort schon starten, darum zaehlt nur ein Start zwischen s1 und te - 5 ms als ungueltig.
        const zwischen = st.slice(1).filter((t) => t < r.te - 5);
        if (st.length === 0) gruende.push(`Versuch ${versuch}: kein Pruefungsstart seit play`);
        else if (zwischen.length > 0) gruende.push(`Versuch ${versuch}: ${zwischen.length} Pruefungsstart(s) zwischen s1 und te - 5 ms`);
        else if (r.te - st[0] > 250) gruende.push(`Versuch ${versuch}: te - s1 = ${(r.te - st[0]).toFixed(0)} ms (hoechstens 250)`);
        else s1 = st[0];
      }
      if (gruende.length >= versuch) continue;
      await bis('ps-f: verdeckt', async () => (await urteil('f1')) === 'verdeckt', 8000);
      const w = (await wechsel('f1')).filter((x) => x.v === 'verdeckt').pop();
      const z = await zeiten();
      const n = (await pruefungen()) - p0;
      const st = z.slice(z.length - n).map((x) => x.t);
      const s2 = st[1];
      pruefe(s2 !== undefined, 'ps-f: kein zweiter Start');
      console.log(`firefox: ps-f Kennfeld bei ended rot (${r.kenn.r},${r.kenn.g},${r.kenn.b}), te-s1 ${(r.te - s1).toFixed(0)} ms, s2-te ${(s2 - r.te).toFixed(0)} ms, tv-s2 ${(w.t - s2).toFixed(0)} ms, tv-te ${(w.t - r.te).toFixed(0)} ms`);
      pruefe(w.t - r.te <= 500, `ps-f: verdeckt ${w.t - r.te} ms nach dem Ende`);
      pruefe(s2 >= r.te - 5, `ps-f: s2 liegt ${r.te - s2} ms vor dem Ende (nicht im Stand)`);
      // Ohne die Regel kaeme die Pruefung im Stand erst ueber eine gemeldete Schnittpruefung, fruehestens 300 ms (schnittMinMs) nach s1; mit der Regel startet sie beim Ende oder bei der Antwort von s1.
      pruefe(s2 - s1 < 300, `ps-f: s2 - s1 = ${(s2 - s1).toFixed(0)} ms (s1 ${s1.toFixed(0)}, s2 ${s2.toFixed(0)}, te ${r.te.toFixed(0)}), verlangt unter 300`);
      pruefe(st.filter((t) => t > s1 && t <= w.t).length <= 2, 'ps-f: mehr als zwei Starts nach s1 bis verdeckt');
      const stand = await driver.executeScript("const v = document.getElementById('f1'); return [v.ended, v.currentTime]");
      pruefe(stand[0] === true && stand[1] === r.ct, `ps-f: das Video steht nicht am selben Bild ${JSON.stringify(stand)}`);
      const p2 = await pruefungen();
      await warte(2500);
      pruefe((await pruefungen()) === p2, 'ps-f: Start im Stand nach verdeckt');
      geprueft = true;
    }
    pruefe(geprueft, `ps-f: kein gueltiger Versuch in fuenf Laeufen: ${JSON.stringify(gruende)}`);
  });

  await test('ps-n) ein nie gespieltes, stehendes, freies Video: pause() und 2500 ms Ruhe geben keinen Pruefungsstart', async () => {
    await oeffne();
    await steheFrei('n1');
    await ruheSeitStart(1200);
    const p0 = await pruefungen();
    await driver.executeScript("document.getElementById('n1').pause()");
    await warte(2500);
    pruefe((await pruefungen()) === p0, 'ps-n: Pruefungsstart');
    pruefe((await urteil('n1')) === 'frei', 'ps-n: Urteil nicht frei');
  });

  await test('ps-v) volles Budget: die Schuld geht nicht verloren, die Pruefung im Stand laeuft nach (Spruenge im Stand sinngemaess)', async () => {
    await oeffne('blende');
    await steheFrei('v1');
    const extras = ['x1', 'x2', 'x3', 'x4'];
    for (const x of extras) {
      await steheFrei(x);
      await driver.executeScript("const v = document.getElementById(arguments[0]); v.style.width = '100px'; v.style.height = '75px'; v.style.marginBottom = '4px';", x);
    }
    await ruheSeitStart(1200);
    await setzeTest({ videoVerzoegerungMs: 1500 });
    const p0 = await pruefungen();
    const a = await haltAn({ id: 'v1', schwelle: SCHWELLE_HALT, rate: 4, sprung: extras });
    await pruefeAufbau('v1', p0, a, 'ps-v');
    await bis('ps-v: verdeckt', async () => (await urteil('v1')) === 'verdeckt', 12_000);
    const w = (await wechsel('v1')).filter((x) => x.v === 'verdeckt').pop();
    const danach = (await zeiten()).filter((z) => z.t >= a.t - 20).map((z) => z.t);
    console.log(`firefox: ps-v Starts nach dem Anhalten (ms): ${JSON.stringify(danach.map((t) => Math.round(t - a.t)))}, verdeckt nach ${(w.t - a.t).toFixed(0)} ms`);
    pruefe(danach.length >= 5, `ps-v: nur ${danach.length} Starts nach dem Anhalten`);
    const stand = danach[4];
    // Das Budget erlaubt hoechstens vier Starts in 1000 ms: der fuenfte Start ist fruehestens 1000 ms nach dem ersten der vier, also liegt dieser immer mindestens 1000 ms vor der
    // Stand-Pruefung. (1a) Vier andere Starts im Fenster [stand - 1050, stand) und (1b) der vierte Start davor ist mindestens 990 ms alt: das Budget hat die Pruefung zurueckgehalten.
    const vierVor = danach.slice(0, 4);
    pruefe(vierVor.filter((t) => stand - t < 1050).length >= 4, 'ps-v (1a): keine vier anderen Starts im Fenster von 1050 ms vor der Stand-Pruefung');
    pruefe(stand - vierVor[0] >= 990, `ps-v (1b): das Budget hat die Stand-Pruefung nicht zurueckgehalten (${Math.round(stand - vierVor[0])} ms nach dem ersten der vier)`);
    console.log(`firefox: ps-v (1c) die Stand-Pruefung startete ${Math.round(stand - a.t)} ms nach dem Anhalten`);
    pruefe(w.t > stand, 'ps-v (2): verdeckt vor dem Start der Stand-Pruefung');
    pruefe(w.t - a.t <= 5000, `ps-v (3): verdeckt erst ${w.t - a.t} ms nach dem Anhalten`);
    const lauf = (await ereignisse('v1')).filter((e) => e.t > a.t && (e.n === 'play' || e.n === 'playing'));
    pruefe(lauf.length === 0, 'ps-v (2): das Video lief weiter');
  });

  // ps-w (Regel PS7): sinngemaess wie PS-w in tests/chromium/video-pause.spec.ts (w2 spielt mit Geschwindigkeit 0,8, w1 wechselt alle 100 ms zwischen play und pause, 3 s lang).
  await test('ps-w) Folge aus pause und play alle 100 ms: hoechstens sieben Starts des Wechslers, das andere Video behaelt seinen Takt, die Schuld des letzten Anhaltens geht nicht verloren', async () => {
    await oeffne();
    await steheFrei('w1');
    await steheFrei('w2');
    await ruheSeitStart(1200);
    const r = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const w1 = document.getElementById('w1');
       const w2 = document.getElementById('w2');
       const warte = (ms) => new Promise((f) => setTimeout(f, ms));
       (async () => {
         w2.playbackRate = 0.8;
         const t0 = performance.now();
         w2.play().catch(() => {});
         for (let k = 0; k < 30; k++) {
           if (k % 2 === 0) w1.play().catch(() => {});
           else w1.pause();
           await warte(100);
         }
         const gelesen = { t0, tEnde: performance.now(), ct1: w1.currentTime, ct2: w2.currentTime, w2Spielt: !w2.paused && !w2.ended };
         // w2 steht ab hier im neutralen Abschnitt (sonst erreichte es in der Wartezeit das Trefferbild bei 3,0 s).
         gelesen.tW2Pause = performance.now();
         w2.pause();
         fertig(gelesen);
       })();`,
    );
    // Die geschuldete Pruefung des letzten Anhaltens darf bis zu einer Taktzeit spaeter starten: erst nach 1400 ms lesen.
    await warte(1400);
    const z = await zeiten();
    const von = r.t0 - 20;
    const bisT = r.t0 + 3000;
    const s1 = z.filter((x) => x.kennung === 'w1' && x.t >= von && x.t <= bisT).map((x) => x.t);
    const s2 = z.filter((x) => x.kennung === 'w2' && x.t >= von && x.t <= bisT).map((x) => x.t);
    const luecken = s2.slice(1).map((t, i) => t - s2[i]);
    console.log(`firefox: ps-w Starts w1: ${s1.length} (ohne PS7 etwa 9 bis 12), w2: ${s2.length}, Luecken w2 ${JSON.stringify(luecken.map(Math.round))}`);
    const ev = await ereignisse('w1');
    pruefe(ev.filter((e) => e.n === 'pause' && e.t >= von && e.t <= r.tEnde + 50).length >= 12, 'ps-w Voraussetzung: weniger als 12 pause-Ereignisse von w1');
    pruefe(r.w2Spielt, 'ps-w Voraussetzung: w2 lief nicht die ganze Zeit');
    pruefe(r.ct1 < 2.5 && r.ct2 < 2.8, `ps-w Voraussetzung: neutraler Abschnitt verlassen (${r.ct1}, ${r.ct2})`);
    pruefe((await wechsel('w1')).concat(await wechsel('w2')).filter((w) => w.v === 'verdeckt').length === 0, 'ps-w Voraussetzung: ein Video wurde verdeckt');
    pruefe(s1.length <= 7, `ps-w (1): ${s1.length} Starts von w1 in 3 s`);
    pruefe(s2.length >= 2, `ps-w (2): nur ${s2.length} Starts von w2`);
    pruefe(luecken.every((l) => l <= 1250), `ps-w (2): Luecke von w2 ueber eine Taktzeit plus 250 ms: ${JSON.stringify(luecken)}`);
    const letzte = ev.filter((e) => e.n === 'pause').pop();
    const nachLetzter = z.filter((x) => x.kennung === 'w1' && x.t >= letzte.t - 5).map((x) => x.t);
    pruefe(nachLetzter.length >= 1, 'ps-w (3): nach dem letzten pause() startet keine Pruefung von w1');
    pruefe(nachLetzter[0] - letzte.t <= 1300, `ps-w (3): erster Start ${nachLetzter[0] - letzte.t} ms nach dem letzten pause`);
    // Die vom letzten play offene Sofortpruefung (alter Grund) darf nach dem Stopp-Start noch einmal starten (PS6): hoechstens ein weiterer Start, danach 1500 ms Ruhe.
    await warte(2800);
    const alle3 = (await zeiten()).filter((x) => x.kennung === 'w1' && x.t >= letzte.t - 5).map((x) => x.t);
    console.log(`firefox: ps-w (3) Starts nach dem letzten pause: ${alle3.length}, ms nach dem Ereignis ${JSON.stringify(alle3.map((t) => Math.round(t - letzte.t)))}`);
    pruefe(alle3.length <= 2, `ps-w (3): ${alle3.length} Starts nach dem letzten pause`);
    const jetzt3 = await driver.executeScript('return performance.now()');
    pruefe(jetzt3 - alle3[alle3.length - 1] >= 1500, 'ps-w (3): weniger als 1500 ms Ruhe nach dem letzten Start');
  });

  // ps-y (Regel PS7): sinngemaess wie PS-y in tests/chromium/video-pause.spec.ts: eine Schuld, die allein auf ihren Stopp-Zeitpunkt wartet.
  await test('ps-y) Schuld ohne alten Grund wartet auf ihren Stopp-Zeitpunkt (ta + 1000) und startet dann', async () => {
    let gueltig = false;
    const gruende = [];
    for (let versuch = 0; versuch < 3 && !gueltig; versuch++) {
      await oeffne();
      await neuesVideo({ id: 'y1', autoplay: true });
      await bis('frei', async () => (await urteil('y1')) === 'frei', 30_000);
      const plan = await bis('neuer Start im neutralen Anfang', async () => {
        const z = (await zeiten()).filter((x) => x.kennung === 'y1');
        if (!z.length) return null;
        const her = (await jetzt()) - z[z.length - 1].t;
        const ct = await driver.executeScript("return document.getElementById('y1').currentTime");
        return her >= 0 && her <= 120 && ct >= 0.2 && ct <= 1.3 ? { her } : null;
      }, 40_000);
      const r = await driver.executeAsyncScript(
        `const fertig = arguments[arguments.length - 1];
         const v = document.getElementById('y1');
         const delay = 880 - arguments[0];
         setTimeout(() => v.pause(), delay);
         setTimeout(() => { v.play().catch(() => {}); }, delay + 300);
         setTimeout(() => v.pause(), delay + 600);
         setTimeout(() => fertig({ ct: v.currentTime, steht: v.paused }), delay + 600 + 3000);`,
        plan.her,
      );
      const ev = (await ereignisse('y1')).filter((e) => e.n === 'pause' || e.n === 'play');
      const pausen = ev.filter((e) => e.n === 'pause');
      const ta = pausen[0]?.t;
      const tPlay = ev.find((e) => e.n === 'play' && ta !== undefined && e.t > ta)?.t;
      const tPause2 = pausen[1]?.t;
      const z = (await zeiten()).filter((x) => x.kennung === 'y1').map((x) => x.t);
      const vor = z.filter((t) => ta !== undefined && t < ta - 5);
      const s1 = vor[vor.length - 1];
      if (ta === undefined || tPlay === undefined || tPause2 === undefined || s1 === undefined || ta - s1 < 780 || ta - s1 > 980 || r.ct >= 2.8) {
        gruende.push(`Versuch ${versuch + 1}: ta - s1 = ${ta !== undefined && s1 !== undefined ? Math.round(ta - s1) : 'n/a'}, ct ${r.ct}`);
        continue;
      }
      gueltig = true;
      console.log(`firefox: ps-y ta - s1 ${Math.round(ta - s1)} ms, Starts relativ zu ta: ${JSON.stringify(z.filter((t) => t >= ta - 5).map((t) => Math.round(t - ta)))}, tPlay ${Math.round(tPlay - ta)}, tPause2 ${Math.round(tPause2 - ta)}`);
      pruefe(z.some((t) => t >= ta - 5 && t <= ta + 150), 'ps-y (1): kein Start in [ta - 5, ta + 150]');
      pruefe(z.some((t) => t >= tPlay - 5 && t <= tPlay + 150), 'ps-y (2): kein Start in [tPlay - 5, tPlay + 150]');
      pruefe(!z.some((t) => t >= tPause2 - 5 && t <= ta + 990), 'ps-y (3): Start beim zweiten Anhalten vor ta + 990');
      const sStopp = z.find((t) => t >= ta + 995 && t <= ta + 1300);
      pruefe(sStopp !== undefined, 'ps-y (4): kein Start in [ta + 995, ta + 1300]');
      pruefe(sStopp === undefined || !z.some((t) => t > sStopp + 5 && t <= sStopp + 1500), 'ps-y (5): weiterer Start in den 1500 ms danach');
      pruefe((await urteil('y1')) === 'frei' && (await wechsel('y1')).filter((w) => w.v === 'verdeckt').length === 0, 'ps-y (6): y1 wurde verdeckt');
    }
    pruefe(gueltig, `ps-y: kein gueltiger Versuch in drei Laeufen: ${JSON.stringify(gruende)}`);
  });

  // ps-z (Regel PS7): sinngemaess wie PS-z in tests/chromium/video-pause.spec.ts: eine beim Sichtbarwerden nachgeholte Schuld verschiebt den Bezug nicht.
  await test('ps-z) eine beim Sichtbarwerden nachgeholte Schuld verschiebt den Bezug nicht, die Pruefung bei play startet sofort', async () => {
    await oeffne();
    await neuesVideo({ id: 'z1', autoplay: true });
    await bis('frei', async () => (await urteil('z1')) === 'frei', 30_000);
    await bis('neutraler Anfang', async () => {
      const ct = await driver.executeScript("return document.getElementById('z1').currentTime");
      return ct >= 0.2 && ct <= 0.5;
    }, 30_000);
    const r = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const v = document.getElementById('z1');
       const warte = (ms) => new Promise((f) => setTimeout(f, ms));
       (async () => {
         window.scrollTo(0, 2800);
         const tAus = performance.now();
         await warte(150);
         v.pause();
         const tPause = performance.now();
         const ctPause = v.currentTime;
         await warte(1450);
         window.scrollTo(0, 0);
         const tEin = performance.now();
         await warte(400);
         v.play().catch(() => {});
         const tPlay = performance.now();
         const ctPlay = v.currentTime;
         await warte(300);
         v.pause();
         await warte(1400);
         fertig({ tAus, tPause, tEin, tPlay, ctPause, ctPlay, ctEnde: v.currentTime });
       })();`,
    );
    await warte(300);
    const z = (await zeiten()).filter((x) => x.kennung === 'z1').map((x) => x.t);
    console.log(`firefox: ps-z Starts von z1 relativ zu tEin (ms): ${JSON.stringify(z.filter((t) => t >= r.tAus - 1500).map((t) => Math.round(t - r.tEin)))}, tAus ${Math.round(r.tAus - r.tEin)}, tPause ${Math.round(r.tPause - r.tEin)}, tPlay ${Math.round(r.tPlay - r.tEin)}, Medienzeit bei tPause ${r.ctPause.toFixed(2)}, bei tPlay ${r.ctPlay.toFixed(2)}`);
    pruefe(z.filter((t) => t >= r.tAus + 300 && t <= r.tEin - 5).length === 0, 'ps-z (1) Voraussetzung: Start von z1 ausserhalb des Bilds');
    const beiEin = z.filter((t) => t >= r.tEin - 5 && t <= r.tPlay - 5);
    pruefe(beiEin.length === 1 && beiEin[0] <= r.tEin + 300, `ps-z (2): ${beiEin.length} Starts zwischen Sichtbarwerden und play (verlangt genau einer, beim Sichtbarwerden)`);
    const beiPlay = z.filter((t) => t >= r.tPlay - 5 && t <= r.tPlay + 150);
    pruefe(beiPlay.length >= 1, 'ps-z (3): die Pruefung bei play startet nicht sofort');
    pruefe(beiPlay.length >= 1 && z.filter((t) => t > beiPlay[0] && t <= r.tPlay + 290).length === 0, 'ps-z (3b): Schnitt-Weg aktiv, Aufbau trennt nicht');
    pruefe(r.ctEnde < 2.5 && (await wechsel('z1')).filter((w) => w.v === 'verdeckt').length === 0, `ps-z (4): z1 verdeckt oder Abschnitt verlassen (${r.ctEnde})`);
  });
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  fehlerListe.push('Aufbau');
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);
  for (const s of server) s.close();
}
if (fehlerListe.length) {
  console.error(`firefox: ${fehlerListe.length} Test(s) rot: ${fehlerListe.join('; ')}`);
  process.exit(1);
}
console.log('firefox: alle Video-Tests gruen');
process.exit(0);
