// Einstellungsseite, Bereich Overview (E9d, Vertrag Abschnitt 2.4): die Zustandsliste ("What Mia does right now", je Zeile Zeichen, Was, Wert und "Change"), Mias Satz zum
// vollen Griff (#griff-voll, F2), die Ledger-Zeile (#uebersicht-ledger) und der Unterwert "Today <n>" an der Navigation. Die Uebersicht LIEST nur: sie schreibt nie in die Einstellungen,
// nie ins Pack und nie in den Ledger. Sie folgt Aenderungen (Einstellungen, Pack, Stand der Steigerung, Ledger) und der Uhr (einmal je Minute, fuer "heute" und strenge Zeiten).
// Die Rechnung steht rein in uebersicht-texte.ts (Einheitstest). Alle Texte nur per textContent.
import { beiEinstellungsAenderung, ladeEinstellungen, type Einstellungen } from '../../src/einstellungen';
import { LEDGER_SCHLUESSEL } from '../../src/ledger/vertrag';
import { PACK_SPEICHER_SCHLUESSEL, kurzAusRoh, ladePackKurz, type PackKurz } from '../../src/pack/vertrag';
import { STEIGERUNG_SCHLUESSEL } from '../../src/steigerung';
import { baueZeichen } from '../../src/oberflaeche/bausteine/rose';
import { UEBERSICHT_TEXTE, griffSatz, ledgerAnzeige, uebersichtWerte, type UebersichtZeile } from './uebersicht-texte';
import { ankerFuerReiter, type ReiterId } from './reiter-daten';

function neu<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

const liste = document.getElementById('stand-liste');
const griff = document.getElementById('griff-voll');
const ledgerOrt = document.getElementById('uebersicht-ledger');

// "Change": den Bereich oeffnen (Klick auf den Reiter, damit Adresse und Verlauf stimmen), zum Ziel rollen und den Fokus in den Bereich setzen: auf den Titel des Bereichs
// (h1.titel im Kopf des Panels) oder, bei einem genaueren Ziel, auf dessen Ueberschrift. Sonst fiele der Fokus mit dem verborgenen Panel auf body.
function springe(reiter: ReiterId, ziel: string | null): void {
  document.getElementById(`reiter-${reiter}`)?.click();
  const stelle = ziel ? document.getElementById(ziel) : null;
  stelle?.scrollIntoView({ block: 'start' });
  const panel = document.getElementById(`panel-${reiter}`);
  const bereich = !ziel || ziel === ankerFuerReiter(reiter);
  const ueberschrift = bereich ? panel?.querySelector<HTMLElement>('h1.titel') : stelle?.matches('h1,h2,h3') ? stelle : stelle?.querySelector<HTMLElement>('h1,h2,h3');
  const fokus = ueberschrift ?? panel?.querySelector<HTMLElement>('h1.titel') ?? null;
  if (!fokus) return;
  if (!fokus.hasAttribute('tabindex')) fokus.tabIndex = -1;
  fokus.focus({ preventScroll: true });
}

function weiterKnopf(wort: string, label: string, beiKlick: () => void): HTMLButtonElement {
  const k = neu('button', 'weiter');
  k.type = 'button';
  k.setAttribute('aria-label', label);
  k.append(neu('span', 'weiter-wort', wort), baueZeichen('weiter', true));
  k.addEventListener('click', beiKlick);
  return k;
}

// ---------- Zustandsliste ----------

interface ZeilenTeile {
  li: HTMLElement;
  was: HTMLElement;
  teil: HTMLElement;
  haupt: HTMLElement;
  neben: HTMLElement;
  knopf: HTMLButtonElement;
}
const zeilen = new Map<string, ZeilenTeile>();

function baueZeile(z: UebersichtZeile): ZeilenTeile {
  const li = neu('div', 'stand-zeile');
  li.setAttribute('role', 'listitem');
  li.dataset.zeile = z.id;
  const was = neu('span', 'stand-was');
  const teil = neu('span', 'stand-teil');
  const wert = neu('span', 'stand-wert');
  const haupt = neu('span', 'haupt');
  const neben = neu('span', 'neben');
  wert.append(haupt, document.createTextNode(' '), neben); // ein Leerzeichen: Lesegeraete lesen beide Werte getrennt
  const knopf = weiterKnopf(UEBERSICHT_TEXTE.aendern, UEBERSICHT_TEXTE.aendernLabel(z.was), () => springe(z.reiter, z.ziel));
  knopf.dataset.ziel = z.ziel;
  li.append(baueZeichen(z.zeichen), was, wert, knopf);
  return { li, was, teil, haupt, neben, knopf };
}

function zeichneListe(e: Einstellungen, pack: PackKurz | null, packLesbar: boolean): void {
  if (!liste) return;
  const soll = uebersichtWerte(e, pack, packLesbar);
  const ids = new Set(soll.map((z) => z.id));
  for (const [id, t] of zeilen) {
    if (!ids.has(id as UebersichtZeile['id'])) {
      t.li.remove();
      zeilen.delete(id);
    }
  }
  soll.forEach((z, i) => {
    let t = zeilen.get(z.id);
    if (!t) {
      t = baueZeile(z);
      zeilen.set(z.id, t);
    }
    // Nur bei geaendertem Text setzen (die Liste ist ein Lesefeld, sie flackert und meldet nichts neu).
    if (t.was.firstChild?.textContent !== z.was) t.was.replaceChildren(document.createTextNode(z.was));
    if (z.teil) {
      if (t.teil.textContent !== z.teil) t.teil.textContent = z.teil;
      if (t.teil.parentElement !== t.was) t.was.append(t.teil);
    } else t.teil.remove();
    t.li.classList.toggle('teil', z.teil !== null);
    if (t.haupt.textContent !== z.wert) t.haupt.textContent = z.wert;
    t.neben.hidden = z.neben === null;
    const nebenText = z.neben ?? '';
    if (t.neben.textContent !== nebenText) t.neben.textContent = nebenText;
    if (liste.children[i] !== t.li) liste.insertBefore(t.li, liste.children[i] ?? null);
  });
}

// ---------- Ledger-Zeile ----------

let ledgerRoh: unknown;
let ledgerGelesen = false;
let ledgerHeute: HTMLElement | null = null;
let ledgerGesamt: HTMLElement | null = null;
if (ledgerOrt) {
  const kopf = neu('div', 'buch-kopf');
  const wert = neu('p', 'stand-wert');
  ledgerHeute = neu('span', 'haupt zahl');
  ledgerGesamt = neu('span', 'neben zahl');
  wert.append(ledgerHeute, document.createTextNode(' '), ledgerGesamt);
  kopf.append(baueZeichen('buch'), wert, weiterKnopf(UEBERSICHT_TEXTE.alleAnsehen, UEBERSICHT_TEXTE.alleAnsehenLabel, () => springe('ledger', null)));
  ledgerOrt.replaceChildren(kopf);
}

function zeichneLedger(): void {
  const z = ledgerAnzeige(ledgerRoh, ledgerGelesen, new Date());
  // Nicht gelesen: keine Zahl (kein "0 pictures covered today"), nur der Name und "See all".
  if (ledgerHeute) ledgerHeute.textContent = z ? UEBERSICHT_TEXTE.ledgerHeute(z.heute) : '';
  if (ledgerGesamt) ledgerGesamt.textContent = z ? UEBERSICHT_TEXTE.ledgerGesamt(z.gesamt) : '';
  // der Unterwert an der Navigation (reiter.ts legt den Platz an)
  const nav = document.getElementById('nav-wert-ledger');
  if (nav) {
    nav.textContent = z ? UEBERSICHT_TEXTE.navHeute(z.heute) : '';
    nav.hidden = !z;
  }
}

// ---------- Stand ----------

let einstellungen: Einstellungen | null = null;
let pack: PackKurz | null = null;
let packGelesen = false;
let packLesbar = true; // false: der Speicher gab einen Fehler, die Uebersicht sagt dann nichts ueber das Pack
let steigerungRoh: unknown;
let steigerungGelesen = false;

function zeichneGriff(): void {
  if (!griff) return;
  const satz = griffSatz(einstellungen, pack, packGelesen && packLesbar, steigerungRoh, steigerungGelesen, new Date());
  griff.textContent = satz ?? '';
  griff.hidden = satz === null;
}

function zeichne(): void {
  if (einstellungen && packGelesen) zeichneListe(einstellungen, pack, packLesbar);
  zeichneGriff();
}

beiEinstellungsAenderung((e) => {
  einstellungen = e;
  zeichne();
});
void ladeEinstellungen().then(
  (e) => {
    einstellungen = e;
    zeichne();
  },
  () => undefined,
);
void ladePackKurz().then(
  (p) => {
    pack = p;
    packGelesen = true;
    zeichne();
  },
  () => {
    pack = null;
    packGelesen = true;
    packLesbar = false;
    zeichne();
  },
);
void browser.storage.local.get([STEIGERUNG_SCHLUESSEL, LEDGER_SCHLUESSEL]).then(
  (a) => {
    steigerungRoh = a[STEIGERUNG_SCHLUESSEL];
    steigerungGelesen = true;
    ledgerRoh = a[LEDGER_SCHLUESSEL];
    ledgerGelesen = true;
    zeichneGriff();
    zeichneLedger();
  },
  () => {
    // Nicht lesbar: kein Satz zum Griff und keine Ledger-Zahl (ungelesen heisst: nichts behaupten).
    zeichneLedger();
  },
);
browser.storage.onChanged.addListener((aenderungen: Record<string, { newValue?: unknown }>, bereich: string) => {
  if (bereich !== 'local') return;
  if (PACK_SPEICHER_SCHLUESSEL in aenderungen) {
    pack = kurzAusRoh(aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue);
    packGelesen = true;
    packLesbar = true;
    zeichne();
  }
  if (STEIGERUNG_SCHLUESSEL in aenderungen) {
    steigerungRoh = aenderungen[STEIGERUNG_SCHLUESSEL]?.newValue;
    steigerungGelesen = true;
    zeichneGriff();
  }
  if (LEDGER_SCHLUESSEL in aenderungen) {
    ledgerRoh = aenderungen[LEDGER_SCHLUESSEL]?.newValue;
    ledgerGelesen = true;
    zeichneLedger();
  }
});
// "Heute" rollt um Mitternacht um und strenge Zeiten beginnen und enden: neu zeigen, wenn die Seite wieder sichtbar wird und einmal je Minute.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    zeichneLedger();
    zeichneGriff();
  }
});
setInterval(() => {
  zeichneLedger();
  zeichneGriff();
}, 60_000);
