import { expect } from "@playwright/test";
import { test, TEST_TIME } from "../../core/api-tests/api-test.js";

interface CalorieTarget {
  date: string;
  targetKcal: number;
  cheatDay: boolean;
}

function dateOffset(daysBefore: number) {
  return new Date(TEST_TIME - daysBefore * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function targetsOf(targets: CalorieTarget[]) {
  return Object.fromEntries(targets.map((target) => [target.date, target]));
}

test.describe("cheat days", () => {
  test("should set, change and clear the calorie target of a date", async ({
    ownerRequest,
    apiOrigin,
  }) => {
    const date = dateOffset(1);
    const url = `${apiOrigin}/api/cheat-days/${date}`;
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { dailyCalorieTarget: 1900 },
    });
    const dayRead = async () =>
      (
        await ownerRequest.get(`${apiOrigin}/api/days/${date}?timezone=UTC`)
      ).json();

    expect((await dayRead()).calorieGoal).toEqual({
      targetKcal: 1900,
      cheatDay: false,
    });

    const set = await ownerRequest.put(url, {
      data: { dailyCalorieTarget: 2400 },
    });
    expect(set.status()).toBe(200);
    expect(await set.json()).toEqual({
      cheatDay: { date, dailyCalorieTarget: 2400 },
    });
    expect((await dayRead()).calorieGoal).toEqual({
      targetKcal: 2400,
      cheatDay: true,
    });

    const repeat = await ownerRequest.put(url, {
      data: { dailyCalorieTarget: 2400 },
    });
    expect(repeat.status()).toBe(200);
    expect(await repeat.json()).toEqual({
      cheatDay: { date, dailyCalorieTarget: 2400 },
    });

    const changed = await ownerRequest.put(url, {
      data: { dailyCalorieTarget: 2600.4 },
    });
    expect(await changed.json()).toEqual({
      cheatDay: { date, dailyCalorieTarget: 2600 },
    });
    expect((await dayRead()).calorieGoal.targetKcal).toBe(2600);

    const cleared = await ownerRequest.delete(url);
    expect(cleared.status()).toBe(200);
    expect(await cleared.json()).toEqual({ deleted: true, date });
    expect((await dayRead()).calorieGoal).toEqual({
      targetKcal: 1900,
      cheatDay: false,
    });

    const again = await ownerRequest.delete(url);
    expect(again.status()).toBe(200);
  });

  test("should give each date its target in the summary and the insights", async ({
    ownerRequest,
    apiOrigin,
  }) => {
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { dailyCalorieTarget: 1900 },
    });
    const recent = dateOffset(2);
    const older = dateOffset(20);
    await ownerRequest.put(`${apiOrigin}/api/cheat-days/${older}`, {
      data: { dailyCalorieTarget: 2200 },
    });
    await ownerRequest.put(`${apiOrigin}/api/cheat-days/${recent}`, {
      data: { dailyCalorieTarget: 2400 },
    });

    const summary = await (
      await ownerRequest.get(`${apiOrigin}/api/dashboard/summary?timezone=UTC`)
    ).json();
    expect(summary.targets.calories).toBe(1900);
    expect(summary.calorieTargets).toHaveLength(7);
    expect(targetsOf(summary.calorieTargets)[recent]).toEqual({
      date: recent,
      targetKcal: 2400,
      cheatDay: true,
    });
    expect(
      summary.calorieTargets.filter(({ cheatDay }: CalorieTarget) => !cheatDay),
    ).toHaveLength(6);
    expect(
      summary.calorieTargets.every(
        ({ cheatDay, targetKcal }: CalorieTarget) =>
          cheatDay || targetKcal === 1900,
      ),
    ).toBe(true);
    expect(summary.cheatDayCount).toBe(1);
    expect(summary.latestCheatDayTarget).toBe(2400);
    expect(summary.trend.calorieTargets).toHaveLength(30);
    expect(targetsOf(summary.trend.calorieTargets)[older]).toEqual({
      date: older,
      targetKcal: 2200,
      cheatDay: true,
    });
    expect(targetsOf(summary.trend.calorieTargets)[recent]?.targetKcal).toBe(
      2400,
    );

    const insights = await (
      await ownerRequest.get(`${apiOrigin}/api/insights?timezone=UTC`)
    ).json();
    expect(insights.calorieTarget).toBe(1900);
    expect(insights.calorieTargets[0].date).toBe(insights.fromDate);
    expect(insights.calorieTargets.at(-1).date).toBe(insights.toDate);
    expect(targetsOf(insights.calorieTargets)[recent]).toEqual({
      date: recent,
      targetKcal: 2400,
      cheatDay: true,
    });
  });

  test("should report no cheat day and no latest target before one is set", async ({
    ownerRequest,
    apiOrigin,
  }) => {
    const summary = await (
      await ownerRequest.get(`${apiOrigin}/api/dashboard/summary?timezone=UTC`)
    ).json();
    expect(summary.cheatDayCount).toBe(0);
    expect(summary.latestCheatDayTarget).toBeNull();
    expect(
      summary.calorieTargets.every(({ cheatDay }: CalorieTarget) => !cheatDay),
    ).toBe(true);
  });

  test("should keep the cheat days of the partner profile apart", async ({
    ownerRequest,
    apiOrigin,
  }) => {
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { partnerProfileEnabled: true },
    });
    const date = dateOffset(1);
    const put = await ownerRequest.put(
      `${apiOrigin}/api/cheat-days/${date}?profile=partner`,
      { data: { dailyCalorieTarget: 1700 } },
    );
    expect(put.status()).toBe(200);

    const day = (profile: string) =>
      ownerRequest
        .get(`${apiOrigin}/api/days/${date}?timezone=UTC&profile=${profile}`)
        .then((response) => response.json());
    expect((await day("partner")).calorieGoal).toMatchObject({
      targetKcal: 1700,
      cheatDay: true,
    });
    expect((await day("owner")).calorieGoal.cheatDay).toBe(false);

    const summary = await (
      await ownerRequest.get(
        `${apiOrigin}/api/dashboard/summary?timezone=UTC&profile=owner`,
      )
    ).json();
    expect(summary.cheatDayCount).toBe(0);
    expect(summary.latestCheatDayTarget).toBeNull();
  });

  test("should refuse a bad date or target, and a client with no session", async ({
    ownerRequest,
    anonymousRequest,
    apiOrigin,
  }) => {
    const date = dateOffset(1);
    for (const [path, data] of [
      ["2026-13-40", { dailyCalorieTarget: 2000 }],
      ["tomorrow", { dailyCalorieTarget: 2000 }],
      [date, { dailyCalorieTarget: -1 }],
      [date, { dailyCalorieTarget: 100_001 }],
      [date, { dailyCalorieTarget: "2000" }],
      [date, {}],
    ] as const) {
      const response = await ownerRequest.put(
        `${apiOrigin}/api/cheat-days/${path}`,
        { data },
      );
      expect(response.status(), `${path} ${JSON.stringify(data)}`).toBe(400);
    }
    const badDelete = await ownerRequest.delete(
      `${apiOrigin}/api/cheat-days/tomorrow`,
    );
    expect(badDelete.status()).toBe(400);

    const unsigned = await anonymousRequest.put(
      `${apiOrigin}/api/cheat-days/${date}`,
      {
        data: { dailyCalorieTarget: 2000 },
        headers: { origin: apiOrigin },
      },
    );
    expect(unsigned.status()).toBe(401);
    const unsignedDelete = await anonymousRequest.delete(
      `${apiOrigin}/api/cheat-days/${date}`,
      { headers: { origin: apiOrigin } },
    );
    expect(unsignedDelete.status()).toBe(401);
  });

  test("should show the same targets on the public pages and let a visitor change none", async ({
    ownerRequest,
    anonymousRequest,
    apiOrigin,
  }) => {
    const date = dateOffset(1);
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { publicViewEnabled: true, dailyCalorieTarget: 1900 },
    });
    await ownerRequest.put(`${apiOrigin}/api/cheat-days/${date}`, {
      data: { dailyCalorieTarget: 2400 },
    });

    const summary = await (
      await anonymousRequest.get(
        `${apiOrigin}/api/public/dashboard/summary?timezone=UTC`,
      )
    ).json();
    expect(summary.cheatDayCount).toBe(1);
    expect(summary.latestCheatDayTarget).toBe(2400);
    expect(summary.trend.calorieTargets).toHaveLength(30);
    const day = await (
      await anonymousRequest.get(
        `${apiOrigin}/api/public/days/${date}?timezone=UTC`,
      )
    ).json();
    expect(day.calorieGoal).toEqual({ targetKcal: 2400, cheatDay: true });
    const insights = await (
      await anonymousRequest.get(
        `${apiOrigin}/api/public/insights?timezone=UTC`,
      )
    ).json();
    expect(
      insights.calorieTargets.find(
        (target: CalorieTarget) => target.date === date,
      ),
    ).toEqual({ date, targetKcal: 2400, cheatDay: true });

    const write = await anonymousRequest.put(
      `${apiOrigin}/api/public/cheat-days/${date}`,
      { data: { dailyCalorieTarget: 1 }, headers: { origin: apiOrigin } },
    );
    expect(write.status()).toBe(401);
  });
});
