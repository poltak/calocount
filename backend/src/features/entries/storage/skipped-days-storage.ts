import type { BackendStorageProps } from "../../core/storage/types.js";
import type { SkippedDayTable } from "./types.js";

export class SkippedDaysStorage {
  constructor(private readonly deps: BackendStorageProps) {}

  async skip(row: SkippedDayTable) {
    await this.deps.db
      .insertInto("skippedDays")
      .values(row)
      .onConflict((conflict) =>
        conflict.columns(["ownerKey", "logicalDate"]).doNothing(),
      )
      .execute();
  }

  async resume({ ownerKey, date }: { ownerKey: string; date: string }) {
    await this.deps.db
      .deleteFrom("skippedDays")
      .where("ownerKey", "=", ownerKey)
      .where("logicalDate", "=", date)
      .execute();
  }

  async skippedDates({
    ownerKey,
    from,
    to,
  }: {
    ownerKey: string;
    from: string;
    to: string;
  }) {
    const rows = await this.deps.db
      .selectFrom("skippedDays")
      .select("logicalDate")
      .where("ownerKey", "=", ownerKey)
      .where("logicalDate", ">=", from)
      .where("logicalDate", "<=", to)
      .orderBy("logicalDate")
      .execute();
    return new Set(rows.map((row) => row.logicalDate));
  }
}
