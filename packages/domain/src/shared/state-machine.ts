import { DomainError } from './errors';

/**
 * Explicit, declarative state machine. Each machine lists every allowed
 * transition; anything not listed is rejected. Machines are data so the API,
 * the admin panel and the tests can all introspect them (e.g. to render the
 * actions that are currently available).
 */
export class StateMachine<S extends string> {
  private readonly edges: ReadonlyMap<S, ReadonlySet<S>>;

  constructor(
    public readonly name: string,
    transitions: Readonly<Record<S, readonly S[]>>,
  ) {
    const map = new Map<S, ReadonlySet<S>>();
    for (const from of Object.keys(transitions) as S[]) {
      map.set(from, new Set(transitions[from]));
    }
    this.edges = map;
  }

  can(from: S, to: S): boolean {
    return this.edges.get(from)?.has(to) ?? false;
  }

  next(from: S): S[] {
    return [...(this.edges.get(from) ?? [])];
  }

  /** All declared states with their allowed next states (for tooling / admin UI). */
  describe(): Record<S, S[]> {
    const out = {} as Record<S, S[]>;
    for (const [from, tos] of this.edges) out[from] = [...tos];
    return out;
  }

  isTerminal(state: S): boolean {
    return this.next(state).length === 0;
  }

  /** Throws when the transition is not declared. Returns the target state. */
  assert(from: S, to: S): S {
    if (!this.can(from, to)) {
      throw new DomainError(
        'INVALID_TRANSITION',
        `${this.name}.invalid_transition`,
        `${this.name}: transition ${from} → ${to} is not allowed`,
        { machine: this.name, from, to, allowed: this.next(from) },
      );
    }
    return to;
  }
}
