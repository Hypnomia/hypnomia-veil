// Kostprobe-Bilder der Schau gesperrter Stile (Demo-Bauplan 322 Abschnitt 5.3, Regeln K3 bis K5): zwei Bilder (Mias Gesicht, ein Sticker), die der Bau aus einem Ordner
// ausserhalb des Repos nach `kostprobe/<rolle>.webp` in die Erweiterung kopiert, nie ins Repo. Die Pruefsummen stehen in `data/kostprobe.json`. Reine Funktionen auf Bytes
// und Umgebung, damit sie in Node getestet werden koennen; wxt.config.ts ruft `kostprobeBilder`.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const KOSTPROBE_ROLLEN = ['gesicht', 'sticker'];

// Prueft den Satz gegen die Daten (`bilder: [{ rolle, datei, sha256 }]`). `lese(datei)` liefert die Bytes der Quelldatei oder null. Ergebnis `{ art, bilder }`:
// `keine` (kein Bild da: der Bau warnt und kopiert nichts) oder `satz` (beide da, SHA-256 passt). Wirft bei unvollstaendigem Satz oder abweichender Pruefsumme.
export function pruefeKostprobeSatz(daten, lese) {
  const rollen = Array.isArray(daten?.bilder) ? daten.bilder.map((b) => b.rolle) : [];
  if (rollen.length !== KOSTPROBE_ROLLEN.length || KOSTPROBE_ROLLEN.some((r) => !rollen.includes(r))) {
    throw new Error('Kostprobe: data/kostprobe.json ist leer oder fehlerhaft (erwartet gesicht und sticker)');
  }
  const bytes = new Map(daten.bilder.map((b) => [b.rolle, lese(b.datei)]));
  const da = daten.bilder.filter((b) => bytes.get(b.rolle) != null);
  if (da.length === 0) return { art: 'keine', bilder: [] };
  if (da.length !== daten.bilder.length) {
    throw new Error(`Kostprobe: unvollstaendiger Satz, es fehlt ${daten.bilder.filter((b) => !da.includes(b)).map((b) => b.datei).join(', ')}`);
  }
  for (const b of daten.bilder) {
    const summe = createHash('sha256').update(bytes.get(b.rolle)).digest('hex');
    if (summe !== b.sha256) throw new Error(`Kostprobe: ${b.datei} passt nicht zu data/kostprobe.json (SHA-256 weicht ab)`);
  }
  return { art: 'satz', bilder: daten.bilder.map((b) => ({ rolle: b.rolle, datei: b.datei, bytes: bytes.get(b.rolle) })) };
}

// Welche Liste der Bau benutzt: immer `data/kostprobe.json`. Nur ein Testbau (WXT_TESTHAKEN=1) darf sie mit `VEIL_KOSTPROBE_LISTE=<datei>` ersetzen (synthetische
// Testbilder haben andere Pruefsummen); ein Release-Bau prueft immer gegen die Datei im Repo und ignoriert den Schalter.
export function kostprobeListeDatei(env, standardListe) {
  if (env.WXT_TESTHAKEN === '1' && env.VEIL_KOSTPROBE_LISTE) return path.resolve(env.VEIL_KOSTPROBE_LISTE);
  return standardListe;
}

// Die Dateien, die der Bau kopiert: `[{ absoluteSrc, relativeDest }]`. K4: ein gesetzter (VEIL_KOSTPROBE), fehlender Ordner ist ein Fehler; fehlt der Standardordner oder
// ist der Ordner leer, warnt der Bau und die Schau behaelt den Platzhalter; ein unvollstaendiger Satz oder eine abweichende SHA-256 bricht ab.
// `o`: { env, standardOrdner, standardListe, warne }.
export function kostprobeBilder({ env, standardOrdner, standardListe, warne = console.warn }) {
  const gesetzt = !!env.VEIL_KOSTPROBE;
  const ordner = gesetzt ? `${path.resolve(env.VEIL_KOSTPROBE)}/` : standardOrdner;
  if (!existsSync(ordner)) {
    if (gesetzt) throw new Error('Kostprobe: VEIL_KOSTPROBE zeigt auf einen Ordner, den es nicht gibt');
    warne('Kostprobe: Ordner 02 Assets Mia/kostprobe fehlt, die Schau zeigt die gemalten Platzhalter.');
    return [];
  }
  const daten = JSON.parse(readFileSync(kostprobeListeDatei(env, standardListe), 'utf8'));
  const satz = pruefeKostprobeSatz(daten, (datei) => (existsSync(`${ordner}${datei}`) ? readFileSync(`${ordner}${datei}`) : null));
  if (satz.art === 'keine') {
    warne('Kostprobe: keins der Bilder im Ordner, die Schau zeigt die gemalten Platzhalter.');
    return [];
  }
  return satz.bilder.map((b) => ({ absoluteSrc: `${ordner}${b.datei}`, relativeDest: `kostprobe/${b.rolle}.webp` }));
}
