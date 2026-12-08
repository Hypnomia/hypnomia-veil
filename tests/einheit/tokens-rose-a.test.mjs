// Einheitstest Etappe 9 (E9d): tokens-rose.css ist der Rose-Teil der Werte allein, erzeugt aus werte.ts. Die Einstellungsseite laedt diese Datei statt tokens.css.
// Sie enthaelt keinen alten Wert, keine alte Schrift und keine Regel auf ein nacktes Element; jede ihrer Zeilen steht auch in tokens.css (derselbe Satz, kein zweiter).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { erzeugeTokensCss, erzeugeTokensRoseCss } from '../../scripts/design/tokens.mjs';
import { ROSE_DICHT, ROSE_DUNKEL, ROSE_HANDY, ROSE_HELL, SCHRIFTEN, SCHRIFTEN_ROSE, WERTE } from '../../src/oberflaeche/design/werte.ts';

const wurzel = new URL('../../', import.meta.url);
const lies = (pfad) => readFileSync(new URL(pfad, wurzel), 'utf8');
const ROSE = lies('src/oberflaeche/design/tokens-rose.css');

test('tokens-rose.css ist aus werte.ts erzeugt (node --experimental-strip-types scripts/design/tokens.mjs)', () => {
  assert.equal(ROSE, erzeugeTokensRoseCss());
});

test('tokens-rose.css: jede Zeile steht auch in tokens.css (ein Satz Rose-Werte, kein zweiter)', () => {
  const alle = new Set(erzeugeTokensCss().split('\n'));
  const fremd = ROSE.split('\n').slice(1).filter((z) => z.trim() !== '' && !alle.has(z));
  assert.deepEqual(fremd, []);
});

test('tokens-rose.css: alle Rose-Werte je Satz, Dunkel nur im Dunkelblock', () => {
  for (const [k, v] of Object.entries(ROSE_HELL)) assert.ok(ROSE.includes(`\n  --v-${k}: ${v};\n`), `hell --v-${k}`);
  const von = ROSE.indexOf('@media (prefers-color-scheme: dark) {');
  assert.ok(von > 0);
  const bis = ROSE.indexOf('\n}\n', von);
  const dunkel = ROSE.slice(von, bis + 3);
  for (const [k, v] of Object.entries(ROSE_DUNKEL)) assert.ok(dunkel.includes(`    --v-${k}: ${v};\n`), `dunkel --v-${k}`);
  const dicht = ROSE.slice(ROSE.indexOf(":root[data-luft='dicht'] {"));
  for (const [k, v] of Object.entries(ROSE_DICHT)) assert.ok(dicht.includes(`  --v-${k}: ${v};\n`), `dicht --v-${k}`);
  const handy = ROSE.slice(ROSE.indexOf(":root[data-handy='1'] {"));
  for (const [k, v] of Object.entries(ROSE_HANDY)) assert.ok(handy.includes(`  --v-${k}: ${v};\n`), `handy --v-${k}`);
});

test('tokens-rose.css: kein alter Name, keine alte Schrift, keine Regel auf ein nacktes Element', () => {
  const neueNamen = new Set([...Object.keys(ROSE_HELL), ...Object.keys(ROSE_DUNKEL), ...Object.keys(ROSE_DICHT), ...Object.keys(ROSE_HANDY)]);
  for (const k of Object.keys(WERTE)) {
    if (neueNamen.has(k)) continue; // ein Name, den beide Saetze tragen, gehoert zum neuen
    assert.ok(!new RegExp(`--v-${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`).test(ROSE), `alter Name --v-${k}`);
  }
  for (const s of SCHRIFTEN) {
    assert.ok(!ROSE.includes(`/${s.datei}'`), `alte Schriftdatei ${s.datei}`);
    if (!SCHRIFTEN_ROSE.some((r) => r.familie === s.familie)) assert.ok(!ROSE.includes(`'${s.familie}'`), `alte Familie ${s.familie}`);
  }
  for (const s of SCHRIFTEN_ROSE) assert.equal(ROSE.split(`url('/${s.datei}')`).length - 1, 1, s.datei);
  // Selektoren: nur :root (auch mit Attribut) und die Schrift- und Medienbloecke.
  const koepfe = [...ROSE.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(^|\n)\s*([^{}\n]+)\{/g)].map((m) => m[2].trim());
  for (const k of koepfe) {
    assert.ok(/^(@font-face|@media \(prefers-color-scheme: dark\)|:root(\[data-(luft='dicht'|handy='1')\])?)$/.test(k), `unerwarteter Kopf: ${k}`);
  }
});

test('Gegenprobe: der Waechter erkennt einen alten Namen und eine Regel auf ein nacktes Element', () => {
  const alt = Object.keys(WERTE).find((k) => !(k in ROSE_HELL));
  assert.ok(alt, 'es gibt noch alte Namen');
  const kaputt = `${ROSE}\n:root { --v-${alt}: 1px; }\nselect { color: red; }\n`;
  assert.ok(new RegExp(`--v-${alt}\\s*:`).test(kaputt));
  const koepfe = [...kaputt.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(^|\n)\s*([^{}\n]+)\{/g)].map((m) => m[2].trim());
  assert.ok(koepfe.includes('select'));
});
