// Strom A (E9d): reine Regeln der Einstellungsseite, die schreiben oder sperren (entrypoints/options/grund-regeln.ts),
// und der Beleg, dass die Seite sie an genau diesen Stellen ruft. Ohne Browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIDEO_MODI } from '../../src/einstellungen.ts';
import { ersatzGesperrt, videoAusWahl } from '../../entrypoints/options/grund-regeln.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lies = (datei) => readFileSync(path.join(wurzel, datei), 'utf8');
const anzahl = (text, muster) => (text.match(muster) ?? []).length;

test('G1 Videos: nur genau `zonen` heisst `zonen`, jeder andere Wert deckt das ganze Video', () => {
  assert.equal(videoAusWahl('zonen'), 'zonen');
  assert.equal(videoAusWahl('ganz'), 'ganz');
  for (const fremd of ['', ' zonen', 'zonen ', 'Zonen', 'ZONEN', 'true', 'on', 'x', undefined, null, 0, 1, true, false, {}, []]) {
    assert.equal(videoAusWahl(fremd), 'ganz', `Wert ${JSON.stringify(fremd)}`);
  }
  // Jeder Wert, den die Regel liefert, ist ein gueltiger Modus der Einstellungen.
  for (const wert of ['zonen', 'ganz', 'x']) assert.ok(VIDEO_MODI.includes(videoAusWahl(wert)));
});

test('G2 Ersatz der ganzen Seite: gesperrt, solange Adult sites aus ist, sonst bedienbar', () => {
  assert.equal(ersatzGesperrt(false), true);
  assert.equal(ersatzGesperrt(true), false);
});

test('G3 grund.ts: die Auswahl Videos schreibt und zeigt nur ueber videoAusWahl', () => {
  const quelle = lies('entrypoints/options/grund.ts');
  // Schreiben: der Wert der Auswahl geht durch die Regel, und genau dieser Wert wird gespeichert.
  assert.equal(anzahl(quelle, /const video: VideoModus = videoAusWahl\(wert\);\s*void aendere\(\(\) => \(\{ video \}\)\);/g), 1);
  // Zeigen: der gespeicherte Wert geht durch dieselbe Regel.
  assert.equal(anzahl(quelle, /videoWahl\.setze\(videoAusWahl\(e\.video\)\);/g), 1);
  // Keine zweite Stelle, die `video` schreibt oder die Auswahl setzt.
  assert.equal(anzahl(quelle, /\(\{ video[ ,:}]/g), 1);
  assert.equal(anzahl(quelle, /videoWahl\.setze\(/g), 1);
  // Die Auswahl bietet genau die zwei Modi an.
  assert.equal(anzahl(quelle, /\{ wert: 'zonen', text: VIDEO_WAHL_ZONEN \},\s*\{ wert: 'ganz', text: VIDEO_WAHL_GANZ \},/g), 1);
});

test('G4 grund-erwachsen.ts: die Sperre des Ersatz-Schalters kommt nur aus ersatzGesperrt', () => {
  const quelle = lies('entrypoints/options/grund-erwachsen.ts');
  assert.equal(anzahl(quelle, /ersatz\.setzeGesperrt\(ersatzGesperrt\(e\.erwachsen\.an\)\);/g), 1);
  assert.equal(anzahl(quelle, /ersatz\.setzeGesperrt\(/g), 1);
});

test('G5 grund-regeln.ts: rein (kein DOM, keine Erweiterungs-API, nur ein Typ-Import)', () => {
  const quelle = lies('entrypoints/options/grund-regeln.ts');
  assert.equal(/\b(document|window|chrome|browser)\b\s*[.[]/.test(quelle), false);
  const importe = quelle.match(/^import .*$/gm) ?? [];
  assert.deepEqual(importe, ["import type { VideoModus } from '../../src/einstellungen';"]);
});
