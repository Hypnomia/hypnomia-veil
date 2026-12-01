// Kostprobe der Schau gesperrter Stile (Demo-Bauplan 322 Abschnitt 5.3, Regeln K2 bis K5): zwei Bilder (Mias Gesicht, ein Sticker), die der Bau aus `../02 Assets Mia/kostprobe/`
// nach `kostprobe/<rolle>.webp` in die Erweiterung kopiert (wxt.config.ts, `VEIL_KOSTPROBE`), nie ins Repo. Namen und SHA-256 stehen in `data/kostprobe.json`.
// Nur Erweiterungsseiten laden sie (die Schau in `src/oberflaeche/vorschau/zeichner.ts`); kein web_accessible_resources, kein Content-Script, kein Import aus `src/schleier`
// oder `entrypoints/content`. Fehlt ein Bild, malt die Schau den Platzhalter (`platzhalter.ts`).
export const KOSTPROBE_ORDNER = 'kostprobe';
export const KOSTPROBE_ROLLEN = ['gesicht', 'sticker'] as const;
export type KostprobeRolle = (typeof KOSTPROBE_ROLLEN)[number];

// Adresse des Bilds in der Erweiterung oder null, wenn der Bau es nicht mitgebracht hat (HEAD-Abruf der eigenen Datei, kein Netz).
export async function kostprobeAdresse(rolle: KostprobeRolle): Promise<string | null> {
  // getURL kennt nur gebaute Seiten als Typ; die Bilder kopiert erst der Bau hinein (wxt.config.ts), darum die Umwandlung.
  const url = (browser.runtime.getURL as (pfad: string) => string)(`/${KOSTPROBE_ORDNER}/${rolle}.webp`);
  try {
    const antwort = await fetch(url, { method: 'HEAD' });
    return antwort.ok ? url : null;
  } catch {
    return null;
  }
}
