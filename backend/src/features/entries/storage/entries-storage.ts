import { sql } from "kysely";
import {
  planQuery,
  planWrite,
  type PlannedStatement,
} from "../../core/database/planned-statement.js";
import type { BackendStorageProps } from "../../core/storage/types.js";
import type {
  AiRunRow,
  MealWithItems,
  NewMealItem,
  NewMealLog,
  NewMealRevision,
  SavedEntryRow,
  PlannedEntryRow,
  PlannedEntryUpdate,
  PlanRevision,
} from "./types.js";

/** D1 allows 100 bound values in a statement, and the query of the items also binds the owner. */
const MEAL_ID_CHUNK_SIZE = 40;

/** The entries of the owner with their items, the revisions of their edits, and the saved entries. */
export class EntriesStorage {
  constructor(private readonly deps: BackendStorageProps) {}

  // ---------- Entries ----------

  async findEntry({
    ownerKey,
    id,
  }: {
    ownerKey: string;
    id: string;
  }): Promise<MealWithItems | undefined> {
    const { db } = this.deps;
    const meal = await db
      .selectFrom("mealLogs")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("id", "=", id)
      .executeTakeFirst();
    if (!meal) {
      return undefined;
    }
    const items = await db
      .selectFrom("mealItems")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("mealId", "=", id)
      // Items of one batch share a time, and `rowid` keeps the order that the owner typed.
      .orderBy("createdAt", "desc")
      .orderBy(sql`rowid`)
      .execute();
    return { meal, items };
  }

  async findEntryByRequestId({
    ownerKey,
    requestId,
  }: {
    ownerKey: string;
    requestId: string;
  }): Promise<MealWithItems | undefined> {
    const meal = await this.deps.db
      .selectFrom("mealLogs")
      .select("id")
      .where("ownerKey", "=", ownerKey)
      .where("externalRequestId", "=", requestId)
      .executeTakeFirst();
    return meal ? this.findEntry({ ownerKey, id: meal.id }) : undefined;
  }

  /** The entries that agents logged with these request IDs. An ID with no entry has no result. */
  async listEntriesByRequestIds({
    ownerKey,
    requestIds,
  }: {
    ownerKey: string;
    requestIds: string[];
  }): Promise<MealWithItems[]> {
    const meals = [];
    for (
      let start = 0;
      start < requestIds.length;
      start += MEAL_ID_CHUNK_SIZE
    ) {
      meals.push(
        ...(await this.deps.db
          .selectFrom("mealLogs")
          .selectAll()
          .where("ownerKey", "=", ownerKey)
          .where(
            "externalRequestId",
            "in",
            requestIds.slice(start, start + MEAL_ID_CHUNK_SIZE),
          )
          .execute()),
      );
    }
    return this.attachItems({ ownerKey, meals });
  }

  /**
   * One page of complete entries from `from` up to, not including, `to`,
   * newest first. The cursor is the last entry of the page before.
   */
  async listCompleteEntriesPage({
    ownerKey,
    from,
    to,
    limit,
    cursor,
  }: {
    ownerKey: string;
    from: number;
    to: number;
    limit: number;
    cursor: { consumedAt: number; id: string } | null;
  }): Promise<{ entries: MealWithItems[]; hasMore: boolean }> {
    let query = this.deps.db
      .selectFrom("mealLogs")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("status", "=", "complete")
      .where("consumedAt", ">=", from)
      .where("consumedAt", "<", to);
    if (cursor) {
      query = query.where((expression) =>
        expression.or([
          expression("consumedAt", "<", cursor.consumedAt),
          expression.and([
            expression("consumedAt", "=", cursor.consumedAt),
            expression("id", "<", cursor.id),
          ]),
        ]),
      );
    }
    const meals = await query
      .orderBy("consumedAt", "desc")
      .orderBy("id", "desc")
      .limit(limit + 1)
      .execute();
    return {
      entries: await this.attachItems({
        ownerKey,
        meals: meals.slice(0, limit),
      }),
      hasMore: meals.length > limit,
    };
  }

  // Keep the export order stable if someone adds a meal during the download.
  exportIds({ ownerKey }: { ownerKey: string }) {
    return this.deps.db
      .selectFrom("mealLogs")
      .select("id")
      .where("ownerKey", "=", ownerKey)
      .where("consumedAt", ">=", 0)
      .where("consumedAt", "<", Number.MAX_SAFE_INTEGER)
      .orderBy("consumedAt", "desc")
      .orderBy("id", "desc")
      .execute();
  }

  /** The entries from `from` up to, not including, `to`, newest first. */
  async listEntriesInRange({
    ownerKey,
    from,
    to,
    ids,
  }: {
    ownerKey: string;
    from: number;
    to: number;
    ids?: string[];
  }): Promise<MealWithItems[]> {
    const { db } = this.deps;
    // One JSON parameter keeps the page below the D1 parameter limit.
    const page = sql<string>`(select value from json_each(${JSON.stringify(ids)}))`;
    const [meals, items] = await Promise.all([
      db
        .selectFrom("mealLogs")
        .selectAll()
        .where("ownerKey", "=", ownerKey)
        .where("consumedAt", ">=", from)
        .where("consumedAt", "<", to)
        .$if(!!ids, (q) => q.where("id", "in", page))
        .orderBy("consumedAt", "desc")
        .orderBy("id", "desc")
        .execute(),
      db
        .selectFrom("mealItems")
        .innerJoin("mealLogs", "mealLogs.id", "mealItems.mealId")
        .selectAll("mealItems")
        .where("mealLogs.ownerKey", "=", ownerKey)
        .where("mealLogs.consumedAt", ">=", from)
        .where("mealLogs.consumedAt", "<", to)
        .$if(!!ids, (q) => q.where("mealItems.mealId", "in", page))
        .where("mealItems.ownerKey", "=", ownerKey)
        .orderBy("mealItems.createdAt", "desc")
        .orderBy(sql`meal_items.rowid`)
        .execute(),
    ]);
    const itemsByMeal = new Map<string, typeof items>();
    for (const item of items) {
      const group = itemsByMeal.get(item.mealId);
      if (group) {
        group.push(item);
      } else {
        itemsByMeal.set(item.mealId, [item]);
      }
    }
    return meals.map((meal) => ({
      meal,
      items: itemsByMeal.get(meal.id) ?? [],
    }));
  }

  /** The totals of the complete entries from `from` up to, not including, `to`, without their items. */
  listCompleteTotalsInRange({
    ownerKey,
    from,
    to,
  }: {
    ownerKey: string;
    from: number;
    to: number;
  }): Promise<
    Pick<
      MealWithItems["meal"],
      | "consumedAt"
      | "totalCalories"
      | "totalProteinG"
      | "totalCarbsG"
      | "totalFatG"
    >[]
  > {
    return this.deps.db
      .selectFrom("mealLogs")
      .select([
        "consumedAt",
        "totalCalories",
        "totalProteinG",
        "totalCarbsG",
        "totalFatG",
      ])
      .where("ownerKey", "=", ownerKey)
      .where("status", "=", "complete")
      .where("consumedAt", ">=", from)
      .where("consumedAt", "<", to)
      .execute();
  }

  /** The AI runs of the owner, newest first, for the export. */
  async listAiRuns({ ownerKey }: { ownerKey: string }): Promise<AiRunRow[]> {
    return this.deps.db
      .selectFrom("aiRuns")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .execute();
  }

  /** When the owner's earliest complete entry was eaten, or `undefined` for an owner without one. */
  async findFirstCompleteConsumedAt({
    ownerKey,
  }: {
    ownerKey: string;
  }): Promise<number | undefined> {
    const row = await this.deps.db
      .selectFrom("mealLogs")
      .select("consumedAt")
      .where("ownerKey", "=", ownerKey)
      .where("status", "=", "complete")
      .orderBy("consumedAt")
      .limit(1)
      .executeTakeFirst();
    return row?.consumedAt;
  }

  // A retry must leave the items alone even when an edit replaced every ID.
  planInsertExternalEntry({
    meal,
    items,
  }: {
    meal: NewMealLog;
    items: NewMealItem[];
  }): PlannedStatement<never>[] {
    const { db } = this.deps;
    return [
      planWrite(
        db
          .insertInto("mealLogs")
          .values(meal)
          .onConflict((conflict) =>
            conflict.column("externalRequestId").doNothing(),
          ),
      ),
      ...items.map((item) =>
        planWrite(
          db
            .insertInto("mealItems")
            // A duplicate parent changes zero rows. Each skipped item keeps that count at zero.
            .columns(Object.keys(item) as (keyof NewMealItem)[])
            .expression(
              sql`select ${sql.join(Object.values(item))} where changes() = 1`,
            ),
        ),
      ),
    ];
  }

  /** One statement for the entry and one for each item. D1 limits the values of a statement, so a multi-row insert of items does not fit. */
  planInsertEntry({
    meal,
    items,
  }: {
    meal: NewMealLog;
    items: NewMealItem[];
  }): PlannedStatement<never>[] {
    const { db } = this.deps;
    return [
      planQuery(db.insertInto("mealLogs").values(meal)),
      ...items.map((item) =>
        planQuery(db.insertInto("mealItems").values(item)),
      ),
    ];
  }

  // Each statement checks the original version. The last one advances it.
  planEdit({
    expectedUpdatedAt,
    changes,
    items,
    revision,
  }: {
    expectedUpdatedAt: number;
    changes: Partial<Omit<NewMealLog, "id" | "ownerKey" | "createdAt">>;
    items: NewMealItem[] | null;
    revision: NewMealRevision;
  }): PlannedStatement<never>[] {
    const { db } = this.deps;
    const { ownerKey, mealId } = revision;
    const current = db
      .selectFrom("mealLogs")
      .select("id")
      .where("ownerKey", "=", ownerKey)
      .where("id", "=", mealId)
      .where("updatedAt", "=", expectedUpdatedAt);
    const ifCurrent = (row: NewMealItem | NewMealRevision) =>
      sql`select ${sql.join(Object.values(row))} where exists ${current}`;
    return [
      planWrite(
        db
          .insertInto("mealRevisions")
          .columns(Object.keys(revision) as (keyof NewMealRevision)[])
          .expression(ifCurrent(revision)),
      ),
      ...(items
        ? [
            planWrite(
              db
                .deleteFrom("mealItems")
                .where("ownerKey", "=", ownerKey)
                .where("mealId", "=", mealId)
                .where((eb) => eb.exists(current)),
            ),
            ...items.map((item) =>
              planWrite(
                db
                  .insertInto("mealItems")
                  .columns(Object.keys(item) as (keyof NewMealItem)[])
                  .expression(ifCurrent(item)),
              ),
            ),
          ]
        : []),
      planWrite(
        db
          .updateTable("mealLogs")
          .set(changes)
          .where("ownerKey", "=", ownerKey)
          .where("id", "=", mealId)
          .where("updatedAt", "=", expectedUpdatedAt),
      ),
    ];
  }

  /** Delete an entry and the records of its analysis. The entry goes last, in case the tables get foreign keys. */
  planDeleteEntry({
    ownerKey,
    id,
  }: {
    ownerKey: string;
    id: string;
  }): PlannedStatement<never>[] {
    const { db } = this.deps;
    return [
      planWrite(
        db
          .deleteFrom("mealItems")
          .where("ownerKey", "=", ownerKey)
          .where("mealId", "=", id),
      ),
      planWrite(
        db
          .deleteFrom("analysisJobs")
          .where("ownerKey", "=", ownerKey)
          .where("mealId", "=", id),
      ),
      planWrite(
        db
          .deleteFrom("mealRevisions")
          .where("ownerKey", "=", ownerKey)
          .where("mealId", "=", id),
      ),
      planWrite(
        db
          .deleteFrom("aiRuns")
          .where("ownerKey", "=", ownerKey)
          .where("mealId", "=", id),
      ),
      planWrite(
        db
          .deleteFrom("mealLogs")
          .where("ownerKey", "=", ownerKey)
          .where("id", "=", id),
      ),
    ];
  }

  private async attachItems({
    ownerKey,
    meals,
  }: {
    ownerKey: string;
    meals: MealWithItems["meal"][];
  }): Promise<MealWithItems[]> {
    const itemsByMeal = new Map<string, MealWithItems["items"]>();
    for (let start = 0; start < meals.length; start += MEAL_ID_CHUNK_SIZE) {
      const items = await this.deps.db
        .selectFrom("mealItems")
        .selectAll()
        .where("ownerKey", "=", ownerKey)
        .where(
          "mealId",
          "in",
          meals.slice(start, start + MEAL_ID_CHUNK_SIZE).map(({ id }) => id),
        )
        .orderBy("createdAt", "desc")
        .orderBy(sql`rowid`)
        .execute();
      for (const item of items) {
        const group = itemsByMeal.get(item.mealId);
        if (group) {
          group.push(item);
        } else {
          itemsByMeal.set(item.mealId, [item]);
        }
      }
    }
    return meals.map((meal) => ({
      meal,
      items: itemsByMeal.get(meal.id) ?? [],
    }));
  }

  // ---------- Photos ----------

  /** True when an entry of the owner still points at the photo. A copy shares the photo of its source. */
  async hasPhotoReference({
    ownerKey,
    photoKey,
  }: {
    ownerKey: string;
    photoKey: string;
  }): Promise<boolean> {
    const row = await this.deps.db
      .selectFrom("mealLogs")
      .select("id")
      .where("ownerKey", "=", ownerKey)
      .where("photoKey", "=", photoKey)
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Which of the keys an entry of any owner points at. */
  async listLinkedPhotoKeys({
    keys,
  }: {
    keys: string[];
  }): Promise<Set<string>> {
    if (keys.length === 0) {
      return new Set();
    }
    const rows = await this.deps.db
      .selectFrom("mealLogs")
      .select("photoKey")
      .where("photoKey", "in", keys)
      .execute();
    return new Set(
      rows.flatMap(({ photoKey }) => (photoKey ? [photoKey] : [])),
    );
  }

  // ---------- Saved entries ----------

  listSavedEntries({
    ownerKey,
  }: {
    ownerKey: string;
  }): Promise<SavedEntryRow[]> {
    return this.deps.db
      .selectFrom("savedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .orderBy("createdAt", "desc")
      .orderBy("id")
      .execute();
  }

  findSavedEntry({
    ownerKey,
    id,
  }: {
    ownerKey: string;
    id: string;
  }): Promise<SavedEntryRow | undefined> {
    return this.deps.db
      .selectFrom("savedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("id", "=", id)
      .executeTakeFirst();
  }

  findSavedEntryOfSource({
    ownerKey,
    sourceMealId,
  }: {
    ownerKey: string;
    sourceMealId: string;
  }): Promise<SavedEntryRow | undefined> {
    return this.deps.db
      .selectFrom("savedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("sourceMealId", "=", sourceMealId)
      .executeTakeFirst();
  }

  /** Saving the same entry again replaces its snapshot. */
  planUpsertSavedEntry(saved: SavedEntryRow): PlannedStatement<never> {
    return planQuery(
      this.deps.db
        .insertInto("savedEntries")
        .values(saved)
        .onConflict((conflict) =>
          conflict.columns(["ownerKey", "sourceMealId"]).doUpdateSet({
            snapshotJson: saved.snapshotJson,
            updatedAt: saved.updatedAt,
          }),
        ),
    );
  }

  planDeleteSavedEntry({
    ownerKey,
    id,
  }: {
    ownerKey: string;
    id: string;
  }): PlannedStatement<never> {
    return planWrite(
      this.deps.db
        .deleteFrom("savedEntries")
        .where("ownerKey", "=", ownerKey)
        .where("id", "=", id),
    );
  }

  listPlannedEntries({
    ownerKey,
    startDate,
    endDate,
  }: {
    ownerKey: string;
    startDate: string;
    endDate: string;
  }) {
    return this.deps.db
      .selectFrom("plannedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("logicalDate", ">=", startDate)
      .where("logicalDate", "<=", endDate)
      .orderBy("createdAt")
      .orderBy(sql`rowid`)
      .execute();
  }

  findPlannedEntry({ ownerKey, id }: { ownerKey: string; id: string }) {
    return this.deps.db
      .selectFrom("plannedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("id", "=", id)
      .executeTakeFirst();
  }

  findPlannedEntryByRequestId({
    ownerKey,
    requestId,
  }: {
    ownerKey: string;
    requestId: string;
  }) {
    return this.deps.db
      .selectFrom("plannedEntries")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("requestId", "=", requestId)
      .executeTakeFirst();
  }

  planInsertPlannedEntry(row: PlannedEntryRow) {
    return planWrite(
      this.deps.db
        .insertInto("plannedEntries")
        .values(row)
        .onConflict((conflict) =>
          conflict.columns(["ownerKey", "requestId"]).doNothing(),
        ),
    );
  }

  planUpdatePlannedEntry({
    ownerKey,
    id,
    revision,
    patch,
  }: PlanRevision & {
    patch: PlannedEntryUpdate;
  }) {
    return planQuery(
      this.deps.db
        .updateTable("plannedEntries")
        .set((eb) => ({ ...patch, revision: eb("revision", "+", 1) }))
        .where("ownerKey", "=", ownerKey)
        .where("id", "=", id)
        .where("revision", "=", revision)
        .returningAll(),
    );
  }

  planDeletePlannedEntry({
    ownerKey,
    id,
    revision,
  }: Omit<PlanRevision, "revision"> & {
    revision?: number;
  }) {
    let query = this.deps.db
      .deleteFrom("plannedEntries")
      .where("ownerKey", "=", ownerKey)
      .where("id", "=", id);
    if (revision !== undefined) {
      query = query.where("revision", "=", revision);
    }
    return planWrite(query);
  }

  planConsumePlannedEntry({
    plan,
    meal,
    items,
  }: {
    plan: PlanRevision;
    meal: NewMealLog;
    items: NewMealItem[];
  }) {
    const { db } = this.deps;
    const guard = db
      .selectFrom("plannedEntries")
      .select("id")
      .where("ownerKey", "=", plan.ownerKey)
      .where("id", "=", plan.id)
      .where("revision", "=", plan.revision);
    const valuesIfCurrent = (row: NewMealLog | NewMealItem) =>
      sql`select ${sql.join(Object.values(row))} where exists ${guard}`;
    return [
      planWrite(
        db
          .insertInto("mealLogs")
          .columns(Object.keys(meal) as (keyof NewMealLog)[])
          .expression(valuesIfCurrent(meal)),
      ),
      ...items.map((item) =>
        planWrite(
          db
            .insertInto("mealItems")
            .columns(Object.keys(item) as (keyof NewMealItem)[])
            .expression(valuesIfCurrent(item)),
        ),
      ),
      this.planDeletePlannedEntry(plan),
    ];
  }
}
