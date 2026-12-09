// Erstes Bild eines Videos (Regel R5): reine Entscheidungen ohne Browser und ohne Erkenner.
// Chromium meldet readyState 4 und loadeddata, bevor drawImage ein Bild zeichnen kann. Ein Lesen auf weisser Leinwand gaebe dann ein rein weisses
// Bild, der Erkenner fand nichts und ein stehendes Video wuerde frei. Darum gilt ein Lesen nur, wenn die Quelle etwas gezeichnet hat.

// Abstaende der Nachschau im Wartezustand: erst enge Stufen, danach ein fester Takt.
export const ERSTBILD_STUFEN_MS: readonly number[] = [50, 100, 200, 400];
export const ERSTBILD_TAKT_MS = 1000;

// Abstand bis zur n-ten Nachschau (0 = erste).
export function erstbildAbstandMs(nr: number): number {
  const n = Number.isFinite(nr) && nr > 0 ? Math.floor(nr) : 0;
  return ERSTBILD_STUFEN_MS[n] ?? ERSTBILD_TAKT_MS;
}

// Pixeldaten (RGBA) einer durchsichtig gebliebenen Leinwand: alle Alpha-Werte sind 0. Leere Daten gelten als "nichts gezeichnet".
export function nichtsGezeichnet(daten: ArrayLike<number>): boolean {
  if (!daten || daten.length < 4) return true;
  for (let i = 3; i < daten.length; i += 4) if (daten[i] !== 0) return false;
  return true;
}

export type NachschauEntscheidung = 'ende' | 'bildDa' | 'weiter' | 'weiterUnscharf';

export interface NachschauStand {
  // Gilt der Wartezustand noch (Schleier an, Generation gleich, Element im Dokument, nicht eingereiht, kein Urteil oder vorlaeufig)?
  gilt: boolean;
  // Ergebnis der Probe: bild, leer oder unlesbar.
  probe: 'bild' | 'leer' | 'unlesbar';
  // Zeit seit Beginn des Wartens.
  vergangenMs: number;
  // Frist bis zum vorlaeufig unscharfen Zeigen (Nachfrist, bei Autoplay die lange).
  fristMs: number;
  // load des Fensters ist da.
  geladen: boolean;
  // Das Video hat schon ein Urteil (auch ein vorlaeufiges zaehlt hier nicht als Urteil).
  hatUrteil: boolean;
}

// Was die Nachschau tut: ende (Zustand gilt nicht mehr), bildDa (neu bewerten), weiter (weiter warten) oder weiterUnscharf (weiter warten und jetzt vorlaeufig unscharf zeigen).
export function entscheideNachschau(s: NachschauStand): NachschauEntscheidung {
  if (!s.gilt) return 'ende';
  if (s.probe !== 'leer') return 'bildDa';
  if (s.vergangenMs >= s.fristMs && s.geladen && !s.hatUrteil) return 'weiterUnscharf';
  return 'weiter';
}

// Guertel gegen einen Kreislauf: sagte die Probe "Bild" und las die Pruefung trotzdem "leer", zaehlt das als Widerspruch. Ab dem dritten Widerspruch
// je Video und Generation beginnt kein neuer Wartezustand mehr, das Video wird vorlaeufig unscharf gezeigt.
export const ERSTBILD_WIDERSPRUECHE_MAX = 3;
export function entscheideBildfehlt(widersprueche: number): 'warte' | 'unscharf' {
  return widersprueche >= ERSTBILD_WIDERSPRUECHE_MAX ? 'unscharf' : 'warte';
}
