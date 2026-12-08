// Einstellungsseite, Uebersicht (E9d, Vertrag Abschnitt 2.4): die Texte und die reine Rechnung der Zustandsliste. Ohne DOM und ohne `browser`, damit ein Einheitstest
// (tests/einheit/uebersicht.test.mjs) sie in Node pruefen kann; uebersicht.ts liest die Werte aus dem Speicher und zeichnet sie. Die Uebersicht schreibt nie in die
// Einstellungen. Englisch in Mias Stimme, typografisches Apostroph, keine Gedankenstriche. Jeder Satz hier ist ein Entwurf fuer den Texter.
import type { Einstellungen } from '../../src/einstellungen.ts';
import { ZONEN } from '../../src/einstellungen.ts';
import { zonenWahl } from '../../src/einstieg/zonen.ts';
import { vervollstaendigeLedger, neuerTag } from '../../src/ledger/logik.ts';
import { ERWACHSEN_TEXTE, ZONEN_TEXTE } from '../../src/oberflaeche/bedienung-texte.ts';
import { griffVollSatz } from '../../src/oberflaeche/abdeckung.ts';
import {
  NAME_ABDECKUNG,
  NAME_ERWACHSEN,
  NAME_KONTROLLE,
  NAME_LEDGER,
  NAME_PACK,
  NAME_STIL,
  NAME_STIMMUNG,
  NAME_WO,
  stimmungsWort,
} from '../../src/oberflaeche/gemeinsam.ts';
import type { PackKurz } from '../../src/pack/vertrag.ts';
import { istFreigeschaltet, presetDef } from '../../src/preset-def.ts';
import { CUSTOM_ID, CUSTOM_NAME } from '../../src/presets.ts';
import { vervollstaendigeStand } from '../../src/steigerung.ts';
import type { ReiterId } from './reiter-daten.ts';

// ---------- Texte ----------

// Kopf der Seite (grund.ts): der Zustand und der eine Pause-Knopf.
export const ZUSTAND_AN = 'Mia is on';
export const ZUSTAND_PAUSE = 'Mia is paused';
export const PAUSE_KNOPF_AUS = 'Pause Mia';
export const PAUSE_KNOPF_AN = 'Let Mia back in';

// Mias Saetze in der Blase der Bereiche (mia.ts). Sie stehen in ihrem Bereich kein zweites Mal sichtbar. Entwuerfe fuer den Texter.
export const MIA_SATZ_ZONEN = 'Tell me what to cover and how strict to be.';
export const MIA_SATZ_PACK_OHNE = 'The Mia Pack is the rest of me. Bring it here and I’ll move in.';
export const MIA_SATZ_PACK_MIT = 'Welcome in. Make yourself comfortable.'; // gleicher Wortlaut wie der Rueckfall der Begruessung in main.ts (anderer Bereich, nie zugleich sichtbar)

export const UEBERSICHT_TEXTE = {
  listeLabel: 'What Mia does right now',
  aendern: 'Change',
  aendernLabel: (was: string): string => `Change ${was}`,
  teilVon: (bereich: string): string => `in ${bereich}`,
  alleSeiten: 'All sites',
  seitenLassen: (n: number): string => (n === 1 ? '1 site left alone' : `${n} sites left alone`),
  erwachsen: (wert: string): string => `${NAME_ERWACHSEN}: ${wert}`,
  an: 'On',
  aus: 'Off',
  zonenZahl: (n: number): string => (n === 1 ? '1 zone' : `${n} zones`),
  calm: (an: boolean): string => `Calm mode is ${an ? 'on' : 'off'}`,
  extrasBrauchenPack: 'Needs the Mia Pack',
  extrasZahl: (n: number): string => (n === 1 ? '1 extra on' : `${n} extras on`),
  packDa: 'Pack in place',
  packNurHier: 'Stored on this device only',
  ledgerHeute: (n: number): string => (n === 1 ? '1 picture covered today' : `${n} pictures covered today`),
  ledgerGesamt: (n: number): string => `${n} in all, in ${NAME_LEDGER}`,
  alleAnsehen: 'See all',
  alleAnsehenLabel: `See all in ${NAME_LEDGER}`,
  navHeute: (n: number): string => `Today ${n}`,
} as const;

// ---------- Rechnung ----------

export interface UebersichtZeile {
  id: 'stil' | 'zonen' | 'streng' | 'wo' | 'extras' | 'pack';
  zeichen: 'stil' | 'auge' | 'welt' | 'regler' | 'paket';
  was: string; // der Name, wie die Navigation ihn nennt
  teil: string | null; // Unterzeile ("in What I cover")
  wert: string; // der Hauptwert
  neben: string | null; // der zweite Wert darunter
  reiter: ReiterId; // der Bereich, den "Change" oeffnet
  ziel: string; // die Kennung des Ziels, zu dem die Seite rollt
}

// Die Zonen-Wahl mit ihrem Namen (wie die Karten der Zonenwahl); passt der Stand zu keiner Wahl, die Zahl der eingeschalteten Zonen.
function zonenWert(e: Pick<Einstellungen, 'zonen'>): string {
  const wahl = zonenWahl(e.zonen);
  if (wahl) return ZONEN_TEXTE.karten[wahl].titel;
  return UEBERSICHT_TEXTE.zonenZahl(ZONEN.filter((z) => e.zonen[z].an).length);
}

// "Adult sites: Off | Tease | Hot | Explicit" mit einem Pack, das die Stufen kann; sonst "On" oder "Off".
function erwachsenWert(e: Pick<Einstellungen, 'erwachsen'>, pack: PackKurz | null): string {
  const mitStufen = istFreigeschaltet(pack, 'erwachsen:vorschau');
  if (!e.erwachsen.an) return UEBERSICHT_TEXTE.erwachsen(UEBERSICHT_TEXTE.aus);
  if (!mitStufen) return UEBERSICHT_TEXTE.erwachsen(UEBERSICHT_TEXTE.an);
  const karte = ERWACHSEN_TEXTE.karten[e.erwachsen.stufe as 'tease' | 'hot' | 'explicit'];
  return UEBERSICHT_TEXTE.erwachsen(karte ? karte.titel : UEBERSICHT_TEXTE.an);
}

// Die Zahl der eingeschalteten Extras (nur mit Pack; jeder zaehlt nur, wenn das Pack ihn freischaltet).
export function extrasZahl(e: Pick<Einstellungen, 'kontrolle' | 'ton'>, pack: PackKurz | null): number {
  const k = e.kontrolle;
  const reihe: Array<[boolean, Parameters<typeof istFreigeschaltet>[1]]> = [
    [k.werbung, 'kontrolle:werbung'],
    [k.blitz !== 'aus', 'kontrolle:blitz'],
    [k.leerlauf, 'kontrolle:leerlauf'],
    [k.tabtitel, 'kontrolle:tabtitel'],
    [k.cursor !== 'aus', 'kontrolle:cursor'],
    [k.meldungen, 'kontrolle:meldungen'],
    [k.besuche, 'kontrolle:besuche'],
    [k.zeiten.length > 0, 'kontrolle:zeitplan'],
    [e.ton.an, 'ton'],
  ];
  return reihe.filter(([an, f]) => an && istFreigeschaltet(pack, f)).length;
}

// Die Zeilen der Zustandsliste. `packLesbar` false (Lesefehler beim Pack): nichts ueber das Pack behaupten, die Nebenzeilen entfallen. Rein: nur lesen, nie schreiben. Die Zeile "Mia Pack" gibt es nur MIT Pack (ohne Pack steht dort das Feld `#pack-feld-ort`).
export function uebersichtWerte(
  e: Pick<Einstellungen, 'preset' | 'custom' | 'augenbalken' | 'zonen' | 'schwelle' | 'ausnahmen' | 'erwachsen' | 'ruhig' | 'kontrolle' | 'ton'>,
  pack: PackKurz | null,
  packLesbar = true,
): UebersichtZeile[] {
  const stilName = e.preset === CUSTOM_ID ? CUSTOM_NAME : presetDef(e, pack).gewaehlt.name;
  const wo = e.ausnahmen.length === 0 ? UEBERSICHT_TEXTE.alleSeiten : UEBERSICHT_TEXTE.seitenLassen(e.ausnahmen.length);
  const zeilen: UebersichtZeile[] = [
    { id: 'stil', zeichen: 'stil', was: NAME_STIL, teil: null, wert: stilName, neben: null, reiter: 'stil', ziel: 'abschnitt-stil' },
    { id: 'zonen', zeichen: 'auge', was: NAME_ABDECKUNG, teil: null, wert: zonenWert(e), neben: null, reiter: 'zonen', ziel: 'abschnitt-zonen' },
    {
      id: 'streng',
      zeichen: 'auge',
      was: NAME_STIMMUNG,
      teil: UEBERSICHT_TEXTE.teilVon(NAME_ABDECKUNG),
      wert: stimmungsWort(e.schwelle),
      neben: null,
      reiter: 'zonen',
      ziel: 'abschnitt-stimmung',
    },
    { id: 'wo', zeichen: 'welt', was: NAME_WO, teil: null, wert: wo, neben: packLesbar ? erwachsenWert(e, pack) : null, reiter: 'erwachsen', ziel: 'wo' },
    {
      id: 'extras',
      zeichen: 'regler',
      was: NAME_KONTROLLE,
      teil: null,
      wert: UEBERSICHT_TEXTE.calm(e.ruhig),
      neben: !packLesbar ? null : pack ? UEBERSICHT_TEXTE.extrasZahl(extrasZahl(e, pack)) : UEBERSICHT_TEXTE.extrasBrauchenPack,
      reiter: 'extras',
      ziel: 'kontrolle',
    },
  ];
  if (pack) zeilen.push({ id: 'pack', zeichen: 'paket', was: NAME_PACK, teil: null, wert: UEBERSICHT_TEXTE.packDa, neben: UEBERSICHT_TEXTE.packNurHier, reiter: 'pack', ziel: 'stand' });
  return zeilen;
}

// Die Zahlen des Ledgers auf demselben Weg wie ledger.ts: roher Speicherwert, vervollstaendigt, bei neuem Tag ist "heute" null.
export function ledgerZahlen(roh: unknown, jetzt: Date): { heute: number; gesamt: number } {
  const l = neuerTag(vervollstaendigeLedger(roh, jetzt), jetzt);
  return { heute: l.heute.zensiert, gesamt: l.gesamt.zensiert };
}

// Der Ledger als Anzeige: nicht gelesen heisst keine Zahl (null), nie "0".
export function ledgerAnzeige(roh: unknown, gelesen: boolean, jetzt: Date): { heute: number; gesamt: number } | null {
  return gelesen ? ledgerZahlen(roh, jetzt) : null;
}

// F2: Mias Satz zum vollen Griff. Ungelesene Einstellungen, ungelesenes Pack oder ungelesener Stand der Steigerung heissen: kein Satz.
export function griffSatz(
  e: Pick<Einstellungen, 'pause' | 'kontrolle'> | null,
  pack: PackKurz | null,
  packGelesen: boolean,
  standRoh: unknown,
  standGelesen: boolean,
  jetzt: Date,
): string | null {
  if (!e || !packGelesen || !standGelesen) return null;
  return griffVollSatz(e, pack, vervollstaendigeStand(standRoh), jetzt);
}
