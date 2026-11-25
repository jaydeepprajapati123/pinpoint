"use client";

import { CloudOff, MapPinPlus, MapPinned, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { GuestOwnerBanner } from "@/components/account/guest-nudges";
import { useAuth } from "@/components/auth/auth-provider";
import { DirectionsPanel } from "@/components/directions/directions-panel";
import { RoomMap, type MapFocus, type MapPerson, type MapPin } from "@/components/map/room-map-loader";
import { roomPath } from "@/lib/room-code";
import { PinDialog, type PinDialogTarget } from "@/components/pins/pin-dialog";
import { PinList } from "@/components/pins/pin-list";
import { Button } from "@/components/ui/button";
import { useDirections } from "@/hooks/use-directions";
import { useLocationSharing } from "@/hooks/use-location-sharing";
import { useNow } from "@/hooks/use-now";
import { useRoomChannel } from "@/hooks/use-room-channel";
import { friendlyError } from "@/lib/errors";
import { geolocationErrorMessage } from "@/lib/geo/geolocation";
import { setSharing, type MemberLocation } from "@/lib/locations";
import { createPin, deletePin, updatePin, type Pin } from "@/lib/pins";
import type { MemberWithProfile } from "@/lib/rooms";
import type { Room } from "@/lib/supabase/database.types";
import { ConfirmDialog } from "./confirm-dialog";
import { MemberList } from "./member-list";
import { RoomHeader } from "./room-header";
import { ShareToggle } from "./share-toggle";

const FALLBACK_COLOR = "#64748b";

/** The room once joined: live map, sharing toggle and member list. */
export function LiveRoom({
  room,
  members,
  currentUserId,
  refresh,
}: {
  room: Room;
  members: MemberWithProfile[];
  currentUserId: string;
  refresh: () => Promise<void>;
}) {
  const isOwner = room.owner_id === currentUserId;
  const auth = useAuth();
  const isGuest = auth.status === "ready" && auth.account?.isGuest === true;
  const sharing = members.find((m) => m.user_id === currentUserId)?.is_sharing ?? false;
  const live = useRoomChannel(room.id, currentUserId);
  const now = useNow(1000);
  const [focus, setFocus] = useState<MapFocus>(null);
  const [placing, setPlacing] = useState(false);
  const [pinDialog, setPinDialog] = useState<PinDialogTarget | null>(null);
  const [deleting, setDeleting] = useState<Pin | null>(null);

  const { fix, error: locationError } = useLocationSharing({
    roomId: room.id,
    enabled: sharing,
    onPermissionDenied: () => {
      toast.error(geolocationErrorMessage({ code: 1 }));
      setSharing(room.id, currentUserId, false)
        .then(refresh)
        .catch((err) => toast.error(friendlyError(err)));
    },
  });

  // Your own marker follows the device directly instead of waiting for the round trip.
  const locations = useMemo<Record<string, MemberLocation>>(() => {
    if (!fix) return live.locations;
    const stored = live.locations[currentUserId];
    const mine: MemberLocation = {
      userId: currentUserId,
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      heading: fix.heading,
      speed: fix.speed,
      updatedAt: Math.max(fix.at, stored?.updatedAt ?? 0),
    };
    return { ...live.locations, [currentUserId]: mine };
  }, [live.locations, fix, currentUserId]);

  const people = useMemo<MapPerson[]>(
    () =>
      members.flatMap((m) => {
        const location = m.is_sharing ? locations[m.user_id] : undefined;
        if (!location) return [];
        return [
          {
            userId: m.user_id,
            name: m.profile?.display_name ?? "Unknown",
            color: m.profile?.avatar_color ?? FALLBACK_COLOR,
            isMe: m.user_id === currentUserId,
            location,
          },
        ];
      }),
    [members, locations, currentUserId],
  );

  const authorName = useCallback(
    (userId: string) => members.find((m) => m.user_id === userId)?.profile?.display_name ?? "Unknown",
    [members],
  );

  const mapPins = useMemo<MapPin[]>(
    () =>
      live.pins.map((pin) => {
        const isMine = pin.owner_id === currentUserId;
        return {
          pin,
          authorName: authorName(pin.owner_id),
          isMine,
          canDelete: isMine || (isOwner && pin.visibility === "room"),
        };
      }),
    [live.pins, authorName, currentUserId, isOwner],
  );

  // Route from your live position when you're sharing; otherwise the hook asks for it once.
  const myPosition = sharing ? (locations[currentUserId] ?? null) : null;
  const directions = useDirections(myPosition);
  const directionsPinId = directions.state.status === "idle" ? null : directions.state.target.pinId;
  const closeDirections = directions.close;

  // The pin you're heading to was deleted, or made private by someone else.
  useEffect(() => {
    if (directionsPinId && !live.pins.some((p) => p.id === directionsPinId)) {
      closeDirections();
      toast("The pin you were getting directions to was removed.");
    }
  }, [directionsPinId, live.pins, closeDirections]);

  const pickLocation = (at: { lat: number; lng: number }) => {
    setPlacing(false);
    setPinDialog({ mode: "create", at });
  };

  return (
    <div className="flex h-dvh flex-col">
      <RoomHeader room={room} isOwner={isOwner} memberCount={members.length} />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section className="relative min-h-[50dvh] flex-1 overflow-hidden md:min-h-0" aria-label="Map">
          <RoomMap
            people={people}
            pins={mapPins}
            now={now}
            focus={focus}
            placing={placing}
            onPickLocation={pickLocation}
            onEditPin={(pin) => setPinDialog({ mode: "edit", pin })}
            onDeletePin={setDeleting}
            onDirections={(pin) =>
              directions.start({ pinId: pin.id, title: pin.title, lat: pin.lat, lng: pin.lng })
            }
            route={
              directions.state.status === "ready"
                ? { coordinates: directions.state.route.coordinates, nonce: directions.state.nonce }
                : null
            }
          />

          <div className="absolute bottom-8 left-2.5">
            {placing ? (
              <div className="flex items-center gap-2 rounded-lg border bg-background/95 py-1.5 pr-1.5 pl-3 text-sm shadow-md backdrop-blur">
                Tap the map where the pin goes
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setPlacing(false)}
                  aria-label="Cancel adding a pin"
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button variant="secondary" className="shadow-md" onClick={() => setPlacing(true)}>
                <MapPinPlus /> Add pin
              </Button>
            )}
          </div>

          <div className="pointer-events-none absolute top-2.5 left-2.5 flex max-w-[calc(100%-4rem)] flex-col gap-2">
            {live.loadError && <Overlay tone="warning">{live.loadError}</Overlay>}
            {live.status === "offline" && (
              <Overlay>
                <CloudOff className="size-3.5 shrink-0" aria-hidden />
                Reconnecting… positions may be out of date.
              </Overlay>
            )}
          </div>

          {people.length === 0 && live.pins.length === 0 && !live.loadError && !placing && (
            <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center px-4">
              <Overlay>
                <MapPinned className="size-4 shrink-0" aria-hidden />
                No one is sharing yet. Turn on &ldquo;Share my location&rdquo; to appear on the map.
              </Overlay>
            </div>
          )}
        </section>

        <aside className="flex max-h-[45dvh] flex-col gap-3 overflow-y-auto border-t p-3 md:max-h-none md:w-80 md:border-t-0 md:border-l">
          {isOwner && isGuest && <GuestOwnerBanner roomPath={roomPath(room.code)} />}
          {directions.state.status !== "idle" && (
            <DirectionsPanel
              state={directions.state}
              mode={directions.mode}
              now={now}
              onModeChange={directions.setMode}
              onRefresh={directions.refresh}
              onClose={directions.close}
            />
          )}
          <ShareToggle
            roomId={room.id}
            userId={currentUserId}
            sharing={sharing}
            locationError={locationError}
            onChanged={refresh}
          />
          <MemberList
            roomId={room.id}
            members={members}
            currentUserId={currentUserId}
            isOwner={isOwner}
            locations={locations}
            online={live.online}
            now={now}
            onFocus={(userId) => setFocus({ kind: "member", id: userId, nonce: Date.now() })}
          />
          <PinList
            pins={live.pins}
            currentUserId={currentUserId}
            authorName={authorName}
            onFocus={(pinId) => setFocus({ kind: "pin", id: pinId, nonce: Date.now() })}
          />
        </aside>

        {pinDialog && (
          <PinDialog
            key={pinDialog.mode === "edit" ? pinDialog.pin.id : `${pinDialog.at.lat},${pinDialog.at.lng}`}
            target={pinDialog}
            onClose={() => setPinDialog(null)}
            onSubmit={async (fields) => {
              const saved =
                pinDialog.mode === "create"
                  ? await createPin(room.id, pinDialog.at, fields)
                  : await updatePin(pinDialog.pin.id, fields);
              live.applyPin(saved);
              if (pinDialog.mode === "create") setFocus({ kind: "pin", id: saved.id, nonce: Date.now() });
            }}
          />
        )}

        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(open) => !open && setDeleting(null)}
          title={deleting?.owner_id === currentUserId ? "Delete this pin?" : "Remove this pin for everyone?"}
          description={
            deleting?.visibility === "room"
              ? `"${deleting.title}" disappears for everyone in the room. This can't be undone.`
              : `"${deleting?.title ?? ""}" will be deleted. This can't be undone.`
          }
          confirmLabel="Delete"
          destructive
          onConfirm={async () => {
            if (!deleting) return;
            await deletePin(deleting.id);
            live.forgetPin(deleting.id);
          }}
        />
      </div>
    </div>
  );
}

function Overlay({ children, tone }: { children: ReactNode; tone?: "warning" }) {
  return (
    <p
      className={
        tone === "warning"
          ? "pointer-events-auto flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-sm backdrop-blur"
          : "pointer-events-auto flex items-center gap-1.5 rounded-lg border bg-background/95 px-3 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur"
      }
    >
      {children}
    </p>
  );
}
