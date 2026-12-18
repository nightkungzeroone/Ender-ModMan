import type { ModEntry, ModProfile, ProfileScope } from "./types";

export function modInScope(source: ModEntry["source"], scope: ProfileScope): boolean {
  if (scope === "honmod") return source === "honmod" || source === "forgeHonmod";
  if (scope === "forge") return source === "forgeLoose" || source === "forgeHonmod";
  return true;
}

export interface ProfileDiff {
  exact: boolean;
  added: number; // enabled now, not in profile
  removed: number; // in profile (and installed), disabled now
  missing: string[]; // in profile, not installed anymore
}

export function computeProfileDiff(profile: ModProfile, mods: ModEntry[]): ProfileDiff {
  const scope: ProfileScope = profile.scope || "all";
  const inScope = mods.filter((m) => modInScope(m.source, scope));
  const installedLower = new Set(inScope.map((m) => m.key.toLowerCase()));
  const savedLower = new Set(profile.enabledKeys.map((k) => k.toLowerCase()));

  let added = 0;
  let removed = 0;
  for (const m of inScope) {
    const inSaved = savedLower.has(m.key.toLowerCase());
    if (m.enabled && !inSaved) added++;
    if (!m.enabled && inSaved) removed++;
  }

  const missing = profile.enabledKeys.filter((k) => !installedLower.has(k.toLowerCase()));
  return {
    exact: added === 0 && removed === 0 && missing.length === 0,
    added,
    removed,
    missing,
  };
}
