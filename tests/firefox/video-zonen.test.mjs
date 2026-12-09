// Firefox-Test der Zonen-Leinwand fuer Videos (Bauplan Video-Zonen) ueber geckodriver/WebDriver: Faelle z1, z3, z5, z9, z11, z12, z14 und die Presets im Video (P1 bis P9). Gleiche Fixture wie
// tests/chromium/video-zonen.spec.ts (video-zonen.html: Aufnahme von 15 s, Testbild links, harter Schnitt bei 5 s, Waechter-Schachbrett im Bild).
// Firefox hat keinen Screencast: die Bilder kommen aus WebDriver-Aufnahmen der Seite (etwa 6 bis 10 je Sekunde), also Stichproben statt jedes Bildes.
// Ein scharfes Waechter-Schachbrett in einer Stichprobe waere ein Fehler. Firefox ab 132 taktet ueber requestVideoFrameCallback, Firefox 128 ueber
// requestAnimationFrame (die Leinwand benutzt dort den Rueckfall). Die Browser-Tests starten stumm (media.volume_scale 0).
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { baueDummyPack } from '../../scripts/pack/baue-pack.mjs';
import { mitReitern, oeffneReiter, oeffneReiterFuer } from './reiter-hilfe.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 900 s ueberschritten');
  process.exit(1);
}, 900_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const portFremd = port + 2;
const basis = `http://127.0.0.1:${port}`;
const BILD = 'IMG_0260.jpg';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();

const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:test:firefox)`);
  process.exit(1);
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehlerListe = [];
const uebersprungenListe = [];
class Uebersprungen extends Error {}
let driver;
const server = [];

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
const pruefe = (bedingung, text) => {
  if (!bedingung) throw new Error(text);
};
async function test(name, fn) {
  if (process.env.VEIL_NUR && !process.env.VEIL_NUR.split(',').some((n) => name.startsWith(n))) return;
  const t0 = Date.now();
  try {
    await fn();
    console.log(`firefox: OK     ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    if (fehler instanceof Uebersprungen) {
      console.log(`firefox: UEBERSPRUNGEN ${name}: ${fehler.message}`);
      uebersprungenListe.push(name);
      return;
    }
    console.error(`firefox: FEHLER ${name}:`, fehler?.message ?? fehler);
    fehlerListe.push(name);
  }
}

const attr = (id, name) => driver.executeScript("const e = document.getElementById(arguments[0]); return e ? e.getAttribute(arguments[1]) : null", id, name);
const ct = (id = 'v1') => driver.executeScript('return document.getElementById(arguments[0]).currentTime', id);
const status = async () => {
  const roh = await driver.executeScript('return document.documentElement.dataset.veilStatus ?? null');
  return roh ? JSON.parse(roh) : null;
};
const log = () => driver.executeScript('return window.__modus');
async function setze(einstellungen) {
  await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify({ einstellungen }));
}
async function oeffne(abfrage = '') {
  await driver.get(`${basis}/video-zonen.html?bild=${encodeURIComponent(BILD)}${abfrage ? `&${abfrage}` : ''}`);
  await bis('Film bereit', () => driver.executeScript('return document.documentElement.dataset.filmBereit ?? null'), 60_000);
  // Das Ereignis veil-test schreibt in den Speicher des Browsers: jeder Fall beginnt mit den Standardwerten (Zonen, nicht pausiert).
  await setze({ pause: false, video: 'zonen' });
}
const neuesVideo = (opt) => driver.executeScript('window.neuesVideo(arguments[0])', opt);

// Magenta und Gruen des Waechters, auch nach der Videokomprimierung: gezaehlt werden Uebergaenge zwischen den Farben nach einem Lauf von 2 bis 7 Bildpunkten
// (Felder zu 4; ein scharfes Schachbrett hat je Richtung rund 220, ein Mosaik mit Bloecken ab 12 und ein Blur keine).
function klasse(r, g, b) {
  if (r > 140 && b > 140 && g < 100) return 1;
  if (g > 160 && r < 110 && b < 110) return 2;
  return 0;
}
function zaehleUebergaenge(art, breite, hoehe, quer) {
  let n = 0;
  const aussen = quer ? hoehe : breite;
  const innen = quer ? breite : hoehe;
  for (let a = 0; a < aussen; a++) {
    let cur = 0;
    let len = 0;
    let luecke = 0;
    for (let i = 0; i < innen; i++) {
      const k = quer ? art[a * breite + i] : art[i * breite + a];
      if (k === 0) {
        if (++luecke > 3) {
          cur = 0;
          len = 0;
        }
        continue;
      }
      luecke = 0;
      if (k === cur) len++;
      else {
        if (cur !== 0 && len >= 2 && len <= 7) n++;
        cur = k;
        len = 1;
      }
    }
  }
  return n;
}

// Eine Stichprobe: Uebergaenge des Waechters, Rosa der Rahmen, Kantenenergie der rechten Haelfte des Videos.
async function messe() {
  const png = Buffer.from(await driver.takeScreenshot(), 'base64');
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const n = info.channels;
  const art = new Uint8Array(w * info.height);
  let rosa = 0;
  for (let i = 0, p = 0; i < data.length; i += n, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    art[p] = klasse(r, g, b);
    if (r > 240 && Math.abs(g - 79) < 14 && Math.abs(b - 163) < 14) rosa++;
  }
  const quer = zaehleUebergaenge(art, w, info.height, true);
  const hoch = zaehleUebergaenge(art, w, info.height, false);
  let kante = 0;
  let zahl = 0;
  for (let y = 50; y < 310 && y < info.height; y++) {
    for (let x = 330; x < 630 && x + 1 < w; x++) {
      const i = (y * w + x) * n;
      const j = i + n;
      kante += Math.abs(data[i] + data[i + 1] + data[i + 2] - data[j] - data[j + 1] - data[j + 2]) / 3;
      zahl++;
    }
  }
  return { quer, hoch, rosa, kante: zahl ? kante / zahl : 0 };
}
const scharf = (b) => b.quer >= 100 && b.hoch >= 100;
const median = (l) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0);
async function stichproben(ms) {
  const aus = [];
  const t0 = Date.now();
  while (Date.now() - t0 < ms) aus.push(await messe());
  return aus;
}
// Zustand der Leinwand in einem Aufruf (Testhaken): Zeit, Modus, Urteil, Ansicht samt Grund, Medienzeit und Zahl der Flaechen der Boxen.
const ZUSTAND_JS =
  "const e = document.getElementById('v1'); if (!e) return null; let v = null; try { v = JSON.parse(e.getAttribute('data-veil-video-boxen') || 'null'); } catch (x) { v = null; }" +
  " return { t: Math.round(e.currentTime * 1000) / 1000, modus: e.getAttribute('data-veil-video-modus'), veil: e.getAttribute('data-veil'), ansicht: v ? v.ansicht : null, grund: v ? v.grund : null, mt: v ? v.mt : null, n: v ? v.flaechen.length : 0, boxen: v ? v.boxen : null };";
const zustand = () => driver.executeScript(ZUSTAND_JS);
// Eine Aufnahme zeigt sicher die Zonen, wenn vor und nach ihr Modus und Ansicht "zonen" sind, das Urteil "zensiert" ist und die Zeit vor `bisT` liegt.
const imZonenZustand = (b, bisT) => [b.vor, b.nach].every((z) => z && z.modus === 'zonen' && z.ansicht === 'zonen' && z.veil === 'zensiert' && z.t < bisT);
// Stichproben mit dem Zustand der Leinwand vor und nach jeder Aufnahme: mindestens `ms` lang, dann weiter, bis `mindest` Aufnahmen im Zonen-Zustand liegen,
// hoechstens bis die Zeit des Videos `bisT` erreicht (oder 6 s vergangen sind).
async function stichprobenZustand(ms, bisT = Infinity, mindest = 0) {
  const aus = [];
  const t0 = Date.now();
  for (;;) {
    const dauer = Date.now() - t0;
    if (dauer >= ms && aus.filter((b) => imZonenZustand(b, bisT)).length >= mindest) break;
    if (dauer > 6000 || (aus.length > 0 && !(aus[aus.length - 1].nach?.t < bisT))) break;
    const vor = await zustand();
    const b = await messe();
    const nach = await zustand();
    aus.push({ ...b, vor, nach });
  }
  return aus;
}
const kurzZustand = (z) => (z ? `${z.ansicht ?? z.modus ?? '-'}${z.grund ? `/${z.grund}` : ''}@${z.t}${z.veil === 'zensiert' ? '' : `:${z.veil}`}` : 'null');
const warteZonen = (id = 'v1') => bis('Zonen-Modus', async () => (await attr(id, 'data-veil-video-modus')) === 'zonen', 30_000);

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(portFremd));
  const liste = (await (await fetch(`${basis}/api/testbilder?satz=nsfw`)).json()).bilder;
  const bilderDa = liste.includes(BILD);
  if (!bilderDa && !OHNE_TESTBILDER) throw new Error(`Testbild ${BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
  if (!bilderDa) {
    console.log('firefox: AUSNAHME VEIL_OHNE_TESTBILDER=1: Video-Zonen-Tests uebersprungen');
    process.exit(0);
  }
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  // Feste Adresse der Erweiterung (fuer die Optionsseite: Pack importieren) und Zugriff auf den Chrome-Kontext zum Oeffnen von Tabs
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 20_000, script: 60_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));

  let referenzKante = 0;

  await test('z1 Zonen mit Rahmen links, rechte Haelfte scharf', async () => {
    // Referenz: dieselbe Stelle ohne Erweiterung (Pause)
    await oeffne();
    await setze({ pause: true });
    await neuesVideo({ id: 'v1' });
    await bis('Testbild-Abschnitt', async () => (await ct()) > 2.6 && (await ct()) < 4.8, 20_000);
    const refProben = await stichproben(1200);
    // Gegenprobe der Messung: ohne Erweiterung muss das Schachbrett als scharf erkannt werden (sonst sind alle "nie scharf"-Aussagen leer erfuellt)
    pruefe(refProben.filter(scharf).length >= 3, `Referenz: Schachbrett nie scharf erkannt (${JSON.stringify(refProben.map((b) => [b.quer, b.hoch]))})`);
    referenzKante = median(refProben.map((b) => b.kante));
    pruefe(referenzKante > 1, `Referenz hat keine Kanten (${referenzKante})`);
    await oeffne();
    const takt = await driver.executeScript("return 'requestVideoFrameCallback' in HTMLVideoElement.prototype ? 'requestVideoFrameCallback' : 'requestAnimationFrame'");
    console.log(`firefox: Leinwand-Takt ueber ${takt}`);
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await bis('Testbild-Abschnitt', async () => (await ct()) > 3.3 && (await ct()) < 3.8, 20_000); // Leinwand beginnt bei etwa 3,2 s (erst Blur, dann Zonen)
    // Aufnahmen bis 4,8 s (Schnitt bei 5 s: danach liegt kein Rahmen mehr, das ganze Bild ist Mosaik). Die Leinwand darf zwischendurch ganz decken (Wackler Session 20:
    // unter Last "sprung" und "wartet", das ganze Bild Mosaik ohne Rahmen): Rahmen und Schaerfe zaehlen nur in Aufnahmen, die vor und nach dem Foto im Zonen-Zustand
    // lagen; jede Aufnahme, auch die ganz gedeckten, muss den Waechter unscharf zeigen.
    const s = await stichprobenZustand(900, 4.8, 4);
    const stDiag = await status();
    const zustaende = JSON.stringify(s.map((b) => [b.rosa, scharf(b) ? 'SCHARF' : '', kurzZustand(b.vor), kurzZustand(b.nach)]));
    console.log(`firefox: z1 DIAG ${zustaende} Rueckfall ${JSON.stringify(stDiag?.videoZonenRueckfall)} RTT ${JSON.stringify(stDiag?.videoZonenRtt)}`);
    pruefe(s.length >= 3, `zu wenige Stichproben (${s.length})`);
    pruefe(s.filter(scharf).length === 0, `Waechter scharf: ${zustaende}`);
    const gueltig = s.filter((b) => imZonenZustand(b, 4.8));
    pruefe(gueltig.length >= 3, `nie lange genug im Zonen-Zustand (${gueltig.length} von ${s.length} Aufnahmen; die Leinwand deckte ganz): ${zustaende}`);
    pruefe(gueltig.filter((b) => b.rosa > 150).length / gueltig.length > 0.7, `pinker Rahmen fehlt im Zonen-Zustand: ${zustaende}`);
    const kante = median(gueltig.map((b) => b.kante));
    pruefe(kante >= 0.8 * referenzKante, `rechte Haelfte nicht scharf genug (${kante.toFixed(2)} gegen ${referenzKante.toFixed(2)})`);
    // Boxen und Urteil aus den Aufnahmen im Zonen-Zustand (eine spaetere Lesung kann unter Last schon "ganz" ohne Spuren treffen, Wackler Session 20)
    for (const b of gueltig) {
      pruefe(b.nach.boxen?.length > 0, `keine Boxen im Zonen-Zustand: ${JSON.stringify(b.nach)}`);
      for (const k of b.nach.boxen) pruefe(k[0] + k[2] / 2 < 330, `Box nicht links: ${JSON.stringify(k)}`);
    }
    const st = await status();
    console.log(`firefox: M2 ${(st.videoZonenMs / Math.max(1, st.videoZonenMsBilder)).toFixed(2)} ms je Bild (${st.videoZonenMsBilder} Bilder); M1 Rundlauf Median ${median(st.videoZonenRtt)} ms (${st.videoZonenRtt.length} Werte)`);
  });

  await test('z3 harter Schnitt: Bild ganz Mosaik, keine scharfe Stichprobe', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    const proben = [];
    const t0 = Date.now();
    while ((await ct()) < 6.3 && Date.now() - t0 < 30_000) proben.push(await messe());
    pruefe(proben.length > 5, 'zu wenige Stichproben');
    pruefe(proben.filter(scharf).length === 0, 'Waechter scharf beim Schnitt');
    const schnitt = (await log()).find((e) => e.was === 'data-veil-video-modus' && e.v === 'mosaik' && e.ct > 4.9 && e.ct < 5.6);
    pruefe(!!schnitt, 'kein Mosaik am Schnitt bei 5 s');
    pruefe(schnitt.ct < 5.3, `Mosaik erst bei ${schnitt.ct}`);
  });

  await test('z5 Pause: Boxen bleiben, eine Sofortpruefung, nie scharf', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await bis('Testbild-Abschnitt', async () => (await ct()) > 3.0 && (await ct()) < 4.4, 20_000);
    // Ursache des Wackelns unter Last: zwischen "Zeit im Fenster" und dem Pause-Befehl vergingen mehrere WebDriver-Aufrufe, das Video lief dabei am harten Schnitt bei 5 s
    // vorbei (dann steht das ganze Bild unter Mosaik und die Boxen sind weg). Darum wird in der Seite selbst pausiert, im Augenblick, in dem die Zeit im Fenster liegt.
    const pausiertBei = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1]; const v = document.getElementById('v1'); const t0 = performance.now();
       const schritt = () => { if (v.currentTime > 3.0 && v.currentTime < 4.2) { const n = JSON.parse(document.documentElement.dataset.veilStatus).videoZonenPruefungen; v.pause(); fertig([v.currentTime, n]); } else if (performance.now() - t0 > 20000) fertig(null); else requestAnimationFrame(schritt); };
       schritt();`,
    );
    pruefe(pausiertBei !== null, 'Video kam nie in das Fenster zum Pausieren');
    const vorher = pausiertBei[1]; // Zaehlerstand im selben Augenblick wie die Pause
    await warte(700);
    const nach1 = (await status()).videoZonenPruefungen;
    await warte(1300);
    const nach2 = (await status()).videoZonenPruefungen;
    pruefe(nach1 - vorher >= 1, 'keine Sofortpruefung nach der Pause');
    pruefe(nach2 - nach1 <= 1, `in der Pause weitere Pruefungen (${nach2 - nach1})`);
    const boxen = JSON.parse(await attr('v1', 'data-veil-video-boxen'));
    pruefe(boxen.boxen.length > 0, 'Boxen weg');
    pruefe((await stichproben(800)).filter(scharf).length === 0, 'Waechter scharf in der Pause');
  });

  await test('z16 (E7 A8) MediaSource-Video mit blob:-Adresse: bekommt Zonen wie das Video gleicher Herkunft (Zonen-Modus, Urteil zensiert, Boxen links, Waechter nie scharf)', async () => {
    // Die Kante der Referenz (ohne Erweiterung) misst z1; z16 allein braucht sie: VEIL_NUR=z1,z16.
    pruefe(referenzKante > 1, 'z16: Referenz aus z1 fehlt (z1 muss vorher laufen, VEIL_NUR=z1,z16)');
    await oeffne();
    // Der Film der Seite (WebM aus MediaRecorder) wird ueber eine MediaSource abgespielt: die Quelle des Videos ist eine blob:-Adresse der MediaSource, keine Datei.
    // Aufbau (F1): Puffer im Standardmodus (der Modus "sequence" kuerzt den Film auf 3 s, gemessen); vor dem Abspielen muss er ein einziger durchgehender Bereich ueber die Filmlaenge sein (15-s-Film der Seite), sonst
    // haengt die Wiedergabe an einer Luecke und erreicht die Zonen-Stelle nie (Firefox uebernimmt den MediaRecorder-Film der Seite manchmal luckenhaft).
    // Ist er es nicht, wird der Aufbau neu gemacht (hoechstens 3 Versuche, je Wiederholung eine Logzeile); danach ist der Test rot mit "Aufbau".
    const baueMs = () =>
      driver.executeAsyncScript(
        `const fertig = arguments[arguments.length - 1];
         fetch(window.neueQuelle()).then((r) => r.blob()).then((b) => b.arrayBuffer().then((buf) => {
           const typen = [b.type, 'video/webm; codecs="vp8"', 'video/webm; codecs="vp9"', 'video/webm'];
           const typ = typen.find((t) => t && MediaSource.isTypeSupported(t));
           if (!typ) { fertig({ fehler: 'kein WebM-Typ fuer MediaSource' }); return; }
           const ms = new MediaSource();
           const url = URL.createObjectURL(ms);
           window.__ms = ms;
           window.__sb = null;
           ms.addEventListener('sourceopen', () => {
             const sb = ms.addSourceBuffer(typ);
             window.__sb = sb;
             sb.addEventListener('updateend', () => { if (ms.readyState === 'open') ms.endOfStream(); }, { once: true });
             sb.appendBuffer(buf);
           }, { once: true });
           fertig({ url, typ });
         })).catch((e) => fertig({ fehler: String(e) }));`,
      );
    const pufferLesen = () =>
      driver.executeScript(
        "const sb = window.__sb; const r = []; if (sb) { for (let i = 0; i < sb.buffered.length; i++) r.push([sb.buffered.start(i), sb.buffered.end(i)]); } return { bereiche: r, modus: sb ? sb.mode : null, msRs: window.__ms ? window.__ms.readyState : null, modusFehler: window.__modusFehler || null };",
      );
    let msq = null;
    let aufbauOk = false;
    let letzterPuffer = null;
    let wiederholungen = 0;
    for (let versuch = 1; versuch <= 3 && !aufbauOk; versuch++) {
      if (versuch > 1) {
        // Neu aufnehmen: der Film der Seite steckt je Profil im localStorage; ohne ihn nimmt die Seite beim Neuladen einen frischen auf.
        wiederholungen++;
        await driver.executeScript("Object.keys(localStorage).filter((k) => k.startsWith('video-zonen-3:')).forEach((k) => localStorage.removeItem(k));");
        await oeffne();
      }
      msq = await baueMs();
      pruefe(!msq.fehler && typeof msq.url === 'string' && msq.url.startsWith('blob:'), `z16 Aufbau: MediaSource-Quelle: ${JSON.stringify(msq)}`);
      await neuesVideo({ id: 'v1', quelle: msq.url, abspielen: false });
      let p = null;
      await bis('z16 Aufbau: Puffer fertig', async () => ((p = await pufferLesen()).msRs === 'ended'), 15_000).catch(() => undefined);
      p = await pufferLesen();
      letzterPuffer = p.bereiche;
      const b = p.bereiche;
      aufbauOk = p.msRs === 'ended' && b.length === 1 && b[0][0] <= 0.15 && b[0][1] >= 14.0;
      console.log(`firefox: z16 Aufbau Versuch ${versuch}: ${aufbauOk ? 'durchgehend' : 'LUECKENHAFT'} ${JSON.stringify(p)}`);
    }
    // Die Vorbedingung schaut nur auf die MediaSource, nie auf einen Zustand des Produkts: ein Produktfehler fuehrt nie zum Ueberspringen.
    if (!aufbauOk) throw new Uebersprungen(`Grund Aufbau: der MediaSource-Puffer ist nach 3 Aufnahmen nicht durchgehend (${JSON.stringify(letzterPuffer)}); Aufbau des Tests, nicht das Produkt`);
    console.log(`firefox: z16 Aufbau-Wiederholungen ${wiederholungen}`);
    pruefe((await driver.executeScript("return document.getElementById('v1').src.startsWith('blob:')")) === true, 'z16: Quelle des Videos ist eine blob:-Adresse');
    await driver.executeScript("document.getElementById('v1').play().catch(function () {})");
    await warteZonen().catch(async (f) => {
      const d = await driver.executeScript("const v = document.getElementById('v1'); return { rs: v.readyState, t: v.currentTime, pausiert: v.paused, fehler: v.error ? v.error.code : null, ns: v.networkState, dauer: v.duration, veil: v.getAttribute('data-veil'), modus: v.getAttribute('data-veil-video-modus'), leinwand: v.hasAttribute('data-veil-leinwand'), etikett: v.getAttribute('data-veil-video-etikett'), src: v.src.slice(0, 20) };");
      console.log(`firefox: z16 DIAG ${JSON.stringify(d)} Status ${JSON.stringify(await status())}`);
      throw f;
    });
    pruefe((await attr('v1', 'data-veil-video-modus')) === 'zonen', 'z16: Zonen-Modus');
    await bis('z16 Zeit laeuft', async () => (await ct()) > 2.6, 20_000);
    // Wie z1: dieselben Aussagen und Schwellen.
    await bis('z16 Zeit laeuft', async () => (await ct()) > 2.6, 20_000);
    const s = await stichprobenZustand(900, 4.8, 4);
    const zustaende = JSON.stringify(s.map((b) => [b.rosa, scharf(b) ? 'SCHARF' : '', kurzZustand(b.vor), kurzZustand(b.nach)]));
    console.log(`firefox: z16 DIAG ${zustaende}`);
    pruefe(s.length >= 3, `z16: zu wenige Stichproben (${s.length})`);
    pruefe(s.filter(scharf).length === 0, `z16: Waechter scharf: ${zustaende}`);
    const gueltig = s.filter((b) => imZonenZustand(b, 4.8));
    pruefe(gueltig.length >= 3, `z16: nie lange genug im Zonen-Zustand (${gueltig.length} von ${s.length} Aufnahmen): ${zustaende}`);
    pruefe(gueltig.filter((b) => b.rosa > 150).length / gueltig.length > 0.7, `z16: pinker Rahmen fehlt im Zonen-Zustand: ${zustaende}`);
    const kante = median(gueltig.map((b) => b.kante));
    pruefe(kante >= 0.8 * referenzKante, `z16: rechte Haelfte nicht scharf genug (${kante.toFixed(2)} gegen ${referenzKante.toFixed(2)})`);
    for (const b of gueltig) {
      pruefe(b.nach.boxen?.length > 0, `z16: keine Boxen im Zonen-Zustand: ${JSON.stringify(b.nach)}`);
      for (const k of b.nach.boxen ?? []) pruefe(k[0] + k[2] / 2 < 330, `z16: Box nicht links: ${JSON.stringify(k)}`);
    }
  });

  await test('z9 fremdes http-Video: nie Zonen, ganz verdeckt, Etikett sagt warum', async () => {
    await oeffne();
    await driver.executeAsyncScript(
      "const fertig = arguments[arguments.length - 1]; fetch(window.neueQuelle()).then((r) => r.blob()).then((b) => fetch('/ablage/film.webm', { method: 'POST', body: b, headers: { 'content-type': b.type || 'video/webm' } })).then(() => fertig(true));",
    );
    await neuesVideo({ id: 'f1', quelle: `http://127.0.0.1:${portFremd}/ablage/film.webm` });
    await bis('verdeckt', async () => (await attr('f1', 'data-veil')) === 'verdeckt', 30_000);
    await bis('Position', async () => (await ct('f1')) > 3.5, 30_000);
    pruefe((await attr('f1', 'data-veil-leinwand')) === null, 'Leinwand bei fremdem Video');
    pruefe((await attr('f1', 'data-veil-video-modus')) === null, 'Zonen-Modus bei fremdem Video');
    const etikett = await attr('f1', 'data-veil-video-etikett');
    pruefe(!!etikett && etikett.includes('can’t see inside'), `Etikett fehlt: ${etikett}`);
    pruefe((await stichproben(600)).filter(scharf).length === 0, 'Waechter scharf');
  });

  await test('R1 Treffer, dann saubere Antworten: ganz gedeckt bis die Hysterese frei gibt; R6 frei, dann Treffer: erst verdeckt, Leinwand nach 1000 ms', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await bis('Ende des Testbild-Abschnitts', async () => (await ct()) > 12.2, 40_000);
    const l = await log();
    const folge = l.filter((e) => e.was === 'data-veil' && e.v !== null);
    pruefe(folge[0].v === 'frei' && folge[1].v === 'verdeckt', `Folge ${JSON.stringify(folge.map((e) => e.v))}`);
    const zens = folge.find((e) => e.v === 'zensiert');
    pruefe(zens && zens.t - folge[1].t >= 950, 'Leinwand zu frueh nach dem Blur');
    const schnitt12 = l.find((e) => e.was === 'data-veil-video-modus' && e.v === 'mosaik' && e.ct > 11.9);
    pruefe(!!schnitt12, 'kein Mosaik bei 12 s');
    await warte(1800);
    const danach = (await log()).filter((e) => e.was === 'data-veil-video-modus' && e.t > schnitt12.t);
    pruefe(danach.filter((e) => e.v === 'zonen').length === 0, `Zonen ohne Boxen nach dem Schnitt: ${JSON.stringify(danach.map((e) => [e.v, e.ct]))}`);
  });

  await test('R13a Rueckrufschleife ueber requestAnimationFrame erzwungen, auch bei Bewegung', async () => {
    await oeffne();
    await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ ohneRvfc: true }) }))");
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await bis('Bewegung', async () => (await ct()) > 9.0 && (await ct()) < 10.5, 30_000);
    const s = await stichproben(1000);
    pruefe(s.filter(scharf).length === 0, 'Waechter scharf (rAF)');
    pruefe((await attr('v1', 'data-veil')) === 'zensiert', 'nicht zensiert');
  });

  await test('R13h Untertitel showing: nie Zonen, ganz verdeckt mit Etikett', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await driver.executeScript("const t = document.getElementById('v1').addTextTrack('subtitles', 'Test', 'en'); t.mode = 'showing';");
    await bis('verdeckt', async () => (await attr('v1', 'data-veil')) === 'verdeckt', 6000);
    pruefe((await attr('v1', 'data-veil-leinwand')) === null, 'Leinwand trotz Untertitel');
    pruefe(!!(await attr('v1', 'data-veil-video-etikett')), 'Etikett fehlt');
  });

  await test('R13h2 Hilfsleinwand ohne Flaeche haelt die Zonen nicht auf; mit Flaeche endet die Leinwand: ganz verdeckt (Grund spiegel), nie scharf', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1', leinwand: 'sp1' });
    await warteZonen();
    await bis('Zeit 2,6 s', async () => (await ct()) > 2.6, 20_000);
    pruefe((await attr('v1', 'data-veil')) === 'zensiert' && (await attr('v1', 'data-veil-leinwand')) !== null, 'keine Zonen trotz Hilfsleinwand ohne Flaeche');
    pruefe(!((await status())?.videoZonenRueckfall ?? []).includes('spiegel'), 'Rueckfall spiegel zu frueh');
    // Belegt: die Hilfsleinwand ist gebunden und verdeckt, waehrend das Video Zonen hat.
    await bis('Hilfsleinwand verdeckt', async () => (await attr('sp1', 'data-veil')) === 'verdeckt', 5000);
    pruefe((await attr('v1', 'data-veil')) === 'zensiert', 'Video nicht mehr im Zonen-Zustand vor dem Wechsel');
    pruefe((await ct()) < 10, 'Video zu weit');
    // Proben: mindestens 3, die erste vor dem Groessenwechsel, dann bis zum Rueckfall und danach.
    const proben = [await messe()];
    await driver.executeScript("window.leinwandFlaeche('sp1')");
    const t0 = Date.now();
    while ((await attr('v1', 'data-veil')) !== 'verdeckt' && Date.now() - t0 < 6000) proben.push(await messe());
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'nicht ganz verdeckt nach dem Groessenwechsel');
    proben.push(...(await stichproben(1200)));
    pruefe(proben.length >= 3, `zu wenige Proben: ${proben.length}`);
    pruefe((await attr('v1', 'data-veil-leinwand')) === null, 'Zonen-Leinwand noch da');
    pruefe(((await attr('v1', 'data-veil-video-etikett')) ?? '') !== '', 'kein Etikett');
    pruefe(((await status())?.videoZonenRueckfall ?? []).includes('spiegel'), 'Grund spiegel fehlt');
    pruefe((await attr('sp1', 'data-veil')) === 'verdeckt', `Spiegel nicht verdeckt: ${await attr('sp1', 'data-veil')}`);
    // Belegt: die Leinwand enthaelt wirklich Videobild (nicht einfarbig).
    const vielfarbig = await driver.executeScript(`const c = document.getElementById('sp1'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 4; i < d.length; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) return true; return false;`);
    pruefe(vielfarbig === true, 'Leinwand ist einfarbig');
    pruefe(proben.filter(scharf).length === 0, `scharfe Stichproben: ${proben.filter(scharf).length} von ${proben.length}`);
  });

  await test('R13g Langsam-Rueckfall: ganz verdeckt mit Etikett', async () => {
    await oeffne();
    await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 600 }) }))");
    await neuesVideo({ id: 'v1' });
    await bis('Etikett langsam', async () => ((await attr('v1', 'data-veil-video-etikett')) ?? '').includes('Too slow'), 40_000);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt' && (await attr('v1', 'data-veil-leinwand')) === null, 'nicht ganz verdeckt');
  });

  await test('N1 Sprung weit nach vorn mit nur sauberen Antworten: ganz gedeckt (leer), nie klar; danach frei nach 3 s beobachteter Zeit', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await bis('Testbild-Abschnitt', async () => (await ct()) > 3.4 && (await ct()) < 4.3, 20_000);
    await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ erzwingeSauber: true }) }))");
    await driver.executeScript("document.getElementById('v1').currentTime = 5.5");
    const folge = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 2000) {
      const b = await attr('v1', 'data-veil-video-boxen');
      folge.push(`${(await attr('v1', 'data-veil-video-modus')) ?? 'null'}/${b ? JSON.parse(b).grund ?? '' : ''}`);
      await warte(100);
    }
    const ab = folge.slice(Math.max(0, folge.findIndex((f) => f.startsWith('mosaik'))));
    pruefe(ab.filter((f) => f.startsWith('zonen') || f.startsWith('null')).length === 0, `nicht gedeckt: ${JSON.stringify(folge)}`);
    pruefe(ab.some((f) => f === 'mosaik/leer'), `nie leer gehalten: ${JSON.stringify(folge)}`);
    await bis('frei nach 3 s', async () => (await attr('v1', 'data-veil')) === 'frei', 9000);
  });

  await test('N2 Rundlauf ueber der Grenze (Antwort 280 ms verzoegert): sauberer Rueckfall mit Etikett', async () => {
    await oeffne();
    await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ videoVerzoegerungMs: 280 }) }))");
    await neuesVideo({ id: 'v1' });
    await bis('Etikett langsam', async () => ((await attr('v1', 'data-veil-video-etikett')) ?? '').includes('Too slow'), 40_000);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt' && (await attr('v1', 'data-veil-leinwand')) === null, 'nicht ganz verdeckt');
  });

  await test('N3 Erste-Bild-Frist: unsichtbar gewordenes Video loest keine Stoerung aus, sichtbar wieder schon', async () => {
    await oeffne();
    await driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ malenAus: true }) }))");
    await neuesVideo({ id: 'v1' });
    // E3a (P8): ohne gemaltes Bild (malenAus) kommen Leinwand-Attribut und "zensiert" nicht; die Leinwand steht (Modus im Testhaken), das Video bleibt "verdeckt".
    await bis('Leinwand', async () => (await attr('v1', 'data-veil-video-modus')) !== null, 30_000);
    await driver.executeScript('window.scrollTo(0, 1500)');
    await warte(1800);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'Stoerung trotz unsichtbarem Video');
    const rf = async () => JSON.parse(await driver.executeScript('return document.documentElement.dataset.veilStatus'))?.videoZonenRueckfall ?? [];
    pruefe(!(await rf()).includes('keine Bilder'), 'Rueckfall trotz unsichtbarem Video');
    pruefe((await attr('v1', 'data-veil-leinwand')) === null, 'Leinwand-Attribut ohne gemaltes Bild (P8)');
    await driver.executeScript('window.scrollTo(0, 0)');
    await bis('Stoerung nach dem Sichtbarwerden', async () => (await rf()).includes('keine Bilder'), 6000);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'nach der Stoerung nicht verdeckt');
  });

  await test('z11 Pause der Erweiterung: alles weg, danach wieder Zonen', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await setze({ pause: true });
    await bis('Leinwand weg', async () => (await attr('v1', 'data-veil-leinwand')) === null, 5000);
    pruefe((await attr('v1', 'data-veil')) === null, 'data-veil nach der Pause');
    const huellen = await driver.executeScript("return document.querySelectorAll('#platz > div').length");
    pruefe(huellen === 1, `Host der Leinwand noch da (${huellen} Divs)`);
    await setze({ pause: false });
    await warteZonen();
  });

  // Lagewecker (src/schleier/lagewecker.ts): in der Pause kommt kein neues Bild; macht die Seite den Behaelter dann zum Bezug, liegt der Host der
  // Leinwand spaetestens im zweiten Bild wieder genau auf dem Video, ohne auf den Lage-Takt (400 ms) zu warten. Gemessen im rAF des dritten Bildes danach.
  await test('F Leinwand in der Pause: Behaelter wird Bezug, Host spaetestens im zweiten Bild genau auf dem Video', async () => {
    await oeffne();
    await driver.executeScript(`window.__fehler = []; addEventListener('error', (e) => window.__fehler.push(String(e.message || e.type)));
      document.getElementById('platz').style.cssText = 'position:static;margin-left:40px;margin-top:24px'; return true;`);
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await driver.executeScript("document.getElementById('v1').pause(); return true;");
    await warte(1500);
    const m = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const v = document.getElementById('v1'); const host = v.nextElementSibling;
       const abw = () => { const h = host.getBoundingClientRect(); const r = v.getBoundingClientRect();
         return Math.max(Math.abs(h.x - r.x), Math.abs(h.y - r.y), Math.abs(h.width - r.width), Math.abs(h.height - r.height)); };
       const vorher = abw();
       document.getElementById('platz').style.position = 'relative';
       const bilder = [];
       const weg = abw(); // sofort nach der Aenderung im selben Task: kein Takt kann dazwischen legen
     const schritt = () => { bilder.push(abw()); if (bilder.length < 3) requestAnimationFrame(schritt); else fertig({ vorher, bilder, weg, pausiert: v.paused }); };
       requestAnimationFrame(schritt);`,
    );
    console.log(`firefox video-zonen F: vorher ${m.vorher}, Bild 1..3 ${m.bilder.join(' ')}`);
    pruefe(m.pausiert, 'Video pausiert');
    pruefe(m.vorher <= 0.5, `vorher genau (${m.vorher})`);
    pruefe(m.weg > 2, `die Aenderung legt Host und Video auseinander (${m.weg})`);
    pruefe(m.bilder[2] <= 0.5, `Host im zweiten Bild genau auf dem Video (${m.bilder.join(' ')})`);
    const f = await driver.executeScript('return window.__fehler || null;');
    pruefe(Array.isArray(f) && f.length === 0, `kein error am Fenster (${JSON.stringify(f)})`);
    pruefe((await attr('v1', 'data-veil-leinwand')) !== null, 'Leinwand liegt noch');
  });

  // Lagewecker, Ruhe mit stehender Leinwand: Video in Pause, Zonen-Leinwand aktiv. 1,5 s nach dem letzten Anlass schlaeft der Wecker und sein
  // Bildzaehler steht (Testhaken data-veil-lagewecker): eigene Takt-Schreiber auf dem Video duerfen ihn nicht wach halten.
  await test('H Ruhe mit stehender Leinwand: der Lagewecker schlaeft', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1' });
    await warteZonen();
    await driver.executeScript("document.getElementById('v1').pause(); return true;");
    await warte(1000);
    // Ein Anlass der Seite weckt ihn sicher einmal; danach muss er von selbst wieder einschlafen.
    await driver.executeScript("document.body.setAttribute('data-anlass', '1'); return true;");
    await warte(1500);
    const lies = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-lagewecker')")) ?? 'null');
    const w1 = await lies();
    await warte(1500);
    const w2 = await lies();
    console.log(`firefox video-zonen H: ${JSON.stringify([w1, w2])}`);
    pruefe((await attr('v1', 'data-veil-leinwand')) !== null, 'Leinwand liegt');
    pruefe((w1?.bilder ?? 0) > 0, `der Anlass hat den Wecker geweckt (${JSON.stringify(w1)})`);
    pruefe(w1?.wach === false && w2?.wach === false, `Wecker schlaeft 1,5 s nach dem Anlass bei stehender Leinwand (${JSON.stringify([w1, w2])})`);
    pruefe(w2?.bilder === w1?.bilder, `Bildzaehler steht (${JSON.stringify([w1, w2])})`);
  });

  // Groessen-Uebergang des Videos (640 x 360 nach 480 x 270 in 300 ms), in Pause und laufend: je Bild nie leer gemalt (Testhaken data-veil-video-leer),
  // Host hoechstens 1 px neben dem Video. Gemessen in der ResizeObserver-Phase: Firefox ruft die Beobachter der Seite vor denen des Content-Scripts,
  // darum misst ein MutationObserver am Host neu, wenn unser Legen danach im selben Bild kam (Video-Rechteck unveraendert). Der Vergleich im naechsten
  // rAF taugt bei laufendem Video nicht: der Bild-Rueckruf (rvfc, vor dem rAF) legt den Host dann schon fuer das naechste Bild.
  for (const art of ['Pause', 'laufend']) {
    await test(`G Groessen-Uebergang ${art}: Leinwand nie leer gemalt, Host hoechstens 1 px neben dem Video`, async () => {
      await oeffne();
      await driver.executeScript(`window.__fehler = []; addEventListener('error', (e) => window.__fehler.push(String(e.message || e.type))); return true;`);
      await neuesVideo({ id: 'v1' });
      await warteZonen();
      if (art === 'Pause') {
        await driver.executeScript("document.getElementById('v1').pause(); return true;");
        await warte(600);
      }
      const m = await driver.executeAsyncScript(
        `const fertig = arguments[arguments.length - 1];
         const v = document.getElementById('v1'); const host = v.nextElementSibling;
         const leer0 = Number(v.getAttribute('data-veil-video-leer') || 0);
         const werte = []; let wert = null; let gemalt = null;
         const abw = (r) => { const h = host.getBoundingClientRect();
           return Math.max(Math.abs(h.x - r.x), Math.abs(h.y - r.y), Math.abs(h.width - r.width), Math.abs(h.height - r.height)); };
         const ro = new ResizeObserver(() => { gemalt = v.getBoundingClientRect(); wert = abw(gemalt); });
         const mo = new MutationObserver(() => { if (!gemalt) return; const r = v.getBoundingClientRect();
           if (Math.abs(r.x - gemalt.x) + Math.abs(r.y - gemalt.y) + Math.abs(r.width - gemalt.width) + Math.abs(r.height - gemalt.height) < 0.01) wert = abw(r); });
         mo.observe(host, { attributes: true });
         let laeuft = true;
         v.addEventListener('transitionend', () => (laeuft = false));
         v.style.transition = 'width 300ms linear, height 300ms linear';
         void v.offsetWidth;
         v.style.width = '480px'; v.style.height = '270px';
         let nach = 0;
         const schritt = () => {
           if (wert !== null) werte.push(wert);
           wert = null; gemalt = null;
           ro.unobserve(v); ro.observe(v);
           if (!laeuft && ++nach > 3) return mo.disconnect(), fertig({ bilder: werte.length, max: Math.max(...werte), leer: Number(v.getAttribute('data-veil-video-leer') || 0) - leer0,
             breite: Math.round(v.getBoundingClientRect().width), pausiert: v.paused });
           requestAnimationFrame(schritt);
         };
         requestAnimationFrame(schritt);`,
      );
      console.log(`firefox video-zonen G ${art}: ${JSON.stringify(m)}`);
      pruefe(m.pausiert === (art === 'Pause'), `Pause-Zustand (${m.pausiert})`);
      pruefe(m.breite === 480 && m.bilder > 8, `Uebergang gelaufen (${JSON.stringify(m)})`);
      pruefe(m.leer === 0, `leer gemalte Bilder (${m.leer})`);
      pruefe(m.max <= 1, `groesste Abweichung Host gegen Video (${m.max})`);
      const f = await driver.executeScript('return window.__fehler || null;');
      pruefe(Array.isArray(f) && f.length === 0, `kein error am Fenster (${JSON.stringify(f)})`);
      pruefe((await attr('v1', 'data-veil-leinwand')) !== null, 'Leinwand liegt noch');
    });
  }

  await test('z12 video ganz: wie heute, nie Leinwand', async () => {
    await oeffne();
    await setze({ video: 'ganz' });
    await neuesVideo({ id: 'v1' });
    await bis('verdeckt', async () => (await attr('v1', 'data-veil')) === 'verdeckt', 30_000);
    await bis('Position', async () => (await ct()) > 4.5, 30_000);
    pruefe((await attr('v1', 'data-veil-leinwand')) === null && (await attr('v1', 'data-veil-video-modus')) === null, 'Leinwand im Modus ganz');
    const huellen = await driver.executeScript("return document.querySelectorAll('#platz > div').length");
    pruefe(huellen === 1, `zusaetzlicher Host (${huellen} Divs)`);
    pruefe((await stichproben(800)).filter(scharf).length === 0, 'Waechter scharf');
  });

  await test('z14 Video mit controls: nie Zonen', async () => {
    await oeffne();
    await neuesVideo({ id: 'v1', controls: true });
    await bis('verdeckt', async () => (await attr('v1', 'data-veil')) === 'verdeckt', 30_000);
    await warte(2500);
    pruefe((await attr('v1', 'data-veil-leinwand')) === null, 'Leinwand bei controls');
    pruefe(!!(await attr('v1', 'data-veil-video-etikett')), 'Etikett fehlt');
  });

  // ---------- Presets im Video (Auftrag 4) ----------
  // Pixeltests je Preset-Gruppe wie in tests/chromium/video-zonen.spec.ts (P1 bis P9): Referenz (Pause an) und Zensur im stillen Abschnitt des Films
  // (2 bis 5 s), verglichen in den wirklich gemalten Flaechen (`flaechen` in data-veil-video-boxen). Stichproben statt jedes Bildes.
  // Synthetische Wort-Themen fuer die Tests (keine echten Woerter): alpha schmal, beta breit; die Breite des Wortes auf der Flaeche zeigt das Thema
  const PACK_WOERTER = {
    themen: [
      { id: 'alpha', titel: 'Alpha', woerter: ['I', '!', '1', 'L', 'J'] },
      { id: 'beta', titel: 'Beta', woerter: ['WWWWW', 'WWWWWW', 'WWWWWWW', 'WWWWWWWW', 'WWWWWWWWW'] },
    ],
  };
  const KOERPER = '_DSC6278.JPG';
  const GESICHT = 'sfw-001-portraet.jpg';
  const PATCH_GESICHT = 'sfw-003-portraet.jpg';
  const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
  const ALLE_ZONEN = ['eyes', 'mouth', 'face', 'head', ...BEDECKBAR];
  const zonenNur = (an) => Object.fromEntries(ALLE_ZONEN.map((n) => [n, BEDECKBAR.includes(n) ? { an: an.includes(n), bedeckt: true } : { an: an.includes(n) }]));
  const istRosa = (r, g, b) => r > 225 && b - g > 20 && g < 215;
  const pix = async (png) => {
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { daten: data, b: info.width, h: info.height };
  };
  const bild = async () => pix(Buffer.from(await driver.takeScreenshot(), 'base64'));
  // `andere`: die uebrigen gemalten Flaechen derselben Aufnahme. Rosa, das in einer von ihnen liegt (2 Bildpunkte Rand), gehoert zu ihr (ihr Wort, ihr Rahmen)
  // und zaehlt weder als Rahmen noch als Wort dieser Flaeche (Wackler Session 20: das Wort einer Nachbarflaeche lag im Ring).
  function kenn(ref, aus, box, inset = 0, andere = []) {
    const [bx, by, bw, bh] = box;
    let n = 0;
    let dunkel = 0;
    let summe = 0;
    let wort = 0;
    let rahmen = 0;
    const RING = 6;
    const fremd = (x, y) => andere.some((o) => o !== box && x >= o[0] - 2 && x < o[0] + o[2] + 2 && y >= o[1] - 2 && y < o[1] + o[3] + 2);
    for (let y = Math.max(0, by - RING); y < Math.min(aus.h, by + bh + RING); y++) {
      for (let x = Math.max(0, bx - RING); x < Math.min(aus.b, bx + bw + RING); x++) {
        const i = (y * aus.b + x) * 3;
        const r = aus.daten[i];
        const g = aus.daten[i + 1];
        const b = aus.daten[i + 2];
        const innen = x >= bx && x < bx + bw && y >= by && y < by + bh;
        const abstand = Math.min(Math.abs(x - bx), Math.abs(x - (bx + bw - 1)), Math.abs(y - by), Math.abs(y - (by + bh - 1)));
        if (istRosa(r, g, b) && !(andere.length > 0 && fremd(x, y))) {
          if (!innen || abstand <= RING) rahmen++;
          else wort++;
        }
        if (innen && x >= bx + inset && x < bx + bw - inset && y >= by + inset && y < by + bh - inset) {
          n++;
          if (r < 60 && g < 60 && b < 60) dunkel++;
          summe += (Math.abs(r - ref.daten[i]) + Math.abs(g - ref.daten[i + 1]) + Math.abs(b - ref.daten[i + 2])) / 3;
        }
      }
    }
    return { n, dunkel: dunkel / Math.max(1, n), wort, rahmen, mittel: summe / Math.max(1, n) };
  }
  function ausserhalb(ref, aus, flaechen) {
    let n = 0;
    let summe = 0;
    for (let y = 0; y < 360; y++) {
      for (let x = 0; x < 320; x++) {
        if (flaechen.some(([bx, by, bw, bh]) => x >= bx - 8 && x < bx + bw + 8 && y >= by - 8 && y < by + bh + 8)) continue;
        if (x < 100 && y > 315) continue;
        const i = (y * aus.b + x) * 3;
        summe += (Math.abs(aus.daten[i] - ref.daten[i]) + Math.abs(aus.daten[i + 1] - ref.daten[i + 1]) + Math.abs(aus.daten[i + 2] - ref.daten[i + 2])) / 3;
        n++;
      }
    }
    return summe / Math.max(1, n);
  }
  function kante(aus, box, inset) {
    const [bx, by, bw, bh] = box;
    let n = 0;
    let summe = 0;
    for (let y = by + inset; y < by + bh - inset; y++) {
      for (let x = bx + inset; x < bx + bw - inset - 1; x++) {
        const i = (y * aus.b + x) * 3;
        summe += (Math.abs(aus.daten[i] - aus.daten[i + 3]) + Math.abs(aus.daten[i + 1] - aus.daten[i + 4]) + Math.abs(aus.daten[i + 2] - aus.daten[i + 5])) / 3;
        n++;
      }
    }
    return summe / Math.max(1, n);
  }
  function wortMaske(aus, box) {
    const [bx, by, bw, bh] = box;
    const m = new Set();
    for (let y = by + 8; y < by + bh - 8; y++) for (let x = bx + 8; x < bx + bw - 8; x++) {
      const i = (y * aus.b + x) * 3;
      if (istRosa(aus.daten[i], aus.daten[i + 1], aus.daten[i + 2])) m.add(y * aus.b + x);
    }
    return m;
  }
  function wortBreite(aus, box, andere = []) {
    const [bx, by, bw, bh] = box;
    let min = Infinity;
    let max = -Infinity;
    const fremd = (x, y) => andere.some((o) => o !== box && x >= o[0] - 2 && x < o[0] + o[2] + 2 && y >= o[1] - 2 && y < o[1] + o[3] + 2);
    for (let y = by + 6; y < by + bh - 6; y++) for (let x = bx + 6; x < bx + bw - 6; x++) {
      const i = (y * aus.b + x) * 3;
      if (istRosa(aus.daten[i], aus.daten[i + 1], aus.daten[i + 2]) && !(andere.length > 0 && fremd(x, y))) {
        min = Math.min(min, x);
        max = Math.max(max, x);
      }
    }
    return max >= min ? max - min + 1 : 0;
  }
  function relMaske(aus, box) {
    const [bx, by, bw, bh] = box;
    const cx = Math.round(bx + bw / 2);
    const cy = Math.round(by + bh / 2);
    const m = new Set();
    for (const k of wortMaske(aus, box)) m.add((Math.floor(k / aus.b) - cy + 500) * 1000 + ((k % aus.b) - cx + 500));
    return m;
  }
  function deckung(a, b, breite, tol = 2) {
    let treffer = 0;
    for (const p of a) {
      let da = false;
      for (let dy = -tol; dy <= tol && !da; dy++) for (let dx = -tol; dx <= tol && !da; dx++) if (b.has(p + dy * breite + dx)) da = true;
      if (da) treffer++;
    }
    return treffer / Math.max(1, a.size);
  }
  const anteilInHuelle = (t, huellen) =>
    Math.max(
      ...huellen.map((h) => {
        const b = Math.max(0, Math.min(t[0] + t[2], h[0] + h[2]) - Math.max(t[0], h[0]));
        const hh = Math.max(0, Math.min(t[1] + t[3], h[1] + h[3]) - Math.max(t[1], h[1]));
        return (b * hh) / Math.max(1, t[2] * t[3]);
      }),
    );
  const naechste = (v, art, bezug) => {
    let best = null;
    let dist = Infinity;
    v.flaechen.forEach((f, i) => {
      if (v.arten[i] !== art) return;
      const d = Math.hypot(f[0] + f[2] / 2 - (bezug[0] + bezug[2] / 2), f[1] + f[3] / 2 - (bezug[1] + bezug[3] / 2));
      if (d < dist) {
        dist = d;
        best = f;
      }
    });
    return best;
  };
  const groesste = (v, art) => {
    let best = null;
    v.flaechen.forEach((f, i) => {
      if (v.arten[i] === art && (!best || f[2] * f[3] > best[2] * best[3])) best = f;
    });
    return best;
  };
  // Groesste Flaeche der Art, die keine andere Flaeche schneidet (mit dem Ring von kenn, 6 Bildpunkte, plus 2) und mindestens halb so gross ist wie die groesste
  // (kleine Flaechen tragen ein kleines Wort); gibt es keine, die groesste (dann nimmt kenn mit `andere` das Rosa der Nachbarn aus).
  const groessteFrei = (v, art) => {
    const gr = groesste(v, art);
    let best = null;
    v.flaechen.forEach((f, i) => {
      if (v.arten[i] !== art || !gr || f[2] * f[3] < 0.5 * gr[2] * gr[3]) return;
      const frei = v.flaechen.every((o) => o === f || o[0] >= f[0] + f[2] + 8 || o[0] + o[2] <= f[0] - 8 || o[1] >= f[1] + f[3] + 8 || o[1] + o[3] <= f[1] - 8);
      if (frei && (!best || f[2] * f[3] > best[2] * best[3])) best = f;
    });
    return best ?? gr;
  };
  const lies = async () => {
    const roh = await attr('v1', 'data-veil-video-boxen');
    return roh ? JSON.parse(roh) : null;
  };
  async function oeffneBild(satz, name, abfrage = 'ohne=1&kurz=1') {
    await driver.get(`${basis}/video-zonen.html?satz=${satz}&bild=${encodeURIComponent(name)}${abfrage ? `&${abfrage}` : ''}`);
    await bis('Film bereit', () => driver.executeScript('return document.documentElement.dataset.filmBereit ?? null'), 90_000);
  }
  // `von` bis `bis`: Fenster der Medienzeit (das Bild steht in 2 bis 5 s still). Firefox braucht nach einem Neustart der Leinwand laenger bis zu den Zonen (Blur, dann Zonen),
  // darum nehmen die Faelle nach einem Wechsel ein weiteres Fenster.
  async function augenblick(art, von = 2.6, bis_ = 4.8) {
    let diag = null;
    try {
      return await augenblick1(art, von, bis_, (d) => { diag = d; });
    } catch (fehler) {
      // Die Angaben fuer die Fehlersuche erst jetzt holen (je Abfrage kostet jeder Aufruf Zeit, die den Augenblick verpasst)
      const extra = await driver.executeScript('const v = document.getElementById("v1"); return [v.currentTime, v.paused, document.hidden, [...document.fonts].map((f) => f.family + ":" + f.status).join("|")]').catch(() => null);
      throw new Error(`${fehler.message}; zuletzt gesehen: ${JSON.stringify({ ...diag, extra, v: await lies(), etikett: await attr('v1', 'data-veil-video-etikett'), rueckfall: (await status())?.videoZonenRueckfall })}`);
    }
  }
  async function augenblick1(art, von, bis_, merke) {
    return bis('stimmiger Augenblick', async () => {
      const modus = await attr('v1', 'data-veil-video-modus');
      const veil = await attr('v1', 'data-veil');
      merke({ modus, veil });
      if (modus !== 'zonen' || veil !== 'zensiert') return null;
      const vor = await lies();
      if (!vor || vor.ansicht !== 'zonen' || vor.arten.length === 0 || (art && !art(vor.arten)) || vor.mt < von || vor.mt > bis_) return null;
      const aus = await bild();
      const nach = await lies();
      const gleich = !!nach && nach.flaechen.length === vor.flaechen.length && nach.flaechen.every((f, i) => f.every((x, j) => Math.abs(x - vor.flaechen[i][j]) <= 6));
      if (!nach || nach.mt > bis_ + 0.4 || !gleich || JSON.stringify(nach.arten) !== JSON.stringify(vor.arten) || (await attr('v1', 'data-veil')) !== 'zensiert') return null;
      return { v: vor, aus };
    }, 90_000);
  }
  async function messePreset(o) {
    await oeffneBild(o.satz, o.bild);
    await setze({ preset: o.preset, augenbalken: false, zonen: zonenNur(o.an), rand: 0.15, schwelle: 0.1, pause: true, video: 'zonen', ...(o.extra ?? {}) });
    await neuesVideo({ id: 'v1' });
    await bis('stiller Abschnitt', async () => (await ct()) > 2.9 && (await ct()) < 4.0, 30_000);
    const ref = await bild();
    await setze({ pause: false });
    const { v, aus } = await augenblick(o.art);
    console.log(`firefox: ${o.preset} (${o.bild}): Zeichenarten ${JSON.stringify(v.arten)}, Flaechen ${JSON.stringify(v.flaechen)}`);
    return { ref, aus, v };
  }

  // Erweiterungsseiten (Pack importieren): wie tests/firefox/presets.test.mjs
  async function oeffneErw(seite) {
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
  }
  async function schliesse() {
    const alle = await driver.getAllWindowHandles();
    if (alle.length > 1) {
      await driver.close();
      await driver.switchTo().window((await driver.getAllWindowHandles())[0]);
    }
    // Der Tab der Testseite muss im Vordergrund sein: in einem Hintergrund-Tab laeuft kein Video (Takt gedrosselt, `document.hidden`)
    await driver.setContext(firefox.Context.CHROME);
    try {
      await driver.executeScript(`const w = Services.wm.getMostRecentWindow('navigator:browser'); w.gBrowser.selectedTab = w.gBrowser.tabs[0];`);
    } finally {
      await driver.setContext(firefox.Context.CONTENT);
    }
  }
  const imSeitenkontext = async (code) => {
    const text = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1];
       const api = (window.wrappedJSObject && window.wrappedJSObject.browser) || window.browser || window.chrome;
       const abschluss = (w) => fertig(JSON.stringify(w === undefined ? null : w));
       Promise.resolve((async () => { ${code} })()).then(abschluss, (e) => abschluss({ fehlerText: String(e) }));`,
    );
    return JSON.parse(text);
  };
  const sichtbar = async (css) => {
    const e = await driver.findElements(By.css(css));
    return e.length > 0 && (await e[0].isDisplayed());
  };
  async function importierePack(pfad) {
    await oeffneErw('options.html');
    await bis('Optionsseite bereit', async () => (await driver.findElements(By.css('#datei'))).length > 0, 30_000);
    await driver.findElement(By.css('#datei')).sendKeys(pfad);
    await bis('Lizenz', () => sichtbar('#lizenz-block'));
    await driver.findElement(By.css('#annehmen')).click();
    await bis('Pack da', async () => (await driver.findElement(By.css('#pack-titel')).getText()).includes('Dummy pack'), 60_000);
    const scan = await imSeitenkontext(`return JSON.parse(JSON.stringify(await api.runtime.sendMessage({ ziel: 'erkenner', typ: 'gesichtsscan' })));`);
    await schliesse();
    return scan;
  }
  async function entfernePack() {
    await oeffneErw('options.html');
    await bis('Optionsseite bereit', async () => (await driver.findElements(By.css('#pack-status'))).length > 0, 30_000);
    await bis('Stand der Seite', async () => /Pack in place|No pack yet/.test(await driver.findElement(By.css('#pack-status')).getText()));
    if (await sichtbar('#entfernen')) {
      await driver.findElement(By.css('#entfernen')).click();
      await bis('Rueckfrage', () => sichtbar('#entfernen-frage'));
      await driver.findElement(By.css('#entfernen-ja')).click();
    }
    await bis('Pack entfernt', async () => (await driver.findElement(By.css('#pack-status')).getText()).includes('No pack yet'));
    await schliesse();
  }
  const ordner = await mkdtemp(path.join(tmpdir(), 'veil-ff-video-presets-'));

  await test('P1 mosaik und blur im Video: Rahmen nur beim Mosaik, ausserhalb unveraendert', async () => {
    const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mosaik', an: BEDECKBAR, art: (a) => a.includes('mosaik') });
    pruefe(m.v.arten.every((a) => a === 'mosaik'), `Arten ${m.v.arten}`);
    const k = kenn(m.ref, m.aus, m.v.flaechen[0], 0);
    pruefe(k.rahmen > Math.min(m.v.flaechen[0][2], m.v.flaechen[0][3]) * 2, `pinker Rahmen fehlt (${k.rahmen})`);
    pruefe(k.mittel > 8, `Mosaik hat nichts veraendert (${k.mittel})`);
    pruefe(ausserhalb(m.ref, m.aus, m.v.flaechen) < 6, `ausserhalb veraendert (${ausserhalb(m.ref, m.aus, m.v.flaechen)})`);
    const b = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'blur', an: BEDECKBAR, art: (a) => a.length > 0 && a.every((x) => x === 'blur') });
    const kb = kenn(b.ref, b.aus, b.v.flaechen[0], 3);
    pruefe(kb.rahmen < 10, `Blur hat einen Rahmen (${kb.rahmen})`);
    pruefe(kb.mittel > 5, `Blur hat nichts veraendert (${kb.mittel})`);
  });

  await test('P2 mosaik-wort im Video: Wort "MIA" ohne Pack auf Mosaik mit Unterlage und Rahmen', async () => {
    const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mosaik-wort', an: BEDECKBAR, art: (a) => a.includes('mosaik-wort') });
    const mo = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mosaik', an: BEDECKBAR, art: (a) => a.includes('mosaik') });
    const f = groesste(m.v, 'mosaik-wort');
    const k = kenn(m.ref, m.aus, f, 0);
    const km = kenn(mo.ref, mo.aus, groesste(mo.v, 'mosaik'), 0);
    console.log(`firefox: P2 mosaik-wort ${JSON.stringify(k)} gegen mosaik ${JSON.stringify(km)}`);
    pruefe(k.rahmen > Math.min(f[2], f[3]) * 2 * 0.8, `Rahmen (${k.rahmen})`);
    pruefe(k.wort - km.wort > 80, `das Wort fehlt (${k.wort} gegen ${km.wort})`);
  });

  await test('P6 augenbalken (Schalter Eye bar, E4c; alle Zonen aus): nur schwarze Balken; zensurbalken: Augen Balken, Gesicht schwarz', async () => {
    const a = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mosaik', an: [], extra: { augenbalken: true }, art: (x) => x.includes('balken') });
    pruefe(a.v.arten.every((x) => x === 'balken'), `Arten ${a.v.arten}`);
    for (const f of a.v.flaechen) {
      pruefe(kenn(a.ref, a.aus, f, Math.round(Math.min(f[2], f[3]) * 0.25)).dunkel > 0.95, `Balken ${f} nicht schwarz`);
      pruefe(kenn(a.ref, a.aus, f, 0).rahmen < 10, 'Balken mit Rahmen');
      pruefe(f[2] > f[3], `Balken ${f} nicht breiter als hoch`);
    }
    pruefe(ausserhalb(a.ref, a.aus, a.v.flaechen) < 6, 'ausserhalb der Balken veraendert');
    const z = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'zensurbalken', an: ['face'], art: (x) => x.includes('balken') && x.includes('schwarz') });
    for (const art of ['balken', 'schwarz']) {
      const f = groesste(z.v, art);
      pruefe(kenn(z.ref, z.aus, f, Math.round(Math.min(f[2], f[3]) * 0.25)).dunkel > 0.95, `zensurbalken ${art} nicht schwarz`);
    }
  });

  await test('P7 person-mosaik und person-blur: die Huelle deckt die Zonen-Flaechen, eine Flaeche je Person', async () => {
    const einzeln = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mosaik', an: ['feet'], art: (x) => x.includes('mosaik') });
    const teile = einzeln.v.flaechen;
    for (const [preset, art] of [['person-mosaik', 'mosaik'], ['person-blur', 'blur']]) {
      const p = await messePreset({ satz: 'nsfw', bild: KOERPER, preset, an: ['feet'], art: (x) => x.length > 0 && x.every((y) => y === art) });
      const huellen = p.v.flaechen;
      const flaecheH = huellen.reduce((s2, f) => s2 + f[2] * f[3], 0);
      const flaecheT = teile.reduce((s2, f) => s2 + f[2] * f[3], 0);
      console.log(`firefox: P7 ${preset}: ${huellen.length} Huellen (${flaecheH} px) gegen ${teile.length} Zonen-Flaechen (${flaecheT} px)`);
      pruefe(flaecheH > flaecheT, `${preset}: Huelle nicht groesser als die Zone`);
      // Die Zonen-Flaechen stammen aus einem eigenen Lauf (andere Aufnahme des Films, die Erkennung schwankt um einzelne Flaechen): die groesste Zone liegt ganz in einer Huelle
      const grosse = [...teile].sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
      pruefe(anteilInHuelle(grosse, huellen) > 0.95, `${preset}: die groesste Zone ${grosse} liegt nicht in einer Huelle ${JSON.stringify(huellen)}`);
      pruefe(kenn(p.ref, p.aus, huellen[0], 3).mittel > 5, `${preset}: Huelle nicht veraendert`);
      pruefe(ausserhalb(p.ref, p.aus, huellen) < 6, `${preset}: ausserhalb veraendert`);
    }
  });

  // E3b (Entscheidung 268, Punkt 4): "ganz" folgt dem Stil des Presets; mit Zensurbalken ist das ganze Bild schwarz, weiter ohne Rahmen (vorher: immer Mosaik).
  await test('P9 Rueckfall "ganzes Bild" folgt dem Stil des Presets: mit Zensurbalken schwarz, nie Rahmen', async () => {
    await oeffneBild('sfw', GESICHT);
    await setze({ preset: 'zensurbalken', zonen: zonenNur(['face']), rand: 0.15, schwelle: 0.1, pause: false, video: 'zonen' });
    await neuesVideo({ id: 'v1' });
    const g = await bis('ganzes Bild', async () => {
      const v = await lies();
      if (!v || v.ansicht !== 'ganz') return null;
      const png = await bild();
      const nach = await lies();
      if (!nach || nach.ansicht !== 'ganz') return null;
      let dunkel = 0;
      let rosa = 0;
      let n = 0;
      for (let y = 0; y < 360; y++) for (let x = 0; x < 640; x++) {
        if (x < 100 && y > 315) continue;
        const i = (y * png.b + x) * 3;
        n++;
        if (png.daten[i] < 12 && png.daten[i + 1] < 12 && png.daten[i + 2] < 12) dunkel++;
        if (png.daten[i] > 240 && Math.abs(png.daten[i + 1] - 79) < 14 && Math.abs(png.daten[i + 2] - 163) < 14) rosa++;
      }
      return { dunkel: dunkel / n, rosa };
    }, 60_000);
    console.log(`firefox: P9 ganzes Bild: ${JSON.stringify(g)}`);
    pruefe(g.dunkel > 0.85, `das ganze Bild ist nicht schwarz, es soll im Stil des Presets (Zensurbalken) gedeckt sein (${g.dunkel})`);
    pruefe(g.rosa < 20, `Rahmen im ganzen Bild (${g.rosa})`);
  });

  await test('P10 Spur verloren und neu angelegt (neue Szene durch einen kleinen Sprung im stillen Bild): neue Kennung, dasselbe Motiv, also dasselbe Wort und Gesicht', async () => {
    await oeffneBild('sfw', GESICHT);
    await setze({ preset: 'mosaik', zonen: zonenNur(['face']), rand: 0.15, schwelle: 0.1, pause: false, video: 'zonen' });
    await neuesVideo({ id: 'v1' });
    // Sobald die Leinwand im stillen Abschnitt Zonen zeigt: in der Seite anhalten (im selben Augenblick, in dem die Zeit im Fenster liegt).
    await bis('Zonen im stillen Abschnitt, angehalten', async () => {
      if ((await attr('v1', 'data-veil')) !== 'zensiert') return false;
      const v = await lies();
      if (!v || v.ansicht !== 'zonen' || v.arten.length === 0) return false;
      return driver.executeScript("const el = document.getElementById('v1'); if (el.currentTime < 2.5 || el.currentTime > 5.0) return false; el.pause(); return true;");
    }, 90_000);
    // Ein ruhiger Stand: Zonen mit denselben Kennungen in zwei Lesungen nacheinander.
    const v0 = await bis('ruhiger Stand', async () => {
      const a = await lies();
      await warte(300);
      const b = await lies();
      if (!a || !b || b.ansicht !== 'zonen' || b.arten.length === 0 || JSON.stringify(a.ids) !== JSON.stringify(b.ids)) return null;
      return b;
    }, 30_000);
    pruefe(Array.isArray(v0.motive) && v0.motive.length === v0.ids.length, `Testhaken ohne motive (${JSON.stringify(v0)})`);
    // Kleiner Sprung im stillen Bild: neue Szene, alle Spuren fallen weg, die naechste Antwort legt neue Spuren an derselben Stelle an.
    await driver.executeScript("const el = document.getElementById('v1'); el.currentTime = Math.min(5.4, el.currentTime + 0.3);");
    const v1 = await bis('neue Spuren nach der neuen Szene', async () => {
      const v = await lies();
      if (!v || v.szene <= v0.szene || v.ansicht !== 'zonen' || v.arten.length === 0 || v.ids.some((id) => v0.ids.includes(id))) return null;
      return v;
    }, 60_000);
    // Paare: jede neue Flaeche mit der alten Flaeche derselben Art, deren Mitte am naechsten liegt (das Bild steht still: hoechstens ein paar Bildpunkte).
    const paare = [];
    v1.flaechen.forEach((f, i) => {
      let best = -1;
      let dist = Infinity;
      v0.flaechen.forEach((g, j) => {
        if (v0.arten[j] !== v1.arten[i]) return;
        const d = Math.hypot(f[0] + f[2] / 2 - (g[0] + g[2] / 2), f[1] + f[3] / 2 - (g[1] + g[3] / 2));
        if (d < dist) {
          dist = d;
          best = j;
        }
      });
      if (best >= 0 && dist <= 20) paare.push({ abstand: Math.round(dist), motivAlt: v0.motive[best], motivNeu: v1.motive[i], idAlt: v0.ids[best], idNeu: v1.ids[i] });
    });
    console.log(`firefox: P10 Szene ${v0.szene} zu ${v1.szene}, Paare ${JSON.stringify(paare)}`);
    pruefe(paare.length > 0, `keine Flaeche an derselben Stelle (${JSON.stringify(v0.flaechen)} gegen ${JSON.stringify(v1.flaechen)})`);
    for (const p of paare) {
      pruefe(p.idNeu !== p.idAlt, `die Spur ist nicht neu angelegt (${JSON.stringify(p)})`);
      pruefe(p.motivNeu === p.motivAlt, `Motiv (Wort, Gesicht) gewechselt (${JSON.stringify(p)})`);
    }
  });

  // Mit Pack: Mias Gesicht (Portraet-Patch aus den Testbildern, nie Mia), Woerter des Dummy-Packs
  const patchRoh = await fetch(`${basis}/testbild/sfw/${encodeURIComponent(PATCH_GESICHT)}`);
  if (patchRoh.ok) {
    const patch = await sharp(Buffer.from(await patchRoh.arrayBuffer())).resize({ width: 800 }).jpeg({ quality: 90 }).toBuffer();
    const bau = await baueDummyPack({ extraPatches: [{ name: 'patch/mit-gesicht.jpg', typ: 'image/jpeg', daten: new Uint8Array(patch) }], woerter: PACK_WOERTER });
    const packPfad = path.join(ordner, 'dummy-gesicht.miapack');
    await writeFile(packPfad, bau.bytes);

    await test('P3 Mias Gesicht im Video: Gesicht aus dem Pack mit pinkem Rahmen, ein Foto statt Blockkanten', async () => {
      const scan = await importierePack(packPfad);
      console.log(`firefox: Gesichtsscan Dummy-Pack mit einem Portraet-Patch: ${JSON.stringify(scan)}`);
      pruefe(scan.mit === 1, `Gesichtsscan ohne Gesicht (${JSON.stringify(scan)})`);
      const m = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mia-mosaik', an: ['face'], art: (a) => a.includes('mia-gesicht') });
      const f = groesste(m.v, 'mia-gesicht');
      const k = kenn(m.ref, m.aus, f, 0);
      const kP = kante(m.aus, f, 8);
      console.log(`firefox: P3 mia-gesicht ${JSON.stringify(k)} Kantenstaerke ${kP.toFixed(2)}`);
      pruefe(k.rahmen > Math.min(f[2], f[3]) * 2, `pinker Rahmen (${k.rahmen})`);
      pruefe(k.mittel > 20, `Gesicht nicht getauscht (${k.mittel})`);
      pruefe(ausserhalb(m.ref, m.aus, m.v.flaechen) < 6, 'ausserhalb der Flaechen veraendert');
      const mo = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mosaik', an: ['face'], art: (a) => a.includes('mosaik') });
      const kM = kante(mo.aus, groesste(mo.v, 'mosaik'), 8);
      console.log(`firefox: P3 Kantenstaerke Mosaik ${kM.toFixed(2)} gegen Mias Gesicht ${kP.toFixed(2)}`);
      pruefe(kM < kP * 0.75, `Mias Gesicht sieht aus wie Mosaik (${kM} gegen ${kP})`);
    });

    await test('P4 schwarz-wort im Video (mia-wort): Koerper schwarz mit Wort, stabil je Spur, Themenwechsel und Packwechsel zeichnen neu', async () => {
      const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mia-wort', an: BEDECKBAR, art: (a) => a.includes('schwarz-wort'), extra: { woerterThemen: ['alpha'] } });
      const f = groessteFrei(m.v, 'schwarz-wort');
      const k = kenn(m.ref, m.aus, f, 0, m.v.flaechen);
      console.log(`firefox: P4 schwarz-wort ${JSON.stringify(k)}`);
      pruefe(k.dunkel > 0.6, `nicht ueberwiegend schwarz (${k.dunkel})`);
      pruefe(k.wort > 80, `Wort fehlt (${k.wort})`);
      pruefe(k.rahmen < 10, `Rahmen bei Schwarz mit Wort (${k.rahmen})`);
      // stabil je Spur: nur Aufnahmen mit derselben Spur (Kennung `ids`, Testhaken), Wortmaske relativ zur Mitte der Flaeche; bei Spurwechsel (unter Last) hoechstens 5 neue Paare
      let vergleich = null;
      let alt = { v: m.v, aus: m.aus };
      for (let versuch = 0; versuch < 5 && !vergleich; versuch++) {
        const neu = await augenblick((a) => a.includes('schwarz-wort'), 2.6, 4.8);
        // Dieselbe Kennung allein heisst nicht dieselbe Flaeche: schneiden sich zwei Spuren, malt die Leinwand EINE Huelle ueber beide (E3b) mit der Kennung der aelteren Spur und
        // einem Wort, das zur Huelle passt (Sonde vom 8.12.2026 in Chromium, siehe tests/chromium/video-zonen.spec.ts). Das Paar zaehlt nur, wenn beide Aufnahmen von derselben
        // Leinwand stammen (`inst`) und dieselben Kennungen mit schwarz-wort zeigen.
        const wortIds = (v) => JSON.stringify(v.ids.filter((_, i) => v.arten[i] === 'schwarz-wort').sort((x, y) => x - y));
        const gleicheSpuren = neu.v.inst === alt.v.inst && wortIds(neu.v) === wortIds(alt.v);
        const gem = !gleicheSpuren ? -1 : neu.v.ids.findIndex((id, i) => neu.v.arten[i] === 'schwarz-wort' && id >= 0 && alt.v.ids.some((x, j) => x === id && alt.v.arten[j] === 'schwarz-wort'));
        if (gem >= 0) {
          const id = neu.v.ids[gem];
          const fa = alt.v.flaechen[alt.v.ids.findIndex((x, j) => x === id && alt.v.arten[j] === 'schwarz-wort')];
          vergleich = { w1: relMaske(alt.aus, fa), w2: relMaske(neu.aus, neu.v.flaechen[gem]), b1: wortBreite(alt.aus, fa), b2: wortBreite(neu.aus, neu.v.flaechen[gem]) };
        }
        alt = neu;
      }
      pruefe(!!vergleich, 'in 5 Aufnahmepaaren nie dieselbe Spur zweimal gezeigt');
      const stabil = vergleich ? deckung(vergleich.w1, vergleich.w2, 1000, 1) : 0;
      console.log(`firefox: P4 Wort stabil je Spur: Deckung ${(stabil * 100).toFixed(0)} %, Breite ${vergleich?.b1} und ${vergleich?.b2} px`);
      pruefe(!!vergleich && stabil > 0.85 && Math.abs(vergleich.b1 - vergleich.b2) <= 3, `Wort nicht stabil (${stabil})`);
      // Themenwechsel: erst abwarten, bis die Seite den Wechsel aufgenommen hat (das Urteil des Videos wird neu gefasst), sonst saehe die Aufnahme noch das alte Bild.
      // Die Spuren beginnen neu: verglichen wird, wie breit die Woerter aller Flaechen sind.
      // Nur freie Flaechen (Wackler Session 20, belegt in Chromium: das Wort einer ueberlappenden Nachbarflaeche verfaelschte die Breite); ist keine frei, gilt das Rosa der
      // Nachbarn nicht und Flaechen ganz ohne eigenes Rosa zaehlen nicht.
      const istFrei = (v, f) => v.flaechen.every((o) => o === f || o[0] >= f[0] + f[2] + 8 || o[0] + o[2] <= f[0] - 8 || o[1] >= f[1] + f[3] + 8 || o[1] + o[3] <= f[1] - 8);
      const freieBreiten = (v, aus) => {
        // als Anteil an der Breite der Flaeche, nur Flaechen ab 40 px Seite (das Wort passt sich der Flaeche an, wie in Chromium)
        const l = v.flaechen.filter((f, i) => v.arten[i] === 'schwarz-wort' && istFrei(v, f) && Math.min(f[2], f[3]) >= 40).map((f) => Math.round((wortBreite(aus, f, v.flaechen) / f[2]) * 100) / 100);
        return l.length > 0 ? l : null;
      };
      const ohneNachbarn = (v, aus) =>
        v.flaechen.filter((fl, i) => v.arten[i] === 'schwarz-wort' && Math.min(fl[2], fl[3]) >= 40).map((fl) => Math.round((wortBreite(aus, fl, v.flaechen) / fl[2]) * 100) / 100).filter((b) => b > 0);
      const breitenAlt = freieBreiten(m.v, m.aus) ?? ohneNachbarn(m.v, m.aus);
      const vorher = (await log()).length;
      await setze({ woerterThemen: ['beta'] });
      await bis('Seite nimmt den Themenwechsel auf', async () => (await log()).slice(vorher).some((e) => e.was === 'data-veil'), 20_000);
      let beta = await augenblick((a) => a.includes('schwarz-wort'), 2.6, 4.8);
      for (let versuch = 0; versuch < 4 && !freieBreiten(beta.v, beta.aus); versuch++) beta = await augenblick((a) => a.includes('schwarz-wort'), 2.6, 4.8);
      const breitenNeu = freieBreiten(beta.v, beta.aus) ?? ohneNachbarn(beta.v, beta.aus);
      console.log(`firefox: P4 Themenwechsel: Breiten der Woerter (Anteil der Flaechenbreite) alpha ${JSON.stringify(breitenAlt)} gegen beta ${JSON.stringify(breitenNeu)}`);
      pruefe(breitenAlt.length > 0 && breitenNeu.length > 0, 'keine messbare Flaeche fuer den Themenwechsel');
      pruefe(Math.min(...breitenNeu) > Math.max(...breitenAlt) * 1.2, `noch ein Wort des alten Themas (${breitenAlt} gegen ${breitenNeu})`);
      // Pack weg: Mia-Presets gelten ohne Pack nicht, die Videozensur zeichnet Mosaik. Danach eine frische Seite (waehrend die Erweiterungsseite vorn war, lag der Tab der Testseite
      // im Hintergrund und das Video lief nicht weiter; das laufende Video deckt Chromium ab).
      await entfernePack();
      const ohne = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'mia-wort', an: BEDECKBAR, art: (a) => a.length > 0 });
      pruefe(ohne.v.arten.every((x) => x === 'mosaik'), `ohne Pack nicht Mosaik: ${ohne.v.arten}`);
    });

    await test('P8 Mias Gesicht ohne Gesicht im Pack: die Koerper-Behandlung deckt das Gesicht, nie offen, nie Mias Gesicht', async () => {
      await entfernePack();
      const ohneGesicht = path.join(ordner, 'dummy-ohne-gesicht.miapack');
      await writeFile(ohneGesicht, (await baueDummyPack()).bytes);
      const scan = await importierePack(ohneGesicht);
      pruefe(scan.mit === 0, `Pack ohne Gesicht hat ein Gesicht (${JSON.stringify(scan)})`);
      const m = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mia-mosaik', an: ['face'], art: (a) => a.length > 0 });
      pruefe(!m.v.arten.includes('mia-gesicht'), `Mias Gesicht ohne Bild mit Gesicht (${m.v.arten})`);
      pruefe(m.v.arten.every((a) => a === 'mosaik'), `Ersatz nicht Mosaik (${m.v.arten})`);
      const f = groesste(m.v, 'mosaik');
      pruefe(kenn(m.ref, m.aus, f, 0).rahmen > Math.min(f[2], f[3]) * 2, 'Ersatz-Mosaik ohne Rahmen');
      const w = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mia-wort', an: ['face'], art: (a) => a.includes('schwarz-wort') });
      pruefe(w.v.arten.every((a) => a === 'schwarz-wort'), `Ersatz nicht Schwarz mit Wort (${w.v.arten})`);
      const fw = groesste(w.v, 'schwarz-wort');
      pruefe(kenn(w.ref, w.aus, fw, 8).dunkel > 0.6, 'Ersatz nicht schwarz');
      pruefe(kenn(w.ref, w.aus, fw, 0).wort > 80, 'Wort fehlt auf dem Ersatz');
      await entfernePack();
    });
  } else if (OHNE_TESTBILDER) console.log('firefox: AUSNAHME VEIL_OHNE_TESTBILDER=1: P3 und P4 uebersprungen');
  else fehlerListe.push(`Testbild ${PATCH_GESICHT} fehlt`);

  // ---------- Sticker im Video (STICKER-BAUPLAN Stufe B), Gegenstueck zu P11 bis P13 in tests/chromium/video-zonen.spec.ts ----------
  const ST_PASTELL = [[255, 211, 230], [226, 215, 255], [255, 220, 199]];
  const ST_STICKER = [[20, 200, 90], [30, 70, 235], [0, 210, 210]];
  const ST_RAHMEN = [255, 79, 163];
  const stAbstand = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const stStrecke = (p, a, b) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2));
    return stAbstand(p, [a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]]);
  };
  const stGedeckt = (p) => {
    if (ST_PASTELL.some((q) => stAbstand(p, q) < 16) || stAbstand(p, ST_RAHMEN) < 60 || ST_STICKER.some((q) => stAbstand(p, q) < 45)) return true;
    for (const q of ST_PASTELL) for (const s of [...ST_STICKER, ST_RAHMEN]) if (stStrecke(p, q, s) < 30) return true;
    return false;
  };
  const stPx = (a, x, y) => { const i = (y * a.b + x) * 3; return [a.daten[i], a.daten[i + 1], a.daten[i + 2]]; };
  const stSticker = (p) => ST_STICKER.some((q) => stAbstand(p, q) < 60);
  function stMess(aus, box) {
    const [bx, by, bw, bh] = box;
    let n = 0, ok = 0, sp = 0;
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
      if (x < 0 || y < 0 || x >= aus.b || y >= aus.h) continue;
      const p = stPx(aus, x, y);
      if (ST_STICKER.some((q) => stAbstand(p, q) < 45)) sp++;
      if (x >= bx + 3 && x < bx + bw - 3 && y >= by + 3 && y < by + bh - 3) { n++; if (stGedeckt(p)) ok++; }
    }
    const cx = Math.round(bx + bw / 2), cy = Math.round(by + bh / 2); const m = [0, 0, 0];
    for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) stPx(aus, x, y).forEach((v, k) => (m[k] += v / 25));
    return { deck: n ? ok / n : 1, sp, mitte: m };
  }
  const nurSticker = (a) => a.length > 0 && a.every((x) => x === 'sticker');
  const dummyPfad = async (opts, name) => {
    const pfad = path.join(ordner, name);
    await writeFile(pfad, (await baueDummyPack(opts)).bytes);
    return pfad;
  };

  await test('P11 sticker im Video: Flaechen ganz gedeckt, Stickerfarbe in der Mitte, dieselbe Spur behaelt Farbe und Sticker', async () => {
    await entfernePack();
    await importierePack(await dummyPfad({}, 'dummy-video-sticker.miapack'));
    const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'sticker', an: BEDECKBAR, art: nurSticker });
    pruefe(m.v.arten.every((a) => a === 'sticker'), `Arten ${m.v.arten}`);
    m.v.flaechen.forEach((f, i) => pruefe(stMess(m.aus, f).deck >= 0.99, `erste Aufnahme: Flaeche ${i} nicht ganz gedeckt`));
    let aufn = { v: m.v, aus: m.aus };
    for (let i = 0; i < 12; i++) {
      if (stSticker(stMess(aufn.aus, groesste(aufn.v, 'sticker')).mitte)) break;
      aufn = await augenblick(nurSticker, 2.6, 4.8);
    }
    let mitSticker = 0;
    aufn.v.flaechen.forEach((f, i) => {
      const k = stMess(aufn.aus, f);
      console.log(`firefox: P11 ${aufn.v.arten[i]} ${JSON.stringify(f)}: Deckung ${(k.deck * 100).toFixed(2)} %, Stickerpixel ${k.sp}, Mitte ${k.mitte.map(Math.round)}`);
      pruefe(k.deck >= 0.99, `Flaeche ${i} nicht ganz gedeckt (${k.deck})`);
      if (Math.min(f[2], f[3]) >= 60 && stSticker(k.mitte)) mitSticker++;
    });
    pruefe(mitSticker >= 1, 'keine Flaeche mit Sticker in der Mitte');
    pruefe(ausserhalb(m.ref, aufn.aus, aufn.v.flaechen) < 6, 'ausserhalb veraendert');
    let alt = aufn;
    let verglichen = 0;
    for (let versuch = 0; versuch < 6 && verglichen < 2; versuch++) {
      const neu = await augenblick(nurSticker, 2.6, 4.8);
      for (const [i, id] of neu.v.ids.entries()) {
        const j = alt.v.ids.indexOf(id);
        if (id < 0 || j < 0 || neu.v.motive[i] !== alt.v.motive[j]) continue;
        const fa = alt.v.flaechen[j], fn = neu.v.flaechen[i];
        if (Math.min(fa[2], fa[3]) < 60 || Math.min(fn[2], fn[3]) < 60) continue;
        const ka = stMess(alt.aus, fa), kn = stMess(neu.aus, fn);
        if (!stSticker(ka.mitte)) continue;
        // eine andere Flaeche, die inzwischen ueber der Mitte liegt (spaeter gemalt, oben), verdeckt den Sticker: dort nicht messen (belegt in Chromium mit Aufnahmen)
        const mx = fn[0] + fn[2] / 2, my = fn[1] + fn[3] / 2;
        const ueberlagert = (v, eigene) => v.flaechen.some((o, k) => k !== eigene && mx >= o[0] - 6 && mx <= o[0] + o[2] + 6 && my >= o[1] - 6 && my <= o[1] + o[3] + 6);
        if (ueberlagert(neu.v, i) || ueberlagert(alt.v, j)) continue;
        const ecke = (a, f) => stPx(a, Math.round(f[0] + 14), Math.round(f[1] + 14));
        // Diagnose (Wackler Session 20): bei einem Wechsel beide Aufnahmen und beide Boxen ablegen
        if (process.env.VEIL_WACKLER_DIR && (stAbstand(ecke(alt.aus, fa), ecke(neu.aus, fn)) >= 10 || !(stSticker(kn.mitte) && stAbstand(ka.mitte, kn.mitte) < 60))) {
          const stamm = path.join(process.env.VEIL_WACKLER_DIR, `p11-ff-${Date.now()}-id${id}`);
          for (const [teil, a] of [['alt', alt], ['neu', neu]]) await sharp(a.aus.daten, { raw: { width: a.aus.b, height: a.aus.h, channels: 3 } }).png().toFile(`${stamm}-${teil}.png`);
          await writeFile(`${stamm}.json`, JSON.stringify({ id, i, j, fa, fn, ka, kn, alt: alt.v, neu: neu.v }, null, 1));
        }
        pruefe(stAbstand(ecke(alt.aus, fa), ecke(neu.aus, fn)) < 10, 'Pastellfarbe der Spur wechselt');
        pruefe(stSticker(kn.mitte) && stAbstand(ka.mitte, kn.mitte) < 60, `Sticker der Spur wechselt (${ka.mitte.map(Math.round)} gegen ${kn.mitte.map(Math.round)})`);
        verglichen++;
      }
      alt = neu;
    }
    console.log(`firefox: P11 gleiche Spur in ${verglichen} Vergleichen unveraendert`);
    pruefe(verglichen >= 1, 'in 6 Aufnahmen nie dieselbe Spur zweimal mit Sticker');
  });

  await test('P11b sticker im Video mit nicht dekodierbarem Sticker: die Flaeche deckt, kein Sticker, arten bleibt sticker', async () => {
    await entfernePack();
    await importierePack(await dummyPfad({ stickerKaputt: true }, 'dummy-video-sticker-kaputt.miapack'));
    const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'sticker', an: BEDECKBAR, art: (a) => a.length > 0 });
    pruefe(m.v.arten.every((a) => a === 'sticker'), `Arten ${m.v.arten}`);
    for (const aufn of [m, await augenblick(nurSticker, 2.6, 4.8)]) {
      aufn.v.flaechen.forEach((f, i) => {
        const k = stMess(aufn.aus, f);
        console.log(`firefox: P11b ${JSON.stringify(f)}: Deckung ${(k.deck * 100).toFixed(2)} %, Stickerpixel ${k.sp}`);
        pruefe(k.deck >= 0.99 && k.sp === 0, `Flaeche ${i}: nicht gedeckt oder mit Sticker (${k.deck}, ${k.sp})`);
      });
    }
    await entfernePack();
  });

  if (patchRoh.ok) {
    await test('P12 mia-sticker im Video: Mias Gesicht mit Patch-Gesicht, ohne Patch-Gesicht Pastell mit Sticker', async () => {
      await entfernePack();
      const patch = await sharp(Buffer.from(await (await fetch(`${basis}/testbild/sfw/${encodeURIComponent(PATCH_GESICHT)}`)).arrayBuffer())).resize({ width: 800 }).jpeg({ quality: 90 }).toBuffer();
      const mitG = path.join(ordner, 'dummy-gesicht-sticker.miapack');
      await writeFile(mitG, (await baueDummyPack({ extraPatches: [{ name: 'patch/mit-gesicht.jpg', typ: 'image/jpeg', daten: new Uint8Array(patch) }] })).bytes);
      const scan = await importierePack(mitG);
      pruefe(scan.mit === 1, `Gesichtsscan (${JSON.stringify(scan)})`);
      const m = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mia-sticker', an: ['face'], art: (a) => a.includes('mia-gesicht') });
      const f = groesste(m.v, 'mia-gesicht');
      const k = kenn(m.ref, m.aus, f, 0);
      console.log(`firefox: P12 mia-gesicht ${JSON.stringify(k)} Stickerpixel ${stMess(m.aus, f).sp}`);
      pruefe(k.rahmen > Math.min(f[2], f[3]) * 2 && k.mittel > 20, `Mias Gesicht nicht getauscht (${k.rahmen}, ${k.mittel})`);
      pruefe(stMess(m.aus, f).sp === 0, 'Mias Gesicht traegt einen Sticker');
      await entfernePack();
      await importierePack(await dummyPfad({}, 'dummy-ersatz-sticker.miapack'));
      const e = await messePreset({ satz: 'sfw', bild: GESICHT, preset: 'mia-sticker', an: ['face'], art: (a) => a.length > 0 });
      pruefe(!e.v.arten.includes('mia-gesicht') && e.v.arten.every((a) => a === 'sticker'), `Ersatz nicht sticker (${e.v.arten})`);
      let ae = { v: e.v, aus: e.aus };
      for (let i = 0; i < 12; i++) {
        if (stSticker(stMess(ae.aus, groesste(ae.v, 'sticker')).mitte)) break;
        ae = await augenblick(nurSticker, 2.6, 4.8);
      }
      const ke = stMess(ae.aus, groesste(ae.v, 'sticker'));
      console.log(`firefox: P12 Ersatz: Deckung ${(ke.deck * 100).toFixed(2)} %, Stickerpixel ${ke.sp}, Mitte ${ke.mitte.map(Math.round)}`);
      pruefe(ke.deck >= 0.99 && stSticker(ke.mitte), `Ersatz: Flaeche nicht gedeckt oder ohne Sticker (${ke.deck})`);
    });
  }

  await test('P13 Pack ohne Sticker: das Preset sticker gilt als Mosaik im Video', async () => {
    await entfernePack();
    await importierePack(await dummyPfad({ ohneSticker: true }, 'dummy-video-ohne-sticker.miapack'));
    const m = await messePreset({ satz: 'nsfw', bild: KOERPER, preset: 'sticker', an: BEDECKBAR, art: (a) => a.length > 0 });
    pruefe(m.v.arten.every((a) => a === 'mosaik'), `Arten ${m.v.arten}`);
    pruefe(kenn(m.ref, m.aus, m.v.flaechen[0], 0).rahmen > Math.min(m.v.flaechen[0][2], m.v.flaechen[0][3]) * 2, 'Mosaik ohne Rahmen');
    pruefe(m.v.flaechen.every((fl) => stMess(m.aus, fl).sp === 0), 'Sticker trotz Pack ohne Sticker');
    pruefe(kenn(m.ref, m.aus, m.v.flaechen[0], 0).mittel > 8, 'Mosaik, kein offenes Bild: keine Abweichung vom Original');
    pruefe(ausserhalb(m.ref, m.aus, m.v.flaechen) < 6, 'ausserhalb veraendert');
    await entfernePack();
  });

  await test('N5 Pause, Einzelbild zurueck (0,05 s, Sprung-Ereignis): die Leinwand verarbeitet den Sprung als neue Szene', async () => {
    await oeffneBild('sfw', GESICHT);
    await setze({ preset: 'mosaik', zonen: zonenNur(['face']), rand: 0.15, schwelle: 0.1, pause: false, video: 'zonen' });
    await neuesVideo({ id: 'v1' });
    await bis('Zonen im stillen Abschnitt, angehalten', async () => {
      if ((await attr('v1', 'data-veil')) !== 'zensiert') return false;
      const v = await lies();
      if (!v || v.ansicht !== 'zonen' || v.arten.length === 0) return false;
      return driver.executeScript("const el = document.getElementById('v1'); if (el.currentTime < 2.5 || el.currentTime > 5.0) return false; el.pause(); return true;");
    }, 90_000);
    const v0 = await bis('ruhiger Stand', async () => {
      const a = await lies();
      await warte(300);
      const b = await lies();
      if (!a || !b || b.ansicht !== 'zonen' || b.arten.length === 0 || JSON.stringify(a.ids) !== JSON.stringify(b.ids)) return null;
      return b;
    }, 30_000);
    await driver.executeScript("const el = document.getElementById('v1'); el.currentTime = el.currentTime - 0.05;");
    await bis('neue Szene nach dem Schritt zurueck', async () => {
      const v = await lies();
      return !!v && v.szene > v0.szene;
    }, 30_000);
  });

  // ---------- Etappe 3 (E3r): Platz fuer die Leinwand und Pause nach Regel S2, Fixture video-platz.html ----------
  // Die Chromium-Faelle stehen in tests/chromium/video-platz.spec.ts. Die Pause nach Regel S2 (E3c) braucht requestVideoFrameCallback am Video (Punkt 2 der Regel).
  async function oeffnePlatz(abfrage = '') {
    await driver.get(`${basis}/video-platz.html?bild=${encodeURIComponent(BILD)}${abfrage ? `&${abfrage}` : ''}`);
    await bis('Film bereit', () => driver.executeScript('return document.documentElement.dataset.filmBereit ?? null'), 60_000);
    await setze({ pause: false, video: 'zonen' });
  }
  const hatLeinwand = (id) => driver.executeScript("const e = document.getElementById(arguments[0]); return !!e && e.hasAttribute('data-veil-leinwand')", id);
  const zustaende = () => driver.executeScript('return window.__zustand()');

  await test('V1 Voraussetzung: ein nie gespieltes Vorschau-Video mit Person im ersten Bild nimmt die Leinwand und behaelt sie', async () => {
    await oeffnePlatz();
    await neuesVideo({ id: 'v1', preload: 'auto', abspielen: false, ct0: 3.0 });
    await bis('Leinwand bei Video 1', () => hatLeinwand('v1'), 30_000);
    await warte(1500);
    const z = (await zustaende())[0];
    pruefe(z.pausiert === true && z.ct > 2.5 && z.veil === 'zensiert' && z.leinwand === true, `Vorschau-Video: ${JSON.stringify(z)}`);
  });

  await test('V1 Platzwechsel beim Spielen: Video 2 bekommt die Leinwand in 3 s, Video 1 ist verdeckt', async () => {
    await oeffnePlatz();
    await neuesVideo({ id: 'v1', preload: 'auto', abspielen: false, ct0: 3.0 });
    await bis('Voraussetzung: Leinwand bei Video 1', () => hatLeinwand('v1'), 30_000);
    await warte(1000);
    const tPlay = await driver.executeScript("window.neuesVideo({ id: 'v2', ct0: 2.5 }); return window.epoche();");
    await bis('V1: Video 2 hat nach 10 s keine Leinwand (Video 1 haelt den Platz)', () => hatLeinwand('v2'), 10_000);
    const l = await driver.executeScript('return window.__platz');
    const e = l.find((x) => x.id === 'v2' && x.was === 'data-veil-leinwand' && x.v !== null && x.t >= tPlay);
    pruefe(e && e.t - tPlay <= 3000, `V1: Video 2 bekam die Leinwand zu spaet (${e ? Math.round(e.t - tPlay) : 'nie'} ms)`);
    console.log(`firefox: V1 Zeit von Play bis Leinwand bei Video 2: ${e ? Math.round(e.t - tPlay) : 'nie'} ms`);
    const zs = await zustaende();
    const z1 = zs.find((x) => x.id === 'v1');
    pruefe(z1.veil === 'verdeckt' && z1.leinwand === false, `V1: Video 1 ist nicht verdeckt ohne Leinwand: ${JSON.stringify(z1)}`);
    const v = await driver.executeScript('return window.__verstoss');
    pruefe(v.filter((x) => ['zensiert-ohne-leinwand', 'frei', 'leinwand-sichtbar', 'ohne-urteil-sichtbar'].includes(x.art)).length === 0, `V3: Verstoss ${JSON.stringify(v)}`);
  });

  await test('V5 zwei Videos spielen zugleich: genau eine Leinwand, das andere verdeckt und mit Etikett', async () => {
    await oeffnePlatz();
    await neuesVideo({ id: 'v1', ct0: 2.5 });
    await neuesVideo({ id: 'v2', ct0: 2.5 });
    const halter = await bis('Voraussetzung: eine Leinwand', async () => (await zustaende()).find((x) => x.leinwand)?.id ?? null, 30_000);
    await warte(5000);
    const zs = await zustaende();
    pruefe(zs.filter((x) => x.leinwand).map((x) => x.id).join() === halter, `V5: genau eine Leinwand beim selben Video: ${JSON.stringify(zs.map((x) => [x.id, x.leinwand]))}`);
    const anderes = zs.find((x) => x.id !== halter);
    pruefe(anderes.veil === 'verdeckt', `V5: das andere Video ist nicht verdeckt: ${JSON.stringify(anderes)}`);
    pruefe((anderes.etikett ?? '') !== '', 'V5: das andere Video traegt kein Etikett');
  });

  await test('S2a Pause auf sauberem Standbild: nach drei sauberen Pruefungen steht die Kopie, das Video bleibt verdeckt (nie frei); Play und Sprung nehmen sie weg (auch ohne Bildwaechter)', async () => {
    await oeffnePlatz();
    await setze({ video: 'ganz' });
    await neuesVideo({ id: 'v1', ct0: 10.5 });
    await bis('Voraussetzung: verdeckt beim Anlaufen (Person bei 10,5 s)', async () => (await attr('v1', 'data-veil')) === 'verdeckt', 30_000);
    const p = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1]; window.pausiereBei('v1', 12.5).then(fertig);`,
    );
    pruefe(p !== null, 'Voraussetzung: das Video erreichte 12,5 s nicht');
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt' && !(await hatLeinwand('v1')), 'Voraussetzung: beim Pausieren verdeckt, ohne Leinwand');
    const bildwaechter = await driver.executeScript("return typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function'");
    console.log(`firefox: S2a requestVideoFrameCallback am Video: ${bildwaechter ? 'ja' : 'nein'} (K6: keine Bedingung)`);
    const kopie = () => attr('v1', 'data-veil-video-standbild');
    const t0 = Date.now();
    await bis('S2a: das Standbild bekam in 15 s keine Kopie', async () => (await kopie()) === 'kopie', 15_000);
    console.log(`firefox: S2a Zeit von Pause bis Kopie: ${Date.now() - t0} ms`);
    pruefe((await ct('v1')) === p.ct, 'S2a: das Standbild hat sich bewegt');
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'S2a: das Urteil des Videos ist nicht verdeckt (K1: nie frei)');
    const log = await driver.executeScript('return window.__platz');
    pruefe(log.filter((e) => e.was === 'data-veil' && e.v === 'frei' && e.t >= p.t).length === 0, 'S2a: das Video war in der Pause frei');
    // Play: die Kopie ist sofort weg
    await driver.executeScript("window.spiele('v1')");
    await bis('S2a: nach Play steht die Kopie noch', async () => (await kopie()) === null, 2000);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'S2a: nach Play nicht verdeckt');
  });

  // V1/V2 (Verschaerfung im Bestand): ein "sauber" einer Pruefung, die einem stehenden Bild galt, zaehlt nicht im Zaehler des laufenden Videos; ein Sprung im Stand setzt ihn auf null.
  await test('V1/V2 Sprung im Stand setzt den Zaehler des laufenden Videos auf null, die Pruefung des neuen Standbilds zaehlt nicht darin', async () => {
    await oeffnePlatz();
    await setze({ video: 'ganz' });
    await neuesVideo({ id: 'v1', ct0: 10.5 });
    await bis('Voraussetzung: verdeckt', async () => (await attr('v1', 'data-veil')) === 'verdeckt', 30_000);
    const p = await driver.executeAsyncScript(`const fertig = arguments[arguments.length - 1]; window.pausiereBei('v1', 13.3).then(fertig);`);
    pruefe(p !== null, 'Voraussetzung: das Video erreichte 13,3 s nicht');
    await bis('Kopie', async () => (await attr('v1', 'data-veil-video-standbild')) === 'kopie', 15_000);
    await driver.executeScript("document.getElementById('v1').currentTime = 3.5");
    await bis('Kopie weg', async () => (await attr('v1', 'data-veil-video-standbild')) === null, 2000);
    pruefe((await attr('v1', 'data-veil-video-sauber')) === '0', `V2: Zaehler nach dem Sprung im Stand ${await attr('v1', 'data-veil-video-sauber')}, erwartet 0`);
    await warte(2500);
    pruefe((await attr('v1', 'data-veil-video-sauber')) === '0', `V1: Zaehler 2,5 s nach dem Sprung im Stand ${await attr('v1', 'data-veil-video-sauber')}, erwartet 0 (kein Zaehlen im Stand)`);
    pruefe((await attr('v1', 'data-veil')) === 'verdeckt', 'V1/V2: das Video ist nicht verdeckt');
  });

  // E3d (Regel P): ein nie gespieltes Video mit Poster (Person mit Waechter) und neutralem ersten Filmbild bleibt verdeckt, das Poster ist nie scharf zu sehen (vorher: Urteil frei,
  // 8 von 8 Stichproben scharf).
  await test('P-Poster (Waechter) nie gespieltes Video mit Poster (Person mit Waechter), erstes Filmbild neutral: das Poster ist nie scharf zu sehen, das Video nie frei', async () => {
    await oeffnePlatz();
    await setze({ video: 'ganz' });
    const poster = await driver.executeAsyncScript(`const fertig = arguments[arguments.length - 1]; window.erzeugePoster().then(fertig);`);
    await neuesVideo({ id: 'v1', preload: 'auto', abspielen: false, poster });
    const proben = [];
    for (let k = 0; k < 8; k++) {
      await warte(800);
      proben.push(await messe());
    }
    const urteil = await attr('v1', 'data-veil');
    const log = await driver.executeScript('return window.__platz');
    const scharfe = proben.filter(scharf).length;
    console.log(`firefox: P-Poster Urteil ${urteil}, ${proben.length} Stichproben, scharf: ${scharfe} ${JSON.stringify(proben.map((b) => [b.quer, b.hoch]))}`);
    pruefe(scharfe === 0, `${scharfe} von ${proben.length} Stichproben zeigen das Poster scharf (Urteil ${urteil})`);
    pruefe(urteil === 'verdeckt', `das Video mit Poster ist nicht verdeckt (${urteil})`);
    pruefe(log.filter((e) => e.was === 'data-veil' && e.v === 'frei').length === 0, 'das Video mit Poster war frei');
  });
  // E3d Nachtrag 2 (P10, h3): ein freies, gespieltes Video (Film ganz neutral, kurz, ohne Schleife) mit Poster (Person mit Waechter): ended, dann load(). Nach emptied ist das Urteil
  // verfallen: sofort nicht mehr frei, das Poster nie scharf, verdeckt, played wieder leer (belegt zugleich, dass played nach load() in Firefox leer ist).
  await test('h3 (P10) freies gespieltes Video mit Poster: ended, dann load(): nicht mehr frei, kein scharfes Poster, verdeckt, played leer', async () => {
    await oeffnePlatz('kurz=1&neutral=1');
    await setze({ video: 'ganz' });
    const poster = await driver.executeAsyncScript(`const fertig = arguments[arguments.length - 1]; window.erzeugePoster().then(fertig);`);
    await neuesVideo({ id: 'v1', preload: 'auto', loop: false, abspielen: false, poster });
    await bis('Voraussetzung: Urteil da', async () => (await driver.executeScript("const v = document.getElementById('v1'); return v.readyState >= 2 && v.getAttribute('data-veil') !== null")) === true, 30_000);
    await driver.executeScript("window.spiele('v1')");
    await bis('Voraussetzung: das gespielte Video wird frei', async () => (await attr('v1', 'data-veil')) === 'frei', 20_000);
    await bis('Voraussetzung: ended', async () => (await driver.executeScript("return document.getElementById('v1').ended")) === true, 20_000);
    const freiVorher = (await driver.executeScript('return window.__platz')).filter((e) => e.was === 'data-veil' && e.v === 'frei').length;
    await driver.executeScript("document.getElementById('v1').load()");
    const proben = [];
    for (let k = 0; k < 8; k++) {
      proben.push(await messe());
      await warte(250);
    }
    const urteil = await attr('v1', 'data-veil');
    const gespielt = await driver.executeScript("return document.getElementById('v1').played.length");
    const log = await driver.executeScript('return window.__platz');
    console.log(`firefox: h3 Urteil ${urteil}, played ${gespielt}, ${proben.length} Stichproben, scharf: ${proben.filter(scharf).length}`);
    pruefe(proben.filter(scharf).length === 0, 'h3: Stichproben zeigen das Poster scharf');
    pruefe(urteil === 'verdeckt', `h3: das Video mit Poster ist nach load() nicht verdeckt (${urteil})`);
    pruefe(gespielt === 0, `h3: played ist nach load() nicht leer (${gespielt})`);
    pruefe(log.filter((e) => e.was === 'data-veil' && e.v === 'frei').length === freiVorher, 'h3: nach load() wurde das Video wieder frei');
  });
  // ---------- Runde 5 (Fund R4-F15): das erste Bild eines nie gespielten Videos (Gegenstuecke zu R5a und R5d in Chromium) ----------
  // Der Film mit dem Treffer im ersten Bild entsteht auf Anforderung (window.fordereFilmT0 der Fixture), als blob-Quelle. Kein Sprung, kein preload="auto",
  // kein vorab angemeldeter Bildrueckruf. Pixelvergleich nur ueber Zahlen (Bildschirmfoto des Video-Rechtecks gegen dasselbe bei Pause der Erweiterung).
  // Es kann sein, dass Firefox den Fehler nie hatte: dann sind die Tests am alten Stand gruen.
  const r5Ids = (n) => Array.from({ length: n }, (_, i) => `r${i + 1}`);
  const r5Oeffne = async () => {
    await oeffne();
    await driver.executeAsyncScript('const fertig = arguments[arguments.length - 1]; window.fordereFilmT0().then(() => fertig(true));');
  };
  const r5Baue = (film, n) =>
    driver.executeScript(
      `const o = { film: arguments[0], n: arguments[1] }; const host = document.createElement('div'); host.id = 'r5host';
       host.style.cssText = 'width:640px;' + (o.n > 1 ? 'display:flex;flex-wrap:wrap;' : ''); document.getElementById('platz').appendChild(host);
       const t = window.epoche();
       for (let i = 0; i < o.n; i++) { const opt = { id: 'r' + (i + 1), abspielen: false, anker: '#r5host' }; if (o.film === 't0') opt.quelle = window.t0Adresse(); if (o.n > 1) { opt.breite = 320; opt.hoehe = 180; } window.neuesVideo(opt); }
       return t;`,
      film,
      n,
    );
  const r5Rechtecke = async (ids) => {
    const png = Buffer.from(await driver.takeScreenshot(), 'base64');
    const meta = await sharp(png).metadata();
    const aus = [];
    for (const id of ids) {
      const r = await driver.executeScript(
        'const b = document.getElementById(arguments[0]).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, dpr: window.devicePixelRatio };',
        id,
      );
      const links = Math.max(0, Math.round(r.x * r.dpr));
      const oben = Math.max(0, Math.round(r.y * r.dpr));
      const breite = Math.min(meta.width - links, Math.round(r.w * r.dpr));
      const hoehe = Math.min(meta.height - oben, Math.round(r.h * r.dpr));
      const { data, info } = await sharp(png).extract({ left: links, top: oben, width: breite, height: hoehe }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      aus.push({ daten: data, b: info.width, h: info.height });
    }
    return aus;
  };
  const r5Abstand = (a, b, von = 0, bis = 1) => {
    const w = Math.min(a.b, b.b);
    const h = Math.min(a.h, b.h);
    const x0 = Math.floor(von * w);
    const x1 = Math.min(w, Math.ceil(bis * w));
    let summe = 0;
    let n = 0;
    for (let y = 0; y < h; y++) {
      for (let x = x0; x < x1; x++) {
        const ia = (y * a.b + x) * 3;
        const ib = (y * b.b + x) * 3;
        summe += Math.abs(a.daten[ia] - b.daten[ib]) + Math.abs(a.daten[ia + 1] - b.daten[ib + 1]) + Math.abs(a.daten[ia + 2] - b.daten[ib + 2]);
        n += 3;
      }
    }
    return n ? summe / n : 0;
  };
  const r5Hell = (p) => p.daten.reduce((s, x) => s + x, 0) / p.daten.length;
  const r5Referenz = async (film, n) => {
    await r5Oeffne();
    await setze({ pause: true });
    await r5Baue(film, n);
    await warte(2500);
    const ref = await r5Rechtecke(r5Ids(n));
    await setze({ pause: false });
    for (const p of ref) pruefe(r5Hell(p) > 20, 'R5 Referenz: das Video zeigt kein Bild');
    return ref;
  };
  const r5Urteile = async (ids) => {
    const aus = [];
    for (const id of ids) aus.push(await attr(id, 'data-veil'));
    return aus;
  };
  const r5Frei = (eintraege, ids) => eintraege.filter((e) => ids.includes(e.id) && e.was === 'data-veil' && e.v === 'frei');
  const r5ZeitBisUrteil = (eintraege, ids, t0) =>
    ids.map((id) => {
      const e = eintraege.find((x) => x.id === id && x.was === 'data-veil' && x.v !== null);
      return e ? Math.round(e.t - t0) : null;
    });

  await test('R5a Raster aus vier nie gespielten Videos, Treffer im ersten Bild: nie frei, zensiert oder verdeckt, Pixel weichen vom rohen Bild ab (3 Ladungen)', async () => {
    const ids = r5Ids(4);
    const ref = await r5Referenz('t0', 4);
    for (let ladung = 1; ladung <= 3; ladung++) {
      await r5Oeffne();
      const geo = await driver.executeScript('return window.t0Geometrie');
      const t0 = await r5Baue('t0', 4);
      await bis('R5a: jedes Video hat ein Urteil', async () => (await r5Urteile(ids)).every((u) => u !== null), 30_000);
      await warte(2000);
      const eintraege = await log();
      const urteile = await r5Urteile(ids);
      const aus = await r5Rechtecke(ids);
      const abst = aus.map((p, i) => r5Abstand(p, ref[i], geo.von, geo.bis));
      const sicht = await driver.executeScript('return window.__sicht');
      console.log(`R5 a Ladung ${ladung}: Endzustand ${JSON.stringify(urteile)}, Zeit bis Urteil ${JSON.stringify(r5ZeitBisUrteil(eintraege, ids, t0))} ms, frei im Protokoll ${r5Frei(eintraege, ids).length}, Abstand der Pixel ${JSON.stringify(abst.map((x) => Math.round(x * 10) / 10))}`);
      pruefe(r5Frei(eintraege, ids).length === 0, `R5a Ladung ${ladung}: Video wurde frei`);
      for (const u of urteile) pruefe(u === 'zensiert' || u === 'verdeckt', `R5a Ladung ${ladung}: Endzustand ${u}`);
      pruefe(sicht.length === 0, `R5a Ladung ${ladung}: Video sichtbar ohne Urteil oder unter einer Leinwand (${JSON.stringify(sicht)})`);
      for (let i = 0; i < ids.length; i++) pruefe(abst[i] > 4, `R5a Ladung ${ladung}: Pixel im Trefferbereich von ${ids[i]} wie das rohe Bild (${abst[i].toFixed(1)})`);
    }
  });

  await test('R5d sauberes erstes Bild, nie gespielt: wird frei, war davor nie sichtbar ohne Urteil, Pixel wie roh (3 Ladungen)', async () => {
    const ref = await r5Referenz('sauber', 1);
    for (let ladung = 1; ladung <= 3; ladung++) {
      await r5Oeffne();
      const t0 = await r5Baue('sauber', 1);
      await bis('R5d: frei', async () => (await attr('r1', 'data-veil')) === 'frei', 15_000);
      await warte(600);
      const eintraege = await log();
      const aus = (await r5Rechtecke(['r1']))[0];
      const abst = r5Abstand(aus, ref[0]);
      const sicht = await driver.executeScript('return window.__sicht');
      const frei = r5Frei(eintraege, ['r1'])[0];
      console.log(`R5 d Ladung ${ladung}: Endzustand ${await attr('r1', 'data-veil')}, Zeit bis frei ${frei ? Math.round(frei.t - t0) : null} ms, Abstand der Pixel ${abst.toFixed(1)}`);
      pruefe(sicht.length === 0, `R5d Ladung ${ladung}: Video war sichtbar ohne Urteil (${JSON.stringify(sicht)})`);
      pruefe(abst < 3, `R5d Ladung ${ladung}: freies Video zeigt nicht das rohe Bild (${abst.toFixed(1)})`);
    }
  });

  // R5f: das Video steht in einer offenen Shadow Root; die Seite beobachtet data-veil selbst (das Protokoll __modus der Fixture sieht nur das eigene Dokument).
  const r5BaueShadow = () =>
    driver.executeScript(
      `const w = window; w.__r5log = []; w.__r5sicht = 0;
       const host = document.createElement('div'); host.id = 'r5host'; host.style.cssText = 'width:640px;height:360px;'; document.getElementById('platz').appendChild(host);
       const sr = host.attachShadow({ mode: 'open' });
       const v = document.createElement('video'); v.id = 'r1'; v.muted = true; v.loop = true; v.setAttribute('playsinline', '');
       v.style.cssText = 'display:block;width:640px;height:360px;background:#000;'; sr.appendChild(v);
       const t = w.epoche();
       new MutationObserver(() => w.__r5log.push({ t: w.epoche(), v: v.getAttribute('data-veil') })).observe(v, { attributes: true, attributeFilter: ['data-veil'] });
       let letzter = null;
       setInterval(() => { const u = v.getAttribute('data-veil'); if (u !== letzter) { letzter = u; w.__r5log.push({ t: w.epoche(), v: u }); } if (u === null && getComputedStyle(v).opacity !== '0') w.__r5sicht++; }, 20);
       w.__r5v = v; v.src = w.t0Adresse(); return t;`,
    );
  const r5RechteckSchatten = async () => {
    const png = Buffer.from(await driver.takeScreenshot(), 'base64');
    const meta = await sharp(png).metadata();
    const r = await driver.executeScript('const b = window.__r5v.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, dpr: window.devicePixelRatio };');
    const links = Math.max(0, Math.round(r.x * r.dpr));
    const oben = Math.max(0, Math.round(r.y * r.dpr));
    const { data, info } = await sharp(png)
      .extract({ left: links, top: oben, width: Math.min(meta.width - links, Math.round(r.w * r.dpr)), height: Math.min(meta.height - oben, Math.round(r.h * r.dpr)) })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { daten: data, b: info.width, h: info.height };
  };

  await test('R5f nie gespieltes Video mit Treffer im ersten Bild in einer offenen Shadow Root: nie frei, zensiert oder verdeckt, Pixel weichen ab (3 Ladungen)', async () => {
    await r5Oeffne();
    await setze({ pause: true });
    await r5BaueShadow();
    await warte(2500);
    const ref = await r5RechteckSchatten();
    await setze({ pause: false });
    pruefe(r5Hell(ref) > 20, 'R5f Referenz: das Video zeigt kein Bild');
    for (let ladung = 1; ladung <= 3; ladung++) {
      await r5Oeffne();
      const geo = await driver.executeScript('return window.t0Geometrie');
      const t0 = await r5BaueShadow();
      await bis('R5f: Urteil da', async () => (await driver.executeScript('return window.__r5v.getAttribute("data-veil")')) !== null, 30_000);
      await warte(2000);
      const eintraege = await driver.executeScript('return window.__r5log');
      const u = await driver.executeScript('return window.__r5v.getAttribute("data-veil")');
      const sicht = await driver.executeScript('return window.__r5sicht');
      const abst = r5Abstand(await r5RechteckSchatten(), ref, geo.von, geo.bis);
      const erstes = eintraege.find((e) => e.v !== null);
      console.log(`R5 f Ladung ${ladung}: Endzustand ${u}, Zeit bis Urteil ${erstes ? Math.round(erstes.t - t0) : null} ms, frei im Protokoll ${eintraege.filter((e) => e.v === 'frei').length}, Bilder sichtbar ohne Urteil ${sicht}, Abstand der Pixel ${abst.toFixed(1)}`);
      pruefe(eintraege.filter((e) => e.v === 'frei').length === 0, `R5f Ladung ${ladung}: Video wurde frei`);
      pruefe(u === 'zensiert' || u === 'verdeckt', `R5f Ladung ${ladung}: Endzustand ${u}`);
      pruefe(sicht === 0, `R5f Ladung ${ladung}: Video sichtbar ohne Urteil (${sicht} Bilder)`);
      pruefe(abst > 4, `R5f Ladung ${ladung}: Pixel im Trefferbereich wie das rohe Bild (${abst.toFixed(1)})`);
    }
  });

  await test('R5g load() mit derselben Quelle bei nie gespieltem Video mit Treffer im ersten Bild: nie frei, Pixel verdeckt (3 Ladungen)', async () => {
    const ref = await r5Referenz('t0', 1);
    for (let ladung = 1; ladung <= 3; ladung++) {
      await r5Oeffne();
      const geo = await driver.executeScript('return window.t0Geometrie');
      await r5Baue('t0', 1);
      await bis('R5g: Urteil da', async () => (await attr('r1', 'data-veil')) !== null, 30_000);
      await warte(1000);
      const vorher = await attr('r1', 'data-veil');
      pruefe(vorher !== 'frei', `R5g Ladung ${ladung}: schon vor load() frei`);
      const tLoad = await driver.executeScript("const t = window.epoche(); document.getElementById('r1').load(); return t;");
      await warte(3500);
      const eintraege = await log();
      const u = await attr('r1', 'data-veil');
      const abst = r5Abstand((await r5Rechtecke(['r1']))[0], ref[0], geo.von, geo.bis);
      const freiNach = r5Frei(eintraege, ['r1']).filter((e) => e.t >= tLoad).length;
      console.log(`R5 g Ladung ${ladung}: Urteil vor load() ${vorher}, Endzustand ${u}, frei nach load() ${freiNach}, frei insgesamt ${r5Frei(eintraege, ['r1']).length}, Abstand der Pixel ${abst.toFixed(1)}`);
      pruefe(r5Frei(eintraege, ['r1']).length === 0, `R5g Ladung ${ladung}: Video wurde frei`);
      pruefe(u === 'zensiert' || u === 'verdeckt', `R5g Ladung ${ladung}: Endzustand ${u}`);
      pruefe(abst > 4, `R5g Ladung ${ladung}: Pixel wie das rohe Bild (${abst.toFixed(1)})`);
    }
  });

  await rm(ordner, { recursive: true, force: true });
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
console.log(`firefox: alle Video-Zonen-Tests gruen${uebersprungenListe.length ? `, ${uebersprungenListe.length} UEBERSPRUNGEN (nicht bestanden): ${uebersprungenListe.join('; ')}` : ''}`);
process.exit(0);
