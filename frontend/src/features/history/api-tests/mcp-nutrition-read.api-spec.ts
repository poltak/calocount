import { expect } from "@playwright/test";
import { test } from "../../core/api-tests/api-test.js";

test.describe("nutrition reads", () => {
  test("should use the saved timezone and distinguish unlogged days, unknown nutrients and zero", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    const settings = await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { timezone: "Asia/Ho_Chi_Minh" },
    });
    expect(settings.status()).toBe(200);
    await agent.callTool("add_meals", {
      meals: [
        {
          request_id: crypto.randomUUID(),
          name: "Breakfast",
          kcal: 400,
          protein: 20,
          carbs: 50,
          fat: 8,
          nutrients: { magnesiumMg: 0 },
          eaten_at: "2026-09-11T23:30:00Z",
        },
      ],
    });
    const result = await agent.callTool("get_nutrition_summary", {
      start_date: "2026-09-11",
      end_date: "2026-09-12",
    });
    expect(result.isError ?? false).toBe(false);
    expect(result.structuredContent).toMatchObject({
      timezone: "Asia/Ho_Chi_Minh",
      days: [
        {
          date: "2026-09-11",
          status: "unlogged",
          mealCount: 0,
          nutrients: { magnesiumMg: { recordedAmount: null, complete: false } },
        },
        {
          date: "2026-09-12",
          status: "logged",
          mealCount: 1,
          totals: { caloriesKcal: 400 },
          nutrients: {
            magnesiumMg: { recordedAmount: 0, complete: true },
            zincMg: { recordedAmount: null, complete: false },
          },
        },
      ],
    });
    const history = await agent.callTool("get_nutrition_history", {
      start_date: "2026-09-12",
      end_date: "2026-09-12",
    });
    expect(history.structuredContent).toMatchObject({
      timezone: "Asia/Ho_Chi_Minh",
      meals: [
        {
          date: "2026-09-12",
          items: [
            { name: "Breakfast", nutrients: { magnesiumMg: 0, zincMg: null } },
          ],
        },
      ],
    });
  });
  test("should give each day its calorie target and whether it is a cheat day", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { timezone: "UTC", dailyCalorieTarget: 1900 },
    });
    const cheat = await ownerRequest.put(
      `${apiOrigin}/api/cheat-days/2026-09-12`,
      { data: { dailyCalorieTarget: 2600 } },
    );
    expect(cheat.status()).toBe(200);

    const result = await agent.callTool("get_nutrition_summary", {
      start_date: "2026-09-11",
      end_date: "2026-09-12",
    });

    expect(result.isError ?? false).toBe(false);
    expect(result.structuredContent).toMatchObject({
      days: [
        { date: "2026-09-11", calorieTarget: 1900, cheatDay: false },
        { date: "2026-09-12", calorieTarget: 2600, cheatDay: true },
      ],
      currentTargets: { caloriesKcal: 1900 },
    });
  });
  test("should page the range with a cursor and refuse an oversized range", async ({
    agent,
  }) => {
    await agent.callTool("add_meals", {
      meals: ["2026-09-11T08:00:00Z", "2026-09-12T08:00:00Z"].map(
        (eaten_at) => ({
          request_id: crypto.randomUUID(),
          name: eaten_at,
          eaten_at,
          kcal: 100,
          protein: 10,
          carbs: 10,
          fat: 2,
        }),
      ),
    });
    const range = {
      start_date: "2026-09-11",
      end_date: "2026-09-12",
      page_size: 1,
    };
    const first = await agent.callTool("get_nutrition_history", range);
    expect(first.structuredContent).toMatchObject({
      has_more: true,
      next_cursor: expect.any(String),
      meals: [{ date: "2026-09-12" }],
    });
    const { next_cursor: cursor } = first.structuredContent as {
      next_cursor: string;
    };
    const second = await agent.callTool("get_nutrition_history", {
      ...range,
      cursor,
    });
    expect(second.structuredContent).toMatchObject({
      has_more: false,
      next_cursor: null,
      meals: [{ date: "2026-09-11" }],
    });
    for (const tool of ["get_nutrition_history", "get_nutrition_summary"]) {
      const refused = await agent.callTool(tool, {
        start_date: "2025-01-01",
        end_date: "2026-01-02",
      });
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({
        error: { code: "date_range_too_large" },
      });
    }
  });
  test.describe("protein goal", () => {
    const range = { start_date: "2026-09-11", end_date: "2026-09-12" };

    test("should give the goal per kilogram as grams for the latest weight", async ({
      agent,
      ownerRequest,
      apiOrigin,
    }) => {
      for (const [logicalDate, weightKg] of [
        ["2026-08-01", 70],
        ["2026-09-01", 64.9],
      ] as const) {
        const saved = await ownerRequest.put(`${apiOrigin}/api/weights`, {
          data: { logicalDate, weightKg },
        });
        expect(saved.status()).toBe(200);
      }
      const settings = await ownerRequest.patch(`${apiOrigin}/api/settings`, {
        data: {
          dailyProteinTargetG: 140,
          proteinGoalMode: "gramsPerKg",
          dailyProteinTargetPerKg: 2,
        },
      });
      expect(settings.status()).toBe(200);
      const result = await agent.callTool("get_nutrition_summary", range);
      expect(result.structuredContent).toMatchObject({
        currentTargets: {
          protein: {
            mode: "gramsPerKg",
            grams: 129.8,
            gramsPerKg: 2,
            weightKg: 64.9,
            weightDate: "2026-09-01",
          },
        },
        goalChanges: [
          { protein: { mode: "gramsPerKg", grams: null, gramsPerKg: 2 } },
        ],
      });
    });

    test("should give no grams for a goal per kilogram without a weight", async ({
      agent,
      ownerRequest,
      apiOrigin,
    }) => {
      const settings = await ownerRequest.patch(`${apiOrigin}/api/settings`, {
        data: {
          dailyProteinTargetG: 140,
          proteinGoalMode: "gramsPerKg",
          dailyProteinTargetPerKg: 2,
        },
      });
      expect(settings.status()).toBe(200);
      const result = await agent.callTool("get_nutrition_summary", range);
      expect(result.structuredContent).toMatchObject({
        currentTargets: {
          protein: {
            mode: "gramsPerKg",
            grams: null,
            gramsPerKg: 2,
            weightKg: null,
            weightDate: null,
          },
        },
      });
    });

    test("should give the fixed grams for a fixed goal", async ({
      agent,
      ownerRequest,
      apiOrigin,
    }) => {
      const weight = await ownerRequest.put(`${apiOrigin}/api/weights`, {
        data: { logicalDate: "2026-09-01", weightKg: 64.9 },
      });
      expect(weight.status()).toBe(200);
      const settings = await ownerRequest.patch(`${apiOrigin}/api/settings`, {
        data: { dailyProteinTargetG: 140, proteinGoalMode: "grams" },
      });
      expect(settings.status()).toBe(200);
      const result = await agent.callTool("get_nutrition_summary", range);
      expect(result.structuredContent).toMatchObject({
        currentTargets: {
          protein: {
            mode: "grams",
            grams: 140,
            weightKg: null,
            weightDate: null,
          },
        },
        goalChanges: [{ protein: { mode: "grams", grams: 140 } }],
      });
    });
  });
});
