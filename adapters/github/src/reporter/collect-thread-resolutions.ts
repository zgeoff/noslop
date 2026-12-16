import type { ReviewThread } from '../pull-request/read-review-threads';

export interface FindingCommentChange {
  commentID: number;
  findingID: string;
  isFixed: boolean;
  isRestored: boolean;
}

export interface ThreadResolution {
  threadID: string;
  commentID: number;
  findingID: string;
  isResolved: boolean;
}

// a thread belongs to a finding comment only when that comment starts it, so a person's thread that
// quotes a finding is never changed
export function collectThreadResolutions(
  comments: readonly FindingCommentChange[],
  threads: readonly ReviewThread[],
): ThreadResolution[] {
  return comments.flatMap((comment): ThreadResolution[] => {
    const thread = threads.find((item) => item.rootCommentID === String(comment.commentID));

    if (thread === undefined) {
      return [];
    }

    if (comment.isFixed && !thread.isResolved) {
      return [
        {
          threadID: thread.id,
          commentID: comment.commentID,
          findingID: comment.findingID,
          isResolved: true,
        },
      ];
    }

    if (comment.isRestored && thread.isResolved) {
      return [
        {
          threadID: thread.id,
          commentID: comment.commentID,
          findingID: comment.findingID,
          isResolved: false,
        },
      ];
    }

    return [];
  });
}
