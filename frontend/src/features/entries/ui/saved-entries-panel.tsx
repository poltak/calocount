import { formatKcal, formatNumber } from "../../core/utils/dashboard-format.js";
import { useDashboard } from "./dashboard-context.js";

/** The entries that the owner keeps to log again. */
export function SavedEntriesPanel() {
  const { dashboard, actions, planned, busy } = useDashboard();
  const { savedEntries, today, loadSavedEntriesError } = dashboard.state;
  const { runningAction } = actions.state;
  const planningSelected = planned.state.actState === "running";
  const canPlan =
    today !== null && planned.logic.planBlockedReason({ today }) === null;
  const selected = planned.logic.selectedAmong({
    savedIds: savedEntries.map(({ id }) => id),
  });
  return (
    <section
      className="panel saved-entries-panel"
      aria-labelledby="saved-entries-title"
    >
      <div className="panel-heading saved-entry-heading">
        <div>
          <p className="eyebrow">Your go-tos</p>
          <h2 id="saved-entries-title">
            Saved entries <span>{savedEntries.length}</span>
          </h2>
        </div>
        {canPlan && selected.length > 0 && (
          <button
            className="primary-button"
            type="button"
            disabled={busy}
            aria-busy={planningSelected}
            onClick={() =>
              void planned.logic.planSelected({
                savedIds: savedEntries.map(({ id }) => id),
              })
            }
          >
            {planningSelected
              ? "Planning…"
              : `Plan selected (${selected.length})`}
          </button>
        )}
      </div>
      {loadSavedEntriesError !== null && (
        <p className="saved-entries-error" role="alert">
          {`Saved entries could not be loaded. ${loadSavedEntriesError}`}
        </p>
      )}
      {savedEntries.length === 0 ? (
        <div className="saved-entries-empty">
          <strong>No saved entries yet</strong>
          <span>
            Use “Add to saved entries” on any entry to keep it handy here.
          </span>
        </div>
      ) : (
        <div className="saved-entry-list">
          {savedEntries.map((saved) => {
            const tracking =
              runningAction?.kind === "track" &&
              runningAction.entryId === saved.id;
            const removing =
              runningAction?.kind === "remove" &&
              runningAction.entryId === saved.id;
            const name = saved.items[0]?.name || saved.caption || "Saved entry";
            const text = (
              <div>
                <strong>{name}</strong>
                <span>
                  {`${formatKcal(saved.totalCalories)} kcal · ${formatNumber(saved.totalProteinG)}g protein`}
                </span>
              </div>
            );
            const planning =
              planned.state.runningAction?.kind === "plan" &&
              planned.state.runningAction.sourceId === saved.id;
            return (
              <div
                className="saved-entry-row"
                key={saved.id}
                aria-busy={tracking || removing || planning}
              >
                {canPlan ? (
                  <label className="saved-entry-pick">
                    <input
                      className="saved-entry-check"
                      type="checkbox"
                      checked={selected.includes(saved.id)}
                      disabled={busy}
                      aria-label={`Select ${name} to plan`}
                      onChange={() =>
                        planned.logic.toggleSaved({ id: saved.id })
                      }
                    />
                    {text}
                  </label>
                ) : (
                  <div className="saved-entry-pick">{text}</div>
                )}
                <div className="saved-entry-actions">
                  <button
                    className="track-button"
                    type="button"
                    disabled={busy || dashboard.logic.todaySkipped}
                    aria-busy={tracking}
                    onClick={() =>
                      today && void actions.logic.trackSaved({ saved, today })
                    }
                  >
                    {tracking ? "Tracking…" : "Track now"}
                  </button>
                  {canPlan && (
                    <button
                      className="plan-button"
                      type="button"
                      disabled={busy}
                      aria-busy={planning}
                      aria-label={`Plan ${name}`}
                      onClick={() =>
                        void planned.logic.planSaved({
                          savedEntryIds: [saved.id],
                        })
                      }
                    >
                      {planning ? "Planning…" : "Plan"}
                    </button>
                  )}
                  <button
                    className="remove-saved-entry-button"
                    type="button"
                    disabled={busy}
                    aria-busy={removing}
                    onClick={() => void actions.logic.removeSaved({ saved })}
                  >
                    {removing ? "Removing…" : "Remove"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
