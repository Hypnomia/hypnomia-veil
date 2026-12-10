// Bewegte Bilder aus den Bytes erkennen (Runde 6, O3): GIF mit mehr als einem Bild, APNG, WebP mit Animations-Bit, AVIF-Folge.
// Reine Funktionen ohne Browser-Globale, werfen nie, jede Laengenangabe wird gegen die Laenge der Bytes geprueft.
// Antwort `unklar` heisst: die Bytes reichen nicht, um es zu sagen. `istBewegt` zaehlt das als bewegt (im Zweifel bewegt).

export type BewegtUrteil = 'bewegt' | 'still' | 'unklar';

const PNG_SIGNATUR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(b: Uint8Array, von: number, text: string): boolean {
  if (von < 0 || von + text.length > b.length) return false;
  for (let i = 0; i < text.length; i++) if (b[von + i] !== text.charCodeAt(i)) return false;
  return true;
}

function u32(b: Uint8Array, p: number): number {
  return b[p]! * 0x1000000 + b[p + 1]! * 0x10000 + b[p + 2]! * 0x100 + b[p + 3]!;
}

// Stimmen die vorhandenen Bytes mit dem Anfang von `soll` ueberein (b ist kuerzer als soll)?
function istAnfang(b: Uint8Array, soll: readonly number[], ab = 0): boolean {
  for (let i = ab; i < b.length; i++) {
    if (i - ab >= soll.length) return true;
    if (b[i] !== soll[i - ab]) return false;
  }
  return true;
}

// ---------- GIF ----------

// Ende der Unterbloecke ab `p` (Laengenbyte, Daten, ..., Null), -1 wenn die Bytes vorher enden.
function ueberspringeUnterbloecke(b: Uint8Array, p: number): number {
  let pos = p;
  for (;;) {
    if (pos >= b.length) return -1;
    const len = b[pos]!;
    if (len === 0) return pos + 1;
    pos += 1 + len;
    if (pos > b.length) return -1;
  }
}

function pruefeGif(b: Uint8Array): BewegtUrteil {
  if (b.length < 13) return 'unklar';
  const flags = b[10]!;
  let pos = 13;
  if (flags & 0x80) pos += 3 * (1 << ((flags & 7) + 1));
  let bilder = 0;
  for (;;) {
    if (pos >= b.length) return 'unklar';
    const kennung = b[pos]!;
    if (kennung === 0x3b) return bilder > 1 ? 'bewegt' : 'still';
    if (kennung === 0x21) {
      // Erweiterung: Kennung, Beschriftungsbyte, Unterbloecke.
      if (pos + 2 > b.length) return 'unklar';
      const ende = ueberspringeUnterbloecke(b, pos + 2);
      if (ende < 0) return 'unklar';
      pos = ende;
      continue;
    }
    if (kennung === 0x2c) {
      bilder++;
      if (bilder > 1) return 'bewegt';
      // Bild-Beschreibung: 0x2C, 9 Bytes, optional lokale Farbtabelle, Mindestcode, Unterbloecke.
      if (pos + 10 > b.length) return 'unklar';
      const lokal = b[pos + 9]!;
      pos += 10;
      if (lokal & 0x80) pos += 3 * (1 << ((lokal & 7) + 1));
      pos += 1; // Mindestcode-Groesse
      if (pos > b.length) return 'unklar';
      const ende = ueberspringeUnterbloecke(b, pos);
      if (ende < 0) return 'unklar';
      pos = ende;
      continue;
    }
    return 'unklar';
  }
}

// ---------- PNG ----------

function pruefePng(b: Uint8Array): BewegtUrteil {
  let pos = 8;
  for (;;) {
    if (pos + 8 > b.length) return 'unklar';
    const len = u32(b, pos);
    if (ascii(b, pos + 4, 'IDAT')) return 'still';
    if (ascii(b, pos + 4, 'acTL')) {
      if (len < 8 || pos + 16 > b.length) return 'unklar';
      return u32(b, pos + 8) > 1 ? 'bewegt' : 'still';
    }
    const weiter = pos + 12 + len;
    if (weiter > b.length) return 'unklar';
    pos = weiter;
  }
}

// ---------- WebP ----------

function pruefeWebp(b: Uint8Array): BewegtUrteil {
  if (b.length < 16) return 'unklar';
  if (ascii(b, 12, 'VP8X')) {
    if (b.length < 21) return 'unklar';
    return (b[20]! & 0x02) !== 0 ? 'bewegt' : 'still';
  }
  if (ascii(b, 12, 'VP8 ') || ascii(b, 12, 'VP8L')) return 'still';
  return 'unklar';
}

// ---------- AVIF und HEIF ----------

const BEWEGTE_MARKEN = ['avis', 'msf1'];

function pruefeFtyp(b: Uint8Array): BewegtUrteil {
  if (b.length < 12) return 'unklar';
  let groesse = u32(b, 0);
  let kopf = 0; // Verschiebung bei grosser Laenge (64 Bit)
  if (groesse === 1) {
    if (b.length < 24) return 'unklar';
    kopf = 8;
    groesse = u32(b, 8) === 0 ? u32(b, 12) : b.length;
  } else if (groesse === 0) {
    groesse = b.length;
  }
  for (const m of BEWEGTE_MARKEN) if (ascii(b, 8 + kopf, m)) return 'bewegt';
  // Vertraegliche Marken ab Stelle 16 (nach der Nebenversion), in Viererschritten.
  const ende = Math.min(groesse, b.length);
  for (let p = 16 + kopf; p + 4 <= ende; p += 4) {
    for (const m of BEWEGTE_MARKEN) if (ascii(b, p, m)) return 'bewegt';
  }
  if (groesse > b.length) return 'unklar';
  return 'still';
}

// ---------- SVG mit eingebetteten Rasterbildern (O3-SVG) ----------
// Ein SVG als `img` kann ein `image` mit bewegtem GIF als `data:`-Adresse tragen und der Browser zeichnet es bewegt. Darum: jede eingebettete
// Adresse wird dekodiert und beurteilt, im Zweifel bewegt. Kein DOM, kein `atob`: eigener Base64- und Prozent-Dekoder.

const MAX_ADRESSEN = 64;
const MAX_TIEFE = 3;
const ADRESSE_QUELLE = 'data:';
const ANIMATION_MUSTER = /<animate|<set[\s/>]|@keyframes|animation/i;

function b64Wert(c: number): number {
  if (c >= 65 && c <= 90) return c - 65;
  if (c >= 97 && c <= 122) return c - 71;
  if (c >= 48 && c <= 57) return c + 4;
  if (c === 43) return 62;
  if (c === 47) return 63;
  return -1;
}

// Base64 (Leerraum wird ignoriert); null bei ungueltigem Zeichen oder unmoeglicher Laenge.
function dekodiereBase64(text: string): Uint8Array | null {
  const aus: number[] = [];
  let puffer = 0;
  let bits = 0;
  let gesehen = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 9 || c === 10 || c === 13) continue;
    if (c === 61) break; // Fuellzeichen
    const w = b64Wert(c);
    if (w < 0) return null;
    gesehen++;
    puffer = (puffer << 6) | w;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      aus.push((puffer >> bits) & 255);
      puffer &= (1 << bits) - 1;
    }
  }
  if (gesehen % 4 === 1) return null;
  return Uint8Array.from(aus);
}

function hexWert(c: number): number {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

// Prozentkodierte Daten; null bei kaputter Kodierung.
function dekodiereProzent(text: string): Uint8Array | null {
  const aus: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 37) {
      const h = i + 2 < text.length ? hexWert(text.charCodeAt(i + 1)) : -1;
      const l = i + 2 < text.length ? hexWert(text.charCodeAt(i + 2)) : -1;
      if (h < 0 || l < 0) return null;
      aus.push(h * 16 + l);
      i += 2;
    } else if (c > 255) {
      return null;
    } else {
      aus.push(c);
    }
  }
  return Uint8Array.from(aus);
}

function alsText(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, Math.min(b.length, i + 8192)) as unknown as number[]);
  return s;
}

// SVG-Kandidat: der Text beginnt nach optionalem BOM und Leerraum mit `<` (gleich ob und wo `<svg` steht, im Zweifel bewegt). Rueckgabe: Anfang oder -1.
function svgAnfang(b: Uint8Array): number {
  let p = 0;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) p = 3;
  while (p < b.length && (b[p] === 32 || b[p] === 9 || b[p] === 10 || b[p] === 13)) p++;
  return p < b.length && b[p] === 0x3c ? p : -1;
}

interface SvgUrteil { urteil: BewegtUrteil; raster: boolean }

function hatBildSignatur(b: Uint8Array): boolean {
  if (b.length < 4) return false;
  if (ascii(b, 0, 'GIF8') || (b[0] === 0x89 && ascii(b, 1, 'PNG'))) return true;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (ascii(b, 0, 'BM')) return true;
  if (b.length >= 12 && ((ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) || ascii(b, 4, 'ftyp'))) return true;
  return false;
}

const MAX_TREFFER = 256;
const KOMMA_REICHWEITE = 256;
const STREICH_MUSTER = /[\t\n\r]/;
const STREICH_TRENNER = /[\t\n\r]+/;
const BASE64_KOPF = /;\s*base64/;
const TYP_MUSTER = /^[a-z0-9!#$&^_.+-]*(\/[a-z0-9!#$&^_.+-]+)?$/;

function pruefeSvg(b: Uint8Array, tiefe: number): SvgUrteil | null {
  if (b.length >= 2 && ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff))) return { urteil: 'unklar', raster: false };
  // UTF-16 ohne BOM: `00 3C` am Anfang, oder `3C 00` mit Nullbyte in den ersten 64 Bytes. Die Suche fande dort keine Adresse.
  if (b.length >= 2 && b[0] === 0x00 && b[1] === 0x3c) return { urteil: 'unklar', raster: false };
  if (svgAnfang(b) < 0) return null;
  for (let i = 0, e = Math.min(64, b.length); i < e; i++) if (b[i] === 0) return { urteil: 'unklar', raster: false };
  if (tiefe > MAX_TIEFE) return { urteil: 'bewegt', raster: true };
  // Der URL-Zerleger des Browsers streicht Tab, LF und CR an jeder Stelle einer Adresse: sie werden vor der Suche entfernt. `grenzen` merkt die Stellen
  // im bereinigten Text, vor denen so ein Zeichen stand (fuer die Wortgrenze vor `data:`, die am urspruenglichen Text gilt).
  const roh = alsText(b);
  let text = roh;
  const grenzen = new Set<number>();
  if (STREICH_MUSTER.test(roh)) {
    const teile = roh.split(STREICH_TRENNER);
    let pos = 0;
    for (let i = 0; i < teile.length; i++) {
      if (i > 0) grenzen.add(pos);
      pos += teile[i]!.length;
    }
    text = teile.join('');
  }
  let raster = false;
  let anzahl = 0;
  let treffer = 0;
  // Eigener Suchzeiger je Aufruf: die Rekursion darf den der Aussenebene nicht verstellen.
  const suche = new RegExp(ADRESSE_QUELLE, 'gi');
  for (let m = suche.exec(text); m !== null; m = suche.exec(text)) {
    // Obergrenze fuer alle Treffer von `data:` je Ebene (Laufzeit).
    if (++treffer > MAX_TREFFER) return { urteil: 'bewegt', raster: true };
    // Mitten in einem Wort (zum Beispiel "metadata:") ist es keine Adresse; Tab, LF und CR davor zaehlen als Grenze.
    if (m.index > 0 && !grenzen.has(m.index) && /[a-z0-9_-]/i.test(text.charAt(m.index - 1))) continue;
    const start = m.index + m[0].length;
    const fenster = text.slice(start, start + KOMMA_REICHWEITE);
    const komma = fenster.indexOf(',');
    if (komma < 0) {
      // Keine vollstaendige Adresse: nur ein Bildtyp zaehlt (im Zweifel bewegt).
      if (/^\s*image\//i.test(fenster)) return { urteil: 'bewegt', raster: true };
      continue;
    }
    const kopf = fenster.slice(0, komma).toLowerCase();
    const typ = kopf.split(';')[0]!.trim();
    const typGueltig = typ.includes('/') && TYP_MUSTER.test(typ);
    if (++anzahl > MAX_ADRESSEN) return { urteil: 'bewegt', raster: true };
    let ende = start + komma + 1;
    while (ende < text.length) {
      const c = text.charCodeAt(ende);
      if (c === 34 || c === 39 || c === 41 || c === 60) break; // " ' ) <
      ende++;
    }
    const nutz = text.slice(start + komma + 1, ende);
    const bytes = BASE64_KOPF.test(kopf) ? dekodiereBase64(nutz) : dekodiereProzent(nutz);
    if (bytes === null) {
      // Nicht dekodierbar: bewegt, wenn `image` im Kopf steht, der Kopf leer ist oder keinen gueltigen Typ hat; ohne Wirkung nur bei gueltigem anderem Typ.
      if (kopf.includes('image') || typ === '' || !typGueltig) return { urteil: 'bewegt', raster: true };
      continue;
    }
    if (typ === 'image/svg+xml' || svgAnfang(bytes) >= 0) {
      if (tiefe + 1 > MAX_TIEFE) return { urteil: 'bewegt', raster: true };
      const innen = pruefeSvg(bytes, tiefe + 1);
      if (innen === null) {
        raster = true;
        if (pruefeTief(bytes, tiefe + 1) !== 'still') return { urteil: 'bewegt', raster: true };
        continue;
      }
      if (innen.urteil !== 'still') return { urteil: 'bewegt', raster: true };
      if (innen.raster) raster = true;
    } else {
      if (pruefeTief(bytes, tiefe + 1) !== 'still') return { urteil: 'bewegt', raster: true };
      if (typ.startsWith('image/') || hatBildSignatur(bytes)) raster = true;
    }
  }
  if (raster && ANIMATION_MUSTER.test(text)) return { urteil: 'bewegt', raster: true };
  return { urteil: 'still', raster };
}

// ---------- Eingang ----------

export function pruefeBewegt(bytes: Uint8Array): BewegtUrteil {
  return pruefeTief(bytes, 0);
}

function pruefeTief(bytes: Uint8Array, tiefe: number): BewegtUrteil {
  try {
    const b = bytes;
    const n = b.length;
    if (n === 0) return 'still';
    if (n < 12) {
      // Zu kurz fuer ein Urteil: still, wenn keine der vier Signaturen beginnt, sonst unklar.
      const gif = istAnfang(b, [0x47, 0x49, 0x46, 0x38]);
      const png = istAnfang(b, PNG_SIGNATUR);
      const riff = istAnfang(b, [0x52, 0x49, 0x46, 0x46]);
      const ftyp = n > 4 && istAnfang(b, [0x66, 0x74, 0x79, 0x70], 4);
      return gif || png || riff || ftyp ? 'unklar' : 'still';
    }
    if (ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a')) return pruefeGif(b);
    if (istAnfang(b.subarray(0, 8), PNG_SIGNATUR) && b[0] === 0x89 && ascii(b, 1, 'PNG')) return pruefePng(b);
    if (ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) return pruefeWebp(b);
    if (ascii(b, 4, 'ftyp')) return pruefeFtyp(b);
    const svg = pruefeSvg(b, tiefe);
    return svg === null ? 'still' : svg.urteil;
  } catch {
    return 'unklar';
  }
}

export function istBewegt(bytes: Uint8Array): boolean {
  return pruefeBewegt(bytes) !== 'still';
}
