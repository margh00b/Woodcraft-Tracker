import React from "react";
import { View, Text, Pressable } from "react-native";

interface FlhaAcknowledgementProps {
  checked: boolean;
  onToggle: () => void;
}

export default function FlhaAcknowledgement({
  checked,
  onToggle,
}: FlhaAcknowledgementProps) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      className="flex-row items-center bg-white p-4 rounded-2xl border border-[#E9E8F1] mb-6"
      style={{ shadowColor: "#29234D", shadowOpacity: 0.045, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 }}
    >
      <View
        style={{
          width: 23,
          height: 23,
          borderRadius: 7,
          borderWidth: 1.5,
          borderColor: checked ? "#5141A5" : "#C8C6D6",
          backgroundColor: checked ? "#5141A5" : "#F7F6FB",
          alignItems: "center",
          justifyContent: "center",
          marginRight: 12,
        }}
      >
        {checked && <Text className="text-white font-bold">✓</Text>}
      </View>
      <Text className="flex-1 text-sm leading-5 text-[#5141A5] font-medium">
        I participated in this assessment, understand the hazards and controls,
        confirm controls are in place, and will stop and reassess if conditions
        change.
      </Text>
    </Pressable>
  );
}
