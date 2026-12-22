import { formatKcal, formatNumber } from "../../core/utils/dashboard-format.js";

function Stat({
  className,
  label,
  value,
  unit,
}: {
  className: string;
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className={`meal-stat ${className}`}>
      <span className="meal-stat-label">{label}</span>
      <span>
        {`${unit === "kcal" ? formatKcal(value) : formatNumber(value)} `}
        <small>{unit}</small>
      </span>
    </div>
  );
}

/** The energy and the macros of one eaten or planned entry. */
export function EntryMacros({
  calories,
  protein,
  carbs,
  fat,
}: {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}) {
  return (
    <div className="meal-macros" aria-label="Entry macros">
      <Stat
        className="calories-stat"
        label="Energy"
        value={calories}
        unit="kcal"
      />
      <Stat className="protein-stat" label="Protein" value={protein} unit="g" />
      <Stat className="carbs-stat" label="Carbs" value={carbs} unit="g" />
      <Stat className="fat-stat" label="Fat" value={fat} unit="g" />
    </div>
  );
}
