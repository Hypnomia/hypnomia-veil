#!/usr/bin/env python3
"""Erzeugt die Schriftschnitte der Etappe 9 (Rose, E9b) aus den lokalen Quelldateien.

Aufruf: python3 scripts/design/schriften.py --quelle <ordner> [--ziel public/schrift] [--pruefen]

Young Serif wird als Teilmenge "latin" nach serif-400.woff2 geschrieben. Figtree (variabel, Achse wght) wird je Gewicht
400, 500, 600, 700 zu einer statischen Instanz und ebenfalls auf "latin" gekuerzt, dazu die Kursiv-Instanz 500.
Ohne Argument sucht das Skript die Quelle relativ zum Repo (Ordner schriften der Recherche zur Etappe 9).
--pruefen schreibt nichts und endet mit 1, wenn eine Zieldatei fehlt oder vom erzeugten Stand abweicht.
Kein Netz, nichts wird installiert; benoetigt fontTools mit brotli.
"""
import argparse
import io
import shutil
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

REPO = Path(__file__).resolve().parents[2]
QUELLE_STANDARD = REPO.parent / '03 Recherche' / 'optik-etappe-9' / 'schriften'
ZIEL_STANDARD = REPO / 'public' / 'schrift'

# Zeichensatz "latin" von Fontsource, wie bei den Schriften der Phase 8b.
UNICODES = (
    '0000-00FF,0131,0152-0153,02BB-02BC,02C6,02DA,02DC,0304,0308,0329,2000-206F,20AC,2122,2191,2193,2212,2215,FEFF,FFFD'
)

LIZENZEN = ['OFL-youngserif.txt', 'OFL-figtree.txt']


def unicodes():
    liste = []
    for teil in UNICODES.split(','):
        if '-' in teil:
            a, b = teil.split('-')
            liste.extend(range(int(a, 16), int(b, 16) + 1))
        else:
            liste.append(int(teil, 16))
    return liste


def teilmenge_zu_woff2(font):
    """Kuerzt eine Schrift auf latin und liefert die woff2-Bytes."""
    opt = subset.Options()
    opt.layout_features = ['*']
    opt.notdef_outline = True
    opt.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opt.hinting = True
    opt.flavor = 'woff2'
    sub = subset.Subsetter(options=opt)
    sub.populate(unicodes=unicodes())
    sub.subset(font)
    puffer = io.BytesIO()
    font.flavor = 'woff2'
    font.save(puffer)
    return puffer.getvalue()


def laden(pfad):
    return TTFont(str(pfad), recalcTimestamp=False)


def instanz(pfad, gewicht):
    var = laden(pfad)
    fest = instancer.instantiateVariableFont(var, {"wght": gewicht}, updateFontNames=True)
    # Erst speichern und neu laden, sonst scheitert die Teilmenge mit KeyError '.notdef'.
    puffer = io.BytesIO()
    fest.save(puffer)
    puffer.seek(0)
    return TTFont(puffer, recalcTimestamp=False)


def erzeuge(quelle):
    """Liefert {dateiname: bytes} fuer alle sechs Schriftdateien."""
    aus = {}
    aus['serif-400.woff2'] = teilmenge_zu_woff2(laden(quelle / 'YoungSerif-Regular.ttf'))
    for g in (400, 500, 600, 700):
        aus[f'sans-{g}.woff2'] = teilmenge_zu_woff2(instanz(quelle / 'Figtree.ttf', g))
    aus['sans-500-kursiv.woff2'] = teilmenge_zu_woff2(instanz(quelle / 'Figtree-Italic.ttf', 500))
    return aus


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('--quelle', default=str(QUELLE_STANDARD), help='Ordner mit den Quelldateien')
    p.add_argument('--ziel', default=str(ZIEL_STANDARD), help='Zielordner (Standard public/schrift)')
    p.add_argument('--pruefen', action='store_true', help='nichts schreiben, Exit 1 bei Abweichung')
    a = p.parse_args()
    quelle, ziel = Path(a.quelle), Path(a.ziel)
    dateien = erzeuge(quelle)
    if a.pruefen:
        schlecht = []
        for name, daten in dateien.items():
            pf = ziel / name
            if not pf.exists() or pf.read_bytes() != daten:
                schlecht.append(name)
        for name in LIZENZEN:
            pf = ziel / name
            if not pf.exists() or pf.read_bytes() != (quelle / name).read_bytes():
                schlecht.append(name)
        if schlecht:
            print('weicht ab oder fehlt: ' + ', '.join(schlecht), file=sys.stderr)
            return 1
        print('Schriften stimmen mit dem erzeugten Stand ueberein')
        return 0
    ziel.mkdir(parents=True, exist_ok=True)
    for name, daten in dateien.items():
        (ziel / name).write_bytes(daten)
        print(f'{name}: {len(daten)} Bytes')
    for name in LIZENZEN:
        shutil.copyfile(quelle / name, ziel / name)
        print(f'{name}: kopiert')
    return 0


if __name__ == '__main__':
    sys.exit(main())
