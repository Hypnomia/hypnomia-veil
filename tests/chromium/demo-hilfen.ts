// Gemeinsame Hilfen der Demo-Tests (Sperre des Waehlens ohne Pack): ein Pack ueber die Oberflaeche der Einstellungsseite importieren und entfernen (eine blosse Kurzfassung in
// storage.local reicht dort nicht, der Abgleich beim Oeffnen loescht sie) und die Packs bauen. Nur Chromium; die Firefox-Tests nehmen `tests/gemeinsam/test-pack.mjs`.
import { expect, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { reiterFuer } from './einstellungen-ordnung';

export const DUMMY_TITEL = 'Dummy pack (synthetic pictures)';

// Das Dummy-Pack (Patch-Bilder, Sticker, Woerter); `ohneSticker` baut es ohne Sticker (dann nur `stil:mia-patch`, nicht `zensur:sticker`).
export async function dummyPack(opts: Record<string, unknown> = {}): Promise<Uint8Array> {
  const bauModul = '../../scripts/pack/baue-pack.mjs';
  const bau = (await import(bauModul)) as { baueDummyPack(o?: Record<string, unknown>): Promise<{ bytes: Uint8Array }> };
  return (await bau.baueDummyPack(opts)).bytes;
}

// Auf der geoeffneten Einstellungsseite `s`: Datei waehlen, Lizenz annehmen, warten bis der Titel steht.
// `vorAnnehmen`: laeuft nach der Dateiwahl und vor "Accept" (zum Beispiel um einen Altbestand erst jetzt zu schreiben, weil die Seite ihn beim Oeffnen zuruecksetzt).
export async function importiere(s: Page, ordner: string, bytes: Uint8Array, name: string, titel: string, vorAnnehmen?: () => Promise<void>): Promise<void> {
  const datei = path.join(ordner, name);
  await writeFile(datei, bytes);
  await s.locator('#datei').setInputFiles(datei);
  await reiterFuer(s, '#lizenz-block');
  if (vorAnnehmen) await vorAnnehmen();
  await s.locator('#annehmen').click();
  await reiterFuer(s, '#pack-titel');
  await expect(s.locator('#pack-titel')).toHaveText(titel, { timeout: 60_000 });
}

// Entfernt das Pack ueber die Oberflaeche (Frage, Ja), wartet auf "No pack yet".
export async function entfernePackUeberOberflaeche(s: Page): Promise<void> {
  await reiterFuer(s, '#entfernen');
  await s.locator('#entfernen').click();
  await reiterFuer(s, '#entfernen-frage');
  await s.locator('#entfernen-ja').click();
  await reiterFuer(s, '#pack-status');
  await expect(s.locator('#pack-status')).toContainText('No pack yet');
}
