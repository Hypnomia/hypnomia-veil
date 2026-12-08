// Einstellungsseite, Bereiche (Phase 11 E4d1, Entscheidungen 245 und 279; E9d): baut die Reiterleiste (tablist mit acht tab) mit `baueReiterleiste` aus den Bausteinen
// der Gestalt Rose und haelt Reiter, Adresse und Sichtbarkeit zusammen. Alle Panels stehen beim Laden vollstaendig im Dokument, nicht gewaehlte sind nur mit
// `hidden` ausgeblendet. Das Oeffnen der Seite und jeder Wechsel schreiben NICHTS in den Speicher (nur der Anker der Adresse aendert sich).
// Pfeile, Pos1 und Ende bewegen nur den Fokus (wie in jeder Gruppe der Bausteine); gewaehlt wird mit Klick, Leertaste oder Eingabe.
// Der Text jedes Reiters ist genau der Name des Bereichs; ein Unterwert (Ledger: "Today 12", About and help: die Version) steht als Geschwister `span.nav-wert` neben dem Knopf.
import './reiter.css';
import { baueReiterleiste } from '../../src/oberflaeche/bausteine/rose';
import { NAV_FUSS, NAV_OBEN, REITER, STANDARD_REITER, ankerFuerReiter, type ReiterId } from './reiter-daten';

const nav = document.getElementById('sprung');

// Die Leiste in der Lage "seite" (Pfeil hoch und runter, Pos1, Ende macht der Baustein; Pfeil links und rechts kommen unten dazu, wie bisher).
const leiste = baueReiterleiste({
  etikett: 'Settings',
  lage: 'seite',
  reiter: REITER.map((r) => ({ kennung: r.id, text: r.name, zeichen: r.zeichen })),
  gewaehlt: STANDARD_REITER,
  beiWahl: (k) => waehle(k as ReiterId),
});
const liste = leiste.wurzel;
liste.id = 'reiter-liste';
nav?.append(liste);

const tabs = new Map<ReiterId, HTMLButtonElement>();
const panels = new Map<ReiterId, HTMLElement>();
const knoepfe = [...liste.querySelectorAll<HTMLButtonElement>('[role=tab]')];
REITER.forEach((r, i) => {
  const tab = knoepfe[i]!;
  tab.id = `reiter-${r.id}`;
  tab.setAttribute('aria-controls', `panel-${r.id}`);
  tab.dataset.reiter = r.id;
  if (r.kurz) tab.dataset.kurz = r.kurz;
  tabs.set(r.id, tab);
  const panel = document.getElementById(`panel-${r.id}`);
  if (panel) panels.set(r.id, panel);
});

// Unterwerte als Geschwister neben dem Knopf (nicht im Knopf, nicht role=tab); der Knopf verweist per aria-describedby darauf.
function navWert(id: ReiterId, kennung: string, text: string): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'nav-wert';
  s.id = kennung;
  s.textContent = text;
  s.hidden = text === '';
  tabs.get(id)?.setAttribute('aria-describedby', kennung);
  return s;
}
const wertLedger = navWert('ledger', 'nav-wert-ledger', ''); // uebersicht.ts setzt "Today <n>"
let version = '';
try {
  version = `v${browser.runtime.getManifest().version}`;
} catch {
  version = '';
}
const wertUeber = navWert('ueber', 'nav-wert-ueber', version);

// Overview steht oben abgesetzt (ein Trenner danach), Ledger und About and help am Fuss der Navigation.
const trenner = document.createElement('div');
trenner.className = 'nav-trenner';
trenner.setAttribute('role', 'presentation');
trenner.setAttribute('aria-hidden', 'true');
tabs.get(NAV_OBEN)?.after(trenner);
const fuss = document.createElement('div');
fuss.className = 'nav-fuss';
// Fuer Lesegeraete ist der Rahmen durchsichtig: die Reiter darin bleiben Kinder der Reiterliste (der Wert daneben beschreibt seinen Reiter, siehe navWert).
fuss.setAttribute('role', 'presentation');
for (const id of NAV_FUSS) {
  const tab = tabs.get(id);
  if (tab) fuss.append(tab, id === 'ledger' ? wertLedger : wertUeber);
}
liste.append(fuss);

let gewaehlt: ReiterId = STANDARD_REITER;

// Unter 700 px ist die Leiste eine waagrecht schiebbare Zeile unter dem Kopf (Handy, E9d 2.7).
const SCHMAL = '(max-width: 699.98px)'; // wie das CSS: schmal ist width < 700px, bei genau 700 gilt die Rechner-Lage
function schmal(): boolean {
  return typeof matchMedia === 'function' && matchMedia(SCHMAL).matches;
}

// Schmal ist die Leiste eine waagrecht schiebbare Zeile: der gewaehlte Reiter wird hineingeholt, ohne die Seite zu bewegen.
function holeTabInsBild(tab: HTMLElement): void {
  if (liste.scrollWidth <= liste.clientWidth) return;
  const links = tab.offsetLeft - (liste.clientWidth - tab.offsetWidth) / 2;
  liste.scrollLeft = Math.max(0, links);
}

// Liegen rechts noch Reiter ausserhalb der schiebbaren Zeile, steht data-weiter (der Verlauf am Rand, im Seiten-CSS).
function pruefeRand(): void {
  liste.dataset.weiter = liste.scrollLeft + liste.clientWidth < liste.scrollWidth - 1 ? '1' : '0';
}
liste.addEventListener('scroll', pruefeRand, { passive: true });
addEventListener('resize', pruefeRand);

function zeige(id: ReiterId): void {
  gewaehlt = id;
  leiste.waehle(id); // aria-selected und der eine Tab-Halt
  for (const [k, panel] of panels) panel.hidden = k !== id;
  const tab = tabs.get(id);
  if (tab) holeTabInsBild(tab);
  liste.setAttribute('aria-orientation', schmal() ? 'horizontal' : 'vertical');
  pruefeRand();
}

function anker(): string {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return '';
  }
}

// Der Anker der Adresse bestimmt den Reiter: das Element mit dieser id liegt in einem Panel, dieses Panel wird geoeffnet und das Ziel in den Blick
// geholt (ein Element in einem verborgenen Panel konnte der Browser nicht anspringen). Ohne Anker (oder bei einem Anker ausserhalb der Panels)
// bleibt der Reiter, wie er ist; beim Laden ist das der Standard.
function ausAnker(): void {
  const id = anker();
  const ziel = id ? document.getElementById(id) : null;
  const panel = ziel?.closest<HTMLElement>('[data-reiter]') ?? null;
  const reiter = panel?.dataset.reiter as ReiterId | undefined;
  if (ziel && reiter && tabs.has(reiter)) {
    zeige(reiter);
    ziel.scrollIntoView({ block: 'start' });
    return;
  }
  if (!id) zeige(STANDARD_REITER);
  else zeige(gewaehlt);
}

// Klick auf einen Reiter: der Anker des Reiters kommt in die Adresse (ein Eintrag im Verlauf, Zurueck wechselt den Reiter), ohne Sprung zum Anker.
function waehle(id: ReiterId): void {
  if (id !== gewaehlt) {
    const neu = `#${ankerFuerReiter(id)}`;
    if (location.hash !== neu) history.pushState(null, '', neu);
    zeige(id);
  }
  // Steht die Seite unterhalb des Anfangs des Inhalts, geht sie an den Anfang des Inhalts, damit er nicht von oben abgeschnitten steht. "Unterhalb" heisst: weniger Platz
  // als der klebende Kopf braucht (`--polster-oben`, grund.ts), nicht erst ueber dem Fensterrand: nach dem Wechsel auf einen kuerzeren Bereich klemmt der Browser die
  // Scrollstelle, und der Inhalt kann dann mit der Ueberschrift unter dem Kopf stehen.
  const mitte = document.querySelector<HTMLElement>('.reiter-mitte');
  const polster = parseFloat(document.documentElement.style.getPropertyValue('--polster-oben')) || 0;
  if (mitte && mitte.getBoundingClientRect().top < polster) mitte.scrollIntoView({ block: 'start' });
}

// Der Baustein bewegt den Fokus mit Pfeil hoch und runter; hier kommen Pfeil links und rechts dazu (wie bisher). Gewaehlt wird noch nichts.
liste.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const reihe = [...tabs.values()];
  const jetzt = reihe.indexOf(document.activeElement as HTMLButtonElement);
  if (jetzt < 0) return;
  const nach = e.key === 'ArrowRight' ? (jetzt + 1) % reihe.length : (jetzt - 1 + reihe.length) % reihe.length;
  e.preventDefault();
  for (const t of reihe) t.tabIndex = t === reihe[nach] ? 0 : -1;
  reihe[nach]!.focus();
});

addEventListener('hashchange', ausAnker);
matchMedia?.(SCHMAL).addEventListener?.('change', () => zeige(gewaehlt));

ausAnker();
