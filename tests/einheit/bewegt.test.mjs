// Einheitstest: Erkennung bewegter Bilder aus den Bytes (src/erkenner/bewegt.ts). Testbytes baut der Test selbst.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pruefeBewegt, istBewegt } from '../../src/erkenner/bewegt.ts';

const u8 = (...teile) => Uint8Array.from(teile.flat());
const txt = (s) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n) => be32(n).reverse();

// ---------- GIF ----------
const unterbloecke = (...laengen) => [...laengen.flatMap((l) => [l, ...new Array(l).fill(7)]), 0];
const gifKopf = (globalTabelle = true) => [...txt('GIF89a'), 2, 0, 2, 0, globalTabelle ? 0x80 : 0, 0, 0, ...(globalTabelle ? new Array(6).fill(1) : [])];
const gifBild = (lokal = false) => [0x2c, 0, 0, 0, 0, 2, 0, 2, 0, lokal ? 0x80 : 0, ...(lokal ? new Array(6).fill(2) : []), 2, ...unterbloecke(5, 3)];
const steuer = [0x21, 0xf9, 4, 0, 10, 0, 0, 0];
const kommentar = [0x21, 0xfe, ...unterbloecke(4)];
const netscape = [0x21, 0xff, 11, ...txt('NETSCAPE2.0'), 3, 1, 0, 0, 0];

test('GIF mit einem Bild ist still', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(), gifBild(), 0x3b)), 'still');
});
test('GIF mit zwei Bildern ist bewegt', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(), steuer, gifBild(), steuer, gifBild(), 0x3b)), 'bewegt');
});
test('GIF mit drei Bildern und Schleifen-Erweiterung ist bewegt', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(), netscape, steuer, gifBild(), steuer, gifBild(), steuer, gifBild(), 0x3b)), 'bewegt');
});
test('GIF mit lokaler Farbtabelle und Erweiterungen dazwischen', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(false), kommentar, steuer, gifBild(true), 0x3b)), 'still');
  assert.equal(pruefeBewegt(u8(gifKopf(false), kommentar, steuer, gifBild(true), kommentar, steuer, gifBild(true), 0x3b)), 'bewegt');
});
test('GIF abgeschnitten ist unklar', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(), gifBild())), 'unklar'); // nach dem ersten Bild ohne Ende
  const ganz = u8(gifKopf(), gifBild(), 0x3b);
  const mitten = ganz.subarray(0, gifKopf().length + 10 + 1 + 1 + 3); // mitten im LZW-Block
  assert.equal(pruefeBewegt(mitten), 'unklar');
  assert.equal(pruefeBewegt(u8(gifKopf(), steuer.slice(0, 4))), 'unklar');
});
test('GIF mit Muell statt Blockzeichen ist unklar', () => {
  assert.equal(pruefeBewegt(u8(gifKopf(), gifBild(), 0x55, 0x55, 0x3b)), 'unklar');
});

// ---------- PNG ----------
const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const stueck = (typ, daten) => [...be32(daten.length), ...txt(typ), ...daten, 1, 2, 3, 4];
const ihdr = stueck('IHDR', [0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
const actl = (n) => stueck('acTL', [...be32(n), ...be32(0)]);
const idat = stueck('IDAT', [1, 2, 3, 4, 5]);
const iend = stueck('IEND', []);

test('PNG ohne acTL ist still', () => {
  assert.equal(pruefeBewegt(u8(sig, ihdr, idat, iend)), 'still');
});
test('PNG mit acTL (3 Bilder) vor IDAT ist bewegt', () => {
  assert.equal(pruefeBewegt(u8(sig, ihdr, actl(3), idat, iend)), 'bewegt');
});
test('PNG mit acTL mit einem Bild ist still', () => {
  assert.equal(pruefeBewegt(u8(sig, ihdr, actl(1), idat, iend)), 'still');
});
test('PNG mit acTL erst nach IDAT ist still', () => {
  assert.equal(pruefeBewegt(u8(sig, ihdr, idat, actl(3), iend)), 'still');
});
test('PNG abgeschnitten vor IDAT ist unklar', () => {
  assert.equal(pruefeBewegt(u8(sig, ihdr)), 'unklar');
  assert.equal(pruefeBewegt(u8(sig, ihdr.slice(0, 15))), 'unklar');
  assert.equal(pruefeBewegt(u8(sig, ihdr, actl(3)).subarray(0, sig.length + ihdr.length + 12)), 'unklar');
});

// ---------- WebP ----------
const riff = (...stuecke) => {
  const inhalt = [...txt('WEBP'), ...stuecke.flat()];
  return u8(txt('RIFF'), le32(inhalt.length), inhalt);
};
const vp8x = (flags) => [...txt('VP8X'), ...le32(10), flags, 0, 0, 0, 1, 0, 0, 1, 0, 0];

test('WebP VP8 und VP8L sind still', () => {
  assert.equal(pruefeBewegt(riff(txt('VP8 '), le32(6), [1, 2, 3, 4, 5, 6])), 'still');
  assert.equal(pruefeBewegt(riff(txt('VP8L'), le32(6), [0x2f, 2, 3, 4, 5, 6])), 'still');
});
test('WebP VP8X ohne und mit Animations-Bit', () => {
  assert.equal(pruefeBewegt(riff(vp8x(0x10))), 'still');
  assert.equal(pruefeBewegt(riff(vp8x(0x12))), 'bewegt');
  assert.equal(pruefeBewegt(riff(vp8x(0x02))), 'bewegt');
});
test('WebP abgeschnitten ist unklar', () => {
  assert.equal(pruefeBewegt(riff(vp8x(0x12)).subarray(0, 18)), 'unklar');
  assert.equal(pruefeBewegt(riff(vp8x(0x12)).subarray(0, 20)), 'unklar');
  assert.equal(pruefeBewegt(riff(vp8x(0x12)).subarray(0, 21)), 'bewegt');
});
test('RIFF ohne WEBP (zum Beispiel WAV) ist still', () => {
  assert.equal(pruefeBewegt(u8(txt('RIFF'), le32(20), txt('WAVE'), new Array(20).fill(0))), 'still');
});

// ---------- AVIF ----------
const ftyp = (haupt, vertraeglich = []) => {
  const koerper = [...txt(haupt), 0, 0, 0, 0, ...vertraeglich.flatMap(txt)];
  return u8(be32(8 + koerper.length), txt('ftyp'), koerper);
};

test('AVIF mit avif ist still', () => {
  assert.equal(pruefeBewegt(ftyp('avif', ['avif', 'mif1', 'miaf'])), 'still');
  assert.equal(pruefeBewegt(ftyp('heic', ['mif1'])), 'still');
});
test('AVIF mit avis als Hauptmarke ist bewegt', () => {
  assert.equal(pruefeBewegt(ftyp('avis', ['avif'])), 'bewegt');
  assert.equal(pruefeBewegt(ftyp('msf1', [])), 'bewegt');
});
test('AVIF mit avis nur unter den vertraeglichen Marken ist bewegt', () => {
  assert.equal(pruefeBewegt(ftyp('avif', ['mif1', 'avis', 'miaf'])), 'bewegt');
});
test('AVIF abgeschnitten ist unklar', () => {
  const ganz = ftyp('avif', ['mif1', 'miaf', 'avif']);
  assert.equal(pruefeBewegt(ganz.subarray(0, 14)), 'unklar');
  assert.equal(pruefeBewegt(ganz.subarray(0, 20)), 'unklar');
  assert.equal(pruefeBewegt(u8(be32(24), txt('ftyp'), txt('avif'))), 'unklar');
});

// ---------- Anderes ----------
test('JPEG, BMP, ICO, SVG, unbekannt und leer sind still', () => {
  assert.equal(pruefeBewegt(u8([0xff, 0xd8, 0xff, 0xe0], new Array(40).fill(3))), 'still');
  assert.equal(pruefeBewegt(u8(txt('BM'), new Array(60).fill(0))), 'still');
  assert.equal(pruefeBewegt(u8([0, 0, 1, 0, 1, 0], new Array(30).fill(0))), 'still');
  assert.equal(pruefeBewegt(u8(txt('<svg xmlns="http://www.w3.org/2000/svg"/>'))), 'still');
  assert.equal(pruefeBewegt(new Uint8Array(0)), 'still');
  assert.equal(pruefeBewegt(u8(1, 2, 3)), 'still');
});
test('kurze Bytes: unklar nur, wenn eine Signatur beginnt', () => {
  assert.equal(pruefeBewegt(u8(txt('GIF'))), 'unklar');
  assert.equal(pruefeBewegt(u8(sig.slice(0, 5))), 'unklar');
  assert.equal(pruefeBewegt(u8(txt('RIFF'))), 'unklar');
  assert.equal(pruefeBewegt(u8(0, 0, 0, 8, ...txt('ft'))), 'unklar');
});

test('istBewegt ist genau bei bewegt und unklar wahr', () => {
  const faelle = [u8(gifKopf(), gifBild(), 0x3b), u8(gifKopf(), gifBild(), gifBild(), 0x3b), u8(gifKopf(), gifBild()), new Uint8Array(0), ftyp('avis')];
  for (const f of faelle) assert.equal(istBewegt(f), pruefeBewegt(f) !== 'still');
  assert.equal(istBewegt(faelle[0]), false);
  assert.equal(istBewegt(faelle[1]), true);
  assert.equal(istBewegt(faelle[2]), true);
});

test('Zufallsbytes: wirft nie und endet immer', () => {
  let z = 12345;
  const zufall = () => ((z = (Math.imul(z, 1103515245) + 12345) >>> 0) >>> 16) & 255;
  const anfaenge = [[], txt('GIF89a'), sig, txt('RIFF'), [0, 0, 0, 24, ...txt('ftyp')], [0xff, 0xff, 0xff, 0xff, ...txt('ftyp')], [0, 0, 0, 1, ...txt('ftyp')]];
  for (let i = 0; i < 1000; i++) {
    const n = zufall() * 4 % 700;
    const b = u8(anfaenge[i % anfaenge.length], Array.from({ length: n }, zufall));
    const u = pruefeBewegt(b);
    assert.ok(['bewegt', 'still', 'unklar'].includes(u));
  }
  // Riesige Laengenangaben
  assert.equal(pruefeBewegt(u8(sig, [0xff, 0xff, 0xff, 0xff], txt('abcd'), new Array(20).fill(0))), 'unklar');
  assert.equal(pruefeBewegt(u8(txt('GIF89a'), new Array(7).fill(0), [0x21, 0xf9, 0xff], new Array(20).fill(1))), 'unklar');
});

// ---------- SVG mit eingebetteten Rasterbildern (O3-SVG) ----------
const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const svgMit = (href, extra = '') => u8(txt(`<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">${extra}<image href="${href}" width="4" height="4"/></svg>`));
const gifStill = u8(gifKopf(), gifBild(), 0x3b);
const gifBewegt = u8(gifKopf(), steuer, gifBild(), steuer, gifBild(), 0x3b);
const pngStill = u8(sig, ihdr, idat, iend);
const apng = u8(sig, ihdr, actl(3), idat, iend);

test('SVG mit bewegtem GIF (base64) ist bewegt, mit stillem GIF still', () => {
  assert.equal(pruefeBewegt(svgMit(`data:image/gif;base64,${b64(gifBewegt)}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:image/gif;base64,${b64(gifStill)}`)), 'still');
  assert.equal(pruefeBewegt(svgMit(`data:image/png;base64,${b64(apng)}`)), 'bewegt');
});
test('SVG mit stillem PNG und Animation ist bewegt, ohne Animation still', () => {
  const href = `data:image/png;base64,${b64(pngStill)}`;
  assert.equal(pruefeBewegt(svgMit(href, '<animate attributeName="opacity" from="0" to="1" dur="1s"/>')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(href, '<set attributeName="x" to="1"/>')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(href, '<style>@keyframes a{}</style>')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(href)), 'still');
});
test('SVG mit kaputtem base64 oder fehlendem Komma ist bewegt', () => {
  assert.equal(pruefeBewegt(svgMit('data:image/gif;base64,@@@@!!!!')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit('data:image/gif;base64,R0lGOD')), 'bewegt'); // abgeschnittenes GIF ist unklar
  assert.equal(pruefeBewegt(svgMit('data:image/gif;base64')), 'bewegt');
});
test('SVG mit prozentkodiertem Rasterbild', () => {
  const pro = [...gifBewegt].map((x) => '%' + x.toString(16).padStart(2, '0')).join('');
  assert.equal(pruefeBewegt(svgMit(`data:image/gif,${pro}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit('data:image/gif,%zz')), 'bewegt');
});
test('verschachteltes SVG mit bewegtem GIF ist bewegt, mit stillem GIF still, zu tief bewegt', () => {
  const innen = svgMit(`data:image/gif;base64,${b64(gifBewegt)}`);
  assert.equal(pruefeBewegt(svgMit(`data:image/svg+xml;base64,${b64(innen)}`)), 'bewegt');
  const innenStill = svgMit(`data:image/gif;base64,${b64(gifStill)}`);
  assert.equal(pruefeBewegt(svgMit(`data:image/svg+xml;base64,${b64(innenStill)}`)), 'still');
  let tief = innenStill;
  for (let i = 0; i < 4; i++) tief = svgMit(`data:image/svg+xml;base64,${b64(tief)}`);
  assert.equal(pruefeBewegt(tief), 'bewegt');
  const pro = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/gif;base64,' + b64(gifBewegt) + '"/></svg>');
  assert.equal(pruefeBewegt(svgMit(`data:image/svg+xml,${pro}`)), 'bewegt');
});
test('reines Vektor-SVG mit Animation ist still, auch mit Leerraum, BOM, XML-Kopf und Kommentar', () => {
  const vek = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"><animate attributeName="x" to="1" dur="1s"/></rect></svg>';
  assert.equal(pruefeBewegt(u8(txt(vek))), 'still');
  const kopf = `<?xml version="1.0"?>\n<!-- Kommentar -->\n`;
  const gif = `data:image/gif;base64,${b64(gifBewegt)}`;
  const mit = `${kopf}<SVG xmlns="http://www.w3.org/2000/svg"><image href="${gif}"/></SVG>`;
  assert.equal(pruefeBewegt(u8(txt(mit))), 'bewegt');
  assert.equal(pruefeBewegt(u8([0xef, 0xbb, 0xbf], txt('  \n' + mit))), 'bewegt');
});
test('SVG mit langem Kommentar vor der Wurzel und bewegtem GIF ist bewegt', () => {
  const gif = `data:image/gif;base64,${b64(gifBewegt)}`;
  const kommentar = `<!-- ${'x'.repeat(10000)} -->`;
  assert.equal(pruefeBewegt(u8(txt(`${kommentar}<svg xmlns="http://www.w3.org/2000/svg"><image href="${gif}"/></svg>`))), 'bewegt');
  assert.equal(pruefeBewegt(u8(txt(`<html><img src="${gif}"></html>`))), 'bewegt');
});
test('Adressen mit beliebigem oder fehlendem Typ werden nach den Bytes beurteilt', () => {
  const g = b64(gifBewegt);
  assert.equal(pruefeBewegt(svgMit(`data:;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:application/octet-stream;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:text/plain;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:text/plain;base64,${b64(gifStill)}`, '<animate attributeName="x"/>')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:font/woff2;base64,${b64([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])}`)), 'still');
  assert.equal(pruefeBewegt(svgMit('data:text/css,a%7Bcolor%3Ared%7D', '<animate attributeName="x"/>')), 'still');
  assert.equal(pruefeBewegt(svgMit('data:font/woff2;base64,@@@@!!!!')), 'still');
  assert.equal(pruefeBewegt(svgMit('data:;base64,@@@@!!!!')), 'bewegt');
  assert.equal(pruefeBewegt(u8(txt('<svg><desc>metadata: a, b</desc></svg>'))), 'still');
  const innen = svgMit(`data:image/gif;base64,${g}`);
  assert.equal(pruefeBewegt(svgMit(`data:text/plain;base64,${b64(innen)}`)), 'bewegt');
});
test('Tab, LF und CR in der Adresse werden gestrichen wie im Browser', () => {
  const g = b64(gifBewegt);
  assert.equal(pruefeBewegt(svgMit(`da\nta:image/gif;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data\t:image/gif;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:image/\ngif;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:image/gif;base64,${g.slice(0, 20)}\r\n${g.slice(20)}`)), 'bewegt');
  // Umbruch vor data: zaehlt als Wortgrenze, auch nach einem Wortzeichen.
  assert.equal(pruefeBewegt(svgMit(`x\ndata:image/gif;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`xdata:image/gif;base64,${g}`)), 'still');
});
test('Typ entscheidet nicht ueber das Lesen', () => {
  const g = b64(gifBewegt);
  assert.equal(pruefeBewegt(svgMit(`data:gif;base64,${g}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit(`data:image/gif;BASE64,${g}`)), 'bewegt');
  const pro = [...gifBewegt].map((x) => '%' + x.toString(16).padStart(2, '0')).join('');
  assert.equal(pruefeBewegt(svgMit(`data:;charset=x,${pro}`)), 'bewegt');
  assert.equal(pruefeBewegt(svgMit('data:gif;base64,@@@@!!!!')), 'bewegt');
  assert.equal(pruefeBewegt(svgMit('data:font/woff2;base64,@@@@!!!!')), 'still');
});
test('viele data: ohne Komma: Obergrenze und Laufzeit', () => {
  assert.equal(pruefeBewegt(u8(txt(`<svg>${'data:'.repeat(300)}</svg>`))), 'bewegt');
  assert.equal(pruefeBewegt(u8(txt(`<svg>${' data:'.repeat(200)}</svg>`))), 'still');
  const lang = u8(txt(`<svg>${' data:'.repeat(100000)},</svg>`));
  const t0 = performance.now();
  assert.equal(pruefeBewegt(lang), 'bewegt');
  console.log(`# 100000 mal data: ohne Komma: ${(performance.now() - t0).toFixed(1)} ms`);
});
test('UTF-16 ohne BOM ist unklar', () => {
  const s = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  assert.equal(pruefeBewegt(u8(...[...s].map((c) => [c.charCodeAt(0), 0]))), 'unklar');
  assert.equal(pruefeBewegt(u8(...[...s].map((c) => [0, c.charCodeAt(0)]))), 'unklar');
});
test('Text in UTF-16 ist unklar, kein SVG ist still', () => {
  assert.equal(pruefeBewegt(u8([0xff, 0xfe], ...[...'<svg xmlns="x"/>'].map((c) => [c.charCodeAt(0), 0]))), 'unklar');
  assert.equal(pruefeBewegt(u8(txt('<html><body>data:image/gif;base64,AAAA</body></html>'))), 'still');
  assert.equal(pruefeBewegt(u8(txt('hallo <svg data:image/gif;base64,AAAA'))), 'still');
});
test('mehr als 64 eingebettete Adressen sind bewegt', () => {
  const eins = `<image href="data:image/png;base64,${b64(pngStill)}"/>`;
  assert.equal(pruefeBewegt(u8(txt(`<svg>${eins.repeat(64)}</svg>`))), 'still');
  assert.equal(pruefeBewegt(u8(txt(`<svg>${eins.repeat(65)}</svg>`))), 'bewegt');
});
test('grosses SVG ohne data: bleibt billig', () => {
  const pfad = '<path d="M0 0L10 10L20 0Z" fill="#123456"/>\n';
  const gross = u8(txt(`<svg xmlns="http://www.w3.org/2000/svg">${pfad.repeat(100000)}</svg>`));
  const t0 = performance.now();
  assert.equal(pruefeBewegt(gross), 'still');
  console.log(`# SVG ohne data: ${(gross.length / 1e6).toFixed(1)} MB in ${(performance.now() - t0).toFixed(1)} ms`);
});
