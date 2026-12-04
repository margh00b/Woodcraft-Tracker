import React from "react";
import { Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type ActionIconName = React.ComponentProps<typeof Ionicons>["name"];

interface ActionPillProps {
  title: string;
  description: string;
  icon: ActionIconName;
  badge?: string | number;
  onPress: () => void;
}

export default function ActionPill({
  title,
  description,
  icon,
  badge,
  onPress,
}: ActionPillProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.82}
      className="mb-3 flex-row items-center rounded-2xl border border-[#E9E6F3] bg-white p-4 shadow-sm"
      onPress={onPress}
    >
      <View className="mr-3.5 h-11 w-11 items-center justify-center rounded-xl bg-[#F1EEFF]">
        <Ionicons name={icon} size={21} color="#5141A5" />
      </View>

      <View className="flex-1">
        <Text className="mb-0.5 text-sm font-bold text-[#211A48]">
          {title}
        </Text>
        <Text className="text-xs font-medium text-[#85849A]">
          {description}
        </Text>
      </View>

      {badge !== undefined && (
        <View className="mr-2 rounded-full border border-[#E9E6F3] bg-[#F8F7FC] px-2.5 py-1">
          <Text className="text-xs font-bold text-[#5141A5]">{badge}</Text>
        </View>
      )}

      <Ionicons name="chevron-forward" size={18} color="#A6A3BB" />
    </TouchableOpacity>
  );
}
