import type { Page } from "@playwright/test";
import { test, TEST_TIME } from "../../core/black-box-tests/black-box-test.js";
import {
  captureScreens,
  seedThroughApi,
} from "../../core/tests/browser/screens.js";
import { daysAgo } from "./today-page-object.js";

const OWNER = { route: "/owner", url: "/owner", contentRoot: "#root" };
const DUPLICATE = {
  role: "button",
  name: "Duplicate Oat bowl",
  action: "click",
} as const;
const PREVIOUS_DAY = {
  role: "button",
  name: "Previous day",
  action: "click",
} as const;

/** An entry of today and one of the day before, so that the streak shows. */
async function seedTwoDays(page: Page) {
  for (const [name, date] of [
    ["Oat bowl", new Date(TEST_TIME)],
    ["Yesterday soup", daysAgo(1)],
  ] as const) {
    await seedThroughApi(page, "/api/meals", {
      caption: "Added from dashboard",
      consumedAt: date.getTime(),
      items: [{ name, calories: 420, proteinG: 18 }],
    });
  }
}

test("messages", async ({ page }) => {
  await seedTwoDays(page);
  await captureScreens(page, [
    {
      ...OWNER,
      state: "message-error",
      offlineBeforeSteps: true,
      steps: [
        DUPLICATE,
        { name: "The change could not be made.", action: "waitFor" },
      ],
    },
    {
      ...OWNER,
      state: "message-focused",
      offlineBeforeSteps: true,
      steps: [
        DUPLICATE,
        {
          role: "dialog",
          name: "The change could not be made.",
          action: "focus",
        },
      ],
    },
    {
      ...OWNER,
      state: "message-result",
      // The steps run four times on the same data, so they must not add a second row with the name of a button.
      steps: [
        { role: "button", name: "Plan Oat bowl again", action: "click" },
        { name: "Planned a copy for today.", action: "waitFor" },
      ],
    },
  ]);
});

test("a day that fails", async ({ page }) => {
  await seedTwoDays(page);
  await captureScreens(page, [
    {
      ...OWNER,
      state: "day-unavailable",
      offlineBeforeSteps: true,
      steps: [
        PREVIOUS_DAY,
        { name: "This day could not be loaded", action: "waitFor" },
      ],
    },
  ]);
});

test("a day that loads", async ({ page, holdRequests }) => {
  await seedTwoDays(page);
  await holdRequests({
    page,
    kind: "reads",
    path: `/api/days/${daysAgo(1).toISOString().slice(0, 10)}`,
  });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "day-loading",
      steps: [PREVIOUS_DAY, { name: "Loading…", action: "waitFor" }],
    },
  ]);
});
