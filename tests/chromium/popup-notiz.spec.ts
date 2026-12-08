// Chromium, Test E6 (Demo-Bauplan 322 Abschnitt 6, Vertrag B Abschnitt 5.3): Pack-Zeile und Mias Notiz im Popup. Die Uhr stellt der Testhaken `veil-pack-notiz`
// ({ uhr: ms } in storage.local), Ledger und Einstieg werden gesetzt. Alles mit echten Klicks auf der Popup-Seite (chrome-extension://<id>/popup.html als Tab).
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ankerFuerReiter } from '../../entrypoints/options/reiter-daten';
import { FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam';
import { MESS_QUELLE, wertungRing, type FokusMass } from '../gemeinsam/optik-mess-b.mjs';
import { NOTIZ_ABSTELLEN, NOTIZ_NICHT_JETZT, NOTIZ_RUNDE, NOTIZ_WOCHE, NOTIZ_ZEIGEN, PACK_ZEILE_KNOPF, PACK_ZEILE_SATZ } from '../../entrypoints/popup/notiz-texte';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '../..');
const erweiterung = path.join(wurzel, process.env.VEIL_AUSGABE ?? '.output', 'chrome-mv3');
const port = Number(process.env.VEIL_FIXTURE_PORT ?? 47173);
const SEITE = `http://localhost:${port}/hello.html`;
const ANKER_LOOK = `#${ankerFuerReiter('stil')}`; // der Anker, den options.html nach dem Lesen von #schau-<kennung> setzt (schau-anker.ts)

const TAG = 24 * 60 * 60 * 1000;
const EINSTIEG_ZEIT = new Date(2026, 11, 1, 10, 0).getTime(); // 1.12.2026, Ortszeit
const UHR = new Date(2026, 11, 20, 10, 0).getTime(); // 19 Tage danach
const LEDGER_SEIT = 1000;
const ortsTag = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const GANZER_TAG = [{ tage: [0, 1, 2, 3, 4, 5, 6], von: 0, bis: 0 }];
const packMit = (freischaltungen: string[]) => ({ id: 't', version: '1.0.0', titel: 'T', freischaltungen, bilder: 3, groesse: 1, importiert: 1 });
const SCHLUESSEL = ['pack', 'steigerung', 'einstellungen', 'einstieg', 'ledger', 'packNotiz', 'veil-pack-notiz'];

let profil = '';
let context: BrowserContext;
let id = '';
const popupUrl = () => `chrome-extension://${id}/popup.html`;
const lies = (seite: Page, k: string) => seite.evaluate(async (k) => ((await (globalThis as any).chrome.storage.local.get(k)) as Record<string, any>)[k], k);
const schreibe = (seite: Page, o: Record<string, unknown>) => seite.evaluate((o) => (globalThis as any).chrome.storage.local.set(o), o);

// Eine neutrale Erweiterungsseite zum Setzen und Lesen des Speichers (nie die Seite, die gerade geprueft wird).
let wache: Page;

interface Lage {
  uhr?: number;
  zensiert?: number;
  einstellungen?: Record<string, unknown>;
  einstieg?: boolean; // Standard: Einstieg erledigt, 19 Tage her
  pack?: string[]; // Freischaltungen eines Dummy-Packs
  packNotiz?: Record<string, unknown>;
}
// Setzt den ganzen Zustand neu (nie Reste eines Tests).
async function lege(l: Lage = {}): Promise<void> {
  await wache.evaluate((k) => (globalThis as any).chrome.storage.local.remove(k), SCHLUESSEL);
  const o: Record<string, unknown> = {
    'veil-pack-notiz': { uhr: l.uhr ?? UHR },
    einstellungen: { version: 1, ...(l.einstellungen ?? {}) },
    ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(l.uhr ?? UHR), heute: {}, gesamt: { zensiert: l.zensiert ?? 140 }, hoechsteStufe: 0 },
  };
  if (l.einstieg !== false) o.einstieg = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'fertig', zeit: EINSTIEG_ZEIT };
  if (l.pack) o.pack = packMit(l.pack);
  if (l.packNotiz) o.packNotiz = l.packNotiz;
  await schreibe(wache, o);
}

async function oeffne(vorher?: (p: Page) => Promise<void>): Promise<Page> {
  const p = await context.newPage();
  await p.setViewportSize({ width: 360, height: 640 });
  if (vorher) await vorher(p);
  await p.goto(popupUrl());
  await expect(p.locator('#status')).not.toBeEmpty();
  return p;
}
// Der Platz ist gezeichnet, wenn Pack-Zeile oder Notiz steht. Fuer "kein Platz" (mit Pack) wartet der Aufrufer selbst.
// Sichtbare Bedienelemente (Knopf oder Verweis), die das Wort "Mia Pack" tragen: der Weg zum Pack (Leitung B, abgenommene Vorlage: ein Weg ohne Pack).
const wegeZumPack = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a')]
      .filter((e) => /Mia Pack/.test(e.textContent ?? '') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => e.id),
  );
const gezeichnet = (p: Page) => expect(p.locator('#pack-zeile, #pack-notiz')).toHaveCount(1);

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  profil = await mkdtemp(path.join(tmpdir(), 'veil-notiz-'));
  context = await chromium.launchPersistentContext(profil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${erweiterung}`, `--load-extension=${erweiterung}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
  id = new URL(worker.url()).host;
  wache = await context.newPage();
  await wache.goto(`chrome-extension://${id}/hilfe.html`);
});

test.afterEach(async () => {
  await wache.evaluate((k) => (globalThis as any).chrome.storage.local.remove(k), SCHLUESSEL);
});

test.afterAll(async () => {
  await context?.close();
  if (profil) await rm(profil, { recursive: true, force: true });
});

test('E6: die Notiz erscheint mit dem Satz der Runde, in Mias Blase, mit drei Knoepfen; die Anzeige ist gebucht', async () => {
  await lege({ zensiert: 140 });
  const p = await oeffne();
  try {
    const notiz = p.locator('#pack-notiz');
    await expect(notiz).toBeVisible();
    await expect(notiz).toHaveAttribute('role', 'note');
    await expect(notiz.locator('p.wer')).toHaveText('Mia');
    await expect(notiz.locator('p.stimme')).toHaveText(NOTIZ_RUNDE(100));
    await expect(p.locator('#notiz-zeigen')).toHaveText(NOTIZ_ZEIGEN);
    await expect(p.locator('#notiz-nicht-jetzt')).toHaveText(NOTIZ_NICHT_JETZT);
    await expect(p.locator('#notiz-abstellen')).toHaveText(NOTIZ_ABSTELLEN);
    // die Pack-Zeile entfaellt, solange die Notiz steht; der Platz ist sichtbar
    await expect(p.locator('#pack-zeile')).toHaveCount(0);
    await expect(p.locator('#pack-ort')).toBeVisible();
    // Mit Notiz kein zweiter Weg zum Pack: weder Pack-Zeile noch ein sichtbarer Knopf mit "Mia Pack"
    expect(await wegeZumPack(p)).toEqual([]);
    // gebucht: Beginn, Tag, Runde (nur Zahlen und Zeit, nie ein Text)
    await expect.poll(async () => (await lies(wache, 'packNotiz'))?.letzteAnzeige).toBe(UHR);
    const s = await lies(wache, 'packNotiz');
    expect(s.anzeigeTag).toBe(ortsTag(UHR));
    expect(s.anzeigeZahl).toBe(100);
    expect(s.runde).toBe(100);
    expect(s.erledigtTag).toBeNull();
    expect(s.aus).toBe(false);
    console.log(`popup-notiz: Notiz Runde 100 gezeigt und gebucht (letzteAnzeige ${s.letzteAnzeige})`);
  } finally {
    await p.close();
  }
});

test('E6 N6: am selben Tag steht bei erneutem Oeffnen derselbe Satz, auch Stunden spaeter, und der Beginn bleibt', async () => {
  await lege({ zensiert: 140 });
  const erste = await oeffne();
  await expect(erste.locator('#pack-notiz p.stimme')).toHaveText(NOTIZ_RUNDE(100));
  await expect.poll(async () => (await lies(wache, 'packNotiz'))?.letzteAnzeige).toBe(UHR);
  await erste.close();
  // Ledger waechst, Uhr acht Stunden weiter: derselbe Tag, derselbe Satz
  await schreibe(wache, { ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR), heute: {}, gesamt: { zensiert: 400 }, hoechsteStufe: 0 }, 'veil-pack-notiz': { uhr: UHR + 8 * 60 * 60 * 1000 } });
  const zweite = await oeffne();
  try {
    await expect(zweite.locator('#pack-notiz p.stimme')).toHaveText(NOTIZ_RUNDE(100));
    await expect(zweite.locator('#pack-notiz p.stimme')).not.toContainText('300');
    expect((await lies(wache, 'packNotiz')).letzteAnzeige).toBe(UHR);
  } finally {
    await zweite.close();
  }
});

test('E6: Runde 1,000 nennt die Zahl mit Komma; ohne neue Runde kommt der Wochen-Satz ohne Zahl', async () => {
  await lege({ zensiert: 1200 });
  const p = await oeffne();
  try {
    await expect(p.locator('#pack-notiz p.stimme')).toHaveText(NOTIZ_RUNDE(1000));
    await expect(p.locator('#pack-notiz p.stimme')).toContainText('1,000');
  } finally {
    await p.close();
  }
  // Runde 100 ist schon genannt, die Anzeige liegt 8 Tage zurueck, der Zaehler steht bei 140: Wochen-Satz
  const alt = UHR - 8 * TAG;
  await lege({
    zensiert: 140,
    packNotiz: { version: 1, aus: false, letzteAnzeige: alt, anzeigeTag: ortsTag(alt), erledigtTag: ortsTag(alt), runde: 100, ledgerSeit: LEDGER_SEIT, anzeigeZahl: 100 },
  });
  const q = await oeffne();
  try {
    await expect(q.locator('#pack-notiz p.stimme')).toHaveText(NOTIZ_WOCHE);
    expect(NOTIZ_WOCHE).not.toMatch(/\d/);
    expect((await lies(wache, 'packNotiz')).anzeigeZahl).toBeNull();
  } finally {
    await q.close();
  }
});

test('E6: ohne Notiz steht die Pack-Zeile mit drei Proben, dem Satz und dem Knopf; sie steht auch in Pause und bei Calm mode', async () => {
  const faelle: Array<[string, Lage]> = [
    ['Einstieg erst vor wenigen Tagen', { uhr: EINSTIEG_ZEIT + 3 * TAG }],
    ['Pause', { einstellungen: { pause: true } }],
    ['Calm mode', { einstellungen: { ruhig: true } }],
    ['Tight hours ohne faellige Notiz (kein Einstieg)', { einstieg: false, einstellungen: { kontrolle: { zeiten: GANZER_TAG } } }],
  ];
  for (const [name, lage] of faelle) {
    await lege(lage);
    const p = await oeffne();
    try {
      await expect(p.locator('#pack-zeile'), name).toBeVisible();
      await expect(p.locator('#pack-notiz'), name).toHaveCount(0);
      await expect(p.locator('#pack-ort')).toBeVisible();
      await expect(p.locator('#pack-zeile .pack-probe svg')).toHaveCount(3);
      await expect(p.locator('#pack-zeile .pack-proben')).toHaveAttribute('aria-hidden', 'true');
      await expect(p.locator('#pack-zeile .pack-zeile-satz')).toHaveText(PACK_ZEILE_SATZ);
      await expect(p.locator('#pack-zeile-knopf')).toHaveText(PACK_ZEILE_KNOPF);
      await expect(p.locator('#pack-zeile-knopf')).toHaveAttribute('data-art', 'umriss');
      console.log(`popup-notiz: Pack-Zeile (${name}) ${await p.locator('#pack-ort').evaluate((e) => e.getBoundingClientRect().height)} hoch, Popup ${await p.evaluate(() => document.documentElement.scrollHeight)}`);
      // Ohne Pack genau ein Weg zum Pack: der Knopf der Pack-Zeile (P1 versteckt #pack-link und #erwachsen-pack-link)
      expect(await wegeZumPack(p), name).toEqual(['pack-zeile-knopf']);
      // nichts in der Pause gebucht
      expect(await lies(wache, 'packNotiz'), name).toBeUndefined();
    } finally {
      await p.close();
    }
  }
  console.log(`popup-notiz: Pack-Zeile in ${faelle.length} Lagen ohne Notiz, nichts gebucht`);
});

test('E6: der Knopf der Pack-Zeile oeffnet options.html#neu', async () => {
  await lege({ einstieg: false });
  const p = await oeffne();
  await expect(p.locator('#pack-zeile-knopf')).toBeVisible();
  const neu = context.waitForEvent('page');
  await p.locator('#pack-zeile-knopf').click();
  const optionen = await neu;
  try {
    await expect.poll(() => optionen.url()).toBe(`chrome-extension://${id}/options.html#neu`);
  } finally {
    await optionen.close();
  }
});

test('E6: nie in Pause, nie bei Calm mode, nie mit Pack (auch mit strengen Zeiten), nie ohne Einstieg, nie abgestellt', async () => {
  const nie: Array<[string, Lage]> = [
    ['Pause', { einstellungen: { pause: true } }],
    ['Calm mode', { einstellungen: { ruhig: true } }],
    ['Einstieg fehlt', { einstieg: false }],
    ['abgestellt', { packNotiz: { version: 1, aus: true } }],
  ];
  for (const [name, lage] of nie) {
    await lege(lage);
    const p = await oeffne();
    try {
      await expect(p.locator('#pack-zeile'), name).toBeVisible();
      await expect(p.locator('#pack-notiz'), name).toHaveCount(0);
      expect((await lies(wache, 'packNotiz'))?.letzteAnzeige ?? null, name).toBeNull();
    } finally {
      await p.close();
    }
  }
  // Mit Pack (Dummy-Pack), auch mit Zeitplan und strenger Zeit: der Platz bleibt leer und verborgen
  const mitPack: Array<[string, Lage]> = [
    ['Pack', { pack: ['stil:mia-patch'] }],
    ['Pack und Tight hours', { pack: ['kontrolle:zeitplan', 'zensur:steigerung'], einstellungen: { kontrolle: { zeiten: GANZER_TAG } } }],
  ];
  for (const [name, lage] of mitPack) {
    await lege(lage);
    const p = await oeffne();
    try {
      await expect(p.locator('#preset-name')).not.toBeEmpty();
      await p.waitForTimeout(600); // Zeit genug, dass ein falscher Platz erschiene
      await expect(p.locator('#pack-ort'), name).toBeHidden();
      await expect(p.locator('#pack-ort'), name).toBeEmpty();
      await expect(p.locator('#pack-notiz, #pack-zeile'), name).toHaveCount(0);
      expect((await lies(wache, 'packNotiz'))?.letzteAnzeige ?? null, name).toBeNull();
    } finally {
      await p.close();
    }
  }
  // Das Pack kommt waehrend das Popup offen ist dazu: Notiz oder Zeile verschwinden
  await lege({});
  const p = await oeffne();
  try {
    await expect(p.locator('#pack-notiz')).toBeVisible();
    await schreibe(wache, { pack: packMit(['stil:mia-patch']) });
    await expect(p.locator('#pack-ort')).toBeHidden();
    await expect(p.locator('#pack-notiz, #pack-zeile')).toHaveCount(0);
  } finally {
    await p.close();
  }
});

test('E6: ein unlesbarer Stand der Notiz heisst keine Notiz, nichts wird geschrieben, die Pack-Zeile steht', async () => {
  await lege({});
  const p = await oeffne(async (seite) => {
    await seite.addInitScript(() => {
      const lokal = (globalThis as any).chrome.storage.local;
      const echt = lokal.get.bind(lokal);
      lokal.get = (k: unknown, ...rest: unknown[]) => (k === 'packNotiz' ? Promise.reject(new Error('unlesbar')) : echt(k, ...rest));
    });
  });
  try {
    await expect(p.locator('#pack-zeile')).toBeVisible();
    await expect(p.locator('#pack-notiz')).toHaveCount(0);
    await p.waitForTimeout(400);
    await expect(p.locator('#pack-notiz')).toHaveCount(0);
    expect(await lies(wache, 'packNotiz')).toBeUndefined();
    await expect(p.locator('#fehler')).toBeHidden();
  } finally {
    await p.close();
  }
});

test('E6: "Not now" nimmt die Notiz weg, die Pack-Zeile steht, am selben Tag kommt sie nicht wieder', async () => {
  await lege({});
  const p = await oeffne();
  try {
    await expect(p.locator('#pack-notiz')).toBeVisible();
    await p.locator('#notiz-nicht-jetzt').click();
    await expect(p.locator('#pack-notiz')).toHaveCount(0);
    await expect(p.locator('#pack-zeile')).toBeVisible();
    await expect.poll(async () => (await lies(wache, 'packNotiz'))?.erledigtTag).toBe(ortsTag(UHR));
    const s = await lies(wache, 'packNotiz');
    expect(s.aus).toBe(false);
    expect(s.letzteAnzeige).toBe(UHR);
    await expect(p.locator('#fehler')).toBeHidden();
  } finally {
    await p.close();
  }
  const q = await oeffne();
  try {
    await expect(q.locator('#pack-zeile')).toBeVisible();
    await expect(q.locator('#pack-notiz')).toHaveCount(0);
  } finally {
    await q.close();
  }
  // Nach sieben Tagen und mehr kommt sie wieder (N4), mit der naechsten Runde
  await schreibe(wache, { 'veil-pack-notiz': { uhr: UHR + 7 * TAG + 60_000 }, ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR + 8 * TAG), heute: {}, gesamt: { zensiert: 350 }, hoechsteStufe: 0 } });
  const r = await oeffne();
  try {
    await expect(r.locator('#pack-notiz p.stimme')).toHaveText(NOTIZ_RUNDE(300));
  } finally {
    await r.close();
  }
});

test('E6: "Show me" bucht die Antwort und oeffnet options.html#schau-mia-wort', async () => {
  await lege({});
  const p = await oeffne();
  await expect(p.locator('#pack-notiz')).toBeVisible();
  const neu = context.waitForEvent('page');
  await p.locator('#notiz-zeigen').click();
  const optionen = await neu;
  try {
    // Die Seite ersetzt den Anker beim Lesen durch den von Look (schau-anker.ts): geprueft wird der Endzustand (Look offen, die Schau von mia-wort laeuft), nicht der Augenblick.
    // Welche Karte die Schau zeigt, steht nur im Testhaken der Vorschau (data-veil-vorschau: stil, schau); Adresse und Satz sind fuer alle gesperrten Karten gleich.
    await expect
      .poll(
        () =>
          optionen
            .evaluate(() => {
              const s = document.querySelector('.vorschau-spalte .v-vorschau-schau');
              const t = document.querySelector('.vorschau-spalte [data-veil-vorschau]')?.getAttribute('data-veil-vorschau');
              const h = t ? (JSON.parse(t) as { stil?: string; schau?: boolean }) : null;
              return `${location.pathname}${location.hash}|${s ? String(!(s as HTMLElement).hidden) : 'fehlt'}|${h ? `${String(h.stil)}|${String(h.schau)}` : 'kein Haken'}`;
            })
            .catch(() => 'laedt'),
        { message: '"Show me": Einstellungen mit Look offen, die Schau von mia-wort laeuft' },
      )
      .toBe(`/options.html${ANKER_LOOK}|true|mia-wort|true`);
    await expect.poll(async () => (await lies(wache, 'packNotiz'))?.erledigtTag).toBe(ortsTag(UHR));
    expect((await lies(wache, 'packNotiz')).aus).toBe(false);
  } finally {
    await optionen.close();
  }
});

test('E6: "Don’t remind me again" haelt nach Neustart: nach einer Woche und mehr keine Notiz, aus ist gespeichert', async () => {
  await lege({});
  const p = await oeffne();
  await expect(p.locator('#pack-notiz')).toBeVisible();
  await p.locator('#notiz-abstellen').click();
  await expect(p.locator('#pack-notiz')).toHaveCount(0);
  await expect(p.locator('#pack-zeile')).toBeVisible();
  await expect.poll(async () => (await lies(wache, 'packNotiz'))?.aus).toBe(true);
  await p.close(); // Neustart: Popup zu und neu auf
  for (const nach of [8 * TAG, 40 * TAG]) {
    await schreibe(wache, { 'veil-pack-notiz': { uhr: UHR + nach }, ledger: { version: 1, seit: LEDGER_SEIT, tag: ortsTag(UHR + nach), heute: {}, gesamt: { zensiert: 20000 }, hoechsteStufe: 0 } });
    const q = await oeffne();
    try {
      await expect(q.locator('#pack-zeile')).toBeVisible();
      await expect(q.locator('#pack-notiz')).toHaveCount(0);
    } finally {
      await q.close();
    }
    const s = await lies(wache, 'packNotiz');
    expect(s.aus).toBe(true);
  }
  console.log('popup-notiz: Abstellen haelt nach 8 und nach 40 Tagen, packNotiz.aus ist true');
});

test('E6: scheitert das Speichern beim Abstellen, sagt das Popup den Fehlersatz und die Notiz ist trotzdem weg', async () => {
  await lege({});
  const p = await oeffne();
  try {
    await expect(p.locator('#pack-notiz')).toBeVisible();
    await expect(p.locator('#fehler')).toBeHidden();
    await expect.poll(async () => (await lies(wache, 'packNotiz'))?.letzteAnzeige).toBe(UHR); // die Anzeige ist gebucht, bevor das Speichern kaputtgeht
    await p.evaluate(() => {
      (globalThis as any).chrome.storage.local.set = () => Promise.reject(new Error('kaputt'));
    });
    await p.locator('#notiz-abstellen').click();
    await expect(p.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
    await expect(p.locator('#pack-notiz')).toHaveCount(0);
    await expect(p.locator('#pack-zeile')).toBeVisible();
    // nichts gespeichert: beim naechsten Oeffnen ist sie nicht abgestellt
    expect((await lies(wache, 'packNotiz')).aus).toBe(false);
  } finally {
    await p.close();
  }
  // Auch bei "Not now" bleibt der Knopf nicht stumm
  await lege({});
  const q = await oeffne();
  try {
    await expect(q.locator('#pack-notiz')).toBeVisible();
    await expect.poll(async () => (await lies(wache, 'packNotiz'))?.letzteAnzeige).toBe(UHR);
    await q.evaluate(() => {
      (globalThis as any).chrome.storage.local.set = () => Promise.reject(new Error('kaputt'));
    });
    await q.locator('#notiz-nicht-jetzt').click();
    await expect(q.locator('#fehler')).toHaveText(FEHLER_SPEICHERN);
    await expect(q.locator('#pack-notiz')).toHaveCount(0);
  } finally {
    await q.close();
  }
});

test('E6: "Not now" und "Don’t remind me again" sind gleich gross und gleich gestaltet, die Breite des zweiten ist nicht kleiner', async () => {
  await lege({});
  const p = await oeffne();
  try {
    await expect(p.locator('#pack-notiz')).toBeVisible();
    const mass = (sel: string) =>
      p.locator(sel).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          h: r.height, b: r.width, art: el.getAttribute('data-art'), groesse: el.getAttribute('data-groesse'), klasse: el.className,
          schrift: s.fontSize + '|' + s.fontWeight + '|' + s.fontFamily, farbe: s.color, rand: s.borderTopWidth + '|' + s.borderTopColor, grund: s.backgroundColor, ecke: s.borderTopLeftRadius,
        };
      });
    const nicht = await mass('#notiz-nicht-jetzt');
    const aus = await mass('#notiz-abstellen');
    expect(aus.h).toBeCloseTo(nicht.h, 0);
    expect(aus.art).toBe('still');
    expect(nicht.art).toBe('still');
    expect(aus.groesse).toBe(nicht.groesse);
    expect(aus.klasse).toBe(nicht.klasse);
    expect(aus.schrift).toBe(nicht.schrift);
    expect(aus.farbe).toBe(nicht.farbe);
    expect(aus.rand).toBe(nicht.rand);
    expect(aus.grund).toBe(nicht.grund);
    expect(aus.ecke).toBe(nicht.ecke);
    expect(aus.b).toBeGreaterThanOrEqual(nicht.b);
    expect(nicht.h).toBeGreaterThanOrEqual(44); // Ziel, wie alles Bedienbare
    // Knapp wie die Vorlage: die drei Knoepfe stehen in EINER Reihe (gleiche Oberkante, gleiche Hoehe), "Mia" steht im Absatz des Satzes, das Popup bleibt unter 600
    const reihe = await p.evaluate(() => {
      const r = (id: string) => document.getElementById(id)!.getBoundingClientRect();
      const wer = document.querySelector('#pack-notiz .wer')!.getBoundingClientRect();
      const satz = document.querySelector('#pack-notiz .stimme')!.getBoundingClientRect();
      return {
        tops: ['notiz-zeigen', 'notiz-nicht-jetzt', 'notiz-abstellen'].map((i) => r(i).top),
        hoehen: ['notiz-zeigen', 'notiz-nicht-jetzt', 'notiz-abstellen'].map((i) => r(i).height),
        rechts: r('notiz-abstellen').right,
        werUntenGleichSatzOben: wer.top <= satz.top + 1,
        notiz: r('pack-notiz').height,
        ort: r('pack-ort').height,
        gesamt: Math.ceil(document.body.getBoundingClientRect().height),
        breit: document.documentElement.scrollWidth,
      };
    });
    expect(Math.max(...reihe.tops) - Math.min(...reihe.tops)).toBeLessThanOrEqual(1);
    expect(Math.max(...reihe.hoehen) - Math.min(...reihe.hoehen)).toBeLessThanOrEqual(0.5);
    expect(reihe.rechts).toBeLessThanOrEqual(360);
    expect(reihe.breit).toBeLessThanOrEqual(360);
    expect(reihe.werUntenGleichSatzOben).toBe(true);
    console.log(`popup-notiz: Hoehe des Platzes ${reihe.ort}, der Notiz ${reihe.notiz}, des ganzen Popups ${reihe.gesamt} (Grenze 600)`);
    expect(reihe.gesamt).toBeLessThanOrEqual(600);
    // "Show me" ist der umrandete, nicht der stille
    expect(await p.locator('#notiz-zeigen').getAttribute('data-art')).toBe('umriss');
    console.log(`popup-notiz: Not now ${nicht.b}x${nicht.h}, Don't remind me again ${aus.b}x${aus.h}, gleiche Art und Schrift`);
  } finally {
    await p.close();
  }
});

test('E6: bei 320 Breite laeuft nichts waagrecht ueber, die drei Knoepfe bleiben gleich hoch und in der Notiz', async () => {
  await lege({});
  const p = await oeffne();
  try {
    await p.setViewportSize({ width: 320, height: 640 });
    await expect(p.locator('#pack-notiz')).toBeVisible();
    const m = await p.evaluate(() => {
      const r = (e: Element) => e.getBoundingClientRect();
      const notiz = r(document.getElementById('pack-notiz')!);
      const knoepfe = ['notiz-zeigen', 'notiz-nicht-jetzt', 'notiz-abstellen'].map((i) => r(document.getElementById(i)!));
      const text = r(document.querySelector('#notiz-abstellen .v-knopf-text')!);
      return {
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
        notizRechts: notiz.right,
        knopfRechts: Math.max(...knoepfe.map((k) => k.right)),
        textRechts: text.right,
        abstellenRechts: knoepfe[2]!.right,
        links: Math.min(...knoepfe.map((k) => k.left)),
        hoehen: knoepfe.map((k) => k.height),
        blaseRechts: r(document.querySelector('.notiz-blase')!).right,
      };
    });
    expect(m.scroll).toBeLessThanOrEqual(m.client);
    expect(m.knopfRechts).toBeLessThanOrEqual(m.notizRechts + 0.5);
    expect(m.textRechts).toBeLessThanOrEqual(m.abstellenRechts + 0.5);
    expect(m.blaseRechts).toBeLessThanOrEqual(m.notizRechts + 0.5);
    expect(m.links).toBeGreaterThanOrEqual(0);
    expect(Math.max(...m.hoehen) - Math.min(...m.hoehen)).toBeLessThanOrEqual(0.5);
    console.log(`popup-notiz: 320 breit: scrollWidth ${m.scroll}, Knopfreihe endet bei ${m.knopfRechts} (Notiz ${m.notizRechts})`);
  } finally {
    await p.close();
  }
});

test('E6 P1: "Mia is on" und "Pause Mia" stehen mit und ohne Notiz an derselben Stelle (Oberkante auf 1 px)', async () => {
  const messe = async (p: Page) =>
    p.evaluate(() => ({ zustand: document.getElementById('mia-zustand')!.getBoundingClientRect().top, pause: document.getElementById('pause')!.getBoundingClientRect().top }));
  await lege({});
  const mit = await oeffne();
  let a: { zustand: number; pause: number };
  try {
    await expect(mit.locator('#pack-notiz')).toBeVisible();
    a = await messe(mit);
  } finally {
    await mit.close();
  }
  // Ohne Notiz, aber mit erledigtem Einstieg (sonst stuende der Einstiegs-Hinweis ueber Mia und schoebe alles nach unten)
  await lege({ uhr: EINSTIEG_ZEIT + 3 * TAG });
  const ohne = await oeffne();
  let b: { zustand: number; pause: number };
  try {
    await expect(ohne.locator('#pack-zeile')).toBeVisible();
    b = await messe(ohne);
  } finally {
    await ohne.close();
  }
  expect(Math.abs(a.zustand - b.zustand)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.pause - b.pause)).toBeLessThanOrEqual(1);
  console.log(`popup-notiz: Oberkante Zustand ${a.zustand}/${b.zustand}, Pause ${a.pause}/${b.pause} (mit/ohne Notiz)`);
});

test('E6 N7: im Seiten-DOM steht kein Text der Notiz und der Pack-Zeile, auch nicht in offenen Shadow Roots', async () => {
  await lege({});
  const popup = await oeffne();
  try {
    await expect(popup.locator('#pack-notiz')).toBeVisible();
    const seite = await context.newPage();
    try {
      await seite.goto(SEITE);
      await seite.waitForLoadState('load');
      await seite.waitForTimeout(800); // Zeit genug fuer Content-Scripts
      const alles = await seite.evaluate(() => {
        const texte: string[] = [];
        const ids: string[] = [];
        const geh = (wurzel: Document | ShadowRoot | Element) => {
          const w = document.createTreeWalker(wurzel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
          for (let n = w.currentNode as Node | null; n; n = w.nextNode()) {
            if (n.nodeType === Node.TEXT_NODE) texte.push(n.textContent ?? '');
            else {
              const el = n as Element;
              if (el.id) ids.push(el.id);
              if (el.shadowRoot) geh(el.shadowRoot);
            }
          }
        };
        geh(document);
        return { text: texte.join('\n'), ids };
      });
      for (const s of [NOTIZ_RUNDE(100), 'pictures I covered', NOTIZ_ZEIGEN, NOTIZ_NICHT_JETZT, NOTIZ_ABSTELLEN, PACK_ZEILE_SATZ, PACK_ZEILE_KNOPF, 'Mia Pack']) {
        expect(alles.text, `Seiten-DOM nennt "${s}"`).not.toContain(s);
      }
      for (const k of ['pack-notiz', 'pack-zeile', 'pack-ort', 'notiz-zeigen', 'notiz-abstellen', 'notiz-nicht-jetzt']) expect(alles.ids).not.toContain(k);
      console.log(`popup-notiz: Seiten-DOM ohne Notiz-Text (${alles.text.length} Zeichen Text, ${alles.ids.length} Kennungen gelesen)`);
    } finally {
      await seite.close();
    }
  } finally {
    await popup.close();
  }
});

// Etappe 9, Schritt E9f (Regel 10): Tab-Gang ueber Mias Notiz, hell und dunkel. Die drei Knoepfe der Notiz muessen per Tab erreichbar sein und ihr Ring muss stimmen.
test('E9f: Tab-Gang ueber die Notiz, hell und dunkel: die drei Knoepfe werden erreicht, jeder erreichte Ring stimmt', async () => {
  const alle: string[] = [];
  for (const modus of ['hell', 'dunkel']) {
    await lege({ zensiert: 140 });
    const p = await oeffne(async (seite) => {
      await seite.emulateMedia({ colorScheme: modus === 'dunkel' ? 'dark' : 'light' });
    });
    try {
      await expect(p.locator('#pack-notiz')).toBeVisible();
      expect(await p.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), 'Modus ist wirklich eingestellt').toBe(modus === 'dunkel');
      await p.evaluate(MESS_QUELLE);
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const ziele = await p.evaluate(() => (window as any).__veilMess.ziele('body') as { kennung: string }[]);
      const erreicht: FokusMass[] = [];
      for (let i = 0; i < ziele.length + 5; i++) {
        await p.keyboard.press('Tab');
        const m = await p.evaluate(() => (window as any).__veilMess.fokus() as FokusMass | null);
        if (!m) break;
        if (erreicht.length > 0 && m.kennung === erreicht[0]!.kennung) break;
        erreicht.push(m);
      }
      const kennungen = new Set(erreicht.map((m) => m.kennung));
      const fehler: string[] = [];
      for (const m of erreicht) fehler.push(...wertungRing(m));
      if (erreicht.length < 6) fehler.push(`nur ${erreicht.length} Elemente erreicht (mindestens 6): ${[...kennungen].join(' | ')}`);
      for (const sel of ['#notiz-zeigen', '#notiz-nicht-jetzt', '#notiz-abstellen', '#pause', '#alle-einstellungen']) {
        const k = await p.evaluate((s) => { const e = document.querySelector(s); return e ? (window as any).__veilMess.kennung(e) : null; }, sel);
        if (k === null) fehler.push(`${sel} fehlt im Dokument`);
        else if (!kennungen.has(k)) fehler.push(`${sel} (${k}) wurde per Tab nicht erreicht`);
      }
      for (const z of ziele) if (!kennungen.has(z.kennung)) fehler.push(`${z.kennung}: sichtbares Bedienelement, per Tab nicht erreicht`);
      console.log(`popup-notiz: Tab-Gang ${modus}: ${erreicht.length} von ${ziele.length} Zielen erreicht, ${fehler.length} Fehler`);
      alle.push(...fehler.map((f) => `[${modus}] ${f}`));
    } finally {
      await p.emulateMedia({ colorScheme: 'light' }).catch(() => {});
      await p.close();
    }
  }
  expect(alle, alle.join('\n')).toEqual([]);
});
