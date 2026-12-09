// Einheitstests des ersten Bilds eines Videos (Regel R5): src/schleier/video-erstbild.ts, reine Entscheidungen ohne Browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ERSTBILD_TAKT_MS, entscheideNachschau, erstbildAbstandMs, nichtsGezeichnet } from '../../src/schleier/video-erstbild.ts';

test('alles durchsichtig heisst nichts gezeichnet', () => {
  assert.equal(nichtsGezeichnet(new Uint8ClampedArray(16 * 16 * 4)), true);
  assert.equal(nichtsGezeichnet(new Uint8ClampedArray(0)), true);
});

test('weisse oder schwarze Pixel mit voller Deckkraft zaehlen als gezeichnet', () => {
  const weiss = new Uint8ClampedArray(64).fill(255);
  assert.equal(nichtsGezeichnet(weiss), false);
  const schwarz = new Uint8ClampedArray(64);
  for (let i = 3; i < 64; i += 4) schwarz[i] = 255;
  assert.equal(nichtsGezeichnet(schwarz), false);
});

test('ein einzelner deckender Wert genuegt, auch der letzte', () => {
  const d = new Uint8ClampedArray(16 * 16 * 4);
  d[d.length - 1] = 1;
  assert.equal(nichtsGezeichnet(d), false);
  const e = new Uint8ClampedArray(16 * 16 * 4);
  e[3] = 255;
  assert.equal(nichtsGezeichnet(e), false);
  // Farbwerte allein ohne Deckkraft zaehlen nicht.
  const f = new Uint8ClampedArray(16 * 16 * 4);
  f[0] = 255;
  assert.equal(nichtsGezeichnet(f), true);
});

test('Abstaende der Nachschau: 50, 100, 200, 400, danach 1000', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map(erstbildAbstandMs), [50, 100, 200, 400, ERSTBILD_TAKT_MS, ERSTBILD_TAKT_MS, ERSTBILD_TAKT_MS]);
  assert.equal(erstbildAbstandMs(-1), 50);
  assert.equal(erstbildAbstandMs(Number.NaN), 50);
});

const basis = { gilt: true, probe: 'leer', vergangenMs: 0, fristMs: 1000, geladen: true, hatUrteil: false };

test('Nachschau: gilt der Zustand nicht mehr, endet er', () => {
  assert.equal(entscheideNachschau({ ...basis, gilt: false, probe: 'bild' }), 'ende');
});

test('Nachschau: ein Bild (oder unlesbar) beendet das Warten und bewertet neu', () => {
  assert.equal(entscheideNachschau({ ...basis, probe: 'bild' }), 'bildDa');
  assert.equal(entscheideNachschau({ ...basis, probe: 'unlesbar' }), 'bildDa');
});

test('Nachschau: leer vor der Frist wartet weiter', () => {
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 999 }), 'weiter');
});

test('Nachschau: leer nach der Frist zeigt vorlaeufig unscharf, aber nur geladen und ohne Urteil', () => {
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 1000 }), 'weiterUnscharf');
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 5000, geladen: false }), 'weiter');
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 5000, hatUrteil: true }), 'weiter');
});

test('Nachschau: die lange Frist bei Autoplay gilt, wie sie gegeben wird', () => {
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 4999, fristMs: 5000 }), 'weiter');
  assert.equal(entscheideNachschau({ ...basis, vergangenMs: 5000, fristMs: 5000 }), 'weiterUnscharf');
});

test('Guertel: ab dem dritten Widerspruch kein neuer Wartezustand mehr', async () => {
  const { entscheideBildfehlt } = await import('../../src/schleier/video-erstbild.ts');
  assert.deepEqual([0, 1, 2].map(entscheideBildfehlt), ['warte', 'warte', 'warte']);
  assert.deepEqual([3, 4, 10].map(entscheideBildfehlt), ['unscharf', 'unscharf', 'unscharf']);
});
