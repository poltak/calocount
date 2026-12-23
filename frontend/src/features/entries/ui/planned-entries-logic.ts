import {
  Logic,
  type TaskFieldErrors,
  type TaskState,
} from "@app/common/features/core/logic/logic";
import {
  shiftDateKey,
  zonedCalendar,
  zonedTimestamp,
} from "@app/common/features/core/utils/logical-date";
import {
  ApiRequestError,
  encodeApiParam,
  requireApiSuccess,
  type BackendApi,
} from "../../api/client/api-client.js";
import { failureMessage } from "../../core/logic/failure-message.js";
import { LatestRequest } from "../../core/logic/latest-request.js";
import type { FrontendLogicProps } from "../../core/logic/types.js";
import { clockTime } from "../../core/utils/dashboard-format.js";
import type { EntryEvent } from "../types.js";
import type { PlannedEntry } from "../utils/api-types.js";
import { newEntryBody, type NewEntryValues } from "../utils/entry-form.js";
import { shownValuesOf } from "../utils/shown-values.js";

type PlannedEntriesProps = FrontendLogicProps<
  never,
  "clock",
  "planned-entries"
>;
type PlansApi = BackendApi["planned-entries"];
type CreatePlanBody = Parameters<PlansApi["$post"]>[0]["json"];
type PlanSource =
  | Pick<Extract<CreatePlanBody, { savedEntryIds: unknown }>, "savedEntryIds">
  | Pick<Extract<CreatePlanBody, { mealId: unknown }>, "mealId">
  | Pick<Extract<CreatePlanBody, { entry: unknown }>, "entry">;

interface PlannedEntriesState {
  date: string;
  plans: PlannedEntry[];
  loadState: TaskState;
  loadError: string | null;
  /** True when `plans` belongs to `date`. A later read of the same day keeps it true. */
  plansLoaded: boolean;
  actState: TaskState;
  actError: string | null;
  consumeState: TaskState;
  consumeError: string | null;
  consumeFieldErrors: TaskFieldErrors | null;
  consumingPlanId: string | null;
  consumeTime: string;
  /** The saved entries that the owner ticked, to plan together. */
  selectedSavedIds: string[];
  /** The change that runs, so that its button shows it. `sourceId` is the saved entry or the eaten entry that a plan comes from. */
  runningAction:
    | { kind: "delete" | "move"; planId: string }
    | { kind: "plan"; sourceId: string }
    | null;
  /** True from when the backend keeps the running change until the next change starts. */
  changeSaved: boolean;
  /** Makes each panel of the page count the plans on the day in view. It stays when the day changes and is not saved. */
  showProjected: boolean;
  /** Says where a plan went when it is not on the day in view. */
  notice: string | null;
}

/** One list for all calls, so that a memo that depends on it stays valid. */
const NO_PLANS: PlannedEntry[] = [];

export class PlannedEntriesLogic extends Logic<
  PlannedEntriesProps,
  PlannedEntriesState,
  EntryEvent
> {
  private readonly reads = new LatestRequest(this.signal);

  constructor(deps: PlannedEntriesProps) {
    super({
      deps,
      initialState: {
        date: "",
        plans: [],
        loadState: "pristine",
        loadError: null,
        plansLoaded: false,
        actState: "pristine",
        actError: null,
        consumeState: "pristine",
        consumeError: null,
        consumeFieldErrors: null,
        consumingPlanId: null,
        consumeTime: "",
        selectedSavedIds: [],
        runningAction: null,
        changeSaved: false,
        showProjected: false,
        notice: null,
      },
    });
  }

  /** True while a request of this Logic runs, so the page can hold the other actions. */
  get busy(): boolean {
    const { actState, consumeState } = this.state;
    return actState === "running" || consumeState === "running";
  }

  /** True while a change runs that the backend did not keep yet. */
  get saving(): boolean {
    return this.busy && !this.state.changeSaved;
  }

  /** True when the day in view is before today, so that its plans can move to today. */
  isPastDay({ today }: { today: string }): boolean {
    return this.state.date < today;
  }

  /** True when the day in view is after today, so that it takes plans and no entries. */
  isFutureDay({ today }: { today: string }): boolean {
    return this.state.date > today;
  }

  /**
   * Why the day in view cannot take a plan, or `null`. The backend plans only
   * today and tomorrow.
   */
  planBlockedReason({ today }: { today: string }): string | null {
    const { date } = this.state;
    return date === today || date === shiftDateKey(today, 1)
      ? null
      : "Plans are for today and tomorrow only.";
  }

  /** The plans that the panels count: all of the day in view, or none. */
  get countedPlans(): PlannedEntry[] {
    return this.state.showProjected ? this.state.plans : NO_PLANS;
  }

  /** The values for the panels, with the counted plans on the day in view. */
  shownValues(
    logged: Omit<Parameters<typeof shownValuesOf>[0], "plans" | "date">,
  ) {
    return shownValuesOf({
      ...logged,
      plans: this.countedPlans,
      date: this.state.date,
    });
  }

  toggleProjected(): void {
    this.setState({ showProjected: !this.state.showProjected });
  }

  toggleSaved({ id }: { id: string }): void {
    const { selectedSavedIds } = this.state;
    this.setState({
      selectedSavedIds: selectedSavedIds.includes(id)
        ? selectedSavedIds.filter((selected) => selected !== id)
        : [...selectedSavedIds, id],
    });
  }

  /** The ticked saved entries that still exist, in the order of the list. */
  selectedAmong({ savedIds }: { savedIds: string[] }): string[] {
    return savedIds.filter((id) => this.state.selectedSavedIds.includes(id));
  }

  async planSelected({ savedIds }: { savedIds: string[] }): Promise<void> {
    const savedEntryIds = this.selectedAmong({ savedIds });
    if (savedEntryIds.length === 0) {
      return;
    }
    await this.planSaved({ savedEntryIds });
    if (this.state.actState === "success") {
      this.setState({ selectedSavedIds: [] });
    }
  }

  async load({ date }: { date: string }): Promise<void> {
    if (date !== this.state.date) {
      this.cancelConsume();
      this.setState({ date, plans: [], plansLoaded: false, notice: null });
    }
    // `executeTask` ignores a call while the task runs, and the plans of a new day must load then.
    await this.reads.run(async (signal) => {
      this.setState({ loadState: "running", loadError: null });
      try {
        const response = await this.deps.api["planned-entries"].$get(
          { query: { date } },
          { init: { signal } },
        );
        await requireApiSuccess(response);
        if (response.status !== 200) {
          throw new Error("Unexpected plans response");
        }
        const { plans } = await response.json();
        if (!signal.aborted) {
          this.setState({ plans, plansLoaded: true, loadState: "success" });
        }
      } catch (error) {
        if (!signal.aborted) {
          this.setState({
            loadState: "error",
            loadError: failureMessage(error),
          });
        }
      }
    });
  }

  planSaved({ savedEntryIds }: { savedEntryIds: string[] }): Promise<void> {
    const [only] = savedEntryIds;
    return this.create({
      source: { savedEntryIds },
      sourceId: savedEntryIds.length === 1 ? only : undefined,
    });
  }

  /** Plan a copy of an eaten entry for the day in view, or for `date`. */
  async planFromEntry({
    entryId,
    date,
  }: {
    entryId: string;
    date?: string;
  }): Promise<void> {
    await this.create({ source: { mealId: entryId }, date, sourceId: entryId });
    if (date !== undefined && this.state.actState === "success") {
      this.setState({ notice: "Planned a copy for today." });
    }
  }

  planNew({ entry }: Extract<PlanSource, { entry: unknown }>): Promise<void> {
    return this.create({ source: { entry } });
  }

  /**
   * Plan the values of the form for a new entry, and return true when the plan
   * is saved. A plan has no time and no photo, so the time is not read.
   */
  async planFromForm({ values }: { values: NewEntryValues }): Promise<boolean> {
    await this.act(async () => {
      if (values.photo) {
        throw new Error("A planned entry cannot have a photo.");
      }
      const { caption, mealType, items } = newEntryBody({
        values,
        consumedAt: this.deps.services.clock.now(),
      });
      return this.post({ source: { entry: { caption, mealType, items } } });
    });
    return this.state.actState === "success";
  }

  private create({
    source,
    date,
    sourceId,
  }: {
    source: PlanSource;
    date?: string | undefined;
    sourceId?: string | undefined;
  }): Promise<void> {
    return this.act(
      () => this.post({ source, date }),
      sourceId === undefined ? null : { kind: "plan", sourceId },
    );
  }

  private post({
    source,
    date = this.state.date,
  }: {
    source: PlanSource;
    date?: string | undefined;
  }) {
    return this.deps.api["planned-entries"].$post(
      {
        json: {
          ...source,
          date,
          timezone: this.deps.services.clock.timeZone(),
        },
      },
      { init: { signal: this.signal } },
    );
  }

  startConsume({ planId }: { planId: string }): void {
    const plan = this.state.plans.find(({ id }) => id === planId);
    if (!plan || this.state.consumeState === "running") {
      return;
    }
    const { clock } = this.deps.services;
    const now = clock.now();
    const timeZone = clock.timeZone();
    this.setState({
      consumingPlanId: planId,
      consumeTime:
        plan.date === zonedCalendar(timeZone).dateKey(now)
          ? clockTime(now, timeZone)
          : "",
      consumeState: "pristine",
      consumeError: null,
      consumeFieldErrors: null,
    });
  }

  setConsumeTime({ time }: { time: string }): void {
    if (this.state.consumeState !== "running") {
      this.setState({ consumeTime: time, consumeFieldErrors: null });
    }
  }

  cancelConsume(): void {
    this.setState({
      consumingPlanId: null,
      consumeTime: "",
      consumeError: null,
      consumeFieldErrors: null,
    });
  }

  async confirmConsume(): Promise<void> {
    const plan = this.state.plans.find(
      ({ id }) => id === this.state.consumingPlanId,
    );
    if (!plan) {
      return;
    }
    this.setState({ changeSaved: false });
    await this.executeTask("consume", async () => {
      const { clock } = this.deps.services;
      const timezone = clock.timeZone();
      const calendar = zonedCalendar(timezone);
      const time = this.state.consumeTime;
      const consumedAt = time
        ? zonedTimestamp({ date: plan.date, time, timeZone: timezone })
        : undefined;
      if (
        consumedAt === null ||
        (!time && plan.date !== calendar.dateKey(clock.now()))
      ) {
        const message = time
          ? "Enter a valid time."
          : "Enter the time you ate the meal.";
        throw new ApiRequestError({
          status: 400,
          message,
          issues: [{ path: "consumeTime", message }],
        });
      }
      const response = await this.deps.api["planned-entries"][
        ":id"
      ].consume.$post(
        {
          param: { id: encodeApiParam(plan.id) },
          json: { revision: plan.revision, timezone, consumedAt },
        },
        { init: { signal: this.signal } },
      );
      if (response.status !== 201) {
        return requireApiSuccess(response);
      }
      const { entry } = await response.json();
      this.setState({ changeSaved: true });
      // The plan stays until the dashboard shows its entry.
      await this.events.emit({
        type: "entriesChanged",
        message: "Planned entry logged.",
        date: calendar.dateKey(entry.consumedAt),
      });
      await this.load({ date: this.state.date });
      this.cancelConsume();
    });
  }

  async moveToToday({ planId }: { planId: string }): Promise<void> {
    const plan = this.state.plans.find(({ id }) => id === planId);
    if (!plan) {
      return;
    }
    const { clock } = this.deps.services;
    const timezone = clock.timeZone();
    const date = zonedCalendar(timezone).dateKey(clock.now());
    await this.act(
      async () =>
        this.deps.api["planned-entries"][":id"].$patch(
          {
            param: { id: encodeApiParam(plan.id) },
            json: { revision: plan.revision, timezone, date },
          },
          { init: { signal: this.signal } },
        ),
      { kind: "move", planId },
    );
    if (this.state.actState === "success") {
      this.setState({ notice: "Moved to the plan for today." });
    }
  }

  async remove({ planId }: { planId: string }): Promise<void> {
    await this.act(
      async () => {
        const response = await this.deps.api["planned-entries"][":id"].$delete(
          { param: { id: encodeApiParam(planId) } },
          { init: { signal: this.signal } },
        );
        if (response.ok && this.state.consumingPlanId === planId) {
          this.cancelConsume();
        }
        return response;
      },
      { kind: "delete", planId },
    );
  }

  private async act(
    request: () => Promise<Response>,
    runningAction: PlannedEntriesState["runningAction"] = null,
  ): Promise<void> {
    this.setState({ notice: null, runningAction, changeSaved: false });
    await this.executeTask("act", async () => {
      await requireApiSuccess(await request());
      this.setState({ changeSaved: true });
      await this.load({ date: this.state.date });
    });
    this.setState({ runningAction: null });
  }

  projectedTotals({
    eatenCalories,
    eatenProteinG,
  }: {
    eatenCalories: number;
    eatenProteinG: number;
  }) {
    const plannedCalories = this.state.plans.reduce(
      (sum, plan) => sum + plan.totalCalories,
      0,
    );
    const plannedProteinG = this.state.plans.reduce(
      (sum, plan) => sum + plan.totalProteinG,
      0,
    );
    return {
      plannedCalories,
      plannedProteinG,
      projectedCalories: eatenCalories + plannedCalories,
      projectedProteinG: eatenProteinG + plannedProteinG,
    };
  }
}
