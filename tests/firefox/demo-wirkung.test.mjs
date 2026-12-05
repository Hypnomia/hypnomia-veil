// Firefox: Wirkungs-Wachen der Demo (Entscheidung 322, Auftrag A1U) ueber geckodriver/WebDriver, die echte Erweiterung auf den lokalen Testseiten. Gegenstueck zu tests/chromium/demo-wirkung.spec.ts:
// was ohne Pack gespeichert ist und keine Pack-Daten braucht (person-mosaik, person-blur, mosaik-wort, Custom), wirkt weiter genau so; Mias Gesicht und Sticker fallen wie bisher auf Mosaik.
//   F4 Bild: person-blur ohne Pack deckt die ganze Person (Raster 16 px) bei "nur Feet an", gleich wie mit einem Pack ohne Freischaltung; die drei Rueckschreib-Wege (entfernePack, Abgleich mit
//            Kurzfassung ohne Meta, Abgleich ohne alles) lassen person-blur, person-mosaik, mosaik-wort und Custom stehen und schreiben mia-wort und mia-sticker auf Mosaik
//   F8 Erstes Pack im Browser: person-blur, person-mosaik, mosaik-wort und Custom bleiben, mosaik, blur und zensurbalken werden mia-wort mit Face an, gespeichertes mia-wort bleibt (Meldung wie vor der Demo)
//   F1 Video: person-blur und Custom ohne Pack malen in der Zonen-Leinwand dieselben Zeichenarten und Flaechen wie mit einem Pack ohne Freischaltung, mia-wort ohne Pack malt Mosaik
// Offen (mit Grund, siehe unten): F5 (kein Skript vor dem Laden der Seite im Treiber) und F6 (im Hintergrund-Tab drosselt Firefox die 2-ms-Abtastung, die Behauptung "nie offen" liesse sich so nicht belegen).
// Testbilder aus ../05 Testbilder (nie im Repo): fehlen sie, ist der Test ROT, nur mit VEIL_OHNE_TESTBILDER=1 wird er laut uebersprungen. Firefox stumm.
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
import { starteFixtureServer } from '../fixtures-server.mjs';
import sharp from 'sharp';
import { baueDummyPack } from '../../scripts/pack/baue-pack.mjs';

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
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const basis = `http://127.0.0.1:${port}`;
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';
// VEIL_NUR=bild|rueck|f8|video: nur diesen Abschnitt fahren (Standard alle)
const NUR = process.env.VEIL_NUR ?? '';
const dran = (x) => NUR === '' || NUR === x;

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
const KOERPER = '_DSC6278.JPG';
const VIDEO_BILD = 'IMG_0260.jpg'; // wie tests/firefox/video-zonen.test.mjs (die Aufnahme dieses Bildes erkennt Firefox verlaesslich)
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ALLE_ZONEN = ['eyes', 'mouth', 'face', 'head', ...BEDECKBAR];
const zonenNur = (an) => Object.fromEntries(ALLE_ZONEN.map((n) => [n, BEDECKBAR.includes(n) ? { an: an.includes(n), bedeckt: true } : { an: an.includes(n) }]));
const grund = (an, extra = {}) => ({ version: 1, pause: false, schwelle: 0.1, rand: 0.15, zonen: zonenNur(an), augenbalken: false, ...extra });
// Eine Kurzfassung "Pack da, nichts freigeschaltet" (nur in storage.local: Seiten mit Schleier lesen sie, die Einstellungsseite wuerde sie abgleichen und loeschen).
const PACK_NUR_DA = { id: 'test-nur-da', version: '1.0.0', titel: 'T', freischaltungen: [], bilder: 0, vorschau: 0, chibis: 0, werbung: 0, sticker: 0, groesse: 1, importiert: 1 };
const ALLE_FREISCHALTUNGEN = ['stil:mia-patch', 'zensur:sticker'];
const text = (css) => js(`const e = document.querySelector(arguments[0]); return e ? e.textContent : null`, css);
const sichtbar = (css) => js(`const e = document.querySelector(arguments[0]); if (!e) return false; return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.hidden;`, css);

let optionenTab;
// Setzt den Stand roh (wie ein Altbestand ihn hinterliesse): Einstieg fertig, Einstellungen ersetzt, Pack nach Wunsch (nur die Kurzfassung). Laeuft im Tab der Optionen.
async function setzeStand(einst, pack) {
  await driver.switchTo().window(optionenTab);
  await entferne(['einstellungen', 'pack']);
  await setze({ einstieg: FERTIG, einstellungen: einst });
  if (pack) await setze({ pack });
}
// Das Dummy-Pack ueber die Oberflaeche importieren (Tab der Optionen), wie eine Person es tut; liefert die Meldung.
// `vorAnnehmen`: laeuft nach der Dateiwahl und vor "Accept" (ein Altbestand mia-wort wird sonst beim Oeffnen der Seite ohne Pack zurueckgesetzt).
async function importiereDummy(vorAnnehmen) {
  const dir = mkdtempSync(path.join(tmpdir(), 'veil-demo-wirkung-'));
  const datei = path.join(dir, 'dummy.miapack');
  writeFileSync(datei, (await baueDummyPack()).bytes);
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#datei')`));
  await driver.findElement(By.css('#datei')).sendKeys(datei);
  await bis('Lizenz-Block', async () => sichtbar('#lizenz-block'));
  if (vorAnnehmen) await vorAnnehmen();
  const annehmen = await driver.findElement(By.css('#annehmen'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, annehmen);
  await annehmen.click();
  await bis('Pack importiert', async () => (await speicher('pack'))?.freischaltungen?.includes('zensur:sticker'));
  await warte(500);
  return (await text('#meldung')) ?? '';
}
async function entfernePack() {
  const aus = await driver.findElement(By.css('#entfernen'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, aus);
  await aus.click();
  const ja = await driver.findElement(By.css('#entfernen-ja'));
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, ja);
  await ja.click();
  await bis('Pack entfernt', async () => (await speicher('pack')) === null && (await text('#pack-status')).includes('No pack yet'));
  await warte(400);
}
const optionenNeu = async () => {
  await driver.switchTo().window(optionenTab);
  await driver.navigate().refresh();
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#preset-karten input')`));
  await warte(800); // der Abgleich laeuft beim Oeffnen
};

// ---- Bild: die Seite custom.html (ein Bild vom Testserver) ----
const urteil = () => js('return document.getElementById("bild").dataset.veil ?? ""');
const bildHash = () =>
  driver.executeAsyncScript(
    `const fertig = arguments[arguments.length - 1];
     (async () => {
       const el = document.getElementById('bild');
       const bytes = await (await (await fetch(el.src)).blob()).arrayBuffer();
       return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
     })().then(fertig, (e) => fertig('FEHLER ' + e));`,
  );
// Wartet, bis das Bild 2,5 s lang unveraendert bleibt (fuenf gleiche Proben im Abstand von 0,5 s): die Seite malt manchmal in zwei Durchgaengen.
async function ruhenderHash() {
  let h = await bildHash();
  let gl = 0;
  for (let i = 0; i < 60; i++) {
    await warte(500);
    const n = await bildHash();
    if (n === h) {
      if (++gl >= 5) return n;
    } else {
      gl = 0;
      h = n;
    }
  }
  return h;
}
// Zellen (16 x 16 px) des angezeigten Bildes, in denen die mittlere Abweichung zum Original ueber 3 liegt: das Raster der gedeckten Flaeche.
const geaenderteZellen = (name) =>
  driver.executeAsyncScript(
    `const [name, fertig] = [arguments[0], arguments[arguments.length - 1]];
     (async () => {
       const holen = async (u) => createImageBitmap(await (await fetch(u)).blob());
       const a = await holen(document.getElementById('bild').src);
       const o = await holen('/testbild/nsfw/' + encodeURIComponent(name));
       const lies = (b) => { const c = new OffscreenCanvas(a.width, a.height); const g = c.getContext('2d'); g.drawImage(b, 0, 0, a.width, a.height); return g.getImageData(0, 0, a.width, a.height).data; };
       const p = lies(a), q = lies(o);
       const zelle = 16, zb = Math.ceil(a.width / zelle), zellen = [];
       for (let zy = 0; zy * zelle < a.height; zy++) for (let zx = 0; zx < zb; zx++) {
         let n = 0, summe = 0;
         for (let y = zy * zelle; y < Math.min(a.height, (zy + 1) * zelle); y++) for (let x = zx * zelle; x < Math.min(a.width, (zx + 1) * zelle); x++) {
           const i = (y * a.width + x) * 4;
           summe += (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; n++;
         }
         if (summe / Math.max(1, n) > 3) zellen.push(zy * zb + zx);
       }
       return { zb, zellen, b: a.width, h: a.height };
     })().then(fertig, (e) => fertig({ fehlerText: String(e) }));`,
    name,
  );
// Oeffnet die Testseite in einem neuen Tab, wartet auf "zensiert", ruft `fn`, kehrt zum Tab der Optionen zurueck.
async function aufBildSeite(fn) {
  await driver.switchTo().newWindow('tab');
  await driver.get(`${basis}/custom.html?satz=nsfw&bild=${encodeURIComponent(KOERPER)}`);
  try {
    await bis('Bild zensiert', async () => (await urteil()) === 'zensiert', 120_000);
    return await fn();
  } finally {
    await driver.close();
    await driver.switchTo().window(optionenTab);
  }
}
async function hashFuer(einst, pack) {
  await setzeStand(einst, pack);
  return aufBildSeite(async () => ({ hash: await ruhenderHash(), ...(await geaenderteZellen(KOERPER)) }));
}

// ---- Video: die Fixture video-zonen.html (ein 15-s-Video aus einem Testbild) und die Testhaken der Leinwand ----
const attr = (i, n) => js(`return document.getElementById(arguments[0])?.getAttribute(arguments[1]) ?? null`, i, n);
let verpassteAnlaeufe = 0;
// opt (wahlfrei, nur der Custom-Fall): opt.fertig(vor) sagt, ob die Lesung schon fertig ist; opt.video (breite, hoehe in CSS Pixeln) geht an window.neuesVideo. Ohne opt bleibt alles wie vorher.
async function videoMessung(einst, pack, opt = {}) {
  await setzeStand({ ...einst, pause: false, video: 'zonen' }, pack);
  await driver.switchTo().newWindow('tab');
  try {
    // Das Fenster der Medienzeit (2,9 bis 4,3 s) liegt kurz; ist der Treiber langsam und es wird verpasst, laeuft das Video weiter und erholt sich nie. Darum: bis zu vier Anlaeufe, jeder mit
    // frisch geladener Seite und neuem Video; jeder verpasste Anlauf steht als Zeile im Protokoll (mit der Sonde: Medienzeit, Modus, Urteil, warum verworfen). Die Pruefungen selbst bleiben.
    for (let anlauf = 1; anlauf <= 4; anlauf++) {
      await driver.get(`${basis}/video-zonen.html?satz=nsfw&bild=${encodeURIComponent(VIDEO_BILD)}&ohne=1&kurz=1`);
      await bis('Film bereit', async () => (await js('return document.documentElement.dataset.filmBereit ?? ""')) === '1', 90_000);
      await js('window.neuesVideo(arguments[0])', { id: 'v1', ...opt.video });
      let grund = 'nichts gesehen';
      let letzteMt = 0;
      // Protokoll (ohne Einfluss auf die Pruefung): wie oft welcher Grund gesetzt wurde (ohne Zahlen) und die groesste Abweichung bei "Flaechen nicht ruhig"
      const zaehler = {};
      let maxAbweichung = 0;
      const merke = (schluessel, text) => {
        grund = text;
        zaehler[schluessel] = (zaehler[schluessel] ?? 0) + 1;
      };
      const t0 = Date.now();
      const erg = await bis(
        'Boxen stabil',
        async () => {
          const modus = await attr('v1', 'data-veil-video-modus');
          const urteil = await attr('v1', 'data-veil');
          const lies = async () => {
            const roh = await attr('v1', 'data-veil-video-boxen');
            return roh ? JSON.parse(roh) : null;
          };
          if (modus !== 'zonen' || urteil !== 'zensiert') {
            merke('modus', `modus ${modus}, urteil ${urteil}`);
            const b = await lies();
            if (b) letzteMt = b.mt;
            return letzteMt > 4.7 || Date.now() - t0 > 40_000 ? 'verpasst' : null;
          }
          const vor = await lies();
          if (vor) letzteMt = vor.mt;
          if (!vor || vor.ansicht !== 'zonen' || vor.arten.length === 0 || vor.mt < 2.9 || vor.mt > 4.3) {
            if (!vor) merke('keine Boxen', 'keine Boxen');
            else if (vor.ansicht !== 'zonen') merke('ansicht', `ansicht ${vor.ansicht}/${vor.grund}`);
            else if (vor.arten.length === 0) merke('keine Arten', 'keine Arten');
            else merke('mt ausserhalb', `mt ${vor.mt} ausserhalb 2,9 bis 4,3`);
            return letzteMt > 4.7 || Date.now() - t0 > 40_000 ? 'verpasst' : null;
          }
          // `fertig` (nur der Custom-Fall): ist die Lesung noch im Zustand vor dem Wort, ist sie noch nicht fertig (Ursache und Zahlen am Aufruf des Custom-Falls)
          if (opt.fertig && !opt.fertig(vor)) {
            merke('noch nicht fertig', `noch nicht fertig (Arten ${JSON.stringify(vor.arten)})`);
            return letzteMt > 4.7 || Date.now() - t0 > 40_000 ? 'verpasst' : null;
          }
          await warte(150);
          const nach = await lies();
          if (!nach || nach.mt > 4.7 || nach.flaechen.length !== vor.flaechen.length || !nach.flaechen.every((f, i) => f.every((x, j) => Math.abs(x - vor.flaechen[i][j]) <= 3))) {
            if (nach && nach.flaechen.length === vor.flaechen.length) {
              for (let i = 0; i < nach.flaechen.length; i++) for (let j = 0; j < 4; j++) maxAbweichung = Math.max(maxAbweichung, Math.abs(nach.flaechen[i][j] - vor.flaechen[i][j]));
            }
            if (!nach) merke('nach: keine Boxen', 'nach: keine Boxen');
            else if (nach.mt > 4.7) merke('nach: mt ueber 4,7', `nach: mt ${nach.mt} ueber 4,7`);
            else merke('Flaechen nicht ruhig', 'Flaechen nicht ruhig (3 px)');
            return letzteMt > 4.7 || Date.now() - t0 > 40_000 ? 'verpasst' : null;
          }
          // Auch die Zeichenarten muessen zwischen vor und nach gleich sein (wie in Chromium): sonst waere ein Wort, das zwischen beiden Lesungen kommt, ein Vergleich zweier Augenblicke
          if (nach.arten.length !== vor.arten.length || !nach.arten.every((x, i) => x === vor.arten[i])) {
            merke('Arten nicht ruhig', `Arten nicht ruhig (${JSON.stringify(vor.arten)} dann ${JSON.stringify(nach.arten)})`);
            return letzteMt > 4.7 || Date.now() - t0 > 40_000 ? 'verpasst' : null;
          }
          return vor;
        },
        60_000,
      ).catch(() => 'verpasst');
      const fall = JSON.stringify({ preset: einst.preset, pack: pack ? 'mit' : 'ohne', breite: opt.video?.breite ?? 640, anlauf, gruende: zaehler, maxAbweichung });
      if (erg !== 'verpasst') {
        if (process.env.VEIL_VIDEO_LOG) console.log(`firefox: Video-Anlauf ${anlauf} angenommen (mt ${erg.mt}) ${fall}`);
        return erg;
      }
      verpassteAnlaeufe++;
      console.log(`firefox: Video-Anlauf ${anlauf} verpasst (letzte mt ${letzteMt}, Grund: ${grund}) ${fall}`);
    }
    throw new Error('Video-Messung: vier Anlaeufe ohne Ergebnis');
  } catch (f) {
    console.error(`firefox: Video-Messung ohne Ergebnis: modus ${await attr('v1', 'data-veil-video-modus')}, urteil ${await attr('v1', 'data-veil')}, boxen ${await attr('v1', 'data-veil-video-boxen')}`);
    throw f;
  } finally {
    await driver.close();
    await driver.switchTo().window(optionenTab);
  }
}
const arten = (v) => [...new Set(v.arten)].sort();
const iou = (a, b) => {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  const schnitt = w > 0 && h > 0 ? w * h : 0;
  return schnitt / (a[2] * a[3] + b[2] * b[3] - schnitt);
};
const gleichFlaechen = (a, b, min = 0.6) => {
  const [klein, gross] = a.flaechen.length <= b.flaechen.length ? [a, b] : [b, a];
  return gross.flaechen.length - klein.flaechen.length <= 1 && klein.flaechen.every((f) => gross.flaechen.some((g) => iou(f, g) >= min));
};


// F1 Ansicht "ganz" (Fund des Pruefers, Mutation M9: `schleier.ts` liefert der Leinwand die rohe Wahl): am Anfang der Zonen-Leinwand zeigt sie das ganze Bild im Stil des geltenden Presets
// (`ganzesBildBehandlung`); gemessen wird der Anteil reinen Schwarz im Bildschirmfoto des Videos (der dunkle Grund des Films 29, 29, 38 zaehlt nicht).
async function schwarzAnteilGanz(einst) {
  await setzeStand({ ...einst, pause: false, video: 'zonen' }, null);
  await driver.switchTo().newWindow('tab');
  try {
    await driver.get(`${basis}/video-zonen.html?satz=sfw&bild=sfw-001-portraet.jpg&ohne=1&kurz=1`);
    await bis('Film bereit', async () => (await js('return document.documentElement.dataset.filmBereit ?? ""')) === '1', 90_000);
    await js('window.neuesVideo({ id: "v1" })');
    return await bis(
      'Ansicht ganz mit Foto',
      async () => {
        const ganz = async () => {
          const roh = await attr('v1', 'data-veil-video-boxen');
          return roh && JSON.parse(roh).ansicht === 'ganz';
        };
        if (!(await ganz())) return null;
        const png = Buffer.from(await (await driver.findElement(By.id('v1'))).takeScreenshot(), 'base64');
        if (!(await ganz())) return null;
        const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        let schwarz = 0;
        for (let i = 0; i < data.length; i += 3) if (data[i] < 12 && data[i + 1] < 12 && data[i + 2] < 12) schwarz++;
        return { anteil: schwarz / (info.width * info.height) };
      },
      90_000,
    );
  } finally {
    await driver.close();
    await driver.switchTo().window(optionenTab);
  }
}

// Die Faelle der Rueckschreib-Wege: [Name, Einstellungen, erwartetes Preset danach]
const FAELLE = [
  ['person-blur', { preset: 'person-blur' }, 'person-blur'],
  ['person-mosaik', { preset: 'person-mosaik' }, 'person-mosaik'],
  ['mosaik-wort', { preset: 'mosaik-wort' }, 'mosaik-wort'],
  ['custom', { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true } }, 'custom'],
  ['mia-wort', { preset: 'mia-wort' }, 'mosaik'],
  ['mia-sticker', { preset: 'mia-sticker' }, 'mosaik'],
];

let server;
let code = 0;
try {
  server = await starteFixtureServer(port);
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 120_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));
  optionenTab = await oeffne('options.html');
  await bis('Status mit YuNet bereit', async () => {
    const s = await imSeitenkontext(`return JSON.parse(JSON.stringify(await api.runtime.sendMessage({ ziel: 'erkenner', typ: 'status' })));`);
    return s && s.ok && s.gesichtBereit;
  });
  // Testbild da? (sonst rot, mit VEIL_OHNE_TESTBILDER=1 laut uebersprungen)
  const bildDa = (await fetch(`${basis}/testbild/nsfw/${encodeURIComponent(KOERPER)}`)).ok;
  if (!bildDa && OHNE_TESTBILDER) console.log('firefox: AUSNAHME VEIL_OHNE_TESTBILDER=1: Bild- und Video-Faelle uebersprungen');
  else if (!bildDa) throw new Error(`Testbild nsfw/${KOERPER} fehlt (../05 Testbilder); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);

  if (bildDa && dran('bild')) {
    // ======================= F4 Bild =======================
    const zone = await hashFuer(grund(['feet'], { preset: 'blur' }), null);
    const person = await hashFuer(grund(['feet'], { preset: 'person-blur' }), null);
    const zZone = new Set(zone.zellen);
    const zPerson = new Set(person.zellen);
    const innen = [...zZone].filter((z) => zPerson.has(z)).length;
    console.log(`firefox: F4 Zellen gedeckt: nur Feet ${zZone.size}, ganze Person ${zPerson.size}, davon Feet-Zellen in der Person ${innen}`);
    pruefe(zone.b === person.b && zone.h === person.h, 'F4: gleiche Masse');
    pruefe(zZone.size > 3, 'F4: die Zone Feet deckt etwas');
    pruefe(zPerson.size >= zZone.size * 1.2 && zPerson.size - zZone.size >= 100, `F4: die ganze Person ist deutlich groesser als die Zone (${zZone.size} gegen ${zPerson.size})`);
    pruefe(innen >= Math.floor(zZone.size * 0.95), 'F4: jede Zelle der Zone liegt in der Person');
    const xs = [...zPerson].map((z) => z % person.zb);
    const ys = [...zPerson].map((z) => Math.floor(z / person.zb));
    const huelle = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
    pruefe(zPerson.size / huelle > 0.3, `F4: die Person ist zusammenhaengend gedeckt (${zPerson.size} von ${huelle})`);
    // gleich wie mit einem Pack ohne Freischaltung; ein Unterschied wird einmal mit frischen Durchlaeufen wiederholt (die Seite malt person-blur manchmal in zwei Ausgaengen)
    let ohnePackHash = person.hash;
    let mitPack = await hashFuer(grund(['feet'], { preset: 'person-blur' }), PACK_NUR_DA);
    if (mitPack.hash !== ohnePackHash) {
      ohnePackHash = (await hashFuer(grund(['feet'], { preset: 'person-blur' }), null)).hash;
      mitPack = await hashFuer(grund(['feet'], { preset: 'person-blur' }), PACK_NUR_DA);
      console.log(`firefox: F4 Wiederholung: ohne Pack ${ohnePackHash.slice(0, 10)}, mit Pack ${mitPack.hash.slice(0, 10)}`);
    }
    pruefe(mitPack.hash === ohnePackHash, 'F4: person-blur ohne Pack malt dasselbe Bild wie mit einem Pack ohne Freischaltung');
    await driver.switchTo().window(optionenTab);
    await entferne(['pack']);
  }

  // ======================= F4: die drei Rueckschreib-Wege =======================
  if (dran('rueck')) {
  // (a) das Pack ueber die Oberflaeche entfernen
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, null);
    await optionenNeu();
    await importiereDummy();
    // der Import stellt (je nach Stil) um: danach den Stand roh auf den Ausgang setzen, dann das Pack entfernen
    await setze({ einstellungen: { version: 1, ...einst } });
    await entfernePack();
    const e = await speicher('einstellungen');
    pruefe(e?.preset === soll, `F4 entfernePack ${name}: preset ${e?.preset}, erwartet ${soll}`);
    if (name === 'custom') pruefe(gleich(e.custom, einst.custom), 'F4 entfernePack custom: die Mischung bleibt');
  }
  // (b) Abgleich mit Kurzfassung ohne Meta (nur storage.local, keine Ablage)
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, { ...PACK_NUR_DA, freischaltungen: ALLE_FREISCHALTUNGEN, bilder: 3 });
    await optionenNeu();
    await bis(`Kurzfassung weg (${name})`, async () => (await speicher('pack')) === null, 30_000);
    await bis(`preset ${name}`, async () => (await speicher('einstellungen'))?.preset === soll, 15_000).catch(() => undefined);
    const e = await speicher('einstellungen');
    pruefe(e?.preset === soll, `F4 Abgleich mit Kurzfassung ${name}: preset ${e?.preset}, erwartet ${soll}`);
    if (name === 'custom') pruefe(gleich(e.custom, einst.custom), 'F4 Abgleich mit Kurzfassung custom: die Mischung bleibt');
  }
  // (c) Abgleich ohne alles
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, null);
    await optionenNeu();
    await bis(`preset ${name}`, async () => (await speicher('einstellungen'))?.preset === soll, 15_000).catch(() => undefined);
    const e = await speicher('einstellungen');
    pruefe(e?.preset === soll, `F4 Abgleich ohne alles ${name}: preset ${e?.preset}, erwartet ${soll}`);
    if (name === 'custom') pruefe(gleich(e.custom, einst.custom), 'F4 Abgleich ohne alles custom: die Mischung bleibt');
  }

  }
  // ======================= F8 Erstes Pack =======================
  if (dran('f8')) for (const [name, einst, bleibt] of [
    ['person-blur', { preset: 'person-blur' }, true],
    ['person-mosaik', { preset: 'person-mosaik' }, true],
    ['mosaik-wort', { preset: 'mosaik-wort' }, true],
    ['custom', { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true } }, true],
    ['mosaik', { preset: 'mosaik' }, false],
    ['blur', { preset: 'blur' }, false],
    ['zensurbalken', { preset: 'zensurbalken' }, false],
    ['mia-wort', { preset: 'mia-wort' }, 'mia'],
  ]) {
    for (const faceAn of [false, true]) {
      await setzeStand({ version: 1, ...einst, zonen: zonenNur(faceAn ? ['face'] : []) }, null);
      await optionenNeu();
      const stand = { version: 1, ...einst, zonen: zonenNur(faceAn ? ['face'] : []) };
      const meldung = await importiereDummy(bleibt === 'mia' ? () => setze({ einstellungen: stand }) : undefined);
      const e = await speicher('einstellungen');
      const label = `F8 ${name}/face ${faceAn ? 'an' : 'aus'}`;
      if (bleibt === 'mia') {
        // K2: wie vor der Demo: Preset bleibt mia-wort, Face wird nicht eingeschaltet, die Meldung nennt Face
        pruefe(e?.preset === 'mia-wort' && e?.zonen?.face?.an === faceAn, `${label}: Preset und Face bleiben (${e?.preset}, ${e?.zonen?.face?.an})`);
        pruefe(meldung.includes(faceAn ? 'Face is on under Zones' : 'Face is off under Zones'), `${label}: die Meldung nennt Face wie bisher (${meldung})`);
      } else if (bleibt) {
        pruefe(e?.preset === einst.preset && e?.zonen?.face?.an === faceAn, `${label}: die Wahl bleibt, Face unberuehrt (${e?.preset}, ${e?.zonen?.face?.an})`);
        if (name === 'custom') pruefe(gleich(e.custom, einst.custom), `${label}: die Mischung bleibt`);
        pruefe(!meldung.includes('Your cover style is now') && !meldung.includes('Face is on'), `${label}: die Meldung sagt nichts von einem neuen Stil oder Face (${meldung})`);
      } else {
        pruefe(e?.preset === 'mia-wort' && e?.zonen?.face?.an === true, `${label}: mia-wort mit Face an (${e?.preset}, ${e?.zonen?.face?.an})`);
        pruefe(meldung.includes('Your cover style is now') && meldung.includes('Face is on under'), `${label}: die Meldung nennt Stil und Face (${meldung})`);
      }
      await entfernePack();
    }
  }

  // ======================= F1 Video =======================
  if (bildDa && dran('video')) {
    const einstPerson = { version: 1, preset: 'person-blur' };
    const ohne = await videoMessung(einstPerson, null);
    const mit = await videoMessung(einstPerson, PACK_NUR_DA);
    console.log(`firefox: F1 person-blur ohne Pack ${JSON.stringify(ohne.arten)} ${JSON.stringify(ohne.flaechen)}; mit Pack ${JSON.stringify(mit.arten)}`);
    pruefe(gleich(arten(ohne), ['blur']) && gleich(arten(mit), ['blur']), 'F1: person-blur malt Blur ohne und mit Pack');
    pruefe(gleichFlaechen(ohne, mit), 'F1: person-blur ohne Pack malt dieselben Flaechen wie mit einem Pack ohne Freischaltung');
    const nurZone = await videoMessung({ version: 1, preset: 'blur' }, null);
    const flaeche = (v) => v.flaechen.reduce((sum, f) => sum + f[2] * f[3], 0);
    pruefe(flaeche(ohne) > flaeche(nurZone) * 1.5, `F1: ganze Person im Video (${flaeche(ohne)} gegen ${flaeche(nurZone)})`);
    const einstCustom = { version: 1, preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true }, woerterThemen: null };
    // Die Mischung dieses Falls ist Schwarz mit Wort. Eine Flaeche, die als `schwarz` gemalt ist, ist entweder der Zustand vor dem Wort (die Schrift laedt erst beim ersten Malen, Entscheidung 328)
    // oder sie liegt unter der Wortschwelle des Produkts (Hoehe 48 und Breite 64 Anzeigepixel, `wortPasst`). Gemessen 5.12.2026 in Firefox bei Anzeige 640 mal 360: die zweite Flaeche ist 43 bis 50
    // Anzeigepixel hoch und liegt genau auf der Schwelle; nach dem ersten Wort 41116 Lesungen, alle folgen der Regel (unter 48 `schwarz`, ab 48 `schwarz-wort`), das Wort kommt und geht dort Bild fuer Bild.
    // Darum hier eine Anzeige von 960 mal 540: die zweite Flaeche ist dann 65 bis 75 hoch und 117 bis 134 breit (Gegenmessung 5.12.2026, 6 Seiten, nach dem ersten Wort 0 Lesungen mit `schwarz`),
    // klar ueber der Schwelle. Der Fall prueft "gleiche Zeichenarten ohne und mit Pack", nicht die Wortschwelle. `fertig` wartet, bis kein `schwarz` mehr da ist; kommt das Wort nie, sind vier
    // Anlaeufe verpasst und der Test ist rot. Nicht gesehen: das Flackern an der Schwelle selbst und ein Wort, das nur zeitweise fehlt. `schwarz` deckt dieselbe Flaeche wie `schwarz-wort`.
    const wortDa = (v) => !v.arten.includes('schwarz');
    const optCustom = { fertig: wortDa, video: { breite: 960, hoehe: 540 } };
    const cOhne = await videoMessung(einstCustom, null, optCustom);
    const cMit = await videoMessung(einstCustom, PACK_NUR_DA, optCustom);
    pruefe(arten(cOhne).includes('schwarz-wort') && gleich(arten(cOhne), arten(cMit)), `F1: Custom ohne Pack malt dieselben Zeichenarten wie mit Pack (${arten(cOhne)} / ${arten(cMit)})`);
    // Protokoll (ohne Einfluss auf die Pruefung, wird immer geschrieben): beide Aufnahmen mit Medienzeit, Flaechen gerundet, je Flaeche der kleineren Aufnahme der beste Schnittwert (iou, wie in `gleichFlaechen`), Schwelle und der Grund eines Scheiterns
    {
      const [klein, gross] = cOhne.flaechen.length <= cMit.flaechen.length ? [cOhne, cMit] : [cMit, cOhne];
      const rund = (fl) => JSON.stringify(fl.map((r) => r.map((x) => Math.round(x))));
      const paare = klein.flaechen.map((f) => Math.max(0, ...gross.flaechen.map((g) => iou(f, g))));
      const SCHWELLE = 0.6;
      const gruende = [];
      if (gross.flaechen.length - klein.flaechen.length > 1) gruende.push(`Zahl ungleich (${cOhne.flaechen.length} gegen ${cMit.flaechen.length})`);
      paare.forEach((p, i) => {
        if (!(p >= SCHWELLE)) gruende.push(`Schnittwert ${p.toFixed(3)} der Flaeche ${i} zu klein`);
      });
      console.log(
        `firefox: F1 Custom Flaechen ohne [${rund(cOhne.flaechen)}] mt ${cOhne.mt} arten ${JSON.stringify(cOhne.arten)}; mit [${rund(cMit.flaechen)}] mt ${cMit.mt} arten ${JSON.stringify(cMit.arten)}; Schnittwerte ${JSON.stringify(paare.map((p) => Number(p.toFixed(3))))} Schwelle ${SCHWELLE}; ${gruende.length ? 'scheitert: ' + gruende.join(', ') : 'gleich'}; Uhr ${new Date().toISOString()}`,
      );
    }
    pruefe(gleichFlaechen(cOhne, cMit), 'F1: Custom ohne Pack malt dieselben Flaechen wie mit Pack');
    const mia = await videoMessung({ version: 1, preset: 'mia-wort', woerterThemen: null }, null);
    const mosaik = await videoMessung({ version: 1, preset: 'mosaik' }, null);
    pruefe(gleich(arten(mia), ['mosaik']) && gleich(arten(mosaik), ['mosaik']) && mia.flaechen.length > 0, `F1: mia-wort ohne Pack malt Mosaik (${arten(mia)})`);
    // Ansicht "ganz" (M9)
    const gMia = await schwarzAnteilGanz({ version: 1, preset: 'mia-wort', woerterThemen: null, zonen: zonenNur(['face']) });
    const gMosaik = await schwarzAnteilGanz({ version: 1, preset: 'mosaik', zonen: zonenNur(['face']) });
    const gCustom = await schwarzAnteilGanz({ version: 1, preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true }, woerterThemen: null, zonen: zonenNur(['face']) });
    console.log(`firefox: F1 ganz schwarz: mia-wort ${gMia.anteil.toFixed(3)}, mosaik ${gMosaik.anteil.toFixed(3)}, custom schwarz-wort ${gCustom.anteil.toFixed(3)}`);
    pruefe(gMia.anteil < 0.1 && Math.abs(gMia.anteil - gMosaik.anteil) < 0.1, `F1 ganz: mia-wort ohne Pack malt Mosaik, nicht Schwarz mit Wort (${gMia.anteil})`);
    pruefe(gCustom.anteil > 0.6, `F1 ganz: Custom schwarz mit Wort behaelt seine Behandlung (${gCustom.anteil})`);
    await driver.switchTo().window(optionenTab);
    await entferne(['pack']);
  }
} catch (f) {
  console.error('firefox: FEHLER', f);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  if (server) server.close();
}
console.log(`firefox: demo-wirkung.test ${ok} gruen, ${fehler.length} rot, ${verpassteAnlaeufe} verpasste Video-Anlaeufe`);
if (fehler.length) code = 1;
process.exit(code);
