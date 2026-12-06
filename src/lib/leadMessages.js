const hello = n => `Hi ${n || 'there'},\n\n`;
const end = '\n\nBest regards,\nAlphacentauric Studio';
export const messageTypes = [
 ['greeting','Enquiry acknowledgement'],['discovery','Discovery meeting'],['brief','Onboarding brief'],['quotation','Quotation'],['quote_followup','Quotation follow-up'],['nda','Mutual NDA'],['agreement','Agreement and statement of work'],['advance_request','Advance payment request'],['receipt','Payment received'],['milestone','Milestone update'],['invoice','Invoice'],['payment_reminder','Payment reminder'],['change','Change request'],['handover','Handover and acceptance'],['support','Support follow-up'],['thank_you','Thank you']
];
export const stageMessage = {new:'greeting',brief:'brief',quote:'quotation',nda:'nda',agreement:'agreement',advance:'advance_request',delivery:'milestone',handover:'handover'};
export function makeLeadMessage(type, lead) {
 const name=lead.name, service=lead.service || 'your project';
 const content={
 greeting:['Thank you for contacting Alphacentauric',`Thank you for your enquiry about ${service}. We would be glad to learn more about your goals and discuss the next steps. Please let us know a convenient time to talk.`],
 discovery:['Let’s discuss your project','We would like to schedule a discovery meeting to understand your requirements, timeline and priorities. Please share a convenient date and time.'],
 brief:['Project onboarding brief','To help us understand your needs, please complete the onboarding brief and return it to us. Please do not include passwords or sensitive credentials in the brief.'],
 quotation:['Your project quotation','Please find our quotation for review. It sets out the proposed services, fees and payment schedule. Let us know if you would like to discuss the scope or any questions.'],
 quote_followup:['Following up on your quotation','I’m checking in on the quotation we shared. Please let us know if you have questions or would like to discuss any changes to the proposed scope.'],
 nda:['Mutual non-disclosure agreement','Please review the mutual non-disclosure agreement before sharing confidential project information. Let us know if you would like to discuss any of its terms.'],
 agreement:['Service agreement and statement of work','Please review the service agreement and statement of work, including the deliverables, acceptance criteria and payment schedule. Work will begin after the required agreements and advance are in place.'],
 advance_request:['Advance payment for your project','Please arrange the agreed advance in accordance with the quotation and statement of work. Once the payment is credited, we will confirm receipt and share the payment receipt voucher.'],
 receipt:['Payment received — thank you','Thank you. We have confirmed receipt of your payment. Please find the payment receipt voucher attached for your records.'],
 milestone:['Project progress update','Here is an update on the current milestone. Please review the work shared and let us know your feedback and any decisions needed for the next step.'],
 invoice:['Your project invoice','Please find the invoice for the agreed project milestone. Kindly review the amount and payment terms shown on the invoice, and let us know if anything needs clarification.'],
 payment_reminder:['A reminder about your invoice','I’m following up on the outstanding invoice. If payment has already been made, please share the payment reference so we can reconcile it. If you have questions, please let us know.'],
 change:['Project change request','Please review the attached change request, including its effect on scope, fees and delivery dates. We will proceed after the change is approved and any agreed advance is received.'],
 handover:['Project handover and acceptance','The agreed deliverables are ready for handover. Please review the completion and acceptance certificate and let us know about any outstanding items before signing.'],
 support:['Checking in after handover','I hope the handover went smoothly. Please let us know if you have noticed any issues within the agreed support scope or need help locating the handover materials.'],
 thank_you:['Thank you for working with us','Thank you for trusting Alphacentauric with your project. We appreciate the opportunity to work together and are here if you need further assistance.']
 };
 const [subject,body]=content[type] || content.greeting;
 return {subject, body:hello(name)+body+end};
}
