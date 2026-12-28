import type { Runner } from '../types';

export interface CountingRunner {
  runner: Runner;

  readPeak: () => number;
  readFinished: () => number;
}

export function buildCountingRunner(
  inner: Runner,
  isCounted: (argv: readonly string[]) => boolean = () => true,
): CountingRunner {
  let running = 0;
  let peak = 0;
  let finished = 0;

  return {
    readPeak: () => peak,
    readFinished: () => finished,
    runner: {
      run: async (argv, options) => {
        const counted = Number(isCounted(argv));

        running += counted;
        peak = Math.max(peak, running);

        try {
          return await inner.run(argv, options);
        } finally {
          running -= counted;
          finished += counted;
        }
      },
    },
  };
}
