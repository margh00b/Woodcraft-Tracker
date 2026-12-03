import React from "react";
import { View, Text, TextInput } from "react-native";

interface FlhaNotesFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
}

export default function FlhaNotesField({
  value,
  onChangeText,
  onFocus,
}: FlhaNotesFieldProps) {
  return (
    <View
      className="bg-white p-4 rounded-2xl border border-[#E9E8F1] mb-5"
      style={{ shadowColor: "#29234D", shadowOpacity: 0.045, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 }}
    >
      <Text className="text-base font-bold text-[#302D4B] mb-1">Site notes</Text>
      <Text className="text-xs text-[#85849A] mb-3">
        Record additional hazards, controls or site-specific details.
      </Text>
      <TextInput
        className="bg-[#F8F7FC] border border-[#E9E8F1] rounded-xl p-3 text-[#17152D] text-sm min-h-28"
        placeholder="Enter notes for this assessment..."
        placeholderTextColor="#9896AA"
        multiline
        textAlignVertical="top"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
      />
    </View>
  );
}
