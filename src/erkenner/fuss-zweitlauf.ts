// Zweiter Durchgang fuer Fuesse (Fund F4, Entscheidung 313): reine Logik ohne onnxruntime, ohne DOM, ohne `browser`.
// Findet 320n bei zwei Sohlen oft nur eine (die andere liegt knapp unter der Schwelle), laeuft das Modell ein zweites Mal auf einem
// Ausschnitt um jeden gefundenen Fuss. Die neuen Fuss-Treffer kommen zu den bestehenden DAZU; in keinem Zustand darf weniger verdeckt sein
// als ohne den zweiten Durchgang. Dieses Modul rechnet nur die Ausschnitte, die Rueckrechnung der Treffer, die Doppelungspruefung und den
// Waechter "nur dazu"; den Modelllauf selbst und die Verdrahtung macht erkenner.ts.

import type { Einstellungen } from '../einstellungen';
import { presetDef } from '../preset-def.ts';
import type { AnyKennung } from '../presets.ts';
import type { Box, Flaeche, Treffer } from '../nachrichten';
import { iou, NMS_IOU } from './modell.ts';
import { begrenzeBox, berechneBildFlaechen } from './zonen.ts';

// Rand des Ausschnitts je Seite links und rechts, mal Breite des Fuss-Treffers.
// Rand oben und unten, mal Hoehe des Fuss-Treffers. Beide Zahlen sind gemessen (Nacht 7. auf 8.12.2026, raender-chromium.md und raender-node.md, 20 Saetze, 81 Bilder):
// mit 1,0 und 0,2 bekommen alle drei im ersten Durchgang offenen Sohlen der Reihe A einen Treffer ueber 0,25 (0,341, 0,634, 0,317; mit 1,25 und 0,5 waren es 0,183,
// 0,657, 0,35), bei Schwelle 0,25 bleiben 5 statt 8 Sohlen unter 90 Prozent Deckung, und die zusaetzliche Flaeche auf Bildern mit bedeckten Fuessen faellt von 15 auf 0
// Prozentpunkte. Seitlich unter 1,0 reicht der Ausschnitt nicht bis zur zweiten Sohle.
export const FUSS_RAND_SEITE = 1.0;
export const FUSS_RAND_HOCH = 0.2;
// So viele Ausschnitte laufen je Bild hoechstens (jeder kostet einen Lauf des Modells).
export const FUSS_MAX_AUSSCHNITTE = 3;
// Ein Ausschnitt lohnt nur, wenn die laengste Seite des Bildes mindestens um diesen Faktor groesser ist als die laengste Seite des Ausschnitts
// (sonst sieht das Modell kaum mehr als im ersten Durchgang).
export const FUSS_MIN_GEWINN = 1.25;
// Zwei Ausschnitte werden einer, wenn ihre Schnittflaeche mehr als dieser Anteil des kleineren Ausschnitts ist.
export const FUSS_AUSSCHNITT_GLEICH = 0.5;
// Ein Ausschnitt, dessen laengere Seite (nach Rand, Begrenzung auf das Bild und Zusammenfuehren) kleiner ist, faellt weg: ein winziger Ausschnitt wuerde auf
// 320 Punkte hochskaliert, das kostet einen Lauf und liefert eher Fehltreffer als Fuesse.
export const FUSS_MIN_SEITE = 64;

export interface FussEinstellung {
  randSeite: number;
  randHoch: number;
  maxAusschnitte: number;
  minGewinn: number;
  gleich: number;
  minSeite: number;
}

export const FUSS_STANDARD: Readonly<FussEinstellung> = Object.freeze({
  randSeite: FUSS_RAND_SEITE,
  randHoch: FUSS_RAND_HOCH,
  maxAusschnitte: FUSS_MAX_AUSSCHNITTE,
  minGewinn: FUSS_MIN_GEWINN,
  gleich: FUSS_AUSSCHNITT_GLEICH,
  minSeite: FUSS_MIN_SEITE,
});

function schnitt(a: Box, b: Box): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  return x2 <= x1 || y2 <= y1 ? 0 : (x2 - x1) * (y2 - y1);
}

function umschliessend(a: Box, b: Box): Box {
  const x1 = Math.min(a[0], b[0]);
  const y1 = Math.min(a[1], b[1]);
  const x2 = Math.max(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.max(a[1] + a[3], b[1] + b[3]);
  return [x1, y1, x2 - x1, y2 - y1];
}

interface Kandidat {
  box: Box;
  score: number;
}

// Die Ausschnitte fuer den zweiten Durchgang. Alle Treffer der Zone `feet` zaehlen (sichtbar und bedeckt). Je Treffer ein Rechteck mit
// Raendern, auf das Bild begrenzt (ganze Pixel); Rechtecke, die sich zu mehr als `gleich` des kleineren schneiden, werden bis zum Fixpunkt zur
// umschliessenden Box; Ausschnitte ohne Gewinn fallen weg; hoechstens `maxAusschnitte`. Reihenfolge: hoechster Treffer-Wert zuerst, bei
// Gleichstand die kleinere x-, dann die kleinere y-Koordinate. Ohne Fuss-Treffer: leere Liste.
export function fussAusschnitte(
  treffer: readonly Treffer[],
  breite: number,
  hoehe: number,
  einstellung: Partial<FussEinstellung> = {},
): Box[] {
  const s: FussEinstellung = { ...FUSS_STANDARD, ...einstellung };
  let liste: Kandidat[] = treffer
    .filter((t) => t.zone === 'feet')
    .map((t) => ({
      box: begrenzeBox(
        t.box[0] - s.randSeite * t.box[2],
        t.box[1] - s.randHoch * t.box[3],
        t.box[2] * (1 + 2 * s.randSeite),
        t.box[3] * (1 + 2 * s.randHoch),
        breite,
        hoehe,
      ),
      score: t.score,
    }));
  // Zusammenfuehren bis zum Fixpunkt: jedes Paar, das sich genug schneidet, wird ersetzt durch die umschliessende Box (hoechster Wert bleibt).
  for (let geaendert = true; geaendert; ) {
    geaendert = false;
    suche: for (let i = 0; i < liste.length; i++) {
      for (let j = i + 1; j < liste.length; j++) {
        const a = liste[i]!;
        const b = liste[j]!;
        const kleiner = Math.min(a.box[2] * a.box[3], b.box[2] * b.box[3]);
        if (schnitt(a.box, b.box) > s.gleich * kleiner) {
          liste = liste.filter((_, k) => k !== i && k !== j);
          liste.push({ box: umschliessend(a.box, b.box), score: Math.max(a.score, b.score) });
          geaendert = true;
          break suche;
        }
      }
    }
  }
  const bildSeite = Math.max(breite, hoehe);
  return liste
    .filter((k) => Math.max(k.box[2], k.box[3]) >= s.minSeite)
    .filter((k) => bildSeite >= s.minGewinn * Math.max(k.box[2], k.box[3]))
    .sort((p, q) => q.score - p.score || p.box[0] - q.box[0] || p.box[1] - q.box[1])
    .slice(0, Math.max(0, s.maxAusschnitte))
    .map((k) => k.box);
}

// Treffer in Koordinaten des Ausschnitts auf Koordinaten des ganzen Bildes bringen (Ursprung des Ausschnitts dazu), auf das Bild begrenzt.
// Alle anderen Felder bleiben, wie sie sind.
export function verschiebeTreffer(treffer: readonly Treffer[], ausschnitt: Box, breite: number, hoehe: number): Treffer[] {
  return treffer.map((t) => ({
    ...t,
    box: begrenzeBox(t.box[0] + ausschnitt[0], t.box[1] + ausschnitt[1], t.box[2], t.box[3], breite, hoehe),
  }));
}

// Aus den Kandidaten (schon in Bildkoordinaten) die neuen Fuss-Treffer: nur Zone `feet`. Gegenueber einem BESTEHENDEN Fuss-Treffer entfaellt ein
// Kandidat nur, wenn die IoU ueber NMS_IOU liegt UND der bestehende Treffer einen Wert hat, der mindestens so hoch ist wie der des Kandidaten.
// Hat der Kandidat den hoeheren Wert, bleibt er als zusaetzlicher Treffer (der bestehende bleibt ohnehin unveraendert). Unter den Kandidaten
// gilt NMS nach Wert: hoechster zuerst, IoU ueber NMS_IOU zu einem schon angenommenen Kandidaten heisst weg. Ergebnis: Wert absteigend, bei
// Gleichstand Reihenfolge der Eingabe; die Reihenfolge von `bestehend` ist ohne Wirkung.
// Grund: die Schwelle der Nutzerin wirkt (Einstellungsseite, Vorschau) als reiner Filter `score >= schwelle` auf Treffer, die bei der festen
// Schwelle 0,10 gerechnet wurden. Keine Regel des zweiten Durchgangs darf von dieser Schwelle abhaengen, und ein im Ausschnitt sicher
// gefundener Fuss darf nicht an einem schwachen Treffer des ersten Durchgangs haengen, der bei hoeherer Schwelle wegfaellt.
export function neueFussTreffer(bestehend: readonly Treffer[], kandidaten: readonly Treffer[]): Treffer[] {
  const vorhanden = bestehend.filter((t) => t.zone === 'feet');
  const angenommen: Treffer[] = [];
  const geordnet = kandidaten
    .map((t, i) => ({ t, i }))
    .filter((k) => k.t.zone === 'feet')
    .sort((p, q) => q.t.score - p.t.score || p.i - q.i);
  for (const { t } of geordnet) {
    const vonBestehendem = vorhanden.some((b) => iou(t.box, b.box) > NMS_IOU && b.score >= t.score);
    if (!vonBestehendem && angenommen.every((a) => iou(t.box, a.box) <= NMS_IOU)) angenommen.push(t);
  }
  return angenommen;
}

function wertGleich(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => wertGleich((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function liegtIn(innen: Box, aussen: Box): boolean {
  return innen[0] >= aussen[0] && innen[1] >= aussen[1] && innen[0] + innen[2] <= aussen[0] + aussen[2] && innen[1] + innen[3] <= aussen[1] + aussen[3];
}

// Gedeckt heisst: in `mit` steht eine Flaeche mit allen Feldern gleich, oder die `box` der Flaeche liegt ganz in der `box` EINER Flaeche aus `mit`, die ihre ganze
// Box deckt. Nicht voll gemalt werden eine gedrehte Flaeche (Feld `balken`) und Mias Gesicht (Rechteck mit runden Ecken, `stile.ts`, ausserdem kann das Patch-Bild
// durchsichtige Stellen haben): sie decken ihre Box nicht und gelten nur bei Gleichheit. Alle anderen Behandlungen fuellen ihre Box ganz (Sticker: deckende Flaeche).
// Im Zweifel nimmt der Waechter lieber einmal zu oft den Rueckweg.
function fuelltBox(m: Flaeche): boolean {
  return m.balken === undefined && m.behandlung !== 'mia-gesicht';
}

function istGedeckt(f: Flaeche, mit: readonly Flaeche[]): boolean {
  return mit.some((m) => wertGleich(f, m) || (fuelltBox(m) && liegtIn(f.box, m.box)));
}

// Der Waechter fuer "nur dazu". `basis`: Flaechen aus den Treffern des ersten Durchgangs. `mit`: Flaechen aus allen Treffern. `zusatz`: die allein
// aus den neuen Fuss-Treffern gerechneten Flaechen. Ist jede Flaeche von `basis` in `mit` gedeckt, gilt `mit`; sonst `basis` und `zusatz`
// nebeneinander (das Zusammenfuehren und Verschmelzen hat dann etwas verschluckt, `basis` bleibt unberuehrt, es wird nur dazugelegt).
// Warum es den Waechter braucht: das Zusammenfuehren und Verschmelzen in zonen.ts ist nicht monoton. Zwei Gruende sind belegt: (1) die Schluck-Regel
// (SCHLUCK_ANTEIL): ein durch einen neuen Fuss gewachsener Fuss kann zu mehr als 0,8 in einem Kopf oder Gesicht liegen und wird dann ganz weggelassen;
// (2) die Reihenfolge beim Zusammenfuehren: ein neuer Fuss aendert, welche Boxen sich wann vereinigen, und der Sicherheitsrand ist relativ zur Boxgroesse,
// so kann eine Flaeche kleiner herauskommen als die der Basis (gefunden mit Rand 0,5 und ohne Kopfzone, also ganz ohne Schluck-Regel).
export function flaechenNurDazu(basis: readonly Flaeche[], mit: readonly Flaeche[], zusatz: readonly Flaeche[]): Flaeche[] {
  return basis.every((f) => istGedeckt(f, mit)) ? (mit as Flaeche[]) : [...basis, ...zusatz];
}

type FlaechenEinstellung = Pick<Einstellungen, 'zonen' | 'rand'> & { preset?: AnyKennung; custom?: unknown; augenbalken?: boolean };

// Die Flaechen eines Bildes mit dem zweiten Durchgang, die eine Stelle, an der der Erkenner Flaechen rechnet. `alleErster`: Treffer des ersten Durchgangs
// samt YuNet, `neu`: die neuen Fuss-Treffer, `rohTreffer` und die uebrigen Parameter wie bei `berechneBildFlaechen`. Ohne neue Treffer gilt genau die
// Rechnung des ersten Durchgangs. Sonst der Waechter (`flaechenNurDazu`): das Zusammenfuehren und Verschmelzen in zonen.ts ist nicht monoton (eine durch
// einen neuen Fuss gewachsene Box kann von der Schluck-Regel in einem Kopf verschluckt werden), darum gilt das Ergebnis mit den neuen Treffern nur, wenn es
// jede Flaeche des ersten Durchgangs noch deckt; sonst werden die Flaechen der neuen Treffer allein neben die des ersten Durchgangs gelegt.
export function bildFlaechenNurDazu(
  alleErster: readonly Treffer[],
  neu: readonly Treffer[],
  rohTreffer: readonly Treffer[],
  einstellungen: FlaechenEinstellung,
  ganzVerdecken: boolean,
  breite: number,
  hoehe: number,
  verschmelzen: boolean,
): Flaeche[] {
  const basis = berechneBildFlaechen(alleErster, rohTreffer, einstellungen, ganzVerdecken, breite, hoehe, verschmelzen);
  if (neu.length === 0) return basis;
  const mit = berechneBildFlaechen([...alleErster, ...neu], rohTreffer, einstellungen, ganzVerdecken, breite, hoehe, verschmelzen);
  const zusatz = berechneBildFlaechen(neu, [], einstellungen, false, breite, hoehe, verschmelzen);
  return flaechenNurDazu(basis, mit, zusatz);
}

// Laeuft der zweite Durchgang? Wenn die Zone `feet` an ist, oder wenn das gewaehlte Preset ganze Personen deckt (dort gehen die Kaestchen aller Treffer
// in die Huelle der Person ein, auch bei ausgeschaltetem `feet`).
export function brauchtFussZweitlauf(einstellungen: Pick<Einstellungen, 'zonen'> & { preset?: AnyKennung; custom?: unknown; augenbalken?: boolean }): boolean {
  return einstellungen.zonen.feet.an || !!presetDef(einstellungen).gewaehlt.person;
}

// Laeuft der zweite Durchgang bei dieser Pruefung? Nur im Bild-Weg: `verschmelzen` ist laut Vertrag (nachrichten.ts) das Zeichen des Bild-Wegs, und nur er soll den zweiten Durchgang
// bekommen. Fund F4 und Entscheidung 313 stammen aus Bildern; im Zonen-Video verschmolzen die Fuss-Spuren im kleinen Film mit einem Ausschnitt zu einer Huelle ueber fast die ganze Person
// (gemessen 8 von 8 Laeufen), dazu kostet jeder Ausschnitt je laufender Video-Pruefung rund 56 ms. Der Erkenner kann die erste Pruefung eines Videos (ohne `vorrang`) nicht von
// anderen unterscheiden, darum gilt das Zeichen des Bild-Wegs, nicht das des Videos: alle Video- und Canvas-Pruefungen bleiben bitgleich wie vor dem zweiten Durchgang. Nie bei
// animiertem SVG (dort deckt die Flaeche ohnehin alles).
export function laeuftFussZweitlauf(
  einstellungen: Pick<Einstellungen, 'zonen'> & { preset?: AnyKennung; custom?: unknown; augenbalken?: boolean },
  weg: { verschmelzen: boolean; vorrang: boolean; bewegtesSvg: boolean },
): boolean {
  return weg.verschmelzen && !weg.vorrang && !weg.bewegtesSvg && brauchtFussZweitlauf(einstellungen);
}

// ---------- Ablauf des zweiten Durchgangs ----------

// Was der Erkenner je Ausschnitt liefert: Treffer des Modells auf dem Ausschnitt bei der festen Schwelle, in Koordinaten des Ausschnitts, und die Zeiten.
export interface ZweitlaufLauf {
  treffer: Treffer[];
  vorMs: number;
  infMs: number;
  warteMs: number;
}

export interface ZweitlaufErgebnis {
  neu: Treffer[];
  vorMs: number;
  infMs: number;
  warteMs: number;
}

// Der Ablauf, rein und asynchron: `laufe(box)` kommt vom Erkenner (Tensor bauen, Modell laufen lassen, Treffer des Ausschnitts bei SCHWELLE_MIN). `ausloeser` sind die
// Treffer des ersten Durchgangs bei SCHWELLE_MIN, `schwelle` die der Nutzerin: sie wirkt nur als letzter Filter auf den gerundeten Wert des Treffers (wie die Vorschau).
// Ohne Ausschnitt wird `laufe` nie gerufen. Jeder Fehler (auch aus `laufe` beim zweiten oder dritten Ausschnitt) wird abgefangen: dann gilt leer, der erste Durchgang
// bleibt allein, die bis dahin gemessenen Zeiten bleiben.
export async function zweiterDurchgang(
  ausloeser: readonly Treffer[],
  breite: number,
  hoehe: number,
  schwelle: number,
  laufe: (box: Box) => Promise<ZweitlaufLauf>,
  einstellung: Partial<FussEinstellung> = {},
): Promise<ZweitlaufErgebnis> {
  let vorMs = 0;
  let infMs = 0;
  let warteMs = 0;
  try {
    const ausschnitte = fussAusschnitte(ausloeser, breite, hoehe, einstellung);
    const kandidaten: Treffer[] = [];
    for (const box of ausschnitte) {
      const r = await laufe(box);
      vorMs += r.vorMs;
      infMs += r.infMs;
      warteMs += r.warteMs;
      kandidaten.push(...verschiebeTreffer(r.treffer, box, breite, hoehe));
    }
    // Die Doppelungspruefung laeuft gegen ALLE Ausloeser bei der festen Schwelle, nicht gegen die nach der Nutzerin gefilterten, und der Filter der Nutzerin kommt zuletzt:
    // das ist gleichwertig mit "erst filtern" (ein Kandidat entfaellt nur gegen einen Ausloeser mit mindestens gleichem Wert, liegt der Kandidat ueber der Schwelle, liegt
    // der Ausloeser es auch), aber es haelt jede Regel unabhaengig von der Schwelle. Nicht "vereinfachen".
    const neu = neueFussTreffer(ausloeser, kandidaten).filter((t) => t.score >= schwelle);
    return { neu, vorMs, infMs, warteMs };
  } catch (err) {
    console.warn('Erkenner: zweiter Durchgang fuer Fuesse fehlgeschlagen, es gilt der erste Durchgang allein', err);
    return { neu: [], vorMs, infMs, warteMs };
  }
}

// Zeiten der Antwort mit dem zweiten Durchgang: Tensorbau zu `vor`, Wartezeit zu `warte`, Rechenzeit zu `inf`. Die Wanduhr der Pruefung enthaelt den zweiten Durchgang
// schon in `nach`, darum wird er dort abgezogen (nie unter null): so zaehlt er weder doppelt noch gar nicht.
export function zeitenMitZweitlauf(
  basis: { vor: number; warte: number; inf: number; nach: number },
  zweit: { vorMs: number; infMs: number; warteMs: number },
): { vor: number; warte: number; inf: number; nach: number } {
  return {
    vor: basis.vor + zweit.vorMs,
    warte: basis.warte + zweit.warteMs,
    inf: basis.inf + zweit.infMs,
    nach: Math.max(0, basis.nach - zweit.vorMs - zweit.warteMs - zweit.infMs),
  };
}
