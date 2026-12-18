use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const DEFAULT_LAUNCH_ARGS: &str = "-mod \"heroes of newerth;extensions\"";
pub const OLD_WE_FORGE_ARGS: &str = "-mod \"heroes of newerth;we-forge;extensions\"";
pub const CONFIG_FILE_NAME: &str = "ender-modman.json";
pub const LEGACY_CONFIG_FILE_NAME: &str = "worldender-modman.json";
/// Default HTTPS URL for the on-demand Ender Mods catalog (`catalog.json`).
pub const DEFAULT_CATALOG_URL: &str =
    "https://github.com/nightkungzeroone/ender-mods/releases/latest/download/catalog.json";
/// Bump whenever the `resources0.jz` container format changes so existing installs rebuild once on Apply.
pub const ARCHIVE_FORMAT_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ModSource {
    Honmod,
    ForgeLoose,
    ForgeHonmod,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PendingState {
    None,
    Enable,
    Disable,
    Update,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ModRef {
    pub name: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedHonmodRecord {
    pub name: String,
    pub version: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub mtime_ticks: i64,
}

fn default_profile_scope() -> String {
    "all".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModProfile {
    pub id: String,
    pub name: String,
    #[serde(default = "default_profile_scope")]
    pub scope: String, // "all" | "honmod" | "forge"
    pub created_at: String,
    #[serde(default)]
    pub updated_at: Option<String>,
    pub enabled_keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub game_dir: Option<String>,
    pub language: String,
    pub launch_args: String,
    pub flexible_whitespace: bool,
    pub clear_filecache: bool,
    pub enable_forge_integration: bool,
    pub show_forge_required: bool,
    pub auto_enable_new_mods: bool,
    pub show_mod_versions: bool,
    pub view_mode: String,
    pub enabled_mods: BTreeMap<String, bool>,
    pub applied_honmods: BTreeMap<String, AppliedHonmodRecord>,
    pub last_applied_game_ver: Option<String>,
    pub last_applied_manifest: Option<String>,
    pub last_applied_at: Option<String>,
    #[serde(default)]
    pub archive_format_version: u32,
    pub profiles: Vec<ModProfile>,
    pub active_profile_id: Option<String>,
    pub forge_adopted: bool,
    #[serde(default = "default_catalog_url")]
    pub catalog_url: String,
}

fn default_catalog_url() -> String {
    DEFAULT_CATALOG_URL.to_string()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            game_dir: None,
            language: "en".to_string(),
            launch_args: DEFAULT_LAUNCH_ARGS.to_string(),
            flexible_whitespace: false,
            clear_filecache: true,
            enable_forge_integration: false,
            show_forge_required: false,
            auto_enable_new_mods: false,
            show_mod_versions: true,
            view_mode: "list".to_string(),
            enabled_mods: BTreeMap::new(),
            applied_honmods: BTreeMap::new(),
            last_applied_game_ver: None,
            last_applied_manifest: None,
            last_applied_at: None,
            archive_format_version: 0,
            profiles: Vec::new(),
            active_profile_id: None,
            forge_adopted: false,
            catalog_url: DEFAULT_CATALOG_URL.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModEntry {
    pub key: String,
    pub source: ModSource,
    pub forge_folder: Option<String>,
    pub forge_category: Option<String>,
    pub required: bool,
    pub filename: Option<String>,
    pub file_path: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub date: String,
    pub description: String,
    pub weblink: String,
    pub application: String,
    pub appversion: String,
    pub mmversion: String,
    pub update_check_url: String,
    pub compatible_game: bool,
    pub parse_error: Option<String>,
    pub has_icon: bool,
    pub size_bytes: u64,
    pub file_count: usize,
    pub missing_files: usize,
    pub blocked_files: usize,
    pub enabled: bool,
    pub applied: bool,
    pub modified_since_apply: bool,
    pub pending: PendingState,
    pub requirements: Vec<ModRef>,
    pub incompatibilities: Vec<ModRef>,
    pub apply_before: Vec<String>,
    pub apply_after: Vec<String>,
    pub touched_files: Vec<String>,
    pub edit_count: usize,
    pub copy_count: usize,
    pub duplicate_of_local: bool,
    pub overridden_by: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissingRequirement {
    pub mod_key: String,
    pub mod_name: String,
    pub required_name: String,
    pub required_version: Option<String>,
    pub candidate_key: Option<String>,
    pub found_version: Option<String>,
    pub reason: String, // "missing" | "disabled" | "version"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncompatibilityIssue {
    pub mod_a_key: String,
    pub mod_a_name: String,
    pub mod_b_key: String,
    pub mod_b_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileOverlap {
    pub file_path: String,
    pub mod_names: Vec<String>,
    pub mod_keys: Vec<String>,
    pub kind: String, // "copy" | "edit" | "mixed" | "forge"
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ValidationReport {
    pub missing_requirements: Vec<MissingRequirement>,
    pub incompatibilities: Vec<IncompatibilityIssue>,
    pub file_overlaps: Vec<FileOverlap>,
    pub order_cycle: Option<String>,
    pub apply_order: Vec<String>,
    pub pending_enable: usize,
    pub pending_disable: usize,
    pub pending_update: usize,
    pub total_pending: usize,
    pub blocking_errors: usize,
    pub honmod_needs_apply: bool,
    pub forge_needs_apply: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStatus {
    pub game_running: bool,
    pub launcher_running: bool,
    pub plain_launcher_open: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub config: AppConfig,
    pub config_path: String,
    pub is_portable: bool,
    pub game_dir: Option<String>,
    pub game_dir_valid: bool,
    pub mods_dir: Option<String>,
    pub extensions_dir: Option<String>,
    pub documents_juvio_dir: Option<String>,
    pub game_version: Option<String>,
    pub game_branch: Option<String>,
    pub game_manifest_id: Option<String>,
    pub game_updated_since_apply: bool,
    pub resources_jz_exists: bool,
    pub resources_jz_size: u64,
    pub resources_jz_mtime: Option<String>,
    pub forge_detected: bool,
    pub forge_removed_keys: Vec<String>,
    pub stale_we_forge_count: usize,
    pub has_startup_settings_beside_exe: Option<String>,
    pub has_vanilla_settings: bool,
    pub has_extensions_settings: bool,
    pub mods: Vec<ModEntry>,
    pub validation: ValidationReport,
    pub process: ProcessStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyProgress {
    pub phase: String,
    pub message: String,
    pub current: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhitespaceFallback {
    pub mod_name: String,
    pub file: String,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ApplyResult {
    pub success: bool,
    pub duration_ms: u128,
    pub honmod_applied: usize,
    pub honmod_entries_written: usize,
    pub resources_jz_size: u64,
    pub forge_copied: usize,
    pub forge_removed: usize,
    pub forge_unchanged: usize,
    pub we_forge_cleaned: usize,
    pub cache_cleared: usize,
    pub whitespace_fallbacks: Vec<WhitespaceFallback>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
    pub log: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportStartupResult {
    pub imported_count: usize,
    pub matched_installed: usize,
    pub missing_files: Vec<String>,
    pub imported_launch_args: Option<String>,
    pub imported_game_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddHonmodsResult {
    pub added: Vec<String>,
    pub overwritten: Vec<String>,
    pub skipped: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopySettingsResult {
    pub files_copied: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogAppRelease {
    pub version: String,
    pub download_url: String,
    #[serde(default)]
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModEntry {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub mod_name: Option<String>,
    pub version: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub changelog: String,
    pub file_name: String,
    #[serde(default)]
    pub size_bytes: u64,
    #[serde(default)]
    pub sha256: String,
    pub download_url: String,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub previews: Vec<String>,
    #[serde(default)]
    pub web_url: Option<String>,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub game_version: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub requirements: Vec<String>,
    #[serde(default)]
    pub featured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogManifest {
    #[serde(default = "default_catalog_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub source_host: Option<String>,
    #[serde(default)]
    pub app: Option<CatalogAppRelease>,
    #[serde(default)]
    pub mods: Vec<CatalogModEntry>,
}

fn default_catalog_schema_version() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDownloadProgress {
    pub id: String,
    pub file_name: String,
    pub phase: String, // "downloading" | "verifying" | "installing" | "done"
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogInstallResult {
    pub id: String,
    pub key: String,
    pub file_name: String,
    pub mod_name: String,
    pub version: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub sha256_verified: bool,
    pub replaced_files: Vec<String>,
    pub enabled: bool,
}
