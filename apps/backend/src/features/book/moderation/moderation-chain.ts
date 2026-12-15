import type { Book } from '../book.js';

/** What one automatic check says about a reader-added book (#181). */
export type CheckResult =
  | { verdict: 'flag'; reason: string }
  | { verdict: 'pass' }
  /** The check could not run (a service is down): the book stays pending review. */
  | { verdict: 'unknown' };

export interface ModerationCheck {
  check(book: Book): Promise<CheckResult>;
}

// Chain of Responsibility (#181, ADR-0007): the checks run in the order of the list, cheap
// ones first; the first one that does not pass ends the chain. A check is added, removed or
// moved by changing the list in the composition root (`ApiBuilder`), not the other checks.
export class ModerationChain {
  constructor(
    private readonly checks: readonly ModerationCheck[],
    private readonly logger: Pick<Console, 'warn'> = console,
  ) {}

  async run(book: Book): Promise<CheckResult> {
    for (const step of this.checks) {
      const result = await this.safely(step, book);
      if (result.verdict !== 'pass') return result;
    }
    return { verdict: 'pass' };
  }

  // A check that throws could not decide: the book waits for an admin with no result.
  private async safely(step: ModerationCheck, book: Book): Promise<CheckResult> {
    try {
      return await step.check(book);
    } catch (error) {
      this.logger.warn(`Moderation check ${step.constructor.name} failed: ${String(error)}`);
      return { verdict: 'unknown' };
    }
  }
}
