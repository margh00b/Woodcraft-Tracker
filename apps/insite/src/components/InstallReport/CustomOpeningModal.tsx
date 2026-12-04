import { useEffect, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";

type CustomOpeningModalProps = {
  visible: boolean;
  onClose: () => void;
  onAdd: (label: string) => void;
};

export function CustomOpeningModal({
  visible,
  onClose,
  onAdd,
}: CustomOpeningModalProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (!visible) setName("");
  }, [visible]);

  const handleAdd = () => {
    const label = name.trim();
    if (!label) return;

    onAdd(label);
    setName("");
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-black/50 justify-center px-6">
        <View className="bg-white p-5 rounded-2xl shadow-xl">
          <Text className="text-lg font-bold text-[#211A48] mb-2">
            New Opening / Area
          </Text>

          <Text className="text-sm text-[#85849A] mb-4">
            Enter the name of the new opening (e.g., "Prep Sink", "Wine
            Cooler").
          </Text>

          <TextInput
            className="bg-[#F8F7FC] border border-[#E9E6F3] rounded-lg p-3 text-[#211A48] text-sm mb-5"
            placeholder="Area Name"
            placeholderTextColor="#A6A3BB"
            value={name}
            onChangeText={setName}
          />

          <View className="flex-row justify-end gap-3">
            <Pressable onPress={onClose} className="px-4 py-2 rounded-lg">
              <Text className="text-[#85849A] font-bold">Cancel</Text>
            </Pressable>

            <Pressable
              onPress={handleAdd}
              disabled={!name.trim()}
              className={`px-4 py-2 rounded-lg ${
                name.trim() ? "bg-[#5141A5]" : "bg-[#A6A0D4]"
              }`}
            >
              <Text className="text-white font-bold">Add Area</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
