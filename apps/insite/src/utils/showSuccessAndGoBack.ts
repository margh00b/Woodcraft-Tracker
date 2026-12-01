import { Alert, Platform } from "react-native";

/** Confirms a successful save, then returns to the previous screen on every platform. */
export function showSuccessAndGoBack(router: { back: () => void }, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(message);
    router.back();
    return;
  }
  Alert.alert("Success", message, [{ text: "OK", onPress: () => router.back() }]);
}
