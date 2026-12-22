# Calocount rules

These rules add to `AGENTS.md` and `docs/agents/`. The project's own
documents are [decisions](decisions.md) and [setup](setup.md).

## API black-box tests

Some routes have no page: the MCP endpoint, OAuth, the public summary JSON,
`/llms.txt` and the export routes. A black-box test cannot reach them, and an
integration test starts from a UI Logic method. So they have API black-box
tests. Each one does what an outside client does, such as ChatGPT or a
script, and checks only what that client gets back.

- Put each test in `frontend/src/features/<feature>/api-tests/`, in a file
  named `<workflow>.api-spec.ts`.
- Take `test` from `frontend/src/features/core/api-tests/api-test.ts`. Each
  test gets an empty backend with passkey sign-in, on the same
  Worker setup as the black-box tests.
- Call only the routes that the client calls, through `ownerRequest`,
  `anonymousRequest` or `agent` (an MCP client that the owner connected with
  OAuth). Do not read the database, and do not import code of the app.
- Make data the way the client does, or through the UI with the page objects
  of the black-box tests, when a person does that part, such as the consent to
  an app.
- Check the status, the headers and the body that the client reads. Do not
  check a value that the client does not use, such as an internal ID format.
- A behavior that a page shows belongs in a black-box test, not here.

## Controls of the black-box fixture

`docs/agents/testing.md` says to extend the fixture when a test cannot make a
condition by real means, and to record the control. Calocount's fixture in
`frontend/src/features/core/black-box-tests/black-box-test.ts` adds:

- `recordEarlierWeight({ date, weightKg })` saves an older record through
  the owner API. Use it for long histories. The calendar stops at the first
  month with data. A new log cannot jump to a previous year.
- `returnToTab(page)`: the owner looks at another tab of the same window and
  comes back. A headless browser keeps each tab visible, and Chrome DevTools
  has no control of the visibility, so no real switch fires the
  `visibilitychange` that a person's browser fires. The control fires that
  event on the page.
- `pageInTimeZone({ page, timezoneId })`: the owner opens the same session in
  a window whose clock is in another timezone, as after a flight over the date
  line. A browser keeps one timezone for a window, and the calendar day of the
  page comes from it, so no step on the page moves the day. The control opens
  a second browser context with the session of `page` and the given
  timezone, and closes it after the test.

- `holdRequests({ page, kind, path })`: the owner has a slow connection. The local
  Worker answers in a few milliseconds, so no step of a person fits between a
  request and its response. The control holds the `reads` or the `changes`
  that `page` sends to the API until the test calls `release()`. With `path`,
  it holds only the requests to that address. The requests and the responses
  stay the real ones.

The fixture sets the browser and the local test Worker to `TEST_TIME`.
Import that value from the test fixture for checks that depend on today.
All pages in one test report uncaught errors to the same list. A reset
clears the test database and the local photo bucket.

## Full app test controls

The two app clocks start at the same fixed instant. Advance each clock
explicitly when a test crosses midnight or a time limit.

The Node test backend provides `databaseControls.holdNextBatch()`. Wait for
`reached` before the competing write. Call `release()` in a `finally` block.
Use `failNextReadAfterBatch()` to fail one SELECT after a successful commit.
Both controls leave the actual SQL and transaction in place.
`seedMealHistory(count)` fills a fresh database for the large export check.
Use the API for ordinary test data.

## Clickable cards

A card that acts as one control uses a stretched button: a native `<button>`
with phrasing content only, whose `::after` covers the card. Its focus outline
goes around the whole card. Do not put block content in a button, and do not
give it an `aria-label` that hides the values of the card. A card that can act
as one control holds no other control. Put the other control outside the card.
