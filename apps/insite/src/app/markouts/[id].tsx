import React from "react";
import { useLocalSearchParams } from "expo-router";
import { EditMarkout } from "@/components/Markouts";
import { View, Text } from "react-native";

export default function MarkoutEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  if (!id) {
    return (
      <View className="flex-1 bg-[#F8F7FC] items-center justify-center p-6">
        <Text className="text-[#49475F] font-semibold text-center">
          Markout ID not found.
        </Text>
      </View>
    );
  }

  return <EditMarkout reportId={id} />;
}
