// Einstellungsseite, Grundeinstellungen (Session 11, Auftrag S, Entscheidung 133; E9d): Zustand und Pause im einen klebenden Kopf, Stimmung, Zonen, Stil, "Hide pages until checked",
// Eye bar und Videos. Dieselben Einstellungen wie im Popup, derselbe Speicher (src/einstellungen.ts); beide Seiten zeigen nach einer Aenderung denselben Stand.
// Texte nur per textContent.
import { STANDARD, beiEinstellungsAenderung, ladeEinstellungen, waehleCustom, waehlePreset, type Einstellungen, type VideoModus } from '../../src/einstellungen';
import {
  EYE_BAR_TEXT,
  EYE_BAR_TITEL,
  HINWEIS_FACE_EIN,
  HINWEIS_KEIN_GESICHT,
  HINWEIS_KEINE_WOERTER,
  HINWEIS_WORT_OHNE_PACK,
  NAME_STRICT,
  NAME_VIDEO,
  VIDEO_WAHL_GANZ,
  VIDEO_WAHL_ZONEN,
  stimmungsWort,
} from '../../src/oberflaeche/gemeinsam';
import { baueAuswahl } from '../../src/oberflaeche/bausteine/bausteine';
import { baueZeichen, baueZustand } from '../../src/oberflaeche/bausteine/rose';
import { haengeSchalter } from './schalter-ort';
import { TEXT as EINSTIEG_TEXT } from '../../src/einstieg/texte';
import { PAUSE_KNOPF_AUS, PAUSE_KNOPF_AN, ZUSTAND_AN, ZUSTAND_PAUSE } from './uebersicht-texte';
import { waehleStilHinweise, waehleZonenHinweis } from '../../src/oberflaeche/hinweise';
import { beobachteGesichter, type GesichterStand } from '../../src/oberflaeche/gesichter-status';
import { baueKarten } from '../../src/oberflaeche/presets-ansicht';
import { baueBaukasten } from '../../src/oberflaeche/baukasten-ansicht';
import { faceSchreibteil, flaecheSchreibteil, woerterSchreibteil } from '../../src/oberflaeche/baukasten';
import { beendeSchau, starteSchau, zeigeVorschau } from './vorschau-platz';
import { presetSatz, zonenHinweisTeile } from '../../src/oberflaeche/preset-texte';
import { presetDef, waehlbar, wahlBleibt } from '../../src/preset-def';
import { CUSTOM_STANDARD, pruefeCustom, type PresetDef } from '../../src/presets';
import { ladeThemen } from '../../src/pack/woerter';
import { speichere } from './grund-speichern';
import { haengeStufenwahl } from './bedienung-stufen';
import { horcheAufVerworfen, zeichneZonenBedienung, zonenVerworfenSichtbar, zonenwahlHandle } from './bedienung-zonen';
import { STIMMUNG_STUFEN, STIMMUNG_TEXTE } from './bedienung-texte';
import { videoAusWahl } from './grund-regeln';
import { PACK_SPEICHER_SCHLUESSEL, istFreigeschaltet, ladePackKurz, kurzAusRoh, type PackKurz } from '../../src/pack/vertrag';

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
}

const statusZeile = el<HTMLParagraphElement>('status');
// E9d: EIN Pause-Knopf im klebenden Kopf (die zweite kleine Leiste mit #pause-leiste entfaellt) und der Zustand daneben (baueZustand).
const pauseKnopf = el<HTMLButtonElement>('pause');
const zustand = baueZustand({ stand: 'an', text: ZUSTAND_AN });
el('zustand-ort').replaceChildren(zustand.wurzel);
const stimmungWert = el<HTMLOutputElement>('stimmung-wert');
// Satzanfang gross wie in der Vorlage, sonst unveraenderte Hinweise der heutigen Schalter.
const gross = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
// Die drei Bedienelemente des Grundstands: zwei Schalter (haengeSchalter, der Knopf traegt die Kennung des alten Kontrollkaestchens) und die Auswahl der Videos.
// Der Schreibweg bleibt derselbe: jede Aenderung geht ueber `aendere` auf den frisch geladenen Stand.
const strict = haengeSchalter('strict', {
  titel: NAME_STRICT,
  hinweis: gross(EINSTIEG_TEXT.strictText), // ein Satz fuer Interview, Popup und Seite (A88), hier nur mit grossem Anfang
  beiAenderung: (an) => void aendere(() => ({ strict: an })),
});
// Eye bar (E4c): ein eigener Schalter unter dem Stilraster, kein Stil. Er aendert nur sich selbst; Stil und Zonen-Schalter bleiben, wie sie sind.
const augenbalkenSchalter = haengeSchalter('augenbalken', {
  titel: EYE_BAR_TITEL,
  hinweis: gross(EYE_BAR_TEXT),
  beiAenderung: (an) => void aendere(() => ({ augenbalken: an })),
});
// Videos (E9d): die Auswahl ersetzt den Schalter "Only the naughty bits in videos"; gespeichert wird wie heute `video: 'zonen' | 'ganz'`.
export const VIDEO_HINWEIS = 'Only the spots covers just the naughty bits, in your Look (a bit more battery). The whole video covers all of it.';
const videoWahl = baueAuswahl({
  titel: NAME_VIDEO,
  hinweis: VIDEO_HINWEIS,
  optionen: [
    { wert: 'zonen', text: VIDEO_WAHL_ZONEN },
    { wert: 'ganz', text: VIDEO_WAHL_GANZ },
  ],
  wert: 'zonen',
  beiAenderung: (wert) => {
    // Sichere Seite wie beim alten Schalter: die Regel steht in grund-regeln.ts (alles, was nicht genau `zonen` ist, deckt das ganze Video).
    const video: VideoModus = videoAusWahl(wert);
    void aendere(() => ({ video }));
  },
});
videoWahl.auswahl.id = 'video-zonen';
el('video-zeile').replaceChildren(videoWahl.element);
const stilHinweis = el<HTMLParagraphElement>('stil-hinweis');
const packHinweisZeile = el<HTMLParagraphElement>('preset-pack-hinweis');
const zonenHinweisZeile = el<HTMLParagraphElement>('zonen-hinweis');
const faceHinweisZeile = el<HTMLParagraphElement>('preset-face-hinweis');
const keinGesichtZeile = el<HTMLParagraphElement>('preset-kein-gesicht');
const wortOhnePackZeile = el<HTMLParagraphElement>('wort-ohne-pack');
const wortBereich = el<HTMLDivElement>('wort-themen');
const wortChips = el<HTMLUListElement>('wort-chips');
const wortHinweis = el<HTMLParagraphElement>('wort-hinweis');
const karten = baueKarten(el<HTMLDivElement>('preset-karten'), {
  name: 'preset',
  praefix: 'preset',
  labelId: 'stil-titel',
  // Wechsel auf ein Preset mit Mias Gesicht schaltet Face ein (waehlePreset); dann steht ein kurzer Hinweis da, bis ein anderes Preset gewaehlt wird.
  mitCustom: true,
  demo: true,
  beiTipp: () => beendeSchau(),
  // Die Wahl einer freien Karte beendet die Schau (B8 d). Gesperrte Karten sind nicht waehlbar: ihr eigenes Bedienelement startet die Schau, gespeichert wird nichts.
  beiSchau: (preset, ausloeser) => {
    if (aktuell) starteSchau({ teil: waehlePreset(aktuell, preset).teil, art: 'karte' }, ausloeser);
  },
  // Die Karte Custom ohne Pack: ihr Schau-Knopf zeigt die gespeicherte Mischung (die Schau rechnet mit allem frei, schreibt nichts und sendet nichts).
  beiCustomSchau: (ausloeser) => {
    if (aktuell) starteSchau({ teil: waehleCustom(aktuell, aktuell.custom).teil, art: 'karte' }, ausloeser);
  },
  // Custom waehlen: der gespeicherte Stil wird Custom mit der vorhandenen Mischung (Mias Gesicht schaltet Face ein wie bei den Mia-Presets, C10). Ohne Pack schreibt es nichts
  // (Schutz gegen einen Klick trotz `disabled`, Demo S4).
  beiCustom: () => {
    beendeSchau();
    let faceEin = false;
    void aendere((alt) => {
      if (!waehlbar('custom', pack)) return null;
      const r = waehleCustom(alt, alt.custom);
      faceEin = r.faceEingeschaltet;
      return r.teil;
    }).then((gespeichert) => {
      faceHinweisAn = gespeichert && faceEin;
      if (aktuell) zeichnePreset(aktuell);
    });
  },
  beiWahl: (preset) => {
    beendeSchau();
    let faceEin = false;
    void aendere((alt) => {
      // Schutz gegen einen Klick trotz `disabled` (Demo K1): eine Karte, die nicht waehlbar ist, schreibt nichts (die drei freien Karten gehen immer).
      if (!waehlbar(preset, pack)) return null;
      const r = waehlePreset(alt, preset);
      faceEin = r.faceEingeschaltet;
      return r.teil;
    }).then((gespeichert) => {
      // Der Hinweis erst nach erfolgreichem Speichern: scheitert es, springt alles zurueck und es steht nichts da
      faceHinweisAn = gespeichert && faceEin;
      if (aktuell) zeichnePreset(aktuell);
    });
  },
});

let pack: PackKurz | null = null;
let aktuell: Einstellungen | null = null;

// Die Schau rechnet wie mit Pack: alles frei.
const ALLES_FREI = { mia: true, sticker: true, packDa: true };
// Was das Pack jetzt freischaltet und ob irgendeins da ist (die Schreibfunktionen des Baukastens speichern keinen gesperrten Baustein und ohne Pack nichts).
const packFrei = (): { mia: boolean; sticker: boolean; packDa: boolean } => ({ mia: istFreigeschaltet(pack, 'stil:mia-patch'), sticker: istFreigeschaltet(pack, 'zensur:sticker'), packDa: pack !== null });
// Die drei Zeilen des Baukastens unter der Karte Custom (E6b). Jede Wahl beendet die Schau und schreibt in einem Zug (die Rechnung steht in src/oberflaeche/baukasten.ts).
const baukasten = baueBaukasten({
  beiFace: (wahl) => {
    beendeSchau();
    let faceEin = false;
    void aendere((alt) => {
      const teil = faceSchreibteil(alt, wahl, packFrei());
      faceEin = teil !== null && wahl === 'mia' && !alt.zonen.face.an; // Hinweis nur, wenn wirklich geschrieben wird
      return teil as Partial<Einstellungen> | null; // ohne Pack (oder gesperrter Baustein) null: es wird nichts geschrieben
    }).then((gespeichert) => {
      faceHinweisAn = gespeichert && faceEin;
      if (aktuell) zeichnePreset(aktuell);
    });
  },
  beiFlaeche: (wahl) => {
    beendeSchau();
    void aendere((alt) => flaecheSchreibteil(alt, wahl, packFrei()));
  },
  beiWoerter: (an) => {
    beendeSchau();
    void aendere((alt) => woerterSchreibteil(alt, an, packFrei()));
  },
  beiSchau: (zeile, wert, ausloeser) => {
    if (!aktuell) return;
    // die Schau rechnet den Baustein, wie er mit Pack gewaehlt waere: alles frei
    const teil = zeile === 'face' ? faceSchreibteil(aktuell, wert, ALLES_FREI) : flaecheSchreibteil(aktuell, wert, ALLES_FREI);
    if (teil) starteSchau({ teil, art: 'baustein' }, ausloeser);
  },
});
karten.customOrt?.append(baukasten.element);

// ---------- Anzeige ----------

// Fund 6: ein Wort statt der rohen Schwelle, auch als aria-valuetext (die Zahl bleibt im Wert des Reglers).
// Phase 9, Fund 28: bei Mias Standard steht "(my default)" dabei, damit der linke Rand der Skala nicht wie "ganz aufgedreht" wirkt. E4d2: nur bei genau dem
// Standardwert, ein gespeicherter Zwischenwert wie 0.1049 ist nicht Mias Standard (die Anzeige sagt nie mehr, als gespeichert ist).
function zeigeStimmung(schwelle: number): void {
  const wort = stimmungsWort(schwelle) + (Math.abs(schwelle - STANDARD.schwelle) < 1e-9 ? ' (my default)' : '');
  stimmungWert.textContent = wort;
  stimmungWahl.handle?.regler.setAttribute('aria-valuetext', STIMMUNG_TEXTE.exakt.formatiere(schwelle) + ', ' + wort);
}

// F3: Stimmung als Stufen mit Namen, der Regler steht im Aufklapper "Exact value"; das Wort im Kopf der Seite bleibt.
const stimmungWahl = haengeStufenwahl(el('stimmung-ort'), 'stimmung-wahl', {
  titel: STIMMUNG_TEXTE.titel,
  beschriftetDurch: 'stimmung-titel', // W8: die Ueberschrift "Mia’s mood" steht schon darueber
  erklaerung: STIMMUNG_TEXTE.erklaerung,
  liste: STIMMUNG_STUFEN,
  exakt: STIMMUNG_TEXTE.exakt,
  hinweisFuer: () => STIMMUNG_TEXTE.hinweis,
  lies: (e) => e.schwelle,
  schreibe: (_alt, wert) => ({ schwelle: wert }),
  nachAnzeige: (w) => zeigeStimmung(w),
});

function statusText(e: Einstellungen): string {
  return e.pause ? 'Paused on every page. I’ll be here when you want me back.' : 'On watch. I’ll keep the pages quiet for you.';
}

// Preset-Wahl: die Presets mit meinem Gesicht sind ohne Pack gesperrt (Hinweis auf das Pack), mit Pack waehlbar. Angezeigt wird das Preset,
// das wirklich gilt. Darunter der Satz zum Preset, der Pack-Hinweis und die Wort-Themen (nur wenn das Preset Woerter nutzt).
let themen: { id: string; titel: string }[] = [];
let faceHinweisAn = false;
// Stand der Gesichtssuche in den Patch-Bildern (null: unbekannt oder noch nicht fertig).
let gesichter: GesichterStand | null = null;
let beobachtung: (() => void) | null = null;
function beobachteNeu(): void {
  beobachtung?.();
  beobachtung = beobachteGesichter((s) => {
    gesichter = s;
    if (aktuell) zeichnePreset(aktuell);
  });
}


function zeichnePreset(e: Einstellungen): void {
  const frei = istFreigeschaltet(pack, 'stil:mia-patch');
  const mitSticker = istFreigeschaltet(pack, 'zensur:sticker');
  const def = presetDef(e, pack).gilt;
  const gilt = def.id;
  karten.aktualisiere(e.preset, frei, mitSticker, e.custom, pack !== null);
  baukasten.zeichne({ stand: e, frei: packFrei(), gilt: def.mischung ?? pruefeCustom(e.custom) ?? CUSTOM_STANDARD });
  // Platz der festen Vorschau (E4d1): derselbe Stil, der wirklich gilt, nur gelesen.
  zeigeVorschau({ einstellungen: e, pack, gesichter });
  stilHinweis.textContent = presetSatz(gilt, frei, gesichter?.fertig ? gesichter.mit : null);
  // E4t W5: ein gewoehnlicher Hinweis je Element (reine Funktion waehleStilHinweise), dazu nie verdraengt der Satz "Face aus, dann gilt mein Gesicht nicht".
  const sh = waehleStilHinweise({
    gilt: def,
    frei,
    mitSticker,
    pack,
    faceAn: e.zonen.face.an,
    faceGeradeEingeschaltet: faceHinweisAn,
    gesichter: gesichter,
    woerterOhneThemen: def.woerter && themen.length === 0,
    wahlBleibt: wahlBleibt(e, pack),
  });
  const art = sh.gewoehnlich?.art ?? null;
  const ft = sh.nie || (art === 'face-ein' ? HINWEIS_FACE_EIN : '');
  faceHinweisZeile.hidden = ft === '';
  faceHinweisZeile.textContent = ft;
  keinGesichtZeile.hidden = art !== 'kein-gesicht';
  keinGesichtZeile.textContent = art === 'kein-gesicht' ? HINWEIS_KEIN_GESICHT : '';
  // R6: der Satz "You keep this style ..." steht genau einmal, unter der angehakten Karte (`karten.bleibtSatz`, nur mit `demo`); hier nur, wenn die Karten ihn nicht zeigen.
  const packText0 = art === 'pack' ? sh.gewoehnlich!.text : '';
  const packText = karten.bleibtSatz && !karten.bleibtSatz.hidden && packText0 === karten.bleibtSatz.textContent ? '' : packText0;
  packHinweisZeile.textContent = packText;
  packHinweisZeile.hidden = packText === '';
  zeichneZonenHinweis();
  zeichneWoerter(e, def, art === 'wort-ohne-pack');
}

// Absatz unter der Zonenwahl: der Hinweis zu Mias Gesicht sagt, dass etwas NICHT dazukommt, und weicht nie; der zu Censor bars weicht dem Hinweis zu einer verworfenen Handlung.
function zeichneZonenHinweis(): void {
  if (!aktuell) return;
  const t = zonenHinweisTeile(presetDef(aktuell, pack).gilt.id);
  const wahl = waehleZonenHinweis({ verworfen: zonenVerworfenSichtbar(), wahlKeine: false, zensurbalken: t.gewoehnlich !== '' });
  const zh = t.nie || (wahl === 'zensurbalken' ? t.gewoehnlich : '');
  zonenHinweisZeile.hidden = zh === '';
  zonenHinweisZeile.textContent = zh;
}
horcheAufVerworfen(zeichneZonenHinweis);


// Wort-Themen als Chips: nur mit einem Preset mit Woertern und einem Pack mit Wort-Themen. null in den Einstellungen heisst alle Themen.
function zeichneWoerter(e: Einstellungen, def: PresetDef, ohnePackHinweis: boolean): void {
  const zeigen = def.woerter && themen.length > 0;
  // Ohne Pack (oder ohne Wort-Themen) schreibt ein Wort-Preset immer MIA: die Zeile sagt es, wo sonst die Chips stuenden
  wortOhnePackZeile.hidden = !ohnePackHinweis;
  wortOhnePackZeile.textContent = ohnePackHinweis ? HINWEIS_WORT_OHNE_PACK : '';
  wortBereich.hidden = !zeigen;
  if (!zeigen) return;
  const an = (id: string): boolean => e.woerterThemen === null || e.woerterThemen.includes(id);
  if (wortChips.children.length !== themen.length) {
    wortChips.replaceChildren(
      ...themen.map((t) => {
        const li = document.createElement('li');
        li.className = 'wort-chip';
        const label = document.createElement('label');
        const feld = document.createElement('input');
        feld.type = 'checkbox';
        feld.dataset.thema = t.id;
        const text = document.createElement('span');
        text.textContent = t.titel;
        label.append(feld, text);
        li.append(label);
        return li;
      }),
    );
  }
  for (const feld of wortChips.querySelectorAll<HTMLInputElement>('input[data-thema]')) feld.checked = an(feld.dataset.thema!);
  wortHinweis.textContent = themen.every((t) => !an(t.id)) ? HINWEIS_KEINE_WOERTER : '';
}

wortChips.addEventListener('change', () => {
  const gewaehlt = [...wortChips.querySelectorAll<HTMLInputElement>('input[data-thema]')].filter((f) => f.checked).map((f) => f.dataset.thema!);
  // alle Themen gewaehlt: null (alle Themen des Packs, auch spaeter dazukommende)
  const woerterThemen = gewaehlt.length === themen.length ? null : gewaehlt;
  void aendere(() => ({ woerterThemen }));
});

// Themen aus der Pack-Ablage lesen (nach jedem Wechsel des Packs neu).
async function ladeWortThemen(): Promise<void> {
  themen = await ladeThemen().catch(() => []);
  wortChips.replaceChildren();
  beobachteNeu();
  if (aktuell) zeichne(aktuell);
}

// `erzwingen`: auch Regler mit Fokus auf den gespeicherten Stand setzen (nach einem gescheiterten Speichern, Fund 26).
function zeichne(e: Einstellungen, erzwingen = false): void {
  aktuell = e;
  // Nur bei geaendertem Text setzen, sonst sagt der Screenreader (aria-live) bei jedem Klick den Status neu an.
  const status = statusText(e);
  if (statusZeile.textContent !== status) statusZeile.textContent = status;
  // Zustand im Kopf und der eine Knopf (voll gefuellt, aria-pressed); der Text des Knopfs bleibt "Pause Mia" oder "Let Mia back in".
  // Der Zustand ist ein Ansagefeld (role=status): nur bei einem Wechsel setzen, sonst sagt das Lesegeraet ihn bei jeder Aenderung neu an.
  const zustandNeu = e.pause ? 'pause' : 'an';
  if (zustand.wurzel.dataset.stand !== zustandNeu) zustand.setze(zustandNeu, e.pause ? ZUSTAND_PAUSE : ZUSTAND_AN);
  const knopfText = document.createElement('span');
  knopfText.className = 'v-knopf-text';
  knopfText.textContent = e.pause ? PAUSE_KNOPF_AN : PAUSE_KNOPF_AUS;
  pauseKnopf.replaceChildren(baueZeichen(e.pause ? 'spiel' : 'pause', true), knopfText);
  pauseKnopf.setAttribute('aria-pressed', String(e.pause));

  stimmungWahl.zeichne(e, erzwingen);
  zeigeStimmung(e.schwelle);

  zeichnePreset(e);
  videoWahl.setze(videoAusWahl(e.video));
  augenbalkenSchalter.setze(e.augenbalken);
  strict.setze(e.strict);

  // F1 und F2: Zonenwahl und Kleidungsfrage lesen denselben gespeicherten Stand; nach jedem Zeichnen werden beide neu gezeichnet.
  zeichneZonenBedienung(e, el('zonen-ort'), el('kleidung-ort'), zeichne);
  zonenwahlHandle()?.gruppe.setAttribute('aria-describedby', 'zonen-hinweis');
}

// ---------- Aenderungen schreiben (immer auf den frisch geladenen Stand aufsetzen) ----------

// Fund 26: scheitert das Speichern, steht der Fehlersatz in der Leiste und alles springt auf den gespeicherten Stand zurueck.
async function aendere(teil: (alt: Einstellungen) => Partial<Einstellungen> | null): Promise<boolean> {
  // Bei Erfolg normal zeichnen (ein Regler mit Fokus laesst sich bei schneller Tastenfolge nicht zurueckstellen), beim Scheitern erzwungen.
  const neu = await speichere(teil, (e) => zeichne(e, true), false);
  if (neu) zeichne(neu);
  return !!neu;
}

// Pause wie im Popup: der Hintergrund schaltet (Zeitstempel fuer die Steigerung), die Seite zeichnet ueber den Speicher-Hoerer.
function pausiere(): void {
  // Absolut senden: der Ersatzweg setzt denselben Zielwert und schaltet nie doppelt um.
  const an = !(aktuell?.pause ?? false);
  void browser.runtime.sendMessage({ ziel: 'hintergrund', typ: 'pause', an }).catch(() => aendere(() => ({ pause: an })));
}
pauseKnopf.addEventListener('click', pausiere);

// ---------- Start ----------

// Fund 4 und 6, E9d: der eine klebende Kopf (auch mit Fehlersatz oder auf zwei Zeilen) verdeckt nichts, was angesprungen oder fokussiert wird. Gemessen werden zwei CSS-Eigenschaften
// an der Wurzel: `--kopf-hoehe` (Hoehe des klebenden Kopfbands #leiste in Pixeln; Reiterzeile und Vorschau kleben darunter) und `--polster-oben` (Kopf plus die klebende Reiterzeile
// unter 700 px plus 8 Pixel). Das Seiten-CSS nimmt `--polster-oben` als `scroll-margin-top` der Elemente (nicht als `scroll-padding-top`: Firefox gilt ein Element, das noch im Fenster liegt,
// sonst als sichtbar und scrollt nicht, auch wenn der Kopf darauf liegt). reiter.ts liest `--polster-oben` ebenfalls.
const kopfBand = document.getElementById('leiste');
if (kopfBand && typeof ResizeObserver !== 'undefined') {
  const reiterLeiste = document.getElementById('sprung');
  const setzePolster = (): void => {
    // Unter 700 px klebt nur die Zeile mit Zustand und Pause: das Kopfband hat dort einen negativen `top` (die Markenzeile rollt weg). Gezaehlt wird,
    // was nach dem Rollen stehen bleibt: Hoehe plus dieser Versatz.
    const oben = parseFloat(getComputedStyle(kopfBand).top);
    const kopf = Math.ceil(kopfBand.getBoundingClientRect().height + (Number.isFinite(oben) && oben < 0 ? oben : 0));
    const reiterKlebt = !!reiterLeiste && getComputedStyle(reiterLeiste).position === 'sticky' && matchMedia('(max-width: 699.98px)').matches;
    const reiterHoehe = reiterKlebt ? Math.ceil(reiterLeiste.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--kopf-hoehe', `${kopf}px`);
    document.documentElement.style.setProperty('--polster-oben', `${kopf + reiterHoehe + 8}px`);
  };
  const polsterBeobachter = new ResizeObserver(setzePolster);
  polsterBeobachter.observe(kopfBand);
  if (reiterLeiste) polsterBeobachter.observe(reiterLeiste);
  setzePolster();
}

// Fokus und klebende Leisten. Zwei Lagen holt der Browser nicht von selbst herein:
// 1. Unter 700 px rollt die Markenzeile des Kopfs weg (negativer `top` des Kopfbands). Bekommt dort etwas den Fokus (Hilfe), waehrend die Seite weiter unten steht, laege der Fokus
//    ausserhalb des Bildes: ein klebendes Element holt der Browser nicht herein. Die Seite rollt dann an den Anfang, wie bei einem Kopf, der nicht klebt.
// 2. Ein Ziel, das mit der Tab-Taste den Fokus bekommt und noch im Fenster, aber teils unter dem klebenden Kopf oder der klebenden Reiterzeile liegt: Firefox haelt es fuer sichtbar und
//    rollt nicht (`scroll-margin-top` wirkt nur, wenn gerollt wird). Die Seite rollt dann so weit, dass es mit dem Polster unter den Leisten steht. Das gilt nur fuer Schritte mit der
//    Tab-Taste: setzt die Seite den Fokus selbst (`focus({ preventScroll: true })`, etwa auf den Titel der Pack-Karte), rollt hier nichts.
// Geprueft wird sofort und noch einmal nach dem eigenen Rollen des Browsers (Firefox rollt erst nach den Fokus-Ereignissen und zentriert das Ziel), ausgeloest vom Fokuswechsel
// und vom Loslassen der Tab-Taste. Fenster (dialog) liegen ueber der Seite und zaehlen nicht.
const TAB_FRIST_MS = 400; // so lange nach dem Druck der Tab-Taste gilt ein Fokuswechsel als Schritt der Tastatur
let tabGedrueckt = Number.NEGATIVE_INFINITY;
const holeFokusHerein = (): void => {
  const ziel = document.activeElement;
  if (!kopfBand || !(ziel instanceof HTMLElement) || ziel === document.body || ziel.closest('dialog')) return;
  const r = ziel.getBoundingClientRect();
  if (kopfBand.contains(ziel)) {
    // Schwelle ein Pixel: die Zeile mit Zustand und Pause klebt genau an der Fensterkante, ein Bruchteil eines Pixels dort ist kein Grund zu rollen.
    if (r.top < -1) window.scrollTo(0, 0);
    return;
  }
  const reiterLeiste = document.getElementById('sprung');
  if (reiterLeiste?.contains(ziel) || performance.now() - tabGedrueckt > TAB_FRIST_MS) return;
  // Ab 1200 px rollt die Vorschau-Spalte selbst (reiter.css): ein Ziel darin holt der Browser in der Spalte herein, die Seite bleibt stehen
  const spalte = ziel.closest('.vorschau-spalte');
  if (spalte && getComputedStyle(spalte).overflowY !== 'visible') return;
  const reiterKlebt = !!reiterLeiste && getComputedStyle(reiterLeiste).position === 'sticky' && matchMedia('(max-width: 699.98px)').matches;
  const unten = Math.max(kopfBand.getBoundingClientRect().bottom, reiterKlebt ? reiterLeiste.getBoundingClientRect().bottom : 0);
  if (r.top >= unten - 0.5) return;
  const polster = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--polster-oben'));
  window.scrollBy(0, r.top - (Number.isFinite(polster) ? polster : unten + 8));
};
const pruefeFokusLage = (): void => {
  holeFokusHerein();
  requestAnimationFrame(holeFokusHerein);
  setTimeout(holeFokusHerein, 0);
};
document.addEventListener('focusin', pruefeFokusLage);
// Capture-Phase: auch wenn ein Teil der Seite die Taste selbst behandelt, zaehlt der Druck
document.addEventListener('keydown', (ereignis) => {
  if (ereignis.key === 'Tab') tabGedrueckt = performance.now();
}, true);
document.addEventListener('keyup', (ereignis) => {
  if (ereignis.key === 'Tab') pruefeFokusLage();
}, true);

const abmelden = beiEinstellungsAenderung(zeichne);
const horcher = (aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void => {
  if (bereich !== 'local' || !(PACK_SPEICHER_SCHLUESSEL in aenderungen)) return;
  pack = kurzAusRoh(aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue);
  void ladeWortThemen();
  if (aktuell) zeichne(aktuell);
};
browser.storage.onChanged.addListener(horcher);
window.addEventListener(
  'pagehide',
  () => {
    abmelden();
    browser.storage.onChanged.removeListener(horcher);
  },
  { once: true },
);

void (async () => {
  pack = await ladePackKurz().catch(() => null);
  themen = await ladeThemen().catch(() => []);
  beobachteNeu();
  zeichne(await ladeEinstellungen());
})();
