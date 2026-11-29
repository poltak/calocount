import { isDateKey } from "@app/common/features/core/utils/logical-date";
import { CALORIE_TARGET_MAX } from "@app/common/features/goals/utils/daily-targets";
import { Hono } from "hono";
import { z } from "zod";
import { validator } from "../../core/handlers/validator.js";
import type { BackendLogic } from "../../core/types.js";
import type { SessionEnvironment } from "../../entries/handlers/types.js";

const dateParam = z.object({
  date: z
    .string()
    .refine(isDateKey, "The date must be a valid YYYY-MM-DD date."),
});

const cheatDayBody = z.object({
  // The same limits as the daily calorie goal, in whole calories.
  dailyCalorieTarget: z
    .number()
    .min(0)
    .max(CALORIE_TARGET_MAX)
    .transform((value) => Math.round(value)),
});

/** The routes of `/api/cheat-days`. */
export function createCheatDayHandlers({
  logic,
}: {
  logic: Pick<BackendLogic, "cheatDays">;
}) {
  return new Hono<SessionEnvironment>()
    .put(
      "/:date",
      validator("param", dateParam),
      validator("json", cheatDayBody),
      async (context) => {
        const cheatDay = await logic.cheatDays.set({
          ownerKey: context.get("session").ownerKey,
          date: context.req.valid("param").date,
          dailyCalorieTarget: context.req.valid("json").dailyCalorieTarget,
        });
        return context.json({ cheatDay }, 200);
      },
    )
    .delete("/:date", validator("param", dateParam), async (context) => {
      const { date } = context.req.valid("param");
      await logic.cheatDays.clear({
        ownerKey: context.get("session").ownerKey,
        date,
      });
      return context.json({ deleted: true as const, date }, 200);
    });
}
