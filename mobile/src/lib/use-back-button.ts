import { useEffect, useEffectEvent } from "react";
import { BackHandler } from "react-native";

/** What Android's back button does here, instead of leaving the screen; null leaves it alone. */
export function useBackButton(onBack: (() => void) | null) {
  const back = useEffectEvent(() => onBack?.());
  const active = onBack !== null;
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, [active]);
}
