import { sql } from "kysely";
import {
  planWrite,
  type PlannedStatement,
} from "../../core/database/planned-statement.js";
import type { BackendStorageProps } from "../../core/storage/types.js";
import type {
  GoalChangeRow,
  NewGoalChange,
  NewSettings,
  SettingsRow,
} from "./types.js";

/** The settings row of the owner, and the record of its goal changes. */
export class SettingsStorage {
  constructor(private readonly deps: BackendStorageProps) {}

  findSettings({
    ownerKey,
  }: {
    ownerKey: string;
  }): Promise<SettingsRow | undefined> {
    return this.deps.db
      .selectFrom("settings")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .executeTakeFirst();
  }

  /** The latest recorded goal changes, oldest first. */
  async listGoalChanges({
    ownerKey,
    limit,
  }: {
    ownerKey: string;
    limit: number;
  }): Promise<GoalChangeRow[]> {
    const rows = await this.deps.db
      .selectFrom("goalChanges")
      .selectAll()
      .where("ownerKey", "=", ownerKey)
      .orderBy("changedAt", "desc")
      // Two saves in the same millisecond keep the order that they were written in.
      .orderBy(sql`rowid`, "desc")
      .limit(limit)
      .execute();
    return rows.toReversed();
  }

  planSaveSettings({
    row,
    existing,
    goalChange,
  }: {
    row: NewSettings;
    existing: SettingsRow | undefined;
    goalChange: NewGoalChange | null;
  }): PlannedStatement<never>[] {
    const { db } = this.deps;
    const changes = Object.fromEntries(
      Object.entries(row).filter(
        ([key, value]) =>
          existing && value !== existing[key as keyof SettingsRow],
      ),
    ) as Partial<NewSettings>;
    const save = existing
      ? db
          .updateTable("settings")
          .set(changes)
          .where("ownerKey", "=", row.ownerKey)
          .where("updatedAt", "=", existing.updatedAt)
      : db
          .insertInto("settings")
          .values(row)
          .onConflict((conflict) => conflict.column("ownerKey").doNothing());
    const statements = [planWrite(save)];
    if (goalChange) {
      // changes() belongs to the preceding save in this atomic batch.
      statements.push(
        planWrite(
          db
            .insertInto("goalChanges")
            .columns(Object.keys(goalChange) as (keyof NewGoalChange)[])
            .expression(
              sql`select ${sql.join(Object.values(goalChange))} where changes() = 1`,
            ),
        ),
      );
    }
    return statements;
  }
}
