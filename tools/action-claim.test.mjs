import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detectClaims, detectUnexecutedPlans } from './lib/action-claim.mjs';
import { parseEvidenceTags, stripEvidenceTags, verifyClaim } from './lib/action-evidence.mjs';
import { checkActionClaims } from './lib/action-claim-check.mjs';
import { validateAsk } from './lib/human-ask.mjs';

const fixtures = JSON.parse(fs.readFileSync(new URL('./fixtures/human-ask-incidents/incidents.json', import.meta.url), 'utf8')).incidents;
const f = id => fixtures.find(x => x.id === id).text;
const AT = '2026-12-12T21:00:54+09:00';

test('I25 は文案の進行主張と未実行対応案を拾う', async () => {
  const claims = detectClaims(f('I25')).claims;
  assert.ok(claims.some(x => x.kind === 'PROGRESS' && x.inDraft && x.targets.some(t => t.type === 'pc' && t.id === '008')));
  assert.equal(detectUnexecutedPlans(f('I25')).length, 1);
  const findings = await checkActionClaims(f('I25'), { at: AT, deps: { readOrder: async () => '# order-008\n古い指示', searchSent: async () => [] } });
  assert.ok(findings.some(x => x.kind === 'UNBACKED_CLAIM' && x.verification.status === 'MISSING' && x.hard));
  assert.ok(findings.some(x => x.kind === 'PLAN_UNEXECUTED' && x.hard));
});

test('I25b は実在証跡なら通り、order 実物欠落だけ止める', async () => {
  const good = { readOrder: async () => '## 20261212-2105-008-folder-trust-recovery', searchSent: async () => [{ id: '70702', isSender: true }] };
  assert.equal((await checkActionClaims(f('I25b'), { at: AT, deps: good })).some(x => x.hard), false);
  const bad = await checkActionClaims(f('I25b'), { at: AT, deps: { ...good, readOrder: async () => '# order-008（指示なし）' } });
  assert.ok(bad.some(x => x.claim.targets.some(t => t.type === 'pc' && t.id === '008') && x.verification.status === 'MISSING'));
});

test('I25c はタグの指示IDを実物照合し、送信前にタグを除ける', async () => {
  const tags = parseEvidenceTags(f('I25c'));
  assert.deepEqual(tags[0], { type: 'order', pc: '008', id: '20261212-2105-008-folder-trust-recovery', raw: 'order-008#20261212-2105-008-folder-trust-recovery' });
  const claim = detectClaims(f('I25c')).claims[0];
  assert.equal((await verifyClaim(claim, { at: AT, tags, deps: { readOrder: async () => tags[0].id } })).status, 'VERIFIED');
  assert.ok(!stripEvidenceTags(f('I25c')).includes('[証跡:'));
});

test('I25n は送信実在なら止めない', async () => {
  const findings = await checkActionClaims(f('I25n'), { at: '2026-12-12T21:03:20+09:00', deps: { searchSent: async () => [{ id: '70715', isSender: true }] } });
  assert.equal(findings.some(x => x.hard), false);
});

test('未来形・他者発言・否定した未実行は claim にしない', () => {
  for (const id of ['I25n2', 'I25n3', 'I25n4']) assert.deepEqual(detectClaims(f(id)).claims, [], id);
  assert.deepEqual(detectUnexecutedPlans(f('I25n2')), []);
});

test('照合例外は UNKNOWN：本文は記録のみ、文案はhard', async () => {
  const deps = { readOrder: async () => { throw new Error('test'); } };
  const body = await checkActionClaims('008への復旧指示を置きました。', { at: AT, deps });
  assert.equal(body[0].verification.status, 'UNKNOWN'); assert.equal(body[0].recordOnly, true); assert.equal(body[0].hard, false);
  const draft = await checkActionClaims('返信案：「008の復旧を進めています」', { at: AT, deps });
  assert.equal(draft[0].verification.status, 'UNKNOWN'); assert.equal(draft[0].hard, true);
});

test('validateAsk の証跡宣言ゲートは warn/block/evidence/off を切り替える', () => {
  const text = '佐藤さん宛て：008の信頼設定の復旧を進めています';
  const base = { text, chatID: '!internal', tickets: [], routesConfig: { aiChats: [] }, now: new Date('2026-12-13T00:00:00+09:00'), isInternalChat: () => true };
  const warn = validateAsk({ ...base, env: {} }); assert.equal(warn.decision, 'pass'); assert.equal(warn.warned, true); assert.ok(warn.warnings.some(v => v.code === 'UNBACKED_CLAIM'));
  assert.equal(validateAsk({ ...base, env: { UNBACKED_CLAIM_GATE: 'block' } }).decision, 'block');
  assert.equal(validateAsk({ ...base, env: { UNBACKED_CLAIM_GATE: 'block' }, evidence: ['order-008#x'] }).decision, 'pass');
  assert.equal(validateAsk({ ...base, text: `${text} [証跡: order-008#x]`, env: { UNBACKED_CLAIM_GATE: 'block' } }).decision, 'pass');
  assert.equal(validateAsk({ ...base, env: { UNBACKED_CLAIM_GATE: 'off' } }).decision, 'pass');
});
