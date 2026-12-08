// Firefox-Test der Fuesse im Erkenner (Fund F4, Entscheidung 313): die zwei sitzenden Beispielbilder mit Sohlen zum Betrachter, geprueft ueber
// `pruefe`-Nachrichten an den echten Erkenner im Firefox-Hintergrund. Gleiche Pruefungen wie tests/chromium/erkenner-fuesse.spec.ts:
//   (1) beide Sohlen zu mindestens 90 Prozent von der Vereinigung der Treffer-Kaestchen der Zone feet gedeckt,
//   (2) nur dazu: Treffer mit feet aus stehen unveraendert und in derselben Reihenfolge am Anfang der Liste mit feet an; Flaechen ausser feet gleich,
//   (3) zwei Pruefungen desselben Bilds liefern dasselbe, (4) mit feet aus keine Flaeche der Zone feet,
//   (5) die Schwelle ist nur ein Filter auf die Liste bei 0,10, (6) Kosten ueber den Status-Zaehler `laeufe`, (9) Kosten (`laeufe` steigt im Video-Anfang, bei Canvas und im Zonen-Video um genau 1), (7) Personen-Preset mit feet aus,
//   (8) Video-Anfang, Canvas (ohne `verschmelzen`) und Zonen-Video (mit `vorrang`): kein zweiter Durchgang, Treffer und Flaechen gleich denen des ersten Durchgangs allein; der Bild-Weg deckt beide Sohlen.
// Der zweite Durchgang laeuft nur im Bild-Weg (`verschmelzen: true`, ohne `vorrang`): alle Pruefungen dieser Datei schicken `verschmelzen: true`, ausser sie sagen ausdruecklich false. (1) schreibt Prozentwerte und Fuss-Treffer immer ins Protokoll.
// Die Bilder liegen ausserhalb des Repos und werden nur gelesen. Fehlt eine Datei: rot, ausser mit VEIL_OHNE_TESTBILDER=1 (dann laut uebersprungen).
// Erweiterungsseiten (moz-extension://) erreicht der Test wie gesicht.test.mjs: feste interne UUID per Einstellung und ein Tab, den der Chrome-Kontext oeffnet.
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vervollstaendige } from '../../src/einstellungen.ts';
import { berechneBildFlaechen } from '../../src/erkenner/zonen.ts';
import { bildFlaechenNurDazu, FUSS_MAX_AUSSCHNITTE, fussAusschnitte } from '../../src/erkenner/fuss-zweitlauf.ts';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { mitReitern, oeffneReiter, oeffneReiterFuer } from './reiter-hilfe.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 180 s ueberschritten');
  process.exit(1);
}, 180_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const basis = `http://127.0.0.1:${port}`;
const GECKO_ID = 'veil@hypnomia';
const BILDER_ORDNER = path.resolve(wurzel, '../02 Assets Mia/beispielfrau/vorschau-kandidaten');
// Sohlen [x, y, Breite, Hoehe] im Original 640 x 960, von Hand gelesen (MESSUNG-F4-FUESSE.md)
const FAELLE = [
  { datei: 'a-sitzend-sohlen-4.webp', sohlen: [['links', [40, 692, 145, 213]], ['rechts', [250, 705, 108, 230]]] },
  { datei: 'a-sitzend-sohlen-6.webp', sohlen: [['links', [213, 758, 102, 187]], ['rechts', [345, 762, 107, 183]]] },
];
const MIN_DECKUNG = 90;
const PORTRAET = 'a-portraet-10.webp';
// Bild fuer die Kosten im Video-Weg (9): ganzer Koerper von vorn, dort sind mehrere Fuss-Ausschnitte zu erwarten.
const GANZ = 'a-ganzkoerper-vorn-2.webp';
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';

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
let server;
const uuid = randomUUID();

// Oeffnet eine Erweiterungsseite in einem neuen Tab und wechselt dorthin.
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

async function schliesse() {
  const alle = await driver.getAllWindowHandles();
  if (alle.length > 1) {
    await driver.close();
    await driver.switchTo().window((await driver.getAllWindowHandles())[0]);
  }
}

// Fuehrt Code mit `api` (browser-Objekt der Seite) aus; der Code ruft `fertig(wert)` mit einem JSON-tauglichen Wert.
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

// Fragt `fn` im Takt ab, bis es einen wahren Wert liefert.
async function bis(beschreibung, fn, frist = 20_000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(50);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)})`);
}

const status = () => imSeitenkontext(`return JSON.parse(JSON.stringify(await api.runtime.sendMessage({ ziel: 'erkenner', typ: 'status' })));`);

// Prueft ein Bild im Seitenkontext der Einstellungsseite (dort laeuft runtime.sendMessage). Wahl: feetAn (Standard an), nurKoerper (Gesichtszonen aus),
// schwelle, preset, verschmelzen, vorrang. Alle anderen Zonen an. `verschmelzen` gilt, ausser es ist ausdruecklich false (der zweite Durchgang laeuft nur im Bild-Weg).
function pruefeBild(dataUrl, wahl = {}) {
  return imSeitenkontext(
    `
    const [dataUrl, w] = args;
    const zonen = {};
    for (const n of ['eyes','mouth','face','head']) zonen[n] = { an: !w.nurKoerper };
    for (const n of ['breast','genitals','buttocks','belly','armpits']) zonen[n] = { an: true, bedeckt: true };
    zonen.feet = w.feetAn === false ? { an: false } : { an: true, bedeckt: true };
    const e = { schwelle: w.schwelle ?? 0.1, zonen, rand: 0.15 };
    if (w.preset) e.preset = w.preset; else e.stil = 'mosaik';
    const n = { ziel: 'erkenner', typ: 'pruefe', id: 'ff-fuss', quelle: { art: 'daten', dataUrl }, breite: 0, hoehe: 0, einstellungen: e, rendern: false };
    if (w.verschmelzen !== false) n.verschmelzen = true;
    if (w.vorrang) n.vorrang = true;
    return JSON.parse(JSON.stringify(await api.runtime.sendMessage(n)));`,
    dataUrl,
    wahl,
  );
}
const laeufeStand = async () => (await status()).laeufe;

// Anteil der Sohle (Prozent), der von der Vereinigung der Boxen gedeckt ist, auf dem Pixelraster gezaehlt.
function deckung(sohle, boxen) {
  let drin = 0;
  const [sx, sy, sw, sh] = sohle;
  for (let y = sy; y < sy + sh; y++) {
    for (let x = sx; x < sx + sw; x++) if (boxen.some(([bx, by, bw, bh]) => x >= bx && x < bx + bw && y >= by && y < by + bh)) drin++;
  }
  return (100 * drin) / (sw * sh);
}
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let code = 0;
try {
  const urlen = new Map();
  let ohneBilder = false;
  for (const f of [...FAELLE, { datei: PORTRAET, sohlen: [] }, { datei: GANZ, sohlen: [] }]) {
    if (!existsSync(path.join(BILDER_ORDNER, f.datei))) {
      if (OHNE_TESTBILDER) {
        console.log(`firefox: AUSNAHME VEIL_OHNE_TESTBILDER=1: Fuss-Tests mit ${f.datei} uebersprungen`);
        ohneBilder = true;
      } else pruefe(false, `Testbild ${f.datei} fehlt (../02 Assets Mia/beispielfrau/vorschau-kandidaten); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
      continue;
    }
    urlen.set(f.datei, `data:image/webp;base64,${readFileSync(path.join(BILDER_ORDNER, f.datei)).toString('base64')}`);
  }
  if (urlen.size > 0) {
    server = await starteFixtureServer(port);
    const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
    optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
    const dienst = treiberDienst('--allow-system-access');
    driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
    mitReitern(driver);
    await driver.manage().setTimeouts({ pageLoad: 30_000, script: 120_000 });
    const version = (await driver.getCapabilities()).get('browserVersion');
    await installiere(driver, paket);
    console.log(`firefox: Version ${version}`);
    await oeffne('options.html');
    await bis('Status 320n bereit', async () => {
      const s = await status();
      return s && s.ok && s.bereit ? s : null;
    });

    const sohlenDeckung = (f, breite, hoehe, boxen) =>
      f.sohlen.map(([name, b]) => [name, deckung([Math.round((b[0] * breite) / 640), Math.round((b[1] * hoehe) / 960), Math.round((b[2] * breite) / 640), Math.round((b[3] * hoehe) / 960)], boxen)]);
    for (const f of FAELLE) {
      const url = urlen.get(f.datei);
      if (!url) continue;
      const an = await pruefeBild(url);
      const aus = await pruefeBild(url, { feetAn: false });
      const nochmal = await pruefeBild(url);
      pruefe(an.ok === true && aus.ok === true && nochmal.ok === true, `${f.datei}: Antworten ok (${an.fehler} ${aus.fehler} ${nochmal.fehler})`);
      if (!(an.ok && aus.ok && nochmal.ok)) continue;
      console.log(`firefox: ${f.datei} ${an.breite}x${an.hoehe}, Treffer feet an ${an.treffer.length}, feet aus ${aus.treffer.length}`);
      // (2) nur dazu
      pruefe(gleich(an.treffer.slice(0, aus.treffer.length), aus.treffer), `${f.datei}: Treffer mit feet aus stehen unveraendert am Anfang der Liste mit feet an`);
      // Die Flaechen im Bild-Weg sind genau die Rechnung "nur dazu" aus den Treffern des ersten Durchgangs (feet aus) und den neuen Fuss-Treffern am Ende der Liste; verschmelzen
      // gleichrangige Flaechen im Bild-Weg, sind die Flaechen ausser feet nicht mehr einzeln mit denen ohne feet vergleichbar, darum wird hier nachgerechnet.
      const zonenBild = {};
      for (const n of ['eyes', 'mouth', 'face', 'head']) zonenBild[n] = { an: true };
      for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'armpits', 'feet']) zonenBild[n] = { an: true, bedeckt: true };
      const bildE = vervollstaendige({ schwelle: 0.1, zonen: zonenBild, rand: 0.15, stil: 'mosaik' });
      pruefe(gleich(bildFlaechenNurDazu(aus.treffer, an.treffer.slice(aus.treffer.length), aus.treffer, bildE, false, an.breite, an.hoehe, true), an.flaechen), `${f.datei}: Flaechen im Bild-Weg sind die Rechnung nur dazu aus dem ersten Durchgang und den neuen Fuss-Treffern`);
      // Ohne `verschmelzen` (kein zweiter Durchgang) sind die Flaechen der Zonen ausser feet mit feet an und aus gleich.
      const ohneFuss = (l) => l.filter((x) => x.zone !== 'feet');
      const anOhne = await pruefeBild(url, { verschmelzen: false });
      const ausOhne = await pruefeBild(url, { feetAn: false, verschmelzen: false });
      pruefe(gleich(anOhne.treffer, aus.treffer) && gleich(ohneFuss(anOhne.flaechen), ohneFuss(ausOhne.flaechen)), `${f.datei}: ohne verschmelzen: Treffer gleich dem ersten Durchgang, Flaechen ausser feet in beiden Pruefungen gleich`);
      // (3) reproduzierbar
      pruefe(gleich(nochmal.treffer, an.treffer) && gleich(nochmal.flaechen, an.flaechen), `${f.datei}: zwei Pruefungen liefern dieselben Treffer und Flaechen`);
      // (4) Gegenprobe
      pruefe(aus.flaechen.filter((x) => x.zone === 'feet').length === 0, `${f.datei}: mit feet aus keine Flaeche der Zone feet`);
      pruefe(anOhne.flaechen.filter((x) => x.zone === 'feet').length > 0, `${f.datei}: mit feet an (ohne verschmelzen) mindestens eine Flaeche der Zone feet`);
      // Im Bild-Weg kann eine Fuss-Flaeche in einer gleichrangigen verschmolzen sein: jeder Fuss-Treffer ist dann trotzdem von den Flaechen gedeckt.
      for (const t of an.treffer.filter((x) => x.zone === 'feet')) pruefe(deckung(t.box, an.flaechen.map((x) => x.box)) >= 100, `${f.datei}: Fuss-Treffer ${JSON.stringify(t.box)} im Bild-Weg von den Flaechen gedeckt`);
      // (5) Schwelle ist nur ein Filter (nur Koerperzonen, YuNet laeuft nicht). Liegt ein Wert auf einer Schwelle (Rundungsfall), wird eine Schwelle daneben genommen.
      const basisListe = (await pruefeBild(url, { nurKoerper: true, schwelle: 0.1 })).treffer;
      pruefe(!basisListe.some((t) => t.quelle === 'yunet'), `${f.datei}: nur Koerperzonen: kein YuNet-Treffer`);
      for (const wunsch of [0.15, 0.2, 0.25]) {
        let sw = wunsch;
        if (basisListe.some((t) => Math.abs(t.score - sw) < 0.0006)) {
          sw = wunsch + 0.0123;
          console.log(`firefox: ${f.datei}: ein Treffer liegt auf ${wunsch}, Schwelle daneben ${sw}`);
        }
        const hoch = (await pruefeBild(url, { nurKoerper: true, schwelle: sw })).treffer;
        pruefe(gleich(hoch, basisListe.filter((t) => t.score >= sw)), `${f.datei}: Schwelle ${sw} ist nur ein Filter auf die Liste bei 0,10`);
      }
      // (7) Personen-Preset: (a) mit feet aus lief der zweite Durchgang, (b) nur dazu, gerechnet (Bild-Weg, mit `verschmelzen`), (c) mit feet an decken die Flaechen beide Sohlen; (8) Video-Weg und Bild-Weg.
      // Bei feet aus wird KEINE Sohlen-Deckung verlangt: `berechnePersonen` (zonen.ts) bildet Gruppen nach Naehe und nimmt eine Gruppe nur, wenn ein Treffer einer eingeschalteten Zone
      // darin liegt; Fuesse weit unter dem Rumpf (Sitzbild 6) bilden eine eigene Gruppe, die bei feet aus nicht zaehlt, mit und ohne die neuen Treffer. Die Werte stehen nur im Protokoll.
      const person = await pruefeBild(url, { feetAn: false, preset: 'person-mosaik' });
      const pFeet = person.treffer.filter((t) => t.zone === 'feet');
      const pD = sohlenDeckung(f, person.breite, person.hoehe, person.flaechen.map((x) => x.box));
      console.log(`firefox: ${f.datei} Personen-Preset, feet aus: feet-Treffer ${JSON.stringify(pFeet.map((t) => [t.score, t.box]))}, Deckung der Flaechen ${pD.map(([n, p]) => `${n} ${p.toFixed(1)}`)}`);
      pruefe(pFeet.length >= 2, `${f.datei}: Personen-Preset mit feet aus: mindestens zwei feet-Treffer (${pFeet.length})`);
      // (7a) der erste Durchgang allein (feet aus, kein Personen-Preset: kein zweiter Durchgang) steht unveraendert vorn, es kommen Fuss-Treffer dazu
      const erster = await pruefeBild(url, { feetAn: false });
      pruefe(gleich(person.treffer.slice(0, erster.treffer.length), erster.treffer), `${f.datei}: Personen-Preset feet aus: Treffer des ersten Durchgangs stehen unveraendert vorn`);
      pruefe(pFeet.length > erster.treffer.filter((t) => t.zone === 'feet').length, `${f.datei}: Personen-Preset feet aus: mehr Fuss-Treffer als im ersten Durchgang (${pFeet.length})`);
      // (7b) nur dazu, gerechnet mit berechneBildFlaechen wie der Erkenner im Bild-Weg (Treffer des ersten Durchgangs, ganzVerdecken aus, mit verschmelzen)
      const zonenOhneFuss = {};
      for (const n of ['eyes', 'mouth', 'face', 'head']) zonenOhneFuss[n] = { an: true };
      for (const n of ['breast', 'genitals', 'buttocks', 'belly', 'armpits']) zonenOhneFuss[n] = { an: true, bedeckt: true };
      zonenOhneFuss.feet = { an: false };
      const pe = vervollstaendige({ schwelle: 0.1, zonen: zonenOhneFuss, rand: 0.15, preset: 'person-mosaik' });
      const basisFl = berechneBildFlaechen(erster.treffer, erster.treffer, pe, false, erster.breite, erster.hoehe, true);
      const antwortBoxen = person.flaechen.map((x) => x.box);
      pruefe(basisFl.length > 0, `${f.datei}: Personen-Preset: Flaechen des ersten Durchgangs vorhanden`);
      for (const bf of basisFl) pruefe(deckung(bf.box, antwortBoxen) >= 100, `${f.datei}: Flaeche ${JSON.stringify(bf.box)} des ersten Durchgangs von den Flaechen der Antwort gedeckt`);
      // (7c) mit feet an decken die Flaechen beide Sohlen
      const mitFuss = await pruefeBild(url, { preset: 'person-mosaik' });
      const cD = sohlenDeckung(f, mitFuss.breite, mitFuss.hoehe, mitFuss.flaechen.map((x) => x.box));
      console.log(`firefox: ${f.datei} Personen-Preset, feet an: Deckung der Flaechen ${cD.map(([n, p]) => `${n} ${p.toFixed(1)}`)}`);
      pruefe(cD.every(([, p]) => p >= MIN_DECKUNG), `${f.datei}: Personen-Preset feet an: Flaechen decken beide Sohlen zu mindestens ${MIN_DECKUNG} Prozent (${JSON.stringify(cD)})`);
      // (8) Video-Anfang und Canvas (ohne `verschmelzen`, ohne `vorrang`) und Zonen-Video (`vorrang`, ohne `verschmelzen`): kein zweiter Durchgang, Treffer und Flaechen sind die des ersten
      // Durchgangs allein (Treffer: Antwort mit feet aus; Flaechen: berechneBildFlaechen aus diesen Treffern mit feet an, ohne `verschmelzen`, wie der Erkenner). Kein neuer Fuss-Treffer.
      const zonenMitFuss = { ...zonenOhneFuss, feet: { an: true, bedeckt: true } };
      const videoE = vervollstaendige({ schwelle: 0.1, zonen: zonenMitFuss, rand: 0.15, stil: 'mosaik' });
      for (const [name, w] of [['Video-Anfang und Canvas', { verschmelzen: false }], ['Zonen-Video', { vorrang: true, verschmelzen: false }]]) {
        const video = await pruefeBild(url, w);
        pruefe(gleich(video.treffer, erster.treffer), `${f.datei} ${name}: Treffer gleich dem ersten Durchgang allein`);
        pruefe(gleich(video.flaechen, berechneBildFlaechen(erster.treffer, erster.treffer, videoE, false, erster.breite, erster.hoehe, false)), `${f.datei} ${name}: Flaechen gleich der Rechnung aus dem ersten Durchgang allein`);
        console.log(`firefox: ${f.datei} ${name}: ${video.treffer.length} Treffer, ${video.flaechen.length} Flaechen, gleich dem ersten Durchgang`);
      }
      // Bild-Weg (mit `verschmelzen`): beide Sohlen zu mindestens MIN_DECKUNG Prozent gedeckt
      const bildWeg = await pruefeBild(url, { verschmelzen: true });
      const dBild = sohlenDeckung(f, bildWeg.breite, bildWeg.hoehe, bildWeg.flaechen.map((x) => x.box));
      console.log(`firefox: ${f.datei} Bild-Weg: Deckung der Flaechen ${dBild.map(([n, p]) => `${n} ${p.toFixed(1)}`)}`);
      pruefe(dBild.every(([, p]) => p >= MIN_DECKUNG), `${f.datei} Bild-Weg: Flaechen decken beide Sohlen zu mindestens ${MIN_DECKUNG} Prozent (${JSON.stringify(dBild)})`);
    }
    // (6) Kosten ueber den Zaehler laeufe
    if (urlen.has(PORTRAET) && urlen.has(FAELLE[0].datei)) {
      const messe = async (datei, w) => {
        const vor = await laeufeStand();
        const a = await pruefeBild(urlen.get(datei), w);
        return { delta: (await laeufeStand()) - vor, antwort: a };
      };
      const aus = await messe(FAELLE[0].datei, { feetAn: false });
      pruefe(aus.delta === 1, `Laeufe feet aus, kein Personen-Preset: ${aus.delta} (erwartet 1)`);
      const por = await messe(PORTRAET, {});
      console.log(`firefox: Laeufe feet an ${PORTRAET}: ${por.delta}, feet-Treffer ${por.antwort.treffer.filter((t) => t.zone === 'feet').length}`);
      pruefe(por.delta === 1, `Laeufe feet an, Bild ohne Fuss-Treffer: ${por.delta} (erwartet 1)`);
      const sitz = await messe(FAELLE[0].datei, {});
      const ausschnitte = fussAusschnitte(aus.antwort.treffer, aus.antwort.breite, aus.antwort.hoehe);
      console.log(`firefox: Laeufe feet an ${FAELLE[0].datei}: ${sitz.delta}, Ausschnitte ${JSON.stringify(ausschnitte)}`);
      pruefe(sitz.delta === 1 + ausschnitte.length && sitz.delta >= 2 && sitz.delta <= 1 + FUSS_MAX_AUSSCHNITTE, `Laeufe feet an sitz-4: ${sitz.delta}, Ausschnitte ${ausschnitte.length}`);
    }
    // (9) Kosten: Video-Anfang, Canvas und Zonen-Video ohne Ausschnitt (Zaehler um genau 1), im Bild-Weg alle Ausschnitte; ein Bild braucht im Bild-Weg zwei oder mehr
    if (urlen.has(GANZ) && FAELLE.every((f) => urlen.has(f.datei))) {
      let meiste = 0;
      for (const datei of [GANZ, ...FAELLE.map((f) => f.datei)]) {
        const url = urlen.get(datei);
        const erster = await pruefeBild(url, { feetAn: false });
        const ausschnitte = fussAusschnitte(erster.treffer, erster.breite, erster.hoehe);
        meiste = Math.max(meiste, ausschnitte.length);
        const vor = await laeufeStand();
        await pruefeBild(url, { vorrang: true, verschmelzen: false });
        const video = (await laeufeStand()) - vor;
        const vor1 = await laeufeStand();
        await pruefeBild(url, { verschmelzen: false });
        const anfang = (await laeufeStand()) - vor1;
        const vor2 = await laeufeStand();
        await pruefeBild(url, {});
        const bild = (await laeufeStand()) - vor2;
        console.log(`firefox: Laeufe ${datei}: Ausschnitte ${ausschnitte.length}, Zonen-Video ${video}, Video-Anfang und Canvas ${anfang}, Bild-Weg ${bild}`);
        pruefe(video === 1, `${datei} Zonen-Video: ${video} Laeufe bei ${ausschnitte.length} Ausschnitten (erwartet 1)`);
        pruefe(anfang === 1, `${datei} Video-Anfang und Canvas: ${anfang} Laeufe bei ${ausschnitte.length} Ausschnitten (erwartet 1)`);
        pruefe(bild === 1 + ausschnitte.length, `${datei} Bild-Weg: ${bild} Laeufe bei ${ausschnitte.length} Ausschnitten`);
      }
      pruefe(meiste >= 2, `mindestens ein Bild mit zwei Ausschnitten im Bild-Weg (groesste Zahl ${meiste})`);
    }
    // (1) zuletzt: Deckung der Sohlen, Prozentwerte und Fuss-Treffer immer ins Protokoll
    for (const f of FAELLE) {
      const url = urlen.get(f.datei);
      if (!url) continue;
      const an = await pruefeBild(url);
      const erster = (await pruefeBild(url, { feetAn: false })).treffer;
      const feet = an.treffer.filter((t) => t.zone === 'feet').map((t) => t.box);
      const werte = sohlenDeckung(f, an.breite, an.hoehe, feet);
      const ausschn = fussAusschnitte(erster, an.breite, an.hoehe);
      const meldung = `${f.datei}: Deckung ${werte.map(([n, p]) => `${n} ${p.toFixed(1)} Prozent`).join(', ')} (verlangt mindestens ${MIN_DECKUNG}), feet-Treffer ${JSON.stringify(an.treffer.filter((t) => t.zone === 'feet').map((t) => [t.score, t.box]))}, Ausschnitte ${JSON.stringify(ausschn)}`;
      console.log(`firefox: ${meldung}`);
      pruefe(werte.every(([, p]) => p >= MIN_DECKUNG), meldung);
    }
  }
  void ohneBilder;
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  if (server) server.close();
}
console.log(`firefox: erkenner-fuesse.test ${ok} gruen, ${rot} rot`);
process.exit(code || (rot > 0 ? 1 : 0));
