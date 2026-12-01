// Test-Pack "nur da" (Demo, Sperre des Waehlens ohne Pack): das kleinste importierbare Pack. Es traegt KEINE Freischaltung (weder `stil:mia-patch` noch `zensur:sticker`)
// und nur die Lizenzdatei, ist aber ein echtes Pack (Kurzfassung in storage.local, IndexedDB-Meta). Damit sind ohne Pack gesperrte Stile (mosaik-wort, person-mosaik, person-blur,
// Custom) waehlbar, waehrend die Sperrlisten fuer Mia und Sticker gleich bleiben. Gemeinsam fuer Chromium und Firefox. Rein aus Bytes, nie eine Datei im Repo, keine Bilder.
// Eine echte Kurzfassung ohne IndexedDB reicht nicht (der Abgleich beim Oeffnen der Einstellungsseite loescht sie): das Pack muss ueber die Einstellungsseite importiert werden.
// Packs mit Mia-Gesicht oder Stickern baut `baueDummyPack` (scripts/pack/baue-pack.mjs, `ohneSticker` fuer Pack nur mit Patch).
import { schreibePack } from '../../src/pack/format.ts';

export const TEST_PACK_TITEL = 'Test pack (nothing unlocked)';
export const TEST_PACK_ID = 'test-nur-da';

export async function baueTestPackNurDa(opts = {}) {
  return schreibePack(
    { id: opts.id ?? TEST_PACK_ID, version: opts.version ?? '1.0.0', titel: TEST_PACK_TITEL, erstellt: '2026-01-01', mindestVeil: '0.0.1', freischaltungen: [] },
    [{ name: 'lizenz.txt', typ: 'text/plain', daten: new TextEncoder().encode('Test licence'), rolle: 'lizenz' }],
  );
}

// Zweites Test-Pack (Demo, Nachtrag 3): Freischaltung NUR `zensur:woerter`, ein Thema mit neutralen Testwoertern; kein `stil:mia-patch`, kein `zensur:sticker`, kein Bild. Damit kann ein Test
// pruefen, dass Themen-Chips erscheinen (die Themen kommen nur mit dieser Freischaltung), waehrend die Sperrlisten fuer Mia und Sticker gleich bleiben. `baueTestPackNurDa` bleibt unveraendert.
export const TEST_PACK_WOERTER_TITEL = 'Test pack (words only)';
export const TEST_PACK_WOERTER_ID = 'test-woerter';

export async function baueTestPackMitWoertern(opts = {}) {
  const themen = { themen: [{ id: 'probe', titel: 'Probe', woerter: ['TEST', 'PROBE', 'TEST ONE', 'TEST TWO', 'PROBE ONE'] }] };
  return schreibePack(
    { id: opts.id ?? TEST_PACK_WOERTER_ID, version: opts.version ?? '1.0.0', titel: TEST_PACK_WOERTER_TITEL, erstellt: '2026-01-01', mindestVeil: '0.0.1', freischaltungen: ['zensur:woerter'] },
    [
      { name: 'lizenz.txt', typ: 'text/plain', daten: new TextEncoder().encode('Test licence'), rolle: 'lizenz' },
      { name: 'woerter.json', typ: 'application/json', daten: new TextEncoder().encode(JSON.stringify(themen)), rolle: 'woerter' },
    ],
  );
}
