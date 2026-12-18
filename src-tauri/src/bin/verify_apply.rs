//! Read-only verifier: replays the user's currently enabled HoNR_ModMan mods into a temp .jz
//! and compares entry-by-entry against the live `extensions\resources0.jz`, without modifying
//! any live file. Also verifies `forge-switch.json` timestamp ticks parity.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::time::Instant;
use ender_modman_lib::finder::file_mtime_dotnet_ticks;
use ender_modman_lib::forge::{load_forge_mods, load_forge_switch_state};
use ender_modman_lib::honmod::{
    apply_single_honmod, list_honmod_filenames, parse_honmod_file, validate_and_order,
    HonmodSummary, VirtualFs,
};
use ender_modman_lib::jz::{write_jz_atomic, JzReader};

fn main() {
    let startup_path = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "startup_settings.json".to_string());
    let raw = fs::read_to_string(&startup_path).expect("read startup_settings.json");
    let v: serde_json::Value = serde_json::from_str(&raw).expect("parse startup_settings.json");
    let game_dir = PathBuf::from(v["game_dir"].as_str().expect("game_dir"));
    let mods_dir = PathBuf::from(v["mods_dir"].as_str().expect("mods_dir"));
    let states = v["mods_state"].as_object().expect("mods_state");

    let installed = list_honmod_filenames(&mods_dir);
    let mut parsed_map = HashMap::new();
    let mut summaries = Vec::new();
    for f in &installed {
        let enabled = states
            .get(f)
            .and_then(|x| x.as_bool())
            .unwrap_or(false);
        let p = mods_dir.join(f);
        match parse_honmod_file(&p) {
            Ok(parsed) => {
                summaries.push(HonmodSummary {
                    key: format!("honmod:{f}"),
                    sort_label: f.clone(),
                    name: parsed.name.clone(),
                    version: parsed.version.clone(),
                    enabled,
                    requirements: parsed.requirements.clone(),
                    incompatibilities: parsed.incompatibilities.clone(),
                    apply_before: parsed.apply_before.clone(),
                    apply_after: parsed.apply_after.clone(),
                    copy_files: parsed.copy_files.clone(),
                    edit_files: parsed.edit_files.clone(),
                });
                parsed_map.insert(format!("honmod:{f}"), (p, parsed));
            }
            Err(e) => eprintln!("PARSE ERR {f}: {e}"),
        }
    }

    let val = validate_and_order(&summaries);
    println!("=== Validation ===");
    println!("Enabled honmods: {}", val.apply_order_keys.len());
    println!("Order: {:?}", val.apply_order_names);
    println!("Missing reqs: {}", val.missing_requirements.len());
    for r in &val.missing_requirements {
        println!("  MISSING: {} requires {} ({})", r.mod_name, r.required_name, r.reason);
    }
    println!("Incompatibilities: {}", val.incompatibilities.len());
    println!("Cycle: {:?}", val.order_cycle);
    println!("File overlaps: {}", val.file_overlaps.len());

    let t0 = Instant::now();
    let mut game = JzReader::open(&game_dir.join("heroes of newerth").join("resources0.jz"))
        .expect("open game resources0.jz");
    println!(
        "Opened 10 GB game resources0.jz ({} entries) in {} ms",
        game.len(),
        t0.elapsed().as_millis()
    );

    let t1 = Instant::now();
    let mut vfs = VirtualFs::new();
    let mut fallbacks = Vec::new();
    let mut warnings = Vec::new();
    for key in &val.apply_order_keys {
        let (path, parsed) = &parsed_map[key];
        if let Err(e) = apply_single_honmod(path, parsed, &mut vfs, &mut game, false, &mut fallbacks, &mut warnings) {
            eprintln!("APPLY ERR (strict): {e}");
            std::process::exit(1);
        }
    }
    println!(
        "Applied {} mods in {} ms (warnings: {}, fallbacks: {})",
        val.apply_order_keys.len(),
        t1.elapsed().as_millis(),
        warnings.len(),
        fallbacks.len()
    );
    for w in &warnings {
        println!("  WARN: {w}");
    }

    let mut out_map = vfs.into_archive_map();
    let meta_n = ender_modman_lib::apply::refresh_sibling_metadata(&mut out_map, &mut game);
    println!("Updated sibling .metadata CRC32: {meta_n}");
    let tmp_jz = std::env::temp_dir().join("worldender-verify-resources0.jz");
    let t2 = Instant::now();
    let written = write_jz_atomic(&tmp_jz, &out_map, |_, _| {}).expect("write temp jz");
    println!(
        "Packed {} entries ({:.2} MB) in {} ms -> {}",
        out_map.len(),
        written as f64 / (1024.0 * 1024.0),
        t2.elapsed().as_millis(),
        tmp_jz.display()
    );

    // Compare against live extensions/resources0.jz
    let live_path = game_dir.join("extensions").join("resources0.jz");
    let mut live = zip::ZipArchive::new(BufReader::new(File::open(&live_path).expect("open live jz")))
        .expect("zip live");
    let mut live_map: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    for i in 0..live.len() {
        let mut e = live.by_index(i).expect("entry");
        let name = e.name().replace('\\', "/");
        let mut buf = Vec::new();
        std::io::Read::read_to_end(&mut e, &mut buf).expect("read");
        live_map.insert(name, buf);
    }

    let our_keys: BTreeSet<String> = out_map.keys().map(|s| s.to_ascii_lowercase()).collect();
    let live_keys: BTreeSet<String> = live_map.keys().map(|s| s.to_ascii_lowercase()).collect();
    let only_ours: Vec<_> = our_keys.difference(&live_keys).collect();
    let only_live: Vec<_> = live_keys.difference(&our_keys).collect();

    println!("\n=== Comparison vs live extensions\\resources0.jz ===");
    println!("Ours: {} entries | Live: {} entries", out_map.len(), live_map.len());
    println!("Only in ours ({}): {:?}", only_ours.len(), &only_ours[..only_ours.len().min(10)]);
    println!("Only in live ({}): {:?}", only_live.len(), &only_live[..only_live.len().min(10)]);

    let live_ci: HashMap<String, (&String, &Vec<u8>)> = live_map
        .iter()
        .map(|(k, v)| (k.to_ascii_lowercase(), (k, v)))
        .collect();
    let mut exact = 0usize;
    let mut crlf_only = 0usize;
    let mut diff = 0usize;
    let mut diff_samples = Vec::new();
    for (k, our_bytes) in &out_map {
        if let Some((_, live_bytes)) = live_ci.get(&k.to_ascii_lowercase()) {
            if our_bytes == *live_bytes {
                exact += 1;
            } else {
                let norm_our = String::from_utf8_lossy(our_bytes).replace("\r\n", "\n");
                let norm_live = String::from_utf8_lossy(live_bytes).replace("\r\n", "\n");
                if norm_our == norm_live {
                    crlf_only += 1;
                    if diff_samples.len() < 15 {
                        diff_samples.push(format!("CRLF-ONLY: {k} (ours={}B live={}B)", our_bytes.len(), live_bytes.len()));
                    }
                } else {
                    diff += 1;
                    if diff_samples.len() < 15 {
                        diff_samples.push(format!("DIFF: {k} (ours={}B live={}B)", our_bytes.len(), live_bytes.len()));
                        let ol: Vec<&str> = norm_our.lines().collect();
                        let ll: Vec<&str> = norm_live.lines().collect();
                        for (idx, (a, b)) in ol.iter().zip(ll.iter()).enumerate() {
                            if a != b {
                                diff_samples.push(format!("    first diff L{}: OURS={:?}", idx + 1, a));
                                diff_samples.push(format!("    first diff L{}: LIVE={:?}", idx + 1, b));
                                break;
                            }
                        }
                    }
                }
            }
        }
    }
    println!("Exact byte match: {exact} | CRLF-only diff: {crlf_only} | Content diff: {diff}");
    for s in diff_samples {
        println!("  {s}");
    }

    // Verify forge-switch.json ticks parity
    println!("\n=== ForgeSwitch ticks parity check ===");
    let (forge_mods, detected, warns) = load_forge_mods(&game_dir);
    let (fs_state, sw) = load_forge_switch_state(&game_dir.join("extensions"));
    println!("Forge detected: {detected}, mods: {}, warns: {:?}, state_warn: {:?}", forge_mods.len(), warns, sw);
    println!("forge-switch.json on: {}, tracked files: {}", fs_state.on.len(), fs_state.files.len());
    let ext = game_dir.join("extensions");
    let mut tick_match = 0usize;
    let mut tick_mismatch = 0usize;
    let mut tick_missing = 0usize;
    for (rel, pf) in fs_state.files.values() {
        let p = Path::new(&ext).join(rel);
        match fs::metadata(&p) {
            Ok(m) => {
                let got = file_mtime_dotnet_ticks(&m);
                if m.len() == pf.size && got == pf.ticks {
                    tick_match += 1;
                } else {
                    tick_mismatch += 1;
                    if tick_mismatch <= 5 {
                        println!("  MISMATCH {rel}: len {} vs {}, ticks {got} vs {}", m.len(), pf.size, pf.ticks);
                    }
                }
            }
            Err(_) => tick_missing += 1,
        }
    }
    println!("Ticks parity: match={tick_match}, mismatch={tick_mismatch}, missing={tick_missing}");
    let _ = fs::remove_file(&tmp_jz);
}
