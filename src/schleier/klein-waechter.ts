// Klein-Waechter (Regel R6-A): ein Element, das nur wegen Kleinheit ohne Pruefung `frei` wurde, gilt nur, solange es klein ist. Waechst es
// (Stil, Klasse, width und height, Elternelement, Umstecken, transform, Vollbild, Eigengroesse), wird das Urteil verworfen und das Element
// wie ein neues, ungeprueftes bewertet. Der Waechter beobachtet dafuer jedes klein-freie Element und meldet sich beim Schleier zurueck.
//
// Wege:
// 1. ResizeObserver: meldet Layoutaenderungen (Stil, Klasse, Attribute, Eltern) nach dem Layout, vor dem Malen desselben Bildes.
// 2. Lagewecker: solange er wach ist, holt sich der Waechter in jedem Bild (`jeBild`, im rAF, also vor Layout und vor jeder Auslieferung des
//    ResizeObserver) ueber seinen Anker (unobserve und observe, hoechstens einmal je Bild) einen Rueckruf nach dem Layout DESSELBEN Bildes und
//    prueft dort alle Elemente. Das deckt auch transform und Aenderungen im rAF-Rueckruf der Seite. Zwischen dem Aufwachen des Weckers und seinem
//    ersten Bild (`beiAnlass(schlief)`, hoechstens eine Bildlaenge je Aufwachen) ist noch nichts gedeckt: dann prueft der Waechter sofort und
//    synchron. `beiAnlass` beobachtet NIE neu: im Mikrotask des MutationObserver kann gerade ein ResizeObserver ausliefern, die frische
//    Beobachtung des Ankers (Tiefe 1) wuerde dann uebersprungen und der Browser meldete "ResizeObserver loop completed" an das Fenster.
//    Aus demselben Grund beginnt auch `melde` die Beobachtung (observe) nie sofort: das Element ist sofort angemeldet (jeder Durchgang prueft es,
//    auch `beiAnlass` vor dem rAF), observe folgt fuer alle neu angemeldeten Elemente und den Anker in EINEM rAF. Dort liegt es vor dem Layout und
//    vor der Auslieferung des Beobachters, die erste Auslieferung (jede neue Beobachtung liefert einmal) kommt im selben Bild nach dem Layout.
// 3. Netz: alle KLEIN_NETZ_MS ein Durchgang (faengt, was keinen Wecker ausloest, zum Beispiel die Web Animations API).
//
// Je Durchgang kostet ein Element nur getBoundingClientRect (und die Eigengroesse). Ohne klein-freie Elemente laeuft nichts.
//
// Reine Logik ohne Browser-Globale: die Umgebung (Beobachter, Zeitgeber, Wecker) wird hereingereicht, die Browser-Umgebung steht in schleier.ts.

import type { Abonnent } from './lagewecker';

export const KLEIN_NETZ_MS = 500;
// Deckel je Bild: ein Durchgang ueber alle gemeldeten Elemente (Anlass, Bild, Netz) prueft hoechstens so viele Elemente, reihum mit einem Zeiger.
// Bis zu dieser Zahl gemeldeter Elemente prueft jeder Durchgang alle, in der Reihenfolge der Anmeldung. Darueber wird eine angeforderte Runde
// immer zu Ende gefuehrt (je Bild ein Schritt, auch bei schlafendem Wecker), bis jedes Element seit der Anforderung einmal geprueft wurde.
export const KLEIN_JE_BILD_MAX = 400;

// Ist das Element (noch) klein? (a) Eigengroesse beide Kanten groesser 0 und unter der Grenze: klein. (b) Eine Kante des Rechtecks unter 1
// Bildpunkt (auch 0): nichts dargestellt, das Urteil bleibt und der Waechter beobachtet weiter. (c) Sonst klein genau dann, wenn beide Kanten
// unter der Grenze liegen (nur EINE kleine Kante reicht nicht, wie in `istKlein`). Folge: jeder Weg in `urteilFreiKlein` (Kleinregel der
// Erstbewertung oder Groesse unter 1 Bildpunkt) ergibt unmittelbar danach klein, es gibt keine Schleife aus Urteil und Neubewertung.
// Ein Bild ohne Eigengroesse (SVG ohne width und height) hat Eigengroesse 0: dann zaehlt nur das Rechteck.
export function nochKleinNach(eigenB: number, eigenH: number, rectB: number, rectH: number, grenze: number): boolean {
  if (eigenB > 0 && eigenH > 0 && eigenB < grenze && eigenH < grenze) return true;
  if (rectB < 1 || rectH < 1) return true;
  return rectB < grenze && rectH < grenze;
}

export interface GroessenBeobachter {
  observe(el: Element): void;
  unobserve(el: Element): void;
  disconnect(): void;
}

export interface WeckerAnschluss {
  melde(a: Abonnent, wurzeln?: readonly object[]): () => void;
}

export interface KleinUmgebung {
  // Gemeinsamer Groessenbeobachter; der Rueckruf kommt nach dem Layout. null: nicht verfuegbar (dann tragen Wecker und Netz allein).
  // `ziele` (wahlfrei): die Elemente, deren Groesse sich geaendert hat; sie werden ohne Deckel geprueft.
  beobachter(fn: (ziele?: readonly Element[]) => void): GroessenBeobachter | null;
  // Wiederkehrender Zeitgeber; gibt die Loesung zurueck.
  intervall(fn: () => void, ms: number): () => void;
  verborgen(): boolean;
  wecker(): WeckerAnschluss;
  // Schattenwurzeln, in denen das Element liegt (der Wecker sieht ihre Mutationen sonst nicht).
  wurzeln(el: Element): readonly object[];
  // Dauerhaft mitbeobachteter Anker mit Kasten (das Wurzelelement): ueber ihn kommt der Rueckruf nach dem Layout auch dann, wenn alle
  // angemeldeten Elemente keinen Kasten haben (display none, 0 mal 0; dort meldet der Beobachter nach observe nichts). null: kein Anker.
  anker(): Element | null;
  // rAF: die Beobachtung neu angemeldeter Elemente (und des Ankers) beginnt erst dort, nie im Aufruf von `melde` (siehe dort).
  bild(fn: () => void): number;
  bildAb(handle: number): void;
}

export interface KleinHaken {
  nochKlein(el: Element): boolean;
  gewachsen(el: Element): void;
  // false: Erweiterungs-Kontext tot oder Schleier abgebaut.
  lebt(): boolean;
  // Testhaken und Status: Zahl der angemeldeten Elemente und jeder Durchgang.
  beiZahl?(n: number): void;
  beiDurchgang?(): void;
}

export class KleinWaechter {
  private readonly els = new Set<Element>();
  private readonly wurzelnBekannt = new Set<object>();
  private beob: GroessenBeobachter | null = null;
  private ankerEl: Element | null = null;
  // Angemeldet, aber noch nicht beobachtet (observe folgt im naechsten rAF); der Anker steht nach dem ersten rAF dauerhaft unter Beobachtung.
  private readonly vorgemerkt = new Set<Element>();
  private ankerBeobachtet = false;
  private bildH: number | null = null;
  // Runde ueber mehr als KLEIN_JE_BILD_MAX Elemente: Rest der Runde (ab restPos) und offener Bildrueckruf der Fortsetzung.
  private rest: Element[] = [];
  private restPos = 0;
  private letzter: Element | null = null;
  private eigeneAnforderung = false;
  private schrittSeitAnforderung = true;
  // Einheitstests: wie oft eine Runde gebaut wurde.
  rundenGebaut = 0;
  private rundeH: number | null = null;
  private netzAb: (() => void) | null = null;
  private weckerAb: (() => void) | null = null;
  // Ein Rueckruf nach dem Layout ist angefordert und noch nicht gekommen; `sperreBei` ist die Bildnummer der Anforderung.
  private sperre = false;
  private sperreBei = 0;
  private bildNr = 0;
  // Der Wecker ist wach und hat sein erstes Bild gehabt: `jeBild` holt jetzt in jedem Bild den Rueckruf nach dem Layout.
  private gedeckt = false;
  // Einheitstests und Testhaken: Zahl der Durchgaenge (alle angemeldeten Elemente einmal geprueft).
  durchgaenge = 0;

  private readonly u: KleinUmgebung;
  private readonly haken: KleinHaken;

  constructor(u: KleinUmgebung, haken: KleinHaken) {
    this.u = u;
    this.haken = haken;
  }

  get beobachtet(): number {
    return this.els.size;
  }

  hat(el: Element): boolean {
    return this.els.has(el);
  }

  // Meldet ein klein-freies Element an (mehrfaches Anmelden ist unschaedlich).
  melde(el: Element): void {
    if (this.els.has(el)) return;
    this.els.add(el);
    const erst = this.els.size === 1;
    if (erst) {
      this.gedeckt = false;
      try {
        this.beob = this.u.beobachter(this.beiGroesse);
      } catch {
        this.beob = null;
      }
      this.netzAb = this.u.intervall(this.netz, KLEIN_NETZ_MS);
      try {
        this.ankerEl = this.u.anker();
      } catch {
        this.ankerEl = null;
      }
      this.ankerBeobachtet = false;
    }
    this.vorgemerkt.add(el);
    if (this.restPos < this.rest.length) this.rest.push(el); // waehrend einer Runde neu gemeldet: kommt in derselben Runde dran
    this.planeBeobachtung();
    let neu = false;
    try {
      for (const w of this.u.wurzeln(el)) {
        if (!this.wurzelnBekannt.has(w)) {
          this.wurzelnBekannt.add(w);
          neu = true;
        }
      }
    } catch {
      // egal
    }
    if (erst || neu) this.registriereWecker();
    this.haken.beiZahl?.(this.els.size);
  }

  // Ein rAF fuer alle neu angemeldeten Elemente. Hidden Dokument: der rAF kommt erst im naechsten sichtbaren Bild, bis dahin tragen Netz und
  // Wecker (beides ruht bei verborgenem Dokument ohnehin).
  private planeBeobachtung(): void {
    if (this.bildH !== null) return;
    try {
      this.bildH = this.u.bild(() => {
        this.bildH = null;
        this.beobachteVorgemerkte();
      });
    } catch {
      this.bildH = null;
      this.beobachteVorgemerkte(); // ohne rAF geht es nicht anders
    }
  }

  private beobachteVorgemerkte(): void {
    const el = [...this.vorgemerkt];
    this.vorgemerkt.clear();
    if (!this.beob) return;
    try {
      if (this.ankerEl && !this.ankerBeobachtet) {
        this.ankerBeobachtet = true;
        this.beob.observe(this.ankerEl);
      }
    } catch {
      // egal: Wecker und Netz tragen weiter
    }
    for (const x of el) {
      if (!this.els.has(x)) continue;
      try {
        this.beob.observe(x);
      } catch {
        // egal: Wecker und Netz tragen weiter
      }
    }
  }

  // Meldet ein Element ab (Urteil verworfen, Element aufgeraeumt). Ohne angemeldete Elemente ruht alles.
  vergiss(el: Element): void {
    if (!this.els.delete(el)) return;
    this.vorgemerkt.delete(el);
    try {
      this.beob?.unobserve(el);
    } catch {
      // egal
    }
    this.haken.beiZahl?.(this.els.size);
    if (!this.els.size) this.stoppe();
  }

  // Pause, Ausnahme, Abbau: Beobachter trennen, Zeitgeber loeschen, Abonnement am Wecker loesen. Ein spaeteres `melde` startet neu.
  stoppe(): void {
    const hatteElemente = this.els.size > 0;
    try {
      this.beob?.disconnect();
    } catch {
      // egal
    }
    this.beob = null;
    this.ankerEl = null;
    this.ankerBeobachtet = false;
    this.vorgemerkt.clear();
    this.rest = [];
    this.restPos = 0;
    this.letzter = null;
    this.schrittSeitAnforderung = true;
    if (this.rundeH !== null) {
      try {
        this.u.bildAb(this.rundeH);
      } catch {
        // egal
      }
      this.rundeH = null;
    }
    if (this.bildH !== null) {
      try {
        this.u.bildAb(this.bildH);
      } catch {
        // egal
      }
      this.bildH = null;
    }
    try {
      this.netzAb?.();
    } catch {
      // egal
    }
    this.netzAb = null;
    try {
      this.weckerAb?.();
    } catch {
      // egal
    }
    this.weckerAb = null;
    this.els.clear();
    this.wurzelnBekannt.clear();
    this.sperre = false;
    this.gedeckt = false;
    if (hatteElemente) this.haken.beiZahl?.(0);
  }

  // Prueft ein einzelnes Element (zum Beispiel nach einem Ereignis der Eigengroesse).
  pruefe(el: Element): void {
    if (!this.els.has(el)) return;
    try {
      if (!this.haken.nochKlein(el)) this.haken.gewachsen(el);
    } catch {
      // egal
    }
  }

  // Der Wecker bekommt jedes Mal ein neues Abonnement, wenn eine neue Schattenwurzel dazukommt (seine Wurzeln stehen bei der Anmeldung fest).
  // Erst anmelden, dann das alte loesen, damit der Wecker dazwischen nicht alles abbaut.
  private registriereWecker(): void {
    const alt = this.weckerAb;
    const abo: Abonnent = {
      lebt: () => this.els.size > 0 && this.haken.lebt(),
      jeBild: () => this.beiBild(),
      beiAnlass: (schlief) => this.beiAnlass(schlief),
    };
    try {
      this.weckerAb = this.u.wecker().melde(abo, [...this.wurzelnBekannt]);
    } catch {
      this.weckerAb = null;
    }
    try {
      alt?.();
    } catch {
      // egal
    }
  }

  private readonly beiGroesse = (ziele?: readonly Element[]): void => {
    this.sperre = false;
    this.eigeneAnforderung = false;
    // Gemeldete Groessenaenderungen einzelner Elemente: ohne Deckel.
    // Erst die gemeldeten Ziele (der Anker ist keins), sofort und ohne Deckel; danach immer der gedeckelte Schritt der Runde. Bis KLEIN_JE_BILD_MAX
    // Elemente ist das der volle Durchgang wie vor dem Deckel (er schliesst die Ziele ein, sie werden dann nicht doppelt geprueft).
    let geprueft: Set<Element> | undefined;
    if (ziele && this.els.size > KLEIN_JE_BILD_MAX) {
      geprueft = new Set();
      for (const z of ziele) {
        if (z !== this.ankerEl && this.els.has(z) && !geprueft.has(z)) {
          geprueft.add(z);
          this.pruefe(z);
        }
      }
    }
    this.teilDurchgang(false, geprueft);
  };

  // Das Netz fordert eine volle Runde an: bis KLEIN_JE_BILD_MAX Elemente in einem Zug wie bisher, darueber laeuft sie ueber die Bilder.
  private readonly netz = (): void => {
    if (!this.els.size || this.u.verborgen()) return;
    if (this.els.size <= KLEIN_JE_BILD_MAX) return this.teilDurchgang(false); // voller Durchgang, verwirft eine alte Runde
    this.fordereRunde();
    this.planeRunde();
  };

  // Je Bild, solange der Wecker wach ist. Normal holt sich der Waechter einen Rueckruf nach dem Layout dieses Bildes. Kam auf eine frueher
  // gestellte Anforderung keiner (das angeforderte Element hat keinen Kasten), wird direkt geprueft.
  // Ein Anlass des Weckers (Mikrotask einer Mutation oder eines Weck-Ereignisses). Schlief der Wecker, ist bis zu seinem ersten Bild nichts gedeckt.
  // Dann wird sofort und synchron geprueft (ein erzwungenes Layout, hoechstens eine Bildlaenge je Aufwachen): so steht eine Aenderung im
  // rAF-Rueckruf der Seite im selben Bild nicht offen. Ist der Wecker schon im Bildtakt (`gedeckt`), prueft `jeBild` nach dem Layout.
  private beiAnlass(schlief: boolean): void {
    if (schlief) this.gedeckt = false;
    if (this.gedeckt) return;
    this.teilDurchgang(true);
  }

  private beiBild(): void {
    this.gedeckt = true;
    this.bildNr++;
    if (this.sperre) {
      if (this.sperreBei >= this.bildNr - 1) return; // Rueckruf steht noch aus und kommt in diesem Bild
      this.sperre = false;
      this.teilDurchgang(false);
      return;
    }
    this.fordereNachLayout();
  }

  // Hoechstens einmal je Bild: unobserve und observe EINES verbundenen Elements loest den Rueckruf nach dem Layout aus.
  private fordereNachLayout(): boolean {
    if (this.sperre) return true;
    if (!this.beob || !this.els.size) return false;
    let ziel: Element | null = this.ankerEl?.isConnected ? this.ankerEl : null;
    if (!ziel) {
      // Ohne Anker: das erste verbundene angemeldete Element (ohne Kasten kommt dann kein Rueckruf, der Rueckfall in beiBild und das Netz tragen).
      for (const el of this.els) {
        if (el.isConnected) {
          ziel = el;
          break;
        }
      }
    }
    if (!ziel) return false;
    this.sperre = true;
    this.sperreBei = this.bildNr;
    try {
      this.beob.unobserve(ziel);
      this.beob.observe(ziel);
    } catch {
      this.sperre = false;
    }
    return this.sperre;
  }

  // Beginnt eine Runde: jedes gemeldete Element kommt einmal dran, reihum ab dem Zeiger (dem Element nach dem zuletzt geprueften). Laeuft noch eine
  // Runde, kommen die Elemente, die in ihr schon dran waren, hinten an: seit dieser Anforderung wird jedes einmal geprueft.
  private fordereRunde(): void {
    // Zwei Anforderungen ohne Schritt dazwischen: die zweite tut nichts (die Runde steht schon).
    if (!this.schrittSeitAnforderung) return;
    this.schrittSeitAnforderung = false;
    this.rundenGebaut++;
    if (this.restPos < this.rest.length) {
      const offen = new Set(this.rest.slice(this.restPos));
      this.rest = this.rest.slice(this.restPos);
      this.restPos = 0;
      for (const el of this.els) if (!offen.has(el)) this.rest.push(el);
      return;
    }
    const alle = [...this.els];
    let s = this.letzter ? alle.indexOf(this.letzter) + 1 : 0;
    if (s <= 0) s = 0;
    if (s >= alle.length) s = 0;
    this.rest = alle.slice(s).concat(alle.slice(0, s));
    this.restPos = 0;
  }

  // Ein Durchgang nach Anlass, Bild oder Netz. Bis KLEIN_JE_BILD_MAX Elemente: alle, wie immer. Darueber ein Schritt der Runde; `neu`: erst eine neue
  // Runde anfordern (Anlass), sonst die laufende fortsetzen oder eine beginnen (Bild).
  private teilDurchgang(neu: boolean, schonGeprueft?: ReadonlySet<Element>): void {
    if (!this.els.size) return;
    if (this.els.size <= KLEIN_JE_BILD_MAX) {
      this.rest = [];
      this.restPos = 0;
      this.schrittSeitAnforderung = true; // die Runde ist verworfen: die naechste Anforderung ueber dem Deckel baut neu
      return this.pruefeAlle();
    }
    if (neu || this.restPos >= this.rest.length) this.fordereRunde();
    this.schritt(schonGeprueft);
    this.planeRunde();
  }

  private schritt(schonGeprueft?: ReadonlySet<Element>): void {
    this.schrittSeitAnforderung = true;
    this.durchgaenge++;
    try {
      this.haken.beiDurchgang?.();
    } catch {
      // egal
    }
    let n = 0;
    while (this.restPos < this.rest.length && n < KLEIN_JE_BILD_MAX) {
      const el = this.rest[this.restPos++]!;
      if (!this.els.has(el) || schonGeprueft?.has(el)) continue; // abgemeldet oder in diesem Rueckruf schon geprueft: kein Platz im Deckel
      n++;
      this.letzter = el;
      try {
        if (!this.haken.nochKlein(el)) this.haken.gewachsen(el);
      } catch {
        // ein Element stoert die anderen nicht
      }
    }
    if (this.restPos >= this.rest.length) {
      this.rest = [];
      this.restPos = 0;
    }
  }

  // Bleibt ein Rest der Runde, laeuft er im naechsten Bild weiter (hoechstens ein offener Rueckruf), auch wenn der Wecker schlaeft. Der Schritt
  // geschieht im Rueckruf nach dem Layout (ueber den Anker), ohne Beobachter direkt im rAF.
  private planeRunde(): void {
    if (this.rundeH !== null || this.restPos >= this.rest.length) return;
    try {
      this.rundeH = this.u.bild(() => {
        this.rundeH = null;
        if (!this.els.size || this.restPos >= this.rest.length) return;
        if (this.eigeneAnforderung && this.sperre) {
          // Der eigene Rueckruf nach dem Layout kam nicht (der Anker hat keinen Kasten): direkt weiter.
          this.sperre = false;
          this.eigeneAnforderung = false;
          return this.teilDurchgang(false);
        }
        this.eigeneAnforderung = !this.sperre;
        if (!this.fordereNachLayout()) this.teilDurchgang(false);
        else this.planeRunde(); // bis der Rueckruf den Schritt gemacht hat, bleibt ein Rueckruf offen
      });
    } catch {
      this.rundeH = null;
    }
  }

  private pruefeAlle(): void {
    if (!this.els.size) return;
    this.durchgaenge++;
    try {
      this.haken.beiDurchgang?.();
    } catch {
      // egal
    }
    for (const el of [...this.els]) {
      if (!this.els.has(el)) continue;
      try {
        if (!this.haken.nochKlein(el)) this.haken.gewachsen(el);
      } catch {
        // ein Element stoert die anderen nicht
      }
    }
  }
}
