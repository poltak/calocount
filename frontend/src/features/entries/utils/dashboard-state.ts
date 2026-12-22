import type { TaskState } from "@app/common/features/core/logic/logic";
import type { NutrientKey } from "@app/common/features/entries/utils/nutrients";
import type { TrendRange } from "../../core/utils/trend-range.js";
import type { EntryView } from "./entry-view.js";
import type {
  CalorieGoalOfDay,
  CalorieTargetOfDay,
  DayWeightRow,
  HistoryDay,
  HistoryWeight,
  ProteinGoalOfDay,
  ProteinTargetOfDay,
  SavedEntry,
  SummaryDay,
  SummaryTargets,
  TrendWeight,
} from "./api-types.js";
export const DASHBOARD_SECTIONS = [
  "today",
  "meals",
  "trend",
  "macros",
  "nutrition",
] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];

export interface DashboardState {
  /** True after the first read of the dashboard succeeded. */
  loaded: boolean;
  loadDashboardState: TaskState;
  loadDashboardError: string | null;
  loadDayState: TaskState;
  loadDayError: string | null;
  /** The day that a change of day is reading, or `null`. The rows of the day before stay until it arrives. */
  loadingDate: string | null;
  /** True when the entries, the weight, the goals and `skipped` belong to `selectedDate`. A later read of the same day keeps it true. */
  dayLoaded: boolean;
  /** True from when a new day could not be read until a day is read. The page then has no values to show for the day. */
  dayFailed: boolean;
  /** Why the saved entries could not be read. The rest of the dashboard still loads. */
  loadSavedEntriesError: string | null;
  /** Counts the requests to open the weight form, so that the weight panel opens it when the number changes. */
  weightFormRequest: number;
  /** True when the owner keeps the public view off. The public page then opens the owner view. */
  publicViewOff: boolean;
  /** The logical date of today in the timezone of this device. `null` until the first read. */
  today: string | null;
  timeZone: string;
  targets: SummaryTargets;
  /** The last seven days, oldest first. */
  days: SummaryDay[];
  calorieTargets: CalorieTargetOfDay[];
  cheatDayCount: number;
  /** The newest target of any cheat day, to suggest for the next one. */
  latestCheatDayTarget: number | null;
  /** The weights of those days. A day without a weight is not in the list. */
  recentWeights: DayWeightRow[];
  /** The last 30 days, oldest first. The trend charts show the last 7 or all 30. */
  trendDays: SummaryDay[];
  trendCalorieTargets: CalorieTargetOfDay[];
  trendWeights: TrendWeight[];
  /** The protein target of each of the 30 days. `null` for a day without a target. */
  proteinTargets: ProteinTargetOfDay[];
  /** The days with entries in the last 365 days, oldest first. */
  historyDays: HistoryDay[];
  /** Every weight of the last 365 days, oldest first. */
  historyWeights: HistoryWeight[];
  allWeights: Pick<HistoryWeight, "logicalDate" | "weightKg">[];
  trendRange: TrendRange;
  /** True when the weight trend shows every day from the first weight. The 7 and 30 choice does not apply then. */
  weightAllTime: boolean;
  showCalendar: boolean;
  /** The month that the calendar showed when it opened: the month of the day in view. */
  calendarMonth: string | null;
  /** Changes with each read of the dashboard, so the calendar reads its month again. */
  reloadKey: number;
  /** The weight of `selectedDate`, if the owner saved one. */
  weight: DayWeightRow | null;
  /** The protein target of `selectedDate`. `null` until the day is read. */
  proteinGoal: ProteinGoalOfDay | null;
  /** The calorie target of `selectedDate`. `null` until the day is read. */
  calorieGoal: CalorieGoalOfDay | null;
  averageCalories: number | null;
  skippedDates: string[];
  skipped: boolean;
  /** True when the owner keeps a partner log. The profile switch shows then. */
  partnerProfileEnabled: boolean;
  selectedDate: string | null;
  /** The entries of `selectedDate`. */
  entries: EntryView[];
  savedEntries: SavedEntry[];
  /** True from when the backend has kept a change until the dashboard has read it. */
  changeSaved: boolean;
  /** The confirmation of the last change. */
  statusMessage: string | null;
  /** Counts the confirmations, so that the same text shows again after a second change. */
  statusCount: number;
  /** True when the owner opened the nutrition details. They start closed. */
  nutritionOpen: boolean;
  trendNutrient: NutrientKey;
  openDetailIds: string[];
  activeSection: DashboardSection;
  /** The entry that an insight sent the owner to. Its row scrolls into view and takes focus once. */
  inspectedEntryId: string | null;
}
