import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import type { Audience } from "../../core/logic/types.js";
import { useLogic } from "../../core/logic/use-logic.js";
import type { SettingsEvents } from "../../settings/types.js";
import type { WeightEvents } from "../../weights/types.js";
import { useFrontendApp } from "../../core/ui/frontend-app-context.js";
import { CheatDayLogic } from "./cheat-day-logic.js";
import { DashboardLogic } from "./dashboard-logic.js";
import { EntryActionsLogic } from "./entry-actions-logic.js";
import { EntryFormLogic } from "./entry-form-logic.js";
import { PhotoPreviewLogic } from "./photo-preview-logic.js";
import { PlannedEntriesLogic } from "./planned-entries-logic.js";

interface DashboardContextValue {
  dashboard: { logic: DashboardLogic; state: DashboardLogic["state"] };
  form: { logic: EntryFormLogic; state: EntryFormLogic["state"] };
  actions: { logic: EntryActionsLogic; state: EntryActionsLogic["state"] };
  photos: { logic: PhotoPreviewLogic; state: PhotoPreviewLogic["state"] };
  /** The plans of the day in view. Only the owner's page reads them. */
  planned: {
    logic: PlannedEntriesLogic;
    state: PlannedEntriesLogic["state"];
  };
  /** The values for the panels. They include the plans of the day in view when the owner switched that on. */
  shown: ReturnType<PlannedEntriesLogic["shownValues"]>;
  /** The cheat day of the day in view. Only the owner's page changes it. */
  cheat: { logic: CheatDayLogic; state: CheatDayLogic["state"] };
  /**
   * True while a change runs, so the buttons that start another wait. A read
   * does not count: the page reads again at each return to the tab, and a
   * click on a disabled button is lost.
   */
  busy: boolean;
  /**
   * True until the backend has kept a running change. For the controls that
   * take the owner to another day or log: they wait only for this, so that an
   * error of the change is not lost. `busy` also waits for the read after it.
   */
  saving: boolean;
  /**
   * `busy`, or the day in view is not read yet. For the buttons that act on a
   * value of the day: until then the page shows the values of another day.
   */
  dayBusy: boolean;
  audience: Audience;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

/**
 * Owns the Logic classes of the dashboard for the life of the page. A visitor
 * has no settings or weight events, and no weight form.
 */
export function DashboardProvider({
  audience,
  settingsEvents,
  weightEvents,
  weightBusy = false,
  children,
}: {
  audience: Audience;
  settingsEvents?: SettingsEvents;
  weightEvents?: WeightEvents;
  /** True while the weight form saves. */
  weightBusy?: boolean;
  children: ReactNode;
}) {
  const app = useFrontendApp();
  const formDeps = useMemo(
    () => ({
      storage: {},
      services: { clock: app.services.clock },
      api: { meals: app.api.meals },
    }),
    [app],
  );
  const actionDeps = useMemo(
    () => ({
      storage: {},
      services: { clock: app.services.clock, dialogs: app.services.dialogs },
      api: { meals: app.api.meals, "saved-entries": app.api["saved-entries"] },
    }),
    [app],
  );
  const photoDeps = useMemo(
    () => ({
      storage: {},
      services: {},
      api: { photos: app.api.photos, public: app.api.public },
      profile: app.profile,
      audience,
    }),
    [app, audience],
  );
  const plannedDeps = useMemo(
    () => ({
      storage: {},
      services: { clock: app.services.clock },
      api: { "planned-entries": app.api["planned-entries"] },
    }),
    [app],
  );
  const cheatDeps = useMemo(
    () => ({
      storage: {},
      services: {},
      api: { days: app.api.days, "cheat-days": app.api["cheat-days"] },
    }),
    [app],
  );
  const photos = useLogic({ LogicClass: PhotoPreviewLogic, deps: photoDeps });
  const form = useLogic({ LogicClass: EntryFormLogic, deps: formDeps });
  const actions = useLogic({ LogicClass: EntryActionsLogic, deps: actionDeps });
  const planned = useLogic({
    LogicClass: PlannedEntriesLogic,
    deps: plannedDeps,
  });
  const cheat = useLogic({ LogicClass: CheatDayLogic, deps: cheatDeps });
  const dashboardDeps = useMemo(
    () => ({
      storage: { entries: app.storage.entries },
      services: {
        clock: app.services.clock,
        ticker: app.services.ticker,
        windowFocus: app.services.windowFocus,
      },
      api: {
        dashboard: app.api.dashboard,
        days: app.api.days,
        "saved-entries": app.api["saved-entries"],
        public: app.api.public,
      },
      audience,
      entryEvents: [
        form.logic.events,
        actions.logic.events,
        planned.logic.events,
        cheat.logic.events,
      ],
      settingsEvents: settingsEvents ? [settingsEvents] : [],
      weightEvents: weightEvents ? [weightEvents] : [],
    }),
    [
      app,
      audience,
      form.logic,
      actions.logic,
      planned.logic,
      cheat.logic,
      settingsEvents,
      weightEvents,
    ],
  );
  const dashboard = useLogic({
    LogicClass: DashboardLogic,
    deps: dashboardDeps,
  });
  const { selectedDate, reloadKey } = dashboard.state;
  const plannedLogic = planned.logic;
  // The plans follow the day in view, and they are read again with each read of the dashboard.
  useEffect(() => {
    if (audience === "owner" && selectedDate !== null) {
      void plannedLogic.load({ date: selectedDate });
    }
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- `reloadKey` changes with each read of the dashboard, which is when the plans are read again.
  }, [audience, plannedLogic, selectedDate, reloadKey]);
  const cheatLogic = cheat.logic;
  // A form of another day must not stay open under the day in view.
  useEffect(() => {
    cheatLogic.cancelForm();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- The form closes when the day in view changes.
  }, [cheatLogic, selectedDate]);
  const changing =
    form.logic.busy || actions.logic.busy || cheat.logic.busy || weightBusy;
  const busy = changing || planned.logic.busy;
  const value: DashboardContextValue = {
    dashboard,
    form,
    actions,
    photos,
    planned,
    shown: planned.logic.shownValues({
      ...dashboard.state,
      trendDays: dashboard.logic.visibleTrendDays,
    }),
    cheat,
    busy,
    saving: (changing && !dashboard.state.changeSaved) || planned.logic.saving,
    dayBusy: busy || !dashboard.state.dayLoaded,
    audience,
  };
  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard(): DashboardContextValue {
  const value = useContext(DashboardContext);
  if (!value) {
    throw new Error("useDashboard must be used inside DashboardProvider");
  }
  return value;
}
