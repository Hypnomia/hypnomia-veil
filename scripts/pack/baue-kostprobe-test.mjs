// Synthetische Kostprobe-Bilder fuer die Tests (Demo-Bauplan 322 Abschnitt 5.3, Auftrag A2): schreibt `kostprobe/gesicht.webp` (420 x 560, eine einzige klare Farbe, verlustfrei)
// und `kostprobe/sticker.webp` (512 x 512, eine klare Scheibe auf durchsichtigem Grund) in einen Ordner ausserhalb des Repos, dazu `liste.json` mit den SHA-256 dieser Bilder.
// Nie Mia, nur Farbflaechen. `VEIL_KOSTPROBE=<ordner>` und `VEIL_KOSTPROBE_LISTE=<liste.json>` (nur mit WXT_TESTHAKEN=1) lassen den Bau (wxt.config.ts) sie statt der echten
// Bilder aus `../02 Assets Mia/kostprobe/` und der Liste `data/kostprobe.json` benutzen. Ohne diese Liste bricht der Bau an der Pruefsumme ab (so gewollt).
//   node scripts/pack/baue-kostprobe-test.mjs <wurzelordner>
import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Die Farben, die die Tests in der Schau wiederfinden (rot, gruen, blau).
export const KOSTPROBE_TEST_GESICHT = [30, 190, 60];
export const KOSTPROBE_TEST_STICKER = [250, 220, 0];

export async function baueKostprobeTest(wurzel) {
  const { default: sharp } = await import('sharp');
  const ordner = path.join(wurzel, 'kostprobe');
  await mkdir(ordner, { recursive: true });
  const [gb, gh] = [420, 560];
  const gesicht = Buffer.alloc(gb * gh * 3);
  for (let i = 0; i < gb * gh; i++) gesicht.set(KOSTPROBE_TEST_GESICHT, i * 3);
  await sharp(gesicht, { raw: { width: gb, height: gh, channels: 3 } }).webp({ lossless: true }).toFile(path.join(ordner, 'gesicht.webp'));
  const sg = 512;
  const sticker = Buffer.alloc(sg * sg * 4);
  for (let y = 0; y < sg; y++) {
    for (let x = 0; x < sg; x++) {
      const innen = Math.hypot(x + 0.5 - sg / 2, y + 0.5 - sg / 2) <= sg * 0.4;
      sticker.set(innen ? [...KOSTPROBE_TEST_STICKER, 255] : [0, 0, 0, 0], (y * sg + x) * 4);
    }
  }
  await sharp(sticker, { raw: { width: sg, height: sg, channels: 4 } }).webp({ lossless: true, exact: true }).toFile(path.join(ordner, 'sticker.webp'));
  const bilder = [];
  for (const [rolle, breite, hoehe] of [['gesicht', gb, gh], ['sticker', sg, sg]]) {
    const bytes = await readFile(path.join(ordner, `${rolle}.webp`));
    bilder.push({ rolle, datei: `${rolle}.webp`, sha256: createHash('sha256').update(bytes).digest('hex'), breite, hoehe });
  }
  const liste = path.join(wurzel, 'liste.json');
  await writeFile(liste, `${JSON.stringify({ version: 1, bilder }, null, 1)}\n`);
  return { ordner, liste };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wurzel = process.argv[2];
  if (!wurzel) {
    console.error('Aufruf: node scripts/pack/baue-kostprobe-test.mjs <wurzelordner>');
    process.exit(1);
  }
  const r = await baueKostprobeTest(path.resolve(wurzel));
  console.log(`kostprobe-test: Bilder in ${r.ordner}, Liste ${r.liste}`);
}
