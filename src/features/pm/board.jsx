import React, { useMemo, useState, useRef, useEffect } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { Pencil,
  MapPin, Phone, Globe, Star, Search, Users, Eye, Settings, Plus, X,
  Building2, LayoutDashboard, Target, Palette, Link2, CheckCircle2,
  Printer, ArrowUpRight, ArrowDownRight, Minus, Navigation, Upload,
  MousePointerClick, BarChart3, Smartphone, Monitor, RefreshCw, Clock,
  Trash2, ChevronDown, ChevronRight, Folder, FolderOpen, Zap, KeyRound,
  LogIn, LogOut, ChevronUp, Copy, Settings2, Type, AlignLeft, Table2,
  PieChart as PieIcon, Activity, FileText as FileTextIcon, ArrowLeft, ClipboardPaste,
  Calendar, Sun, Moon, Shield, History, UserPlus, Wallet, Receipt, ListTodo, MessageSquare,
  Rocket, Share2, Lock, Send, ImagePlus, List, ListOrdered, Quote, Facebook, Instagram, Linkedin, Twitter, Youtube, Music2, Pin,
} from "lucide-react";
import { askConfirm, askDelete, askInput, AssignPicker, Ava, Card, inputCls, NEG, POS } from "../../ui/primitives.jsx";
import { fmtDay, fmtTs2, relTime, todayISO } from "../../lib/format.jsx";
import { inlineFmt } from "../../lib/text.jsx";
import { MessageThread, capMsgs, toggleReaction } from "../chat/thread.jsx";
import { chatRead, chatReact, chatSend, newMsgId } from "../../lib/chat.js";
import { MeetingNotesTab } from "./meetings.jsx";

export const taskState = (t) => (t.completedAt ? "done" : t.dueDate && t.dueDate < todayISO() ? "overdue" : "open");

/* Click-to-edit task title. Completing a task records when it happened; it
   does not make the task read-only — a typo is still a typo after it is ticked
   off, and the work log's auto-written titles are exactly the ones most worth
   rewording. Enter or blur commits, Escape abandons. */
function TaskTitle({ value, done, color, canEdit, onCommit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef(null);
  useEffect(() => { if (editing) { ref.current?.focus(); ref.current?.select(); } }, [editing]);
  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== value) onCommit(next);
    else setDraft(value);                       // empty or unchanged — leave it alone
  };
  if (editing) {
    return (
      <input ref={ref} value={draft} onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); setDraft(value); setEditing(false); }
        }}
        className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[13px] font-medium text-gray-800 outline-none"
        style={{ boxShadow: "0 0 0 2px rgba(36,86,230,.12)" }} />
    );
  }
  return (
    <div
      onClick={canEdit ? () => { setDraft(value); setEditing(true); } : undefined}
      title={canEdit ? "Click to edit" : undefined}
      className={"min-w-0 flex-1 text-[13px] font-medium " + (canEdit ? "cursor-text rounded px-1 -mx-1 hover:bg-gray-100" : "")}
      /* a discussed/completed task reads GREEN, not crossed out — the strike
         made finished work look deleted */
      style={{ color, opacity: done ? 0.85 : 1 }}>
      {value}
    </div>
  );
}
export const TASK_COLORS = { done: "#15803D", overdue: "#DC2626", open: "#1F2937" };
export const flatTasks = (r) => (r.checklists || []).flatMap((c) => c.tasks);
export const recordState = (r) => {
  if (r.completedAt) return "done";
  if (flatTasks(r).some((t) => taskState(t) === "overdue") || (r.dueDate && r.dueDate < todayISO())) return "overdue";
  return "open";
};

export function RecordWindow({ record, people, perms, currentUser, accent, onPatch, onDelete, onClose, maskName = (n) => n, onSaveTemplate = null, alreadyTemplate = false }) {
  const [tab, setTab] = useState("comments");
  const [newChecklist, setNewChecklist] = useState("");
  const [newTask, setNewTask] = useState({});
  const [comment, setComment] = useState("");

  const act = (text) => ({ id: "pa" + Date.now() + Math.random().toString(36).slice(2, 5), ts: Date.now(), author: currentUser, text });
  /* EVERY CHANGE IS MADE TO THE RECORD AS IT IS NOW, not as it was when this
     window last drew. `p` may be a function of the current record; the
     checklist writers below all use that form. Building the new checklists
     from the `record` this render captured and posting them whole replaced
     anything written in between — a task logged by the automatic work log, or
     another session's tasks arriving through a merge while a confirmation was
     open. */
  const patch = (p, actText) => {
    const entry = actText ? act(actText) : null;
    onPatch((r) => ({
      ...(typeof p === "function" ? p(r) : p), updatedAt: Date.now(),
      activity: entry ? [entry, ...(r.activity || [])] : (r.activity || []),
    }));
  };

  const setChecklists = (fn, actText) => patch((r) => ({ checklists: fn(r.checklists || []) }), actText);
  const addChecklist = () => {
    const nm = newChecklist.trim(); if (!nm) return;
    const cl = { id: "cl" + Date.now(), name: nm, tasks: [] };
    setChecklists((cls) => [...cls, cl], `added checklist "${nm}"`);
    setNewChecklist("");
  };
  /* one task per title. Ids carry the index because a hundred tasks made in
     the same millisecond must not share one. */
  const addTasks = (clId, titles) => {
    const list = titles.map((t) => t.trim()).filter(Boolean);
    if (!list.length) return;
    const now = Date.now();
    const added = list.map((title, i) => ({ id: `t${now}_${i}`, title, createdAt: now, dueDate: null, completedAt: null, assignees: [] }));
    setChecklists((cls) => cls.map((c) => c.id !== clId ? c : { ...c, tasks: [...(c.tasks || []), ...added] }),
      list.length === 1 ? `added task "${list[0]}"` : `added ${list.length} tasks`);
    setNewTask({ ...newTask, [clId]: "" });
  };
  const addTask = (clId) => addTasks(clId, [newTask[clId] || ""]);
  /* PASTE A LIST → ONE TASK PER LINE. A single-line input flattens pasted
     line breaks into spaces, so a copied list of 100 items became one very
     long task. Any paste that contains a line break is split instead: each
     non-empty line becomes its own task, with list markers (bullets, "- ",
     "[ ]" checkboxes) removed. Text already typed in the box is kept as the
     start of the first line. A paste without a line break behaves as before. */
  const pasteTasks = (clId, e) => {
    const text = e.clipboardData?.getData("text") || "";
    if (!/[\r\n]/.test(text)) return;
    const el = e.target;
    const typed = newTask[clId] || "";
    const before = typed.slice(0, el.selectionStart ?? typed.length), after = typed.slice(el.selectionEnd ?? typed.length);
    const lines = text.split(/\r\n|\r|\n/).map((l) => l.replace(/^\s*(?:[-*•·▪◦‣–—]|\[[ xX]?\]|☐|☑|✓|✔)\s+/, "").trim());
    const nonEmpty = lines.filter(Boolean);
    if (!nonEmpty.length) return;
    e.preventDefault();
    nonEmpty[0] = (before + nonEmpty[0]).trim();
    nonEmpty[nonEmpty.length - 1] = (nonEmpty[nonEmpty.length - 1] + after).trim();
    addTasks(clId, nonEmpty);
  };
  /* checklists are editable too — rename, reorder, delete (tasks were the
     only editable thing before, so a mistyped checklist name was permanent) */
  const renameChecklist = async (cl) => {
    const nm = await askInput({ title: "Rename checklist", message: "Checklist name:", value: cl.name, confirmLabel: "Rename" });
    if (!nm?.trim() || nm.trim() === cl.name) return;
    setChecklists((cls) => cls.map((c) => (c.id === cl.id ? { ...c, name: nm.trim(), updatedAt: Date.now() } : c)), `renamed checklist "${cl.name}" → "${nm.trim()}"`);
  };
  const moveChecklist = (cl, dir) => {
    const i = record.checklists.findIndex((c) => c.id === cl.id), j = i + dir;
    if (i < 0 || j < 0 || j >= record.checklists.length) return;
    setChecklists((cls) => {
      const a = cls.findIndex((c) => c.id === cl.id), b = a + dir;
      if (a < 0 || b < 0 || b >= cls.length) return cls;
      const next = cls.slice(); [next[a], next[b]] = [next[b], next[a]];
      return next;
    }, `moved checklist "${cl.name}"`);
  };
  const delChecklist = async (cl) => {
    const n = cl.tasks.length;
    if (!await askDelete(`the checklist "${cl.name}"${n ? ` and its ${n} task${n === 1 ? "" : "s"}` : ""}`)) return;
    setChecklists((cls) => cls.filter((c) => c.id !== cl.id), `deleted checklist "${cl.name}"`);
  };
  /* MARK ALL TASKS DONE — every open task in one checklist, in one save.
     Tasks already done keep their own completion time. A manager completes
     the whole checklist; someone who may only complete their own tasks gets
     the same button for the open tasks assigned to them. Confirmed first
     when it touches more than one task, because it cannot be undone in one
     click. */
  const openTasksFor = (cl) => cl.tasks.filter((t) => !t.completedAt && (perms.manage || (perms.complete && t.assignees.includes(currentUser))));
  const markAllDone = async (cl) => {
    const open = openTasksFor(cl);
    if (!open.length) return;
    if (open.length > 1 && !await askConfirm({
      title: "Mark all tasks done?",
      message: `Mark ${open.length} open tasks in "${cl.name}" as done?`,
      confirmLabel: "Mark all done",
    })) return;
    const ids = new Set(open.map((t) => t.id)), now = Date.now();
    setChecklists((cls) => cls.map((c) => c.id !== cl.id ? c : { ...c, tasks: c.tasks.map((t) => (ids.has(t.id) && !t.completedAt ? { ...t, completedAt: now, updatedAt: now } : t)) }),
      open.length === 1 ? `completed task "${open[0].title}"` : `completed all ${open.length} open tasks in "${cl.name}"`);
  };
  /* an edited task carries the time of the edit, so when two sessions have
     both changed it the later change is the one kept */
  const mutTask = (clId, tId, fn, actText) => {
    const now = Date.now();
    setChecklists((cls) => cls.map((c) => c.id !== clId ? c : { ...c, tasks: c.tasks.map((t) => (t.id === tId ? { ...fn(t), updatedAt: now } : t)) }), actText);
  };
  const delTask = async (clId, tId, title) => {
    /* a task is typed-in work — never remove it on a single stray click */
    if (!await askDelete(`the task "${title || "this task"}"`)) return;
    setChecklists((cls) => cls.map((c) => c.id !== clId ? c : { ...c, tasks: c.tasks.filter((t) => t.id !== tId) }), `deleted task "${title}"`);
  };
  const addComment = () => {
    const txt = comment.trim(); if (!txt) return;
    const c = { id: "c" + Date.now(), ts: Date.now(), author: currentUser, text: txt };
    patch((r) => ({ comments: [c, ...(r.comments || [])] }), "commented");
    setComment("");
  };

  const isAssignee = record.assignees.includes(currentUser);
  const mayComment = perms.comment && (perms.admin || isAssignee);
  const done = flatTasks(record).filter((t) => t.completedAt).length;
  const total = flatTasks(record).length;
  const taskMinutes = record.checklists.reduce((n, c) => n + c.tasks.reduce((n2, t) => n2 + (Math.round(+t.estMinutes || 0) || 0), 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-3">
      <div className="flex h-[88vh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>

        {/* ============ LEFT 70% — record + checklists + tasks ============ */}
        <div className="flex w-[70%] flex-col border-r border-gray-100">
          <div className="border-b border-gray-100 px-6 pb-4 pt-5">
            <div className="flex items-start justify-between gap-3">
              <input value={record.name} disabled={!perms.manage}
                onChange={(e) => patch({ name: e.target.value })}
                className="ll-display w-full border-0 bg-transparent text-[20px] font-bold tracking-tight outline-none" />
              <div className="flex shrink-0 items-center gap-1.5">
                {onSaveTemplate && perms.manage && (
                  <button disabled={alreadyTemplate}
                    title={alreadyTemplate
                      ? "Already saved as a record template — manage it in the Record Templates tab"
                      : "Save this record's checklists & tasks as a reusable template — available in every project's Record Templates tab"}
                    onClick={async () => {
                      const nm = await askInput({ title: "Save as record template", message: "Template name:", value: record.name, confirmLabel: "Save template" });
                      if (nm?.trim()) onSaveTemplate({
                        id: "tpl" + Date.now(), name: nm.trim(), savedAt: Date.now(),
                        checklists: record.checklists.map((c) => ({ name: c.name, tasks: c.tasks.map((t) => ({ title: t.title })) })),
                      });
                    }}
                    className={"flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px] font-semibold " +
                      (alreadyTemplate ? "cursor-not-allowed opacity-40 blur-[0.3px]" : "text-gray-600 hover:border-gray-300 hover:text-gray-800")}>
                    <Copy size={12} /> {alreadyTemplate ? "Saved as template" : "Save as template"}
                  </button>
                )}
                {perms.admin && (
                  <button onClick={() => { onDelete(); onClose(); }} title="Delete record"
                    className="rounded-lg p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-500"><Trash2 size={15} /></button>
                )}
                <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X size={17} /></button>
              </div>
            </div>
            {/* fixed fields */}
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Created at</div>
                <div className="ll-mono mt-0.5 text-[12px] text-gray-600">{fmtTs2(record.createdAt)}</div>
              </div>
              <div className="col-span-2 lg:col-span-1">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Assignees</div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {record.assignees.map((a) => (
                    <Ava key={a} name={maskName(a)} size={22} />
                  ))}
                  {perms.manage && <AssignPicker people={people} current={record.assignees}
                    onAdd={(n) => patch((r) => ({ assignees: (r.assignees || []).includes(n) ? r.assignees : [...(r.assignees || []), n] }), `added assignee ${n}`)}
                    onRemove={(n) => patch((r) => ({ assignees: (r.assignees || []).filter((x) => x !== n) }), `removed assignee ${n}`)} />}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Updated at</div>
                <div className="ll-mono mt-0.5 text-[12px] text-gray-600">{relTime(record.updatedAt)}</div>
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Due date</div>
                {/* reads like Created / Completed; the picker sits invisibly on top */}
                <div className="relative mt-0.5 inline-block">
                  <span className="ll-mono text-[12px]" style={{ color: record.dueDate ? "#6B7280" : "#C3CAD6" }}>{record.dueDate ? fmtDay(record.dueDate) : "\u2014"}</span>
                  {perms.manage && (
                    <input type="date" value={record.dueDate || ""} title="Set due date" aria-label="Due date"
                      onChange={(e) => patch({ dueDate: e.target.value || null }, e.target.value ? `set due date to ${fmtDay(e.target.value)}` : "cleared the due date")}
                      className="absolute inset-0 w-full cursor-pointer opacity-0" style={{ minWidth: 24 }} />
                  )}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Completed at</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="ll-mono text-[12px]" style={{ color: record.completedAt ? POS : "#6B7280" }}>{fmtTs2(record.completedAt)}</span>
                  {perms.manage && (
                    <button onClick={() => patch({ completedAt: record.completedAt ? null : Date.now() }, record.completedAt ? "reopened this record" : "marked this record complete")}
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                      style={record.completedAt ? { background: "#F1F5F9", color: "#475569" } : { background: "#DCFCE7", color: "#166534" }}>
                      {record.completedAt ? "Reopen" : "Complete"}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">Est. time</div>
                <div className="mt-0.5 text-[12px]">
                  <TimeSpent minutes={record.estMinutes} size={12} align="left" canEdit={perms.manage}
                    onCommit={(mins) => patch({ estMinutes: mins }, mins ? `set time taken to ${fmtMinutes(mins)}` : "cleared time taken")} />
                </div>
                {taskMinutes > 0 && <div className="mt-0.5 text-[9.5px] text-gray-400">Tasks add up to {fmtMinutes(taskMinutes)}</div>}
              </div>
            </div>
            {total > 0 && (
              <div className="mt-3 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div className="h-full rounded-full transition-all" style={{ width: `${(done / total) * 100}%`, background: accent }} />
                </div>
                <span className="ll-mono text-[11px] text-gray-400">{done}/{total} tasks</span>
              </div>
            )}
          </div>

          {/* checklists + tasks */}
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
            {record.checklists.map((cl) => {
              const clDone = cl.tasks.filter((t) => t.completedAt).length;
              return (
                <div key={cl.id}>
                  <div className="group/cl mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1">
                      {perms.manage
                        ? <button onClick={() => renameChecklist(cl)} title="Rename checklist" className="ll-display truncate rounded px-1 text-left text-[14px] font-semibold text-gray-800 hover:bg-gray-100">{cl.name}</button>
                        : <div className="ll-display truncate text-[14px] font-semibold text-gray-800">{cl.name}</div>}
                      {perms.manage && (
                        <span className="flex items-center opacity-0 transition-opacity group-hover/cl:opacity-100">
                          <button onClick={() => renameChecklist(cl)} title="Rename checklist" className="rounded p-0.5 text-gray-300 hover:bg-gray-100 hover:text-gray-600"><Pencil size={12} /></button>
                          <button onClick={() => moveChecklist(cl, -1)} title="Move up" className="rounded p-0.5 text-gray-300 hover:bg-gray-100 hover:text-gray-600"><ChevronUp size={13} /></button>
                          <button onClick={() => moveChecklist(cl, 1)} title="Move down" className="rounded p-0.5 text-gray-300 hover:bg-gray-100 hover:text-gray-600"><ChevronDown size={13} /></button>
                          <button onClick={() => delChecklist(cl)} title="Delete checklist" className="rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-500"><Trash2 size={12} /></button>
                        </span>
                      )}
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      {openTasksFor(cl).length > 0 && (
                        <button onClick={() => markAllDone(cl)}
                          title={perms.manage ? `Mark all ${openTasksFor(cl).length} open tasks in this checklist as done` : `Mark your ${openTasksFor(cl).length} open tasks in this checklist as done`}
                          className="flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-semibold hover:bg-gray-50"
                          style={{ borderColor: POS + "66", color: POS }}>
                          <CheckCircle2 size={11} /> Mark all tasks done
                        </button>
                      )}
                      <span className="ll-mono text-[10.5px] text-gray-400">{clDone}/{cl.tasks.length}</span>
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {cl.tasks.map((t) => {
                      const st = taskState(t);
                      return (
                        <div key={t.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-gray-50">
                          {/* LEFT of task: delete + complete checkbox */}
                          <div className="flex shrink-0 items-center gap-1">
                            {perms.manage ? (
                              <button onClick={() => delTask(cl.id, t.id, t.title)} title="Delete task"
                                className="rounded p-0.5 text-gray-200 hover:bg-red-50 hover:text-red-500 group-hover:text-gray-300"><Trash2 size={13} /></button>
                            ) : <span className="w-[18px]" />}
                            <button
                              disabled={!perms.manage && !(perms.complete && t.assignees.includes(currentUser))}
                              onClick={() => mutTask(cl.id, t.id, (x) => ({ ...x, completedAt: x.completedAt ? null : Date.now() }),
                                t.completedAt ? `reopened task "${t.title}"` : `completed task "${t.title}"`)}
                              title={t.completedAt ? "Mark incomplete" : "Mark complete"}
                              className="disabled:cursor-not-allowed disabled:opacity-40"
                              style={{ width: 17, height: 17, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 5,
                                border: `2px solid ${t.completedAt ? POS : st === "overdue" ? NEG : "#94A3B8"}`,
                                background: t.completedAt ? POS : "transparent", color: "#fff" }}>
                              {t.completedAt && <CheckCircle2 size={11} strokeWidth={3.5} />}
                            </button>
                          </div>
                          {/* title — editable whether or not the task is done */}
                          <TaskTitle value={t.title} done={st === "done"} color={TASK_COLORS[st]}
                            canEdit={perms.manage || (perms.complete && t.assignees.includes(currentUser))}
                            onCommit={(next) => mutTask(cl.id, t.id, (x) => ({ ...x, title: next, titleEdited: true }),
                              `renamed task to "${next}"`)} />
                          {/* RIGHT of task: dates + assignees */}
                          <div className="flex shrink-0 items-end gap-2.5 text-gray-400">
                            <span className="flex flex-col items-start">
                              <span className="text-[8px] font-semibold uppercase tracking-wider text-gray-300">Created</span>
                              <span className="ll-mono text-[10px] leading-tight">{fmtTs2(t.createdAt)}</span>
                            </span>
                            {/* Due reads like Created / Done — plain mono text; the
                                date picker sits invisibly on top so clicking it still edits */}
                            <span className="flex flex-col items-start">
                              <span className="text-[8px] font-semibold uppercase tracking-wider" style={{ color: st === "overdue" ? NEG : "#D1D5DB" }}>Due</span>
                              <span className="relative inline-block">
                                <span className="ll-mono text-[10px] leading-tight" style={{ color: st === "overdue" ? NEG : t.dueDate ? "#6B7280" : "#C3CAD6" }}>{t.dueDate ? fmtDay(t.dueDate) : "\u2014"}</span>
                                {perms.manage && (
                                  <input type="date" value={t.dueDate || ""} title="Set due date" aria-label="Due date"
                                    onChange={(e) => mutTask(cl.id, t.id, (x) => ({ ...x, dueDate: e.target.value || null }), e.target.value ? `set task due date to ${fmtDay(e.target.value)}` : "cleared task due date")}
                                    className="absolute inset-0 w-full cursor-pointer opacity-0" style={{ minWidth: 22 }} />
                                )}
                              </span>
                            </span>
                            <span className="flex flex-col items-start">
                              <span className="text-[8px] font-semibold uppercase tracking-wider" style={{ color: t.completedAt ? POS : "#D1D5DB" }}>Done</span>
                              <span className="ll-mono text-[10px] leading-tight" style={{ color: t.completedAt ? POS : "#C3CAD6" }}>{t.completedAt ? fmtTs2(t.completedAt) : "\u2014"}</span>
                            </span>
                            {/* time the task took, as hours + minutes, in the same column style */}
                            <span className="flex flex-col items-start">
                              <span className="text-[8px] font-semibold uppercase tracking-wider" style={{ color: t.estMinutes ? "#6B7280" : "#D1D5DB" }}>Est. time</span>
                              <TimeSpent minutes={t.estMinutes} canEdit={perms.manage || (perms.complete && t.assignees.includes(currentUser))}
                                onCommit={(mins) => mutTask(cl.id, t.id, (x) => ({ ...x, estMinutes: mins }), mins ? `set time taken to ${fmtMinutes(mins)}` : "cleared time taken")} />
                            </span>
                            <div className="flex -space-x-1.5">
                              {t.assignees.map((a) => (
                                <Ava key={a} name={maskName(a)} size={19} />
                              ))}
                            </div>
                            {perms.manage && <AssignPicker people={people} current={t.assignees}
                              onAdd={(n) => mutTask(cl.id, t.id, (x) => ({ ...x, assignees: [...x.assignees, n] }), `assigned ${n} to "${t.title}"`)}
                              onRemove={(n) => mutTask(cl.id, t.id, (x) => ({ ...x, assignees: x.assignees.filter((y) => y !== n) }), `removed ${n} from "${t.title}"`)} />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {perms.manage && (
                    <div className="mt-1 flex items-center gap-1.5 pl-2">
                      <input value={newTask[cl.id] || ""} onChange={(e) => setNewTask({ ...newTask, [cl.id]: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && addTask(cl.id)}
                        onPaste={(e) => pasteTasks(cl.id, e)}
                        placeholder="Add task… (paste a list to add one task per line)" className="flex-1 rounded-lg border border-dashed border-gray-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-gray-300" />
                      <button onClick={() => addTask(cl.id)} className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-white" style={{ background: accent }}>
                        <Plus size={13} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {perms.manage && (
              <div className="flex items-center gap-1.5">
                <input value={newChecklist} onChange={(e) => setNewChecklist(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addChecklist()}
                  placeholder="Create checklist…" className="flex-1 rounded-xl border border-dashed border-gray-300 px-3 py-2 text-[13px] outline-none focus:border-gray-400" />
                <button onClick={addChecklist} className="flex items-center gap-1 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-white" style={{ background: accent }}>
                  <ListTodo size={14} /> Create Checklist
                </button>
              </div>
            )}
            {record.checklists.length === 0 && !perms.manage && (
              <div className="py-8 text-center text-[13px] text-gray-300">No checklists yet.</div>
            )}
          </div>
        </div>

        {/* ============ RIGHT 30% — comments & activity ============ */}
        <div className="flex w-[30%] flex-col bg-gray-50/60">
          <div className="flex border-b border-gray-100">
            {[["comments", "Comments", MessageSquare], ["activity", "Activity", History]].map(([key, label, Icon]) => (
              <button key={key} onClick={() => setTab(key)}
                className="flex flex-1 items-center justify-center gap-1.5 border-b-2 py-3 text-[12.5px] font-semibold"
                style={tab === key ? { borderColor: accent, color: accent } : { borderColor: "transparent", color: "#9CA3AF" }}>
                <Icon size={14} /> {label}
                {key === "comments" && record.comments.length > 0 && <span className="ll-mono text-[10px]">({record.comments.length})</span>}
              </button>
            ))}
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {tab === "comments" && record.comments.map((c) => (
              <div key={c.id} className="rounded-xl border border-gray-100 bg-white p-3">
                <div className="mb-1 flex items-center gap-2">
                  <Ava name={maskName(c.author)} size={20} />
                  <span className="text-[12px] font-semibold text-gray-800">{maskName(c.author)}</span>
                  <span className="ll-mono ml-auto text-[10px] text-gray-400">{relTime(c.ts)}</span>
                </div>
                <p className="text-[12.5px] leading-relaxed text-gray-600">{c.text}</p>
              </div>
            ))}
            {tab === "comments" && record.comments.length === 0 && (
              <div className="py-6 text-center text-[12px] text-gray-300">No comments yet.</div>
            )}
            {tab === "activity" && record.activity.map((a) => (
              <div key={a.id} className="flex items-start gap-2">
                <Ava name={maskName(a.author)} size={20} />
                <div className="min-w-0 flex-1 text-[12px] leading-snug">
                  <span className="font-semibold text-gray-800">{maskName(a.author)}</span>{" "}
                  <span className="text-gray-500">{a.text}</span>
                  <div className="ll-mono text-[10px] text-gray-400">{relTime(a.ts)}</div>
                </div>
              </div>
            ))}
          </div>
          {tab === "comments" && (
            <div className="border-t border-gray-100 p-3">
              {mayComment ? (
                <div className="flex items-end gap-1.5">
                  <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addComment(); } }}
                    placeholder="Write a comment…" className="flex-1 resize-none rounded-xl border border-gray-200 bg-white px-3 py-2 text-[12.5px] outline-none focus:border-gray-300" />
                  <button onClick={addComment} disabled={!comment.trim()}
                    className="rounded-xl px-3 py-2 text-[12px] font-semibold text-white disabled:opacity-40" style={{ background: accent }}>Send</button>
                </div>
              ) : (
                <div className="rounded-xl bg-gray-100 px-3 py-2 text-center text-[11px] text-gray-400">
                  Only assignees of this record can comment.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---- record list + create ---- */
export function WikiView({ project, onUpdate, canEdit, accent, log }) {
  const wiki = project.wiki || { text: "", updatedAt: null };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(wiki.text);
  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="ll-display text-[15px] font-semibold">Project Wiki</div>
          <div className="text-[11px] text-gray-400">Everything the team should know about this project{wiki.updatedAt ? ` \u00b7 updated ${relTime(wiki.updatedAt)}` : ""}. **bold**, *italic* and links render automatically.</div>
        </div>
        {canEdit && (editing ? (
          <div className="flex gap-1.5">
            <button onClick={() => setEditing(false)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-medium text-gray-500">Cancel</button>
            <button onClick={() => { onUpdate({ wiki: { text: draft, updatedAt: Date.now() } }); setEditing(false); log?.("Updated project wiki", project.name); }}
              className="rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-white" style={{ background: accent }}>Save wiki</button>
          </div>
        ) : (
          <button onClick={() => { setDraft(wiki.text); setEditing(true); }}
            className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[12px] font-semibold" style={{ borderColor: accent, color: accent }}>
            <Settings2 size={12} /> Edit wiki
          </button>
        ))}
      </div>
      {editing ? (
        <textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} rows={14}
          placeholder={"# What is this project?\nGoals, target keywords, brand voice, login notes, do's & don'ts\u2026"}
          className={inputCls + " ll-mono resize-y text-[12.5px] leading-relaxed"} />
      ) : wiki.text ? (
        <div className="space-y-2.5 text-[13px] leading-relaxed text-gray-700">
          {wiki.text.split(/\n{2,}/).map((para, i) => <p key={i}>{inlineFmt(para, "w" + i)}</p>)}
        </div>
      ) : (
        <div className="py-10 text-center text-[12.5px] text-gray-300">No wiki yet {canEdit ? "\u2014 click Edit wiki to describe this project for your team." : "."}</div>
      )}
    </Card>
  );
}

/* ---- time taken on a task: hours + minutes --------------------------
   Stored as one number (minutes) so totals are trivial to add up later;
   shown as a compact hh:mm that reads like the date columns beside it and
   opens a picker (hours grid + 5-minute steps). 00:00 means "not recorded". */
export const fmtMinutes = (mins) => {
  const m = Math.max(0, Math.round(+mins || 0));
  if (!m) return "\u2014";
  const h = Math.floor(m / 60), r = m % 60;
  return h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m`;
};
function TimeSpent({ minutes, canEdit, onCommit, size = 10, align = "right" }) {
  const total = Math.max(0, Math.round(+minutes || 0));
  const h = Math.floor(total / 60), m = total % 60;
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const label = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const color = total ? "#6B7280" : "#C3CAD6";
  const set = (hh, mm) => { const next = hh * 60 + mm; if (next !== total) onCommit(next || null); };
  const cell = (on) => "ll-mono flex h-7 w-7 items-center justify-center rounded-lg text-[11.5px] " + (on ? "bg-sky-100 font-bold text-sky-600" : "bg-gray-50 text-gray-700 hover:bg-gray-100");
  if (!canEdit) return <span className="ll-mono leading-tight" style={{ fontSize: size, color }}>{label}</span>;
  return (
    <span ref={ref} className="relative inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} title="Set time taken" aria-label="Time taken"
        className="ll-mono rounded px-0.5 leading-tight hover:bg-gray-100" style={{ fontSize: size, color }}>{label}</button>
      {open && (
        <div className={"absolute top-full z-30 mt-1 w-[320px] rounded-xl border border-gray-200 bg-white p-3 text-left shadow-xl " + (align === "left" ? "left-0" : "right-0")}
          onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex gap-3">
            <div className="flex-1">
              <div className="mb-1.5 text-[11px] font-medium text-gray-500">Hours</div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 24 }, (_, i) => <button key={i} type="button" onClick={() => set(i, m)} className={cell(i === h)}>{i}</button>)}
              </div>
            </div>
            <div className="ll-display self-center text-[16px] font-bold text-gray-400">:</div>
            <div className="w-[116px]">
              <div className="mb-1.5 text-[11px] font-medium text-gray-500">Minutes</div>
              <div className="grid grid-cols-3 gap-1">
                {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((v) => <button key={v} type="button" onClick={() => set(h, v)} className={cell(v === m)}>{String(v).padStart(2, "0")}</button>)}
              </div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <button type="button" onClick={() => { onCommit(null); setOpen(false); }} className="text-[11px] text-gray-400 hover:text-red-500">Clear</button>
            <span className="ll-mono text-[12px] font-semibold text-gray-700">{label}</span>
            <button type="button" onClick={() => setOpen(false)} className="text-[11px] font-semibold text-gray-500 hover:text-gray-800">Close</button>
          </div>
        </div>
      )}
    </span>
  );
}

/* per-project chat: everyone assigned to the project (agency team + client)
   shares one thread; names follow the same masking wall as records */
export const chatUnreadCount = (project, user) =>
  (project?.chatMsgs || []).filter((m) => m.author !== user && m.ts > ((project?.chatReads || {})[user] || 0)).length;

export function ChatView({ project, currentUser, canWrite = true, accent, onUpdate, maskName = (n) => n, mentionables = [], chatThread = null }) {
  const msgs = project.chatMsgs || [];
  /* every action goes out through the chat lane (instant, no autosave
     banner) as well as into local state; chatThread identifies the channel */
  /* opening the thread (or receiving messages while it's open) marks it read */
  useEffect(() => {
    const last = msgs[msgs.length - 1];
    if (last && ((project.chatReads || {})[currentUser] || 0) < last.ts) {
      if (chatThread) chatRead(chatThread);
      onUpdate((pr) => ({ chatReads: { ...(pr.chatReads || {}), [currentUser]: Date.now() } }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs.length]);
  const send = (text, replyTo) => {
    const now = Date.now();
    const msg = { id: newMsgId("cm"), ts: now, author: currentUser, text, replyTo: replyTo || null };
    if (chatThread) chatSend(chatThread, msg);
    onUpdate((pr) => ({
      chatMsgs: capMsgs([...(pr.chatMsgs || []), msg]),
      chatReads: { ...(pr.chatReads || {}), [currentUser]: now },
    }));
  };
  const react = (msgId, emoji) => {
    if (chatThread) chatReact(chatThread, msgId, emoji);
    onUpdate((pr) => ({ chatMsgs: (pr.chatMsgs || []).map((m) => (m.id === msgId ? { ...toggleReaction(m, emoji, currentUser), rts: Date.now() } : m)) }));
  };
  return (
    <Card className="flex flex-col overflow-hidden p-0" style={{ minHeight: 460 }}>
      <div className="border-b border-gray-100 px-5 py-3.5">
        <div className="ll-display flex items-center gap-2 text-[15px] font-semibold"><MessageSquare size={15} style={{ color: accent }} /> Project chat</div>
        <div className="text-[11px] text-gray-400">Everyone assigned to {project.name} — agency team and client — shares this thread. Hover a message to react, right-click to reply.</div>
      </div>
      <MessageThread msgs={msgs} me={currentUser} accent={accent} canWrite={canWrite} onSend={send} onReact={react} maskName={maskName} mentionables={mentionables} reads={project.chatReads || {}} thread={chatThread} />
    </Card>
  );
}

export function ProjectManagementView({ project, people, perms, currentUser, accent, onUpdate, log, maskName = (n) => n, canChat = true, initialOpenId = null, jumpKey = 0,
  templates = null, onSaveTemplate = null, onDeleteTemplate = null, meetingsUser = null, chatThread = null }) {
  const records = project.records || [];
  /* board lists (kanban columns) — every record belongs to one; the same
     columns are mirrored across the All/Open/Overdue/Completed filters */
  const lists = project.lists && project.lists.length ? project.lists : [{ id: "list-default", name: "Records" }];
  const listIdOf = (r) => (lists.some((l) => l.id === r.listId) ? r.listId : lists[0].id);
  /* Records and lists are ALSO written by the Optimization Studio's automatic
     work log (applyOptWork) and by the monthly-record backfill. Computing a new
     array from the `records` captured in this render and posting it wholesale
     silently discards whatever those wrote in between — one tool undoing
     another's work. Every writer below therefore derives from the CURRENT
     project inside the updater instead. */
  const setLists = (fn) => onUpdate((p) => ({ lists: typeof fn === "function" ? fn(p.lists || []) : fn }));
  const [newListName, setNewListName] = useState("");
  const [cardDraft, setCardDraft] = useState({});   // listId -> draft name for the inline "+ Add record"
  const [dragOver, setDragOver] = useState(null);
  const [listMenu, setListMenu] = useState(null);
  const [pmTab, setPmTab] = useState("records");
  const [openId, setOpenId] = useState(null);
  /* deep link from My assignments: land on the records tab with the record open */
  useEffect(() => {
    if (initialOpenId) { setPmTab("records"); setOpenId(initialOpenId); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpKey]);
  const [filter, setFilter] = useState("All");
  const [newName, setNewName] = useState("");

  const setRecords = (fn) => onUpdate((p) => ({ records: typeof fn === "function" ? fn(p.records || []) : fn }));
  const patchRecord = (id, patch2) => setRecords((recs) => recs.map((r) => (r.id === id ? { ...r, ...patch2, updatedAt: Date.now() } : r)));
  const createRecord = (listId, name) => {
    const nm = (name ?? newName).trim(); if (!nm) return;
    const rec = {
      id: "r" + Date.now(), name: nm, listId: listId || lists[0].id,
      createdAt: Date.now(), updatedAt: Date.now(), dueDate: null, completedAt: null,
      assignees: [currentUser], checklists: [], comments: [],
      activity: [{ id: "pa" + Date.now(), ts: Date.now(), author: currentUser, text: "created this record" }],
    };
    setRecords((recs) => [rec, ...recs]);
    log?.("Created record", `${nm} (${project.name})`);
    setNewName(""); setOpenId(rec.id);
  };
  const addList = () => {
    const nm = newListName.trim(); if (!nm) return;
    setLists((ls) => [...ls, { id: "list" + Date.now(), name: nm }]);
    setNewListName("");
    log?.("Created list", `${nm} (${project.name})`);
  };
  /* import a company-wide record template into this project (fresh ids, clean state) */
  const importTemplate = (tpl, listId) => {
    const now = Date.now();
    const rec = {
      id: "r" + now, name: tpl.name, listId: listId || lists[0].id,
      createdAt: now, updatedAt: now, dueDate: null, completedAt: null,
      assignees: [], comments: [],
      checklists: (tpl.checklists || []).map((cl, i) => ({
        id: "cl" + now + i, name: cl.name,
        tasks: (cl.tasks || []).map((t, j) => ({ id: "t" + now + i + "_" + j, title: t.title, createdAt: now, dueDate: null, completedAt: null, assignees: [] })),
      })),
      activity: [{ id: "pa" + now, ts: now, author: currentUser, text: `imported from record template "${tpl.name}"` }],
    };
    setRecords((recs) => [rec, ...recs]);
    log?.("Imported record template", `${tpl.name} → ${project.name}`);
    setOpenId(rec.id);
  };

  const FILTERS = ["All", "Open", "Overdue", "Completed"];
  const stateOf = { done: "Completed", overdue: "Overdue", open: "Open" };
  const rows = records.filter((r) => filter === "All" || stateOf[recordState(r)] === filter);
  const openRecord = records.find((r) => r.id === openId);

  const STATE_CHIP = {
    done: { bg: "#DCFCE7", fg: "#166534", label: "Completed" },
    overdue: { bg: "#FEE2E2", fg: "#991B1B", label: "Overdue" },
    open: { bg: "#F1F5F9", fg: "#475569", label: "In progress" },
  };

  return (
    <div className="ll-fade space-y-4">
      {/* PM top bar */}
      <div className="flex gap-1.5">
        {[["records", "Work Records", ListTodo], ...(templates ? [["templates", "Record Templates", Copy]] : []), ...(meetingsUser ? [["meetings", "Meeting notes", Calendar]] : []), ["wiki", "Wiki", FileTextIcon], ...(canChat ? [["chat", "Chat", MessageSquare]] : [])].map(([key, label, Icon]) => (
          <button key={key} onClick={() => setPmTab(key)}
            className="flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold"
            style={pmTab === key ? { background: accent + "10", borderColor: accent, color: accent } : { background: "var(--chip-bg, #fff)", borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)" }}>
            <Icon size={13} /> {label}
            {key === "chat" && pmTab !== "chat" && chatUnreadCount(project, currentUser) > 0 && (
              <span className="ll-mono rounded-full px-1.5 text-[10px] font-bold" style={{ background: accent, color: "#fff" }}>{chatUnreadCount(project, currentUser)}</span>
            )}
          </button>
        ))}
      </div>
      {pmTab === "meetings" && meetingsUser && (
        <MeetingNotesTab project={project} user={meetingsUser} accent={accent} onUpdate={onUpdate} people={people} />
      )}
      {pmTab === "wiki" && <WikiView project={project} onUpdate={onUpdate} canEdit={perms.manage} accent={accent} log={log} />}
      {pmTab === "chat" && canChat && <ChatView project={project} currentUser={currentUser} canWrite={perms.comment !== false} accent={accent} onUpdate={onUpdate} maskName={maskName} mentionables={people.map((p2) => p2.name)} chatThread={chatThread} />}
      {pmTab === "records" && (<>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const n = f === "All" ? records.length : records.filter((r) => stateOf[recordState(r)] === f).length;
          return (
            <button key={f} onClick={() => setFilter(f)}
              className="rounded-full border px-3 py-1.5 text-[12.5px] font-medium"
              style={filter === f ? { background: accent, borderColor: accent, color: "#fff" } : { borderColor: "#E5E7EB", color: "var(--chip-fg, #4B5563)", background: "var(--chip-bg, #fff)" }}>
              {f} <span className="ll-mono opacity-70">({n})</span>
            </button>
          );
        })}
        <span className="ml-auto text-[10.5px] text-gray-400">Drag cards between lists · every list appears in all four views</span>
      </div>

      {/* board: one column per list, cards filtered by the active view */}
      <div className="flex items-start gap-3 overflow-x-auto pb-2">
        {lists.map((list) => {
          /* newest record on top. Array order is not reliable: a union merge
             keeps the server's order and appends anything this tab added, so
             a record created a minute ago used to land at the bottom. */
          const cards = rows.filter((r) => listIdOf(r) === list.id).sort((a, b) => (+b.createdAt || 0) - (+a.createdAt || 0));
          const allCount = records.filter((r) => listIdOf(r) === list.id).length;
          return (
            <div key={list.id}
              onDragOver={(e) => { if (perms.manage) { e.preventDefault(); setDragOver(list.id); } }}
              onDragLeave={() => setDragOver((d) => (d === list.id ? null : d))}
              onDrop={(e) => {
                e.preventDefault(); setDragOver(null);
                const id = e.dataTransfer.getData("text/plain");
                const rec = records.find((r) => r.id === id);
                if (rec && listIdOf(rec) !== list.id) { patchRecord(id, { listId: list.id }); log?.("Moved record", `${rec.name} → ${list.name}`); }
              }}
              className="w-72 shrink-0 rounded-2xl border p-2"
              style={dragOver === list.id ? { borderColor: accent, background: accent + "0A" } : { borderColor: "#F3F4F6", background: "var(--chip-bg, #F8FAFC)" }}>
              <div className="relative mb-1.5 flex items-center gap-1.5 px-1.5 pt-1">
                <span className="ll-mono rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-500">{allCount}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-gray-800">{list.name}</span>
                {perms.create && (
                  <button title="Add record to this list" onClick={() => setCardDraft({ ...cardDraft, [list.id]: cardDraft[list.id] ?? "" })}
                    className="rounded-md p-1 text-gray-400 hover:bg-white hover:text-gray-600"><Plus size={13} /></button>
                )}
                {perms.manage && (
                  <button onClick={() => setListMenu(listMenu === list.id ? null : list.id)} className="rounded-md p-1 text-gray-400 hover:bg-white hover:text-gray-600">⋯</button>
                )}
                {listMenu === list.id && (
                  <div className="absolute right-0 top-7 z-20 w-44 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-xl">
                    <button onClick={async () => { const nm = await askInput({ title: "Rename list", message: "List name:", value: list.name, confirmLabel: "Rename" }); if (nm?.trim()) setLists((ls) => ls.map((l) => (l.id === list.id ? { ...l, name: nm.trim() } : l))); setListMenu(null); }}
                      className="block w-full px-3 py-1.5 text-left text-[12px] text-gray-700 hover:bg-gray-50">Rename list</button>
                    <button disabled={lists.length === 1}
                      onClick={async () => {
                        if (!await askConfirm({ title: "Delete list?", message: `Delete list "${list.name}"?`, note: `Its records move to "${lists[0].id === list.id ? lists[1]?.name : lists[0].name}".`, confirmLabel: "Yes, delete", danger: true })) return;
                        const fallback = (lists[0].id === list.id ? lists[1] : lists[0]).id;
                        setRecords((recs) => recs.map((r) => (listIdOf(r) === list.id ? { ...r, listId: fallback } : r)));
                        setLists((ls) => ls.filter((l) => l.id !== list.id));
                        setListMenu(null);
                      }}
                      className="block w-full px-3 py-1.5 text-left text-[12px] text-red-500 hover:bg-red-50 disabled:opacity-40">Delete list</button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {cards.map((r) => {
                  const st = recordState(r);
                  const chip = STATE_CHIP[st];
                  const done = flatTasks(r).filter((t) => t.completedAt).length;
                  const total = flatTasks(r).length;
                  const overdueN = flatTasks(r).filter((t) => taskState(t) === "overdue").length;
                  return (
                    <div key={r.id} draggable={perms.manage}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", r.id)}
                      onClick={() => setOpenId(r.id)}
                      className="cursor-pointer rounded-xl border border-gray-100 bg-white p-3 shadow-sm transition-shadow hover:shadow-md">
                      <div className="mb-1.5 flex items-start gap-2">
                        {perms.complete && (
                          <button title={r.completedAt ? "Reopen record" : "Mark as complete"}
                            onClick={(e) => { e.stopPropagation(); patchRecord(r.id, { completedAt: r.completedAt ? null : Date.now() }); log?.(r.completedAt ? "Reopened record" : "Completed record", r.name); }}
                            className="mt-0.5 shrink-0" style={{ color: r.completedAt ? POS : "#CBD5E1" }}>
                            <CheckCircle2 size={16} strokeWidth={r.completedAt ? 2.5 : 2} fill={r.completedAt ? "#DCFCE7" : "none"} />
                          </button>
                        )}
                        <span className={"min-w-0 flex-1 text-[13px] font-semibold leading-snug " + (r.completedAt ? "text-gray-400 line-through" : "text-gray-800")}>{r.name}</span>
                        {r.auto && <span title="Created & filled automatically from Optimization Studio work" className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-violet-700">Auto</span>}
                        <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide" style={{ background: chip.bg, color: chip.fg }}>{chip.label}</span>
                      </div>
                      <div className="flex items-center gap-2 pl-6 text-[10.5px] text-gray-400">
                        {r.dueDate && <span className="ll-mono flex items-center gap-1" style={{ color: st === "overdue" ? NEG : undefined }}><Calendar size={10} /> {fmtDay(r.dueDate)}</span>}
                        {total > 0 && <span className="ll-mono flex items-center gap-0.5"><ListTodo size={10} /> {done}/{total}</span>}
                        {overdueN > 0 && !r.completedAt && <span className="ll-mono font-bold" style={{ color: NEG }}>{overdueN} overdue</span>}
                        <span className="ml-auto flex -space-x-1">{r.assignees.slice(0, 3).map((a) => <Ava key={a} name={maskName(a)} size={16} />)}</span>
                      </div>
                    </div>
                  );
                })}
                {cards.length === 0 && <div className="rounded-xl border border-dashed border-gray-200 py-5 text-center text-[10.5px] text-gray-300">{filter === "All" ? "No records — add one below" : `No ${filter.toLowerCase()} records here`}</div>}
              </div>

              {perms.create && (cardDraft[list.id] !== undefined ? (
                <div className="mt-2 space-y-1">
                  <input autoFocus value={cardDraft[list.id]} onChange={(e) => setCardDraft({ ...cardDraft, [list.id]: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && cardDraft[list.id].trim()) { createRecord(list.id, cardDraft[list.id]); setCardDraft(({ [list.id]: _, ...rest }) => rest); }
                      if (e.key === "Escape") setCardDraft(({ [list.id]: _, ...rest }) => rest);
                    }}
                    placeholder="Record name… (Enter to add)" className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[12px]" />
                </div>
              ) : (
                <button onClick={() => setCardDraft({ ...cardDraft, [list.id]: "" })}
                  className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-gray-200 py-1.5 text-[11.5px] font-medium text-gray-400 hover:border-gray-300 hover:text-gray-600">
                  <Plus size={12} /> Add record
                </button>
              ))}
            </div>
          );
        })}

        {perms.manage && (
          <div className="w-64 shrink-0 rounded-2xl border border-dashed border-gray-200 p-2">
            <input value={newListName} onChange={(e) => setNewListName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addList()}
              placeholder="+ Add list…" className="w-full rounded-lg border-0 bg-transparent px-2 py-1.5 text-[12.5px] font-semibold outline-none" />
            {newListName.trim() && (
              <button onClick={addList} className="mt-1 w-full rounded-lg py-1.5 text-[11.5px] font-bold text-white" style={{ background: accent }}>Create list</button>
            )}
          </div>
        )}
      </div>
      </>)}

      {pmTab === "templates" && templates && (
        <div className="space-y-3">
          <div className="rounded-lg bg-gray-50 p-3 text-[11.5px] leading-relaxed text-gray-500">
            Record templates are shared across <b>every project</b> — save any record as a template from inside the
            record window, then import it here (fresh checklists, no assignees or dates).
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((tpl) => {
              const nTasks = (tpl.checklists || []).reduce((n, c) => n + (c.tasks || []).length, 0);
              return (
                <Card key={tpl.id} className="p-4">
                  <div className="ll-display text-[13.5px] font-semibold text-gray-800">{tpl.name}</div>
                  <div className="mt-0.5 text-[10.5px] text-gray-400">{(tpl.checklists || []).length} checklist(s) · {nTasks} task(s) · from {tpl.fromProject || "—"} · {relTime(tpl.savedAt)}</div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    {perms.create && (
                      <select defaultValue={lists[0].id} id={"tplsel-" + tpl.id} className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-600">
                        {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    )}
                    {perms.create && (
                      <button onClick={() => importTemplate(tpl, document.getElementById("tplsel-" + tpl.id)?.value)}
                        className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white" style={{ background: accent }}>Import</button>
                    )}
                    {perms.admin && onDeleteTemplate && (
                      <button onClick={async () => { if (await askConfirm({ title: "Delete template?", message: `Delete template "${tpl.name}" for all projects?`, confirmLabel: "Yes, delete", danger: true })) onDeleteTemplate(tpl.id); }}
                        title="Delete template" className="shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-300 hover:text-red-500"><Trash2 size={12} /></button>
                    )}
                  </div>
                </Card>
              );
            })}
            {templates.length === 0 && (
              <Card className="col-span-full p-10 text-center text-[12.5px] text-gray-400">
                No record templates yet — open any record and hit <b>Save as template</b> to make its structure reusable everywhere.
              </Card>
            )}
          </div>
        </div>
      )}
      {openRecord && (
        <RecordWindow record={openRecord} people={people} perms={perms} currentUser={currentUser} accent={accent} maskName={maskName}
          alreadyTemplate={!!openRecord.templateId && (templates || []).some((t) => t.id === openRecord.templateId)}
          onSaveTemplate={onSaveTemplate ? (tpl) => {
            onSaveTemplate({ ...tpl, fromProject: project.name });
            // remember the link so the button disables (and re-enables if the template is deleted)
            setRecords((recs) => recs.map((r) => (r.id === openRecord.id ? { ...r, templateId: tpl.id } : r)));
            log?.("Saved record template", tpl.name);
          } : null}
          onPatch={(patch) => setRecords((recs) => recs.map((r) => (r.id === openRecord.id ? { ...r, ...(typeof patch === "function" ? patch(r) : patch) } : r)))}
          onDelete={async () => { if (!await askDelete(`the record "${openRecord.name}"`)) return; setRecords((recs) => recs.filter((r) => r.id !== openRecord.id)); log?.("Deleted record", openRecord.name); }}
          onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}


/* ================================================================
   PROJECT OPTIMIZATION — connect & publish to GBP, Website, Social
   (modeled on Search Atlas / OTTO techniques)
   ----------------------------------------------------------------
   PRODUCTION INTEGRATION MAP:
   • GBP — Google OAuth (scope: business.manage) → Business
     Information API `locations.patch` with updateMask for phone /
     website / hours / description / serviceItems; `localPosts.create`
     for updates, offers (with coupon/redeem), events; `media.create`
     for photos. Business NAME + CATEGORIES intentionally locked in
     this UI (frequent edits trigger re-verification / suspensions).
   • Website — WordPress: native plugin or Application Passwords →
     REST API (`/wp/v2/pages`, `/wp/v2/posts`, `/wp/v2/media`) with
     two-way sync. Webflow: OAuth → Data API v2 (pages + CMS items,
     then publish site). Custom-coded: the OTTO-pixel technique — a
     small JS snippet in <head> fetches your saved edits from your
     API and applies meta/heads/alt client-side at render time; a
     Cloudflare Worker variant applies them at the edge (server-side)
     so crawlers always see the optimized HTML.
   • Social — Meta Graph API (FB Page + IG Business publish),
     LinkedIn Community Mgmt API, X API v2, YouTube Data API,
     TikTok Content Posting API, Pinterest API. All via OAuth; store
     refresh tokens server-side, never in the browser.
   • Scheduling — one cron worker scans `publishAt <= now` across
     gbp.posts / website.blogs / social.posts and dispatches.
   ================================================================ */
