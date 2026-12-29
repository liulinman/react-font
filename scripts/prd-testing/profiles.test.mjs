import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileBatches } from './execute.mjs';
import { buildPlan } from './model.mjs';
import { fileURLToPath } from 'node:url';

test('PRD batches select each planned script exactly once and isolate teaching and long-form playback', async () => {
  const plan = await buildPlan(
    fileURLToPath(new URL('../..', import.meta.url)),
    'review,reading,context,vocabulary,writing',
    false
  );
  const batches = profileBatches(plan.suites);
  const assigned = batches.flatMap((b) => b.suites.map((s) => s.id));
  assert.deepEqual(assigned.sort(), plan.suites.map((s) => s.id).sort());
  const mode = (id) => batches.find((b) => b.suites.some((s) => s.id === id))?.profile;
  for (const id of ['reading-analytics', 'site-ui', 'reading-word-collect', 'admin-web-design'])
    assert.equal(mode(id), 'teaching');
  for (const id of ['web-writing', 'browser-reading-practice', 'ielts-listening'])
    assert.equal(mode(id), 'personal');
  assert.equal(mode('ielts-listening-real-paper'), 'replay');
  assert.throws(() => profileBatches([{ profile: 'typo' }]), /未知/);
});
