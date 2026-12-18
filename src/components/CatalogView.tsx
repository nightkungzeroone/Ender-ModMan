import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Images,
  LayoutGrid,
  Loader2,
  Maximize2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { api, DEFAULT_CATALOG_URL, openExternalUrl } from "../api";
import {
  fixModName,
  formatShortDate,
  isNewerVersion,
  matchCatalogMod,
  type CatalogMatch,
} from "../catalogUtils";
import { formatBytes, plural, t } from "../i18n";
import type {
  CatalogDownloadProgress,
  CatalogManifest,
  CatalogModEntry,
  WorkspaceSnapshot,
} from "../types";
import { APP_VERSION } from "./AboutView";
import { formatVersion } from "./ModCard";

type StatusFilter = "all" | "updates" | "available" | "installed";

interface CatalogViewProps {
  snap: WorkspaceSnapshot;
  catalog: CatalogManifest | null;
  loading: boolean;
  error: string | null;
  downloads: Record<string, CatalogDownloadProgress>;
  searchRef: RefObject<HTMLInputElement | null>;
  onRefresh: (overrideUrl?: string) => void;
  onSaveCatalogUrl: (url: string) => Promise<boolean>;
  onDownload: (entry: CatalogModEntry, match: CatalogMatch) => void;
  onOpenInstalled: (modKey: string) => void;
  onOpenSettings: () => void;
  onPickGameDir: () => void;
}

function CategoryGlyph({ category, className = "size-7 text-ember-400/80" }: { category: string; className?: string }) {
  const c = category.trim().toLowerCase();
  if (c === "hud") return <Activity className={className} />;
  if (c === "ui") return <LayoutGrid className={className} />;
  if (c === "utility") return <SlidersHorizontal className={className} />;
  if (c === "audio") return <Volume2 className={className} />;
  return <Sparkles className={className} />;
}

function parseSourceDisplay(raw: string): { label: string; repoUrl: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { label: "", repoUrl: null };
  try {
    const u = new URL(trimmed);
    const host = u.host.toLowerCase();
    const segs = u.pathname.split("/").filter(Boolean);
    if ((host === "github.com" || host === "www.github.com") && segs.length >= 2) {
      return { label: `${segs[0]}/${segs[1]}`, repoUrl: `https://github.com/${segs[0]}/${segs[1]}` };
    }
    if (host === "raw.githubusercontent.com" && segs.length >= 2) {
      return { label: `${segs[0]}/${segs[1]}`, repoUrl: `https://github.com/${segs[0]}/${segs[1]}` };
    }
    return { label: u.host, repoUrl: null };
  } catch {
    return { label: "", repoUrl: null };
  }
}

function captionFromUrl(raw: string): string {
  try {
    const file = decodeURIComponent(new URL(raw).pathname.split("/").pop() || "");
    const stem = file.replace(/\.[^.]+$/, "");
    if (!stem) return "";
    return stem
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return "";
  }
}

export function CatalogView({
  snap,
  catalog,
  loading,
  error,
  downloads,
  searchRef,
  onRefresh,
  onSaveCatalogUrl,
  onDownload,
  onOpenInstalled,
  onOpenSettings,
  onPickGameDir,
}: CatalogViewProps) {
  const lang = snap.config.language;
  const th = lang === "th";
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<{ title: string; urls: string[]; index: number } | null>(null);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);
  const [urlDraft, setUrlDraft] = useState(snap.config.catalogUrl || "");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [savingUrl, setSavingUrl] = useState(false);
  const [media, setMedia] = useState<Record<string, string | null>>({});
  const requestedMedia = useRef<Set<string>>(new Set());

  const ensureMediaLoaded = useCallback((rawUrls: string[]) => {
    const needed = Array.from(
      new Set(rawUrls.map((u) => u.trim()).filter((u) => u.length > 0 && !requestedMedia.current.has(u)))
    );
    if (needed.length === 0) return;
    for (const u of needed) requestedMedia.current.add(u);
    void (async () => {
      for (let i = 0; i < needed.length; i += 4) {
        const batch = needed.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (url) => {
            try {
              const uri = await api.getCatalogThumbnail(url);
              return [url, uri] as const;
            } catch {
              return [url, null] as const;
            }
          })
        );
        setMedia((prev) => {
          const next = { ...prev };
          for (const [u, uri] of results) next[u] = uri;
          return next;
        });
      }
    })();
  }, []);

  useEffect(() => {
    setUrlDraft(snap.config.catalogUrl || "");
  }, [snap.config.catalogUrl]);

  // Eagerly fetch only square icons + primary covers (extra gallery screenshots load lazily in lightbox)
  useEffect(() => {
    if (!catalog) return;
    const urls: string[] = [];
    for (const m of catalog.mods) {
      if (m.iconUrl?.trim()) urls.push(m.iconUrl.trim());
      if (m.thumbnailUrl?.trim()) urls.push(m.thumbnailUrl.trim());
      else if (m.previews?.[0]?.trim()) urls.push(m.previews[0].trim());
    }
    ensureMediaLoaded(urls);
  }, [catalog, ensureMediaLoaded]);

  // Sync native modal <dialog> for preview lightbox + lazy-load active/all thumbnails
  useEffect(() => {
    const dlg = lightboxRef.current;
    if (!dlg) return;
    if (lightbox) {
      if (!dlg.open) dlg.showModal();
      ensureMediaLoaded(lightbox.urls);
    } else if (dlg.open) {
      dlg.close();
    }
  }, [lightbox, ensureMediaLoaded]);

  useEffect(() => {
    if (!lightbox || lightbox.urls.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setLightbox((cur) => (cur ? { ...cur, index: (cur.index + 1) % cur.urls.length } : null));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setLightbox((cur) =>
          cur ? { ...cur, index: (cur.index - 1 + cur.urls.length) % cur.urls.length } : null
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  const installedNames = useMemo(() => {
    const set = new Set<string>();
    for (const m of snap.mods) {
      if (m.source !== "forgeLoose") set.add(fixModName(m.name));
    }
    return set;
  }, [snap.mods]);

  const enriched = useMemo(() => {
    if (!catalog) return [];
    return catalog.mods.map((entry) => ({
      entry,
      match: matchCatalogMod(entry, snap.mods),
    }));
  }, [catalog, snap.mods]);

  const catalogNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const { entry } of enriched) {
      set.add(fixModName(entry.modName?.trim() || entry.name));
    }
    return set;
  }, [enriched]);

  const counts = useMemo(() => {
    let updates = 0;
    let installed = 0;
    let available = 0;
    const cats = new Set<string>();
    for (const { entry, match } of enriched) {
      if (match.status === "update") updates++;
      else if (match.status === "installed" || match.status === "newerLocal") installed++;
      else available++;
      if (entry.category.trim()) cats.add(entry.category.trim());
    }
    return {
      total: enriched.length,
      updates,
      installed: installed + updates,
      available,
      categories: Array.from(cats).sort((a, b) => a.localeCompare(b)),
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter(({ entry, match }) => {
      if (statusFilter === "updates" && match.status !== "update") return false;
      if (statusFilter === "available" && match.status !== "notInstalled") return false;
      if (statusFilter === "installed" && match.status === "notInstalled") return false;
      if (categoryFilter !== "all" && entry.category.trim() !== categoryFilter) return false;
      if (q) {
        const hay = [
          entry.name,
          entry.modName ?? "",
          entry.author,
          entry.category,
          entry.summary,
          entry.fileName,
          ...entry.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Surface updates first, then featured, then alphabetical
    list.sort((a, b) => {
      const rank = (s: CatalogMatch["status"]) => (s === "update" ? 0 : 1);
      if (rank(a.match.status) !== rank(b.match.status)) {
        return rank(a.match.status) - rank(b.match.status);
      }
      if (a.entry.featured !== b.entry.featured) return a.entry.featured ? -1 : 1;
      return a.entry.name.toLowerCase().localeCompare(b.entry.name.toLowerCase());
    });
    return list;
  }, [enriched, query, statusFilter, categoryFilter]);

  const appUpdate = useMemo(() => {
    if (!catalog?.app?.version || !catalog.app.downloadUrl) return null;
    if (!isNewerVersion(catalog.app.version, APP_VERSION)) return null;
    return catalog.app;
  }, [catalog]);

  const configured = snap.config.catalogUrl.trim().length > 0;
  const activeUrl = (catalog?.sourceUrl || snap.config.catalogUrl).trim();
  const isCustomSource =
    activeUrl.length > 0 && activeUrl.toLowerCase() !== DEFAULT_CATALOG_URL.toLowerCase();
  const source = parseSourceDisplay(activeUrl);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      setUrlError(
        th ? "กรุณาใส่ชื่อ repo (owner/repo) หรือลิงก์ URL" : "Enter a GitHub owner/repo or HTTPS URL."
      );
      return;
    }
    setUrlError(null);
    setSavingUrl(true);
    try {
      const ok = await onSaveCatalogUrl(trimmed);
      if (ok) onRefresh(trimmed);
    } catch (err) {
      setUrlError(String(err));
    } finally {
      setSavingUrl(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Aligned 60px top bar */}
      <header className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-ink-800 bg-ink-925/85 px-5 backdrop-blur-sm">
        <div className="relative min-w-[180px] max-w-[420px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            disabled={!catalog}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, "catalogSearchPlaceholder")}
            aria-label={t(lang, "catalogSearchPlaceholder")}
            className="h-9.5 w-full rounded-lg border border-ink-800 bg-ink-900 pr-8 pl-9.5 text-[13px] text-ink-100 placeholder:text-ink-500 transition hover:border-ink-700 focus:border-ember-500/60 focus:bg-ink-950 focus:outline-none disabled:opacity-45 xl:pr-16"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-ink-700/80 bg-ink-850 px-1.5 py-0.5 font-mono text-[10px] text-ink-400 xl:inline-block">
              Ctrl+K
            </kbd>
          )}
        </div>

        <div className="flex-1" />

        {isCustomSource &&
          source.label &&
          (source.repoUrl ? (
            <button
              type="button"
              onClick={() => openExternalUrl(source.repoUrl!)}
              title={source.repoUrl}
              className="hidden h-9.5 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900/90 px-3 text-[11px] text-ink-300 transition hover:border-ink-700 hover:text-ink-100 md:inline-flex"
            >
              <Globe className="size-3.5 text-ember-400" />
              <span className="max-w-[220px] truncate font-mono">{source.label}</span>
              <ExternalLink className="size-3 text-ink-500" />
            </button>
          ) : (
            <span
              title={snap.config.catalogUrl}
              className="hidden h-9.5 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900/90 px-3 text-[11px] text-ink-300 md:inline-flex"
            >
              <Globe className="size-3.5 text-ember-400" />
              <span className="max-w-[200px] truncate font-mono">{source.label}</span>
            </span>
          ))}

        <button
          type="button"
          onClick={() => onRefresh()}
          disabled={loading || !configured}
          title={`${t(lang, "catalogCheckUpdates")} (F5)`}
          className="inline-flex h-9.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-800 px-3.5 text-[13px] font-semibold text-ink-100 transition hover:border-ember-500/50 hover:bg-ink-750 disabled:opacity-40"
        >
          <RefreshCw className={`size-4 text-ember-400 ${loading ? "animate-spin" : ""}`} />
          <span>{t(lang, "catalogCheckUpdates")}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={t(lang, "catalogChangeUrl")}
          aria-label={t(lang, "catalogChangeUrl")}
          className="grid size-9.5 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-ink-300 transition hover:border-ink-700 hover:bg-ink-850 hover:text-ink-100"
        >
          <Settings className="size-4" />
        </button>
      </header>

      <main className="scroller @container flex-1 overflow-y-auto px-6 py-6">
        {!configured && !catalog && !loading ? (
          <div className="mx-auto max-w-2xl py-8">
            <div className="space-y-5 rounded-2xl border border-ink-800 bg-ink-900/95 p-6">
              <div className="flex items-start gap-3.5">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-ember-500/35 bg-ember-500/12 text-ember-400">
                  <CloudDownload className="size-5" />
                </div>
                <div className="space-y-1">
                  <h1 className="text-base font-bold text-ink-100">{t(lang, "catalogSetupTitle")}</h1>
                  <p className="text-xs leading-relaxed text-ink-400">{t(lang, "catalogSetupDesc")}</p>
                </div>
              </div>

              <form onSubmit={handleConnect} className="space-y-2.5">
                <label htmlFor="catalog-setup-url" className="block text-xs font-medium text-ink-200">
                  {t(lang, "catalogUrlLabel")}
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="catalog-setup-url"
                    type="text"
                    value={urlDraft}
                    onChange={(e) => {
                      setUrlDraft(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    placeholder={t(lang, "catalogUrlPlaceholder")}
                    className="selectable h-9.5 min-w-[240px] flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 font-mono text-xs text-ink-100 placeholder:text-ink-500 focus:border-ember-500/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingUrl || loading}
                    className="ember-btn inline-flex h-9.5 items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
                  >
                    {savingUrl ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="size-3.5" />
                    )}
                    {t(lang, "catalogConnect")}
                  </button>
                </div>
                {urlError && <p className="text-xs text-blood-400">{urlError}</p>}
              </form>

              <details className="acc rounded-xl border border-ink-800/90 bg-ink-950/60 px-4 py-3 text-xs text-ink-300">
                <summary className="font-semibold text-ink-200">
                  {t(lang, "catalogSetupGuideTitle")}
                </summary>
                <ol className="list-decimal space-y-2.5 pt-3 pb-1 pl-5 text-[12px] leading-relaxed text-ink-400">
                  {th ? (
                    <>
                      <li>
                        สร้าง GitHub repository สาธารณะสำหรับเก็บม็อด (เช่น{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1.5 py-0.5 font-mono text-ink-200">
                          owner/my-mods
                        </code>
                        )
                      </li>
                      <li className="space-y-1.5">
                        <div>รันสคริปต์นี้เพื่อสร้างไฟล์พร้อม SHA-256 และแยกไอคอนอัตโนมัติ:</div>
                        <code className="selectable block overflow-x-auto rounded-lg border border-ink-800 bg-ink-900 px-2.5 py-1.5 font-mono text-[11px] whitespace-nowrap text-ember-300">
                          node scripts/build-catalog.mjs --dir &lt;โฟลเดอร์ม็อด&gt; --repo owner/repo --tag mods --icons-dir icons --previews-dir previews-web --out catalog.json
                        </code>
                      </li>
                      <li>
                        สร้าง Release บน GitHub (แท็ก{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          mods
                        </code>
                        ) แนบไฟล์{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          *.honmod
                        </code>{" "}
                        กับ{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          catalog.json
                        </code>{" "}
                        แล้วพิมพ์{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          owner/repo
                        </code>{" "}
                        ด้านบน
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        Create a public GitHub repository for your mods (e.g.{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1.5 py-0.5 font-mono text-ink-200">
                          owner/my-mods
                        </code>
                        ).
                      </li>
                      <li className="space-y-1.5">
                        <div>Generate metadata, SHA-256 checksums, and extracted icons automatically:</div>
                        <code className="selectable block overflow-x-auto rounded-lg border border-ink-800 bg-ink-900 px-2.5 py-1.5 font-mono text-[11px] whitespace-nowrap text-ember-300">
                          node scripts/build-catalog.mjs --dir &lt;mods-folder&gt; --repo owner/repo --tag mods --icons-dir icons --previews-dir previews-web --out catalog.json
                        </code>
                      </li>
                      <li>
                        Publish a GitHub Release tagged{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          mods
                        </code>{" "}
                        with your{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          *.honmod
                        </code>{" "}
                        files and{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          catalog.json
                        </code>
                        , then enter{" "}
                        <code className="whitespace-nowrap rounded bg-ink-800 px-1 py-0.5 font-mono text-ink-200">
                          owner/repo
                        </code>{" "}
                        above.
                      </li>
                    </>
                  )}
                </ol>
              </details>
            </div>
          </div>
        ) : loading && !catalog ? (
          <div className="grid place-items-center py-24 text-center">
            <div className="space-y-3">
              <Loader2 className="mx-auto size-7 animate-spin text-ember-400" />
              <div className="text-sm font-medium text-ink-200">{t(lang, "catalogChecking")}</div>
              {source.label && (
                <div className="font-mono text-xs text-ink-400">{source.label}</div>
              )}
            </div>
          </div>
        ) : error && !catalog ? (
          <div className="mx-auto max-w-lg py-16">
            <div className="space-y-4 rounded-2xl border border-blood-500/35 bg-ink-900 p-6 text-center">
              <AlertCircle className="mx-auto size-8 text-blood-400" />
              <div className="space-y-1.5">
                <h2 className="text-sm font-bold text-ink-100">{t(lang, "catalogErrorTitle")}</h2>
                <p className="selectable break-words text-xs leading-relaxed text-ink-400">{error}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onRefresh()}
                  className="ember-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
                >
                  <RefreshCw className="size-3.5" />
                  {t(lang, "catalogRetry")}
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3.5 text-xs font-medium text-ink-200 hover:bg-ink-800"
                >
                  <Settings className="size-3.5" />
                  {t(lang, "catalogChangeUrl")}
                </button>
              </div>
            </div>
          </div>
        ) : catalog ? (
          <div className="mx-auto max-w-5xl space-y-6 pb-6">
            {/* Heading */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-bold tracking-tight text-ink-100">
                    {catalog.title?.trim() || t(lang, "catalogTitle")}
                  </h1>
                  <span className="tabular-nums rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-semibold text-ink-300">
                    {plural(lang, counts.total, "mod", "mods", t("th", "itemsShown"))}
                  </span>
                  {counts.updates > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setStatusFilter((cur) => (cur === "updates" ? "all" : "updates"))
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-ember-500/40 bg-ember-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-ember-300 transition hover:bg-ember-500/25"
                    >
                      <ArrowUpCircle className="size-3" />
                      {plural(lang, counts.updates, "update", "updates", t("th", "catalogFilterUpdates"))}
                    </button>
                  )}
                </div>
                <p className="text-xs text-ink-400">
                  {t(lang, "catalogSubtitle")}
                  {catalog.updatedAt && (
                    <>
                      {" · "}
                      {t(lang, "catalogUpdatedLabel")} {formatShortDate(catalog.updatedAt, lang)}
                    </>
                  )}
                </p>
              </div>

              {error && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-blood-500/35 bg-blood-500/10 px-2.5 py-1 text-[11px] text-blood-300">
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span className="max-w-[300px] truncate">{error}</span>
                </span>
              )}
            </div>

            {/* Optional app update notice */}
            {appUpdate && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember-500/35 bg-ember-500/10 px-4 py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ember-200">
                    <Sparkles className="size-4 shrink-0 text-ember-400" />
                    <span>
                      {t(lang, "catalogAppUpdateTitle")}{" "}
                      <span className="font-mono text-ember-300">
                        {formatVersion(appUpdate.version)}
                      </span>
                    </span>
                  </div>
                  {appUpdate.notes && (
                    <p className="truncate pl-6 text-xs text-ink-300">{appUpdate.notes}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openExternalUrl(appUpdate.downloadUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-ember-500/45 bg-ember-500/20 px-3 py-1.5 text-xs font-semibold text-ember-200 hover:bg-ember-500/30"
                >
                  <ExternalLink className="size-3.5" />
                  {t(lang, "catalogAppUpdateBtn")}
                </button>
              </div>
            )}

            {/* Game folder warning (browsing still works) */}
            {!snap.gameDirValid && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-900 px-4 py-2.5 text-xs text-ink-300">
                <span>{t(lang, "catalogNoGameHint")}</span>
                <button
                  type="button"
                  onClick={onPickGameDir}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-800 px-3 py-1 text-xs font-medium text-ember-400 hover:border-ember-500/40"
                >
                  <FolderOpen className="size-3.5" />
                  {t(lang, "browseGame")}
                </button>
              </div>
            )}

            {/* Filter bar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label="Catalog status filter"
                className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-ink-800 bg-ink-900 p-1 text-xs"
              >
                {(
                  [
                    ["all", `${t(lang, "catalogFilterAll")} (${counts.total})`],
                    ...(counts.updates > 0
                      ? ([["updates", `${t(lang, "catalogFilterUpdates")} (${counts.updates})`]] as const)
                      : []),
                    ["available", `${t(lang, "catalogFilterAvailable")} (${counts.available})`],
                    ["installed", `${t(lang, "catalogFilterInstalled")} (${counts.installed})`],
                  ] as readonly (readonly [StatusFilter, string])[]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={statusFilter === val}
                    onClick={() => setStatusFilter(val)}
                    className={`rounded-lg px-3 py-1.5 font-medium transition ${
                      statusFilter === val
                        ? val === "updates"
                          ? "bg-ember-500/20 text-ember-300"
                          : "bg-ink-750 text-ink-100"
                        : "text-ink-400 hover:text-ink-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {counts.categories.length > 1 && (
                <>
                  <span aria-hidden="true" className="hidden h-5 w-px bg-ink-800 sm:block" />
                  <div
                    role="group"
                    aria-label="Category filter"
                    className="inline-flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <button
                      type="button"
                      aria-pressed={categoryFilter === "all"}
                      onClick={() => setCategoryFilter("all")}
                      className={`rounded-full border px-3 py-1 font-medium transition ${
                        categoryFilter === "all"
                          ? "border-ember-500/45 bg-ember-500/12 text-ember-300"
                          : "border-ink-800 bg-ink-900 text-ink-400 hover:border-ink-700 hover:text-ink-200"
                      }`}
                    >
                      {t(lang, "catalogFilterAllCats")}
                    </button>
                    {counts.categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={categoryFilter === cat}
                        onClick={() => setCategoryFilter((cur) => (cur === cat ? "all" : cat))}
                        className={`rounded-full border px-3 py-1 font-medium transition ${
                          categoryFilter === cat
                            ? "border-ember-500/45 bg-ember-500/12 text-ember-300"
                            : "border-ink-800 bg-ink-900 text-ink-400 hover:border-ink-700 hover:text-ink-200"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Spacious 2-column Store cards grid */}
            {filtered.length === 0 ? (
              <div className="grid place-items-center rounded-2xl border border-dashed border-ink-800 py-16 text-center">
                <div className="space-y-2">
                  <Package className="mx-auto size-8 text-ink-500" />
                  <p className="text-[13px] text-ink-400">{t(lang, "catalogEmptyFilter")}</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 @min-[760px]:grid-cols-2">
                {filtered.map(({ entry, match }) => {
                  const iconUri = entry.iconUrl ? media[entry.iconUrl.trim()] : null;
                  const galleryUrls = collectGalleryUrls(entry);
                  const coverUrl = galleryUrls[0] ?? null;
                  const coverEntry = coverUrl ? media[coverUrl] : undefined;
                  const coverUri = typeof coverEntry === "string" ? coverEntry : null;
                  const hasCoverSlot = Boolean(coverUrl) && coverEntry !== null;
                  const progress = downloads[entry.id];
                  const isBusy = Boolean(progress && progress.phase !== "done");
                  const isExpanded = Boolean(expandedIds[entry.id]);
                  const hasSha = /^[a-f0-9]{64}$/i.test(entry.sha256.trim());
                  const verLabel = formatVersion(entry.version);
                  const missingReqs = entry.requirements.filter(
                    (r) => !installedNames.has(fixModName(r))
                  );

                  const isDeterminate =
                    progress?.phase === "downloading" &&
                    typeof progress.totalBytes === "number" &&
                    progress.totalBytes > 0;
                  const pct =
                    isDeterminate && progress?.totalBytes
                      ? Math.min(100, Math.round((progress.downloadedBytes / progress.totalBytes) * 100))
                      : null;

                  return (
                    <article
                      key={entry.id}
                      className={`group/card flex flex-col overflow-hidden rounded-2xl border bg-ink-900 shadow-[0_8px_28px_rgb(0_0_0/0.28)] transition duration-200 ${
                        match.status === "update"
                          ? "border-ember-500/45 shadow-[0_8px_32px_rgb(240_164_58/0.09)]"
                          : "border-ink-800 hover:border-ink-700"
                      }`}
                    >
                      {/* Optional clickable wide 16:9 cover screenshot */}
                      {hasCoverSlot && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({ title: entry.name, urls: galleryUrls, index: 0 })
                          }
                          aria-label={`${t(lang, "catalogOpenPreview")}: ${entry.name}`}
                          className="group/cover relative block aspect-[16/9] w-full overflow-hidden border-b border-ink-800 bg-ink-950 text-left focus-visible:outline-offset-[-2px]"
                        >
                          {coverUri ? (
                            <img
                              src={coverUri}
                              alt={entry.name}
                              onError={() =>
                                coverUrl && setMedia((prev) => ({ ...prev, [coverUrl]: null }))
                              }
                              className="size-full object-cover transition-transform duration-300 group-hover/cover:scale-[1.02]"
                            />
                          ) : (
                            <div className="grid size-full place-items-center bg-gradient-to-br from-ink-900 to-ink-950">
                              <Loader2 className="size-5 animate-spin text-ink-600" />
                            </div>
                          )}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-lg border border-ink-700/80 bg-ink-950/75 text-ink-200 opacity-0 backdrop-blur-xs transition-opacity group-hover/cover:opacity-100 group-focus-visible/cover:opacity-100"
                          >
                            <Maximize2 className="size-3.5" />
                          </span>
                          {galleryUrls.length > 1 && (
                            <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg border border-ink-700/80 bg-ink-950/82 px-2 py-1 text-[11px] font-semibold text-ink-100 tabular-nums backdrop-blur-xs">
                              <Images className="size-3.5 text-ember-400" />
                              {galleryUrls.length} {t(lang, "catalogPhotos")}
                            </span>
                          )}
                        </button>
                      )}

                      {/* Store card header (compact when 16:9 cover is hero; large 80px + ambient glow otherwise) */}
                      <header
                        className={`relative flex items-center gap-3.5 overflow-hidden px-5 ${
                          hasCoverSlot ? "pt-4 pb-3" : "gap-4 pt-5 pb-4"
                        }`}
                      >
                        {iconUri && !hasCoverSlot && (
                          <>
                            <img
                              src={iconUri}
                              alt=""
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 size-full scale-150 object-cover opacity-35 blur-2xl saturate-150"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink-950/30 via-ink-900/72 to-ink-900"
                            />
                          </>
                        )}

                        <div
                          className={`relative grid shrink-0 place-items-center overflow-hidden border border-ember-400/25 bg-gradient-to-br from-ink-800 to-ink-950 ${
                            hasCoverSlot
                              ? "size-12 rounded-xl shadow-[0_4px_14px_rgb(0_0_0/0.45)]"
                              : "size-20 rounded-2xl shadow-[0_10px_26px_rgb(0_0_0/0.55)]"
                          }`}
                        >
                          {iconUri ? (
                            <img
                              src={iconUri}
                              alt={hasCoverSlot ? "" : entry.name}
                              aria-hidden={hasCoverSlot ? true : undefined}
                              className="size-full object-cover transition-transform duration-200 group-hover/card:scale-[1.04]"
                            />
                          ) : (
                            <CategoryGlyph
                              category={entry.category}
                              className={hasCoverSlot ? "size-5 text-ember-400/80" : "size-7 text-ember-400/80"}
                            />
                          )}
                        </div>

                        <div className={`relative min-w-0 flex-1 ${hasCoverSlot ? "space-y-1" : "space-y-2"}`}>
                          <h2
                            className={`truncate leading-snug font-bold tracking-tight text-ink-100 ${
                              hasCoverSlot ? "text-base" : "text-[17px]"
                            }`}
                          >
                            {entry.name}
                          </h2>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.category && (
                              <span className="rounded-md border border-ink-700/75 bg-ink-950/75 px-2 py-0.5 text-[11px] font-medium text-ink-200 backdrop-blur-xs">
                                {entry.category}
                              </span>
                            )}
                            {match.status === "update" && match.primary ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-ember-500/45 bg-ember-500/18 px-2 py-0.5 font-mono text-[11px] font-semibold text-ember-200 backdrop-blur-xs">
                                {formatVersion(match.primary.version)} → {verLabel}
                              </span>
                            ) : (
                              verLabel && (
                                <span className="rounded-md bg-ink-950/70 px-2 py-0.5 font-mono text-[11px] font-medium text-ink-300 backdrop-blur-xs">
                                  {verLabel}
                                </span>
                              )
                            )}
                            {match.status === "installed" && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-moss-400/35 bg-moss-400/14 px-2 py-0.5 text-[11px] font-semibold text-moss-300 backdrop-blur-xs">
                                <CheckCircle2 className="size-3" />
                                {t(lang, "catalogInstalled")}
                              </span>
                            )}
                            {match.status === "newerLocal" && (
                              <span className="rounded-md border border-arcane-400/35 bg-arcane-400/14 px-2 py-0.5 text-[11px] font-semibold text-arcane-300 backdrop-blur-xs">
                                {t(lang, "catalogNewerLocal")}
                              </span>
                            )}
                          </div>
                        </div>
                      </header>

                      {/* Clean, spacious body (repeated author / game ver / SHA-256 live in Details) */}
                      <div className="flex flex-1 flex-col gap-3 px-5 pb-4">
                        <p
                          className={`text-[13px] leading-relaxed text-ink-300 ${
                            isExpanded ? "" : "line-clamp-3"
                          }`}
                        >
                          {entry.summary || t(lang, "noDescription")}
                        </p>

                        {(missingReqs.length > 0 || (match.forgeMatch && match.status === "notInstalled")) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {missingReqs.length > 0 && (
                              <>
                                <span className="text-ember-400">{t(lang, "catalogRequires")}:</span>
                                {missingReqs.map((req) => {
                                  const inCat = catalogNameSet.has(fixModName(req));
                                  return inCat ? (
                                    <button
                                      key={req}
                                      type="button"
                                      onClick={() => {
                                        setStatusFilter("all");
                                        setCategoryFilter("all");
                                        setQuery(req);
                                      }}
                                      className="rounded-md border border-ember-500/35 bg-ember-500/10 px-2 py-0.5 font-medium text-ember-300 transition hover:bg-ember-500/20"
                                    >
                                      {req}
                                    </button>
                                  ) : (
                                    <span
                                      key={req}
                                      className="rounded-md border border-ink-700 bg-ink-850 px-2 py-0.5 text-ink-300"
                                    >
                                      {req}
                                    </span>
                                  );
                                })}
                              </>
                            )}
                            {match.forgeMatch && match.status === "notInstalled" && (
                              <span className="rounded-md border border-arcane-400/30 bg-arcane-400/10 px-2 py-0.5 text-arcane-300">
                                {t(lang, "catalogAlsoInForge")}
                              </span>
                            )}
                          </div>
                        )}

                        {isBusy && progress && (
                          <div className="space-y-1.5 pt-1" role="status" aria-live="polite">
                            <div className="flex items-center justify-between gap-2 text-xs text-ink-200">
                              <span className="truncate font-medium">
                                {progress.phase === "verifying"
                                  ? t(lang, "catalogVerifying")
                                  : progress.phase === "installing"
                                    ? t(lang, "catalogInstalling")
                                    : t(lang, "catalogDownloading")}
                              </span>
                              <span className="shrink-0 tabular-nums font-mono text-[11px] text-ink-400">
                                {pct !== null
                                  ? `${formatBytes(progress.downloadedBytes)} / ${formatBytes(progress.totalBytes!)} (${pct}%)`
                                  : progress.downloadedBytes > 0
                                    ? formatBytes(progress.downloadedBytes)
                                    : ""}
                              </span>
                            </div>
                            <progress
                              className="we-progress"
                              data-tone={progress.phase === "verifying" ? "arcane" : undefined}
                              aria-label={`${entry.name} ${progress.phase}`}
                              max={isDeterminate ? progress.totalBytes! : undefined}
                              value={isDeterminate ? progress.downloadedBytes : undefined}
                            />
                          </div>
                        )}

                        {/* Expandable Details panel */}
                        {isExpanded && (
                          <div className="mt-auto space-y-3 rounded-xl border border-ink-800/90 bg-ink-950/70 p-3.5 text-xs">
                            {entry.changelog.trim() && (
                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold text-ink-200">
                                  {t(lang, "catalogChangelog")}
                                </div>
                                <p className="leading-relaxed text-ink-300">{entry.changelog}</p>
                              </div>
                            )}

                            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                              {entry.author && (
                                <div>
                                  <dt className="text-ink-500">{t(lang, "author")}</dt>
                                  <dd className="text-ink-200">{entry.author}</dd>
                                </div>
                              )}
                              {entry.gameVersion && (
                                <div>
                                  <dt className="text-ink-500">{t(lang, "catalogGameVer")}</dt>
                                  <dd className="font-mono text-ink-200">HoN {entry.gameVersion}</dd>
                                </div>
                              )}
                              {entry.updatedAt && (
                                <div>
                                  <dt className="text-ink-500">{t(lang, "catalogUpdatedLabel")}</dt>
                                  <dd className="text-ink-200">{formatShortDate(entry.updatedAt, lang)}</dd>
                                </div>
                              )}
                              <div>
                                <dt className="text-ink-500">{t(lang, "catalogIntegrity")}</dt>
                                <dd
                                  className={`inline-flex items-center gap-1 ${
                                    hasSha ? "text-moss-300" : "text-ink-400"
                                  }`}
                                >
                                  <ShieldCheck className="size-3 shrink-0" />
                                  <span>
                                    {hasSha ? t(lang, "catalogVerifiedSha") : t(lang, "catalogUnverified")}
                                  </span>
                                </dd>
                              </div>
                              <div className="col-span-2">
                                <dt className="text-ink-500">{t(lang, "catalogFile")}</dt>
                                <dd className="selectable truncate font-mono text-[10px] text-ink-300">
                                  {entry.fileName}
                                  {hasSha ? ` · sha256:${entry.sha256.slice(0, 16)}…` : ""}
                                </dd>
                              </div>
                            </dl>

                            {entry.webUrl && (
                              <button
                                type="button"
                                onClick={() => openExternalUrl(entry.webUrl!)}
                                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ember-400 hover:text-ember-300"
                              >
                                <ExternalLink className="size-3" />
                                {t(lang, "website")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Clean action footer */}
                      <footer className="mt-auto flex items-center justify-between gap-3 border-t border-ink-800/75 bg-ink-925/55 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-2 text-xs text-ink-400">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpanded(entry.id)}
                            className="inline-flex items-center gap-1 rounded-md py-1 pr-1.5 pl-0.5 text-xs font-medium text-ink-300 transition hover:text-ink-100"
                          >
                            <ChevronDown
                              className={`size-3.5 transition-transform duration-150 ${
                                isExpanded ? "rotate-180 text-ember-400" : "text-ink-400"
                              }`}
                            />
                            <span>{t(lang, "catalogDetails")}</span>
                          </button>
                          {entry.sizeBytes > 0 && (
                            <span className="tabular-nums text-[11px] text-ink-500">
                              · {formatBytes(entry.sizeBytes)}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {match.status === "installed" || match.status === "newerLocal" ? (
                            <>
                              {match.primary && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInstalled(match.primary!.key)}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-850 px-3.5 text-xs font-semibold text-ink-200 transition hover:border-ink-600 hover:bg-ink-800 hover:text-ink-100"
                                >
                                  {t(lang, "catalogShowInLibrary")}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!snap.gameDirValid || isBusy}
                                onClick={() => onDownload(entry, match)}
                                title={t(lang, "catalogReinstall")}
                                aria-label={`${t(lang, "catalogReinstall")} ${entry.name}`}
                                className="grid size-9 place-items-center rounded-xl border border-ink-800 bg-ink-900 text-ink-400 transition hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
                              >
                                {isBusy ? (
                                  <Loader2 className="size-3.5 animate-spin text-ember-400" />
                                ) : (
                                  <RotateCcw className="size-3.5" />
                                )}
                              </button>
                            </>
                          ) : match.status === "update" ? (
                            <button
                              type="button"
                              disabled={!snap.gameDirValid || isBusy}
                              onClick={() => onDownload(entry, match)}
                              className="ember-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-bold"
                            >
                              {isBusy ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <ArrowUpCircle className="size-4" />
                              )}
                              {t(lang, "catalogUpdate")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!snap.gameDirValid || isBusy}
                              onClick={() => onDownload(entry, match)}
                              className="ember-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-bold"
                            >
                              {isBusy ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <Download className="size-4" />
                              )}
                              {t(lang, "catalogInstall")}
                            </button>
                          )}
                        </div>
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}

            <p className="text-center text-[11px] text-ink-500">{t(lang, "catalogFooterNote")}</p>
          </div>
        ) : null}
      </main>

      {/* Native modal <dialog> Preview Gallery Lightbox */}
      <dialog
        ref={lightboxRef}
        onCancel={(e) => {
          e.preventDefault();
          setLightbox(null);
        }}
        onClick={(e) => {
          if (e.target === lightboxRef.current) setLightbox(null);
        }}
        aria-label={lightbox ? `${lightbox.title} previews` : "Preview gallery"}
        className="we-dialog w-[min(92vw,1080px)]"
      >
        {lightbox && (() => {
          const activeUrl = lightbox.urls[lightbox.index];
          const activeUri = activeUrl ? media[activeUrl] : null;
          const caption = activeUrl ? captionFromUrl(activeUrl) : "";
          const multi = lightbox.urls.length > 1;
          return (
            <div className="flex max-h-[88dvh] flex-col">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ink-800 bg-ink-925 px-4 py-3">
                <div className="flex min-w-0 items-baseline gap-2.5">
                  <span className="truncate text-sm font-bold text-ink-100">{lightbox.title}</span>
                  {caption && <span className="truncate text-xs text-ink-400">· {caption}</span>}
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {multi && (
                    <span className="tabular-nums rounded-md bg-ink-800 px-2 py-0.5 font-mono text-[11px] text-ink-300">
                      {lightbox.index + 1} / {lightbox.urls.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLightbox(null)}
                    aria-label={t(lang, "close")}
                    className="grid size-8 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-ink-300 transition hover:border-ink-700 hover:bg-ink-800 hover:text-ink-100"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <div className="relative grid min-h-[280px] flex-1 place-items-center overflow-hidden bg-ink-950 p-3">
                {activeUri ? (
                  <img
                    src={activeUri}
                    alt={`${lightbox.title}${caption ? ` — ${caption}` : ""}`}
                    className="max-h-[68dvh] max-w-full rounded-lg object-contain shadow-2xl"
                  />
                ) : (
                  <Loader2 className="size-7 animate-spin text-ember-400" />
                )}

                {multi && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((cur) =>
                          cur ? { ...cur, index: (cur.index - 1 + cur.urls.length) % cur.urls.length } : null
                        )
                      }
                      aria-label={t(lang, "catalogPrevPhoto")}
                      className="absolute top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-ink-700/80 bg-ink-950/80 text-ink-100 backdrop-blur-xs transition hover:border-ember-400/60 hover:bg-ink-900"
                    >
                      <ChevronLeft className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((cur) =>
                          cur ? { ...cur, index: (cur.index + 1) % cur.urls.length } : null
                        )
                      }
                      aria-label={t(lang, "catalogNextPhoto")}
                      className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-ink-700/80 bg-ink-950/80 text-ink-100 backdrop-blur-xs transition hover:border-ember-400/60 hover:bg-ink-900"
                    >
                      <ChevronRight className="size-5" />
                    </button>
                  </>
                )}
              </div>

              {multi && (
                <div className="scroller flex shrink-0 items-center justify-center gap-2 overflow-x-auto border-t border-ink-800 bg-ink-925 px-4 py-2.5">
                  {lightbox.urls.map((u, idx) => {
                    const uri = media[u];
                    const active = idx === lightbox.index;
                    const cap = captionFromUrl(u);
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setLightbox((cur) => (cur ? { ...cur, index: idx } : null))}
                        title={cap}
                        aria-label={cap || `Image ${idx + 1}`}
                        aria-current={active ? "true" : undefined}
                        className={`relative aspect-[16/9] h-14 shrink-0 overflow-hidden rounded-lg border-2 bg-ink-950 transition ${
                          active
                            ? "border-ember-400 shadow-[0_0_12px_rgb(240_164_58/0.35)]"
                            : "border-transparent opacity-60 hover:border-ink-600 hover:opacity-100"
                        }`}
                      >
                        {uri ? (
                          <img src={uri} alt="" className="size-full object-cover" />
                        ) : (
                          <span className="grid size-full place-items-center font-mono text-[10px] text-ink-500">
                            {idx + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </dialog>
    </div>
  );
}

function collectGalleryUrls(entry: CatalogModEntry): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (u?: string | null) => {
    const t = u?.trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  };
  push(entry.thumbnailUrl);
  for (const p of entry.previews ?? []) push(p);
  return out;
}
