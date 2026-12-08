// Einstellungsseite, Uebersicht: das Feld "Mia Pack" ohne Pack (Demo C1, P3). Es steht im Platz `div#pack-feld-ort` (G legt ihn an der Stelle der Zeile "Mia Pack" an) und
// sagt in Mias Stimme, was ohne Pack geht (STATUS_LEER), was das Pack kostet und bringt, und fuehrt zum Kaufweg, zur Dateiwahl und zur Schau ("See it with my Pack").
// Mit Pack ist der Platz leer und `hidden`; solange der Stand nicht gelesen ist (oder nicht lesbar), bleibt er ebenso leer. Das Feld folgt dem Pack-Stand (`storage.onChanged`).
// Es liest nur und schreibt nichts. Texte nur per textContent (demo-texte.ts), Adressen und Betraege nur ueber die Pack-Karte (vorschau-platz.ts fuehrt dorthin).
import { PACK_SPEICHER_SCHLUESSEL, kurzAusRoh, ladePackKurz } from '../../src/pack/vertrag';
import { baueKnopf } from '../../src/oberflaeche/bausteine/rose';
import { PACK_FELD_TEXTE, SCHAU_VOREINSTELLUNG, demoFelderSichtbar } from './demo-texte';
import { fokusUmschalter, oeffneBereich, oeffneDateiweg, oeffneKaufweg, starteSchauMitKennung } from './vorschau-platz';

const ort = document.getElementById('pack-feld-ort');

function baueFeld(): HTMLElement {
  const feld = document.createElement('div');
  feld.className = 'pack-feld';
  feld.setAttribute('role', 'group');
  feld.setAttribute('aria-labelledby', 'pack-feld-titel');
  const titel = document.createElement('h3');
  titel.id = 'pack-feld-titel';
  titel.className = 'pack-feld-titel';
  titel.textContent = PACK_FELD_TEXTE.titel;
  const status = document.createElement('p');
  status.className = 'pack-feld-status';
  status.textContent = PACK_FELD_TEXTE.status;
  const liste = document.createElement('ul');
  liste.className = 'pack-feld-liste';
  liste.setAttribute('aria-label', PACK_FELD_TEXTE.listeLabel);
  for (const t of PACK_FELD_TEXTE.liste) {
    const li = document.createElement('li');
    li.textContent = t;
    liste.append(li);
  }
  // Der Kaufweg: ein Knopf und der Preis daneben (derselbe Satz wie in der Pack-Karte). Der Knopf oeffnet den Bereich Mia Pack am Kaufblock.
  const kaufen = baueKnopf({ text: PACK_FELD_TEXTE.kaufen, art: 'voll', groesse: 'haupt', beiKlick: oeffneKaufweg });
  kaufen.wurzel.id = 'pack-feld-kaufen';
  const preis = document.createElement('p');
  preis.className = 'pack-feld-preis';
  preis.textContent = PACK_FELD_TEXTE.preis;
  const kauf = document.createElement('div');
  kauf.className = 'pack-feld-kauf';
  kauf.append(kaufen.wurzel, preis);
  // "See it with my Pack": oeffnet Look und startet die Schau (Voreinstellung mia-wort). Der Klick auf den Reiter nimmt den Weg ueber Adresse und Verlauf.
  const zeigen = baueKnopf({
    text: PACK_FELD_TEXTE.zeigen,
    art: 'umriss',
    beiKlick: () => {
      oeffneBereich('stil');
      // Der Knopf hier liegt nach dem Wechsel im verborgenen Panel: Ausloeser und Fokus ist der Umschalter "With my Pack" an der Vorschau.
      starteSchauMitKennung(SCHAU_VOREINSTELLUNG);
      fokusUmschalter();
      // Ist der Umschalter nicht da (heute nie: das Feld steht nur ohne Pack), bleibt der Fokus nicht im verborgenen Panel: er geht auf den Titel von Look.
      if (document.activeElement === zeigen.wurzel) {
        const titel = document.getElementById('stil-titel');
        if (titel && !titel.hasAttribute('tabindex')) titel.tabIndex = -1;
        titel?.focus();
      }
    },
  });
  zeigen.wurzel.id = 'pack-feld-zeigen';
  // Klein, fuer wen die Datei schon hat: fuehrt zu `#neu`.
  const datei = baueKnopf({ text: PACK_FELD_TEXTE.datei, art: 'text', beiKlick: oeffneDateiweg });
  datei.wurzel.id = 'pack-feld-datei';
  const weitere = document.createElement('div');
  weitere.className = 'pack-feld-weitere';
  weitere.append(zeigen.wurzel, datei.wurzel);
  feld.append(titel, status, liste, kauf, weitere);
  return feld;
}

function zeige(packDa: boolean | null): void {
  if (!ort) return;
  const sichtbar = packDa !== null && demoFelderSichtbar(packDa);
  if (!sichtbar) {
    ort.replaceChildren();
    ort.hidden = true;
    return;
  }
  if (ort.childElementCount === 0) ort.append(baueFeld());
  ort.hidden = false;
}

if (ort) {
  // Ungelesen oder nicht lesbar heisst: nichts zeigen (kein Satz "No pack yet" ueber einen Stand, den ich nicht kenne).
  ort.hidden = true;
  const horcher = (aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void => {
    if (bereich !== 'local' || !(PACK_SPEICHER_SCHLUESSEL in aenderungen)) return;
    zeige(kurzAusRoh(aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue) !== null);
  };
  browser.storage.onChanged.addListener(horcher);
  window.addEventListener('pagehide', () => browser.storage.onChanged.removeListener(horcher), { once: true });
  void ladePackKurz().then(
    (p) => zeige(p !== null),
    () => zeige(null),
  );
}
