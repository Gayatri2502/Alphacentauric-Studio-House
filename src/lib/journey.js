// Tracker side of the client journey. The rules and templates live in
// functions/shared so the tracker and the server always agree.
import { collection, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth, db } from './cloud.js';

export * from '../../functions/shared/journey.mjs';
export { TEMPLATES, renderTemplate } from '../../functions/shared/templates.mjs';

// Live list of emails the server has sent: { "leadId|key": { at, status, eventId, by, subject } }.
export function watchSentLog(uid, onChange, onError) {
  return onSnapshot(collection(db, 'journeyLog', uid, 'sent'), snap => {
    const out = {};
    snap.forEach(d => { const r = d.data(); out[`${r.leadId}|${r.key}`] = { at: r.at?.toDate ? r.at.toDate().toISOString() : r.at, status: r.status, eventId: r.eventId, by: r.by, subject: r.subject }; });
    onChange(out);
  }, onError);
}

// Website enquiries waiting to become leads. onLead is called once per enquiry;
// the inbox entry is removed only after the lead has been handed over.
export function watchInbox(uid, onLead, onError) {
  return onSnapshot(collection(db, 'journeyLog', uid, 'inbox'), snap => {
    snap.docChanges().forEach(change => {
      if (change.type !== 'added') return;
      try { onLead(JSON.parse(change.doc.data().lead), () => deleteDoc(doc(db, 'journeyLog', uid, 'inbox', change.doc.id))); }
      catch (e) { console.error('Could not read enquiry', e); }
    });
  }, onError);
}

export async function sendJourneyEmail({ leadId, key, subject, body }) {
  const result = await httpsCallable(getFunctions(auth.app, 'us-central1'), 'sendJourneyEmail')({ leadId, key, subject, body });
  return result.data;
}

export const nowIso = () => new Date().toISOString();
export const newId = () => Math.random().toString(36).slice(2, 10);
