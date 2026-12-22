// A force-push back can let a review post after one that started later. The marker keeps the later
// start, so a third review that started between the two still counts as an earlier one.
export function pickLaterStart(startedAt: string, previous: string | undefined): string {
  return previous !== undefined && Date.parse(previous) > Date.parse(startedAt)
    ? previous
    : startedAt;
}
