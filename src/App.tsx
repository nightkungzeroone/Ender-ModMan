import {
  AlertTriangle,
  FileUp,
  FolderSearch,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  Swords,
  Upload,
  UserCircle2,
  Wand2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  pickFiles,
  pickFolder,
  subscribeApplyProgress,
  subscribeCatalogDownloadProgress,
  subscribeDragDrop,
} from "./api";
import { matchCatalogMod, type CatalogMatch } from "./catalogUtils";
import { AboutView } from "./components/AboutView";
import { ActionBar } from "./components/ActionBar";
import { ApplyDialog } from "./components/ApplyDialog";
import { CatalogView } from "./components/CatalogView";
import { ConfirmDialog, type ConfirmOptions } from "./components/ConfirmDialog";
import { IssuesView } from "./components/IssuesView";
import { ModCard } from "./components/ModCard";
import { ModInspector } from "./components/ModInspector";
import { PendingView } from "./components/PendingView";
import { ProfilesView } from "./components/ProfilesView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { TopBar, type SortBy, type StateFilter } from "./components/TopBar";
import { plural, t } from "./i18n";
import type {
  ApplyProgress,
  ApplyResult,
  CatalogDownloadProgress,
  CatalogManifest,
  CatalogModEntry,
  ConfigPatch,
  Lang,
  ModEntry,
  ModProfile,
  NavSection,
  ProfileScope,
  WorkspaceSnapshot,
} from "./types";

interface Toast {
  id: number;
  text: string;
  tone: "info" | "success" | "error";
}

export function App() {
  const [snap, setSnap] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<NavSection>("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StateFilter>("all");
  const [sort, setSort] = useState<SortBy>("name");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [icons, setIcons] = useState<Record<string, string | null>>({});
  const [dragHover, setDragHover] = useState(false);
  const [dismissedImport, setDismissedImport] = useState(false);
  const [dismissedUntracked, setDismissedUntracked] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  // Apply dialog state
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyRunning, setApplyRunning] = useState(false);
  const [applyProgress, setApplyProgress] = useState<ApplyProgress | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);

  // On-demand Ender Mods catalog state (never fetched on startup)
  const [catalog, setCatalog] = useState<CatalogManifest | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogDownloads, setCatalogDownloads] = useState<Record<string, CatalogDownloadProgress>>({});
  const catalogFetchedUrl = useRef<string | null>(null);
  const catalogInFlight = useRef(false);

  // Confirm dialog promise bridge
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  const confirmResolver = useRef<
    ((res: { choice: "confirm" | "secondary" | "cancel"; checked: boolean }) => void) | null
  >(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const catalogSearchRef = useRef<HTMLInputElement | null>(null);
  const requestedIcons = useRef<Set<string>>(new Set());

  const showToast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 4000);
  }, []);

  const askConfirm = useCallback((options: ConfirmOptions) => {
    return new Promise<{ choice: "confirm" | "secondary" | "cancel"; checked: boolean }>(
      (resolve) => {
        confirmResolver.current = resolve;
        setConfirmOpts(options);
      }
    );
  }, []);

  const handleConfirmResolve = (
    choice: "confirm" | "secondary" | "cancel",
    checked: boolean
  ) => {
    const fn = confirmResolver.current;
    confirmResolver.current = null;
    setConfirmOpts(null);
    fn?.({ choice, checked });
  };

  const refresh = useCallback(
    async (clearIcons = false) => {
      setBusy(true);
      try {
        if (clearIcons) {
          requestedIcons.current.clear();
          setIcons({});
        }
        const next = await api.getWorkspace(clearIcons);
        setSnap(next);
      } catch (e) {
        showToast(String(e), "error");
      } finally {
        setBusy(false);
        setLoading(false);
      }
    },
    [showToast]
  );

  // Initial load
  useEffect(() => {
    refresh(false);
  }, [refresh]);

  // Process poll every 2.8s
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const proc = await api.getProcessStatus();
        setSnap((cur) => {
          if (!cur) return cur;
          if (
            cur.process.gameRunning === proc.gameRunning &&
            cur.process.launcherRunning === proc.launcherRunning &&
            cur.process.plainLauncherOpen === proc.plainLauncherOpen
          ) {
            return cur;
          }
          return { ...cur, process: proc };
        });
      } catch {
        // ignore transient poll errors
      }
    }, 2800);
    return () => window.clearInterval(timer);
  }, []);

  // Apply progress listener
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeApplyProgress((p) => setApplyProgress(p)).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, []);

  // Catalog download progress listener
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeCatalogDownloadProgress((p) => {
      setCatalogDownloads((prev) => {
        if (p.phase === "done") {
          const next = { ...prev };
          delete next[p.id];
          return next;
        }
        return { ...prev, [p.id]: p };
      });
    }).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, []);

  const fetchCatalogNow = useCallback(
    async (overrideUrl?: string) => {
      if (catalogInFlight.current) return;
      const targetUrl = (overrideUrl ?? snap?.config.catalogUrl ?? "").trim();
      if (!targetUrl) {
        setCatalog(null);
        setCatalogError(null);
        catalogFetchedUrl.current = null;
        return;
      }
      catalogInFlight.current = true;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const data = await api.fetchCatalog(overrideUrl);
        setCatalog(data);
        catalogFetchedUrl.current = data.sourceUrl || targetUrl;
      } catch (e) {
        setCatalogError(String(e));
      } finally {
        catalogInFlight.current = false;
        setCatalogLoading(false);
      }
    },
    [snap?.config.catalogUrl]
  );

  // Trigger first catalog fetch strictly when user opens the Ender Mods tab
  useEffect(() => {
    if (section !== "catalog" || !snap) return;
    const url = snap.config.catalogUrl.trim();
    if (!url) {
      setCatalog(null);
      setCatalogError(null);
      catalogFetchedUrl.current = null;
      return;
    }
    if (catalogFetchedUrl.current !== url && !catalogLoading && !catalogError) {
      void fetchCatalogNow();
    }
  }, [section, snap, catalogLoading, catalogError, fetchCatalogNow]);

  const catalogUpdates = useMemo(() => {
    if (!catalog || !snap) return 0;
    let n = 0;
    for (const entry of catalog.mods) {
      if (matchCatalogMod(entry, snap.mods).status === "update") n++;
    }
    return n;
  }, [catalog, snap]);

  const handleImportPaths = useCallback(
    async (paths: string[]) => {
      if (!snap?.gameDirValid) return;
      const honmods = paths.filter((p) => p.toLowerCase().endsWith(".honmod"));
      if (honmods.length === 0) return;
      const lang = snap.config.language;
      try {
        const collisions = await api.checkHonmodCollisions(honmods);
        let overwrite = false;
        if (collisions.length > 0) {
          const list = collisions.slice(0, 8).join("\n");
          const more = collisions.length > 8 ? `\n+${collisions.length - 8} more` : "";
          const { choice } = await askConfirm({
            title: lang === "th" ? "พบไฟล์ชื่อซ้ำ" : "Replace existing .honmod?",
            body:
              (lang === "th"
                ? `ไฟล์ต่อไปนี้มีอยู่ใน extensions\\mods แล้ว:\n\n`
                : `These files already exist in extensions\\mods:\n\n`) +
              list +
              more,
            confirmLabel: t(lang, "overwrite"),
            secondaryLabel: t(lang, "skip"),
            cancelLabel: t(lang, "cancel"),
          });
          if (choice === "cancel") return;
          overwrite = choice === "confirm";
        }
        setBusy(true);
        const [res, next] = await api.addHonmods(honmods, overwrite);
        for (const f of [...res.added, ...res.overwritten]) {
          requestedIcons.current.delete(`honmod:${f}`);
        }
        setSnap(next);
        const total = res.added.length + res.overwritten.length;
        if (total > 0) {
          showToast(
            lang === "th"
              ? `เพิ่ม/อัปเดต ${total} ไฟล์ .honmod แล้ว`
              : `Added/updated ${plural(lang, total, ".honmod file", ".honmod files", "")}.`,
            "success"
          );
        }
        if (res.errors.length > 0) {
          showToast(res.errors[0], "error");
        }
      } catch (e) {
        showToast(String(e), "error");
      } finally {
        setBusy(false);
      }
    },
    [snap, askConfirm, showToast]
  );

  // Drag-and-drop listener
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeDragDrop(
      (hover) => setDragHover(hover),
      (paths) => {
        void handleImportPaths(paths);
      }
    ).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, [handleImportPaths]);

  const lang: Lang = snap?.config.language ?? "en";
  const forgeEnabled = snap?.config.enableForgeIntegration ?? false;
  const showRequired = forgeEnabled && (snap?.config.showForgeRequired ?? false);

  useEffect(() => {
    if (
      snap &&
      !snap.config.enableForgeIntegration &&
      (section === "honmod" ||
        section === "forgeHonmod" ||
        section === "forgeAvatars" ||
        section === "forgeKongor" ||
        section === "forgeSettings")
    ) {
      setSection("all");
    }
    if (snap && !snap.config.enableForgeIntegration && sort === "source") {
      setSort("name");
    }
  }, [snap, section, sort]);

  const isModListSection =
    section !== "catalog" &&
    section !== "pending" &&
    section !== "issues" &&
    section !== "profiles" &&
    section !== "settings" &&
    section !== "about";

  const hiddenRequiredInSection = useMemo(() => {
    if (!snap || showRequired) return 0;
    return snap.mods.filter((m) => {
      if (!m.required) return false;
      if (section === "all") return true;
      if (section === "forgeHonmod") return m.source === "forgeHonmod";
      if (section === "forgeAvatars") return m.source === "forgeLoose" && m.forgeFolder === "~mods";
      if (section === "forgeKongor") return m.source === "forgeLoose" && m.forgeFolder === "KONGOR";
      if (section === "forgeSettings") return m.source === "forgeLoose" && m.forgeFolder === "settings";
      return false;
    }).length;
  }, [snap, showRequired, section]);

  const filteredMods = useMemo(() => {
    if (!snap) return [];
    const q = query.trim().toLowerCase();
    const list = snap.mods.filter((m) => {
      if (m.required && !showRequired && section !== "pending") return false;
      if (section === "honmod" && m.source !== "honmod") return false;
      if (section === "forgeHonmod" && m.source !== "forgeHonmod") return false;
      if (section === "forgeAvatars" && !(m.source === "forgeLoose" && m.forgeFolder === "~mods"))
        return false;
      if (section === "forgeKongor" && !(m.source === "forgeLoose" && m.forgeFolder === "KONGOR"))
        return false;
      if (section === "forgeSettings" && !(m.source === "forgeLoose" && m.forgeFolder === "settings"))
        return false;
      if (section === "pending" && m.pending === "none") return false;

      if (filter === "enabled" && !m.enabled) return false;
      if (filter === "disabled" && m.enabled) return false;

      if (q) {
        const hay = `${m.name} ${m.author} ${m.filename ?? ""} ${m.forgeCategory ?? ""} ${m.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const rank = (s: ModEntry["source"]) =>
      s === "honmod" ? 0 : s === "forgeHonmod" ? 1 : 2;
    list.sort((a, b) => {
      if (sort === "enabled") {
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      } else if (sort === "size") {
        if (a.sizeBytes !== b.sizeBytes) return b.sizeBytes - a.sizeBytes;
      } else if (sort === "source") {
        if (rank(a.source) !== rank(b.source)) return rank(a.source) - rank(b.source);
      }
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    return list;
  }, [snap, section, query, filter, sort, showRequired]);

  const groupedAllMods = useMemo(() => {
    if (section !== "all" || !forgeEnabled || filteredMods.length === 0) return null;
    const defs = [
      {
        id: "honmod",
        label: t(lang, "navHonmod"),
        tone: "ember" as const,
        match: (m: ModEntry) => m.source === "honmod",
      },
      {
        id: "forgeHonmod",
        label: t(lang, "navForgeHonmod"),
        tone: "arcane" as const,
        match: (m: ModEntry) => m.source === "forgeHonmod",
      },
      {
        id: "forgeAvatars",
        label: `${t(lang, "navForgeGroup")} · ${t(lang, "navForgeAvatars")}`,
        tone: "arcane" as const,
        match: (m: ModEntry) => m.source === "forgeLoose" && m.forgeFolder === "~mods",
      },
      {
        id: "forgeKongor",
        label: `${t(lang, "navForgeGroup")} · ${t(lang, "navForgeKongor")}`,
        tone: "arcane" as const,
        match: (m: ModEntry) => m.source === "forgeLoose" && m.forgeFolder === "KONGOR",
      },
      {
        id: "forgeSettings",
        label: `${t(lang, "navForgeGroup")} · ${t(lang, "navForgeSettings")}`,
        tone: "arcane" as const,
        match: (m: ModEntry) => m.source === "forgeLoose" && m.forgeFolder === "settings",
      },
    ];
    return defs
      .map((d) => ({ ...d, items: filteredMods.filter(d.match) }))
      .filter((g) => g.items.length > 0);
  }, [section, forgeEnabled, filteredMods, lang]);

  // Lazy batch-load icons for visible mods in chunks so large Forge lists load smoothly
  useEffect(() => {
    if (!snap || !isModListSection) return;
    const allNeeded = filteredMods
      .filter((m) => m.hasIcon && !requestedIcons.current.has(m.key))
      .map((m) => m.key);
    if (allNeeded.length === 0) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < allNeeded.length; i += 24) {
        if (cancelled) break;
        const batch = allNeeded.slice(i, i + 24);
        for (const k of batch) requestedIcons.current.add(k);
        try {
          const map = await api.getModIcons(batch);
          if (!cancelled) setIcons((prev) => ({ ...prev, ...map }));
        } catch {
          for (const k of batch) requestedIcons.current.delete(k);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [snap, filteredMods, isModListSection]);

  // Also load icon for selected mod if needed
  useEffect(() => {
    if (!snap || !selectedKey) return;
    const m = snap.mods.find((x) => x.key === selectedKey);
    if (!m || !m.hasIcon || requestedIcons.current.has(m.key)) return;
    requestedIcons.current.add(m.key);
    api.getModIcons([m.key]).then((map) => setIcons((prev) => ({ ...prev, ...map })));
  }, [snap, selectedKey]);

  const conflictKeys = useMemo(() => {
    const s = new Set<string>();
    if (!snap) return s;
    for (const c of snap.validation.incompatibilities) {
      s.add(c.modAKey);
      s.add(c.modBKey);
    }
    return s;
  }, [snap]);

  const missingReqKeys = useMemo(() => {
    const s = new Set<string>();
    if (!snap) return s;
    for (const r of snap.validation.missingRequirements) s.add(r.modKey);
    return s;
  }, [snap]);

  const handleToggleMod = useCallback(
    async (key: string, enabled: boolean) => {
      try {
        const next = await api.setModEnabled(key, enabled);
        setSnap(next);
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [showToast]
  );

  const handleBatchToggle = useCallback(
    async (enabled: boolean, subset?: ModEntry[]) => {
      // Never batch-enable required Forge mods accidentally
      const keys = (subset ?? filteredMods)
        .filter((m) => !m.parseError && (!enabled || !m.required))
        .map((m) => m.key);
      if (keys.length === 0) return;
      try {
        const next = await api.setModsEnabledBatch(keys, enabled);
        setSnap(next);
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [filteredMods, showToast]
  );

  const handleUpdateSettings = useCallback(
    async (patch: ConfigPatch): Promise<boolean> => {
      try {
        const next = await api.updateSettings(patch);
        setSnap(next);
        if (patch.enableForgeIntegration !== undefined || patch.gameDir !== undefined) {
          requestedIcons.current.clear();
        }
        if (patch.catalogUrl !== undefined) {
          catalogFetchedUrl.current = null;
          setCatalogError(null);
          if (!next.config.catalogUrl.trim()) {
            setCatalog(null);
          }
        }
        return true;
      } catch (e) {
        showToast(String(e), "error");
        return false;
      }
    },
    [showToast]
  );

  const handleDownloadCatalogMod = useCallback(
    async (entry: CatalogModEntry, match: CatalogMatch) => {
      if (!snap?.gameDirValid) return;
      const curLang = snap.config.language;
      let replaceKeys: string[] = [];

      if (match.supersededKeys.length > 0) {
        const oldNames = match.localMatches
          .filter((m) => match.supersededKeys.includes(m.key))
          .map((m) => m.filename ?? m.name);
        const { choice, checked } = await askConfirm({
          title:
            curLang === "th"
              ? `อัปเดต ${entry.name}?`
              : `Update ${entry.name}?`,
          body:
            curLang === "th"
              ? `พบไฟล์เวอร์ชันเดิมใน extensions\\mods:\n\n${oldNames.join("\n")}\n\nจะดาวน์โหลด ${entry.fileName} และย้ายสถานะเปิดใช้งาน/เซตม็อดให้โดยอัตโนมัติ (ต้องกด Apply เพื่อใช้งานจริง)`
              : `Found older version file(s) in extensions\\mods:\n\n${oldNames.join("\n")}\n\n${entry.fileName} will be downloaded and your enabled state / Mod Sets will carry over (click Apply afterwards to pack resources0.jz).`,
          confirmLabel: curLang === "th" ? "ดาวน์โหลด" : "Download",
          cancelLabel: t(curLang, "cancel"),
          checkboxLabel:
            curLang === "th"
              ? `ลบไฟล์เวอร์ชันเก่า (${oldNames.join(", ")}) ออกไม่ให้ซ้ำ`
              : `Remove old version file(s) (${oldNames.join(", ")})`,
          checkboxDefault: true,
        });
        if (choice === "cancel") return;
        if (checked) replaceKeys = match.supersededKeys;
      }

      setCatalogDownloads((prev) => ({
        ...prev,
        [entry.id]: {
          id: entry.id,
          fileName: entry.fileName,
          phase: "downloading",
          downloadedBytes: 0,
          totalBytes: entry.sizeBytes > 0 ? entry.sizeBytes : null,
        },
      }));

      try {
        const [res, next] = await api.downloadCatalogMod({
          id: entry.id,
          downloadUrl: entry.downloadUrl,
          fileName: entry.fileName,
          expectedSha256: entry.sha256 || undefined,
          replaceKeys,
        });
        requestedIcons.current.delete(res.key);
        for (const oldKey of replaceKeys) requestedIcons.current.delete(oldKey);
        setSnap(next);
        const replacedNote =
          res.replacedFiles.length > 0
            ? curLang === "th"
              ? ` (ลบไฟล์เก่า ${res.replacedFiles.join(", ")})`
              : ` (removed ${res.replacedFiles.join(", ")})`
            : "";
        showToast(
          curLang === "th"
            ? `ดาวน์โหลด ${res.modName || entry.name} ${res.version} แล้ว${replacedNote}`
            : `Downloaded ${res.modName || entry.name} ${res.version}${replacedNote}.`,
          "success"
        );
      } catch (e) {
        showToast(String(e), "error");
      } finally {
        setCatalogDownloads((prev) => {
          const next = { ...prev };
          delete next[entry.id];
          return next;
        });
      }
    },
    [snap, askConfirm, showToast]
  );

  const handleLaunch = useCallback(async () => {
    if (!snap?.gameDirValid) return;
    try {
      const proc = await api.getProcessStatus();
      if (proc.plainLauncherOpen && !proc.gameRunning) {
        const { choice } = await askConfirm({
          title: lang === "th" ? "รีสตาร์ท Juvio Launcher?" : "Restart Juvio Launcher?",
          body: t(lang, "bannerPlainLauncher"),
          confirmLabel: t(lang, "restartModded"),
          cancelLabel: t(lang, "cancel"),
        });
        if (choice !== "confirm") return;
        await api.launchGame(true);
      } else {
        await api.launchGame(false);
      }
      showToast(
        lang === "th" ? "เปิด Juvio Launcher (โหมดม็อด) แล้ว" : "Launched Juvio (modded).",
        "success"
      );
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [snap, lang, askConfirm, showToast]);

  const handleApply = useCallback(
    async (forceRebuild = false, launchAfter = false) => {
      if (!snap?.gameDirValid) return;
      if (snap.process.gameRunning) {
        showToast(
          lang === "th" ? "กรุณาปิดเกมก่อนกด Apply" : "Close HoN Reborn before applying mods.",
          "error"
        );
        return;
      }
      setApplyOpen(true);
      setApplyRunning(true);
      setApplyResult(null);
      setApplyProgress({ phase: "validate", message: "Starting...", current: 0, total: 1 });
      setBusy(true);
      try {
        const [result, next] = await api.applyChanges(forceRebuild);
        setApplyResult(result);
        setSnap(next);
        if (result.success && launchAfter) {
          setApplyOpen(false);
          showToast(
            lang === "th" ? "Apply สำเร็จ — กำลังเปิดเกม..." : "Applied — launching HoN Reborn...",
            "success"
          );
          await handleLaunch();
        }
      } catch (e) {
        setApplyResult({
          success: false,
          durationMs: 0,
          honmodApplied: 0,
          honmodEntriesWritten: 0,
          resourcesJzSize: 0,
          forgeCopied: 0,
          forgeRemoved: 0,
          forgeUnchanged: 0,
          weForgeCleaned: 0,
          cacheCleared: 0,
          whitespaceFallbacks: [],
          warnings: [],
          errors: [String(e)],
          log: [],
        });
      } finally {
        setApplyRunning(false);
        setBusy(false);
      }
    },
    [snap, lang, handleLaunch, showToast]
  );

  const handleApplyAndPlay = useCallback(async () => {
    if (!snap) return;
    const hasPending =
      snap.validation.totalPending > 0 ||
      snap.validation.honmodNeedsApply ||
      snap.validation.forgeNeedsApply;
    if (hasPending) {
      await handleApply(false, true);
    } else {
      await handleLaunch();
    }
  }, [snap, handleApply, handleLaunch]);

  const handleUnapply = useCallback(async () => {
    if (!snap) return;
    const hasForgeApplied =
      snap.config.enableForgeIntegration &&
      (snap.mods.some((m) => m.source === "forgeLoose" && m.applied) ||
        snap.staleWeForgeCount > 0);
    const { choice, checked } = await askConfirm({
      title: lang === "th" ? "ล้างม็อดที่ Apply ไว้?" : "Unapply Mods?",
      body:
        lang === "th"
          ? "จะลบไฟล์ extensions\\resources0.jz (ไฟล์ .honmod ต้นฉบับและไฟล์เกมจะไม่ถูกลบ)"
          : "This removes extensions\\resources0.jz. Your .honmod files and base game files are untouched.",
      confirmLabel: t(lang, "unapply"),
      cancelLabel: t(lang, "cancel"),
      destructive: true,
      checkboxLabel: hasForgeApplied
        ? lang === "th"
          ? "ลบไฟล์อวาตาร์/ไอเทมของ Forge ที่คัดลอกไว้ใน extensions ด้วย (ไฟล์ต้นฉบับใน Forge ยังอยู่)"
          : "Also remove applied Forge files in extensions (Forge originals stay untouched)"
        : undefined,
      checkboxDefault: false,
    });
    if (choice !== "confirm") return;
    setBusy(true);
    try {
      const [msg, next] = await api.unapplyMods(checked);
      setSnap(next);
      showToast(msg, "success");
    } catch (e) {
      showToast(String(e), "error");
    } finally {
      setBusy(false);
    }
  }, [snap, lang, askConfirm, showToast]);

  const handleDeleteMod = useCallback(
    async (mod: ModEntry) => {
      const { choice } = await askConfirm({
        title: lang === "th" ? `ลบ ${mod.name}?` : `Delete ${mod.name}?`,
        body:
          lang === "th"
            ? `จะลบไฟล์ ${mod.filename} ออกจาก extensions\\mods ถาวร`
            : `This permanently deletes ${mod.filename} from extensions\\mods.`,
        confirmLabel: t(lang, "deleteMod"),
        cancelLabel: t(lang, "cancel"),
        destructive: true,
      });
      if (choice !== "confirm") return;
      setBusy(true);
      try {
        const next = await api.deleteLocalHonmod(mod.key);
        requestedIcons.current.delete(mod.key);
        setSnap(next);
        if (selectedKey === mod.key) setSelectedKey(null);
        showToast(lang === "th" ? `ลบ ${mod.name} แล้ว` : `Deleted ${mod.name}.`, "success");
      } catch (e) {
        showToast(String(e), "error");
      } finally {
        setBusy(false);
      }
    },
    [lang, askConfirm, selectedKey, showToast]
  );

  const handleAddMods = useCallback(async () => {
    const files = await pickFiles(t(lang, "addMod"), true, ["honmod"], "HoN Mod");
    if (files.length > 0) await handleImportPaths(files);
  }, [lang, handleImportPaths]);

  const handlePickGameDir = useCallback(async () => {
    const dir = await pickFolder(t(lang, "browseGame"));
    if (dir) await handleUpdateSettings({ gameDir: dir });
  }, [lang, handleUpdateSettings]);

  const handleImportLegacyPath = useCallback(
    async (path: string) => {
      setBusy(true);
      try {
        const [res, next] = await api.importLegacyStartup(path);
        setSnap(next);
        setDismissedImport(true);
        showToast(
          lang === "th"
            ? `นำเข้า ${res.importedCount} ม็อดที่เปิดอยู่แล้ว (ตรงกับในเครื่อง ${res.matchedInstalled})`
            : `Imported ${plural(lang, res.importedCount, "enabled mod", "enabled mods", "")} (${res.matchedInstalled} matched).`,
          "success"
        );
      } catch (e) {
        showToast(String(e), "error");
      } finally {
        setBusy(false);
      }
    },
    [lang, showToast]
  );

  const handleImportLegacyPick = useCallback(async () => {
    const files = await pickFiles("startup_settings.json", false, ["json"], "JSON");
    if (files[0]) await handleImportLegacyPath(files[0]);
  }, [handleImportLegacyPath]);

  const handleCreateShortcut = useCallback(async () => {
    try {
      const lnk = await api.createShortcut();
      showToast(
        lang === "th" ? `สร้างชอร์ตคัตแล้ว: ${lnk}` : `Created shortcut: ${lnk}`,
        "success"
      );
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [lang, showToast]);

  const handleCopySettings = useCallback(async () => {
    if (!snap) return;
    if (snap.hasExtensionsSettings) {
      const { choice } = await askConfirm({
        title: lang === "th" ? "เขียนทับการตั้งค่าใน extensions?" : "Overwrite extensions settings?",
        body:
          lang === "th"
            ? "พบไฟล์ตั้งค่า (.cfg / bindings / luadata) เดิมใน Documents\\Juvio\\extensions อยู่แล้ว การคัดลอกจะเขียนทับไฟล์เหล่านั้น"
            : "Documents\\Juvio\\extensions already has settings (.cfg / bindings / luadata). Copying will overwrite them with your vanilla settings.",
        confirmLabel: t(lang, "overwrite"),
        cancelLabel: t(lang, "cancel"),
        destructive: true,
      });
      if (choice !== "confirm") return;
    }
    try {
      const res = await api.copySettings();
      showToast(
        lang === "th"
          ? `คัดลอก ${res.filesCopied} ไฟล์ตั้งค่าแล้ว`
          : `Copied ${plural(lang, res.filesCopied, "settings file", "settings files", "")}.`,
        "success"
      );
      await refresh(false);
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [snap, lang, askConfirm, showToast, refresh]);

  const handleCloseGame = useCallback(async () => {
    const { choice } = await askConfirm({
      title: lang === "th" ? "ปิดเกม HoN Reborn?" : "Close HoN Reborn?",
      body:
        lang === "th"
          ? "จะส่งคำสั่งปิดหน้าต่างเกมอย่างสุภาพ"
          : "Ask heroesofnewerth.exe to close gracefully?",
      confirmLabel: t(lang, "closeGame"),
      cancelLabel: t(lang, "cancel"),
      destructive: true,
    });
    if (choice !== "confirm") return;
    try {
      const closed = await api.closeGame(false);
      if (!closed) {
        const second = await askConfirm({
          title: lang === "th" ? "เกมยังไม่ปิด — บังคับปิด?" : "Force close game?",
          body:
            lang === "th"
              ? "เกมไม่ตอบสนองต่อคำสั่งปิด ต้องการบังคับปิด (taskkill /F) หรือไม่?"
              : "The game is still running. Force terminate heroesofnewerth.exe?",
          confirmLabel: lang === "th" ? "บังคับปิด" : "Force Close",
          cancelLabel: t(lang, "cancel"),
          destructive: true,
        });
        if (second.choice === "confirm") await api.closeGame(true);
      }
      const proc = await api.getProcessStatus();
      setSnap((cur) => (cur ? { ...cur, process: proc } : cur));
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [lang, askConfirm, showToast]);

  const handleCloseLauncher = useCallback(async () => {
    try {
      await api.closeLauncher();
      const proc = await api.getProcessStatus();
      setSnap((cur) => (cur ? { ...cur, process: proc } : cur));
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [showToast]);

  const handleLoadProfile = useCallback(
    async (id: string, applyNow: boolean) => {
      try {
        const next = await api.loadProfile(id);
        setSnap(next);
        if (applyNow) {
          if (next.validation.blockingErrors > 0) {
            setSection("issues");
            showToast(t(lang, "resolveIssuesFirst"), "error");
            return;
          }
          await handleApply(false, false);
        } else {
          showToast(t(lang, "profileLoadedToast"), "info");
        }
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [lang, handleApply, showToast]
  );

  const handleSaveProfile = useCallback(
    async (name: string, scope: ProfileScope) => {
      try {
        setSnap(await api.saveProfile(name, scope));
        showToast(
          lang === "th" ? `บันทึกเซต "${name}" แล้ว` : `Saved mod set "${name}".`,
          "success"
        );
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [lang, showToast]
  );

  const handleUpdateProfile = useCallback(
    async (profile: ModProfile) => {
      const { choice } = await askConfirm({
        title:
          lang === "th"
            ? `อัปเดตเซต "${profile.name}"?`
            : `Update set "${profile.name}"?`,
        body:
          lang === "th"
            ? "จะเขียนทับรายการม็อดในเซตนี้ด้วยม็อดที่เปิดใช้งานอยู่ตอนนี้ (ตามขอบเขตของเซต)"
            : "Overwrite this set's saved list with the mods currently enabled in its scope?",
        confirmLabel: t(lang, "updateProfile"),
        cancelLabel: t(lang, "cancel"),
      });
      if (choice !== "confirm") return;
      try {
        setSnap(await api.updateProfile(profile.id));
        showToast(
          lang === "th"
            ? `อัปเดตเซต "${profile.name}" แล้ว`
            : `Updated mod set "${profile.name}".`,
          "success"
        );
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [lang, askConfirm, showToast]
  );

  const handleDeleteProfile = useCallback(
    async (profile: ModProfile) => {
      const { choice } = await askConfirm({
        title:
          lang === "th"
            ? `ลบเซต "${profile.name}"?`
            : `Delete set "${profile.name}"?`,
        body:
          lang === "th"
            ? "ลบเฉพาะชื่อเซตที่บันทึกไว้ ไฟล์ม็อดจริงจะไม่ถูกลบ"
            : "Only removes the saved preset. No mod files will be deleted.",
        confirmLabel: t(lang, "deleteProfile"),
        cancelLabel: t(lang, "cancel"),
        destructive: true,
      });
      if (choice !== "confirm") return;
      try {
        setSnap(await api.deleteProfile(profile.id));
      } catch (e) {
        showToast(String(e), "error");
      }
    },
    [lang, askConfirm, showToast]
  );

  // Global keyboard shortcuts (HoNR_ModMan muscle memory + Ctrl+K search)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (applyOpen || confirmOpts) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === "F5") {
        e.preventDefault();
        if (section === "catalog") {
          void fetchCatalogNow();
        } else {
          void refresh(true);
        }
      } else if (e.key === "Escape") {
        if (document.activeElement !== searchRef.current) {
          setSelectedKey(null);
        }
      } else if (ctrl && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (section === "catalog") {
          window.setTimeout(() => catalogSearchRef.current?.focus(), 0);
        } else {
          if (!isModListSection) setSection("all");
          window.setTimeout(() => searchRef.current?.focus(), 0);
        }
      } else if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        void api.openFolder("mods");
      } else if (ctrl && e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleApplyAndPlay();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleUnapply();
      } else if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleApply(false, false);
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === "e" && isModListSection) {
        e.preventDefault();
        void handleBatchToggle(true);
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === "d" && isModListSection) {
        e.preventDefault();
        void handleBatchToggle(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    applyOpen,
    confirmOpts,
    section,
    isModListSection,
    fetchCatalogNow,
    refresh,
    handleApply,
    handleApplyAndPlay,
    handleUnapply,
    handleBatchToggle,
  ]);

  if (loading || !snap) {
    return (
      <div className="grid h-full place-items-center bg-ink-950 text-ink-300">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="size-5 animate-spin text-ember-400" />
          <span>Ender ModMan...</span>
        </div>
      </div>
    );
  }

  const selectedMod = selectedKey ? snap.mods.find((m) => m.key === selectedKey) ?? null : null;
  const enabledHonmodCount = snap.mods.filter((m) => m.source !== "forgeLoose" && m.enabled).length;
  const hasUntrackedArchive =
    snap.resourcesJzExists &&
    Object.keys(snap.config.appliedHonmods).length === 0 &&
    enabledHonmodCount === 0 &&
    !dismissedUntracked;

  const sectionTitleMap: Record<NavSection, string> = {
    all: t(lang, "navAll"),
    honmod: t(lang, "navHonmod"),
    forgeHonmod: t(lang, "navForgeHonmod"),
    catalog: t(lang, "navCatalog"),
    forgeAvatars: t(lang, "navForgeAvatars"),
    forgeKongor: t(lang, "navForgeKongor"),
    forgeSettings: t(lang, "navForgeSettings"),
    pending: t(lang, "navPending"),
    issues: t(lang, "navIssues"),
    profiles: t(lang, "navProfiles"),
    settings: t(lang, "navSettings"),
    about: t(lang, "navAbout"),
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      <Sidebar
        snap={snap}
        section={section}
        busy={busy}
        catalogUpdates={catalogUpdates}
        onSelect={setSection}
        onQuickLoadProfile={(id) => handleLoadProfile(id, false)}
        onToggleLang={(l) => handleUpdateSettings({ language: l })}
        onOpenModsFolder={() => api.openFolder("mods")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {isModListSection && (
          <TopBar
            lang={lang}
            searchRef={searchRef}
            query={query}
            onQueryChange={setQuery}
            filter={filter}
            onFilterChange={setFilter}
            sort={sort}
            onSortChange={setSort}
            viewMode={snap.config.viewMode}
            onViewModeChange={(v) => handleUpdateSettings({ viewMode: v })}
            onAddMods={handleAddMods}
            onRefresh={() => refresh(true)}
            busy={busy}
            gameValid={snap.gameDirValid}
            showSourceSort={forgeEnabled}
          />
        )}

        {/* Contextual single-line banners (shown only when actionable) */}
        {snap.gameUpdatedSinceApply && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ember-500/30 bg-ember-500/12 px-4 py-2 text-xs text-ember-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-3.5 shrink-0 text-ember-400" />
              <span>
                {t(lang, "bannerGameUpdated")} <strong>{snap.gameVersion}</strong>{" "}
                {t(lang, "bannerGameUpdatedSuffix")}
              </span>
            </div>
            <button
              type="button"
              disabled={busy || snap.process.gameRunning}
              onClick={() => handleApply(true, false)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-ember-500/50 bg-ember-500/20 px-2.5 py-1 text-[11px] font-semibold text-ember-200 hover:bg-ember-500/30 disabled:opacity-40"
            >
              <RefreshCw className="size-3" />
              {t(lang, "rebuildNow")}
            </button>
          </div>
        )}

        {snap.process.plainLauncherOpen && !snap.process.gameRunning && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ember-500/30 bg-ember-500/10 px-4 py-2 text-xs text-ember-300">
            <span className="truncate">{t(lang, "bannerPlainLauncher")}</span>
            <button
              type="button"
              onClick={handleLaunch}
              className="shrink-0 rounded-md border border-ember-500/45 bg-ember-500/20 px-2.5 py-1 text-[11px] font-semibold text-ember-200 hover:bg-ember-500/30"
            >
              {t(lang, "restartModded")}
            </button>
          </div>
        )}

        {snap.hasStartupSettingsBesideExe && enabledHonmodCount === 0 && !dismissedImport && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-arcane-400/25 bg-arcane-400/10 px-4 py-2 text-xs text-ink-200">
            <div className="flex items-center gap-2">
              <FileUp className="size-3.5 shrink-0 text-arcane-400" />
              <span>{t(lang, "bannerImportFound")}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleImportLegacyPath(snap.hasStartupSettingsBesideExe!)}
                className="rounded-md border border-arcane-400/45 bg-arcane-400/20 px-2.5 py-1 text-[11px] font-semibold text-arcane-300 hover:bg-arcane-400/30"
              >
                {t(lang, "importNow")}
              </button>
              <button
                type="button"
                onClick={() => setDismissedImport(true)}
                aria-label={t(lang, "dismiss")}
                className="rounded p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        )}

        {hasUntrackedArchive && !snap.hasStartupSettingsBesideExe && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink-800 bg-ink-900/90 px-4 py-2 text-xs text-ink-300">
            <span className="truncate">{t(lang, "bannerNoTrackedHonmods")}</span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleImportLegacyPick}
                className="rounded-md border border-ink-700 bg-ink-800 px-2.5 py-1 text-[11px] font-medium text-ember-400 hover:border-ember-500/40"
              >
                {t(lang, "importNow")}
              </button>
              <button
                type="button"
                onClick={() => setDismissedUntracked(true)}
                aria-label={t(lang, "dismiss")}
                className="rounded p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        )}

        {snap.staleWeForgeCount > 0 && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-arcane-400/25 bg-arcane-400/10 px-4 py-2 text-xs text-ink-200">
            <span>
              {t(lang, "bannerWeForgePre")}{" "}
              <strong className="tabular-nums text-arcane-400">
                {snap.staleWeForgeCount.toLocaleString()}
              </strong>{" "}
              {t(lang, "bannerWeForgePost")}
            </span>
          </div>
        )}

        {snap.forgeRemovedKeys.length > 0 && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ember-500/25 bg-ember-500/8 px-4 py-1.5 text-xs text-ember-300">
            <span>
              {plural(
                lang,
                snap.forgeRemovedKeys.length,
                "Forge mod was removed outside this app. Apply to clean up old files.",
                "Forge mods were removed outside this app. Apply to clean up old files.",
                t("th", "bannerForgeRemoved")
              )}
            </span>
          </div>
        )}

        {/* Main body */}
        <div className="flex min-h-0 flex-1">
          {!snap.gameDirValid &&
          section !== "settings" &&
          section !== "about" &&
          section !== "catalog" ? (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div className="max-w-sm space-y-4 rounded-2xl border border-ink-800 bg-ink-900 p-7">
                <FolderSearch className="mx-auto size-10 text-ember-400" />
                <div className="space-y-1.5">
                  <h1 className="text-base font-bold text-ink-100">{t(lang, "noGameTitle")}</h1>
                  <p className="text-xs leading-relaxed text-ink-400">{t(lang, "noGameDesc")}</p>
                </div>
                <button
                  type="button"
                  onClick={handlePickGameDir}
                  className="ember-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  <FolderSearch className="size-4" />
                  {t(lang, "browseGame")}
                </button>
              </div>
            </div>
          ) : section === "catalog" ? (
            <CatalogView
              snap={snap}
              catalog={catalog}
              loading={catalogLoading}
              error={catalogError}
              downloads={catalogDownloads}
              searchRef={catalogSearchRef}
              onRefresh={fetchCatalogNow}
              onSaveCatalogUrl={(url) => handleUpdateSettings({ catalogUrl: url })}
              onDownload={handleDownloadCatalogMod}
              onOpenInstalled={(key) => {
                setSection(snap.config.enableForgeIntegration ? "honmod" : "all");
                setQuery("");
                setFilter("all");
                setSelectedKey(key);
              }}
              onOpenSettings={() => setSection("settings")}
              onPickGameDir={handlePickGameDir}
            />
          ) : section === "pending" ? (
            <PendingView
              snap={snap}
              busy={busy}
              onRevertMod={(mod) => {
                if (mod.pending === "enable") void handleToggleMod(mod.key, false);
                else if (mod.pending === "disable") void handleToggleMod(mod.key, true);
              }}
              onDiscardAll={async () => {
                try {
                  setSnap(await api.discardPending());
                } catch (e) {
                  showToast(String(e), "error");
                }
              }}
              onApply={() => handleApply(false, false)}
              onBrowseAll={() => setSection("all")}
              onOpenIssues={() => setSection("issues")}
              onInspectMod={(mod) => {
                setSection("all");
                setQuery("");
                setFilter("all");
                setSelectedKey(mod.key);
              }}
            />
          ) : section === "issues" ? (
            <IssuesView
              snap={snap}
              locked={busy || snap.process.gameRunning}
              onToggle={handleToggleMod}
              onOpenCatalog={() => setSection("catalog")}
            />
          ) : section === "profiles" ? (
            <ProfilesView
              snap={snap}
              busy={busy}
              gameRunning={snap.process.gameRunning}
              onSave={handleSaveProfile}
              onLoad={handleLoadProfile}
              onUpdate={handleUpdateProfile}
              onRename={async (id, newName) => {
                try {
                  setSnap(await api.renameProfile(id, newName));
                } catch (e) {
                  showToast(String(e), "error");
                }
              }}
              onDuplicate={async (id) => {
                try {
                  setSnap(await api.duplicateProfile(id));
                  showToast(
                    lang === "th" ? "ทำสำเนาเซตแล้ว" : "Duplicated mod set.",
                    "success"
                  );
                } catch (e) {
                  showToast(String(e), "error");
                }
              }}
              onDelete={handleDeleteProfile}
            />
          ) : section === "settings" ? (
            <SettingsView
              snap={snap}
              busy={busy}
              onUpdate={handleUpdateSettings}
              onPickGameDir={handlePickGameDir}
              onOpenFolder={(w) => api.openFolder(w)}
              onImportLegacy={handleImportLegacyPick}
              onCreateShortcut={handleCreateShortcut}
              onCopySettings={handleCopySettings}
              onForceRebuild={() => handleApply(true, false)}
            />
          ) : section === "about" ? (
            <AboutView snap={snap} />
          ) : (
            <>
              <main className="scroller @container flex-1 overflow-y-auto px-5 py-4">
                {/* Clean single-row section header */}
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <h1 className="text-base font-bold tracking-tight text-ink-100">
                      {sectionTitleMap[section]}
                    </h1>
                    <span className="tabular-nums text-[13px] text-ink-400">
                      {plural(lang, filteredMods.length, "mod", "mods", t("th", "itemsShown"))} ·{" "}
                      <span className="text-ink-200">
                        {filteredMods.filter((m) => m.enabled).length} {t(lang, "enabledShort")}
                      </span>
                    </span>
                    {hiddenRequiredInSection > 0 && (
                      <button
                        type="button"
                        onClick={() => handleUpdateSettings({ showForgeRequired: true })}
                        className="rounded-full border border-ink-800 bg-ink-900 px-2.5 py-0.5 text-[11px] text-ink-300 transition hover:border-blood-500/40 hover:text-ink-100"
                      >
                        {hiddenRequiredInSection === 1
                          ? t(lang, "hiddenRequiredOne")
                          : `${hiddenRequiredInSection} ${t(lang, "hiddenRequiredMany")}`}{" "}
                        · <span className="font-medium text-ember-400">{t(lang, "show")}</span>
                      </button>
                    )}
                    {showRequired &&
                      (section === "all" || section === "forgeHonmod") &&
                      snap.mods.some((m) => m.required) && (
                        <button
                          type="button"
                          onClick={() => handleUpdateSettings({ showForgeRequired: false })}
                          className="rounded-full border border-blood-500/30 bg-blood-500/10 px-2.5 py-0.5 text-[11px] text-blood-300 hover:bg-blood-500/18"
                        >
                          {t(lang, "hide")} {t(lang, "badgeRequired")}
                        </button>
                      )}
                  </div>

                  {filteredMods.length > 0 && !groupedAllMods && (
                    <div className="flex shrink-0 items-center gap-1 text-xs">
                      <button
                        type="button"
                        disabled={busy || snap.process.gameRunning}
                        onClick={() => handleBatchToggle(true)}
                        title="Ctrl+Shift+E"
                        className="rounded-lg px-2 py-1 text-ink-300 transition hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
                      >
                        {t(lang, "enableAll")}
                      </button>
                      <span className="text-ink-700">/</span>
                      <button
                        type="button"
                        disabled={busy || snap.process.gameRunning}
                        onClick={() => handleBatchToggle(false)}
                        title="Ctrl+Shift+D"
                        className="rounded-lg px-2 py-1 text-ink-300 transition hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
                      >
                        {t(lang, "disableAll")}
                      </button>
                    </div>
                  )}
                </div>

                {filteredMods.length === 0 ? (
                  <div className="grid place-items-center rounded-2xl border border-dashed border-ink-800 py-16 text-center">
                    <div className="space-y-2">
                      <Package className="mx-auto size-8 text-ink-500" />
                      <p className="text-[13px] text-ink-400">{t(lang, "emptyMods")}</p>
                    </div>
                  </div>
                ) : groupedAllMods ? (
                  <div className="space-y-6 pb-6">
                    {(() => {
                      let runningIdx = 0;
                      const iconFor = (id: string) =>
                        id === "honmod" ? (
                          <Package className="size-4 text-ember-400" />
                        ) : id === "forgeHonmod" ? (
                          <Sparkles className="size-4 text-arcane-400" />
                        ) : id === "forgeAvatars" ? (
                          <UserCircle2 className="size-4 text-arcane-400" />
                        ) : id === "forgeKongor" ? (
                          <Swords className="size-4 text-arcane-400" />
                        ) : (
                          <Wand2 className="size-4 text-arcane-400" />
                        );
                      return groupedAllMods.map((group) => {
                        const enabledInGroup = group.items.filter((m) => m.enabled).length;
                        const startIdx = runningIdx;
                        runningIdx += group.items.length;
                        return (
                          <details key={group.id} open className="acc group/sec">
                            <summary className="sticky top-0 z-10 -mx-1 mb-2 flex items-center gap-2 bg-ink-950/92 px-1 py-1.5 text-[13px] font-semibold text-ink-200 backdrop-blur-sm hover:text-ink-100">
                              <span className="flex min-w-0 flex-1 items-center gap-2">
                                {iconFor(group.id)}
                                <span className="truncate">{group.label}</span>
                                <span
                                  className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    group.tone === "ember"
                                      ? "bg-ember-500/14 text-ember-300"
                                      : "bg-arcane-400/14 text-arcane-300"
                                  }`}
                                >
                                  {enabledInGroup} / {group.items.length}
                                </span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1 text-xs font-normal opacity-0 transition-opacity focus-within:opacity-100 group-hover/sec:opacity-100">
                                <button
                                  type="button"
                                  disabled={busy || snap.process.gameRunning}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    void handleBatchToggle(true, group.items);
                                  }}
                                  className="rounded-md px-1.5 py-0.5 text-ink-300 transition hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
                                >
                                  {t(lang, "enableAll")}
                                </button>
                                <span className="text-ink-700">/</span>
                                <button
                                  type="button"
                                  disabled={busy || snap.process.gameRunning}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    void handleBatchToggle(false, group.items);
                                  }}
                                  className="rounded-md px-1.5 py-0.5 text-ink-300 transition hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
                                >
                                  {t(lang, "disableAll")}
                                </button>
                              </span>
                            </summary>
                            {snap.config.viewMode === "grid" ? (
                              <div className="grid grid-cols-2 gap-3.5 pt-1 @min-[760px]:grid-cols-3 @min-[1040px]:grid-cols-4 @min-[1340px]:grid-cols-5">
                                {group.items.map((m, i) => (
                                  <ModCard
                                    key={m.key}
                                    mod={m}
                                    lang={lang}
                                    viewMode="grid"
                                    selected={selectedKey === m.key}
                                    iconUri={icons[m.key]}
                                    showVersion={snap.config.showModVersions}
                                    showSourceBadge={false}
                                    hasConflict={conflictKeys.has(m.key)}
                                    hasMissingReq={missingReqKeys.has(m.key)}
                                    locked={busy || snap.process.gameRunning}
                                    deferRender={startIdx + i >= 16}
                                    onSelect={() => setSelectedKey((cur) => (cur === m.key ? null : m.key))}
                                    onToggle={(en) => handleToggleMod(m.key, en)}
                                  />
                                ))}
                              </div>
                            ) : (
                              <div className="divide-y divide-ink-800/75 overflow-hidden rounded-xl border border-ink-800 bg-ink-900/75">
                                {group.items.map((m, i) => (
                                  <ModCard
                                    key={m.key}
                                    mod={m}
                                    lang={lang}
                                    viewMode="list"
                                    selected={selectedKey === m.key}
                                    iconUri={icons[m.key]}
                                    showVersion={snap.config.showModVersions}
                                    showSourceBadge={false}
                                    hasConflict={conflictKeys.has(m.key)}
                                    hasMissingReq={missingReqKeys.has(m.key)}
                                    locked={busy || snap.process.gameRunning}
                                    deferRender={startIdx + i >= 24}
                                    onSelect={() => setSelectedKey((cur) => (cur === m.key ? null : m.key))}
                                    onToggle={(en) => handleToggleMod(m.key, en)}
                                  />
                                ))}
                              </div>
                            )}
                          </details>
                        );
                      });
                    })()}
                  </div>
                ) : snap.config.viewMode === "grid" ? (
                  <div className="grid grid-cols-2 gap-3.5 pb-6 @min-[760px]:grid-cols-3 @min-[1040px]:grid-cols-4 @min-[1340px]:grid-cols-5">
                    {filteredMods.map((m, idx) => (
                      <ModCard
                        key={m.key}
                        mod={m}
                        lang={lang}
                        viewMode="grid"
                        selected={selectedKey === m.key}
                        iconUri={icons[m.key]}
                        showVersion={snap.config.showModVersions}
                        showSourceBadge={false}
                        hasConflict={conflictKeys.has(m.key)}
                        hasMissingReq={missingReqKeys.has(m.key)}
                        locked={busy || snap.process.gameRunning}
                        deferRender={idx >= 16}
                        onSelect={() => setSelectedKey((cur) => (cur === m.key ? null : m.key))}
                        onToggle={(en) => handleToggleMod(m.key, en)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="mb-6 divide-y divide-ink-800/75 overflow-hidden rounded-xl border border-ink-800 bg-ink-900/75">
                    {filteredMods.map((m, idx) => (
                      <ModCard
                        key={m.key}
                        mod={m}
                        lang={lang}
                        viewMode="list"
                        selected={selectedKey === m.key}
                        iconUri={icons[m.key]}
                        showVersion={snap.config.showModVersions}
                        showSourceBadge={false}
                        hasConflict={conflictKeys.has(m.key)}
                        hasMissingReq={missingReqKeys.has(m.key)}
                        locked={busy || snap.process.gameRunning}
                        deferRender={idx >= 24}
                        onSelect={() => setSelectedKey((cur) => (cur === m.key ? null : m.key))}
                        onToggle={(en) => handleToggleMod(m.key, en)}
                      />
                    ))}
                  </div>
                )}
              </main>

              <ModInspector
                mod={selectedMod}
                lang={lang}
                iconUri={selectedMod ? icons[selectedMod.key] : null}
                validation={snap.validation}
                allMods={snap.mods}
                locked={busy || snap.process.gameRunning}
                onClose={() => setSelectedKey(null)}
                onToggle={handleToggleMod}
                onRevealFile={(p) => api.openFolder("custom", p)}
                onDelete={handleDeleteMod}
              />
            </>
          )}
        </div>

        <ActionBar
          snap={snap}
          busy={busy}
          onApply={() => handleApply(false, false)}
          onApplyAndPlay={handleApplyAndPlay}
          onUnapply={handleUnapply}
          onDiscard={async () => {
            try {
              setSnap(await api.discardPending());
            } catch (e) {
              showToast(String(e), "error");
            }
          }}
          onCloseLauncher={handleCloseLauncher}
          onCloseGame={handleCloseGame}
          onOpenIssues={() => setSection("issues")}
        />
      </div>

      {/* Drag & drop overlay */}
      {dragHover && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-ink-950/80 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-ember-400 bg-ink-900/95 px-10 py-8 text-center shadow-2xl">
            <Upload className="size-10 text-ember-400" />
            <p className="text-sm font-semibold text-ink-100">{t(lang, "dropHint")}</p>
          </div>
        </div>
      )}

      {/* Non-blocking toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 bottom-[70px] z-30 max-w-sm rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.tone === "error"
              ? "border-blood-500/50 bg-ink-900/95 text-blood-400"
              : toast.tone === "success"
                ? "border-moss-400/40 bg-ink-900/95 text-moss-400"
                : "border-ink-700 bg-ink-900/95 text-ink-100"
          }`}
        >
          {toast.text}
        </div>
      )}

      <ApplyDialog
        open={applyOpen}
        lang={lang}
        running={applyRunning}
        progress={applyProgress}
        result={applyResult}
        onClose={() => setApplyOpen(false)}
        onOpenSettings={() => setSection("settings")}
        onLaunch={handleLaunch}
      />

      <ConfirmDialog options={confirmOpts} onResolve={handleConfirmResolve} />
    </div>
  );
}
