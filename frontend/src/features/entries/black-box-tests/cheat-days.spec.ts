import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { PlannedEntriesPageObject } from "./planned-entries-page-object.js";
import { CheatDayPageObject } from "./cheat-day-page-object.js";
import { DashboardPanelsPageObject } from "./dashboard-panels-page-object.js";
import { MessagesPageObject } from "./messages-page-object.js";
import { daysAgo, fullDayLabel, TodayPageObject } from "./today-page-object.js";

test.describe("the owner marks a cheat day", () => {
  test("should compare the day with its own target, and show the day in the card, the date strip and the count of the last 7 days", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Birthday dinner", calories: 2600 });
    await expect(today.summary).toContainText("200 kcal over target");
    await expect(cheat.label).toBeHidden();
    await expect(cheat.weeklyCount).toBeHidden();

    await cheat.openForm(cheat.makeButton);
    await expect(cheat.targetField).toHaveValue("2900");
    await cheat.targetField.fill("2800");
    await cheat.saveButton.click();
    await cheat.form.waitFor({ state: "hidden" });

    await expect(cheat.label).toHaveText("Cheat day");
    await expect(today.calorieTotal(2600)).toBeVisible();
    await expect(today.summary).toContainText("200 kcal left today");
    await expect(messages.message("Cheat day saved.")).toBeVisible();
    await expect(panels.dayPill(daysAgo(0))).toHaveAccessibleName(
      `${fullDayLabel(daysAgo(0))}, cheat day, 2600 calories so far`,
    );
    await expect(cheat.weeklyCount).toHaveText(
      / · 1 cheat day in the last 7 days$/,
    );
    await page.reload();
    await expect(cheat.label).toHaveText("Cheat day");
    await expect(cheat.weeklyCount).toBeVisible();
  });

  test("should mark a day in the past, and suggest the last cheat day target for the next one", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await today.logHistory([
      { daysAgo: 2, entry: { name: "Feast", calories: 3000 } },
    ]);
    await panels.dayPill(daysAgo(2)).click();
    await expect(today.dayHeadingOf(daysAgo(2))).toBeVisible();
    await expect(today.summary).toContainText("600 kcal over target");

    await cheat.markAsCheatDay({ target: 3100 });

    await expect(today.summary).toContainText("100 kcal left");
    await expect(panels.dayPill(daysAgo(2))).toHaveAccessibleName(
      `${fullDayLabel(daysAgo(2))}, cheat day, 3000 calories, near goal`,
    );
    await panels.dayPill(daysAgo(1)).click();
    await expect(today.dayHeadingOf(daysAgo(1))).toBeVisible();
    await expect(cheat.label).toBeHidden();
    await cheat.openForm(cheat.makeButton);
    await expect(cheat.targetField).toHaveValue("3100");
    await cheat.cancelButton.click();
    await expect(cheat.form).toBeHidden();
    await expect(cheat.makeButton).toBeVisible();
    await expect(cheat.label).toBeHidden();
  });

  test("should mark tomorrow, which the owner plans", async ({ page }) => {
    const today = new TodayPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await today.goToNextDay();

    await cheat.markAsCheatDay({ target: 2700 });

    await expect(cheat.label).toHaveText("Cheat day");
    await today.goToPreviousDay();
    await expect(cheat.label).toBeHidden();
  });

  test("should change the target of a cheat day", async ({ page }) => {
    const today = new TodayPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Dinner out", calories: 2600 });
    await cheat.markAsCheatDay({ target: 2800 });

    await cheat.openForm(cheat.changeButton);
    await expect(cheat.targetField).toHaveValue("2800");
    await cheat.targetField.fill("2500");
    await cheat.saveButton.click();
    await cheat.form.waitFor({ state: "hidden" });

    await expect(cheat.label).toHaveText("Cheat day");
    await expect(today.summary).toContainText("100 kcal over target");
    await expect(cheat.weeklyCount).toHaveText(
      / · 1 cheat day in the last 7 days$/,
    );
  });

  test("should take the cheat day away, so that the day has the daily goal again", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Dinner out", calories: 2600 });
    await cheat.markAsCheatDay({ target: 2800 });
    await expect(cheat.label).toBeVisible();

    await cheat.removeCheatDay();

    await expect(cheat.label).toBeHidden();
    await expect(cheat.weeklyCount).toBeHidden();
    await expect(today.summary).toContainText("200 kcal over target");
    await expect(messages.message("Cheat day removed.")).toBeVisible();
    await expect(panels.dayPill(daysAgo(0))).not.toHaveAccessibleName(
      /cheat day/,
    );
    await page.reload();
    await expect(cheat.makeButton).toBeVisible();
  });

  test("should refuse a target that is not a whole number, and keep the form open", async ({
    page,
  }) => {
    const today = new TodayPageObject(page);
    const cheat = new CheatDayPageObject(page);
    await today.goto();
    await cheat.openForm(cheat.makeButton);

    await cheat.targetField.fill("a lot");
    await cheat.saveButton.click();

    await expect(cheat.formError).toHaveText(
      "Enter a whole number of calories.",
    );
    await expect(cheat.targetField).toHaveAttribute("aria-invalid", "true");
    await expect(cheat.label).toBeHidden();
    await cheat.targetField.fill("100001");
    await cheat.saveButton.click();
    await expect(cheat.formError).toBeVisible();
    await expect(cheat.weeklyCount).toBeHidden();
  });
});

test("should keep today off after reload and restore the meal when tracking resumes", async ({
  page,
}) => {
  const today = new TodayPageObject(page);
  const controls = new CheatDayPageObject(page);
  const panels = new DashboardPanelsPageObject(page);
  await today.goto();
  await today.addEntry({ name: "Toast", calories: 300 });
  await controls.skipButton.click();
  await expect(controls.skippedDay).toBeVisible();
  await page.reload();
  await expect(controls.skippedDay).toBeVisible();
  await expect(today.summary).toBeHidden();
  await expect(panels.dayPill(daysAgo(0))).toHaveAccessibleName(
    fullDayLabel(daysAgo(0)) + ", tracking skipped",
  );
  await panels.dayPill(daysAgo(1)).click();
  await expect(today.summary).toBeVisible();
  await panels.dayPill(daysAgo(0)).click();
  await controls.resumeButton.click();
  await expect(today.calorieTotal(300)).toBeVisible();
});

test("should prevent a copy or a new plan for today while tracking is off", async ({
  page,
}) => {
  const today = new TodayPageObject(page);
  const controls = new CheatDayPageObject(page);
  const plans = new PlannedEntriesPageObject(page);
  await today.goto();
  await today.goToPreviousDay();
  await today.addEntry({ name: "Soup", calories: 250 });
  await today.goToNextDay();
  await controls.skipButton.click();
  await expect(controls.skippedDay).toBeVisible();
  await today.goToPreviousDay();
  await expect(today.entryButton("Soup", "Copy to today")).toBeDisabled();
  await expect(plans.planAgainButton("Soup")).toBeDisabled();
  await expect(today.entryButton("Soup", "Duplicate")).toBeEnabled();
});
