// Sample data for previewing Agent HQ before the HQ functions are deployed.
// Clearly labelled "Sample data" in the UI; nothing here is real.
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();

const p1 = "a1000000-0000-4000-8000-000000000001";
const p2 = "a1000000-0000-4000-8000-000000000002";
const p3 = "a1000000-0000-4000-8000-000000000003";

export function sampleSnapshot() {
  return {
    sample: true,
    at: new Date().toISOString(),
    prospects: [
      { id: p1, created_at: ago(180), company: "Northgate Dental Group", website: "https://northgate-dental.example", domain: "northgate-dental.example", country: "United States", city: "Austin", region: "Texas", category: "Dental clinic group", industry: "Dental", phone: "(512) 555-0142", socials: { instagram: "https://instagram.com/northgate" }, problems: ["Appointments only by phone", "No after-hours answers on the site", "Contact form has no confirmation"], potential_services: ["booking_system", "ai_agent"], research_summary: "Five-location dental group. Booking is phone-only, so after-hours enquiries are lost. An AI receptionist plus online booking fits.", contact_email: "info@northgate-dental.example", contact_source: "https://northgate-dental.example/contact", fit_score: 82, fit_reason: "Five-location group with phone-only booking.", status: "drafted", found_by_query: "dental clinic groups in United States official website contact", last_researched_at: ago(180) },
      { id: p2, created_at: ago(400), company: "Hartley & Co Accountants", website: "https://hartley-accountants.example", domain: "hartley-accountants.example", country: "United Kingdom", city: "Leeds", region: "West Yorkshire", category: "Accounting firm", industry: "Accounting", phone: "0113 496 0123", socials: {}, problems: ["Client documents collected by email", "No client portal"], potential_services: ["web_app", "automation"], research_summary: "Twelve-person practice. Clients email documents, so a secure upload portal with reminders would save hours each month.", contact_email: "hello@hartley-accountants.example", contact_source: "https://hartley-accountants.example", fit_score: 71, fit_reason: "Manual document collection.", status: "contacted", found_by_query: "independent accounting firms in United Kingdom official website contact", last_researched_at: ago(400) },
      { id: p3, created_at: ago(900), company: "Bayview Physio", website: "https://bayview-physio.example", domain: "bayview-physio.example", country: "United States", city: "San Diego", region: "California", category: "Physiotherapy clinic", industry: "Healthcare", phone: null, socials: { facebook: "https://facebook.com/bayviewphysio" }, problems: ["Site not mobile friendly"], potential_services: ["website"], research_summary: "Two clinics, dated site. A modern mobile site is the clear first step.", contact_email: null, contact_source: null, fit_score: 54, fit_reason: "Dated website.", status: "new", found_by_query: "physiotherapy clinics in United States", last_researched_at: ago(900) },
    ],
    scores: [
      { prospect_id: p1, fit_score: 82, priority: "hot", breakdown: { fit: 23, budget: 20, need: 22, reachability: 17 }, summary: "Strong fit", next_step: "Draft an intro email" },
      { prospect_id: p2, fit_score: 71, priority: "warm", breakdown: { fit: 19, budget: 17, need: 20, reachability: 15 }, summary: "Good fit", next_step: "Draft an intro email" },
      { prospect_id: p3, fit_score: 54, priority: "cold", breakdown: { fit: 15, budget: 12, need: 15, reachability: 12 }, summary: "Weak signals", next_step: "No shared inbox found: use the contact form manually" },
    ],
    pages: [
      { prospect_id: p1, url: "https://northgate-dental.example", title: "Northgate Dental Group", fetched_at: ago(180), robots_allowed: true },
      { prospect_id: p1, url: "https://northgate-dental.example/contact", title: "Contact us", fetched_at: ago(180), robots_allowed: true },
      { prospect_id: p2, url: "https://hartley-accountants.example", title: "Hartley & Co", fetched_at: ago(400), robots_allowed: true },
    ],
    approvals: [
      { id: "b1000000-0000-4000-8000-000000000001", created_at: ago(170), agent: "growth", kind: "outreach_email", title: "Intro email to Northgate Dental Group", to_name: "Northgate Dental Group team", to_email: "info@northgate-dental.example", subject: "After-hours bookings for your five clinics", body: "Hi Northgate Dental Group team,\n\nI noticed appointments at your clinics can only be booked by phone, so anyone looking in the evening has to wait until the morning.\n\nWe build small AI receptionists that answer common questions on your site and book straight into your calendar, so fewer patients drift to the next clinic on Google.\n\nWould a two-minute example for a multi-location practice be useful?\n\n--\nSample footer: postal address and opt-out line go here.", reason: "Fit 82/100: Five-location group with phone-only booking.", ref_table: "prospects", ref_id: p1, status: "pending", payload: {} },
      { id: "b1000000-0000-4000-8000-000000000002", created_at: ago(60), agent: "ops", kind: "onboarding", title: "Send onboarding brief to Seaside Bakery", to_name: "Seaside Bakery team", to_email: "hello@seaside-bakery.example", subject: "Your onboarding brief", body: "Approving sends the standard onboarding brief (PDF) with the existing workspace function.\n\nDraft project plan (internal, not sent):\n1. Discovery (1 wk): Scope doc\n2. Build (4 wk): Online ordering site\n3. Launch (1 wk): Live site and handover", reason: "Seaside Bakery was marked won.", ref_table: "prospects", ref_id: p2, status: "pending", payload: {} },
      { id: "b1000000-0000-4000-8000-000000000003", created_at: ago(1500), agent: "growth", kind: "outreach_email", title: "Intro email to Hartley & Co Accountants", to_email: "hello@hartley-accountants.example", subject: "Client documents without the email chase", body: "Sample", status: "sent", executed_at: ago(1400), payload: {} },
    ],
    tasks: [
      { id: "t1", created_at: ago(60), from_agent: "growth", to_agent: "ops", kind: "onboard_client", status: "awaiting_approval", priority: "high", attempts: 1, related_table: "prospects" },
      { id: "t2", created_at: ago(30), from_agent: "mimi", to_agent: "growth", kind: "dm_lead", status: "done", priority: "normal", attempts: 1, finished_at: ago(28) },
      { id: "t3", created_at: ago(20), from_agent: "growth", to_agent: "mimi", kind: "post_idea", status: "queued", priority: "normal", attempts: 0 },
      { id: "t4", created_at: ago(5), from_agent: "growth", to_agent: "ops", kind: "hot_lead_watch", status: "running", priority: "normal", attempts: 1 },
      { id: "t5", created_at: ago(2000), from_agent: "growth", to_agent: "ops", kind: "hot_lead_watch", status: "failed", priority: "normal", attempts: 5, error: "Supabase GET enquiries failed (HTTP 503)" },
    ],
    runs: [
      { id: 1, agent: "growth", job: "qualify", started_at: ago(6), finished_at: ago(6), ok: true, llm_calls: 1, llm_model: "llama3.1:8b" },
      { id: 2, agent: "growth", job: "prospect", started_at: ago(180), finished_at: ago(170), ok: true, llm_calls: 6, llm_model: "llama3.1:8b", stats: { found: 2, checked: 7, blocked: 1 } },
      { id: 3, agent: "ops", job: "daily", started_at: ago(240), finished_at: ago(239), ok: true, llm_calls: 0 },
      { id: 4, agent: "mimi", job: "sync", started_at: ago(25), finished_at: ago(25), ok: true, llm_calls: 0 },
      { id: 5, agent: "growth", job: "drafts", started_at: ago(170), finished_at: ago(169), ok: false, error: "Ollama did not answer in 180s" },
    ],
    events: [
      { id: 1, created_at: ago(3), agent: "growth", type: "lead_scored", summary: "WARM lead (68/100) from Riverside Vets: wants an online booking page." },
      { id: 2, created_at: ago(25), agent: "mimi", type: "post_ready", summary: "Post \"5-automations-for-clinics\" is drafted and waiting for your review in Mimi." },
      { id: 3, created_at: ago(60), agent: "ops", type: "milestones_ready", summary: "Project plan for Seaside Bakery: 3 phases, about 6 weeks." },
      { id: 4, created_at: ago(170), agent: "growth", type: "approval_requested", summary: "Waiting for your approval: Intro email to Northgate Dental Group" },
      { id: 5, created_at: ago(180), agent: "growth", type: "prospect_found", summary: "Northgate Dental Group (Austin) scored 82/100: Appointments only by phone" },
      { id: 6, created_at: ago(240), agent: "ops", type: "alert", summary: "Invoice INV-0012 for Seaside Bakery is 4 days overdue ($450 unpaid)." },
    ],
    reports: [
      { id: 1, created_at: ago(240), agent: "ops", period: "daily", period_start: new Date().toISOString().slice(0, 10), title: "Daily report (sample)", body_md: "# Daily report (sample)\n\n## Numbers for the last 24 hours\n- Website enquiries: 2 (1 hot, 1 warm)\n- Prospects found: 2; intro emails drafted: 1; sent by you: 0\n- Drafts waiting for your approval now: 2\n- Agent jobs: 9 runs, 1 failed\n\n## What to focus on\n- Approve or edit the Northgate draft today.\n- Ollama timed out once: keep the Mac plugged in during the 11:00 drafting run." },
    ],
  };
}
