import type { ConvoyInvite } from "@pinpoint/core/use-trip";
import X from "lucide-react-native/icons/x";
import { Switch, Text, View } from "react-native";
import { IconButton } from "./icon";
import { TextButton } from "./ui";

/** Offer to lead the room to this pin as a convoy. */
export function ConvoyLead({
  blocked,
  leading,
  onChange,
}: {
  /** Why you can't, or null if you can. */
  blocked: string | null;
  leading: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View className={`flex-row items-center gap-3 rounded-2xl px-4 py-3 ${leading ? "bg-accent" : "bg-muted"}`}>
      <View className="flex-1">
        <Text className={`text-base font-semibold ${leading ? "text-accent-foreground" : "text-foreground"}`}>
          Lead a convoy
        </Text>
        <Text className={`text-sm ${leading ? "text-accent-foreground" : "text-muted-foreground"}`}>
          {blocked ??
            (leading
              ? "Once you start, the room can join and follow you here. You'll be told if someone falls 5+ min behind."
              : "Invite the room to follow you here, and get told if anyone falls behind.")}
        </Text>
      </View>
      <Switch
        accessibilityLabel="Lead a convoy"
        value={leading}
        disabled={blocked !== null && !leading}
        onValueChange={onChange}
      />
    </View>
  );
}

/** Invitations to others' convoys, over the map. */
export function ConvoyInvites({
  invites,
  onJoin,
  onDismiss,
}: {
  invites: ConvoyInvite[];
  onJoin: (userId: string) => void;
  onDismiss: (userId: string) => void;
}) {
  return invites.map((invite) => (
    <View
      key={invite.userId}
      accessibilityLiveRegion="polite"
      className="flex-row items-center gap-3 rounded-2xl bg-card pl-4 pr-1 shadow-md"
    >
      <Text className="flex-1 py-2 text-sm text-card-foreground">
        <Text className="font-bold">{invite.leaderName}</Text> is leading a convoy to{" "}
        <Text className="font-bold">{invite.pinTitle}</Text>
      </Text>
      <TextButton onPress={() => onJoin(invite.userId)}>Join</TextButton>
      <IconButton
        icon={X}
        label={`Dismiss ${invite.leaderName}'s convoy`}
        onPress={() => onDismiss(invite.userId)}
      />
    </View>
  ));
}
