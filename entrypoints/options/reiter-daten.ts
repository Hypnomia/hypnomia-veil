// Einstellungsseite, Bereiche (Phase 11 E4d1, Entscheidungen 245 und 279; E9d, Nacht 7.12.2026): die acht Bereiche, ihre Namen, Anker, Zeichen und Kurzwoerter.
import { NAME_ABDECKUNG, NAME_KONTROLLE, NAME_LEDGER, NAME_PACK, NAME_STIL, NAME_UEBER, NAME_UEBERSICHT, NAME_WO } from '../../src/oberflaeche/gemeinsam.ts';

// Reine Daten ohne DOM-Zugriff, damit ein Einheitstest sie lesen kann. Die Namen stehen nur in gemeinsam.ts; reiter.ts baut daraus die Leiste.
// `zeichen`: der Name eines Zeichens aus src/oberflaeche/bausteine/zeichen.ts; `kurz`: das Wort am Handy (nur als data-kurz am Reiter, der Text des Reiters bleibt der Name).
// Die Namen der Zeichen stehen hier als Text (kein Import von zeichen.ts, das braucht ein DOM beim Aufruf, nicht beim Laden; der Einheitstest prueft die Liste).
export const REITER = [
  { id: 'uebersicht', name: NAME_UEBERSICHT, anker: 'uebersicht', zeichen: 'haus', kurz: 'Overview' },
  { id: 'stil', name: NAME_STIL, anker: 'abschnitt-stil', zeichen: 'stil', kurz: 'Look' },
  { id: 'zonen', name: NAME_ABDECKUNG, anker: 'covering', zeichen: 'auge', kurz: 'Cover' },
  { id: 'erwachsen', name: NAME_WO, anker: 'wo', zeichen: 'welt', kurz: 'Where' },
  { id: 'extras', name: NAME_KONTROLLE, anker: 'kontrolle', zeichen: 'regler', kurz: null },
  { id: 'pack', name: NAME_PACK, anker: 'stand', zeichen: 'paket', kurz: null },
  { id: 'ledger', name: NAME_LEDGER, anker: 'ledger', zeichen: 'buch', kurz: null },
  { id: 'ueber', name: NAME_UEBER, anker: 'ueber', zeichen: 'info', kurz: null },
] as const;

export type ReiterId = (typeof REITER)[number]['id'];

// Ohne Anker in der Adresse oeffnet die Seite diesen Bereich.
export const STANDARD_REITER: ReiterId = 'uebersicht';

// Der Anker in der Adresse eines Bereichs (das Ziel des Reiters, damit der Weg ueber den Reiter und der alte Weg dieselbe Adresse haben).
export function ankerFuerReiter(id: ReiterId): string {
  return REITER.find((r) => r.id === id)!.anker;
}

// Bereiche am Fuss der Navigation (abgesetzt) und der eine oben abgesetzte.
export const NAV_OBEN: ReiterId = 'uebersicht';
export const NAV_FUSS: readonly ReiterId[] = ['ledger', 'ueber'];

// Texte des Platzes der festen Vorschau (vorlaeufig, Texterin in Schritt (e)).
export const VORSCHAU_KOPF = 'Preview';
export const VORSCHAU_LABEL = `Preview of your ${NAME_STIL}`;
