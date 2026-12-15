import type { Book } from '../book.js';

/** What one automatic check says about a reader-added book (#181). */
export type CheckResult =
  | { verdict: 'flag'; reason: string }
  | { verdict: 'pass' }
  /** The check could not run (a service is down): the book stays pending review. */
  | { verdict: 'unknown' };

// Chain of Responsibility (#181, ADR-0007), as in the GoF book: each check is a handler that
// holds the next one. It looks at the book and, only when the book passes, hands it on; the
// first check that does not pass ends the chain. The order is built in the composition root
// (`ApiBuilder`) with `setNext`, cheap checks first.
export abstract class ModerationCheck {
  private next: ModerationCheck | null = null;

  constructor(private readonly logger: Pick<Console, 'warn'> = console) {}

  /** Links the check that runs after this one and returns it: `a.setNext(b).setNext(c)`. */
  setNext(next: ModerationCheck): ModerationCheck {
    this.next = next;
    return next;
  }

  /** Runs this check, then the next one only if the book passed. */
  async handle(book: Book): Promise<CheckResult> {
    const result = await this.safely(book);
    if (result.verdict !== 'pass' || !this.next) return result;
    return this.next.handle(book);
  }

  /** What this one check says about the book. */
  protected abstract check(book: Book): Promise<CheckResult>;

  // A check that throws could not decide: the book waits for an admin with no result.
  private async safely(book: Book): Promise<CheckResult> {
    try {
      return await this.check(book);
    } catch (error) {
      this.logger.warn(`Moderation check ${this.constructor.name} failed: ${String(error)}`);
      return { verdict: 'unknown' };
    }
  }
}
