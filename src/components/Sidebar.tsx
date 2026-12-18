import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  Clock,
  CloudDownload,
  FolderOpen,
  Info,
  Layers,
  Package,
  Plus,
  Settings,
  Sparkles,
  Swords,
  UserCircle2,
  Wand2,
} from "lucide-react";
import type { ReactNode } from "react";
import { t } from "../i18n";
import { computeProfileDiff } from "../profileUtils";
import type { Lang, NavSection, WorkspaceSnapshot } from "../types";
import { APP_VERSION } from "./AboutView";
import { BrandMark } from "./BrandMark";

interface SidebarProps {
  snap: WorkspaceSnapshot;
  section: NavSection;
  busy: boolean;
  catalogUpdates: number;
  onSelect: (s: NavSection) => void;
  onQuickLoadProfile: (id: string) => void;
  onToggleLang: (lang: Lang) => void;
  onOpenModsFolder: () => void;
}

export function Sidebar({
  snap,
  section,
  busy,
  catalogUpdates,
  onSelect,
  onQuickLoadProfile,
  onToggleLang,
  onOpenModsFolder,
}: SidebarProps) {
  const lang = snap.config.language;
  const forgeEnabled = snap.config.enableForgeIntegration;
  const showReq = forgeEnabled && snap.config.showForgeRequired;
  const visible = snap.mods.filter((m) => showReq || !m.required);
  const visibleProfiles = forgeEnabled
    ? snap.config.profiles
    : snap.config.profiles.filter((p) => (p.scope || "all") !== "forge");

  const counts = {
    all: visible.length,
    honmod: visible.filter((m) => m.source === "honmod").length,
    forgeHonmod: visible.filter((m) => m.source === "forgeHonmod").length,
    forgeAvatars: visible.filter((m) => m.source === "forgeLoose" && m.forgeFolder === "~mods").length,
    forgeKongor: visible.filter((m) => m.source === "forgeLoose" && m.forgeFolder === "KONGOR").length,
    forgeSettings: visible.filter((m) => m.source === "forgeLoose" && m.forgeFolder === "settings").length,
    pending: snap.validation.totalPending,
    issues: snap.validation.blockingErrors,
    overlaps: snap.validation.fileOverlaps.length,
    profiles: snap.config.profiles.length,
  };

  const activeProfile = snap.config.activeProfileId
    ? snap.config.profiles.find((p) => p.id === snap.config.activeProfileId) ?? null
    : null;
  const activeDiff = activeProfile ? computeProfileDiff(activeProfile, snap.mods) : null;
  const activeModified = Boolean(activeDiff && !activeDiff.exact);

  return (
    <aside className="flex w-[222px] shrink-0 flex-col border-r border-ink-800 bg-ink-925/95 xl:w-[238px]">
      {/* Brand header */}
      <div className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-ink-800 px-4">
        <BrandMark className="size-9 shrink-0 rounded-[9px] shadow-[0_0_18px_rgb(240_164_58/0.22)]" />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-bold tracking-tight text-ink-100">Ender</div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-semibold tracking-[0.18em] text-ember-400">
              MODMAN
            </span>
            <span className="rounded bg-ink-800 px-1 py-px font-mono text-[9px] text-ink-400">
              {APP_VERSION}
            </span>
          </div>
        </div>
      </div>

      {/* Quick-switch Mod Set */}
      <div className="border-b border-ink-800 px-3 py-3">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-400">
            {t(lang, "quickSetLabel")}
          </span>
          {activeProfile && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                activeModified ? "text-ember-400" : "text-moss-400"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  activeModified ? "bg-ember-400" : "bg-moss-400"
                }`}
              />
              {activeModified
                ? `±${(activeDiff?.added ?? 0) + (activeDiff?.removed ?? 0)}`
                : t(lang, "profileActive")}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <select
              value={activeProfile?.id ?? ""}
              disabled={busy || !snap.gameDirValid}
              aria-label={t(lang, "quickSetLabel")}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "__manage__") {
                  onSelect("profiles");
                } else if (v) {
                  onQuickLoadProfile(v);
                }
              }}
              className="we-select h-8 w-full appearance-none truncate rounded-lg border border-ink-800 bg-ink-900 py-0 pr-7 pl-2.5 text-xs leading-8 font-medium text-ink-100 transition hover:border-ink-700 focus:border-ember-500/60 focus:outline-none disabled:opacity-45"
            >
              <option value="">{t(lang, "quickSetNone")}</option>
              {visibleProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {forgeEnabled
                    ? p.scope === "honmod"
                      ? " (.honmod)"
                      : p.scope === "forge"
                        ? " (Forge)"
                        : ""
                    : ""}
                </option>
              ))}
              <option value="__manage__">⚙ {t(lang, "quickSetManage")}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-ink-400" />
          </div>
          <button
            type="button"
            onClick={() => onSelect("profiles")}
            title={t(lang, "quickSetManage")}
            aria-label={t(lang, "saveProfile")}
            className={`grid size-8 shrink-0 place-items-center rounded-lg border transition ${
              section === "profiles"
                ? "border-ember-500/50 bg-ember-500/15 text-ember-400"
                : "border-ink-800 bg-ink-900 text-ink-300 hover:border-ink-700 hover:text-ember-400"
            }`}
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="scroller flex-1 space-y-5 overflow-y-auto px-2.5 py-3.5">
        <div className="space-y-0.5">
          <SectionLabel>{t(lang, "navLibrary")}</SectionLabel>
          <NavItem
            active={section === "all"}
            icon={<Layers className="size-4" />}
            label={t(lang, "navAll")}
            count={counts.all}
            onClick={() => onSelect("all")}
          />
          {forgeEnabled && (
            <>
              <NavItem
                active={section === "honmod"}
                icon={<Package className="size-4" />}
                label={t(lang, "navHonmod")}
                count={counts.honmod}
                onClick={() => onSelect("honmod")}
              />
              <NavItem
                active={section === "forgeHonmod"}
                icon={<Sparkles className="size-4" />}
                label={t(lang, "navForgeHonmod")}
                count={counts.forgeHonmod}
                onClick={() => onSelect("forgeHonmod")}
              />
            </>
          )}
        </div>

        <div className="space-y-0.5">
          <SectionLabel>{t(lang, "navDiscoverGroup")}</SectionLabel>
          <NavItem
            active={section === "catalog"}
            icon={<CloudDownload className="size-4" />}
            label={t(lang, "navCatalog")}
            count={catalogUpdates > 0 ? catalogUpdates : undefined}
            badgeTone={catalogUpdates > 0 ? "ember" : "muted"}
            onClick={() => onSelect("catalog")}
          />
        </div>

        {forgeEnabled && (
          <div className="space-y-0.5">
            <div className="flex items-center justify-between px-2.5 pb-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-400/85">
                {t(lang, "navForgeGroup")}
              </span>
              {!snap.forgeDetected && (
                <span className="text-[10px] text-ink-400">{t(lang, "navForgeNotFound")}</span>
              )}
            </div>
            <NavItem
              active={section === "forgeAvatars"}
              icon={<UserCircle2 className="size-4" />}
              label={t(lang, "navForgeAvatars")}
              count={counts.forgeAvatars}
              dim={!snap.forgeDetected}
              onClick={() => onSelect("forgeAvatars")}
            />
            <NavItem
              active={section === "forgeKongor"}
              icon={<Swords className="size-4" />}
              label={t(lang, "navForgeKongor")}
              count={counts.forgeKongor}
              dim={!snap.forgeDetected}
              onClick={() => onSelect("forgeKongor")}
            />
            <NavItem
              active={section === "forgeSettings"}
              icon={<Wand2 className="size-4" />}
              label={t(lang, "navForgeSettings")}
              count={counts.forgeSettings}
              dim={!snap.forgeDetected}
              onClick={() => onSelect("forgeSettings")}
            />
          </div>
        )}

        <div className="space-y-0.5">
          <SectionLabel>{t(lang, "navWorkspace")}</SectionLabel>
          <NavItem
            active={section === "pending"}
            icon={<Clock className="size-4" />}
            label={t(lang, "navPending")}
            count={counts.pending > 0 ? counts.pending : undefined}
            badgeTone={counts.pending > 0 ? "ember" : "muted"}
            onClick={() => onSelect("pending")}
          />
          <NavItem
            active={section === "issues"}
            icon={<AlertTriangle className="size-4" />}
            label={t(lang, "navIssues")}
            count={counts.issues > 0 ? counts.issues : counts.overlaps > 0 ? counts.overlaps : undefined}
            badgeTone={counts.issues > 0 ? "blood" : "muted"}
            onClick={() => onSelect("issues")}
          />
          <NavItem
            active={section === "profiles"}
            icon={<Bookmark className="size-4" />}
            label={t(lang, "navProfiles")}
            count={visibleProfiles.length > 0 ? visibleProfiles.length : undefined}
            onClick={() => onSelect("profiles")}
          />
          <NavItem
            active={section === "settings"}
            icon={<Settings className="size-4" />}
            label={t(lang, "navSettings")}
            onClick={() => onSelect("settings")}
          />
          <NavItem
            active={section === "about"}
            icon={<Info className="size-4" />}
            label={t(lang, "navAbout")}
            onClick={() => onSelect("about")}
          />
        </div>
      </nav>

      {/* Footer */}
      <div className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-t border-ink-800 px-3">
        <button
          type="button"
          onClick={onOpenModsFolder}
          disabled={!snap.gameDirValid}
          title="Ctrl+F"
          className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900 px-2.5 py-1.5 text-xs font-medium text-ink-300 transition hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
        >
          <FolderOpen className="size-3.5 shrink-0 text-ember-400" />
          <span className="truncate">{t(lang, "openModsFolder")}</span>
        </button>

        <div
          role="group"
          aria-label="Language"
          className="inline-flex shrink-0 rounded-lg border border-ink-800 bg-ink-900 p-0.5 text-[11px] font-semibold"
        >
          {(["en", "th"] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onToggleLang(code)}
              aria-pressed={lang === code}
              className={`rounded-md px-2 py-1 uppercase transition ${
                lang === code
                  ? "bg-ink-750 text-ember-400"
                  : "text-ink-400 hover:text-ink-200"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-400/85">
      {children}
    </div>
  );
}

interface NavItemProps {
  active: boolean;
  icon: ReactNode;
  label: string;
  count?: number;
  badgeTone?: "muted" | "ember" | "blood";
  dim?: boolean;
  onClick: () => void;
}

function NavItem({ active, icon, label, count, badgeTone = "muted", dim, onClick }: NavItemProps) {
  const badgeClass =
    badgeTone === "blood"
      ? "bg-blood-500/20 text-blood-300 border border-blood-500/40"
      : badgeTone === "ember"
        ? "bg-ember-500/18 text-ember-300 border border-ember-500/35"
        : active
          ? "bg-ink-700 text-ink-100"
          : "text-ink-400";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${
        active
          ? "bg-ink-800 text-ink-100 shadow-[inset_2px_0_0_#f0a43a]"
          : dim
            ? "text-ink-500 hover:bg-ink-850/70 hover:text-ink-400"
            : "text-ink-300 hover:bg-ink-850 hover:text-ink-100"
      }`}
    >
      <span className={active ? "text-ember-400" : "text-ink-400 group-hover:text-ink-300"}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {typeof count === "number" && (
        <span className={`tabular-nums rounded-md px-1.5 py-0.5 text-[11px] leading-none ${badgeClass}`}>
          {count}
        </span>
      )}
    </button>
  );
}
