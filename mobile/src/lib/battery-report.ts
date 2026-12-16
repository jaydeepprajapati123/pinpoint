import { isNotSetUp } from "@pinpoint/core/errors";
import type { BatteryInfo } from "@pinpoint/core/presence";

/**
 * Stores the battery level with this phone's position in each room, when it has changed. A locked phone
 * can't publish it in Realtime presence.
 */
export function createBatteryReport(send: (roomId: string, battery: BatteryInfo) => Promise<boolean>) {
  const sent = new Map<string, string>();
  let available = true;

  return {
    async report(roomIds: string[], battery: BatteryInfo) {
      const value = `${battery.level} ${battery.charging}`;
      await Promise.all(
        roomIds.map(async (roomId) => {
          if (!available || sent.get(roomId) === value) return;
          try {
            if (await send(roomId, battery)) sent.set(roomId, value);
          } catch (err) {
            // Anything else is tried again with the next position.
            if (isNotSetUp(err)) available = false;
          }
        }),
      );
    },
    /** Sharing was started again, which begins with an empty position. */
    forget(roomId: string) {
      sent.delete(roomId);
    },
  };
}
