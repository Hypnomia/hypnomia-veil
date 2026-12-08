// Einstellungsseite, Luft und Handy (E9d, Vertrag Abschnitt 2.7): setzt an `document.documentElement` `data-luft="dicht"` (Breite unter 1100 oder Hoehe unter 800 Pixel)
// und `data-handy="1"` (Breite unter 700 Pixel), sonst entfallen die Attribute, und folgt `resize`. Die Werte der Luft selbst stehen in den Tokens (tokens-rose.css).
// Die Grenzen sind die festen Grenzen der Seite (nicht aus Tokens).
const DICHT_BREITE = 1100;
const DICHT_HOEHE = 800;
const HANDY_BREITE = 700;

export function setzeLuft(): void {
  const w = document.documentElement;
  const breite = window.innerWidth;
  const hoehe = window.innerHeight;
  if (breite < DICHT_BREITE || hoehe < DICHT_HOEHE) w.setAttribute('data-luft', 'dicht');
  else w.removeAttribute('data-luft');
  if (breite < HANDY_BREITE) w.setAttribute('data-handy', '1');
  else w.removeAttribute('data-handy');
}

setzeLuft();
addEventListener('resize', setzeLuft);
