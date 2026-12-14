import { shiftDateKey } from "@app/common/features/core/utils/logical-date";
import { calorieTargetsOfDays } from "@app/common/features/goals/utils/daily-targets";
import type { BackendLogic } from "../../core/types.js";
import { proteinGoalOfDay, proteinTargetsOfDays } from "./protein-goal.js";

export type DashboardReadLogic = Pick<
  BackendLogic,
  "cheatDays" | "entryReads" | "settings" | "weights"
>;

interface DashboardReadProps {
  logic: DashboardReadLogic;
  ownerKey: string;
  /** Unset means UTC. The public reads give the owner's saved timezone. */
  timeZone: string | undefined;
}

/** The entries of one day, the weight of the day, and the protein and calorie goals of the day. */
export async function readDayOf({
  logic,
  ownerKey,
  timeZone,
  date,
}: DashboardReadProps & { date: string }) {
  const [day, weight, goals, cheatDays] = await Promise.all([
    logic.entryReads.day({ ownerKey, date, timeZone }),
    logic.weights.day({ ownerKey, date }),
    logic.settings.dailyGoals({ ownerKey }),
    logic.cheatDays.range({ ownerKey, from: date, to: date }),
  ]);
  const [calorieGoal] = calorieTargetsOfDays({
    dates: [date],
    dailyGoal: goals.calories,
    cheatDays,
  });
  if (!calorieGoal) {
    throw new Error("Missing daily calorie target.");
  }
  const proteinGoal = await proteinGoalOfDay({
    logic,
    ownerKey,
    date,
    goals,
    dayWeight: weight,
  });
  return {
    date: day.date,
    skipped: day.skipped,
    timezone: day.timeZone,
    entries: day.entries,
    weight,
    proteinGoal,
    calorieGoal: {
      targetKcal: calorieGoal.targetKcal,
      cheatDay: calorieGoal.cheatDay,
    },
  };
}

/** The totals of each day with entries in a month, and where the log starts. */
export async function readMonthOf({
  logic,
  ownerKey,
  timeZone,
  month,
}: DashboardReadProps & { month: string }) {
  const [read, firstWeightDate] = await Promise.all([
    logic.entryReads.month({ ownerKey, month, timeZone }),
    logic.weights.firstDate({ ownerKey }),
  ]);
  const firstDates = [
    read.firstEntryDate,
    firstWeightDate,
    read.firstSkippedDate,
  ].filter((date) => date !== null);
  return {
    month: read.month,
    timezone: read.timeZone,
    firstDate: firstDates.toSorted()[0] ?? null,
    days: read.days,
    ...(read.skippedDates.length ? { skippedDates: read.skippedDates } : {}),
  };
}

/** The dashboard reads a year of history: today and the 364 days before it. */
const HISTORY_DAY_COUNT = 365;

/** The summary of the recent days, without the fields that belong to the signed-in profile. */
export async function readSummary({
  logic,
  ownerKey,
  timeZone,
  includeOlderWeights = false,
}: DashboardReadProps & { includeOlderWeights?: boolean }) {
  const [summary, goals] = await Promise.all([
    logic.entryReads.summary({ ownerKey, timeZone }),
    logic.settings.dailyGoals({ ownerKey }),
  ]);
  const firstDate = summary.days[0]?.date ?? summary.date;
  const firstTrendDate = summary.trendDays[0]?.date ?? firstDate;
  const historyFrom = shiftDateKey(summary.date, -(HISTORY_DAY_COUNT - 1));
  const [
    trendWeights,
    weightBefore,
    todayProtein,
    { days: historyDays, skipped },
    historyWeights,
    cheatDays,
    latestCheatDayTarget,
  ] = await Promise.all([
    logic.weights.range({
      ownerKey,
      from: firstTrendDate,
      to: summary.date,
    }),
    goals.proteinMode === "gramsPerKg"
      ? logic.weights.latestOnOrBefore({
          ownerKey,
          date: shiftDateKey(firstTrendDate, -1),
        })
      : undefined,
    proteinGoalOfDay({ logic, ownerKey, date: summary.date, goals }),
    logic.entryReads.dayTotals({
      ownerKey,
      fromDate: historyFrom,
      toDate: summary.date,
      timeZone,
    }),
    logic.weights.range({
      ownerKey,
      from: includeOlderWeights ? "0000-01-01" : historyFrom,
      to: summary.date,
    }),
    // The 7 recent days are the last of the 30 trend days.
    logic.cheatDays.range({
      ownerKey,
      from: firstTrendDate,
      to: summary.date,
    }),
    logic.cheatDays.latestTarget({ ownerKey }),
  ]);
  const calorieTargetsOf = (dates: readonly string[]) =>
    calorieTargetsOfDays({ dates, dailyGoal: goals.calories, cheatDays });
  const trendDates = summary.trendDays
    .filter((day) => !day.skipped)
    .map((day) => day.date);
  const calorieTargets = calorieTargetsOf(
    summary.days.filter((day) => !day.skipped).map((day) => day.date),
  );
  return {
    date: summary.date,
    timezone: summary.timeZone,
    targets: {
      calories: goals.calories,
      proteinG: todayProtein.targetG,
      nutrients: goals.nutrients,
    },
    days: summary.days,
    calorieTargets,
    cheatDayCount: calorieTargets.filter(({ cheatDay }) => cheatDay).length,
    latestCheatDayTarget,
    skippedDates: [...skipped],
    averageCalories: summary.averageCalories,
    recentWeights: trendWeights.filter(
      (weight) => weight.logicalDate >= firstDate,
    ),
    trend: {
      days: summary.trendDays,
      calorieTargets: calorieTargetsOf(trendDates),
      weights: trendWeights,
      proteinTargets: proteinTargetsOfDays({
        dates: trendDates,
        goals,
        weights: trendWeights,
        weightBefore,
      }),
    },
    history: {
      // Named fields keep the exported return type free of a private type.
      days: historyDays.map(
        ({ date, calories, proteinG, carbsG, fatG, mealCount }) => ({
          date,
          calories,
          proteinG,
          carbsG,
          fatG,
          mealCount,
        }),
      ),
      weights: historyWeights.filter((row) => row.logicalDate >= historyFrom),
      olderWeights: historyWeights
        .filter((row) => row.logicalDate < historyFrom)
        .map(({ logicalDate, weightKg }) => ({ logicalDate, weightKg })),
    },
  };
}
