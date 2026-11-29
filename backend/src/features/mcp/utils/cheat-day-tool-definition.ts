import { CALORIE_TARGET_MAX } from "@app/common/features/goals/utils/daily-targets";
import { SECURITY_SCHEMES, toolErrorOutput } from "./tool-schema-parts.js";

export const MANAGE_CHEAT_DAY_TOOL = {
  name: "manage_cheat_day",
  title: "Mark or unmark a cheat day",
  description:
    "Use set when the owner asks to mark a date as a cheat day with its own calorie target. Set on a cheat day changes its target. Use clear when the owner asks to unmark it; the date then uses the daily calorie goal. Calories only; protein targets do not change. Returns the calorie target of the date after the change.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["set", "clear"] },
      date: {
        type: "string",
        format: "date",
        description:
          "The date (YYYY-MM-DD) in the account's saved timezone. Any date can be a cheat day.",
      },
      calorie_target: {
        type: "number",
        minimum: 0,
        maximum: CALORIE_TARGET_MAX,
        description:
          "Required for set. Not used by clear. The calorie target of the date in kcal. It is rounded to a whole number.",
      },
    },
    required: ["action", "date"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    oneOf: [
      {
        type: "object",
        properties: {
          date: { type: "string", format: "date" },
          calorie_target: {
            type: "number",
            description:
              "The calorie target of the date after the change: its cheat-day target, or the daily calorie goal.",
          },
          cheat_day: { type: "boolean" },
        },
        required: ["date", "calorie_target", "cheat_day"],
        additionalProperties: false,
      },
      toolErrorOutput,
    ],
  },
  securitySchemes: SECURITY_SCHEMES,
  _meta: { securitySchemes: SECURITY_SCHEMES },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: false,
    idempotentHint: true,
  },
} as const;
