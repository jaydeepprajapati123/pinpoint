import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { useAppReturn } from "./use-app-return";

export type LocationProblem = "blocked" | "off" | "rough";

async function findProblem(): Promise<LocationProblem | null> {
  if (!(await Location.hasServicesEnabledAsync())) return "off";
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) return "blocked";
  return permission.android?.accuracy === "coarse" ? "rough" : null;
}

/** What stops this phone from sharing properly. Checked again after a trip to the phone's settings. */
export function useLocationProblem(sharing: boolean): LocationProblem | null {
  const [problem, setProblem] = useState<LocationProblem | null>(null);
  const check = useCallback(() => {
    findProblem().then(setProblem, () => {});
  }, []);

  useEffect(() => {
    if (sharing) check();
  }, [sharing, check]);
  useAppReturn(check);

  return sharing ? problem : null;
}
