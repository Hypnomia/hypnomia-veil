// Einheit: Bereiche der Einstellungsseite (Phase 11 E4d1, D1 bis D3; E9d: acht Bereiche). Reine Daten aus reiter-daten.ts und die Zuordnung der Abschnitte in index.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV_FUSS, NAV_OBEN, REITER, STANDARD_REITER, ankerFuerReiter } from '../../entrypoints/options/reiter-daten.ts';
import { ZEICHEN_NAMEN } from '../../src/oberflaeche/bausteine/zeichen.ts';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(path.join(wurzel, 'entrypoints/options/index.html'), 'utf8');

// Ohne Kommentare, damit Beispiele in Kommentaren nichts zaehlen.
const ohneKommentare = html.replace(/<!--[\s\S]*?-->/g, '');

// Die ids je Panel in index.html (Panel = div mit data-reiter bis zum naechsten Panel oder zum Ende des Rasters).
function idsJePanel() {
  const teile = ohneKommentare.split(/<div id="panel-/).slice(1);
  const aus = {};
  for (const t of teile) {
    const reiter = /data-reiter="([a-z]+)"/.exec(t)[1];
    aus[reiter] = [...t.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  }
  return aus;
}

test('D1: acht Bereiche in der Reihenfolge des Vertrags, Namen an einer Stelle', () => {
  assert.deepEqual(
    REITER.map((r) => r.name),
    ['Overview', 'Look', 'What I cover', 'Where I watch', 'Mia’s extras', 'Mia Pack', 'Mia’s Ledger', 'About and help'],
  );
  assert.deepEqual(
    REITER.map((r) => r.id),
    ['uebersicht', 'stil', 'zonen', 'erwachsen', 'extras', 'pack', 'ledger', 'ueber'],
  );
  assert.equal(new Set(REITER.map((r) => r.id)).size, 8);
  assert.equal(new Set(REITER.map((r) => r.anker)).size, 8);
  assert.equal(STANDARD_REITER, 'uebersicht');
});

test('D1b: Zeichen und Kurzwoerter der Bereiche, Overview oben und Ledger mit About and help am Fuss', () => {
  assert.deepEqual(
    REITER.map((r) => r.zeichen),
    ['haus', 'stil', 'auge', 'welt', 'regler', 'paket', 'buch', 'info'],
  );
  for (const r of REITER) assert.ok(ZEICHEN_NAMEN.includes(r.zeichen), `Zeichen ${r.zeichen} gibt es`);
  assert.deepEqual(
    REITER.map((r) => r.kurz),
    ['Overview', 'Look', 'Cover', 'Where', null, null, null, null],
  );
  assert.equal(NAV_OBEN, 'uebersicht');
  assert.deepEqual([...NAV_FUSS], ['ledger', 'ueber']);
});

test('D3: die Vertragsanker liegen in index.html im Panel ihres Reiters (die Seite loest sie ueber das Panel des Elements auf)', () => {
  const je = idsJePanel();
  const soll = {
    uebersicht: 'uebersicht',
    covering: 'zonen',
    'abschnitt-stil': 'stil',
    'abschnitt-zonen': 'zonen',
    'abschnitt-stimmung': 'zonen',
    'abschnitt-ausnahmen': 'erwachsen', // wandert aus What I cover nach Where I watch
    wo: 'erwachsen',
    stand: 'pack',
    erwachsen: 'erwachsen',
    kontrolle: 'extras',
    ton: 'extras', // wandert aus Mia Pack nach Mia’s extras
    ledger: 'ledger',
    ueber: 'ueber',
    'abschnitt-interview': 'ueber',
  };
  for (const [anker, reiter] of Object.entries(soll)) assert.ok(je[reiter].includes(anker), `#${anker} im Panel ${reiter}`);
  // #neu baut pack-karte.ts in #stand (Bereich Mia Pack), steht darum nicht in index.html.
  for (const r of REITER) assert.equal(ankerFuerReiter(r.id), r.anker);
});

test('D2: jeder Teil steht in index.html im Panel seines Reiters, jede id genau einmal', () => {
  const je = idsJePanel();
  assert.deepEqual(Object.keys(je), ['uebersicht', 'stil', 'zonen', 'erwachsen', 'extras', 'pack', 'ledger', 'ueber']);
  // E9d: die elf Schalter baut Code (haengeSchalter) an einem Platz `<kennung>-zeile`; die Kennung des Knopfs steht erst zur Laufzeit da. Die Videos sind eine Auswahl (`video-zeile`).
  const sollTeile = {
    uebersicht: ['uebersicht', 'status', 'status-ausnahmen', 'stand-liste', 'griff-voll', 'pack-feld-ort', 'uebersicht-ledger'],
    stil: ['abschnitt-stil', 'preset-karten', 'augenbalken-zeile', 'wort-themen', 'video-zeile'],
    // E4d2 (F1 bis F3): die Plaetze der Bausteine ersetzen den Regler `stimmung` und die Liste `zonen`; "Sites I leave alone" wohnt jetzt in Where I watch
    zonen: ['covering', 'abschnitt-stimmung', 'stimmung-ort', 'abschnitt-zonen', 'zonen-ort', 'kleidung-ort', 'strict-zeile'],
    // E4d2 (F3, F4): Gruppe der Erwachsenenseiten statt `erw-an`, Plaetze der Stufen statt der Regler `verweigern` und `freilegen`
    erwachsen: ['wo', 'abschnitt-ausnahmen', 'erwachsen', 'erw-stufe-ort', 'erw-ersatz-zeile', 'erw-inhalt-zeile', 'verweigern-ort', 'freilegen-ort'],
    extras: ['kontrolle', 'ruhig-zeile', 'kon-werbung-zeile', 'kon-blitz', 'kon-leerlauf-zeile', 'kon-warnung-ok', 'ton'],
    pack: ['stand'],
    ledger: ['ledger'],
    ueber: ['ueber', 'abschnitt-interview', 'interview-neu', 'notiz-schalter-zeile'],
  };
  for (const [reiter, ids] of Object.entries(sollTeile)) for (const id of ids) assert.ok(je[reiter].includes(id), `${id} im Reiter ${reiter}`);
  const alle = [...ohneKommentare.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const doppelt = alle.filter((id, i) => alle.indexOf(id) !== i);
  assert.deepEqual(doppelt, [], 'keine id doppelt in index.html');
  // Der Anker jedes Reiters ist ein Element im Panel dieses Reiters.
  for (const r of REITER) assert.ok(je[r.id].includes(r.anker), `Anker ${r.anker} liegt im Panel ${r.id}`);
});

test('D4: jedes Panel ist ein tabpanel, vom Reiter benannt und beim Laden verborgen', () => {
  for (const r of REITER) {
    const m = new RegExp(`<div id="panel-${r.id}"[^>]*>`).exec(ohneKommentare);
    assert.ok(m, `Panel ${r.id}`);
    assert.match(m[0], /role="tabpanel"/);
    assert.match(m[0], new RegExp(`aria-labelledby="reiter-${r.id}"`));
    assert.match(m[0], /\shidden[\s>]/);
  }
});

test('D5: der Titel jedes Bereichs (h1.titel) ist genau sein Name, die Marke im Kopf ist keine Ueberschrift', () => {
  const teile = ohneKommentare.split(/<div id="panel-/).slice(1);
  for (const t of teile) {
    const reiter = /data-reiter="([a-z]+)"/.exec(t)[1];
    const h1 = [...t.matchAll(/<h1 class="titel" id="([^"]+)">([^<]*)<\/h1>/g)];
    assert.equal(h1.length, 1, `genau ein h1.titel im Panel ${reiter}`);
    assert.equal(h1[0][2], REITER.find((r) => r.id === reiter).name, `Titel im Panel ${reiter}`);
  }
  // Der Kopf (#leiste) hat keine Ueberschrift; alle h1 der Seite stehen in den Panels.
  const kopf = /<div id="leiste"[\s\S]*?<\/header>/.exec(ohneKommentare)[0];
  assert.doesNotMatch(kopf, /<h1/);
  assert.equal([...ohneKommentare.matchAll(/<h1[\s>]/g)].length, 8);
  // Die Panels, deren Titel schon eine Kennung des alten Aufbaus tragen.
  assert.match(ohneKommentare, /<h1 class="titel" id="stil-titel">/);
  assert.match(ohneKommentare, /<h1 class="titel" id="kon-titel">/);
});

test('D6: der klebende Kopf (ein Pause-Knopf, Fehlersatz, Help), ein Stylesheet, kein Inline-Stil, kein Inline-Skript', () => {
  assert.match(ohneKommentare, /<body class="v-seite">/);
  assert.match(ohneKommentare, /<div id="leiste" class="kopf-band">/);
  assert.equal((ohneKommentare.match(/id="pause"/g) ?? []).length, 1);
  assert.doesNotMatch(ohneKommentare, /pause-leiste|leiste-karte/);
  assert.match(ohneKommentare, /<p id="speicher-meldung"[^>]*role="alert"[^>]*hidden/);
  assert.match(ohneKommentare, /<a id="hilfe-link"[^>]*href="hilfe\.html"[^>]*target="_blank"[^>]*rel="noopener"/);
  assert.deepEqual([...ohneKommentare.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]), ['./seite.css']);
  assert.doesNotMatch(ohneKommentare, /\sstyle=/);
  assert.deepEqual([...ohneKommentare.matchAll(/<script[^>]*>/g)].map((m) => m[0]), ['<script type="module" src="./main.ts">']);
  // keine zweite Schalter-Bauweise mehr
  assert.doesNotMatch(ohneKommentare, /class="schalter"|type="checkbox" role="switch"/);
});

test('D7: die Plaetze der Schalter und der anderen Bauer stehen leer in index.html', () => {
  for (const id of [
    'augenbalken-zeile', 'strict-zeile', 'erw-ersatz-zeile', 'erw-inhalt-zeile', 'ruhig-zeile', 'kon-werbung-zeile', 'kon-leerlauf-zeile',
    'kon-tabtitel-zeile', 'kon-meldungen-zeile', 'kon-besuche-zeile', 'notiz-schalter-zeile',
  ]) assert.match(ohneKommentare, new RegExp(`<div id="${id}" class="schalter-ort[ "][^>]*></div>`), id);
  for (const id of ['video-zeile', 'pack-feld-ort', 'vorschau-wahl-ort']) assert.match(ohneKommentare, new RegExp(`<div id="${id}"></div>`), id);
  // Die Zeilen ohne Schalter bleiben, wie sie sind.
  for (const id of ['kon-blitz-zeile', 'kon-minuten-zeile', 'kon-cursor-zeile']) assert.ok(ohneKommentare.includes(`id="${id}"`), id);
});
