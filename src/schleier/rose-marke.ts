// Marke der Schichten in der Gestalt "Rose" (E9e): das Auge im runden Feld, wie der Zustand "Mia is on" in der Vorlage. Ersetzt in den Schichten
// die Spiral-Augen aus "Sakura Glas". Gebaut mit createElementNS (nie innerHTML); Farbe, Mass und Strich setzt `ROSE_WURZEL` (.v-marke-feld, .v-ikon).
import { baueZeichen, type ZeichenName } from '../oberflaeche/design/zeichen';

/** Rundes Feld in der Akzentfarbe mit einem Zeichen (Standard: Auge). Rein schmueckend, fuer Vorleser verborgen. */
export function baueMarke(klein = false, zeichen: ZeichenName = 'auge'): HTMLSpanElement {
  const feld = document.createElement('span');
  feld.className = klein ? 'v-marke-feld klein' : 'v-marke-feld';
  feld.setAttribute('aria-hidden', 'true');
  feld.append(baueZeichen(zeichen, klein));
  return feld;
}

/** Ein Zeichen der Rose allein (Farbe ueber `currentColor` des Aufrufers). */
export function baueSchichtZeichen(name: ZeichenName, klein = false): SVGSVGElement {
  return baueZeichen(name, klein);
}
