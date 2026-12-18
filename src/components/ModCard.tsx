import { AlertCircle, AlertTriangle, Package, ShieldAlert, Sparkles } from "lucide-react";
import { formatBytes, plural, t } from "../i18n";
import type { Lang, ModEntry, ViewMode } from "../types";
import { ToggleSwitch } from "./ToggleSwitch";

interface ModCardProps {
  mod: ModEntry;
  lang: Lang;
  viewMode: ViewMode;
  selected: boolean;
  iconUri?: string | null;
  showVersion: boolean;
  showSourceBadge?: boolean;
  hasConflict: boolean;
  hasMissingReq: boolean;
  locked: boolean;
  deferRender: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
}

export function formatVersion(version: string): string {
  const trimmed = version.trim();
  if (!trimmed) return "";
  return /^\d/.test(trimmed) ? `v${trimmed}` : trimmed;
}

function getSubtitle(mod: ModEntry, lang: Lang): string {
  if (mod.parseError) return mod.parseError;
  if (mod.source === "forgeLoose") {
    const parts: string[] = [];
    if (mod.author) parts.push(mod.author);
    if (mod.forgeCategory && mod.forgeCategory.toLowerCase() !== (mod.forgeFolder ?? "").toLowerCase()) {
      parts.push(mod.forgeCategory);
    }
    if (mod.fileCount > 0) parts.push(plural(lang, mod.fileCount, "file", "files", t("th", "filesUnit")));
    return parts.join(" · ");
  }
  return mod.description || mod.filename || "";
}

export function ModCard({
  mod,
  lang,
  viewMode,
  selected,
  iconUri,
  showVersion,
  showSourceBadge = false,
  hasConflict,
  hasMissingReq,
  locked,
  deferRender,
  onSelect,
  onToggle,
}: ModCardProps) {
  const tone = mod.required ? "blood" : mod.source === "forgeLoose" ? "arcane" : "ember";
  const verLabel = formatVersion(mod.version);
  const pendingPill =
    mod.pending === "enable" ? (
      <span className="shrink-0 rounded-full bg-moss-400/15 px-2 py-0.5 text-[11px] font-semibold text-moss-400">
        {t(lang, "badgeEnable")}
      </span>
    ) : mod.pending === "disable" ? (
      <span className="shrink-0 rounded-full bg-blood-500/15 px-2 py-0.5 text-[11px] font-semibold text-blood-400">
        {t(lang, "badgeDisable")}
      </span>
    ) : mod.pending === "update" ? (
      <span className="shrink-0 rounded-full bg-ember-500/18 px-2 py-0.5 text-[11px] font-semibold text-ember-400">
        {t(lang, "badgeUpdate")}
      </span>
    ) : null;

  const hasError = Boolean(mod.parseError || hasConflict || hasMissingReq);

  if (viewMode === "grid") {
    const enabledRing =
      tone === "arcane"
        ? "border-arcane-400/40 bg-ink-900 hover:border-arcane-400/65"
        : tone === "blood"
          ? "border-blood-500/40 bg-ink-900 hover:border-blood-500/65"
          : "border-ember-500/40 bg-ink-900 hover:border-ember-500/65";

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition ${
          deferRender ? "grid-card-deferred" : ""
        } ${
          selected
            ? "border-ember-400 bg-ink-850 ring-2 ring-ember-500/30"
            : mod.enabled
              ? enabledRing
              : "border-ink-800 bg-ink-900/65 hover:border-ink-700 hover:bg-ink-900"
        }`}
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-ink-950">
          {iconUri ? (
            <>
              <img
                src={iconUri}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="pointer-events-none absolute inset-0 size-full scale-150 object-cover opacity-35 blur-2xl saturate-150"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink-950/35 via-ink-950/15 to-ink-950/75"
              />
              <div className="absolute inset-0 flex items-center justify-center p-2.5">
                <img
                  src={iconUri}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={`max-h-full max-w-full rounded-lg object-contain shadow-[0_8px_22px_rgb(0_0_0/0.55)] transition duration-300 group-hover:scale-[1.04] ${
                    mod.enabled ? "opacity-100" : "opacity-55 group-hover:opacity-85"
                  }`}
                />
              </div>
            </>
          ) : (
            <div className="grid size-full place-items-center bg-gradient-to-br from-ink-850 to-ink-950">
              <ModGlyph source={mod.source} large />
            </div>
          )}

          {/* Top-left: only status/warning pills (keep artwork clean) */}
          {(showSourceBadge || pendingPill || mod.required) && (
            <div className="absolute top-2 left-2 flex max-w-[calc(100%-3.75rem)] flex-wrap gap-1">
              {showSourceBadge && <SourceBadge mod={mod} lang={lang} />}
              {pendingPill && (
                <span className="rounded-full bg-ink-950/80 backdrop-blur-xs">{pendingPill}</span>
              )}
              {mod.required && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ink-950/85 px-2 py-0.5 text-[10px] font-semibold text-blood-400 backdrop-blur-xs">
                  <ShieldAlert className="size-2.5" />
                  {t(lang, "badgeRequired")}
                </span>
              )}
            </div>
          )}

          {/* Top-right switch with dark pill backdrop */}
          <div className="absolute top-2 right-2 rounded-full bg-ink-950/65 p-0.5 backdrop-blur-xs">
            <ToggleSwitch
              checked={mod.enabled}
              onChange={onToggle}
              label={`Toggle ${mod.name}`}
              disabled={locked || Boolean(mod.parseError)}
              tone={tone}
              size="sm"
            />
          </div>

          {hasError && (
            <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-ink-950/90 px-2 py-0.5 text-[10px] font-semibold text-blood-400 backdrop-blur-xs">
              <AlertCircle className="size-3" />
              <span>
                {mod.parseError
                  ? t(lang, "badgeInvalid")
                  : hasConflict
                    ? t(lang, "badgeConflict")
                    : t(lang, "badgeMissingReq")}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between gap-1.5 px-3 py-2.5">
          <div className="min-w-0">
            <div
              className={`truncate text-[13px] font-semibold ${
                mod.enabled ? "text-ink-100" : "text-ink-300"
              }`}
              title={mod.name}
            >
              {mod.name}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-ink-400">
              {mod.author || mod.forgeCategory || mod.filename || mod.forgeFolder || ""}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-mono text-[11px] text-ink-300">
              {showVersion && verLabel ? verLabel : ""}
            </span>
            <span className="tabular-nums shrink-0 text-ink-400">{formatBytes(mod.sizeBytes)}</span>
          </div>
        </div>
      </div>
    );
  }

  // Clean flat list row (lives inside a grouped `divide-y` container in App.tsx)
  const subtitle = getSubtitle(mod, lang);
  const rowBg = selected
    ? "bg-ink-800/95 shadow-[inset_3px_0_0_#f0a43a]"
    : mod.enabled
      ? tone === "arcane"
        ? "bg-arcane-400/[0.04] hover:bg-arcane-400/[0.08]"
        : tone === "blood"
          ? "bg-blood-500/[0.04] hover:bg-blood-500/[0.08]"
          : "bg-ember-500/[0.045] hover:bg-ember-500/[0.09]"
      : "bg-transparent hover:bg-ink-850/80";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group flex cursor-pointer items-center gap-3.5 px-3.5 py-2.5 text-left transition-colors ${rowBg}`}
    >
      {/* Icon */}
      <div
        className={`relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-ink-950/90 ring-1 transition ${
          mod.enabled ? "ring-ink-700" : "opacity-60 ring-ink-800 group-hover:opacity-90"
        }`}
      >
        {iconUri ? (
          <img
            src={iconUri}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <ModGlyph source={mod.source} />
        )}
      </div>

      {/* Main text — strictly single-line header for steady scanning */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={`min-w-0 truncate text-[14px] font-semibold leading-snug ${
              mod.enabled ? "text-ink-100" : "text-ink-300 group-hover:text-ink-100"
            }`}
            title={mod.name}
          >
            {mod.name}
          </span>
          {showVersion && verLabel && (
            <span className="shrink-0 rounded bg-ink-800/85 px-1.5 py-px font-mono text-[11px] text-ink-300">
              {verLabel}
            </span>
          )}
          {showSourceBadge && <SourceBadge mod={mod} lang={lang} />}
          {pendingPill}
          {mod.required && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blood-500/15 px-2 py-0.5 text-[11px] font-semibold text-blood-400">
              <ShieldAlert className="size-3" />
              {t(lang, "badgeRequired")}
            </span>
          )}
          {mod.parseError && (
            <span className="shrink-0 rounded-full bg-blood-500/15 px-2 py-0.5 text-[11px] font-semibold text-blood-400">
              {t(lang, "badgeInvalid")}
            </span>
          )}
          {!mod.compatibleGame && !mod.parseError && (
            <span className="shrink-0 rounded-full bg-ember-500/12 px-2 py-0.5 text-[11px] font-medium text-ember-400">
              {t(lang, "badgeCompatWarn")}
            </span>
          )}
          {hasConflict && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blood-500/18 px-2 py-0.5 text-[11px] font-semibold text-blood-400">
              <AlertCircle className="size-3" />
              {t(lang, "badgeConflict")}
            </span>
          )}
          {hasMissingReq && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ember-500/18 px-2 py-0.5 text-[11px] font-semibold text-ember-400">
              <AlertTriangle className="size-3" />
              {t(lang, "badgeMissingReq")}
            </span>
          )}
          {mod.overriddenBy.length > 0 && mod.enabled && (
            <span className="shrink-0 rounded-full bg-ember-500/12 px-2 py-0.5 text-[11px] text-ember-400">
              {t(lang, "badgeOverridden")}
            </span>
          )}
          {mod.duplicateOfLocal && (
            <span className="shrink-0 rounded-full bg-ink-800 px-2 py-0.5 text-[11px] text-ink-400">
              {t(lang, "badgeDuplicate")}
            </span>
          )}
        </div>
        {(mod.author || subtitle) && (
          <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-[12px] leading-snug">
            {mod.source !== "forgeLoose" && mod.author && (
              <span className="max-w-[130px] shrink-0 truncate font-medium text-ink-300/85">
                {mod.author}
              </span>
            )}
            {mod.source !== "forgeLoose" && mod.author && subtitle && (
              <span className="shrink-0 text-ink-600">·</span>
            )}
            <span
              className={`min-w-0 truncate ${
                mod.parseError
                  ? "text-blood-400"
                  : mod.enabled
                    ? "text-ink-400"
                    : "text-ink-500 group-hover:text-ink-400"
              }`}
            >
              {subtitle}
            </span>
          </div>
        )}
      </div>

      {/* Size */}
      <span className="tabular-nums hidden w-16 shrink-0 text-right text-[12px] text-ink-400 sm:block">
        {formatBytes(mod.sizeBytes)}
      </span>

      {/* Toggle */}
      <ToggleSwitch
        checked={mod.enabled}
        onChange={onToggle}
        label={`Toggle ${mod.name}`}
        disabled={locked || Boolean(mod.parseError)}
        tone={tone}
      />
    </div>
  );
}

export function SourceBadge({ mod, lang }: { mod: ModEntry; lang: Lang }) {
  if (mod.source === "honmod") {
    return (
      <span className="shrink-0 rounded-full bg-ember-500/14 px-2 py-0.5 font-mono text-[10px] font-medium text-ember-400">
        {t(lang, "badgeHonmod")}
      </span>
    );
  }
  if (mod.source === "forgeHonmod") {
    return (
      <span className="shrink-0 rounded-full bg-arcane-400/14 px-2 py-0.5 font-mono text-[10px] font-medium text-arcane-400">
        {t(lang, "badgeForgeHonmod")}
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-arcane-400/14 px-2 py-0.5 text-[10px] font-medium text-arcane-400">
      {mod.forgeFolder || t(lang, "badgeForge")}
    </span>
  );
}

export function ModGlyph({ source, large = false }: { source: ModEntry["source"]; large?: boolean }) {
  const cls = large ? "size-7" : "size-4";
  if (source === "honmod") return <Package className={`${cls} text-ember-400/80`} />;
  return <Sparkles className={`${cls} text-arcane-400/80`} />;
}
