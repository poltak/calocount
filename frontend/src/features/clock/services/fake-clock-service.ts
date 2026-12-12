import { TEST_TIME } from "@app/common/features/core/utils/test-time";
import type { ClockServiceInterface } from "./types.js";

export class FakeClockService implements ClockServiceInterface {
  private offsetMs = 0;
  private zone = "UTC";

  now(): number {
    return TEST_TIME + this.offsetMs;
  }

  timeZone(): string {
    return this.zone;
  }

  useTimeZone(timeZone: string): void {
    this.zone = timeZone;
  }

  advance(ms: number): void {
    this.offsetMs += ms;
  }
}
