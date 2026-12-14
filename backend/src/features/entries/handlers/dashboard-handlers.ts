import { z } from "zod";
import type { BackendLogic } from "../../core/types.js";
import { Hono } from "hono";
import { validator } from "../../core/handlers/validator.js";
import type { ProfileEnvironment } from "../../core/handlers/types.js";
import { serialiseEntry } from "../utils/entry-rows.js";
import {
  readDayOf,
  readMonthOf,
  readSummary,
  type DashboardReadLogic,
} from "./dashboard-reads.js";
import { dateParam, monthQuery, timeZoneQuery } from "./dashboard-schemas.js";

interface DashboardHandlerProps {
  logic: DashboardReadLogic & Pick<BackendLogic, "entries">;
}

export function createDashboardHandlers({ logic }: DashboardHandlerProps) {
  return new Hono<ProfileEnvironment>()
    .put(
      "/days/:date/skipped",
      validator("param", dateParam),
      validator("json", z.object({ skipped: z.boolean() })),
      async (context) => {
        const { date } = context.req.valid("param");
        const { skipped } = context.req.valid("json");
        await logic.entries.setSkipped({
          ownerKey: context.get("session").ownerKey,
          date,
          skipped,
        });
        return context.json({ date, skipped }, 200);
      },
    )
    .get("/days", validator("query", monthQuery), async (context) => {
      const { ownerKey } = context.get("session");
      const { month, timezone } = context.req.valid("query");
      return context.json(
        await readMonthOf({ logic, ownerKey, timeZone: timezone, month }),
        200,
      );
    })
    .get(
      "/days/:date",
      validator("param", dateParam),
      validator("query", timeZoneQuery),
      async (context) => {
        const { ownerKey } = context.get("session");
        const read = await readDayOf({
          logic,
          ownerKey,
          timeZone: context.req.valid("query").timezone,
          date: context.req.valid("param").date,
        });
        return context.json(
          {
            date: read.date,
            timezone: read.timezone,
            meals: read.entries.map(serialiseEntry),
            weight: read.weight ?? null,
            proteinGoal: read.proteinGoal,
            calorieGoal: read.calorieGoal,
            ...(read.skipped ? { skipped: true } : {}),
          },
          200,
        );
      },
    )
    .get(
      "/dashboard/summary",
      validator("query", timeZoneQuery),
      async (context) => {
        const { ownerKey } = context.get("session");
        const [read, partnerProfileEnabled] = await Promise.all([
          readSummary({
            includeOlderWeights: true,
            logic,
            ownerKey,
            timeZone: context.req.valid("query").timezone,
          }),
          logic.settings.partnerProfileEnabled({
            accountKey: context.get("accountKey"),
          }),
        ]);
        return context.json(
          {
            date: read.date,
            timezone: read.timezone,
            profile: context.get("profile"),
            partnerProfileEnabled,
            targets: read.targets,
            days: read.days,
            calorieTargets: read.calorieTargets,
            cheatDayCount: read.cheatDayCount,
            latestCheatDayTarget: read.latestCheatDayTarget,
            averageCalories: read.averageCalories,
            ...(read.skippedDates.length
              ? { skippedDates: read.skippedDates }
              : {}),
            recentWeights: read.recentWeights,
            trend: read.trend,
            history: read.history,
          },
          200,
        );
      },
    );
}
