import { expect } from "@playwright/test";
import { test, TEST_TIME } from "../../core/api-tests/api-test.js";
import { McpClient } from "../../core/api-tests/mcp-client.js";
import { TodayPageObject } from "../black-box-tests/today-page-object.js";

const TOOLS = [
  "add_meals",
  "get_nutrition_history",
  "get_nutrition_summary",
  "get_weight_history",
  "list_saved_entries",
  "manage_cheat_day",
  "manage_planned_meal",
  "plan_meals",
  "update_meal",
];

function oatMeal(eatenAt: Date) {
  return {
    request_id: crypto.randomUUID(),
    name: "Agent oats",
    kcal: 410,
    protein: 18,
    carbs: 60,
    fat: 9,
    eaten_at: eatenAt.toISOString(),
  };
}

test.describe("an agent that the owner connected", () => {
  test("should list the Calocount tools", async ({ agent }) => {
    const tools = await agent.listTools();

    expect(tools.map((tool) => tool.name).toSorted()).toEqual(TOOLS);
  });

  test("should show a meal from the agent when the owner comes back to the open dashboard", async ({
    agent,
    ownerPage,
    returnToTab,
  }) => {
    const today = new TodayPageObject(ownerPage);
    await today.goto();
    await expect(today.entry("Agent oats")).toHaveCount(0);

    const result = await agent.callTool("add_meals", {
      meals: [oatMeal(new Date(TEST_TIME))],
    });
    await returnToTab(ownerPage);

    expect(result.isError ?? false).toBe(false);
    expect(result.structuredContent).toMatchObject({
      status: "batch_processed",
      created_count: 1,
      already_exists_count: 0,
    });
    await expect(today.entryMacros("Agent oats")).toContainText(
      "Energy410 kcal",
    );
  });

  test("should save a meal once when the agent sends the same request again", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    const meal = oatMeal(new Date("2026-04-12T12:00:00Z"));
    const first = await agent.callTool("add_meals", { meals: [meal] });
    const {
      meals: [{ meal_id }],
    } = first.structuredContent as { meals: [{ meal_id: string }] };
    const edited = await ownerRequest.patch(
      `${apiOrigin}/api/meals/${meal_id}`,
      { data: { items: [{ name: "Corrected", calories: 380 }] } },
    );
    expect(edited.status()).toBe(200);
    const { meal: current } = await edited.json();
    const again = await agent.callTool("add_meals", { meals: [meal] });

    expect(again.structuredContent).toMatchObject({
      created_count: 0,
      already_exists_count: 1,
    });
    const history = await agent.callTool("get_nutrition_history", {
      start_date: "2026-04-12",
      end_date: "2026-04-12",
    });
    expect(history.structuredContent).toMatchObject({
      meals: [
        {
          meal_id,
          totals: { caloriesKcal: 380 },
          items: [
            { id: current.items[0].id, name: "Corrected", caloriesKcal: 380 },
          ],
        },
      ],
    });
  });
});

test.describe("an MCP client with no token", () => {
  test("should be sent to the OAuth discovery documents", async ({
    anonymousRequest,
    apiOrigin,
  }) => {
    const client = new McpClient({
      request: anonymousRequest,
      origin: apiOrigin,
      accessToken: null,
    });

    const response = await client.send("tools/list");

    expect(response.status()).toBe(401);
    expect(response.headers()["www-authenticate"]).toContain(
      `resource_metadata="${apiOrigin}/.well-known/oauth-protected-resource`,
    );
  });
});

test.describe("meal batches", () => {
  test("should save several meals and return their daily totals", async ({
    agent,
  }) => {
    const first = oatMeal(new Date(TEST_TIME));
    const second = { ...oatMeal(new Date(TEST_TIME)), name: "Second oats" };
    const result = await agent.callTool("add_meals", {
      meals: [first, second],
    });
    expect(result.isError ?? false).toBe(false);
    expect(result.structuredContent).toMatchObject({
      created_count: 2,
      already_exists_count: 0,
      meals: [
        { request_id: first.request_id },
        { request_id: second.request_id },
      ],
      daily_totals: { kcal: 820, protein: 36, meal_count: 2 },
    });
  });
  test("should refuse an invalid field without saving any meal", async ({
    agent,
  }) => {
    const result = await agent.callTool("add_meals", {
      meals: [
        oatMeal(new Date(TEST_TIME)),
        { ...oatMeal(new Date(TEST_TIME)), kcal: -1 },
      ],
    });
    expect(result.isError).toBe(true);
    const date = new Date(TEST_TIME).toISOString().slice(0, 10);
    const history = await agent.callTool("get_nutrition_history", {
      start_date: date,
      end_date: date,
    });
    expect(history.structuredContent).toMatchObject({ meals: [] });
  });
});
