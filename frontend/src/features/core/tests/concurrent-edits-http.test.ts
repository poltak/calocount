import { describe, expect, it } from "vitest";
import { createFullApplication } from "./full-application.js";
import { seedEntry } from "../../entries/ui/entry-test-helpers.js";

async function setup() {
  const app = await createFullApplication();
  const patch = (path: string, data: unknown) =>
    app.transport.fetch(`http://app.test/api/${path}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const overlap = async ({
    path,
    stale,
    winner,
  }: {
    path: string;
    stale: unknown;
    winner: unknown;
  }) => {
    const hold = app.backend.databaseControls.holdNextBatch();
    const pending = patch(path, stale);
    await hold.reached;
    try {
      expect((await patch(path, winner)).status).toBe(200);
    } finally {
      hold.release();
    }
    expect((await pending).status).toBe(409);
  };
  return { app, patch, overlap };
}

describe("overlapping edits over HTTP", () => {
  it.each([
    { caption: "Stale" },
    { caption: "Stale", items: [{ name: "Tea", calories: 10 }] },
  ])(
    "should keep the winning items, totals and revision after a stale edit %j",
    async (stale) => {
      const { app, overlap } = await setup();
      const id = await seedEntry(app, { name: "Rice" });
      await overlap({
        path: `meals/${id}`,
        stale,
        winner: { caption: "Beans", items: [{ name: "Beans", calories: 200 }] },
      });
      const response = await app.transport.fetch(
        `http://app.test/api/meals/${id}`,
      );
      expect((await response.json()).meal).toMatchObject({
        caption: "Beans",
        totalCalories: 200,
        items: [{ name: "Beans", calories: 200 }],
      });
      const revisions = await app.backend.db
        .selectFrom("mealRevisions")
        .select("afterJson")
        .execute();
      expect(revisions).toHaveLength(1);
      expect(revisions.map((row) => JSON.parse(row.afterJson))).toMatchObject([
        {
          meal: { caption: "Beans", totalCalories: 200 },
          items: [{ name: "Beans", calories: 200 }],
        },
      ]);
    },
  );

  it.each([
    { timezone: "Asia/Ho_Chi_Minh" },
    { timezone: "Asia/Ho_Chi_Minh", dailyCalorieTarget: 2200 },
  ])("should record only saved goals after a stale edit %j", async (stale) => {
    const { app, patch, overlap } = await setup();
    expect(
      (await patch("settings", { dailyCalorieTarget: 1800, timezone: "UTC" }))
        .status,
    ).toBe(200);
    await overlap({
      path: "settings",
      stale,
      winner: { dailyCalorieTarget: 2000 },
    });
    const response = await app.transport.fetch("http://app.test/api/settings");
    expect((await response.json()).settings).toMatchObject({
      dailyCalorieTarget: 2000,
      timezone: "UTC",
    });
    const history = await app.backend.db
      .selectFrom("goalChanges")
      .select("dailyCalorieTarget")
      .orderBy("changedAt")
      .execute();
    expect(history.map((row) => row.dailyCalorieTarget)).toEqual([1800, 2000]);
  });
});
