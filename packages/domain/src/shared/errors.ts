/**
 * Every rule violation in the domain is raised as a DomainError with a stable,
 * machine-readable code. The API layer maps the `kind` to an HTTP status; the
 * frontend maps the `code` to a localized message. Neither layer re-implements
 * the rule itself.
 */
export type DomainErrorKind =
  | 'INVARIANT' // the operation would break a business invariant
  | 'INVALID_TRANSITION' // a state machine does not allow this move
  | 'FORBIDDEN' // the actor is not allowed to do this
  | 'NOT_FOUND'
  | 'CONFLICT' // duplicate / concurrent modification
  | 'VALIDATION';

export class DomainError extends Error {
  constructor(
    public readonly kind: DomainErrorKind,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const invariant = (
  condition: unknown,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): void => {
  if (!condition) throw new DomainError('INVARIANT', code, message, details);
};

export const forbid = (code: string, message: string): never => {
  throw new DomainError('FORBIDDEN', code, message);
};

export const ensureAllowed = (condition: unknown, code: string, message: string): void => {
  if (!condition) forbid(code, message);
};
