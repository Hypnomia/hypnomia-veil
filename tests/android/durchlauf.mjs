// Android-Durchlauf (Phase 8): der Weg einer Nutzerin in Firefox fuer Android im Emulator, je Schritt Fotos und Zahlen.
// Aufruf: node tests/android/durchlauf.mjs --alle | --schritt <apis|einstieg|schleier|ziele|aufdecken|pack|sticker|besuch|pause|bedienung|speicher>[,<...>]
// Vorher: Emulator veil-android15 laeuft (ohne Ton), Testbau `VEIL_AUSGABE=.output-android WXT_TESTHAKEN=1 npm run zip:test:firefox`.
// Echtes Pack ueber VEIL_ECHTES_PACK (Pfad nie in Dateien). Fotos nach ../03 Recherche/emulator/phase8-*.png, Zahlen nach
// scripts/messung/ergebnis-android-*.json. Der Firefox-Willkommensdialog wird im Emulator weggetippt (Entscheidung 152, lib.mjs).
//
// Die Schritte `ziele` und `aufdecken` messen je nach Lage: ohne Pack (kein Pack im Speicher) oder mit Pack. `--alle` faehrt sie zweimal,
// vor und nach dem Schritt `pack`; ein einzelner Aufruf misst die Lage, die der Speicher gerade hat. Das Aufdecken (Antwort 6 und 14 der Inhaberin)
// und die Schichten in fremden Seiten brauchen ein Pack (Freischaltung quiz:freilegen, Quiz-Bank): ohne Pack gibt es dort keinen Knopf, kein
// Auge und keinen Riegel (src/schleier/freilegen.ts, Freischaltung quiz:freilegen).
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { By } from 'selenium-webdriver';
import { starteFixtureServer } from '../fixtures-server.mjs';
import { AUSNAHMEN_H_B, FINGERZIEL, MESS_SKRIPT } from '../gemeinsam/handy-mess.mjs';
import { REITER } from '../../entrypoints/options/reiter-daten.ts';
import { TEXT } from '../../src/einstieg/texte.ts';
import * as L from './lib.mjs';

process.env.SE_AVOID_STATS = 'true';
// Unter 48 CSS-Pixeln wirksamer Flaeche gilt ein Fingerziel am Handy als zu klein.
const FINGERZIEL_HANDY = 48;
// Frueher die Grenze der gemeinsamen Messung (handy-mess.mjs), heute nur noch der Marker UNTER44.
const BESTAND_ALT = 44;
// Desktop-Woerter der Wortsuche in `bedienung`: je Eintrag das Wort und ein Muster (Teilwort ohne Wortgrenze, ohne Gross und Klein). "drop" hat eine eigene
// Regel: Mias Saetze im Ledger (src/ledger/texte.ts, Zeilen 93 und 95: "I haven't dropped by yet.", "I drop by a lot, don't I?") sind keine Ablage-Sprache.
const DESKTOP_MUSTER = [
  { wort: 'drop', muster: '\\bdrop\\b(?!\\s+by\\b)' },
  { wort: 'drag', muster: 'drag' },
  { wort: 'Alt+Shift', muster: 'Alt\\+Shift' },
  { wort: 'shortcut', muster: 'shortcut' },
  { wort: 'keyboard', muster: 'keyboard' },
  { wort: 'Ctrl', muster: 'Ctrl' },
  { wort: 'right-click', muster: 'right-click' },
  { wort: 'hover', muster: 'hover' },
  { wort: 'mouse', muster: 'mouse' },
];
// Dieselbe Funktion laeuft in Node (Selbstpruefung unten) und als Text in der Seite (js(...)): keine Bezuege nach aussen.
function desktopTreffer(text, liste) {
  return liste.filter((m) => new RegExp(m.muster, 'i').test(text)).map((m) => m.wort);
}
for (const t of ['Or drop the pack file here.', 'Drop just the one pack file.', 'Hover to see more', 'Press Ctrl+V', 'Use the keyboard shortcut Alt+Shift+M', 'right-click the picture', 'move your mouse', 'Drag the file']) {
  if (desktopTreffer(t, DESKTOP_MUSTER).length === 0) throw new Error(`DESKTOP_MUSTER trifft nicht: ${t}`);
}
for (const t of ['I haven\u2019t dropped by yet.', 'I drop by a lot, don\u2019t I?', 'I stopped by a few times.']) {
  if (desktopTreffer(t, DESKTOP_MUSTER).length > 0) throw new Error(`DESKTOP_MUSTER trifft zu Unrecht: ${t}`);
}
// Die gemeinsame Messung misst die wirksame Flaeche nur unter FINGERZIEL nach: weicht sie von 48 ab, stimmt die Rechnung des Durchlaufs nicht mehr.
if (FINGERZIEL !== FINGERZIEL_HANDY) throw new Error(`FINGERZIEL in tests/gemeinsam/handy-mess.mjs ist ${FINGERZIEL}, der Durchlauf rechnet mit ${FINGERZIEL_HANDY}`);
// Wie src/schleier/freilegen-rein.ts und tests/firefox/schichten-aufdecken.test.mjs.
const SCHARF_MS = 500;
const ZEIGE_MS = 4000;
const EINSTIEG_FERTIG = { version: 1, warnung: true, alter: true, einwilligung: true, interview: 'uebersprungen', zeit: 1 };
const NAMEN = ['apis', 'einstieg', 'schleier', 'ziele', 'aufdecken', 'pack', 'sticker', 'besuch', 'pause', 'bedienung', 'speicher'];
// Reihenfolge von --alle: `ziele`, `aufdecken` und `bedienung` zweimal, ohne Pack vor dem Schritt `pack` und mit Pack danach (beide Lagen brauchen den fertigen Einstieg).
const ALLE = ['apis', 'einstieg', 'schleier', 'ziele', 'aufdecken', 'bedienung', 'pack', 'ziele', 'aufdecken', 'sticker', 'besuch', 'pause', 'bedienung', 'speicher'];
const argv = process.argv.slice(2);
const wahl = argv.includes('--alle') ? ALLE : (argv[argv.indexOf('--schritt') + 1] ?? '').split(',').filter(Boolean);
if (wahl.length === 0 || wahl.some((s) => !NAMEN.includes(s))) {
  console.error(`Aufruf: --alle oder --schritt ${NAMEN.join('|')}`);
  process.exit(2);
}
// Waechter: haengt etwas, endet der Lauf nach 20 Minuten.
setTimeout(() => {
  console.error('android: Zeitlimit 20 min');
  process.exit(1);
}, 20 * 60_000).unref();

if (!L.emulatorBereit()) {
  console.error('android: Emulator nicht bereit (adb, sys.boot_completed)');
  process.exit(1);
}

const ergebnis = { start: new Date().toISOString(), schritte: {} };
let driver;
let server = [];
let code = 0;

// Kleine Helfer im Inhaltskontext.
const js = (code, ...args) => driver.executeScript(code, ...args);
const klick = (css) => js(`document.querySelector(arguments[0]).click()`, css);
const schritt = () => js(`return document.querySelector('#schritt')?.dataset.schritt ?? null`);
const bisSchritt = (soll) => L.bis(`Schritt ${soll}`, async () => (await schritt()) === soll, 15_000);
const sende = (n) => L.imSeitenkontext(driver, `return await api.runtime.sendMessage(args[0]);`, n);

// Mass der Seite: waagrechtes Scrollen, Fingerziele (sichtbare Knoepfe, Links, Beschriftungen) unter 44 px.
async function vermesse() {
  return js(`
    const d = document.documentElement;
    const ziele = [...document.querySelectorAll('button, a[href], label, input, select, summary')]
      .filter((e) => !e.closest('[hidden]') && e.getClientRects().length > 0)
      .map((e) => { const r = e.getBoundingClientRect(); return { art: e.tagName.toLowerCase() + (e.type ? ':' + e.type : ''), text: (e.textContent || e.value || e.id || '').trim().slice(0, 40), h: Math.round(r.height), b: Math.round(r.width) }; })
      .filter((z) => z.h > 0 && z.b > 0);
    return { breite: d.clientWidth, scrollBreite: d.scrollWidth, waagrecht: d.scrollWidth > d.clientWidth,
             knoepfe: ziele.filter((z) => z.art.startsWith('button')).map((z) => z.h),
             klein: ziele.filter((z) => z.h < 44 && !z.art.startsWith('input:checkbox') && !z.art.startsWith('input:radio')) };
  `);
}

// Fenix zeigt nach dem Start den Startbildschirm; eine per loadURI geladene Erweiterungsseite laeuft dann unsichtbar (Breite 0).
// Darum zuerst eine normale Seite laden: danach ist die Seitenansicht vorn und folgende loadURI-Seiten sind sichtbar.
// Steht noch der Startbildschirm vorn, den Tab antippen (Karte "Continue" oder Tab-Uebersicht), wie eine Nutzerin es taete.
// Session 20: nach dem Bildschirmvideo (Schritt schleier) blieb die Tab-Uebersicht vorn, obwohl innerWidth > 0 meldete: erst "Add tab" prueft es.
const trayOffen = () => L.leseOberflaeche().some((n) => /^Add tab$/.test(n.beschreibung));
const seiteVorn = async () => (await js('return innerWidth > 0')) && !trayOffen();
async function seiteNachVorn() {
  if (await seiteVorn()) return;
  const t0 = Date.now();
  while (Date.now() - t0 < 15_000) {
    const k = L.leseOberflaeche();
    if (L.pruefeKeinDialog(k)) {
      await L.raeumeFirefoxDialogeWeg();
      continue;
    }
    // Tab-Uebersicht offen: den Tab mit dem Titel der Seite antippen (Text-Knoten, nicht "Close tab ...").
    const titel = (await js('return document.title').catch(() => '')) || '';
    const imTray = k.some((n) => /^Add tab$/.test(n.beschreibung));
    const karte = titel ? k.find((n) => n.text === titel) : null;
    if (karte) L.tippe(karte.mx, karte.my);
    else if (imTray) {
      const erster = k.find((n) => n.text && n.my > 300 && n.my < 900 && !/protected/i.test(n.text));
      if (erster) L.tippe(erster.mx, erster.my);
    } else {
      const zaehler = k.find((n) => n.id === 'ADDRESSBAR_TABS_COUNTER' || /Tabs Open: \d+\. Tap to switch/.test(n.beschreibung));
      if (zaehler) L.tippe(zaehler.mx, zaehler.my);
    }
    await L.warte(800);
    if (await seiteVorn()) return;
  }
  throw new Error('Seite nicht nach vorn zu holen');
}

async function oeffneErweiterungsseite(seite) {
  // Nach dem Popup (Pause-Schritt) geht der erste Ladeversuch manchmal verloren (Session 20: auch der zweite): bis zu dreimal, dazwischen
  // Firefox nach vorn holen und die Seitenansicht pruefen.
  let ms;
  for (let versuch = 1; ; versuch++) {
    await L.ladeUrl(driver, L.erweiterungsUrl(seite));
    try {
      ms = await L.bisSeite(driver, seite, versuch === 1 ? 10_000 : 15_000);
      break;
    } catch (e) {
      if (versuch >= 3) throw e;
      console.log(`android: ${seite} nicht geladen (Versuch ${versuch}), Firefox nach vorn und noch einmal`);
      L.holeFirefoxNachVorn();
      await L.warte(1500);
      await seiteNachVorn().catch(() => null);
    }
  }
  await seiteNachVorn();
  return ms;
}

// Code im Kontext einer Erweiterungsseite (Speicher, Nachrichten); steht die Ansicht auf einer anderen Seite, wird zuerst die Einstellungsseite geoeffnet.
async function imErweiterungskontext(code, ...args) {
  const protokoll = await js('return location.protocol').catch(() => '');
  if (protokoll !== 'moz-extension:') await oeffneErweiterungsseite('options.html');
  const r = await L.imSeitenkontext(driver, code, ...args);
  if (r && typeof r === 'object' && r.fehlerText) throw new Error(`Erweiterungsseite: ${r.fehlerText}`);
  return r;
}
const speicherLesen = (schluessel) => imErweiterungskontext(`const a = await api.storage.local.get(args[0]); return a[args[0]] ?? null;`, schluessel);
const speicherSchreiben = (teil) => imErweiterungskontext(`await api.storage.local.set(args[0]); return true;`, teil);
// teil: oberste Felder der Einstellungen; `quiz` wird mit dem alten Wert verschmolzen.
const einstellungenMerge = (teil) =>
  imErweiterungskontext(
    `const alt = (await api.storage.local.get('einstellungen')).einstellungen || {}; const neu = { ...alt, ...args[0] };
     if (args[0].quiz) neu.quiz = { ...(alt.quiz || {}), ...args[0].quiz };
     await api.storage.local.set({ einstellungen: neu }); return true;`,
    teil,
  );

// ---------- Schritte ----------

async function apis() {
  await oeffneErweiterungsseite('options.html');
  const r = await L.imSeitenkontext(
    driver,
    `const hat = (n) => n.split('.').reduce((o, k) => (o == null ? undefined : o[k]), api) !== undefined;
     const est = await navigator.storage.estimate().catch((e) => ({ fehler: String(e) }));
     return {
       windows: hat('windows'), windowsGet: hat('windows.get'), idle: hat('idle'), commands: hat('commands'), tabs: hat('tabs'),
       dnr: hat('declarativeNetRequest'), webRequest: hat('webRequest'), menus: hat('menus'), notifications: hat('notifications'),
       persisted: await navigator.storage.persisted().catch(() => null), quotaMB: est.quota ? Math.round(est.quota / 1e6) : null,
       usageMB: est.usage != null ? Math.round(est.usage / 1e5) / 10 : null,
       userAgent: navigator.userAgent, breite: innerWidth, dpr: devicePixelRatio,
     };`,
  );
  console.log('android apis:', JSON.stringify(r));
  ergebnis.schritte.apis = r;
}

// Der ganze Weg der Willkommensseite: Warnung, 18+, Einwilligung, Interview, Ende. `beiAnsicht(name)` laeuft an jeder Ansicht (auch "-unten" fuer den
// unteren Teil langer Seiten). Das Pack bestimmt die Zahl der Seiten (E4e, Regel I1): ohne Pack "Step n of 7" und 4 Fragen, mit Pack "Step n of 9" und 6 Fragen.
async function gehEinstiegDurch(beiAnsicht, mitPack) {
  const soll = { schritte: mitPack ? 9 : 7, fragen: mitPack ? 6 : 4 };
  const zaehler = {};
  const abweichungen = [];
  const lies = () => js(`return document.querySelector('#fortschritt-text')?.textContent.trim() ?? null`);
  const merke = async (name, erwartet) => {
    const ist = await L.bis(`Zaehler ${name}`, async () => (await lies()) === erwartet, 3000, 100).then(() => erwartet, () => lies());
    zaehler[name] = ist;
    if (ist !== erwartet) abweichungen.push(`${name}: "${ist}" statt "${erwartet}"`);
  };
  await bisSchritt('warnung');
  await merke('warnung', TEXT.schrittVon(1, soll.schritte));
  await beiAnsicht('warnung');
  await klick('#warnung-ok');
  await bisSchritt('alter');
  await merke('alter', TEXT.schrittVon(2, soll.schritte));
  await beiAnsicht('alter');
  await klick('#alter-ja');
  await bisSchritt('einwilligung');
  await merke('einwilligung', TEXT.schrittVon(3, soll.schritte));
  await beiAnsicht('einwilligung');
  await klick('#einwilligung-ok');
  // Weiter, solange Interview-Seiten kommen (hoechstens 6 Fragen).
  await bisSchritt('interview-1');
  let n = 0;
  while (n < 7 && /^interview-\d+$/.test((await schritt()) ?? '')) {
    n = Number(((await schritt()) ?? '').split('-')[1]);
    await merke(`interview-${n}`, TEXT.frageVon(n, soll.fragen));
    await beiAnsicht(`interview-${n}`);
    // Unterer Teil langer Seiten auch zeigen
    const hoch = await js('return document.documentElement.scrollHeight > innerHeight + 40');
    if (hoch) {
      await js('scrollTo(0, document.documentElement.scrollHeight)');
      await beiAnsicht(`interview-${n}-unten`);
    }
    await klick('#iv-weiter');
    await L.bis('naechste Seite', async () => (await schritt()) !== `interview-${n}`, 15_000);
  }
  console.log(`android: Interview mit ${n} Seiten`);
  if (n !== soll.fragen) abweichungen.push(`Interview hatte ${n} Seiten statt ${soll.fragen}`);
  await L.bis('Ende', async () => ![`interview-${n}`, null].includes(await schritt()), 15_000);
  const ende = await schritt();
  await beiAnsicht(`ende-${ende}`);
  return { n, ende, zaehler, abweichungen, mitPack };
}

async function einstieg() {
  await oeffneErweiterungsseite('options.html');
  const a = await sende({ ziel: 'hintergrund', typ: 'einstieg-test', zuruecksetzen: true });
  if (!a?.ok) throw new Error(`einstieg-test zuruecksetzen: ${JSON.stringify(a)}`);
  const mitPack = !!(await speicherLesen('pack'));
  await oeffneErweiterungsseite('willkommen.html');
  const seiten = [];
  const halte = async (name) => {
    await L.warte(400);
    const m = await vermesse();
    seiten.push({ name, ...m, foto: L.foto('einstieg', name) });
  };
  const lauf = await gehEinstiegDurch(halte, mitPack);
  ergebnis.schritte.einstieg = { seiten, ende: lauf.ende, mitPack, zaehler: lauf.zaehler, zaehlerAbweichungen: lauf.abweichungen };
  const waagrecht = seiten.filter((s) => s.waagrecht).map((s) => s.name);
  console.log(`android einstieg: ${seiten.length} Ansichten, waagrecht gescrollt: ${waagrecht.length ? waagrecht.join(', ') : 'nie'}, Ende ${lauf.ende}, Zaehler ${JSON.stringify(lauf.zaehler)}`);
  if (lauf.abweichungen.length) throw new Error(`Zaehler der Willkommensseite (${mitPack ? 'mit' : 'ohne'} Pack): ${lauf.abweichungen.join('; ')}`);
}

// Bildschirmlage der Seitenansicht (GeckoView) fuer adb-Tipps auf Seiten-Elemente.
function seitenAnsicht() {
  const k = L.leseOberflaeche();
  const v = k.filter((n) => /GeckoView|engineView|EngineView/i.test(n.klasse + ' ' + n.id)).sort((a, b) => (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1))[0];
  if (!v) throw new Error(`Seitenansicht nicht gefunden (${k.map((n) => n.klasse).filter(Boolean).slice(0, 20).join(', ')})`);
  return v;
}
// Tippt die Mitte eines Seiten-Elements. Fenix scrollt weich: nach scrollIntoView ist das gelesene Rechteck sonst veraltet (Session 25: der Tipp
// auf "Accept and add" landete daneben). Darum sofort scrollen (behavior instant), dann warten, bis das Rechteck zweimal im Abstand gleich ist
// und die Mitte im Fenster liegt und das Element dort das oberste ist, und erst dann auf die frisch gelesene Mitte tippen.
async function tippeElement(css, frist = 8000) {
  const lies = () => js(`const e = document.querySelector(arguments[0]);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const mx = r.left + r.width / 2, my = r.top + r.height / 2;
    const t = document.elementFromPoint(mx, my);
    return { x: r.left, y: r.top, b: r.width, h: r.height, mx, my, iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio,
             versteckt: !!e.closest('[hidden]') || e.getClientRects().length === 0, oben: !!t && (e === t || e.contains(t) || t.contains(e)),
             deckt: t ? (t.id || t.className || t.tagName) : null };`, css);
  const gleich = (a, b) => ['x', 'y', 'b', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.5);
  const imFenster = (a) => a.b > 0 && a.h > 0 && a.mx >= 0 && a.mx <= a.iw && a.my >= 0 && a.my <= a.ih;
  const t0 = Date.now();
  let a = await lies();
  if (!a) throw new Error(`tippeElement: ${css} nicht im Dokument (Reiter nicht gewaehlt oder Seite nicht geladen?)`);
  await js(`document.querySelector(arguments[0]).scrollIntoView({ block: 'center', behavior: 'instant' })`, css);
  let letzte = a;
  while (Date.now() - t0 < frist) {
    await L.warte(250);
    a = await lies();
    await L.warte(250);
    const b = await lies();
    letzte = b ?? a;
    if (a && b && !b.versteckt && gleich(a, b) && imFenster(b) && b.oben) {
      const v = seitenAnsicht();
      L.tippe(v.x1 + b.mx * b.dpr, v.y1 + b.my * b.dpr);
      return;
    }
  }
  throw new Error(`tippeElement: ${css} wurde nicht ruhig und frei im Fenster (letzte Messung ${JSON.stringify(letzte)}); Foto fehler-<schritt> zeigt, was die Seite zeigt`);
}
// Bereich der Einstellungsseite waehlen (acht Bereiche, sichtbar ist nur einer, Standard uebersicht) und warten, bis sein Panel sichtbar ist.
// Ids aus entrypoints/options/reiter-daten.ts (REITER): reiter-<id> (uebersicht, stil, zonen, erwachsen, extras, pack, ledger, ueber), Panel panel-<id>.
async function waehleReiter(id) {
  const da = await js(`const t = document.getElementById('reiter-' + arguments[0]); if (t) t.click(); return !!t;`, id);
  if (!da) throw new Error(`Reiterknopf reiter-${id} fehlt auf der Einstellungsseite`);
  await L.bis(`Reiter ${id} gewaehlt`, async () => (await js(`const p = document.getElementById('panel-' + arguments[0]); return !!p && !p.hidden && p.getClientRects().length > 0`, id)) === true, 10_000, 100)
    .catch(async (e) => {
      const stand = await js(`return { gewaehlt: [...document.querySelectorAll('[role=tab]')].filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id), offen: [...document.querySelectorAll('.reiter-panel')].filter((p) => !p.hidden).map((p) => p.id) }`).catch(() => null);
      throw new Error(`${e.message}; Seite zeigt ${JSON.stringify(stand)}`);
    });
}
const status = async () => {
  const roh = await js(`return document.documentElement.getAttribute('data-veil-status')`);
  try { return JSON.parse(roh); } catch { return roh; }
};
// Nur Bilder im sichtbaren Bereich zaehlen (schmaler Bildschirm: viele liegen darunter und werden erst beim Scrollen geprueft).
const offeneBilder = () => js(`return [...document.querySelectorAll('img')].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; }).filter((i) => !['frei', 'zensiert'].includes(i.dataset.veil ?? '')).length`);
const urteile = () => js(`const z = {}; for (const i of document.querySelectorAll('img')) { const v = i.dataset.veil ?? 'offen'; z[v] = (z[v] ?? 0) + 1; } return z;`);

async function schleier() {
  const r = {};
  for (const seite of ['schleier.html', 'schleier-fotos.html']) {
    const t0 = Date.now();
    await driver.get(`${L.basis}/${seite}`);
    await seiteNachVorn();
    if (seite === 'schleier-fotos.html') await L.bis('Fotos bereit', () => js('return document.documentElement.dataset.fotosBereit ?? null'), 20_000).catch(() => null);
    let fertig = null;
    try {
      await L.bis('alle beurteilt', async () => (await offeneBilder()) === 0, 60_000, 100);
      fertig = Date.now() - t0;
    } catch {
      fertig = null;
    }
    r[seite] = { msBisAlleBeurteilt: fertig, urteile: await urteile(), status: await status(), foto: L.foto('schleier', seite.replace('.html', '')) };
    console.log(`android schleier ${seite}: ${fertig ?? 'nicht fertig'} ms, ${JSON.stringify(r[seite].urteile)}`);
  }
  // Aufblitzen beim Laden: 10 s Bildschirmvideo im Emulator, Einzelbilder pruefen (Auswertung von Hand ueber die Fotos)
  try {
    L.shell('rm -f /sdcard/veil-blitz.mp4');
    const { spawn } = await import('node:child_process');
    const rec = spawn('adb', ['-s', L.seriennummer, 'shell', 'screenrecord', '--time-limit', '8', '/sdcard/veil-blitz.mp4']);
    await L.warte(800);
    await driver.get(`${L.basis}/schleier-fotos.html?neu=${Date.now()}`);
    await new Promise((res) => rec.on('exit', res));
    const ziel = `${process.env.TMPDIR ?? '/tmp'}/veil-android-blitz`;
    L.adb('pull', '/sdcard/veil-blitz.mp4', `${ziel}.mp4`);
    r.video = { datei: `${ziel}.mp4`, bilder: L.ffmpegBilder(`${ziel}.mp4`, ziel, 10) ? ziel : null };
    console.log(`android schleier: Video ${r.video.datei}, Einzelbilder ${r.video.bilder}`);
  } catch (e) {
    r.video = { fehler: String(e) };
  }
  ergebnis.schritte.schleier = r;
}

async function pack() {
  const quelle = process.env.VEIL_ECHTES_PACK;
  if (!quelle || !existsSync(quelle)) {
    ergebnis.schritte.pack = { uebersprungen: 'VEIL_ECHTES_PACK fehlt' };
    console.log('android pack: uebersprungen (VEIL_ECHTES_PACK fehlt)');
    return;
  }
  const name = 'mia-pack-0.7.0.miapack';
  L.adb('push', quelle, `/sdcard/Download/${name}`);
  await oeffneErweiterungsseite('options.html');
  // Die Pack-Karte liegt im Bereich "Mia Pack" (reiter-pack): ihn waehlen und warten, bis #datei sichtbar ist.
  await waehleReiter('pack');
  await L.bis('Datei-Knopf sichtbar (#datei im Bereich Mia Pack)', () => js(`const e = document.querySelector('#datei'); return !!e && !e.closest('[hidden]') && e.getClientRects().length > 0`), 15_000, 200)
    .catch(async (e) => { L.foto('pack', 'datei-nicht-sichtbar'); throw e; });
  await L.bis('Datei-Knopf frei', () => js(`const e = document.querySelector('#datei'); return !!e && !e.disabled`), 15_000);
  L.foto('pack', 'vor-import');
  await tippeElement('#datei');
  await L.warte(1500);
  const r = { waehler: [] };
  // Android-Dateiwaehler: Datei suchen, sonst ueber "Downloads" gehen.
  const t0 = Date.now();
  let gewaehlt = false;
  while (Date.now() - t0 < 30_000 && !gewaehlt) {
    const k = L.leseOberflaeche();
    r.waehler = k.map((n) => n.text || n.beschreibung).filter(Boolean).slice(0, 40);
    const datei = L.finde(k, name)[0];
    if (datei) {
      L.foto('pack', 'waehler');
      L.tippe(datei.mx, datei.my);
      gewaehlt = true;
      break;
    }
    const downloads = L.finde(k, /^Downloads?$/)[0];
    const wurzeln = L.finde(k, /Show roots|Wurzeln/)[0];
    if (downloads) L.tippe(downloads.mx, downloads.my);
    else if (wurzeln) L.tippe(wurzeln.mx, wurzeln.my);
    await L.warte(1200);
  }
  r.gewaehlt = gewaehlt;
  if (!gewaehlt) {
    L.foto('pack', 'waehler-ohne-datei');
    ergebnis.schritte.pack = r;
    L.zurueckTaste();
    throw new Error(`Datei im Waehler nicht gefunden: ${r.waehler.join(' | ')}`);
  }
  const t1 = Date.now();
  await seiteNachVorn();
  // Pruefung des Packs bis zur Lizenz (der Import wartet auf "annehmen")
  const sicht = (css) => js(`const e = document.querySelector(arguments[0]); return !!e && !e.closest('[hidden]') && e.getClientRects().length > 0`, css);
  r.msBisLizenz = await L.bis('Lizenz-Block', () => sicht('#lizenz-block'), 120_000, 200).then(() => Date.now() - t1).catch(() => null);
  r.lizenzKopf = await js(`return document.querySelector('#lizenz-kopf')?.textContent.trim() ?? ''`);
  r.lizenzFoto = L.foto('pack', 'lizenz');
  if (r.msBisLizenz == null) {
    // Verschaerfung (Runde 2): ohne Lizenz-Block ist die Pruefung des Packs nicht fertig geworden, der Schritt ist rot.
    r.lizenzMeldung = await js(`return [...document.querySelectorAll('#panel-pack [role=status], #panel-pack .meldung, #pack-status, #pack-meldung')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 5)`).catch(() => []);
    ergebnis.schritte.pack = r;
    throw new Error(`Lizenz-Block erschien nicht in 120 s nach der Dateiwahl; Meldungsfeld im Reiter: ${JSON.stringify(r.lizenzMeldung)}; Foto ${r.lizenzFoto}`);
  }
  const t2 = Date.now();
  await tippeElement('#annehmen');
  const fertig = await L.bis('Pack importiert', async () => {
    const v = await js(`return document.querySelector('#pack-version')?.textContent.trim() ?? ''`);
    return v ? v : null;
  }, 120_000, 250).catch((e) => ({ fehler: String(e) }));
  r.msAnnehmenBisFertig = Date.now() - t2;
  r.msImport = Date.now() - t1;
  r.pack = typeof fertig === 'string' ? { version: fertig } : fertig;
  r.meldung = await js(`return [...document.querySelectorAll('#panel-pack [role=status], #panel-pack .meldung, #pack-status, #pack-meldung')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 5)`).catch(() => []);
  await js(`document.querySelector('#datei')?.scrollIntoView({ block: 'center' })`);
  r.foto = L.foto('pack', 'nach-import');
  ergebnis.schritte.pack = r;
  console.log(`android pack: gewaehlt ${gewaehlt}, Import ${r.msImport} ms, ${JSON.stringify(r.pack)}, Meldung ${JSON.stringify(r.meldung)}`);
  // Verschaerfung (Runde 2): ein nicht fertiger Import ist rot (vorher nur im Ergebnis vermerkt).
  if (typeof fertig !== 'string') {
    const stand = await js(`return document.querySelector('#pack-version')?.textContent.trim() ?? null`).catch(() => null);
    throw new Error(`Import nicht fertig (${fertig.fehler ?? 'kein Ergebnis'}); #pack-version zeigt ${JSON.stringify(stand)}; Meldungsfeld im Reiter: ${JSON.stringify(r.meldung)}; Foto ${r.foto}`);
  }
}

// Session 20: Preset "sticker" (nach dem Pack-Import, Pack mit Stickern): Preset in den Optionen antippen, auf der Foto-Testseite (nsfw)
// muss mindestens ein zensiertes Bild pastell gedeckt sein (Pixelprobe im Bild, dazu Foto); danach Preset "mia-wort" wiederherstellen.
async function sticker() {
  const r = {};
  const preset = () => L.imSeitenkontext(driver, `const e = (await api.storage.local.get('einstellungen')).einstellungen; return e ? e.preset ?? null : null;`);
  const waehle = async (id) => {
    await oeffneErweiterungsseite('options.html');
    // Die Presetkarten liegen im Bereich "Look" (reiter-stil, nicht mehr der Standardbereich): ausdruecklich waehlen.
    await waehleReiter('stil');
    r[`gesperrt-${id}`] = await js(`const e = document.querySelector('#preset-' + arguments[0]); return e ? e.disabled : 'fehlt'`, id);
    if (r[`gesperrt-${id}`] !== false) throw new Error(`Preset ${id} nicht waehlbar (${r[`gesperrt-${id}`]}): Pack ohne Sticker oder nicht importiert`);
    await tippeElement(`label:has(#preset-${id})`);
    await L.bis(`Preset ${id} gespeichert`, async () => (await preset()) === id, 10_000, 200);
  };
  r.vorher = await oeffneErweiterungsseite('options.html').then(() => preset());
  await waehle('sticker');
  r.optionenFoto = L.foto('sticker', 'optionen-sticker');
  await driver.get(`${L.basis}/schleier-fotos.html?satz=nsfw`);
  await seiteNachVorn();
  await L.bis('Fotos bereit', () => js('return document.documentElement.dataset.fotosBereit ?? null'), 30_000).catch(() => null);
  const t0 = Date.now();
  await L.bis('alle beurteilt', async () => (await offeneBilder()) === 0, 120_000, 200).catch(() => null);
  r.msBisAlleBeurteilt = Date.now() - t0;
  r.urteile = await urteile();
  r.proben = await js(`
    const PASTELL = [[255,211,230],[226,215,255],[255,220,199]], RAHMEN = [255,79,163];
    const dist = (p, q) => Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]);
    const aus = [];
    for (const i of document.querySelectorAll('img')) {
      if ((i.dataset.veil ?? '') !== 'zensiert' || !i.complete || !i.naturalWidth) continue;
      const f = Math.min(1, 320 / i.naturalWidth);
      const c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * f); c.height = Math.round(i.naturalHeight * f);
      const x = c.getContext('2d'); x.drawImage(i, 0, 0, c.width, c.height);
      let d; try { d = x.getImageData(0, 0, c.width, c.height).data; } catch (e) { aus.push({ alt: i.alt, verschmutzt: true }); continue; }
      let n = 0, pastell = 0, rahmen = 0, dunkel = 0;
      for (let k = 0; k < d.length; k += 4) { const p = [d[k], d[k+1], d[k+2]]; n++; if (PASTELL.some((q) => dist(p, q) < 16)) pastell++; if (dist(p, RAHMEN) < 60) rahmen++; if (p[0] < 60 && p[1] < 60 && p[2] < 60) dunkel++; }
      aus.push({ alt: i.alt, n, pastell: +(pastell / n).toFixed(4), rahmen: +(rahmen / n).toFixed(4), dunkel: +(dunkel / n).toFixed(4) });
    }
    return aus;`);
  r.seitenFoto = L.foto('sticker', 'seite-sticker');
  await js('scrollTo(0, 0)');
  // Zweite Pixelprobe am Bildschirmfoto (die Canvas-Probe scheitert bei Bildern, deren Quelle den Canvas verschmutzt): Seitenbereich ohne Adressleiste
  // und Navigationsleiste; Anteil der Pastell- und Rahmenpixel (Farben der Sticker-Zensur, src/sticker.ts).
  {
    const { data, info } = await sharp(path.join(L.fotoOrdner, r.seitenFoto)).raw().toBuffer({ resolveWithObject: true });
    const PASTELL = [[255, 211, 230], [226, 215, 255], [255, 220, 199]], RAHMEN = [255, 79, 163];
    const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const y0 = Math.round(info.height * 0.13), y1 = Math.round(info.height * 0.45);
    let n = 0, pastell = 0, rahmen = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels, p = [data[i], data[i + 1], data[i + 2]];
      n++;
      if (PASTELL.some((q) => abstand(p, q) < 18)) pastell++;
      if (abstand(p, RAHMEN) < 50) rahmen++;
    }
    r.fotoProbe = { n, pastell: +(pastell / n).toFixed(4), rahmen: +(rahmen / n).toFixed(4) };
  }
  const gedeckt = r.proben.filter((p) => !p.verschmutzt && p.pastell >= 0.01);
  r.gedecktBilder = gedeckt.length;
  r.maxPastell = Math.max(0, ...r.proben.map((p) => p.pastell ?? 0));
  console.log(`android sticker: ${JSON.stringify(r.urteile)}, zensiert geprueft ${r.proben.length} (lesbar ${r.proben.filter((p) => !p.verschmutzt).length}), pastell gedeckt ${gedeckt.length}, groesster Pastellanteil ${r.maxPastell}, Fotoprobe ${JSON.stringify(r.fotoProbe)}`);
  ergebnis.schritte.sticker = r;
  // Preset immer wiederherstellen, auch bei rotem Befund.
  await waehle('mia-wort');
  r.nachher = await preset();
  r.optionenFotoZurueck = L.foto('sticker', 'optionen-mia-wort');
  if (r.proben.length === 0) throw new Error('kein zensiertes Bild auf der Testseite (Erkenner nicht fertig oder Satz nsfw fehlt)');
  if (r.fotoProbe.pastell < 0.05 || r.fotoProbe.rahmen < 0.002) throw new Error(`Bildschirmfoto zeigt keine Pastellflaechen mit Rahmen (${JSON.stringify(r.fotoProbe)})`);
  if (gedeckt.length === 0) throw new Error(`kein zensiertes Bild pastell gedeckt (groesster Anteil ${r.maxPastell})`);
  if (r.nachher !== 'mia-wort') throw new Error(`Preset nicht wiederhergestellt: ${r.nachher}`);
}

// Pause ueber das Firefox-Menue: drei Punkte, Erweiterungen, HYPNOMIA VEIL, Popup (Overlay), "Pause Mia".
async function oeffnePopupUeberMenue(r) {
  const weg = [];
  const menue = await L.tippeKnoten((n) => /main menu|more options|menu/i.test(n.beschreibung) && n.my < 400, 8000);
  weg.push(menue.beschreibung);
  await L.warte(800);
  // Firefox 159: Eintrag "Extensions" mit Unterzeile der Erweiterung, eingeklappt ("Extensions HYPNOMIA VEIL Collapsed").
  const erw = await L.tippeKnoten((n) => /^(Extensions|Add-ons)\b/.test(n.text || n.beschreibung), 8000);
  weg.push(erw.text || erw.beschreibung);
  await L.warte(800);
  r.menuFoto = L.foto('pause', 'menue-erweiterungen');
  // Session 17: pausiert traegt der Eintrag den Titel des Symbols "HYPNOMIA VEIL: paused" (src/hintergrund/symbol.ts).
  const veil = await L.tippeKnoten((n) => /^HYPNOMIA VEIL(: paused)?$/.test(n.text || n.beschreibung), 8000);
  weg.push(veil.text || veil.beschreibung);
  r.weg = weg;
  await L.warte(1500);
}
async function pause() {
  const r = {};
  await driver.get(`${L.basis}/schleier.html`);
  await seiteNachVorn();
  await L.bis('alle beurteilt', async () => (await offeneBilder()) === 0, 60_000, 100).catch(() => null);
  r.vorher = await urteile();
  const t0 = Date.now();
  await oeffnePopupUeberMenue(r);
  r.msMenueBisPopup = Date.now() - t0;
  r.popupFoto = L.foto('pause', 'popup');
  // Popup ist ein eigener WebDriver-Kontext? Sonst ueber adb tippen.
  const k = L.leseOberflaeche();
  const knopf = L.finde(k, /^Pause Mia$/)[0];
  r.knopfGesehen = !!knopf;
  // Im neuen Popup ist "Pause Mia" die eine Hauptaktion (entrypoints/popup/index.html, #pause); die Zahl der gefundenen Knoten wird nur vermerkt (uiautomator liefert je Knopf mehrere Knoten mit Text oder Beschreibung, das Zaehlen ist dort nicht eindeutig).
  r.pauseKnoepfe = L.finde(k, /^Pause Mia$/).length;
  const t1 = Date.now();
  if (knopf) L.tippe(knopf.mx, knopf.my);
  else await L.tippeKnoten(/Pause Mia/, 8000);
  await L.warte(800);
  r.popupNachFoto = L.foto('pause', 'popup-pausiert');
  // Der Content-Kontext des Fahrers ist die Webseite (dort gibt es keine Erweiterungs-API): Pause an der Popup-Anzeige ablesen.
  const pausiert = await L.bis('Popup zeigt Pause', async () => L.finde(L.leseOberflaeche(), /^Let Mia back in$/).length > 0, 10_000, 200).catch(() => false);
  r.msBisPause = Date.now() - t1;
  r.pausiert = pausiert;
  L.zurueckTaste();
  await L.warte(1000);
  await seiteNachVorn().catch(() => null);
  r.nachher = await urteile().catch(() => null);
  r.seitenFoto = L.foto('pause', 'seite-pausiert');
  // Wieder fortsetzen ueber das Menue
  await oeffnePopupUeberMenue({});
  await L.tippeKnoten(/Let Mia back in/, 8000).catch(() => null);
  await L.warte(800);
  L.zurueckTaste();
  ergebnis.schritte.pause = r;
  console.log(`android pause: Weg ${JSON.stringify(r.weg)}, Menue bis Popup ${r.msMenueBisPopup} ms, Pause-Knoepfe ${r.pauseKnoepfe}, pausiert ${pausiert} nach ${r.msBisPause} ms, Bilder vorher ${JSON.stringify(r.vorher)} nachher ${JSON.stringify(r.nachher)}`);
}

// Pflicht-Besuch auf Android (Auftrag F: ohne browser.windows lehnte der Hintergrund jeden Besuch mit "kein-tab" ab).
// Braucht ein importiertes Pack im selben Lauf (Schritt pack davor). Testhaken wie tests/firefox/besuche.test.mjs.
async function besuch() {
  const r = {};
  await driver.get(`${L.basis}/besuche.html`);
  await seiteNachVorn();
  const abbild = async () => { const roh = await js(`return document.documentElement.getAttribute('data-veil-besuch')`); return roh ? JSON.parse(roh) : null; };
  const sendeB = (b) => js("document.dispatchEvent(new CustomEvent('veil-test', { detail: arguments[0] }))", JSON.stringify({ besuch: b }));
  await sendeB({ einstellungen: { kontrolle: { werbung: false, blitz: 'aus', leerlauf: false, leerlaufMinuten: 2, besuche: true } } });
  await L.warte(1500);
  const vorher = (await abbild())?.nr ?? 0;
  const t0 = Date.now();
  await sendeB({ faellig: true });
  const a = await L.bis('Antwort des Moduls', async () => { const x = await abbild(); return x && (x.nr ?? 0) > vorher ? x : null; }, 15_000, 100).catch((e) => ({ fehler: String(e) }));
  r.ms = Date.now() - t0;
  r.abbild = a;
  await L.warte(1200);
  r.foto = L.foto('besuch', 'hinweis');
  // Nach dem Hinweis (hinweisMs) oeffnet der Hintergrund Mias Seite als neuen Tab (Testbau: about:blank#veil-besuch): Ende abwarten.
  r.ende = await L.bis('Besuch zu Ende', async () => { const x = await abbild(); return x && x.phase !== 'hinweis' ? x : null; }, 20_000, 200).catch((e) => ({ fehler: String(e) }));
  await L.warte(1000);
  r.fotoEnde = L.foto('besuch', 'ende');
  r.tabs = L.finde(L.leseOberflaeche(), /Tabs Open: \d+/).map((n) => n.beschreibung).slice(0, 1);
  // Session 20: der Besuch oeffnet Mias Seite in einem zweiten Tab, der dann vorn bleibt; spaetere Schritte luden ihre Erweiterungsseite in diesem
  // fremden Tab und fanden sie im Fahrer-Tab nicht ("options.html nicht geladen"). Darum den fremden Tab hier schliessen.
  try {
    const eigener = await driver.getWindowHandle();
    r.fremdeTabs = 0;
    for (const h of await driver.getAllWindowHandles()) {
      if (h === eigener) continue;
      await driver.switchTo().window(h);
      await driver.close();
      r.fremdeTabs++;
    }
    await driver.switchTo().window(eigener);
    await seiteNachVorn();
  } catch (e) {
    r.fremdeTabsFehler = String(e);
  }
  ergebnis.schritte.besuch = r;
  console.log(`android besuch: ${JSON.stringify(a)} nach ${r.ms} ms; Ende ${JSON.stringify(r.ende)}; ${r.tabs.join(' ')}; fremde Tabs geschlossen ${r.fremdeTabs ?? '?'}${r.fremdeTabsFehler ? ' (' + r.fremdeTabsFehler.slice(0, 100) + ')' : ''}`);
}

async function bedienung() {
  const r = { beanstandet: [] };
  ergebnis.schritte.bedienung = r;
  // Nach dem Popup (Pause-Schritt) zuerst eine normale Seite nach vorn holen, sonst geht das Laden der Erweiterungsseite verloren.
  await driver.get(`${L.basis}/hello.html`);
  await seiteNachVorn();
  const lage = await lageVonPack();
  r.lage = lage.name;
  ergebnis.schritte[`bedienung-${lage.name}`] = r;
  await oeffneErweiterungsseite('options.html');
  // Beim Oeffnen ohne Anker ist die Uebersicht der Standardbereich (STANDARD_REITER); der eine Pause-Knopf steht im klebenden Kopf #leiste (E9d).
  r.gewaehlt = await js(`return [...document.querySelectorAll('[role=tab][aria-selected=true]')].map((t) => t.id)`);
  r.pause = await js(`return { knoepfe: document.querySelectorAll('#pause').length, alteLeiste: document.querySelectorAll('#pause-leiste').length, kopf: getComputedStyle(document.getElementById('leiste')).position }`);
  r.optionen = await vermesse();
  r.optionenFotos = [L.foto('bedienung', 'optionen-oben')];
  const hoehe = await js('return document.documentElement.scrollHeight');
  for (let y = 900; y < hoehe; y += 900) {
    await js(`scrollTo(0, ${y})`);
    await L.warte(300);
    r.optionenFotos.push(L.foto('bedienung', `optionen-${y}`));
  }
  // Die Einstellungsseite hat acht Bereiche (REITER), sichtbar ist nur einer. Alle acht werden einzeln vermessen und fotografiert.
  r.optionenReiter = {};
  for (const { id: reiter } of REITER) {
    await js(`document.getElementById('reiter-${reiter}').click(); scrollTo(0, 0)`);
    await L.warte(300);
    r.optionenReiter[reiter] = await vermesse();
    r.optionenFotos.push(L.foto('bedienung', `optionen-reiter-${reiter}`));
  }
  // Der Ablage-Satz und der Datei-Knopf stehen im Bereich Mia Pack.
  await js(`document.getElementById('reiter-pack').click()`);
  await L.warte(300);
  // Der Ablage-Satz sitzt im Aufklapper #datei-details (mit Pack zu, ohne Pack offen; Zusammenfassung #datei-summary, nur mit Pack sichtbar).
  // Ein Klick auf die Zusammenfassung klappt ihn auf; Firefox meldet fuer Text in einem geschlossenen details trotzdem Kaesten.
  const oeffneAufklapper = () => js(`
    const d = document.getElementById('datei-details');
    if (!d) return { da: false, warOffen: null, offen: null };
    const warOffen = d.open;
    if (!warOffen) { const z = document.getElementById('datei-summary'); if (z && !z.hidden) z.click(); else d.open = true; }
    return { da: true, warOffen, offen: d.open };`);
  r.aufklapper = await oeffneAufklapper();
  await L.warte(300);
  r.aufklapper.offen = await js(`const d = document.getElementById('datei-details'); return d ? d.open : null`);
  r.ablageDa = await js(`return !!document.querySelector('#ablage-text')`);
  r.ablageSichtbar = await js(`const e = document.querySelector('#ablage-text'); return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0 && !e.closest('details:not([open])') && (typeof e.checkVisibility !== 'function' || e.checkVisibility())`);
  r.dateiKnopfHoehe = await js(`return Math.round(document.querySelector('#datei')?.getBoundingClientRect().height ?? 0)`);
  r.zeiger = await js(`return { fein: matchMedia('(pointer: fine)').matches, grob: matchMedia('(pointer: coarse)').matches, hover: matchMedia('(hover: hover)').matches }`);
  // N12: die Desktop-Woerter werden im sichtbaren Text jedes der acht Bereiche gesucht (je Bereich den Text sammeln), nicht nur im ersten.
  r.desktopTexteJeReiter = {};
  for (const { id: reiter } of REITER) {
    await js(`document.getElementById('reiter-${reiter}').click()`);
    await L.warte(200);
    if (reiter === 'pack') {
      // Der Aufklapper muss beim Lesen des Textes offen sein (innerText enthaelt Text in einem geschlossenen details nicht).
      const a = await oeffneAufklapper();
      if (a.da && !a.warOffen) await L.warte(300);
      r.aufklapperBeiWortsuche = a.da ? await js(`return document.getElementById('datei-details').open`) : null;
    }
    r.desktopTexteJeReiter[reiter] = await js(`${desktopTreffer.toString()}; return desktopTreffer(document.body.innerText, arguments[0]);`, DESKTOP_MUSTER);
  }
  r.desktopTexte = [...new Set(Object.values(r.desktopTexteJeReiter).flat())];
  console.log(`android bedienung (${lage.name}): Optionen ${r.optionen.breite}/${r.optionen.scrollBreite}, kleine Ziele ${r.optionen.klein.length}, Desktop-Woerter ${JSON.stringify(r.desktopTexte)}, Ablage-Satz sichtbar ${r.ablageSichtbar}, Zeiger ${JSON.stringify(r.zeiger)}, Aufklapper ${JSON.stringify(r.aufklapper)}, Standardbereich ${JSON.stringify(r.gewaehlt)}, Pause ${JSON.stringify(r.pause)}`);
  const beanstandet = r.beanstandet;
  if (r.gewaehlt.length !== 1 || r.gewaehlt[0] !== 'reiter-uebersicht') beanstandet.push(`Standardbereich: ${JSON.stringify(r.gewaehlt)} statt ["reiter-uebersicht"]`);
  if (r.pause.knoepfe !== 1 || r.pause.alteLeiste !== 0 || r.pause.kopf !== 'sticky') beanstandet.push(`Pause-Knopf der Einstellungsseite: ${JSON.stringify(r.pause)} statt einem #pause, keiner #pause-leiste, Kopf sticky`);
  // Handy ohne Maus: keine Desktop-Woerter und kein Maus-Satz. Vorher muss die Messung selbst geklappt haben.
  const zeigerGut = r.zeiger && typeof r.zeiger === 'object' && ['fein', 'grob', 'hover'].every((k) => typeof r.zeiger[k] === 'boolean');
  const reiterGut = Object.keys(r.desktopTexteJeReiter).length === REITER.length;
  if (r.aufklapper?.da && (r.aufklapper.offen !== true || r.aufklapperBeiWortsuche !== true)) {
    beanstandet.push('Bedienung nicht gemessen: Aufklapper #datei-details nicht offen');
  } else if (r.ablageDa !== true) {
    beanstandet.push('Bedienung nicht gemessen: #ablage-text fehlt im Dokument');
  } else if (!zeigerGut || !reiterGut) {
    beanstandet.push(`Bedienung nicht gemessen: Zeiger ${JSON.stringify(r.zeiger)}, ${Object.keys(r.desktopTexteJeReiter).length} von ${REITER.length} Bereichen gelesen`);
  } else {
    if (r.desktopTexte.length > 0) {
      const treffer = Object.fromEntries(Object.entries(r.desktopTexteJeReiter).filter(([, w]) => w.length > 0));
      beanstandet.push(`Desktop-Woerter am Handy: ${JSON.stringify(treffer)}`);
    }
    if (r.zeiger.fein && r.zeiger.hover) {
      r.ablageNichtGeprueft = true;
      console.log('BEDIENUNG NICHT GEPRUEFT: Ablage-Satz (Geraet meldet Maus)');
      beanstandet.push('Ablage-Satz nicht geprueft (Geraet meldet Maus)');
    } else if (r.ablageSichtbar === true) {
      beanstandet.push(`Maus-Satz #ablage-text am Handy sichtbar (Zeiger ${JSON.stringify(r.zeiger)})`);
    }
  }
  // Aufraeumen fuer den naechsten Schritt: Einstellungsseite verlassen (gewaehlter Bereich, Scrollstand).
  await driver.get(`${L.basis}/hello.html`).catch(() => null);
  await seiteNachVorn().catch(() => null);
  if (beanstandet.length) throw new Error(beanstandet.join(' | '));
}

// ---------- Gemeinsames fuer `ziele` und `aufdecken` (Seite freilegen.html mit echten adb-Tipps) ----------

// Zustand lesen: Abbilder des Testbaus am html-Element (die Shadow Roots bleiben geschlossen).
const abbildLesen = (name) => js(`try { return JSON.parse(document.documentElement.getAttribute(arguments[0]) || 'null'); } catch (e) { return null; }`, name);
const zeigtLesen = async () => (await abbildLesen('data-veil-freilegen'))?.zeigt ?? null;
const riegelLesen = () => abbildLesen('data-veil-riegel');
const veilVon = (id) => js(`return document.getElementById(arguments[0])?.getAttribute('data-veil') ?? null`, id);
const rechteckVon = (id) => js(`const b = document.getElementById(arguments[0]).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }`, id);
const mitteVon = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const lageVonPack = async () => {
  const pack = await speicherLesen('pack');
  return { mitPack: !!pack, freilegen: !!pack?.freischaltungen?.includes?.('quiz:freilegen'), name: pack ? 'mit-pack' : 'ohne-pack' };
};
// Einstiegsstand sicherstellen (der Schleier arbeitet erst nach dem Einstieg).
async function sorgeFuerEinstieg() {
  const e = await speicherLesen('einstieg');
  if (!e?.einwilligung) await speicherSchreiben({ einstieg: EINSTIEG_FERTIG });
}
// Einstiegsstand: vorher lesen, nachher zurueckschreiben (oder entfernen, wenn er fehlte).
async function sichereEinstieg() {
  const alt = await speicherLesen('einstieg');
  return async () => {
    if (alt != null) await speicherSchreiben({ einstieg: alt });
    else await imErweiterungskontext(`await api.storage.local.remove('einstieg'); return true;`);
  };
}
// Schluessel, die der Quiz-Riegel selbst schreibt (src/riegel/riegel.ts: WARNUNG_SCHLUESSEL, ERKLAERT_SCHLUESSEL).
const RIEGEL_SCHLUESSEL = ['quizWarnungGesehen', 'riegelErklaert'];
// Quiz so einstellen wie tests/firefox/schichten-aufdecken.test.mjs (nicht verweigern, Warnung gesehen); gibt die Rueckstellung zurueck
// (Einstellungen und beide Riegel-Schluessel auf den alten Wert, fehlende Schluessel werden entfernt).
async function stelleQuizEin() {
  const alt = { einstellungen: await speicherLesen('einstellungen') };
  for (const k of RIEGEL_SCHLUESSEL) alt[k] = await speicherLesen(k);
  await einstellungenMerge({ pause: false, quiz: { verweigern: 0, freilegenMs: 3000 } });
  await speicherSchreiben({ quizWarnungGesehen: true });
  return async () => {
    if (alt.einstellungen) await speicherSchreiben({ einstellungen: alt.einstellungen });
    else await imErweiterungskontext(`await api.storage.local.remove('einstellungen'); return true;`);
    for (const k of RIEGEL_SCHLUESSEL) {
      if (alt[k] != null) await speicherSchreiben({ [k]: alt[k] });
      else await imErweiterungskontext(`await api.storage.local.remove(args[0]); return true;`, k);
    }
  };
}
// Die Fixture hat kein viewport-Meta: Fenix legt sie dann mit 980 px Breite aus. Wie eine Handy-Seite: Meta nachtragen und die Breite pruefen.
async function machHandyAnsicht() {
  const vorher = await js(`return { iw: innerWidth, meta: !!document.querySelector('meta[name=viewport]') }`);
  if (vorher.meta) return { meta: 'vorhanden', innerWidth: vorher.iw };
  await js(`const m = document.createElement('meta'); m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1'; document.head.append(m);`);
  const breite = await L.bis('Layoutbreite', async () => { const w = await js('return innerWidth'); return w <= 700 ? w : null; }, 3000, 150).catch(() => null);
  return { meta: breite ? 'eingefuegt' : 'ohne Wirkung', innerWidth: breite ?? (await js('return innerWidth')) };
}
// Rekorder in der Seite: alle Zeigerereignisse (Zeit in performance.now der Seite), alle Wechsel von `zeigt` im Abbild.
const installiereRekorder = () => js(`
  window.__rek = { tipps: [], zeigt: [] };
  const rek = window.__rek;
  for (const t of ['pointerdown', 'pointerup']) window.addEventListener(t, (e) => rek.tipps.push({ t: performance.now(), typ: t, x: e.clientX, y: e.clientY, art: e.pointerType }), true);
  const lies = () => { try { return JSON.parse(document.documentElement.getAttribute('data-veil-freilegen') || '{}').zeigt || null; } catch (e) { return null; } };
  let letzt = JSON.stringify(lies());
  new MutationObserver(() => { const z = lies(); const s = JSON.stringify(z); if (s === letzt) return; letzt = s; rek.zeigt.push({ t: performance.now(), z }); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-veil-freilegen'] });
  return true;`);
// Umrechnung CSS zu Geraete-Pixeln ueber die Seitenansicht und das visuelle Fenster (die Fixture hat ohne Meta 980 px Layout, dpr traegt dann nicht).
// seitenAnsicht() liest per uiautomator und dauert: einmal je geladener Seite, vor den zeitkritischen Tipps.
async function bereiteTippen() {
  const v = seitenAnsicht();
  const vv = await js(`const w = visualViewport; return { b: w.width, ox: w.offsetLeft, oy: w.offsetTop, scale: w.scale, iw: innerWidth }`);
  return { v, vv, faktor: (v.x2 - v.x1) / vv.b };
}
const geraetPunkt = (t, x, y) => ({ x: Math.round(t.v.x1 + (x - t.vv.ox) * t.faktor), y: Math.round(t.v.y1 + (y - t.vv.oy) * t.faktor) });
const tippZahl = () => js('return window.__rek.tipps.length');
// Prueft, dass der letzte pointerup seit n0 dort lag, wohin getippt werden sollte (sonst ist die ganze Messung wertlos).
async function pruefeTipp(n0, x, y) {
  const neu = await js('return window.__rek.tipps.slice(arguments[0])', n0);
  const auf = neu.filter((e) => e.typ === 'pointerup')[0];
  const abw = Math.hypot(auf.x - x, auf.y - y);
  if (abw > 12) throw new Error(`Tipp landete bei (${Math.round(auf.x)}, ${Math.round(auf.y)}) statt (${Math.round(x)}, ${Math.round(y)}), Umrechnung stimmt nicht`);
  return { t: auf.t, art: auf.art, abweichung: Math.round(abw * 10) / 10 };
}
async function tippeAuf(t, x, y) {
  const n0 = await tippZahl();
  const g = geraetPunkt(t, x, y);
  L.tippe(g.x, g.y);
  await L.bis('Tipp in der Seite angekommen', async () => (await tippZahl()) >= n0 + 2, 4000, 40);
  return pruefeTipp(n0, x, y);
}
// Zwei Tipps in EINEM adb-Aufruf (kleinster erreichbarer Abstand); der wirkliche Abstand kommt aus den Zeitstempeln der Seite.
async function tippeZweimal(t, p1, p2) {
  const n0 = await tippZahl();
  const a = geraetPunkt(t, p1.x, p1.y);
  const b = geraetPunkt(t, p2.x, p2.y);
  L.shell(`input tap ${a.x} ${a.y} && input tap ${b.x} ${b.y}`);
  await L.bis('beide Tipps in der Seite angekommen', async () => (await tippZahl()) >= n0 + 4, 5000, 40);
  const neu = await js('return window.__rek.tipps.slice(arguments[0])', n0);
  const ups = neu.filter((e) => e.typ === 'pointerup');
  return { abstandMs: Math.round(ups[1].t - ups[0].t), erster: ups[0].t, abweichung: [Math.hypot(ups[0].x - p1.x, ups[0].y - p1.y), Math.hypot(ups[1].x - p2.x, ups[1].y - p2.y)].map((d) => Math.round(d * 10) / 10) };
}
// Frische Fixture-Seite mit Rekorder; `aktiv`: Pack mit quiz:freilegen, dann stehen zwei Knoepfe im Abbild.
async function frischeFreilegen(aktiv) {
  await driver.get(`${L.basis}/freilegen.html?n=${Date.now()}`);
  await seiteNachVorn();
  await L.bis('Content-Script', () => js(`return document.documentElement.hasAttribute('data-veil-status')`), 20_000, 100);
  const ansicht = await machHandyAnsicht();
  for (const id of ['a', 'hg']) await L.bis(`${id} zensiert`, async () => (await veilVon(id)) === 'zensiert', 60_000, 200);
  if (aktiv) await L.bis('zwei Knoepfe im Abbild', async () => ((await abbildLesen('data-veil-freilegen'))?.knoepfe ?? []).length === 2, 15_000, 200);
  await L.warte(300);
  const t = await bereiteTippen();
  await installiereRekorder();
  return { ansicht, t };
}

// ---------- Schritt ziele ----------

// handy-mess.mjs scrollt weich; Fenix scrollt weich nach und die Messung liest dann veraltete Rechtecke: sofort scrollen (Text-Ersatz mit Wache, die Datei bleibt unberuehrt).
function messSkriptSofort() {
  const s = MESS_SKRIPT
    .replace(/win\.scrollTo\(0, (0|s)\)/g, "win.scrollTo({ top: $1, left: 0, behavior: 'instant' })")
    .replace("el.scrollIntoView({ block: 'center', inline: 'nearest' })", "el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })");
  if (s === MESS_SKRIPT || /win\.scrollTo\(0, /.test(s) || !s.includes("inline: 'nearest', behavior: 'instant'")) {
    throw new Error('MESS_SKRIPT: die Ersetzung fuer sofortiges Scrollen greift nicht mehr (tests/gemeinsam/handy-mess.mjs wurde geaendert)');
  }
  return s;
}
const seitenLage = () => js(`const w = document.documentElement; return { innerWidth, dpr: devicePixelRatio, grob: matchMedia('(pointer: coarse)').matches, fein: matchMedia('(pointer: fine)').matches, hover: matchMedia('(hover: hover)').matches, dataHandy: w.getAttribute('data-handy'), viewportMeta: !!document.querySelector('meta[name=viewport]') }`);

async function ziele() {
  const lage = await lageVonPack();
  const r = { lage: lage.name, grenze: FINGERZIEL_HANDY, bestand: BESTAND_ALT, seiten: {}, lagen: {}, unter48: [], unter44: [], nichtGemessen: [], entfaellt: [], nichtMessbar: [], befunde: [] };
  ergebnis.schritte.ziele = r;
  ergebnis.schritte[`ziele-${lage.name}`] = r;
  const einstiegZurueck = await sichereEinstieg();
  try {
    await zieleMessen(lage, r);
  } finally {
    await driver.manage().setTimeouts({ pageLoad: 30_000, script: 30_000 }).catch(() => null);
    await einstiegZurueck().catch((e) => console.log(`android ziele: Einstieg nicht zurueckgestellt: ${String(e).slice(0, 120)}`));
  }
  for (const b of r.befunde) console.log(`ZIELE BEFUND: ${b}`);
  for (const s of r.entfaellt) console.log(`ZIELE ENTFAELLT: ${s}`);
  for (const s of r.nichtMessbar) console.log(`ZIELE NICHT MESSBAR im Emulator ohne Eingriff: ${s}`);
  const angesehen = Object.values(r.seiten).reduce((n, b) => n + Object.keys(b).length, 0);
  console.log(`android ziele (${lage.name}): ${angesehen} Ansichten, unter ${FINGERZIEL_HANDY}: ${r.unter48.length}, unter ${BESTAND_ALT} (UNTER44): ${r.unter44.length}, nicht gemessen: ${r.nichtGemessen.length}`);
  if (r.unter48.length || r.nichtGemessen.length) {
    throw new Error(`ziele: ${r.unter48.length} Stellen unter ${FINGERZIEL_HANDY} (davon ${r.unter44.length} unter ${BESTAND_ALT}), ${r.nichtGemessen.length} Ansichten nicht gemessen: ${r.nichtGemessen.map((n) => `${n.seite}${n.bereich ? ' ' + n.bereich : ''}`).join(', ')}`);
  }
}

async function zieleMessen(lage, r) {
  await driver.manage().setTimeouts({ pageLoad: 30_000, script: 120_000 });
  const skript = messSkriptSofort();
  const messe = (opt) => js(`${skript}; return messeHandy(window, arguments[0]);`, opt ?? {});
  // Flaeche wie in tests/firefox/handy.test.mjs (Eintraege von AUSNAHMEN_H_B tragen `flaeche`); fuer die Schichten gilt keine Ausnahme.
  const flaecheVon = (seite, bereich) => {
    if (seite === 'options.html') return 'optionen';
    if (seite === 'popup.html') return 'popup';
    if (seite === 'hilfe.html') return 'hilfe';
    if (seite === 'willkommen.html') return /^interview-\d+$/.test(bereich) ? 'interview' : 'willkommen';
    return null;
  };
  // Eine Ansicht auswerten: Funde unter 48 (und unter 44) mit Zeile `ZIEL <seite> | <bereich> | <element> | <breite>x<hoehe>`.
  // Eine Ansicht ohne Ziele oder ohne Breite ist nicht gemessen (nie gruen). `art`: messung (Trefferflaeche) oder abbild-kasten (Kasten aus einem Abbild des Produkts).
  const werte = (seite, bereich, m, art = 'messung') => {
    if (m.ziele.length === 0 || m.breite === 0) {
      r.nichtGemessen.push({ seite, bereich, grund: `${m.ziele.length} Ziele, Breite ${m.breite ?? 'unbekannt'}: leere oder unsichtbare Ansicht` });
      console.log(`android ziele: ${seite} ${bereich} NICHT GEMESSEN (${m.ziele.length} Ziele, Breite ${m.breite ?? 'unbekannt'})`);
      return;
    }
    const flaeche = flaecheVon(seite, bereich);
    for (const z of m.ziele) {
      if (flaeche && AUSNAHMEN_H_B.some((a) => a.sel === z.sel && a.flaeche === flaeche)) continue;
      const klein = Math.min(z.eff.w, z.eff.h);
      if (klein >= FINGERZIEL_HANDY) continue;
      const fund = { seite, bereich, art, element: `${z.sel}${z.text ? ` "${z.text.slice(0, 40)}"` : ''}`, breite: z.eff.w, hoehe: z.eff.h, unter44: klein < BESTAND_ALT };
      r.unter48.push(fund);
      if (fund.unter44) r.unter44.push(fund);
      console.log(`ZIEL ${seite} | ${bereich} | ${fund.element} | ${fund.breite}x${fund.hoehe}${fund.unter44 ? ' UNTER44' : ''}`);
    }
    (r.seiten[seite] ??= {})[bereich] = { art, ziele: m.ziele.length, waagrecht: m.ra?.waagrecht ?? null };
  };
  const messeAnsicht = async (seite, bereich, opt) => {
    await L.warte(250);
    werte(seite, bereich, await messe(opt));
  };
  const lageMerken = async (seite) => {
    r.lagen[seite] = await seitenLage();
    return r.lagen[seite];
  };
  const seiteSicher = async (seite, fn) => {
    try {
      await fn();
    } catch (e) {
      r.nichtGemessen.push({ seite, grund: String(e?.message ?? e).slice(0, 300) });
      console.log(`android ziele: ${seite} NICHT GEMESSEN: ${String(e?.message ?? e).slice(0, 200)}`);
      try { L.foto('ziele', `fehler-${seite}`); } catch {}
    }
  };
  await sorgeFuerEinstieg();

  // Einstellungsseite: alle acht Bereiche.
  await seiteSicher('options.html', async () => {
    await oeffneErweiterungsseite('options.html');
    await L.bis('Seite gezeichnet', () => js(`return document.body.getAttribute('data-veil-ordnung') === 'bereit'`), 15_000, 200).catch(() => null);
    await lageMerken('options.html');
    for (const { id } of REITER) {
      await waehleReiter(id);
      await messeAnsicht('options.html', id);
      if (id === REITER[0].id) r.fotoOptionen = L.foto('ziele', 'optionen');
      if (id === 'ledger') {
        // Rueckfrage "Clear my ledger": oeffnen, messen, mit "Keep them" wieder schliessen (kein Loeschen, keine Nachricht an den Hintergrund).
        const sichtbar = await js(`const e = document.getElementById('ledger-loeschen'); return !!e && !e.hidden && e.getClientRects().length > 0`);
        if (!sichtbar) {
          r.nichtMessbar.push('Ledger-Rueckfrage (ledger-frage): der Knopf ledger-loeschen war nicht sichtbar, die Frage nicht herbeizufuehren');
        } else {
          await js(`document.getElementById('ledger-loeschen').click()`);
          await L.bis('Rueckfrage sichtbar', () => js(`const e = document.getElementById('ledger-frage'); return !!e && !e.hidden && e.getClientRects().length > 0`), 5000, 100);
          await messeAnsicht('options.html', 'ledger-rueckfrage');
          await js(`document.getElementById('ledger-nein').click()`);
        }
      }
    }
  });

  // Popup-Ersatz: popup.html als ganze Seite, normal, pausiert, Abdeckungsgruppe offen (#aendern klappt Stimmung, Zonen und Strict auf; die Look-Wahl
  // #preset-aendern oeffnet die Einstellungen und ist ein Navigationsziel, kein eigener Zustand der Seite).
  const pauseVorher = (await speicherLesen('einstellungen'))?.pause === true;
  const gruppeAlt = await imErweiterungskontext(`return localStorage.getItem('veil-popup-aendern');`);
  await seiteSicher('popup.html', async () => {
    for (const zustand of ['normal', 'pause', 'abdeckung-offen']) {
      await einstellungenMerge({ pause: zustand === 'pause' });
      await imErweiterungskontext(`localStorage.removeItem('veil-popup-aendern'); return true;`);
      await oeffneErweiterungsseite('popup.html');
      await L.bis('Popup gezeichnet', () => js(`return !!document.getElementById('status') && document.getElementById('status').textContent.length > 0`), 15_000, 200);
      if (zustand === 'abdeckung-offen') {
        const da = await js(`const e = document.getElementById('aendern'); if (e) e.click(); return !!e`);
        if (!da) throw new Error('#aendern fehlt im Popup (Zustand abdeckung-offen)');
        await L.warte(300);
      }
      if (zustand === 'normal') {
        await lageMerken('popup.html');
        const pauseKnoepfe = await js(`return document.querySelectorAll('#pause').length`);
        r.popupPauseKnoepfe = pauseKnoepfe;
        if (pauseKnoepfe !== 1) {
          r.nichtGemessen.push({ seite: 'popup.html', bereich: 'normal', grund: `${pauseKnoepfe} Pause-Knoepfe (#pause) statt genau einem` });
          console.log(`android ziele: popup.html normal: ${pauseKnoepfe} Pause-Knoepfe statt einem`);
        }
      }
      await messeAnsicht('popup.html', zustand);
      if (zustand === 'normal') r.fotoPopup = L.foto('ziele', 'popup');
    }
  });
  const rueckFehler = (e) => console.log(`android ziele: Rueckstellung fehlgeschlagen: ${String(e?.message ?? e).slice(0, 120)}`);
  await imErweiterungskontext(`if (args[0] == null) localStorage.removeItem('veil-popup-aendern'); else localStorage.setItem('veil-popup-aendern', args[0]); return true;`, gruppeAlt).catch(rueckFehler);
  await einstellungenMerge({ pause: pauseVorher }).catch(rueckFehler);

  // Willkommen: jeder Schritt (Warnung, Alter, Einwilligung, jede Interview-Frage und das Ende).
  await seiteSicher('willkommen.html', async () => {
    await oeffneErweiterungsseite('options.html');
    const a = await sende({ ziel: 'hintergrund', typ: 'einstieg-test', zuruecksetzen: true });
    if (!a?.ok) throw new Error(`einstieg-test zuruecksetzen: ${JSON.stringify(a)}`);
    // Warnblock pack-sperre: steht im Bereich Mia Pack, solange der Einstieg nicht fertig ist.
    // Gezeichnet wird die Sperre erst nach dem asynchronen Laden des Einstiegs (grund-pack.ts setzt body.dataset.packGesperrt): darauf warten.
    let sperreDa = false;
    try {
      await oeffneErweiterungsseite('options.html');
      await waehleReiter('pack');
      await L.bis('Sperre gezeichnet', () => js(`const e = document.getElementById('pack-sperre'); return document.body.dataset.packGesperrt === '1' && !!e && !e.hidden && e.getClientRects().length > 0`), 5000, 100);
      sperreDa = true;
    } catch (e) {
      r.nichtGemessen.push({ seite: 'options.html', bereich: 'pack-gesperrt', grund: `Warnblock pack-sperre nicht herbeigefuehrt (${String(e?.message ?? e).slice(0, 120)})` });
    }
    if (sperreDa) await messeAnsicht('options.html', 'pack-gesperrt');
    await oeffneErweiterungsseite('willkommen.html');
    await lageMerken('willkommen.html');
    const lauf = await gehEinstiegDurch(async (name) => {
      if (/-unten$/.test(name)) return;
      await messeAnsicht('willkommen.html', name);
      if (name === 'warnung') r.fotoWillkommen = L.foto('ziele', 'willkommen');
    }, lage.mitPack);
    r.willkommenZaehlerAbweichungen = lauf.abweichungen;
    if (lauf.abweichungen.length) throw new Error(`Zaehler der Willkommensseite: ${lauf.abweichungen.join('; ')}`);
  });
  await sorgeFuerEinstieg().catch((e) => console.log(`android ziele: Rueckstellung fehlgeschlagen: ${String(e?.message ?? e).slice(0, 120)}`));

  // Hilfe.
  await seiteSicher('hilfe.html', async () => {
    await oeffneErweiterungsseite('hilfe.html');
    await lageMerken('hilfe.html');
    await messeAnsicht('hilfe.html', 'start');
    r.fotoHilfe = L.foto('ziele', 'hilfe');
  });

  // Schichten in fremden Seiten: Auge und Quiz-Riegel ueber die Abbilder (nur mit Pack und Freischaltung quiz:freilegen).
  if (lage.freilegen) {
    await seiteSicher('freilegen.html (Schichten)', async () => {
      const zurueck = await stelleQuizEin();
      try {
        const { ansicht, t } = await frischeFreilegen(true);
        r.lagen['freilegen.html'] = { ...(await seitenLage()), viewport: ansicht };
        if (ansicht.meta === 'ohne Wirkung') throw new Error(`viewport-Meta ohne Wirkung (Layoutbreite ${ansicht.innerWidth} px): Auge und Riegel in CSS-Pixeln waeren am Geraet viel kleiner, nicht gewertet`);
        const pseudo = (liste) => ({ ziele: liste.map((x) => ({ sel: x.sel, text: x.text ?? '', eff: { w: x.w, h: x.h } })) });
        const mitte = mitteVon(await rechteckVon('a'));
        await tippeAuf(t, mitte.x, mitte.y);
        const auge = await L.bis('Auge', async () => { const z = await zeigtLesen(); return z?.art === 'zeichen' ? z : null; }, 5000, 60);
        r.augeGeraetePixel = Math.round(auge.w * t.faktor);
        // Das Mass des Auges ist die Produktkonstante aus dem Abbild (zeigt.w und zeigt.h), keine Messung der Trefferflaeche.
        werte('freilegen.html (Schichten)', 'Auge', pseudo([{ sel: `zeigt#${auge.id}`, text: 'Auge', w: auge.w, h: auge.h }]), 'abbild-kasten');
        r.fotoSchichten = L.foto('ziele', 'schichten-auge');
        await L.bis('Auge scharf', async () => (await zeigtLesen())?.scharf === true, 4000, 60);
        const scharf = await zeigtLesen();
        await tippeAuf(t, scharf.x + scharf.w / 2, scharf.y + scharf.h / 2);
        const riegel = await L.bis('Riegel offen', async () => { const x = await riegelLesen(); return x?.zustand === 'frage' ? x : null; }, 15_000, 100);
        await L.warte(400);
        const rg = (await riegelLesen()) ?? riegel;
        const liste = [
          ...(rg.antworten ?? []).map((x, i) => ({ sel: `riegel.antwort-${i + 1}`, text: x.text, w: x.w, h: x.h })),
          ...(rg.knoepfe ?? []).map((x, i) => ({ sel: `riegel.knopf-${i + 1}`, text: x.text, w: x.w, h: x.h })),
          ...(rg.eingabe ? [{ sel: 'riegel.eingabe', text: '', w: rg.eingabe.w, h: rg.eingabe.h }] : []),
          ...(rg.pause ? [{ sel: 'riegel.pause', text: 'Pause', w: rg.pause.w, h: rg.pause.h }] : []),
          ...(rg.hilfe ? [{ sel: 'riegel.hilfe', text: 'Hilfe', w: rg.hilfe.w, h: rg.hilfe.h }] : []),
          ...(rg.erklaerungLink ? [{ sel: 'riegel.erklaerung-link', text: 'Erklaerung', w: rg.erklaerungLink.w, h: rg.erklaerungLink.h }] : []),
        ];
        // Kasten der Bedienelemente aus dem Abbild des Riegels, nicht die Trefferflaeche.
        werte('freilegen.html (Schichten)', 'Quiz-Riegel', pseudo(liste), 'abbild-kasten');
        r.riegelMasse = liste;
      } finally {
        // Offenen Riegel schliessen: Seite verlassen, dann den Stand der Riegel-Schluessel zurueckstellen.
        await driver.get(`${L.basis}/hello.html`).catch(() => null);
        await zurueck().catch((e) => console.log(`android ziele: Rueckstellung fehlgeschlagen: ${String(e?.message ?? e).slice(0, 120)}`));
      }
    });
  } else {
    r.entfaellt.push('Aufdecken-Auge und Quiz-Riegel: ohne Pack (oder ohne Freischaltung quiz:freilegen) gibt es keinen Knopf, kein Auge und keinen Riegel (src/schleier/freilegen.ts, Freischaltung quiz:freilegen)');
  }
  r.nichtMessbar.push(
    'Meldungen (data-veil-meldung): der Anlass kommt vom Hintergrund (Zeitplan und Zaehler), ohne Eingriff im Emulator nicht herbeizufuehren',
    'Besuch-Hinweis (data-veil-besuch): der Anlass kommt vom Hintergrund (Pflicht-Besuch), ohne Eingriff nicht herbeizufuehren',
    'Player-Riegel: braucht ein Video auf einer Erwachsenenseite mit Freischaltung erwachsen:quiz, ohne Eingriff nicht herbeizufuehren',
    'Werbung, Galerie, Spirale: ihre Abbilder tragen Rechtecke (data-veil-werbung, data-veil-ersatz-abbild, data-veil-spirale), die Ausloeser brauchen Seiten-Adapter oder Leerlauf; hier nicht ausgewertet',
    'Minutenzeile der Leerlauf-Spirale (kon-minuten-zeile): nur bei eingeschalteter Spirale sichtbar, das Einschalten aendert die Einstellung und wird hier nicht herbeigefuehrt',
    'Zeitzeilen strenger Zeiten (nach Klick auf kon-zeit-neu): der Klick legt eine Zeit an (Nebenwirkung), hier nicht herbeigefuehrt',
    'Hinweis zur verworfenen Wahl (erw-verworfen): erscheint nur, wenn sich die Form der Gruppe zwischen Klick und Speichern aendert, nicht herbeizufuehren',
    'Messung nur des Grundzustands je Bereich: weitere Zustaende (offene Aufklapper, Fehlermeldungen) sind nicht durchgegangen',
    'Popup: gemessen wird popup.html als ganze Seite, nicht das Fenster der Symbolleiste',
  );

  // Befunde zur Handy-Lage (nicht verstecken).
  const popup = r.lagen['popup.html'];
  if (popup) {
    if (popup.fein && !popup.grob) r.befunde.push(`Fenix meldet pointer: fine (grob ${popup.grob}, hover ${popup.hover}); popup.html hat data-handy=${JSON.stringify(popup.dataHandy)}${popup.dataHandy == null ? ': die Handy-Lage des Popups ist im Emulator NICHT aktiv (src/einstieg/lage.ts schaltet sie nach dem Zeiger)' : ''}`);
    else if (popup.dataHandy == null) r.befunde.push(`popup.html ohne data-handy bei pointer coarse ${popup.grob}, hover ${popup.hover}`);
  }
  for (const s of ['willkommen.html', 'hilfe.html', 'options.html']) {
    const l = r.lagen[s];
    if (l) r.befunde.push(`${s}: innerWidth ${l.innerWidth}, dpr ${l.dpr}, coarse ${l.grob}, data-handy ${JSON.stringify(l.dataHandy)}`);
  }
}

// ---------- Schritt aufdecken ----------

async function aufdecken() {
  const lage = await lageVonPack();
  const aktiv = lage.mitPack && lage.freilegen;
  const r = { lage: lage.name, aktiv, ZEIGE_MS, SCHARF_MS, pruefungen: {}, befunde: [] };
  ergebnis.schritte.aufdecken = r;
  ergebnis.schritte[`aufdecken-${lage.name}`] = r;
  const punkt = (id, status, zahlen = {}) => {
    r.pruefungen[id] = { status, ...zahlen };
    console.log(`android aufdecken (${lage.name}) ${id}: ${status} ${JSON.stringify(zahlen)}`);
  };
  const einstiegZurueck = await sichereEinstieg();
  let zurueck = async () => {};
  // Lage der Fixture-Seite ins Ergebnis; griff das viewport-Meta nicht, laut sagen (die Pruefungen bleiben gueltig, sie werten keine Masse).
  const meldeAnsicht = (ansicht, nr) => {
    r.ansichten = [...(r.ansichten ?? []), ansicht];
    if (ansicht.meta === 'ohne Wirkung') {
      const satz = `viewport-Meta ohne Wirkung (Layoutbreite ${ansicht.innerWidth} px, Ladung ${nr}): die Seite laeuft mit 980 px Layout, Tipps treffen kleine Ziele am Geraet schwerer`;
      r.befunde.push(satz);
      console.log(`AUFDECKEN BEFUND: ${satz}`);
    }
  };
  try {
    await sorgeFuerEinstieg();
    if (aktiv) zurueck = await stelleQuizEin();
    if (lage.mitPack && !lage.freilegen) r.befunde.push('Das Pack hat die Freischaltung quiz:freilegen nicht: der Schritt prueft wie ohne Pack (nur g)');
    if (!aktiv) {
      // g: ohne Pack nichts (tests/firefox/freilegen.test.mjs, Fall ohne Pack): kein Knopf im Abbild, kein Auge, kein Riegel, das Bild bleibt zensiert.
      const { ansicht: ansichtG, t } = await frischeFreilegen(false);
      r.lageSeite = await seitenLage();
      meldeAnsicht(ansichtG, 'g');
      const knopfVorher = ((await abbildLesen('data-veil-freilegen'))?.knoepfe ?? []).length;
      const mg = mitteVon(await rechteckVon('a'));
      await tippeAuf(t, mg.x, mg.y);
      await L.warte(1200);
      const nachher = { knoepfe: ((await abbildLesen('data-veil-freilegen'))?.knoepfe ?? []).length, zeigt: await zeigtLesen(), riegel: await riegelLesen(), veil: await veilVon('a') };
      const gut = knopfVorher === 0 && nachher.knoepfe === 0 && nachher.zeigt === null && nachher.riegel === null && nachher.veil === 'zensiert';
      punkt('g', gut ? 'gruen' : 'rot', { knopfVorher, ...nachher });
      r.foto = L.foto('aufdecken', 'ohne-pack');
    } else {
      // a bis e: eine frische Seite, fester Ablauf.
      const { ansicht, t } = await frischeFreilegen(true);
      r.ansicht = ansicht;
      r.lageSeite = await seitenLage();
      meldeAnsicht(ansicht, 'a');
      r.skala = Math.round(t.faktor * 1000) / 1000;
      const a0 = { zeigt: await zeigtLesen(), riegel: await riegelLesen(), veilA: await veilVon('a'), veilHg: await veilVon('hg'), knoepfe: ((await abbildLesen('data-veil-freilegen'))?.knoepfe ?? []).length };
      punkt('a', a0.zeigt === null && a0.riegel === null && a0.veilA === 'zensiert' && a0.veilHg === 'zensiert' && a0.knoepfe === 2 ? 'gruen' : 'rot', a0);

      const m = mitteVon(await rechteckVon('a'));
      const erster = await tippeAuf(t, m.x, m.y);
      const auge = await L.bis('Auge nach dem ersten Tipp', async () => { const z = await zeigtLesen(); return z?.art === 'zeichen' ? z : null; }, 5000, 40).catch(() => null);
      const sichtbarT = (await js('return window.__rek.zeigt.find((e) => e.z && e.z.art === "zeichen")?.t ?? null'));
      const bisSichtbar = sichtbarT == null ? null : Math.round(sichtbarT - erster.t);
      // Wie Fall 5 der Firefox-Probe: das Auge gehoert zum Bild a und ist beim Erscheinen noch nicht scharf (nur bewertet, wenn es vor SCHARF_MS erschien).
      const ersterEintrag = await js('return window.__rek.zeigt.find((e) => e.z && e.z.art === "zeichen")?.z ?? null');
      const fruh = bisSichtbar != null && bisSichtbar < SCHARF_MS;
      r.foto = auge ? L.foto('aufdecken', 'auge') : null;
      await L.warte(450);
      const b0 = { auge: auge ? { id: ersterEintrag?.id ?? auge.id, w: auge.w, h: auge.h, scharfBeimErscheinen: ersterEintrag?.scharf ?? null } : null, msBisSichtbar: bisSichtbar, scharfBewertet: fruh, riegel: await riegelLesen(), veilA: await veilVon('a'), tippart: erster.art, abweichung: erster.abweichung };
      punkt('b', auge && ersterEintrag?.id === 'a' && (!fruh || ersterEintrag.scharf === false) && b0.riegel === null && b0.veilA === 'zensiert' ? 'gruen' : 'rot', b0);

      // c: das Auge verschwindet von selbst, Dauer vom ersten Tipp bis zum Verschwinden (Bereich wie tests/firefox/schichten-aufdecken.test.mjs, Fall 8).
      const weg = await L.bis('Auge weg', async () => (await js('return window.__rek.zeigt.find((e) => e.z === null && e.t > arguments[0])?.t ?? null', sichtbarT ?? 0)), ZEIGE_MS + 4000, 100).catch(() => null);
      const dauer = weg == null ? null : Math.round(weg - erster.t);
      punkt('c', dauer != null && dauer >= ZEIGE_MS - 300 && dauer < ZEIGE_MS + 1500 ? 'gruen' : 'rot', { dauerMs: dauer, sollMs: ZEIGE_MS, bereichMs: [ZEIGE_MS - 300, ZEIGE_MS + 1500] });

      // d: erster Tipp, nach dem scharf-Werden zweiter Tipp auf das Auge: Quiz offen, Bild noch verdeckt.
      const t1 = await tippeAuf(t, m.x, m.y);
      const scharf = await L.bis('Auge scharf', async () => { const z = await zeigtLesen(); return z?.art === 'zeichen' && z.scharf ? z : null; }, 5000, 40).catch(() => null);
      let d0 = { scharf: !!scharf };
      if (scharf) {
        const t2 = await tippeAuf(t, scharf.x + scharf.w / 2, scharf.y + scharf.h / 2);
        const riegel = await L.bis('Riegel offen', async () => { const x = await riegelLesen(); return x?.zustand === 'frage' ? x : null; }, 15_000, 100).catch(() => null);
        d0 = { ...d0, abstandMs: Math.round(t2.t - t1.t), riegelZustand: riegel?.zustand ?? null, frage: !!riegel?.frage, veilA: await veilVon('a'), zeigtDanach: await zeigtLesen() };
      }
      punkt('d', scharf && d0.riegelZustand === 'frage' && d0.veilA === 'zensiert' ? 'gruen' : 'rot', d0);

      // e: zweiter Tipp zu frueh (Abstand unter SCHARF_MS), nur gewertet, wenn adb den Abstand wirklich unterschreitet; sonst "nicht pruefbar".
      const z = auge ?? scharf;
      const versuche = [];
      let gewertet = null;
      for (let n = 0; n < 4 && !gewertet && z; n++) {
        const f = await frischeFreilegen(true);
        meldeAnsicht(f.ansicht, `e${n + 1}`);
        const mm = mitteVon(await rechteckVon('a'));
        const zz = { x: z.x + z.w / 2, y: z.y + z.h / 2 };
        const z2 = await tippeZweimal(f.t, mm, zz);
        await L.warte(900);
        const v = { abstandMs: z2.abstandMs, riegel: await riegelLesen(), veilA: await veilVon('a'), abweichung: z2.abweichung };
        // Ein Tipp mehr als 12 CSS-Pixel neben dem Ziel macht den Versuch ungueltig (ein Tipp daneben oeffnet auch kein Quiz).
        if (v.abweichung.some((d) => d > 12)) v.verworfen = 'Tipp daneben';
        else if (v.abstandMs >= SCHARF_MS) v.verworfen = 'Abstand zu lang';
        versuche.push(v);
        if (!v.verworfen) gewertet = v;
      }
      if (!z) punkt('e', 'nicht-pruefbar', { grund: 'kein Auge aus b oder d gelesen' });
      else if (!gewertet) punkt('e', 'nicht-pruefbar', { grund: `kein gueltiger Versuch unter ${SCHARF_MS} ms Abstand (adb zu langsam oder Tipp daneben)`, verworfen: versuche.length, versuche });
      else punkt('e', gewertet.riegel === null && gewertet.veilA === 'zensiert' ? 'gruen' : 'rot', { gewertet, versuche });

      // f: verlinktes verdecktes Bild: der Tipp folgt dem Link. Die Fixture hat den Link auf "#geklickt"; hier zeigt er auf eine zweite Seite des Servers.
      const fl = await frischeFreilegen(true);
      await js(`document.getElementById('link').setAttribute('href', arguments[0]);
        window.addEventListener('pagehide', () => sessionStorage.setItem('veilAufdecken', JSON.stringify({ freilegen: document.documentElement.getAttribute('data-veil-freilegen'), riegel: document.documentElement.getAttribute('data-veil-riegel') })));
        sessionStorage.removeItem('veilAufdecken');`, `${L.basis}/hello.html`);
      const mf = mitteVon(await rechteckVon('a'));
      await tippeAuf(fl.t, mf.x, mf.y);
      const angekommen = await L.bis('Adresse wechselt', async () => (await js('return location.pathname').catch(() => null)) === '/hello.html', 10_000, 150).then(() => true, () => false);
      let f0 = { adresseGewechselt: angekommen };
      if (angekommen) {
        await L.warte(600);
        const beimVerlassen = await js(`const s = sessionStorage.getItem('veilAufdecken'); return s ? JSON.parse(s) : null`);
        f0 = { ...f0, gespeichert: beimVerlassen != null, zeigtBeimVerlassen: beimVerlassen?.freilegen ? (JSON.parse(beimVerlassen.freilegen).zeigt ?? null) : null, riegelBeimVerlassen: beimVerlassen?.riegel ?? null, zeigtZiel: await zeigtLesen(), riegelZiel: await riegelLesen() };
      }
      punkt('f', angekommen && f0.gespeichert && f0.riegelBeimVerlassen === null && f0.zeigtZiel === null && f0.riegelZiel === null ? 'gruen' : 'rot', f0);
    }
  } finally {
    // Offenen Riegel schliessen (Seite verlassen), dann Quiz-Schluessel und Einstiegsstand zurueckstellen.
    await driver.get(`${L.basis}/hello.html`).catch(() => null);
    await zurueck().catch((e) => console.log(`android aufdecken: Rueckstellung fehlgeschlagen: ${String(e).slice(0, 120)}`));
    await einstiegZurueck().catch((e) => console.log(`android aufdecken: Einstieg nicht zurueckgestellt: ${String(e).slice(0, 120)}`));
  }
  const ungruen = Object.entries(r.pruefungen).filter(([, p]) => p.status !== 'gruen').map(([id, p]) => `${id}:${p.status}`);
  console.log(`android aufdecken (${lage.name}): ${Object.keys(r.pruefungen).length} Pruefungen, nicht gruen: ${ungruen.join(', ') || 'keine'}`);
  if (ungruen.length) throw new Error(`aufdecken (${lage.name}): ${ungruen.join(', ')}`);
}

async function speicher() {
  ergebnis.schritte.speicher = { uebersprungen: 'braucht signierte XPI und Nutzerweg ohne geckodriver (spaeter)' };
  console.log('android speicher: uebersprungen');
}

const SCHRITTE = { apis, einstieg, schleier, ziele, aufdecken, pack, sticker, besuch, pause, bedienung, speicher };

// ---------- Ablauf ----------
try {
  server = await L.starteServer(starteFixtureServer);
  const paket = L.suchePaket(process.env.VEIL_AUSGABE ?? '.output-android');
  ergebnis.paket = paket.split('/').at(-1);
  const { driver: d, kennung } = await L.starteFahrer(paket);
  driver = d;
  ergebnis.kennung = kennung;
  ergebnis.firefox = (await driver.getCapabilities()).get('browserVersion');
  console.log(`android: Firefox ${ergebnis.firefox}, Erweiterung ${kennung} (${ergebnis.paket})`);
  for (const s of wahl) {
    if (!SCHRITTE[s]) {
      console.log(`android: Schritt ${s} noch nicht gebaut`);
      continue;
    }
    if (s === 'ziele' || s === 'aufdecken' || s === 'bedienung') delete ergebnis.schritte[s];
    const t0 = Date.now();
    try {
      await SCHRITTE[s]();
      console.log(`android: Schritt ${s} fertig in ${Date.now() - t0} ms`);
    } catch (e) {
      code = 1;
      ergebnis.schritte[s] = { ...(ergebnis.schritte[s] ?? {}), fehler: String(e?.stack ?? e) };
      // Zweimal gefahrene Schritte: der Fehler gehoert auch zur Lage (ziele-<lage>, aufdecken-<lage>, bedienung-<lage>), sonst ueberschreibt der zweite Lauf den ersten.
      if ((s === 'ziele' || s === 'aufdecken' || s === 'bedienung') && ergebnis.schritte[s].lage) ergebnis.schritte[`${s}-${ergebnis.schritte[s].lage}`] = ergebnis.schritte[s];
      console.error(`android: Schritt ${s} ROT: ${e?.message ?? e}`);
      try { L.foto(`fehler-${s}`); } catch {}
    }
  }
} catch (e) {
  code = 1;
  console.error('android: Abbruch', e);
} finally {
  await L.schliesse(driver);
  for (const s of server) await new Promise((r) => s.close(r));
  L.raeumeWeiterleitungenAuf();
  console.log(`android: Ergebnis ${L.schreibeErgebnis(ergebnis)}`);
}
process.exit(code);
