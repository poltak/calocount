import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { InsightsPageObject } from "../../insights/black-box-tests/insights-page-object.js";
import { DashboardPanelsPageObject } from "./dashboard-panels-page-object.js";
import { PlannedEntriesPageObject } from "./planned-entries-page-object.js";
import { daysAgo, TodayPageObject } from "./today-page-object.js";

test.describe("the owner shows the page with plans", () => {
  test("should count the plans of today in each panel, and stop when switched back", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    const insights = new InsightsPageObject(page);
    await today.goto();
    await today.addEntry({
      name: "Oat bowl",
      calories: 400,
      protein: 20,
      carbs: 60,
      fat: 8,
      nutrients: { Fiber: 7, Sodium: 500 },
    });
    await planned.addToPlan({
      name: "Bean stew",
      calories: 600,
      protein: 30,
      carbs: 80,
      fat: 12,
      nutrients: { Fiber: 14, Sodium: 700 },
    });
    await today.showNutritionDetails();
    await today.openCalendar();

    const day = daysAgo(0);
    const expectPanels = async (values: {
      calories: number;
      protein: number;
      fiber: number;
      macros: string;
    }) => {
      const { calories, protein, fiber, macros } = values;
      await expect(panels.dayPill(day).first()).toContainText(`${calories}`);
      await expect(today.calendarDay(day)).toContainText(`${calories}`);
      await expect(today.trendDay("Calorie trend", day)).toHaveAccessibleName(
        new RegExp(`: ${calories} kilocalories`),
      );
      await expect(
        today.trendDay("Protein vs target", day),
      ).toHaveAccessibleName(new RegExp(`: ${protein} grams protein`));
      await expect(today.trendDay("Macros trend", day)).toHaveAccessibleName(
        new RegExp(macros),
      );
      await expect(today.trendDay("Nutrient trend", day)).toHaveAccessibleName(
        new RegExp(`: ${fiber} g`),
      );
      await expect(panels.consistencyCell(day, "Fiber")).toHaveAccessibleName(
        new RegExp(`: ${fiber} g`),
      );
      await expect(panels.macrosPanel).toContainText(`${calories}kcal`);
      await expect(today.entriesPanel).toContainText(
        `${calories} kcal  ${protein}g protein`,
      );
      await expect(panels.nutritionOverview).toContainText(`Fiber${fiber}g`);
    };
    const logged = {
      calories: 400,
      protein: 20,
      fiber: 7,
      macros: ": 61% carb",
    };
    await expectPanels(logged);
    await expect(panels.withPlansTags).toHaveCount(0);
    await expect(insights.foodSource("Bean stew")).toBeHidden();

    await expect(insights.currentDay).toContainText("500 mg recorded so far");

    await planned.caloriesToggle.click();

    await expect(insights.currentDay).toContainText("1,200 mg with plans");
    await expectPanels({
      calories: 1000,
      protein: 50,
      fiber: 21,
      macros: ": 60% carb",
    });
    // The calendar, five trend panels, Macros, Nutrition details and Food sources.
    await expect(panels.withPlansTags).toHaveCount(9);
    await expect(insights.foodSource("Bean stew")).toContainText("600 kcal");
    await expect(today.entriesPanel).toContainText("Entries 1");

    await planned.caloriesToggle.click();

    await expectPanels(logged);
    await expect(panels.withPlansTags).toHaveCount(0);
    await expect(insights.foodSource("Bean stew")).toBeHidden();

    await planned.caloriesToggle.click();

    await expect(today.nutritionToggle).toHaveAccessibleDescription(
      "with plans",
    );
  });
});
