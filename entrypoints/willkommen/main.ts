// Einstieg (Auftrag E, PHASE-6-AUFTRAEGE-SESSION-11.md, PHASE-6-BAUPLAN Abschnitt 2): Erweiterungsseite, immer nur ein Schritt sichtbar.
// Reihenfolge: Warnung, 18+, Einwilligung, Interview (6 Seiten mit Pack, 4 ohne, jede Antwort sofort gespeichert; die Bedienelemente stehen in interview.ts), Abschluss. Texte nur per textContent.
import { aendereEinstellungen, beiEinstellungsAenderung, ladeEinstellungen, type Einstellungen } from '../../src/einstellungen';
import { QUIZ_WARNUNG_SCHLUESSEL, WARNUNG_SPIRALE_SCHLUESSEL } from '../../src/kontrolle/grenzen';
import { PACK_SPEICHER_SCHLUESSEL, kurzAusRoh, ladePackKurz, type PackKurz } from '../../src/pack/vertrag';
import { WILLKOMMEN_KANAL, aendereEinstieg } from '../../src/einstieg/speicher';
import { einstiegFertig, ladeEinstieg, type EinstiegStand } from '../../src/einstieg/vertrag';
import type { ChibiPose } from '../../src/chibi';
import { ETAPPEN, etappe, fortschritt, interviewSeiten, istInterview, naechster, startSchritt, vorheriger, type Schritt } from '../../src/einstieg/schritte';
import { INTERVIEW_SEITEN } from '../../src/einstieg/vertrag';
import '../../src/oberflaeche/design/tokens-rose.css';
import '../../src/oberflaeche/bausteine/rose.css';
import '../../src/oberflaeche/design/presets-rose.css';
import './willkommen.css';
import { hilfeAdresse } from '../../src/hilfe/anker';
import { baueSchritteListe, baueSeite, baueVorschau, linkKnopf, type Kontext, type Seite, type Speicherergebnis } from './interview';
import { TEXT } from '../../src/einstieg/texte';
import { FEHLER_SPEICHERN } from '../../src/oberflaeche/gemeinsam';
import { zeigeKernBilder } from '../../src/oberflaeche/kern-platz';
import { gibChibiFrei, zeigeChibi } from '../../src/oberflaeche/chibi-platz';
import { belebeRegler } from '../../src/oberflaeche/design/regler';
import { baueKnopf, baueMeldung, baueZeichen, type KnopfArt, type KnopfGroesse } from '../../src/oberflaeche/bausteine/rose';
import { folgeLage } from '../../src/einstieg/lage';

folgeLage('seite'); // Luft und Handy als Attribute an der Wurzel, folgt dem Fenster
belebeRegler(); // Phase 8b: gemeinsamer Regler, Fuellung bis zum Wert auch in Chromium

// Anker des Pack-Abschnitts ("Add a pack") auf der Einstellungsseite: die id `neu` steht in entrypoints/options/index.html.
const PACK_ANKER = '#neu';
// Merkt das Interview-Schritt im Tab (sessionStorage), damit Neuladen nicht auf Seite 1 zurueckwirft. Am Gate hilft das nie.
const SCHRITT_MERKER = 'veil-einstieg-schritt';
const merke = (s: string | null) => {
  try {
    if (s) sessionStorage.setItem(SCHRITT_MERKER, s);
    else sessionStorage.removeItem(SCHRITT_MERKER);
  } catch {
    // ohne Speicher einfach ohne Merken
  }
};
const gemerkt = (): string | null => {
  try {
    return sessionStorage.getItem(SCHRITT_MERKER);
  } catch {
    return null;
  }
};

// ---------- kleine Helfer (nur textContent, nie innerHTML) ----------

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element ${id} fehlt`);
  return e as T;
}

function knoten<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  if (id) e.id = id;
  return e;
}

// Knopf aus dem Baustein: Art und Groesse als Attribute (data-art, data-groesse), Kennung am Knopf.
function knopf(id: string, text: string, form: { art: KnopfArt; groesse: KnopfGroesse }, beiKlick: () => void): HTMLButtonElement {
  const k = baueKnopf({ text, art: form.art, groesse: form.groesse, beiKlick }).wurzel;
  k.type = 'button';
  k.id = id;
  return k;
}

// Mias Blase ohne Figur: Name und ihr Satz (das Element mit der Kennung wandert in die Blase).
function blaseMit(satz: HTMLElement): HTMLElement {
  const b = knoten('div', 'blase');
  satz.classList.add('stimme');
  b.append(knoten('p', 'wer', 'Mia'), satz);
  return b;
}

// ---------- Zustand ----------

const platz = el<HTMLElement>('schritt');
const fortschrittZeile = el<HTMLDivElement>('fortschritt-zeile');
const fortschrittBalken = el<HTMLProgressElement>('fortschritt');
const fortschrittText = el<HTMLSpanElement>('fortschritt-text');

let einstieg: EinstiegStand;
let einst: Einstellungen;
let pack: PackKurz | null = null;
let aktualisiere: ((e: Einstellungen, p: PackKurz | null, erzwingen?: boolean) => void) | null = null;

const istFirefox = location.protocol === 'moz-extension:';
// Beim Wiederholen des Interviews zaehlen nur seine Seiten ("Question 1 of 5", Fund 19).
let wiederholung = false;
// Zahl der Interview-Seiten dieses Durchgangs: mit Pack beim Einstieg 6, ohne Pack 4 (Fund 7). Gilt ab Seite 1 bis zum Abschluss.
let seiten = INTERVIEW_SEITEN;
// Fund 26: scheitert ein Speichern, steht der Satz FEHLER_SPEICHERN auf der Seite und das Bedienelement springt auf den gespeicherten Stand.
// Die Zeile ist eine Meldung der Art Fehler aus den Bausteinen (`#fehler` ist ihre Huelle, der Satz steht im Text darin).
let fehlerZeile: HTMLElement | null = null;
let fehlerText: HTMLElement | null = null;
function zeigeFehler(): void {
  if (!fehlerZeile) return;
  // Wurde die Huelle von aussen leergeraeumt (textContent), baut sie sich aus einer frischen Meldung neu auf.
  if (!fehlerText || !fehlerZeile.contains(fehlerText)) {
    const frisch = baueMeldung({ art: 'fehler', text: '' });
    fehlerZeile.replaceChildren(...Array.from(frisch.childNodes));
    fehlerText = fehlerZeile.querySelector<HTMLElement>('.v-meldung-text');
    if (!fehlerText) return;
  }
  // Erst leeren, dann im naechsten Frame setzen: so kuendigt ein Screenreader auch den zweiten gleichen Fehler an.
  const z = fehlerText;
  z.textContent = '';
  fehlerZeile.hidden = false;
  requestAnimationFrame(() => {
    z.textContent = FEHLER_SPEICHERN;
  });
}
async function nachFehler(): Promise<void> {
  zeigeFehler();
  try {
    einst = await ladeEinstellungen();
  } catch {
    // dann gilt der zuletzt gesehene gespeicherte Stand
  }
  aktualisiere?.(einst, pack, true); // E4e H1: nach einem Speicherfehler zeigt jedes Element den gespeicherten Stand, auch ein Regler mit Fokus
}
// Schreibt auf den frisch gelesenen Stand. Liefert `teil` null, wird nicht geschrieben (auch nicht der unveraenderte Stand, I8a) und ein stehender Fehlersatz
// bleibt stehen (RN4). Nach einem Fehler und nach einer verworfenen Handlung zeigt jedes Element den gespeicherten Stand.
async function speichere(teil: (alt: Einstellungen) => Partial<Einstellungen> | null): Promise<Speicherergebnis> {
  let verworfen = false;
  try {
    await aendereEinstellungen((alt) => {
      const t = teil(alt);
      if (t === null) verworfen = true;
      return t;
    });
  } catch {
    await nachFehler();
    return 'fehler';
  }
  if (verworfen) {
    try {
      einst = await ladeEinstellungen();
    } catch {
      // dann gilt der zuletzt gesehene Stand
    }
    aktualisiere?.(einst, pack, true);
    return 'verworfen';
  }
  if (fehlerZeile) fehlerZeile.hidden = true;
  return 'gespeichert';
}
const kontext: Kontext = { einst: () => einst, speichere, pfadOptionen: (anker) => pfadOptionen(anker) };
const pfadOptionen = (anker = '') => (browser.runtime.getURL as (p: string) => string)('/options.html') + anker;

async function schliesse(): Promise<void> {
  try {
    const tab = await browser.tabs.getCurrent();
    if (tab?.id !== undefined) {
      await browser.tabs.remove(tab.id);
      return;
    }
  } catch {
    // Fallback unten
  }
  window.close();
}

// ---------- Gate und Einwilligung ----------

function seiteWarnung(): HTMLElement {
  const s = knoten('div', 'frage');
  s.append(
    knoten('p', 'kern', TEXT.warnungKern, 'warnung-kern'),
    knoten('p', 'satz-rest', TEXT.warnungText),
    knoten('p', 'hinweis', `${TEXT.warnungEntfernen} ${istFirefox ? TEXT.entfernenFirefox : TEXT.entfernenChrome}`, 'warnung-entfernen'),
    (() => {
      // Die Bestaetigung hier zaehlt auch als gesehene Warnung von Quiz und Leerlauf-Spirale (PHASE-6-BAUPLAN Abschnitt 2).
      // Fund 8: der zweite, gleich starke Knopf schaltet zusaetzlich Calm mode ein.
      const weiter = (ruhig: boolean) =>
        void Promise.all([
          aendereEinstieg({ warnung: true }),
          browser.storage.local.set({ [QUIZ_WARNUNG_SCHLUESSEL]: true, [WARNUNG_SPIRALE_SCHLUESSEL]: true }),
          ruhig ? aendereEinstellungen({ ruhig: true }) : Promise.resolve(),
        ]).then(() => zeige(naechster('warnung')), zeigeFehler);
      const k = knoten('div', 'knoepfe');
      k.append(
        knopf('warnung-ok', TEXT.warnungOk, { art: 'voll', groesse: 'gross' }, () => weiter(false)),
        knopf('warnung-ruhig', TEXT.warnungRuhig, { art: 'voll', groesse: 'gross' }, () => weiter(true)),
      );
      return k;
    })(),
  );
  return s;
}

// Mias Satz gross, der Rest der Frage darunter (der Text bleibt TEXT.alterFrage, nur an der ersten Satzgrenze geteilt).
function alterSaetze(): HTMLElement[] {
  const i = TEXT.alterFrage.indexOf('. ');
  if (i < 0) return [knoten('p', 'satz', TEXT.alterFrage)];
  return [knoten('p', 'satz', TEXT.alterFrage.slice(0, i + 1)), knoten('p', 'satz-rest', TEXT.alterFrage.slice(i + 2))];
}

function seiteAlter(): HTMLElement {
  const s = knoten('div');
  const frage = knoten('div', 'frage', undefined, 'alter-frage');
  const absage = knoten('div', 'absage', undefined, 'alter-absage');
  absage.hidden = true;
  absage.setAttribute('role', 'alert');
  absage.append(
    knoten('p', 'satz-rest', TEXT.alterAbsage),
    knoten('p', 'kern', istFirefox ? TEXT.entfernenFirefox : TEXT.entfernenChrome, 'alter-entfernen'),
    // Fund 18: wer aus Versehen "No" getippt hat, kommt zur Frage zurueck. Gespeichert wurde nichts.
    knopf('alter-zurueck', TEXT.alterZurueck, { art: 'text', groesse: 'normal' }, () => {
      absage.hidden = true;
      frage.hidden = false;
      // Kam das Pack waehrend der Absage (die Zeile war verborgen, der Horcher zeichnete nicht), zaehlt es jetzt sofort: neu rechnen und zeichnen.
      seiten = interviewSeiten(pack !== null);
      zeichneFortschritt('alter');
      // Der Horcher fuer den Speicher kann (Firefox) noch nicht gelaufen sein: das Pack frisch lesen und den Zaehler danach noch einmal stimmen lassen.
      void ladePackKurz().then((frisch) => {
        if (platz.dataset.schritt !== 'alter' || fortschrittZeile.hidden) return;
        pack = frisch;
        seiten = interviewSeiten(pack !== null);
        zeichneFortschritt('alter');
      }, () => {});
      el<HTMLButtonElement>('alter-ja').focus();
    }),
  );
  frage.append(
    ...alterSaetze(),
    (() => {
      const k = knoten('div', 'knoepfe');
      k.append(
        (() => {
          const ja = knopf('alter-ja', TEXT.alterJa, { art: 'voll', groesse: 'gross' }, () => {
            void aendereEinstieg({ alter: true }).then(() => zeige(naechster('alter')), zeigeFehler);
          });
          ja.setAttribute('aria-label', TEXT.alterJaAria);
          return ja;
        })(),
        // "I’m not": nichts wird gespeichert, es gibt kein Weiter.
        knopf('alter-nein', TEXT.alterNein, { art: 'umriss', groesse: 'gross' }, () => {
          frage.hidden = true;
          absage.hidden = false;
          absage.tabIndex = -1;
          absage.focus();
          fortschrittZeile.hidden = true;
        }),
      );
      return k;
    })(),
  );
  s.append(frage, absage);
  return s;
}

let szeneBild: HTMLElement | null = null;
function seiteEinwilligung(): HTMLElement {
  const s = knoten('div');
  const liste = knoten('ul', 'punkte', undefined, 'einwilligung-punkte');
  for (const p of TEXT.einwilligungPunkte) {
    const li = knoten('li');
    li.append(baueZeichen('haken', true), knoten('span', undefined, p));
    liste.append(li);
  }
  const k = knoten('div', 'knoepfe');
  const nein = knopf('einwilligung-nein', TEXT.einwilligungNein, { art: 'umriss', groesse: 'gross' }, () => void schliesse());
  nein.setAttribute('aria-describedby', 'einwilligung-nein-hinweis');
  k.append(
    knopf('einwilligung-ok', TEXT.einwilligungOk, { art: 'voll', groesse: 'gross' }, () => {
      void aendereEinstieg({ einwilligung: true, zeit: Date.now() }).then(() => zeige(naechster('einwilligung')), zeigeFehler);
    }),
    // "Not now": nichts wird gespeichert, die Seite schliesst. Der Satz darunter sagt, was dann gilt (Fund 2).
    nein,
  );
  // Phase 7 (Auftrag I3, Entscheidung 150): "erste Seite" heisst die Einwilligungsseite, die erste nach Warnung und 18+. Ein Kern-Bild von Mia, erst wenn es geladen ist (ohne Kern-Bilder im Bau bleibt der Platz weg).
  // Die Warn- und die 18+-Seite bleiben ohne Bild. Phase 8b (Auftrag W): das Bild steht links neben der Karte (Szene), gebaut in zeige().
  szeneBild = knoten('div', 'mia-bild', undefined, 'kern-bild');
  szeneBild.hidden = true;
  const bild = szeneBild;
  void zeigeKernBilder(bild, 1, () => bild.isConnected).then((n) => {
    if (n > 0 && bild.isConnected) platz.dataset.bild = 'ja'; // erst mit Bild bekommt die rechte Flaeche Platz
  });
  s.append(
    liste,
    blaseMit(knoten('p', undefined, TEXT.einwilligungLaeuft, 'einwilligung-laeuft')),
    k,
    knoten('p', 'hinweis', TEXT.einwilligungNeinHinweis, 'einwilligung-nein-hinweis'),
  );
  return s;
}

// ---------- Interview ----------
// Die Seiten stehen in interview.ts (Bausteine); hier nur Navigation, Mia mit Sprechblase und das Raster.
let abbauSeite: (() => void) | null = null;
window.addEventListener('pagehide', () => abbauSeite?.(), { once: true });

function navigation(s: Schritt): HTMLElement {
  const zeile = knoten('div', 'knoepfe');
  const zurueck = vorheriger(s);
  const letzte = naechster(s, seiten) === 'ende';
  if (zurueck) zeile.append(knopf('iv-zurueck', TEXT.zurueck, { art: 'still', groesse: 'normal' }, () => zeige(zurueck)));
  // Der eine volle Knopf der Ansicht.
  const weiter = knopf('iv-weiter', letzte ? TEXT.fertig : TEXT.weiter, { art: 'voll', groesse: 'haupt' }, () => {
    if (!letzte) return zeige(naechster(s, seiten));
    void aendereEinstieg({ interview: 'fertig' }).then(() => zeige('ende'), zeigeFehler);
  });
  weiter.classList.add('rechts');
  zeile.append(weiter);
  return zeile;
}

const POSE_JE_SEITE: Record<string, ChibiPose> = {
  'interview-1': 'schild',
  'interview-2': 'arme',
  'interview-3': 'nein',
  'interview-4': 'arme',
  'interview-5': 'schmollen',
  'interview-6': 'jubeln',
};

// Eine Interview-Seite: links die Schritte, in der Mitte die Frage, rechts (schmal oben) der Platz der Vorschau (I9).
function seiteInterview(s: Schritt, titel: HTMLElement, fehler: HTMLElement): HTMLElement[] {
  abbauSeite?.();
  const nr = Number(s.slice(-1));
  const s1: Seite = baueSeite(nr, kontext, seiten);
  abbauSeite = s1.abbau ?? null;
  const vorschau = baueVorschau();
  const innen = s1.aktualisiere;
  let letztes: PackKurz | null | undefined;
  let chibi: HTMLImageElement | null = null;
  const pose = POSE_JE_SEITE[s] ?? 'arme';
  aktualisiere = (e, p, erzwingen) => {
    innen(e, p, erzwingen);
    vorschau.zeichne(e, p);
    if (chibi && p !== letztes) {
      letztes = p;
      void zeigeChibi(chibi, pose, p);
    }
  };
  // Der Erklaertext steht in Mias Sprechblase neben der Figur (Demo-Chibi oder Pack-Chibi ueber den vorhandenen Weg); ohne Bild steht die Blase allein.
  const erklaer = s1.knoten.firstElementChild;
  s1.knoten.classList.add('iv-inhalt');
  if (erklaer && erklaer.tagName === 'P') {
    chibi = knoten('img', 'chibi');
    chibi.alt = '';
    chibi.hidden = true;
    const zeile = knoten('div', 'mia');
    zeile.append(chibi, blaseMit(erklaer as HTMLElement));
    s1.knoten.prepend(zeile);
  }
  aktualisiere(einst, pack);
  const alles = knoten('div');
  const nav = navigation(s);
  alles.append(s1.knoten, nav);
  // Auf der letzten Seite tut "Skip the rest" dasselbe wie "Finish", dort fehlt der Block (Fund 20).
  // E4f (F3): "Skip the rest" steht in der Zeile mit Back und Next (DOM und Bild gleich: Back, Skip, Next), die schmal am unteren Rand klebt; der Satz dazu bleibt darunter.
  if (naechster(s, seiten) !== 'ende') {
    const skip = knopf('iv-ueberspringen', TEXT.ueberspringen, { art: 'text', groesse: 'normal' }, () => {
      // Nur der Stand des Einstiegs aendert sich, nie ein Wert der Einstellungen.
      void aendereEinstieg((alt) => ({ interview: alt.interview === 'fertig' ? 'fertig' : 'uebersprungen' })).then(() => zeige('ende'), zeigeFehler);
    });
    skip.setAttribute('aria-describedby', 'iv-ueberspringen-hinweis');
    nav.insertBefore(skip, nav.querySelector('#iv-weiter'));
    const ueber = knoten('div', 'ueberspringen');
    ueber.append(knoten('p', 'hinweis', TEXT.ueberspringenHinweis, 'iv-ueberspringen-hinweis'));
    alles.append(ueber);
  }
  const karte = knoten('div', 'iv-karte');
  // E4f (F3): schmal klebt die Zeile mit Back, Skip und Next am unteren Rand. `scroll-padding-bottom` haelt den Fokus frei; Firefox gilt aber ein Element, das noch im
  // Fenster liegt, als sichtbar und scrollt nicht, auch wenn die Zeile darauf liegt. Darum schiebt die Seite einen so verdeckten Fokus selbst nach oben.
  karte.addEventListener('focusin', (e) => {
    const ziel = e.target as HTMLElement;
    // Erst nach dem Scrollen des Browsers messen.
    setTimeout(() => {
      const zeile = karte.querySelector<HTMLElement>('.knoepfe');
      if (ziel !== document.activeElement || !zeile || zeile.contains(ziel) || getComputedStyle(zeile).position !== 'sticky') return;
      const z = ziel.getBoundingClientRect();
      const l = zeile.getBoundingClientRect();
      if (z.bottom > l.top && z.top < l.bottom) window.scrollBy(0, z.bottom - l.top + 8);
    }, 16);
  });
  karte.append(titel, alles, fehler);
  // Die Vorschau steht im DOM vor der Frage, wie auf der Einstellungsseite: schmal liegt sie ueber der Frage (der Reihenfolge der Tasten folgt das Bild), breit setzt `order` sie nach rechts.
  return [baueSchritteListe(nr, seiten), vorschau.element, karte];
}

// ---------- Abschluss ----------

// Fund 3: drei Zeilen mit Ikone: Anheften (je Browser erkannt), Pause (mit dem Kuerzel aus den Browser-Kurzbefehlen), Ausprobieren.
function endeCheckliste(): HTMLElement {
  const liste = knoten('ul', 'checkliste', undefined, 'ende-liste');
  liste.setAttribute('aria-label', TEXT.endeListeAria);
  const zeile = (id: string, ikone: string, titel: string, text: string): { li: HTMLLIElement; text: HTMLSpanElement; spalte: HTMLSpanElement } => {
    const li = knoten('li', undefined, undefined, id);
    const i = knoten('span', 'checkliste-punkt', ikone);
    i.setAttribute('aria-hidden', 'true');
    const t = knoten('span', 'text');
    const satz = knoten('span', undefined, text);
    t.append(knoten('strong', undefined, titel), satz);
    li.append(i, t);
    liste.append(li);
    return { li, text: satz, spalte: t };
  };
  const android = /Android/i.test(navigator.userAgent);
  const pinText = android ? TEXT.endePinAndroid : istFirefox ? TEXT.endePinFirefox : TEXT.endePinChrome;
  const pin = zeile('ende-pin', '1', android ? TEXT.endePinTitelAndroid : TEXT.endePinTitel, `${pinText} `);
  // Der Verweis steht allein in einer Zeile unter dem Satz und ist ein Baustein (Art text, mindestens 44 hoch).
  const pinLink = linkKnopf('ende-pin-link', TEXT.endePinLink, hilfeAdresse('pin'));
  pinLink.target = '_blank';
  pinLink.rel = 'noopener';
  pin.spalte.append(pinLink);
  const pause = zeile('ende-pause', '2', TEXT.endePauseTitel, TEXT.endePauseNurPopup);
  if (!android) {
    // Das Kuerzel steht erst, wenn der Browser es nennt; ohne eines bleibt nur das Popup.
    void (async () => {
      try {
        const alle = await browser.commands?.getAll?.();
        const kuerzel = alle?.find((c) => c.name === 'pause-umschalten')?.shortcut;
        if (kuerzel && pause.li.isConnected) pause.text.textContent = TEXT.endePauseKuerzel(kuerzel);
      } catch {
        // dann bleibt es beim Popup
      }
    })();
  }
  zeile('ende-versuch', '3', TEXT.endeVersuchTitel, TEXT.endeVersuch);
  return liste;
}

function seiteEnde(): HTMLElement {
  const s = knoten('div');
  // Beide Knoepfe gehen im selben Tab zur Einstellungsseite (Fund 22); openOptionsPage kennt keinen Anker.
  const packKnopf = knopf('ende-pack', TEXT.endePack, { art: 'voll', groesse: 'gross' }, () => {
    location.href = pfadOptionen(PACK_ANKER);
  });
  const text = knoten('p', 'satz-rest', undefined, 'ende-text');
  // Mia jubelt zum Abschluss (Demo- oder Pack-Chibi, rechts auf der grossen Flaeche des Titelblatts, gezeichnet in zeige()).
  const einstellungenKnopf = knopf('ende-einstellungen', TEXT.endeEinstellungen, { art: 'umriss', groesse: 'normal' }, () => {
    location.href = pfadOptionen();
  });
  const k = knoten('div', 'knoepfe');
  k.append(packKnopf, einstellungenKnopf, knopf('ende-schliessen', TEXT.endeSchliessen, { art: 'still', groesse: 'normal' }, () => void schliesse()));
  // Session 17: Anleitungen (Hilfe-Seite) im selben Tab erreichbar.
  const hilfeLink = linkKnopf('ende-hilfe', TEXT.endeHilfe, hilfeAdresse());
  s.append(text, endeCheckliste(), k, hilfeLink);
  s.classList.add('frage');
  let letztes: PackKurz | null | undefined;
  aktualisiere = (_e, p) => {
    packKnopf.hidden = p !== null;
    // Mit Pack ist "All settings" der Hauptknopf (UX-Pruefung 8b Nr. 15), ohne Pack bleibt es der Pack-Knopf.
    einstellungenKnopf.dataset.art = p !== null ? 'voll' : 'umriss';
    einstellungenKnopf.dataset.groesse = p !== null ? 'gross' : 'normal';
    // Fund 21: mit Pack sagt der Satz nicht mehr, dass es fehlt.
    text.textContent = p !== null ? TEXT.endeTextMitPack : TEXT.endeText;
    if (p !== letztes) {
      letztes = p;
      if (titelbild) void zeigeChibi(titelbild, 'jubeln', p).then(setzeBild);
    }
  };
  aktualisiere(einst, pack);
  return s;
}

// ---------- Schritte zeigen ----------

const TITEL: Partial<Record<Schritt, string>> = {
  warnung: TEXT.warnungTitel,
  alter: TEXT.alterTitel,
  einwilligung: TEXT.einwilligungTitel,
  ende: TEXT.endeTitel,
};

const fragenNr = (s: Schritt) => fortschritt(s, true, seiten).nr;

// Fund 19: die Etappen unter der Bahn, die aktuelle fett und fuer Hilfsmittel als aktueller Schritt.
function zeigeEtappen(s: Schritt): void {
  const ol = el<HTMLOListElement>('etappen');
  ol.setAttribute('aria-label', TEXT.etappenAria);
  const jetzt = etappe(s);
  ol.replaceChildren(
    ...ETAPPEN.map((e) => {
      const li = knoten('li', undefined, TEXT.etappen[e]);
      li.dataset.etappe = e;
      if (e === jetzt) li.setAttribute('aria-current', 'step');
      return li;
    }),
  );
}

// Mia gross rechts auf dem Titelblatt (Warnung, 18+, Abschluss): das Demo- oder Pack-Chibi; ohne Bild gibt es die Flaeche nicht und der Text steht allein.
let titelbild: HTMLImageElement | null = null;
const setzeBild = (da: boolean): void => {
  if (da && titelbild?.isConnected) platz.dataset.bild = 'ja';
};
const POSE_TITELBLATT: Partial<Record<Schritt, ChibiPose>> = { warnung: 'schild', alter: 'nein', ende: 'jubeln' };

// Zaehler: die Zahl m steht fest, sobald gerechnet ist (Gate: folgt dem Pack, Interview: Zahl der Seiten dieses Durchgangs), max und value der Bahn gleich dazu.
function zeichneFortschritt(s: Schritt): void {
  if (s === 'ende') {
    fortschrittZeile.hidden = true;
    return;
  }
  const nurFragen = wiederholung && istInterview(s);
  const f = fortschritt(s, nurFragen, seiten);
  fortschrittBalken.max = f.von;
  fortschrittBalken.value = f.nr;
  fortschrittZeile.hidden = false;
  fortschrittText.id = 'fortschritt-text';
  // Fund 19: im Interview "Question n of m", davor "Step n of m" (m zaehlt Gate und die Fragen dieses Durchgangs).
  fortschrittText.textContent = istInterview(s) ? TEXT.frageVon(fragenNr(s), seiten) : TEXT.schrittVon(f.nr, f.von);
  zeigeEtappen(s);
}

function zeige(s: Schritt): void {
  aktualisiere = null;
  // Fund 7: die Zahl der Interview-Seiten steht beim Eintritt ins Interview fest (Pack da oder nicht); bis dahin folgt sie dem Pack (Gate-Zaehler).
  if (!istInterview(platz.dataset.schritt as Schritt)) seiten = interviewSeiten(pack !== null);
  platz.dataset.schritt = s;
  delete platz.dataset.bild;
  platz.className = istInterview(s) ? 'interview' : 'blatt';
  merke(istInterview(s) ? s : null);
  platz.querySelectorAll('img.chibi').forEach((b) => gibChibiFrei(b as HTMLImageElement));
  platz.replaceChildren();
  const titel = knoten('h2', istInterview(s) ? undefined : s === 'ende' ? 'satz' : 'titel-klein', istInterview(s) ? TEXT[`i${s.slice(-1)}Titel` as 'i1Titel'] : (TITEL[s] ?? ''), 'schritt-titel');
  titel.tabIndex = -1;
  // Die Fehlerzeile ist eine Meldung der Art Fehler; `#fehler` ist ihre Huelle.
  const meldung = baueMeldung({ art: 'fehler', text: '' });
  meldung.id = 'fehler';
  meldung.classList.add('fehler');
  meldung.hidden = true;
  fehlerZeile = meldung;
  fehlerText = meldung.querySelector<HTMLElement>('.v-meldung-text');
  titelbild = null;
  const pose = POSE_TITELBLATT[s];
  if (pose) {
    titelbild = knoten('img', 'chibi');
    titelbild.alt = '';
    titelbild.hidden = true;
  }
  let inhalt: HTMLElement = platz;
  let teile: HTMLElement[] | null = null;
  if (s === 'warnung') inhalt = seiteWarnung();
  else if (s === 'alter') inhalt = seiteAlter();
  else if (s === 'einwilligung') inhalt = seiteEinwilligung();
  else if (istInterview(s)) teile = seiteInterview(s, titel, meldung);
  else inhalt = seiteEnde();
  if (teile) {
    const raster = knoten('div', 'iv-raster');
    raster.append(...teile);
    platz.append(raster);
  } else {
    // Titelblatt: Text links, Mia gross rechts (unter 700 px gestapelt, Mia klein oben).
    const text = knoten('div', 'blatt-text');
    text.append(titel, inhalt, meldung);
    const flaeche = knoten('div', 'blatt-bild');
    if (s === 'einwilligung' && szeneBild) flaeche.append(szeneBild);
    else if (titelbild) flaeche.append(titelbild);
    platz.append(text, flaeche);
    // Ende zeichnet sein Bild in `aktualisiere` (folgt dem Pack), Warnung und 18+ hier.
    if (titelbild && pose && s !== 'ende') void zeigeChibi(titelbild, pose, pack).then(setzeBild);
  }
  zeichneFortschritt(s);
  titel.focus({ preventScroll: true });
}

async function start(): Promise<void> {
  document.title = TEXT.seitenTitel;
  // Antwortet dem Popup ("Meet Mia") mit der eigenen Tab-Nummer, damit es diesen Tab nach vorn holt statt einen zweiten zu oeffnen.
  const kanal = new BroadcastChannel(WILLKOMMEN_KANAL);
  kanal.onmessage = (e) => {
    if (e.data !== 'ping') return;
    void browser.tabs.getCurrent().then((tab) => {
      if (tab?.id !== undefined) kanal.postMessage({ tabId: tab.id });
    }, () => {});
  };
  [einstieg, einst, pack] = await Promise.all([ladeEinstieg(), ladeEinstellungen(), ladePackKurz()]);
  beiEinstellungsAenderung((neu) => {
    einst = neu;
    aktualisiere?.(einst, pack);
  });
  browser.storage.onChanged.addListener((aenderungen, bereich) => {
    if (bereich !== 'local') return;
    if (PACK_SPEICHER_SCHLUESSEL in aenderungen) {
      pack = kurzAusRoh(aenderungen[PACK_SPEICHER_SCHLUESSEL].newValue);
      aktualisiere?.(einst, pack);
      // Kommt das Pack waehrend des Gates dazu (oder geht es), folgt der Zaehler gleich: ohne Pack 7 Schritte, mit Pack 9. Im Interview steht die Zahl fest (Fund 7).
      const jetzt = platz.dataset.schritt as Schritt | undefined;
      if (jetzt && jetzt !== 'ende' && !istInterview(jetzt) && !fortschrittZeile.hidden) {
        seiten = interviewSeiten(pack !== null);
        zeichneFortschritt(jetzt);
      }
    }
    if ('einstieg' in aenderungen) void ladeEinstieg().then((e) => (einstieg = e));
  });
  window.addEventListener('hashchange', () => {
    // Ist die Seite schon offen und der Einstieg fertig, springt `#interview` direkt ins Interview.
    if (location.hash === '#interview' && einstiegFertig(einstieg)) {
      wiederholung = true;
      zeige('interview-1');
    }
  });
  wiederholung = einstiegFertig(einstieg) && (location.hash === '#interview' || einstieg.interview !== 'offen');
  let start = startSchritt(einstieg, location.hash);
  const alt = gemerkt() as Schritt | null;
  // Ein gemerkter Schritt jenseits der Seitenzahl dieses Durchgangs (ohne Pack nur 3) gilt nicht.
  if (start === 'interview-1' && alt && istInterview(alt) && Number(alt.slice(-1)) <= interviewSeiten(pack !== null)) start = alt;
  zeige(start);
}

void start();
