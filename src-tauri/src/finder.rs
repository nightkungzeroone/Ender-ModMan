use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct GameManifestInfo {
    pub version: Option<String>,
    pub branch: Option<String>,
    pub manifest_id: Option<String>,
}

pub fn is_game_folder(root: &Path) -> bool {
    root.join("bin").join("juvio.exe").is_file()
        && root.join("heroes of newerth").join("resources0.jz").is_file()
}

pub fn normalize_folder_candidate(text: &str) -> Option<PathBuf> {
    let mut s = text.trim().to_string();
    if let Some(idx) = s.to_ascii_lowercase().find("juvio.exe") {
        s.truncate(idx);
    }
    let s = s.trim().trim_matches('"').trim();
    if s.len() < 3 {
        return None;
    }
    let mut p = PathBuf::from(s);
    if !p.is_absolute() {
        return None;
    }
    if p.file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.eq_ignore_ascii_case("bin"))
        .unwrap_or(false)
    {
        p.pop();
    }
    Some(p)
}

pub fn find_game_dir(chosen: Option<&str>) -> Option<PathBuf> {
    let mut candidates: Vec<String> = Vec::new();
    if let Some(c) = chosen {
        if !c.trim().is_empty() {
            candidates.push(c.to_string());
        }
    }

    #[cfg(windows)]
    {
        candidates.extend(installed_from_registry());
        candidates.extend(running_juvio_paths());
    }

    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push(Path::new(&local).join("Juvio").to_string_lossy().to_string());
    }

    #[cfg(windows)]
    {
        for drive in fixed_drives() {
            for sub in [
                "Juvio",
                "Games\\Juvio",
                "Game\\Juvio",
                "Program Files\\Juvio",
                "Program Files (x86)\\Juvio",
                "Heroes of Newerth Reborn",
                "Games\\Heroes of Newerth Reborn",
            ] {
                candidates.push(format!("{drive}{sub}"));
            }
        }
    }

    for raw in candidates {
        if let Some(path) = normalize_folder_candidate(&raw) {
            if is_game_folder(&path) {
                return Some(path);
            }
        }
    }
    None
}

pub fn read_game_manifest(game_dir: &Path) -> GameManifestInfo {
    let manifest_path = game_dir.join("cache").join("installed_manifest.txt");
    let raw = match fs::read_to_string(&manifest_path) {
        Ok(s) => s,
        Err(_) => {
            return GameManifestInfo {
                version: None,
                branch: None,
                manifest_id: None,
            }
        }
    };
    let line = raw.lines().next().unwrap_or("").trim();
    // Format: <id> <hash> <url> <version> <branch>
    let parts: Vec<&str> = line.split_whitespace().collect();
    if parts.len() >= 5 {
        GameManifestInfo {
            version: Some(parts[3].to_string()),
            branch: Some(parts[4].to_string()),
            manifest_id: Some(format!("{}:{}", parts[0], parts[1])),
        }
    } else if parts.len() >= 4 {
        GameManifestInfo {
            version: Some(parts[3].to_string()),
            branch: None,
            manifest_id: Some(format!("{}:{}", parts[0], parts[1])),
        }
    } else {
        GameManifestInfo {
            version: None,
            branch: None,
            manifest_id: None,
        }
    }
}

pub fn documents_juvio_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        if let Some(docs) = windows_documents_dir() {
            return Some(docs.join("Juvio"));
        }
    }
    std::env::var("USERPROFILE")
        .ok()
        .map(|u| PathBuf::from(u).join("Documents").join("Juvio"))
}

pub fn desktop_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        if let Some(desk) = windows_known_folder(&windows_sys::Win32::UI::Shell::FOLDERID_Desktop) {
            return Some(desk);
        }
    }
    std::env::var("USERPROFILE")
        .ok()
        .map(|u| PathBuf::from(u).join("Desktop"))
}

#[cfg(windows)]
fn windows_documents_dir() -> Option<PathBuf> {
    windows_known_folder(&windows_sys::Win32::UI::Shell::FOLDERID_Documents)
}

#[cfg(windows)]
fn windows_known_folder(id: &windows_sys::core::GUID) -> Option<PathBuf> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::UI::Shell::SHGetKnownFolderPath;

    unsafe {
        let mut ptr = std::ptr::null_mut();
        let hr = SHGetKnownFolderPath(id, 0, std::ptr::null_mut(), &mut ptr);
        if hr != 0 || ptr.is_null() {
            return None;
        }
        let mut len = 0usize;
        while *ptr.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(ptr, len);
        let os = OsString::from_wide(slice);
        CoTaskMemFree(ptr as *const std::ffi::c_void);
        Some(PathBuf::from(os))
    }
}

#[cfg(windows)]
fn installed_from_registry() -> Vec<String> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut out = Vec::new();
    let hives = [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE];
    let views = [KEY_READ | KEY_WOW64_64KEY, KEY_READ | KEY_WOW64_32KEY];

    for hive in hives {
        let root = RegKey::predef(hive);
        for view in views {
            if let Ok(list) =
                root.open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall", view)
            {
                for name in list.enum_keys().flatten() {
                    if let Ok(sub) = list.open_subkey_with_flags(&name, view) {
                        let uninstall: String = sub.get_value("UninstallString").unwrap_or_default();
                        let display: String = sub.get_value("DisplayName").unwrap_or_default();
                        if uninstall.to_ascii_lowercase().contains("juvio.exe")
                            || display.to_ascii_lowercase().contains("heroes of newerth: reborn")
                        {
                            if let Ok(loc) = sub.get_value::<String, _>("InstallLocation") {
                                if !loc.is_empty() {
                                    out.push(loc);
                                }
                            }
                            if !uninstall.is_empty() {
                                out.push(uninstall);
                            }
                        }
                    }
                }
            }
            if let Ok(link) =
                root.open_subkey_with_flags("Software\\Classes\\hon\\shell\\open\\command", view)
            {
                if let Ok(cmd) = link.get_value::<String, _>("") {
                    out.push(cmd);
                }
            }
        }
    }
    out
}

#[cfg(windows)]
fn running_juvio_paths() -> Vec<String> {
    crate::win_ops::list_process_executables("juvio.exe")
}

#[cfg(windows)]
fn fixed_drives() -> Vec<String> {
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};
    const DRIVE_FIXED: u32 = 3;
    let mut out = Vec::new();
    let mask = unsafe { GetLogicalDrives() };
    for i in 0..26u8 {
        if (mask & (1 << i)) == 0 {
            continue;
        }
        let letter = (b'A' + i) as char;
        let root = format!("{letter}:\\");
        let wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
        let kind = unsafe { GetDriveTypeW(wide.as_ptr()) };
        if kind == DRIVE_FIXED {
            out.push(root);
        }
    }
    out
}

pub fn file_mtime_dotnet_ticks(meta: &fs::Metadata) -> i64 {
    const UNIX_EPOCH_DOTNET_TICKS: i64 = 621_355_968_000_000_000;
    match meta.modified() {
        Ok(t) => match t.duration_since(std::time::UNIX_EPOCH) {
            Ok(d) => {
                UNIX_EPOCH_DOTNET_TICKS
                    + (d.as_secs() as i64) * 10_000_000
                    + (d.subsec_nanos() as i64) / 100
            }
            Err(_) => 0,
        },
        Err(_) => 0,
    }
}

pub fn file_mtime_iso(meta: &fs::Metadata) -> Option<String> {
    let t = meta.modified().ok()?;
    let dt: chrono::DateTime<chrono::Utc> = t.into();
    Some(dt.to_rfc3339())
}
