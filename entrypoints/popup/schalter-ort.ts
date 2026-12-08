// Popup, Schalter (Etappe 9 E9d): der eine Schalter-Baustein (`baueSchalter`, button mit role="switch" und aria-checked) an einem Platz der Seite.
// Der Platz ist ein leeres Element mit der Kennung `<id>-zeile` in index.html oder ein Element, das der Aufrufer selbst gebaut hat; der Knopf bekommt die Kennung
// `<id>` (dieselbe, die frueher das Kontrollkaestchen der zweiten Bauweise `label.schalter` trug). Der Stand kommt vom Aufrufer (`setze`), eine Aenderung durch die
// Person meldet `beiAenderung`. Der Schalter haelt keinen gespeicherten Stand und schreibt nichts.
import { baueSchalter, type SchalterHandle } from '../../src/oberflaeche/bausteine/bausteine';

export interface SchalterAmOrt {
  titel: string;
  hinweis?: string; // die eine Zeile unter dem Titel
  beiAenderung: (an: boolean) => void;
}

export function haengeSchalter(id: string, e: SchalterAmOrt, ort: HTMLElement | null = document.getElementById(`${id}-zeile`)): SchalterHandle {
  if (!ort) throw new Error(`Platz ${id}-zeile fehlt`);
  const h = baueSchalter({ titel: e.titel, hinweis: e.hinweis, an: false, beiAenderung: e.beiAenderung });
  h.knopf.id = id;
  ort.replaceChildren(h.element);
  return h;
}
