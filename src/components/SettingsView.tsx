import {
  Copy,
  FileUp,
  FolderCog,
  FolderOpen,
  FolderSearch,
  Keyboard,
  Link2,
  RefreshCw,
  Rocket,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_CATALOG_URL } from "../api";
import { t } from "../i18n";
import type { ConfigPatch, WorkspaceSnapshot } from "../types";
import { ToggleSwitch } from "./ToggleSwitch";
import { WorkspaceHeader } from "./WorkspaceHeader";

const DEFAULT_LAUNCH_ARGS = '-mod "heroes of newerth;extensions"';

export type SettingsTab = "general" | "engine" | "launch" | "hotkeys";

interface SettingsViewProps {
  snap: WorkspaceSnapshot;
  busy: boolean;
  initialTab?: SettingsTab;
  onUpdate: (patch: ConfigPatch) => void;
  onPickGameDir: () => void;
  onOpenFolder: (which: string) => void;
  onImportLegacy: () => void;
  onCreateShortcut: () => void;
  onCopySettings: () => void;
  onForceRebuild: () => void;
}

export function SettingsView({
  snap,
  busy,
  initialTab = "general",
  onUpdate,
  onPickGameDir,
  onOpenFolder,
  onImportLegacy,
  onCreateShortcut,
  onCopySettings,
  onForceRebuild,
}: SettingsViewProps) {
  const lang = snap.config.language;
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [argsDraft, setArgsDraft] = useState(snap.config.launchArgs);
  const [catalogDraft, setCatalogDraft] = useState(snap.config.catalogUrl);
  const tabRefs = useRef<Record<SettingsTab, HTMLButtonElement | null>>({
    general: null,
    engine: null,
    launch: null,
    hotkeys: null,
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setArgsDraft(snap.config.launchArgs);
  }, [snap.config.launchArgs]);

  useEffect(() => {
    setCatalogDraft(snap.config.catalogUrl);
  }, [snap.config.catalogUrl]);

  const argsDirty = argsDraft.trim() !== snap.config.launchArgs.trim();
  const catalogTrimmed = snap.config.catalogUrl.trim();
  const catalogDirty = catalogDraft.trim() !== catalogTrimmed;
  const catalogIsDefault = catalogTrimmed.toLowerCase() === DEFAULT_CATALOG_URL.toLowerCase();
  const catalogIsEmpty = catalogTrimmed.length === 0;
  let catalogCustomHost = "";
  if (!catalogIsDefault && !catalogIsEmpty) {
    try {
      catalogCustomHost = new URL(catalogTrimmed).host;
    } catch {
      catalogCustomHost = catalogTrimmed;
    }
  }

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: "general", label: t(lang, "settingsTabGeneral"), icon: <FolderCog className="size-3.5" /> },
    { id: "engine", label: t(lang, "settingsTabEngine"), icon: <SlidersHorizontal className="size-3.5" /> },
    { id: "launch", label: t(lang, "settingsTabLaunch"), icon: <Rocket className="size-3.5" /> },
    { id: "hotkeys", label: t(lang, "settingsTabHotkeys"), icon: <Keyboard className="size-3.5" /> },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = tabs[nextIdx].id;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
    tabRefs.current[nextTab]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const shortcuts = [
    ["Ctrl + K", t(lang, "searchPlaceholder").replace("...", "")],
    ["Ctrl + F", t(lang, "openModsFolder")],
    ["Ctrl + S", t(lang, "apply")],
    ["Ctrl + Alt + S", t(lang, "applyAndPlay")],
    ["Ctrl + Shift + S", t(lang, "unapply")],
    ["Ctrl + Shift + E", t(lang, "enableAll")],
    ["Ctrl + Shift + D", t(lang, "disableAll")],
    ["F5", t(lang, "refresh")],
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkspaceHeader
        icon={<Settings className="size-4.5" />}
        title={t(lang, "settingsTitle")}
        badge={
          snap.isPortable ? (
            <span className="rounded-full bg-arcane-400/12 px-2 py-0.5 text-[10px] font-semibold text-arcane-300">
              {t(lang, "portableBadge")}
            </span>
          ) : undefined
        }
        actions={
          <button
            type="button"
            onClick={() => onOpenFolder("config")}
            title={snap.configPath}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs font-medium text-ink-300 transition hover:border-ink-700 hover:bg-ink-850 hover:text-ink-100"
          >
            <FolderOpen className="size-3.5 text-ember-400" />
            {t(lang, "openConfig")}
          </button>
        }
      />

      {/* Single-row underline tab bar */}
      <div className="shrink-0 border-b border-ink-800 bg-ink-925/55 px-6">
        <div
          role="tablist"
          aria-label={t(lang, "settingsTitle")}
          className="scroller flex items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`settings-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="we-tab"
              >
                <span aria-hidden="true" className={selected ? "text-ember-400" : "text-ink-500"}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab panels (no padding/border on role="tabpanel" element itself) */}
      <main className="scroller flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl pb-6">
          {/* Tab 1: General & Paths */}
          <div
            role="tabpanel"
            aria-labelledby="settings-tab-general"
            hidden={activeTab !== "general"}
          >
            <div className="space-y-5">
              <Section title={t(lang, "secPaths")}>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-200">{t(lang, "gameDirLabel")}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="selectable min-w-0 flex-1 truncate rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 font-mono text-[11px] text-ink-200">
                      {snap.gameDir || "—"}
                    </code>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onPickGameDir}
                      className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-100 hover:bg-ink-800"
                    >
                      <FolderSearch className="size-3.5 text-ember-400" />
                      {t(lang, "change")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdate({ gameDir: null })}
                      className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs font-medium text-ink-300 hover:border-ink-700 hover:text-ink-100"
                    >
                      {t(lang, "autoDetect")}
                    </button>
                    <button
                      type="button"
                      disabled={!snap.gameDirValid}
                      onClick={() => onOpenFolder("game")}
                      className="grid size-8.5 place-items-center rounded-lg border border-ink-800 bg-ink-900 text-ink-300 hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
                      title={t(lang, "open")}
                      aria-label={t(lang, "open")}
                    >
                      <FolderOpen className="size-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 border-t border-ink-800/80 pt-3 text-[11px] sm:grid-cols-2">
                  <PathRow
                    label="extensions\mods"
                    value={snap.modsDir}
                    onOpen={() => onOpenFolder("mods")}
                    openLabel={t(lang, "open")}
                  />
                  <PathRow
                    label="Documents\Juvio"
                    value={snap.documentsJuvioDir}
                    onOpen={() => onOpenFolder("documents")}
                    openLabel={t(lang, "open")}
                  />
                </div>
              </Section>

              <Section title={t(lang, "secCatalog")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-ink-100">
                    <span
                      className={`size-2 rounded-full ${
                        catalogIsDefault
                          ? "bg-moss-400"
                          : catalogIsEmpty
                            ? "bg-ink-500"
                            : "bg-ember-400"
                      }`}
                    />
                    <span>
                      {catalogIsDefault
                        ? t(lang, "catalogSourceOfficial")
                        : catalogIsEmpty
                          ? t(lang, "catalogSourceDisabled")
                          : `${t(lang, "catalogSourceCustom")}: ${catalogCustomHost}`}
                    </span>
                  </div>
                  {!catalogIsDefault && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setCatalogDraft(DEFAULT_CATALOG_URL);
                        onUpdate({ catalogUrl: DEFAULT_CATALOG_URL });
                      }}
                      className="h-8 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs text-ink-300 hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
                    >
                      {t(lang, "reset")}
                    </button>
                  )}
                </div>

                <details className="acc rounded-xl border border-ink-800/85 bg-ink-950/55 px-3.5 py-2.5 text-xs">
                  <summary className="cursor-pointer font-medium text-ink-300 hover:text-ink-100">
                    {t(lang, "catalogAdvancedToggle")}
                  </summary>
                  <div className="space-y-2 pt-3 pb-0.5">
                    <label htmlFor="catalog-url" className="block text-xs font-medium text-ink-200">
                      {t(lang, "catalogUrlLabel")}
                    </label>
                    <p className="text-xs leading-relaxed text-ink-400">{t(lang, "catalogUrlDesc")}</p>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      <input
                        id="catalog-url"
                        type="text"
                        value={catalogDraft}
                        onChange={(e) => setCatalogDraft(e.target.value)}
                        placeholder={t(lang, "catalogUrlPlaceholder")}
                        className="selectable h-9 min-w-[240px] flex-1 rounded-lg border border-ink-800 bg-ink-900 px-3 font-mono text-xs text-ink-100 placeholder:text-ink-500 focus:border-ember-500/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={catalogDraft.trim().toLowerCase() === DEFAULT_CATALOG_URL.toLowerCase()}
                        onClick={() => {
                          setCatalogDraft(DEFAULT_CATALOG_URL);
                          onUpdate({ catalogUrl: DEFAULT_CATALOG_URL });
                        }}
                        className="h-9 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs text-ink-300 hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
                      >
                        {t(lang, "reset")}
                      </button>
                      <button
                        type="button"
                        disabled={!catalogDirty || busy}
                        onClick={() => onUpdate({ catalogUrl: catalogDraft.trim() })}
                        className="ember-btn h-9 rounded-lg px-3.5 text-xs font-bold"
                      >
                        {t(lang, "save")}
                      </button>
                    </div>
                  </div>
                </details>
              </Section>

              <Section title={t(lang, "secLibrary")}>
                <ToggleRow
                  label={t(lang, "autoEnableLabel")}
                  checked={snap.config.autoEnableNewMods}
                  onChange={(v) => onUpdate({ autoEnableNewMods: v })}
                />
                <ToggleRow
                  label={t(lang, "showVersionsLabel")}
                  checked={snap.config.showModVersions}
                  onChange={(v) => onUpdate({ showModVersions: v })}
                  bordered
                />
                <ActionRow
                  label={t(lang, "importLegacyLabel")}
                  desc={t(lang, "importLegacyDesc")}
                  bordered
                >
                  <button
                    type="button"
                    disabled={busy || !snap.gameDirValid}
                    onClick={onImportLegacy}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-100 hover:bg-ink-800 disabled:opacity-40"
                  >
                    <FileUp className="size-3.5 text-ember-400" />
                    {t(lang, "chooseFile")}
                  </button>
                </ActionRow>
              </Section>
            </div>
          </div>

          {/* Tab 2: Apply & Forge */}
          <div
            role="tabpanel"
            aria-labelledby="settings-tab-engine"
            hidden={activeTab !== "engine"}
          >
            <div className="space-y-5">
              <Section title={t(lang, "secEngine")}>
                <ToggleRow
                  label={t(lang, "flexWsLabel")}
                  desc={t(lang, "flexWsDesc")}
                  checked={snap.config.flexibleWhitespace}
                  onChange={(v) => onUpdate({ flexibleWhitespace: v })}
                />
                <ToggleRow
                  label={t(lang, "clearCacheLabel")}
                  desc={t(lang, "clearCacheDesc")}
                  checked={snap.config.clearFilecache}
                  onChange={(v) => onUpdate({ clearFilecache: v })}
                  bordered
                />
                <ActionRow
                  label={t(lang, "forceRebuildLabel")}
                  desc={t(lang, "forceRebuildDesc")}
                  bordered
                >
                  <button
                    type="button"
                    disabled={busy || !snap.gameDirValid || snap.process.gameRunning}
                    onClick={onForceRebuild}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ember-500/45 bg-ember-500/12 px-3 text-xs font-semibold text-ember-300 hover:bg-ember-500/20 disabled:opacity-40"
                  >
                    <RefreshCw className="size-3.5" />
                    {t(lang, "rebuildNow")}
                  </button>
                </ActionRow>
              </Section>

              <Section title={t(lang, "secForge")}>
                <ToggleRow
                  label={t(lang, "enableForgeLabel")}
                  desc={t(lang, "enableForgeDesc")}
                  checked={snap.config.enableForgeIntegration}
                  onChange={(v) => onUpdate({ enableForgeIntegration: v })}
                  tone="arcane"
                />
                {snap.config.enableForgeIntegration && (
                  <ToggleRow
                    label={t(lang, "showReqLabel")}
                    desc={t(lang, "showReqDesc")}
                    checked={snap.config.showForgeRequired}
                    onChange={(v) => onUpdate({ showForgeRequired: v })}
                    tone="blood"
                    bordered
                  />
                )}
              </Section>
            </div>
          </div>

          {/* Tab 3: Launch & Shortcuts */}
          <div
            role="tabpanel"
            aria-labelledby="settings-tab-launch"
            hidden={activeTab !== "launch"}
          >
            <div className="space-y-5">
              <Section title={t(lang, "secLaunch")}>
                <div className="space-y-2">
                  <label htmlFor="launch-args" className="block text-xs font-medium text-ink-200">
                    {t(lang, "launchArgsLabel")}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="launch-args"
                      type="text"
                      value={argsDraft}
                      onChange={(e) => setArgsDraft(e.target.value)}
                      className="selectable h-9 min-w-[240px] flex-1 rounded-lg border border-ink-800 bg-ink-950 px-3 font-mono text-xs text-ember-400 focus:border-ember-500/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={argsDraft === DEFAULT_LAUNCH_ARGS}
                      onClick={() => {
                        setArgsDraft(DEFAULT_LAUNCH_ARGS);
                        onUpdate({ launchArgs: DEFAULT_LAUNCH_ARGS });
                      }}
                      className="h-9 rounded-lg border border-ink-800 bg-ink-900 px-3 text-xs text-ink-300 hover:border-ink-700 hover:text-ink-100 disabled:opacity-40"
                    >
                      {t(lang, "reset")}
                    </button>
                    <button
                      type="button"
                      disabled={!argsDirty || busy}
                      onClick={() => onUpdate({ launchArgs: argsDraft.trim() || DEFAULT_LAUNCH_ARGS })}
                      className="ember-btn h-9 rounded-lg px-3.5 text-xs font-bold"
                    >
                      {t(lang, "save")}
                    </button>
                  </div>
                </div>

                <ActionRow
                  label={t(lang, "shortcutLabel")}
                  desc={t(lang, "shortcutDesc")}
                  bordered
                >
                  <button
                    type="button"
                    disabled={busy || !snap.gameDirValid}
                    onClick={onCreateShortcut}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-100 hover:bg-ink-800 disabled:opacity-40"
                  >
                    <Link2 className="size-3.5 text-ember-400" />
                    {t(lang, "createShortcut")}
                  </button>
                </ActionRow>

                <ActionRow
                  label={t(lang, "copySettingsLabel")}
                  desc={t(lang, "copySettingsDesc")}
                  bordered
                >
                  <button
                    type="button"
                    disabled={busy || !snap.hasVanillaSettings}
                    onClick={onCopySettings}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 text-xs font-medium text-ink-100 hover:bg-ink-800 disabled:opacity-40"
                  >
                    <Copy className="size-3.5 text-ember-400" />
                    {t(lang, "copySettingsBtn")}
                  </button>
                </ActionRow>
              </Section>
            </div>
          </div>

          {/* Tab 4: Hotkeys */}
          <div
            role="tabpanel"
            aria-labelledby="settings-tab-hotkeys"
            tabIndex={activeTab === "hotkeys" ? 0 : undefined}
            hidden={activeTab !== "hotkeys"}
          >
            <Section title={t(lang, "secShortcuts")}>
              <div className="divide-y divide-ink-800/75 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/55">
                {shortcuts.map(([keys, desc]) => (
                  <div
                    key={keys}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                  >
                    <span className="truncate text-ink-200">{desc}</span>
                    <kbd className="shrink-0 rounded-md border border-ink-700 bg-ink-900 px-2 py-0.5 font-mono text-[11px] font-medium text-ember-300">
                      {keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        </div>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3.5 rounded-2xl border border-ink-800 bg-ink-900/90 p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-ember-400">{title}</h2>
      {children}
    </section>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
  bordered,
  tone = "ember",
}: {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  bordered?: boolean;
  tone?: "ember" | "arcane" | "blood";
}) {
  return (
    <div
      className={`flex items-start justify-between gap-4 ${
        bordered ? "border-t border-ink-800/80 pt-3.5" : ""
      }`}
    >
      <div className="space-y-1">
        <div className="text-[13px] font-medium text-ink-100">{label}</div>
        {desc && <p className="text-xs leading-relaxed text-ink-400">{desc}</p>}
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} label={label} tone={tone} />
    </div>
  );
}

function ActionRow({
  label,
  desc,
  bordered,
  children,
}: {
  label: string;
  desc?: string;
  bordered?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 ${
        bordered ? "border-t border-ink-800/80 pt-3.5" : ""
      }`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-[13px] font-medium text-ink-100">{label}</div>
        {desc && <p className="text-xs leading-relaxed text-ink-400">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function PathRow({
  label,
  value,
  onOpen,
  openLabel,
}: {
  label: string;
  value: string | null;
  onOpen: () => void;
  openLabel: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-ink-800/70 bg-ink-950/60 px-2.5 py-2">
      <div className="min-w-0">
        <div className="font-mono text-[10px] text-ink-400">{label}</div>
        <div className="selectable truncate font-mono text-[10px] text-ink-300" title={value || ""}>
          {value || "—"}
        </div>
      </div>
      {value && (
        <button
          type="button"
          onClick={onOpen}
          className="shrink-0 rounded border border-ink-800 px-2 py-1 text-[10px] text-ink-300 hover:border-ink-700 hover:text-ink-100"
        >
          {openLabel}
        </button>
      )}
    </div>
  );
}
