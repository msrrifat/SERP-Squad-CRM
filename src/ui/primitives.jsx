import React, { useMemo, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  MapPin, Phone, Globe, Star, Search, Users, Eye, Settings, Plus, X,
  Building2, LayoutDashboard, Target, Palette, Link2, CheckCircle2,
  Printer, ArrowUp, ArrowUpRight, ArrowDownRight, Minus, Navigation, Upload,
  MousePointerClick, BarChart3, Smartphone, Monitor, RefreshCw, Clock,
  Trash2, ChevronDown, ChevronRight, Folder, FolderOpen, Zap, KeyRound,
  LogIn, LogOut, ChevronUp, Copy, Settings2, Type, AlignLeft, Table2,
  PieChart as PieIcon, Activity, FileText as FileTextIcon, ArrowLeft, ClipboardPaste,
  Calendar, Sun, Moon, Shield, History, UserPlus, Wallet, Receipt, ListTodo, MessageSquare,
  Rocket, Share2, Lock, Send, ImagePlus, List, ListOrdered, Quote, Facebook, Instagram, Linkedin, Twitter, Youtube, Music2, Pin,
} from "lucide-react";
import { LABELS, MONTH_DATES, isoDate, rangeIdx } from "../lib/months.jsx";
import { hashStr } from "../lib/rng.js";

export const ACCENTS = [
  { name: "Harbor", hex: "#0E7C66" },
  { name: "Cobalt", hex: "#2456E6" },
  { name: "Plum", hex: "#7C3AED" },
  { name: "Ember", hex: "#EA580C" },
  { name: "Rose", hex: "#E11D48" },
  { name: "Ink", hex: "#1F2A44" },
];
export const POS = "#15803D", NEG = "#DC2626";

export const FONT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500;600&display=swap');
.ll-root { font-family: 'Inter', system-ui, sans-serif; color: #18202F; }
.ll-display { font-family: 'Bricolage Grotesque', 'Inter', sans-serif; }
.ll-mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.ll-root ::-webkit-scrollbar { width: 8px; height: 8px; }
.ll-root ::-webkit-scrollbar-thumb { background: #D7DBE3; border-radius: 8px; }
@media print { .no-print { display: none !important; } .print-full { margin-left: 0 !important; } }
.ll-fade { animation: llfade .35s ease; }
@keyframes llfade { from { opacity: 0; transform: translateY(4px);} to { opacity: 1; transform: none;} }
@media (prefers-reduced-motion: reduce) { .ll-fade { animation: none; } }
.line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.animate-spin { animation: spin 1s linear infinite; } @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@media screen {
  .ll-dark { background-color: #0F141E !important; color: #E2E8F0; --chip-bg: #1B2334; --chip-fg: #C3CCDC; }
  .ll-dark [class*="bg-white"] { background-color: #151C2A !important; }
  .ll-dark [class*="bg-gray-50"], .ll-dark [class*="bg-gray-100"] { background-color: #1B2334 !important; }
  .ll-dark [class*="border-gray-"] { border-color: #293349 !important; }
  .ll-dark [class*="text-gray-9"], .ll-dark [class*="text-gray-8"], .ll-dark [class*="text-gray-7"] { color: #E2E8F0 !important; }
  .ll-dark [class*="text-gray-6"], .ll-dark [class*="text-gray-5"] { color: #9AA5B8 !important; }
  .ll-dark [class*="text-gray-4"] { color: #76829A !important; }
  .ll-dark [class*="text-gray-3"] { color: #4D5870 !important; }
  .ll-dark input, .ll-dark select, .ll-dark textarea { background-color: #1B2334; color: #E2E8F0; border-color: #293349; }
  .ll-dark option { background: #1B2334; color: #E2E8F0; }
  .ll-dark [class*="hover:bg-gray-50"]:hover, .ll-dark [class*="hover:bg-gray-100"]:hover { background-color: #222C40 !important; }
  .ll-dark [class*="bg-gray-900"] { background-color: rgba(0,0,0,.65) !important; }
  .ll-dark ::-webkit-scrollbar-thumb { background: #39455E; }
}
`;

export function Delta({ pct, invert = false, suffix = "%" }) {
  const good = invert ? pct < 0 : pct > 0;
  const flat = Math.abs(pct) < 0.05;
  const color = flat ? "#6B7280" : good ? POS : NEG;
  const Icon = flat ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold ll-mono" style={{ color }}>
      <Icon size={13} strokeWidth={2.5} />
      {Math.abs(pct).toFixed(suffix === "%" ? 1 : 0)}{suffix}
    </span>
  );
}
/* the width of a dashboard page: the full screen, stopped only on ultrawide
   monitors. Tailwind needs the class written out in full to generate it. */
export const WIDE_PAGE = "w-full max-w-[2400px]";
/* a solid up / down triangle, the mark every rank table uses for a change */
export function TriArrow({ up, size = 8 }) {
  return (
    <svg width={size} height={Math.round(size * 0.85)} viewBox="0 0 8 7" aria-hidden="true" className="shrink-0">
      <path d={up ? "M4 0 8 7H0z" : "M0 0h8L4 7z"} fill="currentColor" />
    </svg>
  );
}
/* a change in position: positive = moved up (green triangle up), negative =
   moved down (red triangle down), 0 = no change, null = nothing to compare */
export function PosChange({ value, big = false }) {
  const size = big ? "text-[14px]" : "text-xs";
  if (value == null) return <span className="text-gray-300">—</span>;
  if (value === 0) return <span className={`ll-mono ${size} font-semibold text-gray-400`} title="No change">0</span>;
  const up = value > 0, n = Math.abs(value);
  return (
    <span className={`ll-mono inline-flex items-center gap-1 ${size} font-semibold`} style={{ color: up ? POS : NEG }}
      title={`${up ? "Up" : "Down"} ${n} position${n === 1 ? "" : "s"}`}>
      <TriArrow up={up} size={big ? 9 : 8} />{n}
    </span>
  );
}
export function Spark({ values, invert = false, color = "#0E7C66", w = 88, h = 26 }) {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2;
    const t = (v - min) / span;
    const y = invert ? 3 + t * (h - 6) : h - 3 - t * (h - 6);
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={w} height={h} className="block">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function RankChip({ pos, muted = false, big = false }) {
  if (pos == null) return <span className="text-gray-300">—</span>;
  const tone = muted
    ? { bg: "#F1F5F9", fg: "#64748B" }
    : pos <= 3 ? { bg: "#DCFCE7", fg: "#166534" } : pos <= 10 ? { bg: "#FEF9C3", fg: "#854D0E" } : { bg: "#F1F5F9", fg: "#475569" };
  return (
    <span className={"ll-mono inline-flex items-center justify-center rounded-md px-2 py-0.5 font-semibold " + (big ? "min-w-11 text-[15px]" : "min-w-10 text-sm")} style={{ background: tone.bg, color: tone.fg }}>
      {pos > 100 ? "100+" : "#" + pos}
    </span>
  );
}
/* every destructive button confirms through this — one consistent dialog */
/* =====================================================================
   IN-APP DIALOGS

   These used to be window.confirm / window.prompt, which render as the
   browser's own chrome — a grey box titled "app.serpsquad.com says". It works,
   but it looks like the page is malfunctioning rather than asking a question.

   `askConfirm` and `askInput` return PROMISES and are driven by <DialogHost/>,
   mounted once at the app root. Callers await them, so the dialog can be a
   real part of the interface: styled, keyboard-driven, and able to say what is
   about to happen instead of one flat line.
   ===================================================================== */
let dialogDriver = null;                    // set by <DialogHost/> on mount
const askDialog = (opts) => (dialogDriver
  ? dialogDriver(opts)
  /* no host mounted (a component rendered on its own) — fall back to the
     browser so a confirmation is never silently skipped */
  : Promise.resolve(opts.kind === "input" ? window.prompt(opts.message, opts.value || "") : window.confirm(opts.message)));

export const askConfirm = (opts) => askDialog({ kind: "confirm", ...opts });
export const askInput = (opts) => askDialog({ kind: "input", ...opts });

export const askDelete = (what) => askConfirm({
  title: "Delete this?",
  message: `Are you sure you want to delete ${what}?`,
  note: "This can't be undone.",
  confirmLabel: "Yes, delete",
  danger: true,
});
/* every connector's disconnect/remove confirms through this */
export const askDisconnect = (what) => askConfirm({
  title: "Disconnect?",
  message: `Do you want to disconnect ${what}?`,
  note: "You can reconnect it any time.",
  confirmLabel: "Yes, disconnect",
});

export function DialogHost({ accent = "#0E7C66" }) {
  const [dlg, setDlg] = useState(null);     // { opts, resolve }
  const [value, setValue] = useState("");
  useEffect(() => {
    dialogDriver = (opts) => new Promise((resolve) => { setValue(opts.value || ""); setDlg({ opts, resolve }); });
    return () => { dialogDriver = null; };
  }, []);
  if (!dlg) return null;
  const { opts, resolve } = dlg;
  const close = (result) => { setDlg(null); resolve(result); };
  const isInput = opts.kind === "input";
  const accept = () => close(isInput ? value : true);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/50 p-4">
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true"
        className="ll-fade w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") close(isInput ? null : false);
          if (e.key === "Enter" && (isInput || !opts.danger)) accept();
        }}>
        <div className="ll-display text-[15.5px] font-semibold" style={opts.danger ? { color: "#B91C1C" } : {}}>
          {opts.title || (isInput ? "Enter a value" : "Are you sure?")}
        </div>
        <div className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-gray-600">{opts.message}</div>
        {opts.note && <div className="mt-1.5 text-[11.5px] text-gray-400">{opts.note}</div>}
        {isInput && (
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)}
            placeholder={opts.placeholder || ""}
            className="mt-3 w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-gray-400" />
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={() => close(isInput ? null : false)}
            className="rounded-lg border border-gray-200 px-3.5 py-2 text-[12.5px] font-semibold text-gray-600 hover:border-gray-300">
            {opts.cancelLabel || (isInput ? "Cancel" : "No")}
          </button>
          <button autoFocus={!isInput} onClick={accept}
            className="rounded-lg px-3.5 py-2 text-[12.5px] font-semibold text-white"
            style={{ background: opts.danger ? "#DC2626" : accent }}>
            {opts.confirmLabel || (isInput ? "Save" : "Yes")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Card({ children, className = "", style }) {
  return <div className={`rounded-2xl border border-gray-200 bg-white ${className}`} style={style}>{children}</div>;
}
export function SourceTag({ label }) {
  return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-gray-500">{label}</span>;
}
export function StatCard({ icon: Icon, label, value, pct, invert, source, spark, accent, sub, deltaSuffix = "%" }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: accent + "1A", color: accent }}>
            <Icon size={16} />
          </span>
          <div className="text-[13px] font-medium text-gray-600">{label}</div>
        </div>
        <SourceTag label={source} />
      </div>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="ll-display text-[30px] font-semibold leading-none tracking-tight">{value}</div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {pct != null && <Delta pct={pct} invert={invert} suffix={deltaSuffix} />}
            {sub && <span className="text-[11px] text-gray-400">{sub}</span>}
          </div>
        </div>
        {spark && <Spark values={spark} invert={invert} color={accent} />}
      </div>
    </Card>
  );
}
export function Toggle({ on, onChange, label, desc }) {
  return (
    <button onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-left hover:border-gray-300">
      <div>
        <div className="text-[13px] font-medium text-gray-800">{label}</div>
        {desc && <div className="text-[11px] text-gray-400">{desc}</div>}
      </div>
      <span className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors" style={{ background: on ? "#16A34A" : "#FCA5A5" }}>
        <span className="absolute h-4 w-4 rounded-full bg-white shadow transition-transform" style={{ transform: on ? "translateX(18px)" : "translateX(2px)" }} />
      </span>
    </button>
  );
}
export function BrandMark({ name, logo, accent, size = "md" }) {
  const dim = size === "xl" ? "h-16 w-16" : size === "lg" ? "h-10 w-10" : "h-8 w-8";
  const txt = size === "xl" ? "text-[20px]" : "text-[13px]";
  if (logo) return <img src={logo} alt={name} className={`${dim} shrink-0 rounded-xl border border-gray-200 object-cover`} />;
  return (
    <span className={`ll-display flex ${dim} shrink-0 items-center justify-center rounded-xl ${txt} font-bold text-white`} style={{ background: accent || "#1F2A44" }}>
      {name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
    </span>
  );
}
export function ProjectMark({ project, size = "sm" }) {
  const dim = size === "md" ? "h-8 w-8 text-[12px]" : "h-6 w-6 text-[10px]";
  if (project.logo) return <img src={project.logo} alt={project.name} className={`${dim.split(" ").slice(0,2).join(" ")} shrink-0 rounded-md border border-gray-200 object-cover`} />;
  return (
    <span className={`ll-display flex ${dim} shrink-0 items-center justify-center rounded-md font-bold text-white`} style={{ background: project.accent }}>
      {project.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "P"}
    </span>
  );
}
/* A logo renders at ~48px, but a straight file read stores the original —
   a phone-sized image can be well over a megabyte. That copy then travels in
   EVERY workspace load and EVERY save, for the rest of the account's life.
   Re-encoding to a sensible display size costs nothing visible and removes
   that weight permanently. */
const LOGO_MAX = 256;
/* Downscale a picked image before it goes into the workspace.

   Everything stored here is a base64 data URL inside the JSON workspace, and
   the WHOLE workspace is uploaded on every save — so one 4 MB phone photo
   dropped into a profile or a report is re-uploaded on every keystroke for
   the rest of that workspace's life. Shrinking on the way in is the only
   place this can be fixed cheaply.

   `mime` "image/png" keeps transparency (logos, avatars); "image/jpeg" is far
   smaller and right for photographs. Any failure resolves the ORIGINAL, so a
   file we cannot process is never lost. */
export const shrinkImage = (file, max = LOGO_MAX, mime = "image/png", quality = 0.85) =>
  new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = () => reject(new Error("unreadable"));
    rd.onload = () => {
      const img = new Image();
      /* if anything about the image is unusable, keep the original rather than
         losing the user's upload */
      img.onerror = () => resolve(String(rd.result));
      img.onload = () => {
        try {
          const scale = Math.min(1, max / img.width, max / img.height);
          if (scale === 1 && String(rd.result).length < 120_000) return resolve(String(rd.result));
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          const ctx = c.getContext("2d");
          /* JPEG has no alpha: without a white ground, transparent pixels turn black */
          if (mime === "image/jpeg") { ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, c.width, c.height); }
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const out = c.toDataURL(mime, quality);
          /* never let "shrinking" make it bigger (small PNGs re-encode badly) */
          resolve(out.length < String(rd.result).length ? out : String(rd.result));
        } catch { resolve(String(rd.result)); }
      };
      img.src = String(rd.result);
    };
    rd.readAsDataURL(file);
  });
const shrinkLogo = (file) => shrinkImage(file, LOGO_MAX, "image/png");

export function LogoUpload({ value, onChange, label = "Upload logo" }) {
  const ref = useRef(null);
  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { onChange(await shrinkLogo(f)); }
    catch { /* unreadable file — leave the existing logo alone */ }
  };
  return (
    <div className="flex items-center gap-3">
      {value
        ? <img src={value} alt="logo" className="h-12 w-12 rounded-lg border border-gray-200 object-cover" />
        : <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-gray-300 text-gray-300"><Upload size={16} /></span>}
      <div className="flex flex-col gap-1">
        <button onClick={() => ref.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] font-medium text-gray-600 hover:border-gray-300">
          <Upload size={13} /> {label}
        </button>
        {value && <button onClick={() => onChange(null)} className="text-left text-[11.5px] text-gray-400 hover:text-red-500">Remove</button>}
        <input ref={ref} type="file" accept="image/*" className="hidden" onChange={onFile} />
      </div>
    </div>
  );
}
export function DateRangeBar({ range, setRange, accent }) {
  const today = new Date();
  const [a, b] = rangeIdx(range);
  const span = b - a + 1;
  const presets = [
    // data is month-granular — "months: 1" selects the current calendar month
    // to date, so label it honestly instead of claiming "last 30 days"
    { label: "This month", months: 1 },
    { label: "Last 3 months", months: 3 },
    { label: "Last 6 months", months: 6 },
    { label: "Last 12 months", months: 12 },
  ];
  const apply = (m) => {
    const start = new Date(today.getFullYear(), today.getMonth() - m + 1, 1);
    setRange({ start: isoDate(start < MONTH_DATES[0] ? MONTH_DATES[0] : start), end: isoDate(today) });
  };
  return (
    <Card className="flex flex-wrap items-center gap-2 px-4 py-3 no-print">
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-gray-500"><Calendar size={14} style={{ color: accent }} /> Date range</span>
      {presets.map((p) => {
        const active = span === p.months && b === 12;
        return (
          <button key={p.label} onClick={() => apply(p.months)}
            className="rounded-full border px-3 py-1 text-[12px] font-medium"
            style={active ? { background: accent, borderColor: accent, color: "#fff" } : { borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)", background: "var(--chip-bg, #fff)" }}>
            {p.label}
          </button>
        );
      })}
      <span className="mx-1 hidden h-5 w-px bg-gray-200 sm:block" />
      <input type="date" value={range.start} min={isoDate(MONTH_DATES[0])} max={range.end}
        onChange={(e) => e.target.value && setRange({ ...range, start: e.target.value })}
        className="ll-mono rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]" />
      <span className="text-gray-300">→</span>
      <input type="date" value={range.end} min={range.start} max={isoDate(today)}
        onChange={(e) => e.target.value && setRange({ ...range, end: e.target.value })}
        className="ll-mono rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]" />
      <span className="ml-auto text-[11px] text-gray-400">
        {LABELS[a]} – {LABELS[b]} · compared with the previous {span} month{span > 1 ? "s" : ""}
      </span>
    </Card>
  );
}
export function DarkToggle({ dark, setDark }) {
  return (
    <button onClick={() => setDark((d) => !d)} title="Toggle bright / dark mode"
      className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[12.5px] font-medium text-gray-600 hover:border-gray-300">
      {dark ? <Sun size={14} /> : <Moon size={14} />} {dark ? "Bright" : "Dark"}
    </button>
  );
}
export const tooltipStyle = {
  borderRadius: 12, border: "1px solid #E5E7EB", fontSize: 12,
  boxShadow: "0 8px 24px rgba(16,24,38,.08)", fontFamily: "Inter, sans-serif",
};
export const inputCls = "w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]";

/* draft-then-save for settings forms: edits stay local until Save is clicked.
   `keys` are the entity fields this form owns; the draft resyncs when the
   committed values change externally (e.g. right after a save). */
export function useDraft(source, keys) {
  const pick = (o) => Object.fromEntries(keys.map((k) => [k, o?.[k]]));
  const committed = pick(source);
  const [draft, setDraft] = useState(committed);
  const sig = JSON.stringify(committed);
  useEffect(() => { setDraft(pick(source)); }, [sig]); // eslint-disable-line
  const set = (patch) => setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
  const dirty = JSON.stringify(draft) !== sig;
  return { draft, set, dirty, reset: () => setDraft(pick(source)) };
}

/* sticky action row for settings cards — Save (enabled only when dirty) + Reset */
export function SaveBar({ dirty, onSave, onReset, accent = "#0E7C66", savedLabel = "Saved", saveLabel = "Save changes" }) {
  const [flash, setFlash] = useState(false);
  const save = () => { onSave(); setFlash(true); setTimeout(() => setFlash(false), 1800); };
  return (
    <div className="mt-4 flex items-center gap-2 border-t border-gray-100 pt-3">
      <button onClick={save} disabled={!dirty}
        className="rounded-lg px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-40"
        style={{ background: flash ? "#16A34A" : accent }}>
        {flash ? "✓ " + savedLabel : saveLabel}
      </button>
      {dirty && <button onClick={onReset} className="rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-medium text-gray-500 hover:border-gray-300">Discard</button>}
      {dirty && <span className="text-[11px] font-medium text-amber-600">Unsaved changes</span>}
    </div>
  );
}

export function Labeled({ label, children }) {
  return (
    <div>
      <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">{label}</div>
      {children}
    </div>
  );
}

export function Seg({ options, value, onChange, icons, accent }) {
  return (
    <div className="flex rounded-lg border border-gray-200 p-0.5">
      {options.map((o, i) => {
        const Icon = icons?.[i];
        return (
          <button key={o} onClick={() => onChange(o)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium"
            style={value === o ? { background: accent, color: "#fff" } : { color: "var(--chip-fg, #4B5563)" }}>
            {Icon && <Icon size={13} />}{o}
          </button>
        );
      })}
    </div>
  );
}
export function SectionHeader({ icon: Icon, title, sub, accent }) {
  return (
    <div className="flex items-center gap-2.5 pt-1">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: accent + "1A", color: accent }}><Icon size={15} /></span>
      <div>
        <div className="ll-display text-[15px] font-semibold leading-tight">{title}</div>
        {sub && <div className="text-[11px] text-gray-400">{sub}</div>}
      </div>
    </div>
  );
}

export function Modal({ title, sub, onClose, children, wide = false }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
      <div className={`max-h-[92vh] w-full ${wide ? "max-w-2xl" : "max-w-md"} overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="ll-display text-lg font-semibold">{title}</div>
            {sub && <div className="text-[12px] text-gray-400">{sub}</div>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* "How do I get this?" — step-by-step popover next to any credential/connector */
export function GuideTip({ title = "How to get this", steps = [], docs = null, accent = "#1F2A44" }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative inline-block">
      <button onClick={() => setOpen((v) => !v)} title={title}
        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
        style={open ? { background: accent, borderColor: accent, color: "#fff" } : { borderColor: accent + "66", color: accent }}>
        ? Guide
      </button>
      {open && (
        <span className="absolute left-0 top-full z-40 mt-1 block w-80 rounded-xl border border-gray-200 bg-white p-3.5 text-left shadow-xl">
          <span className="mb-1.5 flex items-center justify-between">
            <span className="text-[12px] font-bold text-gray-800">{title}</span>
            <button onClick={() => setOpen(false)} className="text-gray-300 hover:text-gray-600">✕</button>
          </span>
          <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-gray-600">
            {steps.map((st, i) => <li key={i}>{st}</li>)}
          </ol>
          {docs && (() => {
            /* docs strings are human paths — "developers.facebook.com/apps →
               Create app → Settings". Linking the WHOLE string sent the arrows
               and step names into the URL, and every one of those links 404ed.
               Only the leading token is an address. */
            const url = String(docs).split(/\s/)[0];
            return (
              <a href={/^https?:/.test(url) ? url : "https://" + url} target="_blank" rel="noopener noreferrer"
                className="mt-2 inline-block text-[11px] font-semibold underline" style={{ color: accent }}>
                Open official docs →
              </a>
            );
          })()}
        </span>
      )}
    </span>
  );
}

export function RoleBadge({ role }) {
  const tone = role === "Admin" ? { bg: "#FEE2E2", fg: "#991B1B" }
    : role === "Manager" ? { bg: "#DBEAFE", fg: "#1E40AF" }
    : role === "Paid Ads Manager" ? { bg: "#FEF3C7", fg: "#92400E" }
    : role === "Web Developer" ? { bg: "#E0E7FF", fg: "#3730A3" }
    : role === "Content Developer" ? { bg: "#DCFCE7", fg: "#166534" }
    : { bg: "#F1F5F9", fg: "#475569" };
  return <span className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide" style={{ background: tone.bg, color: tone.fg }}>{role}</span>;
}

/* ================= API settings (Company Settings → API settings) =================
   Central registry of EVERY external credential the tool uses. When a new feature
   needs an API key / OAuth app, add one entry to API_REGISTRY below — it appears in
   Company Settings → API settings automatically (grouped card, status pill,
   save & validate, disconnect). Values are stored in company.apis[id] as
   { values, connected }. DataForSEO is special-cased (useDfs) to company.dfs so
   existing rank-tracking wiring keeps working untouched. */
/* identity wall: when a provider is mounted (client portal), team avatars render
   as the agency/white-label BRAND tile instead of personal initials/photos */
export const AvaMaskCtx = React.createContext(null);
/* name -> profile picture, for the many places that only ever have a name.
   Assignee chips, comment authors, chat messages and the team lists all render
   from a plain name string, so none of them COULD pass a photo however much
   they wanted to — which is why the same person appeared as a photo in the
   account panel and as initials everywhere else. One directory, provided once
   near the root, fixes every one of them without threading a prop through. */
export const AvaDirCtx = React.createContext(null);
/* the app has several top-level return paths (dashboard, company page, tools,
   portal), so a provider would have to be repeated at each one and would be
   forgotten at the next. The roster is genuinely app-global, so it is set once
   from App during render — before any child renders — and read as a fallback. */
let AVA_DIR = null;
export const setAvaDirectory = (fn) => { AVA_DIR = fn; };
/* NOTE: an avatar is an identity badge, not a control. It deliberately has no
   click behaviour — removing someone lives in AssignPicker, behind an explicit
   ✕. Clicking the face used to unassign, which meant looking at a row and
   accidentally clearing it. */
export function Ava({ name, size = 22, img = null }) {
  const mask = React.useContext(AvaMaskCtx);
  const dir = React.useContext(AvaDirCtx) || AVA_DIR;
  if (mask && mask.match(name)) {
    return (
      <span title={name}
        className="ll-display inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-white"
        style={{ width: size, height: size, fontSize: size * 0.38, background: mask.accent || "#1F2A44" }}>
        {mask.logo ? <img src={mask.logo} alt={name} className="h-full w-full object-cover" /> : (mask.brandName || "A").split(" ").map((w) => w[0]).slice(0, 2).join("")}
      </span>
    );
  }
  const bg = ACCENTS[hashStr(name) % ACCENTS.length].hex;
  /* an explicit img always wins; otherwise look the person up by name. A masked
     name ("Agency team", "Client") matches nobody, so the identity wall above
     still decides first and no photo can leak through it. */
  const pic = img || dir?.(name) || null;
  return (
    <span title={name}
      className="ll-display inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42, background: bg }}>
      {pic ? <img src={pic} alt={name} className="h-full w-full object-cover" /> : name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
    </span>
  );
}
/* Assign / unassign in one menu.

   Unassigning used to be a click on the person's avatar, which put a
   destructive action on the thing you touch to see WHO is assigned — so
   glancing at a row, or missing a nearby control, quietly removed someone.
   Removing is now an explicit ✕ to the right of the name, inside this menu,
   where it cannot be hit by accident.

   The menu also stays available once everyone is assigned; it used to
   disappear at that point, which would now be the only way to unassign. */
export function AssignPicker({ people, current, onAdd, onRemove }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(null);
  const box = useRef(null);
  const panel = useRef(null);
  /* The menu is rendered into <body>, not next to the button. It opens inside
     the record window and the checklist list, both of which scroll and clip
     their contents — anchored normally, the menu would be cut off for every
     row near the bottom. A portal escapes that; the position is measured from
     the button and flipped upward when there is no room below. */
  const place = () => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const H = 260, W = 208;
    const below = window.innerHeight - r.bottom;
    setAt({
      left: Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8)),
      top: below < H && r.top > below ? null : r.bottom + 4,
      bottom: below < H && r.top > below ? window.innerHeight - r.top + 4 : null,
      width: W,
    });
  };
  useEffect(() => {
    if (!open) return;
    place();
    const away = (e) => {
      if (box.current?.contains(e.target) || panel.current?.contains(e.target)) return;
      setOpen(false);
    };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    const move = () => setOpen(false);      // scrolled away from the anchor
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", move);
    document.addEventListener("scroll", move, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", move);
      document.removeEventListener("scroll", move, true);
    };
  }, [open]);

  const assigned = (current || []);
  const avail = people.filter((p) => !assigned.includes(p.name));
  if (!avail.length && !(assigned.length && onRemove)) return null;

  return (
    <span ref={box} className="relative inline-flex">
      <button type="button" onClick={() => setOpen((v) => !v)}
        className="cursor-pointer rounded-md border border-dashed border-gray-300 bg-transparent px-1.5 py-0.5 text-[11px] text-gray-400 hover:border-gray-400 hover:text-gray-600">
        + Assign
      </button>
      {open && at && createPortal(
        <div ref={panel} className="fixed z-[70] max-h-[260px] overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
          style={{ left: at.left, width: at.width, ...(at.top != null ? { top: at.top } : { bottom: at.bottom }) }}>
          {onRemove && assigned.length > 0 && (
            <>
              <div className="px-2.5 pb-0.5 pt-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">Assigned</div>
              {assigned.map((n) => (
                <div key={n} className="flex items-center gap-2 px-2.5 py-1 hover:bg-gray-50">
                  <Ava name={n} size={18} />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-gray-700">{n}</span>
                  {/* the only way to unassign — deliberate, and never where a glance lands */}
                  <button type="button" title={`Unassign ${n}`} onClick={() => onRemove(n)}
                    className="rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-500"><X size={12} /></button>
                </div>
              ))}
            </>
          )}
          {avail.length > 0 && (
            <>
              {onRemove && assigned.length > 0 && <div className="my-1 border-t border-gray-100" />}
              <div className="px-2.5 pb-0.5 pt-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">Add</div>
              {avail.map((p) => (
                <button key={p.name} type="button" onClick={() => { onAdd(p.name); setOpen(false); }}
                  className="flex w-full items-center gap-2 px-2.5 py-1 text-left hover:bg-gray-50">
                  <Ava name={p.name} size={18} />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-gray-700">{p.name}{p.type === "client" ? " (client)" : ""}</span>
                </button>
              ))}
            </>
          )}
        </div>, document.body)}
    </span>
  );
}

/* ---- the record window: 70% work area / 30% comments+activity ---- */
export const MetaChip = ({ label, value, max }) => {
  if (!value) return null;
  const n = value.length; const over = n > max;
  return <span className="ll-mono rounded bg-gray-50 px-1 py-px text-[9px]" style={{ color: over ? "#DC2626" : "#16A34A" }}>{label} {n}/{max}</span>;
};
export const CharCount = ({ value, max }) => {
  const n = (value || "").length;
  return <span className="ll-mono text-[10px]" style={{ color: n > max ? NEG : n > max * 0.9 ? "#D97706" : "#9CA3AF" }}>{n}/{max}</span>;
};
export function ConnBadge({ on }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide"
      style={on ? { background: "#DCFCE7", color: "#166534" } : { background: "#F1F5F9", color: "#64748B" }}>
      {on ? "● Connected" : "○ Not connected"}
    </span>
  );
}
/* floating "back to top" — appears once the window has scrolled a bit;
   sits above the AI-agent FAB in the bottom-right corner */
export function GoTopButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 480);
    window.addEventListener("scroll", on, { passive: true });
    on();
    return () => window.removeEventListener("scroll", on);
  }, []);
  if (!show) return null;
  return (
    <button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} title="Back to top"
      className="no-print fixed bottom-24 right-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-lg transition-colors hover:text-gray-900">
      <ArrowUp size={17} />
    </button>
  );
}

export function OAuthButton({ label, onDone, accent, connected, onDisconnect }) {
  const [busy, setBusy] = useState(false);
  if (connected) return (
    <button onClick={() => { if (askDisconnect("this account")) onDisconnect(); }}
      className="rounded-lg border border-gray-200 px-3 py-1.5 text-[11.5px] font-medium text-gray-400 hover:border-red-200 hover:text-red-500">Disconnect</button>
  );
  return (
    <button disabled={busy}
      onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); onDone(); }, 900); /* PROD: window.open(oauthUrl) → callback stores tokens server-side */ }}
      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-60" style={{ background: accent }}>
      {busy ? <><RefreshCw size={12} className="animate-spin" /> Authorizing…</> : <>{label}</>}
    </button>
  );
}

