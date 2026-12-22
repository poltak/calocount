import { useEffect } from "react";
import { Toaster, toast } from "../../core/ui/shadcn/toast.js";
import { useDashboard } from "./dashboard-context.js";

/**
 * A toast that goes when `text` changes. With `failed`, which names the thing
 * that went wrong, it is an error: it stays until then, or until the owner
 * closes it.
 */
function Message({ text, failed }: { text: string | null; failed?: string }) {
  useEffect(() => {
    if (text === null) {
      return;
    }
    const id = toast.add(
      failed === undefined
        ? { title: text }
        : { title: failed, description: text, type: "error", timeout: 0 },
    );
    return () => toast.close(id);
  }, [text, failed]);
  return null;
}

/**
 * The results of the changes and the reads. They are toasts, because a line in
 * the page is out of view after a scroll, and it moves the buttons below it.
 * Each source has its own toast, so an old error does not hide a new result. The
 * title of an error names its source, because two sources can fail for one
 * reason, such as no connection.
 */
export function DashboardMessages() {
  const { dashboard, form, actions, planned, cheat } = useDashboard();
  const { state } = dashboard;
  return (
    <>
      <Toaster />
      <Message
        failed="The entry could not be added."
        text={form.state.addEntryError}
      />
      <Message
        failed="The entry could not be saved."
        text={form.state.saveEntryError}
      />
      <Message
        failed="The change could not be made."
        text={actions.state.actError}
      />
      <Message
        failed="The plan could not be changed."
        text={planned.state.actError}
      />
      <Message
        failed="The cheat day could not be removed."
        text={cheat.state.removeError}
      />
      <Message
        failed="The day could not be loaded."
        text={state.dayFailed ? null : state.loadDayError}
      />
      <Message
        failed="The dashboard could not be updated."
        text={state.loaded ? state.loadDashboardError : null}
      />
      <Message text={planned.state.notice} />
      <Message key={state.statusCount} text={state.statusMessage} />
    </>
  );
}
