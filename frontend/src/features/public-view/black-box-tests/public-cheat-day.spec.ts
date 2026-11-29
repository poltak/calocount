import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { CheatDayPageObject } from "../../entries/black-box-tests/cheat-day-page-object.js";
import { TodayPageObject } from "../../entries/black-box-tests/today-page-object.js";
import { SettingsPageObject } from "../../settings/black-box-tests/settings-page-object.js";
import { PublicPageObject } from "./public-page-object.js";

const PUBLIC_VIEW = "Show my log to anyone who opens the site address";

test.describe("a cheat day in the public dashboard", () => {
  test("should show a visitor the label, the target and the weekly count, with no control", async ({
    page,
    visitorPage,
  }) => {
    const today = new TodayPageObject(page);
    const settings = new SettingsPageObject(page);
    const owner = new CheatDayPageObject(page);
    await today.goto();
    await today.addEntry({ name: "Shared feast", calories: 2600 });
    await owner.markAsCheatDay({ target: 2800 });
    await settings.open();
    await settings.field(PUBLIC_VIEW).check();
    await settings.save();

    const visitor = new PublicPageObject(visitorPage);
    const visitorCheat = new CheatDayPageObject(visitorPage);
    await visitor.goto();

    await expect(visitor.readOnlyNotice).toBeVisible();
    await expect(visitorCheat.label).toHaveText("Cheat day · 2800 kcal target");
    await expect(new TodayPageObject(visitorPage).summary).toContainText(
      "200 kcal left today",
    );
    await expect(visitorCheat.weeklyCount).toBeVisible();
    await expect(visitorCheat.makeButton).toBeHidden();
    await expect(visitorCheat.changeButton).toBeHidden();
    await expect(visitorCheat.removeButton).toBeHidden();
  });
});
