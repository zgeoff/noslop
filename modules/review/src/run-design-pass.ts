import type { Logger } from '@logtape/logtape';
import type {
  CallRecord,
  CallRequest,
  CallResult,
  ChangedFile,
  Depth,
  FailedCall,
  Finding,
  ReviewAdapter,
  ReviewConfig,
} from '@noslop/contract';
import { buildCallOutputSchema } from '@noslop/contract';
import type { AssembledFindings } from '@noslop/findings';
import { buildFindings } from '@noslop/findings';
import { buildDesignPrompt } from '@noslop/lenses';
import type { ReviewFiles } from './types';
import { writeChangePrompt } from './write-change-prompt';

export interface DesignPassInput {
  title: string;
  body: string;
  vision?: string | null;
  findings: readonly Finding[];

  files: readonly ChangedFile[];
  base: string;
  head: string;
  riskClasses: readonly string[];
  config: ReviewConfig;
  adapter: ReviewAdapter;
  disk: Pick<ReviewFiles, 'makeTempDir' | 'writeText'>;
  callID: string;
  depth: Depth;

  worktree: string;
  tempDir: string;
  logger: Logger;
}

export interface DesignPass {
  findings: Finding[];
  dropped: AssembledFindings['dropped'];
  record: CallRecord;
  failed: FailedCall | null;
}

const MAX_DESIGN_FINDINGS = 1;
const ATTEMPTS = 2;

export async function runDesignPass(input: DesignPassInput): Promise<DesignPass> {
  const started = performance.now();

  const prompt = await writeChangePrompt({
    files: input.files,
    data: input.config.data,
    maxCallChars: input.config.thresholds.maxCallChars,
    disk: input.disk,
    worktree: input.worktree,
    folderPrefix: '.noslop-design-',
    buildPrompt: (change) => buildDesignPrompt({ ...input, ...change }),
  });

  const request: CallRequest = {
    callID: input.callID,
    lenses: ['design'],
    prompt,
    outputSchema: buildCallOutputSchema(['design']),
    effort: input.config.designPass.effort,
    model: null,
    cwd: input.worktree,
    timeoutMs: null,
  };

  const record: CallRecord = {
    id: input.callID,
    lenses: ['design'],
    depth: input.depth,
    adapter: input.adapter.id,
    model: null,
    effort: input.config.designPass.effort,
    status: 'ok',
    attempts: 1,
    tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
    durationMs: 0,
  };

  let reason = '';

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const result = await tryRunCall(input, request);

    if (result instanceof Error) {
      reason = result.message;

      input.logger.warn('the design pass failed on attempt {attempt}: {reason}', {
        attempt,
        reason,
      });

      continue;
    }

    const assembled = buildFindings({
      raw: (result.output.findings.design ?? []).map((finding) => ({
        lens: 'design' as const,
        callID: input.callID,
        finding,
      })),
      files: input.files,
      rules: [],
      riskClasses: input.riskClasses,
      config: input.config,
    });

    return {
      findings: assembled.findings.slice(0, MAX_DESIGN_FINDINGS),
      dropped: assembled.dropped,
      record: {
        ...record,
        model: result.model,
        attempts: attempt,
        tokens: result.tokens,
        durationMs: Math.round(performance.now() - started),
      },
      failed: null,
    };
  }

  return {
    findings: [],
    dropped: [],
    record: {
      ...record,
      status: 'failed',
      attempts: ATTEMPTS,
      durationMs: Math.round(performance.now() - started),
    },
    failed: { id: input.callID, lenses: ['design'], reason },
  };
}

async function tryRunCall(
  input: DesignPassInput,
  request: CallRequest,
): Promise<CallResult | Error> {
  try {
    return await input.adapter.runCall(request, { tempDir: input.tempDir, logger: input.logger });
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}
