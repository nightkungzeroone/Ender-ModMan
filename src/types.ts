export type ModSource = "honmod" | "forgeLoose" | "forgeHonmod";
export type PendingState = "none" | "enable" | "disable" | "update";
export type Lang = "en" | "th";
export type ViewMode = "list" | "grid";
export type NavSection =
  | "all"
  | "honmod"
  | "forgeHonmod"
  | "catalog"
  | "forgeAvatars"
  | "forgeKongor"
  | "forgeSettings"
  | "pending"
  | "issues"
  | "profiles"
  | "settings"
  | "about";

export interface ModRef {
  name: string;
  version: string | null;
}

export interface AppliedHonmodRecord {
  name: string;
  version: string;
  filePath: string;
  sizeBytes: number;
  mtimeTicks: number;
}

export type ProfileScope = "all" | "honmod" | "forge";

export interface ModProfile {
  id: string;
  name: string;
  scope: ProfileScope;
  createdAt: string;
  updatedAt: string | null;
  enabledKeys: string[];
}

export interface AppConfig {
  gameDir: string | null;
  language: Lang;
  launchArgs: string;
  flexibleWhitespace: boolean;
  clearFilecache: boolean;
  enableForgeIntegration: boolean;
  showForgeRequired: boolean;
  autoEnableNewMods: boolean;
  showModVersions: boolean;
  viewMode: ViewMode;
  enabledMods: Record<string, boolean>;
  appliedHonmods: Record<string, AppliedHonmodRecord>;
  lastAppliedGameVer: string | null;
  lastAppliedManifest: string | null;
  lastAppliedAt: string | null;
  archiveFormatVersion?: number;
  profiles: ModProfile[];
  activeProfileId: string | null;
  forgeAdopted: boolean;
  catalogUrl: string;
}

export interface ModEntry {
  key: string;
  source: ModSource;
  forgeFolder: string | null;
  forgeCategory: string | null;
  required: boolean;
  filename: string | null;
  filePath: string;
  name: string;
  version: string;
  author: string;
  date: string;
  description: string;
  weblink: string;
  application: string;
  appversion: string;
  mmversion: string;
  updateCheckUrl: string;
  compatibleGame: boolean;
  parseError: string | null;
  hasIcon: boolean;
  sizeBytes: number;
  fileCount: number;
  missingFiles: number;
  blockedFiles: number;
  enabled: boolean;
  applied: boolean;
  modifiedSinceApply: boolean;
  pending: PendingState;
  requirements: ModRef[];
  incompatibilities: ModRef[];
  applyBefore: string[];
  applyAfter: string[];
  touchedFiles: string[];
  editCount: number;
  copyCount: number;
  duplicateOfLocal: boolean;
  overriddenBy: string[];
}

export interface MissingRequirement {
  modKey: string;
  modName: string;
  requiredName: string;
  requiredVersion: string | null;
  candidateKey: string | null;
  foundVersion: string | null;
  reason: "missing" | "disabled" | "version";
}

export interface IncompatibilityIssue {
  modAKey: string;
  modAName: string;
  modBKey: string;
  modBName: string;
}

export interface FileOverlap {
  filePath: string;
  modNames: string[];
  modKeys: string[];
  kind: "copy" | "edit" | "mixed" | "forge";
}

export interface ValidationReport {
  missingRequirements: MissingRequirement[];
  incompatibilities: IncompatibilityIssue[];
  fileOverlaps: FileOverlap[];
  orderCycle: string | null;
  applyOrder: string[];
  pendingEnable: number;
  pendingDisable: number;
  pendingUpdate: number;
  totalPending: number;
  blockingErrors: number;
  honmodNeedsApply: boolean;
  forgeNeedsApply: boolean;
}

export interface ProcessStatus {
  gameRunning: boolean;
  launcherRunning: boolean;
  plainLauncherOpen: boolean;
}

export interface WorkspaceSnapshot {
  config: AppConfig;
  configPath: string;
  isPortable: boolean;
  gameDir: string | null;
  gameDirValid: boolean;
  modsDir: string | null;
  extensionsDir: string | null;
  documentsJuvioDir: string | null;
  gameVersion: string | null;
  gameBranch: string | null;
  gameManifestId: string | null;
  gameUpdatedSinceApply: boolean;
  resourcesJzExists: boolean;
  resourcesJzSize: number;
  resourcesJzMtime: string | null;
  forgeDetected: boolean;
  forgeRemovedKeys: string[];
  staleWeForgeCount: number;
  hasStartupSettingsBesideExe: string | null;
  hasVanillaSettings: boolean;
  hasExtensionsSettings: boolean;
  mods: ModEntry[];
  validation: ValidationReport;
  process: ProcessStatus;
}

export interface ApplyProgress {
  phase: "validate" | "honmod" | "pack" | "forge" | "cache" | "refresh" | "done";
  message: string;
  current: number;
  total: number;
}

export interface WhitespaceFallback {
  modName: string;
  file: string;
  snippet: string;
}

export interface ApplyResult {
  success: boolean;
  durationMs: number;
  honmodApplied: number;
  honmodEntriesWritten: number;
  resourcesJzSize: number;
  forgeCopied: number;
  forgeRemoved: number;
  forgeUnchanged: number;
  weForgeCleaned: number;
  cacheCleared: number;
  whitespaceFallbacks: WhitespaceFallback[];
  warnings: string[];
  errors: string[];
  log: string[];
}

export interface ImportStartupResult {
  importedCount: number;
  matchedInstalled: number;
  missingFiles: string[];
  importedLaunchArgs: string | null;
  importedGameDir: string | null;
}

export interface AddHonmodsResult {
  added: string[];
  overwritten: string[];
  skipped: string[];
  errors: string[];
}

export interface CopySettingsResult {
  filesCopied: number;
  warnings: string[];
}

export interface ConfigPatch {
  gameDir?: string | null;
  language?: Lang;
  launchArgs?: string;
  flexibleWhitespace?: boolean;
  clearFilecache?: boolean;
  enableForgeIntegration?: boolean;
  showForgeRequired?: boolean;
  autoEnableNewMods?: boolean;
  showModVersions?: boolean;
  viewMode?: ViewMode;
  catalogUrl?: string;
}

export interface CatalogAppRelease {
  version: string;
  downloadUrl: string;
  notes: string;
}

export interface CatalogModEntry {
  id: string;
  name: string;
  modName?: string | null;
  version: string;
  author: string;
  category: string;
  summary: string;
  changelog: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  downloadUrl: string;
  iconUrl?: string | null;
  thumbnailUrl?: string | null;
  previews?: string[];
  webUrl?: string | null;
  updatedAt?: string | null;
  gameVersion?: string | null;
  tags: string[];
  requirements: string[];
  featured: boolean;
}

export interface CatalogManifest {
  schemaVersion: number;
  title?: string | null;
  updatedAt?: string | null;
  sourceUrl?: string | null;
  sourceHost?: string | null;
  app?: CatalogAppRelease | null;
  mods: CatalogModEntry[];
}

export interface CatalogDownloadProgress {
  id: string;
  fileName: string;
  phase: "downloading" | "verifying" | "installing" | "done";
  downloadedBytes: number;
  totalBytes: number | null;
}

export interface CatalogInstallResult {
  id: string;
  key: string;
  fileName: string;
  modName: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  sha256Verified: boolean;
  replacedFiles: string[];
  enabled: boolean;
}
