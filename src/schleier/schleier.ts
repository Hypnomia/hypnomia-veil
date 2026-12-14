// Schleier: Steuerung des Content-Scripts (PHASE-2-BAUPLAN Abschnitt 5).
// Die CSS (entrypoints/content/style.css) verdeckt schon vor dem ersten Zeichnen. Dieser Code sammelt die Elemente, laesst sie pruefen
// und setzt dann data-veil="frei" | "zensiert" | "verdeckt".

import { passtAusnahme } from '../../scripts/ausnahmen-muster.mjs';
import {
  aendereEinstellungen,
  beiEinstellungsAenderung,
  ladeEinstellungen,
  vervollstaendige,
  type Einstellungen,
} from '../einstellungen';
import {
  istFuer,
  type AntwortPruefe,
  type AntwortPruefeOk,
  type AntwortTab,
  type NachrichtErkennerStatus,
  type NachrichtHintergrundAdresse,
  type NachrichtHintergrundTab,
  type NachrichtInhalt,
  type Quelle,
} from '../nachrichten';
import {
  bildSignatur,
  hintergrundInline,
  hintergrundWert,
  istEigenesBild,
  setzeHintergrund,
  setzeUrteil,
  setzeZensurWieder,
  stelleWiederHer,
  starteBildTausch,
  starteSvgTausch,
  verdeckeNurHintergrund,
  vergiss as vergissElement,
  zeigeOriginal,
} from './anwenden';
import { entscheideNachladen } from '../erkenner/nachladen';
import { GESICHTER_STAND_SCHLUESSEL, PACK_SPEICHER_SCHLUESSEL, istFreigeschaltet, ladePackKurz, presetFuerPackKurz, presetWahlFuerPackKurz, type PackKurz } from '../pack/vertrag';
import { presetDef } from '../preset-def.ts';
import { SteigerungMelder } from './steigerung-melder';
import { setzeUrteilMelder, setzeZensiertMelder } from './anwenden';
import { setzePresetAnpassung, setzeZonenAnpassung } from './pruefung';
import { AdressBeobachter } from './adresse';
import { GrauLeser, daumenAusGrau, vergleicheDaumen } from './daumen';
import { istDrm } from './pip-sperre';
import { VideoZonen } from './video-zonen-verwalter';
import { setzeMalenAus, setzeRvfcAus } from './video-leinwand';
import { VideoKopie } from './video-kopie';
import { neuBeurteilenBeiBildmasse, posterAenderungWirkt, zeigtPosterAm } from './video-standbild';
import { entscheideBildfehlt, entscheideNachschau, erstbildAbstandMs } from './video-erstbild';
import { Beobachter } from './beobachter';
import {
  ATTR_MS,
  ATTR_NUR_HG,
  ATTR_SEITE,
  ATTR_STRICT,
  ATTR_URTEIL,
  ATTR_VIDEO_SAUBER,
  AUFRAEUM_VERZOEGERUNG_MS,
  BLITZ_SPERRE_MS,
  GROSSFLAECHE_ANTEIL,
  HG_SELEKTOR,
  MIN_KANTE,
  PARALLEL,
  STARTPHASE_MAX_MS,
  STARTPHASE_NACH_LOAD_MS,
  STRICT_MAX_MS,
  TAB_FRIST_MS,
  TAUSCH_MAX_MS,
  TESTHAKEN,
  VIDEO_BUDGET_JE_S,
  VIDEO_FREI_NACH,
  LAENGSTE_SEITE,
  VIDEO_LAENGSTE_SEITE,
  VIDEO_NACHFRIST_AUTOPLAY_MS,
  VIDEO_NACHFRIST_MS,
  VIDEO_SCHNITT_MIN_MS,
  VIDEO_TAKT_MS,
  VIDEO_ZONEN_ABSTAND_MIN_MS,
  VIDEO_ZONEN_DAUMEN_B,
  VIDEO_ZONEN_DAUMEN_H,
  VIDEO_ZONEN_ZELLE_SCHWELLE,
  VIDEO_ZONEN_ZELLEN_ANTEIL,
  VIDEO_ZONEN_SZENE_SCHWELLE,
  VIDEO_WECHSEL_MIN_MS,
  VORRANG_KLEIN_PX,
  VORRANG_NAH_FAKTOR,
  VORRANG_NAH_RAND,
  ZWEITER_VERSUCH_MS,
  type Art,
} from './konstanten';
import { browserSucherUmgebung, klasseVeraltet, KlassenSucher, sofortErlaubt } from './klasse';
import {
  analysiereEbene,
  bildQuelle,
  klasseSchluessel,
  lesePixel,
  lesePixelMitStandbild,
  pixelLesenErlaubt,
  refererDerSeite,
  sendePruefe,
  svgQuelle,
  videoBildProbe,
  wecke,
  zerlegeEbenen,
  Zwischenspeicher,
} from './pruefung';
import { markiereUnklar, sofortFreiAusSpeicher, urteilAusAntwort } from './bewegt-quelle';
import { entferneWurzelStile, raeumeWurzelStileAuf, schalteWurzelStile } from './shadow';
import { leinwandLeer, leinwandZaehltAlsSpiegel, Spiegel } from './spiegel';
import { testRiegel } from '../riegel/testhaken';
import { freigabeGesperrt, Status, testhakenAktiv } from './status';
import { KleinWaechter, nochKleinNach } from './klein-waechter';
import { lagewecker, schattenWurzelnVon } from './lagewecker-seite';
import { zaehleZustaende, type Zaehlung } from './zaehlung';
import { type Budget, istSchleifenUmlauf, VideoTakt, type VideoErgebnis, type VideoUrteil } from './video';
import { LEINWAND_PROBE_KANTE, LeinwandWaechter, lesePruefBild, probeLeer, type LeinwandErgebnis, type LeinwandUrteil, type Stichprobe } from './leinwand-waechter';
import { inhaltAusTreffern, zaehltFuerInhalt } from '../adapter/inhalt';
import { Vorschau } from './vorschau';
import { TonDeckel } from './ton-deckel';
import { AnzeigenRahmen } from './anzeigen-rahmen';
import { istLokalePause } from '../pause-lokal';
import { adapterFuer, istHoverVideo } from '../adapter';
import { istAnzeige } from '../adapter/anzeige';
import { erwachsenStatus } from '../adapter/status';
import { Freilegen } from './freilegen';
import { neuerZustand, type Zustand } from './zustand';
import { istKleinDargestellt, liegtImBereich, SichtBeobachter, vorrangStufe, waehleNachVorrang } from './vorrang';
import { melde } from '../ereignisse';
import { istEigeneWurzel } from './eigene';
import { animationenIn, animationsZiel, hrefAnimiert, istFeImage, istSvgBild, svgAdresse, svgSignatur, wirdBereit, zeichnetNichts, zeigtBaldFassung } from './svg-bild';

export interface KontextLeicht {
  readonly isValid: boolean;
  onInvalidated(rueckruf: () => void): unknown;
}

type Ergebnis =
  // videoEcht: Video, das Urteil beruht auf einer echten Pruefung: es wird unter den Wechsel-Grenzen gezeigt, danach laeuft die Nachpruefung.
  // stichprobe (nur Leinwand): die 64 mal 64 Punkte des geprueften Bildes, der Leinwand-Waechter beobachtet sie danach weiter.
  | { art: 'frei'; videoEcht?: true; stichprobe?: Stichprobe }
  | { art: 'verdeckt'; videoEcht?: true; stichprobe?: Stichprobe }
  // Leinwand ohne gelesenen Inhalt (Bitmap 0, durchsichtig, einfarbig): vorlaeufig verdeckt, der Leinwand-Waechter wartet auf Inhalt (R6-B1).
  | { art: 'leer' }
  // Video ohne Bilddaten (readyState unter 2 oder videoWidth 0): zurueck auf "wartet auf loadeddata", nicht endgueltig verdecken.
  | { art: 'warte' }
  // Video zeichnet noch kein Bild (Chromium kurz nach loadeddata, Regel R5): ohne Urteil warten, bis es eins zeichnet (warteAufBild).
  | { art: 'bildfehlt' }
  // endgueltig: eine Wiederholung bringt nichts (Netzgrenze: fehler 'privat'), das Element wird sofort verdeckt.
  | { art: 'fehler'; endgueltig?: boolean }
  | { art: 'zensiert'; bild: string }
  | { art: 'zensiertHg'; wert: string }
  // Sauberes bewegtes Bild (Regel R6-O3): gezeigt wird nur das gepruefte Standbild, das Urteil ist `frei`. Bild und Bild in Inline-SVG tauschen die
  // Quelle (bild), Hintergruende den ganzen Wert (wert).
  | { art: 'standbild'; bild: string }
  | { art: 'standbildHg'; wert: string }
  // Leinwand ist Spiegel eines Videos: kein eigenes Urteil, sie folgt dem Video (spiegel.ts).
  | { art: 'spiegel' };

interface QuelleMitMass {
  quelle: Quelle;
  breite: number;
  hoehe: number;
  // Art des Bildes nicht feststellbar (Fall c): die Antwort gilt im Zweifel fuer ein bewegtes Bild. `standbild`: im selben Lesen wie das Pruefbild
  // gewonnen (fehlt es, wird ohne Treffer verdeckt).
  unklar?: true;
  standbild?: string | null;
}
// Keine Anfrage, sondern gleich ein Fehler (SVG nicht lesbar oder zu gross, R2-1). endgueltig wie bei der Netzgrenze: nie wiederholen.
interface BauFehler {
  fehler: string;
  endgueltig?: boolean;
}
const FEHLER_NICHT_PRUEFBAR = 'nicht pruefbar';

// Regel R6-O3 (Entscheidung 343): ein bewegtes Bild ab 32 Bildpunkten wird nie als bewegtes Bild frei, es zeigt nur das gepruefte Einzelbild (mit Treffer
// das zensierte Bild, sonst das saubere Standbild). Aus: alles wie vor diesem Auftrag.
const BEWEGT_ALS_STANDBILD = true;
// Art nicht feststellbar und nur Pixel lesbar (zum Beispiel widerrufene blob:-Adresse): ohne Treffer das gepruefte Bild als Standbild zeigen (an) oder
// verdecken (aus).
const UNKLAR_ZEIGT_STANDBILD = true;
// Testhaken: das Element zeigt ein gepruefte Standbild statt des bewegten Originals (nur Testbau, nur Testhost).
// Eigener Name: `data-veil-standbild` gehoert dem Standbild des Players (src/player/standbild.ts).
const ATTR_STANDBILD = TESTHAKEN ? 'data-veil-bewegt-standbild' : '';

const FALLBACK_LOAD_MS = 1500;
const CANVAS_VERZOEGERUNG_MS = 300;
const STRICT_PRUEFTAKT_MS = 40;

// Adresse fuer den Ausnahmenvergleich: in about:blank-Frames die Adresse der Basis (die des Erzeugers).
function adresseFuerAusnahmen(): { hostname: string; pathname: string } {
  if (location.hostname) return location;
  try {
    return new URL(document.baseURI);
  } catch {
    return { hostname: '', pathname: '/' };
  }
}

export function starteSchleier(ctx: KontextLeicht): void {
  const lebt = () => !abgebaut && ctx.isValid;
  let abgebaut = false;
  let einstellungen: Einstellungen | null = null;
  let aktiv = false; // Verarbeitung laeuft (Einstellungen geladen, weder Pause noch Ausnahme)
  let aus = false;
  let geladen = false; // load-Ereignis des Fensters
  let startphaseVorbei = false;
  let seiteFrei = false; // Strict: Seite freigegeben
  let startElemente: Element[] = [];

  const zustaende = new WeakMap<Element, Zustand>();
  const verfolgt = new Set<Element>();
  const wartend = new Set<Element>();
  const speicher = new Zwischenspeicher();
  const timer = new Set<ReturnType<typeof setTimeout>>();
  // Wurzeln, auf denen Medienereignisse abgehoert werden: das WeakSet verhindert Doppelte, die schwachen Verweise erlauben den Abbau.
  const wurzelnMitHoerer = new Set<WeakRef<ShadowRoot>>();
  const wurzelnGemerkt = new WeakSet<ShadowRoot>();
  let laufend = 0;
  // Stand der pruefrelevanten Einstellungen (Schwelle, Zonen, Rand, Stil). Jede Aenderung beginnt eine neue Epoche: der Schluessel im
  // Zwischenspeicher und bei laufenden Anfragen enthaelt sie, so landet keine Antwort zu alten Einstellungen bei neuen Urteilen.
  let pruefStand = '';
  let epoche = 0;
  // Wartezeit des zweiten Versuchs nach einem Fehler (Standard 10 s; nur der Testbau stellt sie per veil-test kuerzer).
  let zweiterVersuchMs = ZWEITER_VERSUCH_MS;
  // Testhaken: kuenstliche Verzoegerung der Video-Antwort in ms (0 = keine), gesetzt ueber das Ereignis veil-test.
  let videoVerzoegerungMs = 0;
  // Testhaken: jede Video-Antwort gilt als sauber (keine Flaechen), auch wenn der Erkenner etwas fand.
  let erzwungenSauber = false;
  // Testhaken: die Video-Pruefung meldet ein leeres Lesen (ohne Lesen, ohne Anfrage), nur im Testbau.
  let erzwungenLeer = false;
  // Eingebettete Frames: Adresse des Tabs (eigene Ausnahmen gelten je Tab). null = unbekannt, dann zaehlt nur die eigene Adresse.
  const istRahmen = (() => {
    try {
      return window !== window.top;
    } catch {
      return true;
    }
  })();
  let tabAdresse: URL | null = null;
  let aufraeumPlan: ReturnType<typeof setTimeout> | null = null;
  let strictTimer: ReturnType<typeof setTimeout> | null = null;
  let strictPlan: ReturnType<typeof setTimeout> | null = null;

  // ---------- Status ----------

  const zaehle = (): Zaehlung => {
    const aktuell: Zustand[] = [];
    for (const el of verfolgt) {
      if (!el.isConnected) continue;
      const s = zustaende.get(el);
      if (s) aktuell.push(s);
    }
    return zaehleZustaende(aktuell);
  };
  const status = new Status(zaehle);

  // ---------- Klein-Waechter (Regel R6-A) ----------

  // Ein Element, das nur wegen Kleinheit frei wurde (z.kleinFrei), wird beobachtet und neu bewertet, sobald es nicht mehr klein ist.
  const kleinWaechter = new KleinWaechter(
    {
      beobachter: (fn) => {
        try {
          return new ResizeObserver((es) => fn(es.map((e) => e.target)));
        } catch {
          return null;
        }
      },
      intervall: (fn, ms) => {
        const h = setInterval(fn, ms);
        return () => clearInterval(h);
      },
      verborgen: () => document.hidden,
      wecker: () => lagewecker(),
      wurzeln: (el) => schattenWurzelnVon(el),
      anker: () => document.documentElement,
      bild: (fn) => requestAnimationFrame(() => fn()),
      bildAb: (h) => cancelAnimationFrame(h),
    },
    {
      nochKlein: (el) => nochKlein(el),
      gewachsen: (el) => gewachsen(el),
      lebt: () => aktiv && lebt(),
      beiZahl: (n) => {
        status.kleinBeobachtet = n;
        status.plane();
      },
      beiDurchgang: () => {
        status.kleinDurchgaenge++;
        status.plane();
      },
    },
  );

  // Das Urteil (aus der Kleinheit) und die Anmeldung beim Waechter gehen zusammen weg.
  function loeseKlein(el: Element, z: Zustand): void {
    z.kleinFrei = false;
    kleinWaechter.vergiss(el);
    loeseLeinwand(el, z); // ein Klein-Urteil ersetzt oder verwirft jedes Urteil, das der Leinwand-Waechter beobachtet
  }

  // Klassen-Hintergrund, der nach dem Wachsen bis zu seinem Urteil vorlaeufig verdeckt steht (Attribut data-veil="verdeckt" ohne Urteil im Zustand).
  // Klassen-Hintergruende sind sonst vorab nie versteckt. Die Pruefung liest den berechneten Hintergrund, darum bleibt dessen Wert unberuehrt
  // (kein Inline-Hintergrund `none`): das Element ist waehrenddessen als Ganzes unscharf. Zurueck: urteilFrei nimmt das Attribut weg (setzeUrteil
  // schreibt bei Klassen-Hintergrund und frei keins), urteilVerdeckt und hintergrundFertig ueberschreiben es mit dem Urteil, vergiss (Pause,
  // Ausnahme, Abbau, neue Quelle) loescht es mit allen Urteils-Attributen.
  const klasseVorlaeufig = new WeakSet<Element>();

  // Bild-in-Bild: das Video steht in einem eigenen Fenster, seine Groesse dort sagt nichts ueber den Platz auf der Seite.
  function imPip(el: Element): boolean {
    try {
      return (el.getRootNode() as Document).pictureInPictureElement === el;
    } catch {
      return false;
    }
  }

  // `frei` wegen Kleinheit (Kleinregel, Groesse unter 1 Bildpunkt): ohne Pruefung frei, aber nur, solange das Element klein ist.
  function urteilFreiKlein(el: Element, z: Zustand): void {
    z.kleinFrei = true;
    urteilFrei(el, z);
    if (z.urteil === 'frei' && z.kleinFrei) kleinWaechter.melde(el);
  }

  // Das Element ist nicht mehr klein: das Urteil verwerfen (sofort unsichtbar) und wie ein neues, ungeprueftes Element bewerten. Das Bild ist
  // schon geladen, es wird nicht auf load gewartet.
  function gewachsen(el: Element): void {
    const z = zustaende.get(el);
    if (!z) return kleinWaechter.vergiss(el);
    loeseKlein(el, z);
    if (!aktiv) return;
    status.kleinNeu++;
    vergiss(el, z, false);
    bewerte(el, z);
    // Gurt: wurde das Element im selben Aufruf wieder klein-frei (Widerspruch zwischen Kleinregel und Waechter, darf nicht vorkommen), bleibt es
    // wie am alten Stand frei und wird fuer diese Runde nicht mehr beobachtet (sonst Schleife je Bild). Nie offener als vorher.
    if (z.kleinFrei) {
      status.kleinWiderspruch++;
      loeseKlein(el, z);
    }
    // Klassen-Hintergrund: bis zum Urteil vorlaeufig verdeckt (sonst stuende er nach dem Wachsen ungeprueft offen, Klassen-Hintergruende sind nie vorab versteckt).
    verdeckeKlasseVorlaeufig(el, z, true);
    nachUrteil();
  }

  // Klassen-Hintergrund ohne Urteil (er wartet auf die Pruefung): bis dahin vorlaeufig verdeckt, gemeinsam fuer das Wachsen (Klein-Waechter) und den
  // Wechsel des Werts (Klassen-Sucher). `ganzOk`: auch html und body duerfen als Ganzes unscharf stehen (Bestand des Klein-Waechters). Beim Wechsel
  // des Werts nicht: html und body stuenden samt Text unscharf, dort bleibt der Hintergrund bis zum Urteil offen (er war vorher auch frei).
  function verdeckeKlasseVorlaeufig(el: Element, z: Zustand, ganzOk: boolean): void {
    if (z.art !== 'klasse' || z.urteil || !el.isConnected || (TESTHAKEN && freigabeGesperrt())) return;
    if (!ganzOk && (el === document.documentElement || el === document.body)) {
      // html und body: nur der Hintergrund wird vorlaeufig verdeckt (Inline-Wert none und data-veil-hg, wie beim Urteil `verdeckt`), nie das Ganze unscharf.
      // Die Ueberdeckung ist eigen (z.eigen): kein Wechsel der Seite. Sie geht beim Urteil wieder weg (nimmHgUeberdeckungZurueck).
      if (!(el instanceof HTMLElement)) return;
      verdeckeNurHintergrund(el, z);
      klasseHgUeberdeckt.add(el);
    }
    el.setAttribute(ATTR_URTEIL, 'verdeckt');
    klasseVorlaeufig.add(el);
  }

  // Elemente (html, body), deren Hintergrund die vorlaeufige Verdeckung eines Klassen-Hintergrunds mit Inline-Wert none ueberdeckt.
  const klasseHgUeberdeckt = new WeakSet<Element>();

  // Nimmt die eigene Ueberdeckung wieder weg (Inline-Wert zurueck, data-veil-hg weg, z.eigen leer). Das Attribut data-veil raeumt der Aufrufer
  // (urteilFrei, vergiss) ueber klasseVorlaeufig.
  function nimmHgUeberdeckungZurueck(el: Element, z: Zustand): void {
    if (!klasseHgUeberdeckt.delete(el)) return;
    el.removeAttribute(ATTR_NUR_HG);
    const o = z.hgOriginal;
    z.hgOriginal = null;
    z.eigen = null;
    z.signatur = null;
    if (o && el instanceof HTMLElement) {
      if (o.stil !== null) el.setAttribute('style', o.stil);
      else if (o.wert) el.style.setProperty('background-image', o.wert, o.prio);
      else el.style.removeProperty('background-image');
    }
  }

  // Der berechnete Hintergrund eines Klassen-Elements. Traegt das Element einen eigenen Inline-Hintergrund (zensierte Fassung, Standbild, Ueberdeckung von
  // html und body, z.eigen), wird er fuer den Augenblick des Lesens weggenommen und im selben Aufruf, ohne Bild dazwischen, wieder gesetzt (Regel O4-Z):
  // sonst sah der Sucher immer nur unseren eigenen Wert. Eigene Stilaenderungen dabei ignoriert der Beobachter (gleicher Wert wie z.eigen).
  function leseKlasseWert(el: Element, z: Zustand): string {
    try {
      if (z.eigen && el instanceof HTMLElement) {
        const alt = el.style.getPropertyValue('background-image');
        const prio = el.style.getPropertyPriority('background-image');
        const o = z.hgOriginal;
        el.style.removeProperty('background-image');
        if (o && o.wert && o.stil === null) el.style.setProperty('background-image', o.wert, o.prio);
        try {
          return getComputedStyle(el).backgroundImage;
        } finally {
          if (alt) el.style.setProperty('background-image', alt, prio);
          else el.style.removeProperty('background-image');
        }
      }
      return getComputedStyle(el).backgroundImage;
    } catch {
      return '';
    }
  }

  // Ein Ergebnis fuer einen Klassen-Hintergrund kommt an: hat sich der Wert seit der Bewertung geaendert (waehrend der Pruefung), gilt das Ergebnis
  // nicht. Das Element wird neu bewertet und bis zum neuen Urteil vorlaeufig verdeckt (hoechstens so oft, wie der Wert sich wirklich aendert: die neue
  // Bewertung merkt den neuen Schluessel).
  function klasseWertVeraltet(el: Element, z: Zustand): boolean {
    if (z.art !== 'klasse') return false;
    return klasseVeraltet(z.klasseWert, klasseSchluessel(leseKlasseWert(el, z)), false);
  }

  function klasseNeuBewerten(el: Element, z: Zustand): void {
    status.klasseNeu++;
    vergiss(el, z, false);
    bewerte(el, z);
    verdeckeKlasseVorlaeufig(el, z, false);
    nachUrteil();
  }

  // Der Klassen-Sucher meldet: der berechnete Hintergrund eines freien Klassen-Elements ist ein anderer als der, auf dem das Urteil beruht.
  // Urteil verwerfen, neu bewerten, bis zum neuen Urteil vorlaeufig verdecken. Ein klein-freies Element wird dabei beim Klein-Waechter
  // abgemeldet (vergiss); bleibt es klein, meldet die neue Bewertung es wieder an.
  function klasseGeaendert(el: Element, wert: string): void {
    const z = zustaende.get(el);
    if (!aktiv || !z || z.art !== 'klasse' || wert === z.klasseWert) return;
    // Betroffen: ein freies Element, ein zensiertes oder mit Standbild getauschtes (eigener Inline-Wert, Regel O4-Z) und ein Element, dessen Pruefung
    // laeuft oder wartet (Regel O4-W). Ein verdecktes bleibt, wie es ist.
    const wartet = z.urteil === null;
    if (!wartet && z.urteil !== 'frei' && z.urteil !== 'zensiert') return;
    status.klasseNeu++;
    // Eigener Inline-Wert: das Original der Seite kommt zurueck (restore), sonst ueberdeckte unsere Fassung den Wert der Seite. Bis zum neuen Urteil
    // bleibt das Element verdeckt (verdeckeKlasseVorlaeufig im selben Aufruf, ohne Bild dazwischen).
    vergiss(el, z, !!z.eigen);
    // Liegt fuer jede Adresse des neuen Werts schon eine saubere Antwort im Zwischenspeicher (nicht bewegt, ohne Flaechen), ist sie dieselbe, die die
    // Pruefung gleich danach lieferte: dann sofort frei, ohne vorlaeufige Verdeckung (kein Aufblitzen bei einem Wechsel hin und her, etwa :hover).
    const sofort = klasseSofortFrei(el);
    bewerte(el, z);
    if (sofort && !z.urteil && z.eingereiht) {
      wartend.delete(el);
      z.generation++; // eine schon gestartete Pruefung dieses Elements ist damit erledigt
      status.klasseAusSpeicher++;
      urteilFrei(el, z);
      return;
    }
    verdeckeKlasseVorlaeufig(el, z, false);
    // Wechsel waehrend einer laufenden Pruefung: die alte Antwort wird verworfen (vergiss zaehlt die Generation hoch), die neue Pruefung startet sofort.
    if (wartet && !z.urteil && z.eingereiht) starteSofort(el);
    nachUrteil();
  }

  // Aus dem berechneten Hintergrund des Elements: darf es nach einem Wechsel des Werts sofort aus dem Zwischenspeicher frei werden (sofortFreiAusSpeicher)?
  function klasseSofortFrei(el: Element): boolean {
    try {
      const wert = getComputedStyle(el).backgroundImage;
      const infos = zerlegeEbenen(wert).map((e) => analysiereEbene(e));
      const adressen = infos.flatMap((i) => i.adressen.filter(pruefbareAdresse));
      return sofortFreiAusSpeicher(
        adressen,
        infos.some((i) => i.unbekannt),
        (a) => speicher.hole(schluesselFuer(a)),
        (a) => netzgrenzeSperrt(a),
      );
    } catch {
      return false;
    }
  }

  // ---------- Leinwand-Waechter (Regel R6-B1 und B2) ----------

  // Eine Leinwand der Seite wird nur `frei`, wenn ihr Inhalt gelesen wurde, und bleibt danach beobachtet (leinwand-waechter.ts). Die Pruefungen
  // teilen sich das Budget der Videos (video.gemeinsamesBudget).
  const leinwandMisst = TESTHAKEN && status.aktiv;
  let probeKontext: CanvasRenderingContext2D | null = null;
  const leinwandBudget = (): Budget => video.gemeinsamesBudget;

  // Stichprobe 64 mal 64 (RGBA, LEINWAND_PROBE_KANTE) der Leinwand. Bitmap 0: leere Liste. null: nicht lesbar (verschmutzt). Die Rechenzeit zaehlt nur im Testbau.
  function leseLeinwandProbe(el: HTMLCanvasElement): Stichprobe | null {
    const t0 = leinwandMisst ? performance.now() : 0;
    try {
      if (!(el.width > 0) || !(el.height > 0)) return new Uint8ClampedArray(0);
      if (!probeKontext) {
        const f = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
        f.width = LEINWAND_PROBE_KANTE;
        f.height = LEINWAND_PROBE_KANTE;
        probeKontext = f.getContext('2d', { willReadFrequently: true });
        if (!probeKontext) return null;
        // Mittelnde Verkleinerung, wo der Browser sie kennt (Chromium). Firefox tastet je Stichprobenpunkt nur wenige Quellpunkte ab: bei 64 mal 64
        // Punkten trifft ein Feld ab einer Kante von Breite durch 64 mal Hoehe durch 64 immer mindestens einen Punkt.
        probeKontext.imageSmoothingEnabled = true;
        probeKontext.imageSmoothingQuality = 'medium';
      }
      probeKontext.clearRect(0, 0, LEINWAND_PROBE_KANTE, LEINWAND_PROBE_KANTE);
      probeKontext.drawImage(el, 0, 0, LEINWAND_PROBE_KANTE, LEINWAND_PROBE_KANTE);
      return probeKontext.getImageData(0, 0, LEINWAND_PROBE_KANTE, LEINWAND_PROBE_KANTE).data;
    } catch {
      return null;
    } finally {
      if (leinwandMisst) status.leinwandProbenMs += performance.now() - t0;
    }
  }

  // Pruefung einer beobachteten Leinwand: das ganze Bild wird im SELBEN Aufruf gelesen (der Waechter ruft im Rueckruf des Groessenbeobachters,
  // eine WebGL-Leinwand ohne preserveDrawingBuffer waere spaeter leer), die Anfrage geht danach. Das Ergebnis gilt nur mit der Marke.
  function leinwandPruefe(el: Element, marke: number): void {
    const c = el as HTMLCanvasElement;
    const z = zustaende.get(el);
    const melde = (r: LeinwandErgebnis): void => leinwandWaechter.ergebnis(el, marke, r);
    if (!z || !einstellungen) return melde('fehler');
    const generation = z.generation;
    const px = lesePruefBild(
      () => lesePixel(c, c.width, c.height, LAENGSTE_SEITE, true),
      () => lesePixel(c, c.width, c.height),
      () => leseLeinwandProbe(c),
    );
    if (!px) return melde('unlesbar');
    if (px === 'leer') return melde('leer'); // nur wenn auch die Stichprobe leer ist: nichts zu pruefen, kein Erkenner
    void (async () => {
      let r: LeinwandErgebnis = 'fehler';
      try {
        r = await frageLeinwand(c, px);
      } catch {
        r = 'fehler';
      }
      if (!lebt() || !aktiv || z.generation !== generation) return;
      melde(r);
    })();
  }

  const leinwandWaechter = new LeinwandWaechter(
    {
      jetzt: () => performance.now(),
      beobachter: (fn) => {
        try {
          return new ResizeObserver(() => fn());
        } catch {
          return null;
        }
      },
      intervall: (fn, ms) => {
        const h = setInterval(fn, ms);
        return () => clearInterval(h);
      },
      bild: (fn) => requestAnimationFrame(() => fn()),
      bildAb: (h) => cancelAnimationFrame(h),
      verborgen: () => document.hidden,
      anker: () => document.documentElement,
      wecker: () => lagewecker(),
      wurzeln: (el) => schattenWurzelnVon(el),
      beiSichtbar: (fn) => {
        const h = (): void => {
          if (!document.hidden) fn();
        };
        document.addEventListener('visibilitychange', h);
        return () => document.removeEventListener('visibilitychange', h);
      },
    },
    {
      stichprobe: (el) => leseLeinwandProbe(el as HTMLCanvasElement),
      haengt: (el) => el.isConnected,
      // Gemessen, nicht aus der Meldung des Sichtbeobachters (die kommt womoeglich erst nach dem Malen): Rechteck gegen den um die halbe Bildschirmhoehe
      // und -breite erweiterten Sichtbereich (Rand wie beim Hinrollen: was gleich ins Bild kommt, ist schon beprobt).
      sichtbar: (el) => istNahSichtbar(el),
      verdecke: (el) => {
        const z = zustaende.get(el);
        if (z && aktiv) leinwandVorlaeufig(el, z);
      },
      urteil: (el, u: LeinwandUrteil) => {
        const z = zustaende.get(el);
        if (!z || !aktiv) return;
        z.vorlaeufig = false;
        if (u === 'frei') urteilFrei(el, z);
        else urteilVerdeckt(el, z);
      },
      unlesbar: (el) => {
        const z = zustaende.get(el);
        if (!z) return;
        z.leinwand = null;
        z.vorlaeufig = false;
        if (aktiv) urteilVerdeckt(el, z); // nicht lesbar heisst verdeckt
      },
      pruefe: leinwandPruefe,
      budget: { wartezeit: (j) => leinwandBudget().wartezeit(j), nimm: (j) => leinwandBudget().nimm(j) },
      lebt: () => aktiv && lebt(),
      beiZaehler: () => {
        status.leinwandBeobachtet = leinwandWaechter.beobachtet;
        status.leinwandProben = leinwandWaechter.proben;
        status.leinwandNeu = leinwandWaechter.neu;
        status.leinwandLaufend = leinwandWaechter.laufendZahl;
        status.leinwandFluechtig = leinwandWaechter.fluechtigZahl;
        status.plane();
      },
    },
    { taktMs: VIDEO_TAKT_MS, freiNach: VIDEO_FREI_NACH },
  );

  // Vorlaeufig verdeckt (Leinwand ohne Inhalt oder stehende Leinwand mit neuer Stichprobe): Urteil `verdeckt` mit z.vorlaeufig bis zum echten Urteil.
  function leinwandVorlaeufig(el: Element, z: Zustand): void {
    z.vorlaeufig = true;
    urteilVerdeckt(el, z);
  }

  // Die erste Pruefung las nichts: vorlaeufig verdeckt und beim Waechter angemeldet (kein Erkenner-Aufruf).
  function leinwandLeerAnmelden(el: Element, z: Zustand): void {
    leinwandVorlaeufig(el, z);
    z.leinwand = { leer: true, probe: null };
    leinwandWaechter.melde(el);
  }

  // Urteil aus gelesenem Inhalt: die Leinwand bleibt mit der Stichprobe des geprueften Bildes beobachtet.
  function leinwandBeobachte(el: Element, z: Zustand, urteil: LeinwandUrteil, probe: Stichprobe): void {
    z.leinwand = { leer: false, probe };
    leinwandWaechter.beobachte(el, urteil, probe);
  }

  // Jede Stelle, die das Urteil einer Leinwand verwirft oder durch ein fremdes ersetzt, meldet sie hier ab.
  function loeseLeinwand(el: Element, z: Zustand): void {
    z.leinwand = null;
    leinwandWaechter.vergiss(el);
  }

  // ---------- Laufende Nachpruefung von Videos ----------

  // Zeit der letzten Freigabe eines Videos (oder eines Spiegels ausserhalb eines Video-Wechsels) im Dokument, fuer die Bremse der Spiegel.
  let letzteVideoFreigabe = Number.NEGATIVE_INFINITY;

  const video = new VideoTakt(
    {
      aktiv: () => aktiv && lebt(),
      sichtbar: (el, z) => sichtbarJetzt(el, z),
      pruefe: async (el) => {
        // Ein leeres Lesen zaehlt in der laufenden und der Standbild-Pruefung wie nicht lesbar: nie sauber (Regel R5).
        const r = await pruefeVideoBild(el);
        return r === 'leer' ? 'unlesbar' : r;
      },
      beiStart: (art, zeit, el) => status.zaehleVideoStart(art, zeit, el.id),
      beiFrist: () => {
        status.videoFristen++;
        status.plane();
      },
      angezeigt: (el, z) => videoAngezeigt(el, z),
      beiBild: (el) => schnittBeiBild(el),
      haelt: (el) => zonen.haelt(el),
      // Pause nach Regel S2 (E3c): nur Videos ohne Leinwand; Daumen des gerade gezeigten Bilds und sein Vergleich (Szenenpruefung wie bisher).
      hatLeinwand: (el) => zonen.hat(el),
      daumen: (el) => standDaumen(el),
      // Kopie des geprueften Standbilds (E3c Runde 1): Eignung wie die Zonen-Leinwand, Kopie als eigener Host (video-kopie.ts), Etikett richtet sich danach.
      kopieEignung: (el) => zonen.eignungFuerKopie(el),
      kopieMale: (el, beiAenderung) => {
        const k = VideoKopie.male(el, { lebt: () => aktiv && lebt(), beiAenderung });
        return k;
      },
      beiKopie: (el, z) => zonen.etikett(el, z),
      daumenGleich: (alt, neu) =>
        vergleicheDaumen(alt, neu, { szene: VIDEO_ZONEN_SZENE_SCHWELLE, zelle: VIDEO_ZONEN_ZELLE_SCHWELLE, anteil: VIDEO_ZONEN_ZELLEN_ANTEIL }).art === 'keiner',
      beendet: (_el, z) => {
        // Der Lauf endete, bevor sein Erst-Urteil gezeigt wurde (Element entfernt): das Video muss beim Wiedereinhaengen neu bewertet werden.
        z.eingereiht = false;
        z.videoEcht = false;
      },
      verwirf: (el, z) => {
        vergiss(el, z, false);
        if (aktiv) bewerte(el, z);
      },
      wende: (el, z, urteil: VideoUrteil) => {
        // Frei: erst steht das Urteil "frei" (die Leinwand liegt noch, das Video ist per Attribut unsichtbar), dann geht die Zonen-Leinwand weg und das Video
        // zeigt sich selbst. So steht nie "zensiert" ohne Leinwand da, auch nicht fuer einen Mutationsschritt.
        if (z.urteil === null) {
          // Erst-Urteil: wie jedes Urteil (Zeit fuer sichtbarFreiMs, Zaehlung).
          if (urteil === 'frei') {
            letzteVideoFreigabe = performance.now();
            urteilFrei(el, z);
            zonen.beende(el);
            wechselOffen.delete(el);
          } else if (!zonen.versuche(el, z)) urteilVerdeckt(el, z);
          return;
        }
        // Wechsel im Takt: urteilMs und data-veil-ms bleiben, wie sie waren.
        if (urteil === 'frei') letzteVideoFreigabe = performance.now();
        else if (el.getAttribute(ATTR_URTEIL) === 'frei') {
          // Frei, dann Treffer: sofort verdeckt (Blur), die Zonen erst nach der Bremse (VIDEO_WECHSEL_MIN_MS und Dokument-Bremse, zaehlt wie eine Freigabe).
          zonen.merkeWechsel(el);
        } else if (zonen.versuche(el, z)) return; // Zonen-Leinwand statt Blur (zeigt das Urteil selbst)
        setzeUrteil(el, z, urteil, z.urteilMs);
        if (urteil === 'frei') {
          zonen.beende(el);
          wechselOffen.delete(el); // R13
        }
        status.videoWechsel++;
        status.plane();
      },
      // Testhaken: Stand des Zaehlers sauberer Pruefungen am Video (nur Testbau und Testhost, nur bei Aenderung).
      ...(ATTR_VIDEO_SAUBER && testhakenAktiv()
        ? {
            beiSauber: (el: HTMLVideoElement, sauber: number | null) => {
              if (sauber === null) el.removeAttribute(ATTR_VIDEO_SAUBER);
              else if (el.getAttribute(ATTR_VIDEO_SAUBER) !== String(sauber)) el.setAttribute(ATTR_VIDEO_SAUBER, String(sauber));
            },
          }
        : {}),
      // Testhaken: Stempel und Rueckkehr jeder Freigabe im Takt (Messung der Blitz-Sperre im Dokument).
      ...(TESTHAKEN && testhakenAktiv() ? { beiFreigabe: (el: HTMLVideoElement, vor: number, nach: number) => status.merkeVideoFreigabe(el.id, vor, nach) } : {}),
    },
    {
      taktMs: VIDEO_TAKT_MS,
      budgetJeS: VIDEO_BUDGET_JE_S,
      freiNach: VIDEO_FREI_NACH,
      wechselMinMs: VIDEO_WECHSEL_MIN_MS,
      blitzSperreMs: BLITZ_SPERRE_MS,
      schnellMs: VIDEO_ZONEN_ABSTAND_MIN_MS,
      schnittMinMs: VIDEO_SCHNITT_MIN_MS,
    },
  );

  // Schnitterkennung bei freien, laufenden Videos (V2): jedes gezeigte Bild als Daumen 32 x 18, bei einem Szenenwechsel kommt die Sofortpruefung.
  // Je Video ein Leser (die Leinwand wechselt sonst bei jedem Video mit anderer Groesse) und nur jedes zweite Bild: halbe Kosten, die Sofortpruefung kommt
  // dadurch hoechstens ein Bild spaeter.
  const schnittLeser = new WeakMap<HTMLVideoElement, GrauLeser>();
  const schnittDaumen = new WeakMap<HTMLVideoElement, Float32Array>();
  const schnittBild = new WeakMap<HTMLVideoElement, number>();
  function schnittBeiBild(el: HTMLVideoElement): boolean {
    if (unlesbareVideos.has(el) || el.readyState < 2 || !(el.videoWidth > 0) || el.srcObject || istDrm(el) || !pixelLesenErlaubt(videoAdresse(el))) return false;
    const n = (schnittBild.get(el) ?? 0) + 1;
    schnittBild.set(el, n);
    if (n % 2 === 0) return false;
    let leser = schnittLeser.get(el);
    if (!leser) {
      leser = new GrauLeser(VIDEO_ZONEN_DAUMEN_B);
      schnittLeser.set(el, leser);
    }
    const g = leser.lies(el);
    if (!g) {
      // Nicht lesbar (verschmutzt): wie beim Pruefen merken, der Takt entscheidet; kein Daumen mehr, kein Vergleich mit einem alten Bild.
      unlesbareVideos.add(el);
      schnittDaumen.delete(el);
      return false;
    }
    const d = daumenAusGrau(g, VIDEO_ZONEN_DAUMEN_B, VIDEO_ZONEN_DAUMEN_H);
    const alt = schnittDaumen.get(el);
    schnittDaumen.set(el, d);
    if (!alt) return false;
    return vergleicheDaumen(alt, d, { szene: VIDEO_ZONEN_SZENE_SCHWELLE, zelle: VIDEO_ZONEN_ZELLE_SCHWELLE, anteil: VIDEO_ZONEN_ZELLEN_ANTEIL }).art !== 'keiner';
  }

  // Daumen des gerade gezeigten Bilds fuer die Pause-Pruefung (E3c). Wird im selben Augenblick gelesen wie die Pixel der Pruefung; null = nicht lesbar.
  function standDaumen(el: HTMLVideoElement): Float32Array | null {
    if (unlesbareVideos.has(el) || el.readyState < 2 || !(el.videoWidth > 0) || el.srcObject || istDrm(el) || !pixelLesenErlaubt(videoAdresse(el))) return null;
    let leser = schnittLeser.get(el);
    if (!leser) {
      leser = new GrauLeser(VIDEO_ZONEN_DAUMEN_B);
      schnittLeser.set(el, leser);
    }
    const g = leser.lies(el);
    return g ? daumenAusGrau(g, VIDEO_ZONEN_DAUMEN_B, VIDEO_ZONEN_DAUMEN_H) : null;
  }

  // Hover-Vorschau oder Anzeigen-Video einer Erwachsenenseite, nie im Player (Entscheidung 193): gibt keinen Ton und bekommt nie Zonen.
  function istVorschauVideo(v: HTMLVideoElement): boolean {
    const adapter = adapterFuer(erwachsenStatus().liste);
    const imPlayer = (adapter.player ?? []).some((sel) => {
      try {
        return !!v.closest(sel);
      } catch {
        return false;
      }
    });
    // ueber Shadow-Grenzen wie versteckeVideo (Pruefung Runde 9, B: Hover-Video in einer Shadow Root mit dem Link am Host)
    return !imPlayer && (istHoverVideo(Vorschau.ueberSchatten(v), adapter) || istAnzeige(v, location.href));
  }

  // Videos, deren Pixel sich nicht lesen liessen (fremde Quelle ohne CORS, verschmutzte Leinwand): nie Zonen-Leinwand, ganz verdeckt mit Etikett.
  const unlesbareVideos = new WeakSet<HTMLVideoElement>();

  // Zonen-Leinwaende (Bauplan Video-Zonen): hoechstens eine je Dokument, Steuerung des Urteils bleibt hier (zeigeCover).
  const zonen: VideoZonen = new VideoZonen({
    lebt,
    aktiv: () => aktiv,
    einstellungen: () => einstellungen,
    preset: () => (einstellungen ? presetFuerPackKurz(einstellungen, packKurz) : 'mosaik'),
    woerterThemen: () => einstellungen?.woerterThemen ?? null,
    packStand: () => packKurz?.importiert ?? 0,
    zustand: (el) => zustaende.get(el),
    sichtbar: (el, z) => sichtbarJetzt(el, z),
    lesbar: (el) => !unlesbareVideos.has(el) && !el.srcObject && !istDrm(el) && pixelLesenErlaubt(videoAdresse(el)),
    // Nur gebundene Leinwaende mit Flaeche zaehlen (leinwandZaehltAlsSpiegel); eine Leinwand ohne Flaeche bleibt gebunden, haelt die Zonen aber nicht auf.
    hatSpiegel: (el) => spiegel.spiegelDes(el).some(leinwandZaehltAlsSpiegel),
    vorschau: (el) => aktiv && erwachsenStatus().liste !== null && istVorschauVideo(el),
    anzeige: (el) => istAnzeige(el, location.href),
    setzeSchnell: (el, an) => video.setzeSchnell(el, an),
    bildBereit: (el) => video.bildBereit(el),
    freigabeReif: (el) => video.freigabeReif(el),
    sofort: (el) => video.sofortFuer(el),
    zeigeZonen: (el, z) => zeigeCover(el, z, 'zensiert'),
    // Rueckfall der Leinwand: der Grund steht schon im Zaehler (stoerung), Urteil und Status werden zugleich sichtbar (Testhaken; ausserhalb des
    // Testbaus tut schreibe nichts). Sonst sah ein Test unter Last das Urteil 'verdeckt' vor dem gedrosselten Status (30 ms) mit dem Grund.
    zeigeVorLeinwand: (el, z) => zeigeVorLeinwand(el, z),
    zeigeGanz: (el, z) => {
      zeigeCover(el, z, 'verdeckt');
      status.schreibe();
    },
    verdeckeNotfall: (el) => {
      // Zustand des Videos unbekannt: im Zweifel verdecken, nie "zensiert" ohne Leinwand stehen lassen.
      if (el.getAttribute(ATTR_URTEIL) === 'zensiert') el.setAttribute(ATTR_URTEIL, 'verdeckt');
    },
    verwirfFreigabe: (el) => video.verwirfFreigabe(el),
    kopieZeigt: (el) => video.kopieZeigt(el),
    dokumentBremseOk: () => performance.now() - letzteVideoFreigabe >= BLITZ_SPERRE_MS,
    meldeLangsam: () => {
      // Hinweis fuer das Popup (Zeitstempel, nur obere Seite): "Too slow to follow closely here."
      if (!istRahmen) void browser.storage.local.set({ videoLangsamUm: Date.now() }).catch(() => {});
    },
    zaehler: status.zonen,
  });

  // Spiegel-Leinwaende (PHASE-3-BAUPLAN S1 bis S7): eine Leinwand direkt neben einem Video, die es ueberdeckt, wird nie selbst geprueft und
  // folgt dem Urteil ihres Videos (spiegel.ts). Die Wechsel im Takt gehen im selben Augenblick mit; Freigaben ausserhalb eines Video-Wechsels
  // (Neubindung, Wiederfinden) laufen ueber dieselbe Bremse wie Videos.
  const spiegel = new Spiegel(
    {
      zustand: (el) => zustaende.get(el),
      angezeigt: (el, z) => videoAngezeigt(el, z),
      setze: (c, z, urteil) => {
        // Antworten aelterer Pruefungen dieser Leinwand (Warteschlange) gelten nicht mehr.
        z.generation++;
        z.eingereiht = false;
        if (z.timer) clearTimeout(z.timer);
        z.timer = null;
        if (z.kleinFrei) loeseKlein(c, z); // das Urteil des Videos ersetzt das Klein-Urteil
        loeseLeinwand(c, z); // und das Urteil, das der Leinwand-Waechter beobachtet
        setzeUrteil(c, z, urteil, z.urteilMs ?? status.seitStart());
        nachUrteil();
      },
      vergiss: (c, z) => {
        loeseKlein(c, z);
        vergissElement(c, z, false);
        nachUrteil();
      },
      bewerte: (c, z) => {
        if (aktiv) bewerte(c, z);
      },
      aktiv: () => aktiv && lebt(),
      jetzt: () => performance.now(),
      timer: (fn, ms) => {
        const t = setzeTimer(fn, ms);
        return () => {
          clearTimeout(t);
          timer.delete(t);
        };
      },
      letzteFreigabe: () => letzteVideoFreigabe,
      merkeFreigabe: (zeit) => {
        letzteVideoFreigabe = Math.max(letzteVideoFreigabe, zeit);
      },
      gebunden: (c, z) => {
        // Ein Spiegel wird nie selbst geprueft: Zeitgeber der eigenen Pruefung und Platz in der Warteschlange entfallen.
        if (z.timer) clearTimeout(z.timer);
        z.timer = null;
        wartend.delete(c);
        loeseLeinwand(c, z); // eine Spiegel-Leinwand folgt dem Video, der Leinwand-Waechter ist nicht zustaendig
      },
    },
    { minKante: MIN_KANTE, wechselMinMs: VIDEO_WECHSEL_MIN_MS, blitzSperreMs: BLITZ_SPERRE_MS, aufraeumMs: AUFRAEUM_VERZOEGERUNG_MS },
  );
  video.beiWechsel = (el) => spiegel.angleichen(el);
  video.beiErgebnis = (el, z) => {
    spiegel.pruefeNachbarn(el);
    zonen.abgleichen(el, z);
  };

  // Vorschau-Tausch und Erkennen am Inhalt (Auftrag E, vorschau.ts): die Steuerung bleibt hier, die Klasse bekommt ihre Zugriffe als Rueckrufe.
  // Live-Lauf 18 C: Werberahmen auf Erwachsenenseiten als Ganzes ausblenden (nur im Vorschau-Tausch, nie in der Pause).
  const anzeigenRahmen = new AnzeigenRahmen();
  const vorschau = new Vorschau({
    lebt,
    aktiv: () => aktiv && lebt(),
    bewerte: (el, z) => bewerte(el, z),
    zeitgeber: (fn, ms) => setzeTimer(fn, ms),
    hintergrundFertig: (el, z) => {
      z.eingereiht = false;
      klasseVorlaeufig.delete(el);
      setzeUrteil(el, z, 'zensiert', status.seitStart());
      nachUrteil();
    },
    neuBewerten: (el, z) => {
      if (!aktiv) return;
      wartend.delete(el);
      vergiss(el, z, true); // Original zurueck und data-veil weg: Hide-first verdeckt das Element im selben Zug
      bewerte(el, z);
      nachUrteil();
    },
  });

  // Bilder, bei denen nach dem Freilegen das erste load des Originals noch aussteht.
  const ersteLoadAus = new WeakSet<Element>();
  // Freilegen (Auftrag F, freilegen.ts): zensierte Flaechen mit Knopf und Quiz kurz aufdecken. Die Steuerung bleibt hier.
  const freilegen = new Freilegen({
    lebt,
    aktiv: () => aktiv && lebt(),
    zustand: (el) => zustaende.get(el),
    elemente: () => verfolgt,
    legeFrei: (el, z, bisMs) => {
      // Original zurueck und als frei zeigen; das Urteil `zensiert` bleibt im Zustand, Beobachter und Pruefung lassen das Element in Ruhe.
      if (el instanceof HTMLImageElement && z.pruefAdresse) ersteLoadAus.add(el);
      zeigeOriginal(el, z); // gemerkte Daten bleiben: das Ende setzt die zensierte Fassung direkt wieder ein
      z.freigelegt = { bisMs };
      el.setAttribute(ATTR_URTEIL, 'frei');
    },
    beendeOhneZensur: (_el, z) => {
      z.freigelegt = null; // lokale Pause: das Original bleibt, ab jetzt gilt wieder die normale Beobachtung
    },
    zensiereWieder: (el, z) => {
      // Hide-first: data-veil geht sofort weg (Element unsichtbar), dann kommt die gemerkte zensierte Fassung direkt wieder. Nur ohne gemerkte Fassung
      // wird neu geprueft.
      wartend.delete(el);
      z.freigelegt = null;
      el.removeAttribute(ATTR_URTEIL);
      if (!setzeZensurWieder(el, z)) {
        vergiss(el, z, false);
        if (aktiv) bewerte(el, z);
        return;
      }
      if (el instanceof HTMLImageElement) {
        z.tauschLaeuft = true; // das load-Ereignis des eigenen Bildes schliesst den Tausch (schliesseTausch)
        if (z.timer) clearTimeout(z.timer);
        z.timer = setzeTimer(() => {
          z.timer = null;
          if (!z.tauschLaeuft) return;
          stelleWiederHer(el, z);
          urteilVerdeckt(el, z);
        }, TAUSCH_MAX_MS);
      } else {
        setzeUrteil(el, z, 'zensiert', z.urteilMs);
        nachUrteil();
      }
    },
    zeitgeber: (fn, ms) => {
      const t = setzeTimer(fn, ms);
      return () => {
        clearTimeout(t);
        timer.delete(t);
      };
    },
  });

  // Eine echte Pruefung eines Bildes ist ausgegangen: fuer das Erkennen am Inhalt zaehlen. Die Zaehlung braucht den Adressbeobachter (Seitenwechsel).
  // Treffer fuers Erkennen am Inhalt: unbedeckte Brust, Genitalien oder Po in der Antwort, unabhaengig von Zonen, Stufe und Stil.
  function inhaltAusAntwort(a: AntwortPruefeOk): 'frei' | 'treffer' {
    return inhaltAusTreffern(a.treffer);
  }

  function zaehleInhalt(z: Zustand, urteil: 'frei' | 'treffer'): void {
    vorschau.zaehle(z, urteil);
    if (!istRahmen && vorschau.brauchtAdresse()) adressen.start();
  }

  // Wie anwenden.vergiss, beendet aber zuerst die Nachpruefung des Videos. Das Verbergen eines Videos mit Urteil zaehlt als Wechsel.
  function vergiss(el: Element, z: Zustand, restore: boolean): void {
    loeseKlein(el, z); // ein verworfenes Urteil ist auch kein Klein-Urteil mehr
    klasseVorlaeufig.delete(el); // loescheAttribute (anwenden.vergiss) nimmt die vorlaeufige Verdeckung mit
    setzeStandbild(el, z, false);
    nimmHgUeberdeckungZurueck(el, z); // die vorlaeufige Ueberdeckung von html oder body geht mit dem Urteil
    z.klasseWert = null; // das Urteil, auf das der Wert gehoerte, ist verworfen
    if (z.art === 'video' && el.getAttribute(ATTR_URTEIL) !== null) {
      // Massgeblich ist, was das Element zeigt: auch ein vorlaeufig verdecktes Video (Urteil im Zustand leer) wird hier verborgen.
      video.merkeWechsel(el as HTMLVideoElement);
      status.videoWechsel++;
    }
    video.beende(z);
    if (z.art === 'video') wechselOffen.delete(el as HTMLVideoElement);
    z.videoEcht = false;
    z.videoGezaehlt = false; // vergiss gilt einer neuen Quelle, einer neuen Bewertung oder der Pause: das Video darf neu zaehlen
    // Erst das Urteil weg (die Leinwand liegt noch, das Video ist unsichtbar, ohne Urteil versteckt es das CSS), dann die Leinwand: nie "zensiert" ohne Leinwand.
    vergissElement(el, z, restore);
    if (z.art === 'video') zonen.vergiss(el as HTMLVideoElement);
    // Spiegel (S3): wird das Video zurueckgesetzt, gehen seine Leinwaende mit zurueck; eine zurueckgesetzte Leinwand wird neu zugeordnet.
    if (z.art === 'video') spiegel.angleichen(el as HTMLVideoElement);
    else if (z.art === 'canvas') spiegel.loese(el as HTMLCanvasElement);
  }

  // Standbild eines sauberen bewegten Bildes (Regel R6-O3): Merker im Zustand und Testhaken am Element (nur Testbau auf Testhosts).
  function setzeStandbild(el: Element, z: Zustand, an: boolean): void {
    z.standbild = an;
    if (ATTR_STANDBILD && testhakenAktiv()) {
      if (an) el.setAttribute(ATTR_STANDBILD, '1');
      else el.removeAttribute(ATTR_STANDBILD);
    }
  }

  function videoAdresse(el: HTMLVideoElement): string {
    return el.currentSrc || el.src;
  }

  // ---------- Attribute am Wurzelelement ----------

  function wendeWurzelAttributeAn(): void {
    const wurzel = document.documentElement;
    if (!wurzel) return; // kommt, sobald das html-Element im Dokument steht (Beobachter meldet es)
    // Lebenszeichen fuer die Phase-0-Tests (hello.spec.ts, hello.test.mjs), nur auf 127.0.0.1 und localhost.
    if (TESTHAKEN && testhakenAktiv()) wurzel.dataset.hypnomiaVeil = 'hello';
    const seite = aus ? 'aus' : seiteFrei && einstellungen?.strict ? 'frei' : null;
    if (seite) wurzel.setAttribute(ATTR_SEITE, seite);
    else wurzel.removeAttribute(ATTR_SEITE);
    if (einstellungen?.strict && !aus) wurzel.setAttribute(ATTR_STRICT, '');
    else wurzel.removeAttribute(ATTR_STRICT);
    status.plane();
  }

  function setzeTimer(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const t = setTimeout(() => {
      timer.delete(t);
      fn();
    }, ms);
    timer.add(t);
    return t;
  }

  // ---------- Hilfen ----------

  function istSichtbar(el: Element): boolean {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  // Rechteck mit Flaeche im Sichtbereich, nach allen Seiten um die halbe Hoehe und Breite erweitert (Leinwand-Waechter).
  function istNahSichtbar(el: Element): boolean {
    const r = el.getBoundingClientRect();
    const rh = innerHeight / 2;
    const rb = innerWidth / 2;
    return r.width > 0 && r.height > 0 && r.bottom > -rh && r.right > -rb && r.top < innerHeight + rh && r.left < innerWidth + rb;
  }

  // Sichtbarkeit aus dem IntersectionObserver, solange er noch nichts gemeldet hat aus einer Messung.
  function sichtbarJetzt(el: Element, z: Zustand): boolean {
    return z.sichtMeldung ? z.sichtbar : istSichtbar(el);
  }

  // Eigengroesse je Art (Bild naturalWidth, Video videoWidth, Leinwand width); alle anderen Arten haben keine (0).
  function eigenMass(el: Element): { b: number; h: number } {
    if (el instanceof HTMLImageElement) return { b: el.naturalWidth, h: el.naturalHeight };
    if (el instanceof HTMLVideoElement) return { b: el.videoWidth, h: el.videoHeight };
    if (el instanceof HTMLCanvasElement) return { b: el.width, h: el.height };
    return { b: 0, h: 0 };
  }

  function istKlein(el: Element): boolean {
    const { b: nb, h: nh } = eigenMass(el);
    if (nb > 0 && nh > 0 && nb < MIN_KANTE && nh < MIN_KANTE) return true;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.width < MIN_KANTE && r.height < MIN_KANTE;
  }

  // Ist das klein-freie Element noch klein? Dieselben Messwerte wie istKlein (Eigengroesse je Art, getBoundingClientRect samt transform), dazu
  // gilt "nichts dargestellt" (0 mal 0) als klein: das Urteil bleibt, der Klein-Waechter beobachtet weiter (klein-waechter.ts).
  function nochKlein(el: Element): boolean {
    const { b, h } = eigenMass(el);
    const r = el.getBoundingClientRect();
    return nochKleinNach(b, h, r.width, r.height, MIN_KANTE);
  }

  function bildGeladen(el: HTMLImageElement): boolean {
    return el.complete && el.naturalWidth > 0;
  }

  function bildAdresse(el: HTMLImageElement): string {
    return el.currentSrc || el.src;
  }

  // Mass fuer Pixelweg und Anfrage: die natuerliche Groesse, bei Bildern ohne Eigengroesse (SVG ohne width/height) die Darstellungsgroesse.
  function bildMass(el: HTMLImageElement): { breite: number; hoehe: number } {
    if (el.naturalWidth > 0 && el.naturalHeight > 0) return { breite: el.naturalWidth, hoehe: el.naturalHeight };
    const r = el.getBoundingClientRect();
    return { breite: Math.round(r.width), hoehe: Math.round(r.height) };
  }

  // ---------- Urteile setzen ----------

  function nachUrteil(): void {
    status.plane();
    planeStartphasePruefung();
    planeStrictPruefung();
  }

  // Was ein Video gerade zeigt: das Attribut data-veil (frei, verdeckt), sonst verborgen. Mit gesperrter Freigabe (Testhaken) setzt der Schleier
  // nie ein Attribut, dann gilt das Urteil im Zustand.
  // "zensiert" (Zonen-Leinwand) ist fuer den Takt "verdeckt": das Video ist bedeckt, nur anders.
  function videoAngezeigt(el: HTMLVideoElement, z: Zustand): VideoUrteil | null {
    if (TESTHAKEN && freigabeGesperrt()) return z.urteil === 'frei' || z.urteil === 'verdeckt' ? z.urteil : z.urteil === 'zensiert' ? 'verdeckt' : null;
    const a = el.getAttribute(ATTR_URTEIL);
    return a === 'frei' ? 'frei' : a === 'verdeckt' || a === 'zensiert' ? 'verdeckt' : null;
  }

  // Jedes Urteil eines Videos, das die Anzeige aendert, ist ein Wechsel: fuer die Bremse merken, fuer den Testhaken zaehlen. Steht das Attribut
  // schon so da (vorlaeufig verdeckt, dann echtes Urteil "verdeckt"), ist es kein Wechsel. Die Adresse des Urteils wird festgehalten.
  function zaehleVideoWechsel(el: HTMLVideoElement, z: Zustand, neu: VideoUrteil): void {
    z.adresse = videoAdresse(el) || z.adresse;
    if (videoAngezeigt(el, z) === neu) return;
    video.merkeWechsel(el);
    status.videoWechsel++;
  }

  function urteilFrei(el: Element, z: Zustand): void {
    z.eingereiht = false;
    nimmHgUeberdeckungZurueck(el, z);
    if (z.art === 'video') wechselOffen.delete(el as HTMLVideoElement);
    if (z.art === 'bild') z.adresse = bildAdresse(el as HTMLImageElement);
    else if (z.art === 'video') zaehleVideoWechsel(el as HTMLVideoElement, z, 'frei');
    setzeUrteil(el, z, 'frei', status.seitStart());
    if (klasseVorlaeufig.delete(el)) el.removeAttribute(ATTR_URTEIL); // die vorlaeufige Verdeckung des Klassen-Hintergrunds ganz zuruecknehmen
    if (z.art === 'video') spiegel.beiVideoUrteil(el as HTMLVideoElement);
    nachUrteil();
  }

  // Klassen-Hintergrund und grosse Inline-Hintergrund-Container (body, Seitenrahmen) wuerden mit Blur samt Text unlesbar:
  // dort verschwindet nur der Hintergrund.
  function nurHintergrundVerdecken(el: Element, z: Zustand): boolean {
    if (!(el instanceof HTMLElement)) return false;
    if (z.art === 'klasse') return true;
    if (z.art !== 'hintergrund') return false;
    const r = el.getBoundingClientRect();
    return r.width * r.height > GROSSFLAECHE_ANTEIL * innerWidth * innerHeight;
  }

  function urteilVerdeckt(el: Element, z: Zustand): void {
    z.eingereiht = false;
    if (z.kleinFrei) loeseKlein(el, z); // ein Urteil aus dem Inhalt ersetzt das Klein-Urteil
    klasseVorlaeufig.delete(el); // setzeUrteil ueberschreibt die vorlaeufige Verdeckung
    klasseHgUeberdeckt.delete(el); // die Ueberdeckung von html oder body wird zum Urteil
    if (nurHintergrundVerdecken(el, z)) verdeckeNurHintergrund(el as HTMLElement, z);
    if (z.art === 'video') zaehleVideoWechsel(el as HTMLVideoElement, z, 'verdeckt');
    setzeUrteil(el, z, 'verdeckt', status.seitStart());
    if (z.art === 'video') {
      spiegel.beiVideoUrteil(el as HTMLVideoElement);
      zonen.etikett(el as HTMLVideoElement, z);
    }
    nachUrteil();
  }

  // Ein Video ist bedeckt: "zensiert" (Zonen-Leinwand, das Video selbst unsichtbar) oder "verdeckt" (ganz, Blur). Der Wechsel zwischen beiden zaehlt
  // wie ein Urteilswechsel (Bremse, Testhaken).
  // R3: Weichzeichner vor dem ersten Bild einer Leinwand. Der Zustand steht sofort auf "verdeckt" (Attribut und Urteil, damit die Hysterese gilt und nie ein Video ohne
  // Urteil neben einer Leinwand steht), gebucht wird dabei nichts (kein Wechsel, keine Bremse). Hat sich die Anzeige geaendert (kein Weichzeichner vorher), bleibt der
  // eine Wechsel dieses Leinwandstarts offen: er wird beim ersten Bild ("zensiert") oder beim Rueckfall vor dem ersten Bild ("verdeckt") gebucht.
  const wechselOffen = new WeakSet<HTMLVideoElement>();
  function zeigeVorLeinwand(el: HTMLVideoElement, z: Zustand): void {
    z.eingereiht = false;
    z.adresse = videoAdresse(el) || z.adresse;
    if (el.getAttribute(ATTR_URTEIL) !== 'verdeckt' && el.getAttribute(ATTR_URTEIL) !== 'zensiert') wechselOffen.add(el);
    setzeUrteil(el, z, 'verdeckt', z.urteilMs ?? status.seitStart());
    spiegel.beiVideoUrteil(el);
    nachUrteil();
  }

  function zeigeCover(el: HTMLVideoElement, z: Zustand, art: 'zensiert' | 'verdeckt'): void {
    z.eingereiht = false;
    const vorher = el.getAttribute(ATTR_URTEIL);
    // Der offene Wechsel des Leinwandstarts (R3): beim ersten Bild bucht die Zeile "verdeckt zu zensiert" unten ihn schon; beim Rueckfall vor dem ersten Bild
    // (Anzeige bleibt verdeckt) wird er hier gebucht.
    if (wechselOffen.delete(el) && art === 'verdeckt' && vorher === 'verdeckt') {
      video.merkeWechsel(el);
      status.videoWechsel++;
      letzteVideoFreigabe = Math.max(letzteVideoFreigabe, performance.now());
    }
    zaehleVideoWechsel(el, z, 'verdeckt');
    if ((vorher === 'verdeckt' || vorher === 'zensiert') && vorher !== art) {
      video.merkeWechsel(el);
      status.videoWechsel++;
    }
    if (vorher !== art) letzteVideoFreigabe = Math.max(letzteVideoFreigabe, performance.now());
    setzeUrteil(el, z, art, z.urteilMs ?? status.seitStart());
    spiegel.beiVideoUrteil(el);
    zonen.etikett(el, z);
    nachUrteil();
  }

  function urteilFehler(el: Element, z: Zustand, endgueltig = false): void {
    z.eingereiht = false;
    status.fehler++;
    z.versuche++;
    if (endgueltig) z.versuche = 2;
    if (z.versuche < 2) {
      // Bleibt verdeckt (kein data-veil), nach 10 s ein zweiter Versuch.
      z.timer = planeNeuenVersuch(el, z, zweiterVersuchMs);
    } else {
      // Zweiter Versuch gescheitert: endgueltig verdeckt (blur).
      if (z.tauschLaeuft || z.bildOriginal || z.hgOriginal || z.svgOriginal) stelleWiederHer(el, z);
      urteilVerdeckt(el, z);
    }
    status.plane();
    planeStrictPruefung();
  }

  function planeNeuenVersuch(el: Element, z: Zustand, ms: number): ReturnType<typeof setTimeout> {
    return setzeTimer(() => {
      z.timer = null;
      if (aktiv && !z.urteil && !z.eingereiht) reihe(el, z);
    }, ms);
  }

  // alsStandbild: sauberes bewegtes Bild, der Tausch zeigt das gepruefte Standbild und das Urteil ist `frei` (schliesseTausch).
  function urteilZensiertBild(el: HTMLImageElement, z: Zustand, bild: string, alsStandbild = false): void {
    z.eingereiht = false;
    z.standbild = alsStandbild;
    starteBildTausch(el, z, bild);
    // Das Element bleibt verdeckt, bis das zensierte Bild geladen ist (load-Ereignis, siehe beiMedienEreignis).
    if (z.timer) clearTimeout(z.timer);
    z.timer = setzeTimer(() => {
      z.timer = null;
      if (!z.tauschLaeuft) return;
      stelleWiederHer(el, z);
      urteilVerdeckt(el, z);
    }, TAUSCH_MAX_MS);
  }

  function schliesseTausch(el: HTMLImageElement, z: Zustand): void {
    if (z.timer) clearTimeout(z.timer);
    z.timer = null;
    z.tauschLaeuft = false;
    z.adresse = bildAdresse(el);
    if (z.standbild) {
      // Standbild eines sauberen bewegten Bildes: frei, aber mit getauschter Quelle; zaehlt nicht als zensiert (kein Ledger, keine Steigerung, kein Freilegen).
      setzeUrteil(el, z, 'frei', status.seitStart());
      setzeStandbild(el, z, true);
      status.standbilder++;
    } else setzeUrteil(el, z, 'zensiert', status.seitStart());
    nachUrteil();
  }

  function scheitereTausch(el: HTMLImageElement, z: Zustand): void {
    if (z.ersetzt) return vorschau.scheitert(el, z); // eingesetzte Vorschau nicht ladbar: normaler Schleier statt Blur
    if (z.timer) clearTimeout(z.timer);
    z.timer = null;
    stelleWiederHer(el, z);
    urteilVerdeckt(el, z);
  }

  function urteilZensiertHg(el: HTMLElement, z: Zustand, wert: string): void {
    z.eingereiht = false;
    klasseVorlaeufig.delete(el); // setzeUrteil ueberschreibt die vorlaeufige Verdeckung; ein spaeteres frei darf das Attribut der Fassung nicht entfernen
    nimmHgUeberdeckungZurueck(el, z);
    z.standbild = false;
    setzeHintergrund(el, z, wert);
    setzeUrteil(el, z, 'zensiert', status.seitStart());
    nachUrteil();
  }

  // Hintergrund mit sauberem bewegtem Bild (Regel R6-O3): nur Standbild-Ebenen (keine zensierte), Urteil `frei` mit getauschtem Wert. Ein Klassen-Hintergrund
  // bekommt bei `frei` sonst kein Attribut; der Inline-Wert macht ihn aber zum Inline-Hintergrund, den die CSS ohne Urteil verbirgt: das Attribut setzen wir
  // hier selbst. Der eigene Tausch gilt nicht als Wechsel der Seite (die Verfolgung des Klassen-Suchers sieht z.eigen).
  function urteilStandbildHg(el: HTMLElement, z: Zustand, wert: string): void {
    z.eingereiht = false;
    klasseVorlaeufig.delete(el);
    nimmHgUeberdeckungZurueck(el, z);
    setzeHintergrund(el, z, wert);
    setzeUrteil(el, z, 'frei', status.seitStart());
    if (z.art === 'klasse' && !(TESTHAKEN && freigabeGesperrt())) el.setAttribute(ATTR_URTEIL, 'frei');
    setzeStandbild(el, z, true);
    status.standbilder++;
    nachUrteil();
  }

  // Bild in Inline-SVG: die zensierte Fassung als href. Anders als beim img wird nicht auf das load des Elements gewartet: Chromium feuert es fuer
  // SVG-Bilder nicht, solange das Dokument noch laedt, und danach auch nicht nachtraeglich; Firefox meldete load bzw. decode() teils fuer die alte
  // Anfrage (gemessen Nacht 18, N1). Stattdessen: Fassung vorab laden und dekodieren, href setzen, dann an den Pixeln bestaetigen, dass das Element
  // die Fassung zeichnet (zeigtBaldFassung, svg-bild.ts). Erst dann faellt das Urteil; bis dahin bleibt es verborgen (tauschLaeuft haelt bewerte
  // fern). Laedt die Fassung nicht oder bestaetigt sie sich nicht binnen TAUSCH_MAX_MS: Original zurueck und verdeckt.
  function urteilZensiertSvg(el: Element, z: Zustand, bild: string, alsStandbild = false): void {
    z.eingereiht = false;
    z.standbild = alsStandbild;
    z.tauschLaeuft = true;
    const generation = z.generation;
    const gilt = () => lebt() && aktiv && z.generation === generation && z.tauschLaeuft;
    void (async () => {
      const fassung = await ladeFassung(bild);
      if (!gilt()) return;
      if (!fassung) {
        z.tauschLaeuft = false;
        return urteilVerdeckt(el, z);
      }
      starteSvgTausch(el, z, bild);
      const gezeigt = await zeigtBaldFassung(el as SVGImageElement, fassung, TAUSCH_MAX_MS);
      if (!gilt()) return;
      if (!gezeigt) {
        stelleWiederHer(el, z);
        return urteilVerdeckt(el, z);
      }
      z.tauschLaeuft = false;
      if (alsStandbild) {
        setzeUrteil(el, z, 'frei', status.seitStart());
        setzeStandbild(el, z, true);
        status.standbilder++;
      } else setzeUrteil(el, z, 'zensiert', status.seitStart());
      nachUrteil();
    })();
  }

  async function ladeFassung(url: string): Promise<HTMLImageElement | null> {
    const bild = await ladeBild(url);
    if (!bild) return null;
    try {
      await bild.decode();
    } catch {
      // geladen reicht
    }
    return bild;
  }

  // ---------- Entdecken und Bewerten ----------

  let eigeneEntdeckt = 0;
  function entdecke(el: Element, art: Art): void {
    if (abgebaut) return;
    // Session 16: Bilder in eigenen Wurzeln der Erweiterung (Galerie, Werbung, Riegel ...) nie pruefen; der Beobachter betritt sie schon nicht,
    // dies ist die zweite Sperre. Im Testbau zaehlt ein Attribut jeden Versuch (der Regressionstest erwartet 0 Versuche ab dem Beobachter).
    const wurzel = el.getRootNode();
    if (wurzel instanceof ShadowRoot && istEigeneWurzel(wurzel)) {
      if (TESTHAKEN) document.documentElement?.setAttribute('data-veil-eigene-entdeckt', String(++eigeneEntdeckt));
      return;
    }
    let z = zustaende.get(el);
    if (!z) {
      z = neuerZustand(art);
      zustaende.set(el, z);
      // Neues Element: Urteil-Attribute, die nicht von diesem Script stammen (Seite oder frueheres Script), gelten nicht. Sonst hielte ein
      // von der Seite gesetztes data-veil="frei" das Element ohne Pruefung sichtbar.
      el.removeAttribute(ATTR_URTEIL);
      el.removeAttribute(ATTR_NUR_HG);
      if (ATTR_MS) el.removeAttribute(ATTR_MS);
    }
    // Ein feImage hat keinen Kasten (0 x 0): der IntersectionObserver meldete nie "sichtbar", und die Messung in reihe() gilt unten als sichtbar und nah.
    if (!istFeImage(el)) sichtBeobachter?.observe(el); // mehrfaches observe desselben Elements ist unschaedlich
    verfolgt.add(el);
    // Ein klein-freies Element, das aufgeraeumt wurde und zurueckkommt (Umstecken), steht wieder unter Beobachtung.
    if (aktiv && z.kleinFrei && z.urteil === 'frei') kleinWaechter.melde(el);
    // Eine beobachtete Leinwand, die aufgeraeumt wurde und zurueckkommt, steht wieder beim Leinwand-Waechter (sie wird gegen die gemerkte Stichprobe
    // verglichen; ein Verdeckt wird dabei neu beurteilt).
    if (aktiv && z.art === 'canvas' && z.leinwand && z.urteil && !leinwandWaechter.hat(el)) {
      // Sofort: noch fuer dieses Bild ein Durchgang, in dem die zurueckgekehrte Leinwand beprobt wird.
      if (z.leinwand.leer || !z.leinwand.probe) leinwandWaechter.melde(el, true);
      else leinwandWaechter.beobachte(el, z.urteil === 'frei' ? 'frei' : 'verdeckt', z.leinwand.probe, z.urteil !== 'frei', true);
    }
    // Ein Video, das aus dem Dokument fiel und mit anderer Quelle zurueckkam (die Ereignisse kamen ausserhalb des Dokuments): neu bewerten.
    if (aktiv && z.art === 'video' && z.urteil !== null && z.adresse !== null) {
      const jetzt = videoAdresse(el as HTMLVideoElement);
      if (jetzt && jetzt !== z.adresse) vergiss(el, z, false);
    }
    // Ein Video mit echtem Urteil, das aus dem Dokument fiel und zurueckkam, laeuft wieder im Takt.
    if (aktiv && z.art === 'video' && z.videoEcht && !z.video && (z.urteil === 'frei' || z.urteil === 'verdeckt')) {
      video.registriere(el as HTMLVideoElement, z, z.urteil);
    }
    // Spiegel (S7): die Zuordnung wird auch beim Entdecken geprueft. Ein Video (auch ohne Urteil) ordnet die Leinwaende in seiner Naehe neu ein;
    // eine Leinwand mit Urteil oder Platz in der Schlange wird gegen ihr Video abgeglichen (weicht es ab: vergessen und neu bewertet). Ohne
    // Urteil und ohne Platz in der Schlange ordnet bewerteCanvas zu.
    if (aktiv && z.art === 'video') spiegel.beiVideoEntdeckt(el as HTMLVideoElement);
    else if (aktiv && z.art === 'canvas' && (z.urteil !== null || z.eingereiht)) spiegel.ordne(el as HTMLCanvasElement, z);
    if (aktiv) bewerte(el, z);
  }

  function bewerte(el: Element, z: Zustand): void {
    if (!aktiv || z.urteil || z.eingereiht || z.erwarteLoad || z.tauschLaeuft) return;
    if (z.timer && z.versuche > 0) return; // zweiter Versuch ist geplant
    if (!startphaseVorbei && istSichtbar(el)) z.sichtbarBeiStart = true;
    switch (z.art) {
      case 'bild':
        return bewerteBild(el as HTMLImageElement, z);
      case 'video':
        if (vorschau.versteckeVideo(el, z)) return; // Hover-Vorschauvideo auf Erwachsenenseiten: nie zeigen
        return bewerteVideo(el as HTMLVideoElement, z);
      case 'canvas':
        return bewerteCanvas(el as HTMLCanvasElement, z);
      case 'svgbild':
        return bewerteSvgBild(el as SVGImageElement, z);
      default:
        return bewerteHintergrund(el, z);
    }
  }

  // Bild in Inline-SVG (svg-bild.ts): die Quelle steht im Attribut, geprueft wird sofort (Url-Weg oder Canvas-Weg wie beim Inline-Hintergrund),
  // ohne auf das load des Elements zu warten. Ohne Quelle zeigt es nichts.
  function bewerteSvgBild(el: SVGImageElement, z: Zustand): void {
    z.signatur = svgSignatur(el);
    // Quelle per SMIL animiert (svg-bild.ts): nie frei, sofort verdeckt.
    if (hrefAnimiert(el)) return urteilVerdeckt(el, z);
    const adresse = svgAdresse(el);
    if (!adresse) return urteilFrei(el, z);
    if (istKlein(el)) return urteilFreiKlein(el, z);
    z.adresse = adresse;
    z.pruefAdresse = adresse;
    const treffer = speicher.hole(schluesselFuer(adresse));
    if (treffer) {
      const u = urteilAusAntwort(treffer, BEWEGT_ALS_STANDBILD);
      if (u === 'frei') return urteilFrei(el, z);
      if (u === 'standbild') return istFeImage(el) ? urteilVerdeckt(el, z) : urteilZensiertSvg(el, z, treffer.standbild!, true);
      if (u === 'zensiert') return urteilZensiertSvg(el, z, treffer.bild!);
      return urteilVerdeckt(el, z);
    }
    reihe(el, z);
  }

  function bewerteBild(el: HTMLImageElement, z: Zustand): void {
    z.signatur = bildSignatur(el);
    if (vorschau.versuche(el, z)) return; // Erwachsenenseite: Vorschaubild gegen ein Pack-Bild tauschen, ohne Pruefung
    // Ohne Quelle gibt es nichts zu zeigen. Setzt die Seite spaeter eine src, meldet das der Beobachter.
    if (el.complete && !el.currentSrc && !el.getAttribute('src')) return urteilFrei(el, z);
    if (!bildGeladen(el)) {
      // Noch unterwegs: auf load oder error warten.
      if (!(el.complete && el.currentSrc)) return;
      // Fertig, aber ohne natuerliche Groesse: ein kaputtes Bild (error-Ereignis) wird freigegeben, ein Bild ohne Eigengroesse
      // (SVG ohne width und height) wird mit seiner Darstellungsgroesse geprueft. Ist nichts dargestellt, gibt es nichts zu zeigen.
      if (z.fehlerGesehen) return urteilFrei(el, z);
      const m = bildMass(el);
      if (m.breite < 1 || m.hoehe < 1) return urteilFreiKlein(el, z);
    }
    if (istKlein(el)) return urteilFreiKlein(el, z);
    const adresse = bildAdresse(el);
    const treffer = speicher.hole(schluesselFuer(adresse));
    z.adresse = adresse; // auch im Cache-Pfad: die Zaehlung am Inhalt nutzt sie als Schluessel
    z.pruefAdresse = adresse;
    if (treffer) return wendeAntwortAn(el, z, treffer);
    reihe(el, z);
  }

  // Videos, die ohne Bildmasse beurteilt wurden (nur Ton, ohne Takt): bei neuer Bildmasse (loadedmetadata, resize) neu beurteilt (P8 mit Poster verdeckt, P11 auch frei).
  const tonVideos = new WeakSet<HTMLVideoElement>();

  function bewerteVideo(el: HTMLVideoElement, z: Zustand): void {
    if (el.readyState < 2) {
      // Noch keine Bilddaten (preload none oder metadata: erst nach dem Abspielen). Nach load und kurzer Frist unscharf zeigen,
      // sonst bliebe das Video samt Poster und Bedienelementen unsichtbar. loadeddata prueft es dann richtig (siehe beiMedienEreignis).
      if (geladen) planeVideoNachfrist(el, z);
      return;
    }
    // Nur Ton und kleine Videos (unter 32 x 32) werden ohne Pruefung und ohne Bremse freigegeben: dort gibt es keinen vollflaechigen Wechsel.
    if (el.videoWidth === 0) {
      tonVideos.add(el);
      // Nur Ton: ein Poster (P8) wird auch beim Abspielen gezeigt, also bleibt das Video verdeckt; bekommt es spaeter Bildmasse (loadedmetadata, resize) oder verliert das
      // Poster, wird neu beurteilt.
      if (zeigtPosterAm(el)) {
        return urteilVerdeckt(el, z);
      }
      return urteilFrei(el, z);
    }
    // Im Bild-in-Bild-Fenster ist das Video gross und ungeprueft zu sehen: die Kleinregel gilt dort nicht, es wird wie ein grosses geprueft.
    if (istKlein(el) && !imPip(el)) return urteilFreiKlein(el, z);
    // Lesbare Quelle, aber noch kein gezeichnetes Bild: nicht pruefen (ein weisses Lesen gaebe ein falsches sauber), auf das erste Bild warten.
    if (!el.srcObject && !istDrm(el) && pixelLesenErlaubt(videoAdresse(el))) {
      if (videoBildProbe(el) === 'leer') return warteAufBild(el, z);
      probeSagteBild.set(el, z.generation); // wer danach 'leer' liest, widerspricht der Probe (Guertel gegen den Kreislauf)
    }
    reihe(el, z);
  }

  // Wartezustand eines Videos, das noch kein Bild zeichnet (Regel R5): hoechstens einer je Video und Generation. Bildrueckruf und Zeitgeber
  // (50, 100, 200, 400 ms, danach 1000 ms) schauen nach; mit Bild laeuft die gewoehnliche Bewertung, nach der Nachfrist wird vorlaeufig unscharf gezeigt.
  // Guertel gegen einen Kreislauf (Probe sagt Bild, Lesen sagt leer): je Video und Generation die Zahl der Widersprueche (video-erstbild.ts).
  const probeSagteBild = new WeakMap<HTMLVideoElement, number>();
  const widersprueche = new WeakMap<HTMLVideoElement, { generation: number; anzahl: number }>();
  const bildWarter = new WeakMap<HTMLVideoElement, { generation: number }>();
  function bildFehltNach(el: HTMLVideoElement, z: Zustand): void {
    let w = widersprueche.get(el);
    if (!w || w.generation !== z.generation) {
      w = { generation: z.generation, anzahl: 0 };
      widersprueche.set(el, w);
    }
    if (probeSagteBild.get(el) === z.generation) w.anzahl++;
    if (entscheideBildfehlt(w.anzahl) === 'unscharf') {
      // Probe und Lesen widersprechen sich wiederholt: kein neuer Wartezustand, unscharf zeigen, bis ein Ereignis (loadeddata, seeked, neue Quelle) neu bewertet.
      z.vorlaeufig = true;
      urteilVerdeckt(el, z);
      return;
    }
    warteAufBild(el, z);
  }

  function warteAufBild(el: HTMLVideoElement, z: Zustand): void {
    const generation = z.generation;
    if (bildWarter.get(el)?.generation === generation) return;
    const marke = { generation };
    bildWarter.set(el, marke);
    status.videoBildWarte++;
    status.plane();
    const beginn = performance.now();
    let nr = 0;
    let zeitgeber: ReturnType<typeof setTimeout> | null = null;
    let rueckrufOffen = false;
    const gilt = (): boolean =>
      bildWarter.get(el) === marke &&
      aktiv &&
      lebt() &&
      z.generation === generation &&
      el.isConnected &&
      !z.eingereiht &&
      (!z.urteil || z.vorlaeufig);
    const beende = (): void => {
      if (bildWarter.get(el) === marke) bildWarter.delete(el);
      if (zeitgeber !== null) {
        clearTimeout(zeitgeber);
        timer.delete(zeitgeber);
        zeitgeber = null;
      }
    };
    const nachschau = (): void => {
      if (!gilt()) return beende();
      const frist = el.autoplay || !el.paused ? VIDEO_NACHFRIST_AUTOPLAY_MS : VIDEO_NACHFRIST_MS;
      const e = entscheideNachschau({
        gilt: true,
        probe: videoBildProbe(el),
        vergangenMs: performance.now() - beginn,
        fristMs: frist,
        geladen,
        hatUrteil: !!z.urteil,
      });
      if (e === 'bildDa') {
        beende();
        bilddatenDa(el, z);
        return;
      }
      if (e === 'weiterUnscharf') {
        z.vorlaeufig = true;
        urteilVerdeckt(el, z);
      }
      meldeRueckruf();
      planeNachschau();
    };
    const meldeRueckruf = (): void => {
      if (rueckrufOffen || typeof el.requestVideoFrameCallback !== 'function') return;
      rueckrufOffen = true;
      try {
        el.requestVideoFrameCallback(() => {
          rueckrufOffen = false;
          nachschau();
        });
      } catch {
        rueckrufOffen = false;
      }
    };
    const planeNachschau = (): void => {
      if (zeitgeber !== null) {
        clearTimeout(zeitgeber);
        timer.delete(zeitgeber);
      }
      zeitgeber = setzeTimer(() => {
        zeitgeber = null;
        nachschau();
      }, erstbildAbstandMs(nr++));
    };
    meldeRueckruf();
    planeNachschau();
  }

  function planeVideoNachfrist(el: HTMLVideoElement, z: Zustand): void {
    if (z.timer) return;
    // Autoplay (oder schon laufendes Abspielen): die Daten kommen gleich, bis zu 5 s unsichtbar statt vorlaeufig unscharf (kein Flackern).
    const frist = el.autoplay || !el.paused ? VIDEO_NACHFRIST_AUTOPLAY_MS : VIDEO_NACHFRIST_MS;
    z.timer = setzeTimer(() => {
      z.timer = null;
      if (!aktiv || z.urteil || z.eingereiht || el.readyState >= 2) return;
      z.vorlaeufig = true;
      urteilVerdeckt(el, z);
    }, frist);
  }

  function bewerteCanvas(el: HTMLCanvasElement, z: Zustand): void {
    // Spiegel eines Videos: nie selbst pruefen, das Urteil folgt dem Video (auch eine Leinwand ohne Flaeche, auch vor dem load-Ereignis).
    if (spiegel.ordne(el, z)) {
      if (z.timer) clearTimeout(z.timer);
      z.timer = null;
      return;
    }
    if (istKlein(el)) return urteilFreiKlein(el, z);
    if (!geladen || z.timer) return; // nach load, mit kleiner Verzoegerung
    z.timer = setzeTimer(() => {
      z.timer = null;
      if (aktiv && !z.urteil && !z.eingereiht) reihe(el, z);
    }, CANVAS_VERZOEGERUNG_MS);
  }

  // Wert des Hintergrunds: Inline-Wert (hintergrund) oder berechneter Wert (klasse).
  function hintergrundQuelle(el: Element, z: Zustand): string {
    if (z.art === 'klasse') {
      const wert = leseKlasseWert(el, z);
      z.klasseWert = klasseSchluessel(wert); // der Schluessel (pruefbare Adressen), auf dem das Urteil beruht; der Klassen-Sucher vergleicht damit
      return wert;
    }
    return hintergrundWert(el);
  }

  function pruefbareAdresse(adresse: string): boolean {
    return /^(https?|data|blob):/i.test(adresse);
  }

  function bewerteHintergrund(el: Element, z: Zustand): void {
    const wert = hintergrundQuelle(el, z);
    z.signatur = z.art === 'klasse' ? null : wert;
    if (z.eigen && wert === z.eigen) return urteilFrei(el, z);
    if (vorschau.versuche(el, z)) return; // Erwachsenenseite: Vorschaubild gegen ein Pack-Bild tauschen, ohne Pruefung
    // Live-Lauf 18 C (MITTEL 3 und 4): Stylesheet-Hintergrund in einer Anzeige auf einer Erwachsenenseite (xHamster-Promoband, Cam-Kachel) wird
    // ohne Pruefung ganz ausgeblendet (nur der Hintergrund, der Text bleibt), Entscheidung 193.
    if (z.art === 'klasse' && vorschau.tauscht && istAnzeige(el, location.href)) return urteilVerdeckt(el, z);
    // Pruefbar: Ebenen mit pruefbarer Adresse (url, image-set) und Ebenen, die eine Adresse in eine unbekannte Bildfunktion stecken (die werden verdeckt).
    const infos = zerlegeEbenen(wert).map((e) => analysiereEbene(e));
    if (!infos.some((i) => i.unbekannt || i.adressen.some(pruefbareAdresse))) return urteilFrei(el, z);
    if (istKlein(el)) return urteilFreiKlein(el, z);
    if (infos.some((i) => i.unbekannt)) return urteilVerdeckt(el, z);
    reihe(el, z);
    // html und body verlieren den Hintergrund ab dem Bemerken bis zum Urteil, auch beim ersten Mal (nur der Hintergrund, nie das Ganze unscharf).
    if (z.art === 'klasse' && (el === document.documentElement || el === document.body)) verdeckeKlasseVorlaeufig(el, z, false);
  }

  // ---------- Warteschlange ----------

  function reihe(el: Element, z: Zustand): void {
    if (!aktiv || z.eingereiht || z.urteil) return;
    z.eingereiht = true;
    // Video: die Adresse schon jetzt festhalten, damit ein Quellenwechsel (loadstart) in der Warteschlange erkannt wird.
    if (z.art === 'video') z.adresse = videoAdresse(el as HTMLVideoElement) || z.adresse;
    // Groesse, Sichtbarkeit und Naehe nur beim Einreihen messen (ein Layout-Zugriff); danach fuehren die IntersectionObserver sie nach
    // (kein Layout je Auswahl). Vor der ersten Meldung eines Beobachters gilt die Messung.
    if (istFeImage(el)) {
      // Nacht 18, N4: ein feImage hat keine Flaeche; das gefilterte Element bleibt aber bis zum Urteil hinter dem Platzhalter. Darum gilt es als
      // sichtbar, nah und gross (erste Stufe), statt in der letzten Stufe hinter allen anderen Bildern zu warten.
      z.sichtbar = true;
      z.nah = true;
      z.klein = false;
    } else {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) z.klein = istKleinDargestellt(r, VORRANG_KLEIN_PX);
      if (!z.sichtMeldung) z.sichtbar = liegtImBereich(r, innerHeight, innerWidth, 0);
      if (!z.nahMeldung) z.nah = liegtImBereich(r, innerHeight, innerWidth, nahFaktor);
    }
    wartend.add(el);
    starteNaechste();
  }

  // Vorrang in der Warteschlange (vorrang.ts): ein Durchlauf, keine Sortierung. Stufen: sichtbar gross, sichtbar klein, nah gross,
  // nah klein, Rest; innerhalb der Stufe in Einreihungsfolge. Nichts wird ausgelassen: Stufe 5 kommt dran, sobald die vorderen leer sind.
  function waehleNaechstes(): Element | null {
    // Neue Werte von Klassen-Elementen, deren Wechsel keinen Sofortstart bekam (Regel O4-W2), kommen vor allen anderen dran.
    for (const el of klasseVorn) {
      klasseVorn.delete(el);
      if (wartend.has(el)) return el;
    }
    return waehleNachVorrang(wartend, (el) => {
      const z = zustaende.get(el);
      if (!z) {
        wartend.delete(el);
        return 0;
      }
      if (!el.isConnected) {
        // Aus dem Dokument gefallen: nicht mehr pruefen. Kommt es zurueck, meldet der Beobachter es erneut.
        wartend.delete(el);
        z.eingereiht = false;
        return 0;
      }
      return vorrangStufe(z.sichtbar, z.nah, z.klein);
    });
  }

  // Zwei Bildschirmhoehen ueber und unter dem Sichtbereich (derselbe Wert bildet VORRANG_NAH_RAND).
  const nahFaktor = VORRANG_NAH_FAKTOR;
  // Testhaken (nur Testbau, per veil-test): Halt sperrt den Start jeder Pruefung (die Warteschlange fuellt sich), die Verzoegerung haelt
  // einen Platz der Parallelitaet vor jeder Pruefung fest (kuenstlich langsamer Erkenner).
  let warteschlangeHalt = false;
  let pruefVerzoegerungMs = 0;

  function starteNaechste(): void {
    if (TESTHAKEN && warteschlangeHalt) return;
    while (aktiv && lebt() && laufend < PARALLEL && wartend.size) {
      const el = waehleNaechstes();
      if (!el) break;
      wartend.delete(el);
      starte(el);
    }
  }

  // Laufende Pruefungen je Element (auch verworfene, bis ihre Antwort kommt), Elemente mit laufendem Sofortstart, vorgezogene Elemente (Regel O4-W2).
  const laeuftFuer = new Map<Element, number>();
  const sofortElemente = new Set<Element>();
  const klasseVorn = new Set<Element>();

  function starte(el: Element, sofort = false): void {
    laufend++;
    laeuftFuer.set(el, (laeuftFuer.get(el) ?? 0) + 1);
    if (sofort) sofortElemente.add(el);
    const lauf =
      TESTHAKEN && pruefVerzoegerungMs > 0
        ? new Promise<void>((fertig) => setTimeout(fertig, pruefVerzoegerungMs)).then(() => verarbeite(el))
        : verarbeite(el);
    void lauf.finally(() => {
      laufend--;
      const n = (laeuftFuer.get(el) ?? 1) - 1;
      if (n > 0) laeuftFuer.set(el, n);
      else laeuftFuer.delete(el);
      if (sofort) sofortElemente.delete(el);
      starteNaechste();
    });
  }

  // Pruefung eines Klassen-Elements, dessen Wert sich waehrend der laufenden Pruefung geaendert hat: sofort, ohne auf einen freien Platz oder die alte
  // Antwort zu warten, aber je Element nur einmal, solange eine verworfene Pruefung laeuft, und im Dokument nur bis KLASSE_SOFORT_MAX_GLEICHZEITIG
  // (Regel O4-W2). Sonst kommt der neue Wert vorn in die Warteschlange; das Element bleibt verdeckt, bis das Urteil fuer den aktuellen Wert da ist.
  function starteSofort(el: Element): void {
    if (!aktiv || !lebt() || (TESTHAKEN && warteschlangeHalt) || !wartend.has(el)) return;
    if (sofortErlaubt(laeuftFuer.get(el) ?? 0, sofortElemente.has(el), sofortElemente.size)) {
      wartend.delete(el);
      starte(el, true);
    } else klasseVorn.add(el);
  }

  async function verarbeite(el: Element): Promise<void> {
    const z = zustaende.get(el);
    if (!z || z.urteil || !z.eingereiht) return;
    const generation = z.generation;
    let ergebnis: Ergebnis;
    try {
      switch (z.art) {
        case 'bild':
          ergebnis = await pruefeBild(el as HTMLImageElement, z);
          break;
        case 'video':
          ergebnis = await pruefeVideo(el as HTMLVideoElement, z);
          break;
        case 'canvas':
          ergebnis = await pruefeCanvas(el as HTMLCanvasElement, z);
          break;
        case 'svgbild':
          ergebnis = await pruefeSvgBild(el as SVGImageElement, z);
          break;
        default:
          ergebnis = await pruefeHintergrund(el, z);
      }
    } catch {
      ergebnis = { art: 'fehler' };
    }
    // Verworfen, wenn sich das Element inzwischen geaendert hat (neue src, Pause, neue Einstellungen).
    if (!lebt() || !aktiv || z.generation !== generation) return;
    wendeErgebnisAn(el, z, ergebnis);
  }

  function wendeErgebnisAn(el: Element, z: Zustand, e: Ergebnis): void {
    // Klassen-Hintergrund: ein Ergebnis fuer einen alten Wert (er wechselte waehrend der Pruefung) macht das Element nicht frei, zensiert es nicht und
    // tauscht es nicht. Verdeckt gilt weiter (nie weniger verdecken).
    if (z.art === 'klasse' && e.art !== 'verdeckt' && klasseWertVeraltet(el, z)) return klasseNeuBewerten(el, z);
    // Spiegel (S7): ein Ergebnis aus der Warteschlange wird vor dem Anwenden gegen den aktuellen Stand abgeglichen. Ist die Leinwand inzwischen
    // Spiegel eines Videos, gilt nur dessen Urteil (kein veraltetes "frei" aus der Zeit vor der Zuordnung); ohne Urteil des Videos bleibt sie verborgen.
    if (z.art === 'canvas' && (e.art === 'spiegel' || spiegel.ordne(el as HTMLCanvasElement, z))) {
      z.eingereiht = false;
      return;
    }
    // Erkennen am Inhalt: nur echte Pruefungen mit Antwort des Erkenners (z.inhalt), nie Ausfaelle, Videos oder verdeckte Bilder ohne Treffer.
    if (z.inhalt && zaehltFuerInhalt(z.art, e.art === 'standbild' || e.art === 'standbildHg' ? 'frei' : e.art)) zaehleInhalt(z, z.inhalt);
    z.inhalt = null;
    switch (e.art) {
      case 'spiegel':
        return;
      case 'leer':
        z.eingereiht = false;
        return leinwandLeerAnmelden(el, z);
      case 'frei':
        if (e.videoEcht) return starteVideoTakt(el, z, 'frei');
        urteilFrei(el, z);
        if (e.stichprobe && z.art === 'canvas') leinwandBeobachte(el, z, 'frei', e.stichprobe);
        return;
      case 'verdeckt':
        if (e.videoEcht) return starteVideoTakt(el, z, 'verdeckt');
        urteilVerdeckt(el, z);
        if (e.stichprobe && z.art === 'canvas') leinwandBeobachte(el, z, 'verdeckt', e.stichprobe);
        return;
      case 'bildfehlt':
        // Das Video zeichnet noch nichts: kein Urteil, warten auf das erste Bild (Regel R5).
        z.eingereiht = false;
        return bildFehltNach(el as HTMLVideoElement, z);
      case 'warte':
        // Keine Bilddaten (mehr): das Video wartet auf loadeddata (oder die Nachfrist), siehe bewerteVideo.
        z.eingereiht = false;
        return bewerteVideo(el as HTMLVideoElement, z);
      case 'fehler':
        return urteilFehler(el, z, e.endgueltig === true);
      case 'zensiert':
        if (z.art === 'svgbild') return urteilZensiertSvg(el, z, e.bild);
        return urteilZensiertBild(el as HTMLImageElement, z, e.bild);
      case 'zensiertHg':
        return urteilZensiertHg(el as HTMLElement, z, e.wert);
      case 'standbild':
        // feImage kann kein Standbild zeigen (anwenden.ts kennt dort nur frei, zensiert, verdeckt): ein bewegtes oder unklares Bild bleibt verdeckt.
        if (istFeImage(el)) return urteilVerdeckt(el, z);
        if (z.art === 'svgbild') return urteilZensiertSvg(el, z, e.bild, true);
        return urteilZensiertBild(el as HTMLImageElement, z, e.bild, true);
      case 'standbildHg':
        return urteilStandbildHg(el as HTMLElement, z, e.wert);
    }
  }

  // Erst-Urteil eines Videos aus einer echten Pruefung: der Takt zeigt es (Verdecken sofort, Freigeben gebremst) und prueft danach laufend.
  function starteVideoTakt(el: Element, z: Zustand, urteil: VideoUrteil): void {
    z.videoEcht = true;
    video.registriere(el as HTMLVideoElement, z, urteil);
  }

  // Antwort aus dem Zwischenspeicher oder frisch: entscheidet ueber das Urteil eines img.
  function wendeAntwortAn(el: HTMLImageElement, z: Zustand, a: AntwortPruefeOk): void {
    zaehleInhalt(z, inhaltAusAntwort(a));
    const u = urteilAusAntwort(a, BEWEGT_ALS_STANDBILD);
    if (u === 'frei') return urteilFrei(el, z);
    if (u === 'standbild') return urteilZensiertBild(el, z, a.standbild!, true);
    if (u === 'zensiert') return urteilZensiertBild(el, z, a.bild!);
    urteilVerdeckt(el, z);
  }

  // ---------- Pruefen ----------

  // Fragt den Erkenner (mit Zwischenspeicher, gleiche Adresse nur einmal gleichzeitig). null = nicht lesbar, freigeben.
  // Schluessel fuer Zwischenspeicher und laufende Anfragen: Epoche der pruefrelevanten Einstellungen plus Adresse.
  // Der Zwischenspeicher haelt nur Antworten des Bild-Wegs, und der verschmilzt die Flaechen (Phase 11 E1). Der Schalter steht im Schluessel, damit eine
  // verschmolzene Antwort nie fuer eine Anfrage ohne Schalter geliefert wird und umgekehrt, auch wenn ein neuer Aufrufer dazukommt.
  const BILD_VERSCHMILZT = true;
  function schluesselFuer(adresse: string, verschmilzt = BILD_VERSCHMILZT): string {
    return `${epoche}|${verschmilzt ? 'v' : 'e'}|${adresse}`;
  }

  async function frageNach(
    adresse: string,
    bau: () => Promise<QuelleMitMass | BauFehler | null> | QuelleMitMass | BauFehler | null,
  ): Promise<AntwortPruefe | null> {
    // Die Einstellungen werden einmal festgehalten: Anfrage, Schluessel und Ablage gehoeren zum selben Stand.
    const e = einstellungen;
    if (!e) return null;
    const dieseEpoche = epoche;
    const schluessel = schluesselFuer(adresse);
    const treffer = speicher.hole(schluessel);
    if (treffer) return treffer;
    const antwort = await speicher.einmal(schluessel, async () => {
      const q = await bau();
      if (!q) return null;
      if ('fehler' in q) return { ok: false, id: '', fehler: q.endgueltig ? FEHLER_NICHT_PRUEFBAR : q.fehler } as AntwortPruefe;
      if (!(await wecke(lebt))) return { ok: false, id: '', fehler: 'Erkenner nicht erreichbar' } as AntwortPruefe;
      const a = await sendePruefe(q.quelle, q.breite, q.hoehe, e, true, packStandFuer(e), false, BILD_VERSCHMILZT);
      // Art nicht feststellbar (Fall c): die Antwort traegt `bewegt` und das Standbild, damit auch jedes weitere Element mit derselben Adresse dasselbe Urteil bekommt.
      if (a.ok && q.unklar) {
        status.bewegtUnklar++;
        return markiereUnklar(a, q.standbild ?? null);
      }
      return a;
    });
    // Nur ablegen, wenn sich die pruefrelevanten Einstellungen inzwischen nicht geaendert haben.
    if (antwort?.ok && dieseEpoche === epoche) speicher.lege(schluessel, antwort);
    return antwort;
  }

  // Netzgrenze: 'privat' ist endgueltig (die Seite darf das Ziel nie bekommen), jede Wiederholung wuerde dasselbe antworten.
  function fehlerErgebnis(a: AntwortPruefe): Ergebnis {
    return !a.ok && (a.fehler === 'privat' || a.fehler === FEHLER_NICHT_PRUEFBAR) ? { art: 'fehler', endgueltig: true } : { art: 'fehler' };
  }

  // Vorpruefung der Ausgangsadresse (Netzgrenze im Content-Script, spart den Weg zum Erkenner). Die Endadresse nach Weiterleitungen
  // prueft allein der Erkenner (ladeNach).
  // Hintergrund: Firefox laesst Content-Scripts mit Host-Rechten die Pixel fremder Bilder lesen (kein verschmutztes
  // Canvas), der Erkenner liefe dann gar nicht ins Nachladen. Ein fremdes Bild in einem privaten Bereich darf eine oeffentliche oder
  // undurchsichtige Seite (Herkunft "null") nicht ueber die Erweiterung lesbar machen: endgueltig verdeckt, ohne Pixel zu lesen.
  function netzgrenzeSperrt(url: string): boolean {
    if (!/^https?:/i.test(url)) return false;
    try {
      if (new URL(url).origin === window.origin) return false; // eigener Ursprung: die Seite kann es ohnehin lesen
    } catch {
      return false;
    }
    return entscheideNachladen(url, refererDerSeite()) === 'privat';
  }

  // SVG auf dem Canvas-Weg (Lesung 17 R2-1): Bytes statt Pixel, damit der Erkenner die Bewegungspruefung macht. 'kein' = kein SVG.
  // Nicht lesbare Bytes: http(s) geht den Url-Weg (der Erkenner laedt und prueft selbst). Eine blob:-Adresse, die die Seite nach dem Laden
  // widerrufen hat (verbreitetes Muster: revokeObjectURL im onload), ist nicht mehr abrufbar: dann wie bisher die Pixel (Pruefung Runde 3, N1).
  // Restrisiko: ein bewegtes SVG hinter einer widerrufenen blob:-Adresse wird als Momentaufnahme geprueft (Stand vor 0.9.0).
  async function svgWeg(adresse: string, breite: number, hoehe: number): Promise<QuelleMitMass | BauFehler | 'kein'> {
    const svg = await svgQuelle(adresse);
    if (svg === 'kein') return 'kein';
    if (svg === 'zuGross') return { fehler: 'SVG zu gross', endgueltig: true };
    if (svg === 'unklar') {
      if (/^https?:/i.test(adresse)) return { quelle: { art: 'url', url: adresse, referer: refererDerSeite() }, breite, hoehe };
      return 'kein';
    }
    return { quelle: { art: 'daten', dataUrl: svg.dataUrl }, breite, hoehe };
  }

  // Art eines lesbaren Bildes feststellen, bevor ein Urteil faellt (Regel R6-O3). Ein Abruf je Bild: er entscheidet erst den SVG-Fall wie svgWeg, dann
  // die Art. 'still' = kein bewegtes Bild (und kein SVG): Pixel lesen wie bisher. Bewegt: die Bytes gehen als Daten-Adresse an den Erkenner. Abruf
  // gescheitert oder ueber der Grenze: bei http(s) der Url-Weg (der Erkenner laedt selbst und stellt die Art fest), sonst 'unklar' (Fall c).
  async function artWeg(adresse: string, breite: number, hoehe: number): Promise<QuelleMitMass | BauFehler | 'still' | 'unklar'> {
    if (!BEWEGT_ALS_STANDBILD) {
      const alt = await svgWeg(adresse, breite, hoehe);
      return alt === 'kein' ? 'still' : alt;
    }
    const b = await bildQuelle(adresse);
    const http = /^https?:/i.test(adresse);
    switch (b.art) {
      case 'svg':
        if (b.svg === 'zuGross') return { fehler: 'SVG zu gross', endgueltig: true };
        if (b.svg === 'unklar') return http ? { quelle: { art: 'url', url: adresse, referer: refererDerSeite() }, breite, hoehe } : 'still';
        return { quelle: { art: 'daten', dataUrl: b.svg.dataUrl }, breite, hoehe };
      case 'still':
        return 'still';
      case 'bewegt':
        return { quelle: { art: 'daten', dataUrl: b.dataUrl }, breite, hoehe };
      default:
        return http ? { quelle: { art: 'url', url: adresse, referer: refererDerSeite() }, breite, hoehe } : 'unklar';
    }
  }

  // Pixel lesen; ist die Art nicht feststellbar (Fall c), im selben Aufruf (derselbe Bildstand) auch das Standbild in voller Eigengroesse.
  function lesePixelArt(
    quelle: CanvasImageSource,
    breite: number,
    hoehe: number,
    unklar: boolean,
  ): { px: { dataUrl: string; breite: number; hoehe: number }; unklar?: true; standbild?: string | null } | null {
    if (!unklar) {
      const px = lesePixel(quelle, breite, hoehe);
      return px ? { px } : null;
    }
    if (!UNKLAR_ZEIGT_STANDBILD) {
      const px = lesePixel(quelle, breite, hoehe);
      return px ? { px, unklar: true, standbild: null } : null;
    }
    const r = lesePixelMitStandbild(quelle, breite, hoehe);
    return r ? { px: r.px, unklar: true, standbild: r.standbild } : null;
  }

  // Ergebnis aus der Antwort des Erkenners (Bild und Bild in Inline-SVG).
  function ergebnisAusAntwort(a: AntwortPruefeOk): Ergebnis {
    const u = urteilAusAntwort(a, BEWEGT_ALS_STANDBILD);
    if (u === 'frei') return { art: 'frei' };
    if (u === 'standbild') return { art: 'standbild', bild: a.standbild! };
    if (u === 'zensiert') return { art: 'zensiert', bild: a.bild! };
    return { art: 'verdeckt' };
  }

  async function pruefeBild(el: HTMLImageElement, z: Zustand): Promise<Ergebnis> {
    const adresse = bildAdresse(el);
    z.adresse = adresse;
    z.pruefAdresse = adresse;
    z.inhalt = null;
    if (netzgrenzeSperrt(adresse)) return { art: 'fehler', endgueltig: true };
    const antwort = await frageNach(adresse, async () => {
      const m = bildMass(el);
      const lesbar = pixelLesenErlaubt(adresse);
      // data: und blob: vor dem Canvas: ein SVG, das das Canvas verschmutzt (foreignObject), gaebe sonst gar kein Urteil. Hier steht auch die Art
      // (bewegt oder still) fest, bevor ein Urteil faellt (Regel R6-O3).
      let unklar = false;
      if (lesbar && /^(data|blob):/i.test(adresse)) {
        const art = await artWeg(adresse, m.breite, m.hoehe);
        if (art === 'unklar') unklar = true;
        else if (art !== 'still') return art;
      }
      const px = lesbar ? lesePixelArt(el, m.breite, m.hoehe, unklar) : null;
      if (px) {
        // http(s) lesbar (gleicher Ursprung, CORS; nur Chrome): erst nachsehen, ob es ein SVG ist, und die Art feststellen. Gescheitert oder zu gross:
        // der Url-Weg (artWeg), den Erkenner stellt die Art selbst fest.
        if (/^https?:/i.test(adresse)) {
          const art = await artWeg(adresse, m.breite, m.hoehe);
          if (art !== 'still' && art !== 'unklar') return art;
        }
        return {
          quelle: { art: 'daten', dataUrl: px.px.dataUrl },
          breite: m.breite,
          hoehe: m.hoehe,
          ...(px.unklar ? { unklar: true as const, standbild: px.standbild } : {}),
        };
      }
      // Nicht lesbar und Art offen (bewegt oder nicht feststellbar): nie blind frei.
      if (unklar && el.naturalWidth > 0) return { fehler: FEHLER_NICHT_PRUEFBAR, endgueltig: true };
      // Ohne Eigengroesse und nicht lesbar: kaputtes Bild oder fremdes SVG, es gibt nichts zu pruefen.
      if (!(el.naturalWidth > 0)) return null;
      // Nicht lesbar (Chrome ohne CORS) oder in Firefox nicht erlaubt: der Erkenner laedt selbst. data: und blob: gibt es nur ueber den Canvas-Weg.
      if (/^https?:/i.test(adresse)) return { quelle: { art: 'url', url: adresse, referer: refererDerSeite() }, breite: m.breite, hoehe: m.hoehe };
      return null;
    });
    if (!antwort) return { art: 'frei' };
    if (!antwort.ok) return fehlerErgebnis(antwort);
    z.inhalt = inhaltAusAntwort(antwort);
    return ergebnisAusAntwort(antwort);
  }

  // Antwort einer Video-Pruefung an die Zonen-Leinwand. Der Zaehler videoZonenPruefungen steigt dort mit der Antwort; der Status (Testhaken) wird danach neu
  // geschrieben, damit ein Test die Antwort auch dann sieht, wenn keine weitere Pruefung mehr startet (Pause). Ausserhalb des Testbaus tut plane nichts.
  function zonenAntwort(...angaben: Parameters<typeof zonen.beiAntwort>): void {
    zonen.beiAntwort(...angaben);
    status.plane();
  }

  // Ein Einzelbild des Videos lesen und vom Erkenner pruefen lassen (erste und laufende Pruefung, Bild hoechstens 640 px).
  // Firefox: nur data:- und blob:-Videos werden gelesen; http(s)-Quellen, srcObject (MediaStream) und leere Adresse sind 'unlesbar'.
  async function pruefeVideoBild(el: HTMLVideoElement): Promise<VideoErgebnis | 'unlesbar' | 'leer'> {
    const e = einstellungen;
    // Geschuetzte Wiedergabe (EME): die Pixel sind schwarz, die Pruefung sah nichts. Nie lesbar, also ganz verdecken (V1).
    if (istDrm(el)) return 'unlesbar';
    // Zonen-Leinwand: das Bild der Pruefung wird als Aufnahme festgehalten (im selben Augenblick wie das Lesen der Pixel), die Boxen der Antwort
    // werden spaeter auf den dann gezeigten Bildstand nachgefuehrt.
    const aufn = zonen.aufnahme(el);
    if (TESTHAKEN && erzwungenLeer) {
      zonenAntwort(el, aufn, null);
      return 'leer';
    }
    const px = !el.srcObject && pixelLesenErlaubt(videoAdresse(el)) ? lesePixel(el, el.videoWidth, el.videoHeight, VIDEO_LAENGSTE_SEITE, true) : null;
    if (px === 'leer') {
      // Noch kein Bild gezeichnet: voruebergehend, kein Eintrag in unlesbareVideos, keine Anfrage an den Erkenner (Regel R5).
      zonenAntwort(el, aufn, null);
      return 'leer';
    }
    if (!px || !e) {
      unlesbareVideos.add(el);
      return 'unlesbar';
    }
    unlesbareVideos.delete(el);
    // Testhaken: kuenstlich verzoegerte Antwort (haengender Erkenner), nur im Testbau, per veil-test gesetzt.
    if (TESTHAKEN && videoVerzoegerungMs > 0) await new Promise<void>((fertig) => setTimeout(fertig, videoVerzoegerungMs));
    if (!(await wecke(lebt))) {
      zonenAntwort(el, aufn, null);
      return 'fehler';
    }
    const a = await sendePruefe({ art: 'daten', dataUrl: px.dataUrl }, px.breite, px.hoehe, e, false, packStandFuer(e), zonen.hat(el));
    const flaechen = TESTHAKEN && erzwungenSauber && a.ok ? [] : a.ok ? a.flaechen : [];
    zonenAntwort(el, aufn, a.ok ? { flaechen, breite: a.breite, hoehe: a.hoehe } : null);
    if (!a.ok) return 'fehler';
    return flaechen.length ? 'treffer' : 'sauber';
  }

  async function pruefeVideo(el: HTMLVideoElement, z: Zustand): Promise<Ergebnis> {
    // Nicht lesbar: verdeckt ohne Takt (Entscheidung 21, 80). Echte Pruefung: das Urteil startet die laufende Nachpruefung.
    z.adresse = videoAdresse(el) || z.adresse;
    const generation = z.generation;
    const sprungVorher = z.sprung;
    // Die erste Pruefung zaehlt im Budget mit, wartet aber nicht darauf; laeuft noch eine Pruefung desselben Videos, wartet sie deren Ende ab
    // (hoechstens 2 Taktzeiten). Danach muss sie noch gelten (Schleier an, Generation gleich) und das Video Bilddaten haben, sonst gibt es keine
    // Anfrage und kein Budget und das Video wartet auf loadeddata (nicht endgueltig verdeckt).
    const r = await video.pruefung(
      el,
      () => lebt() && aktiv && z.generation === generation && el.readyState >= 2 && el.videoWidth > 0,
      () => pruefeVideoBild(el),
    );
    if (r === 'kein') return { art: 'warte' };
    if (r === 'unlesbar') return { art: 'verdeckt' };
    if (r === 'leer') return { art: 'bildfehlt' };
    if (r === 'fehler') return { art: 'fehler' };
    // Ein Sprung waehrend der Pruefung: das geprueft Bild kann veraltet sein. Ein Treffer gilt, ein "sauber" wird verworfen und das Video
    // (es bleibt verborgen) neu geprueft.
    if (r === 'sauber' && z.sprung !== sprungVorher) return { art: 'warte' };
    return r === 'treffer' ? { art: 'verdeckt', videoEcht: true } : { art: 'frei', videoEcht: true };
  }

  async function pruefeCanvas(el: HTMLCanvasElement, z: Zustand): Promise<Ergebnis> {
    // Ein Spiegel wird nie gelesen (S4). Erst nach dem Einreihen als Spiegel erkannt: er nimmt das Urteil des Videos, ohne Urteil bleibt er
    // verborgen (der naechste Urteilswechsel des Videos gleicht ihn an).
    if (spiegel.ordne(el, z)) return { art: 'spiegel' };
    // Eine Leinwand ohne Lesezugriff oder ohne Spiegel-Vergangenheit wird nie frei, ohne dass ihr Inhalt gelesen wurde (R6-B1). Nicht so eine
    // Leinwand, die einmal Spiegel war (S7): ein unlesbarer oder leerer Zugriff (WebGL) gibt sie nie frei, sie bleibt verdeckt, bis sie neu gebunden ist.
    const px = lesePruefBild(
      () => lesePixel(el, el.width, el.height, LAENGSTE_SEITE, true),
      () => lesePixel(el, el.width, el.height),
      () => leseLeinwandProbe(el),
    );
    if (spiegel.warSpiegel(el) && (!px || px === 'leer' || leinwandLeer(el))) return { art: 'verdeckt' };
    // Bitmap 0: nichts gezeichnet, der Waechter wartet auf Inhalt (kein Lesefehler).
    if (!(el.width > 0) || !(el.height > 0)) return { art: 'leer' };
    // Lesen wirft oder liefert nichts bei Bitmap groesser 0 (verschmutzt, fremde Pixel): nicht pruefbar, also verdeckt.
    if (!px) return { art: 'verdeckt' };
    // Das ganze Bild liest sich leer: wie eine leere Stichprobe (vorlaeufig verdeckt, beobachtet, kein Erkenner).
    if (px === 'leer') return { art: 'leer' };
    const probe = leseLeinwandProbe(el);
    if (!probe) return { art: 'verdeckt' };
    // Durchsichtig oder einfarbig: nichts zu pruefen, vorlaeufig verdeckt und beobachtet, kein Erkenner-Aufruf.
    if (probeLeer(probe)) return { art: 'leer' };
    if (!einstellungen) return { art: 'frei' };
    const r = await frageLeinwand(el, px);
    if (r === 'fehler') return { art: 'fehler' };
    return r === 'treffer' ? { art: 'verdeckt', stichprobe: probe } : { art: 'frei', stichprobe: probe };
  }

  // Fragt den Erkenner nach einem gelesenen Leinwandbild (erste Pruefung und Pruefungen des Leinwand-Waechters).
  async function frageLeinwand(el: HTMLCanvasElement, px: { dataUrl: string }): Promise<'treffer' | 'sauber' | 'fehler'> {
    if (!einstellungen) return 'fehler';
    if (!(await wecke(lebt))) return 'fehler';
    const a = await sendePruefe({ art: 'daten', dataUrl: px.dataUrl }, el.width, el.height, einstellungen, false, packStandFuer(einstellungen));
    if (!a.ok) return 'fehler';
    return a.flaechen.length ? 'treffer' : 'sauber';
  }

  // Bild fuer den Canvas-Weg laden, wenn es vom selben Ursprung stammt (sonst ist das Canvas ohnehin verschmutzt).
  async function ladeBild(url: string): Promise<HTMLImageElement | null> {
    const bild = new Image();
    bild.decoding = 'async';
    const fertig = new Promise<boolean>((auf) => {
      bild.addEventListener('load', () => auf(true), { once: true });
      bild.addEventListener('error', () => auf(false), { once: true });
      setTimeout(() => auf(false), 8000);
    });
    bild.src = url;
    return (await fertig) && bild.naturalWidth > 0 ? bild : null;
  }

  function gleicherUrsprung(url: string): boolean {
    if (/^(data|blob):/i.test(url)) return true;
    try {
      return new URL(url).origin === window.origin;
    } catch {
      return false;
    }
  }

  // svgBild: der Aufrufer liest bei null die Pixel des Elements selbst (svgElementLesen); sonst gilt "Art offen und nichts lesbar" als nicht pruefbar.
  async function hintergrundQuelleBauen(url: string, svgBild = false): Promise<QuelleMitMass | BauFehler | null> {
    let unklar = false;
    // data: und blob: ohne Antwort heissen verdeckt (nicht lesbar, nicht pruefbar), ausser das Bild laedt gar nicht (dann wird nichts gemalt).
    let bildFehlt = false;
    // Firefox liest nur data: und blob: selbst (hier gibt es kein crossOrigin); sonst geht es den Url-Weg.
    if (gleicherUrsprung(url) && pixelLesenErlaubt(url)) {
      // SVG: Bytes statt Pixel (R2-1), wie bei pruefeBild; dazu die Art des Bildes (Regel R6-O3).
      const art = await artWeg(url, 0, 0);
      if (art === 'unklar') unklar = true;
      else if (art !== 'still') return art;
      const bild = await ladeBild(url);
      if (!bild) bildFehlt = true;
      if (bild) {
        const r = lesePixelArt(bild, bild.naturalWidth, bild.naturalHeight, unklar);
        if (r) {
          return {
            quelle: { art: 'daten', dataUrl: r.px.dataUrl },
            breite: bild.naturalWidth,
            hoehe: bild.naturalHeight,
            ...(r.unklar ? { unklar: true as const, standbild: r.standbild } : {}),
          };
        }
      }
    }
    if (/^https?:/i.test(url)) return { quelle: { art: 'url', url, referer: refererDerSeite() }, breite: 0, hoehe: 0 };
    if (unklar && !svgBild) return { fehler: FEHLER_NICHT_PRUEFBAR, endgueltig: true };
    if (!svgBild && !bildFehlt && /^(data|blob):/i.test(url)) return { fehler: FEHLER_NICHT_PRUEFBAR, endgueltig: true };
    return null;
  }

  async function pruefeHintergrund(el: Element, z: Zustand): Promise<Ergebnis> {
    z.inhalt = null;
    const wert = hintergrundQuelle(el, z);
    const neu: string[] = [];
    let geaendert = false;
    let verdeckt = false;
    let standGeaendert = false;
    let fehler = false;
    let endgueltig = false;
    let inhalt: 'frei' | 'treffer' | null = null;
    for (const ebene of zerlegeEbenen(wert)) {
      const info = analysiereEbene(ebene);
      // Unbekannte Bildfunktion mit Adresse (cross-fade, image ...): verdeckt, ohne Pruefung.
      if (info.unbekannt) {
        verdeckt = true;
        continue;
      }
      const urls = info.adressen.filter(pruefbareAdresse);
      if (!urls.length) {
        neu.push(ebene);
        continue;
      }
      // image-set: jede Adresse der Menge wird geprueft (welche der Browser waehlt, haengt von Aufloesung und Format ab); ein Treffer in einer
      // verdeckt den ganzen Hintergrund, die Ebene selbst bleibt unveraendert.
      if (info.menge) {
        neu.push(ebene);
        for (const url of urls) {
          if (netzgrenzeSperrt(url)) {
            fehler = true;
            endgueltig = true;
            continue;
          }
          const a = await frageNach(url, () => hintergrundQuelleBauen(url));
          if (a?.ok) inhalt = inhalt === 'treffer' ? 'treffer' : inhaltAusAntwort(a);
          if (a && !a.ok) {
            fehler = true;
            if (a.fehler === 'privat' || a.fehler === FEHLER_NICHT_PRUEFBAR) endgueltig = true;
          } else if (a?.ok && urteilAusAntwort(a, BEWEGT_ALS_STANDBILD) !== 'frei') verdeckt = true; // auch ein sauberes bewegtes Bild in der Menge: nicht tauschbar, verdeckt
        }
        continue;
      }
      const url = urls[0]!;
      if (netzgrenzeSperrt(url)) {
        fehler = true;
        endgueltig = true;
        continue;
      }
      const a = await frageNach(url, () => hintergrundQuelleBauen(url));
      if (a?.ok) inhalt = inhalt === 'treffer' ? 'treffer' : inhaltAusAntwort(a);
      if (!a) neu.push(ebene);
      else if (!a.ok) {
        fehler = true;
        if (a.fehler === 'privat' || a.fehler === FEHLER_NICHT_PRUEFBAR) endgueltig = true;
      }
      else {
        const u = urteilAusAntwort(a, BEWEGT_ALS_STANDBILD);
        if (u === 'frei') neu.push(ebene);
        else if (u === 'zensiert') {
          // Zensiertes Bild vorladen, damit beim Setzen kein leerer Hintergrund aufblitzt.
          await ladeBild(a.bild!);
          neu.push(`url("${a.bild}")`);
          geaendert = true;
        } else if (u === 'standbild') {
          // Sauberes bewegtes Bild: das gepruefte Standbild an seine Stelle, ebenso vorgeladen.
          await ladeBild(a.standbild!);
          neu.push(`url("${a.standbild}")`);
          standGeaendert = true;
        } else verdeckt = true;
      }
    }
    if (fehler) return endgueltig ? { art: 'fehler', endgueltig: true } : { art: 'fehler' };
    z.inhalt = inhalt;
    if (verdeckt) return { art: 'verdeckt' };
    if (geaendert) return { art: 'zensiertHg', wert: neu.join(', ') };
    return standGeaendert ? { art: 'standbildHg', wert: neu.join(', ') } : { art: 'frei' };
  }

  // Bild in Inline-SVG: wie eine Hintergrund-Ebene (gleicher Ursprung, data: und blob: ueber das Canvas, sonst der Url-Weg). Eine blob:-Adresse,
  // die die Seite widerrufen hat, ist nicht mehr abrufbar: dann die Pixel des Elements selbst. Ist gar nichts lesbar, wird es nie blind frei
  // (verdeckt). Andere Schemata (file:, about: ...) prueft der Erkenner nicht: verdeckt.
  async function pruefeSvgBild(el: SVGImageElement, z: Zustand): Promise<Ergebnis> {
    const adresse = svgAdresse(el);
    z.adresse = adresse;
    z.pruefAdresse = adresse;
    z.inhalt = null;
    if (!adresse) return { art: 'frei' };
    // Inzwischen animiert (zum Beispiel vor einem zweiten Versuch eingefuegt): nie frei.
    if (hrefAnimiert(el)) return { art: 'verdeckt' };
    if (!/^(https?|data|blob):/i.test(adresse)) return { art: 'fehler', endgueltig: true };
    if (netzgrenzeSperrt(adresse)) return { art: 'fehler', endgueltig: true };
    const antwort = await frageNach(adresse, async () => (await hintergrundQuelleBauen(adresse, true)) ?? (await svgElementLesen(el, adresse)));
    if (!antwort) return { art: 'fehler' };
    if (!antwort.ok) return fehlerErgebnis(antwort);
    return ergebnisAusAntwort(antwort);
  }

  // Pixel des Elements selbst (data:, blob: nicht mehr abrufbar, etwa sofort widerrufen): erst wenn das Element bereit ist, und nie aus einem
  // Element, das nichts zeichnet (sonst wuerde eine leere Leinwand als harmlos frei). Nicht lesbar ist hier endgueltig (eine widerrufene Adresse
  // wird nie wieder abrufbar): sofort verdeckt, ohne zweiten Versuch.
  async function svgElementLesen(el: SVGImageElement, adresse: string): Promise<QuelleMitMass | BauFehler> {
    const nichtLesbar: BauFehler = { fehler: 'SVG-Bild nicht lesbar', endgueltig: true };
    if (!pixelLesenErlaubt(adresse)) return nichtLesbar;
    if (!(await wirdBereit(el, TAUSCH_MAX_MS))) return nichtLesbar;
    if (zeichnetNichts(el)) return nichtLesbar;
    const r = el.getBoundingClientRect();
    // Hier ist die Art des Bildes nicht feststellbar (die Bytes waren nicht abrufbar): Fall c, Standbild im selben Lesen.
    const px = lesePixelArt(el, Math.round(r.width), Math.round(r.height), BEWEGT_ALS_STANDBILD);
    if (!px) return nichtLesbar;
    return {
      quelle: { art: 'daten', dataUrl: px.px.dataUrl },
      breite: px.px.breite,
      hoehe: px.px.hoehe,
      ...(px.unklar ? { unklar: true as const, standbild: px.standbild } : {}),
    };
  }

  // ---------- Startphase und Strict ----------

  // Zwei Beobachter (vorrang.ts): der erste meldet den Sichtbereich, der zweite den Bereich zwei Bildschirmhoehen darum (Vorrang "nah").
  // Die Eintraege bringen das Rechteck mit: die dargestellte Groesse (klein) wird ohne Layout-Zugriff nachgefuehrt.
  let sichtBeobachter: SichtBeobachter | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    const merkeGroesse = (z: Zustand, e: IntersectionObserverEntry) => {
      const r = e.boundingClientRect;
      if (r.width > 0 && r.height > 0) z.klein = istKleinDargestellt(r, VORRANG_KLEIN_PX);
    };
    sichtBeobachter = new SichtBeobachter(
      (eintraege) => {
        for (const e of eintraege) {
          const z = zustaende.get(e.target);
          if (!z) continue;
          z.sichtMeldung = true;
          z.sichtbar = e.isIntersecting;
          // Eine beobachtete Leinwand wird wieder sichtbar: der naechste Durchgang des Leinwand-Waechters gilt sofort (im naechsten Rueckruf nach dem Layout).
          if (e.isIntersecting && z.leinwand) leinwandWaechter.sichtbarWurde(e.target);
          merkeGroesse(z, e);
          if (e.isIntersecting && !startphaseVorbei) z.sichtbarBeiStart = true;
          if (z.video) video.sichtGeaendert(z.video);
          if (z.art === 'video') zonen.platzAnstoss();
        }
      },
      (eintraege) => {
        for (const e of eintraege) {
          const z = zustaende.get(e.target);
          if (!z) continue;
          z.nahMeldung = true;
          z.nah = e.isIntersecting;
          merkeGroesse(z, e);
        }
      },
      VORRANG_NAH_RAND,
    );
  }

  let startPlan: ReturnType<typeof setTimeout> | null = null;
  function planeStartphasenEnde(ms: number): void {
    if (startphaseVorbei) return;
    if (startPlan) clearTimeout(startPlan); // ein spaeterer Plan ersetzt den frueheren (load verkuerzt die Frist)
    startPlan = setzeTimer(() => {
      startPlan = null;
      beendeStartphase();
    }, ms);
  }

  function beendeStartphase(): void {
    if (startphaseVorbei) return;
    startphaseVorbei = true;
    startElemente = [];
    // Die Liste dient nur der Messung sichtbarFreiMs (Testbau): sonst keine Verweise festhalten.
    if (status.aktiv) {
      for (const el of verfolgt) {
        const z = zustaende.get(el);
        if (z?.sichtbarBeiStart && z.art !== 'klasse') startElemente.push(el);
      }
    }
    planeStartphasePruefung();
  }

  // sichtbarFreiMs: Zeit ab Start des Content-Scripts, bis das letzte beim Start sichtbare Element beurteilt ist.
  function planeStartphasePruefung(): void {
    if (!startphaseVorbei || status.sichtbarFreiMs !== null || !status.aktiv) return;
    let spaetestens = 0;
    for (const el of startElemente) {
      const z = zustaende.get(el);
      if (!z || !el.isConnected) continue; // entfernte Elemente zaehlen nicht mehr
      if (!z.urteil || z.urteilMs === null) return; // noch offen
      spaetestens = Math.max(spaetestens, z.urteilMs);
    }
    status.sichtbarFreiMs = spaetestens;
    startElemente = [];
    status.plane();
  }

  // Strict wartet nur auf Elemente, die beim Start sichtbar sind oder deren Groesse noch unbekannt ist. Ein nicht-lazy Bild weit
  // unter dem Sichtbereich, dessen Platz schon feststeht, haelt die Seite nicht auf (es bleibt einzeln verdeckt, bis es beurteilt ist).
  function offenFuerStrict(): boolean {
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (!z || z.urteil || z.art === 'klasse' || !el.isConnected) continue;
      if (z.versuche > 0 && !z.eingereiht) continue; // gescheitert, wartet auf zweiten Versuch
      if (z.eingereiht) {
        if (sichtbarJetzt(el, z)) return true;
        continue;
      }
      // Noch nicht eingereiht: nur ein nicht-lazy Bild, das noch laedt, kann die Seite aufhalten.
      if (z.art !== 'bild' || (el as HTMLImageElement).loading === 'lazy') continue;
      if (z.sichtbarBeiStart || sichtbarJetzt(el, z)) return true;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return true; // Groesse noch unbekannt
    }
    return false;
  }

  function planeStrictPruefung(): void {
    if (!aktiv || !einstellungen?.strict || seiteFrei || strictPlan) return;
    strictPlan = setzeTimer(() => {
      strictPlan = null;
      if (document.readyState !== 'loading' && !offenFuerStrict()) gibSeiteFrei();
    }, STRICT_PRUEFTAKT_MS);
  }

  function gibSeiteFrei(): void {
    if (seiteFrei) return;
    seiteFrei = true;
    if (strictTimer) clearTimeout(strictTimer);
    strictTimer = null;
    status.seiteFreiMs = status.seitStart();
    wendeWurzelAttributeAn();
    status.schreibe(); // Attribut und Status gleichzeitig sichtbar
  }

  // Strict beginnt: Seite bleibt unsichtbar, hoechstens 4 s ab Start des Content-Scripts. Spaeter (Umschalten im Popup, Ende der Pause)
  // wird die Seite nicht erneut versteckt.
  function beginneStrict(): void {
    if (seiteFrei || strictTimer) return;
    const rest = STRICT_MAX_MS - status.seitStart();
    if (rest <= 0) {
      gibSeiteFrei();
      return;
    }
    strictTimer = setzeTimer(gibSeiteFrei, rest);
    planeStrictPruefung();
  }

  // ---------- Ereignisse ----------

  function beiMedienEreignis(e: Event): void {
    if (abgebaut) return;
    const el = e.target;
    if (!(el instanceof Element)) return;
    const z = zustaende.get(el);
    if (!z) return;
    if (el instanceof HTMLImageElement && z.tauschLaeuft && istEigenesBild(el, z)) {
      if (e.type === 'load') schliesseTausch(el, z);
      else if (e.type === 'error') scheitereTausch(el, z);
      return;
    }
    // Bild in Inline-SVG: die Quelle steht im Attribut, geprueft und getauscht wird ohne load (urteilZensiertSvg).
    if (z.art === 'svgbild') return;
    if (!aktiv) return;
    // Freigelegt: das erste load nach dem Zurueckstellen des Originals gehoert zum geprueften Original, wenn die Adresse dieselbe ist.
    // Eine andere Adresse (entfernte source, media oder sizes gewechselt) ist ein anderes Bild: neu pruefen.
    if (z.freigelegt && e.type === 'load' && ersteLoadAus.has(el)) {
      ersteLoadAus.delete(el);
      if (el instanceof HTMLImageElement && bildAdresse(el) === z.pruefAdresse) {
        z.adresse = z.pruefAdresse;
        return;
      }
      neuePruefung(el, z, false);
      return;
    }
    if (z.art === 'bild' && el instanceof HTMLImageElement) {
      if (e.type === 'error') z.fehlerGesehen = true;
      if (z.erwarteLoad) {
        z.erwarteLoad = false;
        if (z.timer) clearTimeout(z.timer);
        z.timer = null;
      }
      if (z.urteil) {
        // Quelle gewechselt ohne Attributaenderung (Medienabfrage in picture, sizes)?
        if (e.type === 'load' && !istEigenesBild(el, z) && z.adresse !== bildAdresse(el)) {
          vergiss(el, z, false);
          bewerte(el, z);
        }
        return;
      }
      bewerte(el, z);
    } else if (z.art === 'video' && (e.type === 'seeking' || e.type === 'seeked')) {
      // Spruenge zaehlen schon vor dem ersten Urteil: eine Pruefung, die ueber einen Sprung hinweg lief, zeigt ein altes Bild (pruefeVideo).
      // Der Umlauf bei loop ist kein Sprung (die Nachpruefung laeuft ohnehin im Takt weiter).
      if (e.type === 'seeking') z.schleife = istSchleifenUmlauf(el as HTMLVideoElement);
      if (!z.schleife) z.sprung++;
      // Ein Video, das wegen eines Sprungs ohne Bilddaten wartete (kein neues loadeddata), wird nach dem Sprung neu bewertet.
      if (e.type === 'seeked' && (el as HTMLVideoElement).readyState >= 2 && (z.vorlaeufig || (!z.urteil && !z.eingereiht))) bilddatenDa(el, z);
    } else if (z.art === 'video' && (e.type === 'loadstart' || e.type === 'emptied')) {
      // Quellenwechsel (Playlist, Feed mit wiederverwendetem Element): Urteil verwerfen, wieder verdecken, wie ein neues Video pruefen.
      const adresse = videoAdresse(el as HTMLVideoElement);
      if (z.adresse !== null && adresse !== z.adresse && e.type === 'loadstart') {
        vergiss(el, z, false);
        bewerte(el, z);
      } else if (e.type === 'emptied' && z.urteil !== null) {
        // P10: nach emptied (auch load() mit derselben Quelle) ist das Urteil verfallen: wie eine neue Quelle, sofort verdeckt ohne Bremse (vergiss: Kopie weg, Lauf und Zaehler weg),
        // dann neues Erst-Urteil nach den gewoehnlichen Regeln (mit Poster bleibt es verdeckt, P1).
        vergiss(el, z, false);
        bewerte(el, z);
      }
    } else if (z.art === 'video' && e.type === 'loadeddata') {
      bilddatenDa(el, z);
    } else if (z.art === 'video' && e.type === 'enterpictureinpicture') {
      // Klein-freies Video geht ins Bild-in-Bild-Fenster: Urteil verwerfen und wie ein grosses pruefen (bewerteVideo ueberspringt die Kleinregel im Fenster).
      if (z.kleinFrei) {
        status.kleinNeu++;
        vergiss(el, z, false);
        bewerte(el, z);
        nachUrteil();
      }
    } else if (z.art === 'video' && (e.type === 'loadedmetadata' || e.type === 'resize')) {
      // Klein-freies Video: die Eigengroesse kann gewachsen sein (kein Layout, der Groessenbeobachter meldet nichts).
      if (z.kleinFrei) kleinWaechter.pruefe(el);
      // P8: ein Ton-Video mit Poster bekommt Bildmasse: neu beurteilen (gewoehnliche Regeln).
      if (tonVideos.has(el as HTMLVideoElement) && neuBeurteilenBeiBildmasse(true, (el as HTMLVideoElement).videoWidth, !!z.video)) {
        tonVideos.delete(el as HTMLVideoElement);
        vergiss(el, z, false);
        bewerte(el, z);
      }
    }
  }

  function bilddatenDa(el: Element, z: Zustand): void {
    if (z.vorlaeufig) {
      // Vorlaeufig unscharf gezeigt (keine Daten bis jetzt): richtig pruefen. Das Attribut bleibt bis zum neuen Urteil stehen.
      z.vorlaeufig = false;
      z.urteil = null;
    }
    bewerte(el, z);
  }

  // SMIL-Animation auf href eines bekannten SVG-Bildes (svg-bild.ts): das Bild neu bewerten, dann wird es verdeckt.
  function pruefeAnimationsZiel(a: Element): void {
    if (!aktiv) return;
    const ziel = animationsZiel(a);
    const z = ziel && istSvgBild(ziel) ? zustaende.get(ziel) : undefined;
    if (ziel && z && z.urteil !== 'verdeckt') neuePruefung(ziel, z, false);
  }

  // Beginn oder Wiederholung einer Animation: faengt auch, was kein beobachtetes Attribut verraet (xlink:href an der Animation, beginElement()).
  function beiAnimation(e: Event): void {
    if (abgebaut || !aktiv) return;
    if (e.target instanceof Element) pruefeAnimationsZiel(e.target);
  }

  const MEDIEN_EREIGNISSE = ['load', 'error', 'loadeddata', 'loadstart', 'emptied', 'seeking', 'seeked', 'loadedmetadata', 'resize', 'enterpictureinpicture'] as const;
  const ANIMATIONS_EREIGNISSE = ['beginEvent', 'repeatEvent'] as const;
  function hoereAb(ziel: Document | ShadowRoot): void {
    for (const name of MEDIEN_EREIGNISSE) ziel.addEventListener(name, beiMedienEreignis, true);
    for (const name of ANIMATIONS_EREIGNISSE) ziel.addEventListener(name, beiAnimation, true);
  }
  function hoereAuf(ziel: Document | ShadowRoot): void {
    for (const name of MEDIEN_EREIGNISSE) ziel.removeEventListener(name, beiMedienEreignis, true);
    for (const name of ANIMATIONS_EREIGNISSE) ziel.removeEventListener(name, beiAnimation, true);
  }

  // Die Seite hat die Quelle geaendert: neu beurteilen. Das Element wird sofort wieder verdeckt (data-veil weg).
  function neuePruefung(el: Element, z: Zustand, wartetAufLoad: boolean): void {
    wartend.delete(el);
    z.ohneVorschau = false; // neue Quelle: der Tausch darf es wieder versuchen
    vergiss(el, z, false);
    if (!aktiv) return;
    if (wartetAufLoad && el instanceof HTMLImageElement && (el.getAttribute('src') || el.getAttribute('srcset') || el.parentElement?.tagName === 'PICTURE')) {
      // currentSrc und complete hinken hinter dem Attribut her: erst das naechste load oder error abwarten.
      z.erwarteLoad = true;
      z.timer = setzeTimer(() => {
        z.timer = null;
        z.erwarteLoad = false;
        bewerte(el, z);
      }, FALLBACK_LOAD_MS);
      return;
    }
    bewerte(el, z);
  }

  const beobachter: Beobachter = new Beobachter({
    gefunden: (el, art) => entdecke(el, art),
    neueWurzel: (w) => {
      hoereAb(w);
      if (!wurzelnGemerkt.has(w)) {
        wurzelnGemerkt.add(w);
        wurzelnMitHoerer.add(new WeakRef(w));
      }
      // Der Klassen-Sucher: Zeiger und Wecker der neuen Wurzel, und ihr Inhalt (Mutationen darin beobachtet der Beobachter erst ab jetzt).
      klassen.merkeWurzel(w);
      if (aktiv && geladen) klassen.planeWurzel(w);
    },
    entfernt: () => {
      video.raeumeEntfernteAuf();
      zonen.entferntAnstoss(); // R2: ein entfernter Halter gibt Leinwand und Host sofort ab, auch bei genau einem Video
      planeAufraeumen();
    },
    istAus: () => aus,
    hinzugefuegt: (knoten) => {
      if (knoten === document.documentElement) wendeWurzelAttributeAn();
      // Eine nachtraeglich eingefuegte source im picture wuerde das getauschte Bild uebersteuern: wie eine Aenderung der Quelle behandeln.
      if (aktiv && knoten.localName === 'source' && knoten.parentElement?.tagName === 'PICTURE') {
        const img = knoten.parentElement.querySelector(':scope > img');
        const zi = img ? zustaende.get(img) : undefined;
        if (img instanceof HTMLImageElement && zi && bildSignatur(img) !== zi.signatur) neuePruefung(img, zi, true);
      }
      if (aktiv && geladen) klassen.planeKnoten(knoten);
      // Eine spaeter eingefuegte SMIL-Animation auf href eines schon bekannten SVG-Bildes (beurteilt, wartend oder vor dem zweiten Versuch): neu
      // bewerten (dann verdeckt).
      if (aktiv) for (const a of animationenIn(knoten)) pruefeAnimationsZiel(a);
    },
    geaendert: (el, attribut) => {
      if (!aktiv) return;
      // Klasse und id koennen den berechneten Hintergrund des Elements und seiner Nachfahren aendern (Selektoren): der Klassen-Sucher sieht das Element
      // und seinen Teilbaum an. style (var() am Vorfahren) nur ueber den Netz-Durchgang: Skripte setzen style oft in jedem Bild. Andere beobachtete
      // Attribute (src, srcset, poster, href ...) aendern keinen Stylesheet-Hintergrund.
      if (geladen && (attribut === 'class' || attribut === 'id')) klassen.planeAttribut(el);
      else if (geladen && attribut === 'style') {
        // Die eigene Stilaenderung (Inline-Hintergrund, auch das kurze Wegnehmen beim Lesen) ist kein Anlass.
        const zs = zustaende.get(el);
        if (!(zs && zs.art === 'klasse' && zs.eigen && hintergrundInline(el) === zs.eigen)) klassen.merkeNetz();
      }
      if (attribut === 'class') return;
      // E3d (P3): `poster` eines Videos. Setzen: ein freies, nie gespieltes Video ist sofort wieder verdeckt (ohne Bremse, noch in diesem Mikrotask der Beobachtung).
      // Entfernen: das Video wird neu beurteilt (neues Erst-Urteil, bis dahin verdeckt).
      if (attribut === 'poster') {
        if (!(el instanceof HTMLVideoElement)) return;
        const zv = zustaende.get(el);
        if (!zv || zv.art !== 'video') return;
        // P9: hat das Video schon gespielt und Bildmasse, aendert ein neues oder entferntes poster nichts (kein vergiss, kein neues Erst-Urteil, Lauf und Zaehler bleiben).
        if (!posterAenderungWirkt(el.played.length > 0, el.videoWidth)) return;
        if (zeigtPosterAm(el)) {
          if (!video.posterGeaendert(el) && zv.urteil === 'frei') {
            // Ohne Lauf (zum Beispiel nur Ton): neu beurteilen, das Erst-Urteil beachtet das Poster.
            vergiss(el, zv, false);
            bewerte(el, zv);
          }
        } else if (zv.urteil === 'verdeckt') {
          vergiss(el, zv, false);
          bewerte(el, zv);
        }
        return;
      }
      // SMIL: eine Animation wird umgelenkt (href) oder bekommt einen anderen Attributnamen; ein SVG-Bild bekommt die id, auf die eine Animation zielt.
      if (attribut === 'attributeName' || (attribut === 'href' && !istSvgBild(el))) return pruefeAnimationsZiel(el);
      if (attribut === 'id') {
        const z = istSvgBild(el) ? zustaende.get(el) : undefined;
        if (z && z.urteil !== 'verdeckt' && hrefAnimiert(el as SVGImageElement)) neuePruefung(el, z, false);
        return;
      }
      // Bild in Inline-SVG: href oder xlink:href (eigener Beobachter je Element, beobachter.ts). Eigene Aenderungen (Tausch) haben dieselbe Signatur.
      if (attribut === 'href') {
        if (!istSvgBild(el)) return;
        const z = zustaende.get(el);
        if (!z) {
          entdecke(el, 'svgbild');
          return;
        }
        if (svgSignatur(el) === z.signatur) return;
        neuePruefung(el, z, false);
        return;
      }
      if (attribut === 'style') {
        const z = zustaende.get(el);
        if (!z) {
          if (el.matches(HG_SELEKTOR)) entdecke(el, 'hintergrund');
          return;
        }
        if (z.art !== 'hintergrund' && z.art !== 'klasse') return;
        // Inline-Hintergrund: derselbe Wert wie bei der Beurteilung (bei var() der berechnete). Klassen-Hintergrund: nur der eigene Inline-Wert.
        const aktuell = z.art === 'hintergrund' ? hintergrundWert(el) : hintergrundInline(el);
        if (z.art === 'hintergrund' ? aktuell === z.signatur : aktuell === (z.eigen ?? '')) return; // eigene oder unwichtige Aenderung
        neuePruefung(el, z, false);
        return;
      }
      // src, srcset: bei einem source gilt die Aenderung dem img im selben picture.
      let ziel: Element = el;
      if (el.localName === 'source' && el.parentElement?.tagName === 'PICTURE') {
        const img = el.parentElement.querySelector(':scope > img');
        if (!img) return;
        ziel = img;
      }
      if (!(ziel instanceof HTMLImageElement)) return;
      const z = zustaende.get(ziel);
      if (!z) {
        entdecke(ziel, 'bild');
        return;
      }
      if (bildSignatur(ziel) === z.signatur) return; // eigene Aenderung (Tausch) oder gleicher Wert
      if (z.ersetzt && vorschau.ersetzeSofort(ziel, z)) return; // Vorschau-Rotation: gleiches Pack-Bild sofort wieder einsetzen
      neuePruefung(ziel, z, true);
    },
  });

  const klassen = new KlassenSucher(
    {
      gefunden: (el) => entdecke(el, 'klasse'),
      geaendert: (el, wert) => klasseGeaendert(el, wert),
      verfolgung: (el) => {
        if (!verfolgt.has(el)) return 'keine';
        const z = zustaende.get(el);
        if (!z || z.art !== 'klasse') return 'andere';
        // Frei, zensiert (mit Standbild-Tausch) und wartend (Pruefung laeuft oder steht an, es ist schon ein Wert gelesen) werden verglichen; verdeckt bleibt.
        if (z.urteil !== null && z.urteil !== 'frei' && z.urteil !== 'zensiert') return 'andere';
        if (z.urteil === null && z.klasseWert === null) return 'andere';
        return z.eigen ? 'eigen' : 'klasse'; // mit z.eigen steht ein eigener Inline-Wert: der Wert der Seite wird ohne ihn gelesen
      },
      lesenOhneEigen: (el) => {
        const z = zustaende.get(el);
        return z ? leseKlasseWert(el, z) : null;
      },
      gemerkterWert: (el) => zustaende.get(el)?.klasseWert ?? null,
      schluessel: (wert) => klasseSchluessel(wert),
      lebt: () => aktiv && lebt(),
      beiAngesehen: (n) => {
        status.klasseAngesehen += n;
      },
      beiDurchgang: (ms) => {
        status.klasseDurchgaenge++;
        status.klasseDurchgangMs += ms;
        status.plane();
      },
    },
    browserSucherUmgebung(
      () => beobachter.wurzeln(),
      () => lagewecker(),
    ),
  );

  function planeKlassenUndCanvas(): void {
    if (!aktiv) return;
    for (const w of beobachter.wurzeln()) klassen.planeWurzel(w);
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (z?.art === 'canvas' || z?.art === 'video') bewerte(el, z); // Video ohne Daten: jetzt beginnt die Nachfrist
    }
  }

  // Aufraeumen: aus dem Dokument gefallene Elemente nicht laenger festhalten (Seiten mit endlosem Nachladen, Einzelseiten-Apps).
  // Die Zustaende liegen in einer WeakMap und gehen mit dem Element. Kommt ein Element zurueck, meldet es der Beobachter neu.
  function planeAufraeumen(): void {
    if (aufraeumPlan || !aktiv) return;
    aufraeumPlan = setzeTimer(() => {
      aufraeumPlan = null;
      raeumeGetrennteAuf();
    }, AUFRAEUM_VERZOEGERUNG_MS);
  }

  function raeumeGetrennteAuf(): void {
    for (const el of verfolgt) {
      if (el.isConnected) continue;
      verfolgt.delete(el);
      if (wartend.delete(el)) {
        const z = zustaende.get(el);
        if (z) z.eingereiht = false;
      }
      sichtBeobachter?.unobserve(el);
      kleinWaechter.vergiss(el); // z.kleinFrei bleibt: kommt das Element zurueck, meldet entdecke es neu an
      // Leinwand-Waechter: den Stand sichern (z.leinwand bleibt), die Anmeldung loesen; entdecke meldet die zurueckgekehrte Leinwand neu an.
      if (leinwandWaechter.hat(el)) {
        const zl = zustaende.get(el);
        if (zl) {
          const p = leinwandWaechter.probeVon(el);
          zl.leinwand = { leer: p === null, probe: p };
        }
        leinwandWaechter.vergiss(el);
      }
      // Kommt das Element zurueck, meldet der Beobachter neu: bis dahin gilt wieder die Messung beim Einreihen.
      const zg = zustaende.get(el);
      if (zg) zg.sichtMeldung = zg.nahMeldung = false;
    }
    for (const ref of wurzelnMitHoerer) if (!ref.deref()) wurzelnMitHoerer.delete(ref);
    raeumeWurzelStileAuf();
    // Spiegel (S7): erst jetzt, nach der Verzoegerung, loest sich die Bindung einer Leinwand an ein entferntes Video. Ist ein Video noch zu jung
    // getrennt, folgt ein weiterer Durchlauf.
    if (spiegel.raeumeAuf() > 0) planeAufraeumen();
  }

  function beiLoad(): void {
    if (geladen) return;
    geladen = true;
    beobachter.markiereGeladen();
    planeStartphasenEnde(STARTPHASE_NACH_LOAD_MS);
    planeKlassenUndCanvas();
    planeStrictPruefung();
  }

  // ---------- Einstellungen, Pause, Ausnahmen ----------

  // Eigene Ausnahmen gelten je Tab: in eingebetteten Frames zaehlt auch die Adresse des Tabs (falls bekannt).
  function istAusFuer(e: Einstellungen): boolean {
    if (e.pause || passtAusnahme(adresseFuerAusnahmen(), e.ausnahmen)) return true;
    return tabAdresse !== null && passtAusnahme(tabAdresse, e.ausnahmen);
  }

  // Fragt den Hintergrund nach der Adresse des Tabs (nur eingebettete Frames). undefined = keine verwertbare Antwort (alter Stand bleibt).
  async function frageTabAdresse(): Promise<URL | null | undefined> {
    if (!istRahmen) return undefined;
    try {
      const nachricht: NachrichtHintergrundTab = { ziel: 'hintergrund', typ: 'tab' };
      const antwort = (await browser.runtime.sendMessage(nachricht)) as Partial<AntwortTab> | undefined;
      if (antwort && antwort.ok === true) return typeof antwort.url === 'string' ? new URL(antwort.url) : null;
    } catch {
      // keine oder fehlerhafte Antwort: es zaehlt nur die eigene Adresse
    }
    return undefined;
  }

  // Liest die Tab-Adresse neu; hat sie sich geaendert, gelten die Ausnahmen neu (sie greifen oder enden).
  async function aktualisiereTabAdresse(): Promise<void> {
    const neu = await frageTabAdresse();
    if (neu === undefined || abgebaut) return;
    uebernimmTabAdresse(neu);
  }

  // ---------- Adresswechsel (Einzelseiten-Apps): nur bei vorhandenen eigenen Ausnahmen ----------

  // Nur die oberste Seite beobachtet ihre Adresse. Wechselt sie (pushState, popstate, hashchange), gelten die Ausnahmen neu (ein
  // Pfadmuster kann jetzt passen oder nicht mehr) und der Hintergrund bekommt die neue Adresse; er reicht sie an die Frames des Tabs weiter.
  const adressen = new AdressBeobachter(
    () => location.href,
    () => {
      if (!lebt()) return;
      vorschau.beiAdresswechsel(); // Erkennen am Inhalt beginnt auf der neuen Seite neu
      if (einstellungen) wendeEinstellungenAn(einstellungen);
      // Nur melden, wenn es Rahmen gibt, die es betrifft (kein Rahmen: nichts weiterzureichen).
      if (window.frames.length === 0) return;
      const nachricht: NachrichtHintergrundAdresse = { ziel: 'hintergrund', typ: 'adresse', url: location.href };
      browser.runtime.sendMessage(nachricht).catch(() => {});
    },
  );

  // Eingebettete Frames hoeren auf inhalt/tab des Hintergrunds. Sie fragen hintergrund/tab nur beim Start (wenn es Ausnahmen gibt),
  // beim Entstehen der ersten Ausnahme und beim Sichtbarwerden des Tabs, nie im Takt.
  function beiInhaltNachricht(nachricht: unknown): undefined {
    if (!istRahmen || !lebt() || !istFuer(nachricht, 'inhalt')) return undefined;
    const n = nachricht as NachrichtInhalt;
    if (n.typ !== 'tab' || typeof n.url !== 'string') return undefined;
    try {
      uebernimmTabAdresse(new URL(n.url));
    } catch {
      // ungueltige Adresse: ignorieren
    }
    return undefined;
  }

  function uebernimmTabAdresse(neu: URL | null): void {
    if ((neu?.href ?? null) === (tabAdresse?.href ?? null)) return;
    tabAdresse = neu;
    if (einstellungen) wendeEinstellungenAn(einstellungen);
  }

  function beiSichtbarkeit(): void {
    if (!document.hidden && istRahmen && lebt() && einstellungen?.ausnahmen.length) void aktualisiereTabAdresse();
  }

  let inhaltHoererAn = false;
  // Hat dieser Frame die Tab-Adresse in der laufenden Ausnahmen-Phase schon beim Hintergrund erfragt? Dann fragt er nur noch beim Sichtbarwerden.
  let tabGefragt = false;
  // Beobachtung an, wenn es eigene Ausnahmen gibt, sonst aus (dann gibt es nichts zu entscheiden und nichts zu fragen).
  function beobachteAdressen(e: Einstellungen): void {
    if (e.ausnahmen.length > 0) {
      if (!istRahmen) {
        adressen.start();
      } else if (!inhaltHoererAn) {
        inhaltHoererAn = true;
        browser.runtime.onMessage.addListener(beiInhaltNachricht);
        document.addEventListener('visibilitychange', beiSichtbarkeit);
        if (!tabGefragt) {
          tabGefragt = true;
          void aktualisiereTabAdresse();
        }
      }
    } else {
      if (!vorschau.brauchtAdresse()) adressen.stopp(); // die Zaehlung am Inhalt braucht ihn weiter
      if (inhaltHoererAn) {
        inhaltHoererAn = false;
        browser.runtime.onMessage.removeListener(beiInhaltNachricht);
        document.removeEventListener('visibilitychange', beiSichtbarkeit);
      }
      tabAdresse = null;
      tabGefragt = false;
    }
  }

  // Das Mia Pack gehoert zum Pruefstand, solange der Stil Mia-Patch ist: wird das Pack ersetzt (neues `importiert`) oder erst jetzt
  // freigeschaltet, rechnen offene Tabs neu, auch wenn die Einstellungen selbst gleich bleiben. Gelesen wird nur storage.local.pack.
  let packKurz: PackKurz | null = null;
  // Steigerung der Zensur (Auftrag S): wirksame Stufe gehoert zum Pruefstand; aendert sie sich, wird neu geprueft.
  const steigerung = new SteigerungMelder(!istRahmen, () => {
    if (einstellungen) wendeEinstellungenAn(einstellungen);
  });
  // Presets, die das Pack brauchen (Mias Gesicht) oder Woerter nutzen: dann gehoert das Pack zum Pruefstand.
  const nutztPack = (e: Einstellungen): boolean => {
    const d = presetDef(e).gewaehlt;
    return d.braucht !== null || d.woerter;
  };
  // packStand fuer die Anfrage an den Erkenner: nur bei Presets, die das Pack nutzen (importiert des Packs, sonst 0), sonst weggelassen.
  function packStandFuer(e: Einstellungen): number | undefined {
    return nutztPack(e) ? (packKurz?.importiert ?? 0) : undefined;
  }
  function pruefRelevant(e: Einstellungen): string {
    const { gilt } = presetDef(e, packKurz);
    const preset = gilt.id;
    // `gewaehlt.id` traegt bei Custom die Bausteine (E6a C8): aendert der Nutzer einen, wird neu geprueft wie bei einem Stilwechsel.
    // gesichterStand: Mias Gesicht nur nach der Gesichtssuche (bis dahin bekamen Pruefungen den Ersatz): wenn sie fertig meldet, bewerten offene Seiten neu
    return JSON.stringify([e.schwelle, e.zonen, e.rand, e.preset, presetDef(e).gewaehlt.id, e.augenbalken, preset, e.woerterThemen, nutztPack(e) ? (packKurz?.importiert ?? 0) : 0, gilt.gesicht === 'mia-gesicht' ? gesichterStand : 0, vorschau.stand(), steigerung.stufe(), e.video]);
  }

  // Zeit der letzten Meldung "Gesichtssuche fertig" (storage.local.gesichterStand), 0 = keine
  let gesichterStand = 0;
  const standZeit = (roh: unknown): number => (roh && typeof roh === 'object' && typeof (roh as { zeit?: unknown }).zeit === 'number' ? (roh as { zeit: number }).zeit : 0);

  function beiPackAenderung(aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void {
    if (bereich === 'local' && GESICHTER_STAND_SCHLUESSEL in aenderungen && !abgebaut) {
      gesichterStand = standZeit(aenderungen[GESICHTER_STAND_SCHLUESSEL]?.newValue);
      if (einstellungen) wendeEinstellungenAn(einstellungen);
    }
    if (bereich !== 'local' || !(PACK_SPEICHER_SCHLUESSEL in aenderungen) || abgebaut) return;
    const p = aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue as PackKurz | undefined;
    packKurz = p && typeof p === 'object' && typeof p.id === 'string' ? p : null;
    if (einstellungen) wendeEinstellungenAn(einstellungen);
  }

  // Beginnt eine neue Epoche, wenn sich die pruefrelevanten Einstellungen geaendert haben (auch waehrend einer Pause).
  // Gibt true zurueck, wenn schon Urteile nach einem alten Stand existieren koennten.
  function aktualisierePruefstand(neu: Einstellungen): boolean {
    const stand = pruefRelevant(neu);
    if (stand === pruefStand) return false;
    const warSchonDa = pruefStand !== '';
    pruefStand = stand;
    epoche++;
    speicher.leere();
    zonen.vergissBilder(); // Preset, Themen, Gesichtsstand oder Pack: Mias Gesicht und Woerter der Video-Leinwaende neu waehlen
    return warSchonDa;
  }

  // Alles zuruecksetzen und neu beurteilen (neue Schwelle, Zonen, Rand oder Stil). Der Zwischenspeicher ist mit der neuen Epoche
  // schon leer; Antworten laufender Anfragen tragen die alte Epoche und werden nie wieder gefunden.
  function beurteileNeu(): void {
    wartend.clear();
    klasseVorn.clear();
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (!z) continue;
      z.ohneVorschau = false; // neuer Stand (Pack, Schalter): der Tausch darf es wieder versuchen
      if (z.urteil || z.eingereiht || z.tauschLaeuft) vergiss(el, z, true);
    }
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (z) bewerte(el, z);
    }
    status.plane();
  }

  // Pause oder Ausnahme: Seite zeigen, Originale zurueck, nichts mehr tun.
  function schalteAus(): void {
    aus = true;
    const warAktiv = aktiv;
    aktiv = false;
    beobachter.stopp();
    klassen.stopp();
    wartend.clear();
    klasseVorn.clear();
    for (const t of timer) clearTimeout(t);
    timer.clear();
    kleinWaechter.stoppe();
    leinwandWaechter.stoppe();
    strictTimer = null;
    strictPlan = null;
    startPlan = null;
    aufraeumPlan = null;
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (z && (warAktiv || z.urteil)) {
        vergiss(el, z, true);
      }
      // Die Beobachter werden getrennt: nach der Pause wird Sicht und Naehe beim Einreihen neu gemessen.
      if (z) z.sichtMeldung = z.nahMeldung = false;
    }
    verfolgt.clear();
    video.stoppAlle();
    zonen.alleBeenden();
    sichtBeobachter?.disconnect();
    schalteWurzelStile(true);
    wendeWurzelAttributeAn();
  }

  function schalteAn(): void {
    const warAus = aus;
    aus = false;
    aktiv = true;
    klassen.erlaube();
    schalteWurzelStile(false);
    beobachter.start(); // sammelt neu, auch nach einer Pause (bewertet Zwischengespeichertes sofort)
    for (const el of verfolgt) {
      const z = zustaende.get(el);
      if (z) bewerte(el, z);
    }
    // Attribut erst nach dem Wiederanwenden entfernen: Zwischengespeichertes ist dann schon beurteilt.
    wendeWurzelAttributeAn();
    if (geladen) planeKlassenUndCanvas();
    if (warAus && startphaseVorbei === false) planeStartphasenEnde(STARTPHASE_MAX_MS);
  }

  function wendeEinstellungenAn(neu: Einstellungen): void {
    if (abgebaut) return;
    einstellungen = neu;
    vorschau.aktualisiere(neu, packKurz); // vor dem Pruefstand: Liste, Schalter und Pack gehoeren dazu
    // Mias eigene Werbung (eingeschaltet, mit Freischaltung) uebernimmt die Werbeflaechen selbst: dann blendet der Schleier keine Rahmen aus.
    // Wie in werbung.ts: Schalter an, Freischaltung da und diese Seite nicht in "Sites without my ads" (Runde 11, Nr. 10).
    const miasWerbung = neu.kontrolle.werbung && istFreigeschaltet(packKurz, 'kontrolle:werbung') && !passtAusnahme(adresseFuerAusnahmen(), neu.kontrolle.werbungAus);
    anzeigenRahmen.aktualisiere(vorschau.tauscht && !miasWerbung && !istAusFuer(neu) && !istLokalePause(neu));
    steigerung.aktualisiere(neu, packKurz, istAusFuer(neu)); // ebenso: die wirksame Stufe haengt an Pack und Pause; auf Ausnahmen keine Meldung
    freilegen.aktualisiere(neu, packKurz, istAusFuer(neu)); // Pack und Pause wirken sofort
    beobachteAdressen(neu);
    const stand = aktualisierePruefstand(neu);
    const sollAus = istAusFuer(neu);
    if (sollAus) {
      if (!aus || aktiv) schalteAus();
      else wendeWurzelAttributeAn();
      return;
    }
    if (!aktiv) {
      schalteAn();
    } else if (stand) {
      beurteileNeu();
    }
    if (!neu.strict) {
      seiteFrei = false;
      if (strictTimer) clearTimeout(strictTimer);
      strictTimer = null;
    }
    wendeWurzelAttributeAn();
    if (neu.strict) beginneStrict();
    status.plane();
  }

  // ---------- Testhaken: CustomEvent veil-test (nur im Testbau, nur auf 127.0.0.1 und localhost) ----------

  // detail ist ein JSON-Text oder ein Objekt mit { einstellungen, zweiterVersuchMs, erkennerStatus }. Ein Text ist der sichere Weg ueber die Grenze
  // zwischen Seite und Content-Script (Firefox reicht Objekte der Seite nicht durch). zweiterVersuchMs verkuerzt die Wartezeit des
  // zweiten Versuchs nach einem Fehler, damit der Fehlerpfad im Test nicht 10 s dauert; das Produktverhalten bleibt unveraendert.
  function beiTestEreignis(e: Event): void {
    try {
      let detail = (e as CustomEvent).detail as unknown;
      if (typeof detail === 'string') detail = JSON.parse(detail);
      const d = detail as {
        einstellungen?: unknown;
        zweiterVersuchMs?: unknown;
        videoVerzoegerungMs?: unknown;
        ohneRvfc?: unknown;
        malenAus?: unknown;
        erzwingeSauber?: unknown;
        erzwingeLeer?: unknown;
        pruefVerzoegerungMs?: unknown;
        warteschlangeHalt?: unknown;
        erkennerStatus?: unknown;
        riegel?: unknown;
      } | null;
      if (typeof d?.zweiterVersuchMs === 'number' && d.zweiterVersuchMs >= 0) zweiterVersuchMs = d.zweiterVersuchMs;
      if (typeof d?.videoVerzoegerungMs === 'number' && d.videoVerzoegerungMs >= 0) videoVerzoegerungMs = d.videoVerzoegerungMs;
      if (typeof d?.malenAus === 'boolean') setzeMalenAus(d.malenAus); // Zonen-Leinwand malt nichts (Frist fuer das erste Bild)
      if (typeof d?.erzwingeSauber === 'boolean') erzwungenSauber = d.erzwingeSauber; // Erkenner meldet jedes Video-Bild als sauber (Hysterese-Tests)
      if (typeof d?.erzwingeLeer === 'boolean') erzwungenLeer = d.erzwingeLeer; // laufende Pruefung sieht ein leeres Bild (Regel R5)
      if (typeof d?.ohneRvfc === 'boolean') {
        setzeRvfcAus(d.ohneRvfc); // Zonen-Leinwand: rAF-Pfad erzwingen (Firefox 128)
        video.setzeOhneBildwaechter(d.ohneRvfc); // Kopie des Standbilds: ohne Bildwaechter, nur Ereignisse und Nachschau
      }
      // Vorrang-Tests: kuenstlich langsamer Erkenner (Bilder, Hintergruende) und angehaltene Warteschlange (Ende des Halts startet die Auswahl).
      if (typeof d?.pruefVerzoegerungMs === 'number' && d.pruefVerzoegerungMs >= 0) pruefVerzoegerungMs = d.pruefVerzoegerungMs;
      if (typeof d?.warteschlangeHalt === 'boolean') {
        warteschlangeHalt = d.warteschlangeHalt;
        if (!warteschlangeHalt) starteNaechste();
      }
      // Phase 4 (Auftrag Q): Riegel oeffnen, Abbild in data-veil-riegel (src/riegel/testhaken.ts).
      if (d?.riegel) testRiegel(d.riegel);
      // Status des Erkenners abfragen (weckt eine beendete Ereignisseite): die Antwort steht samt der Nummer der Anfrage in data-veil-erkenner.
      if (typeof d?.erkennerStatus === 'number') {
        const nr = d.erkennerStatus;
        const schreibe = (inhalt: Record<string, unknown>) => document.documentElement?.setAttribute('data-veil-erkenner', JSON.stringify({ nr, ...inhalt }));
        const frage: NachrichtErkennerStatus = { ziel: 'erkenner', typ: 'status' };
        browser.runtime.sendMessage(frage).then(
          (antwort) => schreibe({ antwort }),
          (fehler) => schreibe({ fehler: String(fehler) }),
        );
      }
      const roh = d?.einstellungen;
      if (!roh || typeof roh !== 'object') return;
      aendereEinstellungen(roh as Partial<Einstellungen>).catch(() => {});
    } catch {
      // ungueltiges Ereignis ignorieren
    }
  }

  // ---------- Start ----------

  // Ein fremdes Attribut "aus" (oder Strict) am html stammt von einem frueheren Content-Script dieser Erweiterung (Update, Neu-Einspritzen
  // in einen offenen Tab): sofort und synchron entfernen, sonst bliebe die Seite bis zum Laden der Einstellungen ungeschuetzt.
  try {
    const altWurzel = document.documentElement;
    if (altWurzel) {
      if (altWurzel.getAttribute(ATTR_SEITE) === 'aus') altWurzel.removeAttribute(ATTR_SEITE);
      altWurzel.removeAttribute(ATTR_STRICT);
    }
  } catch {
    // Dokument nicht lesbar: nichts zu tun
  }

  hoereAb(document);
  // Rollen: eine beobachtete Leinwand, die ausserhalb stand und jetzt sichtbar ist, wird noch in diesem Bild beprobt (leinwand-waechter.ts).
  const beiScroll = (): void => leinwandWaechter.sichtWechsel();
  document.addEventListener('scroll', beiScroll, { capture: true, passive: true });
  if (TESTHAKEN && testhakenAktiv()) document.addEventListener('veil-test', beiTestEreignis);
  window.addEventListener('load', beiLoad, { once: true });
  planeStartphasenEnde(STARTPHASE_MAX_MS);
  beobachter.start(); // sofort sammeln, auswerten erst nach dem Laden der Einstellungen
  setzeZonenAnpassung((e) => steigerung.zonenFuer(e));
  setzePresetAnpassung((e) => presetWahlFuerPackKurz(e, packKurz));
  setzeZensiertMelder((el) => {
    // Session 11: Ledger zaehlt nur neue Inhalte (Neubewertung desselben Inhalts zaehlt nicht, wie bei der Steigerung).
    if (steigerung.zensiert(el)) melde({ art: 'zensiert' });
  });
  // Entscheidung 193: verdeckte Vorschau- und Anzeigen-Videos auf Erwachsenenseiten der Liste geben keinen Ton. Nie ein Video im Player.
  const tonDeckel = new TonDeckel(
    () => aktiv && erwachsenStatus().liste !== null,
    (v) => istVorschauVideo(v),
  );
  setzeUrteilMelder((el, z) => {
    freilegen.beiUrteil(el, z);
    tonDeckel.beiUrteil(el, z);
  });
  const steigerungGeladen = steigerung.start();
  if (document.readyState === 'complete') beiLoad();
  status.plane();

  let ausEinstellungGehoert = false;
  const abmelden = beiEinstellungsAenderung((neu) => {
    ausEinstellungGehoert = true;
    wendeEinstellungenAn(neu);
  });
  // Eingebettete Frames fragen den Hintergrund nach der Adresse des Tabs, aber nur, wenn es eigene Ausnahmen gibt (sonst ist die Antwort
  // ohne Folgen). Der Start wartet hoechstens TAB_FRIST_MS darauf; spaetere Wechsel melden die Frames ueber inhalt/tab.
  let packGehoert = false;
  const packLaden = ladePackKurz().catch(() => null);
  void browser.storage.local.get(GESICHTER_STAND_SCHLUESSEL).then((r) => {
    if (gesichterStand === 0) gesichterStand = standZeit(r[GESICHTER_STAND_SCHLUESSEL]);
  }).catch(() => undefined);
  const packHoerer = (aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void => {
    if (bereich === 'local' && PACK_SPEICHER_SCHLUESSEL in aenderungen) packGehoert = true;
    beiPackAenderung(aenderungen, bereich);
  };
  browser.storage.onChanged.addListener(packHoerer);
  Promise.all([ladeEinstellungen().catch(() => vervollstaendige(undefined)), packLaden, steigerungGeladen]).then(async ([e, pack]) => {
    if (!packGehoert) packKurz = pack;
    if (!ausEinstellungGehoert && istRahmen && e.ausnahmen.length > 0) {
      tabGefragt = true;
      const frist = new Promise<undefined>((fertig) => setTimeout(() => fertig(undefined), TAB_FRIST_MS));
      const t = await Promise.race([frageTabAdresse(), frist]);
      if (t) tabAdresse = t;
    }
    if (!ausEinstellungGehoert) wendeEinstellungenAn(e);
    else if (einstellungen) wendeEinstellungenAn(einstellungen); // das Pack ist inzwischen da
  });

  ctx.onInvalidated(() => {
    abgebaut = true;
    aktiv = false;
    abmelden();
    browser.storage.onChanged.removeListener(packHoerer);
    setzeZonenAnpassung(null);
    setzePresetAnpassung(null);
    setzeZensiertMelder(null);
    setzeUrteilMelder(null);
    tonDeckel.alleFrei();
    freilegen.raeumeAuf();
    try {
      steigerung.stopp();
    } catch {
      // Abbau geht weiter, auch wenn der Melder nicht sauber stoppt.
    }
    adressen.stopp();
    if (inhaltHoererAn) browser.runtime.onMessage.removeListener(beiInhaltNachricht);
    inhaltHoererAn = false;
    document.removeEventListener('visibilitychange', beiSichtbarkeit);
    beobachter.stopp();
    klassen.stopp();
    video.abbauen();
    zonen.alleBeenden();
    sichtBeobachter?.disconnect();
    for (const t of timer) clearTimeout(t);
    timer.clear();
    kleinWaechter.stoppe();
    leinwandWaechter.stoppe();
    // Kein Lock: die Seite zeigt sich ohne Schleier. Originale zurueck, Urteils-Attribute weg, Strict-Verhuellung weg. Eine uebrig
    // gebliebene Schleier-CSS (Chrome entfernt sie beim Abbau nicht immer sofort) neutralisiert data-veil-seite="aus".
    try {
      for (const el of verfolgt) {
        const z = zustaende.get(el);
        if (z) vergiss(el, z, true);
      }
      verfolgt.clear();
      wartend.clear();
      const wurzel = document.documentElement;
      if (wurzel) {
        wurzel.setAttribute(ATTR_SEITE, 'aus');
        wurzel.removeAttribute(ATTR_STRICT);
      }
    } catch {
      // Dokument schon weg: nichts mehr zu tun
    }
    hoereAuf(document);
    document.removeEventListener('scroll', beiScroll, true);
    for (const ref of wurzelnMitHoerer) {
      const w = ref.deref();
      if (w) hoereAuf(w);
    }
    if (TESTHAKEN) document.removeEventListener('veil-test', beiTestEreignis);
    vorschau.raeumeAuf();
    anzeigenRahmen.abbau();
    window.removeEventListener('load', beiLoad);
    entferneWurzelStile();
    status.raeumeAuf();
  });
}
