// Mias Notiz (Demo-Bauplan 322 Abschnitt 3, Regeln N1 bis N7): "Mia erinnert etwa einmal je Woche an das Pack". Reine Logik, ohne Browser-Zugriff,
// ohne Oberflaeche, ohne Texte. Der Aufrufer (Popup und Uebersicht, Runde C) liest Einstellungen, Pack, Steigerung, Einstieg und Ledger, baut mit
// `notizKontext` den Kontext, fragt `notizFuer` und bucht die Anzeige mit `nachAnzeige`. Laufzeit-Importe nur aus reinen Modulen (mit .ts-Endung).
// Sicherheitsregel: ist ein Wert nicht gelesen oder kaputt, zeigt die Notiz nichts (lieber eine zu wenig als eine in der Pause oder trotz Pack).
import { popupStufe } from '../oberflaeche/abdeckung.ts';
import { ortsTag } from '../ledger/logik.ts';

// Ablage: storage.local, Schluessel `packNotiz`.
export const PACK_NOTIZ_SCHLUESSEL = 'packNotiz';
// Sieben Tage in Millisekunden: Mindestabstand zwischen zwei Anzeigen (N4) und Mindestalter des Einstiegs (N3).
export const ABSTAND_MS = 7 * 24 * 60 * 60 * 1000;
// Runden des Ledger-Zaehlers `zensiert` (N5), aufsteigend.
export const RUNDEN = [100, 300, 1000, 3000, 10000] as const;
export type Runde = (typeof RUNDEN)[number];

export interface PackNotizStand {
  version: 1;
  aus: boolean; // "Don't remind me again"
  letzteAnzeige: number | null; // ms seit 1970, Beginn der letzten Anzeige
  anzeigeTag: string | null; // Ortsdatum JJJJ-MM-TT des Beginns der letzten Anzeige
  erledigtTag: string | null; // gleich anzeigeTag, sobald die Anzeige dieses Tages beantwortet ist
  runde: 0 | Runde; // hoechste schon genannte Runde
  ledgerSeit: number | null; // `ledger.seit` zum Zeitpunkt der letzten Anzeige
  anzeigeZahl: Runde | null; // was die Anzeige des Anzeigetags nennt: Runde oder null fuer den Wochen-Satz (N6: derselbe Satz bei jedem Oeffnen)
}

export const PACK_NOTIZ_LEER: PackNotizStand = Object.freeze({
  version: 1,
  aus: false,
  letzteAnzeige: null,
  anzeigeTag: null,
  erledigtTag: null,
  runde: 0,
  ledgerSeit: null,
  anzeigeZahl: null,
}) as PackNotizStand;

const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;
const istZeit = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
const istRunde = (x: unknown): x is Runde => RUNDEN.includes(x as Runde);
const gueltigesDatum = (d: unknown): d is Date => d instanceof Date && Number.isFinite(d.getTime());

// Fuellt einen rohen storage-Wert zu einem gueltigen Stand auf. Jedes ungueltige Feld faellt auf die Voreinstellung; wirft nie.
export function vervollstaendigePackNotiz(roh: unknown): PackNotizStand {
  const r = (roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {}) as Record<string, unknown>;
  const letzteAnzeige = istZeit(r.letzteAnzeige) ? r.letzteAnzeige : null;
  const tag = (x: unknown): string | null => (typeof x === 'string' && TAG_MUSTER.test(x) ? x : null);
  const anzeigeTag = letzteAnzeige === null ? null : tag(r.anzeigeTag);
  const erledigtTag = anzeigeTag !== null && tag(r.erledigtTag) === anzeigeTag ? anzeigeTag : null;
  const anzeigeZahl = letzteAnzeige === null ? null : istRunde(r.anzeigeZahl) ? r.anzeigeZahl : null;
  return {
    version: 1,
    aus: r.aus === true,
    letzteAnzeige,
    anzeigeTag,
    erledigtTag,
    runde: istRunde(r.runde) ? r.runde : 0,
    ledgerSeit: istZeit(r.ledgerSeit) ? r.ledgerSeit : null,
    anzeigeZahl,
  };
}

export interface NotizKontext {
  packDa: boolean; // Pack-Kurzfassung nicht null
  pause: boolean;
  ruhig: boolean; // Calm mode (Einstellung `ruhig`)
  streng: boolean; // popupStufe(...).streng
  einstiegZeit: number | null;
  zensiert: number; // ledger.gesamt.zensiert
  ledgerSeit: number | null; // ledger.seit
}

export interface NotizErgebnis {
  zeigen: boolean;
  art: 'runde' | 'woche' | null;
  zahl: number | null;
}

const NICHT: NotizErgebnis = Object.freeze({ zeigen: false, art: null, zahl: null }) as NotizErgebnis;
const nicht = (): NotizErgebnis => ({ ...NICHT });

const zaehler = (z: unknown): number => (typeof z === 'number' && Number.isFinite(z) && z >= 0 ? z : 0);

// Groesste erreichte Runde (0, wenn keine).
function erreichteRunde(zensiert: unknown): 0 | Runde {
  const z = zaehler(zensiert);
  let r: 0 | Runde = 0;
  for (const x of RUNDEN) if (x <= z) r = x;
  return r;
}

// Wirksame Runde: nach geloeschtem Ledger (anderes `seit`) wieder von vorn.
function wirksameRunde(stand: PackNotizStand, kontext: NotizKontext): 0 | Runde {
  const seit = istZeit(kontext.ledgerSeit) ? kontext.ledgerSeit : null; // keine gueltige Zeit zaehlt als null
  return stand.ledgerSeit === seit ? stand.runde : 0;
}

// Die Regel. Reihenfolge wie im Vertrag; bei "nicht zeigen" immer { zeigen: false, art: null, zahl: null }. Wirft nie.
// `standRoh` null oder undefined heisst "nicht gelesen" (Lesefehler): nie zeigen, auch nicht wie bei "nie gezeigt".
export function notizFuer(standRoh: PackNotizStand | null | undefined, kontext: NotizKontext, jetzt: Date): NotizErgebnis {
  if (standRoh === null || standRoh === undefined) return nicht();
  if (!kontext || typeof kontext !== 'object' || !gueltigesDatum(jetzt)) return nicht();
  const stand = vervollstaendigePackNotiz(standRoh);
  // N1: mit Pack nie.
  if (kontext.packDa !== false) return nicht();
  // N2: abgestellt.
  if (stand.aus) return nicht();
  // N3: Pause, Calm mode, strenge Zeit (alles ausser genau `false` verbirgt).
  if (kontext.pause !== false || kontext.ruhig !== false || kontext.streng !== false) return nicht();
  // N3: erst sieben Tage nach dem Einstieg.
  const e = kontext.einstiegZeit;
  const t = jetzt.getTime();
  if (!istZeit(e) || e > t || t - e < ABSTAND_MS) return nicht();
  // N6: am Anzeigetag bei jedem Oeffnen derselbe Satz, bis die Anzeige beantwortet ist.
  const heute = ortsTag(jetzt);
  if (stand.anzeigeTag === heute) {
    if (stand.erledigtTag === heute) return nicht();
    return stand.anzeigeZahl === null ? { zeigen: true, art: 'woche', zahl: null } : { zeigen: true, art: 'runde', zahl: stand.anzeigeZahl };
  }
  // N4: neuer Anzeigetag nur nach sieben Tagen (auch negativ, Uhr zurueckgestellt, zeigt nichts).
  if (stand.letzteAnzeige !== null && t - stand.letzteAnzeige < ABSTAND_MS) return nicht();
  // N5: eine Runde nur, wenn sie hoeher ist als die schon genannte, sonst der Wochen-Satz.
  const erreicht = erreichteRunde(kontext.zensiert);
  if (erreicht > wirksameRunde(stand, kontext)) return { zeigen: true, art: 'runde', zahl: erreicht };
  return { zeigen: true, art: 'woche', zahl: null };
}

// Bucht den Beginn einer Anzeige. Am Anzeigetag und bei "nicht zeigen" unveraendert (letzteAnzeige bleibt der BEGINN).
// Ohne gelesenen Stand (null) gibt es nichts zu buchen: null, der Aufrufer schreibt dann nicht.
export function nachAnzeige(standRoh: PackNotizStand | null | undefined, ergebnis: NotizErgebnis, kontext: NotizKontext, jetzt: Date): PackNotizStand | null {
  if (standRoh === null || standRoh === undefined) return null;
  const stand = vervollstaendigePackNotiz(standRoh);
  if (!ergebnis || !ergebnis.zeigen || !kontext || !gueltigesDatum(jetzt)) return stand;
  const heute = ortsTag(jetzt);
  if (stand.anzeigeTag === heute) return stand;
  const zahl = ergebnis.art === 'runde' && istRunde(ergebnis.zahl) ? ergebnis.zahl : null;
  return {
    ...stand,
    letzteAnzeige: jetzt.getTime(),
    anzeigeTag: heute,
    erledigtTag: null,
    anzeigeZahl: zahl,
    ledgerSeit: istZeit(kontext.ledgerSeit) ? kontext.ledgerSeit : null,
    runde: zahl !== null ? zahl : wirksameRunde(stand, kontext),
  };
}

// "Not now": die Anzeige dieses Tages ist beantwortet. Ohne Anzeigetag unveraendert.
export function nachNichtJetzt(standRoh: PackNotizStand | null | undefined): PackNotizStand | null {
  if (standRoh === null || standRoh === undefined) return null;
  const stand = vervollstaendigePackNotiz(standRoh);
  return stand.anzeigeTag === null ? stand : { ...stand, erledigtTag: stand.anzeigeTag };
}

// "Show me": gleiches Ergebnis wie "Not now" (Runde C haengt daran das Oeffnen von Look).
export function nachShowMe(standRoh: PackNotizStand | null | undefined): PackNotizStand | null {
  return nachNichtJetzt(standRoh);
}

// "Don't remind me again": aus, dazu wie "Not now".
// Auch ohne gelesenen Stand (null) gilt die Bitte: Voreinstellung mit aus true (der vergessene Abstand ist dann gleichgueltig).
export function nachAbstellen(standRoh: PackNotizStand | null | undefined): PackNotizStand {
  const stand = standRoh === null || standRoh === undefined ? vervollstaendigePackNotiz(null) : nachNichtJetzt(standRoh);
  return { ...(stand as PackNotizStand), aus: true };
}

// Wieder einschalten (Einstellungsseite): nur `aus` zurueck; der Abstand laeuft ab `letzteAnzeige` weiter.
export function nachEinschalten(standRoh: PackNotizStand | null | undefined): PackNotizStand | null {
  if (standRoh === null || standRoh === undefined) return null;
  return { ...vervollstaendigePackNotiz(standRoh), aus: false };
}

export interface NotizEingabe {
  einstellungen?: unknown; // Einstellungen (vollstaendig), undefined = nicht gelesen
  pack?: unknown; // PackKurz oder null (kein Pack), undefined = nicht gelesen
  steigerung?: unknown; // SteigerungStand, undefined = nicht gelesen
  einstieg?: unknown; // EinstiegStand, undefined = nicht gelesen
  ledger?: unknown; // Ledger, undefined = nicht gelesen
  jetzt?: unknown;
}

const istObjekt = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

// Baut den Kontext. Ungelesen oder kaputt heisst "nicht zeigen": Pack ungelesen zaehlt als da, Einstellungen, Ledger und Datum ungelesen als Pause,
// Steigerung ungelesen als strenge Zeit, Einstieg ungelesen als `einstiegZeit` null. Fuer `streng` gilt genau `popupStufe` (nicht nachgebaut).
export function notizKontext(eingabe: NotizEingabe | null | undefined): NotizKontext {
  const a: NotizEingabe = istObjekt(eingabe) ? eingabe : {};
  const e = a.einstellungen;
  const einstellungenOk = istObjekt(e) && typeof e.pause === 'boolean' && typeof e.ruhig === 'boolean' && istObjekt(e.kontrolle) && Array.isArray(e.kontrolle.zeiten);
  const jetztOk = gueltigesDatum(a.jetzt);
  const ledgerOk = istObjekt(a.ledger);
  const packDa = a.pack !== null; // null = kein Pack; alles andere (auch ungelesen) = Pack da
  let streng = true;
  if (einstellungenOk && jetztOk && istObjekt(a.steigerung)) {
    try {
      const pack = istObjekt(a.pack) ? (a.pack as never) : null;
      streng = popupStufe(e as never, pack, a.steigerung as never, a.jetzt as Date).streng;
    } catch {
      streng = true;
    }
  }
  const ein = a.einstieg;
  const einstiegZeit = istObjekt(ein) && ein.warnung === true && ein.alter === true && ein.einwilligung === true && istZeit(ein.zeit) ? ein.zeit : null;
  const gesamt = ledgerOk ? (a.ledger as Record<string, unknown>).gesamt : null;
  return {
    packDa,
    pause: !einstellungenOk || !ledgerOk || !jetztOk ? true : (e as Record<string, unknown>).pause === true,
    ruhig: einstellungenOk ? (e as Record<string, unknown>).ruhig === true : true,
    streng,
    einstiegZeit,
    zensiert: istObjekt(gesamt) ? zaehler(gesamt.zensiert) : 0,
    ledgerSeit: ledgerOk && istZeit((a.ledger as Record<string, unknown>).seit) ? ((a.ledger as Record<string, unknown>).seit as number) : null,
  };
}
