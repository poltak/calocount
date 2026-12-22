import {
  Logic,
  type TaskFieldErrors,
  type TaskState,
} from "@app/common/features/core/logic/logic";
import {
  ApiRequestError,
  encodeApiParam,
  requireApiSuccess,
} from "../../api/client/api-client.js";
import type { FrontendLogicProps } from "../../core/logic/types.js";
import type { EntryEvent } from "../types.js";
import { cheatDayDraftTarget, parseCalorieTarget } from "../utils/cheat-day.js";

type CheatDayProps = FrontendLogicProps<never, never, "cheat-days" | "days">;

interface CheatDayState {
  /** True while the form of the day in `date` is open. */
  formOpen: boolean;
  /** The day that the form acts on. */
  date: string | null;
  /** The text of the calorie field. */
  draftTarget: string;
  saveState: TaskState;
  saveError: string | null;
  saveFieldErrors: TaskFieldErrors | null;
  trackingDate: string | null;
  trackingState: TaskState;
  trackingError: string | null;
  removeState: TaskState;
  removeError: string | null;
}

/**
 * The cheat day of the day in view: a day with its own calorie target. Each
 * change tells the dashboard, which then reads the days again.
 */
export class CheatDayLogic extends Logic<
  CheatDayProps,
  CheatDayState,
  EntryEvent
> {
  constructor(deps: CheatDayProps) {
    super({
      deps,
      initialState: {
        formOpen: false,
        date: null,
        draftTarget: "",
        saveState: "pristine",
        saveError: null,
        saveFieldErrors: null,
        trackingDate: null,
        trackingState: "pristine",
        trackingError: null,
        removeState: "pristine",
        removeError: null,
      },
    });
  }

  /** True while a request of this Logic runs, so the page can hold the other actions. */
  get busy(): boolean {
    return (
      this.state.trackingState === "running" ||
      this.state.saveState === "running" ||
      this.state.removeState === "running"
    );
  }

  openForm({
    date,
    currentTarget,
    latestCheatDayTarget,
    dailyGoal,
  }: {
    date: string;
    currentTarget: number | null;
    latestCheatDayTarget: number | null;
    dailyGoal: number;
  }): void {
    if (this.busy) {
      return;
    }
    this.setState({
      formOpen: true,
      date,
      draftTarget: String(
        cheatDayDraftTarget({ currentTarget, latestCheatDayTarget, dailyGoal }),
      ),
      saveState: "pristine",
      saveError: null,
      saveFieldErrors: null,
      removeState: "pristine",
      removeError: null,
    });
  }

  setDraftTarget({ text }: { text: string }): void {
    if (this.state.saveState !== "running") {
      this.setState({ draftTarget: text, saveFieldErrors: null });
    }
  }

  cancelForm(): void {
    if (this.state.saveState !== "running" && this.state.formOpen) {
      this.setState({
        formOpen: false,
        saveState: "pristine",
        saveError: null,
        saveFieldErrors: null,
      });
    }
  }

  async save(): Promise<void> {
    const { date, draftTarget } = this.state;
    if (date === null) {
      return;
    }
    await this.executeTask("save", async () => {
      const dailyCalorieTarget = parseCalorieTarget({ text: draftTarget });
      if (dailyCalorieTarget === null) {
        const message = "Enter a whole number of calories.";
        throw new ApiRequestError({
          status: 400,
          message,
          issues: [{ path: "dailyCalorieTarget", message }],
        });
      }
      const response = await this.deps.api["cheat-days"][":date"].$put(
        { param: { date: encodeApiParam(date) }, json: { dailyCalorieTarget } },
        { init: { signal: this.signal } },
      );
      await requireApiSuccess(response);
      // The form stays open until the dashboard shows the new target.
      await this.events.emit({
        type: "entriesChanged",
        message: "Cheat day saved.",
      });
      this.setState({ formOpen: false });
    });
  }

  async setSkipped({
    date,
    skipped,
  }: {
    date: string;
    skipped: boolean;
  }): Promise<void> {
    await this.executeTask("tracking", async () => {
      this.setState({ trackingDate: date });
      const response = await this.deps.api.days[":date"].skipped.$put(
        { param: { date: encodeApiParam(date) }, json: { skipped } },
        { init: { signal: this.signal } },
      );
      await requireApiSuccess(response);
      await this.events.emit({
        type: "entriesChanged",
        message: skipped
          ? "Tracking skipped for this day."
          : "Tracking resumed for this day.",
      });
    });
  }

  async remove({ date }: { date: string }): Promise<void> {
    await this.executeTask("remove", async () => {
      const response = await this.deps.api["cheat-days"][":date"].$delete(
        { param: { date: encodeApiParam(date) } },
        { init: { signal: this.signal } },
      );
      await requireApiSuccess(response);
      this.setState({ formOpen: false });
      await this.events.emit({
        type: "entriesChanged",
        message: "Cheat day removed.",
      });
    });
  }
}
