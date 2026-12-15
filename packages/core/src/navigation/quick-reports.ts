/** One-tap updates for the room's chat while you drive. */
export const QUICK_REPORTS = [
  { id: "fuel", label: "Fuel stop", text: "Stopping for fuel" },
  { id: "late", label: "Running late", text: "Running late, go ahead without me" },
  { id: "close", label: "Almost there", text: "Almost there" },
] as const;

export type QuickReportId = (typeof QUICK_REPORTS)[number]["id"];
