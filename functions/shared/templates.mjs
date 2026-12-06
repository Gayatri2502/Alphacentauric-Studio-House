// Client-journey email templates (E1-E31). Shared by the tracker (preview, approval)
// and Cloud Functions (sending), so what you approve is exactly what is sent.
//
// Placeholders: {{name}}. A line that starts with "?" is optional: it is kept
// (without the "?") only when every placeholder on it has a value; otherwise it is
// dropped. A placeholder on any other line is required: if it has no value the
// email cannot be sent automatically and the tracker asks you to fill it in.

export const SIGNATURE = `Warm regards,

{{sender_name}}
?{{sender_title}}
Alphacentauric Studio | Design, software and AI solutions for growing businesses
alphacentauric.com
?Book a call: {{booking_link}}`;

export const TEMPLATES = {
  E1: {
    subject: 'Thank you, {{first_name}}. Your enquiry about {{service}} is with our team',
    body: `Hi {{first_name}},

Thank you for reaching out to Alphacentauric Studio, and for considering us for {{service}}?{{company_for}}.

Your enquiry has been received and assigned to a senior member of our team, who will review it personally and reply within one business day with initial thoughts and suggested next steps.

?If you would prefer to talk it through sooner, you can book a time directly here: {{booking_link}}

To help us prepare, it is useful to know your ideal launch date, any websites or products you admire, and an approximate budget range. Simply reply to this email with whatever you have; rough notes are perfectly fine.

We look forward to learning more about what you are building.`,
  },
  E2: {
    subject: 'Next step for {{project_name}}: a 30-minute discovery call',
    body: `Hi {{first_name}},

Thank you for sharing the details of {{project_name}}. Having reviewed your enquiry, I believe this is an excellent fit for our work in {{service}}, and I would love to understand your goals in more depth.

I would like to invite you to a complimentary 30-minute discovery call. In that time we will:

1. Understand your business goals and what success looks like for this project
2. Walk through scope, must-have features and your preferred timeline
3. Discuss budget openly, so the proposal you receive is realistic and useful
4. Answer any questions about how we work, communicate and deliver

You will leave the call with a clear picture of the approach we would recommend, and within {{proposal_days}} business days you will receive a tailored proposal with fixed pricing.

Please choose a time that suits you: {{booking_link}}
The calendar shows slots in your local time zone.

I look forward to speaking with you.`,
  },
  E3: {
    subject: 'Re: Next step for {{project_name}}',
    body: `Hi {{first_name}},

I wanted to follow up on my note from earlier this week, in case it was buried under a busy inbox.

We would still be glad to help with {{project_name}}. A short discovery call is the quickest way for us to understand your priorities and give you a clear, no-obligation recommendation on scope, timeline and cost.

You can book a time here: {{booking_link}}

If the timing is not right at the moment, that is completely understandable. Just reply with "later" and I will check back with you in a month. And if you have already chosen another partner, I would genuinely appreciate a quick note so I can close your file.`,
  },
  E4: {
    subject: 'Confirmed: {{meeting_title}} on {{meeting_date_local}}',
    body: `Hi {{first_name}},

Thank you for booking time with us. Your call is confirmed:

Date: {{meeting_date_local}}
Time: {{meeting_time_local}} ({{client_timezone}})
Duration: {{meeting_duration}} minutes
?Join: {{meet_link}} (also in your calendar invitation)

To make the most of our time together, it would be helpful (but not essential) to have:

- Two or three examples of websites, apps or products you admire
- Your target launch date and any fixed deadlines
- Your approximate budget range
- The names of anyone else involved in the decision, if they would like to join

If anything changes, you can reschedule using the link in the calendar invitation.

Speak soon,`,
  },
  E5: {
    subject: 'Reminder: our call tomorrow at {{meeting_time_local}} ({{client_timezone}})',
    body: `Hi {{first_name}},

A quick reminder that we are meeting tomorrow, {{meeting_date_local}}, at {{meeting_time_local}} ({{client_timezone}}).

?Join here: {{meet_link}}

Our agenda:
1. Your goals and what success looks like
2. Scope and priorities
3. Timeline and budget
4. Next steps

If you need to move the call, please use the link in the calendar invitation and pick any time that works better. We look forward to speaking with you.`,
  },
  E6: {
    subject: 'Updated: {{meeting_title}}',
    body: `Hi {{first_name}},

This is to confirm that our meeting has been {{rescheduled_or_cancelled}}.

?New date and time: {{new_meeting_date_local}} ({{client_timezone}}).
?Join: {{meet_link}}
?If you would like to rebook, please choose any convenient time here: {{rebook_link}}

Your calendar invitation has been updated accordingly. Thank you for your flexibility, and please let me know if there is anything I can prepare in the meantime.`,
  },
  E7: {
    subject: 'Recap of our call, and next steps for {{project_name}}',
    attachment: 'brief',
    body: `Hi {{first_name}},

Thank you for your time today. It was a pleasure learning about {{company_or_business}} and your plans for {{project_name}}.

Here is a summary of what we discussed:

{{call_summary}}

Agreed next steps:

1. You: complete the attached onboarding brief (about 15 minutes). It captures the details we need to price the project accurately: goals, audience, features, content, integrations and timeline.
2. Us: once we receive it, we will prepare a tailored proposal with fixed pricing and a milestone plan within {{proposal_days}} business days.

A note on security: please do not include passwords, API keys or login details in the brief. We will request access securely only once the project begins.

If I have missed or misunderstood anything above, just reply and I will correct it. Thank you again; we are excited about the potential of this project.`,
  },
  E8: {
    subject: 'Your project brief for {{project_name}}',
    attachment: 'brief',
    body: `Hi {{first_name}},

I hope your week is going well. I wanted to check in on the onboarding brief I shared on {{brief_sent_date}}.

Once we have it, we can finalise your proposal and hold a place in our production schedule for you.

If some questions are difficult to answer, that is completely normal. Leave them blank and we will cover them together.
?Alternatively, we can complete the brief with you on a 15-minute call: {{booking_link}}

I have attached the brief again here for convenience.`,
  },
  E9: {
    subject: 'Mutual NDA for {{project_name}}, ready for signature',
    body: `Hi {{first_name}},

Before we exchange detailed or confidential information about {{project_name}}, I have prepared our standard mutual non-disclosure agreement.

In brief, it:

- Protects both parties equally: anything confidential that either side shares stays confidential
- Covers business plans, designs, code, data and commercial terms
- Remains in force for {{nda_term_years}} years

You can review and sign it here: {{nda_link}}

If your company prefers to use its own NDA, please send it over and we will be happy to review it instead.`,
  },
  E10: {
    subject: 'Reminder: mutual NDA awaiting your signature',
    body: `Hi {{first_name}},

A friendly reminder that the mutual NDA for {{project_name}} is ready for your signature: {{nda_link}}

As soon as it is signed, we can review your materials in detail and move forward with your proposal. If you have any questions about the terms, or your legal team would like changes, simply reply and we will work through them together.`,
  },
  E11: {
    subject: 'Your proposal for {{project_name}}: ${{quote_total_usd}} over {{timeline_weeks}} weeks',
    body: `Hi {{first_name}},

Thank you for the time and detail you have shared with us. I am pleased to share our proposal for {{project_name}} ({{quote_number}}).
?You can view the full proposal here: {{proposal_link}}

At a glance:

Scope: {{quote_scope}}
Investment: {{quote_total_usd}} USD, fixed price
Timeline: {{timeline_weeks}} weeks from kickoff
Payments: {{payment_schedule}}
Included: two revision rounds per milestone, full source code and IP transfer, 30 days of post-launch support
Valid until: {{quote_valid_until}}

?Why we have recommended this approach: {{recommendation}}

The proposal sets out each milestone, its deliverables and how we will measure success, so you know exactly what you are investing in at every stage.

Next steps, if you are happy to proceed:
1. Reply "Approved" to this email
2. We send the Service Agreement and Statement of Work for signature
3. Once signed and the deposit is received, we schedule your kickoff, typically within two business days

?I would be glad to walk you and your team through the proposal on a short call: {{booking_link}}

Thank you for the opportunity to earn your business.`,
  },
  E12: {
    subject: 'Any questions on the {{project_name}} proposal?',
    body: `Hi {{first_name}},

I wanted to check whether you have had a chance to review the proposal for {{project_name}}, and whether any questions have come up.

Clients often ask us at this stage about:

- Phasing: starting with a smaller first release and adding features later to reduce upfront cost
- Timeline: whether launch can be brought forward for a specific date
- Payment structure: alternative milestone splits for budgeting purposes

If any of these, or anything else, would make the proposal a better fit, I would be happy to revise it.
?A 15-minute call is often the fastest way to resolve open points: {{booking_link}}`,
  },
  E13: {
    subject: 'Your {{project_name}} proposal is held until {{quote_valid_until}}',
    body: `Hi {{first_name}},

A courtesy note that the pricing and start date in our proposal for {{project_name}} are reserved for you until {{quote_valid_until}}.

After that date we release the production slot to other projects, which may move your earliest start date and require us to recheck pricing.

If you would like to proceed, simply reply "Approved" and I will send the agreement the same day. If you need a little more time to decide, just let me know and I will do my best to extend the hold.`,
  },
  E14: {
    subject: 'Update on your {{project_name}} proposal',
    body: `Hi {{first_name}},

The proposal we prepared for {{project_name}} reached its validity date on {{quote_valid_until}}.

If the project is still on your roadmap, I would be very happy to refresh it. We will recheck availability and send an updated version within two business days, taking into account anything that has changed on your side.

Would you like me to prepare an updated proposal? A one-line reply is all I need.`,
  },
  E15: {
    subject: 'Thank you, {{first_name}}',
    body: `Hi {{first_name}},

Thank you for letting us know your decision, and for the time and openness you brought to our conversations about {{project_name}}.

If you are willing to share it, I would value one line of feedback on what influenced your choice. It genuinely helps us improve how we work.

Should your plans change, or another project come up in future, we would be delighted to help. I wish you and your team every success with the launch.`,
  },
  E16: {
    subject: '{{project_name}}: agreement and statement of work for signature',
    body: `Hi {{first_name}},

Thank you for approving our proposal. The whole team is looking forward to working with you on {{project_name}}.

To formalise the engagement, two documents are ready for your signature here: {{agreement_link}}

1. Service Agreement: our general terms, covering confidentiality, intellectual property, payment terms, warranties and liability.
2. Statement of Work (SOW): the specific deliverables, milestones, timeline and acceptance criteria for {{project_name}}, matching the approved proposal ({{quote_number}}, {{quote_total_usd}} USD).

A few points clients often ask about:

- Intellectual property: full ownership of the source code and deliverables transfers to you on final payment.
- Changes: any change to scope is agreed in writing through a short change request before work begins on it, so there are never surprise costs.
- Acceptance: each milestone has clear criteria, so we both know when it is complete.

Once both documents are signed, I will send the deposit invoice and confirm kickoff dates.
?We are holding {{planned_start}} as your start date.

If your legal team has questions or would like amendments, please reply and we will address them promptly.`,
  },
  E17: {
    subject: 'Reminder: {{project_name}} agreement awaiting signature',
    body: `Hi {{first_name}},

A friendly reminder that the Service Agreement and Statement of Work for {{project_name}} are ready for your signature: {{agreement_link}}

?We are currently holding {{planned_start}} as your start date, and signing soon helps us keep that slot reserved.

If anything in the terms needs discussion, or your legal team is reviewing them, just let me know and I will make sure the plan accounts for it.`,
  },
  E18: {
    subject: 'Invoice {{invoice_number}}: deposit to begin {{project_name}}',
    body: `Hi {{first_name}},

Thank you for signing the agreement. We are delighted to officially welcome you as a client.

Here are the details of invoice {{invoice_number}} for the project deposit:

Amount: {{amount_usd}} USD ({{deposit_pct}}% of {{quote_total_usd}} USD)
Due date: {{due_date}}
?Covers: project setup and the first milestone, {{first_milestone}}

You can pay securely here: {{payment_link}}
?Bank transfer details (Wise or Payoneer): {{bank_details}}

As soon as the payment clears, you will receive a receipt and an invitation to your kickoff call.

If your accounts team needs a purchase order number, a W-8BEN-E or other supplier paperwork, please let me know and I will provide it.`,
  },
  E19: {
    subject: 'Reminder: deposit invoice {{invoice_number}} for {{project_name}}',
    body: `Hi {{first_name}},

A quick reminder that the deposit invoice {{invoice_number}} for {{amount_usd}} USD was due on {{due_date}}.

You can pay securely here: {{payment_link}}

We are keeping your place in our schedule, and the project begins as soon as the deposit is received.

If payment is already on its way, thank you, and please ignore this note, or reply with the transfer reference so we can match it. If anything is holding things up on your side, let me know and I will be glad to help.`,
  },
  E20: {
    subject: 'Welcome aboard, {{first_name}}. {{project_name}} is officially underway',
    body: `Hi {{first_name}},

We have received your payment of {{amount_usd}} USD. Thank you!
?Your receipt reference is {{receipt_number}}.

On behalf of everyone at Alphacentauric Studio, welcome. We are excited to bring {{project_name}} to life with you.

Here is what happens next:

1. Kickoff call, within 2 business days. You will receive an invitation shortly.
2. Your point of contact: {{project_lead_name}}, who will lead your project day to day.
3. A clear rhythm: a written progress update every Friday, and a review call at each milestone.

Our commitment to you is simple: clear communication, no surprises on cost or timeline, and work we are proud to put our name to.

Thank you for your trust.`,
  },
  E21: {
    subject: "Let's kick off {{project_name}}: please choose a time",
    body: `Hi {{first_name}},

We are ready to get started. Please choose a 45-minute slot for our kickoff call: {{booking_link}}

Agenda:
1. Introductions to the team working on your project
2. Project goals and how we will measure success
3. Milestone plan and key dates
4. Communication: weekly updates, review calls and response times
5. What we need from you, and when

To help us start quickly, it would be great to have the following ready:

- Brand assets: logo files, colours, fonts and guidelines
- Content: copy, images or product data, or the names of those who will supply them
- Access: accounts or systems we will need, which we will request through a secure channel (never by email)
- Decision-makers: who gives final approval at each milestone

Please invite anyone from your side who will be involved in reviews or approvals. Looking forward to it!`,
  },
  E22: {
    subject: '{{project_name}}: weekly update for the week ending {{week_ending}}',
    body: `Hi {{first_name}},

Here is your update for this week.

Overall status: {{status_label}}
?Current milestone: {{current_milestone}}

Completed this week
{{done_this_week}}

Planned for next week
{{next_week}}

Decisions or input needed from you
{{client_actions}}

?Risks and how we are handling them: {{risks}}
?Next milestone: {{next_milestone}}
?You can see the latest work here: {{preview_link}}

As always, if you have any questions or would like to discuss anything, just reply to this email.

Have a great weekend.`,
  },
  E23: {
    subject: 'Ready for your review: {{milestone_name}} for {{project_name}}',
    body: `Hi {{first_name}},

I am pleased to share that {{milestone_name}} is complete and ready for your review.

Review link: {{review_link}}

?What is included: {{milestone_deliverables}}
?What to check (from the acceptance criteria in our SOW): {{acceptance_checklist}}

How to give feedback:
- Please collect all comments from your team into one reply, or comment directly in the review link
- This milestone includes two rounds of revisions; consolidated feedback helps us use them well
- Please share feedback by {{feedback_due}} to keep the project on schedule

?If you would like us to walk you through it live, we would be glad to: {{booking_link}}

We are proud of how this has come together and look forward to your thoughts.`,
  },
  E24: {
    subject: 'Your feedback on {{milestone_name}}',
    body: `Hi {{first_name}},

I wanted to check in on {{milestone_name}}, which we shared for review on {{review_sent_date}}.

Your feedback is the one thing we need to keep {{project_name}} on track. If your team is short on time, any of these works:

- A quick "Approved" if everything looks good
- A few bullet points on what to change
?- A 15-minute call where we go through it together: {{booking_link}}

If the review is taking longer because of other priorities, no problem at all. Just let me know and we will adjust the plan together.`,
  },
  E25: {
    subject: 'Change request {{cr_number}} for {{project_name}}: {{change_title}}',
    body: `Hi {{first_name}},

Thank you for raising {{change_title}}. As agreed, we have prepared change request {{cr_number}} so you have full clarity on its impact before we proceed.

Summary of the change
{{change_summary}}

Impact
- Cost: {{cost_impact_usd}} USD
- Timeline: {{timeline_impact}}

Options
1. Approve the change as described
2. Schedule it as a phase 2 item after launch, keeping the current date and budget
3. Leave the scope as it is

To approve, simply reply "Approved: {{cr_number}}".
?Or sign the change request here: {{change_link}}

Until it is approved, we will continue with the originally agreed scope, so nothing is held up.`,
  },
  E26: {
    subject: 'Invoice {{invoice_number}}: milestone payment for {{project_name}}',
    body: `Hi {{first_name}},

Thank you for approving {{milestone_name}}. It is a significant step for {{project_name}}.

As set out in our agreement, here are the details of invoice {{invoice_number}} for the milestone payment:

Amount: {{amount_usd}} USD
Due date: {{due_date}}
Pay: {{payment_link}}
?Bank transfer details: {{bank_details}}

?Next up: {{next_milestone}}.

Thank you for being such a responsive partner on this project.`,
  },
  E27a: {
    subject: 'Invoice {{invoice_number}} is due on {{due_date}}',
    body: `Hi {{first_name}},

A courtesy reminder that invoice {{invoice_number}} for {{amount_usd}} USD is due on {{due_date}}.

You can pay securely here: {{payment_link}}

If payment has already been sent, thank you, and please reply with the transfer reference so we can match it. If there is a problem with the invoice, let me know and I will gladly help.`,
  },
  E27b: {
    subject: 'Invoice {{invoice_number}} is due today',
    body: `Hi {{first_name}},

Just a reminder that invoice {{invoice_number}} for {{amount_usd}} USD is due today.

You can pay securely here: {{payment_link}}

If payment has already been sent, thank you, and please reply with the transfer reference so we can match it.`,
  },
  E27c: {
    subject: 'Invoice {{invoice_number}}: payment now 7 days overdue',
    body: `Hi {{first_name}},

Our records show that invoice {{invoice_number}} for {{amount_usd}} USD, due on {{due_date}}, remains unpaid.

You can pay securely here: {{payment_link}}

If payment has already been sent, thank you, and please reply with the transfer reference so we can match it. If you need different payment terms, let me know and I will gladly help find a solution.`,
  },
  E27d: {
    subject: 'Invoice {{invoice_number}}: overdue payment, action needed',
    body: `Hi {{first_name}},

Invoice {{invoice_number}} for {{amount_usd}} USD is now 14 days past its due date of {{due_date}}. We would very much like to avoid any delay to your project, so I wanted to raise it directly.

You can pay securely here: {{payment_link}}

If payment has already been sent, please reply with the transfer reference so we can match it. If something is holding the payment up, a quick reply or call would help us find a solution together.`,
  },
  E28: {
    subject: '{{project_name}} is complete: your handover pack and sign-off',
    body: `Hi {{first_name}},

I am delighted to let you know that {{project_name}} is complete. Thank you for your trust, collaboration and quick decisions throughout; they made a real difference.

Your handover pack includes:
{{handover_items}}

?Results so far: {{early_results}}

Final step: sign-off
Please review the deliverables against the acceptance criteria in our Statement of Work, then sign the Project Completion and Acceptance Certificate here: {{certificate_link}}

If anything is not quite right, please tell us before signing and we will resolve it first. Your satisfaction matters more to us than the paperwork.

?We would also be glad to book a short handover call to walk your team through everything: {{booking_link}}`,
  },
  E29: {
    subject: 'Final invoice {{invoice_number}} for {{project_name}}, with our thanks',
    body: `Hi {{first_name}},

Thank you for signing off {{project_name}}. It has been a genuine pleasure working with you.

Here are the details of the final invoice:

Amount: {{amount_usd}} USD
Due date: {{due_date}}
Pay: {{payment_link}}
?Bank transfer details: {{bank_details}}

On receipt of the final payment:
- Full ownership of the source code and all deliverables transfers to you, as set out in our agreement
- Your 30-day support period begins, during which we fix any bugs in the delivered work at no cost

Thank you again for choosing Alphacentauric Studio.`,
  },
  E30a: {
    subject: 'How is {{project_name}} performing, {{first_name}}?',
    body: `Hi {{first_name}},

It has been a week since {{project_name}} was completed, and I wanted to check in personally.

- Is everything running smoothly for you and your users?
- Has anything come up that we can help with?

As a reminder, you are covered by our bug-fix support until {{support_end_date}}. Simply reply to this email if anything needs attention.

?One small favour: if you were happy with our work, a short review would mean a great deal to a growing studio like ours. It takes about two minutes: {{testimonial_link}}

Thank you again for the opportunity to work together.`,
  },
  E30b: {
    subject: 'Your {{project_name}} support period ends on {{support_end_date}}',
    body: `Hi {{first_name}},

A quick note that your 30-day support period for {{project_name}} ends on {{support_end_date}}. If you have noticed anything that needs fixing, please let us know before then and we will take care of it at no cost.

If you would like ongoing help with updates, improvements or new features after that, we offer flexible monthly support plans, and I would be glad to share the options.

?And if you have not had a chance yet, a short review would mean a lot to us: {{testimonial_link}}

Thank you again for the opportunity to work together.`,
  },
  E31pause: {
    subject: '{{project_name}}: confirmation that the project is on hold',
    body: `Hi {{first_name}},

Following our conversation, this email confirms that {{project_name}} is on hold with effect from {{effective_date}}.

Where things stand
?- Work completed: {{completed_summary}}
?- Billing: {{billing_note}}

We will keep your project files safely archived. When you are ready to resume, just reply to this email and we will confirm a restart date based on team availability, usually within two weeks.

Thank you for working with us. Our door is always open.`,
  },
  E31cancel: {
    subject: '{{project_name}}: confirmation that the project is closed',
    body: `Hi {{first_name}},

Following our conversation, this email confirms that {{project_name}} is closed with effect from {{effective_date}}.

Where things stand
?- Work completed: {{completed_summary}}
?- Billing: {{billing_note}}

If you need anything to transition the project to another team, we will be happy to help.

Thank you for working with us. Whatever the future holds for {{project_name}}, our door is always open.`,
  },
};

const PH = /\{\{(\w+)\}\}/g;
const filled = v => v !== undefined && v !== null && String(v).trim() !== '';

function renderText(text, ctx, missing) {
  const out = [];
  for (const raw of text.split('\n')) {
    if (raw.startsWith('?')) {
      const line = raw.slice(1);
      const names = [...line.matchAll(PH)].map(m => m[1]);
      if (names.every(n => filled(ctx[n]))) out.push(line.replace(PH, (_, n) => String(ctx[n])));
      continue;
    }
    // Inline optional fragment: "?{{x}}" inside a line.
    const line = raw.replace(/\?\{\{(\w+)\}\}/g, (_, n) => (filled(ctx[n]) ? String(ctx[n]) : ''));
    out.push(line.replace(PH, (_, n) => {
      if (filled(ctx[n])) return String(ctx[n]);
      missing.add(n);
      return `[${n}]`;
    }));
  }
  return out.join('\n');
}

// "the Northwind project" is a good default name mid-sentence; capitalise it where a sentence starts.
const sentenceCase = text => text.replace(/(^|[.!?:]\s+|\n)(the|your) /g, (_, a, w) => `${a}${w[0].toUpperCase()}${w.slice(1)} `);

export function renderTemplate(templateId, ctx) {
  const t = TEMPLATES[templateId];
  if (!t) throw new Error(`Unknown template ${templateId}`);
  const missing = new Set();
  const subject = sentenceCase(renderText(t.subject, ctx, missing).replace(/\s+/g, ' ').trim());
  const main = renderText(t.body, ctx, missing);
  const signature = renderText(SIGNATURE, ctx, missing);
  const body = sentenceCase(`${main}\n\n${signature}`.replace(/\n{3,}/g, '\n\n').trim());
  return { subject, body, missing: [...missing], attachment: t.attachment || null };
}

// Placeholders a template uses that are required (not on optional lines).
export function requiredFields(templateId) {
  const r = renderTemplate(templateId, {});
  return r.missing;
}
