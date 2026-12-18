import type {
  AddHonmodsResult,
  ApplyProgress,
  ApplyResult,
  CatalogDownloadProgress,
  CatalogInstallResult,
  CatalogManifest,
  ConfigPatch,
  CopySettingsResult,
  ImportStartupResult,
  ProcessStatus,
  ProfileScope,
  WorkspaceSnapshot,
} from "./types";

export const DEFAULT_CATALOG_URL =
  "https://github.com/nightkungzeroone/ender-mods/releases/latest/download/catalog.json";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export const isTauri = () => typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    if (import.meta.env.DEV) {
      const { mockCall } = await import("./apiMock");
      return mockCall<T>(cmd, args);
    }
    throw new Error(`Tauri IPC unavailable for command: ${cmd}`);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export const api = {
  getWorkspace: (clearIconCache = false) =>
    call<WorkspaceSnapshot>("get_workspace", { clearIconCache }),
  getProcessStatus: () => call<ProcessStatus>("get_process_status"),
  setModEnabled: (key: string, enabled: boolean) =>
    call<WorkspaceSnapshot>("set_mod_enabled", { key, enabled }),
  setModsEnabledBatch: (keys: string[], enabled: boolean) =>
    call<WorkspaceSnapshot>("set_mods_enabled_batch", { keys, enabled }),
  discardPending: () => call<WorkspaceSnapshot>("discard_pending"),
  updateSettings: (patch: ConfigPatch) => call<WorkspaceSnapshot>("update_settings", { patch }),
  applyChanges: (forceRebuildHonmods = false) =>
    call<[ApplyResult, WorkspaceSnapshot]>("apply_changes", { forceRebuildHonmods }),
  unapplyMods: (alsoClearForge: boolean) =>
    call<[string, WorkspaceSnapshot]>("unapply_mods", { alsoClearForge }),
  launchGame: (restartPlainLauncher = false) =>
    call<void>("launch_game", { restartPlainLauncher }),
  closeLauncher: () => call<void>("close_launcher"),
  closeGame: (force: boolean) => call<boolean>("close_game", { force }),
  openFolder: (which: string, customPath?: string) =>
    call<void>("open_folder", { which, customPath: customPath ?? null }),
  createShortcut: () => call<string>("create_shortcut"),
  copySettings: () => call<CopySettingsResult>("copy_settings"),
  checkHonmodCollisions: (paths: string[]) =>
    call<string[]>("check_honmod_collisions", { paths }),
  addHonmods: (paths: string[], overwriteExisting: boolean) =>
    call<[AddHonmodsResult, WorkspaceSnapshot]>("add_honmods", { paths, overwriteExisting }),
  deleteLocalHonmod: (key: string) => call<WorkspaceSnapshot>("delete_local_honmod", { key }),
  importLegacyStartup: (path: string) =>
    call<[ImportStartupResult, WorkspaceSnapshot]>("import_legacy_startup", { path }),
  saveProfile: (name: string, scope: ProfileScope = "all") =>
    call<WorkspaceSnapshot>("save_profile", { name, scope }),
  updateProfile: (id: string) => call<WorkspaceSnapshot>("update_profile", { id }),
  renameProfile: (id: string, name: string) => call<WorkspaceSnapshot>("rename_profile", { id, name }),
  duplicateProfile: (id: string) => call<WorkspaceSnapshot>("duplicate_profile", { id }),
  loadProfile: (id: string) => call<WorkspaceSnapshot>("load_profile", { id }),
  deleteProfile: (id: string) => call<WorkspaceSnapshot>("delete_profile", { id }),
  getModIcons: (keys: string[]) => call<Record<string, string | null>>("get_mod_icons", { keys }),
  fetchCatalog: (url?: string) => call<CatalogManifest>("fetch_catalog", { url: url ?? null }),
  getCatalogThumbnail: (url: string) => call<string | null>("get_catalog_thumbnail", { url }),
  downloadCatalogMod: (params: {
    id: string;
    downloadUrl: string;
    fileName: string;
    expectedSha256?: string;
    replaceKeys?: string[];
  }) =>
    call<[CatalogInstallResult, WorkspaceSnapshot]>("download_catalog_mod", {
      id: params.id,
      downloadUrl: params.downloadUrl,
      fileName: params.fileName,
      expectedSha256: params.expectedSha256 ?? null,
      replaceKeys: params.replaceKeys ?? [],
    }),
};

export async function pickFolder(title: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({ directory: true, multiple: false, title });
  return typeof res === "string" ? res : null;
}

export async function pickFiles(
  title: string,
  multiple: boolean,
  extensions: string[],
  filterName: string
): Promise<string[]> {
  if (!isTauri()) return [];
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({
    directory: false,
    multiple,
    title,
    filters: [{ name: filterName, extensions }],
  });
  if (!res) return [];
  return Array.isArray(res) ? res : [res];
}

export async function openExternalUrl(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!trimmed) return;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return;
  }
  const safe = parsed.toString();
  if (!isTauri()) {
    window.open(safe, "_blank", "noopener,noreferrer");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(safe);
}

export async function subscribeApplyProgress(
  handler: (p: ApplyProgress) => void
): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<ApplyProgress>("apply-progress", (e) => handler(e.payload));
}

export async function subscribeCatalogDownloadProgress(
  handler: (p: CatalogDownloadProgress) => void
): Promise<() => void> {
  if (!isTauri()) {
    if (import.meta.env.DEV) {
      const { subscribeMockCatalogProgress } = await import("./apiMock");
      return subscribeMockCatalogProgress(handler);
    }
    return () => {};
  }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<CatalogDownloadProgress>("catalog-download-progress", (e) => handler(e.payload));
}

export async function subscribeDragDrop(
  onHover: (hovering: boolean) => void,
  onDrop: (paths: string[]) => void
): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === "over" || event.payload.type === "enter") {
      onHover(true);
    } else if (event.payload.type === "leave") {
      onHover(false);
    } else if (event.payload.type === "drop") {
      onHover(false);
      onDrop(event.payload.paths);
    }
  });
}
