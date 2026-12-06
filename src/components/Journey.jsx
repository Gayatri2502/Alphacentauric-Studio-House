import React, { useMemo, useState } from 'react';
import { ask, toast, settle } from '../lib/notify.js';
import { Send, Clock3, CheckCircle2, AlertTriangle, Zap, Pause, Play, Mail, Plus, X, ShieldCheck, CalendarClock, Inbox, Sparkles } from 'lucide-react';
import { Modal } from './ui.jsx';
import {
  STAGES, SIDE_STAGES, EVENTS, EVENT_BY_ID, TEMPLATES, computeEvents, deriveStage, mergeSettings, renderTemplate, buildContext,
  sendJourneyEmail, nowIso, newId, fmtUsd, conversionAt, addDays,
} from '../lib/journey.js';

// Emails about money, contracts or scope always wait for a click.
const LOCKED_APPROVE = new Set(['E9', 'E11', 'E14', 'E15', 'E16', 'E18', 'E25', 'E26', 'E28', 'E29', 'E31']);
const STAGE_LABEL = Object.fromEntries([...STAGES, ...SIDE_STAGES].map(s => [s.id, s.label]));
const fmtWhen = at => (at ? new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const ymd = at => (at ? String(at).slice(0, 10) : '');
const TIMEZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'Europe/London', 'Europe/Dublin', 'Europe/Paris', 'Europe/Berlin', 'Europe/Amsterdam', 'Europe/Madrid', 'Europe/Stockholm', 'Europe/Zurich', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Australia/Sydney', 'Pacific/Auckland'];

export default function Journey({ leads = [], settings: rawSettings, sent = {}, sentError, saveLead, updateSettings }) {
  const settings = mergeSettings(rawSettings);
  const [tab, setTab] = useState('today');
  const [openLead, setOpenLead] = useState(null);
  const [compose, setCompose] = useState(null);
  const now = nowIso();

  const rows = useMemo(() => leads.map(lead => ({ lead, stage: deriveStage(lead, now, sent), events: computeEvents({ lead, settings, sent, now }) })), [leads, rawSettings, sent]);
  const all = rows.flatMap(r => r.events.map(e => ({ ...e, lead: r.lead })));
  const approval = all.filter(e => (e.status === 'due' && e.mode === 'approve'));
  const autoDue = all.filter(e => e.status === 'due' && e.mode === 'auto');
  const unconfirmed = all.filter(e => e.status === 'unconfirmed');
  const upcoming = all.filter(e => e.status === 'scheduled' && new Date(e.dueAt) - new Date(now) < 7 * 86400000);
  const sentRecent = Object.values(sent).filter(r => r.status === 'sent' && new Date(now) - new Date(r.at) < 30 * 86400000).length;
  const selected = rows.find(r => r.lead.id === openLead);

  const skip = (e, manual) => { toast(manual ? `${e.eventId} marked as handled.` : `${e.eventId} skipped for ${e.lead.name}.`, { tone: 'info' }); return saveLead({ ...e.lead, journey: { ...(e.lead.journey || {}), skipped: { ...(e.lead.journey?.skipped || {}), [e.key]: { at: nowIso(), manual: !!manual } } } }); };

  return (
    <div className="journey">
      <header className="page-heading journey-head">
        <div>
          <h1>Client journey</h1>
          <p>Every email from first enquiry to sign-off. Anything about money, contracts or scope waits for you.</p>
        </div>
        <AutomationSwitch settings={settings} updateSettings={updateSettings} />
      </header>

      {!settings.sender.name && <div className="journey-alert glass"><AlertTriangle size={16} /> Add your name and booking link under <button className="link-btn" onClick={() => setTab('rules')}>Rules &amp; sender</button> so every email is signed properly. Emails with missing details are never sent automatically.</div>}
      {sentError && <div className="journey-alert glass"><AlertTriangle size={16} /> {sentError}</div>}

      <div className="journey-stats glass">
        <Metric icon={Inbox} label="Waiting for you" value={approval.length} tone="warning" />
        <Metric icon={Zap} label="Sending automatically" value={autoDue.length} tone="info" />
        <Metric icon={CalendarClock} label="Next 7 days" value={upcoming.length} tone="violet" />
        <Metric icon={CheckCircle2} label="Sent, last 30 days" value={sentRecent} tone="success" />
      </div>

      <nav className="journey-tabs glass" role="tablist">
        {[['today', 'Today'], ['pipeline', 'Pipeline'], ['rules', 'Rules & sender'], ['templates', 'Templates']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>

      {tab === 'today' && (
        <div className="journey-today">
          <Queue title="Waiting for your approval" hint="Review the draft, fill any missing details, and send." items={approval} empty="Nothing needs your approval right now." onOpen={e => setCompose(e)} onSkip={e => skip(e)} onLead={id => setOpenLead(id)} action="Review & send" />
          {unconfirmed.length > 0 && <Queue title="Delivery unconfirmed" hint="Gmail did not confirm these. Check your Sent folder, then mark them." items={unconfirmed} onSkip={e => skip(e, true)} skipLabel="Mark handled" onLead={id => setOpenLead(id)} />}
          <Queue title="Going out automatically" hint={settings.activatedAt ? 'Sent by the scheduler in the client’s business hours (9:00 to 17:00, Monday to Friday).' : 'Automation is off, so these wait until you switch it on or send them yourself.'} items={autoDue} empty="No automatic emails are due." onOpen={e => setCompose(e)} onSkip={e => skip(e)} onLead={id => setOpenLead(id)} action="Send now" />
          <Queue title="Coming up this week" items={upcoming} empty="Nothing scheduled in the next 7 days." onLead={id => setOpenLead(id)} showDue />
        </div>
      )}

      {tab === 'pipeline' && <Pipeline rows={rows} onOpen={setOpenLead} saveLead={saveLead} settings={settings} />}
      {tab === 'rules' && <Rules settings={settings} updateSettings={updateSettings} />}
      {tab === 'templates' && <Templates leads={leads} settings={settings} sent={sent} />}

      {selected && !compose && <ClientPanel row={selected} settings={settings} saveLead={saveLead} onClose={() => setOpenLead(null)} onCompose={e => setCompose({ ...e, lead: selected.lead })} onSkip={e => skip({ ...e, lead: selected.lead })} />}
      {compose && <Composer event={compose} settings={settings} sent={sent} onClose={() => setCompose(null)} onManual={() => { skip(compose, true); setCompose(null); }} />}
    </div>
  );
}

function Metric({ icon: Icon, label, value, tone }) {
  return <div className="journey-stat"><Icon size={15} className={`tone-text-${tone}`} /><strong>{value}</strong><small>{label}</small></div>;
}

function AutomationSwitch({ settings, updateSettings }) {
  const on = !!settings.activatedAt;
  const toggle = async () => {
    if (on) { if (await ask('Emails that need your approval still work.', { title: 'Switch off automatic emails?', confirmText: 'Switch off' })) { updateSettings({ activatedAt: null }); toast('Automatic emails switched off.', { tone: 'info' }); } return; }
    if (await ask('Only events from now on are emailed. Nothing that happened earlier is sent.', { title: 'Switch on automatic emails?', confirmText: 'Switch on' })) { updateSettings({ activatedAt: nowIso() }); toast('Automatic emails are on.'); }
  };
  return (
    <div className={`automation-switch ${on ? 'on' : ''}`}>
      <span className="automation-dot" />
      <div><strong>{on ? 'Automation on' : 'Automation off'}</strong><small>{on ? `Since ${fmtWhen(settings.activatedAt)}` : 'Approval emails still work'}</small></div>
      <button className="btn" onClick={toggle}>{on ? <><Pause size={14} /> Switch off</> : <><Play size={14} /> Switch on</>}</button>
    </div>
  );
}

function Queue({ title, hint, items, empty, onOpen, onSkip, onLead, action, skipLabel = 'Skip', showDue }) {
  return (
    <section className="journey-queue glass">
      <div className="journey-queue-head"><h2>{title}</h2><span>{items.length}</span></div>
      {hint && <p className="journey-hint">{hint}</p>}
      {items.length === 0 ? <p className="journey-empty">{empty}</p> : items.map(e => (
        <div key={`${e.leadId}|${e.key}`} className="journey-item">
          <span className="journey-code">{e.eventId}</span>
          <div className="journey-item-main">
            <button className="link-btn" onClick={() => onLead(e.leadId)}><strong>{e.lead.name}</strong></button>
            <small>{e.name}{e.reason ? ` · ${e.reason}` : ''}{showDue ? ` · ${fmtWhen(e.dueAt)}` : ''}</small>
            <em>{e.subject}</em>
          </div>
          <div className="journey-item-actions">
            {onSkip && <button className="btn btn-ghost" onClick={() => onSkip(e)}>{skipLabel}</button>}
            {onOpen && <button className="btn btn-primary" onClick={() => onOpen(e)}><Send size={14} /> {action}</button>}
          </div>
        </div>
      ))}
    </section>
  );
}

function Composer({ event, settings, sent, onClose, onManual }) {
  const [fields, setFields] = useState({});
  const rendered = useMemo(() => renderTemplate(event.template, buildContext(event.lead, settings, { ...extraCtx(event), ...fields }, sent)), [fields]);
  const [subject, setSubject] = useState(event.subject);
  const [body, setBody] = useState(event.body);
  const [state, setState] = useState({ busy: false, msg: '' });
  const missing = renderTemplate(event.template, buildContext(event.lead, settings, extraCtx(event), sent)).missing;
  const apply = next => { setFields(next); const r = renderTemplate(event.template, buildContext(event.lead, settings, { ...extraCtx(event), ...next }, sent)); setSubject(r.subject); setBody(r.body); };
  const send = async () => {
    if (!(await ask(`"${subject}" goes to ${event.lead.email}.`, { title: 'Send this email?', confirmText: 'Send email' }))) return;
    setState({ busy: true, msg: '' });
    const t = toast(`Sending to ${event.lead.name}…`, { tone: 'loading' });
    try { const r = await sendJourneyEmail({ leadId: event.lead.id, key: event.key, subject, body }); settle(t, r.alreadySent ? 'This email had already been sent.' : `Email sent to ${event.lead.name}.`, r.alreadySent ? 'info' : 'success'); setState({ busy: false, msg: '' }); onClose(); }
    catch (e) { settle(t, e.message || 'Delivery could not be confirmed.', 'error'); setState({ busy: false, msg: e.message || 'Delivery could not be confirmed.' }); }
  };
  const unfilled = (`${subject}\n${body}`.match(/\[[a-z_]+\]/g) || []);
  return (
    <Modal title={`${event.eventId} · ${event.name}`} onClose={onClose} wide>
      <div className="composer">
        <p className="journey-hint">To {event.lead.name} &lt;{event.lead.email || 'no email'}&gt;{event.lead.timezone ? ` · ${event.lead.timezone}` : ''}</p>
        {missing.length > 0 && (
          <div className="composer-fields">
            <strong>Details this email needs</strong>
            {missing.map(name => (
              <label key={name}>{name.replace(/_/g, ' ')}
                {/summary|items|this_week|next_week|actions/.test(name)
                  ? <textarea className="input" rows="3" value={fields[name] || ''} onChange={e => apply({ ...fields, [name]: e.target.value })} />
                  : <input className="input" value={fields[name] || ''} onChange={e => apply({ ...fields, [name]: e.target.value })} />}
              </label>
            ))}
          </div>
        )}
        <label>Subject<input className="input" value={subject} onChange={e => setSubject(e.target.value)} /></label>
        <label>Message<textarea className="input composer-body" rows="16" value={body} onChange={e => setBody(e.target.value)} /></label>
        {rendered.attachment === 'brief' && <p className="journey-hint">The onboarding brief PDF is attached automatically.</p>}
        {unfilled.length > 0 && <p className="composer-warn">Still to fill: {[...new Set(unfilled)].join(', ')}</p>}
        {state.msg && <p role="status" className="journey-hint">{state.msg}</p>}
        <div className="lead-actions">
          <button className="btn btn-ghost" onClick={onManual} title="Use this if you sent it yourself from Gmail">I sent it myself</button>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={state.busy || unfilled.length > 0 || !event.lead.email} onClick={send}><Send size={14} /> {state.busy ? 'Sending…' : 'Send email'}</button>
        </div>
      </div>
    </Modal>
  );
}
// The occurrence context (invoice, milestone...) is not kept on the event, so rebuild it from the rendered values.
function extraCtx(event) { return event.ctx || {}; }

function Pipeline({ rows, onOpen, saveLead, settings }) {
  const [adding, setAdding] = useState(null);
  const cols = [...STAGES, ...SIDE_STAGES];
  return (
    <div>
      <div className="journey-toolbar"><p className="journey-hint">Each card is one lead or client. Open it to record what happened; the right emails follow.</p><button className="btn btn-primary" onClick={() => setAdding({ id: newId(), name: '', email: '', company: '', service: '', timezone: settings.defaultTimezone, createdAt: ymd(nowIso()), receivedAt: nowIso(), stage: 'new', events: [], journey: { facts: {} } })}><Plus size={15} /> Add lead</button></div>
      <div className="journey-board scrollbar">
        {cols.map(col => {
          const cards = rows.filter(r => r.stage === col.id);
          if (col.n === undefined && cards.length === 0) return null;
          return (
            <div key={col.id} className={`journey-col glass ${col.n === 5 ? 'is-conversion' : ''}`}>
              <div className="journey-col-head"><span>{col.n ? `${col.n} ` : ''}{col.label}</span><b>{cards.length}</b></div>
              {cards.map(({ lead, events }) => {
                const waiting = events.filter(e => e.status === 'due' && e.mode === 'approve').length;
                const next = events.find(e => e.status === 'scheduled');
                return (
                  <button key={lead.id} className="journey-card" onClick={() => onOpen(lead.id)}>
                    <strong>{lead.name}</strong>
                    <small>{lead.company || lead.service || lead.email}</small>
                    {waiting > 0 && <span className="journey-badge warn">{waiting} to approve</span>}
                    {next && <span className="journey-badge">Next: {next.eventId} {fmtWhen(next.dueAt)}</span>}
                    {lead.journey?.paused && <span className="journey-badge">Paused</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      {adding && (
        <Modal title="Add lead" onClose={() => setAdding(null)} wide>
          <div className="lead-form">
            {[['name', 'Name'], ['email', 'Email'], ['company', 'Company'], ['service', 'Service']].map(([k, l]) => <label key={k}>{l}<input className="input" value={adding[k]} onChange={e => setAdding({ ...adding, [k]: e.target.value })} /></label>)}
            <label>Client time zone<TzInput value={adding.timezone} onChange={v => setAdding({ ...adding, timezone: v })} /></label>
            <div className="lead-full lead-actions"><button className="btn" onClick={() => setAdding(null)}>Cancel</button><button className="btn btn-primary" disabled={!adding.name.trim()} onClick={() => { saveLead(adding); setAdding(null); }}>Save lead</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TzInput({ value, onChange }) {
  return <><input className="input" list="journey-tz" value={value || ''} onChange={e => onChange(e.target.value)} placeholder="America/New_York" /><datalist id="journey-tz">{TIMEZONES.map(t => <option key={t} value={t} />)}</datalist></>;
}

// ---- one client: record what happened, see every email ---------------------------
function ClientPanel({ row, settings, saveLead, onClose, onCompose, onSkip }) {
  const { lead, stage, events } = row;
  const f = lead.journey?.facts || {};
  const setFacts = patch => saveLead({ ...lead, journey: { ...(lead.journey || {}), facts: { ...f, ...(typeof patch === 'function' ? patch(f) : patch) } } });
  const setJourney = patch => saveLead({ ...lead, journey: { ...(lead.journey || {}), ...patch } });
  const stamp = key => setFacts({ [key]: nowIso() });
  const stageIndex = STAGES.findIndex(s => s.id === stage);
  const q = f.quote || {};
  const invoices = f.invoices || [];
  const addInvoice = inv => setFacts(x => ({ invoices: [...(x.invoices || []), { id: newId(), issuedAt: nowIso(), ...inv }] }));
  const markPaid = inv => setFacts(x => ({ invoices: (x.invoices || []).map(i => (i.id === inv.id ? { ...i, paidAt: nowIso() } : i)), ...(inv.kind === 'deposit' && !x.convertedAt ? { convertedAt: nowIso() } : {}) }));
  const updateList = (list, id, patch) => setFacts(x => ({ [list]: (x[list] || []).map(i => (i.id === id ? { ...i, ...patch } : i)) }));

  return (
    <Modal title={lead.name} onClose={onClose} wide>
      <div className="client-panel">
        <div className="client-head">
          <div><strong>{lead.company || lead.service}</strong><p>{lead.email || 'No email yet'}{lead.source === 'website' ? ' · from website' : ''}</p></div>
          <span className="journey-stage-pill">{STAGE_LABEL[stage]}</span>
        </div>
        <div className="client-progress">{STAGES.map((s, i) => <div key={s.id} className={stageIndex >= i ? 'done' : ''} title={s.label}><span>{s.n}</span><small>{s.label}</small></div>)}</div>
        <div className="client-controls">
          <label>Time zone<TzInput value={lead.timezone} onChange={v => saveLead({ ...lead, timezone: v })} /></label>
          <label>Project name<input className="input" value={f.projectName || ''} placeholder="e.g. Northwind customer portal" onChange={e => setFacts({ projectName: e.target.value })} /></label>
          <button className="btn" onClick={() => setJourney({ lastClientReplyAt: nowIso() })} title="Stops pending reminders until you act">Client replied</button>
          <button className="btn" onClick={() => setJourney({ paused: !lead.journey?.paused })}>{lead.journey?.paused ? <><Play size={14} /> Resume emails</> : <><Pause size={14} /> Pause emails</>}</button>
        </div>

        <Step n="1" title="Enquiry" done={!!f.qualifiedAt}>
          <Action done={f.qualifiedAt} label="Qualified: invite to a discovery call (E2)" onClick={() => stamp('qualifiedAt')} />
        </Step>

        <Step n="2" title="Discovery" done={!!f.callDoneAt}>
          <MeetingForm meeting={f.meeting} onSave={m => setFacts({ meeting: m })} />
          <Field label="Call summary (bullets for the recap email)" area value={f.callSummary} onChange={v => setFacts({ callSummary: v })} />
          <div className="client-actions">
            <Action done={f.callDoneAt} label="Call done: send recap and brief (E7)" disabled={!f.callSummary} onClick={() => stamp('callDoneAt')} />
            <Action done={f.briefReceivedAt} label="Brief received" onClick={() => stamp('briefReceivedAt')} />
          </div>
          <Field label="NDA signing link" value={f.ndaLink} onChange={v => setFacts({ ndaLink: v })} />
          <div className="client-actions">
            <Action done={f.ndaNeededAt} label="Send NDA (E9)" disabled={!f.ndaLink} onClick={() => stamp('ndaNeededAt')} />
            <Action done={f.ndaSignedAt} label="NDA signed" onClick={() => stamp('ndaSignedAt')} />
          </div>
        </Step>

        <Step n="3" title="Proposal" done={!!q.acceptedAt}>
          <div className="client-grid">
            <Field label="Quote number" value={q.number} onChange={v => setFacts({ quote: { ...q, number: v } })} />
            <Field label="Total (USD)" type="number" value={q.total} onChange={v => setFacts({ quote: { ...q, total: v } })} />
            <Field label="Timeline (weeks)" type="number" value={q.timelineWeeks} onChange={v => setFacts({ quote: { ...q, timelineWeeks: v } })} />
            <Field label="Valid until" type="date" value={q.validUntil} onChange={v => setFacts({ quote: { ...q, validUntil: v } })} />
          </div>
          <Field label="Scope, one line" value={q.scope} onChange={v => setFacts({ quote: { ...q, scope: v } })} />
          <Field label="Proposal link (PDF or page)" value={q.link} onChange={v => setFacts({ quote: { ...q, link: v } })} />
          <Field label="Why this approach (optional)" area value={q.recommendation} onChange={v => setFacts({ quote: { ...q, recommendation: v } })} />
          <div className="client-actions">
            <Action done={q.readyAt} label="Proposal ready to send (E11)" disabled={!(q.number && Number(q.total) > 0 && q.validUntil && q.scope && q.timelineWeeks)} onClick={() => setFacts({ quote: { ...q, readyAt: nowIso() } })} />
            <Action done={q.acceptedAt} label="Accepted (E16)" disabled={!q.readyAt || q.declinedAt} onClick={() => setFacts({ quote: { ...q, acceptedAt: nowIso() } })} />
            <Action done={q.declinedAt} label="Declined (E15)" disabled={!q.readyAt || q.acceptedAt} onClick={() => setFacts({ quote: { ...q, declinedAt: nowIso() } })} />
          </div>
        </Step>

        <Step n="4" title="Contract and deposit" done={!!conversionAt(lead)}>
          <div className="client-grid">
            <Field label="Agreement + SOW signing link" value={f.agreementLink} onChange={v => setFacts({ agreementLink: v })} />
            <Field label="Planned start" type="date" value={f.plannedStart} onChange={v => setFacts({ plannedStart: v })} />
          </div>
          <div className="client-actions"><Action done={f.agreementSignedAt} label="Agreement signed" disabled={!q.acceptedAt} onClick={() => stamp('agreementSignedAt')} /></div>
          {f.agreementSignedAt && !invoices.some(i => i.kind === 'deposit') && <InvoiceForm kind="deposit" label="Issue deposit invoice (E18)" defaults={{ amount: q.total ? Math.round(Number(q.total) * settings.depositPct) / 100 : '' }} onSave={addInvoice} />}
        </Step>

        <Step n="5–7" title="Client, kickoff and delivery" done={!!f.handoverAt}>
          <div className="client-actions"><Action done={f.kickoffDoneAt} label="Kickoff held (weekly updates start)" disabled={!conversionAt(lead)} onClick={() => stamp('kickoffDoneAt')} /></div>
          <Milestones f={f} setFacts={setFacts} updateList={updateList} addInvoice={addInvoice} />
          <Changes f={f} setFacts={setFacts} updateList={updateList} />
        </Step>

        <Step n="8–9" title="Acceptance and aftercare" done={invoices.some(i => i.kind === 'final' && i.paidAt)}>
          <Field label="Handover pack (one item per line)" area value={f.handoverItems} onChange={v => setFacts({ handoverItems: v })} />
          <div className="client-grid">
            <Field label="Completion certificate signing link" value={f.certificateLink} onChange={v => setFacts({ certificateLink: v })} />
            <Field label="Early results (optional)" value={f.earlyResults} onChange={v => setFacts({ earlyResults: v })} />
          </div>
          <div className="client-actions">
            <Action done={f.handoverAt} label="Send handover (E28)" disabled={!f.handoverItems || !f.certificateLink} onClick={() => stamp('handoverAt')} />
            <Action done={f.certificateSignedAt} label="Certificate signed" disabled={!f.handoverAt} onClick={() => stamp('certificateSignedAt')} />
          </div>
          {f.certificateSignedAt && !invoices.some(i => i.kind === 'final') && <InvoiceForm kind="final" label="Issue final invoice (E29)" defaults={{ amount: q.total ? Math.round(Number(q.total) * 20) / 100 : '' }} onSave={addInvoice} />}
        </Step>

        {invoices.length > 0 && (
          <div className="client-invoices">
            <h4>Invoices</h4>
            {invoices.map(inv => <div key={inv.id} className="client-invoice"><span>{inv.number} · {inv.kind}</span><span>{fmtUsd(inv.amount)} USD · due {inv.dueDate}</span>{inv.paidAt ? <span className="journey-badge ok">Paid {ymd(inv.paidAt)}</span> : <button className="btn" onClick={() => markPaid(inv)}>Mark paid</button>}</div>)}
            <p className="journey-hint">Marking the deposit paid converts the lead to a client and sends the welcome email (E20).</p>
          </div>
        )}

        <ProjectStatus f={f} setFacts={setFacts} />

        <div className="client-timeline">
          <h4>Emails for this client</h4>
          {events.length === 0 && <p className="journey-empty">No emails yet. Record the first step above.</p>}
          {events.map(e => (
            <div key={e.key} className={`timeline-row status-${e.status}`}>
              <span className="journey-code">{e.eventId}</span>
              <div><strong>{e.name}</strong><small>{statusText(e)}</small></div>
              {['due', 'scheduled'].includes(e.status) && <div className="journey-item-actions"><button className="btn btn-ghost" onClick={() => onSkip(e)}>Skip</button><button className="btn" onClick={() => onCompose(e)}><Mail size={14} /> {e.status === 'due' ? 'Review' : 'Send early'}</button></div>}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function statusText(e) {
  switch (e.status) {
    case 'sent': return `Sent ${fmtWhen(e.sentAt)}`;
    case 'scheduled': return `${e.mode === 'auto' ? 'Sends automatically' : 'Asks for approval'} ${fmtWhen(e.dueAt)}`;
    case 'due': return e.mode === 'auto' ? `Due now, automatic${e.reason ? ` · ${e.reason}` : ''}` : `Waiting for your approval${e.reason ? ` · ${e.reason}` : ''}`;
    default: return `${e.status[0].toUpperCase()}${e.status.slice(1)}${e.reason ? ` · ${e.reason}` : ''}`;
  }
}

function Step({ n, title, done, children }) {
  return <section className={`client-step ${done ? 'done' : ''}`}><h4><span>{n}</span>{title}{done && <CheckCircle2 size={15} />}</h4>{children}</section>;
}
function Action({ done, label, onClick, disabled }) {
  return <button className={`btn ${done ? 'is-done' : ''}`} disabled={!!done || disabled} onClick={onClick}>{done ? <CheckCircle2 size={14} /> : <Sparkles size={14} />} {label}{done ? ` · ${ymd(done)}` : ''}</button>;
}
function Field({ label, value, onChange, type = 'text', area }) {
  return <label className="client-field">{label}{area ? <textarea className="input" rows="3" value={value || ''} onChange={e => onChange(e.target.value)} /> : <input className="input" type={type} value={value ?? ''} onChange={e => onChange(e.target.value)} />}</label>;
}

function MeetingForm({ meeting, onSave }) {
  const local = at => (at ? new Date(new Date(at).getTime() - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  const [m, setM] = useState({ start: local(meeting?.start), end: local(meeting?.end), meetUrl: meeting?.meetUrl || '', title: meeting?.title || '' });
  const valid = m.start && m.end && new Date(m.end) > new Date(m.start);
  const save = () => {
    const start = new Date(m.start).toISOString(), end = new Date(m.end).toISOString();
    if (!meeting?.bookedAt) onSave({ id: newId(), status: 'booked', bookedAt: nowIso(), start, end, meetUrl: m.meetUrl, title: m.title });
    else onSave({ ...meeting, start, end, meetUrl: m.meetUrl, title: m.title, status: meeting.start !== start ? 'rescheduled' : meeting.status, changedAt: meeting.start !== start ? nowIso() : meeting.changedAt });
  };
  return (
    <div className="client-meeting">
      <div className="client-grid">
        <label className="client-field">Meeting start (your time)<input className="input" type="datetime-local" value={m.start} onChange={e => setM({ ...m, start: e.target.value })} /></label>
        <label className="client-field">Meeting end<input className="input" type="datetime-local" value={m.end} onChange={e => setM({ ...m, end: e.target.value })} /></label>
        <label className="client-field">Google Meet link<input className="input" value={m.meetUrl} onChange={e => setM({ ...m, meetUrl: e.target.value })} /></label>
        <label className="client-field">Title (optional)<input className="input" value={m.title} placeholder="Discovery call" onChange={e => setM({ ...m, title: e.target.value })} /></label>
      </div>
      <div className="client-actions">
        <button className="btn" disabled={!valid} onClick={save}><CalendarClock size={14} /> {meeting?.bookedAt ? 'Update meeting (E6 if moved)' : 'Save meeting (E4, E5)'}</button>
        {meeting?.bookedAt && meeting.status !== 'cancelled' && <button className="btn btn-ghost" onClick={() => onSave({ ...meeting, status: 'cancelled', changedAt: nowIso() })}><X size={14} /> Cancel meeting</button>}
      </div>
      <p className="journey-hint">Booking from the Leads page creates the Google Calendar invite. Record the time here so the confirmation and reminder follow.</p>
    </div>
  );
}

function InvoiceForm({ kind, label, defaults = {}, onSave, milestoneId }) {
  const [inv, setInv] = useState({ number: '', amount: defaults.amount ?? '', dueDate: ymd(addDays(nowIso(), 7)), paymentLink: '' });
  const ok = inv.number && Number(inv.amount) > 0 && inv.dueDate;
  return (
    <div className="client-invoice-form">
      <div className="client-grid">
        <Field label="Invoice number" value={inv.number} onChange={v => setInv({ ...inv, number: v })} />
        <Field label="Amount (USD)" type="number" value={inv.amount} onChange={v => setInv({ ...inv, amount: v })} />
        <Field label="Due date" type="date" value={inv.dueDate} onChange={v => setInv({ ...inv, dueDate: v })} />
        <Field label="Payment link (Stripe, Wise...)" value={inv.paymentLink} onChange={v => setInv({ ...inv, paymentLink: v })} />
      </div>
      <button className="btn btn-primary" disabled={!ok} onClick={() => onSave({ ...inv, kind, milestoneId, amount: Number(inv.amount) })}><Plus size={14} /> {label}</button>
    </div>
  );
}

function Milestones({ f, setFacts, updateList, addInvoice }) {
  const [name, setName] = useState('');
  const list = f.milestones || [];
  return (
    <div className="client-sub">
      <h5>Milestones</h5>
      {list.map(m => (
        <div key={m.id} className="client-milestone">
          <strong>{m.name}</strong>
          <div className="client-grid">
            <Field label="Review link" value={m.reviewLink} onChange={v => updateList('milestones', m.id, { reviewLink: v })} />
            <Field label="Feedback due" type="date" value={m.feedbackDue} onChange={v => updateList('milestones', m.id, { feedbackDue: v })} />
          </div>
          <div className="client-actions">
            <Action done={m.deliveredAt} label="Delivered for review (E23)" disabled={!m.reviewLink || !m.feedbackDue} onClick={() => updateList('milestones', m.id, { deliveredAt: nowIso() })} />
            <Action done={m.feedbackAt} label="Feedback received" disabled={!m.deliveredAt} onClick={() => updateList('milestones', m.id, { feedbackAt: nowIso() })} />
            <Action done={m.acceptedAt} label="Accepted" disabled={!m.deliveredAt} onClick={() => updateList('milestones', m.id, { acceptedAt: nowIso() })} />
          </div>
          {m.acceptedAt && !(f.invoices || []).some(i => i.milestoneId === m.id) && <InvoiceForm kind="milestone" milestoneId={m.id} label="Issue milestone invoice (E26)" defaults={{ amount: f.quote?.total ? Math.round(Number(f.quote.total) * 30) / 100 : '' }} onSave={addInvoice} />}
        </div>
      ))}
      <div className="client-inline"><input className="input" placeholder="Milestone name, e.g. Design approved" value={name} onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim()} onClick={() => { setFacts(x => ({ milestones: [...(x.milestones || []), { id: newId(), name: name.trim() }] })); setName(''); }}><Plus size={14} /> Add</button></div>
    </div>
  );
}

function Changes({ f, setFacts, updateList }) {
  const [c, setC] = useState({ number: '', title: '', summary: '', cost: '', timeline: '', link: '' });
  const ok = c.number && c.title && c.summary && c.cost !== '' && c.timeline;
  return (
    <div className="client-sub">
      <h5>Change requests</h5>
      {(f.changes || []).map(x => <div key={x.id} className="client-invoice"><span>{x.number} · {x.title}</span><span>{fmtUsd(x.cost)} USD · {x.timeline}</span>{x.approvedAt ? <span className="journey-badge ok">Approved</span> : <button className="btn" onClick={() => updateList('changes', x.id, { approvedAt: nowIso() })}>Mark approved</button>}</div>)}
      <div className="client-grid">
        <Field label="CR number" value={c.number} onChange={v => setC({ ...c, number: v })} />
        <Field label="Title" value={c.title} onChange={v => setC({ ...c, title: v })} />
        <Field label="Cost impact (USD)" type="number" value={c.cost} onChange={v => setC({ ...c, cost: v })} />
        <Field label="Timeline impact" value={c.timeline} onChange={v => setC({ ...c, timeline: v })} />
      </div>
      <Field label="What changes" area value={c.summary} onChange={v => setC({ ...c, summary: v })} />
      <Field label="Signing link (optional)" value={c.link} onChange={v => setC({ ...c, link: v })} />
      <button className="btn" disabled={!ok} onClick={() => { setFacts(x => ({ changes: [...(x.changes || []), { id: newId(), raisedAt: nowIso(), ...c }] })); setC({ number: '', title: '', summary: '', cost: '', timeline: '', link: '' }); }}><Plus size={14} /> Raise change request (E25)</button>
    </div>
  );
}

function ProjectStatus({ f, setFacts }) {
  const [note, setNote] = useState(f.statusNote || '');
  const [billing, setBilling] = useState(f.billingNote || '');
  return (
    <section className="client-step">
      <h4><span>!</span>Pause or cancel</h4>
      <div className="client-grid">
        <Field label="Work completed so far" value={note} onChange={setNote} />
        <Field label="Billing note" value={billing} onChange={setBilling} />
      </div>
      <div className="client-actions">
        {f.status ? <button className="btn" onClick={() => setFacts({ status: null, statusChangedAt: nowIso() })}><Play size={14} /> Resume project</button> : <>
          <button className="btn" onClick={async () => (await ask('Other emails stop and a pause note (E31) is drafted for your approval.', { title: 'Put this project on hold?', confirmText: 'Put on hold', danger: false })) && setFacts({ status: 'paused', statusChangedAt: nowIso(), statusNote: note, billingNote: billing })}><Pause size={14} /> Put on hold</button>
          <button className="btn btn-ghost" onClick={async () => (await ask('Other emails stop and a closure note (E31) is drafted for your approval.', { title: 'Cancel this project?', confirmText: 'Cancel project', danger: true })) && setFacts({ status: 'cancelled', statusChangedAt: nowIso(), statusNote: note, billingNote: billing })}><X size={14} /> Cancel project</button>
        </>}
      </div>
    </section>
  );
}

function Rules({ settings, updateSettings }) {
  const sender = settings.sender;
  const setSender = patch => updateSettings({ sender: { ...sender, ...patch } });
  const setRule = (id, patch) => updateSettings({ rules: { ...settings.rules, [id]: { ...(settings.rules[id] || {}), ...patch } } });
  return (
    <div className="journey-rules">
      <section className="glass journey-panel">
        <h2>Sender details</h2>
        <p className="journey-hint">These fill the signature and links in every email.</p>
        <div className="client-grid">
          <Field label="Your name" value={sender.name} onChange={v => setSender({ name: v })} />
          <Field label="Your title" value={sender.title} onChange={v => setSender({ title: v })} />
          <Field label="Booking link (calendar page)" value={sender.bookingLink} onChange={v => setSender({ bookingLink: v })} />
          <Field label="Project lead name" value={sender.projectLead} onChange={v => setSender({ projectLead: v })} />
          <Field label="Default payment link" value={sender.paymentLink} onChange={v => setSender({ paymentLink: v })} />
          <Field label="Review / testimonial link" value={sender.testimonialLink} onChange={v => setSender({ testimonialLink: v })} />
        </div>
        <Field label="Bank transfer details (Wise or Payoneer)" area value={sender.bankDetails} onChange={v => setSender({ bankDetails: v })} />
        <div className="client-grid">
          <label className="client-field">Default client time zone<TzInput value={settings.defaultTimezone} onChange={v => updateSettings({ defaultTimezone: v })} /></label>
          <Field label="Max non-urgent emails per client per day" type="number" value={settings.dailyCap} onChange={v => updateSettings({ dailyCap: Math.max(1, Number(v) || 1) })} />
        </div>
      </section>
      <section className="glass journey-panel">
        <h2>Rules</h2>
        <p className="journey-hint"><ShieldCheck size={14} /> Emails about money, contracts and scope are locked to approval. Every rule stops for a client who replied, a paused project, or a lead with no email.</p>
        <table className="data-table journey-table">
          <thead><tr><th>#</th><th>Email</th><th>Stage</th><th>Mode</th><th>On</th></tr></thead>
          <tbody>
            {EVENTS.map(e => {
              const r = settings.rules[e.id] || {};
              return (
                <tr key={e.id}>
                  <td className="journey-code">{e.id}</td>
                  <td>{e.name}</td>
                  <td>{STAGE_LABEL[e.stage]}</td>
                  <td>{LOCKED_APPROVE.has(e.id) ? <span className="journey-badge">Approve (locked)</span> : <select className="input" value={r.mode || e.mode} onChange={ev => setRule(e.id, { mode: ev.target.value })}><option value="auto">Automatic</option><option value="approve">Approve</option></select>}</td>
                  <td><input type="checkbox" className="checkbox" checked={r.enabled !== false} onChange={ev => setRule(e.id, { enabled: ev.target.checked })} aria-label={`${e.id} enabled`} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Templates({ leads, settings, sent }) {
  const ids = Object.keys(TEMPLATES);
  const [id, setId] = useState('E11');
  const [leadId, setLeadId] = useState('');
  const sample = { id: 'sample', name: 'Jordan Lee', company: 'Northwind', email: 'jordan@example.com', service: 'a SaaS web app', timezone: 'America/New_York', journey: { facts: { projectName: 'Northwind customer portal', quote: { number: 'Q-2026-014', total: 6400, timelineWeeks: 8, validUntil: ymd(addDays(nowIso(), 14)), scope: 'Customer portal with billing, roles and analytics' } } } };
  const lead = leads.find(l => l.id === leadId) || sample;
  const r = renderTemplate(id, buildContext(lead, settings, {}, sent));
  const ev = EVENT_BY_ID[id.replace(/[a-z]+$/, '')];
  return (
    <div className="journey-templates">
      <section className="glass journey-panel">
        <div className="client-grid">
          <label className="client-field">Email<select className="input" value={id} onChange={e => setId(e.target.value)}>{ids.map(t => <option key={t} value={t}>{t} · {EVENT_BY_ID[t.replace(/[a-z]+$/, '')]?.name}{/[a-z]$/.test(t) ? ` (${t.replace(/^E\d+/, '')})` : ''}</option>)}</select></label>
          <label className="client-field">Preview with<select className="input" value={leadId} onChange={e => setLeadId(e.target.value)}><option value="">Sample client</option>{leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        </div>
        <p className="journey-hint">{ev?.mode === 'auto' && !LOCKED_APPROVE.has(ev.id) ? 'Sends automatically when complete.' : 'Waits for your approval.'} Words in [brackets] are details still to fill.</p>
      </section>
      <article className="glass journey-email">
        <div className="journey-email-subject"><Clock3 size={14} /> {r.subject}</div>
        <pre>{r.body}</pre>
      </article>
    </div>
  );
}
