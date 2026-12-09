import { Alert, Platform } from "react-native";

type SafeRouter = {
  back: () => void;
  canGoBack: () => boolean;
  replace: (href: "/") => void;
};

/**
 * A refreshed PWA route may not have a previous Expo Router screen.
 * In that case, return to the dashboard instead of dispatching an unhandled GO_BACK.
 */
export function goBackOrDashboard(router: SafeRouter) {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/");
  }
}

/** Confirms a successful save, then safely returns to the previous screen. */
export function showSuccessAndGoBack(router: SafeRouter, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(message);
    goBackOrDashboard(router);
    return;
  }
  Alert.alert("Success", message, [
    { text: "OK", onPress: () => goBackOrDashboard(router) },
  ]);
}
