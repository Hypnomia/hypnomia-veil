// Chromium: Etappe 9, Schritt E9c, Bausteine in der Gestaltung "Rose" (tests/fixtures/bausteine-rose.html, nur rose.css und tokens.css).
// Gewoehnliche Testseite ohne Erweiterung; das Buendel baut tests/bausteine-server.mjs. Gemessen bei 1280 und 360 Pixel, hell und dunkel.
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { starteBausteineServer } from '../bausteine-server.mjs';

let browser: Browser;
let server: Awaited<ReturnType<typeof starteBausteineServer>>;

test.beforeAll(async () => {
  server = await starteBausteineServer();
  browser = await chromium.launch({ channel: 'chromium', headless: true });
});
test.afterAll(async () => {
  await browser?.close();
  await server?.schliesse();
});

interface Lage { breite: number; dunkel: boolean; dicht?: boolean; handy?: boolean; still?: boolean }
async function oeffne(l: Lage): Promise<{ context: BrowserContext; seite: Page }> {
  const context = await browser.newContext({
    viewport: { width: l.breite, height: 900 },
    colorScheme: l.dunkel ? 'dark' : 'light',
    reducedMotion: l.still ? 'reduce' : 'no-preference',
    hasTouch: !!l.handy,
  });
  const seite = await context.newPage();
  const q = [l.dicht ? 'luft=dicht' : '', l.handy ? 'handy=1' : ''].filter(Boolean).join('&');
  await seite.goto(`${server.url}rose.html${q ? `?${q}` : ''}`);
  await seite.waitForSelector('html[data-bereit="1"]');
  await seite.evaluate(() => document.fonts.ready);
  return { context, seite };
}
const r = <T>(s: Page, f: (r: any) => T) => s.evaluate(`(${f.toString()})(window.__r)`) as Promise<T>;
const token = (s: Page, n: string) => s.evaluate((x) => getComputedStyle(document.documentElement).getPropertyValue(x).trim(), n);

// ---- Farbrechnung (WCAG) ----
type Rgb = [number, number, number];
const lum = ([a, b, c]: Rgb) => {
  const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(a) + 0.7152 * f(b) + 0.0722 * f(c);
};
const kontrast = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const BEDIENBAR = 'button, select, input, textarea, [role="switch"], [role="radio"], [role="tab"], a[href]';
const LAGEN: Lage[] = [
  { breite: 1280, dunkel: false },
  { breite: 1280, dunkel: true },
  { breite: 360, dunkel: false },
  { breite: 360, dunkel: true },
];
const name = (l: Lage) => `${l.breite} px, ${l.dunkel ? 'dunkel' : 'hell'}${l.dicht ? ', dicht' : ''}${l.handy ? ', Handy' : ''}`;

async function alleAuf(s: Page) {
  await s.evaluate(() => { for (const k of document.querySelectorAll<HTMLButtonElement>('[aria-expanded="false"]')) k.click(); });
}

// Messpunkt je Element: Farbe des Textes oder Rands gegen den ersten deckenden Grund darunter
const MESSER = `
(() => {
  const rgb = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const misch = (v, u) => ({ r: v.r * v.a + u.r * (1 - v.a), g: v.g * v.a + u.g * (1 - v.a), b: v.b * v.a + u.b * (1 - v.a), a: 1 });
  const grund = (e) => {
    const kette = [];
    for (let x = e; x; x = x.parentElement) kette.push(getComputedStyle(x).backgroundColor);
    let g = { r: 255, g: 255, b: 255, a: 1 };
    for (const c of kette.reverse()) { const v = rgb(c); if (v.a > 0) g = misch(v, g); }
    return g;
  };
  window.__messe = { rgb, misch, grund };
})()`;

for (const l of LAGEN) {
  test(`Ziele, Ueberlappung, Scrollen (${name(l)})`, async () => {
    const { context, seite } = await oeffne(l);
    try {
      await alleAuf(seite);
      const k = await seite.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length && !e.closest('dialog:not([open])')).map((e) => {
        const b = e.getBoundingClientRect();
        return { art: `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`, text: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20), b: b.width, h: b.height, x: b.left, y: b.top, r: b.right, u: b.bottom };
      }), BEDIENBAR);
      expect(k.length).toBeGreaterThan(60);
      const arten = new Set(k.map((x) => x.art));
      for (const soll of ['button.v-knopf', 'button.v-schalter-knopf', 'button.v-stufe', 'select.v-auswahl-feld', 'button.v-wahl-karte', 'button.v-chip', 'input.v-regler-eingabe', 'input.v-feld-eingabe', 'textarea.v-feld-eingabe', 'button.v-reiter']) {
        expect(arten.has(soll), `Art ${soll} gemessen`).toBe(true);
      }
      const zuKlein = k.filter((x) => x.b < 43.99 || x.h < 43.99);
      expect(zuKlein.map((x) => `${x.art} "${x.text}" ${x.b.toFixed(1)}x${x.h.toFixed(1)}`)).toEqual([]);
      const ueber: string[] = [];
      for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) {
        const a = k[i]!, c = k[j]!;
        const dx = Math.min(a.r, c.r) - Math.max(a.x, c.x), dy = Math.min(a.u, c.u) - Math.max(a.y, c.y);
        if (dx > 0.5 && dy > 0.5) ueber.push(`${a.art} "${a.text}" / ${c.art} "${c.text}"`);
      }
      expect(ueber).toEqual([]);
      const breiter = await seite.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(breiter, 'waagrechtes Scrollen').toBeLessThanOrEqual(0);
    } finally { await context.close(); }
  });
}

test('Handy: bedienbare Ziele mindestens 48 mal 48, dichte Anordnung haelt 44', async () => {
  for (const l of [{ breite: 360, dunkel: false, handy: true }, { breite: 1280, dunkel: false, dicht: true }] as Lage[]) {
    const { context, seite } = await oeffne(l);
    try {
      await alleAuf(seite);
      const mindest = l.handy ? 47.99 : 43.99;
      const k = await seite.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length && !e.closest('dialog:not([open])')).map((e) => {
        const b = e.getBoundingClientRect();
        return { art: e.className, b: b.width, h: b.height };
      }), BEDIENBAR);
      const klein = k.filter((x) => x.b < mindest || x.h < mindest).map((x) => `${x.art} ${x.b.toFixed(1)}x${x.h.toFixed(1)}`);
      expect(klein, name(l)).toEqual([]);
    } finally { await context.close(); }
  }
});

const FOKUS_LAGEN: Lage[] = [...LAGEN.slice(0, 2), { breite: 360, dunkel: false }, { breite: 1280, dunkel: false, dicht: true }, { breite: 360, dunkel: false, handy: true }];
for (const l of FOKUS_LAGEN) {
  test(`Fokusring 2 px, Abstand 2 px, Farbe f-fokus, Masse aendern sich nicht (${name(l)})`, async () => {
    const { context, seite } = await oeffne(l);
    try {
      await alleAuf(seite);
      const fokus = await token(seite, '--v-f-fokus');
      const ziele = await seite.locator(BEDIENBAR).evaluateAll((es) => es.filter((e) => e.getClientRects().length && !e.closest('dialog:not([open])') && !(e as HTMLButtonElement).disabled).length);
      expect(ziele).toBeGreaterThan(50);
      const schlecht: string[] = [];
      const gut = new Set<string>();
      let gesehen = 0;
      await seite.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      for (let i = 0; i < ziele + 5 && gesehen < ziele; i++) {
        await seite.keyboard.press('Tab');
        const m = await seite.evaluate((f) => {
          const e = document.activeElement as HTMLElement;
          if (!e || e === document.body || e.closest('dialog:not([open])')) return null;
          const cs = getComputedStyle(e);
          const probe = document.createElement('i'); probe.style.color = f; document.body.append(probe);
          const soll = getComputedStyle(probe).color; probe.remove();
          const vor = e.getBoundingClientRect();
          return { art: `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}@${e.closest('[data-fall]')?.getAttribute('data-fall')}`, breite: cs.outlineWidth, stil: cs.outlineStyle, abstand: cs.outlineOffset, farbe: cs.outlineColor, soll, b: vor.width, h: vor.height };
        }, fokus);
        if (!m) continue;
        gesehen++;
        // Breite, Abstand, Stil und Farbe gelten fuer jedes Element gleich, auch an Zeilen und Karten (keine Ausnahme fuer eine Huelle)
        const ok = m.stil === 'solid' && m.breite === '2px' && m.abstand === '2px' && m.farbe === m.soll;
        if (ok) gut.add(m.art);
        // Ein Zeitfeld hat mehrere Tab-Halte (Stunde, Minute); es zaehlt, dass der Ring an mindestens einem sichtbar ist
        if (!ok && !m.art.startsWith('input.v-feld-eingabe@feldZeit')) schlecht.push(`${m.art}: ${m.stil} ${m.breite} ${m.abstand} ${m.farbe}`);
        const nach = await seite.evaluate(() => { const b = document.activeElement!.getBoundingClientRect(); return [b.width, b.height]; });
        if (Math.abs(nach[0]! - m.b) > 0.01 || Math.abs(nach[1]! - m.h) > 0.01) schlecht.push(`${m.art}: Mass aendert sich`);
      }
      expect(gesehen).toBeGreaterThan(40);
      expect(gut.has(`input.v-feld-eingabe@feldZeit`)).toBe(true);
      expect(schlecht).toEqual([]);
    } finally { await context.close(); }
  });
}

for (const l of LAGEN) {
  test(`Kontrast: Text mindestens 4,5, Bedienrand mindestens 3, auch gesperrt und beim Hover (${name(l)})`, async () => {
    const { context, seite } = await oeffne(l);
    try {
      await alleAuf(seite);
      await seite.evaluate(MESSER);
      const text = await seite.evaluate(() => {
        const M = (window as any).__messe;
        const aus: Array<{ w: string; k: number }> = [];
        const walker = document.createTreeWalker(document.getElementById('wurzel')!, NodeFilter.SHOW_TEXT);
        const gesehen = new Set<Element>();
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const e = n.parentElement!;
          if (!n.textContent!.trim() || gesehen.has(e) || !e.getClientRects().length || e.closest('dialog:not([open])') || e.closest('[data-fall="vorschau"]')) continue;
          gesehen.add(e);
          const cs = getComputedStyle(e);
          const v = M.rgb(cs.color), g = M.grund(e), f = M.misch(v, g);
          const lum = (c: any) => { const h = (x: number) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }; return 0.2126 * h(c.r) + 0.7152 * h(c.g) + 0.0722 * h(c.b); };
          const [hi, lo] = [lum(f), lum(g)].sort((a, b) => b - a);
          aus.push({ w: `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} "${n.textContent!.trim().slice(0, 18)}"`, k: (hi! + 0.05) / (lo! + 0.05) });
        }
        return aus;
      });
      expect(text.length).toBeGreaterThan(80);
      const knapp = Math.min(...text.map((x) => x.k));
      test.info().annotations.push({ type: 'knappster Textkontrast', description: `${name(l)}: ${knapp.toFixed(2)}` });
      expect(text.filter((x) => x.k < 4.5).map((x) => `${x.w} ${x.k.toFixed(2)}`)).toEqual([]);
      const rand = await seite.evaluate((sel) => {
        const M = (window as any).__messe;
        const aus: Array<{ w: string; k: number }> = [];
        const arten = new Set<string>();
        const lum = (c: any) => { const h = (x: number) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }; return 0.2126 * h(c.r) + 0.7152 * h(c.g) + 0.0722 * h(c.b); };
        for (const e of document.querySelectorAll<HTMLElement>(sel)) {
          if (!e.getClientRects().length || e.closest('dialog:not([open])') || e.closest('[data-fall="vorschau"]')) continue;
          const cs = getComputedStyle(e);
          if (cs.borderTopWidth === '0px' || cs.borderTopStyle === 'none') continue;
          const klasse = String(e.className).split(' ')[0];
          const zustand = `${e.tagName.toLowerCase()}.${klasse}${e.matches('.v-knopf') ? `[${e.getAttribute('data-art')}]` : ''}${(e as any).disabled ? '/gesperrt' : ''}${e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-pressed') === 'true' ? '/gewaehlt' : ''}`;
          const v = M.rgb(cs.borderTopColor), g = M.grund(e.parentElement!), f = M.misch(v, g);
          // Feste Liste der Raender, die absichtlich transparent sind: Text-Knopf, Reiter, Aufklapper-Kopf und Kachel zeigen ihre Flaeche nur ueber Text, Zeichen, Bild und Fokusring
          const unsichtbarOk = e.matches('.v-knopf[data-art="text"], .v-reiter, .v-auf-kopf, .v-vorschau-kachel');
          if (v.a === 0) { if (!unsichtbarOk) aus.push({ w: `${zustand} (Rand unsichtbar)`, k: 0 }); continue; }
          arten.add(zustand);
          const [hi, lo] = [lum(f), lum(g)].sort((a, b) => b - a);
          aus.push({ w: zustand, k: (hi! + 0.05) / (lo! + 0.05) });
        }
        return { aus, arten: [...arten] };
      }, `${BEDIENBAR}, .v-bahn`);
      // Alle verlangten Arten und Zustaende sind in der Messung
      for (const soll of ['button.v-knopf[still]', 'button.v-knopf[umriss]', 'button.v-knopf[voll]', 'button.v-wahl-karte', 'button.v-wahl-karte/gewaehlt', 'button.v-wahl-karte/gesperrt', 'button.v-chip', 'button.v-chip/gewaehlt', 'button.v-chip/gesperrt', 'button.v-stufe', 'input.v-feld-eingabe', 'select.v-auswahl-feld', 'span.v-bahn']) {
        expect(rand.arten, `Randmessung enthaelt ${soll}`).toContain(soll);
      }
      expect(rand.aus.length).toBeGreaterThan(30);
      test.info().annotations.push({ type: 'knappster Randkontrast', description: `${name(l)}: ${Math.min(...rand.aus.map((x) => x.k)).toFixed(2)}` });
      expect(rand.aus.filter((x) => x.k < 2.99 || x.w.includes('unsichtbar')).map((x) => `${x.w} ${x.k.toFixed(2)}`)).toEqual([]);
    } finally { await context.close(); }
  });
}

test('Kontrast beim Hover: Knopf, Chip, Karte und Reiter bleiben bei 4,5', async () => {
  for (const dunkel of [false, true]) {
    const { context, seite } = await oeffne({ breite: 1280, dunkel });
    try {
      await seite.evaluate(MESSER);
      for (const sel of ['.v-knopf[data-art="umriss"]:not(:disabled)', '.v-knopf[data-art="still"]:not(:disabled)', '.v-knopf[data-art="voll"]:not(:disabled)', '.v-knopf[data-art="text"]:not(:disabled)', '.v-chip:not([aria-pressed="true"]):not(:disabled)', '.v-wahl-karte:not([aria-checked="true"]):not(:disabled)', '.v-reiter[aria-selected="false"]']) {
        const ziel = seite.locator(sel).first();
        await ziel.scrollIntoViewIfNeeded();
        await ziel.hover();
        const k = await ziel.evaluate((e) => {
          const M = (window as any).__messe;
          const lum = (c: any) => { const h = (x: number) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }; return 0.2126 * h(c.r) + 0.7152 * h(c.g) + 0.0722 * h(c.b); };
          const g = M.grund(e), f = M.misch(M.rgb(getComputedStyle(e).color), g);
          const [hi, lo] = [lum(f), lum(g)].sort((a, b) => b - a);
          return { k: (hi! + 0.05) / (lo! + 0.05), hover: e.matches(':hover') };
        });
        expect(k.hover, `${sel} unter der Maus`).toBe(true);
        expect(k.k, `${sel} ${dunkel ? 'dunkel' : 'hell'}`).toBeGreaterThanOrEqual(4.5);
      }
    } finally { await context.close(); }
  }
});

test('Fehlerfarbe: f-fehler als Text mindestens 4,5 auf Grund, Flaeche, Puder und Blase (hell und dunkel)', async () => {
  for (const dunkel of [false, true]) {
    const { context, seite } = await oeffne({ breite: 1280, dunkel });
    try {
      const w = await seite.evaluate(() => {
        const pr = (n: string) => { const p = document.createElement('i'); p.style.color = `var(${n})`; document.body.append(p); const c = getComputedStyle(p).color.match(/[\d.]+/g)!.map(Number); p.remove(); return c.slice(0, 3); };
        return { fehler: pr('--v-f-fehler'), grund: ['--v-f-grund', '--v-f-flaeche', '--v-f-puder', '--v-f-puder-zart', '--v-f-blase'].map(pr) };
      });
      for (const g of w.grund) expect(kontrast(w.fehler as Rgb, g as Rgb)).toBeGreaterThanOrEqual(4.5);
    } finally { await context.close(); }
  }
});

test('Schrift: Gruppen- und Dialogtitel in VEIL Serif, alles andere in VEIL Sans, die Schriften sind geladen', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    await seite.evaluate(() => { document.querySelector<HTMLButtonElement>('#dialog-auf')?.click(); });
    const m = await seite.evaluate(() => {
      const fam = (e: Element) => getComputedStyle(e).fontFamily.split(',')[0]!.replace(/["']/g, '').trim();
      const titel = [...document.querySelectorAll('.v-gruppe-titel, .v-dialog-titel')].map(fam);
      const sonst = new Set<string>();
      const walker = document.createTreeWalker(document.getElementById('wurzel')!, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement!;
        if (!n.textContent!.trim() || e.closest('.v-gruppe-titel, .v-dialog-titel') || !e.getClientRects().length || e.closest('[data-fall="vorschau"]') && e.closest('.v-vorschau-flaeche')) continue;
        sonst.add(fam(e));
      }
      const geladen = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, ''));
      return { titel, sonst: [...sonst], geladen };
    });
    expect(m.titel.length).toBeGreaterThanOrEqual(3);
    expect(new Set(m.titel)).toEqual(new Set(['VEIL Serif']));
    expect(m.sonst).toEqual(['VEIL Sans']);
    expect(m.geladen).toEqual(expect.arrayContaining(['VEIL Serif', 'VEIL Sans']));
  } finally { await context.close(); }
});

test('Ecken: 8 oder 16 Pixel oder runde Formen an der festen Liste, nie freie Werte', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    await alleAuf(seite);
    const steuer = await token(seite, '--v-ecke-steuer'), flaeche = await token(seite, '--v-ecke-flaeche');
    expect([steuer, flaeche]).toEqual(['8px', '16px']);
    const falsch = await seite.evaluate(([s, f]) => {
      const aus: string[] = [];
      const rund = ['v-bahn', 'v-haken', 'v-zustand-zeichen', 'v-vorschau-punkt-marke', 'v-fortschritt', 'v-knopf-ring', 'v-meldung-ring'];
      for (const e of document.querySelectorAll<HTMLElement>('#wurzel *')) {
        if (!e.getClientRects().length || e.closest('svg')) continue;
        const rr = getComputedStyle(e).borderTopLeftRadius;
        if (rr === '0px') continue;
        const k = String(e.className).split(' ');
        const rundOk = k.some((c) => rund.includes(c)) && parseFloat(rr) >= 8;
        if (rr !== s && rr !== f && !rundOk) aus.push(`${e.tagName.toLowerCase()}.${k[0]} ${rr}`);
      }
      return aus;
    }, [steuer, flaeche]);
    expect(falsch).toEqual([]);
    // Bei Fokus bleiben Radius 8 px und Schatten none (die alte Regel input[type=range]:focus-visible in tokens.css gibt sonst 999px)
    for (const sel of ['.v-regler-eingabe:visible', '.v-auswahl-feld:visible', '.v-feld-eingabe:visible']) {
      const e = seite.locator(sel).first();
      await e.scrollIntoViewIfNeeded();
      await seite.keyboard.press('Tab');
      await e.focus();
      const m = await e.evaluate((x) => ({ fv: x.matches(':focus-visible'), rr: getComputedStyle(x).borderTopLeftRadius, bs: getComputedStyle(x).boxShadow }));
      expect(m.fv, `${sel} hat Tastaturfokus`).toBe(true);
      expect(m.rr, `${sel} Radius bei Fokus`).toBe('8px');
      expect(m.bs, `${sel} Schatten bei Fokus`).toBe('none');
    }
    // Gesperrte Elemente: Regler, Auswahlfeld, Feld, Chip, Karte behalten die Ecke der Steuerelemente
    const gesperrt = await seite.evaluate(() => [...document.querySelectorAll<HTMLElement>('input[type=range]:disabled, select:disabled, input:disabled, .v-chip:disabled, .v-wahl-karte:disabled, .v-wahl-karte[aria-disabled=true]')].filter((x) => x.getClientRects().length).map((x) => `${x.className.split(' ')[0]} ${getComputedStyle(x).borderTopLeftRadius}`));
    expect(gesperrt.length).toBeGreaterThan(3);
    expect(gesperrt.filter((x) => !x.endsWith(' 8px') && !x.endsWith(' 16px'))).toEqual([]);
  } finally { await context.close(); }
});

test('Schalter: Klick, Leertaste und Enter schalten, Bahn 44 mal 24, der Knopf wandert um 20', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const knopf = seite.locator('[data-fall="schalter"] .v-schalter-knopf');
    const bahn = knopf.locator('.v-bahn');
    const bb = await bahn.boundingBox();
    expect([Math.round(bb!.width), Math.round(bb!.height)]).toEqual([44, 24]);
    const wo = () => bahn.evaluate((e) => new DOMMatrix(getComputedStyle(e, '::after').transform).m41);
    expect(await knopf.getAttribute('aria-checked')).toBe('false');
    const aus = await wo();
    await knopf.click();
    expect(await knopf.getAttribute('aria-checked')).toBe('true');
    await seite.waitForTimeout(400);
    expect(Math.round((await wo()) - aus)).toBe(20);
    await knopf.focus();
    await seite.keyboard.press('Space');
    expect(await knopf.getAttribute('aria-checked')).toBe('false');
    await seite.keyboard.press('Enter');
    expect(await knopf.getAttribute('aria-checked')).toBe('true');
    const protokoll = await r(seite, (x) => x.log.filter((e: any) => e.von === 'schalter').length);
    expect(protokoll).toBe(3);
    // gesperrt: kein Schalten
    const g = seite.locator('[data-fall="gesperrt"] .v-schalter-knopf');
    expect(await g.isDisabled()).toBe(true);
    await g.click({ force: true });
    expect(await g.getAttribute('aria-checked')).toBe('false');
  } finally { await context.close(); }
});

test('Regler: Hoehe mindestens Ziel, Pfeiltasten aendern den Wert, Pixelprobe der Fuellung und des Griffs', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const regler = seite.locator('.v-regler-eingabe:visible').first();
    await regler.scrollIntoViewIfNeeded();
    const b = await regler.boundingBox();
    expect(b!.height).toBeGreaterThanOrEqual(44);
    const vor = await regler.inputValue();
    await regler.focus();
    await seite.keyboard.press('ArrowRight');
    await seite.keyboard.press('ArrowRight');
    expect(await regler.inputValue()).not.toBe(vor);
    await seite.keyboard.press('Home');
    const min = Number(await regler.getAttribute('min')), max = Number(await regler.getAttribute('max'));
    await regler.evaluate((e: HTMLInputElement, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, min + (max - min) / 2);
    await regler.evaluate((e) => (e as HTMLElement).blur());
    await seite.evaluate(MESSER);
    const grundRgb = await regler.evaluate((e) => { const g = (window as any).__messe.grund(e.parentElement); return [g.r, g.g, g.b].map(Math.round); });
    const bild = await regler.screenshot();
    const px = await seite.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
      const mitte = Math.floor(img.height / 2);
      const holeX = (x: number) => [...g.getImageData(x, mitte, 1, 1).data.slice(0, 3)];
      return { b: img.width, links: holeX(Math.floor(img.width * 0.15)), rechts: holeX(Math.floor(img.width * 0.85)) };
    }, bild.toString('base64'));
    const farbe = async (n: string) => seite.evaluate((x) => { const p = document.createElement('i'); p.style.color = `var(${x})`; document.body.append(p); const c = getComputedStyle(p).color.match(/[\d.]+/g)!.map(Number).slice(0, 3); p.remove(); return c; }, n);
    const akzent = await farbe('--v-f-akzent'), steuer = await farbe('--v-f-linie-steuer');
    const nah = (a: number[], c: number[]) => a.every((v, i) => Math.abs(v - c[i]!) <= 6);
    expect(nah(px.links, akzent), `links ${px.links} gegen ${akzent}`).toBe(true);
    expect(nah(px.rechts, steuer), `rechts ${px.rechts} gegen ${steuer}`).toBe(true);
    // Spur 4 px und Griff 20 px aus den Pixeln: Spaltenlaeufe in der Fuellfarbe (links) und in der Flaechenfarbe (Griff)
    const mass = await seite.evaluate(async ([b64, a, f, gr]) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
      const nah = (d: Uint8ClampedArray, x: number[]) => [0, 1, 2].every((i) => Math.abs(d[i]! - x[i]!) <= 6);
      const lauf = (x: number, farbe: number[]) => { let n = 0; for (let y = 0; y < img.height; y++) if (nah(g.getImageData(x, y, 1, 1).data, farbe)) n++; return n; };
      const spur = lauf(Math.floor(img.width * 0.15), a as number[]);
      // Der Griff sitzt bei der Mitte: die breiteste Spalte mit Flaechenfarbe oder Akzentrand
      let hoechst = 0, besteX = -1, besterOben = -1, besterUnten = -1;
      for (let x = Math.floor(img.width * 0.4); x < Math.floor(img.width * 0.6); x++) {
        let oben = -1, unten = -1;
        for (let y = 0; y < img.height; y++) { const d = g.getImageData(x, y, 1, 1).data; if (nah(d, a as number[]) || nah(d, f as number[])) { if (oben < 0) oben = y; unten = y; } }
        if (oben >= 0 && unten - oben + 1 > hoechst) { hoechst = unten - oben + 1; besteX = x; besterOben = oben; besterUnten = unten; }
      }
      // N6: Ring von 1 bis 6 Pixeln ausserhalb des Griffs (oben und unten): nur die Farbe des Grundes (faengt jeden Schatten des alten Griffs)
      const nahG = (d: Uint8ClampedArray, x: number[]) => [0, 1, 2].every((i) => Math.abs(d[i]! - x[i]!) <= 3);
      const ring: string[] = [];
      for (let k = 1; k <= 6; k++) {
        for (const y of [besterOben - k, besterUnten + k]) {
          if (y < 0 || y >= img.height) continue;
          const d = g.getImageData(besteX, y, 1, 1).data;
          if (!nahG(d, gr as number[])) ring.push(`y${y}: ${[...d].slice(0, 3)}`);
        }
      }
      const mitteD = g.getImageData(besteX, Math.round((besterOben + besterUnten) / 2), 1, 1).data;
      return { spur, griff: hoechst, ring, innen: [...mitteD].slice(0, 3), innenOk: nahG(mitteD, f as number[]) };
    }, [bild.toString('base64'), akzent, await farbe('--v-f-flaeche'), grundRgb] as const);
    expect(mass.ring, 'ausserhalb des Griffs nur der Grund (kein Schatten)').toEqual([]);
    expect(mass.innenOk, `Griff innen ${mass.innen} gegen f-flaeche`).toBe(true);
    expect(mass.spur).toBe(4);
    expect(mass.griff).toBe(20);
  } finally { await context.close(); }
});

test('Feld: Fehler setzt aria-invalid und aria-describedby, Rand f-fehler 2 px, null nimmt aria-invalid weg; die Hilfe bleibt per aria-describedby verbunden (Feld mit und ohne Hilfe)', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const eingabe = seite.locator('[data-fall="feldFehler"] .v-feld-eingabe');
    expect(await eingabe.getAttribute('aria-invalid')).toBe('true');
    const id = await eingabe.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    expect(await seite.locator(`#${id}`).textContent()).toMatch(/\w/);
    const rand = await eingabe.evaluate((e) => { const c = getComputedStyle(e); const p = document.createElement('i'); p.style.color = 'var(--v-f-fehler)'; document.body.append(p); const s = getComputedStyle(p).color; p.remove(); return { w: c.borderTopWidth, f: c.borderTopColor, soll: s }; });
    expect(rand.w).toBe('2px');
    expect(rand.f).toBe(rand.soll);
    const probe = seite.locator('[data-fall="feldProbe"] .v-feld-eingabe');
    await r(seite, (x) => x.feld.probe.setzeFehler('Test error text'));
    expect(await probe.getAttribute('aria-invalid')).toBe('true');
    expect(await probe.getAttribute('aria-describedby')).toBeTruthy();
    await r(seite, (x) => x.feld.probe.setzeFehler(null));
    expect(await probe.getAttribute('aria-invalid')).toBeNull();
    expect(await probe.getAttribute('aria-describedby')).toBeNull();
    expect(await seite.locator('[data-fall="feldProbe"] .v-feld-fehler').isVisible()).toBe(false);
    const gesperrt = seite.locator('[data-fall="feldGesperrt"] .v-feld-eingabe');
    expect(await gesperrt.isDisabled()).toBe(true);
    // N3: Feld MIT Hilfe: die Hilfe ist immer verbunden, bei Fehler steht der Fehler zuerst, null nimmt nur aria-invalid weg
    const mit = seite.locator('[data-fall="feldText"] .v-feld-eingabe');
    const hilfeId = await seite.locator('[data-fall="feldText"] .v-feld-hilfe').getAttribute('id');
    expect(hilfeId).toBeTruthy();
    expect(await mit.getAttribute('aria-describedby')).toBe(hilfeId);
    expect(await mit.getAttribute('aria-invalid')).toBeNull();
    await r(seite, (x) => x.feld.text.setzeFehler('Wrong value here'));
    const fehlerId = await seite.locator('[data-fall="feldText"] .v-feld-fehler').getAttribute('id');
    expect(await mit.getAttribute('aria-describedby')).toBe(`${fehlerId} ${hilfeId}`);
    expect(await mit.getAttribute('aria-invalid')).toBe('true');
    await r(seite, (x) => x.feld.text.setzeFehler(null));
    expect(await mit.getAttribute('aria-describedby')).toBe(hilfeId);
    expect(await mit.getAttribute('aria-invalid')).toBeNull();
    expect(await seite.locator('[data-fall="feldText"] .v-feld-fehler').count()).toBe(0);
    // Feld OHNE Hilfe: ohne Fehler kein aria-describedby
    expect(await seite.locator('[data-fall="feldProbe"] .v-feld-hilfe').count()).toBe(0);
  } finally { await context.close(); }
});

test('Dialog: modal, Fokus im Dialog, Escape schliesst, Fokus kehrt zurueck, Schleier ohne Unschaerfe', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const auf = seite.locator('#dialog-auf');
    await auf.focus();
    await auf.click();
    const d = seite.locator('dialog.v-dialog');
    expect(await d.evaluate((e: HTMLDialogElement) => e.open && e.matches(':modal'))).toBe(true);
    expect(await seite.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
    const filter = await d.evaluate((e) => { const c = getComputedStyle(e, '::backdrop'); return { f: c.backdropFilter, g: c.filter, bg: c.backgroundColor }; });
    expect(filter.f === 'none' || filter.f === '').toBe(true);
    expect(filter.g).toBe('none');
    expect(filter.bg).not.toBe('rgba(0, 0, 0, 0)');
    const t = await d.locator('.v-dialog-titel').evaluate((e) => getComputedStyle(e).fontFamily);
    expect(t).toContain('VEIL Serif');
    await seite.keyboard.press('Escape');
    expect(await d.evaluate((e: HTMLDialogElement) => e.open)).toBe(false);
    expect(await seite.evaluate(() => document.activeElement?.id)).toBe('dialog-auf');
  } finally { await context.close(); }
});

test('Reiterleiste: Pfeile, Pos1 und Ende bewegen den Fokus je Lage, genau ein tabindex 0, Enter waehlt', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    for (const [fall, vor, zurueck] of [['reiterSeite', 'ArrowDown', 'ArrowUp'], ['reiterUnten', 'ArrowRight', 'ArrowLeft']] as const) {
      const reiter = seite.locator(`[data-fall="${fall}"] .v-reiter`);
      const n = await reiter.count();
      expect(n).toBeGreaterThanOrEqual(3);
      const null0 = () => reiter.evaluateAll((es) => es.filter((e) => e.getAttribute('tabindex') === '0').length);
      expect(await null0()).toBe(1);
      const fokusIndex = () => reiter.evaluateAll((es) => es.findIndex((e) => e === document.activeElement));
      await reiter.first().focus();
      await seite.keyboard.press(vor);
      expect(await fokusIndex()).toBe(1);
      expect(await null0()).toBe(1);
      expect(await reiter.nth(1).getAttribute('tabindex')).toBe('0');
      await seite.keyboard.press('End');
      expect(await fokusIndex()).toBe(n - 1);
      await seite.keyboard.press('Home');
      expect(await fokusIndex()).toBe(0);
      await seite.keyboard.press(zurueck);
      expect(await fokusIndex()).toBe(n - 1);
      expect(await null0()).toBe(1);
      // Die Pfeile bewegen nur den Fokus, gewaehlt wird mit Enter
      const vorher = await reiter.evaluateAll((es) => es.findIndex((e) => e.getAttribute('aria-selected') === 'true'));
      expect(vorher).not.toBe(n - 1);
      await seite.keyboard.press('Enter');
      expect(await reiter.nth(n - 1).getAttribute('aria-selected')).toBe('true');
      expect(await reiter.evaluateAll((es) => es.filter((e) => e.getAttribute('aria-selected') === 'true').length)).toBe(1);
    }
  } finally { await context.close(); }
});

test('Zustand und Meldung: Zeichen je Stand, runde 28-Pixel-Felder, Fehler in f-fehler, Erfolg in f-text', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    for (const [fall, zeichen] of [['zustandAn', 'auge'], ['zustandPause', 'pause'], ['zustandOk', 'haken']] as const) {
      const z = seite.locator(`[data-fall="${fall}"] .v-zustand`);
      expect(await z.locator('.v-zustand-zeichen svg').getAttribute('data-zeichen')).toBe(zeichen);
      const m = await z.locator('.v-zustand-zeichen').evaluate((e) => { const b = e.getBoundingClientRect(); return { b: b.width, h: b.height, rr: getComputedStyle(e).borderTopLeftRadius }; });
      expect([Math.round(m.b), Math.round(m.h)]).toEqual([28, 28]);
      expect(parseFloat(m.rr)).toBeGreaterThanOrEqual(14);
    }
    const farbe = (n: string) => seite.evaluate((x) => { const p = document.createElement('i'); p.style.color = `var(${x})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }, n);
    const fehler = seite.locator('[data-fall="meldungen"] .v-meldung[data-art="fehler"]');
    expect(await fehler.getAttribute('role')).toBe('alert');
    expect(await fehler.locator('.v-meldung-text').evaluate((e) => getComputedStyle(e).color)).toBe(await farbe('--v-f-fehler'));
    expect(await fehler.locator('.v-meldung-zeichen svg').getAttribute('data-zeichen')).toBe('achtung');
    const ok = seite.locator('[data-fall="meldungen"] .v-meldung[data-art="erfolg"]');
    expect(await ok.locator('.v-meldung-text').evaluate((e) => getComputedStyle(e).color)).toBe(await farbe('--v-f-text'));
    expect(await ok.locator('.v-meldung-zeichen svg').getAttribute('data-zeichen')).toBe('haken');
    const laedt = seite.locator('[data-fall="meldungen"] .v-meldung[data-art="laedt"] .v-meldung-ring');
    expect(await laedt.count()).toBe(1);
    // N12: das Zeichen jeder der sechs Arten
    const soll: Record<string, string | null> = { hinweis: 'info', fehler: 'achtung', erfolg: 'haken', gesperrt: 'schloss', leer: null, laedt: null };
    for (const [art, z] of Object.entries(soll)) {
      const m = seite.locator(`[data-fall="meldungen"] .v-meldung[data-art="${art}"]`);
      expect(await m.count(), `Meldung ${art} vorhanden`).toBe(1);
      const svg = m.locator('.v-meldung-zeichen svg');
      if (z) expect(await svg.getAttribute('data-zeichen'), `Zeichen der Meldung ${art}`).toBe(z);
      else expect(await svg.count(), `Meldung ${art} ohne Zeichen`).toBe(0);
    }
    expect(await seite.locator('[data-fall="meldungen"] .v-meldung[data-art="laedt"] .v-meldung-ring').count()).toBe(1);
  } finally { await context.close(); }
});

test('Reduzierte Bewegung: Uebergaenge nur noch opacity, die Ringe stehen', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false, still: true });
  try {
    const m = await seite.evaluate(() => {
      const aus: string[] = [];
      for (const sel of ['.v-knopf', '.v-chip', '.v-wahl-karte', '.v-schalter-knopf .v-bahn', '.v-reiter', '.v-feld-eingabe', '.v-stufe']) {
        const e = document.querySelector(sel);
        if (!e) { aus.push(`${sel} fehlt`); continue; }
        const tp = getComputedStyle(e).transitionProperty;
        if (tp !== 'opacity') aus.push(`${sel}: ${tp}`);
      }
      const ring = document.querySelector('.v-knopf-ring');
      const an = ring ? getComputedStyle(ring).animationName : 'kein Ring';
      return { aus, an };
    });
    expect(m.aus).toEqual([]);
    expect(m.an).toBe('none');
  } finally { await context.close(); }
  const { context: c2, seite: s2 } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const an = await s2.evaluate(() => getComputedStyle(document.querySelector('.v-knopf-ring')!).animationName);
    expect(an).toBe('v-ring-dreht');
  } finally { await c2.close(); }
});

test('Dunkel: Seitengrund gleich dunklem f-grund; hell gleich hellem', async () => {
  for (const dunkel of [false, true]) {
    const { context, seite } = await oeffne({ breite: 1280, dunkel });
    try {
      const m = await seite.evaluate(() => {
        const p = document.createElement('i'); p.style.color = 'var(--v-f-grund)'; document.body.append(p); const soll = getComputedStyle(p).color; p.remove();
        return { ist: getComputedStyle(document.body).backgroundColor, soll, hex: getComputedStyle(document.documentElement).getPropertyValue('--v-f-grund').trim().toLowerCase() };
      });
      expect(m.ist).toBe(m.soll);
      expect(m.hex).toBe(dunkel ? '#131114' : '#fff1f5');
    } finally { await context.close(); }
  }
});

test('Keine Regel aus bausteine.css auf der Rose-Seite, nur tokens.css und rose.css', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    const blaetter = await seite.evaluate(() => [...document.styleSheets].map((s) => (s.href ?? 'inline').split('/').pop()));
    expect(blaetter.filter((x) => x !== 'inline').sort()).toEqual(['rose.css', 'tokens.css']);
    const alt = await seite.evaluate(() => [...document.querySelectorAll('.v-baustein')].length);
    expect(alt).toBeGreaterThan(5);
  } finally { await context.close(); }
});

test('Dialog: ist das Element, das vorher den Fokus hatte, aus dem Dokument entfernt, schliesst der Dialog ohne Fehler und der Fokus liegt im Dokument', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  const fehler: string[] = [];
  seite.on('pageerror', (e) => fehler.push(e.message));
  try {
    await seite.evaluate(() => {
      const t = document.createElement('button');
      t.id = 'fluechtig'; t.textContent = 'Short lived';
      document.getElementById('wurzel')!.append(t);
      t.focus();
      // Fehler in der Seite sammeln (der close-Horcher laeuft nach Escape, ein pageerror kommt spaeter an) und auf das close-Ereignis warten
      (window as any).__fehler = [];
      (window as any).__geschlossen = false;
      window.addEventListener('error', (e) => (window as any).__fehler.push(e.message));
      document.querySelector('dialog.v-dialog')!.addEventListener('close', () => { (window as any).__geschlossen = true; });
    });
    expect(await seite.evaluate(() => document.activeElement?.id)).toBe('fluechtig');
    await r(seite, (x) => x.dialogHandle.oeffne());
    expect(await seite.locator('dialog.v-dialog').evaluate((e: HTMLDialogElement) => e.open)).toBe(true);
    await seite.evaluate(() => document.getElementById('fluechtig')!.remove());
    await seite.keyboard.press('Escape');
    await seite.waitForFunction(() => (window as any).__geschlossen === true);
    await seite.waitForTimeout(300);
    expect(await seite.locator('dialog.v-dialog').evaluate((e: HTMLDialogElement) => e.open)).toBe(false);
    expect(await seite.evaluate(() => !!document.activeElement && document.documentElement.contains(document.activeElement))).toBe(true);
    fehler.push(...(await seite.evaluate(() => (window as any).__fehler as string[])));
    expect(fehler).toEqual([]);
  } finally { await context.close(); }
});

test('Druck aendert die Masse nicht: Knopf (vier Arten), Chip, Stufe, Wahlkarte, Reiter, Rechteck vor, waehrend und nach dem Druecken gleich', async () => {
  const { context, seite } = await oeffne({ breite: 1280, dunkel: false });
  try {
    await alleAuf(seite);
    const ziele = [
      '[data-fall="knopfArten"] .v-knopf[data-art="umriss"]', '[data-fall="knopfArten"] .v-knopf[data-art="voll"]',
      '[data-fall="knopfArten"] .v-knopf[data-art="still"]', '[data-fall="knopfArten"] .v-knopf[data-art="text"]',
      '.v-chip:not(:disabled)', '.v-stufe:not(:disabled)', '.v-wahl-karte:not(:disabled)', '[data-fall="reiterSeite"] .v-reiter:nth-child(2)',
    ];
    const kasten = (sel: string) => seite.locator(sel).first().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; });
    for (const sel of ziele) {
      const e = seite.locator(sel).first();
      await e.scrollIntoViewIfNeeded();
      const vor = await kasten(sel);
      const b = (await e.boundingBox())!;
      await seite.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await seite.mouse.down();
      const waehrend = await kasten(sel);
      const gedrueckt = await e.evaluate((x) => x.matches(':active'));
      await seite.mouse.up();
      await seite.waitForTimeout(350);
      const nach = await kasten(sel);
      expect(gedrueckt, `${sel} ist gedrueckt`).toBe(true);
      for (let i = 0; i < 4; i++) {
        expect(Math.abs(waehrend[i]! - vor[i]!), `${sel} waehrend des Druecks, Wert ${i}`).toBeLessThanOrEqual(0.01);
        expect(Math.abs(nach[i]! - vor[i]!), `${sel} nach dem Druecken, Wert ${i}`).toBeLessThanOrEqual(0.01);
      }
      await seite.mouse.move(0, 0);
    }
  } finally { await context.close(); }
});

test('Vorschau-Kachel: die Textfarbe ist f-text-leise (hell und dunkel), damit currentColor eines Platzhalters weder schwarz noch weiss wird', async () => {
  for (const dunkel of [false, true]) {
    const { context, seite } = await oeffne({ breite: 1280, dunkel });
    try {
      const m = await seite.evaluate(() => {
        const kachel = document.querySelector('.v-vorschau-kachel');
        const p = document.createElement('i'); p.style.color = 'var(--v-f-text-leise)'; document.body.append(p);
        const soll = getComputedStyle(p).color; p.remove();
        return { ist: kachel ? getComputedStyle(kachel).color : null, soll };
      });
      expect(m.ist, `Kachel gefunden (${dunkel ? 'dunkel' : 'hell'})`).not.toBeNull();
      expect(m.ist).toBe(m.soll);
    } finally { await context.close(); }
  }
});
