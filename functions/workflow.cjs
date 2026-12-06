const { randomUUID } = require('node:crypto');
const DAY = 24 * 60 * 60 * 1000;
const EVENTS = Object.freeze(['lead_created','brief_requested','quote_sent','nda_requested','agreement_requested','advance_requested','payment_received','milestone_update','invoice_sent','change_requested','handover','support_followup','thank_you','discovery_scheduled','meeting_changed','brief_reminder','nda_reminder','quote_followup','quote_expired','quote_accepted','quote_declined','agreement_reminder','partial_payment_received','kickoff','feedback_reminder','change_reminder','acceptance_reminder','project_paused','project_cancelled']);
function validateQuote(input) {
  const total = Number(input.total);
  if (!input.name?.trim() || !input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) throw new Error('Client name and valid email are required');
  if (!Number.isFinite(total) || total <= 0) throw new Error('A positive quotation total is required');
  if (!input.businessName?.trim()) throw new Error('Provider legal name is required');
  if (!input.quoteNumber?.trim() || !input.description?.trim()) throw new Error('Quotation number and description are required');
  return {...input, total, advance: Math.round(total * 50) / 100};
}
function planQuote(input, now = new Date(), mode = 'production') {
  const quote = validateQuote(input);
  if (!['production','test'].includes(mode)) throw new Error('Invalid mode');
  const dueAt = new Date(now.getTime() + (mode === 'test' ? 60_000 : 7*DAY));
  return { quote, dueAt: dueAt.toISOString(), followUpAt: dueAt.toISOString(), runId: randomUUID(), mode };
}
function followUpDecision({advance,received,dueAt}, now = new Date()) {
  const pending = Math.max(0, Math.round((Number(advance)-Number(received || 0))*100)/100);
  return {pending, shouldSend: pending > 0 && now >= new Date(dueAt)};
}
function template(type, data) {
  if (!EVENTS.includes(type) && type !== 'payment_reminder') throw new Error('Unsupported event');
  const name = data.name || 'there';
  const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
  const amount = currency.format(Number(data.amount || data.advance || 0));
  const messages = {
    discovery_scheduled:['Your project discovery meeting',`Your discovery meeting is scheduled for ${data.meetingDate || 'the agreed time'}. Please use the meeting invitation for the joining details.`],
    meeting_changed:['Your project meeting has changed','Your meeting has been updated. Please refer to the updated calendar invitation for the latest details.'],
    brief_reminder:['Reminder: your project brief','A friendly reminder to complete and return your project brief. Please let us know if you need any help.'],
    nda_reminder:['Reminder: mutual NDA','A friendly reminder to review and return the mutual NDA. Please let us know if you have questions.'],
    quote_followup:['Following up on your quotation','Please let us know if you have any questions about the quotation or would like to discuss changes.'],
    quote_expired:['Your quotation has expired','The validity period for your quotation has ended. Please contact us if you would like an updated quotation.'],
    quote_accepted:['Thank you for accepting your quotation','Thank you for accepting the quotation. We will share the agreement, statement of work and advance payment details.'],
    quote_declined:['Thank you for considering Alphacentauric','Thank you for considering us for your project. Please feel free to contact us if your plans change.'],
    agreement_reminder:['Reminder: project agreement','Please review and return the service agreement and statement of work. We are happy to answer any questions.'],
    partial_payment_received:['We received your payment',`Thank you. We have recorded your payment. The remaining balance is ${amount}. Please refer to the attached receipt for details.`],
    kickoff:['Your project is ready to begin','Thank you for completing the project setup. We will be in touch with the kickoff details and next steps.'],
    feedback_reminder:['Reminder: project feedback','Please share your feedback on the work we sent so we can continue with the next step.'],
    change_reminder:['Reminder: project change request','Please review the change request and let us know whether you approve its proposed scope, cost and timing.'],
    acceptance_reminder:['Reminder: project acceptance','Please review the delivered work and completion certificate, and let us know if anything needs attention.'],
    project_paused:['Your project is on hold','Your project has been placed on hold as discussed. We will coordinate with you before work resumes.'],
    project_cancelled:['Your project has been closed','Your project has been closed as discussed. Please contact us if you need any further information.'],
    lead_created:['Thank you for your enquiry','Thank you for contacting Alphacentauric Studio. We have received your enquiry and will be in touch about the next steps.'],
    brief_requested:['Your project brief','Please complete and return the attached onboarding brief so we can understand your requirements.'],
    quote_sent:['Your project quotation',`Please find your quotation attached. The agreed advance is ${amount}, due by ${data.dueDate || '[date to be confirmed]'}. Please review the scope and let us know if you need any changes.`],
    nda_requested:['Mutual non-disclosure agreement','Please review the attached mutual NDA before sharing confidential information.'],
    agreement_requested:['Service agreement and statement of work','Please review the attached agreement and statement of work. Work begins after the required documents are signed and the agreed advance is received.'],
    advance_requested:['Advance payment request',`Please arrange the agreed advance of ${amount} by ${data.dueDate || '[date to be confirmed]'}.`],
    payment_received:['Payment received','Thank you. We have recorded your payment; the attached receipt provides the details.'],
    milestone_update:['Project milestone update','We are sharing an update on your project milestone. Please let us know if you have any questions.'],
    invoice_sent:['Your project invoice','Please find your invoice attached. Please refer to it for the amount and due date.'],
    change_requested:['Project change request','Please review the attached change request and its effect on scope, fees and delivery.'],
    handover:['Project handover and acceptance','Your project deliverables are ready for review. Please review the attached completion and acceptance document.'],
    support_followup:['Following up after handover','Please let us know if you have any issues within the agreed support scope.'],
    thank_you:['Thank you for working with us','Thank you for choosing Alphacentauric Studio. We appreciate the opportunity to work together.'],
    payment_reminder:['Reminder: advance payment pending',`Our records show ${amount} of the agreed advance remains outstanding. If you have already paid, please share the payment reference so we can reconcile it.`]
  };
  const [subject,body]=messages[type]; return {subject,body:`Dear ${name},\n\nI hope you are doing well.\n\n${body}\n\nIf you have any questions or would like to discuss the next steps, please reply to this email and we will be happy to help. We appreciate the opportunity to work with you and look forward to supporting your project.\n\nKind regards,\nAlphacentauric Studio\nalphacentauric.ai@gmail.com`};
}
module.exports={EVENTS, validateQuote, planQuote, followUpDecision, template};
