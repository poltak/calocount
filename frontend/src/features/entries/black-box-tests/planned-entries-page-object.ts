import type { Locator, Page } from "@playwright/test";
import { TodayPageObject, type NewEntry } from "./today-page-object.js";

/**
 * The plans of the day in view: the Planned section, the plan buttons of the
 * saved entries and the entries, the Add to plan button of the form, the
 * calorie and protein cards that switch to the totals with plans, and Tomorrow on the date strip.
 */
export class PlannedEntriesPageObject {
  readonly plannedPanel: Locator;
  /** The tags of the cards as buttons. They do not exist on a day without plans. */
  readonly caloriesToggle: Locator;
  readonly proteinToggle: Locator;
  readonly caloriesCard: Locator;
  readonly proteinCard: Locator;
  readonly tomorrowPill: Locator;
  readonly addToPlanButton: Locator;
  readonly saveEntryButton: Locator;
  readonly photoField: Locator;

  constructor(
    private readonly page: Page,
    private readonly today = new TodayPageObject(page),
  ) {
    this.plannedPanel = page.getByRole("region", { name: /^Planned \d+$/ });
    this.caloriesToggle = page.getByRole("button", {
      name: /Calories: include planned meals/,
    });
    this.proteinToggle = page.getByRole("button", {
      name: /Protein: include planned meals/,
    });
    this.caloriesCard = today.summary
      .getByRole("article")
      .filter({ has: this.caloriesToggle });
    this.proteinCard = today.summary
      .getByRole("article")
      .filter({ has: this.proteinToggle });
    this.tomorrowPill = page.getByRole("button", { name: /^Tomorrow, / });
    this.addToPlanButton = this.today.addEntryForm.getByRole("button", {
      name: "Add to plan",
      exact: true,
    });
    this.photoField = this.today.addEntryForm.getByLabel("Photo (optional)");
    this.saveEntryButton = this.today.addEntryForm.getByRole("button", {
      name: "Save entry",
      exact: true,
    });
  }

  /** The tags in the label row of the cards, such as "+400 planned". */
  get tags(): Locator {
    return this.today.summary.getByRole("button", { name: /^\+\d+g? planned/ });
  }

  /** The row of a plan, found by its name. */
  plan(name: string): Locator {
    return this.plannedPanel
      .getByRole("listitem")
      .filter({ has: this.page.getByText(name, { exact: true }) });
  }

  /** The energy, protein, carbs, and fat values of a plan. */
  planMacros(name: string): Locator {
    return this.plan(name).getByLabel("Entry macros");
  }

  /** The visible reason that a day takes no plans. */
  get blockedReason(): Locator {
    return this.plannedPanel.getByText(
      "Plans are for today and tomorrow only.",
    );
  }

  get emptyNotice(): Locator {
    return this.plannedPanel.getByText("Nothing planned for this day.");
  }

  // Plan from the saved entries and from the entries

  savedEntryCheckbox(name: string): Locator {
    return this.today.savedEntriesPanel.getByRole("checkbox", {
      name: `Select ${name} to plan`,
      exact: true,
    });
  }

  planSavedButton(name: string): Locator {
    return this.today.savedEntriesPanel.getByRole("button", {
      name: `Plan ${name}`,
      exact: true,
    });
  }

  planSelectedButton(count: number): Locator {
    return this.today.savedEntriesPanel.getByRole("button", {
      name: `Plan selected (${count})`,
      exact: true,
    });
  }

  planAgainButton(entryName: string): Locator {
    return this.today
      .entry(entryName)
      .getByRole("button", { name: `Plan ${entryName} again`, exact: true });
  }

  /** Tick saved entries, plan them together, and wait until each shows under Planned. */
  async planSavedEntries(names: string[]): Promise<void> {
    for (const name of names) {
      await this.savedEntryCheckbox(name).check();
    }
    await this.planSelectedButton(names.length).click();
    for (const name of names) {
      await this.plan(name).waitFor();
    }
  }

  /** Fill the form for a new entry, and plan it instead of logging it. */
  async addToPlan(entry: NewEntry): Promise<void> {
    await this.today.openEntryForm();
    await this.today.fillEntryForm(entry);
    await this.addToPlanButton.click();
    await this.today.addEntryForm.waitFor({ state: "hidden" });
    await this.plan(entry.name).waitFor();
  }

  /** Fill the form on a planning day, and send it with the Enter key. */
  async addToPlanWithEnter(entry: NewEntry): Promise<void> {
    await this.today.openEntryForm();
    await this.today.fillEntryForm(entry);
    await this.today.entryFormField("Calories").press("Enter");
    await this.today.addEntryForm.waitFor({ state: "hidden" });
    await this.plan(entry.name).waitFor();
  }

  async closeEntryForm(): Promise<void> {
    await this.today.addEntryForm
      .getByRole("button", { name: "Close add entry form" })
      .click();
    await this.today.addEntryForm.waitFor({ state: "hidden" });
  }

  // Consume, delete and move

  consumeButton(name: string): Locator {
    return this.plan(name).getByRole("button", {
      name: `Consume ${name}`,
      exact: true,
    });
  }

  deleteButton(name: string): Locator {
    return this.plan(name).getByRole("button", {
      name: `Delete ${name} from the plan`,
      exact: true,
    });
  }

  moveToTodayButton(name: string): Locator {
    return this.plan(name).getByRole("button", {
      name: `Move ${name} to today`,
      exact: true,
    });
  }

  consumeTimeField(name: string): Locator {
    return this.plan(name).getByLabel("Time eaten", { exact: true });
  }

  logButton(name: string): Locator {
    return this.plan(name).getByRole("button", { name: "Log", exact: true });
  }

  /** The text under the time field after a refused Log. */
  consumeError(name: string): Locator {
    return this.plan(name).getByRole("alert");
  }

  async openConsume(name: string): Promise<void> {
    await this.consumeButton(name).click();
    await this.consumeTimeField(name).waitFor();
  }

  async deletePlan(name: string): Promise<void> {
    await this.deleteButton(name).click();
    await this.plan(name).waitFor({ state: "hidden" });
  }

  // Tomorrow

  async openTomorrow(): Promise<void> {
    const before = await this.today.dayHeading.innerText();
    await this.tomorrowPill.click();
    await this.today.dayHeading.filter({ hasNotText: before }).waitFor();
  }

  /** Go back from the day in view until the heading is `heading`. */
  async goBackToDay(heading: string): Promise<void> {
    while ((await this.today.dayHeading.innerText()) !== heading) {
      await this.today.goToPreviousDay();
    }
  }
}
