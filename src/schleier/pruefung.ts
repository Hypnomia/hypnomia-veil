// Pruefung eines Bildes: Pixel lesen (Canvas-Weg), Erkenner wecken, Anfrage senden, Zwischenspeicher.
// Nachrichten exakt nach src/nachrichten.ts.

import type { Einstellungen } from '../einstellungen';
import type { AntwortPruefe, AntwortPruefeOk, NachrichtErkennerPruefe, Quelle } from '../nachrichten';
import type { WirksameZonen } from '../steigerung';
import { baueErkennerEinstellungen } from '../pruef-einstellungen';
import { PRUEF_WEISS } from './rose-farbe';
import { nichtsGezeichnet } from './video-erstbild';
import { artAusDatenAdresse, BEWEGT_BYTES_MAX, bildTypRaten, leseBildArt } from './bewegt-quelle';

// Steigerung der Zensur (Auftrag S): der Schleier setzt hier, welche Zonen der Erkenner bei der aktuellen Stufe bekommt (null = die
// eingestellten). So bleiben alle Aufrufe von sendePruefe unveraendert.
let zonenAnpassung: ((e: Einstellungen) => WirksameZonen | null) | null = null;
export function setzeZonenAnpassung(fn: ((e: Einstellungen) => WirksameZonen | null) | null): void {
  zonenAnpassung = fn;
}
// Die Wahl, die wirklich gilt (Mia-Presets nur mit Pack, src/pack/vertrag.ts presetWahlFuerPackKurz): `preset` und bei Custom die nach dem Pack ersetzte Mischung
// (E6a C7); null = das eingestellte.
export type PresetWahlAnpassung = Pick<Einstellungen, 'preset'> & Partial<Pick<Einstellungen, 'custom'>>;
let presetAnpassung: ((e: Einstellungen) => PresetWahlAnpassung) | null = null;
export function setzePresetAnpassung(fn: ((e: Einstellungen) => PresetWahlAnpassung) | null): void {
  presetAnpassung = fn;
}
// Was die Nachricht an `einstellungen` zu Preset und Mischung traegt: die Anpassung, sonst das Eingestellte (bei Custom samt Mischung).
function presetWahl(e: Einstellungen): PresetWahlAnpassung {
  const w = presetAnpassung?.(e);
  if (w) return w.custom ? { preset: w.preset, custom: w.custom } : { preset: w.preset };
  return e.preset === 'custom' ? { preset: e.preset, custom: e.custom } : { preset: e.preset };
}
import {
  ANTWORT_MAX_MS,
  JPEG_QUALITAET,
  LAENGSTE_SEITE,
  WECKEN_MAX_MS,
  WECKEN_TAKT_MS,
  ZWISCHENSPEICHER_BYTES,
  ZWISCHENSPEICHER_MAX,
} from './konstanten';

const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---------- Wecken mit Wiederholung ----------

let weckVersprechen: Promise<boolean> | null = null;

// Weckt Hintergrund und Erkenner. Ein frisch erzeugtes Offscreen-Dokument hoert erst nach dem Laden zu:
// alle 100 ms wiederholen, hoechstens 20 s. Das Ergebnis gilt, solange der Erkenner antwortet: bei Misserfolg und nach einer
// Anfrage ohne Antwort (Erkenner inzwischen gestorben) wird beim naechsten Aufruf neu geweckt.
export function wecke(lebt: () => boolean): Promise<boolean> {
  if (weckVersprechen) return weckVersprechen;
  const lauf = (async () => {
    const t0 = performance.now();
    while (lebt() && performance.now() - t0 < WECKEN_MAX_MS) {
      try {
        await browser.runtime.sendMessage({ ziel: 'hintergrund', typ: 'wecke' });
        const antwort = (await browser.runtime.sendMessage({ ziel: 'erkenner', typ: 'wecke' })) as { ok?: boolean } | undefined;
        if (antwort?.ok) return true;
      } catch {
        // Empfaenger noch nicht bereit: weiter versuchen
      }
      await warte(WECKEN_TAKT_MS);
    }
    return false;
  })();
  weckVersprechen = lauf;
  void lauf.then((ok) => {
    if (!ok && weckVersprechen === lauf) weckVersprechen = null;
  });
  return lauf;
}

// Der Erkenner hat nicht geantwortet (Empfaenger weg): beim naechsten Aufruf neu wecken.
export function vergissWecken(): void {
  weckVersprechen = null;
}

// ---------- Pixel lesen (Canvas-Weg) ----------

// Darf das Content-Script die Pixel dieser Quelle selbst lesen? Chrome: ja, die Leinwand des Content-Scripts folgt den Regeln der Seite
// (fremde Bilder ohne CORS verschmutzen sie). Firefox laesst Content-Scripts mit Host-Rechten aber auch fremde Pixel lesen, auch von
// Weiterleitungen ins Heimnetz oder von Bildern, die mit Anmeldedaten geladen wurden; ueber das zensierte Bild kaeme das in die Seite.
// Das Attribut crossorigin hilft nicht als Merkmal: es sagt nur, wie das Element jetzt geladen WUERDE, nicht wie der angezeigte Inhalt
// geladen wurde (die Seite kann es nach dem Laden setzen, ein img zeigt dann weiter das alte Bild, ein video laedt nichts neu).
// Darum liest Firefox Pixel nur bei data: und blob:. Alles mit http(s) (Bilder, Hintergruende) geht den Url-Weg: der Erkenner laedt ohne
// Anmeldedaten und prueft die Endadresse. Videos mit http(s)-Quelle, mit srcObject (MediaStream) oder ohne Adresse werden in Firefox
// ohne Pruefung verdeckt.
export function pixelLesenErlaubt(url: string): boolean {
  if (!import.meta.env.FIREFOX) return true;
  return /^(data|blob):/i.test(url);
}

// Zeichnet die Quelle auf ein Canvas (laengste Seite hoechstens `laengsteSeite`, Standard 1280), prueft die Lesbarkeit mit getImageData(0, 0, 1, 1)
// und liefert ein JPEG als Data-URL. null = nicht lesbar (Canvas verschmutzt) oder keine Pixel.
export function lesePixel(
  quelle: CanvasImageSource,
  breite: number,
  hoehe: number,
  laengsteSeite?: number,
): { dataUrl: string; breite: number; hoehe: number } | null;
// Mit leerErkennen (Videos, Regel R5): 'leer' = die Quelle hat nichts gezeichnet (Chromium zeichnet ein Video kurz nach loadeddata noch nicht).
export function lesePixel(
  quelle: CanvasImageSource,
  breite: number,
  hoehe: number,
  laengsteSeite: number,
  leerErkennen: boolean,
): { dataUrl: string; breite: number; hoehe: number } | 'leer' | null;
export function lesePixel(
  quelle: CanvasImageSource,
  breite: number,
  hoehe: number,
  laengsteSeite: number = LAENGSTE_SEITE,
  leerErkennen = false,
): { dataUrl: string; breite: number; hoehe: number } | 'leer' | null {
  if (!(breite > 0) || !(hoehe > 0)) return null;
  const skala = Math.min(1, laengsteSeite / Math.max(breite, hoehe));
  const b = Math.max(1, Math.round(breite * skala));
  const h = Math.max(1, Math.round(hoehe * skala));
  try {
    // Im HTML-Namensraum anlegen: in einem eigenstaendigen SVG-Dokument (XML, Tab, iframe, object) ergibt createElement('canvas') kein Canvas
    // (Nacht 18, N4: data:- und blob:-Bilder dort blieben sonst immer verdeckt).
    const flaeche = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
    flaeche.width = b;
    flaeche.height = h;
    const ctx = flaeche.getContext('2d');
    if (!ctx) return null;
    if (leerErkennen) {
      // Durchsichtig zeichnen, mittlere Zeile und Spalte auf Deckkraft pruefen (zugleich die Lesbarkeitsprobe: wirft bei verschmutztem Canvas),
      // erst dann Weiss darunter legen. Fuer deckende Bilder ergibt das dieselbe Data-URL wie Weiss zuerst.
      ctx.drawImage(quelle, 0, 0, b, h);
      const zeile = ctx.getImageData(0, Math.floor(h / 2), b, 1).data;
      const spalte = ctx.getImageData(Math.floor(b / 2), 0, 1, h).data;
      // Nur leer, wenn auch die Probe des ganzen Bilds (wie videoBildProbe) nichts sieht: sonst widersprechen sich Lesen und Probe (Alpha-Kanal).
      if (nichtsGezeichnet(zeile) && nichtsGezeichnet(spalte) && probeLeer(quelle)) return 'leer';
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = PRUEF_WEISS;
      ctx.fillRect(0, 0, b, h);
      return { dataUrl: flaeche.toDataURL('image/jpeg', JPEG_QUALITAET), breite: b, hoehe: h };
    }
    // JPEG kennt keine Transparenz: auf Weiss zeichnen statt auf Schwarz.
    ctx.fillStyle = PRUEF_WEISS;
    ctx.fillRect(0, 0, b, h);
    ctx.drawImage(quelle, 0, 0, b, h);
    ctx.getImageData(0, 0, 1, 1); // Lesbarkeitsprobe: wirft bei verschmutztem Canvas
    return { dataUrl: flaeche.toDataURL('image/jpeg', JPEG_QUALITAET), breite: b, hoehe: h };
  } catch {
    return null;
  }
}

// Die eine Probe fuer Lesen und Warten: Quelle auf 16 mal 16 zeichnen, true = alles durchsichtig. Wirft bei verschmutzter Leinwand.
function probeLeer(quelle: CanvasImageSource): boolean {
  const flaeche = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
  flaeche.width = 16;
  flaeche.height = 16;
  const ctx = flaeche.getContext('2d');
  if (!ctx) throw new Error('kein Canvas');
  ctx.drawImage(quelle, 0, 0, 16, 16);
  return nichtsGezeichnet(ctx.getImageData(0, 0, 16, 16).data);
}

// Standbild in voller Eigengroesse (Regel R6-O3, Fall c: Art des Bildes nicht feststellbar): laengste Seite hoechstens 2048, PNG wenn das Bild
// Durchsichtiges hat, sonst JPEG. Wirft nie; null = nicht lesbar.
const STANDBILD_LAENGSTE_SEITE = 2048;
function leseStandbild(quelle: CanvasImageSource, breite: number, hoehe: number): string | null {
  if (!(breite > 0) || !(hoehe > 0)) return null;
  const skala = Math.min(1, STANDBILD_LAENGSTE_SEITE / Math.max(breite, hoehe));
  const b = Math.max(1, Math.round(breite * skala));
  const h = Math.max(1, Math.round(hoehe * skala));
  try {
    const flaeche = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
    flaeche.width = b;
    flaeche.height = h;
    const ctx = flaeche.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(quelle, 0, 0, b, h);
    const d = ctx.getImageData(0, 0, b, h).data; // wirft bei verschmutzter Leinwand
    let durchsichtig = false;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] !== 255) {
        durchsichtig = true;
        break;
      }
    }
    return flaeche.toDataURL(durchsichtig ? 'image/png' : 'image/jpeg', JPEG_QUALITAET);
  } catch {
    return null;
  }
}

// Pruefbild und Standbild im selben Aufruf (kein await dazwischen): beide zeigen denselben Bildstand eines bewegten Bildes.
export function lesePixelMitStandbild(
  quelle: CanvasImageSource,
  breite: number,
  hoehe: number,
): { px: { dataUrl: string; breite: number; hoehe: number }; standbild: string | null } | null {
  const px = lesePixel(quelle, breite, hoehe);
  if (!px) return null;
  return { px, standbild: leseStandbild(quelle, breite, hoehe) };
}

// Kleine Probe ohne JPEG: zeichnet das Video auf 16 mal 16 und sagt, ob schon ein Bild da ist (Regel R5). 'unlesbar' bei einer Ausnahme.
export function videoBildProbe(el: HTMLVideoElement): 'bild' | 'leer' | 'unlesbar' {
  try {
    return probeLeer(el) ? 'leer' : 'bild';
  } catch {
    return 'unlesbar';
  }
}

// ---------- SVG auf dem Canvas-Weg (Lesung 17 R2-1) ----------

// Ein lesbares SVG (data:, blob:, gleicher Ursprung oder CORS) ging als Momentaufnahme ueber das Canvas zum Erkenner und damit an dessen
// Bewegungspruefung vorbei (src/erkenner/dekodiere.ts, svgMitBewegung): harmloser erster Zustand, freigegeben, spaeter etwas anderes.
// Darum gehen von einem SVG die Bytes statt der Pixel zum Erkenner (als SVG-Data-URL, art 'daten'); er prueft sie wie auf dem Url-Weg.
// Ein img zeigt ein SVG nur mit dem Typ image/svg+xml (Browser erraten SVG nie), darum genuegt der Typ als Merkmal.
// Ergebnis: Data-URL des SVG, 'kein' (kein SVG: Pixel lesen wie bisher), 'unklar' (Bytes nicht lesbar), 'zuGross' (nicht pruefbar).
export type SvgBefund = { dataUrl: string } | 'kein' | 'unklar' | 'zuGross';
export const SVG_BYTES_MAX = 4 * 1024 * 1024; // wie SVG_PRUEF_MAX im Erkenner: groesser gilt als nicht pruefbar
const SVG_DATA_URL_MAX = Math.ceil((SVG_BYTES_MAX * 4) / 3) + 1024; // Base64 plus Kopf
const SVG_FRIST_MS = 8000;

export function istSvgDataUrl(url: string): boolean {
  return /^data:\s*image\/svg\+xml\s*[;,]/i.test(url);
}

function alsDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, nein) => {
    const leser = new FileReader();
    leser.onload = () => (typeof leser.result === 'string' ? ok(leser.result) : nein(new Error('kein Text')));
    leser.onerror = () => nein(leser.error ?? new Error('FileReader'));
    leser.readAsDataURL(blob);
  });
}

export async function svgQuelle(url: string): Promise<SvgBefund> {
  if (/^data:/i.test(url)) {
    if (!istSvgDataUrl(url)) return 'kein';
    return url.length > SVG_DATA_URL_MAX ? 'zuGross' : { dataUrl: url };
  }
  if (!/^(blob|https?):/i.test(url)) return 'kein';
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), SVG_FRIST_MS);
  try {
    // http(s): meist aus dem Zwischenspeicher des Browsers; ist es kein SVG, wird nach dem Kopf abgebrochen (kein zweiter Download).
    const antwort = await fetch(url, { cache: 'force-cache', signal: abbruch.signal });
    if (!antwort.ok) return 'unklar';
    if (!/^\s*image\/svg\+xml/i.test(antwort.headers.get('content-type') ?? '')) {
      abbruch.abort();
      return 'kein';
    }
    const laenge = Number(antwort.headers.get('content-length') ?? '0');
    if (laenge > SVG_BYTES_MAX) {
      abbruch.abort();
      return 'zuGross';
    }
    const blob = await antwort.blob();
    if (blob.size > SVG_BYTES_MAX) return 'zuGross';
    // Typ erzwingen: der Erkenner erkennt das SVG am Typ der Data-URL.
    return { dataUrl: await alsDataUrl(new Blob([blob], { type: 'image/svg+xml' })) };
  } catch {
    return 'unklar';
  } finally {
    clearTimeout(uhr);
  }
}

// ---------- Art eines lesbaren Bildes (Regel R6-O3) ----------

// Ein Abruf je Bild entscheidet erst den SVG-Fall (wie svgQuelle), dann die Art: still (Pixel lesen wie bisher), bewegt (die Bytes als Daten-Adresse
// mit Typ gehen an den Erkenner), gross (bewegt oder offen, aber ueber der Grenze), unklar (Abruf scheitert: widerrufene blob:-Adresse, Frist).
export type BildBefund =
  | { art: 'svg'; svg: { dataUrl: string } | 'unklar' | 'zuGross' }
  | { art: 'still' }
  | { art: 'bewegt'; dataUrl: string }
  | { art: 'gross' }
  | { art: 'unklar' };

export async function bildQuelle(url: string): Promise<BildBefund> {
  if (/^data:/i.test(url)) {
    if (istSvgDataUrl(url)) return { art: 'svg', svg: url.length > SVG_DATA_URL_MAX ? 'zuGross' : { dataUrl: url } };
    const art = artAusDatenAdresse(url);
    if (art === 'bewegt') return { art: 'bewegt', dataUrl: url };
    return { art };
  }
  if (!/^(blob|https?):/i.test(url)) return { art: 'still' };
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), SVG_FRIST_MS);
  try {
    // Derselbe Abruf aus dem Zwischenspeicher wie bei svgQuelle: nach dem Kopf entscheidet er den SVG-Fall, sonst wird der Rumpf als Strom gelesen,
    // bis die Art feststeht (still bricht ab, bewegt liest den Rest).
    const antwort = await fetch(url, { cache: 'force-cache', signal: abbruch.signal });
    if (!antwort.ok) return { art: 'unklar' };
    const typ = antwort.headers.get('content-type') ?? '';
    if (/^\s*image\/svg\+xml/i.test(typ)) {
      const laenge = Number(antwort.headers.get('content-length') ?? '0');
      if (laenge > SVG_BYTES_MAX) {
        abbruch.abort();
        return { art: 'svg', svg: 'zuGross' };
      }
      const blob = await antwort.blob();
      if (blob.size > SVG_BYTES_MAX) return { art: 'svg', svg: 'zuGross' };
      return { art: 'svg', svg: { dataUrl: await alsDataUrl(new Blob([blob], { type: 'image/svg+xml' })) } };
    }
    let bytes: Uint8Array | null = null;
    if (antwort.body) {
      const leser = antwort.body.getReader();
      const befund = await leseBildArt(() => leser.read());
      if (befund.art === 'bewegt') bytes = befund.bytes;
      else {
        abbruch.abort(); // still oder gross: den Rest nicht laden
        return befund.art === 'still' ? { art: 'still' } : { art: 'gross' };
      }
    } else {
      // Ohne Strom (selten): ganz lesen, ueber der Grenze gross.
      const laenge = Number(antwort.headers.get('content-length') ?? '0');
      if (laenge > BEWEGT_BYTES_MAX) {
        abbruch.abort();
        return { art: 'gross' };
      }
      const roh = new Uint8Array(await antwort.arrayBuffer());
      if (roh.length > BEWEGT_BYTES_MAX) return { art: 'gross' };
      const befund = await leseBildArt(
        (() => {
          let gegeben = false;
          return async () => (gegeben ? { done: true } : ((gegeben = true), { done: false, value: roh }));
        })(),
      );
      if (befund.art === 'still') return { art: 'still' };
      if (befund.art === 'gross') return { art: 'gross' };
      bytes = befund.bytes;
    }
    const bildTyp = /^\s*image\//i.test(typ) ? typ.split(';')[0]!.trim() : bildTypRaten(bytes);
    return { art: 'bewegt', dataUrl: await alsDataUrl(new Blob([bytes as BlobPart], { type: bildTyp })) };
  } catch {
    return { art: 'unklar' };
  } finally {
    clearTimeout(uhr);
  }
}

// ---------- Anfrage ----------

let zaehler = 0;
const idPraefix = Math.random().toString(36).slice(2, 8);

export async function sendePruefe(
  quelle: Quelle,
  breite: number,
  hoehe: number,
  e: Einstellungen,
  rendern: boolean,
  packStand?: number,
  vorrang = false,
  // Nur der Bild-Weg verschmilzt Flaechen zu Huellen (Phase 11 E1); Video, Canvas und alle anderen Aufrufer lassen es aus.
  verschmelzen = false,
): Promise<AntwortPruefe> {
  const id = `${idPraefix}-${++zaehler}`;
  const angepasst = zonenAnpassung?.(e) ?? null;
  const nachricht: NachrichtErkennerPruefe = {
    ziel: 'erkenner',
    typ: 'pruefe',
    id,
    quelle,
    breite,
    hoehe,
    einstellungen: baueErkennerEinstellungen(e, presetWahl(e), {
      ...(angepasst?.zonen ? { zonen: angepasst.zonen } : {}),
      ...(packStand === undefined ? {} : { packStand }),
      ...(angepasst?.ganzVerdecken ? { ganzVerdecken: true } : {}),
    }),
    rendern,
    ...(vorrang ? { vorrang: true as const } : {}),
    ...(verschmelzen ? { verschmelzen: true as const } : {}),
  };
  // Zeitgrenze: ein haengender Erkenner (oder ein haengender Bildserver beim Nachladen) darf das Element nicht ewig offen halten.
  // Nach Ablauf gilt die Anfrage als Fehler; die Antwort, die vielleicht spaeter noch kommt, wird verworfen.
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const zeitgrenze = new Promise<'zeit'>((fertig) => {
    uhr = setTimeout(() => fertig('zeit'), ANTWORT_MAX_MS);
  });
  try {
    const antwort = (await Promise.race([browser.runtime.sendMessage(nachricht) as Promise<AntwortPruefe | undefined>, zeitgrenze])) as
      | AntwortPruefe
      | undefined
      | 'zeit';
    if (antwort === 'zeit') {
      vergissWecken();
      return { ok: false, id, fehler: 'Zeitgrenze' };
    }
    if (antwort && typeof antwort === 'object' && 'ok' in antwort) return antwort;
    vergissWecken();
    return { ok: false, id, fehler: 'keine Antwort' };
  } catch (fehler) {
    vergissWecken();
    return { ok: false, id, fehler: String((fehler as Error)?.message ?? fehler) };
  } finally {
    clearTimeout(uhr);
  }
}

// Herkunft der Seite fuer das Nachladen durch den Erkenner (Netzgrenze: oeffentlich nach privat gesperrt) und Referer-Wert.
// Sie kommt allein vom Ursprung des Dokuments (window.origin: auch in about:blank-, blob:- und srcdoc-Frames der echte, geerbte Ursprung),
// NIE aus document.baseURI: die Seite bestimmt <base href> selbst und koennte sich sonst als Seite im Heimnetz ausgeben.
// Ist der Ursprung undurchsichtig (data:, sandbox ohne allow-same-origin), kommt "null" statt einer leeren Zeichenkette: der Erkenner
// behandelt das als oeffentliche Seite (private Ziele bleiben gesperrt, es wird kein Referer gesetzt). Eine leere Zeichenkette hiesse
// dort "kein Seitenbezug" und bleibt Absendern ohne Tab vorbehalten.
export function refererDerSeite(): string {
  try {
    const ursprung = window.origin || location.origin;
    return ursprung && ursprung !== 'null' && /^https?:\/\//i.test(ursprung) ? `${ursprung}/` : 'null';
  } catch {
    return 'null';
  }
}

// ---------- Zwischenspeicher: Schluessel -> Antwort (LRU, hoechstens 200 Eintraege und 20 MB Data-URLs) ----------

export class Zwischenspeicher {
  // Map haelt die Einfuegereihenfolge: vorn der am laengsten ungenutzte Eintrag.
  private readonly karte = new Map<string, AntwortPruefeOk>();
  private readonly unterwegs = new Map<string, Promise<AntwortPruefe | null>>();
  private bytes = 0;

  private static groesse(antwort: AntwortPruefeOk): number {
    return (antwort.bild?.length ?? 0) + (antwort.standbild?.length ?? 0) + 512;
  }

  // Ein Treffer rueckt den Eintrag ans Ende (zuletzt benutzt).
  hole(schluessel: string): AntwortPruefeOk | undefined {
    const antwort = this.karte.get(schluessel);
    if (antwort) {
      this.karte.delete(schluessel);
      this.karte.set(schluessel, antwort);
    }
    return antwort;
  }

  lege(schluessel: string, antwort: AntwortPruefeOk): void {
    const alt = this.karte.get(schluessel);
    if (alt) this.bytes -= Zwischenspeicher.groesse(alt);
    this.karte.delete(schluessel);
    this.karte.set(schluessel, antwort);
    this.bytes += Zwischenspeicher.groesse(antwort);
    while (this.karte.size > 1 && (this.karte.size > ZWISCHENSPEICHER_MAX || this.bytes > ZWISCHENSPEICHER_BYTES)) {
      const aeltester = this.karte.keys().next().value;
      if (aeltester === undefined) break;
      this.bytes -= Zwischenspeicher.groesse(this.karte.get(aeltester)!);
      this.karte.delete(aeltester);
    }
  }

  // Gleiche Anfrage nur einmal gleichzeitig; weitere Aufrufer haengen sich an dieselbe Anfrage.
  einmal(schluessel: string, start: () => Promise<AntwortPruefe | null>): Promise<AntwortPruefe | null> {
    const laeuft = this.unterwegs.get(schluessel);
    if (laeuft) return laeuft;
    const p = start().finally(() => {
      if (this.unterwegs.get(schluessel) === p) this.unterwegs.delete(schluessel);
    });
    this.unterwegs.set(schluessel, p);
    return p;
  }

  leere(): void {
    this.karte.clear();
    this.unterwegs.clear();
    this.bytes = 0;
  }
}

// ---------- Hintergrund-Ebenen ----------

// Teilt einen background-image-Wert an Kommas auf oberster Ebene (Klammern und Anfuehrungszeichen beachten).
export function zerlegeEbenen(wert: string): string[] {
  const ebenen: string[] = [];
  let tiefe = 0;
  let anf = '';
  let start = 0;
  for (let i = 0; i < wert.length; i++) {
    const z = wert[i];
    if (anf) {
      if (z === '\\') i++;
      else if (z === anf) anf = '';
    } else if (z === '"' || z === "'") anf = z;
    else if (z === '(') tiefe++;
    else if (z === ')') tiefe = Math.max(0, tiefe - 1);
    else if (z === ',' && tiefe === 0) {
      ebenen.push(wert.slice(start, i).trim());
      start = i + 1;
    }
  }
  const rest = wert.slice(start).trim();
  if (rest) ebenen.push(rest);
  return ebenen;
}

// Adresse aus einer Ebene der Form url(...), aufgeloest gegen die Basisadresse. null = keine url-Ebene.
export function urlAusEbene(ebene: string): string | null {
  const treffer = /^url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]*?))\s*\)$/i.exec(ebene.trim());
  if (!treffer) return null;
  const roh = (treffer[1] ?? treffer[2] ?? treffer[3] ?? '').replace(/\\(.)/g, '$1');
  if (!roh) return null;
  try {
    return new URL(roh, document.baseURI).href;
  } catch {
    return null;
  }
}

// Eine Ebene (Element der Kommaliste von background-image), zerlegt nach Adressen.
// adressen: aufgeloeste Adressen in der Ebene (url(...) oder image-set(...), auch -webkit-image-set).
// menge: die Ebene ist ein image-set (der Browser waehlt eine Adresse der Menge; geprueft werden alle, ein Treffer in einer verdeckt).
// unbekannt: die Ebene steckt eine Adresse in eine Bildfunktion, die dieser Zerleger nicht kennt (cross-fade, image, ...): wird verdeckt statt frei.
// Verlaeufe und Schluesselwoerter ohne Adresse haben weder Adressen noch unbekannt.
export interface EbenenInfo {
  adressen: string[];
  menge: boolean;
  unbekannt: boolean;
}

const VERLAUF_NAME = /^(?:-(?:webkit|moz|o|ms)-)?(?:repeating-)?(?:linear|radial|conic)-gradient$/i;
const MENGE_NAME = /^(?:-webkit-)?image-set$/i;

// Index der schliessenden Klammer zur Klammer bei `auf` (Anfuehrungszeichen und Escapes beachten); -1 = nicht geschlossen.
function schliessende(text: string, auf: number): number {
  let tiefe = 0;
  let anf = '';
  for (let i = auf; i < text.length; i++) {
    const z = text[i];
    if (anf) {
      if (z === '\\') i++;
      else if (z === anf) anf = '';
    } else if (z === '"' || z === "'") anf = z;
    else if (z === '(') tiefe++;
    else if (z === ')' && --tiefe === 0) return i;
  }
  return -1;
}

function aufgeloest(roh: string): string | null {
  const r = roh.replace(/\\(.)/g, '$1');
  if (!r) return null;
  try {
    return new URL(r, document.baseURI).href;
  } catch {
    return null;
  }
}

// Erste Einheit eines Mengen-Eintrags: ein Text in Anfuehrungszeichen oder eine Funktion samt Klammern (url(...), linear-gradient(...)).
function ersteEinheit(eintrag: string): { text: string; zeichenkette: boolean } | null {
  const e = eintrag.trim();
  const q = e[0];
  if (q === '"' || q === "'") {
    for (let i = 1; i < e.length; i++) {
      if (e[i] === '\\') i++;
      else if (e[i] === q) return { text: e.slice(1, i), zeichenkette: true };
    }
    return null;
  }
  const auf = e.indexOf('(');
  if (auf <= 0) return null;
  const zu = schliessende(e, auf);
  return zu < 0 ? null : { text: e.slice(0, zu + 1), zeichenkette: false };
}

export function analysiereEbene(ebene: string, tiefe = 0): EbenenInfo {
  const info: EbenenInfo = { adressen: [], menge: false, unbekannt: false };
  const e = ebene.trim();
  const m = /^([a-z-]+)\(/i.exec(e);
  if (!m) return info; // none, Schluesselwort: keine Adresse
  const name = m[1]!;
  const zu = schliessende(e, m[0].length - 1);
  if (zu < 0 || tiefe > 4) {
    info.unbekannt = /url\(|src\(|["']/i.test(e);
    return info;
  }
  const innen = e.slice(m[0].length, zu);
  if (/^url$/i.test(name)) {
    const u = urlAusEbene(e);
    if (u) info.adressen.push(u);
    return info;
  }
  if (VERLAUF_NAME.test(name)) return info;
  if (MENGE_NAME.test(name)) {
    info.menge = true;
    for (const eintrag of zerlegeEbenen(innen)) {
      const einheit = ersteEinheit(eintrag);
      if (!einheit) {
        if (/url\(|src\(|["']/i.test(eintrag)) info.unbekannt = true;
        continue;
      }
      if (einheit.zeichenkette) {
        const u = aufgeloest(einheit.text);
        if (u) info.adressen.push(u);
        else info.unbekannt = true;
        continue;
      }
      const sub = analysiereEbene(einheit.text, tiefe + 1);
      info.adressen.push(...sub.adressen);
      if (sub.unbekannt) info.unbekannt = true;
    }
    return info;
  }
  // Unbekannte Bildfunktion (cross-fade, image, element ...): steckt eine Adresse darin, wird verdeckt.
  if (/url\(|src\(|["']/i.test(innen)) info.unbekannt = true;
  return info;
}

const PRUEFBAR = /^(https?|data|blob):/i;

// Kurzform einer Adresse im Schluessel: eine data:-Adresse geht nicht in voller Laenge ein (sie kann Hunderte Kilobyte lang sein), sondern als
// data#<Laenge>#<zwei unabhaengige 32-Bit-Summen ueber die ganze Zeichenkette>.
function kurzAdresse(a: string): string {
  if (!/^data:/i.test(a)) return a;
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < a.length; i++) {
    const c = a.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + c + i) >>> 0;
  }
  return `data#${a.length}#${h1.toString(16)}${h2.toString(16)}`;
}

// Vergleichsschluessel eines berechneten background-image-Werts fuer den Klassen-Sucher (Regel R6-O4): die geordnete Liste der pruefbaren Teile,
// je Ebene ihre pruefbaren Adressen (image-set: alle der Menge, in eckigen Klammern) oder die Marke ?unbekannt (unbekannte Bildfunktion mit Adresse),
// Ebenen durch Zeilenumbruch getrennt. Verlaeufe, Schluesselwoerter und alles ohne Adresse gehen nicht ein: ein anderer Verlauf aendert den
// Schluessel nicht. Leer = nichts Pruefbares. Der Schleier merkt diesen Schluessel (z.klasseWert) und der Sucher bildet ihn mit derselben Funktion.
export function klasseSchluessel(wert: string): string {
  if (!wert || wert === 'none') return '';
  const teile: string[] = [];
  for (const ebene of zerlegeEbenen(wert)) {
    const info = analysiereEbene(ebene);
    const urls = info.adressen.filter((a) => PRUEFBAR.test(a)).map(kurzAdresse);
    const t = urls.length ? (info.menge ? `[${urls.join('|')}]` : urls[0]!) : '';
    const u = info.unbekannt ? '?unbekannt' : '';
    if (t || u) teile.push(t + u);
  }
  return teile.join('\n');
}

// Hat der berechnete background-image-Wert eine Ebene, die geprueft oder verdeckt werden muss (pruefbare Adresse oder unbekannte Bildfunktion mit Adresse)?
export function hatPruefbareEbene(wert: string): boolean {
  if (!wert || wert === 'none') return false;
  for (const ebene of zerlegeEbenen(wert)) {
    const info = analysiereEbene(ebene);
    if (info.unbekannt || info.adressen.some((a) => PRUEFBAR.test(a))) return true;
  }
  return false;
}
