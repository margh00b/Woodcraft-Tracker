import { useEffect } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useRouter, useSegments, usePathname, useGlobalSearchParams } from "expo-router";
import { clearWebNavigationHistory, recordWebNavigationRoute } from "@/utils/showSuccessAndGoBack";

import { useSupabase } from "@/hooks/useSupabase";
import { useJob } from "@/context/JobContext";
import TopBar from "@/components/TopBar/TopBar";
import toCapitalize from "@/utils/capitalize";
import {
  useFonts,
  Quicksand_400Regular,
  Quicksand_500Medium,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
} from "@expo-google-fonts/quicksand";
export default function AppShell() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const globalParams = useGlobalSearchParams();
  const searchParamsKey = JSON.stringify(globalParams);
  const [fontsLoaded] = useFonts({
    Quicksand_400Regular,
    Quicksand_500Medium,
    Quicksand_600SemiBold,
    Quicksand_700Bold,
  });
  const { supabase, session, user, isAuthenticated, isLoading } = useSupabase();

  const { refreshAssignedJobs, isRestoringSelectedJob } = useJob();

  useEffect(() => {
    if (
      Platform.OS !== "web" ||
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    )
      return;
    void navigator.serviceWorker
      .register("/sw.js")
      .catch((error) =>
        console.warn("Insite PWA service worker registration failed:", error),
      );
  }, []);

  useEffect(() => {
    if (isLoading) return;

    const onSignInScreen = segments[0] === "signin";

    if (!isAuthenticated && !onSignInScreen) {
      router.replace("/signin");
    } else if (isAuthenticated && onSignInScreen) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, segments, router]);

  const username =
    typeof user?.user_metadata?.username === "string"
      ? user.user_metadata.username
      : (user?.email?.split("@")[0] ?? "");

  const role =
    typeof user?.app_metadata?.role === "string" ? user.app_metadata.role : "";

  const handleSignOut = async () => {
    clearWebNavigationHistory();
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Sign out failed:", error.message);
    }
  };

  if (isLoading || isRestoringSelectedJob || !fontsLoaded) {
    return (
      <View
        className="flex-1 justify-center items-center bg-[#F1F1F7]"
        style={{ paddingTop: insets.top }}
      >
        <ActivityIndicator size="large" color="#0f172a" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F1F1F7]" style={{ paddingTop: insets.top }}>
      {session && (
        <TopBar
          name={toCapitalize(username)}
          role={toCapitalize(role)}
          signout={handleSignOut}
          onRefresh={refreshAssignedJobs}
        />
      )}

      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: "#f8fafc" },
        }}
      />
    </View>
  );
}
