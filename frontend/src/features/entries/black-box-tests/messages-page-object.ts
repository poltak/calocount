import type { Locator, Page } from "@playwright/test";

/** The messages over the dashboard, with the result of a change or a read. */
export class MessagesPageObject {
  constructor(private readonly page: Page) {}

  message(text: string): Locator {
    return this.page
      .getByRole("region", { name: "Notifications" })
      .getByText(text, { exact: true });
  }

  copied(entryName: string): Locator {
    return this.message(`Copied “${entryName}” to today.`);
  }
}
