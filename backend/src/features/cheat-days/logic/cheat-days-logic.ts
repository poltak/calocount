import { Logic } from "@app/common/features/core/logic/logic";
import type { BackendLogicProps } from "../../core/logic/types.js";

type CheatDaysProps = BackendLogicProps<"cheatDays", "clock">;

export interface CheatDay {
  date: string;
  dailyCalorieTarget: number;
}

/** The dates that have their own calorie target. */
export class CheatDaysLogic extends Logic<
  CheatDaysProps,
  Record<string, never>
> {
  constructor(deps: CheatDaysProps) {
    super({ deps, initialState: {} });
  }

  async set({
    ownerKey,
    date,
    dailyCalorieTarget,
  }: {
    ownerKey: string;
    date: string;
    dailyCalorieTarget: number;
  }): Promise<CheatDay> {
    const timestamp = this.deps.services.clock.now();
    const row = await this.deps.storage.cheatDays.upsertDay({
      id: `cheat_${crypto.randomUUID()}`,
      ownerKey,
      logicalDate: date,
      dailyCalorieTarget,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    return { date: row.logicalDate, dailyCalorieTarget };
  }

  async clear({
    ownerKey,
    date,
  }: {
    ownerKey: string;
    date: string;
  }): Promise<void> {
    await this.deps.storage.cheatDays.deleteDay({ ownerKey, date });
  }

  /** The cheat days from `from` to `to`, both included, oldest first. */
  async range({
    ownerKey,
    from,
    to,
  }: {
    ownerKey: string;
    from: string;
    to: string;
  }): Promise<CheatDay[]> {
    const rows = await this.deps.storage.cheatDays.listRange({
      ownerKey,
      from,
      to,
    });
    return rows.map((row) => ({
      date: row.logicalDate,
      dailyCalorieTarget: row.dailyCalorieTarget,
    }));
  }

  /** The target of the cheat day with the latest date, or `null` when there is none. */
  async latestTarget({
    ownerKey,
  }: {
    ownerKey: string;
  }): Promise<number | null> {
    const row = await this.deps.storage.cheatDays.findLatest({ ownerKey });
    return row?.dailyCalorieTarget ?? null;
  }
}
