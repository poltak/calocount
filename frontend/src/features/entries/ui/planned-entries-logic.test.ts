import { shiftDateKey } from "@app/common/features/core/utils/logical-date";
import { describe, expect, it } from "vitest";
import {
  setupLogicTest,
  type FullApplication,
  type LogicTestParams,
} from "../../core/tests/full-application.js";
import type { EntryEvent } from "../types.js";
import { DAY_MS, seedEntry, todayKey } from "./entry-test-helpers.js";
import { PlannedEntriesLogic } from "./planned-entries-logic.js";

function setupTest(params: LogicTestParams = {}) {
  return setupLogicTest(params, (app) => new PlannedEntriesLogic(app.frontend));
}

function readPlans(app: FullApplication) {
  return app.backend.db.selectFrom("plannedEntries").selectAll().execute();
}

function readMeals(app: FullApplication) {
  return app.backend.db.selectFrom("mealLogs").selectAll().execute();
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

async function readDay(app: FullApplication, date: string) {
  const response = await app.frontend.api.days[":date"].$get({
    param: { date },
    query: { timezone: "UTC" },
  });
  if (response.status !== 200) {
    throw new Error("The day could not be read.");
  }
  return response.json();
}

const soup = { name: "Lentil soup", calories: 260, proteinG: 16 };

describe("PlannedEntriesLogic", () => {
  it("plans two saved entries and adds them only to projected totals", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    const ids = [
      await saveEntry(
        app,
        await seedEntry(app, { calories: 300, proteinG: 20 }),
      ),
      await saveEntry(
        app,
        await seedEntry(app, { calories: 100, proteinG: 5 }),
      ),
    ];
    const meals = await readMeals(app);
    const day = await readDay(app, date);
    const totals = {
      eatenCalories: day.meals.reduce(
        (sum, meal) => sum + meal.totalCalories,
        0,
      ),
      eatenProteinG: day.meals.reduce(
        (sum, meal) => sum + meal.totalProteinG,
        0,
      ),
    };

    expect(app.logic.state.loadState).toBe("pristine");
    const load = app.logic.load({ date });
    expect(app.logic.state.loadState).toBe("running");
    expect(await readPlans(app)).toEqual([]);
    await load;
    expect(app.logic.state.loadState).toBe("success");
    expect(app.logic.state.plans).toEqual([]);
    expect(app.logic.state.actState).toBe("pristine");

    const held = app.transport.holdNextRequest();
    const create = app.logic.planSaved({ savedEntryIds: ids });
    expect(app.logic.state.actState).toBe("running");
    await held.reached;
    expect(await readPlans(app)).toEqual([]);
    expect(await readMeals(app)).toEqual(meals);
    held.release();
    await create;

    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.plans.map((plan) => plan.savedEntryId)).toEqual(ids);
    expect(await readPlans(app)).toEqual(
      expect.arrayContaining(
        ids.map((savedEntryId) =>
          expect.objectContaining({
            savedEntryId,
            logicalDate: date,
            revision: 1,
          }),
        ),
      ),
    );
    expect(await readMeals(app)).toEqual(meals);
    expect(await readDay(app, date)).toEqual(day);
    expect(app.logic.projectedTotals(totals)).toEqual({
      plannedCalories: 400,
      plannedProteinG: 25,
      projectedCalories: 800,
      projectedProteinG: 50,
    });
  });

  it("loads the plans of a new day while the read of the day before runs", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    const tomorrow = shiftDateKey(today, 1);
    await app.logic.load({ date: tomorrow });
    await app.logic.planNew({ entry: { items: [soup] } });

    const older = app.transport.holdNextRequest();
    const loadToday = app.logic.load({ date: today });
    await older.reached;
    expect(app.logic.state.loadState).toBe("running");
    expect(app.logic.state.plans).toEqual([]);
    expect(app.logic.state.plansLoaded).toBe(false);

    await app.logic.load({ date: tomorrow });
    await loadToday;

    expect(app.logic.state.loadState).toBe("success");
    expect(app.logic.state.plansLoaded).toBe(true);
    expect(app.logic.state.loadError).toBeNull();
    expect(app.logic.state.plans).toMatchObject([{ date: tomorrow }]);
  });

  it("says that the plans cannot be read, and reads them again on request", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    app.transport.goOffline();

    await app.logic.load({ date });

    expect(app.logic.state.loadState).toBe("error");
    expect(app.logic.state.loadError).toBe(
      "No connection. Check your internet connection and try again.",
    );

    app.transport.goOnline();
    await app.logic.load({ date });
    expect(app.logic.state.loadState).toBe("success");
    expect(app.logic.state.loadError).toBeNull();
  });

  it("toggles the totals with plans and keeps the choice when the day changes", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    await app.logic.load({ date });
    expect(app.logic.state.showProjected).toBe(false);

    app.logic.toggleProjected();
    expect(app.logic.state.showProjected).toBe(true);
    await app.logic.load({ date: shiftDateKey(date, 1) });
    expect(app.logic.state.showProjected).toBe(true);

    app.logic.toggleProjected();
    expect(app.logic.state.showProjected).toBe(false);
  });

  it("plans from an eaten entry and a new entry", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    const entryId = await seedEntry(app, { items: [soup], caption: "Lunch" });
    await app.logic.load({ date });

    const copy = app.logic.planFromEntry({ entryId });
    expect(app.logic.state.actState).toBe("running");
    await copy;
    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.plans).toMatchObject([
      { caption: "Lunch", totalCalories: 260, savedEntryId: null },
    ]);

    const add = app.logic.planNew({
      entry: { caption: "Dinner", items: [{ ...soup, id: "client-item" }] },
    });
    expect(app.logic.state.actState).toBe("running");
    await add;
    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.plans.map((plan) => plan.caption)).toEqual([
      "Lunch",
      "Dinner",
    ]);
    expect(app.logic.state.plans[1]?.items).toEqual([soup]);
    expect(await readPlans(app)).toHaveLength(2);
    expect(await readMeals(app)).toHaveLength(1);
  });

  it("logs today's plan at the current time when the time is empty", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    const entryId = await seedEntry(app, { items: [soup] });
    const savedEntryId = await saveEntry(app, entryId);
    await app.logic.load({ date });
    await app.logic.planSaved({ savedEntryIds: [savedEntryId] });
    const plan = app.logic.state.plans[0]!;
    const heard: EntryEvent[] = [];
    app.logic.events.listen((event) => {
      heard.push(event);
    });
    app.logic.startConsume({ planId: plan.id });
    expect(app.logic.state.consumeTime).toMatch(/^\d{2}:\d{2}$/);
    app.logic.setConsumeTime({ time: "" });
    expect(app.logic.state.consumeState).toBe("pristine");
    const before = app.backend.services.clock.now();
    const held = app.transport.holdNextRequest();
    const consume = app.logic.confirmConsume();
    expect(app.logic.state.consumeState).toBe("running");
    await held.reached;
    expect(await readPlans(app)).toHaveLength(1);
    expect(await readMeals(app)).toHaveLength(1);
    held.release();
    await consume;

    expect(app.logic.state.consumeState).toBe("success");
    expect(app.logic.state.consumingPlanId).toBeNull();
    expect(app.logic.state.plans).toEqual([]);
    expect(await readPlans(app)).toEqual([]);
    const meals = await readMeals(app);
    expect(meals).toHaveLength(2);
    const entry = meals.find((meal) => meal.source === "planned-entry")!;
    expect(entry).toMatchObject({
      savedEntryId,
      totalCalories: 260,
      totalProteinG: 16,
    });
    expect(entry.consumedAt).toBeGreaterThanOrEqual(before);
    expect(entry.consumedAt).toBeLessThanOrEqual(
      app.backend.services.clock.now(),
    );
    const items = await app.backend.db
      .selectFrom("mealItems")
      .selectAll()
      .where("mealId", "=", entry.id)
      .execute();
    expect(items).toMatchObject([soup]);
    expect(heard).toEqual([
      { type: "entriesChanged", message: "Planned entry logged.", date },
    ]);
  });

  it("keeps the plan until the dashboard shows its entry", async () => {
    const app = await setupTest();
    await app.logic.load({ date: todayKey(app) });
    await app.logic.planNew({ entry: { items: [soup] } });
    const plan = app.logic.state.plans[0]!;
    let startRead!: () => void;
    const readStarted = new Promise<void>((resolve) => {
      startRead = resolve;
    });
    let finishRead!: () => void;
    const read = new Promise<void>((resolve) => {
      finishRead = resolve;
    });
    app.logic.events.listen(async () => {
      startRead();
      await read;
    });
    app.logic.startConsume({ planId: plan.id });

    const consume = app.logic.confirmConsume();
    await readStarted;

    expect(await readPlans(app)).toEqual([]);
    expect(await readMeals(app)).toHaveLength(1);
    expect(app.logic.state.consumeState).toBe("running");
    expect(app.logic.state.consumingPlanId).toBe(plan.id);
    expect(app.logic.state.plans).toEqual([plan]);

    finishRead();
    await consume;

    expect(app.logic.state.consumeState).toBe("success");
    expect(app.logic.state.consumingPlanId).toBeNull();
    expect(app.logic.state.plans).toEqual([]);
  });

  it("requires a time for a past plan and logs it on the plan's date", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    await app.logic.load({ date });
    await app.logic.planNew({ entry: { items: [soup] } });
    const plan = app.logic.state.plans[0]!;
    const before = await readPlans(app);
    app.frontend.services.clock.advance(DAY_MS);
    app.backend.services.clock.advance(DAY_MS);
    app.logic.startConsume({ planId: plan.id });
    expect(app.logic.state.consumeTime).toBe("");

    await app.logic.confirmConsume();

    expect(app.logic.state.consumeState).toBe("error");
    expect(app.logic.state.consumeFieldErrors).toEqual({
      consumeTime: "Enter the time you ate the meal.",
    });
    expect(await readPlans(app)).toEqual(before);
    expect(await readMeals(app)).toEqual([]);

    app.logic.setConsumeTime({ time: "12:30" });
    expect(app.logic.state.consumeFieldErrors).toBeNull();
    await app.logic.confirmConsume();

    expect(app.logic.state.consumeState).toBe("success");
    expect(await readPlans(app)).toEqual([]);
    expect(await readMeals(app)).toMatchObject([
      { consumedAt: Date.parse(`${date}T12:30:00Z`), source: "planned-entry" },
    ]);
  });

  it("reuses the entry when a second request consumes the same plan revision", async () => {
    const app = await setupTest();
    await app.logic.load({ date: todayKey(app) });
    await app.logic.planNew({ entry: { items: [soup] } });
    const { id, revision } = app.logic.state.plans[0]!;
    app.logic.startConsume({ planId: id });
    app.logic.setConsumeTime({ time: "" });

    const held = app.transport.holdNextRequest();
    const consume = app.logic.confirmConsume();
    await held.reached;
    const other = await app.frontend.api["planned-entries"][
      ":id"
    ].consume.$post({
      param: { id },
      json: { revision, timezone: "UTC" },
    });
    expect(other.status).toBe(201);
    const meals = await readMeals(app);
    expect(meals).toHaveLength(1);
    held.release();
    await consume;

    expect(app.logic.state.consumeState).toBe("success");
    expect(app.logic.state.plans).toEqual([]);
    expect(await readMeals(app)).toEqual(meals);
    expect(
      await app.backend.db.selectFrom("mealItems").selectAll().execute(),
    ).toHaveLength(1);
  });

  it("refuses a move with a stale revision and keeps the updated plan", async () => {
    const app = await setupTest();
    await app.logic.load({ date: todayKey(app) });
    await app.logic.planNew({ entry: { items: [soup] } });
    const { id, revision } = app.logic.state.plans[0]!;
    await expect(
      app.frontend.api["planned-entries"][":id"].$patch({
        param: { id },
        json: { revision, timezone: "UTC", caption: "Updated elsewhere" },
      }),
    ).resolves.toMatchObject({ status: 200 });
    const rows = await readPlans(app);
    const plans = app.logic.state.plans;

    const move = app.logic.moveToToday({ planId: id });
    expect(app.logic.state.actState).toBe("running");
    await move;

    expect(app.logic.state.actState).toBe("error");
    expect(app.logic.state.actError).toBe(
      "The planned entry changed. Reload it and try again.",
    );
    expect(app.logic.state.notice).toBeNull();
    expect(app.logic.state.plans).toEqual(plans);
    expect(await readPlans(app)).toEqual(rows);
  });

  it("allows a plan for tomorrow and refuses a plan two days ahead", async () => {
    const app = await setupTest();
    const today = todayKey(app);
    const tomorrow = shiftDateKey(today, 1);
    await app.logic.load({ date: tomorrow });
    await app.logic.planNew({ entry: { items: [soup] } });
    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.plans).toMatchObject([{ date: tomorrow }]);

    const before = await readPlans(app);
    await app.logic.load({ date: shiftDateKey(today, 2) });
    await app.logic.planNew({ entry: { items: [soup] } });

    expect(app.logic.state.actState).toBe("error");
    expect(app.logic.state.actError).toBe(
      "Choose today or tomorrow for a planned entry.",
    );
    expect(app.logic.state.plans).toEqual([]);
    expect(await readPlans(app)).toEqual(before);
  });

  it("moves a past plan to today and removes it", async () => {
    const app = await setupTest();
    const date = todayKey(app);
    await app.logic.load({ date });
    await app.logic.planNew({ entry: { items: [soup] } });
    const { id: planId } = app.logic.state.plans[0]!;
    app.frontend.services.clock.advance(DAY_MS);
    app.backend.services.clock.advance(DAY_MS);

    const savingInRead: boolean[] = [];
    const stop = app.logic.subscribe(() => {
      if (app.logic.state.loadState === "running") {
        savingInRead.push(app.logic.saving);
      }
    });
    const move = app.logic.moveToToday({ planId });
    expect(app.logic.state.actState).toBe("running");
    expect(app.logic.saving).toBe(true);
    await move;
    stop();

    // The day arrows wait for the save only, not for the read after it.
    expect(savingInRead).toEqual([false]);
    const today = todayKey(app);
    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.notice).toBe("Moved to the plan for today.");
    expect(app.logic.state.plans).toEqual([]);
    expect(await readPlans(app)).toMatchObject([
      { id: planId, logicalDate: today, revision: 2 },
    ]);
    await app.logic.load({ date: today });
    expect(app.logic.state.notice).toBeNull();
    expect(app.logic.state.plans).toMatchObject([
      { id: planId, date: today, revision: 2 },
    ]);
    app.logic.startConsume({ planId });
    const remove = app.logic.remove({ planId });
    expect(app.logic.state.actState).toBe("running");
    await remove;

    expect(app.logic.state.actState).toBe("success");
    expect(app.logic.state.consumingPlanId).toBeNull();
    expect(app.logic.state.plans).toEqual([]);
    expect(await readPlans(app)).toEqual([]);
    expect(await readMeals(app)).toEqual([]);
  });

  it("includes a plan in the JSON export and omits it from CSV", async () => {
    const app = await setupTest();
    await app.logic.load({ date: todayKey(app) });
    await app.logic.planNew({
      entry: { caption: "Planned lunch", items: [soup] },
    });
    expect(app.logic.state.actState).toBe("success");

    const json = await app.frontend.api.export.$get({
      query: { format: "json" },
    });
    expect(json.status).toBe(200);
    expect(await json.json()).toMatchObject({
      plannedEntries: app.logic.state.plans,
      meals: [],
    });
    const csv = await app.frontend.api.export.$get({
      query: { format: "csv" },
    });
    expect(csv.status).toBe(200);
    expect((await csv.text()).trim().split("\n")).toHaveLength(1);
  });
});
