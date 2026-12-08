// Stil des Riegels (Gestalt Rose, E9e; geschlossene Shadow Root). Alle Werte kommen aus ROSE_WURZEL, hier steht kein Farbwert.
// Keine Blitze: Farbwechsel nur ueber die Wechselsperre (src/quiz/grenzen.ts).
import { ROSE_WURZEL, roseFest } from '../schleier/rose-wurzel.ts';

export const RIEGEL_CSS = roseFest(`
:host { all: initial; }
${ROSE_WURZEL}
* { box-sizing: border-box; }
.huelle { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: var(--v-ab-8); overflow: auto;
  font: var(--v-g-16)/var(--v-z-16) var(--v-fam-text); color: var(--v-f-text); background: color-mix(in srgb, var(--v-f-grund) 92%, transparent); }
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .huelle { -webkit-backdrop-filter: blur(10px) saturate(1.2); backdrop-filter: blur(10px) saturate(1.2); }
}
.karte { width: 100%; max-width: 480px; max-height: 100%; overflow: hidden; display: flex; flex-direction: column;
  background-color: var(--v-f-flaeche); border: var(--v-strich) solid var(--v-f-linie-steuer); border-radius: var(--v-ecke-flaeche); padding: var(--v-ab-16);
  box-shadow: var(--v-schatten-vorschau); outline: none; transition: background-color 0s; }
.scroll { overflow: auto; flex: 1 1 auto; min-height: 0; padding: var(--v-ab-4); margin: calc(-1 * var(--v-ab-4)); }
.kopf { flex: none; }
.karte.falsch { background-color: color-mix(in srgb, var(--v-f-fehler) 8%, var(--v-f-flaeche)); border-color: var(--v-f-fehler); }
.karte.richtig { background-color: var(--v-f-puder-zart); border-color: var(--v-f-akzent); }
.kopf { display: flex; align-items: center; justify-content: space-between; gap: var(--v-ab-8); margin-bottom: var(--v-ab-12); }
.marke { display: inline-flex; align-items: center; gap: var(--v-ab-8); font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); color: var(--v-f-text); }
button { font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); color: var(--v-f-text); background: var(--v-f-flaeche); border: var(--v-strich) solid var(--v-f-linie-steuer);
  border-radius: var(--v-ecke-steuer); padding: var(--v-ab-8) var(--v-ab-16); min-height: var(--v-ziel); cursor: pointer; transition: background-color var(--v-dauer) var(--v-kurve); }
button:hover { background: var(--v-f-puder-zart); }
button:focus-visible, input:focus-visible, .fang:focus-visible, .tippbar:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); }
button.pause { display: inline-flex; align-items: center; gap: var(--v-ab-8); flex: none; min-height: var(--v-ziel); padding: 0 var(--v-ab-16);
  border: var(--v-strich) solid var(--v-f-akzent); background: var(--v-f-flaeche); color: var(--v-f-akzent-tief); }
button.pause:hover { background: var(--v-f-puder-zart); }
.mia { display: flex; align-items: flex-end; gap: var(--v-ab-12); min-height: 64px; margin-bottom: var(--v-ab-12); }
.chibi { width: 72px; height: auto; max-height: 96px; object-fit: contain; flex: none; }
.chibi[hidden] { display: none; }
/* UX-Pruefung 8b Nr. 3: die Pose sprechblase hat oben rechts eine gemalte leere Blase; neben der echten Sprechblase nur die Figur zeigen. */
.chibi[data-pose='sprechblase'] { aspect-ratio: 0.7; height: 96px; width: auto; object-fit: cover; object-position: 0% 100%; }
.chibi[hidden] + .satz::before { display: none; }
/* Mias Satz: Sprechblase in der Blasenfarbe, kursiv (Mias Stimme), ohne Rand und ohne Schatten; die Spitze ist ein gedrehtes Quadrat. */
.satz { position: relative; flex: 1 1 auto; min-width: 0; margin: 0 0 var(--v-ab-4) var(--v-ab-8); min-height: 2.6em; padding: var(--v-ab-8) var(--v-ab-12); background: var(--v-f-blase); color: var(--v-f-text);
  border-radius: var(--v-ecke-flaeche); font: italic var(--v-gw-mittel) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); }
.satz::before { content: ''; position: absolute; left: -4px; bottom: var(--v-ab-12); width: var(--v-ab-8); height: var(--v-ab-8); background: var(--v-f-blase); transform: rotate(45deg); }
.frage { font: var(--v-gw-text) var(--v-g-20)/var(--v-z-20) var(--v-fam-titel); color: var(--v-f-text); margin: var(--v-ab-8) 0 var(--v-ab-12); }
.antworten { display: grid; gap: var(--v-ab-8); counter-reset: antwort; }
.antworten button { display: flex; align-items: center; gap: var(--v-ab-12); min-height: var(--v-ziel-haupt); padding: var(--v-ab-8) var(--v-ab-16) var(--v-ab-8) var(--v-ab-12); text-align: left; }
.antworten button::before { counter-increment: antwort; content: counter(antwort); flex: none; width: 28px; height: 28px; border-radius: var(--v-ecke-steuer); display: grid; place-items: center;
  font: var(--v-gw-stark) var(--v-g-14)/1 var(--v-fam-text); color: var(--v-f-text); background: var(--v-f-puder); }
.zeile { display: flex; gap: var(--v-ab-8); margin-top: var(--v-ab-8); }
.zeile button, .buehne > button { min-height: var(--v-ziel-haupt); background: var(--v-f-akzent); color: var(--v-f-auf-akzent); border: 0; border-radius: var(--v-ecke-steuer); padding: var(--v-ab-8) var(--v-ab-24); }
.zeile button:hover, .buehne > button:hover { background: var(--v-f-akzent-tief); }
input { font: inherit; flex: 1; min-width: 0; min-height: var(--v-ziel); padding: var(--v-ab-8) var(--v-ab-12); border: var(--v-strich) solid var(--v-f-linie-steuer); border-radius: var(--v-ecke-steuer); background: var(--v-f-flaeche); color: var(--v-f-text); }
.zitat { margin: var(--v-ab-8) 0; padding: var(--v-ab-8) var(--v-ab-12); background: var(--v-f-puder-zart); border-left: var(--v-strich-wahl) solid var(--v-f-akzent); border-radius: var(--v-ecke-steuer); font-weight: var(--v-gw-stark); }
.mitte { display: flex; flex-direction: column; align-items: center; gap: var(--v-ab-8); margin: var(--v-ab-8) 0; }
.spirale { display: block; }
.spirale.dreht { animation: dreh linear infinite; }
@keyframes dreh { to { transform: rotate(360deg); } }
.tippbar { cursor: pointer; border-radius: 50%; }
.wortfeld { min-height: 84px; width: 100%; display: flex; align-items: center; justify-content: center; font: var(--v-gw-text) var(--v-g-28)/var(--v-z-28) var(--v-fam-titel); color: var(--v-f-text); }
.wortfeld.pink { color: var(--v-f-akzent); text-decoration: underline; text-decoration-thickness: 4px; text-underline-offset: 6px; }
.kreis { width: 150px; height: 150px; border-radius: 50%; border: var(--v-strich-wahl) solid var(--v-f-akzent); background: var(--v-f-puder); }
/* Zaehler immer mittig und gross; das Fangfeld ist ein ruhiges Feld mit Bedienrand statt eines gestrichelten Rahmens. */
.zeit { font: var(--v-gw-stark) var(--v-g-28)/var(--v-z-28) var(--v-fam-text); color: var(--v-f-akzent-tief); min-height: 1.3em; width: 100%; text-align: center; }
.fang { min-height: var(--v-ziel); width: 100%; display: flex; align-items: center; justify-content: center; border-radius: var(--v-ecke-steuer); border: var(--v-strich) solid var(--v-f-linie-steuer);
  background: var(--v-f-flaeche); padding: var(--v-ab-8) var(--v-ab-16); text-align: center; font-weight: var(--v-gw-stark); color: var(--v-f-text); }
.warnung { margin: var(--v-ab-4) 0 var(--v-ab-12); }
.fuss { flex: none; display: flex; justify-content: space-between; align-items: center; gap: var(--v-ab-8); margin-top: var(--v-ab-12); font: var(--v-gw-stark) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); color: var(--v-f-text-leise); }
.erklaerung { flex: none; margin: var(--v-ab-8) 0 0; font: var(--v-gw-text) var(--v-g-14)/var(--v-z-14) var(--v-fam-text); color: var(--v-f-text-leise); }
.hilfe-link { color: var(--v-f-akzent-tief); font-weight: var(--v-gw-stark); text-decoration: underline; cursor: pointer; }
/* Runde 3: die Trefferflaeche des Verweises im Satz folgt dem Geraet (Rechner 44, Handy 48). Das Wort bleibt unten in seiner Zeile; der Rand oben
   zieht den Ueberstand wieder ab (Zeile plus die zweimal 2 Innenabstand, zusammen ab-4), die Zeile bleibt so hoch wie vorher. Die Flaeche reicht
   genau ueber die Zeile darueber, also nie aus dem Absatz (der Satz davor fuellt immer mindestens eine Zeile) und nie nach unten in den Rollbereich. */
.erklaerung .hilfe-link { display: inline-flex; align-items: flex-end; padding: 2px 0; min-height: var(--v-ziel); margin-top: calc(var(--v-z-14) + var(--v-ab-4) - var(--v-ziel)); }
.hilfe-link:focus-visible { outline: var(--v-fokus-breite) solid var(--v-f-fokus); outline-offset: var(--v-fokus-abstand); border-radius: var(--v-ecke-steuer); }
/* Runde 2 (Pruefer K4a): das Ziel folgt dem Geraet (Rechner 44, Handy 48). Der senkrechte Rand zieht genau den Ueberstand ueber die Zeile wieder ab, die Fusszeile bleibt so hoch wie ihre Schrift. */
.fuss .hilfe-link { display: inline-flex; align-items: center; justify-content: center; min-width: var(--v-ziel); min-height: var(--v-ziel);
  margin: calc((var(--v-z-14) - var(--v-ziel)) / 2) calc(-1 * var(--v-ab-8)) calc((var(--v-z-14) - var(--v-ziel)) / 2) 0; text-decoration: none; font-size: var(--v-g-14); }
.ansage { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 520px) { .huelle { padding: 0; } .karte { max-width: none; min-height: 100%; border-radius: 0; border-width: 0; } }
@media (prefers-reduced-motion: reduce) { .spirale.dreht { animation: none; } }
`);
