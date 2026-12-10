// Firefox: Weg A (Runde 6, Strom C). Ein Element, das klein dargestellt und ohne Pruefung `frei` war, darf nach dem Wachsen nicht offen stehen bleiben.
// Seite und Messweise wie tests/chromium/klein-leinwand.spec.ts (Fixture tests/fixtures/klein-leinwand.html mit Bildzaehler K.offenBilder).
// Die Zaehler des Baus (status.kleinNeu) fehlen am alten Stand: dort ist ihr Fehlen rot. Jede Pruefzeile wird gesammelt, ein Test nennt alle roten Zeilen.
import { Builder } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
async function bisWahr(fn, frist) {
  const t0 = Date.now();
  while (Date.now() - t0 < frist) {
    if (await fn()) return true;
    await warte(100);
  }
  return false;
}

let probleme = [];
const pruefe = (bed, text) => {
  if (!bed) probleme.push(text);
};

async function oeffne(abfrage) {
  const q = new URLSearchParams({ ...abfrage, u: uid() });
  await driver.get(`${basis}/klein-leinwand.html?${q}`);
  const ok = await bisWahr(async () => (await driver.executeScript("return document.documentElement.dataset.kleinBereit ?? null")) === '1', 30_000);
  if (!ok) throw new Error('Seite nicht bereit');
}
const stand = () =>
  driver.executeScript(
    `const k = window.K; const el = k.messEl ? k.messEl() : null; return {  offenVorWeg: k.offenVorWeg, veil: k.veil, offen: k.offenBilder, offenErst: k.offenErst, frei: k.freiBilder, abgefallen: k.abgefallen, weg: k.weg, folge: [...k.folge], bilder: k.bilder, klasseOffen: k.klasseOffen, verdecktBilder: k.verdecktBilder, attrs: el ? el.getAttributeNames().filter((n) => n.startsWith('data-veil')) : [], filter: el ? el.style.filter || '' : '' };`,
  );
const status = async () => {
  const roh = await driver.executeScript('return window.K.statusRoh()');
  return roh ? JSON.parse(roh) : null;
};
const zaehl = async (name) => {
  const w = (await status())?.[name];
  return typeof w === 'number' ? w : undefined;
};
const waffne = () => driver.executeScript('window.K.waffne()');
const aufruf = (f) => driver.executeScript('window.K[arguments[0]]()', f);
const warteKleinFrei = async () => {
  const ok = await bisWahr(async () => {
    const st = await status();
    return !!st && st.frei >= 1 && st.offen === 0;
  }, 30_000);
  if (!ok) throw new Error('Element wurde nicht klein und frei');
};
async function los(art) {
  await driver.executeScript('window.K.los(arguments[0])', art);
  if (art === 'klick') await driver.actions().move({ x: 900, y: 600 }).click().perform();
  if (art === 'maus') await driver.actions().move({ x: 8, y: 4 }).perform();
}
function zuwachs(name, vorher, nachher, soll) {
  pruefe(vorher !== undefined, `status.${name} fehlt im Status (Ausgangswert)`);
  pruefe(nachher !== undefined, `status.${name} fehlt im Status`);
  if (vorher !== undefined && nachher !== undefined) pruefe(nachher - vorher === soll, `status.${name}: Zuwachs ${nachher - vorher}, erwartet ${soll}`);
}
async function endurteil(sender, frist) {
  const klasse = sender === 'bgKlasse';
  const muster = klasse ? /^zensiert$/ : ZENSIERT;
  const ok = await bisWahr(async () => muster.test((await stand()).veil ?? ''), frist ?? (klasse ? 5000 : 15_000));
  pruefe(ok, `Endurteil fehlt (Folge ${(await stand()).folge.join('>')})`);
}

async function test(name, fn) {
  const t0 = Date.now();
  probleme = [];
  try {
    await fn();
    const w = await zaehl('kleinWiderspruch');
    pruefe(w !== undefined, 'status.kleinWiderspruch fehlt im Status');
    if (w !== undefined) pruefe(w === 0, `status.kleinWiderspruch ${w}`);
    const fe = await driver.executeScript('return window.K ? window.K.fehler : []');
    pruefe(fe.length === 0, `Fehler in der Seite: ${fe.join('; ')}`);
    if (probleme.length) throw new Error(probleme.join(' | '));
    console.log(`firefox: OK     ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    console.error(`firefox: FEHLER ${name}: ${fehler?.message ?? fehler}`);
    fehlerListe.push(name);
  }
}

async function wachsen(o, zeilen) {
  const abfrage = { s: o.s, w: o.w, i: o.i ?? 'treffer' };
  if (o.t) abfrage.t = o.t;
  if (o.s === 'bgKlasse') abfrage.offen = '0';
  await oeffne(abfrage);
  await warteKleinFrei();
  const k0 = await zaehl('kleinNeu');
  await waffne();
  await los(o.art);
  await endurteil(o.s);
  await warte(500);
  const st = await stand();
  const k1 = await zaehl('kleinNeu');
  zeilen(st, k0, k1);
}
const standard = (sender) => (st, k0, k1) => {
  if (sender === 'bgKlasse') pruefe(st.klasseOffen === 0, `${st.klasseOffen} Bilder mit grossem Klassen-Hintergrund ohne data-veil vor dem ersten Urteil (Folge ${st.folge.join('>')})`);
  else pruefe(st.offen === 0, `${st.offen} Bilder mit grossem, freiem Element (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`);
  pruefe(st.veil !== 'frei', 'Endurteil frei');
  zuwachs('kleinNeu', k0, k1, 1);
};

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(port + 2));
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(treiberDienst()).build();
  await driver.manage().setTimeouts({ pageLoad: 20_000, script: 30_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await installiere(driver, paket);

  // KA1: alle Sender, Wachsen in einem setTimeout; dazu img mit Klick-Horcher und im rAF-Rueckruf.
  for (const s of ['img', 'imgset', 'bgInline', 'bgKlasse', 'canvas', 'svg', 'video', 'iframe']) {
    await test(`KA1 Stil [${s}, zeit]: klein und frei, nach dem Wachsen nie offen, kleinNeu plus 1`, () => wachsen({ s, w: 'stil', art: 'zeit' }, standard(s)));
  }
  await test('KA1 Stil [videoPoster]: Gegenfall, Video mit Poster wird nie frei und nie klein-frei', async () => {
    await oeffne({ s: 'videoPoster', w: 'stil' });
    await waffne();
    await warte(3500);
    const k0 = await zaehl('kleinNeu');
    await los('zeit');
    await warte(3500);
    const st = await stand();
    pruefe(st.frei === 0, `${st.frei} Bilder mit frei (Folge ${st.folge.join('>')})`);
    pruefe(ZENSIERT.test(st.veil ?? ''), `Endurteil ${st.veil}`);
    zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 0);
  });
  for (const art of ['klick', 'raf']) {
    await test(`KA1 Stil [img, ${art}]: klein und frei, nach dem Wachsen nie offen, kleinNeu plus 1`, () => wachsen({ s: 'img', w: 'stil', art }, standard('img')));
  }

  // KA8: transform scale (a) Klick, (c) Uebergang, (d) :hover; (b) und (e) laufen in Chromium.
  for (const s of ['img', 'bgInline']) {
    for (const [t, art, was] of [['a', 'klick', 'Stil im Klick-Horcher'], ['c', 'zeit', 'CSS-Uebergang'], ['d', 'maus', ':hover']]) {
      await test(`KA8${t} transform scale, ${was} [${s}]: nie offen, kleinNeu plus 1`, () => wachsen({ s, w: 'transform', t, art }, standard(s)));
    }
  }

  await test('KA16 SVG-Bild ohne Eigengroesse, Rechteck 0,4 mal 100, waechst auf 400 mal 300: vorher gewoehnlich beurteilt (ohne Urteil, frei, zensiert oder verdeckt), nie offen, Endurteil zensiert oder verdeckt', async () => {
    await oeffne({ s: 'svgbild', w: 'duenn', i: 'treffer' });
    await waffne();
    await warte(1500);
    const vor = await stand();
    pruefe([null, 'frei', 'zensiert', 'verdeckt'].includes(vor.veil), `Urteil vor dem Wachsen ${vor.veil}`);
    await los('zeit');
    await endurteil('svgbild');
    await warte(500);
    const st = await stand();
    console.log(`R5 KA16: Urteil vor dem Wachsen ${vor.veil}, kleinNeu ${await zaehl('kleinNeu')}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
    pruefe(st.offen === 0, `${st.offen} offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`);
    pruefe(st.veil !== 'frei', 'Endurteil frei');
  });
  await test('KA16b SVG-Bild ohne Eigengroesse, 20 mal 20 (klein-frei), waechst auf 640 mal 360: nie offen, kleinNeu plus 1', () => wachsen({ s: 'svgbild', w: 'klein20', art: 'zeit' }, standard('svgbild')));

  // KA9: Eigengroesse der Leinwand.
  await test('KA9 Leinwand: Bitmap 16 mal 16 dargestellt 640 mal 360, dann 640 mal 360 mit Treffer: nach 1500 ms nicht mehr frei, Endurteil verdeckt', async () => {
    await oeffne({ s: 'canvas', w: 'eigen', offen: '0' });
    await warteKleinFrei();
    pruefe((await stand()).veil === 'frei', 'vorher nicht frei');
    const k0 = await zaehl('kleinNeu');
    await waffne();
    await los('zeit');
    await warte(1500);
    const nach = await stand();
    pruefe(nach.veil !== 'frei', `nach 1500 ms noch frei (Folge ${nach.folge.join('>')})`);
    pruefe(await bisWahr(async () => (await stand()).veil === 'verdeckt', 15_000), 'Endurteil nicht verdeckt');
    zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 1);
  });

  // KA10: sauberer Inhalt.
  await test('KA10 sauber [img]: klein und frei, waechst, nach genau einer Pruefung wieder frei', async () => {
    await oeffne({ s: 'img', w: 'stil', i: 'sauber' });
    await warteKleinFrei();
    const k0 = await zaehl('kleinNeu');
    await waffne();
    await los('zeit');
    pruefe(await bisWahr(async () => { const st = await stand(); return st.weg >= 1 && st.veil === 'frei'; }, 15_000), `keine neue Pruefung mit Endstand frei (Folge ${(await stand()).folge.join('>')})`);
    await warte(1500);
    const st = await stand();
    pruefe(st.veil === 'frei', 'Endurteil nicht frei');
    pruefe(!st.folge.some((w) => w === 'zensiert' || w === 'verdeckt'), `Folge ${st.folge.join('>')}`);
    zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 1);
  });

  // KA11: Gegenrichtung.
  await test('KA11 gross, klein, wieder gross mit sauberem Inhalt [img]: bleibt frei, keine neue Pruefung, kleinNeu unveraendert', async () => {
    await oeffne({ s: 'img', w: 'gkg', i: 'sauber' });
    await warteKleinFrei();
    const k0 = await zaehl('kleinNeu');
    await waffne();
    await aufruf('machKlein');
    await warte(800);
    await aufruf('machGross');
    await warte(1500);
    const st = await stand();
    pruefe(st.veil === 'frei', 'nicht frei');
    pruefe(st.abgefallen === 0, `${st.abgefallen} Bilder ohne frei (Folge ${st.folge.join('>')})`);
    pruefe(st.weg === 0, `${st.weg} neue Pruefungen`);
    zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 0);
  });
  await test('KA11 gross, klein, wieder gross mit Treffer [img]: in keinem Augenblick frei', async () => {
    await oeffne({ s: 'img', w: 'gkg', i: 'treffer' });
    await waffne();
    await endurteil('img', 25_000);
    await aufruf('machKlein');
    await warte(800);
    await aufruf('machGross');
    await warte(1500);
    const st = await stand();
    pruefe(st.frei === 0, `${st.frei} Bilder mit frei (Folge ${st.folge.join('>')})`);
    pruefe(ZENSIERT.test(st.veil ?? ''), `Endurteil ${st.veil}`);
  });

  // KA12: bleibt klein.
  await test('KA12 bleibt klein [img]: 3 s lang frei, kleinNeu 0, keine Pruefung', async () => {
    await oeffne({ s: 'img', w: 'stil' });
    await warteKleinFrei();
    const k0 = await zaehl('kleinNeu');
    await waffne();
    await warte(3000);
    const st = await stand();
    pruefe(st.veil === 'frei', 'nicht frei');
    pruefe(st.abgefallen === 0, `${st.abgefallen} Bilder ohne frei (Folge ${st.folge.join('>')})`);
    pruefe(st.weg === 0, `${st.weg} Pruefungen`);
    zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 0);
  });

  // KA21: kein Seitenfehler "ResizeObserver loop" (die Seite hat einen eigenen ResizeObserver, der ein kleines freies Bild umsteckt).
  await test('KA21 Seite mit eigenem ResizeObserver, der ein kleines freies Bild umsteckt und neue kleine Bilder einfuegt: kein Fehler "ResizeObserver loop"', async () => {
    await oeffne({ s: 'roschleife', w: 'stil' });
    await warteKleinFrei();
    await los('zeit');
    await warte(2500);
    const fe = await driver.executeScript('return window.K.fehler');
    pruefe(!fe.some((f) => /ResizeObserver loop/.test(f)), `Fehler im Fenster der Seite: ${fe.join('; ')}`);
  });

  // KA22: Luecke, Bild im rAF-Rueckruf 1 eingefuegt, im rAF-Rueckruf 2 ohne DOM-Mutation gewachsen (Zahl wird ausgegeben).
  for (const v of ['insertRule', 'regel', 'adopted']) {
    await test(`KA22 Luecke [${v}]: kleines Treffer-Bild waechst im naechsten rAF-Rueckruf ohne Mutation: hoechstens ein Bild offen`, async () => {
      await oeffne({ s: 'luecke', w: 'stil', v });
      await waffne();
      await aufruf('starteLuecke');
      await endurteil('luecke');
      await warte(500);
      const st = await stand();
      console.log(`firefox: KA22 [${v}]: offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      pruefe(st.offen <= 1, `${st.offen} offene Bilder (Folge ${st.folge.join('>')}), Erwartung hoechstens eines`);
    });
  }

  // KA23: Deckel, 1000 kleine freie Bilder, das Treffer-Bild weit hinten waechst per Stil (nie offen) oder per transform nach einem Klick (hoechstens 5).
  for (const [w, grenze] of [['stil', 0], ['transform', 5]]) {
    await test(`KA23 Deckel [${w}]: 1000 kleine freie Bilder, das Treffer-Bild waechst nur per ${w}: hoechstens ${grenze} offene Bilder`, async () => {
      await oeffne({ s: 'viele', w, n: '1000' });
      const ok = await bisWahr(async () => { const st = await status(); return !!st && st.frei >= 1000 && st.offen === 0; }, 60_000);
      pruefe(ok, 'nicht alle Bilder klein und frei');
      const k0 = await zaehl('kleinNeu');
      await waffne();
      await los(w === 'stil' ? 'zeit' : 'klick');
      await endurteil('viele', 20_000);
      await warte(1500);
      const st = await stand();
      console.log(`firefox: KA23 [${w}]: offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      pruefe(st.offen <= grenze, `${st.offen} offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')}), Grenze ${grenze}`);
      pruefe(st.veil !== 'frei', 'Endurteil frei');
      zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 1);
    });
  }

  // KA24: neue Anlaesse des Lageweckers (focusin, change, hashchange), nur transform waechst.
  for (const w of ['fokus', 'checked', 'target']) {
    await test(`KA24 [${w}]: klein-freies Bild waechst nur per transform: hoechstens 3 offene Bilder`, async () => {
      await oeffne({ s: 'img', w, i: 'treffer' });
      await warteKleinFrei();
      const k0 = await zaehl('kleinNeu');
      await waffne();
      await driver.executeScript("window.K.wachsArt = 'andere'; window.K.losZeit = performance.now();");
      if (w === 'fokus') await driver.executeScript("document.getElementById('knopf').focus()");
      else if (w === 'checked') await driver.executeScript("document.getElementById('ck').click()");
      else await driver.executeScript("location.hash = '#ziel'");
      await endurteil('img');
      await warte(500);
      const st = await stand();
      console.log(`firefox: KA24 [${w}]: offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      pruefe(st.offen <= 3, `${st.offen} offene Bilder (erstes bei Bild ${st.offenErst}, Folge ${st.folge.join('>')})`);
      pruefe(st.veil !== 'frei', 'Endurteil frei');
      zuwachs('kleinNeu', k0, await zaehl('kleinNeu'), 1);
    });
  }

  // KA25: neue Quelle und Wachsen im selben Zug, die Neubewertung kommt von der Quelle (kleinNeu plus 0).
  for (const j of ['treffer', 'sauber']) {
    await test(`KA25 neue Quelle (${j}) und Wachsen im selben Zug [img]: nie offen, kleinNeu plus 0`, async () => {
      await oeffne({ s: 'img', w: 'quellegross', i: 'sauber', j });
      await warteKleinFrei();
      const k0 = await zaehl('kleinNeu');
      await waffne();
      await los('zeit');
      if (j === 'treffer') await endurteil('img');
      else pruefe(await bisWahr(async () => { const st = await stand(); return st.weg >= 1 && st.veil === 'frei'; }, 15_000), 'keine neue Pruefung mit Endstand frei');
      await warte(1500);
      const st = await stand();
      const k1 = await zaehl('kleinNeu');
      console.log(`R5 KA25 [${j}]: kleinNeu ${k0} auf ${k1}, offene Bilder ${st.offen}, davon vor dem Wegnehmen ${st.offenVorWeg}, Folge ${st.folge.join('>')}`);
      if (j === 'treffer') pruefe(st.offen === 0, `${st.offen} offene Bilder (Folge ${st.folge.join('>')})`);
      else pruefe(st.offenVorWeg === 0, `${st.offenVorWeg} grosse Bilder mit dem alten frei vor der neuen Pruefung (Folge ${st.folge.join('>')}, mit frei insgesamt ${st.offen})`);
      pruefe(j === 'treffer' ? st.veil !== 'frei' : st.veil === 'frei', `Endurteil ${st.veil}`);
      zuwachs('kleinNeu', k0, k1, 0);
    });
  }

  // KA26: Rueckkehr ins Dokument nach der Aufraeumfrist (3 s).
  for (const s of ['img', 'bgInline']) {
    await test(`KA26 Rueckkehr ins Dokument nach der Aufraeumfrist [${s}]: nie offen, kleinNeu plus 1`, async () => {
      await oeffne({ s, w: 'rueckkehr', i: 'treffer' });
      await warteKleinFrei();
      const k0 = await zaehl('kleinNeu');
      await waffne();
      await aufruf('aus');
      await warte(4000);
      await los('zeit');
      await endurteil(s);
      await warte(500);
      const st = await stand();
      const k1 = await zaehl('kleinNeu');
      console.log(`R5 KA26 [${s}]: kleinNeu ${k0} auf ${k1}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      pruefe(st.offen === 0, `${st.offen} offene Bilder (Folge ${st.folge.join('>')})`);
      pruefe(st.veil !== 'frei', 'Endurteil frei');
      zuwachs('kleinNeu', k0, k1, 1);
    });
  }

  // KA27: display none (Rechteck 0 mal 0) ist keine Neubewertung, erst das Zeigen mit Wachsen.
  for (const s of ['img', 'bgInline']) {
    await test(`KA27 klein und frei [${s}], 1,6 s display none, dann sichtbar und gross: waehrend verborgen kleinNeu plus 0, danach nie offen und kleinNeu plus 1`, async () => {
      await oeffne({ s, w: 'display', i: 'treffer' });
      await warteKleinFrei();
      const k0 = await zaehl('kleinNeu');
      await waffne();
      await aufruf('verberge');
      await warte(1600);
      const kv = await zaehl('kleinNeu');
      zuwachs('kleinNeu', k0, kv, 0);
      await los('zeit');
      await endurteil(s);
      await warte(500);
      const st = await stand();
      const k1 = await zaehl('kleinNeu');
      console.log(`R5 KA27 [${s}]: kleinNeu ${k0} auf ${kv} (verborgen) auf ${k1}, offene Bilder ${st.offen}, Folge ${st.folge.join('>')}`);
      pruefe(st.offen === 0, `${st.offen} offene Bilder (Folge ${st.folge.join('>')})`);
      pruefe(st.veil !== 'frei', 'Endurteil frei');
      zuwachs('kleinNeu', k0, k1, 1);
    });
  }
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
console.log('firefox: alle Klein-Leinwand-Tests gruen');
process.exit(0);
