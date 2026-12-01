export interface KostprobeDaten { bilder: { rolle: string; datei: string; sha256: string }[] }
export const KOSTPROBE_ROLLEN: readonly string[];
export function pruefeKostprobeSatz(
  daten: KostprobeDaten,
  lese: (datei: string) => Uint8Array | null,
): { art: 'keine' | 'satz'; bilder: { rolle: string; datei: string; bytes: Uint8Array }[] };
export function kostprobeListeDatei(env: Record<string, string | undefined>, standardListe: string): string;
export function kostprobeBilder(o: {
  env: Record<string, string | undefined>;
  standardOrdner: string;
  standardListe: string;
  warne?: (text: string) => void;
}): { absoluteSrc: string; relativeDest: string }[];
