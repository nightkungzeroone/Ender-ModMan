use crate::finder::{file_mtime_dotnet_ticks, file_mtime_iso, find_game_dir, is_game_folder, read_game_manifest};
use crate::forge::{
    cleanup_stale_we_forge, clear_filecache, compute_loose_target, compute_stale_mod_keys,
    is_loose_mod_current, legacy_copied_honmod_filenames, load_forge_mods, load_forge_switch_state,
    load_we_forge_state, sync_forge_loose, ForgeMod, ForgeSwitchState, WE_FORGE_DIR_NAME,
};
use crate::honmod::{
    apply_single_honmod, list_honmod_filenames, parse_honmod_file, validate_and_order,
    HonmodSummary, ParsedHonmod, VirtualFs,
};
use crate::jz::{write_jz_atomic, JzReader};
use crate::models::{
    AppConfig, AppliedHonmodRecord, ApplyProgress, ApplyResult, ModEntry, ModSource, PendingState,
    ValidationReport, WorkspaceSnapshot,
};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Clone)]
pub struct ScannedWorkspace {
    pub game_dir: Option<PathBuf>,
    pub mods: Vec<ModEntry>,
    pub parsed_honmods: HashMap<String, ParsedHonmod>,
    pub forge_mods: Vec<ForgeMod>,
    pub forge_state: ForgeSwitchState,
    pub forge_detected: bool,
    pub forge_removed_keys: Vec<String>,
    pub stale_we_forge_count: usize,
    pub validation: ValidationReport,
    pub apply_order_keys: Vec<String>,
    pub resources_jz_exists: bool,
    pub resources_jz_size: u64,
    pub resources_jz_mtime: Option<String>,
    pub game_version: Option<String>,
    pub game_branch: Option<String>,
    pub game_manifest_id: Option<String>,
    pub game_updated_since_apply: bool,
    pub honmod_filenames: Vec<String>,
}

pub fn scan_workspace(cfg: &mut AppConfig, adopt_forge_if_needed: bool) -> ScannedWorkspace {
    scan_workspace_opts(cfg, adopt_forge_if_needed, true)
}

pub fn scan_workspace_opts(
    cfg: &mut AppConfig,
    adopt_forge_if_needed: bool,
    verify_forge_disk: bool,
) -> ScannedWorkspace {
    let game_dir = find_game_dir(cfg.game_dir.as_deref());
    let Some(ref root) = game_dir else {
        return ScannedWorkspace {
            game_dir: None,
            mods: Vec::new(),
            parsed_honmods: HashMap::new(),
            forge_mods: Vec::new(),
            forge_state: ForgeSwitchState::default(),
            forge_detected: false,
            forge_removed_keys: Vec::new(),
            stale_we_forge_count: 0,
            validation: ValidationReport::default(),
            apply_order_keys: Vec::new(),
            resources_jz_exists: false,
            resources_jz_size: 0,
            resources_jz_mtime: None,
            game_version: None,
            game_branch: None,
            game_manifest_id: None,
            game_updated_since_apply: false,
            honmod_filenames: Vec::new(),
        };
    };

    let ext_dir = root.join("extensions");
    let we_forge_dir = root.join(WE_FORGE_DIR_NAME);
    let mods_dir = ext_dir.join("mods");
    let res_jz = ext_dir.join("resources0.jz");
    let (resources_jz_exists, resources_jz_size, resources_jz_mtime) = match fs::metadata(&res_jz) {
        Ok(m) if m.is_file() => (true, m.len(), file_mtime_iso(&m)),
        _ => (false, 0, None),
    };

    let manifest = read_game_manifest(root);
    let game_updated_since_apply = resources_jz_exists
        && match (&cfg.last_applied_manifest, &manifest.manifest_id) {
            (Some(old), Some(cur)) => old != cur,
            _ => match (&cfg.last_applied_game_ver, &manifest.version) {
                (Some(old), Some(cur)) => old != cur,
                _ => false,
            },
        };

    // Load Forge state & mods only when the user explicitly opts in (read-only on Forge folders)
    let (
        forge_mods,
        forge_detected,
        forge_state,
        legacy_copied_honmods,
        stale_we_forge_count,
        forge_on_lower,
        forge_removed_keys,
    ) = if cfg.enable_forge_integration {
        let (forge_mods, forge_detected, _forge_warns) = load_forge_mods(root);
        let (forge_state, _state_warn) = load_forge_switch_state(&ext_dir);
        let (we_forge_state, _wf_warn) = load_we_forge_state(&we_forge_dir);
        let legacy_copied_honmods = legacy_copied_honmod_filenames(&forge_state);
        let stale_we_forge_count = we_forge_state.files.len()
            + usize::from(
                we_forge_dir.join(crate::forge::WE_FORGE_STATE).is_file()
                    && we_forge_state.files.is_empty(),
            );

        // One-time adoption of currently enabled loose Forge mods (from forge-switch.json, or we-forge if migrating back)
        if adopt_forge_if_needed && !cfg.forge_adopted {
            let adopt_src = if !forge_state.on.is_empty() {
                &forge_state.on
            } else {
                &we_forge_state.on
            };
            if !adopt_src.is_empty() || !forge_state.files.is_empty() {
                for fk in adopt_src {
                    if let Some(fm) = forge_mods.iter().find(|m| {
                        !m.is_honmod && !m.required && m.forge_key.eq_ignore_ascii_case(fk)
                    }) {
                        cfg.enabled_mods.entry(fm.app_key.clone()).or_insert(true);
                    }
                }
                cfg.forge_adopted = true;
            }
        }

        let forge_on_lower: HashSet<String> = forge_state
            .on
            .iter()
            .map(|s| s.to_ascii_lowercase())
            .collect();
        let forge_removed_keys: Vec<String> = forge_state
            .on
            .iter()
            .filter(|fk| !forge_mods.iter().any(|m| m.forge_key.eq_ignore_ascii_case(fk)))
            .cloned()
            .collect();

        (
            forge_mods,
            forge_detected,
            forge_state,
            legacy_copied_honmods,
            stale_we_forge_count,
            forge_on_lower,
            forge_removed_keys,
        )
    } else {
        (
            Vec::new(),
            false,
            ForgeSwitchState::default(),
            HashSet::new(),
            0,
            HashSet::new(),
            Vec::new(),
        )
    };

    // Scan local extensions\mods\*.honmod (skipping legacy ForgeSwitch-copied honmods that still exist in Forge)
    let raw_filenames = list_honmod_filenames(&mods_dir);
    let mut mods: Vec<ModEntry> = Vec::new();
    let mut parsed_honmods: HashMap<String, ParsedHonmod> = HashMap::new();
    let mut local_non_legacy_names: HashSet<String> = HashSet::new();
    let mut honmod_filenames: Vec<String> = Vec::new();

    for filename in raw_filenames {
        let lower_fn = filename.to_ascii_lowercase();
        let matches_forge_honmod = forge_mods.iter().any(|fm| {
            fm.is_honmod
                && fm
                    .honmod_filename
                    .as_ref()
                    .map(|f| f.eq_ignore_ascii_case(&filename))
                    .unwrap_or(false)
        });
        if legacy_copied_honmods.contains(&lower_fn) && matches_forge_honmod {
            // Owned by ForgeSwitch and present directly in Forge's settings folder; surface once under ForgeHonmod.
            continue;
        }
        local_non_legacy_names.insert(lower_fn);
        honmod_filenames.push(filename.clone());

        let path = mods_dir.join(&filename);
        let key = format!("honmod:{filename}");
        let meta = fs::metadata(&path).ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime_ticks = meta.as_ref().map(file_mtime_dotnet_ticks).unwrap_or(0);

        let enabled = get_enabled_ci(&cfg.enabled_mods, &key);
        let applied_rec = get_applied_ci(&cfg.applied_honmods, &key);
        let applied = resources_jz_exists && applied_rec.is_some();
        let modified_since_apply = applied_rec
            .map(|r| r.size_bytes != size_bytes || r.mtime_ticks != mtime_ticks)
            .unwrap_or(false);

        let pending = compute_pending(enabled, applied, modified_since_apply);

        match parse_honmod_file(&path) {
            Ok(parsed) => {
                let mut touched: Vec<String> = parsed.copy_files.clone();
                touched.extend(parsed.edit_files.iter().cloned());
                touched.sort_by_key(|s| s.to_ascii_lowercase());
                touched.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
                let file_count = touched.len();
                let entry = ModEntry {
                    key: key.clone(),
                    source: ModSource::Honmod,
                    forge_folder: None,
                    forge_category: None,
                    required: false,
                    filename: Some(filename.clone()),
                    file_path: path.to_string_lossy().to_string(),
                    name: if parsed.name.is_empty() {
                        filename.trim_end_matches(".honmod").to_string()
                    } else {
                        parsed.name.clone()
                    },
                    version: parsed.version.clone(),
                    author: parsed.author.clone(),
                    date: parsed.date.clone(),
                    description: parsed.description.clone(),
                    weblink: parsed.weblink.clone(),
                    application: parsed.application.clone(),
                    appversion: parsed.appversion.clone(),
                    mmversion: parsed.mmversion.clone(),
                    update_check_url: parsed.update_check_url.clone(),
                    compatible_game: parsed.compatible_game,
                    parse_error: None,
                    has_icon: parsed.has_icon,
                    size_bytes,
                    file_count,
                    missing_files: 0,
                    blocked_files: 0,
                    enabled,
                    applied,
                    modified_since_apply,
                    pending,
                    requirements: parsed.requirements.clone(),
                    incompatibilities: parsed.incompatibilities.clone(),
                    apply_before: parsed.apply_before.clone(),
                    apply_after: parsed.apply_after.clone(),
                    touched_files: touched,
                    edit_count: parsed.edit_files.len(),
                    copy_count: parsed.copy_files.len(),
                    duplicate_of_local: false,
                    overridden_by: Vec::new(),
                };
                parsed_honmods.insert(key, parsed);
                mods.push(entry);
            }
            Err(err) => {
                mods.push(ModEntry {
                    key,
                    source: ModSource::Honmod,
                    forge_folder: None,
                    forge_category: None,
                    required: false,
                    filename: Some(filename.clone()),
                    file_path: path.to_string_lossy().to_string(),
                    name: filename.clone(),
                    version: String::new(),
                    author: String::new(),
                    date: String::new(),
                    description: String::new(),
                    weblink: String::new(),
                    application: String::new(),
                    appversion: String::new(),
                    mmversion: String::new(),
                    update_check_url: String::new(),
                    compatible_game: false,
                    parse_error: Some(err),
                    has_icon: false,
                    size_bytes,
                    file_count: 0,
                    missing_files: 0,
                    blocked_files: 0,
                    enabled,
                    applied,
                    modified_since_apply,
                    pending,
                    requirements: Vec::new(),
                    incompatibilities: Vec::new(),
                    apply_before: Vec::new(),
                    apply_after: Vec::new(),
                    touched_files: Vec::new(),
                    edit_count: 0,
                    copy_count: 0,
                    duplicate_of_local: false,
                    overridden_by: Vec::new(),
                });
            }
        }
    }

    // Compute wanted & currently-active Forge loose targets
    let wanted_loose_lower: HashSet<String> = forge_mods
        .iter()
        .filter(|m| !m.is_honmod && get_enabled_ci(&cfg.enabled_mods, &m.app_key))
        .map(|m| m.forge_key.to_ascii_lowercase())
        .collect();
    let active_loose_target = compute_loose_target(&forge_mods, &forge_on_lower);
    let desired_loose_target = compute_loose_target(&forge_mods, &wanted_loose_lower);
    let stale_mods_lower = if verify_forge_disk {
        compute_stale_mod_keys(&forge_mods, &forge_state)
    } else {
        HashSet::new()
    };

    // Add Forge mods (both ForgeHonmod and ForgeLoose)
    for fm in &forge_mods {
        let enabled = get_enabled_ci(&cfg.enabled_mods, &fm.app_key);
        if fm.is_honmod {
            let fname = fm.honmod_filename.clone().unwrap_or_default();
            let dup = local_non_legacy_names.contains(&fname.to_ascii_lowercase());
            let applied_rec = get_applied_ci(&cfg.applied_honmods, &fm.app_key);
            let applied = resources_jz_exists && applied_rec.is_some();

            if let Some(ref path) = fm.honmod_path {
                let meta = fs::metadata(path).ok();
                let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                let mtime_ticks = meta.as_ref().map(file_mtime_dotnet_ticks).unwrap_or(0);
                let modified_since_apply = applied_rec
                    .map(|r| r.size_bytes != size_bytes || r.mtime_ticks != mtime_ticks)
                    .unwrap_or(false);
                let pending = compute_pending(enabled, applied, modified_since_apply);

                match parse_honmod_file(path) {
                    Ok(parsed) => {
                        let mut touched: Vec<String> = parsed.copy_files.clone();
                        touched.extend(parsed.edit_files.iter().cloned());
                        touched.sort_by_key(|s| s.to_ascii_lowercase());
                        touched.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
                        let file_count = touched.len();
                        let entry = ModEntry {
                            key: fm.app_key.clone(),
                            source: ModSource::ForgeHonmod,
                            forge_folder: Some(fm.folder.clone()),
                            forge_category: Some(fm.category.clone()),
                            required: fm.required,
                            filename: Some(fname),
                            file_path: path.to_string_lossy().to_string(),
                            name: if parsed.name.is_empty() {
                                fm.display_name.clone()
                            } else {
                                parsed.name.clone()
                            },
                            version: if parsed.version.is_empty() {
                                fm.version.clone()
                            } else {
                                parsed.version.clone()
                            },
                            author: if parsed.author.is_empty() {
                                fm.author.clone()
                            } else {
                                parsed.author.clone()
                            },
                            date: parsed.date.clone(),
                            description: parsed.description.clone(),
                            weblink: parsed.weblink.clone(),
                            application: parsed.application.clone(),
                            appversion: parsed.appversion.clone(),
                            mmversion: parsed.mmversion.clone(),
                            update_check_url: parsed.update_check_url.clone(),
                            compatible_game: parsed.compatible_game,
                            parse_error: None,
                            has_icon: fm.icon_path.is_some() || parsed.has_icon,
                            size_bytes,
                            file_count,
                            missing_files: 0,
                            blocked_files: 0,
                            enabled,
                            applied,
                            modified_since_apply,
                            pending,
                            requirements: parsed.requirements.clone(),
                            incompatibilities: parsed.incompatibilities.clone(),
                            apply_before: parsed.apply_before.clone(),
                            apply_after: parsed.apply_after.clone(),
                            touched_files: touched,
                            edit_count: parsed.edit_files.len(),
                            copy_count: parsed.copy_files.len(),
                            duplicate_of_local: dup,
                            overridden_by: Vec::new(),
                        };
                        parsed_honmods.insert(fm.app_key.clone(), parsed);
                        mods.push(entry);
                    }
                    Err(err) => {
                        mods.push(ModEntry {
                            key: fm.app_key.clone(),
                            source: ModSource::ForgeHonmod,
                            forge_folder: Some(fm.folder.clone()),
                            forge_category: Some(fm.category.clone()),
                            required: fm.required,
                            filename: Some(fname),
                            file_path: path.to_string_lossy().to_string(),
                            name: fm.display_name.clone(),
                            version: fm.version.clone(),
                            author: fm.author.clone(),
                            date: String::new(),
                            description: String::new(),
                            weblink: String::new(),
                            application: String::new(),
                            appversion: String::new(),
                            mmversion: String::new(),
                            update_check_url: String::new(),
                            compatible_game: false,
                            parse_error: Some(err),
                            has_icon: fm.icon_path.is_some(),
                            size_bytes,
                            file_count: 0,
                            missing_files: 0,
                            blocked_files: 0,
                            enabled,
                            applied,
                            modified_since_apply,
                            pending,
                            requirements: Vec::new(),
                            incompatibilities: Vec::new(),
                            apply_before: Vec::new(),
                            apply_after: Vec::new(),
                            touched_files: Vec::new(),
                            edit_count: 0,
                            copy_count: 0,
                            duplicate_of_local: dup,
                            overridden_by: Vec::new(),
                        });
                    }
                }
            }
        } else {
            let applied = forge_on_lower.contains(&fm.forge_key.to_ascii_lowercase());
            let current = if applied && verify_forge_disk {
                is_loose_mod_current(fm, &ext_dir, &forge_state, &active_loose_target, &stale_mods_lower)
            } else {
                true
            };
            let modified_since_apply = applied && !current;
            let pending = compute_pending(enabled, applied, modified_since_apply);
            let preview_files: Vec<String> = fm
                .files
                .values()
                .take(80)
                .map(|(rel, _)| rel.replace('\\', "/"))
                .collect();
            let overridden_by = desired_loose_target
                .overridden_by
                .get(&fm.forge_key.to_ascii_lowercase())
                .cloned()
                .unwrap_or_default();

            mods.push(ModEntry {
                key: fm.app_key.clone(),
                source: ModSource::ForgeLoose,
                forge_folder: Some(fm.folder.clone()),
                forge_category: Some(fm.category.clone()),
                required: fm.required,
                filename: None,
                file_path: fm.source_dir.to_string_lossy().to_string(),
                name: fm.display_name.clone(),
                version: fm.version.clone(),
                author: fm.author.clone(),
                date: String::new(),
                description: format!(
                    "Newerth Forge asset mod ({}, {} files).",
                    if fm.category.is_empty() {
                        &fm.folder
                    } else {
                        &fm.category
                    },
                    fm.files.len()
                ),
                weblink: String::new(),
                application: "Heroes of Newerth Reborn".to_string(),
                appversion: "*".to_string(),
                mmversion: "*".to_string(),
                update_check_url: String::new(),
                compatible_game: true,
                parse_error: None,
                has_icon: fm.icon_path.is_some(),
                size_bytes: fm.total_bytes,
                file_count: fm.files.len(),
                missing_files: fm.missing_files,
                blocked_files: fm.blocked_files,
                enabled,
                applied,
                modified_since_apply,
                pending,
                requirements: Vec::new(),
                incompatibilities: Vec::new(),
                apply_before: Vec::new(),
                apply_after: Vec::new(),
                touched_files: preview_files,
                edit_count: 0,
                copy_count: fm.files.len(),
                duplicate_of_local: false,
                overridden_by,
            });
        }
    }

    // Sort mods: honmod first, then forge honmod, then forge loose; alphabetically within each group
    mods.sort_by(|a, b| {
        let rank = |s: &ModSource| match s {
            ModSource::Honmod => 0,
            ModSource::ForgeHonmod => 1,
            ModSource::ForgeLoose => 2,
        };
        rank(&a.source)
            .cmp(&rank(&b.source))
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });

    // Validate & order all `.honmod` (local + ForgeHonmod)
    let summaries: Vec<HonmodSummary> = mods
        .iter()
        .filter(|m| matches!(m.source, ModSource::Honmod | ModSource::ForgeHonmod) && m.parse_error.is_none())
        .map(|m| {
            let p = &parsed_honmods[&m.key];
            HonmodSummary {
                key: m.key.clone(),
                sort_label: m.filename.clone().unwrap_or_else(|| m.name.clone()),
                name: m.name.clone(),
                version: m.version.clone(),
                enabled: m.enabled,
                requirements: m.requirements.clone(),
                incompatibilities: m.incompatibilities.clone(),
                apply_before: m.apply_before.clone(),
                apply_after: m.apply_after.clone(),
                copy_files: p.copy_files.clone(),
                edit_files: p.edit_files.clone(),
            }
        })
        .collect();

    let hv = validate_and_order(&summaries);

    let mut pending_enable = 0usize;
    let mut pending_disable = 0usize;
    let mut pending_update = 0usize;
    let mut honmod_needs_apply = game_updated_since_apply
        || (resources_jz_exists
            && !cfg.applied_honmods.is_empty()
            && cfg.archive_format_version < crate::models::ARCHIVE_FORMAT_VERSION);
    let mut forge_needs_apply = !forge_removed_keys.is_empty() || stale_we_forge_count > 0;

    for m in &mods {
        match m.pending {
            PendingState::Enable => pending_enable += 1,
            PendingState::Disable => pending_disable += 1,
            PendingState::Update => pending_update += 1,
            PendingState::None => {}
        }
        if m.pending != PendingState::None {
            match m.source {
                ModSource::Honmod | ModSource::ForgeHonmod => honmod_needs_apply = true,
                ModSource::ForgeLoose => forge_needs_apply = true,
            }
        }
    }

    // If an applied honmod was deleted from disk, resources0.jz needs rebuild
    let present_keys: HashSet<String> = mods.iter().map(|m| m.key.to_ascii_lowercase()).collect();
    let deleted_applied_honmod = resources_jz_exists
        && cfg
            .applied_honmods
            .keys()
            .any(|k| !present_keys.contains(&k.to_ascii_lowercase()));
    if deleted_applied_honmod {
        honmod_needs_apply = true;
    }

    // If user enabled at least one honmod and resources0.jz doesn't exist yet
    let any_enabled_honmod = mods
        .iter()
        .any(|m| matches!(m.source, ModSource::Honmod | ModSource::ForgeHonmod) && m.enabled);
    if any_enabled_honmod && !resources_jz_exists {
        honmod_needs_apply = true;
    }

    // If no honmod enabled, and resources0.jz exists while we had applied mods
    if !any_enabled_honmod && resources_jz_exists && !cfg.applied_honmods.is_empty() {
        honmod_needs_apply = true;
    }

    let blocking_errors = hv.missing_requirements.len()
        + hv.incompatibilities.len()
        + usize::from(hv.order_cycle.is_some());

    let validation = ValidationReport {
        missing_requirements: hv.missing_requirements,
        incompatibilities: hv.incompatibilities,
        file_overlaps: hv.file_overlaps,
        order_cycle: hv.order_cycle,
        apply_order: hv.apply_order_names,
        pending_enable,
        pending_disable,
        pending_update,
        total_pending: pending_enable + pending_disable + pending_update,
        blocking_errors,
        honmod_needs_apply,
        forge_needs_apply,
    };

    ScannedWorkspace {
        game_dir,
        mods,
        parsed_honmods,
        forge_mods,
        forge_state,
        forge_detected,
        forge_removed_keys,
        stale_we_forge_count,
        validation,
        apply_order_keys: hv.apply_order_keys,
        resources_jz_exists,
        resources_jz_size,
        resources_jz_mtime,
        game_version: manifest.version,
        game_branch: manifest.branch,
        game_manifest_id: manifest.manifest_id,
        game_updated_since_apply,
        honmod_filenames,
    }
}

pub fn build_snapshot(
    scan: ScannedWorkspace,
    cfg: &AppConfig,
    cfg_path: &Path,
    is_portable: bool,
) -> WorkspaceSnapshot {
    let proc = crate::win_ops::process_status();
    build_snapshot_ref(&scan, cfg, cfg_path, is_portable, proc)
}

pub fn build_snapshot_ref(
    scan: &ScannedWorkspace,
    cfg: &AppConfig,
    cfg_path: &Path,
    is_portable: bool,
    process: crate::models::ProcessStatus,
) -> WorkspaceSnapshot {
    let docs = crate::finder::documents_juvio_dir();
    let has_vanilla = docs
        .as_ref()
        .map(|d| crate::win_ops::has_vanilla_settings(d))
        .unwrap_or(false);
    let has_ext = docs
        .as_ref()
        .map(|d| crate::win_ops::has_extensions_settings(d))
        .unwrap_or(false);
    let valid = scan.game_dir.as_ref().map(|p| is_game_folder(p)).unwrap_or(false);

    WorkspaceSnapshot {
        config: cfg.clone(),
        config_path: cfg_path.to_string_lossy().to_string(),
        is_portable,
        mods_dir: scan
            .game_dir
            .as_ref()
            .map(|p| p.join("extensions").join("mods").to_string_lossy().to_string()),
        extensions_dir: scan
            .game_dir
            .as_ref()
            .map(|p| p.join("extensions").to_string_lossy().to_string()),
        game_dir: scan.game_dir.as_ref().map(|p| p.to_string_lossy().to_string()),
        game_dir_valid: valid,
        documents_juvio_dir: docs.map(|p| p.to_string_lossy().to_string()),
        game_version: scan.game_version.clone(),
        game_branch: scan.game_branch.clone(),
        game_manifest_id: scan.game_manifest_id.clone(),
        game_updated_since_apply: scan.game_updated_since_apply,
        resources_jz_exists: scan.resources_jz_exists,
        resources_jz_size: scan.resources_jz_size,
        resources_jz_mtime: scan.resources_jz_mtime.clone(),
        forge_detected: scan.forge_detected,
        forge_removed_keys: scan.forge_removed_keys.clone(),
        stale_we_forge_count: scan.stale_we_forge_count,
        has_startup_settings_beside_exe: crate::config::startup_settings_beside_exe()
            .map(|p| p.to_string_lossy().to_string()),
        has_vanilla_settings: has_vanilla,
        has_extensions_settings: has_ext,
        mods: scan.mods.clone(),
        validation: scan.validation.clone(),
        process,
    }
}

/// Fast pure-memory refresh of `enabled`, `pending`, `overridden_by`, and `validation`
/// after toggling mods, switching Mod Sets, or updating non-path settings (no disk I/O).
pub fn recompute_in_memory(scan: &mut ScannedWorkspace, cfg: &AppConfig) {
    let wanted_loose_lower: HashSet<String> = scan
        .forge_mods
        .iter()
        .filter(|m| !m.is_honmod && get_enabled_ci(&cfg.enabled_mods, &m.app_key))
        .map(|m| m.forge_key.to_ascii_lowercase())
        .collect();
    let desired_loose_target = compute_loose_target(&scan.forge_mods, &wanted_loose_lower);

    for m in &mut scan.mods {
        m.enabled = get_enabled_ci(&cfg.enabled_mods, &m.key);
        m.pending = compute_pending(m.enabled, m.applied, m.modified_since_apply);
        if m.source == ModSource::ForgeLoose {
            let fk = m
                .key
                .strip_prefix("forge:")
                .unwrap_or(&m.key)
                .to_ascii_lowercase();
            m.overridden_by = desired_loose_target
                .overridden_by
                .get(&fk)
                .cloned()
                .unwrap_or_default();
        }
    }

    let summaries: Vec<HonmodSummary> = scan
        .mods
        .iter()
        .filter(|m| matches!(m.source, ModSource::Honmod | ModSource::ForgeHonmod) && m.parse_error.is_none())
        .filter_map(|m| {
            let p = scan.parsed_honmods.get(&m.key)?;
            Some(HonmodSummary {
                key: m.key.clone(),
                sort_label: m.filename.clone().unwrap_or_else(|| m.name.clone()),
                name: m.name.clone(),
                version: m.version.clone(),
                enabled: m.enabled,
                requirements: m.requirements.clone(),
                incompatibilities: m.incompatibilities.clone(),
                apply_before: m.apply_before.clone(),
                apply_after: m.apply_after.clone(),
                copy_files: p.copy_files.clone(),
                edit_files: p.edit_files.clone(),
            })
        })
        .collect();

    let hv = validate_and_order(&summaries);

    let mut pending_enable = 0usize;
    let mut pending_disable = 0usize;
    let mut pending_update = 0usize;
    let mut honmod_needs_apply = scan.game_updated_since_apply
        || (scan.resources_jz_exists
            && !cfg.applied_honmods.is_empty()
            && cfg.archive_format_version < crate::models::ARCHIVE_FORMAT_VERSION);
    let mut forge_needs_apply = !scan.forge_removed_keys.is_empty() || scan.stale_we_forge_count > 0;

    for m in &scan.mods {
        match m.pending {
            PendingState::Enable => pending_enable += 1,
            PendingState::Disable => pending_disable += 1,
            PendingState::Update => pending_update += 1,
            PendingState::None => {}
        }
        if m.pending != PendingState::None {
            match m.source {
                ModSource::Honmod | ModSource::ForgeHonmod => honmod_needs_apply = true,
                ModSource::ForgeLoose => forge_needs_apply = true,
            }
        }
    }

    let present_keys: HashSet<String> = scan
        .mods
        .iter()
        .map(|m| m.key.to_ascii_lowercase())
        .collect();
    if scan.resources_jz_exists
        && cfg
            .applied_honmods
            .keys()
            .any(|k| !present_keys.contains(&k.to_ascii_lowercase()))
    {
        honmod_needs_apply = true;
    }

    let any_enabled_honmod = scan
        .mods
        .iter()
        .any(|m| matches!(m.source, ModSource::Honmod | ModSource::ForgeHonmod) && m.enabled);
    if any_enabled_honmod && !scan.resources_jz_exists {
        honmod_needs_apply = true;
    }
    if !any_enabled_honmod && scan.resources_jz_exists && !cfg.applied_honmods.is_empty() {
        honmod_needs_apply = true;
    }

    let blocking_errors = hv.missing_requirements.len()
        + hv.incompatibilities.len()
        + usize::from(hv.order_cycle.is_some());

    scan.validation = ValidationReport {
        missing_requirements: hv.missing_requirements,
        incompatibilities: hv.incompatibilities,
        file_overlaps: hv.file_overlaps,
        order_cycle: hv.order_cycle,
        apply_order: hv.apply_order_names,
        pending_enable,
        pending_disable,
        pending_update,
        total_pending: pending_enable + pending_disable + pending_update,
        blocking_errors,
        honmod_needs_apply,
        forge_needs_apply,
    };
    scan.apply_order_keys = hv.apply_order_keys;
}

pub fn execute_apply<F>(
    cfg: &mut AppConfig,
    force_rebuild_honmods: bool,
    mut emit: F,
) -> ApplyResult
where
    F: FnMut(ApplyProgress),
{
    let started = Instant::now();
    let mut res = ApplyResult::default();

    emit(ApplyProgress {
        phase: "validate".to_string(),
        message: "Scanning mods and checking dependencies...".to_string(),
        current: 0,
        total: 1,
    });

    let mut scan = scan_workspace(cfg, false);
    let Some(root) = scan.game_dir.clone() else {
        res.errors.push("Game folder not found. Select your Juvio folder in Settings.".to_string());
        res.duration_ms = started.elapsed().as_millis();
        return res;
    };

    if let Some(ref cycle) = scan.validation.order_cycle {
        res.errors.push(format!("Circular mod ordering constraint: {cycle}"));
    }
    for req in &scan.validation.missing_requirements {
        let ver = req
            .required_version
            .as_deref()
            .map(|v| format!(" ({v})"))
            .unwrap_or_default();
        let detail = match req.reason.as_str() {
            "disabled" => "is installed but disabled",
            "version" => "does not match the required version",
            _ => "is not installed",
        };
        res.errors.push(format!(
            "[{}] requires '{}{}' which {detail}.",
            req.mod_name, req.required_name, ver
        ));
    }
    for inc in &scan.validation.incompatibilities {
        res.errors.push(format!(
            "Incompatible mods enabled together: '{}' and '{}'.",
            inc.mod_a_name, inc.mod_b_name
        ));
    }
    for m in &scan.mods {
        if m.enabled && m.parse_error.is_some() {
            res.errors.push(format!(
                "[{}] has an invalid mod.xml: {}",
                m.name,
                m.parse_error.as_deref().unwrap_or("")
            ));
        }
    }

    if !res.errors.is_empty() {
        res.duration_ms = started.elapsed().as_millis();
        return res;
    }

    let ext_dir = root.join("extensions");
    let res_jz = ext_dir.join("resources0.jz");
    let game_jz_path = root.join("heroes of newerth").join("resources0.jz");
    let mod_map: HashMap<String, &ModEntry> = scan.mods.iter().map(|m| (m.key.clone(), m)).collect();

    let enabled_honmod_keys: Vec<String> = scan
        .apply_order_keys
        .iter()
        .filter(|k| mod_map.get(*k).map(|m| m.enabled).unwrap_or(false))
        .cloned()
        .collect();

    let should_rebuild_honmods = force_rebuild_honmods
        || scan.validation.honmod_needs_apply
        || (enabled_honmod_keys.is_empty() && res_jz.is_file() && !cfg.applied_honmods.is_empty());

    let mut anything_changed = false;

    // 1. Build or remove extensions/resources0.jz
    if should_rebuild_honmods {
        if enabled_honmod_keys.is_empty() {
            if res_jz.is_file() {
                if let Err(e) = fs::remove_file(&res_jz) {
                    res.errors.push(format!("Failed removing resources0.jz: {e}"));
                    res.duration_ms = started.elapsed().as_millis();
                    return res;
                }
                res.log.push("Removed extensions\\resources0.jz (no .honmod enabled).".to_string());
                anything_changed = true;
            }
            cfg.applied_honmods.clear();
            cfg.last_applied_game_ver = scan.game_version.clone();
            cfg.last_applied_manifest = scan.game_manifest_id.clone();
            cfg.last_applied_at = Some(chrono::Utc::now().to_rfc3339());
        } else {
            emit(ApplyProgress {
                phase: "honmod".to_string(),
                message: "Indexing game archive (resources0.jz)...".to_string(),
                current: 0,
                total: enabled_honmod_keys.len(),
            });
            let mut game_jz = match JzReader::open(&game_jz_path) {
                Ok(g) => g,
                Err(e) => {
                    res.errors.push(format!("Cannot open game resources0.jz: {e}"));
                    res.duration_ms = started.elapsed().as_millis();
                    return res;
                }
            };
            res.log.push(format!(
                "Opened game resources0.jz ({} entries).",
                game_jz.len()
            ));

            let mut vfs = VirtualFs::new();
            let mut new_applied: BTreeMap<String, AppliedHonmodRecord> = BTreeMap::new();

            for (idx, key) in enabled_honmod_keys.iter().enumerate() {
                let entry = mod_map[key];
                let parsed = &scan.parsed_honmods[key];
                emit(ApplyProgress {
                    phase: "honmod".to_string(),
                    message: format!("Applying {} ({}/{})", entry.name, idx + 1, enabled_honmod_keys.len()),
                    current: idx + 1,
                    total: enabled_honmod_keys.len(),
                });
                let path = Path::new(&entry.file_path);
                if let Err(err) = apply_single_honmod(
                    path,
                    parsed,
                    &mut vfs,
                    &mut game_jz,
                    cfg.flexible_whitespace,
                    &mut res.whitespace_fallbacks,
                    &mut res.warnings,
                ) {
                    res.errors.push(err);
                    res.duration_ms = started.elapsed().as_millis();
                    return res;
                }
                let meta = fs::metadata(path).ok();
                new_applied.insert(
                    key.clone(),
                    AppliedHonmodRecord {
                        name: entry.name.clone(),
                        version: entry.version.clone(),
                        file_path: entry.file_path.clone(),
                        size_bytes: meta.as_ref().map(|m| m.len()).unwrap_or(entry.size_bytes),
                        mtime_ticks: meta.as_ref().map(file_mtime_dotnet_ticks).unwrap_or(0),
                    },
                );
                res.honmod_applied += 1;
                res.log.push(format!("Applied [{}] v{}", entry.name, entry.version));
            }

            let mut archive_map = vfs.into_archive_map();
            let meta_updated = refresh_sibling_metadata(&mut archive_map, &mut game_jz);
            if meta_updated > 0 {
                res.log.push(format!(
                    "Updated {meta_updated} sibling .metadata CRC32 entries."
                ));
            }
            res.honmod_entries_written = archive_map.len();
            emit(ApplyProgress {
                phase: "pack".to_string(),
                message: format!("Packing {} files into resources0.jz (Zstd)...", archive_map.len()),
                current: 0,
                total: archive_map.len(),
            });

            match write_jz_atomic(&res_jz, &archive_map, |cur, tot| {
                emit(ApplyProgress {
                    phase: "pack".to_string(),
                    message: format!("Packing resources0.jz ({cur}/{tot})..."),
                    current: cur,
                    total: tot,
                });
            }) {
                Ok(bytes) => {
                    res.resources_jz_size = bytes;
                    res.log.push(format!(
                        "Wrote extensions\\resources0.jz ({} entries, {:.2} MB).",
                        res.honmod_entries_written,
                        bytes as f64 / (1024.0 * 1024.0)
                    ));
                    cfg.applied_honmods = new_applied;
                    cfg.last_applied_game_ver = scan.game_version.clone();
                    cfg.last_applied_manifest = scan.game_manifest_id.clone();
                    cfg.last_applied_at = Some(chrono::Utc::now().to_rfc3339());
                    cfg.archive_format_version = crate::models::ARCHIVE_FORMAT_VERSION;
                    anything_changed = true;
                }
                Err(e) => {
                    res.errors.push(format!("Failed writing resources0.jz: {e}"));
                    res.duration_ms = started.elapsed().as_millis();
                    return res;
                }
            }
        }
    } else if res_jz.is_file() {
        res.resources_jz_size = fs::metadata(&res_jz).map(|m| m.len()).unwrap_or(0);
    }

    // 2. Sync Newerth Forge loose mods into `Juvio\extensions` (forge-switch.json) only when opted in
    let we_forge_dir = root.join(WE_FORGE_DIR_NAME);
    let wanted_loose_lower: HashSet<String> = scan
        .forge_mods
        .iter()
        .filter(|m| !m.is_honmod && get_enabled_ci(&cfg.enabled_mods, &m.app_key))
        .map(|m| m.forge_key.to_ascii_lowercase())
        .collect();

    let has_legacy_honmod_copy = !legacy_copied_honmod_filenames(&scan.forge_state).is_empty();
    let should_sync_forge = cfg.enable_forge_integration
        && (scan.validation.forge_needs_apply || (should_rebuild_honmods && has_legacy_honmod_copy));

    if should_sync_forge {
        emit(ApplyProgress {
            phase: "forge".to_string(),
            message: "Syncing Newerth Forge asset mods...".to_string(),
            current: 0,
            total: 1,
        });
        match sync_forge_loose(
            &ext_dir,
            &scan.forge_mods,
            &wanted_loose_lower,
            &mut scan.forge_state,
            |cur, tot| {
                emit(ApplyProgress {
                    phase: "forge".to_string(),
                    message: format!("Syncing Forge files ({cur}/{tot})..."),
                    current: cur,
                    total: tot,
                });
            },
        ) {
            Ok(sr) => {
                res.forge_copied = sr.copied;
                res.forge_removed = sr.removed;
                res.forge_unchanged = sr.unchanged;
                res.warnings.extend(sr.warnings);
                if sr.copied > 0 || sr.removed > 0 {
                    anything_changed = true;
                    res.log.push(format!(
                        "Forge sync: {} copied, {} removed, {} unchanged.",
                        sr.copied, sr.removed, sr.unchanged
                    ));
                }
            }
            Err(e) => {
                res.errors.push(e);
                res.duration_ms = started.elapsed().as_millis();
                return res;
            }
        }

        // Safely remove stale `Juvio\we-forge` hard links if present from a prior build
        if scan.stale_we_forge_count > 0 {
            match cleanup_stale_we_forge(&we_forge_dir, |cur, tot| {
                emit(ApplyProgress {
                    phase: "forge".to_string(),
                    message: format!("Cleaning old we-forge links ({cur}/{tot})..."),
                    current: cur,
                    total: tot.max(1),
                });
            }) {
                Ok((cleaned, warns)) => {
                    res.we_forge_cleaned = cleaned;
                    res.warnings.extend(warns);
                    if cleaned > 0 {
                        anything_changed = true;
                        res.log.push(format!(
                            "Cleaned {cleaned} old links from Juvio\\we-forge\\."
                        ));
                    }
                }
                Err(e) => res.warnings.push(format!("we-forge cleanup warning: {e}")),
            }
        }
    }

    // 3. Clear filecache if anything changed and option is enabled
    if anything_changed && cfg.clear_filecache {
        if let Some(docs) = crate::finder::documents_juvio_dir() {
            emit(ApplyProgress {
                phase: "cache".to_string(),
                message: "Clearing game filecache...".to_string(),
                current: 92,
                total: 100,
            });
            res.cache_cleared = clear_filecache(&docs);
            if res.cache_cleared > 0 {
                res.log.push(format!("Cleared {} cached files.", res.cache_cleared));
            }
        }
    }

    res.success = true;
    res.duration_ms = started.elapsed().as_millis();
    emit(ApplyProgress {
        phase: "refresh".to_string(),
        message: "Refreshing workspace...".to_string(),
        current: 96,
        total: 100,
    });
    res
}

pub fn execute_unapply(cfg: &mut AppConfig, also_clear_forge: bool) -> Result<String, String> {
    let root = find_game_dir(cfg.game_dir.as_deref())
        .ok_or_else(|| "Game folder not found.".to_string())?;
    let ext_dir = root.join("extensions");
    let res_jz = ext_dir.join("resources0.jz");
    let mut notes = Vec::new();

    if res_jz.is_file() {
        fs::remove_file(&res_jz).map_err(|e| format!("Failed removing resources0.jz: {e}"))?;
        notes.push("Removed resources0.jz".to_string());
    }
    cfg.applied_honmods.clear();
    cfg.last_applied_game_ver = None;
    cfg.last_applied_manifest = None;
    cfg.last_applied_at = None;

    if also_clear_forge && cfg.enable_forge_integration {
        let we_forge_dir = root.join(WE_FORGE_DIR_NAME);
        let (forge_mods, _, _) = load_forge_mods(&root);
        let (mut state, _) = load_forge_switch_state(&ext_dir);
        let empty = HashSet::new();
        let sr = sync_forge_loose(&ext_dir, &forge_mods, &empty, &mut state, |_, _| {})?;
        let (wf_cleaned, _) = cleanup_stale_we_forge(&we_forge_dir, |_, _| {}).unwrap_or((0, Vec::new()));
        for m in &forge_mods {
            cfg.enabled_mods.insert(m.app_key.clone(), false);
        }
        let total_removed = sr.removed + wf_cleaned;
        notes.push(format!("Removed {total_removed} Forge files"));
    }

    if cfg.clear_filecache {
        if let Some(docs) = crate::finder::documents_juvio_dir() {
            let n = clear_filecache(&docs);
            if n > 0 {
                notes.push(format!("Cleared {n} cache files"));
            }
        }
    }

    Ok(if notes.is_empty() {
        "Nothing to unapply.".to_string()
    } else {
        notes.join(" · ")
    })
}

fn compute_pending(enabled: bool, applied: bool, modified: bool) -> PendingState {
    match (enabled, applied) {
        (true, false) => PendingState::Enable,
        (false, true) => PendingState::Disable,
        (true, true) if modified => PendingState::Update,
        _ => PendingState::None,
    }
}

pub fn get_enabled_ci(map: &BTreeMap<String, bool>, key: &str) -> bool {
    if let Some(&v) = map.get(key) {
        return v;
    }
    map.iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(key))
        .map(|(_, &v)| v)
        .unwrap_or(false)
}

fn get_applied_ci<'a>(
    map: &'a BTreeMap<String, AppliedHonmodRecord>,
    key: &str,
) -> Option<&'a AppliedHonmodRecord> {
    if let Some(v) = map.get(key) {
        return Some(v);
    }
    map.iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(key))
        .map(|(_, v)| v)
}

pub fn set_enabled_ci(map: &mut BTreeMap<String, bool>, key: &str, value: bool) {
    let existing: Option<String> = map
        .keys()
        .find(|k| k.eq_ignore_ascii_case(key) && k.as_str() != key)
        .cloned();
    if let Some(old) = existing {
        map.remove(&old);
    }
    map.insert(key.to_string(), value);
}

/// For any modified/copied entry that has a sibling `<path>.metadata` in the base game archive
/// (e.g. `.entity.metadata`) and wasn't explicitly supplied by a mod, update its `"crc32"` field
/// to match the exact bytes written into `extensions\resources0.jz` (matches HoNR_ModMan.exe).
pub fn refresh_sibling_metadata(
    archive_map: &mut BTreeMap<String, Vec<u8>>,
    game: &mut JzReader,
) -> usize {
    let existing_lower: HashSet<String> = archive_map
        .keys()
        .map(|k| k.to_ascii_lowercase())
        .collect();
    let candidates: Vec<(String, u32)> = archive_map
        .iter()
        .filter(|(k, _)| !k.to_ascii_lowercase().ends_with(".metadata"))
        .map(|(k, bytes)| (format!("{k}.metadata"), crc32fast::hash(bytes)))
        .filter(|(mk, _)| !existing_lower.contains(&mk.to_ascii_lowercase()) && game.contains(mk))
        .collect();

    if candidates.is_empty() {
        return 0;
    }

    let re = regex::Regex::new(r#"("crc32"\s*:\s*)("?)([0-9A-Fa-fx]+)("?)"#).expect("valid crc32 regex");
    let mut updated = 0usize;

    for (meta_path, crc) in candidates {
        let Ok(Some(orig_bytes)) = game.read_bytes(&meta_path) else {
            continue;
        };
        let canonical = game
            .canonical_name(&meta_path)
            .map(|s| s.to_string())
            .unwrap_or(meta_path);
        let orig_str = String::from_utf8_lossy(&orig_bytes);
        let new_bytes = if re.is_match(&orig_str) {
            re.replace(&orig_str, |caps: &regex::Captures<'_>| {
                let prefix = &caps[1];
                let q1 = &caps[2];
                let old_val = &caps[3];
                let q2 = &caps[4];
                let formatted = if old_val.starts_with("0x") {
                    format!("0x{crc:08x}")
                } else if old_val.starts_with("0X") {
                    format!("0X{crc:08X}")
                } else {
                    crc.to_string()
                };
                format!("{prefix}{q1}{formatted}{q2}")
            })
            .into_owned()
            .into_bytes()
        } else if let Ok(mut val) = serde_json::from_str::<serde_json::Value>(&orig_str) {
            if let Some(obj) = val.as_object_mut() {
                obj.insert("crc32".to_string(), serde_json::Value::from(crc));
            }
            serde_json::to_vec(&val).unwrap_or(orig_bytes)
        } else {
            orig_bytes
        };
        archive_map.insert(canonical, new_bytes);
        updated += 1;
    }
    updated
}
