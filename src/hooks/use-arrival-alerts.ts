"use client";

import { toast } from "sonner";
import { useArrivalAlerts as useSharedArrivalAlerts } from "@pinpoint/core/use-arrival-alerts";

const onAlert = (message: string, kind: "arrived" | "left") => {
  if (kind === "arrived") toast.success(message);
  else toast(message);
};

/** Shows a toast when another member arrives at or leaves a pin you can see. */
export function useArrivalAlerts(props: Omit<Parameters<typeof useSharedArrivalAlerts>[0], "onAlert">) {
  useSharedArrivalAlerts({ ...props, onAlert });
}
