
import { Text, TextInput, View } from "react-native";

type InstallationNotesProps = {
  value: string;
  onChange: (value: string) => void;
};

export function InstallationNotes({
  value,
  onChange,
}: InstallationNotesProps) {
  return (
    <View className="bg-white p-4 rounded-xl border border-[#E9E6F3] mb-5 shadow-sm">
      <Text className="text-md font-semibold text-[#85849A] uppercase mb-2">
        Installation Notes
      </Text>

      <TextInput
        className="bg-[#F8F7FC] border border-[#E9E6F3] rounded-lg p-3 text-[#211A48] text-sm h-24"
        placeholder="Document any modifications, missing materials, or site notes..."
        placeholderTextColor="#A6A3BB"
        multiline
        textAlignVertical="top"
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
}
