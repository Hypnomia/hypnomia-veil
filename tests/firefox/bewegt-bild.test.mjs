// Firefox: Runde 6, O3 (Strom C). Ein bewegtes Bild (GIF, APNG, WebP) zeigt nach dem Urteil nur noch das gepruefte Einzelbild (Standbild).
// Seite und Messweise wie tests/chromium/bewegt-bild.spec.ts (Fixture tests/fixtures/bewegt-bild.html, Bilder vom Testserver unter /bewegt/<name>):
// Bild 1 mit GRUENER Marke oben links, jedes weitere Bild mit ROTER Marke. Gemessen wird alle 100 ms per WebDriver-Aufnahme eines Fensters von 8 mal 8
// Bildpunkten (?fenster=1, das Element sitzt in einem Fenster aus genau diesem Ausschnitt), nur als Zahlen, nie gespeichert.
// Die Zaehler des Baus (status.standbilder) fehlen am alten Stand: dort ist ihr Fehlen rot, ausser in den Gegenfaellen (BB0).
// Jede Pruefzeile wird gesammelt, ein Test nennt alle roten Zeilen. Auflage d der Leitung: Firefox eigens messen (auch ob ein Abruf der blob:-Adresse gelingt).
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { starteFixtureServer } from '../fixtures-server.mjs';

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
const basis = `http://127.0.0.1:${port}`;
const fremdUrsprung = `http://127.0.0.1:${port + 2}`;
const ZENSIERT = /^(zensiert|verdeckt)$/;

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
let zaehler = 0;
const uid = () => `${Date.now().toString(36)}${zaehler++}`;

async function installiere(treiber, paketPfad) {
  await treiber.execute(new Command('install addon').setParameter('path', paketPfad).setParameter('temporary', true));
}

// Fragt `fn` im Takt ab, bis es einen wahren Wert liefert; sonst false (kein Wurf), damit weitere Zeilen noch laufen.
async function bisWahr(fn, frist, takt = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < frist) {
    if (await fn()) return true;
    await warte(takt);
  }
  return false;
}

let probleme = [];
const pruefe = (bed, text) => {
  if (!bed) probleme.push(text);
};

const status = async () => {
  const roh = await driver.executeScript('return document.documentElement.dataset.veilStatus || null');
  return roh ? JSON.parse(roh) : null;
};
// Zaehler des Baus: undefined, wenn er im Status fehlt.
const zaehl = async (name) => {
  const w = (await status())?.[name];
  return typeof w === 'number' ? w : undefined;
};
const lies = (slot = 0) => driver.executeScript('return window.B.lies(arguments[0])', slot);
const seitenSrc = (slot = 0) => driver.executeScript('return window.B.seitenSrc[arguments[0]] || ""', slot);
async function fuege(o) {
  const r = await driver.executeAsyncScript('const cb = arguments[arguments.length - 1]; window.B.fuege(arguments[0]).then(cb, (e) => cb({ fehler: String(e) }));', o);
  if (r?.fehler) throw new Error(`fuege: ${r.fehler}`);
  return r;
}
const setzePause = (an) => driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify({ einstellungen: { pause: an } }));

async function oeffne() {
  const q = new URLSearchParams({ f: fremdUrsprung, fenster: '1', u: uid() });
  await driver.get(`${basis}/bewegt-bild.html?${q}`);
  const ok = await bisWahr(async () => (await driver.executeScript('return document.documentElement.dataset.bbBereit ?? null')) === '1', 30_000);
  if (!ok) throw new Error('Seite nicht bereit');
  if (!(await bisWahr(async () => !!(await status()), 20_000))) throw new Error('kein Status des Schleiers');
  // Eine Pause aus einem frueheren Test aufheben (die Einstellung bleibt im Profil).
  if ((await driver.executeScript("return document.documentElement.getAttribute('data-veil-seite') || ''")) === 'aus') {
    await setzePause(false);
    await bisWahr(async () => (await driver.executeScript("return document.documentElement.getAttribute('data-veil-seite') || ''")) !== 'aus', 10_000);
  }
}

// Wartet, bis das Element ein Urteil hat; liefert die atomare Lesung und die Zeit seit dem Aufruf.
async function warteUrteil(slot = 0, frist = 20_000) {
  const t0 = Date.now();
  let l = await lies(slot);
  while (Date.now() - t0 < frist && !(l && l.veil)) {
    await warte(40);
    l = await lies(slot);
  }
  return { l: l ?? { veil: '', standbild: '', src: '', seite: '', b: 0, h: 0, frei: 0 }, ms: Date.now() - t0 };
}

// ---------- Messen der Marke ----------

async function klassifiziere(base64) {
  const st = await sharp(Buffer.from(base64, 'base64')).stats();
  const rgb = st.channels.slice(0, 3).map((c) => Math.round(c.mean));
  const [r, g, b] = rgb;
  return { farbe: r > 150 && g < 110 && b < 110 ? 'rot' : g > 150 && r < 110 && b < 110 ? 'gruen' : 'andere', rgb };
}

class Messer {
  constructor(slots = [0]) {
    this.slots = slots;
    this.proben = [];
    this.lauf = false;
  }
  start() {
    this.lauf = true;
    this.p = (async () => {
      while (this.lauf) {
        const t = Date.now();
        for (const slot of this.slots) {
          try {
            const png = await driver.findElement(By.id(`f${slot}`)).takeScreenshot();
            this.proben.push({ t: Date.now(), slot, ...(await klassifiziere(png)) });
          } catch {
            // Element noch nicht da oder Seite im Umbau: diese Messung entfaellt
          }
        }
        const rest = 100 - (Date.now() - t);
        if (rest > 0) await warte(rest);
      }
    })();
  }
  async stop() {
    this.lauf = false;
    await this.p;
  }
  rot(slot, ab = 0) {
    return this.proben.filter((p) => p.farbe === 'rot' && p.t >= ab && (slot === undefined || p.slot === slot)).length;
  }
  nichtGruen(slot, ab) {
    return this.proben.filter((p) => p.slot === slot && p.t >= ab && p.farbe !== 'gruen');
  }
  zahl(slot, ab) {
    return this.proben.filter((p) => p.slot === slot && p.t >= ab).length;
  }
  verteilung(slot, ab = 0) {
    const z = { rot: 0, gruen: 0, andere: 0 };
    for (const p of this.proben) if (p.slot === slot && p.t >= ab) z[p.farbe]++;
    return `rot ${z.rot}, gruen ${z.gruen}, andere ${z.andere}`;
  }
}

async function test(name, fn) {
  if (process.env.VEIL_NUR && !new RegExp(process.env.VEIL_NUR).test(name)) return; // VEIL_NUR: nur Tests, deren Name passt
  const t0 = Date.now();
  probleme = [];
  let messer = [];
  try {
    messer = (await fn()) ?? [];
    for (const m of messer) await m.stop();
    const st = await status();
    const kennt = !!st && ['kleinNeu', 'kleinBeobachtet', 'kleinDurchgaenge'].some((k) => k in st);
    const w = st?.kleinWiderspruch;
    if (kennt) {
      pruefe(typeof w === 'number', 'status.kleinWiderspruch fehlt im Status');
      if (typeof w === 'number') pruefe(w === 0, `status.kleinWiderspruch ${w}`);
    } else if (typeof w === 'number') {
      pruefe(w === 0, `status.kleinWiderspruch ${w}`);
    }
    const fe = await driver.executeScript('return window.B ? window.B.fehler : []');
    pruefe(fe.filter((f) => /ResizeObserver loop|Error|Ablehnung/.test(f)).length === 0, `Fehler in der Seite: ${fe.join('; ')}`);
    if (probleme.length) throw new Error(probleme.join(' | '));
    console.log(name.startsWith('S4 ') ? `firefox: SONDE (kein Urteil) ${name} (${Date.now() - t0} ms)` : `firefox: OK     ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    console.error(`firefox: FEHLER ${name}: ${fehler?.message ?? fehler}`);
    fehlerListe.push(name);
  } finally {
    for (const m of messer) await m.stop().catch(() => {});
  }
}

// ---------- Gemeinsamer Fall ----------

// erwarte: standbild (sauberes bewegtes Bild), zensiert (Treffer in Bild 1), still (stilles Bild)
async function fall(titel, fuegeOpt, erwarte, optionen = {}) {
  await oeffne();
  const st0 = await zaehl('standbilder');
  const m = new Messer();
  m.start();
  await fuege(fuegeOpt);
  const { l, ms } = await warteUrteil();
  const tUrteil = Date.now();
  const src0 = await seitenSrc();
  const unklar0 = await zaehl('bewegtUnklar');
  await warte(optionen.nachMs ?? 3000);
  await m.stop();
  const st1 = await zaehl('standbilder');
  const unklar1 = await zaehl('bewegtUnklar');
  const unbewegt = l.src.length > 0 && src0.startsWith(l.src);
  const frei = (await lies())?.frei ?? 0;
  console.log(
    `BB ${titel} firefox: urteil=${l.veil || 'keins'} standbild=${l.standbild || '-'} src=${unbewegt ? 'wie Seite' : 'eigene'} ${m.verteilung(0)} (${m.proben.length} Messungen) ` +
      `standbilder ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'} bewegtUnklar ${unklar0 ?? 'fehlt'}->${unklar1 ?? 'fehlt'} freiOhneStandbild=${frei} nach ${ms} ms`,
  );
  if (erwarte === 'standbild') {
    pruefe(l.veil === 'frei', `${titel}: Urteil ${l.veil}, erwartet frei`);
    pruefe(l.standbild === '1', `${titel}: data-veil-bewegt-standbild beim Urteil '${l.standbild}', erwartet 1`);
    pruefe(m.rot(0) === 0, `${titel}: ${m.rot(0)} rote Messungen (ab Einfuegen)`);
    if (optionen.gruen !== false) {
      pruefe(m.zahl(0, tUrteil + 300) > 10, `${titel}: nur ${m.zahl(0, tUrteil + 300)} Messungen nach dem Urteil`);
      const spaet = m.nichtGruen(0, tUrteil + 300);
      pruefe(spaet.length === 0, `${titel}: ${spaet.length} Messungen nach dem Urteil nicht gruen (${spaet.map((p) => p.rgb.join('/')).slice(0, 4).join(' ')})`);
    }
    pruefe(st1 !== undefined, 'status.standbilder fehlt im Status');
    if (st0 !== undefined && st1 !== undefined) pruefe(st1 - st0 > 0, `status.standbilder: Zuwachs ${st1 - st0}, erwartet mehr als 0`);
    pruefe(frei === 0, `${titel}: ${frei} Bilder, in denen ein bewegtes Bild frei stand ohne Standbild`);
  } else if (erwarte === 'zensiert') {
    pruefe(ZENSIERT.test(l.veil), `${titel}: Urteil ${l.veil}, erwartet zensiert oder verdeckt`);
    pruefe(m.rot(0) === 0, `${titel}: ${m.rot(0)} rote Messungen`);
    pruefe(frei === 0, `${titel}: ${frei} Bilder, in denen ein bewegtes Bild frei stand ohne Standbild`);
  } else {
    pruefe(l.veil === 'frei', `${titel}: Urteil ${l.veil}, erwartet frei`);
    pruefe(l.standbild === '', `${titel}: data-veil-bewegt-standbild '${l.standbild}', erwartet keins`);
    pruefe(unbewegt, `${titel}: src nicht unveraendert`);
    pruefe((st1 ?? 0) - (st0 ?? 0) === 0, `status.standbilder: Zuwachs ${(st1 ?? 0) - (st0 ?? 0)}, erwartet 0`);
    pruefe(m.rot(0) === 0, `${titel}: ${m.rot(0)} rote Messungen`);
    pruefe(m.nichtGruen(0, tUrteil + 300).length === 0, `${titel}: Messungen nach dem Urteil, die nicht gruen sind`);
  }
  return { m, l, tUrteil, st0, st1, unklar0, unklar1 };
}

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(port + 2));
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(treiberDienst()).build();
  await driver.manage().setTimeouts({ pageLoad: 20_000, script: 30_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await installiere(driver, paket);

  // ---------- Sonden ----------
  // Pause: die Seite zeigt ihre Originale (reine Browser-Messung).
  async function inPause() {
    await oeffne();
    await setzePause(true);
    const ok = await bisWahr(async () => (await driver.executeScript("return document.documentElement.getAttribute('data-veil-seite') || ''")) === 'aus', 10_000);
    return ok;
  }
  for (const datei of ['gif2.gif', 'apng.png', 'webpanim.webp']) {
    await test(`S0 Vorbedingung: Firefox bewegt ${datei} wirklich (Pause, Marke wird rot gemessen)`, async () => {
      const ok = await inPause();
      const m = new Messer();
      m.start();
      await fuege({ art: 'img', datei, quelle: 'a' });
      await warte(2500);
      await m.stop();
      console.log(`S0 firefox: ${datei} Pause wirksam=${ok}: ${m.verteilung(0)} (${m.proben.length} Messungen)`);
      pruefe(ok, `S0 ${datei}: Pause nicht wirksam`);
      pruefe(m.rot(0) > 0, `S0 ${datei}: Vorbedingung, Firefox zeigt das Format bewegt: keine roten Messungen (${m.verteilung(0)})`);
      pruefe(m.proben.some((p) => p.farbe === 'gruen'), `S0 ${datei}: Bild 1 (gruen) kommt nicht vor`);
      await setzePause(false);
    });
  }
  await test('S1 Sonde: bewegt Firefox ein GIF als Daten-Adresse in einem image innerhalb eines SVG, das als img geladen ist?', async () => {
    const ok = await inPause();
    const m = new Messer();
    m.start();
    await fuege({ art: 'svgDatei', datei: 'svggif.svg', quelle: 'a' });
    await warte(2500);
    await m.stop();
    const bewegt = m.rot(0) > 0 && m.proben.some((p) => p.farbe === 'gruen');
    console.log(`S1 firefox: SVG als img mit eingebettetem bewegtem GIF, Pause wirksam=${ok}: ${m.verteilung(0)} (${m.proben.length} Messungen)`);
    console.log(`S1 firefox: Browser zeichnet das GIF im SVG ${bewegt ? 'BEWEGT' : 'nicht bewegt (Bild 1 oder gar nichts)'}`);
    await setzePause(false);
  });
  await test('S2 Sonde: was zeichnet drawImage eines bewegten img auf eine Leinwand (gerade gezeigtes Bild oder Bild 1)?', async () => {
    const ok = await inPause();
    for (const datei of ['gif2.gif', 'webpanim.webp', 'apng.png']) {
      const r = await driver.executeAsyncScript(
        'const cb = arguments[arguments.length - 1]; window.B.sondeZeichnen(arguments[0], 24, 100).then(cb, (e) => cb({ fehler: String(e) }));',
        datei,
      );
      const deutung = (s) => (s.includes('g') && s.includes('r') ? 'gerade gezeigtes Bild' : s.includes('r') ? 'nur Bild 2 (rot)' : s.includes('g') ? 'nur Bild 1 (gruen)' : 'unklar');
      if (r.fehler) console.log(`S2 firefox: ${datei}: Fehler ${r.fehler}`);
      else console.log(`S2 firefox: ${datei} Pause=${ok}: los ${r.losesBild} -> ${deutung(r.losesBild)}; eingehaengt ${r.eingehaengt} -> ${deutung(r.eingehaengt)}`);
    }
    await setzePause(false);
  });
  await test('S3 Sonde: Zeit bis zum Urteil fuer ein bewegtes GIF von 200 mal 150 und von 1280 mal 720 (je 3 Laeufe)', async () => {
    for (const [datei, name] of [['gif2.gif', '200x150'], ['gifhd.gif', '1280x720']]) {
      const zeiten = [];
      for (let i = 0; i < 3; i++) {
        await oeffne();
        await fuege({ art: 'img', datei, quelle: 'a', css: 'width:200px;height:113px' });
        const { l, ms } = await warteUrteil(0, 30_000);
        zeiten.push(`${ms} ms (${l?.veil || 'keins'}${l?.standbild ? ', Standbild' : ''})`);
        pruefe(!!l?.veil, `S3 ${name}: kein Urteil`);
      }
      console.log(`S3 firefox: ${name}: Zeit bis Urteil ${zeiten.join('; ')}`);
    }
  });

  // ---------- BB0: Gegenfaelle ----------
  for (const [datei, was] of [['gif1.gif', 'stilles GIF'], ['png1.png', 'PNG'], ['webp1.webp', 'stilles WebP']]) {
    await test(`BB0 ${was} sauber: frei, kein Standbild, src unveraendert, Zaehler steigt nicht`, async () => {
      const r = await fall(`BB0 ${was}`, { art: 'img', datei, quelle: 'a', bewegt: false }, 'still');
      return [r.m];
    });
  }

  // ---------- BB1: bewegtes GIF sauber als img, je Quelle ----------
  const QUELLEN = [
    ['a', 'gleicher Ursprung'],
    ['b', 'fremder Ursprung ohne CORS'],
    ['c', 'fremder Ursprung mit crossorigin und CORS'],
    ['d', 'data:-Adresse'],
    ['e', 'blob:-Adresse'],
    ['f', 'blob:-Adresse nach dem Laden widerrufen'],
  ];
  for (const [q, was] of QUELLEN) {
    await test(`BB1${q} bewegtes GIF als img, ${was}: Standbild, nie rot`, async () => {
      const r = await fall(`BB1${q}`, { art: 'img', datei: 'gif2.gif', quelle: q }, 'standbild', { gruen: q !== 'f' });
      if (q === 'e') {
        const ueberBytes = r.l.standbild === '1' && (r.unklar1 ?? 0) - (r.unklar0 ?? 0) === 0 && (r.unklar1 ?? 0) === (r.unklar0 ?? 0);
        console.log(
          `BB1e firefox: Abruf einer blob:-Adresse der Seite aus dem Content-Script: Standbild=${r.l.standbild || '-'} bewegtUnklar ${r.unklar0 ?? 'fehlt'}->${r.unklar1 ?? 'fehlt'} ` +
            `=> ${ueberBytes ? 'Standbild ueber die Bytes (der Abruf gelingt, oder eine andere Art stellte bewegt fest)' : 'Art nicht ueber die Bytes festgestellt (Abruf gelingt nicht oder Fall bewegtUnklar)'}`,
        );
      }
      if (q === 'f') console.log(`BB1f firefox: gelesenes Bild nach dem Widerruf: ${r.m.verteilung(0, r.tUrteil + 300)} (gruen heisst Bild 1)`);
      return [r.m];
    });
  }

  // ---------- BB2a, BB3a ----------
  for (const [datei, kenn, was] of [['apng.png', 'BB2a', 'APNG'], ['webpanim.webp', 'BB3a', 'bewegtes WebP']]) {
    await test(`${kenn} ${was}, gleicher Ursprung: Standbild, nie rot`, async () => {
      const r = await fall(kenn, { art: 'img', datei, quelle: 'a' }, 'standbild');
      return [r.m];
    });
  }

  // ---------- BB4: Treffer ----------
  await test('BB4 bewegtes GIF mit Treffer in Bild 1: zensiert wie heute, nie rot', async () => {
    const r = await fall('BB4', { art: 'img', datei: 'treffer.gif', quelle: 'a' }, 'zensiert');
    return [r.m];
  });

  // ---------- BB7: Hintergrund ----------
  for (const art of ['bgInline', 'bgKlasse']) {
    await test(`BB7 ${art} mit bewegtem GIF sauber: frei mit Standbild, Marke gruen, nie rot`, async () => {
      const r = await fall(`BB7 ${art}`, { art, datei: 'gif2.gif', quelle: 'a' }, 'standbild');
      return [r.m];
    });
    await test(`BB7 ${art} mit Treffer in Bild 1: zensiert oder verdeckt wie heute, nie rot`, async () => {
      const r = await fall(`BB7 ${art} Treffer`, { art, datei: 'treffer.gif', quelle: 'a' }, 'zensiert');
      return [r.m];
    });
  }

  // ---------- BB8: Bild in Inline-SVG ----------
  await test('BB8 Bild in Inline-SVG (svg, image, bewegtes GIF): nie rot, Endurteil ausgeben', async () => {
    await oeffne();
    const m = new Messer();
    m.start();
    await fuege({ art: 'svgBild', datei: 'gif2.gif', quelle: 'a' });
    const { l, ms } = await warteUrteil();
    await warte(3000);
    await m.stop();
    const end = await lies();
    console.log(`BB8 firefox: Endurteil ${end?.veil || 'keins'} standbild=${end?.standbild || '-'} (erstes Urteil ${l.veil} nach ${ms} ms) ${m.verteilung(0)}`);
    pruefe(m.rot(0) === 0, `BB8: ${m.rot(0)} rote Messungen`);
    pruefe(/^(frei|verdeckt|zensiert)$/.test(end?.veil ?? ''), `BB8: Endurteil '${end?.veil}'`);
    if (end?.veil === 'frei') pruefe(end.standbild === '1', 'BB8: frei nur mit Standbild');
    return [m];
  });

  // ---------- BB10: Quellwechsel ----------
  await test('BB10 Quellwechsel: Standbild, dann anderes bewegtes GIF, dann stilles PNG: jedes Mal neu beurteilt, nie rot, am Ende frei ohne Standbild', async () => {
    await oeffne();
    const m = new Messer();
    m.start();
    await fuege({ art: 'img', datei: 'gif2.gif', quelle: 'a' });
    const erst = await warteUrteil();
    pruefe(erst.l.standbild === '1', 'BB10: erstes Standbild fehlt');
    await warte(1000);
    const gif3 = await driver.executeAsyncScript('const cb = arguments[arguments.length - 1]; window.B.setzeSrc(0, "gif3.gif", true).then(cb);');
    let zwei = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 15_000) {
      zwei = await lies();
      if (zwei && zwei.veil === 'frei' && zwei.standbild === '1' && zwei.src !== gif3) break;
      await warte(50);
    }
    console.log(`BB10 firefox: nach dem Wechsel auf gif3: urteil=${zwei?.veil} standbild=${zwei?.standbild || '-'} src ${zwei?.src === gif3 ? 'Adresse der Seite' : 'eigene'} nach ${Date.now() - t0} ms`);
    pruefe(zwei?.standbild === '1', 'BB10: kein Standbild nach dem Wechsel auf ein anderes bewegtes GIF');
    pruefe(zwei?.src !== gif3, 'BB10: nach dem Wechsel steht noch die Adresse der Seite');
    await warte(1500);
    const png = await driver.executeAsyncScript('const cb = arguments[arguments.length - 1]; window.B.setzeSrc(0, "png1.png", false).then(cb);');
    let drei = null;
    const t1 = Date.now();
    while (Date.now() - t1 < 15_000) {
      drei = await lies();
      if (drei && drei.veil === 'frei' && drei.standbild === '' && drei.src === png) break;
      await warte(50);
    }
    await warte(1500);
    drei = await lies();
    await m.stop();
    console.log(`BB10 firefox: am Ende urteil=${drei?.veil} standbild=${drei?.standbild || '-'} src ${drei?.src === png ? 'Adresse der Seite' : 'eigene'} ${m.verteilung(0)}`);
    pruefe(drei?.veil === 'frei', `BB10: Endurteil ${drei?.veil}`);
    pruefe(drei?.standbild === '', 'BB10: Standbild am stillen PNG');
    pruefe(drei?.src === png, 'BB10: die Adresse der Seite steht nicht');
    pruefe(m.rot(0) === 0, `BB10: ${m.rot(0)} rote Messungen (ganzer Verlauf)`);
    return [m];
  });

  // ---------- BB12: zweites Element mit derselben Adresse ----------
  await test('BB12 zweites Element mit derselben Adresse (Zwischenspeicher): ebenfalls Standbild, nie frei als bewegtes Bild', async () => {
    await oeffne();
    const st0 = await zaehl('standbilder');
    const m = new Messer([0, 1]);
    m.start();
    await fuege({ art: 'img', datei: 'gif2.gif', quelle: 'a', slot: 0 });
    const eins = await warteUrteil(0);
    await warte(500);
    const adresse = await seitenSrc(0);
    await fuege({ art: 'img', datei: 'gif2.gif', quelle: 'a', slot: 1, adresse });
    const zwei = await warteUrteil(1);
    const tUrteil = Date.now();
    await warte(3000);
    await m.stop();
    const l0 = await lies(0);
    const l1 = await lies(1);
    const st1 = await zaehl('standbilder');
    console.log(
      `BB12 firefox: Element 1 urteil=${l0?.veil} standbild=${l0?.standbild || '-'} ${m.verteilung(0)}; Element 2 urteil=${l1?.veil} standbild=${l1?.standbild || '-'} ${m.verteilung(1)} nach ${zwei.ms} ms; standbilder ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'}`,
    );
    pruefe(eins.l.standbild === '1', 'BB12: Element 1 ohne Standbild');
    pruefe(l1?.veil === 'frei', `BB12: Element 2 Urteil ${l1?.veil}`);
    pruefe(l1?.standbild === '1', 'BB12: Element 2 ohne Standbild');
    pruefe(m.rot(0) === 0, `BB12: ${m.rot(0)} rote Messungen Element 1`);
    pruefe(m.rot(1) === 0, `BB12: ${m.rot(1)} rote Messungen Element 2`);
    pruefe(m.nichtGruen(1, tUrteil + 300).length === 0, 'BB12: Element 2 nach dem Urteil nicht gruen');
    pruefe((l0?.frei ?? 0) === 0 && (l1?.frei ?? 0) === 0, 'BB12: ein Element stand frei ohne Standbild');
    pruefe(st1 !== undefined, 'status.standbilder fehlt im Status');
    return [m];
  });

  // ---------- BB22 bis BB24 (Nachtrag O3b): wie in tests/chromium/bewegt-bild.spec.ts ----------
  // Zaehlt die Bilder eines GIF und sagt, ob die Endmarke (0x3b) da ist (Vorbedingung "das Bild ist wirklich bewegt").
  const gifBefund = (b) => {
    let pos = 13;
    if (b[10] & 0x80) pos += 3 * (1 << ((b[10] & 7) + 1));
    const unterbloecke = (p) => {
      while (p < b.length && b[p] !== 0) p += 1 + b[p];
      return p + 1;
    };
    let bilder = 0;
    while (pos < b.length) {
      const k = b[pos];
      if (k === 0x3b) return { bilder, endmarke: true };
      if (k === 0x21) pos = unterbloecke(pos + 2);
      else if (k === 0x2c) {
        bilder++;
        const lokal = b[pos + 9];
        pos += 10;
        if (lokal & 0x80) pos += 3 * (1 << ((lokal & 7) + 1));
        pos = unterbloecke(pos + 1);
      } else break;
    }
    return { bilder, endmarke: false };
  };
  for (const [q, was] of [['d', 'data:-Adresse'], ['e', 'blob:-Adresse']]) {
    await test(`BB22${q} bewegtes GIF ueber 12 MiB (${was}): Art offen, nie frei ohne Standbild`, async () => {
      const bytes = Buffer.from(await (await fetch(`${basis}/bewegt/gifgross.gif`)).arrayBuffer());
      const bf = gifBefund(bytes);
      await oeffne();
      const st0 = await zaehl('bewegtUnklar');
      const m = new Messer();
      m.start();
      await fuege({ art: 'img', datei: 'gifgross.gif', quelle: q, css: 'height:150px' });
      const { l, ms } = await warteUrteil(0, 120_000);
      await warte(3000);
      await m.stop();
      const st1 = await zaehl('bewegtUnklar');
      const end = await lies();
      const nat = await driver.executeScript("var e = document.getElementById('e0'); return e ? e.naturalWidth : 0");
      console.log(`BB22${q} firefox: Bytes ${bytes.length} Bilder=${bf.bilder} Endmarke=${bf.endmarke} naturalWidth=${nat}; Urteil ${l.veil || 'keins'} standbild=${l.standbild || '-'} nach ${ms} ms, am Ende ${end?.veil}/${end?.standbild || '-'} ${m.verteilung(0)} bewegtUnklar ${st0 ?? 'fehlt'}->${st1 ?? 'fehlt'} freiOhneStandbild=${end?.frei ?? 0}`);
      pruefe(bytes.length > 12 * 1024 * 1024, `BB22${q}: Vorbedingung, nur ${bytes.length} Bytes (erwartet ueber 12 MiB)`);
      pruefe(bf.bilder > 1, `BB22${q}: Vorbedingung, ${bf.bilder} Bilder (erwartet bewegt)`);
      pruefe(nat > 0, `BB22${q}: Vorbedingung, der Browser zeigt das Bild nicht (naturalWidth ${nat})`);
      pruefe(st0 !== undefined, 'status.bewegtUnklar fehlt im Status (vorher)');
      pruefe(st1 !== undefined, 'status.bewegtUnklar fehlt im Status');
      pruefe(st1 - st0 === 1, `BB22${q}: status.bewegtUnklar, Zuwachs ${st1 - st0}, erwartet 1`);
      pruefe((end?.frei ?? 0) === 0, `BB22${q}: ${end?.frei} Bilder, in denen frei stand ohne Standbild`);
      pruefe(end?.veil === 'verdeckt' || (end?.veil === 'frei' && end?.standbild === '1'), `BB22${q}: Endzustand ${end?.veil}/${end?.standbild}, erwartet Standbild oder verdeckt`);
      pruefe(m.rot(0) === 0, `BB22${q}: ${m.rot(0)} rote Messungen`);
      return [m];
    });
  }
  // BB23 (blob:-SVG widerrufen und nicht lesbar) ist in Firefox nicht baubar: ein SVG mit foreignObject bleibt dort lesbar (das Canvas wird nicht verschmutzt),
  // die Vorbedingung "Pixel nicht lesbar" ist nie erfuellt. Darum nur diese Sonde mit den Messzahlen, ohne Pruefzeile (kein Fall, der gruen bestehen koennte).
  await test('S4 Sonde BB23 Firefox: blob:-SVG mit foreignObject nach dem Widerruf, Messzahlen zu Laden, Abruf und Lesbarkeit (kein Urteil)', async () => {
    await oeffne();
    await fuege({ art: 'blobWiderrufen' });
    const vorb = await driver.executeScript('return (window.B.vorb && window.B.vorb[0]) || null');
    const { l, ms } = await warteUrteil();
    await warte(3000);
    const end = await lies();
    console.log(`S4 firefox: Sonde, kein Urteil: BB23 nicht baubar, Vorbedingung ${JSON.stringify(vorb)}; Urteil ${l.veil || 'keins'} nach ${ms} ms, am Ende ${end?.veil}/${end?.standbild || '-'}`);
  });
  await test('BB24 Kosten: Klassen-Hintergrund mit Standbild, 6 s nach dem Urteil kein klasseNeu, Urteil und Standbild bleiben', async () => {
    await oeffne();
    // Zaehler VOR dem Einsetzen: auch ein klasseNeu direkt nach dem Tausch faellt ins Fenster.
    const kVor = await zaehl('klasseNeu');
    await fuege({ art: 'bgKlasse', datei: 'gif2.gif', quelle: 'a' });
    const { l } = await warteUrteil();
    const kUrteil = await zaehl('klasseNeu');
    const dUrteil = await zaehl('klasseDurchgaenge');
    const vor = await lies();
    await warte(6000);
    const nach = await lies();
    const k1 = await zaehl('klasseNeu');
    const d1 = await zaehl('klasseDurchgaenge');
    console.log(`BB24 firefox: Urteil ${l.veil}/${l.standbild || '-'} eigen=${vor?.eigen}; klasseNeu vor dem Einsetzen ${kVor ?? 'fehlt'}, beim Urteil ${kUrteil ?? 'fehlt'}, nach 6 s ${k1 ?? 'fehlt'}; klasseDurchgaenge beim Urteil ${dUrteil ?? 'fehlt'} -> ${d1 ?? 'fehlt'}; danach ${nach?.veil}/${nach?.standbild || '-'} eigen=${nach?.eigen}`);
    pruefe(vor?.eigen === true, 'BB24: Vorbedingung, der Schleier hat keinen eigenen Wert gesetzt');
    pruefe(vor?.standbild === '1', 'BB24: Vorbedingung, Standbild-Marke nicht gesetzt');
    pruefe(kVor !== undefined, 'status.klasseNeu fehlt im Status (vor dem Einsetzen)');
    pruefe(dUrteil !== undefined, 'status.klasseDurchgaenge fehlt im Status');
    pruefe(d1 - dUrteil >= 2, `BB24: Vorbedingung, status.klasseDurchgaenge: Zuwachs ${d1 - dUrteil} in 6 s, erwartet mindestens 2 (der Klassen-Sucher lief)`);
    pruefe(k1 - kVor === 0, `BB24: status.klasseNeu, Zuwachs ${k1 - kVor} ab vor dem Einsetzen bis 6 s nach dem Urteil, erwartet 0`);
    pruefe(nach?.veil === vor?.veil, `BB24: data-veil ${vor?.veil} -> ${nach?.veil}`);
    pruefe(nach?.standbild === vor?.standbild, `BB24: Standbild-Marke ${vor?.standbild} -> ${nach?.standbild}`);
  });
} catch (fehler) {
  console.error('firefox: FEHLER', fehler);
  fehlerListe.push('Aufbau');
} finally {
  if (driver) {
    await Promise.race([driver.quit().catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);
  }
  for (const s of server) s.close();
}
if (fehlerListe.length) {
  console.error(`firefox: ${fehlerListe.length} Test(s) rot: ${fehlerListe.join('; ')}`);
  process.exit(1);
}
console.log('firefox: alle Tests bewegte Bilder gruen');
process.exit(0);
