import { Alert, Platform } from "react-native";

const WEB_HISTORY_KEY = "insite:pwa:navigation-history";
const MAX_HISTORY_LENGTH = 30;
const PENDING_BACK_ROUTE_KEY = "insite:pwa:pending-back-route";

type SafeRouter = {
  back: () => void;
  canGoBack: () => boolean;
  replace: (href: any) => void;
};

function readWebNavigationHistory(): string[] {
  if (Platform.OS !== "web" || typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(WEB_HISTORY_KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((route): route is string =>
          typeof route === "string" && route.startsWith("/") && !route.startsWith("//"),
        )
      : [];
  } catch {
    return [];
  }
}

/** Persist route transitions because a PWA refresh recreates the router without its prior in-memory stack. */
export function recordWebNavigationRoute(route: string) {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  if (!route.startsWith("/") || route.startsWith("//") || route.startsWith("/signin")) return;

  const pendingBackRoute = window.sessionStorage.getItem(PENDING_BACK_ROUTE_KEY);
  if (pendingBackRoute === route) {
    window.sessionStorage.removeItem(PENDING_BACK_ROUTE_KEY);
    return;
  }

  const history = readWebNavigationHistory();
  if (history[history.length - 1] === route) return;

  history.push(route);
  window.localStorage.setItem(
    WEB_HISTORY_KEY,
    JSON.stringify(history.slice(-MAX_HISTORY_LENGTH)),
  );
}

/** Clears saved web routes when the signed-in user leaves the app. */
export function clearWebNavigationHistory() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  window.localStorage.removeItem(WEB_HISTORY_KEY);
  window.sessionStorage.removeItem(PENDING_BACK_ROUTE_KEY);
}

/** Uses the persisted PWA route history on web and the native stack on Android/iOS. */
export function goBackOrDashboard(router: SafeRouter, returnTo?: string) {
  const safeReturnTo = returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.startsWith("/signin") ? returnTo : undefined;

  if (safeReturnTo) {
    if (Platform.OS === "web") {
      const history = readWebNavigationHistory();
      const targetIndex = history.lastIndexOf(safeReturnTo);
      const nextHistory = targetIndex >= 0 ? history.slice(0, targetIndex + 1) : [...history, safeReturnTo];
      window.localStorage.setItem(WEB_HISTORY_KEY, JSON.stringify(nextHistory.slice(-MAX_HISTORY_LENGTH)));
      window.sessionStorage.setItem(PENDING_BACK_ROUTE_KEY, safeReturnTo);
    }
    router.replace(safeReturnTo);
    return;
  }

  if (Platform.OS === "web") {
    const history = readWebNavigationHistory();
    if (history.length > 1) {
      history.pop();
      const previousRoute = history[history.length - 1];
      window.localStorage.setItem(WEB_HISTORY_KEY, JSON.stringify(history));
      window.sessionStorage.setItem(PENDING_BACK_ROUTE_KEY, previousRoute);
      router.replace(previousRoute);
    } else {
      window.localStorage.removeItem(WEB_HISTORY_KEY);
      router.replace("/");
    }
    return;
  }

  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/");
  }
}

/** Confirms a successful save, then safely returns to the previous screen. */
export function showSuccessAndGoBack(router: SafeRouter, message: string, returnTo?: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(message);
    goBackOrDashboard(router, returnTo);
    return;
  }
  Alert.alert("Success", message, [
    { text: "OK", onPress: () => goBackOrDashboard(router, returnTo) },
  ]);
}
