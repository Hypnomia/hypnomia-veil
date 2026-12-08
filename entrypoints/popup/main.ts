// Popup: Statuszeile, Pause, Schwelle ("Mia's mood"), Stil, Strict, Zonen und Ausnahme fuer den aktuellen Host.
// Alle Einstellungen laufen ueber src/einstellungen.ts (storage.local); der Schleier reagiert ueber storage.onChanged.
import './design'; // zuerst: setzt die Lage (data-handy), bevor etwas gezeichnet wird
import '../../src/oberflaeche/design/presets-rose.css';
import { fensterNachVorn } from '../../src/fenster';
import { passtAusnahme } from '../../scripts/ausnahmen-muster.mjs';
import {
  BEDECKBARE_ZONEN,
  SCHWELLE_MAX,
  SCHWELLE_MIN,
  ZONEN,
  aendereEinstellungen,
  beiEinstellungsAenderung,
  ladeEinstellungen,
  STANDARD,
  STUFEN_WAHL,
  type Einstellungen,
  type VideoModus,
  type StufeWahl,
  type Zone,
} from '../../src/einstellungen';
import { naechsterWechselMs } from '../../src/kontrolle/streng';
import { STEIGERUNG_SCHLUESSEL, anzeigeStufe, vervollstaendigeStand, type SteigerungStand } from '../../src/steigerung';
import { STUFEN_TEXT, formatiereRest, hatErwachsenFunktionen, posePopup, waehleSatz } from '../../src/oberflaeche/erwachsen';
import { zeigeChibi } from '../../src/oberflaeche/chibi-platz';
import * as T from './texte';
import {
  FEHLER_SPEICHERN,
  NAME_ERSATZ,
  NAME_ERWACHSEN,
  NAME_GRIFF,
  NAME_HITZE,
  NAME_STIL,
  NAME_STIMMUNG,
  NAME_STRENG,
  NAME_STRICT,
  NAME_WO,
  NAME_ZONEN,
  STUFE_TEXT,
  VIDEO_WAHL_GANZ,
  VIDEO_WAHL_ZONEN,
  ZONEN_NAMEN,
  stimmungsWort,
} from '../../src/oberflaeche/gemeinsam';
import { STIMMUNG_HINWEIS } from '../../src/oberflaeche/bedienung-texte';
import { TEXT as EINSTIEG_TEXT } from '../../src/einstieg/texte';
import { abdeckungStand, griffVollSatz, popupStufe } from '../../src/oberflaeche/abdeckung';
import { baueAuswahl, baueSchalter, type SchalterHandle } from '../../src/oberflaeche/bausteine/bausteine';
import { markiereRadios, radioTastatur } from '../../src/oberflaeche/bausteine/dom';
import { baueZeichen, baueZustand } from '../../src/oberflaeche/bausteine/rose';
import { haengeSchalter } from './schalter-ort';
import { zeichnePackOrt } from './pack-ort';
import type { Texte } from '../../src/quiz/vertrag';
import { PACK_SPEICHER_SCHLUESSEL, istFreigeschaltet, ladePackKurz, type PackKurz } from '../../src/pack/vertrag';
import { presetDef, wahlBleibt } from '../../src/preset-def';
import { presetVorschau } from '../../src/oberflaeche/presets-ansicht';
import { beobachteGesichter, type GesichterStand } from '../../src/oberflaeche/gesichter-status';
import { popupStilText, zonenHinweis } from '../../src/oberflaeche/preset-texte';
// Session 11 (PHASE-6-AUFTRAEGE-SESSION-11.md): eigene Module je Auftrag, jedes zeichnet nur seinen Platz.
import './einstieg-hinweis';
import './version-hinweis';
import './ledger-kurz';
import './werbung-frage';
import { aufEigenerListe, aufStandardListe, leseSeite, musterFuerSeite, zeichneDieseSeite } from './diese-seite';
import { hilfeAdresse } from '../../src/hilfe/anker';
import { belebeRegler } from '../../src/oberflaeche/design/regler';

belebeRegler(); // Phase 8b: gemeinsamer Regler, Fuellung bis zum Wert auch in Chromium

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element ${id} fehlt`);
  return e as T;
}

const statusZeile = el<HTMLParagraphElement>('status');
const pauseKnopf = el<HTMLButtonElement>('pause');
const pauseText = el<HTMLSpanElement>('pause-text');
const stimmung = el<HTMLInputElement>('stimmung');
const stimmungWert = el<HTMLOutputElement>('stimmung-wert');
const zonenListe = el<HTMLUListElement>('zonen');
const ausnahmeKnopf = el<HTMLButtonElement>('ausnahme');
const pauseZeile = el<HTMLParagraphElement>('pause-zeile');
const pauseKuerzel = el<HTMLElement>('pause-kuerzel');
const abdeckungKurz = el<HTMLParagraphElement>('abdeckung-kurz');
const aendernKnopf = el<HTMLButtonElement>('aendern');
const gruppe = el<HTMLDivElement>('abdeckung-gruppe');
const heiss = el<HTMLDivElement>('heiss');
const heissGruppe = document.querySelector<HTMLDivElement>('#heiss .wahl')!;
const gripSatz = el<HTMLParagraphElement>('grip-satz');
const gripVoll = el<HTMLParagraphElement>('grip-voll');
const packHinweis_ = el<HTMLParagraphElement>('pack-hinweis');
const zonenHinweisZeile = el<HTMLParagraphElement>('zonen-hinweis');
const presetBild = el<HTMLSpanElement>('preset-bild');
const presetName = el<HTMLElement>('preset-name');
const presetAendern = el<HTMLButtonElement>('preset-aendern');
const videoLangsam = document.getElementById('video-langsam') as HTMLParagraphElement;

// Hinweis, wenn ein Video wegen Langsamkeit ganz verdeckt wurde (die Seite schreibt `videoLangsamUm`, hoechstens eine Minute alt).
const LANGSAM_FRIST_MS = 60_000;
function zeigeLangsam(zeit: unknown): void {
  videoLangsam.hidden = !(typeof zeit === 'number' && Date.now() - zeit < LANGSAM_FRIST_MS);
}
void browser.storage.local.get('videoLangsamUm').then((a: Record<string, unknown>) => zeigeLangsam(a.videoLangsamUm), () => undefined);
browser.storage.onChanged.addListener((aenderungen: Record<string, { newValue?: unknown }>, bereich: string) => {
  if (bereich === 'local' && 'videoLangsamUm' in aenderungen) zeigeLangsam(aenderungen.videoLangsamUm?.newValue);
});
const packLink = el<HTMLButtonElement>('pack-link');
const fehlerZeile = el<HTMLParagraphElement>('fehler');
el<HTMLSpanElement>('ende-links').textContent = T.REGLER_ENDE_LINKS;
el<HTMLSpanElement>('ende-rechts').textContent = T.REGLER_ENDE_RECHTS;

// Namen und feste Saetze: nur aus gemeinsam.ts, bedienung-texte.ts und texte.ts (Etappe 9, ein Name je Sache).
const haupt = document.querySelector<HTMLElement>('main')!;
el('stil-titel').textContent = NAME_STIL;
el('stimmung-titel').textContent = NAME_STIMMUNG;
el('stimmung-hinweis').textContent = STIMMUNG_HINWEIS;
el('zonen-titel').textContent = NAME_ZONEN;
el('zonen-unter-hinweis').textContent = T.ZONEN_UNTER_HINWEIS;
el('wo-etikett').textContent = NAME_WO;
el('erwachsen-titel').textContent = NAME_ERWACHSEN;
el('heiss-titel').textContent = NAME_HITZE;
el('grip-titel').textContent = NAME_GRIFF;
// Zeichen an den Knoepfen (Zeichen aus dem einen Satz der Bausteine, kein eigenes SVG)
el('hilfe').append(baueZeichen('info'));
el('grip-hilfe').append(baueZeichen('info'));
el('preset-aendern').setAttribute('aria-label', T.AENDERN_STIL_LABEL);
// Der Zustand ueber der Blase: "Mia is on" mit dem Zeichen auge, bei Pause "Mia is paused" mit dem Zeichen pause.
// Vor dem ersten Zeichnen zeigt der Zustand nichts (kein fester "Mia is on"); erst nach dem Lesen der Einstellungen.
const zustand = baueZustand({ stand: 'an', text: '' });
zustand.wurzel.id = 'mia-zustand';
zustand.wurzel.hidden = true;
el('mia-zustand-ort').replaceWith(zustand.wurzel);

// Schalter: der eine Baustein `baueSchalter`, die Kennung des frueheren Kaestchens sitzt am Knopf. Der Schreibweg steht unten und bleibt wie er war.
const strict = haengeSchalter('strict', {
  titel: NAME_STRICT,
  hinweis: EINSTIEG_TEXT.strictText,
  beiAenderung: (wert) => void aendere(() => ({ strict: wert })),
});
const erwAnOrt = el<HTMLElement>('erw-an-zeile');
const erwAn = haengeSchalter('erw-an', {
  titel: NAME_ERWACHSEN,
  hinweis: T.ERW_AN_HINWEIS,
  // Der Wert wird beim Ereignis festgehalten (nicht erst in der Schreibkette gelesen): schnelle Folgeklicks ueberholen sich nicht.
  beiAenderung: (wert) => void aendere((alt) => ({ erwachsen: { ...alt.erwachsen, an: wert } })),
});
const erwErsatzZeile = el<HTMLElement>('erw-ersatz-zeile');
const erwErsatz = haengeSchalter('erw-ersatz', {
  titel: NAME_ERSATZ,
  hinweis: T.ERSATZ_HINWEIS,
  beiAenderung: (wert) => void aendere((alt) => ({ erwachsen: { ...alt.erwachsen, komplettErsatz: wert } })),
});
const erwInhalt = haengeSchalter('erw-inhalt', {
  titel: T.ERW_INHALT_TITEL,
  hinweis: T.ERW_INHALT_HINWEIS,
  beiAenderung: (wert) => void aendere((alt) => ({ erwachsen: { ...alt.erwachsen, erkennenAmInhalt: wert } })),
});
// Videos: eine Auswahl mit zwei benannten Zustaenden (gespeichert wie heute `video: 'zonen' | 'ganz'`).
const videoWahl = baueAuswahl({
  titel: T.VIDEO_AUSWAHL_TITEL,
  hinweis: T.VIDEO_HINWEIS,
  optionen: [
    { wert: 'zonen', text: VIDEO_WAHL_ZONEN },
    { wert: 'ganz', text: VIDEO_WAHL_GANZ },
  ],
  wert: 'zonen',
  beiAenderung: (wert) => {
    const video: VideoModus = wert === 'zonen' ? 'zonen' : 'ganz';
    void aendere(() => ({ video }));
  },
});
videoWahl.auswahl.id = 'video-zonen';
// Vor dem Lesen der Einstellungen gesperrt und ohne gewaehlten Wert (nie mit "zonen" vorbelegt); erst zeichne() setzt den wahren Wert.
videoWahl.auswahl.disabled = true;
videoWahl.auswahl.selectedIndex = -1;
el('video-zeile').replaceChildren(videoWahl.element);
// "How hot I get": drei gleich breite Wahlflaechen (Baustein-Klasse v-wahl-karte), gewaehlt mit Rand in der Akzentfarbe.
const heissKnoepfe = T.HEISS_WAHL.map(([wert, text]) => {
  const k = document.createElement('button');
  k.type = 'button';
  k.className = 'v-wahl-karte';
  k.setAttribute('role', 'radio');
  k.dataset.wert = wert;
  const titel = document.createElement('strong');
  titel.className = 'v-wahl-titel';
  titel.textContent = text;
  const haken = document.createElement('span');
  haken.className = 'v-haken';
  haken.setAttribute('aria-hidden', 'true');
  k.append(titel, haken);
  return k;
});
heissGruppe.append(...heissKnoepfe);
radioTastatur(heissGruppe);
markiereRadios(heissKnoepfe, null);
const griffMarken = [...document.querySelectorAll<HTMLElement>('.griff-stufen > span')];
const erwSchalter = el<HTMLDivElement>('erwachsen-schalter');
const erwMehr = el<HTMLElement>('erwachsen-mehr');
erwMehr.setAttribute('aria-label', NAME_ERSATZ);
const erwHinweis = el<HTMLParagraphElement>('erwachsen-hinweis');
const erwPackLink = el<HTMLButtonElement>('erwachsen-pack-link');
const erwStand = el<HTMLSpanElement>('erw-stand');
const erwTitel = el<HTMLElement>('erwachsen-titel');
const erwChibi = el<HTMLImageElement>('erwachsen-chibi');
const steigerungBlock = el<HTMLDivElement>('steigerung');
const stufeZeile = el<HTMLParagraphElement>('stufe-zeile');
const stufeZeit = el<HTMLParagraphElement>('stufe-zeit');
const stufeText = el<HTMLParagraphElement>('stufe-text');
const strengZeile = el<HTMLParagraphElement>('streng-zeile');
const strengText = el<HTMLParagraphElement>('streng-text');
// Mias Kommentar in der strengen Zeit (Entwuerfe, TEXTE-PHASE-5-SESSION-10.md E3), einer je Oeffnen des Popups.
const STRENG_SAETZE = ['I’m stricter right now. You set these hours, I keep them.', `${NAME_STRENG} right now. Be good for me, pet.`, 'I’m stricter right now, pet.'];

let stand: SteigerungStand = vervollstaendigeStand(undefined);
// Ist der Stand der Steigerung wirklich gelesen? Sonst sagt die Kurzzeile nie "nothing" (E4t W6).
let standBekannt = false;
// Ist das Pack wirklich gelesen (X3)? Sonst weiss die Kurzzeile nicht, ob eine Steigerung gilt, und sagt nie "nothing".
let packBekannt = false;
let texte: Texte | null = null;
const zufall = Math.random(); // ein Satz je Oeffnen des Popups, kein Flackern bei jeder Aenderung
let chibiPose = '';

let aktuell: Einstellungen | null = null;
let pack: PackKurz | null = null;
let seite: URL | null = null;

// ---------- Anzeige ----------

function statusText(e: Einstellungen): string {
  if (e.pause) return "Paused on every page. I’ll be here when you want me back.";
  if (!seite) return 'Nothing to veil on this page. Everywhere else, I have it covered.';
  if (aufStandardListe(seite)) return 'This site is on my never-touch list: banks, mail, that sort of thing. Nothing is covered here.';
  if (aufEigenerListe(seite, e)) return T.STATUS_AUSNAHME;
  return "On watch. I’ll keep the pages quiet for you.";
}

// UX-Fund 6: ein Wort statt der rohen Zahl, auch als aria-valuetext des Reglers.
function zeigeStimmung(schwelle: number): void {
  const wort = stimmungsWort(schwelle) + (Math.round(schwelle * 100) === Math.round(STANDARD.schwelle * 100) ? ' (my default)' : '');
  stimmungWert.textContent = wort;
  stimmung.setAttribute('aria-valuetext', wort);
}

function zeichne(e: Einstellungen): void {
  aktuell = e;
  document.documentElement.dataset.ruhig = String(e.ruhig);
  // Pausenzustand: Zustand, Pause-Knopf und Pausenzeile zeigen die Lage; die Bloecke werden ueber die Farbe leiser (nie ueber Durchsichtigkeit).
  haupt.dataset.pause = String(e.pause);
  zustand.wurzel.hidden = false;
  zustand.setze(e.pause ? 'pause' : 'an', e.pause ? T.ZUSTAND_PAUSE : T.ZUSTAND_AN);
  statusZeile.textContent = statusText(e);

  pauseText.textContent = e.pause ? 'Let Mia back in' : 'Pause Mia';
  pauseKnopf.querySelector('svg')?.remove();
  pauseKnopf.prepend(baueZeichen(e.pause ? 'spiel' : 'pause', true));
  pauseKnopf.setAttribute('aria-pressed', String(e.pause));
  // Fund 17: im Pausenzustand eine Zeile unter dem Knopf, die Karten darunter blasser (main:has im CSS).
  pauseZeile.textContent = e.pause ? T.PAUSE_ZEILE : '';
  pauseZeile.hidden = !e.pause;

  if (document.activeElement !== stimmung) stimmung.value = e.schwelle.toFixed(2);
  zeigeStimmung(e.schwelle);

  zeichnePreset(e);
  videoWahl.auswahl.disabled = false;
  videoWahl.setze(e.video === 'zonen' ? 'zonen' : 'ganz');
  strict.setze(e.strict);

  for (const zone of ZONEN) {
    const h = zonenSchalter[zone];
    h.an.setze(e.zonen[zone].an);
    if (h.bedeckt) {
      h.bedeckt.setze(!!e.zonen[zone].bedeckt);
      // Gesperrt, solange die Zone aus ist: aria-disabled, ein Druck aendert nichts und speichert nichts.
      h.bedeckt.setzeGesperrt(!e.zonen[zone].an);
    }
  }

  zeichneKurz(e);
  zeichneDieseSeite(e, seite);
  zeichneErwachsen(e);
  zeichnePackOrtJetzt();
}

// Platz #pack-ort (Pack-Zeile und Mias Notiz, pack-ort.ts): bei jedem Zeichnen des Zustands, nie aus dem Sekundentakt. Ungelesenes heisst `undefined`.
function zeichnePackOrtJetzt(): void {
  zeichnePackOrt({
    ort: el<HTMLElement>('pack-ort'),
    einstellungen: aktuell ?? undefined,
    pack: packBekannt ? pack : undefined,
    steigerung: standBekannt ? stand : undefined,
    oeffneOptionen: (anker) => void oeffneOptionen(anker),
    zeigeFehler: (text) => {
      fehlerZeile.textContent = text ?? '';
      fehlerZeile.hidden = text === null;
    },
  });
}

// Kurzzeile (E4t W6, W13): dieselbe Rechnung wie der Schleier (src/oberflaeche/abdeckung.ts). Ohne lesbaren Stand der Steigerung bleibt sie leer statt "nothing" zu sagen.
function zeichneKurz(e: Einstellungen): void {
  const a = abdeckungStand(e, pack, stand, standBekannt, new Date(), packBekannt);
  const text = T.ABDECKUNG_KURZ(a.zonen.map((z) => ZONEN_NAMEN[z].toLowerCase()), a.balken, a.griff);
  abdeckungKurz.textContent = text ?? '';
  abdeckungKurz.hidden = text === null;
}

// Stand der Gesichtssuche (Zahl der Patch-Bilder mit Gesicht im Satz)
let gesichter: GesichterStand | null = null;
let beobachtung: (() => void) | null = null;
function beobachteNeu(): void {
  beobachtung?.();
  beobachtung = beobachteGesichter((s) => {
    gesichter = s;
    if (aktuellE) zeichnePreset(aktuellE);
  });
}
let aktuellE: Einstellungen | null = null;

// Cover style: das Preset, das wirklich gilt (Mia-Presets nur mit Pack), mit Vorschau, Name und Satz; gewaehlt wird auf der Einstellungsseite.
function zeichnePreset(e: Einstellungen): void {
  aktuellE = e;
  const frei = istFreigeschaltet(pack, 'stil:mia-patch');
  const mitSticker = istFreigeschaltet(pack, 'zensur:sticker');
  const def = presetDef(e, pack);
  const gilt = def.gilt.id;
  presetBild.innerHTML = presetVorschau(gilt, 'popup');
  presetName.textContent = def.gilt.name;
  // Sperre der Pack-Presets (Mia, Sticker): der Hinweis auf das Pack hat Vorrang, sonst der Satz zum Preset. Ohne Pack steht dabei, was bis dahin gilt (Mosaik); mit Pack aber
  // ohne brauchbares Patch der Hinweis des Packs allein. Bei Custom sagt ein Satz, dass nur der gesperrte Teil Mosaik ist (popupStilText).
  const stilText = popupStilText({ def, frei, mitSticker, pack, faceAn: e.zonen.face.an, gesichterMit: frei && gesichter?.fertig ? gesichter.mit : null, bisDahin: T.PACK_HINWEIS_BIS_DAHIN, wahlBleibt: wahlBleibt(e, pack) });
  const gesperrt = stilText.gesperrt;
  packHinweis_.textContent = stilText.text;
  // Mia-Preset gilt, aber Face steht aus: sagen, was dann gilt (der Satz der Karte klaenge sonst nach mehr)
  if (!gesperrt && def.gilt.gesicht === 'mia-gesicht' && !e.zonen.face.an) packHinweis_.textContent += ` ${T.HINWEIS_FACE_AUS}`;
  const zh = zonenHinweis(gilt);
  zonenHinweisZeile.hidden = zh === '';
  zonenHinweisZeile.textContent = zh;
  // Beschriftung und Ziel aus derselben Bedingung: mit Pack "settings" (#stand), ohne Pack "Get the Mia Pack" (#neu)
  packLink.textContent = pack ? T.PACK_KNOPF_MIT : T.PACK_KNOPF_OHNE;
  packLink.hidden = !pack;
}

// ---------- Adult sites ----------

// Schalter nur mit Pack (und passender Freischaltung), sonst ein Hinweis. Die Steigerung nur mit `zensur:steigerung`.
function zeichneErwachsen(e: Einstellungen): void {
  // Drei Lagen: kein Pack (Hinweis und Weg zum Pack), Pack ohne Erwachsenen-Freischaltung (Abschnitt bleibt still), Pack mit Funktionen.
  const mitErw = hatErwachsenFunktionen(pack);
  const mitSteigerung = istFreigeschaltet(pack, 'zensur:steigerung');
  const ohnePack = !pack;
  el<HTMLElement>('erwachsen').hidden = !ohnePack && !mitErw && !mitSteigerung;
  erwSchalter.hidden = !mitErw;
  erwMehr.hidden = !(mitErw && istFreigeschaltet(pack, 'erwachsen:ersatz'));
  // Die Saetze zu Adult-site mode nur mit `erwachsen:vorschau`; sonst bleibt der Hinweis verborgen (ausser ohne Pack).
  // Ohne Pack fuehrt nur die Pack-Zeile (pack-ort.ts) zum Pack: beide Verweise bleiben im HTML, sind aber verborgen. Der Satz ohne Pack entfaellt, nur die Pause hat ihren Satz.
  // Mit Pack und der Freischaltung erwachsen:vorschau steht der Satz An/Aus wie am Startstand (die 600 px gelten nur ohne Pack); ohne Pack nur in der Pause.
  erwHinweis.hidden = !e.pause && (ohnePack || !istFreigeschaltet(pack, 'erwachsen:vorschau'));
  erwPackLink.textContent = T.PACK_KNOPF_OHNE;
  erwPackLink.hidden = true;
  erwStand.hidden = !ohnePack;
  erwStand.textContent = e.erwachsen.an ? T.ERW_STAND_AN : T.ERW_STAND_AUS;
  erwTitel.hidden = !ohnePack;
  erwAn.setze(e.erwachsen.an);
  erwErsatz.setze(e.erwachsen.komplettErsatz);
  erwInhalt.setze(e.erwachsen.erkennenAmInhalt);
  // Fund 10: "How hot do I get?" als Dreier-Wahl, nur mit erwachsen:vorschau (wie auf der Einstellungsseite).
  heiss.hidden = !istFreigeschaltet(pack, 'erwachsen:vorschau');
  markiereRadios(heissKnoepfe, T.HEISS_WAHL.findIndex(([wert]) => wert === e.erwachsen.stufe));
  erwAnOrt.hidden = !istFreigeschaltet(pack, 'erwachsen:vorschau');
  erwErsatzZeile.hidden = !istFreigeschaltet(pack, 'erwachsen:ersatz');
  steigerungBlock.hidden = !mitSteigerung;
  erwHinweis.textContent = T.erwachsenHinweis({ ohnePack, pause: e.pause, an: e.erwachsen.an });
  zeichneStufe(e);
}

function zeichneStufe(e: Einstellungen): void {
  const hat = istFreigeschaltet(pack, 'zensur:steigerung');
  const a = anzeigeStufe(stand, Date.now());
  // Strenge Zeit (Auftrag Z1): Freischaltung `kontrolle:zeitplan`, ein Fenster passt jetzt, keine Pause. Die Stufe steigt dann um eins,
  // der gespeicherte Stand bleibt unveraendert. Dieselbe Rechnung wie die Kurzzeile und der Schleier (popupStufe).
  const jetzt = new Date();
  const zeiten = e.kontrolle.zeiten;
  const { stufe, streng } = popupStufe(e, pack, stand, jetzt);
  zeichneKurz(e);
  const pose = posePopup(e.pause, hat ? stufe : 0);
  if (pose !== chibiPose) {
    chibiPose = pose;
    erwChibi.dataset.pose = pose;
    void zeigeChibi(erwChibi, pose, pack);
  }
  // Sekundentakt nur, solange die Steigerung oder eine strenge Zeit sichtbar ist.
  const sichtbar = hat || streng;
  if (sichtbar && tickerId === null) tickerId = window.setInterval(() => aktuell && zeichneStufe(aktuell), 1000);
  if (!sichtbar && tickerId !== null) {
    clearInterval(tickerId);
    tickerId = null;
  }
  strengZeile.hidden = !streng;
  strengText.hidden = !streng;
  if (streng) {
    const ms = naechsterWechselMs(zeiten, jetzt);
    const ende = ms === null ? null : new Date(jetzt.getTime() + ms);
    strengZeile.textContent = ende ? `${NAME_STRENG} until ${ende.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `${NAME_STRENG}, around the clock`;
    strengText.textContent = STRENG_SAETZE[Math.min(STRENG_SAETZE.length - 1, Math.floor(zufall * STRENG_SAETZE.length))]!;
  } else {
    strengZeile.textContent = '';
    strengText.textContent = '';
  }
  // F2 (Antwort 7): der eine Satz, warum bei Stufe 4 fast alles verdeckt ist; erst wenn Einstellungen, Pack und Stand gelesen sind.
  const voll = packBekannt && standBekannt ? griffVollSatz(e, pack, stand, jetzt) : null;
  gripVoll.textContent = voll ?? '';
  gripVoll.hidden = voll === null;
  // Bei Stufe 4 steht der Satz der Voll-Lage AN STELLE des Griff-Satzes, nie beide.
  gripSatz.hidden = voll !== null;
  if (!hat) return;
  griffMarken.forEach((m, i) => (m.dataset.an = String(i < stufe)));
  gripSatz.textContent = T.GRIP_SATZ;
  const stufeKlein = STUFE_TEXT(stufe);
  stufeZeile.textContent = stufeKlein.charAt(0).toUpperCase() + stufeKlein.slice(1);
  // Pause zaehlt sofort (Einstellungen), nicht erst, wenn der Hintergrund `pauseSeit` geschrieben hat.
  if (a.stufe === 0) stufeZeit.textContent = streng ? 'One level up for these hours.' : 'Nothing to count down yet.';
  else if (e.pause || a.pausiert) stufeZeit.textContent = "Paused, so the clock stands still. It picks up where it stopped.";
  else stufeZeit.textContent = `Next level down in ${formatiereRest(a.bisAbsenkungMs ?? 0)}`;
  const gruppe = texte?.gruppen[`stufe${stufe}` as 'stufe1'];
  stufeText.textContent = waehleSatz(stufe === 0 ? undefined : gruppe, STUFEN_TEXT[stufe], zufall);
}
let tickerId: number | null = null;
window.addEventListener('pagehide', () => {
  if (tickerId !== null) clearInterval(tickerId);
  tickerId = null;
});

// UX-Fund 7: die Pack-Knoepfe oeffnen die Einstellungsseite gleich beim Pack-Abschnitt (#neu ohne Pack, #stand mit Pack).
// Ist die Einstellungsseite schon offen, wird dieser Tab nach vorn geholt und auf den Anker gesetzt (kein zweiter Tab); ohne neues Recht
// sieht die Erweiterung die Adressen ihrer eigenen Seiten. Scheitert etwas, faellt es auf openOptionsPage() zurueck.
// Session 17: dieselbe Logik fuer die Hilfe-Seite (`seite` = '/hilfe.html').
async function oeffneOptionen(anker: string, seite = '/options.html'): Promise<void> {
  const basis = (browser.runtime.getURL as (p: string) => string)(seite);
  const adresse = anker ? `${basis}#${anker}` : basis;
  try {
    const offene = (await browser.tabs.query({})).filter((t) => (t.url ?? '').split('#')[0] === basis);
    const da = offene[0];
    if (da?.id !== undefined) {
      await browser.tabs.update(da.id, { url: adresse, active: true });
      await fensterNachVorn(da.windowId);
    } else {
      await browser.tabs.create({ url: adresse });
    }
    window.close();
  } catch {
    if (seite === '/options.html') void browser.runtime.openOptionsPage().then(() => window.close(), () => {});
  }
}
erwPackLink.addEventListener('click', () => void oeffneOptionen('neu'));
for (const k of heissKnoepfe) {
  k.addEventListener('click', () => {
    const wahl = k.dataset.wert ?? '';
    if (!(STUFEN_WAHL as readonly string[]).includes(wahl)) return;
    const wert = wahl as StufeWahl;
    markiereRadios(heissKnoepfe, heissKnoepfe.indexOf(k));
    void aendere((alt) => ({ erwachsen: { ...alt.erwachsen, stufe: wert } }));
  });
}

async function ladeStand(): Promise<void> {
  const a = await browser.storage.local.get(STEIGERUNG_SCHLUESSEL);
  stand = vervollstaendigeStand(a[STEIGERUNG_SCHLUESSEL]);
  standBekannt = true;
}

async function ladeTexte(): Promise<void> {
  const kennung = pack ? `${pack.id}|${pack.importiert}` : '';
  if (!pack || (!hatErwachsenFunktionen(pack) && !istFreigeschaltet(pack, 'zensur:steigerung'))) {
    texte = null;
    return;
  }
  let neu: Texte | null = null;
  try {
    const antwort = (await browser.runtime.sendMessage({ ziel: 'hintergrund', typ: 'packdaten', rolle: 'texte' })) as { ok?: boolean; daten?: unknown };
    const d = antwort?.daten as Texte | null | undefined;
    neu = d && typeof d === 'object' && 'gruppen' in d ? d : null;
  } catch {
    neu = null;
  }
  // Nur uebernehmen, wenn das Pack in der Zwischenzeit nicht gewechselt hat.
  if (pack && `${pack.id}|${pack.importiert}` === kennung) texte = neu;
}

// ---------- Zonen aufbauen ----------

const zonenSchalter = {} as Record<Zone, { an: SchalterHandle; bedeckt?: SchalterHandle }>;
function schreibeZone(zone: Zone, istAn: boolean, wert: boolean): void {
  void aendere((alt) => {
    const z = { ...alt.zonen[zone] };
    if (istAn) z.an = wert;
    else z.bedeckt = wert;
    return { zonen: { ...alt.zonen, [zone]: z } };
  });
}
for (const zone of ZONEN) {
  const zeile = document.createElement('li');
  const an = baueSchalter({ titel: ZONEN_NAMEN[zone], an: false, beiAenderung: (wert) => schreibeZone(zone, true, wert) });
  an.knopf.dataset.zone = zone;
  zeile.append(an.element);
  const eintrag: { an: SchalterHandle; bedeckt?: SchalterHandle } = { an };
  if (BEDECKBARE_ZONEN.has(zone)) {
    const bedeckt = baueSchalter({ titel: T.BEDECKT_TITEL, an: false, beiAenderung: (wert) => schreibeZone(zone, false, wert) });
    bedeckt.element.classList.add('auch');
    bedeckt.element.title = T.BEDECKT_HILFE;
    bedeckt.knopf.dataset.bedeckt = zone;
    // UX-Fund 12: der Bildschirmleser nennt die Zone mit (wie auf der Einstellungsseite): der Name steht am Knopf selbst.
    bedeckt.knopf.removeAttribute('aria-labelledby');
    bedeckt.knopf.setAttribute('aria-label', `${ZONEN_NAMEN[zone]}: ${T.BEDECKT_TITEL}`);
    zeile.append(bedeckt.element);
    eintrag.bedeckt = bedeckt;
  }
  zonenSchalter[zone] = eintrag;
  zonenListe.append(zeile);
}

// ---------- Aenderungen schreiben (immer auf den frisch geladenen Stand aufsetzen) ----------

// Die Funktion wird innerhalb der Kette von aendereEinstellungen auf den frisch gelesenen Stand angewendet (atomar auch gegen
// Hintergrund und Content-Skripte).
// `offen` zaehlt noch nicht geschriebene Aenderungen: solange eine laeuft, setzt kein Neuzeichnen (weder das Ergebnis eines frueheren
// Schreibens noch storage.onChanged) einen spaeteren Klick zurueck. Nach dem letzten Schreiben zeigt die Anzeige den gespeicherten Stand.
// Scheitert das Speichern (UX-Fund 26), kommt der gemeinsame Fehlersatz und Schalter und Regler springen auf den gespeicherten Stand zurueck.
let offen = 0;
let fehlerSeitRuhe = false;
let letzteSchreibung = 0;
async function aendere(teil: (alt: Einstellungen) => Partial<Einstellungen>): Promise<void> {
  offen++;
  let neu: Einstellungen | null = null;
  let gescheitert = false;
  try {
    neu = await aendereEinstellungen(teil);
  } catch {
    gescheitert = true;
  }
  offen--;
  letzteSchreibung = Date.now();
  // Ein Fehler bleibt stehen, bis alle offenen Schreibvorgaenge durch sind; ein spaeterer, gelungener Klick blendet ihn nicht aus.
  if (gescheitert) {
    fehlerSeitRuhe = true;
    fehlerZeile.textContent = FEHLER_SPEICHERN;
    fehlerZeile.hidden = false;
  }
  if (offen > 0) return;
  if (!fehlerSeitRuhe) {
    fehlerZeile.hidden = true;
    fehlerZeile.textContent = '';
  }
  // Die Anzeige wird gleich auf den gespeicherten Stand gestellt; ab dem naechsten Schreibvorgang zaehlt neu.
  const hatteFehler = fehlerSeitRuhe;
  fehlerSeitRuhe = false;
  if (neu && !hatteFehler) {
    zeichne(neu);
    return;
  }
  try {
    const gespeichert = await ladeEinstellungen();
    if (document.activeElement === stimmung) stimmung.value = gespeichert.schwelle.toFixed(2);
    zeichne(gespeichert);
  } catch {
    /* Anzeige bleibt, der Fehlersatz steht */
  }
}

// Das Ziel wird beim Klick aus der Beschriftung festgehalten, nicht in der Schreibkette aus dem frischen Stand umgekehrt:
// hat ein anderes Fenster inzwischen pausiert, hebt der Klick auf "Pause Mia" die Pause nicht auf.
pauseKnopf.addEventListener('click', () => {
  const ziel = pauseKnopf.getAttribute('aria-pressed') !== 'true';
  pauseKnopf.setAttribute('aria-pressed', String(ziel));
  void aendere(() => ({ pause: ziel }));
});

stimmung.min = String(SCHWELLE_MIN);
stimmung.max = String(SCHWELLE_MAX);
// Beim Ziehen nur die Zahl nachfuehren; gespeichert wird erst beim Loslassen (change). Jede Speicherung setzt auf allen Seiten
// alle Urteile zurueck, ein Schreiben im Takt waehrend des Ziehens liesse sie laufend neu pruefen.
stimmung.addEventListener('input', () => {
  zeigeStimmung(Number(stimmung.value));
});
stimmung.addEventListener('change', () => {
  const wert = Number(stimmung.value);
  void aendere(() => ({ schwelle: wert }));
});

presetAendern.addEventListener('click', () => void oeffneOptionen('abschnitt-stil'));

// Einstellungsseite des Packs oeffnen; das Popup schliesst sich danach von selbst (Firefox) bzw. wir schliessen es.
packLink.addEventListener('click', () => void oeffneOptionen(pack ? 'stand' : 'neu'));

ausnahmeKnopf.addEventListener('click', () => {
  if (!seite) return;
  const url = seite;
  const muster = musterFuerSeite(url);
  if (!muster) return;
  // Die Richtung steht beim Klick fest (nach der Beschriftung des Knopfs), nicht nach dem frischen Stand.
  const hinzu = ausnahmeKnopf.dataset.modus !== 'weg';
  ausnahmeKnopf.dataset.modus = hinzu ? 'weg' : 'hinzu';
  void aendere((alt) => {
    // Entfernen: alle eigenen Muster, die diese Seite treffen. Hinzufuegen: das Host-Muster, ohne Doppelte.
    const ausnahmen = hinzu
      ? [...new Set([...alt.ausnahmen, muster])]
      : alt.ausnahmen.filter((m) => !passtAusnahme(url, [m]));
    return { ausnahmen };
  });
});

// ---------- Start ----------

el<HTMLAnchorElement>('version').textContent = `v${browser.runtime.getManifest().version}`;

// Fund 16 und 27: Fuss-Links und "?" an My grip nur ueber die festen Hilfe-Anker (Erweiterungsseite, neuer Tab).
el<HTMLAnchorElement>('version').href = hilfeAdresse('updates');
{
  const versionText = `What’s new in v${browser.runtime.getManifest().version}`;
  el<HTMLAnchorElement>('version').title = versionText;
  el<HTMLAnchorElement>('version').setAttribute('aria-label', versionText);
}
el<HTMLAnchorElement>('deinstallieren').href = hilfeAdresse('uninstall');
const gripHilfe = el<HTMLAnchorElement>('grip-hilfe');
gripHilfe.href = hilfeAdresse('grip');
gripHilfe.setAttribute('aria-label', T.GRIP_HILFE);
gripHilfe.title = T.GRIP_HILFE;

// Fund 15: das Kuerzel zur Pause steht leise neben dem Knopf, gelesen aus den Tastenbelegungen des Browsers (eine geaenderte Belegung
// stimmt dann auch). Leer, wenn es keine Belegung gibt (Android hat keine Kuerzel).
void (async () => {
  try {
    const befehle = await browser.commands.getAll();
    const kuerzel = befehle.find((b) => b.name === 'pause-umschalten')?.shortcut ?? '';
    // Das Kuerzel steht als kleine Taste NEBEN dem Knopf (Geschwister, Fund 15); der Satz "or press ..." liegt im aria-label.
    pauseKuerzel.textContent = kuerzel;
    pauseKuerzel.setAttribute('aria-label', kuerzel ? T.PAUSE_KUERZEL(kuerzel) : '');
    pauseKuerzel.hidden = !kuerzel;
  } catch {
    pauseKuerzel.hidden = true;
  }
})();

// Fund 2: "Change" klappt Mood, Zonen und Strict auf. Der Zustand bleibt in localStorage (nur eine Bequemlichkeit, ohne ihn ist es zu).
const GRUPPE_SCHLUESSEL = 'veil-popup-aendern';
function setzeGruppe(offen: boolean, merken: boolean): void {
  gruppe.hidden = !offen;
  aendernKnopf.setAttribute('aria-expanded', String(offen));
  aendernKnopf.textContent = offen ? T.AENDERN_AUF : T.AENDERN_ZU;
  if (!merken) return;
  try {
    localStorage.setItem(GRUPPE_SCHLUESSEL, offen ? '1' : '0');
  } catch {
    /* ohne Speicher bleibt es beim Zustand dieser Sitzung */
  }
}
let gemerkt = false;
try {
  gemerkt = localStorage.getItem(GRUPPE_SCHLUESSEL) === '1';
} catch {
  gemerkt = false;
}
setzeGruppe(gemerkt, false);
aendernKnopf.addEventListener('click', () => setzeGruppe(aendernKnopf.getAttribute('aria-expanded') !== 'true', true));

// Ereignisse eigener, frueherer Schreibvorgaenge koennen nach dem letzten Zeichnen eintreffen und einen alten Stand zeigen: waehrend
// offener Schreibvorgaenge und kurz danach wird nicht aus dem Ereignis gezeichnet, sondern spaeter aus dem gespeicherten Stand.
const abmelden = beiEinstellungsAenderung((e) => {
  if (offen > 0) {
    aktuell = e;
    return;
  }
  if (Date.now() - letzteSchreibung < 300) {
    window.setTimeout(() => {
      if (offen === 0) void ladeEinstellungen().then((g) => offen === 0 && zeichne(g), () => undefined);
    }, 320);
    return;
  }
  zeichne(e);
});
// Das Pack (storage.local.pack) kann sich aendern, waehrend das Popup offen ist (Import auf der Einstellungsseite).
const packHorcher = (aenderungen: Record<string, { newValue?: unknown }>, bereich: string): void => {
  if (bereich === 'local' && STEIGERUNG_SCHLUESSEL in aenderungen) {
    stand = vervollstaendigeStand(aenderungen[STEIGERUNG_SCHLUESSEL]?.newValue);
    standBekannt = true;
    if (aktuell) {
      zeichneStufe(aktuell);
      zeichnePackOrtJetzt();
    }
  }
  if (bereich !== 'local' || !(PACK_SPEICHER_SCHLUESSEL in aenderungen)) return;
  const neu = aenderungen[PACK_SPEICHER_SCHLUESSEL]?.newValue as PackKurz | undefined;
  pack = neu && typeof neu === 'object' && typeof neu.id === 'string' ? neu : null;
  packBekannt = true;
  chibiPose = '';
  texte = null;
  void ladeTexte().then(() => aktuell && zeichneStufe(aktuell));
  if (istFreigeschaltet(pack, 'stil:mia-patch')) beobachteNeu();
  if (aktuell && offen === 0) zeichne(aktuell);
};
browser.storage.onChanged.addListener(packHorcher);
window.addEventListener(
  'pagehide',
  () => {
    abmelden();
    browser.storage.onChanged.removeListener(packHorcher);
  },
  { once: true },
);

void (async () => {
  seite = await leseSeite();
  pack = await ladePackKurz().then((p) => ((packBekannt = true), p), () => null);
  await ladeStand().catch(() => undefined);
  zeichne(await ladeEinstellungen());
  if (istFreigeschaltet(pack, 'stil:mia-patch')) beobachteNeu();
  // Pack-Texte danach nachladen, nur die Stufen-Anzeige neu zeichnen.
  void ladeTexte().then(() => aktuell && zeichneStufe(aktuell));
})();

// Session 11 (Vertrag): Weg zur Einstellungsseite (alle Einstellungen auf einem Bildschirm, Auftrag S).
document.getElementById('alle-einstellungen')?.addEventListener('click', () => void oeffneOptionen(''));
document.getElementById('hilfe')?.addEventListener('click', () => void oeffneOptionen('', '/hilfe.html'));
