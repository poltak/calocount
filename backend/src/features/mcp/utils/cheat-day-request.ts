import { isDateKey } from "@app/common/features/core/utils/logical-date";
import { CALORIE_TARGET_MAX } from "@app/common/features/goals/utils/daily-targets";
import { hasOnlyKeys, type JsonObject } from "./json-object.js";
import { McpToolError } from "./mcp-tool-error.js";

/** The call of `manage_cheat_day`. Nothing is saved when one field is wrong. */
export function parseManageCheatDay(args: JsonObject) {
  if (!hasOnlyKeys(args, ["action", "date", "calorie_target"])) {
    throw new McpToolError(
      "invalid_arguments",
      "Provide only action, date, calorie_target and profile.",
    );
  }
  const { action, date, calorie_target: target } = args;
  if (action !== "set" && action !== "clear") {
    throw new McpToolError("invalid_field", "action must be set or clear.");
  }
  if (typeof date !== "string" || !isDateKey(date)) {
    throw new McpToolError(
      "invalid_date",
      "date must be a real date in YYYY-MM-DD format.",
    );
  }
  if (action === "clear") {
    if (target !== undefined) {
      throw new McpToolError(
        "invalid_field",
        "calorie_target is not used by clear.",
      );
    }
    return { action: "clear" as const, date };
  }
  if (target === undefined) {
    throw new McpToolError(
      "missing_field",
      "calorie_target is required for set.",
    );
  }
  if (
    typeof target !== "number" ||
    !Number.isFinite(target) ||
    target < 0 ||
    target > CALORIE_TARGET_MAX
  ) {
    throw new McpToolError(
      "invalid_field",
      `calorie_target must be a number from 0 to ${CALORIE_TARGET_MAX}.`,
    );
  }
  return {
    action: "set" as const,
    date,
    calorieTarget: Math.round(target),
  };
}
