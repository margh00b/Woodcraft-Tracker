import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface TopBarProps {
  name: string;
  role: string;
  initials?: string;
  status?: string;
  signout: () => void;
  onRefresh: () => Promise<void> | void;
}

export default function TopBar({
  name,
  role,
  initials,
  status = "Online",
  signout,
  onRefresh,
}: TopBarProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const avatarText =
    initials ||
    name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .substring(0, 2)
      .toUpperCase() ||
    "??";

  const handleRefresh = async () => {
    if (isRefreshing) return;

    try {
      setIsRefreshing(true);
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const isOnline = status.toLowerCase() === "online";

  return (
    <View className="flex-row items-center justify-between border-b border-[#E9E6F3] bg-white px-5 py-3 shadow-sm">
      <View className="flex-row items-center gap-3">
        <View className="relative">
          <View className="h-10 w-10 items-center justify-center rounded-2xl bg-[#5141A5]">
            <Text className="text-xs font-bold text-white">{avatarText}</Text>
          </View>
          <View
            className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
              isOnline ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
        </View>

        <View>
          <Text className="text-sm font-bold text-[#211A48]">{name}</Text>
          <Text className="mt-0.5 text-xs font-medium text-[#85849A]">
            {role}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center gap-2">
        <View
          className={`flex-row items-center gap-1.5 rounded-full border px-2.5 py-1.5 ${
            isOnline
              ? "border-emerald-100 bg-emerald-50"
              : "border-amber-100 bg-amber-50"
          }`}
        >
          <View
            className={`h-1.5 w-1.5 rounded-full ${
              isOnline ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          <Text
            className={`text-[10px] font-bold ${
              isOnline ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            {status}
          </Text>
        </View>

        {role.toLowerCase() === "installer" && (
          <Pressable
            onPress={handleRefresh}
            disabled={isRefreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh assigned jobs"
            className="h-9 w-9 items-center justify-center rounded-xl border border-[#E9E6F3] bg-[#F8F7FC] active:bg-[#F1EEFF]"
            style={{ opacity: isRefreshing ? 0.65 : 1 }}
          >
            {isRefreshing ? (
              <ActivityIndicator size="small" color="#5141A5" />
            ) : (
              <Ionicons name="refresh" size={18} color="#5141A5" />
            )}
          </Pressable>
        )}

        <Pressable
          className="flex-row items-center gap-1.5 rounded-xl border border-[#E9E6F3] bg-[#F8F7FC] px-3 py-2 active:bg-[#F1EEFF]"
          onPress={signout}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          <Ionicons name="log-out-outline" size={15} color="#5141A5" />
          <Text className="text-xs font-bold text-[#5141A5]">Sign Out</Text>
        </Pressable>
      </View>
    </View>
  );
}
