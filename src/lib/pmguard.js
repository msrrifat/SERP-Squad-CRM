/* =====================================================================
   PROJECT-MANAGEMENT WRITE GUARD — typed-in work is never dropped by a save.

   A project's management data (lists, records, checklists, tasks, comments,
   meeting notes) is written as one entry per project. A browser that holds an
   older copy of that entry and writes it back replaces the stored one — and
   every task someone else added in the meantime is gone. That is how manually
   added tasks disappeared: a tab that had last read the project an hour ago
   logged an automatic "Optimization Work" task and sent its whole, older copy.

   The revision check is the first defence, and it had a hole (see the save
   path in App.jsx). This is the second, and it does not depend on revisions
   at all: the server compares what is stored with what is being written, and

     an item that is stored but missing from the write is KEPT,
     unless the writer names it as removed.

   The writer can only name what it has actually seen: `pmRemoved` lists the
   ids that were in the copy the browser last got from the server and are no
   longer in the copy it is sending. A tab holding an older copy never saw the
   newer tasks, so it cannot name them, so they stay.

   A browser still running a build from before this existed sends no list at
   all. Nothing it leaves out is removed — its deletions wait until the page
   is reloaded — because the alternative is the loss this exists to stop.
   ===================================================================== */

const arr = (x) => (Array.isArray(x) ? x : []);
const tsOf = (x) => +(x?.ts || x?.at || x?.updatedAt || x?.createdAt || 0) || 0;

/* every id in a project's management entry, as "kind:scope:id" keys. A task
   is scoped to its record, not its checklist, so a task that sits in another
   checklist of the same record is still the same task. */
export function pmIds(entry) {
  const out = new Set();
  if (!entry || typeof entry !== "object") return out;
  for (const l of arr(entry.lists)) if (l?.id != null) out.add(`l:${l.id}`);
  for (const r of arr(entry.records)) {
    if (r?.id == null) continue;
    out.add(`r:${r.id}`);
    for (const c of arr(r.checklists)) {
      if (c?.id == null) continue;
      out.add(`c:${r.id}:${c.id}`);
      for (const t of arr(c.tasks)) if (t?.id != null) out.add(`t:${r.id}:${t.id}`);
    }
    for (const m of arr(r.comments)) if (m?.id != null) out.add(`m:${r.id}:${m.id}`);
  }
  const notes = entry.meetingNotes && typeof entry.meetingNotes === "object" ? entry.meetingNotes : {};
  for (const [member, list] of Object.entries(notes)) for (const n of arr(list)) if (n?.id != null) out.add(`n:${member}:${n.id}`);
  return out;
}

/* what this browser removed: ids in the copy it last got from the server
   (`base`) that are no longer in the copy it is about to send (`mine`) */
export function pmRemoved(base, mine) {
  const have = pmIds(mine);
  const out = [];
  for (const id of pmIds(base)) if (!have.has(id)) out.push(id);
  return out;
}

/* Fold what is stored into what is being written. Returns the entry to store
   and how many items were kept that the write would have dropped. */
export function keepPmItems(stored, sent, removed) {
  if (!stored || typeof stored !== "object" || !sent || typeof sent !== "object") return { entry: sent, kept: 0 };
  const gone = removed instanceof Set ? removed : new Set(arr(removed));
  let kept = 0;
  const out = { ...sent };

  /* lists (board columns) */
  if (arr(stored.lists).length) {
    const have = new Set(arr(sent.lists).map((l) => l?.id));
    const extra = arr(stored.lists).filter((l) => l?.id != null && !have.has(l.id) && !gone.has(`l:${l.id}`));
    if (extra.length) { out.lists = [...arr(sent.lists), ...extra]; kept += extra.length; }
  }

  /* records → checklists → tasks, and each record's comments */
  if (arr(stored.records).length) {
    const sentRecs = arr(sent.records);
    const storedById = new Map(arr(stored.records).filter((r) => r?.id != null).map((r) => [r.id, r]));
    const have = new Set(sentRecs.map((r) => r?.id));
    let touched = false;
    const records = sentRecs.map((r) => {
      const s = r?.id != null ? storedById.get(r.id) : null;
      if (!s) return r;
      const sentTasks = new Set();
      for (const c of arr(r.checklists)) for (const t of arr(c.tasks)) if (t?.id != null) sentTasks.add(t.id);
      const missingTasks = (c) => arr(c.tasks).filter((t) => t?.id != null && !sentTasks.has(t.id) && !gone.has(`t:${r.id}:${t.id}`));
      const storedCl = new Map(arr(s.checklists).filter((c) => c?.id != null).map((c) => [c.id, c]));
      const sentCl = new Set(arr(r.checklists).map((c) => c?.id));
      let changed = false;
      const checklists = arr(r.checklists).map((c) => {
        const sc = c?.id != null ? storedCl.get(c.id) : null;
        if (!sc) return c;
        const extra = missingTasks(sc);
        if (!extra.length) return c;
        kept += extra.length; changed = true;
        return { ...c, tasks: [...arr(c.tasks), ...extra] };
      });
      for (const sc of arr(s.checklists)) {
        if (sc?.id == null || sentCl.has(sc.id) || gone.has(`c:${r.id}:${sc.id}`)) continue;
        const tasks = missingTasks(sc);
        checklists.push({ ...sc, tasks });
        kept += tasks.length || 1; changed = true;
      }
      let comments = r.comments;
      if (arr(s.comments).length) {
        const haveC = new Set(arr(r.comments).map((m) => m?.id));
        const extra = arr(s.comments).filter((m) => m?.id != null && !haveC.has(m.id) && !gone.has(`m:${r.id}:${m.id}`));
        if (extra.length) { comments = [...arr(r.comments), ...extra].sort((a, b) => tsOf(b) - tsOf(a)); kept += extra.length; changed = true; }
      }
      if (!changed) return r;
      touched = true;
      /* the history of the kept work comes with it */
      const haveA = new Set(arr(r.activity).map((a) => a?.id));
      const activity = [...arr(r.activity), ...arr(s.activity).filter((a) => a?.id != null && !haveA.has(a.id))]
        .sort((a, b) => tsOf(b) - tsOf(a)).slice(0, 80);
      return { ...r, checklists, comments, activity };
    });
    const extraRecs = arr(stored.records).filter((r) => r?.id != null && !have.has(r.id) && !gone.has(`r:${r.id}`));
    if (extraRecs.length) { kept += extraRecs.length; touched = true; }
    if (touched) out.records = [...records, ...extraRecs];
  }

  /* meeting notes: { memberId: [meetings] } */
  const sn = stored.meetingNotes && typeof stored.meetingNotes === "object" ? stored.meetingNotes : null;
  if (sn) {
    const mine = sent.meetingNotes && typeof sent.meetingNotes === "object" ? sent.meetingNotes : {};
    let notes = null;
    for (const [member, list] of Object.entries(sn)) {
      const have = new Set(arr(mine[member]).map((n) => n?.id));
      const extra = arr(list).filter((n) => n?.id != null && !have.has(n.id) && !gone.has(`n:${member}:${n.id}`));
      if (!extra.length) continue;
      notes = notes || { ...mine };
      notes[member] = [...arr(mine[member]), ...extra];
      kept += extra.length;
    }
    if (notes) out.meetingNotes = notes;
  }

  return kept ? { entry: out, kept } : { entry: sent, kept: 0 };
}

/* the whole pm document: { projectId: entry }. `removed` = { projectId: [ids] } */
export function keepPmDoc(storedDoc, sentDoc, removed) {
  const stored = storedDoc && typeof storedDoc === "object" ? storedDoc : {};
  if (!sentDoc || typeof sentDoc !== "object") return { doc: sentDoc, kept: {} };
  const rm = removed && typeof removed === "object" ? removed : {};
  let doc = sentDoc; const kept = {};
  for (const [pid, entry] of Object.entries(sentDoc)) {
    if (!stored[pid]) continue;
    const g = keepPmItems(stored[pid], entry, Array.isArray(rm[pid]) ? rm[pid].filter((x) => typeof x === "string").slice(0, 100000) : []);
    if (!g.kept) continue;
    if (doc === sentDoc) doc = { ...sentDoc };
    doc[pid] = g.entry; kept[pid] = g.kept;
  }
  return { doc, kept };
}
