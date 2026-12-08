// Chromium: Wirkungs-Wachen der Demo (Entscheidung 322, Sperre des Waehlens ohne Pack). Diese Tests sind vor und nach dem Umbau gruen: was ohne Pack gespeichert ist und keine Pack-Daten
// braucht (person-mosaik, person-blur, mosaik-wort, Custom ohne Mia und Sticker), wirkt weiter genau so; Mias Gesicht und Sticker fallen wie bisher auf Mosaik. Ihre Zaehne zeigt der
// Pruefer per Mutation (zum Beispiel: Rueckschreiben auch fuer person-*, schleier.ts nimmt die rohe Wahl, `braucht` von person-blur auf 'pack').
//   F4 Bild: person-blur ohne Pack deckt die ganze Person (Raster), dazu die drei Rueckschreib-Wege (entfernePack, Abgleich mit Kurzfassung ohne Meta, Abgleich ohne alles)
//   F1 Video: person-blur und Custom ohne Pack in der Zonen-Leinwand gleich wie mit Pack, mia-wort ohne Pack malt Mosaik
//   F5 Start: von Anfang an ganze Person (ohne Haken fuer das Laden des Packs: beobachtet wird jedes Bild der Seite von der Ladung an)
//   F6 Pack bei offener Seite entfernt: das Bild ist zu keinem Zeitpunkt offen
//   F8 Erstes Pack im Browser: person-blur und Custom bleiben, mosaik wird mia-wort, gespeichertes mia-wort bleibt (Meldung wie vor der Demo)
// Dieser Testlauf faehrt mit Software-Canvas (Startargument --disable-accelerated-2d-canvas, siehe beforeAll): sonst liefert das Canvas von `lesePixel` in einigen Prozent der Seiten das Bild
// eines Software-Canvas (bitgleich gemessen, Ursache in Chromium nicht ermittelt), und der Erkenner bekommt fuer dasselbe Bild eines von zwei JPEG (gemessen 1.12.2026). Die Vergleiche bleiben streng und einmalig.
// Testbilder aus ../05 Testbilder (nie im Repo): fehlen sie, ist der Test ROT, nur mit VEIL_OHNE_TESTBILDER=1 wird er laut uebersprungen.
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { TEXT_FERTIG_STIL, TEXT_FERTIG_STIL_FACE_AUS } from '../../entrypoints/options/pack-texte';
import { DUMMY_TITEL, dummyPack, entfernePackUeberOberflaeche, importiere } from './demo-hilfen';
import { mitReitern } from './einstellungen-ordnung';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const basis = `http://127.0.0.1:${port}`;
const OHNE_TESTBILDER = process.env.VEIL_OHNE_TESTBILDER === '1';

const KOERPER = '_DSC6278.JPG';
// Dieselbe Aufnahme, vom Test auf 853 x 1280 gebracht (die Groesse, auf die `lesePixel` ein grosses Bild ohnehin verkleinert) und unter diesem Namen per context.route ausgeliefert
// (nie als Datei im Repo oder im Bilderordner). Die Hash-Vergleiche nehmen dieses Bild: das Verkleinern des 4672 x 7008 grossen Originals auf dem Canvas des Content-Scripts liefert in
// Chromium je Seite eines von zwei Eingangsbildern (gemessen in der Sonde am 1.12.2026, src/schleier/pruefung.ts `lesePixel`), und damit zwei Hashes. Ein Bild, das nicht verkleinert wird,
// gibt je Stil genau einen Hash (40 frische Seiten je Stil, Tor der Messung). Der Raster-Teil von F4 bleibt beim grossen Bild.
// Zweite Ursache (gemessen am 1.12.2026): auch beim kleinen Bild liefert das Canvas von `lesePixel` in einigen Prozent der Seiten das Bild eines Software-Canvas (bitgleich gemessen, Ursache in Chromium nicht ermittelt);
// der Erkenner bekommt dann eines von zwei JPEG (SHA 25963b3f8e in 615 von 620 Seiten, 523ec5f7ae in 5), und damit einen dritten Hash. Darum startet der Testbrowser mit
// --disable-accelerated-2d-canvas (siehe beforeAll): mit dem Schalter gibt es auch beim grossen Bild nur die Software-Eingabe.
const KLEIN = 'veil-test-klein.jpg';
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ALLE_ZONEN = ['eyes', 'mouth', 'face', 'head', ...BEDECKBAR];
const zonenNur = (an: string[]): Record<string, { an: boolean; bedeckt?: boolean }> =>
  Object.fromEntries(ALLE_ZONEN.map((n) => [n, BEDECKBAR.includes(n) ? { an: an.includes(n), bedeckt: true } : { an: an.includes(n) }]));
const FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: 1 };
const grund = (an: string[], extra: Record<string, unknown> = {}) => ({ version: 1, pause: false, schwelle: 0.1, rand: 0.15, zonen: zonenNur(an), augenbalken: false, ...extra });
// Eine Kurzfassung "Pack da, nichts freigeschaltet" (nur in storage.local: Seiten mit Schleier lesen sie, die Einstellungsseite wuerde sie abgleichen und loeschen).
const PACK_NUR_DA = { id: 'test-nur-da', version: '1.0.0', titel: 'T', freischaltungen: [] as string[], bilder: 0, vorschau: 0, chibis: 0, werbung: 0, sticker: 0, groesse: 1, importiert: 1 };

let profil = '';
let ordner = '';
let context: BrowserContext;
let worker: Worker;
let id = '';
let hilf: Page;
let kleinBytes: Buffer;
const url = (seite: string) => `chrome-extension://${id}/${seite}`;
const speicher = (s: Page, k: string) => s.evaluate(async (x) => ((await (globalThis as any).chrome.storage.local.get(x)) as Record<string, any>)[x], k);
const schreibe = (s: Page, o: Record<string, unknown>) => s.evaluate((x) => (globalThis as any).chrome.storage.local.set(x), o);
const entferne = (s: Page, k: string[]) => s.evaluate((x) => (globalThis as any).chrome.storage.local.remove(x), k);
// Setzt den Stand roh (wie ein Altbestand ihn hinterliesse): Einstieg fertig, Einstellungen ersetzt, Pack nach Wunsch (nur die Kurzfassung).
async function setzeStand(einst: Record<string, unknown>, pack: Record<string, unknown> | null): Promise<void> {
  await schreibe(hilf, { einstieg: FERTIG, einstellungen: einst });
  if (pack) await schreibe(hilf, { pack });
  else await entferne(hilf, ['pack']);
}
async function bild(satz: string, name: string): Promise<Buffer> {
  const antwort = await fetch(`${basis}/testbild/${satz}/${encodeURIComponent(name)}`);
  if (antwort.ok) return Buffer.from(await antwort.arrayBuffer());
  if (OHNE_TESTBILDER) test.skip(true, 'VEIL_OHNE_TESTBILDER=1');
  throw new Error(`Testbild ${satz}/${name} fehlt (../05 Testbilder); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
}

test.setTimeout(300_000);

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-demo-wirkung-'));
  ordner = await mkdtemp(path.join(tmpdir(), 'veil-demo-wirkung-datei-'));
  // --disable-accelerated-2d-canvas: Chromium legt jedes 2D-Canvas als Software-Canvas an. Ohne den Schalter liefert das Canvas von `lesePixel` in einigen Prozent der Seiten das Bild eines
  // Software-Canvas (bitgleich gemessen, Ursache in Chromium nicht ermittelt), und der Erkenner bekommt fuer dasselbe kleine Bild eines von zwei JPEG
  // (25963b3f8e in 615 von 620 Seiten, 523ec5f7ae in 5; das zweite ist bitgleich mit dem Bild von getContext('2d', { willReadFrequently: true }), gemessen 1.12.2026), und damit einen
  // dritten Hash; F5 war so in 2 von 41 Durchgaengen rot. Der Schalter nimmt nur den Zufall des Browsers aus dem Test: die Vergleiche bleiben streng und einmalig, ohne Wiederholen.
  context = await chromium.launchPersistentContext(profil, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`, '--disable-accelerated-2d-canvas'] });
  const grossBild = await fetch(`${basis}/testbild/nsfw/${encodeURIComponent(KOERPER)}`);
  if (grossBild.ok) {
    kleinBytes = await sharp(Buffer.from(await grossBild.arrayBuffer())).rotate().resize(853, 1280, { fit: 'fill' }).jpeg({ quality: 92 }).toBuffer();
    await context.route(`${basis}/testbild/nsfw/${KLEIN}`, (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', body: kleinBytes }));
  }
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
  hilf = await context.newPage();
  await hilf.goto(url('hilfe.html'));
  // der Erkenner muss bereit sein (sonst haengt der erste Test an der Kaltstartzeit)
  await expect
    .poll(
      async () => {
        try {
          await hilf.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ ziel: 'hintergrund', typ: 'wecke' }));
          return ((await worker.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ ziel: 'erkenner', typ: 'wecke' }))) as any)?.ok === true;
        } catch {
          return false;
        }
      },
      { timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
});
test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
  if (ordner) await rm(ordner, { recursive: true, force: true });
});

// ---------- Bild: die Seite custom.html (ein Bild vom Testserver, natuerliche Groesse) ----------
interface Pixel { daten: Buffer; b: number; h: number }
async function seitenBildPixel(seite: Page): Promise<Pixel> {
  const roh = await seite.evaluate(async () => {
    const el = document.getElementById('bild') as HTMLImageElement;
    const b = await createImageBitmap(await (await fetch(el.src)).blob());
    const c = new OffscreenCanvas(b.width, b.height);
    const g = c.getContext('2d')!;
    g.drawImage(b, 0, 0);
    const d = g.getImageData(0, 0, b.width, b.height).data;
    const rgb = new Uint8Array(b.width * b.height * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      rgb[j] = d[i]!;
      rgb[j + 1] = d[i + 1]!;
      rgb[j + 2] = d[i + 2]!;
    }
    return { b: b.width, h: b.height, daten: Array.from(rgb) };
  });
  return { daten: Buffer.from(roh.daten), b: roh.b, h: roh.h };
}
const seitenHash = (seite: Page): Promise<string> =>
  seite.evaluate(async () => {
    const el = document.getElementById('bild') as HTMLImageElement;
    const bytes = await (await (await fetch(el.src)).blob()).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
  });
const urteil = (seite: Page): Promise<string> => seite.evaluate(() => document.getElementById('bild')!.dataset.veil ?? '');
const warteZensiert = (seite: Page, timeout = 90_000) => expect.poll(() => urteil(seite), { timeout, intervals: [200] }).toBe('zensiert');
// Wartet, bis das Bild 2,5 s lang unveraendert bleibt (fuenf gleiche Proben im Abstand von 0,5 s): die Seite malt manchmal in zwei Durchgaengen (Zonen, dann Gesichtssuche), ein kurzer
// Stillstand dazwischen ist noch nicht das Ende (gemessen: zwei von sechs Laeufen nahmen mit zwei gleichen Proben eine Zwischenstufe als Referenz).
async function ruhenderHash(seite: Page): Promise<string> {
  let h = await seitenHash(seite);
  let gleich = 0;
  for (let i = 0; i < 60; i++) {
    await seite.waitForTimeout(500);
    const n = await seitenHash(seite);
    if (n === h) {
      if (++gleich >= 5) return n;
    } else {
      gleich = 0;
      h = n;
    }
  }
  return h;
}
async function oeffneBildSeite(bildName = KOERPER): Promise<Page> {
  const seite = await context.newPage();
  await seite.goto(`${basis}/custom.html?satz=nsfw&bild=${encodeURIComponent(bildName)}`);
  return seite;
}
// Hash der Seite, wenn `einst` mit `pack` (nur Kurzfassung) gespeichert ist.
async function hashFuer(einst: Record<string, unknown>, pack: Record<string, unknown> | null, bildName = KOERPER): Promise<{ hash: string; pixel: Pixel }> {
  await setzeStand(einst, pack);
  const s = await oeffneBildSeite(bildName);
  try {
    await warteZensiert(s);
    const hash = await ruhenderHash(s);
    return { hash, pixel: await seitenBildPixel(s) };
  } finally {
    await s.close();
  }
}
// Zellen (16 x 16 px) des Bildes, in denen die mittlere Abweichung zum Original ueber 3 liegt: das Raster der gedeckten Flaeche.
function geaenderteZellen(orig: Pixel, aus: Pixel, zelle = 16, schwelle = 3): Set<number> {
  const zellen = new Set<number>();
  const zb = Math.ceil(aus.b / zelle);
  for (let zy = 0; zy * zelle < aus.h; zy++) {
    for (let zx = 0; zx < zb; zx++) {
      let n = 0;
      let summe = 0;
      for (let y = zy * zelle; y < Math.min(aus.h, (zy + 1) * zelle); y++) {
        for (let x = zx * zelle; x < Math.min(aus.b, (zx + 1) * zelle); x++) {
          const i = (y * aus.b + x) * 3;
          summe += (Math.abs(aus.daten[i]! - orig.daten[i]!) + Math.abs(aus.daten[i + 1]! - orig.daten[i + 1]!) + Math.abs(aus.daten[i + 2]! - orig.daten[i + 2]!)) / 3;
          n++;
        }
      }
      if (summe / Math.max(1, n) > schwelle) zellen.add(zy * zb + zx);
    }
  }
  return zellen;
}

// Diagnose bei ungleichen Hashes auf dem kleinen Bild (aendert kein Urteil, der strenge Vergleich danach bleibt): gedeckte Zellen beider Bilder gegen das kleine Original und die
// Abweichung der Bildpunkte. Ein Rot sagt damit sofort, ob eines der Bilder weniger deckt oder ob nur das Eingangsbild um Bildpunkte anders war.
async function meldeUnterschied(name: string, a: { hash: string; pixel: Pixel }, b: { hash: string; pixel: Pixel }): Promise<void> {
  if (a.hash === b.hash) return;
  const kopf = `chromium: ${name} UNGLEICH ${a.hash.slice(0, 10)} gegen ${b.hash.slice(0, 10)}: Groesse ${a.pixel.b}x${a.pixel.h} und ${b.pixel.b}x${b.pixel.h}`;
  if (a.pixel.b !== b.pixel.b || a.pixel.h !== b.pixel.h) return console.log(kopf);
  const roh = await sharp(kleinBytes).resize(a.pixel.b, a.pixel.h, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const orig: Pixel = { daten: Buffer.from(roh), b: a.pixel.b, h: a.pixel.h };
  const za = geaenderteZellen(orig, a.pixel);
  const zb = geaenderteZellen(orig, b.pixel);
  let summe = 0;
  let verschieden = 0;
  for (let i = 0; i < a.pixel.daten.length; i++) {
    const d = Math.abs(a.pixel.daten[i]! - b.pixel.daten[i]!);
    summe += d;
    if (d > 0) verschieden++;
  }
  const nurA = [...za].filter((z) => !zb.has(z)).length;
  const nurB = [...zb].filter((z) => !za.has(z)).length;
  console.log(`${kopf}, gedeckte Zellen ${za.size} und ${zb.size}, nur im ersten ${nurA}, nur im zweiten ${nurB}, verschiedene Werte ${verschieden} von ${a.pixel.daten.length}, mittlere Abweichung ${(summe / a.pixel.daten.length).toFixed(3)}`);
}

test('F4 Bild: person-blur ohne Pack deckt die ganze Person (Raster), nicht nur die Zone Feet, und genau so wie mit einem Pack ohne Freischaltung', async () => {
  const original = await bild('nsfw', KOERPER);
  const nurFeet = grund(['feet'], { preset: 'blur' });
  const zone = await hashFuer(nurFeet, null);
  const orig = await (async (p: Pixel) => {
    const roh = await sharp(original).rotate().resize(p.b, p.h, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    return { daten: Buffer.from(roh), b: p.b, h: p.h };
  })(zone.pixel);
  const person = await hashFuer(grund(['feet'], { preset: 'person-blur' }), null);
  expect([person.pixel.b, person.pixel.h]).toEqual([zone.pixel.b, zone.pixel.h]);
  const zellenZone = geaenderteZellen(orig, zone.pixel);
  const zellenPerson = geaenderteZellen(orig, person.pixel);
  const innen = [...zellenZone].filter((z) => zellenPerson.has(z)).length;
  console.log(`chromium: F4 Zellen gedeckt: nur Feet ${zellenZone.size}, ganze Person ${zellenPerson.size}, davon Feet-Zellen in der Person ${innen}`);
  expect(zellenZone.size, 'die Zone Feet deckt etwas').toBeGreaterThan(3);
  // die Person ist deutlich groesser als die Zone (gemessen auf dem Testbild: 776 gegen 587 Zellen): mindestens ein Fuenftel und 100 Zellen mehr
  expect(zellenPerson.size).toBeGreaterThanOrEqual(zellenZone.size * 1.2);
  expect(zellenPerson.size - zellenZone.size).toBeGreaterThanOrEqual(100);
  // jede Zelle der Zone liegt in der Person (ganz bis auf einzelne Randzellen)
  expect(innen).toBeGreaterThanOrEqual(Math.floor(zellenZone.size * 0.95));
  // die Person ist zusammenhaengend gedeckt: ihre Huelle (kleinstes Rechteck der gedeckten Zellen) ist zu mindestens 30 % gedeckt (gemessen: 45 %; die Person ist keine Rechteckform)
  const zb = Math.ceil(person.pixel.b / 16);
  const xs = [...zellenPerson].map((z) => z % zb);
  const ys = [...zellenPerson].map((z) => Math.floor(z / zb));
  const huelle = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
  console.log(`chromium: F4 Huelle ${huelle} Zellen, gedeckt ${zellenPerson.size}`);
  expect(zellenPerson.size / huelle).toBeGreaterThan(0.3);
  // gleich wie mit einem Pack, das nichts freischaltet (die Wirkung haengt nicht am Pack)
  // Streng und einmalig, mit dem kleinen Bild (ohne Verkleinern gibt es je Stil genau einen Hash, und der Testbrowser faehrt mit Software-Canvas).
  const ohnePack = await hashFuer(grund(['feet'], { preset: 'person-blur' }), null, KLEIN);
  const mitPack = await hashFuer(grund(['feet'], { preset: 'person-blur' }), PACK_NUR_DA, KLEIN);
  await meldeUnterschied('F4 ohne Pack gegen mit Pack', ohnePack, mitPack);
  expect(mitPack.hash).toBe(ohnePack.hash);
  await entferne(hilf, ['pack']);
});

// ---------- F4: die drei Rueckschreib-Wege ----------
// Stand roh setzen, dann den Weg gehen; danach steht `preset` wie erwartet. `mia-wort` wird wie heute Mosaik, die vier Stile und Custom bleiben.
const FAELLE: Array<[string, Record<string, unknown>, string]> = [
  ['person-blur', { preset: 'person-blur' }, 'person-blur'],
  ['person-mosaik', { preset: 'person-mosaik' }, 'person-mosaik'],
  ['mosaik-wort', { preset: 'mosaik-wort' }, 'mosaik-wort'],
  ['custom', { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true } }, 'custom'],
  ['mia-wort', { preset: 'mia-wort' }, 'mosaik'],
  ['mia-sticker', { preset: 'mia-sticker' }, 'mosaik'],
];

test('F4 entfernePack: das Pack ueber die Oberflaeche entfernen; person-blur, person-mosaik, mosaik-wort und Custom bleiben, Mia und Sticker werden Mosaik', async () => {
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, null);
    await entferne(hilf, ['pack']);
    const s = mitReitern(await context.newPage());
    try {
      await s.goto(url('options.html'));
      await importiere(s, ordner, await dummyPack(), 'dummy.miapack', DUMMY_TITEL);
      // der Import mit einem vorhandenen Stil stellt (je nach Stil) um: danach den Stand roh auf den Ausgang setzen, dann das Pack entfernen
      await schreibe(s, { einstellungen: { version: 1, ...einst } });
      await entfernePackUeberOberflaeche(s);
      const e = await speicher(s, 'einstellungen');
      expect(e.preset, `${name}: preset nach entfernePack`).toBe(soll);
      if (name === 'custom') expect(e.custom).toEqual((einst as any).custom);
    } finally {
      await s.close();
    }
  }
});

test('F4 Abgleich mit Kurzfassung ohne Meta (nur storage.local, keine Ablage): die Einstellungsseite entfernt die Kurzfassung, person-blur und Custom bleiben, Mia wird Mosaik', async () => {
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, { ...PACK_NUR_DA, freischaltungen: ['stil:mia-patch', 'zensur:sticker'], bilder: 3 });
    const s = mitReitern(await context.newPage());
    try {
      await s.goto(url('options.html'));
      await expect.poll(async () => await speicher(s, 'pack'), { timeout: 30_000 }).toBeUndefined();
      await expect.poll(async () => (await speicher(s, 'einstellungen')).preset, { timeout: 15_000, message: name }).toBe(soll);
      const e = await speicher(s, 'einstellungen');
      if (name === 'custom') expect(e.custom).toEqual((einst as any).custom);
    } finally {
      await s.close();
    }
  }
});

test('F4 Abgleich ohne alles (weder Kurzfassung noch Ablage): das Oeffnen der Einstellungsseite laesst person-blur, person-mosaik, mosaik-wort und Custom stehen, Mia und Sticker werden Mosaik', async () => {
  for (const [name, einst, soll] of FAELLE) {
    await setzeStand({ version: 1, ...einst }, null);
    const s = mitReitern(await context.newPage());
    try {
      await s.goto(url('options.html'));
      await expect(s.locator('#preset-karten input').first()).toBeAttached();
      await s.waitForTimeout(800); // der Abgleich laeuft beim Oeffnen
      await expect.poll(async () => (await speicher(s, 'einstellungen')).preset, { timeout: 15_000, message: name }).toBe(soll);
      const e = await speicher(s, 'einstellungen');
      if (name === 'custom') expect(e.custom).toEqual((einst as any).custom);
    } finally {
      await s.close();
    }
  }
});

// ---------- F5: Start vor dem Laden des Packs ----------
// Der Schleier wendet die Einstellungen erst an, wenn auch das Pack gelesen ist (Promise.all in schleier.ts). Es gibt keinen Haken, der das Laden anhaelt. Darum beobachtet der Test
// jedes Bild, das die Seite von der Ladung an zeigt: es darf nur EIN verdecktes Bild geben (von Anfang an die Wirkung, die gespeichert ist), nie zuerst ein anderes.
async function beobachteStart(einst: Record<string, unknown>, bildName = KOERPER): Promise<{ srcs: string[]; hash: string; pixel: Pixel }> {
  await setzeStand(einst, null);
  const seite = await context.newPage();
  await seite.addInitScript(() => {
    (window as any).__srcs = [];
    const lies = () => {
      const el = document.getElementById('bild') as HTMLImageElement | null;
      if (!el) return;
      const s = el.getAttribute('src') ?? '';
      const a = (window as any).__srcs as string[];
      if (s && !s.startsWith('/') && !s.startsWith('http') && a[a.length - 1] !== s) a.push(s);
    };
    new MutationObserver(lies).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
    setInterval(lies, 5);
  });
  try {
    await seite.goto(`${basis}/custom.html?satz=nsfw&bild=${encodeURIComponent(bildName)}`);
    await warteZensiert(seite);
    const hash = await ruhenderHash(seite);
    await seite.waitForTimeout(1500);
    return { srcs: await seite.evaluate(() => (window as any).__srcs as string[]), hash, pixel: await seitenBildPixel(seite) };
  } finally {
    await seite.close();
  }
}

test('F5 Start: person-blur gespeichert, kein Pack: von Anfang an dieselbe ganze Person (ein einziges verdecktes Bild); mia-wort zuerst Mosaik, nie Mias Wirkung', async () => {
  // Die Hashes werden mit dem kleinen Bild streng und einmalig verglichen, ohne Anwaermen und ohne Wiederholung (ein Bild ohne Verkleinern gibt je Stil genau einen Hash).
  // Der Fall "ein einziges verdecktes Bild" wird in jedem Durchlauf geprueft.
  const person = await beobachteStart(grund(['feet'], { preset: 'person-blur' }), KLEIN);
  const direkt = await hashFuer(grund(['feet'], { preset: 'person-blur' }), PACK_NUR_DA, KLEIN);
  console.log(`chromium: F5 person-blur: ${person.srcs.length} verdeckte Bilder; Hashes Start ${person.hash.slice(0, 10)}, mit Pack ${direkt.hash.slice(0, 10)}`);
  expect(person.srcs.length, 'nur ein verdecktes Bild, kein Zwischenstand').toBe(1);
  await meldeUnterschied('F5 person-blur Start gegen mit Pack', person, direkt);
  expect(person.hash, 'von Anfang an dieselbe Wirkung wie mit Pack').toBe(direkt.hash);
  const mosaik = await hashFuer(grund(['feet'], { preset: 'mosaik' }), null, KLEIN);
  const mia = await beobachteStart(grund(['feet'], { preset: 'mia-wort' }), KLEIN);
  console.log(`chromium: F5 mia-wort: ${mia.srcs.length} verdeckte Bilder`);
  expect(mia.srcs.length, 'nur ein verdecktes Bild').toBe(1);
  await meldeUnterschied('F5 mia-wort Start gegen Mosaik', mia, mosaik);
  expect(mia.hash, 'mia-wort ohne Pack malt Mosaik, von Anfang an').toBe(mosaik.hash);
  // Das grosse Bild (wie vor dem Umbau): nur "ein einziges verdecktes Bild", ohne Hash-Vergleich (mit Software-Canvas gibt es auch hier nur eine Eingabe, 20 Seiten gemessen am 1.12.2026; ein Hash-Vergleich waere ein eigener Auftrag)
  for (const preset of ['person-blur', 'mia-wort']) {
    const gross = await beobachteStart(grund(['feet'], { preset }), KOERPER);
    console.log(`chromium: F5 gross ${preset}: ${gross.srcs.length} verdeckte Bilder`);
    expect(gross.srcs.length, `grosses Bild ${preset}: nur ein verdecktes Bild`).toBe(1);
  }
  await entferne(hilf, ['pack']);
});

// ---------- F6: das Pack verschwindet bei offener Seite ----------
// Ablauf von F6 und F6b: gespeichert mia-wort mit Pack, die Seite zeigt das verdeckte Bild, die dichte Abtastung "nie offen" laeuft, dann verschwindet das Pack.
//   weg 'oberflaeche': ueber die Einstellungsseite (entfernePack schreibt dabei selbst das Preset mosaik)
//   weg 'roh': nur `storage.local.pack` wird entfernt, die Einstellungen bleiben mia-wort; die Einstellungsseite ist dann zu und wird nicht geoeffnet (ihr Abgleich wuerde das Preset
//   umschreiben). Der Rueckfall auf Mosaik muss dann aus der Wirkung der Seite kommen, nicht aus dem Speicher.
// Kleines Bild: danach ist der Hash gleich der Mosaik-Referenz. Grosses Bild (Verkleinern; mit Software-Canvas nur eine Eingabe, aber kein neuer Hash-Vergleich): kein Hash-Vergleich, sondern weiter zensiert, nicht das Original
// und ein anderer Hash als mit dem Pack (es wurde neu gemalt).
async function f6Lauf(bildName: string, weg: 'oberflaeche' | 'roh'): Promise<void> {
  const klein = bildName === KLEIN;
  // Referenz zuerst (sie setzt den Speicher): so sieht Mosaik aus
  const mosaik = klein ? await hashFuer(grund(['feet'], { preset: 'mosaik' }), null, KLEIN) : null;
  const o = mitReitern(await context.newPage());
  await o.goto(url('options.html'));
  await importiere(o, ordner, await dummyPack(), 'dummy.miapack', DUMMY_TITEL);
  await schreibe(o, { einstellungen: { ...grund(['feet'], { preset: 'mia-wort' }) } });
  if (weg === 'roh') await o.close();
  const s = await oeffneBildSeite(bildName);
  try {
    await warteZensiert(s);
    const mitPack = await ruhenderHash(s);
    // dichte Abtastung im Seitenkontext: jedes Mikroereignis (Attribut) und alle 2 ms: ist das Urteil `zensiert` und zeigt `src` nicht das Original?
    await s.evaluate(() => {
      const el = document.getElementById('bild') as HTMLImageElement;
      const w = window as any;
      w.__offen = [] as string[];
      w.__proben = 0;
      // "Offen" heisst: das Bild ist wirklich zu sehen UND nicht verdeckt. Ohne Urteil steht `opacity: 0` (hide-first), das ist verdeckt; `zensiert` mit einem gemalten Bild (nicht dem Original)
      // und `verdeckt` mit Blur sind verdeckt. Alles andere, was sichtbar ist (zum Beispiel das Original mit Urteil `frei`, oder `zensiert` mit dem Original), ist offen.
      const pruefe = () => {
        w.__proben++;
        const v = el.dataset.veil ?? '';
        const src = el.getAttribute('src') ?? '';
        const cs = getComputedStyle(el);
        const sichtbar = parseFloat(cs.opacity) > 0.01 && cs.visibility !== 'hidden' && cs.display !== 'none';
        const original = src.startsWith('/') || src.startsWith('http');
        const bedeckt = (v === 'zensiert' && !original) || (v === 'verdeckt' && /blur/.test(cs.filter));
        if (sichtbar && !bedeckt) w.__offen.push(`${Math.round(performance.now())}:${v || '-'}:${cs.opacity}:${src.slice(0, 24)}`);
      };
      new MutationObserver(pruefe).observe(el, { attributes: true });
      w.__zaehler = setInterval(pruefe, 2);
    });
    if (weg === 'oberflaeche') await entfernePackUeberOberflaeche(o);
    else await entferne(hilf, ['pack']);
    const verlauf: string[] = [];
    if (mosaik) {
      // die Seite wechselt auf Mosaik: das Bild ist danach ein anderes als mit dem Pack und wird Mosaik (der Verlauf der Hashes steht im Protokoll)
      await expect
        .poll(
          async () => {
            const h = await seitenHash(s);
            if (verlauf[verlauf.length - 1] !== h.slice(0, 10)) verlauf.push(h.slice(0, 10));
            return h;
          },
          { timeout: 90_000, intervals: [300], message: `Verlauf ${verlauf.join(' ')}` },
        )
        .toBe(mosaik.hash);
    } else {
      await expect
        .poll(
          async () => {
            const h = await seitenHash(s);
            if (verlauf[verlauf.length - 1] !== h.slice(0, 10)) verlauf.push(h.slice(0, 10));
            return h !== mitPack;
          },
          { timeout: 90_000, intervals: [300], message: `Verlauf ${verlauf.join(' ')}` },
        )
        .toBe(true);
    }
    await s.waitForTimeout(1500);
    const danach = await seitenHash(s);
    console.log(`chromium: F6 ${bildName} ${weg}: Hashes: mit Pack ${mitPack.slice(0, 10)}, Verlauf ${verlauf.join(' ')}, Mosaik ${mosaik ? mosaik.hash.slice(0, 10) : '-'}`);
    const r = await s.evaluate(() => ({ offen: (window as any).__offen as string[], proben: (window as any).__proben as number }));
    console.log(`chromium: F6 ${bildName} ${weg}: ${r.proben} Proben, offen: ${JSON.stringify(r.offen)}`);
    expect(r.proben).toBeGreaterThan(200);
    expect(r.offen, 'das Bild war nie offen').toEqual([]);
    const einst = (await speicher(hilf, 'einstellungen')) as Record<string, unknown>;
    expect(einst.preset).toBe(weg === 'roh' ? 'mia-wort' : 'mosaik');
    if (mosaik) {
      expect(danach, 'danach bleibt es Mosaik').toBe(mosaik.hash);
    } else {
      expect(await urteil(s), 'danach weiter zensiert').toBe('zensiert');
      expect(await s.evaluate(() => /^(\/|http)/.test(document.getElementById('bild')!.getAttribute('src') ?? '')), 'zeigt nicht das Original').toBe(false);
      expect(danach, 'neu gemalt: ein anderer Hash als mit dem Pack').not.toBe(mitPack);
    }
  } finally {
    await s.close();
    if (weg === 'oberflaeche') await o.close();
  }
}

test('F6 Pack bei offener Seite entfernt (gespeichert mia-wort, Bild verdeckt): das Bild ist zu keinem Zeitpunkt offen, danach Mosaik', async () => {
  await f6Lauf(KLEIN, 'oberflaeche');
  await f6Lauf(KOERPER, 'oberflaeche');
});

test('F6b Pack nur aus storage.local entfernt (Einstellungen bleiben mia-wort, keine Einstellungsseite): das Bild ist zu keinem Zeitpunkt offen, danach malt die Seite Mosaik', async () => {
  await f6Lauf(KLEIN, 'roh');
});

// ---------- F8: erstes Pack im Browser ----------
test('F8 erstes Pack (Import mit stil:mia-patch): person-blur, person-mosaik, mosaik-wort und Custom bleiben, die Meldung sagt nichts von einem neuen Stil; mosaik, blur und zensurbalken werden mia-wort mit Face an', async () => {
  for (const [name, einst, bleibt] of [
    ['person-blur', { preset: 'person-blur' }, true],
    ['person-mosaik', { preset: 'person-mosaik' }, true],
    ['mosaik-wort', { preset: 'mosaik-wort' }, true],
    ['custom', { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true } }, true],
    ['mosaik', { preset: 'mosaik' }, false],
    ['blur', { preset: 'blur' }, false],
    ['zensurbalken', { preset: 'zensurbalken' }, false],
    ['mia-wort', { preset: 'mia-wort' }, 'mia'],
  ] as const) {
    for (const faceAn of [false, true]) {
      await setzeStand({ version: 1, ...einst, zonen: zonenNur(faceAn ? ['face'] : []) }, null);
      const s = mitReitern(await context.newPage());
      try {
        await s.goto(url('options.html'));
        // gespeichertes mia-wort setzt die Seite beim Oeffnen ohne Pack zurueck: es steht erst nach der Dateiwahl da (Altbestand, wie im Test in presets.spec.ts)
        const stand = { version: 1, ...einst, zonen: zonenNur(faceAn ? ['face'] : []) };
        await importiere(s, ordner, await dummyPack(), 'dummy.miapack', DUMMY_TITEL, bleibt === 'mia' ? () => schreibe(s, { einstellungen: stand }) : undefined);
        const e = await speicher(s, 'einstellungen');
        const meldung = (await s.locator('#meldung').textContent()) ?? '';
        const label = `${name}/face ${faceAn ? 'an' : 'aus'}`;
        if (bleibt === 'mia') {
          // K2: wie vor der Demo: Preset bleibt mia-wort, Face wird nicht eingeschaltet, die Meldung nennt Face
          expect(e.preset, label).toBe('mia-wort');
          expect(e.zonen.face.an, `${label}: Face unberuehrt`).toBe(faceAn);
          expect(meldung, label).toContain(faceAn ? 'Face is on under Zones' : 'Face is off under Zones');
        } else if (bleibt) {
          expect(e.preset, label).toBe(einst.preset);
          expect(e.zonen.face.an, `${label}: Face unberuehrt`).toBe(faceAn);
          if (name === 'custom') expect(e.custom).toEqual((einst as any).custom);
          // keine Behauptung, der Stil sei umgestellt oder Face eingeschaltet worden
          expect(meldung, label).not.toContain(TEXT_FERTIG_STIL);
          expect(meldung, label).not.toContain(TEXT_FERTIG_STIL_FACE_AUS);
          expect(meldung, label).not.toContain('Your style is now');
          expect(meldung, label).not.toContain('Your cover style is now'); // alter Wortlaut (vor E9d), bleibt als Gegenprobe
          expect(meldung, label).not.toContain('Face is on');
        } else {
          expect(e.preset, label).toBe('mia-wort');
          expect(e.zonen.face.an, `${label}: Face an`).toBe(true);
          // Face ist danach an (eingeschaltet oder schon an gewesen): der Satz mit "Face is on" (TEXT_FERTIG_STIL_FACE_AUS gilt nur fuer einen schon gespeicherten Mia-Stil mit Face aus)
          expect(meldung, label).toContain(TEXT_FERTIG_STIL);
        }
        await entfernePackUeberOberflaeche(s);
      } finally {
        await s.close();
      }
    }
  }
});

// ---------- F1: Video in der Zonen-Leinwand ----------
// Die Fixture video-zonen.html (ein 15-s-Video aus einem Testbild) und die Testhaken der Leinwand: `data-veil-video-boxen` nennt je gemalter Flaeche die Zeichenart und das Rechteck.
interface VideoBoxen {
  ansicht: string;
  arten: string[];
  flaechen: number[][];
  mt: number;
}
const attr = (s: Page, i: string, n: string) => s.evaluate(([a, b]) => document.getElementById(a!)?.getAttribute(b!) ?? null, [i, n]);
const wartePoll = (bed: () => Promise<boolean>, ms = 60_000) => expect.poll(bed, { timeout: ms, intervals: [100] }).toBe(true);
async function videoMessung(einst: Record<string, unknown>, pack: Record<string, unknown> | null, fertig?: (v: VideoBoxen) => boolean): Promise<VideoBoxen> {
  await setzeStand({ ...einst, pause: false }, pack);
  const s = mitReitern(await context.newPage());
  try {
    await s.setViewportSize({ width: 800, height: 800 });
    await s.goto(`${basis}/video-zonen.html?satz=nsfw&bild=${encodeURIComponent(KOERPER)}&ohne=1&kurz=1`);
    await wartePoll(() => s.evaluate(() => document.documentElement.dataset.filmBereit ?? '').then((x) => x === '1'), 90_000);
    await s.evaluate(() => void (window as any).neuesVideo({ id: 'v1' }));
    let ergebnis: VideoBoxen | null = null;
    await wartePoll(async () => {
      if ((await attr(s, 'v1', 'data-veil-video-modus')) !== 'zonen' || (await attr(s, 'v1', 'data-veil')) !== 'zensiert') return false;
      const lies = async () => {
        const roh = await attr(s, 'v1', 'data-veil-video-boxen');
        return roh ? (JSON.parse(roh) as VideoBoxen) : null;
      };
      const vor = await lies();
      if (!vor || vor.ansicht !== 'zonen' || vor.arten.length === 0 || vor.mt < 2.9 || vor.mt > 4.3) return false;
      if (fertig && !fertig(vor)) return false;
      await s.waitForTimeout(150);
      const nach = await lies();
      if (!nach || nach.mt > 4.7 || nach.flaechen.length !== vor.flaechen.length || !nach.flaechen.every((f, i) => f.every((x, j) => Math.abs(x - vor.flaechen[i]![j]!) <= 3))) return false;
      // Auch die Zeichenarten muessen ruhig sein (gemessen 2.12.2026): die Zonen-Leinwand malt die erste Flaeche ohne Wort, weil die Schrift erst beim ersten Malen geladen wird; das Wort kommt
      // 0,06 bis 0,23 Filmsekunden spaeter (ohne den Schalter gemessen; mit ihm 0,056 bis 0,159), und in 78 von 80 Seiten der Sonde liegt dieser Zustand im Messfenster. Das macht die Aufnahme strenger, nicht die Vergleiche lockerer: fehlt das Wort
      // ohne Pack dauerhaft, bleibt `arten` ruhig bei `schwarz` und der Test ist rot wie bisher. Der Test Custom wartet zusaetzlich auf das Wort (siehe dort, `fertig`).
      if (nach.arten.length !== vor.arten.length || !nach.arten.every((x, i) => x === vor.arten[i])) return false;
      ergebnis = vor;
      return true;
    }, 90_000);
    return ergebnis!;
  } finally {
    await s.close();
  }
}
const arten = (v: VideoBoxen) => [...new Set(v.arten)].sort();
// Zwei Aufnahmen desselben Films im selben stillen Abschnitt: die Boxen zittern um einige Bildpunkte und eine zweite Spur kann einige Bilder frueher oder spaeter erscheinen. Verglichen wird
// darum die Ueberdeckung (Schnitt durch Vereinigung): jede Flaeche der kleineren Aufnahme hat in der anderen eine mit Ueberdeckung ab 0,6, und die Zahlen weichen hoechstens um eins ab.
const iou = (a: number[], b: number[]): number => {
  const w = Math.min(a[0]! + a[2]!, b[0]! + b[2]!) - Math.max(a[0]!, b[0]!);
  const h = Math.min(a[1]! + a[3]!, b[1]! + b[3]!) - Math.max(a[1]!, b[1]!);
  const schnitt = w > 0 && h > 0 ? w * h : 0;
  return schnitt / (a[2]! * a[3]! + b[2]! * b[3]! - schnitt);
};
const gleichFlaechen = (a: VideoBoxen, b: VideoBoxen, min = 0.6): boolean => {
  const [klein, gross] = a.flaechen.length <= b.flaechen.length ? [a, b] : [b, a];
  return gross.flaechen.length - klein.flaechen.length <= 1 && klein.flaechen.every((f) => gross.flaechen.some((g) => iou(f, g) >= min));
};
// Wie `gleichFlaechen`, dazu die Huelle (gemessen 1.12.2026): die zwei Spuren im Film verschmelzen zeitweise zu einer Huelle (Etappe 3b, gewollt, sie deckt mehr). Faellt das Messfenster in
// der einen Aufnahme auf "verschmolzen" und in der anderen auf "getrennt", steht eine Huelle gegen zwei Rechtecke (IoU zu jedem Einzelrechteck 0,14 bis 0,29; auch zwei Aufnahmen ohne Pack
// scheitern so, 19 von 190 Paaren). Darum passt eine Flaeche der kleineren Aufnahme auch zum kleinsten Rechteck um zwei verschiedene Flaechen der groesseren, wieder mit Ueberdeckung ab `min`.
// Nur der Test Custom ruft sie (gemessen 2.12.2026): bei person-blur ist die Huelle der zwei Fuss-Flaechen fast die ganze Person (IoU Personenbox gegen Huelle 0,73 bis 0,98 auf 7700 Paaren,
// gegen eine Einzelflaeche hoechstens 0,34); malte das Produkt dort nur die Zone statt der Person, liesse die Huellen-Regel das durch, `gleichFlaechen` nicht. Im Test Custom laesst sie durch:
// eine Huelle gegen ihre zwei Einzelflaechen (beides sind Zustaende desselben Films, die Huelle deckt mehr). Nicht durch: eine verschobene oder geschrumpfte Flaeche bei gleicher Zahl und
// eine andere Zeichenart (die `arten` werden getrennt verglichen). Grenze der Regel (Pruefung 2.12.2026): steht eine Huelle gegen zwei Einzelflaechen, sieht der Vergleich nur noch den
// Umriss; eine falsche Lage innerhalb der Huelle oder eine kaum gedeckte zweite Zone kommt in diesem Zustand durch (eine Verschiebung um 20 Prozent der Huellenbreite in 87,6 Prozent der
// nachgerechneten Faelle). Am Stand davor war dieser Zustand immer rot, auch bei richtigem Produkt; sind beide Aufnahmen getrennt (der Normalfall), ist die Regel so streng wie `gleichFlaechen`.
const huelleVon = (g: number[], k: number[]): number[] => {
  const x = Math.min(g[0]!, k[0]!);
  const y = Math.min(g[1]!, k[1]!);
  return [x, y, Math.max(g[0]! + g[2]!, k[0]! + k[2]!) - x, Math.max(g[1]! + g[3]!, k[1]! + k[3]!) - y];
};
const gleichFlaechenOderHuelle = (a: VideoBoxen, b: VideoBoxen, min = 0.6): boolean => {
  const [klein, gross] = a.flaechen.length <= b.flaechen.length ? [a, b] : [b, a];
  const passtZurHuelle = (f: number[]): boolean => gross.flaechen.some((g, i) => gross.flaechen.some((k, j) => j > i && iou(f, huelleVon(g, k)) >= min));
  return gross.flaechen.length - klein.flaechen.length <= 1 && klein.flaechen.every((f) => gross.flaechen.some((g) => iou(f, g) >= min) || passtZurHuelle(f));
};

test('F1 Video: person-blur ohne Pack malt in der Zonen-Leinwand dieselben Flaechen und Zeichenarten wie mit einem Pack ohne Freischaltung (Blur, ganze Person)', async () => {
  const einst = { ...grund(['feet'], { preset: 'person-blur' }) };
  const ohne = await videoMessung(einst, null);
  const mit = await videoMessung(einst, PACK_NUR_DA);
  console.log(`chromium: F1 person-blur ohne Pack ${JSON.stringify(ohne.arten)} ${JSON.stringify(ohne.flaechen)}; mit Pack ${JSON.stringify(mit.arten)}`);
  expect(arten(ohne)).toEqual(['blur']);
  expect(arten(mit)).toEqual(['blur']);
  expect(gleichFlaechen(ohne, mit)).toBe(true);
  // ganze Person: die Huelle ist groesser als die Zone Feet allein
  // Gemessener Wackler (2.12.2026, 1 von 11 Durchgaengen): verschmilzt die Aufnahme `nurZone` zur Huelle (Flaeche dann etwa 30000 bis 44000 statt etwa 13000 bis 19000), ist der Vergleich rot,
  // obwohl das Produkt stimmt; Ursache und Zahlen in `00 Planung/MESSUNG-LESEPIXEL-328.md`. Die Pruefung selbst bleibt unveraendert.
  const nurZone = await videoMessung({ ...grund(['feet'], { preset: 'blur' }) }, null);
  const flaeche = (v: VideoBoxen) => v.flaechen.reduce((sum, f) => sum + f[2]! * f[3]!, 0);
  expect(flaeche(ohne)).toBeGreaterThan(flaeche(nurZone) * 1.5);
});

test('F1 Video: Custom ohne Mia und Sticker ohne Pack malt dieselben Flaechen und Zeichenarten wie mit einem Pack ohne Freischaltung', async () => {
  const einst = { ...grund(BEDECKBAR, { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true }, woerterThemen: null, schwelle: 0.3 }) };
  // Die Mischung dieses Tests ist Schwarz mit Wort; eine Flaeche, die als `schwarz` gemalt ist, ist der Zustand, bevor das Wort da ist (die Schrift laedt beim ersten Malen, mit Pack kommt das
  // Wort ueber den Erkenner; gemessen 2.12.2026: 60 bis 161 ms, in Runde 2 einmal laenger als die Ruhepruefung). Die Aufnahme wartet, bis keine Flaeche mehr in diesem Zustand ist. Kommt das Wort
  // nie (ohne Pack oder mit Pack), laeuft der Poll nach 90 s ab und der Test ist rot; kommt eine andere Zeichenart, ist er an den Erwartungen rot wie bisher. Ein Wort, das nur zeitweise
  // fehlt, sieht dieser Test nicht (das fing er auch davor nur zufaellig).
  const wortDa = (v: VideoBoxen) => !v.arten.includes('schwarz');
  const ohne = await videoMessung(einst, null, wortDa);
  const mit = await videoMessung(einst, PACK_NUR_DA, wortDa);
  console.log(`chromium: F1 custom ohne Pack ${JSON.stringify(ohne.arten)}; mit Pack ${JSON.stringify(mit.arten)}`);
  expect(arten(ohne)).toContain('schwarz-wort'); // die Flaeche der Mischung (Schwarz mit Wort), nicht Mosaik
  expect(arten(ohne)).toEqual(arten(mit));
  expect(gleichFlaechenOderHuelle(ohne, mit)).toBe(true);
});

test('F1 Video: mia-wort ohne Pack malt Mosaik, wie das Preset Mosaik (nie die Behandlung von Mias Gesicht, nie Schwarz mit Wort)', async () => {
  const mia = await videoMessung({ ...grund(BEDECKBAR, { preset: 'mia-wort', woerterThemen: null }) }, null);
  const mosaik = await videoMessung({ ...grund(BEDECKBAR, { preset: 'mosaik' }) }, null);
  console.log(`chromium: F1 mia-wort ohne Pack ${JSON.stringify(mia.arten)}; mosaik ${JSON.stringify(mosaik.arten)}`);
  expect(arten(mia)).toEqual(['mosaik']);
  expect(arten(mosaik)).toEqual(['mosaik']);
  expect(mia.flaechen.length).toBeGreaterThan(0);
  // (die Zahl der Spuren schwankt von Aufnahme zu Aufnahme um eine: verglichen werden hier die Zeichenarten, nicht die Rechtecke)
});

// ---------- F1 Video: Ansicht "ganz" (Fund des Pruefers, Mutation M9: `schleier.ts` liefert der Leinwand die rohe Wahl) ----------
// In der Ansicht "ganz" folgt die Leinwand dem Preset, das ihr `schleier.ts` nennt (`ganzesBildBehandlung(preset())`): bei gespeichertem mia-wort ohne Pack muss das die geltende Wahl
// (Mosaik) sein, nicht die rohe (schwarz mit Wort). Die Ansicht "ganz" steht in der Zonen-Leinwand am Anfang (neutrale Filmbilder, keine Spur, Grund `leer`). Gemessen wird der Anteil
// dunkler Pixel der Flaeche des Videos im Bildschirmfoto: Mosaik des hellen Verlaufs ist hell, Schwarz mit Wort ist fast ganz dunkel.
async function dunkelAnteilGanz(einst: Record<string, unknown>): Promise<{ anteil: number; boxen: VideoBoxen }> {
  await setzeStand({ ...einst, pause: false }, null);
  const s = mitReitern(await context.newPage());
  try {
    await s.setViewportSize({ width: 800, height: 800 });
    await s.goto(`${basis}/video-zonen.html?satz=sfw&bild=sfw-001-portraet.jpg&ohne=1&kurz=1`);
    await wartePoll(() => s.evaluate(() => document.documentElement.dataset.filmBereit ?? '').then((x) => x === '1'), 90_000);
    await s.evaluate(() => void (window as any).neuesVideo({ id: 'v1' }));
    let anteil = -1;
    let boxen: VideoBoxen | null = null;
    const ganz = async (): Promise<VideoBoxen | null> => {
      const roh = await attr(s, 'v1', 'data-veil-video-boxen');
      const b = roh ? (JSON.parse(roh) as VideoBoxen) : null;
      return b && b.ansicht === 'ganz' ? b : null;
    };
    // Bildschirmfoto der Flaeche des Videos, aber nur, wenn die Ansicht davor und danach "ganz" war (wie P9 in video-zonen.spec.ts)
    await wartePoll(async () => {
      if (!(await ganz())) return false;
      const png = await s.locator('#v1').screenshot();
      boxen = await ganz();
      if (!boxen) return false;
      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let schwarz = 0;
      // reines Schwarz (Balken); der dunkle Grund des Films (29, 29, 38) zaehlt nicht
      for (let i = 0; i < data.length; i += 3) if (data[i]! < 12 && data[i + 1]! < 12 && data[i + 2]! < 12) schwarz++;
      anteil = schwarz / (info.width * info.height);
      return true;
    }, 90_000);
    return { anteil, boxen: boxen! };
  } finally {
    await s.close();
  }
}

test('F1 Video Ansicht ganz: mia-wort ohne Pack malt Mosaik (die geltende Wahl), nicht Schwarz mit Wort (die rohe); Custom schwarz mit Wort behaelt seine Behandlung', async () => {
  const mia = await dunkelAnteilGanz({ ...grund(['face'], { preset: 'mia-wort', woerterThemen: null }) });
  const mosaik = await dunkelAnteilGanz({ ...grund(['face'], { preset: 'mosaik' }) });
  const custom = await dunkelAnteilGanz({ ...grund(['face'], { preset: 'custom', custom: { gesicht: 'blur', flaeche: 'schwarz', woerter: true }, woerterThemen: null }) });
  console.log(`chromium: F1 ganz dunkel: mia-wort ${mia.anteil.toFixed(3)}, mosaik ${mosaik.anteil.toFixed(3)}, custom schwarz-wort ${custom.anteil.toFixed(3)}`);
  expect(mia.anteil, 'mia-wort ohne Pack: Mosaik wie das Preset Mosaik, nicht schwarz').toBeLessThan(0.1);
  expect(custom.anteil, 'Gegenprobe: Schwarz mit Wort ist in der Ansicht ganz schwarz').toBeGreaterThan(0.6);
  expect(mosaik.anteil, 'Mosaik ist nicht schwarz').toBeLessThan(0.1);
  expect(Math.abs(mia.anteil - mosaik.anteil)).toBeLessThan(0.1);
});
