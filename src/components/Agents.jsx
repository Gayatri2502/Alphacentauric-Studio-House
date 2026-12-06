import React from "react";
import { ArrowRight, ArrowUpRight, Ban, CalendarClock, CheckCircle2, Target } from "lucide-react";
import { DUTIES, HANDOFFS, LIVE_HQ_URL, ORDER, TEAM } from "../lib/agents.js";

/** Round avatar of one agent. The picture is shown as it is; only the frame crops it. */
export function AgentAvatar({ agent, size = 28, title }) {
  const a = TEAM[agent];
  if (!a) return null;
  return (
    <img
      className="agent-avatar"
      src={a.avatar}
      alt={a.name}
      title={title || `${a.name}, ${a.title}`}
      width={size}
      height={size}
      loading="lazy"
      style={{ width: size, height: size }}
    />
  );
}

/** Small "avatar + name" chip for a row the agent is responsible for. */
export function AgentTag({ agent, task }) {
  const a = TEAM[agent];
  if (!a) return null;
  return (
    <span className="agent-tag" title={`${a.name}: ${task}`}>
      <AgentAvatar agent={agent} size={18} title={`${a.name}: ${task}`} />
      {a.name}
    </span>
  );
}

/** The strip at the top of a page: which agent handles which task here. */
export function AgentDuties({ section, onOpenHq }) {
  const duties = DUTIES[section];
  if (!duties?.length) return null;
  return (
    <aside className="agent-duties" aria-label="AI agents responsible on this page">
      {duties.map((d) => (
        <button key={d.agent + d.task} type="button" className="agent-duty" onClick={onOpenHq} title="Open Agent HQ">
          <AgentAvatar agent={d.agent} size={30} />
          <span>
            <strong>{TEAM[d.agent].name}</strong>
            <small>{d.task}</small>
          </span>
        </button>
      ))}
    </aside>
  );
}

/** The HQ section: the team, what each agent owns, its KPIs, schedule and hand-offs. */
export default function AgentHQ() {
  return (
    <div className="agent-hq">
      <header className="page-heading">
        <div>
          <p className="eyebrow">ALPHACENTAURIC STUDIO · HQ</p>
          <h1>Agent team</h1>
          <p>Three AI agents prepare, watch and report. You decide and you send: they never email a client or post without your approval.</p>
        </div>
        <a className="btn btn-primary" href={LIVE_HQ_URL} target="_blank" rel="noreferrer">
          Drafts waiting for you <ArrowUpRight size={15} />
        </a>
      </header>

      <div className="agent-grid">
        {ORDER.map((id) => {
          const a = TEAM[id];
          return (
            <article key={id} className="card agent-card">
              <div className="agent-card-head">
                <img className="agent-portrait" src={a.avatar} alt={`${a.name}, ${a.animal.toLowerCase()}`} loading="lazy" />
                <div>
                  <h2>{a.name}</h2>
                  <p className="agent-title">{a.title}</p>
                  <p className="agent-mission">{a.mission}</p>
                </div>
              </div>
              <p className="agent-voice">{a.voice}</p>

              <h3><CheckCircle2 size={14} /> Responsible for</h3>
              <ul>{a.owns.map((t) => <li key={t}>{t}</li>)}</ul>

              <h3><Target size={14} /> KPIs, scored every Monday by Toto</h3>
              <table className="agent-kpis">
                <tbody>{a.kpis.map(([k, t]) => <tr key={k}><td>{k}</td><td>{t}</td></tr>)}</tbody>
              </table>

              <h3><CalendarClock size={14} /> Schedule</h3>
              <ul>{a.schedule.map((t) => <li key={t}>{t}</li>)}</ul>

              <h3><Ban size={14} /> Never</h3>
              <ul className="agent-never">{a.never.map((t) => <li key={t}>{t}</li>)}</ul>
            </article>
          );
        })}
      </div>

      <section className="card agent-section">
        <h2>Who handles what in this workspace</h2>
        <div className="agent-who">
          {Object.entries(DUTIES).flatMap(([page, duties]) => duties.map((d) => (
            <div key={page + d.agent + d.task} className="agent-who-row">
              <AgentAvatar agent={d.agent} size={30} />
              <span className="agent-who-page">{page[0].toUpperCase() + page.slice(1)}</span>
              <span>{d.task}</span>
            </div>
          )))}
          <div className="agent-who-row">
            <AgentAvatar agent="mimi" size={30} />
            <span className="agent-who-page">Social media</span>
            <span>Drafts, approved posts and DM replies run in Mimi's own review page on your Mac</span>
          </div>
        </div>
      </section>

      <section className="card agent-section">
        <h2>Hand-offs between agents</h2>
        <p className="agent-muted">Agents never call each other directly. One leaves a task in a shared queue and the other picks it up within 2 minutes.</p>
        <div className="agent-handoffs">
          {HANDOFFS.map((h) => (
            <div key={h.from + h.to} className="agent-handoff">
              <AgentAvatar agent={h.from} size={34} />
              <ArrowRight size={16} aria-label="hands to" />
              <AgentAvatar agent={h.to} size={34} />
              <span><strong>{h.what}.</strong> {h.then}.</span>
            </div>
          ))}
          <div className="agent-handoff">
            <span className="agent-you">You</span>
            <span><strong>Escalation.</strong> Anything for you arrives as a draft in HQ "Waiting for you", or as an alert from Toto.</span>
          </div>
        </div>
      </section>

      <p className="doc-foot">
        "Training" means each agent's persona and rules are put in front of every AI request, plus notes you teach it in the live HQ.
        The safety rules (no sending, opt-outs, daily limits) are enforced in code, so a note can't switch them off.
      </p>
    </div>
  );
}
