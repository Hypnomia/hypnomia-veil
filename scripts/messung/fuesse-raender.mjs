// Parameter-Reihe fuer die Raender des Ausschnitts im zweiten Durchgang der Fuesse (Fund F4), kein Produktcode, nur Chromium.
// Stellt den zweiten Durchgang von AUSSEN nach: der Erkenner (Testbau in .output-test) prueft den Ausschnitt als eigenes Bild mit Satz S0
// (feet aus, kein Personen-Preset, Schwelle 0,10, Gesichtszonen aus), die Rechnung der Ausschnitte und das Zurueckrechnen kommen aus
// src/erkenner/fuss-zweitlauf.ts (Import mit --experimental-strip-types). Am Produktcode aendert dieses Werkzeug nichts.
// Aufruf: node --experimental-strip-types scripts/messung/fuesse-raender.mjs --testbilder-json <nachher-chromium-testbilder.json>
//   --reihe-a-json <nachher-chromium-reihe-a.json> --aus <json> [--md <datei>] [--seite 0.5,0.75,1,1.25,1.5] [--hoch 0.1,0.2,0.35,0.5]
//   [--testbilder <ordner>] [--reihe-a <ordner vorschau-kandidaten>] [--fassungen <ordner fuesse-f4>]
// Selbsttest ohne Browser: node --experimental-strip-types scripts/messung/fuesse-raender.mjs --selbsttest
// Eingaben: die Nachher-Ergebnisse von fuesse.mjs (Satz S0 liefert die Treffer des ersten Durchgangs, Satz S1 die echten Treffer des Produkts zur Eichung).
// Nur Zahlen, keine Bilder angesehen: die Bilder werden nur in den Browser gelesen und dort zugeschnitten.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { starteChromium } from './browser.mjs';
import { argumente, median, rund, warte, wurzel } from './hilfe.mjs';
import { deckungProzent, schnitt, unbedeckt, vereinigungsFlaeche } from './fuesse-geometrie.mjs';
import { fussAusschnitte, neueFussTreffer, verschiebeTreffer, FUSS_STANDARD } from '../../src/erkenner/fuss-zweitlauf.ts';
import { iou } from '../../src/erkenner/modell.ts';

const args = argumente();
const dez = (v, st = 2) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : String(rund(v, st)).replace('.', ','));

export function selbsttestRaender() {
  const f = [];
  const t = [{ zone: 'feet', bedeckt: false, score: 0.5, box: [5, 5, 10, 10] }];
  const v = verschiebeTreffer(t, [10, 20, 100, 50], 200, 200);
  if (JSON.stringify(v[0].box) !== JSON.stringify([15, 25, 10, 10]) || v[0].score !== 0.5) f.push(`verschiebeTreffer ${JSON.stringify(v)}`);
  const rand = verschiebeTreffer(t, [190, 190, 100, 50], 200, 200)[0].box;
  if (rand[0] + rand[2] > 200 || rand[1] + rand[3] > 200) f.push(`verschiebeTreffer ueber den Rand ${JSON.stringify(rand)}`);
  // Ausschnitt um einen Fuss: Standardwerte 1,25 / 0,5 im 640 x 960 Bild, Treffer [19,682,183,256] (sitz-4, Chromium vorher)
  const a = fussAusschnitte([{ zone: 'feet', bedeckt: false, score: 0.24, box: [19, 682, 183, 256] }], 640, 960);
  if (JSON.stringify(a) !== JSON.stringify([[0, 554, 431, 406]])) f.push(`fussAusschnitte Standard ${JSON.stringify(a)}`);
  // die Rueckrechnung eines Treffers im Ausschnitt trifft die Sohle rechts (x 250..358): Treffer im Ausschnitt [250,150,108,230] -> Bild [250,704,108,230]
  const z = verschiebeTreffer([{ zone: 'feet', bedeckt: false, score: 0.3, box: [250, 150, 108, 230] }], a[0], 640, 960)[0].box;
  if (JSON.stringify(z) !== JSON.stringify([250, 704, 108, 230])) f.push(`Rueckrechnung ${JSON.stringify(z)}`);
  if (deckungProzent([250, 705, 108, 230], [z]) < 99) f.push('Deckung nach Rueckrechnung');
  // neue Treffer: ein Kandidat auf dem bestehenden Treffer mit hoeherem Wert entfaellt nicht, mit niedrigerem entfaellt er
  const best = [{ zone: 'feet', bedeckt: false, score: 0.3, box: [10, 10, 50, 50] }];
  const n1 = neueFussTreffer(best, [{ zone: 'feet', bedeckt: false, score: 0.2, box: [10, 10, 50, 50] }]);
  const n2 = neueFussTreffer(best, [{ zone: 'feet', bedeckt: false, score: 0.4, box: [10, 10, 50, 50] }]);
  if (n1.length !== 0 || n2.length !== 1) f.push(`neueFussTreffer ${n1.length} ${n2.length}`);
  return f;
}

if (args.selbsttest) {
  const f = selbsttestRaender();
  console.log(f.length ? `Selbsttest ROT: ${f.join('; ')}` : 'Selbsttest gruen (Ausschnitt, Rueckrechnung, Deckung, neue Treffer)');
  process.exit(f.length ? 1 : 0);
}

for (const k of typeof args.auswerten === 'string' ? [] : ['testbilder-json', 'reihe-a-json', 'aus']) if (typeof args[k] !== 'string') { console.error('Aufruf siehe Kopfkommentar (--testbilder-json, --reihe-a-json, --aus)'); process.exit(2); }
const liste = (k, d) => (typeof args[k] === 'string' ? args[k].split(',').map(Number) : d);
const SEITEN = liste('seite', [0.5, 0.75, 1, 1.25, 1.5]);
const HOCH = liste('hoch', [0.1, 0.2, 0.35, 0.5]);
const SAETZE = SEITEN.flatMap((s) => HOCH.map((h) => ({ name: `${s}/${h}`, randSeite: s, randHoch: h })));
const PRODUKT = `${FUSS_STANDARD.randSeite}/${FUSS_STANDARD.randHoch}`;
const reiheAOrdner = path.resolve(typeof args['reihe-a'] === 'string' ? args['reihe-a'] : path.join(wurzel, '../02 Assets Mia/beispielfrau/vorschau-kandidaten'));
const f4Ordner = path.resolve(typeof args.fassungen === 'string' ? args.fassungen : path.join(wurzel, '../03 Recherche/fuesse-f4'));
const testOrdner = path.resolve(typeof args.testbilder === 'string' ? args.testbilder : path.join(wurzel, '../05 Testbilder'));
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp' };

function dateiFuer(k) {
  const t = k.split('/');
  if (t[0] === 'testbilder') return path.join(testOrdner, t[1], t.slice(2).join('/'));
  if (t[1] === 'kandidaten') return path.join(reiheAOrdner, t[2]);
  return path.join(f4Ordner, t[1], t[2]);
}

const feet = (l) => l.filter((x) => x.zone === 'feet');

async function pruefeAusschnitt(b, dataUrl) {
  const zonen = {};
  for (const z of ['eyes', 'mouth', 'face', 'head']) zonen[z] = { an: false };
  for (const z of ['breast', 'genitals', 'buttocks', 'belly', 'armpits']) zonen[z] = { an: true, bedeckt: true };
  zonen.feet = { an: false };
  const a = await b.sende({ ziel: 'erkenner', typ: 'pruefe', id: `ra-${Math.random().toString(36).slice(2, 8)}`, quelle: { art: 'daten', dataUrl }, breite: 0, hoehe: 0, einstellungen: { schwelle: 0.1, zonen, rand: 0.15, stil: 'mosaik' }, rendern: false, verschmelzen: true });
  if (!a?.ok) throw new Error(`Ausschnitt: ${a?.fehler ?? JSON.stringify(a)}`);
  return a;
}

async function haupt() {
  const tb = JSON.parse(await readFile(args['testbilder-json'], 'utf8')).bilder;
  const ra = JSON.parse(await readFile(args['reihe-a-json'], 'utf8')).bilder;
  const alle = { ...ra, ...tb };
  // Bilder: ganz Reihe A, Testbilder mit mindestens einem feet-Treffer im ersten Durchgang (Satz S0).
  const schluessel = Object.keys(alle).filter((k) => alle[k].saetze.S0?.ok && (k.startsWith('reihe-a/') || feet(alle[k].saetze.S0.treffer).length > 0)).sort();
  console.log(`${schluessel.length} Bilder, ${SAETZE.length} Parametersaetze`);
  const b = await starteChromium();
  const seite = await b.context.newPage();
  let bereit = false;
  for (let i = 0; i < 400 && !bereit; i++) { try { bereit = (await b.sende({ ziel: 'erkenner', typ: 'wecke' }))?.bereit === true; } catch { /* noch nicht bereit */ } if (!bereit) await warte(100); }
  if (!bereit) throw new Error('Erkenner nicht bereit');
  await seite.evaluate(`
    window.__lade = async (dataUrl) => {
      const blob = await (await fetch(dataUrl)).blob();
      const bm = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const g = Math.max(bm.width, bm.height);
      if (g <= 1600) { window.__q = bm; return [bm.width, bm.height]; }
      const f = 1600 / g; const w = Math.max(1, Math.round(bm.width * f)); const h = Math.max(1, Math.round(bm.height * f));
      const c = new OffscreenCanvas(w, h); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, 0, 0, w, h);
      window.__q = c; return [w, h];
    };
    window.__schneide = async (r) => {
      const c = new OffscreenCanvas(r[2], r[3]); c.getContext('2d').drawImage(window.__q, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
      const blob = await c.convertToBlob({ type: 'image/png' });
      return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
    };
    1;`);
  const daten = {}; // je Bild: { breite, hoehe, erster, sohlen, soll, saetze: { name: { ausschnitte, neu } }, eichung }
  let pruefungen = 0;
  const t0 = Date.now();
  try {
    for (const k of schluessel) {
      const e = alle[k];
      const s0 = e.saetze.S0;
      const dateiPfad = dateiFuer(k);
      const mime = MIME[path.extname(dateiPfad).toLowerCase()] ?? 'application/octet-stream';
      const dataUrl = `data:${mime};base64,${(await readFile(dateiPfad)).toString('base64')}`;
      const [w, h] = await seite.evaluate((u) => window.__lade(u), dataUrl);
      if (w !== s0.breite || h !== s0.hoehe) throw new Error(`${k}: Arbeitsgroesse ${w}x${h} gegen ${s0.breite}x${s0.hoehe}`);
      const cache = new Map();
      const sa = {};
      for (const ps of SAETZE) {
        const boxes = fussAusschnitte(s0.treffer, s0.breite, s0.hoehe, { randSeite: ps.randSeite, randHoch: ps.randHoch });
        const kandidaten = [];
        for (const box of boxes) {
          const key = box.join(',');
          if (!cache.has(key)) {
            const a = await pruefeAusschnitt(b, await seite.evaluate((r) => window.__schneide(r), box));
            pruefungen++;
            cache.set(key, a.treffer);
          }
          kandidaten.push(...verschiebeTreffer(cache.get(key), box, s0.breite, s0.hoehe));
        }
        const neu = neueFussTreffer(s0.treffer, kandidaten).filter((t) => t.score >= 0.1).map((t) => ({ score: t.score, bedeckt: t.bedeckt, box: t.box }));
        sa[ps.name] = { ausschnitte: boxes, neu };
      }
      const echt = e.saetze.S1?.ok ? e.saetze.S1.treffer.slice(s0.treffer.length).filter((t) => t.zone === 'feet').map((t) => ({ score: t.score, bedeckt: t.bedeckt, box: t.box })) : null;
      daten[k] = { breite: s0.breite, hoehe: s0.hoehe, erster: feet(s0.treffer).map((t) => ({ score: t.score, bedeckt: t.bedeckt, box: t.box })), sohlen: e.sohlen ?? null, fassungBreite: e.fassungBreite ?? null, soll: e.soll ?? null, saetze: sa, echt };
      if (Object.keys(daten).length % 10 === 0) console.log(`  ${Object.keys(daten).length} von ${schluessel.length} Bildern, ${pruefungen} Pruefungen, ${rund((Date.now() - t0) / 1000, 0)} s`);
    }
  } finally {
    await b.schliesse();
  }
  console.log(`fertig: ${pruefungen} Pruefungen der Ausschnitte in ${rund((Date.now() - t0) / 1000, 0)} s`);
  await writeFile(path.resolve(args.aus), JSON.stringify({ meta: { werkzeug: 'scripts/messung/fuesse-raender.mjs', datum: new Date().toISOString(), saetze: SAETZE, produkt: PRODUKT, pruefungen }, bilder: daten }));
  if (typeof args.md === 'string') await writeFile(path.resolve(args.md), auswerten(daten));
}

// ---------- Auswertung ----------
function gruppeVon(k, d) {
  if (k.startsWith('reihe-a/')) return 'Reihe A';
  if (k.startsWith('testbilder/sfw/')) return 'sfw';
  if (!d.soll) return 'nsfw ohne Eintrag';
  if (d.soll.sichtbar.includes('feet')) return 'Soll feet sichtbar';
  if (d.soll.bedeckt.includes('feet')) return 'Soll feet bedeckt';
  return 'Eintrag ohne feet';
}

function auswerten(daten) {
  const keys = Object.keys(daten);
  const namen = Object.keys(daten[keys[0]].saetze);
  const out = [];
  const p = (z = '') => out.push(z);
  const abdeck = (d, name, schwelle) => {
    const e = d.erster.filter((t) => t.score >= schwelle).map((t) => t.box);
    const n = d.saetze[name].neu.filter((t) => t.score >= schwelle).map((t) => t.box);
    return [...e, ...n];
  };
  const sohlenListe = [];
  for (const k of keys.filter((x) => daten[x].sohlen)) {
    const f = daten[k].breite / daten[k].fassungBreite;
    for (const [seite, sk] of Object.entries(daten[k].sohlen)) sohlenListe.push({ k, seite, rect: sk.map((x) => x * f) });
  }
  const tab = (name, schwelle) => sohlenListe.map((s) => deckungProzent(s.rect, abdeck(daten[s.k], name, schwelle)));
  const basis = (schwelle) => sohlenListe.map((s) => deckungProzent(s.rect, daten[s.k].erster.filter((t) => t.score >= schwelle).map((t) => t.box)));
  const b10 = basis(0.1);
  const b25 = basis(0.25);

  p('# Fuesse F4: Raender des Ausschnitts, Parameter-Reihe (Chromium, nachgestellt von aussen)');
  p('');
  p(`Werkzeug scripts/messung/fuesse-raender.mjs. Sohlen-Kaestchen aus fassungen.json und fassungen-zusatz.json (von Hand gelesen). Zahl der Bilder ${keys.length}, Parametersaetze ${namen.length}, Produktsatz ${PRODUKT} (Rand seitlich mal Breite / Rand hoch mal Hoehe des Fuss-Treffers), Obergrenze ${FUSS_STANDARD.maxAusschnitte} und Mindestgewinn ${FUSS_STANDARD.minGewinn} wie im Produkt.`);
  p('');

  // ---- Eichung ----
  p('## Eichung (Produktsatz gegen die echten neuen Treffer, Satz S1 des Nachher)');
  p('');
  const eich = [];
  let fehlt = 0;
  let dazu = 0;
  let nWert = 0;
  for (const k of keys) {
    const d = daten[k];
    if (!d.echt || !d.saetze[PRODUKT]) continue;
    const sim = d.saetze[PRODUKT].neu;
    const frei = new Set(sim.map((_, i) => i));
    let maxAbw = 0;
    let fe = 0;
    for (const t of d.echt) {
      let bi = -1;
      let bv = 0.5;
      sim.forEach((s, i) => { if (frei.has(i)) { const v = iou(t.box, s.box); if (v > bv) { bv = v; bi = i; } } });
      if (bi < 0) fe++;
      else { frei.delete(bi); maxAbw = Math.max(maxAbw, Math.abs(t.score - sim[bi].score)); }
    }
    fehlt += fe;
    dazu += frei.size;
    if (maxAbw > 0.05 || fe || frei.size) eich.push({ k, maxAbw, fe, dazu: frei.size, echt: d.echt.length, sim: sim.length });
    if (maxAbw > 0.05) nWert++;
  }
  const echtGesamt = keys.reduce((a, k) => a + (daten[k].echt?.length ?? 0), 0);
  const simGesamt = keys.reduce((a, k) => a + (daten[k].saetze[PRODUKT]?.neu.length ?? 0), 0);
  p(`Echte neue Treffer ${echtGesamt}, nachgestellte ${simGesamt}; im Nachstellen fehlend (echter Treffer ohne Gegenstueck, IoU ueber 0,5) ${fehlt}, dazugekommen ${dazu}; Bilder mit groesster Wertabweichung ueber 0,05: ${nWert}; Bilder mit Abweichung irgendeiner Art: ${eich.length} von ${keys.length}.`);
  p('');
  if (eich.length) {
    p('| Bild | echte neue | nachgestellte | groesste Abweichung im Wert | fehlt | kommt dazu |');
    p('|---|---|---|---|---|---|');
    for (const x of eich) p(`| ${x.k} | ${x.echt} | ${x.sim} | ${dez(x.maxAbw, 3)} | ${x.fe} | ${x.dazu} |`);
    p('');
  }

  // ---- a ----
  p('## a Reihe A: Deckung der Sohlen');
  p('');
  p(`Sohlen gesamt ${sohlenListe.length}. Erster Durchgang allein: unter 90 Prozent bei 0,10: ${b10.filter((v) => v < 90).length}, bei 0,25: ${b25.filter((v) => v < 90).length}.`);
  p('');
  p('| Parametersatz (seitlich / hoch) | Sohlen unter 90 % bei 0,10 | Sohlen unter 90 % bei 0,25 | mittlere Deckung bei 0,10 | mittlere Deckung bei 0,25 |');
  p('|---|---|---|---|---|');
  const mw = (l) => l.reduce((a, v) => a + v, 0) / l.length;
  const kennzahl = {};
  for (const name of namen) {
    const t10 = tab(name, 0.1);
    const t25 = tab(name, 0.25);
    kennzahl[name] = { u10: t10.filter((v) => v < 90).length, u25: t25.filter((v) => v < 90).length };
    p(`| ${name}${name === PRODUKT ? ' (Produkt)' : ''} | ${kennzahl[name].u10} | ${kennzahl[name].u25} | ${dez(mw(t10), 1)} | ${dez(mw(t25), 1)} |`);
  }
  p('');
  const offen = sohlenListe.map((s, i) => ({ ...s, i })).filter((s) => b10[s.i] < 90 || b25[s.i] < 90 || namen.some((n) => tab(n, 0.1)[s.i] < 100 || tab(n, 0.25)[s.i] < 100));
  for (const schwelle of [0.1, 0.25]) {
    p(`Deckung je Sohle in Prozent bei Schwelle ${dez(schwelle)} (Spalten: erster Durchgang allein, dann die Parametersaetze; nur Sohlen, die nicht in jedem Satz 100 haben):`);
    p('');
    p(`| Fassung | Sohle | allein | ${namen.join(' | ')} |`);
    p(`|---|---|---|${namen.map(() => '---').join('|')}|`);
    const bs = schwelle === 0.1 ? b10 : b25;
    const spalten = namen.map((n) => tab(n, schwelle));
    for (const s of offen) p(`| ${s.k.replace('reihe-a/', '')} | ${s.seite} | ${dez(bs[s.i], 0)} | ${spalten.map((c) => dez(c[s.i], 0)).join(' | ')} |`);
    p('');
  }

  // ---- b ----
  p('## b Wert des besten neuen Treffers je bisher offener Sohle');
  p('');
  p('Offen heisst: erster Durchgang deckt die Sohle bei 0,10 zu weniger als 90 Prozent. Der beste neue Treffer ist der mit dem hoechsten Wert unter denen, die mindestens die Haelfte der Sohlenflaeche decken. Strich: keiner.');
  p('');
  const offen10 = sohlenListe.map((s, i) => ({ ...s, i })).filter((s) => b10[s.i] < 90);
  p(`| Fassung | Sohle | erster Durchgang % | ${namen.join(' | ')} |`);
  p(`|---|---|---|${namen.map(() => '---').join('|')}|`);
  for (const s of offen10) {
    const werte = namen.map((n) => {
      const c = daten[s.k].saetze[n].neu.filter((t) => schnitt(s.rect, t.box) / (s.rect[2] * s.rect[3]) >= 0.5).map((t) => t.score);
      return c.length ? dez(Math.max(...c), 3) : '-';
    });
    p(`| ${s.k.replace('reihe-a/', '')} | ${s.seite} | ${dez(b10[s.i], 0)} | ${werte.join(' | ')} |`);
  }
  p('');

  // ---- c ----
  p('## c Testbilder und Reihe A nach Gruppe: neue Treffer und zusaetzlich gedeckte feet-Flaeche');
  p('');
  p('Zusaetzliche feet-Flaeche = Vereinigung der feet-Kaestchen (erster Durchgang plus neue) minus Vereinigung der feet-Kaestchen des ersten Durchgangs, in Prozent der Bildflaeche; Summe und Median ueber die Bilder der Gruppe. Viel neue Flaeche in Gruppen ohne sichtbare Fuesse spricht fuer Fehltreffer.');
  p('');
  p('| Gruppe | Bilder | Parametersatz | neue Treffer | davon ab 0,25 | Median Wert | Flaeche Summe (Punkte) | Flaeche Median je Bild (Punkte) |');
  p('|---|---|---|---|---|---|---|---|');
  const gruppen = ['Soll feet sichtbar', 'Soll feet bedeckt', 'Eintrag ohne feet', 'sfw', 'Reihe A'];
  const kosten = {};
  const flaecheNurFehl = {};
  for (const g of gruppen) {
    const ks = keys.filter((k) => gruppeVon(k, daten[k]) === g);
    if (!ks.length) continue;
    for (const name of namen) {
      const werte = [];
      const flaechen = [];
      for (const k of ks) {
        const d = daten[k];
        const neu = d.saetze[name].neu;
        werte.push(...neu.map((t) => t.score));
        const a = vereinigungsFlaeche(d.erster.map((t) => t.box));
        const bf = vereinigungsFlaeche([...d.erster, ...neu].map((t) => t.box));
        flaechen.push((100 * (bf - a)) / (d.breite * d.hoehe));
      }
      const summe = flaechen.reduce((x, y) => x + y, 0);
      if (g === 'sfw' || g === 'Soll feet bedeckt' || g === 'Eintrag ohne feet') flaecheNurFehl[name] = (flaecheNurFehl[name] ?? 0) + summe;
      p(`| ${g} | ${ks.length} | ${name}${name === PRODUKT ? ' (Produkt)' : ''} | ${werte.length} | ${werte.filter((v) => v >= 0.25).length} | ${dez(median(werte), 3)} | ${dez(summe, 2)} | ${dez(median(flaechen), 3)} |`);
    }
  }
  p('');

  // ---- d ----
  p('## d Kosten: Zahl der Ausschnitte und mittlerer Zoom');
  p('');
  p('Zoom = laengste Seite des Bildes durch laengste Seite des Ausschnitts (Faktor, um den das Modell die Sohle groesser sieht als im ersten Durchgang). Je Bild laeuft ein Modelllauf fuer den ersten Durchgang plus die Ausschnitte.');
  p('');
  p('| Parametersatz | Ausschnitte gesamt | je Bild mit Fuss (Mittel) | mittlerer Zoom | Bilder mit 3 Ausschnitten |');
  p('|---|---|---|---|---|');
  for (const name of namen) {
    let n = 0;
    let zoomSumme = 0;
    let drei = 0;
    let mitFuss = 0;
    for (const k of keys) {
      const d = daten[k];
      const bs = d.saetze[name].ausschnitte;
      n += bs.length;
      if (bs.length) mitFuss++;
      if (bs.length >= 3) drei++;
      for (const x of bs) zoomSumme += Math.max(d.breite, d.hoehe) / Math.max(x[2], x[3]);
    }
    kosten[name] = { n, zoom: n ? zoomSumme / n : 0 };
    p(`| ${name}${name === PRODUKT ? ' (Produkt)' : ''} | ${n} | ${dez(n / Math.max(1, mitFuss), 2)} | ${dez(kosten[name].zoom, 2)} | ${drei} |`);
  }
  p('');

  // ---- e ----
  const rang = namen.map((n) => ({ n, ...kennzahl[n], fl: flaecheNurFehl[n] ?? 0, k: kosten[n].n })).sort((a, b) => a.u25 + a.u10 - (b.u25 + b.u10) || a.fl - b.fl || a.k - b.k);
  p('## e Lesehilfe');
  p('');
  p(`Sortiert nach (Sohlen unter 90 Prozent bei 0,25 plus bei 0,10), dann zusaetzliche feet-Flaeche in den Gruppen sfw, bedeckt und ohne feet, dann Zahl der Ausschnitte: die ersten drei sind ${rang.slice(0, 3).map((r) => `${r.n} (unter 90: ${r.u10} und ${r.u25}, Fremdflaeche ${dez(r.fl, 1)} Punkte, ${r.k} Ausschnitte)`).join('; ')}. Produktsatz ${PRODUKT}: unter 90: ${kennzahl[PRODUKT]?.u10} und ${kennzahl[PRODUKT]?.u25}, Fremdflaeche ${dez(flaecheNurFehl[PRODUKT] ?? 0, 1)} Punkte, ${kosten[PRODUKT]?.n} Ausschnitte. Nur eine Lesehilfe, die Entscheidung liegt bei der Leitung.`);
  p('');
  return out.join('\n');
}

if (typeof args.auswerten === 'string') {
  // nur die Tabellen neu schreiben: --auswerten <rohdaten.json> --md <datei>
  const roh = JSON.parse(await readFile(args.auswerten, 'utf8'));
  await writeFile(path.resolve(args.md), auswerten(roh.bilder));
  process.exit(0);
}
haupt().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
