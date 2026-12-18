use crate::finder::file_mtime_dotnet_ticks;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

/// Priority order of Newerth Forge's "Play Collab": a later folder wins.
pub const FORGE_FOLDERS: [&str; 3] = ["settings", "KONGOR", "~mods"];
pub const FORGE_SWITCH_STATE: &str = "forge-switch.json";
pub const WE_FORGE_DIR_NAME: &str = "we-forge";
pub const WE_FORGE_STATE: &str = "we-forge-state.json";

#[derive(Debug, Clone)]
pub struct ForgeMod {
    /// ForgeSwitch key: `<folder>|<id>`
    pub forge_key: String,
    /// Canonical app key: `forge:<folder>|<id>`
    pub app_key: String,
    pub id: String,
    pub display_name: String,
    pub folder: String,
    pub category: String,
    pub version: String,
    pub author: String,
    pub required: bool,
    pub is_honmod: bool,
    pub honmod_filename: Option<String>,
    pub honmod_path: Option<PathBuf>,
    pub source_dir: PathBuf,
    pub icon_path: Option<PathBuf>,
    pub total_bytes: u64,
    pub missing_files: usize,
    pub blocked_files: usize,
    /// lowercase backslash rel path inside `extensions\` -> (display rel path, source path)
    pub files: BTreeMap<String, (String, PathBuf)>,
}

#[derive(Debug, Clone)]
pub struct PlacedFile {
    pub forge_key: String,
    pub size: u64,
    pub ticks: i64,
}

#[derive(Debug, Clone, Default)]
pub struct ForgeSwitchState {
    pub on: Vec<String>,
    pub honmod_ticks: i64,
    /// lowercase backslash rel path -> (original rel path, PlacedFile)
    pub files: BTreeMap<String, (String, PlacedFile)>,
}

#[derive(Debug, Deserialize)]
struct RawForgeRow {
    id: Option<String>,
    name: Option<String>,
    version: Option<String>,
    #[serde(rename = "fileVersion")]
    file_version: Option<String>,
    author: Option<String>,
    required: Option<serde_json::Value>,
    #[serde(rename = "fileName")]
    file_name: Option<String>,
    #[serde(rename = "extractedFiles")]
    extracted_files: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
struct RawForgeSwitch {
    on: Option<Vec<String>>,
    honmod: Option<serde_json::Value>,
    files: Option<HashMap<String, Vec<serde_json::Value>>>,
}

#[derive(Debug, Serialize)]
struct OutForgeSwitch<'a> {
    app: &'static str,
    on: &'a [String],
    honmod: String,
    files: BTreeMap<String, (String, u64, String)>,
}

pub fn load_forge_mods(game_dir: &Path) -> (Vec<ForgeMod>, bool, Vec<String>) {
    let mut mods: Vec<ForgeMod> = Vec::new();
    let mut detected = false;
    let mut warnings = Vec::new();

    for folder in FORGE_FOLDERS {
        let dir = game_dir.join(folder);
        let list_path = dir.join("installed_mods.json");
        if !list_path.is_file() {
            continue;
        }
        detected = true;
        let raw = match fs::read_to_string(&list_path) {
            Ok(s) => s,
            Err(e) => {
                warnings.push(format!("Cannot read Forge list {}: {e}", list_path.display()));
                continue;
            }
        };
        let rows: Vec<RawForgeRow> = match serde_json::from_str(&raw) {
            Ok(r) => r,
            Err(e) => {
                warnings.push(format!("Invalid Forge list {}: {e}", list_path.display()));
                continue;
            }
        };

        for row in rows {
            let id = row.id.unwrap_or_default().trim().to_string();
            if id.is_empty() {
                continue;
            }
            let req_flag = match row.required {
                Some(serde_json::Value::Bool(b)) => b,
                Some(serde_json::Value::String(ref s)) => s.eq_ignore_ascii_case("true"),
                _ => false,
            };
            let required = req_flag || id.to_ascii_lowercase().starts_with("required:");

            let display_name = row
                .name
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| id.clone());
            let category = row.version.unwrap_or_default().trim().to_string();
            let version = row.file_version.unwrap_or_default().trim().to_string();
            let author = row.author.unwrap_or_default().trim().to_string();
            let forge_key = format!("{folder}|{id}");
            let app_key = format!("forge:{forge_key}");

            let file_name = row.file_name.unwrap_or_default().trim().to_string();
            let is_honmod = file_name.to_ascii_lowercase().ends_with(".honmod");

            let mut fm = ForgeMod {
                forge_key,
                app_key,
                id: id.clone(),
                display_name,
                folder: folder.to_string(),
                category,
                version,
                author,
                required,
                is_honmod,
                honmod_filename: None,
                honmod_path: None,
                source_dir: dir.clone(),
                icon_path: find_forge_icon(&dir, &id),
                total_bytes: 0,
                missing_files: 0,
                blocked_files: 0,
                files: BTreeMap::new(),
            };

            if is_honmod {
                if let Some(clean) = clean_rel_path(&file_name) {
                    if !clean.contains('\\') {
                        let src = dir.join(&clean);
                        fm.honmod_filename = Some(clean);
                        if let Ok(meta) = fs::metadata(&src) {
                            fm.total_bytes = meta.len();
                            fm.honmod_path = Some(src);
                        } else {
                            fm.missing_files = 1;
                        }
                    } else {
                        fm.blocked_files = 1;
                    }
                } else {
                    fm.blocked_files = 1;
                }
            } else if let Some(list) = row.extracted_files {
                for entry in list {
                    let Some(rel) = clean_rel_path(&entry) else {
                        fm.blocked_files += 1;
                        continue;
                    };
                    if is_protected_rel_path(&rel) {
                        fm.blocked_files += 1;
                        continue;
                    }
                    let key_lower = rel.to_ascii_lowercase();
                    if fm.files.contains_key(&key_lower) {
                        continue;
                    }
                    let src = dir.join(&rel);
                    match fs::metadata(&src) {
                        Ok(meta) if meta.is_file() => {
                            fm.total_bytes += meta.len();
                            fm.files.insert(key_lower, (rel, src));
                        }
                        _ => {
                            fm.missing_files += 1;
                        }
                    }
                }
            }

            mods.retain(|x| !x.forge_key.eq_ignore_ascii_case(&fm.forge_key));
            mods.push(fm);
        }
    }

    (mods, detected, warnings)
}

fn find_forge_icon(dir: &Path, id: &str) -> Option<PathBuf> {
    let safe: String = id
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let icons = dir.join("icons");
    for suffix in ["_256.webp", ".png", ".webp", ".jpg", ".jpeg"] {
        let cand = icons.join(format!("{safe}{suffix}"));
        if cand.is_file() {
            return Some(cand);
        }
    }
    None
}

pub fn read_image_data_uri(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    if bytes.is_empty() || bytes.len() > 6 * 1024 * 1024 {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "webp" => "image/webp",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        _ => "application/octet-stream",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

pub fn clean_rel_path(p: &str) -> Option<String> {
    let trimmed = p.trim();
    if trimmed.is_empty() {
        return None;
    }
    let norm = trimmed.replace('/', "\\");
    if norm.starts_with('\\')
        || norm
            .chars()
            .any(|c| matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    {
        return None;
    }
    for part in norm.split('\\') {
        if part.is_empty() || part.trim_matches(|c| c == ' ' || c == '.').is_empty() {
            return None;
        }
    }
    Some(norm)
}

pub fn is_protected_rel_path(rel: &str) -> bool {
    let r = rel.to_ascii_lowercase();
    if r.starts_with("mods\\") || r.starts_with("filecache\\") {
        return true;
    }
    if r.contains('\\') {
        return false;
    }
    r.starts_with("resources")
        || matches!(
            r.as_str(),
            "installed_mods.json"
                | "autoexec.cfg"
                | "startup.cfg"
                | "login.cfg"
                | "mods"
                | "forge-switch.json"
                | "we-forge-state.json"
                | "ender-modman.json"
                | "worldender-modman.json"
        )
}

pub fn load_forge_switch_state(ext_dir: &Path) -> (ForgeSwitchState, Option<String>) {
    load_state_file(&ext_dir.join(FORGE_SWITCH_STATE), FORGE_SWITCH_STATE)
}

pub fn load_we_forge_state(we_forge_dir: &Path) -> (ForgeSwitchState, Option<String>) {
    load_state_file(&we_forge_dir.join(WE_FORGE_STATE), WE_FORGE_STATE)
}

fn load_state_file(path: &Path, label: &str) -> (ForgeSwitchState, Option<String>) {
    if !path.is_file() {
        return (ForgeSwitchState::default(), None);
    }
    let raw = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(e) => return (ForgeSwitchState::default(), Some(format!("Cannot read {label}: {e}"))),
    };
    let parsed: RawForgeSwitch = match serde_json::from_str(&raw) {
        Ok(p) => p,
        Err(e) => return (ForgeSwitchState::default(), Some(format!("Invalid {label}: {e}"))),
    };
    let mut state = ForgeSwitchState {
        on: parsed.on.unwrap_or_default(),
        honmod_ticks: val_to_i64(parsed.honmod.as_ref()),
        files: BTreeMap::new(),
    };
    if let Some(map) = parsed.files {
        for (rel_raw, arr) in map {
            if arr.len() < 3 {
                continue;
            }
            let Some(rel) = clean_rel_path(&rel_raw) else {
                continue;
            };
            let key = arr[0].as_str().unwrap_or("").to_string();
            let size = val_to_u64(Some(&arr[1]));
            let ticks = val_to_i64(Some(&arr[2]));
            state.files.insert(
                rel.to_ascii_lowercase(),
                (
                    rel,
                    PlacedFile {
                        forge_key: key,
                        size,
                        ticks,
                    },
                ),
            );
        }
    }
    (state, None)
}

pub fn save_forge_switch_state(ext_dir: &Path, state: &ForgeSwitchState) -> Result<(), String> {
    fs::create_dir_all(ext_dir).map_err(|e| format!("Cannot create extensions dir: {e}"))?;
    let mut out_files = BTreeMap::new();
    for (orig_rel, pf) in state.files.values() {
        out_files.insert(
            orig_rel.clone(),
            (pf.forge_key.clone(), pf.size, pf.ticks.to_string()),
        );
    }
    let payload = OutForgeSwitch {
        app: "Forge Switch",
        on: &state.on,
        honmod: state.honmod_ticks.to_string(),
        files: out_files,
    };
    let json = serde_json::to_string(&payload)
        .map_err(|e| format!("Cannot serialize {FORGE_SWITCH_STATE}: {e}"))?;
    let path = ext_dir.join(FORGE_SWITCH_STATE);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("Cannot write {FORGE_SWITCH_STATE}: {e}"))?;
    if let Err(err) = fs::rename(&tmp, &path) {
        if path.exists() {
            let _ = fs::remove_file(&path);
            fs::rename(&tmp, &path).map_err(|e| format!("Cannot replace {FORGE_SWITCH_STATE}: {e}"))?;
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Cannot save {FORGE_SWITCH_STATE}: {err}"));
        }
    }
    Ok(())
}

fn val_to_i64(v: Option<&serde_json::Value>) -> i64 {
    match v {
        Some(serde_json::Value::Number(n)) => n.as_i64().unwrap_or(0),
        Some(serde_json::Value::String(s)) => s.trim().parse::<i64>().unwrap_or(0),
        _ => 0,
    }
}

fn val_to_u64(v: Option<&serde_json::Value>) -> u64 {
    match v {
        Some(serde_json::Value::Number(n)) => n.as_u64().unwrap_or(0),
        Some(serde_json::Value::String(s)) => s.trim().parse::<u64>().unwrap_or(0),
        _ => 0,
    }
}

/// Filenames inside `extensions\mods\` that were copied there by legacy `ForgeSwitch`.
pub fn legacy_copied_honmod_filenames(state: &ForgeSwitchState) -> HashSet<String> {
    let mut set = HashSet::new();
    for (orig_rel, _) in state.files.values() {
        let lower = orig_rel.to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("mods\\") {
            if !rest.contains('\\') && rest.ends_with(".honmod") {
                set.insert(rest.to_string());
            }
        }
    }
    set
}

pub struct ForgeTarget<'a> {
    /// lowercase backslash rel path -> (display rel path, &ForgeMod, source path)
    pub files: BTreeMap<String, (String, &'a ForgeMod, PathBuf)>,
    /// forge_key_lower -> sorted list of winning mod display names
    pub overridden_by: HashMap<String, Vec<String>>,
}

pub fn compute_loose_target<'a>(mods: &'a [ForgeMod], wanted_lower: &HashSet<String>) -> ForgeTarget<'a> {
    let mut files: BTreeMap<String, (String, &'a ForgeMod, PathBuf)> = BTreeMap::new();
    let mut clash_sets: HashMap<String, HashSet<String>> = HashMap::new();

    for m in mods {
        if m.is_honmod {
            continue;
        }
        if !wanted_lower.contains(&m.forge_key.to_ascii_lowercase()) {
            continue;
        }
        for (rel_lower, (rel_disp, src)) in &m.files {
            if let Some((_, prev, _)) = files.get(rel_lower) {
                if !prev.forge_key.eq_ignore_ascii_case(&m.forge_key) {
                    clash_sets
                        .entry(prev.forge_key.to_ascii_lowercase())
                        .or_default()
                        .insert(m.display_name.clone());
                }
            }
            files.insert(rel_lower.clone(), (rel_disp.clone(), m, src.clone()));
        }
    }

    let mut overridden_by = HashMap::new();
    for (k, set) in clash_sets {
        let mut v: Vec<String> = set.into_iter().collect();
        v.sort_by_key(|s| s.to_ascii_lowercase());
        overridden_by.insert(k, v);
    }

    ForgeTarget {
        files,
        overridden_by,
    }
}

pub fn is_loose_mod_current(
    m: &ForgeMod,
    ext_dir: &Path,
    state: &ForgeSwitchState,
    active_target: &ForgeTarget<'_>,
    stale_mods_lower: &HashSet<String>,
) -> bool {
    if stale_mods_lower.contains(&m.forge_key.to_ascii_lowercase()) {
        return false;
    }
    for (rel_lower, (rel_disp, src)) in &m.files {
        let Some((_, winner, _)) = active_target.files.get(rel_lower) else {
            continue;
        };
        if !winner.forge_key.eq_ignore_ascii_case(&m.forge_key) {
            continue;
        }
        let Some((_, placed)) = state.files.get(rel_lower) else {
            return false;
        };
        let Ok(src_meta) = fs::metadata(src) else {
            return false;
        };
        if !matches_placed(&src_meta, placed) {
            return false;
        }
        let dst = ext_dir.join(rel_disp);
        let Ok(dst_meta) = fs::metadata(&dst) else {
            return false;
        };
        if !matches_placed(&dst_meta, placed) {
            return false;
        }
    }
    true
}

pub fn compute_stale_mod_keys(mods: &[ForgeMod], state: &ForgeSwitchState) -> HashSet<String> {
    let mut by_mod: HashMap<String, &ForgeMod> = HashMap::with_capacity(mods.len());
    for m in mods {
        if !m.is_honmod {
            by_mod.insert(m.forge_key.to_ascii_lowercase(), m);
        }
    }
    let mut stale = HashSet::new();
    for (rel_lower, (_, placed)) in &state.files {
        let mk = placed.forge_key.to_ascii_lowercase();
        if let Some(m) = by_mod.get(&mk) {
            if !m.files.contains_key(rel_lower) {
                stale.insert(mk);
            }
        }
    }
    stale
}

fn matches_placed(meta: &fs::Metadata, p: &PlacedFile) -> bool {
    meta.is_file() && meta.len() == p.size && file_mtime_dotnet_ticks(meta) == p.ticks
}

pub struct ForgeSyncReport {
    pub copied: usize,
    pub removed: usize,
    pub unchanged: usize,
    pub warnings: Vec<String>,
}

/// Safely copies/removes enabled Forge loose mods into `Juvio\extensions` tracked by
/// `extensions\forge-switch.json` (100% compatible with ForgeSwitch; never modifies Forge folders).
pub fn sync_forge_loose<F>(
    ext_dir: &Path,
    mods: &[ForgeMod],
    wanted_loose_keys: &HashSet<String>, // forge_key lowercase
    state: &mut ForgeSwitchState,
    mut on_progress: F,
) -> Result<ForgeSyncReport, String>
where
    F: FnMut(usize, usize),
{
    let target = compute_loose_target(mods, wanted_loose_keys);
    fs::create_dir_all(ext_dir).map_err(|e| format!("Cannot create extensions dir: {e}"))?;

    let mut report = ForgeSyncReport {
        copied: 0,
        removed: 0,
        unchanged: 0,
        warnings: Vec::new(),
    };

    if target.files.is_empty() && state.files.is_empty() && state.on.is_empty() {
        return Ok(report);
    }

    // Check available disk space (+ 200 MB headroom) for newly copied files
    let mut needed_bytes: u64 = 0;
    for (rel_lower, (_, _, src)) in &target.files {
        if !state.files.contains_key(rel_lower) {
            if let Ok(meta) = fs::metadata(src) {
                needed_bytes = needed_bytes.saturating_add(meta.len());
            }
        }
    }
    if let Some(avail) = crate::win_ops::available_disk_space(ext_dir) {
        let headroom = 200 * 1024 * 1024;
        if avail < needed_bytes.saturating_add(headroom) {
            return Err(format!(
                "Not enough free disk space on drive (need {} MB + 200 MB free)",
                needed_bytes / (1024 * 1024)
            ));
        }
    }

    let total = state.files.len() + target.files.len();
    let mut done = 0usize;

    let apply_res: Result<(), String> = (|| {
        // 1. Remove files no longer in target (including legacy mods\*.honmod copies from ForgeSwitch)
        let existing_keys: Vec<String> = state.files.keys().cloned().collect();
        for rel_lower in existing_keys {
            done += 1;
            if done % 50 == 0 || done == total {
                on_progress(done, total);
            }
            if target.files.contains_key(&rel_lower) {
                continue;
            }
            let (rel_disp, placed) = state.files.remove(&rel_lower).unwrap();
            let dst = ext_dir.join(&rel_disp);
            if let Ok(meta) = fs::metadata(&dst) {
                if !matches_placed(&meta, &placed) {
                    report.warnings.push(format!(
                        "Not deleted (modified externally): {rel_disp}"
                    ));
                } else if let Err(e) = safe_unlink(&dst, None) {
                    report
                        .warnings
                        .push(format!("Failed deleting {rel_disp}: {e}"));
                } else {
                    report.removed += 1;
                    if let Some(parent) = dst.parent() {
                        remove_empty_dirs(parent, ext_dir);
                    }
                }
            }
        }

        // 2. Copy new / updated files into `extensions`
        for (rel_lower, (rel_disp, m, src)) in &target.files {
            done += 1;
            if done % 50 == 0 || done == total {
                on_progress(done, total);
            }
            let Ok(src_meta) = fs::metadata(src) else {
                report.warnings.push(format!(
                    "Missing source file in Forge ({}): {rel_disp}",
                    m.display_name
                ));
                continue;
            };
            let now_placed = PlacedFile {
                forge_key: m.forge_key.clone(),
                size: src_meta.len(),
                ticks: file_mtime_dotnet_ticks(&src_meta),
            };
            let dst = ext_dir.join(rel_disp);
            let prev = state.files.get(rel_lower).map(|(_, p)| p.clone());
            if let Ok(dst_meta) = fs::metadata(&dst) {
                if matches_placed(&dst_meta, &now_placed) {
                    state
                        .files
                        .insert(rel_lower.clone(), (rel_disp.clone(), now_placed));
                    report.unchanged += 1;
                    continue;
                }
                let Some(ref old_p) = prev else {
                    report.warnings.push(format!(
                        "Skipped (file already existed before ModMan): {rel_disp}"
                    ));
                    continue;
                };
                if !matches_placed(&dst_meta, old_p) {
                    report.warnings.push(format!(
                        "Skipped (file was modified externally): {rel_disp}"
                    ));
                    continue;
                }
                clear_readonly(&dst);
            }
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Cannot create directory for {rel_disp}: {e}"))?;
            }
            copy_file_atomic(src, &dst, &src_meta, rel_disp)?;
            let final_ticks = fs::metadata(&dst)
                .map(|m2| file_mtime_dotnet_ticks(&m2))
                .unwrap_or(now_placed.ticks);
            state.files.insert(
                rel_lower.clone(),
                (
                    rel_disp.clone(),
                    PlacedFile {
                        forge_key: m.forge_key.clone(),
                        size: now_placed.size,
                        ticks: final_ticks,
                    },
                ),
            );
            report.copied += 1;
        }

        // Update `on` list to the active loose Forge mods
        let mut on_list: Vec<String> = mods
            .iter()
            .filter(|m| !m.is_honmod && wanted_loose_keys.contains(&m.forge_key.to_ascii_lowercase()))
            .map(|m| m.forge_key.clone())
            .collect();
        on_list.sort_by_key(|s| s.to_ascii_lowercase());
        state.on = on_list;
        Ok(())
    })();

    if !state.files.is_empty() || !state.on.is_empty() || ext_dir.join(FORGE_SWITCH_STATE).exists() {
        let _ = save_forge_switch_state(ext_dir, state);
    }
    apply_res?;
    Ok(report)
}

/// Safely removes tracked hard links/files from a previous `Juvio\we-forge` staging folder
/// (without touching Forge's original files) and deletes empty `we-forge\`.
pub fn cleanup_stale_we_forge<F>(
    we_forge_dir: &Path,
    mut on_progress: F,
) -> Result<(usize, Vec<String>), String>
where
    F: FnMut(usize, usize),
{
    let state_path = we_forge_dir.join(WE_FORGE_STATE);
    if !state_path.is_file() {
        return Ok((0, Vec::new()));
    }
    let (old_state, warn) = load_we_forge_state(we_forge_dir);
    let mut warnings = Vec::new();
    if let Some(w) = warn {
        warnings.push(w);
        return Ok((0, warnings));
    }
    let total = old_state.files.len();
    let mut removed = 0usize;
    for (idx, (rel_disp, _)) in old_state.files.values().enumerate() {
        if idx % 100 == 0 || idx + 1 == total {
            on_progress(idx + 1, total);
        }
        let dst = we_forge_dir.join(rel_disp);
        if dst.is_file() {
            // we-forge was strictly owned by WorldEnder ModMan; remove tracked entry directly (unlinking a hard link never modifies Forge's original).
            if let Err(e) = safe_unlink(&dst, None) {
                warnings.push(format!("Failed removing we-forge\\{rel_disp}: {e}"));
                continue;
            }
            removed += 1;
            if let Some(parent) = dst.parent() {
                remove_empty_dirs(parent, we_forge_dir);
            }
        }
    }
    let _ = fs::remove_file(&state_path);
    if we_forge_dir.is_dir() {
        let empty = fs::read_dir(we_forge_dir)
            .map(|mut rd| rd.next().is_none())
            .unwrap_or(false);
        if empty {
            let _ = fs::remove_dir(we_forge_dir);
        }
    }
    Ok((removed, warnings))
}

fn copy_file_atomic(
    src: &Path,
    dst: &Path,
    src_meta: &fs::Metadata,
    rel_disp: &str,
) -> Result<(), String> {
    let tmp = dst.with_file_name(format!(
        "{}.we-tmp",
        dst.file_name().and_then(|n| n.to_str()).unwrap_or("file")
    ));
    let res = (|| -> Result<(), String> {
        fs::copy(src, &tmp).map_err(|e| format!("Copy failed for {rel_disp}: {e}"))?;
        clear_readonly(&tmp);
        if let Ok(mtime) = src_meta.modified() {
            if let Ok(f) = fs::File::options().write(true).open(&tmp) {
                let _ = f.set_modified(mtime);
            }
        }
        if dst.exists() {
            let _ = fs::remove_file(dst);
        }
        fs::rename(&tmp, dst).map_err(|e| format!("Replace failed for {rel_disp}: {e}"))?;
        Ok(())
    })();
    if res.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    res
}

fn safe_unlink(dst: &Path, linked_source: Option<&Path>) -> Result<(), std::io::Error> {
    match fs::remove_file(dst) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
            clear_readonly(dst);
            let res = fs::remove_file(dst);
            if let Some(src) = linked_source {
                if let Ok(meta) = fs::metadata(src) {
                    let mut perms = meta.permissions();
                    perms.set_readonly(true);
                    let _ = fs::set_permissions(src, perms);
                }
            }
            res
        }
        Err(e) => Err(e),
    }
}

fn clear_readonly(path: &Path) {
    if let Ok(meta) = fs::metadata(path) {
        let mut perms = meta.permissions();
        if perms.readonly() {
            perms.set_readonly(false);
            let _ = fs::set_permissions(path, perms);
        }
    }
}

fn remove_empty_dirs(mut dir: &Path, ext_dir: &Path) {
    let keep_mods = ext_dir.join("mods");
    while dir.starts_with(ext_dir) && dir != ext_dir && dir != keep_mods {
        let empty = fs::read_dir(dir)
            .map(|mut rd| rd.next().is_none())
            .unwrap_or(false);
        if !empty {
            break;
        }
        if fs::remove_dir(dir).is_err() {
            break;
        }
        let Some(parent) = dir.parent() else { break };
        dir = parent;
    }
}

pub fn clear_filecache(docs_juvio_dir: &Path) -> usize {
    let cache = docs_juvio_dir.join("extensions").join("filecache");
    if !cache.is_dir() {
        return 0;
    }
    let mut removed = 0usize;
    fn walk(dir: &Path, count: &mut usize) {
        let Ok(rd) = fs::read_dir(dir) else { return };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_dir() {
                walk(&p, count);
            } else if p.is_file() && fs::remove_file(&p).is_ok() {
                *count += 1;
            }
        }
    }
    walk(&cache, &mut removed);
    removed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_copy_sync_and_we_forge_cleanup() {
        let base = std::env::temp_dir().join(format!(
            "we-forge-test-{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let kongor = base.join("KONGOR");
        let we_forge = base.join("we-forge");
        let ext = base.join("extensions");
        fs::create_dir_all(kongor.join("heroes/kane")).unwrap();
        fs::create_dir_all(we_forge.join("heroes/kane")).unwrap();

        let src = kongor.join("heroes/kane/test.tga");
        fs::write(&src, b"kane-model-bytes").unwrap();
        let src_meta = fs::metadata(&src).unwrap();

        let mut files = BTreeMap::new();
        files.insert(
            "heroes\\kane\\test.tga".to_string(),
            ("heroes\\kane\\test.tga".to_string(), src.clone()),
        );
        let mods = vec![ForgeMod {
            forge_key: "KONGOR|KaneTest".to_string(),
            app_key: "forge:KONGOR|KaneTest".to_string(),
            id: "KaneTest".to_string(),
            display_name: "KaneTest".to_string(),
            folder: "KONGOR".to_string(),
            category: "Avatars-in-game".to_string(),
            version: "1.0".to_string(),
            author: String::new(),
            required: false,
            is_honmod: false,
            honmod_filename: None,
            honmod_path: None,
            source_dir: kongor.clone(),
            icon_path: None,
            total_bytes: src_meta.len(),
            missing_files: 0,
            blocked_files: 0,
            files,
        }];

        let mut state = ForgeSwitchState::default();
        let wanted: HashSet<String> = ["kongor|kanetest".to_string()].into_iter().collect();
        let r1 = sync_forge_loose(&ext, &mods, &wanted, &mut state, |_, _| {}).unwrap();
        assert_eq!(r1.copied, 1);
        let dst = ext.join("heroes/kane/test.tga");
        assert!(dst.is_file());
        assert!(ext.join(FORGE_SWITCH_STATE).is_file());

        // Turn off -> removes copy from extensions, keeps src intact
        let empty = HashSet::new();
        let r2 = sync_forge_loose(&ext, &mods, &empty, &mut state, |_, _| {}).unwrap();
        assert_eq!(r2.removed, 1);
        assert!(!dst.exists());
        assert!(src.is_file());

        // Stale we-forge cleanup: unlinks hard link, removes empty we-forge dir, keeps src intact
        let wf_link = we_forge.join("heroes/kane/test.tga");
        let _ = fs::hard_link(&src, &wf_link).or_else(|_| fs::copy(&src, &wf_link).map(|_| ()));
        let json = serde_json::json!({
            "app": "WorldEnder ModMan",
            "on": ["KONGOR|KaneTest"],
            "honmod": "0",
            "files": {
                "heroes\\kane\\test.tga": ["KONGOR|KaneTest", src_meta.len(), file_mtime_dotnet_ticks(&src_meta).to_string()]
            }
        });
        fs::write(we_forge.join(WE_FORGE_STATE), json.to_string()).unwrap();
        let (cleaned, warns) = cleanup_stale_we_forge(&we_forge, |_, _| {}).unwrap();
        assert_eq!(cleaned, 1);
        assert!(warns.is_empty());
        assert!(!we_forge.exists());
        assert!(src.is_file());

        let _ = fs::remove_dir_all(&base);
    }
}
