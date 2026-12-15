export type PacedWrite = (send: () => Promise<void>) => Promise<void>;
