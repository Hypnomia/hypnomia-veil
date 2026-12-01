// Mias Notiz: Lesen und Schreiben von `storage.local.packNotiz` und die Uhr (Demo-Bauplan 322 Abschnitt 3). Die Regeln stehen in logik.ts (rein).
// Muster: `ladeEinstieg` in src/einstieg/vertrag.ts. Der Testhaken der Uhr folgt dem Muster in src/hintergrund/version.ts: er steht nur im Testbau
// (`WXT_TESTHAKEN` ist eine Bau-Konstante, im Release wird der Zweig samt Text `veil-pack-notiz` entfernt; scripts/testhaken-spuren.mjs sucht danach).
import { PACK_NOTIZ_SCHLUESSEL, vervollstaendigePackNotiz, type PackNotizStand } from './logik.ts';

const TESTBAU = import.meta.env.WXT_TESTHAKEN === '1';

// Liest und vervollstaendigt den Stand. Ein fehlender Schluessel (nie geschrieben) gibt die Voreinstellung; ein Lesefehler gibt null (ungelesen): dann
// zeigt die Notiz nichts und der Aufrufer schreibt nichts. Wirft nie.
export async function ladePackNotiz(): Promise<PackNotizStand | null> {
  try {
    const a = await browser.storage.local.get(PACK_NOTIZ_SCHLUESSEL);
    return vervollstaendigePackNotiz(a[PACK_NOTIZ_SCHLUESSEL]);
  } catch {
    return null;
  }
}

// Schreibt den Stand (vorher vervollstaendigt). Der Aufrufer faengt Fehler selbst ab und zeigt dann den Speicherfehler-Satz.
export async function speicherePackNotiz(stand: PackNotizStand): Promise<void> {
  await browser.storage.local.set({ [PACK_NOTIZ_SCHLUESSEL]: vervollstaendigePackNotiz(stand) });
}

// Die Uhr der Notiz. Im Release immer `new Date()`. Im Testbau liefert ein Objekt `{ uhr: <ms> }` in storage.local unter `veil-pack-notiz` dieses Datum.
export async function jetztFuerNotiz(): Promise<Date> {
  if (TESTBAU) {
    try {
      const roh = (await browser.storage.local.get('veil-pack-notiz'))['veil-pack-notiz'] as { uhr?: unknown } | null | undefined;
      const uhr = roh && typeof roh === 'object' ? roh.uhr : undefined;
      if (typeof uhr === 'number' && Number.isFinite(uhr) && uhr > 0) return new Date(uhr);
    } catch {
      // Speicher nicht lesbar: die echte Uhr
    }
  }
  return new Date();
}
