import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface NetworkStatusBannerProps {
  isOnline: boolean;
}

export default function NetworkStatusBanner({
  isOnline,
}: NetworkStatusBannerProps) {
  if (isOnline) return null;

  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5"
    >
      <Ionicons name="cloud-offline-outline" size={16} color="#B45309" />
      <View className="flex-1">
        <Text className="text-xs font-bold text-amber-800">
          You’re offline
        </Text>
        <Text className="mt-0.5 text-[11px] text-amber-700">
          Your saved work stays on this device. Submissions will sync when you reconnect.
        </Text>
      </View>
    </View>
  );
}
