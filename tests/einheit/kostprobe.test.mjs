// Einheitstests der Kostprobe (Demo-Bauplan 322 Abschnitt 5.3, Auftrag A2, Regeln K3 bis K5 und F9): Datendatei, Pruefsummen (Abweichung bricht ab), Ladeliste des Baus
// (gesetzter fehlender Ordner, Standard fehlt, leer, unvollstaendig, Metadaten), die Testliste nur im Testbau, keine Bilddatei im Git (K5), kein Weg ueber Content-Scripts (K3),
// Erlaubnisliste, Befehl und BUILD.md des Release-Skripts (F9). Die echten Quellbilder fehlen auf fremden Rechnern: dann wird ihr Teil laut uebersprungen.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { KOSTPROBE_ORDNER, KOSTPROBE_ROLLEN, kostprobeAdresse } from '../../src/kostprobe.ts';
import { kostprobeBilder, kostprobeListeDatei, pruefeKostprobeSatz } from '../../scripts/kostprobe-pruefung.mjs';
import { pruefeWebpDateien } from '../../scripts/webp-pruefung.mjs';
import { RASTER_ORTE_ERLAUBT, bauBefehl, baueBuildMd } from '../../scripts/release/firefox.mjs';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATEI = join(WURZEL, 'data/kostprobe.json');
const daten = JSON.parse(readFileSync(DATEI, 'utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const temp = () => mkdtempSync(join(tmpdir(), 'veil-kostprobe-einheit-'));

test('Datendatei: zwei Rollen in fester Reihenfolge, Name, SHA-256 und Masse, keine Pfade', () => {
  assert.equal(daten.version, 1);
  assert.deepEqual(daten.bilder.map((b) => b.rolle), ['gesicht', 'sticker']);
  assert.deepEqual([...KOSTPROBE_ROLLEN], ['gesicht', 'sticker']);
  for (const b of daten.bilder) {
    assert.equal(b.datei, `${b.rolle}.webp`);
    assert.match(b.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(b.breite) && Number.isInteger(b.hoehe) && b.breite > 0 && b.hoehe > 0 && b.breite <= 1600 && b.hoehe <= 1600, b.rolle);
  }
  // Das Gesicht ist 3:4 wie ein Patch-Bild, der Sticker ein Quadrat.
  const g = daten.bilder[0];
  assert.equal(g.breite * 4, g.hoehe * 3);
  assert.equal(daten.bilder[1].breite, daten.bilder[1].hoehe);
  const text = readFileSync(DATEI, 'utf8');
  assert.ok(!/\/Users\/|\/home\/|[A-Za-z]:\\|\d{4}-\d{2}-\d{2}T/.test(text), 'Pfad oder Uhrzeit in der Datendatei');
  assert.ok(!text.includes('—') && !text.includes('–'));
});

test('SHA-256 der Quellbilder passt zur Datendatei, kein EXIF, XMP, ICC (ohne Bilder laut uebersprungen)', (t) => {
  const ordner = join(WURZEL, '../02 Assets Mia/kostprobe');
  const fehlend = daten.bilder.filter((b) => !existsSync(join(ordner, b.datei)));
  if (fehlend.length) {
    console.warn(`UEBERSPRUNGEN (laut): Kostprobe-Bilder fehlen ausserhalb des Repos: ${fehlend.map((b) => b.datei).join(', ')}`);
    t.skip('Kostprobe-Bilder fehlen');
    return;
  }
  const bilder = daten.bilder.map((b) => [`kostprobe/${b.rolle}.webp`, readFileSync(join(ordner, b.datei))]);
  for (const b of daten.bilder) assert.equal(sha(readFileSync(join(ordner, b.datei))), b.sha256, b.datei);
  pruefeWebpDateien(bilder); // wirft bei EXIF oder XMP
  for (const [, bytes] of bilder) assert.ok(!bytes.includes(Buffer.from('ICCP')), 'ICC-Profil');
});

// Satz mit eigenen Bytes: die Daten kennen Kennung, Datei und Pruefsumme.
const bytesVon = { 'gesicht.webp': Buffer.from('gesicht-test'), 'sticker.webp': Buffer.from('sticker-test') };
const testDaten = { bilder: daten.bilder.map((b) => ({ rolle: b.rolle, datei: b.datei, sha256: sha(bytesVon[b.datei]) })) };

test('Pruefsatz: leer, vollstaendig, unvollstaendig, abweichende SHA-256, fehlerhafte Daten', () => {
  assert.deepEqual(pruefeKostprobeSatz(testDaten, () => null), { art: 'keine', bilder: [] });
  const satz = pruefeKostprobeSatz(testDaten, (d) => bytesVon[d] ?? null);
  assert.equal(satz.art, 'satz');
  assert.deepEqual(satz.bilder.map((b) => [b.rolle, b.datei]), [['gesicht', 'gesicht.webp'], ['sticker', 'sticker.webp']]);
  assert.throws(() => pruefeKostprobeSatz(testDaten, (d) => (d === 'sticker.webp' ? null : bytesVon[d])), /unvollstaendig.*sticker\.webp/);
  assert.throws(() => pruefeKostprobeSatz(testDaten, (d) => (d === 'gesicht.webp' ? null : bytesVon[d])), /unvollstaendig.*gesicht\.webp/);
  // Abweichende Pruefsumme: jedes der beiden Bilder bricht den Bau ab.
  assert.throws(() => pruefeKostprobeSatz(testDaten, (d) => (d === 'gesicht.webp' ? Buffer.from('anderes bild') : bytesVon[d])), /gesicht\.webp passt nicht.*SHA-256 weicht ab/);
  assert.throws(() => pruefeKostprobeSatz(testDaten, (d) => (d === 'sticker.webp' ? Buffer.from('anderes bild') : bytesVon[d])), /sticker\.webp passt nicht.*SHA-256 weicht ab/);
  // Daten: leer, null, nur eine Rolle, falsche Rolle
  assert.throws(() => pruefeKostprobeSatz({ bilder: [] }, () => null), /leer oder fehlerhaft/);
  assert.throws(() => pruefeKostprobeSatz(null, () => null), /leer oder fehlerhaft/);
  assert.throws(() => pruefeKostprobeSatz({ bilder: [testDaten.bilder[0]] }, () => null), /leer oder fehlerhaft/);
  assert.throws(() => pruefeKostprobeSatz({ bilder: [testDaten.bilder[0], { ...testDaten.bilder[1], rolle: 'herz' }] }, () => null), /leer oder fehlerhaft/);
});

function schreibeSatz(ordner, aenderung = {}) {
  mkdirSync(ordner, { recursive: true });
  for (const [datei, bytes] of Object.entries(bytesVon)) writeFileSync(join(ordner, datei), aenderung[datei] ?? bytes);
}

test('Ladeliste des Baus (K4): gesetzter fehlender Ordner ist ein Fehler, fehlender Standardordner und leerer Ordner warnen', () => {
  const wurzel = temp();
  try {
    const liste = join(wurzel, 'liste.json');
    writeFileSync(liste, JSON.stringify(testDaten));
    const warnungen = [];
    const o = (env, standardOrdner = join(wurzel, 'standard') + '/') => ({ env, standardOrdner, standardListe: liste, warne: (t) => warnungen.push(t) });
    // gesetzt, aber der Ordner fehlt: Fehler, keine Warnung
    assert.throws(() => kostprobeBilder(o({ VEIL_KOSTPROBE: join(wurzel, 'gibt-es-nicht') })), /VEIL_KOSTPROBE zeigt auf einen Ordner, den es nicht gibt/);
    assert.equal(warnungen.length, 0);
    // Standardordner fehlt: Warnung und kein Bild (Platzhalter)
    assert.deepEqual(kostprobeBilder(o({})), []);
    assert.equal(warnungen.length, 1);
    assert.match(warnungen[0], /Platzhalter/);
    // gesetzter, leerer Ordner: Warnung und kein Bild
    const leer = join(wurzel, 'leer');
    mkdirSync(leer);
    assert.deepEqual(kostprobeBilder(o({ VEIL_KOSTPROBE: leer })), []);
    assert.equal(warnungen.length, 2);
    // voller Satz im Standardordner: beide Bilder, Ziel kostprobe/<rolle>.webp
    schreibeSatz(join(wurzel, 'standard'));
    const voll = kostprobeBilder(o({}));
    assert.deepEqual(voll.map((b) => b.relativeDest), ['kostprobe/gesicht.webp', 'kostprobe/sticker.webp']);
    for (const b of voll) assert.ok(existsSync(b.absoluteSrc) && b.absoluteSrc.startsWith(join(wurzel, 'standard')), b.absoluteSrc);
    assert.equal(warnungen.length, 2);
    // gesetzter Ordner (relativ oder absolut) mit vollem Satz geht auch
    const eigener = join(wurzel, 'eigener');
    schreibeSatz(eigener);
    assert.equal(kostprobeBilder(o({ VEIL_KOSTPROBE: eigener })).length, 2);
    // unvollstaendiger Satz bricht ab
    const halb = join(wurzel, 'halb');
    schreibeSatz(halb);
    rmSync(join(halb, 'sticker.webp'));
    assert.throws(() => kostprobeBilder(o({ VEIL_KOSTPROBE: halb })), /unvollstaendiger Satz/);
    // abweichende SHA-256 bricht ab, im gesetzten wie im Standardordner
    const falsch = join(wurzel, 'falsch');
    schreibeSatz(falsch, { 'gesicht.webp': Buffer.from('anderes bild') });
    assert.throws(() => kostprobeBilder(o({ VEIL_KOSTPROBE: falsch })), /SHA-256 weicht ab/);
    assert.throws(() => kostprobeBilder(o({}, falsch + '/')), /SHA-256 weicht ab/);
  } finally {
    rmSync(wurzel, { recursive: true, force: true });
  }
});

test('Testliste: VEIL_KOSTPROBE_LISTE gilt nur mit WXT_TESTHAKEN=1, ein Release-Bau prueft immer gegen die Datei im Repo', () => {
  const wurzel = temp();
  try {
    const repoListe = join(wurzel, 'repo.json');
    const testListe = join(wurzel, 'test.json');
    writeFileSync(repoListe, JSON.stringify({ bilder: daten.bilder.map((b) => ({ rolle: b.rolle, datei: b.datei, sha256: b.sha256 })) }));
    writeFileSync(testListe, JSON.stringify(testDaten));
    assert.equal(kostprobeListeDatei({ WXT_TESTHAKEN: '1', VEIL_KOSTPROBE_LISTE: testListe }, repoListe), testListe);
    for (const env of [{ VEIL_KOSTPROBE_LISTE: testListe }, { WXT_TESTHAKEN: '', VEIL_KOSTPROBE_LISTE: testListe }, { WXT_TESTHAKEN: '0', VEIL_KOSTPROBE_LISTE: testListe }, { WXT_TESTHAKEN: '1' }]) {
      assert.equal(kostprobeListeDatei(env, repoListe), repoListe, JSON.stringify(env));
    }
    // Bau: mit Testhaken und Testliste gruen, ohne Testhaken (Release) bricht dieselbe Kostprobe an der Liste im Repo
    const ordner = join(wurzel, 'bilder');
    schreibeSatz(ordner);
    const o = (env) => ({ env: { VEIL_KOSTPROBE: ordner, VEIL_KOSTPROBE_LISTE: testListe, ...env }, standardOrdner: join(wurzel, 'x/'), standardListe: repoListe, warne: () => {} });
    assert.equal(kostprobeBilder(o({ WXT_TESTHAKEN: '1' })).length, 2);
    assert.throws(() => kostprobeBilder(o({ WXT_TESTHAKEN: '' })), /SHA-256 weicht ab/);
    assert.throws(() => kostprobeBilder(o({})), /SHA-256 weicht ab/);
  } finally {
    rmSync(wurzel, { recursive: true, force: true });
  }
});

test('Metadaten (K4): ein Kostprobe-Bild mit EXIF oder XMP bricht den Bau ab, die Ladeliste geht durch dieselbe Pruefung wie Chibis und Beispiele', () => {
  // ein kleines WebP-Geruest: RIFF, WEBP, ein VP8L-Chunk und optional EXIF oder XMP
  const chunk = (name, nutz) => {
    const k = Buffer.alloc(8 + nutz.length + (nutz.length & 1));
    k.write(name, 0, 'latin1');
    k.writeUInt32LE(nutz.length, 4);
    nutz.copy(k, 8);
    return k;
  };
  const webp = (...chunks) => {
    const inhalt = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
    const kopf = Buffer.alloc(8);
    kopf.write('RIFF', 0, 'latin1');
    kopf.writeUInt32LE(inhalt.length, 4);
    return Buffer.concat([kopf, inhalt]);
  };
  const sauber = webp(chunk('VP8L', Buffer.from([0x2f, 0, 0, 0, 0])));
  pruefeWebpDateien([['kostprobe/gesicht.webp', sauber]]);
  assert.throws(() => pruefeWebpDateien([['kostprobe/gesicht.webp', webp(chunk('VP8L', Buffer.from([0x2f, 0, 0, 0, 0])), chunk('EXIF', Buffer.from('Name')))]]), /kostprobe\/gesicht\.webp enthaelt Metadaten \(EXIF\)/);
  assert.throws(() => pruefeWebpDateien([['kostprobe/sticker.webp', webp(chunk('XMP ', Buffer.from('<x/>')), chunk('VP8L', Buffer.from([0x2f, 0, 0, 0, 0])))]]), /kostprobe\/sticker\.webp enthaelt Metadaten \(XMP\)/);
  const text = readFileSync(join(WURZEL, 'wxt.config.ts'), 'utf8');
  assert.ok(/\.\.\.kostprobeBilder\(\)/.test(text) && /pruefeWebpDateien\(kopiert/.test(text), 'Kostprobe geht durch die Metadaten-Pruefung');
  assert.ok(text.indexOf('...kostprobeBilder()') < text.indexOf('pruefeWebpDateien(kopiert'), 'Pruefung nach der Liste');
});

test('wxt.config.ts: VEIL_KOSTPROBE, Ziel kostprobe/<rolle>.webp, kein web_accessible_resources (K3)', () => {
  const text = readFileSync(join(WURZEL, 'wxt.config.ts'), 'utf8');
  assert.ok(text.includes('VEIL_KOSTPROBE') && text.includes('data/kostprobe.json') && text.includes("'../02 Assets Mia/kostprobe/'"));
  assert.ok(!/web_accessible_resources/.test(text.replace(/\/\/.*$/gm, '')), 'kein web_accessible_resources');
  assert.ok(!/kostprobe/i.test(text.replace(/\/\/.*$/gm, '').replace(/kostprobeBilder|kostprobeDateien|kostprobe-pruefung|kostprobe\.json|\.\.\/02 Assets Mia\/kostprobe\/|VEIL_KOSTPROBE/g, '')), 'Kostprobe nur ueber die bekannten Stellen');
  const skript = readFileSync(join(WURZEL, 'scripts/kostprobe-pruefung.mjs'), 'utf8');
  assert.ok(skript.includes('`kostprobe/${b.rolle}.webp`'));
});

test('K3: kein Content-Script, kein Schleier, kein Hintergrund und kein Erkenner kennt die Kostprobe, nur die Schau', () => {
  const dateien = (ordner) => {
    const aus = [];
    for (const e of readdirSync(ordner, { withFileTypes: true })) {
      const p = join(ordner, e.name);
      if (e.isDirectory()) aus.push(...dateien(p));
      else if (/\.(ts|mjs|css|html|json)$/.test(e.name)) aus.push(p);
    }
    return aus;
  };
  const gesperrt = ['src/schleier', 'src/erkenner', 'src/hintergrund', 'src/ersatz', 'src/player', 'src/riegel', 'src/blitz', 'src/werbung', 'entrypoints/content'].map((o) => join(WURZEL, o));
  const einzelne = ['entrypoints/background.ts', 'entrypoints/wurzel-haken.content.ts'].map((o) => join(WURZEL, o));
  for (const d of [...gesperrt.flatMap((o) => (existsSync(o) ? dateien(o) : [])), ...einzelne.filter((e) => existsSync(e))]) {
    assert.ok(!/kostprobe/i.test(readFileSync(d, 'utf8')), `${d.slice(WURZEL.length + 1)} kennt die Kostprobe`);
  }
  // Die Kostprobe selbst importiert nichts aus Schleier oder Content-Script
  const eigen = readFileSync(join(WURZEL, 'src/kostprobe.ts'), 'utf8');
  assert.ok(!/from\s+['"][^'"]*(schleier|entrypoints\/content|erkenner)/.test(eigen));
  // Der Zeichner der Schau ist der eine Benutzer
  assert.ok(readFileSync(join(WURZEL, 'src/oberflaeche/vorschau/zeichner.ts'), 'utf8').includes("from '../../kostprobe'"));
});

test('Adresse: nur wenn der HEAD-Abruf ok ist, sonst null', async () => {
  assert.equal(KOSTPROBE_ORDNER, 'kostprobe');
  const anfragen = [];
  globalThis.browser = { runtime: { getURL: (p) => `chrome-extension://abc${p}` } };
  globalThis.fetch = async (url, opt) => {
    anfragen.push([url, opt?.method]);
    if (url.endsWith('/kostprobe/gesicht.webp')) return { ok: true };
    if (url.endsWith('/kostprobe/sticker.webp')) return { ok: false };
    throw new Error('nicht erreichbar');
  };
  try {
    assert.equal(await kostprobeAdresse('gesicht'), 'chrome-extension://abc/kostprobe/gesicht.webp');
    assert.equal(await kostprobeAdresse('sticker'), null);
    globalThis.fetch = async () => {
      throw new Error('nicht erreichbar');
    };
    assert.equal(await kostprobeAdresse('gesicht'), null);
    assert.deepEqual(anfragen.map((a) => a[1]), ['HEAD', 'HEAD']);
  } finally {
    delete globalThis.browser;
    delete globalThis.fetch;
  }
});

test('K5: keine Kostprobe-Bilddatei im Git, kein getracktes Bild mit den Pruefsummen der Liste', () => {
  let tracked;
  try {
    tracked = execFileSync('git', ['ls-files', '-z'], { cwd: WURZEL, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  } catch (e) {
    console.warn(`UEBERSPRUNGEN (laut): git ls-files nicht lesbar (${e.message})`);
    return;
  }
  assert.ok(tracked.length > 100, 'git ls-files liefert zu wenig Dateien');
  const unter = tracked.filter((d) => d.split('/').some((teil) => teil === 'kostprobe'));
  assert.deepEqual(unter, [], 'Datei unter kostprobe/ im Git');
  const hashes = new Set(daten.bilder.map((b) => b.sha256));
  for (const d of tracked) {
    const p = join(WURZEL, d);
    if (!existsSync(p) || !statSync(p).isFile() || statSync(p).size > 64 * 1024 * 1024) continue;
    assert.ok(!hashes.has(sha(readFileSync(p))), `${d} ist ein Kostprobe-Bild`);
  }
});

test('Release-Skript (F9): Erlaubnisliste, Befehl und BUILD.md kennen extern/kostprobe und VEIL_KOSTPROBE', () => {
  for (const ok of ['public/icons/a.png', 'extern/beispiel/a.webp', 'extern/kostprobe/gesicht.webp', 'extern/kostprobe/sticker.webp']) assert.ok(RASTER_ORTE_ERLAUBT.test(ok), ok);
  for (const schlecht of ['extern/kostproben/a.webp', 'kostprobe/gesicht.webp', 'src/kostprobe/a.webp', 'extern/kostprobe.webp', 'public/kostprobe/a.webp', 'docs/kostprobe/x.png']) assert.ok(!RASTER_ORTE_ERLAUBT.test(schlecht), schlecht);
  assert.ok(bauBefehl({ kanal: 'amo', baudatum: '2026-11-06' }).includes('VEIL_KOSTPROBE=extern/kostprobe'));
  const md = baueBuildMd({
    version: '0.8.0', kanal: 'amo', baudatum: '2026-11-06', system: 'macOS 99', node: 'v99', npm: '99', ort: { version: '1' }, modelle: [],
    kern: [], chibi: [], beispiel: [], kostprobe: ['gesicht.webp', 'sticker.webp'],
  });
  for (const teil of ['extern/kostprobe', 'gesicht.webp', 'sticker.webp', 'VEIL_KOSTPROBE=extern/kostprobe', 'kostprobe/gesicht.webp', 'data/kostprobe.json', '`VEIL_KOSTPROBE`']) assert.ok(md.includes(teil), teil);
  assert.ok(!md.includes('—') && !md.includes('–'));
  // ohne Bilder bleibt die Liste "(none)" und der Text steht trotzdem
  assert.ok(baueBuildMd({ version: '1', kanal: 'amo', baudatum: '2026-11-06', system: 's', node: 'n', npm: 'n', ort: { version: '1' }, modelle: [], kern: [], chibi: [] }).includes('extern/kostprobe'));
  // Quelltext des Skripts: Nachbau setzt die Variable, loescht die des Entwicklers, Quellpaket nimmt die Bilder auf
  const skript = readFileSync(join(WURZEL, 'scripts/release/firefox.mjs'), 'utf8');
  assert.ok(skript.includes("VEIL_KOSTPROBE: 'extern/kostprobe'"));
  assert.ok(/for \(const k of \[[^\]]*'VEIL_KOSTPROBE'[^\]]*'VEIL_KOSTPROBE_LISTE'/.test(skript), 'Nachbau raeumt VEIL_KOSTPROBE und die Testliste ab');
  assert.ok(skript.includes("path.join(stage, 'extern/kostprobe')") && skript.includes("'extern/kostprobe'"));
});

test('Testbau: test-all.mjs setzt Kostprobe und Liste aus synthetischen Bildern, der Release-Pruefbau bleibt ohne beides', () => {
  const t = readFileSync(join(WURZEL, 'scripts/test-all.mjs'), 'utf8');
  assert.ok(t.includes('baueKostprobeTest') && t.includes('TESTBAU.VEIL_KOSTPROBE = k.ordner') && t.includes('TESTBAU.VEIL_KOSTPROBE_LISTE = k.liste') && t.includes("TESTBAU.VEIL_KOSTPROBE_PFLICHT = '1'"));
  const release = t.slice(t.indexOf('const RELEASEBAU'), t.indexOf('\n', t.indexOf('const RELEASEBAU')));
  assert.ok(!release.includes('KOSTPROBE'), release);
  assert.ok(/OHNEKERN = \{[^}]*VEIL_KOSTPROBE:/s.test(t), 'der Bau ohne Bilder bekommt einen leeren Kostprobe-Ordner');
});
