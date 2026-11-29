import { isDateKey } from "@app/common/features/core/utils/logical-date";
import type { EntryItemInput } from "../../entries/types.js";
import { hasOnlyKeys, isObject, type JsonObject } from "./json-object.js";
import { MAX_BATCH_MEALS, MAX_NAME_LENGTH } from "./limits.js";
import {
  parseIsoDatetime,
  parseMealValues,
  parseRequestId,
} from "./meal-request.js";
import { McpToolError } from "./mcp-tool-error.js";

const MAX_ID_LENGTH = 120;
const MAX_MEAL_TYPE_LENGTH = 50;
const MEAL_VALUE_KEYS = [
  "name",
  "kcal",
  "protein",
  "carbs",
  "fat",
  "nutrients",
] as const;

type PlanSource = { requestId: string } & (
  | { savedEntryId: string }
  | { mealId: string }
  | {
      entry: {
        caption: string;
        mealType: string | null;
        items: EntryItemInput[];
      };
    }
);

function invalid(field: string, detail: string): never {
  throw new McpToolError("invalid_field", `${field} ${detail}.`);
}

function parseDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !isDateKey(value)) {
    throw new McpToolError(
      "invalid_date",
      `${field} must be a real date in YYYY-MM-DD format.`,
    );
  }
  return value;
}

function parseText({
  value,
  field,
  max,
}: {
  value: unknown;
  field: string;
  max: number;
}): string {
  if (typeof value !== "string" || !value.trim()) {
    invalid(field, "must be a non-empty string");
  }
  const text = value.trim();
  if (text.length > max) {
    invalid(field, `must be at most ${max} characters`);
  }
  return text;
}

/** The one item that a meal of an agent becomes, as `add_meals` makes it. */
function itemOfMeal(values: ReturnType<typeof parseMealValues>) {
  const { name, kcal, protein, carbs, fat, nutrients } = values;
  return {
    name,
    quantity: 1,
    unit: "serving",
    calories: kcal,
    proteinG: protein,
    carbsG: carbs,
    fatG: fat,
    source: "chatgpt",
    ...nutrients,
  } satisfies EntryItemInput;
}

function parseMealType(value: unknown, field: string): string {
  return parseText({ value, field, max: MAX_MEAL_TYPE_LENGTH });
}

/** The replacement meal of `manage_planned_meal`: the values of one `add_meals` meal. */
function parseReplacement(value: unknown) {
  if (!isObject(value) || !hasOnlyKeys(value, MEAL_VALUE_KEYS)) {
    invalid(
      "meal",
      `must be an object with only ${MEAL_VALUE_KEYS.join(", ")}`,
    );
  }
  return itemOfMeal(parseMealValues(value));
}

function parseSource(meal: unknown, index: number): PlanSource {
  const field = `meals[${index}]`;
  if (!isObject(meal)) {
    invalid(field, "must be an object");
  }
  const requestId = parseRequestId(meal["request_id"]);
  const { saved_entry_id: savedEntryId, meal_id: mealId } = meal;
  const estimate = MEAL_VALUE_KEYS.some((key) => key in meal);
  const sourceCount = [savedEntryId, mealId, estimate || undefined].filter(
    (source) => source !== undefined,
  ).length;
  if (sourceCount !== 1) {
    invalid(
      field,
      "needs exactly one of saved_entry_id, meal_id, or the values of a meal (name, kcal, protein, carbs, fat)",
    );
  }
  if (savedEntryId !== undefined || mealId !== undefined) {
    if (!hasOnlyKeys(meal, ["request_id", "saved_entry_id", "meal_id"])) {
      invalid(field, "has fields that its source does not use");
    }
    return savedEntryId === undefined
      ? {
          requestId,
          mealId: parseText({
            value: mealId,
            field: `${field}.meal_id`,
            max: MAX_ID_LENGTH,
          }),
        }
      : {
          requestId,
          savedEntryId: parseText({
            value: savedEntryId,
            field: `${field}.saved_entry_id`,
            max: MAX_ID_LENGTH,
          }),
        };
  }
  if (!hasOnlyKeys(meal, ["request_id", "meal_type", ...MEAL_VALUE_KEYS])) {
    invalid(field, "has an unsupported field");
  }
  const values = parseMealValues(meal);
  return {
    requestId,
    entry: {
      caption: values.name,
      mealType:
        meal["meal_type"] === undefined
          ? null
          : parseMealType(meal["meal_type"], `${field}.meal_type`),
      items: [itemOfMeal(values)],
    },
  };
}

/** The date and the meals of a `plan_meals` call. Nothing is saved when one field is wrong. */
export function parsePlanMeals(args: JsonObject) {
  if (!hasOnlyKeys(args, ["date", "meals"])) {
    throw new McpToolError(
      "invalid_arguments",
      "Provide only date, meals and profile.",
    );
  }
  const date = parseDate(args["date"], "date");
  const meals = args["meals"];
  if (!Array.isArray(meals)) {
    invalid("meals", "must be an array of meal objects");
  }
  if (meals.length < 1 || meals.length > MAX_BATCH_MEALS) {
    invalid("meals", `must contain from 1 to ${MAX_BATCH_MEALS} meals`);
  }
  const requestIds = new Set<string>();
  const sources = meals.map((meal: unknown, index) => {
    const source = parseSource(meal, index);
    if (requestIds.has(source.requestId)) {
      invalid(`meals[${index}].request_id`, "must be unique within the batch");
    }
    requestIds.add(source.requestId);
    return source;
  });
  return { date, sources };
}

/** The call of `manage_planned_meal`. */
export function parseManagePlannedMeal(args: JsonObject) {
  if (
    !hasOnlyKeys(args, [
      "plan_id",
      "request_id",
      "action",
      "revision",
      "eaten_at",
      "date",
      "caption",
      "meal_type",
      "meal",
    ])
  ) {
    throw new McpToolError(
      "invalid_arguments",
      "Provide only plan_id or request_id, action, revision and the fields of the action.",
    );
  }
  const action = args["action"];
  if (action !== "consume" && action !== "update" && action !== "delete") {
    invalid("action", "must be consume, update or delete");
  }
  if ((args["plan_id"] === undefined) === (args["request_id"] === undefined)) {
    invalid("plan_id and request_id", "must have exactly one of them");
  }
  const target =
    args["plan_id"] === undefined
      ? { requestId: parseRequestId(args["request_id"]) }
      : {
          id: parseText({
            value: args["plan_id"],
            field: "plan_id",
            max: MAX_ID_LENGTH,
          }),
        };
  const allowed: readonly string[] = {
    consume: ["eaten_at", "meal"],
    update: ["date", "caption", "meal_type", "meal"],
    delete: [],
  }[action];
  for (const key of ["eaten_at", "date", "caption", "meal_type", "meal"]) {
    if (args[key] !== undefined && !allowed.includes(key)) {
      invalid(key, `is not used by ${action}`);
    }
  }
  if (action === "delete") {
    if (args["revision"] !== undefined) {
      invalid("revision", "is not used by delete");
    }
    return { action: "delete" as const, target };
  }
  const revision = args["revision"];
  if (
    typeof revision !== "number" ||
    !Number.isInteger(revision) ||
    revision < 1
  ) {
    throw new McpToolError(
      "missing_field",
      "revision is required. Get it from planned_meals in get_nutrition_history.",
    );
  }
  const meal =
    args["meal"] === undefined ? undefined : parseReplacement(args["meal"]);
  if (action === "consume") {
    const eatenAt = args["eaten_at"];
    return {
      action: "consume" as const,
      target,
      revision,
      items: meal && [meal],
      consumedAt:
        eatenAt === undefined
          ? undefined
          : parseIsoDatetime(
              typeof eatenAt === "string" ? eatenAt : "",
              "eaten_at",
            ),
    };
  }
  const patch = {
    date:
      args["date"] === undefined ? undefined : parseDate(args["date"], "date"),
    caption:
      args["caption"] === undefined
        ? undefined
        : parseText({
            value: args["caption"],
            field: "caption",
            max: MAX_NAME_LENGTH,
          }),
    mealType:
      args["meal_type"] === undefined
        ? undefined
        : parseMealType(args["meal_type"], "meal_type"),
    items: meal && [meal],
  };
  if (Object.values(patch).every((value) => value === undefined)) {
    invalid("update", "needs at least one of date, caption, meal_type, meal");
  }
  return { action: "update" as const, target, revision, patch };
}
