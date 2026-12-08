// Typen zu optik-mess-b.mjs (gemeinsame Messung fuer Popup, Willkommen und Hilfe: Fokusring, Kontrast, Fingerziele).
export interface Farbe { r: number; g: number; b: number; a: number }
export interface RingMass { kennung: string; stil: string; breite: string; abstand: string; farbe: string; soll: string; grund: string; bild: boolean; deckkraft: number; beschnitten: string | null; kontrast: number; sichtbarerFokus: boolean }
export interface FokusMass extends RingMass { traeger: string | null; bedienbar: boolean; sichtbar: boolean }
export interface TextMass { kennung: string; farbe: string; grund: string; bild: boolean; deckkraft: number; kontrast: number; groesse: number; verweis: boolean; platzhalter: boolean }
export interface ZielMass { kennung: string; b: number; h: number; zeilen: number; imText: boolean }
export interface RandMass { kennung: string; breite: string; farbe: string; grund: string; bild: boolean; deckkraft: number; kontrast: number }
export const TEXT_KONTRAST: number;
export const RAND_KONTRAST: number;
export const RING_BREITE: string;
export const RING_ABSTAND: string;
export const ZIEL: number;
export const BEDIENBAR: string;
export const MESS_QUELLE: string;
export const rechne: { rgb(s: string): Farbe; misch(v: Farbe, h: Farbe): Farbe; lum(c: Farbe): number; kontrast(a: Farbe, b: Farbe): number; alsText(c: Farbe): string };
export function wertungRing(m: RingMass | FokusMass | null): string[];
export function wertungTexte(liste: TextMass[]): string[];
export function wertungZiele(liste: ZielMass[], mindest?: number): string[];
