// Hilfsmodul der Firefox-Tests: schreibt die Ausgabe (stdout und stderr) jedes im Test gestarteten geckodriver
// in eine Datei ausserhalb des Repos, damit seltene Ausfaelle ("Server terminated early with status ...")
// beim naechsten Auftreten erklaerbar sind. Verhalten des Tests aendert sich nicht: gleiche Klasse
// (firefox.ServiceBuilder), gleiche Voreinstellungen, nur stdio zeigt auf eine Datei statt auf 'ignore'.
//
// Ordner: VEIL_TREIBER_PROTOKOLL, sonst ein Unterordner des Temp-Ordners des Systems.
// Je Treiberstart eine eigene Datei: <testname>-<prozesskennung>-<nummer>.txt
// Am Ende des Testprozesses: Exit-Code 0, eigene Dateien loeschen. Exit-Code ungleich 0: je Datei eine Kopfzeile
// "treiber-protokoll: <datei> (<bytes> Bytes)" und den Inhalt (kleine Dateien unter 4 KB ganz, grosse mit den
// ersten 10 und den letzten 30 Zeilen) mit dem Vorsatz "treiber: " ausgeben; die Dateien bleiben dann liegen.
import firefox from 'selenium-webdriver/firefox.js';
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KLEIN = 4096;
const ANFANG = 10;
const ENDE = 30;

const eigene = []; // { datei, fd }
let zaehler = 0;
let haken = false;

function ordner() {
  const o = process.env.VEIL_TREIBER_PROTOKOLL || path.join(os.tmpdir(), 'veil-treiber-protokoll');
  mkdirSync(o, { recursive: true });
  return o;
}

function testname() {
  const a = process.argv[1] || 'test';
  return path.basename(a).replace(/\.mjs$/, '').replace(/[^A-Za-z0-9._-]/g, '_');
}

function schreibe(text) {
  try {
    writeSync(1, text);
  } catch {
    // Ausgabe nicht beschreibbar: nichts tun, der Test soll davon nicht abhaengen
  }
}

function amEnde(code) {
  for (const e of eigene) {
    try {
      closeSync(e.fd);
    } catch {
      // schon zu
    }
  }
  const c = code ?? process.exitCode ?? 0;
  if (c === 0 || c === '0') {
    for (const e of eigene) {
      try {
        unlinkSync(e.datei);
      } catch {
        // schon weg
      }
    }
    return;
  }
  for (const e of eigene) {
    let inhalt = '';
    let bytes = 0;
    try {
      bytes = statSync(e.datei).size;
      inhalt = readFileSync(e.datei, 'utf8');
    } catch {
      // Datei nicht lesbar: Kopfzeile genuegt
    }
    let zeilen = inhalt.split('\n');
    if (zeilen.length && zeilen[zeilen.length - 1] === '') zeilen.pop();
    if (bytes >= KLEIN && zeilen.length > ANFANG + ENDE) {
      const weg = zeilen.length - ANFANG - ENDE;
      zeilen = [...zeilen.slice(0, ANFANG), `... ${weg} Zeilen ausgelassen ...`, ...zeilen.slice(-ENDE)];
    }
    let aus = `treiber-protokoll: ${e.datei} (${bytes} Bytes)\n`;
    for (const z of zeilen) aus += `treiber: ${z}\n`;
    schreibe(aus);
  }
}

// Dienst wie "new firefox.ServiceBuilder().addArguments(...argumente)", nur mit Protokolldatei je Treiberstart.
class ProtokollDienst extends firefox.ServiceBuilder {
  build() {
    const datei = path.join(ordner(), `${testname()}-${process.pid}-${++zaehler}.txt`);
    const fd = openSync(datei, 'a');
    eigene.push({ datei, fd });
    if (!haken) {
      haken = true;
      process.on('exit', amEnde);
    }
    this.setStdio(['ignore', fd, fd]);
    return super.build();
  }
}

export function treiberDienst(...argumente) {
  const dienst = new ProtokollDienst();
  if (argumente.length) dienst.addArguments(...argumente);
  return dienst;
}
