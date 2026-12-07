import React, { useMemo, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  Activity, AlignLeft, ArrowDownRight, ArrowLeft, ArrowUpRight, BarChart3, Building2, Calendar, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, ClipboardPaste, Clock, Columns3, Copy, Eye, Facebook, FileText as FileTextIcon, Folder, FolderOpen, Globe, History, ImagePlus, Instagram, KeyRound, LayoutDashboard, Link2, Linkedin, List, ListOrdered, ListTodo, Lock, LogIn, LogOut, MapPin, MessageSquare, Minus, Monitor, Moon, MousePointerClick, Music2, Navigation, Palette, Pause, Phone, PieChart as PieIcon, Pin, Play, Plus, Printer, Quote, Receipt, RefreshCw, Rocket, EyeOff, Search, Send, Settings, Settings2, Share2, Shield, Smartphone, Sparkles, Star, Sun, Table2, Target, Trash2, Twitter, Type, Upload, UserPlus, Users, Wallet, X, Youtube, Zap,
} from "lucide-react";
import { Apple as AppleLogo } from "lucide-react";
import { INTENT_STYLE, OPP_STYLE, genPageQueries } from "../../lib/seo.js";
import { ACCENTS, askConfirm, askDelete, Card, DateRangeBar, Delta, inputCls, Labeled, LogoUpload, PosChange, RankChip, SaveBar, SectionHeader, Seg, Spark, StatCard, Toggle, tooltipStyle, useDraft } from "../../ui/primitives.jsx";
import { DfsCostChip, dfsCost, fmtDfsCost } from "../../lib/dfsCost.jsx";
import { ALL_CITIES, COUNTRY_LABEL, cityKey, cityLabel, urlSlug } from "../../lib/geo.js";
import { unwrapGoogleUrl } from "../../lib/dataforseo.js";
import { LABELS, rangeIdx } from "../../lib/months.jsx";
import { avgPosDaysAgo } from "../../data/gen.js";
import { agoText, fmt, pctDelta } from "../../lib/format.jsx";
import { GoogleLiveData, useGoogleLive, useGscSocial, GSC_SOCIAL, halfDelta, dayLabel, makeVis } from "./googlelive.jsx";
import { startScanJob, clearScanJob, useScanJobs } from "../../lib/scanjobs.js";
import { hashStr, mulberry32 } from "../../lib/rng.js";

/* KPI-sized placeholder shown when a card's data source isn't connected —
   the dashboard keeps its designed layout instead of hiding cards */
function NotConnectedCard({ icon: Icon, label, hint }) {
  return (
    <Card className="flex flex-col justify-between gap-2 p-4">
      <div className="flex items-start justify-between">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-400"><Icon size={15} /></span>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-600">Not connected</span>
      </div>
      <div>
        <div className="text-[12.5px] font-semibold text-gray-500">{label}</div>
        <div className="mt-0.5 text-[10.5px] leading-snug text-gray-400">{hint}</div>
      </div>
    </Card>
  );
}

/* liveMode: real project (no demo data) — the layout always renders; connected
   GA4/GSC numbers live in the GoogleLiveData section, unconnected sources show
   NotConnectedCard placeholders, rank cards use the real trackers */

/* ---- social profiles in Google Search ---------------------------------
   One card per connected Search Console social property: impressions on the
   LEFT, clicks on the RIGHT, each with its change against the equal period
   before the selected window. Demo projects show deterministic demo numbers,
   labeled like every other demo metric; real projects show only platforms
   actually bound in Data sources — an unbound platform renders nothing rather
   than a fabricated zero. */
const SOCIAL_META = {
  youtube: { label: "YouTube", icon: Youtube, tone: "#FF0000" },
  twitter: { label: "X (Twitter)", icon: Twitter, tone: "#111827" },
  tiktok: { label: "TikTok", icon: Music2, tone: "#111827" },
  instagram: { label: "Instagram", icon: Instagram, tone: "#E4405F" },
};
function SocialStatCard({ platform, impressions, clicks, imprPct, clickPct, sub, busy, err }) {
  const m = SOCIAL_META[platform];
  const I = m.icon;
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: m.tone + "1A", color: m.tone }}>
            <I size={16} />
          </span>
          <div className="text-[13px] font-medium text-gray-600">{m.label}</div>
        </div>
        <span className="ll-mono rounded bg-gray-100 px-1.5 py-0.5 text-[8.5px] font-bold tracking-wide text-gray-500">GSC</span>
      </div>
      {err ? <div className="text-[11px] leading-relaxed text-amber-700">{String(err).slice(0, 90)}</div>
      : busy ? <div className="ll-mono text-[11px] text-gray-300">Loading…</div>
      : (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Impressions</div>
            <div className="ll-display mt-0.5 text-[22px] font-semibold leading-none tracking-tight">{fmt(impressions)}</div>
            <div className="mt-1">{imprPct != null && <Delta pct={imprPct} />}</div>
          </div>
          <div>
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Clicks</div>
            <div className="ll-display mt-0.5 text-[22px] font-semibold leading-none tracking-tight">{fmt(clicks)}</div>
            <div className="mt-1">{clickPct != null && <Delta pct={clickPct} />}</div>
          </div>
        </div>
      )}
      {sub && <div className="mt-2 text-[10px] text-gray-400">{sub}</div>}
    </Card>
  );
}
/* deterministic demo numbers, keyed like every other demo series */
const demoSocial = (projectId, platform, cmp) => {
  const r = mulberry32(hashStr(`${projectId}|gscsocial|${platform}`));
  const impr = Math.round(800 + r() * 24000);
  const clicks = Math.round(impr * (0.008 + r() * 0.03));
  const drift = (mulberry32(hashStr(`${projectId}|${platform}|${cmp}`))() - 0.42) * 0.3;
  return { impressions: impr, clicks, imprPct: drift * 100, clickPct: (drift + (r() - 0.5) * 0.1) * 100 };
};
function SocialSearchCards({ project, liveMode, cmp, days, accent }) {
  const { slots, configured } = useGscSocial(liveMode ? project : null, days);
  if (liveMode && !configured.length) return null;
  const keys = liveMode ? configured : GSC_SOCIAL.map(([k]) => k);
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {keys.map((k) => {
        if (!liveMode) {
          const d = demoSocial(project.id, k, cmp);
          return <SocialStatCard key={k} platform={k} {...d} sub="search appearances of this profile" />;
        }
        const sl = slots[k] || {};
        const pct = (cur, prev) => (prev > 0 ? ((cur - prev) / prev) * 100 : cur > 0 ? 100 : 0);
        return (
          <SocialStatCard key={k} platform={k}
            busy={!!sl.busy} err={sl.err}
            impressions={sl.totals?.impressions || 0} clicks={sl.totals?.clicks || 0}
            imprPct={sl.totals ? pct(sl.totals.impressions, sl.prev?.impressions || 0) : null}
            clickPct={sl.totals ? pct(sl.totals.clicks, sl.prev?.clicks || 0) : null}
            sub={`last ${days} days vs previous ${days} · live`} />
        );
      })}
    </div>
  );
}
/* website performance: the same numbers as rows, with CTR and the property */
export function SocialSearchSection({ project, accent }) {
  const days = 28;
  const { slots, configured } = useGscSocial(project, days);
  const social = project.google?.gscSocial || {};
  if (!configured.length) return null;
  return (
    <>
      <SectionHeader icon={Share2} title="Social profiles in Google Search" sub={`Search Console · last ${days} days vs previous ${days}`} accent={accent} />
      <Card className="overflow-hidden">
        {configured.map((k) => {
          const m = SOCIAL_META[k]; const I = m.icon; const sl = slots[k] || {};
          const pct = (cur, prev) => (prev > 0 ? ((cur - prev) / prev) * 100 : cur > 0 ? 100 : 0);
          const ctr = sl.totals && sl.totals.impressions > 0 ? (sl.totals.clicks / sl.totals.impressions) * 100 : null;
          return (
            <div key={k} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-gray-50 px-4 py-3 last:border-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: m.tone + "1A", color: m.tone }}><I size={15} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-gray-800">{m.label}</span>
                <span className="ll-mono block truncate text-[10px] text-gray-400">{social[k]}</span>
              </span>
              {sl.err ? <span className="text-[11px] text-amber-700">{String(sl.err).slice(0, 70)}</span>
              : sl.busy ? <span className="ll-mono text-[11px] text-gray-300">Loading…</span>
              : (
                <>
                  <span className="w-28 text-right"><span className="block text-[9px] font-semibold uppercase tracking-wider text-gray-400">Impressions</span>
                    <span className="ll-mono text-[14px] font-bold">{fmt(sl.totals?.impressions || 0)}</span> <Delta pct={(sl.totals && sl.prev) ? ((sl.prev.impressions > 0 ? (sl.totals.impressions - sl.prev.impressions) / sl.prev.impressions : sl.totals.impressions > 0 ? 1 : 0) * 100) : 0} /></span>
                  <span className="w-24 text-right"><span className="block text-[9px] font-semibold uppercase tracking-wider text-gray-400">Clicks</span>
                    <span className="ll-mono text-[14px] font-bold">{fmt(sl.totals?.clicks || 0)}</span> <Delta pct={(sl.totals && sl.prev) ? ((sl.prev.clicks > 0 ? (sl.totals.clicks - sl.prev.clicks) / sl.prev.clicks : sl.totals.clicks > 0 ? 1 : 0) * 100) : 0} /></span>
                  <span className="w-16 text-right"><span className="block text-[9px] font-semibold uppercase tracking-wider text-gray-400">CTR</span>
                    <span className="ll-mono text-[14px] font-bold">{ctr == null ? "—" : ctr.toFixed(1) + "%"}</span></span>
                </>
              )}
            </div>
          );
        })}
      </Card>
    </>
  );
}

export function OverviewView({ project, data, tracking, cmp: cmpDefault = 3, accent, clientView, liveMode = false, onSetWidget = null }) {
  const [metric, setMetric] = useState("gbpViews");
  /* the comparison window lives here now (moved out of the top bar);
     the AI agent still drives it through the cmp prop */
  const [cmp, setCmp] = useState(cmpDefault);
  useEffect(() => { setCmp(cmpDefault); }, [cmpDefault]);
  const cur = data.months[12], prev = data.months[12 - cmp];
  const W = project.widgets;
  const Vis = makeVis(W, clientView ? null : onSetWidget);
  /* liveMode: GA/GSC count as connected only when a real Google source is
     picked in Data sources — the integration flags alone can predate it */
  const I = liveMode
    ? { ...project.integrations, ga: !!project.google?.ga4Property, gsc: !!project.google?.gscSite }
    : project.integrations;

  /* liveMode: pull the REAL GA4/GSC numbers into the designed cards — the
     fetch window FOLLOWS the "Compare vs" timeframe (1mo → 30 days, 3mo → 90,
     … capped at 12 months) so every box reflects the selected period */
  const liveDays = Math.min(365, Math.max(7, cmp * 30));
  const glive = useGoogleLive(liveMode ? project : null, liveDays);
  const gaLive = liveMode && glive.ga4?.live ? glive.ga4 : null;
  const gscLive = liveMode && glive.gsc?.live ? glive.gsc : null;
  const gaSeries = (k) => (gaLive?.byDate || []).map((r) => r[k]);
  const gscSeries = (k) => (gscLive?.byDate || []).map((r) => r[k]);
  const liveCallEvt = gaLive?.events?.find((e) => e.name === "call_click") || null;

  const avgNow = tracking.length ? avgPosDaysAgo(tracking, 0) : 0;
  const avgPrev = tracking.length ? avgPosDaysAgo(tracking, cmp * 30) : null;
  const top3 = tracking.filter((t) => t.stats.cur <= 3).length;
  const top3Prev = tracking.filter((t) => {
    const i = t.positions.length - 1 - cmp * 30;
    return i >= 0 && t.positions[i] <= 3; // a keyword not yet tracked back then wasn't in the top 3
  }).length;

  /* combined business-profile metrics: Google + Bing + Apple (only the connected
     ones), and phone calls additionally include GA4's call_click events */
  const anyProfile = I.gbp || I.bing || I.apple;
  const profileSources = [I.gbp && "Google", I.bing && "Bing", I.apple && "Apple Maps"].filter(Boolean);
  const callEvt = data.events.find((e) => e.name === "call_click")?.series || [];
  const profileViewsSeries = data.months.map((m) =>
    (I.gbp ? m.gbp.views : 0) + (I.bing ? m.bing?.impressions || 0 : 0) + (I.apple ? m.apple?.views || 0 : 0));
  const callsSeries = data.months.map((m, i) =>
    (I.gbp ? m.gbp.calls : 0) + (I.bing ? m.bing?.calls || 0 : 0) + (I.apple ? m.apple?.calls || 0 : 0) + (I.ga ? Math.round(callEvt[i] || 0) : 0));

  const METRICS = {
    gbpViews: { label: "Profile views", get: (m, i) => profileViewsSeries[i], show: anyProfile, color: accent },
    /* liveMode: these two chart the LIVE daily series from Google */
    gaUsers: { label: "Website users", get: (m) => m.ga.users, show: liveMode ? !!gaLive : I.ga, color: "#0EA5E9" },
    gscClicks: { label: "Search clicks", get: (m) => m.gsc.clicks, show: liveMode ? !!gscLive : I.gsc, color: "#8B5CF6" },
    avgRank: { label: "Avg. ranking", get: (_, i) => { const v = avgPosDaysAgo(tracking, (12 - i) * 30); return v == null ? null : +v.toFixed(1); }, invert: true, show: tracking.length > 0, color: "#F59E0B" },
  };
  const anyMetric = Object.values(METRICS).some((m) => m.show);
  const activeMetric = METRICS[metric].show ? metric : Object.keys(METRICS).find((k) => METRICS[k].show) || "gbpViews";
  const mCfg = METRICS[activeMetric];

  /* range-aware trend: the visible window follows the "Compare vs" selection in
     the top bar — cmp=3 shows the last 3 months, cmp=12 shows the full year.
     get() still receives the ABSOLUTE month index so avgRank lookups stay correct.
     Live GA/GSC metrics chart the real daily series instead of monthly mocks. */
  const rangeStart = Math.max(0, 12 - cmp);
  const liveDaily = {
    gaUsers: gaLive ? gaLive.byDate.map((r) => ({ label: dayLabel(r.date), value: r.users })) : null,
    gscClicks: gscLive ? gscLive.byDate.map((r) => ({ label: dayLabel(r.date), value: r.clicks })) : null,
  };
  const isLiveMetric = liveMode && !!liveDaily[activeMetric];
  const chartData = isLiveMetric
    ? liveDaily[activeMetric]
    : data.months.map((m, i) => ({ label: m.label, value: mCfg.get(m, i) })).slice(rangeStart);
  const windowSpan = isLiveMetric ? `last ${liveDays} days · daily · live` : `${data.months[rangeStart].label} – ${data.months[12].label}`;
  const trendTitle = isLiveMetric ? "Daily trend" : cmp === 1 ? "Month-over-month trend" : `${cmp}-month trend`;

  /* traffic sources, biggest first. LIVE projects read the same GA4 report
     payload the analytics tab renders (gaLive.sources: {name, value, prev} —
     already fetched, zero extra requests); demo/synced-monthly projects read
     the monthly series. Never fabricated on either path. */
  const srcRows = (liveMode && gaLive
    ? (gaLive.sources || []).map((x) => ({ name: x.name, value: x.value, pct: x.prev > 0 ? pctDelta(x.value, x.prev) : null }))
    : (data.sources || []).map((s2) => ({ name: s2.name, value: s2.series?.[12] ?? 0, pct: pctDelta(s2.series?.[12], s2.series?.[12 - cmp]) }))
  ).filter((x) => x.value > 0).sort((x, y) => y.value - x.value).slice(0, 14);
  const maxSrc = Math.max(...srcRows.map((x) => x.value), 1);
  const topRanked = [...tracking]
    .filter((t) => t.stats.cur != null)
    .map((t) => ({ ...t, change: t.stats.d30 ?? t.stats.life ?? 0 }))
    .sort((a, b) => a.stats.cur - b.stats.cur).slice(0, 10); // best current positions first
  const topEvents = [...data.events].sort((a, b) => b.series[12] - a.series[12]).slice(0, 4);

  /* insight highlights — shown to everyone (compact for agency, framed for client) */
  const summary = [];
  if (anyProfile) {
    const d = pctDelta(profileViewsSeries[12], profileViewsSeries[12 - cmp]);
    summary.push(`Business profiles were seen ${fmt(profileViewsSeries[12])} times across ${profileSources.join(", ")} — ${d >= 0 ? "up" : "down"} ${Math.abs(d).toFixed(0)}% vs ${cmp} month${cmp > 1 ? "s" : ""} ago.`);
  }
  if (I.gbp) summary.push(`Customers took ${fmt(cur.gbp.calls + cur.gbp.directions + cur.gbp.websiteClicks)} actions this month — calls, directions and website visits.`);
  if (gaLive) summary.push(`The website drew ${fmt(gaLive.totals.users)} users in the last ${liveDays} days (live Google Analytics).`);
  if (gscLive) summary.push(`Google Search sent ${fmt(gscLive.totals.clicks)} clicks from ${fmt(gscLive.totals.impressions)} impressions in the last ${liveDays} days.`);
  if (tracking.length) summary.push(`${top3} of ${tracking.length} tracked keywords rank in Google's top 3${top3 - top3Prev > 0 ? `, ${top3 - top3Prev} more than ${cmp} month${cmp > 1 ? "s" : ""} ago` : ""}.`);

  const cmpPicker = (
    <span className="ml-auto flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1">
      <span className="px-1.5 text-[10.5px] font-medium text-gray-400">Compare vs</span>
      {[1, 3, 6, 12].map((m) => (
        <button key={m} onClick={() => setCmp(m)} className="ll-mono rounded-lg px-2 py-0.5 text-[11.5px] font-semibold"
          style={cmp === m ? { background: accent, color: "#fff" } : { color: "var(--chip-fg, #6B7280)" }}>
          {m}mo
        </button>
      ))}
      <select value={cmp} onChange={(e) => setCmp(+e.target.value)} className="ll-mono rounded-lg border-0 bg-transparent py-0.5 pl-1 pr-1 text-[11.5px] font-semibold text-gray-500">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} mo</option>)}
      </select>
    </span>
  );

  return (
    <div className="ll-fade space-y-5">
      {/* comparison picker: STICKY — stays reachable however far the page scrolls */}
      <div className="no-print sticky top-2 z-30 -mb-2 flex shadow-sm" style={{ width: "fit-content", marginLeft: "auto" }}>{cmpPicker}</div>
      {/* insight strip */}
      {summary.length > 0 && Vis("overview", "snapshot",
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2 px-5 pt-4">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg" style={{ background: accent + "18", color: accent }}><Activity size={13} /></span>
            <span className="ll-display text-[14.5px] font-semibold">{clientView ? "This month at a glance" : "Snapshot"}</span>
          </div>
          <div className="grid gap-px bg-gray-100 p-px sm:grid-cols-3">
            {summary.map((s, i) => (
              <div key={i} className="flex items-start gap-2 bg-white px-4 py-3 text-[12.5px] leading-relaxed text-gray-600">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0" style={{ color: accent }} /> {s}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* KPI cards — the designed grid is always present; unconnected sources
          render a NotConnectedCard instead of disappearing */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Vis("gbp", "views", anyProfile ? (
          <StatCard icon={Eye} label="Profile views" source={[I.gbp && "GBP", I.bing && "BING", I.apple && "APPLE"].filter(Boolean).join("+")} accent={accent}
            value={fmt(profileViewsSeries[12])} pct={pctDelta(profileViewsSeries[12], profileViewsSeries[12 - cmp])}
            spark={profileViewsSeries} sub="all business profiles" />
        ) : (
          <NotConnectedCard icon={Eye} label="Profile views" hint="Connect Google Business Profile, Bing Places or Apple Maps in Project settings → Data sources." />
        ))}
        {Vis("gbp", "calls", anyProfile ? (
          <StatCard icon={Phone} label="Phone calls" source={[anyProfile && "PROFILES", I.ga && "GA4"].filter(Boolean).join("+")} accent={accent}
            value={fmt(callsSeries[12])} pct={pctDelta(callsSeries[12], callsSeries[12 - cmp])}
            spark={callsSeries} sub="profiles + call events" />
        ) : liveMode && gaLive && liveCallEvt ? (
          <StatCard icon={Phone} label="Phone calls" source="GA4" accent={accent}
            value={fmt(liveCallEvt.value)} pct={halfDelta(liveCallEvt.series)}
            spark={liveCallEvt.series} sub={`call events · last ${liveDays} days`} />
        ) : !liveMode && I.ga ? (
          <StatCard icon={Phone} label="Phone calls" source="GA4" accent={accent}
            value={fmt(callsSeries[12])} pct={pctDelta(callsSeries[12], callsSeries[12 - cmp])}
            spark={callsSeries} sub="profiles + call events" />
        ) : (
          <NotConnectedCard icon={Phone} label="Phone calls" hint="Syncs from business profiles and GA4 call events once connected." />
        ))}
        {Vis("ga", "users", liveMode ? (gaLive ? (
          <StatCard icon={Users} label="Website users" source="GA4" accent={accent}
            value={fmt(gaLive.totals.users)} pct={halfDelta(gaSeries("users"))}
            spark={gaSeries("users")} sub={`last ${liveDays} days · live`} />
        ) : I.ga ? (
          <Card className="p-4"><div className="h-20 animate-pulse rounded-lg bg-gray-100" /></Card>
        ) : (
          <NotConnectedCard icon={Users} label="Website users" hint="Connect Google Analytics 4 in Project settings → Data sources." />
        )) : I.ga ? (
          <StatCard icon={Users} label="Website users" source="GA4" accent={accent}
            value={fmt(cur.ga.users)} pct={pctDelta(cur.ga.users, prev.ga.users)}
            spark={data.months.map((m) => m.ga.users)} />
        ) : (
          <NotConnectedCard icon={Users} label="Website users" hint="Connect Google Analytics 4 in Project settings → Data sources." />
        ))}
        {Vis("gsc", "clicks", liveMode ? (gscLive ? (
          <StatCard icon={MousePointerClick} label="Search clicks" source="GSC" accent={accent}
            value={fmt(gscLive.totals.clicks)} pct={halfDelta(gscSeries("clicks"))}
            spark={gscSeries("clicks")} sub={`last ${liveDays} days · live`} />
        ) : I.gsc ? (
          <Card className="p-4"><div className="h-20 animate-pulse rounded-lg bg-gray-100" /></Card>
        ) : (
          <NotConnectedCard icon={MousePointerClick} label="Search clicks" hint="Connect Google Search Console in Project settings → Data sources." />
        )) : I.gsc ? (
          <StatCard icon={MousePointerClick} label="Search clicks" source="GSC" accent={accent}
            value={fmt(cur.gsc.clicks)} pct={pctDelta(cur.gsc.clicks, prev.gsc.clicks)}
            spark={data.months.map((m) => m.gsc.clicks)} />
        ) : (
          <NotConnectedCard icon={MousePointerClick} label="Search clicks" hint="Connect Google Search Console in Project settings → Data sources." />
        ))}
        {tracking.length > 0 ? (<>
          {Vis("ranks", "insights", <StatCard icon={Target} label="Avg. rank position" source="Ranks" accent={accent}
            value={avgNow != null ? "#" + avgNow.toFixed(1) : "—"} pct={avgPrev != null && avgNow != null ? pctDelta(avgNow, avgPrev) : null} invert
            spark={LABELS.map((_, i) => avgPosDaysAgo(tracking, (12 - i) * 30)).filter((v) => v != null)} />)}
          {Vis("ranks", "insights", <StatCard icon={Target} label="Keywords in top 3" source="Ranks" accent={accent}
            value={top3} pct={top3 - top3Prev} deltaSuffix="" sub="vs comparison" />)}
        </>) : (
          Vis("ranks", "insights", <NotConnectedCard icon={Target} label="Keyword rankings" hint="Track keywords in Website Rank Tracking to see ranking insights here." />)
        )}
        {liveMode && gaLive && gaLive.events?.[0] && Vis("ga", "events", 
          <StatCard icon={Zap} label={gaLive.events[0].name} source="GA4" accent={accent}
            value={fmt(gaLive.events[0].value)} pct={halfDelta(gaLive.events[0].series)}
            spark={gaLive.events[0].series} sub={`top event · last ${liveDays} days`} />
        )}
        {!liveMode && I.ga && Vis("ga", "events", 
          <StatCard icon={Zap} label={topEvents[0]?.name || "events"} source="GA4" accent={accent}
            value={fmt(topEvents[0]?.series[12])} pct={pctDelta(topEvents[0]?.series[12], topEvents[0]?.series[12 - cmp])}
            spark={topEvents[0]?.series} sub="top event" />
        )}
        {liveMode && gaLive && Vis("ga", "conversions", 
          <StatCard icon={BarChart3} label="Conversions" source="GA4" accent={accent}
            value={fmt(gaLive.totals.conversions)} pct={halfDelta(gaSeries("conversions"))}
            spark={gaSeries("conversions")} sub={`last ${liveDays} days · live`} />
        )}
        {!liveMode && I.ga && Vis("ga", "conversions", 
          <StatCard icon={BarChart3} label="Conversions" source="GA4" accent={accent}
            value={fmt(cur.ga.conversions)} pct={pctDelta(cur.ga.conversions, prev.ga.conversions)}
            spark={data.months.map((m) => m.ga.conversions)} />
        )}
      </div>

      {/* social profiles in Google Search — after the core 8, one block per
          platform: impressions left, clicks right, deltas vs the selected
          comparison window */}
      {Vis("overview", "social", <SocialSearchCards project={project} liveMode={liveMode} cmp={cmp} days={liveDays} accent={accent} />)}

      {/* range-aware trend — the card is always present; without any connected
          source it shows an honest empty state instead of a flat zero line */}
      {Vis("overview", "trend",
      <Card className="p-5">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="ll-display text-[15px] font-semibold">{trendTitle}</div>
            <div className="ll-mono text-[11px] text-gray-400">{windowSpan}{isLiveMetric ? "" : ` · ${chartData.length} month${chartData.length > 1 ? "s" : ""}`}</div>
          </div>
          <div className="flex flex-wrap gap-1.5 no-print">
            {Object.entries(METRICS).filter(([, m]) => m.show).map(([key, m]) => (
              <button key={key} onClick={() => setMetric(key)}
                className="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                style={activeMetric === key
                  ? { background: m.color, borderColor: m.color, color: "#fff" }
                  : { borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)", background: "var(--chip-bg, #fff)" }}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {!anyMetric && (
          <div className="flex h-[260px] flex-col items-center justify-center gap-1.5 text-center">
            <Activity size={20} className="text-gray-300" />
            <div className="text-[13px] font-semibold text-gray-400">No trend sources yet</div>
            <div className="max-w-[380px] text-[11.5px] text-gray-400">Connect business profiles, Google Analytics or Search Console in Project settings → Data sources, or track keywords — trends appear here as sources sync.</div>
          </div>
        )}
        {anyMetric && <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="ovGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={mCfg.color} stopOpacity={0.24} />
                <stop offset="100%" stopColor={mCfg.color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} reversed={!!mCfg.invert} width={44}
              domain={mCfg.invert ? ["dataMin - 1", "dataMax + 1"] : undefined} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [mCfg.invert ? "#" + v : fmt(v), mCfg.label]} />
            <Area type="monotone" dataKey="value" name={mCfg.label} stroke={mCfg.color} strokeWidth={2.4} fill="url(#ovGrad)" dot={chartData.length <= 6 ? { r: 3, fill: mCfg.color } : false} activeDot={{ r: 5 }} />
          </AreaChart>
        </ResponsiveContainer>}
      </Card>)}

      {/* top ranked keywords + traffic sources — honest empty states */}
      <div className="grid gap-4 lg:grid-cols-2">
      {Vis("overview", "topKeywords",
      <Card className="h-full p-5">
        <div className="ll-display mb-3 text-[15px] font-semibold">Top Ranked Keywords <span className="text-xs font-normal text-gray-400">best current positions · change vs 30 days ago</span></div>
        {topRanked.length > 0 ? (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                <th className="w-6 py-2 pr-1 font-semibold"></th>
                <th className="py-2 pr-3 font-semibold">Keyword</th>
                <th className="py-2 pr-3 font-semibold">Location</th>
                <th className="py-2 pr-3 font-semibold">Position</th>
                <th className="py-2 font-semibold">30d</th>
              </tr>
            </thead>
            <tbody>
              {topRanked.map((t, i) => (
                <tr key={i} className="border-b border-gray-50 last:border-0">
                  <td className="ll-mono py-2 pr-1 text-right text-[11px] font-semibold text-gray-400">{i + 1}.</td>
                  <td className="py-2 pr-3"><span className="block max-w-44 truncate font-medium text-gray-800" title={t.keyword}>{t.keyword}</span></td>
                  <td className="py-2 pr-3 text-[12px] text-gray-500">
                    <span className="inline-flex max-w-36 items-center gap-1"><MapPin size={11} className="shrink-0 text-gray-400" /><span className="truncate" title={cityLabel(t.city)}>{cityLabel(t.city)}</span></span>
                  </td>
                  <td className="py-2 pr-3"><RankChip pos={t.stats.cur} /></td>
                  <td className="py-2"><PosChange value={t.change} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="flex h-32 flex-col items-center justify-center gap-1 text-center">
            <Target size={17} className="text-gray-300" />
            <div className="text-[12px] font-semibold text-gray-400">No ranked keywords yet</div>
            <div className="text-[11px] text-gray-400">Add keywords in Website Rank Tracking — the best-ranking ones appear here.</div>
          </div>
        )}
      </Card>)}
      {Vis("ga", "sources",
        <Card className="h-full p-5">
          <div className="ll-display mb-1 text-[15px] font-semibold">Traffic sources <span className="text-xs font-normal text-gray-400">GA4 · sessions · {liveMode && gaLive ? `last ${liveDays} days · live` : "this month"}</span></div>
          <div className="mb-3 text-[11px] text-gray-400">Where visitors came from — search engines, social, direct and AI assistants</div>
          {I.ga && srcRows.length > 0 ? (
            <div className="space-y-2.5">
              {srcRows.map((x, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 truncate text-[12.5px] font-medium text-gray-700" title={x.name}>{x.name}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                    <span className="block h-full rounded-full" style={{ width: `${(x.value / maxSrc) * 100}%`, background: x.name === "ChatGPT" ? "#7C3AED" : accent }} />
                  </span>
                  <span className="ll-mono w-12 text-right text-[12px] font-semibold">{fmt(x.value)}</span>
                  <span className="w-14 text-right">{x.pct != null ? <Delta pct={x.pct} /> : <span className="text-[11px] text-gray-300">—</span>}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-32 flex-col items-center justify-center gap-1 text-center">
              <BarChart3 size={17} className="text-gray-300" />
              <div className="text-[12px] font-semibold text-gray-400">{I.ga ? "No traffic data yet" : "Google Analytics not connected"}</div>
              <div className="text-[11px] text-gray-400">{I.ga ? "Source data appears here as GA4 syncs." : "Connect GA4 in Project settings → Data sources to see where visitors come from."}</div>
            </div>
          )}
        </Card>
      )}
      </div>
    </div>
  );
}


/* location picker — searches DataForSEO's OWN locations database (the exact
   list the rank scans validate against) whenever credentials are connected,
   so every town DataForSEO can scan is selectable: "newmarket" offers
   "Newmarket, Ontario, Canada" AND the UK one. The built-in city list is only
   the offline fallback, and free-text "add any city" is gone — a location
   that isn't in DataForSEO's list could never be scanned anyway. */
export function CitySelect({ value, onChange, accent = "#0E7C66", dfs = null }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState(null);   // null = unavailable/idle, [] = searched & none
  const [looking, setLooking] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const dfsReady = !!(dfs?.login && dfs?.password && !String(dfs.login).includes("demo@serpsquad"));
  useEffect(() => {
    if (!dfsReady || q.trim().length < 2) { setRemote(null); setLooking(false); return; }
    let dead = false;
    const t = setTimeout(async () => {
      setLooking(true);
      try {
        /* the first search after a server restart caches the full list — long timeout */
        const r = await fetch("/api/kw/locations", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(150000),
          body: JSON.stringify({ q: q.trim(), dfs: { login: dfs.login, password: dfs.password } }) });
        const d = await r.json().catch(() => ({}));
        if (!dead) setRemote(r.ok ? (d.rows || []) : null);
      } catch { if (!dead) setRemote(null); }
      if (!dead) setLooking(false);
    }, 350);
    return () => { dead = true; clearTimeout(t); };
  }, [q, dfsReady, dfs?.login, dfs?.password]); // eslint-disable-line
  /* a picked DataForSEO name maps onto the tracker's {city, region, country} —
     scans then resolve it back to the exact same location_name */
  const fromDfsName = (name) => {
    const parts = String(name).split(",").map((s) => s.trim()).filter(Boolean);
    return { city: parts[0] || name, region: parts.length > 2 ? parts.slice(1, -1).join(", ") : "", country: parts[parts.length - 1] || "" };
  };
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return ALL_CITIES.slice(0, 8);
    const cp = s.split(",")[0].trim();
    return ALL_CITIES.filter((c) =>
      c.city.toLowerCase().includes(cp) || c.region.toLowerCase().includes(cp) || c.country.toLowerCase().includes(cp)
    ).slice(0, 8);
  }, [q]);
  const showRemote = q.trim().length >= 2 && Array.isArray(remote) && remote.length > 0;

  return (
    <div ref={boxRef} className="relative">
      <button onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-[13px]">
        {value ? (
          <span className="flex items-center gap-1.5">
            <MapPin size={13} className="text-gray-400" />
            {cityLabel(value)} <span className="text-[11px] text-gray-400">· {COUNTRY_LABEL[value.country] || value.country}</span>
          </span>
        ) : <span className="text-gray-400">Search any city…</span>}
        <ChevronDown size={14} className="text-gray-400" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={dfsReady ? "Search every city DataForSEO covers — e.g. Newmarket" : "Search a city…"}
            className="mb-1.5 w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]" />
          <div className="max-h-52 overflow-y-auto">
            {showRemote && remote.map((r) => {
              const c = fromDfsName(r.name);
              return (
                <button key={r.name} onClick={() => { onChange(c); setOpen(false); setQ(""); }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-gray-50">
                  <span className="min-w-0 truncate"><span className="font-medium">{c.city}</span>{c.region ? <span className="text-gray-400">, {c.region}</span> : null}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {r.type && r.type !== "City" && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-gray-400">{r.type}</span>}
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">{COUNTRY_LABEL[c.country] || c.country}</span>
                  </span>
                </button>
              );
            })}
            {!showRemote && results.map((c) => (
              <button key={cityKey(c)} onClick={() => { onChange(c); setOpen(false); setQ(""); }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] hover:bg-gray-50">
                <span><span className="font-medium">{c.city}</span><span className="text-gray-400">, {c.region}</span></span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">{COUNTRY_LABEL[c.country]}</span>
              </button>
            ))}
            {looking && <div className="px-3 py-2 text-[11.5px] text-gray-400">Searching DataForSEO's locations… <span className="text-gray-300">(the first search after a restart caches the full list — up to a minute)</span></div>}
            {!looking && q.trim().length >= 2 && !showRemote && results.length === 0 && (
              <div className="px-3 py-2 text-[12px] text-gray-400">{dfsReady ? "No matching location in DataForSEO's database." : "No match — connect DataForSEO in API settings to search every city it covers."}</div>
            )}
            {results.length === 0 && !q.trim() && <div className="px-3 py-2 text-[12px] text-gray-400">Type a city name…</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function AddKeywordModal({ project, dfsConnected, onClose, onAdd, accent, dfs = null, initial = null }) {
  const [domain, setDomain] = useState(project.website);
  const [keywords, setKeywords] = useState("");
  const [engine, setEngine] = useState(initial?.engine || "Google");
  const [city, setCity] = useState(initial?.city || null);
  const [device, setDevice] = useState(initial?.device || "Mobile");
  const [reportingType, setReportingType] = useState(initial?.reportingType || "Recurring");
  const [rerunDays, setRerunDays] = useState(initial?.rerunDays || 1);
  /* the cities this project already tracks, each ONCE, with the exact city
     record its keywords carry — picking one keeps new keywords in that
     group (a fresh search can return the same place as a different record,
     which used to open a second "city") */
  const tracked = useMemo(() => {
    const seen = new Map();
    for (const t of project.tracking || []) if (t.city && typeof t.city === "object" && !seen.has(cityKey(t.city))) seen.set(cityKey(t.city), { city: t.city, n: 0 });
    for (const t of project.tracking || []) if (t.city && typeof t.city === "object") seen.get(cityKey(t.city)).n++;
    return [...seen.values()];
  }, [project.tracking]);
  const [scrape, setScrape] = useState(dfsConnected ? "DataForSEO SERP API" : "My Own IP");
  const valid = domain.trim() && keywords.trim() && city;
  const kwCount = keywords.split(/\n|,/).filter((k) => k.trim()).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="ll-display text-lg font-semibold">Add keywords to track</div>
            <div className="text-[12px] text-gray-400">Each keyword is checked at its city level for accurate local rankings.</div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>

        <div className="space-y-3.5">
          <Labeled label="Domain">
            <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" className={inputCls} />
          </Labeled>
          <Labeled label="Keywords — one per line">
            <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={3}
              placeholder={"dentist near me\nteeth whitening"} className={inputCls} />
          </Labeled>
          <div className="grid grid-cols-2 gap-3">
            <Labeled label="Search engine">
              <Seg options={["Google", "Bing"]} value={engine} onChange={setEngine} accent={accent} />
            </Labeled>
            <Labeled label="Search device">
              <Seg options={["Mobile", "Desktop"]} value={device} onChange={setDevice} icons={[Smartphone, Monitor]} accent={accent} />
            </Labeled>
          </div>
          <Labeled label="Targeted city">
            {tracked.length > 0 && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-gray-400">Already tracked:</span>
                {tracked.map(({ city: c, n }) => {
                  const on = city && cityKey(city) === cityKey(c);
                  return (
                    <button key={cityKey(c)} onClick={() => setCity(c)} title={`Add to the ${cityLabel(c)} group (${n} keyword${n === 1 ? "" : "s"})`}
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium"
                      style={on ? { borderColor: accent, color: accent, background: accent + "0D" } : { borderColor: "#E5E7EB", color: "#4B5563" }}>
                      <MapPin size={11} />{cityLabel(c)}<span className="ll-mono text-[10px] text-gray-400">{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <CitySelect value={city} onChange={setCity} accent={accent} dfs={dfs} />
            {tracked.length > 0 && <div className="mt-1 text-[10.5px] text-gray-400">Pick a tracked city above to keep the new keywords in its group; search only for a new location.</div>}
          </Labeled>
          <Labeled label="Reporting type">
            <Seg options={["One time", "Recurring"]} value={reportingType} onChange={setReportingType} accent={accent} />
          </Labeled>
          {reportingType === "Recurring" && (
            <Labeled label={`Rerun every ${rerunDays} day${rerunDays > 1 ? "s" : ""}`}>
              <div className="flex items-center gap-3">
                <input type="range" min={1} max={30} value={rerunDays} onChange={(e) => setRerunDays(+e.target.value)}
                  className="w-full" style={{ accentColor: accent }} />
                <input type="number" min={1} max={30} value={rerunDays}
                  onChange={(e) => setRerunDays(Math.min(30, Math.max(1, +e.target.value || 1)))}
                  className="ll-mono w-16 rounded-lg border border-gray-200 px-2 py-1.5 text-center text-[13px]" />
              </div>
            </Labeled>
          )}
          <Labeled label="Scrape SERP with">
            <div className="space-y-1.5">
              {["DataForSEO SERP API", "My Own IP"].map((opt) => {
                const disabled = opt === "DataForSEO SERP API" && !dfsConnected;
                return (
                  <button key={opt} disabled={disabled} onClick={() => setScrape(opt)}
                    className="flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left disabled:opacity-50"
                    style={{ borderColor: scrape === opt ? accent : "#E5E7EB", background: scrape === opt ? accent + "0A" : "#fff" }}>
                    <span className="mt-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2" style={{ borderColor: scrape === opt ? accent : "#D1D5DB" }}>
                      {scrape === opt && <span className="h-2 w-2 rounded-full" style={{ background: accent }} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium">{opt}
                        {opt === "DataForSEO SERP API" && !disabled && kwCount > 0 && <DfsCostChip requests={kwCount} kind={engine === "Bing" ? "bingQueue" : "organicQueue"} depth={100} />}
                      </span>
                      <span className="block text-[11px] text-gray-400">
                        {opt === "My Own IP"
                          ? "Fetches SERPs from your server's IP — free, but results can be blocked or personalized."
                          : disabled
                            ? "Add your company DataForSEO API in Company Settings → API settings."
                            : `Uses your company DataForSEO API — geo-precise and never blocked. Recommended. One scan per keyword${reportingType === "Recurring" ? ", then again on every rerun" : ""}.`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Labeled>
          {scrape === "DataForSEO SERP API" && dfsConnected && kwCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-[11.5px] text-amber-800">
              <span>Initial scan of <b>{kwCount}</b> keyword{kwCount === 1 ? "" : "s"} on <b>{engine}</b>:</span>
              <DfsCostChip requests={kwCount} kind={engine === "Bing" ? "bingQueue" : "organicQueue"} depth={100} />
              {reportingType === "Recurring" && <span className="text-amber-700">· repeats every {rerunDays} day{rerunDays > 1 ? "s" : ""}</span>}
            </div>
          )}
          <button disabled={!valid}
            onClick={() => {
              const list = keywords.split(/\n|,/).map((k) => k.trim()).filter(Boolean);
              onAdd(list.map((kw) => ({
                id: "t" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
                domain: domain.trim().replace(/^https?:\/\//, ""),
                keyword: kw, engine, city, device, reportingType,
                rerunDays: reportingType === "Recurring" ? rerunDays : null,
                scrape, days: 1,
              })));
            }}
            className="w-full rounded-xl py-2.5 text-[13.5px] font-semibold text-white disabled:opacity-40"
            style={{ background: accent }}>
            Start tracking {kwCount || ""} keyword{kwCount === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* tiny corner badge on Map-pack / AI-Overview chips: places moved since the
   previous scan that captured that surface, or NEW on first appearance */
const FeatBadge = ({ cur, prev }) => {
  if (cur == null || prev === undefined) return null;
  if (prev === null) return <span className="absolute -bottom-1.5 -right-1.5 rounded border border-emerald-100 bg-white px-0.5 text-[7.5px] font-bold leading-[11px] text-emerald-600 shadow-sm">NEW</span>;
  const d = prev - cur;                       // positions are ranks: smaller = better
  if (!d) return null;
  return <span className={"absolute -bottom-1.5 -right-1.5 rounded border border-gray-100 bg-white px-0.5 text-[8px] font-bold leading-[11px] shadow-sm " + (d > 0 ? "text-emerald-600" : "text-red-500")}>{d > 0 ? "\u25b2" : "\u25bc"}{Math.abs(d)}</span>;
};

export function RankTrackingView({ project, tracking, dfsConnected, accent, onAdd, onDelete, onDeleteMany = null, onRerun, onSetVolumes = null, onSetPaused = null, readOnly = false, dfs, clientView = false, onSetWidget = null }) {
  const Vis = makeVis(project.widgets, clientView ? null : onSetWidget);
  /* client rows carry only the keyword and its numbers, so they can be tight */
  const rowPy = clientView ? "py-1.5" : "py-3";
  const [cityFilter, setCityFilter] = useState("All cities");
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const W = project.widgets.ranks;
  const [selected, setSelected] = useState(new Set());
  /* scans run as global background jobs (src/lib/scanjobs.js) — navigating to
     another page never interrupts them; this view just renders the job state */
  const { get: getJob } = useScanJobs();
  const jobKey = "ranks:" + project.id;
  const job = getJob(jobKey);
  const rerunning = job?.status === "running";
  const rerunResult = job?.status === "done" ? job.summary : job?.status === "error" ? { error: job.error } : null;
  /* Live rankings ↔ Ranking history ↔ All cities */
  const [tab, setTab] = useState("live");
  const [histDay, setHistDay] = useState(null);
  const [openCity, setOpenCity] = useState(null);

  const cities = [...new Set(tracking.map((t) => cityLabel(t.city)))];

  /* ---- dynamic change columns: they follow the recurring scan interval.
     N-day recurring → N d, 2N d, then the month-scale window (7-day scans
     show 7d/14d/30d, 10-day scans 10d/20d/30d, daily keeps 1d/7d/30d). ---- */
  const modeN = (() => {
    const counts = {};
    tracking.forEach((t) => { if (t.reportingType === "Recurring" && t.rerunDays) counts[t.rerunDays] = (counts[t.rerunDays] || 0) + 1; });
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? +best[0] : 1;
  })();
  const DELTA_DAYS = modeN === 1 ? [1, 7, 30] : [...new Set([modeN, modeN * 2, modeN * 2 < 30 ? 30 : modeN * 3])];
  /* change vs D days ago — real projects read the DATED scan log (never index
     guessing), demo projects read the daily mock series */
  const deltaFor = (t, d) => {
    if (t.stats.cur == null) return null;
    if (project.demoMode !== false) { const at = t.positions[t.positions.length - 1 - d]; return at == null ? null : at - t.stats.cur; }
    const cutoff = Date.now() - d * 864e5;
    const past = [...(t.scans || [])].reverse().find((s) => s.t <= cutoff && s.p != null);
    return past ? past.p - t.stats.cur : null;
  };

  /* ---- search volume per keyword (for its city): real projects pull ONE
     flat-priced Google Ads request per city and cache results ~35 days on
     each entry; demo projects show deterministic demo volumes ---- */
  const svOf = (t) => {
    if (t.sv) return t.sv;
    if (project.demoMode === false) return null;
    const r = mulberry32(hashStr("sv|" + t.keyword + cityKey(t.city)));
    const base = 40 + Math.floor(r() * 2400);
    return { v: Math.round(base / 10) * 10, monthly: Array.from({ length: 12 }, (_, i) => ({ m: i + 1, v: Math.max(10, Math.round(base * (0.65 + r() * 0.7))) })), demo: true };
  };
  const volBusy = useRef(false);
  useEffect(() => {
    if (project.demoMode !== false || !dfsConnected || readOnly || !onSetVolumes || volBusy.current) return;
    const stale = Date.now() - 35 * 864e5;
    const missing = tracking.filter((t) => !t.sv || (t.sv.t || 0) < stale);
    if (!missing.length) return;
    volBusy.current = true;
    (async () => {
      try {
        const byCity = {};
        missing.forEach((t) => { (byCity[cityKey(t.city)] = byCity[cityKey(t.city)] || []).push(t); });
        for (const group of Object.values(byCity)) {
          const res = await fetch("/api/kw/volume", {
            method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(90000),
            body: JSON.stringify({ keywords: group.map((t) => t.keyword), city: group[0].city, dfs: dfs?.login && dfs?.password && !dfs.login.includes("demo@serpsquad") ? dfs : undefined }),
          });
          if (!res.ok) continue; // volumes are an enhancement — never block the table
          const d = await res.json();
          const ts = Date.now();
          const updates = group.map((t) => ({ id: t.id, sv: { ...(d.volumes[t.keyword.toLowerCase()] || { v: null, monthly: [] }), t: ts } }));
          onSetVolumes(updates);
        }
      } catch { /* offline / unconfigured — the column shows an em-dash */ }
      volBusy.current = false;
    })();
  }, [project.id, tracking.length, dfsConnected]); // eslint-disable-line

  /* local map-pack position: real projects read the latest scan; demo shows
     a deterministic sample so the column demonstrates itself */
  const mapOf = (t) => {
    if (project.demoMode === false) return t.mapPos ?? null;
    const r = mulberry32(hashStr("mp|" + t.id));
    return r() < 0.4 ? 1 + Math.floor(r() * 3) : null;
  };
  /* AI Overview citation position — extracted from the SAME SERP scan (zero
     extra DataForSEO cost), so it follows exactly the map-pack pattern */
  const aiOf = (t) => {
    if (project.demoMode === false) return t.aiPos ?? null;
    const r = mulberry32(hashStr("ai|" + t.id));
    return r() < 0.35 ? 1 + Math.floor(r() * 6) : null;
  };
  /* the surface's position on the PREVIOUS scan that captured it — feeds the
     corner change badge. undefined = no earlier capture (no badge);
     null = previously absent (the badge reads NEW). */
  const prevFeature = (t, key) => {
    const sc = (t.scans || []).filter((x) => x[key] !== undefined);
    return sc.length >= 2 ? sc[sc.length - 2][key] : undefined;
  };
  const featPrev = (t, key, cur) => {
    if (project.demoMode === false) return prevFeature(t, key);
    if (cur == null) return undefined;
    const r = mulberry32(hashStr(key + "prev|" + t.id));
    const x = r();
    if (x < 0.28) return null;                                  // newly picked up → NEW
    if (x < 0.55) return cur;                                   // unchanged → no badge
    if (x < 0.85) return cur + 1 + Math.floor(r() * 2);         // improved → ▲
    return cur > 1 ? cur - 1 : cur;                             // slipped → ▼ (or flat at #1)
  };

  /* ---- Last updated: when this keyword's position was last checked.
     Real projects read the scan log (the newest scan, or the stamp the scan
     left on the entry). Demo projects have no scans, so they show a fixed
     made-up age per keyword; a demo rerun then shows its real time.
     `now` ticks once a minute so "9 minutes ago" keeps counting. ---- */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const lastScanOf = (t) => {
    let at = +t.lastScanAt || 0;
    for (const sc of t.scans || []) if (+sc.t > at) at = +sc.t;
    return at || null;
  };
  /* { at, age, demo } — age in ms; null when the keyword was never checked */
  const updatedOf = (t) => {
    const at = lastScanOf(t);
    if (at) return { at, age: Math.max(0, now - at), demo: false };
    if (project.demoMode === false || t.stats.cur == null) return null;
    const r = mulberry32(hashStr("upd|" + t.id));
    return { at: null, age: (4 + Math.floor(r() * 56)) * 60000, demo: true };
  };
  /* a recurring keyword that has not been checked for twice its interval */
  const overdue = (t, u) => !u.demo && !t.paused && t.reportingType === "Recurring" && t.rerunDays > 0 && u.age > (t.rerunDays * 2 + 1) * 864e5;

  /* column visibility — the "View" menu top-right; persisted per browser */
  const COLS = [["volume", "Volume"], ["strend", "Search trend"], ["start", "Start"], ["current", "Current (web)"], ["map", "Map pack"], ["ai", "AI Overview"], ["changes", "Change columns"], ["life", "Lifetime"], ["url", "Ranking URL"], ["updated", "Last updated"]];
  const [cols, setCols] = useState(() => { try { return JSON.parse(localStorage.getItem("ss_rank_cols") || "{}"); } catch { return {}; } });
  const colOn = (k) => cols[k] !== false;
  const toggleCol = (k) => setCols((c) => { const n = { ...c, [k]: !(c[k] !== false) }; try { localStorage.setItem("ss_rank_cols", JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const [colsOpen, setColsOpen] = useState(false);
  /* The column menu is positioned against the VIEWPORT, not the button.
     It used to hang off the button's right edge (`absolute right-0`): when
     the toolbar wraps and the View button sits at the left of the card, the
     menu ran past the card's edge and the card's overflow clipped it. Fixed
     positioning escapes that clip, and the coordinates are clamped so the
     menu is always fully on screen, opening upward when there is no room
     below. It closes on outside click, scroll, resize and Escape. */
  const colsBtnRef = useRef(null);
  const colsMenuRef = useRef(null);
  const [colsPos, setColsPos] = useState(null);
  const COLS_MENU_W = 208;
  const toggleColsMenu = () => {
    if (colsOpen) { setColsOpen(false); return; }
    const r = colsBtnRef.current?.getBoundingClientRect();
    if (r) {
      const h = 40 + COLS.length * 32;                         // header + one row per column
      const left = Math.max(8, Math.min(r.left, window.innerWidth - COLS_MENU_W - 8));
      const below = r.bottom + 4;
      /* below the button when it fits; otherwise above it, anchored by the
         menu's bottom edge so it sits flush whatever its real height is */
      setColsPos(below + h <= window.innerHeight - 8 || r.top < h + 12
        ? { left, top: Math.min(below, Math.max(8, window.innerHeight - h - 8)) }
        : { left, bottom: window.innerHeight - r.top + 4 });
    }
    setColsOpen(true);
  };
  useEffect(() => {
    if (!colsOpen) return undefined;
    const close = () => setColsOpen(false);
    const onKey = (e) => { if (e.key === "Escape") close(); };
    /* the page scrolling moves the button out from under the menu, so close;
       scrolling INSIDE the menu (a short screen) must not */
    const onScroll = (e) => { if (!(e.target instanceof Node && colsMenuRef.current?.contains(e.target))) close(); };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("resize", close); window.removeEventListener("scroll", onScroll, true); window.removeEventListener("keydown", onKey); };
  }, [colsOpen]);
  const visColCount = 3 + ["volume", "strend", "start", "current", "map", "ai", "life", "url", "updated"].filter(colOn).length + (colOn("changes") ? DELTA_DAYS.length : 0);

  /* column sorting — defaults to best current positions on top */
  const [sort, setSort] = useState({ key: "cur", dir: "asc" });
  const sortVal = (t) => (sort.key === "keyword" ? t.keyword.toLowerCase() : sort.key === "volume" ? svOf(t)?.v : sort.key === "map" ? mapOf(t) : sort.key === "ai" ? aiOf(t) : sort.key === "updated" ? updatedOf(t)?.age : sort.key.startsWith("dd") ? deltaFor(t, +sort.key.slice(2)) : t.stats[sort.key]);
  const rows = tracking.filter((t) =>
    (cityFilter === "All cities" || cityLabel(t.city) === cityFilter) &&
    (!search.trim() || t.keyword.toLowerCase().includes(search.trim().toLowerCase()))
  ).sort((a, b) => {
    const va = sortVal(a), vb = sortVal(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1; // unscanned rows sink to the bottom either direction
    if (vb == null) return -1;
    return (va < vb ? -1 : va > vb ? 1 : 0) * (sort.dir === "asc" ? 1 : -1);
  });
  const sortBy = (key, defDir = "asc") => setSort((s) => ({ key, dir: s.key === key ? (s.dir === "asc" ? "desc" : "asc") : defDir }));
  const SortTh = ({ k, defDir = "asc", children, className = "px-3 py-3" }) => (
    <th className={className + " cursor-pointer select-none font-semibold hover:text-gray-600"} onClick={() => sortBy(k, defDir)}>
      <span className="inline-flex items-center gap-0.5">{children}{sort.key === k && <span className="text-[9px]" style={{ color: accent }}>{sort.dir === "asc" ? "▲" : "▼"}</span>}</span>
    </th>
  );

  /* scan history: every rerun stores { t, p, u } per keyword — the union of
     scan days feeds the history date picker (newest first) */
  const scanDays = [...new Set(tracking.flatMap((t) => (t.scans || []).map((s) => new Date(s.t).toISOString().slice(0, 10))))].sort().reverse();
  const activeDay = histDay && scanDays.includes(histDay) ? histDay : scanDays[0] || null;
  const dayEnd = activeDay ? new Date(activeDay + "T23:59:59.999").getTime() : 0;
  const histRows = !activeDay ? [] : rows.map((t) => {
    const past = (t.scans || []).filter((s) => s.t <= dayEnd).sort((a, b) => a.t - b.t);
    const cur = past[past.length - 1] || null;
    const prev = past.length > 1 ? past[past.length - 2] : null;
    return { ...t, hist: cur, histChange: cur && prev && cur.p != null && prev.p != null ? prev.p - cur.p : null };
  }).filter((t) => t.hist);

  const toggleSelect = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  /* Select-all selects ALL listed rows — paused ones included.

     It used to skip paused rows as a scan-cost guard, and that guard checked
     a different set than the header checkbox displayed: the toggle filled
     `runnable` while the checkbox compared against `rows`, so the box could
     never read as checked — and on a list where EVERY keyword is paused
     (which is exactly how these projects are configured) select-all built an
     empty set and selected nothing, while unticking "worked" because the
     same empty set clears. It also made select-all → Resume impossible, the
     one bulk action an all-paused list needs. Pause still excludes keywords
     from automatic recurring scans; it does not make a row unselectable. */
  const toggleAll = () => setSelected(
    rows.length > 0 && rows.every((r) => selected.has(r.id)) ? new Set() : new Set(rows.map((r) => r.id)));
  const pausedCount = tracking.filter((t) => t.paused).length;
  const selectedRows = [...selected].map((id) => tracking.find((t) => t.id === id)).filter(Boolean);
  const allSelectedPaused = selectedRows.length > 0 && selectedRows.every((t) => t.paused);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  /* one scan runner for both flows: "Rerun now" on selected keywords AND the
     automatic initial scan right after keywords are added (real projects).
     Runs as a global background job — finishing is guaranteed even if the
     user navigates to any other page mid-scan. */
  const hdrs = () => ({ "Content-Type": "application/json", "X-SS-Token": localStorage.getItem("ss_token") || "" });
  const credsFor = () => (dfs?.login && dfs?.password && !dfs.login.includes("demo@serpsquad") ? dfs : undefined);
  /* Watch a SERVER-SIDE run. The server owns the scan now (server/index.js
     rank runs): it posts, retries with backoff, falls back to live, writes
     every landed position into the workspace and keeps going after this tab
     is closed. This loop only mirrors progress and applies what has landed
     so the table fills in while the page is open. */
  const followRun = async (runId, total, setProgress) => {
    const j = getJob(jobKey); if (j) j.runId = runId;
    let since = 0, ok = 0, failed = [], last = null, misses = 0;
    for (let poll = 0; ; poll++) {
      /* Stop scan cuts this wait short (job.wake), so the tracker shows the stop at once */
      await new Promise((r) => { const t = setTimeout(r, poll === 0 ? 4000 : 8000); const jw = getJob(jobKey); if (jw) jw.wake = () => { clearTimeout(t); r(); }; });
      let st;
      try {
        const sr = await fetch("/api/rank/run/status", { method: "POST", headers: hdrs(), signal: AbortSignal.timeout(30000), body: JSON.stringify({ projectId: project.id, runId, since }) });
        if (!sr.ok) throw new Error(await sr.text());
        st = (await sr.json()).runs?.[0]; misses = 0;
      } catch (e) {
        /* the server keeps scanning while we cannot reach it — keep watching */
        if (++misses > 40) throw new Error("Lost contact with the API server. The scan continues on the server — reopen this page later to see the results.");
        setProgress({ done: ok, total, note: "reconnecting to the server…" }); continue;
      }
      if (!st) throw new Error("That scan is no longer on the server.");
      last = st;
      const fresh = st.updated || [];
      if (fresh.length) {
        since = Math.max(since, ...fresh.map((u) => +u.at || 0));
        onRerun?.(fresh.map((u) => ({ id: u.id, newPos: u.position ?? 101, url: u.url || null, mapPos: u.mapPos ?? null, packShown: !!u.packShown, aiPos: u.aiPos ?? null, aiShown: !!u.aiShown, aiRefs: u.aiRefs ?? 0, at: u.at })));
        ok += fresh.length;
      }
      const mins = (t) => (t && t !== Infinity ? Math.max(0, Math.round((Date.now() - t) / 60000)) + " min" : null);
      const note = st.status === "paused" ? `paused — ${st.reason || "waiting"}`
        : st.posted ? `${st.posted} in DataForSEO's queue${mins(st.oldestPostedAt) ? ` (oldest ${mins(st.oldestPostedAt)})` : ""}${st.pending ? ` · ${st.pending} waiting to retry` : ""}${st.failed ? ` · ${st.failed} failed` : ""}${st.lastError ? ` · last: ${String(st.lastError).slice(0, 90)}` : ""}`
        : st.pending ? `${st.pending} waiting to post${st.lastError ? ` · last: ${String(st.lastError).slice(0, 90)}` : ""}` : (st.status === "queued" ? "queued on the server" : undefined);
      setProgress({ done: st.done, total: st.total || total, note });
      if (st.status === "done" || st.status === "cancelled") { failed = st.errors || []; ok = st.done; break; }
    }
    const wasStopped = last?.status === "cancelled";
    if (!ok && !wasStopped) throw new Error(failed.length ? `All ${failed.length} scan${failed.length > 1 ? "s" : ""} failed — ${String(failed[0].error || "").slice(0, 140)}` : "No positions came back from the scan.");
    const depthUsed = last?.depth || 100;
    return { ok, failed: failed.length, firstError: failed[0] ? `${failed[0].keyword ? failed[0].keyword + ": " : ""}${String(failed[0].error || "").slice(0, 120)}` : null, live: true, server: true,
      stopped: wasStopped, unchecked: wasStopped ? (last?.stopped || 0) : 0,
      billed: last?.billedTasks || 0, liveBilled: last?.liveTasks || 0,
      spend: dfsCost(last?.billedTasks || 0, "organicQueue", depthUsed) + dfsCost(last?.liveTasks || 0, "organic", depthUsed) };
  };
  const runScan = (list) => {
    if (!list.length) return;
    const started = startScanJob(jobKey, `Rank scan · ${project.name} — ${list.length} keyword${list.length > 1 ? "s" : ""}`, async (setProgress) => {
      const entries = list.map((e) => ({ id: e.id, keyword: e.keyword, city: e.city, device: e.device, engine: e.engine, domain: e.domain }));
      setProgress({ done: 0, total: entries.length, note: "handing the scan to the server" });
      let res = null;
      try {
        res = await fetch("/api/rank/run", { method: "POST", headers: hdrs(), signal: AbortSignal.timeout(60000), body: JSON.stringify({ projectId: project.id, entries, dfs: credsFor(), depth: 100 }) });
      } catch (e) { if (project.demoMode === false) throw new Error("The API server isn't reachable — " + String(e?.message || e).slice(0, 100)); }
      if (res?.ok) {
        const { runId, total } = await res.json();
        if (!runId) throw new Error("Those keywords are already being scanned.");
        return followRun(runId, total || entries.length, setProgress);
      }
      if (res && project.demoMode === false) {
        /* REAL projects never fabricate positions — surface the failure honestly */
        const d = await res.json().catch(() => ({}));
        throw new Error(d.detail || d.error || `HTTP ${res.status}`);
      }
      /* DEMO fallback: deterministic-ish nudge, clearly labeled in the result toast */
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
      const updates = entries.map((e) => {
        const entry = tracking.find((t) => t.id === e.id);
        const shift = Math.round((Math.random() - 0.45) * 3);
        return { id: e.id, newPos: Math.max(1, Math.min(60, (entry?.stats.cur ?? 30) + shift)), url: null };
      });
      onRerun?.(updates);
      return { ok: updates.length, failed: 0, firstError: null, live: false, billed: 0, liveBilled: 0, spend: 0 };
    });
    if (started) setSelected(new Set());
  };
  /* a run started earlier — from this tab before a reload, another device, or
     the "every N days" schedule — is still going on the server: pick it up */
  useEffect(() => {
    if (readOnly || clientView) return;
    let gone = false;
    (async () => {
      try {
        const sr = await fetch("/api/rank/run/status", { method: "POST", headers: hdrs(), signal: AbortSignal.timeout(20000), body: JSON.stringify({ projectId: project.id }) });
        if (!sr.ok || gone) return;
        const active = ((await sr.json()).runs || []).find((r) => r.status === "queued" || r.status === "running" || r.status === "paused");
        if (active && getJob(jobKey)?.status !== "running") {
          startScanJob(jobKey, `Rank scan · ${project.name} — ${active.total} keyword${active.total === 1 ? "" : "s"} (running on the server)`, (setProgress) => followRun(active.id, active.total, setProgress));
        }
      } catch { /* server unreachable — nothing to resume */ }
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);
  /* Stop scan: the server ends the run at once; say so here, and say why if it could not */
  const [stopping, setStopping] = useState(false);
  const [stopErr, setStopErr] = useState(null);
  useEffect(() => { if (!rerunning) setStopping(false); }, [rerunning]);
  const stopScan = async () => {
    const j = getJob(jobKey);
    if (!j?.runId || stopping) return;
    setStopping(true); setStopErr(null);
    try {
      const res = await fetch("/api/rank/run/cancel", { method: "POST", headers: hdrs(), signal: AbortSignal.timeout(30000), body: JSON.stringify({ runId: j.runId }) });
      if (!res.ok) throw new Error(res.status === 403 ? "Only a signed-in team member can stop a scan." : `the server answered HTTP ${res.status}`);
      j.wake?.();
    } catch (e) { setStopping(false); setStopErr("The scan could not be stopped: " + String(e?.message || e).slice(0, 140)); }
  };
  const doRerun = () => runScan([...selected].map((id) => tracking.find((t) => t.id === id)).filter(Boolean));

  /* real projects can hold entries that were never scanned (cur == null) —
     stats only average what actually has positions */
  const ranked = rows.filter((t) => t.stats.cur != null);
  const top3 = ranked.filter((t) => t.stats.cur <= 3).length;
  const top10 = ranked.filter((t) => t.stats.cur <= 10).length;
  const top20 = ranked.filter((t) => t.stats.cur <= 20).length;
  const inPack = rows.filter((t) => { const m = mapOf(t); return m != null && m <= 3; }).length;

  /* ---- overview comparison: previous scan / 7d / 14d / 30d / lifetime ----
     every card compares its count against the chosen point; positions come
     from the dated scan log (real projects) or the daily series (demo) */
  const [cmpMode, setCmpMode] = useState("prev");
  const CMP_MODES = [["prev", "Prev scan"], ["7", "7D"], ["14", "14D"], ["30", "30D"], ["life", "Lifetime"]];
  const cmpLabel = cmpMode === "prev" ? "previous scan" : cmpMode === "life" ? "first scan" : cmpMode + "d ago";
  const posAtCmp = (t) => {
    if (cmpMode === "life") return t.stats.start ?? null;
    if (cmpMode === "prev") {
      if (project.demoMode !== false) return t.positions[t.positions.length - 2] ?? null;
      const scans = (t.scans || []).filter((s) => s.p != null);
      return scans.length > 1 ? scans[scans.length - 2].p : null;
    }
    if (project.demoMode !== false) return t.positions[t.positions.length - 1 - +cmpMode] ?? null;
    const cutoff = Date.now() - +cmpMode * 864e5;
    const past = [...(t.scans || [])].reverse().find((s) => s.t <= cutoff && s.p != null);
    return past ? past.p : null;
  };
  const cmpDelta = (t) => { if (t.stats.cur == null) return null; const p = posAtCmp(t); return p == null ? null : p - t.stats.cur; };
  const improvedCmp = rows.filter((t) => (cmpDelta(t) ?? 0) > 0).length;
  const declinedCmp = rows.filter((t) => (cmpDelta(t) ?? 0) < 0).length;
  const countAtCmp = (max) => rows.filter((t) => { const p = posAtCmp(t); return p != null && p <= max; }).length;
  const cmpSub = (now, before) => {
    const d = now - before;
    return d === 0 ? `±0 vs ${cmpLabel}` : `${d > 0 ? "+" : ""}${d} vs ${cmpLabel}`;
  };
  const dist = [
    { name: "Top 3", value: rows.filter((t) => t.stats.cur <= 3).length },
    { name: "4–10", value: rows.filter((t) => t.stats.cur > 3 && t.stats.cur <= 10).length },
    { name: "11–20", value: rows.filter((t) => t.stats.cur > 10 && t.stats.cur <= 20).length },
    { name: "21+", value: rows.filter((t) => t.stats.cur > 20).length },
  ];

  return (
    <div className="ll-fade space-y-5">
      {/* sticky compare bar — DIRECT child of the view root so it stays pinned
          for the entire page, not just the stat-card block */}
      {Vis("ranks", "insights", 
        <div className="no-print sticky top-2 z-30 flex justify-end">
          <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm">
            <span className="mx-1 text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Compare vs</span>
            {CMP_MODES.map(([k, label]) => (
              <button key={k} onClick={() => setCmpMode(k)}
                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors"
                style={cmpMode === k ? { background: accent, color: "#fff" } : { background: "#F3F4F6", color: "#6B7280" }}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {Vis("ranks", "insights", 
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard icon={Target} label="Keywords tracked" source="Ranks" accent={accent} value={rows.length} sub={`${cities.length} cit${cities.length === 1 ? "y" : "ies"}`} />
            <StatCard icon={MapPin} label="In Google 3-Pack" source="Ranks" accent={accent} value={inPack} sub={rows.length ? `${Math.round((inPack / rows.length) * 100)}% of tracked` : ""} />
            <StatCard icon={Target} label="Top 3" source="Ranks" accent={accent} value={top3} sub={cmpSub(top3, countAtCmp(3))} />
            <StatCard icon={Target} label="Top 10" source="Ranks" accent={accent} value={top10} sub={cmpSub(top10, countAtCmp(10))} />
            <StatCard icon={Target} label="Top 20" source="Ranks" accent={accent} value={top20} sub={cmpSub(top20, countAtCmp(20))} />
            <StatCard icon={ArrowUpRight} label="Movement" source="Ranks" accent={accent} value={`↑${improvedCmp} / ↓${declinedCmp}`} sub={`up / down vs ${cmpLabel}`} />
          </div>
        </div>
      )}

      {rows.length > 0 && Vis("ranks", "distribution", 
        <Card className="p-5">
          <div className="ll-display mb-3 text-[15px] font-semibold">Ranking distribution</div>
          <ResponsiveContainer width="100%" height={120}>
            <BarChart data={dist} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={48} tick={{ fontSize: 12, fill: "#6B7280" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill={accent} radius={[0, 6, 6, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {Vis("ranks", "table", 
        <Card className="overflow-hidden">
          {/* tab bar: live table ↔ dated scan history */}
          <div className="flex items-center gap-1 border-b border-gray-100 px-5 pt-2 no-print">
            {[["live", "Live rankings"], ["history", "Ranking history"], ["cities", "All cities"]].map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)}
                className="-mb-px px-3.5 py-2.5 text-[12.5px] font-semibold transition-colors"
                style={tab === k ? { color: accent, boxShadow: `inset 0 -2px 0 ${accent}` } : { color: "#9CA3AF" }}>
                {label}{k === "history" && scanDays.length > 0 && <span className="ll-mono ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-[9.5px] text-gray-500">{scanDays.length}</span>}
                {k === "cities" && cities.length > 0 && <span className="ll-mono ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-[9.5px] text-gray-500">{cities.length}</span>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <div>
              <div className="ll-display text-[15px] font-semibold">{tab === "history" ? "Ranking history" : tab === "cities" ? "All cities" : "Keyword rank tracking"}</div>
              <div className="text-[11px] text-gray-400">
                {tab === "history"
                  ? "Positions exactly as they were scanned on the selected date — every rerun is kept."
                  : tab === "cities"
                  ? "Tracked keywords grouped per city — open a city to see its keywords, or remove a whole city's tracking in one click."
                  : clientView
                  ? (() => {
                      /* the client sees the shared facts ONCE up here instead of
                         repeated under every keyword — the rows stay narrow */
                      const uniq = (f) => [...new Set(rows.map(f).filter(Boolean))];
                      const cities = uniq((t) => cityLabel(t.city)), devices = uniq((t) => t.device), engines = uniq((t) => t.engine);
                      const scheds = uniq((t) => (t.reportingType === "Recurring" ? `every ${t.rerunDays} days` : "one time"));
                      const chip = (Icon, text) => <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10.5px] font-medium text-gray-600"><Icon size={10} />{text}</span>;
                      return (
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          {cities.length > 0 && chip(MapPin, cities.length === 1 ? cities[0] : `${cities.length} locations`)}
                          {devices.length > 0 && chip(devices.length === 1 && devices[0] === "Mobile" ? Smartphone : Monitor, devices.join(" & "))}
                          {engines.length > 0 && chip(Search, engines.join(" & "))}
                          {scheds.length > 0 && chip(RefreshCw, scheds.length === 1 ? `checked ${scheds[0]}` : "mixed schedules")}
                          {scanDays[0] && chip(Clock, `last scan ${scanDays[0]}`)}
                        </span>
                      );
                    })()
                  : <>City-level positions · {dfsConnected ? "scraped via your company DataForSEO API" : "company DataForSEO API not connected — add it in Company Settings → API settings"}
                      {pausedCount > 0 && <> · <b className="text-gray-500">{pausedCount} paused</b> (skipped by automatic recurring scans)</>}</>}
              </div>
            </div>
            {tab === "history" && (
              <div className="flex flex-wrap items-center gap-2 no-print">
                <span className="text-[11px] font-medium text-gray-400">Scan date</span>
                <select value={histDay || scanDays[0] || ""} onChange={(e) => setHistDay(e.target.value)}
                  className="ll-mono rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px]">
                  {scanDays.map((d) => <option key={d} value={d}>{d}</option>)}
                  {!scanDays.length && <option value="">No scans yet</option>}
                </select>
              </div>
            )}
            {tab === "live" && (
            <div className="flex flex-wrap items-center gap-2 no-print">
              {/* View → toggle columns (persisted) */}
              <div className="relative">
                <button ref={colsBtnRef} onClick={toggleColsMenu}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-gray-600 hover:border-gray-300">
                  <Columns3 size={13} /> View
                </button>
                {/* portalled to the app root: an ancestor with a transform (the
                    page's fade-in) would otherwise become the frame `fixed`
                    is measured from, and the menu would land beside the button */}
                {colsOpen && createPortal(<>
                  <div className="no-print fixed inset-0 z-40" onClick={() => setColsOpen(false)} />
                  <div ref={colsMenuRef} className="no-print fixed z-50 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl"
                    style={{ left: colsPos?.left ?? 8, ...(colsPos?.bottom != null ? { bottom: colsPos.bottom } : { top: colsPos?.top ?? 8 }), width: COLS_MENU_W, maxHeight: "calc(100vh - 16px)" }}>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">Toggle columns</div>
                    {COLS.map(([k, l]) => (
                      <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-gray-700 hover:bg-gray-50">
                        <input type="checkbox" checked={colOn(k)} onChange={() => toggleCol(k)} className="h-3.5 w-3.5 rounded" style={{ accentColor: accent }} />
                        {l}
                      </label>
                    ))}
                  </div>
                </>, document.querySelector(".ll-root") || document.body)}
              </div>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter keywords…"
                className="w-36 rounded-lg border border-gray-200 px-3 py-1.5 text-[13px]" />
              <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px]">
                <option>All cities</option>
                {cities.map((c) => <option key={c}>{c}</option>)}
              </select>
              {!readOnly && (
                <>
                  <button onClick={() => setShowModal(true)}
                    className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-[13px] font-medium text-white" style={{ background: accent }}>
                    <Plus size={14} /> Add keywords
                  </button>
                  {selected.size > 0 && !rerunning && <DfsCostChip requests={selected.size} kind="organicQueue" depth={100} />}
                  {selected.size > 0 && onSetPaused && (
                    <button onClick={() => { onSetPaused([...selected], !allSelectedPaused); setSelected(new Set()); }}
                      title={allSelectedPaused
                        ? "Resume automatic tracking for these keywords"
                        : "Pause automatic tracking — they stay in the list with all their history, but are left out of scans that run over the whole list"}
                      className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-600 hover:border-gray-300">
                      {allSelectedPaused ? <><Play size={13} /> Resume ({selected.size})</> : <><Pause size={13} /> Pause ({selected.size})</>}
                    </button>
                  )}
                  {selected.size > 0 && (
                    <button onClick={async () => {
                      if (!await askConfirm({ title: "Delete tracked keywords?", message: `Delete ${selected.size} tracked keyword${selected.size > 1 ? "s" : ""}?`, note: "Their scan history is removed too. This can't be undone.", confirmLabel: "Yes, delete", danger: true })) return;
                      onDeleteMany ? onDeleteMany([...selected]) : [...selected].forEach((id) => onDelete(id));
                      setSelected(new Set());
                    }}
                      className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] font-medium text-red-600 hover:bg-red-100">
                      <Trash2 size={13} /> Delete ({selected.size})
                    </button>
                  )}
                  <button onClick={doRerun} disabled={selected.size === 0 || rerunning}
                    className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium disabled:opacity-40"
                    style={selected.size > 0 && !rerunning
                      ? { borderColor: accent, color: accent, background: accent + "0F" }
                      : { borderColor: "#E5E7EB", color: "#6B7280", background: "#fff" }}>
                    {rerunning
                      ? <><RefreshCw size={13} className="animate-spin" /> Scanning {job?.progress?.total || ""} keyword{(job?.progress?.total || 0) > 1 ? "s" : ""}… (runs on the server)</>
                      : <><RefreshCw size={13} /> Rerun now {selected.size > 0 ? `(${selected.size})` : ""}</>}
                  </button>
                </>
              )}
            </div>
            )}
          </div>
          {job?.status === "running" && job.progress?.note && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11.5px] text-sky-900">
            <RefreshCw size={12} className="animate-spin shrink-0" />
            <span className="min-w-0 flex-1">{job.progress.done || 0}/{job.progress.total} done · {stopping ? "stopping the scan…" : <>{job.progress.note} · keeps running if you close this tab</>}</span>
            {!readOnly && job.runId && <button onClick={stopScan} disabled={stopping} className="rounded-md border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60">{stopping ? "Stopping…" : "Stop scan"}</button>}
          </div>
        )}
        {stopErr && (
          <div className="mt-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11.5px] font-medium text-red-800">
            <span>{stopErr}</span>
            <button onClick={() => setStopErr(null)} className="text-red-400 hover:text-red-600"><X size={13} /></button>
          </div>
        )}
        {rerunResult && (
            <div className={`ll-fade flex items-center justify-between px-5 py-2.5 text-[12.5px] ${rerunResult.error ? "bg-red-50" : rerunResult.failed || rerunResult.stopped ? "bg-amber-50" : "bg-emerald-50"}`}>
              <span className="flex items-center gap-1.5 font-medium" style={{ color: rerunResult.error ? "#991B1B" : rerunResult.failed || rerunResult.stopped ? "#92400E" : "#166534" }}>
                {rerunResult.error
                  ? <><X size={14} /> Rerun failed: {rerunResult.error}</>
                  : rerunResult.stopped
                  ? <><X size={14} /> Scan stopped. {rerunResult.ok > 0 ? `${rerunResult.ok} keyword${rerunResult.ok > 1 ? "s were" : " was"} checked before it stopped` : "No keyword had been checked yet"}{rerunResult.unchecked > 0 ? `; ${rerunResult.unchecked} ${rerunResult.unchecked > 1 ? "were" : "was"} left as ${rerunResult.unchecked > 1 ? "they were" : "it was"}` : ""}.
                      {rerunResult.failed > 0 ? ` ${rerunResult.failed} failed — ${rerunResult.firstError}` : ""}
                      {rerunResult.spend > 0 && <span className="ll-mono ml-1 opacity-70">
                        DataForSEO charged {fmtDfsCost(rerunResult.spend)} for the {rerunResult.billed + rerunResult.liveBilled} request{rerunResult.billed + rerunResult.liveBilled === 1 ? "" : "s"} already sent.</span>}</>
                  : <><RefreshCw size={13} /> Re-checked {rerunResult.ok} keyword{rerunResult.ok > 1 ? "s" : ""} {rerunResult.live ? (rerunResult.server ? "via DataForSEO (ran on the server)" : "via DataForSEO (live)") : "(demo — start the API server + add DataForSEO credentials for live checks)"}.
                      {rerunResult.failed > 0 ? ` ${rerunResult.failed} failed — ${rerunResult.firstError}` : " Positions updated."}
                      {/* the actual bill, next to the result — no more finding out on the invoice */}
                      {rerunResult.spend > 0 && <span className="ll-mono ml-1 opacity-70">
                        Charged {fmtDfsCost(rerunResult.spend)} ({rerunResult.billed} queued{rerunResult.liveBilled > 0 ? ` + ${rerunResult.liveBilled} live` : ""}).</span>}
                      {rerunResult.liveBilled > 0 && <span className="ml-1 opacity-70">
                        {rerunResult.liveBilled} keyword{rerunResult.liveBilled > 1 ? "s were" : " was"} checked live — DataForSEO had already run the same check recently and would not queue it again.</span>}</>}
              </span>
              <button onClick={() => clearScanJob(jobKey)} className="text-gray-400 hover:text-gray-600"><X size={13} /></button>
            </div>
          )}
          {tab === "live" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] uppercase tracking-wider text-gray-400">
                  <th className="px-4 py-3 no-print">
                    <input type="checkbox" checked={allSelected} onChange={toggleAll}
                      className="h-4 w-4 cursor-pointer rounded" style={{ accentColor: accent }} />
                  </th>
                  <SortTh k="keyword" className="px-5 py-3">Keyword</SortTh>
                  {colOn("volume") && <SortTh k="volume" defDir="desc">Volume</SortTh>}
                  {colOn("strend") && <th className="px-3 py-3 font-semibold" title="Monthly search volume over the last 12 months — see when demand peaks">Search trend (12mo)</th>}
                  {colOn("start") && <SortTh k="start">Start</SortTh>}
                  {colOn("current") && <SortTh k="cur">Current</SortTh>}
                  {colOn("map") && <SortTh k="map" title="Position in Google's local map pack (3-pack) — from the same scan">Map pack</SortTh>}
                  {colOn("ai") && <SortTh k="ai" title="Position among the sources Google's AI Overview cites for this search — from the same scan, no extra cost">AI Overview</SortTh>}
                  {colOn("changes") && DELTA_DAYS.map((d) => <SortTh key={d} k={"dd" + d} defDir="desc">{d}d</SortTh>)}
                  {colOn("life") && <SortTh k="life" defDir="desc">Lifetime</SortTh>}
                  {colOn("url") && <th className="px-3 py-3 font-semibold">Ranking URL</th>}
                  {colOn("updated") && <SortTh k="updated" className="whitespace-nowrap px-3 py-3">Last updated</SortTh>}
                  <th className="px-3 py-3 no-print"></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={visColCount} className="px-5 py-10 text-center text-[13px] text-gray-400">
                    No keywords tracked yet — add your first keywords to start collecting daily positions.
                  </td></tr>
                )}
                {rows.map((t) => (
                  <tr key={t.id} className={`border-b ${clientView ? "border-gray-200/80 align-middle" : "border-gray-50 align-top"} hover:bg-gray-50/60 ${selected.has(t.id) ? "bg-blue-50/40" : ""} ${t.paused ? "bg-gray-50/60" : ""} group`}>
                    <td className={`px-4 ${rowPy} no-print`}>
                      <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggleSelect(t.id)}
                        className="h-4 w-4 cursor-pointer rounded" style={{ accentColor: accent }} />
                    </td>
                    <td className={`px-5 ${rowPy}`}>
                      <div className="flex items-center gap-1.5">
                        <span className={"font-medium " + (t.paused ? "text-gray-500" : "text-gray-800") + (clientView ? " whitespace-nowrap" : "")}>{t.keyword}</span>
                        {t.paused && (
                          <span className="rounded-full bg-gray-200 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-gray-600">paused</span>
                        )}
                        {!readOnly && onSetPaused && (
                          <button onClick={() => onSetPaused([t.id], !t.paused)}
                            title={t.paused ? "Resume automatic tracking for this keyword" : "Pause automatic tracking — keeps the keyword and its history; recurring scans skip it, but you can still select and scan it by hand"}
                            className="no-print rounded p-0.5 text-gray-300 opacity-0 hover:text-gray-600 group-hover:opacity-100 focus:opacity-100"
                            style={t.paused ? { opacity: 1, color: "#6B7280" } : {}}>
                            {t.paused ? <Play size={12} /> : <Pause size={12} />}
                          </button>
                        )}
                      </div>
                      {!clientView && <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-gray-400 min-[1800px]:flex-nowrap min-[1800px]:whitespace-nowrap">
                        <span className="inline-flex items-center gap-1"><MapPin size={11} />{cityLabel(t.city)}</span>
                        <span className="inline-flex items-center gap-1">{t.device === "Mobile" ? <Smartphone size={11} /> : <Monitor size={11} />}{t.device}</span>
                        <span className="inline-flex items-center gap-1"><Search size={11} />{t.engine}</span>
                        <span className="inline-flex items-center gap-1">
                          {t.paused
                            ? <><Pause size={11} />paused</>
                            : t.reportingType === "Recurring" ? <><RefreshCw size={11} />every {t.rerunDays}d</> : <><Clock size={11} />one time</>}
                        </span>
                      </div>}
                    </td>
                    {colOn("volume") && <td className={`ll-mono px-3 ${rowPy} font-semibold text-gray-700`}>
                      {(() => { const s = svOf(t); return s?.v != null ? <span title={`~${s.v.toLocaleString()} searches/mo in ${cityLabel(t.city)}${s.demo ? " (demo)" : ""}`}>{s.v >= 1000 ? (s.v / 1000).toFixed(s.v >= 10000 ? 0 : 1) + "k" : s.v}</span> : <span className="text-gray-300">—</span>; })()}
                    </td>}
                    {colOn("strend") && <td className={`px-3 ${rowPy}`}>
                      {(() => { const s = svOf(t); const mo = s?.monthly || []; if (!mo.length) return <span className="text-[11px] text-gray-300">—</span>;
                        const max = Math.max(1, ...mo.map((m) => m.v));
                        return <span className="flex h-5 items-end gap-px" title={mo.map((m) => `${m.m}/${m.y || ""}: ${m.v.toLocaleString()}`).join("\n")}>
                          {mo.map((m, i) => <span key={i} className="w-[4px] rounded-sm" style={{ height: `${Math.max(12, (m.v / max) * 100)}%`, background: accent + "99" }} />)}
                        </span>; })()}
                    </td>}
                    {colOn("start") && <td className={`px-3 ${rowPy}`}><RankChip pos={t.stats.start} muted big /></td>}
                    {colOn("current") && <td className={`px-3 ${rowPy}`}>
                      <span className="inline-flex items-center gap-1" title="Website (organic) position">
                        <Globe size={11} className="shrink-0 text-gray-400" /><RankChip pos={t.stats.cur} big />
                      </span>
                    </td>}
                    {colOn("map") && <td className={`px-3 ${rowPy}`}>
                      {(() => { const mp = mapOf(t); const pv = featPrev(t, "mp", mp); return (
                        <span className="inline-flex items-center gap-1" title={mp ? `In Google's local map pack at position ${mp}${pv === null ? " — newly entered" : pv != null && pv !== mp ? ` (was #${pv} last scan)` : ""}` : t.packShown ? "Google shows a map pack for this search — the business isn't in it" : "No map-pack data yet — appears on the next scan"}>
                          <MapPin size={11} className={mp ? "shrink-0 text-emerald-600" : "shrink-0 text-gray-300"} />
                          {mp
                            ? <span className="relative inline-flex"><span className="ll-mono inline-flex min-w-8 items-center justify-center rounded-md bg-emerald-100 px-1.5 py-0.5 text-[13.5px] font-semibold text-emerald-700">#{mp}</span><FeatBadge cur={mp} prev={pv} /></span>
                            : <span className="text-gray-300">—</span>}
                        </span>
                      ); })()}
                    </td>}
                    {colOn("ai") && <td className={`px-3 ${rowPy}`}>
                      {(() => { const ai = aiOf(t); const pv = featPrev(t, "ai", ai); return (
                        <span className="inline-flex items-center gap-1" title={ai ? `Cited by Google's AI Overview — source #${ai}${pv === null ? " — newly cited" : pv != null && pv !== ai ? ` (was #${pv} last scan)` : ""}` : t.aiShown ? (t.aiRefs ? `Google shows an AI Overview for this search citing ${t.aiRefs} source${t.aiRefs === 1 ? "" : "s"} — this site isn't among them` : "Google shows an AI Overview for this search, but its sources weren't captured — rerun the scan to load them") : "No AI Overview captured for this search yet"}>
                          <Sparkles size={11} className={ai ? "shrink-0 text-violet-600" : "shrink-0 text-gray-300"} />
                          {ai
                            ? <span className="relative inline-flex"><span className="ll-mono inline-flex min-w-8 items-center justify-center rounded-md bg-violet-100 px-1.5 py-0.5 text-[13.5px] font-semibold text-violet-700">#{ai}</span><FeatBadge cur={ai} prev={pv} /></span>
                            : <span className="text-gray-300">—</span>}
                        </span>
                      ); })()}
                    </td>}
                    {colOn("changes") && DELTA_DAYS.map((d) => <td key={d} className={`px-3 ${rowPy}`}><PosChange value={deltaFor(t, d)} big /></td>)}
                    {colOn("life") && <td className={`px-3 ${rowPy}`}><PosChange value={t.stats.life} big /></td>}
                    {colOn("url") && <td className={`max-w-56 truncate px-3 ${rowPy} text-[13px]`} title={t.url || ""}>
                      {t.url
                        ? <a href={unwrapGoogleUrl(t.url)} target="_blank" rel="noopener noreferrer" className="ll-mono hover:underline" style={{ color: accent }}>{urlSlug(unwrapGoogleUrl(t.url))}</a>
                        : <span className="text-[11px] text-gray-300">{t.stats.cur == null ? "not scanned yet" : "not in top 100"}</span>}
                    </td>}
                    {colOn("updated") && <td className={`whitespace-nowrap px-3 ${rowPy} text-[13px]`}>
                      {(() => { const u = updatedOf(t);
                        if (!u) return <span className="text-[11px] text-gray-300" title="This keyword has not been checked yet">not scanned yet</span>;
                        const late = overdue(t, u);
                        const when = u.at ? new Date(u.at).toLocaleString([], { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
                        return <span className={late ? "font-medium text-amber-600" : "text-gray-500"}
                          title={u.demo ? "Demo data" : late ? `Last checked ${when}. This keyword is set to be checked every ${t.rerunDays} day${t.rerunDays === 1 ? "" : "s"} and is overdue.` : `Last checked ${when}`}>{agoText(u.age, u.at)}</span>; })()}
                    </td>}
                    <td className={`px-3 ${rowPy} no-print`}>
                      {!readOnly && <button onClick={() => askDelete(`the keyword "${t.keyword}"`).then((ok) => { if (ok) onDelete(t.id); })} className="rounded-md p-1 text-gray-300 hover:bg-red-50 hover:text-red-500"><Trash2 size={14} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}

          {/* ranking history: the table exactly as it was on the selected scan date */}
          {tab === "history" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3 font-semibold">Keyword</th>
                  <th className="px-3 py-3 font-semibold">Position on {activeDay || "—"}</th>
                  <th className="px-3 py-3 font-semibold">vs previous scan</th>
                  <th className="px-3 py-3 font-semibold">Scanned at</th>
                  <th className="px-3 py-3 font-semibold">Ranking URL</th>
                </tr>
              </thead>
              <tbody>
                {histRows.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-10 text-center text-[13px] text-gray-400">
                    No scan history yet — every "Rerun now" (and the automatic initial scan) is saved here with its date.
                  </td></tr>
                )}
                {histRows.map((t) => (
                  <tr key={t.id} className="border-b border-gray-50 align-top hover:bg-gray-50/60">
                    <td className="px-5 py-3">
                      <div className="font-medium text-gray-800">{t.keyword}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-gray-400">
                        <span className="inline-flex items-center gap-1"><MapPin size={11} />{cityLabel(t.city)}</span>
                        <span className="inline-flex items-center gap-1">{t.device === "Mobile" ? <Smartphone size={11} /> : <Monitor size={11} />}{t.device}</span>
                        <span className="inline-flex items-center gap-1"><Search size={11} />{t.engine}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3"><RankChip pos={t.hist.p} big /></td>
                    <td className="px-3 py-3"><PosChange value={t.histChange} big /></td>
                    <td className="ll-mono px-3 py-3 text-[12.5px] text-gray-500">{new Date(t.hist.t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="max-w-56 truncate px-3 py-3 text-[13px]" title={t.hist.u || ""}>
                      {t.hist.u
                        ? <a href={t.hist.u} target="_blank" rel="noopener noreferrer" className="ll-mono hover:underline" style={{ color: accent }}>{urlSlug(t.hist.u)}</a>
                        : <span className="text-[11px] text-gray-300">{t.hist.p != null && t.hist.p <= 100 ? "—" : "not in top 100"}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}

          {/* All cities: tracked keywords grouped per city — expand a city to
              see its keywords; delete a whole city's tracking in one click */}
          {tab === "cities" && (
            <div className="space-y-2 p-4">
              {cities.length === 0 && <div className="py-8 text-center text-[13px] text-gray-400">No keywords tracked yet — cities appear here as you add keywords.</div>}
              {cities.map((cl) => {
                const arr = tracking.filter((t) => cityLabel(t.city) === cl);
                const rankedArr = arr.filter((t) => t.stats.cur != null);
                const cityAvg = rankedArr.length ? rankedArr.reduce((a, t) => a + t.stats.cur, 0) / rankedArr.length : null;
                const open = openCity === cl;
                return (
                  <div key={cl} className="overflow-hidden rounded-xl border border-gray-100">
                    <div className="flex flex-wrap items-center gap-2 bg-gray-50/60 px-4 py-3">
                      <button onClick={() => setOpenCity(open ? null : cl)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                        <MapPin size={14} style={{ color: accent }} />
                        <span className="text-[13.5px] font-semibold text-gray-800">{cl}</span>
                        <span className="ll-mono rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500">{arr.length} keyword{arr.length > 1 ? "s" : ""}</span>
                        {cityAvg != null && <span className="text-[11px] text-gray-400">avg #{cityAvg.toFixed(1)}</span>}
                        <span className="ml-auto text-[11px] font-semibold" style={{ color: accent }}>{open ? "Hide keywords ▲" : "View keywords ▼"}</span>
                      </button>
                      {!readOnly && (
                        <button onClick={() => { const t0 = arr[0]; setShowModal({ city: t0.city, device: t0.device, engine: t0.engine, reportingType: t0.reportingType, rerunDays: t0.rerunDays || 1 }); }}
                          title={`Add keywords to the ${cl} group — same city, device, engine and schedule as its keywords`}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold" style={{ borderColor: accent + "55", color: accent }}>
                          <Plus size={12} /> Add keywords
                        </button>
                      )}
                      {!readOnly && (
                        <button onClick={async () => {
                          if (!await askConfirm({ title: "Delete tracked keywords?", message: `Delete ALL ${arr.length} tracked keyword${arr.length > 1 ? "s" : ""} for ${cl}?`, note: "Their scan history is removed too. This can't be undone.", confirmLabel: "Yes, delete", danger: true })) return;
                          const ids = arr.map((t) => t.id);
                          onDeleteMany ? onDeleteMany(ids) : ids.forEach((id) => onDelete(id));
                          if (open) setOpenCity(null);
                        }}
                          className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-100">
                          <Trash2 size={12} /> Delete city
                        </button>
                      )}
                    </div>
                    {open && (
                      <table className="w-full text-left text-[13.5px]">
                        <thead>
                          <tr className="border-b border-gray-100 text-[10.5px] uppercase tracking-wider text-gray-400">
                            <th className="px-4 py-2 font-semibold">Keyword</th>
                            <th className="px-3 py-2 font-semibold">Current</th>
                            <th className="px-3 py-2 font-semibold">Lifetime</th>
                            <th className="px-3 py-2 font-semibold">Device</th>
                            <th className="px-3 py-2 font-semibold">Schedule</th>
                            <th className="px-3 py-2 no-print"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {arr.map((t) => (
                            <tr key={t.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                              <td className="px-4 py-2 font-medium text-gray-800">{t.keyword}</td>
                              <td className="px-3 py-2"><RankChip pos={t.stats.cur} big /></td>
                              <td className="px-3 py-2"><PosChange value={t.stats.life} big /></td>
                              <td className="px-3 py-2 text-[12px] text-gray-500">{t.device}</td>
                              <td className="px-3 py-2 text-[12px] text-gray-500">{t.reportingType === "Recurring" ? `every ${t.rerunDays}d` : "one time"}</td>
                              <td className="px-3 py-2 no-print">
                                {!readOnly && <button onClick={() => askDelete(`the keyword "${t.keyword}"`).then((ok) => { if (ok) onDelete(t.id); })} className="rounded-md p-1 text-gray-300 hover:bg-red-50 hover:text-red-500"><Trash2 size={13} /></button>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {showModal && (
        <AddKeywordModal project={project} dfsConnected={dfsConnected} accent={accent} dfs={dfs} onClose={() => setShowModal(false)}
          initial={showModal && typeof showModal === "object" ? showModal : null}
          onAdd={(entries) => {
            onAdd(entries); setShowModal(false);
            /* real projects: run the initial scan right away so positions appear
               (demo projects already chart deterministic history) */
            const scanNow = entries.filter((e) => e.scrape === "DataForSEO SERP API");
            if (project.demoMode === false && dfsConnected && scanNow.length) runScan(scanNow);
          }} />
      )}
    </div>
  );
}

/* brand marks for the three business-profile providers */
export const GoogleGIcon = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-label="Google">
    <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
    <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 42.6 44 37 44 24c0-1.3-.1-2.6-.4-3.9z"/>
  </svg>
);
export const BingIcon = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Bing">
    <path fill="#008373" d="M5 2.5l4.2 1.5v14.1l5.9-3.4-2.9-1.4-1.8-4.5 9.3 3.3v4.8L9.2 22.5 5 20.1V2.5z"/>
  </svg>
);
export const AppleMapsIcon = ({ size = 15 }) => <AppleLogo size={size} strokeWidth={2.2} style={{ color: "#111827" }} />;

export const PROFILE_PROVIDERS = [
  { key: "gbp", label: "Google Business Profile", Icon: GoogleGIcon, source: "GBP" },
  { key: "bing", label: "Bing Places", Icon: BingIcon, source: "BING" },
  { key: "apple", label: "Apple Maps", Icon: AppleMapsIcon, source: "APPLE" },
];
export const anyProfileConnected = (integrations = {}) => !!(integrations.gbp || integrations.bing || integrations.apple);

function ProfileNotConnected({ name, accent, location }) {
  return (
    <Card className="p-10 text-center">
      <div className="ll-display text-[15px] font-semibold">{name} is not connected{location ? ` for ${location}` : ""}</div>
      <p className="mx-auto mt-1 max-w-md text-[12.5px] text-gray-400">
        Add the credentials in Company Settings → API settings, then connect it in
        Project settings → Data sources{location ? ` under the "${location}" location group` : ""}.
      </p>
    </Card>
  );
}

export function GbpView({ project, data, range, setRange, accent, clientView = false, onSetWidget = null }) {
  const Vis = makeVis(project.widgets, clientView ? null : onSetWidget);
  /* location groups: franchise projects hold one profile set per location */
  const locs = data.locations || [];
  const [locId, setLocId] = useState(locs.length > 1 ? "all" : (locs[0]?.id || "all"));
  const [locOpen, setLocOpen] = useState(false);
  useEffect(() => { setLocId(locs.length > 1 ? "all" : (locs[0]?.id || "all")); setLocOpen(false); }, [project.id]); // eslint-disable-line
  const locSel = locId !== "all" ? locs.find((l) => l.id === locId) : null;
  const src = locSel || data;                                  // months/terms of the active location (or the combined view)
  const I = locSel ? (locSel.integrations || {}) : project.integrations;
  const [provider, setProvider] = useState(I.gbp ? "gbp" : I.bing ? "bing" : "apple");
  const W = project.widgets.gbp;
  const [a, b] = rangeIdx(range);
  const seg = src.months.slice(a, b + 1);
  const prevSeg = a - seg.length >= 0 ? src.months.slice(a - seg.length, a) : null;
  const tot = (g) => seg.reduce((s, m) => s + g(m), 0);
  const ptc = (g) => (prevSeg ? pctDelta(tot(g), prevSeg.reduce((s, m) => s + g(m), 0)) : null);
  const spark = (g) => (seg.length > 1 ? seg.map(g) : null);

  const breakdown = seg.map((m) => ({ label: m.label, Search: m.gbp.searchViews, Maps: m.gbp.mapViews }));
  const actions = seg.map((m) => ({ label: m.label, Calls: m.gbp.calls, Directions: m.gbp.directions, "Website clicks": m.gbp.websiteClicks }));
  const platformDevice = [
    { name: "Search · Mobile", key: "searchMobile", icon: Smartphone },
    { name: "Search · Desktop", key: "searchDesktop", icon: Monitor },
    { name: "Maps · Mobile", key: "mapsMobile", icon: Smartphone },
    { name: "Maps · Desktop", key: "mapsDesktop", icon: Monitor },
  ].map((p) => ({
    ...p,
    value: tot((m) => m.gbp[p.key]),
    pct: ptc((m) => m.gbp[p.key]),
  }));
  const PD_COLORS = [accent, accent + "99", "#64748B", "#CBD5E1"];

  /* searches-by-keywords scaled to the selected range */
  const svNow = src.months[12].gbp.searchViews || 1;
  const svSeg = tot((m) => m.gbp.searchViews);
  const svPrev = prevSeg ? prevSeg.reduce((s, m) => s + m.gbp.searchViews, 0) : null;
  const cmpMonths = Math.min(12, seg.length); // per-term prev, same as ReportBuilder — dashboard and reports must agree
  const terms = src.gbpTerms.map((t) => ({
    term: t.term,
    impressions: Math.max(1, Math.round(t.impressions * (svSeg / svNow))),
    pct: svPrev != null ? pctDelta(t.impressions, t.prev(cmpMonths)) : null,
  }));
  const totalTerms = terms.reduce((x, t) => x + t.impressions, 0);

  const bingT = { impr: tot((m) => m.bing?.impressions || 0), clicks: tot((m) => m.bing?.clicks || 0), calls: tot((m) => m.bing?.calls || 0), dirs: tot((m) => m.bing?.directions || 0) };
  const appleT = { views: tot((m) => m.apple?.views || 0), calls: tot((m) => m.apple?.calls || 0), dirs: tot((m) => m.apple?.directions || 0), taps: tot((m) => m.apple?.websiteTaps || 0) };
  const bingSeries = seg.map((m) => ({ label: m.label, Impressions: m.bing?.impressions || 0, Clicks: m.bing?.clicks || 0 }));
  const bingActions = seg.map((m) => ({ label: m.label, Calls: m.bing?.calls || 0, Directions: m.bing?.directions || 0 }));
  const appleSeries = seg.map((m) => ({ label: m.label, "Place card views": m.apple?.views || 0 }));
  const appleActions = seg.map((m) => ({ label: m.label, "Call taps": m.apple?.calls || 0, "Direction taps": m.apple?.directions || 0, "Website taps": m.apple?.websiteTaps || 0 }));

  return (
    <div className="ll-fade space-y-5">
      <DateRangeBar range={range} setRange={setRange} accent={accent} />
      {/* provider switcher — Google / Bing / Apple + location selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {PROFILE_PROVIDERS.map((pr) => (
          <button key={pr.key} onClick={() => setProvider(pr.key)}
            className="flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold"
            style={provider === pr.key ? { background: accent + "10", borderColor: accent, color: accent } : { background: "var(--chip-bg, #fff)", borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)" }}>
            <pr.Icon size={15} /> {pr.label}
            <span className="ll-mono text-[9px] font-bold" style={{ color: I[pr.key] ? "#16A34A" : "#D1D5DB" }}>{I[pr.key] ? "\u25cf" : "\u25cb"}</span>
          </button>
        ))}
        {locs.length > 0 && (
          <div className="relative ml-auto">
            <button onClick={() => setLocOpen((v) => !v)}
              className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-gray-700 hover:border-gray-300">
              <MapPin size={13} style={{ color: accent }} />
              <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Location</span>
              <span className="max-w-[180px] truncate">{locSel ? locSel.name : "All locations"}</span>
              <ChevronDown size={13} className="text-gray-400" style={{ transform: locOpen ? "rotate(180deg)" : "none" }} />
            </button>
            {locOpen && (
              <div className="absolute right-0 z-30 mt-1 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-xl">
                <div className="px-3 py-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">Select location</div>
                {locs.length > 1 && (
                  <button onClick={() => { setLocId("all"); setLocOpen(false); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
                    style={locId === "all" ? { color: accent, fontWeight: 700 } : {}}>
                    All locations <span className="ll-mono ml-auto text-[9.5px] font-normal text-gray-400">{locs.length} combined</span>
                  </button>
                )}
                {locs.map((l) => (
                  <button key={l.id} onClick={() => { setLocId(l.id); setLocOpen(false); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
                    style={locId === l.id ? { color: accent, fontWeight: 700 } : {}}>
                    <MapPin size={12} className="shrink-0 text-gray-300" />
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                    <span className="ll-mono flex shrink-0 gap-1 text-[8.5px] font-bold">
                      {[["gbp", "G"], ["bing", "B"], ["apple", "A"]].map(([k, ltr]) => (
                        <span key={k} title={{ gbp: "Google Business Profile", bing: "Bing Places", apple: "Apple Maps" }[k] + (l.integrations?.[k] ? " connected" : " not connected")}
                          style={{ color: l.integrations?.[k] ? "#16A34A" : "#D1D5DB" }}>{ltr}</span>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {provider === "bing" && (!I.bing ? <ProfileNotConnected name="Bing Places" accent={accent} location={locSel?.name} /> : (<>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Vis("bing", "impressions", <StatCard icon={Eye} label="Impressions" source="BING" accent={accent} value={fmt(bingT.impr)} pct={ptc((m) => m.bing?.impressions || 0)} spark={spark((m) => m.bing?.impressions || 0)} />)}
          {Vis("bing", "clicks", <StatCard icon={MousePointerClick} label="Clicks" source="BING" accent={accent} value={fmt(bingT.clicks)} pct={ptc((m) => m.bing?.clicks || 0)} spark={spark((m) => m.bing?.clicks || 0)} />)}
          {Vis("bing", "calls", <StatCard icon={Phone} label="Calls" source="BING" accent={accent} value={fmt(bingT.calls)} pct={ptc((m) => m.bing?.calls || 0)} spark={spark((m) => m.bing?.calls || 0)} />)}
          {Vis("bing", "directions", <StatCard icon={Navigation} label="Direction requests" source="BING" accent={accent} value={fmt(bingT.dirs)} pct={ptc((m) => m.bing?.directions || 0)} spark={spark((m) => m.bing?.directions || 0)} />)}
        </div>
        {Vis("bing", "charts", <Card className="p-5">
          <div className="ll-display mb-4 text-[15px] font-semibold">Bing Search & Maps visibility <span className="text-xs font-normal text-gray-400">impressions vs clicks</span></div>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={bingSeries} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis yAxisId="l" tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line yAxisId="l" type="monotone" dataKey="Impressions" stroke="#008373" strokeWidth={2.2} dot={false} />
              <Line yAxisId="r" type="monotone" dataKey="Clicks" stroke={accent} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>)}
        {Vis("bing", "charts", <Card className="p-5">
          <div className="ll-display mb-4 text-[15px] font-semibold">Customer actions on Bing</div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={bingActions} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Calls" fill="#008373" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Directions" fill={accent} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>)}
      </>))}

      {provider === "apple" && (!I.apple ? <ProfileNotConnected name="Apple Maps" accent={accent} location={locSel?.name} /> : (<>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Vis("apple", "views", <StatCard icon={Eye} label="Place card views" source="APPLE" accent={accent} value={fmt(appleT.views)} pct={ptc((m) => m.apple?.views || 0)} spark={spark((m) => m.apple?.views || 0)} />)}
          {Vis("apple", "calls", <StatCard icon={Phone} label="Call taps" source="APPLE" accent={accent} value={fmt(appleT.calls)} pct={ptc((m) => m.apple?.calls || 0)} spark={spark((m) => m.apple?.calls || 0)} />)}
          {Vis("apple", "directions", <StatCard icon={Navigation} label="Direction taps" source="APPLE" accent={accent} value={fmt(appleT.dirs)} pct={ptc((m) => m.apple?.directions || 0)} spark={spark((m) => m.apple?.directions || 0)} />)}
          {Vis("apple", "websiteTaps", <StatCard icon={Globe} label="Website taps" source="APPLE" accent={accent} value={fmt(appleT.taps)} pct={ptc((m) => m.apple?.websiteTaps || 0)} spark={spark((m) => m.apple?.websiteTaps || 0)} />)}
        </div>
        {Vis("apple", "charts", <Card className="p-5">
          <div className="ll-display mb-4 text-[15px] font-semibold">Apple Maps visibility <span className="text-xs font-normal text-gray-400">place card views (Apple Business Connect)</span></div>
          <ResponsiveContainer width="100%" height={250}>
            <AreaChart data={appleSeries} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
              <defs><linearGradient id="appleFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#111827" stopOpacity={0.22} /><stop offset="100%" stopColor="#111827" stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="Place card views" stroke="#111827" strokeWidth={2.2} fill="url(#appleFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>)}
        {Vis("apple", "charts", <Card className="p-5">
          <div className="ll-display mb-4 text-[15px] font-semibold">Taps on your place card</div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={appleActions} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Call taps" fill="#111827" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Direction taps" fill={accent} radius={[3, 3, 0, 0]} />
              <Bar dataKey="Website taps" fill="#94A3B8" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>)}
      </>))}

      {provider === "gbp" && !I.gbp && <ProfileNotConnected name="Google Business Profile" accent={accent} location={locSel?.name} />}
      {provider === "gbp" && I.gbp && (<>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Vis("gbp", "views", <StatCard icon={Eye} label="Total profile views" source="GBP" accent={accent} value={fmt(tot((m) => m.gbp.views))} pct={ptc((m) => m.gbp.views)} spark={spark((m) => m.gbp.views)} />)}
        {Vis("gbp", "calls", <StatCard icon={Phone} label="Calls" source="GBP" accent={accent} value={fmt(tot((m) => m.gbp.calls))} pct={ptc((m) => m.gbp.calls)} spark={spark((m) => m.gbp.calls)} />)}
        {Vis("gbp", "directions", <StatCard icon={Navigation} label="Direction requests" source="GBP" accent={accent} value={fmt(tot((m) => m.gbp.directions))} pct={ptc((m) => m.gbp.directions)} spark={spark((m) => m.gbp.directions)} />)}
        {Vis("gbp", "websiteClicks", <StatCard icon={Globe} label="Website clicks" source="GBP" accent={accent} value={fmt(tot((m) => m.gbp.websiteClicks))} pct={ptc((m) => m.gbp.websiteClicks)} spark={spark((m) => m.gbp.websiteClicks)} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {Vis("gbp", "breakdown", 
          <Card className="p-5">
            <div className="ll-display mb-4 text-[15px] font-semibold">Where people found you <span className="text-xs font-normal text-gray-400">Search vs Maps · {LABELS[a]} – {LABELS[b]}</span></div>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={breakdown} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="Search" stackId="1" stroke={accent} fill={accent} fillOpacity={0.55} />
                <Area type="monotone" dataKey="Maps" stackId="1" stroke="#94A3B8" fill="#CBD5E1" fillOpacity={0.6} />
              </AreaChart>
            </ResponsiveContainer>
          </Card>
        )}
        {Vis("gbp", "calls", <Card className="p-5">
          <div className="ll-display mb-4 text-[15px] font-semibold">Customer actions <span className="text-xs font-normal text-gray-400">{LABELS[a]} – {LABELS[b]}</span></div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={actions} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Calls" fill={accent} radius={[4, 4, 0, 0]} />
              <Bar dataKey="Directions" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Website clicks" fill="#D8DEE9" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>)}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {Vis("gbp", "platformDevice", 
          <Card className="h-full p-5">
            <div className="ll-display mb-2 text-[15px] font-semibold">Views by platform & device <span className="text-xs font-normal text-gray-400">selected range</span></div>
            <ResponsiveContainer width="100%" height={170}>
              <PieChart>
                <Pie data={platformDevice} dataKey="value" nameKey="name" innerRadius={44} outerRadius={68} paddingAngle={2}>
                  {platformDevice.map((_, i) => <Cell key={i} fill={PD_COLORS[i]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="mt-2 space-y-1.5">
              {platformDevice.map((p, i) => (
                <div key={i} className="flex items-center gap-2 text-[12px] text-gray-600">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: PD_COLORS[i] }} />
                  <p.icon size={12} className="text-gray-400" />
                  {p.name}
                  <span className="ll-mono ml-auto font-semibold text-gray-700">{fmt(p.value)}</span>
                  {p.pct != null && <Delta pct={p.pct} />}
                </div>
              ))}
            </div>
          </Card>
        , "lg:col-span-2")}
        {Vis("gbp", "searchKeywords", 
          <Card className="h-full overflow-hidden">
            <div className="border-b border-gray-100 px-5 py-4">
              <div className="ll-display text-[15px] font-semibold">Searches by keywords</div>
              <div className="text-[11px] text-gray-400">Search terms people used on Google to find this Business Profile · {LABELS[a]} – {LABELS[b]}</div>
            </div>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-2.5 font-semibold">Search term</th>
                  <th className="px-3 py-2.5 font-semibold">Impressions</th>
                  <th className="px-3 py-2.5 font-semibold">Share</th>
                  <th className="px-5 py-2.5 font-semibold">vs prev. period</th>
                </tr>
              </thead>
              <tbody>
                {terms.map((t, i) => (
                  <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-5 py-2.5 font-medium text-gray-800">{t.term}</td>
                    <td className="ll-mono px-3 py-2.5">{fmt(t.impressions)}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100">
                          <span className="block h-full rounded-full" style={{ width: `${(t.impressions / totalTerms) * 100}%`, background: accent }} />
                        </span>
                        <span className="ll-mono text-[11px] text-gray-400">{((t.impressions / totalTerms) * 100).toFixed(0)}%</span>
                      </span>
                    </td>
                    <td className="px-5 py-2.5">{t.pct != null ? <Delta pct={t.pct} /> : <span className="text-gray-300">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        , "lg:col-span-3")}
      </div>
      </>)}
    </div>
  );
}

export function WebsitePerformanceView({ project, data, range, setRange, accent, clientView = false, onSetWidget = null }) {
  const Vis = makeVis(project.widgets, clientView ? null : onSetWidget);
  /* keyword opportunities: GSC queries per page — same generator the
     Optimization Studio editors use, so both surfaces always agree */
  const [oppOpen, setOppOpen] = useState(null);
  const oppTracked = useMemo(() => [...new Set(project.tracking.map((t) => t.keyword))], [project.tracking]);
  const oppPages = useMemo(() => {
    const crawled = project.opt?.website?.pages || [];
    const urls = crawled.length ? crawled.map((pg) => ({ url: pg.origUrl || pg.url, name: pg.name || pg.metaTitle || pg.url })) : data.topPages.map((tp) => ({ url: tp.page, name: tp.page }));
    return urls.map((u) => ({ ...u, ...genPageQueries(project.id, u.url, oppTracked, project.name) }))
      .sort((a, b) => b.top - a.top);
  }, [project.id, project.opt?.website?.pages, data.topPages, oppTracked, project.name]);

  const Wga = project.widgets.ga, Wgsc = project.widgets.gsc;
  const I = project.integrations;
  const [a, b] = rangeIdx(range);
  const seg = data.months.slice(a, b + 1);
  const prevSeg = a - seg.length >= 0 ? data.months.slice(a - seg.length, a) : null;
  const tot = (g) => seg.reduce((x, m) => x + g(m), 0);
  const ptot = (g) => (prevSeg ? prevSeg.reduce((x, m) => x + g(m), 0) : null);
  const ptc = (g) => (prevSeg ? pctDelta(tot(g), ptot(g)) : null);
  const spark = (g) => (seg.length > 1 ? seg.map(g) : null);
  const rangeLabel = `${LABELS[a]} – ${LABELS[b]}`;

  const PIE_COLORS = [accent, "#64748B", "#A5B4C4", "#CBD5E1", "#E2E8F0"];
  const traffic = seg.map((m) => ({ label: m.label, Users: m.ga.users, Sessions: m.ga.sessions }));
  const gscSeries = seg.map((m) => ({ label: m.label, Clicks: m.gsc.clicks, Impressions: m.gsc.impressions }));

  /* channels scaled to the selected range */
  const sessNow = data.months[12].ga.sessions || 1;
  const sessSeg = tot((m) => m.ga.sessions);
  const channels = data.channels.map((c) => ({ ...c, value: Math.max(1, Math.round(c.value * (sessSeg / sessNow))) }));

  /* sources & events summed across the range */
  const sumSeries = (series, from, to) => series.slice(from, to + 1).reduce((x, v) => x + v, 0);
  const sources = data.sources.map((src) => ({
    name: src.name,
    value: sumSeries(src.series, a, b),
    pct: prevSeg ? pctDelta(sumSeries(src.series, a, b), sumSeries(src.series, a - seg.length, a - 1)) : null,
  }));
  const maxSource = Math.max(...sources.map((x) => x.value), 1);
  const events = data.events.map((e) => ({
    name: e.name,
    value: sumSeries(e.series, a, b),
    pct: prevSeg ? pctDelta(sumSeries(e.series, a, b), sumSeries(e.series, a - seg.length, a - 1)) : null,
    series: e.series.slice(a, b + 1),
  }));

  /* Top search queries sorting — click a column header to sort */
  const [qSort, setQSort] = useState({ key: "clicks", dir: "desc" });
  const qVal = (q) => (qSort.key === "query" ? q.query : qSort.key === "ctr" ? q.clicks / Math.max(1, q.impressions) : q[qSort.key]);
  const sortedTopQueries = [...data.topQueries].sort((a, b) => { const va = qVal(a), vb = qVal(b); return (va < vb ? -1 : va > vb ? 1 : 0) * (qSort.dir === "asc" ? 1 : -1); });
  const qSortBy = (key, defDir) => setQSort((s) => ({ key, dir: s.key === key ? (s.dir === "asc" ? "desc" : "asc") : defDir }));
  const QTh = ({ k, defDir = "desc", children, className = "px-3 py-3" }) => (
    <th className={className + " cursor-pointer select-none font-semibold hover:text-gray-600"} onClick={() => qSortBy(k, defDir)}>
      <span className="inline-flex items-center gap-0.5">{children}{qSort.key === k && <span className="text-[9px]" style={{ color: accent }}>{qSort.dir === "asc" ? "▲" : "▼"}</span>}</span>
    </th>
  );

  /* GSC rates over the range */
  const clicksSeg = tot((m) => m.gsc.clicks), imprSeg = tot((m) => m.gsc.impressions);
  const ctrNow = (clicksSeg / Math.max(1, imprSeg)) * 100;
  const ctrPrev = prevSeg ? (ptot((m) => m.gsc.clicks) / Math.max(1, ptot((m) => m.gsc.impressions))) * 100 : null;
  const posNow = tot((m) => m.gsc.position) / seg.length;
  const posPrev = prevSeg ? ptot((m) => m.gsc.position) / prevSeg.length : null;

  return (
    <div className="ll-fade space-y-5">
      {/* live GA4 + Search Console (when connected in Data sources) */}
      <GoogleLiveData project={project} accent={accent} />
      {/* social properties (YouTube / X / TikTok / Instagram) bound in Data sources */}
      <SocialSearchSection project={project} accent={accent} />
      <DateRangeBar range={range} setRange={setRange} accent={accent} />
      {I.ga && (
        <>
          <SectionHeader icon={BarChart3} title="Website traffic & conversions" sub={`Google Analytics 4 · ${rangeLabel}`} accent={accent} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Vis("ga", "users", <StatCard icon={Users} label="Users" source="GA4" accent={accent} value={fmt(tot((m) => m.ga.users))} pct={ptc((m) => m.ga.users)} spark={spark((m) => m.ga.users)} />)}
            {Vis("ga", "sessions", <StatCard icon={Eye} label="Sessions" source="GA4" accent={accent} value={fmt(tot((m) => m.ga.sessions))} pct={ptc((m) => m.ga.sessions)} spark={spark((m) => m.ga.sessions)} />)}
            {Vis("ga", "engagement", <StatCard icon={MousePointerClick} label="Engagement rate" source="GA4" accent={accent} value={(data.engRate * 100).toFixed(0) + "%"} pct={null} sub="range average" />)}
            {Vis("ga", "conversions", <StatCard icon={BarChart3} label="Conversions" source="GA4" accent={accent} value={fmt(tot((m) => m.ga.conversions))} pct={ptc((m) => m.ga.conversions)} spark={spark((m) => m.ga.conversions)} />)}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="p-5 lg:col-span-3">
              <div className="ll-display mb-4 text-[15px] font-semibold">Traffic <span className="text-xs font-normal text-gray-400">{rangeLabel}</span></div>
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={traffic} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="Users" stroke={accent} strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="Sessions" stroke="#94A3B8" strokeWidth={2} dot={false} strokeDasharray="5 4" />
                </LineChart>
              </ResponsiveContainer>
            </Card>
            {Vis("ga", "channels", 
              <Card className="h-full p-5">
                <div className="ll-display mb-2 text-[15px] font-semibold">Traffic channels <span className="text-xs font-normal text-gray-400">{rangeLabel}</span></div>
                <ResponsiveContainer width="100%" height={190}>
                  <PieChart>
                    <Pie data={channels} dataKey="value" nameKey="name" innerRadius={48} outerRadius={74} paddingAngle={2}>
                      {channels.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {channels.map((c, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-[12px] text-gray-600">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      {c.name} <span className="ll-mono ml-auto text-gray-400">{fmt(c.value)}</span>
                    </div>
                  ))}
                </div>
              </Card>
            , "lg:col-span-2")}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {Vis("ga", "sources", 
              <Card className="p-5">
                <div className="ll-display mb-1 text-[15px] font-semibold">Traffic sources <span className="text-xs font-normal text-gray-400">sessions · {rangeLabel}</span></div>
                <div className="mb-3 text-[11px] text-gray-400">Where visitors came from — search engines, social, direct and AI assistants</div>
                <div className="space-y-2.5">
                  {sources.map((x, i) => (
                    <div key={i} className="flex items-center gap-3">
                      {/* wide enough for real source names, and truncating
                          rather than wrapping so every row stays one line */}
                      <span className="w-28 shrink-0 truncate text-[12.5px] font-medium text-gray-700" title={x.name}>{x.name}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                        <span className="block h-full rounded-full" style={{ width: `${(x.value / maxSource) * 100}%`, background: x.name === "ChatGPT" ? "#7C3AED" : accent }} />
                      </span>
                      <span className="ll-mono w-12 text-right text-[12px] font-semibold">{fmt(x.value)}</span>
                      <span className="w-14 text-right">{x.pct != null ? <Delta pct={x.pct} /> : <span className="text-[11px] text-gray-300">—</span>}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
            {Vis("ga", "events", 
              <Card className="overflow-hidden">
                <div className="border-b border-gray-100 px-5 py-4">
                  <div className="ll-display text-[15px] font-semibold">Event counts</div>
                  <div className="text-[11px] text-gray-400">GA4 key events · {rangeLabel}</div>
                </div>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                      <th className="px-5 py-2.5 font-semibold">Event name</th>
                      <th className="px-3 py-2.5 font-semibold">Count</th>
                      <th className="px-3 py-2.5 font-semibold">vs prev. period</th>
                      <th className="px-5 py-2.5 font-semibold">Trend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((e, i) => (
                      <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/60">
                        <td className="ll-mono px-5 py-2.5 text-gray-700">{e.name}</td>
                        <td className="ll-mono px-3 py-2.5 font-semibold">{fmt(e.value)}</td>
                        <td className="px-3 py-2.5">{e.pct != null ? <Delta pct={e.pct} /> : <span className="text-gray-300">—</span>}</td>
                        <td className="px-5 py-2.5"><Spark values={e.series} color={accent} w={72} h={22} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>

          {Vis("ga", "topPages", 
            <Card className="overflow-hidden">
              <div className="ll-display border-b border-gray-100 px-5 py-4 text-[15px] font-semibold">Top landing pages <span className="text-xs font-normal text-gray-400">latest month</span></div>
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3 font-semibold">Page</th>
                    <th className="px-3 py-3 font-semibold">Users</th>
                    <th className="px-5 py-3 font-semibold">Conversions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topPages.map((p, i) => (
                    <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/60">
                      <td className="ll-mono px-5 py-3 text-gray-700">{project.website}{p.page === "/" ? "" : p.page}</td>
                      <td className="ll-mono px-3 py-3">{fmt(p.users)}</td>
                      <td className="ll-mono px-5 py-3">{fmt(p.conversions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {I.gsc && (
        <>
          <SectionHeader icon={Search} title="Organic search visibility" sub={`Google Search Console · ${rangeLabel}`} accent={accent} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Vis("gsc", "clicks", <StatCard icon={MousePointerClick} label="Clicks" source="GSC" accent={accent} value={fmt(clicksSeg)} pct={ptc((m) => m.gsc.clicks)} spark={spark((m) => m.gsc.clicks)} />)}
            {Vis("gsc", "impressions", <StatCard icon={Eye} label="Impressions" source="GSC" accent={accent} value={fmt(imprSeg)} pct={ptc((m) => m.gsc.impressions)} spark={spark((m) => m.gsc.impressions)} />)}
            {Vis("gsc", "ctr", <StatCard icon={Target} label="Avg. CTR" source="GSC" accent={accent} value={ctrNow.toFixed(1) + "%"} pct={ctrPrev != null ? pctDelta(ctrNow, ctrPrev) : null} />)}
            {Vis("gsc", "position", <StatCard icon={Search} label="Avg. position" source="GSC" accent={accent} value={"#" + posNow.toFixed(1)} pct={posPrev != null ? pctDelta(posNow, posPrev) : null} invert spark={spark((m) => m.gsc.position)} />)}
          </div>
          <Card className="p-5">
            <div className="ll-display mb-4 text-[15px] font-semibold">Clicks & impressions <span className="text-xs font-normal text-gray-400">{rangeLabel}</span></div>
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={gscSeries} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="l" tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: "#9CA3AF" }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="l" type="monotone" dataKey="Clicks" stroke={accent} strokeWidth={2.2} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="Impressions" stroke="#94A3B8" strokeWidth={2} dot={false} strokeDasharray="5 4" />
              </LineChart>
            </ResponsiveContainer>
          </Card>
          {Vis("gsc", "topQueries", 
            <Card className="overflow-hidden">
              <div className="ll-display border-b border-gray-100 px-5 py-4 text-[15px] font-semibold">Top search queries <span className="text-xs font-normal text-gray-400">latest month</span></div>
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                    <QTh k="query" defDir="asc" className="px-5 py-3">Query</QTh>
                    <QTh k="clicks">Clicks</QTh>
                    <QTh k="impressions">Impressions</QTh>
                    <QTh k="ctr">CTR</QTh>
                    <QTh k="position" defDir="asc" className="px-5 py-3">Position</QTh>
                  </tr>
                </thead>
                <tbody>
                  {sortedTopQueries.map((q, i) => (
                    <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/60">
                      <td className="px-5 py-3 font-medium text-gray-800">{q.query}</td>
                      <td className="ll-mono px-3 py-3">{fmt(q.clicks)}</td>
                      <td className="ll-mono px-3 py-3">{fmt(q.impressions)}</td>
                      <td className="ll-mono px-3 py-3">{((q.clicks / q.impressions) * 100).toFixed(1)}%</td>
                      <td className="px-5 py-3"><RankChip pos={Math.round(q.position)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          <Card className="overflow-hidden">
            <div className="border-b border-gray-100 px-5 py-4">
              <div className="ll-display text-[15px] font-semibold">Keyword opportunities by page</div>
              <div className="text-[11.5px] text-gray-400">Queries already earning impressions where the page ranks below the top 3 — optimizing content for these is the fastest win. Open any page in Optimization Studio → Pages → Live edit & re-optimize.</div>
            </div>
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3 font-semibold">Page</th>
                  <th className="px-3 py-3 font-semibold">Striking-distance keywords</th>
                  <th className="px-3 py-3 font-semibold">Impressions</th>
                  <th className="px-5 py-3 font-semibold">Opportunity</th>
                </tr>
              </thead>
              <tbody>
                {oppPages.map((pg) => {
                  const open = oppOpen === pg.url;
                  const striking = pg.queries.filter((q) => q.position > 3 && q.position <= 25);
                  const st = OPP_STYLE[pg.level];
                  return (
                    <React.Fragment key={pg.url}>
                      <tr onClick={() => setOppOpen(open ? null : pg.url)} className="cursor-pointer border-b border-gray-50 hover:bg-gray-50/60">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-1.5">
                            <ChevronDown size={12} className="shrink-0 text-gray-300" style={{ transform: open ? "none" : "rotate(-90deg)" }} />
                            <span className="ll-mono truncate text-[12px] text-gray-700">{pg.url}</span>
                          </div>
                        </td>
                        <td className="ll-mono px-3 py-3">{striking.length}</td>
                        <td className="ll-mono px-3 py-3">{fmt(pg.queries.reduce((x, q) => x + q.impressions, 0))}</td>
                        <td className="px-5 py-3">
                          <span className="rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide" style={{ background: st.bg, color: st.fg }}>{st.label}</span>
                        </td>
                      </tr>
                      {open && pg.queries.map((q) => {
                        const ist = INTENT_STYLE[q.intent];
                        return (
                          <tr key={q.query} className="border-b border-gray-50 bg-gray-50/40 text-[11.5px]">
                            <td className="py-2 pl-11 pr-3">
                              <span className="text-gray-700">{q.query}</span>
                              <span className="ml-1.5 rounded-full px-1.5 py-px text-[8.5px] font-bold uppercase" style={{ background: ist.bg, color: ist.fg }}>{q.intent}</span>
                            </td>
                            <td className="ll-mono px-3 py-2 text-gray-500">#{q.position}</td>
                            <td className="ll-mono px-3 py-2 text-gray-500">{fmt(q.impressions)} impr · {q.clicks} clicks</td>
                            <td className="ll-mono px-5 py-2 text-gray-400">{q.position > 3 && q.position <= 25 ? "striking distance" : q.position <= 3 ? "ranking" : "long tail"}</td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {!I.ga && !I.gsc && (
        <Card className="p-10 text-center text-[13px] text-gray-400">
          Connect Google Analytics 4 or Search Console in Project Settings to see website performance.
        </Card>
      )}
    </div>
  );
}

/* layered per data source — Google, Bing and Apple each have their OWN section,
   and every Performance Studio area (incl. Ads) is represented */
export const WIDGET_META = {
  overview: { title: "Performance Overview", items: { snapshot: "Insight snapshot", social: "Social profiles in Google Search", trend: "Trend chart", topKeywords: "Top ranked keywords" } },
  gbp: { title: "Business Profiles — Google Business Profile", items: { views: "Profile views", breakdown: "Search vs Maps breakdown", calls: "Phone calls", directions: "Direction requests", websiteClicks: "Website clicks", searchKeywords: "Searches by keywords", platformDevice: "Views by platform & device" } },
  bing: { title: "Business Profiles — Bing Places", items: { impressions: "Impressions", clicks: "Clicks", calls: "Calls", directions: "Direction requests", charts: "Visibility & actions charts" } },
  apple: { title: "Business Profiles — Apple Maps", items: { views: "Place card views", calls: "Call taps", directions: "Direction taps", websiteTaps: "Website taps", charts: "Visibility & taps charts" } },
  ga: { title: "Website Performance & Analytics — GA4", items: { users: "Users", sessions: "Sessions", engagement: "Engagement rate", conversions: "Conversions", trend: "Traffic chart", channels: "Traffic channels", sources: "Traffic sources", events: "Event counts", topPages: "Top landing pages" } },
  gsc: { title: "Website Performance & Analytics — Search Console", items: { clicks: "Clicks", impressions: "Impressions", ctr: "Average CTR", position: "Average position", trend: "Clicks & impressions chart", topQueries: "Top queries" } },
  ranks: { title: "Website Rank Tracking", items: { insights: "Insight cards", distribution: "Ranking distribution", table: "Tracking table" } },
  ads: { title: "Ads Performance", items: { kpis: "Conversion summary cards", charts: "Spend & platform charts", table: "Campaign results table" } },
};

/* Settings cards — composed by the client settings modal (gear on the client row).
   Google sources and widget visibility apply to EVERY project of the client;
   project details (name, website, logo, accent) stay per-project via the picker. */
export function GoogleSourcesCard({ project, onToggle, dfsConnected, accent }) {
  const GOOGLE_SOURCES = [
    { key: "gbp", name: "Google Business Profile", desc: "Views, calls, directions, search terms — Business Profile Performance API" },
    { key: "bing", name: "Bing Places", desc: "Impressions, clicks, calls, directions on Bing Search & Maps — needs the Microsoft credentials in API settings" },
    { key: "apple", name: "Apple Maps (Business Connect)", desc: "Place card views and call/direction/website taps — needs the Apple Business Connect key in API settings" },
    { key: "ga", name: "Google Analytics 4", desc: "Users, sessions, sources, events — Analytics Data API" },
    { key: "gsc", name: "Google Search Console", desc: "Clicks, impressions, queries — Search Console API" },
  ];
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2"><Link2 size={16} style={{ color: accent }} /><span className="ll-display text-[15px] font-semibold">Data sources</span></div>
      <p className="mb-4 text-[12px] text-gray-400">Connect business profiles & analytics — applies to every project of this client. Demo data is shown until live APIs are wired to your backend.</p>
      <div className="space-y-2.5">
        {GOOGLE_SOURCES.map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3.5 py-3">
            <div>
              <div className="text-[13px] font-medium">{s.name}</div>
              <div className="text-[11px] text-gray-400">{s.desc}</div>
            </div>
            <button onClick={() => onToggle(s.key, !project.integrations[s.key])}
              className="shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-semibold"
              style={project.integrations[s.key] ? { background: "#DCFCE7", color: "#166534" } : { background: accent, color: "#fff" }}>
              {project.integrations[s.key] ? "\u2713 Connected" : "Connect"}
            </button>
          </div>
        ))}
        <div className="flex items-start gap-2.5 rounded-xl bg-gray-50 px-3.5 py-3 text-[12px] text-gray-500">
          <KeyRound size={14} className="mt-0.5 shrink-0 text-gray-400" />
          <span>Keyword rank tracking uses your <b>company-wide DataForSEO API</b>{dfsConnected ? " (connected)" : " (not connected)"} — manage it from the gear icon next to SERP Squad → API settings. Nothing to configure per project.</span>
        </div>
      </div>
    </Card>
  );
}

export function ProjectDetailsCard({ project, update, accent, picker }) {
  /* edits stay local until Save is clicked */
  const { draft, set, dirty, reset } = useDraft(project, ["name", "website", "logo", "accent"]);
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Building2 size={16} style={{ color: accent }} /><span className="ll-display text-[15px] font-semibold">Project details</span></div>
        {picker}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Labeled label="Project name"><input value={draft.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} placeholder="e.g. Bright Smile — Manhattan" /></Labeled>
        <Labeled label="Website"><input value={draft.website} onChange={(e) => set({ website: e.target.value })} className={inputCls} placeholder="example.com" /></Labeled>
      </div>
      <div className="mt-3">
        <Labeled label="Project logo — shows beside the project name">
          <LogoUpload value={draft.logo} onChange={(logo) => set({ logo })} label="Upload project logo" />
        </Labeled>
      </div>
      <div className="mt-5 mb-1 flex items-center gap-2"><Palette size={16} style={{ color: accent }} /><span className="ll-display text-[15px] font-semibold">Report color</span></div>
      <p className="mb-3 text-[12px] text-gray-400">Accent used across this project's charts, buttons and highlights.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {ACCENTS.map((a) => (
          <button key={a.hex} onClick={() => set({ accent: a.hex })}
            className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-medium"
            style={{ borderColor: draft.accent === a.hex ? a.hex : "#E5E7EB", color: draft.accent === a.hex ? a.hex : "#4B5563" }}>
            <span className="h-3.5 w-3.5 rounded-full" style={{ background: a.hex }} /> {a.name}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label className="text-[12px] text-gray-500">Custom:</label>
        <input type="color" value={draft.accent} onChange={(e) => set({ accent: e.target.value })} className="h-8 w-12 cursor-pointer rounded border border-gray-200" />
        <span className="ll-mono text-[12px] text-gray-500">{draft.accent}</span>
      </div>
      <SaveBar dirty={dirty} onSave={() => update(draft)} onReset={reset} accent={draft.accent} saveLabel="Save project details" />
    </Card>
  );
}

export function WidgetsCard({ widgets, setWidget, accent }) {
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2"><LayoutDashboard size={16} style={{ color: accent }} /><span className="ll-display text-[15px] font-semibold">Choose what to show</span></div>
      <p className="mb-4 text-[12px] text-gray-400">Choose what CLIENTS see — disabled widgets disappear from the client dashboard and client reports. Your agency dashboards always show everything, with an eye toggle on each widget mirroring these switches.</p>
      <div className="space-y-3">
        {Object.entries(WIDGET_META).map(([group, meta]) => (
          <div key={group} className="rounded-xl border border-gray-100 p-3.5">
            <div className="mb-2.5 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
              <span className="text-[12.5px] font-semibold text-gray-700">{meta.title}</span>
              <span className="ll-mono rounded-full bg-gray-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-gray-500">
                {Object.keys(meta.items).filter((k) => widgets[group]?.[k] !== false).length}/{Object.keys(meta.items).length}
              </span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {Object.entries(meta.items).map(([key, label]) => (
                <Toggle key={key} label={label} on={widgets[group]?.[key] !== false} onChange={(v) => setWidget(group, key, v)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* shown instead of dashboards when a project has demo mode OFF and no real
   source is syncing yet — the honest empty state with exact requirements */
export function NoDataPanel({ project, accent }) {
  const I = project.integrations || {};
  const rows = [
    { on: I.gbp || I.bing || I.apple, name: "Business profiles (Google · Bing · Apple)", need: "Provider OAuth apps in Company Settings → API settings, then authorize each listing in Project settings → Data sources (location groups)." },
    { on: I.ga, name: "Google Analytics 4", need: "Google Cloud OAuth app (API settings) + analytics.readonly consent for this property." },
    { on: I.gsc, name: "Google Search Console", need: "Google Cloud OAuth app (API settings) + webmasters.readonly consent for this site." },
    { on: (project.tracking || []).length > 0, name: "Keyword rank tracking", need: "DataForSEO credentials in API settings — tracked keywords then pull real SERP positions." },
  ];
  return (
    <div className="ll-fade space-y-3">
      <Card className="p-6">
        <div className="ll-display text-[16px] font-semibold">No data syncing yet</div>
        <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-gray-500">
          This project shows <b>real data only</b> — dashboards stay empty until a source is connected and syncing.
          Nothing here is ever fabricated. Connect the sources below, or enable <b>Demo data mode</b> in
          Project settings → Data sources for presentations.
        </p>
      </Card>
      {rows.map((r2) => (
        <div key={r2.name} className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <span className="mt-0.5 shrink-0 text-[15px]">⚠️</span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-amber-900">{r2.name} — not syncing</div>
            <div className="text-[11.5px] leading-relaxed text-amber-800">{r2.need}</div>
          </div>
          <span className="ll-mono ml-auto shrink-0 rounded-full bg-white px-2 py-0.5 text-[9px] font-bold uppercase text-amber-700">{r2.on ? "credentials missing" : "not enabled"}</span>
        </div>
      ))}
    </div>
  );
}

export const NAV = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "gbp", label: "Business Profiles", icon: Building2 },
  { key: "web", label: "Website Performance & Analytics", icon: BarChart3 },
  { key: "ranks", label: "Website Rank Tracking", icon: Target },
  { key: "gscranks", label: "GSC Rank Tracking", icon: Search },
  { key: "geogrid", label: "GBP Rank Tracking", icon: MapPin },
  { key: "adsperf", label: "Ads Performance", icon: Rocket },
];

