import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { MessagesPageObject } from "./messages-page-object.js";
import { PlannedEntriesPageObject } from "./planned-entries-page-object.js";
import { TodayPageObject } from "./today-page-object.js";

// The owner plans in Samoa (UTC-11), then opens the page in Kiritimati
// (UTC+14). Their calendars differ by one day or two at every hour, so the
// plan belongs to a day before today there, as after a trip over the date line.
test.describe("plans of an earlier day", () => {
  test.use({ timezoneId: "Pacific/Pago_Pago" });

  test("should need a time to log a plan of an earlier day, and move a plan to today", async ({
    page,
    pageInTimeZone,
  }) => {
    const today = new TodayPageObject(page);
    const planned = new PlannedEntriesPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Lunch bowl", calories: 500, protein: 30 });
    await today.addEntry({ name: "Late snack", calories: 150, protein: 4 });
    await today.saveEntryForLater("Lunch bowl");
    await today.saveEntryForLater("Late snack");
    await planned.planSavedEntries(["Lunch bowl", "Late snack"]);
    const planDay = await today.dayHeading.innerText();
    const laterPage = await pageInTimeZone({
      page,
      timezoneId: "Pacific/Kiritimati",
    });
    const laterToday = new TodayPageObject(laterPage);
    const laterPlanned = new PlannedEntriesPageObject(laterPage);
    await laterToday.goto();
    await expect(laterToday.dayHeading).not.toHaveText(planDay);
    await expect(laterPlanned.plannedPanel).toContainText("Planned 0");

    await laterPlanned.goBackToDay(planDay);

    await expect(laterPlanned.plannedPanel).toContainText("Planned 2");
    await expect(laterPlanned.blockedReason).toBeVisible();
    await expect(laterPlanned.savedEntryCheckbox("Lunch bowl")).toBeHidden();
    await expect(laterPlanned.planSavedButton("Lunch bowl")).toBeHidden();
    await laterToday.openEntryForm();
    await expect(laterPlanned.addToPlanButton).toBeHidden();
    await expect(laterPlanned.saveEntryButton).toBeVisible();
    await laterPlanned.closeEntryForm();
    await expect(laterPlanned.moveToTodayButton("Lunch bowl")).toBeVisible();
    await laterPlanned.openConsume("Lunch bowl");
    await expect(laterPlanned.consumeTimeField("Lunch bowl")).toHaveValue("");
    await laterPlanned.logButton("Lunch bowl").click();
    await expect(laterPlanned.consumeError("Lunch bowl")).toHaveText(
      "Enter the time you ate the meal.",
    );
    await expect(laterPlanned.plan("Lunch bowl")).toBeVisible();

    await laterPlanned.consumeTimeField("Lunch bowl").fill("12:30");
    await laterPlanned.logButton("Lunch bowl").click();

    await expect(laterPlanned.plan("Lunch bowl")).toBeHidden();
    await expect(laterToday.entry("Lunch bowl")).toHaveCount(1);
    await expect(laterToday.entry("Lunch bowl")).toContainText("12:30");

    await laterPlanned.moveToTodayButton("Late snack").click();

    await expect(
      new MessagesPageObject(laterPage).message("Moved to the plan for today."),
    ).toBeVisible();
    await expect(laterPlanned.plan("Late snack")).toBeHidden();
    await expect(laterPlanned.emptyNotice).toBeVisible();
    await laterPage.reload();
    await expect(laterToday.dayHeading).not.toHaveText(planDay);
    await expect(laterPlanned.plan("Late snack")).toBeVisible();
    await expect(laterPlanned.moveToTodayButton("Late snack")).toBeHidden();
  });
});
