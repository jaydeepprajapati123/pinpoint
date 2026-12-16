import { isValidRoomCode } from "@pinpoint/core/room-code";
import { z } from "zod";

/** What the database puts in a notification (see push_message() in 20261215000000_sos_and_push.sql). */
const pushSchema = z.object({
  type: z.enum(["sos", "safe", "chat", "arrival"]),
  roomId: z.string().min(1),
  code: z.string().refine(isValidRoomCode),
});

export type Push = z.infer<typeof pushSchema>;

type NotificationLike = {
  request: { content: { data?: unknown }; trigger?: unknown };
};

const fromJson = (text: unknown): unknown => {
  try {
    return typeof text === "string" ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** Reads a notification of ours; null for anything else. */
export function readPush({ request }: NotificationLike): Push | null {
  const direct = pushSchema.safeParse(request.content.data);
  if (direct.success) return direct.data;
  // Android sometimes hands over a tapped notification in Firebase's own format.
  const { remoteMessage } = (request.trigger ?? {}) as { remoteMessage?: { data?: { body?: unknown } } };
  return pushSchema.safeParse(fromJson(remoteMessage?.data?.body)).data ?? null;
}

/** The screen a tapped notification opens. */
export const pushPath = ({ type, code }: Push) =>
  type === "chat" ? (`/r/${code}?open=chat` as const) : (`/r/${code}` as const);
