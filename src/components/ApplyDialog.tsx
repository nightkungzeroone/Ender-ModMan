import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Play, Settings } from "lucide-react";
import { useEffect, useRef } from "react";
import { formatBytes, t } from "../i18n";
import type { ApplyProgress, ApplyResult, Lang } from "../types";

interface ApplyDialogProps {
  open: boolean;
  lang: Lang;
  running: boolean;
  progress: ApplyProgress | null;
  result: ApplyResult | null;
  onClose: () => void;
  onOpenSettings: () => void;
  onLaunch: () => void;
}

export function ApplyDialog({
  open,
  lang,
  running,
  progress,
  result,
  onClose,
  onOpenSettings,
  onLaunch,
}: ApplyDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  const rawPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;
  // Never display 100% until apply_changes has actually resolved
  const pct = running ? Math.min(99, rawPct) : rawPct;

  return (
    <dialog
      ref={ref}
      className="we-dialog w-[min(92vw,580px)]"
      aria-labelledby="apply-dialog-title"
      onCancel={(e) => {
        if (running) e.preventDefault();
      }}
      onClose={() => {
        if (ref.current) ref.current.returnValue = "";
        if (!running) onClose();
      }}
    >
      <div className="flex items-center gap-2.5 border-b border-ink-800 px-5 py-4">
        {running ? (
          <Loader2 className="size-5 animate-spin text-ember-400" />
        ) : result?.success ? (
          <CheckCircle2 className="size-5 text-moss-400" />
        ) : (
          <AlertCircle className="size-5 text-blood-400" />
        )}
        <h1 id="apply-dialog-title" className="text-base font-bold text-ink-100">
          {running
            ? t(lang, "applyingTitle")
            : result?.success
              ? t(lang, "applyDoneTitle")
              : t(lang, "applyFailedTitle")}
        </h1>
        {!running && result && (
          <span className="tabular-nums ml-auto font-mono text-xs text-ink-400">
            {(result.durationMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>

      <div className="scroller flex-1 space-y-4 overflow-y-auto p-5 text-xs">
        {running && (
          <div className="space-y-3 py-4">
            <div className="flex items-center justify-between text-ink-300">
              <span className="truncate">{progress?.message || "Working..."}</span>
              <span className="tabular-nums font-mono text-ember-400">{pct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-ink-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-ember-600 to-ember-400 transition-all duration-150"
                style={{ width: `${Math.max(8, pct)}%` }}
              />
            </div>
          </div>
        )}

        {!running && result && (
          <>
            {result.success && (
              <div className="grid grid-cols-3 gap-2.5">
                <Stat label={t(lang, "statHonmods")} value={String(result.honmodApplied)} />
                <Stat
                  label={t(lang, "statArchiveEntries")}
                  value={
                    result.honmodEntriesWritten > 0
                      ? `${result.honmodEntriesWritten} (${formatBytes(result.resourcesJzSize)})`
                      : "—"
                  }
                />
                <Stat label={t(lang, "statCacheCleared")} value={String(result.cacheCleared)} />
                {(result.forgeCopied > 0 || result.forgeRemoved > 0 || result.weForgeCleaned > 0) && (
                  <>
                    {result.forgeCopied > 0 && (
                      <Stat label={t(lang, "statForgeCopied")} value={String(result.forgeCopied)} tone="arcane" />
                    )}
                    {result.forgeRemoved > 0 && (
                      <Stat label={t(lang, "statForgeRemoved")} value={String(result.forgeRemoved)} />
                    )}
                    {result.weForgeCleaned > 0 && (
                      <Stat label={t(lang, "statWeForgeCleaned")} value={String(result.weForgeCleaned)} tone="arcane" />
                    )}
                  </>
                )}
              </div>
            )}

            {result.errors.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-blood-500/40 bg-blood-500/10 p-3.5">
                <div className="flex items-center gap-1.5 font-semibold text-blood-400">
                  <AlertCircle className="size-4" />
                  {t(lang, "errorsTitle")} ({result.errors.length})
                </div>
                <ul className="selectable space-y-1.5 pl-5 font-mono text-[11px] leading-relaxed text-ink-200 list-disc">
                  {result.errors.map((err, i) => (
                    <li key={i} className="break-words">{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.whitespaceFallbacks.length > 0 && (
              <details className="acc rounded-xl border border-ember-500/35 bg-ember-500/8 p-3.5" open>
                <summary className="font-semibold text-ember-400">
                  {t(lang, "fallbacksTitle")} ({result.whitespaceFallbacks.length})
                </summary>
                <ul className="mt-2 space-y-1.5 font-mono text-[10px] text-ink-300">
                  {result.whitespaceFallbacks.map((fb, i) => (
                    <li key={i} className="rounded bg-ink-950/70 p-2">
                      <div className="text-ember-300">
                        [{fb.modName}] {fb.file}
                      </div>
                      <div className="selectable truncate text-ink-400">{fb.snippet}</div>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {result.warnings.length > 0 && (
              <details className="acc rounded-xl border border-ember-500/30 bg-ink-950/60 p-3.5" open={result.warnings.length <= 5}>
                <summary className="font-semibold text-ember-400">
                  <AlertTriangle className="size-3.5" />
                  {t(lang, "warningsTitle")} ({result.warnings.length})
                </summary>
                <ul className="selectable mt-2 list-disc space-y-1 pl-5 text-[11px] text-ink-300">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            )}

            {result.log.length > 0 && (
              <details className="acc rounded-xl border border-ink-800 bg-ink-950/60 p-3.5">
                <summary className="font-semibold text-ink-300">
                  {t(lang, "logTitle")} ({result.log.length})
                </summary>
                <pre className="selectable scroller mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-ink-400">
                  {result.log.join("\n")}
                </pre>
              </details>
            )}
          </>
        )}
      </div>

      {!running && (
        <div className="flex items-center justify-end gap-2 border-t border-ink-800 bg-ink-925 px-5 py-3">
          {!result?.success &&
            result?.errors.some((e) => e.includes("Flexible Whitespace")) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-ember-500/45 bg-ember-500/12 px-3 py-1.5 text-xs font-semibold text-ember-400 hover:bg-ember-500/20"
              >
                <Settings className="size-3.5" />
                {t(lang, "openSettings")}
              </button>
            )}
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-1.5 text-xs font-medium text-ink-200 hover:bg-ink-800"
          >
            {t(lang, "close")}
          </button>
          {result?.success && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunch();
              }}
              className="ember-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold"
            >
              <Play className="size-3.5 fill-current" />
              {t(lang, "launchNow")}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "arcane";
}) {
  return (
    <div className="rounded-xl border border-ink-800 bg-ink-950/70 p-2.5">
      <div className="text-[10px] text-ink-400">{label}</div>
      <div
        className={`tabular-nums mt-0.5 truncate text-sm font-bold ${
          tone === "arcane" ? "text-arcane-400" : "text-ink-100"
        }`}
        title={value}
      >
        {value}
      </div>
    </div>
  );
}
