import {
  AlertCircle,
  Check,
  Play,
  Power,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { formatBytes, t } from "../i18n";
import type { WorkspaceSnapshot } from "../types";

interface ActionBarProps {
  snap: WorkspaceSnapshot;
  busy: boolean;
  onApply: () => void;
  onApplyAndPlay: () => void;
  onUnapply: () => void;
  onDiscard: () => void;
  onCloseLauncher: () => void;
  onCloseGame: () => void;
  onOpenIssues: () => void;
}

export function ActionBar({
  snap,
  busy,
  onApply,
  onApplyAndPlay,
  onUnapply,
  onDiscard,
  onCloseLauncher,
  onCloseGame,
  onOpenIssues,
}: ActionBarProps) {
  const lang = snap.config.language;
  const { validation, process } = snap;
  const hasPending =
    validation.totalPending > 0 ||
    validation.honmodNeedsApply ||
    validation.forgeNeedsApply;
  const blocked = validation.blockingErrors > 0;
  const locked = process.gameRunning || busy || !snap.gameDirValid;
  const anyApplied =
    snap.resourcesJzExists || snap.mods.some((m) => m.applied);

  return (
    <footer className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-t border-ink-800 bg-ink-925 px-5">
      {/* Left status cluster — calm, borderless, easy to glance at */}
      <div className="flex min-w-0 items-center gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`size-2 shrink-0 rounded-full ${
              !snap.gameDirValid
                ? "bg-blood-500"
                : process.gameRunning
                  ? "animate-pulse bg-moss-400"
                  : snap.resourcesJzExists
                    ? "bg-ember-400"
                    : "bg-ink-500"
            }`}
          />
          <span className="font-mono text-xs font-semibold text-ink-200">
            {snap.gameVersion ? `v${snap.gameVersion}` : "HoNR"}
          </span>
          <span className="text-ink-600">·</span>
          <span className="tabular-nums text-xs text-ink-400">
            {snap.resourcesJzExists
              ? formatBytes(snap.resourcesJzSize)
              : t(lang, "notApplied")}
          </span>
        </div>

        {/* Process chip */}
        {process.gameRunning && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-moss-400/12 px-2.5 py-1 text-[11px] font-semibold text-moss-400">
            {t(lang, "gameRunning")}
          </span>
        )}
        {!process.gameRunning && process.launcherRunning && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              process.plainLauncherOpen
                ? "bg-ember-500/14 text-ember-300"
                : "bg-ink-850 text-ink-300"
            }`}
          >
            {process.plainLauncherOpen
              ? t(lang, "launcherPlain")
              : t(lang, "launcherOpen")}
          </span>
        )}

        {/* Blocking errors, pending chip, rebuild needed, or up-to-date */}
        {blocked ? (
          <button
            type="button"
            onClick={onOpenIssues}
            className="inline-flex items-center gap-1.5 rounded-full border border-blood-500/45 bg-blood-500/15 px-3 py-1 text-xs font-semibold text-blood-300 transition hover:bg-blood-500/22"
          >
            <AlertCircle className="size-3.5 text-blood-400" />
            <span>
              {t(lang, "resolveIssuesFirst")} ({validation.blockingErrors})
            </span>
          </button>
        ) : validation.totalPending > 0 ? (
          <div className="flex items-center gap-2.5 rounded-full border border-ember-500/30 bg-ember-500/12 px-3 py-1 text-xs">
            <span className="tabular-nums flex items-center gap-1.5 font-semibold">
              {validation.pendingEnable > 0 && (
                <span className="text-moss-400">+{validation.pendingEnable}</span>
              )}
              {validation.pendingDisable > 0 && (
                <span className="text-blood-400">-{validation.pendingDisable}</span>
              )}
              {validation.pendingUpdate > 0 && (
                <span className="text-ember-300">↻{validation.pendingUpdate}</span>
              )}
            </span>
            <span className="h-3 w-px bg-ember-500/25" />
            <button
              type="button"
              onClick={onDiscard}
              disabled={busy}
              className="inline-flex items-center gap-1 text-ink-200 underline-offset-2 hover:text-ink-100 hover:underline disabled:opacity-40"
            >
              <RotateCcw className="size-3" />
              {t(lang, "discard")}
            </button>
          </div>
        ) : hasPending ? (
          <span className="truncate rounded-full bg-ember-500/12 px-3 py-1 text-xs font-medium text-ember-300">
            {t(lang, "rebuildNeeded")}
          </span>
        ) : snap.gameDirValid && anyApplied ? (
          <span className="hidden text-xs text-ink-400 md:inline">
            {t(lang, "upToDate")}
          </span>
        ) : null}
      </div>

      {/* Right button cluster */}
      <div className="flex shrink-0 items-center gap-2">
        {!process.gameRunning && process.launcherRunning && (
          <button
            type="button"
            onClick={onCloseLauncher}
            disabled={busy}
            className="inline-flex h-9.5 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-ink-300 transition hover:bg-ink-850 hover:text-ink-100 disabled:opacity-40"
          >
            <Power className="size-3.5" />
            <span>{t(lang, "closeLauncher")}</span>
          </button>
        )}

        {process.gameRunning && (
          <button
            type="button"
            onClick={onCloseGame}
            disabled={busy}
            className="inline-flex h-9.5 items-center gap-1.5 rounded-lg border border-blood-500/45 bg-blood-500/15 px-3 text-xs font-semibold text-blood-300 transition hover:bg-blood-500/22 disabled:opacity-40"
          >
            <Power className="size-3.5" />
            <span>{t(lang, "closeGame")}</span>
          </button>
        )}

        {anyApplied && (
          <button
            type="button"
            onClick={onUnapply}
            disabled={locked}
            title="Ctrl+Shift+S"
            className="inline-flex h-9.5 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-ink-400 transition hover:bg-ink-850 hover:text-blood-400 disabled:opacity-40"
          >
            <Trash2 className="size-3.5" />
            <span>{t(lang, "unapply")}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onApply}
          disabled={locked || blocked || !hasPending}
          title="Ctrl+S"
          className={`inline-flex h-9.5 items-center gap-1.5 rounded-lg border px-4 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
            hasPending && !blocked
              ? "border-ember-500/70 bg-ember-500/18 text-ember-200 hover:bg-ember-500/28"
              : "border-ink-800 bg-ink-900 text-ink-400"
          }`}
        >
          <Check className="size-4" />
          <span>
            {t(lang, "apply")}
            {validation.totalPending > 0 && !blocked ? ` (${validation.totalPending})` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={onApplyAndPlay}
          disabled={locked || (hasPending && blocked)}
          title="Ctrl+Alt+S"
          className="ember-btn inline-flex h-9.5 items-center gap-1.5 rounded-lg px-4.5 text-[13px] font-bold transition"
        >
          <Play className="size-3.5 fill-current" />
          <span>{hasPending ? t(lang, "applyAndPlay") : t(lang, "play")}</span>
        </button>
      </div>
    </footer>
  );
}
