import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { TodayPageObject } from "./today-page-object.js";

const SOUP = { name: "Yesterday soup", calories: 300 };

test.describe("the owner on a slow connection", () => {
  test("should copy an entry to today while the page reads again after a return to the tab", async ({
    page,
    returnToTab,
    holdRequests,
  }) => {
    const today = new TodayPageObject(page);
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

    await expect(today.copiedNotice("Yesterday soup")).toBeVisible();
    await today.goToNextDay();
    await expect(today.entry("Yesterday soup")).toBeVisible();
    await expect(today.calorieTotal(300)).toBeVisible();
  });
});
