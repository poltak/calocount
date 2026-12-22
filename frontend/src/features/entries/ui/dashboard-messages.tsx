import { useEffect } from "react";
import { Toaster, toast } from "../../core/ui/shadcn/toast.js";
import { useDashboard } from "./dashboard-context.js";

/** A toast that goes when `text` changes. An error stays until then, or until the owner closes it. */
function Message({
  text,
  error = false,
}: {
  text: string | null;
  error?: boolean;
}) {
  useEffect(() => {
    if (text === null) {
      return;
    }
    const id = toast.add(
      error ? { title: text, type: "error", timeout: 0 } : { title: text },
    );
    return () => toast.close(id);
  }, [text, error]);
  return null;
}

/**
 * The results of the changes and the reads. They are toasts, because a line in
 * the page is out of view after a scroll, and it moves the buttons below it.
 * Each source has its own toast, so an old error does not hide a new result.
 */
export function DashboardMessages() {
  const { dashboard, form, actions, planned, cheat } = useDashboard();
  const { state } = dashboard;
  return (
    <>
      <Toaster />
      <Message error text={form.state.addEntryError} />
      <Message error text={form.state.saveEntryError} />
      <Message error text={actions.state.actError} />
      <Message error text={planned.state.actError} />
      <Message error text={cheat.state.removeError} />
      <Message error text={state.loadDayError} />
      <Message error text={state.loaded ? state.loadDashboardError : null} />
      <Message text={planned.state.notice} />
      <Message key={state.statusCount} text={state.statusMessage} />
    </>
  );
}
