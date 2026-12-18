import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  FileStack,
  ListOrdered,
  ShieldAlert,
} from "lucide-react";
import { plural, t } from "../i18n";
import type { WorkspaceSnapshot } from "../types";
import { WorkspaceHeader } from "./WorkspaceHeader";

interface IssuesViewProps {
  snap: WorkspaceSnapshot;
  locked: boolean;
  onToggle: (key: string, enabled: boolean) => void;
  onOpenCatalog: () => void;
}

function splitPath(p: string): { dir: string; file: string } {
  const idx = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (idx < 0) return { dir: "", file: p };
  return { dir: p.slice(0, idx + 1), file: p.slice(idx + 1) };
}

export function IssuesView({ snap, locked, onToggle, onOpenCatalog }: IssuesViewProps) {
  const lang = snap.config.language;
  const { validation } = snap;
  const blocking = validation.blockingErrors;
  const hasBlocking = blocking > 0;
  const overwriteCount = validation.fileOverlaps.filter(
    (o) => o.kind === "copy" || o.kind === "mixed"
  ).length;
  const totalOverlaps = validation.fileOverlaps.length;

  // Sort overlaps so risky overwrites (`copy`, `mixed`) surface above harmless `edit`
  const sortedOverlaps = [...validation.fileOverlaps].sort((a, b) => {
    const rank = (k: string) => (k === "copy" ? 0 : k === "mixed" ? 1 : 2);
    if (rank(a.kind) !== rank(b.kind)) return rank(a.kind) - rank(b.kind);
    return a.filePath.localeCompare(b.filePath);
  });

  const reasonLabel = (reason: string) => {
    if (reason === "disabled") return t(lang, "issuesReasonDisabled");
    if (reason === "version") return t(lang, "issuesReasonVersion");
    return t(lang, "issuesReasonMissing");
  };

  const kindInfo = (kind: string) => {
    if (kind === "copy") {
      return {
        label: t(lang, "issuesKindCopy"),
        cls: "border-blood-500/30 bg-blood-500/12 text-blood-300",
        risky: true,
      };
    }
    if (kind === "mixed") {
      return {
        label: t(lang, "issuesKindMixed"),
        cls: "border-ember-500/30 bg-ember-500/12 text-ember-300",
        risky: true,
      };
    }
    return {
      label: t(lang, "issuesKindEdit"),
      cls: "border-ink-700 bg-ink-850 text-ink-300",
      risky: false,
    };
  };

  const headerBadge = hasBlocking ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-blood-500/40 bg-blood-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blood-300">
      <AlertCircle className="size-3" />
      {blocking} {t(lang, "issuesBlockingBadge")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-moss-400/30 bg-moss-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-moss-300">
      <CheckCircle2 className="size-3" />
      {t(lang, "issuesReadyBadge")}
    </span>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkspaceHeader
        icon={<AlertTriangle className="size-4.5" />}
        title={t(lang, "issuesTitle")}
        badge={headerBadge}
        subtitle={t(lang, "issuesSub")}
      />

      <main className="scroller flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl space-y-5 pb-6">
          {/* 3-tile scannable summary */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className={`rounded-xl border bg-ink-900/90 px-4 py-3 ${
                hasBlocking ? "border-blood-500/40" : "border-moss-400/25"
              }`}
            >
              <div className="text-[11px] font-medium text-ink-400">{t(lang, "issuesStatBlocking")}</div>
              <div
                className={`mt-1 tabular-nums text-xl font-bold leading-none ${
                  hasBlocking ? "text-blood-300" : "text-moss-300"
                }`}
              >
                {blocking}
              </div>
            </div>

            <div
              className={`rounded-xl border bg-ink-900/90 px-4 py-3 ${
                overwriteCount > 0 ? "border-ember-500/35" : "border-ink-800"
              }`}
            >
              <div className="text-[11px] font-medium text-ink-400">{t(lang, "issuesStatOverlaps")}</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`tabular-nums text-xl font-bold leading-none ${
                    overwriteCount > 0 ? "text-ember-300" : "text-ink-100"
                  }`}
                >
                  {totalOverlaps}
                </span>
                {totalOverlaps > 0 && (
                  <span
                    className={`truncate text-[11px] ${
                      overwriteCount > 0 ? "text-ember-300/90" : "text-ink-400"
                    }`}
                  >
                    {overwriteCount > 0
                      ? plural(lang, overwriteCount, "overwrite", "overwrites", t("th", "issuesOverlapsWarnHint"))
                      : t(lang, "issuesOverlapsSafeHint")}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-ink-800 bg-ink-900/90 px-4 py-3">
              <div className="text-[11px] font-medium text-ink-400">{t(lang, "issuesStatOrder")}</div>
              <div className="mt-1 tabular-nums text-xl font-bold leading-none text-ink-100">
                {validation.applyOrder.length}
              </div>
            </div>
          </div>

          {/* Section 1: Action Required (or calm All Clear) */}
          {!hasBlocking ? (
            <div className="flex items-center gap-3 rounded-2xl border border-moss-400/25 bg-moss-400/8 px-4 py-3.5">
              <CheckCircle2 className="size-5 shrink-0 text-moss-400" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-moss-300">
                  {t(lang, "issuesAllClearTitle")}
                </div>
                <p className="text-xs text-ink-300">{t(lang, "issuesAllClearDesc")}</p>
              </div>
            </div>
          ) : (
            <section className="space-y-3 rounded-2xl border border-blood-500/40 bg-ink-900 p-5">
              <h2 className="flex items-center gap-2 text-[13px] font-bold text-blood-300">
                <ShieldAlert className="size-4 text-blood-400" />
                {t(lang, "issuesActionRequired")} ({blocking})
              </h2>

              {validation.orderCycle && (
                <div className="rounded-xl border border-blood-500/35 bg-blood-500/10 p-3.5 text-xs">
                  <div className="font-semibold text-blood-300">{t(lang, "issuesCycleTitle")}</div>
                  <p className="selectable mt-1 font-mono text-ink-200">{validation.orderCycle}</p>
                </div>
              )}

              {validation.missingRequirements.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                    {t(lang, "missingReqsHeading")}
                  </div>
                  <div className="divide-y divide-ink-800/80 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/60">
                    {validation.missingRequirements.map((r, i) => (
                      <div
                        key={`${r.modKey}-${r.requiredName}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div>
                            <span className="font-semibold text-ink-100">{r.modName}</span>{" "}
                            <span className="text-ink-400">{t(lang, "issuesRequiresWord")}</span>{" "}
                            <span className="font-semibold text-ember-300">
                              {r.requiredName}
                              {r.requiredVersion ? ` (${r.requiredVersion})` : ""}
                            </span>
                          </div>
                          <span className="inline-block rounded bg-blood-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blood-300">
                            {reasonLabel(r.reason)}
                          </span>
                        </div>
                        {r.candidateKey && r.reason === "disabled" ? (
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => onToggle(r.candidateKey!, true)}
                            className="ember-btn h-8 shrink-0 rounded-lg px-3 text-xs font-bold"
                          >
                            {t(lang, "enableRequiredBtn")}
                          </button>
                        ) : r.reason === "missing" ? (
                          <button
                            type="button"
                            onClick={onOpenCatalog}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-200 transition hover:border-ember-500/40 hover:text-ember-300"
                          >
                            <CloudDownload className="size-3.5" />
                            {t(lang, "issuesFindInCatalog")}
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {validation.incompatibilities.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                    {t(lang, "incompatHeading")}
                  </div>
                  <div className="divide-y divide-ink-800/80 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/60">
                    {validation.incompatibilities.map((c, i) => (
                      <div
                        key={`${c.modAKey}-${c.modBKey}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-ink-100">{c.modAName}</span>
                          <span className="mx-2 text-blood-400">{t(lang, "issuesConflictsWord")}</span>
                          <span className="font-semibold text-ink-100">{c.modBName}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => onToggle(c.modAKey, false)}
                            className="h-8 rounded-lg border border-ink-700 bg-ink-850 px-2.5 text-xs font-medium text-ink-200 transition hover:border-blood-500/40 hover:text-blood-300 disabled:opacity-40"
                          >
                            {t(lang, "disableBtn")} {c.modAName}
                          </button>
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => onToggle(c.modBKey, false)}
                            className="h-8 rounded-lg border border-ink-700 bg-ink-850 px-2.5 text-xs font-medium text-ink-200 transition hover:border-blood-500/40 hover:text-blood-300 disabled:opacity-40"
                          >
                            {t(lang, "disableBtn")} {c.modBName}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Section 2: Shared Files (auto-expanded only when actual overwrites exist) */}
          <details
            open={overwriteCount > 0}
            className="acc rounded-2xl border border-ink-800 bg-ink-900/90 px-5 py-4"
          >
            <summary className="text-[13px] font-semibold text-ink-100">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <FileStack className={`size-4 ${overwriteCount > 0 ? "text-ember-400" : "text-ink-400"}`} />
                <span>{t(lang, "overlapsHeading")}</span>
                <span className="tabular-nums rounded-full bg-ink-800 px-2 py-0.5 text-[11px] font-semibold text-ink-300">
                  {totalOverlaps}
                </span>
                {totalOverlaps > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      overwriteCount > 0
                        ? "border border-ember-500/30 bg-ember-500/12 text-ember-300"
                        : "bg-ink-850 text-ink-400"
                    }`}
                  >
                    {overwriteCount > 0
                      ? plural(lang, overwriteCount, "overwrite", "overwrites", t("th", "issuesOverlapsWarnHint"))
                      : t(lang, "issuesOverlapsSafeHint")}
                  </span>
                )}
              </span>
            </summary>

            <div className="space-y-3 pt-3">
              {totalOverlaps === 0 ? (
                <p className="text-xs text-ink-400">{t(lang, "issuesOverlapsNone")}</p>
              ) : (
                <>
                  <p className="text-xs leading-relaxed text-ink-400">{t(lang, "overlapsSub")}</p>
                  <div className="divide-y divide-ink-800/80 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/60">
                    {sortedOverlaps.map((o) => {
                      const info = kindInfo(o.kind);
                      const { dir, file } = splitPath(o.filePath);
                      return (
                        <div
                          key={o.filePath}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                        >
                          <code className="selectable min-w-0 break-all font-mono text-[11px]">
                            <span className="text-ink-500">{dir}</span>
                            <span className="font-medium text-ink-100">{file}</span>
                          </code>
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${info.cls}`}>
                              {info.label}
                            </span>
                            <span className="text-ink-300">
                              {o.modNames.map((name, idx) => {
                                const isLast = idx === o.modNames.length - 1;
                                return (
                                  <span key={`${name}-${idx}`}>
                                    {idx > 0 && <span className="mx-1 text-ink-600">→</span>}
                                    <span className={isLast && info.risky ? "font-semibold text-ink-100" : ""}>
                                      {name}
                                    </span>
                                  </span>
                                );
                              })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </details>

          {/* Section 3: Computed Apply Order */}
          <details
            open={validation.applyOrder.length > 0 && !hasBlocking && overwriteCount === 0}
            className="acc rounded-2xl border border-ink-800 bg-ink-900/90 px-5 py-4"
          >
            <summary className="text-[13px] font-semibold text-ink-100">
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <ListOrdered className="size-4 text-ember-400" />
                <span>{t(lang, "applyOrderHeading")}</span>
                <span className="tabular-nums rounded-full bg-ink-800 px-2 py-0.5 text-[11px] font-semibold text-ink-300">
                  {validation.applyOrder.length}
                </span>
              </span>
            </summary>

            <div className="space-y-3 pt-3">
              {validation.applyOrder.length === 0 ? (
                <p className="text-xs text-ink-400">{t(lang, "applyOrderEmpty")}</p>
              ) : (
                <>
                  <p className="text-xs text-ink-400">{t(lang, "issuesOrderSub")}</p>
                  <ol className="divide-y divide-ink-800/75 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/55">
                    {validation.applyOrder.map((name, idx) => (
                      <li
                        key={`${name}-${idx}`}
                        className="flex items-center gap-3 px-3.5 py-2 text-[13px]"
                      >
                        <span className="tabular-nums w-6 shrink-0 text-right font-mono text-[11px] font-semibold text-ember-400/90">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-ink-200">{name}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          </details>
        </div>
      </main>
    </div>
  );
}
