import { useCallback, useEffect, useState } from "react";

export type NoticeAction = { label: string; onPress: () => void };
export type Notice = { text: string; action?: NoticeAction };
export type Notify = (text: string, action?: NoticeAction) => void;

const SHOW_FOR_MS = 5_000;

/** One short message at a time; a new one replaces the last. */
export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), SHOW_FOR_MS);
    return () => clearTimeout(id);
  }, [notice]);

  const notify = useCallback<Notify>((text, action) => setNotice({ text, action }), []);
  const dismiss = useCallback(() => setNotice(null), []);
  return { notice, notify, dismiss };
}
