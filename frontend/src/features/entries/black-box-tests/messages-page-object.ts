import type { Locator, Page } from "@playwright/test";

/** The messages over the dashboard, with the result of a change or a read. */
export class MessagesPageObject {
  /** Stands in for the panels of a day that could not be read. */
  readonly dayUnavailable: Locator;
  readonly tryDayAgainButton: Locator;

  constructor(private readonly page: Page) {
    this.dayUnavailable = page.getByRole("region", { name: "Day unavailable" });
    this.tryDayAgainButton = this.dayUnavailable.getByRole("button", {
      name: "Try again",
    });
  }

  message(text: string): Locator {
    return this.page
      .getByRole("region", { name: "Notifications" })
      .getByText(text, { exact: true });
  }

  /** The message of a change or a read that failed. `title` names it, and the text also gives the reason. */
  failure(title: string): Locator {
    return this.page.getByRole("dialog", { name: title, exact: true });
  }

  copied(entryName: string): Locator {
    return this.message(`Copied “${entryName}” to today.`);
  }
}
