use crate::honmod::parse_honmod_file;
use crate::models::{CatalogDownloadProgress, CatalogInstallResult, CatalogManifest};
use base64::Engine;
use reqwest::{redirect, Client};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use url::Url;

const USER_AGENT: &str = concat!("Ender-ModMan/", env!("CARGO_PKG_VERSION"));
const MAX_CATALOG_BYTES: usize = 2 * 1024 * 1024; // 2 MB
const MAX_THUMBNAIL_BYTES: usize = 6 * 1024 * 1024; // 6 MB (covers full-res PNG screenshots if unoptimized)
const MAX_MOD_BYTES: u64 = 256 * 1024 * 1024; // 256 MB
const MAX_REDIRECTS: usize = 10;

/// Normalizes a user-supplied catalog input.
/// Accepts either a full URL or GitHub `owner/repo` shorthand (expanding to
/// `https://github.com/<owner>/<repo>/releases/latest/download/catalog.json`).
pub fn normalize_catalog_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }

    // Bare GitHub shorthand: `owner/repo` (no whitespace, scheme, or extra segments)
    if !trimmed.contains("://") && !trimmed.contains(char::is_whitespace) {
        let parts: Vec<&str> = trimmed.split('/').collect();
        if parts.len() == 2 && parts.iter().all(|p| is_github_slug(p)) {
            return Ok(format!(
                "https://github.com/{}/{}/releases/latest/download/catalog.json",
                parts[0], parts[1]
            ));
        }
    }

    let parsed = Url::parse(trimmed).map_err(|e| format!("Invalid catalog URL: {e}"))?;
    validate_remote_url(&parsed)?;

    // Convenience: if user pasted a bare `https://github.com/owner/repo` repo page,
    // point to its latest release `catalog.json` asset.
    if parsed
        .host_str()
        .map(|h| h.eq_ignore_ascii_case("github.com") || h.eq_ignore_ascii_case("www.github.com"))
        .unwrap_or(false)
    {
        let segs: Vec<&str> = parsed
            .path_segments()
            .map(|it| it.filter(|s| !s.is_empty()).collect())
            .unwrap_or_default();
        if segs.len() == 2 && is_github_slug(segs[0]) && is_github_slug(segs[1]) {
            return Ok(format!(
                "https://github.com/{}/{}/releases/latest/download/catalog.json",
                segs[0], segs[1]
            ));
        }
    }

    Ok(parsed.to_string())
}

fn is_github_slug(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s != "."
        && s != ".."
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

pub fn validate_remote_url(url: &Url) -> Result<(), String> {
    match url.scheme() {
        "https" => {
            if url.host_str().is_none() {
                return Err("URL must include a hostname.".to_string());
            }
            Ok(())
        }
        #[cfg(any(debug_assertions, test))]
        "http" => {
            let host = url.host_str().unwrap_or("");
            if host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" {
                Ok(())
            } else {
                Err("Only HTTPS URLs are allowed.".to_string())
            }
        }
        _ => Err("Only HTTPS URLs are allowed.".to_string()),
    }
}

fn is_allowed_redirect(url: &Url) -> bool {
    validate_remote_url(url).is_ok()
}

fn build_client(connect_timeout: Duration, total_timeout: Duration) -> Result<Client, String> {
    let policy = redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= MAX_REDIRECTS {
            return attempt.error("Too many redirects");
        }
        if !is_allowed_redirect(attempt.url()) {
            return attempt.error("Blocked redirect to non-HTTPS URL");
        }
        attempt.follow()
    });

    Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(connect_timeout)
        .timeout(total_timeout)
        .redirect(policy)
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
}

pub fn sanitize_honmod_filename(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty() || name.len() > 180 {
        return Err("Invalid .honmod filename.".to_string());
    }
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err(format!("Unsafe .honmod filename: {name}"));
    }
    if name.ends_with('.') || name.ends_with(' ') || name.starts_with('.') {
        return Err(format!("Invalid .honmod filename: {name}"));
    }
    if name
        .chars()
        .any(|c| c.is_control() || matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    {
        return Err(format!("Filename contains unsupported characters: {name}"));
    }
    if !name.to_ascii_lowercase().ends_with(".honmod") {
        return Err(format!("Expected a .honmod filename, got: {name}"));
    }
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    if matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err(format!("Reserved Windows filename: {name}"));
    }
    Ok(name.to_string())
}

pub fn normalize_sha256(raw: &str) -> Result<Option<String>, String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() != 64 || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Catalog entry contains a malformed SHA-256 checksum.".to_string());
    }
    Ok(Some(trimmed))
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn parse_catalog_bytes(bytes: &[u8], source_url: &str, host: Option<String>) -> Result<CatalogManifest, String> {
    // Strip optional UTF-8 BOM
    let clean = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let mut manifest: CatalogManifest =
        serde_json::from_slice(clean).map_err(|e| format!("Invalid catalog.json format: {e}"))?;

    if manifest.schema_version == 0 || manifest.schema_version > 2 {
        return Err(format!(
            "Unsupported catalog schema version: {}",
            manifest.schema_version
        ));
    }

    // Resolve optional relative URLs against the catalog URL so GitHub/R2 catalogs can stay compact.
    let base = Url::parse(source_url).ok();
    let resolve_opt = |u: &mut String| {
        if u.is_empty() || u.contains("://") {
            return;
        }
        if let Some(ref b) = base {
            if let Ok(joined) = b.join(u.as_str()) {
                *u = joined.to_string();
            }
        }
    };

    for m in &mut manifest.mods {
        m.id = m.id.trim().to_string();
        m.name = m.name.trim().to_string();
        m.version = m.version.trim().to_string();
        m.file_name = m.file_name.trim().to_string();
        m.sha256 = m.sha256.trim().to_ascii_lowercase();
        resolve_opt(&mut m.download_url);
        if let Some(ref mut icon) = m.icon_url {
            resolve_opt(icon);
            if icon.trim().is_empty() {
                m.icon_url = None;
            }
        }
        if let Some(ref mut thumb) = m.thumbnail_url {
            resolve_opt(thumb);
            if thumb.trim().is_empty() {
                m.thumbnail_url = None;
            }
        }
        for prev in &mut m.previews {
            resolve_opt(prev);
        }
        m.previews.retain(|u| !u.trim().is_empty());
        if let Some(ref mut web) = m.web_url {
            resolve_opt(web);
            let is_http = Url::parse(web.trim())
                .map(|u| matches!(u.scheme(), "https" | "http") && u.host_str().is_some())
                .unwrap_or(false);
            if !is_http {
                m.web_url = None;
            }
        }
    }

    if let Some(ref mut app) = manifest.app {
        resolve_opt(&mut app.download_url);
        let safe_app = Url::parse(app.download_url.trim())
            .ok()
            .and_then(|u| validate_remote_url(&u).ok())
            .is_some();
        if !safe_app {
            manifest.app = None;
        }
    }

    // Drop any entry missing essential fields rather than breaking the entire list
    manifest
        .mods
        .retain(|m| !m.id.is_empty() && !m.name.is_empty() && !m.file_name.is_empty() && !m.download_url.is_empty());

    manifest.source_url = Some(source_url.to_string());
    manifest.source_host = host;
    Ok(manifest)
}

pub async fn fetch_catalog(raw_url: &str) -> Result<CatalogManifest, String> {
    let normalized = normalize_catalog_url(raw_url)?;
    if normalized.is_empty() {
        return Err("Catalog URL is not configured.".to_string());
    }
    let parsed = Url::parse(&normalized).map_err(|e| format!("Invalid catalog URL: {e}"))?;
    validate_remote_url(&parsed)?;
    let host = parsed.host_str().map(|s| s.to_string());

    let client = build_client(Duration::from_secs(10), Duration::from_secs(20))?;
    let mut resp = client
        .get(parsed)
        .header(reqwest::header::ACCEPT, "application/json, text/plain, */*")
        .send()
        .await
        .map_err(|e| format!("Could not reach catalog server: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("Catalog server returned HTTP {status}."));
    }
    if let Some(len) = resp.content_length() {
        if len as usize > MAX_CATALOG_BYTES {
            return Err("catalog.json is larger than the 2 MB safety limit.".to_string());
        }
    }

    let mut buf = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Failed reading catalog response: {e}"))?
    {
        if buf.len().saturating_add(chunk.len()) > MAX_CATALOG_BYTES {
            return Err("catalog.json is larger than the 2 MB safety limit.".to_string());
        }
        buf.extend_from_slice(&chunk);
    }

    parse_catalog_bytes(&buf, &normalized, host)
}

fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else {
        None
    }
}

pub async fn fetch_thumbnail_data_uri(raw_url: &str) -> Result<String, String> {
    let parsed = Url::parse(raw_url.trim()).map_err(|e| format!("Invalid thumbnail URL: {e}"))?;
    validate_remote_url(&parsed)?;

    let client = build_client(Duration::from_secs(8), Duration::from_secs(15))?;
    let mut resp = client
        .get(parsed)
        .header(reqwest::header::ACCEPT, "image/webp, image/png, image/jpeg, image/gif")
        .send()
        .await
        .map_err(|e| format!("Thumbnail fetch failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Thumbnail HTTP {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len as usize > MAX_THUMBNAIL_BYTES {
            return Err("Preview image exceeds 6 MB limit.".to_string());
        }
    }

    let mut buf = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Thumbnail read failed: {e}"))?
    {
        if buf.len().saturating_add(chunk.len()) > MAX_THUMBNAIL_BYTES {
            return Err("Preview image exceeds 6 MB limit.".to_string());
        }
        buf.extend_from_slice(&chunk);
    }

    let mime = sniff_image_mime(&buf)
        .ok_or_else(|| "Unsupported thumbnail format (expected PNG, JPEG, WebP, or GIF).".to_string())?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&buf);
    Ok(format!("data:{mime};base64,{b64}"))
}

struct TempFileGuard {
    path: PathBuf,
    armed: bool,
}

impl TempFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path, armed: true }
    }
    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        if self.armed {
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub async fn download_and_stage_honmod<F>(
    id: &str,
    download_url: &str,
    raw_file_name: &str,
    expected_sha256: Option<&str>,
    mods_dir: &Path,
    mut on_progress: F,
) -> Result<(CatalogInstallResult, PathBuf), String>
where
    F: FnMut(CatalogDownloadProgress),
{
    let file_name = sanitize_honmod_filename(raw_file_name)?;
    let parsed_url =
        Url::parse(download_url.trim()).map_err(|e| format!("Invalid download URL: {e}"))?;
    validate_remote_url(&parsed_url)?;
    let expected_hash = match expected_sha256 {
        Some(s) => normalize_sha256(s)?,
        None => None,
    };

    fs::create_dir_all(mods_dir).map_err(|e| format!("Cannot create mods folder: {e}"))?;
    let nonce = chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0);
    let tmp_path = mods_dir.join(format!(".{file_name}.{nonce}.we-tmp"));
    let mut guard = TempFileGuard::new(tmp_path.clone());

    on_progress(CatalogDownloadProgress {
        id: id.to_string(),
        file_name: file_name.clone(),
        phase: "downloading".to_string(),
        downloaded_bytes: 0,
        total_bytes: None,
    });

    let client = build_client(Duration::from_secs(15), Duration::from_secs(300))?;
    let mut resp = client
        .get(parsed_url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("Download server returned HTTP {status}."));
    }

    let total_bytes = resp.content_length();
    if let Some(len) = total_bytes {
        if len > MAX_MOD_BYTES {
            return Err("File exceeds the 256 MB download safety limit.".to_string());
        }
    }

    let file = File::create(&tmp_path).map_err(|e| format!("Cannot create temp file: {e}"))?;
    let mut writer = BufWriter::with_capacity(64 * 1024, file);
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted: {e}"))?
    {
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > MAX_MOD_BYTES {
            return Err("File exceeds the 256 MB download safety limit.".to_string());
        }
        writer
            .write_all(&chunk)
            .map_err(|e| format!("Failed writing download to disk: {e}"))?;
        hasher.update(&chunk);

        if last_emit.elapsed() >= Duration::from_millis(80) {
            last_emit = Instant::now();
            on_progress(CatalogDownloadProgress {
                id: id.to_string(),
                file_name: file_name.clone(),
                phase: "downloading".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
            });
        }
    }

    writer
        .flush()
        .map_err(|e| format!("Failed flushing download to disk: {e}"))?;
    drop(writer);

    if downloaded == 0 {
        return Err("Downloaded file is empty.".to_string());
    }

    on_progress(CatalogDownloadProgress {
        id: id.to_string(),
        file_name: file_name.clone(),
        phase: "verifying".to_string(),
        downloaded_bytes: downloaded,
        total_bytes: total_bytes.or(Some(downloaded)),
    });

    let actual_hash = hex_encode(&hasher.finalize());
    let sha256_verified = if let Some(ref exp) = expected_hash {
        if actual_hash != *exp {
            return Err(format!(
                "SHA-256 mismatch for {file_name} (expected {}…, got {}…).",
                &exp[..12],
                &actual_hash[..12]
            ));
        }
        true
    } else {
        false
    };

    // Validate that the downloaded file is a real .honmod archive with a valid mod.xml
    let verify_path = tmp_path.clone();
    let parsed_mod = tauri::async_runtime::spawn_blocking(move || parse_honmod_file(&verify_path))
        .await
        .map_err(|e| format!("Verification task failed: {e}"))?
        .map_err(|e| format!("Downloaded file is not a valid .honmod archive: {e}"))?;

    on_progress(CatalogDownloadProgress {
        id: id.to_string(),
        file_name: file_name.clone(),
        phase: "installing".to_string(),
        downloaded_bytes: downloaded,
        total_bytes: total_bytes.or(Some(downloaded)),
    });

    guard.disarm();
    let info = CatalogInstallResult {
        id: id.to_string(),
        key: format!("honmod:{file_name}"),
        file_name,
        mod_name: parsed_mod.name,
        version: parsed_mod.version,
        size_bytes: downloaded,
        sha256: actual_hash,
        sha256_verified,
        replaced_files: Vec::new(),
        enabled: false,
    };
    Ok((info, tmp_path))
}

/// Replaces `dst` with `tmp_path` atomically where possible (Windows requires removing
/// an existing destination first when using `std::fs::rename`).
pub fn commit_staged_file(tmp_path: &Path, dst_path: &Path) -> Result<(), String> {
    if let Err(err) = fs::rename(tmp_path, dst_path) {
        if dst_path.is_file() {
            fs::remove_file(dst_path)
                .map_err(|e| format!("Cannot replace existing file {}: {e}", dst_path.display()))?;
            fs::rename(tmp_path, dst_path)
                .map_err(|e| format!("Cannot move downloaded file into place: {e}"))?;
        } else {
            let _ = fs::remove_file(tmp_path);
            return Err(format!("Cannot move downloaded file into place: {err}"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_catalog_url() {
        assert_eq!(normalize_catalog_url("").unwrap(), "");
        assert_eq!(normalize_catalog_url("   ").unwrap(), "");
        assert_eq!(
            normalize_catalog_url("WorldEnder/hon-mods").unwrap(),
            "https://github.com/WorldEnder/hon-mods/releases/latest/download/catalog.json"
        );
        assert_eq!(
            normalize_catalog_url("https://github.com/WorldEnder/hon-mods/").unwrap(),
            "https://github.com/WorldEnder/hon-mods/releases/latest/download/catalog.json"
        );
        assert_eq!(
            normalize_catalog_url(
                "https://github.com/WorldEnder/hon-mods/releases/download/mods/catalog.json"
            )
            .unwrap(),
            "https://github.com/WorldEnder/hon-mods/releases/download/mods/catalog.json"
        );
        assert_eq!(
            normalize_catalog_url(
                "https://raw.githubusercontent.com/WorldEnder/hon-mods/main/catalog.json"
            )
            .unwrap(),
            "https://raw.githubusercontent.com/WorldEnder/hon-mods/main/catalog.json"
        );
        assert!(normalize_catalog_url("http://example.com/catalog.json").is_err());
        assert!(normalize_catalog_url("file:///C:/catalog.json").is_err());
        assert!(normalize_catalog_url("not a url").is_err());
    }

    #[test]
    fn test_sanitize_honmod_filename() {
        assert_eq!(
            sanitize_honmod_filename("HealthBarPlusV2_5.honmod").unwrap(),
            "HealthBarPlusV2_5.honmod"
        );
        assert!(sanitize_honmod_filename("../evil.honmod").is_err());
        assert!(sanitize_honmod_filename("sub\\evil.honmod").is_err());
        assert!(sanitize_honmod_filename("mod.zip").is_err());
        assert!(sanitize_honmod_filename("CON.honmod").is_err());
        assert!(sanitize_honmod_filename("bad:name.honmod").is_err());
        assert!(sanitize_honmod_filename(".hidden.honmod").is_err());
    }

    #[test]
    fn test_normalize_sha256() {
        assert_eq!(normalize_sha256("").unwrap(), None);
        let good = "A".repeat(64);
        assert_eq!(normalize_sha256(&good).unwrap(), Some("a".repeat(64)));
        assert!(normalize_sha256("abc").is_err());
        assert!(normalize_sha256(&"g".repeat(64)).is_err());
    }

    #[test]
    fn test_parse_catalog_bytes_bom_and_relative_urls() {
        let json = "\u{feff}{\
            \"schemaVersion\": 1,\
            \"title\": \"Ender Mods\",\
            \"app\": {\"version\":\"2.0.0\",\"downloadUrl\":\"javascript:alert(1)\",\"notes\":\"bad\"},\
            \"mods\": [\
                {\"id\":\"hbp\",\"name\":\"HealthBarPlus\",\"version\":\"2.5\",\"fileName\":\"HealthBarPlusV2_5.honmod\",\"downloadUrl\":\"HealthBarPlusV2_5.honmod\",\"webUrl\":\"file:///C:/Windows/win.ini\",\"sha256\":\"\"}\
            ]\
        }";
        let m = parse_catalog_bytes(
            json.as_bytes(),
            "https://github.com/WorldEnder/hon-mods/releases/download/mods/catalog.json",
            Some("github.com".to_string()),
        )
        .unwrap();
        assert_eq!(m.mods.len(), 1);
        assert!(m.app.is_none());
        assert!(m.mods[0].web_url.is_none());
        assert_eq!(
            m.mods[0].download_url,
            "https://github.com/WorldEnder/hon-mods/releases/download/mods/HealthBarPlusV2_5.honmod"
        );
    }

    #[test]
    fn test_sniff_image_mime() {
        assert_eq!(
            sniff_image_mime(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0]),
            Some("image/png")
        );
        assert_eq!(sniff_image_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(sniff_image_mime(b"RIFF1234WEBPxxxx"), Some("image/webp"));
        assert_eq!(sniff_image_mime(b"<svg></svg>"), None);
    }
}
