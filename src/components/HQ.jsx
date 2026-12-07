import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import {
  Activity, AlertTriangle, ArrowRight, Building2, Check, Clock, Cpu, ExternalLink, FileText, Globe, Inbox,
  ListChecks, Mail, PenLine, Phone, Radar, RefreshCw, Search, ShieldCheck, Trophy, Users, X,
} from "lucide-react";
import { auth } from "../lib/cloud.js";
import { ORDER, TEAM } from "../lib/agents.js";
import { sampleSnapshot } from "../lib/hqSample.js";
import { ask, toast } from "../lib/notify.js";
import { AgentAvatar, TeamCharter } from "./Agents.jsx";

const call = (name, data) => httpsCallable(getFunctions(auth.app, "us-central1"), name)(data).then((r) => r.data);

const TABS = [
  { id: "command", label: "Command", icon: Radar },
  { id: "approvals", label: "Approvals", icon: Inbox },
  { id: "tasks", label: "Tasks", icon: ListChecks },
  { id: "prospects", label: "Prospects", icon: Building2 },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "team", label: "Team", icon: Users },
];

const KIND_LABEL = {
  outreach_email: "Intro email", follow_up: "Follow-up", enquiry_reply: "Enquiry reply", client_update: "Client update",
  invoice_reminder: "Invoice reminder", quotation: "Quotation", meeting: "Meeting", onboarding: "Onboarding brief",
  social_post: "Social post", scope_change: "Scope change", other: "Other",
};
const SERVICE_LABEL = {
  ai_agent: "AI agent", automation: "Automation", web_app: "Web app", website: "Website", crm_erp_dashboard: "CRM / dashboard",
  booking_system: "Booking system", ecommerce: "E-commerce", mobile_app: "Mobile app", seo_content: "SEO content",
};
const TASK_COLUMNS = [
  { id: "queued", label: "Pending" },
  { id: "running", label: "In progress" },
  { id: "awaiting_approval", label: "Awaiting approval" },
  { id: "done", label: "Completed" },
  { id: "failed", label: "Failed" },
];
const STAGES = ["new", "drafted", "contacted", "replied", "meeting", "won", "lost", "not-a-fit", "opted-out"];

const agentName = (id) => (TEAM[id]?.name ?? (id === "human" ? "You" : id));
function since(iso) {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

// Active = ran in the last 30 min; Idle = within a day; Offline = nothing for a day (Mac asleep?).
export function agentStatus(runs, agent, now = Date.now()) {
  const mine = runs.filter((r) => r.agent === agent).sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
  const last = mine[0];
  if (!last) return { state: "offline", label: "Not started", last: null };
  const age = (now - new Date(last.started_at).getTime()) / 60000;
  if (last.ok === false && age < 24 * 60) return { state: "error", label: "Needs attention", last };
  if (age <= 30) return { state: "active", label: "Active", last };
  if (age <= 24 * 60) return { state: "idle", label: "Idle", last };
  return { state: "offline", label: "Offline", last };
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return now;
}

export default function AgentHQ() {
  const [tab, setTab] = useState("command");
  const [snap, setSnap] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sample, setSample] = useState(false);

  const load = useCallback(async () => {
    if (sample) { setSnap(sampleSnapshot()); setLoading(false); return; }
    setLoading(true);
    try { setSnap(await call("hqSnapshot")); setError(""); }
    catch (err) { setError(err?.message || "Agent HQ could not load."); }
    finally { setLoading(false); }
  }, [sample]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const data = snap ?? { approvals: [], tasks: [], runs: [], events: [], reports: [], prospects: [], scores: [], pages: [] };
  const pending = data.approvals.filter((a) => ["pending", "failed"].includes(a.status));
  const counts = { approvals: pending.length, tasks: data.tasks.filter((t) => ["queued", "running", "awaiting_approval"].includes(t.status)).length };

  return (
    <div className="hq">
      <nav className="hq-tabs" aria-label="Agent HQ sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={`hq-tab${tab === id ? " on" : ""}`} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}>
            <Icon size={14} /> {label}
            {counts[id] ? <span className="hq-count">{counts[id]}</span> : null}
          </button>
        ))}
        <span className="hq-tabs-gap" />
        {snap?.sample && <span className="hq-sample-pill">Sample data</span>}
        <button type="button" className="hq-icon-btn" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={14} className={loading ? "hq-spin" : ""} /></button>
      </nav>

      {error && !sample && (
        <div className="hq-setup card">
          <AlertTriangle size={18} />
          <div>
            <strong>Live agent data isn't connected yet.</strong>
            <p>HQ reads the agents through the workspace's Firebase functions (hqSnapshot). Deploy them and set the two HQ secrets, as described in agents/README.md. ({error})</p>
            <button type="button" className="btn" onClick={() => { setSample(true); setError(""); }}>Preview with sample data</button>
          </div>
        </div>
      )}
      {sample && <button type="button" className="hq-link" onClick={() => { setSample(false); setSnap(null); }}>Leave sample data and load live data</button>}

      {tab === "command" && <Command data={data} pending={pending} go={setTab} />}
      {tab === "approvals" && <Approvals data={data} reload={load} sample={Boolean(snap?.sample)} />}
      {tab === "tasks" && <Tasks tasks={data.tasks} />}
      {tab === "prospects" && <Prospects data={data} reload={load} sample={Boolean(snap?.sample)} />}
      {tab === "reports" && <Reports reports={data.reports} />}
      {tab === "team" && <TeamCharter />}
    </div>
  );
}

/* ---------------- Command: the Jarvis-style overview ---------------- */
function Command({ data, pending, go }) {
  const now = useClock();
  const dayAgo = Date.now() - 86400_000;
  const weekAgo = Date.now() - 7 * 86400_000;
  const failed24 = data.runs.filter((r) => r.ok === false && new Date(r.started_at).getTime() > dayAgo).length
    + data.tasks.filter((t) => t.status === "failed" && new Date(t.finished_at ?? t.created_at).getTime() > dayAgo).length;
  const prospectsWeek = data.prospects.filter((p) => new Date(p.created_at).getTime() > weekAgo).length;
  const won = data.prospects.filter((p) => p.status === "won").length;
  const inFlight = data.tasks.filter((t) => ["queued", "running", "awaiting_approval"].includes(t.status)).length;
  const jobs = latestJobs(data.runs);

  return (
    <>
      <section className="hq-room" aria-label="Agent command room">
        <div className="hq-grid-lines" aria-hidden="true" />
        <div className="hq-arc" aria-hidden="true" />
        <header className="hq-brand">
          <span className="hq-mark" aria-hidden="true">A</span>
          <div>
            <h1>Alphacentauric HQ</h1>
            <p>Build · Automate · Scale</p>
          </div>
          <time className="hq-clock" dateTime={now.toISOString()}>
            {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            <small>{now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}</small>
          </time>
        </header>

        <div className="hq-stations">
          {ORDER.map((id) => <Station key={id} id={id} data={data} />)}
        </div>

        <div className="hq-readouts">
          <Readout label="Waiting for you" value={pending.length} tone={pending.length ? "warn" : "ok"} onClick={() => go("approvals")} />
          <Readout label="Tasks in flight" value={inFlight} onClick={() => go("tasks")} />
          <Readout label="Failures, 24 h" value={failed24} tone={failed24 ? "bad" : "ok"} onClick={() => go("tasks")} />
          <Readout label="Prospects, 7 days" value={prospectsWeek} onClick={() => go("prospects")} />
          <Readout label="Clients won" value={won} onClick={() => go("prospects")} />
        </div>
      </section>

      <div className="hq-panels">
        <section className="card hq-panel">
          <h2><Inbox size={15} /> Waiting for your decision</h2>
          {pending.length === 0 && <p className="hq-empty">Nothing waiting. Agents only send after you approve.</p>}
          {pending.slice(0, 4).map((a) => (
            <button key={a.id} type="button" className="hq-row" onClick={() => go("approvals")}>
              <AgentAvatar agent={a.agent} size={26} />
              <span className="hq-row-main"><strong>{a.title}</strong><small>{KIND_LABEL[a.kind] ?? a.kind} · {since(a.created_at)}</small></span>
              {a.status === "failed" ? <span className="hq-pill bad">Failed</span> : <ArrowRight size={14} />}
            </button>
          ))}
        </section>

        <section className="card hq-panel">
          <h2><Activity size={15} /> Live feed</h2>
          {data.events.length === 0 && <p className="hq-empty">No activity yet. Start the agents on your Mac (agents/README.md).</p>}
          <ol className="hq-feed">
            {data.events.slice(0, 9).map((e) => (
              <li key={e.id}>
                {TEAM[e.agent] ? <AgentAvatar agent={e.agent} size={20} /> : <span className="hq-you-dot">You</span>}
                <span>{e.summary}</span>
                <time>{since(e.created_at)}</time>
              </li>
            ))}
          </ol>
        </section>

        <section className="card hq-panel">
          <h2><Cpu size={15} /> System health</h2>
          {jobs.length === 0 && <p className="hq-empty">No runs recorded yet.</p>}
          <table className="hq-table">
            <tbody>
              {jobs.map((r) => (
                <tr key={`${r.agent}.${r.job}`}>
                  <td><AgentAvatar agent={r.agent} size={18} /> {agentName(r.agent)}</td>
                  <td>{r.job.replace(/_/g, " ")}</td>
                  <td>{since(r.started_at)}</td>
                  <td>{r.ok === false ? <span className="hq-pill bad" title={r.error ?? ""}>Error</span> : r.ok ? <span className="hq-pill ok">OK</span> : <span className="hq-pill">Running</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hq-foot"><ShieldCheck size={12} /> Agents run on your Mac. If it sleeps, they pause and catch up when it wakes.</p>
        </section>
      </div>
    </>
  );
}

function latestJobs(runs) {
  const map = new Map();
  for (const r of [...runs].sort((a, b) => (a.started_at < b.started_at ? 1 : -1))) {
    const k = `${r.agent}.${r.job}`;
    if (!map.has(k)) map.set(k, r);
  }
  return [...map.values()];
}

function Station({ id, data }) {
  const a = TEAM[id];
  const s = agentStatus(data.runs, id);
  const working = data.tasks.find((t) => t.to_agent === id && t.status === "running");
  const lastEvent = data.events.find((e) => e.agent === id);
  const doing = working ? `Working on: ${working.kind.replace(/_/g, " ")}` : lastEvent?.summary ?? "No activity yet";
  return (
    <article className={`hq-station ${s.state}`}>
      <div className="hq-halo"><img src={a.avatar} alt={`${a.name}, ${a.animal.toLowerCase()}`} /></div>
      <div className="hq-station-card">
        <div className="hq-station-head">
          <strong>{a.name}</strong>
          <span className={`hq-status ${s.state}`}><i />{s.label}</span>
        </div>
        <span className="hq-station-role">{a.title}</span>
        <p>{doing}</p>
        <small>Last run {since(s.last?.started_at)}</small>
      </div>
    </article>
  );
}

function Readout({ label, value, tone = "", onClick }) {
  return (
    <button type="button" className={`hq-readout ${tone}`} onClick={onClick}>
      <span className="hq-readout-value">{value}</span>
      <span className="hq-readout-label">{label}</span>
    </button>
  );
}

/* ---------------- Approvals ---------------- */
function Approvals({ data, reload, sample }) {
  const [filter, setFilter] = useState("waiting");
  const list = data.approvals.filter((a) => (filter === "waiting" ? ["pending", "failed"].includes(a.status) : filter === "changes" ? a.status === "changes_requested" : !["pending", "failed", "changes_requested"].includes(a.status)));
  const [openId, setOpenId] = useState(null);
  const open = list.find((a) => a.id === openId) ?? list[0] ?? null;
  return (
    <div className="hq-split">
      <section className="card hq-list">
        <div className="hq-seg">
          {[["waiting", "Waiting"], ["changes", "With agent"], ["done", "Decided"]].map(([id, l]) => (
            <button key={id} type="button" className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{l}</button>
          ))}
        </div>
        {list.length === 0 && <p className="hq-empty">Nothing here.</p>}
        {list.map((a) => (
          <button key={a.id} type="button" className={`hq-row${open?.id === a.id ? " on" : ""}`} onClick={() => setOpenId(a.id)}>
            <AgentAvatar agent={a.agent} size={26} />
            <span className="hq-row-main"><strong>{a.title}</strong><small>{KIND_LABEL[a.kind] ?? a.kind} · {since(a.created_at)}</small></span>
            <StatusPill status={a.status} />
          </button>
        ))}
      </section>
      {open ? <ApprovalDetail key={open.id} a={open} data={data} reload={reload} sample={sample} /> : <section className="card hq-detail hq-empty">Pick an item.</section>}
    </div>
  );
}

function StatusPill({ status }) {
  const tone = { pending: "warn", failed: "bad", sent: "ok", approved: "ok", rejected: "", changes_requested: "warn", expired: "" }[status] ?? "";
  return <span className={`hq-pill ${tone}`}>{String(status).replace(/_/g, " ")}</span>;
}

function ApprovalDetail({ a, data, reload, sample }) {
  const [subject, setSubject] = useState(a.subject ?? "");
  const [body, setBody] = useState(a.body ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const editable = ["pending", "failed"].includes(a.status);
  const prospect = a.ref_table === "prospects" ? data.prospects.find((p) => p.id === a.ref_id) : null;

  async function decide(decision, extra = {}) {
    if (sample) { toast("Sample data: nothing was sent.", { tone: "info" }); return; }
    setBusy(true);
    try {
      const r = await call("decideApproval", { id: a.id, decision, note, subject, body, ...extra });
      if (r.runFunction) {
        // Approved items that an existing workspace function carries out (quotation, meeting, onboarding).
        try {
          const result = await call(r.runFunction, r.payload);
          await call("recordApprovalExecution", { id: a.id, ok: true, result });
          toast(`${KIND_LABEL[a.kind]} done.`);
        } catch (err) {
          await call("recordApprovalExecution", { id: a.id, ok: false, error: err?.message ?? "failed" }).catch(() => {});
          toast(err?.message || "The action failed.", { tone: "error" });
        }
      } else {
        toast(r.status === "sent" ? (r.alreadySent ? "It had already been sent." : "Approved and sent.") : r.status === "rejected" ? "Rejected." : r.status === "changes_requested" ? "Sent back to the agent with your note." : "Approved.");
      }
      await reload();
    } catch (err) {
      toast(err?.message || "That didn't work.", { tone: "error" });
      await reload();
    } finally { setBusy(false); }
  }

  const approve = async () => {
    const what = a.kind === "social_post" ? "Mark this post approved for Mimi?" : `This sends to ${a.to_email || "the recipient"} from your connected Google account.`;
    if (await ask(what, { title: "Approve and send?", confirmText: "Approve" })) decide("approve");
  };
  const reject = async (suppress) => {
    if (suppress && !(await ask(`${a.to_email} will never be contacted again.`, { title: "Reject and opt out?", confirmText: "Reject + opt out", danger: true }))) return;
    decide("reject", { suppress });
  };

  return (
    <section className="card hq-detail">
      <header className="hq-detail-head">
        <AgentAvatar agent={a.agent} size={40} />
        <div>
          <p className="hq-eyebrow">{agentName(a.agent)} · {KIND_LABEL[a.kind] ?? a.kind}</p>
          <h2>{a.title}</h2>
          {a.to_email && <p className="hq-muted"><Mail size={12} /> {a.to_name ? `${a.to_name} · ` : ""}{a.to_email}</p>}
        </div>
        <StatusPill status={a.status} />
      </header>

      {a.reason && <p className="hq-reason">{a.reason}</p>}
      {a.execution?.error && <p className="hq-alert"><AlertTriangle size={13} /> {a.execution.error}</p>}
      {a.decided_note && <p className="hq-muted">Your note: “{a.decided_note}”</p>}

      <label className="hq-field">Subject
        <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!editable} maxLength={200} />
      </label>
      <label className="hq-field">Message
        <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={!editable} rows={12} maxLength={10000} />
      </label>

      {prospect && <Evidence p={prospect} data={data} />}

      {editable && (
        <div className="hq-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={approve}><Check size={14} /> Approve{EMAILISH.has(a.kind) ? " & send" : ""}</button>
          <input className="hq-note" placeholder="Note for the agent (needed for changes)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          <button type="button" className="btn" disabled={busy || !note.trim() || a.status !== "pending"} onClick={() => decide("changes")}><PenLine size={14} /> Request changes</button>
          <button type="button" className="btn" disabled={busy} onClick={() => reject(false)}><X size={14} /> Reject</button>
          {a.to_email && <button type="button" className="btn hq-danger" disabled={busy} onClick={() => reject(true)}>Reject + opt out</button>}
        </div>
      )}
    </section>
  );
}
const EMAILISH = new Set(["outreach_email", "follow_up", "enquiry_reply", "client_update", "invoice_reminder"]);

function Evidence({ p, data }) {
  const score = data.scores.find((s) => s.prospect_id === p.id);
  const pages = data.pages.filter((pg) => pg.prospect_id === p.id);
  return (
    <div className="hq-evidence">
      <h3><Search size={13} /> Momo's research</h3>
      <p>{p.research_summary ?? p.fit_reason}</p>
      {p.problems?.length > 0 && <ul>{p.problems.map((x) => <li key={x}>{x}</li>)}</ul>}
      {score?.breakdown && <ScoreBars b={score.breakdown} total={score.fit_score} />}
      {pages.length > 0 && <p className="hq-muted">Pages read: {pages.map((pg) => <a key={pg.url} href={pg.url} target="_blank" rel="noreferrer">{pg.title || pg.url}</a>).reduce((acc, el) => (acc.length ? [...acc, " · ", el] : [el]), [])}</p>}
    </div>
  );
}

function ScoreBars({ b, total }) {
  return (
    <div className="hq-score">
      <span className="hq-score-total">{total}<small>/100</small></span>
      {["fit", "budget", "need", "reachability"].map((k) => (
        <span key={k} className="hq-bar"><span>{k}</span><i style={{ width: `${(b[k] / 25) * 100}%` }} /><b>{b[k]}</b></span>
      ))}
    </div>
  );
}

/* ---------------- Tasks ---------------- */
function Tasks({ tasks }) {
  return (
    <div className="hq-board">
      {TASK_COLUMNS.map((col) => {
        const items = tasks.filter((t) => t.status === col.id || (col.id === "failed" && t.status === "cancelled"));
        return (
          <section key={col.id} className={`card hq-col ${col.id}`}>
            <h2>{col.label} <span>{items.length}</span></h2>
            {items.length === 0 && <p className="hq-empty">None</p>}
            {items.slice(0, 30).map((t) => (
              <article key={t.id} className="hq-task">
                <div className="hq-task-who">
                  {TEAM[t.from_agent] ? <AgentAvatar agent={t.from_agent} size={20} /> : <span className="hq-you-dot">{agentName(t.from_agent)}</span>}
                  <ArrowRight size={12} />
                  <AgentAvatar agent={t.to_agent} size={20} />
                  {t.priority && t.priority !== "normal" && <span className={`hq-pill ${t.priority === "low" ? "" : "warn"}`}>{t.priority}</span>}
                </div>
                <strong>{t.kind.replace(/_/g, " ")}</strong>
                <small><Clock size={11} /> {since(t.created_at)}{t.attempts > 1 ? ` · try ${t.attempts}` : ""}</small>
                {t.error && <small className="hq-err">{t.error}</small>}
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/* ---------------- Prospects (Momo's scraped data) ---------------- */
function Prospects({ data, reload, sample }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [min, setMin] = useState(0);
  const [openId, setOpenId] = useState(null);
  const scoreOf = useMemo(() => Object.fromEntries(data.scores.filter((s) => s.prospect_id).map((s) => [s.prospect_id, s])), [data.scores]);
  const rows = data.prospects
    .filter((p) => status === "all" || p.status === status)
    .filter((p) => (p.fit_score ?? 0) >= min)
    .filter((p) => !q || `${p.company} ${p.city ?? ""} ${p.country ?? ""} ${p.category ?? ""} ${p.domain}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.fit_score ?? 0) - (a.fit_score ?? 0));
  const open = data.prospects.find((p) => p.id === openId);

  async function setStage(p, next) {
    if (sample) { toast("Sample data: nothing changed.", { tone: "info" }); return; }
    if (next === "won" && !(await ask(`Toto will plan the project for ${p.company} and prepare the onboarding brief for your approval.`, { title: "Mark as won?", confirmText: "Mark won" }))) return;
    try {
      const r = await call("updateProspect", { id: p.id, status: next });
      toast(r.handoff ? `${p.company} handed to Toto for onboarding.` : `${p.company}: ${next}.`);
      await reload();
    } catch (err) { toast(err?.message || "Could not update.", { tone: "error" }); }
  }

  return (
    <>
      <div className="hq-filters card">
        <label><Search size={13} /><input placeholder="Search company, city, category" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="all">All stages</option>
          {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={min} onChange={(e) => setMin(Number(e.target.value))} aria-label="Minimum score">
          {[0, 50, 60, 70, 80].map((n) => <option key={n} value={n}>{n ? `Score ${n}+` : "Any score"}</option>)}
        </select>
        <span className="hq-muted">{rows.length} of {data.prospects.length}</span>
      </div>
      <div className={`hq-split hq-split-wide${open ? "" : " single"}`}>
        <section className="card hq-tablewrap">
          {rows.length === 0 ? <p className="hq-empty">No prospects yet. Momo searches daily at 10:30 when your Mac is awake.</p> : (
            <table className="hq-table hq-prospects">
              <thead><tr><th>Company</th><th>Location</th><th>Category</th><th>Score</th><th>Contact</th><th>Stage</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className={open?.id === p.id ? "on" : ""} onClick={() => setOpenId(p.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpenId(p.id)}>
                    <td><strong>{p.company}</strong><small>{p.domain}</small></td>
                    <td>{[p.city, p.country].filter(Boolean).join(", ") || "—"}</td>
                    <td>{p.category ?? p.industry ?? "—"}</td>
                    <td><span className={`hq-scorechip ${scoreOf[p.id]?.priority ?? ""}`}>{p.fit_score ?? "—"}</span></td>
                    <td>{p.contact_email ? <Mail size={13} aria-label="has email" /> : null}{p.phone ? <Phone size={13} aria-label="has phone" /> : null}</td>
                    <td><StatusPill status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {open && (
          <section className="card hq-detail">
            <header className="hq-detail-head">
              <AgentAvatar agent="growth" size={36} />
              <div>
                <p className="hq-eyebrow">{open.category ?? open.industry}</p>
                <h2>{open.company}</h2>
                <p className="hq-muted"><Globe size={12} /> <a href={open.website} target="_blank" rel="noreferrer">{open.domain} <ExternalLink size={11} /></a></p>
              </div>
              <button type="button" className="hq-icon-btn" onClick={() => setOpenId(null)} aria-label="Close"><X size={14} /></button>
            </header>
            <dl className="hq-facts">
              <dt>Location</dt><dd>{[open.city, open.region, open.country].filter(Boolean).join(", ") || "—"}</dd>
              <dt>Email</dt><dd>{open.contact_email ?? "None found (contact form only)"}</dd>
              <dt>Phone</dt><dd>{open.phone ?? "—"}</dd>
              <dt>Social</dt><dd>{Object.entries(open.socials ?? {}).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noreferrer">{k} </a>)}{!Object.keys(open.socials ?? {}).length && "—"}</dd>
              <dt>Could build</dt><dd>{(open.potential_services ?? []).map((s) => SERVICE_LABEL[s] ?? s).join(", ") || "—"}</dd>
              <dt>Found by</dt><dd>{open.found_by_query ?? "—"}</dd>
            </dl>
            <Evidence p={open} data={data} />
            <div className="hq-actions">
              {["replied", "meeting", "won", "lost", "not-a-fit", "opted-out"].map((s) => (
                <button key={s} type="button" className={`btn${s === "won" ? " btn-primary" : ""}${s === "opted-out" ? " hq-danger" : ""}`} disabled={open.status === s} onClick={() => setStage(open, s)}>
                  {s === "won" && <Trophy size={13} />} {s}
                </button>
              ))}
            </div>
            <p className="hq-foot">Marking a reply stops Momo's follow-ups. "won" hands the client to Toto.</p>
          </section>
        )}
      </div>
    </>
  );
}

/* ---------------- Reports ---------------- */
function Reports({ reports }) {
  const [openId, setOpenId] = useState(null);
  const open = reports.find((r) => r.id === openId) ?? reports[0];
  if (!reports.length) return <section className="card hq-panel"><p className="hq-empty">No reports yet. Toto writes a daily report at 18:00, a weekly one on Mondays and a monthly one on the 1st.</p></section>;
  return (
    <div className="hq-split">
      <section className="card hq-list">
        {reports.map((r) => (
          <button key={r.id} type="button" className={`hq-row${open?.id === r.id ? " on" : ""}`} onClick={() => setOpenId(r.id)}>
            <AgentAvatar agent={r.agent} size={24} />
            <span className="hq-row-main"><strong>{r.title}</strong><small>{r.period} · {since(r.created_at)}</small></span>
          </button>
        ))}
      </section>
      <section className="card hq-detail hq-report"><Markdown text={open.body_md} /></section>
    </div>
  );
}

// Tiny renderer for the agents' own report Markdown (headings, bullets, tables, bold). No HTML is injected.
function Markdown({ text }) {
  const lines = String(text ?? "").split("\n");
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`}>{list}</ul>); list = []; } };
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
  lines.forEach((l, i) => {
    if (/^\s*[-*] /.test(l)) { list.push(<li key={i} className={/^\s{2,}/.test(l) ? "sub" : ""}>{inline(l.replace(/^\s*[-*] /, ""))}</li>); return; }
    flush();
    if (l.startsWith("# ")) out.push(<h2 key={i}>{l.slice(2)}</h2>);
    else if (l.startsWith("## ")) out.push(<h3 key={i}>{l.slice(3)}</h3>);
    else if (l.startsWith("|")) { if (!/^\|[\s|:-]+\|$/.test(l)) out.push(<div key={i} className="hq-md-row">{l.split("|").slice(1, -1).map((c, j) => <span key={j}>{inline(c.trim())}</span>)}</div>); }
    else if (l.trim()) out.push(<p key={i}>{inline(l)}</p>);
  });
  flush();
  return <>{out}</>;
}
