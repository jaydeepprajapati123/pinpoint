export type Tone = "info" | "success" | "warning" | "error";

/** Shows the person a short message, with an optional second line. Each app has its own way of doing that. */
export type Notify = (message: string, tone?: Tone, detail?: string) => void;
