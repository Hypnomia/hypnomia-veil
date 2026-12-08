// Messwerkzeug Fund F4 (Fuesse, zweiter Durchgang auf einem Ausschnitt), kein Produktcode. Vorher und Nachher mit demselben Werkzeug.
// Aufruf: node scripts/messung/fuesse.mjs --browser chromium|firefox --aus <json-datei> --teil testbilder|reihe-a|takt [--laeufe 2]
//   [--saetze S1,S1v,S0,S25,SB]              (nur diese Saetze, Teil testbilder und reihe-a)
//   [--reihe-a <ordner mit vorschau-kandidaten>] [--fassungen <ordner fuesse-f4>]   (Teil reihe-a und takt, Standard ../02 Assets Mia/beispielfrau/vorschau-kandidaten und ../03 Recherche/fuesse-f4)
//   [--daten] (Testbilder als Data-URL statt ueber den Fixture-Server; in Firefox immer)
//   [--testbilder <ordner>]                  (Standard ../05 Testbilder; die Ordner nsfw und sfw darin, dazu soll-zonen.json)
//   takt: [--takt-testbilder <schluessel,schluessel,schluessel,schluessel>] ODER [--takt-aus <ergebnis-json des Teils testbilder>] [--takt-n 30]
// Liest den Testbau aus .output-test (VEIL_AUSGABE). Je Lauf ein frischer Browserstart mit geladener Erweiterung.
// Saetze (alle: zehn Zonen an, bedeckt wo moeglich, rand 0,15, stil mosaik, rendern false):
//   S1 Schwelle 0,10 mit `verschmelzen` (Bild-Weg); S1v wie S1 ohne `verschmelzen` (Video-Weg: der zweite Durchgang laeuft dort nicht mehr, nur im Bild-Weg, die Messung zeigt den Zustand ohne zweiten Durchgang); S0 wie S1 mit feet aus (Vergleich im selben Bau);
//   S25 wie S1 mit Schwelle 0,25; SB wie S1 mit feet an und nicht bedeckt.
// Ergebnis (nur Zahlen, Zonennamen und Dateinamen, keine Bilder): { meta, teil, bilder: { <schluessel>: { soll, sohlen, saetze: { S1: { ok, breite, hoehe, treffer, flaechen, ms, msAlle, bitgleich } } } }, takt }.
// Schluessel: testbilder/nsfw/<datei>, testbilder/sfw/<datei>, reihe-a/kandidaten/<datei>, reihe-a/bilder/<datei>, reihe-a/bilder-zusatz/<datei>.
// Die Bilder sind nicht jugendfrei: dieses Werkzeug und seine Bediener oeffnen kein Bild, es werden nur Zahlen gelesen.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import { starteFixtureServer } from '../../tests/fixtures-server.mjs';
import { starteChromium, starteFirefox } from './browser.mjs';
import { argumente, ausgabeOrdner, firefoxVersion, freierPort, holeJson, median, paketJson, perzentil, rund, warte, wurzel } from './hilfe.mjs';

const ZONEN = ['eyes', 'mouth', 'face', 'head', 'breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const BEDECKBAR = ['breast', 'genitals', 'buttocks', 'belly', 'feet', 'armpits'];
const SAETZE = {
  S1: { schwelle: 0.1, verschmelzen: true },
  S1v: { schwelle: 0.1, verschmelzen: false },
  S0: { schwelle: 0.1, verschmelzen: true, feet: { an: false } },
  S25: { schwelle: 0.25, verschmelzen: true },
  SB: { schwelle: 0.1, verschmelzen: true, feet: { an: true, bedeckt: false } },
};

const args = argumente();
if (!['testbilder', 'reihe-a', 'takt'].includes(args.teil) || typeof args.aus !== 'string') {
  console.error('Aufruf: node scripts/messung/fuesse.mjs --browser chromium|firefox --aus <json> --teil testbilder|reihe-a|takt [--laeufe 2] [--saetze S1,S1v,S0,S25,SB]');
  process.exit(2);
}
const browserArt = args.browser === 'firefox' ? 'firefox' : 'chromium';
const laeufeAnzahl = Number(args.laeufe ?? 2);
const teil = args.teil;
const satzNamen = typeof args.saetze === 'string' ? args.saetze.split(',') : Object.keys(SAETZE);
for (const s of satzNamen) if (!SAETZE[s]) throw new Error(`unbekannter Satz ${s}`);
const reiheAOrdner = path.resolve(typeof args['reihe-a'] === 'string' ? args['reihe-a'] : path.join(wurzel, '../02 Assets Mia/beispielfrau/vorschau-kandidaten'));
const f4Ordner = path.resolve(typeof args.fassungen === 'string' ? args.fassungen : path.join(wurzel, '../03 Recherche/fuesse-f4'));
const testOrdner = path.resolve(typeof args.testbilder === 'string' ? args.testbilder : path.join(wurzel, '../05 Testbilder'));
// Firefox: die Netzgrenze lehnt Loopback aus Erweiterungsseiten ab ("privat"), darum gehen dort auch die Testbilder als Data-URL (`--daten` erzwingt es in Chromium).
const nurDaten = browserArt === 'firefox' || args.daten === true;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' };
const TAKT_N = Number(args['takt-n'] ?? 30);
const SITZEND = ['reihe-a/kandidaten/a-sitzend-sohlen-4.webp', 'reihe-a/kandidaten/a-sitzend-sohlen-6.webp'];

function zonenFuer(satz) {
  const z = {};
  for (const name of ZONEN) z[name] = BEDECKBAR.includes(name) ? { an: true, bedeckt: true } : { an: true };
  if (SAETZE[satz].feet) z.feet = { ...SAETZE[satz].feet };
  return z;
}

function nachricht(quelle, satz, vorrang = false) {
  const d = SAETZE[satz];
  return {
    ziel: 'erkenner',
    typ: 'pruefe',
    id: `fu-${Math.random().toString(36).slice(2, 8)}`,
    quelle,
    breite: 0,
    hoehe: 0,
    einstellungen: { schwelle: d.schwelle, zonen: zonenFuer(satz), rand: 0.15, stil: 'mosaik' },
    rendern: false,
    ...(vorrang ? { vorrang: true } : {}),
    ...(d.verschmelzen ? { verschmelzen: true } : {}),
  };
}

const ganz = (a) => ({
  ok: true,
  breite: a.breite,
  hoehe: a.hoehe,
  treffer: a.treffer.map((t) => ({ zone: t.zone, bedeckt: t.bedeckt, score: t.score, box: t.box, ...(t.quelle ? { quelle: t.quelle } : {}), ...(t.weiblich ? { weiblich: true } : {}), ...(t.winkel !== undefined ? { winkel: t.winkel } : {}) })),
  flaechen: a.flaechen,
  ms: a.ms,
});

// ---------- Bildliste ----------
async function bildListe(basis) {
  const liste = [];
  if (teil === 'testbilder' || teil === 'takt') {
    for (const satz of ['nsfw', 'sfw']) {
      for (const name of (await holeJson(`${basis}/api/testbilder?satz=${satz}`)).bilder) {
        const quelle = nurDaten
          ? { art: 'daten', dataUrl: `data:${MIME[path.extname(name).toLowerCase()] ?? 'application/octet-stream'};base64,${(await readFile(path.join(testOrdner, satz, name))).toString('base64')}` }
          : { art: 'url', url: `${basis}/testbild/${satz}/${encodeURIComponent(name)}`, referer: '' };
        liste.push({ schluessel: `testbilder/${satz}/${name}`, quelle, satz });
      }
    }
  }
  return liste;
}

async function dateiQuelle(pfad) {
  return { art: 'daten', dataUrl: `data:image/webp;base64,${(await readFile(pfad)).toString('base64')}` };
}

async function sohlenKarte() {
  // Fassungen aus fassungen.json und fassungen-zusatz.json; Originale der Kandidaten ueber den Namen nach dem Praefix sNN-.
  const f = JSON.parse(await readFile(path.join(f4Ordner, 'fassungen.json'), 'utf8'));
  const z = JSON.parse(await readFile(path.join(f4Ordner, 'fassungen-zusatz.json'), 'utf8'));
  const karte = {};
  for (const e of f) karte[`reihe-a/bilder/${e.name}.webp`] = { breite: e.breite, hoehe: e.hoehe, sohlen: e.sohlen };
  for (const e of z) karte[`reihe-a/bilder-zusatz/${e.name}.webp`] = { breite: e.breite, hoehe: e.hoehe, sohlen: e.sohlen };
  const kandidaten = {};
  for (const e of f) {
    const ende = e.name === 's01-original' ? 'a-sitzend-sohlen-4' : e.name.replace(/^s\d+-/, '');
    if (/^a-/.test(ende)) kandidaten[`reihe-a/kandidaten/${ende}.webp`] = { breite: e.breite, hoehe: e.hoehe, sohlen: e.sohlen };
  }
  return { karte, kandidaten };
}

async function reiheAListe() {
  const { karte, kandidaten } = await sohlenKarte();
  const liste = [];
  for (const n of (await readdir(reiheAOrdner)).filter((x) => x.endsWith('.webp')).sort()) {
    const k = `reihe-a/kandidaten/${n}`;
    liste.push({ schluessel: k, pfad: path.join(reiheAOrdner, n), sohlen: kandidaten[k] ?? null });
  }
  for (const [unter, ordner] of [['bilder', 'bilder'], ['bilder-zusatz', 'bilder-zusatz']]) {
    for (const n of (await readdir(path.join(f4Ordner, ordner))).filter((x) => x.endsWith('.webp')).sort()) {
      const k = `reihe-a/${unter}/${n}`;
      liste.push({ schluessel: k, pfad: path.join(f4Ordner, ordner, n), sohlen: karte[k] ?? null });
    }
  }
  return liste;
}

async function starte() {
  const b = browserArt === 'chromium' ? await starteChromium() : await starteFirefox();
  let bereit = false;
  for (let i = 0; i < 400 && !bereit; i++) {
    try { bereit = (await b.sende({ ziel: 'erkenner', typ: 'wecke' }))?.bereit === true; } catch { /* Hintergrund noch nicht bereit */ }
    if (!bereit) await warte(100);
  }
  if (!bereit) { await b.schliesse(); throw new Error('Erkenner wurde nicht bereit'); }
  return b;
}

// ---------- Teile ----------
async function einLaufBilder(liste) {
  const b = await starte();
  try {
    await b.sende(nachricht(liste[0].quelle, 'S1')); // Warmlauf, verworfen
    const jeBild = {};
    for (const e of liste) {
      jeBild[e.schluessel] = {};
      for (const satz of satzNamen) {
        const a = await b.sende(nachricht(e.quelle, satz));
        jeBild[e.schluessel][satz] = a?.ok ? ganz(a) : { ok: false, fehler: a?.fehler ?? JSON.stringify(a) };
      }
    }
    return { version: b.version || (browserArt === 'firefox' ? firefoxVersion() : ''), jeBild };
  } finally {
    await b.schliesse();
  }
}

async function einLaufTakt(bilder) {
  const b = await starte();
  try {
    await b.sende(nachricht(bilder[0].quelle, 'S1v', true));
    const aus = {};
    for (const e of bilder) {
      const r = { wanduhr: [], inf: [], gesamt: [], warte: [], feetTreffer: [] };
      for (let i = 0; i < TAKT_N; i++) {
        const t0 = performance.now();
        const a = await b.sende(nachricht(e.quelle, 'S1v', true));
        const dt = performance.now() - t0;
        if (!a?.ok) throw new Error(`${e.schluessel}: ${a?.fehler ?? JSON.stringify(a)}`);
        r.wanduhr.push(rund(dt, 2));
        r.inf.push(a.ms.inf);
        r.gesamt.push(a.ms.gesamt);
        r.warte.push(a.ms.warte);
        r.feetTreffer.push(a.treffer.filter((t) => t.zone === 'feet').length);
      }
      aus[e.schluessel] = r;
    }
    return { version: b.version || (browserArt === 'firefox' ? firefoxVersion() : ''), aus };
  } finally {
    await b.schliesse();
  }
}

function fasseTakt(laeufe) {
  const out = {};
  for (const k of Object.keys(laeufe[0])) {
    const ab = (feld, von, bis) => laeufe.flatMap((l) => l[k][feld].slice(von, bis));
    const stat = (von, bis) => ({
      n: ab('wanduhr', von, bis).length,
      wanduhr: { median: rund(median(ab('wanduhr', von, bis)), 2), p90: rund(perzentil(ab('wanduhr', von, bis), 0.9), 2) },
      inf: { median: rund(median(ab('inf', von, bis)), 2), p90: rund(perzentil(ab('inf', von, bis), 0.9), 2) },
      gesamt: { median: rund(median(ab('gesamt', von, bis)), 2), p90: rund(perzentil(ab('gesamt', von, bis), 0.9), 2) },
      warte: { median: rund(median(ab('warte', von, bis)), 2), p90: rund(perzentil(ab('warte', von, bis), 0.9), 2) },
    });
    out[k] = { warmlauf: stat(0, 3), messung: stat(3, undefined), feetTrefferJePruefung: [...new Set(laeufe.flatMap((l) => l[k].feetTreffer))].sort(), roh: laeufe.map((l) => l[k]) };
  }
  return out;
}

async function haupt() {
  const dienste = [];
  let basis = null;
  if (teil !== 'reihe-a') {
    const port = await freierPort();
    dienste.push(await starteFixtureServer(port), await starteFixtureServer(port + 2));
    basis = `http://127.0.0.1:${port}`;
  }
  try {
    let liste = [];
    let soll = {};
    if (teil === 'testbilder') {
      liste = await bildListe(basis);
      soll = (await holeJson(`${basis}/soll-zonen.json`)).bilder;
    } else if (teil === 'reihe-a') {
      for (const e of await reiheAListe()) liste.push({ ...e, quelle: await dateiQuelle(e.pfad) });
    }
    let taktBilder = null;
    let taktAuswahl = null;
    if (teil === 'takt') {
      let vier;
      let grund;
      if (typeof args['takt-testbilder'] === 'string') {
        vier = args['takt-testbilder'].split(',');
        grund = 'als Argument uebergeben';
      } else if (typeof args['takt-aus'] === 'string') {
        const tb = JSON.parse(await readFile(args['takt-aus'], 'utf8')).bilder;
        const feet = (k) => (tb[k]?.saetze?.S1?.treffer ?? []).filter((t) => t.zone === 'feet').length;
        const ok = Object.keys(tb).filter((k) => tb[k]?.saetze?.S1?.ok).sort();
        const mit = ok.filter((k) => feet(k) >= 2).slice(0, 2);
        const ohne = ok.filter((k) => feet(k) === 0).slice(0, 2);
        vier = [...mit, ...ohne];
        grund = `aus ${path.basename(args['takt-aus'])}: die ersten zwei Bilder (Namensreihenfolge) mit mindestens zwei feet-Treffern in S1 und die ersten zwei ohne feet-Treffer`;
      } else throw new Error('takt braucht --takt-testbilder oder --takt-aus');
      if (vier.length !== 4) throw new Error(`vier Testbilder erwartet, ${vier.length} gefunden`);
      taktAuswahl = { schluessel: [...SITZEND, ...vier], grund, mitFeet: vier.slice(0, 2), ohneFeet: vier.slice(2) };
      const alle = await bildListe(basis);
      taktBilder = [];
      for (const k of taktAuswahl.schluessel) {
        if (k.startsWith('reihe-a/kandidaten/')) taktBilder.push({ schluessel: k, quelle: await dateiQuelle(path.join(reiheAOrdner, k.split('/').pop())) });
        else {
          const e = alle.find((x) => x.schluessel === k);
          if (!e) throw new Error(`Testbild nicht gefunden: ${k}`);
          taktBilder.push(e);
        }
      }
    }
    console.log(`Teil ${teil}, ${browserArt}, ${teil === 'takt' ? taktBilder.length : liste.length} Bilder, Saetze ${satzNamen.join(',')}, ${laeufeAnzahl} Laeufe`);
    const laeufe = [];
    let version = '';
    for (let i = 1; i <= laeufeAnzahl; i++) {
      const t0 = Date.now();
      const l = teil === 'takt' ? await einLaufTakt(taktBilder) : await einLaufBilder(liste);
      version = l.version;
      laeufe.push(l);
      console.log(`Lauf ${i}: ${rund((Date.now() - t0) / 1000, 1)} s, Browser ${l.version}`);
    }
    const meta = {
      werkzeug: 'scripts/messung/fuesse.mjs',
      quelleTestbilder: nurDaten ? 'daten' : 'url',
      befehl: `node scripts/messung/fuesse.mjs --browser ${browserArt} --teil ${teil} --laeufe ${laeufeAnzahl}${typeof args.saetze === 'string' ? ` --saetze ${args.saetze}` : ''}`,
      browser: browserArt,
      version,
      datum: new Date().toISOString(),
      laeufe: laeufeAnzahl,
      paket: `${paketJson.name} ${paketJson.version}`,
      gitCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: wurzel }).toString().trim(),
      erkennerStatus: execFileSync('git', ['status', '--short', '--', 'src/erkenner'], { cwd: wurzel }).toString().trim().split('\n').filter(Boolean),
      bauZeit: new Date(statSync(path.join(ausgabeOrdner, 'chrome-mv3', 'manifest.json')).mtimeMs).toISOString(),
      saetze: Object.fromEntries(satzNamen.map((s) => [s, SAETZE[s]])),
    };
    const ergebnis = { meta, teil };
    if (teil === 'takt') {
      ergebnis.takt = { auswahl: taktAuswahl, nProBild: TAKT_N, warmlaufJeBild: 3, messung: fasseTakt(laeufe.map((l) => l.aus)) };
    } else {
      const bilder = {};
      let ausnahmen = [];
      let verglichen = 0;
      for (const e of liste) {
        const eintrag = { gruppe: e.schluessel.split('/').slice(0, 2).join('/'), saetze: {} };
        if (teil === 'testbilder') eintrag.soll = soll[e.schluessel.replace(/^testbilder\//, '')] ? { sichtbar: soll[e.schluessel.replace(/^testbilder\//, '')].sichtbar ?? [], bedeckt: soll[e.schluessel.replace(/^testbilder\//, '')].bedeckt ?? [] } : null;
        if (e.sohlen) { eintrag.fassungBreite = e.sohlen.breite; eintrag.fassungHoehe = e.sohlen.hoehe; eintrag.sohlen = e.sohlen.sohlen; }
        for (const satz of satzNamen) {
          const reihe = laeufe.map((l) => l.jeBild[e.schluessel][satz]);
          const erster = reihe[0];
          const gleich = reihe.every((r) => JSON.stringify(r.ok ? [r.treffer, r.flaechen, r.breite, r.hoehe] : r) === JSON.stringify(erster.ok ? [erster.treffer, erster.flaechen, erster.breite, erster.hoehe] : erster));
          verglichen++;
          if (!gleich) ausnahmen.push(`${e.schluessel} ${satz}`);
          eintrag.saetze[satz] = { ...erster, ...(erster.ok ? { msAlle: reihe.map((r) => r.ms) } : {}), bitgleich: gleich };
        }
        bilder[e.schluessel] = eintrag;
      }
      ergebnis.bilder = bilder;
      ergebnis.bitgleich = { verglichen, abweichend: ausnahmen.length, ausnahmen };
      const fehler = Object.entries(bilder).flatMap(([k, v]) => Object.entries(v.saetze).filter(([, s]) => !s.ok).map(([s, x]) => `${k} ${s}: ${x.fehler}`));
      ergebnis.fehler = fehler;
      console.log(`Bilder ${liste.length}, Bild-Satz-Paare ${verglichen}, nicht bitgleich ${ausnahmen.length}, Fehler ${fehler.length}`);
      if (ausnahmen.length) console.log(`  abweichend: ${ausnahmen.join(' | ')}`);
      if (fehler.length) console.log(`  Fehler: ${fehler.slice(0, 10).join(' | ')}`);
    }
    await writeFile(path.resolve(args.aus), JSON.stringify(ergebnis));
    console.log(`Ergebnis: ${path.basename(args.aus)}`);
  } finally {
    for (const s of dienste) s.close();
  }
}

haupt().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
