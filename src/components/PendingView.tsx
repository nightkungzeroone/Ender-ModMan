import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { useMemo } from "react";
import { formatBytes, plural, t } from "../i18n";
import type { Lang, ModEntry, WorkspaceSnapshot } from "../types";
import { formatVersion } from "./ModCard";
import { WorkspaceHeader } from "./WorkspaceHeader";

interface PendingViewProps {
  snap: WorkspaceSnapshot;
  busy: boolean;
  onRevertMod: (mod: ModEntry) => void;
  onDiscardAll: () => void;
  onApply: () => void;
  onBrowseAll: () => void;
  onOpenIssues: () => void;
  onInspectMod: (mod: ModEntry) => void;
}

function sourceLabel(mod: ModEntry, lang: Lang): string {
  if (mod.source === "honmod") return t(lang, "navHonmod");
  if (mod.source === "forgeHonmod") return t(lang, "navForgeHonmod");
  if (mod.forgeFolder === "~mods") return `Forge · ${t(lang, "navForgeAvatars")}`;
  if (mod.forgeFolder === "KONGOR") return `Forge · ${t(lang, "navForgeKongor")}`;
  return `Forge · ${t(lang, "navForgeSettings")}`;
}

export function PendingView({
  snap,
  busy,
  onRevertMod,
  onDiscardAll,
  onApply,
  onBrowseAll,
  onOpenIssues,
  onInspectMod,
}: PendingViewProps) {
  const lang = snap.config.language;
  const locked = busy || snap.process.gameRunning;

  const groups = useMemo(() => {
    const sortByName = (a: ModEntry, b: ModEntry) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    const toEnable = snap.mods.filter((m) => m.pending === "enable").sort(sortByName);
    const toUpdate = snap.mods.filter((m) => m.pending === "update").sort(sortByName);
    const toDisable = snap.mods.filter((m) => m.pending === "disable").sort(sortByName);
    return { toEnable, toUpdate, toDisable };
  }, [snap.mods]);

  const total = snap.validation.totalPending;
  const needsRebuild =
    total === 0 && (snap.validation.honmodNeedsApply || snap.validation.forgeNeedsApply);
  const blocking = snap.validation.blockingErrors;

  const badge =
    total > 0 ? (
      <span className="tabular-nums rounded-full border border-ember-500/35 bg-ember-500/15 px-2 py-0.5 text-[11px] font-semibold text-ember-300">
        {plural(lang, total, "change", "changes", t("th", "pendingChangesUnit"))}
      </span>
    ) : needsRebuild ? (
      <span className="rounded-full border border-ember-500/35 bg-ember-500/12 px-2 py-0.5 text-[11px] font-semibold text-ember-300">
        {t(lang, "pendingRebuildTitle")}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full border border-moss-400/30 bg-moss-400/10 px-2 py-0.5 text-[11px] font-semibold text-moss-300">
        <CheckCircle2 className="size-3" />
        {t(lang, "upToDate")}
      </span>
    );

  const sectionDefs = [
    {
      id: "enable" as const,
      title: t(lang, "pendingGroupEnable"),
      items: groups.toEnable,
      tone: "moss" as const,
      icon: <Plus className="size-3.5" />,
      sign: "+",
    },
    {
      id: "update" as const,
      title: t(lang, "pendingGroupUpdate"),
      items: groups.toUpdate,
      tone: "ember" as const,
      icon: <RefreshCw className="size-3.5" />,
      sign: "↻",
    },
    {
      id: "disable" as const,
      title: t(lang, "pendingGroupDisable"),
      items: groups.toDisable,
      tone: "blood" as const,
      icon: <Minus className="size-3.5" />,
      sign: "−",
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkspaceHeader
        icon={<Clock className="size-4.5" />}
        title={t(lang, "navPending")}
        badge={badge}
        subtitle={t(lang, "pendingSub")}
        actions={
          total > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={onDiscardAll}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs font-medium text-ink-300 transition hover:border-ink-700 hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
            >
              <RotateCcw className="size-3.5" />
              {t(lang, "discard")}
            </button>
          ) : undefined
        }
      />

      <main className="scroller flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl space-y-5 pb-6">
          {total === 0 ? (
            needsRebuild ? (
              <div className="space-y-4 rounded-2xl border border-ember-500/35 bg-ink-900/90 p-8 text-center">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-ember-500/35 bg-ember-500/12 text-ember-400">
                  <RefreshCw className="size-5" />
                </div>
                <div className="mx-auto max-w-md space-y-1.5">
                  <h2 className="text-base font-bold text-ink-100">{t(lang, "pendingRebuildTitle")}</h2>
                  <p className="text-xs leading-relaxed text-ink-400">
                    {t(
                      lang,
                      snap.config.enableForgeIntegration
                        ? "pendingRebuildDesc"
                        : "pendingRebuildDescHonmod"
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={locked || blocking > 0}
                  onClick={onApply}
                  className="ember-btn inline-flex h-9.5 items-center gap-2 rounded-xl px-5 text-xs font-bold"
                >
                  <RefreshCw className="size-3.5" />
                  {t(lang, "apply")}
                </button>
              </div>
            ) : (
              <div className="space-y-4 rounded-2xl border border-ink-800 bg-ink-900/75 p-10 text-center">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-moss-400/25 bg-moss-400/10 text-moss-400">
                  <CheckCircle2 className="size-6" />
                </div>
                <div className="mx-auto max-w-md space-y-1.5">
                  <h2 className="text-base font-bold text-ink-100">{t(lang, "pendingEmptyTitle")}</h2>
                  <p className="text-xs leading-relaxed text-ink-400">{t(lang, "pendingEmptyDesc")}</p>
                </div>
                <button
                  type="button"
                  onClick={onBrowseAll}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-850 px-4 text-xs font-semibold text-ink-200 transition hover:border-ink-600 hover:bg-ink-800 hover:text-ink-100"
                >
                  <Layers className="size-3.5 text-ember-400" />
                  {t(lang, "pendingBrowseMods")}
                </button>
              </div>
            )
          ) : (
            <>
              {/* 3-stat summary strip */}
              <div className="grid grid-cols-3 gap-3">
                <StatCard
                  label={t(lang, "pendingGroupEnable")}
                  value={groups.toEnable.length}
                  prefix="+"
                  tone={groups.toEnable.length > 0 ? "moss" : "muted"}
                />
                <StatCard
                  label={t(lang, "pendingGroupUpdate")}
                  value={groups.toUpdate.length}
                  prefix="↻"
                  tone={groups.toUpdate.length > 0 ? "ember" : "muted"}
                />
                <StatCard
                  label={t(lang, "pendingGroupDisable")}
                  value={groups.toDisable.length}
                  prefix="−"
                  tone={groups.toDisable.length > 0 ? "blood" : "muted"}
                />
              </div>

              {blocking > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blood-500/40 bg-blood-500/10 px-4 py-3 text-xs text-blood-300">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4 shrink-0 text-blood-400" />
                    <span>
                      {plural(
                        lang,
                        blocking,
                        "blocking issue must be fixed before Apply.",
                        "blocking issues must be fixed before Apply.",
                        t("th", "pendingBlockingWarn")
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenIssues}
                    className="inline-flex items-center gap-1 rounded-lg border border-blood-500/45 bg-blood-500/18 px-3 py-1 font-semibold text-blood-200 transition hover:bg-blood-500/28"
                  >
                    {t(lang, "pendingFixIssues")}
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              )}

              {/* Grouped change lists */}
              {sectionDefs.map((sec) => {
                const pillCls =
                  sec.tone === "moss"
                    ? "bg-moss-400/14 text-moss-300"
                    : sec.tone === "ember"
                      ? "bg-ember-500/16 text-ember-300"
                      : "bg-blood-500/16 text-blood-300";
                const markerCls =
                  sec.tone === "moss"
                    ? "border-moss-400/35 bg-moss-400/12 text-moss-300"
                    : sec.tone === "ember"
                      ? "border-ember-500/35 bg-ember-500/14 text-ember-300"
                      : "border-blood-500/35 bg-blood-500/14 text-blood-300";

                return (
                  <section key={sec.id} className="space-y-2">
                    <div className="flex items-center gap-2 px-1">
                      <span
                        className={`inline-flex size-5 items-center justify-center rounded-md border ${markerCls}`}
                      >
                        {sec.icon}
                      </span>
                      <h2 className="text-[13px] font-semibold text-ink-100">{sec.title}</h2>
                      <span className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${pillCls}`}>
                        {sec.items.length}
                      </span>
                    </div>

                    <div className="divide-y divide-ink-800/80 overflow-hidden rounded-2xl border border-ink-800 bg-ink-900/90">
                      {sec.items.map((mod) => {
                        const ver = formatVersion(mod.version);
                        const canUndo = mod.pending === "enable" || mod.pending === "disable";
                        return (
                          <div
                            key={mod.key}
                            className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-ink-850/60"
                          >
                            <button
                              type="button"
                              onClick={() => onInspectMod(mod)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold text-ink-100">
                                  {mod.name}
                                </span>
                                {ver && (
                                  <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-ink-300">
                                    {ver}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-400">
                                <span>{sourceLabel(mod, lang)}</span>
                                {mod.sizeBytes > 0 && (
                                  <span className="tabular-nums text-ink-500">
                                    · {formatBytes(mod.sizeBytes)}
                                  </span>
                                )}
                                {mod.pending === "update" && (
                                  <span className="text-ember-300/90">
                                    · {t(lang, "pendingModifiedHint")}
                                  </span>
                                )}
                              </div>
                            </button>

                            {canUndo && (
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => onRevertMod(mod)}
                                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-ink-800 bg-ink-950/60 px-2.5 text-xs font-medium text-ink-300 transition hover:border-ink-700 hover:bg-ink-800 hover:text-ink-100 disabled:opacity-40"
                              >
                                <Undo2 className="size-3.5" />
                                {t(lang, "pendingUndo")}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              <p className="pt-1 text-center text-[11px] text-ink-500">
                {t(lang, "pendingFooterNote")}
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function StatCard({
  label,
  value,
  prefix,
  tone,
}: {
  label: string;
  value: number;
  prefix: string;
  tone: "moss" | "ember" | "blood" | "muted";
}) {
  const valCls =
    tone === "moss"
      ? "text-moss-300"
      : tone === "ember"
        ? "text-ember-300"
        : tone === "blood"
          ? "text-blood-300"
          : "text-ink-500";
  const borderCls =
    tone === "moss"
      ? "border-moss-400/25"
      : tone === "ember"
        ? "border-ember-500/25"
        : tone === "blood"
          ? "border-blood-500/25"
          : "border-ink-800";

  return (
    <div className={`rounded-xl border bg-ink-900/85 px-4 py-3 ${borderCls}`}>
      <div className="text-[11px] font-medium text-ink-400">{label}</div>
      <div className={`mt-1 tabular-nums text-xl font-bold leading-none ${valCls}`}>
        {value > 0 ? `${prefix}${value}` : "0"}
      </div>
    </div>
  );
}
