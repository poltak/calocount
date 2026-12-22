import { useNavigate } from "react-router";
import { cx } from "../../core/utils/class-names.js";
import { calorieTargetOfDay } from "../utils/cheat-day.js";
import { calculateTargetPercent } from "../utils/dashboard-calculations.js";
import {
  formatKcal,
  formatNumber,
  formatSignedWeightKg,
  formatWeightKg,
  fullDateLabel,
  trendDateLabel,
} from "../../core/utils/dashboard-format.js";
import { dayTotals } from "../utils/entry-view.js";
import { useDashboard } from "./dashboard-context.js";

function MetricRing({
  percent,
  plannedPercent = percent,
  centerPercent = percent,
  label,
  className,
}: {
  percent: number;
  /** The percent with the planned entries added. Higher than `percent` when plans exist. */
  plannedPercent?: number;
  /** The number in the centre. The arcs show `percent` and `plannedPercent` either way. */
  centerPercent?: number;
  label: string;
  className: string;
}) {
  return (
    <div
      className={`metric-ring ${className}`}
      aria-label={label}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- An img element cannot hold the percentage in its centre.
      role="img"
    >
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className="metric-ring-track" cx="18" cy="18" r="15.5" />
        {plannedPercent > percent && (
          <circle
            className="metric-ring-planned"
            cx="18"
            cy="18"
            r="15.5"
            pathLength={100}
            strokeDasharray={`${plannedPercent - percent} 100`}
            strokeDashoffset={-percent}
          />
        )}
        {percent > 0 && (
          <circle
            className="metric-ring-value"
            cx="18"
            cy="18"
            r="15.5"
            pathLength={100}
            strokeDasharray={`${percent} 100`}
          />
        )}
      </svg>
      <strong>{`${centerPercent}%`}</strong>
    </div>
  );
}

function CardLabel({
  dot,
  label,
  toggle,
}: {
  dot: string;
  label: string;
  /** Makes the tag a button. Its `::after` covers the card, so a tap anywhere on the card toggles. */
  toggle?:
    | {
        tag: string;
        name: string;
        pressed: boolean;
        onToggle: () => void;
      }
    | undefined;
}) {
  return (
    <div className="card-label-row">
      <span className={`metric-dot ${dot}`} aria-hidden="true" />
      <span className="card-label">{label}</span>
      {toggle !== undefined && (
        <button
          type="button"
          className="projection-tag"
          aria-pressed={toggle.pressed}
          onClick={toggle.onToggle}
        >
          {toggle.tag}
          <span className="sr-only">{` ${toggle.name}: include planned meals in the totals`}</span>
        </button>
      )}
    </div>
  );
}

function WeightCard() {
  const { dashboard } = useDashboard();
  const { logic, state } = dashboard;
  const { weightChange, maintenanceEstimate } = logic;
  const latest = state.historyWeights.at(-1);
  const shown = state.weight?.weightKg ?? latest?.weightKg ?? null;
  const hintDate = state.weight === null ? (latest?.logicalDate ?? null) : null;
  return (
    <article className="summary-card weight-card" aria-label="Weight">
      <div className="summary-copy">
        <CardLabel dot="weight-dot" label="Weight" />
        <p className="metric-value">
          {shown === null ? (
            "No weight yet"
          ) : (
            <>
              {`${formatWeightKg(shown)} `}
              <span>kg</span>
            </>
          )}
        </p>
        {hintDate !== null && (
          <span className="weight-card-hint">{`on ${trendDateLabel(hintDate)}`}</span>
        )}
        <p className="metric-subtitle">
          {weightChange === null
            ? "The change shows after a week of weights"
            : `${formatSignedWeightKg(weightChange.changeKg)} kg since ${trendDateLabel(weightChange.fromDate)}`}
        </p>
        <p
          className="metric-subtitle maintenance-line"
          title={
            maintenanceEstimate === null
              ? undefined
              : "Estimated from your intake and weight trend over the last 28 days"
          }
        >
          {maintenanceEstimate === null ? (
            "Maintenance estimate needs 3 weeks of logs and weights"
          ) : (
            <>
              <span>{`Maintenance ≈ ${formatKcal(maintenanceEstimate.kcalPerDay)} kcal/day`}</span>
              <span className="sr-only">
                . Estimated from your intake and weight trend over the last 28
                days.
              </span>
            </>
          )}
        </p>
      </div>
    </article>
  );
}

/** The calories and the protein of the day in view, and the weight with the maintenance estimate. */
export function SummaryGrid() {
  const { dashboard, planned, audience } = useDashboard();
  const navigate = useNavigate();
  const { state } = dashboard;
  const totals = dayTotals(state.entries);
  const dayTarget = calorieTargetOfDay({
    date: state.selectedDate,
    dayGoal: state.calorieGoal,
    calorieTargets: state.calorieTargets,
    dailyGoal: state.targets.calories,
  });
  const calorieGoal = dayTarget.targetKcal;
  const proteinGoal = state.proteinGoal?.targetG ?? null;
  const caloriePercent = calculateTargetPercent(totals.calories, calorieGoal);
  const weightDate = state.proteinGoal?.weightDate ?? null;
  const projection = planned.logic.projectedTotals({
    eatenCalories: totals.calories,
    eatenProteinG: totals.protein,
  });
  const hasPlans = audience === "owner" && planned.state.plans.length > 0;
  const showProjected = hasPlans && planned.state.showProjected;
  const projectedCaloriePercent = hasPlans
    ? calculateTargetPercent(projection.projectedCalories, calorieGoal)
    : caloriePercent;
  const proteinPercent = calculateTargetPercent(
    totals.protein,
    proteinGoal ?? 0,
  );
  const projectedProteinPercent =
    hasPlans && proteinGoal !== null
      ? calculateTargetPercent(projection.projectedProteinG, proteinGoal)
      : proteinPercent;
  const shownCalories = showProjected
    ? projection.projectedCalories
    : totals.calories;
  const shownRemainingCalories = calorieGoal - shownCalories;
  const shownProtein = showProjected
    ? projection.projectedProteinG
    : totals.protein;
  const shownRemainingProtein =
    proteinGoal === null ? 0 : proteinGoal - shownProtein;
  const withPlans = showProjected ? " with plans" : "";
  const toggleProjected = () => planned.logic.toggleProjected();
  const calorieToggle = hasPlans
    ? {
        tag: `+${formatKcal(Math.round(projection.plannedCalories))} planned`,
        name: "Calories",
        pressed: showProjected,
        onToggle: toggleProjected,
      }
    : undefined;
  const proteinToggle = hasPlans
    ? {
        tag: `+${formatNumber(Math.round(projection.plannedProteinG))}g planned`,
        name: "Protein",
        pressed: showProjected,
        onToggle: toggleProjected,
      }
    : undefined;

  const calorieCard = (
    <>
      <div className="summary-copy">
        <CardLabel dot="calorie-dot" label="Calories" toggle={calorieToggle} />
        <p className="metric-value">
          {`${formatKcal(Math.round(shownCalories))} `}
          <span>{`/ ${formatKcal(Math.round(calorieGoal))}`}</span>
        </p>
        <p
          className={cx(
            "metric-subtitle",
            shownRemainingCalories < 0 && "over",
          )}
        >
          {shownRemainingCalories >= 0
            ? `${formatKcal(Math.round(shownRemainingCalories))} kcal left${withPlans}${!showProjected && state.selectedDate === state.today ? " today" : ""}`
            : `${formatKcal(Math.round(Math.abs(shownRemainingCalories)))} kcal over${showProjected ? " with plans" : " target"}`}
        </p>
        {dayTarget.cheatDay && (
          <p className="metric-subtitle cheat-day-note">Cheat day</p>
        )}
      </div>
      <MetricRing
        className={cx("calorie-ring", shownRemainingCalories < 0 && "is-over")}
        percent={caloriePercent}
        plannedPercent={projectedCaloriePercent}
        centerPercent={showProjected ? projectedCaloriePercent : caloriePercent}
        label={`${showProjected ? projectedCaloriePercent : caloriePercent} percent of calorie target${showProjected ? " with planned entries" : hasPlans ? `, ${projectedCaloriePercent} percent with planned entries` : ""}`}
      />
    </>
  );
  const proteinCard = proteinGoal !== null && (
    <>
      <div className="summary-copy">
        <CardLabel dot="protein-dot" label="Protein" toggle={proteinToggle} />
        <p className="metric-value">
          {`${formatNumber(Math.round(shownProtein))}g `}
          <span>{`/ ${formatNumber(Math.round(proteinGoal))}g`}</span>
        </p>
        <p className="metric-subtitle">
          {shownRemainingProtein >= 0
            ? `${formatNumber(Math.round(shownRemainingProtein))}g left${showProjected ? " with plans" : " to reach your target"}`
            : `${formatNumber(Math.round(Math.abs(shownRemainingProtein)))}g above target${withPlans}`}
        </p>
        {weightDate !== null && weightDate !== state.selectedDate && (
          <span className="protein-goal-hint">
            {`Using weight from ${fullDateLabel(weightDate)}`}
          </span>
        )}
      </div>
      <MetricRing
        className="protein-ring"
        percent={proteinPercent}
        plannedPercent={projectedProteinPercent}
        centerPercent={showProjected ? projectedProteinPercent : proteinPercent}
        label={`${showProjected ? projectedProteinPercent : proteinPercent} percent of protein target${showProjected ? " with planned entries" : hasPlans ? `, ${projectedProteinPercent} percent with planned entries` : ""}`}
      />
    </>
  );
  return (
    <section
      className="summary-grid"
      aria-busy={dashboard.logic.readingNewDay}
      aria-label="Daily calorie, protein and weight summary"
    >
      <article className="summary-card calories-card" aria-label="Calories">
        {calorieCard}
      </article>

      <article className="summary-card protein-card">
        {proteinGoal === null ? (
          <div className="summary-copy protein-goal-unavailable">
            <CardLabel dot="protein-dot" label="Protein" />
            <p className="metric-value">Goal unavailable</p>
            {/* When the day could not be read, a missing weight is not the reason. */}
            {state.dayLoaded && (
              <>
                <p className="metric-subtitle">
                  Record a weight to calculate your daily protein goal.
                </p>
                {audience === "public" ? (
                  <span className="protein-goal-hint">
                    Record a weight in the owner dashboard.
                  </span>
                ) : (
                  <a
                    className="secondary-button protein-goal-link"
                    href="#weight"
                    onClick={(event) => {
                      // The browser would move the address first and take the focus from the form.
                      event.preventDefault();
                      dashboard.logic.requestWeightForm();
                      void navigate({ hash: "#weight" });
                    }}
                  >
                    Record weight
                  </a>
                )}
              </>
            )}
          </div>
        ) : (
          proteinCard
        )}
      </article>

      <WeightCard />
    </section>
  );
}
