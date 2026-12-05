// Einstieg der Musterseite tests/fixtures/bausteine-rose.html (E9c): jeder bestehende Baustein und jeder neue Baustein in jedem Zustand, je Fall ein
// section[data-fall]. Die Griffe liegen unter window.__r, jede Aenderung des Nutzers landet in window.__r.log. Waehlbar ueber die Adresse:
// ?luft=dicht setzt data-luft="dicht" an <html>, ?handy=1 setzt data-handy="1". Nur fuer den Test, nie im Release-Bau. Alle Texte sind Testtexte.
import { STANDARD, ZONEN, type Zone } from '../../src/einstellungen.ts';
import type { ZonenStand } from '../../src/einstieg/zonen.ts';
import { belebeRegler } from '../../src/oberflaeche/design/regler.ts';
import {
  baueAufklapper, baueAuswahl, baueErklaerung, baueHinweis, baueKleidungsfrage, baueSchalter, baueStufenwahl, baueVorschauPlatz, baueWahlkarten, baueZonenwahl,
  STUFENLISTEN,
} from '../../src/oberflaeche/bausteine/bausteine.ts';
import { el, knopf } from '../../src/oberflaeche/bausteine/dom.ts';
import {
  baueDialog, baueFeld, baueGruppe, baueKnopf, baueMeldung, baueReiterleiste, baueZeichen, baueZeile, baueZustand, ZEICHEN_NAMEN,
  type KnopfArt, type MeldungsArt,
} from '../../src/oberflaeche/bausteine/rose.ts';

const adresse = new URLSearchParams(location.search);
if (adresse.get('luft') === 'dicht') document.documentElement.dataset.luft = 'dicht';
if (adresse.get('handy') === '1') document.documentElement.dataset.handy = '1';

const log: Array<{ von: string; wert: unknown }> = [];
const melde = (von: string) => (wert: unknown) => void log.push({ von, wert: JSON.parse(JSON.stringify(wert ?? null)) });
const meldeOhne = (von: string) => () => void log.push({ von, wert: null });
const erkl = (n: string) => ({ knopfLabel: `What does ${n} do?`, text: `Explanation of ${n}.` });
const sek = (ms: number) => `${(ms / 1000).toFixed(0)} s`;
const zeigeGenau = (w: number) => String(Math.round(w * 10000) / 10000);

const namen = Object.fromEntries(ZONEN.map((z) => [z, z.toUpperCase()])) as Record<Zone, string>;
let gespeichert: ZonenStand = JSON.parse(JSON.stringify(STANDARD.zonen)) as ZonenStand;
const speichere = (von: string) => (neu: ZonenStand) => {
  gespeichert = JSON.parse(JSON.stringify(neu));
  melde(von)(neu);
};
const bild = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 40 30');
  return s;
};
const platzhalterBild = (klasse: string) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 30 40');
  s.setAttribute('class', klasse);
  const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  r.setAttribute('width', '30');
  r.setAttribute('height', '40');
  r.setAttribute('fill', 'currentColor');
  s.append(r);
  return s;
};
const absatz = (text: string) => el('p', '', text);

// ---------- bestehende Bausteine ----------
const stufenGesperrt = baueStufenwahl({
  titel: 'Locked mood',
  liste: STUFENLISTEN.stimmung,
  wert: STANDARD.schwelle,
  exakt: { titel: 'Exact value', formatiere: zeigeGenau, reglerLabel: 'Exact locked mood' },
});
for (const s of stufenGesperrt.gruppe.querySelectorAll<HTMLButtonElement>('.v-stufe')) s.disabled = true;
stufenGesperrt.regler.disabled = true;

const wahlkartenGesperrt = baueWahlkarten({
  titel: 'Locked cards',
  karten: [
    { id: 'eins', titel: 'One', satz: 'First card' },
    { id: 'zwei', titel: 'Two', satz: 'Second card' },
    { id: 'drei', titel: 'Three', satz: 'Third card' },
  ],
  wert: 'eins',
  spalten: 3,
  beiAenderung: melde('wahlkartenGesperrt'),
});
wahlkartenGesperrt.setzeGesperrt(['zwei', 'drei']);

const auswahlGesperrt = baueAuswahl({ titel: 'Locked pointer', optionen: [{ wert: 'a', text: 'My spiral' }, { wert: 'b', text: 'My heart' }], wert: 'a' });
auswahlGesperrt.auswahl.disabled = true;

const zonen = baueZonenwahl({
  titel: 'Zones',
  erklaerung: erkl('zones'),
  karten: { koerper: { titel: 'Body', satz: 'default zones' }, 'koerper-gesicht': { titel: 'Body and face' }, alles: { titel: 'Everything' } },
  einzeln: { titel: 'Pick one by one', stand: (n, g) => `${n} of ${g} on`, gruppenLabel: 'Single zones', namen },
  zonen: () => gespeichert,
  beiAenderung: speichere('zonen'),
});
zonen.aufklapper.setzeOffen(true);
// Gesperrte Chips: der Baustein kennt keinen Sperrzustand fuer Chips, darum wird hier von Hand gesperrt (Zustand disabled wie bei Knoepfen)
const zonenGesperrt = baueZonenwahl({
  titel: 'Zones locked',
  erklaerung: erkl('locked zones'),
  karten: { koerper: { titel: 'Body', satz: 'default zones' }, 'koerper-gesicht': { titel: 'Body and face' }, alles: { titel: 'Everything' } },
  einzeln: { titel: 'Pick one by one', stand: (n, g) => `${n} of ${g} on`, gruppenLabel: 'Single zones locked', namen },
  zonen: () => gespeichert,
  beiAenderung: () => undefined,
});
zonenGesperrt.aufklapper.setzeOffen(true);
for (const c of Object.values(zonenGesperrt.chips)) c.disabled = true;

// Vorschau: Platz des Bausteins plus die Teile der Live-Vorschau (Kachel, Punkte, Fenster, Marke, Satz, Knopf), von Hand gebaut mit denselben Klassen
function baueVorschauAnsicht(): HTMLElement {
  const platz = baueVorschauPlatz({ label: 'Preview', etikett: 'Showing' });
  const kachel = knopf('v-vorschau-kachel');
  kachel.setAttribute('aria-label', 'Open the big preview');
  kachel.append(platzhalterBild('v-vorschau-skizze'));
  platz.flaeche.append(kachel);
  const marke = el('span', 'v-vorschau-marke', 'Pack');
  platz.flaeche.parentElement?.append(marke);
  const punkte = el('div', 'v-vorschau-punkte');
  punkte.setAttribute('role', 'group');
  punkte.setAttribute('aria-label', 'Example pictures');
  const knoepfe = ['Front', 'Side', 'Back', 'Close'].map((n, i) => {
    const k = knopf('v-vorschau-punkt');
    k.setAttribute('aria-label', n);
    k.append(el('span', 'v-vorschau-punkt-marke'));
    k.tabIndex = i === 0 ? 0 : -1;
    if (i === 0) k.setAttribute('aria-current', 'true');
    return k;
  });
  punkte.append(...knoepfe);
  const hinweis = el('p', 'v-vorschau-hinweis', 'Just an example picture.');
  const satz = el('p', 'v-vorschau-schau', 'Right now I use something else for you.');
  const zurueck = knopf('v-vorschau-zurueck', 'Back to yours');
  const dialog = el('dialog', 'v-vorschau-dialog');
  dialog.setAttribute('aria-label', 'Example pictures');
  const zu = knopf('v-vorschau-zu', 'Close');
  dialog.append(platzhalterBild('v-vorschau-gross'), el('p', 'v-vorschau-dialog-hinweis', 'Just an example picture.'), zu);
  zu.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => kachel.focus());
  kachel.addEventListener('click', () => dialog.showModal());
  platz.element.append(punkte, hinweis, satz, zurueck, dialog);
  return platz.element;
}

// ---------- neue Bausteine ----------
const KNOPF_ARTEN: KnopfArt[] = ['umriss', 'voll', 'still', 'text'];
const knoepfeArten = el('div', 'knoepfe-reihe');
const knoepfeZustaende = el('div', 'knoepfe-reihe');
const knopfHandles: Record<string, ReturnType<typeof baueKnopf>> = {};
for (const art of KNOPF_ARTEN) {
  const a = baueKnopf({ text: `Button ${art}`, art, beiKlick: () => melde('knopf')(art) });
  const z = baueKnopf({ text: `With sign ${art}`, art, zeichen: 'weiter', beiKlick: () => melde('knopf')(`${art}-zeichen`) });
  knoepfeArten.append(a.wurzel, z.wurzel);
  const g = baueKnopf({ text: `Locked ${art}`, art, beiKlick: () => melde('knopf')(`${art}-gesperrt`) });
  g.setzeGesperrt(true);
  const l = baueKnopf({ text: `Loading ${art}`, art, beiKlick: () => melde('knopf')(`${art}-laedt`) });
  l.setzeLaedt(true);
  knoepfeZustaende.append(g.wurzel, l.wurzel);
  knopfHandles[art] = a;
  knopfHandles[`${art}-gesperrt`] = g;
  knopfHandles[`${art}-laedt`] = l;
}
const knoepfeGroessen = el('div', 'knoepfe-reihe');
const haupt = baueKnopf({ text: 'Main button', art: 'voll', groesse: 'haupt', beiKlick: meldeOhne('haupt') });
const gross = baueKnopf({ text: 'Big button', art: 'voll', groesse: 'gross', zeichen: 'spiel', beiKlick: meldeOhne('gross') });
const hauptUmriss = baueKnopf({ text: 'Main outline', art: 'umriss', groesse: 'haupt', beiKlick: meldeOhne('hauptUmriss') });
const grossUmriss = baueKnopf({ text: 'Big outline', art: 'umriss', groesse: 'gross', zeichen: 'spiel', beiKlick: meldeOhne('grossUmriss') });
knoepfeGroessen.append(haupt.wurzel, gross.wurzel, hauptUmriss.wurzel, grossUmriss.wurzel);

const feldText = baueFeld({ etikett: 'Text field', art: 'text', wert: '', platzhalter: 'Type here', hilfe: 'A help text for the field.', beiEingabe: melde('feldText') });
const feldZahl = baueFeld({ etikett: 'Number field', art: 'zahl', wert: '12', beiEingabe: melde('feldZahl') });
const feldZeit = baueFeld({ etikett: 'Time field', art: 'zeit', wert: '09:30', beiEingabe: melde('feldZeit') });
const feldMehr = baueFeld({ etikett: 'Long field', art: 'mehrzeilig', wert: 'Some text', beiEingabe: melde('feldMehr') });
const feldFehler = baueFeld({ etikett: 'Field with error', art: 'text', wert: 'wrong' });
feldFehler.setzeFehler('This does not look right.');
const feldGesperrt = baueFeld({ etikett: 'Locked field', art: 'text', wert: 'locked' });
feldGesperrt.setzeGesperrt(true);
const feldLeerFehler = baueFeld({ etikett: 'Field for the error test', art: 'text', wert: '' });

const knopfZeile = baueKnopf({ text: 'Change', art: 'still', beiKlick: meldeOhne('zeileKnopf') });
const zeileFeld = baueFeld({ etikett: 'Row number', art: 'zahl', wert: '5' });
const gruppeEins = baueGruppe({ titel: 'First group', info: 'A short line that says what this group is about.' });
gruppeEins.inhalt.append(
  baueZeile({ titel: 'Row with a button', info: 'The control sits at the right edge.', steuer: knopfZeile.wurzel }),
  baueZeile({ titel: 'Row without a control' }),
  baueZeile({ titel: 'Row with a field', info: 'Another line of help.', steuer: zeileFeld.eingabe }),
);
const gruppeZwei = baueGruppe({ titel: 'Second group' });
gruppeZwei.inhalt.append(baueZeile({ titel: 'Only a row', info: 'Spacing between groups is a Luft step.' }));

const MELDUNGEN: Array<[MeldungsArt, string, { text: string; beiKlick: () => void } | undefined]> = [
  ['hinweis', 'A calm hint for you.', undefined],
  ['fehler', 'Something went wrong here.', { text: 'Try again', beiKlick: meldeOhne('meldungFehler') }],
  ['erfolg', 'All saved, well done.', undefined],
  ['gesperrt', 'This needs the Mia Pack first.', { text: 'Import the pack', beiKlick: meldeOhne('meldungGesperrt') }],
  ['leer', 'Nothing here yet.', { text: 'Add the first one', beiKlick: meldeOhne('meldungLeer') }],
  ['laedt', 'Loading, one moment.', undefined],
];
const meldungen = el('div', 'meldungen-spalte');
for (const [art, text, weg] of MELDUNGEN) meldungen.append(baueMeldung({ art, text, weg }));

const dialog = baueDialog({
  titel: 'Dialog title',
  inhalt: absatz('A short text inside the dialog.'),
  knoepfe: [
    baueKnopf({ text: 'Cancel', art: 'still', beiKlick: () => dialog.schliesse() }).wurzel,
    baueKnopf({ text: 'Confirm', art: 'voll', beiKlick: () => (melde('dialog')('bestaetigt'), dialog.schliesse()) }).wurzel,
  ],
});
const dialogAuf = baueKnopf({ text: 'Open dialog', art: 'umriss', beiKlick: () => dialog.oeffne() });
dialogAuf.wurzel.id = 'dialog-auf';
const dialogBereich = el('div', 'dialog-bereich');
dialogBereich.append(dialogAuf.wurzel, dialog.wurzel);

const REITER = [
  { kennung: 'start', text: 'Start', zeichen: 'haus' as const },
  { kennung: 'look', text: 'Look', zeichen: 'stil' as const },
  { kennung: 'eye', text: 'Eye', zeichen: 'auge' as const },
  { kennung: 'mia', text: 'Mia', zeichen: 'paket' as const },
  { kennung: 'more', text: 'More', zeichen: 'mehr' as const },
];
const reiterSeite = baueReiterleiste({ etikett: 'Side sections', lage: 'seite', reiter: REITER, gewaehlt: 'look', beiWahl: melde('reiterSeite') });
const reiterUnten = baueReiterleiste({ etikett: 'Bottom sections', lage: 'unten', reiter: REITER, gewaehlt: 'start', beiWahl: melde('reiterUnten') });

const zustandAn = baueZustand({ stand: 'an', text: 'Mia is watching' });
const zustandPause = baueZustand({ stand: 'pause', text: 'Paused for now' });
const zustandOk = baueZustand({ stand: 'ok', text: 'Pack in place' });
// Ein Text-Knopf im Zustandsfeld (liegt auf f-puder, zeigt die Regel mit f-akzent-tief)
const zustandKnopf = baueKnopf({ text: 'Details', art: 'text', beiKlick: meldeOhne('zustandKnopf') });
zustandOk.wurzel.append(zustandKnopf.wurzel);

const zeichenReihe = el('div', 'zeichen-reihe');
for (const n of ZEICHEN_NAMEN) zeichenReihe.append(baueZeichen(n), baueZeichen(n, true));

const reglerOhne = baueStufenwahl({
  titel: 'Slider mood',
  liste: STUFENLISTEN.stimmung,
  wert: STANDARD.schwelle,
  exakt: { titel: 'Exact value', formatiere: zeigeGenau, reglerLabel: 'Exact slider mood' },
});
reglerOhne.aufklapper.setzeOffen(true);

const handles = {
  schalter: baueSchalter({ titel: 'Test switch', hinweis: 'Switch hint', erklaerung: erkl('the switch'), an: false, beiAenderung: melde('schalter') }),
  schalterAn: baueSchalter({ titel: 'Second switch', an: true, beiAenderung: melde('schalterAn') }),
  gesperrt: baueSchalter({ titel: 'Locked switch', hinweis: 'Locked because of a reason', an: false, gesperrt: true, beiAenderung: melde('gesperrt') }),
  gesperrtAn: baueSchalter({ titel: 'Locked switch on', an: true, gesperrt: true }),
  stimmung: baueStufenwahl({
    titel: 'Mood',
    erklaerung: erkl('mood'),
    liste: STUFENLISTEN.stimmung,
    wert: STANDARD.schwelle,
    exakt: { titel: 'Exact value', formatiere: zeigeGenau, reglerLabel: 'Exact mood' },
    hinweisFuer: (a) => (a.markiert === null ? 'In between' : `Stage ${a.markiert}`),
    beiAenderung: melde('stimmung'),
  }),
  freilegen: baueStufenwahl({
    titel: 'Uncover',
    liste: STUFENLISTEN.freilegen,
    wert: STANDARD.quiz.freilegenMs,
    exakt: { titel: 'Exact time', formatiere: sek, reglerLabel: 'Exact seconds' },
    beiAenderung: melde('freilegen'),
  }),
  stufenGesperrt,
  reglerOffen: reglerOhne,
  auswahl: baueAuswahl({
    titel: 'Pointer',
    erklaerung: erkl('the pointer'),
    hinweis: 'Pointer hint',
    optionen: [
      { wert: 'a', text: 'My spiral' },
      { wert: 'b', text: 'My heart' },
      { wert: 'c', text: 'Yours' },
    ],
    wert: 'a',
    beiAenderung: melde('auswahl'),
  }),
  auswahlGesperrt,
  wahlkarten: baueWahlkarten({
    titel: 'Cards',
    erklaerung: erkl('the cards'),
    karten: [
      { id: 'eins', titel: 'One', satz: 'First card', bild: bild() },
      { id: 'zwei', titel: 'Two', satz: 'Second card', bild: bild() },
      { id: 'drei', titel: 'Three' },
    ],
    wert: 'zwei',
    spalten: 3,
    beiAenderung: melde('wahlkarten'),
  }),
  wahlkartenGesperrt,
  aufklapper: baueAufklapper({ titel: 'Fold', stand: 'closed', erklaerung: erkl('the fold'), inhalt: absatz('Inside the fold.') }),
  zonen,
  zonenGesperrt,
  kleidung: baueKleidungsfrage({
    titel: 'Clothes',
    erklaerung: erkl('clothes'),
    antworten: { haut: { titel: 'Bare skin only', satz: 'Clothes stay.', bild: bild() }, 'auch-bedeckt': { titel: 'Under clothes too', satz: 'Clothes too.', bild: bild() } },
    zonen: () => gespeichert,
    beiAenderung: speichere('kleidung'),
  }),
  hinweis: baueHinweis('A single hint.'),
  erklaerung: baueErklaerung(erkl('the loose help')),
  vorschau: baueVorschauAnsicht(),
  knopfArten: knoepfeArten,
  knopfZustaende: knoepfeZustaende,
  knopfGroessen: knoepfeGroessen,
  feldText: feldText.wurzel,
  feldZahl: feldZahl.wurzel,
  feldZeit: feldZeit.wurzel,
  feldMehr: feldMehr.wurzel,
  feldFehler: feldFehler.wurzel,
  feldGesperrt: feldGesperrt.wurzel,
  feldProbe: feldLeerFehler.wurzel,
  gruppeEins: gruppeEins.wurzel,
  gruppeZwei: gruppeZwei.wurzel,
  meldungen,
  dialog: dialogBereich,
  reiterSeite: reiterSeite.wurzel,
  reiterUnten: reiterUnten.wurzel,
  zustandAn: zustandAn.wurzel,
  zustandPause: zustandPause.wurzel,
  zustandOk: zustandOk.wurzel,
  zeichen: zeichenReihe,
};

const wurzel = document.getElementById('wurzel')!;
for (const [name, h] of Object.entries(handles)) {
  const huelle = document.createElement('section');
  huelle.dataset.fall = name;
  if (h instanceof HTMLElement) huelle.append(h);
  else if ('element' in h) huelle.append(h.element);
  else huelle.append(h.feld);
  wurzel.append(huelle);
}
// Der Rahmen der Musterseite fuer die Reihen: ohne eigene Farbe oder Mass, nur Abstand aus den Werten
const rahmen = document.createElement('style');
rahmen.textContent = '.knoepfe-reihe, .zeichen-reihe { display: flex; flex-wrap: wrap; gap: var(--v-ab-12); } .meldungen-spalte { display: flex; flex-direction: column; gap: var(--v-ab-12); } .dialog-bereich { display: flex; }';
document.head.append(rahmen);
belebeRegler();
(window as unknown as { __r: unknown }).__r = {
  ...handles,
  log,
  knoepfe: knopfHandles,
  haupt, gross,
  feld: { text: feldText, zahl: feldZahl, zeit: feldZeit, mehr: feldMehr, fehler: feldFehler, gesperrt: feldGesperrt, probe: feldLeerFehler },
  dialogHandle: dialog,
  reiter: { seite: reiterSeite, unten: reiterUnten },
  zustand: { an: zustandAn, pause: zustandPause, ok: zustandOk },
  gespeichert: () => gespeichert,
};
document.documentElement.dataset.bereit = '1';
