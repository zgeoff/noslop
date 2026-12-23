import { z } from 'zod';
import { dispositionKindSchema } from './disposition';
import { severitySchema } from './severity';

export const findingStateSchema = z.enum([
  'open',
  'fixed',
  'not-a-defect',
  'deferred',
  'accepted-risk',
]);

export type FindingState = z.infer<typeof findingStateSchema>;

export const findingAnswerSchema = z.strictObject({
  kind: dispositionKindSchema,
  text: z.string(),
});

export type FindingAnswer = z.infer<typeof findingAnswerSchema>;

export const listedFindingSchema = z.strictObject({
  id: z.string(),
  path: z.string(),
  severity: severitySchema,
  state: findingStateSchema,
  author: z.string().nullable(),
  answer: findingAnswerSchema.nullable(),
  reason: z.string().nullable(),
  unjudged: z.boolean(),
});

export type ListedFinding = z.infer<typeof listedFindingSchema>;

export const findingListSchema = z.strictObject({ findings: z.array(listedFindingSchema) });

export type FindingList = z.infer<typeof findingListSchema>;
