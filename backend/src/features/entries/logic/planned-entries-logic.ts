import { Logic } from "@app/common/features/core/logic/logic";
import {
  isValidTimeZone,
  shiftDateKey,
  zonedCalendar,
} from "@app/common/features/core/utils/logical-date";
import { AppError } from "../../core/errors/app-error.js";
import type {
  BackendAtomicProps,
  BackendLogicProps,
} from "../../core/logic/types.js";
import type { PlannedEntryRow, PlanRevision } from "../storage/types.js";
import type { EntryInput, EntryItemInput } from "../types.js";
import {
  buildEntryRows,
  readSnapshot,
  snapshotOf,
  snapshotTotals,
  type EntrySnapshot,
} from "../utils/entry-rows.js";
import { newId } from "../utils/ids.js";

type PlannedEntriesProps = BackendLogicProps<"entries", "clock"> &
  BackendAtomicProps;

type PlanEntryInput = Pick<EntryInput, "caption" | "mealType" | "items">;
type PlanSource = (
  | { savedEntryId: string; mealId?: never; entry?: never }
  | { mealId: string; savedEntryId?: never; entry?: never }
  | { entry: PlanEntryInput; savedEntryId?: never; mealId?: never }
) & { requestId?: string };

const PLAN_NOT_FOUND = {
  code: "NOT_FOUND",
  message: "Planned entry not found.",
} as const;
const PLAN_CHANGED = {
  code: "CONFLICT",
  message: "The planned entry changed. Reload it and try again.",
} as const;

function todayIn({ now, timeZone }: { now: number; timeZone: string }) {
  if (!isValidTimeZone(timeZone)) {
    throw new AppError({
      code: "INVALID_REQUEST",
      message: "Choose a valid timezone.",
    });
  }
  return zonedCalendar(timeZone).dateKey(now);
}

function checkPlanDate({ date, today }: { date: string; today: string }) {
  if (date !== today && date !== shiftDateKey(today, 1)) {
    throw new AppError({
      code: "INVALID_REQUEST",
      message: "Choose today or tomorrow for a planned entry.",
    });
  }
}

function snapshotItems(items: EntryItemInput[]) {
  return items.map(({ id, ...item }) => {
    void id;
    return item;
  });
}

function snapshotFields(snapshot: EntrySnapshot) {
  const totals = snapshotTotals(snapshot.items);
  return {
    snapshotJson: JSON.stringify(snapshot),
    caption: snapshot.caption,
    mealType: snapshot.mealType,
    totalCalories: totals.calories,
    totalProteinG: totals.proteinG,
    totalCarbsG: totals.carbsG,
    totalFatG: totals.fatG,
  };
}

function serialisePlan(row: PlannedEntryRow, snapshot: EntrySnapshot) {
  return {
    id: row.id,
    date: row.logicalDate,
    caption: row.caption,
    mealType: row.mealType,
    totalCalories: row.totalCalories,
    totalProteinG: row.totalProteinG,
    totalCarbsG: row.totalCarbsG,
    totalFatG: row.totalFatG,
    items: snapshot.items,
    savedEntryId: row.savedEntryId,
    requestId: row.requestId,
    revision: row.revision,
    createdAt: row.createdAt,
  };
}

export class PlannedEntriesLogic extends Logic<
  PlannedEntriesProps,
  Record<string, never>
> {
  constructor(deps: PlannedEntriesProps) {
    super({ deps, initialState: {} });
  }

  async list(range: { ownerKey: string; startDate: string; endDate: string }) {
    const rows = await this.deps.storage.entries.listPlannedEntries(range);
    return rows.flatMap((row) => {
      const snapshot = readSnapshot(row);
      return snapshot ? [serialisePlan(row, snapshot)] : [];
    });
  }

  /** One plan by its ID, or by the request ID of the agent that made it. */
  async find({
    ownerKey,
    ...key
  }: { ownerKey: string } & (
    { id: string; requestId?: never } | { requestId: string; id?: never }
  )) {
    const { entries } = this.deps.storage;
    const row =
      key.id === undefined
        ? await entries.findPlannedEntryByRequestId({
            ownerKey,
            requestId: key.requestId,
          })
        : await entries.findPlannedEntry({ ownerKey, id: key.id });
    const snapshot = row && readSnapshot(row);
    return row && snapshot ? serialisePlan(row, snapshot) : undefined;
  }

  async create({
    ownerKey,
    timeZone,
    date,
    sources,
  }: {
    ownerKey: string;
    timeZone: string;
    date: string;
    sources: PlanSource[];
  }) {
    const { storage, atomic, services } = this.deps;
    const timestamp = services.clock.now();
    checkPlanDate({ date, today: todayIn({ now: timestamp, timeZone }) });
    const rows: PlannedEntryRow[] = [];
    const inserts: PlannedEntryRow[] = [];
    const byRequest = new Map<string, PlannedEntryRow>();
    for (const source of sources) {
      const { requestId } = source;
      const existing =
        requestId === undefined
          ? undefined
          : (byRequest.get(requestId) ??
            (await storage.entries.findPlannedEntryByRequestId({
              ownerKey,
              requestId,
            })));
      if (existing) {
        rows.push(existing);
        continue;
      }
      const snapshot = await this.readSource({ ownerKey, source });
      const row = {
        ...snapshotFields(snapshot),
        id: newId("plan"),
        ownerKey,
        logicalDate: date,
        savedEntryId: source.savedEntryId ?? null,
        requestId: requestId ?? null,
        revision: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      if (requestId !== undefined) {
        byRequest.set(requestId, row);
      }
      rows.push(row);
      inserts.push(row);
    }

    await atomic((planning) =>
      inserts.map((row) => planning.entries.planInsertPlannedEntry(row)),
    );
    return Promise.all(
      rows.map(async (row) => {
        // Another request may have inserted the same request ID first.
        const saved =
          row.requestId === null
            ? row
            : await storage.entries.findPlannedEntryByRequestId({
                ownerKey,
                requestId: row.requestId,
              });
        const snapshot = saved && readSnapshot(saved);
        if (!saved || !snapshot) {
          throw new AppError(PLAN_NOT_FOUND);
        }
        return serialisePlan(saved, snapshot);
      }),
    );
  }

  private async readSource({
    ownerKey,
    source,
  }: {
    ownerKey: string;
    source: PlanSource;
  }): Promise<EntrySnapshot> {
    const { entries } = this.deps.storage;
    if (source.savedEntryId !== undefined) {
      const row = await entries.findSavedEntry({
        ownerKey,
        id: source.savedEntryId,
      });
      const snapshot = row && readSnapshot(row);
      if (!snapshot) {
        throw new AppError({
          code: "NOT_FOUND",
          message: "Saved entry not found.",
        });
      }
      return { ...snapshot, items: snapshotItems(snapshot.items) };
    }
    if (source.mealId !== undefined) {
      const entry = await entries.findEntry({ ownerKey, id: source.mealId });
      if (!entry) {
        throw new AppError({ code: "NOT_FOUND", message: "Entry not found." });
      }
      return snapshotOf(entry);
    }
    return {
      caption: source.entry.caption ?? "",
      mealType: source.entry.mealType ?? null,
      items: snapshotItems(source.entry.items ?? []),
      confidence: null,
      assumptions: [],
      notes: null,
    };
  }

  async consume({
    ownerKey,
    id,
    revision,
    timeZone,
    consumedAt,
    items,
  }: PlanRevision & {
    timeZone: string;
    consumedAt?: number | undefined;
    items?: EntryItemInput[];
  }) {
    const { storage, atomic, services } = this.deps;
    const mealId = `meal_plan_${id}`;
    const plan = { ownerKey, id, revision };
    const row = await storage.entries.findPlannedEntry(plan);
    if (row) {
      if (row.revision !== revision) {
        throw new AppError(PLAN_CHANGED);
      }
      const snapshot = readSnapshot(row);
      if (!snapshot) {
        throw new AppError(PLAN_NOT_FOUND);
      }
      const now = services.clock.now();
      if (consumedAt === undefined) {
        if (row.logicalDate !== todayIn({ now, timeZone })) {
          throw new AppError({
            code: "INVALID_REQUEST",
            message: "Enter the time you ate the meal.",
          });
        }
        consumedAt = now;
      }
      if (consumedAt > now) {
        throw new AppError({
          code: "INVALID_REQUEST",
          message: "Choose a time at or before now.",
        });
      }
      const rows = buildEntryRows({
        ownerKey,
        timestamp: now,
        input: {
          ...snapshot,
          id: mealId,
          items: snapshotItems(items ?? snapshot.items),
          consumedAt,
          source: "planned-entry",
          savedEntryId: row.savedEntryId,
        },
      });
      await atomic((planning) =>
        planning.entries.planConsumePlannedEntry({ plan, ...rows }),
      );
      if (await storage.entries.findPlannedEntry(plan)) {
        throw new AppError(PLAN_CHANGED);
      }
    }
    const meal = await storage.entries.findEntry({ ownerKey, id: mealId });
    if (!meal || meal.meal.source !== "planned-entry") {
      throw new AppError(PLAN_NOT_FOUND);
    }
    return meal;
  }

  async update({
    ownerKey,
    id,
    revision,
    timeZone,
    patch,
  }: PlanRevision & {
    timeZone: string;
    patch: PlanEntryInput & { date?: string | undefined };
  }) {
    const { storage, atomic, services } = this.deps;
    const plan = { ownerKey, id, revision };
    const row = await storage.entries.findPlannedEntry(plan);
    const snapshot = row && readSnapshot(row);
    if (!row || !snapshot) {
      throw new AppError(PLAN_NOT_FOUND);
    }
    if (row.revision !== revision) {
      throw new AppError(PLAN_CHANGED);
    }
    const timestamp = services.clock.now();
    if (patch.date !== undefined) {
      checkPlanDate({
        date: patch.date,
        today: todayIn({ now: timestamp, timeZone }),
      });
    }
    const updatedSnapshot = {
      ...snapshot,
      caption: patch.caption ?? snapshot.caption,
      mealType:
        patch.mealType === undefined ? snapshot.mealType : patch.mealType,
      items:
        patch.items === undefined ? snapshot.items : snapshotItems(patch.items),
    };
    const fields =
      patch.items === undefined
        ? {
            snapshotJson: JSON.stringify(updatedSnapshot),
            caption: updatedSnapshot.caption,
            mealType: updatedSnapshot.mealType,
            totalCalories: row.totalCalories,
            totalProteinG: row.totalProteinG,
            totalCarbsG: row.totalCarbsG,
            totalFatG: row.totalFatG,
          }
        : snapshotFields(updatedSnapshot);
    const [result] = await atomic((planning) => [
      planning.entries.planUpdatePlannedEntry({
        ...plan,
        patch: {
          ...fields,
          logicalDate: patch.date ?? row.logicalDate,
          updatedAt: timestamp,
        },
      }),
    ]);
    const updated = result.rows[0];
    if (!updated) {
      throw new AppError(
        (await storage.entries.findPlannedEntry(plan))
          ? PLAN_CHANGED
          : PLAN_NOT_FOUND,
      );
    }
    return serialisePlan(updated, updatedSnapshot);
  }

  async remove(plan: Omit<PlanRevision, "revision">) {
    const [result] = await this.deps.atomic((planning) => [
      planning.entries.planDeletePlannedEntry(plan),
    ]);
    if (result.changes === 0) {
      throw new AppError(PLAN_NOT_FOUND);
    }
  }
}
