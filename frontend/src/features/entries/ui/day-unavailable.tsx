import { useDashboard } from "./dashboard-context.js";

/**
 * Stands in for the panels of the day when the day could not be read. It is not
 * a toast, because without it the empty panels say that nothing was logged.
 */
export function DayUnavailable() {
  const { dashboard } = useDashboard();
  const { logic, state } = dashboard;
  const loading = state.loadDayState === "running";
  return (
    <section
      className="panel day-unavailable"
      aria-label="Day unavailable"
      aria-live="polite"
      aria-busy={loading}
    >
      <h2>{loading ? "Loading this day" : "This day could not be loaded"}</h2>
      <p>{state.loadDayError ?? "Loading the entries of this day…"}</p>
      <button
        className="primary-button"
        type="button"
        aria-busy={loading}
        onClick={() =>
          state.selectedDate !== null &&
          void logic.selectDate({ date: state.selectedDate })
        }
      >
        {loading ? "Loading…" : "Try again"}
      </button>
    </section>
  );
}
