/* =====================================================================
   GSC RANK TRACKING — keyword positions straight from Google Search Console.

   One column per day, per calendar week or per calendar month (pick a range,
   then how to group it: 6 months grouped by month is six positions per
   keyword). Free and unlimited: it is the property's own Search Console data,
   so every query Google showed the site for is here without adding it first.
   Starred keywords stay on top of the list and are saved with the project.

   Real projects show real data or an honest error. A project in Demo data
   mode with no Search Console connected shows generated data, labelled.
   The maths and the period building live in src/lib/gscranks.js; the server
   side is handleGscRanks in server/index.js.
   ===================================================================== */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Download, ExternalLink, Eye, Hash, MousePointerClick, Plus, RefreshCw, Search, Star, Target, TrendingDown, TrendingUp, Trophy, X } from "lucide-react";
import { Card, NEG, POS, Spark, tooltipStyle } from "../../ui/primitives.jsx";
import { fmt, todayISO } from "../../lib/format.jsx";
import { GSC_BUCKETS, GSC_GROUPS, GSC_RANGES, bucketOf, demoGscDetail, demoGscRanks, deriveRow, gscGroupFor, gscRange, periodLabel, periodName } from "../../lib/gscranks.js";

const GoogleSourcesConnector = React.lazy(() => import("./googlelive.jsx").then((m) => ({ default: m.GoogleSourcesConnector })));

const COUNTRY_NAMES = { usa: "United States", gbr: "United Kingdom", can: "Canada", aus: "Australia", ind: "India", bgd: "Bangladesh", pak: "Pakistan", deu: "Germany", fra: "France", esp: "Spain", ita: "Italy", nld: "Netherlands", irl: "Ireland", nzl: "New Zealand", zaf: "South Africa", are: "United Arab Emirates", sau: "Saudi Arabia", sgp: "Singapore", mys: "Malaysia", phl: "Philippines", idn: "Indonesia", bra: "Brazil", mex: "Mexico", jpn: "Japan", chn: "China", tur: "Türkiye", nga: "Nigeria", swe: "Sweden", che: "Switzerland", pol: "Poland" };
const countryName = (c) => COUNTRY_NAMES[String(c).toLowerCase()] || String(c || "").toUpperCase();
const DEVICE_NAMES = { MOBILE: "Mobile", DESKTOP: "Desktop", TABLET: "Tablet" };

const fmtPos = (p) => (p == null ? "—" : p >= 100 ? String(Math.round(p)) : p.toFixed(1));
const fmtPct = (x) => (x == null ? "—" : (x * 100).toFixed(x * 100 >= 10 ? 0 : 1) + "%");
const posTone = (p) => (p == null ? null : p <= 3.49 ? ["#DCFCE7", "#166534"] : p <= 10.49 ? ["#ECFCCB", "#3F6212"] : p <= 20.49 ? ["#FEF3C7", "#92400E"] : p <= 50.49 ? ["#F1F5F9", "#475569"] : ["#F8FAFC", "#94A3B8"]);

/* the position axis: fitted to the data, never above position 1 */
const POS_DOMAIN = [(min) => Math.max(1, Math.floor(min - 1)), (max) => Math.ceil(max + 1)];

/* a position change: positive = moved up (a smaller position number) */
function Move({ value, size = 11 }) {
  if (value == null) return <span className="text-gray-300">—</span>;
  if (Math.abs(value) < 0.05) return <span className="ll-mono text-[11px] font-semibold text-gray-400">0</span>;
  const up = value > 0, Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className="ll-mono inline-flex items-center gap-0.5 font-semibold" style={{ color: up ? POS : NEG, fontSize: size }}><Icon size={size + 1} strokeWidth={2.5} />{Math.abs(value).toFixed(1)}</span>;
}
function Pills({ options, value, onChange, accent, disabled = [] }) {
  return (
    <div className="flex flex-wrap rounded-lg border border-gray-200 p-0.5">
      {options.map(([k, label]) => (
        <button key={k} type="button" disabled={disabled.includes(k)} onClick={() => onChange(k)}
          className={"rounded-md px-2.5 py-1 text-[12px] font-medium " + (disabled.includes(k) ? "cursor-not-allowed opacity-35" : "")}
          style={value === k ? { background: accent, color: "#fff" } : { color: "var(--chip-fg, #4B5563)" }}>{label}</button>
      ))}
    </div>
  );
}
function Kpi({ icon: Icon, label, value, delta, sub, accent }) {
  return (
    <Card className="p-3.5">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: accent + "1A", color: accent }}><Icon size={14} /></span>
        <div className="text-[12px] font-medium text-gray-600">{label}</div>
      </div>
      <div className="ll-display text-[24px] font-semibold leading-none tracking-tight">{value}</div>
      <div className="mt-1.5 flex min-h-4 items-center gap-1.5">{delta}{sub && <span className="text-[10.5px] text-gray-400">{sub}</span>}</div>
    </Card>
  );
}
/* a count or percentage change between two numbers, coloured */
function NumDelta({ cur, prev, pct = false }) {
  if (cur == null || prev == null) return null;
  const d = cur - prev;
  if (!d) return <span className="ll-mono text-[11px] font-semibold text-gray-400">0</span>;
  const up = d > 0, Icon = up ? ArrowUpRight : ArrowDownRight;
  const text = pct ? (prev ? Math.abs((d / prev) * 100).toFixed(1) + "%" : "new") : fmt(Math.abs(d));
  return <span className="ll-mono inline-flex items-center gap-0.5 text-[11px] font-semibold" style={{ color: up ? POS : NEG }}><Icon size={12} strokeWidth={2.5} />{text}</span>;
}

const PREF_KEY = (id) => "ss_gscranks_" + id;
const readPrefs = (id) => { try { return JSON.parse(localStorage.getItem(PREF_KEY(id)) || "{}") || {}; } catch { return {}; } };

export function GscRankView({ project, company = null, accent = "#0E7C66", onUpdate = null, clientView = false, readOnly = false }) {
  const conn = project?.google || {};
  const hasGsc = !!(conn.connectionId && conn.gscSite);
  const demo = !hasGsc && project?.demoMode !== false;
  const canEdit = !readOnly && !clientView && !!onUpdate;

  const prefs = useMemo(() => readPrefs(project.id), [project.id]);
  const [range, setRange] = useState(gscRange(prefs.range).key);
  const [group, setGroup] = useState(gscGroupFor(gscRange(prefs.range).key, prefs.group));
  const [skipPartial, setSkipPartial] = useState(!!prefs.skipPartial);
  const [metric, setMetric] = useState(prefs.metric || "position");
  const [basis, setBasis] = useState(prefs.basis === "first" ? "first" : "prev");
  const [order, setOrder] = useState(prefs.order === "old" ? "old" : "new");
  const [perPage, setPerPage] = useState([25, 50, 100, 250].includes(prefs.perPage) ? prefs.perPage : 50);
  useEffect(() => { try { localStorage.setItem(PREF_KEY(project.id), JSON.stringify({ range, group, skipPartial, metric, basis, order, perPage })); } catch { /* private mode */ } },
    [project.id, range, group, skipPartial, metric, basis, order, perPage]);

  const [country, setCountry] = useState("");
  const [device, setDevice] = useState("");
  const [limit, setLimit] = useState(1000);
  const [match, setMatch] = useState("");          // a search sent to Search Console itself
  const [search, setSearch] = useState("");
  const [bucket, setBucket] = useState("all");
  const [move, setMove] = useState("all");
  const [starredOnly, setStarredOnly] = useState(false);
  const [minImpr, setMinImpr] = useState(0);
  const [sort, setSort] = useState({ key: "clicks", dir: "desc" });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const [watch, setWatch] = useState("");
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState(null);          // { busy, err, payload }
  const forceNext = useRef(false);
  const reqId = useRef(0);

  const starred = useMemo(() => (project.gscTrack?.starred || []).map((s) => String(s).toLowerCase()), [project.gscTrack?.starred]);
  const starSet = useMemo(() => new Set(starred), [starred]);
  const starredRef = useRef(starred); starredRef.current = starred;
  const setStarred = (fn) => onUpdate?.((p) => ({ gscTrack: { ...(p.gscTrack || {}), starred: fn((p.gscTrack?.starred || []).map((s) => String(s).toLowerCase())), updatedAt: Date.now() } }));
  const toggleStar = (q) => { if (!canEdit) return; const k = q.toLowerCase(); setStarred((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k])); };

  /* a range opens with its own grouping: days for up to 30 days, weeks for 3
     months, months from 6 months on (six months = six columns) */
  const changeRange = (k) => { setRange(k); setGroup(gscRange(k).def); setPage(0); };

  useEffect(() => {
    if (!hasGsc && !demo) { setData(null); return; }
    const my = ++reqId.current;
    const force = forceNext.current; forceNext.current = false;
    setData((d) => ({ payload: d?.payload || null, busy: true }));
    if (demo) {
      const payload = demoGscRanks(project, { range, group, skipPartial, today: todayISO(), keywords: (project.tracking || []).map((t) => t.keyword), must: starredRef.current });
      setData({ payload }); return;
    }
    (async () => {
      try {
        const r = await fetch("/api/google/gsc/ranks", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(240000),
          body: JSON.stringify({ connectionId: conn.connectionId, siteUrl: conn.gscSite, range, group, skipPartial, country, device, match, limit, must: starredRef.current, force }) });
        const j = await r.json().catch(() => ({}));
        if (my !== reqId.current) return;
        setData((d) => (r.ok ? { payload: j } : { payload: d?.payload || null, err: j.detail || j.error || `HTTP ${r.status}` }));
      } catch (e) { if (my === reqId.current) setData((d) => ({ payload: d?.payload || null, err: /timeout|aborted/i.test(String(e?.message || e)) ? "Search Console took too long to answer. Try again, or pick a shorter range." : String(e?.message || e) })); }
    })();
  }, [project.id, conn.connectionId, conn.gscSite, demo, hasGsc, range, group, skipPartial, country, device, match, limit, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { forceNext.current = true; setNonce((n) => n + 1); };

  const P = data?.payload || null;
  const periods = P?.periods || [];
  const n = periods.length;
  const g = P?.group || group;
  const recent = g === "day" ? Math.min(3, n) : 1;
  const rows = useMemo(() => (P?.rows || []).map((r) => ({ ...r, d: deriveRow(r, { basis, recent }), star: starSet.has(r.q.toLowerCase()) })), [P, basis, recent, starSet]);
  const L = n - 1, C = basis === "first" ? 0 : n - 2;
  const labels = useMemo(() => periods.map((p) => periodLabel(p, g, n > 8)), [periods, g, n]);

  /* ---- summary ---- */
  const dist = useMemo(() => periods.map((_, k) => {
    const o = { ranking: 0 }; GSC_BUCKETS.forEach((b) => (o[b.key] = 0));
    for (const r of rows) { const b = bucketOf(r.p[k]); if (b) { o[b]++; o.ranking++; } }
    return o;
  }), [rows, periods]);
  const moves = useMemo(() => { const m = { up: 0, down: 0, new: 0, lost: 0, steady: 0, none: 0 }; rows.forEach((r) => m[r.d.status]++); return m; }, [rows]);
  const tL = P?.totals?.[L] || null, tC = C >= 0 && C !== L ? P?.totals?.[C] || null : null;
  const dL = dist[L] || null, dC = C >= 0 && C !== L ? dist[C] || null : null;
  const cmpName = C >= 0 && C !== L && periods[C] ? `vs ${labels[C].top}` : "";
  /* clicks and impressions add up over a period, so a week or month that is
     not over yet cannot be set against a full one: both are compared per day */
  const daysIn = (p) => (p ? Math.round((Date.parse(p.end) - Date.parse(p.start)) / 864e5) + 1 : 1);
  const perDay = !!(periods[L]?.partial && tC) && daysIn(periods[L]) !== daysIn(periods[C]);
  const rate = (v, p) => (perDay ? v / daysIn(p) : v);
  const chart = useMemo(() => periods.map((p, k) => ({ name: labels[k].top + (p.partial ? "*" : ""), pos: P?.totals?.[k]?.position ?? null, clicks: P?.totals?.[k]?.clicks ?? 0, impressions: P?.totals?.[k]?.impressions ?? 0, ...dist[k] })), [periods, labels, P, dist]);
  const movers = useMemo(() => {
    const pool = rows.filter((r) => r.d.change != null && r.d.impressions >= 10);
    return { up: [...pool].filter((r) => r.d.change > 0).sort((a, b) => b.d.change - a.d.change).slice(0, 6), down: [...pool].filter((r) => r.d.change < 0).sort((a, b) => a.d.change - b.d.change).slice(0, 6) };
  }, [rows]);

  /* ---- the table ---- */
  const cellValue = (r, k) => (metric === "position" ? r.p[k] : metric === "clicks" ? r.c[k] : metric === "impressions" ? r.i[k] : r.i[k] ? (r.c[k] || 0) / r.i[k] : null);
  const filtered = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const out = rows.filter((r) => {
      if (words.length && !words.every((w) => r.q.toLowerCase().includes(w))) return false;
      if (starredOnly && !r.star) return false;
      if (bucket !== "all" && bucketOf(r.d.latest) !== bucket) return false;
      if (move !== "all" && r.d.status !== move) return false;
      if (minImpr && r.d.impressions < minImpr) return false;
      return true;
    });
    const val = (r) => (sort.key === "q" ? r.q : sort.key.startsWith("p:") ? cellValue(r, +sort.key.slice(2)) : r.d[sort.key]);
    const dir = sort.dir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      if (a.star !== b.star) return a.star ? -1 : 1;                   // starred keywords stay on top
      const x = val(a), y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1; if (y == null) return -1;                // no data always last
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
    return out;
  }, [rows, search, starredOnly, bucket, move, minImpr, sort, metric]);
  useEffect(() => { setPage(0); }, [search, starredOnly, bucket, move, minImpr, sort, perPage, P]);
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const shown = filtered.slice(page * perPage, page * perPage + perPage);
  const colIdx = useMemo(() => { const a = periods.map((_, k) => k); return order === "new" ? a.reverse() : a; }, [periods, order]);
  const sortBy = (key, defDir) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === "asc" ? "desc" : "asc") : defDir }));
  const Th = ({ k, defDir = "desc", children, className = "", title }) => (
    <th title={title} className={"sticky top-0 z-10 cursor-pointer select-none whitespace-nowrap border-b border-gray-100 bg-white px-2 py-2 font-semibold hover:text-gray-600 " + className} onClick={() => sortBy(k, defDir)}>
      <span className="inline-flex items-center gap-0.5">{children}{sort.key === k && <span className="text-[9px]" style={{ color: accent }}>{sort.dir === "asc" ? "▲" : "▼"}</span>}</span>
    </th>
  );
  const showArrows = metric === "position" && n <= 16;

  const exportCsv = () => {
    const esc = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const head = ["Keyword", "Starred", "Latest position", "Change", "Best", "Average position", "Clicks", "Impressions", "CTR", ...periods.map((p) => periodName(p, g))];
    const lines = [head.map(esc).join(",")];
    for (const r of filtered) lines.push([r.q, r.star ? "yes" : "", r.d.latest ?? "", r.d.change ?? "", r.d.best ?? "", r.d.avg ?? "", r.d.clicks, r.d.impressions, (r.d.ctr * 100).toFixed(2) + "%", ...periods.map((_, k) => r.p[k] ?? "")].map(esc).join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `${project.name} — GSC rank tracking — ${gscRange(range).label} by ${g}.csv`.replace(/[^\w —.-]+/g, "");
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const addWatch = () => {
    const k = watch.trim().toLowerCase(); if (!k || !canEdit) return;
    if (!starSet.has(k)) setStarred((list) => [...list, k]);
    setWatch("");
    if (!rows.some((r) => r.q.toLowerCase() === k)) { starredRef.current = [...starredRef.current, k]; setNonce((x) => x + 1); }
  };

  /* ---- nothing to show yet ---- */
  if (!hasGsc && !demo) {
    return (
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="ll-display mb-1 text-[15px] font-semibold">GSC Rank Tracking</div>
        {clientView || !company || !onUpdate
          ? <div className="text-[12.5px] leading-relaxed text-gray-500">Google Search Console is not connected for this project yet, so there are no positions to show.</div>
          : <>
              <div className="mb-3 text-[11.5px] leading-relaxed text-gray-400">Connect a Google account and pick this project's Search Console property. Every search query Google shows the site for then appears here with its position per day, week or month. Read-only access; nothing is billed.</div>
              <React.Suspense fallback={<div className="py-6 text-center text-[12px] text-gray-400">Loading…</div>}>
                <GoogleSourcesConnector project={project} company={company} accent={accent} onUpdate={onUpdate} />
              </React.Suspense>
            </>}
      </div>
    );
  }

  const rng = gscRange(range);
  const openRow = open ? rows.find((r) => r.q === open) : null;
  const truncatedByLimit = P && P.totalQueries > (P.rows || []).filter((r) => !r.absent).length;
  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="ll-display flex items-center gap-2 text-[17px] font-semibold"><Target size={17} style={{ color: accent }} /> GSC Rank Tracking</div>
          <div className="mt-0.5 text-[11.5px] text-gray-400">
            {demo ? (clientView ? "Demo data." : "Demo data. Connect Google Search Console in Website Performance to see this site's real positions.")
              : <>Positions reported by Google Search Console for <span className="ll-mono">{P?.siteUsed || conn.gscSite}</span>{P?.lastDate ? <> · data through <b className="font-semibold text-gray-500">{periodName({ start: P.lastDate, end: P.lastDate }, "day")}</b></> : null}</>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {demo && <span className="ll-mono rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-700">Demo data</span>}
          <button type="button" onClick={exportCsv} disabled={!filtered.length} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[12px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40"><Download size={13} /> Export CSV</button>
          {!demo && <button type="button" onClick={refresh} disabled={data?.busy} title="Ask Search Console again (answers are kept for 30 minutes)" className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[12px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40"><RefreshCw size={13} className={data?.busy ? "animate-spin" : ""} /> Refresh</button>}
        </div>
      </div>

      {/* range + grouping + filters */}
      <Card className="space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Range</span>
            <Pills options={GSC_RANGES.map((r) => [r.key, r.label])} value={range} onChange={changeRange} accent={accent} /></div>
          <div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">One column per</span>
            <Pills options={GSC_GROUPS} value={g} onChange={(k) => { setGroup(k); setPage(0); }} accent={accent} disabled={GSC_GROUPS.map(([k]) => k).filter((k) => !rng.groups.includes(k))} /></div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-gray-600" title={g === "day" ? "Leave out the latest days that Google may still revise" : "Leave out the week or month that is not over yet"}>
            <input type="checkbox" checked={skipPartial} onChange={(e) => setSkipPartial(e.target.checked)} /> {g === "day" ? "Hide preliminary days" : `Hide the current ${g} (not complete)`}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!demo && (
            <select value={country} onChange={(e) => setCountry(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]">
              <option value="">All countries</option>
              {(P?.countries || []).map((c) => <option key={c.code} value={c.code}>{countryName(c.code)}</option>)}
              {country && !(P?.countries || []).some((c) => c.code === country) && <option value={country}>{countryName(country)}</option>}
            </select>
          )}
          {!demo && (
            <select value={device} onChange={(e) => setDevice(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]">
              <option value="">All devices</option>
              {Object.entries(DEVICE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          <div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Compare with</span>
            <Pills options={[["prev", `Previous ${g}`], ["first", "Start of range"]]} value={basis} onChange={setBasis} accent={accent} /></div>
          <div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Show</span>
            <Pills options={[["position", "Position"], ["clicks", "Clicks"], ["impressions", "Impressions"], ["ctr", "CTR"]]} value={metric} onChange={setMetric} accent={accent} /></div>
        </div>
      </Card>

      {data?.err && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
          <span>Search Console could not be read: {data.err}</span>
          <button type="button" onClick={refresh} className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-red-700">Try again</button>
        </div>
      )}
      {!P && data?.busy && <Card className="p-10 text-center text-[13px] text-gray-400">Reading positions from Search Console…{g !== "day" && rng.weeks > 20 ? " A long range asks Google once per period, so this can take a little while." : ""}</Card>}
      {P?.empty && <Card className="p-10 text-center text-[13px] leading-relaxed text-gray-400">Search Console has no search data for this property{country || device ? " with these filters" : ""} yet.</Card>}

      {P && !P.empty && (
        <div className={data?.busy ? "space-y-4 opacity-60 transition-opacity" : "space-y-4"}>
          {/* summary */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi icon={Hash} accent={accent} label="Keywords ranking" value={fmt(dL?.ranking || 0)} delta={dC && <NumDelta cur={dL.ranking} prev={dC.ranking} />} sub={`${labels[L]?.top || ""} ${cmpName}`} />
            <Kpi icon={Target} accent={accent} label="Average position" value={fmtPos(tL?.position ?? null)} delta={tC?.position != null && tL?.position != null ? <Move value={Math.round((tC.position - tL.position) * 10) / 10} /> : null} sub={cmpName} />
            <Kpi icon={Trophy} accent={accent} label="In the top 3" value={fmt(dL?.top3 || 0)} delta={dC && <NumDelta cur={dL.top3} prev={dC.top3} />} sub={cmpName} />
            <Kpi icon={TrendingUp} accent={accent} label="In the top 10" value={fmt((dL?.top3 || 0) + (dL?.top10 || 0))} delta={dC && <NumDelta cur={dL.top3 + dL.top10} prev={dC.top3 + dC.top10} />} sub={cmpName} />
            <Kpi icon={MousePointerClick} accent={accent} label="Clicks" value={fmt(tL?.clicks || 0)} delta={tC && <NumDelta cur={rate(tL.clicks, periods[L])} prev={rate(tC.clicks, periods[C])} pct />} sub={perDay ? `so far · per day ${cmpName}` : cmpName} />
            <Kpi icon={Eye} accent={accent} label="Impressions" value={fmt(tL?.impressions || 0)} delta={tC && <NumDelta cur={rate(tL.impressions, periods[L])} prev={rate(tC.impressions, periods[C])} pct />} sub={perDay ? `so far · per day ${cmpName}` : cmpName} />
          </div>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
            <Card className="p-4">
              <div className="mb-1 text-[13px] font-semibold text-gray-700">Average position and clicks</div>
              <div className="mb-2 text-[10.5px] text-gray-400">All keywords of the site, one point per {g}. Higher on the chart is a better position.{periods.some((p) => p.partial) ? ` * The ${g} is not over yet.` : ""}</div>
              <div style={{ height: 190 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart} margin={{ top: 6, right: 0, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EEF1F5" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={18} />
                    <YAxis yAxisId="pos" reversed domain={POS_DOMAIN} tick={{ fontSize: 10 }} allowDecimals={false} />
                    <YAxis yAxisId="clk" orientation="right" tick={{ fontSize: 10 }} width={34} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v, k) => [k === "pos" ? fmtPos(v) : fmt(v), k === "pos" ? "Average position" : "Clicks"]} />
                    <Bar yAxisId="clk" dataKey="clicks" fill={accent + "33"} radius={[3, 3, 0, 0]} />
                    <Line yAxisId="pos" type="monotone" dataKey="pos" stroke={accent} strokeWidth={2} dot={n <= 31} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4">
              <div className="mb-1 text-[13px] font-semibold text-gray-700">Where the keywords rank</div>
              <div className="mb-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-gray-400">{GSC_BUCKETS.map((b) => <span key={b.key} className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: b.color }} />{b.label}</span>)}</div>
              <div style={{ height: 190 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EEF1F5" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={18} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v, k) => [fmt(v), (GSC_BUCKETS.find((b) => b.key === k) || {}).label || k]} />
                    {GSC_BUCKETS.map((b) => <Bar key={b.key} dataKey={b.key} stackId="d" fill={b.color} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-[13px] font-semibold text-gray-700">Biggest moves</div>
                <div className="text-[10.5px] text-gray-400">{basis === "first" ? "since the start of the range" : `since the previous ${g}`}</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[["up", "Moved up", TrendingUp, POS], ["down", "Moved down", TrendingDown, NEG]].map(([k, title, Icon, col]) => (
                  <div key={k}>
                    <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold" style={{ color: col }}><Icon size={12} /> {title} <span className="text-gray-400">({moves[k]})</span></div>
                    {movers[k].length === 0 && <div className="py-3 text-[11px] text-gray-300">None</div>}
                    {movers[k].map((r) => (
                      <button key={r.q} type="button" onClick={() => setOpen(r.q)} className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left hover:bg-gray-50">
                        <span className="truncate text-[11.5px] text-gray-700">{r.q}</span>
                        <span className="flex shrink-0 items-center gap-1.5"><span className="ll-mono text-[10.5px] text-gray-400">{fmtPos(r.d.latest)}</span><Move value={r.d.change} size={10.5} /></span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 border-t border-gray-100 pt-2 text-[10.5px] text-gray-400"><span>New: <b className="text-gray-600">{moves.new}</b></span><span>No recent impressions: <b className="text-gray-600">{moves.lost}</b></span><span>Unchanged: <b className="text-gray-600">{moves.steady}</b></span></div>
            </Card>
          </div>

          {/* keyword table */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter keywords…" className="w-52 rounded-lg border border-gray-200 py-1.5 pl-8 pr-2 text-[12.5px] outline-none focus:border-gray-300" />
              </div>
              <Pills options={[["all", "All"], ...GSC_BUCKETS.map((b) => [b.key, b.label])]} value={bucket} onChange={setBucket} accent={accent} />
              <Pills options={[["all", "Any change"], ["up", "Up"], ["down", "Down"], ["new", "New"], ["lost", "No recent"]]} value={move} onChange={setMove} accent={accent} />
              <select value={minImpr} onChange={(e) => setMinImpr(+e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]" title="Hide keywords with very few impressions in the range">
                <option value={0}>Any impressions</option><option value={10}>10+ impressions</option><option value={50}>50+ impressions</option><option value={100}>100+ impressions</option><option value={500}>500+ impressions</option>
              </select>
              <button type="button" onClick={() => setStarredOnly((v) => !v)} className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium" style={starredOnly ? { borderColor: "#F59E0B", background: "#FFFBEB", color: "#B45309" } : { borderColor: "#E5E7EB", color: "#4B5563" }}>
                <Star size={12} fill={starredOnly ? "#F59E0B" : "none"} /> Starred ({starred.length})
              </button>
              <div className="ml-auto flex items-center gap-2">
                <Pills options={[["new", "Newest first"], ["old", "Oldest first"]]} value={order} onChange={setOrder} accent={accent} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] text-gray-500">
              <span>
                {fmt(filtered.length)} keyword{filtered.length === 1 ? "" : "s"}{filtered.length !== rows.length ? ` of ${fmt(rows.length)} loaded` : ""}
                {truncatedByLimit && <> · the {fmt(P.limit || limit)} with the most clicks of {fmt(P.totalQueries)} in Search Console{limit < 5000 && <button type="button" onClick={() => setLimit(5000)} className="ml-1.5 font-semibold underline" style={{ color: accent }}>Load up to 5,000</button>}</>}
                {match && <> · searching Search Console for “{match}” <button type="button" onClick={() => setMatch("")} className="ml-1 font-semibold underline" style={{ color: accent }}>clear</button></>}
                {!demo && !match && search.trim().length >= 2 && truncatedByLimit && <button type="button" onClick={() => { setMatch(search.trim()); setSearch(""); }} className="ml-1.5 font-semibold underline" style={{ color: accent }}>Search all {fmt(P.totalQueries)} keywords for “{search.trim()}”</button>}
                {P.truncated && <> · Search Console returned its maximum number of rows, so the least-searched keywords may be missing</>}
              </span>
              {canEdit && (
                <span className="flex items-center gap-1.5">
                  <input value={watch} onChange={(e) => setWatch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addWatch()} placeholder="Watch a keyword…" className="w-44 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11.5px] outline-none" title="Add a keyword to the starred list, even before the site ranks for it" />
                  <button type="button" onClick={addWatch} className="flex items-center gap-0.5 rounded-md px-2 py-1 text-[11.5px] font-semibold text-white" style={{ background: accent }}><Plus size={11} /> Star</button>
                </span>
              )}
            </div>
            {/* the table scrolls inside its own box, so the dates stay in view */}
            <div className="max-h-[72vh] overflow-auto">
              <table className="w-full border-separate border-spacing-0 text-left text-[12px]">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wide text-gray-400">
                    <Th k="q" defDir="asc" className="left-0 !z-30 min-w-56 pl-3">Keyword</Th>
                    <Th k="latest" defDir="asc" className="text-right" title="The latest position the keyword had impressions at">Latest</Th>
                    <Th k="change" className="text-right" title={basis === "first" ? "Latest position against the first one in the range" : `Latest position against the one before it`}>Change</Th>
                    <Th k="best" defDir="asc" className="text-right" title="Best position in the range">Best</Th>
                    <Th k="clicks" className="text-right">Clicks</Th>
                    <Th k="impressions" className="text-right">Impr.</Th>
                    <Th k="ctr" className="text-right">CTR</Th>
                    <th className="sticky top-0 z-10 border-b border-gray-100 bg-white px-2 py-2 font-semibold">Trend</th>
                    {colIdx.map((k) => (
                      <Th key={periods[k].key} k={"p:" + k} defDir={metric === "position" ? "asc" : "desc"} className="border-l border-gray-100 text-center" title={periodName(periods[k], g) + (periods[k].prelim ? " (preliminary: Google may still revise it)" : periods[k].partial ? " (not complete yet)" : "")}>
                        <span className="flex flex-col items-center leading-tight"><span className={periods[k].prelim || periods[k].partial ? "italic" : ""}>{labels[k].top}{periods[k].prelim ? "*" : ""}</span>{labels[k].sub && <span className="text-[8.5px] font-medium normal-case text-gray-300">{labels[k].sub}</span>}</span>
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const spark = r.p.filter((x) => x != null);
                    return (
                      <tr key={r.q} className="group hover:bg-gray-50">
                        <td className="sticky left-0 z-10 border-t border-gray-100 bg-white py-1.5 pl-3 pr-2 group-hover:bg-gray-50">
                          <span className="flex items-center gap-1.5">
                            <button type="button" onClick={() => toggleStar(r.q)} disabled={!canEdit} title={canEdit ? (r.star ? "Remove the star" : "Star this keyword: it stays on top") : r.star ? "Starred" : ""} className={canEdit ? "" : "cursor-default"}>
                              <Star size={13} fill={r.star ? "#F59E0B" : "none"} style={{ color: r.star ? "#F59E0B" : "#CBD5E1" }} />
                            </button>
                            <button type="button" onClick={() => setOpen(r.q)} className="max-w-72 truncate text-left font-medium text-gray-800 hover:underline" title={r.q}>{r.q}</button>
                            {r.d.status === "new" && <span className="ll-mono rounded bg-blue-50 px-1 text-[8.5px] font-bold text-blue-600">NEW</span>}
                            {r.d.status === "lost" && <span className="ll-mono rounded bg-gray-100 px-1 text-[8.5px] font-bold text-gray-400" title="No impressions in the latest period">NO RECENT</span>}
                          </span>
                        </td>
                        <td className="border-t border-gray-100 px-2 py-1.5 text-right">{r.d.latest == null ? <span className="text-gray-300">—</span> : <span className="ll-mono inline-block min-w-9 rounded px-1.5 py-0.5 text-center text-[11.5px] font-semibold" style={{ background: posTone(r.d.latest)[0], color: posTone(r.d.latest)[1] }}>{fmtPos(r.d.latest)}</span>}</td>
                        <td className="border-t border-gray-100 px-2 py-1.5 text-right"><Move value={r.d.change} /></td>
                        <td className="ll-mono border-t border-gray-100 px-2 py-1.5 text-right text-gray-500">{fmtPos(r.d.best)}</td>
                        <td className="ll-mono border-t border-gray-100 px-2 py-1.5 text-right text-gray-700">{fmt(r.d.clicks)}</td>
                        <td className="ll-mono border-t border-gray-100 px-2 py-1.5 text-right text-gray-500">{fmt(r.d.impressions)}</td>
                        <td className="ll-mono border-t border-gray-100 px-2 py-1.5 text-right text-gray-500">{r.d.impressions ? fmtPct(r.d.ctr) : "—"}</td>
                        <td className="border-t border-gray-100 px-2 py-1">{spark.length > 1 ? <Spark values={spark} invert color={r.d.change == null || Math.abs(r.d.change) < 0.05 ? "#94A3B8" : r.d.change > 0 ? POS : NEG} w={72} h={22} /> : <span className="text-gray-300">—</span>}</td>
                        {colIdx.map((k) => {
                          const v = cellValue(r, k), tone = metric === "position" ? posTone(v) : null;
                          let arrow = null;
                          if (showArrows && v != null && k > 0 && r.p[k - 1] != null) { const dlt = r.p[k - 1] - v; if (Math.abs(dlt) >= 0.5) arrow = dlt > 0; }
                          return (
                            <td key={periods[k].key} className="border-l border-t border-gray-100 px-1 py-1 text-center" title={r.p[k] == null ? `${periodName(periods[k], g)}: no impressions` : `${periodName(periods[k], g)}: position ${fmtPos(r.p[k])} · ${fmt(r.c[k] || 0)} clicks · ${fmt(r.i[k] || 0)} impressions`}>
                              {v == null ? <span className="text-gray-200">—</span>
                                : <span className="ll-mono inline-flex min-w-10 items-center justify-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-semibold" style={tone ? { background: tone[0], color: tone[1] } : { color: "#374151" }}>
                                    {metric === "position" ? fmtPos(v) : metric === "ctr" ? fmtPct(v) : fmt(v)}
                                    {arrow != null && <span style={{ color: arrow ? POS : NEG, fontSize: 8 }}>{arrow ? "▲" : "▼"}</span>}
                                  </span>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {shown.length === 0 && <tr><td colSpan={8 + n} className="border-t border-gray-100 px-3 py-10 text-center text-[12.5px] text-gray-400">No keywords match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-3 py-2 text-[11.5px] text-gray-500">
              <span>{periods.some((p) => p.prelim) ? "* Preliminary: Search Console may still revise the latest days. " : ""}A dash means the keyword had no impressions in that {g}.</span>
              <span className="flex items-center gap-2">
                <select value={perPage} onChange={(e) => setPerPage(+e.target.value)} className="rounded-md border border-gray-200 px-1.5 py-1 text-[11.5px]">{[25, 50, 100, 250].map((x) => <option key={x} value={x}>{x} per page</option>)}</select>
                <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-md border border-gray-200 p-1 disabled:opacity-30"><ChevronLeft size={13} /></button>
                <span className="ll-mono">{page + 1} / {pages}</span>
                <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="rounded-md border border-gray-200 p-1 disabled:opacity-30"><ChevronRight size={13} /></button>
              </span>
            </div>
          </Card>
        </div>
      )}

      {openRow && <KeywordPanel row={openRow} periods={periods} labels={labels} group={g} project={project} demo={demo} accent={accent}
        request={{ connectionId: conn.connectionId, siteUrl: conn.gscSite, range, group: g, skipPartial, country, device }}
        canEdit={canEdit} onStar={() => toggleStar(openRow.q)} onClose={() => setOpen(null)} />}
    </div>
  );
}

/* one keyword: its positions over the range, and what ranks for it */
function KeywordPanel({ row, periods, labels, group, project, demo, accent, request, canEdit, onStar, onClose }) {
  const [det, setDet] = useState(null);
  useEffect(() => {
    let alive = true;
    if (demo) { setDet(demoGscDetail(project, row.q)); return undefined; }
    setDet({ busy: true });
    fetch("/api/google/gsc/ranks", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000), body: JSON.stringify({ ...request, detail: row.q }) })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (alive) setDet(ok ? j : { err: j.detail || j.error }); })
      .catch((e) => { if (alive) setDet({ err: String(e?.message || e) }); });
    return () => { alive = false; };
  }, [row.q, demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = row.d;
  const chart = periods.map((p, k) => ({ name: labels[k].top, pos: row.p[k], clicks: row.c[k] || 0, impressions: row.i[k] || 0 }));
  const Stat = ({ label, children }) => <div className="rounded-lg border border-gray-100 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{label}</div><div className="ll-display mt-0.5 text-[16px] font-semibold">{children}</div></div>;
  const Split = ({ title, items, nameOf }) => (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{title}</div>
      {(items || []).length === 0 && <div className="text-[11.5px] text-gray-300">No data</div>}
      {(items || []).map((x) => (
        <div key={x.key} className="flex items-center justify-between gap-2 border-t border-gray-100 py-1 text-[11.5px]">
          <span className="truncate text-gray-700">{nameOf(x.key)}</span>
          <span className="ll-mono shrink-0 text-gray-500">#{fmtPos(x.position)} · {fmt(x.clicks)} clicks · {fmt(x.impressions)} impr.</span>
        </div>
      ))}
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="ll-display flex items-center gap-2 text-[17px] font-semibold">
              <button type="button" onClick={onStar} disabled={!canEdit} className={canEdit ? "" : "cursor-default"} title={canEdit ? (row.star ? "Remove the star" : "Star this keyword") : ""}><Star size={16} fill={row.star ? "#F59E0B" : "none"} style={{ color: row.star ? "#F59E0B" : "#CBD5E1" }} /></button>
              <span className="truncate">{row.q}</span>
            </div>
            <div className="text-[11.5px] text-gray-400">{periods.length ? `${periodName(periods[0], group)} to ${periodName(periods[periods.length - 1], group)}` : ""} · one point per {group}</div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100" title="Close"><X size={18} /></button>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          <Stat label="Latest">{fmtPos(d.latest)}</Stat>
          <Stat label="Change"><Move value={d.change} size={14} /></Stat>
          <Stat label="Best">{fmtPos(d.best)}</Stat>
          <Stat label="Average">{fmtPos(d.avg)}</Stat>
          <Stat label="Clicks">{fmt(d.clicks)}</Stat>
          <Stat label="Impressions">{fmt(d.impressions)}</Stat>
          <Stat label="CTR">{d.impressions ? fmtPct(d.ctr) : "—"}</Stat>
        </div>
        <div style={{ height: 230 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 6, right: 0, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF1F5" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={18} />
              <YAxis yAxisId="pos" reversed domain={POS_DOMAIN} tick={{ fontSize: 10 }} allowDecimals={false} />
              <YAxis yAxisId="imp" orientation="right" tick={{ fontSize: 10 }} width={38} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v, k) => [k === "pos" ? fmtPos(v) : fmt(v), k === "pos" ? "Position" : k === "clicks" ? "Clicks" : "Impressions"]} />
              <Bar yAxisId="imp" dataKey="impressions" fill="#E2E8F0" radius={[3, 3, 0, 0]} />
              <Bar yAxisId="imp" dataKey="clicks" fill={accent + "88"} radius={[3, 3, 0, 0]} />
              <Line yAxisId="pos" type="monotone" dataKey="pos" stroke={accent} strokeWidth={2.2} dot connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 text-[10.5px] text-gray-400">Line: position (higher is better). Bars: impressions and clicks. A gap in the line is a {group} without impressions.</div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Pages that rank for this keyword</div>
            {det?.busy && <div className="py-3 text-[11.5px] text-gray-400">Asking Search Console…</div>}
            {det?.err && <div className="py-3 text-[11.5px] text-red-600">Could not be read: {det.err}</div>}
            {det && !det.busy && !det.err && (det.pages || []).length === 0 && <div className="py-3 text-[11.5px] text-gray-300">No page data for this range.</div>}
            {(det?.pages || []).map((pg) => (
              <div key={pg.page} className="flex items-center justify-between gap-2 border-t border-gray-100 py-1.5 text-[11.5px]">
                <a href={pg.page} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-gray-700 hover:underline"><span className="truncate">{String(pg.page).replace(/^https?:\/\/[^/]+/, "") || "/"}</span><ExternalLink size={10} className="shrink-0 text-gray-300" /></a>
                <span className="ll-mono shrink-0 text-gray-500">#{fmtPos(pg.position)} · {fmt(pg.clicks)} clicks · {fmt(pg.impressions)} impr.</span>
              </div>
            ))}
            {(det?.pages || []).length > 1 && det.pages[1].impressions >= det.pages[0].impressions * 0.2 && <div className="mt-1.5 text-[10.5px] text-amber-600">Google shows more than one page for this keyword. If they swap places often, the pages may be competing with each other.</div>}
          </div>
          <div className="space-y-3">
            <Split title="By device" items={det?.devices} nameOf={(k) => DEVICE_NAMES[k] || k} />
            <Split title="By country" items={det?.countries} nameOf={countryName} />
          </div>
        </div>
      </div>
    </div>
  );
}
