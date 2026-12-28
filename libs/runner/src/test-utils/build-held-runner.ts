import type { Runner } from '../types';

export interface HeldRunner {
  runner: Runner;

  release: () => void;
}

export function buildHeldRunner(
  inner: Runner,
  isHeld: (argv: readonly string[]) => boolean,
): HeldRunner {
  const released = Promise.withResolvers<null>();
  const passed = Promise.resolve(null);

  return {
    release: () => {
      released.resolve(null);
    },
    runner: {
      run: async (argv, options) => {
        await (isHeld(argv) ? released.promise : passed);

        return inner.run(argv, options);
      },
    },
  };
}
