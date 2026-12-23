import { cx } from "../../core/utils/class-names.js";
import {
  dayOfMonth,
  formatKcal,
  fullDateLabel,
  weekdayInitial,
  weekdayOf,
} from "../../core/utils/dashboard-format.js";
import {
  calorieDayStatus,
  type CalorieDayStatus,
} from "../utils/dashboard-calculations.js";
import { lastOpenDate, planningDate } from "../utils/open-dates.js";
import { calorieTargetOfDay } from "../utils/cheat-day.js";
import { useDashboard } from "./dashboard-context.js";

const STATUS_WORDS: Record<CalorieDayStatus, string> = {
  under: ", under goal",
  near: ", near goal",
  over: ", over goal",
  "in-progress": " so far",
};

/** The heading with the day in view, the streak, the arrows, and the seven recent days. */
export function DateStrip() {
  const { dashboard, shown, saving, audience } = useDashboard();
  const { logic, state } = dashboard;
  const selected = state.selectedDate ?? "";
  const last =
    state.today === null ? "" : lastOpenDate({ today: state.today, audience });
  const tomorrow =
    state.today === null
      ? null
      : planningDate({ today: state.today, audience });
  const { loggingStreak } = logic;
  return (
    <section className="date-strip" aria-label="Choose a day">
      <div className="date-heading">
        <p className="eyebrow">Your log</p>
        <h1 id="today">{`${weekdayOf(selected)}, ${fullDateLabel(selected)}`}</h1>
        {/* Out of the layout: a chip here can wrap, and the arrows then move away from the next tap. */}
        <output className="sr-only">
          {state.loadingDate !== null && "Loading…"}
        </output>
        {selected === state.today && <span className="today-chip">Today</span>}
        {selected === tomorrow && (
          <span className="today-chip planning-chip">
            Tomorrow<span className="planning-word"> · planning</span>
          </span>
        )}
        {loggingStreak >= 2 && (
          <span className="streak-chip">
            <span aria-hidden="true">✦ </span>
            {`${loggingStreak}-day logging streak`}
          </span>
        )}
      </div>
      <div className="date-controls">
        <button
          className="date-arrow"
          type="button"
          aria-label="Previous day"
          disabled={saving}
          onClick={() => void logic.goToPreviousDay()}
        >
          ‹
        </button>
        <div className="date-pills">
          {shown.days.map((day) => {
            const withPlans = shown.daysWithPlans && day.date === selected;
            const logged = day.mealCount > 0;
            const calories = formatKcal(Math.round(day.calories));
            const dayTarget = calorieTargetOfDay({
              date: day.date,
              dayGoal: null,
              calorieTargets: state.calorieTargets,
              dailyGoal: state.targets.calories,
            });
            const status = calorieDayStatus({
              calories: day.calories,
              goal: dayTarget.targetKcal,
              isToday: day.date === state.today,
            });
            return (
              <button
                key={day.date}
                className={cx(
                  "date-pill",
                  selected === day.date && "active",
                  logged && "has-entries",
                  !day.skipped && dayTarget.cheatDay && "is-cheat-day",
                )}
                type="button"
                disabled={saving}
                aria-label={`${weekdayOf(day.date)}, ${fullDateLabel(day.date)}${day.skipped ? ", tracking skipped" : dayTarget.cheatDay ? ", cheat day" : ""}${logged ? `, ${calories} calories${withPlans ? " with plans" : ""}${STATUS_WORDS[status]}` : ""}`}
                aria-pressed={selected === day.date}
                onClick={() => void logic.selectDate({ date: day.date })}
              >
                <span>{weekdayInitial(day.date)}</span>
                <strong>{dayOfMonth(day.date)}</strong>
                {day.skipped && <small className="date-pill-plan">Off</small>}
                {logged && (
                  <small className={cx("date-pill-calories", status)}>
                    {calories}
                  </small>
                )}
              </button>
            );
          })}
          {tomorrow !== null && (
            <button
              className={cx(
                "date-pill planning-pill",
                selected === tomorrow && "active",
              )}
              type="button"
              disabled={saving}
              aria-label={`Tomorrow, ${weekdayOf(tomorrow)}, ${fullDateLabel(tomorrow)}, planning day`}
              aria-pressed={selected === tomorrow}
              onClick={() => void logic.selectDate({ date: tomorrow })}
            >
              <span>{weekdayInitial(tomorrow)}</span>
              <strong>{dayOfMonth(tomorrow)}</strong>
              <small className="date-pill-plan">Tomorrow</small>
            </button>
          )}
        </div>
        <button
          className="date-arrow"
          type="button"
          aria-label="Next day"
          disabled={saving || selected >= last}
          onClick={() => void logic.goToNextDay()}
        >
          ›
        </button>
        <button
          className={cx(
            "date-arrow calendar-toggle",
            state.showCalendar && "active",
          )}
          type="button"
          aria-label={state.showCalendar ? "Close calendar" : "Open calendar"}
          aria-expanded={state.showCalendar}
          aria-controls="history-calendar"
          onClick={() => logic.toggleCalendar()}
        >
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2" y="3.5" width="12" height="10.5" rx="2" />
            <path d="M2 7h12M5.5 2v3M10.5 2v3" />
          </svg>
        </button>
      </div>
    </section>
  );
}
