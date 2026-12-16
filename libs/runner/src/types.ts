export interface RunOptions {
  cwd: string;
  stdin?: string;
  timeoutMs?: number;
  env?: Readonly<Record<string, string>>;
}

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export interface Runner {
  run: (argv: readonly string[], options: RunOptions) => Promise<RunResult>;
}
