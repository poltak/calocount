import { BarChart } from "../../core/ui/bar-chart.js";
import { ChartPanel } from "../../core/ui/chart-panel.js";
import {
  calculateCalorieChartScale,
  compareAverageToTarget,
} from "../utils/dashboard-calculations.js";
import {
  formatKcal,
  showTrendDateLabel,
  trendDateLabel,
} from "../../core/utils/dashboard-format.js";
import { PlansTag } from "../../core/ui/plans-tag.js";
import { TrendRangeSelect } from "../../core/ui/trend-range-select.js";
import { useDashboard } from "./dashboard-context.js";

function formatChartTick(value: number): string {
  return value === 0 ? "0" : `${(value / 1000).toFixed(1)}k`;
}

/** The calories of each day in the trend range against the goal. */
export function CalorieTrendPanel() {
  const { dashboard, shown } = useDashboard();
  const {
    selectedDate,
    targets,
    trendRange,
    calorieTargets,
    trendCalorieTargets,
    cheatDayCount,
  } = dashboard.state;
  const { averageCalories, trendDays: days } = shown;
  const goal = targets.calories;
  const dayTargets = new Map(trendCalorieTargets.map((day) => [day.date, day]));
  const targetOf = (date: string) => dayTargets.get(date)?.targetKcal ?? goal;
  // The average of the 7 days is compared with the targets of those days, so a cheat day raises the target of the week.
  const weekTarget =
    calorieTargets.length === 0
      ? goal
      : calorieTargets.reduce((sum, day) => sum + day.targetKcal, 0) /
        calorieTargets.length;
  const comparison = compareAverageToTarget(averageCalories ?? 0, weekTarget);
  const scale = calculateCalorieChartScale(
    days.map((day) => day.calories),
    Math.max(goal, ...days.map((day) => targetOf(day.date))),
  );
  return (
    <ChartPanel
      id="trend"
      titleId="trend-title"
      eyebrow="A quick view"
      title="Calorie trend"
      tag={shown.trendWithPlans && <PlansTag />}
      action={
        <TrendRangeSelect
          value={trendRange}
          onChange={(range) => dashboard.logic.setTrendRange({ range })}
          label="Calorie trend"
        />
      }
      summary={
        averageCalories === null ? (
          <span>No days to average</span>
        ) : (
          <span>
            <strong>{`${formatKcal(Math.round(averageCalories))} kcal`}</strong>{" "}
            7-day average
            {comparison.direction === "at"
              ? " · at target"
              : ` · ${comparison.percentage}% ${comparison.direction} target`}
            {cheatDayCount > 0 &&
              ` · ${cheatDayCount} cheat ${cheatDayCount === 1 ? "day" : "days"} in the last 7 days`}
          </span>
        )
      }
      legend={
        <>
          <span>
            <i className="legend-swatch calorie-swatch" /> Calories
          </span>
          <span>
            <i className="legend-line" />
            {` Target ${formatKcal(goal)}`}
          </span>
          {days.some((day) => dayTargets.get(day.date)?.cheatDay === true) && (
            <span>
              <i className="legend-tick" /> Cheat day target
            </span>
          )}
        </>
      }
    >
      <BarChart
        ariaLabel={`Calorie intake for the past ${trendRange} days compared with a ${goal} calorie target`}
        dense={trendRange === 30}
        yTicks={scale.tickValues.map((value) => ({
          value,
          label: formatChartTick(value),
        }))}
        max={scale.tickValues[0] ?? 0}
        targetLine={{ value: goal, label: formatKcal(goal) }}
        bars={days.map((day, index) => {
          const cheat = dayTargets.get(day.date)?.cheatDay === true;
          return {
            key: day.date,
            label: trendDateLabel(day.date),
            showLabel: showTrendDateLabel(index, days.length),
            ariaLabel: `${trendDateLabel(day.date)}: ${formatKcal(day.calories)} kilocalories${cheat ? `, cheat day target ${formatKcal(targetOf(day.date))}` : ""}`,
            tooltip: cheat
              ? `${formatKcal(day.calories)} / ${formatKcal(targetOf(day.date))}`
              : formatKcal(day.calories),
            selected: day.date === selectedDate,
            missing: false,
            segments: [{ value: day.calories, tone: "calorie" }],
            target: cheat ? targetOf(day.date) : null,
          };
        })}
      />
    </ChartPanel>
  );
}
