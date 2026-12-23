import { describe, expect, it } from "vitest";
import {
  setupLogicTest,
  type FullApplication,
  type LogicTestParams,
} from "../../core/tests/full-application.js";
import {
  dateAgo,
  readEntryView,
  seedEntry,
  seedEntryAgo,
  todayKey,
} from "./entry-test-helpers.js";
import { PlannedEntriesLogic } from "./planned-entries-logic.js";

function setupTest(params: LogicTestParams = {}) {
  return setupLogicTest(params, (app) => new PlannedEntriesLogic(app.frontend));
}

/** What the dashboard gives the Logic: the logged values of today and of the days before. */
async function readLogged(app: FullApplication, entryId: string) {
  const response = await app.frontend.api.dashboard.summary.$get({
    query: { timezone: "UTC" },
  });
  if (response.status !== 200) {
    throw new Error("The summary could not be read.");
  }
  const summary = await response.json();
  return {
    today: summary.date,
    entries: [await readEntryView(app, entryId)],
    days: summary.days,
    trendDays: summary.trend.days,
    averageCalories: summary.averageCalories,
  };
}

describe("PlannedEntriesLogic shown values", () => {
  it("adds the plans to the day in view after the switch, and takes them out again", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    await seedEntryAgo(app, 1, { calories: 700 });
    const id = await seedEntry(app, {
      items: [{ name: "Oats", calories: 400, proteinG: 20, fiberG: 7 }],
    });
    const logged = await readLogged(app, id);
    await app.logic.load({ date: today });
    await app.logic.planNew({
      entry: {
        items: [
          { name: "Stew", calories: 600, proteinG: 30, carbsG: 80, fiberG: 14 },
          { name: "Bread", calories: 100, proteinG: 4 },
        ],
      },
    });

    const before = app.logic.shownValues(logged);
    expect(before.totals).toMatchObject({ calories: 400, protein: 20 });
    expect(before.days).toEqual(logged.days);
    expect(before.trendDays).toEqual(logged.trendDays);
    expect(before.averageCalories).toBe(logged.averageCalories);
    expect(before).toMatchObject({
      dayPlans: null,
      daysWithPlans: false,
      trendWithPlans: false,
    });

    app.logic.toggleProjected();

    const shown = app.logic.shownValues(logged);
    expect(shown.totals).toMatchObject({
      calories: 1100,
      protein: 54,
      carbs: 80,
    });
    expect(shown.dayPlans).toEqual({ calories: 700, proteinG: 34 });
    // Bread has no fiber value, so the day is known only in part.
    const fiberG = {
      amount: 21,
      knownItemCount: 2,
      totalItemCount: 3,
      complete: false,
    };
    expect(shown.nutrients.fiberG).toEqual(fiberG);
    expect(shown.days.at(-1)).toMatchObject({
      date: today,
      calories: 1100,
      mealCount: 2,
      nutrients: { fiberG },
    });
    expect(shown.nutrients.ironMg.amount).toBeNull();
    expect(shown.days.at(-1)?.nutrients.ironMg.amount).toBeNull();
    expect(shown.days.slice(0, -1)).toEqual(logged.days.slice(0, -1));
    expect(shown.trendDays.at(-1)).toEqual(shown.days.at(-1));
    // Today with its plans is a finished day, so the average counts it.
    expect(shown.averageCalories).toBeCloseTo((700 + 1100) / 7);

    app.logic.toggleProjected();

    expect(app.logic.shownValues(logged)).toEqual(before);
  });

  it("keeps the recent days as logged when the day in view is not one of them, or is skipped", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    const logged = await readLogged(app, await seedEntry(app));
    await app.logic.load({ date: dateAgo(app, -1) });
    await app.logic.planNew({
      entry: { items: [{ name: "Stew", calories: 600 }] },
    });
    app.logic.toggleProjected();

    const tomorrow = app.logic.shownValues({ ...logged, entries: [] });
    expect(tomorrow.totals.calories).toBe(600);
    expect(tomorrow).toMatchObject({
      days: logged.days,
      trendDays: logged.trendDays,
      averageCalories: logged.averageCalories,
      daysWithPlans: false,
      trendWithPlans: false,
    });

    await app.logic.load({ date: today });
    await app.logic.planNew({
      entry: { items: [{ name: "Stew", calories: 600 }] },
    });
    const days = logged.days.map((day) =>
      day.date === today ? { ...day, skipped: true } : day,
    );
    const skipped = app.logic.shownValues({ ...logged, days, trendDays: days });
    expect(skipped).toMatchObject({
      days,
      trendDays: days,
      daysWithPlans: false,
      trendWithPlans: false,
    });
  });

  it("adds the plans of a past day to the average", async () => {
    const app = await setupTest();
    const yesterday = dateAgo(app, 1);
    const id = await seedEntryAgo(app, 1, { calories: 700 });
    await app.logic.load({ date: todayKey(app) });
    await app.logic.planNew({
      entry: { items: [{ name: "Stew", calories: 600 }] },
    });
    // The backend takes no plan for a past day, so the date changes in the database.
    await app.backend.db
      .updateTable("plannedEntries")
      .set({ logicalDate: yesterday })
      .execute();
    const logged = {
      ...(await readLogged(app, await seedEntry(app))),
      entries: [await readEntryView(app, id, yesterday)],
    };
    await app.logic.load({ date: yesterday });
    app.logic.toggleProjected();

    const shown = app.logic.shownValues(logged);

    expect(shown.totals.calories).toBe(1300);
    expect(logged.averageCalories).toBeCloseTo(700 / 6);
    expect(shown.averageCalories).toBeCloseTo(1300 / 6);
  });
});
