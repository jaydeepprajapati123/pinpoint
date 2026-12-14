import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";

/** Runs `onReturn` each time the person comes back to the app from somewhere else. */
export function useAppReturn(onReturn: () => void) {
  const returned = useEffectEvent(onReturn);

  useEffect(() => {
    let wasAway = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") wasAway = true;
      else if (state === "active" && wasAway) {
        wasAway = false;
        returned();
      }
    });
    return () => sub.remove();
  }, []);
}
