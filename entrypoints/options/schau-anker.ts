// Einstellungsseite, Anker `#schau-<kennung>` (Demo C1): oeffnet den Bereich Look und startet ohne Pack die Schau dieser Karte (zum Beispiel `#schau-mia-wort`). Mit Pack,
// bei einer freien oder unbekannten Kennung oeffnet es nur Look. Der Reiter-Code kennt diesen Anker nicht (er bleibt beim gewaehlten Reiter), darum oeffnet dieses Modul
// Look selbst ueber den Klick auf den Reiter und ersetzt den Anker in der Adresse durch den des Reiters (replaceState, sonst fuehrte "Zurueck" in einer Schleife hierher).
// Es schreibt nichts in die Einstellungen und sendet nichts. Kommt der Stand der Vorschau erst spaeter (beim Laden), merkt sich der Platz die Kennung (vorschau-platz.ts).
import { ANKER_LOOK, oeffneBereich, starteSchauMitKennung } from './vorschau-platz';
import { schauKennungAusAdresse } from './demo-texte';

function ausAdresse(): void {
  const kennung = schauKennungAusAdresse(location.hash);
  if (kennung === null) return;
  history.replaceState(null, '', ANKER_LOOK);
  oeffneBereich('stil');
  // Ohne Pack startet die Schau (oder wird vorgemerkt, bis der Stand da ist); mit Pack und bei einer unmoeglichen Kennung bleibt es beim Oeffnen von Look.
  starteSchauMitKennung(kennung);
}

addEventListener('hashchange', ausAdresse);
ausAdresse();
