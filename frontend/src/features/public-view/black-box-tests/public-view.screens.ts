import { test, TEST_TIME } from "../../core/black-box-tests/black-box-test.js";
import {
  captureScreens,
  seedThroughApi,
} from "../../core/tests/browser/screens.js";
import { CheatDayPageObject } from "../../entries/black-box-tests/cheat-day-page-object.js";
import { TodayPageObject } from "../../entries/black-box-tests/today-page-object.js";
import { SettingsPageObject } from "../../settings/black-box-tests/settings-page-object.js";

test("public dashboard", async ({ page, visitorPage }) => {
  const meals = [
    {
      name: "Chicken rice bowl with a very long name that keeps going",
      calories: 650,
      proteinG: 45,
    },
    { name: "Greek yogurt", calories: 180, proteinG: 20 },
    { name: "Oat bowl with berries", calories: 420, proteinG: 18 },
  ];
  for (const [index, item] of meals.entries()) {
    await seedThroughApi(page, "/api/meals", {
      caption: "Added from dashboard",
      consumedAt: TEST_TIME - index * 60 * 60_000,
      items: [item],
    });
  }
  // The public view is a setting of the owner, so the owner turns it on through the page.
  const today = new TodayPageObject(page);
  await today.goto();
  const settings = new SettingsPageObject(page);
  await settings.open();
  await settings
    .field("Show my log to anyone who opens the site address")
    .check();
  await settings.save();
  const dashboard = { route: "/", url: "/", contentRoot: "#root" };
  const year = {
    ...dashboard,
    steps: [
      {
        role: "combobox",
        name: "Weight trend range",
        action: "selectOption",
        option: "Past year",
      },
    ],
  } as const;
  await captureScreens(visitorPage, [
    dashboard,
    { ...year, state: "weight-year-empty" },
  ]);
  await today.saveWeight(70, { editing: false });
  await captureScreens(visitorPage, [{ ...year, state: "weight-year" }]);
  const controls = new CheatDayPageObject(page);
  await controls.skipButton.click();
  await controls.skippedDay.waitFor();
  await captureScreens(visitorPage, [
    {
      route: "/",
      url: "/",
      contentRoot: "#root",
      state: "skipped-day",
      steps: [
        { role: "region", name: "Tracking skipped", action: "waitFor" },
        { role: "button", name: "Open calendar", action: "click" },
        { name: "Skipped", action: "waitFor" },
      ],
    },
  ]);
});
