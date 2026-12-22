import { useDashboard } from "./dashboard-context.js";
import { EntryMacros } from "./entry-macros.js";

/** The meals that the owner plans for the day in view. A plan never counts as eaten. */
export function PlannedEntriesPanel() {
  const { dashboard, planned, busy } = useDashboard();
  const { logic, state } = planned;
  const { today } = dashboard.state;
  const past = today !== null && logic.isPastDay({ today });
  const future = today !== null && logic.isFutureDay({ today });
  const blocked = today === null ? null : logic.planBlockedReason({ today });
  const consuming = state.consumeState === "running";
  return (
    <section
      className="panel planned-panel"
      aria-labelledby="planned-title"
      aria-busy={state.loadState === "running"}
    >
      <div className="panel-heading planned-heading">
        <div>
          <p className="eyebrow">Before you eat</p>
          <h2 id="planned-title">
            Planned <span>{state.plans.length}</span>
          </h2>
        </div>
      </div>
      {state.loadError !== null && (
        <p className="planned-error" role="alert">
          {state.loadError}
        </p>
      )}
      {blocked !== null && state.plans.length > 0 && (
        <p className="planned-hint">{blocked}</p>
      )}
      {!state.plansLoaded ? (
        state.loadError === null && (
          <div className="planned-empty">
            <strong>Loading the plans…</strong>
          </div>
        )
      ) : state.plans.length === 0 ? (
        <div className="planned-empty">
          <strong>Nothing planned for this day.</strong>
          <span>
            {blocked ??
              "Use Plan on a saved entry, or Add to plan in the form."}
          </span>
        </div>
      ) : (
        <ul className="planned-list">
          {state.plans.map((plan) => {
            const open = state.consumingPlanId === plan.id;
            const deleting =
              state.runningAction?.kind === "delete" &&
              state.runningAction.planId === plan.id;
            const moving =
              state.runningAction?.kind === "move" &&
              state.runningAction.planId === plan.id;
            const timeError = state.consumeFieldErrors?.["consumeTime"];
            const name = plan.items[0]?.name || plan.caption || "Planned entry";
            return (
              <li
                className="planned-row"
                key={plan.id}
                aria-busy={deleting || moving || (open && consuming)}
              >
                <div className="planned-row-main">
                  <strong>{name}</strong>
                  <EntryMacros
                    calories={plan.totalCalories}
                    protein={plan.totalProteinG}
                    carbs={plan.totalCarbsG}
                    fat={plan.totalFatG}
                  />
                  <div className="planned-actions">
                    {!future && (
                      <button
                        className="track-button"
                        type="button"
                        disabled={busy}
                        aria-expanded={open}
                        aria-label={`Consume ${name}`}
                        onClick={() =>
                          open
                            ? logic.cancelConsume()
                            : logic.startConsume({ planId: plan.id })
                        }
                      >
                        Consume
                      </button>
                    )}
                    {past && (
                      <button
                        className="plan-button"
                        type="button"
                        disabled={busy || dashboard.logic.todaySkipped}
                        aria-busy={moving}
                        aria-label={`Move ${name} to today`}
                        onClick={() =>
                          void logic.moveToToday({ planId: plan.id })
                        }
                      >
                        {moving ? "Moving…" : "Move to today"}
                      </button>
                    )}
                    <button
                      className="remove-saved-entry-button"
                      type="button"
                      disabled={busy}
                      aria-busy={deleting}
                      aria-label={`Delete ${name} from the plan`}
                      onClick={() => void logic.remove({ planId: plan.id })}
                    >
                      {deleting ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </div>
                {open && (
                  <form
                    className="planned-consume-form"
                    aria-label={`Log ${name}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void logic.confirmConsume();
                    }}
                  >
                    <label>
                      Time eaten
                      <input
                        type="time"
                        value={state.consumeTime}
                        disabled={consuming}
                        aria-invalid={timeError !== undefined}
                        aria-describedby={
                          timeError === undefined
                            ? undefined
                            : "consume-time-error"
                        }
                        onChange={(event) =>
                          logic.setConsumeTime({ time: event.target.value })
                        }
                      />
                    </label>
                    <button
                      className="save-button"
                      type="submit"
                      disabled={consuming}
                      aria-busy={consuming}
                    >
                      {consuming ? "Logging…" : "Log"}
                    </button>
                    <button
                      className="cancel-button"
                      type="button"
                      disabled={consuming}
                      onClick={() => logic.cancelConsume()}
                    >
                      Cancel
                    </button>
                    {timeError !== undefined ? (
                      <p
                        className="planned-error"
                        id="consume-time-error"
                        role="alert"
                      >
                        {timeError}
                      </p>
                    ) : (
                      state.consumeError !== null && (
                        <p className="planned-error" role="alert">
                          {state.consumeError}
                        </p>
                      )
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
