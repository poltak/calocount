import type { BackendStorageProps } from "../../core/storage/types.js";
import type { CheatDayRow, NewCheatDay } from "./types.js";

/** The cheat days of the owner. */
export class CheatDaysStorage {
  constructor(private readonly deps: BackendStorageProps) {}

  /** A second target for the same day replaces the first and keeps its ID. */
  async upsertDay(cheatDay: NewCheatDay): Promise<CheatDayRow> {
    return this.deps.db
      .insertInto("dayCalorieTargets")
      .values(cheatDay)
      .onConflict((conflict) =>
        conflict.columns(["ownerKey", "logicalDate"]).doUpdateSet({
          dailyCalorieTarget: cheatDay.dailyCalorieTarget,
          updatedAt: cheatDay.updatedAt,
        }),
      )
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async deleteDay({
    ownerKey,
    date,
  }: {
    ownerKey: string;
    date: string;
  }): Promise<void> {
    await this.deps.db
      .deleteFrom("dayCalorieTargets")
      .where("ownerKey", "=", ownerKey)
      .where("logicalDate", "=", date)
      .execute();
  }

  /** The cheat days from `from` to `to`, both included, oldest first. */
  listRange({
    ownerKey,
    from,
    to,
  }: {
    ownerKey: string;
    from: string;
    to: string;
  }): Promise<CheatDayRow[]> {
    return this.deps.db
      .selectFrom("dayCalorieTargets")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .where("logicalDate", ">=", from)
      .where("logicalDate", "<=", to)
      .orderBy("logicalDate")
      .execute();
  }

  findLatest({
    ownerKey,
  }: {
    ownerKey: string;
  }): Promise<CheatDayRow | undefined> {
    return this.deps.db
      .selectFrom("dayCalorieTargets")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .orderBy("logicalDate", "desc")
      .executeTakeFirst();
  }
}
