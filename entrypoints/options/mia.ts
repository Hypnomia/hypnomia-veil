// Einstellungsseite, Mia in jedem Bereich (E9d, Vertrag Abschnitt 2.5): je Bereich mit `div.mia[data-mia]` eine Figur ueber `zeigeChibi` (Demo-Chibi oder Pack-Chibi; ohne Bild
// bleibt das Bild verborgen und die Blase steht allein). Die Figur ist Zierde (`alt=""`), der Satz steht als Text daneben. Saetze: nur VORHANDENE Saetze des Produkts.
// Wo der Satz ein Element mit Kennung ist (#status, #stil-hinweis, #erw-pack-hinweis, #kon-pack-hinweis), steht es schon in index.html in der Blase und andere Module
// fuellen es; hier kommen nur die Saetze, die sonst kein Modul schreibt (What I cover, Mia’s Ledger; der Satz des Bereichs Mia Pack folgt dem Pack-Stand in zeichneBilder). About and help hat keine Figur.
import { LEDGER_EINLEITUNG } from '../../src/ledger/texte';
import { zeigeChibi } from '../../src/oberflaeche/chibi-platz';
import { PACK_SPEICHER_SCHLUESSEL, kurzAusRoh, ladePackKurz, type PackKurz } from '../../src/pack/vertrag';
import type { ChibiPose } from '../../src/chibi';
import { MIA_SATZ_PACK_MIT, MIA_SATZ_PACK_OHNE, MIA_SATZ_ZONEN } from './uebersicht-texte';

// Posen wie die Vorlage.
const POSEN: Readonly<Record<string, ChibiPose>> = {
  uebersicht: 'arme',
  stil: 'jubeln',
  zonen: 'nein',
  erwachsen: 'schild',
  extras: 'schmollen',
  pack: 'jubeln',
  ledger: 'schild',
};

// Saetze, die dieses Modul setzt (Kennung des Elements, Satz).
const SAETZE: ReadonlyArray<readonly [string, string]> = [
  ['mia-satz-zonen', MIA_SATZ_ZONEN],
  ['mia-satz-ledger', LEDGER_EINLEITUNG],
];
for (const [id, satz] of SAETZE) {
  const e = document.getElementById(id);
  if (e) e.textContent = satz;
}

function zeichneBilder(pack: PackKurz | null): void {
  const satzPack = document.getElementById('mia-satz-pack');
  if (satzPack) satzPack.textContent = pack ? MIA_SATZ_PACK_MIT : MIA_SATZ_PACK_OHNE;
  for (const wurzel of document.querySelectorAll<HTMLElement>('.mia[data-mia]')) {
    const pose = POSEN[wurzel.dataset.mia ?? ''];
    const bild = wurzel.querySelector<HTMLImageElement>('img');
    if (pose && bild) void zeigeChibi(bild, pose, pack);
  }
}

void ladePackKurz().then(
  (p) => zeichneBilder(p),
  () => zeichneBilder(null),
);
browser.storage.onChanged.addListener((aenderungen: Record<string, { newValue?: unknown }>, bereich: string) => {
  if (bereich === 'local' && PACK_SPEICHER_SCHLUESSEL in aenderungen) zeichneBilder(kurzAusRoh(aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue));
});
