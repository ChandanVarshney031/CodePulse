/**
 * Deduplicates concurrent in-flight repository metadata sync jobs keyed by normalized `owner/repo`.
 */
export class InFlightSyncDeduplicator {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  public run<T>(repoKey: string, task: () => Promise<T>): Promise<T> {
    const key = repoKey.trim().toLowerCase();
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const promise = task().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, promise);
    return promise;
  }

  public isInFlight(repoKey: string): boolean {
    return this.inFlight.has(repoKey.trim().toLowerCase());
  }

  public activeCount(): number {
    return this.inFlight.size;
  }
}
