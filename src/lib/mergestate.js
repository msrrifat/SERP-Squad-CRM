/* =====================================================================
   WORKSPACE MERGE — what happens when two sessions have both moved on.

   The whole workspace is saved as one document, so two tabs (or two people,
   or a phone and a laptop) editing at once means one save is based on a copy
   that has since been overtaken. Writing it would erase the other side; that
   is how manually added records and tasks disappeared.

   Refusing the write stops the erasure but strands the work: the tab keeps
   its changes in memory, saves nothing, and everything since load is lost the
   moment it reloads — the same disappearance, just slower.

   So instead of choosing a winner, the two versions are merged:

     • start from the SERVER copy, so nothing anyone else saved is dropped
     • add back anything this tab has that the server lacks — clients,
       projects, records, checklists, tasks, templates, saved reports
     • where both sides changed the SAME item, keep the one edited last

   Deletions lose to additions. That is deliberate: re-deleting something is
   trivial and obvious, whereas silently losing an hour of typed-in tasks is
   neither. Collections are keyed by id, so an item that both sides merely
   read is never duplicated.
   ===================================================================== */

const byId = (arr) => new Map((arr || []).filter((x) => x && x.id != null).map((x) => [x.id, x]));
const ts = (x) => Math.max(+(x?.updatedAt || 0), +(x?.savedAt || 0), +(x?.createdAt || 0), +(x?.at || 0)) || 0;

/* union two id-keyed lists: server order first, local-only items appended,
   items present in both resolved by `pick` (default: whichever is newer) */
function unionById(server, local, pick) {
  const s = byId(server), l = byId(local);
  const resolve = pick || ((a, b) => (ts(b) > ts(a) ? b : a));
  const out = [];
  const seen = new Set();
  (server || []).forEach((item) => {
    if (item?.id == null) { out.push(item); return; }
    seen.add(item.id);
    const other = l.get(item.id);
    out.push(other ? resolve(item, other) : item);
  });
  (local || []).forEach((item) => {
    if (item?.id == null || seen.has(item.id)) return;
    if (!s.has(item.id)) out.push(item);        // added in this tab — keep it
  });
  return out;
}

/* a checklist keeps the union of its tasks; a task edited on both sides
   resolves to the later edit */
const mergeChecklist = (a, b) => ({
  ...(ts(b) > ts(a) ? b : a),
  tasks: unionById(a.tasks, b.tasks),
});

/* a record keeps the union of its checklists, comments and activity */
const mergeRecord = (a, b) => {
  const base = ts(b) > ts(a) ? { ...b } : { ...a };
  return {
    ...base,
    checklists: unionById(a.checklists, b.checklists, mergeChecklist),
    comments: unionById(a.comments, b.comments),
    activity: unionById(a.activity, b.activity).slice(0, 80),
    updatedAt: Math.max(ts(a), ts(b)) || base.updatedAt,
  };
};

/* meeting notes: { memberId: [meetings] } — union each member's list by id,
   newer updatedAt wins per meeting, so notes typed in one tab survive a save
   landing from another */
const mergeNotesMap = (a, b) => {
  const out = { ...(a || {}) };
  for (const [member, list] of Object.entries(b || {})) {
    out[member] = out[member] ? unionById(out[member], list) : list;
  }
  return out;
};

/* a tracked keyword keeps every scan either side recorded: scans are keyed by
   their timestamp, and the positions history never gets shorter than the
   longer side — a re-check run in one tab survives a save landing from another */
const mergeTracking = (a, b) => {
  const base = (b.scans || []).length > (a.scans || []).length ? { ...a, ...b } : { ...b, ...a };
  const seen = new Set();
  const scans = [...(a.scans || []), ...(b.scans || [])]
    .filter((sc) => sc && (seen.has(sc.t) ? false : (seen.add(sc.t), true)))
    .sort((x, y) => x.t - y.t);
  const ea = a.extraPositions || [], eb = b.extraPositions || [];
  return { ...base, scans, extraPositions: eb.length > ea.length ? eb : ea };
};

/* a geo-grid report keeps the union of its snapshots (each scan is one
   snapshot, keyed by id); the report's own settings follow the later edit */
const mergeGeoReport = (a, b) => ({
  ...(ts(b) > ts(a) ? { ...a, ...b } : { ...b, ...a }),
  snapshots: unionById(a.snapshots, b.snapshots).sort((x, y) => (y.at || 0) - (x.at || 0)),
});
/* geoGrid: { business, reports[] } — reports are unioned by id, so a scan
   run in one session is never dropped by a save from another. This used to
   be a plain last-write-wins on the whole object, which is how map scans
   went missing. */
const mergeGeoGrid = (a, b) => {
  if (!a && !b) return undefined;
  const ga = a || {}, gb = b || {};
  const base = ts(gb) > ts(ga) ? { ...ga, ...gb } : { ...gb, ...ga };
  return { ...base, reports: unionById(ga.reports, gb.reports, mergeGeoReport) };
};

/* The month's automatic "Optimization Work" record is identified by its
   autoKey. Two sessions that both started the month (or a stale tab) used to
   create it twice with different random ids, and a union by id kept both.
   Records that share an autoKey collapse into one here — on every merge
   path, so a conflict merge can never resurrect a duplicate — with their
   checklists joined by section and their auto-tasks joined by work key. */
/* One automatic record can also hold the same section twice: two sessions
   that each created the month's record gave its checklists different random
   ids, and the union by id kept both sets. Such checklists are folded into
   the first of each section. Tasks typed in by hand are all kept. An
   automatic task that exists in both keeps the larger count — after the two
   sets met, every piece of work was counted in both, so adding them up would
   count it twice. */
const sectionsTwice = (r) => {
  const seen = new Set();
  for (const c of r?.checklists || []) if (c?.sectionKey) { if (seen.has(c.sectionKey)) return true; seen.add(c.sectionKey); }
  return false;
};
function foldSections(r) {
  if (!r?.autoKey || !sectionsTwice(r)) return r;
  const out = [];
  for (const c of r.checklists || []) {
    const i = c?.sectionKey ? out.findIndex((x) => x.sectionKey === c.sectionKey) : -1;
    if (i < 0) { out.push(c); continue; }
    const tasks = [...(out[i].tasks || [])];
    for (const t of c.tasks || []) {
      const j = t.workKey ? tasks.findIndex((x) => x.workKey === t.workKey) : tasks.findIndex((x) => x.id === t.id);
      if (j < 0) { tasks.push(t); continue; }
      if (!t.workKey) continue;                              // the same hand-typed task, already there
      const x = tasks[j];
      const bigger = (t.workCount || 1) > (x.workCount || 1) ? t : x;
      tasks[j] = { ...bigger, id: x.id,
        workDetails: [...new Set([...(x.workDetails || []), ...(t.workDetails || [])])].slice(-8),
        assignees: [...new Set([...(x.assignees || []), ...(t.assignees || [])])],
        completedAt: x.completedAt || t.completedAt || null, titleEdited: !!(x.titleEdited || t.titleEdited),
        title: x.titleEdited ? x.title : t.titleEdited ? t.title : bigger.title, retitle: !(x.titleEdited || t.titleEdited) };
    }
    out[i] = { ...out[i], tasks };
  }
  return { ...r, checklists: out };
}

export function collapseAutoRecords(records) {
  const input = records || [];
  /* sections listed twice inside one record are folded first; the list keeps
     its identity when there is nothing to do (callers rely on that) */
  const list = input.some((r) => r?.autoKey && sectionsTwice(r)) ? input.map(foldSections) : input;
  const groups = new Map();
  for (const r of list) if (r && r.autoKey) groups.set(r.autoKey, [...(groups.get(r.autoKey) || []), r]);
  if (![...groups.values()].some((g) => g.length > 1)) return list;
  const mergeTasks = (ta, tb) => {
    const out = [...(ta || [])];
    for (const t of tb || []) {
      const i = t.workKey ? out.findIndex((x) => x.workKey === t.workKey) : out.findIndex((x) => x.id === t.id);
      if (i < 0) { out.push(t); continue; }
      const x = out[i];
      if (!t.workKey) { out[i] = ts(t) > ts(x) ? t : x; continue; }
      const workCount = (x.workCount || 1) + (t.workCount || 1);
      const bigger = (t.workCount || 1) > (x.workCount || 1) ? t : x;
      out[i] = { ...bigger, id: x.id, workCount, workDetails: [...new Set([...(x.workDetails || []), ...(t.workDetails || [])])].slice(-8),
        assignees: [...new Set([...(x.assignees || []), ...(t.assignees || [])])],
        completedAt: x.completedAt || t.completedAt || null, titleEdited: !!(x.titleEdited || t.titleEdited),
        title: x.titleEdited ? x.title : t.titleEdited ? t.title : bigger.title, retitle: !(x.titleEdited || t.titleEdited) };
    }
    return out;
  };
  const mergeTwo = (a, b) => {
    const [first, second] = ts(a) <= ts(b) ? [a, b] : [b, a];   // the older copy keeps its id
    const checklists = [...(first.checklists || [])];
    for (const c of second.checklists || []) {
      const i = checklists.findIndex((x) => (c.sectionKey && x.sectionKey === c.sectionKey) || x.name === c.name || x.id === c.id);
      if (i < 0) checklists.push(c); else checklists[i] = { ...checklists[i], tasks: mergeTasks(checklists[i].tasks, c.tasks) };
    }
    return { ...first, checklists,
      assignees: [...new Set([...(first.assignees || []), ...(second.assignees || [])])],
      comments: unionById(first.comments, second.comments), activity: unionById(first.activity, second.activity).slice(0, 80),
      completedAt: first.completedAt && second.completedAt ? first.completedAt : null,
      updatedAt: Math.max(ts(first), ts(second)) || first.updatedAt };
  };
  const seen = new Set(); const out = [];
  for (const r of list) {
    if (!r || !r.autoKey) { out.push(r); continue; }
    if (seen.has(r.autoKey)) continue;
    seen.add(r.autoKey);
    out.push(foldSections(groups.get(r.autoKey).reduce((acc, x) => (acc ? mergeTwo(acc, x) : x), null)));
  }
  return out;
}

/* Posts the AI agent wrote into the Blogs & FAQs plan on the server carry a stamp (agentAt). When this tab
   held an older copy of the project and its side wins the merge, those posts are put back: a post the agent
   changed after this tab last saw it replaces the tab's copy, and one the agent added is kept. Everything
   else in the optimisation data follows the side that was edited last, as before. */
function keepAgentPosts(serverOpt, opt) {
  const theirs = serverOpt?.website?.postsPlan?.posts;
  if (!Array.isArray(theirs) || !opt?.website || !theirs.some((p) => p?.agentAt)) return opt;
  const mine = Array.isArray(opt.website.postsPlan?.posts) ? opt.website.postsPlan.posts : [], have = new Map(mine.map((p) => [p?.id, p]));
  let changed = false;
  const posts = mine.map((p) => { const s = theirs.find((x) => x?.id === p?.id); if (s?.agentAt && s.agentAt > Math.max(+(p.agentAt || 0), +(p.updatedAt || 0))) { changed = true; return s; } return p; });
  for (const s of theirs) if (s?.agentAt && !have.has(s.id)) { posts.push(s); changed = true; }
  const blogsMine = Array.isArray(opt.website.blogs) ? opt.website.blogs : [], slugs = new Set(blogsMine.map((x) => x?.slug));
  const added = (serverOpt.website.blogs || []).filter((x) => x?.agentAt && !slugs.has(x.slug));
  if (!changed && !added.length) return opt;
  return { ...opt, website: { ...opt.website, postsPlan: { ...(opt.website.postsPlan || {}), posts }, blogs: [...added, ...blogsMine] } };
}

/* The index tags the AI agent (or another tab) recorded on the server are kept when this tab's copy of a page
   or post carries an older check, or none. */
function keepNewerIndex(serverOpt, opt) {
  const theirs = serverOpt?.website, mine = opt?.website;
  if (!theirs || !mine) return opt;
  let changed = false;
  const take = (list, from) => {
    if (!Array.isArray(list) || !Array.isArray(from)) return list;
    const by = new Map(from.filter((x) => x?.id != null && x.index?.checkedAt).map((x) => [x.id, x.index]));
    if (!by.size) return list;
    return list.map((x) => { const s = x && by.get(x.id); if (s && s.checkedAt > (x.index?.checkedAt || 0)) { changed = true; return { ...x, index: s }; } return x; });
  };
  const pages = take(mine.pages, theirs.pages), blogs = take(mine.blogs, theirs.blogs);
  return changed ? { ...opt, website: { ...mine, pages, blogs } } : opt;
}

const mergeProject = (a, b) => {
  /* scalar/config fields follow the side edited last, so a settings change is
     not undone; the collections below are unions regardless */
  const base = ts(b) > ts(a) ? { ...a, ...b } : { ...b, ...a };
  const geoGrid = mergeGeoGrid(a.geoGrid, b.geoGrid);
  const opt = keepNewerIndex(a.opt, keepAgentPosts(a.opt, base.opt));
  return {
    ...base,
    ...(opt && opt !== base.opt ? { opt } : {}),
    records: collapseAutoRecords(unionById(a.records, b.records, mergeRecord)),
    lists: unionById(a.lists, b.lists),
    tracking: unionById(a.tracking, b.tracking, mergeTracking),
    chatMsgs: unionById(a.chatMsgs, b.chatMsgs),
    meetingNotes: mergeNotesMap(a.meetingNotes, b.meetingNotes),
    /* location groups (business-profile connections) are a collection too */
    ...((a.locations || b.locations) ? { locations: unionById(a.locations, b.locations) } : {}),
    ...(geoGrid ? { geoGrid } : {}),
  };
};

const mergeClient = (a, b) => {
  const base = ts(b) > ts(a) ? { ...a, ...b } : { ...b, ...a };
  return {
    ...base,
    projects: unionById(a.projects, b.projects, mergeProject),
    savedReports: unionById(a.savedReports, b.savedReports),
  };
};

const mergeCompany = (a, b) => {
  const base = { ...a, ...b };   // company settings: last write wins per field
  return {
    ...base,
    team: unionById(a.team, b.team),
    /* saved reports live on the company, keyed by project — union them like any
       other collection, or a report saved in one session is dropped when
       another session's save is merged in */
    savedReports: unionById(a.savedReports, b.savedReports),
    reportTemplates: unionById(a.reportTemplates, b.reportTemplates),
    proposals: unionById(a.proposals, b.proposals),
    recordTemplates: unionById(a.recordTemplates, b.recordTemplates),
    chatGroups: unionById(a.chatGroups, b.chatGroups),
    activity: unionById(a.activity, b.activity).slice(0, 400),
    meetingNotes: mergeNotesMap(a.meetingNotes, b.meetingNotes),
  };
};

/* server = what is stored now, local = what this tab holds */
export function mergeWorkspace(server, local) {
  const s = server || {}, l = local || {};
  return {
    ...s, ...l,
    company: mergeCompany(s.company || {}, l.company || {}),
    clients: unionById(s.clients, l.clients, mergeClient),
  };
}

/* what the merge recovered, for an honest message to the user */
export function mergeSummary(server, local, merged) {
  const countTasks = (st) => (st.clients || []).reduce((n, c) => n
    + (c.projects || []).reduce((m, p) => m
      + (p.records || []).reduce((k, r) => k
        + (r.checklists || []).reduce((j, cl) => j + (cl.tasks || []).length, 0), 0), 0), 0);
  const countRecords = (st) => (st.clients || []).reduce((n, c) => n
    + (c.projects || []).reduce((m, p) => m + (p.records || []).length, 0), 0);
  return {
    tasks: countTasks(merged) - countTasks(server),
    records: countRecords(merged) - countRecords(server),
    keptFromOthers: countTasks(server) - Math.min(countTasks(server), countTasks(local)),
  };
}
