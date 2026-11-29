import {
  ENTRY_KINDS,
  entryKindLabels,
} from "@app/common/features/entries/utils/entry-kind";
import { MEAL_PHOTO_TYPES } from "@app/common/features/entries/utils/meal-photo";
import { readEntryForm } from "../utils/entry-form.js";
import { useDashboard } from "./dashboard-context.js";
import { NutrientFields } from "./nutrient-fields.js";

function NumberField({
  label,
  name,
  placeholder,
  required = false,
}: {
  label: string;
  name: string;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        min="0"
        step="any"
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}

/** The form for a new entry on the day in view. The browser holds what the owner types. */
export function AddEntryForm() {
  const { dashboard, form, planned } = useDashboard();
  const { today } = dashboard.state;
  const saving = form.state.addEntryState === "running";
  const planning = planned.state.actState === "running";
  const futureDay = today !== null && planned.logic.isFutureDay({ today });
  const planBlocked =
    today === null ? null : planned.logic.planBlockedReason({ today });
  const planFromForm = (element: HTMLFormElement) => {
    void planned.logic
      .planFromForm({ values: readEntryForm(element) })
      .then((saved) => saved && form.logic.closeAddForm());
  };
  return (
    <form
      className={
        saving || planning ? "add-meal-form is-pending" : "add-meal-form"
      }
      aria-label={futureDay ? "Plan an entry" : "Log an entry"}
      aria-busy={saving || planning}
      onSubmit={(event) => {
        event.preventDefault();
        if (futureDay) {
          if (planBlocked === null) {
            planFromForm(event.currentTarget);
          }
        } else if (dashboard.state.selectedDate) {
          void form.logic.addEntry({
            date: dashboard.state.selectedDate,
            values: readEntryForm(event.currentTarget),
          });
        }
      }}
    >
      <div className="form-heading">
        <div>
          <strong>{futureDay ? "Plan an entry" : "Log an entry"}</strong>
          <span>
            {futureDay
              ? "Plan what you expect to eat. You can edit it later."
              : "Use a quick estimate now. You can edit it later."}
          </span>
        </div>
        {!futureDay && (
          <label>
            Time
            <input
              name="time"
              type="time"
              defaultValue={form.state.formTime}
              required
              aria-label="Entry time"
            />
          </label>
        )}
        <label>
          Type
          <select
            name="mealType"
            defaultValue={form.state.formKind}
            aria-label="Entry type"
          >
            {ENTRY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {entryKindLabels[kind]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="close-button"
          type="button"
          aria-label="Close add entry form"
          onClick={() => form.logic.closeAddForm()}
        >
          ×
        </button>
      </div>
      <label>
        Entry name
        <input name="name" placeholder="e.g. Turkey sandwich" required />
      </label>
      <label className="wide-field">
        Description
        <input name="description" placeholder="Ingredients or a short note" />
      </label>
      <NumberField
        label="Calories"
        name="calories"
        placeholder="450"
        required
      />
      <NumberField label="Protein (g)" name="protein" placeholder="30" />
      <NumberField label="Carbs (g)" name="carbs" placeholder="45" />
      <NumberField label="Fat (g)" name="fat" placeholder="15" />
      {!futureDay && (
        <label className="meal-photo-field">
          Photo (optional)
          <input name="photo" type="file" accept={MEAL_PHOTO_TYPES.join(",")} />
          <small>JPEG, PNG, or WebP · up to 10 MB</small>
        </label>
      )}
      <NutrientFields idPrefix="nutrition-" />
      {!futureDay && (
        <button
          className="save-button"
          type="submit"
          disabled={saving || planning}
          aria-busy={saving}
        >
          {saving ? "Saving…" : "Save entry"}
        </button>
      )}
      {planBlocked === null && (
        <button
          className={futureDay ? "save-button" : "cancel-button plan-button"}
          type={futureDay ? "submit" : "button"}
          disabled={saving || planning}
          aria-busy={planning}
          onClick={(event) => {
            const { form: element } = event.currentTarget;
            if (!futureDay && element?.reportValidity()) {
              planFromForm(element);
            }
          }}
        >
          {planning ? "Planning…" : "Add to plan"}
        </button>
      )}
    </form>
  );
}
