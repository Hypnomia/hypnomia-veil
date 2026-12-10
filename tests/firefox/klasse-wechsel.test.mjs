// Firefox: Runde 6, O4 (mit W1, W2, W8, W11, W12). Hintergruende aus Stylesheets, die sich nach dem Laden aendern.
// Seite und Messweise wie tests/chromium/klasse-wechsel.spec.ts (Fixture tests/fixtures/klasse-wechsel.html mit Bildzaehler).
// Grenzen: schneller Weg 400 ms, Netz-Durchgang 2500 ms; sie werden nicht angepasst, nur gemeldet. Die Zaehler des Baus (klasseNeu, klasseDurchgaenge,
// klasseDurchgangMs, klasseAngesehen) fehlen am alten Stand: dort ist ihr Fehlen rot. Jede Pruefzeile wird gesammelt, ein Test nennt alle roten Zeilen.
// Ausgaben der Zahlen tragen den Vorsatz "R5 KW".
import { Builder } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 1500 s ueberschritten');
  process.exit(1);
}, 1_500_000).unref();

process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const basis = `http://127.0.0.1:${port}`;
const ZENSIERT = /^(zensiert|verdeckt)$/;
const GR_SCHNELL = 400;
const GR_NETZ = 2500;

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
  await driver.get(`${basis}/klasse-wechsel.html?${q}`);
  const ok = await bisWahr(async () => (await driver.executeScript('return document.documentElement.dataset.kwBereit ?? null')) === '1', 30_000);
  if (!ok) throw new Error('Seite nicht bereit');
}
const messung = () => driver.executeScript('return window.K.messung()');
const zustand = () => driver.executeScript('return window.K.zustand()');
const status = async () => {
  const roh = await driver.executeScript('return window.K.statusRoh()');
  return roh ? JSON.parse(roh) : null;
};
const zaehl = async (name) => {
  const w = (await status())?.[name];
  return typeof w === 'number' ? w : undefined;
};
const zaehler4 = async () => ({ neu: await zaehl('klasseNeu'), durchgaenge: await zaehl('klasseDurchgaenge'), ms: await zaehl('klasseDurchgangMs'), angesehen: await zaehl('klasseAngesehen') });
const dz = (a, b) => (a === undefined || b === undefined ? '?' : b - a);
function zuwachsMind(name, vorher, nachher, mind) {
  pruefe(nachher !== undefined, `status.${name} fehlt im Status`);
  if (vorher !== undefined && nachher !== undefined) pruefe(nachher - vorher >= mind, `status.${name}: Zuwachs ${nachher - vorher}, erwartet mindestens ${mind}`);
}
async function warteFrei() {
  const ok = await bisWahr(async () => {
    const st = await status();
    return !!st && st.frei >= 1 && st.offen === 0;
  }, 20_000);
  pruefe(ok, 'Ausgangszustand: das Element ist nicht frei geworden (status.frei mindestens 1, status.offen 0)');
}
async function endurteil(muster = ZENSIERT, frist = 15_000) {
  const ok = await bisWahr(async () => muster.test((await messung()).veil ?? ''), frist);
  pruefe(ok, `Endurteil fehlt (Folge ${(await messung()).folge.join('>')})`);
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

// Wechsel ausloesen (oder Mausbewegung), Endurteil abwarten, Zahlen und Pruefzeilen.
async function wechsellauf(l) {
  await oeffne({ f: l.f, ...(l.extra ?? {}) });
  if (l.vorher === 'frei') await warteFrei();
  else await warte(2000);
  if (l.maus) await driver.actions().move({ x: 1000, y: 650 }).perform();
  const z0 = await zaehler4();
  if (l.maus) {
    await driver.executeScript('window.K.armiere()');
    await driver.actions().move({ x: l.maus[0], y: l.maus[1] }).perform();
  } else await driver.executeScript('window.K.los()');
  await endurteil();
  await warte(800);
  const m = await messung();
  const z1 = await zaehler4();
  console.log(
    `R5 ${l.name} offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} wirksamNach=${m.vorlaufMs} veil=${m.veil} folge=${m.folge.join('>')} ` +
      `dNeu=${dz(z0.neu, z1.neu)} dDurchgaenge=${dz(z0.durchgaenge, z1.durchgaenge)} dMs=${z0.ms === undefined || z1.ms === undefined ? '?' : (z1.ms - z0.ms).toFixed(1)} dAngesehen=${dz(z0.angesehen, z1.angesehen)} bilder=${m.bilder}`,
  );
  pruefe(m.wirksam, 'Fixture: der Treffer-Hintergrund wurde nie wirksam');
  if (m.offenMs === null) pruefe(false, `Element blieb offen bis zum Ende (offene Bilder ${m.offenBilder}, Folge ${m.folge.join('>')})`);
  else pruefe(m.offenMs <= l.grenze, `offenMs ${m.offenMs} ueber der Grenze ${l.grenze} (offene Bilder ${m.offenBilder}, Folge ${m.folge.join('>')})`);
  pruefe(m.wiederOffen === 0, `${m.wiederOffen} Bilder, in denen das Element nach dem ersten nicht offenen Bild wieder offen war (Folge ${m.folge.join('>')})`);
  if (l.neu) zuwachsMind('klasseNeu', z0.neu, z1.neu, 1);
  if (l.netz) zuwachsMind('klasseDurchgaenge', z0.durchgaenge, z1.durchgaenge, 1);
}

// Szenarien mit Treffer schon beim Laden (data, image-set).
async function ladenLauf(name, abfrage, regeln, verworfen) {
  await oeffne(abfrage);
  const stilOk = await driver.executeScript('return window.K.stilOk');
  if (!stilOk && verworfen) {
    await verworfen();
    return;
  }
  if (!stilOk) {
    console.log(`firefox: UEBERSPRUNGEN ${name} (Firefox nimmt den Wert nicht an)`);
    return;
  }
  await regeln();
}

try {
  server.push(await starteFixtureServer(port));
  server.push(await starteFixtureServer(port + 2));
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(treiberDienst()).build();
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 60_000 });
  console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}`);
  await installiere(driver, paket);

  await test('KW0 Gegenfall: Treffer als Klasse schon beim Laden endet zensiert oder verdeckt', async () => {
    await oeffne({ f: 'laden' });
    await endurteil();
    const m = await messung();
    console.log(`R5 KW0 offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
    pruefe(m.wiederOffen === 0, 'wieder offen nach dem Urteil');
  });
  await test('KW1 D4a: Klassenwechsel am Element auf Treffer (schnell)', () => wechsellauf({ name: 'KW1', f: 'elem', vorher: 'frei', grenze: GR_SCHNELL, neu: true }));
  await test('KW1b D4a: Klassenwechsel am Elternelement (schnell)', () => wechsellauf({ name: 'KW1b', f: 'eltern', vorher: 'frei', grenze: GR_SCHNELL, neu: true }));
  await test('KW1d D4a: Selektor an data-thema am Elternelement (nur Netz)', () => wechsellauf({ name: 'KW1d', f: 'thema', vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true }));
  for (const sub of ['style', 'regel']) {
    await test(`KW2 D4b: neues Stylesheet [${sub}] (Netz)`, () => wechsellauf({ name: `KW2-${sub}`, f: 'blatt', extra: { sub }, vorher: 'frei', grenze: GR_NETZ, neu: true, netz: true }));
  }
  await test('KW3 D4c: :hover am Element, Mausbewegung ueber WebDriver (schnell)', () => wechsellauf({ name: 'KW3', f: 'hover', vorher: 'ruhe', grenze: GR_SCHNELL, maus: [320, 180] }));
  await test('KW4a D9c: Klasse mit url(data:...) (Treffer) schon beim Laden', async () => {
    await oeffne({ f: 'dataLoad' });
    await endurteil();
    await warte(800);
    const m = await messung();
    console.log(`R5 KW4a offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
    pruefe(m.wirksam, 'Fixture: der data-Hintergrund wurde nie wirksam');
    if (m.offenMs === null) pruefe(false, 'Element blieb offen bis zum Ende');
    else pruefe(m.offenMs <= GR_NETZ, `offenMs ${m.offenMs} ueber der Grenze ${GR_NETZ}`);
    pruefe(m.wiederOffen === 0, 'wieder offen nach dem ersten nicht offenen Bild');
  });
  await test('KW4b D9c: Klassenwechsel auf url(data:...) (Treffer)', () => wechsellauf({ name: 'KW4b', f: 'dataWechsel', vorher: 'frei', grenze: GR_SCHNELL, neu: true }));
  await test('KW5 D12: Block mit 500 Kindern eingefuegt, Treffer-Klasse bei Kind 450', () => wechsellauf({ name: 'KW5-450', f: 'gross', extra: { n: '450' }, vorher: 'ruhe', grenze: GR_SCHNELL }));
  await test('KW5 Gegenfall: Treffer-Klasse bei Kind 50 (wie heute)', () => wechsellauf({ name: 'KW5-50', f: 'gross', extra: { n: '50' }, vorher: 'ruhe', grenze: GR_SCHNELL }));
  await test('KW6 D13a: var(--b) im Stylesheet, Wert am Elternelement spaeter auf Treffer', () => wechsellauf({ name: 'KW6', f: 'var', vorher: 'frei', grenze: GR_NETZ, neu: true }));
  await test('KW6b D13b: var(--b) im Inline-Stil', () => wechsellauf({ name: 'KW6b', f: 'varInline', vorher: 'frei', grenze: GR_NETZ }));

  // KW7 W1
  for (const [sub, was, inline] of [['isK', 'image-set (Klasse)', false], ['iswK', '-webkit-image-set (Klasse)', false], ['isI', 'image-set (Inline-Stil)', true], ['iswI', '-webkit-image-set (Inline-Stil)', true]]) {
    await test(`KW7 W1: ${was} mit Treffer endet zensiert oder verdeckt, nie offen als frei`, () =>
      ladenLauf(`KW7-${sub}`, { f: 'bildset', sub }, async () => {
        await endurteil();
        await warte(800);
        const m = await messung();
        console.log(`R5 KW7-${sub} offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} veil=${m.veil} folge=${m.folge.join('>')}`);
        if (inline) pruefe(m.offenBilder === 0, `Inline-Stil ist vorab versteckt: ${m.offenBilder} offene Bilder (Folge ${m.folge.join('>')})`);
        else if (m.offenMs === null) pruefe(false, 'Element blieb offen bis zum Ende');
        else pruefe(m.offenMs <= GR_NETZ, `offenMs ${m.offenMs} ueber der Grenze ${GR_NETZ}`);
        pruefe(!m.folge.includes('frei'), `Urteil frei in der Folge ${m.folge.join('>')}`);
        pruefe(m.wiederOffen === 0, 'wieder offen nach dem ersten nicht offenen Bild');
      }));
  }
  for (const [sub, was] of [['isSK', 'image-set (Klasse)'], ['isSI', 'image-set (Inline-Stil)']]) {
    await test(`KW7 W1: ${was} mit sauberem Bild endet frei`, () =>
      ladenLauf(`KW7-${sub}`, { f: 'bildset', sub }, async () => {
        const ok = await bisWahr(async () => {
          const st = await status();
          return !!st && st.frei >= 1 && st.offen === 0 && st.zensiert === 0 && st.verdeckt === 0;
        }, 20_000);
        pruefe(ok, 'nicht frei gezaehlt (status.frei mindestens 1, nichts zensiert oder verdeckt)');
        await warte(800);
        const m = await messung();
        console.log(`R5 KW7-${sub} veil=${m.veil} folge=${m.folge.join('>')}`);
        pruefe(m.veil === null || m.veil === 'frei', `Endstand ${m.veil}`);
        pruefe(!m.folge.some((w) => ZENSIERT.test(w)), `Folge ${m.folge.join('>')}`);
      }));
  }
  for (const [sub, was] of [['cfK', 'cross-fade (Klasse)'], ['cfI', 'cross-fade (Inline-Stil)']]) {
    await test(`KW7 W1: unbekannte Bildfunktion mit Adresse [${was}] wird verdeckt (verwirft Firefox den Wert: berechnet none, kein Bild, nichts offen, Status da)`, () =>
      ladenLauf(
        `KW7-${sub}`,
        { f: 'bildset', sub },
        async () => {
          await endurteil(/^verdeckt$/, 10_000);
          await warte(800);
          const m = await messung();
          console.log(`R5 KW7-${sub} veil=${m.veil} folge=${m.folge.join('>')}`);
        },
        async () => {
          // Firefox verwirft den Wert: Zustand pruefen statt ueberspringen. Der Status kommt erst, wenn die Erweiterung die Seite gesehen hat, darauf warten.
          const da = await bisWahr(async () => (await status()) !== null, 20_000);
          pruefe(da, 'Status der Erweiterung kam nicht (20 s)');
          await warte(1500);
          const zu = await zustand();
          const m = await messung();
          const st = await status();
          const geladen = await driver.executeScript("return performance.getEntriesByType('resource').filter((r) => /\\/(testbild|synthetisch)\\//.test(r.name)).length");
          console.log(`R5 KW7-${sub} VERWORFEN bg=${zu.bg} offenBilder=${m.offenBilder} geladeneBilder=${geladen} veil=${m.veil} status=${JSON.stringify(st)}`);
          pruefe(/^none$/.test(String(zu.bg)), `berechnetes background-image ist ${zu.bg}, erwartet none`);
          pruefe(m.offenBilder === 0, `offenBilder ${m.offenBilder}, erwartet 0`);
          pruefe(geladen === 0, `es wurde ein Bild geladen (${geladen})`);
          pruefe(!!st && st.offen === 0, 'status.offen ist nicht 0');
        },
      ));
  }

  await test('KW8 W8: Treffer-Hintergrund an html ist nicht offen, html nicht als Ganzes unscharf', async () => {
    await oeffne({ f: 'html' });
    await warte(1500);
    await driver.executeScript('window.K.los()');
    const ok = await bisWahr(async () => (await messung()).offenMs !== null, 15_000);
    pruefe(ok, 'html nicht mehr offen: nie');
    await warte(1500);
    const m = await messung();
    const zu = await zustand();
    const lesbar = await driver.executeScript("const cs = getComputedStyle(document.getElementById('lesbar')); return { filter: cs.filter, deck: cs.opacity };");
    console.log(`R5 KW8 offenMs=${m.offenMs} offenBilder=${m.offenBilder} wiederOffen=${m.wiederOffen} wurzelFilter=${m.wurzelFilter} endzustand-html=${JSON.stringify(zu)} text=${JSON.stringify(lesbar)} folge=${m.folge.join('>')}`);
    pruefe(m.wirksam, 'Fixture: der Hintergrund an html wurde nie wirksam');
    if (m.offenMs === null) pruefe(false, 'html blieb offen bis zum Ende');
    else pruefe(m.offenMs <= GR_NETZ, `offenMs ${m.offenMs} ueber der Grenze ${GR_NETZ}`);
    pruefe(m.wiederOffen === 0, 'wieder offen nach dem ersten nicht offenen Bild');
    pruefe(m.wurzelFilter === 0, `${m.wurzelFilter} Bilder, in denen html oder body einen Filter hatten`);
    pruefe(zu?.htmlFilter === 'none', `berechneter filter an html: ${zu?.htmlFilter}`);
    pruefe(lesbar.filter === 'none', `berechneter filter am Text: ${lesbar.filter}`);
    pruefe(lesbar.deck === '1', `Deckkraft des Textes: ${lesbar.deck}`);
  });

  for (const sub of ['html', 'body']) {
    await test(`KW8${sub === 'html' ? 'b' : 'c'} W8: Klassenwechsel an ${sub}, Zeit bis zum Urteil, kein Filter an html und body`, async () => {
      await wechsellauf({ name: `KW8${sub === 'html' ? 'b' : 'c'}`, f: 'wurzel', extra: { sub }, vorher: 'ruhe', grenze: GR_SCHNELL });
      const m = await messung();
      pruefe(m.wurzelFilter === 0, `${m.wurzelFilter} Bilder, in denen html oder body einen Filter hatten`);
    });
  }
  for (const sub of ['focusin', 'focusout', 'change', 'hashchange']) {
    await test(`F5 Anlass ${sub}: Offen-Zeit hoechstens die Netz-Grenze`, () => wechsellauf({ name: `F5-${sub}`, f: 'anlass', extra: { sub }, vorher: 'frei', grenze: GR_NETZ, neu: true }));
  }
  await test('Punkt 7 Wechsel zwischen zwei data:-Hintergruenden gleicher Laenge: neu bewertet, Endurteil nicht frei', () => wechsellauf({ name: 'D7', f: 'dataGleich', vorher: 'frei', grenze: GR_SCHNELL, neu: true }));
  await test('F2 dauernder Anlass alle 100 ms, dann neues Stylesheet: Offen-Zeit hoechstens 3500 ms', () => wechsellauf({ name: 'F2', f: 'blatt', extra: { sub: 'style', dauer: '1' }, vorher: 'frei', grenze: 3500, neu: true, netz: true }));
  await test('KW3c O3 :hover hin und her: Rueckweg aus dem Zwischenspeicher, kein Bild verdeckt', async () => {
    await oeffne({ f: 'hoverSauber' });
    await warteFrei();
    await driver.actions().move({ x: 1000, y: 650 }).perform();
    await driver.actions().move({ x: 320, y: 180 }).perform();
    await warte(3000);
    const z0 = await zaehler4();
    await driver.executeScript('window.K.armiere()');
    await driver.actions().move({ x: 1000, y: 650 }).perform();
    await warte(1500);
    const z1 = await zaehler4();
    const m = await messung();
    const ausSp = (await zaehl('klasseAusSpeicher'));
    console.log(`R5 KW3c folge=${m.folge.join('>')} klasseAusSpeicher=${ausSp}`);
    pruefe(ausSp !== undefined, 'status.klasseAusSpeicher fehlt im Status');
    pruefe(!m.folge.some((w) => ZENSIERT.test(w)), `ein Bild verdeckt, Folge ${m.folge.join('>')}`);
    void z0; void z1;
  });
  await test('KW14 url(sauber) mit animiertem Verlauf: klasseNeu steigt in 5 s nicht, nie verdeckt', async () => {
    await oeffne({ f: 'anim' });
    await warteFrei();
    const z0 = await zaehler4();
    await driver.executeScript('window.K.armiere()');
    await warte(5000);
    const z1 = await zaehler4();
    const m = await messung();
    const zu = await zustand();
    console.log(`R5 KW14 klasseNeu ${z0.neu} -> ${z1.neu} folge=${m.folge.join('>')} veil=${zu?.veil}`);
    pruefe(z1.neu !== undefined, 'status.klasseNeu fehlt im Status');
    if (z0.neu !== undefined && z1.neu !== undefined) pruefe(z1.neu - z0.neu === 0, `Neubewertungen ${z1.neu - z0.neu}`);
    pruefe(m.folge.length === 0, `data-veil wechselte: ${m.folge.join('>')}`);
    pruefe(zu?.filter === 'none', `Filter am Element ${zu?.filter}`);
  });

  await test('KW9 Treffer-Klasse wieder weg (sauberer Wert): das Element wird wieder frei, ohne Rest', async () => {
    await oeffne({ f: 'elem' });
    await warteFrei();
    await driver.executeScript('window.K.los()');
    await endurteil();
    await warte(500);
    await driver.executeScript('window.K.zurueck()');
    const ok = await bisWahr(async () => {
      const zu = await zustand();
      const st = await status();
      return !!zu && !ZENSIERT.test(zu.veil ?? '') && zu.filter === 'none' && !!st && st.zensiert === 0 && st.verdeckt === 0 && st.frei >= 1;
    }, 10_000);
    pruefe(ok, 'nicht wieder frei ohne Rest (kein data-veil zensiert oder verdeckt, kein Filter, status.frei mindestens 1)');
    await warte(1500);
    const zu = await zustand();
    console.log(`R5 KW9 endzustand=${JSON.stringify(zu)}`);
    pruefe(!ZENSIERT.test(zu?.veil ?? ''), `Rest am Element: data-veil ${zu?.veil}`);
    pruefe(zu?.filter === 'none', `Filter am Element: ${zu?.filter}`);
  });

  // KW11 nur mit 5000 Elementen, beide Anlassarten
  for (const art of ['takt', 'bild']) {
    await test(`KW11 Kosten [5000 Elemente, Anlass ${art === 'takt' ? 'je Sekunde' : 'in jedem Bild'}]: Anteil der Durchgaenge an der Wanduhr hoechstens 6 Prozent`, async () => {
      await oeffne({ f: 'viele', n: '5000' });
      await warte(3000);
      const z0 = await zaehler4();
      const t0 = Date.now();
      await driver.executeScript('window.K.starteAnlass(arguments[0])', art);
      await warte(10_000);
      await driver.executeScript('window.K.stoppeAnlass()');
      await warte(1500);
      const wand = Date.now() - t0;
      const z1 = await zaehler4();
      const dD = z0.durchgaenge === undefined || z1.durchgaenge === undefined ? undefined : z1.durchgaenge - z0.durchgaenge;
      const dMs = z0.ms === undefined || z1.ms === undefined ? undefined : z1.ms - z0.ms;
      const dA = z0.angesehen === undefined || z1.angesehen === undefined ? undefined : z1.angesehen - z0.angesehen;
      const anteil = dMs === undefined ? undefined : dMs / wand;
      console.log(`R5 KW11 n=5000 anlass=${art} klasseDurchgaenge=${dD} klasseDurchgangMs=${dMs?.toFixed(1)} jeDurchgangMs=${dD ? (dMs / dD).toFixed(1) : '?'} klasseAngesehen=${dA} wandMs=${wand} anteil=${anteil === undefined ? '?' : (anteil * 100).toFixed(2) + '%'}`);
      pruefe(dD !== undefined, 'status.klasseDurchgaenge fehlt im Status');
      pruefe(dMs !== undefined, 'status.klasseDurchgangMs fehlt im Status');
      pruefe(dA !== undefined, 'status.klasseAngesehen fehlt im Status');
      if (anteil !== undefined) pruefe(anteil <= 0.06, `Anteil der Rechenzeit der Durchgaenge an der Wanduhr ${(anteil * 100).toFixed(2)} Prozent (${dMs.toFixed(1)} ms von ${wand} ms)`);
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
console.log('firefox: alle Klassen-Wechsel-Tests gruen');
process.exit(0);
