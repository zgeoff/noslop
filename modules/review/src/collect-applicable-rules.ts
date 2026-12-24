import type { Rule } from '@noslop/contract';

export function collectApplicableRules(
  rules: readonly Rule[] | null,
  paths: readonly string[],
): Rule[] | null {
  if (rules === null) {
    return null;
  }

  return rules.filter(
    (rule) =>
      rule.paths === null ||
      rule.paths.some((glob) => {
        const matcher = new Bun.Glob(glob);

        return paths.some((path) => matcher.match(path));
      }),
  );
}
