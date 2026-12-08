// Popup: Platz #pack-ort (Demo C2, Vertrag B Abschnitt 5). Ohne Pack steht hier die ruhige Pack-Zeile (drei Proben, ein Satz, ein Knopf) oder, wenn sie
// faellig ist, Mias Notiz in ihrer Blase. Mit Pack oder solange der Pack-Stand nicht gelesen ist bleibt der Platz leer und verborgen.
// Ob die Notiz faellig ist, entscheidet allein `notizFuer` aus src/pack-notiz/logik (Regeln N1 bis N6); dieses Modul baut keine zweite Regel.
// Nur im Popup, nie im Seiten-DOM (N7). Alle Texte kommen aus notiz-texte.ts und per textContent.
import './pack-ort.css';
import { baueKnopf } from '../../src/oberflaeche/bausteine/rose';
import { presetVorschau } from '../../src/oberflaeche/presets-ansicht';
import { FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam';
import { ladeEinstieg } from '../../src/einstieg/vertrag';
import { LEDGER_SCHLUESSEL } from '../../src/ledger/vertrag';
import { vervollstaendigeLedger } from '../../src/ledger/logik';
import { nachAbstellen, nachAnzeige, nachNichtJetzt, nachShowMe, notizFuer, notizKontext, type PackNotizStand } from '../../src/pack-notiz/logik';
import { ladePackNotiz, speicherePackNotiz, jetztFuerNotiz } from '../../src/pack-notiz/speicher';
import type { Einstellungen } from '../../src/einstellungen';
import type { PackKurz } from '../../src/pack/vertrag';
import type { SteigerungStand } from '../../src/steigerung';
import {
  NOTIZ_ABSTELLEN,
  NOTIZ_NICHT_JETZT,
  NOTIZ_RUNDE,
  NOTIZ_WER,
  NOTIZ_WOCHE,
  NOTIZ_ZEIGEN,
  PACK_ZEILE_KNOPF,
  PACK_ZEILE_SATZ,
} from './notiz-texte';

export interface PackOrtEingabe {
  ort: HTMLElement; // div#pack-ort, leer und hidden; dieses Modul fuellt und zeigt ihn
  einstellungen: Einstellungen | undefined; // undefined = noch nicht gelesen
  pack: PackKurz | null | undefined; // null = kein Pack, undefined = noch nicht gelesen
  steigerung: SteigerungStand | undefined; // undefined = noch nicht gelesen
  oeffneOptionen: (anker: string) => void; // oeffnet options.html#<anker> in einem Tab
  zeigeFehler: (text: string | null) => void; // die Fehlerzeile #fehler des Popups
}

// Die drei Proben der Pack-Zeile: ein Mia-Stil, ein Sticker-Stil, ein Wort-Stil (reine Zierde).
const PROBEN = ['mia-wort', 'sticker', 'mosaik-wort'] as const;
// Die Notiz bleibt fuer dieses Oeffnen des Popups weg, sobald sie beantwortet ist, auch wenn das Speichern scheiterte (nie eine Notiz, die sich nicht wegklicken laesst).
let lokalWeg = false;
// Nummer des letzten Aufrufs: zuletzt gerufen gewinnt, aeltere Laeufe zeichnen nichts mehr.
let zeichnung = 0;

function leere(ort: HTMLElement): void {
  ort.replaceChildren();
  ort.hidden = true;
  delete ort.dataset.art;
}

function bauePackZeile(e: PackOrtEingabe): HTMLElement {
  const zeile = document.createElement('div');
  zeile.id = 'pack-zeile';
  const proben = document.createElement('div');
  proben.className = 'pack-proben';
  proben.setAttribute('aria-hidden', 'true');
  for (const id of PROBEN) {
    const probe = document.createElement('span');
    probe.className = 'pack-probe';
    probe.innerHTML = presetVorschau(id, 'pz'); // eigene, feste Zeichnung ohne fremden Text
    proben.append(probe);
  }
  const satz = document.createElement('p');
  satz.className = 'pack-zeile-satz';
  satz.textContent = PACK_ZEILE_SATZ;
  const knopf = baueKnopf({ text: PACK_ZEILE_KNOPF, art: 'umriss', beiKlick: () => e.oeffneOptionen('neu') });
  knopf.wurzel.id = 'pack-zeile-knopf';
  zeile.append(proben, satz, knopf.wurzel);
  return zeile;
}

// Schreibt einen Stand. Scheitert das Speichern, sagt das Popup den Satz des Speicherfehlers; die Notiz ist trotzdem weg.
async function speichere(stand: PackNotizStand, e: PackOrtEingabe): Promise<void> {
  try {
    await speicherePackNotiz(stand);
  } catch {
    e.zeigeFehler(FEHLER_SPEICHERN);
  }
}

function baueNotiz(e: PackOrtEingabe, satz: string, stand: PackNotizStand): HTMLElement {
  const notiz = document.createElement('div');
  notiz.id = 'pack-notiz';
  notiz.setAttribute('role', 'note');
  const blase = document.createElement('div');
  blase.className = 'notiz-blase';
  const wer = document.createElement('p');
  wer.className = 'wer';
  wer.textContent = NOTIZ_WER;
  const stimme = document.createElement('p');
  stimme.className = 'stimme';
  stimme.textContent = satz;
  const knoepfe = document.createElement('div');
  knoepfe.className = 'notiz-knoepfe';
  // Nach der Antwort: Notiz weg, Pack-Zeile da. Der Weg ist fuer alle drei Knoepfe derselbe, nur der neue Stand und das Ziel unterscheiden sich.
  const antworte = async (neu: PackNotizStand, anker?: string): Promise<void> => {
    lokalWeg = true;
    await speichere(neu, e);
    zeichnePackOrt(e);
    if (anker) e.oeffneOptionen(anker);
  };
  const zeigen = baueKnopf({ text: NOTIZ_ZEIGEN, art: 'umriss', beiKlick: () => void antworte(nachShowMe(stand) ?? stand, 'schau-mia-wort') });
  zeigen.wurzel.id = 'notiz-zeigen';
  const nichtJetzt = baueKnopf({ text: NOTIZ_NICHT_JETZT, art: 'still', beiKlick: () => void antworte(nachNichtJetzt(stand) ?? stand) });
  nichtJetzt.wurzel.id = 'notiz-nicht-jetzt';
  const abstellen = baueKnopf({ text: NOTIZ_ABSTELLEN, art: 'still', beiKlick: () => void antworte(nachAbstellen(stand)) });
  abstellen.wurzel.id = 'notiz-abstellen';
  knoepfe.append(zeigen.wurzel, nichtJetzt.wurzel, abstellen.wurzel);
  blase.append(wer, stimme);
  notiz.append(blase, knoepfe);
  return notiz;
}

async function lies<T>(f: () => Promise<T>): Promise<T | undefined> {
  try {
    return await f();
  } catch {
    return undefined; // nicht gelesen
  }
}

async function zeichne(e: PackOrtEingabe, nr: number): Promise<void> {
  const frisch = () => nr === zeichnung;
  const stand = await ladePackNotiz(); // null = Lesefehler
  const jetzt = await jetztFuerNotiz();
  const einstieg = await lies(() => ladeEinstieg());
  const ledger = await lies(async () => vervollstaendigeLedger((await browser.storage.local.get(LEDGER_SCHLUESSEL))[LEDGER_SCHLUESSEL], jetzt));
  if (!frisch()) return;
  const kontext = notizKontext({ einstellungen: e.einstellungen, pack: e.pack, steigerung: e.steigerung, einstieg, ledger, jetzt });
  const ergebnis = lokalWeg ? { zeigen: false, art: null, zahl: null } : notizFuer(stand, kontext, jetzt);
  if (ergebnis.zeigen && stand !== null) {
    // Die Anzeige buchen: nur eine neue Anzeige (anderer Tag) schreibt; am Anzeigetag liefert nachAnzeige den Stand unveraendert.
    const gebucht = nachAnzeige(stand, ergebnis, kontext, jetzt);
    if (gebucht !== null) {
      if (gebucht.anzeigeTag !== stand.anzeigeTag || gebucht.letzteAnzeige !== stand.letzteAnzeige) {
        try {
          await speicherePackNotiz(gebucht);
        } catch {
          // Gebucht werden konnte nichts: lieber keine Notiz als eine, die bei jedem Oeffnen neu zaehlt.
          if (frisch()) {
            e.ort.replaceChildren(bauePackZeile(e));
            e.ort.dataset.art = 'zeile';
            e.ort.hidden = false;
          }
          return;
        }
        if (!frisch()) return;
      }
      const satz = ergebnis.art === 'runde' && ergebnis.zahl !== null ? NOTIZ_RUNDE(ergebnis.zahl) : NOTIZ_WOCHE;
      e.ort.replaceChildren(baueNotiz(e, satz, gebucht));
      e.ort.dataset.art = 'notiz';
      e.ort.hidden = false;
      return;
    }
  }
  e.ort.replaceChildren(bauePackZeile(e));
  e.ort.dataset.art = 'zeile';
  e.ort.hidden = false;
}

export function zeichnePackOrt(e: PackOrtEingabe): void {
  const nr = ++zeichnung;
  // Mit Pack oder ohne gelesenen Pack-Stand: nichts zeigen (N1, ungelesen heisst nicht zeigen).
  if (e.pack !== null) {
    leere(e.ort);
    return;
  }
  void zeichne(e, nr).catch(() => {
    if (nr === zeichnung) leere(e.ort);
  });
}
