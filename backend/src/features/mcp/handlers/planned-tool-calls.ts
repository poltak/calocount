import { calorieTargetsOfDays } from "@app/common/features/goals/utils/daily-targets";
import {
  resolveTimeZone,
  zonedCalendar,
} from "@app/common/features/core/utils/logical-date";
import { AppError } from "../../core/errors/app-error.js";
import type { BackendLogic } from "../../core/types.js";
import { proteinGoalOfDay } from "../../entries/types.js";
import type { JsonObject } from "../utils/json-object.js";
import { McpToolError } from "../utils/mcp-tool-error.js";
import {
  parseManagePlannedMeal,
  parsePlanMeals,
} from "../utils/planned-meal-request.js";
import {
  planPayload,
  plannedDay,
  plannedItemPayload,
  planTotals,
} from "../utils/planned-payloads.js";

interface PlannedToolProps {
  logic: Pick<
    BackendLogic,
    | "cheatDays"
    | "entryReads"
    | "plannedEntries"
    | "savedEntries"
    | "settings"
    | "weights"
  >;
}

type PlannedToolCall = (input: {
  ownerKey: string;
  args: JsonObject;
}) => Promise<{ text: string; payload: unknown }>;

/** An expected failure of a plan, in words that the agent can act on. */
function planToolError(error: unknown): never {
  if (error instanceof AppError) {
    if (error.code === "CONFLICT") {
      throw new McpToolError(
        "plan_changed",
        "The planned meal changed. Read it again with get_nutrition_history (planned_meals) and retry with the new revision.",
      );
    }
    if (error.code === "NOT_FOUND") {
      throw new McpToolError("not_found", error.message);
    }
    if (error.code === "INVALID_REQUEST") {
      throw new McpToolError("invalid_request", error.message);
    }
  }
  throw error;
}

export function createPlannedToolCalls({ logic }: PlannedToolProps): {
  listSavedEntries: PlannedToolCall;
  planMeals: PlannedToolCall;
  managePlannedMeal: PlannedToolCall;
} {
  async function timeZoneOf(ownerKey: string) {
    return resolveTimeZone((await logic.settings.read({ ownerKey }))?.timezone);
  }

  /** What is eaten, planned and projected on one date, and the goals of that date. */
  async function dayTotals({
    ownerKey,
    date,
    timeZone,
  }: {
    ownerKey: string;
    date: string;
    timeZone: string;
  }) {
    const [{ days }, plans, goals, cheatDays] = await Promise.all([
      logic.entryReads.nutritionDays({
        ownerKey,
        startDate: date,
        endDate: date,
        dayCount: 1,
        timeZone,
      }),
      logic.plannedEntries.list({
        ownerKey,
        startDate: date,
        endDate: date,
      }),
      logic.settings.dailyGoals({ ownerKey }),
      logic.cheatDays.range({ ownerKey, from: date, to: date }),
    ]);
    const [target] = calorieTargetsOfDays({
      dates: [date],
      dailyGoal: goals.calories,
      cheatDays,
    });
    const eatenTotals = days[0]?.totals ?? {
      caloriesKcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    };
    const { planned, projected } = plannedDay({ eaten: eatenTotals, plans });
    const protein = await proteinGoalOfDay({ logic, ownerKey, date, goals });
    const pick = ({ caloriesKcal, proteinG }: typeof eatenTotals) => ({
      caloriesKcal,
      proteinG,
    });
    return {
      date,
      eaten: pick(eatenTotals),
      planned: pick(planned.totals),
      projected: pick(projected),
      goals: {
        caloriesKcal: target?.targetKcal ?? goals.calories,
        proteinG: protein.targetG,
      },
    };
  }

  const listSavedEntries: PlannedToolCall = async ({ ownerKey }) => {
    const saved = await logic.savedEntries.list({ ownerKey });
    const entries = saved.map((entry) => ({
      saved_entry_id: entry.id,
      name: entry.items[0]?.name ?? entry.caption,
      caption: entry.caption,
      meal_type: entry.entryType,
      totals: planTotals(entry),
      items: entry.items.map(plannedItemPayload),
    }));
    return {
      text: `Returned ${entries.length} saved entries. Use saved_entry_id with plan_meals.`,
      payload: { saved_entries: entries },
    };
  };

  const planMeals: PlannedToolCall = async ({ ownerKey, args }) => {
    const { date, sources } = parsePlanMeals(args);
    const timeZone = await timeZoneOf(ownerKey);
    let plans;
    try {
      plans = await logic.plannedEntries.create({
        ownerKey,
        timeZone,
        date,
        sources,
      });
    } catch (error) {
      return planToolError(error);
    }
    return {
      text: `Planned ${plans.length} meal${plans.length === 1 ? "" : "s"} for ${date}. Planned meals are not eaten; call manage_planned_meal consume when the owner eats one.`,
      payload: {
        plans: plans.map(planPayload),
        day_totals: await dayTotals({ ownerKey, date, timeZone }),
      },
    };
  };

  const managePlannedMeal: PlannedToolCall = async ({ ownerKey, args }) => {
    const request = parseManagePlannedMeal(args);
    const timeZone = await timeZoneOf(ownerKey);
    const existing = await logic.plannedEntries.find({
      ownerKey,
      ...request.target,
    });
    const id = request.target.id ?? existing?.id;
    if (id === undefined) {
      throw new McpToolError(
        "not_found",
        "A planned meal with this request_id was not found. It may be eaten or deleted already.",
      );
    }
    try {
      if (request.action === "delete") {
        await logic.plannedEntries.remove({ ownerKey, id });
        return {
          text: "Deleted the planned meal.",
          payload: {
            deleted: true,
            day_totals: await dayTotals({
              ownerKey,
              date:
                existing?.date ??
                (await logic.entryReads.today({ ownerKey, timeZone })).date,
              timeZone,
            }),
          },
        };
      }
      if (request.action === "update") {
        const plan = await logic.plannedEntries.update({
          ownerKey,
          id,
          revision: request.revision,
          timeZone,
          patch: request.patch,
        });
        return {
          text: "Updated the planned meal.",
          payload: {
            plan: planPayload(plan),
            day_totals: await dayTotals({
              ownerKey,
              date: plan.date,
              timeZone,
            }),
          },
        };
      }
      const { meal } = await logic.plannedEntries.consume({
        ownerKey,
        id,
        revision: request.revision,
        timeZone,
        consumedAt: request.consumedAt,
        ...(request.items ? { items: request.items } : {}),
      });
      const calendar = zonedCalendar(timeZone);
      return {
        text: "Logged the planned meal as eaten.",
        payload: {
          meal_id: meal.id,
          eaten_at: new Date(meal.consumedAt).toISOString(),
          day_totals: await dayTotals({
            ownerKey,
            date: existing?.date ?? calendar.dateKey(meal.consumedAt),
            timeZone,
          }),
        },
      };
    } catch (error) {
      return planToolError(error);
    }
  };

  return { listSavedEntries, planMeals, managePlannedMeal };
}
