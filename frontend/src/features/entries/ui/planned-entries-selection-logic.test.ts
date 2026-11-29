import { shiftDateKey } from "@app/common/features/core/utils/logical-date";
import { describe, expect, it } from "vitest";
import {
  setupLogicTest,
  type FullApplication,
} from "../../core/tests/full-application.js";
import type { NewEntryValues } from "../utils/entry-form.js";
import { pngFile, seedEntry, todayKey } from "./entry-test-helpers.js";
import { PlannedEntriesLogic } from "./planned-entries-logic.js";

function setupTest() {
  return setupLogicTest({}, (app) => new PlannedEntriesLogic(app.frontend));
}

function readPlans(app: FullApplication) {
  return app.backend.db.selectFrom("plannedEntries").selectAll().execute();
}

async function saveEntry(app: FullApplication, sourceEntryId: string) {
  const response = await app.frontend.api["saved-entries"].$post({
    json: { sourceEntryId },
  });
  if (response.status !== 201) {
    throw new Error("The seed entry could not be saved.");
  }
  return (await response.json()).entry.id;
}

function formValues(overrides: Partial<NewEntryValues> = {}): NewEntryValues {
  return {
    time: "13:00",
    kind: "lunch",
    name: "Chicken wrap",
    description: "Wrap with salad",
    calories: "520",
    protein: "38",
    carbs: "40",
    fat: "18",
    nutrients: {},
    origins: {},
    photo: null,
    ...overrides,
  };
}

describe("PlannedEntriesLogic selection and day rules", () => {
  it("plans the ticked saved entries together, then clears the selection", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    const first = await saveEntry(
      app,
      await seedEntry(app, { calories: 300, proteinG: 20 }),
    );
    const second = await saveEntry(
      app,
      await seedEntry(app, { calories: 100, proteinG: 5 }),
    );
    await app.logic.load({ date });

    app.logic.toggleSaved({ id: second });
    app.logic.toggleSaved({ id: first });
    app.logic.toggleSaved({ id: "gone-saved-entry" });
    expect(app.logic.selectedAmong({ savedIds: [first, second] })).toEqual([
      first,
      second,
    ]);
    app.logic.toggleSaved({ id: first });
    expect(app.logic.selectedAmong({ savedIds: [first, second] })).toEqual([
      second,
    ]);
    app.logic.toggleSaved({ id: first });

    const single = app.logic.planSaved({ savedEntryIds: [first] });
    expect(app.logic.state.runningAction).toEqual({
      kind: "plan",
      sourceId: first,
    });
    await single;
    expect(app.logic.state.runningAction).toBeNull();
    expect(app.logic.state.plans).toHaveLength(1);
    await app.logic.remove({ planId: app.logic.state.plans[0]!.id });
    expect(app.logic.state.plans).toEqual([]);

    const plan = app.logic.planSelected({ savedIds: [first, second] });
    expect(app.logic.state.runningAction).toBeNull();
    expect(app.logic.state.actState).toBe("running");
    expect(app.logic.busy).toBe(true);
    await plan;

    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.busy).toBe(false);
    expect(app.logic.state.selectedSavedIds).toEqual([]);
    expect(
      app.logic.state.plans.map(({ savedEntryId }) => savedEntryId),
    ).toEqual([first, second]);
    expect(await readPlans(app)).toHaveLength(2);
  });

  it("keeps the selection when the plan fails, and plans nothing for an empty selection", async () => {
    const app = await setupTest();
    const saved = await saveEntry(app, await seedEntry(app));
    await app.logic.load({ date: shiftDateKey(todayKey(app), 2) });

    await app.logic.planSelected({ savedIds: [saved] });
    expect(app.logic.state.actState).toBe("pristine");

    app.logic.toggleSaved({ id: saved });
    await app.logic.planSelected({ savedIds: [saved] });

    expect(app.logic.state.actState).toBe("error");
    expect(app.logic.state.selectedSavedIds).toEqual([saved]);
    expect(await readPlans(app)).toEqual([]);
  });

  it("allows plans for today and tomorrow only, and names the kind of day", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    const tomorrow = shiftDateKey(today, 1);

    await app.logic.load({ date: today });
    expect(app.logic.planBlockedReason({ today })).toBeNull();
    expect(app.logic.isPastDay({ today })).toBe(false);
    expect(app.logic.isFutureDay({ today })).toBe(false);

    await app.logic.load({ date: tomorrow });
    expect(app.logic.planBlockedReason({ today })).toBeNull();
    expect(app.logic.isFutureDay({ today })).toBe(true);

    await app.logic.load({ date: shiftDateKey(today, -1) });
    expect(app.logic.planBlockedReason({ today })).toBe(
      "Plans are for today and tomorrow only.",
    );
    expect(app.logic.isPastDay({ today })).toBe(true);

    await app.logic.load({ date: shiftDateKey(today, 2) });
    expect(app.logic.planBlockedReason({ today })).toBe(
      "Plans are for today and tomorrow only.",
    );
  });

  it("plans a copy of an eaten entry for today while another day is in view", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    const entryId = await seedEntry(app, {
      items: [{ name: "Lentil soup", calories: 260, proteinG: 16 }],
    });
    await app.logic.load({ date: shiftDateKey(today, -1) });

    const copy = app.logic.planFromEntry({ entryId, date: today });
    expect(app.logic.state.runningAction).toEqual({
      kind: "plan",
      sourceId: entryId,
    });
    await copy;

    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.plans).toEqual([]);
    expect(app.logic.state.notice).toBe("Planned a copy for today.");
    expect(await readPlans(app)).toMatchObject([{ logicalDate: today }]);

    await app.logic.load({ date: today });
    expect(app.logic.state.notice).toBeNull();
    expect(app.logic.state.plans).toMatchObject([{ totalCalories: 260 }]);
  });

  it("plans the values of the form without a time, and refuses a photo", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    await app.logic.load({ date });

    const refused = await app.logic.planFromForm({
      values: formValues({ photo: pngFile() }),
    });

    expect(refused).toBe(false);
    expect(app.logic.state.actError).toBe(
      "A planned entry cannot have a photo.",
    );
    expect(await readPlans(app)).toEqual([]);

    const saved = app.logic.planFromForm({ values: formValues() });
    expect(app.logic.state.actState).toBe("running");

    expect(await saved).toBe(true);
    expect(app.logic.state.plans).toMatchObject([
      {
        caption: "Wrap with salad",
        totalCalories: 520,
        totalProteinG: 38,
        items: [{ name: "Chicken wrap", calories: 520, carbsG: 40, fatG: 18 }],
      },
    ]);
    expect(app.logic.state.plans[0]?.mealType).toBe("lunch");
  });
});
