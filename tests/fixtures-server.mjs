// Statischer Testserver fuer tests/fixtures (nur node:http und sharp, keine weitere Abhaengigkeit).
// Routen:
//   /<name>.html                 Seiten aus tests/fixtures/
//   /testbild/sfw/<name>         Testbilder aus ../05 Testbilder/sfw (nie im Repo), /testbild/nsfw/<name> entsprechend
//   /api/testbilder?satz=sfw     Namensliste des Satzes (JSON)
//   /synthetisch/<n>.png         Farbverlauf 640 x 480, zur Laufzeit erzeugt (n aendert die Farbe)
//   /soll-zonen.json             Soll-Zonen aus ../05 Testbilder/
//   /umleiten?ziel=<adresse>     302-Weiterleitung auf <adresse> (nur http://127.0.0.1 und http://localhost; Netzgrenze-Tests)
//   /ablage/<name>               POST legt den Inhalt im Speicher ab (Videos der Zonen-Tests), GET liefert ihn (mit Range) aus; beide Ursprunge teilen den Speicher
//   /bewegt/<name>.<endung>      bewegte und stille Bilder, zur Laufzeit aus Farbflaechen gebaut (gif1, gif2, gif3, gif2b, gifhd, giflang, gifgross, treffer, apng, png1, webpanim, webp1, svggif);
//                                 Bild 1 hat oben links eine gruene Marke (40 mal 40), jedes weitere Bild eine rote; ?langsam=<ms> schickt erst 2 kB, den Rest nach der Pause
//   ?immer403=1                  jede Antwort 403; ?nurReferer=1: 403 ohne Referer von 127.0.0.1 oder localhost (Hotlink-Schutz)
// Zweiter Ursprung: derselbe Server auf einem zweiten Port (fremde Bilder). Bilder mit ?cors=1 bekommen CORS-Kopfzeilen, ohne nicht.
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(hier, 'fixtures');
const testbilder = path.resolve(hier, '../../05 Testbilder');
export const STANDARD_PORT = 47173;
export const STANDARD_PORT_FREMD = 47175;

// Ablage fuer Dateien, die ein Test zur Laufzeit hochlaedt (zum Beispiel die aufgenommenen Videos, damit sie auch vom zweiten Ursprung kommen koennen).
const ablage = new Map();

const ENDUNGEN = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const TYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

async function leseSatz(satz) {
  try {
    const eintraege = await readdir(path.join(testbilder, satz), { withFileTypes: true });
    return eintraege
      .filter((e) => e.isFile() && !e.name.startsWith('.') && ENDUNGEN.has(path.extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
  } catch {
    return [];
  }
}

const synthetisch = new Map();
async function synthetischesBild(n) {
  if (synthetisch.has(n)) return synthetisch.get(n);
  const { default: sharp } = await import('sharp');
  const breite = 640;
  const hoehe = 480;
  const px = Buffer.alloc(breite * hoehe * 3);
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = (y * breite + x) * 3;
      px[i] = (x * 255) / breite;
      px[i + 1] = (y * 255) / hoehe;
      px[i + 2] = (n * 37) % 256;
    }
  }
  const png = await sharp(px, { raw: { width: breite, height: hoehe, channels: 3 } }).png().toBuffer();
  synthetisch.set(n, png);
  return png;
}

// ---------- Bewegte Bilder (Runde 6, O3): Farbflaechen, zur Laufzeit gebaut, nie als Datei im Repo ----------
// Bild 1 traegt oben links eine GRUENE Marke (40 mal 40), jedes weitere Bild eine ROTE; Bildzeit 200 ms, Endlosschleife.
// foto: Bild 1 ist das Treffer-Testbild IMG_0260.jpg (Satz nsfw, nie im Repo), Bild 2 eine Farbflaeche.
const BEWEGT_BILDER = {
  gif1: { endung: 'gif', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }] },
  gif2: { endung: 'gif', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }, { blau: 220, marke: 'rot' }] },
  gif3: { endung: 'gif', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }, { blau: 220, marke: 'rot' }, { blau: 40, marke: 'rot' }] },
  gif2b: { endung: 'gif', b: 400, h: 300, bilder: [{ blau: 150, marke: 'gruen' }, { blau: 230, marke: 'rot' }] },
  gifhd: { endung: 'gif', b: 1280, h: 720, bilder: [{ blau: 100, marke: 'gruen' }, { blau: 220, marke: 'rot' }] },
  gifgross: { endung: 'gif', b: 3500, h: 2625, m: 600, bilder: [{ rauschen: 1, marke: 'gruen' }, { rauschen: 2, marke: 'rot' }] }, // ueber 12 MB (Rauschen), Marke 600 Bildpunkte
  giflang: { endung: 'gif', b: 480, h: 360, bilder: [{ rauschen: 1, marke: 'gruen' }, { rauschen: 2, marke: 'rot' }] },
  treffer: { endung: 'gif', b: 640, h: 480, bilder: [{ foto: 'IMG_0260.jpg', marke: 'gruen' }, { blau: 220, marke: 'rot' }] },
  apng: { endung: 'png', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }, { blau: 220, marke: 'rot' }] },
  png1: { endung: 'png', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }] },
  webpanim: { endung: 'webp', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }, { blau: 220, marke: 'rot' }] },
  webp1: { endung: 'webp', b: 200, h: 150, bilder: [{ blau: 100, marke: 'gruen' }] },
};
const BEWEGT_TYPEN = { gif: 'image/gif', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
const bewegtZwischen = new Map();

async function bewegtRohBild(spec, bild) {
  const { b, h } = spec;
  let px;
  if (bild.foto) {
    const { default: sharp } = await import('sharp');
    px = await sharp(path.join(testbilder, 'nsfw', bild.foto)).rotate().resize(b, h, { fit: 'cover' }).removeAlpha().raw().toBuffer();
  } else {
    px = Buffer.alloc(b * h * 3);
    let z = (bild.rauschen ?? 0) * 7919 + 1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < b; x++) {
        const i = (y * b + x) * 3;
        if (bild.rauschen) {
          z = (Math.imul(z, 1103515245) + 12345) >>> 0;
          px[i] = (z >>> 16) & 255;
          px[i + 1] = (z >>> 8) & 255;
          px[i + 2] = (z >>> 24) & 255;
        } else {
          px[i] = (x * 255) / b;
          px[i + 1] = (y * 255) / h;
          px[i + 2] = bild.blau;
        }
      }
    }
  }
  const m = spec.m ?? 40;
  for (let y = 0; y < m; y++) {
    for (let x = 0; x < m; x++) {
      const i = (y * b + x) * 3;
      px[i] = bild.marke === 'rot' ? 255 : 0;
      px[i + 1] = bild.marke === 'rot' ? 0 : 255;
      px[i + 2] = 0;
    }
  }
  return px;
}

function crcPng(teile) {
  return zlib.crc32(Buffer.concat(teile));
}
function pngStueck(typ, daten) {
  const kopf = Buffer.alloc(8);
  kopf.writeUInt32BE(daten.length, 0);
  kopf.write(typ, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crcPng([kopf.subarray(4), daten]) >>> 0, 0);
  return Buffer.concat([kopf, daten, crc]);
}
// Zerlegt eine PNG-Datei in ihre Stuecke (Typ, Daten).
function pngStuecke(png) {
  const aus = [];
  let o = 8;
  while (o + 8 <= png.length) {
    const laenge = png.readUInt32BE(o);
    aus.push({ typ: png.toString('latin1', o + 4, o + 8), daten: png.subarray(o + 8, o + 8 + laenge) });
    o += 12 + laenge;
  }
  return aus;
}

async function bewegtBauen(name) {
  const spec = BEWEGT_BILDER[name];
  const { default: sharp } = await import('sharp');
  const roh = [];
  for (const bild of spec.bilder) roh.push(await bewegtRohBild(spec, bild));
  const n = roh.length;
  const eingang = { raw: { width: spec.b, height: spec.h * n, channels: 3, pageHeight: spec.h } };
  const alle = Buffer.concat(roh);
  const delay = Array(n).fill(200);
  if (spec.endung === 'gif') return sharp(alle, eingang).gif({ delay, loop: 0 }).toBuffer();
  if (spec.endung === 'webp') return sharp(alle, eingang).webp({ delay, loop: 0, lossless: true }).toBuffer();
  // PNG: ein Bild ist ein gewoehnliches PNG, mehrere werden zu einem APNG zusammengesetzt (acTL, fcTL, IDAT, fcTL, fdAT, ..., IEND).
  const pngs = [];
  for (const px of roh) pngs.push(await sharp(px, { raw: { width: spec.b, height: spec.h, channels: 3 } }).png({ compressionLevel: 6, adaptiveFiltering: false }).toBuffer());
  if (n === 1) return pngs[0];
  const stuecke = pngs.map(pngStuecke);
  const ihdr = stuecke[0].find((s) => s.typ === 'IHDR').daten;
  const acTL = Buffer.alloc(8);
  acTL.writeUInt32BE(n, 0);
  acTL.writeUInt32BE(0, 4);
  const teile = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngStueck('IHDR', ihdr), pngStueck('acTL', acTL)];
  let folge = 0;
  stuecke.forEach((liste, k) => {
    const fcTL = Buffer.alloc(26);
    fcTL.writeUInt32BE(folge++, 0);
    fcTL.writeUInt32BE(spec.b, 4);
    fcTL.writeUInt32BE(spec.h, 8);
    fcTL.writeUInt32BE(0, 12);
    fcTL.writeUInt32BE(0, 16);
    fcTL.writeUInt16BE(200, 20);
    fcTL.writeUInt16BE(1000, 22);
    fcTL.writeUInt8(0, 24);
    fcTL.writeUInt8(0, 25);
    teile.push(pngStueck('fcTL', fcTL));
    for (const s of liste.filter((x) => x.typ === 'IDAT')) {
      if (k === 0) teile.push(pngStueck('IDAT', s.daten));
      else teile.push(pngStueck('fdAT', Buffer.concat([Buffer.from([folge >>> 24, (folge >>> 16) & 255, (folge >>> 8) & 255, folge & 255]), s.daten])));
      if (k > 0) folge++;
    }
  });
  teile.push(pngStueck('IEND', Buffer.alloc(0)));
  return Buffer.concat(teile);
}

async function bewegtBild(name, endung) {
  const schluessel = `${name}.${endung}`;
  if (bewegtZwischen.has(schluessel)) return bewegtZwischen.get(schluessel);
  let koerper;
  if (name === 'svggif' && endung === 'svg') {
    const gif = await bewegtBild('gif2', 'gif');
    koerper = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="150"><image width="200" height="150" xlink:href="data:image/gif;base64,${gif.toString('base64')}"/></svg>`,
    );
  } else {
    if (!BEWEGT_BILDER[name] || BEWEGT_BILDER[name].endung !== endung) throw new Error('unbekanntes bewegtes Bild');
    koerper = await bewegtBauen(name);
  }
  bewegtZwischen.set(schluessel, koerper);
  return koerper;
}

function sende(res, status, typ, inhalt, zusatz = {}) {
  res.writeHead(status, { 'Content-Type': typ, 'Cache-Control': 'no-store', ...zusatz });
  res.end(inhalt);
}

export function starteFixtureServer(port = STANDARD_PORT) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pfad = decodeURIComponent(url.pathname);
      const cors = url.searchParams.get('cors') === '1' ? { 'Access-Control-Allow-Origin': '*' } : {};
      // Fehlerpfade (Entscheidung 21): ?immer403=1 verweigert jeden Abruf; ?nurReferer=1 verweigert Abrufe ohne Referer
      // von einer lokalen Seite (Hotlink-Schutz). Die Seite selbst schickt einen Referer, der Erkenner erst nach der Referer-Regel.
      if (url.searchParams.get('immer403') === '1') return sende(res, 403, 'text/plain', 'verweigert');
      if (url.searchParams.get('nurReferer') === '1') {
        const referer = String(req.headers.referer ?? '');
        if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(referer)) return sende(res, 403, 'text/plain', 'verweigert: Referer fehlt');
      }
      const abl = /^\/ablage\/([\w.-]+)$/.exec(pfad);
      if (abl) {
        if (req.method === 'POST') {
          const teile = [];
          for await (const t of req) teile.push(t);
          ablage.set(abl[1], { daten: Buffer.concat(teile), typ: String(req.headers['content-type'] ?? 'application/octet-stream') });
          return sende(res, 204, 'text/plain', '', cors);
        }
        const datei = ablage.get(abl[1]);
        if (!datei) throw new Error('nichts abgelegt');
        const bereich = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
        if (bereich) {
          const von = bereich[1] === '' ? 0 : Number(bereich[1]);
          const bis = bereich[2] === '' ? datei.daten.length - 1 : Math.min(Number(bereich[2]), datei.daten.length - 1);
          return sende(res, 206, datei.typ, datei.daten.subarray(von, bis + 1), {
            'Content-Range': `bytes ${von}-${bis}/${datei.daten.length}`,
            'Accept-Ranges': 'bytes',
            ...cors,
          });
        }
        return sende(res, 200, datei.typ, datei.daten, { 'Accept-Ranges': 'bytes', ...cors });
      }
      if (pfad === '/umleiten') {
        const ziel = url.searchParams.get('ziel') ?? '';
        if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(ziel)) return sende(res, 400, 'text/plain', 'ziel nicht erlaubt');
        res.writeHead(302, { Location: ziel, 'Cache-Control': 'no-store', ...cors });
        return res.end();
      }
      if (pfad === '/api/testbilder') {
        const satz = url.searchParams.get('satz') === 'nsfw' ? 'nsfw' : 'sfw';
        return sende(res, 200, TYPEN['.json'], JSON.stringify({ satz, bilder: await leseSatz(satz) }), cors);
      }
      if (pfad === '/soll-zonen.json') {
        return sende(res, 200, TYPEN['.json'], await readFile(path.join(testbilder, 'soll-zonen.json')), cors);
      }
      const bewegt = /^\/bewegt\/([a-z0-9]+)\.(gif|png|webp|svg)$/.exec(pfad);
      if (bewegt) {
        const koerper = await bewegtBild(bewegt[1], bewegt[2]);
        const typ = BEWEGT_TYPEN[bewegt[2]];
        const langsam = Math.min(10_000, Math.max(0, Number(url.searchParams.get('langsam') ?? 0) || 0));
        if (langsam === 0) return sende(res, 200, typ, koerper, cors);
        // ?langsam=<ms>: erst die ersten 2 kB (hoechstens die Haelfte), den Rest nach der Pause.
        const kopf = Math.min(2048, koerper.length >> 1);
        res.writeHead(200, { 'Content-Type': typ, 'Cache-Control': 'no-store', 'Content-Length': koerper.length, ...cors });
        res.write(koerper.subarray(0, kopf));
        setTimeout(() => res.end(koerper.subarray(kopf)), langsam);
        return;
      }
      const synth = /^\/synthetisch\/(\d{1,3})\.png$/.exec(pfad);
      if (synth) return sende(res, 200, TYPEN['.png'], await synthetischesBild(Number(synth[1])), cors);
      const bild = /^\/testbild\/(sfw|nsfw)\/([^/]+)$/.exec(pfad);
      if (bild) {
        const namen = await leseSatz(bild[1]);
        if (!namen.includes(bild[2])) throw new Error('unbekanntes Testbild');
        const typ = TYPEN[path.extname(bild[2]).toLowerCase()] ?? 'application/octet-stream';
        return sende(res, 200, typ, await readFile(path.join(testbilder, bild[1], bild[2])), cors);
      }
      const datei = path.join(fixtures, path.normalize(pfad === '/' ? '/hello.html' : pfad));
      if (!datei.startsWith(fixtures)) throw new Error('ausserhalb');
      const typ = TYPEN[path.extname(datei).toLowerCase()] ?? 'application/octet-stream';
      return sende(res, 200, typ, await readFile(datei), cors);
    } catch {
      res.writeHead(404);
      res.end('nicht gefunden');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

// Direktaufruf (Playwright webServer, Handtests): Hauptserver und zweiten Ursprung dauerhaft laufen lassen.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.VEIL_FIXTURE_PORT ?? STANDARD_PORT);
  const portFremd = Number(process.env.VEIL_FIXTURE_PORT_FREMD ?? STANDARD_PORT_FREMD);
  await starteFixtureServer(port);
  await starteFixtureServer(portFremd);
  console.log(`Fixture-Server auf Port ${port} (zweiter Ursprung ${portFremd})`);
}
