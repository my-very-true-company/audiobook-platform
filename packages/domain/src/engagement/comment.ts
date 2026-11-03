import { invariant } from '../shared/errors';

/**
 * Comments always keep their context: the target type is explicit and each
 * target has its own foreign key. Comment likes are a social signal only —
 * they never influence selection, ranking of auditions or money.
 */
export enum CommentTarget {
  BOOK = 'book',
  EDITION = 'edition',
  NARRATOR = 'narrator',
  CREATIVE_PROPOSAL = 'creative_proposal',
  NARRATOR_APPLICATION = 'narrator_application', // comments on an audition
}

export const COMMENT_MAX_LENGTH = 2000;

export function assertValidComment(input: {
  body: string;
  parent: { target: CommentTarget; targetId: string; parentId: string | null } | null;
  target: CommentTarget;
  targetId: string;
  targetVisible: boolean;
}): void {
  const len = input.body.trim().length;
  invariant(len > 0 && len <= COMMENT_MAX_LENGTH, 'comment.length', 'comment must be 1–2000 chars');
  invariant(input.targetVisible, 'comment.target_unavailable', 'cannot comment on this item');
  if (input.parent) {
    invariant(
      input.parent.target === input.target && input.parent.targetId === input.targetId,
      'comment.parent_context',
      'a reply must stay in the same context as its parent',
    );
    invariant(input.parent.parentId === null, 'comment.depth', 'replies can only be one level deep');
  }
}
