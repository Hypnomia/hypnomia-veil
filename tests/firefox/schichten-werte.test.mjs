// Firefox: Waechter gegen feindliche Seitenregeln auf den Rose-Farbwerten (Nacharbeit Runde 1, B1), Gegenstueck zu tests/chromium/schichten-werte.spec.ts.
// Eine Seite darf mit Regeln auf html oder * die Eigenschaften `--v-f-*` ueberschreiben; sie erben ueber die Shadow-Grenze in die Schichten. Gemessen wird an
// den echten Schichten (Riegel: data-veil-riegel, Spirale: data-veil-spirale-huelle), ohne und mit feindlicher Regel (beide Zahlen in der Meldung), zwei
// Regelformen (`html > div`, `* ... !important`), jede VOR dem Erscheinen der Schicht und NACH dem Erscheinen eingefuegt. Runde 2 (Fund N1): die Seite registriert
// die Namen selbst (`CSS.registerProperty`, `@property`), auch mit fremder Syntax; und am Host der Schichten steht kein Wert der Rose.
// VEIL_FALL=<Teil des Namens>: nur diese Faelle (Pack-Import und Grundzahlen laufen immer).
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { baueDummyPack } from '../../scripts/pack/baue-pack.mjs';
import { mitReitern } from './reiter-hilfe.mjs';
import { ROSE_HELL } from '../../src/oberflaeche/design/werte.ts';

setTimeout(() => {
  console.error('firefox werte: Zeitlimit von 420 s ueberschritten');
  process.exit(1);
}, 420_000).unref();
process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47177);
const basis = `http://127.0.0.1:${port}`;
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();

const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox werte: Paket fehlt: ${path.relative(wurzel, paket)} (zip -b firefox)`);
  process.exit(1);
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0;
let rot = 0;
function pruefe(bedingung, text) {
  if (bedingung) ok++;
  else {
    rot++;
    console.error(`firefox werte: ROT  ${text}`);
  }
}
async function bis(beschreibung, fn, frist = 8000) {
  const t0 = Date.now();
  let letzter;
  while (Date.now() - t0 < frist) {
    letzter = await fn();
    if (letzter) return letzter;
    await warte(40);
  }
  throw new Error(`${beschreibung}: Frist abgelaufen (letzter Wert: ${JSON.stringify(letzter)?.slice(0, 300)})`);
}

let driver;
let server;
let ordner;
let inhaltFenster;

// Alle Farbnamen der Rose aus dem Quelltext der Werte: keine zweite Liste, die altern koennte.
const werteText = readFileSync(path.join(wurzel, 'src/oberflaeche/design/werte.ts'), 'utf8');
const NAMEN = [...(/ROSE_FARBEN_HELL\s*=\s*\{([\s\S]*?)\}\s*as const/.exec(werteText)?.[1] ?? '').matchAll(/'(f-[a-z-]+)'\s*:/g)].map((m) => m[1]);
const HOSTEN = '[data-veil-riegel-host], [data-veil-spirale-host]';
const regel = (form) => {
  const dekl = (wichtig) => NAMEN.map((n) => `--v-${n}: transparent${wichtig ? ' !important' : ''};`).join(' ');
  return form === 'html-div' ? `html > div, ${HOSTEN} { ${dekl(false)} }` : `* { ${dekl(true)} }`;
};
const FORMEN = ['html-div', 'stern'];
const alphaVon = (farbe) => {
  const m = /\/\s*([\d.]+%?)\s*\)/.exec(farbe);
  if (m) return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
  const k = /^rgba\(([^)]*)\)$/.exec(farbe);
  if (k) return parseFloat(k[1].split(',')[3] ?? '1');
  return /^rgb\(/.test(farbe) ? 1 : 0;
};

// ---------- Erweiterungsseiten ----------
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
  await bis('Erweiterungsseite geladen', async () => (await driver.executeScript('return location.protocol + String(document.readyState)')) === 'moz-extension:complete', 10_000);
}
async function schliesse() {
  const alle = await driver.getAllWindowHandles();
  if (alle.length > 1) {
    await driver.close();
    await driver.switchTo().window(inhaltFenster);
  }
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
async function ausErweiterung(code, ...args) {
  await oeffne('options.html');
  try {
    const r = await imSeitenkontext(code, ...args);
    if (r && typeof r === 'object' && r.fehlerText) throw new Error(`Erweiterungsseite: ${r.fehlerText}`);
    return r;
  } finally {
    await schliesse();
  }
}
const einstellungenAendern = (teil) =>
  ausErweiterung(`const alt = (await api.storage.local.get('einstellungen')).einstellungen || {}; await api.storage.local.set({ einstellungen: { ...alt, ...args[0] } }); return true;`, teil);

// ---------- Inhaltsseite ----------
const testBefehl = (d) => driver.executeScript("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify(d));
const stilEinfuegen = (css) =>
  driver.executeScript("const e = document.createElement('style'); e.setAttribute('data-feind', '1'); e.textContent = arguments[0]; document.head.appendChild(e);", css);
const riegelAbbild = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-riegel')")) ?? 'null');
const riegelBis = (beschr, pred, frist) =>
  bis(beschr, async () => {
    const a = await riegelAbbild();
    return a && pred(a) ? a : null;
  }, frist);
async function frischeSeite(url) {
  await driver.get(url);
  await bis('Content-Script', () => driver.executeScript("return document.documentElement.hasAttribute('data-veil-status')"), 15_000);
}

const stilAnwender = (form) => () => stilEinfuegen(regel(form));
async function messeRiegel(form, wann) {
  await frischeSeite(`${basis}/quiz-tasten.html`);
  if (form && wann === 'vorher') await form();
  await testBefehl({ riegel: { oeffne: { frage: 'test-w1' } } });
  let a = await riegelBis('Riegel offen', (x) => x.offen && x.zustand === 'frage' && !!x.huelle);
  if (form && wann === 'nachher') {
    const nr = a.messNr;
    await form();
    await testBefehl({ riegel: { abbild: true } });
    a = await riegelBis('neues Abbild', (x) => x.messNr > nr && x.zustand === 'frage');
  }
  return a;
}

const spiraleHuelle = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-spirale-huelle')")) ?? 'null');
let nr = 500;
async function sendeZustand(zustand) {
  const n = ++nr;
  await driver.executeScript(`document.dispatchEvent(new CustomEvent('veil-test', { detail: JSON.stringify({ spirale: { zustand: arguments[0], nr: arguments[1] } }) }))`, zustand, n);
  const t0 = Date.now();
  while (Date.now() - t0 < 10_000) {
    const a = await driver.executeScript(`return document.documentElement.getAttribute('data-veil-spirale-antwort')`);
    if (a && JSON.parse(a).nr === n) return JSON.parse(a).antwort ?? {};
    await warte(10);
  }
  throw new Error('keine Antwort des Hintergrunds');
}
let letzteLesung = null;
async function messeSpirale(form, wann, lies) {
  await einstellungenAendern({ kontrolle: { werbung: false, blitz: 'aus', leerlauf: true, leerlaufMinuten: 2 } });
  await driver.get(`${basis}/spirale.html`);
  await bis('Testspur da', () => driver.executeScript(`return document.documentElement.hasAttribute('data-veil-spirale')`), 15_000);
  await driver.actions({ async: true }).move({ x: 150, y: 130, origin: 'viewport' }).perform();
  await warte(300);
  if (form && wann === 'vorher') await form();
  const antwort = await sendeZustand('idle');
  pruefe(antwort.gesendet === true, 'Spirale wurde angefordert');
  await bis('Huelle geschrieben', async () => (await spiraleHuelle())?.farbe, 15_000);
  if (form && wann === 'nachher') {
    await form();
    await warte(500); // die Spirale schreibt die Huelle in jedem Bild neu
  }
  const h = await spiraleHuelle();
  if (lies) letzteLesung = await lies();
  await sendeZustand('active');
  await warte(400);
  return h;
}

let code = 0;
let fallLauf = 0;
async function fall(name, fn, immer = false) {
  if (!immer && process.env.VEIL_FALL && !process.env.VEIL_FALL.split('|').some((n) => name.includes(n))) return;
  const t0 = Date.now();
  try {
    await fn();
    console.log(`firefox werte: ok   ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    rot++;
    console.error(`firefox werte: ROT  ${name}: ${fehler?.message ?? fehler}`);
  }
  fallLauf++;
}

try {
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-ff-werte-'));
  const packPfad = path.join(ordner, 'dummy.miapack');
  await writeFile(packPfad, (await baueDummyPack()).bytes);

  server = await starteFixtureServer(port);
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 60_000 });
  await driver.execute(new Command('install addon').setParameter('path', paket).setParameter('temporary', true));
  inhaltFenster = (await driver.getAllWindowHandles())[0];
  console.log(`firefox werte: Version ${(await driver.getCapabilities()).get('browserVersion')}, ${NAMEN.length} Farbnamen`);

  pruefe(NAMEN.length >= 20, `Farbnamen aus werte.ts (${NAMEN.length})`);

  await fall('Pack importieren', async () => {
    await oeffne('options.html');
    await driver.findElement(By.css('#datei')).sendKeys(packPfad);
    await bis('Lizenz', () => driver.findElement(By.css('#lizenz-block')).isDisplayed());
    await driver.findElement(By.css('#annehmen')).click();
    await bis('Pack-Titel', async () => (await driver.findElement(By.css('#pack-titel')).getText()).includes('Dummy pack'));
    await imSeitenkontext(`await api.storage.local.set({ quizWarnungGesehen: true, spiraleWarnungGesehen: true }); return true;`);
    await schliesse();
  }, true);

  let basisRiegel = null;
  await fall('Riegel ohne feindliche Regel: Huelle deckt (Grundzahl)', async () => {
    basisRiegel = await messeRiegel(null, 'vorher');
    pruefe(alphaVon(basisRiegel.huelleFarbe) >= 0.9, `Huelle ${basisRiegel.huelleFarbe}`);
    pruefe(basisRiegel.huelleDeckkraft === 1, `Deckkraft ${basisRiegel.huelleDeckkraft}`);
  }, true);

  for (const form of FORMEN) {
    for (const wann of ['vorher', 'nachher']) {
      await fall(`Riegel: feindliche Regel ${form} ${wann}`, async () => {
        const a = await messeRiegel(stilAnwender(form), wann);
        const zahlen = `ohne Regel ${basisRiegel?.huelleFarbe}, mit Regel ${a.huelleFarbe}; Karte ohne ${basisRiegel?.kartenFarbe}, mit ${a.kartenFarbe}`;
        pruefe(alphaVon(a.huelleFarbe) >= 0.9, `Riegel ${form} ${wann}: Huelle verdeckt nicht mehr: ${zahlen}`);
        pruefe(a.huelleFarbe === basisRiegel?.huelleFarbe, `Riegel ${form} ${wann}: Huellenfarbe weicht ab: ${zahlen}`);
        pruefe(a.kartenFarbe === basisRiegel?.kartenFarbe, `Riegel ${form} ${wann}: Kartenfarbe weicht ab: ${zahlen}`);
        pruefe(a.huelleDeckkraft === 1, `Riegel ${form} ${wann}: Deckkraft ${a.huelleDeckkraft} ${JSON.stringify(a.huelleKette)}`);
        pruefe(a.huelleKette.every((k) => k.visibility === 'visible' && k.display !== 'none'), `Riegel ${form} ${wann}: Sichtbarkeit ${JSON.stringify(a.huelleKette)}`);
        const t = a.huelleTreffer;
        pruefe([t.obenLinks, t.obenRechts, t.untenLinks, t.untenRechts].every((v) => v === 'huelle'), `Riegel ${form} ${wann}: Ecken in der Wurzel ${JSON.stringify(t)}`);
      });
    }
  }

  let basisSpirale = null;
  await fall('Spirale ohne feindliche Regel: Huelle deckt mit Alpha 1 (Grundzahl)', async () => {
    basisSpirale = await messeSpirale(null, 'vorher');
    pruefe(alphaVon(basisSpirale.farbe) === 1, `Spirale-Huelle ${basisSpirale.farbe}`);
  }, true);

  for (const form of FORMEN) {
    for (const wann of ['vorher', 'nachher']) {
      await fall(`Spirale: feindliche Regel ${form} ${wann}`, async () => {
        const h = await messeSpirale(stilAnwender(form), wann);
        const zahlen = `ohne Regel ${basisSpirale?.farbe}, mit Regel ${h.farbe}`;
        pruefe(alphaVon(h.farbe) === 1, `Spirale ${form} ${wann}: deckt nicht mehr: ${zahlen}`);
        pruefe(h.farbe === basisSpirale?.farbe, `Spirale ${form} ${wann}: Farbe weicht ab: ${zahlen}`);
        pruefe(h.sichtbar === 'visible' && h.anzeige !== 'none', `Spirale ${form} ${wann}: Sichtbarkeit ${h.sichtbar} ${h.anzeige}`);
      });
    }
  }

  // ---------- Runde 2: Seite registriert die Namen der Rose (Fund N1) ----------
  const ALLE_NAMEN = Object.keys(ROSE_HELL);
  const DREI = ['f-grund', 'f-flaeche', 'f-schleier-schwarz'];
  pruefe(ALLE_NAMEN.length >= 60 && DREI.every((n) => ALLE_NAMEN.includes(n)), `Schluessel von ROSE_HELL (${ALLE_NAMEN.length})`);
  // Setzt den Angriff und prueft zuerst, dass er wirklich gesetzt ist (sonst Fehler, nie still gruen).
  const angriffAnwender = (art, namen) => async () => {
    const r = await driver.executeScript(
      `const art = arguments[0], namen = arguments[1];
       const vorher = getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund');
       const fehler = [];
       if (art === 'at-property') {
         const e = document.createElement('style'); e.setAttribute('data-feind', '1');
         e.textContent = namen.map((n) => '@property --v-' + n + " { syntax: '<color>'; inherits: false; initial-value: transparent; }").join('\\n');
         document.head.appendChild(e);
       } else {
         if (typeof CSS.registerProperty !== 'function') return { vorher, nachher: '', fehler: ['CSS.registerProperty fehlt'] };
         for (const n of namen) {
           try { CSS.registerProperty(art === 'stern' ? { name: '--v-' + n, syntax: '*', inherits: false, initialValue: 'transparent' } : { name: '--v-' + n, syntax: '<length>', inherits: false, initialValue: '0px' }); }
           catch (e) { fehler.push(n + ': ' + String(e)); }
         }
       }
       return { vorher, nachher: getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund'), fehler };`,
      art,
      namen,
    );
    if (r.fehler.length) throw new Error(`Angriff ${art} nicht gesetzt: ${r.fehler.slice(0, 3).join('; ')}`);
    if (r.vorher !== '') throw new Error(`vor dem Angriff hat die Seite einen Wert: ${r.vorher}`);
    if (r.nachher === '') throw new Error(`Angriff ${art} nicht gesetzt: die Seite liefert keinen Wert fuer --v-f-grund`);
  };
  const pruefeRiegelFest = (a, titel) => {
    const zahlen = `ohne Angriff ${basisRiegel?.huelleFarbe}, mit Angriff ${a.huelleFarbe}; Karte ohne ${basisRiegel?.kartenFarbe}, mit ${a.kartenFarbe}`;
    pruefe(alphaVon(a.huelleFarbe) >= 0.9, `${titel}: Huelle verdeckt nicht mehr: ${zahlen}`);
    pruefe(a.huelleFarbe === basisRiegel?.huelleFarbe, `${titel}: Huellenfarbe weicht ab: ${zahlen}`);
    pruefe(a.kartenFarbe === basisRiegel?.kartenFarbe, `${titel}: Kartenfarbe weicht ab: ${zahlen}`);
    pruefe(a.huelleDeckkraft === 1, `${titel}: Deckkraft ${a.huelleDeckkraft} ${JSON.stringify(a.huelleKette)}`);
    pruefe(a.huelleKette.every((k) => k.visibility === 'visible' && k.display !== 'none'), `${titel}: Sichtbarkeit ${JSON.stringify(a.huelleKette)}`);
    const t = a.huelleTreffer;
    pruefe([t.obenLinks, t.obenRechts, t.untenLinks, t.untenRechts].every((v) => v === 'huelle'), `${titel}: Ecken in der Wurzel ${JSON.stringify(t)}`);
  };
  const pruefeSpiraleFest = (h, titel) => {
    const zahlen = `ohne Angriff ${basisSpirale?.farbe}, mit Angriff ${h.farbe}`;
    pruefe(alphaVon(h.farbe) === 1, `${titel}: Spirale deckt nicht mehr: ${zahlen}`);
    pruefe(h.farbe === basisSpirale?.farbe, `${titel}: Spirale-Farbe weicht ab: ${zahlen}`);
    pruefe(h.sichtbar === 'visible' && h.anzeige !== 'none', `${titel}: Sichtbarkeit ${h.sichtbar} ${h.anzeige}`);
  };
  const ANGRIFFE = [
    ['registriert alle Namen (Syntax *, erbt nicht)', 'stern', ALLE_NAMEN],
    ['registriert mit fremder Syntax (<length>)', 'laenge', ALLE_NAMEN],
    ['@property-Regel (<color>, erbt nicht)', 'at-property', DREI],
  ];
  for (const [titel, art, namen] of ANGRIFFE) {
    for (const wann of ['vorher', 'nachher']) {
      await fall(`Riegel: Seite ${titel} ${wann}`, async () => pruefeRiegelFest(await messeRiegel(angriffAnwender(art, namen), wann), `Riegel ${art} ${wann}`));
      await fall(`Spirale: Seite ${titel} ${wann}`, async () => pruefeSpiraleFest(await messeSpirale(angriffAnwender(art, namen), wann), `Spirale ${art} ${wann}`));
    }
  }

  // ---------- Runde 2: am Host steht kein Wert der Rose ----------
  const hostLesen = (selektor) =>
    driver.executeScript(
      `const host = document.querySelector(arguments[0]);
       if (!host) return { fehlt: true };
       const st = getComputedStyle(host);
       const LEBENSZEICHEN = '--veil-lebt'; /* Lebenszeichen der Manifest-CSS am html-Element, erbt jeder Host; kein Wert der Rose */
       const nichtLeer = arguments[1].filter((n) => st.getPropertyValue('--v-' + n) !== '');
       const ausZaehlung = [];
       for (let i = 0; i < st.length; i++) if (st.item(i).startsWith('--v') && st.item(i) !== LEBENSZEICHEN) ausZaehlung.push(st.item(i));
       const karte = host.computedStyleMap ? host.computedStyleMap() : null;
       const ausKarte = karte ? Array.from(karte, (e) => e[0]).filter((k) => k.startsWith('--v') && k !== LEBENSZEICHEN) : [];
       return { fehlt: false, nichtLeer, ausZaehlung, ausKarte, hatKarte: !!karte };`,
      selektor,
      ALLE_NAMEN,
    );
  const hostBefund = (b, titel) => {
    pruefe(b && b.fehlt === false, `${titel}: Host da`);
    if (!b || b.fehlt) return;
    pruefe(b.nichtLeer.length === 0, `${titel}: Namen der Rose am Host (leer erwartet): ${b.nichtLeer.slice(0, 5)}`);
    pruefe(b.ausZaehlung.length === 0, `${titel}: Durchzaehlen von getComputedStyle(host): ${b.ausZaehlung.slice(0, 5)}`);
    // computedStyleMap fehlt in Firefox 128: dann zaehlt nur das Durchzaehlen oben (als Befund im Bericht vermerkt, kein Ueberspringen)
    if (b.hatKarte) pruefe(b.ausKarte.length === 0, `${titel}: computedStyleMap des Hosts: ${b.ausKarte.slice(0, 5)}`);
    else console.log(`firefox werte: Befund: computedStyleMap fehlt (${titel}), geprueft ueber getComputedStyle`);
  };
  await fall('Riegel: am Host steht kein Wert der Rose', async () => {
    await frischeSeite(`${basis}/quiz-tasten.html`);
    await testBefehl({ riegel: { oeffne: { frage: 'test-w1' } } });
    await riegelBis('Riegel offen', (x) => x.offen && x.zustand === 'frage' && !!x.huelle);
    hostBefund(await hostLesen('[data-veil-riegel-host]'), 'Riegel-Host');
  });
  await fall('Spirale: am Host steht kein Wert der Rose', async () => {
    await messeSpirale(null, 'vorher', () => hostLesen('[data-veil-spirale-host]'));
    hostBefund(letzteLesung, 'Spirale-Host');
  });

  console.log(`firefox werte: ${ok} Pruefungen gruen, ${rot} rot`);
  if (rot > 0) code = 1;
} catch (fehler) {
  console.error('firefox werte: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  if (server) server.close();
  if (ordner) await rm(ordner, { recursive: true, force: true });
}
process.exit(code);
