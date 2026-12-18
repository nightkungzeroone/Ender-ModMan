import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { openExternalUrl } from "../api";
import { formatBytes, plural, t } from "../i18n";
import type { Lang, ModEntry, ValidationReport } from "../types";
import { formatVersion, ModGlyph, SourceBadge } from "./ModCard";

interface ModInspectorProps {
  mod: ModEntry | null;
  lang: Lang;
  iconUri?: string | null;
  validation: ValidationReport;
  allMods: ModEntry[];
  locked: boolean;
  onClose: () => void;
  onToggle: (key: string, enabled: boolean) => void;
  onRevealFile: (path: string) => void;
  onDelete: (mod: ModEntry) => void;
}

/** Matches Rust `fix_mod_name` / HoNR_ModMan.exe (alphanumeric lowercase only). */
function fixModName(s: string): string {
  return s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

export function ModInspector({
  mod,
  lang,
  iconUri,
  validation,
  allMods,
  locked,
  onClose,
  onToggle,
  onRevealFile,
  onDelete,
}: ModInspectorProps) {
  // Show only on demand so the mod list/grid gets full width until a mod is selected.
  if (!mod) return null;

  const modReqs = validation.missingRequirements.filter((r) => r.modKey === mod.key);
  const modIncompats = validation.incompatibilities.filter(
    (c) => c.modAKey === mod.key || c.modBKey === mod.key
  );
  const modOverlaps = validation.fileOverlaps.filter((o) => o.modKeys.includes(mod.key));
  const isForge = mod.source !== "honmod";
  const verLabel = formatVersion(mod.version);

  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-ink-800 bg-ink-925 xl:w-[356px]">
      {/* Header */}
      <div className="flex items-start gap-3 border-b border-ink-800 px-5 py-4">
        <div className="grid size-13 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink-950 ring-1 ring-ink-700">
          {iconUri ? (
            <img src={iconUri} alt="" className="size-full object-cover" />
          ) : (
            <ModGlyph source={mod.source} large />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="selectable break-words text-[15px] font-bold leading-snug text-ink-100">
            {mod.name}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <SourceBadge mod={mod} lang={lang} />
            {verLabel && (
              <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-ink-200">
                {verLabel}
              </span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                mod.applied
                  ? "bg-moss-400/15 text-moss-400"
                  : "bg-ink-800 text-ink-400"
              }`}
            >
              {mod.applied ? t(lang, "applied") : t(lang, "notApplied")}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Esc"
          aria-label="Close inspector"
          className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-800 hover:text-ink-100"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Body */}
      <div className="scroller flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[13px]">
        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={locked || Boolean(mod.parseError)}
            onClick={() => onToggle(mod.key, !mod.enabled)}
            className={`inline-flex h-9 min-w-[108px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition disabled:opacity-40 ${
              mod.enabled
                ? "border border-ember-500/50 bg-ember-500/15 text-ember-300 hover:bg-ember-500/24"
                : "border border-ink-700 bg-ink-800 text-ink-100 hover:border-ink-600 hover:bg-ink-750"
            }`}
          >
            <span
              className={`size-2 rounded-full ${
                mod.enabled ? "bg-ember-400" : "bg-ink-500"
              }`}
            />
            {mod.enabled ? t(lang, "enabled") : t(lang, "disabled")}
          </button>
          <button
            type="button"
            onClick={() => onRevealFile(mod.filePath)}
            title={mod.source === "forgeLoose" ? t(lang, "openSource") : t(lang, "showInExplorer")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-ink-800 bg-ink-900 px-2.5 text-xs font-medium text-ink-200 transition hover:border-ink-700 hover:bg-ink-850"
          >
            <FolderOpen className="size-3.5 text-ink-400" />
            <span>{mod.source === "forgeLoose" ? t(lang, "openSource") : t(lang, "showInExplorer")}</span>
          </button>
          {mod.weblink && (
            <button
              type="button"
              onClick={() => openExternalUrl(mod.weblink)}
              className="grid size-9 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-ink-300 transition hover:border-ink-700 hover:bg-ink-850 hover:text-ink-100"
              title={mod.weblink}
              aria-label={t(lang, "website")}
            >
              <ExternalLink className="size-3.5" />
            </button>
          )}
          {mod.source === "honmod" && (
            <button
              type="button"
              disabled={locked}
              onClick={() => onDelete(mod)}
              className="grid size-9 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-blood-400 transition hover:border-blood-500/45 hover:bg-blood-500/12 disabled:opacity-40"
              title={t(lang, "deleteMod")}
              aria-label={t(lang, "deleteMod")}
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>

        {/* Parse error */}
        {mod.parseError && (
          <div className="rounded-xl border border-blood-500/40 bg-blood-500/10 p-3 text-blood-400">
            <div className="text-xs font-semibold">{t(lang, "badgeInvalid")}</div>
            <p className="selectable mt-1 font-mono text-[11px] leading-relaxed">{mod.parseError}</p>
          </div>
        )}

        {/* Required notice */}
        {mod.required && (
          <div className="flex gap-2.5 rounded-xl border border-blood-500/35 bg-blood-500/10 p-3 text-xs leading-relaxed text-ink-200">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-blood-400" />
            <span>{t(lang, "forgeRequiredNote")}</span>
          </div>
        )}

        {/* Description */}
        <p className="selectable whitespace-pre-line text-[13px] leading-relaxed text-ink-300">
          {mod.description || t(lang, "noDescription")}
        </p>

        {/* Apply before / Apply after (always open directly under description) */}
        {(mod.applyBefore.length > 0 || mod.applyAfter.length > 0) && (
          <div className="space-y-2.5 rounded-xl border border-ink-800 bg-ink-900/90 p-3.5 text-xs">
            {mod.applyBefore.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-ember-400">{t(lang, "applyBeforeLabel")}:</div>
                <ul className="space-y-1 pl-2">
                  {mod.applyBefore.map((target) => {
                    const tk = fixModName(target);
                    const found = allMods.find(
                      (m) => m.source !== "forgeLoose" && fixModName(m.name) === tk
                    );
                    return (
                      <li key={`before-${target}`} className="flex items-center justify-between gap-2">
                        <span className="selectable truncate text-ink-200">• {target}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            found?.enabled
                              ? "bg-moss-400/15 text-moss-400"
                              : found
                                ? "bg-ink-800 text-ink-300"
                                : "bg-ink-850 text-ink-500"
                          }`}
                        >
                          {found?.enabled
                            ? t(lang, "enabled")
                            : found
                              ? t(lang, "disabled")
                              : t(lang, "statusNotInstalled")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {mod.applyAfter.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-arcane-400">{t(lang, "applyAfterLabel")}:</div>
                <ul className="space-y-1 pl-2">
                  {mod.applyAfter.map((target) => {
                    const tk = fixModName(target);
                    const found = allMods.find(
                      (m) => m.source !== "forgeLoose" && fixModName(m.name) === tk
                    );
                    return (
                      <li key={`after-${target}`} className="flex items-center justify-between gap-2">
                        <span className="selectable truncate text-ink-200">• {target}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            found?.enabled
                              ? "bg-moss-400/15 text-moss-400"
                              : found
                                ? "bg-ink-800 text-ink-300"
                                : "bg-ink-850 text-ink-500"
                          }`}
                        >
                          {found?.enabled
                            ? t(lang, "enabled")
                            : found
                              ? t(lang, "disabled")
                              : t(lang, "statusNotInstalled")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Metadata — clean borderless definition list with subtle divider */}
        <dl className="grid grid-cols-[84px_1fr] gap-y-2 border-y border-ink-800/80 py-3 text-xs">
          {verLabel && (
            <>
              <dt className="text-ink-400">{t(lang, "version")}</dt>
              <dd className="selectable font-mono font-medium text-ink-100">{verLabel}</dd>
            </>
          )}
          {mod.author && (
            <>
              <dt className="text-ink-400">{t(lang, "author")}</dt>
              <dd className="selectable truncate font-medium text-ink-100">{mod.author}</dd>
            </>
          )}
          {mod.date && (
            <>
              <dt className="text-ink-400">{t(lang, "updated")}</dt>
              <dd className="text-ink-200">{mod.date}</dd>
            </>
          )}
          <dt className="text-ink-400">{t(lang, "size")}</dt>
          <dd className="tabular-nums text-ink-200">
            {formatBytes(mod.sizeBytes)} ({plural(lang, mod.fileCount, "file", "files", t("th", "filesUnit"))})
          </dd>
          <dt className="text-ink-400">{t(lang, "source")}</dt>
          <dd className="selectable break-all font-mono text-[11px] text-ink-300">
            {mod.filename || mod.forgeFolder}
          </dd>
        </dl>

        {/* Forge override / missing info */}
        {mod.overriddenBy.length > 0 && (
          <div className="flex gap-2 rounded-xl border border-ember-500/35 bg-ember-500/10 p-3 text-xs text-ink-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-ember-400" />
            <div>
              <span className="font-semibold text-ember-400">{t(lang, "overriddenByLabel")}:</span>{" "}
              {mod.overriddenBy.join(", ")}
            </div>
          </div>
        )}
        {(mod.missingFiles > 0 || mod.blockedFiles > 0) && (
          <div className="space-y-1 rounded-xl border border-ink-800 bg-ink-900 p-3 text-xs text-ink-300">
            {mod.missingFiles > 0 && (
              <div className="text-ember-400">
                {mod.missingFiles} {t(lang, "missingFilesWarn")}
              </div>
            )}
            {mod.blockedFiles > 0 && (
              <div className="text-ink-400">
                {mod.blockedFiles} {t(lang, "blockedFilesNote")}
              </div>
            )}
          </div>
        )}

        {/* Active incompatibilities */}
        {modIncompats.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-blood-400">
              {t(lang, "incompatibilities")}
            </h3>
            {modIncompats.map((c) => {
              const otherKey = c.modAKey === mod.key ? c.modBKey : c.modAKey;
              const otherName = c.modAKey === mod.key ? c.modBName : c.modAName;
              return (
                <div
                  key={otherKey}
                  className="flex items-center justify-between gap-2 rounded-lg border border-blood-500/40 bg-blood-500/10 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5 text-blood-300">
                    <AlertCircle className="size-3.5 shrink-0 text-blood-400" />
                    <span className="truncate font-medium">{otherName}</span>
                  </div>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => onToggle(otherKey, false)}
                    className="shrink-0 rounded-md bg-blood-500/20 px-2.5 py-1 text-[11px] font-semibold text-blood-300 hover:bg-blood-500/30"
                  >
                    {t(lang, "disableBtn")}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Requirements */}
        {mod.requirements.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
              {t(lang, "dependencies")}
            </h3>
            {mod.requirements.map((req) => {
              const rk = fixModName(req.name);
              const issue = modReqs.find((r) => fixModName(r.requiredName) === rk);
              const candidate =
                issue?.candidateKey ??
                allMods.find((m) => m.source !== "forgeLoose" && fixModName(m.name) === rk)?.key ??
                null;
              const satisfied =
                !issue &&
                allMods.some(
                  (m) => m.enabled && m.source !== "forgeLoose" && fixModName(m.name) === rk
                );

              return (
                <div
                  key={req.name}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                    satisfied
                      ? "border-moss-400/25 bg-moss-400/10 text-moss-300"
                      : issue?.reason === "missing"
                        ? "border-blood-500/35 bg-blood-500/10 text-blood-300"
                        : "border-ember-500/35 bg-ember-500/10 text-ember-300"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {satisfied ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-moss-400" />
                    ) : (
                      <AlertTriangle className="size-3.5 shrink-0" />
                    )}
                    <span className="truncate font-medium">
                      {req.name}
                      {req.version ? ` (${req.version})` : ""}
                    </span>
                  </div>
                  {!satisfied && candidate && (
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => onToggle(candidate, true)}
                      className="shrink-0 rounded-md bg-ember-500/20 px-2.5 py-1 text-[11px] font-semibold text-ember-200 hover:bg-ember-500/30"
                    >
                      {t(lang, "enableRequiredBtn")}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Shared files with enabled (expanded by default) */}
        {modOverlaps.length > 0 && (
          <details key={`ov-${mod.key}`} open className="acc space-y-2">
            <summary className="text-xs font-semibold text-ink-200 hover:text-ink-100">
              {t(lang, "fileOverlaps")} ({modOverlaps.length})
            </summary>
            <ul className="space-y-1.5 pt-1 text-xs">
              {modOverlaps.map((o) => (
                <li key={o.filePath} className="rounded-lg bg-ink-900 px-2.5 py-2">
                  <div className="selectable break-all font-mono text-[11px] text-ink-200">
                    {o.filePath}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-400">
                    <span
                      className={
                        o.kind === "copy"
                          ? "font-medium text-blood-400"
                          : o.kind === "mixed"
                            ? "font-medium text-ember-400"
                            : "font-medium text-arcane-400"
                      }
                    >
                      {o.kind}
                    </span>
                    <span>·</span>
                    <span className="truncate">{o.modNames.join(" → ")}</span>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}

        {/* Declared incompatibilities (expanded by default) */}
        {mod.incompatibilities.length > 0 && (
          <details key={`inc-${mod.key}`} open className="acc space-y-2">
            <summary className="text-xs font-semibold text-ink-200 hover:text-ink-100">
              {t(lang, "incompatibilities")} ({mod.incompatibilities.length})
            </summary>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {mod.incompatibilities.map((inc) => {
                const ik = fixModName(inc.name);
                const isActive = allMods.some(
                  (m) => m.enabled && m.source !== "forgeLoose" && fixModName(m.name) === ik
                );
                return (
                  <span
                    key={inc.name}
                    className={`rounded-md px-2 py-0.5 text-[11px] ${
                      isActive
                        ? "border border-blood-500/45 bg-blood-500/15 font-semibold text-blood-300"
                        : "bg-ink-900 text-ink-300"
                    }`}
                  >
                    {inc.name}
                  </span>
                );
              })}
            </div>
          </details>
        )}

        {/* Files touched (expanded by default) */}
        {mod.touchedFiles.length > 0 && (
          <details key={`files-${mod.key}`} open className="acc space-y-1.5">
            <summary className="text-xs font-semibold text-ink-200 hover:text-ink-100">
              {t(lang, "filesTouched")} ({mod.fileCount})
            </summary>
            {(mod.editCount > 0 || mod.copyCount > 0) && (
              <div className="text-[11px] text-ink-400">
                {mod.editCount > 0 && plural(lang, mod.editCount, "edit", "edits", t("th", "editsLabel"))}
                {mod.editCount > 0 && mod.copyCount > 0 && " · "}
                {mod.copyCount > 0 && plural(lang, mod.copyCount, "copy", "copies", t("th", "copiesLabel"))}
              </div>
            )}
            <ul className="scroller max-h-56 space-y-1 overflow-y-auto rounded-lg bg-ink-900/80 px-2.5 py-2 font-mono text-[11px] text-ink-300">
              {mod.touchedFiles.map((f) => (
                <li key={f} className="selectable truncate" title={f}>
                  {f}
                </li>
              ))}
            </ul>
            {mod.fileCount > mod.touchedFiles.length && (
              <p className="text-[11px] text-ink-400">{t(lang, "showingFirst80")}</p>
            )}
          </details>
        )}

        {isForge && (
          <p className="rounded-xl bg-arcane-400/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-ink-400">
            {t(lang, "forgeReadOnlyNote")}
          </p>
        )}
      </div>
    </aside>
  );
}
