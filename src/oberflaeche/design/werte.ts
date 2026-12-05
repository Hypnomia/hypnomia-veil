// Gestaltungs-System "Sakura Glas" (Phase 8b, Entscheidung 161): eine Quelle fuer alle Werte.
// Erweiterungsseiten lesen `tokens.css` (gleiche Werte, ein Einheitstest prueft die Gleichheit), Shadow Roots in fremden Seiten
// bekommen `SEITEN_TOKENS` aus `tokens.ts`. Namen als CSS-Variable: `--v-<schluessel>`.
// Kontraste (Einheitstest): Text auf Weiss, rosa-50 und Glas mindestens 4,5:1; Raender und Bahnen mindestens 3:1.
// Etappe 9 "Rose" (E9b): neue Werte und Schriften stehen ganz unten (ROSE_*, SCHRIFTEN_ROSE), neben den alten und von niemandem gelesen.

export const FARBEN = {
  // Rosa (Sakura)
  'rosa-50': '#fff6fa',
  'rosa-100': '#ffe9f3',
  'rosa-200': '#ffd3e6',
  'rosa-300': '#ffb3d3',
  'rosa-500': '#e2559a', // nur Flaechen, Leuchten, Punkte; nie Text auf hellem Grund (3,5:1)
  'rosa-700': '#a8326f',
  'rosa-800': '#8a2759',
  // Lavendel
  'lav-100': '#f1ebff',
  'lav-200': '#e2d7ff',
  'lav-300': '#c9b6ff',
  'lav-500': '#8f6be8', // Fokusring (3,9:1 als Nicht-Text)
  'lav-700': '#5d3fb4',
  // Pfirsich
  'pfirsich-100': '#fff0e6',
  'pfirsich-200': '#ffdcc7',
  'pfirsich-400': '#ffb08a',
  // Text
  text: '#43283c',
  leise: '#7a5670',
  hauch: '#a1849a', // nur Zierde, nie Text
  rand: '#9c7e91', // Schalterbahn aus, Feldraender (3,6:1)
  fehler: '#a8324f',
  ok: '#23704c',
  'ok-punkt': '#3fae7a',
  weiss: '#ffffff',
  // Zensur im Bild (Erkenner): deckendes Schwarz fuer Balken und Schwarz-Behandlung, nie ein dunkles Grau
  schwarz: '#000000',
  // Kennzeichnung der Werbung: dunkles Etikett, weisse Schrift
  etikett: '#2b1630',
} as const;

// Akzent-Verlauf fuer Hauptknoepfe mit weisser Schrift: jede Stufe hat mindestens 5,5:1 gegen Weiss.
export const AKZENT_STUFEN = ['#b8327a', '#8a3fb8', '#6a4bc4'] as const;

export const WERTE: Record<string, string> = {
  ...FARBEN,
  'verlauf-akzent': `linear-gradient(135deg, ${AKZENT_STUFEN[0]} 0%, ${AKZENT_STUFEN[1]} 55%, ${AKZENT_STUFEN[2]} 100%)`,
  'verlauf-zart': 'linear-gradient(135deg, #ffe3ef 0%, #efe7ff 100%)',
  'verlauf-kopf': 'linear-gradient(135deg, #ffd6e8 0%, #e6dcff 100%)',
  'verlauf-grund':
    'radial-gradient(1200px 700px at 8% -10%, #ffe1ee 0%, transparent 60%), radial-gradient(900px 600px at 100% 0%, #e9e0ff 0%, transparent 55%), radial-gradient(800px 600px at 50% 110%, #ffe8db 0%, transparent 60%), #fff7fb',
  // Unterlage hinter dem Wort auf Mosaik (Erkenner, stile.ts)
  'wort-unterlage': 'rgba(0, 0, 0, 0.62)',
  glas: 'rgba(255, 255, 255, 0.62)',
  'glas-stark': 'rgba(255, 255, 255, 0.82)',
  'glas-kante': 'rgba(255, 255, 255, 0.9)',
  'glas-unschaerfe': 'blur(18px) saturate(1.4)',
  schatten: '0 1px 0 rgba(255, 255, 255, 0.9) inset, 0 10px 30px -8px rgba(168, 50, 111, 0.22), 0 2px 8px -2px rgba(93, 63, 180, 0.12)',
  'schatten-klein': '0 1px 0 rgba(255, 255, 255, 0.9) inset, 0 4px 14px -4px rgba(168, 50, 111, 0.25)',
  'schatten-knopf': '0 8px 22px -8px rgba(138, 63, 184, 0.7), 0 1px 0 rgba(255, 255, 255, 0.4) inset',
  'schatten-pause': '0 0 0 3px rgba(226, 85, 154, 0.14), 0 1px 0 rgba(255, 255, 255, 0.9) inset, 0 4px 14px -4px rgba(168, 50, 111, 0.25)',
  'r-s': '12px',
  'r-m': '18px',
  'r-l': '26px',
  'r-voll': '999px',
  // Abstaende im 4er-Raster
  'a-1': '4px',
  'a-2': '8px',
  'a-3': '12px',
  'a-4': '16px',
  'a-5': '20px',
  'a-6': '24px',
  'a-8': '32px',
  // Schrift: eigene Familien (VEIL Rounded, VEIL Text), Rueckfall Systemschrift
  'schrift-display': "'VEIL Rounded', 'M PLUS Rounded 1c', 'Nunito', system-ui, -apple-system, 'Segoe UI', sans-serif",
  'schrift-text': "'VEIL Text', 'Nunito', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  // Bewegung: nur weiche Uebergaenge und langsame Zyklen (ab 2 s), aus bei prefers-reduced-motion und im Ruhig-Modus
  'dauer-kurz': '0.2s',
  'dauer-mittel': '0.3s',
  'zyklus-funkel': '6s',
  'zyklus-spirale': '14s',
  fingerziel: '44px',
  // Gemeinsames Mass (Regel H-e, E4f): die Spur des Schalters (Bahn und Daumen) ist auf Einstellungsseite, Willkommensseite und Popup dieselbe;
  // die "?"-Hilfe ist das Fingerziel, die Auswahlkachel das Fingerziel plus 20 px.
  'spur-b': '48px',
  'spur-h': '28px',
  'spur-knopf': '22px',
  'spur-rand': '3px',
  'kachel-h': '64px',
  // Ikone fuer den Pause-Knopf der Erweiterungsseiten (weiss, auf dem Akzent-Verlauf): zwei Balken, im Pausen-Zustand ein Abspiel-Dreieck.
  'ikon-pause': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='7.5' y='6.5' width='3' height='11' rx='1.2' fill='white'/%3E%3Crect x='13.5' y='6.5' width='3' height='11' rx='1.2' fill='white'/%3E%3C/svg%3E")`,
  // Pfeil der Auswahlfelder (Regel O6, Phase 11 E4a): Strich in rosa-800, 12 x 8.
  'ikon-pfeil': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5' fill='none' stroke='${FARBEN['rosa-800'].replace('#', '%23')}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
  'ikon-weiter': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M9.5 6.8 17.5 12l-8 5.2z' fill='white' stroke='white' stroke-width='1.2' stroke-linejoin='round'/%3E%3C/svg%3E")`,
};

// Schriftdateien (public/schrift/), Familie und Schnitt; Erweiterungsseiten per @font-face, fremde Seiten per FontFace.
export const SCHRIFTEN = [
  { familie: 'VEIL Rounded', gewicht: '700', datei: 'schrift/rounded-700.woff2' },
  { familie: 'VEIL Rounded', gewicht: '800', datei: 'schrift/rounded-800.woff2' },
  { familie: 'VEIL Text', gewicht: '400', datei: 'schrift/text-400.woff2' },
  { familie: 'VEIL Text', gewicht: '600', datei: 'schrift/text-600.woff2' },
  { familie: 'VEIL Text', gewicht: '700', datei: 'schrift/text-700.woff2' },
  { familie: 'VEIL Text', gewicht: '800', datei: 'schrift/text-800.woff2' },
] as const;

export type SchriftDatei = (typeof SCHRIFTEN)[number]['datei'];

/** Alle Werte als Deklarationen `--v-name: wert;` (fuer :root oder :host). */
export function deklarationen(): string {
  return Object.entries(WERTE)
    .map(([k, v]) => `--v-${k}: ${v};`)
    .join(' ');
}

// Gemeinsame Klassen der Motive (motive.ts), fuer tokens.css und SEITEN_TOKENS gleich.
export const GEMEINSAM = `.v-augenpaar { display: inline-flex; gap: 3px; flex: none; }
.v-auge { display: block; filter: drop-shadow(0 2px 4px rgba(226, 85, 154, 0.35)); }
.v-dreht { animation: v-dreh var(--v-zyklus-spirale) linear infinite; transform-origin: 0 0; }
.v-funkel { animation: v-funkeln var(--v-zyklus-funkel) ease-in-out infinite; }`;

// Nur Erweiterungsseiten (tokens.css, nicht SEITEN_TOKENS): ein gemeinsamer Regler fuer Willkommensseite, Popup und Einstellungsseite
// (Lesung W/U/O Nr. 3). Spur zart rosa nach lavendel, gefuellt im Akzent-Verlauf bis zum Wert; Chromium liest den Wert aus `--wert`
// (regler.ts setzt ihn), Firefox fuellt selbst. Griff weiss mit rosa Ring. Fingerflaeche: Feldhoehe 32 px, 44 px bei Finger und schmal.
export const ERWEITERUNG = `/* Auswahlfelder (Regel O6): eine Gestalt fuer alle select der Erweiterungsseiten; Pfeil 16 px vom rechten Rand, Text nie darunter; mindestens 44 px hoch bei jeder Breite (E4e H2). */
select { -webkit-appearance: none; appearance: none; box-sizing: border-box; max-width: 100%; min-height: var(--v-fingerziel); padding: 6px 44px 6px 12px;
  border: 1.5px solid var(--v-rand); border-radius: var(--v-r-s); color: var(--v-text); cursor: pointer; text-overflow: ellipsis;
  font: 700 16px var(--v-schrift-text);
  background: var(--v-weiss) var(--v-ikon-pfeil) right 16px center / 12px 8px no-repeat; }
select:focus-visible { outline: 3px solid var(--v-lav-500); outline-offset: 3px; }
select:disabled { opacity: 0.55; cursor: default; }
input[type='range'] { -webkit-appearance: none; appearance: none; width: 100%; height: 32px; margin: 0; background: transparent; cursor: pointer; }
input[type='range']::-webkit-slider-runnable-track { height: 10px; border-radius: 999px; box-shadow: inset 0 1px 2px rgba(67, 40, 60, 0.18);
  background: linear-gradient(90deg, #b8327a, #8a3fb8) 0 0 / var(--wert, 0%) 100% no-repeat, linear-gradient(90deg, var(--v-rosa-200), var(--v-lav-200)); }
input[type='range']::-webkit-slider-thumb { -webkit-appearance: none; width: 26px; height: 26px; margin-top: -8px; border-radius: 50%; border: 0;
  background: var(--v-weiss); box-shadow: 0 0 0 4px var(--v-rosa-700), 0 4px 10px rgba(168, 50, 111, 0.35); }
input[type='range']::-moz-range-track { height: 10px; border-radius: 999px; background: linear-gradient(90deg, var(--v-rosa-200), var(--v-lav-200)); }
input[type='range']::-moz-range-progress { height: 10px; border-radius: 999px; background: var(--v-verlauf-akzent); }
input[type='range']::-moz-range-thumb { width: 20px; height: 20px; border-radius: 50%; background: var(--v-weiss); border: 4px solid var(--v-rosa-700); }
input[type='range']:disabled { opacity: 0.55; cursor: default; }
input[type='range']:focus-visible { outline: 3px solid var(--v-lav-500); outline-offset: 3px; border-radius: 999px; }
@media (max-width: 480px), (pointer: coarse) { input[type='range'] { min-height: 44px; } }`;

// Etappe 9 'Rose' (E9b, Entscheidungen 314 bis 324 und 330): liegt bis E9c bis E9e NEBEN den alten Werten, niemand liest sie noch.
// Fremde Seiten sehen nichts davon: `deklarationen()` und `SEITEN_TOKENS` lesen weiter nur `WERTE`.

/** Farben hell. Zierde (f-linie, f-karte-rand, f-blase-rand) ist vom 3-zu-1 ausgenommen, jeder Bedienrand und der Fokusring halten es. */
export const ROSE_FARBEN_HELL = {
  'f-grund': '#fff1f5',
  'f-flaeche': '#ffffff',
  'f-puder': '#fbd7e5',
  'f-puder-zart': '#fde6ef',
  'f-linie': '#f0cbda', // Zierde, traegt keine Bedienung (unter 3 zu 1); Bedienrand ist f-linie-steuer
  'f-linie-steuer': '#a26a84',
  'f-fehler': '#a12a00', // Fehlertext und Fehlerrand, nie fuer Schmuck; Erfolg hat keine eigene Farbe (Haken-Zeichen plus Satz in Textfarbe)
  'f-text': '#2e1824',
  'f-text-leise': '#74435a',
  'f-akzent': '#c2186b', // nie als Text auf f-puder oder f-blase (hell 4,39 zu 1), dafuer f-akzent-tief
  'f-akzent-tief': '#9a0f54',
  'f-auf-akzent': '#ffffff',
  'f-schleier-schwarz': '#24101b',
  'f-schleier-wort': '#ff8fc4',
  'f-fokus': '#2e1824',
  'f-karte-rand': 'transparent', // Zierde, traegt keine Bedienung (unter 3 zu 1); Bedienrand ist f-linie-steuer
  'f-blase': '#fbd7e5',
  'f-blase-rand': 'transparent',
  'f-sticker-flaeche': '#fbd7e5',
  'f-sticker-text': '#2e1824',
  'f-sticker-rand': '#c2186b',
  'f-sticker-rand-leise': '#a26a84',
} as const;

/** Farben dunkel "Nachtschwarz": dieselben Schluessel ohne die vier f-sticker-*, die in jeder Palette gleich bleiben. */
export const ROSE_FARBEN_DUNKEL = {
  'f-grund': '#131114',
  'f-flaeche': '#1c191d',
  'f-puder': '#2a2229',
  'f-puder-zart': '#231e23',
  'f-linie': '#353037', // Zierde, traegt keine Bedienung (unter 3 zu 1); Bedienrand ist f-linie-steuer
  'f-linie-steuer': '#8c7f88',
  'f-fehler': '#ffab8a', // Fehlertext und Fehlerrand, nie fuer Schmuck; Erfolg hat keine eigene Farbe
  'f-text': '#f3eef1',
  'f-text-leise': '#b9aeb5',
  'f-akzent': '#ff6fa8',
  'f-akzent-tief': '#ffa8cb',
  'f-auf-akzent': '#24060f',
  'f-schleier-schwarz': '#0a090a',
  'f-schleier-wort': '#ff6fa8',
  'f-fokus': '#f3eef1',
  'f-karte-rand': '#353037', // Zierde, traegt keine Bedienung (unter 3 zu 1); Bedienrand ist f-linie-steuer
  'f-blase': '#3b3239',
  'f-blase-rand': '#8c7f88',
} as const;

/** Grundsatz (hell): alle Schluessel. */
export const ROSE_HELL: Record<string, string> = {
  schema: 'light',
  ...ROSE_FARBEN_HELL,
  // der eine erlaubte weiche Schatten, nur an der Vorschau (Regel 5)
  'schatten-vorschau': '0 1px 2px rgb(150 20 80 / 0.06), 0 16px 32px rgb(150 20 80 / 0.08)',
  'schatten-figur': 'none',
  'fam-titel': "'VEIL Serif', Georgia, serif",
  'fam-text': "'VEIL Sans', -apple-system, 'Segoe UI', sans-serif",
  'fam-stimme': "'VEIL Sans', -apple-system, 'Segoe UI', sans-serif", // Mias Stimme: kursiv 500 setzt der Baustein
  'g-12': '12px',
  'g-14': '14px',
  'g-16': '16px',
  'g-20': '20px',
  'g-28': '28px',
  'g-40': '40px',
  'g-schau': '64px',
  'z-12': '16px',
  'z-14': '20px',
  'z-16': '24px',
  'z-20': '28px',
  'z-28': '34px',
  'z-40': '48px',
  'z-schau': '72px',
  'gw-text': '400',
  'gw-mittel': '500',
  'gw-stark': '600',
  'gw-wort': '700',
  'titel-laufweite': '-0.01em',
  'ab-4': '4px',
  'ab-8': '8px',
  'ab-12': '12px',
  'ab-16': '16px',
  'ab-24': '24px',
  'ab-32': '32px',
  'ab-48': '48px',
  'ab-64': '64px',
  'luft-4': '4px',
  'luft-8': '8px',
  'luft-12': '12px',
  'luft-16': '16px',
  'luft-24': '24px',
  'luft-32': '32px',
  'luft-48': '48px',
  'luft-64': '64px',
  'kopf-hoehe': '88px',
  'ecke-steuer': '8px',
  'ecke-flaeche': '16px',
  'ecke-pille': '999px', // Pille nur am Schalter
  strich: '1px',
  'strich-wahl': '2px',
  'fokus-breite': '2px',
  'fokus-abstand': '2px',
  ziel: '44px',
  'ziel-haupt': '48px',
  'ziel-gross': '56px',
  'ikon-mass': '20px',
  'ikon-mass-klein': '16px',
  'schalter-b': '44px',
  'schalter-h': '24px',
  'schalter-knopf': '18px',
  'schalter-weg': '20px',
  // E9c Bausteine: Regler (schlanke Spur, runder Griff), Zustandsfeld, Feldbreiten, Dialog, Lesebreite, Strichstaerken der Zeichen (Zahl, kein Mass)
  'regler-spur': '4px',
  'regler-griff': '20px',
  'zeichen-mass': '28px',
  'feld-zahl': '88px',
  'feld-text': '320px',
  'dialog-breite': '480px',
  prosa: '60ch',
  'ikon-strich': '1.5',
  'ikon-strich-stark': '2',
  dauer: '180ms',
  kurve: 'cubic-bezier(0.23, 1, 0.32, 1)',
};

/** Nur was sich im Dunkeln aendert (folgt dem System). */
export const ROSE_DUNKEL: Record<string, string> = {
  schema: 'dark',
  ...ROSE_FARBEN_DUNKEL,
  'schatten-vorschau': '0 1px 2px rgb(0 0 0 / 0.6), 0 16px 32px rgb(0 0 0 / 0.5)',
  'schatten-figur': 'drop-shadow(0 6px 14px rgb(0 0 0 / 0.6))',
};

/** Dichtere Luft, die Ziele bleiben. Die Vorlage hat bei luft-4 hier 2px; 2 steht nicht in der Leiter, darum bleibt es bei 4px. */
export const ROSE_DICHT: Record<string, string> = {
  'z-12': '15px',
  'z-14': '18px',
  'z-16': '22px',
  'z-20': '26px',
  'z-28': '32px',
  'z-40': '44px',
  'z-schau': '68px',
  'luft-4': '4px',
  'luft-8': '4px',
  'luft-12': '8px',
  'luft-16': '12px',
  'luft-24': '16px',
  'luft-32': '24px',
  'luft-48': '32px',
  'luft-64': '48px',
  'kopf-hoehe': '72px',
};

/** Handy: groessere Ziele, Schrift ab 16 px. */
export const ROSE_HANDY: Record<string, string> = {
  ziel: '48px',
  'ziel-haupt': '48px',
  'g-12': '16px',
  'g-14': '16px',
  'g-20': '18px',
  'g-28': '24px',
  'g-40': '32px',
  'g-schau': '40px',
  'z-12': '22px',
  'z-14': '22px',
  'z-20': '26px',
  'z-28': '30px',
  'z-40': '38px',
  'z-schau': '46px',
  'kopf-hoehe': '64px',
};

// Schriftdateien der Rose (public/schrift/): VEIL Serif (Young Serif) fuer Titel, VEIL Sans (Figtree) fuer alles andere.
export const SCHRIFTEN_ROSE = [
  { familie: 'VEIL Serif', gewicht: '400', stil: 'normal', datei: 'schrift/serif-400.woff2' },
  { familie: 'VEIL Sans', gewicht: '400', stil: 'normal', datei: 'schrift/sans-400.woff2' },
  { familie: 'VEIL Sans', gewicht: '500', stil: 'normal', datei: 'schrift/sans-500.woff2' },
  { familie: 'VEIL Sans', gewicht: '600', stil: 'normal', datei: 'schrift/sans-600.woff2' },
  { familie: 'VEIL Sans', gewicht: '700', stil: 'normal', datei: 'schrift/sans-700.woff2' },
  { familie: 'VEIL Sans', gewicht: '500', stil: 'italic', datei: 'schrift/sans-500-kursiv.woff2' },
] as const;

/** Ein Satz als Deklarationen `--v-<schluessel>: <wert>;`, mit Leerzeichen verbunden, wie `deklarationen()`. */
export function deklarationenRose(satz: Record<string, string>): string {
  return Object.entries(satz)
    .map(([k, v]) => `--v-${k}: ${v};`)
    .join(' ');
}
