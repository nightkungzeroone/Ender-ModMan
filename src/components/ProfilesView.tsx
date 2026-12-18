import {
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  Play,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatShortDate } from "../catalogUtils";
import { plural, t } from "../i18n";
import { computeProfileDiff, modInScope } from "../profileUtils";
import type { ModProfile, ProfileScope, WorkspaceSnapshot } from "../types";
import { WorkspaceHeader } from "./WorkspaceHeader";

interface ProfilesViewProps {
  snap: WorkspaceSnapshot;
  busy: boolean;
  gameRunning: boolean;
  onSave: (name: string, scope: ProfileScope) => void;
  onLoad: (id: string, applyNow: boolean) => void;
  onUpdate: (profile: ModProfile) => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (profile: ModProfile) => void;
}

export function ProfilesView({
  snap,
  busy,
  gameRunning,
  onSave,
  onLoad,
  onUpdate,
  onRename,
  onDuplicate,
  onDelete,
}: ProfilesViewProps) {
  const lang = snap.config.language;
  const forgeEnabled = snap.config.enableForgeIntegration;
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ProfileScope>(forgeEnabled ? "all" : "honmod");
  const effectiveScope: ProfileScope = forgeEnabled ? scope : "honmod";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpenId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpenId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpenId(null);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpenId]);

  const modByKeyLower = useMemo(() => {
    const m = new Map<string, string>();
    for (const mod of snap.mods) m.set(mod.key.toLowerCase(), mod.name);
    return m;
  }, [snap.mods]);

  const enabledInScopeCount = useMemo(
    () => snap.mods.filter((m) => m.enabled && modInScope(m.source, effectiveScope)).length,
    [snap.mods, effectiveScope]
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, effectiveScope);
    setName("");
  };

  const scopeHint = !forgeEnabled
    ? t(lang, "scopeHintHonmodOnly")
    : scope === "honmod"
      ? t(lang, "scopeHintHonmod")
      : scope === "forge"
        ? t(lang, "scopeHintForge")
        : t(lang, "scopeHintAll");

  const visibleProfiles = forgeEnabled
    ? snap.config.profiles
    : snap.config.profiles.filter((p) => (p.scope || "all") !== "forge");
  const count = visibleProfiles.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkspaceHeader
        icon={<Bookmark className="size-4.5" />}
        title={t(lang, "profilesTitle")}
        badge={
          <span className="tabular-nums rounded-full bg-ink-800 px-2 py-0.5 text-[11px] font-semibold text-ink-300">
            {plural(lang, count, "set", "sets", t("th", "setsUnit"))}
          </span>
        }
        subtitle={t(lang, "profilesSub")}
      />

      <main className="scroller flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl space-y-6 pb-8">
          {/* Save current setup card */}
          <form
            onSubmit={submit}
            className="space-y-3 rounded-2xl border border-ink-800 bg-ink-900/90 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="new-set-name" className="text-[13px] font-semibold text-ink-100">
                {t(lang, "saveCurrentHeading")}
              </label>
              {forgeEnabled && (
                <div
                  role="group"
                  aria-label="Set scope"
                  className="inline-flex rounded-lg border border-ink-800 bg-ink-950 p-0.5 text-[11px] font-medium"
                >
                  {(
                    [
                      ["all", "scopeAll"],
                      ["honmod", "scopeHonmod"],
                      ["forge", "scopeForge"],
                    ] as const
                  ).map(([val, key]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setScope(val)}
                      aria-pressed={scope === val}
                      className={`rounded-md px-2.5 py-1 transition ${
                        scope === val
                          ? "bg-ink-800 text-ember-300"
                          : "text-ink-400 hover:text-ink-200"
                      }`}
                    >
                      {t(lang, key)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                id="new-set-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t(lang, "profilePlaceholder")}
                className="h-10 min-w-[220px] flex-1 rounded-xl border border-ink-800 bg-ink-950 px-3.5 text-[13px] text-ink-100 placeholder:text-ink-500 transition hover:border-ink-700 focus:border-ember-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !name.trim() || !snap.gameDirValid}
                className="ember-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
              >
                <BookmarkPlus className="size-4" />
                <span>
                  {t(lang, "saveProfile")} ({enabledInScopeCount})
                </span>
              </button>
            </div>

            <p className="text-[11px] text-ink-400">{scopeHint}</p>
          </form>

          {/* Saved sets list */}
          <div className="space-y-3">
            {count === 0 ? (
              <div className="rounded-2xl border border-dashed border-ink-800 p-12 text-center text-[13px] text-ink-400">
                {t(lang, "noProfiles")}
              </div>
            ) : (
              visibleProfiles.map((p) => {
                const pScope: ProfileScope = p.scope || "all";
                const diff = computeProfileDiff(p, snap.mods);
                const isSelected = snap.config.activeProfileId === p.id;
                const isExact = diff.exact;
                const honmodN = p.enabledKeys.filter((k) => k.startsWith("honmod:")).length;
                const forgeN = p.enabledKeys.length - honmodN;
                const isEditing = editingId === p.id;
                const isMenuOpen = menuOpenId === p.id;
                const stamp = p.updatedAt || p.createdAt;
                const delta = diff.added + diff.removed;

                const scopeLabel =
                  pScope === "honmod"
                    ? t(lang, "scopeHonmod")
                    : pScope === "forge"
                      ? t(lang, "scopeForge")
                      : t(lang, "scopeAll");

                return (
                  <article
                    key={p.id}
                    className={`rounded-2xl border bg-ink-900/95 p-4 transition ${
                      isSelected || isExact
                        ? "border-ember-500/45"
                        : "border-ink-800 hover:border-ink-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (editDraft.trim()) {
                                onRename(p.id, editDraft.trim());
                              }
                              setEditingId(null);
                            }}
                            className="flex max-w-sm items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              autoFocus
                              className="h-8.5 flex-1 rounded-lg border border-ember-500/60 bg-ink-950 px-2.5 text-xs text-ink-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              aria-label={t(lang, "save")}
                              className="grid size-8.5 place-items-center rounded-lg bg-ember-500 text-ink-950 hover:bg-ember-400"
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label={t(lang, "cancel")}
                              className="grid size-8.5 place-items-center rounded-lg border border-ink-700 bg-ink-850 text-ink-300 hover:bg-ink-800"
                            >
                              <X className="size-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-[15px] font-bold text-ink-100">{p.name}</h2>
                            {isExact ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-moss-400/30 bg-moss-400/12 px-2 py-0.5 text-[10px] font-semibold text-moss-300">
                                <span className="size-1.5 rounded-full bg-moss-400" />
                                {t(lang, "profileActive")}
                              </span>
                            ) : isSelected ? (
                              <span className="tabular-nums rounded-full border border-ember-500/35 bg-ember-500/12 px-2 py-0.5 text-[10px] font-semibold text-ember-300">
                                {t(lang, "profileModified")} ±{delta}
                              </span>
                            ) : null}
                            {forgeEnabled && pScope !== "all" && (
                              <span className="rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-300">
                                {scopeLabel}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-400">
                          <span className="tabular-nums">
                            {forgeEnabled ? (
                              <>
                                {pScope !== "forge" && `${honmodN} .honmod`}
                                {pScope === "all" && " · "}
                                {pScope !== "honmod" && `${forgeN} Forge`}
                              </>
                            ) : (
                              `${honmodN} .honmod`
                            )}
                          </span>
                          <span className="text-ink-600">·</span>
                          <span className="text-[11px] text-ink-500">
                            {formatShortDate(stamp, lang)}
                          </span>
                          {diff.missing.length > 0 && (
                            <>
                              <span className="text-ink-600">·</span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blood-300">
                                <AlertTriangle className="size-3" />
                                {diff.missing.length} {t(lang, "missingInSet")}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 2 clear primary actions + labeled "More" overflow menu */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy || !snap.gameDirValid}
                          onClick={() => onLoad(p.id, false)}
                          className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-100 transition hover:border-ink-600 hover:bg-ink-800 disabled:opacity-40"
                        >
                          <Download className="size-3.5 text-ember-400" />
                          {t(lang, "loadProfile")}
                        </button>
                        <button
                          type="button"
                          disabled={busy || gameRunning || !snap.gameDirValid}
                          onClick={() => onLoad(p.id, true)}
                          className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ember-500/45 bg-ember-500/14 px-3 text-xs font-semibold text-ember-300 transition hover:bg-ember-500/24 disabled:opacity-40"
                        >
                          <Play className="size-3 fill-current" />
                          {t(lang, "loadAndApply")}
                        </button>

                        <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={t(lang, "moreActions")}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            onClick={() => setMenuOpenId((cur) => (cur === p.id ? null : p.id))}
                            className={`grid size-8.5 place-items-center rounded-lg border transition disabled:opacity-40 ${
                              isMenuOpen
                                ? "border-ember-500/50 bg-ink-800 text-ink-100"
                                : "border-ink-800 bg-ink-950/60 text-ink-400 hover:border-ink-700 hover:text-ink-100"
                            }`}
                          >
                            <MoreHorizontal className="size-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 z-20 mt-1.5 w-52 overflow-hidden rounded-xl border border-ink-700 bg-ink-900 py-1 text-xs shadow-2xl"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                disabled={!snap.gameDirValid}
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onUpdate(p);
                                }}
                                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-ink-200 transition hover:bg-ink-800 hover:text-ink-100 disabled:opacity-40"
                              >
                                <Save className="size-3.5 text-ember-400" />
                                {t(lang, "updateProfileMenu")}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setEditingId(p.id);
                                  setEditDraft(p.name);
                                }}
                                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-ink-200 transition hover:bg-ink-800 hover:text-ink-100"
                              >
                                <Pencil className="size-3.5 text-ink-400" />
                                {t(lang, "renameProfile")}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onDuplicate(p.id);
                                }}
                                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-ink-200 transition hover:bg-ink-800 hover:text-ink-100"
                              >
                                <Copy className="size-3.5 text-ink-400" />
                                {t(lang, "duplicateProfile")}
                              </button>
                              <div className="my-1 border-t border-ink-800" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onDelete(p);
                                }}
                                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-blood-300 transition hover:bg-blood-500/12"
                              >
                                <Trash2 className="size-3.5 text-blood-400" />
                                {t(lang, "deleteProfile")}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Expandable mod list */}
                    <details className="acc mt-3 border-t border-ink-800/70 pt-2.5">
                      <summary className="text-[11px] font-medium text-ink-400 hover:text-ink-200">
                        {t(lang, "modsInSet")} ({p.enabledKeys.length})
                      </summary>
                      {p.enabledKeys.length === 0 ? (
                        <p className="pt-2 text-[11px] text-ink-500">—</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 pt-2.5 pb-0.5">
                          {p.enabledKeys.map((k) => {
                            const resolved = modByKeyLower.get(k.toLowerCase());
                            const isMissing = !resolved;
                            const label = resolved ?? k.replace(/^(honmod:|forge:[^|]+\|)/, "");
                            return (
                              <span
                                key={k}
                                className={`rounded-md border px-2 py-0.5 text-[11px] ${
                                  isMissing
                                    ? "border-blood-500/35 bg-blood-500/10 text-blood-300 line-through"
                                    : k.startsWith("honmod:")
                                      ? "border-ink-800 bg-ink-950 text-ink-200"
                                      : "border-arcane-400/20 bg-ink-950 text-arcane-300"
                                }`}
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </details>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
