import { formatKcal } from "../../core/utils/dashboard-format.js";
import { useDashboard } from "./dashboard-context.js";

/**
 * The cheat day of the day in view, under the calorie card. The owner marks a
 * day, changes its target, or takes the mark away. A visitor reads the label
 * in the card and has no controls.
 */
export function CheatDayControls({
  target,
}: {
  target: { targetKcal: number; cheatDay: boolean };
}) {
  const { dashboard, cheat, busy } = useDashboard();
  const { logic, state } = cheat;
  const { selectedDate, latestCheatDayTarget, targets } = dashboard.state;
  if (selectedDate === null) {
    return null;
  }
  const saving = state.saveState === "running";
  const removing = state.removeState === "running";
  const targetError = state.saveFieldErrors?.["dailyCalorieTarget"];
  const error = targetError ?? state.saveError;
  if (state.formOpen && state.date === selectedDate) {
    return (
      <form
        className="cheat-day-controls cheat-day-form"
        aria-label="Cheat day"
        aria-busy={saving}
        onSubmit={(event) => {
          event.preventDefault();
          void logic.save();
        }}
      >
        <label>
          Calorie target
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={state.draftTarget}
            disabled={saving}
            aria-invalid={error !== null && error !== undefined}
            aria-describedby={error ? "cheat-day-error" : undefined}
            onChange={(event) =>
              logic.setDraftTarget({ text: event.target.value })
            }
          />
        </label>
        <button
          className="save-button"
          type="submit"
          disabled={saving}
          aria-busy={saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          className="cancel-button"
          type="button"
          disabled={saving}
          onClick={() => logic.cancelForm()}
        >
          Cancel
        </button>
        {error && (
          <p className="planned-error" id="cheat-day-error" role="alert">
            {error}
          </p>
        )}
      </form>
    );
  }
  return (
    <div className="cheat-day-controls">
      {target.cheatDay ? (
        <>
          <button
            className="cheat-day-button"
            type="button"
            disabled={busy}
            onClick={() =>
              logic.openForm({
                date: selectedDate,
                currentTarget: target.targetKcal,
                latestCheatDayTarget,
                dailyGoal: targets.calories,
              })
            }
          >
            {`Change target (${formatKcal(target.targetKcal)} kcal)`}
          </button>
          <button
            className="cheat-day-button"
            type="button"
            disabled={busy}
            aria-busy={removing}
            onClick={() => void logic.remove({ date: selectedDate })}
          >
            {removing ? "Removing…" : "Remove cheat day"}
          </button>
        </>
      ) : (
        <button
          className="cheat-day-button"
          type="button"
          disabled={busy}
          onClick={() =>
            logic.openForm({
              date: selectedDate,
              currentTarget: null,
              latestCheatDayTarget,
              dailyGoal: targets.calories,
            })
          }
        >
          Make this a cheat day
        </button>
      )}
    </div>
  );
}
