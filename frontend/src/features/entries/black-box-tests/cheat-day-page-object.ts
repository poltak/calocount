import type { Locator, Page } from "@playwright/test";

/** The cheat day of the day in view: the label in the calorie card, the controls in the row under the summary cards, and the count of the last 7 days. */
export class CheatDayPageObject {
  readonly caloriesCard: Locator;
  /** The label that the card shows on a cheat day. */
  readonly label: Locator;
  readonly skipButton: Locator;
  readonly resumeButton: Locator;
  readonly skippedDay: Locator;
  readonly makeButton: Locator;
  readonly changeButton: Locator;
  readonly removeButton: Locator;
  readonly form: Locator;
  readonly targetField: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  /** The refusal of the form, such as "Enter a whole number of calories.". */
  readonly formError: Locator;
  /** "1 cheat day in the last 7 days", in the summary of the calorie trend. It shows only with a cheat day in that range. */
  readonly weeklyCount: Locator;

  constructor(private readonly page: Page) {
    this.caloriesCard = page.getByRole("article", {
      name: "Calories",
      exact: true,
    });
    this.label = this.caloriesCard.getByText("Cheat day", { exact: true });
    this.skipButton = page.getByRole("button", { name: "Skip tracking today" });
    this.resumeButton = page.getByRole("button", { name: "Resume tracking" });
    this.skippedDay = page.getByRole("region", { name: "Tracking skipped" });
    this.makeButton = page.getByRole("button", {
      name: "Make this a cheat day",
      exact: true,
    });
    this.changeButton = page.getByRole("button", {
      name: "Change target",
      exact: true,
    });
    this.removeButton = page.getByRole("button", {
      name: /^Remove cheat day|^Removing/,
    });
    this.form = page.getByRole("form", { name: "Cheat day" });
    this.targetField = this.form.getByLabel("Calorie target", { exact: true });
    this.saveButton = this.form.getByRole("button", {
      name: "Save",
      exact: true,
    });
    this.cancelButton = this.form.getByRole("button", {
      name: "Cancel",
      exact: true,
    });
    this.formError = this.form.getByRole("alert");
    this.weeklyCount = page.getByText(/\d+ cheat days? in the last 7 days/);
  }

  /** The confirmation under the top bar, such as "Cheat day saved.". */
  confirmation(text: string): Locator {
    return this.page.getByRole("status").filter({ hasText: text });
  }

  async openForm(button: Locator): Promise<void> {
    await button.click();
    await this.form.waitFor();
  }

  /** Mark the day in view as a cheat day with a target in calories. */
  async markAsCheatDay({ target }: { target: number }): Promise<void> {
    await this.openForm(this.makeButton);
    await this.targetField.fill(String(target));
    await this.saveButton.click();
    await this.form.waitFor({ state: "hidden" });
  }

  async changeTarget({ target }: { target: number }): Promise<void> {
    await this.openForm(this.changeButton);
    await this.targetField.fill(String(target));
    await this.saveButton.click();
    await this.form.waitFor({ state: "hidden" });
  }

  async removeCheatDay(): Promise<void> {
    await this.removeButton.click();
    await this.makeButton.waitFor();
  }
}
