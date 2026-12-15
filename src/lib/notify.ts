import { toast } from "sonner";
import type { Notify } from "@pinpoint/core/notify";

/** Messages from the shared code, shown as toasts. */
export const notify: Notify = (message, tone = "info", description) => {
  const show = tone === "info" ? toast : toast[tone];
  show(message, { description });
};
