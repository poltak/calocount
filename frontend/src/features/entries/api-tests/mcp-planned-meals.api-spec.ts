import { expect } from "@playwright/test";
import { test, TEST_TIME } from "../../core/api-tests/api-test.js";
import type { McpClient } from "../../core/api-tests/mcp-client.js";

/** A tool result that the test reads by path. */
// oxlint-disable-next-line no-explicit-any -- The structured content of a tool is untyped JSON.
type Loose = Record<string, any>;

const DAY_MS = 86_400_000;

function dateKey(offsetDays: number) {
  return new Date(TEST_TIME + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function estimate(overrides: Record<string, unknown> = {}) {
  return {
    request_id: crypto.randomUUID(),
    name: "Planned rice bowl",
    kcal: 600,
    protein: 30,
    carbs: 80,
    fat: 15,
    ...overrides,
  };
}

async function call(agent: McpClient, name: string, args: unknown) {
  const result = await agent.callTool(name, args);
  expect(result.isError ?? false, JSON.stringify(result)).toBe(false);
  return result.structuredContent as Loose;
}

async function plan(agent: McpClient, meal = estimate(), date = dateKey(0)) {
  const { plans } = await call(agent, "plan_meals", { date, meals: [meal] });
  return plans[0] as { plan_id: string; revision: number };
}

async function history(agent: McpClient) {
  return call(agent, "get_nutrition_history", {
    start_date: dateKey(0),
    end_date: dateKey(1),
  });
}

test.beforeEach(async ({ ownerRequest, apiOrigin }) => {
  const settings = await ownerRequest.patch(`${apiOrigin}/api/settings`, {
    data: { timezone: "UTC" },
  });
  expect(settings.status()).toBe(200);
});

test.describe("planned meals of an agent", () => {
  test("should replan a dashboard meal from history and use the date target throughout", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    const date = dateKey(0);
    const created = await ownerRequest.post(`${apiOrigin}/api/meals`, {
      data: { caption: "Soup", items: [{ name: "Soup", calories: 250 }] },
    });
    expect(created.status()).toBe(201);
    const read = await history(agent);
    const meal_id = read.meals[0].meal_id;
    expect(meal_id).toEqual((await created.json()).meal.id);
    await call(agent, "manage_cheat_day", {
      action: "set",
      date,
      calorie_target: 2600,
    });
    const summary = await call(agent, "get_nutrition_summary", {
      start_date: date,
      end_date: date,
    });
    const target = summary.days[0].calorieTarget;
    expect(target).toBe(2600);
    const planned = await call(agent, "plan_meals", {
      date,
      meals: [{ request_id: crypto.randomUUID(), meal_id }],
    });
    expect(planned.plans[0].totals.caloriesKcal).toBe(250);
    const { plan_id, revision } = planned.plans[0];
    const updated = await call(agent, "manage_planned_meal", {
      action: "update",
      plan_id,
      revision,
      caption: "Another soup",
    });
    const eaten = await call(agent, "manage_planned_meal", {
      action: "consume",
      plan_id,
      revision: updated.plan.revision,
    });
    for (const result of [planned, updated, eaten]) {
      expect(result.day_totals.goals.caloriesKcal).toBe(target);
    }
  });

  test("should count a plan as planned and projected, not as eaten", async ({
    agent,
  }) => {
    await call(agent, "add_meals", {
      meals: [
        {
          ...estimate({ name: "Eaten oats", kcal: 400, protein: 20 }),
          eaten_at: new Date(TEST_TIME).toISOString(),
        },
      ],
    });

    const planned = await call(agent, "plan_meals", {
      date: dateKey(0),
      meals: [estimate({ meal_type: "dinner" })],
    });

    expect(planned.plans).toHaveLength(1);
    expect(planned.plans[0]).toMatchObject({
      revision: 1,
      date: dateKey(0),
      caption: "Planned rice bowl",
      meal_type: "dinner",
      totals: { caloriesKcal: 600, proteinG: 30 },
    });
    expect(planned.day_totals).toMatchObject({
      date: dateKey(0),
      eaten: { caloriesKcal: 400, proteinG: 20 },
      planned: { caloriesKcal: 600, proteinG: 30 },
      projected: { caloriesKcal: 1000, proteinG: 50 },
    });
    const summary = await call(agent, "get_nutrition_summary", {
      start_date: dateKey(0),
      end_date: dateKey(0),
    });
    expect(summary.days[0]).toMatchObject({
      mealCount: 1,
      totals: { caloriesKcal: 400 },
      planned: { mealCount: 1, totals: { caloriesKcal: 600 } },
      projected: { caloriesKcal: 1000, proteinG: 50 },
    });
    const read = await history(agent);
    expect(read.meals).toHaveLength(1);
    expect(read.planned_meals).toMatchObject([
      { plan_id: planned.plans[0].plan_id, caption: "Planned rice bowl" },
    ]);
  });

  test("should plan from a saved entry and from the list of saved entries", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    const created = await ownerRequest.post(`${apiOrigin}/api/meals`, {
      data: {
        caption: "Saved soup",
        mealType: "lunch",
        consumedAt: TEST_TIME,
        items: [{ name: "Soup", calories: 250, proteinG: 12 }],
      },
    });
    const { meal } = await created.json();
    const saved = await ownerRequest.post(`${apiOrigin}/api/saved-entries`, {
      data: { sourceEntryId: meal.id },
    });
    expect(saved.status()).toBeLessThan(300);

    const { saved_entries: entries } = await call(
      agent,
      "list_saved_entries",
      {},
    );
    expect(entries).toMatchObject([
      {
        name: "Soup",
        caption: "Saved soup",
        meal_type: "lunch",
        totals: { caloriesKcal: 250, proteinG: 12 },
        items: [{ name: "Soup", caloriesKcal: 250 }],
      },
    ]);
    const planned = await call(agent, "plan_meals", {
      date: dateKey(0),
      meals: [
        {
          request_id: crypto.randomUUID(),
          saved_entry_id: entries[0].saved_entry_id,
        },
      ],
    });

    expect(planned.plans[0]).toMatchObject({
      caption: "Saved soup",
      totals: { caloriesKcal: 250 },
    });
  });

  test("should plan once when the agent sends the same request_id again", async ({
    agent,
  }) => {
    const meal = estimate();

    const first = await call(agent, "plan_meals", {
      date: dateKey(0),
      meals: [meal],
    });
    const again = await call(agent, "plan_meals", {
      date: dateKey(0),
      meals: [meal],
    });

    expect(again.plans).toMatchObject([{ plan_id: first.plans[0].plan_id }]);
    expect((await history(agent)).planned_meals).toHaveLength(1);
  });

  test("should plan tomorrow and refuse two days ahead", async ({ agent }) => {
    await call(agent, "plan_meals", {
      date: dateKey(1),
      meals: [estimate()],
    });
    const refused = await agent.callTool("plan_meals", {
      date: dateKey(2),
      meals: [estimate()],
    });

    expect(await history(agent)).toMatchObject({
      planned_meals: [{ date: dateKey(1) }],
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "invalid_request" },
    });
  });

  test("should log a plan as eaten with its values, once", async ({
    agent,
  }) => {
    const { plan_id, revision } = await plan(agent);

    const eaten = await call(agent, "manage_planned_meal", {
      plan_id,
      action: "consume",
      revision,
    });
    const again = await call(agent, "manage_planned_meal", {
      plan_id,
      action: "consume",
      revision,
    });

    expect(again.meal_id).toBe(eaten.meal_id);
    expect(eaten.day_totals).toMatchObject({
      eaten: { caloriesKcal: 600, proteinG: 30 },
      planned: { caloriesKcal: 0 },
    });
    const read = await history(agent);
    expect(read.planned_meals).toEqual([]);
    expect(read.meals).toMatchObject([
      { totals: { caloriesKcal: 600, proteinG: 30 } },
    ]);
  });

  test("should log the replacement meal when the owner ate another portion", async ({
    agent,
  }) => {
    const { plan_id, revision } = await plan(agent);

    await call(agent, "manage_planned_meal", {
      plan_id,
      action: "consume",
      revision,
      meal: { name: "Half bowl", kcal: 300, protein: 15, carbs: 40, fat: 7 },
    });

    expect((await history(agent)).meals).toMatchObject([
      {
        totals: { caloriesKcal: 300, proteinG: 15 },
        items: [{ name: "Half bowl", caloriesKcal: 300 }],
      },
    ]);
  });

  test("should refuse a stale revision and log nothing", async ({ agent }) => {
    const { plan_id, revision } = await plan(agent);
    await call(agent, "manage_planned_meal", {
      plan_id,
      action: "update",
      revision,
      caption: "Renamed bowl",
    });

    const stale = await agent.callTool("manage_planned_meal", {
      plan_id,
      action: "consume",
      revision,
    });

    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({
      error: { code: "plan_changed" },
    });
    const read = await history(agent);
    expect(read.meals).toEqual([]);
    expect(read.planned_meals).toMatchObject([
      { caption: "Renamed bowl", revision: 2 },
    ]);
  });

  test("should update a plan and then delete it", async ({ agent }) => {
    const { plan_id, revision } = await plan(agent);

    const updated = await call(agent, "manage_planned_meal", {
      plan_id,
      action: "update",
      revision,
      date: dateKey(1),
      meal: { name: "Big bowl", kcal: 900, protein: 45, carbs: 100, fat: 20 },
    });
    const deleted = await call(agent, "manage_planned_meal", {
      plan_id,
      action: "delete",
    });

    expect(updated.plan).toMatchObject({
      revision: 2,
      date: dateKey(1),
      totals: { caloriesKcal: 900 },
    });
    expect(updated.day_totals).toMatchObject({
      date: dateKey(1),
      planned: { caloriesKcal: 900 },
    });
    expect(deleted).toMatchObject({
      deleted: true,
      day_totals: { planned: { caloriesKcal: 0 } },
    });
    expect((await history(agent)).planned_meals).toEqual([]);
  });

  test("should keep the plan of the partner profile apart from the owner", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { partnerProfileEnabled: true },
    });

    await call(agent, "plan_meals", {
      profile: "partner",
      date: dateKey(0),
      meals: [estimate()],
    });

    expect((await history(agent)).planned_meals).toEqual([]);
    const partner = await call(agent, "get_nutrition_history", {
      profile: "partner",
      start_date: dateKey(0),
      end_date: dateKey(0),
    });
    expect(partner.planned_meals).toHaveLength(1);
  });
});
