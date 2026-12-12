import { TEST_TIME } from "@app/common/features/core/utils/test-time";
import type { ClockServiceInterface } from "./types.js";

export class FakeClockService implements ClockServiceInterface {
  private offsetMs = 0;

  now(): number {
    return TEST_TIME + this.offsetMs;
  }

  advance(ms: number): void {
    this.offsetMs += ms;
  }
}
