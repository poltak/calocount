import {
  Logic,
  type TaskFieldErrors,
  type TaskState,
} from "@app/common/features/core/logic/logic";
import {
  zonedCalendar,
  zonedTimestamp,
} from "@app/common/features/core/utils/logical-date";
import {
  ApiRequestError,
  encodeApiParam,
  requireApiSuccess,
  type ApiResponseBody,
  type BackendApi,
} from "../../api/client/api-client.js";
import type { FrontendLogicProps } from "../../core/logic/types.js";
import { clockTime } from "../../core/utils/dashboard-format.js";
import type { EntryEvent } from "../types.js";

type PlannedEntriesProps = FrontendLogicProps<
  never,
  "clock",
  "planned-entries"
>;
type PlansApi = BackendApi["planned-entries"];
type Plan = ApiResponseBody<PlansApi["$get"], 200>["plans"][number];
type CreatePlanBody = Parameters<PlansApi["$post"]>[0]["json"];
type PlanSource =
  | Pick<Extract<CreatePlanBody, { savedEntryIds: unknown }>, "savedEntryIds">
  | Pick<Extract<CreatePlanBody, { mealId: unknown }>, "mealId">
  | Pick<Extract<CreatePlanBody, { entry: unknown }>, "entry">;

interface PlannedEntriesState {
  date: string;
  plans: Plan[];
  loadState: TaskState;
  loadError: string | null;
  actState: TaskState;
  actError: string | null;
  consumeState: TaskState;
  consumeError: string | null;
  consumeFieldErrors: TaskFieldErrors | null;
  consumingPlanId: string | null;
  consumeTime: string;
}

export class PlannedEntriesLogic extends Logic<
  PlannedEntriesProps,
  PlannedEntriesState,
  EntryEvent
> {
  private loadVersion = 0;

  constructor(deps: PlannedEntriesProps) {
    super({
      deps,
      initialState: {
        date: "",
        plans: [],
        loadState: "pristine",
        loadError: null,
        actState: "pristine",
        actError: null,
        consumeState: "pristine",
        consumeError: null,
        consumeFieldErrors: null,
        consumingPlanId: null,
        consumeTime: "",
      },
    });
  }

  async load({ date }: { date: string }): Promise<void> {
    if (date !== this.state.date) {
      this.cancelConsume();
      this.setState({ date, plans: [] });
    }
    this.loadVersion += 1;
    await this.executeTask("load", async () => {
      let version: number;
      do {
        version = this.loadVersion;
        const response = await this.deps.api["planned-entries"].$get(
          { query: { date: this.state.date } },
          { init: { signal: this.signal } },
        );
        if (version !== this.loadVersion) {
          continue;
        }
        if (response.status !== 200) {
          return requireApiSuccess(response);
        }
        const { plans } = await response.json();
        if (version === this.loadVersion) {
          this.setState({ plans });
        }
      } while (version !== this.loadVersion && !this.signal.aborted);
    });
  }

  planSaved({ savedEntryIds }: { savedEntryIds: string[] }): Promise<void> {
    return this.create({ savedEntryIds });
  }

  planFromEntry({ entryId }: { entryId: string }): Promise<void> {
    return this.create({ mealId: entryId });
  }

  planNew({ entry }: Extract<PlanSource, { entry: unknown }>): Promise<void> {
    return this.create({ entry });
  }

  private async create(source: PlanSource): Promise<void> {
    await this.act(async () =>
      this.deps.api["planned-entries"].$post(
        {
          json: {
            ...source,
            date: this.state.date,
            timezone: this.deps.services.clock.timeZone(),
          },
        },
        { init: { signal: this.signal } },
      ),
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
      this.cancelConsume();
      await this.load({ date: this.state.date });
      this.events.emitDetached({
        type: "entriesChanged",
        message: "Planned entry logged.",
        date: calendar.dateKey(entry.consumedAt),
      });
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
    await this.act(async () =>
      this.deps.api["planned-entries"][":id"].$patch(
        {
          param: { id: encodeApiParam(plan.id) },
          json: { revision: plan.revision, timezone, date },
        },
        { init: { signal: this.signal } },
      ),
    );
  }

  async remove({ planId }: { planId: string }): Promise<void> {
    await this.act(async () => {
      const response = await this.deps.api["planned-entries"][":id"].$delete(
        { param: { id: encodeApiParam(planId) } },
        { init: { signal: this.signal } },
      );
      if (response.ok && this.state.consumingPlanId === planId) {
        this.cancelConsume();
      }
      return response;
    });
  }

  private async act(request: () => Promise<Response>): Promise<void> {
    await this.executeTask("act", async () => {
      await requireApiSuccess(await request());
      await this.load({ date: this.state.date });
    });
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
