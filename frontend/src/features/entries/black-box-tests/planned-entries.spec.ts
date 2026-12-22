import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { InsightsPageObject } from "../../insights/black-box-tests/insights-page-object.js";
import { DashboardPanelsPageObject } from "./dashboard-panels-page-object.js";
import { PlannedEntriesPageObject } from "./planned-entries-page-object.js";
import { daysAgo, TodayPageObject } from "./today-page-object.js";

test.describe("the owner plans meals", () => {
  test("should plan two saved entries together and count them only in the projected totals", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    await today.goto();
    await today.addEntry({
      name: "Oat bowl",
      calories: 300,
      protein: 20,
      carbs: 42.5,
      fat: 6,
    });
    await today.addEntry({ name: "Rice plate", calories: 100, protein: 5 });
    await today.saveEntryForLater("Oat bowl");
    await today.saveEntryForLater("Rice plate");
    await expect(planned.emptyNotice).toBeVisible();
    await expect(planned.tags).toHaveCount(0);
    await expect(planned.caloriesToggle).toBeHidden();

    await planned.savedEntryCheckbox("Oat bowl").check();
    await expect(planned.planSelectedButton(1)).toBeVisible();
    await planned.savedEntryCheckbox("Rice plate").check();
    await planned.planSelectedButton(2).click();

    await expect(planned.plannedPanel).toContainText("Planned 2");
    await expect(planned.planMacros("Oat bowl")).toContainText(
      "Energy300 kcal",
    );
    await expect(planned.planMacros("Oat bowl")).toContainText("Protein20 g");
    await expect(planned.planMacros("Oat bowl")).toContainText("Carbs42.5 g");
    await expect(planned.planMacros("Oat bowl")).toContainText("Fat6 g");
    await expect(planned.planMacros("Rice plate")).toContainText(
      "Energy100 kcal",
    );
    await expect(planned.planMacros("Rice plate")).toContainText("Protein5 g");
    await expect(planned.caloriesCard).toContainText("+400 planned");
    await expect(planned.planSelectedButton(2)).toBeHidden();
    await expect(today.calorieTotal(400)).toBeVisible();
    await expect(today.entriesPanel).toContainText("Entries 2");
    await page.reload();
    await expect(planned.plannedPanel).toContainText("Planned 2");
    await expect(today.calorieTotal(400)).toBeVisible();
    await expect(today.entriesPanel).toContainText("Entries 2");
  });

  test("should log a plan of today at the time in the form, and take it from the plan", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    const insights = new InsightsPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Soup", calories: 200, protein: 10 });
    await today.saveEntryForLater("Soup");
    await planned.planSavedEntries(["Soup"]);
    await expect(planned.caloriesCard).toContainText("+200 planned");

    await planned.openConsume("Soup");
    const time = await planned.consumeTimeField("Soup").inputValue();
    expect(time).toMatch(/^\d{2}:\d{2}$/);
    await planned.logButton("Soup").click();

    await expect(planned.plan("Soup")).toBeHidden();
    await expect(planned.emptyNotice).toBeVisible();
    await expect(today.entry("Soup")).toHaveCount(2);
    await expect(today.entry("Soup").last()).toContainText(time);
    await expect(today.calorieTotal(400)).toBeVisible();
    await expect(planned.tags).toHaveCount(0);
    await expect(planned.caloriesToggle).toBeHidden();
    await expect(insights.foodSource("Soup")).toContainText("2 entries");
    await page.reload();
    await expect(today.entry("Soup")).toHaveCount(2);
    await expect(today.calorieTotal(400)).toBeVisible();
  });

  test("should plan the values of the form, plan an eaten entry again, and delete a plan", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    await today.goto();

    await planned.addToPlan({
      name: "Pasta",
      calories: 650,
      protein: 25,
      carbs: 90,
      fat: 18,
    });

    await expect(planned.planMacros("Pasta")).toContainText("Energy650 kcal");
    await expect(planned.planMacros("Pasta")).toContainText("Protein25 g");
    await expect(planned.planMacros("Pasta")).toContainText("Carbs90 g");
    await expect(planned.planMacros("Pasta")).toContainText("Fat18 g");
    await expect(today.entry("Pasta")).toHaveCount(0);
    await expect(today.calorieTotal(0)).toBeVisible();
    await expect(planned.caloriesCard).toContainText("+650 planned");
    await planned.caloriesToggle.click();
    await expect(planned.caloriesCard).toContainText("650 / 2400");
    await expect(planned.caloriesCard).toContainText(
      "1750 kcal left with plans",
    );

    await today.addEntry({ name: "Salad", calories: 150 });
    await planned.planAgainButton("Salad").click();
    await expect(planned.plan("Salad")).toBeVisible();
    await expect(today.entry("Salad")).toHaveCount(1);

    await planned.deletePlan("Pasta");

    await expect(planned.plan("Pasta")).toBeHidden();
    await expect(planned.plannedPanel).toContainText("Planned 1");
    await page.reload();
    await expect(planned.plan("Salad")).toBeVisible();
    await expect(planned.plannedPanel).toContainText("Planned 1");
    await expect(planned.plan("Pasta")).toBeHidden();
  });

  test("should plan tomorrow from the date strip without changing today", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Oats", calories: 400, protein: 12 });
    await expect(panels.dayPill(daysAgo(0))).toContainText("400");

    await planned.openTomorrow();

    await expect(today.dayHeadingOf(daysAgo(-1))).toBeVisible();
    await expect(today.nextDayButton).toBeDisabled();
    await expect(today.calorieTotal(0)).toBeVisible();
    await expect(today.entry("Oats")).toHaveCount(0);
    await expect(panels.dayPill(daysAgo(-1))).toHaveCount(0);

    await expect(today.summary).toContainText("2400 kcal left");
    await expect(today.summary).not.toContainText("kcal left today");
    await expect(today.entriesPanel).toContainText(
      "Nothing is logged on a planning day.",
    );
    await today.openEntryForm();
    await expect(planned.addToPlanButton).toBeVisible();
    await expect(planned.saveEntryButton).toBeHidden();
    await expect(today.addEntryForm).toContainText("Plan an entry");
    await expect(today.entryFormField("Entry time")).toBeHidden();
    await expect(planned.photoField).toBeHidden();
    await planned.closeEntryForm();
    await planned.addToPlan({ name: "Tomorrow lunch", calories: 700 });
    await expect(planned.consumeButton("Tomorrow lunch")).toBeHidden();

    await planned.addToPlanWithEnter({
      name: "Tomorrow dinner",
      calories: 300,
    });

    await expect(planned.caloriesCard).toContainText("+1000 planned");
    await planned.caloriesToggle.click();
    await expect(planned.caloriesCard).toContainText("1000 / 2400");
    await expect(planned.caloriesCard).toContainText(
      "1400 kcal left with plans",
    );
    await page.reload();
    await planned.openTomorrow();
    await expect(planned.plan("Tomorrow lunch")).toBeVisible();

    await today.goToPreviousDay();

    await expect(today.dayHeadingOf(daysAgo(0))).toBeVisible();
    await expect(today.calorieTotal(400)).toBeVisible();
    await expect(planned.plan("Tomorrow lunch")).toBeHidden();
    await expect(planned.emptyNotice).toBeVisible();
    await expect(planned.tags).toHaveCount(0);
    await expect(planned.caloriesToggle).toBeHidden();
    await expect(panels.dayPill(daysAgo(0))).toContainText("400");
    await expect(today.entriesPanel).toContainText("Entries 1");
  });

  test("should switch both cards to the totals with plans, and back, from either card", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    await today.goto();
    await today.saveWeight(75, { editing: false });
    await today.addEntry({ name: "Oat bowl", calories: 300, protein: 20 });
    await today.addEntry({ name: "Rice plate", calories: 100, protein: 5 });
    await today.saveEntryForLater("Rice plate");
    await planned.planSavedEntries(["Rice plate"]);
    await planned.addToPlan({ name: "Fish", calories: 500, protein: 40 });

    await expect(planned.tags).toHaveText([/^\+600 planned/, /^\+45g planned/]);
    await expect(planned.caloriesToggle).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(planned.caloriesCard).toContainText("400 / 2400");
    await expect(planned.caloriesCard).toContainText("2000 kcal left today");
    await expect(planned.proteinCard).toContainText("25g /");
    await expect(planned.proteinCard).toContainText("to reach your target");

    await planned.caloriesToggle.click();

    await expect(planned.tags).toHaveText([/^\+600 planned/, /^\+45g planned/]);
    await expect(planned.caloriesToggle).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(planned.proteinToggle).toHaveAttribute("aria-pressed", "true");
    await expect(planned.caloriesCard).toContainText("1000 / 2400");
    await expect(planned.caloriesCard).toContainText(
      "1400 kcal left with plans",
    );
    await expect(planned.proteinCard).toContainText("70g /");
    await expect(planned.proteinCard).toContainText("g left with plans");

    await planned.proteinToggle.click();

    await expect(planned.tags).toHaveText([/^\+600 planned/, /^\+45g planned/]);
    await expect(planned.caloriesToggle).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(planned.caloriesCard).toContainText("400 / 2400");
    await expect(planned.proteinCard).toContainText("25g /");
  });
});
