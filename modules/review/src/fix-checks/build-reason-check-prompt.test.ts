import { expect, test } from 'bun:test';
import { buildReasonCheckPrompt } from './build-reason-check-prompt';

function setupTest() {
  const input = {
    title: 'Keep the jobs',
    lens: 'correctness',
    comment: 'A restart drops the queued jobs.',
    repeats: [],
    path: 'src/queue.ts',
    code: '1: const jobs = [];',
    isTraced: true,
    evidence: { kind: 'pull-request' as const, diff: '+const jobs = [];', isWholeDiff: true },
    pullRequestTitle: 'Queue the exports',
    body: '',
  };

  return { input };
}

test('it asks to judge an accepted risk by its reach, whether anyone notices and whether it can be undone', () => {
  const ctx = setupTest();

  expect(
    buildReasonCheckPrompt({ ...ctx.input, reason: { kind: 'accepted-risk', text: 'jobs rerun' } }),
  ).toIncludeMultiple([
    'whom the failure reaches, whether they would notice it, and whether it can be undone',
    'leaves out any of the 3',
    'a security defect or a loss of data',
    'jobs rerun',
  ]);
});

test('it asks whether a not-a-defect reason shows the finding wrong', () => {
  const ctx = setupTest();

  expect(
    buildReasonCheckPrompt({
      ...ctx.input,
      reason: { kind: 'not-a-defect', text: 'jobs persist' },
    }),
  ).toInclude('show that the finding is wrong');
});
