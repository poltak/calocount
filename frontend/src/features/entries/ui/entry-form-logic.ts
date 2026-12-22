import { Logic, type TaskState } from "@app/common/features/core/logic/logic";
import { zonedTimestamp } from "@app/common/features/core/utils/logical-date";
import {
  entryKind,
  entryKindForTime,
  type EntryKind,
} from "@app/common/features/entries/utils/entry-kind";
import { mealPhotoError } from "@app/common/features/entries/utils/meal-photo";
import type { NutrientKey } from "@app/common/features/entries/utils/nutrients";
import {
  requireApiSuccess,
  encodeApiParam,
} from "../../api/client/api-client.js";
import type { FrontendLogicProps } from "../../core/logic/types.js";
import type { EntryEvent } from "../types.js";
import { clockTime } from "../../core/utils/dashboard-format.js";
import {
  editBody,
  newEntryBody,
  photoUpload,
  startDraft,
  type EditDraft,
  type NewEntryValues,
  type TotalField,
} from "../utils/entry-form.js";
import {
  pendingEntry,
  type EntryView,
  type PendingEntry,
} from "../utils/entry-view.js";
import { failureMessage } from "../../core/logic/failure-message.js";

type EntryFormProps = FrontendLogicProps<never, "clock", "meals">;

interface EntryFormState {
  addFormOpen: boolean;
  /** The time that the form for a new entry starts with. */
  formTime: string;
  /** The type that the form for a new entry suggests for that time. */
  formKind: EntryKind;
  addEntryState: TaskState;
  addEntryError: string | null;
  /** The open edit, or `null`. Only one entry is edited at a time. */
  draft: EditDraft | null;
  saveEntryState: TaskState;
  saveEntryError: string | null;
  /** The row for the entry that is being added. It goes when the dashboard has read the day again, or when the add fails. */
  pendingEntries: PendingEntry[];
}

/** A change to a text field of the edit. */
type DraftChange =
  | { field: "name" | "description"; value: string }
  | { field: TotalField; value: string }
  | { field: "kind"; value: string };

/** The form for a new entry, and the edit of an entry. */
export class EntryFormLogic extends Logic<
  EntryFormProps,
  EntryFormState,
  EntryEvent
> {
  constructor(deps: EntryFormProps) {
    super({
      deps,
      initialState: {
        addFormOpen: false,
        formTime: "",
        formKind: "snack",
        addEntryState: "pristine",
        addEntryError: null,
        draft: null,
        saveEntryState: "pristine",
        saveEntryError: null,
        pendingEntries: [],
      },
    });
  }

  /** True while a request of this Logic runs, so the page can hold the other actions. */
  get busy(): boolean {
    return (
      this.state.addEntryState === "running" ||
      this.state.saveEntryState === "running"
    );
  }

  /** Start the form at the time of day on this device, with the type that fits it. */
  openAddForm(): void {
    const { clock } = this.deps.services;
    const formTime = clockTime(clock.now(), clock.timeZone());
    this.setState({
      addFormOpen: true,
      formTime,
      formKind: entryKindForTime(formTime),
      addEntryState: "pristine",
      addEntryError: null,
    });
  }

  closeAddForm(): void {
    this.setState({ addFormOpen: false, addEntryError: null });
  }

  /** Log an entry on `date`, at the time in the form. */
  async addEntry({
    date,
    values,
  }: {
    date: string;
    values: NewEntryValues;
  }): Promise<void> {
    await this.executeTask("addEntry", async () => {
      const consumedAt = zonedTimestamp({
        date,
        time: values.time,
        timeZone: this.deps.services.clock.timeZone(),
      });
      if (consumedAt === null) {
        throw new Error("Enter a valid entry time.");
      }
      const photoProblem = values.photo ? mealPhotoError(values.photo) : null;
      if (photoProblem) {
        throw new Error(photoProblem);
      }
      try {
        const json = newEntryBody({ values, consumedAt });
        const [item] = json.items;
        this.setState({
          pendingEntries: [
            pendingEntry({
              date,
              pending: "creating",
              entry: {
                consumedAt,
                time: values.time,
                name: item?.name ?? "New entry",
                description: json.caption,
                kind: json.mealType,
                calories: item?.calories ?? 0,
                protein: item?.proteinG ?? 0,
                carbs: item?.carbsG ?? 0,
                fat: item?.fatG ?? 0,
                savedEntryId: null,
                photoKey: null,
                publicPhoto: false,
                items: [],
              },
            }),
          ],
        });
        const response = await this.deps.api.meals.$post(
          { json },
          {
            init: {
              signal: this.signal,
              ...(values.photo
                ? photoUpload({ entry: json, photo: values.photo })
                : {}),
            },
          },
        );
        await requireApiSuccess(response);
        this.setState({ addFormOpen: false });
        // The pending row stays until the dashboard has read the day again.
        try {
          await this.events.emit({
            type: "entriesChanged",
            message: "Entry added.",
          });
        } catch {
          // A listener that fails does not undo an entry that the backend kept.
        }
      } catch (error) {
        throw new Error(failureMessage(error), { cause: error });
      } finally {
        this.setState({ pendingEntries: [] });
      }
    });
  }

  startEdit({ entry }: { entry: EntryView }): void {
    this.setState({
      draft: startDraft(entry),
      saveEntryState: "pristine",
      saveEntryError: null,
    });
  }

  cancelEdit(): void {
    this.setState({ draft: null, saveEntryError: null });
  }

  changeDraft(change: DraftChange): void {
    const { draft } = this.state;
    if (!draft) {
      return;
    }
    if (change.field === "kind") {
      this.setState({ draft: { ...draft, kind: entryKind(change.value) } });
    } else if (change.field === "name" || change.field === "description") {
      this.setState({ draft: { ...draft, [change.field]: change.value } });
    } else {
      this.setState({
        draft: {
          ...draft,
          totals: { ...draft.totals, [change.field]: change.value },
        },
      });
    }
  }

  /**
   * Choose the photo that replaces the saved one. It returns why the file is
   * refused, or `null`. A refused file is not kept.
   */
  changeDraftPhoto({ photo }: { photo: File | null }): string | null {
    const { draft } = this.state;
    if (!draft) {
      return null;
    }
    const problem = photo ? mealPhotoError(photo) : null;
    this.setState({
      draft: { ...draft, photo: problem ? null : photo },
      saveEntryError: problem,
    });
    return problem;
  }

  /** A typed value counts as entered by hand. A blank value has no origin. */
  changeDraftNutrient({
    itemIndex,
    key,
    value,
  }: {
    itemIndex: number;
    key: NutrientKey;
    value: string;
  }): void {
    this.changeDraftItem({
      itemIndex,
      change: (item) => ({
        nutrients: { ...item.nutrients, [key]: value },
        origins: {
          ...item.origins,
          [key]: value.trim() === "" ? "" : "manual",
        },
      }),
    });
  }

  changeDraftOrigin({
    itemIndex,
    key,
    origin,
  }: {
    itemIndex: number;
    key: NutrientKey;
    origin: string;
  }): void {
    this.changeDraftItem({
      itemIndex,
      change: (item) => ({
        nutrients: item.nutrients,
        // An origin belongs to a known value, so a blank field keeps none.
        origins: {
          ...item.origins,
          [key]: (item.nutrients[key] ?? "").trim() === "" ? "" : origin,
        },
      }),
    });
  }

  async saveEdit(): Promise<void> {
    await this.executeTask("saveEntry", async () => {
      const { draft } = this.state;
      if (!draft) {
        return;
      }
      try {
        const json = editBody(draft);
        const response = await this.deps.api.meals[":id"].$patch(
          { param: { id: encodeApiParam(draft.original.id) }, json },
          {
            init: {
              signal: this.signal,
              ...(draft.photo
                ? photoUpload({ entry: json, photo: draft.photo })
                : {}),
            },
          },
        );
        await requireApiSuccess(response);
      } catch (error) {
        throw new Error(failureMessage(error), { cause: error });
      }
      // The edit stays open until the dashboard has read again, so that the row does not show the old values.
      await this.events.emit({
        type: "entriesChanged",
        message: "Entry saved.",
      });
      // An insight can open the edit of another entry during that read.
      if (this.state.draft?.original.id === draft.original.id) {
        this.setState({ draft: null });
      }
    });
  }

  private changeDraftItem({
    itemIndex,
    change,
  }: {
    itemIndex: number;
    change: (item: EditDraft["items"][number]) => EditDraft["items"][number];
  }): void {
    const { draft } = this.state;
    const item = draft?.items[itemIndex];
    if (!draft || !item) {
      return;
    }
    this.setState({
      draft: {
        ...draft,
        items: draft.items.map((current, index) =>
          index === itemIndex ? change(item) : current,
        ),
      },
    });
  }
}
