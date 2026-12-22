import { describe, expect, it, onTestFinished } from "vitest";
import { setupLogicTest } from "../../core/tests/full-application.js";
import { CheatDayLogic } from "./cheat-day-logic.js";
import { DashboardLogic } from "./dashboard-logic.js";
import {
  dateAgo,
  todayKey,
  seedEntry,
  startOfToday,
  DAY_MS,
  HOUR_MS,
} from "./entry-test-helpers.js";

/** A cheat day Logic, and a dashboard that reads again after each of its changes. */
async function setupTest() {
  let dashboard: DashboardLogic | undefined;
  const app = await setupLogicTest({}, async (application) => {
    const cheat = new CheatDayLogic(application.frontend);
    dashboard = new DashboardLogic({
      ...application.frontend,
      audience: "owner",
      entryEvents: [cheat.events],
      settingsEvents: [],
      weightEvents: [],
    });
    await dashboard.initialize();
    onTestFinished(() => dashboard?.cleanup());
    return cheat;
  });
  if (!dashboard) {
    throw new Error("The dashboard was not made.");
  }
  return { ...app, dashboard };
}

function readRows(app: Awaited<ReturnType<typeof setupTest>>) {
  return app.backend.db
    .selectFrom("dayCalorieTargets")
    .select(["logicalDate", "dailyCalorieTarget"])
    .orderBy("logicalDate")
    .execute();
}

function nextDay(app: Awaited<ReturnType<typeof setupTest>>) {
  return new Date(Date.parse(`${todayKey(app)}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

describe("CheatDayLogic mark and change tests", () => {
  it("should suggest the daily goal and 500 more, then mark the day and read the dashboard again", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    const date = todayKey(app);
    expect(logic.state.saveState).toEqual("pristine");
    expect(logic.state.formOpen).toEqual(false);
    expect(dashboard.state.calorieGoal).toEqual({
      targetKcal: 2400,
      cheatDay: false,
    });
    expect(await readRows(app)).toEqual([]);

    logic.openForm({
      date,
      currentTarget: null,
      latestCheatDayTarget: dashboard.state.latestCheatDayTarget,
      dailyGoal: dashboard.state.targets.calories,
    });
    expect(logic.state.formOpen).toEqual(true);
    expect(logic.state.draftTarget).toEqual("2900");
    logic.setDraftTarget({ text: "3000" });
    const saving = logic.save();
    expect(logic.state.saveState).toEqual("running");
    expect(logic.busy).toEqual(true);
    const formWhenShown = new Promise<boolean>((resolve) => {
      onTestFinished(
        dashboard.subscribe(() => {
          if (dashboard.state.calorieGoal?.cheatDay) {
            resolve(logic.state.formOpen);
          }
        }),
      );
    });
    await saving;

    expect(await formWhenShown).toEqual(true);
    expect(logic.state.saveState).toEqual("success");
    expect(logic.state.formOpen).toEqual(false);
    expect(logic.busy).toEqual(false);
    expect(await readRows(app)).toEqual([
      { logicalDate: date, dailyCalorieTarget: 3000 },
    ]);
    expect(dashboard.state.calorieGoal).toEqual({
      targetKcal: 3000,
      cheatDay: true,
    });
    expect(dashboard.state.calorieTargets.at(-1)).toEqual({
      date,
      targetKcal: 3000,
      cheatDay: true,
    });
    expect(dashboard.state.trendCalorieTargets.at(-1)?.cheatDay).toEqual(true);
    expect(dashboard.state.cheatDayCount).toEqual(1);
    expect(dashboard.state.latestCheatDayTarget).toEqual(3000);
    expect(dashboard.state.targets.calories).toEqual(2400);
    expect(dashboard.state.statusMessage).toEqual("Cheat day saved.");
  });

  it("should suggest the latest cheat day target for another day, and the own target of a cheat day", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    logic.openForm({
      date: todayKey(app),
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    logic.setDraftTarget({ text: "2750" });
    await logic.save();

    logic.openForm({
      date: dateAgo(app, 1),
      currentTarget: null,
      latestCheatDayTarget: dashboard.state.latestCheatDayTarget,
      dailyGoal: 2400,
    });
    expect(logic.state.draftTarget).toEqual("2750");
    expect(logic.state.date).toEqual(dateAgo(app, 1));
    logic.openForm({
      date: todayKey(app),
      currentTarget: 2750,
      latestCheatDayTarget: 2000,
      dailyGoal: 2400,
    });
    expect(logic.state.draftTarget).toEqual("2750");
  });

  it("should change the target of a cheat day, and mark tomorrow", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    const date = todayKey(app);
    logic.openForm({
      date,
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    await logic.save();
    logic.openForm({
      date,
      currentTarget: 2900,
      latestCheatDayTarget: 2900,
      dailyGoal: 2400,
    });
    logic.setDraftTarget({ text: "2600" });
    await logic.save();

    expect(await readRows(app)).toEqual([
      { logicalDate: date, dailyCalorieTarget: 2600 },
    ]);
    expect(dashboard.state.calorieGoal?.targetKcal).toEqual(2600);
    expect(dashboard.state.cheatDayCount).toEqual(1);

    await dashboard.selectDate({ date: nextDay(app) });
    logic.openForm({
      date: nextDay(app),
      currentTarget: null,
      latestCheatDayTarget: 2600,
      dailyGoal: 2400,
    });
    await logic.save();

    expect(dashboard.state.selectedDate).toEqual(nextDay(app));
    expect(dashboard.state.calorieGoal).toEqual({
      targetKcal: 2600,
      cheatDay: true,
    });
    expect(await readRows(app)).toHaveLength(2);
  });

  it("should close the form on cancel without a request", async () => {
    const app = await setupTest();
    const { logic } = app;
    logic.openForm({
      date: todayKey(app),
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    logic.cancelForm();

    expect(logic.state.formOpen).toEqual(false);
    expect(logic.state.saveState).toEqual("pristine");
    expect(await readRows(app)).toEqual([]);
  });
});

describe("CheatDayLogic remove tests", () => {
  it("should remove a cheat day and read the dashboard again", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    const date = todayKey(app);
    logic.openForm({
      date,
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    await logic.save();
    expect(await readRows(app)).toHaveLength(1);
    expect(logic.state.removeState).toEqual("pristine");

    const removing = logic.remove({ date });
    expect(logic.state.removeState).toEqual("running");
    await removing;

    expect(logic.state.removeState).toEqual("success");
    expect(await readRows(app)).toEqual([]);
    expect(dashboard.state.calorieGoal).toEqual({
      targetKcal: 2400,
      cheatDay: false,
    });
    expect(dashboard.state.cheatDayCount).toEqual(0);
    expect(dashboard.state.latestCheatDayTarget).toEqual(null);
    expect(dashboard.state.statusMessage).toEqual("Cheat day removed.");
  });
});

describe("CheatDayLogic failure tests", () => {
  it("should refuse text that is not a whole number and keep the form open", async () => {
    const app = await setupTest();
    const { logic } = app;
    logic.openForm({
      date: todayKey(app),
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    logic.setDraftTarget({ text: "lots" });
    await logic.save();

    expect(logic.state.saveState).toEqual("error");
    expect(logic.state.saveError).toEqual("Enter a whole number of calories.");
    expect(logic.state.saveFieldErrors).toEqual({
      dailyCalorieTarget: "Enter a whole number of calories.",
    });
    expect(logic.state.formOpen).toEqual(true);
    expect(await readRows(app)).toEqual([]);

    logic.setDraftTarget({ text: "2800" });
    expect(logic.state.saveFieldErrors).toEqual(null);
  });

  it("should show the refusal of the backend for a target above the limit", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    logic.openForm({
      date: todayKey(app),
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    logic.setDraftTarget({ text: "100001" });
    await logic.save();

    expect(logic.state.saveState).toEqual("error");
    expect(logic.state.saveError).not.toEqual(null);
    expect(logic.state.formOpen).toEqual(true);
    expect(await readRows(app)).toEqual([]);
    expect(dashboard.state.cheatDayCount).toEqual(0);
  });

  it("should keep the form and the cheat day when the connection fails", async () => {
    const app = await setupTest();
    const { logic, dashboard, transport } = app;
    const date = todayKey(app);
    logic.openForm({
      date,
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    transport.goOffline();
    await logic.setSkipped({ date, skipped: true });
    expect(logic.state.trackingDate).toEqual(date);
    expect(logic.state.trackingError).not.toEqual(null);
    expect(dashboard.todaySkipped).toEqual(false);
    await logic.save();

    expect(logic.state.saveState).toEqual("error");
    expect(logic.state.formOpen).toEqual(true);
    expect(logic.state.saveError).not.toEqual(null);
    expect(dashboard.state.cheatDayCount).toEqual(0);

    await logic.remove({ date });
    expect(logic.state.removeState).toEqual("error");
    expect(logic.state.removeError).not.toEqual(null);
  });
});

describe("Skipped dates", () => {
  it("should omit a skipped date from averages and pause the streak until tracking resumes", async () => {
    const app = await setupTest();
    const { logic, dashboard } = app;
    const date = dateAgo(app, 1);
    const start = startOfToday(app);
    const clock = app.backend.services.clock;
    clock.advance(start + 10 * HOUR_MS - clock.now());
    await seedEntry(app, { consumedAt: start - 2 * DAY_MS, calories: 600 });
    await seedEntry(app, { consumedAt: start - DAY_MS, calories: 900 });
    await seedEntry(app, { consumedAt: start, calories: 300 });
    await dashboard.selectDate({ date });
    logic.openForm({
      date,
      currentTarget: null,
      latestCheatDayTarget: null,
      dailyGoal: 2400,
    });
    await logic.save();
    expect(dashboard.state.averageCalories).toEqual(250);
    await logic.setSkipped({ date, skipped: true });
    expect(logic.state.trackingState).toEqual("success");
    expect(dashboard.state.skipped).toEqual(true);
    expect(dashboard.state.entries).toEqual([]);
    expect(dashboard.state.cheatDayCount).toEqual(0);
    expect(dashboard.state.averageCalories).toEqual(120);
    expect(dashboard.loggingStreak).toEqual(2);
    expect(dashboard.visibleTrendDays.map((day) => day.date)).not.toContain(
      date,
    );
    await logic.setSkipped({ date, skipped: false });
    expect(dashboard.state.skipped).toEqual(false);
    expect(dashboard.state.entries).toHaveLength(1);
    expect(dashboard.state.cheatDayCount).toEqual(1);
    expect(dashboard.state.averageCalories).toEqual(250);
    expect(dashboard.loggingStreak).toEqual(3);
  });
  it("should have no average when all days are skipped", async () => {
    const app = await setupTest();
    for (let i = 0; i < 7; i++) {
      await app.logic.setSkipped({ date: dateAgo(app, i), skipped: true });
    }
    expect(app.dashboard.todaySkipped).toEqual(true);
    expect(app.dashboard.state.averageCalories).toEqual(null);
    expect(app.dashboard.loggingStreak).toEqual(0);
  });
});
