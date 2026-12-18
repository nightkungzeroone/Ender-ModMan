use crate::models::{
    AppConfig, ImportStartupResult, CONFIG_FILE_NAME, DEFAULT_LAUNCH_ARGS,
    LEGACY_CONFIG_FILE_NAME, OLD_WE_FORGE_ARGS,
};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

pub fn resolve_config_path() -> (PathBuf, bool) {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            // Avoid writing next to target\debug binary during `cargo run` / `tauri dev`
            let in_cargo_target = dir
                .to_string_lossy()
                .to_ascii_lowercase()
                .contains("\\src-tauri\\target\\");
            if !in_cargo_target {
                let candidate = dir.join(CONFIG_FILE_NAME);
                let legacy = dir.join(LEGACY_CONFIG_FILE_NAME);
                if candidate.exists() || legacy.exists() || is_dir_writable(dir) {
                    return (candidate, true);
                }
            }
        }
    }
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    let dir = base.join("Ender-ModMan");
    let _ = fs::create_dir_all(&dir);
    (dir.join(CONFIG_FILE_NAME), false)
}

pub fn startup_settings_beside_exe() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let candidate = dir.join("startup_settings.json");
    if candidate.is_file() {
        Some(candidate)
    } else {
        None
    }
}

fn is_dir_writable(dir: &Path) -> bool {
    let probe = dir.join(".we-write-probe");
    match fs::write(&probe, b"") {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn load_config_from_paths(path: &Path, legacy_candidates: &[PathBuf]) -> AppConfig {
    let mut cfg = if let Ok(raw) = fs::read_to_string(path) {
        serde_json::from_str::<AppConfig>(&raw).unwrap_or_default()
    } else if let Some(migrated) = legacy_candidates.iter().find_map(|legacy| {
        let raw = fs::read_to_string(legacy).ok()?;
        serde_json::from_str::<AppConfig>(&raw).ok()
    }) {
        // Persist migrated copy to ender-modman.json while leaving legacy file intact as backup
        let _ = save_config(&migrated, path);
        migrated
    } else {
        AppConfig::default()
    };
    // Auto-revert unmodified we-forge launch args back to the standard extensions default
    if is_old_we_forge_args(&cfg.launch_args) {
        cfg.launch_args = DEFAULT_LAUNCH_ARGS.to_string();
    }
    cfg
}

pub fn load_config() -> (AppConfig, PathBuf, bool) {
    let (path, portable) = resolve_config_path();
    let mut legacy = vec![path.with_file_name(LEGACY_CONFIG_FILE_NAME)];
    if !portable {
        if let Ok(base) = std::env::var("APPDATA") {
            legacy.push(
                PathBuf::from(base)
                    .join("WorldEnder-ModMan")
                    .join(LEGACY_CONFIG_FILE_NAME),
            );
        }
    }
    let cfg = load_config_from_paths(&path, &legacy);
    (cfg, path, portable)
}

fn is_old_we_forge_args(args: &str) -> bool {
    let norm = args.trim().replace('\'', "\"");
    norm.eq_ignore_ascii_case(OLD_WE_FORGE_ARGS)
}

pub fn save_config(cfg: &AppConfig, path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("Failed to write config: {e}"))?;
    if let Err(err) = fs::rename(&tmp, path) {
        if path.exists() {
            let _ = fs::remove_file(path);
            fs::rename(&tmp, path).map_err(|e| format!("Failed to replace config: {e}"))?;
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Failed to save config: {err}"));
        }
    }
    Ok(())
}

#[derive(Debug, Deserialize)]
struct LegacyStartupSettings {
    game_dir: Option<String>,
    mods_state: Option<BTreeMap<String, bool>>,
    cl_args: Option<Vec<String>>,
    autoenable_new_mods: Option<bool>,
    show_mod_versions: Option<bool>,
}

pub fn import_startup_settings(
    path: &Path,
    cfg: &mut AppConfig,
    installed_filenames: &[String],
) -> Result<ImportStartupResult, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    let legacy: LegacyStartupSettings = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid startup_settings.json: {e}"))?;

    let mut imported_game_dir = None;
    if let Some(gd) = legacy.game_dir {
        if crate::finder::is_game_folder(Path::new(&gd)) {
            cfg.game_dir = Some(gd.clone());
            imported_game_dir = Some(gd);
        }
    }

    let mut imported_launch_args = None;
    if let Some(args) = legacy.cl_args {
        if !args.is_empty() {
            let joined = args
                .into_iter()
                .map(|a| {
                    if a.contains(' ') && !(a.starts_with('"') && a.ends_with('"')) {
                        format!("\"{a}\"")
                    } else {
                        a
                    }
                })
                .collect::<Vec<_>>()
                .join(" ");
            cfg.launch_args = joined.clone();
            imported_launch_args = Some(joined);
        }
    }

    if let Some(ae) = legacy.autoenable_new_mods {
        cfg.auto_enable_new_mods = ae;
    }
    if let Some(sv) = legacy.show_mod_versions {
        cfg.show_mod_versions = sv;
    }

    let mut imported_count = 0usize;
    let mut matched_installed = 0usize;
    let mut missing_files = Vec::new();

    if let Some(states) = legacy.mods_state {
        for (filename, enabled) in states {
            if !filename.to_ascii_lowercase().ends_with(".honmod") {
                continue;
            }
            if let Some(actual) = installed_filenames
                .iter()
                .find(|f| f.eq_ignore_ascii_case(&filename))
            {
                let key = format!("honmod:{actual}");
                cfg.enabled_mods.insert(key, enabled);
                matched_installed += 1;
                if enabled {
                    imported_count += 1;
                }
            } else if enabled {
                missing_files.push(filename);
            }
        }
    }

    Ok(ImportStartupResult {
        imported_count,
        matched_installed,
        missing_files,
        imported_launch_args,
        imported_game_dir,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_legacy_config_migration() {
        let dir = std::env::temp_dir().join(format!(
            "ender-modman-cfg-test-{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let legacy = dir.join(LEGACY_CONFIG_FILE_NAME);
        let current = dir.join(CONFIG_FILE_NAME);
        let mut old_cfg = AppConfig::default();
        old_cfg.language = "th".to_string();
        old_cfg.view_mode = "grid".to_string();
        save_config(&old_cfg, &legacy).unwrap();

        let loaded = load_config_from_paths(&current, std::slice::from_ref(&legacy));
        assert_eq!(loaded.language, "th");
        assert_eq!(loaded.view_mode, "grid");
        assert!(current.is_file());
        assert!(legacy.is_file()); // legacy kept intact as backup
        assert!(!loaded.enable_forge_integration);

        // Explicitly clearing catalogUrl must persist across reloads instead of silently refilling
        let mut cleared = loaded.clone();
        cleared.catalog_url = String::new();
        save_config(&cleared, &current).unwrap();
        let reloaded = load_config_from_paths(&current, &[]);
        assert_eq!(reloaded.catalog_url, "");

        let _ = fs::remove_dir_all(&dir);
    }
}
