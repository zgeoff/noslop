// Codex reads settings, command rules, subagents and skills from the first folder, and skills from
// the second. It lists the skills even in a repo it does not trust, and no flag stops it from
// loading one that the prompt names.
export const CODEX_CONFIG_PATHS: readonly string[] = ['.codex', '.agents'];
