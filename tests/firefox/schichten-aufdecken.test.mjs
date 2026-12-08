// Firefox-Test: Aufdecken in zwei Schritten (Vertrag F1), Gegenstueck zu tests/chromium/schichten-aufdecken.spec.ts ueber geckodriver/WebDriver (stumm).
// Draufzeigen, Tastatur, unechte Ereignisse und Host-Wache laufen mit echten Mauszeigeraktionen. Die Tipp-Faelle laufen mit WebDriver-Zeigeraktionen der Art
// `touch`, aber nur, wenn Firefox am Rechner daraus echte Zeigerereignisse mit pointerType touch macht (Fall `Beruehrung moeglich?`); sonst werden sie NICHT mit
// unechten Ereignissen nachgebaut und der Test sagt es laut (dann bleibt Firefox fuer Android im Emulator die Abnahme).
// Knoepfe, Riegel und das Feld `zeigt` liest der Test aus dem Abbild data-veil-freilegen und data-veil-riegel (die Shadow Roots bleiben geschlossen).
import { Builder, By, Key } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { Command, Name } from 'selenium-webdriver/lib/command.js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { baueDummyPack } from '../../scripts/pack/baue-pack.mjs';
import { DUMMY_QUIZ, DUMMY_TEXTE } from '../../scripts/pack/dummy-inhalte.mjs';
import { mitReitern, oeffneReiter, oeffneReiterFuer } from './reiter-hilfe.mjs';

const FRAGEN = DUMMY_QUIZ.fragen.filter((q) => q.art === 'wissen' || q.art === 'allgemein');

setTimeout(() => {
  console.error('firefox aufdecken: Zeitlimit von 300 s ueberschritten');
  process.exit(1);
}, 300_000).unref();
process.env.SE_AVOID_STATS = 'true';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const ausgabe = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output');
const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47174);
const basis = `http://127.0.0.1:${port}`;
const SEITE = `${basis}/freilegen.html`;
const SCHARF_MS = 500;
const ZEIGE_MS = 4000;
const FREILEGEN_MS = 3000;
const GECKO_ID = 'veil@hypnomia';
const uuid = randomUUID();
const paketJson = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const paket = path.join(ausgabe, `${paketJson.name}-${paketJson.version}-firefox.zip`);
if (!existsSync(paket)) {
  console.error(`firefox aufdecken: Paket fehlt: ${path.relative(wurzel, paket)} (zip -b firefox)`);
  process.exit(1);
}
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
    console.error(`firefox aufdecken: ROT  ${text}`);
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
let packPfad;
let inhaltFenster;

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
  // Die Seite muss wirklich geladen sein (sonst ist `browser` noch nicht da)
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
// Fuehrt Code in einer Erweiterungsseite aus und kehrt zum Inhalts-Tab zurueck.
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
const speicherLesen = (k) => ausErweiterung(`const a = await api.storage.local.get(args[0]); return a[args[0]] ?? null;`, k);
// teil: oberste Felder; `quiz` wird mit dem alten Wert verschmolzen.
const einstellungenMerge = (teil) =>
  ausErweiterung(
    `const alt = (await api.storage.local.get('einstellungen')).einstellungen || {}; const neu = { ...alt, ...args[0] };
     if (args[0].quiz) neu.quiz = { ...(alt.quiz || {}), ...args[0].quiz };
     await api.storage.local.set({ einstellungen: neu }); return true;`,
    teil,
  );

// ---------- Inhaltsseite ----------
const riegel = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-riegel')")) ?? 'null');
const knoepfe = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-freilegen')")) ?? '{"knoepfe":[]}').knoepfe;
const meldung = () => driver.executeScript("return document.documentElement.getAttribute('data-veil-freilegen-meldung')");
const veil = (id) => driver.executeScript("const e = document.getElementById(arguments[0]); return e ? e.getAttribute('data-veil') : null", id);
const seiteAus = () => driver.executeScript("return document.documentElement.getAttribute('data-veil-seite')");
const srcVon = (id) => driver.executeScript("return document.getElementById(arguments[0]).getAttribute('src')", id);

async function frischeSeite(url = SEITE) {
  await driver.get(url);
  await bis('Content-Script', () => driver.executeScript("return document.documentElement.hasAttribute('data-veil-status')"), 15_000);
}
async function klickeAuf(r) {
  // F1: der Knopf ist erst nach einer Zeigerbewegung treffbar. WebDriver bewegt den Zeiger nicht, wenn er schon an der Zielstelle steht (zum Beispiel nach
  // einem frueheren Klick an derselben Stelle auf einer neu geladenen Seite): darum erst 3 px daneben, dann auf die Mitte.
  const x = Math.round(r.x + r.w / 2);
  const y = Math.round(r.y + r.h / 2);
  await driver.actions({ async: true }).move({ x: x - 3, y, origin: 'viewport' }).move({ x, y, origin: 'viewport' }).click().perform();
}
async function warteZensiert(ids = ['a', 'hg']) {
  for (const id of ids) await bis(`${id} zensiert`, async () => (await veil(id)) === 'zensiert', 60_000);
}
const knopfFuer = async (id) => (await knoepfe()).find((k) => k.id === id);
const knopfBis = (id) => bis(`Knopf ${id}`, () => knopfFuer(id), 10_000);

async function importierePack() {
    await oeffne('options.html');
    await driver.findElement(By.css('#datei')).sendKeys(packPfad);
    await bis('Lizenz', () => driver.findElement(By.css('#lizenz-block')).isDisplayed());
    await driver.findElement(By.css('#annehmen')).click();
    await bis('Pack-Titel', async () => (await driver.findElement(By.css('#pack-titel')).getText()).includes('Dummy pack'));
    await imSeitenkontext(`await api.storage.local.set({ quizWarnungGesehen: true }); return true;`);
    await schliesse();
}
let code = 0;
async function fall(name, fn) {
  if (process.env.VEIL_FALL && !process.env.VEIL_FALL.split('|').some((n) => name.includes(n)) && !name.startsWith('Pack importieren')) return;
  const t0 = Date.now();
  try {
    await fn();
    console.log(`firefox aufdecken: ok   ${name} (${Date.now() - t0} ms)`);
  } catch (fehler) {
    rot++;
    console.error(`firefox aufdecken: ROT  ${name}: ${fehler?.message ?? fehler}`);
  }
}

const zeigt = async () => JSON.parse((await driver.executeScript("return document.documentElement.getAttribute('data-veil-freilegen')")) ?? '{}').zeigt ?? null;
const flaeche = (id) =>
  driver.executeScript("const b = document.getElementById(arguments[0]).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height };", id);
const mitte = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const treffer = (x, y) =>
  driver.executeScript(
    `const e = document.elementFromPoint(arguments[0], arguments[1]);
     if (!e) return 'nichts'; if (e.id) return e.id; return e.parentElement === document.documentElement ? 'host' : e.tagName;`,
    x,
    y,
  );
const AUSSEN = { x: 900, y: 600 };
const zeigeraktion = (x, y) => driver.actions({ async: true }).move({ x: Math.round(x), y: Math.round(y), origin: 'viewport' }).perform();
const bereit = async () => {
  await warteZensiert();
  await bis('2 Knoepfe', async () => (await knoepfe()).length === 2, 10_000);
};
// Eine Beruehrung mit einem Finger (WebDriver-Aktion, pointerType touch): hinbewegen, aufsetzen, abheben.
const beruehre = (schritte) =>
  driver.execute(new Command(Name.ACTIONS).setParameter('actions', [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: schritte }]));
const tippe = (p) =>
  beruehre([
    { type: 'pointerMove', duration: 0, x: Math.round(p.x), y: Math.round(p.y), origin: 'viewport' },
    { type: 'pointerDown', button: 0 },
    { type: 'pointerUp', button: 0 },
  ]);
// Wartet, bis `zeigt` die Pruefung besteht, und gibt den Wert von `zeigt` zurueck (auch null).
const bisZeigt = async (beschreibung, pruefung, frist = 4000) =>
  (
    await bis(
      beschreibung,
      async () => {
        const v = await zeigt();
        return pruefung(v) ? { v } : null;
      },
      frist,
    )
  ).v;

let beruehrungOk = false;

try {
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-ff-aufdecken-'));
  const bau = await baueDummyPack({ quiz: { version: 1, fragen: FRAGEN } });
  packPfad = path.join(ordner, 'dummy.miapack');
  await writeFile(packPfad, bau.bytes);
  if (!existsSync(path.join(wurzel, '..', '05 Testbilder', 'nsfw', 'IMG_0260.jpg')) && process.env.VEIL_OHNE_TESTBILDER !== '1') {
    throw new Error('Aufdecken-Test braucht ../05 Testbilder/nsfw/IMG_0260.jpg');
  }

  server = await starteFixtureServer(port);
  const optionen = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  optionen.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: uuid }));
  const dienst = treiberDienst('--allow-system-access');
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(optionen).setFirefoxService(dienst).build();
  mitReitern(driver);
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 60_000 });
  await installiere(driver, paket);
  inhaltFenster = (await driver.getAllWindowHandles())[0];
  console.log(`firefox aufdecken: Version ${(await driver.getCapabilities()).get('browserVersion')}`);

  await fall('Pack importieren, Quiz ohne Verweigern', async () => {
    await importierePack();
    await einstellungenMerge({ pause: false, quiz: { verweigern: 0, freilegenMs: 3000 } });
  });

  await fall('1 Ruhe: nichts gezeigt, zwei Knoepfe, nicht treffbar', async () => {
    await frischeSeite();
    await bereit();
    await zeigeraktion(AUSSEN.x, AUSSEN.y);
    await warte(300);
    pruefe((await zeigt()) === null, 'Ruhe: zeigt ist null');
    const k = await knoepfe();
    pruefe(JSON.stringify(k.map((x) => x.id).sort()) === JSON.stringify(['a', 'hg']), 'Ruhe: Knoepfe a und hg');
    for (const x of k) pruefe((await treffer(x.x + x.w / 2, x.y + x.h / 2)) === x.id, `Ruhe: an der Mitte von ${x.id} liegt das Bild`);
  });

  await fall('2 Draufzeigen: Wort am Knopf unter dem Zeiger, wechselt, geht weg', async () => {
    await frischeSeite();
    await bereit();
    const ra = await flaeche('a');
    const rh = await flaeche('hg');
    const ka = await knopfBis('a');
    await zeigeraktion(ra.x + 12, ra.y + 12);
    const z = await bisZeigt('Wort an a', (v) => v && v.id === 'a' && v.art === 'wort' && !v.scharf);
    pruefe(z.x === ka.x && z.y === ka.y && z.w === ka.w && z.h === ka.h, 'Wort sitzt am Knopf-Rechteck');
    pruefe((await treffer(ka.x + ka.w / 2, ka.y + ka.h / 2)) === 'host', 'mit Wort ist der Knopf treffbar');
    await zeigeraktion(rh.x + 12, rh.y + 12);
    await bisZeigt('Wort an hg', (v) => v && v.id === 'hg' && v.art === 'wort');
    await zeigeraktion(AUSSEN.x, AUSSEN.y);
    await bisZeigt('weg', (v) => v === null);
    pruefe((await treffer(ka.x + ka.w / 2, ka.y + ka.h / 2)) === 'a', 'ohne Wort liegt an der Knopfmitte wieder das Bild');
  });

  await fall('3 Klick auf das Wort oeffnet nur den Riegel, Flaeche bleibt zensiert', async () => {
    await frischeSeite();
    await bereit();
    const ra = await flaeche('a');
    await zeigeraktion(ra.x + 12, ra.y + 12);
    const z = await bisZeigt('Wort an a', (v) => v && v.id === 'a' && v.art === 'wort');
    await klickeAuf(z);
    await bis('Riegel', async () => (await riegel())?.zustand === 'frage', 15_000);
    pruefe((await veil('a')) === 'zensiert', 'beim offenen Riegel zensiert');
    await warte(500);
    pruefe((await veil('a')) === 'zensiert', 'weiter zensiert, bis das Quiz geloest ist');
    pruefe((await zeigt()) === null, 'bei offenem Riegel zeigt kein Knopf etwas');
  });

  await fall('4 Tastatur: Tab erreicht den Knopf im Host, Enter oeffnet den Riegel', async () => {
    await frischeSeite();
    await bereit();
    await zeigeraktion(AUSSEN.x, AUSSEN.y);
    let imHost = false;
    for (let i = 0; i < 12 && !imHost; i++) {
      await driver.actions({ async: true }).sendKeys(Key.TAB).perform();
      imHost = await driver.executeScript(
        "const e = document.activeElement; return !!e && e !== document.body && e.parentElement === document.documentElement && e.tagName === 'DIV'",
      );
    }
    pruefe(imHost, 'Tab: Fokus liegt im Host');
    pruefe((await zeigt()) === null, 'Fokus aendert `zeigt` nicht');
    await driver.actions({ async: true }).sendKeys(Key.ENTER).perform();
    await bis('Riegel per Enter', async () => (await riegel())?.zustand === 'frage', 15_000);
    pruefe((await veil('a')) === 'zensiert', 'Enter: Flaeche bleibt zensiert');
  });

  await fall('11 Unechte Ereignisse der Seite zeigen nichts', async () => {
    await frischeSeite();
    await bereit();
    const m = mitte(await flaeche('a'));
    await driver.executeScript(
      `const x = arguments[0], y = arguments[1]; const bild = document.getElementById('a');
       const opt = (pointerType) => ({ bubbles: true, composed: true, cancelable: true, pointerType, pointerId: 77, isPrimary: true, clientX: x, clientY: y });
       for (const t of ['pointerover', 'pointerenter', 'pointermove']) bild.dispatchEvent(new PointerEvent(t, opt('mouse')));
       bild.dispatchEvent(new PointerEvent('pointerdown', opt('touch')));
       bild.dispatchEvent(new PointerEvent('pointerup', opt('touch')));
       for (const t of ['pointermove', 'pointerdown', 'pointerup']) window.dispatchEvent(new PointerEvent(t, opt('mouse')));`,
      m.x,
      m.y,
    );
    await warte(700);
    pruefe((await zeigt()) === null, 'unechte Ereignisse: zeigt bleibt null');
    pruefe((await riegel()) === null, 'unechte Ereignisse: kein Riegel');
  });

  await fall('12 Kein button im offenen DOM, Host ohne offene Wurzel', async () => {
    await frischeSeite();
    await bereit();
    const ra = await flaeche('a');
    await zeigeraktion(ra.x + 12, ra.y + 12);
    const z = await bisZeigt('Wort an a', (v) => v && v.id === 'a' && v.art === 'wort');
    pruefe((await driver.executeScript('return document.querySelectorAll("button").length')) === 0, 'keine Knoepfe im offenen DOM');
    const host = await driver.executeScript(
      "const e = document.elementFromPoint(arguments[0], arguments[1]); return { eltern: e.parentElement === document.documentElement, offen: e.shadowRoot !== null, kinder: e.childElementCount }",
      z.x + z.w / 2,
      z.y + z.h / 2,
    );
    pruefe(host.eltern === true && host.offen === false && host.kinder === 0, `Host zu: ${JSON.stringify(host)}`);
  });

  await fall('13 Klick gleich nach der Bewegung (ohne Warten auf `zeigt`) oeffnet den Riegel', async () => {
    // Wie die Klicks der bestehenden Tests: eine Aktionskette Bewegung und Klick auf die Mitte des Abbild-Rechtecks, auf einer frischen Seite.
    await frischeSeite();
    await bereit();
    await zeigeraktion(AUSSEN.x, AUSSEN.y);
    await klickeAuf(await knopfBis('a'));
    await bis('Riegel', async () => (await riegel())?.zustand === 'frage', 15_000);
    pruefe((await veil('a')) === 'zensiert', 'zensiert, bis das Quiz geloest ist');
  });

  await fall('14 Zweiter Klick an derselben Stelle nach dem Neuladen oeffnet den Riegel (klickeAuf bewegt erst daneben)', async () => {
    await frischeSeite();
    await bereit();
    await klickeAuf(await knopfBis('a'));
    await bis('Riegel', async () => (await riegel())?.zustand === 'frage', 15_000);
    await frischeSeite(); // dieselbe Seite neu, der Zeiger steht noch an der Knopfmitte
    await bereit();
    await klickeAuf(await knopfBis('a'));
    await bis('Riegel nach Neuladen', async () => (await riegel())?.zustand === 'frage', 15_000);
  });

  await fall('14a Klick ohne vorherige Bewegung oeffnet nichts, nach einer Bewegung oeffnet er den Riegel', async () => {
    await frischeSeite();
    await bereit();
    const ka = await knopfBis('a');
    await klickeAuf(ka);
    await bis('Riegel', async () => (await riegel())?.zustand === 'frage', 15_000);
    await frischeSeite(); // der Zeiger steht noch an der Knopfmitte und bewegt sich nicht
    await bereit();
    await knopfBis('a');
    await driver.actions({ async: true }).click().perform(); // Klick ohne Bewegung: kein Zeigerereignis, kein Wort, der Klick trifft das Bild
    await warte(1500);
    pruefe((await riegel()) === null, 'Klick ohne Bewegung: kein Riegel');
    pruefe((await veil('a')) === 'zensiert', 'Klick ohne Bewegung: zensiert');
    await klickeAuf(await knopfBis('a'));
    await bis('Riegel nach Bewegung', async () => (await riegel())?.zustand === 'frage', 15_000);
  });

  await fall('Beruehrung moeglich? (Sonde: echte Zeigerereignisse pointerType touch)', async () => {
    await frischeSeite();
    await bereit();
    await driver.executeScript(
      `window.__tp = []; for (const t of ['pointerdown', 'pointerup']) document.getElementById('a').addEventListener(t, (e) => window.__tp.push(t + ':' + e.pointerType + ':' + e.isTrusted + ':' + e.isPrimary));`,
    );
    const m = mitte(await flaeche('a'));
    try {
      await tippe(m);
    } catch (f) {
      console.log(`firefox aufdecken: Beruehrungsaktion abgelehnt: ${String(f?.message ?? f).slice(0, 200)}`);
    }
    await warte(500);
    const log = await driver.executeScript('return window.__tp');
    beruehrungOk = log.includes('pointerdown:touch:true:true') && log.includes('pointerup:touch:true:true');
    console.log(`firefox aufdecken: Beruehrung ${beruehrungOk ? 'moeglich' : 'NICHT moeglich (Tipp-Faelle 5 bis 10 entfallen, Abnahme im Emulator)'}: ${JSON.stringify(log)}`);
  });

  if (beruehrungOk) {
    await fall('5 Erster Tipp zeigt nur das Zeichen, kein Riegel, Flaeche zensiert', async () => {
      await frischeSeite();
      await bereit();
      const m = mitte(await flaeche('a'));
      // Zustand und Treffer in EINEM Skript lesen; war das Zeichen schon scharf, daneben tippen (loescht es) und neu tippen. Muss mindestens einmal greifen.
      let geprueft = 0;
      for (let versuch = 0; versuch < 6 && geprueft === 0; versuch++) {
        await tippe(m);
        await bisZeigt('Zeichen', (v) => v && v.id === 'a' && v.art === 'zeichen');
        const m1 = await driver.executeScript(
          `const z = JSON.parse(document.documentElement.getAttribute('data-veil-freilegen') || '{}').zeigt;
           if (!z || z.art !== 'zeichen') return null;
           const e = document.elementFromPoint(z.x + z.w / 2, z.y + z.h / 2);
           return { scharf: z.scharf, w: z.w, h: z.h, treffer: !e ? 'nichts' : e.id ? e.id : e.parentElement === document.documentElement ? 'host' : e.tagName };`,
        );
        if (m1 && !m1.scharf) {
          pruefe(m1.w === 48 && m1.h === 48, `Zeichen 48 im Quadrat: ${JSON.stringify(m1)}`);
          pruefe(m1.treffer === 'a', `unscharfes Zeichen ist nicht treffbar: ${m1.treffer}`);
          geprueft++;
        } else {
          await tippe(AUSSEN);
          await bisZeigt('weg', (v) => v === null, 3000);
        }
      }
      pruefe(geprueft > 0, 'Treffer-Pruefung am unscharfen Zeichen hat gegriffen');
      await warte(450);
      pruefe((await riegel()) === null, 'erster Tipp: kein Riegel');
      pruefe((await veil('a')) === 'zensiert', 'erster Tipp: zensiert');
    });

    await fall('6 Zweiter Tipp sofort loest nichts aus', async () => {
      await frischeSeite();
      await bereit();
      const m = mitte(await flaeche('a'));
      await tippe(m);
      await tippe(m);
      await tippe(m);
      await warte(450);
      pruefe((await riegel()) === null, 'schnelle Tipps: kein Riegel');
      pruefe((await veil('a')) === 'zensiert', 'schnelle Tipps: zensiert');
      pruefe((await zeigt())?.art === 'zeichen', 'schnelle Tipps: Zeichen steht');
    });

    await fall('7 Nach SCHARF_MS zweiter Tipp auf das Zeichen oeffnet den Riegel, aufgedeckt erst nach dem Quiz', async () => {
      await frischeSeite();
      await bereit();
      await tippe(mitte(await flaeche('a')));
      const z = await bisZeigt('scharf', (v) => v && v.art === 'zeichen' && v.scharf, 5000);
      pruefe((await treffer(z.x + z.w / 2, z.y + z.h / 2)) === 'host', 'scharfes Zeichen ist treffbar');
      await tippe(mitte(z));
      await bis('Riegel', async () => (await riegel())?.zustand === 'frage', 15_000);
      pruefe((await veil('a')) === 'zensiert', 'zweiter Tipp: zensiert bis zum Quiz');
    });

    await fall('8 Nach ZEIGE_MS weg, neuer Tipp zeigt wieder nur das Zeichen', async () => {
      await frischeSeite();
      await bereit();
      const m = mitte(await flaeche('a'));
      await tippe(m);
      const t0 = Date.now();
      await bisZeigt('Zeichen', (v) => v && v.art === 'zeichen');
      await warte(ZEIGE_MS - 1200 - (Date.now() - t0));
      pruefe((await zeigt())?.scharf === true, 'nach 2,8 s noch da und scharf');
      await bisZeigt('weg', (v) => v === null, 6000);
      const dauer = Date.now() - t0;
      pruefe(dauer >= ZEIGE_MS - 300 && dauer < ZEIGE_MS + 1500, `Dauer ${dauer} ms (Soll ${ZEIGE_MS})`);
      await tippe(m);
      const z = await bisZeigt('Zeichen wieder', (v) => v && v.art === 'zeichen');
      pruefe(z.scharf === false, 'neuer Tipp: nicht scharf');
      await warte(450);
      pruefe((await riegel()) === null, 'neuer Tipp: kein Riegel');
      console.log(`firefox aufdecken: Zeichen ${dauer} ms sichtbar (Soll ${ZEIGE_MS})`);
    });

    await fall('9 Tipp neben die Flaechen: Zeichen verschwindet, Tipp auf andere Flaeche gibt es dorthin', async () => {
      await frischeSeite();
      await bereit();
      await tippe(mitte(await flaeche('a')));
      await bisZeigt('Zeichen a', (v) => v && v.id === 'a' && v.art === 'zeichen');
      await tippe(AUSSEN);
      await bisZeigt('weg', (v) => v === null, 1500);
      await tippe(mitte(await flaeche('a')));
      await bisZeigt('Zeichen a', (v) => v && v.id === 'a' && v.art === 'zeichen');
      await tippe(mitte(await flaeche('hg')));
      await bisZeigt('Zeichen hg', (v) => v && v.id === 'hg' && v.art === 'zeichen' && v.scharf === false);
    });

    await fall('10 Rollen (Weg ueber 12 px) und zweiter Finger zeigen nichts', async () => {
      await frischeSeite();
      await bereit();
      const m = mitte(await flaeche('a'));
      await beruehre([
        { type: 'pointerMove', duration: 0, x: Math.round(m.x), y: Math.round(m.y), origin: 'viewport' },
        { type: 'pointerDown', button: 0 },
        { type: 'pointerMove', duration: 100, x: Math.round(m.x), y: Math.round(m.y - 70), origin: 'viewport' },
        { type: 'pointerUp', button: 0 },
      ]);
      await warte(600);
      pruefe((await zeigt()) === null, 'Weg ueber 12 px zeigt nichts');
      await tippe(m);
      await bisZeigt('ruhiger Tipp zeigt das Zeichen', (v) => v && v.art === 'zeichen');
    });
  } else {
    console.log('firefox aufdecken: Tipp-Faelle 5 bis 10 uebersprungen, weil Firefox am Rechner keine echten Beruehrungsereignisse aus WebDriver-Aktionen macht (kein Nachbau mit unechten Ereignissen)');
  }

  console.log(`firefox aufdecken: ${ok} Pruefungen gruen, ${rot} rot`);
  if (rot > 0) code = 1;
} catch (fehler) {
  console.error('firefox aufdecken: FEHLER', fehler);
  code = 1;
} finally {
  if (driver) await Promise.race([driver.quit().catch(() => {}), warte(10_000)]);
  if (server) server.close();
  if (ordner) await rm(ordner, { recursive: true, force: true });
}
process.exit(code);
