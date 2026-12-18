import type {
  CatalogDownloadProgress,
  CatalogInstallResult,
  CatalogManifest,
  ConfigPatch,
  ProfileScope,
  WorkspaceSnapshot,
} from "./types";

const mockCatalogListeners = new Set<(p: CatalogDownloadProgress) => void>();

export function subscribeMockCatalogProgress(
  handler: (p: CatalogDownloadProgress) => void
): () => void {
  mockCatalogListeners.add(handler);
  return () => {
    mockCatalogListeners.delete(handler);
  };
}

// Lightweight preview mock when running `vite` in a plain browser (never used inside Tauri)
let mockSnap: WorkspaceSnapshot | null = null;
function initMock(): WorkspaceSnapshot {
  if (mockSnap) return mockSnap;
  mockSnap = {
    config: {
      gameDir: "C:\\Users\\Player\\AppData\\Local\\Juvio",
      language: "en",
      launchArgs: '-mod "heroes of newerth;extensions"',
      flexibleWhitespace: false,
      clearFilecache: true,
      enableForgeIntegration: false,
      showForgeRequired: false,
      autoEnableNewMods: false,
      showModVersions: true,
      viewMode: "list",
      enabledMods: {
        "honmod:OptLib.honmod": true,
        "honmod:ModOptionsHub_v1_1.honmod": true,
        "honmod:HealthBarPlusV2_3.honmod": true,
        "honmod:ClassicPick.honmod": true,
        "honmod:EmberforgeUI.honmod": true,
        "forge:KONGOR|SampleAvatar.SampleSkin_.DemoAuthor": true,
      },
      appliedHonmods: {
        "honmod:OptLib.honmod": { name: "OptLib", version: "1.2", filePath: "", sizeBytes: 169677, mtimeTicks: 1 },
        "honmod:ModOptionsHub_v1_1.honmod": { name: "Mod Options Hub", version: "1.1", filePath: "", sizeBytes: 162827, mtimeTicks: 1 },
        "honmod:HealthBarPlusV2_3.honmod": { name: "HealthBarPlus", version: "2.3", filePath: "", sizeBytes: 219894, mtimeTicks: 1 },
        "honmod:ClassicPick.honmod": { name: "Classic Pick", version: "1.0", filePath: "", sizeBytes: 1073123, mtimeTicks: 1 },
      },
      lastAppliedGameVer: "0.13.7",
      lastAppliedManifest: "88955:4979a",
      lastAppliedAt: "2026-12-17T01:52:00Z",
      profiles: [
        {
          id: "p-1",
          name: "Daily Play",
          scope: "all",
          createdAt: "2026-12-16T12:00:00Z",
          updatedAt: "2026-12-16T12:00:00Z",
          enabledKeys: ["honmod:OptLib.honmod", "honmod:HealthBarPlusV2_3.honmod"],
        },
        {
          id: "p-2",
          name: "HUD Only",
          scope: "honmod",
          createdAt: "2026-12-17T01:00:00Z",
          updatedAt: "2026-12-17T01:00:00Z",
          enabledKeys: ["honmod:OptLib.honmod", "honmod:ModOptionsHub_v1_1.honmod", "honmod:HealthBarPlusV2_3.honmod", "honmod:ClassicPick.honmod"],
        },
      ],
      activeProfileId: "p-1",
      forgeAdopted: true,
      catalogUrl: "https://github.com/nightkungzeroone/ender-mods/releases/latest/download/catalog.json",
    },
    configPath: "C:\\Users\\Player\\Ender-ModMan\\ender-modman.json",
    isPortable: true,
    gameDir: "C:\\Users\\Player\\AppData\\Local\\Juvio",
    gameDirValid: true,
    modsDir: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods",
    extensionsDir: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions",
    documentsJuvioDir: "C:\\Users\\Player\\Documents\\Juvio",
    gameVersion: "0.13.7",
    gameBranch: "prod",
    gameManifestId: "88955:4979a",
    gameUpdatedSinceApply: false,
    resourcesJzExists: true,
    resourcesJzSize: 8669008,
    resourcesJzMtime: "2026-12-17T01:52:00Z",
    forgeDetected: true,
    forgeRemovedKeys: [],
    staleWeForgeCount: 0,
    hasStartupSettingsBesideExe: null,
    hasVanillaSettings: true,
    hasExtensionsSettings: true,
    mods: [
      {
        key: "honmod:ClassicPick.honmod",
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: "ClassicPick.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\ClassicPick.honmod",
        name: "Classic Pick",
        version: "1.0",
        author: "WorldEnder",
        date: "17/12/2026",
        description: "The hero pick screen of the old game: Legion on the left, Hellbourne on the right, three boxes each.",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 1073123,
        fileCount: 51,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: true,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/cpick/bar_legion.tga", "ui/cpick/bar_hellbourne.tga", "ui/fe3/hero_select.package"],
        editCount: 2,
        copyCount: 49,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "honmod:EmberforgeUI.honmod",
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: "EmberforgeUI.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\EmberforgeUI.honmod",
        name: "Emberforge UI",
        version: "1.0.1",
        author: "WorldEnder",
        date: "16/12/2026",
        description: "Dark fantasy HUD for HoN Reborn: a carved bronze bar with a round hero portrait, live Life and Mana orbs, and a frame that catches fire as your ultimate levels up.",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "1.3",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 6268273,
        fileCount: 509,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: false,
        modifiedSinceApply: false,
        pending: "enable",
        requirements: [],
        incompatibilities: [{ name: "Dragonforge Legacy UI", version: null }, { name: "PhoenixUI", version: null }],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/hd_ui/ability_frames/ability_frame_boosted_down.dds", "ui/scripts/game/mid_bar.lua"],
        editCount: 6,
        copyCount: 503,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "honmod:HealthBarPlusV2_3.honmod",
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: "HealthBarPlusV2_3.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\HealthBarPlusV2_3.honmod",
        name: "HealthBarPlus",
        version: "2.3",
        author: "WORLDENDER",
        date: "16/12/2026",
        description: "Hero health bars with 1,000 / 500 / 250 ruler HP pips, account name colours, round or classic illusion and immunity timers, and status timers.",
        weblink: "https://github.com/nightkungzeroone/ender-mods",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 219894,
        fileCount: 6,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: true,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [{ name: "Mod Options Hub", version: null }],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/scripts/game/alt_info/alt_info_hero.lua", "ui/game/alt_info/alt_info_hero.interface"],
        editCount: 3,
        copyCount: 3,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "honmod:ModOptionsHub_v1_1.honmod",
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: "ModOptionsHub_v1_1.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\ModOptionsHub_v1_1.honmod",
        name: "Mod Options Hub",
        version: "1.1",
        author: "WORLDENDER",
        date: "11/12/2026",
        description: "Unified settings tab for HoN Reborn mods.",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 162827,
        fileCount: 4,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: true,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/icons/options/mod_options_hub.tga"],
        editCount: 3,
        copyCount: 1,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "honmod:OptLib.honmod",
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: "OptLib.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\OptLib.honmod",
        name: "OptLib",
        version: "1.2",
        author: "Chaca",
        date: "10/09/2026",
        description: "A library provided for option mods to specify where styles should be added and to ensure compatibility between them.",
        weblink: "https://honr-mods.blogspot.com/",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 169677,
        fileCount: 5,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: true,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: ["OptLib VIP"],
        applyAfter: [],
        touchedFiles: ["ui/elements/mods_honr_logo.dds"],
        editCount: 3,
        copyCount: 2,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "forge:settings|ScoreboardTeamGold",
        source: "forgeHonmod",
        forgeFolder: "settings",
        forgeCategory: "other",
        required: false,
        filename: "ScoreboardTeamGold.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\settings\\ScoreboardTeamGold.honmod",
        name: "ScoreboardTeamGold",
        version: "1.0.2",
        author: "WorldEnder",
        date: "16/12/2026",
        description: "Displays team gold totals directly on the in-game scoreboard.",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 14200,
        fileCount: 2,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: false,
        applied: false,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/game/scoreboard.interface"],
        editCount: 2,
        copyCount: 0,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "forge:settings|required:nf-custom-profile",
        source: "forgeHonmod",
        forgeFolder: "settings",
        forgeCategory: "Required",
        required: true,
        filename: "NF-Custom-Profile-v0.2.121-dev.honmod",
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\settings\\NF-Custom-Profile-v0.2.121-dev.honmod",
        name: "NF Custom Profile",
        version: "0.2.121",
        author: "DemoAuthor",
        date: "",
        description: "Shared custom profile names and icons with Newerth Forge cache.",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 98000,
        fileCount: 12,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: false,
        applied: false,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["ui/fe3/sections/system_bar.package"],
        editCount: 4,
        copyCount: 8,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "forge:~mods|SampleAvatarA.DemoAuthor",
        source: "forgeLoose",
        forgeFolder: "~mods",
        forgeCategory: "Avatars",
        required: false,
        filename: null,
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\~mods",
        name: "SampleAvatarA.DemoAuthor",
        version: "1.0.6",
        author: "",
        date: "",
        description: "Newerth Forge asset mod (Avatars, 490 files).",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 48200000,
        fileCount: 490,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: false,
        applied: false,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["heroes/kane/icon.png", "heroes/kane/katana/hero.entity"],
        editCount: 0,
        copyCount: 490,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "forge:KONGOR|SampleAvatar.SampleSkin_.DemoAuthor",
        source: "forgeLoose",
        forgeFolder: "KONGOR",
        forgeCategory: "Avatars-in-game",
        required: false,
        filename: null,
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\KONGOR",
        name: "SampleAvatar.SampleSkin_.DemoAuthor",
        version: "1.0.0",
        author: "",
        date: "",
        description: "Newerth Forge asset mod (Avatars-in-game, 175 files).",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 22400000,
        fileCount: 175,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: true,
        applied: true,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["heroes/sirbenzington/icon.png"],
        editCount: 0,
        copyCount: 175,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
      {
        key: "forge:settings|SampleEffects.DemoAuthor",
        source: "forgeLoose",
        forgeFolder: "settings",
        forgeCategory: "item",
        required: false,
        filename: null,
        filePath: "C:\\Users\\Player\\AppData\\Local\\Juvio\\settings",
        name: "SampleEffects.DemoAuthor",
        version: "1.0.2",
        author: "",
        date: "",
        description: "Newerth Forge asset mod (item, 28 files).",
        weblink: "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: 3100000,
        fileCount: 28,
        missingFiles: 0,
        blockedFiles: 0,
        enabled: false,
        applied: false,
        modifiedSinceApply: false,
        pending: "none",
        requirements: [],
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: ["items/recipes/codex/effects/base_1.dds"],
        editCount: 0,
        copyCount: 28,
        duplicateOfLocal: false,
        overriddenBy: [],
      },
    ],
    validation: {
      missingRequirements: [],
      incompatibilities: [],
      fileOverlaps: [
        {
          filePath: "ui/scripts/game/mid_bar.lua",
          modKeys: ["honmod:OptLib.honmod", "honmod:EmberforgeUI.honmod"],
          modNames: ["OptLib", "Emberforge UI"],
          kind: "edit",
        },
      ],
      orderCycle: null,
      applyOrder: ["Classic Pick", "Emberforge UI", "Mod Options Hub", "HealthBarPlus", "OptLib"],
      pendingEnable: 1,
      pendingDisable: 0,
      pendingUpdate: 0,
      totalPending: 1,
      blockingErrors: 0,
      honmodNeedsApply: true,
      forgeNeedsApply: false,
    },
    process: { gameRunning: false, launcherRunning: false, plainLauncherOpen: false },
  };
  return mockSnap;
}

function projectSnap(s: WorkspaceSnapshot): WorkspaceSnapshot {
  const out = structuredClone(s);
  if (!out.config.enableForgeIntegration) {
    out.forgeDetected = false;
    out.forgeRemovedKeys = [];
    out.staleWeForgeCount = 0;
    out.mods = out.mods.filter((m) => m.source === "honmod");
  }
  return out;
}

export function mockCall<T>(cmd: string, args?: Record<string, unknown>): T {
  const s = initMock();
  if (cmd === "get_workspace") return projectSnap(s) as T;
  if (cmd === "get_process_status") return structuredClone(s.process) as T;
  if (cmd === "get_mod_icons") return {} as T;
  if (cmd === "set_mod_enabled" && args) {
    const m = s.mods.find((x) => x.key === args.key);
    if (m) {
      m.enabled = Boolean(args.enabled);
      m.pending = m.enabled && !m.applied ? "enable" : !m.enabled && m.applied ? "disable" : "none";
      s.validation.pendingEnable = s.mods.filter((x) => x.pending === "enable").length;
      s.validation.pendingDisable = s.mods.filter((x) => x.pending === "disable").length;
      s.validation.totalPending = s.validation.pendingEnable + s.validation.pendingDisable;
      s.validation.honmodNeedsApply = s.validation.totalPending > 0;
    }
    return projectSnap(s) as T;
  }
  if (cmd === "set_mods_enabled_batch" && args) {
    const keys = new Set(((args.keys as string[]) || []).map((k) => k.toLowerCase()));
    const en = Boolean(args.enabled);
    for (const m of s.mods) {
      if (keys.has(m.key.toLowerCase())) {
        m.enabled = en;
        m.pending = m.enabled && !m.applied ? "enable" : !m.enabled && m.applied ? "disable" : "none";
      }
    }
    s.validation.pendingEnable = s.mods.filter((x) => x.pending === "enable").length;
    s.validation.pendingDisable = s.mods.filter((x) => x.pending === "disable").length;
    s.validation.totalPending = s.validation.pendingEnable + s.validation.pendingDisable;
    return projectSnap(s) as T;
  }
  if (cmd === "discard_pending") {
    for (const m of s.mods) {
      m.enabled = m.applied;
      m.pending = "none";
    }
    s.validation.pendingEnable = 0;
    s.validation.pendingDisable = 0;
    s.validation.pendingUpdate = 0;
    s.validation.totalPending = 0;
    s.validation.honmodNeedsApply = false;
    return projectSnap(s) as T;
  }
  if (cmd === "update_settings" && args?.patch) {
    const patch = { ...(args.patch as ConfigPatch) };
    if (typeof patch.catalogUrl === "string") {
      const trimmed = patch.catalogUrl.trim();
      if (!trimmed) {
        patch.catalogUrl = "";
      } else if (/^[\w.-]+\/[\w.-]+$/.test(trimmed)) {
        patch.catalogUrl = `https://github.com/${trimmed}/releases/latest/download/catalog.json`;
      } else if (/^https:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+\/?$/i.test(trimmed)) {
        const clean = trimmed.replace(/\/$/, "");
        patch.catalogUrl = `${clean}/releases/latest/download/catalog.json`;
      }
    }
    Object.assign(s.config, patch);
    return projectSnap(s) as T;
  }
  if (cmd === "get_catalog_thumbnail" && args?.url) {
    const u = String(args.url);
    const escXml = (v: string) =>
      v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const makeSvg = (glow: string, bar: string, sub: string) =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><radialGradient id="g" cx="50%" cy="40%" r="55%"><stop offset="0%" stop-color="${glow}" stop-opacity="0.9"/><stop offset="100%" stop-color="#050608"/></radialGradient><linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffe082"/><stop offset="100%" stop-color="#d47a00"/></linearGradient></defs><rect width="128" height="128" rx="18" fill="url(#g)" stroke="#d49b35" stroke-width="3"/><text x="64" y="64" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="64" fill="url(#e)">E</text><rect x="20" y="76" width="88" height="12" rx="4" fill="#12141a" stroke="#6b7280" stroke-width="2"/><rect x="23" y="79" width="58" height="6" rx="2" fill="${bar}"/><text x="64" y="106" text-anchor="middle" font-family="Georgia,serif" font-weight="800" font-size="14" fill="url(#e)">ENDER</text><text x="64" y="118" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="8.5" fill="#e5e7eb" letter-spacing="0.8">${escXml(sub)}</text></svg>`
      )}`;
    const makeCover = (glow: string, title: string, sub: string) =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><radialGradient id="bg" cx="50%" cy="40%" r="70%"><stop offset="0%" stop-color="${glow}" stop-opacity="0.45"/><stop offset="100%" stop-color="#0b0d12"/></radialGradient></defs><rect width="640" height="360" fill="url(#bg)"/><rect x="0" y="64" width="640" height="1" fill="#f0a43a" fill-opacity="0.45"/><text x="36" y="42" font-family="Georgia,serif" font-weight="800" font-size="22" fill="#f7be65">${escXml(title)}</text><text x="604" y="42" text-anchor="end" font-family="sans-serif" font-size="14" fill="#c5ccd9">${escXml(sub)}</text><rect x="64" y="138" width="512" height="54" rx="10" fill="#131720" stroke="#2f384c" stroke-width="2"/><rect x="78" y="152" width="340" height="26" rx="5" fill="${glow}"/><text x="320" y="255" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#9da6ba">Preview Screenshot · ${escXml(sub)}</text></svg>`
      )}`;
    if (u.includes("/previews/EnderHeroBars/bar-styles")) return makeCover("#f59e0b", "ENDER HERO BARS", "Bar Styles") as T;
    if (u.includes("/previews/EnderHeroBars/comparison")) return makeCover("#dc2626", "ENDER HERO BARS", "Comparison") as T;
    if (u.includes("/previews/EnderHeroBars/settings")) return makeCover("#b45309", "ENDER HERO BARS", "Settings") as T;
    if (u.includes("/previews/EnderHeroBars/")) return makeCover("#991b1b", "ENDER HERO BARS", "Cover") as T;
    if (u.includes("/previews/EnderObjectiveBars/")) return makeCover("#1d4ed8", "ENDER OBJECTIVE BARS", "Buildings & Bosses") as T;
    if (u.includes("/previews/EnderOptionsHub/")) return makeCover("#6d28d9", "ENDER OPTIONS HUB", "Settings Page") as T;
    if (u.includes("/previews/EnderUnitBars/")) return makeCover("#047857", "ENDER UNIT BARS", "Neutrals & Pets") as T;
    if (u.includes("EnderHeroBars")) return makeSvg("#991b1b", "#facc15", "HERO BARS") as T;
    if (u.includes("EnderObjectiveBars")) return makeSvg("#1d4ed8", "#ef4444", "OBJECTIVE BARS") as T;
    if (u.includes("EnderOptionsHub")) return makeSvg("#6d28d9", "#a855f7", "OPTIONS HUB") as T;
    if (u.includes("EnderUnitBars")) return makeSvg("#047857", "#22c55e", "UNIT BARS") as T;
    return null as T;
  }
  if (cmd === "fetch_catalog") {
    const url = String(args?.url || s.config.catalogUrl || "").trim();
    if (!url) {
      throw new Error("Catalog URL is not configured.");
    }
    let host = "github.com";
    try {
      host = new URL(url).host;
    } catch {
      // keep fallback
    }
    const mockCatalog: CatalogManifest = {
      schemaVersion: 1,
      title: "Ender Mods",
      updatedAt: "2026-12-18T00:00:00Z",
      sourceUrl: url,
      sourceHost: host,
      app: {
        version: "1.0.0",
        downloadUrl: "https://github.com/nightkungzeroone/Ender-ModMan/releases/latest",
        notes: "",
      },
      mods: [
        {
          id: "ender-hero-bars",
          name: "Ender Hero Bars",
          modName: "HealthBarPlus",
          version: "3.0",
          author: "WORLDENDER",
          category: "HUD",
          summary:
            "Hero health bars in three looks: a slanted steel blade, the classic bar of the old HoN with the hero's items above it, or the bar of HoN Reborn, with 1,000 / 500 / 250 ruler HP pips, account name colours, and timers.",
          changelog: "Rebranded to Ender Hero Bars v3.0 with three selectable styles and cleaner status timers.",
          fileName: "EnderHeroBars.honmod",
          sizeBytes: 201804,
          sha256: "0118bca73ad9b7e12af7eb90254731082dfdde2ce30c1c212c0ae4ca3effab2a",
          downloadUrl: "https://github.com/nightkungzeroone/ender-mods/releases/download/mods/EnderHeroBars.honmod",
          iconUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/icons/EnderHeroBars.png",
          thumbnailUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderHeroBars/cover.webp",
          previews: [
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderHeroBars/cover.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderHeroBars/bar-styles.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderHeroBars/comparison.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderHeroBars/settings.webp",
          ],
          webUrl: "https://github.com/nightkungzeroone/ender-mods",
          updatedAt: "2026-12-18T03:46:37Z",
          gameVersion: "0.13.7",
          tags: [],
          requirements: ["Ender Options Hub"],
          featured: true,
        },
        {
          id: "ender-objective-bars",
          name: "Ender Objective Bars",
          modName: "Ender Objective Bars",
          version: "3.0",
          author: "WORLDENDER",
          category: "HUD",
          summary:
            "Health bars for towers, barracks, bases and bosses, each with its own look: tower tiers I to IV, melee and ranged barracks, unit portraits, and countable pips. Includes ground item & rune labels.",
          changelog: "",
          fileName: "EnderObjectiveBars.honmod",
          sizeBytes: 684439,
          sha256: "bc958b547db5963bd44a662b43ab20d342b201427aa67c9197716b70c0c94ec2",
          downloadUrl: "https://github.com/nightkungzeroone/ender-mods/releases/download/mods/EnderObjectiveBars.honmod",
          iconUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/icons/EnderObjectiveBars.png",
          thumbnailUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderObjectiveBars/cover.webp",
          previews: [
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderObjectiveBars/cover.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderObjectiveBars/comparison.webp",
          ],
          webUrl: "https://github.com/nightkungzeroone/ender-mods",
          updatedAt: "2026-12-18T04:03:09Z",
          gameVersion: "0.13.7",
          tags: [],
          requirements: ["Ender Options Hub"],
          featured: false,
        },
        {
          id: "ender-options-hub",
          name: "Ender Options Hub",
          modName: "Mod Options Hub",
          version: "1.1",
          author: "WORLDENDER",
          category: "Utility",
          summary:
            "One place in the game's Options for the settings of your mods: a page of its own, with a tab for every mod that uses it.",
          changelog: "",
          fileName: "EnderOptionsHub.honmod",
          sizeBytes: 92917,
          sha256: "0f2acc754990fde718648311380c59a1ea892775fb4cd116b2c788dbb578d7ce",
          downloadUrl: "https://github.com/nightkungzeroone/ender-mods/releases/download/mods/EnderOptionsHub.honmod",
          iconUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/icons/EnderOptionsHub.png",
          thumbnailUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderOptionsHub/cover.webp",
          webUrl: "https://github.com/nightkungzeroone/ender-mods",
          updatedAt: "2026-12-18T03:46:37Z",
          gameVersion: "0.13.7",
          tags: [],
          requirements: [],
          featured: false,
        },
        {
          id: "ender-unit-bars",
          name: "Ender Unit Bars",
          modName: "Ender Unit Bars",
          version: "3.0",
          author: "WORLDENDER",
          category: "HUD",
          summary:
            "Neutrals, Pets & Wards: health bars with marks you can count, a round timer for units that expire, and a compact info card.",
          changelog: "",
          fileName: "EnderUnitBars.honmod",
          sizeBytes: 93715,
          sha256: "926362827f7f5fc6271227bbc298111df63c499029fa75b6ccbf198674c211c6",
          downloadUrl: "https://github.com/nightkungzeroone/ender-mods/releases/download/mods/EnderUnitBars.honmod",
          iconUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/icons/EnderUnitBars.png",
          thumbnailUrl: "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderUnitBars/cover.webp",
          previews: [
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderUnitBars/cover.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderUnitBars/in-game-01.webp",
            "https://raw.githubusercontent.com/nightkungzeroone/ender-mods/main/previews/EnderUnitBars/in-game-02.webp",
          ],
          webUrl: "https://github.com/nightkungzeroone/ender-mods",
          updatedAt: "2026-12-18T01:36:28Z",
          gameVersion: "0.13.7",
          tags: [],
          requirements: [],
          featured: false,
        },
      ],
    };
    return mockCatalog as T;
  }
  if (cmd === "download_catalog_mod" && args) {
    const id = String(args.id);
    const fileName = String(args.fileName);
    const replaceKeys = ((args.replaceKeys as string[]) || []).map((k) => k.toLowerCase());
    const newKey = `honmod:${fileName}`;
    for (const fn of mockCatalogListeners) {
      fn({ id, fileName, phase: "downloading", downloadedBytes: 120000, totalBytes: 240000 });
      fn({ id, fileName, phase: "verifying", downloadedBytes: 240000, totalBytes: 240000 });
      fn({ id, fileName, phase: "done", downloadedBytes: 240000, totalBytes: 240000 });
    }
    const replaced: string[] = [];
    let wasEnabled = false;
    s.mods = s.mods.filter((m) => {
      if (replaceKeys.includes(m.key.toLowerCase()) && m.key.toLowerCase() !== newKey.toLowerCase()) {
        if (m.enabled) wasEnabled = true;
        if (m.filename) replaced.push(m.filename);
        return false;
      }
      return true;
    });
    const catalog = mockCall<CatalogManifest>("fetch_catalog");
    const item = catalog.mods.find((m) => m.id === id);
    const existing = s.mods.find((m) => m.key.toLowerCase() === newKey.toLowerCase());
    if (existing && item) {
      existing.version = item.version;
    } else if (item) {
      const enabled = wasEnabled || s.config.autoEnableNewMods;
      s.mods.unshift({
        key: newKey,
        source: "honmod",
        forgeFolder: null,
        forgeCategory: null,
        required: false,
        filename: fileName,
        filePath: `C:\\Users\\Player\\AppData\\Local\\Juvio\\extensions\\mods\\${fileName}`,
        name: item.modName || item.name,
        version: item.version,
        author: item.author || "WorldEnder",
        date: "18/12/2026",
        description: item.summary,
        weblink: item.webUrl || "",
        application: "Heroes of Newerth Reborn",
        appversion: "*",
        mmversion: "*",
        updateCheckUrl: "",
        compatibleGame: true,
        parseError: null,
        hasIcon: false,
        sizeBytes: item.sizeBytes,
        fileCount: 8,
        missingFiles: 0,
        blockedFiles: 0,
        enabled,
        applied: false,
        modifiedSinceApply: false,
        pending: enabled ? "enable" : "none",
        requirements: item.requirements.map((r) => ({ name: r, version: null })),
        incompatibilities: [],
        applyBefore: [],
        applyAfter: [],
        touchedFiles: [],
        editCount: 2,
        copyCount: 6,
        duplicateOfLocal: false,
        overriddenBy: [],
      });
    }
    s.validation.pendingEnable = s.mods.filter((x) => x.pending === "enable").length;
    s.validation.totalPending = s.validation.pendingEnable + s.validation.pendingDisable;
    const res: CatalogInstallResult = {
      id,
      key: newKey,
      fileName,
      modName: item?.name || fileName,
      version: item?.version || "1.0",
      sizeBytes: item?.sizeBytes || 0,
      sha256: item?.sha256 || "",
      sha256Verified: Boolean(item?.sha256),
      replacedFiles: replaced,
      enabled: wasEnabled || s.config.autoEnableNewMods,
    };
    return [res, projectSnap(s)] as T;
  }
  if (cmd === "save_profile" && args) {
    const scope = (args.scope as ProfileScope) || "all";
    const inS = (src: string) =>
      scope === "honmod" ? src !== "forgeLoose" : scope === "forge" ? src !== "honmod" : true;
    const keys = s.mods.filter((m) => m.enabled && inS(m.source)).map((m) => m.key);
    const id = `p-${Date.now()}`;
    const now = new Date().toISOString();
    s.config.profiles.push({ id, name: String(args.name), scope, createdAt: now, updatedAt: now, enabledKeys: keys });
    s.config.activeProfileId = id;
    return projectSnap(s) as T;
  }
  if (cmd === "load_profile" && args) {
    const p = s.config.profiles.find((x) => x.id === args.id);
    if (p) {
      const inS = (src: string) =>
        p.scope === "honmod" ? src !== "forgeLoose" : p.scope === "forge" ? src !== "honmod" : true;
      const wanted = new Set(p.enabledKeys.map((k) => k.toLowerCase()));
      for (const m of s.mods) {
        if (!inS(m.source)) continue;
        m.enabled = wanted.has(m.key.toLowerCase());
        m.pending = m.enabled && !m.applied ? "enable" : !m.enabled && m.applied ? "disable" : "none";
      }
      s.config.activeProfileId = p.id;
      s.validation.pendingEnable = s.mods.filter((x) => x.pending === "enable").length;
      s.validation.pendingDisable = s.mods.filter((x) => x.pending === "disable").length;
      s.validation.totalPending = s.validation.pendingEnable + s.validation.pendingDisable;
      s.validation.honmodNeedsApply = s.validation.totalPending > 0;
    }
    return projectSnap(s) as T;
  }
  if (cmd === "duplicate_profile" && args) {
    const p = s.config.profiles.find((x) => x.id === args.id);
    if (p) {
      s.config.profiles.push({ ...structuredClone(p), id: `p-${Date.now()}`, name: `${p.name} (Copy)` });
    }
    return projectSnap(s) as T;
  }
  if (cmd === "rename_profile" && args) {
    const p = s.config.profiles.find((x) => x.id === args.id);
    if (p) p.name = String(args.name);
    return projectSnap(s) as T;
  }
  if (cmd === "update_profile" && args) {
    const p = s.config.profiles.find((x) => x.id === args.id);
    if (p) {
      const inS = (src: string) =>
        p.scope === "honmod" ? src !== "forgeLoose" : p.scope === "forge" ? src !== "honmod" : true;
      p.enabledKeys = s.mods.filter((m) => m.enabled && inS(m.source)).map((m) => m.key);
      p.updatedAt = new Date().toISOString();
    }
    return projectSnap(s) as T;
  }
  if (cmd === "delete_profile" && args) {
    s.config.profiles = s.config.profiles.filter((x) => x.id !== args.id);
    if (s.config.activeProfileId === args.id) s.config.activeProfileId = null;
    return projectSnap(s) as T;
  }
  return projectSnap(s) as T;
}
