// Hintergrundbilder, die ein Stylesheet per Klasse setzt (nicht per Inline-Style). Der Sucher findet sie und merkt sich, was sich spaeter aendert.
// Diese Elemente werden nicht vorab versteckt (Entscheidung: einfache Behandlung); neu ist nur: schnell und vollstaendig finden, und ein schon
// freies Element nach einem Wechsel erneut bewerten lassen (der Schleier verdeckt es bis zum neuen Urteil vorlaeufig, schleier.ts).
//
// Wege (Regel R6-O4):
// 1. Schnelle Wege, sofort in die Schlange (sie arbeitet in Scheiben von SCHEIBE_MS):
//    - Wurzel nach load (planeWurzel), neu eingefuegter Knoten mit allen Nachfahren (planeKnoten, keine Obergrenze),
//    - Attributwechsel (planeAttribut): das Element und seine Nachfahren bis KLASSE_SOFORT_MAX Elemente; hat es mehr, wird ein Netz-Durchgang
//      vorgemerkt statt die Seite bei jedem Takt ganz zu lesen,
//    - pointerover (:hover): je Bild hoechstens einmal das letzte Ziel, seine Vorfahren und von unten nach oben deren Teilbaeume, solange
//      zusammen hoechstens KLASSE_SOFORT_MAX Elemente anfallen.
// 2. Netz: nach jedem Anlass des Lageweckers ein Durchgang ueber alle Elemente aller bekannten Wurzeln (faengt neue Stylesheets, CSSOM, var(),
//    Medienabfragen, grosse Teilbaeume). Bremse: naechsterDurchgang.
// Der Sucher liest den berechneten Wert je Element einmal: ein nicht verfolgtes Element mit pruefbarem Wert geht an `gefunden`, ein verfolgtes
// freies Element mit anderem Wert als gemerkt an `geaendert`.
//
// Reine Logik ohne Browser-Globale und ohne Importe ausser Typen: die Umgebung wird hereingereicht (Einheitstest: tests/einheit/klasse-sucher.test.mjs).

import type { Abonnent } from './lagewecker';

const UEBERSPRINGEN = new Set(['img', 'video', 'canvas', 'script', 'style', 'link', 'meta', 'head', 'title', 'br', 'source', 'track', 'wbr']);
export const SCHEIBE_MS = 6;
// Sofort einzureihende Elemente bei Attributwechsel und Zeiger.
export const KLASSE_SOFORT_MAX = 400;
// Netz-Durchgang: fruehestens so lange nach dem letzten Anlass, und fruehestens max(MIN, FAKTOR mal Dauer des letzten Durchgangs) nach dessen Ende.
export const KLASSE_NETZ_RUHE_MS = 300;
export const KLASSE_NETZ_MIN_MS = 1000;
export const KLASSE_NETZ_FAKTOR = 20;
// Hoechstwartezeit: liegt der aelteste noch nicht bediente Anlass so lange zurueck, laeuft der Durchgang auch ohne Ruhe (dauernde Anlaesse hungern ihn
// sonst aus). Der Mindestabstand nach dem Ende des letzten Durchgangs geht vor.
export const KLASSE_NETZ_MAX_WARTE_MS = 2000;
// Grundtakt (Regel O4-G): auch ohne jeden Anlass gilt spaetestens so lange nach dem Ende des letzten Durchgangs (oder nach dem Start) ein Durchgang als
// faellig. Faengt, was keinen Anlass ausloest (insertRule, replaceSync, adoptedStyleSheets, geaenderte Regelwerte). Die Kostenbremse geht vor.
export const KLASSE_NETZ_GRUND_MS = 1500;
// Tiefe der Vorfahrenkette beim Zeiger.
const KETTE_MAX = 64;
// In deren Kinder steigt der Abstieg nicht (nie ein Hintergrund darin).
const ABSTIEG_NIE = new Set(['head', 'script', 'style']);

// Wartezeit in ms ab `jetzt` bis zum naechsten Netz-Durchgang (0 = darf sofort). `letztesEnde` und `letzterAnlass` als Uhrzeit (performance.now),
// minus unendlich = noch nie. `letzteDauerMs` ist die Rechenzeit der Scheiben des letzten Durchgangs, nicht die Wanduhr.
// `aeltesterAnlass`: Uhrzeit des aeltesten Anlasses, der noch auf einen Durchgang wartet (ohne Angabe der letzte).
// Wartet kein Anlass (`aeltesterAnlass` = unendlich), gilt der Grundtakt: `grundMs` nach dem Ende des letzten Durchgangs, mindestens der Abstand der Bremse.
export function naechsterDurchgang(
  jetzt: number,
  letzterAnlass: number,
  letztesEnde: number,
  letzteDauerMs: number,
  aeltesterAnlass: number = letzterAnlass,
  grundMs: number = KLASSE_NETZ_GRUND_MS,
): number {
  const abstand = Math.max(KLASSE_NETZ_MIN_MS, KLASSE_NETZ_FAKTOR * Math.max(0, letzteDauerMs));
  if (aeltesterAnlass === Number.POSITIVE_INFINITY) return Math.max(0, letztesEnde + Math.max(grundMs, abstand) - jetzt);
  const nachAnlass = Math.min(letzterAnlass + KLASSE_NETZ_RUHE_MS, aeltesterAnlass + KLASSE_NETZ_MAX_WARTE_MS);
  return Math.max(0, Math.max(nachAnlass, letztesEnde + abstand) - jetzt);
}

// Regel O4-W2: Sofortstarts einer Pruefung nach einem Wechsel waehrend einer laufenden Pruefung. Je Element hoechstens einer, solange noch eine verworfene
// Pruefung dieses Elements laeuft, im Dokument insgesamt hoechstens so viele gleichzeitig; sonst kommt der neue Wert VORN in die Warteschlange.
export const KLASSE_SOFORT_MAX_GLEICHZEITIG = 4;

// `alteLaufen`: Zahl der noch laufenden (verworfenen) Pruefungen des Elements; `elementHatSofort`: sein Sofortstart laeuft noch; `sofortGesamt`: laufende
// Sofortstarts im ganzen Dokument. Ohne laufende alte Pruefung braucht es keinen Sofortstart (die Warteschlange startet ohnehin).
export function sofortErlaubt(alteLaufen: number, elementHatSofort: boolean, sofortGesamt: number): boolean {
  return alteLaufen > 0 && !elementHatSofort && sofortGesamt < KLASSE_SOFORT_MAX_GLEICHZEITIG;
}

// Hat sich der Wert seit der Bewertung geaendert (dann darf ein Ergebnis fuer den alten Wert das Element nicht frei machen)? `gemerkt`: der Schluessel,
// auf dem das Urteil beruht (null: noch keiner gelesen, nichts zu vergleichen). `ownTausch`: das Element traegt unseren eigenen Inline-Hintergrund
// (zensierte Fassung, Standbild): der berechnete Wert ist dann unser eigener und kein Wechsel der Seite.
export function klasseVeraltet(gemerkt: string | null, jetzt: string, ownTausch: boolean): boolean {
  if (ownTausch || gemerkt === null) return false;
  return gemerkt !== jetzt;
}

// 'keine': nicht verfolgt. 'klasse': verfolgtes Klassen-Element mit Urteil frei (dessen Wert wird verglichen). 'andere': verfolgt, aber nicht
// zu vergleichen (anderes Urteil, andere Art): der Stil wird nicht gelesen.
// 'eigen': wie 'klasse', aber das Element traegt einen eigenen Inline-Hintergrund (zensierte Fassung, Standbild, vorlaeufige Ueberdeckung von html
// und body): der Wert der Seite wird ueber `lesenOhneEigen` gelesen (Regel O4-Z).
export type Verfolgung = 'keine' | 'klasse' | 'eigen' | 'andere';

export interface SucherRueckrufe {
  // Nicht verfolgtes Element mit pruefbarem Klassen-Hintergrund.
  gefunden(el: Element): void;
  // Verfolgtes freies Klassen-Element, dessen Schluessel vom gemerkten abweicht (auch: nichts Pruefbares mehr, Schluessel leer).
  geaendert(el: Element, schluessel: string): void;
  verfolgung(el: Element): Verfolgung;
  // Der berechnete Hintergrund der Seite ohne unseren Inline-Wert (null: nicht lesbar). Nur fuer Elemente mit Verfolgung 'eigen'.
  lesenOhneEigen(el: Element): string | null;
  // Der Schluessel, auf dem das Urteil eines verfolgten Elements beruht (null: keiner gemerkt).
  gemerkterWert(el: Element): string | null;
  // Vergleichsschluessel des berechneten Werts: die pruefbaren Adressen (und die Marke fuer unbekannte Bildfunktionen) als Zeichenkette, leer =
  // nichts Pruefbares. Der Schleier merkt denselben Schluessel (gemerkterWert).
  schluessel(wert: string): string;
  // false: der Schleier ist aus; der Abonnent faellt beim Wecker heraus.
  lebt(): boolean;
  // Je Scheibe: Elemente, deren Stil gelesen wurde.
  beiAngesehen?(n: number): void;
  // Ende eines Netz-Durchgangs mit seiner Rechenzeit.
  beiDurchgang?(ms: number): void;
}

export interface WeckerAnschluss {
  melde(a: Abonnent, wurzeln?: readonly object[]): () => void;
}

export interface SucherUmgebung {
  jetzt(): number;
  // Verzoegerter Aufruf; gibt die Abbestellung zurueck.
  zeitgeber(fn: () => void, ms: number): () => void;
  // Aufruf vor dem naechsten Bild; gibt die Abbestellung zurueck.
  bild(fn: () => void): () => void;
  verborgen(): boolean;
  // Berechneter background-image; null = nicht lesbar.
  lesen(el: Element): string | null;
  // Alle bekannten Wurzeln (Dokument und Schattenwurzeln).
  wurzeln(): ParentNode[];
  // pointerover am Dokument (null) oder an einer Schattenwurzel; Ziel ist das innerste Element im Ereignispfad.
  horche(wurzel: object | null, fn: (ziel: Element | null) => void): () => void;
  wecker(): WeckerAnschluss | null;
  // Weitere Anlaesse fuer den Netz-Durchgang (focusin, focusout, change, hashchange); gibt die Abmeldung zurueck.
  horcheAnlass(fn: () => void): () => void;
}

// Browser-Umgebung. Die Wurzeln und der Wecker kommen vom Schleier.
export function browserSucherUmgebung(wurzeln: () => ParentNode[], wecker: () => WeckerAnschluss | null): SucherUmgebung {
  return {
    jetzt: () => performance.now(),
    zeitgeber: (fn, ms) => {
      const h = setTimeout(fn, ms);
      return () => clearTimeout(h);
    },
    bild: (fn) => {
      const h = requestAnimationFrame(() => fn());
      return () => cancelAnimationFrame(h);
    },
    verborgen: () => document.hidden,
    lesen: (el) => {
      try {
        return getComputedStyle(el).backgroundImage;
      } catch {
        return null;
      }
    },
    wurzeln,
    horche: (wurzel, fn) => {
      const ziel = (wurzel as EventTarget | null) ?? document;
      const h = (e: Event): void => {
        let t: Element | null = null;
        try {
          const p = e.composedPath()[0];
          t = p instanceof Element ? p : null;
        } catch {
          t = null;
        }
        fn(t);
      };
      ziel.addEventListener('pointerover', h, { capture: true, passive: true });
      return () => ziel.removeEventListener('pointerover', h, { capture: true });
    },
    wecker,
    horcheAnlass: (fn) => {
      const h = (): void => fn();
      const opt = { capture: true, passive: true } as const;
      const ereignisse = ['focusin', 'focusout', 'change'] as const;
      for (const n of ereignisse) document.addEventListener(n, h, opt);
      addEventListener('hashchange', h, opt);
      return () => {
        for (const n of ereignisse) document.removeEventListener(n, h, opt);
        removeEventListener('hashchange', h, opt);
      };
    },
  };
}

function elternVon(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const p = el.parentNode as (Node & { host?: Element }) | null;
  return p && p.host ? p.host : null;
}

// Nachfahren bis `grenze` Elemente (lebende Sammlung, bricht nach grenze + 1 Treffern ab); null = mehr.
function begrenzt(el: Element, grenze: number): Element[] | null {
  const c = el.getElementsByTagName('*');
  const aus: Element[] = [];
  for (let i = 0; i <= grenze; i++) {
    const x = c[i];
    if (!x) return aus;
    if (i === grenze) return null;
    aus.push(x);
  }
  return aus;
}

export class KlassenSucher {
  private readonly r: SucherRueckrufe;
  private readonly u: SucherUmgebung;
  private schnell: Element[] = [];
  private schnellMenge = new Set<Element>();
  // Teilbaeume, die scheibenweise abgestiegen werden (Wurzeln und eingefuegte Knoten): je Aufruf ein Element, seine Kinder kommen oben auf den Stapel.
  private abstieg: Element[] = [];
  private abstiegMenge = new Set<Element>();
  private anlassAb: (() => void) | null = null;
  private aeltesterAnlass = Number.POSITIVE_INFINITY;
  private netzListen: ArrayLike<Element>[] = [];
  private netzW = 0;
  private netzI = 0;
  private netzLaeuft = false;
  private netzVorgemerkt = false;
  private netzMs = 0;
  private letzterAnlass = Number.NEGATIVE_INFINITY;
  private letztesEnde = Number.NEGATIVE_INFINITY;
  private letzteDauer = 0;
  private timer: (() => void) | null = null;
  private netzTimer: (() => void) | null = null;
  // Der Zeitgeber wurde fuer den Grundtakt gestellt (nicht fuer einen Anlass): ein Anlass stellt ihn neu.
  private netzTimerGrund = false;
  private startZeit = Number.NEGATIVE_INFINITY;
  private aktiv = true;
  // Nach dem ersten planeWurzel (load): erst dann gibt es Horcher, Wecker-Anmeldung und Netz-Durchgaenge.
  private nachLoad = false;
  private weckerAb: (() => void) | null = null;
  private weckerPlan: (() => void) | null = null;
  private readonly schattenwurzeln = new Set<object>();
  private readonly horcher = new Map<object | null, () => void>();
  private zeigerBild: (() => void) | null = null;
  private zeigerZiel: Element | null = null;
  private gelesenSeit = 0;
  private readonly abo: Abonnent;

  private readonly grundMs: number;

  // `grundMs`: Grundtakt des Netz-Durchgangs (Einheitstests schalten ihn mit unendlich ab).
  constructor(rueckrufe: SucherRueckrufe, umgebung: SucherUmgebung, grundMs: number = KLASSE_NETZ_GRUND_MS) {
    this.r = rueckrufe;
    this.u = umgebung;
    this.grundMs = grundMs;
    this.abo = {
      lebt: () => this.aktiv && this.r.lebt(),
      jeBild: () => {},
      beiAnlass: () => this.anlass(),
    };
  }

  // Testhaken und Einheitstests.
  get wartend(): number {
    return this.schnell.length + this.abstieg.length;
  }
  get netzOffen(): boolean {
    return this.netzLaeuft;
  }
  // Ein Anlass wartet auf seinen Durchgang (oder einer laeuft); der Grundtakt zaehlt nicht.
  get netzFaellig(): boolean {
    return this.netzVorgemerkt || this.netzLaeuft;
  }

  // Alle Elemente einer Wurzel (nach load und fuer neue Schattenwurzeln).
  planeWurzel(wurzel: ParentNode): void {
    if (!this.aktiv) return;
    if (!this.nachLoad) this.startZeit = this.u.jetzt(); // der Grundtakt zaehlt ab dem Start
    this.nachLoad = true;
    for (const k of Array.from(wurzel.children)) this.steigeAb(k);
    this.horcheAn(null);
    this.horcheAnlassAn();
    for (const w of this.schattenwurzeln) this.horcheAn(w);
    this.meldeWecker();
    this.planeNetz();
    this.plane();
  }

  // Neu eingefuegter Knoten: er und alle Nachfahren, ohne Obergrenze (die Schlange arbeitet ohnehin in Scheiben).
  planeKnoten(knoten: Element): void {
    if (!this.aktiv) return;
    this.steigeAb(knoten);
    this.plane();
  }

  // Attribut (class, id, style) an einem Element gewechselt: das Element und seine Nachfahren bis KLASSE_SOFORT_MAX sofort, sonst ein Netz-Durchgang.
  planeAttribut(el: Element): void {
    if (!this.aktiv) return;
    this.einreihen(el);
    const liste = begrenzt(el, KLASSE_SOFORT_MAX);
    if (liste) for (const x of liste) this.einreihen(x);
    else this.anlass();
    this.plane();
  }

  // Wechsel von `style`: nichts sofort (Skripte setzen style an Behaeltern in jedem Bild), nur ein Netz-Durchgang wird vorgemerkt; die Bremse begrenzt die Kosten.
  merkeNetz(): void {
    this.anlass();
  }

  // Neue Schattenwurzel: ihr pointerover und ihre Mutationen gehoeren dazu (der Wecker sieht sie nur ueber seine Wurzelliste).
  merkeWurzel(wurzel: object): void {
    if (this.schattenwurzeln.has(wurzel)) return;
    this.schattenwurzeln.add(wurzel);
    if (!this.aktiv || !this.nachLoad) return;
    this.horcheAn(wurzel);
    this.meldeWecker();
  }

  private steigeAb(el: Element): void {
    if (this.abstiegMenge.has(el)) return;
    this.abstiegMenge.add(el);
    this.abstieg.push(el);
  }

  private horcheAnlassAn(): void {
    if (this.anlassAb) return;
    this.anlassAb = this.u.horcheAnlass(() => this.merkeNetz());
  }

  private einreihen(el: Element): void {
    if (UEBERSPRINGEN.has(el.localName) || this.schnellMenge.has(el)) return;
    this.schnellMenge.add(el);
    this.schnell.push(el);
  }

  // ---------- Zeiger ----------

  private horcheAn(wurzel: object | null): void {
    if (this.horcher.has(wurzel)) return;
    this.horcher.set(
      wurzel,
      this.u.horche(wurzel, (ziel) => this.beiZeiger(ziel)),
    );
  }

  private beiZeiger(ziel: Element | null): void {
    if (!this.aktiv || !ziel) return;
    this.zeigerZiel = ziel;
    if (this.zeigerBild || this.u.verborgen()) return;
    this.zeigerBild = this.u.bild(() => {
      this.zeigerBild = null;
      const z = this.zeigerZiel;
      this.zeigerZiel = null;
      if (z && this.aktiv) this.planeZeiger(z);
    });
  }

  private planeZeiger(ziel: Element): void {
    const kette: Element[] = [];
    for (let k: Element | null = ziel; k && kette.length < KETTE_MAX; k = elternVon(k)) kette.push(k);
    for (const e of kette) this.einreihen(e);
    let rest = KLASSE_SOFORT_MAX;
    for (const e of kette) {
      const liste = begrenzt(e, rest);
      if (!liste) break;
      for (const x of liste) this.einreihen(x);
      rest -= liste.length;
      if (rest <= 0) break;
    }
    this.plane();
  }

  // ---------- Wecker und Netz ----------

  // Anmeldung beim Lagewecker (gebuendelt, damit mehrere neue Wurzeln nacheinander nur eine Anmeldung kosten).
  private meldeWecker(): void {
    if (!this.aktiv || !this.nachLoad || this.weckerPlan) return;
    this.weckerPlan = this.u.zeitgeber(() => {
      this.weckerPlan = null;
      if (!this.aktiv) return;
      if (this.weckerAb) this.weckerAb();
      this.weckerAb = null;
      const w = this.u.wecker();
      if (w) this.weckerAb = w.melde(this.abo, [...this.schattenwurzeln]);
    }, 0);
  }

  // Ein Anlass des Weckers (oder ein grosser Attributwechsel): ein Netz-Durchgang wird vorgemerkt.
  private anlass(): void {
    if (!this.aktiv || !this.nachLoad || this.u.verborgen()) return;
    this.letzterAnlass = this.u.jetzt();
    if (!this.netzVorgemerkt) this.aeltesterAnlass = this.letzterAnlass;
    this.netzVorgemerkt = true;
    this.planeNetz();
  }

  // Ein Zeitgeber fuer beides: wartet ein Anlass, gilt seine Frist (Ruhe, Hoechstwartezeit), sonst der Grundtakt. Immer mit dem Mindestabstand der Bremse.
  private warteNetz(): number {
    return naechsterDurchgang(
      this.u.jetzt(),
      this.letzterAnlass,
      this.netzVorgemerkt ? this.letztesEnde : Math.max(this.letztesEnde, this.startZeit),
      this.letzteDauer,
      this.netzVorgemerkt ? this.aeltesterAnlass : Number.POSITIVE_INFINITY,
      this.grundMs,
    );
  }

  private planeNetz(): void {
    if (!this.aktiv || !this.nachLoad || this.netzLaeuft) return;
    if (this.netzTimer) {
      // Ein Anlass kuerzt die Frist des Grundtakts.
      if (!this.netzTimerGrund || !this.netzVorgemerkt) return;
      this.netzTimer();
      this.netzTimer = null;
    }
    const warte = this.warteNetz();
    if (!Number.isFinite(warte)) return;
    this.netzTimerGrund = !this.netzVorgemerkt;
    this.netzTimer = this.u.zeitgeber(() => {
      this.netzTimer = null;
      this.netzDran();
    }, warte);
  }

  private netzDran(): void {
    if (!this.aktiv || this.netzLaeuft) return;
    // Verborgen: keiner, auch kein Grundtakt. Der Anlass beim Sichtbarwerden (visibilitychange) stellt den Zeitgeber neu.
    if (this.u.verborgen()) return;
    if (this.warteNetz() > 0) return this.planeNetz();
    this.netzVorgemerkt = false;
    this.aeltesterAnlass = Number.POSITIVE_INFINITY;
    this.netzLaeuft = true;
    this.netzMs = 0;
    this.netzW = 0;
    this.netzI = 0;
    this.netzListen = [];
    for (const w of this.u.wurzeln()) {
      try {
        this.netzListen.push(w.querySelectorAll('*'));
      } catch {
        // Wurzel nicht lesbar: auslassen
      }
    }
    this.plane();
  }

  private endeNetz(): void {
    this.netzLaeuft = false;
    this.netzListen = [];
    this.letztesEnde = this.u.jetzt();
    this.letzteDauer = this.netzMs;
    this.r.beiDurchgang?.(this.netzMs);
    this.planeNetz();
  }

  // ---------- Schlange ----------

  private naechster(): Element | null {
    const el = this.schnell.pop();
    if (el) {
      this.schnellMenge.delete(el);
      return el;
    }
    for (let k = this.abstieg.pop(); k; k = this.abstieg.pop()) {
      this.abstiegMenge.delete(k);
      if (!ABSTIEG_NIE.has(k.localName)) for (const c of Array.from(k.children)) this.steigeAb(c);
      if (!UEBERSPRINGEN.has(k.localName)) return k;
    }
    while (this.netzLaeuft && this.netzW < this.netzListen.length) {
      const liste = this.netzListen[this.netzW]!;
      if (this.netzI < liste.length) {
        const x = liste[this.netzI++]!;
        if (UEBERSPRINGEN.has(x.localName)) continue;
        return x;
      }
      this.netzW++;
      this.netzI = 0;
    }
    return null;
  }

  private pruefe(el: Element): void {
    if (!el.isConnected) return;
    const v = this.r.verfolgung(el);
    if (v === 'andere') return;
    const wert = v === 'eigen' ? this.r.lesenOhneEigen(el) : this.u.lesen(el);
    this.gelesenSeit++;
    if (wert === null) return;
    const schluessel = this.r.schluessel(wert);
    if (v === 'klasse' || v === 'eigen') {
      if (schluessel !== this.r.gemerkterWert(el)) this.r.geaendert(el, schluessel);
    } else if (schluessel !== '') this.r.gefunden(el);
  }

  private plane(): void {
    if (this.timer || !this.aktiv || !(this.schnell.length || this.abstieg.length || this.netzLaeuft)) return;
    this.timer = this.u.zeitgeber(() => {
      this.timer = null;
      this.scheibe();
    }, 0);
  }

  private scheibe(): void {
    if (!this.aktiv) return;
    const t0 = this.u.jetzt();
    while (this.aktiv && this.u.jetzt() - t0 < SCHEIBE_MS) {
      const el = this.naechster();
      if (!el) break;
      this.pruefe(el);
    }
    if (!this.aktiv) return;
    if (this.netzLaeuft) this.netzMs += this.u.jetzt() - t0;
    if (this.gelesenSeit) {
      const n = this.gelesenSeit;
      this.gelesenSeit = 0;
      this.r.beiAngesehen?.(n);
    }
    if (this.netzLaeuft && this.netzW >= this.netzListen.length) this.endeNetz();
    this.plane();
  }

  stopp(): void {
    this.aktiv = false;
    this.schnell = [];
    this.schnellMenge = new Set();
    this.abstieg = [];
    this.abstiegMenge = new Set();
    this.aeltesterAnlass = Number.POSITIVE_INFINITY;
    this.netzListen = [];
    this.netzLaeuft = false;
    this.netzVorgemerkt = false;
    for (const t of [this.timer, this.netzTimer, this.weckerPlan, this.weckerAb, this.zeigerBild, this.anlassAb]) {
      try {
        t?.();
      } catch {
        // egal
      }
    }
    this.timer = this.netzTimer = this.weckerPlan = this.weckerAb = this.zeigerBild = this.anlassAb = null;
    this.zeigerZiel = null;
    for (const l of this.horcher.values()) {
      try {
        l();
      } catch {
        // egal
      }
    }
    this.horcher.clear();
    this.gelesenSeit = 0;
  }

  // Nach einer Pause wieder erlauben: Horcher und Wecker neu, und ein Durchgang holt nach, was die Pause verpasst hat.
  erlaube(): void {
    this.aktiv = true;
    if (!this.nachLoad) return;
    this.horcheAn(null);
    this.horcheAnlassAn();
    for (const w of this.schattenwurzeln) this.horcheAn(w);
    this.meldeWecker();
    this.letzterAnlass = this.u.jetzt();
    this.aeltesterAnlass = this.letzterAnlass;
    this.netzVorgemerkt = true;
    this.planeNetz();
  }
}
