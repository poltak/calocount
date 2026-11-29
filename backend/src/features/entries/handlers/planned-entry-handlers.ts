import { Hono } from "hono";
import { validator } from "../../core/handlers/validator.js";
import type { BackendLogic } from "../../core/types.js";
import { serialiseEntry } from "../utils/entry-rows.js";
import { idParamSchema } from "./entry-schemas.js";
import {
  consumePlanSchema,
  createPlansSchema,
  plannedDateQuery,
  updatePlanSchema,
} from "./planned-entry-schemas.js";
import type { SessionEnvironment } from "./types.js";

export function createPlannedEntryHandlers({
  logic,
}: {
  logic: Pick<BackendLogic, "plannedEntries">;
}) {
  return new Hono<SessionEnvironment>()
    .get("/", validator("query", plannedDateQuery), async (context) => {
      const { date } = context.req.valid("query");
      const plans = await logic.plannedEntries.list({
        ownerKey: context.get("session").ownerKey,
        startDate: date,
        endDate: date,
      });
      return context.json({ plans }, 200);
    })
    .post("/", validator("json", createPlansSchema), async (context) => {
      const body = context.req.valid("json");
      const sources =
        "savedEntryIds" in body
          ? body.savedEntryIds.map((savedEntryId) => ({ savedEntryId }))
          : "mealId" in body
            ? [{ mealId: body.mealId }]
            : [{ entry: body.entry }];
      const plans = await logic.plannedEntries.create({
        ownerKey: context.get("session").ownerKey,
        date: body.date,
        timeZone: body.timezone,
        sources,
      });
      return context.json({ plans }, 201);
    })
    .post(
      "/:id/consume",
      validator("param", idParamSchema),
      validator("json", consumePlanSchema),
      async (context) => {
        const { revision, timezone, consumedAt } = context.req.valid("json");
        const entry = await logic.plannedEntries.consume({
          ...context.req.valid("param"),
          ownerKey: context.get("session").ownerKey,
          revision,
          timeZone: timezone,
          consumedAt,
        });
        return context.json({ entry: serialiseEntry(entry) }, 201);
      },
    )
    .patch(
      "/:id",
      validator("param", idParamSchema),
      validator("json", updatePlanSchema),
      async (context) => {
        const { revision, timezone, ...patch } = context.req.valid("json");
        const plan = await logic.plannedEntries.update({
          ...context.req.valid("param"),
          ownerKey: context.get("session").ownerKey,
          revision,
          timeZone: timezone,
          patch,
        });
        return context.json({ plan }, 200);
      },
    )
    .delete("/:id", validator("param", idParamSchema), async (context) => {
      const { id } = context.req.valid("param");
      await logic.plannedEntries.remove({
        ownerKey: context.get("session").ownerKey,
        id,
      });
      return context.json({ deleted: true as const, planId: id }, 200);
    });
}
