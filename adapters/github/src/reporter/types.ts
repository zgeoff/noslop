import type { Finding } from '@noslop/contract';
import type { NetChangeKey } from '../markers/net-change-key';

export type PacedWrite = (send: () => Promise<void>) => Promise<void>;

export interface SummaryChange {
  head: string;
  key?: NetChangeKey;
  failedCalls: number;
  isBaseMoved: boolean;

  // a run that found nothing to judge takes the current head without reading it
  isIdle?: boolean;
}

export interface SkippedReview {
  unposted: readonly Finding[];
  isReplaced: boolean;
}
