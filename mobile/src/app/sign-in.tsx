import { useAuth } from "@pinpoint/core/auth";
import { fetchMyRooms } from "@pinpoint/core/rooms";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { LoginPanel } from "@/components/login-panel";
import { Card, Loading, Notice, Page, TextButton } from "@/components/ui";

/** Reached from a guest's account screen, to switch to a saved account. */
export default function SignInScreen() {
  const auth = useAuth();
  const router = useRouter();
  const [guestRooms, setGuestRooms] = useState(0);
  const guestId = auth.status === "ready" && auth.account?.isGuest ? auth.userId : null;

  // Signing in replaces the guest session, so tell guests what they'd leave behind.
  useEffect(() => {
    if (!guestId) return;
    let cancelled = false;
    fetchMyRooms(guestId)
      .then((rooms) => !cancelled && setGuestRooms(rooms.length))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [guestId]);

  if (auth.status === "loading") return <Loading />;

  return (
    <Page back>
      <Card title="Sign in to Pinpoint">
        {guestId && (
          <>
            <Notice>
              You&apos;re using a guest account
              {guestRooms > 0 ? ` with ${guestRooms} room${guestRooms === 1 ? "" : "s"}` : ""}. Signing in switches to
              your saved account and stops location sharing. The guest account
              {guestRooms > 0 ? "'s rooms won't move over." : " will be left behind."}
            </Notice>
            <TextButton onPress={() => router.dismissTo("/account")}>Save this guest account instead</TextButton>
          </>
        )}
        <LoginPanel allowGuest={!guestId} onDone={() => router.dismissTo("/")} />
      </Card>
    </Page>
  );
}
