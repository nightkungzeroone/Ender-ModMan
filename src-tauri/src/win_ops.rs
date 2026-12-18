use crate::models::{CopySettingsResult, ProcessStatus};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const GAME_EXE: &str = "heroesofnewerth.exe";
pub const LAUNCHER_EXE: &str = "juvio.exe";

pub fn process_status() -> ProcessStatus {
    #[cfg(windows)]
    {
        let game_pids = find_pids_by_name(GAME_EXE);
        let launcher_pids = find_pids_by_name(LAUNCHER_EXE);
        let plain_launcher_open = if launcher_pids.is_empty() {
            false
        } else {
            launcher_missing_mod_args()
        };
        ProcessStatus {
            game_running: !game_pids.is_empty(),
            launcher_running: !launcher_pids.is_empty(),
            plain_launcher_open,
        }
    }
    #[cfg(not(windows))]
    {
        ProcessStatus::default()
    }
}

#[cfg(windows)]
pub fn find_pids_by_name(exe_name: &str) -> Vec<u32> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    let mut pids = Vec::new();
    let target = exe_name.to_ascii_lowercase();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return pids;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase();
                if name == target {
                    pids.push(entry.th32ProcessID);
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
    pids
}

#[cfg(windows)]
pub fn list_process_executables(exe_name: &str) -> Vec<String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    let mut out = Vec::new();
    for pid in find_pids_by_name(exe_name) {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                continue;
            }
            let mut buf = vec![0u16; 1024];
            let mut len = buf.len() as u32;
            if QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0 {
                out.push(String::from_utf16_lossy(&buf[..len as usize]));
            }
            CloseHandle(h);
        }
    }
    out
}

#[cfg(windows)]
fn launcher_missing_mod_args() -> bool {
    use std::collections::{HashMap, HashSet};
    use std::sync::{Mutex, OnceLock};

    static CACHE: OnceLock<Mutex<HashMap<u32, String>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));

    let pids = find_pids_by_name(LAUNCHER_EXE);
    if pids.is_empty() {
        cache.lock().unwrap().clear();
        return false;
    }

    let pid_set: HashSet<u32> = pids.iter().copied().collect();
    let need_query = {
        let mut g = cache.lock().unwrap();
        g.retain(|pid, _| pid_set.contains(pid));
        pids.iter().any(|pid| !g.contains_key(pid))
    };

    if need_query {
        let output = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Get-CimInstance Win32_Process -Filter \"Name='juvio.exe'\" | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        if let Ok(out) = output {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut g = cache.lock().unwrap();
            for line in text.lines() {
                if let Some((pid_s, cmd)) = line.split_once('\t') {
                    if let Ok(pid) = pid_s.trim().parse::<u32>() {
                        g.insert(pid, cmd.trim().to_ascii_lowercase());
                    }
                }
            }
            // Also cache any live PID that returned no line so we don't spin PowerShell every 2.8s
            for pid in &pids {
                g.entry(*pid).or_default();
            }
        }
    }

    let g = cache.lock().unwrap();
    for pid in &pids {
        if let Some(lower) = g.get(pid) {
            if lower.is_empty() {
                continue;
            }
            if !lower.contains("extensions") {
                return true;
            }
        }
    }
    false
}

pub fn launch_modded(game_dir: &Path, launch_args: &str) -> Result<(), String> {
    let exe = game_dir.join("bin").join(LAUNCHER_EXE);
    if !exe.is_file() {
        return Err(format!("Launcher not found: {}", exe.display()));
    }
    #[cfg(windows)]
    {
        Command::new(&exe)
            .raw_arg(launch_args)
            .current_dir(game_dir)
            .spawn()
            .map_err(|e| format!("Failed to start juvio.exe: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = launch_args;
        Err("Launching is only supported on Windows".to_string())
    }
}

pub fn close_process(exe_name: &str, force: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill.exe");
        if force {
            cmd.arg("/F");
        }
        cmd.args(["/IM", exe_name, "/T"]);
        let status = cmd
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed running taskkill: {e}"))?;
        if !force {
            // Give the process a short grace window to exit
            for _ in 0..10 {
                if find_pids_by_name(exe_name).is_empty() {
                    return Ok(true);
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
        }
        let _ = status;
        Ok(find_pids_by_name(exe_name).is_empty())
    }
    #[cfg(not(windows))]
    {
        let _ = (exe_name, force);
        Ok(true)
    }
}

pub fn close_launcher() -> Result<(), String> {
    let closed = close_process(LAUNCHER_EXE, false)?;
    if !closed {
        let _ = close_process(LAUNCHER_EXE, true)?;
    }
    Ok(())
}

pub fn open_in_explorer(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Err(format!("Path does not exist: {}", path.display()));
    }
    #[cfg(windows)]
    {
        if path.is_file() {
            Command::new("explorer.exe")
                .arg(format!("/select,{}", path.display()))
                .spawn()
                .map_err(|e| format!("Cannot open Explorer: {e}"))?;
        } else {
            Command::new("explorer.exe")
                .arg(path)
                .spawn()
                .map_err(|e| format!("Cannot open Explorer: {e}"))?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Explorer only supported on Windows".to_string())
    }
}

pub fn create_desktop_shortcut(game_dir: &Path, launch_args: &str) -> Result<PathBuf, String> {
    let desktop = crate::finder::desktop_dir()
        .ok_or_else(|| "Could not resolve Desktop folder".to_string())?;
    let lnk = desktop.join("HoNR Modded.lnk");
    let target = game_dir.join("bin").join(LAUNCHER_EXE);
    if !target.is_file() {
        return Err(format!("Launcher not found: {}", target.display()));
    }
    let icon = game_dir.join("heroes of newerth").join("game.ico");

    #[cfg(windows)]
    {
        let esc = |s: &str| s.replace('\'', "''");
        let icon_line = if icon.is_file() {
            format!("$s.IconLocation = '{}';", esc(&icon.to_string_lossy()))
        } else {
            String::new()
        };
        let script = format!(
            "$w = New-Object -ComObject WScript.Shell; \
             $s = $w.CreateShortcut('{}'); \
             $s.TargetPath = '{}'; \
             $s.Arguments = '{}'; \
             $s.WorkingDirectory = '{}'; \
             $s.Description = 'Heroes of Newerth Reborn (Modded)'; \
             {} \
             $s.Save();",
            esc(&lnk.to_string_lossy()),
            esc(&target.to_string_lossy()),
            esc(launch_args),
            esc(&game_dir.to_string_lossy()),
            icon_line,
        );
        let out = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed creating shortcut: {e}"))?;
        if !out.status.success() {
            return Err(format!(
                "Shortcut script failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        Ok(lnk)
    }
    #[cfg(not(windows))]
    {
        let _ = (launch_args, icon);
        Err("Shortcuts only supported on Windows".to_string())
    }
}

pub fn has_vanilla_settings(docs_juvio: &Path) -> bool {
    let src = docs_juvio.join("Heroes of Newerth");
    src.join("game_settings_local.cfg").is_file()
        || src.join("startup.cfg").is_file()
        || src.join("bindings").is_dir()
        || src.join("luadata").is_dir()
}

pub fn has_extensions_settings(docs_juvio: &Path) -> bool {
    let dst = docs_juvio.join("extensions");
    dst.join("game_settings_local.cfg").is_file()
        || dst.join("startup.cfg").is_file()
        || dst.join("bindings").is_dir()
        || dst.join("luadata").is_dir()
}

pub fn copy_vanilla_settings(docs_juvio: &Path) -> Result<CopySettingsResult, String> {
    let src = docs_juvio.join("Heroes of Newerth");
    let dst = docs_juvio.join("extensions");
    if !src.is_dir() {
        return Err(format!(
            "Vanilla settings folder not found: {}",
            src.display()
        ));
    }
    fs::create_dir_all(&dst).map_err(|e| format!("Cannot create {}: {e}", dst.display()))?;

    let mut files_copied = 0usize;
    let mut warnings = Vec::new();

    // Copy top-level .cfg files
    if let Ok(rd) = fs::read_dir(&src) {
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("cfg"))
                    .unwrap_or(false)
            {
                let name = entry.file_name();
                match fs::copy(&p, dst.join(&name)) {
                    Ok(_) => files_copied += 1,
                    Err(e) => warnings.push(format!("Failed copying {}: {e}", name.to_string_lossy())),
                }
            }
        }
    }

    // Copy bindings/ and luadata/ directories recursively
    for sub in ["bindings", "luadata"] {
        let sdir = src.join(sub);
        if sdir.is_dir() {
            copy_dir_recursive(&sdir, &dst.join(sub), &mut files_copied, &mut warnings);
        }
    }

    Ok(CopySettingsResult {
        files_copied,
        warnings,
    })
}

fn copy_dir_recursive(src: &Path, dst: &Path, count: &mut usize, warnings: &mut Vec<String>) {
    if let Err(e) = fs::create_dir_all(dst) {
        warnings.push(format!("Cannot create {}: {e}", dst.display()));
        return;
    }
    let Ok(rd) = fs::read_dir(src) else { return };
    for entry in rd.flatten() {
        let p = entry.path();
        let target = dst.join(entry.file_name());
        if p.is_dir() {
            copy_dir_recursive(&p, &target, count, warnings);
        } else if p.is_file() {
            match fs::copy(&p, &target) {
                Ok(_) => *count += 1,
                Err(e) => warnings.push(format!("Failed copying {}: {e}", p.display())),
            }
        }
    }
}

pub fn available_disk_space(path: &Path) -> Option<u64> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

        let wide: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let mut avail: u64 = 0;
        let ok = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut avail as *mut u64,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if ok != 0 {
            Some(avail)
        } else {
            None
        }
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        None
    }
}
