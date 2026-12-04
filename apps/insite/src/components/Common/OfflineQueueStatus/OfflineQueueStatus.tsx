import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useOfflineQueueStatus } from "@/hooks/useOfflineQueueStatus";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

export default function OfflineQueueStatus() {
  const { pendingCount, failedCount, firstError, isSyncing, syncNow } =
    useOfflineQueueStatus();
  const { isOnline } = useNetworkStatus();

  if (pendingCount === 0 && !isSyncing) return null;

  return (
    <View className="mx-4 mt-3 flex-row items-center rounded-2xl border border-[#E4DFFF] bg-white px-3.5 py-3 shadow-sm">
      <View className="mr-3 h-9 w-9 items-center justify-center rounded-xl bg-[#F1EEFF]">
        {isSyncing ? (
          <ActivityIndicator size="small" color="#5141A5" />
        ) : (
          <Ionicons name="cloud-upload-outline" size={18} color="#5141A5" />
        )}
      </View>

      <View className="flex-1">
        <Text className="text-xs font-bold text-[#211A48]">
          {isSyncing
            ? "Syncing saved work..."
            : failedCount > 0
              ? `${failedCount} submission${failedCount === 1 ? "" : "s"} need attention`
              : `${pendingCount} submission${pendingCount === 1 ? "" : "s"} waiting to sync`}
        </Text>
        <Text className="mt-0.5 text-[11px] text-[#85849A]">
          {isOnline
            ? "Your saved reports will be sent securely."
            : "Your reports and photos are saved on this device."}
        </Text>
        {failedCount > 0 && firstError && (
          <Text className="mt-1 text-[10px] leading-4 text-rose-600" numberOfLines={2}>
            {firstError}
          </Text>
        )}
      </View>

      {isOnline && !isSyncing && (
        <Pressable
          onPress={() => void syncNow()}
          className="ml-2 rounded-xl bg-[#5141A5] px-3 py-2 active:bg-[#403285]"
          accessibilityRole="button"
          accessibilityLabel="Sync saved submissions now"
        >
          <Text className="text-[11px] font-bold text-white">Sync now</Text>
        </Pressable>
      )}
    </View>
  );
}
