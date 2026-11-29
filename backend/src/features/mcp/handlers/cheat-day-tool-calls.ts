import { calorieTargetsOfDays } from "@app/common/features/goals/utils/daily-targets";
import type { BackendLogic } from "../../core/types.js";
import { parseManageCheatDay } from "../utils/cheat-day-request.js";
import type { JsonObject } from "../utils/json-object.js";

interface CheatDayToolProps {
  logic: Pick<BackendLogic, "cheatDays" | "settings">;
}

export function createCheatDayToolCalls({ logic }: CheatDayToolProps) {
  return async function manageCheatDay({
    ownerKey,
    args,
  }: {
    ownerKey: string;
    args: JsonObject;
  }): Promise<{ text: string; payload: unknown }> {
    const request = parseManageCheatDay(args);
    if (request.action === "set") {
      await logic.cheatDays.set({
        ownerKey,
        date: request.date,
        dailyCalorieTarget: request.calorieTarget,
      });
    } else {
      await logic.cheatDays.clear({ ownerKey, date: request.date });
    }
    const [cheatDays, goals] = await Promise.all([
      logic.cheatDays.range({
        ownerKey,
        from: request.date,
        to: request.date,
      }),
      logic.settings.dailyGoals({ ownerKey }),
    ]);
    const [day] = calorieTargetsOfDays({
      dates: [request.date],
      dailyGoal: goals.calories,
      cheatDays,
    });
    if (day === undefined) {
      throw new Error("The calorie target of the date is missing.");
    }
    return {
      text:
        request.action === "set"
          ? `Marked ${day.date} as a cheat day with a target of ${day.targetKcal} kcal.`
          : `Unmarked ${day.date} as a cheat day. Its target is ${day.targetKcal} kcal.`,
      payload: {
        date: day.date,
        calorie_target: day.targetKcal,
        cheat_day: day.cheatDay,
      },
    };
  };
}
