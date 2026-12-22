/**
 * Keeps only the newest request of one kind, such as repeated session checks.
 * Starting a request cancels the previous one, so an older response cannot
 * overwrite newer state. Requests also stop when the owning Logic cleans up.
 */
export class LatestRequest {
  private controller: AbortController | undefined;
  private newest: Promise<void> | undefined;

  constructor(private readonly ownerSignal: AbortSignal) {}

  start(): AbortSignal {
    this.cancel();
    const controller = new AbortController();
    this.controller = controller;
    return AbortSignal.any([this.ownerSignal, controller.signal]);
  }

  /**
   * Run `read` as the newest request. A caller whose read was replaced waits
   * for the read that replaced it. A cancelled read has no result, so its
   * caller would continue with old data.
   */
  async run(read: (signal: AbortSignal) => Promise<void>): Promise<void> {
    this.newest = read(this.start());
    let finished: Promise<void> | undefined;
    while (finished !== this.newest) {
      finished = this.newest;
      await finished;
    }
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = undefined;
  }
}
