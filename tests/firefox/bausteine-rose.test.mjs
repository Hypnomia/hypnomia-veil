// Firefox (geckodriver): Etappe 9, Schritt E9c, Bausteine in der Gestaltung "Rose" (tests/fixtures/bausteine-rose.html, nur rose.css und tokens.css).
// Gewoehnliche Testseite ohne Erweiterung; Buendel baut tests/bausteine-server.mjs. Gemessen hell und dunkel (Browser-Einstellung), 1280 und 360 Pixel
// (360 per Rahmen): Ziele, kein waagrechtes Scrollen, Fokusring, Schalter, Regler mit Pixelprobe der Fuellung (::-moz-range-progress), Feld-Fehler, Dialog.
// Stumm (media.volume_scale 0.0).
import { Builder, By, Key } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { treiberDienst } from './treiber-protokoll.mjs';
import { starteBausteineServer } from '../bausteine-server.mjs';

setTimeout(() => {
  console.error('firefox: Zeitlimit von 150 s ueberschritten');
  process.exit(1);
}, 150_000).unref();
process.env.SE_AVOID_STATS = 'true';

const firefoxBin = process.env.VEIL_FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
let server;
let driver;
let code = 0;
const fehler = [];
const pruefe = (bedingung, text) => {
  if (!bedingung) {
    fehler.push(text);
    console.error(`ROT: ${text}`);
  }
};
const js = (s, ...a) => driver.executeScript(s, ...a);

async function starte(dunkel) {
  const o = new firefox.Options().setPreference('media.volume_scale', '0.0').addArguments('-headless').setBinary(firefoxBin);
  if (dunkel) o.setPreference('layout.css.prefers-color-scheme.content-override', 0);
  else o.setPreference('layout.css.prefers-color-scheme.content-override', 1);
  return new Builder().forBrowser('firefox').setFirefoxOptions(o).setFirefoxService(treiberDienst()).build();
}

async function lade(breite, adresse = '') {
  await driver.manage().window().setRect({ width: 1296, height: 1000 });
  await driver.get(`${server.url}rose.html${adresse}`);
  await driver.wait(async () => (await js('return document.documentElement.dataset.bereit ?? null')) === '1', 15_000);
  await js('return document.fonts.ready.then(() => true)');
  if (breite === 360) {
    await js(`const f = document.createElement('iframe'); f.id = 'schmal'; f.src = arguments[0]; f.style.cssText = 'width:360px;height:900px;border:0'; document.body.innerHTML = ''; document.body.append(f);`, `${server.url}rose.html${adresse}`);
    await driver.wait(async () => (await js(`try { return document.getElementById('schmal').contentDocument.documentElement.dataset.bereit ?? null } catch { return null }`)) === '1', 15_000);
    await driver.switchTo().frame(await driver.findElement(By.id('schmal')));
    await js('return document.fonts.ready.then(() => true)');
  }
  const innen = await js('return window.innerWidth');
  if (breite === 1280 && innen !== 1280) {
    await driver.manage().window().setRect({ width: 1296 + (1280 - innen), height: 1000 });
  }
  return js('return window.innerWidth');
}

const BEDIENBAR = 'button, select, input, textarea, [role="switch"], [role="radio"], [role="tab"]';

try {
  server = await starteBausteineServer();

  for (const dunkel of [false, true]) {
    driver = await starte(dunkel);
    const lage = dunkel ? 'dunkel' : 'hell';
    console.log(`firefox: Version ${(await driver.getCapabilities()).get('browserVersion')}, ${lage}`);
    try {
      // ---- Ziele, Ueberlappung, Scrollen, Schrift, Grund ----
      for (const breite of [1280, 360]) {
        const ist = await lade(breite);
        pruefe(ist === breite, `${lage} ${breite}: Messbreite ${ist}`);
        await js(`for (const k of document.querySelectorAll('[aria-expanded="false"]')) k.click();`);
        const k = await js(
          `return [...document.querySelectorAll(arguments[0])].filter((e) => e.getClientRects().length && !e.closest('dialog:not([open])')).map((e) => { const r = e.getBoundingClientRect(); return [e.className, r.width, r.height, r.left, r.top, r.right, r.bottom]; });`,
          BEDIENBAR,
        );
        pruefe(k.length > 60, `${lage} ${breite}: genug Elemente (${k.length})`);
        const klein = k.filter(([, b, h]) => b < 43.99 || h < 43.99);
        pruefe(klein.length === 0, `${lage} ${breite}: unter 44 px: ${JSON.stringify(klein.slice(0, 5))}`);
        const ueber = [];
        for (let i = 0; i < k.length; i++)
          for (let j = i + 1; j < k.length; j++) {
            const a = k[i], c = k[j];
            if (Math.min(a[5], c[5]) - Math.max(a[3], c[3]) > 0.5 && Math.min(a[6], c[6]) - Math.max(a[4], c[4]) > 0.5) ueber.push(`${a[0]} / ${c[0]}`);
          }
        pruefe(ueber.length === 0, `${lage} ${breite}: Ueberlappung ${JSON.stringify(ueber.slice(0, 4))}`);
        const scroll = await js('return [document.documentElement.scrollWidth, document.documentElement.clientWidth]');
        pruefe(scroll[0] <= scroll[1] + 1, `${lage} ${breite}: waagrechtes Scrollen ${scroll}`);
        console.log(`firefox: ${lage} ${breite} px: ${k.length} Elemente, kleinste Kante ${Math.min(...k.map(([, b, h]) => Math.min(b, h))).toFixed(2)} px`);
        const grund = await js(`
          const p = document.createElement('i'); p.style.color = 'var(--v-f-grund)'; document.body.append(p); const soll = getComputedStyle(p).color; p.remove();
          return [getComputedStyle(document.body).backgroundColor, soll, getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund').trim().toLowerCase()];`);
        pruefe(grund[0] === grund[1], `${lage} ${breite}: Seitengrund ${grund[0]} gegen f-grund ${grund[1]}`);
        pruefe(grund[2] === (dunkel ? '#131114' : '#fff1f5'), `${lage} ${breite}: f-grund ${grund[2]}`);
        const schrift = await js(`
          const fam = (e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim();
          return { titel: [...new Set([...document.querySelectorAll('.v-gruppe-titel')].map(fam))], knopf: fam(document.querySelector('.v-knopf')), geladen: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')) };`);
        pruefe(JSON.stringify(schrift.titel) === '["VEIL Serif"]', `${lage} ${breite}: Gruppentitel ${JSON.stringify(schrift.titel)}`);
        pruefe(schrift.knopf === 'VEIL Sans', `${lage} ${breite}: Knopfschrift ${schrift.knopf}`);
        pruefe(schrift.geladen.includes('VEIL Serif') && schrift.geladen.includes('VEIL Sans'), `${lage} ${breite}: Schriften geladen ${schrift.geladen}`);
        await driver.switchTo().defaultContent();
      }

      await lade(1280);
      // ---- Fokusring ----
      const fokus = await js(`const p = document.createElement('i'); p.style.color = 'var(--v-f-fokus)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c;`);
      for (const sel of ['[data-fall="knopfArten"] .v-knopf', '[data-fall="schalter"] .v-schalter-knopf', '.v-chip', '.v-wahl-karte', '[data-fall="feldText"] .v-feld-eingabe', '[data-fall="reiterSeite"] .v-reiter']) {
        const e = await driver.findElement(By.css(sel));
        await js('arguments[0].scrollIntoView({ block: "center" }); document.activeElement.blur();', e);
        // Eine Tastenbewegung vorab, damit der Fokus per Skript als Tastaturfokus gilt (focus-visible)
        await driver.actions({ async: true }).sendKeys(Key.TAB).perform();
        await js('arguments[0].focus()', e);
        const m = await js(`const e = document.activeElement; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return [c.outlineWidth, c.outlineStyle, c.outlineOffset, c.outlineColor, r.width, r.height, e === arguments[0] && e.matches(':focus-visible')];`, e);
        const stand = m[6] ? 'gleich' : 'anderes Element';
        pruefe(m[6], `Fokusring ${sel}: kein Tastaturfokus (${stand})`);
        pruefe(m[0] === '2px' && m[1] === 'solid' && m[2] === '2px' && m[3] === fokus, `Fokusring ${sel}: ${m.slice(0, 4)} gegen ${fokus}`);
      }

      // ---- Schalter ----
      const sw = await driver.findElement(By.css('[data-fall="schalter"] .v-schalter-knopf'));
      const bahn = await js(`const b = arguments[0].querySelector('.v-bahn').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)];`, sw);
      pruefe(bahn[0] === 44 && bahn[1] === 24, `Schalter: Bahn ${bahn}`);
      const wo = () => js(`return new DOMMatrix(getComputedStyle(arguments[0].querySelector('.v-bahn'), '::after').transform).m41;`, sw);
      const aus = await wo();
      await sw.click();
      pruefe((await sw.getAttribute('aria-checked')) === 'true', 'Schalter: Klick schaltet ein');
      await driver.sleep(400);
      pruefe(Math.round((await wo()) - aus) === 20, `Schalter: Knopf wandert um ${Math.round((await wo()) - aus)} statt 20`);
      await js('arguments[0].focus()', sw);
      await sw.sendKeys(Key.SPACE);
      pruefe((await sw.getAttribute('aria-checked')) === 'false', 'Schalter: Leertaste schaltet aus');
      await sw.sendKeys(Key.ENTER);
      pruefe((await sw.getAttribute('aria-checked')) === 'true', 'Schalter: Enter schaltet ein');
      const gesperrt = await driver.findElement(By.css('[data-fall="gesperrt"] .v-schalter-knopf'));
      pruefe(await js(`const e = arguments[0]; return e.disabled || e.getAttribute('aria-disabled') === 'true'`, gesperrt), 'Schalter: gesperrter ist gesperrt');

      // ---- Regler, Pixelprobe der Fuellung ----
      const reg = (await Promise.all((await driver.findElements(By.css('.v-regler-eingabe'))).map(async (e) => ((await e.isDisplayed()) ? e : null)))).find(Boolean);
      await js('arguments[0].scrollIntoView({ block: "center" })', reg);
      const rb = await js('const b = arguments[0].getBoundingClientRect(); return b.height;', reg);
      pruefe(rb >= 44, `Regler: Hoehe ${rb}`);
      const v0 = await reg.getAttribute('value');
      await js('arguments[0].focus()', reg);
      await reg.sendKeys(Key.ARROW_RIGHT, Key.ARROW_RIGHT);
      pruefe((await js('return arguments[0].value', reg)) !== v0, 'Regler: Pfeiltasten aendern den Wert');
      await js(`const e = arguments[0]; e.value = String((Number(e.min) + Number(e.max)) / 2); e.dispatchEvent(new Event('input', { bubbles: true })); e.blur();`, reg);
      const png = await reg.takeScreenshot();
      const farben = await js(
        `const pr = (n) => { const p = document.createElement('i'); p.style.color = 'var(' + n + ')'; document.body.append(p); const c = getComputedStyle(p).color.match(/[\\d.]+/g).map(Number).slice(0, 3); p.remove(); return c; };
         return [pr('--v-f-akzent'), pr('--v-f-linie-steuer'), pr('--v-f-flaeche')];`,
      );
      const px = await driver.executeAsyncScript(
        `const [b64, a, s, f] = arguments; const fertig = arguments[arguments.length - 1];
         const img = new Image(); img.onload = () => {
           const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
           const nah = (d, x) => [0, 1, 2].every((i) => Math.abs(d[i] - x[i]) <= 8);
           const m = Math.floor(img.height / 2);
           const links = g.getImageData(Math.floor(img.width * 0.15), m, 1, 1).data, rechts = g.getImageData(Math.floor(img.width * 0.85), m, 1, 1).data;
           let spur = 0; for (let y = 0; y < img.height; y++) if (nah(g.getImageData(Math.floor(img.width * 0.15), y, 1, 1).data, a)) spur++;
           let griff = 0, bx = -1, bo = -1, bu = -1;
           for (let x = Math.floor(img.width * 0.4); x < Math.floor(img.width * 0.6); x++) { let o = -1, u = -1; for (let y = 0; y < img.height; y++) { const d = g.getImageData(x, y, 1, 1).data; if (nah(d, a) || nah(d, f)) { if (o < 0) o = y; u = y; } } if (o >= 0 && u - o + 1 > griff) { griff = u - o + 1; bx = x; bo = o; bu = u; } }
           // Ring von 2 bis 6 Pixeln ausserhalb des Griffs (Firefox glaettet den Kreisrand, das erste Pixel ist Mischfarbe; der alte Schatten war 4 Pixel dick): nur die Farbe des Grundes (Bezug: oberste Zeile derselben Spalte), kein Schatten
           const bezug = g.getImageData(bx, 0, 1, 1).data; const ring = [];
           for (let k = 2; k <= 6; k++) for (const y of [bo - k, bu + k]) { if (y < 0 || y >= img.height) continue; const d = g.getImageData(bx, y, 1, 1).data; if (![0, 1, 2].every((i) => Math.abs(d[i] - bezug[i]) <= 3)) ring.push('y' + y + ':' + [...d].slice(0, 3)); }
           const mi = g.getImageData(bx, Math.round((bo + bu) / 2), 1, 1).data;
           fertig({ l: nah(links, a), r: nah(rechts, s), spur, griff, ring, innen: [...mi].slice(0, 3), innenOk: [0, 1, 2].every((i) => Math.abs(mi[i] - f[i]) <= 3), links: [...links].slice(0, 3), rechts: [...rechts].slice(0, 3) });
         }; img.src = 'data:image/png;base64,' + b64;`,
        png, farben[0], farben[1], farben[2],
      );
      pruefe(px.l, `Regler: links nicht in f-akzent (${px.links} gegen ${farben[0]})`);
      pruefe(px.r, `Regler: rechts nicht in f-linie-steuer (${px.rechts} gegen ${farben[1]})`);
      pruefe(px.ring.length === 0, `Regler: ausserhalb des Griffs nicht nur der Grund (Schatten?) ${px.ring}`);
      pruefe(px.innenOk, `Regler: Griff innen ${px.innen} nicht f-flaeche`);
      pruefe(px.spur === 4, `Regler: Spur ${px.spur} Pixel statt 4`);
      // Firefox zeichnet den Kreisrand an Ober- und Unterkante geglaettet: die zwei Randpixel fallen aus der Farbprobe, daher 18 bis 20
      pruefe(px.griff >= 18 && px.griff <= 20, `Regler: Griff ${px.griff} Pixel statt 20`);

      // ---- Radius und Schatten bei Fokus (die alte Regel input[type=range]:focus-visible in tokens.css gibt sonst 999px) ----
      for (const sel of ['.v-regler-eingabe', '.v-auswahl-feld', '.v-feld-eingabe']) {
        const e = (await Promise.all((await driver.findElements(By.css(sel))).map(async (x) => ((await x.isDisplayed()) ? x : null)))).find(Boolean);
        await js('arguments[0].scrollIntoView({ block: "center" })', e);
        await driver.actions({ async: true }).sendKeys(Key.TAB).perform();
        await js('arguments[0].focus()', e);
        const m = await js(`const c = getComputedStyle(arguments[0]); return [arguments[0].matches(':focus-visible'), c.borderTopLeftRadius, c.boxShadow];`, e);
        pruefe(m[0], `Fokus ${sel}: kein Tastaturfokus`);
        pruefe(m[1] === '8px', `Fokus ${sel}: Radius ${m[1]} statt 8px`);
        pruefe(m[2] === 'none', `Fokus ${sel}: Schatten ${m[2]}`);
      }

      // ---- Feld-Fehler ----
      const fe = await driver.findElement(By.css('[data-fall="feldFehler"] .v-feld-eingabe'));
      pruefe((await fe.getAttribute('aria-invalid')) === 'true', 'Feld: aria-invalid');
      const id = await fe.getAttribute('aria-describedby');
      pruefe(!!id && (await js('return document.getElementById(arguments[0])?.textContent.trim().length > 0', id)), 'Feld: aria-describedby zeigt auf den Fehlertext');
      const rand = await js(`const c = getComputedStyle(arguments[0]); const p = document.createElement('i'); p.style.color = 'var(--v-f-fehler)'; document.body.append(p); const s = getComputedStyle(p).color; p.remove(); return [c.borderTopWidth, c.borderTopColor, s];`, fe);
      pruefe(rand[0] === '2px' && rand[1] === rand[2], `Feld: Fehlerrand ${rand}`);
      await js(`window.__r.feld.probe.setzeFehler('Test error text')`);
      pruefe((await js(`return document.querySelector('[data-fall="feldProbe"] .v-feld-eingabe').getAttribute('aria-invalid')`)) === 'true', 'Feld: Fehler gesetzt');
      await js(`window.__r.feld.probe.setzeFehler(null)`);
      const weg = await js(`const e = document.querySelector('[data-fall="feldProbe"] .v-feld-eingabe'); return [e.getAttribute('aria-invalid'), e.getAttribute('aria-describedby')];`);
      pruefe(weg[0] === null && weg[1] === null, `Feld: null nimmt alles weg ${weg}`);

      // N3: Feld MIT Hilfe: die Hilfe bleibt verbunden, bei Fehler steht der Fehler zuerst; Feld OHNE Hilfe: ohne Fehler kein aria-describedby
      const hilfeId = await js(`return document.querySelector('[data-fall="feldText"] .v-feld-hilfe').id`);
      const desc = () => js(`return document.querySelector('[data-fall="feldText"] .v-feld-eingabe').getAttribute('aria-describedby')`);
      pruefe(!!hilfeId && (await desc()) === hilfeId, `Feld mit Hilfe: describedby ${await desc()} gegen ${hilfeId}`);
      await js(`window.__r.feld.text.setzeFehler('Wrong value here')`);
      const fid = await js(`return document.querySelector('[data-fall="feldText"] .v-feld-fehler').id`);
      pruefe((await desc()) === `${fid} ${hilfeId}`, `Feld mit Hilfe und Fehler: describedby ${await desc()}`);
      await js(`window.__r.feld.text.setzeFehler(null)`);
      pruefe((await desc()) === hilfeId, `Feld mit Hilfe nach null: describedby ${await desc()}`);
      pruefe((await js(`return document.querySelector('[data-fall="feldText"] .v-feld-eingabe').getAttribute('aria-invalid')`)) === null, 'Feld mit Hilfe nach null: aria-invalid weg');
      pruefe((await js(`return document.querySelector('[data-fall="feldProbe"] .v-feld-eingabe').getAttribute('aria-describedby')`)) === null, 'Feld ohne Hilfe: kein describedby');

      // ---- Dialog ----
      const auf = await driver.findElement(By.css('#dialog-auf'));
      await js('arguments[0].scrollIntoView({ block: "center" }); arguments[0].focus()', auf);
      await auf.click();
      pruefe(await js(`const d = document.querySelector('dialog.v-dialog'); return d.open && d.matches(':modal')`), 'Dialog: modal offen');
      pruefe(await js(`return !!document.activeElement.closest('dialog')`), 'Dialog: Fokus im Dialog');
      const titel = await js(`return getComputedStyle(document.querySelector('.v-dialog-titel')).fontFamily`);
      pruefe(titel.includes('VEIL Serif'), `Dialog: Titelschrift ${titel}`);
      await driver.actions({ async: true }).sendKeys(Key.ESCAPE).perform();
      pruefe(!(await js(`return document.querySelector('dialog.v-dialog').open`)), 'Dialog: Escape schliesst');
      pruefe((await js('return document.activeElement.id')) === 'dialog-auf', 'Dialog: Fokus kehrt zurueck');
    } finally {
      await driver.quit().catch(() => {});
      driver = undefined;
    }
  }
} catch (e) {
  console.error('firefox: Fehler', e);
  code = 1;
} finally {
  await driver?.quit().catch(() => {});
  await server?.schliesse().catch(() => {});
}
if (fehler.length) code = 1;
console.log(code === 0 ? 'firefox bausteine-rose: alles gruen' : `firefox bausteine-rose: ${fehler.length} Fehler`);
process.exit(code);
