import { expect, it } from "vitest";
import { seedEntry } from "../../entries/ui/entry-test-helpers.js";
import { createFullApplication } from "./full-application.js";

it("should export more than 10,000 meals with their items and keep each profile separate", async () => {
  const { backend, frontend, transport } = await createFullApplication();
  await backend.seedMealHistory(10_001);
  const enabled = await frontend.api.settings.$patch({
    json: { partnerProfileEnabled: true },
  });
  expect(enabled.status).toBe(200);
  await seedEntry(
    { frontend: { ...frontend, api: frontend.partnerApi } },
    { name: "Partner meal" },
  );
  for (const [api, weightKg] of [
    [frontend.api, 70],
    [frontend.partnerApi, 80],
  ] as const) {
    const saved = await api.weights.$put({
      json: { logicalDate: "2026-02-01", weightKg },
    });
    expect(saved.status).toBe(200);
  }
  const response = await transport.fetch(
    "http://app.test/api/export?format=json",
  );
  expect(response.status).toBe(200);
  const { meals, weights } = (await response.json()) as {
    meals: { id: string; items: { name: string }[] }[];
    weights: unknown[];
  };
  expect(meals).toHaveLength(10_001);
  expect(new Set(meals.map((meal) => meal.id)).size).toBe(10_001);
  expect(
    meals.every(
      (meal, index) =>
        meal.id === `history-${10001 - index}` &&
        meal.items.length === 1 &&
        meal.items[0]?.name === `Meal ${10001 - index}`,
    ),
  ).toBe(true);
  expect(weights).toMatchObject([{ weightKg: 70 }]);
  const partner = await transport.fetch(
    "http://app.test/api/export?format=json&profile=partner",
  );
  expect(partner.status).toBe(200);
  expect(await partner.json()).toMatchObject({
    meals: [{ items: [{ name: "Partner meal" }] }],
    weights: [{ weightKg: 80 }],
  });
});
