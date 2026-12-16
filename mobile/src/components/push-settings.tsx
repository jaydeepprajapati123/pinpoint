import Storage from "expo-sqlite/kv-store";
import { useState } from "react";
import { Linking } from "react-native";
import { turnOnPush, usePushState } from "@/lib/push";
import { Button, Card, Hint, TextButton } from "./ui";

const DISMISSED_KEY = "pinpoint:push-offer-dismissed";
const WHAT = "SOS alerts, messages and arrivals";

/** Offers notifications once, where it's clear what they're for. Later they're in the room options. */
export function PushOffer() {
  const { status } = usePushState();
  const [dismissed, setDismissed] = useState(() => Storage.getItemSync(DISMISSED_KEY) === "1");
  if (dismissed || status !== "ask") return null;
  return (
    <Card title="Get alerts when your phone is locked">
      <Hint>Turn on notifications so {WHAT} reach you when Pinpoint is closed.</Hint>
      <Button onPress={() => void turnOnPush()}>Turn on notifications</Button>
      <TextButton
        onPress={() => {
          Storage.setItemSync(DISMISSED_KEY, "1");
          setDismissed(true);
        }}
      >
        Not now
      </TextButton>
    </Card>
  );
}

export function PushSettings() {
  const { status, problem } = usePushState();
  if (status === "unknown") return null;
  return (
    <Card title="Notifications">
      {status === "on" ? (
        <>
          <Hint>{WHAT} reach you when Pinpoint is closed or your phone is locked.</Hint>
          <Button variant="secondary" onPress={() => void Linking.openSettings()}>
            Choose what you get
          </Button>
        </>
      ) : status === "failed" ? (
        <>
          <Hint>
            {problem ?? "This phone couldn't be set up for notifications. Check your connection and try again."} Until
            then you only get alerts while Pinpoint is open.
          </Hint>
          <Button variant="secondary" onPress={() => void turnOnPush()}>
            Try again
          </Button>
        </>
      ) : (
        <>
          <Hint>They&apos;re off, so an SOS can&apos;t reach you while Pinpoint is closed or your phone is locked.</Hint>
          <Button onPress={() => void turnOnPush()}>
            {status === "blocked" ? "Open settings" : "Turn on notifications"}
          </Button>
        </>
      )}
    </Card>
  );
}
