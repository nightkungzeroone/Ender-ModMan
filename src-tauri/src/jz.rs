use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::Path;
use thiserror::Error;
use zip::ZipArchive;

const ARCHIVE_ALIGN: u64 = 4096;
const METHOD_STORED: u16 = 0;
const METHOD_ZSTD: u16 = 93;
const ZSTD_LEVEL: i32 = 3;

const SIG_LFH: u32 = 0x0403_4b50;
const SIG_CDH: u32 = 0x0201_4b50;
const SIG_Z64_EOCD: u32 = 0x0606_4b50;
const SIG_Z64_LOC: u32 = 0x0706_4b50;
const SIG_EOCD: u32 = 0x0605_4b50;

#[derive(Debug, Error)]
pub enum JzError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Archive error: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("Archive verification failed: {0}")]
    Verify(String),
}

pub struct JzReader {
    archive: ZipArchive<BufReader<File>>,
    index: HashMap<String, usize>,
    canonical_names: HashMap<String, String>,
}

impl JzReader {
    pub fn open(path: &Path) -> Result<Self, JzError> {
        let file = File::open(path)?;
        let reader = BufReader::with_capacity(256 * 1024, file);
        let archive = ZipArchive::new(reader)?;
        let mut index = HashMap::with_capacity(archive.len());
        let mut canonical_names = HashMap::with_capacity(archive.len());
        for i in 0..archive.len() {
            if let Some(name) = archive.name_for_index(i) {
                let norm = normalize_entry_path(name);
                index.insert(norm.clone(), i);
                canonical_names.insert(norm, name.replace('\\', "/"));
            }
        }
        Ok(Self {
            archive,
            index,
            canonical_names,
        })
    }

    pub fn len(&self) -> usize {
        self.index.len()
    }

    pub fn contains(&self, rel: &str) -> bool {
        self.index.contains_key(&normalize_entry_path(rel))
    }

    pub fn canonical_name(&self, rel: &str) -> Option<&str> {
        self.canonical_names
            .get(&normalize_entry_path(rel))
            .map(|s| s.as_str())
    }

    pub fn read_bytes(&mut self, rel: &str) -> Result<Option<Vec<u8>>, JzError> {
        let key = normalize_entry_path(rel);
        let Some(&idx) = self.index.get(&key) else {
            return Ok(None);
        };
        let mut entry = self.archive.by_index(idx)?;
        let mut buf = Vec::with_capacity(entry.size().min(64 * 1024 * 1024) as usize);
        entry.read_to_end(&mut buf)?;
        Ok(Some(buf))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16LeBom,
    Utf16BeBom,
    Windows1252,
}

#[derive(Debug, Clone)]
pub struct DecodedText {
    pub text: String,
    pub encoding: TextEncoding,
}

pub fn decode_game_text(bytes: &[u8]) -> DecodedText {
    let (raw, encoding) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (
            String::from_utf8_lossy(&bytes[3..]).into_owned(),
            TextEncoding::Utf8Bom,
        )
    } else if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        (cow.into_owned(), TextEncoding::Utf16LeBom)
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        (cow.into_owned(), TextEncoding::Utf16BeBom)
    } else if let Ok(s) = std::str::from_utf8(bytes) {
        (s.to_string(), TextEncoding::Utf8)
    } else {
        let (cow, _, _) = encoding_rs::WINDOWS_1252.decode(bytes);
        (cow.into_owned(), TextEncoding::Windows1252)
    };
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    DecodedText {
        text: normalized,
        encoding,
    }
}

pub fn encode_game_text(text: &str, encoding: TextEncoding) -> Vec<u8> {
    match encoding {
        TextEncoding::Utf8 => text.as_bytes().to_vec(),
        TextEncoding::Utf8Bom => {
            let mut out = Vec::with_capacity(text.len() + 3);
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(text.as_bytes());
            out
        }
        TextEncoding::Utf16LeBom => {
            let mut out = Vec::with_capacity(text.len() * 2 + 2);
            out.extend_from_slice(&[0xFF, 0xFE]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_le_bytes());
            }
            out
        }
        TextEncoding::Utf16BeBom => {
            let mut out = Vec::with_capacity(text.len() * 2 + 2);
            out.extend_from_slice(&[0xFE, 0xFF]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_be_bytes());
            }
            out
        }
        TextEncoding::Windows1252 => {
            let (cow, _, _) = encoding_rs::WINDOWS_1252.encode(text);
            cow.into_owned()
        }
    }
}

pub fn normalize_entry_path(p: &str) -> String {
    p.replace('\\', "/")
        .trim_start_matches('/')
        .to_ascii_lowercase()
}

pub fn clean_archive_path(p: &str) -> String {
    p.replace('\\', "/").trim_start_matches('/').to_string()
}

/// Extensions stored uncompressed (aligned to 4096 bytes), matching `heroes of newerth\resources0.jz`
/// and `HoNR_ModMan.exe` (`_STORED_EXTS`: `.clip`, `.dds`, `.model`, `.ogg`, `.png`, `.wav`, `.webm`,
/// `.webp`, `.woff2`, plus standard already-compressed media/archive formats).
pub fn should_store_uncompressed(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    let effective = lower.strip_suffix(".metadata").unwrap_or(&lower);
    let ext = Path::new(effective)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    matches!(
        ext,
        "clip"
            | "dds"
            | "model"
            | "ogg"
            | "png"
            | "wav"
            | "webm"
            | "webp"
            | "woff2"
            | "jpg"
            | "jpeg"
            | "mp3"
            | "mp4"
            | "flac"
            | "bik"
            | "bk2"
            | "honreplay"
            | "zip"
            | "jz"
            | "s2z"
            | "gz"
            | "zst"
            | "7z"
            | "rar"
    )
}

struct CdRecord {
    name_bytes: Vec<u8>,
    method: u16,
    crc: u32,
    csz: u64,
    usz: u64,
    lfh_offset: u64,
}

/// Builds the 12-byte local header extra field (`0x0002`) present on every entry in
/// `heroes of newerth\resources0.jz` and `HoNR_ModMan.exe`.
fn local_extra_field(name_bytes: &[u8], data_crc: u32) -> [u8; 12] {
    let name_crc = crc32fast::hash(name_bytes);
    let mut buf = [0u8; 12];
    buf[0..2].copy_from_slice(&0x0002u16.to_le_bytes());
    buf[2..4].copy_from_slice(&8u16.to_le_bytes());
    buf[4..8].copy_from_slice(&name_crc.to_le_bytes());
    buf[8..12].copy_from_slice(&data_crc.to_le_bytes());
    buf
}

fn write_u16_le<W: Write>(w: &mut W, v: u16) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

fn write_u32_le<W: Write>(w: &mut W, v: u32) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

fn write_u64_le<W: Write>(w: &mut W, v: u64) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

/// Atomically writes `entries` into a `.jz` archive in the exact game format used by
/// `heroes of newerth\resources0.jz` and `HoNR_ModMan.exe`:
/// - `STORED` (0) aligned to a 4096-byte data boundary for binary/media extensions (and any
///   incompressible entry where Zstd does not shrink the payload, such as small `.metadata` files).
/// - One-shot `ZSTD` (93, level 3) via `zstd::bulk::compress` so every frame carries
///   `Single_Segment_Flag=1` and its exact `Frame_Content_Size`.
/// - Complete local file headers with `flags = 0` (no data descriptor), `version_needed = 0`
///   (STORED) or `20` (ZSTD), zero DOS time/date/attributes, and the 12-byte `0x0002` local extra.
/// - Central directory sorted case-insensitively by entry name.
/// - `Zip64 EOCD` + `Zip64 EOCD Locator` always written before `EOCD` (16/32-bit fields use
///   `0xFFFF`/`0xFFFFFFFF` markers only on overflow).
/// - Verified via full readback + CRC32 + alignment check before replacing `target`.
pub fn write_jz_atomic<F>(
    target: &Path,
    entries: &BTreeMap<String, Vec<u8>>,
    mut on_progress: F,
) -> Result<u64, JzError>
where
    F: FnMut(usize, usize),
{
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }

    let mut ordered: Vec<(String, &[u8])> = entries
        .iter()
        .map(|(k, v)| (k.replace('\\', "/").trim_start_matches('/').to_string(), v.as_slice()))
        .collect();
    ordered.sort_by(|(a, _), (b, _)| {
        a.to_ascii_lowercase()
            .cmp(&b.to_ascii_lowercase())
            .then_with(|| a.cmp(b))
    });

    let tmp = target.with_extension("jz.we-tmp");
    let zeros = [0u8; ARCHIVE_ALIGN as usize];

    let result = (|| -> Result<u64, JzError> {
        let mut records = Vec::with_capacity(ordered.len());
        {
            let file = File::create(&tmp)?;
            let mut w = BufWriter::with_capacity(512 * 1024, file);
            let mut pos: u64 = 0;
            let total = ordered.len();

            for (idx, (arc_name, data)) in ordered.iter().enumerate() {
                let name_bytes = arc_name.as_bytes();
                let usz = data.len() as u64;
                let crc = crc32fast::hash(data);

                let (method, owned_compressed) = if should_store_uncompressed(arc_name) || data.is_empty() {
                    (METHOD_STORED, None)
                } else {
                    let comp = zstd::bulk::compress(data, ZSTD_LEVEL)?;
                    if comp.len() >= data.len() {
                        (METHOD_STORED, None)
                    } else {
                        (METHOD_ZSTD, Some(comp))
                    }
                };
                let payload: &[u8] = owned_compressed.as_deref().unwrap_or(data);
                let csz = payload.len() as u64;

                let z64_local = usz >= u32::MAX as u64 || csz >= u32::MAX as u64;
                let extra_0002 = local_extra_field(name_bytes, crc);
                let mut lextra = Vec::with_capacity(12 + if z64_local { 20 } else { 0 });
                lextra.extend_from_slice(&extra_0002);
                if z64_local {
                    lextra.extend_from_slice(&0x0001u16.to_le_bytes());
                    lextra.extend_from_slice(&16u16.to_le_bytes());
                    lextra.extend_from_slice(&usz.to_le_bytes());
                    lextra.extend_from_slice(&csz.to_le_bytes());
                }

                if method == METHOD_STORED {
                    let unaligned_data_off = pos + 30 + name_bytes.len() as u64 + lextra.len() as u64;
                    let pad = ((ARCHIVE_ALIGN - (unaligned_data_off % ARCHIVE_ALIGN)) % ARCHIVE_ALIGN) as usize;
                    if pad > 0 {
                        w.write_all(&zeros[..pad])?;
                        pos += pad as u64;
                    }
                }

                let lfh_offset = pos;
                let v_need_local: u16 = if z64_local {
                    45
                } else if method == METHOD_STORED {
                    0
                } else {
                    20
                };
                let l_csz = if z64_local { u32::MAX } else { csz as u32 };
                let l_usz = if z64_local { u32::MAX } else { usz as u32 };

                write_u32_le(&mut w, SIG_LFH)?;
                write_u16_le(&mut w, v_need_local)?;
                write_u16_le(&mut w, 0)?; // flags: no data descriptor
                write_u16_le(&mut w, method)?;
                write_u16_le(&mut w, 0)?; // mtime
                write_u16_le(&mut w, 0)?; // mdate
                write_u32_le(&mut w, crc)?;
                write_u32_le(&mut w, l_csz)?;
                write_u32_le(&mut w, l_usz)?;
                write_u16_le(&mut w, name_bytes.len() as u16)?;
                write_u16_le(&mut w, lextra.len() as u16)?;
                w.write_all(name_bytes)?;
                w.write_all(&lextra)?;
                w.write_all(payload)?;

                pos += 30 + name_bytes.len() as u64 + lextra.len() as u64 + csz;
                records.push(CdRecord {
                    name_bytes: name_bytes.to_vec(),
                    method,
                    crc,
                    csz,
                    usz,
                    lfh_offset,
                });

                if idx % 25 == 0 || idx + 1 == total {
                    on_progress(idx + 1, total);
                }
            }

            // Central directory (already sorted case-insensitively)
            let cd_off = pos;
            for rec in &records {
                let need_usz = rec.usz >= u32::MAX as u64;
                let need_csz = rec.csz >= u32::MAX as u64;
                let need_off = rec.lfh_offset >= u32::MAX as u64;
                let mut cex = Vec::new();
                if need_usz || need_csz || need_off {
                    let body_len = (usize::from(need_usz) + usize::from(need_csz) + usize::from(need_off)) * 8;
                    cex.extend_from_slice(&0x0001u16.to_le_bytes());
                    cex.extend_from_slice(&(body_len as u16).to_le_bytes());
                    if need_usz {
                        cex.extend_from_slice(&rec.usz.to_le_bytes());
                    }
                    if need_csz {
                        cex.extend_from_slice(&rec.csz.to_le_bytes());
                    }
                    if need_off {
                        cex.extend_from_slice(&rec.lfh_offset.to_le_bytes());
                    }
                }
                let v_need_cd: u16 = if !cex.is_empty() {
                    45
                } else if rec.method == METHOD_STORED {
                    0
                } else {
                    20
                };
                write_u32_le(&mut w, SIG_CDH)?;
                write_u16_le(&mut w, 0)?; // version made by
                write_u16_le(&mut w, v_need_cd)?;
                write_u16_le(&mut w, 0)?; // flags
                write_u16_le(&mut w, rec.method)?;
                write_u16_le(&mut w, 0)?; // mtime
                write_u16_le(&mut w, 0)?; // mdate
                write_u32_le(&mut w, rec.crc)?;
                write_u32_le(&mut w, if need_csz { u32::MAX } else { rec.csz as u32 })?;
                write_u32_le(&mut w, if need_usz { u32::MAX } else { rec.usz as u32 })?;
                write_u16_le(&mut w, rec.name_bytes.len() as u16)?;
                write_u16_le(&mut w, cex.len() as u16)?;
                write_u16_le(&mut w, 0)?; // comment len
                write_u16_le(&mut w, 0)?; // disk number start
                write_u16_le(&mut w, 0)?; // internal attrs
                write_u32_le(&mut w, 0)?; // external attrs
                write_u32_le(&mut w, if need_off { u32::MAX } else { rec.lfh_offset as u32 })?;
                w.write_all(&rec.name_bytes)?;
                w.write_all(&cex)?;
                pos += 46 + rec.name_bytes.len() as u64 + cex.len() as u64;
            }
            let cd_sz = pos - cd_off;
            let num = records.len() as u64;

            // Zip64 EOCD record (always present, matching game archive & HoNR_ModMan.exe)
            let z64_off = pos;
            write_u32_le(&mut w, SIG_Z64_EOCD)?;
            write_u64_le(&mut w, 44)?;
            write_u16_le(&mut w, 0x031e)?; // version made by (798, matches game resources0.jz)
            write_u16_le(&mut w, 45)?; // version needed
            write_u32_le(&mut w, 0)?; // disk
            write_u32_le(&mut w, 0)?; // cd start disk
            write_u64_le(&mut w, num)?;
            write_u64_le(&mut w, num)?;
            write_u64_le(&mut w, cd_sz)?;
            write_u64_le(&mut w, cd_off)?;

            // Zip64 EOCD locator
            write_u32_le(&mut w, SIG_Z64_LOC)?;
            write_u32_le(&mut w, 0)?;
            write_u64_le(&mut w, z64_off)?;
            write_u32_le(&mut w, 1)?;

            // Classic EOCD
            write_u32_le(&mut w, SIG_EOCD)?;
            write_u16_le(&mut w, 0)?;
            write_u16_le(&mut w, 0)?;
            write_u16_le(&mut w, num.min(u16::MAX as u64) as u16)?;
            write_u16_le(&mut w, num.min(u16::MAX as u64) as u16)?;
            write_u32_le(&mut w, cd_sz.min(u32::MAX as u64) as u32)?;
            write_u32_le(&mut w, cd_off.min(u32::MAX as u64) as u32)?;
            write_u16_le(&mut w, 0)?;

            w.flush()?;
            let file = w.into_inner().map_err(|e| e.into_error())?;
            file.sync_all()?;
        }

        verify_written_jz(&tmp, &records)?;

        if let Err(err) = fs::rename(&tmp, target) {
            if target.exists() {
                fs::remove_file(target)?;
                fs::rename(&tmp, target)?;
            } else {
                return Err(err.into());
            }
        }
        Ok(fs::metadata(target)?.len())
    })();

    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn verify_written_jz(path: &Path, expected: &[CdRecord]) -> Result<(), JzError> {
    let mut raw_file = File::open(path)?;
    for rec in expected {
        raw_file.seek(SeekFrom::Start(rec.lfh_offset))?;
        let mut lfh = [0u8; 30];
        raw_file.read_exact(&mut lfh)?;
        if u32::from_le_bytes([lfh[0], lfh[1], lfh[2], lfh[3]]) != SIG_LFH {
            return Err(JzError::Verify(format!(
                "Invalid local header signature at offset {}",
                rec.lfh_offset
            )));
        }
        let flags = u16::from_le_bytes([lfh[6], lfh[7]]);
        if flags & 0x0008 != 0 {
            return Err(JzError::Verify(format!(
                "Entry '{}' unexpectedly has a data descriptor",
                String::from_utf8_lossy(&rec.name_bytes)
            )));
        }
        let nl = u16::from_le_bytes([lfh[26], lfh[27]]) as u64;
        let xl = u16::from_le_bytes([lfh[28], lfh[29]]) as u64;
        if rec.method == METHOD_STORED {
            let data_off = rec.lfh_offset + 30 + nl + xl;
            if data_off % ARCHIVE_ALIGN != 0 {
                return Err(JzError::Verify(format!(
                    "STORED entry '{}' is not 4096-byte aligned (offset {data_off})",
                    String::from_utf8_lossy(&rec.name_bytes)
                )));
            }
        }
    }

    let mut archive = ZipArchive::new(BufReader::with_capacity(256 * 1024, File::open(path)?))?;
    if archive.len() != expected.len() {
        return Err(JzError::Verify(format!(
            "Entry count mismatch: archive has {}, expected {}",
            archive.len(),
            expected.len()
        )));
    }
    let mut buf = Vec::new();
    for (i, rec) in expected.iter().enumerate() {
        let mut entry = archive.by_index(i)?;
        buf.clear();
        entry.read_to_end(&mut buf)?;
        let actual_crc = crc32fast::hash(&buf);
        if actual_crc != rec.crc || buf.len() as u64 != rec.usz {
            return Err(JzError::Verify(format!(
                "CRC/size mismatch on '{}': got {:08x}/{}B, expected {:08x}/{}B",
                entry.name(),
                actual_crc,
                buf.len(),
                rec.crc,
                rec.usz
            )));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_write_jz_game_style_format() {
        let dir = std::env::temp_dir().join("worldender-modman-jz-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("resources0.jz");

        let mut entries = BTreeMap::new();
        let iface_data = b"<?xml version=\"1.0\"?>\n<interface name=\"alt_info_hero\">".repeat(120);
        let dds_data = vec![0xABu8; 8192];
        let model_data = vec![0xCDu8; 512];
        let clip_data = vec![0xEFu8; 1024];
        let meta_data = br#"{"id":2565,"type":"state","name":"State_Test","crc32":123456789}"#.to_vec();
        let ofl_data = b"SIL Open Font License ".repeat(40);
        let ttf_data = b"OTTO font bytes ".repeat(80);
        let empty_data = Vec::new();

        entries.insert("ui/alt_info_hero.interface".to_string(), iface_data.clone());
        entries.insert("ui/common/legion_health.dds".to_string(), dds_data.clone());
        entries.insert("heroes/test/model.model".to_string(), model_data.clone());
        entries.insert("heroes/test/idle.clip".to_string(), clip_data.clone());
        entries.insert("items/test/state.entity.metadata".to_string(), meta_data.clone());
        entries.insert("ui/fonts/hpp/OFL.txt".to_string(), ofl_data.clone());
        entries.insert("ui/fonts/hpp/barlow.ttf".to_string(), ttf_data.clone());
        entries.insert("empty.txt".to_string(), empty_data.clone());

        let written = write_jz_atomic(&target, &entries, |_, _| {}).expect("write_jz_atomic");
        assert!(written > 0);

        // Verify via JzReader
        let mut reader = JzReader::open(&target).expect("open written jz");
        assert_eq!(reader.len(), entries.len());
        assert_eq!(reader.read_bytes("ui/alt_info_hero.interface").unwrap().unwrap(), iface_data);
        assert_eq!(reader.read_bytes("ui/common/legion_health.dds").unwrap().unwrap(), dds_data);
        assert_eq!(reader.read_bytes("items/test/state.entity.metadata").unwrap().unwrap(), meta_data);
        assert_eq!(reader.read_bytes("empty.txt").unwrap().unwrap(), empty_data);

        // Inspect raw ZIP headers
        let bytes = fs::read(&target).unwrap();
        assert!(bytes.windows(4).any(|w| w == SIG_Z64_EOCD.to_le_bytes()));
        assert!(bytes.windows(4).any(|w| w == SIG_Z64_LOC.to_le_bytes()));
        let eocd_pos = bytes.len() - 22;
        assert_eq!(&bytes[eocd_pos..eocd_pos + 4], &SIG_EOCD.to_le_bytes());

        let cd_sz = u32::from_le_bytes(bytes[eocd_pos + 12..eocd_pos + 16].try_into().unwrap()) as usize;
        let cd_off = u32::from_le_bytes(bytes[eocd_pos + 16..eocd_pos + 20].try_into().unwrap()) as usize;
        let mut p = cd_off;
        let mut cd_names = Vec::new();
        while p < cd_off + cd_sz {
            assert_eq!(&bytes[p..p + 4], &SIG_CDH.to_le_bytes());
            let v_made = u16::from_le_bytes(bytes[p + 4..p + 6].try_into().unwrap());
            let v_need = u16::from_le_bytes(bytes[p + 6..p + 8].try_into().unwrap());
            let flags = u16::from_le_bytes(bytes[p + 8..p + 10].try_into().unwrap());
            let method = u16::from_le_bytes(bytes[p + 10..p + 12].try_into().unwrap());
            let mtime = u16::from_le_bytes(bytes[p + 12..p + 14].try_into().unwrap());
            let mdate = u16::from_le_bytes(bytes[p + 14..p + 16].try_into().unwrap());
            let nl = u16::from_le_bytes(bytes[p + 28..p + 30].try_into().unwrap()) as usize;
            let xl = u16::from_le_bytes(bytes[p + 30..p + 32].try_into().unwrap()) as usize;
            let cl = u16::from_le_bytes(bytes[p + 32..p + 34].try_into().unwrap()) as usize;
            let ext_attr = u32::from_le_bytes(bytes[p + 38..p + 42].try_into().unwrap());
            let lo = u32::from_le_bytes(bytes[p + 42..p + 46].try_into().unwrap()) as usize;
            let name = std::str::from_utf8(&bytes[p + 46..p + 46 + nl]).unwrap().to_string();

            assert_eq!(v_made, 0);
            assert_eq!(flags, 0);
            assert_eq!(mtime, 0);
            assert_eq!(mdate, 0);
            assert_eq!(ext_attr, 0);
            assert_eq!(v_need, if method == METHOD_STORED { 0 } else { 20 });

            let lxl = u16::from_le_bytes(bytes[lo + 28..lo + 30].try_into().unwrap()) as usize;
            assert_eq!(lxl, 12);
            let extra_start = lo + 30 + nl;
            assert_eq!(u16::from_le_bytes(bytes[extra_start..extra_start + 2].try_into().unwrap()), 0x0002);
            assert_eq!(u16::from_le_bytes(bytes[extra_start + 2..extra_start + 4].try_into().unwrap()), 8);
            let data_off = extra_start + lxl;

            if name.ends_with(".dds") || name.ends_with(".model") || name.ends_with(".clip") || name.ends_with(".metadata") {
                assert_eq!(method, METHOD_STORED, "{name} should be STORED");
                assert_eq!(data_off % 4096, 0, "{name} must be 4096-aligned");
            }
            if method == METHOD_ZSTD {
                assert_eq!(&bytes[data_off..data_off + 4], &[0x28, 0xb5, 0x2f, 0xfd]);
                let fhd = bytes[data_off + 4];
                assert_ne!(fhd & 0x20, 0, "{name} Zstd frame must have Single_Segment_Flag (Frame_Content_Size)");
            }

            cd_names.push(name);
            p += 46 + nl + xl + cl;
        }

        // Case-insensitive sort: barlow.ttf MUST come before OFL.txt
        let barlow_i = cd_names.iter().position(|n| n == "ui/fonts/hpp/barlow.ttf").unwrap();
        let ofl_i = cd_names.iter().position(|n| n == "ui/fonts/hpp/OFL.txt").unwrap();
        assert!(barlow_i < ofl_i, "CD must be sorted case-insensitively");

        let _ = fs::remove_dir_all(&dir);
    }
}
