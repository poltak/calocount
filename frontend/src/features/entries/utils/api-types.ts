import type {
  ApiResponseBody,
  BackendApi,
} from "../../api/client/api-client.js";

type DashboardSummary = ApiResponseBody<
  BackendApi["dashboard"]["summary"]["$get"],
  200
>;
export type SummaryDay = DashboardSummary["days"][number];
export type SerializedEntry = ApiResponseBody<
  BackendApi["days"][":date"]["$get"],
  200
>["meals"][number];
export type SavedEntry = ApiResponseBody<
  BackendApi["saved-entries"]["$get"],
  200
>["entries"][number];
export type PlannedEntry = ApiResponseBody<
  BackendApi["planned-entries"]["$get"],
  200
>["plans"][number];
export type SummaryTargets = DashboardSummary["targets"];
type DayRead = ApiResponseBody<BackendApi["days"][":date"]["$get"], 200>;
export type DayWeightRow = NonNullable<DayRead["weight"]>;
export type CalorieGoalOfDay = DayRead["calorieGoal"];
export type CalorieTargetOfDay = DashboardSummary["calorieTargets"][number];
export type ProteinGoalOfDay = DayRead["proteinGoal"];
export type ProteinTargetOfDay =
  DashboardSummary["trend"]["proteinTargets"][number];
export type TrendWeight = DashboardSummary["trend"]["weights"][number];
export type HistoryDay = DashboardSummary["history"]["days"][number];
export type HistoryWeight = DashboardSummary["history"]["weights"][number];

/** An entry of the public day read: a subtype of `SerializedEntry` with each private field empty. */
export type PublicSerializedEntry = ApiResponseBody<
  BackendApi["public"]["days"][":date"]["$get"],
  200
>["meals"][number];
