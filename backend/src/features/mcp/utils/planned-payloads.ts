import {
  NUTRIENT_KEYS,
  NUTRIENT_UPPER_LIMIT_KEYS,
  type NutrientKey,
  type NutrientUpperLimitKey,
} from "@app/common/features/entries/utils/nutrients";
import type { EntryItemInput } from "../../entries/types.js";

export interface PlanTotals {
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** An item of a plan or a saved entry. It has no ID, because it is not a row of its own. */
export function plannedItemPayload(item: EntryItemInput) {
  return {
    name: item.name,
    quantity: item.quantity ?? 1,
    unit: item.unit ?? "serving",
    caloriesKcal: item.calories ?? 0,
    proteinG: item.proteinG ?? 0,
    carbsG: item.carbsG ?? 0,
    fatG: item.fatG ?? 0,
    nutrients: Object.fromEntries(
      NUTRIENT_KEYS.map((key) => [key, item[key] ?? null]),
    ) as Record<NutrientKey, number | null>,
    sourceFormAmounts: Object.fromEntries(
      NUTRIENT_UPPER_LIMIT_KEYS.map((key) => [key, item[key] ?? null]),
    ) as Record<NutrientUpperLimitKey, number | null>,
  };
}

export function planTotals(plan: {
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
}): PlanTotals {
  return {
    caloriesKcal: plan.totalCalories,
    proteinG: plan.totalProteinG,
    carbsG: plan.totalCarbsG,
    fatG: plan.totalFatG,
  };
}

function sumTotals(totals: readonly PlanTotals[]): PlanTotals {
  return totals.reduce(
    (sum, next) => ({
      caloriesKcal: sum.caloriesKcal + next.caloriesKcal,
      proteinG: sum.proteinG + next.proteinG,
      carbsG: sum.carbsG + next.carbsG,
      fatG: sum.fatG + next.fatG,
    }),
    { caloriesKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

interface PlanLike {
  id: string;
  date: string;
  caption: string;
  mealType: string | null;
  requestId: string | null;
  revision: number;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  items: EntryItemInput[];
}

export function planPayload(plan: PlanLike) {
  return {
    plan_id: plan.id,
    request_id: plan.requestId,
    revision: plan.revision,
    date: plan.date,
    caption: plan.caption,
    meal_type: plan.mealType,
    totals: planTotals(plan),
    items: plan.items.map(plannedItemPayload),
  };
}

/** The planned meals of each date of a range, and what is eaten and planned together. */
export function plannedDay({
  eaten,
  plans,
}: {
  eaten: PlanTotals;
  plans: readonly PlanLike[];
}) {
  const totals = sumTotals(plans.map(planTotals));
  return {
    planned: { mealCount: plans.length, totals },
    projected: sumTotals([eaten, totals]),
  };
}
