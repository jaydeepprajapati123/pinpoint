import { approximateFix } from "@pinpoint/core/geo/approximate";
import { shouldSend, type Fix } from "@pinpoint/core/geo/throttle";

/** A room this device is sending its position to. */
export type Share = {
  roomId: string;
  /** Send a ~500 m grid position instead of the real one. */
  approximate: boolean;
  /** Stop sharing at this time (ms since epoch), or null to share until turned off. */
  until: number | null;
};

type Deps = {
  loadShares: () => Share[];
  saveShares: (shares: Share[]) => void;
  send: (roomId: string, fix: Fix) => Promise<unknown>;
  /** Turns sharing off on the server, which also deletes the stored position. */
  stopOnServer: (roomId: string) => Promise<void>;
  onSent: () => void;
  onFailed: (message: string) => void;
  now: () => number;
};

const messageOf = (err: unknown) =>
  typeof err === "object" && err && "message" in err ? String(err.message) : String(err);

/**
 * Decides what to do with each GPS fix: which rooms get it, how precise, and when sharing ends. Knows
 * nothing about React or the phone, because it also runs with no screen open.
 */
export function createShareEngine(deps: Deps) {
  const lastSent = new Map<string, Fix>();
  const busy = new Set<string>();

  // Re-read before writing: the person may have changed sharing while a request was running.
  const drop = (share: Share) => {
    lastSent.delete(share.roomId);
    deps.saveShares(deps.loadShares().filter((s) => s.roomId !== share.roomId || s.until !== share.until));
  };

  const handleShare = async (share: Share, exact: Fix) => {
    if (busy.has(share.roomId)) return;
    busy.add(share.roomId);
    try {
      if (share.until !== null && deps.now() >= share.until) {
        // Keep the share until the server confirms, so a failed request is retried on the next fix.
        await deps.stopOnServer(share.roomId);
        drop(share);
        return;
      }
      const fix = share.approximate ? approximateFix(exact) : exact;
      if (!shouldSend(lastSent.get(share.roomId) ?? null, fix)) return;
      await deps.send(share.roomId, fix);
      lastSent.set(share.roomId, fix);
      deps.onSent();
    } catch (err) {
      const message = messageOf(err);
      deps.onFailed(message);
      // Turned off elsewhere or removed from the room: nothing left to send.
      if (message.includes("not_sharing")) drop(share);
    } finally {
      busy.delete(share.roomId);
    }
  };

  return {
    /** Handles a batch of fixes (phones may deliver several at once); only the newest matters. */
    async handle(fixes: Fix[]): Promise<void> {
      if (fixes.length === 0) return;
      const newest = fixes.reduce((a, b) => (b.at > a.at ? b : a));
      await Promise.all(deps.loadShares().map((share) => handleShare(share, newest)));
    },
    /** Makes the next fix go out straight away, e.g. after switching to an approximate position. */
    forget(roomId: string) {
      lastSent.delete(roomId);
    },
  };
}
