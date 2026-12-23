import type { Logger } from '@logtape/logtape';
import type {
  CallRecord,
  ChangedFile,
  Depth,
  Finding,
  LensID,
  ReviewAdapter,
  ReviewConfig,
  Rule,
} from '@noslop/contract';
import { z } from 'zod';
import type { ReviewFiles } from '../types';
import { writeChangePrompt } from '../write-change-prompt';
import { buildFilterPrompt } from './build-filter-prompt';
import type { FilteredFindingsSplit } from './split-filtered-findings';
import { splitFilteredFindings } from './split-filtered-findings';

export interface FilterPassInput {
  findings: readonly Finding[];
  ruleQuotes: ReadonlyMap<string, string>;
  staticIDs: ReadonlySet<string>;
  title: string;
  body: string;
  files: readonly ChangedFile[];
  base: string;
  head: string;
  rules: readonly Rule[] | null;
  vision: string | null;
  config: ReviewConfig;
  adapter: ReviewAdapter;
  disk: Pick<ReviewFiles, 'makeTempDir' | 'writeText'>;
  callID: string;
  depth: Depth;

  lenses: readonly LensID[];
  worktree: string;
  tempDir: string;
  logger: Logger;
}

export interface FilterPass extends FilteredFindingsSplit {
  record: CallRecord | null;
}

const filterVerdictSchema = z.strictObject({
  id: z.string(),
  verdict: z.enum(['keep', 'duplicate', 'drop']),
  of: z.string().nullable(),
  why: z.string(),
});

const filterOutputSchema = z.strictObject({ verdicts: z.array(filterVerdictSchema) });

export async function runFilterPass(input: FilterPassInput): Promise<FilterPass> {
  const modelFindings = input.findings.filter((finding) => !input.staticIDs.has(finding.id));

  if (!input.config.filterPass.enabled || modelFindings.length === 0) {
    return { kept: [...input.findings], dropped: [], record: null };
  }

  const reported = new Set<string>(modelFindings.map((finding) => finding.lens));

  const lenses = input.lenses.filter((lens) => reported.has(lens));
  const started = performance.now();

  const record: CallRecord = {
    id: input.callID,
    lenses,
    depth: input.depth,
    adapter: input.adapter.id,
    model: null,
    effort: input.config.filterPass.effort,
    status: 'ok',
    attempts: 1,
    tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
    durationMs: 0,
  };

  try {
    const prompt = await writeChangePrompt({
      files: input.files,
      data: input.config.data,
      maxCallChars: input.config.thresholds.maxCallChars,
      disk: input.disk,
      worktree: input.worktree,
      folderPrefix: '.noslop-filter-',
      buildPrompt: (change) => buildFilterPrompt({ ...input, ...change, findings: modelFindings }),
    });

    const result = await input.adapter.runCall(
      {
        callID: input.callID,
        lenses,
        prompt,
        outputSchema: filterOutputSchema,
        effort: input.config.filterPass.effort,
        model: null,
        cwd: input.worktree,
        timeoutMs: null,
      },
      { tempDir: input.tempDir, logger: input.logger },
    );

    return {
      ...splitFilteredFindings({
        findings: input.findings,
        staticIDs: input.staticIDs,
        verdicts: result.output.verdicts,
      }),
      record: {
        ...record,
        model: result.model,
        tokens: result.tokens,
        durationMs: Math.round(performance.now() - started),
      },
    };
  } catch (error) {
    input.logger.warn('the filter pass failed, so the review keeps every finding: {reason}', {
      reason: error instanceof Error ? error.message : String(error),
    });

    return {
      kept: [...input.findings],
      dropped: [],
      record: { ...record, status: 'failed', durationMs: Math.round(performance.now() - started) },
    };
  }
}
