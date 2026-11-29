import type { Selectable } from "kysely";
import type { BaseTable } from "../../core/database/table-kinds.js";

/** One row is one cheat day: a date with its own calorie target. */
interface DayCalorieTargetTable extends BaseTable {
  ownerKey: string;
  /** The day, as `YYYY-MM-DD`. */
  logicalDate: string;
  /** Whole calories. */
  dailyCalorieTarget: number;
}

export interface CheatDaysTables {
  dayCalorieTargets: DayCalorieTargetTable;
}

export type CheatDayRow = Selectable<DayCalorieTargetTable>;
export type NewCheatDay = DayCalorieTargetTable;
