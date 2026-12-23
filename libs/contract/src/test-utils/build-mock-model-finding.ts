import type { ModelFinding } from '../index';

export function buildMockModelFinding(overrides: Partial<ModelFinding> = {}): ModelFinding {
  return {
    title: 'Return the total of every item',
    body: 'The loop skips the first item.',
    anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
    secondLocation: null,
    severity: 'P2',
    criterion: 'wrong-behaviour-edge-path',
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED',
    unverifiedFact: null,
    missingChange: false,
    fix: null,
    ...overrides,
  };
}
