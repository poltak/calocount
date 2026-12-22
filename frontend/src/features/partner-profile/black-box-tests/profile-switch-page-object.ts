import type { Locator, Page } from "@playwright/test";

/** The switch between the owner's log and the partner's log. */
export class ProfileSwitchPageObject {
  readonly partnerLink: Locator;

  constructor(private readonly page: Page) {
    this.partnerLink = page
      .getByRole("navigation", { name: "Profile" })
      .getByRole("link", { name: "Partner", exact: true });
  }

  async openPartner(): Promise<void> {
    await this.partnerLink.click();
    await this.page.waitForURL("**/owner/partner");
    await this.page
      .getByRole("button", { name: "Add entry", exact: true })
      .waitFor();
  }
}
