// Einheitstest: reine Teile der Bewegt-Pruefung des Schleiers (src/schleier/bewegt-quelle.ts, Regel R6-O3): Art aus Daten-Adresse und Strom,
// Urteil aus der Antwort, Klassen-Hintergrund aus dem Zwischenspeicher. Testbytes baut der Test selbst.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  artAusDatenAdresse,
  bildTypRaten,
  datenBytes,
  entscheideArt,
  leseBildArt,
  markiereUnklar,
  sofortFreiAusSpeicher,
  urteilAusAntwort,
} from '../../src/schleier/bewegt-quelle.ts';

const u8 = (...teile) => Uint8Array.from(teile.flat());
const txt = (s) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const unterbloecke = (...laengen) => [...laengen.flatMap((l) => [l, ...new Array(l).fill(7)]), 0];
const gifKopf = [...txt('GIF89a'), 2, 0, 2, 0, 0x80, 0, 0, 1, 1, 1, 1, 1, 1];
const gifBild = [0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, ...unterbloecke(5, 3)];
const gifEins = u8(gifKopf, gifBild, 0x3b);
const gifZwei = u8(gifKopf, gifBild, gifBild, 0x3b);
const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const stueck = (typ, daten) => [...be32(daten.length), ...txt(typ), ...daten, 1, 2, 3, 4];
const ihdr = stueck('IHDR', [0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
const apng = u8(sig, ihdr, stueck('acTL', [...be32(3), ...be32(0)]), stueck('IDAT', [1, 2, 3]), stueck('IEND', []));
const png = u8(sig, ihdr, stueck('IDAT', [1, 2, 3]), stueck('IEND', []));
const jpeg = u8([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...txt('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

const b64 = (b) => Buffer.from(b).toString('base64');
const daten = (b, typ = 'image/gif') => `data:${typ};base64,${b64(b)}`;

// ---------- entscheideArt ----------

test('entscheideArt: still ist sofort endgueltig, unklar heisst weiterlesen, am Ende bewegt', () => {
  assert.equal(entscheideArt(jpeg.subarray(0, 20), false), 'still');
  assert.equal(entscheideArt(png.subarray(0, 45), false), 'still'); // IDAT steht schon da
  assert.equal(entscheideArt(gifEins.subarray(0, 30), false), 'weiter');
  assert.equal(entscheideArt(gifEins.subarray(0, 30), true), 'bewegt'); // abgeschnitten: im Zweifel bewegt
  assert.equal(entscheideArt(gifEins, false), 'still');
  assert.equal(entscheideArt(gifZwei, false), 'bewegt');
  assert.equal(entscheideArt(apng, false), 'bewegt');
  assert.equal(entscheideArt(new Uint8Array(0), true), 'still');
});

// ---------- Daten-Adresse ----------

test('datenBytes: Base64 und Prozent-Kodierung, Grenze und Fehler', () => {
  const r = datenBytes(daten(jpeg), 1000);
  assert.deepEqual([...r.bytes], [...jpeg]);
  assert.equal(r.voll, true);
  const kurz = datenBytes(daten(jpeg), 4);
  assert.deepEqual([...kurz.bytes], [...jpeg.subarray(0, 4)]);
  assert.equal(kurz.voll, false);
  const p = datenBytes('data:text/plain,GIF89a%00%ff', 100);
  assert.deepEqual([...p.bytes], [...txt('GIF89a'), 0, 255]);
  assert.equal(p.voll, true);
  assert.equal(datenBytes('data:image/gif;base64', 10), null); // kein Komma
  assert.equal(datenBytes('https://x/y.gif', 10), null);
});

test('artAusDatenAdresse: Tabelle', () => {
  assert.equal(artAusDatenAdresse(daten(jpeg, 'image/jpeg')), 'still');
  assert.equal(artAusDatenAdresse(daten(png, 'image/png')), 'still');
  assert.equal(artAusDatenAdresse(daten(gifEins)), 'still');
  assert.equal(artAusDatenAdresse(daten(gifZwei)), 'bewegt');
  assert.equal(artAusDatenAdresse(daten(apng, 'image/png')), 'bewegt');
  assert.equal(artAusDatenAdresse(daten(gifZwei.subarray(0, 40))), 'bewegt'); // abgeschnitten: im Zweifel bewegt
  assert.equal(artAusDatenAdresse('data:image/gif;base64'), 'unklar');
});

test('artAusDatenAdresse: ein grosses GIF (ueber der Grenze) ist gross, ein still entschiedenes bleibt still', () => {
  const grossGif = u8(gifKopf, gifBild, new Array(5000).fill(0x00), 0x3b); // Muell nach dem ersten Bild: bleibt offen
  assert.equal(artAusDatenAdresse(daten(grossGif), 100), 'gross');
  assert.equal(artAusDatenAdresse(daten(u8(jpeg, new Array(5000).fill(1))), 100), 'still');
});

// ---------- Strom ----------

function strom(bytes, stueckGroesse) {
  let pos = 0;
  let aufrufe = 0;
  const lies = async () => {
    aufrufe++;
    if (pos >= bytes.length) return { done: true };
    const teil = bytes.subarray(pos, pos + stueckGroesse);
    pos += teil.length;
    return { done: false, value: teil };
  };
  return { lies, aufrufe: () => aufrufe };
}

test('leseBildArt: JPEG ist nach dem ersten Stueck still (der Aufrufer bricht ab)', async () => {
  const s = strom(u8(jpeg, new Array(1000).fill(3)), 16);
  const r = await leseBildArt(s.lies);
  assert.deepEqual(r, { art: 'still' });
  assert.equal(s.aufrufe(), 1);
});

test('leseBildArt: PNG ist am ersten IDAT still, APNG bewegt mit allen Bytes', async () => {
  assert.deepEqual(await leseBildArt(strom(png, 7).lies), { art: 'still' });
  const r = await leseBildArt(strom(apng, 7).lies);
  assert.equal(r.art, 'bewegt');
  assert.deepEqual([...r.bytes], [...apng]);
});

test('leseBildArt: GIF mit einem Bild ist erst am Ende still, mit zwei Bildern bewegt (Rest wird gelesen)', async () => {
  assert.deepEqual(await leseBildArt(strom(gifEins, 5).lies), { art: 'still' });
  const r = await leseBildArt(strom(gifZwei, 5).lies);
  assert.equal(r.art, 'bewegt');
  assert.deepEqual([...r.bytes], [...gifZwei]);
});

test('leseBildArt: abgeschnittenes GIF gilt am Ende als bewegt, ueber der Grenze gross', async () => {
  const halb = gifEins.subarray(0, 30);
  const r = await leseBildArt(strom(halb, 4).lies);
  assert.equal(r.art, 'bewegt');
  assert.equal(r.bytes.length, 30);
  assert.deepEqual(await leseBildArt(strom(gifZwei, 4).lies, 20), { art: 'gross' });
  assert.deepEqual(await leseBildArt(strom(u8(gifKopf, gifBild, new Array(300).fill(0)), 50).lies, 100), { art: 'gross' });
});

test('leseBildArt: Stuecke jeder Groesse ergeben dasselbe Urteil', async () => {
  for (const g of [1, 2, 3, 8, 64, 100000]) {
    assert.equal((await leseBildArt(strom(gifZwei, g).lies)).art, 'bewegt', `gif zwei ${g}`);
    assert.equal((await leseBildArt(strom(gifEins, g).lies)).art, 'still', `gif eins ${g}`);
    assert.equal((await leseBildArt(strom(apng, g).lies)).art, 'bewegt', `apng ${g}`);
    assert.equal((await leseBildArt(strom(png, g).lies)).art, 'still', `png ${g}`);
  }
});

test('bildTypRaten', () => {
  assert.equal(bildTypRaten(gifZwei), 'image/gif');
  assert.equal(bildTypRaten(apng), 'image/png');
  assert.equal(bildTypRaten(u8(txt('RIFF'), [0, 0, 0, 0], txt('WEBP'))), 'image/webp');
  assert.equal(bildTypRaten(u8([0, 0, 0, 20], txt('ftypavis'), [0, 0, 0, 0])), 'image/avif');
  assert.equal(bildTypRaten(u8([1, 2, 3])), 'application/octet-stream');
});

// ---------- Urteil aus der Antwort ----------

test('urteilAusAntwort: Tabelle (Reihenfolge: erst Art, dann frei)', () => {
  const fl = [{}];
  assert.equal(urteilAusAntwort({ flaechen: [] }, true), 'frei');
  assert.equal(urteilAusAntwort({ flaechen: [], bewegt: true, standbild: 'data:x' }, true), 'standbild');
  assert.equal(urteilAusAntwort({ flaechen: [], bewegt: true }, true), 'verdeckt'); // nicht gerendert: nie frei
  assert.equal(urteilAusAntwort({ flaechen: [], bewegt: true, standbild: 'data:x' }, false), 'frei'); // Schalter aus: Stand davor
  assert.equal(urteilAusAntwort({ flaechen: fl, bild: 'data:z', bewegt: true }, true), 'zensiert'); // Treffer: das zensierte Bild wie heute
  assert.equal(urteilAusAntwort({ flaechen: fl, bewegt: true }, true), 'verdeckt');
  assert.equal(urteilAusAntwort({ flaechen: fl, bild: 'data:z' }, true), 'zensiert');
  assert.equal(urteilAusAntwort({ flaechen: fl }, true), 'verdeckt');
});

test('markiereUnklar: ohne Flaechen kommt das Standbild dazu, mit Flaechen bleibt das zensierte Bild', () => {
  const sauber = markiereUnklar({ ok: true, flaechen: [] }, 'data:s');
  assert.equal(sauber.bewegt, true);
  assert.equal(sauber.standbild, 'data:s');
  assert.equal(urteilAusAntwort(sauber, true), 'standbild');
  const ohne = markiereUnklar({ ok: true, flaechen: [] }, null);
  assert.equal(urteilAusAntwort(ohne, true), 'verdeckt'); // Standbild nicht lesbar: verdeckt
  const treffer = markiereUnklar({ ok: true, flaechen: [{}], bild: 'data:z' }, 'data:s');
  assert.equal(treffer.standbild, undefined);
  assert.equal(urteilAusAntwort(treffer, true), 'zensiert');
});

// ---------- Klassen-Hintergrund aus dem Zwischenspeicher ----------

test('sofortFreiAusSpeicher: nur wenn jede Adresse eine gemerkte saubere, nicht bewegte Antwort hat', () => {
  const sauber = { ok: true, flaechen: [] };
  const speicher = new Map([
    ['a', sauber],
    ['b', sauber],
    ['treffer', { ok: true, flaechen: [{}] }],
    ['bewegt', { ok: true, flaechen: [], bewegt: true }],
    ['fehler', { ok: false }],
  ]);
  const hole = (a) => speicher.get(a);
  const offen = () => false;
  assert.equal(sofortFreiAusSpeicher(['a'], false, hole, offen), true);
  assert.equal(sofortFreiAusSpeicher(['a', 'b'], false, hole, offen), true);
  assert.equal(sofortFreiAusSpeicher(['a', 'unbekannt'], false, hole, offen), false); // keine gemerkte Antwort
  assert.equal(sofortFreiAusSpeicher(['a', 'treffer'], false, hole, offen), false);
  assert.equal(sofortFreiAusSpeicher(['bewegt'], false, hole, offen), false);
  assert.equal(sofortFreiAusSpeicher(['fehler'], false, hole, offen), false);
  assert.equal(sofortFreiAusSpeicher(['a'], true, hole, offen), false); // unbekannte Bildfunktion
  assert.equal(sofortFreiAusSpeicher([], false, hole, offen), false); // nichts Pruefbares: der gewohnte Weg
  assert.equal(sofortFreiAusSpeicher(['a', 'b'], false, hole, (a) => a === 'b'), false); // Netzgrenze scheitert
});
