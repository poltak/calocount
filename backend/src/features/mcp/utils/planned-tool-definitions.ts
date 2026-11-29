import { MAX_BATCH_MEALS } from "./limits.js";
import { mealProperties } from "./meal-tool-definitions.js";
import {
  SECURITY_SCHEMES,
  dailyMacroSchema,
  nullableNumberSchema,
  nutrientValueOutputSchema,
  sourceFormValueOutputSchema,
  toolErrorOutput,
} from "./tool-schema-parts.js";

const { request_id, name, kcal, protein, carbs, fat, nutrients } =
  mealProperties;
const MEAL_VALUES = { name, kcal, protein, carbs, fat, nutrients };
const MEAL_VALUE_REQUIRED = ["name", "kcal", "protein", "carbs", "fat"];

const DATE_INPUT = {
  type: "string",
  format: "date",
  description:
    "Today or tomorrow (YYYY-MM-DD) in the account's saved timezone.",
};

const PLANNED_ITEM_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    quantity: { type: "number" },
    unit: { type: "string" },
    caloriesKcal: { type: "number" },
    proteinG: { type: "number" },
    carbsG: { type: "number" },
    fatG: { type: "number" },
    nutrients: nutrientValueOutputSchema,
    sourceFormAmounts: sourceFormValueOutputSchema,
  },
  required: [
    "name",
    "quantity",
    "unit",
    "caloriesKcal",
    "proteinG",
    "carbsG",
    "fatG",
    "nutrients",
    "sourceFormAmounts",
  ],
  additionalProperties: false,
};

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    plan_id: { type: "string" },
    request_id: { type: ["string", "null"], format: "uuid" },
    revision: { type: "integer", minimum: 1 },
    date: { type: "string", format: "date" },
    caption: { type: "string" },
    meal_type: { type: ["string", "null"] },
    totals: dailyMacroSchema,
    items: { type: "array", items: PLANNED_ITEM_SCHEMA },
  },
  required: [
    "plan_id",
    "request_id",
    "revision",
    "date",
    "caption",
    "meal_type",
    "totals",
    "items",
  ],
  additionalProperties: false,
};

const caloriesAndProtein = {
  type: "object",
  properties: {
    caloriesKcal: { type: "number" },
    proteinG: { type: "number" },
  },
  required: ["caloriesKcal", "proteinG"],
  additionalProperties: false,
};

/** What a day holds when planned meals count. */
export const PLANNED_DAY_SCHEMAS = {
  planned: {
    type: "object",
    description: "Meals planned for the day and not eaten yet.",
    properties: {
      mealCount: { type: "integer", minimum: 0 },
      totals: dailyMacroSchema,
    },
    required: ["mealCount", "totals"],
    additionalProperties: false,
  },
  projected: {
    ...dailyMacroSchema,
    description: "Eaten plus planned totals of the day.",
  },
};

const DAY_TOTALS_SCHEMA = {
  type: "object",
  properties: {
    date: { type: "string", format: "date" },
    eaten: caloriesAndProtein,
    planned: caloriesAndProtein,
    projected: caloriesAndProtein,
    goals: {
      type: "object",
      properties: {
        caloriesKcal: nullableNumberSchema,
        proteinG: nullableNumberSchema,
      },
      required: ["caloriesKcal", "proteinG"],
      additionalProperties: false,
    },
  },
  required: ["date", "eaten", "planned", "projected", "goals"],
  additionalProperties: false,
};

const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
  idempotentHint: true,
} as const;

export const LIST_SAVED_ENTRIES_TOOL = {
  name: "list_saved_entries",
  title: "List saved Calocount entries",
  description:
    "List the saved entries (meals the owner keeps to track again) with exact values. Use a saved_entry_id with plan_meals.",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    oneOf: [
      {
        type: "object",
        properties: {
          saved_entries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                saved_entry_id: { type: "string" },
                name: { type: "string" },
                caption: { type: "string" },
                meal_type: { type: ["string", "null"] },
                totals: dailyMacroSchema,
                items: { type: "array", items: PLANNED_ITEM_SCHEMA },
              },
              required: [
                "saved_entry_id",
                "name",
                "caption",
                "meal_type",
                "totals",
                "items",
              ],
              additionalProperties: false,
            },
          },
        },
        required: ["saved_entries"],
        additionalProperties: false,
      },
      toolErrorOutput,
    ],
  },
  securitySchemes: SECURITY_SCHEMES,
  _meta: { securitySchemes: SECURITY_SCHEMES },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
} as const;

export const PLAN_MEALS_TOOL = {
  name: "plan_meals",
  title: "Plan meals in Calocount",
  description:
    "Plan meals for today or tomorrow. A planned meal is not eaten and does not count as eaten. Each meal is a saved_entry_id, a meal_id from get_nutrition_history, or an estimate with the values of an add_meals meal (without eaten_at). Returns eaten, planned and projected day totals with the goals.",
  inputSchema: {
    type: "object",
    properties: {
      date: DATE_INPUT,
      meals: {
        type: "array",
        minItems: 1,
        maxItems: MAX_BATCH_MEALS,
        description:
          "Each meal needs its own request_id and exactly one source: saved_entry_id, meal_id, or name, kcal, protein, carbs, fat (and nutrients, meal_type).",
        items: {
          type: "object",
          properties: {
            request_id,
            saved_entry_id: {
              type: "string",
              description: "An ID from list_saved_entries.",
            },
            meal_id: {
              type: "string",
              description: "The ID of an eaten meal in get_nutrition_history.",
            },
            meal_type: { type: "string", maxLength: 50 },
            ...MEAL_VALUES,
          },
          required: ["request_id"],
          additionalProperties: false,
        },
      },
    },
    required: ["date", "meals"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    oneOf: [
      {
        type: "object",
        properties: {
          plans: { type: "array", items: PLAN_SCHEMA },
          day_totals: DAY_TOTALS_SCHEMA,
        },
        required: ["plans", "day_totals"],
        additionalProperties: false,
      },
      toolErrorOutput,
    ],
  },
  securitySchemes: SECURITY_SCHEMES,
  _meta: { securitySchemes: SECURITY_SCHEMES },
  annotations: WRITE_ANNOTATIONS,
} as const;

export const MANAGE_PLANNED_MEAL_TOOL = {
  name: "manage_planned_meal",
  title: "Eat, edit or delete a planned meal",
  description:
    "Use consume when the owner ate a planned meal; it logs the meal as eaten. Pass meal to log or plan other values, for example a different portion. Use update to change a plan, and delete to remove it. Read plan_id and revision from get_nutrition_history planned_meals. consume and update need revision.",
  inputSchema: {
    type: "object",
    properties: {
      plan_id: { type: "string" },
      request_id: {
        type: "string",
        format: "uuid",
        description: "The request_id of the plan, instead of plan_id.",
      },
      action: { type: "string", enum: ["consume", "update", "delete"] },
      revision: {
        type: "integer",
        minimum: 1,
        description: "The revision that you read. Not used by delete.",
      },
      eaten_at: {
        type: "string",
        format: "date-time",
        description:
          "consume only. ISO-8601 time with a timezone, not in the future. Needed when the plan is not for today.",
      },
      date: { ...DATE_INPUT, description: "update only. Today or tomorrow." },
      caption: { type: "string", minLength: 1, description: "update only." },
      meal_type: { type: "string", maxLength: 50, description: "update only." },
      meal: {
        type: "object",
        description:
          "Replaces all items of the plan with one item of these values.",
        properties: MEAL_VALUES,
        required: MEAL_VALUE_REQUIRED,
        additionalProperties: false,
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    oneOf: [
      {
        type: "object",
        properties: {
          meal_id: { type: "string" },
          eaten_at: { type: "string", format: "date-time" },
          plan: PLAN_SCHEMA,
          deleted: { type: "boolean", const: true },
          day_totals: DAY_TOTALS_SCHEMA,
        },
        required: ["day_totals"],
        additionalProperties: false,
      },
      toolErrorOutput,
    ],
  },
  securitySchemes: SECURITY_SCHEMES,
  _meta: { securitySchemes: SECURITY_SCHEMES },
  annotations: { ...WRITE_ANNOTATIONS, destructiveHint: true },
} as const;
