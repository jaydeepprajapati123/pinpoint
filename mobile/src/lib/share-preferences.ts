import Storage from "expo-sqlite/kv-store";

/** Whether to share only a ~500 m area, remembered per room on this phone. */

const approximateKey = (roomId: string) => `pinpoint:approximate:${roomId}`;

export const loadApproximate = (roomId: string): boolean => Storage.getItemSync(approximateKey(roomId)) === "1";

export function saveApproximate(roomId: string, on: boolean) {
  if (on) Storage.setItemSync(approximateKey(roomId), "1");
  else Storage.removeItemSync(approximateKey(roomId));
}
