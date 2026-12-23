export function formatDispositionForms(isDeferrable: boolean): string[] {
  return [
    '`fixed`',
    '`fixed <sha>`',
    '`not-a-defect <reason>`',
    ...(isDeferrable ? ['`deferred <issue>`'] : []),
    '`accepted-risk <reason>`',
  ];
}
