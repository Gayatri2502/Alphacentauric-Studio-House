const test = require('node:test');
const assert = require('node:assert/strict');
const { planDecision, isSuppressedBy, supabase } = require('../hqCore.cjs');

test('HQ decisions: only pending items can be approved, emails send, quotations run existing function', () => {
  assert.deepEqual(planDecision({ status: 'pending', kind: 'outreach_email' }, 'approve'), { status: 'approved', from: 'pending', send: 'email' });
  assert.deepEqual(planDecision({ status: 'pending', kind: 'quotation' }, 'approve'), { status: 'approved', from: 'pending', runFunction: 'sendQuotation' });
  assert.deepEqual(planDecision({ status: 'pending', kind: 'social_post' }, 'approve'), { status: 'approved', from: 'pending' });
  assert.equal(planDecision({ status: 'sent', kind: 'outreach_email' }, 'approve').error[0], 'failed-precondition');
  assert.equal(planDecision({ status: 'rejected', kind: 'outreach_email' }, 'approve').error[0], 'failed-precondition');
  assert.deepEqual(planDecision({ status: 'failed', kind: 'outreach_email' }, 'approve').from, 'failed');
  assert.deepEqual(planDecision({ status: 'pending' }, 'changes'), { status: 'changes_requested', from: 'pending' });
  assert.deepEqual(planDecision({ status: 'changes_requested' }, 'reject'), { status: 'rejected', from: 'changes_requested' });
  assert.equal(planDecision(undefined, 'approve').error[0], 'not-found');
  assert.equal(planDecision({ status: 'pending' }, 'yolo').error[0], 'invalid-argument');
});

test('HQ suppression: exact address or whole domain', () => {
  assert.equal(isSuppressedBy(['info@a.com'], 'INFO@a.com'), true);
  assert.equal(isSuppressedBy(['a.com'], 'hello@a.com'), true);
  assert.equal(isSuppressedBy(['b.com'], 'hello@a.com'), false);
});

test('HQ Supabase client: conditional update sends filter and secret only in headers', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, text: async () => '[{"id":"1"}]' }; };
  const s = supabase({ url: 'https://x.supabase.co/', key: 'sb_secret_k', fetchImpl });
  const rows = await s.update('approvals', 'id=eq.1&status=eq.pending', { status: 'approved' });
  assert.equal(rows.length, 1);
  assert.equal(calls[0].url, 'https://x.supabase.co/rest/v1/approvals?id=eq.1&status=eq.pending');
  assert.equal(calls[0].init.method, 'PATCH');
  assert.equal(calls[0].init.headers.authorization, 'Bearer sb_secret_k');
  assert.ok(!calls[0].url.includes('sb_secret'));
});
