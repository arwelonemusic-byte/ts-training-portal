const CYRILLIC_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

export function transliterateToSlug(input: string): string {
  const lowered = input.toLowerCase().trim();
  let out = "";
  for (const ch of lowered) {
    out += CYRILLIC_MAP[ch] ?? ch;
  }
  return out
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 62);
}

export const AVAILABLE_DISCORD_ROLES = [
  "Basic",
  "Rifleman",
  "MachineGunner",
  "Grenadier",
  "FTL",
  "SL",
  "PL",
] as const;

export const RESERVED_SLUGS = new Set(["new"]);
