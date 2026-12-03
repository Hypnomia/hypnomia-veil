# Schriften (Phase 8b, Entscheidung 161)

Offene Schriften unter der SIL Open Font License 1.1, nur der Zeichensatz `latin` als woff2, aus den npm-Paketen von Fontsource 5.3.0
(`@fontsource/m-plus-rounded-1c`, `@fontsource/nunito`), Dateien `files/*-latin-<schnitt>-normal.woff2`, unveraendert und umbenannt.

| Datei | Schrift | Schnitt | Familie in der Oberflaeche |
|---|---|---|---|
| rounded-700.woff2, rounded-800.woff2 | M PLUS Rounded 1c | 700, 800 | `VEIL Rounded` (Ueberschriften, Marke, Pause) |
| text-400.woff2 bis text-800.woff2 | Nunito | 400, 600, 700, 800 | `VEIL Text` (Fliesstext, Knoepfe) |

Lizenztexte: `OFL-m-plus-rounded-1c.txt`, `OFL-nunito.txt`. Erweiterungsseiten laden die Dateien per `@font-face` (`src/oberflaeche/design/tokens.css`),
Seiten-Oberflaechen in fremden Seiten per `FontFace` aus einem ArrayBuffer (`src/oberflaeche/design/schrift.ts`), ohne `web_accessible_resources`.

## Schriften der Etappe 9 (Rose, E9b)

| Datei | Schrift | Schnitt | Familie in der Oberflaeche |
|---|---|---|---|
| serif-400.woff2 | Young Serif | 400 | `VEIL Serif` (Titel) |
| sans-400.woff2, sans-500.woff2, sans-600.woff2, sans-700.woff2 | Figtree | 400, 500, 600, 700 | `VEIL Sans` (alles andere) |
| sans-500-kursiv.woff2 | Figtree Italic | 500 kursiv | `VEIL Sans` kursiv 500 (Mias Stimme) |

Herkunft: Google-Fonts-Verzeichnis (`ofl/youngserif`, `ofl/figtree`), Young Serif Version 3.003, Figtree Version 2.002.
Veraendert: Teilmenge latin, bei Figtree statische Instanzen aus der variablen Datei; erzeugt mit `scripts/design/schriften.py` (fontTools 4.68).
Aufruf: `python3 scripts/design/schriften.py --quelle <ordner mit den Quelldateien>`, mit `--pruefen` ohne Schreiben.
Lizenztexte (SIL Open Font License 1.1): `OFL-youngserif.txt`, `OFL-figtree.txt`.
Die Dateien liegen bis E9c bis E9e neben den Schriften aus Phase 8b; fremde Seiten laden sie noch nicht.
