import { z } from 'zod';
import { netChangeKeySchema } from './net-change-key';

const unjudgedFixSchema = z.strictObject({
  id: z.string(),
  commit: z.string(),
  reason: z.string().min(1),
});

export const summaryMarkerSchema = z.strictObject({
  head: buildShaSchema(),

  key: netChangeKeySchema.optional(),

  // Markers already posted on GitHub may hold these fields, which nothing reads. The schema rejects
  // an unknown key, so it accepts them to parse such a marker.
  base: z.unknown().optional(),
  earlier: z.unknown().optional(),
  notReviewed: z.unknown().optional(),
  notReviewedByLens: z.unknown().optional(),
  reviews: z.unknown().optional(),
  checkedMerges: z.unknown().optional(),
  rejectedMerges: z.unknown().optional(),

  // Markers already posted on GitHub may list findings that went to an issue in place of a comment.
  // A later review counts them as posted, so it never posts them on the pull request a second time.
  followUps: z.array(z.string()).optional(),

  reported: z.array(z.string()),
  failedCalls: z.int().nonnegative(),
  confirmed: z.array(z.string()).default([]),

  // the reasons a re-check refused, each as a finding's ID and its answer
  rejected: z.array(z.string()).optional(),

  unjudged: z.array(unjudgedFixSchema).optional(),

  checked: z.array(z.string()).optional(),

  lensHead: buildShaSchema().optional(),
  lensKey: netChangeKeySchema.optional(),

  reviewIDs: z.array(z.string()).optional(),

  startedAt: z.iso.datetime().optional(),
});

function buildShaSchema() {
  return z.string().regex(/^[0-9a-f]{40}$/u);
}

export type SummaryMarker = z.infer<typeof summaryMarkerSchema>;
