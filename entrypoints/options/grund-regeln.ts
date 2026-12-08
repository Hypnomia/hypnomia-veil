// Reine Regeln der Einstellungsseite: ohne DOM und ohne Erweiterungs-API, damit Einheitstests sie pruefen
// (tests/einheit/optionen-regeln-a.test.mjs). Die Seite ruft sie an genau den Stellen, die schreiben oder sperren.
import type { VideoModus } from '../../src/einstellungen';

// Auswahl "Videos": nur genau `zonen` heisst `zonen`. Alles andere (auch ein unbekannter oder fehlender Wert) deckt das ganze Video.
// Das ist die sichere Seite und entspricht dem alten Schalter (nur der Haken hiess `zonen`).
export function videoAusWahl(wert: unknown): VideoModus {
  return wert === 'zonen' ? 'zonen' : 'ganz';
}

// Der Schalter fuer den ganzen Ersatz der Seite ist nur bedienbar, solange Adult sites an ist. Sonst ist er gesperrt und schreibt nichts.
export function ersatzGesperrt(erwachsenAn: boolean): boolean {
  return !erwachsenAn;
}
