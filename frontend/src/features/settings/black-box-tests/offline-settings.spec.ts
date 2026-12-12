import { expect } from "@playwright/test";
import { test } from "../../core/black-box-tests/black-box-test.js";
import { TodayPageObject } from "../../entries/black-box-tests/today-page-object.js";
import { SettingsPageObject } from "./settings-page-object.js";

test("should let the owner close settings offline and save after reconnecting", async ({
  page,
  context,
}) => {
  const today = new TodayPageObject(page);
  const settings = new SettingsPageObject(page);
  await today.goto();
  await context.setOffline(true);
  try {
    await settings.open();
    await settings.close();
  } finally {
    await context.setOffline(false);
  }

  await settings.open();
  await settings.field("Calories").fill("2100");
  await settings.save();
  await expect(today.summary).toContainText("/ 2100");
});
