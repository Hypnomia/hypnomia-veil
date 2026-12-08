// Fuesse im Erkenner (Fund F4, Entscheidung 313): die zwei sitzenden Beispielbilder mit Sohlen zum Betrachter. Der echte Erkenner (Offscreen-Dokument)
// bekommt `pruefe`-Nachrichten wie im Vorbild erkenner.spec.ts. Pruefungen je Bild:
//   (1) beide Sohlen sind zu mindestens 90 Prozent von der Vereinigung der Treffer-Kaestchen der Zone `feet` gedeckt (exakt gerechnet),
//   (2) nur dazu: die Treffer mit `feet` aus stehen unveraendert und in derselben Reihenfolge am Anfang der Liste mit `feet` an; die Flaechen der
//       Zonen ausser `feet` sind in beiden Pruefungen gleich,
//   (3) zwei Pruefungen desselben Bilds liefern dieselben Treffer und Flaechen,
//   (4) mit `feet` aus gibt es keine Flaeche der Zone `feet`.
//   (5) die Schwelle ist nur ein Filter: Trefferliste bei 0,15, 0,2 und 0,25 gleich der Liste bei 0,10, gefiltert mit score >= Schwelle,
//   (6) Kosten ueber den Status-Zaehler `laeufe` (jeder Lauf des zweiten Durchgangs zaehlt mit),
//   (7) Personen-Preset mit `feet` aus: die neuen Fuss-Treffer stehen in der Liste und die Flaechen decken beide Sohlen,
//   (8) Video-Anfang, Canvas (ohne `verschmelzen`) und Zonen-Video (mit `vorrang`): KEIN zweiter Durchgang, Treffer und Flaechen gleich denen des ersten Durchgangs allein; der Bild-Weg mit `verschmelzen` deckt beide Sohlen,
//   (9) Kosten: der Zaehler `laeufe` steigt im Video-Anfang, bei Canvas und im Zonen-Video um genau 1 (kein Ausschnitt), im Bild-Weg um 1 plus Ausschnitte.
// Der zweite Durchgang laeuft nur im Bild-Weg (`verschmelzen: true`, ohne `vorrang`): alle Pruefungen dieser Datei schicken `verschmelzen: true`, ausser sie sagen ausdruecklich false.
// (1) wird mit den gemessenen Prozentwerten und den Fuss-Treffern immer ins Protokoll geschrieben, auch bei Gruen.
// Die Bilder liegen ausserhalb des Repos (../02 Assets Mia/beispielfrau/vorschau-kandidaten/) und werden nur gelesen, nie betrachtet. Fehlt eine Datei, ist der
// Test rot, ausser mit VEIL_OHNE_TESTBILDER=1 (dann laut uebersprungen), wie bei den Render-Tests.
import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vervollstaendige } from '../../src/einstellungen';
import { berechneBildFlaechen } from '../../src/erkenner/zonen';
import { bildFlaechenNurDazu, FUSS_MAX_AUSSCHNITTE, fussAusschnitte } from '../../src/erkenner/fuss-zweitlauf';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const bilderOrdner = path.resolve(wurzel, '../02 Assets Mia/beispielfrau/vorschau-kandidaten');

type Box = [number, number, number, number];
interface Fall {
  datei: string;
  // Sohlen [x, y, Breite, Hoehe] im Original 640 x 960, von Hand gelesen (MESSUNG-F4-FUESSE.md)
  sohlen: { name: string; box: Box }[];
}
const FAELLE: Fall[] = [
  { datei: 'a-sitzend-sohlen-4.webp', sohlen: [{ name: 'links', box: [40, 692, 145, 213] }, { name: 'rechts', box: [250, 705, 108, 230] }] },
  { datei: 'a-sitzend-sohlen-6.webp', sohlen: [{ name: 'links', box: [213, 758, 102, 187] }, { name: 'rechts', box: [345, 762, 107, 183] }] },
];
const ORIGINAL_BREITE = 640;
const ORIGINAL_HOEHE = 960;
const MIN_DECKUNG = 90;
const PORTRAET = 'a-portraet-10.webp';
// Bild fuer die Kosten im Video-Weg (C): ganzer Koerper von vorn, dort sind mehrere Fuss-Ausschnitte zu erwarten.
const GANZ = 'a-ganzkoerper-vorn-2.webp';

const ZONEN_BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const ZONEN_ALLE = ['eyes', 'mouth', 'face', 'head', ...ZONEN_BEDECKBAR];

interface Wahl {
  feetAn?: boolean;
  nurKoerper?: boolean;
  schwelle?: number;
  preset?: string;
  verschmelzen?: boolean;
  vorrang?: boolean;
}

function zonen(w: Wahl): Record<string, { an: boolean; bedeckt?: boolean }> {
  const z: Record<string, { an: boolean; bedeckt?: boolean }> = {};
  for (const name of ZONEN_ALLE) z[name] = ZONEN_BEDECKBAR.includes(name) ? { an: true, bedeckt: true } : { an: !w.nurKoerper };
  z.feet = w.feetAn === false ? { an: false } : { an: true, bedeckt: true };
  return z;
}

function nachricht(dataUrl: string, w: Wahl = {}) {
  return {
    ziel: 'erkenner',
    typ: 'pruefe',
    id: `fuss-${Math.random().toString(36).slice(2, 8)}`,
    quelle: { art: 'daten', dataUrl },
    breite: 0,
    hoehe: 0,
    einstellungen: { schwelle: w.schwelle ?? 0.1, zonen: zonen(w), rand: 0.15, ...(w.preset ? { preset: w.preset } : { stil: 'mosaik' }) },
    rendern: false,
    // Der zweite Durchgang laeuft nur im Bild-Weg (`verschmelzen: true`, laeuftFussZweitlauf): jede Pruefung schickt ihn, ausser sie verlangt ausdruecklich `verschmelzen: false`.
    ...(w.verschmelzen === false ? {} : { verschmelzen: true }),
    ...(w.vorrang ? { vorrang: true } : {}),
  };
}

function ausWorker(worker: Worker, n: unknown): Promise<any> {
  return worker.evaluate((x) => (globalThis as any).chrome.runtime.sendMessage(x), n);
}

// Anteil der Sohle (in Prozent), der von der Vereinigung der Boxen gedeckt ist, auf dem Pixelraster gezaehlt (exakt fuer ganzzahlige Boxen).
function deckung(sohle: Box, boxen: Box[]): number {
  let drin = 0;
  const [sx, sy, sw, sh] = sohle;
  for (let y = sy; y < sy + sh; y++) {
    for (let x = sx; x < sx + sw; x++) {
      if (boxen.some(([bx, by, bw, bh]) => x >= bx && x < bx + bw && y >= by && y < by + bh)) drin++;
    }
  }
  return (100 * drin) / (sw * sh);
}

test.describe.configure({ mode: 'serial' });

let profil: string | undefined;
let context: BrowserContext;
let worker: Worker;
const urlen = new Map<string, string>();

test.beforeAll(async () => {
  for (const f of [...FAELLE, { datei: PORTRAET, sohlen: [] }, { datei: GANZ, sohlen: [] }]) {
    const pfad = path.join(bilderOrdner, f.datei);
    let daten: Buffer;
    try {
      daten = await readFile(pfad);
    } catch {
      if (process.env.VEIL_OHNE_TESTBILDER === '1') {
        console.log(`chromium: AUSNAHME VEIL_OHNE_TESTBILDER=1: Fuss-Tests mit ${f.datei} uebersprungen`);
        test.skip(true, 'VEIL_OHNE_TESTBILDER=1');
      }
      throw new Error(`Testbild ${f.datei} fehlt (../02 Assets Mia/beispielfrau/vorschau-kandidaten); ohne Testbilder nur mit VEIL_OHNE_TESTBILDER=1`);
    }
    urlen.set(f.datei, `data:image/webp;base64,${daten.toString('base64')}`);
  }
  profil = await mkdtemp(path.join(tmpdir(), 'veil-erkenner-fuesse-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  await expect
    .poll(
      async () => {
        try {
          return (await ausWorker(worker, { ziel: 'erkenner', typ: 'wecke' }))?.ok === true;
        } catch {
          return false;
        }
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

async function pruefeBild(datei: string, w: Wahl = {}) {
  const a = await ausWorker(worker, nachricht(urlen.get(datei)!, w));
  expect(a.ok, `Pruefung ${datei}: ${a.fehler}`).toBe(true);
  return a as { breite: number; hoehe: number; treffer: any[]; flaechen: any[] };
}

for (const f of FAELLE) {
  test(`Fuesse ${f.datei}: nur dazu, reproduzierbar, mit feet aus keine Fuss-Flaeche (2 bis 4)`, async () => {
    const an = await pruefeBild(f.datei);
    const aus = await pruefeBild(f.datei, { feetAn: false });
    const nochmal = await pruefeBild(f.datei);
    console.log(`chromium: ${f.datei} ${an.breite}x${an.hoehe}, Treffer feet an ${an.treffer.length}, feet aus ${aus.treffer.length}, feet-Treffer ${an.treffer.filter((t) => t.zone === 'feet').map((t) => t.score)}`);
    // (2) die Treffer mit feet aus stehen unveraendert und in derselben Reihenfolge am Anfang der Liste mit feet an
    expect(an.treffer.slice(0, aus.treffer.length)).toEqual(aus.treffer);
    // (2) die Flaechen im Bild-Weg sind genau die Rechnung "nur dazu" aus den Treffern des ersten Durchgangs (feet aus) und den neuen Fuss-Treffern am Ende der Liste;
    // verschmelzen gleichrangige Flaechen im Bild-Weg, sind die Flaechen ausser feet nicht mehr einzeln mit denen ohne feet vergleichbar, darum wird hier nachgerechnet
    const bildE = vervollstaendige({ schwelle: 0.1, zonen: zonen({}), rand: 0.15, stil: 'mosaik' } as any);
    const neuFuss = an.treffer.slice(aus.treffer.length);
    expect(bildFlaechenNurDazu(aus.treffer, neuFuss, aus.treffer, bildE, false, an.breite, an.hoehe, true)).toEqual(an.flaechen);
    // (2) ohne `verschmelzen` (kein zweiter Durchgang) sind die Flaechen der Zonen ausser feet mit feet an und aus gleich
    const ohneFuss = (l: any[]) => l.filter((x) => x.zone !== 'feet');
    const anOhne = await pruefeBild(f.datei, { verschmelzen: false });
    const ausOhne = await pruefeBild(f.datei, { feetAn: false, verschmelzen: false });
    expect(anOhne.treffer).toEqual(aus.treffer);
    expect(ohneFuss(anOhne.flaechen)).toEqual(ohneFuss(ausOhne.flaechen));
    // (3) zwei Pruefungen desselben Bilds liefern dasselbe
    expect(nochmal.treffer).toEqual(an.treffer);
    expect(nochmal.flaechen).toEqual(an.flaechen);
    // (4) Gegenprobe: mit feet aus keine Flaeche der Zone feet, mit feet an mindestens eine
    expect(aus.flaechen.filter((x) => x.zone === 'feet')).toEqual([]);
    expect(anOhne.flaechen.filter((x) => x.zone === 'feet').length).toBeGreaterThan(0);
    // (4) im Bild-Weg kann eine Fuss-Flaeche in einer gleichrangigen verschmolzen sein: jeder Fuss-Treffer ist dann trotzdem von den Flaechen gedeckt
    for (const t of an.treffer.filter((x) => x.zone === 'feet')) {
      expect(deckung(t.box as Box, an.flaechen.map((x) => x.box as Box)), `${f.datei}: Fuss-Treffer ${JSON.stringify(t.box)} im Bild-Weg gedeckt`).toBeGreaterThanOrEqual(100);
    }
  });
}

const sohlenDeckung = (f: Fall, breite: number, hoehe: number, boxen: Box[]) =>
  f.sohlen.map((s) => ({
    name: s.name,
    prozent: deckung([Math.round((s.box[0] * breite) / ORIGINAL_BREITE), Math.round((s.box[1] * hoehe) / ORIGINAL_HOEHE), Math.round((s.box[2] * breite) / ORIGINAL_BREITE), Math.round((s.box[3] * hoehe) / ORIGINAL_HOEHE)], boxen),
  }));
const laeufeStand = async (): Promise<number> => (await ausWorker(worker, { ziel: 'erkenner', typ: 'status' })).laeufe;

// (5) Schwelle ist nur ein Filter. Nur Koerperzonen an (Gesichtszonen aus, YuNet laeuft nicht). Liegt ein Wert der Liste bei 0,10 auf einer der Schwellen
// (Rundungsfall: der Treffer traegt den gerundeten Wert, die Schwelle wirkt auf den rohen), wird eine Schwelle daneben genommen und im Protokoll gemeldet.
for (const f of FAELLE) {
  test(`Fuesse ${f.datei}: die Schwelle ist nur ein Filter auf die Liste bei 0,10 (5)`, async () => {
    const basisListe = (await pruefeBild(f.datei, { nurKoerper: true, schwelle: 0.1 })).treffer;
    expect(basisListe.some((t) => t.quelle === 'yunet')).toBe(false);
    for (const wunsch of [0.15, 0.2, 0.25]) {
      let s = wunsch;
      if (basisListe.some((t) => Math.abs(t.score - s) < 0.0006)) {
        s = wunsch + 0.0123;
        console.log(`chromium: ${f.datei}: ein Treffer liegt auf ${wunsch}, Schwelle daneben ${s}`);
      }
      const hoch = (await pruefeBild(f.datei, { nurKoerper: true, schwelle: s })).treffer;
      expect(hoch, `${f.datei} bei Schwelle ${s}`).toEqual(basisListe.filter((t) => t.score >= s));
    }
  });
}

// (6) Kosten ueber den Zaehler `laeufe` des Status: ein Lauf je Pruefung fuer den ersten Durchgang, dazu je Ausschnitt einer.
test('Fuesse: Kosten im Zaehler laeufe (6)', async () => {
  const messe = async (datei: string, w: Wahl) => {
    const vor = await laeufeStand();
    const a = await pruefeBild(datei, w);
    return { delta: (await laeufeStand()) - vor, antwort: a };
  };
  const aus = await messe(FAELLE[0]!.datei, { feetAn: false });
  expect(aus.delta, 'feet aus, kein Personen-Preset: ein Lauf').toBe(1);
  const portraet = await messe(PORTRAET, {});
  console.log(`chromium: Laeufe feet an ${PORTRAET}: ${portraet.delta}, feet-Treffer ${portraet.antwort.treffer.filter((t) => t.zone === 'feet').length}`);
  expect(portraet.delta, 'feet an, Bild ohne Fuss-Treffer: ein Lauf').toBe(1);
  const sitz = await messe(FAELLE[0]!.datei, {});
  const ausschnitte = fussAusschnitte(aus.antwort.treffer, aus.antwort.breite, aus.antwort.hoehe);
  console.log(`chromium: Laeufe feet an ${FAELLE[0]!.datei}: ${sitz.delta}, Ausschnitte ${JSON.stringify(ausschnitte)}`);
  expect(sitz.delta).toBe(1 + ausschnitte.length);
  expect(sitz.delta).toBeGreaterThanOrEqual(2);
  expect(sitz.delta).toBeLessThanOrEqual(1 + FUSS_MAX_AUSSCHNITTE);
});

// (9) Kosten: der zweite Durchgang laeuft nur im Bild-Weg (`verschmelzen`). Im Video-Anfang und bei Canvas (ohne `verschmelzen`, ohne `vorrang`) und im Zonen-Video (`vorrang`) steigt der Zaehler
// um genau 1 je Pruefung, auch bei einem Bild mit Ausschnitten; im Bild-Weg um 1 plus alle Ausschnitte.
// Mindestens eines der Bilder muss im Bild-Weg zwei oder mehr Ausschnitte haben, sonst zeigt der Test den Unterschied nicht (dann ein Bild mit zwei getrennten Fuessen waehlen).
test('Fuesse: Kosten, Video-Anfang, Canvas und Zonen-Video ohne Ausschnitt, der Bild-Weg rechnet alle (9)', async () => {
  let meisteAusschnitte = 0;
  for (const datei of [GANZ, FAELLE[0]!.datei, FAELLE[1]!.datei]) {
    const erster = await pruefeBild(datei, { feetAn: false });
    const ausschnitte = fussAusschnitte(erster.treffer, erster.breite, erster.hoehe);
    meisteAusschnitte = Math.max(meisteAusschnitte, ausschnitte.length);
    const vor = await laeufeStand();
    await pruefeBild(datei, { vorrang: true, verschmelzen: false });
    const video = (await laeufeStand()) - vor;
    const vor1 = await laeufeStand();
    await pruefeBild(datei, { verschmelzen: false });
    const anfang = (await laeufeStand()) - vor1;
    const vor2 = await laeufeStand();
    await pruefeBild(datei, {});
    const bild = (await laeufeStand()) - vor2;
    console.log(`chromium: Laeufe ${datei}: Ausschnitte ${ausschnitte.length}, Zonen-Video ${video}, Video-Anfang und Canvas ${anfang}, Bild-Weg ${bild}`);
    expect(video, `${datei} Zonen-Video`).toBe(1);
    expect(anfang, `${datei} Video-Anfang und Canvas`).toBe(1);
    expect(bild, `${datei} Bild-Weg`).toBe(1 + ausschnitte.length);
  }
  expect(meisteAusschnitte, 'ein Bild mit mindestens zwei Ausschnitten im Bild-Weg').toBeGreaterThanOrEqual(2);
});

// (7) Personen-Preset: (a) mit feet aus lief der zweite Durchgang (mehr Fuss-Treffer als im ersten Durchgang allein, dessen Treffer unveraendert vorn stehen),
// (b) nur dazu, gerechnet (Bild-Weg, mit `verschmelzen`): jede Flaeche allein aus den Treffern des ersten Durchgangs ist von den Flaechen der Antwort gedeckt, (c) mit feet an decken die Flaechen beide Sohlen.
// Bei feet aus wird KEINE Sohlen-Deckung verlangt: `berechnePersonen` (zonen.ts) bildet Gruppen nach Naehe und nimmt eine Gruppe nur, wenn ein Treffer einer eingeschalteten Zone
// darin liegt; Fuesse weit unter dem Rumpf (Sitzbild 6) bilden eine eigene Gruppe, die bei feet aus nicht zaehlt, mit und ohne die neuen Treffer. Die Deckungswerte stehen nur im Protokoll.
// (8) Video-Anfang, Canvas und Zonen-Video bekommen keinen zweiten Durchgang; der Bild-Weg (mit `verschmelzen`) deckt beide Sohlen: ueber die Flaechen gerechnet.
for (const f of FAELLE) {
  test(`Fuesse ${f.datei}: Personen-Preset mit feet aus, Videowege ohne zweiten Durchgang, Bild-Weg deckt beide Sohlen (7, 8)`, async () => {
    const person = await pruefeBild(f.datei, { feetAn: false, preset: 'person-mosaik' });
    const feet = person.treffer.filter((t) => t.zone === 'feet');
    const pDeckung = sohlenDeckung(f, person.breite, person.hoehe, person.flaechen.map((x) => x.box as Box));
    console.log(`chromium: ${f.datei} Personen-Preset, feet aus: feet-Treffer ${JSON.stringify(feet.map((t) => [t.score, t.box]))}, Deckung der Flaechen ${pDeckung.map((w) => `${w.name} ${w.prozent.toFixed(1)}`)}`);
    expect(feet.length).toBeGreaterThanOrEqual(2);
    // (7a) der zweite Durchgang lief: der erste Durchgang allein (feet aus, kein Personen-Preset, dort laeuft kein zweiter Durchgang) steht unveraendert vorn, es kommen Fuss-Treffer dazu
    const erster = await pruefeBild(f.datei, { feetAn: false });
    expect(person.treffer.slice(0, erster.treffer.length)).toEqual(erster.treffer);
    expect(feet.length, `${f.datei}: mehr Fuss-Treffer als im ersten Durchgang`).toBeGreaterThan(erster.treffer.filter((t) => t.zone === 'feet').length);
    // (7b) nur dazu, gerechnet mit berechneBildFlaechen wie der Erkenner im Bild-Weg (Treffer des ersten Durchgangs, ganzVerdecken aus, mit verschmelzen)
    const e = vervollstaendige({ schwelle: 0.1, zonen: zonen({ feetAn: false }), rand: 0.15, preset: 'person-mosaik' } as any);
    const basis = berechneBildFlaechen(erster.treffer, erster.treffer, e, false, erster.breite, erster.hoehe, true);
    const antwortBoxen = person.flaechen.map((x) => x.box as Box);
    expect(basis.length).toBeGreaterThan(0);
    for (const b of basis) expect(deckung(b.box as Box, antwortBoxen), `${f.datei}: Flaeche ${JSON.stringify(b.box)} des ersten Durchgangs ungedeckt`).toBeGreaterThanOrEqual(100);
    // (7c) mit feet an decken die Flaechen beide Sohlen
    const mitFuss = await pruefeBild(f.datei, { preset: 'person-mosaik' });
    const cD = sohlenDeckung(f, mitFuss.breite, mitFuss.hoehe, mitFuss.flaechen.map((x) => x.box as Box));
    console.log(`chromium: ${f.datei} Personen-Preset, feet an: Deckung der Flaechen ${cD.map((w) => `${w.name} ${w.prozent.toFixed(1)}`)}`);
    expect(cD.every((w) => w.prozent >= MIN_DECKUNG), `${f.datei} Personen-Preset feet an: ${JSON.stringify(cD)}`).toBe(true);
    // (8) Video-Anfang und Canvas (ohne `verschmelzen`, ohne `vorrang`) und Zonen-Video (`vorrang`, ohne `verschmelzen`): kein zweiter Durchgang, Treffer und Flaechen sind die des ersten
    // Durchgangs allein (Treffer: Antwort mit feet aus; Flaechen: berechneBildFlaechen aus diesen Treffern mit feet an, ohne `verschmelzen`, wie der Erkenner). Kein neuer Fuss-Treffer.
    const videoE = vervollstaendige({ schwelle: 0.1, zonen: zonen({}), rand: 0.15, stil: 'mosaik' } as any);
    for (const [name, w] of [['Video-Anfang und Canvas', { verschmelzen: false }], ['Zonen-Video', { vorrang: true, verschmelzen: false }]] as [string, Wahl][]) {
      const video = await pruefeBild(f.datei, w);
      expect(video.treffer, `${f.datei} ${name}: Treffer gleich dem ersten Durchgang allein`).toEqual(erster.treffer);
      expect(video.flaechen, `${f.datei} ${name}: Flaechen gleich der Rechnung aus dem ersten Durchgang allein`).toEqual(berechneBildFlaechen(erster.treffer, erster.treffer, videoE, false, erster.breite, erster.hoehe, false));
      console.log(`chromium: ${f.datei} ${name}: ${video.treffer.length} Treffer, ${video.flaechen.length} Flaechen, gleich dem ersten Durchgang`);
    }
    // Bild-Weg (mit `verschmelzen`): beide Sohlen zu mindestens MIN_DECKUNG Prozent gedeckt
    const bild = await pruefeBild(f.datei, { verschmelzen: true });
    const d = sohlenDeckung(f, bild.breite, bild.hoehe, bild.flaechen.map((x) => x.box as Box));
    console.log(`chromium: ${f.datei} Bild-Weg: Deckung der Flaechen ${d.map((x) => `${x.name} ${x.prozent.toFixed(1)}`)}`);
    expect(d.every((x) => x.prozent >= MIN_DECKUNG), `${f.datei} Bild-Weg: ${JSON.stringify(d)}`).toBe(true);
  });
}

// Zuletzt, und beide Bilder in einem Test: ein Rot bei einem Bild laesst das andere nicht ungemessen (der serielle Modus ueberspringt nach einem Fehler den Rest).
test(`Fuesse: beide Sohlen beider Bilder sind zu mindestens ${MIN_DECKUNG} Prozent von den Fuss-Treffern gedeckt (1)`, async () => {
  const meldungen: string[] = [];
  let alleGedeckt = true;
  for (const f of FAELLE) {
    const an = await pruefeBild(f.datei);
    const sx = an.breite / ORIGINAL_BREITE;
    const sy = an.hoehe / ORIGINAL_HOEHE;
    const feet = an.treffer.filter((t) => t.zone === 'feet').map((t) => t.box as Box);
    const werte = f.sohlen.map((s) => {
      const b: Box = [Math.round(s.box[0] * sx), Math.round(s.box[1] * sy), Math.round(s.box[2] * sx), Math.round(s.box[3] * sy)];
      return { name: s.name, prozent: deckung(b, feet) };
    });
    if (!werte.every((w) => w.prozent >= MIN_DECKUNG)) alleGedeckt = false;
    const erster = (await pruefeBild(f.datei, { feetAn: false })).treffer;
    const ausschn = fussAusschnitte(erster, an.breite, an.hoehe);
    meldungen.push(`${f.datei}: Deckung ${werte.map((w) => `${w.name} ${w.prozent.toFixed(1)} Prozent`).join(', ')}, feet-Treffer ${JSON.stringify(an.treffer.filter((t) => t.zone === 'feet').map((t) => [t.score, t.box]))}, Ausschnitte ${JSON.stringify(ausschn)}`);
  }
  const meldung = `verlangt mindestens ${MIN_DECKUNG} Prozent je Sohle; ${meldungen.join(' | ')}`;
  console.log(`chromium: ${meldung}`);
  expect(alleGedeckt, meldung).toBe(true);
});
