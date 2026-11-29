import {
  isDateKey,
  isValidTimeZone,
} from "@app/common/features/core/utils/logical-date";
import { z } from "zod";
import {
  copySchema,
  entryInputSchema,
  idParamSchema,
} from "./entry-schemas.js";

const date = z.string().refine(isDateKey, "Choose a valid date.");
const timezone = z.string().refine(isValidTimeZone, "Choose a valid timezone.");
const revision = z.number().int().min(1);
const entry = entryInputSchema.pick({
  caption: true,
  mealType: true,
  items: true,
});
const { id } = idParamSchema.shape;

export const plannedDateQuery = z.object({ date });

export const createPlansSchema = z.union([
  z.strictObject({ date, timezone, savedEntryIds: z.array(id).min(1).max(20) }),
  z.strictObject({ date, timezone, mealId: id }),
  z.strictObject({ date, timezone, entry }),
]);

export const consumePlanSchema = copySchema.extend({ revision, timezone });
export const updatePlanSchema = entry.extend({
  revision,
  timezone,
  date: date.optional(),
});
