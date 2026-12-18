#!/usr/bin/env node
/**
 * Generate a `catalog.json` manifest for Ender ModMan (GitHub Releases or any HTTPS host).
 * Zero external dependencies — requires Node.js 18+ (Node 24+ also reads Zstd-compressed mod.xml).
 *
 * Usage examples:
 *   node scripts/build-catalog.mjs \
 *     --dir "C:\Users\YourName\AppData\Local\Juvio\extensions\mods" \
 *     --author worldender \
 *     --repo WorldEnder/hon-mods \
 *     --tag mods \
 *     --out catalog.json
 *
 *   # Merge with an existing catalog.json to keep custom category/summary/changelog/tags/thumbnailUrl:
 *   node scripts/build-catalog.mjs --dir ./release-mods --repo WorldEnder/hon-mods --tag mods --merge catalog.json --out catalog.json
 *
 *   # Or pass a custom base URL (e.g. Cloudflare R2 / Workers site):
 *   node scripts/build-catalog.mjs --dir ./release-mods --base-url "https://mods.example.com/files" --out catalog.json
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function parseArgs(argv) {
  const opts = {
    dir: ".",
    out: "catalog.json",
    repo: "",
    tag: "mods",
    baseUrl: "",
    iconsDir: "",
    iconsBaseUrl: "",
    previewsDir: "",
    previewsBaseUrl: "",
    author: "",
    merge: "",
    title: "WORLDENDER Mods",
    gameVersion: "",
    appVersion: "",
    appUrl: "",
    appNotes: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    if (a === "--dir" || a === "-d") opts.dir = next();
    else if (a === "--out" || a === "-o") opts.out = next();
    else if (a === "--repo" || a === "-r") opts.repo = next();
    else if (a === "--tag" || a === "-t") opts.tag = next();
    else if (a === "--base-url") opts.baseUrl = next();
    else if (a === "--icons-dir") opts.iconsDir = next();
    else if (a === "--icons-base-url") opts.iconsBaseUrl = next();
    else if (a === "--previews-dir") opts.previewsDir = next();
    else if (a === "--previews-base-url") opts.previewsBaseUrl = next();
    else if (a === "--author") opts.author = next();
    else if (a === "--merge") opts.merge = next();
    else if (a === "--title") opts.title = next();
    else if (a === "--game-version") opts.gameVersion = next();
    else if (a === "--app-version") opts.appVersion = next();
    else if (a === "--app-url") opts.appUrl = next();
    else if (a === "--app-notes") opts.appNotes = next();
    else if (a === "--help" || a === "-h") {
      console.log(`Usage: node scripts/build-catalog.mjs --dir <folder> [--repo owner/repo --tag mods | --base-url https://...] [--author worldender] [--merge catalog.json] [--out catalog.json] [--game-version 0.13.7]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

/** Read a named entry (case-insensitive) from a ZIP (.honmod) via Central Directory. */
function readZipEntry(buf, candidates) {
  const wanted = candidates.map((c) => c.toLowerCase());
  // Locate End of Central Directory (signature 0x06054b50)
  const minOff = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a valid ZIP archive (missing EOCD)");

  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let pos = cdOffset;
  const end = cdOffset + cdSize;
  const found = new Map();

  while (pos + 46 <= end && buf.readUInt32LE(pos) === 0x02014b50) {
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const entryName = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8").replace(/\\/g, "/");
    const lower = entryName.toLowerCase();

    if (wanted.includes(lower) && !found.has(lower)) {
      if (buf.readUInt32LE(localOff) !== 0x04034b50) {
        throw new Error(`Corrupt local file header for ${entryName}`);
      }
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const comp = buf.subarray(dataStart, dataStart + compSize);
      let raw;
      if (method === 0) raw = comp;
      else if (method === 8) raw = zlib.inflateRawSync(comp);
      else if (method === 93 && typeof zlib.zstdDecompressSync === "function") raw = zlib.zstdDecompressSync(comp);
      else throw new Error(`Unsupported compression method ${method} for ${entryName}`);
      found.set(lower, raw);
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  for (const w of wanted) {
    if (found.has(w)) return { name: w, data: found.get(w) };
  }
  return null;
}

function readModXmlFromZip(buf) {
  const hit = readZipEntry(buf, ["mod.xml"]);
  if (!hit) throw new Error("Missing mod.xml inside archive");
  return decodeXml(hit.data);
}

function decodeXml(buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString("utf16le");
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  return buf.toString("utf8");
}

function unescapeXml(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

function parseModXml(xml) {
  const openTag = xml.match(/<modification\b([\s\S]*?)>/i);
  if (!openTag) throw new Error("Missing <modification> root element");
  const attrs = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = attrRe.exec(openTag[1])) !== null) {
    attrs[m[1].toLowerCase()] = unescapeXml(m[2] ?? m[3] ?? "").trim();
  }

  const requirements = [];
  const reqRe = /<requirement\b([\s\S]*?)\/?>/gi;
  while ((m = reqRe.exec(xml)) !== null) {
    const nm = m[1].match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (nm) {
      const val = unescapeXml(nm[1] ?? nm[2] ?? "").trim();
      if (val && !requirements.includes(val)) requirements.push(val);
    }
  }

  return {
    name: attrs.name || "",
    version: attrs.version || "",
    author: attrs.author || "",
    description: attrs.description || "",
    date: attrs.date || "",
    weblink: attrs.weblink || "",
    appversion: attrs.appversion || "",
    requirements,
  };
}

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "mod";
}

function guessCategory(meta) {
  const hay = `${meta.name} ${meta.description}`.toLowerCase();
  if (/\b(hud|health\s*bars?|(?:hero|unit|objective)\s*bars?|bossbuilding|scoreboard|orb|portrait|alt_info)\b/.test(hay)) return "HUD";
  if (/\b(pick|theme|lobby|menu|ui|legacy|emberforge|dragonforge)\b/.test(hay)) return "UI";
  if (/\b(options?\s*hub|lib|library|framework|api)\b/.test(hay)) return "Utility";
  if (/\b(sound|audio|music|announcer|voice)\b/.test(hay)) return "Audio";
  return "QoL";
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const srcDir = path.resolve(opts.dir);
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    throw new Error(`Directory not found: ${srcDir}`);
  }

  let baseUrl = opts.baseUrl.replace(/\/+$/, "");
  const cleanRepo = opts.repo
    ? opts.repo.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\/+$/, "")
    : "";
  if (!baseUrl && cleanRepo) {
    baseUrl = `https://github.com/${cleanRepo}/releases/download/${encodeURIComponent(opts.tag)}`;
  }

  const iconsDir = opts.iconsDir ? path.resolve(opts.iconsDir) : "";
  let iconsBaseUrl = opts.iconsBaseUrl.replace(/\/+$/, "");
  if (iconsDir && !iconsBaseUrl && cleanRepo) {
    iconsBaseUrl = `https://raw.githubusercontent.com/${cleanRepo}/main/icons`;
  }
  if (iconsDir) fs.mkdirSync(iconsDir, { recursive: true });
  let extractedIcons = 0;

  const previewsDir = opts.previewsDir ? path.resolve(opts.previewsDir) : "";
  let previewsBaseUrl = opts.previewsBaseUrl.replace(/\/+$/, "");
  if (previewsDir && !previewsBaseUrl && cleanRepo) {
    previewsBaseUrl = `https://raw.githubusercontent.com/${cleanRepo}/main/previews`;
  }
  let previewCount = 0;

  let prev = null;
  if (opts.merge && fs.existsSync(opts.merge)) {
    prev = JSON.parse(fs.readFileSync(opts.merge, "utf8").replace(/^\uFEFF/, ""));
  }
  const prevById = new Map();
  const prevByFile = new Map();
  for (const item of prev?.mods ?? []) {
    if (item.id) prevById.set(String(item.id).toLowerCase(), item);
    if (item.fileName) prevByFile.set(String(item.fileName).toLowerCase(), item);
  }

  const authorFilter = opts.author.trim().toLowerCase();
  const files = fs
    .readdirSync(srcDir)
    .filter((f) => f.toLowerCase().endsWith(".honmod") && !f.startsWith("."))
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

  const mods = [];
  for (const fileName of files) {
    const full = path.join(srcDir, fileName);
    if (!fs.statSync(full).isFile()) continue;
    const buf = fs.readFileSync(full);
    let meta;
    try {
      meta = parseModXml(readModXmlFromZip(buf));
    } catch (err) {
      console.warn(`Skipping ${fileName}: ${err.message}`);
      continue;
    }

    if (authorFilter && !meta.author.toLowerCase().includes(authorFilter)) {
      continue;
    }

    const displayName = meta.name || fileName.replace(/\.honmod$/i, "");
    const id = slugify(displayName);
    const old = prevById.get(id) || prevByFile.get(fileName.toLowerCase()) || {};
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const mtime = fs.statSync(full).mtime.toISOString();
    const versionChanged = old.version && old.version !== meta.version;

    // Relative URL works automatically when catalog.json sits in the same GitHub Release as the .honmod files
    const downloadUrl = baseUrl ? `${baseUrl}/${encodeURIComponent(fileName)}` : fileName;

    let iconUrl = old.iconUrl || "";
    if (iconsDir) {
      try {
        const iconHit = readZipEntry(buf, ["icon.png", "icon.webp", "icon.jpg", "icon.jpeg"]);
        if (iconHit && iconHit.data.length > 0 && iconHit.data.length <= 2 * 1024 * 1024) {
          const ext = path.extname(iconHit.name);
          const stem = fileName.replace(/\.honmod$/i, "");
          const iconFile = `${stem}${ext}`;
          fs.writeFileSync(path.join(iconsDir, iconFile), iconHit.data);
          extractedIcons++;
          iconUrl = iconsBaseUrl ? `${iconsBaseUrl}/${encodeURIComponent(iconFile)}` : iconFile;
        }
      } catch (err) {
        console.warn(`Could not extract icon from ${fileName}: ${err.message}`);
      }
    }

    const stem = fileName.replace(/\.honmod$/i, "");
    let thumbnailUrl = old.thumbnailUrl || "";
    let previews = Array.isArray(old.previews) ? old.previews : [];
    if (previewsDir) {
      const modPrevDir = path.join(previewsDir, stem);
      if (fs.existsSync(modPrevDir) && fs.statSync(modPrevDir).isDirectory()) {
        const imgs = fs
          .readdirSync(modPrevDir)
          .filter((f) => /\.(webp|png|jpe?g|gif)$/i.test(f) && !f.startsWith("."))
          .sort((a, b) => {
            const aCover = /^cover\./i.test(a) ? 0 : 1;
            const bCover = /^cover\./i.test(b) ? 0 : 1;
            if (aCover !== bCover) return aCover - bCover;
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
          });
        if (imgs.length > 0) {
          const toUrl = (img) =>
            previewsBaseUrl
              ? `${previewsBaseUrl}/${encodeURIComponent(stem)}/${encodeURIComponent(img)}`
              : `${stem}/${img}`;
          previews = imgs.map(toUrl);
          thumbnailUrl = previews[0];
          previewCount += imgs.length;
        }
      }
    }

    const customName = old.name && old.modName && old.name !== old.modName ? old.name : null;
    const entry = {
      id,
      name: customName || displayName,
      modName: meta.name || displayName,
      version: meta.version || "1.0",
      author: meta.author || old.author || "WorldEnder",
      category: old.category || guessCategory(meta),
      summary: old.summary || meta.description || "",
      changelog: versionChanged ? "" : old.changelog || "",
      fileName,
      sizeBytes: buf.length,
      sha256,
      downloadUrl,
      ...(iconUrl ? { iconUrl } : {}),
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
      ...(previews.length > 0 ? { previews } : {}),
      ...(old.webUrl || meta.weblink ? { webUrl: old.webUrl || meta.weblink } : {}),
      updatedAt: old.sha256 === sha256 && old.updatedAt ? old.updatedAt : mtime,
      ...(opts.gameVersion || old.gameVersion || (meta.appversion && meta.appversion !== "*")
        ? { gameVersion: opts.gameVersion || old.gameVersion || meta.appversion }
        : {}),
      tags: Array.isArray(old.tags) ? old.tags : [],
      requirements: meta.requirements,
      featured: Boolean(old.featured),
    };
    mods.push(entry);
  }

  mods.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  const appInfo =
    opts.appVersion && opts.appUrl
      ? { version: opts.appVersion, downloadUrl: opts.appUrl, notes: opts.appNotes || "" }
      : prev?.app || undefined;

  const manifest = {
    schemaVersion: 1,
    title: opts.title || prev?.title || "WORLDENDER Mods",
    updatedAt: new Date().toISOString(),
    ...(appInfo ? { app: appInfo } : {}),
    mods,
  };

  const outPath = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log(`Wrote ${mods.length} mod(s) to ${outPath}`);
  for (const m of mods) {
    console.log(`  - ${m.name} (${m.version}) -> ${m.fileName} [${(m.sizeBytes / 1024).toFixed(1)} KB] sha256:${m.sha256.slice(0, 12)}…`);
  }
  if (extractedIcons > 0) {
    console.log(`Extracted ${extractedIcons} icon(s) to ${iconsDir}`);
  }
  if (previewCount > 0) {
    console.log(`Linked ${previewCount} preview image(s) from ${previewsDir}`);
  }
  if (!baseUrl) {
    console.log(`Note: downloadUrl is relative (works when catalog.json is uploaded to the same GitHub Release as the .honmod files).`);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
