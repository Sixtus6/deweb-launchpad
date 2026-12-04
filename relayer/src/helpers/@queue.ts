/**
 * Runs jobs one after another. The relayer sends every launch from one wallet,
 * and transactions from one wallet must go out in order, so launches never overlap.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  get length(): number {
    return this.waiting;
  }

  run<T>(job: () => Promise<T>): Promise<T> {
    this.waiting++;
    const result = this.tail.then(job, job);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result.finally(() => {
      this.waiting--;
    });
  }
}

/**
 * The one queue for everything the relayer wallet sends (launches and contact messages),
 * so two jobs can never send from the wallet at the same time.
 */
export const chainQueue = new SerialQueue();
