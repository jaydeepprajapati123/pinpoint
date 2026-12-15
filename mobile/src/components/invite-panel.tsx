import type { Room } from "@pinpoint/core/database.types";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { useMemo } from "react";
import { Share, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { qrPath } from "@/lib/qr";
import { getSiteUrl } from "@/lib/site";
import { Panel } from "./panel";
import { Button, Hint, Notice } from "./ui";

/** Empty modules around the code, which scanners need. */
const QUIET = 4;

export function InvitePanel({ room, onClose }: { room: Room; onClose: () => void }) {
  const link = new URL(roomPath(room.code), getSiteUrl()).toString();
  const qr = useMemo(() => qrPath(link), [link]);
  const box = qr.size + QUIET * 2;

  const share = () =>
    // Rejects only when the phone can't open its share sheet; the code is on screen either way.
    Share.share({ message: `Join "${room.name}" on Pinpoint with code ${formatRoomCode(room.code)}: ${link}` }).catch(
      () => {},
    );

  return (
    <Panel title="Invite people" onClose={onClose}>
      <Hint>Anyone with this code or link can join {room.name}.</Hint>
      {room.is_locked && (
        <Notice>This room is locked, so no one new can join until the owner unlocks it.</Notice>
      )}
      <View className="items-center rounded-2xl bg-muted py-4">
        <Text
          selectable
          adjustsFontSizeToFit
          numberOfLines={1}
          accessibilityLabel={`Room code ${room.code.split("").join(" ")}`}
          className="px-4 text-3xl font-bold tracking-widest text-foreground"
        >
          {formatRoomCode(room.code)}
        </Text>
      </View>
      <View className="items-center gap-2">
        {/* Always black on white: scanners struggle with anything else. */}
        <View accessible accessibilityLabel="QR code for the room link" className="rounded-2xl bg-white">
          <Svg width={220} height={220} viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}>
            <Path d={qr.path} fill="black" />
          </Svg>
        </View>
        <Hint>Scan with a phone camera to join</Hint>
      </View>
      <Button onPress={() => void share()}>Share link</Button>
    </Panel>
  );
}
