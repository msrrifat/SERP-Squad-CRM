/* =====================================================================
   GSC RANK TRACKING — shared logic for the server endpoint and the tab.

   Google Search Console reports, for every search query, the average position
   the site was shown at. Asked per day it is a daily rank tracker; asked per
   week or per month it is one position per week or month. Nothing is scanned
   and nothing is billed: it is the site's own Search Console data.

   A "period" is one column of the tracker: a day, a calendar week (Monday to
   Sunday) or a calendar month. Selecting 6 months grouped by month gives six
   periods, so six positions per keyword.

   Positions are Search Console's: the average over every impression in the
   period, weighted by impressions. A keyword with no impressions in a period
   has no position there (shown as a dash, never as a guess).
   ===================================================================== */
import { hashStr, mulberry32 } from "./rng.js";

/* what can be picked. `days` ranges count back from the latest day with data;
   `months` ranges are calendar months. `def` is the grouping a range opens with. */
export const GSC_RANGES = [
  { key: "7d", label: "7 days", days: 7, weeks: 1, groups: ["day"], def: "day" },
  { key: "14d", label: "14 days", days: 14, weeks: 2, groups: ["day", "week"], def: "day" },
  { key: "30d", label: "30 days", days: 30, weeks: 4, groups: ["day", "week"], def: "day" },
  { key: "3m", label: "3 months", days: 90, weeks: 13, months: 3, groups: ["day", "week", "month"], def: "week" },
  { key: "6m", label: "6 months", weeks: 26, months: 6, groups: ["week", "month"], def: "month" },
  { key: "12m", label: "12 months", weeks: 52, months: 12, groups: ["week", "month"], def: "month" },
  { key: "16m", label: "16 months", weeks: 69, months: 16, groups: ["week", "month"], def: "month" },
];
export const GSC_GROUPS = [["day", "Day"], ["week", "Week"], ["month", "Month"]];
export const gscRange = (key) => GSC_RANGES.find((r) => r.key === key) || GSC_RANGES[2];
export const gscGroupFor = (rangeKey, group) => { const r = gscRange(rangeKey); return r.groups.includes(group) ? group : r.def; };

/* ---- dates, as YYYY-MM-DD strings handled in UTC ---- */
const toDate = (s) => new Date(s + "T00:00:00Z");
export const isoOf = (d) => d.toISOString().slice(0, 10);
export const isIsoDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
export const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const weekStart = (s) => { const d = toDate(s); const wd = (d.getUTCDay() + 6) % 7; return addDays(s, -wd); };   // Monday
const monthStart = (s) => s.slice(0, 8) + "01";
const monthEnd = (s) => { const d = toDate(monthStart(s)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return isoOf(d); };
const addMonths = (s, n) => { const d = toDate(monthStart(s)); d.setUTCMonth(d.getUTCMonth() + n); return isoOf(d); };
/* Search Console keeps 16 months */
export const gscEarliest = (today) => addDays(addMonths(today, -16), toDate(today).getUTCDate() - 1);

/* The periods of a view, oldest first. `lastDate` is the latest day Search
   Console has data for. A period that is not over yet is `partial`; with
   `skipPartial` it is left out and the window moves back by one. Days from
   `firstIncomplete` on are `prelim`: Search Console may still revise them. */
export function buildPeriods({ range, group, lastDate, skipPartial = false, firstIncomplete = null, earliest = null }) {
  const r = gscRange(range), g = gscGroupFor(r.key, group);
  if (!isIsoDay(lastDate)) return [];
  const out = [];
  const prelimFrom = isIsoDay(firstIncomplete) ? firstIncomplete : null;
  if (g === "day") {
    let end = lastDate;
    if (skipPartial && prelimFrom && prelimFrom <= end) end = addDays(prelimFrom, -1);
    for (let i = (r.days || 30) - 1; i >= 0; i--) {
      const d = addDays(end, -i);
      out.push({ key: d, start: d, end: d, partial: false, prelim: !!(prelimFrom && d >= prelimFrom) });
    }
  } else if (g === "week") {
    let ws = weekStart(lastDate);
    const partial = addDays(ws, 6) > lastDate;
    if (skipPartial && partial) ws = addDays(ws, -7);
    for (let i = (r.weeks || 4) - 1; i >= 0; i--) {
      const s = addDays(ws, -7 * i), e = addDays(s, 6);
      const part = e > lastDate;
      out.push({ key: "w" + s, start: s, end: part ? lastDate : e, partial: part, prelim: !!(prelimFrom && (part ? lastDate : e) >= prelimFrom) });
    }
  } else {
    let ms = monthStart(lastDate);
    const partial = monthEnd(ms) > lastDate;
    if (skipPartial && partial) ms = addMonths(ms, -1);
    for (let i = (r.months || 6) - 1; i >= 0; i--) {
      const s = addMonths(ms, -i), e = monthEnd(s);
      const part = e > lastDate;
      out.push({ key: "m" + s.slice(0, 7), start: s, end: part ? lastDate : e, partial: part, prelim: !!(prelimFrom && (part ? lastDate : e) >= prelimFrom) });
    }
  }
  if (!earliest) return out;
  /* nothing before what Search Console keeps */
  return out.filter((p) => p.end >= earliest).map((p) => (p.start < earliest ? { ...p, start: earliest, partial: true } : p));
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (s) => `${MON[+s.slice(5, 7) - 1]} ${+s.slice(8, 10)}`;
/* the column heading of a period: { top, sub } */
export function periodLabel(p, group, short = false) {
  if (!p) return { top: "", sub: "" };
  if (group === "day") return { top: md(p.start), sub: WD[toDate(p.start).getUTCDay()] };
  if (group === "week") {
    const same = p.start.slice(5, 7) === p.end.slice(5, 7);
    return { top: same ? `${md(p.start)}–${+p.end.slice(8, 10)}` : `${md(p.start)} – ${md(p.end)}`, sub: p.partial ? "to date" : "week" };
  }
  return { top: `${MON[+p.start.slice(5, 7) - 1]}${short ? " '" + p.start.slice(2, 4) : " " + p.start.slice(0, 4)}`, sub: p.partial ? `to ${md(p.end)}` : "" };
}
export const periodName = (p, group) => { const l = periodLabel(p, group); return group === "day" ? `${l.sub} ${l.top}, ${p.start.slice(0, 4)}` : group === "week" ? `${l.top}, ${p.end.slice(0, 4)}` : l.top; };

/* ---- folding Search Console rows into periods ---- */
const r1 = (n) => Math.round(n * 10) / 10;
/* which period a day falls in (periods are sorted and do not overlap) */
export function periodIndexOf(periods, day) {
  let lo = 0, hi = periods.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, p = periods[mid];
    if (day < p.start) hi = mid - 1; else if (day > p.end) lo = mid + 1; else return mid;
  }
  return -1;
}
/* An accumulator: query -> per-period clicks, impressions and position x
   impressions. `add` takes one Search Console row for one period. */
export function makeFold(nPeriods) {
  const map = new Map();
  return {
    map,
    add(query, idx, clicks, impressions, position) {
      if (idx < 0 || idx >= nPeriods || !query) return;
      let e = map.get(query);
      if (!e) { e = { c: new Array(nPeriods).fill(0), i: new Array(nPeriods).fill(0), w: new Array(nPeriods).fill(0), n: new Array(nPeriods).fill(0) }; map.set(query, e); }
      const im = +impressions || 0;
      e.c[idx] += +clicks || 0; e.i[idx] += im; e.w[idx] += (+position || 0) * im; e.n[idx] += 1;
    },
  };
}
/* The rows to send: the `limit` keywords with the most clicks (then
   impressions) over the whole range, plus every keyword in `must` — present
   or not, so a keyword that is being watched shows as a row of dashes until
   Google starts showing the site for it. */
export function shapeRows(map, nPeriods, { limit = 1000, must = [] } = {}) {
  const all = [];
  for (const [q, e] of map) {
    let c = 0, i = 0;
    for (let k = 0; k < nPeriods; k++) { c += e.c[k]; i += e.i[k]; }
    all.push({ q, e, c, i });
  }
  all.sort((a, b) => b.c - a.c || b.i - a.i || (a.q < b.q ? -1 : 1));
  const want = new Set(must.map((m) => String(m).trim().toLowerCase()).filter(Boolean));
  const picked = [], seen = new Set();
  for (const x of all) {
    if (picked.length < limit || want.has(x.q.toLowerCase())) { picked.push(x); seen.add(x.q.toLowerCase()); }
  }
  const rows = picked.map(({ q, e }) => ({
    q,
    c: e.c.map((v, k) => (e.n[k] ? v : null)),
    i: e.i.map((v, k) => (e.n[k] ? v : null)),
    p: e.w.map((v, k) => (e.n[k] && e.i[k] > 0 ? r1(v / e.i[k]) : null)),
  }));
  for (const m of want) if (!seen.has(m)) rows.push({ q: m, c: new Array(nPeriods).fill(null), i: new Array(nPeriods).fill(null), p: new Array(nPeriods).fill(null), absent: true });
  return { rows, totalQueries: all.length };
}
/* site-wide numbers per period from Search Console's per-day totals */
export function foldTotals(dayRows, periods) {
  const t = periods.map(() => ({ clicks: 0, impressions: 0, w: 0 }));
  for (const r of dayRows || []) {
    const k = periodIndexOf(periods, r.date);
    if (k < 0) continue;
    t[k].clicks += +r.clicks || 0; t[k].impressions += +r.impressions || 0; t[k].w += (+r.position || 0) * (+r.impressions || 0);
  }
  return t.map((x) => ({ clicks: x.clicks, impressions: x.impressions, ctr: x.impressions ? x.clicks / x.impressions : 0, position: x.impressions ? r1(x.w / x.impressions) : null }));
}

/* ---- what the tab derives for each keyword ---- */
export const GSC_BUCKETS = [
  { key: "top3", label: "Top 3", test: (p) => p != null && p <= 3.49, color: "#15803D" },
  { key: "top10", label: "4–10", test: (p) => p != null && p > 3.49 && p <= 10.49, color: "#65A30D" },
  { key: "top20", label: "11–20", test: (p) => p != null && p > 10.49 && p <= 20.49, color: "#D97706" },
  { key: "top50", label: "21–50", test: (p) => p != null && p > 20.49 && p <= 50.49, color: "#94A3B8" },
  { key: "rest", label: "51+", test: (p) => p != null && p > 50.49, color: "#CBD5E1" },
];
export const bucketOf = (p) => (GSC_BUCKETS.find((b) => b.test(p)) || {}).key || null;

/* `basis`: "prev" compares the latest position with the one before it,
   "first" with the first one in the range. Positions are compared where the
   keyword actually had impressions, so a day without searches is not a drop.
   `recent` = how many of the latest periods count as "now" (a keyword with no
   impressions in any of them is marked lost). */
export function deriveRow(row, { basis = "prev", recent = 1 } = {}) {
  const p = row.p || [], n = p.length;
  let last = -1, prev = -1, first = -1;
  for (let k = n - 1; k >= 0; k--) if (p[k] != null) { if (last < 0) last = k; else if (prev < 0) { prev = k; } }
  for (let k = 0; k < n; k++) if (p[k] != null) { first = k; break; }
  const latest = last >= 0 ? p[last] : null;
  const cmpIdx = basis === "first" ? (first >= 0 && first !== last ? first : -1) : prev;
  const cmp = cmpIdx >= 0 ? p[cmpIdx] : null;
  const change = latest != null && cmp != null ? r1(cmp - latest) : null;      // positive = moved up
  let clicks = 0, impressions = 0, w = 0, best = null, seen = 0;
  for (let k = 0; k < n; k++) {
    clicks += row.c?.[k] || 0; impressions += row.i?.[k] || 0;
    if (p[k] != null) { w += p[k] * (row.i?.[k] || 0); seen++; if (best == null || p[k] < best) best = p[k]; }
  }
  const lost = last >= 0 && last < n - recent;
  const isNew = last >= 0 && !lost && first === last && n > 1;
  const status = last < 0 ? "none" : lost ? "lost" : isNew ? "new" : change == null ? "steady" : change > 0.049 ? "up" : change < -0.049 ? "down" : "steady";
  return { latest, latestIdx: last, cmp, cmpIdx, change, best, clicks, impressions, ctr: impressions ? clicks / impressions : 0,
    avg: impressions ? r1(w / impressions) : null, seen, status };
}

/* ---- demo data: deterministic, for projects in Demo data mode with no
   Search Console connected. Clearly labelled in the tab. ---- */
const DEMO_MODS = ["near me", "cost", "best", "emergency", "24 hour", "prices", "company", "services", "reviews", "local", "cheap", "quote", "same day", "installation", "repair"];
export function demoGscRanks(project, { range, group, skipPartial = false, today, keywords = [], must = [] }) {
  const lastDate = addDays(today, -2);
  const periods = buildPeriods({ range, group, lastDate, skipPartial, firstIncomplete: addDays(today, -3) });
  const g = gscGroupFor(range, group);
  const span = g === "day" ? 1 : g === "week" ? 7 : 30;
  const seedKw = [...new Set(keywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean))];
  const base = seedKw.length ? seedKw : ["plumber", "boiler repair", "drain cleaning", "bathroom fitting"];
  const list = [...base];
  for (const b of base) for (const m of DEMO_MODS) { if (list.length >= 90) break; list.push((hashStr(b + m) % 2 ? `${b} ${m}` : `${m} ${b}`)); }
  const brand = String(project?.name || "brand").split(" — ")[0].toLowerCase();
  list.unshift(brand, `${brand} reviews`);
  const dayNum = (s) => Math.round(toDate(s).getTime() / 864e5);
  const rows = list.map((q, qi) => {
    const rnd = mulberry32(hashStr(`${project?.id}|gsc|${q}`));
    const start = qi < 2 ? 1 + rnd() * 1.5 : 3 + rnd() * 45;
    const drift = (rnd() - 0.38) * 0.035;                     // most keywords improve slowly
    const vol = qi < 2 ? 40 + rnd() * 60 : Math.max(0.3, (60 / (start + 2)) * (0.4 + rnd() * 1.6));
    const c = [], i = [], p = [];
    for (const per of periods) {
      const t = dayNum(per.start), days = dayNum(per.end) - t + 1;
      const r2 = mulberry32(hashStr(`${project?.id}|gsc|${q}|${per.key}`));
      const pos = Math.max(1, start - drift * (t - 20600) * 0.6 + Math.sin(t / 9 + qi) * 1.4 + (r2() - 0.5) * (g === "day" ? 2.4 : 0.9));
      const impr = Math.round(vol * days * (0.6 + r2() * 0.8) * (span === 1 ? 1 : 1));
      if (impr <= 0 || (g === "day" && r2() < Math.min(0.6, 0.6 / (vol + 0.2)))) { c.push(null); i.push(null); p.push(null); continue; }
      const ctr = pos <= 3 ? 0.18 : pos <= 10 ? 0.05 : pos <= 20 ? 0.012 : 0.003;
      i.push(impr); c.push(Math.round(impr * ctr * (0.6 + r2() * 0.8))); p.push(r1(pos));
    }
    return { q, c, i, p };
  });
  const have = new Set(rows.map((r) => r.q));
  for (const m of must) { const k = String(m).toLowerCase().trim(); if (k && !have.has(k)) rows.push({ q: k, c: periods.map(() => null), i: periods.map(() => null), p: periods.map(() => null), absent: true }); }
  const totals = periods.map((_, k) => {
    let clicks = 0, impressions = 0, w = 0;
    for (const r of rows) { clicks += r.c[k] || 0; impressions += r.i[k] || 0; w += (r.p[k] || 0) * (r.i[k] || 0); }
    return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? r1(w / impressions) : null };
  });
  return { demo: true, group: g, range: gscRange(range).key, lastDate, firstIncomplete: addDays(today, -3), periods, totals, rows, totalQueries: rows.length, truncated: false,
    countries: [{ code: "gbr", clicks: 0, impressions: 0 }] };
}
export function demoGscDetail(project, query) {
  const rnd = mulberry32(hashStr(`${project?.id}|gscd|${query}`));
  const site = "https://" + String(project?.website || "example.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const slug = String(query).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const im = 200 + Math.round(rnd() * 900);
  return { demo: true,
    pages: [{ page: `${site}/${slug}/`, clicks: Math.round(im * 0.06), impressions: im, position: r1(4 + rnd() * 8) }, { page: `${site}/`, clicks: Math.round(im * 0.01), impressions: Math.round(im * 0.3), position: r1(9 + rnd() * 12) }],
    devices: [{ key: "MOBILE", clicks: Math.round(im * 0.045), impressions: Math.round(im * 0.7), position: r1(5 + rnd() * 6) }, { key: "DESKTOP", clicks: Math.round(im * 0.02), impressions: Math.round(im * 0.3), position: r1(6 + rnd() * 6) }],
    countries: [{ key: "gbr", clicks: Math.round(im * 0.06), impressions: Math.round(im * 0.95), position: r1(5 + rnd() * 6) }] };
}
