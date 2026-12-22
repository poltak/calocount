/* oxlint-disable no-empty-pattern -- Playwright reads the fixtures that a fixture needs from its first parameter, so a fixture that needs none has an empty pattern. */

// The Playwright documentation names the second parameter of a fixture `use`.
// Here it is `provide`, because lint takes `use` for the React hook.

import { TEST_TIME } from "@app/common/features/core/utils/test-time";
import {
  expect,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  type Route,
} from "@playwright/test";
import { test as base } from "../tests/browser/worker-origin.js";
import { PasskeySignInPageObject } from "../../auth/black-box-tests/passkey-sign-in-page-object.js";

export { TEST_TIME };

/** The setup code of the Worker in `scripts/black-box-next.mjs`. */
const SETUP_CODE = "black-box-setup-code";
const RESET_PATH = "/api/__black-box/reset";
const RESET_ATTEMPTS = 60;

interface BlackBoxOptions {
  /**
   * Sign the owner in before the test starts. Defaults to true. A test with
   * `false` starts on an instance where passkey sign-in protects the owner
   * pages, and no passkey exists yet. For a signed-in test, the fixture saves
   * the owner's passkey through the sign-in page with the setup code, and
   * gives the test that page.
   */
  authenticated: boolean;
  /**
   * Give the browser of `page` a passkey device, as a phone or a laptop has.
   * It says yes to each passkey request. Defaults to false.
   */
  passkeyDevice: boolean;
}

interface BlackBoxFixtures {
  recordEarlierWeight: (input: {
    date: Date;
    weightKg: number;
  }) => Promise<void>;
  watchPage: (page: Page) => Promise<Page>;
  /** The code that saves the first passkey of a new instance. */
  setupCode: string;
  /** A page in a second browser, with no session: a visitor of the app. */
  visitorPage: Page;
  /**
   * A page in a second browser with a passkey device of its own and no
   * session: the owner's other phone or laptop.
   */
  otherDevicePage: Page;
  /**
   * The owner looks at another tab of the same window and comes back to the
   * page. A headless browser keeps each tab visible, so no real switch fires
   * the `visibilitychange` that a person's browser fires. This control fires
   * it on the page as that browser does.
   */
  returnToTab: (page: Page) => Promise<void>;
  /**
   * The owner opens the same session in a window whose clock is in another
   * timezone, as after a flight over the date line. The browser keeps one
   * timezone for a window and the page's calendar day comes from it, so no
   * step on the page moves the day. This control gives a page with the
   * session of `page` in the timezone `timezoneId`, and closes it after the
   * test.
   */
  pageInTimeZone: (input: { page: Page; timezoneId: string }) => Promise<Page>;
  /**
   * The connection of the owner is slow. The local Worker answers in a few
   * milliseconds, so no step of a person fits between a request and its
   * response. This control holds the reads or the changes that `page` sends to
   * the API, or only those to `path`, such as "/api/days/2026-08-19".
   * `reached` resolves when the first one waits, and `release()` lets them all
   * go.
   */
  holdRequests: (input: {
    page: Page;
    kind: "reads" | "changes";
    path?: string;
  }) => Promise<{ reached: Promise<void>; release: () => Promise<void> }>;
}

/**
 * The Worker has one database for a whole run, so each test starts with an
 * empty one. The reset route exists only on the black-box Worker.
 */
async function resetApp(input: {
  browser: Browser;
  origin: string;
}): Promise<void> {
  const context = await input.browser.newContext();
  try {
    // A Worker that stopped starts again in a few seconds, so a refused
    // connection is tried again.
    for (let attempt = 1; ; attempt += 1) {
      try {
        const reset = await context.request.post(
          `${input.origin}${RESET_PATH}`,
        );
        if (!reset.ok()) {
          throw new Error(`The reset of the app failed: ${reset.status()}`);
        }
        break;
      } catch (error) {
        if (attempt >= RESET_ATTEMPTS || !isRefused(error)) {
          throw error;
        }
        await new Promise((resolve) => {
          setTimeout(resolve, 1000);
        });
      }
    }
  } finally {
    await context.close();
  }
}

function isRefused(error: unknown): boolean {
  return error instanceof Error && error.message.includes("ECONNREFUSED");
}

/** A Chromium virtual authenticator that answers as a phone does. */
async function addPasskeyDevice(page: Page): Promise<CDPSession> {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return session;
}

/**
 * A signed-in test starts as a real owner does: it saves the first passkey with the setup code on the
 * sign-in page. This fixture is exempt from the black-box lint rules.
 */
async function signInAsOwner(page: Page): Promise<void> {
  const signIn = new PasskeySignInPageObject(page);
  await signIn.goto();
  await signIn.setUp(SETUP_CODE);
}

/**
 * The `test` function of every black box test. Each test gets an emptied
 * database, and a page: signed in as the owner, or with no session. Set the
 * options with `test.use()`.
 */
export const test = base.extend<BlackBoxOptions & BlackBoxFixtures>({
  authenticated: [true, { option: true }],
  passkeyDevice: [false, { option: true }],
  setupCode: async ({}, provide) => {
    await provide(SETUP_CODE);
  },
  returnToTab: async ({}, provide) => {
    await provide(async (page) => {
      await page.evaluate(() => {
        globalThis.document.dispatchEvent(new Event("visibilitychange"));
      });
    });
  },
  holdRequests: async ({}, provide) => {
    await provide(async ({ page, kind, path = "/api/" }) => {
      const held = `**${path}**`;
      let reach!: () => void;
      const reached = new Promise<void>((resolve) => {
        reach = resolve;
      });
      let open!: () => void;
      const released = new Promise<void>((resolve) => {
        open = resolve;
      });
      const hold = async (route: Route) => {
        const isRead = route.request().method() === "GET";
        if (isRead === (kind === "reads")) {
          reach();
          await released;
        }
        await route.fallback();
      };
      await page.route(held, hold);
      return {
        reached,
        release: async () => {
          open();
          await page.unroute(held, hold);
        },
      };
    });
  },
  recordEarlierWeight: async ({ page }, provide) => {
    await provide(async ({ date, weightKg }) => {
      const origin = new URL(page.url()).origin;
      const response = await page.request.put(`${origin}/api/weights`, {
        data: { logicalDate: date.toISOString().slice(0, 10), weightKg },
        headers: { origin },
      });
      if (!response.ok()) {
        throw new Error(
          `Could not record the earlier weight (${response.status()}).`,
        );
      }
    });
  },
  watchPage: async ({}, provide) => {
    const errors: Error[] = [];
    await provide(async (page) => {
      page.on("pageerror", (error) => errors.push(error));
      await page.clock.setFixedTime(TEST_TIME);
      return page;
    });
    expect(errors, "Uncaught page errors").toEqual([]);
  },
  pageInTimeZone: async ({ browser, baseURL, watchPage }, provide) => {
    const contexts: BrowserContext[] = [];
    await provide(async ({ page, timezoneId }) => {
      const context = await browser.newContext({
        ...(baseURL === undefined ? {} : { baseURL }),
        timezoneId,
        storageState: await page.context().storageState(),
      });
      contexts.push(context);
      return watchPage(await context.newPage());
    });
    for (const context of contexts) {
      await context.close();
    }
  },
  page: async (
    { page, browser, baseURL, authenticated, passkeyDevice, watchPage },
    provide,
  ) => {
    if (passkeyDevice || authenticated) {
      await addPasskeyDevice(page);
    }
    await resetApp({ browser, origin: baseURL ?? "" });
    await watchPage(page);
    if (authenticated) {
      await signInAsOwner(page);
    }

    await provide(page);
  },
  otherDevicePage: async ({ browser, baseURL, page, watchPage }, provide) => {
    // `page` first, so that the other device sees the same backend.
    void page;
    const context = await browser.newContext({
      ...(baseURL === undefined ? {} : { baseURL }),
      timezoneId: "UTC",
    });
    const device = await watchPage(await context.newPage());
    const passkeys = await addPasskeyDevice(device);
    await provide(device);
    // While the virtual passkey device is attached, Chromium may not end
    // `context.close()`. Remove the device first.
    await passkeys.send("WebAuthn.disable").catch(() => {});
    await passkeys.detach().catch(() => {});
    await context.close();
  },
  visitorPage: async ({ browser, baseURL, page, watchPage }, provide) => {
    // `page` first, so that the visitor sees the same backend.
    void page;
    const context = await browser.newContext({
      ...(baseURL === undefined ? {} : { baseURL }),
      timezoneId: "UTC",
    });
    const visitor = await watchPage(await context.newPage());
    await provide(visitor);
    await context.close();
  },
});
