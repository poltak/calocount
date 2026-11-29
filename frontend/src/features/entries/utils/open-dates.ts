import { shiftDateKey } from "@app/common/features/core/utils/logical-date";
import type { Audience } from "../../core/logic/types.js";

/**
 * The last day that the dashboard opens. Only the owner opens tomorrow, to
 * plan it. The trends, the history and the public view stop at today.
 */
export function lastOpenDate({
  today,
  audience,
}: {
  today: string;
  audience: Audience;
}): string {
  return audience === "owner" ? shiftDateKey(today, 1) : today;
}

/** The day after today that the dashboard opens, or `null` when it opens none. */
export function planningDate({
  today,
  audience,
}: {
  today: string;
  audience: Audience;
}): string | null {
  const last = lastOpenDate({ today, audience });
  return last === today ? null : last;
}

/**
 * Whether a read of the dashboard keeps the day in view. A day in view stays
 * in view, but a new day moves the view that showed the old today.
 */
export function keepsSelectedDate({
  selectedDate,
  previousToday,
  today,
  audience,
}: {
  selectedDate: string | null;
  previousToday: string | null;
  today: string;
  audience: Audience;
}): boolean {
  return (
    selectedDate !== null &&
    selectedDate !== previousToday &&
    selectedDate <= lastOpenDate({ today, audience })
  );
}
