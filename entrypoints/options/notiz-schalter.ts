// Einstellungsseite, About and help: der Schalter "Mia's notes about the Pack" (Demo C1, P5, Regeln N2 und N7). Er steht im Platz `div#notiz-schalter-zeile`, sein Wert ist
// `!packNotiz.aus` (Stand in `storage.local.packNotiz`, src/pack-notiz/). Aus ruft `nachAbstellen`, An `nachEinschalten`; ein ungelesener Stand (null) schreibt nichts ausser
// `nachAbstellen`. Scheitert das Speichern, sagt die Seite FEHLER_SPEICHERN (`#speicher-meldung`) und der Schalter steht wieder auf dem gespeicherten Stand. Der Schalter folgt
// Aenderungen des Standes (`storage.onChanged`, zum Beispiel "Don't remind me again" im Popup). Nur `entrypoints/options/` und `entrypoints/popup/` nennen src/pack-notiz/.
import { PACK_NOTIZ_SCHLUESSEL, vervollstaendigePackNotiz } from '../../src/pack-notiz/logik';
import { ladePackNotiz, speicherePackNotiz } from '../../src/pack-notiz/speicher';
import { haengeSchalter } from './schalter-ort';
import { zeigeSpeicherFehler, loescheSpeicherFehler } from './grund-speichern';
import { NOTIZ_SCHALTER_TEXTE, notizSchalterWert, notizSchreibteil } from './demo-texte';

const ort = document.getElementById('notiz-schalter-zeile');

if (ort) {
  const schalter = haengeSchalter(
    'notiz-schalter',
    {
      titel: NOTIZ_SCHALTER_TEXTE.titel,
      hinweis: NOTIZ_SCHALTER_TEXTE.hinweis,
      beiAenderung: (an) => void aendere(an),
    },
    ort,
  );
  // Der Schalter zeigt den gespeicherten Stand; bis er gelesen ist (oder wenn er nicht lesbar ist), steht er aus (ungelesen heisst "nicht zeigen").
  const zeigeGespeichert = async (): Promise<void> => schalter.setze(notizSchalterWert(await ladePackNotiz()));

  async function aendere(an: boolean): Promise<void> {
    try {
      const teil = notizSchreibteil(an, await ladePackNotiz());
      if (teil === null) throw new Error('Stand nicht gelesen');
      await speicherePackNotiz(teil);
      loescheSpeicherFehler();
    } catch {
      zeigeSpeicherFehler();
      await zeigeGespeichert();
    }
  }

  const horcher = (aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void => {
    if (bereich !== 'local' || !(PACK_NOTIZ_SCHLUESSEL in aenderungen)) return;
    schalter.setze(!vervollstaendigePackNotiz(aenderungen[PACK_NOTIZ_SCHLUESSEL]?.newValue).aus);
  };
  browser.storage.onChanged.addListener(horcher);
  window.addEventListener('pagehide', () => browser.storage.onChanged.removeListener(horcher), { once: true });
  void zeigeGespeichert();
}
