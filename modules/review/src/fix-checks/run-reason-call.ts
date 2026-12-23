import type { AdapterContext, CallRequest, CallResult, ReviewAdapter } from '@noslop/contract';
import { z } from 'zod';

const reasonCheckOutputSchema = z.strictObject({
  holds: z.boolean(),
  reason: z.string().min(1),
});

// the call asks whether a reason holds, and its verdict is stored as a fix check's is
export async function runReasonCall(
  adapter: ReviewAdapter,
  context: AdapterContext,
  request: Omit<CallRequest, 'outputSchema'>,
): Promise<CallResult<{ fixed: boolean; reason: string }>> {
  const result = await adapter.runCall(
    { ...request, outputSchema: reasonCheckOutputSchema },
    context,
  );

  return { ...result, output: { fixed: result.output.holds, reason: result.output.reason } };
}
