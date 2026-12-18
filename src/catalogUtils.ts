import type { CatalogModEntry, ModEntry } from "./types";

/**
 * Matches HoNR_ModMan.exe's `utils.fix_mod_name`: alphanumeric characters only, lowercased.
 */
export function fixModName(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

interface ParsedVer {
  nums: number[];
  isPrerelease: boolean;
  preNums: number[];
  raw: string;
}

function parseVersion(raw: string): ParsedVer {
  const cleaned = raw.trim().replace(/^v(?=\d)/i, "");
  const isDevPrefix = /^dev[\s._-]/i.test(cleaned);
  const body = isDevPrefix ? cleaned.replace(/^dev[\s._-]+/i, "") : cleaned;
  const dashIdx = body.indexOf("-");
  const mainPart = dashIdx >= 0 ? body.slice(0, dashIdx) : body;
  const prePart = dashIdx >= 0 ? body.slice(dashIdx + 1) : "";

  const nums = (mainPart.match(/\d+/g) ?? []).map((n) => Number.parseInt(n, 10));
  const preNums = (prePart.match(/\d+/g) ?? []).map((n) => Number.parseInt(n, 10));
  const isPrerelease = isDevPrefix || /(alpha|beta|rc|dev|pre)/i.test(prePart);
  return { nums, isPrerelease, preNums, raw: cleaned.toLowerCase() };
}

function cmpNumArrays(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/**
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const ta = a.trim();
  const tb = b.trim();
  if (ta.toLowerCase() === tb.toLowerCase()) return 0;
  const pa = parseVersion(ta);
  const pb = parseVersion(tb);
  if (pa.nums.length === 0 || pb.nums.length === 0) {
    return pa.raw.localeCompare(pb.raw);
  }
  const main = cmpNumArrays(pa.nums, pb.nums);
  if (main !== 0) return main;
  if (pa.isPrerelease !== pb.isPrerelease) {
    return pa.isPrerelease ? -1 : 1;
  }
  if (pa.isPrerelease) {
    const pre = cmpNumArrays(pa.preNums, pb.preNums);
    if (pre !== 0) return pre;
  }
  return pa.raw === pb.raw ? 0 : pa.raw.localeCompare(pb.raw);
}

export function isNewerVersion(candidate: string, current: string): boolean {
  if (!candidate.trim() || !current.trim()) return false;
  return compareVersions(candidate, current) > 0;
}

export type CatalogMatchStatus = "notInstalled" | "installed" | "update" | "newerLocal";

export interface CatalogMatch {
  status: CatalogMatchStatus;
  /** All matching local `.honmod` files (usually 0 or 1; may be >1 if older version file was kept). */
  localMatches: ModEntry[];
  /** Primary (highest version) installed match. */
  primary: ModEntry | null;
  /** Older/other local `.honmod` files with a different filename that should be replaced on update. */
  supersededKeys: string[];
  /** Also installed via Newerth Forge (read-only) — informational only. */
  forgeMatch: ModEntry | null;
}

export function matchCatalogMod(entry: CatalogModEntry, allMods: ModEntry[]): CatalogMatch {
  const targetName = fixModName(entry.modName?.trim() || entry.name);
  const targetFile = entry.fileName.trim().toLowerCase();

  const localMatches = allMods.filter((m) => {
    if (m.source !== "honmod") return false;
    if (m.filename && m.filename.toLowerCase() === targetFile) return true;
    return targetName.length > 0 && fixModName(m.name) === targetName;
  });

  const forgeMatch =
    allMods.find(
      (m) =>
        m.source === "forgeHonmod" &&
        !m.required &&
        ((m.filename && m.filename.toLowerCase() === targetFile) ||
          (targetName.length > 0 && fixModName(m.name) === targetName))
    ) ?? null;

  if (localMatches.length === 0) {
    return {
      status: "notInstalled",
      localMatches: [],
      primary: null,
      supersededKeys: [],
      forgeMatch,
    };
  }

  const sorted = [...localMatches].sort((a, b) => compareVersions(b.version, a.version));
  const primary = sorted[0];
  const supersededKeys = localMatches
    .filter((m) => (m.filename ?? "").toLowerCase() !== targetFile)
    .map((m) => m.key);

  const cmp = compareVersions(entry.version, primary.version);
  const status: CatalogMatchStatus =
    cmp > 0 ? "update" : cmp < 0 ? "newerLocal" : "installed";

  return {
    status,
    localMatches,
    primary,
    supersededKeys,
    forgeMatch,
  };
}

export function formatShortDate(iso: string | null | undefined, lang: "en" | "th"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}
