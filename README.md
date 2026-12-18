# Ender ModMan

Modern Windows mod manager for **Heroes of Newerth Reborn** (by **WorldEnder**), built with **Tauri v2 (Rust + React 19 + TypeScript + Tailwind v4)**.

Compatible with **HoN Reborn Modification Manager (`HoNR_ModMan.exe`)** in one portable `.exe`, with optional (off by default) read-only **Newerth Forge** compatibility (`forge-switch.json` parity).

## Download & Verifiable Builds
- **Prebuilt binary (Windows 10/11):** [Latest GitHub Release](https://github.com/nightkungzeroone/Ender-ModMan/releases/latest) — compiled directly from this repository on `windows-latest` via [`.github/workflows/release.yml`](.github/workflows/release.yml) using locked `package-lock.json` and `src-tauri/Cargo.lock`, with `SHA256SUMS.txt` and GitHub build provenance attestation.
- **Verify a downloaded `.exe`:**
  ```powershell
  gh attestation verify Ender-ModMan.exe --owner nightkungzeroone
  Get-FileHash Ender-ModMan.exe -Algorithm SHA256
  ```
- **Prefer not to run an `.exe`?** Download raw `.honmod` files manually from [`nightkungzeroone/ender-mods`](https://github.com/nightkungzeroone/ender-mods/releases/tag/mods).
- **Disclaimer:** Unsigned third-party software (Windows SmartScreen may prompt on first run). Use at your own discretion, or build from source below.

## Key Features
- **Full `.honmod` engine (matching `HoNR_ModMan.exe`)**:
  - Reads 10 GB+ ZIP64 `heroes of newerth\resources0.jz` (Store, Deflate, Zstd method 93).
  - Parses `mod.xml` (`<modification>`, `<requirement>` with version ranges, `<incompatibility>`, `<applybefore>`, `<applyafter>`, `<copyfile>`, `<editfile>`, `<find>`, `<findup>`, `<replace>`, `<insert>`, `<delete>`).
  - Topological apply ordering (deterministic alphabetical tie-breaker), file-overlap preview, and 1-click dependency fixes.
  - Preserves text encoding/BOM and automatically updates sibling `.entity.metadata` CRC32 values on modified entries.
  - Packs `extensions\resources0.jz` atomically using Zstd (method 93) + Store (method 0) for already-compressed assets.
  - Optional **Flexible whitespace matching** (Settings) for `<find>` blocks with differing indentation/newlines, reporting every fallback in the Apply log.
- **Optional Newerth Forge compatibility (off by default, read-only on Forge folders)**:
  - Disabled by default so Ender ModMan manages `.honmod` files only without reading or touching Forge files until you opt in under **Settings → Apply & Compatibility**.
  - When enabled, reads `~mods` (Avatars), `KONGOR` (Avatars In-Game), and `settings` (Items/Other & `.honmod`) with `_256.webp` / `.png` thumbnails.
  - Entries marked `required` in Forge's manifest are hidden by default and stay off unless you choose to reveal and toggle them manually.
  - Forge loose mods sync safely into `Juvio\extensions` using `forge-switch.json` (size + `.NET` UTC ticks tracking; priority `~mods > KONGOR > settings`; never overwrites or deletes foreign/externally modified files).
  - Forge `.honmod` files are applied directly into `extensions\resources0.jz` without duplicating files into `extensions\mods`.
- **Unified Apply & Launch**:
  - Stage `.honmod` and Forge toggles together, inspect pending counts (`+ / - / ↻`), discard or Apply in one click.
  - Automatic `Documents\Juvio\extensions\filecache` cleanup after Apply (toggleable).
  - Game patch detection via `cache\installed_manifest.txt`.
  - Process detection for `heroesofnewerth.exe` and `juvio.exe` (warns and offers one-click restart if the launcher is open without `-mod "heroes of newerth;extensions"`).
  - Close Launcher / Close Game (graceful first, optional force), Desktop shortcut creator (`HoNR Modded.lnk`), safe vanilla settings copy, legacy `startup_settings.json` importer, scoped **Mod Sets** (All / `.honmod` only / Forge only, sidebar quick-switcher, Load & Apply, Update, Rename, Duplicate), drag-and-drop `.honmod` install, and bilingual **EN / TH** UI.
  - Portable config: saves `ender-modman.json` beside the `.exe` when writable (falls back to `%APPDATA%\Ender-ModMan`; automatically migrates legacy `worldender-modman.json` if present).
- **On-demand WORLDENDER Mods catalog (GitHub Releases)**:
  - Dedicated **WORLDENDER Mods** sidebar tab — strictly on-demand (fetches `catalog.json` only when opened or refreshed, never on startup; never auto-downloads, auto-updates, or auto-applies).
  - Supports `owner/repo` shorthand or any HTTPS `catalog.json` URL (GitHub Releases, `raw.githubusercontent.com`, or Cloudflare R2).
  - Downloads in Rust over HTTPS with SHA-256 checksum & `mod.xml` validation before moving atomically into `extensions\mods`.
  - Detects installed versions and offers replacing older `.honmod` filenames (e.g. `HealthBarPlusV2_3.honmod` → `V2_5.honmod`) while preserving enabled state and updating saved Mod Sets.
  - Optional `app` entry in `catalog.json` shows a non-intrusive new-version notice banner with a release link.

## Publishing Mods (`catalog.json` on GitHub Releases)
1. Create a public GitHub repo (e.g. `WorldEnder/hon-mods`).
2. Generate `catalog.json` with SHA-256 checksums from your `.honmod` folder (use `--merge` to preserve custom summaries, categories, changelogs, and `featured` flags):
   ```powershell
   node scripts/build-catalog.mjs --dir "C:\Users\YourName\AppData\Local\Juvio\extensions\mods" --author worldender --repo owner/repo --tag mods --icons-dir icons --previews-dir previews-web --game-version 0.13.7 --out catalog.json
   ```
3. Create a GitHub Release tagged `mods` and upload the `.honmod` files together with `catalog.json`.
4. In **Ender ModMan → WORLDENDER Mods** (or **Settings**), enter `owner/repo` or `https://github.com/owner/repo/releases/latest/download/catalog.json`. To bake a permanent default into the `.exe`, set `DEFAULT_CATALOG_URL` in `src-tauri/src/models.rs`.

## Development
```powershell
npm install
npm run build                    # Typecheck + build frontend
# Optional: strip local filesystem paths from the release binary
$env:RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE\.cargo=/cargo --remap-path-prefix=$env:USERPROFILE=/user --remap-path-prefix=$PWD=/app"
npx tauri build --no-bundle      # Build standalone portable .exe
```

## Verification
```powershell
cd src-tauri
cargo test --lib                 # Unit tests
cargo run --bin verify_apply     # Read-only parity check vs live resources0.jz & forge-switch.json
```

## Base Reference & Credits
- **Primary base:** **HoNR_ModMan.exe `v2.0.2`** (*Heroes of Newerth Reborn Modification Manager*) by **RedBear** (2026-12-07, Python 3.15 / PySide6, SHA-256 `EA92A3D1C9A6302B4A874F658640E86980F432C915974298880E839990A27727`).
- **Original upstream credits (from `HoNR_ModMan v2.0.2`):**
  - **Notausgang** — creator of the original C# *HoN Modification Manager*.
  - **Project-KONGOR-Open-Source** — shared Notausgang's mod manager source used as reference.
  - **Chaca** — testing, bug fixes, and support on `HoNR_ModMan`.
- **Forge loose-mod compatibility:** **Forge Switch `v2`** (`extensions\forge-switch.json`, 2026-12-14) and read-only **Newerth Forge** `installed_mods.json` integration.
