// Ansicht der Zensur-Presets (ZENSUR-PRESETS-BAUPLAN, Abschnitt Oberflaeche): Karten in vier Gruppen mit kleiner schematischer Vorschau,
// gemeinsam fuer Einstellungsseite und Einstieg (kompakt), dazu die Vorschau-Figur fuer die Zeile im Popup. Farben nur aus werte.ts.
// Die Vorschau ist eine stilisierte Figur (nichts Explizites): Kopf, Augenlinie, Oberkoerper, Unterkoerper mit der Behandlung des Presets.
import { FARBEN } from './design/werte';
import { presetDefFuerKennung, presetKatalog, waehlbarAus } from '../preset-def.ts';
import { CUSTOM_ID, CUSTOM_NAME, CUSTOM_STANDARD, GRUPPEN, GRUPPEN_NAMEN, customKennung, presetFuerPack, pruefeCustom, type AnyKennung, type Behandlung, type Preset, type PresetKennung } from '../presets.ts';
import { BAUKASTEN_TEXTE, PACK_STILE_TEXTE, SCHAU_TEXTE } from './bedienung-texte.ts';
import { HINWEIS_WAHL_BLEIBT } from './gemeinsam.ts';
import { customZeilenSichtbar } from './baukasten.ts';
import { bleibtKarte, freieKartenOhnePack, gruppenMitPack, packGruppenOhnePack } from './preset-texte.ts';
import { baueZeichen } from './bausteine/zeichen.ts';

const F = FARBEN;

// Bereiche der Figur (viewBox 0 0 60 72)
const KOPF = [20, 5, 20, 20] as const;
const AUGEN = [21, 12, 18, 5] as const;
const BRUST = [17, 33, 26, 13] as const;
const UNTEN = [17, 49, 26, 14] as const;
const PERSON = [12, 3, 36, 64] as const;

type Rechteck = readonly [number, number, number, number];

function wortBalken(r: Rechteck): string {
  const [x, y, w, h] = r;
  const bh = Math.max(2, Math.round(h * 0.28));
  return `<rect x="${x + w * 0.2}" y="${y + (h - bh) / 2}" width="${w * 0.6}" height="${bh}" rx="${bh / 2}" fill="${F['rosa-300']}"/>`;
}

function mosaik(r: Rechteck, unterlage = false): string {
  const [x, y, w, h] = r;
  const z = 4;
  const farben = [F['rosa-300'], F['lav-200'], F['rosa-200'], F['pfirsich-200']];
  let s = '';
  for (let j = 0; j * z < h; j++) {
    for (let i = 0; i * z < w; i++) {
      s += `<rect x="${x + i * z}" y="${y + j * z}" width="${Math.min(z, w - i * z)}" height="${Math.min(z, h - j * z)}" fill="${farben[(i * 3 + j * 5) % farben.length]}"/>`;
    }
  }
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${F['rosa-500']}" stroke-width="1.2"/>`;
  if (unterlage) s += `<rect x="${x + w * 0.12}" y="${y + h * 0.3}" width="${w * 0.76}" height="${h * 0.4}" rx="2" fill="${F.etikett}" opacity="0.75"/>`;
  return s;
}

function weichzeichner(r: Rechteck, id: string): string {
  const [x, y, w, h] = r;
  return `<defs><filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter></defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${F['rosa-300']}" filter="url(#${id})"/>`;
}

function schwarz(r: Rechteck): string {
  const [x, y, w, h] = r;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${F.etikett}"/>`;
}

function miasGesicht(): string {
  const [x, y, w, h] = KOPF;
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${F['rosa-500']}" stroke="${F['rosa-700']}" stroke-width="1.4"/>` +
    `<circle cx="${x + w * 0.32}" cy="${y + h * 0.42}" r="2.1" fill="${F.weiss}"/><circle cx="${x + w * 0.68}" cy="${y + h * 0.42}" r="2.1" fill="${F.weiss}"/>` +
    `<path d="M${x + w * 0.32} ${y + h * 0.7} Q${x + w * 0.5} ${y + h * 0.86} ${x + w * 0.68} ${y + h * 0.7}" fill="none" stroke="${F.weiss}" stroke-width="1.4" stroke-linecap="round"/>`
  );
}

// Sticker: deckende Pastell-Flaeche mit pinkem Rahmen und einem kleinen Herz-Sticker mittig (nur Farben aus werte.ts). `ton` waehlt den Pastellton.
const STICKER_TOENE = ['rosa-200', 'lav-200', 'pfirsich-200'] as const;
function stickerFlaeche(r: Rechteck, ton: number): string {
  const [x, y, w, h] = r;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const k = Math.min(w, h) * 0.5; // Groesse des Herzens
  const herz = `M${cx} ${cy + k * 0.42} C${cx - k * 0.75} ${cy - k * 0.1} ${cx - k * 0.45} ${cy - k * 0.55} ${cx} ${cy - k * 0.2} C${cx + k * 0.45} ${cy - k * 0.55} ${cx + k * 0.75} ${cy - k * 0.1} ${cx} ${cy + k * 0.42}Z`;
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${F[STICKER_TOENE[ton % STICKER_TOENE.length]!]}"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${F['rosa-500']}" stroke-width="1.2"/>` +
    `<path d="${herz}" fill="${F['rosa-500']}" stroke="${F.weiss}" stroke-width="1"/>`
  );
}

function flaeche(b: Behandlung, r: Rechteck, id: string, ton = 0): string {
  switch (b) {
    case 'mosaik':
      return mosaik(r);
    case 'mosaik-wort':
      return mosaik(r, true) + wortBalken(r);
    case 'blur':
      return weichzeichner(r, id);
    case 'schwarz':
    case 'balken':
      return schwarz(r);
    case 'schwarz-wort':
      return schwarz(r) + wortBalken(r);
    case 'mia-gesicht':
      return miasGesicht();
    case 'sticker':
      return stickerFlaeche(r, ton);
  }
}

// SVG-Vorschau eines Presets. `id` macht die Filter-Kennung eindeutig (mehrere Vorschauen in einer Seite).
export function presetVorschau(preset: AnyKennung, id = 'p'): string {
  const d = presetDefFuerKennung(preset);
  // Die Kennung einer Mischung (E6a) traegt Doppelpunkte: in den Filter-Kennungen nur Buchstaben, Ziffern und Striche.
  const kenn = preset.replace(/[^A-Za-z0-9_-]/g, '-');
  const fig =
    `<rect x="14" y="30" width="32" height="38" rx="12" fill="${F['rosa-100']}" stroke="${F['rosa-300']}" stroke-width="1.2"/>` +
    `<circle cx="30" cy="15" r="11" fill="${F['rosa-200']}" stroke="${F['rosa-300']}" stroke-width="1.2"/>`;
  let ueber = '';
  if (d.person) {
    ueber = flaeche(d.koerper!, PERSON, `${id}-f-${kenn}`);
  } else {
    // Zensurbalken: der Kopf bleibt (Gesicht nur mit Face an), nur die Augen bekommen den Balken.
    if (d.gesicht && d.augen !== 'balken-immer') ueber += flaeche(d.gesicht, KOPF, `${id}-f-${kenn}-k`, 1);
    if (d.augen === 'balken-immer') ueber += schwarz(AUGEN);
    if (d.koerper) ueber += flaeche(d.koerper, BRUST, `${id}-f-${kenn}-b`, 0) + flaeche(d.koerper, UNTEN, `${id}-f-${kenn}-u`, 2);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 72" width="60" height="72" aria-hidden="true" focusable="false">${fig}${ueber}</svg>`;
}

export interface KartenOptionen {
  // Name der Radiogruppe und Praefix der Feld-Kennungen (`<praefix>-<preset>`).
  name: string;
  praefix: string;
  kompakt?: boolean;
  // Kennung der Ueberschrift der ganzen Wahl (Radiogruppe), z. B. `stil-titel`: die vier Gruppen darin sind nur Gruppen mit eigener Ueberschrift.
  labelId: string;
  beiWahl: (p: Preset) => void;
  // Die Gruppe "Your own mix" mit der Karte "Custom" (E6b B1): nur die Einstellungsseite, das Interview bekommt sie nicht. Antippen ruft `beiCustom`.
  mitCustom?: boolean;
  beiCustom?: () => void;
  // Eine gesperrte Karte (ohne Pack) hat ein eigenes Bedienelement fuer die Schau (E6b B8 e), nie das Radio selbst. `ausloeser` ist dieses Bedienelement.
  // Die Karte Custom hat es ebenso (Demo S1): ihre Schau zeigt die gespeicherte Mischung (`beiCustomSchau`), sie schreibt nichts.
  beiSchau?: (preset: Preset, ausloeser: HTMLElement) => void;
  beiCustomSchau?: (ausloeser: HTMLElement) => void;
  // Jeder Tipp auf eine freie Karte, auch auf die schon gewaehlte (die loest kein `change` aus): beendet die Schau (B8 d).
  beiTipp?: () => void;
  // Look ohne Pack (Demo C1, P2 und R6): nur die Einstellungsseite fordert es an. Ohne Pack stehen oben die drei freien Karten (Gruppe "Classic") und darunter die Gruppe
  // "Needs the Mia Pack" mit den zehn Pack-Stilen (gesperrt, mit Schloss und Schau-Knopf); eine gespeicherte, ohne Pack nicht neu waehlbare Wahl steht angehakt und gesperrt in ihrer
  // Gruppe mit dem Satz "You keep this style ...". Mit Pack gelten die Gruppen wie heute. Ohne die Angabe (Interview) bleibt alles wie vor der Demo.
  demo?: boolean;
}

export interface Karten {
  // Zeichnet die Auswahl: `aktuell` ist das gespeicherte Preset, `miaPack` ob die Mia-Presets frei sind, `mitSticker` ob das Pack Sticker mitbringt.
  // `custom`: die gespeicherte Mischung (das Kartenbild von Custom ist die Strichfigur der Mischung, die gilt, und folgt jeder Aenderung).
  // `packDa`: irgendein Pack ist gespeichert (Demo): ohne Pack sind nur Mosaic, Blur und Censor bars waehlbar, alle anderen Karten und Custom sind `disabled` (mit Schau-Knopf).
  // Angehakt bleibt, was gilt (`presetFuerPack`): eine gespeicherte, nicht waehlbare Wahl (zum Beispiel Whole person ohne Pack) steht angehakt UND `disabled` da (R6).
  aktualisiere(aktuell: PresetKennung, miaPack: boolean, mitSticker: boolean, custom: unknown, packDa: boolean): void;
  felder: ReadonlyMap<PresetKennung, HTMLInputElement>;
  // Der Platz direkt unter der Karte Custom (nur mit `mitCustom`, ein Geschwister des Hosts, der Host muss im Dokument stehen): hier stehen die drei Zeilen des Baukastens.
  customOrt: HTMLElement | null;
  // Die Bedienelemente der Schau je gesperrter Karte (nur sichtbar, solange die Karte gesperrt ist).
  schauKnoepfe: ReadonlyMap<PresetKennung, HTMLButtonElement>;
  // Demo (Option `demo`): der Satz R6 unter der angehakten, gesperrten Karte; sonst null. Wer ihn zeigt, sagt denselben Satz nicht noch einmal an anderer Stelle.
  bleibtSatz: HTMLElement | null;
}

function neu<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Baut die Karten in vier Gruppen in `host`. Die Karten sind Radios (Tastatur, Screenreader); Mia-Presets sind ohne Pack gesperrt, Sticker-Presets ohne Sticker im Pack.
export function baueKarten(host: HTMLElement, o: KartenOptionen): Karten {
  const felder = new Map<PresetKennung, HTMLInputElement>();
  const karten = new Map<Preset, HTMLLabelElement>();
  const schauKnoepfe = new Map<PresetKennung, HTMLButtonElement>();
  // Demo: die Huellen der Karten (zum Umhaengen zwischen den Gruppen), die Gruppen der Karten und die Schloesser.
  const huellen = new Map<string, HTMLElement>();
  const originale = new Map<string, { gruppe: HTMLElement; liste: HTMLElement }>();
  const schloesser = new Map<string, HTMLElement>();
  const schlossFuer = (kennung: string, box: HTMLElement): void => {
    if (!o.demo) return;
    const schloss = neu('span', 'preset-schloss');
    schloss.hidden = true;
    schloss.append(baueZeichen('schloss', true));
    box.append(schloss);
    schloesser.set(kennung, schloss);
  };
  host.classList.add('preset-wahl');
  // Eine einzige Radiogruppe (name gilt fuer alle zwoelf Karten), darin vier benannte Gruppen: so sagt der Screenreader "Auswahl 3 von 12".
  host.setAttribute('role', 'radiogroup');
  host.setAttribute('aria-labelledby', o.labelId);
  if (o.kompakt) host.classList.add('kompakt');
  for (const g of GRUPPEN) {
    const gruppe = neu('div', 'preset-gruppe');
    gruppe.setAttribute('role', 'group');
    const titelId = `${o.praefix}-gruppe-${g}`;
    const titel = neu('h3', 'preset-gruppe-titel', GRUPPEN_NAMEN[g]);
    titel.id = titelId;
    gruppe.setAttribute('aria-labelledby', titelId);
    const liste = neu('div', 'preset-liste');
    for (const d of presetKatalog().filter((p) => p.gruppe === g)) {
      const id = d.id as Preset; // der Katalog hat nur die zwoelf Presets (Custom steht nicht darin)
      const label = neu('label', 'preset-karte');
      const feld = neu('input');
      feld.type = 'radio';
      feld.name = o.name;
      feld.value = id;
      feld.id = `${o.praefix}-${id}`;
      const bild = neu('span', 'preset-bild');
      bild.innerHTML = presetVorschau(id, o.praefix);
      const text = neu('span', 'preset-text');
      text.append(neu('strong', undefined, d.name));
      // (kein Satz auf der Karte: er steht unter der Wahl)
      const box = neu('span', 'preset-box');
      box.append(bild, text);
      schlossFuer(id, box);
      label.append(feld, box);
      feld.addEventListener('click', () => o.beiTipp?.());
      feld.addEventListener('change', () => {
        if (feld.checked) o.beiWahl(id);
      });
      felder.set(id, feld);
      karten.set(id, label);
      // Gesperrt heisst: nicht waehlbar. Die Schau startet ein eigenes Bedienelement ueber der Karte (nicht im Label, nicht das Radio), mit klarem Namen.
      const huelle = neu('div', 'preset-huelle');
      huelle.append(label);
      if (o.beiSchau) {
        const schau = neu('button', 'preset-schau');
        schau.type = 'button';
        schau.hidden = true;
        schau.setAttribute('aria-label', SCHAU_TEXTE.kartenName(d.name));
        schau.addEventListener('click', () => o.beiSchau!(id, schau));
        schauKnoepfe.set(id, schau);
        huelle.append(schau);
      }
      liste.append(huelle);
      huellen.set(id, huelle);
    }
    gruppe.append(titel, liste);
    host.append(gruppe);
    originale.set(g, { gruppe, liste });
  }
  // Gruppe "Your own mix" mit der Karte "Custom" (E6b B1), in derselben Radiogruppe: der Vorleser sagt "13 von 13".
  let customOrt: HTMLElement | null = null;
  let customFeld: HTMLInputElement | null = null;
  let customBild: HTMLElement | null = null;
  let customStand = '';
  let customKarte: HTMLLabelElement | null = null;
  if (o.mitCustom) {
    const gruppe = neu('div', 'preset-gruppe preset-gruppe-custom');
    gruppe.setAttribute('role', 'group');
    const titelId = `${o.praefix}-gruppe-custom`;
    const titel = neu('h3', 'preset-gruppe-titel', BAUKASTEN_TEXTE.gruppe);
    titel.id = titelId;
    gruppe.setAttribute('aria-labelledby', titelId);
    const liste = neu('div', 'preset-liste');
    const label = neu('label', 'preset-karte');
    const feld = neu('input');
    feld.type = 'radio';
    feld.name = o.name;
    feld.value = CUSTOM_ID;
    feld.id = `${o.praefix}-custom`;
    const bild = neu('span', 'preset-bild');
    const text = neu('span', 'preset-text');
    text.append(neu('strong', undefined, CUSTOM_NAME));
    const box = neu('span', 'preset-box');
    box.append(bild, text);
    schlossFuer(CUSTOM_ID, box);
    label.append(feld, box);
    feld.addEventListener('click', () => o.beiTipp?.());
    feld.addEventListener('change', () => {
      if (feld.checked) o.beiCustom?.();
    });
    const huelle = neu('div', 'preset-huelle');
    huelle.append(label);
    // Ohne Pack ist Custom nicht waehlbar und hat wie die anderen gesperrten Karten ein eigenes Bedienelement fuer die Schau (der Schau zeigt die gespeicherte Mischung).
    if (o.beiCustomSchau) {
      const schau = neu('button', 'preset-schau');
      schau.type = 'button';
      schau.hidden = true;
      schau.setAttribute('aria-label', SCHAU_TEXTE.kartenName(CUSTOM_NAME));
      schau.addEventListener('click', () => o.beiCustomSchau!(schau));
      schauKnoepfe.set(CUSTOM_ID, schau);
      huelle.append(schau);
    }
    customKarte = label;
    liste.append(huelle);
    huellen.set(CUSTOM_ID, huelle);
    originale.set('custom', { gruppe, liste });
    customOrt = neu('div', 'preset-custom-ort');
    customOrt.id = `${o.praefix}-custom-ort`;
    customOrt.hidden = true;
    gruppe.append(titel, liste);
    host.append(gruppe);
    // Die Zeilen stehen direkt unter der Gruppe (die Custom-Gruppe ist die letzte), aber ausserhalb der Radiogruppe der Karten: sie sind eigene Radiogruppen.
    host.after(customOrt);
    felder.set(CUSTOM_ID, feld);
    customFeld = feld;
    customBild = bild;
  }
  // ---------- Demo: die Gruppe "Needs the Mia Pack" und die Umordnung ohne Pack ----------
  const packListen = new Map<string, { gruppe: HTMLElement; liste: HTMLElement }>();
  let kasten: HTMLElement | null = null;
  let bleibtSatz: HTMLElement | null = null;
  let bleibtFeld: HTMLInputElement | null = null;
  let lage: 'mit' | 'ohne' | null = null;
  if (o.demo) {
    kasten = neu('div', 'preset-pack-kasten');
    kasten.hidden = true;
    const kopf = neu('h3', 'preset-pack-titel');
    kopf.id = `${o.praefix}-pack-titel`;
    const z = neu('span', 'preset-pack-zeichen');
    z.append(baueZeichen('schloss'));
    kopf.append(z, neu('span', undefined, PACK_STILE_TEXTE.titel));
    kasten.append(kopf);
    for (const g of packGruppenOhnePack()) {
      const gruppe = neu('div', 'preset-gruppe preset-gruppe-pack');
      gruppe.setAttribute('role', 'group');
      const titelId = `${o.praefix}-gruppe-${g.id}`;
      const titel = neu('h3', 'preset-gruppe-titel', g.name);
      titel.id = titelId;
      gruppe.setAttribute('aria-labelledby', titelId);
      const liste = neu('div', 'preset-liste');
      gruppe.append(titel, liste);
      kasten.append(gruppe);
      packListen.set(g.id, { gruppe, liste });
    }
    host.append(kasten);
    bleibtSatz = neu('p', 'hinweis preset-bleibt', HINWEIS_WAHL_BLEIBT);
    bleibtSatz.id = `${o.praefix}-wahl-bleibt`;
    bleibtSatz.hidden = true;
  }
  // Hangt die Karten in die Gruppen der Lage (`ohne`: Look ohne Pack). Nur bei einem Wechsel der Lage, damit der Fokus nicht ohne Not springt.
  function ordneLage(neueLage: 'mit' | 'ohne'): void {
    if (!kasten || lage === neueLage) return;
    lage = neueLage;
    // Ein umgehaengtes Element verliert den Fokus: wer ihn in einer Karte hatte (Radio oder Schau-Knopf), behaelt ihn danach auf demselben Element.
    const vorher = document.activeElement instanceof HTMLElement && host.contains(document.activeElement) ? document.activeElement : null;
    const ohne = neueLage === 'ohne';
    const plan = ohne ? [freieKartenOhnePack(), ...packGruppenOhnePack()] : gruppenMitPack();
    for (const g of plan) {
      const ziel = ohne && g.id !== 'klassisch' ? packListen.get(g.id) : originale.get(g.id);
      if (!ziel) continue;
      for (const k of g.kennungen) {
        const h = huellen.get(k);
        if (h) ziel.liste.append(h);
      }
      if (ohne && g.id !== 'klassisch') ziel.gruppe.hidden = ziel.liste.childElementCount === 0;
    }
    for (const [id, z] of originale) z.gruppe.hidden = ohne && id !== 'klassisch';
    kasten.hidden = !ohne;
    if (vorher && vorher.isConnected && document.activeElement !== vorher && !vorher.closest('[hidden]')) vorher.focus({ preventScroll: true });
  }
  // R6: der Satz steht unter der angehakten, gesperrten Karte (in ihrer Gruppe), ihr Feld beschreibt er auch fuer Vorleser.
  function zeichneBleibt(aktuell: PresetKennung, packDa: boolean): void {
    if (!bleibtSatz) return;
    const k = bleibtKarte(aktuell, packDa);
    bleibtFeld?.removeAttribute('aria-describedby');
    bleibtFeld = null;
    const huelle = k ? huellen.get(k) : undefined;
    const gruppe = huelle?.parentElement?.parentElement;
    if (!k || !gruppe) {
      bleibtSatz.hidden = true;
      return;
    }
    gruppe.append(bleibtSatz);
    bleibtSatz.hidden = false;
    bleibtFeld = felder.get(k as PresetKennung) ?? null;
    bleibtFeld?.setAttribute('aria-describedby', bleibtSatz.id);
  }
  return {
    felder,
    customOrt,
    schauKnoepfe,
    bleibtSatz,
    aktualisiere(aktuell, miaPack, mitSticker, custom, packDa) {
      const gilt = presetFuerPack(aktuell, miaPack, mitSticker);
      for (const [id, feld] of felder) {
        if (id === CUSTOM_ID) continue;
        // Custom (E6a) hat keine Karte unter diesen zwoelf: ist es gewaehlt, ist keine Karte angehakt (nie die von Mosaik).
        feld.checked = aktuell !== CUSTOM_ID && id === gilt;
        // Gesperrt heisst: nicht NEU waehlbar (`waehlbar`, Demo): Freischaltung fehlt, oder ohne Pack eine der neun Karten. Die Wirkung ist davon unberuehrt.
        const gesperrt = !waehlbarAus(id, packDa, miaPack, mitSticker);
        feld.disabled = gesperrt;
        karten.get(id as Preset)!.classList.toggle('gesperrt', gesperrt);
        const schau = schauKnoepfe.get(id as Preset);
        if (schau) schau.hidden = !gesperrt;
        const schloss = schloesser.get(id);
        if (schloss) schloss.hidden = !gesperrt;
      }
      if (customFeld) {
        customFeld.checked = aktuell === CUSTOM_ID;
        const customGesperrt = !waehlbarAus(CUSTOM_ID, packDa, miaPack, mitSticker);
        customFeld.disabled = customGesperrt;
        customKarte?.classList.toggle('gesperrt', customGesperrt);
        const customSchau = schauKnoepfe.get(CUSTOM_ID);
        if (customSchau) customSchau.hidden = !customGesperrt;
        const customSchloss = schloesser.get(CUSTOM_ID);
        if (customSchloss) customSchloss.hidden = !customGesperrt;
        // P4: die drei Zeilen stehen nur, solange Custom gespeichert ist (ohne Pack gesperrt, das entscheidet die Ansicht des Baukastens)
        if (customOrt) customOrt.hidden = !customZeilenSichtbar(aktuell);
        // Das Kartenbild ist die Strichfigur der Mischung, die gilt (E7 A5): ohne das Pack steht Mosaik an der Stelle des gesperrten Bausteins (bausteinweise wie
        // `presetFuerPack`), nicht der gespeicherte. Es folgt jeder Aenderung der Mischung und des Packs. Die Schau malt ihr eigenes Bild und ist davon unberuehrt.
        const kennung = presetFuerPack(customKennung(pruefeCustom(custom) ?? CUSTOM_STANDARD), miaPack, mitSticker);
        if (customBild && customStand !== kennung) {
          customStand = kennung;
          customBild.innerHTML = presetVorschau(kennung, o.praefix);
        }
      }
      if (o.demo) {
        ordneLage(packDa ? 'mit' : 'ohne');
        zeichneBleibt(aktuell, packDa);
      }
    },
  };
}
