/** What the dashboard shows for an owner who set no goal yet. */
export const DEFAULT_CALORIE_TARGET = 2400;
export const DEFAULT_PROTEIN_TARGET_G = 160;
/** The highest daily calorie target that the app accepts, for the goal and for a cheat day. */
export const CALORIE_TARGET_MAX = 100_000;

export const PROTEIN_GOAL_MODES = ["grams", "gramsPerKg"] as const;
export type ProteinGoalMode = (typeof PROTEIN_GOAL_MODES)[number];

export const PROTEIN_PER_KG_MIN = 0.8;
export const PROTEIN_PER_KG_MAX = 3;
export const PROTEIN_PER_KG_STEP = 0.1;
export const DEFAULT_PROTEIN_PER_KG = 1.6;

export function isProteinGoalMode(value: unknown): value is ProteinGoalMode {
  return value === "grams" || value === "gramsPerKg";
}

/** A stored value that is not a mode counts as the fixed mode, as the old app reads it. */
export function normaliseProteinGoalMode(value: unknown): ProteinGoalMode {
  return isProteinGoalMode(value) ? value : "grams";
}

export function isValidProteinPerKg(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= PROTEIN_PER_KG_MIN &&
    value <= PROTEIN_PER_KG_MAX
  );
}

/** The weight that a per-kilogram goal uses: the day's own, or the latest one before it. */
export interface ProteinGoalWeight {
  weightKg: number;
  logicalDate: string;
}

export interface ProteinGoalDay {
  targetG: number | null;
  weightKg: number | null;
  weightDate: string | null;
}

/**
 * The protein target of one day. A fixed goal needs no weight. A goal per
 * kilogram has no target on a day without a weight to use.
 */
export function proteinGoalForDay({
  mode,
  fixedTargetG,
  gramsPerKg,
  weight,
}: {
  mode: ProteinGoalMode;
  fixedTargetG: number | null;
  gramsPerKg: number | null;
  weight: ProteinGoalWeight | null;
}): ProteinGoalDay {
  if (mode === "grams") {
    return {
      targetG: fixedTargetG !== null && fixedTargetG > 0 ? fixedTargetG : null,
      weightKg: null,
      weightDate: null,
    };
  }
  const usable = weight !== null && weight.weightKg > 0 ? weight : null;
  const target =
    usable && gramsPerKg !== null && isValidProteinPerKg(gramsPerKg)
      ? Math.round(usable.weightKg * gramsPerKg * 10) / 10
      : null;
  return {
    targetG: target !== null && target > 0 ? target : null,
    weightKg: usable?.weightKg ?? null,
    weightDate: usable?.logicalDate ?? null,
  };
}

export interface DayCalorieTarget {
  date: string;
  targetKcal: number;
  cheatDay: boolean;
}

/**
 * The calorie target of each date, in the order of `dates`. A cheat day has
 * its own target, and every other date has the daily goal. The Logic classes
 * of settings and cheat days do not know each other, so the handler joins them
 * here.
 */
export function calorieTargetsOfDays({
  dates,
  dailyGoal,
  cheatDays,
}: {
  dates: readonly string[];
  dailyGoal: number;
  cheatDays: readonly { date: string; dailyCalorieTarget: number }[];
}): DayCalorieTarget[] {
  const byDate = new Map(
    cheatDays.map(({ date, dailyCalorieTarget }) => [date, dailyCalorieTarget]),
  );
  return dates.map((date) => {
    const own = byDate.get(date);
    return {
      date,
      targetKcal: own ?? dailyGoal,
      cheatDay: own !== undefined,
    };
  });
}
