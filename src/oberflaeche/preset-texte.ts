// Texte zur Preset-Wahl, gemeinsam fuer Einstellungsseite, Popup und Einstieg (ZENSUR-PRESETS-BAUPLAN). Reine Funktionen.
import { CUSTOM_ID, CUSTOM_NAME, FREI_OHNE_PACK, GRUPPEN_NAMEN, PERSON_GRENZE, packGenuegt, type AnyKennung, type PresetDef, type PresetGruppe } from '../presets.ts';
import { BAUKASTEN_TEXTE, PACK_STILE_TEXTE } from './bedienung-texte.ts';
import { gespeichertGesperrt } from './baukasten.ts';
import { presetDefFuerKennung, presetKatalog, wahlBleibt } from '../preset-def.ts';
import type { PackKurz } from '../pack/vertrag';
import {
  HINWEIS_PACK_OHNE_PATCH,
  HINWEIS_PACK_OHNE_STICKER,
  HINWEIS_MIA_PACK_FEHLT,
  HINWEIS_PACK_STILE,
  HINWEIS_WAHL_BLEIBT,
  HINWEIS_ZONEN_MIA,
  HINWEIS_ZONEN_ZENSURBALKEN,
} from './gemeinsam.ts';

// Satz zum gewaehlten (wirksamen) Preset: sein Satz, bei Mia-Presets mit Pack die Zahl der Bilder, bei "Ganze Person" die Grenze.
// `gesichtBilder`: Zahl der Patch-Bilder mit gefundenem Gesicht (nach fertigem Scan), null solange sie unbekannt ist oder ohne Pack.
export function presetSatz(gilt: AnyKennung, mitPack: boolean, gesichtBilder: number | null): string {
  const d = presetDefFuerKennung(gilt);
  if (d.person) return `${d.satz} ${PERSON_GRENZE}`;
  if (d.gesicht === 'mia-gesicht' && mitPack) {
    return `${d.satz} I choose my face from ${gesichtBilder !== null && gesichtBilder > 0 ? (gesichtBilder === 1 ? '1 picture' : `${gesichtBilder} pictures`) : 'the pictures'} in your Mia Pack.`;
  }
  return d.satz;
}

// Hinweis zum Pack unter der Wahl, wenn Presets gesperrt sind (mit meinem Gesicht: kein Patch-Bild im Pack; mit Stickern: keine Sticker im Pack); sonst ''.
// Fehlt das Pack ganz, sagt ein Satz alles. `braucht`: das gewaehlte Preset (Feld `braucht` der Definition), dann steht nur der Hinweis dazu (Popup); ohne Angabe
// stehen beide, wo beide zutreffen (Einstellungsseite und Einstieg zeigen alle Karten). Ohne Pack und ohne Angabe nennt der Hinweis dazu die Stile, die ohne Pack gesperrt sind
// (Whole person, Words, Custom, Demo).
export function packHinweis(mitPatch: boolean, pack: PackKurz | null | undefined, mitSticker = true, braucht?: 'pack' | 'sticker' | null): string {
  if (braucht === 'pack') mitSticker = true;
  else if (braucht === 'sticker') mitPatch = true;
  if (!pack && !(mitPatch && mitSticker)) return braucht === undefined ? `${HINWEIS_MIA_PACK_FEHLT} ${HINWEIS_PACK_STILE}` : HINWEIS_MIA_PACK_FEHLT;
  return [mitPatch ? '' : HINWEIS_PACK_OHNE_PATCH, mitSticker ? '' : HINWEIS_PACK_OHNE_STICKER].filter((t) => t !== '').join(' ');
}

// Hinweise bei den Zonen je Preset, getrennt nach Gewicht (E4t W5): `nie` sagt, dass etwas NICHT verdeckt wird (Mias Gesicht: Eyes und Mouth legen nichts
// dazu), und wird nie verdraengt; `gewoehnlich` ist der gewoehnliche Hinweis (Censor bars). '' wenn die Schalter ganz normal gelten.
export function zonenHinweisTeile(gilt: AnyKennung): { nie: string; gewoehnlich: string } {
  const d = presetDefFuerKennung(gilt);
  if (d.augen === 'balken-immer') return { nie: '', gewoehnlich: HINWEIS_ZONEN_ZENSURBALKEN };
  if (d.gesicht === 'mia-gesicht') return { nie: HINWEIS_ZONEN_MIA, gewoehnlich: '' };
  return { nie: '', gewoehnlich: '' };
}

// Hinweis bei den Zonen je Preset (der eine, der gilt); '' wenn die Schalter ganz normal gelten.
export function zonenHinweis(gilt: AnyKennung): string {
  const t = zonenHinweisTeile(gilt);
  return t.nie || t.gewoehnlich;
}

// Der Satz zum Stil im Popup (die Zeile unter dem Namen): ist der gewaehlte Stil gesperrt, steht der Hinweis zum Pack (ohne Pack dazu, was bis dahin gilt), sonst der Satz zum Stil.
// Custom (E6b, Ergaenzung der Leitung): ersetzt das Pack nur EINEN Baustein, sagt ein Satz genau das (auch wenn das Pack nur Sticker hat und Mias Gesicht fehlt, oder umgekehrt),
// nie "I use Mosaic" fuer den ganzen Stil. Rein, damit ein Einheitstest alle Lagen prueft. `gesperrt`: etwas des gewaehlten Stils gilt nicht (steuert den Hinweis zu Face).
export function popupStilText(a: {
  def: { gewaehlt: PresetDef; gilt: PresetDef };
  frei: boolean;
  mitSticker: boolean;
  pack: PackKurz | null | undefined;
  faceAn: boolean; // Zone Face an: nur dann wirkt der Baustein am Gesicht
  gesichterMit: number | null;
  bisDahin: string;
  // Demo R6: die gespeicherte Wahl ist ohne Pack nicht neu waehlbar und wirkt trotzdem (`wahlBleibt` in src/preset-def.ts). Fehlt der Wert, gilt er als falsch.
  wahlBleibt?: boolean;
}): { text: string; gesperrt: boolean } {
  const { def, frei, mitSticker, pack } = a;
  if (def.gewaehlt.mischung) {
    // derselbe reine Entscheid wie die Zeile Face (`gespeichertGesperrt`): ein ersetzter Baustein zaehlt nur, wenn er wirkt (das Gesicht nur bei Face an)
    const g = gespeichertGesperrt({ zonen: { face: { an: a.faceAn } }, augenbalken: false, custom: def.gewaehlt.mischung }, { mia: frei, sticker: mitSticker, packDa: pack != null });
    const teilGesperrt = g.face || g.flaeche;
    // Kein Baustein ersetzt und die Wahl bleibt (ohne Pack): der Satz R6 statt des Satzes zum Stil.
    if (!teilGesperrt && a.wahlBleibt === true) return { text: HINWEIS_WAHL_BLEIBT, gesperrt: false };
    return { text: teilGesperrt ? BAUKASTEN_TEXTE.gespeichertGesperrt : presetSatz(def.gilt.id, frei, a.gesichterMit), gesperrt: teilGesperrt };
  }
  const gesperrt = !packGenuegt(def.gewaehlt.braucht, frei, mitSticker);
  if (!gesperrt && a.wahlBleibt === true) return { text: HINWEIS_WAHL_BLEIBT, gesperrt: false }; // Whole person, Mosaic and words: die Wahl gilt weiter, nur das Waehlen braucht das Pack
  return { text: gesperrt ? packHinweis(frei, pack, mitSticker, def.gewaehlt.braucht) + (pack ? '' : a.bisDahin) : presetSatz(def.gilt.id, frei, a.gesichterMit), gesperrt };
}

// ---------- Look ohne Pack (Demo C1, P2 und R6): welche Karte in welcher Gruppe steht ----------
// Reine Rechnung, die Ansicht (presets-ansicht.ts, Option `demo`) baut danach. Mit Pack bleiben die Gruppen wie heute (mia, sticker, klassisch, person, dazu Custom).
export interface KartenGruppe {
  id: string; // Teil der Kennung des DOM-Knotens (`<praefix>-gruppe-<id>`)
  name: string;
  kennungen: readonly string[]; // Kennungen der Karten in der Reihenfolge der Anzeige (Custom steht als `custom`)
}

// Die drei Karten, die ohne Pack frei waehlbar sind: oben, in der Gruppe "Classic".
export function freieKartenOhnePack(): KartenGruppe {
  return { id: 'klassisch', name: GRUPPEN_NAMEN.klassisch, kennungen: [...FREI_OHNE_PACK] };
}

// Die zehn Pack-Stile (neun der zwoelf Karten und Custom) in ihren Gruppen unter der Ueberschrift "Needs the Mia Pack". Reihenfolge der Gruppen wie die Vorlage.
export function packGruppenOhnePack(): readonly KartenGruppe[] {
  const frei = new Set<string>(FREI_OHNE_PACK);
  const von = (g: PresetGruppe): string[] =>
    presetKatalog()
      .filter((d) => d.gruppe === g && !frei.has(d.id))
      .map((d) => d.id);
  return [
    { id: 'pack-klassisch', name: PACK_STILE_TEXTE.klassischMitWorten, kennungen: von('klassisch') },
    { id: 'pack-custom', name: BAUKASTEN_TEXTE.gruppe, kennungen: [CUSTOM_ID] },
    { id: 'pack-person', name: GRUPPEN_NAMEN.person, kennungen: von('person') },
    { id: 'pack-mia', name: GRUPPEN_NAMEN.mia, kennungen: von('mia') },
    { id: 'pack-sticker', name: GRUPPEN_NAMEN.sticker, kennungen: von('sticker') },
  ];
}

// Die Gruppen mit Pack (wie heute): die vier der Karten, Custom in "Your own mix".
export function gruppenMitPack(): readonly KartenGruppe[] {
  const gruppen: PresetGruppe[] = ['mia', 'sticker', 'klassisch', 'person'];
  return [
    ...gruppen.map((g) => ({ id: g, name: GRUPPEN_NAMEN[g], kennungen: presetKatalog().filter((d) => d.gruppe === g).map((d) => d.id) as readonly string[] })),
    { id: 'custom', name: BAUKASTEN_TEXTE.gruppe, kennungen: [CUSTOM_ID] },
  ];
}

// R6: welche Karte steht angehakt UND gesperrt da, mit dem Satz "You keep this style until you switch"? Nur ohne Pack und nur, wenn die gespeicherte Wahl ohne Pack nicht
// neu waehlbar ist und trotzdem wirkt (`wahlBleibt`): eine der Karten ausserhalb von "Classic" mit `braucht` null (Mosaic and words, Whole person) oder Custom. Ein gespeicherter
// Mia- oder Sticker-Stil ohne Pack wirkt als Mosaic: dort steht Mosaic angehakt und diese Funktion sagt null.
export function bleibtKarte(gespeichert: unknown, packDa: boolean): string | null {
  if (packDa || !wahlBleibt({ preset: gespeichert }, null)) return null;
  return typeof gespeichert === 'string' && gespeichert.startsWith('custom') ? CUSTOM_ID : (gespeichert as string);
}

// Name der Karte fuer Texte (Custom ist keine der zwoelf).
export const kartenName = (kennung: string): string => (kennung === CUSTOM_ID ? CUSTOM_NAME : presetDefFuerKennung(kennung).name);
