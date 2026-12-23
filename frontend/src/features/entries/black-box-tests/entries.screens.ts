import type { Page } from "@playwright/test";
import { test, TEST_TIME } from "../../core/black-box-tests/black-box-test.js";
import {
  captureScreens,
  seedThroughApi,
} from "../../core/tests/browser/screens.js";
import { CheatDayPageObject } from "./cheat-day-page-object.js";
import { daysAgo, fullDayLabel, TodayPageObject } from "./today-page-object.js";

const DAY_MS = 86_400_000;
const OWNER = { route: "/owner", url: "/owner", contentRoot: "#root" };

/** A calendar day in a timezone, as `YYYY-MM-DD`. */
function dayIn({
  timeZone,
  offsetDays,
}: {
  timeZone: string;
  offsetDays: number;
}) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(
    TEST_TIME + offsetDays * DAY_MS,
  );
}

const tomorrowButton = () =>
  `Tomorrow, ${fullDayLabel(new Date(TEST_TIME + DAY_MS))}, planning day`;

/** Log an entry and keep it in the saved entries. Returns the saved entry ID. */
async function seedSaved(
  page: Page,
  {
    consumedAt = TEST_TIME,
    ...item
  }: {
    name: string;
    calories: number;
    proteinG: number;
    carbsG?: number;
    fatG?: number;
    consumedAt?: number;
  },
): Promise<string> {
  const { meal } = await seedThroughApi<{ meal: { id: string } }>(
    page,
    "/api/meals",
    { caption: "Added from dashboard", consumedAt, items: [item] },
  );
  const { entry } = await seedThroughApi<{ entry: { id: string } }>(
    page,
    "/api/saved-entries",
    { sourceEntryId: meal.id },
  );
  return entry.id;
}

async function seedPlan(
  page: Page,
  {
    date,
    timezone,
    name,
    calories,
    proteinG,
  }: {
    date: string;
    timezone: string;
    name: string;
    calories: number;
    proteinG: number;
  },
) {
  await seedThroughApi(page, "/api/planned-entries", {
    date,
    timezone,
    entry: { caption: name, items: [{ name, calories, proteinG }] },
  });
}

test("weight history across years", async ({ page, recordEarlierWeight }) => {
  await recordEarlierWeight({ date: daysAgo(365), weightKg: 70 });
  const today = new TodayPageObject(page);
  await today.goto();
  await today.saveWeight(70, { editing: false });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "weight-years",
      steps: [
        {
          role: "combobox",
          name: "Weight trend range",
          action: "selectOption",
          option: "All time",
        },
        {
          role: "button",
          name: `${fullDayLabel(daysAgo(0)).replace(/^[^,]+, /, "")}: 70 kilograms`,
          action: "focus",
        },
      ],
    },
  ]);
});

test("dashboard with plans", async ({ page }) => {
  const today = dayIn({ timeZone: "UTC", offsetDays: 0 });
  const bowl = await seedSaved(page, {
    name: "Chicken rice bowl with a very long name that keeps going",
    calories: 650,
    proteinG: 45,
    carbsG: 72.5,
    fatG: 19,
  });
  const yogurt = await seedSaved(page, {
    consumedAt: TEST_TIME - 60 * 60_000,
    name: "Greek yogurt",
    calories: 180,
    proteinG: 20,
  });
  await seedSaved(page, {
    name: "Oat bowl with berries",
    consumedAt: TEST_TIME - 4 * 60 * 60_000,
    calories: 420,
    proteinG: 18,
  });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "planned-empty",
      steps: [{ name: "Nothing planned for this day.", action: "waitFor" }],
    },
  ]);
  await seedThroughApi(page, "/api/planned-entries", {
    date: today,
    timezone: "UTC",
    savedEntryIds: [bowl, yogurt],
  });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "plans-one-ticked",
      steps: [
        {
          role: "checkbox",
          name: "Select Oat bowl with berries to plan",
          action: "click",
        },
        { role: "button", name: "Plan selected (1)", action: "waitFor" },
      ],
    },
    {
      ...OWNER,
      state: "consume-open",
      steps: [
        { role: "button", name: "Consume Greek yogurt", action: "click" },
        { role: "button", name: "Log", action: "waitFor" },
      ],
    },
  ]);
  // The page remembers the open details, so they open once for all the captures.
  const dashboard = new TodayPageObject(page);
  await dashboard.goto();
  await dashboard.showNutritionDetails();
  await captureScreens(page, [
    {
      ...OWNER,
      state: "plans-with-plans-totals",
      steps: [
        {
          role: "button",
          name: "+830 planned Calories: include planned meals in the totals",
          action: "click",
        },
        { role: "button", name: "Open calendar", action: "click" },
        { role: "heading", name: "Nutrition overview", action: "waitFor" },
      ],
    },
  ]);
});

test("tomorrow", async ({ page }) => {
  await seedSaved(page, { name: "Greek yogurt", calories: 180, proteinG: 20 });
  await seedPlan(page, {
    date: dayIn({ timeZone: "UTC", offsetDays: 1 }),
    timezone: "UTC",
    name: "Tomorrow lunch",
    calories: 700,
    proteinG: 40,
  });
  const openTomorrow = {
    role: "button",
    name: tomorrowButton(),
    action: "click",
  } as const;
  await captureScreens(page, [
    {
      ...OWNER,
      state: "tomorrow",
      steps: [
        openTomorrow,
        {
          role: "button",
          name: "Delete Tomorrow lunch from the plan",
          action: "waitFor",
        },
      ],
    },
    {
      ...OWNER,
      state: "tomorrow-form",
      steps: [
        openTomorrow,
        {
          role: "button",
          name: "Delete Tomorrow lunch from the plan",
          action: "waitFor",
        },
        { role: "button", name: "Add entry", action: "click" },
        { name: "Plan an entry", action: "waitFor" },
      ],
    },
  ]);
});

test("cheat day", async ({ page }) => {
  await seedThroughApi(page, "/api/meals", {
    caption: "Added from dashboard",
    items: [{ name: "Birthday dinner", calories: 2600, proteinG: 70 }],
  });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "cheat-form-open",
      steps: [
        { role: "button", name: "Make this a cheat day", action: "click" },
        { role: "form", name: "Cheat day", action: "waitFor" },
      ],
    },
  ]);
  // Each capture opens the page again, so the cheat day is made before it, through the page.
  await new TodayPageObject(page).goto();
  await new CheatDayPageObject(page).markAsCheatDay({ target: 2800 });
  await captureScreens(page, [
    {
      ...OWNER,
      state: "cheat-day-marked",
      steps: [{ role: "button", name: "Remove cheat day", action: "waitFor" }],
    },
  ]);
});

// The owner plans in Samoa (UTC-11) and opens the page in Kiritimati (UTC+14),
// where the plan belongs to the day before today.
test.describe("a day before today", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("past day with a plan", async ({ page }) => {
    await seedSaved(page, {
      name: "Greek yogurt",
      calories: 180,
      proteinG: 20,
    });
    await seedPlan(page, {
      date: dayIn({ timeZone: "Pacific/Kiritimati", offsetDays: -1 }),
      timezone: "Pacific/Pago_Pago",
      name: "Past stew",
      calories: 520,
      proteinG: 33,
    });
    await captureScreens(page, [
      {
        ...OWNER,
        state: "past-day",
        steps: [
          { role: "button", name: "Previous day", action: "click" },
          {
            role: "button",
            name: "Move Past stew to today",
            action: "waitFor",
          },
        ],
      },
    ]);
  });
});

test("skipped day and calendar", async ({ page }) => {
  await new TodayPageObject(page).goto();
  const controls = new CheatDayPageObject(page);
  await controls.skipButton.click();
  await controls.skippedDay.waitFor();
  await captureScreens(page, [
    {
      route: "/owner",
      url: "/owner",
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
