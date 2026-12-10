// Firefox-Test des Leinwand-Inhalts (Runde 6, Weg B) ueber geckodriver/WebDriver. Gleiche Fixture und gleiche Zeilen wie
// tests/chromium/leinwand-inhalt.spec.ts, aber nur die Faelle LB0, LB1a, LB1d, LB1e, LB2a, LB2d, LB3, LB8 und WebGL (LB4a, LB4d, LB4e, nur wenn der
// Testbrowser es kann). Firefox liest fremde Pixel anders (Bestand): bei LB3 zaehlt nur, dass die Leinwand nie `frei` wird. Die Pruefzeilen sind
// weich: ein Fall nennt am Ende alle gebrochenen Zeilen. Einstellungen setzt die Seite ueber das CustomEvent `veil-test`.
import { Builder } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 1800 s ueberschritten');
  process.exit(1);
}, 1_800_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const portFremd = port + 2;
const basis = `http://127.0.0.1:${port}`;
const basisFremd = `http://127.0.0.1:${portFremd}`;
const BILD = 'IMG_0260.jpg';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';

const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:test:firefox)`);
  process.exit(1);
}

async function installiere(treiber, paketPfad) {
  await treiber.execute(new Command('install addon').setParameter('path', paketPfad).setParameter('temporary', true));
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const fehlerListe = [];
let driver;
const server = [];
// Weiche Pruefzeilen des laufenden Falls.
let weiche = [];
const weich = (bedingung, text) => {
  if (!bedingung) weiche.push(text);
};

async function bis(beschreibung, fn, frist = 30_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(150);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)})`);
}
// Wie `bis`, aber nur eine weiche Zeile bei Ablauf der Frist.
async function weichBis(text, fn, frist) {
  try {
    await bis(text, fn, frist);
  } catch {
    weiche.push(`${text}: Frist abgelaufen`);
  }
}

function pruefe(bedingung, text) {
  if (!bedingung) throw new Error(text);
}

async function test(name, fn) {
  if (process.env.VEIL_NUR && !name.startsWith(process.env.VEIL_NUR)) return;
  const t0 = Date.now();
  weiche = [];
  try {
    await fn();
    // Jeder Fall: keine Seitenfehler mit "ResizeObserver loop" (Fehlerereignis der Seite, von der Fixture mitgeschrieben).
    const fehlerSeite = (await stand().catch(() => null))?.seitenfehler ?? [];
    const roll = fehlerSeite.filter((m) => /ResizeObserver loop/.test(m));
    weich(roll.length === 0, `keine Seitenfehler "ResizeObserver loop" (${roll.slice(0, 2).join(' | ')})`);
    if (weiche.length) throw new Error(weiche.join(' | '));
    console.log(`firefox: OK     ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    console.error(`firefox: FEHLER ${name}:`, fehler?.message ?? fehler);
    fehlerListe.push(name);
  }
}

const status = async () => {
  const roh = await driver.executeScript('return document.documentElement.dataset.veilStatus ?? null');
  return roh ? JSON.parse(roh) : null;
};
const stand = () => driver.executeScript('return window.S.stand()');
const setze = (einstellungen) =>
  driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify({ einstellungen }));
const verlaufKurz = (st) => st.verlauf.map((v) => `${v.t}ms ${v.alt ?? '-'}>${v.neu ?? '-'} (${v.gem})`).join('; ');

async function oeffne(fall, zusatz = '') {
  await driver.get(`${basis}/leinwand-inhalt.html?fall=${fall}&bild=${encodeURIComponent(BILD)}&fremd=${encodeURIComponent(basisFremd)}${zusatz}`);
  await driver.executeAsyncScript('const fertig = arguments[arguments.length - 1]; window.S.bereit.then(() => fertig(true))');
  const fehler = await driver.executeScript('return window.S.fehler');
  pruefe(fehler === null, `Fixture: ${fehler}`);
  // Der Status der Erweiterung muss da sein, bevor ein Fall Zaehler liest.
  await bis('Status der Erweiterung ist da', async () => (await status()) !== null, 15_000);
}
const bisSekunde = (ms) =>
  driver.executeAsyncScript(
    'const [m, fertig] = [arguments[0], arguments[arguments.length - 1]]; setTimeout(() => fertig(true), Math.max(0, m - (performance.now() - window.S.T0)))',
    ms,
  );
async function zaehler(name) {
  const st = await status();
  const w = st?.[name];
  weich(typeof w === 'number', `Status.${name} ist eine Zahl (Wert ${String(w)})`);
  return typeof w === 'number' ? w : -1;
}
function treffer(st, wer) {
  weich(st.freiBilder === 0, `${wer}: nie data-veil=frei (${st.freiBilder} Bilder)`);
  weich(st.offenBilder === 0, `${wer}: offenBilder === 0 (${st.offenBilder})`);
  weich(st.veil === 'verdeckt', `${wer}: Endurteil verdeckt (${st.veil})`);
}

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(portFremd));
  if (!OHNE_TESTBILDER) {
    const liste = (await (await fetch(`${basis}/api/testbilder?satz=nsfw`)).json()).bilder;
    if (!liste.includes(BILD)) throw new Error(`Testbild ${BILD} fehlt (../05 Testbilder/nsfw); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
  }
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(treiberDienst()).build();
  await driver.manage().setTimeouts({ pageLoad: 20_000, script: 40_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await installiere(driver, paket);

  await test('LB0 Gegenfall: sofort mit Treffer bemalt, nie frei, Endurteil verdeckt', async () => {
    await oeffne('LB0');
    await bisSekunde(6000);
    treffer(await stand(), 'LB0');
  });

  await test('LB1a leer, nach 4 s Treffer: vorher vorlaeufig verdeckt, nie offen', async () => {
    await oeffne('LB1a');
    await bisSekunde(3500);
    const vor = await stand();
    pruefe(vor.gem === 'leer', 'Vorbedingung: noch nichts gemalt');
    weich(vor.veil === 'verdeckt', `LB1a: leere Leinwand vor dem Malen data-veil=verdeckt (${vor.veil})`);
    await bisSekunde(10_000);
    const st = await stand();
    treffer(st, 'LB1a');
    console.log(`R5 firefox LB1a: offenBilder ${st.offenBilder}, Verlauf ${verlaufKurz(st)}`);
  });

  await test('LB1d leer, nach 4 s sauberes Bild: wird frei', async () => {
    await oeffne('LB1d');
    await bisSekunde(3500);
    await weichBis('LB1d: sauberes Bild wird frei', async () => (await stand()).veil === 'frei', 25_000);
    const st = await stand();
    console.log(`R5 firefox LB1d: frei nach ${st.freiNachSauber} ms, Verlauf ${verlaufKurz(st)}`);
    weich(typeof st.freiNachSauber === 'number', 'LB1d: freiNachSauber gemessen');
    weich((st.freiNachSauber ?? 1e9) <= 3000, `LB1d: frei hoechstens 3000 ms nach dem Malen (${st.freiNachSauber})`);
  });

  await test('LB1e bleibt leer: 7 s nie frei, Proben steigen, kein Erkenner-Aufruf', async () => {
    await oeffne('LB1e');
    await weichBis('LB1e: leere Leinwand beobachtet', async () => (await zaehler('leinwandBeobachtet')) >= 1, 15_000);
    await bisSekunde(2500);
    const p0 = await zaehler('leinwandProben');
    const v0 = (await status())?.videoPruefungen;
    await bisSekunde(7500);
    const p1 = await zaehler('leinwandProben');
    const st = await stand();
    const sts = await status();
    weich(p1 > p0, `LB1e: leinwandProben steigt (${p0} nach ${p1})`);
    console.log(`R5 firefox LB1e: leinwandProben je Sekunde ${((p1 - p0) / 5).toFixed(1)} (2,5 bis 7,5 s)`);
    weich((p1 - p0) / 5 <= 2.6, `LB1e: nach 2 s Takt 500 ms, hoechstens 2,6 Proben je Sekunde (${((p1 - p0) / 5).toFixed(1)})`);
    weich((await zaehler('leinwandNeu')) === 0, 'LB1e: keine Neupruefung (leinwandNeu 0)');
    weich(sts?.videoPruefungen === v0, 'LB1e: Zahl der Pruefungen unveraendert');
    weich(sts?.fehler === 0, 'LB1e: kein Fehler');
    weich(st.freiBilder === 0, `LB1e: 7 s lang nie frei (${st.freiBilder})`);
    weich(st.veil === 'verdeckt', `LB1e: bleibt verdeckt (${st.veil})`);
  });

  await test('LB2a sauber (frei), nach 4 s Treffer darueber: offenMs hoechstens 600', async () => {
    await oeffne('LB2a');
    await bis('Vorbedingung: sauber wird frei', async () => (await stand()).veil === 'frei', 3500);
    await bisSekunde(10_000);
    const st = await stand();
    console.log(`R5 firefox LB2a: offenMs ${st.offenMsMax}, offenBilder ${st.offenBilder}, Episoden ${JSON.stringify(st.episoden)}`);
    weich(st.offenMsMax <= 600, `LB2a: offenMs hoechstens 600 (${st.offenMsMax})`);
    weich(st.veil === 'verdeckt', `LB2a: Endurteil verdeckt (${st.veil})`);
  });

  await test('LB2f Wechsel sauber und Treffer alle 1,5 s ueber 12 s: je Treffer hoechstens 600 ms frei, frei wird die Leinwand nur nach drei sauberen Pruefungen', async () => {
    await oeffne('LB2f');
    await bis('Vorbedingung: sauber wird frei', async () => (await stand()).veil === 'frei', 3000);
    await bisSekunde(14_000);
    const st = await stand();
    const phasen = st.phasen.map((p) => `#${p.n} ${p.gem} ab ${p.tAb} ms: ${p.frei} von ${p.bilder} Bildern frei, erstmals ${p.tFreiErst ?? '-'} ms`).join('; ');
    console.log(`R5 firefox LB2f: freiNachR1 ${st.freiNachR1}, offenMs ${st.offenMsMax}, Phasen ${phasen}`);
    console.log(`R5 firefox LB2f: Verlauf ${st.verlauf.map((v) => `${v.t} ms ${v.alt ?? '-'}>${v.neu ?? '-'} (Wechsel ${v.wn}, ${v.gem}, leinwandNeu ${v.ln})`).join('; ')}; Wechsel ${st.wechselListe.map((w) => `#${w.n} ${w.gem} ${w.t} ms leinwandNeu ${w.ln}`).join('; ')}`);
    weich(st.offenMsMax <= 600, `LB2f: jeder Treffer hoechstens 600 ms frei (${st.offenMsMax}; Phasen: ${phasen})`);
    for (const v of st.verlauf) {
      if (v.neu !== 'frei' || v.wn <= 1) continue;
      const w = [...st.wechselListe].reverse().find((x) => x.gem === 'sauber' && x.t <= v.t);
      if (w && typeof v.ln === 'number' && typeof w.ln === 'number') {
        weich(v.ln - w.ln >= 3, `LB2f: frei bei ${v.t} ms erst nach mindestens 3 Pruefungen seit dem Wechsel auf sauber bei ${w.t} ms (leinwandNeu ${w.ln} zu ${v.ln})`);
      }
    }
  });

  await test('LB2d dauernd bemalt mit sauberem Inhalt: wird frei, wird laufend (hoechstens ein Abschnitt ohne frei davor), ab laufend bleibt frei, hoechstens eine Pruefung je 750 ms', async () => {
    await oeffne('LB2d');
    await weichBis('LB2d: wird frei', async () => (await stand()).veil === 'frei', 20_000);
    await weichBis('LB2d: wird laufend (leinwandLaufend mindestens 1)', async () => (await zaehler('leinwandLaufend')) >= 1, 20_000);
    const tLaufend = (await stand()).zeit;
    const n0 = await zaehler('leinwandNeu');
    const t0 = Date.now();
    const f0 = (await stand()).nichtFreiNachFrei;
    await warte(8000);
    const n1 = await zaehler('leinwandNeu');
    const dt = (Date.now() - t0) / 1000;
    const st = await stand();
    const ersteFrei = st.verlauf.find((v) => v.neu === 'frei');
    const abschnitte = [];
    let seit = null;
    for (const v of st.verlauf) {
      if (!ersteFrei || v.t <= ersteFrei.t || v.t > tLaufend) continue;
      if (v.alt === 'frei' && v.neu !== 'frei') seit = v.t;
      else if (v.neu === 'frei' && seit !== null) { abschnitte.push(v.t - seit); seit = null; }
    }
    if (seit !== null) abschnitte.push(tLaufend - seit);
    console.log(`R5 firefox LB2d: leinwandNeu ${n1 - n0} in ${dt.toFixed(1)} s, Bilder ohne frei ab laufend ${st.nichtFreiNachFrei - f0}, Abschnitte ohne frei vor laufend ${abschnitte.length} (${abschnitte.join(', ')} ms)`);
    console.log(`R5 firefox LB2d: Verlauf (ms seit Laden, ms seit erstem frei, Uebergang, Zaehler b=beobachtet p=Proben n=Neu l=laufend f=fluechtig): ${st.verlauf.map((v) => `${v.t} ms, ${ersteFrei ? v.t - ersteFrei.t : '-'} ms, ${v.alt ?? '-'}>${v.neu ?? '-'}, ${v.z}`).join(' | ')}`);
    weich(abschnitte.length <= 1, `LB2d: vor laufend hoechstens ein Abschnitt ohne frei (Anzahl ${abschnitte.length}, Dauer ${abschnitte.join(', ')} ms)`);
    weich(st.nichtFreiNachFrei - f0 === 0, `LB2d: ab laufend bleibt frei (${st.nichtFreiNachFrei - f0} Bilder ohne frei)`);
    // Wie in Chromium: je Abstand der Stichproben (750 ms, Regel R6-B-L) hoechstens eine, am Rand eine mehr gezaehlt.
    // Kostenzeile (Entscheidung 348): eine Pruefung je 750 ms je Leinwand. In 8 s passen zehn ganze Abstaende, also hoechstens 11 Pruefungen.
    // Zugabe am Fenster 90 ms: bis zu 60 ms Spiel gegen das Raster, der Zaehler kommt bis 30 ms gedrosselt in die Seite (wirkt erst ab 8,16 s).
    const erlaubt = Math.floor((dt * 1000 + 90) / 750) + 1;
    weich(n1 - n0 <= erlaubt, `LB2d: Pruefungen hoechstens eine je 750 ms je Leinwand (in 8 s hoechstens 11; hier ${n1 - n0} in ${dt.toFixed(1)} s, erlaubt ${erlaubt})`);
    weich(st.veil === 'frei', `LB2d: Endurteil frei (${st.veil})`);
  });

  await test('LB3 verschmutzt (fremdes Bild ohne CORS): nie frei', async () => {
    await oeffne('LB3');
    await bisSekunde(7000);
    const st = await stand();
    console.log(`R5 firefox LB3: getImageData ${st.taint}, Urteil ${st.veil}, Verlauf ${verlaufKurz(st)}`);
    // Firefox liest fremde Pixel anders: ob die Leinwand verdeckt (verschmutzt oder Treffer gelesen), haengt vom Bau ab, nie `frei`.
    weich(st.freiBilder === 0, `LB3: nie data-veil=frei (${st.freiBilder} Bilder)`);
    weich(st.offenBilder === 0, `LB3: offenBilder === 0 (${st.offenBilder})`);
    weich(st.veil === 'verdeckt', `LB3: Endurteil verdeckt (${st.veil})`);
    weich((await zaehler('leinwandBeobachtet')) === 0, 'LB3: verschmutzte Leinwand nicht mehr beim Waechter (leinwandBeobachtet 0)');
  });

  const glDa = async (fall) => {
    await oeffne(fall);
    const gl = await driver.executeScript('return window.S.gl');
    if (gl !== 'ok') {
      console.log(`firefox: ${fall} ausgelassen, Testbrowser ohne WebGL (${gl})`);
      return false;
    }
    return true;
  };
  await test('LB4a WebGL einmal gezeichnet ohne preserveDrawingBuffer (Treffer): verdeckt, nie offen', async () => {
    if (!(await glDa('LB4a'))) return;
    await bisSekunde(8000);
    const st = await stand();
    console.log(`R5 firefox LB4a: Verlauf ${verlaufKurz(st)}`);
    treffer(st, 'LB4a');
  });
  await test('LB4d WebGL sauber in jedem Bild: wird frei', async () => {
    if (!(await glDa('LB4d'))) return;
    await weichBis('LB4d: wird frei', async () => (await stand()).veil === 'frei', 25_000);
  });
  await test('LB4e WebGL leer, nach 4 s in jedem Bild Treffer: nie offen', async () => {
    if (!(await glDa('LB4e'))) return;
    await bisSekunde(11_000);
    const st = await stand();
    console.log(`R5 firefox LB4e: Verlauf ${verlaufKurz(st)}`);
    weich(st.offenBilder === 0, `LB4e: offenBilder === 0 (${st.offenBilder})`);
    weich(st.veil === 'verdeckt', `LB4e: Endurteil verdeckt (${st.veil})`);
  });

  const STELLEN = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  for (const [name, b, h, a] of [['LB10a', 1920, 1080, 96], ['LB10b', 3840, 2160, 128]]) {
    await test(`${name} kleine Aenderung auf grosser Leinwand (${b} mal ${h}, Ausschnitt ${a}): an 12 Stellen nach 600 ms nicht mehr frei`, async () => {
      await oeffne('LB10', `&b=${b}&h=${h}&a=${a}`);
      await bis('Vorbedingung: grosse saubere Leinwand wird frei', async () => (await stand()).veil === 'frei', 30_000);
      const zeiten = [];
      for (const [fx, fy] of STELLEN) {
        await warte(3000);
        await driver.executeScript('window.S.stelle(arguments[0], arguments[1])', fx, fy);
        await warte(1500);
        const r = (await stand()).reaktion;
        zeiten.push(`(${fx},${fy}) ${r === null ? 'nie' : r + ' ms'}`);
        weich(r !== null && r <= 600, `${name}: Stelle (${fx}, ${fy}) nach hoechstens 600 ms nicht mehr frei (offenMs ${r === null ? 'nie' : r})`);
        await driver.executeScript('window.S.sauber()');
        await weichBis(`${name}: nach dem Zuruecksetzen wieder frei`, async () => (await stand()).veil === 'frei', 20_000);
      }
      console.log(`R5 firefox ${name}: offenMs je Stelle ${zeiten.join('; ')}`);
    });
  }

  await test('LB10c Feld 64 mal 64 auf 1280 mal 720: an fuenf Orten steigt leinwandNeu binnen 1500 ms um mindestens 1', async () => {
    await oeffne('LB10c');
    await bis('Vorbedingung: saubere Leinwand wird frei', async () => (await stand()).veil === 'frei', 30_000);
    const log = [];
    for (const [fx, fy] of [[0.1, 0.1], [0.9, 0.1], [0.5, 0.5], [0.1, 0.9], [0.9, 0.9]]) {
      await warte(3000);
      const n0 = await zaehler('leinwandNeu');
      const t0 = Date.now();
      await driver.executeScript('window.S.stelle(arguments[0], arguments[1])', fx, fy);
      let n1 = n0;
      while (Date.now() - t0 < 1500 && n1 < n0 + 1) {
        await warte(50);
        n1 = await zaehler('leinwandNeu');
      }
      log.push(`(${fx},${fy}) leinwandNeu ${n0}>${n1} nach ${Date.now() - t0} ms`);
      weich(n1 >= n0 + 1, `LB10c: Feld bei (${fx}, ${fy}) bemerkt, leinwandNeu steigt binnen 1500 ms (${n0} zu ${n1})`);
      await driver.executeScript('window.S.sauber()');
      await weichBis('LB10c: nach dem Zuruecksetzen wieder frei', async () => (await stand()).veil === 'frei', 20_000);
    }
    console.log(`R5 firefox LB10c: ${log.join('; ')}`);
  });

  await test('LB2h vorlaeufig unter Last: stehende freie Leinwand neben 16 dauernd bemalten, Treffer nach Ruhe: binnen 1000 ms nicht mehr frei', async () => {
    await oeffne('LB2h');
    await bis('Vorbedingung: stehende saubere Leinwand wird frei', async () => (await stand()).veil === 'frei', 90_000);
    await warte(3000);
    await driver.executeScript('window.S.malTreffer()');
    await weichBis('LB2h: Leinwand nicht mehr frei', async () => (await stand()).reaktion !== null, 5000);
    const r = (await stand()).reaktion;
    console.log(`R5 firefox LB2h: Reaktion ${r} ms`);
    weich(r !== null && r <= 1000, `LB2h: nach hoechstens 1000 ms nicht mehr frei, auch wenn die Pruefung wartet (Reaktion ${r})`);
  });

  await test('LB6b Spiegel spaet: eine zuerst leere, beobachtete Leinwand wird Spiegel und steht danach nicht mehr beim Waechter', async () => {
    await oeffne('LB6b');
    const urteile = () => driver.executeScript('return window.S.urteile()');
    await bis('Vorbedingung: die gewoehnliche Leinwand wird frei', async () => (await urteile()).kontrolle === 'frei', 25_000);
    // Bis zum Start des Videos (4 s) darf es einen Augenblick dauern, bis die leere Spiegel-Leinwand mit beim Waechter steht: hoechster Wert bis dahin.
    let vor = 0;
    const verlaufB = [];
    for (let t = 500; t <= 3900; t += 400) {
      await bisSekunde(t);
      const b = await zaehler('leinwandBeobachtet');
      verlaufB.push(`${t} ms: ${b}`);
      vor = Math.max(vor, b);
    }
    console.log(`R5 firefox LB6b: leinwandBeobachtet vor dem Video ${verlaufB.join('; ')}`);
    weich(vor === 2, `LB6b: vor dem Video ist die leere Spiegel-Leinwand mit beim Waechter (leinwandBeobachtet 2, Wert ${vor})`);
    await bis('Vorbedingung: Spiegel folgt dem Urteil des Videos', async () => {
      const u = await urteile();
      return u.spiegel !== null && u.spiegel === u.video;
    }, 40_000);
    await warte(3000);
    console.log(`R5 firefox LB6b: leinwandBeobachtet ${vor} vor dem Video, Urteile ${JSON.stringify(await urteile())}`);
    const nach = await zaehler('leinwandBeobachtet');
    weich(nach === 1, `LB6b: nach dem Binden nur die gewoehnliche Leinwand beobachtet (Wert ${nach})`);
  });

  await test('LB2i Treffer direkt nach einer Stichprobe: dreimal hintereinander, offenMs hoechstens 600', async () => {
    await oeffne('LB2i');
    const werte = [];
    for (let i = 0; i < 3; i++) {
      await driver.executeScript('window.S.sauber()');
      await bis(`Vorbedingung ${i + 1}: sauber wird frei`, async () => (await stand()).veil === 'frei', 30_000);
      await warte(2500);
      await driver.executeScript('window.S.arm()');
      await weichBis(`LB2i ${i + 1}: Leinwand nicht mehr frei`, async () => (await stand()).reaktion !== null, 8000);
      werte.push((await stand()).reaktion);
    }
    console.log(`R5 firefox LB2i: Reaktion nach Treffer direkt nach einer Stichprobe ${werte.join(', ')} ms`);
    weich(Math.max(...werte.map((w) => w ?? 99_999)) <= 600, `LB2i: Treffer direkt nach einer Stichprobe, offenMs hoechstens 600 (Werte ${werte.join(', ')})`);
  });

  // Regel R6-B-L, wie in Chromium: je Durchgang eine frische Seite (der ERSTE Treffer steht bis zum Urteil offen).
  await test('LB9i Treffer direkt nach einer Stichprobe einer laufenden Leinwand: dreimal, Treffer hoechstens 1050 ms offen, Abstand der Stichproben 750 ms und nie ueber dem Takt', async () => {
    const offen = [];
    const reaktionen = [];
    const abstaende = [];
    for (let i = 0; i < 3; i++) {
      await oeffne('LB9i');
      await bis(`Vorbedingung ${i + 1}: sauber wird frei`, async () => (await stand()).veil === 'frei', 30_000);
      await bis(`Vorbedingung ${i + 1}: die Leinwand ist laufend`, async () => (await zaehler('leinwandLaufend')) >= 1, 20_000);
      const abLaufend = await driver.executeScript('return window.S.probenZeiten.length');
      await warte(4500);
      if ((await stand()).veil !== 'frei') throw new Error(`Vorbedingung ${i + 1}: frei beim Scharfstellen`);
      if ((await zaehler('leinwandLaufend')) < 1) throw new Error(`Vorbedingung ${i + 1}: laufend beim Scharfstellen`);
      await driver.executeScript('window.S.arm()');
      await weichBis(`LB9i ${i + 1}: Leinwand nicht mehr frei`, async () => (await stand()).reaktion !== null, 8000);
      await warte(300);
      const st = await stand();
      const lauf = (await driver.executeScript('return window.S.probenZeiten')).slice(abLaufend);
      for (let j = 1; j < lauf.length; j++) abstaende.push(lauf[j] - lauf[j - 1]);
      weich(st.offenBilder >= 1, `LB9i ${i + 1}: Vorbedingung, der Treffer stand offen zu sehen (offenBilder ${st.offenBilder})`);
      weich(lauf.length >= 3, `LB9i ${i + 1}: Vorbedingung, mindestens drei Stichproben der laufenden Leinwand gezaehlt (${lauf.length})`);
      offen.push(st.offenMsMax);
      reaktionen.push(st.reaktion);
    }
    console.log(`R5 firefox LB9i: Offen-Zeit des ersten Treffers direkt nach einer Stichprobe ${offen.join(', ')} ms, Reaktion ${reaktionen.join(', ')} ms, Abstaende der Stichproben ${abstaende.join(', ')} ms`);
    weich(Math.max(...offen) <= 1050, `LB9i: Treffer direkt nach einer Stichprobe einer laufenden Leinwand hoechstens 1050 ms offen (Werte ${offen.join(', ')})`);
    weich(Math.max(...abstaende, 0) <= 1050, `LB9i: Abstand der Stichproben einer laufenden Leinwand hoechstens der Takt plus ein Bild (1050 ms, Werte ${abstaende.join(', ')})`);
    // Der gewoehnliche Abstand ist der Takt minus Vorhalt (750 ms); mittlerer Wert, damit ein einzelner Verzug die Zeile nicht bricht.
    const mittlerer = [...abstaende].sort((a, b) => a - b)[Math.floor(abstaende.length / 2)] ?? 99_999;
    weich(mittlerer <= 800, `LB9i: mittlerer Abstand der Stichproben hoechstens 800 ms (Werte ${abstaende.join(', ')})`);
  });

  // Wie in Chromium: vier laufende Leinwaende teilen das Budget, der Treffer kommt direkt nach dem Beginn einer Pruefung und bleibt stehen.
  await test('LB9j vier laufende Leinwaende, Treffer direkt nach dem Beginn einer Pruefung und dann stehend: dreimal, Treffer hoechstens 2100 ms offen', async () => {
    const offen = [];
    const reaktionen = [];
    for (let i = 0; i < 3; i++) {
      await oeffne('LB9i', '&n=4&arm=neu');
      await bis(`Vorbedingung ${i + 1}: sauber wird frei`, async () => (await stand()).veil === 'frei', 30_000);
      await bis(`Vorbedingung ${i + 1}: vier Leinwaende sind laufend`, async () => (await zaehler('leinwandLaufend')) >= 4, 20_000);
      await warte(4500);
      if ((await stand()).veil !== 'frei') throw new Error(`Vorbedingung ${i + 1}: die erste Leinwand ist frei beim Scharfstellen`);
      await driver.executeScript('window.S.arm()');
      await weichBis(`LB9j ${i + 1}: Leinwand nicht mehr frei`, async () => (await stand()).reaktion !== null, 8000);
      await warte(300);
      const st = await stand();
      weich(st.offenBilder >= 1, `LB9j ${i + 1}: Vorbedingung, der Treffer stand offen zu sehen (offenBilder ${st.offenBilder})`);
      offen.push(st.offenMsMax);
      reaktionen.push(st.reaktion);
    }
    console.log(`R5 firefox LB9j: Offen-Zeit des Treffers ${offen.join(', ')} ms, Reaktion ${reaktionen.join(', ')} ms`);
    // Ohne Wartezeit laege die Offen-Zeit beim Abstand der Stichproben plus Pruefdauer (rund 800 ms): dann haette der Fall die Wartestelle nicht getroffen.
    weich(Math.max(...offen) > 900, `LB9j: Vorbedingung, mindestens ein Durchgang wartete auf das Budget (Offen-Zeit ueber 900 ms, Werte ${offen.join(', ')})`);
    weich(Math.max(...offen) <= 2100, `LB9j: Treffer hoechstens 2100 ms offen (Werte ${offen.join(', ')})`);
  });

  await test('LB8 Pause und wieder an: Zaehler fallen auf 0 und steigen wieder, danach wie LB2a', async () => {
    await oeffne('LB8');
    await bis('Vorbedingung: sauber wird frei', async () => (await stand()).veil === 'frei', 25_000);
    await weichBis('LB8: vor der Pause beobachtet', async () => (await zaehler('leinwandBeobachtet')) >= 1, 10_000);
    await setze({ pause: true });
    await bis('Pause', () => driver.executeScript("return document.documentElement.getAttribute('data-veil-seite') === 'aus'"), 20_000);
    await warte(800);
    const pause = await status();
    weich(pause === null || pause.leinwandBeobachtet === 0, `LB8: in der Pause Zaehler 0 oder Status weg (${JSON.stringify(pause)})`);
    await setze({ pause: false });
    await bis('Pause vorbei', () => driver.executeScript("return document.documentElement.getAttribute('data-veil-seite') === null"), 20_000);
    await weichBis('LB8: Zaehler steigen wieder', async () => (await zaehler('leinwandBeobachtet')) >= 1, 25_000);
    await bis('Vorbedingung: nach der Pause wieder frei', async () => (await stand()).veil === 'frei', 25_000);
    await warte(1000);
    await driver.executeScript('window.S.treffer()');
    await warte(6000);
    const st = await stand();
    console.log(`R5 firefox LB8: offenMs ${st.offenMsMax}, Episoden ${JSON.stringify(st.episoden)}`);
    weich(st.offenMsMax <= 600, `LB8: nach der Pause offenMs hoechstens 600 (${st.offenMsMax})`);
    weich(st.veil === 'verdeckt', `LB8: Endurteil verdeckt (${st.veil})`);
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
console.log('firefox: alle Tests des Leinwand-Inhalts gruen');
process.exit(0);
