// Chromium: Kostprobe der Schau gesperrter Stile (Demo-Bauplan 322 Abschnitt 5.3 und 6, Auftrag A2, Regeln K2 und K3, E5 und F9). Zwei Baue wie in kern.spec.ts: der Standard-Testbau
// (im Gesamtlauf mit synthetischen Kostprobe-Bildern: gruenes Gesicht, gelbe Scheibe als Sticker) und der Bau ohne Bilder (VEIL_AUSGABE_OHNE_KERN, Standard .output-test-ohnekern).
// Mit: die Schau malt die Kostprobe (Pixel der Gesichts- und der Sticker-Flaeche haben die Testfarben, nicht die des Platzhalters); ohne: der Platzhalter. K3: eine Webseite kommt per fetch
// und img nicht an die Dateien, kein web_accessible_resources, kein Content-Script-Bundle kennt `kostprobe`. F9: der Bau enthaelt genau die Bilder aus der Liste (SHA-256), der Bau ohne Ordner keine.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { BEISPIELE } from '../../src/beispiel';
import { vervollstaendige } from '../../src/einstellungen';
import { FARBEN } from '../../src/oberflaeche/design/werte';
import { rechneVorschau } from '../../src/oberflaeche/vorschau/rechnung';
import { mitReitern, reiter } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const mitBau = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const ohneBau = path.join(wurzel, process.env.VEIL_AUSGABE_OHNE_KERN ?? '.output-test-ohnekern', 'chrome-mv3');
const PFLICHT = process.env.VEIL_KOSTPROBE_PFLICHT === '1'; // Gesamtlauf: ein fehlender Bau oder fremde Bilder sind rot statt uebersprungen
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
// Die Testfarben von scripts/pack/baue-kostprobe-test.mjs (KOSTPROBE_TEST_GESICHT und KOSTPROBE_TEST_STICKER)
const TEST_GESICHT = [30, 190, 60];
const TEST_STICKER = [250, 220, 0];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PLATZ_GESICHT = hex(FARBEN['rosa-500']);
const nah = (a: number[], b: number[], toleranz: number) => a.every((v, i) => Math.abs(v - b[i]!) <= toleranz);

// Die Liste, gegen die der Bau geprueft hat: im Gesamtlauf die Testliste, sonst die im Repo.
const listeDatei = process.env.VEIL_KOSTPROBE_LISTE ? path.resolve(process.env.VEIL_KOSTPROBE_LISTE) : path.join(wurzel, 'data/kostprobe.json');
const liste = JSON.parse(readFileSync(listeDatei, 'utf8')) as { bilder: { rolle: string; datei: string; sha256: string }[] };

const FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 };
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ALLE = ['eyes', 'mouth', 'face', 'head', ...BEDECKBAR];
const zonen = (an: string[]) => Object.fromEntries(ALLE.map((n) => [n, BEDECKBAR.includes(n) ? { an: an.includes(n), bedeckt: true } : { an: an.includes(n) }]));
const GESICHT_AN = zonen(['face', 'breast', 'genitals', 'buttocks']);
const HINTERGRUND_SCHLUESSEL = ['ledger', 'ledgerMinute', 'steigerung', 'gesichterStand', 'besuchZeitplan', 'besuchZuletzt', 'meldungStand', 'blitzZeitplan'];

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

interface Lauf {
  context: BrowserContext;
  id: string;
  profil: string;
}
async function starte(erweiterung: string): Promise<Lauf> {
  const profil = await mkdtemp(path.join(tmpdir(), 'veil-kostprobe-'));
  const context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  return { context, id: new URL(worker.url()).host, profil };
}
async function beende(l: Lauf | null): Promise<void> {
  await l?.context.close();
  if (l) await rm(l.profil, { recursive: true, force: true });
}
const lies = (s: Page, k: string | null) => s.evaluate((x) => (globalThis as any).chrome.storage.local.get(x), k);
const schreibe = (s: Page, o: Record<string, unknown>) => s.evaluate((x) => (globalThis as any).chrome.storage.local.set(x), o);
const entferne = (s: Page, k: string[]) => s.evaluate((x) => (globalThis as any).chrome.storage.local.remove(x), k);
const speicherAlles = async (s: Page) => {
  const a = (await lies(s, null)) as Record<string, unknown>;
  for (const k of HINTERGRUND_SCHLUESSEL) delete a[k];
  return a;
};

interface Haken { angefordert: string; gezeigt: string; bild: string; offen: boolean; stil: string; schau: boolean }
const haken = (s: Page) =>
  s.evaluate(() => {
    const t = document.querySelector('[data-veil-vorschau]')?.getAttribute('data-veil-vorschau');
    return t ? (JSON.parse(t) as Haken) : null;
  });
const schauRuht = async (s: Page) => {
  await expect.poll(async () => { const h = await haken(s); return !!h && h.schau && h.angefordert !== '' && h.gezeigt === h.angefordert; }, { timeout: 60_000 }).toBe(true);
  return (await haken(s))!;
};
// Frischer Stand ohne Pack: die Einstellungsseite auf dem Reiter "Cover style" mit Gesichtszonen und Koerperzonen an.
// `stoerung`: ein Skript vor dem Laden der Seite lenkt den Abruf der Kostprobe um (Netzfehler, 404 oder Muell statt eines Bilds), damit der Rueckfall auf den Platzhalter laeuft.
type Stoerung = { art: 'netz' | '404' | 'muell'; rollen: string[] };
async function oeffneSeite(l: Lauf, stoerung: Stoerung | null = null): Promise<Page> {
  const v = await l.context.newPage();
  await v.goto(`chrome-extension://${l.id}/hilfe.html`);
  await schreibe(v, { einstieg: FERTIG });
  await entferne(v, ['einstellungen', 'pack']);
  await schreibe(v, { einstellungen: { version: 1, preset: 'mosaik', zonen: GESICHT_AN } });
  await v.close();
  const s = mitReitern(await l.context.newPage());
  if (stoerung) {
    await s.addInitScript((st: Stoerung) => {
      const orig = window.fetch.bind(window);
      window.fetch = (eingabe: RequestInfo | URL, opt?: RequestInit) => {
        const url = eingabe instanceof Request ? eingabe.url : String(eingabe);
        const m = /\/kostprobe\/(gesicht|sticker)\.webp/.exec(url);
        if (!m || !st.rollen.includes(m[1]!)) return orig(eingabe, opt);
        const kopf = opt?.method === 'HEAD';
        if (st.art === 'netz') return Promise.reject(new TypeError('Netzfehler (Test)'));
        if (st.art === '404') return Promise.resolve(new Response('', { status: kopf ? 200 : 404 }));
        return Promise.resolve(kopf ? new Response('', { status: 200 }) : new Response(new Blob([new Uint8Array(64)], { type: 'image/webp' })));
      };
    }, stoerung);
  }
  await s.setViewportSize({ width: 1400, height: 1500 });
  await s.goto(`chrome-extension://${l.id}/options.html`);
  await reiter(s, 'Cover style');
  await expect(s.locator('#preset-karten input').first()).toBeAttached();
  return s;
}
const schauKarte = (s: Page, k: string) => s.locator(`.preset-huelle:has(#preset-${k}) .preset-schau`);

// Mittelpunkte der Flaechen mit der Behandlung `behandlung` auf dem Bild `kennung` (so, wie die Schau sie rechnet), die groesste zuerst
function mitten(preset: string, behandlung: 'mia-gesicht' | 'sticker', kennung: string): number[][] {
  const bb = BEISPIELE.find((x) => x.kennung === kennung)!;
  const r = rechneVorschau({ einstellungen: vervollstaendige({ version: 1, preset, zonen: GESICHT_AN }), pack: null, gesichter: null, bild: kennung as never, breite: bb.breite, hoehe: bb.hoehe, schau: true });
  return r.flaechen
    .filter((f) => f.behandlung === behandlung)
    .map((f) => {
      const box = behandlung === 'sticker' ? (f.wortBox === undefined ? f.box : f.wortBox) : f.box;
      const m = f.balken && behandlung === 'mia-gesicht' ? f.balken.mitte : box ? [box[0] + box[2] / 2, box[1] + box[3] / 2] : null;
      return m ? [m[0]!, m[1]!, (box ? box[2] * box[3] : 0)] : [];
    })
    .filter((m) => m.length === 3)
    .sort((a, b) => b[2]! - a[2]!);
}
// Mittelwert eines 5 x 5 Feldes im angezeigten Schau-Bild (Data-Adresse) an den Punkten
const pixelAn = (s: Page, punkte: number[][]) =>
  s.evaluate(async (pp) => {
    const kachel = (document.querySelector('.vorschau-spalte .v-vorschau-kachel img') as HTMLImageElement).src;
    const bm = await createImageBitmap(await (await fetch(kachel)).blob());
    const c = new OffscreenCanvas(bm.width, bm.height);
    const g = c.getContext('2d')!;
    g.drawImage(bm, 0, 0);
    return pp.map(([x, y]) => {
      const d = g.getImageData(Math.max(0, Math.round(x! - 2)), Math.max(0, Math.round(y! - 2)), 5, 5).data;
      const m = [0, 0, 0];
      for (let i = 0; i < 25; i++) for (let k = 0; k < 3; k++) m[k]! += d[i * 4 + k]! / 25;
      return m.map((v) => Math.round(v));
    });
  }, punkte);

const manifestVon = (bau: string) => JSON.parse(readFileSync(path.join(bau, 'manifest.json'), 'utf8')) as { web_accessible_resources?: unknown; content_scripts?: { js?: string[] }[] };
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

// ---- Bau mit Kostprobe ----
test.describe('mit Kostprobe', () => {
  let l: Lauf | null = null;
  let synthetisch = false;
  test.beforeAll(async () => {
    if (!existsSync(mitBau)) {
      expect(PFLICHT, `Testbau fehlt: ${mitBau}`).toBe(false);
      return;
    }
    if (existsSync(path.join(mitBau, 'kostprobe', 'gesicht.webp'))) {
      const { data, info } = await sharp(path.join(mitBau, 'kostprobe', 'gesicht.webp')).raw().toBuffer({ resolveWithObject: true });
      const o = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
      synthetisch = nah([data[o]!, data[o + 1]!, data[o + 2]!], TEST_GESICHT, 3);
    }
    l = await starte(mitBau);
  });
  test.afterAll(async () => beende(l));

  test('F9: der Bau enthaelt genau gesicht.webp und sticker.webp mit den SHA-256 der Liste, kein web_accessible_resources, kein Content-Script kennt kostprobe (K3)', async () => {
    test.skip(!l, 'Testbau fehlt');
    const ordner = path.join(mitBau, 'kostprobe');
    expect(existsSync(ordner), 'Bau ohne kostprobe/ (Standardordner fehlt oder VEIL_KOSTPROBE leer)').toBe(true);
    expect(readdirSync(ordner).sort()).toEqual(['gesicht.webp', 'sticker.webp']);
    for (const b of liste.bilder) expect(sha(path.join(ordner, `${b.rolle}.webp`)), b.rolle).toBe(b.sha256);
    const m = manifestVon(mitBau);
    expect(m.web_accessible_resources).toBeUndefined();
    const skripte = (m.content_scripts ?? []).flatMap((c) => c.js ?? []);
    expect(skripte.length).toBeGreaterThan(0);
    for (const j of skripte) expect(readFileSync(path.join(mitBau, j), 'utf8').toLowerCase(), j).not.toContain('kostprobe');
    // auch der Hintergrund und alle Skripte ausser der Schau-Seite, die die Kostprobe laden darf: kein Hintergrund-Bundle nennt sie
    for (const j of ['background.js']) if (existsSync(path.join(mitBau, j))) expect(readFileSync(path.join(mitBau, j), 'utf8').toLowerCase(), j).not.toContain('kostprobe');
  });

  test('E5 K3: eine Webseite erreicht die Kostprobe weder per fetch noch per img', async () => {
    test.skip(!l, 'Testbau fehlt');
    const web = await l!.context.newPage();
    try {
      await web.goto(`http://127.0.0.1:${port}/hello.html`);
      for (const rolle of ['gesicht', 'sticker']) {
        const adresse = `chrome-extension://${l!.id}/kostprobe/${rolle}.webp`;
        const r = await web.evaluate(async (u) => {
          const fetchOk = await fetch(u).then((a) => a.ok, () => false);
          const imgOk = await new Promise<boolean>((fertig) => {
            const i = new Image();
            i.onload = () => fertig(i.naturalWidth > 0);
            i.onerror = () => fertig(false);
            i.src = u;
            setTimeout(() => fertig(false), 10_000);
          });
          return { fetchOk, imgOk };
        }, adresse);
        expect(r, rolle).toEqual({ fetchOk: false, imgOk: false });
      }
    } finally {
      await web.close();
    }
  });

  test('E5 K2: die Schau malt die Kostprobe (Gesicht und Sticker), schreibt nichts in den Speicher und ruft nichts im Netz', async () => {
    test.skip(!l, 'Testbau fehlt');
    if (!synthetisch) {
      expect(PFLICHT, 'Kostprobe-Bilder des Testbaus sind nicht die synthetischen (Gesamtlauf baut sie mit baue-kostprobe-test.mjs)').toBe(false);
      test.skip(true, 'Testbau hat andere Kostprobe-Bilder als die synthetischen');
    }
    const s = await oeffneSeite(l!);
    const anfragen: string[] = [];
    s.on('request', (r) => anfragen.push(r.url()));
    try {
      await expect.poll(async () => (await haken(s))?.angefordert ?? '', { timeout: 60_000 }).not.toBe('');
      const vor = await speicherAlles(s);
      // Mias Gesicht: Stil "My face, black, words"
      await schauKarte(s, 'mia-wort').click();
      let h = await schauRuht(s);
      let m = mitten('mia-wort', 'mia-gesicht', h.bild);
      expect(m.length, 'Gesichtsflaeche in der Schau').toBeGreaterThan(0);
      let px = await pixelAn(s, m);
      expect(nah(px[0]!, TEST_GESICHT, 14), `Gesicht ${JSON.stringify(px[0])}`).toBe(true);
      expect(nah(px[0]!, PLATZ_GESICHT, 40), 'Gesicht ist der Platzhalter').toBe(false);
      // Sticker: Stil "Stickers"
      await s.locator('.vorschau-spalte .v-vorschau-zurueck').click();
      await expect.poll(async () => (await haken(s))?.schau).toBe(false);
      await schauKarte(s, 'sticker').click();
      h = await schauRuht(s);
      m = mitten('sticker', 'sticker', h.bild);
      expect(m.length, 'Sticker-Flaeche in der Schau').toBeGreaterThan(0);
      px = await pixelAn(s, m);
      expect(nah(px[0]!, TEST_STICKER, 14), `Sticker ${JSON.stringify(px[0])}`).toBe(true);
      // nichts geschrieben, nichts gesendet (K2): der Speicher ist gleich, jede Anfrage ging an die Erweiterung selbst oder war eine Data-Adresse
      expect(await speicherAlles(s)).toEqual(vor);
      const fremd = anfragen.filter((u) => !/^(chrome-extension|data|blob):/.test(u));
      expect(fremd, `Anfragen nach aussen: ${fremd.join(', ')}`).toEqual([]);
    } finally {
      await s.close();
    }
  });

  // Rueckfall: jede Stoerung beim Laden oder Dekodieren heisst Platzhalter, nie eine leere oder halb gemalte Flaeche; die andere Rolle bleibt Kostprobe
  for (const [name, stoerung] of [
    ['Netzfehler beim Abruf', { art: 'netz', rollen: ['gesicht', 'sticker'] }],
    ['Antwort 404', { art: '404', rollen: ['gesicht', 'sticker'] }],
    ['Datei ist kein Bild', { art: 'muell', rollen: ['gesicht', 'sticker'] }],
    ['nur das Gesicht gestoert', { art: 'muell', rollen: ['gesicht'] }],
    ['nur der Sticker gestoert', { art: 'netz', rollen: ['sticker'] }],
  ] as [string, Stoerung][]) {
    test(`E5 Rueckfall (${name}): die Schau malt den Platzhalter der gestoerten Rolle, die Flaeche ist deckend`, async () => {
      test.skip(!l, 'Testbau fehlt');
      if (!synthetisch) {
        expect(PFLICHT, 'Kostprobe-Bilder des Testbaus sind nicht die synthetischen').toBe(false);
        test.skip(true, 'Testbau hat andere Kostprobe-Bilder als die synthetischen');
      }
      const s = await oeffneSeite(l!, stoerung);
      try {
        await expect.poll(async () => (await haken(s))?.angefordert ?? '', { timeout: 60_000 }).not.toBe('');
        const gesichtGestoert = stoerung.rollen.includes('gesicht');
        const stickerGestoert = stoerung.rollen.includes('sticker');
        await schauKarte(s, 'mia-wort').click();
        let h = await schauRuht(s);
        let px = await pixelAn(s, mitten('mia-wort', 'mia-gesicht', h.bild));
        expect(px.length).toBeGreaterThan(0);
        // gestoert: Markenfarbe des Platzhalters; sonst Testfarbe der Kostprobe; in keinem Fall das Beispielbild
        expect(nah(px[0]!, gesichtGestoert ? PLATZ_GESICHT : TEST_GESICHT, 14), `Gesicht ${JSON.stringify(px[0])}`).toBe(true);
        await s.locator('.vorschau-spalte .v-vorschau-zurueck').click();
        await expect.poll(async () => (await haken(s))?.schau).toBe(false);
        await schauKarte(s, 'sticker').click();
        h = await schauRuht(s);
        px = await pixelAn(s, mitten('sticker', 'sticker', h.bild));
        expect(px.length).toBeGreaterThan(0);
        if (stickerGestoert) expect(nah(px[0]!, TEST_STICKER, 60), `Sticker ${JSON.stringify(px[0])} ist die Kostprobe`).toBe(false);
        else expect(nah(px[0]!, TEST_STICKER, 14), `Sticker ${JSON.stringify(px[0])}`).toBe(true);
      } finally {
        await s.close();
      }
    });
  }
});

// ---- Bau ohne Kostprobe ----
test.describe('ohne Kostprobe', () => {
  let l: Lauf | null = null;
  test.beforeAll(async () => {
    if (!existsSync(ohneBau)) {
      expect(PFLICHT, `Bau ohne Bilder fehlt: ${ohneBau}`).toBe(false);
      return;
    }
    l = await starte(ohneBau);
  });
  test.afterAll(async () => beende(l));

  test('F9: der Bau ohne Ordner hat kein kostprobe/, kein web_accessible_resources, die Adresse liefert nichts (K3)', async () => {
    test.skip(!l, 'Bau ohne Bilder fehlt');
    expect(existsSync(path.join(ohneBau, 'kostprobe'))).toBe(false);
    const m = manifestVon(ohneBau);
    expect(m.web_accessible_resources).toBeUndefined();
    for (const j of (m.content_scripts ?? []).flatMap((c) => c.js ?? [])) expect(readFileSync(path.join(ohneBau, j), 'utf8').toLowerCase(), j).not.toContain('kostprobe');
    const s = await l!.context.newPage();
    try {
      await s.goto(`chrome-extension://${l!.id}/options.html`);
      const ok = await s.evaluate(async (u) => fetch(u, { method: 'HEAD' }).then((a) => a.ok, () => false), `chrome-extension://${l!.id}/kostprobe/gesicht.webp`);
      expect(ok).toBe(false);
    } finally {
      await s.close();
    }
  });

  test('E5: ohne Kostprobe malt die Schau den Platzhalter (Gesicht in Markenfarbe), nie eine leere Flaeche', async () => {
    test.skip(!l, 'Bau ohne Bilder fehlt');
    if (!existsSync(path.join(ohneBau, 'beispiel', 'portraet.webp'))) {
      // Der Bau ohne Bilder (test-all) hat auch keine Beispielbilder, die Schau hat dann kein Bild; den Platzhalter pruefen die Rueckfall-Faelle im Bau mit Kostprobe.
      test.skip(true, 'Beispielbilder fehlen im Bau ohne Bilder');
    }
    const s = await oeffneSeite(l!);
    try {
      await schauKarte(s, 'mia-wort').click();
      const h = await schauRuht(s);
      const px = await pixelAn(s, mitten('mia-wort', 'mia-gesicht', h.bild));
      expect(px.length).toBeGreaterThan(0);
      expect(nah(px[0]!, PLATZ_GESICHT, 14), `Gesicht ${JSON.stringify(px[0])}`).toBe(true);
    } finally {
      await s.close();
    }
  });
});
