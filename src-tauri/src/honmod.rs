use crate::jz::{clean_archive_path, decode_game_text, encode_game_text, normalize_entry_path, JzReader, TextEncoding};
use crate::models::{FileOverlap, IncompatibilityIssue, MissingRequirement, ModRef, WhitespaceFallback};
use base64::Engine;
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use std::cmp::{Ordering, Reverse};
use std::collections::{BTreeMap, BTreeSet, BinaryHeap, HashMap, HashSet};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone)]
pub enum EditOp {
    Find {
        position: Option<String>,
        text: String,
    },
    FindUp {
        position: Option<String>,
        text: String,
    },
    Replace {
        text: String,
    },
    Insert {
        position: Option<String>,
        text: String,
    },
    Delete,
}

#[derive(Debug, Clone)]
pub enum ModAction {
    CopyFile {
        name: String,
        source: Option<String>,
        overwrite: bool,
    },
    EditFile {
        name: String,
        ops: Vec<EditOp>,
    },
}

#[derive(Debug, Clone)]
pub struct ParsedHonmod {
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
    pub update_download_url: String,
    pub compatible_game: bool,
    pub requirements: Vec<ModRef>,
    pub incompatibilities: Vec<ModRef>,
    pub apply_before: Vec<String>,
    pub apply_after: Vec<String>,
    pub actions: Vec<ModAction>,
    pub has_icon: bool,
    pub icon_entry: Option<String>,
    pub copy_files: Vec<String>,
    pub edit_files: Vec<String>,
}

pub fn parse_honmod_file(path: &Path) -> Result<ParsedHonmod, String> {
    let mut reader = JzReader::open(path).map_err(|e| format!("Cannot open archive: {e}"))?;
    let xml_bytes = reader
        .read_bytes("mod.xml")
        .map_err(|e| format!("Cannot read mod.xml: {e}"))?
        .ok_or_else(|| "Missing mod.xml inside archive".to_string())?;
    let decoded = decode_game_text(&xml_bytes);

    let icon_entry = ["icon.png", "icon.webp", "icon.jpg", "icon.jpeg"]
        .iter()
        .find(|cand| reader.contains(cand))
        .map(|s| s.to_string());

    let mut parsed = parse_mod_xml(&decoded.text)?;
    parsed.has_icon = icon_entry.is_some();
    parsed.icon_entry = icon_entry;
    Ok(parsed)
}

pub fn read_honmod_icon_data_uri(path: &Path) -> Option<String> {
    let mut reader = JzReader::open(path).ok()?;
    for (entry, mime) in [
        ("icon.png", "image/png"),
        ("icon.webp", "image/webp"),
        ("icon.jpg", "image/jpeg"),
        ("icon.jpeg", "image/jpeg"),
    ] {
        if let Ok(Some(bytes)) = reader.read_bytes(entry) {
            if bytes.is_empty() || bytes.len() > 6 * 1024 * 1024 {
                continue;
            }
            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            return Some(format!("data:{mime};base64,{b64}"));
        }
    }
    None
}

fn read_attrs(e: &quick_xml::events::BytesStart<'_>, reader: &Reader<&[u8]>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for attr in e.attributes().flatten() {
        let key = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
        let val = attr
            .decode_and_unescape_value(reader.decoder())
            .map(|c| c.into_owned())
            .unwrap_or_else(|_| String::from_utf8_lossy(&attr.value).into_owned());
        map.insert(key, val);
    }
    map
}

fn parse_bool_overwrite(val: Option<&String>) -> bool {
    match val.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        None => true,
        Some("yes" | "true" | "1") => true,
        Some("no" | "false" | "0") => false,
        Some(_) => true,
    }
}

pub fn parse_mod_xml(xml: &str) -> Result<ParsedHonmod, String> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);
    reader.config_mut().check_end_names = true;

    let mut out = ParsedHonmod {
        name: String::new(),
        version: String::new(),
        author: String::new(),
        date: String::new(),
        description: String::new(),
        weblink: String::new(),
        application: String::new(),
        appversion: String::new(),
        mmversion: String::new(),
        update_check_url: String::new(),
        update_download_url: String::new(),
        compatible_game: false,
        requirements: Vec::new(),
        incompatibilities: Vec::new(),
        apply_before: Vec::new(),
        apply_after: Vec::new(),
        actions: Vec::new(),
        has_icon: false,
        icon_entry: None,
        copy_files: Vec::new(),
        edit_files: Vec::new(),
    };

    let mut saw_root = false;
    let mut in_edit: Option<(String, Vec<EditOp>)> = None;
    let mut in_op: Option<(String, Option<String>, String)> = None;
    let mut copy_set = BTreeSet::new();
    let mut edit_set = BTreeSet::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let tag = String::from_utf8_lossy(e.name().as_ref()).to_ascii_lowercase();
                let attrs = read_attrs(&e, &reader);
                if in_edit.is_some() {
                    if matches!(tag.as_str(), "find" | "findup" | "replace" | "insert" | "delete") {
                        in_op = Some((tag, attrs.get("position").cloned(), String::new()));
                    }
                    continue;
                }
                match tag.as_str() {
                    "modification" => {
                        saw_root = true;
                        out.name = attrs.get("name").cloned().unwrap_or_default().trim().to_string();
                        out.version = attrs.get("version").cloned().unwrap_or_default().trim().to_string();
                        out.author = attrs.get("author").cloned().unwrap_or_default().trim().to_string();
                        out.date = attrs.get("date").cloned().unwrap_or_default().trim().to_string();
                        out.description = attrs
                            .get("description")
                            .cloned()
                            .unwrap_or_default()
                            .replace("\t", "")
                            .trim()
                            .to_string();
                        out.weblink = attrs.get("weblink").cloned().unwrap_or_default().trim().to_string();
                        out.application = attrs.get("application").cloned().unwrap_or_default().trim().to_string();
                        out.appversion = attrs.get("appversion").cloned().unwrap_or_default().trim().to_string();
                        out.mmversion = attrs.get("mmversion").cloned().unwrap_or_default().trim().to_string();
                        out.update_check_url = attrs.get("updatecheckurl").cloned().unwrap_or_default().trim().to_string();
                        out.update_download_url = attrs.get("updatedownloadurl").cloned().unwrap_or_default().trim().to_string();
                        out.compatible_game = is_compatible_application(&out.application);
                    }
                    "editfile" => {
                        if let Some(name) = attrs.get("name") {
                            let clean = clean_archive_path(name);
                            edit_set.insert(clean.clone());
                            in_edit = Some((clean, Vec::new()));
                        }
                    }
                    "copyfile" => {
                        if let Some(name) = attrs.get("name") {
                            let clean = clean_archive_path(name);
                            copy_set.insert(clean.clone());
                            out.actions.push(ModAction::CopyFile {
                                name: clean,
                                source: attrs.get("source").map(|s| clean_archive_path(s)),
                                overwrite: parse_bool_overwrite(attrs.get("overwrite")),
                            });
                        }
                    }
                    "requirement" => push_mod_ref(&mut out.requirements, &attrs),
                    "incompatibility" => push_mod_ref(&mut out.incompatibilities, &attrs),
                    "applybefore" => {
                        if let Some(n) = attrs.get("name") {
                            let n = n.trim().to_string();
                            if !n.is_empty() {
                                out.apply_before.push(n);
                            }
                        }
                    }
                    "applyafter" => {
                        if let Some(n) = attrs.get("name") {
                            let n = n.trim().to_string();
                            if !n.is_empty() {
                                out.apply_after.push(n);
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let tag = String::from_utf8_lossy(e.name().as_ref()).to_ascii_lowercase();
                let attrs = read_attrs(&e, &reader);
                if let Some((_, ref mut ops)) = in_edit {
                    if let Some(op) = build_op(&tag, attrs.get("position").cloned(), String::new()) {
                        ops.push(op);
                    }
                    continue;
                }
                match tag.as_str() {
                    "modification" => {
                        saw_root = true;
                        out.name = attrs.get("name").cloned().unwrap_or_default().trim().to_string();
                        out.application = attrs.get("application").cloned().unwrap_or_default().trim().to_string();
                        out.compatible_game = is_compatible_application(&out.application);
                    }
                    "copyfile" => {
                        if let Some(name) = attrs.get("name") {
                            let clean = clean_archive_path(name);
                            copy_set.insert(clean.clone());
                            out.actions.push(ModAction::CopyFile {
                                name: clean,
                                source: attrs.get("source").map(|s| clean_archive_path(s)),
                                overwrite: parse_bool_overwrite(attrs.get("overwrite")),
                            });
                        }
                    }
                    "requirement" => push_mod_ref(&mut out.requirements, &attrs),
                    "incompatibility" => push_mod_ref(&mut out.incompatibilities, &attrs),
                    "applybefore" => {
                        if let Some(n) = attrs.get("name") {
                            let n = n.trim().to_string();
                            if !n.is_empty() {
                                out.apply_before.push(n);
                            }
                        }
                    }
                    "applyafter" => {
                        if let Some(n) = attrs.get("name") {
                            let n = n.trim().to_string();
                            if !n.is_empty() {
                                out.apply_after.push(n);
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if let Some((_, _, ref mut buf)) = in_op {
                    let s = e
                        .unescape()
                        .map(|c| c.into_owned())
                        .unwrap_or_else(|_| String::from_utf8_lossy(e.as_ref()).into_owned());
                    buf.push_str(&s);
                }
            }
            Ok(Event::CData(e)) => {
                if let Some((_, _, ref mut buf)) = in_op {
                    let s = String::from_utf8_lossy(e.as_ref());
                    buf.push_str(&s);
                }
            }
            Ok(Event::End(e)) => {
                let tag = String::from_utf8_lossy(e.name().as_ref()).to_ascii_lowercase();
                if let Some((op_tag, pos, text)) = in_op.take() {
                    if op_tag == tag {
                        if let Some((_, ref mut ops)) = in_edit {
                            if let Some(op) = build_op(&op_tag, pos, text) {
                                ops.push(op);
                            }
                        }
                    } else {
                        in_op = Some((op_tag, pos, text));
                    }
                } else if tag == "editfile" {
                    if let Some((name, ops)) = in_edit.take() {
                        out.actions.push(ModAction::EditFile { name, ops });
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("XML parse error at byte {}: {e}", reader.error_position())),
            _ => {}
        }
    }

    if !saw_root {
        return Err("mod.xml is missing <modification> root tag".to_string());
    }
    out.copy_files = copy_set.into_iter().collect();
    out.edit_files = edit_set.into_iter().collect();
    Ok(out)
}

fn push_mod_ref(target: &mut Vec<ModRef>, attrs: &HashMap<String, String>) {
    if let Some(name) = attrs.get("name") {
        let name = name.trim().to_string();
        if !name.is_empty() {
            let version = attrs
                .get("version")
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty());
            target.push(ModRef { name, version });
        }
    }
}

fn build_op(tag: &str, position: Option<String>, text: String) -> Option<EditOp> {
    let pos = position.map(|p| p.trim().to_ascii_lowercase()).filter(|p| !p.is_empty());
    match tag {
        "find" => Some(EditOp::Find { position: pos, text }),
        "findup" => Some(EditOp::FindUp { position: pos, text }),
        "replace" => Some(EditOp::Replace { text }),
        "insert" => Some(EditOp::Insert { position: pos, text }),
        "delete" => Some(EditOp::Delete),
        _ => None,
    }
}

pub fn is_compatible_application(app: &str) -> bool {
    let lower = app.trim().to_ascii_lowercase();
    lower == "heroes of newerth reborn" || lower == "hon reborn"
}

// --- Version matching ----------------------------------------------------------------------------

fn parse_ver_nums(s: &str) -> Vec<u64> {
    let mut nums = Vec::new();
    let trimmed = s.trim().trim_start_matches(|c: char| !c.is_ascii_digit());
    let mut cur = String::new();
    for ch in trimmed.chars() {
        if ch.is_ascii_digit() {
            cur.push(ch);
        } else if ch == '.' {
            if let Ok(n) = cur.parse::<u64>() {
                nums.push(n);
            }
            cur.clear();
        } else {
            break;
        }
    }
    if !cur.is_empty() {
        if let Ok(n) = cur.parse::<u64>() {
            nums.push(n);
        }
    }
    nums
}

fn cmp_ver(a: &[u64], b: &[u64]) -> Ordering {
    let len = a.len().max(b.len());
    for i in 0..len {
        let av = *a.get(i).unwrap_or(&0);
        let bv = *b.get(i).unwrap_or(&0);
        match av.cmp(&bv) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }
    Ordering::Equal
}

pub fn version_matches(actual: &str, spec: &str) -> bool {
    let spec = spec.trim();
    if spec.is_empty() || spec == "*" {
        return true;
    }
    let av = parse_ver_nums(actual);
    if av.is_empty() {
        return actual.trim().eq_ignore_ascii_case(spec);
    }
    for clause in spec.split(',') {
        let c = clause.trim();
        if c.is_empty() || c == "*" {
            return true;
        }
        if let Some((lo, hi)) = c.split_once('-') {
            let lo = lo.trim();
            let hi = hi.trim();
            let lo_ok = lo.is_empty() || lo == "*" || cmp_ver(&av, &parse_ver_nums(lo)) != Ordering::Less;
            let hi_ok = hi.is_empty() || hi == "*" || cmp_ver(&av, &parse_ver_nums(hi)) != Ordering::Greater;
            if lo_ok && hi_ok {
                return true;
            }
        } else if let Some(rest) = c.strip_prefix(">=") {
            if cmp_ver(&av, &parse_ver_nums(rest)) != Ordering::Less {
                return true;
            }
        } else if let Some(rest) = c.strip_prefix("<=") {
            if cmp_ver(&av, &parse_ver_nums(rest)) != Ordering::Greater {
                return true;
            }
        } else if let Some(rest) = c.strip_prefix('>') {
            if cmp_ver(&av, &parse_ver_nums(rest)) == Ordering::Greater {
                return true;
            }
        } else if let Some(rest) = c.strip_prefix('<') {
            if cmp_ver(&av, &parse_ver_nums(rest)) == Ordering::Less {
                return true;
            }
        } else if let Some(rest) = c.strip_prefix("==") {
            if cmp_ver(&av, &parse_ver_nums(rest)) == Ordering::Equal {
                return true;
            }
        } else if c.ends_with(".*") {
            let prefix = parse_ver_nums(c.trim_end_matches(".*"));
            if av.len() >= prefix.len() && av[..prefix.len()] == prefix[..] {
                return true;
            }
        } else if cmp_ver(&av, &parse_ver_nums(c)) == Ordering::Equal {
            return true;
        }
    }
    false
}

// --- Dependency validation & topological ordering -----------------------------------------------

#[derive(Debug, Clone)]
pub struct HonmodSummary {
    pub key: String,
    pub sort_label: String,
    pub name: String,
    pub version: String,
    pub enabled: bool,
    pub requirements: Vec<ModRef>,
    pub incompatibilities: Vec<ModRef>,
    pub apply_before: Vec<String>,
    pub apply_after: Vec<String>,
    pub copy_files: Vec<String>,
    pub edit_files: Vec<String>,
}

pub struct HonmodValidation {
    pub missing_requirements: Vec<MissingRequirement>,
    pub incompatibilities: Vec<IncompatibilityIssue>,
    pub file_overlaps: Vec<FileOverlap>,
    pub order_cycle: Option<String>,
    pub apply_order_keys: Vec<String>,
    pub apply_order_names: Vec<String>,
}

/// Normalizes a mod name for requirement/ordering lookups: alphanumeric lowercase only
/// (matches `HoNR_ModMan.exe`'s `utils.fix_mod_name`).
pub fn fix_mod_name(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

pub fn validate_and_order(all: &[HonmodSummary]) -> HonmodValidation {
    let mut by_name_all: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, m) in all.iter().enumerate() {
        by_name_all.entry(fix_mod_name(&m.name)).or_default().push(i);
    }

    let enabled_indices: Vec<usize> = all
        .iter()
        .enumerate()
        .filter(|(_, m)| m.enabled)
        .map(|(i, _)| i)
        .collect();

    let mut by_name_enabled: HashMap<String, Vec<usize>> = HashMap::new();
    for &i in &enabled_indices {
        by_name_enabled
            .entry(fix_mod_name(&all[i].name))
            .or_default()
            .push(i);
    }

    let mut missing_requirements = Vec::new();
    let mut incompatibilities = Vec::new();
    let mut seen_incompat: HashSet<(String, String)> = HashSet::new();

    for &i in &enabled_indices {
        let m = &all[i];
        for req in &m.requirements {
            let rk = fix_mod_name(&req.name);
            let spec = req.version.as_deref().unwrap_or("*");
            let enabled_matches = by_name_enabled.get(&rk);
            if let Some(list) = enabled_matches {
                if list.iter().any(|&idx| version_matches(&all[idx].version, spec)) {
                    continue;
                }
                let first = &all[list[0]];
                missing_requirements.push(MissingRequirement {
                    mod_key: m.key.clone(),
                    mod_name: m.name.clone(),
                    required_name: req.name.clone(),
                    required_version: req.version.clone(),
                    candidate_key: Some(first.key.clone()),
                    found_version: Some(first.version.clone()),
                    reason: "version".to_string(),
                });
            } else if let Some(list) = by_name_all.get(&rk) {
                let first = &all[list[0]];
                missing_requirements.push(MissingRequirement {
                    mod_key: m.key.clone(),
                    mod_name: m.name.clone(),
                    required_name: req.name.clone(),
                    required_version: req.version.clone(),
                    candidate_key: Some(first.key.clone()),
                    found_version: Some(first.version.clone()),
                    reason: "disabled".to_string(),
                });
            } else {
                missing_requirements.push(MissingRequirement {
                    mod_key: m.key.clone(),
                    mod_name: m.name.clone(),
                    required_name: req.name.clone(),
                    required_version: req.version.clone(),
                    candidate_key: None,
                    found_version: None,
                    reason: "missing".to_string(),
                });
            }
        }

        for inc in &m.incompatibilities {
            let ik = fix_mod_name(&inc.name);
            let spec = inc.version.as_deref().unwrap_or("*");
            if let Some(list) = by_name_enabled.get(&ik) {
                for &j in list {
                    if j == i {
                        continue;
                    }
                    if !version_matches(&all[j].version, spec) {
                        continue;
                    }
                    let pair = if m.key <= all[j].key {
                        (m.key.clone(), all[j].key.clone())
                    } else {
                        (all[j].key.clone(), m.key.clone())
                    };
                    if seen_incompat.insert(pair) {
                        incompatibilities.push(IncompatibilityIssue {
                            mod_a_key: m.key.clone(),
                            mod_a_name: m.name.clone(),
                            mod_b_key: all[j].key.clone(),
                            mod_b_name: all[j].name.clone(),
                        });
                    }
                }
            }
        }
    }

    // Kahn topological sort over enabled_indices (tie-breaker: sort_label lowercase)
    let mut adj: HashMap<usize, BTreeSet<usize>> = HashMap::new();
    let mut indeg: HashMap<usize, usize> = HashMap::new();
    for &i in &enabled_indices {
        adj.entry(i).or_default();
        indeg.entry(i).or_insert(0);
    }

    let mut add_edge = |before: usize, after: usize| {
        if before == after {
            return;
        }
        if adj.entry(before).or_default().insert(after) {
            *indeg.entry(after).or_insert(0) += 1;
        }
    };

    for &i in &enabled_indices {
        let m = &all[i];
        for req in &m.requirements {
            if let Some(list) = by_name_enabled.get(&fix_mod_name(&req.name)) {
                for &dep in list {
                    add_edge(dep, i);
                }
            }
        }
        for after in &m.apply_after {
            if let Some(list) = by_name_enabled.get(&fix_mod_name(after)) {
                for &dep in list {
                    add_edge(dep, i);
                }
            }
        }
        for before in &m.apply_before {
            if let Some(list) = by_name_enabled.get(&fix_mod_name(before)) {
                for &target in list {
                    add_edge(i, target);
                }
            }
        }
    }

    let mut heap: BinaryHeap<Reverse<(String, usize)>> = BinaryHeap::new();
    for &i in &enabled_indices {
        if indeg[&i] == 0 {
            heap.push(Reverse((all[i].sort_label.to_ascii_lowercase(), i)));
        }
    }

    let mut ordered = Vec::with_capacity(enabled_indices.len());
    while let Some(Reverse((_, u))) = heap.pop() {
        ordered.push(u);
        if let Some(neighbors) = adj.get(&u) {
            for &v in neighbors {
                let d = indeg.get_mut(&v).unwrap();
                *d -= 1;
                if *d == 0 {
                    heap.push(Reverse((all[v].sort_label.to_ascii_lowercase(), v)));
                }
            }
        }
    }

    let mut order_cycle = None;
    if ordered.len() < enabled_indices.len() {
        let placed: HashSet<usize> = ordered.iter().copied().collect();
        let mut stuck: Vec<usize> = enabled_indices
            .iter()
            .copied()
            .filter(|i| !placed.contains(i))
            .collect();
        stuck.sort_by_key(|&i| all[i].sort_label.to_ascii_lowercase());
        let names: Vec<String> = stuck.iter().map(|&i| all[i].name.clone()).collect();
        order_cycle = Some(names.join(" -> "));
        ordered.extend(stuck);
    }

    // File overlap map in apply order
    let mut touches: BTreeMap<String, Vec<(String, String, bool)>> = BTreeMap::new(); // path -> [(key, name, is_copy)]
    let mut display_path: HashMap<String, String> = HashMap::new();
    for &i in &ordered {
        let m = &all[i];
        let mut per_mod: HashMap<String, bool> = HashMap::new(); // path_lower -> is_copy
        for f in &m.copy_files {
            let k = normalize_entry_path(f);
            display_path.entry(k.clone()).or_insert_with(|| f.clone());
            per_mod.insert(k, true);
        }
        for f in &m.edit_files {
            let k = normalize_entry_path(f);
            display_path.entry(k.clone()).or_insert_with(|| f.clone());
            per_mod.entry(k).or_insert(false);
        }
        for (k, is_copy) in per_mod {
            touches
                .entry(k)
                .or_default()
                .push((m.key.clone(), m.name.clone(), is_copy));
        }
    }

    let mut file_overlaps = Vec::new();
    for (k, list) in touches {
        if list.len() < 2 {
            continue;
        }
        let all_copy = list.iter().all(|x| x.2);
        let all_edit = list.iter().all(|x| !x.2);
        let kind = if all_copy {
            "copy"
        } else if all_edit {
            "edit"
        } else {
            "mixed"
        };
        file_overlaps.push(FileOverlap {
            file_path: display_path.get(&k).cloned().unwrap_or(k),
            mod_keys: list.iter().map(|x| x.0.clone()).collect(),
            mod_names: list.iter().map(|x| x.1.clone()).collect(),
            kind: kind.to_string(),
        });
    }

    let apply_order_keys = ordered.iter().map(|&i| all[i].key.clone()).collect();
    let apply_order_names = ordered.iter().map(|&i| all[i].name.clone()).collect();

    HonmodValidation {
        missing_requirements,
        incompatibilities,
        file_overlaps,
        order_cycle,
        apply_order_keys,
        apply_order_names,
    }
}

// --- Applying `.honmod` files into virtual filesystem --------------------------------------------

#[derive(Debug, Clone)]
pub enum VfsEntry {
    Binary(Vec<u8>),
    Text { text: String, encoding: TextEncoding },
}

pub struct VirtualFs {
    /// normalized lowercase forward-slash path -> (canonical archive path, entry)
    entries: HashMap<String, (String, VfsEntry)>,
}

impl VirtualFs {
    pub fn new() -> Self {
        Self {
            entries: HashMap::new(),
        }
    }

    pub fn into_archive_map(self) -> BTreeMap<String, Vec<u8>> {
        let mut out = BTreeMap::new();
        for (_, (canonical, entry)) in self.entries {
            let bytes = match entry {
                VfsEntry::Binary(b) => b,
                VfsEntry::Text { text, encoding } => encode_game_text(&text, encoding),
            };
            out.insert(canonical, bytes);
        }
        out
    }

    pub fn contains(&self, norm: &str) -> bool {
        self.entries.contains_key(norm)
    }

    pub fn put_binary(&mut self, canonical: String, data: Vec<u8>) {
        let norm = normalize_entry_path(&canonical);
        self.entries.insert(norm, (canonical, VfsEntry::Binary(data)));
    }

    pub fn get_text_mut(
        &mut self,
        target: &str,
        game: &mut JzReader,
    ) -> Result<&mut String, String> {
        let norm = normalize_entry_path(target);
        if !self.entries.contains_key(&norm) {
            let bytes = game
                .read_bytes(&norm)
                .map_err(|e| format!("Failed reading '{target}' from game archive: {e}"))?
                .ok_or_else(|| format!("File not found in game archive or prior mods: '{target}'"))?;
            let canonical = game
                .canonical_name(&norm)
                .map(|s| s.to_string())
                .unwrap_or_else(|| clean_archive_path(target));
            let decoded = decode_game_text(&bytes);
            self.entries.insert(
                norm.clone(),
                (
                    canonical,
                    VfsEntry::Text {
                        text: decoded.text,
                        encoding: decoded.encoding,
                    },
                ),
            );
        } else if matches!(self.entries[&norm].1, VfsEntry::Binary(_)) {
            let (canonical, entry) = self.entries.remove(&norm).unwrap();
            if let VfsEntry::Binary(bytes) = entry {
                let decoded = decode_game_text(&bytes);
                self.entries.insert(
                    norm.clone(),
                    (
                        canonical,
                        VfsEntry::Text {
                            text: decoded.text,
                            encoding: decoded.encoding,
                        },
                    ),
                );
            }
        }
        match &mut self.entries.get_mut(&norm).unwrap().1 {
            VfsEntry::Text { text, .. } => Ok(text),
            VfsEntry::Binary(_) => unreachable!(),
        }
    }
}

pub fn apply_single_honmod(
    mod_path: &Path,
    parsed: &ParsedHonmod,
    vfs: &mut VirtualFs,
    game: &mut JzReader,
    flexible_whitespace: bool,
    fallbacks: &mut Vec<WhitespaceFallback>,
    warnings: &mut Vec<String>,
) -> Result<(), String> {
    let mut mod_zip: Option<JzReader> = None;

    for action in &parsed.actions {
        match action {
            ModAction::CopyFile {
                name,
                source,
                overwrite,
            } => {
                let norm = normalize_entry_path(name);
                if !*overwrite && (vfs.contains(&norm) || game.contains(&norm)) {
                    warnings.push(format!(
                        "[{}] Skipped copyfile '{}' (overwrite=no and file exists)",
                        parsed.name, name
                    ));
                    continue;
                }
                if mod_zip.is_none() {
                    mod_zip = Some(
                        JzReader::open(mod_path)
                            .map_err(|e| format!("[{}] Cannot open archive: {e}", parsed.name))?,
                    );
                }
                let src = source.as_deref().unwrap_or(name.as_str());
                let bytes = mod_zip
                    .as_mut()
                    .unwrap()
                    .read_bytes(src)
                    .map_err(|e| format!("[{}] Failed reading '{}' from .honmod: {e}", parsed.name, src))?
                    .ok_or_else(|| format!("[{}] copyfile source '{}' missing inside .honmod", parsed.name, src))?;
                let canonical = game
                    .canonical_name(&norm)
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| clean_archive_path(name));
                vfs.put_binary(canonical, bytes);
            }
            ModAction::EditFile { name, ops } => {
                let content = vfs
                    .get_text_mut(name, game)
                    .map_err(|e| format!("[{}] {e}", parsed.name))?;
                let mut cursor: usize = 0;
                let mut selection: Option<(usize, usize)> = None;

                for (op_idx, op) in ops.iter().enumerate() {
                    match op {
                        EditOp::Find { position, text } => {
                            let start = match position.as_deref() {
                                Some("start" | "top") => 0,
                                Some("end" | "bottom" | "atend") => content.len(),
                                _ => selection.map(|(_, b)| b).unwrap_or(cursor),
                            };
                            if text.is_empty() {
                                selection = Some((start, start));
                                cursor = start;
                                continue;
                            }
                            if let Some(rel) = content[start..].find(text.as_str()) {
                                let a = start + rel;
                                let b = a + text.len();
                                selection = Some((a, b));
                                cursor = b;
                            } else if flexible_whitespace {
                                if let Some((a, b)) = ws_find_forward(content, text, start) {
                                    selection = Some((a, b));
                                    cursor = b;
                                    fallbacks.push(WhitespaceFallback {
                                        mod_name: parsed.name.clone(),
                                        file: name.clone(),
                                        snippet: preview_snippet(text),
                                    });
                                } else {
                                    return Err(diagnose_find_error(
                                        &parsed.name,
                                        name,
                                        op_idx + 1,
                                        content,
                                        text,
                                        start,
                                        false,
                                        true,
                                    ));
                                }
                            } else {
                                return Err(diagnose_find_error(
                                    &parsed.name,
                                    name,
                                    op_idx + 1,
                                    content,
                                    text,
                                    start,
                                    false,
                                    false,
                                ));
                            }
                        }
                        EditOp::FindUp { position, text } => {
                            let end = match position.as_deref() {
                                Some("end" | "bottom" | "atend") => content.len(),
                                Some("start" | "top") => 0,
                                _ => selection.map(|(a, _)| a).unwrap_or(cursor),
                            };
                            if text.is_empty() {
                                selection = Some((end, end));
                                cursor = end;
                                continue;
                            }
                            if let Some(a) = content[..end].rfind(text.as_str()) {
                                let b = a + text.len();
                                selection = Some((a, b));
                                cursor = b;
                            } else if flexible_whitespace {
                                if let Some((a, b)) = ws_find_backward(content, text, end) {
                                    selection = Some((a, b));
                                    cursor = b;
                                    fallbacks.push(WhitespaceFallback {
                                        mod_name: parsed.name.clone(),
                                        file: name.clone(),
                                        snippet: preview_snippet(text),
                                    });
                                } else {
                                    return Err(diagnose_find_error(
                                        &parsed.name,
                                        name,
                                        op_idx + 1,
                                        content,
                                        text,
                                        end,
                                        true,
                                        true,
                                    ));
                                }
                            } else {
                                return Err(diagnose_find_error(
                                    &parsed.name,
                                    name,
                                    op_idx + 1,
                                    content,
                                    text,
                                    end,
                                    true,
                                    false,
                                ));
                            }
                        }
                        EditOp::Replace { text } => {
                            let (a, b) = selection.ok_or_else(|| {
                                format!(
                                    "[{}] <replace> without preceding <find> in '{}' (op #{})",
                                    parsed.name,
                                    name,
                                    op_idx + 1
                                )
                            })?;
                            content.replace_range(a..b, text);
                            let nb = a + text.len();
                            selection = Some((a, nb));
                            cursor = nb;
                        }
                        EditOp::Insert { position, text } => {
                            let (a, b) = selection.ok_or_else(|| {
                                format!(
                                    "[{}] <insert> without preceding <find> in '{}' (op #{})",
                                    parsed.name,
                                    name,
                                    op_idx + 1
                                )
                            })?;
                            match position.as_deref() {
                                Some("before" | "start") => {
                                    content.insert_str(a, text);
                                    let shift = text.len();
                                    selection = Some((a + shift, b + shift));
                                    cursor = b + shift;
                                }
                                _ => {
                                    content.insert_str(b, text);
                                    let nb = b + text.len();
                                    selection = Some((b, nb));
                                    cursor = nb;
                                }
                            }
                        }
                        EditOp::Delete => {
                            let (a, b) = selection.ok_or_else(|| {
                                format!(
                                    "[{}] <delete> without preceding <find> in '{}' (op #{})",
                                    parsed.name,
                                    name,
                                    op_idx + 1
                                )
                            })?;
                            content.replace_range(a..b, "");
                            selection = Some((a, a));
                            cursor = a;
                        }
                    }
                }
            }
        }
    }

    Ok(())
}

fn preview_snippet(text: &str) -> String {
    let first = text
        .lines()
        .find(|l| !l.trim().is_empty())
        .unwrap_or(text)
        .trim();
    if first.chars().count() > 80 {
        let cut: String = first.chars().take(77).collect();
        format!("{cut}...")
    } else {
        first.to_string()
    }
}

#[allow(clippy::too_many_arguments)]
fn diagnose_find_error(
    mod_name: &str,
    file: &str,
    op_num: usize,
    content: &str,
    needle: &str,
    cursor: usize,
    is_up: bool,
    tried_flex: bool,
) -> String {
    let tag = if is_up { "<findup>" } else { "<find>" };
    let snip = preview_snippet(needle);
    let hint = if !is_up && content[..cursor].contains(needle) {
        " (note: exact text exists earlier in the file before the previous find)"
    } else if is_up && content[cursor..].contains(needle) {
        " (note: exact text exists later in the file after the cursor)"
    } else if !tried_flex
        && ((!is_up && ws_find_forward(content, needle, cursor).is_some())
            || (is_up && ws_find_backward(content, needle, cursor).is_some()))
    {
        " (hint: matches with Flexible Whitespace Matching enabled in Settings)"
    } else {
        ""
    };
    format!("[{mod_name}] {tag} failed in '{file}' (op #{op_num}): could not find `{snip}`{hint}")
}

fn build_loose_regex(needle: &str) -> Option<Regex> {
    let collapsed: String = needle.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    let chars: Vec<char> = collapsed.chars().collect();
    let mut pat = String::with_capacity(collapsed.len() * 3);
    for (i, &c) in chars.iter().enumerate() {
        let prev = if i > 0 { Some(chars[i - 1]) } else { None };
        let next = chars.get(i + 1).copied();
        let next2 = chars.get(i + 2).copied();
        if c == ' ' {
            let near = matches!(prev, Some('<' | '>' | '='))
                || matches!(next, Some('>' | '='))
                || (next == Some('/') && next2 == Some('>'));
            pat.push_str(if near { r"\s*" } else { r"\s+" });
        } else {
            let is_close_tag = c == '>' && prev != Some('/');
            let is_self_close = c == '/' && next == Some('>');
            if (is_close_tag || is_self_close || c == '=') && !matches!(prev, None | Some(' ')) {
                pat.push_str(r"\s*");
            }
            pat.push_str(&regex::escape(&c.to_string()));
            if matches!(c, '<' | '=') && !matches!(next, None | Some(' ')) {
                pat.push_str(r"\s*");
            }
        }
    }
    Regex::new(&pat).ok()
}

fn extend_match_edges(content: &str, needle: &str, mut a: usize, mut b: usize) -> (usize, usize) {
    let lead_len = needle.len() - needle.trim_start().len();
    let lead = &needle[..lead_len];
    if !lead.is_empty() && content[..a].ends_with(lead) {
        a -= lead.len();
    }
    let trail_start = needle.trim_end().len();
    let trail = &needle[trail_start..];
    if !trail.is_empty() && content[b..].starts_with(trail) {
        b += trail.len();
    }
    (a, b)
}

fn ws_find_forward(content: &str, needle: &str, start: usize) -> Option<(usize, usize)> {
    let re = build_loose_regex(needle)?;
    let m = re.find(&content[start..])?;
    Some(extend_match_edges(content, needle, start + m.start(), start + m.end()))
}

fn ws_find_backward(content: &str, needle: &str, end: usize) -> Option<(usize, usize)> {
    let re = build_loose_regex(needle)?;
    let last = re.find_iter(&content[..end]).last()?;
    Some(extend_match_edges(content, needle, last.start(), last.end()))
}

pub fn list_honmod_filenames(mods_dir: &Path) -> Vec<String> {
    let Ok(rd) = fs::read_dir(mods_dir) else {
        return Vec::new();
    };
    let mut out: Vec<String> = rd
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| n.to_ascii_lowercase().ends_with(".honmod"))
        .collect();
    out.sort_by_key(|a| a.to_ascii_lowercase());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_version_matches() {
        assert!(version_matches("1.2", "*"));
        assert!(version_matches("1.1", "1.1-*"));
        assert!(version_matches("1.5.2", "1.1-*"));
        assert!(!version_matches("1.0.9", "1.1-*"));
        assert!(version_matches("2.1-dev.9", "2.0-2.5"));
        assert!(version_matches("1.3.4", "1.3.*"));
        assert!(!version_matches("1.4.0", "1.3.*"));
    }

    #[test]
    fn test_loose_regex_matches_multiline_attrs() {
        let content = "<panel\n  name=\"foo\"\n  stickytoinvis=\"0\" >\n";
        let needle = "<panel name=\"foo\" stickytoinvis=\"0\">";
        let span = ws_find_forward(content, needle, 0);
        assert!(span.is_some());
    }
}
