// Schriften der Rose fuer die Schichten auf fremden Seiten (E9e). Weg wie in Phase 8b: `@font-face` greift in geschlossenen Wurzeln nicht, darum
// holt das Content-Script die Dateien einmal je Dokument ueber den Hintergrund (Base64, Vertrag NachrichtHintergrundSchrift) und legt sie per
// `FontFace` aus Daten in `document.fonts` an, unter den Zufallsnamen aus `rose-wurzel.ts`. Kein Netz, keine CSP der Seite betroffen.
// Scheitert etwas, bleibt die Systemschrift (Rueckfall in --v-fam-*), nie ein Fehler fuer den Aufrufer.
import type { AntwortSchrift, NachrichtHintergrundSchrift } from '../nachrichten';
import { SCHRIFTEN_ROSE } from '../oberflaeche/design/werte';
import { schichtFamilie } from './rose-wurzel';

// Vier Schnitte je Dokument (rund 63 KB): Titel, Lesetext, betonter Text und Mias Stimme (kursiv 500). 500 und 700 nimmt der Browser vom
// naechsten vorhandenen Schnitt.
const SCHNITTE = SCHRIFTEN_ROSE.filter(
  (s) => s.datei === 'schrift/serif-400.woff2' || s.datei === 'schrift/sans-400.woff2' || s.datei === 'schrift/sans-600.woff2' || s.datei === 'schrift/sans-500-kursiv.woff2',
);

// Ein Fehlschlag wird nicht fuer immer gemerkt: hoechstens drei Wiederholungen, die naechste fruehestens nach der Pause.
const WIEDERHOLUNGEN = 3;
const PAUSE_MS = 5000;

let laden: Promise<boolean> | null = null;
let gescheitert = false;
let fehlschlaege = 0;
let letzterFehlMs = 0;
const geladen = new Set<string>();

function darfWiederholen(jetztMs: number): boolean {
  return fehlschlaege <= WIEDERHOLUNGEN && jetztMs - letzterFehlMs >= PAUSE_MS;
}

function puffer(b64: string): ArrayBuffer {
  const text = atob(b64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}

async function ladeEine(s: (typeof SCHRIFTEN_ROSE)[number]): Promise<boolean> {
  const n: NachrichtHintergrundSchrift = { ziel: 'hintergrund', typ: 'schrift', datei: s.datei };
  const a = (await browser.runtime.sendMessage(n)) as AntwortSchrift | undefined;
  if (!a || a.ok !== true || typeof a.base64 !== 'string') return false;
  if (geladen.has(s.datei)) return true;
  const ff = new FontFace(schichtFamilie(s.familie), puffer(a.base64), { weight: s.gewicht, style: s.stil, display: 'swap' });
  await ff.load();
  document.fonts.add(ff);
  geladen.add(s.datei);
  return true;
}

/** Darf ein neuer Ladeversuch starten (nach einem Fehlschlag erst nach der Pause, nach der dritten Wiederholung nie mehr)? */
export function schichtSchriftVersuchMoeglich(): boolean {
  return !laden || (gescheitert && darfWiederholen(performance.now()));
}

/** Laedt die Schriften der Rose je Dokument; liefert true, wenn alle angelegt sind. Mehrfache Aufrufe teilen sich einen Lauf. */
export function ladeSchichtSchriften(): Promise<boolean> {
  if (!laden || (gescheitert && darfWiederholen(performance.now()))) {
    gescheitert = false;
    laden = (async () => {
      let ok = false;
      try {
        if (typeof FontFace === 'function' && document.fonts) {
          const ergebnisse = await Promise.all(SCHNITTE.map((s) => ladeEine(s).catch(() => false)));
          ok = ergebnisse.every(Boolean);
        }
      } catch {
        ok = false;
      }
      if (ok) fehlschlaege = 0;
      else {
        gescheitert = true;
        fehlschlaege += 1;
        letzterFehlMs = performance.now();
      }
      return ok;
    })();
  }
  return laden;
}
