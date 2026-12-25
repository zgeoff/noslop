import { expect, test } from 'bun:test';
import { buildFixCheckPrompt } from './build-fix-check-prompt';

test("it asks whether the pull request still holds the defect from the finding, its code at the head, the pull request's diff and its description alone", () => {
  expect(
    buildFixCheckPrompt({
      title: 'Reject an empty separator',
      lens: 'correctness',
      comment: 'An empty separator splits the line into single characters.',
      repeats: [],
      path: 'src/scan.ts',
      code: '1: export const separator = ":";',
      isTraced: true,
      evidence: {
        kind: 'pull-request',
        diff: '-export const separator = "";\n+export const separator = ":";',
        isWholeDiff: true,
      },
      pullRequestTitle: 'Scan the header line',
      body: 'Splits each header line on a colon.',
    }),
  ).toMatchInlineSnapshot(`
    "A reviewer posted the finding below on a pull request, and the author answered that the pull request fixes it.
    Judge from the finding, its code at the pull request's head, the pull request's diff and its description now whether the pull request still holds the defect. Read no files.

    1. Answer \`fixed: true\` only when the code at the head and the description no longer hold the defect the finding states. Judge that defect alone: the \`Fix:\` line of the finding is one way to close it, and another change that closes the stated defect counts as fixed. The fix may be in another file, such as a new test that the finding asks for. The fix of a finding about the title or the body is an edit to the description, which the diff never shows.
    2. Answer \`fixed: false\` when the code or the description still holds the defect, or the diff moves the defect elsewhere.
    3. When the pull request no longer changes the code that caused the defect, so that code reads as it does on the base branch, answer \`fixed: true\`, even when the base has the same defect or a milder form of it. Answer \`fixed: false\` when undoing it leaves unsolved a problem that the pull request set out to solve, a smaller one included. The author can have edited the description since, so when the lines removed since the finding was posted did part of that work, answer \`fixed: true\` only if the description says that the work was taken out and how the pull request solves the same problem without it. That review kept finding faults in the work is no such answer.
    4. Judge the defect where the finding places it. When the finding asks that an expected outcome, such as a refused input, come back as a result, and the code at the head returns it as a result, a throw that reports that result at the edge of the program, such as a command that turns it into an exit code, is not the defect.
    5. The pull request may move the code or the test of a fix to another file and reshape it there. Count code or a test that the diff deletes as moved when the diff adds code or a test in another file that does what the deleted lines did, in other lines or not.
    6. Give the reason in one line.
    7. First check the case the finding describes: the inputs, the order of events or the missing test it names. When that case still fails, or that test would still pass with the code it covers broken, answer \`fixed: false\`.
    8. When that case is closed and something is left, such as a rarer case of the same defect, a gap in what a test checks, or a defect that the lines of the fix brought in, answer \`fixed: false\` and name it only when it breaks what the pull request set out to do in ordinary use, or when the person it reaches would not notice it or could not put it right. Leave anything else, and answer \`fixed: true\`.
    9. Report nothing else: no defect that is neither what is left of the finding nor brought in by the lines of the fix, however the code or the diff looks.

    ## The finding: Reject an empty separator

    Lens: correctness

    An empty separator splits the line into single characters.

    ## The code at \`src/scan.ts\` at the head, around the finding's lines

    \`\`\`text
    1: export const separator = ":";
    \`\`\`

    ## The pull request's diff

    \`\`\`diff
    -export const separator = "";
    +export const separator = ":";
    \`\`\`

    ## The pull request's description now

    Title: Scan the header line

    Splits each header line on a colon."
  `);
});

test('it asks from the parts of the fix commit the author named, and names the parts left out', () => {
  expect(
    buildFixCheckPrompt({
      title: 'Reject an empty separator',
      lens: 'correctness',
      comment: 'An empty separator splits the line into single characters.',
      repeats: [],
      path: 'src/scan.ts',
      code: "2: export const scan = (line: string) => splitHeader(line, '');",
      isTraced: true,
      evidence: {
        kind: 'fix-commit',
        commit: 'abc1234',
        parts: [
          {
            kind: 'commit-diff',
            path: 'src/split.ts',
            text: "+  if (separator === '') {\n+    throw new Error('empty separator');\n+  }",
          },
          {
            kind: 'head-file',
            path: 'src/split.ts',
            text: "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}",
          },
        ],
        leftOut: [{ kind: 'net-diff', path: null, text: '+name: value' }],
      },
      pullRequestTitle: 'Scan the header line',
      body: '',
    }),
  ).toMatchInlineSnapshot(`
    "A reviewer posted the finding below on a pull request, and the author answered that the pull request fixes it.
    Judge from the finding, its code at the pull request's head, the fix commit the author named, the files that commit touched and the pull request's description now whether the pull request still holds the defect. Read no files.

    1. Answer \`fixed: true\` only when the code at the head and the description no longer hold the defect the finding states. Judge that defect alone: the \`Fix:\` line of the finding is one way to close it, and another change that closes the stated defect counts as fixed. The fix may be in another file, such as a new test that the finding asks for. The fix of a finding about the title or the body is an edit to the description, which the diff never shows.
    2. Answer \`fixed: false\` when the code or the description still holds the defect, or the diff moves the defect elsewhere.
    3. When the pull request no longer changes the code that caused the defect, so that code reads as it does on the base branch, answer \`fixed: true\`, even when the base has the same defect or a milder form of it. Answer \`fixed: false\` when undoing it leaves unsolved a problem that the pull request set out to solve, a smaller one included. The author can have edited the description since, so when the lines removed since the finding was posted did part of that work, answer \`fixed: true\` only if the description says that the work was taken out and how the pull request solves the same problem without it. That review kept finding faults in the work is no such answer.
    4. Judge the defect where the finding places it. When the finding asks that an expected outcome, such as a refused input, come back as a result, and the code at the head returns it as a result, a throw that reports that result at the edge of the program, such as a command that turns it into an exit code, is not the defect.
    5. The pull request may move the code or the test of a fix to another file and reshape it there. Count code or a test that the diff deletes as moved when the diff adds code or a test in another file that does what the deleted lines did, in other lines or not.
    6. Give the reason in one line.
    7. First check the case the finding describes: the inputs, the order of events or the missing test it names. When that case still fails, or that test would still pass with the code it covers broken, answer \`fixed: false\`.
    8. When that case is closed and something is left, such as a rarer case of the same defect, a gap in what a test checks, or a defect that the lines of the fix brought in, answer \`fixed: false\` and name it only when it breaks what the pull request set out to do in ordinary use, or when the person it reaches would not notice it or could not put it right. Leave anything else, and answer \`fixed: true\`.
    9. Report nothing else: no defect that is neither what is left of the finding nor brought in by the lines of the fix, however the code or the diff looks.
    10. The fix commit may fix the defect in a helper that the finding's code calls, or in a file that replaces the finding's file, so judge the defect where the code at the head does that work now. A commit that changes no code the defect runs through leaves it unfixed.
    11. A part left out to fit the call is unread, so its absence shows nothing about the fix.

    ## The finding: Reject an empty separator

    Lens: correctness

    An empty separator splits the line into single characters.

    ## The code at \`src/scan.ts\` at the head, around the finding's lines

    \`\`\`text
    2: export const scan = (line: string) => splitHeader(line, '');
    \`\`\`

    ## The fix commit \`abc1234\`

    The author named this commit as the fix. The parts below show what it changed, the files it touched as they stand at the head, and the pull request's net diff.

    ### The fix commit's diff of \`src/split.ts\`

    \`\`\`diff
    +  if (separator === '') {
    +    throw new Error('empty separator');
    +  }
    \`\`\`

    ### The whole file \`src/split.ts\` at the head

    \`\`\`text
    export function splitHeader(line: string, separator: string) {
      if (separator === '') {
        throw new Error('empty separator');
      }
      return line.split(separator);
    }
    \`\`\`

    ## Left out to fit the call

    - The pull request's net diff

    ## The pull request's description now

    Title: Scan the header line

    The body is empty."
  `);
});

test.each([
  [
    'the lines changed since the finding was posted',
    '+export const limit = 0;',
    '## What changed since the finding was posted\n\nA fix can have added only a line this diff adds, and later work can have added others. A defect on any line the diff does not add was there when the finding was posted, so it keeps no finding open unless it is a case of the defect the finding states.\n\n```diff\n+export const limit = 0;\n```',
  ],
  [
    'that nothing changed since the finding was posted',
    '',
    '## What changed since the finding was posted\n\nNo line changed, so no fix added a line that could bring a defect of its own.',
  ],
  [
    'that the changes since the finding was posted are not shown',
    null,
    '## What changed since the finding was posted\n\nnoslop cannot show it, so a defect you cannot tie to the finding or to the fix keeps no finding open.',
  ],
])('it shows %s', (_, sinceDiff, section) => {
  const prompt = buildFixCheckPrompt({
    title: 'Reject an empty separator',
    lens: 'correctness',
    comment: '',
    repeats: [],
    path: 'src/scan.ts',
    code: '1: export const separator = ":";',
    isTraced: true,
    evidence: { kind: 'pull-request', diff: '', isWholeDiff: true, sinceDiff },
    pullRequestTitle: 'Scan the header line',
    body: '',
  });

  expect(prompt).toInclude(section);
});

test('it names the whole file when the trace failed', () => {
  const prompt = buildFixCheckPrompt({
    title: 'Reject an empty separator',
    lens: 'correctness',
    comment: '',
    repeats: [],
    path: 'src/scan.ts',
    code: '1: export const separator = ":";',
    isTraced: false,
    evidence: { kind: 'pull-request', diff: '+export const separator = ":";', isWholeDiff: true },
    pullRequestTitle: 'Scan the header line',
    body: '',
  });

  expect(prompt).toInclude(
    "## The whole file `src/scan.ts` at the head, since the finding's lines could not be traced there",
  );
});

test('it names an empty diff and absent code, so the call reads no blank block', () => {
  const prompt = buildFixCheckPrompt({
    title: 'Reject an empty separator',
    lens: 'correctness',
    comment: '',
    repeats: [],
    path: 'src/scan.ts',
    code: '',
    isTraced: false,
    evidence: { kind: 'pull-request', diff: '', isWholeDiff: true },
    pullRequestTitle: 'Scan the header line',
    body: '',
  });

  expect(prompt).toInclude('(the file is empty or absent at the head)');
  expect(prompt).toInclude('(the pull request changes no file)');

  expect(prompt).toEndWith(
    "## The pull request's description now\n\nTitle: Scan the header line\n\nThe body is empty.",
  );
});

test("it names the finding file's diff alone when the whole diff is too large to read", () => {
  const prompt = buildFixCheckPrompt({
    title: 'Reject an empty separator',
    lens: 'correctness',
    comment: '',
    repeats: [],
    path: 'src/scan.ts',
    code: '1: export const separator = ":";',
    isTraced: true,
    evidence: { kind: 'pull-request', diff: '', isWholeDiff: false },
    pullRequestTitle: 'Scan the header line',
    body: '',
  });

  expect(prompt).toInclude(
    "## The pull request's diff of `src/scan.ts` alone, since its whole diff is too large to read",
  );

  expect(prompt).toInclude('(the pull request leaves this file alone)');
});

test('it puts each later report of the finding under it and asks for one verdict for all of them', () => {
  const prompt = buildFixCheckPrompt({
    title: 'Return the empty-cart refusal as a result',
    lens: 'failure-handling-and-observability',
    comment: 'The checkout throws for an empty cart, which callers can plan for.',
    repeats: [
      {
        title: 'Return empty-cart refusals as a result',
        comment: 'An empty cart reaches this throw through normal input.',
      },
    ],
    path: 'src/checkout.ts',
    code: '1: export const checkout = () => ({ kind: "refused" });',
    isTraced: true,
    evidence: { kind: 'pull-request', diff: '', isWholeDiff: true },
    pullRequestTitle: 'Refuse an empty cart',
    body: '',
  });

  expect(prompt).toMatchInlineSnapshot(`
    "A reviewer posted the finding below on a pull request, and the author answered that the pull request fixes it.
    Judge from the finding, its code at the pull request's head, the pull request's diff and its description now whether the pull request still holds the defect. Read no files.

    1. Answer \`fixed: true\` only when the code at the head and the description no longer hold the defect the finding states. Judge that defect alone: the \`Fix:\` line of the finding is one way to close it, and another change that closes the stated defect counts as fixed. The fix may be in another file, such as a new test that the finding asks for. The fix of a finding about the title or the body is an edit to the description, which the diff never shows.
    2. Answer \`fixed: false\` when the code or the description still holds the defect, or the diff moves the defect elsewhere.
    3. When the pull request no longer changes the code that caused the defect, so that code reads as it does on the base branch, answer \`fixed: true\`, even when the base has the same defect or a milder form of it. Answer \`fixed: false\` when undoing it leaves unsolved a problem that the pull request set out to solve, a smaller one included. The author can have edited the description since, so when the lines removed since the finding was posted did part of that work, answer \`fixed: true\` only if the description says that the work was taken out and how the pull request solves the same problem without it. That review kept finding faults in the work is no such answer.
    4. Judge the defect where the finding places it. When the finding asks that an expected outcome, such as a refused input, come back as a result, and the code at the head returns it as a result, a throw that reports that result at the edge of the program, such as a command that turns it into an exit code, is not the defect.
    5. The pull request may move the code or the test of a fix to another file and reshape it there. Count code or a test that the diff deletes as moved when the diff adds code or a test in another file that does what the deleted lines did, in other lines or not.
    6. Give the reason in one line.
    7. First check the case the finding describes: the inputs, the order of events or the missing test it names. When that case still fails, or that test would still pass with the code it covers broken, answer \`fixed: false\`.
    8. When that case is closed and something is left, such as a rarer case of the same defect, a gap in what a test checks, or a defect that the lines of the fix brought in, answer \`fixed: false\` and name it only when it breaks what the pull request set out to do in ordinary use, or when the person it reaches would not notice it or could not put it right. Leave anything else, and answer \`fixed: true\`.
    9. Report nothing else: no defect that is neither what is left of the finding nor brought in by the lines of the fix, however the code or the diff looks.
    10. A later review reported the finding again in other words, and the author answered each report with the same fix. Every report below describes the one defect, so give one verdict for all of them.

    ## The finding: Return the empty-cart refusal as a result

    Lens: failure-handling-and-observability

    The checkout throws for an empty cart, which callers can plan for.

    ## The same finding, reported again: Return empty-cart refusals as a result

    An empty cart reaches this throw through normal input.

    ## The code at \`src/checkout.ts\` at the head, around the finding's lines

    \`\`\`text
    1: export const checkout = () => ({ kind: "refused" });
    \`\`\`

    ## The pull request's diff

    \`\`\`diff
    (the pull request changes no file)
    \`\`\`

    ## The pull request's description now

    Title: Refuse an empty cart

    The body is empty."
  `);
});
