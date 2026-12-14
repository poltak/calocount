import { shiftDateKey } from "@app/common/features/core/utils/logical-date";
import type {
  HistoryDay,
  HistoryWeight,
  SummaryDay,
  SummaryTargets,
} from "./api-types.js";
import type { Audience } from "../../core/logic/types.js";
import { dateRange } from "./energy-balance.js";
import { calculateLoggingStreak } from "./dashboard-calculations.js";
import {
  calculateFourWeekBalance,
  estimateMaintenance,
} from "./energy-balance.js";

interface HistoryState {
  today: string | null;
  historyDays: HistoryDay[];
  historyWeights: HistoryWeight[];
}

export function maintenanceEstimateOf({
  today,
  historyDays,
  historyWeights,
}: HistoryState) {
  return today === null
    ? null
    : estimateMaintenance({
        today,
        days: historyDays,
        weights: historyWeights,
      });
}

export function fourWeekBalanceOf({
  today,
  historyDays,
  trendDays,
  targets,
}: {
  today: string | null;
  historyDays: HistoryDay[];
  trendDays: SummaryDay[];
  targets: SummaryTargets;
}) {
  return today === null
    ? null
    : calculateFourWeekBalance({
        today,
        historyDays,
        trendDays,
        goals: targets.nutrients,
      });
}

export function loggingStreakOf({
  today,
  historyDays,
  skippedDates,
}: Pick<HistoryState, "today" | "historyDays"> & {
  skippedDates: string[];
}): number {
  if (today === null) {
    return 0;
  }
  const todayLogged = historyDays.some(
    (day) => day.date === today && day.mealCount > 0,
  );
  return calculateLoggingStreak({
    days: historyDays,
    skippedDates,
    endDate: todayLogged ? today : shiftDateKey(today, -1),
  });
}

export function timeZoneNoticeOf({
  audience,
  timeZone,
  deviceTimeZone,
}: {
  audience: Audience;
  timeZone: string;
  deviceTimeZone: string;
}): string | null {
  if (audience !== "public" || timeZone === deviceTimeZone) {
    return null;
  }
  return `Days and times are shown in ${timeZone.replaceAll("_", " ")} time.`;
}

/** The trend range, or every day from the first weight when the weight trend shows all time. */
export function weightTrendDatesOf({
  weightAllTime,
  allWeights,
  today,
  rangeDates,
}: {
  weightAllTime: boolean;
  allWeights: Pick<HistoryWeight, "logicalDate">[];
  today: string | null;
  rangeDates: string[];
}): string[] {
  const first = allWeights[0]?.logicalDate;
  if (!weightAllTime || first === undefined || today === null) {
    return rangeDates;
  }
  return dateRange({ from: first, to: today });
}
