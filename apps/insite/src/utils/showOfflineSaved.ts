import { Alert, Platform } from "react-native";
export function showOfflineSaved(title: string, message: string, onConfirm: () => void): void {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    onConfirm();
    return;
  }
  Alert.alert(title, message, [{ text: "OK", onPress: onConfirm }]);
}
