// Reine Teile der Bewegt-Pruefung des Schleiers (Runde 6, O3 Schleier): die Art eines Bildes aus den Bytes feststellen (Daten-Adresse oder Strom),
// das Urteil aus der Antwort des Erkenners und die Entscheidung, ob ein freies Element mit Klassen-Hintergrund sofort aus dem Zwischenspeicher frei
// werden darf. Ohne Browser-Globale ausser atob; werfen nie.

import { pruefeBewegt } from '../erkenner/bewegt.ts';

export type ArtEntscheid = 'still' | 'bewegt' | 'weiter';

// Entscheidung nach den bisher gelesenen Bytes. `still` und `bewegt` gelten endgueltig; `unklar` der Pruefung heisst weiterlesen, am Ende der
// Bytes gilt unklar als bewegt (im Zweifel bewegt, wie `istBewegt` im Erkenner).
export function entscheideArt(bytes: Uint8Array, ende: boolean): ArtEntscheid {
  const v = pruefeBewegt(bytes);
  if (v === 'still') return 'still';
  if (v === 'bewegt') return 'bewegt';
  return ende ? 'bewegt' : 'weiter';
}

// ---------- Daten-Adresse ----------

export interface DatenBytes {
  bytes: Uint8Array;
  // Der ganze Inhalt der Adresse ist gelesen (nicht bei `max` abgeschnitten).
  voll: boolean;
}

function hexWert(c: string): number {
  return /^[0-9a-fA-F]{2}$/.test(c) ? parseInt(c, 16) : -1;
}

// Dekodiert hoechstens `max` Bytes einer data:-Adresse (Base64 oder Prozent-Kodierung). null = keine lesbare data:-Adresse.
export function datenBytes(url: string, max: number): DatenBytes | null {
  try {
    const komma = url.indexOf(',');
    if (!/^data:/i.test(url) || komma < 0) return null;
    const kopf = url.slice(5, komma);
    const rumpf = url.slice(komma + 1);
    if (/;\s*base64\s*$/i.test(kopf)) {
      // Nur so viel Text, wie `max` Bytes brauchen (Leerraum zaehlt nicht mit).
      const noetig = Math.ceil(max / 3) * 4;
      let text = rumpf.slice(0, noetig + 64).replace(/\s+/g, '');
      const abgeschnitten = text.length > noetig || rumpf.length > noetig + 64;
      if (text.length > noetig) text = text.slice(0, noetig);
      text = text.replace(/=+$/, '');
      text = text.slice(0, text.length - (text.length % 4 === 1 ? 1 : 0));
      const roh = atob(text + '='.repeat((4 - (text.length % 4)) % 4));
      const n = Math.min(roh.length, max);
      const bytes = new Uint8Array(n);
      for (let i = 0; i < n; i++) bytes[i] = roh.charCodeAt(i);
      return { bytes, voll: !abgeschnitten && roh.length <= max };
    }
    const aus: number[] = [];
    const kodierer = new TextEncoder();
    let i = 0;
    while (i < rumpf.length && aus.length < max) {
      const c = rumpf[i]!;
      if (c === '%') {
        const h = hexWert(rumpf.slice(i + 1, i + 3));
        if (h >= 0) {
          aus.push(h);
          i += 3;
          continue;
        }
      }
      const punkt = rumpf.codePointAt(i)!;
      const zeichen = String.fromCodePoint(punkt);
      for (const b of kodierer.encode(zeichen)) aus.push(b);
      i += zeichen.length;
    }
    const voll = i >= rumpf.length;
    return { bytes: Uint8Array.from(aus.length > max ? aus.slice(0, max) : aus), voll: voll && aus.length <= max };
  } catch {
    return null;
  }
}

export const BEWEGT_BYTES_MAX = 12 * 1024 * 1024;
const KOPF_BYTES = 32 * 1024;

export type DatenArt = 'still' | 'bewegt' | 'gross' | 'unklar';

// Art eines Bildes in einer data:-Adresse. Erst nur der Anfang; reicht er nicht, der ganze Inhalt bis `max`. gross = bewegt oder noch offen, aber
// die Adresse ist groesser als `max` Bytes; unklar = die Adresse laesst sich nicht lesen.
export function artAusDatenAdresse(url: string, max: number = BEWEGT_BYTES_MAX): DatenArt {
  const kopf = datenBytes(url, KOPF_BYTES);
  if (!kopf) return 'unklar';
  const e = entscheideArt(kopf.bytes, kopf.voll);
  if (e === 'still') return 'still';
  if (e === 'bewegt') return url.length > Math.ceil((max * 4) / 3) + 1024 ? 'gross' : 'bewegt';
  const voll = datenBytes(url, max + 1);
  if (!voll) return 'unklar';
  if (!voll.voll || voll.bytes.length > max) return 'gross';
  const e2 = entscheideArt(voll.bytes, true);
  return e2 === 'still' ? 'still' : 'bewegt';
}

// ---------- Strom ----------

export type StromBefund = { art: 'still' } | { art: 'bewegt'; bytes: Uint8Array } | { art: 'gross' };
export type Leser = () => Promise<{ done: boolean; value?: Uint8Array }>;

// Liest einen Strom in Stuecken und stellt nach jedem Stueck die Art fest. still: sofort (der Aufrufer bricht den Abruf ab). bewegt oder am Ende
// unklar: den Rest lesen und alle Bytes liefern. Ueber `max` Bytes ohne Ergebnis `still`: gross.
export async function leseBildArt(lies: Leser, max: number = BEWEGT_BYTES_MAX): Promise<StromBefund> {
  let puffer = new Uint8Array(Math.min(max + 1, 64 * 1024));
  let n = 0;
  let bewegt = false;
  for (;;) {
    const { done, value } = await lies();
    if (value && value.length) {
      if (n + value.length > max) return { art: 'gross' };
      if (n + value.length > puffer.length) {
        const neu = new Uint8Array(Math.min(max, Math.max(puffer.length * 2, n + value.length)));
        neu.set(puffer.subarray(0, n));
        puffer = neu;
      }
      puffer.set(value, n);
      n += value.length;
      if (!bewegt) {
        const e = entscheideArt(puffer.subarray(0, n), false);
        if (e === 'still') return { art: 'still' };
        if (e === 'bewegt') bewegt = true;
      }
    }
    if (done) {
      if (!bewegt) {
        const e = entscheideArt(puffer.subarray(0, n), true);
        if (e === 'still') return { art: 'still' };
      }
      return { art: 'bewegt', bytes: puffer.slice(0, n) };
    }
  }
}

// Bildtyp aus den Bytes, wenn die Antwort keinen Bildtyp nennt (der Erkenner entscheidet Durchsichtiges nach dem Typ).
export function bildTypRaten(bytes: Uint8Array): string {
  const a = (von: number, t: string) => t.split('').every((c, i) => bytes[von + i] === c.charCodeAt(0));
  if (bytes.length >= 6 && a(0, 'GIF8')) return 'image/gif';
  if (bytes.length >= 8 && bytes[0] === 0x89 && a(1, 'PNG')) return 'image/png';
  if (bytes.length >= 12 && a(0, 'RIFF') && a(8, 'WEBP')) return 'image/webp';
  if (bytes.length >= 12 && a(4, 'ftyp')) return 'image/avif';
  return 'application/octet-stream';
}

// ---------- Urteil aus der Antwort ----------

export type AntwortUrteil = 'frei' | 'standbild' | 'zensiert' | 'verdeckt';

interface AntwortForm {
  flaechen: readonly unknown[];
  bild?: string;
  bewegt?: true;
  standbild?: string;
}

// Mit Flaechen: das zensierte Bild (ohne Bild verdeckt), wie vor diesem Auftrag. Ohne Flaechen: ein bewegtes Bild zeigt nur das Standbild (ohne
// Standbild verdeckt), alles andere ist frei. `bewegtAlsStandbild` aus ist der Stand davor.
export function urteilAusAntwort(a: AntwortForm, bewegtAlsStandbild: boolean): AntwortUrteil {
  if (a.flaechen.length) return a.bild ? 'zensiert' : 'verdeckt';
  if (bewegtAlsStandbild && a.bewegt) return a.standbild ? 'standbild' : 'verdeckt';
  return 'frei';
}

// Art nicht feststellbar (Fall c): die Antwort auf das gelesene Pixelbild gilt im Zweifel fuer ein bewegtes Bild. Mit Flaechen bleibt das zensierte
// Bild, ohne Flaechen kommt das im selben Lesen gewonnene Standbild dazu (fehlt es, wird verdeckt).
export function markiereUnklar<A extends AntwortForm>(a: A, standbild: string | null): A & { bewegt: true; standbild?: string } {
  return { ...a, bewegt: true as const, ...(standbild && !a.flaechen.length ? { standbild } : {}) };
}

// ---------- Klassen-Hintergrund aus dem Zwischenspeicher ----------

interface SpeicherAntwort {
  ok: boolean;
  flaechen?: readonly unknown[];
  bewegt?: true;
}

// Darf ein Klassen-Hintergrund nach einem Wechsel des Werts sofort frei werden? Nur wenn der neue Wert keine unbekannte Bildfunktion enthaelt, mindestens
// eine pruefbare Adresse hat und fuer JEDE Adresse eine gemerkte Antwort vorliegt, die ok ist, keine Flaechen hat, nicht bewegt ist und deren Adresse
// nicht an der Netzgrenze scheitert. Jeder andere Fall wird geprueft wie bisher.
export function sofortFreiAusSpeicher(
  adressen: readonly string[],
  unbekannt: boolean,
  hole: (adresse: string) => SpeicherAntwort | undefined,
  gesperrt: (adresse: string) => boolean,
): boolean {
  if (unbekannt || adressen.length === 0) return false;
  for (const adresse of adressen) {
    if (gesperrt(adresse)) return false;
    const a = hole(adresse);
    if (!a || !a.ok || (a.flaechen?.length ?? 0) > 0 || a.bewegt) return false;
  }
  return true;
}
