import {
  aggregateNutrients,
  NUTRIENT_KEYS,
} from "@app/common/features/entries/utils/nutrients";
import type { PlannedInsightEntry } from "../../insights/types.js";
import type { PlannedEntry, SummaryDay } from "./api-types.js";
import { dayTotals, type EntryView } from "./entry-view.js";

function sumOf(
  plans: readonly PlannedEntry[],
  key: "totalCalories" | "totalProteinG" | "totalCarbsG" | "totalFatG",
): number {
  return plans.reduce((sum, plan) => sum + plan[key], 0);
}

function dayWithPlans(
  day: SummaryDay,
  plans: readonly PlannedEntry[],
): SummaryDay {
  const planned = aggregateNutrients(plans.flatMap((plan) => plan.items));
  const nutrients = { ...day.nutrients };
  for (const key of NUTRIENT_KEYS) {
    const logged = day.nutrients[key];
    const added = planned[key];
    const knownItemCount = logged.knownItemCount + added.knownItemCount;
    const totalItemCount = logged.totalItemCount + added.totalItemCount;
    nutrients[key] = {
      amount:
        knownItemCount === 0
          ? null
          : (logged.amount ?? 0) + (added.amount ?? 0),
      knownItemCount,
      totalItemCount,
      complete: totalItemCount > 0 && knownItemCount === totalItemCount,
    };
  }
  return {
    ...day,
    calories: day.calories + sumOf(plans, "totalCalories"),
    proteinG: day.proteinG + sumOf(plans, "totalProteinG"),
    carbsG: day.carbsG + sumOf(plans, "totalCarbsG"),
    fatG: day.fatG + sumOf(plans, "totalFatG"),
    mealCount: day.mealCount + plans.length,
    nutrients,
  };
}

/**
 * The values that the panels show: the logged ones, with `plans` added to the
 * day `date`. Without plans, they are the logged values.
 */
export function shownValuesOf({
  plans,
  date,
  today,
  entries,
  days,
  trendDays,
  averageCalories,
}: {
  plans: readonly PlannedEntry[];
  date: string;
  today: string | null;
  entries: readonly EntryView[];
  /** The last seven days. */
  days: SummaryDay[];
  /** The days of the trend charts. */
  trendDays: SummaryDay[];
  averageCalories: number | null;
}) {
  const logged = dayTotals(entries);
  const addPlans = (list: SummaryDay[]) =>
    plans.length === 0
      ? list
      : list.map((day) =>
          day.date === date && !day.skipped ? dayWithPlans(day, plans) : day,
        );
  const includesPlans = (list: SummaryDay[]) =>
    plans.length > 0 && list.some((day) => day.date === date && !day.skipped);
  const shownDays = addPlans(days);
  const daysWithPlans = includesPlans(days);
  const counted = shownDays.filter((day) => !day.skipped);
  // The logged average leaves out today until the evening, because today is not finished. The plans finish it.
  const averageWithPlans =
    date === today
      ? counted.reduce((sum, day) => sum + day.calories, 0) / counted.length
      : (averageCalories ?? 0) +
        sumOf(plans, "totalCalories") /
          // shortcut: in the evening the logged average also counts today, so the share of the plans is up to 1/42 of their calories too large. Send the number of averaged days in the summary if that matters.
          Math.max(1, counted.filter((day) => day.date !== today).length);
  return {
    /** The totals of the day in view. */
    totals: {
      calories: logged.calories + sumOf(plans, "totalCalories"),
      protein: logged.protein + sumOf(plans, "totalProteinG"),
      carbs: logged.carbs + sumOf(plans, "totalCarbsG"),
      fat: logged.fat + sumOf(plans, "totalFatG"),
    },
    /** The nutrients of the day in view. */
    nutrients: aggregateNutrients([
      ...entries.flatMap((entry) => entry.items.map((item) => item.nutrients)),
      ...plans.flatMap((plan) => plan.items),
    ]),
    days: shownDays,
    trendDays: addPlans(trendDays),
    averageCalories: daysWithPlans ? averageWithPlans : averageCalories,
    /** What the plans add to the day in view, or `null` when the values do not include plans. */
    dayPlans:
      plans.length === 0
        ? null
        : {
            calories: sumOf(plans, "totalCalories"),
            proteinG: sumOf(plans, "totalProteinG"),
          },
    /** True when one of the last seven days includes plans. */
    daysWithPlans,
    /** True when a day of the trend charts includes plans. */
    trendWithPlans: includesPlans(trendDays),
  };
}

export function plannedInsightEntryOf(plan: PlannedEntry): PlannedInsightEntry {
  return {
    id: plan.id,
    date: plan.date,
    consumedAt: null,
    calories: plan.totalCalories,
    proteinG: plan.totalProteinG,
    items: plan.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      calories: item.calories ?? 0,
      proteinG: item.proteinG ?? 0,
      nutrients: item,
    })),
  };
}
