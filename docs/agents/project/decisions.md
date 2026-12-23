# Calocount decisions

The project's own choices, with their reasons. Read this file when you read
[decisions](../decisions.md).

## The port onto the template

- The app was rebuilt on the template. The black-box tests ran first against
  the earlier app, then against the rebuild with no change, because they know
  only what a user sees. The earlier app is deleted. Git history has it.
- The black-box Worker and browser use the same fixed instant. UTC is the
  default timezone. Tests for travel and daylight saving select other zones.
  The full app tests can advance the two clocks independently.
- Passkeys come from a Chromium virtual authenticator that says yes to each
  request (the `passkeyDevice` option and `otherDevicePage`).

## One Worker on one origin

- **The new app is one Cloudflare Worker.** It serves the API and the built
  frontend (Workers static assets) on one origin. The page
  calls the API on its own origin, so a deployment sends no CORS headers and
  the cookie is first-party. `frontend/dist` is the assets directory. A path
  that is not a file gets `index.html`, and the Worker answers `/api/*`,
  `/health`, `/health/*` and the paths that later phases add (`/mcp`,
  `/oauth/*`, `/.well-known/*`, `/llms.txt`, `/meal-photos/*`).
- **`wrangler.jsonc` is at the repository root.** The Deploy to Cloudflare
  button reads the root. A button from a subfolder needs a folder that has all
  its inputs, and `backend/` imports the workspace package `common/`. The
  `cloudflare.bindings` descriptions are in the root `package.json`, and
  `.dev.vars.example` lists the secret. The config has the same Worker name and
  D1 database as the earlier app. The Worker uses R2 for photos, Images for
  conversion and a scheduled task for cleanup. `vars` hold only values that
  every instance shares.
- **The frontend is built with an empty `VITE_API_BASE_URL`.** `pnpm run build`
  sets it, so the page uses its own origin whatever a local `.env` says.
- **The reset route is `POST /api/__black-box/reset`.** It empties each app
  table between black-box tests. It exists only when
  `CALOCOUNT_BLACK_BOX` is `true`, which only `scripts/black-box-next.mjs` sets.
  `BlackBoxStorage` deletes, `BlackBoxLogic` plans the batch and refuses without
  the setting, and the HTTP app mounts the handler only when `config.blackBox`
  is on. An integration test checks that the route is absent without the
  setting. After the database batch, the reset clears the local R2 bucket.
  Each test worker has a separate copy of the migrated local state.
- **The tests sign in with passkeys.** A test
  with `authenticated: false` gets an empty instance. For `authenticated: true`
  the fixture uses a virtual authenticator, opens the sign-in page, and saves
  the first passkey with the setup code, as a real owner does, and gives the
  test that page. The template's separate frontend and backend origins and the
  email form no longer fit.
- **The Worker runs with `wrangler dev` 4.158.0.** The earlier app stopped the
  dev proxy on the passkey sign-in with "Network connection lost". It did not
  appear here. If it comes back, run the Worker through Miniflare directly.
- **The build checks of the template run on the Worker.** They use the passkey
  sign-in on the Worker (`core/tests/browser/`). The check of the header
  fallback is gone, because the app has no user name in its header.

## What the new app keeps

- **No Access mode, and no `/api/add-meal`.** Each instance signs in with
  passkeys, and ChatGPT uses the MCP endpoint. No instance used Access mode or
  the old Custom GPT route when the port started, so the new app has neither,
  and their old tests have no new place.
- **Calocount's own stylesheet.** The new React frontend keeps the earlier app's
  look, with its palette and dark mode. It does
  not use the template's shared UI components, except the toast of the
  dashboard messages. The app does not load Tailwind, so the classes of a
  shared part do nothing, and `messages.css` gives the toast its place and
  look. A new panel in
  `.content-grid .primary-column` needs a `grid-column` rule next to the
  placement rules in `calocount-9.css`, or `grid-auto-flow: row dense` puts it
  in the first free cell. Facts that a new style must respect:
  - The three summary cards share one grid row, and `.summary-card` centers
    its content. Content that makes one card taller moves the content of the
    other two. On a phone a card is one third of the width, its ring is
    absolute at the bottom right, and its text is 8px to 9px. New text in a
    card uses `.metric-subtitle`, which keeps clear of the ring. Put a new row
    of controls under `.summary-grid`, not in a card.
  - `calocount-1.css` sets `border: 0` on each `button`, so a rule that sets
    only `border-color` on a button shows nothing. Use an inset `box-shadow`, a
    full `border`, or a pseudo-element.
  - The `--chart-*` tokens are for chart marks, not for text. Small text in an
    accent color needs a ratio of at least 4.5:1 on `--surface` in both
    themes, such as `--cheat-text`.
  - Each kind of mark on a chart has an entry in its legend.
  - A text field or a select in a dashboard form gets its look from the selector list in `form-control.css`. Add a new form to that list, and keep only its width and number style in its own rule.
- **API black-box tests for the routes that no page calls.** The MCP endpoint,
  OAuth, the public summary JSON, `/llms.txt` and the export routes have no
  page, so the black-box tests cannot reach them, and an integration test
  starts from a UI Logic method. These tests call the running app over HTTP as
  an outside client does, and run on the same Worker as the black-box
  tests. See [rules](rules.md).

## D1 and passkeys

- **The backend runs on Cloudflare Workers with D1.** `core/database/` has a
  Kysely dialect for a D1 binding (`d1-dialect.ts`), and `atomic` replaces
  `transaction()`: a Logic class plans statements with the `plan*` methods of
  Storage, and one D1 `batch()` runs them. The design comes from my-own-maps.
  The Worker entry is `core/server/worker.ts`, and `core/live/index.ts` builds
  the App from the Worker bindings.
- **The tests run on `node:sqlite`.** `core/tests/node-sqlite-d1.ts` has the
  shape of a D1 binding, with the limits of D1. It runs the files of
  `backend/migrations` in the order of their names.
- **`backend/migrations/0000` to `0016` are the SQL files of the earlier app, under
  their old names.** The production D1 database recorded those names as
  applied. Its tables keep their old columns (`ADOPTED_TABLES` in
  `core/database/table-kinds.ts`). A new table or change is a new file from
  `0017_<name>.sql` up, and a new table has the columns of `BaseTable`.
- **Sign-in is passkeys only, with the earlier app's rules.** The sign-in routes
  keep the paths and the JSON of the earlier app under `/api/auth`. The tables
  `passkeys`, `auth_sessions`, `auth_challenges` and `auth_attempts` are the old
  ones, so the passkeys and the sessions of the owner keep working. A session
  lasts 180 days of non-use and renews after a day of use. The secret
  `CALOCOUNT_SETUP_CODE` saves a passkey without a session, also when passkeys
  exist, and 10 wrong codes of one network (50 of all networks) in 15 minutes
  stop it. `CALOCOUNT_OWNER_KEY` (default `default`) keys the owner's rows.
- **The project generator and check use D1 SQL.** The old PostgreSQL helpers
  remain for template compatibility. See [database](../database.md).

## Entry photos

- **A photo is an R2 object, and the entry points at its key.** `PhotosStorage`
  wraps the `PHOTOS` bucket. The live root gives it the binding, and the test
  root gives `MemoryPhotoBucket`, so a test reads the bucket and can make one
  operation fail. Its storage key is `entriesPhotos`, because a Logic class may
  use only Storage whose key starts with its feature.
- **`POST /api/meals` and `PATCH /api/meals/:id` take JSON or multipart.** A
  multipart form has the entry as JSON in `payload` (or as single fields) and
  the file in `photo`. The reader counts the bytes as it reads, so a body that
  lies about its length stops at 11 MiB (the photo limit of 10 MiB, and a margin).
  A JSON body keeps the limit of 100 kB. The form cannot set `photoKey`: a
  caller sends a new file or leaves the photo as it is. The types JPEG, PNG and
  WebP are checked against the first bytes of the file. The dashboard does not
  take HEIC. Only `add_meals` converts it (see "MCP photos" below).
- **The file goes to the bucket before the entry is saved,** because the entry
  needs the key. A failed save deletes the new object. A replaced or deleted
  photo is deleted after the save, and only when no other entry uses the key:
  a copy shares the key of its source, so the object lives until the last
  reference goes.
- **`GET /api/photos/<key>` sends the photo to the owner whose entry uses the
  key.** A key that no entry of the owner uses is a 404, so a key of another
  owner gives nothing. The key has one encoded segment at a time; a control
  character or `..` is a 400.
- **The hourly `scheduled` handler runs `PhotoCleanupLogic`.** It lists the
  `meals/` prefix in bounded runs (100 objects a page, 10 pages), deletes objects
  that are older than 24 hours and that no entry uses, and keeps its place in
  `__calocount/photo-cleanup-cursor.json` in the same bucket. A damaged or stale
  place sends the next run back to the start, which is safe.
- **A client types the multipart request as JSON.** The Hono client types the
  `json` argument of the route. A photo upload gives the same entry there, and
  replaces the body with the form in `init` (`photoUpload` in `entry-form.ts`).

## The public view

- **`/` is the owner dashboard with `audience: "public"`, and `/owner` is the
  same dashboard with `audience: "owner"`.** The public page needs no session.
  It reads the mirrors of the owner reads under `/api/public/`, and it has no
  control that changes data. The owner controls are hidden when the audience is
  public: the settings button, the entry form and buttons, the saved entries,
  and the weight form. While the owner keeps the public view off, the routes
  answer 404 with the code `public_view_off`, and the page opens `/owner`,
  which asks for the sign-in. `/llms.txt` follows the same switch. A new owner
  starts with the view off, and an owner who had it on keeps it on.
- **Each public mirror sits beside its owner read.** `GET /api/public/days`,
  `/api/public/days/:date`, `/api/public/dashboard/summary` and
  `/api/public/insights` live in `entries` and `insights`, not in
  `public-view`, because a feature may import another feature only through its
  `types.ts`. `public-view` keeps the gate middleware (`requirePublicView`).
  `GET /api/public/summary` stays for agents, with its views `daily`, `month`
  and `day`. There is no Access mode for the mirrors, so a new path under
  `/api/public` needs no Access change.
- **A public body is a subtype of the owner body.** Each private field stays in
  the public body with a fixed empty value, and its type is the empty literal
  (`caption: ""`, `notes: null`, `createdAt: 0`). So the owner frontend code
  reads both, the owner API does not change, and a projection that copies a
  private field does not compile. `PublicEntry` is built from the owner type,
  so a new owner column breaks `publicEntryOf` until someone decides whether
  the column is public. A projection names each field and never spreads a row.
  Item IDs, weight IDs and the `source` of the nutrient goals are public. The
  items of the insights lose `nutrientProvenance`, and `referenceSettings` are
  both `false`.
- **The public routes read through the Logic classes** of `entries`, `settings`
  and `weights`, in `backend/src/features/public-view/handlers/`. They never
  read the Storage of those features. `utils/public-projection.ts` lists each
  public field by name, so a new private column cannot reach a visitor.
- **Days count in the saved timezone of the owner,** and in UTC when it is
  missing or invalid. The daily view keeps the latest 366 days.
- **A request with no `view` is the old `dashboard` view.** It is the 30-day
  projection of food items and nutrients, with the old JSON (no `view` field):
  `readDashboard` in `public-view/handlers/public-dashboard-read.ts`. The
  weights are newest first, as the earlier app listed them. `view=dashboard` is the
  same view, and `/llms.txt` describes it again.
- **`GET /meal-photos/<entry ID>` serves the photo of an entry to a visitor.**
  The URL holds the entry ID, so the R2 key stays private. It answers only
  while the public view is on, and only for a complete entry of the owner with
  a JPEG, PNG or WebP photo in the seven days that end today in the saved
  timezone (`public-photo-policy.ts` in `common`, which the entry projection
  also uses for `hasPhoto`). Any other case is the same 404 body.
  A matching `If-None-Match` gets a 304.
- **The public page has a calendar and photo thumbnails.** The calendar is the
  panel of the history feature with `audience: "public"`, which reads
  `GET /api/public/days?month=YYYY-MM`. `routes.tsx` gives it to the dashboard
  as a render prop, as it does for the owner. The photo address is
  `/meal-photos/<entry ID>`, which `PhotoPreviewLogic` builds from the
  `hasPhoto` of the public entry.

## Insights

- **The insight panels read one route, `GET /api/insights`.** It returns the
  complete entries of the last 30 finished days and of today, counted in the
  timezone of the device, with the goals that the panels compare them with
  (the calorie target, the nutrient goals, the protein target of each date and
  the reference confirmations). Each read replaces the entries as a whole, so
  an edit or a delete cannot leave an old entry behind. The Logic reads again
  after an entry, settings or weight event, and when the window gets the focus.
- **The calculations are pure code in `common/features/entries/utils/insights/`.**
  They sit in `entries` because they use its nutrient code, and a feature may
  not import the private files of another. The public view and the MCP tools
  can use them later.
- **The panels have no "Inspect entry" action yet.** The old app opened the
  entry in the dashboard editor or in an editor for older entries. The new
  panels only list the entries.

## MCP photos

- **`add_meals` takes `photos` and `photo_meal_indices`.** The tool checks the
  values with the old messages and codes, downloads each photo, and stores it
  with the entry in one call. `EntriesLogic.createExternal` does the work with
  two Services in `core/services/`: `PhotoDownloadService` (`fetch`) and
  `ImagesService` (the Cloudflare `IMAGES` binding). The photo key uses the
  entry ID `meal_external_<request ID>`, as the earlier app did.
- **Only the file hosts of ChatGPT are fetched,** over HTTPS with no port and
  no credentials (`files.openai.com`, `*.oaiusercontent.com` and Azure Blob
  account hosts). A Worker started for the black-box tests (`CALOCOUNT_BLACK_BOX`)
  also fetches `http://localhost` and `http://127.0.0.1`, so that an API test
  can serve an image. No deployment has this switch.
- **A redirect is a failed download.** Workers do not implement
  `redirect: "error"` and `fetch` throws on it, so the Service uses `manual` and
  rejects a 3xx answer.
- **A failed download saves the meal without the photo** and adds
  `photo_status: "download_failed"` to its result. Any other photo problem
  (type, size, content, conversion) saves no meal and gives the tool error with
  the old code. A retry of a saved request ID does not download again.
- **HEIC becomes a JPEG through `IMAGES`.** A Worker with no `IMAGES` binding
  (a plain `wrangler dev`) refuses HEIC with `image_conversion_unavailable`, as
  the earlier app did. The local binding of `wrangler dev` has no HEIC decoder, so
  the API tests accept `image_conversion_failed` or `image_conversion_unavailable`
  there.

## Planned entries

Plans live in `planned_entries`. Reads of eaten meals use `meal_logs`, which
keeps plans out of the day's eaten totals. Consuming a plan inserts the meal
and its items and deletes the plan in one batch. The meal ID comes from the
plan ID, so a retry finds the same meal.

The planned tag of the calorie or protein card switches the whole page
between logged values and logged values with plans. The switch counts the
plans of the day in view, on that day, in each panel that shows the day:
the summary cards, the date strip, the calendar, the trend charts, the
nutrient consistency, the macros, the entries total, the nutrition details,
the food sources and the current-day row of Recorded excess. A panel that counts plans says "with plans". When the
day in view is today, the 7-day average then includes today, because its
plans finish the day. The logging streak, the maintenance estimate, the last
4 weeks and the rest of the insights describe finished days, so they never
count a plan. `utils/shown-values.ts` in the entries feature adds the plans.

## Skipped dates

A profile can skip a date and resume tracking on that date. The date uses
the same local calendar as the food log. A skip hides meals and plans on
the dashboard. It preserves saved meals, plans and the calorie target.
The food averages, trends and cheat day count omit the date. A skipped
date neither adds to a logging streak nor ends it. Weight records remain
independent of food tracking. The JSON export includes the saved meals
and the list of skipped dates.

## Changes, reads and messages on the dashboard

- **A button waits for a change, not for a read.** The page reads again when
  it gets the focus, so the first click after a return to the tab comes during
  a read. A disabled button drops that click. A change during a read is safe:
  it starts a new read, which replaces the older one. A caller whose read was
  replaced waits for the new one (`LatestRequest.run`). The day arrows and the
  profile links wait only until the change is saved (`saving`), not for the
  read after it. The other buttons wait for both (`busy`).
- **The values of the old day stay, dim, until the new day is read.** Then the
  page does not jump. The buttons that act on a value of the day wait for the
  read (`dayBusy`), because their value belongs to another day. The day arrows
  do not wait, and nothing above them changes its height during a read, so a
  second tap goes one more day.
- **A form stays open until the dashboard has read the change.** A form that
  closes before that shows the old values, and a saved change looks lost.
- **A result is a toast, not a line at the top of the page.** The buttons of an
  entry are up to 2,500px below the top on a phone, so the owner did not see
  why a copy failed. A line in the page also moves the buttons below it, and
  the next click misses them. Each source of an error has its own toast, so an
  old error does not hide a new result. The title names the source, because two
  sources can fail for one reason. An error stays until the owner closes it,
  tries again or cancels the form. The cheat day, consume, weight and settings
  forms show their errors in the form. The add form and the entry editor show
  theirs as a toast.
- **A day that could not be read is a state of the page, not a result.** A panel
  with the reason and a Try again button takes the place of the day's panels,
  because empty panels say that nothing was logged.
- **The Owner and Partner links wait until a change is saved.** Each request
  takes the abort signal of its Logic, as the template's
  [code architecture](../code-architecture.md) asks, so a page that closes
  cancels its change without a message. The links hold the owner on the page
  until the backend has kept the change. The Back button of the browser and a
  closed tab still cancel it.
