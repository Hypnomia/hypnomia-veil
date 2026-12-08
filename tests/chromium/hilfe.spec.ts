// Chromium: Hilfe-Seite (Session 17, Entscheidung 179). Die Anleitungen aus docs/ stehen offline in der Erweiterung; Adresse #name und
// #name/anker, Suche, Links (innen als #name, aussen nur https mit noopener), 360 px ohne waagrechtes Scrollen, Wege aus Popup, Einstellungen
// und Willkommensseite.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mitReitern } from './einstellungen-ordnung';
import { MESS_QUELLE, wertungRing, wertungTexte, wertungZiele, type FokusMass, type TextMass, type ZielMass } from '../gemeinsam/optik-mess-b.mjs';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const anzahlDocs = readdirSync(path.join(wurzel, 'docs')).filter((d) => d.endsWith('.md')).length;

let profil = '';
let context: BrowserContext;
let id = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-hilfe-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

test('Hilfe-Seite: Themen, Adressen, Suche, Links', async () => {
  const seite = mitReitern(await context.newPage());
  try {
    await seite.goto(`chrome-extension://${id}/hilfe.html`);
    await expect(seite.locator('#themen-liste a')).toHaveCount(anzahlDocs);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'readme');
    await expect(seite.locator('#inhalt h2').first()).toBeVisible();
    // Klick in der Liste
    await seite.locator('#themen-liste a[data-name="faq"]').click();
    await expect(seite).toHaveURL(/#faq$/);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'faq');
    await expect(seite.locator('#themen-liste a[aria-current="page"]')).toHaveAttribute('data-name', 'faq');
    await expect(seite).toHaveTitle(/^HYPNOMIA VEIL: /);
    // Aeussere Links: nur https, neuer Tab, noopener
    const aussen = await seite.locator('#inhalt a.aussen').evaluateAll((as) => as.map((a) => [(a as HTMLAnchorElement).href, (a as HTMLAnchorElement).rel, (a as HTMLAnchorElement).target] as [string, string, string]));
    expect(aussen.length).toBeGreaterThan(0);
    for (const [href, rel, ziel] of aussen) {
      expect(href.startsWith('https://')).toBe(true);
      expect(rel).toContain('noopener');
      expect(ziel).toBe('_blank');
    }
    // Innere Links fuehren zu einem anderen Thema der Hilfe
    const innen = seite.locator('#inhalt a:not(.aussen)').first();
    if ((await innen.count()) > 0) {
      const ziel = (await innen.getAttribute('href'))!.slice(1).split('/')[0];
      await innen.click();
      await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', ziel ?? '');
    }
    // Direkte Adresse mit Anker auf eine Ueberschrift
    const anker = await seite.evaluate(() => document.querySelector('#inhalt h3[id]')?.id.slice(2) ?? '');
    const name = await seite.locator('#inhalt').getAttribute('data-anleitung');
    if (anker) {
      await seite.goto(`chrome-extension://${id}/hilfe.html#readme`);
      await seite.goto(`chrome-extension://${id}/hilfe.html#${name}/${anker}`);
      await expect(seite.locator(`#a-${anker}`)).toBeFocused();
    }
    // Suche filtert, Enter oeffnet den ersten Treffer, nichts gefunden zeigt den Satz
    await seite.locator('#suche').fill('android');
    const treffer = await seite.locator('#themen-liste a').evaluateAll((as) => as.map((a) => (a as HTMLElement).dataset.name));
    expect(treffer).toContain('install-firefox-android');
    expect(treffer.length).toBeLessThan(anzahlDocs);
    await seite.locator('#suche').press('Enter');
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', treffer[0]!);
    await seite.locator('#suche').fill('xyzzy-nichts');
    await expect(seite.locator('#themen-leer')).toBeVisible();
    // Sprunglink: Fokus auf die Anleitung, Adresse und Thema bleiben (Fund 5)
    await seite.goto(`chrome-extension://${id}/hilfe.html#faq`);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'faq');
    await seite.locator('a.springen').focus();
    await seite.keyboard.press('Enter');
    await expect(seite.locator('#inhalt')).toBeFocused();
    await expect(seite).toHaveURL(/#faq$/);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'faq');
    // Kaputtes Prozentzeichen in der Adresse: Startseite statt leerer Seite (Fund 14)
    await seite.goto(`chrome-extension://${id}/hilfe.html#%E0`);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'readme');
    // Unbekannte Adresse: Startseite
    await seite.goto(`chrome-extension://${id}/hilfe.html#gibts-nicht`);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'readme');
    // 360 px: kein waagrechtes Scrollen, Themenliste als Reihe ueber dem Inhalt
    await seite.setViewportSize({ width: 360, height: 740 });
    for (const n of ['readme', 'faq', 'install-chrome', 'install-firefox-android']) {
      await seite.goto(`chrome-extension://${id}/hilfe.html#${n}`);
      await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', n);
      expect(await seite.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    console.log(`hilfe: ${anzahlDocs} Anleitungen, ${aussen.length} aeussere Links in der FAQ, Suche "android": ${treffer.join(', ')}`);
  } finally {
    await seite.close();
  }
});

test('Hilfe-Seite in Rose: Konsole sauber, Markierung, Lesespalte, Schrift, Kopf', async () => {
  const seite = mitReitern(await context.newPage());
  const fehler: string[] = [];
  seite.on('console', (m) => {
    if (m.type() === 'error') fehler.push(m.text());
  });
  seite.on('pageerror', (e) => fehler.push(String(e)));
  try {
    await seite.setViewportSize({ width: 1280, height: 800 });
    await seite.goto(`chrome-extension://${id}/hilfe.html#faq`);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'faq');
    const werte = await seite.evaluate(() => {
      const css = (e: Element, p: string) => getComputedStyle(e).getPropertyValue(p);
      const wurzel = getComputedStyle(document.documentElement);
      const aktuell = document.querySelector('#themen-liste a[aria-current="page"]')!;
      const andere = document.querySelector('#themen-liste a:not([aria-current])')!;
      const h2 = document.querySelector('#inhalt h2')!;
      const inhalt = document.querySelector('#inhalt')!;
      const kopf = document.querySelector('#marke img') as HTMLImageElement;
      const knopf = document.querySelector('#zu-einstellungen')!;
      const suche = document.querySelector('#suche')!;
      const p = document.createElement('div');
      p.style.width = wurzel.getPropertyValue('--v-prosa');
      document.body.append(p);
      const prosa = p.getBoundingClientRect().width;
      p.remove();
      return {
        klasse: document.body.className,
        gewichtAktuell: Number(css(aktuell, 'font-weight')),
        gewichtAndere: Number(css(andere, 'font-weight')),
        randAktuell: css(aktuell, 'border-left-color'),
        randAndere: css(andere, 'border-left-color'),
        akzent: (() => {
          const t = document.createElement('div');
          t.style.color = wurzel.getPropertyValue('--v-f-akzent');
          document.body.append(t);
          const f = getComputedStyle(t).color;
          t.remove();
          return f;
        })(),
        h2Familie: css(h2, 'font-family'),
        textFamilie: css(inhalt, 'font-family'),
        h2Groesse: css(h2, 'font-size'),
        breite: inhalt.getBoundingClientRect().width,
        prosa,
        marke: kopf.complete && kopf.naturalWidth > 0,
        knopfArt: knopf.className + '|' + (knopf as HTMLElement).dataset.art,
        sucheKlasse: suche.className,
        h1: document.querySelector('#marke h1')?.textContent,
        alteSchrift: [...document.querySelectorAll('*')].some((e) => /VEIL Rounded|VEIL Text/.test(getComputedStyle(e).fontFamily)),
        lage: document.documentElement.getAttribute('data-luft'),
      };
    });
    expect(werte.klasse).toContain('v-seite');
    expect(werte.gewichtAktuell).toBeGreaterThanOrEqual(600);
    expect(werte.gewichtAktuell).toBeGreaterThan(werte.gewichtAndere);
    expect(werte.randAktuell).toBe(werte.akzent);
    expect(werte.randAndere).not.toBe(werte.akzent);
    expect(werte.h2Familie).toContain('VEIL Serif');
    expect(werte.textFamilie).toContain('VEIL Sans');
    expect(werte.h2Groesse).toBe('28px');
    expect(werte.breite).toBeLessThanOrEqual(werte.prosa + 1);
    expect(werte.marke).toBe(true);
    expect(werte.knopfArt).toContain('v-knopf|');
    expect(werte.sucheKlasse).toContain('v-feld-eingabe');
    expect(werte.h1).toBe('Hypnomia Veil');
    expect(werte.alteSchrift).toBe(false);
    // Themenliste: jeder Eintrag ist ein Baustein-Verweis (a.v-knopf, Art text); genau ein Eintrag traegt aria-current="page", nach dem Wechsel genau der neue
    const eintraege = seite.locator('#themen-liste a[data-name]');
    expect(await eintraege.count()).toBe(anzahlDocs);
    expect(await seite.locator('#themen-liste a').count()).toBe(anzahlDocs);
    expect(await seite.locator('#themen-liste a.v-knopf[data-art="text"][data-name]').count()).toBe(anzahlDocs);
    await expect(seite.locator('#themen-liste a[aria-current]')).toHaveCount(1);
    await expect(seite.locator('#themen-liste a[aria-current="page"]')).toHaveAttribute('data-name', 'faq');
    await seite.locator('#themen-liste a[data-name="pause"]').click();
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'pause');
    await expect(seite.locator('#themen-liste a[aria-current]')).toHaveCount(1);
    await expect(seite.locator('#themen-liste a[aria-current="page"]')).toHaveAttribute('data-name', 'pause');
    await expect(seite.locator('#themen-liste a.v-knopf[data-art="text"][data-name]')).toHaveCount(anzahlDocs);
    // Unter 1000 Breite: Themenliste ueber dem Inhalt; Handy-Lage am Wurzelelement
    await seite.setViewportSize({ width: 360, height: 740 });
    await seite.goto(`chrome-extension://${id}/hilfe.html#faq`);
    await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', 'faq');
    await expect(seite.locator('html')).toHaveAttribute('data-handy', '1');
    const lage = await seite.evaluate(() => ({
      handy: document.documentElement.getAttribute('data-handy'),
      oben: document.querySelector('#themen')!.getBoundingClientRect().bottom <= document.querySelector('#inhalt')!.getBoundingClientRect().top + 1,
      breit: document.documentElement.scrollWidth <= window.innerWidth,
    }));
    expect(lage).toEqual({ handy: '1', oben: true, breit: true });
    expect(fehler).toEqual([]);
  } finally {
    await seite.close();
  }
});

test('Wege zur Hilfe: Popup, Einstellungen, Willkommensseite', async () => {
  const popup = mitReitern(await context.newPage());
  try {
    await popup.goto(`chrome-extension://${id}/popup.html`);
    const neu = context.waitForEvent('page');
    await popup.locator('#hilfe').click();
    const hilfe = await neu;
    await expect(hilfe).toHaveURL(new RegExp(`chrome-extension://${id}/hilfe.html`));
    await expect(hilfe.locator('#themen-liste a')).toHaveCount(anzahlDocs);
    await hilfe.close();

    const optionen = mitReitern(await context.newPage());
    await optionen.goto(`chrome-extension://${id}/options.html`);
    await expect(optionen.locator('#hilfe-link')).toHaveAttribute('href', 'hilfe.html');
    await expect(optionen.locator('#hilfe-link')).toHaveAttribute('target', '_blank');
    await optionen.close();
    // Zurueck zu den Einstellungen von der Hilfe aus (kein offener Einstellungs-Tab, sonst holt Chrome nur den alten nach vorn)
    const hilfe2 = mitReitern(await context.newPage());
    await hilfe2.goto(`chrome-extension://${id}/hilfe.html`);
    const einst = context.waitForEvent('page');
    await hilfe2.locator('#zu-einstellungen').click();
    const o = await einst;
    await expect(o).toHaveURL(new RegExp(`chrome-extension://${id}/options.html`));
    await Promise.all([o.close(), hilfe2.close()]);
  } finally {
    if (!popup.isClosed()) await popup.close().catch(() => {});
  }
});

// ---------- Optik messen (Etappe 9 Schritt E9f, Regeln 2 und 10): Kontrast, Fingerziele, Fokusring, je Thema der Themenliste ----------
// Die Schwellen stehen in tests/gemeinsam/optik-mess-b.mjs. Jedes Thema bekommt ein frisches Dokument (Tab-Gang) oder einen Wechsel per Adresse (Kontrast, Ziele).
const THEMEN = 'a.v-knopf';
const istThemenKnopf = (k: string) => k.startsWith(`${THEMEN} `) || k === THEMEN;

async function themenNamen(seite: Page): Promise<string[]> {
  await expect(seite.locator('#themen-liste a[data-name]')).toHaveCount(anzahlDocs);
  return seite.locator('#themen-liste a[data-name]').evaluateAll((as) => as.map((a) => (a as HTMLElement).dataset.name ?? ''));
}
async function oeffneThema(seite: Page, name: string): Promise<void> {
  // Erst leere Seite: ein Wechsel nur der Adresse nach dem Anker wuerde das Dokument behalten und den Fokus in den Inhalt setzen.
  await seite.goto('about:blank');
  await seite.goto(`chrome-extension://${id}/hilfe.html#${name}`);
  await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', name);
  await expect(seite.locator('#inhalt h2').first()).toBeVisible();
  await seite.evaluate(MESS_QUELLE);
}
async function wechsleThema(seite: Page, name: string): Promise<void> {
  await seite.evaluate((n) => { location.hash = `#${n}`; }, name);
  await expect(seite.locator('#inhalt')).toHaveAttribute('data-anleitung', name);
  await expect(seite.locator('#themen-liste a[aria-current="page"]')).toHaveAttribute('data-name', name);
}
const messeTexte = (seite: Page, wurzel: string) => seite.evaluate((w) => (window as unknown as { __veilMess: { texte(s: string): unknown } }).__veilMess.texte(w), wurzel) as Promise<TextMass[]>;
const messeZiele = (seite: Page, wurzel: string) => seite.evaluate((w) => (window as unknown as { __veilMess: { ziele(s: string): unknown } }).__veilMess.ziele(w), wurzel) as Promise<ZielMass[]>;

// Eigene Gruppe ohne serial: ein rotes Messergebnis laesst die uebrigen Messungen weiterlaufen.
test.describe('Hilfe Optik', () => {
test.describe.configure({ mode: 'default' });
for (const modus of ['hell', 'dunkel'] as const) {
  test(`Hilfe Kontrast ${modus}: jeder Text jedes Themas mindestens 4,5 zu 1`, async () => {
    test.setTimeout(180_000);
    const seite = mitReitern(await context.newPage());
    try {
      await seite.emulateMedia({ colorScheme: modus === 'hell' ? 'light' : 'dark' });
      await seite.setViewportSize({ width: 1280, height: 800 });
      await seite.goto(`chrome-extension://${id}/hilfe.html`);
      const namen = await themenNamen(seite);
      await seite.evaluate(MESS_QUELLE);
      const fehler: string[] = [];
      let verweise = 0;
      let summe = 0;
      for (const name of namen) {
        await wechsleThema(seite, name);
        const alle = await messeTexte(seite, 'body');
        const liste = await messeTexte(seite, '#themen-liste');
        const inhalt = await messeTexte(seite, '#inhalt');
        expect(alle.length, `${modus} ${name}: zu wenige Texte`).toBeGreaterThanOrEqual(10);
        expect(liste.length, `${modus} ${name}: Texte der Themenliste`).toBeGreaterThanOrEqual(anzahlDocs);
        expect(alle.filter((t) => istThemenKnopf(t.kennung)).length, `${modus} ${name}: Themen-Knoepfe unter den Texten`).toBeGreaterThanOrEqual(anzahlDocs);
        expect(alle.some((t) => (t as TextMass & { platzhalter?: boolean }).platzhalter && t.kennung.includes('#suche')), `${modus} ${name}: Platzhalter des Suchfelds gemessen`).toBe(true);
        expect(inhalt.length, `${modus} ${name}: Texte im Inhalt`).toBeGreaterThanOrEqual(3);
        verweise += inhalt.filter((t) => t.verweis).length;
        summe += alle.length;
        for (const f of wertungTexte(alle)) fehler.push(`${modus} ${name}: ${f}`);
      }
      expect(verweise, `${modus}: Verweise im Inhalt gemessen`).toBeGreaterThanOrEqual(1);
      console.log(`hilfe kontrast ${modus}: ${namen.length} Themen, ${summe} Texte, ${verweise} Verweise im Inhalt, ${fehler.length} Fehler`);
      expect(fehler, fehler.join('\n')).toEqual([]);
    } finally {
      await seite.emulateMedia({ colorScheme: 'light' }).catch(() => {});
      await seite.close();
    }
  });
}

test('Hilfe Fingerziele bei 360 Breite: jedes Bedienelement jedes Themas mindestens 44 mal 44', async () => {
  test.setTimeout(180_000);
  const seite = mitReitern(await context.newPage());
  try {
    await seite.setViewportSize({ width: 360, height: 800 });
    await seite.goto(`chrome-extension://${id}/hilfe.html`);
    await expect(seite.locator('html')).toHaveAttribute('data-handy', '1');
    const namen = await themenNamen(seite);
    await seite.evaluate(MESS_QUELLE);
    const fehler: string[] = [];
    let summe = 0;
    let imText = 0;
    for (const name of namen) {
      await wechsleThema(seite, name);
      await expect(seite.locator('html')).toHaveAttribute('data-handy', '1');
      expect(await seite.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: waagrechtes Scrollen bei 360`).toBe(true);
      const ziele = await messeZiele(seite, 'body');
      expect(ziele.length, `${name}: zu wenige Ziele`).toBeGreaterThanOrEqual(anzahlDocs + 2);
      expect(ziele.filter((z) => istThemenKnopf(z.kennung)).length, `${name}: Themen-Knoepfe unter den Zielen`).toBeGreaterThanOrEqual(anzahlDocs);
      summe += ziele.length;
      imText += ziele.filter((z) => z.imText).length;
      for (const f of wertungZiele(ziele)) fehler.push(`Thema ${name}: ${f}`);
    }
    console.log(`hilfe ziele 360: ${namen.length} Themen, ${summe} Ziele, ${imText} Verweise im Fliesstext, ${fehler.length} zu klein`);
    expect(fehler, fehler.join('\n')).toEqual([]);
  } finally {
    await seite.close();
  }
});

type TabFokus = FokusMass & { inhalt: boolean; themen: boolean };
// Tab-Gang auf einem frischen Dokument: Fokus per Tab-Taste von vorn, bis er das Dokument verlaesst, zum ersten Element zurueckkehrt oder die Obergrenze erreicht ist.
async function tabGang(seite: Page): Promise<{ erreicht: TabFokus[]; ziele: ZielMass[] }> {
  const ziele = await messeZiele(seite, 'body');
  const erreicht: TabFokus[] = [];
  // Ein Austritt aus dem Dokument (Browserleiste) ist kein Ende; Ende erst, wenn ein schon gesehenes Element (nach Element, nicht nach Kennung) wiederkommt.
  await seite.evaluate('window.__gesehen = new WeakSet()');
  for (let i = 0; i < ziele.length + 8; i++) {
    await seite.keyboard.press('Tab');
    const f = (await seite.evaluate(`(() => {
      const e = document.activeElement;
      if (!e || e === document.body || e === document.documentElement) return { aus: true };
      if (window.__gesehen.has(e)) return { wieder: true };
      window.__gesehen.add(e);
      const f = window.__veilMess.fokus();
      return Object.assign(f, { inhalt: !!e.closest('#inhalt'), themen: !!e.closest('#themen-liste') });
    })()`)) as (TabFokus & { aus?: boolean; wieder?: boolean }) | null;
    if (!f || f.aus) continue;
    if (f.wieder) break;
    erreicht.push(f);
  }
  return { erreicht, ziele };
}

// Ein Test fuer alle sechs Faelle (hell und dunkel, Themenliste links bei 1280, oben bei 800 und 360): ein rotes Ergebnis darf die uebrigen Faelle nicht ueberspringen.
test('Hilfe Fokusring: Tab-Gang auf jedem Thema, hell und dunkel, 1280, 800 und 360 Breite, jeder Ring 2 px, Abstand 2 px, Farbe des Tokens, Kontrast mindestens 3', async () => {
  test.setTimeout(400_000);
  const fehler: string[] = [];
  for (const [modus, breite] of [['hell', 1280], ['dunkel', 1280], ['hell', 800], ['dunkel', 800], ['hell', 360], ['dunkel', 360]] as const) {
    const seite = mitReitern(await context.newPage());
    try {
      await seite.emulateMedia({ colorScheme: modus === 'hell' ? 'light' : 'dark' });
      await seite.setViewportSize({ width: breite, height: 800 });
      await seite.goto(`chrome-extension://${id}/hilfe.html`);
      if (breite === 360) await expect(seite.locator('html')).toHaveAttribute('data-handy', '1');
      const namen = await themenNamen(seite);
      let summe = 0;
      let verweisImInhalt = 0;
      for (const name of namen) {
        const m = `${modus} ${breite} ${name}`;
        await oeffneThema(seite, name);
        const { erreicht, ziele } = await tabGang(seite);
        summe += erreicht.length;
        if (name === namen[0]) console.log(`hilfe ring ${modus} ${breite} ${name}: erreicht ${erreicht.map((f) => f.kennung).join(' > ')}`);
        if (erreicht.length < anzahlDocs + 3) fehler.push(`${m}: nur ${erreicht.length} Elemente per Tab erreicht (mindestens ${anzahlDocs + 3}); erreicht: ${erreicht.map((f) => f.kennung).join(' > ')}`);
        const knoepfe = erreicht.filter((f) => f.themen && istThemenKnopf(f.kennung)).length;
        if (knoepfe < anzahlDocs) fehler.push(`${m}: nur ${knoepfe} Themen-Knoepfe per Tab erreicht (mindestens ${anzahlDocs})`);
        verweisImInhalt += erreicht.filter((f) => f.inhalt && f.kennung.startsWith('a')).length;
        for (const f of erreicht) for (const w of wertungRing(f)) fehler.push(`${m}: ${w}`);
        // Vollstaendigkeit: jedes bedienbare Ziel (nach Kennung, mit Vielfachheit) wurde im Tab-Gang erreicht
        const rest = new Map<string, number>();
        for (const z of ziele) rest.set(z.kennung, (rest.get(z.kennung) ?? 0) + 1);
        for (const f of erreicht) rest.set(f.kennung, (rest.get(f.kennung) ?? 0) - 1);
        for (const [k, n] of rest) if (n > 0) fehler.push(`${m}: ${k} nicht per Tab erreicht (${n} mal)`);
      }
      if (verweisImInhalt < 1) fehler.push(`${modus} ${breite}: kein Verweis im Inhalt per Tab erreicht`);
      console.log(`hilfe ring ${modus} ${breite}: ${namen.length} Themen, ${summe} Elemente per Tab, ${verweisImInhalt} Verweise im Inhalt`);
    } finally {
      await seite.emulateMedia({ colorScheme: 'light' }).catch(() => {});
      await seite.close();
    }
  }
  console.log(`hilfe ring: ${fehler.length} Fehler`);
  expect(fehler, fehler.join('\n')).toEqual([]);
});


});
