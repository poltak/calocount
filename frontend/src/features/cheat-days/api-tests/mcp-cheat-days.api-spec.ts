import { expect } from "@playwright/test";
import { test } from "../../core/api-tests/api-test.js";
import type { McpClient } from "../../core/api-tests/mcp-client.js";

const DATE = "2026-09-12";

async function manage(agent: McpClient, args: Record<string, unknown>) {
  return agent.callTool("manage_cheat_day", args);
}

test.describe("manage_cheat_day", () => {
  test("should set, change and clear a cheat day and report the target", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { timezone: "UTC", dailyCalorieTarget: 1900 },
    });
    const summary = async () =>
      (
        await agent.callTool("get_nutrition_summary", {
          start_date: DATE,
          end_date: DATE,
        })
      ).structuredContent;

    const set = await manage(agent, {
      action: "set",
      date: DATE,
      calorie_target: 2600,
    });
    expect(set.isError ?? false).toBe(false);
    expect(set.structuredContent).toEqual({
      date: DATE,
      calorie_target: 2600,
      cheat_day: true,
      profile: "owner",
    });
    expect(await summary()).toMatchObject({
      days: [{ date: DATE, calorieTarget: 2600, cheatDay: true }],
    });

    const changed = await manage(agent, {
      action: "set",
      date: DATE,
      calorie_target: 2449.6,
    });
    expect(changed.structuredContent).toMatchObject({
      calorie_target: 2450,
      cheat_day: true,
    });

    const cleared = await manage(agent, { action: "clear", date: DATE });
    expect(cleared.isError ?? false).toBe(false);
    expect(cleared.structuredContent).toEqual({
      date: DATE,
      calorie_target: 1900,
      cheat_day: false,
      profile: "owner",
    });
    expect(await summary()).toMatchObject({
      days: [{ date: DATE, calorieTarget: 1900, cheatDay: false }],
    });

    const again = await manage(agent, { action: "clear", date: DATE });
    expect(again.isError ?? false).toBe(false);
  });

  test("should list the tool as a write tool with a bounded input", async ({
    agent,
  }) => {
    const tools = (await agent.listTools()) as Array<{
      name: string;
      annotations?: Record<string, boolean>;
      inputSchema?: {
        required?: string[];
        properties?: Record<string, { maximum?: number }>;
      };
    }>;
    const tool = tools.find(({ name }) => name === "manage_cheat_day");

    expect(tool?.annotations).toMatchObject({
      readOnlyHint: false,
      idempotentHint: true,
    });
    expect(tool?.inputSchema?.required).toEqual(["action", "date"]);
    expect(tool?.inputSchema?.properties?.["calorie_target"]?.maximum).toBe(
      100_000,
    );
  });

  test("should refuse a wrong request and save nothing", async ({ agent }) => {
    const wrong: Array<[Record<string, unknown>, string]> = [
      [{ action: "set", date: DATE }, "missing_field"],
      [{ action: "set", date: DATE, calorie_target: -1 }, "invalid_field"],
      [{ action: "set", date: DATE, calorie_target: 100_001 }, "invalid_field"],
      [{ action: "set", date: DATE, calorie_target: "2000" }, "invalid_field"],
      [{ action: "clear", date: DATE, calorie_target: 2000 }, "invalid_field"],
      [{ action: "toggle", date: DATE }, "invalid_field"],
      [
        { action: "set", date: "2026-02-30", calorie_target: 2000 },
        "invalid_date",
      ],
      [
        { action: "set", date: "tomorrow", calorie_target: 2000 },
        "invalid_date",
      ],
      [
        { action: "set", date: DATE, calorie_target: 2000, note: "x" },
        "invalid_arguments",
      ],
      [
        { action: "set", date: DATE, calorie_target: 2000, profile: "cat" },
        "invalid_profile",
      ],
    ];
    for (const [args, code] of wrong) {
      const result = await manage(agent, args);
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(result.structuredContent).toMatchObject({ error: { code } });
    }

    const summary = await agent.callTool("get_nutrition_summary", {
      start_date: DATE,
      end_date: DATE,
    });
    expect(summary.structuredContent).toMatchObject({
      days: [{ date: DATE, cheatDay: false }],
    });
  });

  test("should accept the limits of the calorie target", async ({ agent }) => {
    const zero = await manage(agent, {
      action: "set",
      date: DATE,
      calorie_target: 0,
    });
    expect(zero.structuredContent).toMatchObject({ calorie_target: 0 });
    const top = await manage(agent, {
      action: "set",
      date: DATE,
      calorie_target: 100_000,
    });
    expect(top.structuredContent).toMatchObject({ calorie_target: 100_000 });
  });

  test("should keep the cheat days of the partner profile apart from the owner", async ({
    agent,
    ownerRequest,
    apiOrigin,
  }) => {
    const off = await manage(agent, {
      profile: "partner",
      action: "set",
      date: DATE,
      calorie_target: 3000,
    });
    expect(off.structuredContent).toMatchObject({
      error: { code: "profile_off" },
    });

    await ownerRequest.patch(`${apiOrigin}/api/settings`, {
      data: { partnerProfileEnabled: true },
    });
    const partner = await manage(agent, {
      profile: "partner",
      action: "set",
      date: DATE,
      calorie_target: 3000,
    });
    expect(partner.isError ?? false).toBe(false);
    expect(partner.structuredContent).toMatchObject({
      date: DATE,
      calorie_target: 3000,
      cheat_day: true,
      profile: "partner",
    });

    const range = { start_date: DATE, end_date: DATE };
    const owner = await agent.callTool("get_nutrition_summary", range);
    expect(owner.structuredContent).toMatchObject({
      days: [{ cheatDay: false }],
    });
    const partnerSummary = await agent.callTool("get_nutrition_summary", {
      ...range,
      profile: "partner",
    });
    expect(partnerSummary.structuredContent).toMatchObject({
      days: [{ calorieTarget: 3000, cheatDay: true }],
    });
  });
});
