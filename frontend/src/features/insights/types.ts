import type { InsightEntry } from "@app/common/features/entries/utils/insights/insight-types";
import type { Audience } from "../core/logic/types.js";
import type { EntryEvents } from "../entries/types.js";
import type { SettingsEvents } from "../settings/types.js";
import type { WeightEvents } from "../weights/types.js";

/** A planned meal in the insight panels. It has no time, because nobody ate it yet. */
export type PlannedInsightEntry = Omit<InsightEntry, "consumedAt"> & {
  consumedAt: null;
};

/**
 * What the dashboard gives the insight panels: the events after which they
 * read again. The route composes them, because a feature cannot import the
 * private files of another feature.
 */
export interface InsightsSlotProps {
  entryEvents: readonly EntryEvents[];
  settingsEvents: readonly SettingsEvents[];
  weightEvents: readonly WeightEvents[];
  /** The plans that the food sources and the current day of Nutrition attention count. The other values compare finished days, and a plan is not part of them. */
  plannedEntries: readonly PlannedInsightEntry[];
  /** A visitor reads the public mirror of the insights. */
  audience: Audience;
  /**
   * Open an entry of the insights in the editor of the dashboard. The owner
   * dashboard gives it. Without it, the panels show no "Inspect entry" button.
   */
  onInspectEntry?: (input: { entryId: string; date: string }) => void;
}
