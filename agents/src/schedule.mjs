// Tiny scheduler. Times are in the process time zone (set TZ in .env).
// "every" jobs run every N minutes; "at" jobs run once a day (optionally on given
// weekdays, 0 = Sunday) at or after HH:MM, so a Mac that was asleep catches up later that day.

export const SCHEDULE = [
  { name: 'queue', every: 2 },
  { name: 'mimi.sync', every: 30 },
  { name: 'growth.qualify', every: 15 },
  { name: 'growth.revise', every: 30 },
  { name: 'ops.daily', at: '09:00' },
  { name: 'growth.prospect', at: '10:30' },
  { name: 'growth.drafts', at: '11:00' },
  { name: 'growth.followUps', at: '11:30' },
  { name: 'ops.dailyReport', at: '18:00' },
  { name: 'ops.monthly', at: '08:45' },
  { name: 'growth.suggestPost', at: '10:00', days: [3] },
  { name: 'ops.weekly', at: '08:30', days: [1] },
];

export function isDue(job, lastRunIso, now = new Date()) {
  const last = lastRunIso ? new Date(lastRunIso) : null;
  if (job.every) return !last || now - last >= job.every * 60_000 - 5_000;
  const [h, m] = job.at.split(':').map(Number);
  if (job.days && !job.days.includes(now.getDay())) return false;
  const slot = new Date(now);
  slot.setHours(h, m, 0, 0);
  if (now < slot) return false;
  return !last || last < slot;
}
