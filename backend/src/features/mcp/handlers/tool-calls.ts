import { AppError } from "../../core/errors/app-error.js";
import { ExternalPhotoError, proteinGoalOfDay } from "../../entries/types.js";
import type {
  AppConfig,
  BackendLogic,
  BackendServices,
} from "../../core/types.js";
import type { MealWithItems } from "../../entries/storage/types.js";
import { isObject, type JsonObject } from "../utils/json-object.js";
import { McpToolError } from "../utils/mcp-tool-error.js";
import { entryPatchOf, parseMealCorrection } from "../utils/meal-patch.js";
import { parseAddMeals } from "../utils/meal-request.js";
import {
  historyPayload,
  summaryPayload,
  weightsPayload,
} from "../utils/nutrition-payloads.js";
import { planPayload, plannedDay } from "../utils/planned-payloads.js";
import { createCheatDayToolCalls } from "./cheat-day-tool-calls.js";
import { createPlannedToolCalls } from "./planned-tool-calls.js";
import {
  parseNutritionHistoryInput,
  parseNutritionSummaryInput,
  parseWeightHistoryInput,
} from "../utils/nutrition-read-input.js";
import {
  isProfile,
  profileDataKey,
  type Profile,
} from "@app/common/features/core/utils/profile";
import {
  calorieTargetsOfDays,
  normaliseProteinGoalMode,
} from "@app/common/features/goals/utils/daily-targets";
import {
  NUTRIENT_KEYS,
  NUTRIENT_UPPER_LIMIT_KEYS,
} from "@app/common/features/entries/utils/nutrients";
import type { CallTool, ToolCallResult } from "./mcp-protocol.js";

interface ToolCallProps {
  logic: Pick<
    BackendLogic,
    | "cheatDays"
    | "entries"
    | "entryReads"
    | "plannedEntries"
    | "savedEntries"
    | "settings"
    | "weights"
  >;
  services: Pick<BackendServices, "logger">;
  config: Pick<AppConfig, "blackBox">;
}

type ToolCall = (input: {
  ownerKey: string;
  args: JsonObject;
}) => Promise<ToolCallResult>;

function toolErrorResult(code: string, message: string): ToolCallResult {
  return {
    content: [{ type: "text", text: `${code}: ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  };
}

function textResult({
  text,
  payload,
}: {
  text: string;
  payload: unknown;
}): ToolCallResult {
  return {
    content: [{ type: "text", text }],
    structuredContent: payload,
    isError: false,
  };
}

function mealResultPayload({
  status,
  entry: { meal },
  photoStatus,
}: {
  status: "created" | "already_exists";
  entry: MealWithItems;
  photoStatus?: "download_failed" | undefined;
}) {
  return {
    status,
    meal_id: meal.id,
    request_id: meal.externalRequestId,
    name: meal.caption,
    kcal: meal.totalCalories,
    protein: meal.totalProteinG,
    carbs: meal.totalCarbsG,
    fat: meal.totalFatG,
    eaten_at: new Date(meal.consumedAt).toISOString(),
    has_image: Boolean(meal.photoKey),
    ...(photoStatus ? { photo_status: photoStatus } : {}),
  };
}

function hasNutrientValue(nutrients: unknown): boolean {
  return (
    isObject(nutrients) &&
    Object.values(nutrients).some(
      (value) => typeof value === "number" && Number.isFinite(value),
    )
  );
}

function plannedTool(
  run: (input: {
    ownerKey: string;
    args: JsonObject;
  }) => Promise<{ text: string; payload: unknown }>,
): ToolCall {
  return async (input) => textResult(await run(input));
}

/** The tools of the MCP endpoint. Each one calls the Logic of the feature that owns the data. */
export function createToolCaller({ logic, services, config }: ToolCallProps): {
  call: (input: { accountKey: string }) => CallTool;
} {
  /** The saved timezone sets the days of every read, and it belongs to the profile. */
  async function timeZoneOf(ownerKey: string) {
    return (await logic.settings.read({ ownerKey }))?.timezone;
  }

  const addMeals: ToolCall = async ({ ownerKey, args }) => {
    const requests = parseAddMeals({
      args,
      allowLocalHttp: config.blackBox,
    });
    const results = await logic.entries.createExternal({ ownerKey, requests });
    const today = await logic.entryReads.today({
      ownerKey,
      timeZone: await timeZoneOf(ownerKey),
    });
    const created = results.filter((result) => result.created).length;
    const alreadySaved = results.length - created;
    const withoutNutrients = results
      .filter((result) => result.created)
      .filter(({ entry }) => {
        const request = requests.find(
          ({ requestId }) => requestId === entry.meal.externalRequestId,
        );
        return !hasNutrientValue(request?.nutrients);
      })
      .map(({ entry }) => entry.meal.caption);
    const warning =
      withoutNutrients.length > 0
        ? ` No nutrient values were saved for: ${withoutNutrients.join(", ")}. If you can estimate them, call update_meal with the saved request_id.`
        : "";
    return textResult({
      text: `Added ${created} new meal${created === 1 ? "" : "s"}. ${alreadySaved} meal${alreadySaved === 1 ? " was" : "s were"} already saved.${warning}`,
      payload: {
        status: "batch_processed",
        created_count: created,
        already_exists_count: alreadySaved,
        meals: results.map(({ created: isNew, entry, photoStatus }) =>
          mealResultPayload({
            status: isNew ? "created" : "already_exists",
            entry,
            photoStatus,
          }),
        ),
        daily_totals: today.skipped
          ? { date: today.date, skipped: true }
          : {
              date: today.date,
              kcal: today.calories,
              protein: today.proteinG,
              meal_count: today.mealCount,
            },
      },
    });
  };

  const updateMeal: ToolCall = async ({ ownerKey, args }) => {
    const correction = parseMealCorrection(args);
    const existing = await logic.entries.findByRequestId({
      ownerKey,
      requestId: correction.requestId,
    });
    if (!existing || existing.meal.status !== "complete") {
      return toolErrorResult(
        "not_found",
        "A completed meal with this request_id was not found.",
      );
    }
    const {
      entry: { meal, items },
    } = await logic.entries.update({
      ownerKey,
      id: existing.meal.id,
      expectedUpdatedAt: existing.meal.updatedAt,
      patch: entryPatchOf({ existing, correction: correction.patch }),
      photo: null,
    });
    return textResult({
      text: "Updated the saved meal. See the structured data for its current values.",
      payload: {
        status: "updated",
        meal_id: meal.id,
        request_id: meal.externalRequestId ?? correction.requestId,
        name: meal.caption,
        kcal: meal.totalCalories,
        protein: meal.totalProteinG,
        carbs: meal.totalCarbsG,
        fat: meal.totalFatG,
        eaten_at: new Date(meal.consumedAt).toISOString(),
        has_image: Boolean(meal.photoKey),
        items: items.map((item) => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          kcal: item.calories,
          protein: item.proteinG,
          carbs: item.carbsG,
          fat: item.fatG,
          nutrients: Object.fromEntries(
            NUTRIENT_KEYS.map((key) => [key, item[key] ?? null]),
          ),
          sourceFormAmounts: Object.fromEntries(
            NUTRIENT_UPPER_LIMIT_KEYS.map((key) => [key, item[key] ?? null]),
          ),
        })),
      },
    });
  };

  const getNutritionHistory: ToolCall = async ({ ownerKey, args }) => {
    const input = parseNutritionHistoryInput(args);
    const page = await logic.entryReads.historyPage({
      ownerKey,
      startDate: input.startDate,
      endDate: input.endDate,
      pageSize: input.pageSize,
      cursor: input.cursor,
      timeZone: await timeZoneOf(ownerKey),
    });
    const payload = historyPayload({ input, page });
    const plans =
      input.cursor === null
        ? await logic.plannedEntries.list({
            ownerKey,
            startDate: input.startDate,
            endDate: input.endDate,
          })
        : undefined;
    return textResult({
      text: `Returned ${payload.meals.length} completed meals. See the structured data for items and nutrients.`,
      payload: plans
        ? { ...payload, planned_meals: plans.map(planPayload) }
        : payload,
    });
  };

  const getNutritionSummary: ToolCall = async ({ ownerKey, args }) => {
    const range = parseNutritionSummaryInput(args);
    const settings = await logic.settings.read({ ownerKey });
    const [{ timeZone, days }, goalChanges, plans, cheatDays, goals] =
      await Promise.all([
        logic.entryReads.nutritionDays({
          ownerKey,
          startDate: range.startDate,
          endDate: range.endDate,
          dayCount: range.dayCount,
          timeZone: settings?.timezone,
        }),
        logic.settings.goalChanges({ ownerKey }),
        logic.plannedEntries.list({
          ownerKey,
          startDate: range.startDate,
          endDate: range.endDate,
        }),
        logic.cheatDays.range({
          ownerKey,
          from: range.startDate,
          to: range.endDate,
        }),
        logic.settings.dailyGoals({ ownerKey }),
      ]);
    const calorieTargets = new Map(
      calorieTargetsOfDays({
        dates: days.map((day) => day.date),
        dailyGoal: goals.calories,
        cheatDays,
      }).map((target) => [target.date, target]),
    );
    const proteinToday =
      normaliseProteinGoalMode(settings?.proteinGoalMode) === "gramsPerKg"
        ? await proteinGoalOfDay({
            logic,
            ownerKey,
            date: (await logic.entryReads.today({ ownerKey, timeZone })).date,
            goals,
          })
        : null;
    return textResult({
      text: `Returned nutrition totals for ${days.length} dates in ${timeZone}. Current targets apply to current settings only; see goalChanges for recorded goal changes.`,
      payload: summaryPayload({
        range,
        timeZone,
        days: days.map((day) => ({
          ...day,
          calorieTarget:
            calorieTargets.get(day.date)?.targetKcal ?? goals.calories,
          cheatDay: calorieTargets.get(day.date)?.cheatDay ?? false,
          ...plannedDay({
            eaten: day.totals,
            plans: plans.filter((plan) => plan.date === day.date),
          }),
        })),
        settings,
        goalChanges,
        proteinToday,
      }),
    });
  };

  const getWeightHistory: ToolCall = async ({ ownerKey, args }) => {
    const range = parseWeightHistoryInput(args);
    const [weights, firstWeightDate] = await Promise.all([
      logic.weights.range({
        ownerKey,
        from: range.startDate,
        to: range.endDate,
      }),
      logic.weights.firstDate({ ownerKey }),
    ]);
    return textResult({
      text: `Returned ${weights.length} weights in kilograms, oldest first.`,
      payload: weightsPayload({ range, firstWeightDate, weights }),
    });
  };

  const planned = createPlannedToolCalls({ logic });
  const manageCheatDay = createCheatDayToolCalls({ logic });
  const plannedFailure =
    "The planned meal request could not be completed. Check Calocount before retrying.";
  const tools = new Map<string, { run: ToolCall; failure: string }>([
    [
      "add_meals",
      {
        run: addMeals,
        failure:
          "The meal request could not be completed. Check Calocount before retrying.",
      },
    ],
    [
      "update_meal",
      {
        run: updateMeal,
        failure:
          "The meal request could not be completed. Check Calocount before retrying.",
      },
    ],
    [
      "get_nutrition_history",
      {
        run: getNutritionHistory,
        failure: "Calocount could not read the requested nutrition data.",
      },
    ],
    [
      "get_nutrition_summary",
      {
        run: getNutritionSummary,
        failure: "Calocount could not read the requested nutrition data.",
      },
    ],
    [
      "list_saved_entries",
      {
        run: plannedTool(planned.listSavedEntries),
        failure: "Calocount could not read the saved entries.",
      },
    ],
    [
      "plan_meals",
      { run: plannedTool(planned.planMeals), failure: plannedFailure },
    ],
    [
      "manage_planned_meal",
      { run: plannedTool(planned.managePlannedMeal), failure: plannedFailure },
    ],
    [
      "manage_cheat_day",
      {
        run: plannedTool(manageCheatDay),
        failure:
          "The cheat day request could not be completed. Check Calocount before retrying.",
      },
    ],
    [
      "get_weight_history",
      {
        run: getWeightHistory,
        failure: "Calocount could not read the requested nutrition data.",
      },
    ],
  ]);
  const WRITE_TOOLS = new Set([
    "add_meals",
    "update_meal",
    "plan_meals",
    "manage_planned_meal",
    "manage_cheat_day",
  ]);

  /**
   * The partner profile is a second log with its own data key. The tools do
   * not see the `profile` argument, and a result names the profile that it used.
   */
  async function callOnProfile({
    accountKey,
    name,
    args,
  }: {
    accountKey: string;
    name: string;
    args: JsonObject;
  }): Promise<ToolCallResult | null> {
    const tool = tools.get(name);
    if (!tool) {
      return null;
    }
    const { profile = "owner", ...toolArguments } = args;
    if (!isProfile(profile)) {
      return toolErrorResult(
        "invalid_profile",
        "profile must be owner or partner.",
      );
    }
    let ownerKey: string | null;
    try {
      ownerKey = await resolveOwnerKey({ accountKey, profile });
    } catch (error) {
      services.logger.error("MCP profile check failed", { error });
      return toolErrorResult(
        "internal_error",
        "Calocount could not read the profile. Try again later.",
      );
    }
    if (!ownerKey) {
      return toolErrorResult(
        "profile_off",
        "The partner profile is off. The owner can turn it on in Calocount settings.",
      );
    }
    let result: ToolCallResult;
    try {
      result = await tool.run({ ownerKey, args: toolArguments });
    } catch (error) {
      if (error instanceof AppError && error.code === "CONFLICT") {
        return toolErrorResult("meal_changed", error.message);
      }
      if (
        error instanceof McpToolError ||
        error instanceof ExternalPhotoError
      ) {
        return toolErrorResult(error.code, error.message);
      }
      services.logger.error("MCP tool failed", { tool: name, error });
      return toolErrorResult(
        WRITE_TOOLS.has(name) ? "internal_error" : "nutrition_read_failed",
        tool.failure,
      );
    }
    if (result.isError) {
      return result;
    }
    return {
      ...result,
      content: result.content.map((part) =>
        profile === "partner"
          ? { ...part, text: `Partner profile. ${part.text}` }
          : part,
      ),
      structuredContent: {
        ...(result.structuredContent as JsonObject),
        profile,
      },
    };
  }

  async function resolveOwnerKey({
    accountKey,
    profile,
  }: {
    accountKey: string;
    profile: Profile;
  }): Promise<string | null> {
    if (profile === "owner") {
      return accountKey;
    }
    const settings = await logic.settings.read({ ownerKey: accountKey });
    return settings?.partnerProfileEnabled === 1
      ? profileDataKey({ accountKey, profile })
      : null;
  }

  return {
    call:
      ({ accountKey }) =>
      ({ name, arguments: args }) =>
        callOnProfile({ accountKey, name, args }),
  };
}
