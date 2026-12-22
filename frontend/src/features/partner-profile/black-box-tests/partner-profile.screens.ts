import { test } from "../../core/black-box-tests/black-box-test.js";
import { captureScreens } from "../../core/tests/browser/screens.js";
import { CheatDayPageObject } from "../../entries/black-box-tests/cheat-day-page-object.js";
import { TodayPageObject } from "../../entries/black-box-tests/today-page-object.js";
import { SettingsPageObject } from "../../settings/black-box-tests/settings-page-object.js";
import { ProfileSwitchPageObject } from "./profile-switch-page-object.js";

test("partner log", async ({ page, holdRequests }) => {
  const today = new TodayPageObject(page);
  const settings = new SettingsPageObject(page);
  await today.goto();
  await settings.open();
  await settings.field("Keep a second log for a partner").check();
  await settings.save();
  // Only the page can add rows to the partner log, so the screen adds them there.
  await new ProfileSwitchPageObject(page).openPartner();
  await today.addEntry({
    name: "Partner lunch with a very long name that keeps going",
    calories: 650,
    protein: 45,
    time: "12:00",
  });
  await today.addEntry({
    name: "Greek yogurt",
    calories: 180,
    protein: 20,
    time: "11:00",
  });
  await today.addEntry({
    name: "Oat bowl with berries",
    calories: 420,
    time: "08:00",
  });
  await captureScreens(page, [
    { route: "/owner/partner", url: "/owner/partner", contentRoot: "#root" },
  ]);
  const controls = new CheatDayPageObject(page);
  await controls.skipButton.click();
  await controls.skippedDay.waitFor();
  await captureScreens(page, [
    {
      route: "/owner/partner",
      url: "/owner/partner",
      contentRoot: "#root",
      state: "skipped-day",
      steps: [
        { role: "region", name: "Tracking skipped", action: "waitFor" },
        { role: "button", name: "Open calendar", action: "click" },
        { name: "Skipped", action: "waitFor" },
      ],
    },
  ]);
  await controls.resumeButton.click();
  await controls.skippedDay.waitFor({ state: "hidden" });
  await holdRequests({ page, kind: "changes" });
  await captureScreens(page, [
    {
      route: "/owner/partner",
      url: "/owner/partner",
      contentRoot: "#root",
      state: "change-running",
      steps: [
        { role: "button", name: "Duplicate Greek yogurt", action: "click" },
      ],
    },
  ]);
});
