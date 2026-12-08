// Einstellungsseite, Platz der festen Vorschau (Phase 11 E4d1, Entscheidung 279; E5: echtes Beispielbild): neben dem Reiterinhalt (schmal als Streifen darueber)
// steht in jedem Reiter dieselbe Vorschau. Sie zeigt ein Beispielbild, verdeckt wie die Erweiterung es auf einer Seite verdecken wuerde (src/oberflaeche/vorschau/),
// oder ohne Beispielbilder im Bau die Stilvorschau mit Etikett. Sie liest nur, sie schreibt nie und hat keine eigene Kopie der Einstellungen: grund.ts ruft
// `zeigeVorschau` mit dem Stand, der wirklich gilt.
// Demo C1: der Umschalter "With my Pack" (P3, nur ohne Pack, im Platz `#vorschau-wahl-ort`), der Kaufweg in der Schau (K1) und die Wege, die Look und die Schau von
// anderen Modulen aus oeffnen (Feld "Mia Pack", Anker `#schau-<kennung>`). Nichts davon schreibt in die Einstellungen oder sendet etwas.
// Die Seite laedt ihre Bausteine ueber `seite.css` (rose.css), nicht mehr ueber bausteine.css.
import { baueLiveVorschau, type SchauWahl, type VorschauStand } from '../../src/oberflaeche/vorschau/ansicht';
import { baueKnopf } from '../../src/oberflaeche/bausteine/rose';
import { waehleCustom, waehlePreset } from '../../src/einstellungen';
import { presetDef } from '../../src/preset-def';
import { CUSTOM_ID, type Preset } from '../../src/presets';
import { VORSCHAU_KOPF, VORSCHAU_LABEL, ankerFuerReiter } from './reiter-daten';
import { SCHAU_KAUF_TEXTE, SCHAU_VOREINSTELLUNG, UMSCHALTER_TEXTE, demoFelderSichtbar, schauMoeglich } from './demo-texte';

const spalte = document.getElementById('vorschau-spalte');
const kopf = document.createElement('p');
kopf.className = 'vorschau-kopf';
kopf.textContent = VORSCHAU_KOPF;

// Setzt den Fokus auf den Umschalter "With my Pack" (id `vorschau-mit-pack`), wenn er da und sichtbar ist.
export function fokusUmschalter(): boolean {
  if (!mitPackKnopf || mitPackKnopf.closest('[hidden]')) return false;
  mitPackKnopf.focus();
  return document.activeElement === mitPackKnopf;
}

// Oeffnet einen Bereich ueber den Klick auf seinen Reiter (Adresse und Verlauf stimmen dann, der Reiter-Code ist der eine Weg) und gibt das Ziel zurueck, falls es da ist.
export function oeffneBereich(reiterId: string, zielId?: string): HTMLElement | null {
  document.getElementById(`reiter-${reiterId}`)?.click();
  const ziel = zielId ? document.getElementById(zielId) : null;
  if (ziel) {
    if (!ziel.hasAttribute('tabindex')) ziel.tabIndex = -1;
    ziel.scrollIntoView({ block: 'start' });
    ziel.focus({ preventScroll: true });
  }
  return ziel;
}

// "Get the Mia Pack": der Kaufweg ist der Block der Pack-Karte (`#neu`, zwei Verweise der Marke mit dem Preis). Hier entsteht kein neuer Link und kein neuer Betrag.
export function oeffneKaufweg(): void {
  oeffneBereich('pack', 'neu-titel');
}
// "Choose the pack file": der Bereich Mia Pack am Block `#neu` (dort steht auch das Dateifeld).
export function oeffneDateiweg(): void {
  oeffneBereich('pack', 'neu');
}

let stand: VorschauStand | null = null;
let ausstehend: string | null = null;
let mitPackKnopf: HTMLElement | null = null;
let umschalter: { zeige(laeuft: boolean): void; stil(name: string): void; sichtbar(an: boolean): void } | null = null;

// Der Praefix `vorschau` haelt die Filter-Kennungen der Strichzeichnung getrennt von denen der Stilkarten (keine doppelte id im Dokument).
const vorschau = baueLiveVorschau({
  label: VORSCHAU_LABEL,
  praefix: 'vorschau',
  schauKauf: { knopf: SCHAU_KAUF_TEXTE.knopf, preis: SCHAU_KAUF_TEXTE.preis, beiKlick: oeffneKaufweg },
  beiSchauWechsel: (laeuft) => umschalter?.zeige(laeuft),
});
spalte?.append(kopf, vorschau.element);

// Die Schau einer gesperrten Karte nach Kennung starten (Feld "Mia Pack", Anker): nur ohne Pack und nur fuer eine ohne Pack gesperrte Karte. Ist der Stand noch nicht da, merkt
// sich der Platz die Kennung und startet, sobald er kommt. `true`, wenn sie jetzt gestartet wurde.
export function starteSchauMitKennung(kennung: string, ausloeser: HTMLElement | null = null): boolean {
  if (!stand) {
    ausstehend = kennung;
    return false;
  }
  if (!schauMoeglich(kennung, stand.pack !== null)) return false;
  const e = stand.einstellungen;
  const teil = kennung === CUSTOM_ID ? waehleCustom(e, e.custom).teil : waehlePreset(e, kennung as Preset).teil;
  // Ohne eigenen Ausloeser kehrt der Fokus nach "Back to yours" zum Umschalter zurueck (er liegt immer im Bereich Look).
  vorschau.zeigeSchau({ teil, art: 'karte' }, ausloeser ?? mitPackKnopf);
  return true;
}

export function zeigeVorschau(neu: VorschauStand): void {
  stand = neu;
  vorschau.aktualisiere(neu);
  umschalter?.sichtbar(demoFelderSichtbar(neu.pack !== null));
  umschalter?.stil(presetDef(neu.einstellungen, neu.pack).gilt.name);
  umschalter?.zeige(vorschau.laeuftSchau());
  if (ausstehend) {
    const k = ausstehend;
    ausstehend = null;
    starteSchauMitKennung(k);
  }
}

// Schau gesperrter Stile ohne Pack (E6b B8): nur ein Zustand dieser Vorschau, nichts wird gespeichert oder gesendet.
export function starteSchau(wahl: SchauWahl, ausloeser: HTMLElement): void {
  vorschau.zeigeSchau(wahl, ausloeser);
}
export function beendeSchau(): void {
  vorschau.beendeSchau();
}

// ---------- Der Umschalter an der Vorschau (P3, nur ohne Pack): der Name des Stils von jetzt und "With my Pack" ----------
const wahlOrt = document.getElementById('vorschau-wahl-ort');
if (wahlOrt) {
  const gruppe = document.createElement('div');
  gruppe.className = 'vorschau-wahl';
  gruppe.setAttribute('role', 'group');
  gruppe.setAttribute('aria-label', UMSCHALTER_TEXTE.label);
  const eigener = baueKnopf({ text: '', art: 'voll', beiKlick: () => vorschau.beendeSchau() });
  const mitPack = baueKnopf({ text: UMSCHALTER_TEXTE.mitPack, art: 'umriss', beiKlick: () => void starteSchauMitKennung(SCHAU_VOREINSTELLUNG, mitPack.wurzel) });
  const name = eigener.wurzel.querySelector('.v-knopf-text');
  gruppe.append(eigener.wurzel, mitPack.wurzel);
  mitPackKnopf = mitPack.wurzel;
  mitPack.wurzel.id = 'vorschau-mit-pack';
  wahlOrt.replaceChildren(gruppe);
  wahlOrt.hidden = true;
  const druecke = (laeuft: boolean): void => {
    eigener.wurzel.setAttribute('aria-pressed', String(!laeuft));
    mitPack.wurzel.setAttribute('aria-pressed', String(laeuft));
    eigener.wurzel.dataset.art = laeuft ? 'umriss' : 'voll';
    mitPack.wurzel.dataset.art = laeuft ? 'voll' : 'umriss';
  };
  druecke(false);
  umschalter = {
    zeige: druecke,
    stil: (n) => {
      if (name && name.textContent !== n) name.textContent = n;
    },
    sichtbar: (an) => {
      wahlOrt.hidden = !an;
    },
  };
}

// Der Anker des Reiters Look (die Adresse, die schau-anker.ts nach dem Oeffnen setzt).
export const ANKER_LOOK = `#${ankerFuerReiter('stil')}`;
