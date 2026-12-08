// Texte der Demo-Oberflaeche der Einstellungsseite (Demo Runde C1, Demo-Bauplan 322 Abschnitt 8). Alles Entwuerfe, der Texter liest gegen. Vorhandene Saetze stehen NICHT noch
// einmal hier, sie werden wiederverwendet: STATUS_LEER, der Preis und "Get the Mia Pack" aus pack-texte.ts, HINWEIS_WAHL_BLEIBT aus gemeinsam.ts, SCHAU_TEXTE und
// PACK_STILE_TEXTE aus bedienung-texte.ts. Reine Daten (Einheitstests mit Node), nur Englisch in Mias Stimme, typografisches Apostroph, keine Gedankenstriche.
import { NAME_PACK, NAME_STIL, FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam.ts';
import { STATUS_LEER, TEXT_KAUF_PREIS, TEXT_KAUF_TITEL, TEXT_KNOPF_DATEI } from './pack-texte.ts';
import { SCHAU_TEXTE } from '../../src/oberflaeche/bedienung-texte.ts';

// Das Feld "Mia Pack" auf der Uebersicht (nur ohne Pack, P3).
export const PACK_FELD_TEXTE = {
  titel: NAME_PACK,
  status: STATUS_LEER,
  preis: TEXT_KAUF_PREIS,
  kaufen: TEXT_KAUF_TITEL,
  datei: TEXT_KNOPF_DATEI, // klein, fuehrt zu `#neu`
  liste: ['Ten more styles, with my face and stickers', 'Your own mix of styles', 'My quiz and swaps on adult sites', 'My ads, flash words, spiral and sounds'],
  listeLabel: 'What the Mia Pack brings',
  zeigen: 'See it with my Pack',
} as const;

// Der Umschalter an der Vorschau (nur ohne Pack, P3): der Name des Stils von jetzt kommt aus der Einstellung, die zweite Wahl ist fest.
export const UMSCHALTER_TEXTE = {
  label: 'What the preview shows',
  mitPack: 'With my Pack',
} as const;

// Der Schalter in About and help (P5).
export const NOTIZ_SCHALTER_TEXTE = {
  titel: 'Mia’s notes about the Pack',
  hinweis: 'About once a week, only here in my popup.',
  fehler: FEHLER_SPEICHERN,
} as const;

// Die Vorschau in der Schau: der Kaufweg (Knopf und Preis) und "Back to yours" kommen aus vorhandenen Konstanten.
export const SCHAU_KAUF_TEXTE = { knopf: TEXT_KAUF_TITEL, preis: TEXT_KAUF_PREIS, zurueck: SCHAU_TEXTE.zurueck } as const;

// Die Schau, die "See it with my Pack" und der Umschalter ohne Angabe starten.
export const SCHAU_VOREINSTELLUNG = 'mia-wort';

// Der Reiter, der den Bereich Look oeffnet, und der Anker der Adresse.
export const LOOK_REITER = 'reiter-stil';
export const SCHAU_ANKER_VORSATZ = '#schau-';
export const NAME_LOOK = NAME_STIL;

// ---------- Reine Regeln der Demo-Oberflaeche (ohne DOM, Einheitstest `tests/einheit/demo-c1.test.mjs`) ----------
import { waehlbarAus } from '../../src/preset-def.ts';
import { CUSTOM_ID, PRESET_IDS } from '../../src/presets.ts';
import { nachAbstellen, nachEinschalten, type PackNotizStand } from '../../src/pack-notiz/logik.ts';

// P3: Feld "Mia Pack" und Umschalter "With my Pack" gibt es nur ohne Pack (Kurzfassung null).
export const demoFelderSichtbar = (packDa: boolean): boolean => !packDa;

// `#schau-<kennung>` in der Adresse: die Kennung, sonst null. Genau eine Kennung aus Buchstaben, Ziffern und Strichen, nichts anderes (kein Dekodieren, kein Raten).
export function schauKennungAusAdresse(hash: string): string | null {
  if (typeof hash !== 'string' || !hash.startsWith(SCHAU_ANKER_VORSATZ)) return null;
  const k = hash.slice(SCHAU_ANKER_VORSATZ.length);
  return /^[a-z0-9-]{1,40}$/.test(k) ? k : null;
}

// Die Schau einer Karte gibt es nur fuer eine Karte, die ohne Pack gesperrt ist: eine der zwoelf Kennungen (nicht waehlbar) oder `custom`. Eine freie Karte, eine unbekannte
// Kennung und jede Lage mit Pack (`packDa`) heisst "nur Look oeffnen".
export function schauMoeglich(kennung: string | null, packDa: boolean): boolean {
  if (kennung === null || packDa) return false;
  if (kennung !== CUSTOM_ID && !(PRESET_IDS as readonly string[]).includes(kennung)) return false;
  return !waehlbarAus(kennung, false, false, false);
}

// P5: der Wert des Schalters "Mia's notes about the Pack": `!aus`. Ein ungelesener Stand (null) heisst "nicht zeigen", der Schalter steht dann aus.
export const notizSchalterWert = (stand: PackNotizStand | null): boolean => stand !== null && !stand.aus;

// P5: was ein Druck auf den Schalter schreibt. Aus: immer `nachAbstellen` (auch bei ungelesenem Stand: die Bitte gilt). An: `nachEinschalten`; bei ungelesenem Stand (null) gibt es
// nichts zu schreiben (null), der Aufrufer sagt dann FEHLER_SPEICHERN und der Schalter steht wieder auf dem gespeicherten Stand.
export function notizSchreibteil(an: boolean, alt: PackNotizStand | null): PackNotizStand | null {
  return an ? nachEinschalten(alt) : nachAbstellen(alt);
}
