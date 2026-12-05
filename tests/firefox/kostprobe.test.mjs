// Firefox: Kostprobe der Schau gesperrter Stile (Demo-Bauplan 322 Abschnitt 5.3 und 6, Auftrag A2, Regeln K2 und K3) ueber geckodriver/WebDriver, die echte Erweiterung.
// Gegenstueck zu tests/chromium/kostprobe.spec.ts: der Bau enthaelt genau die Bilder der Liste (SHA-256), kein web_accessible_resources, kein Content-Script kennt `kostprobe`;
// eine Webseite (http://127.0.0.1) kommt per fetch und img nicht an `moz-extension://<uuid>/kostprobe/...`; die Schau malt die Kostprobe (im Gesamtlauf synthetisch: gruenes
// Gesicht, gelbe Scheibe), schreibt nichts in den Speicher; bei Netzfehler oder Muell statt Bild malt sie den Platzhalter. Firefox stumm.
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { mitReitern } from './reiter-hilfe.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 300 s ueberschritten');
  process.exit(1);
}, 300_000).unref();
process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const bauOrdner = path.join(ausgabe, 'firefox-mv3');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();
const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox: Paket fehlt: ${path.relative(wurzel, paket)} (npm run zip:test:firefox)`);
  process.exit(1);
}
const PFLICHT = process.env.VEIL_KOSTPROBE_PFLICHT === '1';
const TEST_GESICHT = [30, 190, 60];
const TEST_STICKER = [250, 220, 0];
const { FARBEN } = await import('../../src/oberflaeche/design/werte.ts');
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PLATZ_GESICHT = hex(FARBEN['rosa-500']);
const nah = (a, b, t) => a.every((v, i) => Math.abs(v - b[i]) <= t);
const listeDatei = process.env.VEIL_KOSTPROBE_LISTE ? path.resolve(process.env.VEIL_KOSTPROBE_LISTE) : path.join(wurzel, 'data/kostprobe.json');
const liste = JSON.parse(readFileSync(listeDatei, 'utf8'));
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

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
const alles = async () => {
  const a = await imSeitenkontext(`return JSON.parse(JSON.stringify(await api.storage.local.get(null)));`);
  for (const k of HINTERGRUND_SCHLUESSEL) delete a[k];
  return a;
};
const setze = (o) => imSeitenkontext(`await api.storage.local.set(args[0]); return true;`, o);
const entferne = (k) => imSeitenkontext(`await api.storage.local.remove(args[0]); return true;`, k);

const FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 };
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ALLE = ['eyes', 'mouth', 'face', 'head', ...BEDECKBAR];
const zonen = (an) => Object.fromEntries(ALLE.map((n) => [n, BEDECKBAR.includes(n) ? { an: an.includes(n), bedeckt: true } : { an: an.includes(n) }]));
const GESICHT_AN = zonen(['face', 'breast', 'genitals', 'buttocks']);
const haken = () => js(`const t = document.querySelector('[data-veil-vorschau]')?.getAttribute('data-veil-vorschau'); return t ? JSON.parse(t) : null;`);
const schauRuht = () => bis('Schau fertig', async () => { const h = await haken(); return h && h.schau && h.angefordert && h.gezeigt === h.angefordert ? h : null; }, 60_000);
const tippe = async (el) => {
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, el);
  await el.click();
};
const schauKnopf = (id) => js(`return document.getElementById('preset-' + arguments[0]).closest('.preset-huelle').querySelector('.preset-schau')`, id);

// Frischer Stand ohne Pack, die Seite neu geladen (damit der Zeichner ohne gemerkte Bilder startet)
async function stand(stoerung = null) {
  await setze({ einstieg: FERTIG });
  await entferne(['einstellungen', 'pack']);
  await setze({ einstellungen: { version: 1, preset: 'mosaik', zonen: GESICHT_AN } });
  await driver.navigate().refresh();
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#preset-karten input')`));
  await js(`const t = [...document.querySelectorAll('[role=tab]')].find((e) => e.textContent === 'Cover style'); if (t && t.getAttribute('aria-selected') !== 'true') t.click();`);
  await bis('Vorschau bereit', async () => { const h = await haken(); return h && h.angefordert; }, 60_000);
  if (stoerung) {
    // Abruf der Kostprobe umlenken (Netzfehler oder Muell statt eines Bilds); vor dem ersten Tipp auf die Schau
    await js(
      `const W = window.wrappedJSObject || window; const st = JSON.parse(arguments[0]); const echt = W.fetch.bind(W);
       W.fetch = (eingabe, opt) => {
         const url = typeof eingabe === 'string' ? eingabe : (eingabe && eingabe.url) || String(eingabe);
         const m = /\\/kostprobe\\/(gesicht|sticker)\\.webp/.exec(url);
         if (!m || !st.rollen.includes(m[1])) return echt(eingabe, opt);
         const kopf = opt && opt.method === 'HEAD';
         if (st.art === 'netz') return W.Promise.reject(new W.TypeError('Netzfehler (Test)'));
         return W.Promise.resolve(kopf ? new W.Response('', { status: 200 }) : new W.Response(new W.Blob([new W.Uint8Array(64)], { type: 'image/webp' })));
       };`,
      JSON.stringify(stoerung),
    );
  }
}

// Mittelpunkte der Flaechen (groesste zuerst), so wie die Schau sie rechnet
const { rechneVorschau } = await import('../../src/oberflaeche/vorschau/rechnung.ts');
const { vervollstaendige } = await import('../../src/einstellungen.ts');
const { BEISPIELE } = await import('../../src/beispiel.ts');
function mitten(preset, behandlung, kennung) {
  const bb = BEISPIELE.find((x) => x.kennung === kennung);
  const r = rechneVorschau({ einstellungen: vervollstaendige({ version: 1, preset, zonen: GESICHT_AN }), pack: null, gesichter: null, bild: kennung, breite: bb.breite, hoehe: bb.hoehe, schau: true });
  return r.flaechen
    .filter((f) => f.behandlung === behandlung)
    .map((f) => {
      const box = behandlung === 'sticker' ? (f.wortBox === undefined ? f.box : f.wortBox) : f.box;
      const m = f.balken && behandlung === 'mia-gesicht' ? f.balken.mitte : box ? [box[0] + box[2] / 2, box[1] + box[3] / 2] : null;
      return m ? [m[0], m[1], box[2] * box[3]] : null;
    })
    .filter(Boolean)
    .sort((a, b) => b[2] - a[2]);
}
const pixelAn = (punkte) =>
  imSeitenkontext(
    `const kachel = document.querySelector('.vorschau-spalte .v-vorschau-kachel img').src;
     const bm = await createImageBitmap(await (await fetch(kachel)).blob());
     const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
     return args[0].map(([x, y]) => { const d = g.getImageData(Math.max(0, Math.round(x - 2)), Math.max(0, Math.round(y - 2)), 5, 5).data; const m = [0, 0, 0]; for (let i = 0; i < 25; i++) for (let k = 0; k < 3; k++) m[k] += d[i * 4 + k] / 25; return m.map((v) => Math.round(v)); });`,
    punkte,
  );

let server;
let code = 0;
try {
  // ---- Inhalt des Baus (F9) ----
  const kostDir = path.join(bauOrdner, 'kostprobe');
  pruefe(existsSync(kostDir), 'F9: der Testbau hat kostprobe/ (Standardordner fehlte oder VEIL_KOSTPROBE leer)');
  let synthetisch = false;
  if (existsSync(kostDir)) {
    pruefe(JSON.stringify(readdirSync(kostDir).sort()) === JSON.stringify(['gesicht.webp', 'sticker.webp']), `F9: kostprobe/ enthaelt genau gesicht.webp und sticker.webp (${readdirSync(kostDir)})`);
    for (const b of liste.bilder) pruefe(existsSync(path.join(kostDir, `${b.rolle}.webp`)) && sha(path.join(kostDir, `${b.rolle}.webp`)) === b.sha256, `F9: ${b.rolle}.webp hat die SHA-256 der Liste`);
    const { data, info } = await sharp(path.join(kostDir, 'gesicht.webp')).raw().toBuffer({ resolveWithObject: true });
    const o = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
    synthetisch = nah([data[o], data[o + 1], data[o + 2]], TEST_GESICHT, 3);
  }
  const manifest = JSON.parse(readFileSync(path.join(bauOrdner, 'manifest.json'), 'utf8'));
  pruefe(manifest.web_accessible_resources === undefined, 'K3: das Manifest hat kein web_accessible_resources');
  const skripte = (manifest.content_scripts ?? []).flatMap((c) => c.js ?? []);
  pruefe(skripte.length > 0, 'K3: das Manifest nennt Content-Scripts');
  for (const j of skripte) pruefe(!readFileSync(path.join(bauOrdner, j), 'utf8').toLowerCase().includes('kostprobe'), `K3: das Content-Script ${j} kennt die Kostprobe nicht`);

  server = await starteFixtureServer(port);
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 120_000 });
  await driver.manage().window().setRect({ width: 1400, height: 1500 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));
  const erweiterungsFenster = await oeffne('options.html');
  await bis('Seite bereit', async () => js(`return !!document.querySelector('#preset-karten input')`));

  // ---- K3: eine Webseite erreicht die Kostprobe nicht ----
  await driver.switchTo().newWindow('tab');
  await driver.get(`http://127.0.0.1:${port}/hello.html`);
  for (const rolle of ['gesicht', 'sticker']) {
    const r = await driver.executeAsyncScript(
      `const fertig = arguments[arguments.length - 1]; const u = arguments[0];
       const fetchOk = fetch(u).then((a) => a.ok, () => false);
       const imgOk = new Promise((f) => { const i = new Image(); i.onload = () => f(i.naturalWidth > 0); i.onerror = () => f(false); i.src = u; setTimeout(() => f(false), 10000); });
       Promise.all([fetchOk, imgOk]).then(([a, b]) => fertig({ fetchOk: a, imgOk: b }));`,
      `moz-extension://${uuid}/kostprobe/${rolle}.webp`,
    );
    pruefe(r.fetchOk === false && r.imgOk === false, `K3: eine Webseite erreicht kostprobe/${rolle}.webp weder per fetch noch per img (${JSON.stringify(r)})`);
  }
  await driver.close();
  await driver.switchTo().window(erweiterungsFenster);

  // ---- K2: die Schau malt die Kostprobe ----
  if (!synthetisch) {
    if (PFLICHT) pruefe(false, 'Kostprobe-Bilder des Testbaus sind nicht die synthetischen (Gesamtlauf baut sie mit baue-kostprobe-test.mjs)');
    else console.log('firefox: UEBERSPRUNGEN (laut): Testbau hat andere Kostprobe-Bilder als die synthetischen, die Schau-Faelle entfallen');
  } else if (!existsSync(path.join(bauOrdner, 'beispiel', 'portraet.webp'))) {
    if (PFLICHT) console.log('firefox: AUSNAHME: Beispielbilder fehlen im Testbau, die Schau hat kein Bild, die Schau-Faelle entfallen');
    else console.log('firefox: UEBERSPRUNGEN (laut): Beispielbilder fehlen im Testbau');
  } else {
    await stand();
    const vor = await alles();
    await tippe(await schauKnopf('mia-wort'));
    let h = await schauRuht();
    let m = mitten('mia-wort', 'mia-gesicht', h.bild);
    pruefe(m.length > 0, 'K2: die Schau hat eine Gesichtsflaeche');
    let px = await pixelAn(m);
    pruefe(nah(px[0], TEST_GESICHT, 14), `K2: das Gesicht der Schau hat die Farbe der Kostprobe (${JSON.stringify(px[0])})`);
    pruefe(!nah(px[0], PLATZ_GESICHT, 40), 'K2: das Gesicht der Schau ist nicht der Platzhalter');
    await tippe(await js(`return document.querySelector('.vorschau-spalte .v-vorschau-zurueck')`));
    await bis('Schau beendet', async () => (await haken()).schau === false);
    await tippe(await schauKnopf('sticker'));
    h = await schauRuht();
    m = mitten('sticker', 'sticker', h.bild);
    pruefe(m.length > 0, 'K2: die Schau hat eine Sticker-Flaeche');
    px = await pixelAn(m);
    pruefe(nah(px[0], TEST_STICKER, 14), `K2: der Sticker der Schau hat die Farbe der Kostprobe (${JSON.stringify(px[0])})`);
    pruefe(JSON.stringify(await alles()) === JSON.stringify(vor), 'K2: die Schau schreibt nichts in den Speicher');

    // ---- Rueckfall: Netzfehler und Muell statt Bild malen den Platzhalter ----
    for (const art of ['netz', 'muell']) {
      await stand({ art, rollen: ['gesicht', 'sticker'] });
      await tippe(await schauKnopf('mia-wort'));
      h = await schauRuht();
      px = await pixelAn(mitten('mia-wort', 'mia-gesicht', h.bild));
      pruefe(nah(px[0], PLATZ_GESICHT, 14), `Rueckfall ${art}: das Gesicht ist der Platzhalter (${JSON.stringify(px[0])})`);
      await tippe(await js(`return document.querySelector('.vorschau-spalte .v-vorschau-zurueck')`));
      await bis('Schau beendet', async () => (await haken()).schau === false);
      await tippe(await schauKnopf('sticker'));
      h = await schauRuht();
      px = await pixelAn(mitten('sticker', 'sticker', h.bild));
      pruefe(!nah(px[0], TEST_STICKER, 60), `Rueckfall ${art}: der Sticker ist nicht die Kostprobe (${JSON.stringify(px[0])})`);
    }
  }
} catch (e) {
  console.error('firefox: Fehler im Lauf:', e);
  code = 1;
} finally {
  await driver?.quit().catch(() => undefined);
  server?.close?.();
}
if (fehler.length) code = 1;
console.log(`firefox: kostprobe ${code === 0 ? 'gruen' : 'ROT'}: ${ok} Pruefungen gruen, ${fehler.length} rot`);
process.exit(code);
