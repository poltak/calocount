import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { DashboardPanelsPageObject } from "./dashboard-panels-page-object.js";
import { MessagesPageObject } from "./messages-page-object.js";
import { daysAgo, TodayPageObject } from "./today-page-object.js";

const SOUP = { name: "Yesterday soup", calories: 300 };
const NO_CONNECTION =
  "No connection. Check your internet connection and try again.";

test.describe("the owner on a slow connection", () => {
  test("should copy an entry to today while the page reads again after a return to the tab", async ({
    page,
    returnToTab,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.goToPreviousDay();
    await today.addEntry(SOUP);
    const reads = await holdRequests({ page, kind: "reads" });
    await returnToTab(page);
    await reads.reached;

    await expect(
      today.entryButton("Yesterday soup", "Copy to today"),
    ).toBeEnabled();
    await today.entryButton("Yesterday soup", "Copy to today").click();
    await reads.release();

    await expect(messages.copied("Yesterday soup")).toBeVisible();
    await today.goToNextDay();
    await expect(today.entry("Yesterday soup")).toBeVisible();
    await expect(today.calorieTotal(300)).toBeVisible();
  });

  test("should show a failed copy where the owner is on the page, and copy the entry after the connection returns", async ({
    page,
    context,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.goToPreviousDay();
    await today.addEntry(SOUP);
    await context.setOffline(true);

    await today.entryButton("Yesterday soup", "Copy to today").click();

    await expect(messages.message(NO_CONNECTION)).toBeInViewport();
    await expect(today.dayHeading).not.toBeInViewport();

    await context.setOffline(false);
    await today.copyEntryToToday("Yesterday soup");

    await expect(messages.message(NO_CONNECTION)).toBeHidden();
    await today.goToNextDay();
    await expect(today.entry("Yesterday soup")).toBeVisible();
  });

  test("should name each change that failed, and show the result of a later one next to them", async ({
    page,
    context,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.addEntry(SOUP);
    await today.addEntry({ name: "Bread", calories: 90 });
    await today.editEntry("Yesterday soup");
    await context.setOffline(true);
    await today.entryButton("Yesterday soup", "Save changes").click();
    await expect(messages.failure("The entry could not be saved.")).toHaveText(
      new RegExp(NO_CONNECTION),
    );
    await today.entryButton("Bread", "Duplicate").click();
    await expect(messages.failure("The change could not be made.")).toHaveText(
      new RegExp(NO_CONNECTION),
    );
    await context.setOffline(false);

    await today.duplicateEntry("Bread");

    await expect(messages.message("Duplicated “Bread”.")).toBeVisible();
    await expect(
      messages.failure("The change could not be made."),
    ).toBeHidden();
    await expect(
      messages.failure("The entry could not be saved."),
    ).toBeVisible();
    await today.entryButton("Yesterday soup", "Cancel").click();
    await expect(
      messages.failure("The entry could not be saved."),
    ).toBeHidden();
  });

  test("should keep the day arrow in place while a day loads, so that a second tap goes one more day back", async ({
    page,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
    const panels = new DashboardPanelsPageObject(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await today.goto();
    await today.addEntry({ name: "Oats", calories: 400 });
    await today.logHistory([{ daysAgo: 1, entry: SOUP }]);
    await expect(panels.loggingStreak).toBeVisible();
    const arrow = await today.previousDayButton.boundingBox();
    const reads = await holdRequests({ page, kind: "reads" });

    await today.previousDayButton.click();
    await reads.reached;

    await expect(today.dayHeadingOf(daysAgo(1))).toBeVisible();
    expect(await today.previousDayButton.boundingBox()).toEqual(arrow);
    await today.previousDayButton.click();
    await reads.release();
    await expect(today.dayHeadingOf(daysAgo(2))).toBeVisible();
  });

  test("should hold the buttons of the rows while another day loads, and not say that the protein goal is missing", async ({
    page,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
    await today.goto();
    await today.addEntry(SOUP);
    const reads = await holdRequests({ page, kind: "reads" });

    await today.goToPreviousDay();
    await reads.reached;

    await expect(today.entryButton("Yesterday soup", "Delete")).toBeDisabled();
    await expect(today.addWeightButton).toBeDisabled();
    await expect(today.proteinTotal(0)).toBeVisible();
    await reads.release();

    await expect(today.entry("Yesterday soup")).toBeHidden();
    await expect(today.addWeightButton).toBeEnabled();
  });

  test("should go to another day while the page reads a copy that is saved, and confirm it there", async ({
    page,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.goToPreviousDay();
    await today.addEntry(SOUP);
    const reads = await holdRequests({ page, kind: "reads" });

    await today.entryButton("Yesterday soup", "Copy to today").click();
    await reads.reached;

    await expect(messages.copied("Yesterday soup")).toBeHidden();
    await today.goToNextDay();
    await reads.release();
    await expect(messages.copied("Yesterday soup")).toBeVisible();
    await expect(today.entry("Yesterday soup")).toBeVisible();
  });

  test("should hold the day arrows until a change is saved", async ({
    page,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.goToPreviousDay();
    await today.addEntry(SOUP);
    const changes = await holdRequests({ page, kind: "changes" });

    await today.entryButton("Yesterday soup", "Copy to today").click();
    await changes.reached;

    await expect(today.nextDayButton).toBeDisabled();
    await changes.release();
    await expect(messages.copied("Yesterday soup")).toBeVisible();
    await expect(today.nextDayButton).toBeEnabled();
  });

  test("should say that a day could not be loaded, and load it with Try again", async ({
    page,
    context,
  }) => {
    const today = new TodayPageObject(page);
    const messages = new MessagesPageObject(page);
    await today.goto();
    await today.goToPreviousDay();
    await today.addEntry(SOUP);
    await today.goToNextDay();
    await expect(today.entry("Yesterday soup")).toBeHidden();
    await context.setOffline(true);

    await today.goToPreviousDay();

    await expect(messages.dayUnavailable).toContainText(NO_CONNECTION);
    await expect(today.summary).toBeHidden();
    await expect(today.entriesPanel).toBeHidden();
    await context.setOffline(false);
    await messages.tryDayAgainButton.click();
    await expect(today.entry("Yesterday soup")).toBeVisible();
    await expect(messages.dayUnavailable).toBeHidden();
  });
});
