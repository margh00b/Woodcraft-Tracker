import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface OfflineStorageNoticeProps {
  message: string;
  onDismiss: () => void;
}

export default function OfflineStorageNotice({
  message,
  onDismiss,
}: OfflineStorageNoticeProps) {
  return (
    <View className="mx-4 mt-3 flex-row items-start rounded-2xl border border-amber-200 bg-[#FFFBF2] px-3.5 py-3">
      <View className="mr-3 mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-amber-100">
        <Ionicons name="shield-checkmark-outline" size={17} color="#A16207" />
      </View>
      <Text className="flex-1 text-xs leading-5 text-[#76551A]">{message}</Text>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss storage notice"
        className="ml-2 p-1"
      >
        <Ionicons name="close" size={17} color="#A16207" />
      </Pressable>
    </View>
  );
}
