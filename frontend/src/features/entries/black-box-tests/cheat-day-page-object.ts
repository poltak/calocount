import type { Locator, Page } from "@playwright/test";

/** The cheat day of the day in view: the label in the calorie card, its controls, and the count of the week. */
export class CheatDayPageObject {
  readonly caloriesCard: Locator;
  /** The label that the card shows on a cheat day, such as "Cheat day · 2800 kcal target". */
  readonly label: Locator;
  readonly makeButton: Locator;
  readonly changeButton: Locator;
  readonly removeButton: Locator;
  readonly form: Locator;
  readonly targetField: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  /** The refusal of the form, such as "Enter a whole number of calories.". */
  readonly formError: Locator;
  /** "Cheat days this week: 1", in the summary of the calorie trend. It shows only with a cheat day in the week. */
  readonly weeklyCount: Locator;

  constructor(private readonly page: Page) {
    this.caloriesCard = page.getByRole("article", {
      name: "Calories",
      exact: true,
    });
    this.label = this.caloriesCard.getByText(/^Cheat day · /);
    this.makeButton = this.caloriesCard.getByRole("button", {
      name: "Make this a cheat day",
      exact: true,
    });
    this.changeButton = this.caloriesCard.getByRole("button", {
      name: /^Change target/,
    });
    this.removeButton = this.caloriesCard.getByRole("button", {
      name: /^Remove cheat day|^Removing/,
    });
    this.form = this.caloriesCard.getByRole("form", { name: "Cheat day" });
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
    this.weeklyCount = page.getByText(/Cheat days this week: \d+/);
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
