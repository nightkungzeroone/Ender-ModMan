pub mod apply;
pub mod catalog;
pub mod config;
pub mod finder;
pub mod forge;
pub mod honmod;
pub mod jz;
pub mod models;
pub mod win_ops;

use apply::{
    build_snapshot_ref, execute_apply, execute_unapply, recompute_in_memory, scan_workspace_opts,
    set_enabled_ci, ScannedWorkspace,
};
use config::{import_startup_settings, load_config, save_config};
use finder::{documents_juvio_dir, find_game_dir, is_game_folder};
use forge::read_image_data_uri;
use honmod::{list_honmod_filenames, read_honmod_icon_data_uri};
use models::{
    AddHonmodsResult, AppConfig, ApplyProgress, ApplyResult, CatalogInstallResult, CatalogManifest,
    CopySettingsResult, ImportStartupResult, ModProfile, ProcessStatus, WorkspaceSnapshot,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone)]
enum IconSource {
    ImageFile(PathBuf),
    Honmod(PathBuf),
    ImageThenHonmod(PathBuf, PathBuf),
}

struct AppState {
    cfg: Mutex<(AppConfig, PathBuf, bool)>,
    cached_scan: Mutex<Option<ScannedWorkspace>>,
    last_process: Mutex<ProcessStatus>,
    icon_sources: Mutex<HashMap<String, IconSource>>,
    icon_cache: Mutex<HashMap<String, Option<String>>>,
    catalog_thumb_cache: Mutex<HashMap<String, Option<String>>>,
}

fn store_scan_and_snapshot(
    state: &AppState,
    scan: ScannedWorkspace,
    cfg: &AppConfig,
    cfg_path: &Path,
    is_portable: bool,
    proc: ProcessStatus,
) -> WorkspaceSnapshot {
    let mut sources = HashMap::new();
    let forge_icon_map: HashMap<String, PathBuf> = scan
        .forge_mods
        .iter()
        .filter_map(|fm| fm.icon_path.as_ref().map(|p| (fm.app_key.clone(), p.clone())))
        .collect();
    for m in &scan.mods {
        match m.source {
            models::ModSource::Honmod => {
                if m.has_icon {
                    sources.insert(m.key.clone(), IconSource::Honmod(PathBuf::from(&m.file_path)));
                }
            }
            models::ModSource::ForgeLoose => {
                if let Some(p) = forge_icon_map.get(&m.key) {
                    sources.insert(m.key.clone(), IconSource::ImageFile(p.clone()));
                }
            }
            models::ModSource::ForgeHonmod => match (forge_icon_map.get(&m.key), m.has_icon) {
                (Some(p), true) => {
                    sources.insert(
                        m.key.clone(),
                        IconSource::ImageThenHonmod(p.clone(), PathBuf::from(&m.file_path)),
                    );
                }
                (Some(p), false) => {
                    sources.insert(m.key.clone(), IconSource::ImageFile(p.clone()));
                }
                (None, true) => {
                    sources.insert(m.key.clone(), IconSource::Honmod(PathBuf::from(&m.file_path)));
                }
                (None, false) => {}
            },
        }
    }
    *state.icon_sources.lock().unwrap() = sources;
    *state.last_process.lock().unwrap() = proc.clone();
    let snap = build_snapshot_ref(&scan, cfg, cfg_path, is_portable, proc);
    *state.cached_scan.lock().unwrap() = Some(scan);
    snap
}

async fn full_scan_async(
    state: &State<'_, AppState>,
    adopt_forge: bool,
    verify_forge_disk: bool,
) -> Result<WorkspaceSnapshot, String> {
    let (mut cfg, cfg_path, is_portable) = state.cfg.lock().unwrap().clone();
    let prev_adopted = cfg.forge_adopted;
    let (scan, updated_cfg, proc) = tauri::async_runtime::spawn_blocking(move || {
        let s = scan_workspace_opts(&mut cfg, adopt_forge, verify_forge_disk);
        let p = win_ops::process_status();
        (s, cfg, p)
    })
    .await
    .map_err(|e| format!("Scan task failed: {e}"))?;

    if updated_cfg.forge_adopted != prev_adopted {
        let _ = save_config(&updated_cfg, &cfg_path);
        *state.cfg.lock().unwrap() = (updated_cfg.clone(), cfg_path.clone(), is_portable);
    }
    Ok(store_scan_and_snapshot(
        state,
        scan,
        &updated_cfg,
        &cfg_path,
        is_portable,
        proc,
    ))
}

fn do_scan_and_snapshot(state: &AppState, adopt_forge: bool) -> WorkspaceSnapshot {
    let (mut cfg, cfg_path, is_portable) = state.cfg.lock().unwrap().clone();
    let prev_adopted = cfg.forge_adopted;
    let scan = scan_workspace_opts(&mut cfg, adopt_forge, true);
    if cfg.forge_adopted != prev_adopted {
        let _ = save_config(&cfg, &cfg_path);
        *state.cfg.lock().unwrap() = (cfg.clone(), cfg_path.clone(), is_portable);
    }
    let proc = win_ops::process_status();
    store_scan_and_snapshot(state, scan, &cfg, &cfg_path, is_portable, proc)
}

/// Instant pure-memory snapshot refresh using the cached disk scan (falls back to full scan if empty).
fn fast_snapshot(state: &AppState) -> WorkspaceSnapshot {
    let (cfg, cfg_path, is_portable) = state.cfg.lock().unwrap().clone();
    let proc = state.last_process.lock().unwrap().clone();
    let mut cache_guard = state.cached_scan.lock().unwrap();
    if let Some(ref mut scan) = *cache_guard {
        recompute_in_memory(scan, &cfg);
        return build_snapshot_ref(scan, &cfg, &cfg_path, is_portable, proc);
    }
    drop(cache_guard);
    do_scan_and_snapshot(state, false)
}

#[tauri::command]
async fn get_workspace(
    state: State<'_, AppState>,
    clear_icon_cache: Option<bool>,
) -> Result<WorkspaceSnapshot, String> {
    if clear_icon_cache.unwrap_or(false) {
        state.icon_cache.lock().unwrap().clear();
    }
    full_scan_async(&state, true, true).await
}

#[tauri::command]
async fn get_process_status(state: State<'_, AppState>) -> Result<ProcessStatus, String> {
    let proc = tauri::async_runtime::spawn_blocking(win_ops::process_status)
        .await
        .map_err(|e| format!("Process check failed: {e}"))?;
    *state.last_process.lock().unwrap() = proc.clone();
    Ok(proc)
}

#[tauri::command]
fn set_mod_enabled(state: State<'_, AppState>, key: String, enabled: bool) -> Result<WorkspaceSnapshot, String> {
    {
        let mut g = state.cfg.lock().unwrap();
        set_enabled_ci(&mut g.0.enabled_mods, &key, enabled);
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn set_mods_enabled_batch(
    state: State<'_, AppState>,
    keys: Vec<String>,
    enabled: bool,
) -> Result<WorkspaceSnapshot, String> {
    {
        let mut g = state.cfg.lock().unwrap();
        for key in keys {
            set_enabled_ci(&mut g.0.enabled_mods, &key, enabled);
        }
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn discard_pending(state: State<'_, AppState>) -> Result<WorkspaceSnapshot, String> {
    let applied_pairs: Vec<(String, bool)> = {
        let mut guard = state.cached_scan.lock().unwrap();
        if let Some(ref scan) = *guard {
            scan.mods.iter().map(|m| (m.key.clone(), m.applied)).collect()
        } else {
            let mut cfg = state.cfg.lock().unwrap().0.clone();
            let scan = scan_workspace_opts(&mut cfg, false, true);
            let pairs = scan.mods.iter().map(|m| (m.key.clone(), m.applied)).collect();
            *guard = Some(scan);
            pairs
        }
    };
    {
        let mut g = state.cfg.lock().unwrap();
        for (k, applied) in applied_pairs {
            set_enabled_ci(&mut g.0.enabled_mods, &k, applied);
        }
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigPatch {
    game_dir: Option<Option<String>>,
    language: Option<String>,
    launch_args: Option<String>,
    flexible_whitespace: Option<bool>,
    clear_filecache: Option<bool>,
    enable_forge_integration: Option<bool>,
    show_forge_required: Option<bool>,
    auto_enable_new_mods: Option<bool>,
    show_mod_versions: Option<bool>,
    view_mode: Option<String>,
    catalog_url: Option<String>,
}

#[tauri::command]
fn update_settings(state: State<'_, AppState>, patch: ConfigPatch) -> Result<WorkspaceSnapshot, String> {
    let mut clear_icons = false;
    let mut adopt_forge_on_rescan = false;
    let mut clear_catalog_thumbs = false;
    {
        let mut g = state.cfg.lock().unwrap();
        if let Some(gd) = patch.game_dir {
            if let Some(ref p) = gd {
                if !is_game_folder(Path::new(p)) {
                    return Err(
                        "Selected folder is not a valid HoN Reborn (Juvio) directory (expected bin\\juvio.exe and heroes of newerth\\resources0.jz)."
                            .to_string(),
                    );
                }
            }
            g.0.game_dir = gd;
            clear_icons = true;
            adopt_forge_on_rescan = g.0.enable_forge_integration;
        }
        if let Some(lang) = patch.language {
            g.0.language = if lang == "th" { "th".to_string() } else { "en".to_string() };
        }
        if let Some(args) = patch.launch_args {
            g.0.launch_args = args;
        }
        if let Some(fw) = patch.flexible_whitespace {
            g.0.flexible_whitespace = fw;
        }
        if let Some(cf) = patch.clear_filecache {
            g.0.clear_filecache = cf;
        }
        if let Some(efi) = patch.enable_forge_integration {
            if g.0.enable_forge_integration != efi {
                g.0.enable_forge_integration = efi;
                clear_icons = true;
                adopt_forge_on_rescan = efi;
            }
        }
        if let Some(sfr) = patch.show_forge_required {
            g.0.show_forge_required = sfr;
        }
        if let Some(ae) = patch.auto_enable_new_mods {
            g.0.auto_enable_new_mods = ae;
        }
        if let Some(sv) = patch.show_mod_versions {
            g.0.show_mod_versions = sv;
        }
        if let Some(vm) = patch.view_mode {
            g.0.view_mode = if vm == "grid" { "grid".to_string() } else { "list".to_string() };
        }
        if let Some(cu) = patch.catalog_url {
            let normalized = catalog::normalize_catalog_url(&cu)?;
            if g.0.catalog_url != normalized {
                g.0.catalog_url = normalized;
                clear_catalog_thumbs = true;
            }
        }
        save_config(&g.0, &g.1)?;
    }
    if clear_catalog_thumbs {
        state.catalog_thumb_cache.lock().unwrap().clear();
    }
    if clear_icons {
        state.icon_cache.lock().unwrap().clear();
        return Ok(do_scan_and_snapshot(&state, adopt_forge_on_rescan));
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
async fn apply_changes(
    app: AppHandle,
    state: State<'_, AppState>,
    force_rebuild_honmods: Option<bool>,
) -> Result<(ApplyResult, WorkspaceSnapshot), String> {
    let running = tauri::async_runtime::spawn_blocking(|| win_ops::process_status().game_running)
        .await
        .map_err(|e| format!("Process check failed: {e}"))?;
    if running {
        return Err("Heroes of Newerth is currently running. Close the game before applying mods.".to_string());
    }
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let force = force_rebuild_honmods.unwrap_or(false);
    let app_clone = app.clone();

    let (result, updated_cfg) = tauri::async_runtime::spawn_blocking(move || {
        let res = execute_apply(&mut cfg, force, |prog| {
            let _ = app_clone.emit("apply-progress", &prog);
        });
        (res, cfg)
    })
    .await
    .map_err(|e| format!("Apply task failed: {e}"))?;

    if result.success {
        save_config(&updated_cfg, &cfg_path)?;
        state.cfg.lock().unwrap().0 = updated_cfg;
    }

    // Fast post-apply refresh on background thread (skip redundant per-file Forge metadata re-stat since sync just ran)
    let snap = full_scan_async(&state, false, !result.success).await?;
    let _ = app.emit(
        "apply-progress",
        &ApplyProgress {
            phase: "done".to_string(),
            message: "Done.".to_string(),
            current: 100,
            total: 100,
        },
    );
    Ok((result, snap))
}

#[tauri::command]
async fn unapply_mods(
    state: State<'_, AppState>,
    also_clear_forge: bool,
) -> Result<(String, WorkspaceSnapshot), String> {
    let running = tauri::async_runtime::spawn_blocking(|| win_ops::process_status().game_running)
        .await
        .map_err(|e| format!("Process check failed: {e}"))?;
    if running {
        return Err("Heroes of Newerth is currently running. Close the game first.".to_string());
    }
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let (msg, updated_cfg) = tauri::async_runtime::spawn_blocking(move || {
        let m = execute_unapply(&mut cfg, also_clear_forge)?;
        Ok::<_, String>((m, cfg))
    })
    .await
    .map_err(|e| format!("Unapply task failed: {e}"))??;

    save_config(&updated_cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = updated_cfg;
    let snap = full_scan_async(&state, false, false).await?;
    Ok((msg, snap))
}

#[tauri::command]
async fn launch_game(state: State<'_, AppState>, restart_plain_launcher: Option<bool>) -> Result<(), String> {
    let cfg = state.cfg.lock().unwrap().0.clone();
    let restart = restart_plain_launcher.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_game_dir(cfg.game_dir.as_deref())
            .ok_or_else(|| "Game folder not found.".to_string())?;
        if restart {
            let status = win_ops::process_status();
            if status.game_running {
                return Err("Close the running game before restarting the launcher.".to_string());
            }
            if status.launcher_running {
                win_ops::close_launcher()?;
                std::thread::sleep(std::time::Duration::from_millis(300));
            }
        }
        win_ops::launch_modded(&root, &cfg.launch_args)
    })
    .await
    .map_err(|e| format!("Launch task failed: {e}"))?
}

#[tauri::command]
fn close_launcher() -> Result<(), String> {
    win_ops::close_launcher()
}

#[tauri::command]
fn close_game(force: bool) -> Result<bool, String> {
    win_ops::close_process(win_ops::GAME_EXE, force)
}

#[tauri::command]
fn open_folder(state: State<'_, AppState>, which: String, custom_path: Option<String>) -> Result<(), String> {
    let (cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    if let Some(p) = custom_path {
        let candidate = Path::new(&p);
        let canon = fs::canonicalize(candidate)
            .map_err(|_| format!("Path does not exist: {}", candidate.display()))?;
        let mut allowed_roots: Vec<PathBuf> = Vec::new();
        if let Some(root) = find_game_dir(cfg.game_dir.as_deref()) {
            if let Ok(c) = fs::canonicalize(&root) {
                allowed_roots.push(c);
            }
        }
        if let Some(docs) = documents_juvio_dir() {
            if let Ok(c) = fs::canonicalize(&docs) {
                allowed_roots.push(c);
            }
        }
        if let Some(parent) = cfg_path.parent() {
            if let Ok(c) = fs::canonicalize(parent) {
                allowed_roots.push(c);
            }
        }
        let is_allowed = allowed_roots.iter().any(|r| canon.starts_with(r));
        if !is_allowed {
            return Err("Requested path is outside allowed game and config folders.".to_string());
        }
        let canon_s = canon.to_string_lossy();
        let display_path = canon_s
            .strip_prefix(r"\\?\")
            .map(PathBuf::from)
            .unwrap_or_else(|| canon.clone());
        return win_ops::open_in_explorer(&display_path);
    }
    let target = match which.as_str() {
        "mods" => {
            let root = find_game_dir(cfg.game_dir.as_deref())
                .ok_or_else(|| "Game folder not found.".to_string())?;
            let p = root.join("extensions").join("mods");
            let _ = fs::create_dir_all(&p);
            p
        }
        "extensions" => {
            let root = find_game_dir(cfg.game_dir.as_deref())
                .ok_or_else(|| "Game folder not found.".to_string())?;
            let p = root.join("extensions");
            let _ = fs::create_dir_all(&p);
            p
        }
        "game" => find_game_dir(cfg.game_dir.as_deref())
            .ok_or_else(|| "Game folder not found.".to_string())?,
        "documents" => documents_juvio_dir()
            .ok_or_else(|| "Documents\\Juvio folder not found.".to_string())?,
        "config" => cfg_path,
        _ => return Err(format!("Unknown folder key: {which}")),
    };
    win_ops::open_in_explorer(&target)
}

#[tauri::command]
fn create_shortcut(state: State<'_, AppState>) -> Result<String, String> {
    let cfg = state.cfg.lock().unwrap().0.clone();
    let root = find_game_dir(cfg.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found.".to_string())?;
    let lnk = win_ops::create_desktop_shortcut(&root, &cfg.launch_args)?;
    Ok(lnk.to_string_lossy().to_string())
}

#[tauri::command]
fn copy_settings() -> Result<CopySettingsResult, String> {
    let docs = documents_juvio_dir().ok_or_else(|| "Documents\\Juvio not found.".to_string())?;
    win_ops::copy_vanilla_settings(&docs)
}

#[tauri::command]
fn check_honmod_collisions(state: State<'_, AppState>, paths: Vec<String>) -> Result<Vec<String>, String> {
    let cfg = state.cfg.lock().unwrap().0.clone();
    let root = find_game_dir(cfg.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found.".to_string())?;
    let mods_dir = root.join("extensions").join("mods");
    let mut existing = Vec::new();
    for raw in paths {
        let p = Path::new(&raw);
        let Some(name) = p.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.to_ascii_lowercase().ends_with(".honmod") {
            continue;
        }
        let dst = mods_dir.join(name);
        if dst.is_file() && !same_path(p, &dst) {
            existing.push(name.to_string());
        }
    }
    Ok(existing)
}

#[tauri::command]
fn add_honmods(
    state: State<'_, AppState>,
    paths: Vec<String>,
    overwrite_existing: bool,
) -> Result<(AddHonmodsResult, WorkspaceSnapshot), String> {
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let root = find_game_dir(cfg.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found.".to_string())?;
    let mods_dir = root.join("extensions").join("mods");
    fs::create_dir_all(&mods_dir).map_err(|e| format!("Cannot create mods folder: {e}"))?;

    let mut res = AddHonmodsResult {
        added: Vec::new(),
        overwritten: Vec::new(),
        skipped: Vec::new(),
        errors: Vec::new(),
    };

    let mut invalidated_keys = Vec::new();

    for raw in paths {
        let src = Path::new(&raw);
        if !src.is_file() {
            res.errors.push(format!("Not a file: {raw}"));
            continue;
        }
        let Some(name) = src.file_name().and_then(|n| n.to_str()) else {
            res.errors.push(format!("Invalid filename: {raw}"));
            continue;
        };
        if !name.to_ascii_lowercase().ends_with(".honmod") {
            res.skipped.push(name.to_string());
            continue;
        }
        let dst = mods_dir.join(name);
        if same_path(src, &dst) {
            res.skipped.push(name.to_string());
            continue;
        }
        let existed = dst.is_file();
        if existed && !overwrite_existing {
            res.skipped.push(name.to_string());
            continue;
        }
        match fs::copy(src, &dst) {
            Ok(_) => {
                let key = format!("honmod:{name}");
                invalidated_keys.push(key.clone());
                if existed {
                    res.overwritten.push(name.to_string());
                } else {
                    res.added.push(name.to_string());
                    if cfg.auto_enable_new_mods {
                        set_enabled_ci(&mut cfg.enabled_mods, &key, true);
                    }
                }
            }
            Err(e) => res.errors.push(format!("Failed copying {name}: {e}")),
        }
    }

    if !invalidated_keys.is_empty() {
        let mut cache = state.icon_cache.lock().unwrap();
        for k in invalidated_keys {
            cache.remove(&k);
        }
    }

    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    let snap = do_scan_and_snapshot(&state, false);
    Ok((res, snap))
}

fn same_path(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(ca), Ok(cb)) => ca == cb,
        _ => a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy()),
    }
}

#[tauri::command]
fn delete_local_honmod(state: State<'_, AppState>, key: String) -> Result<WorkspaceSnapshot, String> {
    if !key.starts_with("honmod:") {
        return Err("Only local .honmod files in extensions\\mods can be deleted here. Forge mods are read-only.".to_string());
    }
    let filename = catalog::sanitize_honmod_filename(&key["honmod:".len()..])?;
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let root = find_game_dir(cfg.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found.".to_string())?;
    let target = root.join("extensions").join("mods").join(&filename);
    if target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("Failed deleting {filename}: {e}"))?;
    }
    cfg.enabled_mods.remove(&key);
    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    state.icon_cache.lock().unwrap().remove(&key);
    Ok(do_scan_and_snapshot(&state, false))
}

#[tauri::command]
fn import_legacy_startup(
    state: State<'_, AppState>,
    path: String,
) -> Result<(ImportStartupResult, WorkspaceSnapshot), String> {
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let mods_dir = find_game_dir(cfg.game_dir.as_deref()).map(|r| r.join("extensions").join("mods"));
    let installed = mods_dir
        .as_ref()
        .map(|d| list_honmod_filenames(d))
        .unwrap_or_default();
    let res = import_startup_settings(Path::new(&path), &mut cfg, &installed)?;
    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    let snap = do_scan_and_snapshot(&state, false);
    Ok((res, snap))
}

fn normalize_scope(scope: Option<&str>) -> &'static str {
    match scope.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("honmod") => "honmod",
        Some("forge") => "forge",
        _ => "all",
    }
}

fn mod_in_scope(source: &models::ModSource, scope: &str) -> bool {
    match scope {
        "honmod" => matches!(source, models::ModSource::Honmod | models::ModSource::ForgeHonmod),
        "forge" => matches!(source, models::ModSource::ForgeLoose | models::ModSource::ForgeHonmod),
        _ => true,
    }
}

fn cached_mod_list(state: &AppState) -> Vec<(String, models::ModSource, bool)> {
    let mut guard = state.cached_scan.lock().unwrap();
    let cfg = state.cfg.lock().unwrap().0.clone();
    if let Some(ref mut scan) = *guard {
        recompute_in_memory(scan, &cfg);
        return scan
            .mods
            .iter()
            .map(|m| (m.key.clone(), m.source.clone(), m.enabled))
            .collect();
    }
    let mut cfg_mut = cfg;
    let scan = scan_workspace_opts(&mut cfg_mut, false, true);
    let out = scan
        .mods
        .iter()
        .map(|m| (m.key.clone(), m.source.clone(), m.enabled))
        .collect();
    *guard = Some(scan);
    out
}

#[tauri::command]
fn save_profile(
    state: State<'_, AppState>,
    name: String,
    scope: Option<String>,
) -> Result<WorkspaceSnapshot, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Set name cannot be empty.".to_string());
    }
    let scope_str = normalize_scope(scope.as_deref());
    let enabled_keys: Vec<String> = cached_mod_list(&state)
        .into_iter()
        .filter(|(_, src, en)| *en && mod_in_scope(src, scope_str))
        .map(|(k, _, _)| k)
        .collect();
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let now = chrono::Utc::now().to_rfc3339();
    let id = if let Some(existing) = cfg.profiles.iter_mut().find(|p| p.name.eq_ignore_ascii_case(trimmed)) {
        existing.scope = scope_str.to_string();
        existing.updated_at = Some(now);
        existing.enabled_keys = enabled_keys;
        existing.id.clone()
    } else {
        let new_id = format!("p-{}", chrono::Utc::now().timestamp_millis());
        cfg.profiles.push(ModProfile {
            id: new_id.clone(),
            name: trimmed.to_string(),
            scope: scope_str.to_string(),
            created_at: now.clone(),
            updated_at: Some(now),
            enabled_keys,
        });
        new_id
    };
    cfg.active_profile_id = Some(id);
    cfg.profiles.sort_by_key(|p| p.name.to_ascii_lowercase());
    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn update_profile(state: State<'_, AppState>, id: String) -> Result<WorkspaceSnapshot, String> {
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let scope_str = cfg
        .profiles
        .iter()
        .find(|p| p.id == id)
        .map(|p| normalize_scope(Some(&p.scope)).to_string())
        .ok_or_else(|| "Mod set not found.".to_string())?;
    let enabled_keys: Vec<String> = cached_mod_list(&state)
        .into_iter()
        .filter(|(_, src, en)| *en && mod_in_scope(src, &scope_str))
        .map(|(k, _, _)| k)
        .collect();
    let now = chrono::Utc::now().to_rfc3339();
    if let Some(p) = cfg.profiles.iter_mut().find(|p| p.id == id) {
        p.enabled_keys = enabled_keys;
        p.updated_at = Some(now);
    }
    cfg.active_profile_id = Some(id);
    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn rename_profile(state: State<'_, AppState>, id: String, name: String) -> Result<WorkspaceSnapshot, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Set name cannot be empty.".to_string());
    }
    {
        let mut g = state.cfg.lock().unwrap();
        if g.0.profiles.iter().any(|p| p.id != id && p.name.eq_ignore_ascii_case(trimmed)) {
            return Err("A mod set with that name already exists.".to_string());
        }
        let p = g
            .0
            .profiles
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or_else(|| "Mod set not found.".to_string())?;
        p.name = trimmed.to_string();
        p.updated_at = Some(chrono::Utc::now().to_rfc3339());
        g.0.profiles.sort_by_key(|p| p.name.to_ascii_lowercase());
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn duplicate_profile(state: State<'_, AppState>, id: String) -> Result<WorkspaceSnapshot, String> {
    {
        let mut g = state.cfg.lock().unwrap();
        let src = g
            .0
            .profiles
            .iter()
            .find(|p| p.id == id)
            .cloned()
            .ok_or_else(|| "Mod set not found.".to_string())?;
        let mut candidate = format!("{} (Copy)", src.name);
        let mut n = 2usize;
        while g.0.profiles.iter().any(|p| p.name.eq_ignore_ascii_case(&candidate)) {
            candidate = format!("{} (Copy {n})", src.name);
            n += 1;
        }
        let now = chrono::Utc::now().to_rfc3339();
        g.0.profiles.push(ModProfile {
            id: format!("p-{}", chrono::Utc::now().timestamp_millis()),
            name: candidate,
            scope: src.scope,
            created_at: now.clone(),
            updated_at: Some(now),
            enabled_keys: src.enabled_keys,
        });
        g.0.profiles.sort_by_key(|p| p.name.to_ascii_lowercase());
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn load_profile(state: State<'_, AppState>, id: String) -> Result<WorkspaceSnapshot, String> {
    let (mut cfg, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let profile = cfg
        .profiles
        .iter()
        .find(|p| p.id == id)
        .cloned()
        .ok_or_else(|| "Mod set not found.".to_string())?;
    let scope_str = normalize_scope(Some(&profile.scope));
    let wanted: std::collections::HashSet<String> = profile
        .enabled_keys
        .iter()
        .map(|k| k.to_ascii_lowercase())
        .collect();
    for (key, src, _) in cached_mod_list(&state) {
        if !mod_in_scope(&src, scope_str) {
            continue;
        }
        set_enabled_ci(
            &mut cfg.enabled_mods,
            &key,
            wanted.contains(&key.to_ascii_lowercase()),
        );
    }
    cfg.active_profile_id = Some(id);
    save_config(&cfg, &cfg_path)?;
    state.cfg.lock().unwrap().0 = cfg;
    Ok(fast_snapshot(&state))
}

#[tauri::command]
fn delete_profile(state: State<'_, AppState>, id: String) -> Result<WorkspaceSnapshot, String> {
    {
        let mut g = state.cfg.lock().unwrap();
        g.0.profiles.retain(|p| p.id != id);
        if g.0.active_profile_id.as_deref() == Some(&id) {
            g.0.active_profile_id = None;
        }
        save_config(&g.0, &g.1)?;
    }
    Ok(fast_snapshot(&state))
}

#[tauri::command]
async fn get_mod_icons(
    state: State<'_, AppState>,
    keys: Vec<String>,
) -> Result<HashMap<String, Option<String>>, String> {
    let mut out = HashMap::new();
    let mut missing: Vec<(String, IconSource)> = Vec::new();
    {
        let cache = state.icon_cache.lock().unwrap();
        let sources = state.icon_sources.lock().unwrap();
        for k in keys {
            if let Some(cached) = cache.get(&k) {
                out.insert(k, cached.clone());
            } else if let Some(src) = sources.get(&k) {
                missing.push((k, src.clone()));
            } else {
                out.insert(k, None);
            }
        }
    }
    if missing.is_empty() {
        return Ok(out);
    }
    let loaded = tauri::async_runtime::spawn_blocking(move || {
        missing
            .into_iter()
            .map(|(k, src)| {
                let uri = match src {
                    IconSource::ImageFile(p) => read_image_data_uri(&p),
                    IconSource::Honmod(p) => read_honmod_icon_data_uri(&p),
                    IconSource::ImageThenHonmod(img, hm) => {
                        read_image_data_uri(&img).or_else(|| read_honmod_icon_data_uri(&hm))
                    }
                };
                (k, uri)
            })
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|e| format!("Icon load failed: {e}"))?;

    let mut cache = state.icon_cache.lock().unwrap();
    for (k, uri) in loaded {
        cache.insert(k.clone(), uri.clone());
        out.insert(k, uri);
    }
    Ok(out)
}

#[tauri::command]
async fn fetch_catalog(
    state: State<'_, AppState>,
    url: Option<String>,
) -> Result<CatalogManifest, String> {
    let target = match url {
        Some(u) if !u.trim().is_empty() => u,
        _ => state.cfg.lock().unwrap().0.catalog_url.clone(),
    };
    catalog::fetch_catalog(&target).await
}

#[tauri::command]
async fn get_catalog_thumbnail(
    state: State<'_, AppState>,
    url: String,
) -> Result<Option<String>, String> {
    let key = url.trim().to_string();
    if key.is_empty() {
        return Ok(None);
    }
    if let Some(cached) = state.catalog_thumb_cache.lock().unwrap().get(&key) {
        return Ok(cached.clone());
    }
    let res = catalog::fetch_thumbnail_data_uri(&key).await.ok();
    state
        .catalog_thumb_cache
        .lock()
        .unwrap()
        .insert(key, res.clone());
    Ok(res)
}

#[tauri::command]
async fn download_catalog_mod(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    download_url: String,
    file_name: String,
    expected_sha256: Option<String>,
    replace_keys: Option<Vec<String>>,
) -> Result<(CatalogInstallResult, WorkspaceSnapshot), String> {
    let (cfg_snapshot, cfg_path, _) = state.cfg.lock().unwrap().clone();
    let root = find_game_dir(cfg_snapshot.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found. Select your HoN Reborn folder first.".to_string())?;
    let mods_dir = root.join("extensions").join("mods");

    let app_clone = app.clone();
    let (mut result, tmp_path) = catalog::download_and_stage_honmod(
        &id,
        &download_url,
        &file_name,
        expected_sha256.as_deref(),
        &mods_dir,
        |prog| {
            let _ = app_clone.emit("catalog-download-progress", &prog);
        },
    )
    .await?;

    let dst_path = mods_dir.join(&result.file_name);
    if let Err(e) = catalog::commit_staged_file(&tmp_path, &dst_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(e);
    }

    let new_key = result.key.clone();
    let mut preserved_enabled = false;
    let mut replaced_files = Vec::new();
    let mut invalidated_keys = vec![new_key.clone()];

    {
        let mut g = state.cfg.lock().unwrap();
        // Check if this exact filename was already enabled
        if g.0
            .enabled_mods
            .iter()
            .any(|(k, &v)| k.eq_ignore_ascii_case(&new_key) && v)
        {
            preserved_enabled = true;
        }

        // Remove superseded old local .honmod files (e.g. HealthBarPlusV2_3.honmod -> V2_5.honmod)
        for old_key in replace_keys.unwrap_or_default() {
            if !old_key.starts_with("honmod:") || old_key.eq_ignore_ascii_case(&new_key) {
                continue;
            }
            let Ok(old_name) = catalog::sanitize_honmod_filename(&old_key["honmod:".len()..]) else {
                continue;
            };
            let was_enabled = g
                .0
                .enabled_mods
                .iter()
                .any(|(k, &v)| k.eq_ignore_ascii_case(&old_key) && v);
            if was_enabled {
                preserved_enabled = true;
            }
            let old_path = mods_dir.join(&old_name);
            if old_path.is_file() {
                if fs::remove_file(&old_path).is_ok() {
                    replaced_files.push(old_name);
                }
            }
            g.0.enabled_mods.retain(|k, _| !k.eq_ignore_ascii_case(&old_key));
            // Migrate saved Mod Set references to the updated filename
            for profile in &mut g.0.profiles {
                let mut had_old = false;
                profile.enabled_keys.retain(|k| {
                    if k.eq_ignore_ascii_case(&old_key) {
                        had_old = true;
                        false
                    } else {
                        true
                    }
                });
                if had_old
                    && !profile
                        .enabled_keys
                        .iter()
                        .any(|k| k.eq_ignore_ascii_case(&new_key))
                {
                    profile.enabled_keys.push(new_key.clone());
                }
            }
            invalidated_keys.push(old_key);
        }

        let should_enable = preserved_enabled || g.0.auto_enable_new_mods;
        if should_enable {
            set_enabled_ci(&mut g.0.enabled_mods, &new_key, true);
        }
        result.enabled = should_enable;
        result.replaced_files = replaced_files;
        save_config(&g.0, &cfg_path)?;
    }

    {
        let mut cache = state.icon_cache.lock().unwrap();
        for k in invalidated_keys {
            cache.remove(&k);
        }
    }

    let snap = full_scan_async(&state, false, false).await?;
    let _ = app.emit(
        "catalog-download-progress",
        &models::CatalogDownloadProgress {
            id,
            file_name: result.file_name.clone(),
            phase: "done".to_string(),
            downloaded_bytes: result.size_bytes,
            total_bytes: Some(result.size_bytes),
        },
    );
    Ok((result, snap))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (cfg, cfg_path, is_portable) = load_config();
    let app_state = AppState {
        cfg: Mutex::new((cfg, cfg_path, is_portable)),
        cached_scan: Mutex::new(None),
        last_process: Mutex::new(ProcessStatus::default()),
        icon_sources: Mutex::new(HashMap::new()),
        icon_cache: Mutex::new(HashMap::new()),
        catalog_thumb_cache: Mutex::new(HashMap::new()),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            get_workspace,
            get_process_status,
            set_mod_enabled,
            set_mods_enabled_batch,
            discard_pending,
            update_settings,
            apply_changes,
            unapply_mods,
            launch_game,
            close_launcher,
            close_game,
            open_folder,
            create_shortcut,
            copy_settings,
            check_honmod_collisions,
            add_honmods,
            delete_local_honmod,
            import_legacy_startup,
            save_profile,
            update_profile,
            rename_profile,
            duplicate_profile,
            load_profile,
            delete_profile,
            get_mod_icons,
            fetch_catalog,
            get_catalog_thumbnail,
            download_catalog_mod,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ender ModMan");
}
