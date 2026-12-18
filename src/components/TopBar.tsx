import { ChevronDown, LayoutGrid, List, Plus, RefreshCw, Search, X } from "lucide-react";
import type { RefObject } from "react";
import { t } from "../i18n";
import type { Lang, ViewMode } from "../types";

export type StateFilter = "all" | "enabled" | "disabled";
export type SortBy = "name" | "enabled" | "size" | "source";

interface TopBarProps {
  lang: Lang;
  searchRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (q: string) => void;
  filter: StateFilter;
  onFilterChange: (f: StateFilter) => void;
  sort: SortBy;
  onSortChange: (s: SortBy) => void;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  onAddMods: () => void;
  onRefresh: () => void;
  busy: boolean;
  gameValid: boolean;
  showSourceSort?: boolean;
}

export function TopBar({
  lang,
  searchRef,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
  onAddMods,
  onRefresh,
  busy,
  gameValid,
  showSourceSort = false,
}: TopBarProps) {
  return (
    <header className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-ink-800 bg-ink-925/85 px-5 backdrop-blur-sm">
      {/* Search */}
      <div className="relative min-w-[180px] max-w-[400px] flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={t(lang, "searchPlaceholder")}
          aria-label={t(lang, "searchPlaceholder")}
          className="h-9.5 w-full rounded-lg border border-ink-800 bg-ink-900 pr-8 pl-9.5 text-[13px] text-ink-100 placeholder:text-ink-500 transition hover:border-ink-700 focus:border-ember-500/60 focus:bg-ink-950 focus:outline-none xl:pr-16"
        />
        {query ? (
          <button
            type="button"
            onClick={() => onQueryChange("")}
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

      {/* Filter pills */}
      <div
        role="group"
        aria-label="State filter"
        className="inline-flex h-9.5 items-center rounded-lg border border-ink-800 bg-ink-900 p-0.5 text-xs"
      >
        {(
          [
            ["all", "filterAll"],
            ["enabled", "filterEnabled"],
            ["disabled", "filterDisabled"],
          ] as const
        ).map(([val, key]) => (
          <button
            key={val}
            type="button"
            onClick={() => onFilterChange(val)}
            aria-pressed={filter === val}
            className={`h-full rounded-md px-3 font-medium transition ${
              filter === val
                ? "bg-ink-750 text-ink-100 shadow-xs"
                : "text-ink-400 hover:text-ink-200"
            }`}
          >
            {t(lang, key)}
          </button>
        ))}
      </div>

      {/* Sort */}
      <div className="relative shrink-0">
        <select
          value={sort}
          onChange={(e) => onSortChange(e.target.value as SortBy)}
          aria-label="Sort mods"
          className="we-select h-9.5 appearance-none rounded-lg border border-ink-800 bg-ink-900 py-0 pr-8 pl-3 text-[13px] leading-[36px] font-medium text-ink-200 transition hover:border-ink-700 focus:border-ember-500/60 focus:outline-none"
        >
          <option value="name">{t(lang, "sortName")}</option>
          <option value="enabled">{t(lang, "sortEnabled")}</option>
          <option value="size">{t(lang, "sortSize")}</option>
          {showSourceSort && <option value="source">{t(lang, "sortSource")}</option>}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink-400" />
      </div>

      <div className="flex-1" />

      {/* View toggle */}
      <div
        role="group"
        aria-label="View mode"
        className="inline-flex h-9.5 items-center rounded-lg border border-ink-800 bg-ink-900 p-0.5"
      >
        <button
          type="button"
          onClick={() => onViewModeChange("list")}
          aria-pressed={viewMode === "list"}
          title={t(lang, "listView")}
          aria-label={t(lang, "listView")}
          className={`grid size-8 place-items-center rounded-md transition ${
            viewMode === "list"
              ? "bg-ink-750 text-ember-400 shadow-xs"
              : "text-ink-400 hover:text-ink-200"
          }`}
        >
          <List className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => onViewModeChange("grid")}
          aria-pressed={viewMode === "grid"}
          title={t(lang, "gridView")}
          aria-label={t(lang, "gridView")}
          className={`grid size-8 place-items-center rounded-md transition ${
            viewMode === "grid"
              ? "bg-ink-750 text-ember-400 shadow-xs"
              : "text-ink-400 hover:text-ink-200"
          }`}
        >
          <LayoutGrid className="size-4" />
        </button>
      </div>

      {/* Add .honmod */}
      <button
        type="button"
        onClick={onAddMods}
        disabled={!gameValid || busy}
        className="inline-flex h-9.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-800 px-3.5 text-[13px] font-semibold text-ink-100 transition hover:border-ember-500/50 hover:bg-ink-750 disabled:opacity-40"
      >
        <Plus className="size-4 text-ember-400" />
        <span>{t(lang, "addMod")}</span>
      </button>

      {/* Refresh */}
      <button
        type="button"
        onClick={onRefresh}
        disabled={busy}
        title={`${t(lang, "refresh")} (F5)`}
        aria-label={t(lang, "refresh")}
        className="grid size-9.5 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-ink-300 transition hover:border-ink-700 hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
      >
        <RefreshCw className={`size-4 ${busy ? "animate-spin text-ember-400" : ""}`} />
      </button>
    </header>
  );
}
