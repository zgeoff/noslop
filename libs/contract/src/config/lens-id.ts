import { z } from 'zod';

export const LENS_IDS = [
  'correctness',
  'failure-handling-and-observability',
  'concurrency-and-data-integrity',
  'security',
  'architecture-and-boundaries',
  'naming-shape-and-comments',
  'cross-repo-and-platform-limits',
  'deploy-and-config',
  'intent',
  'tests',
  'reuse',
  'instructions',
  'documentation',
] as const;

export const lensIDSchema = z.enum(LENS_IDS);

export type LensID = z.infer<typeof lensIDSchema>;

// `static` names the one call a static finding gets: the re-check of a reason against it
export const callLensSchema = z.union([lensIDSchema, z.literal('design'), z.literal('static')]);

export type CallLens = z.infer<typeof callLensSchema>;
