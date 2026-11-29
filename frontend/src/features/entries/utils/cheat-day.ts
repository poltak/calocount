import type { CalorieGoalOfDay, CalorieTargetOfDay } from "./api-types.js";

/** How far above the daily goal the form starts when no cheat day exists yet. */
const SUGGESTED_EXTRA_KCAL = 500;

/**
 * The target that the form of a cheat day starts with: the target the day has,
 * else the newest one that the owner set, else the daily goal and some more.
 */
export function cheatDayDraftTarget({
  currentTarget,
  latestCheatDayTarget,
  dailyGoal,
}: {
  currentTarget: number | null;
  latestCheatDayTarget: number | null;
  dailyGoal: number;
}): number {
  return (
    currentTarget ?? latestCheatDayTarget ?? dailyGoal + SUGGESTED_EXTRA_KCAL
  );
}

/** The whole number in the field, or `null` when the field holds anything else. */
export function parseCalorieTarget({ text }: { text: string }): number | null {
  return /^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : null;
}

/**
 * The calorie target of a day. The day read is the most exact source, and it
 * has the days that the summary lacks, such as tomorrow. Until the day is read,
 * the summary or the daily goal stands in.
 */
export function calorieTargetOfDay({
  date,
  dayGoal,
  calorieTargets,
  dailyGoal,
}: {
  date: string | null;
  dayGoal: CalorieGoalOfDay | null;
  calorieTargets: readonly CalorieTargetOfDay[];
  dailyGoal: number;
}): { targetKcal: number; cheatDay: boolean } {
  const known =
    dayGoal ?? calorieTargets.find((target) => target.date === date);
  return known
    ? { targetKcal: known.targetKcal, cheatDay: known.cheatDay }
    : { targetKcal: dailyGoal, cheatDay: false };
}
