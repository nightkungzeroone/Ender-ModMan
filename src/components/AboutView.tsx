import {
  Check,
  CheckCircle2,
  CircleDashed,
  Copy,
  GitBranch,
  Heart,
  Info,
  Layers,
} from "lucide-react";
import { useState } from "react";
import { t } from "../i18n";
import type { WorkspaceSnapshot } from "../types";
import { BrandMark } from "./BrandMark";
import { formatVersion } from "./ModCard";
import { WorkspaceHeader } from "./WorkspaceHeader";

export const APP_VERSION = "1.0.0";
export const ARCHIVE_FORMAT_VER = 2;

export const BASE_HONR_MODMAN = {
  name: "Heroes of Newerth Reborn Modification Manager",
  fileName: "HoNR_ModMan.exe",
  version: "2.0.2",
  author: "RedBear",
  buildDate: "2026-12-07",
  fileSizeBytes: 32_330_906,
  fileSizeLabel: "30.8 MB (32,330,906 bytes)",
  runtime: "Python 3.15 · PySide6 · PyInstaller",
  sha256: "EA92A3D1C9A6302B4A874F658640E86980F432C915974298880E839990A27727",
  testedGameVer: "0.13.7",
} as const;

export const BASE_FORGE_SWITCH = {
  name: "Forge Switch",
  version: "v2",
  date: "2026-12-14",
  stateFile: "extensions\\forge-switch.json",
} as const;

interface AboutViewProps {
  snap: WorkspaceSnapshot;
}

export function AboutView({ snap }: AboutViewProps) {
  const th = snap.config.language === "th";
  const [copiedHash, setCopiedHash] = useState(false);

  const copySha = async () => {
    try {
      await navigator.clipboard.writeText(BASE_HONR_MODMAN.sha256);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // ignore if clipboard unavailable
    }
  };

  const portedItems = th
    ? [
        "อ่าน mod.xml: <copyfile>, <editfile>, <find>, <findup>, <replace>, <insert>, <delete>, <requirement>, <incompatibility>, <applybefore>, <applyafter>",
        "fix_mod_name (เทียบชื่อม็อดแบบตัวอักษร/ตัวเลขพิมพ์เล็ก) และเรียงลำดับ Apply ตาม dependency + ชื่อไฟล์",
        "จับคู่ <find> ตรงตัวเป็นค่าเริ่มต้น (พร้อมตัวเลือกจับคู่เว้นวรรคยืดหยุ่นสำหรับบล็อก <find> ที่เว้นวรรคต่างกันในหน้าตั้งค่า)",
        "อัปเดตค่า \"crc32\" ในไฟล์ .metadata คู่กันอัตโนมัติ (คงรูปแบบเครื่องหมายคำพูดและเลขฐานสิบ/สิบหกเดิม)",
        "เขียน resources0.jz รูปแบบเดียวกับตัวเกมและ v2.0.2 (Zstd level 3 แบบ one-shot มี Frame_Content_Size, STORED จัดแนว 4096 ไบต์รวม .clip/.model/.woff2, local extra 0x0002, vMade=0, vNeed=0/20, flags=0, เรียง CD แบบ case-insensitive, มี Zip64 EOCD และตรวจ CRC32 ซ้ำก่อนทับไฟล์จริง)",
        "นำเข้า startup_settings.json เดิม และใช้คีย์ลัดชุดเดียวกับ HoNR_ModMan",
      ]
    : [
        "mod.xml parser & ops: <copyfile>, <editfile>, <find>, <findup>, <replace>, <insert>, <delete>, <requirement>, <incompatibility>, <applybefore>, <applyafter>",
        "fix_mod_name normalization (alphanumeric lowercase) & Kahn dependency ordering",
        "Strict exact <find> matching by default (plus optional flexible whitespace matching for <find> blocks with differing whitespace in Settings)",
        "Automatic sibling .metadata \"crc32\" recalculation (preserves original quotes and decimal/hex style)",
        "Game-style resources0.jz writer matching v2.0.2 & base archive (one-shot Zstd level 3 with Frame_Content_Size, 4096-byte aligned STORED incl. .clip/.model/.woff2, 12-byte 0x0002 local extra, vMade=0, vNeed=0/20, flags=0, case-insensitive CD sort, Zip64 EOCD + Locator, full CRC32 readback check)",
        "startup_settings.json importer & HoNR_ModMan keyboard shortcuts",
      ];

  const notPortedItems = th
    ? [
        "แอตทริบิวต์ condition=\"...\" ใน <copyfile> / <editfile> (honr_modman.core.conditions)",
        "การดึงข้อความจากไฟล์นอกด้วย source=\"...\" ภายใน <find> / <replace> / <insert>",
        "การบล็อกม็อดตาม mmversion (อ่านเก็บค่าไว้แล้ว แต่ยังไม่บังคับบล็อก)",
        "ระบบอัปเดต .honmod อัตโนมัติ (updatecheckurl / updatedownloadurl)",
        "การลบไฟล์ค้างจาก .honmod_loose.json ของ ModMan รุ่นเก่ากว่า",
      ]
    : [
        "Conditional expressions condition=\"...\" on <copyfile> / <editfile> (honr_modman.core.conditions)",
        "External content via source=\"...\" inside <find> / <replace> / <insert>",
        "Strict mmversion blocking (parsed & stored, not blocking yet)",
        "Built-in .honmod auto-updater (updatecheckurl / updatedownloadurl)",
        "Legacy .honmod_loose.json cleanup from older HoNR_ModMan revisions",
      ];

  const credits = [
    {
      name: "RedBear",
      role: th
        ? `ผู้พัฒนา HoNR_ModMan.exe v${BASE_HONR_MODMAN.version}`
        : `Author of HoNR_ModMan.exe v${BASE_HONR_MODMAN.version}`,
      note: th
        ? "สร้าง Heroes of Newerth Reborn Modification Manager ซึ่งเป็นฐานอ้างอิงหลักของระบบ Apply .honmod และรูปแบบไฟล์ resources0.jz ของแอปนี้"
        : "Created Heroes of Newerth Reborn Modification Manager, the primary reference for this app's .honmod apply engine and game-style resources0.jz writer.",
      tone: "ember" as const,
    },
    {
      name: "Notausgang",
      role: th ? "ผู้สร้าง HoN Modification Manager ต้นฉบับ (C#)" : "Creator of the original C# HoN Mod Manager",
      note: th
        ? "สำหรับสร้างตัวจัดการม็อดต้นฉบับของ Heroes of Newerth (อ้างอิงจากเครดิตใน HoNR_ModMan v2.0.2)"
        : "For creating the original C# mod manager for Heroes of Newerth (credited in HoNR_ModMan v2.0.2).",
      tone: "muted" as const,
    },
    {
      name: "Project-KONGOR-Open-Source",
      role: th ? "ผู้เผยแพร่ซอร์สโค้ดอ้างอิง" : "Open-source reference archive",
      note: th
        ? "สำหรับแบ่งปันซอร์สโค้ดของตัวจัดการม็อดของ Notausgang ที่ HoNR_ModMan ใช้เป็นข้อมูลอ้างอิง"
        : "For sharing the source code of Notausgang's mod manager used as a reference when creating HoNR_ModMan.",
      tone: "muted" as const,
    },
    {
      name: "Chaca",
      role: th ? "ทดสอบและช่วยแก้บั๊ก HoNR_ModMan" : "Testing & bug fixes on HoNR_ModMan",
      note: th
        ? "สำหรับความช่วยเหลือในการทดสอบ แก้ไขข้อบกพร่อง และสนับสนุนการพัฒนา HoNR_ModMan (อ้างอิงจากเครดิตใน v2.0.2)"
        : "For helping with testing, bug fixes, and support on HoNR_ModMan (as credited in v2.0.2).",
      tone: "muted" as const,
    },
    {
      name: "Forge Switch & Newerth Forge",
      role: th ? "ความเข้ากันได้ของม็อดเสริมแบบไฟล์แยก" : "Loose Forge asset compatibility",
      note: th
        ? `รองรับไฟล์ติดตาม ${BASE_FORGE_SWITCH.stateFile} ร่วมกับ Forge Switch ${BASE_FORGE_SWITCH.version} (${BASE_FORGE_SWITCH.date}) และอ่านรายการ installed_mods.json จากโฟลเดอร์ Newerth Forge แบบอ่านอย่างเดียวเมื่อผู้ใช้เลือกเปิดใช้งานในตั้งค่า (ปิดเป็นค่าเริ่มต้น)`
        : `Optional compatibility with Forge Switch ${BASE_FORGE_SWITCH.version} (${BASE_FORGE_SWITCH.date}) tracking via ${BASE_FORGE_SWITCH.stateFile}, reading Newerth Forge's installed_mods.json strictly read-only when enabled in Settings (off by default).`,
      tone: "arcane" as const,
    },
  ];

  const liveGameVer = snap.gameVersion ? formatVersion(snap.gameVersion) : "—";
  const currentArchiveFmt = snap.config.archiveFormatVersion ?? 0;

  const lang = snap.config.language;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkspaceHeader
        icon={<Info className="size-4.5" />}
        title={t(lang, "navAbout")}
        badge={
          <span className="rounded-full bg-ink-800 px-2 py-0.5 font-mono text-[11px] text-ink-300">
            v{APP_VERSION}
          </span>
        }
      />
      <main className="scroller flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl space-y-6 pb-6">
        {/* Hero / App header */}
        <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-ink-800 bg-ink-900/90 p-5">
          <BrandMark className="size-13 shrink-0 rounded-xl shadow-[0_0_24px_rgb(240_164_58/0.22)]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-ink-100">Ender ModMan</h1>
              <span className="rounded-full bg-ember-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-ember-300">
                v{APP_VERSION}
              </span>
              <span className="rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-medium text-ink-300">
                by WorldEnder
              </span>
              <span className="rounded-full bg-ink-800 px-2.5 py-0.5 font-mono text-[11px] text-ink-300">
                {th ? `ฟอร์แมต .jz v${ARCHIVE_FORMAT_VER}` : `.jz format v${ARCHIVE_FORMAT_VER}`}
              </span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-400">
              {th
                ? "ตัวจัดการม็อด HoN Reborn แบบเขียนใหม่ (Rust + Tauri v2 + React 19) ที่อิงระบบ Apply จาก HoNR_ModMan.exe พร้อมตัวเลือกเสริมสำหรับความเข้ากันได้กับ Newerth Forge"
                : "Rebuilt HoN Reborn mod manager (Rust + Tauri v2 + React 19) matching HoNR_ModMan.exe apply parity, with optional read-only Newerth Forge compatibility."}
            </p>
          </div>
        </header>

        {/* Primary Base Reference — exact version for troubleshooting */}
        <section className="space-y-4 rounded-2xl border border-ember-500/35 bg-ink-900/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="size-4 text-ember-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ember-400">
                {th ? "เวอร์ชันต้นฉบับที่ใช้อ้างอิง (Base Reference)" : "Base Version Reference"}
              </h2>
            </div>
            <span className="rounded-full border border-ember-500/40 bg-ember-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-ember-200">
              HoNR_ModMan v{BASE_HONR_MODMAN.version}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-ink-400">
            {th
              ? "ใช้ข้อมูลนี้เทียบเมื่อ HoNR_ModMan ต้นฉบับมีอัปเดตใหม่ หรือม็อดบางตัว Apply ไม่ตรงกับตัวต้นฉบับ"
              : "Use this exact build reference when comparing against newer HoNR_ModMan releases or tracking down apply discrepancies."}
          </p>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-xl border border-ink-800 bg-ink-950/60 p-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-ink-400">{th ? "ชื่อโปรแกรมต้นฉบับ" : "Reference Application"}</dt>
              <dd className="selectable mt-0.5 font-medium text-ink-100">{BASE_HONR_MODMAN.name}</dd>
            </div>
            <div>
              <dt className="text-ink-400">{th ? "ไฟล์อ้างอิง & เวอร์ชัน" : "Binary & Version"}</dt>
              <dd className="selectable mt-0.5 font-mono font-semibold text-ember-300">
                {BASE_HONR_MODMAN.fileName} · v{BASE_HONR_MODMAN.version}
              </dd>
            </div>
            <div>
              <dt className="text-ink-400">{th ? "ผู้พัฒนา" : "Author"}</dt>
              <dd className="selectable mt-0.5 font-medium text-ink-100">{BASE_HONR_MODMAN.author}</dd>
            </div>
            <div>
              <dt className="text-ink-400">{th ? "วันที่ไฟล์ / ขนาด" : "Build Date / Size"}</dt>
              <dd className="selectable tabular-nums mt-0.5 text-ink-200">
                {BASE_HONR_MODMAN.buildDate} · {BASE_HONR_MODMAN.fileSizeLabel}
              </dd>
            </div>
            <div>
              <dt className="text-ink-400">{th ? "รันไทม์ต้นฉบับ" : "Upstream Runtime"}</dt>
              <dd className="mt-0.5 font-mono text-ink-300">{BASE_HONR_MODMAN.runtime}</dd>
            </div>
            <div>
              <dt className="text-ink-400">{th ? "เวอร์ชันเกมที่ทดสอบ (ปัจจุบัน)" : "Tested Game Ver (Current)"}</dt>
              <dd className="tabular-nums mt-0.5 font-mono text-ink-200">
                v{BASE_HONR_MODMAN.testedGameVer}{" "}
                <span className="text-ink-400">
                  ({th ? "เครื่องนี้" : "installed"}: {liveGameVer})
                </span>
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-ink-400">
                {th ? "SHA-256 ของ HoNR_ModMan.exe ที่ใช้อ้างอิง" : "Reference HoNR_ModMan.exe SHA-256"}
              </dt>
              <dd className="mt-1 flex items-center gap-2">
                <code className="selectable min-w-0 flex-1 break-all rounded-lg border border-ink-800 bg-ink-900 px-2.5 py-1.5 font-mono text-[11px] text-ink-200">
                  {BASE_HONR_MODMAN.sha256}
                </code>
                <button
                  type="button"
                  onClick={copySha}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-ink-800 bg-ink-900 px-2.5 text-[11px] font-medium text-ink-200 transition hover:border-ink-700 hover:bg-ink-850"
                >
                  {copiedHash ? (
                    <>
                      <Check className="size-3.5 text-moss-400" />
                      <span className="text-moss-400">{th ? "คัดลอกแล้ว" : "Copied"}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5 text-ink-400" />
                      <span>{th ? "คัดลอก" : "Copy"}</span>
                    </>
                  )}
                </button>
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-ink-400">{th ? "สถานะ resources0.jz ในเครื่อง" : "Local resources0.jz Format"}</dt>
              <dd className="mt-0.5 font-mono text-ink-300">
                {snap.resourcesJzExists
                  ? currentArchiveFmt >= ARCHIVE_FORMAT_VER
                    ? `v${currentArchiveFmt} (${th ? "รูปแบบเดียวกับตัวเกม/v2.0.2" : "game-style / v2.0.2 parity"})`
                    : `v${currentArchiveFmt || 1} (${th ? "รุ่นเก่า — กด Apply เพื่อสร้างใหม่" : "legacy — click Apply to rebuild"})`
                  : th
                    ? "ยังไม่ได้สร้าง (กด Apply)"
                    : "Not built yet (click Apply)"}
              </dd>
            </div>
          </dl>

          {/* Parity checklist */}
          <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-ink-800 bg-ink-950/40 p-3.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-moss-400">
                <CheckCircle2 className="size-3.5" />
                {th ? `รองรับตรงกับ v${BASE_HONR_MODMAN.version}` : `Matched from v${BASE_HONR_MODMAN.version}`}
              </h3>
              <ul className="space-y-1.5 text-xs leading-relaxed text-ink-300">
                {portedItems.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-moss-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 rounded-xl border border-ink-800 bg-ink-950/40 p-3.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ember-300">
                <CircleDashed className="size-3.5" />
                {th ? `ยังไม่พอร์ตจาก v${BASE_HONR_MODMAN.version}` : `Not yet ported from v${BASE_HONR_MODMAN.version}`}
              </h3>
              <ul className="space-y-1.5 text-xs leading-relaxed text-ink-400">
                {notPortedItems.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-ink-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Credits */}
        <section className="space-y-3 rounded-2xl border border-ink-800 bg-ink-900/90 p-5">
          <div className="flex items-center gap-2">
            <Heart className="size-4 text-ember-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ember-400">
              {th ? "เครดิตและคำขอบคุณ" : "Credits & Special Thanks"}
            </h2>
          </div>

          <div className="divide-y divide-ink-800/80 overflow-hidden rounded-xl border border-ink-800 bg-ink-950/40">
            {credits.map((c) => (
              <div key={c.name} className="space-y-1 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[13px] font-bold ${
                      c.tone === "ember"
                        ? "text-ember-300"
                        : c.tone === "arcane"
                          ? "text-arcane-300"
                          : "text-ink-100"
                    }`}
                  >
                    {c.name}
                  </span>
                  <span className="rounded-full bg-ink-850 px-2 py-0.5 text-[11px] text-ink-300">
                    {c.role}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-ink-400">{c.note}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Open-source stack */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-800/80 bg-ink-900/60 px-4 py-3 text-xs text-ink-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink-300">
            <Layers className="size-3.5 text-ink-400" />
            {th ? "เทคโนโลยีที่ใช้" : "Built with"}
          </span>
          <span className="font-mono text-[11px] text-ink-400">
            Tauri v2 · Rust · reqwest · zip · zstd · quick-xml · sha2 · React 19 · Tailwind CSS v4 · Lucide
          </span>
        </section>
        </div>
      </main>
    </div>
  );
}
