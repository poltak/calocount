import { describe, expect, it } from "vitest";
import { setupLogicTest } from "../../core/tests/full-application.js";
import { DashboardLogic } from "./dashboard-logic.js";
import { dateAgo, seedEntry, todayKey } from "./entry-test-helpers.js";

function setupTest() {
  return setupLogicTest(
    {},
    (app) =>
      new DashboardLogic({
        ...app.frontend,
        audience: "owner",
        entryEvents: [],
        settingsEvents: [],
        weightEvents: [],
      }),
  );
}

describe("DashboardLogic planning day tests", () => {
  it("should open tomorrow with no entries, and keep it when the dashboard reads again", async () => {
    const { logic, ...app } = await setupTest();
    await seedEntry(app, { name: "Today soup" });
    await logic.loadDashboard();
    const tomorrow = dateAgo(app, -1);

    await logic.selectDate({ date: tomorrow });

    expect(logic.state.selectedDate).toEqual(tomorrow);
    expect(logic.state.loadDayState).toEqual("success");
    expect(logic.state.entries).toEqual([]);

    await logic.loadDashboard();

    expect(logic.state.selectedDate).toEqual(tomorrow);
  });

  it("should keep tomorrow out of the days, the trends and the history", async () => {
    const { logic, ...app } = await setupTest();

    await logic.selectDate({ date: dateAgo(app, -1) });

    const today = todayKey(app);
    expect(logic.state.today).toEqual(today);
    expect(logic.state.days.at(-1)?.date).toEqual(today);
    expect(logic.state.trendDays.at(-1)?.date).toEqual(today);
    expect(logic.state.historyDays.every(({ date }) => date <= today)).toBe(
      true,
    );
    expect(logic.loggingStreak).toEqual(0);
  });

  it("should stop at tomorrow with the day arrow", async () => {
    const { logic, ...app } = await setupTest();

    await logic.goToNextDay();
    await logic.goToNextDay();

    expect(logic.state.selectedDate).toEqual(dateAgo(app, -1));
  });
});
