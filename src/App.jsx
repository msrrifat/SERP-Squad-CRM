import React, { useMemo, useState, useRef, useEffect, useCallback } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { HandCoins,
  MapPin, Phone, Globe, Star, Search, Users, Eye, Settings, Plus, X,
  Building2, LayoutDashboard, Target, Palette, Link2, CheckCircle2,
  Printer, ArrowUpRight, ArrowDownRight, Minus, Navigation, Upload,
  MousePointerClick, BarChart3, Smartphone, Monitor, RefreshCw, Clock,
  Trash2, ChevronDown, ChevronRight, Folder, FolderOpen, Zap, KeyRound,
  LogIn, LogOut, ChevronUp, Copy, Settings2, Type, AlignLeft, Table2,
  PieChart as PieIcon, Activity, FileText as FileTextIcon, ArrowLeft, ClipboardPaste,
  Calendar, Sun, Moon, Shield, History, UserPlus, Wallet, Receipt, ListTodo, ListChecks, MessageSquare, User, ClipboardList, Megaphone, Wrench,
  Rocket, Share2, Lock, Send, ImagePlus, List, ListOrdered, Quote, Facebook, Instagram, Linkedin, Twitter, Youtube, Music2, Pin,
  PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import { AddClientModal, AddProjectModal, ClientSettingsModal, ProjectSettingsModal } from "./features/clients/modals.jsx";
import { Ava, BrandMark, DarkToggle, DialogHost, FONT_CSS, GoTopButton, Modal, ProjectMark, setAvaDirectory, WIDE_PAGE } from "./ui/primitives.jsx";
import { DEFAULT_RANGE, useMonthGrid } from "./lib/months.jsx";
import { useScanJobs } from "./lib/scanjobs.js";
import { GbpView, NAV, NoDataPanel, OverviewView, RankTrackingView, WebsitePerformanceView } from "./features/performance/views.jsx";
import { ROLE_AUTO_SECTIONS, ROLE_PRESETS, SEED_CLIENTS, SEED_COMPANY } from "./data/seed.js";
import { mergeSummary, mergeWorkspace } from "./lib/mergestate.js";
import { pmRemoved } from "./lib/pmguard.js";
import { clearPending, readPending, stashPending } from "./lib/pendingstore.js";
import { DOMAINS, PROJECT_KEYED, splitWorkspace, domainOfCompanyKey } from "./lib/domains.js";
import { useAppOutdated } from "./lib/version.js";

/* The workspace is large, so every write is gzipped where the browser can do
   it: a slow upload is a wide window for another session to save in, and the
   recovery path below is the one that must not lose that race. */
/* Heavy slices that change rarely but dominate the payload. Saved reports
   embed their images, and on a working agency workspace they reach tens of
   megabytes — re-sent on every autosave, for every unrelated edit. Any of
   these that is byte-identical to what the server already holds is named in
   `keep` instead of being uploaded again; the server substitutes its stored
   copy. Safe only in combination with baseRev, which pins the revision the
   comparison was made against. */
const KEEPABLE = ["company.savedReports", "company.reportTemplates", "company.team", "clients"];
const sliceOf = (state, path) => (path === "clients" ? state.clients : state.company?.[path.slice("company.".length)]);
/* what the server holds for each slice, as JSON — compared by VALUE, not by
   reference, so an in-place mutation somewhere can never be mistaken for "no
   change" and silently dropped */
function sliceFingerprints(state) {
  const out = {};
  for (const p of KEEPABLE) { try { out[p] = JSON.stringify(sliceOf(state, p) ?? null); } catch { /* skip */ } }
  return out;
}

/* a JSON payload, gzipped when it is worth it. The workspace documents run to
   double-digit megabytes and compress ~15x; sending them raw is what turned a
   save into a ten-second upload. */
async function gzipBody(payload) {
  if (typeof CompressionStream !== "undefined" && payload.length > 65536) {
    try {
      const body = await new Response(new Blob([payload]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
      return { body, extra: { "Content-Encoding": "gzip" } };
    } catch { /* fall back to plain */ }
  }
  return { body: payload, extra: {} };
}
/* `removed`: the project-management items this browser saw on the server and
   has since deleted. The server keeps every stored task a save leaves out
   unless it is named here (src/lib/pmguard.js). */
async function postState(token, state, baseRev, keep = [], removed = null) {
  const { body, extra } = await gzipBody(JSON.stringify({ state, baseRev, keep, ...(removed ? { removed } : {}) }));
  return fetch("/api/state", { method: "POST",
    headers: { "Content-Type": "application/json", "X-SS-Token": token, ...extra }, body });
}

import { emptySiteData, genSiteData, hydrate } from "./data/gen.js";
import { todayISO } from "./lib/format.jsx";
import { affiliateSummary } from "./lib/affiliate.js";
import { capMsgs, toggleReaction } from "./features/chat/thread.jsx";
import { stripChatDocs } from "./lib/chatmerge.js";
import { pruneMemberFromClients, pruneMemberFromCompany } from "./lib/team.js";
import { applyChatBatch, chatRead, chatReact, chatSend, consumeChatLocal, ensureNotifyPermission, markChatLocal, newMsgId, notifyNewMessages, useChatSync, useTitleBadge } from "./lib/chat.js";
import { setAppOrigin } from "./lib/appOrigin.js";
import { applyOptWork, ensureMonthlyWorkRecord } from "./lib/worklog.jsx";

/* Heavy screens are code-split: each loads on first use, keeping the initial
   bundle (dashboard) small. React.lazy + the named-export shim below. */
const lazyOf = (loader, name) => React.lazy(() => loader().then((m) => ({ default: m[name] })));
const ClientPortal = lazyOf(() => import("./features/clients/portal.jsx"), "ClientPortal");
const LoginScreen = lazyOf(() => import("./features/clients/portal.jsx"), "LoginScreen");
const CompanyPage = lazyOf(() => import("./features/company/settings.jsx"), "CompanyPage");
const ReportBuilder = lazyOf(() => import("./features/reports/ReportBuilder.jsx"), "ReportBuilder");
import { ReportsHome } from "./features/reports/ReportsHome.jsx";
const OptimizationView = lazyOf(() => import("./features/optimization/studio.jsx"), "OptimizationView");
const AccountSettingsView = lazyOf(() => import("./features/account/panel.jsx"), "AccountSettingsView");
const AssignmentsView = lazyOf(() => import("./features/account/panel.jsx"), "AssignmentsView");
const ChatHome = lazyOf(() => import("./features/account/panel.jsx"), "ChatHome");
const TeamView = lazyOf(() => import("./features/account/panel.jsx"), "TeamView");
const AdsView = lazyOf(() => import("./features/ads/dashboard.jsx"), "AdsView");
const AdsPerformanceView = lazyOf(() => import("./features/ads/dashboard.jsx"), "AdsPerformanceView");
const ProjectManagementView = lazyOf(() => import("./features/pm/board.jsx"), "ProjectManagementView");
const MeetingsOverview = lazyOf(() => import("./features/pm/meetings.jsx"), "MeetingsOverview");
const PersonalTasksView = lazyOf(() => import("./features/account/personaltasks.jsx"), "PersonalTasksView");
const AffiliatePartnersView = lazyOf(() => import("./features/company/dashboard.jsx"), "AffiliatePartnersView");
const LeadGenClientsView = lazyOf(() => import("./features/company/dashboard.jsx"), "LeadGenClientsView");
const GeoGridView = lazyOf(() => import("./features/performance/geogrid.jsx"), "GeoGridView");
/* DataForSEO rank-tracking views fetch their OWN data — they render without the
   demo/aggregated `data` and never gate on it (live Google now shows inside
   Overview + Website Performance, not as its own view) */
const SELF_DATA_VIEWS = ["ranks", "gscranks", "geogrid"];
const GscRankView = lazyOf(() => import("./features/performance/gscranks.jsx"), "GscRankView");
const GoogleLiveData = lazyOf(() => import("./features/performance/googlelive.jsx"), "GoogleLiveData");
const GoogleSourcesConnector = lazyOf(() => import("./features/performance/googlelive.jsx"), "GoogleSourcesConnector");
const ToolsPage = lazyOf(() => import("./features/tools/page.jsx"), "ToolsPage");
const SharedReportView = lazyOf(() => import("./features/performance/geogrid.jsx"), "SharedReportView");
const MarketingHome = lazyOf(() => import("./features/marketing/home.jsx"), "MarketingHome");
const PrivacyPage = lazyOf(() => import("./features/marketing/home.jsx"), "PrivacyPage");
const TermsPage = lazyOf(() => import("./features/marketing/home.jsx"), "TermsPage");
const AgentPanel = lazyOf(() => import("./features/agent/AgentPanel.jsx"), "AgentPanel");
const AgentLauncher = lazyOf(() => import("./features/agent/AgentPanel.jsx"), "AgentLauncher");

const ScreenLoader = () => (
  <div className="flex min-h-[40vh] w-full items-center justify-center text-[13px] text-gray-400">Loading…</div>
);
const Lazy = ({ children }) => <React.Suspense fallback={<ScreenLoader />}>{children}</React.Suspense>;

export default function App() {
  const [company, setCompany] = useState(SEED_COMPANY);
  const [clients, setClients] = useState(SEED_CLIENTS);
  const [activeClientId, setActiveClientId] = useState(SEED_CLIENTS[0]?.id || null);
  const [activeProjectId, setActiveProjectId] = useState(SEED_CLIENTS[0]?.projects[0]?.id || null);
  const [expanded, setExpanded] = useState(() => new Set(SEED_CLIENTS.map((c) => c.id)));
  const [view, setView] = useState("overview");
  const [cmp, setCmp] = useState(1); // workspace opens on 1 month of performance by default
  const [clientView, setClientView] = useState(false);
  const [modal, setModal] = useState(null); // {type:"addClient"|"addProject"|"clientSettings"|"companySettings", clientId?}
  /* LOGIN-FIRST: nobody (owner included) sees the dashboard without signing
     in. The session token (ss_token) gates the server data API; app data is
     loaded from and saved to the server so it survives reloads. */
  /* PUBLIC FRONT DOOR: app.serpsquad.com/ is the marketing homepage when
     signed out; /login is the sign-in screen (old #login links still work).
     Signed-in visitors skip both and land in the app. */
  const [screen, setScreen] = useState(() => (localStorage.getItem("ss_token") ? "app"
    : window.location.pathname === "/login" ? "login" : "home")); // "app" | "login" | "home"
  const [hydrated, setHydrated] = useState(false);
  /* "loading" | "loaded" | "empty" | "failed" — gates the autosave so a failed
     load can never overwrite the stored workspace with seed data */
  const [stateSync, setStateSync] = useState("loading"); 
  const [accountView, setAccountView] = useState(null); // null | "settings" | "assignments" | "chat" | "team" — personal screens in the main area
  const [archOpen, setArchOpen] = useState(false); // "Archived projects" sidebar section
  const [pmJump, setPmJump] = useState(null);            // { recordId, k } — deep link from My assignments
  const [session, setSession] = useState(null);     // { clientId } when a client is signed in
  const [teamSession, setTeamSession] = useState(null); // { memberId } when a team member OR the owner is signed in
  // personal screens never leak across user switches; a team member/owner
  // lands on their Assignments as the first window after signing in
  useEffect(() => { setAccountView(teamSession ? "assignments" : null); setPmJump(null); }, [teamSession?.memberId]);
  useEffect(() => { setAppOrigin(company.appDomain); }, [company.appDomain]); // pixel & public URLs follow the configured/hosted domain
  const [showReport, setShowReport] = useState(null); // null | "performance" | "work"
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [dark, setDark] = useState(false);
  /* the left sidebar can be tucked away for a full-width working area —
     remembered per device, same key the client portal uses */
  const [sbHidden, setSbHidden] = useState(() => localStorage.getItem("ss_sb_hidden") === "1");
  /* which sidebar sections are shown — a per-device preference (View menu) */
  const [sbSections, setSbSections] = useState(() => { try { return { personal: true, company: true, projects: true, ...JSON.parse(localStorage.getItem("ss_sb_sections") || "{}") }; } catch { return { personal: true, company: true, projects: true }; } });
  const toggleSection = (k) => setSbSections((cur) => { const next = { ...cur, [k]: !cur[k] }; try { localStorage.setItem("ss_sb_sections", JSON.stringify(next)); } catch { /* private mode */ } return next; });
  const toggleSb = (v) => { setSbHidden(v); try { localStorage.setItem("ss_sb_hidden", v ? "1" : "0"); } catch { /* private mode */ } };
  const [section, setSection] = useState("performance"); // "performance" | "management"
  const [agentOpen, setAgentOpen] = useState(false);
  const [reportAi, setReportAi] = useState(null);   // { summary, run } — written by the agent
  const reportRun = useRef(0);

  /* the sign-in screen is the front door — also reachable any time via #login */
  const [shareView, setShareView] = useState(null); // public read-only geo-grid report id
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === "#login") { setScreen("login"); history.replaceState(null, "", window.location.pathname); }
      if (window.location.hash.startsWith("#share=")) setShareView(window.location.hash.slice(7));
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  /* ---------- URL ROUTING ----------------------------------------------
     Every screen has a unique path so browser back/forward works:
       /dashboard  my assignments (post-login landing)   /chat  /team  /account
       /company    company settings                      /tools research tools
       /project/<id>/<section>[/<view>]                  /portal client portal
     State is the source of truth: state changes push their path; back/forward
     parses the path back into state. /privacy + /terms are plain public pages
     outside this loop. Only the homepage is indexable — every other path gets
     a robots noindex meta (the SPA serves one index.html for all routes). */
  const popNav = useRef(false);           // true while restoring state from back/forward
  const initialPath = useRef(window.location.pathname);
  const PROJECT_SECTIONS = ["performance", "adsmgr", "management", "optimization", "reports"];
  const pathForState = () => {
    if (screen === "login") return "/login";
    if (screen === "home") return "/";
    if (session) return "/portal";
    if (screen === "company") return "/company";
    if (screen === "tools") return "/tools";
    if (accountView === "assignments") return "/dashboard";
    if (accountView === "chat") return "/chat";
    if (accountView === "team") return "/team";
    if (accountView === "meetings") return "/meetings";
    if (accountView === "tasks") return "/tasks";
    if (accountView === "affiliates") return "/affiliate-partners";
    if (accountView === "leadgen") return "/lead-gen";
    if (accountView === "settings") return "/account";
    if (activeProjectId) return `/project/${activeProjectId}/${section}${section === "performance" ? `/${view}` : ""}`;
    return "/dashboard";
  };
  const applyPathRef = useRef(() => {});
  applyPathRef.current = (path) => {
    const seg = path.split("/").filter(Boolean);
    if (!localStorage.getItem("ss_token")) { setScreen(path === "/login" ? "login" : "home"); return; }
    if (seg[0] === "company") { setScreen("company"); return; }
    if (seg[0] === "tools") { setScreen("tools"); return; }
    setScreen("app");
    if (seg[0] === "project" && seg[1] && clients.some((c) => c.projects.some((p) => p.id === seg[1]))) {
      const cl = clients.find((c) => c.projects.some((p) => p.id === seg[1]));
      setActiveClientId(cl.id); setActiveProjectId(seg[1]); setAccountView(null);
      setSection(PROJECT_SECTIONS.includes(seg[2]) ? seg[2] : "performance");
      setView(seg[2] === "performance" && seg[3] ? seg[3] : "overview");
      return;
    }
    if (seg[0] === "portal") return; // client session already renders the portal
    setAccountView({ dashboard: "assignments", tasks: "tasks", chat: "chat", team: "team", meetings: "meetings", account: "settings", "company-dashboard": "affiliates", "affiliate-partners": "affiliates", "lead-gen": "leadgen" }[seg[0]] || "assignments");
  };
  useEffect(() => {
    const onPop = () => { popNav.current = true; applyPathRef.current(window.location.pathname); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  /* deep links: a reload of /chat or /project/… lands back on that screen.
     Project links must wait for the server workspace to replace the seed
     data (runtime-created project ids aren't in SEED_CLIENTS) — the effect
     re-runs as `clients` arrives and applies once the project exists. */
  const deepLinked = useRef(false), dlTries = useRef(0);
  useEffect(() => {
    if (!hydrated || deepLinked.current) return;
    if (!localStorage.getItem("ss_token")) { deepLinked.current = true; return; }
    const seg = initialPath.current.split("/").filter(Boolean);
    const missingProject = seg[0] === "project" && seg[1] && !clients.some((c) => c.projects.some((p) => p.id === seg[1]));
    if (missingProject && dlTries.current++ < 2) return; // give the workspace load a chance, then fall through to the dashboard
    deepLinked.current = true;
    popNav.current = true;
    applyPathRef.current(missingProject ? "/dashboard" : initialPath.current);
  }, [hydrated, clients]); // eslint-disable-line
  useEffect(() => {
    if (!hydrated || !deepLinked.current) return;
    /* the marketing homepage and the public legal pages may be indexed */
    let m = document.querySelector('meta[name="robots"]');
    if (!m) { m = document.createElement("meta"); m.name = "robots"; document.head.appendChild(m); }
    m.content = ["/", "/privacy", "/terms"].includes(window.location.pathname) ? "index,follow" : "noindex,nofollow";
    if (["/privacy", "/terms"].includes(window.location.pathname)) return; // public pages own their URL
    const want = pathForState();
    if (window.location.pathname !== want) {
      if (popNav.current) history.replaceState(null, "", want);
      else history.pushState(null, "", want);
    }
    popNav.current = false;
  }); // runs after every render — cheap, and never misses a navigation source

  /* on load with a token: pull the persisted workspace from the server and
     restore the signed-in identity. A stale/invalid token → back to login. */
  useEffect(() => {
    const token = localStorage.getItem("ss_token");
    if (!token) { setHydrated(true); return; }
    (async () => {
      try {
        /* slim=1: the workspace WITHOUT the heavy report archive, so the app
           can paint in a second or two instead of waiting on tens of megabytes
           that nothing on screen needs yet */
        const r = await fetch("/api/state?slim=1", { headers: { "X-SS-Token": token }, signal: AbortSignal.timeout(180000) });
        if (r.status === 401) { localStorage.removeItem("ss_token"); setScreen("login"); setHydrated(true); return; }
        if (!r.ok) throw new Error("HTTP " + r.status);
        const d = await r.json();
        /* ---- UNSAVED-WORK RECOVERY ------------------------------------
           If this browser was holding changes the server never confirmed
           (a paused or failed save, a tab closed mid-save), they are in
           IndexedDB. Merge them onto the server copy — additions survive,
           nothing newer is dropped — and let the autosave persist them. */
        const idn0 = JSON.parse(localStorage.getItem("ss_identity") || "null");
        const pend = idn0?.kind === "team" ? await readPending("team:" + idn0.id) : null;
        let loaded = d.state || null;
        if (pend?.state && loaded && (Number.isFinite(+loaded.clients?.length) || loaded.company)) {
          loaded = mergeWorkspace(loaded, pend.state);
          recoveredPending.current = pend;
        }
        if (loaded?.company) setCompany(loaded.company);
        if (loaded?.clients) setClients(loaded.clients);
        /* DATA-SAFETY GATE: only allow the autosave to run once we KNOW what
           the server holds. "loaded" = real state came back; "empty" = the
           server confirmed there is none yet (genuine first run, seeding is
           correct). Anything else leaves saving disabled so a failed load can
           never overwrite a real workspace with seed data. */
        setStateSync(d.state ? "loaded" : d.exists === false ? "empty" : "failed");
        /* the workspace revision this page is editing from — every save is
           checked against it so a tab holding an older copy cannot overwrite
           newer work saved elsewhere */
        stateRev.current = Number.isFinite(+d.rev) ? +d.rev : null;
        if (d.state) { serverSlices.current = sliceFingerprints(d.state); noteServerDocs(d.state, d.revs); }
        unloaded.current = new Set(Object.keys(d.omitted || {}));
        const idn = JSON.parse(localStorage.getItem("ss_identity") || "null");
        /* landing view comes from the URL (deep-link effect) — setting
           "assignments" here would stomp a /project/… or /chat reload */
        if (idn?.kind === "team") {
          setTeamSession({ memberId: idn.id });
          if (recoveredPending.current) setRecoveredNote(`Recovered unsaved changes this browser was holding from ${new Date(recoveredPending.current.at).toLocaleString()} — they have been merged into the workspace and saved.`);
        }
        else if (idn?.kind === "client") setSession({ clientId: idn.id });
        else { localStorage.removeItem("ss_token"); setScreen("login"); }
      } catch { /* server unreachable — never save over the stored workspace */ setStateSync("failed"); setScreen("login"); }
      finally { setHydrated(true); }
    })();
  }, []); // eslint-disable-line

  /* the signed-in identity from the server login */
  const onAuthed = (token, identity) => {
    localStorage.setItem("ss_token", token);
    localStorage.setItem("ss_identity", JSON.stringify(identity));
    if (window.location.pathname !== "/dashboard") history.replaceState(null, "", "/dashboard"); // signed in — the workspace starts at /dashboard
    setHydrated(true);
    /* pull the latest server state so a second browser sees shared data */
    fetch("/api/state?slim=1", { headers: { "X-SS-Token": token } }).then((r) => r.ok ? r.json() : null).then((d) => {
      if (d?.state?.company) setCompany(d.state.company);
      if (d?.state?.clients) setClients(d.state.clients);
      if (d?.state) { serverSlices.current = sliceFingerprints(d.state); noteServerDocs(d.state, d.revs); }
      if (d) unloaded.current = new Set(Object.keys(d.omitted || {}));
    }).catch(() => {});
    if (identity.kind === "team") {
      setTeamSession({ memberId: identity.id }); setScreen("app");
      setSection("performance"); setView("overview"); setAccountView("assignments");
      const m = (company.team || []).find((x) => x.id === identity.id);
      if (m && m.projects !== "all") {
        for (const c of clients) { const p = c.projects.find((pp) => (m.projects || []).includes(pp.id)); if (p) { setActiveClientId(c.id); setActiveProjectId(p.id); break; } }
      }
    } else { setSession({ clientId: identity.id }); setScreen("app"); }
  };
  const signOut = () => {
    const token = localStorage.getItem("ss_token");
    if (token) fetch("/api/app/logout", { method: "POST", headers: { "X-SS-Token": token } }).catch(() => {});
    localStorage.removeItem("ss_token"); localStorage.removeItem("ss_identity");
    setTeamSession(null); setSession(null); setAccountView(null); setScreen("login");
  };

  /* persist the workspace to the server whenever it changes (debounced).
     Only team accounts write; the token gates the API server-side too.
     Failed saves are NEVER silent — data that didn't persist shows a banner. */
  const saveTimer = useRef(null);
  const saveInFlight = useRef(false);
  const [saveWarn, setSaveWarn] = useState(null);
  /* a save the server refused because the workspace moved on underneath us */
  const [staleState, setStaleState] = useState(false);
  /* "pending" (debouncing) | "saving" (in flight) | "saved" | "error" */
  const [saveState, setSaveState] = useState("saved");
  /* a tab left open across a deploy keeps running the old code — including any
     bug that deploy fixed. Detected, and surfaced, rather than left to rot. */
  const appOutdated = useAppOutdated();
  const stateRev = useRef(null);
  /* an unconfirmed workspace recovered from this browser on load (see
     lib/pendingstore.js) — announced once, then written by the autosave */
  const recoveredPending = useRef(null);
  const [recoveredNote, setRecoveredNote] = useState(null); // stays until dismissed — a confirmed save must not hide it
  const pendingKey = () => (teamSession ? "team:" + teamSession.memberId : null);
  /* fingerprint of every KEEPABLE slice as the server currently holds it */
  const serverSlices = useRef({});
  /* slices the server deliberately did NOT send on load (see LAZY_SLICES). They
     exist on the server but not in this tab, so this tab has nothing to write
     for them — every save must leave them alone until they are fetched. */
  const unloaded = useRef(new Set());
  const [slicesLoading, setSlicesLoading] = useState(false);
  /* ---- ALWAYS-CURRENT WORKSPACE ----------------------------------------
     A save captures `company`/`clients` when it is scheduled, but it finishes
     one to several seconds later — and on a 409 it then merges and writes back
     what it captured. Anything typed in between existed only in the newer
     state, so writing the captured one erased it: add a task in Project
     management, watch "Saving…", watch the task vanish a moment later.
     Refs are read at the moment of use, so a save can never resurrect a
     snapshot that has already been superseded. */
  /* per-tool document fingerprints and revisions, as the server holds them.
     A save sends only the documents whose contents actually changed, so a
     Project-management edit writes pm.json and nothing else. */
  const serverDocs = useRef({});
  const serverRevs = useRef({});
  /* per-project fingerprints inside each project-keyed document, so a save
     can tell WHICH project's tracking or geo-grid changed and send only that
     — the performance document alone is ~17 MB across every project */
  const serverKeys = useRef({});
  const companyRef = useRef(company); companyRef.current = company;
  const clientsRef = useRef(clients); clientsRef.current = clients;
  /* Pull any lazy slice this tab hasn't got yet and fold it into state. Called
     when a screen actually needs one, and before any save that cannot use
     `keep` — because a full save while a slice is missing would write nothing
     where the reports are and destroy them. Returns false if it could not be
     completed, which callers MUST treat as "do not save". */
  /* record every tool document exactly as the server holds it */
  const noteServerDocs = useCallback((state, revs) => {
    try {
      const docs = stripChatDocs(splitWorkspace(state || {}));
      const out = {}, keys = {};
      for (const d of DOMAINS) {
        out[d] = JSON.stringify(docs[d] ?? {});
        if (PROJECT_KEYED.includes(d)) keys[d] = Object.fromEntries(Object.entries(docs[d] ?? {}).map(([k, v]) => [k, JSON.stringify(v)]));
      }
      serverDocs.current = out; serverKeys.current = keys;
    } catch { serverDocs.current = {}; serverKeys.current = {}; }
    if (revs) serverRevs.current = revs;
  }, []);
  /* what this tab deleted from Project management since it last matched the
     server: ids that are in the copy the server gave it and not in the copy
     it is about to send. Only projects whose data actually differs are
     compared. A project with nothing to compare against names nothing, and
     the server then keeps everything it holds. */
  const pmRemovedFor = (barePm, ids) => {
    const known = serverKeys.current.pm || {};
    const out = {};
    for (const k of ids || Object.keys(barePm || {})) {
      if (!known[k] || !barePm?.[k]) continue;
      try {
        if (!ids && JSON.stringify(barePm[k]) === known[k]) continue;
        const gone = pmRemoved(JSON.parse(known[k]), barePm[k]);
        if (gone.length) out[k] = gone;
      } catch { /* nothing named — nothing is removed */ }
    }
    return out;
  };
  const loadSlices = useCallback(async () => {
    const values = {};
    if (!unloaded.current.size) return { ok: true, values };
    const token = localStorage.getItem("ss_token");
    if (!token) return { ok: false, values };
    setSlicesLoading(true);
    try {
      for (const path of [...unloaded.current]) {
        const r = await fetch(`/api/state/slice?path=${encodeURIComponent(path)}`,
          { headers: { "X-SS-Token": token }, signal: AbortSignal.timeout(180000) });
        if (!r.ok) return { ok: false, values };
        const d = await r.json();
        const key = path.slice("company.".length);
        const value = d.value ?? [];
        values[key] = value;
        setCompany((c) => ({ ...c, [key]: value }));
        /* it came straight from the server, so it is by definition identical to
           what the server holds — record that so saves can keep omitting it */
        serverSlices.current = { ...serverSlices.current, [path]: JSON.stringify(value) };
        unloaded.current.delete(path);
      }
      return { ok: true, values };
    } catch { return { ok: false, values }; }
    finally { setSlicesLoading(false); }
  }, []);
  /* The report archive is left out of the initial load, so it is fetched the
     first time the Reports screen is opened.

     This keys off `section` — the raw state — NOT the derived `activeSection`.
     `activeSection` is computed far below, after six conditional returns, so
     naming it here would read a `const` in its temporal dead zone (a dependency
     array is evaluated during render, not after it) and throw on every single
     render; and moving this hook down past those returns would break the rules
     of hooks. `section` is the value `activeSection` is derived from, so it
     changes at the same moment. */
  useEffect(() => {
    if (section === "reports" && unloaded.current.size) loadSlices();
  }, [section, loadSlices]);

  useEffect(() => {
    if (!hydrated || !teamSession) return;
    if (staleState) return;   // a refused write stays refused until the page reloads
    /* never write until the server's workspace is accounted for */
    if (stateSync !== "loaded" && stateSync !== "empty") {
      setSaveWarn("Your workspace couldn't be loaded from the server, so saving is paused to protect it — reload the page. Nothing has been overwritten.");
      if (pendingKey()) stashPending(pendingKey(), { company: companyRef.current, clients: clientsRef.current }, stateRev.current);
      return;
    }
    const token = localStorage.getItem("ss_token");
    if (!token) return;
    clearTimeout(saveTimer.current);
    /* a chat-only change (message, reaction, read marker) already went out
       through /api/chat/* the instant it happened — the save pass below still
       runs, finds no document changed, and must not show the banner */
    const quiet = consumeChatLocal();
    /* from this moment until the POST returns, the change exists only in this
       tab. That window used to be ~5 seconds of silence on a large workspace,
       which is long enough to close the tab and lose the work without ever
       being told — so it is now both visible and guarded. */
    if (!quiet) setSaveState("pending");
    /* the durable copy: written the moment work is unconfirmed, dropped the
       moment the server confirms it (every `saved` below) */
    if (!quiet && pendingKey()) stashPending(pendingKey(), { company: companyRef.current, clients: clientsRef.current }, stateRev.current);
    /* ---- ONE SAVE AT A TIME, AND NOTHING LEFT BEHIND ---------------------
       A change made while a save is still in flight used to be compared
       against the server copy as it was BEFORE that save. When the change
       happened to restore the pre-save value (toggle something off, then on
       again), the comparison saw "no difference" and dropped it — the server
       kept the off state while the tab showed on. So a flush that finds a
       save in flight waits for it, and every finished save re-checks the
       live workspace and goes again if it has moved on. */
    const dirtyAgain = () => {
      try {
        if (!Object.keys(serverDocs.current).length) return false;
        const docs = stripChatDocs(splitWorkspace({ company: companyRef.current, clients: clientsRef.current }));
        const blocked = new Set([...unloaded.current].map((p) => domainOfCompanyKey(p.slice("company.".length))));
        return DOMAINS.some((d) => !blocked.has(d) && JSON.stringify(docs[d] ?? {}) !== serverDocs.current[d]);
      } catch { return false; }
    };
    const flush = async (again = false) => {
      if (saveInFlight.current) { saveTimer.current = setTimeout(() => flush(again), 400); return; }
      saveInFlight.current = true;
      if (!quiet || again) setSaveState("saving");
      try {
        await flushBody();
      } finally {
        saveInFlight.current = false;
        if (dirtyAgain()) { setSaveState("pending"); saveTimer.current = setTimeout(() => flush(true), 100); }
      }
    };
    const flushBody = async () => {
      try {
        /* No revision to pin `keep` against AND a slice still missing: this tab
           cannot express a safe write at all. Fetch what's missing first rather
           than send a payload with a hole where the reports should be. */
        if (!Number.isFinite(stateRev.current) && unloaded.current.size) {
          if (!(await loadSlices()).ok) {
            setSaveState("error");
            setSaveWarn("Saving is paused until the saved reports finish loading — nothing has been overwritten.");
            return;
          }
        }
        /* live state, not the snapshot this save was scheduled from */
        const full = { company: companyRef.current, clients: clientsRef.current };

        /* ---- GRANULAR SAVE: only the tools that actually changed ---------
           Splitting the workspace per tool means a task added in Project
           management sends pm.json — kilobytes — instead of the whole clients
           tree. On any failure this falls through to the full-workspace path
           below, which is unchanged, so saving can never get *worse* than it
           was before this existed. */
        if (Number.isFinite(stateRev.current) && Object.keys(serverDocs.current).length) {
          try {
            const docs = splitWorkspace(full);
            /* chat fields are compared stripped: they are written through the
               chat lane and union-merged server-side on every save anyway */
            const bare = stripChatDocs(docs);
            /* a document holding a slice this tab never loaded would be sent
               EMPTY and wipe it — those are excluded until the slice arrives */
            const blocked = new Set([...unloaded.current]
              .map((p) => domainOfCompanyKey(p.slice("company.".length))));
            const fp = {};
            const changed = DOMAINS.filter((d) => {
              if (blocked.has(d)) return false;
              fp[d] = JSON.stringify(bare[d] ?? {});
              return fp[d] !== serverDocs.current[d];
            });
            if (!changed.length) { setSaveWarn(null); setSaveState("saved"); if (pendingKey()) clearPending(pendingKey()); return; }
            /* ---- PARTIAL DOCUMENTS: only the projects that changed -------
               A tracked-keyword edit in one project used to re-send every
               project's tracking and geo-grid snapshots. Now the projects
               whose fingerprint moved go up, plus the ids of any that were
               removed, and the server merges them into the stored document. */
            const send = {}, partial = {}, nextKeys = {}, removed = { pm: {} };
            for (const d of changed) {
              const doc = docs[d] ?? {};
              const known = serverKeys.current[d];
              if (!PROJECT_KEYED.includes(d) || !known) { send[d] = doc; continue; }
              const mine = Object.fromEntries(Object.entries(bare[d] ?? {}).map(([k, v]) => [k, JSON.stringify(v)]));
              const changedKeys = Object.keys(mine).filter((k) => mine[k] !== known[k]);
              if (d === "pm") removed.pm = pmRemovedFor(bare.pm, changedKeys);
              const del = Object.keys(known).filter((k) => !(k in mine));
              send[d] = Object.fromEntries(changedKeys.map((k) => [k, doc[k]]));
              partial[d] = { del };
              nextKeys[d] = mine;
            }
            const { body, extra } = await gzipBody(JSON.stringify({
              docs: send,
              partial,
              removed,
              baseRevs: Object.fromEntries(changed.map((d) => [d, serverRevs.current[d] ?? 0])),
            }));
            const rd = await fetch("/api/state/domains", {
              method: "POST", headers: { "Content-Type": "application/json", "X-SS-Token": token, ...extra }, body,
            });
            if (rd.ok) {
              const dj = await rd.json().catch(() => ({}));
              changed.forEach((d) => { serverDocs.current[d] = fp[d]; if (nextKeys[d]) serverKeys.current[d] = nextKeys[d]; });
              /* ---- ONLY THE DOCUMENTS THIS SAVE WROTE ARE NOW CURRENT -----
                 The answer lists the revision of EVERY document. Taking them
                 all meant that after any save this tab believed it held the
                 latest copy of tools it had not re-read: someone else adds
                 tasks, this tab saves a page edit, and from then on its older
                 copy of those tasks passed the revision check and replaced
                 them. That is how manually added tasks were removed by the
                 automatic work log. A document this save did not write keeps
                 the revision this tab actually holds, so a later write to it
                 is refused and merged instead. */
              if (dj.revs) {
                const held = serverRevs.current || {};
                const othersMoved = DOMAINS.some((d) => !changed.includes(d) && +(dj.revs[d] ?? 0) !== +(held[d] ?? 0));
                serverRevs.current = { ...held, ...Object.fromEntries(changed.map((d) => [d, dj.revs[d]])) };
                /* the whole-workspace revision vouches for every document at
                   once, so it only moves forward while nothing else has */
                if (!othersMoved && Number.isFinite(+dj.rev)) stateRev.current = +dj.rev;
              }
              setSaveWarn(null); setSaveState("saved"); if (pendingKey()) clearPending(pendingKey());
              return;
            }
            /* 409 (someone else saved that tool) and anything else fall
               through to the full save + merge below, which handles it */
          } catch { /* fall through to the full-workspace save */ }
        }
        const mine = sliceFingerprints(full);
        /* without a known revision there is nothing to pin the comparison to,
           so the whole workspace goes up — correctness over speed.
           A slice that was never loaded is ALWAYS kept: this tab holds no copy
           of it, so writing what it does hold would erase the real one. */
        const keep = Number.isFinite(stateRev.current)
          ? KEEPABLE.filter((p) => unloaded.current.has(p)
              || (serverSlices.current[p] !== undefined && serverSlices.current[p] === mine[p]))
          : KEEPABLE.filter((p) => unloaded.current.has(p));
        /* `full` — the live workspace the comparison above was made on — not
           the copy this effect captured when it was scheduled */
        const send = { company: { ...full.company }, clients: full.clients };
        for (const p of keep) {
          if (p === "clients") delete send.clients;
          else delete send.company[p.slice("company.".length)];
        }
        const removedPm = keep.includes("clients") ? null
          : { pm: pmRemovedFor(stripChatDocs(splitWorkspace(full)).pm) };
        const r = await postState(token, send, stateRev.current, keep, removedPm);
        if (r.status === 409) {
          const why = await r.json().catch(() => ({}));
          /* the server could not re-use a slice we left out (nothing stored
             yet, or it was written by an older build). Nothing was saved — send
             the whole workspace instead, exactly as before this optimisation. */
          if (why?.error === "keep_unavailable") {
            /* about to send the whole workspace — every lazy slice must be in
               hand first, or the send would blank the ones that are not. The
               fetched values are folded in explicitly: setCompany above does
               not reach the `company` captured by this closure. */
            const got = await loadSlices();
            if (!got.ok) {
              setSaveState("error");
              setSaveWarn("Saving is paused until the saved reports finish loading — nothing has been overwritten.");
              return;
            }
            const whole = { company: { ...companyRef.current, ...got.values }, clients: clientsRef.current };
            const rf = await postState(token, whole, stateRev.current, [], { pm: pmRemovedFor(stripChatDocs(splitWorkspace(whole)).pm) });
            if (rf.ok) {
              const d = await rf.json().catch(() => ({}));
              if (Number.isFinite(+d.rev)) stateRev.current = +d.rev;
              /* fingerprint what was actually SENT — `mine` predates the slices
                 that were just fetched and would misdescribe the server */
              serverSlices.current = sliceFingerprints(whole);
              setSaveWarn(null); setSaveState("saved"); if (pendingKey()) clearPending(pendingKey());
            } else { setSaveState("error"); setSaveWarn(`Changes are NOT saving to the server (HTTP ${rf.status}) — recent work would be lost on reload.`); }
            return;
          }
          /* Someone else's changes are already on the server, so writing this
             payload would erase them. Refusing protects THEIR work but strands
             OURS — the tab keeps editing and saves nothing, and everything
             since load dies at the next reload. So instead: take the server's
             copy, merge this tab's work into it, and save the result. Neither
             side is lost and the user carries on. */
          try {
            /* Between reading the server copy and writing the merge back, a
               third save can land — especially while another session is
               actively working. That is an ordinary race, not a failure, so
               it is retried rather than surfaced as "could not be merged". */
            let ok = false, recovered = null;
            for (let attempt = 0; attempt < 4 && !ok; attempt++) {
              if (attempt) await new Promise((res) => setTimeout(res, 400 * attempt));
              const fresh = await fetch("/api/state", { headers: { "X-SS-Token": token } }).then((x) => x.json());
              if (!fresh?.state) throw new Error("no state");
              /* read the refs INSIDE the retry loop: each attempt costs a
                 round-trip, and work typed during it must be carried in too */
              const localNow = { company: companyRef.current, clients: clientsRef.current };
              const merged = mergeWorkspace(fresh.state, localNow);
              const sum = mergeSummary(fresh.state, localNow, merged);
              const put = await postState(token, merged, +fresh.rev);
              if (put.status === 409) continue;          // someone saved again — re-merge onto the newer copy
              if (!put.ok) throw new Error("HTTP " + put.status);
              const pd = await put.json().catch(() => ({}));
              if (Number.isFinite(+pd.rev)) stateRev.current = +pd.rev;
              serverSlices.current = sliceFingerprints(merged);
              noteServerDocs(merged, pd.revs || null);
              /* the POST above took time, and anything typed during it is in
                 `cur` but not in `merged`. Applying `merged` flat would drop
                 it, so when state has moved the two are unioned instead —
                 additions always survive. */
              if (merged.company) setCompany((cur) => (cur === localNow.company
                ? merged.company
                : mergeWorkspace({ company: merged.company }, { company: cur }).company));
              if (merged.clients) setClients((cur) => (cur === localNow.clients
                ? merged.clients
                : mergeWorkspace({ clients: merged.clients }, { clients: cur }).clients));
              ok = true; recovered = sum;
            }
            if (!ok) throw new Error("still contended");
            setSaveState("saved"); if (pendingKey()) clearPending(pendingKey());
            setSaveWarn(recovered && (recovered.tasks || recovered.records)
              ? "Another session had also saved changes. Both versions were merged — nothing was lost."
              : null);
            return;
          } catch {
            /* merge itself failed — fall back to refusing, which at least
               never erases the other session */
            setStaleState(true); setSaveState("error");
            setSaveWarn("Another session has saved changes and they could not be merged automatically — reload before continuing so nothing is overwritten.");
            return;
          }
        }
        if (!r.ok && r.status !== 401) { setSaveState("error"); setSaveWarn(`Changes are NOT saving to the server (HTTP ${r.status}) — recent work would be lost on reload.`); }
        else {
          const d = await r.json().catch(() => ({}));
          if (Number.isFinite(+d.rev)) stateRev.current = +d.rev;
          /* the server now holds exactly what we compared against */
          serverSlices.current = mine;
          noteServerDocs(full, d.revs || null);
          setSaveWarn(null); setSaveState("saved"); if (pendingKey()) clearPending(pendingKey());
        }
      } catch { setSaveState("error"); setSaveWarn("Changes are NOT saving — the API server is unreachable. Recent work would be lost on reload."); }
    };
    /* 400 ms after the last edit: long enough to fold a burst of keystrokes
       into one save, short enough that the banner is gone before it is read.
       Saves themselves are cheap now (only the changed project, gzipped). */
    saveTimer.current = setTimeout(() => flush(false), 400);
    return () => clearTimeout(saveTimer.current);
  }, [company, clients, hydrated, teamSession, stateSync, staleState]);

  /* ---- CLIENT-PORTAL PERSISTENCE ---------------------------------------
     The autosave above is team-only, which used to mean a signed-in CLIENT
     persisted nothing: messages they sent, settings they changed and tasks
     they ticked lived only in their tab and died on reload. Client sessions
     save through /api/state/client instead — a scoped endpoint that merges
     only what a client legitimately owns (their business details, branding,
     own-API credentials, their messages/reactions/reads, their comments and
     completion ticks on tasks assigned to them) into the stored workspace. */
  const clientSaveTimer = useRef(null);
  const [clientSaveWarn, setClientSaveWarn] = useState(null);
  useEffect(() => {
    if (!hydrated || !session || teamSession) return;
    if (stateSync !== "loaded" && stateSync !== "empty") return;
    const token = localStorage.getItem("ss_token");
    if (!token) return;
    if (!clientsRef.current.some((x) => x.id === session.clientId)) return;
    clearTimeout(clientSaveTimer.current);
    /* a chat-only change already reached the server through the chat lane */
    if (consumeChatLocal()) return;
    clientSaveTimer.current = setTimeout(async () => {
      try {
        const live = clientsRef.current.find((x) => x.id === session.clientId);
        if (!live) return;
        const ids = new Set(live.login?.projectIds || []);
        const r = await fetch("/api/state/client", {
          method: "POST", headers: { "Content-Type": "application/json", "X-SS-Token": token },
          body: JSON.stringify({
            client: {
              companyName: live.companyName, companyWebsite: live.companyWebsite, email: live.email,
              phone: live.phone, address: live.address, logo: live.logo ?? null,
              whiteLabel: live.whiteLabel, dfs: live.dfs || {},
              /* affiliate payout details are the only affiliate field a client owns */
              ...(live.affiliate?.payout || live.affiliate?.prospects
                ? { affiliate: { ...(live.affiliate.payout ? { payout: live.affiliate.payout } : {}), ...(live.affiliate.prospects ? { prospects: live.affiliate.prospects } : {}) } }
                : {}),
            },
            /* chat (owner line, 3-way threads, channels) goes through
               /api/chat/* the moment it happens — it no longer rides here */
            projects: Object.fromEntries((live.projects || []).filter((p) => ids.has(p.id)).map((p) => [p.id, {
              /* records travel as a completion/comment skeleton — the server
                 only reads comments and per-task completedAt from it */
              records: (p.records || []).map((rr) => ({
                id: rr.id, comments: rr.comments || [],
                checklists: (rr.checklists || []).map((cl) => ({ id: cl.id, tasks: (cl.tasks || []).map((t) => ({ id: t.id, completedAt: t.completedAt ?? null })) })),
              })),
            }])),
          }),
        });
        setClientSaveWarn(r.ok ? null : "Your changes couldn't be saved to the server — they may be lost if you reload. Please try again in a moment.");
      } catch { setClientSaveWarn("Your changes couldn't be saved — the server is unreachable. They may be lost if you reload."); }
    }, 1200);
    return () => clearTimeout(clientSaveTimer.current);
  }, [clients, hydrated, session, teamSession, stateSync]);

  /* closing or reloading while a change is still on its way to the server is
     exactly how a freshly-made template or report disappeared — the browser
     now asks first */
  useEffect(() => {
    if (saveState !== "pending" && saveState !== "saving") return;
    const onLeave = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [saveState]);

  const logActivity = (action, target = "") =>
    setCompany((c) => {
      const m = teamSession ? (c.team || []).find((x) => x.id === teamSession.memberId) : (c.team || []).find((x) => x.isOwner);
      return {
        ...c,
        activity: [{ id: "a" + Date.now() + Math.random().toString(36).slice(2, 6), ts: Date.now(), member: m?.name || "You (Owner)", action, target }, ...(c.activity || [])].slice(0, 100),
      };
    });

  /* the signed-in dashboard user: the workspace owner by default, or the team
     member from teamSession — their team record drives every permission gate */
  const owner = (company.team || []).find((m) => m.isOwner) || (company.team || [])[0];
  const currentUser = (teamSession && (company.team || []).find((m) => m.id === teamSession.memberId)) || owner;
  const perms = currentUser?.perms || ROLE_PRESETS[currentUser?.role] || {};
  const isAdmin = !teamSession || currentUser?.role === "Admin";
  const canClients = isAdmin || !!perms.manageClients;   // add/edit clients & projects, client settings
  const canKeywords = isAdmin || !!perms.manageKeywords; // add/delete/rerun tracked keywords
  const canReports = isAdmin || !!perms.createReports;   // open the report builder
  /* "View dashboards" (Company Settings → Team) is the ACCOUNT-level switch over
     every Performance Studio data view — Overview included. It outranks the
     per-project section grants: turning it off takes the dashboards away
     everywhere, which is the only thing an account-level switch can mean. */
  const canViewData = isAdmin || !!perms.viewData;
  /* a non-admin who lands on /company or /tools (typed, bookmarked, or shared)
     is put back on the app rather than left on a URL that renders nothing */
  useEffect(() => { if (!isAdmin && (screen === "company" || screen === "tools")) setScreen("app"); }, [isAdmin, screen]);
  const pmPerms = {
    admin: isAdmin,
    create: !!perms.manageTasks,
    manage: !!perms.manageTasks,
    complete: !!perms.manageTasks,
    comment: true,
  };

  /* "View dashboards" off ⇒ the Performance Studio grants are inert, wherever
     they came from (role auto or an explicit per-project grant). Applied to the
     SAME access object every gate reads, so a project with nothing left to show
     disappears from the sidebar instead of opening on a blank Performance tab. */
  const PERF_KEYS = ["gbp", "web", "ranks", "gscranks", "geogrid"];
  const maskPerf = (eff) => { if (!canViewData) PERF_KEYS.forEach((k) => { if (k in eff) eff[k] = false; }); return eff; };

  /* a signed-in member only sees projects they're assigned to AND have at least
     one granted section on (Project settings → Team); admins see everything */
  const visibleClients = useMemo(() => {
    /* archived projects never appear in the working sidebar/nav — they live
       in the collapsible "Archived projects" section until reactivated */
    if (isAdmin) return clients.map((c) => ({ ...c, projects: c.projects.filter((p) => !p.archived) }));
    const assignedAll = currentUser?.projects === "all";
    const ids = new Set(Array.isArray(currentUser?.projects) ? currentUser.projects : []);
    const autoKeys = ROLE_AUTO_SECTIONS[currentUser?.role] || [];
    return clients.map((c) => ({
      ...c,
      /* privacy: a non-admin never learns WHO the client is — they work on
         projects. An alias, when set, is the label the agency chose to expose;
         without one the client is simply "Client". Masked here at the source so
         no downstream view can leak the real name by rendering c.name.
         (companyName is deliberately left alone — it seeds the deterministic
         demo data generator, so changing it per viewer would change the
         numbers everyone sees.) */
      name: c.alias?.trim() ? c.alias.trim() : "Client",
      projects: c.projects.filter((p) => {
        if (p.archived) return false;
        if (!(assignedAll || ids.has(p.id))) return false;
        /* at least one EFFECTIVE section (role autos can be revoked per project) */
        const manual = (p.teamAccess || {})[currentUser?.id] || {};
        const eff = Object.fromEntries(autoKeys.map((k) => [k, true]));
        Object.entries(manual).forEach(([k, v]) => { eff[k] = !!v; });
        maskPerf(eff);
        return Object.values(eff).some(Boolean);
      }),
    })).filter((c) => c.projects.length > 0);
  }, [clients, isAdmin, currentUser, canViewData]);

  /* archived projects, flat — admin-managed from the sidebar section */
  const archivedProjects = useMemo(
    () => clients.flatMap((c) => c.projects.filter((p) => p.archived).map((p) => ({ client: c, project: p }))),
    [clients]);
  const setProjectFlag = (cid, pid, patch) =>
    setClients((cs) => cs.map((c) => c.id !== cid ? c : { ...c, projects: c.projects.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }));
  const archiveProject = (cid, pid, name) => {
    setProjectFlag(cid, pid, { archived: true, archivedAt: Date.now() });
    logActivity("Archived project", name);
  };
  const activateProject = (cid, pid, name) => {
    setProjectFlag(cid, pid, { archived: false, archivedAt: null });
    logActivity("Activated project from archive", name);
    setActiveClientId(cid); setActiveProjectId(pid); setAccountView(null);
  };
  const deleteProjectHard = (cid, pid, name) => {
    setClients((cs) => cs.map((c) => (c.id !== cid ? c : { ...c, projects: c.projects.filter((p) => p.id !== pid) })));
    logActivity("Deleted archived project permanently", name);
  };
  /* removes the client and every project beneath it. The confirmation lives in
     the settings window; by the time this runs the decision is already made. */
  const deleteClientHard = (cid, name) => {
    setClients((cs) => cs.filter((c) => c.id !== cid));
    /* anything pointing at the client has to let go, or the workspace keeps
       showing a client that no longer exists */
    setCompany((co) => ({
      ...co,
      savedReports: (co.savedReports || []).filter((r) => r.clientId !== cid),
      finance: co.finance ? {
        ...co.finance,
        clientEntries: (co.finance.clientEntries || []).filter((e) => e.clientId !== cid),
        hiddenClients: (co.finance.hiddenClients || []).filter((x) => x !== cid),
      } : co.finance,
    }));
    if (activeClientId === cid) { setActiveClientId(null); setActiveProjectId(null); }
    logActivity("Deleted client permanently", name);
  };

  const activeClient = visibleClients.find((c) => c.id === activeClientId) || visibleClients[0];
  const project = activeClient?.projects.find((p) => p.id === activeProjectId) || activeClient?.projects[0];
  /* per-section access for the active project: null = unrestricted (owner/admin).
     THREE-STATE model per key: explicit true (enabled), explicit false
     (disabled — even revokes a role-auto section), or unset (inherits the
     role's automatic sections). Managed in Project settings → Team. */
  const roleAuto = ROLE_AUTO_SECTIONS[currentUser?.role] || [];
  const effAccessFor = (p) => {
    const manual = (p?.teamAccess || {})[currentUser?.id] || {};
    const eff = Object.fromEntries((roleAuto === "all" ? [] : roleAuto).map((k) => [k, true]));
    Object.entries(manual).forEach(([k, v]) => { eff[k] = !!v; });
    return maskPerf(eff);
  };
  const access = isAdmin || roleAuto === "all" ? null : effAccessFor(project);
  const hasAccess = (k) => !access || !!access[k];
  const tracking = useMemo(() => (project ? project.tracking.map((t) => hydrate(t, project.demoMode !== false)) : []), [project?.tracking, project?.demoMode]);
  const trackedKeywords = useMemo(() => (project ? [...new Set(project.tracking.map((t) => t.keyword))] : []), [project?.tracking]);
  const monthKey = useMonthGrid();
  const locSig = (p) => (p?.locations || []).map((l) => l.id + l.name + Object.values(l.integrations || {}).join("")).join("|");
  const data = useMemo(
    /* demoMode === false → NO fabricated data: dashboards render the credential
       warnings panel until real sources sync (per-project toggle in settings) */
    () => (project && project.demoMode !== false ? genSiteData(project, trackedKeywords, activeClient.companyName) : null),
    // name is part of the generator seed; monthKey regenerates after a month rollover;
    // the locations signature re-derives per-location profile data on any group edit
    [project?.id, project?.name, project?.demoMode, trackedKeywords.join("|"), activeClient?.companyName, monthKey, locSig(project)]
  );
  /* real projects (no demo data): the Overview keeps its designed layout with
     all-zero series + "Not connected" placeholders — nothing is fabricated */
  const liveData = useMemo(
    () => (project && project.demoMode === false ? emptySiteData(project) : null),
    [project?.id, project?.demoMode, monthKey, locSig(project)] // eslint-disable-line
  );
  const accent = project?.accent || "#1F2A44";
  /* white-label clients may run on their OWN DataForSEO account: when enabled,
     the agency credentials are disabled for that client's projects and the
     client's portal-entered login is used instead (unconfigured → honest 503s) */
  const dfsForClient = (c) => {
    if (!c?.dfs?.useOwn) return company.dfs;
    const ok = !!(c.dfs.login && c.dfs.password);
    return { login: c.dfs.login || "", password: c.dfs.password || "", connected: ok, clientOwned: true };
  };
  const activeDfs = dfsForClient(activeClient);
  /* a real Google connection with a picked GA4 property and/or Search Console site */
  const googleConnected = !!(project?.google?.connectionId && (project.google.gscSite || project.google.ga4Property));
  /* background scan jobs (rank tracking / geo-grid) — shown app-wide while running */
  const { running: runningScans } = useScanJobs();
  /* AI agent scope: admins/owner see every project; members need the per-client
     "AI Agent" grant AND assignment. The agent brain only ever receives this list. */
  const agentScope = useMemo(() => {
    const allowed = [];
    clients.forEach((c) => c.projects.forEach((pr) => {
      const assigned = currentUser?.projects === "all" || (Array.isArray(currentUser?.projects) && currentUser.projects.includes(pr.id));
      const ok = isAdmin || (assigned && !!(pr.teamAccess || {})[currentUser?.id]?.agent);
      if (ok) allowed.push({ client: c, project: pr });
    }));
    const deniedNames = clients.flatMap((c) => c.projects.map((pr) => pr.name)).filter((n) => !allowed.some((a) => a.project.name === n));
    return { allowed, deniedNames };
  }, [clients, isAdmin, currentUser]);
  const agentEnabled = agentScope.allowed.length > 0;
  const agentCtx = {
    ...agentScope,
    activeProjectId, isClient: false,
    userName: currentUser?.name,
    canPlan: pmPerms.manage, canReports,
    /* SEO research lane: live crawls + AI analysis. aiConfig is declared
       further down the component; a getter defers the read to click time. */
    get aiConfig() { return aiConfig; },
    placesKey: company.apis?.googlePlaces?.values?.apiKey,
    dfsFor: (cid) => dfsForClient(clients.find((c) => c.id === cid)),
    assignableNames: (company.team || []).filter((m) => m.projects === "all" || (Array.isArray(m.projects) && m.projects.includes(activeProjectId))).map((m) => m.name),
    /* roster for a SPECIFIC project — the research lane may be scoped to a
       project other than the one open in the sidebar */
    assignableFor: (pid) => (company.team || []).filter((m) => m.projects === "all" || (Array.isArray(m.projects) && m.projects.includes(pid))).map((m) => m.name),
  };
  const runAgentAction = (action) => {
    const projName = clients.find((c) => c.id === action.clientId)?.projects.find((pr) => pr.id === action.projectId)?.name || "";
    const patchProj = (fn) => setClients((cs) => cs.map((c) => c.id !== action.clientId ? c : {
      ...c, projects: c.projects.map((pr) => (pr.id === action.projectId ? { ...pr, ...fn(pr) } : pr)),
    }));
    const aiAct = (text) => ({ id: "pa" + Date.now() + Math.random().toString(36).slice(2, 5), ts: Date.now(), author: "AI Agent", text });
    const mutTask = (pr, tf, actText) => ({
      records: pr.records.map((r) => r.id !== action.recordId ? r : {
        ...r, updatedAt: Date.now(),
        activity: [aiAct(actText), ...(r.activity || [])],
        checklists: r.checklists.map((cl) => cl.id !== action.checklistId ? cl : { ...cl, tasks: cl.tasks.map((t) => (t.id === action.taskId ? { ...tf(t), updatedAt: Date.now() } : t)) }),
      }),
    });

    if (action.type === "plan") {
      patchProj((pr) => ({ records: [action.record, ...(pr.records || [])] }));
      logActivity("AI agent created a monthly plan", projName);
    }
    if (action.type === "taskComplete") { patchProj((pr) => mutTask(pr, (t) => ({ ...t, completedAt: Date.now() }), "completed a task via AI agent")); logActivity("AI agent completed a task", projName); }
    if (action.type === "taskReopen") { patchProj((pr) => mutTask(pr, (t) => ({ ...t, completedAt: null }), "reopened a task via AI agent")); logActivity("AI agent reopened a task", projName); }
    if (action.type === "taskAssign") { patchProj((pr) => mutTask(pr, (t) => ({ ...t, assignees: [...new Set([...(t.assignees || []), action.assignee])] }), `assigned ${action.assignee} via AI agent`)); logActivity(`AI agent assigned a task to ${action.assignee}`, projName); }
    if (action.type === "taskDue") { patchProj((pr) => mutTask(pr, (t) => ({ ...t, dueDate: action.dueDate }), `set a due date (${action.dueDate}) via AI agent`)); logActivity("AI agent set a task due date", projName); }
    if (action.type === "taskAdd") {
      patchProj((pr) => ({ records: pr.records.map((r) => r.id !== action.recordId ? r : {
        ...r, updatedAt: Date.now(),
        activity: [aiAct(`added task "${action.title}"`), ...(r.activity || [])],
        checklists: r.checklists.map((cl) => cl.id !== action.checklistId ? cl : { ...cl, tasks: [...cl.tasks, { id: "t" + Date.now(), title: action.title, createdAt: Date.now(), dueDate: null, completedAt: null, assignees: [] }] }),
      }) }));
      logActivity(`AI agent added a task`, projName);
    }
    if (action.type === "recordComment") {
      patchProj((pr) => ({ records: pr.records.map((r) => r.id !== action.recordId ? r : {
        ...r, updatedAt: Date.now(),
        comments: [{ id: "c" + Date.now(), ts: Date.now(), author: "AI Agent", text: action.text }, ...(r.comments || [])],
        activity: [aiAct("commented"), ...(r.activity || [])],
      }) }));
      logActivity("AI agent commented on a record", projName);
    }
    if (action.type === "report") {
      setActiveClientId(action.clientId); setActiveProjectId(action.projectId);
      if (action.cmp) setCmp(action.cmp);
      reportRun.current += 1;
      setReportAi(action.aiSummary ? { summary: action.aiSummary, run: reportRun.current } : null);
      setAgentOpen(false); setShowReport({ template: action.template || "performance" });
      logActivity(`AI agent opened the ${action.template || "performance"} report builder`, projName);
    }
  };

  /* AI provider selection: company.activeAi (set in API settings) decides which
     connected provider performs EVERY AI operation — agent, ad copy & pitch,
     website architect, keyword suggestions. Falls back to the first connected
     provider when none is explicitly activated (or the active one disconnects). */
  const AI_NAMES = { claude: "Claude", openai: "OpenAI", gemini: "Gemini", deepseek: "DeepSeek" };
  const activeAiId = useMemo(() => {
    const ok = (id) => company.apis?.[id]?.connected && company.apis[id].values?.apiKey;
    if (company.activeAi && ok(company.activeAi)) return company.activeAi;
    return Object.keys(AI_NAMES).find(ok) || null;
  }, [company.apis, company.activeAi]);
  const aiProviders = useMemo(() => {
    const list = Object.keys(AI_NAMES).filter((id) => company.apis?.[id]?.connected);
    /* the active provider always leads — consumers use aiProviders[0] */
    const ordered = activeAiId ? [activeAiId, ...list.filter((id) => id !== activeAiId)] : list;
    return ordered.map((id) => AI_NAMES[id]);
  }, [company.apis, activeAiId]);
  /* first connected AI provider WITH its key/model — powers real /api/generate calls */
  const aiConfig = useMemo(() => {
    if (!activeAiId) return null;
    const a = company.apis[activeAiId];
    return { provider: activeAiId, key: a.values.apiKey, model: a.values.model || undefined };
  }, [company.apis, activeAiId]);
  /* privacy wall: non-admin team members work with team names only — the client
     as a person is invisible to them (no assigning, and their appearances in
     records render as "Client"); admins/owner see everyone */
  const isOwnerUser = !teamSession || !!currentUser?.isOwner;
  const people = useMemo(() => {
    /* Two things put a person on a project, and both have to count here.
       `m.projects` is the member's own assignment list, but Client settings →
       Team grants access per project through `project.teamAccess` — and only
       the first was ever consulted, so somebody given access to a project
       could open it, work in it, and still not be offerable as an assignee in
       Project management. Anyone with an effective grant is a member. */
    const grants = project?.teamAccess || {};
    const granted = (m) => Object.values(grants[m.id] || {}).some(Boolean);
    const team = (company.team || [])
      .filter((m) => m.projects === "all" || (Array.isArray(m.projects) && m.projects.includes(activeProjectId)) || granted(m))
      .map((m) => ({ name: m.name, type: "team" }));
    if (!isOwnerUser) return team; // only the owner may see (and assign) the client as a person
    const cl = activeClient?.contact ? [{ name: activeClient.contact, type: "client" }] : [];
    return [...team, ...cl];
  }, [company.team, activeProjectId, activeClient?.contact, isOwnerUser, project?.teamAccess]);

  /* profile pictures, resolvable from a bare name anywhere in the app */
  useMemo(() => {
    const byName = new Map((company.team || []).filter((m) => m.avatar).map((m) => [m.name, m.avatar]));
    setAvaDirectory(byName.size ? (n) => byName.get(n) || null : null);
  }, [company.team]);
  const teamNames = useMemo(() => new Set((company.team || []).map((m) => m.name)), [company.team]);
  /* identity wall: every team member (admins included) sees the client only as
     "Client" — the owner alone sees the real client identity */
  const pmMaskName = isOwnerUser ? undefined : (n) => (teamNames.has(n) ? n : "Client");
  const overdueTasks = (project?.records || []).reduce((n, r) => n + (r.completedAt ? 0 : (r.checklists || []).flatMap((c) => c.tasks).filter((t) => !t.completedAt && t.dueDate && t.dueDate < todayISO()).length), 0);
  /* unread project-chat messages for the signed-in viewer (same identity string
     the PM view receives, so send/read markers always line up) */
  const meName = currentUser?.name || "You (Owner)";
  const unreadChat = (project?.chatMsgs || []).filter((m) => m.author !== meName && m.ts > ((project?.chatReads || {})[meName] || 0)).length;

  /* ---- personal area: DMs, chat channels, my assignments ---- */
  const dmKey = (a, b) => [a, b].sort().join("|");
  const dmUnread = (other) => {
    const k = dmKey(meName, other);
    return ((company.dms || {})[k] || []).filter((m) => m.author !== meName && m.ts > (((company.dmReads || {})[k] || {})[meName] || 0)).length;
  };
  const dmUnreadTotal = (company.team || []).filter((m) => m.name !== meName).reduce((n, m) => n + dmUnread(m.name), 0);
  /* project channels the signed-in member may chat in (mirrors the PM gate) */
  const chatChannels = useMemo(() =>
    visibleClients.flatMap((c) => c.projects
      .filter((p) => isAdmin || !!(p.teamAccess || {})[currentUser?.id]?.chat)
      .map((p) => ({ clientId: c.id, clientName: c.name, project: p }))),
    [visibleClients, isAdmin, currentUser]);
  const channelUnreadTotal = chatChannels.reduce((n, ch) =>
    n + (ch.project.chatMsgs || []).filter((m) => m.author !== meName && m.ts > ((ch.project.chatReads || {})[meName] || 0)).length, 0);
  // groups are defined below; the badge total is assembled after them
  /* the signed-in person's private to-do list (Personal dashboard → Personal tasks) */
  const meId = currentUser?.id || "owner";
  const personalTasks = (company.personalTasks || {})[meId] || [];
  const latePersonal = personalTasks.filter((t) => !t.completedAt && t.dueDate && t.dueDate < todayISO()).length;
  const lateAssigned = visibleClients.reduce((n, c) => n + c.projects.reduce((n2, p) => n2 + (p.records || []).reduce((n3, r) =>
    n3 + (r.checklists || []).flatMap((cl) => cl.tasks).filter((t) => (t.assignees || []).includes(meName) && !t.completedAt && t.dueDate && t.dueDate < todayISO()).length, 0), 0), 0);

  /* every chat action below does two things in the same tick: the local
     update (instant bubble) and the chat-lane request (instant delivery).
     chatSend/chatReact/chatRead also flag the change as chat-only so the
     workspace autosave neither re-sends it nor shows "Saving changes…". */
  const sendDm = (other, text, replyTo = null) => {
    const k = dmKey(meName, other), now = Date.now();
    const msg = { id: newMsgId("dm"), ts: now, author: meName, text, replyTo };
    chatSend({ kind: "dm", other }, msg);
    setCompany((c) => ({ ...c,
      dms: { ...(c.dms || {}), [k]: capMsgs([...((c.dms || {})[k] || []), msg]) },
      dmReads: { ...(c.dmReads || {}), [k]: { ...((c.dmReads || {})[k] || {}), [meName]: now } },
    }));
  };
  const reactDm = (other, msgId, emoji) => {
    chatReact({ kind: "dm", other }, msgId, emoji);
    setCompany((c) => {
      const k = dmKey(meName, other);
      return { ...c, dms: { ...(c.dms || {}), [k]: ((c.dms || {})[k] || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, meName), rts: Date.now() } : m)) } };
    });
  };
  const markDmRead = (other) => {
    chatRead({ kind: "dm", other });
    setCompany((c) => {
      const k = dmKey(meName, other);
      return { ...c, dmReads: { ...(c.dmReads || {}), [k]: { ...((c.dmReads || {})[k] || {}), [meName]: Date.now() } } };
    });
  };
  const patchAnyProject = (cid, pid, fn) => setClients((cs) => cs.map((c) => c.id !== cid ? c : {
    ...c, projects: c.projects.map((p) => (p.id === pid ? { ...p, ...fn(p) } : p)),
  }));
  const sendProjectChat = (cid, pid, text, replyTo = null) => {
    const now = Date.now();
    const msg = { id: newMsgId("cm"), ts: now, author: meName, text, replyTo };
    chatSend({ kind: "project", clientId: cid, projectId: pid }, msg);
    patchAnyProject(cid, pid, (p) => ({
      chatMsgs: capMsgs([...(p.chatMsgs || []), msg]),
      chatReads: { ...(p.chatReads || {}), [meName]: now },
    }));
  };
  const reactProjectChat = (cid, pid, msgId, emoji) => {
    chatReact({ kind: "project", clientId: cid, projectId: pid }, msgId, emoji);
    patchAnyProject(cid, pid, (p) => ({ chatMsgs: (p.chatMsgs || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, meName), rts: Date.now() } : m)) }));
  };
  const markProjectChatRead = (cid, pid) => {
    chatRead({ kind: "project", clientId: cid, projectId: pid });
    patchAnyProject(cid, pid, (p) => ({ chatReads: { ...(p.chatReads || {}), [meName]: Date.now() } }));
  };
  /* ---- owner ↔ client private line (only the owner ever sees these) ---- */
  const patchClientChat = (cid, fn) => setClients((cs) => cs.map((c) => (c.id !== cid ? c : { ...c, ownerChat: { msgs: [], reads: {}, ...(c.ownerChat || {}), ...fn(c.ownerChat || { msgs: [], reads: {} }) } })));
  const sendClientMsg = (cid, text, replyTo = null) => {
    const now = Date.now();
    const msg = { id: newMsgId("km"), ts: now, author: meName, text, replyTo };
    chatSend({ kind: "owner", clientId: cid }, msg);
    patchClientChat(cid, (ch) => ({
      msgs: capMsgs([...(ch.msgs || []), msg]),
      reads: { ...(ch.reads || {}), [meName]: now },
    }));
  };
  const reactClientMsg = (cid, msgId, emoji) => {
    chatReact({ kind: "owner", clientId: cid }, msgId, emoji);
    patchClientChat(cid, (ch) => ({ msgs: (ch.msgs || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, meName), rts: Date.now() } : m)) }));
  };
  const markClientRead = (cid) => {
    chatRead({ kind: "owner", clientId: cid });
    patchClientChat(cid, (ch) => ({ reads: { ...(ch.reads || {}), [meName]: Date.now() } }));
  };
  const clientChats = isOwnerUser ? clients.map((c) => ({ clientId: c.id, name: c.name, contact: c.contact, chat: c.ownerChat || { msgs: [], reads: {} } })) : null;
  const clientUnreadTotal = (clientChats || []).reduce((n, cc) => n + (cc.chat.msgs || []).filter((m) => m.author !== meName && m.ts > ((cc.chat.reads || {})[meName] || 0)).length, 0);
  /* ---- 3-way client chats: assigned member + owner + client -------------
     Assignments live in Client settings → Client chat. Each one is its own
     thread on the client record (client.memberChats[memberId]), visible to
     the owner, THAT member, and the client's portal. The member never sees
     the client's identity (label "Client"); the client sees the member's
     designation only — masking is applied where each side renders. */
  const trioChats = [];
  clients.forEach((c) => (c.chatMembers || []).forEach((mid) => {
    const m = (company.team || []).find((x) => x.id === mid);
    if (!m || m.isOwner) return;
    if (!(isOwnerUser || currentUser?.id === mid)) return;
    const clientLabel = isOwnerUser ? (c.contact || c.name) : "Client";
    trioChats.push({
      clientId: c.id, memberId: mid, memberName: m.name, memberAvatar: m.avatar, clientLabel,
      name: `${clientLabel} · ${m.name.split(" ")[0]}`,
      sub: isOwnerUser ? `${c.name} — 3-way with ${m.name}` : "3-way client chat — you, the owner and the client",
      chat: (c.memberChats || {})[mid] || { msgs: [], reads: {} },
    });
  }));
  const patchTrio = (cid, mid, fn) => setClients((cs) => cs.map((c) => c.id !== cid ? c : {
    ...c, memberChats: { ...(c.memberChats || {}), [mid]: { msgs: [], reads: {}, ...((c.memberChats || {})[mid] || {}), ...fn((c.memberChats || {})[mid] || { msgs: [], reads: {} }) } },
  }));
  const sendTrioMsg = (cid, mid, text, replyTo = null) => {
    const now = Date.now();
    const msg = { id: newMsgId("tm"), ts: now, author: meName, text, replyTo };
    chatSend({ kind: "trio", clientId: cid, memberId: mid }, msg);
    patchTrio(cid, mid, (ch) => ({ msgs: capMsgs([...(ch.msgs || []), msg]), reads: { ...(ch.reads || {}), [meName]: now } }));
  };
  const reactTrioMsg = (cid, mid, msgId, emoji) => {
    chatReact({ kind: "trio", clientId: cid, memberId: mid }, msgId, emoji);
    patchTrio(cid, mid, (ch) => ({ msgs: (ch.msgs || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, meName), rts: Date.now() } : m)) }));
  };
  const markTrioRead = (cid, mid) => {
    chatRead({ kind: "trio", clientId: cid, memberId: mid });
    patchTrio(cid, mid, (ch) => ({ reads: { ...(ch.reads || {}), [meName]: Date.now() } }));
  };
  const trioUnreadTotal = trioChats.reduce((n, t) => n + (t.chat.msgs || []).filter((m) => m.author !== meName && m.ts > ((t.chat.reads || {})[meName] || 0)).length, 0);
  /* channel membership for the CLIENT — toggled from the channel's member list */
  const setClientInChannel = (cid, pid, v) => {
    patchAnyProject(cid, pid, () => ({ clientInChannel: !!v }));
    logActivity(v ? "Added the client to a project channel" : "Removed the client from a project channel");
  };
  /* ---- group chats: ad-hoc rooms of selected teammates ---- */
  const patchGroup = (gid, fn) => setCompany((c) => ({ ...c, chatGroups: (c.chatGroups || []).map((g) => (g.id === gid ? { ...g, ...(typeof fn === "function" ? fn(g) : fn) } : g)) }));
  const createGroup = (name, members) => setCompany((c) => ({
    ...c,
    chatGroups: [...(c.chatGroups || []), { id: "grp" + Date.now(), name, members: [...new Set([meName, ...members])], createdBy: meName, createdAt: Date.now(), msgs: [], reads: { [meName]: Date.now() } }],
  }));
  const updateGroup = (gid, patch) => patchGroup(gid, (g) => ({ ...patch, ...(patch.members ? { members: [...new Set(patch.members)] } : {}), updatedAt: Date.now() }));
  const deleteGroup = (gid) => setCompany((c) => ({ ...c, chatGroups: (c.chatGroups || []).filter((g) => g.id !== gid) }));
  const sendGroupMsg = (gid, text, replyTo = null) => {
    const now = Date.now();
    const msg = { id: newMsgId("gm"), ts: now, author: meName, text, replyTo };
    chatSend({ kind: "group", groupId: gid }, msg);
    patchGroup(gid, (g) => ({
      msgs: capMsgs([...(g.msgs || []), msg]),
      reads: { ...(g.reads || {}), [meName]: now },
    }));
  };
  const reactGroupMsg = (gid, msgId, emoji) => {
    chatReact({ kind: "group", groupId: gid }, msgId, emoji);
    patchGroup(gid, (g) => ({ msgs: (g.msgs || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, meName), rts: Date.now() } : m)) }));
  };
  const markGroupRead = (gid) => {
    chatRead({ kind: "group", groupId: gid });
    patchGroup(gid, (g) => ({ reads: { ...(g.reads || {}), [meName]: Date.now() } }));
  };
  const groupUnreadTotal = (company.chatGroups || []).filter((g) => g.members.includes(meName))
    .reduce((n, g) => n + (g.msgs || []).filter((m) => m.author !== meName && m.ts > ((g.reads || {})[meName] || 0)).length, 0);
  const chatTotalUnread = dmUnreadTotal + channelUnreadTotal + groupUnreadTotal + clientUnreadTotal + trioUnreadTotal;
  /* ---- live inbound: poll the chat lane and fold new messages in --------
     Applies to team sessions here; the client portal runs its own (same
     hook) further down. New messages for me raise a desktop notification
     when the tab is not being looked at, and the title carries the count. */
  const chatMe = teamSession ? meName : (clients.find((c) => c.id === session?.clientId)?.contact || "");
  useChatSync({
    enabled: hydrated && !!(teamSession || session) && (stateSync === "loaded" || stateSync === "empty"),
    onBatch: (threads) => {
      const r = applyChatBatch(threads, { company: companyRef.current, clients: clientsRef.current, me: chatMe });
      if (r.company !== companyRef.current || r.clients !== clientsRef.current) {
        markChatLocal();
        if (r.company !== companyRef.current) setCompany(r.company);
        if (r.clients !== clientsRef.current) setClients(r.clients);
      }
      notifyNewMessages(r.fresh, company.name || "SERP Squad");
    },
  });
  useEffect(() => { if (teamSession || session) ensureNotifyPermission(); }, [teamSession, session]);
  useTitleBadge(teamSession ? chatTotalUnread : 0);
  /* profile edits; a rename follows the name across tasks, comments, chat and DMs
     (names are the identity key everywhere in this prototype) */
  const updateMember = (patch) => {
    const oldN = currentUser?.name, newN = patch.name;
    setCompany((c) => {
      let next = { ...c, team: (c.team || []).map((m) => (m.id === currentUser?.id ? { ...m, ...patch } : m)) };
      if (newN && oldN && newN !== oldN) {
        const reKey = (k) => k.split("|").map((x) => (x === oldN ? newN : x)).sort().join("|");
        next.dms = Object.fromEntries(Object.entries(c.dms || {}).map(([k, msgs]) => [reKey(k), msgs.map((m) => (m.author === oldN ? { ...m, author: newN } : m))]));
        next.dmReads = Object.fromEntries(Object.entries(c.dmReads || {}).map(([k, reads]) => [reKey(k),
          Object.fromEntries(Object.entries(reads).map(([u, ts]) => [u === oldN ? newN : u, ts]))]));
      }
      return next;
    });
    if (newN && oldN && newN !== oldN) {
      const ren = (n) => (n === oldN ? newN : n);
      setClients((cs) => cs.map((c) => ({ ...c, projects: c.projects.map((p) => ({
        ...p,
        records: (p.records || []).map((r) => ({
          ...r,
          assignees: (r.assignees || []).map(ren),
          comments: (r.comments || []).map((x) => ({ ...x, author: ren(x.author) })),
          activity: (r.activity || []).map((x) => ({ ...x, author: ren(x.author) })),
          checklists: (r.checklists || []).map((cl) => ({ ...cl, tasks: cl.tasks.map((t) => ({ ...t, assignees: (t.assignees || []).map(ren) })) })),
        })),
        chatMsgs: (p.chatMsgs || []).map((m) => ({ ...m, author: ren(m.author) })),
        chatReads: Object.fromEntries(Object.entries(p.chatReads || {}).map(([u, ts]) => [ren(u), ts])),
      })) })));
    }
  };
  const openAssignedTask = (cid, pid, recordId) => {
    selectProject(cid, pid);
    setSection("management");
    setAccountView(null);
    setPmJump({ recordId, k: Date.now() });
  };

  /* customizable sidebar background: text/borders/hover adapt to its luminance */
  const sbBg = company.sidebarColor || null;
  const sbDark = useMemo(() => {
    if (!sbBg) return false;
    const h = sbBg.replace("#", "");
    const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.55;
  }, [sbBg]);
  const sbText = company.sidebarText || null;
  const hexA = (hex, a) => {
    const v = hex.replace("#", ""); const h = v.length === 3 ? v.split("").map((c) => c + c).join("") : v;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return `rgba(${r},${g},${b},${a})`;
  };
  const sbAuto = sbDark
    ? { fg: "#F9FAFB", soft: "rgba(255,255,255,.8)", muted: "rgba(255,255,255,.55)", border: "rgba(255,255,255,.14)", hover: "rgba(255,255,255,.09)" }
    : { fg: "#1F2937", soft: "#4B5563", muted: "#9CA3AF", border: "#F3F4F6", hover: "#F9FAFB" };
  /* custom text color: primary text takes it verbatim; secondary/muted/borders derive as alpha steps */
  const sbVars = sbText
    ? { ...sbAuto, fg: sbText, soft: hexA(sbText, 0.82), muted: hexA(sbText, 0.58), border: hexA(sbText, 0.16) }
    : sbAuto;
  const sbCss = (sbBg || sbText) ? `
    aside.ll-sb { ${sbBg ? `background: ${sbBg} !important;` : ""} border-color: ${sbVars.border} !important; color: ${sbVars.fg}; }
    .ll-sb .text-gray-800, .ll-sb .text-gray-700, .ll-sb .text-gray-600 { color: ${sbVars.fg} !important; }
    .ll-sb .text-gray-500, .ll-sb .text-gray-400, .ll-sb .text-gray-300 { color: ${sbVars.muted} !important; }
    .ll-sb [class*="hover:text-gray"]:hover { color: ${sbVars.fg} !important; }
    .ll-sb [class*="hover:bg-gray"]:hover { background: ${sbVars.hover} !important; }
    .ll-sb .bg-gray-50 { background: ${sbVars.hover} !important; }
    .ll-sb .border-gray-100, .ll-sb .border-gray-200, .ll-sb .border-gray-300 { border-color: ${sbVars.border} !important; }
    .ll-sb [class*="hover:border-gray"]:hover { border-color: ${sbVars.muted} !important; }
  ` : "";
  const sbCustom = !!(sbBg || sbText); // inline sidebar colors switch with the custom theme

  /* white-label brand resolution: client view + reports show the
     client's brand when white label is on; otherwise SERP Squad */
  const wl = activeClient?.whiteLabel;
  const brand = clientView && wl?.enabled
    /* the white-label name is what the CLIENT is shown, so it may be the
       client's own company — non-admins fall back to the project instead */
    ? { name: wl.name || (isAdmin ? (activeClient.companyName || activeClient.name) : project?.name) || activeClient.name, logo: wl.logo, website: wl.website, accent }
    : { name: company.name, logo: company.logo, website: "", accent: company.accent };

  const updateCompany = (patch) => setCompany((c) => ({ ...c, ...patch }));
  const updateClient = (cid, patch) => setClients((cs) => cs.map((c) => (c.id === cid ? { ...c, ...patch } : c)));
  // patch may be an object OR a function of the CURRENT project — use the functional
  // form from async callbacks (timeouts) so they never write a stale snapshot back
  const updateProject = (patch) =>
    setClients((cs) => cs.map((c) => c.id !== activeClientId ? c : {
      ...c, projects: c.projects.map((p) => (p.id === activeProjectId ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
    }));
  /* ---- automated Optimization Studio → PM work log ----
     team members assigned to a project (incl. the owner) become the monthly
     record's assignees; the acting member lands on each logged task */
  const teamNamesFor = (projectId) =>
    (company.team || [])
      .filter((m) => m.isOwner || m.projects === "all" || (Array.isArray(m.projects) && m.projects.includes(projectId)))
      .map((m) => m.name);
  const logWork = (section, key, opts = {}) =>
    updateProject((p) => applyOptWork(p, {
      section, key, ...opts,
      member: currentUser?.name || "You (Owner)",
      teamNames: teamNamesFor(p.id),
    }) || {});
  /* Every project gets the current month's work record: on the 1st, and on any
     load that finds it missing.

     This used to key off the month alone, so it ran ONCE on mount — before the
     workspace had arrived from the server. At that moment `clients` is still
     the seed, so there was nothing real to add the record to, and the server
     state that landed a moment later replaced it wholesale. The month never
     changed afterwards, so the effect never ran again and the new month's
     record simply never appeared. Waiting for the loaded workspace fixes that,
     and backfills any month that was missed. */
  useEffect(() => {
    if (!hydrated || (stateSync !== "loaded" && stateSync !== "empty")) return;
    setClients((cs) => {
      let changed = false;
      const next = cs.map((c) => ({
        ...c,
        projects: c.projects.map((p) => {
          const patch = ensureMonthlyWorkRecord(p, teamNamesFor(p.id));
          if (!patch) return p;
          changed = true;
          return { ...p, ...patch };
        }),
      }));
      return changed ? next : cs;
    });
  }, [monthKey, hydrated, stateSync]); // eslint-disable-line react-hooks/exhaustive-deps

  const addTracking = (entries) => { updateProject({ tracking: [...project.tracking, ...entries] }); logActivity(`Added ${entries.length} keyword${entries.length > 1 ? "s" : ""}`, project?.name); };
  const deleteTracking = (id) => { updateProject((p) => ({ tracking: p.tracking.filter((t) => t.id !== id) })); logActivity("Removed a tracked keyword", project?.name); };
  const deleteTrackingMany = (ids) => {
    const set = new Set(ids);
    updateProject((p) => ({ tracking: p.tracking.filter((t) => !set.has(t.id)) }));
    logActivity(`Removed ${ids.length} tracked keyword${ids.length > 1 ? "s" : ""}`, project?.name);
  };
  /* cache fetched search volumes on their tracking entries (sv: {v, monthly, t}) */
  /* pausing a keyword keeps it and all its history — it just stops being
     picked up by scans that run over the whole list */
  const setTrackingPaused = (ids, paused) => {
    const set = new Set(ids);
    updateProject((p) => ({ tracking: p.tracking.map((t) => (set.has(t.id) ? { ...t, paused: !!paused } : t)) }));
    logActivity(paused ? `Paused tracking for ${ids.length} keyword${ids.length === 1 ? "" : "s"}`
                       : `Resumed tracking for ${ids.length} keyword${ids.length === 1 ? "" : "s"}`, project?.name);
  };
  const applyVolumes = (updates) =>
    updateProject((p) => ({ tracking: p.tracking.map((t) => {
      const u = updates.find((x) => x.id === t.id);
      return u ? { ...t, sv: u.sv } : t;
    }) }));
  /* per-widget client-visibility toggle (the eye on each dashboard widget) */
  const setWidgetFlag = (group, key, val) =>
    updateProject((p) => ({ widgets: { ...p.widgets, [group]: { ...(p.widgets?.[group] || {}), [key]: val } } }));
  const applyRerun = (updates) => {
    const ts = Date.now();
    /* functional update: scans finish long after the click, and keywords may
       have been added meanwhile — never map a stale tracking array */
    updateProject((p) => ({ tracking: p.tracking.map((t) => {
      const u = updates.find((x) => x.id === t.id);
      if (!u) return t;
      /* server-side runs stamp each result with the time it landed and write
         it into the workspace themselves — the same stamp here means the two
         copies union-merge into ONE scan entry, and a result that already
         arrived through a reload is simply skipped */
      const at = +u.at || ts;
      if (u.at && (t.scans || []).some((sc) => sc.t === at)) return t;
      return {
        ...t,
        extraPositions: [...(t.extraPositions || []), u.newPos],
        /* dated scan log — powers the Ranking history tab (mp = map-pack pos) */
        scans: [...(t.scans || []), { t: at, p: u.newPos, u: u.url || null, ...(u.mapPos !== undefined ? { mp: u.mapPos } : {}), ...(u.aiPos !== undefined ? { ai: u.aiPos } : {}) }],
        lastScanAt: at,
        rankUrl: u.url || t.rankUrl || null,
        /* latest local map-pack position — undefined on demo fallbacks keeps the old value */
        ...(u.mapPos !== undefined ? { mapPos: u.mapPos, packShown: !!u.packShown } : {}),
        /* latest AI Overview citation position — same one-scan data, same rule */
        ...(u.aiPos !== undefined ? { aiPos: u.aiPos, aiShown: !!u.aiShown, aiRefs: u.aiRefs ?? 0 } : {}),
      };
    }) }));
    logActivity(`Re-checked ${updates.length} keyword${updates.length > 1 ? "s" : ""}`, project?.name);
  };
  const toggleExpand = (cid) => setExpanded((s) => { const n = new Set(s); n.has(cid) ? n.delete(cid) : n.add(cid); return n; });
  const selectProject = (cid, pid) => {
    setActiveClientId(cid); setActiveProjectId(pid); setView("overview"); setSection("performance"); setAccountView(null);
    const cl = clients.find((c) => c.id === cid); const pr = cl?.projects.find((p) => p.id === pid);
    if (pr) logActivity("Viewed project", `${pr.name} (${cl.name})`);
  };

  /* public shared report link (#share=<id>) — read-only, no session needed */
  if (shareView) return <Lazy><SharedReportView shareId={shareView} /></Lazy>;

  /* public pages — always reachable, signed in or not (Google's OAuth
     verification reviewers open these URLs directly) */
  if (window.location.pathname === "/privacy") return <Lazy><PrivacyPage /></Lazy>;
  if (window.location.pathname === "/terms") return <Lazy><TermsPage /></Lazy>;
  if (screen === "home") return <Lazy><MarketingHome /></Lazy>;

  /* client portal session takes over the whole screen */
  if (session) {
    const sc = clients.find((c) => c.id === session.clientId);
    if (sc) return <Lazy><ClientPortal client={sc} company={company} affiliate={affiliateSummary(sc, clients)} dark={dark} setDark={setDark} saveWarn={clientSaveWarn} appOutdated={appOutdated}
      onUpdateClient={(patch) => setClients((cs) => cs.map((c) => (c.id !== sc.id ? c : { ...c, ...(typeof patch === "function" ? patch(c) : patch) })))}
      onUpdateProject={(pid, patch) => setClients((cs) => cs.map((c) => c.id !== sc.id ? c : { ...c, projects: c.projects.map((p) => (p.id === pid ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)) }))}
      onLogout={signOut} /></Lazy>;
  }
  /* the sidebar only offers these to admins, but the URL router will happily
     set the screen from /company or /tools — so the GATE lives here, where it
     can't be walked around by typing an address */
  if (screen === "company" && isAdmin) {
    /* keep projects in step with the team: unassigning someone (or removing
       them from the team) strips their grants, assignments and chat
       memberships, so they leave Project management at the same moment */
    const pruneMember = (member, projectIds = null) => {
      setClients((cs) => pruneMemberFromClients(cs, member, projectIds));
      if (projectIds == null) setCompany((c) => pruneMemberFromCompany(c, member));
      logActivity(projectIds == null ? "Removed a team member" : `Unassigned a team member from ${projectIds.length} project${projectIds.length === 1 ? "" : "s"}`, member?.name || "");
    };
    return <><DialogHost accent={accent} /><Lazy><CompanyPage company={company} onChange={updateCompany} clients={clients} onTeamPrune={pruneMember} onBack={() => setScreen("app")} dark={dark} setDark={setDark} /></Lazy></>;
  }
  if (screen === "tools" && isAdmin) {
    return <><DialogHost accent={accent} /><Lazy><ToolsPage company={company} onChange={updateCompany} accent={company.accent} aiConfig={aiConfig}
      placesKey={company.apis?.googlePlaces?.values?.apiKey} dfs={company.dfs}
      clients={visibleClients}
      onUpdateProjectById={(cid, pid, patch) => setClients((cs) => cs.map((c) => c.id !== cid ? c : {
        ...c, projects: c.projects.map((p) => (p.id === pid ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
      }))}
      onBack={() => setScreen("app")} dark={dark} setDark={setDark} /></Lazy></>;
  }
  if (screen === "login") {
    return <Lazy><LoginScreen company={company} dark={dark} onAuthed={onAuthed} /></Lazy>;
  }
  /* The workspace is fetched in one piece and is large, so there is a real gap
     between arriving on a page and having data. Rendering the normal shell in
     that gap showed an empty sidebar, no clients and a blank profile — which
     reads as "everything is gone" rather than "still loading". Say what is
     actually happening instead. */
  if (localStorage.getItem("ss_token") && (!hydrated || stateSync === "loading")) {
    return (
      <div className="ll-root flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F6F8]" style={{ "--accent": company.accent }}>
        <style>{FONT_CSS}</style>
        <BrandMark name={company.name} logo={company.logo} accent={company.accent} size="lg" />
        <div className="ll-display text-[15px] font-semibold text-gray-700">Loading your workspace…</div>
        <div className="text-[12px] text-gray-400">Clients, projects and tracked keywords are on their way.</div>
        <div className="mt-1 h-1 w-48 overflow-hidden rounded-full bg-gray-200">
          <div className="h-full w-1/3 rounded-full" style={{ background: company.accent, animation: "ssload 1.1s ease-in-out infinite" }} />
        </div>
        <style>{"@keyframes ssload{0%{transform:translateX(-110%)}100%{transform:translateX(320%)}}"}</style>
      </div>
    );
  }
  if (showReport && project) {
    const rwl = activeClient?.whiteLabel;
    const agencyBrand = { name: company.name, logo: company.logo, accent: company.accent };
    const wlBrand = rwl?.enabled
      ? { name: rwl.name || (isAdmin ? (activeClient.companyName || activeClient.name) : project?.name) || activeClient.name, logo: rwl.logo, accent: project.accent }
      : null;
    const clientInfo = { companyName: activeClient?.companyName || activeClient?.name, address: activeClient?.address };
    /* reports are PER PROJECT — each project gets its own report, so the
       builder only ever sees the selected project (with its live data, not a
       regenerated copy; real projects report zero-series + real integrations,
       never fabricated numbers) */
    /* REAL projects must pass data=null so the builder's own live hook runs.
       Handing it the all-zero skeleton instead looked harmless, but the hook is
       enabled by `!props.data` — a truthy skeleton switched the fetch off and
       the report rendered zeros for every GA4 metric. */
    const reportData = data || null;
    const clientProjects = [{ project, tracking, data: reportData }];
    const saveReport = (rep) => setCompany((c) => {
      const list = c.savedReports || [];
      const existing = showReport.savedId;
      const entry = { id: existing || "rep" + Date.now(), name: rep.name, projectId: project.id, clientId: activeClient.id, blocks: rep.blocks, accent: rep.accent, cmp: rep.cmp, range: rep.range, savedAt: Date.now() };
      return { ...c, savedReports: existing ? list.map((r) => (r.id === existing ? entry : r)) : [entry, ...list] };
    });
    const saveTemplate = (tpl) => setCompany((c) => ({ ...c, reportTemplates: [{ id: "tpl" + Date.now(), name: tpl.name, blocks: tpl.blocks, createdAt: Date.now() }, ...(c.reportTemplates || [])] }));
    return (
      <>
        <DialogHost accent={accent} />
        <Lazy><ReportBuilder key={"rb" + (reportAi?.run || 0) + (showReport.savedId || showReport.key || "new")} project={project} data={reportData} tracking={tracking} clientProjects={clientProjects} records={project.records || []} template={showReport.template || "performance"} initialBlocks={showReport.initialBlocks || null} initialTitle={showReport.initialTitle || null} initialRange={showReport.initialRange || null} agencyBrand={agencyBrand} wlBrand={wlBrand} clientInfo={clientInfo} defaultCmp={cmp} dark={dark} setDark={setDark} placesKey={company.apis?.googlePlaces?.values?.apiKey} aiSummary={reportAi?.summary || null} onSave={saveReport} onSaveTemplate={saveTemplate} onClose={() => { setShowReport(null); setReportAi(null); }} /></Lazy>
        {agentEnabled && (
          <React.Suspense fallback={null}>
            {!agentOpen && <AgentLauncher accent={accent} onClick={() => setAgentOpen(true)} />}
            {agentOpen && <AgentPanel ctx={agentCtx} accent={accent} aiProvider={aiProviders[0] || null} onAction={runAgentAction} onClose={() => setAgentOpen(false)} />}
          </React.Suspense>
        )}
      </>
    );
  }

  const visibleNav = NAV.filter((n) => {
    /* the ads-performance view rides on the Ads & Paid Marketing grant */
    if (n.key === "adsperf") return (!access || !!access.adsperf) && (project?.ads?.campaigns || []).length > 0;
    /* no "View dashboards" permission → none of the Performance Studio data
       views, Overview included (it IS the project dashboard) */
    if (!canViewData) return false;
    /* Overview summarizes the other performance views, so it needs at least
       one of them granted — otherwise a member with no performance section at
       all still landed on a full dashboard */
    if (n.key === "overview") return !access || ["gbp", "web", "ranks", "gscranks", "geogrid"].some((k) => access[k]);
    /* live Google view has its own connect gate; ride on the website-data grant */
    if (!hasAccess(n.key)) return false;
    /* Business Profiles + both rank trackers are always available — the rank
       trackers are third-party (DataForSEO) and need no Google connection, and
       Business Profiles shows its own connect/empty state until GBP is linked. */
    return true;
  });
  const visibleSections = [
    ["performance", "Performance Studio", BarChart3],
    ["adsmgr", "Ads & Paid Marketing", Megaphone],
    ["management", "Project Management", ListTodo],
    ["optimization", "Optimization Studio", Zap],
    ...(canReports ? [["reports", "Report builder", FileTextIcon]] : []),
  ].filter(([key]) => {
    /* Performance Studio is exactly its views: with none of them visible there
       is no section to show (this used to fall through to "always show the
       Overview", which handed every member a dashboard) */
    if (key === "performance") return visibleNav.length > 0;
    if (!access) return true;
    if (key === "adsmgr") return !!access.ads;
    if (key === "management") return !!(access.records || access.wiki || access.chat);
    if (key === "optimization") return ["ogbp", "obing", "oapple", "brandvoice", "webConnection", "webPages", "webPosts", "webMapping", "webBlogs", "webMedia", "olistings", "social", "oindex"].some((k) => access[k]);
    return true;
  });
  /* never render a section/view the current user has no grant for on this
     project — and fall back to a section they CAN see, not to Performance */
  const activeSection = visibleSections.some(([k]) => k === section) ? section : (visibleSections[0]?.[0] || "none");
  const activeView = visibleNav.some((n) => n.key === view) ? view : (visibleNav[0]?.key || "overview");

  return (
    <div className={`ll-root ${dark ? "ll-dark" : ""} flex min-h-screen items-stretch bg-[#F5F6F8]`} style={{ "--accent": accent }}>
      <style>{FONT_CSS}</style>
      {/* confirmations and prompts render here, inside the app, instead of as
          the browser's own "app.serpsquad.com says" box */}
      <DialogHost accent={accent} />
      {sbCss && <style>{sbCss}</style>}

      {/* Sidebar */}
      {!clientView && !sbHidden && (
        <aside className="ll-sb no-print sticky top-0 z-30 hidden h-screen w-64 shrink-0 flex-col self-start border-r border-gray-200 bg-white md:flex">
          <div className="flex items-center justify-between px-4 py-5">
            <div className="flex min-w-0 items-center gap-2">
              <BrandMark name={company.name} logo={company.logo} accent={company.accent} />
              <span className="ll-display truncate text-[16px] font-bold tracking-tight">{company.name}</span>
            </div>
            <div className="flex shrink-0 items-center">
              {isAdmin && (
                <button onClick={() => { setScreen("company"); logActivity("Opened company settings"); }} title="Company settings"
                  className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                  <Settings size={16} />
                </button>
              )}
              <button onClick={() => toggleSb(true)} title="Hide sidebar"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                <PanelLeftClose size={16} />
              </button>
            </div>
          </div>
          {/* section headers collapse like "Archived projects" — the choice is remembered per device */}
          {/* personal dashboard: the signed-in person's own screens */}
          <button onClick={() => toggleSection("personal")} className="mx-2.5 mb-1 flex items-center gap-1.5 rounded-xl px-1.5 py-1 text-left hover:bg-gray-50" title={sbSections.personal !== false ? "Collapse" : "Expand"}>
            {sbSections.personal !== false ? <ChevronDown size={13} className="shrink-0 text-gray-400" /> : <ChevronRight size={13} className="shrink-0 text-gray-400" />}
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Personal Dashboard</span>
          </button>
          {sbSections.personal !== false && (<>
          <div className="space-y-0.5 px-2.5 pb-3">
            {[
              ["assignments", "Assignments", ClipboardList, lateAssigned > 0 ? { n: lateAssigned, bg: "#FEE2E2", fg: "#991B1B" } : null],
              ["tasks", "Personal tasks", ListChecks, latePersonal > 0 ? { n: latePersonal, bg: "#FEE2E2", fg: "#991B1B" } : null],
              ["chat", "Chat", MessageSquare, chatTotalUnread > 0 ? { n: chatTotalUnread, bg: "#DBEAFE", fg: "#1D4ED8" } : null],
              ...(isAdmin ? [["team", "Team", Users, null]] : []),
              ["meetings", "Meetings & Notes", Calendar, null],
            ].map(([key, label, Icon, badge]) => {
              const active = accountView === key;
              return (
                <button key={key}
                  onClick={() => setAccountView((v) => (v === key ? null : key))}
                  className={"flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium" + (active || sbCustom ? "" : " text-gray-600")}
                  style={active ? { background: accent + (sbDark ? "40" : "12"), color: sbDark ? "#fff" : (sbText || accent) } : (sbCustom ? { color: sbVars.soft } : {})}>
                  <Icon size={14} className={active ? "" : "text-gray-400"} /> {label}
                  {badge && <span className="ll-mono ml-auto rounded-full px-1.5 py-0.5 text-[9.5px] font-bold" style={{ background: badge.bg, color: badge.fg }}>{badge.n}</span>}
                </button>
              );
            })}
            {isAdmin && (
              <button onClick={() => { setScreen("tools"); logActivity("Opened the Tools dashboard"); }}
                title="Research & Audit tools + Growth & Prospects"
                className={"flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium" + (sbCustom ? "" : " text-gray-600")}
                style={sbCustom ? { color: sbVars.soft } : {}}>
                <Wrench size={14} className="text-gray-400" /> Tools
              </button>
            )}
          </div>
          </>)}
          {/* company dashboard: the agency's money screens (admins) */}
          {isAdmin && (<>
          <div className="mx-4 mb-2 border-t border-gray-100" />
          <button onClick={() => toggleSection("company")} className="mx-2.5 mb-1 flex items-center gap-1.5 rounded-xl px-1.5 py-1 text-left hover:bg-gray-50" title={sbSections.company !== false ? "Collapse" : "Expand"}>
            {sbSections.company !== false ? <ChevronDown size={13} className="shrink-0 text-gray-400" /> : <ChevronRight size={13} className="shrink-0 text-gray-400" />}
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Company Dashboard</span>
          </button>
          </>)}
          {isAdmin && sbSections.company !== false && (<>
          <div className="space-y-0.5 px-2.5 pb-3">
            {[["affiliates", "Affiliate partners", HandCoins], ["leadgen", "Lead gen clients", Receipt]].map(([key, label, Icon]) => {
              const active = accountView === key;
              return (
                <button key={key} onClick={() => setAccountView((v) => (v === key ? null : key))}
                  className={"flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium" + (active || sbCustom ? "" : " text-gray-600")}
                  style={active ? { background: accent + (sbDark ? "40" : "12"), color: sbDark ? "#fff" : (sbText || accent) } : (sbCustom ? { color: sbVars.soft } : {})}>
                  <Icon size={14} className={active ? "" : "text-gray-400"} /> {label}
                </button>
              );
            })}
          </div>
          </>)}
          <div className="mx-4 mb-2 border-t border-gray-100" />
          <button onClick={() => toggleSection("projects")} className="mx-2.5 mb-1 flex items-center gap-1.5 rounded-xl px-1.5 py-1 text-left hover:bg-gray-50" title={sbSections.projects !== false ? "Collapse" : "Expand"}>
            {sbSections.projects !== false ? <ChevronDown size={13} className="shrink-0 text-gray-400" /> : <ChevronRight size={13} className="shrink-0 text-gray-400" />}
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">{isAdmin ? "Client projects" : "Projects"}</span>
            <span className="ll-mono ml-auto rounded-full bg-gray-100 px-1.5 py-0.5 text-[9.5px] font-bold text-gray-400">{visibleClients.reduce((n, c) => n + c.projects.length, 0)}</span>
          </button>
          {sbSections.projects !== false ? (<>
          <div className="flex-1 overflow-y-auto px-2.5">
            {/* non-admins get a FLAT project list: no client rows, no client
                names, no client settings — they work on projects, and who the
                client is stays with the owner and admins */}
            {!isAdmin && visibleClients.flatMap((c) => c.projects.map((p) => (
              <div key={p.id} className="group mb-0.5 flex items-center gap-0.5 rounded-lg hover:bg-gray-50"
                style={p.id === project?.id ? { background: p.accent + (sbDark ? "40" : "12") } : {}}>
                <button onClick={() => selectProject(c.id, p.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left">
                  <ProjectMark project={p} />
                  <span className={"block min-w-0 truncate text-[12.5px] font-medium" + (p.id === project?.id || sbCustom ? "" : " text-gray-700")}
                    style={p.id === project?.id ? { color: sbDark ? "#fff" : (sbText || p.accent) } : (sbCustom ? { color: sbVars.soft } : {})}>{p.name}</span>
                </button>
              </div>
            )))}
            {!isAdmin && visibleClients.length === 0 && (
              <div className="px-2 py-1.5 text-[11.5px] text-gray-300">No projects assigned to you yet.</div>
            )}
            {isAdmin && visibleClients.map((c) => {
              const open = expanded.has(c.id);
              return (
                <div key={c.id} className="mb-0.5">
                  <div className="group flex items-center gap-1 rounded-xl px-1.5 py-1.5 hover:bg-gray-50">
                    <button onClick={() => toggleExpand(c.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                      {open ? <ChevronDown size={13} className="shrink-0 text-gray-400" /> : <ChevronRight size={13} className="shrink-0 text-gray-400" />}
                      {open ? <FolderOpen size={15} className="shrink-0 text-amber-500" /> : <Folder size={15} className="shrink-0 text-amber-500" />}
                      <span className="truncate text-[13px] font-semibold text-gray-800">{c.name}</span>
                      {c.whiteLabel?.enabled && <span className="ml-1 shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-violet-600">WL</span>}
                    </button>
                    {canClients && (
                      <button onClick={() => setModal({ type: "clientSettings", clientId: c.id })} title="Client settings"
                        className="rounded-md p-1 text-gray-300 opacity-0 hover:bg-gray-100 hover:text-gray-600 group-hover:opacity-100">
                        <Settings size={13} />
                      </button>
                    )}
                  </div>
                  {open && (
                    <div className="ml-5 border-l border-gray-100 pl-2">
                      {c.projects.length === 0 && <div className="px-2 py-1.5 text-[11.5px] text-gray-300">No projects yet</div>}
                      {c.projects.map((p) => (
                        <div key={p.id} className="group flex items-center gap-0.5 rounded-lg hover:bg-gray-50"
                          style={p.id === project?.id ? { background: p.accent + (sbDark ? "40" : "12") } : {}}>
                          <button onClick={() => selectProject(c.id, p.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left">
                            <ProjectMark project={p} />
                            <span className={"block min-w-0 truncate text-[12.5px] font-medium" + (p.id === project?.id || sbCustom ? "" : " text-gray-700")}
                              style={p.id === project?.id ? { color: sbDark ? "#fff" : (sbText || p.accent) } : (sbCustom ? { color: sbVars.soft } : {})}>{p.name}</span>
                          </button>
                          {canClients && (
                            <button onClick={() => setModal({ type: "projectSettings", clientId: c.id, projectId: p.id })} title="Project settings"
                              className="mr-1 rounded-md p-1 text-gray-300 opacity-0 hover:bg-gray-100 hover:text-gray-600 group-hover:opacity-100">
                              <Settings size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* ---- Archived projects: parked work, reactivate any time ---- */}
            {canClients && (
              <div className="mt-2 border-t border-gray-100 pt-2">
                <button onClick={() => setArchOpen((v) => !v)} className="flex w-full items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-left hover:bg-gray-50">
                  {archOpen ? <ChevronDown size={13} className="shrink-0 text-gray-400" /> : <ChevronRight size={13} className="shrink-0 text-gray-400" />}
                  <span className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">Archived projects</span>
                  <span className="ll-mono ml-auto rounded-full bg-gray-100 px-1.5 py-0.5 text-[9.5px] font-bold text-gray-400">{archivedProjects.length}</span>
                </button>
                {archOpen && (
                  <div className="ml-4 border-l border-gray-100 pl-2">
                    {archivedProjects.length === 0 && <div className="px-2 py-1.5 text-[11px] text-gray-300">Nothing archived — use "Move to archive" in a project's settings.</div>}
                    {archivedProjects.map(({ client: c, project: p }) => (
                      <div key={p.id} className="group flex items-center gap-0.5 rounded-lg hover:bg-gray-50">
                        <span className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 opacity-60">
                          <ProjectMark project={p} />
                          <span className="min-w-0">
                            <span className="block truncate text-[12px] font-medium text-gray-500">{p.name}</span>
                            <span className="block truncate text-[9.5px] text-gray-400">{c.name}</span>
                          </span>
                        </span>
                        <button onClick={() => setModal({ type: "projectSettings", clientId: c.id, projectId: p.id })} title="Archived project settings — activate or delete"
                          className="mr-1 rounded-md p-1 text-gray-300 opacity-0 hover:bg-gray-100 hover:text-gray-600 group-hover:opacity-100">
                          <Settings size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>
          </>) : <div className="flex-1" />}
          {canClients && (
            <div className="grid grid-cols-2 gap-2 p-3">
              <button onClick={() => setModal({ type: "addClient" })}
                className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 py-2 text-[12px] font-medium text-gray-500 hover:border-gray-400 hover:text-gray-700">
                <Plus size={13} /> Add client
              </button>
              <button onClick={() => setModal({ type: "addProject" })}
                className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 py-2 text-[12px] font-medium text-gray-500 hover:border-gray-400 hover:text-gray-700">
                <Plus size={13} /> Add project
              </button>
            </div>
          )}
          {teamSession && (
            <div className="flex items-center justify-between gap-2 border-t border-gray-100 p-3">
              <div className="min-w-0">
                <div className="truncate text-[12px] font-semibold text-gray-700">{currentUser?.name}</div>
                <div className="text-[10.5px] text-gray-400">{currentUser?.role} · {visibleClients.reduce((n, c) => n + c.projects.length, 0)} project(s)</div>
              </div>
              <button onClick={signOut} title="Sign out"
                className="shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-400 hover:border-gray-300 hover:text-gray-600">
                <LogOut size={13} />
              </button>
            </div>
          )}
        </aside>
      )}
      {/* the way back in when the sidebar is tucked away */}
      {!clientView && sbHidden && (
        <button onClick={() => toggleSb(false)} title="Show sidebar"
          className="no-print fixed bottom-4 left-4 z-40 hidden rounded-full border border-gray-200 bg-white p-2.5 text-gray-500 shadow-lg hover:text-gray-700 md:block">
          <PanelLeftOpen size={17} />
        </button>
      )}

      {/* Main */}
      <main className="print-full min-w-0 flex-1">
        {accountView && !clientView ? (
          <>
            <div className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-gray-200 bg-white/90 px-5 py-2.5 backdrop-blur">
              <div className="ll-display text-[14px] font-semibold text-gray-700">
                {{ settings: "Account settings", assignments: "My assignments", tasks: "Personal tasks", chat: "Chat", team: "Team", meetings: "Meetings & notes", affiliates: "Affiliate partners", leadgen: "Lead gen clients" }[accountView]}
              </div>
              <div className="flex items-center gap-2">
                <DarkToggle dark={dark} setDark={setDark} />
                <button onClick={() => setAccountView("settings")} title="Account settings" className="rounded-full ring-2 ring-transparent hover:ring-gray-300">
                  <Ava name={meName} img={currentUser?.avatar} size={32} />
                </button>
              </div>
            </div>
            <Lazy>
              {accountView === "settings" && (
                <AccountSettingsView member={currentUser} clients={visibleClients} onUpdateMember={updateMember} accent={accent} dark={dark} setDark={setDark} />
              )}
              {accountView === "assignments" && (
                <AssignmentsView clients={visibleClients} userName={meName} accent={accent} onOpenTask={openAssignedTask} showClient={isAdmin} />
              )}
              {accountView === "affiliates" && isAdmin && (
                <AffiliatePartnersView company={company} clients={clients} accent={accent}
                  updateClient={(id, patch) => setClients((cs) => cs.map((c) => (c.id === id ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c)))} />
              )}
              {accountView === "leadgen" && isAdmin && (
                <LeadGenClientsView company={company} clients={clients} accent={accent}
                  updateProject={(cid, pid, patch) => setClients((cs) => cs.map((c) => (c.id !== cid ? c : {
                    ...c, projects: c.projects.map((p) => (p.id === pid ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
                  })))} />
              )}
              {accountView === "tasks" && (
                <PersonalTasksView tasks={personalTasks} accent={accent} userName={meName}
                  onChange={(list) => setCompany((c) => ({ ...c, personalTasks: { ...(c.personalTasks || {}), [meId]: list } }))} />
              )}
              {accountView === "meetings" && (
                <MeetingsOverview clients={visibleClients} company={company} accent={accent}
                  user={{ id: currentUser?.id || "owner", name: meName }}
                  people={(company.team || []).map((m) => ({ name: m.name, type: "team" }))}
                  onChangeCompany={updateCompany}
                  onUpdateAnyProject={(clientId, projectId, patch) =>
                    setClients((cs) => cs.map((c) => (c.id !== clientId ? c : {
                      ...c, projects: c.projects.map((p) => (p.id === projectId ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
                    })))} />
              )}
              {accountView === "chat" && (
                <ChatHome me={meName} team={company.team || []} dms={company.dms || {}} dmReads={company.dmReads || {}}
                  channels={chatChannels} groups={company.chatGroups || []} canManageGroups={isAdmin}
                  accent={accent} maskName={pmMaskName || ((n) => n)}
                  onSendDm={sendDm} onReactDm={reactDm} onMarkDmRead={markDmRead}
                  onSendProject={sendProjectChat} onReactProject={reactProjectChat} onMarkProjectRead={markProjectChatRead}
                  onCreateGroup={createGroup} onUpdateGroup={updateGroup} onDeleteGroup={deleteGroup}
                  onSendGroup={sendGroupMsg} onReactGroup={reactGroupMsg} onMarkGroupRead={markGroupRead}
                  clientChats={clientChats} onSendClient={sendClientMsg} onReactClient={reactClientMsg} onMarkClientRead={markClientRead}
                  trioChats={trioChats} onSendTrio={sendTrioMsg} onReactTrio={reactTrioMsg} onMarkTrioRead={markTrioRead}
                  onSetClientInChannel={isAdmin ? setClientInChannel : null} />
              )}
              {accountView === "team" && isAdmin && (
                <TeamView team={company.team || []} clients={clients} activity={company.activity || []} dms={company.dms || {}}
                  accent={accent} onOpenTask={openAssignedTask} />
              )}
            </Lazy>
          </>
        ) : (
        <>
        <div className="sticky top-0 z-20 border-b border-gray-200 bg-white/90 px-5 py-3.5 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {clientView
                ? <BrandMark name={brand.name} logo={brand.logo} accent={brand.accent} size="lg" />
                : (project && <ProjectMark project={project} size="md" />)}
              <div>
                {clientView && <div className="text-[9.5px] font-semibold uppercase tracking-wider text-gray-400">{brand.name}</div>}
                <div className="ll-display text-[17px] font-semibold leading-tight">{project?.name}</div>
                <div className="flex items-center gap-2 text-[11.5px] text-gray-400">
                  <Globe size={11} /> {project?.website}
                  {!clientView && isAdmin && <><span>·</span><Folder size={11} /> {activeClient?.name}</>}
                </div>
              </div>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2">
              <button onClick={() => setClientView((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
                style={clientView ? { background: accent, borderColor: accent, color: "#fff" } : { borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)", background: "var(--chip-bg, #fff)" }}>
                <Users size={14} /> Client view
              </button>
              <DarkToggle dark={dark} setDark={setDark} />
              {!clientView && (
                <button onClick={() => setAccountView("settings")} title="Account settings" className="rounded-full ring-2 ring-transparent hover:ring-gray-300">
                  <Ava name={meName} img={currentUser?.avatar} size={34} />
                </button>
              )}
            </div>
          </div>
          <div className="no-print mt-3 flex flex-wrap gap-1.5">
            {visibleSections.map(([key, label, Icon]) => (
              <button key={key} onClick={() => { setSection(key); setAccountView(null); }}
                className="flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[13px] font-semibold"
                style={activeSection === key ? { background: accent, borderColor: accent, color: "#fff" } : { borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)", background: "var(--chip-bg, #fff)" }}>
                <Icon size={14} /> {label}
                {key === "management" && overdueTasks > 0 && (
                  <span className="ll-mono rounded-full px-1.5 text-[10px] font-bold"
                    style={activeSection === key ? { background: "rgba(255,255,255,.25)", color: "#fff" } : { background: "#FEE2E2", color: "#991B1B" }}>
                    {overdueTasks}
                  </span>
                )}
                {key === "management" && unreadChat > 0 && (
                  <span className="ll-mono flex items-center gap-1 rounded-full px-1.5 text-[10px] font-bold" title={`${unreadChat} unread chat message${unreadChat === 1 ? "" : "s"}`}
                    style={activeSection === key ? { background: "rgba(255,255,255,.25)", color: "#fff" } : { background: "#DBEAFE", color: "#1D4ED8" }}>
                    <MessageSquare size={9} /> {unreadChat}
                  </span>
                )}
              </button>
            ))}
          </div>
          {activeSection === "performance" && (
          <div className="no-print mt-2 flex flex-wrap gap-1">
            {visibleNav.map((n) => (
              <button key={n.key} onClick={() => setView(n.key)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium"
                style={activeView === n.key ? { background: accent + "14", color: accent } : { color: "var(--chip-fg, #6B7280)" }}>
                <n.icon size={14} /> {n.label}
              </button>
            ))}
          </div>
          )}
        </div>

        {/* every section uses the width of the screen: the tabs hold working
            tables (rank trackers, posts plan, site architecture, task lists)
            and a fixed 6xl column left half of a big monitor as dead margin.
            WIDE_PAGE only stops the page on very wide (ultrawide) screens;
            pages that read better narrow set their own width inside. */}
        <div className={"mx-auto p-5 " + WIDE_PAGE}>
          {!project && (
            <div className="ll-fade mx-auto mt-10 max-w-lg rounded-2xl border border-gray-200 bg-white p-8 text-center">
              <div className="ll-display text-[18px] font-bold">Welcome to {company.name}</div>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-gray-500">
                Your workspace is empty and ready to go. Add your first client to create their projects, then connect your
                API keys in <b>Company settings → API settings</b> to pull real rank, GBP and website data.
              </p>
              {canClients && (
                <button onClick={() => setModal({ type: "addClient" })}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-[13.5px] font-semibold text-white" style={{ background: accent }}>
                  <Plus size={15} /> Add your first client
                </button>
              )}
              <div className="mt-4 text-[11px] text-gray-400">Or open the agency <b>Tools</b> in the sidebar — Keyword Finder, audits and outreach work without a project.</div>
            </div>
          )}
          {/* every section revoked — say so, rather than falling through to a
              Performance Studio the member isn't allowed to see */}
          {project && visibleSections.length === 0 && (
            <div className="ll-fade mx-auto mt-10 max-w-lg rounded-2xl border border-gray-200 bg-white p-8 text-center">
              <div className="ll-display text-[16px] font-bold">No sections enabled here</div>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-gray-500">
                Your account doesn't have access to any section of this project yet. An admin can grant sections in
                <b> Project settings → Team</b>{!canViewData && <>, and dashboards additionally need <b>View dashboards</b> in Company settings → Team</>}.
              </p>
            </div>
          )}
          {project && activeSection === "optimization" && (
            <Lazy><OptimizationView project={project} accent={accent} onUpdate={updateProject} log={logActivity} work={logWork} access={access} aiProviders={aiProviders} aiConfig={aiConfig} dfs={activeDfs} company={company} /></Lazy>
          )}
          {project && activeSection === "adsmgr" && (
            <Lazy><AdsView project={project} accent={accent} onUpdate={updateProject} log={logActivity} company={company} aiConfig={aiConfig} /></Lazy>
          )}
          {project && activeSection === "management" && (
            <Lazy><ProjectManagementView project={project} people={people} chatThread={{ kind: "project", clientId: activeClient?.id, projectId: project.id }}
              perms={pmPerms} maskName={pmMaskName} canChat={!access || !!access.chat}
              initialOpenId={pmJump?.recordId} jumpKey={pmJump?.k || 0}
              templates={company.recordTemplates || []}
              onSaveTemplate={(tpl) => setCompany((c) => ({ ...c, recordTemplates: [tpl, ...(c.recordTemplates || [])] }))}
              onDeleteTemplate={(tid) => setCompany((c) => ({ ...c, recordTemplates: (c.recordTemplates || []).filter((t) => t.id !== tid) }))}
              currentUser={currentUser?.name || "You (Owner)"} accent={accent} onUpdate={updateProject} log={logActivity}
              /* identifies WHOSE private meeting notes to show; the client
                 portal never passes this, so clients never see the tab */
              meetingsUser={{ id: currentUser?.id || "owner", name: currentUser?.name || "You (Owner)" }} /></Lazy>
          )}
          {project && activeSection === "reports" && slicesLoading && (
            <div className="px-5 py-10 text-center text-[12.5px] text-gray-400">Loading your saved reports…</div>
          )}
          {project && activeSection === "reports" && !slicesLoading && (
            <ReportsHome accent={accent} project={project}
              savedReports={(company.savedReports || []).filter((r) => r.projectId === project.id)}
              templates={company.reportTemplates || []}
              onNew={() => setShowReport({ template: "performance", key: Date.now() })}
              onOpen={(r) => setShowReport({ template: "performance", initialBlocks: r.blocks, initialTitle: r.name, initialRange: r.range || null, savedId: r.id })}
              onFromTemplate={(t) => setShowReport({ template: "performance", initialBlocks: t.blocks, initialTitle: `${project.name} — ${t.name}`, key: Date.now() })}
              onDeleteReport={(id) => setCompany((c) => ({ ...c, savedReports: (c.savedReports || []).filter((r) => r.id !== id) }))}
              onDeleteTemplate={(id) => setCompany((c) => ({ ...c, reportTemplates: (c.reportTemplates || []).filter((t) => t.id !== id) }))} />
          )}
          {/* Rank trackers (DataForSEO) pull their OWN real data — they render
              regardless of the demo/aggregated `data` and need no connection. */}
          {project && activeSection === "performance" && SELF_DATA_VIEWS.includes(activeView) && (
            <>
              {activeView === "ranks" && <RankTrackingView project={project} tracking={tracking} dfsConnected={activeDfs.connected} accent={accent} onAdd={addTracking} onDelete={deleteTracking} onDeleteMany={deleteTrackingMany} onRerun={applyRerun} onSetVolumes={applyVolumes} onSetPaused={setTrackingPaused} readOnly={!canKeywords} dfs={activeDfs} clientView={clientView} onSetWidget={setWidgetFlag} />}
              {/* positions from Google Search Console: free, per day / week / month */}
              {activeView === "gscranks" && (
                <Lazy><GscRankView key={project.id} project={project} company={company} accent={accent} onUpdate={updateProject}
                  clientView={clientView} readOnly={!canKeywords} /></Lazy>
              )}
              {activeView === "geogrid" && (
                <Lazy><GeoGridView project={project} accent={accent} onUpdate={updateProject}
                  dfs={activeDfs} placesKey={company.apis?.googlePlaces?.values?.apiKey} trackedKeywords={trackedKeywords}
                  clientView={clientView} onSetWidget={setWidgetFlag} /></Lazy>
              )}
            </>
          )}
          {/* real project (no demo data): the Overview ALWAYS renders its designed
              layout — live Google data inside it, "Not connected" cards elsewhere */}
          {project && !data && activeSection === "performance" && activeView === "overview" && (
            <OverviewView project={project} data={liveData} tracking={tracking} cmp={cmp} accent={accent} clientView={clientView} liveMode onSetWidget={setWidgetFlag} />
          )}
          {/* the web view ALWAYS offers the Google integration — unconnected it
              shows the "Connect Google" flow right here (it used to hide in the
              admin-only project-settings modal, unreachable for most members
              and for OAuth reviewers); connected it shows the live dashboards */}
          {project && !data && activeSection === "performance" && activeView === "web" && (
            googleConnected
              ? <Lazy><GoogleLiveData project={project} accent={accent} clientView={clientView} onSetWidget={setWidgetFlag} /></Lazy>
              : <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                  <div className="ll-display mb-1 text-[15px] font-semibold">Connect Google — Search Console &amp; Analytics</div>
                  <div className="mb-3 text-[11.5px] text-gray-400">Connect a Google account to pull this project's live Search Console and GA4 data into the dashboard. Read-only access; disconnect any time.</div>
                  <Lazy><GoogleSourcesConnector project={project} company={company} accent={accent} onUpdate={updateProject} /></Lazy>
                </div>
          )}
          {project && !data && activeSection === "performance" && !SELF_DATA_VIEWS.includes(activeView)
            && activeView !== "overview"
            && activeView !== "web" && <NoDataPanel project={project} accent={accent} />}
          {project && data && activeSection === "performance" && !SELF_DATA_VIEWS.includes(activeView) && (
            <>
              {activeView === "overview" && <OverviewView project={project} data={data} tracking={tracking} cmp={cmp} accent={accent} clientView={clientView} onSetWidget={setWidgetFlag} />}
              {activeView === "gbp" && <GbpView project={project} data={data} range={range} setRange={setRange} accent={accent} clientView={clientView} onSetWidget={setWidgetFlag} />}
              {activeView === "web" && <WebsitePerformanceView project={project} data={data} range={range} setRange={setRange} accent={accent} clientView={clientView} onSetWidget={setWidgetFlag} />}
              {activeView === "adsperf" && <Lazy><AdsPerformanceView project={project} accent={accent} /></Lazy>}
            </>
          )}
        </div>
        </>
        )}
      </main>

      {appOutdated && (
        <div className="no-print fixed bottom-16 left-1/2 z-50 w-[min(92vw,26rem)] -translate-x-1/2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-lg">
          <div className="text-[12.5px] font-semibold text-gray-800">A newer version of the app is available</div>
          <div className="mt-0.5 text-[11.5px] leading-relaxed text-gray-500">
            This tab is still running the version it loaded. Reload to pick up the latest — leaving it open can mean
            fixes (including ones that protect your work) aren't active here.
          </div>
          <button
            disabled={saveState === "pending" || saveState === "saving"}
            onClick={() => window.location.reload()}
            className="mt-2 rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50"
            style={{ background: accent }}>
            {saveState === "pending" || saveState === "saving" ? "Finishing save…" : "Reload now"}
          </button>
        </div>
      )}
      {/* a change is only safe once it is on the server — never leave that
          invisible, because a reload in the meantime loses it silently */}
      {!saveWarn && (saveState === "pending" || saveState === "saving") && (
        <div className="no-print fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[11.5px] font-semibold text-amber-800 shadow">
          <RefreshCw size={11} className="mr-1.5 inline animate-spin" /> Saving changes… don't close this tab yet
        </div>
      )}
      {recoveredNote && !saveWarn && (
        <div className="no-print fixed bottom-4 left-1/2 z-50 flex max-w-xl -translate-x-1/2 items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[12px] font-semibold text-emerald-800 shadow-lg">
          <span>{recoveredNote}</span>
          <button onClick={() => setRecoveredNote(null)} className="shrink-0 rounded-md px-2 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-100">Dismiss</button>
        </div>
      )}
      {saveWarn && (
        <div className="no-print fixed bottom-4 left-1/2 z-50 max-w-xl -translate-x-1/2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[12px] font-semibold text-red-700 shadow-lg">
          {saveWarn}
          {staleState && (
            <div className="mt-2 flex items-center gap-2">
              <button onClick={() => window.location.reload()}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-[11.5px] font-semibold text-white">Reload the latest workspace</button>
              <span className="text-[10.5px] font-normal opacity-80">Nothing on the server was changed.</span>
            </div>
          )}
        </div>
      )}
      {/* background scans keep running across page changes — this chip stays
          in the bottom-right corner, on every page, until each scan completes */}
      {runningScans.length > 0 && (
        <div className="no-print fixed bottom-20 right-4 z-40 flex flex-col items-end gap-1.5">
          {runningScans.map((j) => (
            <div key={j.key} className="flex items-center gap-2 rounded-full border border-gray-200 bg-white/95 px-4 py-2 text-[11.5px] font-medium text-gray-600 shadow-lg backdrop-blur">
              <RefreshCw size={12} className="animate-spin" style={{ color: accent }} />
              <span className="max-w-[380px] truncate">{j.label}</span>
              {j.progress?.total > 1 && <span className="ll-mono text-gray-400">{Math.min((j.progress.done || 0) + 1, j.progress.total)}/{j.progress.total}</span>}
              <span className="max-w-[320px] truncate text-[10px] text-gray-400" title={j.progress?.note || ""}>{j.progress?.note || "scanning…"}</span>
            </div>
          ))}
        </div>
      )}

      {agentEnabled && !clientView && (
        <React.Suspense fallback={null}>
          {!agentOpen && <AgentLauncher accent={accent} onClick={() => setAgentOpen(true)} />}
          {agentOpen && <AgentPanel ctx={agentCtx} accent={accent} aiProvider={aiProviders[0] || null} onAction={runAgentAction} onClose={() => setAgentOpen(false)} />}
        </React.Suspense>
      )}
      <GoTopButton />
      {modal?.type === "clientSettings" && (() => {
        const mc = clients.find((c) => c.id === modal.clientId);
        if (!mc) return null;
        const patchProjects = (pid, patch) => setClients((cs) => cs.map((c) => c.id !== mc.id ? c : {
          ...c, projects: c.projects.map((p) => (pid === null || p.id === pid ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
        }));
        return (
          <ClientSettingsModal client={mc} company={company} clients={clients} accent={mc.projects[0]?.accent || company.accent} dfsConnected={company.dfs.connected}
            onChange={(patch) => updateClient(mc.id, patch)}
            onUpdateProject={(pid, patch) => patchProjects(pid, patch)}
            onUpdateAllProjects={(patch) => patchProjects(null, patch)}
            onDelete={isAdmin ? () => { deleteClientHard(mc.id, mc.name); setModal(null); } : null}
            onClose={() => setModal(null)} />
        );
      })()}
      {modal?.type === "projectSettings" && (() => {
        const mc = clients.find((c) => c.id === modal.clientId);
        const mp = mc?.projects.find((p) => p.id === modal.projectId);
        if (!mc || !mp) return null;
        return (
          <ProjectSettingsModal client={mc} project={mp} company={company} accent={mp.accent || company.accent} dfsConnected={company.dfs.connected}
            onUpdate={(patch) => setClients((cs) => cs.map((c) => c.id !== mc.id ? c : {
              ...c, projects: c.projects.map((p) => (p.id === mp.id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
            }))}
            onArchive={() => { archiveProject(mc.id, mp.id, mp.name); setModal(null); }}
            onActivate={() => { activateProject(mc.id, mp.id, mp.name); setModal(null); }}
            onDelete={() => { deleteProjectHard(mc.id, mp.id, mp.name); setModal(null); }}
            onClose={() => setModal(null)} />
        );
      })()}
      {modal?.type === "addClient" && (
        <AddClientModal onClose={() => setModal(null)}
          onAdd={(c) => { setClients((cs) => [...cs, c]); setExpanded((s) => new Set(s).add(c.id)); setModal({ type: "addProject", clientId: c.id }); }} />
      )}
      {modal?.type === "addProject" && (
        <AddProjectModal clients={clients} defaultClientId={modal.clientId || activeClientId} onClose={() => setModal(null)}
          onAdd={(cid, p) => {
            setClients((cs) => cs.map((c) => (c.id === cid ? { ...c, projects: [...c.projects, p] } : c)));
            setExpanded((s) => new Set(s).add(cid));
            setActiveClientId(cid); setActiveProjectId(p.id); setView("ranks"); setModal(null);
          }} />
      )}
    </div>
  );
}

