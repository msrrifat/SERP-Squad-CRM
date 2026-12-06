import React, { useMemo, useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  MapPin, Phone, Globe, Star, Search, Users, Eye, Settings, Plus, X,
  Building2, LayoutDashboard, Target, Palette, Link2, CheckCircle2,
  Printer, ArrowUpRight, ArrowDownRight, Minus, Navigation, Upload,
  MousePointerClick, BarChart3, Smartphone, Monitor, RefreshCw, Clock,
  Trash2, ChevronDown, ChevronRight, Folder, FolderOpen, Zap, KeyRound,
  LogIn, LogOut, ChevronUp, Copy, Settings2, Type, AlignLeft, Table2,
  PieChart as PieIcon, Activity, FileText as FileTextIcon, ArrowLeft, ClipboardPaste, Image as ImageIcon,
  Calendar, Sun, Moon, Shield, History, UserPlus, Wallet, Receipt, ListTodo, MessageSquare,
  Rocket, Share2, Lock, Send, ImagePlus, List, ListOrdered, Quote, Facebook, Instagram, Linkedin, Twitter, Youtube, Music2, Pin,
} from "lucide-react";
import { ACCENTS, askInput, BrandMark, DarkToggle, Delta, FONT_CSS, inputCls, Labeled, LogoUpload, NEG, POS, PosChange, ProjectMark, RankChip, Seg, SourceTag, tooltipStyle } from "../../ui/primitives.jsx";
import { LABELS, MONTH_DATES } from "../../lib/months.jsx";
import { hashStr, mulberry32 } from "../../lib/rng.js";
import { TASK_COLORS, recordState, taskState } from "../pm/board.jsx";
import { OPP_STYLE, genPageQueries, oppScore, oppLevel } from "../../lib/seo.js";
import { ReportGridMap, gridCenterOf, gridMetrics, setMapsKey, siteSnapshots } from "../performance/geogrid.jsx";
import { useLiveSiteData } from "../performance/googlelive.jsx";
import { AD_PLATFORMS, PfBadge, campaignDaily, sumMetrics } from "../ads/dashboard.jsx";
import { avgPosDaysAgo } from "../../data/gen.js";
import { cityLabel, cityKey, urlSlug } from "../../lib/geo.js";
import { fmt, fmtDay, fmtTs2, linkify, pctDelta, uid } from "../../lib/format.jsx";

export const chartShades = (c) => [c, c + "CC", c + "99", c + "66", c + "40", "#CBD5E1"];

export function parsePasted(raw) {
  return raw.replace(/\r/g, "").split("\n").filter((l) => l.trim().length).map((l) => l.split("\t"));
}

/* Report headings print black rather than in the project's brand colour: a
   report is a document about the client, not a piece of the client's branding,
   and a coloured heading on every page reads as decoration. Brand colour stays
   where it carries meaning — charts, chips, the cover rule. */
const TITLE_INK = "#000000";

/* REAL projects open the builder without demo data — live GA4/GSC (plus real
   tracking) is pulled and mapped into the same data shape first */
export function ReportBuilder(props) {
  const live = useLiveSiteData(props.project, !props.data);
  if (!props.data && !live) return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-white">
      <RefreshCw size={22} className="animate-spin text-gray-300" />
      <div className="text-[13px] font-medium text-gray-500">Pulling live data for this report…</div>
    </div>
  );
  /* the resolved dataset has to reach the multi-project blocks too — they read
     clientProjects, not the top-level data prop */
  const resolved = props.data || live;
  const clientProjects = (props.clientProjects || []).map((cp) =>
    (cp.project?.id === props.project?.id ? { ...cp, data: resolved } : cp));
  return <ReportBuilderInner {...props} data={resolved} clientProjects={clientProjects} />;
}

/* ---- one failing block must not take the report (or the app) down --------
   Report blocks render whatever the project happens to hold, and a single bad
   value used to throw during render — which in React unmounts the entire tree
   and leaves a white screen with no clue what happened. Each block is wrapped
   so a failure is contained, named, and the rest of the report still prints. */
class BlockBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { console.error("[report block] " + (this.props.kind || "block") + " failed to render:", err, info); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[11.5px] text-red-800">
        <b>This “{this.props.kind || "section"}” block couldn't render.</b> The rest of the report is unaffected — remove the
        block, or change its settings, and the report prints normally.
        <div className="ll-mono mt-1 text-[10.5px] opacity-80">{String(this.state.err?.message || this.state.err)}</div>
      </div>
    );
  }
}

function ReportBuilderInner({ project, data, tracking, clientProjects = [], records = [], template = "performance", agencyBrand, wlBrand, clientInfo, defaultCmp, initialRange = null, dark, setDark, onClose, aiSummary = null, initialBlocks = null, initialTitle = null, onSave = null, onSaveTemplate = null, placesKey = null }) {
  /* Geo-grid maps in a report use the Google basemap, like the tracker. The
     key used to be registered only by the tracker screen itself, so a report
     opened without visiting GBP Rank Tracking first drew OpenStreetMap tiles
     and looked like a different product. */
  if (placesKey) setMapsKey(placesKey);
  const today = new Date().toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  const [title, setTitle] = useState(initialTitle || (template === "work" ? `${project.name} — Work Report` : `${project.name} — SEO Performance Report`));
  const [accent, setAccent] = useState(project.accent);
  const [cmp, setCmp] = useState(defaultCmp || 3); // legacy per-block fallback (older saved reports)
  const [workSearch, setWorkSearch] = useState("");
  /* ---- Report Date Range (day-granular) ----
     The generators are monthly; each month's totals are distributed into
     DETERMINISTIC daily buckets (seeded per metric+month, weekday-weighted,
     rounding so the days sum EXACTLY to the month total). Every data puller
     sums the selected start–end dates and compares against the previous
     period of equal length. */
  const MS = 864e5;
  const isoD = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const todayD = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const som = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const RANGE_PRESETS = [
    ["last7", "Last 7 days", () => [new Date(todayD.getTime() - 6 * MS), todayD]],
    ["last30", "Last 30 days", () => [new Date(todayD.getTime() - 29 * MS), todayD]],
    ["thisMonth", "This month", () => [som(todayD), todayD]],
    ["lastMonth", "Last month", () => [new Date(todayD.getFullYear(), todayD.getMonth() - 1, 1), new Date(todayD.getFullYear(), todayD.getMonth(), 0)]],
    ["3mo", "Last 3 months", () => [new Date(todayD.getFullYear(), todayD.getMonth() - 2, 1), todayD]],
    ["6mo", "Last 6 months", () => [new Date(todayD.getFullYear(), todayD.getMonth() - 5, 1), todayD]],
    ["12mo", "Last 12 months", () => [new Date(todayD.getFullYear(), todayD.getMonth() - 11, 1), todayD]],
    ["ytd", "Year to date", () => [new Date(todayD.getFullYear(), 0, 1), todayD]],
    ["custom", "Custom dates", null],
  ];
  const earliestD = MONTH_DATES[0];
  const clampD = (d) => new Date(Math.min(Math.max(d.getTime(), earliestD.getTime()), todayD.getTime()));
  const [range, setRange] = useState(() => {
    if (initialRange?.start) return initialRange;
    if (initialRange && initialRange.a != null) { // legacy saved reports used month indices
      const a = Math.max(0, Math.min(12, initialRange.a)), b2 = Math.max(a, Math.min(12, initialRange.b));
      const endLegacy = b2 < 12 ? new Date(MONTH_DATES[b2 + 1].getTime() - MS) : todayD;
      return { preset: "custom", start: isoD(MONTH_DATES[a]), end: isoD(endLegacy) };
    }
    const [s2, e2] = RANGE_PRESETS.find(([k]) => k === "3mo")[2]();
    return { preset: "3mo", start: isoD(s2), end: isoD(e2) };
  });
  const startD = clampD(new Date(range.start + "T00:00:00"));
  const endD = clampD(new Date(range.end + "T00:00:00"));
  const lenDays = Math.max(1, Math.round((endD - startD) / MS) + 1);
  const prevEndD = new Date(startD.getTime() - MS);
  const prevStartD = new Date(startD.getTime() - lenDays * MS);
  const hasPrev = prevStartD.getTime() >= earliestD.getTime();

  /* deterministic daily buckets per metric, cached for the session */
  const dayCache = useRef({});
  const dailyOf = (M, ns, key, get) => {
    const ck = ns + "|" + key;
    if (!dayCache.current[ck]) {
      const out = [];
      for (let i = 0; i < 13; i++) {
        const total = get(M[i], i) || 0;
        const mStart = MONTH_DATES[i];
        const nDays = Math.round((new Date(mStart.getFullYear(), mStart.getMonth() + 1, 1) - mStart) / MS);
        const r = mulberry32(hashStr(ck + "|" + i));
        const ws = []; let wSum = 0;
        for (let d2 = 0; d2 < nDays; d2++) {
          const dow = new Date(mStart.getTime() + d2 * MS).getDay();
          const w = (0.8 + r() * 0.4) * (dow === 0 || dow === 6 ? 0.72 : 1.1);
          ws.push(w); wSum += w;
        }
        let cum = 0, prevRound = 0;
        for (let d2 = 0; d2 < nDays; d2++) {
          cum += ws[d2];
          const rounded = Math.round((total * cum) / wSum);
          out.push({ t: mStart.getTime() + d2 * MS, v: rounded - prevRound });
          prevRound = rounded;
        }
      }
      dayCache.current[ck] = out;
    }
    return dayCache.current[ck];
  };
  const sumDays = (M, ns, key, get, from, to) =>
    dailyOf(M, ns, key, get).reduce((n, d2) => (d2.t >= from.getTime() && d2.t <= to.getTime() ? n + d2.v : n), 0);
  const rSumD = (key, get) => sumDays(data.months, project.id, key, get, startD, endD);
  const rPrevD = (key, get) => (hasPrev ? sumDays(data.months, project.id, key, get, prevStartD, prevEndD) : null);
  /* deep day-window sum for the multi-metric profile sections */
  const sumWindow = (M, ns, from, to) => {
    const build = (node, pathArr) => {
      const out2 = {};
      Object.keys(node).forEach((k) => {
        const v = node[k];
        if (typeof v === "number") {
          const pth = [...pathArr, k];
          out2[k] = sumDays(M, ns, pth.join("."), (m) => pth.reduce((o, kk) => (o ? o[kk] : 0), m) || 0, from, to);
        } else if (v && typeof v === "object") out2[k] = build(v, [...pathArr, k]);
      });
      return out2;
    };
    return { ...build(M[12], []), label: "window" };
  };
  /* ---- LIVE Search Console for the EXACT selected window ----------------
     Real projects carry a zero mock series on purpose, so KPI blocks looked
     empty for every range. When Google is connected we fetch the selected
     window (and the comparison window) from Search Console and use those
     real numbers; when it isn't, a banner says so instead of showing zeros
     that look like a broken date picker. */
  const isReal = project.demoMode === false;
  const g = project.google || {};
  const gscReady = !!(g.connectionId && g.gscSite);
  const [gsc, setGsc] = useState(null);   // { cur:{...}, prev:{...} } | { error }
  const [gscBusy, setGscBusy] = useState(false);
  useEffect(() => {
    if (!isReal || !gscReady) { setGsc(null); return; }
    let alive = true;
    setGscBusy(true);
    const q = (s, e) => fetch("/api/google/gsc/query", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ connectionId: g.connectionId, siteUrl: g.gscSite, startDate: isoD(s), endDate: isoD(e) }),
    }).then((r) => r.json().then((d) => ({ ok: r.ok, d })));
    Promise.all([q(startD, endD), hasPrev ? q(prevStartD, prevEndD) : Promise.resolve({ ok: true, d: null })])
      .then(([a, b2]) => {
        if (!alive) return;
        if (!a.ok) { setGsc({ error: a.d?.detail || a.d?.error || "Search Console request failed" }); return; }
        setGsc({ cur: a.d.totals, prev: b2.ok && b2.d ? b2.d.totals : null, queries: a.d.queries || [], pages: a.d.pages || [], byDate: a.d.byDate || [],
          /* the server falls back to the readable property for the same domain
             when the saved one isn't readable — say so rather than silently
             reporting numbers from a different property name */
          siteUsed: a.d.siteUsed || null, siteRequested: a.d.siteRequested || null });
      })
      .catch((e) => { if (alive) setGsc({ error: String(e?.message || e) }); })
      .finally(() => { if (alive) setGscBusy(false); });
    return () => { alive = false; };
  }, [isReal, gscReady, g.connectionId, g.gscSite, range.start, range.end]); // eslint-disable-line
  /* ---- LIVE GA4 for the EXACT selected window ---------------------------
     channels, sources, events, landing pages and the user/conversion KPIs
     used to come from a fixed "latest month" bucket, so changing the report
     date range changed nothing on the GA4 charts. */
  const ga4Ready = !!(g.connectionId && g.ga4Property);
  const [ga4, setGa4] = useState(null);   // { totals, prevTotals, channels, sources, events, topPages } | { error }
  useEffect(() => {
    if (!isReal || !ga4Ready) { setGa4(null); return; }
    let alive = true;
    const q = (s2, e2) => fetch("/api/google/ga4/report", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ connectionId: g.connectionId, propertyId: g.ga4Property, startDate: isoD(s2), endDate: isoD(e2) }),
    }).then((r) => r.json().then((d) => ({ ok: r.ok, d })));
    Promise.all([q(startD, endD), hasPrev ? q(prevStartD, prevEndD) : Promise.resolve({ ok: true, d: null })])
      .then(([a, b2]) => {
        if (!alive) return;
        if (!a.ok || !a.d?.live) { setGa4({ error: a.d?.detail || a.d?.error || "Google Analytics request failed" }); return; }
        setGa4({ totals: a.d.totals || {}, prevTotals: b2.ok && b2.d?.live ? b2.d.totals : null, channels: a.d.channels || [], sources: a.d.sources || [], events: a.d.events || [], topPages: a.d.topPages || [] });
      })
      .catch((e) => { if (alive) setGa4({ error: String(e?.message || e) }); });
    return () => { alive = false; };
  }, [isReal, ga4Ready, g.connectionId, g.ga4Property, range.start, range.end]); // eslint-disable-line

  const fmtD2 = (d) => d.toLocaleDateString("en", { month: "short", day: "numeric" });
  const rangeLabel = `${fmtD2(startD)} – ${fmtD2(endD)}, ${endD.getFullYear()}`;
  const prevLabel = hasPrev ? `${fmtD2(prevStartD)} – ${fmtD2(prevEndD)}` : null;
  /* ---- Search Console QUERIES for the selected window --------------------
     The query table used to read `data.topQueries`, which the live loader
     fills from one fixed 480-day pull — so the table showed the same sixteen
     months whatever date range the report was set to. The window fetch above
     already brings every query for the exact dates; the table reads that.
     Demo projects scale their sample by the same daily series the KPI cards
     use, so the table moves with the range there too. */
  const gscQueryBase = useMemo(() => {
    /* while a new window loads, the rows on hand belong to the OLD dates */
    if (isReal && gscBusy) return [];
    if (isReal) return (gsc?.queries || []).map((q) => ({ ...q, ctr: q.ctr ?? (q.impressions ? q.clicks / q.impressions : 0) }));
    const m12 = data.months?.[12]?.gsc || {};
    const kC = m12.clicks ? rSumD("gscClicks", (m) => m.gsc.clicks) / m12.clicks : 0;
    const kI = m12.impressions ? rSumD("gscImpressions", (m) => m.gsc?.impressions || 0) / m12.impressions : 0;
    return (data.topQueries || []).map((q) => {
      const clicks = Math.round(q.clicks * kC), impressions = Math.max(clicks, Math.round(q.impressions * kI));
      return { query: q.query, clicks, impressions, position: q.position, ctr: impressions ? clicks / impressions : 0 };
    }).filter((q) => q.impressions > 0);
  }, [isReal, gsc, gscBusy, data, range.start, range.end]); // eslint-disable-line
  /* the rows one GSC query table shows: its filters, its order, its row limit.
     Cached per setting, because pagination asks for the count many times. */
  const GSC_ALL_CAP = 1000;   // "all" on a busy site is thousands of rows — a report nobody prints
  const gscRowCache = useMemo(() => new Map(), [gscQueryBase]);
  const gscRowsFor = (b) => {
    const ck = [b.limit || "all", b.qClicks || "any", b.qPos || "any", b.qSort || "clicks", b.qHide || ""].join("|");
    if (gscRowCache.has(ck)) return gscRowCache.get(ck);
    const hide = String(b.qHide || "").toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);
    const minC = b.qClicks || "any", pos = b.qPos || "any";
    let rows = gscQueryBase.filter((q) => {
      if (minC === "0" ? q.clicks > 0 : minC !== "any" && q.clicks < +minC) return false;
      const p2 = Math.round(q.position);   // the position the table prints
      if (pos === "11-20" ? !(p2 >= 11 && p2 <= 20) : pos === "21+" ? !(p2 > 20) : pos !== "any" && !(p2 <= +pos)) return false;
      if (hide.length) { const ql = String(q.query).toLowerCase(); if (hide.some((w) => ql.includes(w))) return false; }
      return true;
    });
    const by = b.qSort || "clicks";
    rows = [...rows].sort((x, y) => by === "position" ? (x.position - y.position) || (y.impressions - x.impressions)
      : by === "impressions" ? (y.impressions - x.impressions) || (y.clicks - x.clicks)
      : by === "ctr" ? (y.ctr - x.ctr) || (y.clicks - x.clicks)
      : (y.clicks - x.clicks) || (y.impressions - x.impressions));
    const matched = rows.length;
    const lim = b.limit && b.limit !== "all" ? +b.limit : GSC_ALL_CAP;
    const out = { rows: rows.slice(0, lim), matched, all: gscQueryBase.length };
    gscRowCache.set(ck, out);
    return out;
  };
  /* rank metrics are daily already — evaluate at the window ends */
  const daysAgoOf = (d) => Math.max(0, Math.round((todayD - d) / MS));
  /* Position of a keyword on a given day. Real projects hold a DATED scan
     log; indexing the position array by "days ago" only works for the demo
     generator's daily series — on a real project that array is one entry
     per scan, so the KPI cards disagreed with the ranking table. */
  const posAtD = (t, d) => {
    if (Array.isArray(t.scans) && t.scans.length) {
      const end = d.getTime() + MS - 1;
      let p = null;
      for (const sc of t.scans) if (+sc.t <= end && sc.p != null) p = sc.p;
      return p;                                   // null = not scanned yet on that day
    }
    return t.positions?.length ? t.positions[Math.max(0, t.positions.length - 1 - daysAgoOf(d))] : null;
  };
  const tierAtD = (n, d) => tracking.filter((t) => { const p = posAtD(t, d); return p != null && p <= n; }).length;
  const rankAvgAt = (d) => {
    if (tracking.some((t) => Array.isArray(t.scans) && t.scans.length)) {
      const ps = tracking.map((t) => posAtD(t, d)).filter((p) => p != null && p <= 100);
      return ps.length ? +(ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(1) : null;
    }
    const v = avgPosDaysAgo(tracking, daysAgoOf(d)); return v == null ? null : +v.toFixed(1);
  };
  /* change over the last N days of the window (positive = improved) */
  const changeOver = (t, days) => {
    if (!(Array.isArray(t.scans) && t.scans.length)) return t.stats?.d30 ?? null;
    const cur = posAtD(t, endD), before = posAtD(t, new Date(endD.getTime() - days * MS));
    if (cur == null || before == null) return null;
    const norm = (p) => (p > 100 ? 101 : p);
    return norm(before) - norm(cur);
  };
  /* month indices covering the window (section trend charts stay monthly) */
  const monthIdxOf = (d) => { let i = 0; for (let j = 0; j < 13; j++) if (MONTH_DATES[j].getTime() <= d.getTime()) i = j; return i; };
  const RA = monthIdxOf(startD), RB = monthIdxOf(endD);
  const RLEN = RB - RA + 1;
  const [showBrand, setShowBrand] = useState(true);
  const [brandPanel, setBrandPanel] = useState(false);
  const [saved, setSaved] = useState(null); // "report" | "template" toast
  const [brandMode, setBrandMode] = useState(wlBrand ? "wl" : "agency"); // "agency" | "wl" | "custom"
  const [customBrand, setCustomBrand] = useState({ name: "", logo: null });
  const [preparedFor, setPreparedFor] = useState(project.name);   /* project, not client */
  const [showCover, setShowCover] = useState(true);
  /* "Prepared for" is always the PROJECT's identity (its name, address,
     website and logo) — never the parent client's company record, because a
     client can own several projects with different addresses and sites */
  const projAddress = project.opt?.gbp?.address || project.address || project.opt?.brandVoice?.biz?.address || "";
  const [coverBusiness, setCoverBusiness] = useState(project.name);
  const [coverAddress, setCoverAddress] = useState(projAddress);
  const [coverSite, setCoverSite] = useState(project.website || "");
  /* The cover's reporting period describes the SELECTED range, so it follows
     the date picker instead of being frozen at whatever it was when the report
     was first opened. A range covering exactly one calendar month reads as
     "July 2026"; anything else spells out both ends. Typing over it marks it as
     yours and the automatic updates stop. */
  const periodFromRange = () => {
    const startsMonth = startD.getDate() === 1;
    const endsMonth = endD.getDate() === new Date(endD.getFullYear(), endD.getMonth() + 1, 0).getDate();
    const sameMonth = startD.getFullYear() === endD.getFullYear() && startD.getMonth() === endD.getMonth();
    if (sameMonth && startsMonth && endsMonth) return endD.toLocaleDateString("en", { month: "long", year: "numeric" });
    const d = (x) => x.toLocaleDateString("en", { day: "numeric", month: "short" });
    const sameYear = startD.getFullYear() === endD.getFullYear();
    return sameYear
      ? `${d(startD)} – ${d(endD)}, ${endD.getFullYear()}`
      : `${d(startD)}, ${startD.getFullYear()} – ${d(endD)}, ${endD.getFullYear()}`;
  };
  const [coverDuration, setCoverDuration] = useState(periodFromRange);
  const [coverDurationEdited, setCoverDurationEdited] = useState(false);
  useEffect(() => {
    if (!coverDurationEdited) setCoverDuration(periodFromRange());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.start, range.end, coverDurationEdited]);
  const [coverBadge, setCoverBadge] = useState(template === "work" ? "Work Report" : "SEO Report");
  const [coverLogo, setCoverLogo] = useState(null); // overrides the project icon on the cover
  const brand = brandMode === "wl" && wlBrand ? wlBrand
    : brandMode === "custom" ? { name: customBrand.name || "Your brand", logo: customBrand.logo, accent }
    : agencyBrand;

  /* ---- data registries (each maps onto live project data) ---- */
  const TREND = {
    gbpViews: { label: "GBP profile views", get: (m) => m.gbp.views, show: project.integrations.gbp },
    gbpCalls: { label: "GBP phone calls", get: (m) => m.gbp.calls, show: project.integrations.gbp },
    gbpDirections: { label: "GBP direction requests", get: (m) => m.gbp.directions, show: project.integrations.gbp },
    gaUsers: { label: "GA4 website users", get: (m) => m.ga.users, show: project.integrations.ga },
    gaSessions: { label: "GA4 sessions", get: (m) => m.ga.sessions, show: project.integrations.ga },
    gaConversions: { label: "GA4 conversions", get: (m) => m.ga.conversions, show: project.integrations.ga },
    gscClicks: { label: "GSC search clicks", get: (m) => m.gsc.clicks, show: project.integrations.gsc },
    gscImpressions: { label: "GSC impressions", get: (m) => m.gsc.impressions, show: project.integrations.gsc },
    bingImpressions: { label: "Bing Places impressions", get: (m) => m.bing?.impressions || 0, show: project.integrations.bing },
    bingClicks: { label: "Bing Places clicks", get: (m) => m.bing?.clicks || 0, show: project.integrations.bing },
    bingCalls: { label: "Bing Places calls", get: (m) => m.bing?.calls || 0, show: project.integrations.bing },
    appleViews: { label: "Apple Maps place card views", get: (m) => m.apple?.views || 0, show: project.integrations.apple },
    appleCalls: { label: "Apple Maps call taps", get: (m) => m.apple?.calls || 0, show: project.integrations.apple },
    allProfileViews: {
      label: "All business profiles — combined views",
      get: (m) => (project.integrations.gbp ? m.gbp.views : 0) + (project.integrations.bing ? m.bing?.impressions || 0 : 0) + (project.integrations.apple ? m.apple?.views || 0 : 0),
      show: project.integrations.gbp || project.integrations.bing || project.integrations.apple,
    },
    avgRank: { label: "Avg. ranking position", get: (_, i) => { const v = avgPosDaysAgo(tracking, (12 - i) * 30); return v == null ? null : +v.toFixed(1); }, invert: true, show: tracking.length > 0 },
  };
  const BREAKDOWN = {
    /* live: the selected window; demo: sum the window's months of the series */
    channels: { label: "GA4 traffic channels", items: ga4?.channels || data.channels, show: project.integrations.ga },
    sources: { label: "GA4 traffic sources", items: ga4?.sources ? ga4.sources.map((x) => ({ name: x.name, value: x.value })) : data.sources.map((x) => ({ name: x.name, value: x.series.slice(RA, RB + 1).reduce((a, b) => a + b, 0) })), show: project.integrations.ga },
    platformDevice: {
      label: "GBP views by platform & device", show: project.integrations.gbp,
      items: [
        { name: "Search · Mobile", value: data.months[12].gbp.searchMobile },
        { name: "Search · Desktop", value: data.months[12].gbp.searchDesktop },
        { name: "Maps · Mobile", value: data.months[12].gbp.mapsMobile },
        { name: "Maps · Desktop", value: data.months[12].gbp.mapsDesktop },
      ],
    },
    profilesSplit: {
      label: "Views by business profile (Google · Bing · Apple)",
      show: (project.integrations.gbp ? 1 : 0) + (project.integrations.bing ? 1 : 0) + (project.integrations.apple ? 1 : 0) >= 2,
      items: [
        project.integrations.gbp && { name: "Google Business Profile", value: data.months[12].gbp.views },
        project.integrations.bing && { name: "Bing Places", value: data.months[12].bing?.impressions || 0 },
        project.integrations.apple && { name: "Apple Maps", value: data.months[12].apple?.views || 0 },
      ].filter(Boolean),
    },
    bingActions: {
      label: "Bing Places customer actions", show: project.integrations.bing,
      items: [
        { name: "Clicks", value: data.months[12].bing?.clicks || 0 },
        { name: "Calls", value: data.months[12].bing?.calls || 0 },
        { name: "Directions", value: data.months[12].bing?.directions || 0 },
      ],
    },
    appleTaps: {
      label: "Apple Maps taps breakdown", show: project.integrations.apple,
      items: [
        { name: "Call taps", value: data.months[12].apple?.calls || 0 },
        { name: "Direction taps", value: data.months[12].apple?.directions || 0 },
        { name: "Website taps", value: data.months[12].apple?.websiteTaps || 0 },
      ],
    },
    rankDist: {
      label: "Ranking distribution", show: tracking.length > 0,
      items: [
        { name: "Top 3", value: tracking.filter((t) => t.stats.cur <= 3).length },
        { name: "4–10", value: tracking.filter((t) => t.stats.cur > 3 && t.stats.cur <= 10).length },
        { name: "11–20", value: tracking.filter((t) => t.stats.cur > 10 && t.stats.cur <= 20).length },
        { name: "21+", value: tracking.filter((t) => t.stats.cur > 20).length },
      ],
    },
  };
  const KPIS = (() => {
    const add = (key, label, src, get, show) => ({ label, src, val: () => rSumD(key, get), prev: () => rPrevD(key, get), show });
    return {
      gbpViews: add("gbpViews", "Profile views", "GBP", (m) => m.gbp.views, project.integrations.gbp),
      gbpCalls: add("gbpCalls", "Phone calls", "GBP", (m) => m.gbp.calls, project.integrations.gbp),
      gbpDirections: add("gbpDirections", "Directions", "GBP", (m) => m.gbp.directions, project.integrations.gbp),
      allProfileViews: add("allProfileViews", "Profile views (all profiles)", "ALL",
        (m) => (project.integrations.gbp ? m.gbp.views : 0) + (project.integrations.bing ? m.bing?.impressions || 0 : 0) + (project.integrations.apple ? m.apple?.views || 0 : 0),
        (project.integrations.bing || project.integrations.apple) && project.integrations.gbp),
      bingImpressions: add("bingImpressions", "Impressions", "BING", (m) => m.bing?.impressions || 0, project.integrations.bing),
      bingClicks: add("bingClicks", "Clicks", "BING", (m) => m.bing?.clicks || 0, project.integrations.bing),
      bingCalls: add("bingCalls", "Calls", "BING", (m) => m.bing?.calls || 0, project.integrations.bing),
      bingDirections: add("bingDirections", "Directions", "BING", (m) => m.bing?.directions || 0, project.integrations.bing),
      appleViews: add("appleViews", "Place card views", "APPLE", (m) => m.apple?.views || 0, project.integrations.apple),
      appleCalls: add("appleCalls", "Call taps", "APPLE", (m) => m.apple?.calls || 0, project.integrations.apple),
      appleDirections: add("appleDirections", "Direction taps", "APPLE", (m) => m.apple?.directions || 0, project.integrations.apple),
      appleWebsiteTaps: add("appleWebsiteTaps", "Website taps", "APPLE", (m) => m.apple?.websiteTaps || 0, project.integrations.apple),
      gaUsers: ga4?.totals
        ? { label: "Website users", src: "GA4", val: () => ga4.totals.users || 0, prev: () => ga4.prevTotals?.users ?? null, show: true, live: true }
        : add("gaUsers", "Website users", "GA4", (m) => m.ga.users, project.integrations.ga),
      gaConversions: ga4?.totals
        ? { label: "Conversions", src: "GA4", val: () => ga4.totals.conversions || 0, prev: () => ga4.prevTotals?.conversions ?? null, show: true, live: true }
        : add("gaConversions", "Conversions", "GA4", (m) => m.ga.conversions, project.integrations.ga),
      /* GSC KPIs read the LIVE window when Google is connected (real projects),
         so the numbers always match the selected date range exactly */
      gscClicks: gsc?.cur
        ? { label: "Search clicks", src: "GSC", val: () => gsc.cur.clicks, prev: () => gsc.prev?.clicks ?? null, show: true, live: true }
        : add("gscClicks", "Search clicks", "GSC", (m) => m.gsc.clicks, project.integrations.gsc),
      gscImpressions: gsc?.cur
        ? { label: "Search impressions", src: "GSC", val: () => gsc.cur.impressions, prev: () => gsc.prev?.impressions ?? null, show: true, live: true }
        : add("gscImpressions", "Search impressions", "GSC", (m) => m.gsc?.impressions || 0, project.integrations.gsc),
      gscCtr: gsc?.cur
        ? { label: "Search CTR", src: "GSC", val: () => +(gsc.cur.ctr * 100).toFixed(2), prev: () => (gsc.prev ? +(gsc.prev.ctr * 100).toFixed(2) : null), suffix: "%", show: true, live: true }
        : { label: "Search CTR", src: "GSC", val: () => 0, prev: () => null, suffix: "%", show: false },
      gscPosition: gsc?.cur
        ? { label: "Avg. search position", src: "GSC", val: () => +gsc.cur.position.toFixed(1), prev: () => (gsc.prev ? +gsc.prev.position.toFixed(1) : null), invert: true, isRank: true, show: true, live: true }
        : { label: "Avg. search position", src: "GSC", val: () => 0, prev: () => null, show: false },
      avgRank: { label: "Avg. position", src: "Ranks", val: () => rankAvgAt(endD), prev: () => (hasPrev ? rankAvgAt(prevEndD) : null), invert: true, isRank: true, show: tracking.length > 0 },
      top3: { label: "Keywords in top 3", src: "Ranks", val: () => tierAtD(3, endD), prev: () => (hasPrev ? tierAtD(3, prevEndD) : null), count: true, show: tracking.length > 0 },
      top10: { label: "Keywords in top 10", src: "Ranks", val: () => tierAtD(10, endD), prev: () => (hasPrev ? tierAtD(10, prevEndD) : null), count: true, show: tracking.length > 0 },
      top20: { label: "Keywords in top 20", src: "Ranks", val: () => tierAtD(20, endD), prev: () => (hasPrev ? tierAtD(20, prevEndD) : null), count: true, show: tracking.length > 0 },
    };
  })();
  const TABLE_KINDS = {
    rank: { label: "Keyword rankings", show: tracking.length > 0 },
    gscQueries: { label: "GSC top queries", show: project.integrations.gsc },
    gbpTerms: { label: "GBP searches by keywords", show: project.integrations.gbp },
    events: { label: "GA4 event counts", show: project.integrations.ga },
    topPages: { label: "GA4 top landing pages", show: project.integrations.ga },
    opportunities: { label: "Keyword opportunities (striking distance)", show: project.integrations.gsc },
    citations: { label: "Business listing citations", show: !!project.opt?.branding?.listingScan },
  };

  /* ---- default report layout (fully editable from there) ---- */
  const [blocks, setBlocks] = useState(() => {
    const summaryText = () => aiSummary || `This report covers ${project.website} and compares the latest month against ${defaultCmp || 3} month(s) ago. Highlights: visibility, customer actions and local rankings all trend upward.`;
    if (initialBlocks) return initialBlocks.map((b) => {
      /* the default summary names the site it was written for — a template
         or a saved report reopened on another project keeps the OTHER site's
         name unless it is rewritten for this one */
      const stock = b.type === "paragraph" && (b.auto === "summary" || /^This report covers \S+ and compares the latest month against \d+ month\(s\) ago\./.test(String(b.text || "")));
      return { ...b, id: uid(), ...(stock ? { text: summaryText(), auto: "summary" } : {}) };
    });
    if (template === "work") {
      const b = [
        { id: uid(), type: "heading", text: "Work summary", level: 2 },
        { id: uid(), type: "paragraph", text: aiSummary || `All work completed and in progress for ${project.name}: records, checklists and individual tasks with status, due dates and assignees.` },
      ];
      if (records.length) records.forEach((r) => b.push({ id: uid(), type: "work", recordId: r.id, excludedChecklists: [], excludedTasks: [] }));
      else b.push({ id: uid(), type: "paragraph", text: "No project records yet — create records in Project Management to include them here." });
      return b;
    }
    const b = [
      { id: uid(), type: "heading", text: "Executive summary", level: 2 },
      { id: uid(), type: "paragraph", auto: "summary", text: summaryText() },
      { id: uid(), type: "kpis", metrics: ["allProfileViews", "gbpViews", "bingImpressions", "appleViews", "gaUsers", "gscClicks", "avgRank", "top3", "top10", "top20"].filter((k) => KPIS[k].show) },
    ];
    if (TREND.gbpViews.show) b.push({ id: uid(), type: "heading", text: "Visibility trend", level: 2 }, { id: uid(), type: "chart", mode: "trend", source: "gbpViews", chartType: "area", months: 13 });
    if (BREAKDOWN.sources.show) b.push({ id: uid(), type: "heading", text: "Where traffic comes from", level: 2 }, { id: uid(), type: "chart", mode: "breakdown", source: "sources", chartType: "pie" });
    if (TABLE_KINDS.rank.show) b.push({ id: uid(), type: "heading", text: "Local keyword rankings", level: 2 }, { id: uid(), type: "table", kind: "rank", limit: "10" });
    if ((project.ads?.campaigns || []).some((c) => c.status !== "draft"))
      b.push({ id: uid(), type: "heading", text: "Paid marketing performance", level: 2 }, { id: uid(), type: "adsReport", projectId: project.id, platform: "all", limit: "10" });
    return b;
  });
  const [openId, setOpenId] = useState(null);
  /* ---- KEYWORD OPPORTUNITIES from real Search Console -------------------
     This table used to run the demo generator on every project, so a real
     client report listed made-up queries with made-up impressions. A real
     project now reads the (page, query) pairs Search Console reports for the
     report's own dates, and only when the report holds this table — the pull
     is every pair on the site, too heavy to make for reports that never show
     it. Only pairs in positions 4 to 25 are kept. */
  const wantsOpps = blocks.some((b) => b.type === "table" && b.kind === "opportunities");
  const pairsKey = isReal && gscReady && wantsOpps ? [g.connectionId, g.gscSite, range.start, range.end].join("|") : "";
  const [gscPairs, setGscPairs] = useState(null);   // { key, rows } | { key, error }
  useEffect(() => {
    if (!pairsKey) return;
    let alive = true;
    /* levels are judged on a 28-day rate, the window the Optimization Studio
       uses — otherwise a one-week report calls everything Low and a yearly
       one calls everything High */
    const per28 = 28 / lenDays;
    fetch("/api/google/gsc/query", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ connectionId: g.connectionId, siteUrl: g.gscSite, startDate: isoD(startD), endDate: isoD(endD), byPage: true }),
    }).then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!alive) return;
        if (!ok || !d?.live) { setGscPairs({ key: pairsKey, error: d?.detail || d?.error || "Search Console request failed" }); return; }
        const rows = (d.rows || [])
          .filter((r) => r.position > 3 && r.position <= 25)
          .map((r) => ({ url: r.page, query: r.query, position: r.position, impressions: r.impressions || 0, clicks: r.clicks || 0,
            score: oppScore((r.impressions || 0) * per28, r.position) }))
          .sort((x, y) => (y.score - x.score) || (y.impressions - x.impressions));
        setGscPairs({ key: pairsKey, rows });
      })
      .catch((e) => { if (alive) setGscPairs({ key: pairsKey, error: String(e?.message || e) }); });
    return () => { alive = false; };
  }, [pairsKey]); // eslint-disable-line
  const pairsBusy = !!pairsKey && gscPairs?.key !== pairsKey;
  const oppBase = useMemo(() => {
    if (isReal) return pairsKey && gscPairs?.key === pairsKey ? gscPairs.rows || [] : [];
    /* demo projects keep the generated sample */
    const kws = [...new Set((project.tracking || []).map((t) => t.keyword))];
    const pgs = project.opt?.website?.pages?.length
      ? project.opt.website.pages.map((pg) => pg.origUrl || pg.url)
      : (data.topPages || []).map((tp) => tp.page);
    return pgs.flatMap((url) => genPageQueries(project.id, url, kws, project.name).queries
      .filter((q) => q.position > 3 && q.position <= 25).map((q) => ({ url, ...q })))
      .sort((x, y) => y.score - x.score);
  }, [isReal, pairsKey, gscPairs, project, data]); // eslint-disable-line
  const OPP_ALL_CAP = 1000;
  const oppRowsFor = (b) => ({ rows: oppBase.slice(0, b.limit && b.limit !== "all" ? +b.limit : OPP_ALL_CAP), matched: oppBase.length });
  const [geoModal, setGeoModal] = useState(null); // { projectIds } — picking geo-grid report + keywords
  const [pickedProjIds, setPickedProjIds] = useState(() => new Set(clientProjects.map((cp) => cp.project.id)));
  const projOf = (id) => clientProjects.find((cp) => cp.project.id === id) || clientProjects.find((cp) => cp.project.id === project.id) || { project, data, tracking };

  const patch = (id, p) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const remove = (id) => setBlocks((bs) => bs.filter((b) => b.id !== id));
  const duplicate = (id) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.id === id);
    if (i < 0) return bs;   // unknown id: never splice a hollow block into the report
    return [...bs.slice(0, i + 1), { ...bs[i], id: uid() }, ...bs.slice(i + 1)];
  });
  const move = (id, dir) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.id === id);
    if (i < 0) return bs;
    const j = i + dir;
    if (j < 0 || j >= bs.length) return bs;
    const n = [...bs]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const [flashId, setFlashId] = useState(null);
  const revealBlock = (id) => {
    setFlashId(id);
    // wait for render + pagination, then bring the new section into view
    setTimeout(() => { blockRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" }); }, 180);
    setTimeout(() => setFlashId((f) => (f === id ? null : f)), 2200);
  };
  const add = (block) => { const b = { id: uid(), ...block }; setBlocks((bs) => [...bs, b]); setOpenId(b.id); revealBlock(b.id); };
  const addMany = (arr) => {
    const withIds = arr.map((x) => ({ id: uid(), ...x }));
    setBlocks((bs) => [...bs, ...withIds]);
    if (withIds.length) revealBlock(withIds[0].id);
  };

  /* ---- A4 pagination: measure every block, lay blocks out into real A4 pages.
     Each page carries the brand header + page number, so the editor is a true
     preview of the PDF and printing emits pages one-to-one. A block with
     pageBreak=true always starts a new page ("move to next page" toolbar btn). */
  /* 210mm at CSS 96dpi = 793.7px — the editor page and the printed page share
     the exact same pixel width, so print reflows NOTHING: identical wraps,
     identical chart widths, identical pagination. */
  const PAGE_W = 794;
  const PAGE_H = 1123;                                  // 297mm
  /* Fallbacks only. The real frame is MEASURED after the first render — these
     constants were wrong (the header is ~99px, not 74; the footer ~20, not 40),
     and every millimetre of error becomes overflow at the bottom of a page,
     which the printer turns into an extra, near-empty sheet. */
  const HEADER_H = 99, FOOTER_H = 24, PAD_V = 24;
  const usableRef = useRef(PAGE_H - HEADER_H - FOOTER_H - PAD_V);
  const titleHRef = useRef(90);
  const [frameTick, setFrameTick] = useState(0);
  const USABLE = usableRef.current;
  const blockRefs = useRef({});
  const [measureTick, setMeasureTick] = useState(0);
  const roRef = useRef(null);
  if (!roRef.current && typeof ResizeObserver !== "undefined") {
    let t = null;
    roRef.current = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => setMeasureTick((x) => x + 1), 120); });
  }
  /* ResizeObserver alone is not enough to drive pagination: it only reports
     CHANGES, and a browser that is not actively rendering (a background tab —
     which is exactly where a "download PDF" click can leave the page) may not
     deliver it at all. Then every block keeps its 90px placeholder height, the
     paginator packs far too much onto each sheet, and the print overflows into
     blank pages. This pass measures after every commit and re-runs the layout
     whenever a real height differs from what the paginator used. */
  const heightsRef = useRef({});
  const passRef = useRef(0);
  /* a changed report is a different layout problem: start the correction from
     scratch rather than carrying another layout's trims into it */
  useEffect(() => { passRef.current = 0; rowTrimRef.current = {}; }, [blocks]);
  useLayoutEffect(() => {
    /* the page frame: header + footer + body padding, straight from the DOM */
    const page = document.querySelector(".rb-a4page");
    if (page) {
      const head = page.querySelector(".rb-phead");
      const body = page.querySelector(".rb-pbody");
      const foot = page.querySelector(".rb-pfoot");
      const title = page.querySelector(".rb-ptitle");
      if (body) {
        const cs = getComputedStyle(body);
        const padV = parseFloat(cs.paddingTop || 0) + parseFloat(cs.paddingBottom || 0);
        /* 6px of slack absorbs sub-pixel rounding, which at print DPI is the
           difference between "fits" and "one more sheet" */
        const next = Math.round(PAGE_H - (head?.offsetHeight || 0) - (foot?.offsetHeight || 0) - padV - 6);
        if (next > 200 && Math.abs(next - usableRef.current) > 1) { usableRef.current = next; setFrameTick((x) => x + 1); }
      }
      if (title && Math.abs((title.offsetHeight + 16) - titleHRef.current) > 1) {
        titleHRef.current = title.offsetHeight + 16; setFrameTick((x) => x + 1);
      }
    }
    let changed = false;
    Object.entries(blockRefs.current).forEach(([id, el]) => {
      if (!el) return;
      const h = el.offsetHeight;
      if (Math.abs((heightsRef.current[id] ?? -1) - h) > 1) { heightsRef.current[id] = h; changed = true; }
    });
    /* only two passes are ever needed now: placeholder heights, then measured
       ones. Splittable blocks take their geometry from the hidden sample, so
       nothing here can start a chase. */
    if (changed && passRef.current < 2) { passRef.current += 1; setMeasureTick((x) => x + 1); }
  });
  /* ONE ref callback per block, kept for as long as the block is on a page.
     A fresh function on every render made React detach and re-attach every
     block each time, and a ResizeObserver reports once for every element it
     starts observing — so each render scheduled the next one, about eight
     times a second for as long as the builder was open. Harmless on a short
     report, a real drag once a table holds a hundred rows. The callbacks are
     never dropped while the builder is open: dropping one on detach hands the
     block a new function on the next render, which is the same loop again. */
  const refCbs = useRef({});
  const attachBlockRef = (id) => (refCbs.current[id] ||= (el) => {
    const prev = blockRefs.current[id];
    if (prev && prev !== el && roRef.current) roRef.current.unobserve(prev);
    blockRefs.current[id] = el;
    if (el && roRef.current) roRef.current.observe(el);
  });
  /* Blocks that are ROWS of data can be divided across pages; everything else
     (a chart, a KPI strip, an image) has to travel whole. A table taller than
     one page used to be placed anyway and simply overflowed its A4 box, which
     is what produced blank sheets around long tables in the PDF: the browser
     tried to keep the oversized block intact, pushed it to a fresh sheet, and
     left the rest of the previous one empty. */
  /* every block whose body is a LIST of rows can be divided across pages.
     Anything else (a chart, a KPI strip, a map) has to travel whole. */
  /* The finished tasks a work block renders, flattened so pagination can
     divide them; regrouped under their checklist when drawn.

     Declared HERE, above totalRowsOf, deliberately: totalRowsOf runs during
     render, and a `const` defined further down the component is still in its
     temporal dead zone at that moment. Reading it threw "Cannot access ...
     before initialization", which took the whole builder to a blank screen for
     any report containing a work section. */
  const workRowsOf = (b) => {
    const rec = records.find((r) => r.id === b.recordId);
    if (!rec) return [];
    const exCl = new Set(b.excludedChecklists || []);
    const exT = new Set(b.excludedTasks || []);
    return rec.checklists.filter((c) => !exCl.has(c.id))
      .flatMap((c) => c.tasks.filter((t) => !exT.has(t.id) && t.completedAt).map((t) => ({ cl: c, t })));
  };
  /* ---- keyword-ranking rows for a block -------------------------------
     A project tracks the same keyword in several locations (cities); the
     report can show one location, several, or all of them together.
     `b.cities` is the list of chosen cityKeys (empty = every location); a
     report saved before several could be chosen holds one key, or "all", in
     `b.city`. "Top N" means the keywords that currently RANK inside
     the top N positions — not the first N rows — so "Top 100" lists every
     keyword on page 1-10 and nothing that is unranked. */
  const RANK_TIERS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const rankLocsOf = (tr) => {
    const seen = new Map();
    (tr || []).forEach((t) => { if (t.city && typeof t.city === "object") { const k = cityKey(t.city); if (!seen.has(k)) seen.set(k, cityLabel(t.city)); } });
    return [...seen].map(([key, label]) => ({ key, label }));
  };
  /* the chosen locations that this project still tracks ([] = all of them) */
  const rankCityKeys = (b, locs) => {
    const raw = Array.isArray(b.cities) ? b.cities : (b.city && b.city !== "all" ? [b.city] : []);
    return locs.filter((l) => raw.includes(l.key)).map((l) => l.key);
  };
  const rankRowsFor = (tr, b) => {
    const all = tr || [];
    const locs = rankLocsOf(all);
    const chosen = new Set(rankCityKeys(b, locs));
    const pool = chosen.size ? all.filter((t) => t.city && typeof t.city === "object" && chosen.has(cityKey(t.city))) : all;
    /* best CURRENT position first — a ranking report opens with what is
       winning; keywords with no position yet sink to the bottom */
    const sorted = [...pool].sort((x, y) => {
      const px = x.stats?.cur, py = y.stats?.cur;
      const vx = px == null || px > 100 ? 1e6 : px, vy = py == null || py > 100 ? 1e6 : py;
      return vx - vy || (x.keyword || "").localeCompare(y.keyword || "") || cityLabel(x.city).localeCompare(cityLabel(y.city));
    });
    const top = b.limit && b.limit !== "all" ? +b.limit : null;
    const rows = top ? sorted.filter((t) => t.stats?.cur != null && t.stats.cur <= top) : sorted;
    const labels = locs.filter((l) => chosen.has(l.key)).map((l) => l.label);
    /* the same keyword is tracked in each location, so a table that covers
       more than one says which location every row belongs to — unless the
       City column was switched off by hand */
    const multi = (chosen.size || locs.length) > 1;
    /* a long choice is named by its first few cities and a count */
    const named = labels.length <= 4 ? labels.join(" · ") : `${labels.slice(0, 3).join(" · ")} and ${labels.length - 3} more`;
    return {
      rows, pool, top, multi, showCity: b.showCity ?? multi,
      locLabel: named,                                                                   // heading line
      locText: labels.length > 1 ? `${labels.length} locations (${named})` : named,      // inside a sentence
    };
  };
  const rankFootnote = (r) => {
    const where = r.locText ? ` in ${r.locText}` : "";
    if (r.top) return `${r.rows.length} of ${r.pool.length} tracked keywords${where} rank in the top ${r.top}, best current position first.`;
    return r.locLabel ? `All ${r.pool.length} tracked keywords${where}, best current position first.` : "";
  };
  /* Fixed column widths for the ranking tables. With the browser's automatic
     table layout the columns come out a few pixels different depending on
     WHICH rows are in the table, so a cell that wraps in the hidden measuring
     copy fits on one line on the page (or the reverse), and every row's
     height is mis-predicted by a text line. Fixed widths make the measuring
     copy and every printed part wrap identically. */
  const rankColsOf = (b, showCity) => {
    const cols = [["keyword", 30], ...(showCity ? [["city", 21]] : []), ["start", 9], ["current", 9],
      ...(b.showMap !== false ? [["map", 8]] : []), ...(b.showAi !== false ? [["ai", 9]] : []), ["d30", 7], ["life", 8], ["url", 16]];
    const sum = cols.reduce((a, c) => a + c[1], 0);
    return cols.map(([k, w]) => [k, (w / sum * 100).toFixed(2) + "%"]);
  };
  const RankCols = ({ b, city }) => <colgroup>{rankColsOf(b, city).map(([k, w]) => <col key={k} style={{ width: w }} />)}</colgroup>;
  /* everything a geo-grid section draws, resolved once — shared by the
     renderer and the paginator, which divides the section by keyword card */
  const geoPartsOf = (b) => {
    const cp = projOf(b.projectId);
    const geo = cp.project.geoGrid || {};
    const report = (geo.reports || []).find((r) => r.id === b.reportId) || (geo.reports || [])[0];
    if (!report || !report.snapshots?.length) return { cp, geo, report: null, kws: [] };
    /* scans that were run around another location never reach a client
       report (unless the report has nothing else) */
    const site = siteSnapshots(report, cp.project);
    const snaps = site.on.length ? site.on : report.snapshots;
    const strays = site.on.length ? site.off : [];
    const cur = snaps.find((s2) => s2.id === b.snapId) || snaps[0];
    const base = b.baseId ? snaps.find((s2) => s2.id === b.baseId) : (b.mode === "change" ? snaps.find((s2) => s2.at < cur.at) : null);
    const kws = (b.keywords && b.keywords.length ? b.keywords : report.keywords).filter((k) => cur.grids[k]);
    return { cp, geo, report, snaps, cur, base, kws, biz: site.biz, strays };
  };
  /* GEO-GRID CARD GEOMETRY. The map spans the page's content width; its
     height is chosen so TWO keyword cards fill one A4 page (with the section
     header on the first). Compare mode puts before/after side by side. */
  const GEO_MAP_W = 688, GEO_MAP_H = 372, GEO_CMP_W = 338, GEO_CMP_H = 300;
  const SPLITTABLE = { customTable: 1, table: 1, rankReport: 1, work: 1, geoReport: 1 };
  /* fewest rows a divided part may hold; a geo card is half a page, so one is fine */
  const minRowsOf = (b) => (b.type === "geoReport" ? 1 : MIN_ROWS);
  /* blocks with more rows than this get measured and may be divided */
  const probeFloorOf = (b) => (b.type === "geoReport" ? 1 : PROBE_ROWS);
  /* the row count a block will render, so pagination can divide it without
     first rendering the whole thing */
  const totalRowsOf = (b) => {
    if (b.type === "customTable") {
      const rows = parsePasted(b.raw || "");
      return Math.max(0, rows.length - (b.hasHeader ? 1 : 0));
    }
    if (b.type === "table") {
      /* row counts for the data tables come from the same sources the renderer
         uses, so they are known before anything is drawn */
      if (b.kind === "rank") return rankRowsFor(tracking, b).rows.length;
      if (b.kind === "gscQueries") return gscRowsFor(b).rows.length;
      if (b.kind === "opportunities") return oppRowsFor(b).rows.length;
      return 0;   // the remaining kinds are short by construction
    }
    if (b.type === "rankReport") {
      return b.show === "summary" ? 0 : rankRowsFor(projOf(b.projectId)?.tracking, b).rows.length;
    }
    if (b.type === "work") return workRowsOf(b).length;
    if (b.type === "geoReport") return geoPartsOf(b).kws.length;
    return 0;
  };
  /* a rendered slice of a splittable block */
  const sliceRows = (b, rows) => (b._rowTo != null ? rows.slice(b._rowFrom, b._rowTo) : rows);
  /* per-block row geometry, remembered so a block stays splittable after it
     has been split (once divided, no single element measures the whole thing) */
  const metricsRef = useRef({});

  const MIN_ROWS = 3;   // a stub of one or two rows on a page reads as a mistake
  /* Row geometry is measured from a HIDDEN sample of each table, never from
     the visible pages. Measuring the visible layout is circular: splitting a
     table changes what is on screen, re-measuring that changes the split, and
     the report visibly reflows — pages jumping up and down as the two states
     chase each other. The sample is the same renderer at the same width with a
     fixed handful of rows, so row height and header height are constants that
     do not depend on how the table is currently divided. */
  const PROBE_ROWS = 8;
  /* The probe gives row height at a sample size; a real page can still come out
     a row taller (a cell that wraps). The correction is expressed in ROWS, is
     capped, and resets whenever the report changes.

     It used to be an unbounded pixel "slack" that was never reset and was
     charged to the FIRST divided part on an overflowing page — not necessarily
     the one that overflowed it. A single misattribution therefore pushed a
     block down to the three-row minimum and kept it there for the rest of the
     session, which is what filled the report with near-empty pages. */
  const MAX_ROW_TRIM = 3;
  const rowTrimRef = useRef({});
  const probeRef = useRef(null);
  const [probeTick, setProbeTick] = useState(0);
  const probeBlocks = useMemo(
    () => blocks.filter((b) => SPLITTABLE[b.type] !== undefined && totalRowsOf(b) > probeFloorOf(b)),
    [blocks, gscQueryBase, oppBase]); // eslint-disable-line
  useLayoutEffect(() => {
    const root = probeRef.current;
    if (!root) return;
    let changed = false;
    probeBlocks.forEach((b) => {
      const el = root.querySelector(`[data-probe="${b.id}"]`);
      if (!el) return;
      const elFirst = root.querySelector(`[data-probe-first="${b.id}"]`);
      const marked = el.querySelectorAll("[data-rbrow]");
      const rows = [...(marked.length ? marked : el.querySelectorAll("tbody tr"))];
      if (!rows.length) return;
      /* every row's real height, in order. An average from a sample under-
         predicts the rows that wrap (long keywords, long URLs), and on a
         100-row table those errors add up to a page that overflows by a row
         and spills a near-blank sheet — over and over. Exact heights let the
         split land each page exactly. */
      const rowHs = rows.map((r) => r.offsetHeight);
      const rowsH = rowHs.reduce((n, h) => n + h, 0);
      const rowH = rowsH / rows.length;
      let overheadFirst = Math.max(0, el.offsetHeight - rowsH);
      if (elFirst) {
        const fr = [...(elFirst.querySelectorAll("[data-rbrow]").length
          ? elFirst.querySelectorAll("[data-rbrow]") : elFirst.querySelectorAll("tbody tr"))];
        if (fr.length) overheadFirst = Math.max(0, elFirst.offsetHeight - fr.reduce((n, r) => n + r.offsetHeight, 0));
      }
      /* a work list repeats its checklist heading at the top of a page part
         that starts mid-checklist — a height no row of the sample carries */
      const headEl = el.querySelector("[data-rbhead]");
      const headH = headEl ? headEl.offsetHeight + 4 : 0;
      const next = { rowH, rowHs, overhead: Math.max(0, el.offsetHeight - rowsH), overheadFirst, headH };
      const prev = metricsRef.current[b.id];
      const sig = (m2) => (m2?.rowHs || []).join(",");
      if (!prev || sig(prev) !== sig(next) || Math.abs(prev.overhead - next.overhead) > 1
          || Math.abs((prev.overheadFirst ?? 0) - next.overheadFirst) > 1 || Math.abs((prev.headH ?? 0) - headH) > 1) {
        metricsRef.current[b.id] = next; changed = true;
      }
    });
    if (changed) setProbeTick((x) => x + 1);
  }, [probeBlocks, frameTick]); // eslint-disable-line

  /* correction: a page taller than A4 means the block divided onto it was
     under-estimated — give that block slack equal to the overflow and re-lay */
  useLayoutEffect(() => {
    if (passRef.current >= 4) return;
    let changed = false;
    document.querySelectorAll(".rb-a4page").forEach((pg) => {
      if (pg.getBoundingClientRect().height - PAGE_H <= 1) return;
      /* the block that ran past the bottom is the LAST divided part on the
         page, not the first — charging the first is how an innocent block got
         trimmed down to nothing */
      const els = [...pg.querySelectorAll(".rb-block")];
      const lastEl = els[els.length - 1];
      const lastId = lastEl?.getAttribute("data-block") || "";
      /* only a divided part that is itself the last thing on the page — and
         that STARTS inside the sheet — can be the reason the page runs long.
         When an undivided block above it (a geo-grid map, an image, a block
         still at its placeholder height) is what overflowed, trimming the
         part's rows fixes nothing and leaves that many rows' worth of blank
         space on every later page. */
      if (!lastId.includes("#")) return;
      if (lastEl.getBoundingClientRect().top - pg.getBoundingClientRect().top > PAGE_H - 120) return;
      /* ...and only when the part really came out taller than the paginator
         estimated for it. If it rendered at its estimate, the overflow belongs
         to something else on the page (a block that grew after measuring). */
      const est = +(lastEl.getAttribute("data-est") || 0);
      if (est && lastEl.offsetHeight <= est + 2) return;
      const src = lastId.split("#")[0];
      const cur = rowTrimRef.current[src] || 0;
      if (cur < MAX_ROW_TRIM) { rowTrimRef.current[src] = cur + 1; changed = true; }
    });
    if (changed) { passRef.current += 1; setMeasureTick((x) => x + 1); }
  });
  /* Pages that are still taller than A4 after the correction passes (a
     block that cannot be divided and does not fit one sheet). Every other page
     prints as EXACTLY one sheet — fixed height, overflow clipped — so a
     hairline of print-DPI rounding can never spill into an extra blank sheet.
     Only these over-tall pages are allowed to flow across sheets. */
  const [overPages, setOverPages] = useState("");
  useLayoutEffect(() => {
    const over = [];
    document.querySelectorAll(".rb-a4page").forEach((pg, i) => {
      if (pg.getBoundingClientRect().height - PAGE_H > 1) over.push(i);
    });
    const key = over.join(",");
    if (key !== overPages) setOverPages(key);
  });
  const overSet = useMemo(() => new Set(overPages.split(",").filter(Boolean).map(Number)), [overPages]);
  /* blocks measured taller than a page's content area: they cannot be kept
     whole, so the print rules let them break instead of forcing a blank sheet */
  const tallBlocks = useMemo(() => {
    const set = new Set();
    blocks.forEach((b) => { if ((blockRefs.current[b.id]?.offsetHeight || 0) > USABLE) set.add(b.id); });
    return set;
  }, [blocks, measureTick]); // eslint-disable-line

  const pages = useMemo(() => {
    const out = [[]];
    let used = titleHRef.current; // the report title sits on page 1
    const newPage = () => { out.push([]); used = 0; };
    const cur = () => out[out.length - 1];

    blocks.forEach((b) => {
      const el = blockRefs.current[b.id];
      const m = metricsRef.current[b.id];
      const rowsTotal = totalRowsOf(b);
      /* a divided block no longer has one element to measure — its full height
         is reconstructed from the row geometry captured while it rendered */
      const rowSum = (from, to) => (m?.rowHs && m.rowHs.length >= to)
        ? m.rowHs.slice(from, to).reduce((n, h) => n + h, 0)
        : (to - from) * (m?.rowH || 0);
      /* a geo section's cards have one fixed height and its header is only on
         the first part, so its whole height is exact — header included */
      const isGeo = b.type === "geoReport";
      const full = m && rowsTotal ? (isGeo ? (m.overheadFirst ?? m.overhead) : m.overhead) + rowSum(0, rowsTotal) : (el?.offsetHeight || 90);
      /* headroom on every estimate. An average row height under-predicts a
         real part by a couple of rows (borders, line-height rounding, a cell
         that wraps), and at the bottom of a sheet that difference is what
         spills onto an extra, near-empty page. Three rows costs a little
         whitespace and is worth it — measured overflow without it was ~2 rows. */
      const HEADROOM = isGeo ? 0 : 3;
      const pad = m ? m.rowH * HEADROOM : 0;
      const minRows = minRowsOf(b);
      const h = full + 10 + pad;
      if (b.pageBreak && cur().length > 0) newPage();

      /* fits as-is (the common case) */
      if (used + h <= USABLE || cur().length === 0) {
        if (used + h > USABLE && cur().length === 0 && SPLITTABLE[b.type] !== undefined) {
          /* taller than a whole page even on its own — fall through to splitting */
        } else {
          cur().push(b); used += h; return;
        }
      } else if (SPLITTABLE[b.type] === undefined) {
        newPage(); cur().push(b); used += h; return;
      }

      /* ---- split this block's rows across as many pages as it needs ---- */
      const rowCount = rowsTotal;
      if (!m || !rowCount || rowCount < minRows * 2) {   // not worth (or not able to) splitting
        if (cur().length > 0) newPage();
        cur().push(b); used += h; return;
      }
      let from = 0, part = 0;
      const workRows = b.type === "work" ? workRowsOf(b) : null;
      while (from < rowCount) {
        const budget = USABLE - used - 10;
        /* the first part carries the block's summary, a continuation does not;
           a work part that opens in the middle of a checklist repeats that
           checklist's heading */
        const midGroup = workRows && from > 0 && workRows[from] && workRows[from - 1] && workRows[from].cl.id === workRows[from - 1].cl.id;
        const oh = (part === 0 ? (m.overheadFirst ?? m.overhead) : m.overhead) + (midGroup ? (m.headH || 0) : 0);
        /* exact fit: walk the measured rows until the budget is spent (one
           average row kept back for rounding), then any learned trim */
        let fit;
        const exact = !!(m.rowHs && m.rowHs.length >= rowCount);
        /* exact heights need only a few pixels of rounding slack; a whole
           average row held back was leaving a row or two of blank space at
           the bottom of every page */
        const slack = exact ? 6 : m.rowH;
        if (exact) {
          let acc = oh + slack, n = 0;
          while (from + n < rowCount && acc + m.rowHs[from + n] <= budget) { acc += m.rowHs[from + n]; n += 1; }
          fit = n - (rowTrimRef.current[b.id] || 0);
        } else {
          fit = Math.floor((budget - oh - m.rowH) / Math.max(1, m.rowH)) - (rowTrimRef.current[b.id] || 0);
        }
        /* no room for a meaningful chunk here — start the next page */
        if (fit < minRows && cur().length > 0) { newPage(); continue; }
        fit = Math.max(minRows, Math.min(fit, rowCount - from));
        /* never leave a one- or two-row tail on the next page: hold a few rows
           back so the last part is at least minRows tall */
        const tail = rowCount - (from + fit);
        if (tail > 0 && tail < minRows && fit - (minRows - tail) >= minRows) fit -= minRows - tail;
        const to = Math.min(rowCount, from + fit);
        const partId = `${b.id}#${part}`;
        const est = oh + rowSum(from, to) + slack;
        cur().push({ ...b, id: partId, _srcId: b.id, _rowFrom: from, _rowTo: to, _part: part, _more: to < rowCount, _est: Math.round(est) });
        used += est + 10;
        from = to; part += 1;
        if (from < rowCount) newPage();
      }
    });
    return out;
  }, [blocks, measureTick, frameTick, probeTick, gscQueryBase, oppBase]); // eslint-disable-line

  /* the brand bar every page carries */
  const PageHeader = () => (
    <div className="rb-phead flex items-center justify-between border-b px-8 pb-3 pt-5" style={{ borderColor: accent + "33" }}>
      <div className="flex items-center gap-2.5">
        <BrandMark name={brand.name} logo={brand.logo} accent={brand.accent || accent} />
        <div>
          <div className="ll-display text-[14px] font-bold leading-tight">{brand.name}</div>
          <div className="text-[10.5px] text-gray-400">{today}</div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-[10.5px] text-gray-400">Prepared for</div>
        <div className="text-[12.5px] font-semibold text-gray-700">{preparedFor}</div>
      </div>
    </div>
  );
  /* Download PDF = browser print-to-PDF, but the saved file is named after the
     report (document.title becomes the default filename), and the print CSS
     below forces A4 sizing + exact colors so the map grids render faithfully. */
  const downloadPdf = () => {
    setOpenId(null); // settings panels are editor-only; close so pagination matches the PDF
    const prev = document.title;
    document.title = (title || "report").replace(/[\\/:*?"<>|]+/g, " ").trim();
    const restore = () => { document.title = prev; window.removeEventListener("afterprint", restore); };
    window.addEventListener("afterprint", restore);
    setTimeout(() => window.print(), 60);
  };

  /* ---- block renderers ---- */
  const renderTrend = (b) => {
    const def = TREND[b.source] || TREND[Object.keys(TREND).find((k) => TREND[k].show)];
    const color = b.color || accent;
    /* short windows chart day-by-day; longer ones stay monthly (avgRank is daily-native) */
    const wA = RLEN === 1 ? Math.max(0, RA - 1) : RA;
    let rows;
    if (b.source === "avgRank" && lenDays <= 92) {
      rows = Array.from({ length: lenDays }, (_, i) => {
        const d2 = new Date(startD.getTime() + i * MS);
        const v = avgPosDaysAgo(tracking, daysAgoOf(d2));
        return { label: fmtD2(d2), value: v == null ? null : +v.toFixed(1) };
      });
    } else if (b.source !== "avgRank" && lenDays <= 45) {
      rows = dailyOf(data.months, project.id, "trend|" + b.source, (m, i) => def.get(m, i))
        .filter((d2) => d2.t >= startD.getTime() && d2.t <= endD.getTime())
        .map((d2) => ({ label: fmtD2(new Date(d2.t)), value: d2.v }));
    } else {
      rows = data.months.slice(wA, RB + 1).map((m, i) => ({ label: m.label, value: def.get(m, wA + i) }));
    }
    const grid = <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />;
    const xaxis = <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />;
    const yaxis = <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} reversed={!!def.invert} />;
    const tip = <Tooltip contentStyle={tooltipStyle} />;
    return (
      <div>
        <div className="mb-2 text-[13px] font-semibold text-gray-700">{b.title || def.label}</div>
        <ResponsiveContainer width="100%" height={230}>
          {b.chartType === "bar" ? (
            <BarChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              {grid}{xaxis}{yaxis}{tip}
              <Bar dataKey="value" name={def.label} fill={color} radius={[4, 4, 0, 0]} /></BarChart>
          ) : b.chartType === "line" ? (
            <LineChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              {grid}{xaxis}{yaxis}{tip}
              <Line type="monotone" dataKey="value" name={def.label} stroke={color} strokeWidth={2.2} dot={false} /></LineChart>
          ) : (
            <AreaChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              {grid}{xaxis}{yaxis}{tip}
              <Area type="monotone" dataKey="value" name={def.label} stroke={color} strokeWidth={2.2} fill={color} fillOpacity={0.15} /></AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    );
  };

  const renderBreakdown = (b) => {
    const def = BREAKDOWN[b.source] || BREAKDOWN[Object.keys(BREAKDOWN).find((k) => BREAKDOWN[k].show)];
    const color = b.color || accent;
    const shades = chartShades(color);
    return (
      <div>
        <div className="mb-2 text-[13px] font-semibold text-gray-700">{b.title || def.label}</div>
        {b.chartType === "bar" ? (
          <ResponsiveContainer width="100%" height={Math.max(140, def.items.length * 34)}>
            <BarChart data={def.items} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "#6B7280" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <ResponsiveContainer width={210} height={190}>
              <PieChart>
                <Pie data={def.items} dataKey="value" nameKey="name"
                  innerRadius={b.chartType === "donut" ? 48 : 0} outerRadius={80} paddingAngle={2}>
                  {def.items.map((_, i) => <Cell key={i} fill={shades[i % shades.length]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="min-w-40 flex-1 space-y-1.5">
              {def.items.map((it, i) => (
                <div key={i} className="flex items-center gap-2 text-[12px] text-gray-600">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: shades[i % shades.length] }} />
                  {it.name}<span className="ll-mono ml-auto font-semibold text-gray-700">{fmt(it.value)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderKpis = (b) => {
    const metrics = (b.metrics || []).filter((k) => KPIS[k]?.show);
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {metrics.map((k) => {
          const d = KPIS[k];
          const v = d.val(), p = d.prev();
          return (
            <div key={k} className="rounded-xl border border-gray-200 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-gray-500">{d.label}</span>
                <SourceTag label={d.src} />
              </div>
              <div className="ll-display text-[26px] font-semibold leading-none tracking-tight">{d.isRank ? "#" + v : fmt(v)}</div>
              <div className="mt-1">{d.count
                ? <span className={`ll-mono text-[11px] font-semibold ${v - p > 0 ? "text-emerald-600" : v - p < 0 ? "text-red-500" : "text-gray-400"}`}>{v - p > 0 ? "↗ +" : v - p < 0 ? "↘ " : "— "}{v - p === 0 ? "0" : v - p}</span>
                : <Delta pct={pctDelta(v, p)} invert={d.invert} />} <span className="text-[10.5px] text-gray-400">vs prev. period</span></div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderTable = (b) => {
    /* the comparison window, in months. `c` used to live here and was deleted
       with the per-block compare control — leaving two tables referencing a
       variable that no longer existed, which is a ReferenceError at render and
       took the whole screen white. */
    const cmpMonths = Math.max(1, +defaultCmp || 3);
    const th = "px-3 py-2 text-[9.5px] font-semibold uppercase tracking-wider text-gray-400 text-left";
    const td = "px-3 py-2 border-b border-gray-50";
    /* `cap` applies the block's row limit AND, when the block has been divided
       across pages, the slice of rows belonging to this part */
    const cap = (arr) => sliceRows(b, b.limit && b.limit !== "all" ? arr.slice(0, +b.limit) : arr);
    if (b.kind === "rank") {
      const rr = rankRowsFor(tracking, b);
      const note = rankFootnote(rr);
      return (
      <div>
        <table className="w-full text-[12.5px]" style={{ tableLayout: "fixed" }}>
          <RankCols b={b} city={rr.showCity} />
          <thead><tr className="border-b border-gray-100"><th className={th}>Keyword</th>{rr.showCity && <th className={th}>City</th>}<th className={th}>Start</th><th className={th}>Current</th>{b.showMap !== false && <th className={th}>Map pack</th>}{b.showAi !== false && <th className={th}>AI Overview</th>}<th className={th}>30d</th><th className={th}>Lifetime</th><th className={th}>Ranking URL</th></tr></thead>
          <tbody>{sliceRows(b, rr.rows).map((t) => (
            <tr key={t.id} data-rbrow><td className={td + " font-medium"}>{t.keyword}</td>{rr.showCity && <td className={td + " text-gray-500"}>{cityLabel(t.city)}</td>}
              <td className={td}><RankChip pos={t.stats.start} muted /></td><td className={td}><RankChip pos={t.stats.cur} /></td>
              {b.showMap !== false && <td className={td}>{t.mapPos != null ? <span className="ll-mono rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">#{t.mapPos}</span> : <span className="text-gray-300">—</span>}</td>}
              {b.showAi !== false && <td className={td}>{t.aiPos != null ? <span className="ll-mono rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">#{t.aiPos}</span> : <span className="text-gray-300">—</span>}</td>}
              <td className={td}><PosChange value={changeOver(t, 30)} /></td><td className={td}><PosChange value={t.stats.life} /></td>
              <td className={td + " max-w-40 truncate text-[11.5px]"} title={t.url || ""}>
                {t.url
                  ? <a href={t.url} target="_blank" rel="noopener noreferrer" className="ll-mono hover:underline" style={{ color: b.color || accent }}>{urlSlug(t.url)}</a>
                  : <span className="text-gray-300">—</span>}</td></tr>
          ))}</tbody>
        </table>
        {rr.rows.length === 0 && <div className="px-3 py-3 text-[12px] text-gray-400">No tracked keyword {rr.locText ? `in ${rr.locText} ` : ""}currently ranks in the top {rr.top}.</div>}
        {note && <div className="pt-1.5 text-[10.5px] text-gray-400">{note}</div>}
      </div>
      );
    }
    if (b.kind === "gscQueries") {
      /* every state says what it is — an empty table on a real project used to
         look like a broken date picker */
      const hint = (t) => <div className="px-3 py-3 text-[12px] text-gray-400">{t}</div>;
      if (isReal && !gscReady) return hint("Search Console is not connected for this project — connect Google in Performance Studio → Website Performance to list its queries.");
      if (isReal && gscBusy) return hint(`Loading Search Console queries for ${rangeLabel}…`);
      if (isReal && gsc?.error) return hint(`Search Console: ${gsc.error}`);
      const qr = gscRowsFor(b);
      const part = sliceRows(b, qr.rows);
      const from = b._rowTo != null ? b._rowFrom : 0;
      const narrowed = (b.qClicks && b.qClicks !== "any") || (b.qPos && b.qPos !== "any") || String(b.qHide || "").trim();
      return (
        <div>
          <table className="w-full text-[12.5px]" style={{ tableLayout: "fixed" }}>
            <colgroup><col />{[72, 96, ...(b.showCtr ? [64] : []), 78].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr className="border-b border-gray-100"><th className={th}>Query</th><th className={th}>Clicks</th><th className={th}>Impressions</th>{b.showCtr && <th className={th}>CTR</th>}<th className={th}>Position</th></tr></thead>
            <tbody>{part.map((q, i) => (
              <tr key={from + i} data-rbrow><td className={td + " break-words font-medium"}>{q.query}</td><td className={td + " ll-mono"}>{fmt(q.clicks)}</td>
                <td className={td + " ll-mono"}>{fmt(q.impressions)}</td>{b.showCtr && <td className={td + " ll-mono"}>{(q.ctr * 100).toFixed(1)}%</td>}<td className={td}><RankChip pos={Math.round(q.position)} /></td></tr>
            ))}</tbody>
          </table>
          {qr.rows.length === 0
            ? hint(narrowed ? `No query matches these filters in ${rangeLabel}.` : `Search Console reports no queries for ${rangeLabel}.`)
            : <div className="truncate pt-1.5 text-[10.5px] text-gray-400">
                {part.length < qr.rows.length ? `Queries ${from + 1}–${from + part.length} of ${fmt(qr.rows.length)}` : `${fmt(qr.rows.length)} ${qr.rows.length === 1 ? "query" : "queries"}`}
                {qr.matched > qr.rows.length ? ` · ${fmt(qr.matched)} ${narrowed ? "match the filters" : "in total"}` : ""}
                {narrowed && qr.all > qr.matched ? ` · ${fmt(qr.all)} before filters` : ""} · {rangeLabel}{isReal ? " · Search Console" : ""}
              </div>}
        </div>
      );
    }
    if (b.kind === "gbpTerms") return (
      <table className="w-full text-[12.5px]">
        <thead><tr className="border-b border-gray-100"><th className={th}>Search term</th><th className={th}>Impressions</th><th className={th}>vs previous</th></tr></thead>
        <tbody>{cap(data.gbpTerms).map((t, i) => (
          <tr key={i}><td className={td + " font-medium"}>{t.term}</td><td className={td + " ll-mono"}>{fmt(t.impressions)}</td>
            <td className={td}><Delta pct={pctDelta(t.impressions, t.prev?.(cmpMonths))} /></td></tr>
        ))}</tbody>
      </table>
    );
    if (b.kind === "opportunities") {
      const hint = (t) => <div className="px-3 py-3 text-[12px] text-gray-400">{t}</div>;
      if (isReal && !gscReady) return hint("Search Console is not connected for this project — connect Google in Performance Studio → Website Performance to list keyword opportunities.");
      if (isReal && pairsBusy) return hint(`Loading Search Console pages and queries for ${rangeLabel}…`);
      if (isReal && gscPairs?.error) return hint(`Search Console: ${gscPairs.error}`);
      const or = oppRowsFor(b);
      const part = sliceRows(b, or.rows);
      const from = b._rowTo != null ? b._rowFrom : 0;
      /* a real row carries the full address; the site's own name adds nothing */
      const pathOf = (u) => { try { const x = new URL(u); return (x.pathname + x.search) || "/"; } catch { return u; } };
      return (
        <div>
          <table className="w-full text-[12.5px]" style={{ tableLayout: "fixed" }}>
            <colgroup><col /><col style={{ width: "27%" }} />{[72, 96, 60, 96].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr className="border-b border-gray-100"><th className={th}>Keyword</th><th className={th}>Page</th><th className={th}>Position</th><th className={th}>Impressions</th><th className={th}>Clicks</th><th className={th}>Opportunity</th></tr></thead>
            <tbody>{part.map((o, i) => {
              const lvl = oppLevel(o.score);
              return (
                <tr key={from + i} data-rbrow><td className={td + " break-words font-medium"}>{o.query}</td><td className={td + " ll-mono break-all text-[11px] text-gray-500"}>{pathOf(o.url)}</td>
                  <td className={td}><RankChip pos={Math.round(o.position)} /></td><td className={td + " ll-mono"}>{fmt(o.impressions)}</td><td className={td + " ll-mono"}>{fmt(o.clicks)}</td>
                  <td className={td}><span className="rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase" style={{ background: OPP_STYLE[lvl].bg, color: OPP_STYLE[lvl].fg }}>{OPP_STYLE[lvl].label}</span></td></tr>
              );
            })}</tbody>
          </table>
          {or.rows.length === 0
            ? hint(isReal ? `Search Console reports no query in positions 4 to 25 for ${rangeLabel}.` : "No keyword sits in positions 4 to 25.")
            : <div className="truncate pt-1.5 text-[10.5px] text-gray-400">
                {part.length < or.rows.length ? `Rows ${from + 1}–${from + part.length} of ${fmt(or.rows.length)}` : `${fmt(or.rows.length)} ${or.rows.length === 1 ? "row" : "rows"}`}
                {or.matched > or.rows.length ? ` · ${fmt(or.matched)} in positions 4 to 25` : " · positions 4 to 25"}
                {isReal ? ` · ${rangeLabel} · Search Console` : ""}
              </div>}
        </div>
      );
    }
    if (b.kind === "citations") {
      const scan = project.opt?.branding?.listingScan;
      if (!scan) return <div className="py-3 text-[12px] text-gray-400">No citation scan yet — run the Business Listings scanner first.</div>;
      const rows = Object.entries(scan.results || {}).sort(([, x], [, y]) => (x.status === "found" ? 0 : 1) - (y.status === "found" ? 0 : 1) || (y.da || 0) - (x.da || 0));
      return (
        <div>
          <div className="mb-2 flex items-center gap-3 text-[12px]">
            <span className="ll-display rounded-lg px-2.5 py-1 text-[13px] font-bold text-white" style={{ background: scan.score >= 70 ? "#16A34A" : scan.score >= 45 ? "#D97706" : "#DC2626" }}>{scan.score}</span>
            <span className="font-semibold text-gray-700">Citation health</span>
            <span className="text-gray-400">{scan.found} found · {scan.missing} missing · {scan.napIssues} NAP issue{scan.napIssues === 1 ? "" : "s"}{scan.live ? "" : " · demo data"}</span>
          </div>
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-gray-100"><th className={th}>Directory</th><th className={th}>DA</th><th className={th}>Status</th><th className={th}>Listing</th></tr></thead>
            <tbody>{cap(rows).map(([name, r]) => (
              <tr key={name}><td className={td + " font-medium"}>{name}</td><td className={td + " ll-mono"}>{r.da || "—"}</td>
                <td className={td}><span className="rounded-full px-1.5 py-px text-[8.5px] font-bold uppercase" style={r.status === "found" ? { background: "#DCFCE7", color: "#166534" } : { background: "#FEF3C7", color: "#92400E" }}>{r.status}</span></td>
                <td className={td + " ll-mono max-w-56 truncate text-[10.5px] text-gray-500"}>{r.url || "—"}</td></tr>
            ))}</tbody>
          </table>
        </div>
      );
    }
    if (b.kind === "events") return (
      <table className="w-full text-[12.5px]">
        <thead><tr className="border-b border-gray-100"><th className={th}>Event name</th><th className={th}>Count</th><th className={th}>vs previous</th></tr></thead>
        <tbody>{cap(ga4?.events || data.events).map((e, i) => (
          <tr key={i}><td className={td + " ll-mono"}>{e.name}</td><td className={td + " ll-mono font-semibold"}>{fmt(e.series[12])}</td>
            <td className={td}><Delta pct={pctDelta(e.series[12], e.series[12 - cmpMonths])} /></td></tr>
        ))}</tbody>
      </table>
    );
    return (
      <table className="w-full text-[12.5px]">
        <thead><tr className="border-b border-gray-100"><th className={th}>Page</th><th className={th}>Users</th><th className={th}>Conversions</th></tr></thead>
        <tbody>{cap(ga4?.topPages || data.topPages).map((p, i) => (
          <tr key={i}><td className={td + " ll-mono"}>{project.website}{p.page === "/" ? "" : p.page}</td>
            <td className={td + " ll-mono"}>{fmt(p.users)}</td><td className={td + " ll-mono"}>{fmt(p.conversions)}</td></tr>
        ))}</tbody>
      </table>
    );
  };

  const renderCustomTable = (b) => {
    const rows = parsePasted(b.raw || "");
    if (!rows.length) return <div className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-[12px] text-gray-400">Open this block's settings and paste cells copied from Excel or Google Sheets.</div>;
    const head = b.hasHeader ? rows[0] : null;
    const body = sliceRows(b, b.hasHeader ? rows.slice(1) : rows);
    return (
      <div>
        {b.title && <div className="mb-2 text-[13px] font-semibold text-gray-700">{b.title}{b._part > 0 ? " (continued)" : ""}</div>}
        {!b.title && b._part > 0 && <div className="mb-2 text-[11px] font-semibold text-gray-400">continued</div>}
        <table className="w-full text-[12.5px]">
          {head && (
            <thead><tr className="border-b border-gray-100">
              {head.map((h, i) => <th key={i} className="px-3 py-2 text-left text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">{h}</th>)}
            </tr></thead>
          )}
          <tbody>{body.map((r, i) => (
            <tr key={i} data-rbrow>{r.map((cell, j) => <td key={j} className="border-b border-gray-50 px-3 py-2">{cell}</td>)}</tr>
          ))}</tbody>
        </table>
        {b._more && <div className="pt-1.5 text-[10px] text-gray-400">continues on the next page</div>}
      </div>
    );
  };

  /* ---- multi-project sections (one client, many locations) ---- */
  const PROFILE_META = {
    bing: { label: "Bing Places", tag: "Bing Places", color: "#008373",
      kpis: (m) => [["Impressions", m.bing?.impressions || 0], ["Clicks", m.bing?.clicks || 0], ["Calls", m.bing?.calls || 0], ["Directions", m.bing?.directions || 0]],
      series: (m) => ({ label: m.label, Impressions: m.bing?.impressions || 0, Clicks: m.bing?.clicks || 0 }), lines: ["Impressions", "Clicks"] },
    apple: { label: "Apple Maps", tag: "Apple Maps", color: "#111827",
      kpis: (m) => [["Place card views", m.apple?.views || 0], ["Call taps", m.apple?.calls || 0], ["Direction taps", m.apple?.directions || 0], ["Website taps", m.apple?.websiteTaps || 0]],
      series: (m) => ({ label: m.label, Views: m.apple?.views || 0 }), lines: ["Views"] },
  };
  const renderProfileReport = (b, kind) => {
    const cp = projOf(b.projectId);
    const color = b.color || PROFILE_META[kind].color;
    const M = cp.data.months;
    const cur = sumWindow(M, cp.project.id, startD, endD);
    const prev = hasPrev ? sumWindow(M, cp.project.id, prevStartD, prevEndD) : null;
    const meta = PROFILE_META[kind];
    const kNow = meta.kpis(cur), kPrev = prev ? meta.kpis(prev) : null;
    const wA = RLEN === 1 ? Math.max(0, RA - 1) : RA;
    const series = M.slice(wA, RB + 1).map(meta.series);
    return (
      <div>
        <div className="mb-3 flex items-center justify-between border-b pb-2" style={{ borderColor: color + "33" }}>
          <div className="flex items-center gap-2"><ProjectMark project={cp.project} />
            <div><div className="ll-display text-[15px] font-semibold leading-tight">{cp.project.name}</div><div className="text-[10.5px] text-gray-400">{cp.project.website}</div></div>
          </div>
          <SourceTag label={meta.tag} />
        </div>
        <div className="mb-3 grid grid-cols-4 gap-2.5">
          {kNow.map(([label, v], i) => (
            <div key={i} className="rounded-xl border border-gray-200 p-2.5">
              <div className="text-[10.5px] font-medium text-gray-400">{label}</div>
              <div className="ll-display text-[22px] font-semibold leading-tight tracking-tight">{fmt(v)}</div>
              {kPrev && <Delta pct={pctDelta(v, kPrev[i][1])} />}
            </div>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={170}>
          <AreaChart data={series} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            {meta.lines.map((ln, i) => <Area key={ln} type="monotone" dataKey={ln} stackId={i} stroke={i ? "#94A3B8" : color} fill={i ? "#CBD5E1" : color} fillOpacity={0.5} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  };

  /* geo-grid section: a report's snapshot (or before/after) for chosen keywords */
  const renderGeoReport = (b) => {
    const { cp, report, cur, base, kws, biz: ownBiz } = geoPartsOf(b);
    const color = b.color || accent;
    if (!report) return <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-700">No geo-grid snapshots for this project yet — run a scan in GBP Rank Tracking.</div>;
    /* the REPORT's own business: a project can track several locations */
    const bizName = ownBiz?.name || cp.project.name;
    const bizLoc = ownBiz;
    const center = isFinite(bizLoc?.lat) && isFinite(bizLoc?.lng) ? { lat: +bizLoc.lat, lng: +bizLoc.lng } : null;
    /* the scan's own coordinates come FIRST: geo.business is a single
       project-level record that a second report (another location / GBP)
       overwrites, which used to centre every earlier report's map on the
       wrong place and render it blank */
    const centerFor = (points) => gridCenterOf(points) || center;
    const dateStr = (sn) => new Date(sn.at).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
    const compare = b.mode === "compare" && base;
    /* one keyword card = one "row" for the paginator, which puts two on a page */
    const rows = sliceRows(b, kws);
    /* whole map levels (an earlier build stored half-levels: round them) */
    const zoomDelta = Math.round(b.mapZoom || 0);
    /* the hidden measuring copy draws empty boxes: same size, no map requests */
    const probe = !!b._probe;
    const src = b._srcId || b.id;
    const onZoom = probe ? null : (d) => patch(src, { mapZoom: Math.max(-4, Math.min(5, zoomDelta + d)) || undefined });
    return (
      <div>
        {/* the section header belongs to the first part only */}
        {!b._part && (
          <div className="mb-3 flex items-center justify-between border-b pb-2" style={{ borderColor: color + "33" }}>
            <div className="flex min-w-0 flex-1 items-center gap-2"><ProjectMark project={cp.project} />
              <div className="min-w-0 flex-1">
                <input value={b.title ?? report.name} onChange={(e) => patch(src, { title: e.target.value })}
                  className="ll-display w-full border-0 bg-transparent text-[15px] font-semibold leading-tight outline-none focus:bg-gray-50" />
                <div className="text-[10.5px] text-gray-400">{bizName} · {report.size}×{report.size} grid · {compare ? `${dateStr(base)} → ${dateStr(cur)}` : dateStr(cur)}{cur.live ? "" : " · demo"}</div></div>
            </div>
            <SourceTag label="GBP Geo-Grid" />
          </div>
        )}
        {kws.length === 0 && <div className="rounded-lg bg-gray-50 px-3 py-2 text-[12px] text-gray-400">No keywords selected for this snapshot.</div>}
        <div>
          {rows.map((kw) => {
            const pts = cur.grids[kw];
            const m = gridMetrics(pts);
            const basePts = base?.grids[kw];
            const bm = basePts ? gridMetrics(basePts) : null;
            const dChip = (c2, p2, invert) => {
              if (bm == null || c2 == null || p2 == null) return null;
              const d = p2 - c2; if (Math.abs(d) < 0.05) return null;
              const good = invert ? d < 0 : d > 0;
              return <span className="ll-mono ml-1 text-[10px] font-bold" style={{ color: good ? "#16A34A" : "#DC2626" }}>{d > 0 ? "▲" : "▼"}{Math.abs(d).toFixed(1)}</span>;
            };
            return (
              /* spacing is PADDING on the measured row, so the paginator's
                 sum of row heights is the real height of a page part */
              <div key={kw} data-rbrow className="pb-4">
                <div className="gg-page rounded-xl border border-gray-100 p-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-0.5">
                    <span className="text-[13.5px] font-semibold text-gray-800">"{kw}"</span>
                    <span className="text-[11.5px] text-gray-500">ARP <b className="ll-mono">{m.arp != null ? "#" + m.arp.toFixed(1) : "—"}</b>{dChip(m.arp, bm?.arp, false)}</span>
                    <span className="text-[11.5px] text-gray-500">SoLV <b className="ll-mono">{m.solv.toFixed(0)}%</b>{dChip(m.solv, bm?.solv, true) && <span className="ll-mono ml-1 text-[10px] font-bold" style={{ color: (m.solv - bm.solv) >= 0 ? "#16A34A" : "#DC2626" }}>{(m.solv - bm.solv) >= 0 ? "▲" : "▼"}{Math.abs(m.solv - bm.solv).toFixed(0)}</span>}</span>
                    <span className="text-[11.5px] text-gray-500">Coverage <b className="ll-mono">{m.coverage.toFixed(0)}%</b></span>
                    {base && !compare && <span className="ml-auto text-[10px] text-gray-400">change badges vs {dateStr(base)}</span>}
                  </div>
                  {compare ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Before — {dateStr(base)}</div>
                        <ReportGridMap center={centerFor(basePts)} points={basePts} size={base.size} spacingKm={base.spacingKm} width={GEO_CMP_W} height={GEO_CMP_H} zoomDelta={zoomDelta} skeleton={probe} legend />
                      </div>
                      <div>
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">After — {dateStr(cur)}</div>
                        <ReportGridMap center={centerFor(pts)} points={pts} size={cur.size} spacingKm={cur.spacingKm} prevPoints={basePts} width={GEO_CMP_W} height={GEO_CMP_H} zoomDelta={zoomDelta} skeleton={probe} onZoom={onZoom} />
                      </div>
                    </div>
                  ) : (
                    /* full width, like the tracker's map — no side panel */
                    <ReportGridMap center={centerFor(pts)} points={pts} size={cur.size} spacingKm={cur.spacingKm} prevPoints={base?.grids[kw]}
                      width={GEO_MAP_W} height={GEO_MAP_H} zoomDelta={zoomDelta} skeleton={probe} legend onZoom={onZoom} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderGbpReport = (b) => {
    const cp = projOf(b.projectId);
    const color = b.color || accent;
    const M = cp.data.months;
    const cur = sumWindow(M, cp.project.id, startD, endD);
    const prev = hasPrev ? sumWindow(M, cp.project.id, prevStartD, prevEndD) : null;
    const kpis = [
      ["Profile views", cur.gbp.views, prev?.gbp.views],
      ["Calls", cur.gbp.calls, prev?.gbp.calls],
      ["Directions", cur.gbp.directions, prev?.gbp.directions],
      ["Website clicks", cur.gbp.websiteClicks, prev?.gbp.websiteClicks],
    ];
    const wA = RLEN === 1 ? Math.max(0, RA - 1) : RA;
    const breakdown = M.slice(wA, RB + 1).map((m) => ({ label: m.label, Search: m.gbp.searchViews, Maps: m.gbp.mapViews }));
    /* searches-by-keywords scaled to the window, delta vs the previous period */
    const svNow = M[12].gbp.searchViews || 1;
    const termScale = cur.gbp.searchViews / svNow;
    const termCmp = Math.max(1, Math.min(12, Math.round(lenDays / 30)));
    return (
      <div>
        <div className="mb-3 flex items-center justify-between border-b pb-2" style={{ borderColor: color + "33" }}>
          <div className="flex items-center gap-2">
            <ProjectMark project={cp.project} />
            <div>
              <div className="ll-display text-[15px] font-semibold leading-tight">{cp.project.name}</div>
              <div className="text-[10.5px] text-gray-400">{cp.project.website}</div>
            </div>
          </div>
          <SourceTag label="Google Business Profile" />
        </div>
        <div className="mb-3 grid grid-cols-4 gap-2.5">
          {kpis.map(([label, v, p], i) => (
            <div key={i} className="rounded-xl border border-gray-200 p-2.5">
              <div className="text-[10.5px] font-medium text-gray-400">{label}</div>
              <div className="ll-display text-[22px] font-semibold leading-tight tracking-tight">{fmt(v)}</div>
              <Delta pct={pctDelta(v, p)} />
            </div>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={170}>
          <AreaChart data={breakdown} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Area type="monotone" dataKey="Search" stackId="1" stroke={color} fill={color} fillOpacity={0.5} />
            <Area type="monotone" dataKey="Maps" stackId="1" stroke="#94A3B8" fill="#CBD5E1" fillOpacity={0.6} />
          </AreaChart>
        </ResponsiveContainer>
        {b.showTerms !== false && (
          <table className="mt-2 w-full text-[12px]">
            <thead><tr className="border-b border-gray-100">
              <th className="px-3 py-1.5 text-left text-[9px] font-semibold uppercase tracking-wider text-gray-400">Top search terms</th>
              <th className="px-3 py-1.5 text-left text-[9px] font-semibold uppercase tracking-wider text-gray-400">Impressions</th>
              <th className="px-3 py-1.5 text-left text-[9px] font-semibold uppercase tracking-wider text-gray-400">vs prev. period</th>
            </tr></thead>
            <tbody>{cp.data.gbpTerms.slice(0, 5).map((t, i) => (
              <tr key={i}><td className="border-b border-gray-50 px-3 py-1.5 font-medium">{t.term}</td>
                <td className="ll-mono border-b border-gray-50 px-3 py-1.5">{fmt(Math.max(1, Math.round(t.impressions * termScale)))}</td>
                <td className="border-b border-gray-50 px-3 py-1.5">{hasPrev ? <Delta pct={pctDelta(t.impressions, t.prev(termCmp))} /> : <span className="text-[10px] text-gray-300">—</span>}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    );
  };

  const renderRankReport = (b) => {
    const cp = projOf(b.projectId);
    const color = b.color || accent;
    const rr = rankRowsFor(cp.tracking, b);
    /* the summary counters describe the chosen location (or all of them) */
    const tr = rr.pool;
    const rows = sliceRows(b, rr.rows);
    /* averages only count keywords that actually have a position */
    const ranked = tr.filter((t) => t.stats?.cur != null);
    const avg = ranked.length ? ranked.reduce((x, t) => x + t.stats.cur, 0) / ranked.length : 0;
    const tier = (n) => tr.filter((t) => t.stats?.cur != null && t.stats.cur <= n).length;
    const tiers = Array.isArray(b.tiers) && b.tiers.length ? b.tiers : [3, 10, 20];
    const showSummary = b.show !== "keywords" && !b._part;   // "both" (default) | "summary" | "keywords"
    const showKeywords = b.show !== "summary";
    const chips = [
      ...(b.showAvg === false ? [] : [["Avg. position", ranked.length ? "#" + avg.toFixed(1) : "–"]]),
      ...tiers.map((n) => [`Top ${n}`, tier(n)]),
    ];
    const th = "px-3 py-1.5 text-left text-[9px] font-semibold uppercase tracking-wider text-gray-400";
    const td = "border-b border-gray-50 px-3 py-1.5";
    return (
      <div>
        <div className="mb-3 flex items-center justify-between border-b pb-2" style={{ borderColor: color + "33" }}>
          <div className="flex items-center gap-2">
            <ProjectMark project={cp.project} />
            <div>
              <div className="ll-display text-[15px] font-semibold leading-tight">{cp.project.name}</div>
              <div className="text-[10.5px] text-gray-400">{rr.locLabel || cp.project.website}</div>
            </div>
          </div>
          <SourceTag label={rr.top ? `Top ${rr.top} rankings` : "Keyword rankings"} />
        </div>
        {showSummary && chips.length > 0 && (
          <div className="mb-3 grid gap-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(chips.length, 6)}, minmax(0, 1fr))` }}>
            {chips.map(([label, v], i) => (
              <div key={i} className="rounded-xl border border-gray-200 p-2.5 text-center">
                <div className="text-[10.5px] font-medium text-gray-400">{label}</div>
                <div className="ll-display text-[22px] font-semibold tracking-tight">{v}</div>
              </div>
            ))}
          </div>
        )}
        {showKeywords && (
        <table className="w-full text-[12px]" style={{ tableLayout: "fixed" }}>
          <RankCols b={b} city={rr.showCity} />
          <thead><tr className="border-b border-gray-100">
            <th className={th}>Keyword</th>{rr.showCity && <th className={th}>City</th>}<th className={th}>Start</th>
            <th className={th}>Current</th>{b.showMap !== false && <th className={th}>Map pack</th>}{b.showAi !== false && <th className={th}>AI Overview</th>}
            <th className={th}>30d</th><th className={th}>Lifetime</th><th className={th}>URL</th>
          </tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id} data-rbrow><td className={td + " font-medium"}>{t.keyword}</td>{rr.showCity && <td className={td + " text-gray-500"}>{cityLabel(t.city)}</td>}
              <td className={td}><RankChip pos={t.stats.start} muted /></td><td className={td}><RankChip pos={t.stats.cur} /></td>
              {b.showMap !== false && <td className={td}>{t.mapPos != null ? <span className="ll-mono rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">#{t.mapPos}</span> : <span className="text-gray-300">—</span>}</td>}
              {b.showAi !== false && <td className={td}>{t.aiPos != null ? <span className="ll-mono rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">#{t.aiPos}</span> : <span className="text-gray-300">—</span>}</td>}
              <td className={td}><PosChange value={changeOver(t, 30)} /></td><td className={td}><PosChange value={t.stats.life} /></td>
              <td className={td + " max-w-32 truncate"} title={t.url || ""}>
                {t.url
                  ? <a href={t.url} target="_blank" rel="noopener noreferrer" className="ll-mono hover:underline" style={{ color: color }}>{urlSlug(t.url)}</a>
                  : <span className="text-gray-300">—</span>}</td></tr>
          ))}</tbody>
        </table>
        )}
        {showKeywords && rows.length === 0 && !b._part && (
          <div className="rounded-lg bg-gray-50 px-3 py-2 text-[12px] text-gray-400">No tracked keyword{rr.locText ? ` in ${rr.locText}` : ""} currently ranks in the top {rr.top}.</div>
        )}
        {showKeywords && rankFootnote(rr) && (
          <div className="pt-1.5 text-[10px] text-gray-400">{rankFootnote(rr)}</div>
        )}
      </div>
    );
  };

  /* ads performance: campaign results for the report's date window, with
     previous-period deltas — same metric set as the Ads dashboards */
  const renderAdsReport = (b) => {
    const cp = projOf(b.projectId);
    const color = b.color || accent;
    const campaigns = (cp.project.ads?.campaigns || []).filter((c) => c.status !== "draft" && (!b.platform || b.platform === "all" || c.platform === b.platform));
    if (!campaigns.length) return <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-700">No ad campaigns for this project yet — launch them in Ads & Paid Marketing.</div>;
    const inWin = (rows, from, to) => rows.filter((d) => d.t >= from.getTime() && d.t <= to.getTime());
    const cur = sumMetrics(campaigns.flatMap((c) => inWin(campaignDaily(c), startD, endD)));
    const prev = hasPrev ? sumMetrics(campaigns.flatMap((c) => inWin(campaignDaily(c), prevStartD, prevEndD))) : null;
    const money = (v) => "$" + (v >= 1000 ? (v / 1000).toFixed(1) + "k" : v.toFixed(v < 10 ? 2 : 0));
    const anyDemo = campaigns.some((c) => c.demo !== false);
    const kpis = [
      ["Spend", money(cur.spend), prev?.spend, cur.spend],
      ["Impressions", fmt(cur.impressions), prev?.impressions, cur.impressions],
      ["Clicks", fmt(cur.clicks), prev?.clicks, cur.clicks],
      ["CTR", cur.ctr.toFixed(2) + "%", prev?.ctr, cur.ctr],
      ["Avg CPC", money(cur.cpc), prev?.cpc, cur.cpc, true],
      ["Conversions", fmt(cur.conversions), prev?.conversions, cur.conversions],
      ["Cost / conv.", cur.conversions ? money(cur.cpl) : "—", prev?.cpl, cur.cpl, true],
    ];
    const th = "px-3 py-1.5 text-left text-[9px] font-semibold uppercase tracking-wider text-gray-400";
    const td = "border-b border-gray-50 px-3 py-1.5";
    const rows = (b.limit && b.limit !== "all" ? campaigns.slice(0, +b.limit) : campaigns);
    return (
      <div>
        <div className="mb-3 flex items-center justify-between border-b pb-2" style={{ borderColor: color + "33" }}>
          <div className="flex items-center gap-2">
            <ProjectMark project={cp.project} />
            <div>
              <div className="ll-display text-[15px] font-semibold leading-tight">{cp.project.name}</div>
              <div className="text-[10.5px] text-gray-400">Paid marketing · {rangeLabel}{anyDemo ? " · demo" : ""}</div>
            </div>
          </div>
          <SourceTag label={b.platform && b.platform !== "all" ? AD_PLATFORMS[b.platform].label : "All ad platforms"} />
        </div>
        {/* one horizontal row — all seven boxes share the width, no dead space */}
        <div className="mb-3 grid grid-cols-7 gap-1.5">
          {kpis.map(([label, v, p, raw, invert]) => (
            <div key={label} className="min-w-0 rounded-lg border border-gray-200 px-1.5 py-2 text-center">
              <div className="truncate text-[8px] font-semibold uppercase tracking-wide text-gray-400">{label}</div>
              <div className="ll-display truncate text-[14px] font-semibold leading-tight tracking-tight">{v}</div>
              {prev != null && p != null && p > 0 && <div className="mt-0.5 text-[9px]"><Delta pct={pctDelta(raw, p)} invert={!!invert} /></div>}
            </div>
          ))}
        </div>
        {b.showTable !== false && (
          <table className="w-full text-[12px]">
            <thead><tr className="border-b border-gray-100">
              <th className={th}>Campaign</th><th className={th}>Status</th><th className={th}>Spend</th><th className={th}>Impr.</th>
              <th className={th}>Clicks</th><th className={th}>CTR</th><th className={th}>Conv.</th><th className={th}>Cost/conv.</th>
            </tr></thead>
            <tbody>{rows.map((c) => {
              const m = sumMetrics(inWin(campaignDaily(c), startD, endD));
              return (
                <tr key={c.id}>
                  <td className={td}>
                    <span className="flex items-center gap-1.5"><PfBadge pf={c.platform} size={16} />
                      <span className="max-w-52 truncate font-medium">{c.name}</span>
                      {c.demo !== false && <span className="rounded bg-amber-100 px-1 py-px text-[7px] font-bold uppercase text-amber-700">demo</span>}
                    </span>
                  </td>
                  <td className={td + " text-[10px] uppercase text-gray-500"}>{c.status}</td>
                  <td className={td + " ll-mono font-semibold"}>{money(m.spend)}</td>
                  <td className={td + " ll-mono"}>{fmt(m.impressions)}</td>
                  <td className={td + " ll-mono"}>{fmt(m.clicks)}</td>
                  <td className={td + " ll-mono"}>{m.ctr.toFixed(2)}%</td>
                  <td className={td + " ll-mono"}>{fmt(m.conversions)}</td>
                  <td className={td + " ll-mono"}>{m.conversions ? money(m.cpl) : "—"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
        {b.limit && b.limit !== "all" && campaigns.length > +b.limit && (
          <div className="pt-1.5 text-[10px] text-gray-400">Showing {b.limit} of {campaigns.length} campaigns.</div>
        )}
      </div>
    );
  };

  const renderWork = (b) => {
    const rec = records.find((r) => r.id === b.recordId);
    if (!rec) return <div className="rounded-xl border border-dashed border-gray-200 p-4 text-center text-[12px] text-gray-400">Pick a record in this block's settings.</div>;
    const exCl = new Set(b.excludedChecklists || []);
    const exT = new Set(b.excludedTasks || []);
    /* reports only ever show finished work: incomplete tasks never render */
    const totals = rec.checklists.flatMap((c) => c.tasks);
    /* only the slice of tasks belonging to this page, regrouped by checklist
       so a divided block still reads as its original sections */
    const slice = sliceRows(b, workRowsOf(b));
    const cls = [];
    slice.forEach(({ cl, t }) => {
      const last = cls[cls.length - 1];
      if (last && last.id === cl.id) last.tasks.push(t);
      else cls.push({ ...cl, total: cl.tasks.length, tasks: [t] });
    });
    /* the report shows ONLY checklists and their finished tasks — no record
       name, status, dates or progress bar (add a heading block for context) */
    return (
      <div className="rounded-xl border border-gray-100 p-4">
        {/* Every measured row (data-rbrow) carries its own spacing and, for the
            first task of a checklist, the checklist heading — as PADDING, not
            margins. The paginator sums row heights; headings and margins that
            sit outside the rows were being charged as a fixed overhead on
            every page part, which left half of each page empty. */}
        {cls.map((c, ci) => c.tasks.map((t, ti) => (
          <div key={t.id} data-rbrow className={ti === 0 ? (ci > 0 ? "pt-3" : "") : "pt-1"}>
            {ti === 0 && <div data-rbhead className="mb-1 text-[13px] font-semibold text-gray-800">{linkify(c.name)}</div>}
            {/* clean client-facing list: just the finished task names — no
                strikethrough, no assignees or dates */}
            <div className="flex items-start gap-2 border-b border-gray-50 py-1.5">
              <span className="mt-0.5 flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded border-2"
                style={{ background: POS, borderColor: POS, color: "#fff" }}>
                <CheckCircle2 size={10} strokeWidth={3.5} />
              </span>
              <span className="text-[12.5px] font-medium text-gray-800">{linkify(t.title)}</span>
            </div>
          </div>
        )))}
        {cls.length === 0 && <div className="py-3 text-center text-[12px] text-gray-300">No completed tasks in this record yet — only finished work appears in reports.</div>}
      </div>
    );
  };

  /* ---- uploaded image block ----------------------------------------------
     Reports live in the workspace state that syncs to the server, so a raw
     4MB phone photo pasted into a report would bloat every save for everyone.
     Uploads are re-encoded to fit the printable page width before they are
     stored: same visible quality on screen and in print-to-PDF, a fraction of
     the bytes. */
  const IMG_MAX_W = 1600, IMG_MAX_H = 1600;
  const shrinkImage = (file) => new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = () => reject(new Error("That file could not be read."));
    rd.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file isn't a readable image."));
      img.onload = () => {
        const scale = Math.min(1, IMG_MAX_W / img.width, IMG_MAX_H / img.height);
        if (scale === 1 && String(rd.result).length < 500_000) { resolve({ src: rd.result, w: img.width, h: img.height }); return; }
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        const cx = c.getContext("2d");
        /* PNGs with transparency keep their alpha; everything else re-encodes
           as JPEG, which is far smaller for photos */
        const keepAlpha = /png|webp|gif/i.test(file.type);
        if (!keepAlpha) { cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height); }
        cx.drawImage(img, 0, 0, c.width, c.height);
        resolve({ src: c.toDataURL(keepAlpha ? "image/png" : "image/jpeg", 0.85), w: c.width, h: c.height });
      };
      img.src = String(rd.result);
    };
    rd.readAsDataURL(file);
  });
  const [imgErr, setImgErr] = useState(null);
  const takeImage = async (blockId, file) => {
    setImgErr(null);
    if (!file) return;
    if (!/^image\//.test(file.type)) { setImgErr("Only image files can be added (JPG, PNG, WebP, GIF)."); return; }
    if (file.size > 25e6) { setImgErr("That image is over 25MB — resize it first."); return; }
    try {
      const { src, w, h } = await shrinkImage(file);
      patch(blockId, { src, natW: w, natH: h, name: file.name });
    } catch (e) { setImgErr(String(e?.message || e)); }
  };
  const renderImage = (b) => {
    const widthPct = b.width === "half" ? 50 : b.width === "third" ? 33 : 100;
    const align = b.align || "center";
    if (!b.src) return (
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-gray-200 px-4 py-7 text-center hover:border-gray-300"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); takeImage(b.id, e.dataTransfer.files?.[0]); }}>
        <ImageIcon size={20} className="text-gray-300" />
        <span className="text-[12px] font-semibold text-gray-500">Upload an image from your computer</span>
        <span className="text-[10.5px] text-gray-400">Click to choose, or drag a file here · JPG, PNG, WebP, GIF</span>
        {imgErr && <span className="text-[10.5px] font-semibold text-red-600">{imgErr}</span>}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => takeImage(b.id, e.target.files?.[0])} />
      </label>
    );
    return (
      <figure className="m-0" style={{ textAlign: align }}>
        <img src={b.src} alt={b.alt || ""} style={{ width: widthPct + "%", display: "inline-block", borderRadius: 10 }} />
        {b.caption !== undefined && (
          <figcaption className="mt-1.5">
            <input value={b.caption || ""} onChange={(e) => patch(b.id, { caption: e.target.value })}
              placeholder="Add a caption (optional)"
              className="w-full border-0 bg-transparent text-center text-[11px] italic text-gray-500 outline-none placeholder:not-italic" style={{ textAlign: align }} />
          </figcaption>
        )}
      </figure>
    );
  };

  const renderBlock = (b) => {
    switch (b.type) {
      case "heading": return b.level === 1
        ? <input value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} placeholder="Heading"
            className="ll-display w-full border-0 bg-transparent text-[26px] font-bold tracking-tight outline-none" style={{ color: TITLE_INK }} />
        : <div className="border-b-2 pb-1" style={{ borderColor: accent + "33" }}>
            <input value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} placeholder="Heading"
              className="ll-display w-full border-0 bg-transparent text-[18px] font-semibold outline-none" />
          </div>;
      case "paragraph": return (
        <textarea value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })}
          placeholder="Write your summary or notes here…"
          rows={Math.max(2, (b.text || "").split("\n").length + Math.ceil((b.text || "").length / 95))}
          className="w-full resize-none border-0 bg-transparent text-[13.5px] leading-relaxed text-gray-600 outline-none" />
      );
      case "divider": return <hr className="border-gray-200" />;
      case "image": return renderImage(b);
      case "kpis": return renderKpis(b);
      case "chart": return b.mode === "trend" ? renderTrend(b) : renderBreakdown(b);
      case "table": return <div>{b.title && <div className="mb-2 text-[13px] font-semibold text-gray-700">{b.title}</div>}{renderTable(b)}</div>;
      case "customTable": return renderCustomTable(b);
      case "gbpReport": return renderGbpReport(b);
      case "bingReport": return renderProfileReport(b, "bing");
      case "appleReport": return renderProfileReport(b, "apple");
      case "rankReport": return renderRankReport(b);
      case "geoReport": return renderGeoReport(b);
      case "adsReport": return renderAdsReport(b);
      case "work": return renderWork(b);
      default: return null;
    }
  };

  /* ---- per-block settings panel ---- */
  const cmpSelect = () => null; // per-block compare retired — the Report Date Range drives every delta
;
  const colorPick = (b) => (
    <Labeled label="Color">
      <div className="flex items-center gap-1.5">
        {[...new Set([accent, ...ACCENTS.map((a) => a.hex)])].slice(0, 6).map((hx) => (
          <button key={hx} onClick={() => patch(b.id, { color: hx === accent ? null : hx })}
            className="h-6 w-6 rounded-full border-2"
            style={{ background: hx, borderColor: (b.color || accent) === hx ? "#18202F" : "transparent" }} />
        ))}
        <input type="color" value={b.color || accent} onChange={(e) => patch(b.id, { color: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-gray-200" />
      </div>
    </Labeled>
  );

  /* Locations of a ranking table: click a city to add it, click it again to
     take it out. No city chosen (or every one) is "All locations". */
  const rankCityPick = (b, tr) => {
    const locs = rankLocsOf(tr);
    const chosen = rankCityKeys(b, locs);
    const setKeys = (keys) => patch(b.id, keys.length && keys.length < locs.length
      ? { cities: keys, city: keys.length === 1 ? keys[0] : "all" }
      : { cities: [], city: "all" });
    const chip = (on) => (on ? { borderColor: accent, background: accent + "14", color: accent } : { borderColor: "#E5E7EB", color: "#6B7280" });
    return (
      <div className="sm:col-span-3">
        <Labeled label={locs.length > 1 ? "Locations (click a city to add it or take it out)" : "Locations"}>
          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            <button type="button" onClick={() => setKeys([])} aria-pressed={!chosen.length}
              className="rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold" style={chip(!chosen.length)}>
              All locations
            </button>
            {locs.map((l) => {
              const on = chosen.includes(l.key);
              return (
                <button key={l.key} type="button" aria-pressed={on}
                  onClick={() => setKeys(locs.map((x) => x.key).filter((k) => (k === l.key ? !on : chosen.includes(k))))}
                  className="rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold" style={chip(on)}>
                  {l.label}
                </button>
              );
            })}
          </div>
        </Labeled>
      </div>
    );
  };
  /* the City column is on by itself whenever the table covers more than one location */
  const rankColsPick = (b, tr) => {
    const rr = rankRowsFor(tr, b);
    /* a City choice that matches the automatic one is not kept, so the column
       goes on following the number of locations */
    const flip = (k, on) => patch(b.id, { [k]: k === "showCity" && !on === rr.multi ? null : !on });
    return (
    <Labeled label="Columns">
      <div className="flex flex-wrap gap-1.5">
        {[["showCity", "City", rr.showCity], ["showMap", "Map pack", b.showMap !== false], ["showAi", "AI Overview", b.showAi !== false]].map(([k, label, on]) => (
          <button key={k} type="button" aria-pressed={!!on} onClick={() => flip(k, on)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${on ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"}`}>{label}</button>
        ))}
      </div>
    </Labeled>
    );
  };

  const renderSettings = (b) => {
    if (b.type === "geoReport") {
      const cp = projOf(b.projectId);
      const reports = cp.project.geoGrid?.reports || [];
      const report = reports.find((r) => r.id === b.reportId) || reports[0];
      const site = report ? siteSnapshots(report, cp.project) : { on: [], off: [], biz: null };
      const snaps = site.on.length ? site.on : (report?.snapshots || []);
      const strays = site.on.length ? site.off : [];
      const kwList = report?.keywords || [];
      const selKw = b.keywords && b.keywords.length ? b.keywords : kwList;
      return (
        <div className="space-y-3">
          <Labeled label="Geo-grid report">
            <select value={b.reportId || report?.id || ""} onChange={(e) => patch(b.id, { reportId: e.target.value, snapId: undefined, baseId: undefined, keywords: undefined })} className={inputCls}>
              {reports.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.snapshots.length} snapshots)</option>)}
            </select>
            {report && site.biz?.name && <div className="mt-1 text-[10.5px] leading-snug text-gray-400">Location: {site.biz.name}</div>}
          </Labeled>
          {strays.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10.5px] leading-snug text-amber-800">
              {strays.length === 1 ? "1 scan" : `${strays.length} scans`} ({strays.map((s2) => new Date(s2.at).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })).join(", ")}) of this report {strays.length === 1 ? "was" : "were"} run around a different location and {strays.length === 1 ? "is" : "are"} left out here. Re-run the report in GBP Rank Tracking to get a current scan for this location.
            </div>
          )}
          <Labeled label="What to show">
            <Seg options={["change", "snapshot", "compare"]} value={b.mode || "change"} onChange={(v) => patch(b.id, { mode: v })} accent={accent} />
          </Labeled>
          <div className="text-[10.5px] leading-snug text-gray-400">
            {b.mode === "compare" ? "Compare two chosen snapshots (before → after)." : b.mode === "snapshot" ? "A single snapshot, no comparison." : "The latest snapshot with change vs the previous one."}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Labeled label={b.mode === "compare" ? "After snapshot" : "Snapshot"}>
              <select value={b.snapId || snaps[0]?.id || ""} onChange={(e) => patch(b.id, { snapId: e.target.value })} className={inputCls}>
                {snaps.map((s2) => <option key={s2.id} value={s2.id}>{new Date(s2.at).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}{s2.live ? "" : " (demo)"}</option>)}
              </select>
            </Labeled>
            {b.mode !== "snapshot" && (
              <Labeled label={b.mode === "compare" ? "Before snapshot" : "Compare against"}>
                <select value={b.baseId || ""} onChange={(e) => patch(b.id, { baseId: e.target.value || undefined })} className={inputCls}>
                  <option value="">{b.mode === "compare" ? "— pick —" : "auto (previous)"}</option>
                  {snaps.filter((s2) => s2.id !== (b.snapId || snaps[0]?.id)).map((s2) => <option key={s2.id} value={s2.id}>{new Date(s2.at).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}</option>)}
                </select>
              </Labeled>
            )}
          </div>
          <Labeled label={`Keywords to include (${selKw.length}/${kwList.length})`}>
            <div className="flex flex-wrap gap-1">
              {kwList.map((k) => {
                const on = selKw.includes(k);
                return (
                  <button key={k} onClick={() => {
                    const next = on ? selKw.filter((x) => x !== k) : [...selKw, k];
                    patch(b.id, { keywords: next.length === kwList.length ? undefined : next });
                  }} className="rounded-full border px-2 py-0.5 text-[10.5px] font-medium"
                    style={on ? { borderColor: accent, color: accent, background: accent + "0D" } : { borderColor: "#E5E7EB", color: "#6B7280" }}>{k}</button>
                );
              })}
            </div>
          </Labeled>
          <Labeled label="Map zoom">
            {/* whole Google zoom levels, like the map's own + / −: place names
                stay their normal size and each level in adds more of them */}
            {(() => { const mz = Math.round(b.mapZoom || 0); return (
              <div className="flex items-center gap-2">
                <button onClick={() => patch(b.id, { mapZoom: Math.max(-4, mz - 1) || undefined })} disabled={mz <= -4} title="Zoom out"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-[16px] font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-40">−</button>
                <span className="ll-mono min-w-[96px] rounded-lg bg-gray-50 px-2 py-1.5 text-center text-[11.5px] font-semibold text-gray-700">
                  {!mz ? "Auto fit" : `${mz > 0 ? "+" : "−"}${Math.abs(mz)} level${Math.abs(mz) === 1 ? "" : "s"}`}
                </span>
                <button onClick={() => patch(b.id, { mapZoom: Math.min(5, mz + 1) || undefined })} disabled={mz >= 5} title="Zoom in"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-[16px] font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-40">+</button>
                {!!mz && <button onClick={() => patch(b.id, { mapZoom: undefined })} className="text-[11px] font-semibold hover:underline" style={{ color: accent }}>Reset to auto fit</button>}
              </div>
            ); })()}
            <div className="mt-1 text-[10.5px] leading-snug text-gray-400">
              Applies to every map in this section. Auto fit shows the whole grid. Each step in doubles the scale and adds street and neighbourhood names (points near the edge may be cropped); each step out shows more of the surrounding area. The + / − buttons on a map do the same.
            </div>
          </Labeled>
        </div>
      );
    }
    if (b.type === "heading") return (
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><Labeled label="Text"><input value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} className={inputCls} /></Labeled></div>
        <Labeled label="Size"><Seg options={["H1", "H2"]} value={b.level === 1 ? "H1" : "H2"} onChange={(v) => patch(b.id, { level: v === "H1" ? 1 : 2 })} accent={accent} /></Labeled>
      </div>
    );
    if (b.type === "paragraph") return (
      <Labeled label="Text"><textarea value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} rows={3} className={inputCls} /></Labeled>
    );
    if (b.type === "image") return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px] font-semibold text-white" style={{ background: accent }}>
            {b.src ? "Replace image" : "Upload image"}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => takeImage(b.id, e.target.files?.[0])} />
          </label>
          {b.src && <button onClick={() => patch(b.id, { src: "", name: "", natW: 0, natH: 0 })}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-semibold text-gray-500 hover:text-red-500">Remove image</button>}
          {b.src && <span className="ll-mono text-[10px] text-gray-400">{b.name || "image"} · {b.natW}×{b.natH}px</span>}
        </div>
        {imgErr && <div className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">{imgErr}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="Width on the page"><Seg options={["full", "half", "third"]} value={b.width || "full"} onChange={(v) => patch(b.id, { width: v })} accent={accent} /></Labeled>
          <Labeled label="Alignment"><Seg options={["left", "center", "right"]} value={b.align || "center"} onChange={(v) => patch(b.id, { align: v })} accent={accent} /></Labeled>
        </div>
        <Labeled label="Caption (printed under the image)">
          <input value={b.caption || ""} onChange={(e) => patch(b.id, { caption: e.target.value })} placeholder="e.g. Before and after the homepage rebuild" className={inputCls} />
        </Labeled>
        <Labeled label="Alt text (accessibility)">
          <input value={b.alt || ""} onChange={(e) => patch(b.id, { alt: e.target.value })} placeholder="What the image shows" className={inputCls} />
        </Labeled>
      </div>
    );
    if (b.type === "kpis") return (
      <div className="space-y-3">
        <Labeled label="Metrics to show">
          <div className="grid grid-cols-2 gap-1.5">
            {Object.entries(KPIS).filter(([, d]) => d.show).map(([k, d]) => {
              const on = b.metrics.includes(k);
              return (
                <button key={k} onClick={() => patch(b.id, { metrics: on ? b.metrics.filter((m) => m !== k) : [...b.metrics, k] })}
                  className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-[12px]"
                  style={{ borderColor: on ? "#86EFAC" : "#E5E7EB", background: on ? "#F0FDF4" : "#fff" }}>
                  <CheckCircle2 size={13} style={{ color: on ? "#16A34A" : "#D1D5DB" }} /> {d.label}
                </button>
              );
            })}
          </div>
        </Labeled>
        {cmpSelect(b)}
      </div>
    );
    if (b.type === "chart" && b.mode === "trend") return (
      <div className="grid gap-3 sm:grid-cols-2">
        <Labeled label="Data">
          <select value={b.source} onChange={(e) => patch(b.id, { source: e.target.value })} className={inputCls + " bg-white"}>
            {Object.entries(TREND).filter(([, d]) => d.show).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
          </select>
        </Labeled>
        <Labeled label="Chart type"><Seg options={["area", "line", "bar"]} value={b.chartType} onChange={(v) => patch(b.id, { chartType: v })} accent={accent} /></Labeled>
        <Labeled label="Period"><Seg options={["6 mo", "13 mo"]} value={b.months === 6 ? "6 mo" : "13 mo"} onChange={(v) => patch(b.id, { months: v === "6 mo" ? 6 : 13 })} accent={accent} /></Labeled>
        {colorPick(b)}
        <div className="sm:col-span-2"><Labeled label="Custom title (optional)"><input value={b.title || ""} onChange={(e) => patch(b.id, { title: e.target.value })} className={inputCls} placeholder="Leave empty for default" /></Labeled></div>
      </div>
    );
    if (b.type === "chart") return (
      <div className="grid gap-3 sm:grid-cols-2">
        <Labeled label="Data">
          <select value={b.source} onChange={(e) => patch(b.id, { source: e.target.value })} className={inputCls + " bg-white"}>
            {Object.entries(BREAKDOWN).filter(([, d]) => d.show).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
          </select>
        </Labeled>
        <Labeled label="Chart type"><Seg options={["pie", "donut", "bar"]} value={b.chartType} onChange={(v) => patch(b.id, { chartType: v })} accent={accent} /></Labeled>
        {colorPick(b)}
        <div className="sm:col-span-2"><Labeled label="Custom title (optional)"><input value={b.title || ""} onChange={(e) => patch(b.id, { title: e.target.value })} className={inputCls} placeholder="Leave empty for default" /></Labeled></div>
      </div>
    );
    if (b.type === "table") return (
      <div className="grid gap-3 sm:grid-cols-3">
        <Labeled label="Data table">
          <select value={b.kind} onChange={(e) => patch(b.id, { kind: e.target.value })} className={inputCls + " bg-white"}>
            {Object.entries(TABLE_KINDS).filter(([, d]) => d.show).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
          </select>
        </Labeled>
        {b.kind === "rank" ? (
          <>
            <Labeled label="Keywords ranked in">
              <select value={b.limit || "all"} onChange={(e) => patch(b.id, { limit: e.target.value })} className={inputCls + " bg-white"}>
                {RANK_TIERS.map((n) => <option key={n} value={n}>Top {n} positions</option>)}
                <option value="all">All keywords</option>
              </select>
            </Labeled>
            {rankColsPick(b, tracking)}
            {rankCityPick(b, tracking)}
          </>
        ) : (
          <>
            <Labeled label="Rows to show">
              {b.kind === "gscQueries" || b.kind === "opportunities" ? (
                <select value={b.limit || "all"} onChange={(e) => patch(b.id, { limit: e.target.value })} className={inputCls + " bg-white"}>
                  {/* a report saved with one of the old sizes keeps it */}
                  {b.limit && b.limit !== "all" && +b.limit % 10 !== 0 && <option value={b.limit}>Top {b.limit}</option>}
                  {[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => <option key={n} value={n}>Top {n}</option>)}
                  <option value="all">{b.kind === "gscQueries" ? "All queries" : "All rows"} (up to {GSC_ALL_CAP.toLocaleString("en")})</option>
                </select>
              ) : (
                <select value={b.limit || "all"} onChange={(e) => patch(b.id, { limit: e.target.value })} className={inputCls + " bg-white"}>
                  {[3, 5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>Top {n}</option>)}
                  <option value="all">All rows</option>
                </select>
              )}
            </Labeled>
            {b.kind === "gscQueries" && (
              <>
                <Labeled label="Sort by">
                  <select value={b.qSort || "clicks"} onChange={(e) => patch(b.id, { qSort: e.target.value })} className={inputCls + " bg-white"}>
                    <option value="clicks">Most clicks</option>
                    <option value="impressions">Most impressions</option>
                    <option value="ctr">Highest CTR</option>
                    <option value="position">Best position</option>
                  </select>
                </Labeled>
                <Labeled label="Clicks">
                  <select value={b.qClicks || "any"} onChange={(e) => patch(b.id, { qClicks: e.target.value })} className={inputCls + " bg-white"}>
                    <option value="any">All queries</option>
                    <option value="1">Only queries with clicks</option>
                    <option value="5">5 clicks or more</option>
                    <option value="10">10 clicks or more</option>
                    <option value="0">Only queries with no clicks</option>
                  </select>
                </Labeled>
                <Labeled label="Position">
                  <select value={b.qPos || "any"} onChange={(e) => patch(b.id, { qPos: e.target.value })} className={inputCls + " bg-white"}>
                    <option value="any">Any position</option>
                    <option value="3">Top 3</option>
                    <option value="10">Top 10 (page one)</option>
                    <option value="20">Top 20</option>
                    <option value="11-20">11 to 20 (page two)</option>
                    <option value="21+">Below 20</option>
                  </select>
                </Labeled>
                <Labeled label="Columns">
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => patch(b.id, { showCtr: !b.showCtr })}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${b.showCtr ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"}`}>CTR</button>
                  </div>
                </Labeled>
                <div className="sm:col-span-3">
                  <Labeled label="Leave out queries containing (optional, comma separated)">
                    <input value={b.qHide || ""} onChange={(e) => patch(b.id, { qHide: e.target.value })} className={inputCls} placeholder="e.g. the brand name, jobs, login" />
                  </Labeled>
                </div>
              </>
            )}
            {cmpSelect(b)}
          </>
        )}
        <div className="sm:col-span-3"><Labeled label="Custom title (optional)"><input value={b.title || ""} onChange={(e) => patch(b.id, { title: e.target.value })} className={inputCls} /></Labeled></div>
      </div>
    );
    if (b.type === "customTable") return (
      <div className="space-y-3">
        <Labeled label="Paste from Excel / Google Sheets">
          <textarea value={b.raw || ""} onChange={(e) => patch(b.id, { raw: e.target.value })}
            onPaste={(e) => { e.preventDefault(); patch(b.id, { raw: e.clipboardData.getData("text") }); }}
            rows={5} className={"ll-mono " + inputCls}
            placeholder={"Copy cells in your spreadsheet, then paste here.\nColumns stay aligned automatically (tab-separated)."} />
        </Labeled>
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="First row is a header"><Seg options={["Yes", "No"]} value={b.hasHeader ? "Yes" : "No"} onChange={(v) => patch(b.id, { hasHeader: v === "Yes" })} accent={accent} /></Labeled>
          <Labeled label="Table title (optional)"><input value={b.title || ""} onChange={(e) => patch(b.id, { title: e.target.value })} className={inputCls} /></Labeled>
        </div>
      </div>
    );
    if (b.type === "work") {
      const rec = records.find((r) => r.id === b.recordId);
      const exCl = new Set(b.excludedChecklists || []);
      const exT = new Set(b.excludedTasks || []);
      const toggleCl = (id) => { const n = new Set(exCl); n.has(id) ? n.delete(id) : n.add(id); patch(b.id, { excludedChecklists: [...n] }); };
      const toggleT = (id) => { const n = new Set(exT); n.has(id) ? n.delete(id) : n.add(id); patch(b.id, { excludedTasks: [...n] }); };
      return (
        <div className="space-y-3">
          <Labeled label="Record">
            <select value={b.recordId || ""} onChange={(e) => patch(b.id, { recordId: e.target.value, excludedChecklists: [], excludedTasks: [] })} className={inputCls + " bg-white"}>
              <option value="">Choose a record…</option>
              {records.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Labeled>
          {rec && (
            <Labeled label="Include / exclude checklists & tasks">
              <div className="space-y-2">
                {rec.checklists.map((c) => (
                  <div key={c.id} className="rounded-xl border border-gray-100 p-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-gray-800">
                      <input type="checkbox" checked={!exCl.has(c.id)} onChange={() => toggleCl(c.id)} className="h-4 w-4 rounded" style={{ accentColor: accent }} />
                      {c.name}
                    </label>
                    {!exCl.has(c.id) && (
                      <div className="mt-1.5 space-y-1 pl-6">
                        {c.tasks.map((t) => (
                          <label key={t.id} className="flex cursor-pointer items-center gap-2 text-[12px] text-gray-600">
                            <input type="checkbox" checked={!exT.has(t.id)} onChange={() => toggleT(t.id)} className="h-3.5 w-3.5 rounded" style={{ accentColor: accent }} />
                            <span style={{ textDecoration: t.completedAt ? "line-through" : "none", opacity: t.completedAt ? 0.7 : 1 }}>{t.title}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {rec.checklists.length === 0 && <div className="text-[12px] text-gray-400">This record has no checklists yet.</div>}
              </div>
            </Labeled>
          )}
        </div>
      );
    }
    if (b.type === "adsReport") return (
      <div className="grid gap-3 sm:grid-cols-3">
        <Labeled label="Project">
          <select value={b.projectId} onChange={(e) => patch(b.id, { projectId: e.target.value })} className={inputCls + " bg-white"}>
            {clientProjects.filter((cp) => (cp.project.ads?.campaigns || []).length).map((cp) => <option key={cp.project.id} value={cp.project.id}>{cp.project.name}</option>)}
          </select>
        </Labeled>
        <Labeled label="Platform">
          <select value={b.platform || "all"} onChange={(e) => patch(b.id, { platform: e.target.value })} className={inputCls + " bg-white"}>
            <option value="all">All platforms</option>
            {Object.entries(AD_PLATFORMS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
        </Labeled>
        <Labeled label="Campaign table">
          <Seg options={["Show", "Hide"]} value={b.showTable === false ? "Hide" : "Show"} onChange={(v) => patch(b.id, { showTable: v === "Show" })} accent={accent} />
        </Labeled>
        <Labeled label="Rows to show">
          <select value={b.limit || "10"} onChange={(e) => patch(b.id, { limit: e.target.value })} className={inputCls + " bg-white"}>
            {[3, 5, 10, 15, 20].map((n) => <option key={n} value={n}>Top {n}</option>)}
            <option value="all">All campaigns</option>
          </select>
        </Labeled>
        <div className="sm:col-span-2">{colorPick(b)}</div>
      </div>
    );
    if (b.type === "gbpReport" || b.type === "rankReport") return (
      <div className="grid gap-3 sm:grid-cols-3">
        <Labeled label="Project">
          <select value={b.projectId} onChange={(e) => patch(b.id, { projectId: e.target.value })} className={inputCls + " bg-white"}>
            {clientProjects.map((cp) => <option key={cp.project.id} value={cp.project.id}>{cp.project.name}</option>)}
          </select>
        </Labeled>
        {b.type === "gbpReport" ? (
          <>
            {cmpSelect(b)}
            <Labeled label="Top search terms">
              <Seg options={["Show", "Hide"]} value={b.showTerms === false ? "Hide" : "Show"} onChange={(v) => patch(b.id, { showTerms: v === "Show" })} accent={accent} />
            </Labeled>
          </>
        ) : (
          <>
            <Labeled label="Keywords ranked in">
              <select value={b.limit || "10"} onChange={(e) => patch(b.id, { limit: e.target.value })} className={inputCls + " bg-white"}>
                {RANK_TIERS.map((n) => <option key={n} value={n}>Top {n} positions</option>)}
                <option value="all">All keywords</option>
              </select>
            </Labeled>
            <Labeled label="Show">
              <Seg options={["Both", "Summary", "Keywords"]}
                value={b.show === "summary" ? "Summary" : b.show === "keywords" ? "Keywords" : "Both"}
                onChange={(v) => patch(b.id, { show: v === "Both" ? "both" : v.toLowerCase() })} accent={accent} />
            </Labeled>
            {rankCityPick(b, projOf(b.projectId)?.tracking)}
            <div className="sm:col-span-3">{rankColsPick(b, projOf(b.projectId)?.tracking)}</div>
            <div className="sm:col-span-3">
              <Labeled label="Summary counters — how many keywords rank inside each position band">
                <div className="flex flex-wrap gap-1.5">
                  {[3, 5, 10, 20, 30, 50, 100].map((n) => {
                    const on = (Array.isArray(b.tiers) && b.tiers.length ? b.tiers : [3, 10, 20]).includes(n);
                    return (
                      <button key={n} onClick={() => {
                        const cur = Array.isArray(b.tiers) && b.tiers.length ? b.tiers : [3, 10, 20];
                        patch(b.id, { tiers: (on ? cur.filter((x) => x !== n) : [...cur, n]).sort((x, y) => x - y) });
                      }} className="rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold"
                        style={on ? { borderColor: accent, background: accent + "14", color: accent } : { borderColor: "#E5E7EB", color: "#6B7280" }}>
                        Top {n}
                      </button>
                    );
                  })}
                  <button onClick={() => patch(b.id, { showAvg: b.showAvg === false })}
                    className="rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold"
                    style={b.showAvg === false ? { borderColor: "#E5E7EB", color: "#6B7280" } : { borderColor: accent, background: accent + "14", color: accent }}>
                    Avg. position
                  </button>
                </div>
              </Labeled>
            </div>
          </>
        )}
        <div className="sm:col-span-3">{colorPick(b)}</div>
      </div>
    );
    return null;
  };

  /* ---- block library ---- */
  const LIB_COMMON = [
    { label: "Heading", icon: Type, make: () => ({ type: "heading", text: "New heading", level: 2 }) },
    { label: "Paragraph", icon: AlignLeft, make: () => ({ type: "paragraph", text: "" }) },
    { label: "Paste table (Excel)", icon: ClipboardPaste, make: () => ({ type: "customTable", raw: "", hasHeader: true }) },
    { label: "Image (upload)", icon: ImageIcon, make: () => ({ type: "image", src: "", caption: "", alt: "", width: "full", align: "center" }) },
    { label: "Divider", icon: Minus, make: () => ({ type: "divider" }) },
  ];
  /* each performance section lists what it can show for THIS project, so a
     specific KPI, trend, breakdown or table is one click away instead of
     "add the default, then hunt for it in the gear" */
  const [libOpen, setLibOpen] = useState({});
  const LIB_PERF = [
    { label: "KPI cards", icon: LayoutDashboard, make: () => ({ type: "kpis", metrics: Object.keys(KPIS).filter((k) => KPIS[k].show).slice(0, 4) }),
      items: Object.entries(KPIS).filter(([, d]) => d.show).map(([k, d]) => ({ key: k, label: d.label, tag: d.src, make: () => ({ type: "kpis", metrics: [k] }) })) },
    { label: "Trend chart", icon: Activity, make: () => ({ type: "chart", mode: "trend", source: Object.keys(TREND).find((k) => TREND[k].show), chartType: "area", months: 13 }),
      items: Object.entries(TREND).filter(([, d]) => d.show).map(([k, d]) => ({ key: k, label: d.label, make: () => ({ type: "chart", mode: "trend", source: k, chartType: "area", months: 13 }) })) },
    { label: "Pie / breakdown", icon: PieIcon, make: () => ({ type: "chart", mode: "breakdown", source: Object.keys(BREAKDOWN).find((k) => BREAKDOWN[k].show), chartType: "pie" }),
      items: Object.entries(BREAKDOWN).filter(([, d]) => d.show).map(([k, d]) => ({ key: k, label: d.label, make: () => ({ type: "chart", mode: "breakdown", source: k, chartType: "pie" }) })) },
    { label: "Data table", icon: Table2, make: () => ({ type: "table", kind: Object.keys(TABLE_KINDS).find((k) => TABLE_KINDS[k].show) }),
      items: Object.entries(TABLE_KINDS).filter(([, d]) => d.show).map(([k, d]) => ({ key: k, label: d.label, make: () => ({ type: "table", kind: k, ...(k === "rank" ? { limit: "10" } : {}) }) })) },
  ];
  const LIB_WORK = [
    { label: "Work record (tasks)", icon: ListTodo, make: () => ({ type: "work", recordId: records[0]?.id || "", excludedChecklists: [], excludedTasks: [] }) },
  ];
  const importLastMonthWork = () => {
    const monthAgo = Date.now() - 31 * 864e5;
    const recent = records.filter((r) => (r.updatedAt || r.createdAt || 0) >= monthAgo || (r.completedAt || 0) >= monthAgo);
    const use = recent.length ? recent : records;
    if (!use.length) return;
    addMany([
      { type: "heading", text: `Work completed — ${new Date().toLocaleDateString("en", { month: "long", year: "numeric" })}`, level: 2 },
      ...use.map((r) => ({ type: "work", recordId: r.id, excludedChecklists: [], excludedTasks: [] })),
    ]);
  };
  const LIB = template === "work" ? [...LIB_WORK, ...LIB_COMMON] : [...LIB_PERF, ...LIB_COMMON];

  return (
    <div className={`ll-root ${dark ? "ll-dark" : ""} min-h-screen bg-[#EDEFF3]`}>
      <style>{FONT_CSS}</style>
      <style>{`
        @media print {
          @page { size: A4; margin: 0; }
          html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
          /* render every background/color faithfully (map rank bubbles, chips, cards) */
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .rb-outer { display: block !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; gap: 0 !important; }
          /* the editor's A4 pages map one-to-one onto printed pages — each carries
             its own brand header + page number */
          .rb-a4page { width: 210mm !important; height: 296.5mm !important; min-height: 0 !important; max-height: 296.5mm !important;
            overflow: hidden !important; box-shadow: none !important; border-radius: 0 !important;
            margin: 0 !important; page-break-after: always; break-after: page; page-break-inside: avoid; break-inside: avoid; }
          .rb-a4page .rb-pbody { min-height: 0 !important; overflow: hidden !important; }
          /* the rare page that is taller than a sheet (an undividable block):
             let it flow across sheets instead of clipping it */
          .rb-a4page.rb-over { height: auto !important; max-height: none !important; min-height: 296mm !important; overflow: visible !important;
            page-break-inside: auto; break-inside: auto; }
          .rb-a4page.rb-over .rb-pbody { overflow: visible !important; }
          .rb-a4page:last-of-type { page-break-after: auto; break-after: auto; }
          .rb-cover { width: 210mm !important; height: 296.5mm !important; overflow: hidden !important; box-shadow: none !important; border-radius: 0 !important; margin: 0 !important; }
          /* box-shadows rasterize as dark smudges in print — none anywhere */
          .rb-a4page *, .rb-cover * { box-shadow: none !important; text-shadow: none !important; }
          /* compact geo cards: two keyword snapshots per A4 page */
          /* Keep a section whole on one page — but ONLY when it can fit one.
             A block taller than a sheet cannot honour this, and the browser
             responds by shunting it to a fresh sheet and leaving the rest of
             the current one blank. Oversized blocks opt out and break normally;
             their rows and header are handled by the rules below. */
          .rb-block { break-inside: avoid; page-break-inside: avoid; }
          .rb-block.rb-tall { break-inside: auto; page-break-inside: auto; }
          /* a divided table repeats its header on each sheet and never splits
             through the middle of a row */
          .rb-block thead { display: table-header-group; }
          .rb-block tr, .rb-block img, .rb-block figure { break-inside: avoid; page-break-inside: avoid; }
          /* the page box must never be TALLER than the sheet it prints on:
             at exactly 297mm any rounding at the printer's DPI spills a hairline
             onto the next sheet, which then reads as a blank page */
          .gg-page { break-inside: avoid; page-break-inside: avoid; }
          /* charts scale to the page; map tiles (256px, absolutely positioned) must NOT be constrained */
          .recharts-wrapper, .recharts-surface { max-width: 100% !important; }
        }
      `}</style>

      {/* builder top bar */}
      <div className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-5 py-3">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-[12.5px] font-medium text-gray-600 hover:border-gray-300">
            <ArrowLeft size={14} /> Back
          </button>
          <div className="flex items-center gap-2">
            <FileTextIcon size={16} style={{ color: accent }} />
            <span className="ll-display text-[15px] font-semibold">Report builder</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-gray-400">Accent</span>
            <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-6 w-9 cursor-pointer rounded border border-gray-200" />
          </div>
          <button onClick={() => setBrandPanel((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
            style={brandPanel ? { background: accent + "14", borderColor: accent + "44", color: accent } : { borderColor: "#E5E7EB", color: "var(--chip-fg, #6B7280)", background: "var(--chip-bg, #fff)" }}>
            <Palette size={14} /> Branding
          </button>
          <DarkToggle dark={dark} setDark={setDark} />
          {onSaveTemplate && (
            <button onClick={async () => { const n = await askInput({ title: "Save as template", message: "Save these sections as a reusable template.", value: title.replace(project.name + " — ", "") + " template", placeholder: "Template name", confirmLabel: "Save template" }); if (n) { onSaveTemplate({ name: n, blocks }); setSaved("template"); setTimeout(() => setSaved(null), 2000); } }}
              className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[12.5px] font-medium text-gray-600 hover:border-gray-300">
              <Copy size={14} /> Save as template
            </button>
          )}
          {onSave && (
            <button onClick={() => { onSave({ name: title, blocks, accent, cmp, range }); setSaved("report"); setTimeout(() => setSaved(null), 2000); }}
              className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
              style={{ borderColor: accent + "55", color: accent, background: accent + "0D" }}>
              <CheckCircle2 size={14} /> {saved === "report" ? "Saved ✓" : "Save report"}
            </button>
          )}
          <button onClick={downloadPdf} className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-white" style={{ background: accent }}>
            <Upload size={14} className="rotate-180" /> Download PDF
          </button>
        </div>
      </div>

      {brandPanel && (
        <div className="no-print ll-fade border-b border-gray-200 bg-white px-5 py-4">
          <div className="mx-auto flex max-w-6xl flex-wrap items-start gap-6">
            <Labeled label="Show brand header">
              <Seg options={["On", "Off"]} value={showBrand ? "On" : "Off"} onChange={(v) => setShowBrand(v === "On")} accent={accent} />
            </Labeled>
            <Labeled label="Report branding">
              <div className="flex rounded-lg border border-gray-200 p-0.5">
                {[
                  { key: "agency", label: agencyBrand.name },
                  ...(wlBrand ? [{ key: "wl", label: `White label — ${wlBrand.name}` }] : []),
                  { key: "custom", label: "Custom brand" },
                ].map((o) => (
                  <button key={o.key} onClick={() => setBrandMode(o.key)}
                    className="rounded-md px-3 py-1.5 text-[12.5px] font-medium"
                    style={brandMode === o.key ? { background: accent, color: "#fff" } : { color: "var(--chip-fg, #4B5563)" }}>
                    {o.label}
                  </button>
                ))}
              </div>
            </Labeled>
            {brandMode === "custom" && (
              <>
                <Labeled label="Custom brand name">
                  <input value={customBrand.name} onChange={(e) => setCustomBrand((c) => ({ ...c, name: e.target.value }))}
                    placeholder="e.g. Northstar Digital" className={inputCls + " w-52"} />
                </Labeled>
                <Labeled label="Custom brand logo">
                  <LogoUpload value={customBrand.logo} onChange={(logo) => setCustomBrand((c) => ({ ...c, logo }))} label="Upload logo" />
                </Labeled>
              </>
            )}
            <Labeled label='"Prepared for" line'>
              <input value={preparedFor} onChange={(e) => setPreparedFor(e.target.value)} className={inputCls + " w-52"} />
            </Labeled>
            <Labeled label="A4 cover page">
              <Seg options={["On", "Off"]} value={showCover ? "On" : "Off"} onChange={(v) => setShowCover(v === "On")} accent={accent} />
            </Labeled>
            {showCover && (
              <>
                <Labeled label="Cover — business name">
                  <input value={coverBusiness} onChange={(e) => setCoverBusiness(e.target.value)} className={inputCls + " w-52"} />
                </Labeled>
                <Labeled label="Cover — business address">
                  <input value={coverAddress} onChange={(e) => setCoverAddress(e.target.value)} placeholder="123 Main St, City" className={inputCls + " w-52"} />
                </Labeled>
                <Labeled label="Cover — report duration">
                  <input value={coverDuration} onChange={(e) => { setCoverDurationEdited(true); setCoverDuration(e.target.value); }} className={inputCls + " w-52"} />
                </Labeled>
                <Labeled label="Cover — customer logo / icon">
                  <LogoUpload value={coverLogo} onChange={setCoverLogo} label="Upload customer logo" />
                </Labeled>
              </>
            )}
          </div>
        </div>
      )}

      <div className="rb-outer mx-auto flex max-w-6xl gap-5 p-5">
        {/* report page */}
        <div className="min-w-0 flex-1 print-full">
          {showCover && (
            <div className="rb-cover mx-auto mb-5 flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm"
              style={{ width: 794, height: 1123, pageBreakAfter: "always" }}>
              {/* top band — bigger branding */}
              <div className="flex items-center justify-between px-10 pt-10">
                <div className="flex items-center gap-3.5">
                  <BrandMark name={brand.name} logo={brand.logo} accent={brand.accent || accent} size="xl" />
                  <div className="ll-display text-[26px] font-bold leading-tight tracking-tight">{brand.name}</div>
                </div>
                <input value={coverBadge} onChange={(e) => setCoverBadge(e.target.value)} size={Math.max(6, coverBadge.length)}
                  className="rounded-full border-0 px-3 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wider outline-none"
                  style={{ background: accent + "14", color: accent }} />
              </div>
              {/* center — every text editable in place */}
              <div className="flex flex-1 flex-col justify-center px-10">
                <div className="mb-3 h-1.5 w-16 rounded-full" style={{ background: accent }} />
                <textarea value={title} onChange={(e) => setTitle(e.target.value)} rows={Math.max(1, Math.ceil(title.length / 26))}
                  className="ll-display w-full resize-none border-0 bg-transparent text-[36px] font-bold leading-tight tracking-tight outline-none"
                  style={{ color: TITLE_INK }} />
                <div className="mt-8 flex items-center gap-3.5">
                  <label className="group relative cursor-pointer" title="Click to change the customer logo">
                    {coverLogo
                      ? <img src={coverLogo} alt="customer logo" className="h-12 w-12 rounded-xl border border-gray-200 object-cover" />
                      : <ProjectMark project={project} size="md" />}
                    <span className="no-print absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-gray-200 bg-white p-0.5 text-gray-400 opacity-0 group-hover:opacity-100">
                      <Upload size={9} />
                    </span>
                    <input type="file" accept="image/*" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => setCoverLogo(r.result); r.readAsDataURL(f); }} />
                  </label>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Prepared for</div>
                    <input value={coverBusiness} onChange={(e) => setCoverBusiness(e.target.value)}
                      className="ll-display w-full border-0 bg-transparent text-[20px] font-semibold leading-tight outline-none" />
                    <div className="flex items-center gap-1 text-[12px] text-gray-400">
                      <MapPin size={11} className="shrink-0" />
                      <input value={coverAddress} onChange={(e) => setCoverAddress(e.target.value)} placeholder="Business address…"
                        className="w-full border-0 bg-transparent text-[12px] text-gray-400 outline-none" />
                    </div>
                    <div className="flex items-center gap-1 text-[12px] text-gray-400">
                      <Globe size={11} className="shrink-0" />
                      <input value={coverSite} onChange={(e) => setCoverSite(e.target.value)} placeholder="website.com"
                        className="ll-mono w-full border-0 bg-transparent text-[11.5px] text-gray-400 outline-none" />
                    </div>
                  </div>
                </div>
              </div>
              {/* bottom band */}
              <div className="flex items-end justify-between border-t px-10 py-7" style={{ borderColor: accent + "22" }}>
                <div>
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Reporting period</div>
                  <input value={coverDuration} onChange={(e) => { setCoverDurationEdited(true); setCoverDuration(e.target.value); }}
                    className="ll-mono w-56 border-0 bg-transparent text-[13px] font-semibold text-gray-700 outline-none" />
                </div>
                <div className="text-right">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Issued</div>
                  <div className="ll-mono text-[13px] font-semibold text-gray-700">{today}</div>
                </div>
              </div>
            </div>
          )}
          {/* the hidden sample the paginator measures row geometry from: same
              renderer, same width, a fixed few rows, never visible and never
              part of the page flow */}
          <div ref={probeRef} aria-hidden="true" className="no-print"
            style={{ position: "absolute", left: -99999, top: 0, width: PAGE_W, visibility: "hidden", pointerEvents: "none", height: 0, overflow: "hidden" }}>
            {/* the wrapper chain is copied from the real page on purpose: the
                measured row height and header height are only usable if the
                sample lays out at exactly the same width, inside exactly the
                same boxes, as the block it stands in for */}
            <div className="rb-pbody flex-1 px-8 pt-4">
              <div className="space-y-1">
                {probeBlocks.map((b) => (
                  <div key={b.id + "-first"} data-probe-first={b.id} className="rb-block group relative rounded-xl px-2 py-2">
                    {/* a FIRST part also carries the block's own summary — the
                        rank section's chips, for instance — so its overhead is
                        larger than a continuation's and must be measured too */}
                    {renderBlock({ ...b, _rowFrom: 0, _rowTo: PROBE_ROWS, _part: 0, _more: true, _probe: true })}
                  </div>
                ))}
                {probeBlocks.map((b) => (
                  <div key={b.id} data-probe={b.id} className="rb-block group relative rounded-xl px-2 py-2">
                    {/* measured as a MIDDLE part: it carries both the "continued" heading and
                        the "continues on the next page" line, so the overhead can only
                        ever be over-estimated, never under — under-estimating is what
                        pushes a page past A4 and costs an extra sheet */}
                    {renderBlock({ ...b, _rowFrom: 0, _rowTo: totalRowsOf(b), _part: 1, _more: true, _probe: true })}
                  </div>
                ))}
              </div>
            </div>
          </div>
          {pages.map((pageBlocks, pi) => (
            <div key={pi} className={"rb-a4page mx-auto mb-5 flex flex-col rounded-2xl bg-white shadow-sm" + (overSet.has(pi) ? " rb-over" : "")}
              style={{ minHeight: PAGE_H, width: PAGE_W }}>
              {showBrand && <PageHeader />}
              <div className="rb-pbody flex-1 px-8 pt-4">
                {pi === 0 && (
                  <input value={title} onChange={(e) => setTitle(e.target.value)}
                    className="rb-ptitle ll-display mb-4 w-full border-0 bg-transparent text-[24px] font-bold tracking-tight outline-none"
                    style={{ color: TITLE_INK }} />
                )}
                <div className="space-y-1">
                  {pageBlocks.map((b) => {
                    /* A block divided across pages renders as parts whose ids
                       are "<blockId>#<n>". Every toolbar action, and the
                       settings panel, must act on the REAL block — targeting a
                       part id silently does nothing, which is what made a
                       divided section impossible to delete, move or edit. */
                    const src = b._srcId || b.id;
                    const srcBlock = blocks.find((x) => x.id === src) || b;
                    const i = blocks.findIndex((x) => x.id === src);
                    return (
                      <div key={b.id} ref={attachBlockRef(b.id)} data-block={b.id} data-est={b._est || undefined}
                        className={"rb-block group relative rounded-xl px-2 py-2 hover:bg-gray-50/80" + (tallBlocks.has(b._srcId || b.id) ? " rb-tall" : "")}
                        style={flashId === src ? { boxShadow: `0 0 0 2px ${accent}`, background: accent + "0A", transition: "box-shadow .3s" } : {}}>
                        {/* hover toolbar */}
                        <div className="no-print absolute -top-2.5 right-2 z-10 flex items-center gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5 shadow-sm opacity-50 transition-opacity group-hover:opacity-100">
                          <button onClick={() => move(src, -1)} disabled={i <= 0} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"><ChevronUp size={13} /></button>
                          <button onClick={() => move(src, 1)} disabled={i < 0 || i === blocks.length - 1} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"><ChevronDown size={13} /></button>
                          <button onClick={() => patch(src, { pageBreak: !srcBlock.pageBreak })} title={srcBlock.pageBreak ? "Remove page break — flow naturally" : "Move this section to the next page"}
                            className="rounded-md p-1 hover:bg-gray-100" style={{ color: srcBlock.pageBreak ? accent : "#9CA3AF" }}><ArrowDownRight size={13} /></button>
                          <button onClick={() => setOpenId(openId === src ? null : src)} className="rounded-md p-1 hover:bg-gray-100" style={{ color: openId === src ? accent : "#9CA3AF" }}><Settings2 size={13} /></button>
                          <button onClick={() => duplicate(src)} className="rounded-md p-1 text-gray-400 hover:bg-gray-100"><Copy size={13} /></button>
                          <button onClick={() => remove(src)} className="rounded-md p-1 text-gray-400 hover:bg-red-50 hover:text-red-500"><Trash2 size={13} /></button>
                        </div>
                        {srcBlock.pageBreak && !b._part && (
                          <div className="no-print mb-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: accent }}>
                            <ArrowDownRight size={9} /> starts on a new page
                          </div>
                        )}
                        {/* settings pop up ANCHORED UNDER THE EDIT ICON — they
                            float over the section instead of pushing it down,
                            so editing a tall block never means scrolling to
                            the end of it. Toggled by the same gear icon. */}
                        {openId === src && b.type !== "divider" && (
                          <div className="no-print ll-fade absolute right-2 top-6 z-20 max-h-[65vh] w-[min(420px,calc(100%-1rem))] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xl">
                            <div className="mb-2 flex items-center justify-between gap-2 border-b border-gray-100 pb-1.5">
                              <span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Edit section</span>
                              <button onClick={() => setOpenId(null)} title="Close" className="rounded p-0.5 text-gray-400 hover:bg-gray-100"><X size={13} /></button>
                            </div>
                            {renderSettings(srcBlock)}
                          </div>
                        )}
                        <BlockBoundary kind={b.type === "table" ? `${b.type} · ${b.kind}` : b.type}>{renderBlock(b)}</BlockBoundary>
                      </div>
                    );
                  })}
                  {blocks.length === 0 && pi === 0 && (
                    <div className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-[13px] text-gray-400">
                      Empty report — add blocks from the panel on the right.
                    </div>
                  )}
                </div>
              </div>
              <div className="rb-pfoot flex items-center justify-between border-t border-gray-100 px-8 py-2.5 text-[10.5px] text-gray-400">
                <span>{brand.name} · {title}</span>
                <span className="ll-mono">Page {pi + 1 + (showCover ? 1 : 0)} of {pages.length + (showCover ? 1 : 0)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* block library rail — organized by data source */}
        <div className="no-print w-60 shrink-0">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] space-y-3 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-3">
            {/* ---- Report Date Range: drives every auto data block ---- */}
            <div className="rounded-xl border p-2.5" style={{ borderColor: accent + "44", background: accent + "07" }}>
              <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
                <Calendar size={12} style={{ color: accent }} />
                <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-500">Report Date Range</span>
              </div>
              <select value={range.preset}
                onChange={(e) => {
                  const key = e.target.value;
                  const def = RANGE_PRESETS.find(([k]) => k === key);
                  if (def && def[2]) { const [s2, e2] = def[2](); setRange({ preset: key, start: isoD(s2), end: isoD(e2) }); }
                  else setRange((r) => ({ ...r, preset: "custom" }));
                }}
                className="mb-1.5 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11.5px] font-semibold text-gray-700">
                {RANGE_PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              {range.preset === "custom" && (
                <div className="mb-1.5 grid grid-cols-2 gap-1.5">
                  <input type="date" value={range.start} min={isoD(earliestD)} max={range.end}
                    onChange={(e) => e.target.value && setRange((r) => ({ ...r, start: e.target.value }))}
                    className="ll-mono rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-[10px]" />
                  <input type="date" value={range.end} min={range.start} max={isoD(todayD)}
                    onChange={(e) => e.target.value && setRange((r) => ({ ...r, end: e.target.value }))}
                    className="ll-mono rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-[10px]" />
                </div>
              )}
              <div className="px-0.5 text-[9.5px] leading-relaxed text-gray-400">
                <b className="text-gray-600">{rangeLabel}</b> · {lenDays}d{hasPrev ? <> · deltas vs <b className="text-gray-600">{prevLabel}</b></> : " · no earlier data to compare"}
                <br />Work records &amp; geo-grid sections stay manual.
              </div>
              {/* where the numbers come from — never leave zeros unexplained */}
              {isReal && (
                <div className="mt-1.5 rounded-lg px-2 py-1.5 text-[9.5px] leading-relaxed"
                  style={gsc?.cur ? { background: "#ECFDF5", color: "#065F46" } : { background: "#FFFBEB", color: "#92400E" }}>
                  {gscBusy ? <>Loading Search Console for this exact window…</>
                    : gsc?.cur ? <>
                        <b>Live Search Console</b> for {rangeLabel} — clicks, impressions, CTR and position are the real numbers for these dates.
                        {gsc.siteUsed && <><br />Read from <b>{gsc.siteUsed}</b> — the property saved on this project ({gsc.siteRequested}) isn't readable by the connected account, so the verified property for the same domain was used.</>}
                      </>
                    : gsc?.error ? <><b>Search Console:</b> {gsc.error}</>
                    : <><b>No data source connected.</b> This is a real project, so nothing is invented — connect Google in Performance Studio → Website Performance to populate search KPIs for any date range. GBP/GA4 blocks need their own connections.</>}
                </div>
              )}
            </div>
            {(() => {
              const picked = clientProjects.filter((cp) => pickedProjIds.has(cp.project.id));
              const withGbp = picked.filter((cp) => cp.project.integrations.gbp);
              const withAds = picked.filter((cp) => (cp.project.ads?.campaigns || []).some((c) => c.status !== "draft"));
              const withBing = picked.filter((cp) => cp.project.integrations.bing);
              const withApple = picked.filter((cp) => cp.project.integrations.apple);
              const withRanks = picked.filter((cp) => cp.tracking.length);
              const withGeo = picked.filter((cp) => (cp.project.geoGrid?.reports || []).some((r) => r.snapshots?.length));
              const SectionBtn = ({ icon: Icon, label, count, onClick, disabled }) => (
                <button onClick={onClick} disabled={disabled}
                  className="flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11.5px] font-semibold hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white"
                  style={{ borderColor: "#E5E7EB", color: "#374151" }}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg" style={{ background: accent + "14", color: accent }}><Icon size={13} /></span>
                  <span className="flex-1">{label}</span>
                  {count != null && <span className="ll-mono text-[10px] text-gray-400">{count}</span>}
                </button>
              );
              const Group = ({ title, children }) => (
                <div><div className="mb-1.5 px-1 text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">{title}</div><div className="space-y-1">{children}</div></div>
              );
              return (
                <>
                  {template !== "work" && clientProjects.length > 1 && (
                    <Group title="Projects (pick, then add sections)">
                      {clientProjects.map((cp) => {
                        const on = pickedProjIds.has(cp.project.id);
                        return (
                          <button key={cp.project.id}
                            onClick={() => setPickedProjIds((set) => { const n = new Set(set); on ? n.delete(cp.project.id) : n.add(cp.project.id); return n; })}
                            className="flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11.5px] font-medium"
                            style={{ borderColor: on ? "#86EFAC" : "#E5E7EB", background: on ? "#F0FDF4" : "#fff", color: "#374151" }}>
                            <CheckCircle2 size={13} className="shrink-0" style={{ color: on ? "#16A34A" : "#D1D5DB" }} />
                            <ProjectMark project={cp.project} />
                            <span className="truncate">{cp.project.name}</span>
                          </button>
                        );
                      })}
                    </Group>
                  )}

                  {template !== "work" && picked.length > 0 && (
                    <>
                      <div className="border-t border-gray-100" />
                      <Group title="Business profiles">
                        <SectionBtn icon={Building2} label="Google Business Profile" count={withGbp.length} disabled={!withGbp.length}
                          onClick={() => addMany(withGbp.map((cp) => ({ type: "gbpReport", projectId: cp.project.id, showTerms: true })))} />
                        <SectionBtn icon={MapPin} label="Bing Places" count={withBing.length} disabled={!withBing.length}
                          onClick={() => addMany(withBing.map((cp) => ({ type: "bingReport", projectId: cp.project.id })))} />
                        <SectionBtn icon={MapPin} label="Apple Maps" count={withApple.length} disabled={!withApple.length}
                          onClick={() => addMany(withApple.map((cp) => ({ type: "appleReport", projectId: cp.project.id })))} />
                      </Group>
                      <Group title="Paid marketing">
                        <SectionBtn icon={Rocket} label="Ads performance" count={withAds.length} disabled={!withAds.length}
                          onClick={() => addMany(withAds.map((cp) => ({ type: "adsReport", projectId: cp.project.id, platform: "all", limit: "10" })))} />
                      </Group>
                      <Group title="Search & rankings">
                        <SectionBtn icon={Target} label="Website keyword rankings" count={withRanks.length} disabled={!withRanks.length}
                          onClick={() => addMany(withRanks.map((cp) => ({ type: "rankReport", projectId: cp.project.id, limit: "10" })))} />
                        <SectionBtn icon={MapPin} label="GBP geo-grid (map)…" count={withGeo.length} disabled={!withGeo.length}
                          onClick={() => setGeoModal({ projectIds: withGeo.map((cp) => cp.project.id) })} />
                      </Group>
                    </>
                  )}

                  <div className="border-t border-gray-100" />
                  <Group title="Performance report (this project)">
                    {LIB_PERF.map((l) => {
                      const open = !!libOpen[l.label];
                      const Icon = l.icon;
                      return (
                        <div key={l.label} className="rounded-lg border" style={{ borderColor: open ? accent + "66" : "#E5E7EB" }}>
                          <div className="flex items-center">
                            <button onClick={() => add(l.make())} title={`Add ${l.label.toLowerCase()} (default)`}
                              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-[11.5px] font-semibold text-gray-700 hover:bg-gray-50">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg" style={{ background: accent + "14", color: accent }}><Icon size={13} /></span>
                              <span className="flex-1 truncate">{l.label}</span>
                              <span className="ll-mono text-[10px] text-gray-400">{l.items.length}</span>
                            </button>
                            <button onClick={() => setLibOpen((o) => ({ ...o, [l.label]: !open }))} title={open ? "Hide options" : "Show what this section can include"}
                              className="shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700" style={open ? { color: accent } : {}}>
                              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          </div>
                          {open && (
                            <div className="ll-fade border-t border-gray-100 px-1.5 py-1.5">
                              {l.items.length === 0 && <div className="px-2 py-1.5 text-[10.5px] text-gray-400">Nothing available for this project yet — connect a data source first.</div>}
                              {l.items.map((it) => (
                                <button key={it.key} onClick={() => add(it.make())} title={`Add "${it.label}"`}
                                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] text-gray-600 hover:bg-gray-50 hover:text-gray-900">
                                  <Plus size={11} className="shrink-0 text-gray-300" />
                                  <span className="flex-1 truncate">{it.label}</span>
                                  {it.tag && <span className="ll-mono rounded bg-gray-100 px-1 text-[9px] font-bold uppercase text-gray-500">{it.tag}</span>}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </Group>
                  <div className="border-t border-gray-100" />
                  <div>
                    <div className="mb-1.5 flex items-center justify-between px-1">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Work report</span>
                      {records.length > 0 && (
                        <button onClick={importLastMonthWork} title="Import last month's records from Project Management"
                          className="ll-mono text-[9.5px] font-semibold" style={{ color: accent }}>+ last month</button>
                      )}
                    </div>
                    <div className="space-y-1">
                      {LIB_WORK.map((l) => <SectionBtn key={l.label} icon={l.icon} label={l.label} onClick={() => add(l.make())} />)}
                      {records.length > 0 && (
                        <div className="rounded-xl border border-gray-100 p-1.5">
                          <input value={workSearch} onChange={(e) => setWorkSearch(e.target.value)} placeholder="Search records to add…"
                            className="mb-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]" />
                          {workSearch.trim() && (
                            <div className="max-h-40 space-y-0.5 overflow-y-auto">
                              {records.filter((r) => r.name.toLowerCase().includes(workSearch.trim().toLowerCase())).slice(0, 8).map((r) => (
                                <button key={r.id}
                                  onClick={() => { add({ type: "work", recordId: r.id, excludedChecklists: [], excludedTasks: [] }); setWorkSearch(""); }}
                                  className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] text-gray-700 hover:bg-gray-50">
                                  <Plus size={10} className="shrink-0 text-gray-400" />
                                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                                  <span className="ll-mono shrink-0 text-[9px] text-gray-400">{r.checklists.flatMap((c) => c.tasks).filter((t) => t.completedAt).length}✓</span>
                                </button>
                              ))}
                              {records.filter((r) => r.name.toLowerCase().includes(workSearch.trim().toLowerCase())).length === 0 && (
                                <div className="px-2 py-1.5 text-[10.5px] text-gray-300">No records match.</div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="px-1 text-[9px] leading-relaxed text-gray-400">Only completed tasks appear in report work sections.</div>
                    </div>
                  </div>
                  <div className="border-t border-gray-100" />
                  <Group title="Content">
                    {LIB_COMMON.map((l) => <SectionBtn key={l.label} icon={l.icon} label={l.label} onClick={() => add(l.make())} />)}
                  </Group>
                </>
              );
            })()}
            <div className="rounded-lg bg-gray-50 p-2.5 text-[10.5px] leading-relaxed text-gray-400">
              Each section has its own toolbar: move, edit (gear), duplicate, remove. Headings & paragraphs edit inline.
            </div>
          </div>
        </div>

        {geoModal && (() => {
          const projs = geoModal.projectIds.map((id) => clientProjects.find((cp) => cp.project.id === id)).filter(Boolean);
          const first = projs[0]?.project.geoGrid?.reports?.find((r) => r.snapshots?.length);
          return (
            <div className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/40 p-4" onClick={() => setGeoModal(null)}>
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="ll-display mb-1 text-[15px] font-semibold">Add GBP geo-grid section</div>
                <div className="mb-3 text-[11.5px] text-gray-400">Adds a map-ranking section per selected project. You choose the snapshot, comparison and keywords per section from its gear afterwards.</div>
                <div className="mb-3 rounded-lg bg-gray-50 p-2.5 text-[11px] text-gray-500">
                  {projs.length} project{projs.length === 1 ? "" : "s"} with geo-grid data selected — one section for each tracked location. Default view: latest snapshot with change vs previous, all keywords.
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setGeoModal(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-[12.5px] font-medium text-gray-600">Cancel</button>
                  <button onClick={() => {
                    /* one section per tracked location (geo-grid report) */
                    addMany(projs.flatMap((cp) => cp.project.geoGrid.reports.filter((r) => r.snapshots?.length)
                      .map((rep) => ({ type: "geoReport", projectId: cp.project.id, reportId: rep.id, mode: "change" }))));
                    setGeoModal(null);
                  }} className="rounded-lg px-5 py-2 text-[12.5px] font-semibold text-white" style={{ background: accent }}>Add {(() => { const n = projs.reduce((m, cp) => m + cp.project.geoGrid.reports.filter((r) => r.snapshots?.length).length, 0); return `${n} section${n === 1 ? "" : "s"}`; })()}</button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

/* ================= Project Management ================= */
