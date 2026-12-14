// Chromium: Session 17, Paket C (UX-Funde 1, 5, 6, 7, 12 und Wunsch Bildreihe). Karte "Mia Pack" der Einstellungsseite: ohne Pack Kaufblock mit
// Preis und zwei Links, eigene Dateiwahl (Pillenknopf, Dateiname), mit Pack Begruessung/Daten/Bildreihe (nur Tease), zugeklappt "Update or
// replace the pack", Entfernen abgesetzt unten. Nur synthetische Bilder.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import links from '../../data/links.json' with { type: 'json' };
import { TEXT_DATEI_KEINE, TEXT_KAUF_PREIS } from '../../entrypoints/options/pack-texte';
import { mitReitern, reiterFuer } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const bauModul = '../../scripts/pack/baue-pack.mjs';
const EINSTIEG_FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 };

test.describe.configure({ mode: 'serial' });

let profil = '';
let ordner = '';
let packPfad = '';
let context: BrowserContext;
let id = '';
const optionsUrl = () => `chrome-extension://${id}/options.html`;

async function oeffne(): Promise<Page> {
  const seite = mitReitern(await context.newPage());
  await seite.goto(optionsUrl());
  await expect(seite.locator('#pack-status')).not.toHaveText('');
  await expect(seite.locator('#datei')).toBeEnabled();
  return seite;
}

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-pack-karte-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-pack-karte-datei-'));
  const bau = (await import(bauModul)) as { baueDummyPack(o?: object): Promise<{ bytes: Uint8Array }> };
  packPfad = path.join(ordner, 'karte.miapack');
  await writeFile(packPfad, (await bau.baueDummyPack({ version: '1.0.0' })).bytes);
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
  await worker.evaluate((e) => (globalThis as any).chrome.storage.local.set({ einstieg: e }), EINSTIEG_FERTIG);
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});

test('Ohne Pack: eine Karte, Kaufblock mit Preis und zwei Links, eigene Dateiwahl in der eigenen Sprache', async () => {
  const seite = await oeffne();
  try {
    await expect(seite.locator('#stand-titel')).toHaveText('Mia Pack');
    // keine zweite Karte "Add the Mia Pack"
    expect(await seite.locator('#neu-titel').textContent()).toBe('Get the Mia Pack');
    expect(await seite.locator('section#neu').count()).toBe(0);
    expect(await seite.evaluate(() => !!document.querySelector('#stand #neu'))).toBe(true);
    await expect(seite.locator('#kauf-preis')).toHaveText(TEXT_KAUF_PREIS);
    const patreon = seite.locator('#kauf-patreon');
    const star = seite.locator('#kauf-subscribestar');
    await expect(patreon).toHaveText('Get it on Patreon');
    await expect(star).toHaveText('or join on SubscribeStar');
    await expect(patreon).toHaveAttribute('href', links.patreon);
    await expect(star).toHaveAttribute('href', links.subscribestar);
    for (const a of [patreon, star]) {
      await expect(a).toHaveAttribute('target', '_blank');
      await expect(a).toHaveAttribute('rel', /noopener/);
    }
    await expect(patreon.locator('svg')).toHaveCount(1);
    await expect(star.locator('svg')).toHaveCount(0);
    await expect(seite.locator('#datei-trenner')).toHaveText('Already have the file?');
    // Fund 6: eigener Pillenknopf, Zeile "No file chosen yet", kein "Datei auswählen" des Browsers sichtbar
    await expect(seite.locator('.pack-wahl-knopf')).toHaveText('Choose the pack file');
    await reiterFuer(seite, '.pack-wahl-knopf');
    await expect(seite.locator('.pack-wahl-knopf')).toBeVisible();
    await expect(seite.locator('#datei-name')).toHaveText(TEXT_DATEI_KEINE);
    // ohne Pack steht die Dateiwahl offen und ohne Aufklapp-Zeile
    await expect(seite.locator('#datei-details')).toHaveJSProperty('open', true);
    await reiterFuer(seite, '#datei-summary');
    await expect(seite.locator('#datei-summary')).toBeHidden();
    // Tastatur: Tab erreicht das Feld, der Fokusrahmen sitzt am Knopf
    // (ueber die Tastatur: nach einem Mausklick auf den Reiter zeigt ein Fokus per Skript keinen Rahmen, nur ein Fokus per Tab)
    await seite.locator('#datei').focus();
    await seite.keyboard.press('Shift+Tab');
    await seite.keyboard.press('Tab');
    await expect(seite.locator('#datei')).toBeFocused();
    const rahmen = await seite.locator('.pack-wahl-knopf').evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(rahmen).not.toBe('none');
    // Dateiname erscheint nach der Wahl
    await seite.locator('#datei').setInputFiles(packPfad);
    await expect(seite.locator('#datei-name')).toHaveText('karte.miapack');
    await reiterFuer(seite, '#lizenz-block');
    await expect(seite.locator('#lizenz-block')).toBeVisible();
    await seite.locator('#abbrechen').click();
    await expect(seite.locator('#datei-name')).toHaveText(TEXT_DATEI_KEINE);
    console.log('Karte ohne Pack: Kauf (Preis, Patreon mit Logo, SubscribeStar als Textzeile, noopener), eigene Dateiwahl mit Namen, Fokusrahmen');
  } finally {
    await seite.close();
  }
});

test('Kaufblock (Entscheidung 363): Patreon ist der eine Knopf, SubscribeStar eine Textzeile darunter (1280 und 360)', async () => {
  const seite = await oeffne();
  const fehler: string[] = [];
  try {
    for (const [breite, ziel, handy, sollV, sollK, sollP] of [
      [1280, 44, undefined, 14, 14, 16],
      [360, 48, '1', 16, 16, 16],
    ] as const) {
      await seite.setViewportSize({ width: breite, height: 800 });
      await expect.poll(() => seite.evaluate(() => document.documentElement.dataset.handy)).toBe(handy);
      await reiterFuer(seite, '#kauf-subscribestar');
      await expect(seite.locator('#kauf-subscribestar')).toBeVisible();
      await seite.waitForTimeout(150);
      const m = await seite.evaluate(() => {
        const q = (s: string) => document.querySelector<HTMLElement>(s);
        const v = q('#kauf-subscribestar');
        const k = q('#kauf-patreon');
        const p = q('#kauf-preis');
        const wurzel = getComputedStyle(document.documentElement);
        const zahl = (n: string) => parseFloat(wurzel.getPropertyValue(n));
        if (!v || !k || !p) return null;
        const rv = v.getBoundingClientRect();
        const rk = k.getBoundingClientRect();
        const cv = getComputedStyle(v);
        const neu = q('#neu');
        k.focus();
        return {
          text: v.textContent,
          href: v.getAttribute('href'),
          target: v.getAttribute('target'),
          rel: v.getAttribute('rel'),
          name: v.tagName,
          hatVerweis: v.classList.contains('kauf-verweis'),
          hatKnopf: v.classList.contains('kauf-knopf'),
          elternOk: v.parentElement?.tagName === 'P' && v.parentElement.classList.contains('kauf-zeile') && v.parentElement.parentElement === neu,
          bilder: v.querySelectorAll('svg, img').length,
          knoepfeAnzahl: neu ? neu.querySelectorAll('a.kauf-knopf').length : -1,
          knopfIstPatreon: neu ? neu.querySelector('a.kauf-knopf') === k : false,
          knopfText: k.textContent,
          knopfSvg: k.querySelectorAll('svg').length,
          vB: rv.width,
          vH: rv.height,
          vOben: rv.top,
          kUnten: rk.bottom,
          kB: rk.width,
          kH: rk.height,
          zielWert: zahl('--v-ziel'),
          rahmen: [cv.borderTopWidth, cv.borderRightWidth, cv.borderBottomWidth, cv.borderLeftWidth],
          hintergrund: cv.backgroundColor,
          schriftV: parseFloat(cv.fontSize),
          schriftK: parseFloat(getComputedStyle(k).fontSize),
          schriftP: parseFloat(getComputedStyle(p).fontSize),
          schriftMin: zahl('--v-g-12'),
          fokusBreite: zahl('--v-fokus-breite'),
          fokusAbstand: zahl('--v-fokus-abstand'),
        };
      });
      const w = `bei ${breite} Breite`;
      if (!m) {
        fehler.push(`${w}: #kauf-subscribestar, #kauf-patreon oder #kauf-preis fehlt`);
        continue;
      }
      if (m.text !== 'or join on SubscribeStar') fehler.push(`${w}: Text ist "${m.text}"`);
      if (m.href !== links.subscribestar) fehler.push(`${w}: href ist "${m.href}"`);
      if (m.target !== '_blank') fehler.push(`${w}: target ist "${m.target}"`);
      if (m.rel !== 'noopener') fehler.push(`${w}: rel ist "${m.rel}"`);
      if (m.name !== 'A') fehler.push(`${w}: Elementname ist ${m.name}`);
      if (!m.hatVerweis) fehler.push(`${w}: Klasse kauf-verweis fehlt`);
      if (m.hatKnopf) fehler.push(`${w}: Klasse kauf-knopf ist gesetzt`);
      if (!m.elternOk) fehler.push(`${w}: Eltern sind nicht p.kauf-zeile in #neu`);
      if (m.bilder !== 0) fehler.push(`${w}: ${m.bilder} svg oder img im Verweis`);
      if (m.knoepfeAnzahl !== 1) fehler.push(`${w}: ${m.knoepfeAnzahl} a.kauf-knopf in #neu`);
      if (!m.knopfIstPatreon) fehler.push(`${w}: der Knopf in #neu ist nicht #kauf-patreon`);
      if (m.knopfText !== 'Get it on Patreon') fehler.push(`${w}: Knopftext ist "${m.knopfText}"`);
      if (m.knopfSvg !== 1) fehler.push(`${w}: ${m.knopfSvg} svg im Patreon-Knopf`);
      if (!(m.vB > 0 && m.vH > 0)) fehler.push(`${w}: Verweis nicht sichtbar (${m.vB} x ${m.vH})`);
      if (!(m.kB > 0 && m.kH > 0)) fehler.push(`${w}: Knopf nicht sichtbar (${m.kB} x ${m.kH})`);
      if (m.vOben < m.kUnten - 0.5) fehler.push(`${w}: Verweis oben ${m.vOben} liegt ueber Knopf unten ${m.kUnten}`);
      if (m.zielWert !== ziel) fehler.push(`${w}: --v-ziel ist ${m.zielWert}, erwartet ${ziel}`);
      if (m.vH < m.zielWert) fehler.push(`${w}: Hoehe ${m.vH} unter --v-ziel ${m.zielWert}`);
      if (m.vB < m.zielWert) fehler.push(`${w}: Breite ${m.vB} unter --v-ziel ${m.zielWert}`);
      if (m.rahmen.some((r) => r !== '0px')) fehler.push(`${w}: Rahmen ${m.rahmen.join(' ')}`);
      if (m.hintergrund !== 'rgba(0, 0, 0, 0)') fehler.push(`${w}: Hintergrund ${m.hintergrund}`);
      if (m.schriftV !== sollV || m.schriftK !== sollK || m.schriftP !== sollP) fehler.push(`${w}: Schrift Verweis ${m.schriftV} Knopf ${m.schriftK} Preis ${m.schriftP}, erwartet ${sollV} ${sollK} ${sollP}`);
      if (breite === 1280 && !(m.schriftV === m.schriftK && m.schriftV < m.schriftP)) fehler.push(`${w}: Schrift des Verweises ${m.schriftV} ist nicht gleich dem Knopf ${m.schriftK} und kleiner als der Preis ${m.schriftP}`);
      if (m.schriftV < m.schriftMin) fehler.push(`${w}: Schrift ${m.schriftV} unter --v-g-12 ${m.schriftMin}`);
      // Fokus: #kauf-patreon wurde im Messlauf fokussiert, ein Tab geht zum Verweis
      await seite.keyboard.press('Tab');
      const f = await seite.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        if (!a) return null;
        const c = getComputedStyle(a);
        return { id: a.id, visible: a.matches(':focus-visible'), stil: c.outlineStyle, breite: parseFloat(c.outlineWidth), abstand: parseFloat(c.outlineOffset) };
      });
      if (!f || f.id !== 'kauf-subscribestar') fehler.push(`${w}: Tab von #kauf-patreon landet auf "${f?.id}"`);
      else {
        if (!f.visible) fehler.push(`${w}: Verweis passt nicht auf :focus-visible`);
        if (f.stil !== 'solid') fehler.push(`${w}: outline-style ist ${f.stil}`);
        if (f.breite !== m.fokusBreite) fehler.push(`${w}: outline-width ${f.breite} statt --v-fokus-breite ${m.fokusBreite}`);
        if (f.abstand !== m.fokusAbstand) fehler.push(`${w}: outline-offset ${f.abstand} statt --v-fokus-abstand ${m.fokusAbstand}`);
      }
      console.log(
        `kaufblock ${breite}: Verweis ${m.vB.toFixed(1)} x ${m.vH.toFixed(1)}, oben ${m.vOben.toFixed(1)}, Knopf unten ${m.kUnten.toFixed(1)}, Schrift Verweis ${m.schriftV} Knopf ${m.schriftK} Preis ${m.schriftP}, --v-ziel ${m.zielWert}`,
      );
    }
    expect(fehler).toEqual([]);
  } finally {
    await seite.close();
  }
});

test('Mit Pack: Erfolgssatz oben, Fokus zur Werbe-Frage, Set me up, Bildreihe nur Tease, Update zugeklappt, Entfernen unten', async () => {
  const seite = await oeffne();
  try {
    await seite.locator('#datei').setInputFiles(packPfad);
    await reiterFuer(seite, '#lizenz-block');
    await expect(seite.locator('#lizenz-block')).toBeVisible();
    await seite.locator('#annehmen').click();
    await expect(seite.locator('#pack-version')).toHaveText('1.0.0');
    // Erfolgssatz oben in der Karte, vor den Daten
    await expect(seite.locator('#meldung')).toContainText('There it is');
    const reihenfolge = await seite.evaluate(() => {
      const pos = (s: string) => document.querySelector(s)!.getBoundingClientRect().top;
      return { meldung: pos('#meldung'), einrichten: pos('#einrichten'), daten: pos('#pack-daten'), details: pos('#datei-details'), entfernen: pos('#entfernen-zeile') };
    });
    expect(reihenfolge.meldung).toBeLessThan(reihenfolge.einrichten);
    expect(reihenfolge.einrichten).toBeLessThan(reihenfolge.daten);
    expect(reihenfolge.details).toBeLessThan(reihenfolge.entfernen);
    // Fokus bei der Frage "Show my ads?" (Dummy-Pack schaltet Werbung frei)
    await reiterFuer(seite, '#werbung-frage');
    await expect(seite.locator('#werbung-frage')).toBeVisible();
    await expect.poll(() => seite.evaluate(() => document.activeElement?.id ?? '')).toBe('werbung-frage-titel');
    // Zustand "mit Pack": Kaufblock weg, Dateiwahl zugeklappt, Aufklapp-Zeile da
    await reiterFuer(seite, '#neu');
    await expect(seite.locator('#neu')).toBeHidden();
    await expect(seite.locator('#datei-details')).toHaveJSProperty('open', false);
    await expect(seite.locator('#datei-summary')).toHaveText('Update or replace the pack');
    await reiterFuer(seite, '#ablage');
    await expect(seite.locator('#ablage')).toBeHidden();
    await seite.locator('#datei-summary').click();
    await reiterFuer(seite, '#ablage');
    await expect(seite.locator('#ablage')).toBeVisible();
    await seite.locator('#datei-summary').click();
    // Block "Set me up" sichtbar
    await expect(seite.locator('#einrichten-titel')).toHaveText('Set me up');
    // Bildreihe: nur Bilder der Stufe Tease aus dem Pack
    const reihe = seite.locator('#pack-bildreihe');
    await expect(reihe.locator('img')).not.toHaveCount(0);
    const namen = ((await reihe.getAttribute('data-veil-bildreihe')) ?? '').split(',').filter(Boolean);
    const stufen = await seite.evaluate(
      () =>
        new Promise<Record<string, string | undefined>>((ok, fehl) => {
          const a = indexedDB.open('veil-pack', 1);
          a.onerror = () => fehl(a.error);
          a.onsuccess = () => {
            const g = a.result.transaction('meta', 'readonly').objectStore('meta').get('aktiv');
            g.onsuccess = () => {
              const out: Record<string, string | undefined> = {};
              for (const d of g.result.dateien as { name: string; stufe?: string }[]) out[d.name] = d.stufe;
              a.result.close();
              ok(out);
            };
          };
        }),
    );
    expect(namen.length).toBeGreaterThan(0);
    for (const n of namen) expect(stufen[n]).toBe('tease');
    expect(Object.values(stufen).some((s) => s === 'hot')).toBe(true); // es gab schaerfere Bilder, sie sind nicht dabei
    const sichtbar = await reihe.locator('img').evaluateAll((l) => l.every((i) => (i as HTMLImageElement).naturalWidth > 0 && (i as HTMLImageElement).alt === ''));
    expect(sichtbar).toBe(true);
    await expect(seite.locator('#pack-bildreihe-text')).toHaveText('A few of my pictures from your pack.');
    // Entfernen: abgesetzt, funktioniert wie vorher; danach wieder der Zustand ohne Pack
    await seite.locator('#entfernen').click();
    await seite.locator('#entfernen-ja').click();
    await expect(seite.locator('#meldung')).toContainText('Mia Pack removed');
    await reiterFuer(seite, '#neu');
    await expect(seite.locator('#neu')).toBeVisible();
    await reiterFuer(seite, '#einrichten');
    await expect(seite.locator('#einrichten')).toBeHidden();
    await reiterFuer(seite, '#pack-bildreihe-zeile');
    await expect(seite.locator('#pack-bildreihe-zeile')).toBeHidden();
    await expect(seite.locator('#datei-details')).toHaveJSProperty('open', true);
    console.log(`Karte mit Pack: Reihenfolge, Fokus bei der Frage, Bildreihe ${namen.length} Bild(er) nur Tease (${namen.join(', ')}), Update zugeklappt, Entfernen wieder ohne Pack`);
  } finally {
    await seite.close();
  }
});

test('360 px: Karte ohne und mit Pack ohne waagrechtes Scrollen, alle Fingerziele mindestens 40 px', async () => {
  const seite = await oeffne();
  try {
    await seite.setViewportSize({ width: 360, height: 800 });
    const pruefe = () =>
      seite.evaluate(() => {
        const breit = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const gemessen = [...document.querySelectorAll<HTMLElement>('#stand a.kauf-knopf, #stand a.kauf-verweis, #stand .pack-wahl-knopf, #stand button, #stand summary')]
          .filter((e) => e.getClientRects().length > 0)
          .map((e) => ({ id: e.id || e.className, h: Math.round(e.getBoundingClientRect().height) }));
        const klein = gemessen.filter((x) => x.h < 40);
        return { breit, klein, gemessen };
      });
    // Ohne Pack steht der Kaufblock im Reiter Mia Pack. Ist der Reiter zu, hat kein Ziel ein Rechteck und die Messung waere leer: der Reiter wird vor der Messung geoeffnet.
    await reiterFuer(seite, '#kauf-patreon');
    await expect(seite.locator('#kauf-subscribestar')).toBeVisible();
    const ohne = await pruefe();
    expect(ohne.gemessen.map((x) => x.id)).toEqual(expect.arrayContaining(['kauf-patreon', 'kauf-subscribestar', 'pack-wahl-knopf']));
    expect(ohne.breit).toBeLessThanOrEqual(0);
    expect(ohne.klein).toEqual([]);
    await seite.locator('#datei').setInputFiles(packPfad);
    await seite.locator('#annehmen').click();
    await expect(seite.locator('#pack-version')).toHaveText('1.0.0');
    await reiterFuer(seite, '#pack-bildreihe img');
    await expect(seite.locator('#pack-bildreihe img').first()).toBeVisible();
    const mit = await pruefe();
    expect(mit.gemessen.map((x) => x.id)).toEqual(expect.arrayContaining(['lizenz-zeigen', 'datei-summary', 'entfernen']));
    expect(mit.breit).toBeLessThanOrEqual(0);
    expect(mit.klein).toEqual([]);
    await seite.locator('#stand').screenshot({ path: path.join(ordner, 'karte-360.png') });
    await seite.locator('#entfernen').click();
    await seite.locator('#entfernen-ja').click();
    console.log(`360 px: kein waagrechtes Scrollen, Fingerziele >= 40 px (ohne und mit Pack); gemessen ohne Pack ${ohne.gemessen.length}: ${ohne.gemessen.map((x) => `${x.id} ${x.h}`).join(', ')}; mit Pack ${mit.gemessen.length}: ${mit.gemessen.map((x) => `${x.id} ${x.h}`).join(', ')}`);
  } finally {
    await seite.close();
  }
});
