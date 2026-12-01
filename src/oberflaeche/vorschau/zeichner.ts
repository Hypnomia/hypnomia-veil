// Zeichner der Live-Vorschau (Phase 11 E5, V1, V3, V4, V9): laedt das Beispielbild aus der Erweiterung, wartet die Wort-Schrift ab, holt Gesicht, Sticker und Wort
// ueber dieselben Funktionen wie der Erkenner (src/erkenner/auswahl.ts) und malt mit `rendereZensur`. Gezeigt wird nur das Ergebnis als Data-Adresse; das Rohbild
// liegt nur als Bitmap im Speicher und ist nie sichtbar. Kein Erkenner, kein onnxruntime, kein Netz, keine offenen Blob-Adressen, nur lesend.
import { dekodiereBild } from '../../erkenner/dekodiere';
import { gesichterFuer, stickerFuer, woerterFuer } from '../../erkenner/auswahl';
import { hatTransparenz, kannAlpha, rendereZensur } from '../../erkenner/stile';
import { starteGesichtsScan } from '../../pack/patches';
import { rechneVorschau, type VorschauEingabe } from './rechnung';
import { kostprobeAdresse, type KostprobeRolle } from '../../kostprobe';
import { maleHerz, malePlatzhalterGesicht, maleKostprobeGesicht } from './platzhalter';

export interface ZeichenErgebnis {
  bild: string; // Data-Adresse (JPEG oder PNG wie beim Erkenner)
  // true: eine Flaeche sollte Mias Gesicht tragen, die Gesichtssuche der Patch-Bilder ist in dieser Seite aber (noch) nicht lesbar, es gilt der Ersatz.
  gesichtOffen: boolean;
  // true: mit diesen Einstellungen gibt es auf diesem Bild nichts zu verdecken (null Flaechen aus rechnung.ts), `bild` ist das unverdeckte Bild, ueber die Leinwand gelaufen
  // und als Data-Adresse geliefert (nie als Dateipfad der Erweiterung). Nur bei genau null Flaechen.
  offen: boolean;
}

// Kostprobe der Schau (Demo-Bauplan 322 K2): die beiden Bilder, die der Bau mitbringt (src/kostprobe.ts, nur Erweiterungsseiten). Die Rohdaten (Blob) merkt sich das Modul je Rolle,
// ein Fehlschlag wird nicht gemerkt. Jede Stoerung (Datei fehlt, Abruf scheitert, Bild nicht dekodierbar, Masse null) heisst `null`, dann malt die Schau den Platzhalter.
const kostprobeBlobs = new Map<KostprobeRolle, Promise<Blob | null>>();
function kostprobeBlob(rolle: KostprobeRolle): Promise<Blob | null> {
  let p = kostprobeBlobs.get(rolle);
  if (!p) {
    p = (async () => {
      try {
        const adresse = await kostprobeAdresse(rolle);
        if (!adresse) return null;
        const antwort = await fetch(adresse);
        return antwort.ok ? await antwort.blob() : null;
      } catch {
        return null;
      }
    })().then((blob) => {
      if (!blob) kostprobeBlobs.delete(rolle);
      return blob;
    });
    kostprobeBlobs.set(rolle, p);
  }
  return p;
}
async function ladeKostprobeBild(rolle: KostprobeRolle): Promise<ImageBitmap | null> {
  const blob = await kostprobeBlob(rolle);
  if (!blob) return null;
  try {
    const bm = await createImageBitmap(blob);
    if (bm.width > 0 && bm.height > 0) return bm;
    bm.close();
  } catch {
    // nicht dekodierbar: Platzhalter
  }
  return null;
}

// Bei null Flaechen kommt das Bild unverdeckt (`offen`), wie es die Erweiterung auf einer Seite liese. Wirft bei einem Fehler (Bild nicht ladbar), die Ansicht bleibt beim alten Bild.
export async function zeichneBeispiel(a: VorschauEingabe, adresse: string): Promise<ZeichenErgebnis> {
  const r = rechneVorschau(a);
  const offen = r.flaechen.length === 0;
  const antwort = await fetch(adresse);
  if (!antwort.ok) throw new Error('Beispielbild nicht ladbar');
  const blob = await antwort.blob();
  const bitmap = await dekodiereBild(blob, { breite: a.breite, hoehe: a.hoehe });
  let kostprobeSticker: ImageBitmap | null = null;
  try {
    // Das Arbeitsbild des Erkenners ist das Bild selbst, solange seine lange Seite nicht ueber 1600 liegt (die Beispielbilder sind 960 hoch).
    const b = bitmap.width;
    const h = bitmap.height;
    const e = r.e;
    // Mias Gesicht: die Suche in den Patch-Bildern liest in dieser Seite nur die Ablage des Erkenners (V3: kein YuNet hier). Erst lesen, dann waehlen.
    if (r.nutztGesicht) await starteGesichtsScan(r.packStand).catch(() => undefined);
    // Schau gesperrter Stile (E6b B8, Kostprobe K2): statt Mias Gesicht und der Sticker aus dem Pack die Kostprobe-Bilder des Baus, fehlt eines (oder scheitert Laden oder
    // Dekodieren), der gemalte Platzhalter, sonst derselbe Weg. Das Gesicht kommt immer als deckende Leinwand (erst Markenfarbe, dann das Bild), nie mit durchsichtigen Stellen.
    let platzGesicht: HTMLCanvasElement | null = null;
    let platzHerz: HTMLCanvasElement | ImageBitmap | null = null;
    if (r.schau) {
      const kostGesicht = await ladeKostprobeBild('gesicht');
      try {
        platzGesicht = kostGesicht ? maleKostprobeGesicht(kostGesicht) : null;
      } catch {
        platzGesicht = null;
      } finally {
        kostGesicht?.close();
      }
      platzGesicht ??= malePlatzhalterGesicht();
      kostprobeSticker = await ladeKostprobeBild('sticker');
      platzHerz = kostprobeSticker ?? maleHerz();
    }
    const gesichter = r.nutztGesicht
      ? await gesichterFuer(r.kennung, r.flaechen, r.packStand)
      : platzGesicht
        ? { bilder: r.flaechen.map((f) => (f.behandlung === 'mia-gesicht' ? { bild: platzGesicht as CanvasImageSource, ausschnitt: [0, 0, platzGesicht.width, platzGesicht.height] as [number, number, number, number] } : null)), freigeben: () => undefined }
        : null;
    const anzeigeSkala = 1;
    let sticker: Awaited<ReturnType<typeof stickerFuer>> | null = null;
    if (platzHerz) sticker = { bilder: r.flaechen.map((f) => (f.behandlung === 'sticker' || (f.behandlung === 'mia-gesicht' && f.ersatz === 'sticker') ? (platzHerz as CanvasImageSource) : null)), schluessel: r.flaechen.map((f) => `schau|${f.zone}|${f.box.join(',')}`), freigeben: () => undefined } as unknown as Awaited<ReturnType<typeof stickerFuer>>;
    try {
      if (r.nutztSticker) sticker = await stickerFuer(r.kennung, r.flaechen, r.packStand, anzeigeSkala);
    } catch {
      sticker = null;
    }
    try {
      // Woerter erst, wenn `VEIL Wort` wirklich geladen ist (V9): woerterFuer wartet darauf, sobald ein Wort gebraucht wird.
      // Schau: das Wort ist immer MIA (leere Themenwahl), nie aus dem Pack.
      const woerter = await woerterFuer(r.kennung, r.flaechen, r.schau ? [] : e.woerterThemen, r.packStand, r.gilt.id);
      const nurSchwarz = r.gilt.augen !== 'wie-koerper';
      const png = nurSchwarz && kannAlpha(blob.type) && hatTransparenz(bitmap, b, h);
      const bild = await rendereZensur(bitmap, b, h, r.flaechen, r.gilt.id, {
        anzeigeSkala,
        png,
        gesichter: gesichter?.bilder,
        woerter,
        sticker: sticker?.bilder,
        stickerSchluessel: sticker?.schluessel,
      });
      const gesichtOffen = !!gesichter && r.flaechen.some((f, i) => f.behandlung === 'mia-gesicht' && !gesichter.bilder[i]);
      return { bild, gesichtOffen, offen };
    } finally {
      gesichter?.freigeben();
      sticker?.freigeben();
    }
  } finally {
    kostprobeSticker?.close();
    bitmap.close();
  }
}
