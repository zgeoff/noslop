// Model text in a comment reads as plain words: it forms no markup, no marker and no line of its own.
// GitHub finds mentions and issue references in the rendered text, where a backslash is gone, so a
// zero-width space splits each one.
export function formatInertText(text: string): string {
  return text
    .replaceAll(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll(/[\\`*_[\]|~$]/gu, String.raw`\$&`)
    .replaceAll(/[@#]/gu, '$&&#8203;');
}
