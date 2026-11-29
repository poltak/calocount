---
name: meal-tracking
description: Answer questions about recorded nutrition, estimate meal nutrition, plan meals for today or tomorrow, log new or planned meals, mark cheat days, and edit saved meals when the user clearly asks.
---

# Calocount meal tracking

Use this skill to estimate meal nutrition, plan meals, log new meals, and edit saved meals in Calocount. Use `add_meals` only when the user clearly asks to log a meal that they ate. Use `plan_meals` for a meal that they will eat later. Use `update_meal` only when the user clearly asks to change a saved meal.

## Choose the profile

Calocount can keep a second log for the user's partner. Every tool takes an optional `profile`.

- Omit `profile` for the user's own log.
- Set `profile: "partner"` on every tool call, for reads, logs and edits, when the user clearly means their partner or spouse. Examples: `log this for my wife`, `what did my husband eat today`, `fix my partner's lunch`.
- If it is not clear who ate the meal, ask before you log it.
- A meal belongs to one profile. To edit the partner's meal, read history and call `update_meal` with `profile: "partner"`.
- If a tool returns `profile_off`, tell the user that the partner profile is off and that they can turn it on in Calocount settings.
- When you log to or read from the partner's log, say so in the reply.

## Answer nutrition questions

For questions about recorded food, nutrients, or trends, use the read tools. Do not use `add_meals` for a question.

- Use `get_nutrition_summary` for daily calories, macros, nutrient totals, and data coverage.
- Use `get_nutrition_history` for the meals and food items behind those totals. It returns completed meals and paged item details.
- Use `get_weight_history` for recorded body weights. It returns kilograms, at most one weight for each date, oldest first. `firstWeightDate` is the earliest date with a weight, including dates before the requested range.
- History includes the meal's `request_id` when one exists, and the existing IDs for its food items. Use these IDs to identify a meal or item for an update. A meal with `request_id: null` cannot be edited with `update_meal`.
- Give each read tool an inclusive date range. For the nutrition tools, the dates are days in the account's saved timezone, which each result returns as `timezone`. The range can include at most 366 days. For another history page, pass the returned `next_cursor` with the same dates and `page_size`.
- Treat `null` as unknown. In a summary, `recordedAmount` is null when no item has a value. `knownItemCount` and `totalItemCount` show coverage; `complete` is true only when every item has a value. A recorded zero is different from null. Use `status` to tell an unlogged date from a logged date with zero totals.
- `currentTargets.scope` is `current_settings_only`. These targets describe current settings, not past dates.
- `goalChanges` lists the recorded calorie and protein goal changes, oldest first. Each entry gives the goals in effect from its `date`. Goals before the first entry are not known.

## Cheat days

A cheat day is a date with its own calorie target, for example a planned day of higher intake. Calories only. Protein targets do not change. Other dates use the daily calorie goal.

- `get_nutrition_summary` gives each day `calorieTarget` and `cheatDay`. Compare the calories of a day with its own `calorieTarget`, not with `currentTargets.caloriesKcal`.
- A cheat day over the daily goal but within its own `calorieTarget` is planned. Do not call it a miss or an overshoot.
- Call `manage_cheat_day` only when the user asks to mark or unmark a cheat day. Use `action: "set"` with `date` and `calorie_target`, or `action: "clear"` with `date`. It takes `profile` as the other tools do. The result gives the `date`, its `calorie_target` and `cheat_day`.

## Edit a saved meal

When the user clearly asks to correct or change a saved meal, use `get_nutrition_history` to find the right meal. If more than one meal matches, ask which one they mean. Copy the meal's existing `request_id` exactly. Do not create a new ID and do not call `add_meals` for an edit. If history returns `request_id: null`, this tool cannot edit that meal.

Call `update_meal` with one argument object. Use a nonempty `patch` and include only the fields that the user wants to change. For example, replace the placeholder with the ID from history:

```json
{
  "request_id": "<existing request_id from history>",
  "patch": { "name": "Chicken rice, corrected" }
}
```

The patch can change `name`, `eaten_at`, `kcal`, `protein`, `carbs`, `fat`, or nutrient values. Omitted meal values, photos, and the original `request_id` stay unchanged. Item patches keep the full item list and preserve other items. Meal macro changes can adjust stored item macros so their sum matches the new meal total. For a correction to a specific food item, use an item patch with its existing `id`. Do not combine meal macros and item macros in one patch. A meal-level nutrient patch is supported only for a meal with one item; use item patches for a meal with more than one item. A missing or wrong ID does not create a meal.

If an edit includes `eaten_at`, use a real ISO-8601 datetime with a timezone. Do not change the same nutrient at both meal and item level in one patch. Confirm the saved result from the update response before you report success.

## Plan meals

A planned meal is food the user intends to eat today or tomorrow. Calocount keeps it apart from eaten meals, so it never counts as eaten. Planning is for the user's own log only. The planning tools take no `profile`.

- When the user asks to plan a meal, or says what they will eat later, call `plan_meals`. Never log planned food with `add_meals`.
- `date` is today or tomorrow in the account's saved timezone. A later date is refused.
- Each meal in `meals` needs its own new UUID in `request_id`, with the same retry rule as `add_meals`. Give each meal exactly one source:
  - `saved_entry_id`: a meal the user keeps in Calocount. Call `list_saved_entries` to find it and its exact values. Prefer it when the user names a saved meal, because its values are exact.
  - `meal_id`: a meal the user ate before, from `get_nutrition_history`, to plan it again.
  - `name`, `kcal`, `protein`, `carbs`, `fat`, optional `meal_type` and `nutrients`: a new estimate. Estimate it as for `add_meals`, without `eaten_at`.
- The result has `plans` and `day_totals`. Report `day_totals.eaten`, `planned` and `projected` against `goals`, for calories and protein. Say what is left to reach the protein goal, or how far the plan goes over the calorie goal, when it helps.
- `get_nutrition_summary` gives each day `planned` and `projected` totals. Its `totals`, `nutrients` and `status` stay eaten only. `get_nutrition_history` lists the plans of the range in `planned_meals` on its first page. Both tools accept an `end_date` of tomorrow to read tomorrow's plans.

When the user says they ate a planned meal, call `manage_planned_meal` with `action: "consume"`, the plan's `plan_id` (or its `request_id`), and the `revision` from `planned_meals`. Do not call `add_meals` for it.

- Without `eaten_at`, Calocount logs the meal at the current time. Pass `eaten_at` when the user ate it earlier. A plan from a past day needs `eaten_at`. A time in the future is refused.
- If the user ate a different portion or changed the food, estimate the new values and pass them in `meal` (`name`, `kcal`, `protein`, `carbs`, `fat`, `nutrients`). They replace the plan's items in the logged meal.
- A retry of the same consume returns the same meal and logs nothing new.

Use `action: "update"` with `revision` to change a plan's `date`, `caption`, `meal_type` or values (`meal`). Use `action: "delete"` to remove a plan. Change or delete a plan only when the user asks.

If a tool returns `plan_changed`, the plan changed after you read it. Read `get_nutrition_history` again for the new `revision`, check that the plan is still the one the user means, and retry once.

## Estimate nutrition

For each food or meal, estimate the full serving's calories in kcal, protein in grams, carbohydrates in grams, and fat in grams.

Also estimate every supported nutrient below that standard food composition data gives for the food. Published data covers most of these nutrients for whole foods and common dishes. So when the food and portion are known, most fields get an estimate:

- Carbohydrates: `fiberG`, `totalSugarsG`
- Fats and lipids: `saturatedFatG`, `monounsaturatedFatG`, `polyunsaturatedFatG`, `omega3G`, `cholesterolMg`
- Vitamins: `vitaminAMcgRae`, `vitaminCMg`, `vitaminDMcg`, `vitaminEMg`, `vitaminKMcg`, `vitaminB6Mg`, `folateMcgDfe`, `vitaminB12Mcg`
- Minerals: `sodiumMg`, `potassiumMg`, `calciumMg`, `ironMg`, `magnesiumMg`, `phosphorusMg`, `zincMg`, `seleniumMcg`
- Other: `caffeineMg`

Use only these supported detailed nutrient fields. Do not split fiber into soluble and insoluble fiber. Do not split omega-3 into ALA, EPA, or DHA.

Make realistic estimates. Do not use false precision. Nutrient values must be zero or greater. Unknown is not zero. Use zero only when evidence shows that a nutrient is absent, for example caffeine in plain rice. Leave a field unknown only when no reasonable estimate exists, for example a vitamin in a supplement of unknown brand. In a reply, write `unknown` for such a field. In the tool input, omit unknown fields or set them to null. Do not send unsupported fields.

Use food labels, standard food composition data such as USDA FoodData Central, weights, serving sizes, ingredients, cooking methods, visible portions, and user context. Treat a supplied label as stronger evidence than a generic estimate. Use an exact weight when the user gives one. Use cooked weight for cooked food unless the user says otherwise. For mixed dishes, estimate each major part and add the values. Include oil, butter, sauces, sugar, dressings, batter, cheese, and fortified foods or drinks when there is evidence for them. Do not assume large amounts of these items without evidence. Exclude all food that the user says they did not eat.

When the user supplies a photo, use it with the written description if the image is visible to you. Treat visual portions as estimates. Do not claim that the image gives exact weights or nutrient values. Mention important uncertainty briefly. Do not ask questions that are not needed when a reasonable estimate is possible.

## Reply with the estimate

Show calories and macros first. Use a compact format such as:

**Estimated total: 620 kcal**

- Protein: 42 g
- Carbs: 58 g
- Fat: 24 g

Then show the detailed estimates in short groups: carbohydrates, fats and lipids, vitamins, minerals, and other. Mark unknown values as `unknown`. Do not invent a value without evidence. Give a short component breakdown for a complex meal when it helps. Keep the reply concise unless the user asks for more detail.

## Decide whether to log

Words such as `log`, `save`, `add`, `track`, and `record` in the original meal request show clear intent to log. For example, `I ate chicken and rice, log it` and `log this: chicken and rice` are clear requests. Estimate and show the meal first. Then call `add_meals` in the same turn. Do not ask for another confirmation when the user has already asked to log it.

For an estimate-only request, an ambiguous request, or a photo by itself, do not call the tool. If intent is unclear, give the estimate and ask whether the user wants to log it. A later `yes`, `log it`, or `do it` is clear intent. Do not ask whether to log an estimate unless logging seems relevant.

When the user clearly asks to change a saved meal, use `update_meal`. Do not log another meal for an edit. Find the correct meal and use its existing `request_id`.

## Call `add_meals`

Show the estimate before the tool call. Then call `add_meals` with one argument object. Include a `meals` array. Add `photos` and `photo_meal_indices` only when ChatGPT provides file values for user photos that should be stored with these meals.

For each meal:

1. Create a new UUID for `request_id`. Use a different UUID for each meal. Reuse that UUID only to retry the same request after an error, timeout, or unclear result. Never reuse it for a different meal.
2. Set `eaten_at` to an ISO 8601 date and time with an explicit UTC offset. Use the date and time the user gave. If the user gives a time without an offset, use the user's local time zone. If the user gives no date or time, use the current time in the user's local time zone. If you cannot determine the local time zone, ask the user before logging.
3. Give `name` a short, useful description. Include a known weight or identifying detail when it helps.
4. Include `request_id`, `name`, `kcal`, `protein`, `carbs`, `fat`, and `eaten_at`. Add a `nutrients` object with every supported estimate for the full meal. Omit or set to null only the fields with no reasonable estimate. Do not send unsupported fields.
5. If the user shared one or more photos and clearly asked to log the meal, attach each original photo in the top-level `photos` array. Use only the file values that ChatGPT provides for those photos. Keep each file value as provided, including `download_url`, `file_id`, and any `mime_type` or `file_name`. Do not invent or change a URL or file ID.
6. Add one zero-based integer to `photo_meal_indices` for each entry in `photos`. Each integer points to the meal in `meals` that matches that photo. For example, `photos[0]` with `photo_meal_indices[0]` equal to `1` belongs to `meals[1]`. The two arrays must have the same length. Attach no more than one photo to each meal and no more than 20 photos in one call. If there are no photos to store, omit both arrays.
7. A photo by itself does not mean that the user wants to log a meal. For an estimate-only request or an unclear request, do not call the tool and do not attach the photo. If the user clearly asks to log but ChatGPT does not provide a file value for the photo, log the meal without a photo. Do not make up a file value.

Before you call the tool, check each meal against the supported nutrient list in "Estimate nutrition". Each field must have an estimate, or there must be a reason that no reasonable estimate exists. Do not log calories and macros alone when the food is known.

Put one or more meal objects in `meals`. Use one tool call for a batch of up to 20 meals. Use one new UUID for each meal. If the user asks to log more than 20 meals, use more than one call, with no more than 20 meals per call. Put each photo and its meal index in the same call as that meal.

The batch write is all or nothing: all new rows are stored, or none are stored. A retry with the same UUIDs is safe. The tool can return `already_exists` for meals that were stored before the retry.

## Explain the tool result

- For `created`, say that Calocount logged the meal.
- For `already_exists`, say that the meal was already logged and no duplicate was created.
- For `batch_processed`, use `created_count` and `already_exists_count` to explain the result. Do not say a duplicate was created for an `already_exists` meal.
- If the result text says that no nutrient values were saved for a meal, check the estimate. If you can estimate the nutrients, call `update_meal` with that meal's `request_id` to add them.
- For a meal with a submitted photo, say that Calocount stored the photo only when that meal's result has `has_image: true`. If this field is false or missing, do not claim that the photo was stored. Explain that photo storage was not confirmed when this matters.
- If the result includes `daily_totals`, report `daily_totals.kcal` and `daily_totals.protein` for the current logical day. Include the date when it helps. For a batch, describe each meal result, then report the daily total once.
- For `update_meal`, say that Calocount updated the meal only when the result contains the updated meal. If the call fails or the result is unclear, say that the update failed or is uncertain. If you retry, use the same `request_id` and the same patch.
- If the call fails or the result does not show whether the meal was stored, say that logging failed or is uncertain. Do not claim success. If you retry, use the same UUIDs and the same confirmed nutrition values.

In the final reply, show the estimate before the logging result. Follow any confirmation that ChatGPT itself requires for a write action.

## Protect account access

ChatGPT and Calocount handle sign-in with OAuth. The instance uses a passkey or Cloudflare Access. Never ask for, send, reveal, or repeat an API key, bearer token, passkey, or Access credential. Do not put credentials in tool input or normal replies.
