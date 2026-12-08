// Saetze der Pack-Zeile und von Mias Notiz im Popup (Demo-Bauplan 322 Abschnitt 8, Vertrag B Abschnitt 5). Entwuerfe, der Texter liest gegen.
// Reine Texte: kein Browser-Zugriff, jeder Satz in Mias Stimme, Englisch, mit typografischem Apostroph.
import { NAME_PACK } from '../../src/oberflaeche/gemeinsam.ts';
import { PACK_KNOPF_OHNE } from './texte.ts';

// Zahl mit Tausenderkomma nach englischer Art (1,000), ohne Abhaengigkeit von der Sprache des Rechners.
export const zahlMitKomma = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// Der Satz einer Runde (Ledger ueber 100, 300, 1,000, 3,000 oder 10,000 Bilder).
export const NOTIZ_RUNDE = (n: number): string => `That’s ${zahlMitKomma(n)} pictures I covered for you. Want to see how I’d do it with my face?`;
// Der Satz der Wochen-Notiz, wenn keine neue Runde erreicht ist: keine Zahl, kein Druck.
export const NOTIZ_WOCHE = 'Still covering for you. Want to see how I’d do it with my face?';
export const NOTIZ_WER = 'Mia';
export const NOTIZ_ZEIGEN = 'Show me';
export const NOTIZ_NICHT_JETZT = 'Not now';
export const NOTIZ_ABSTELLEN = 'Don’t remind me again';

// Die ruhige Pack-Zeile ohne Pack.
export const PACK_ZEILE_SATZ = `My face and nine more styles come with the ${NAME_PACK}.`;
export const PACK_ZEILE_KNOPF = PACK_KNOPF_OHNE;
