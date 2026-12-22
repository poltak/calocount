import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { MessagesPageObject } from "./messages-page-object.js";
import { TodayPageObject } from "./today-page-object.js";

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

  test("should show the result of a change next to the error of an earlier one", async ({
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
    await expect(messages.message(NO_CONNECTION)).toBeVisible();
    await context.setOffline(false);

    await today.duplicateEntry("Bread");

    await expect(messages.message("Duplicated “Bread”.")).toBeVisible();
    await expect(messages.message(NO_CONNECTION)).toBeVisible();
    await today.entryButton("Yesterday soup", "Cancel").click();
    await expect(messages.message(NO_CONNECTION)).toBeHidden();
  });
});
