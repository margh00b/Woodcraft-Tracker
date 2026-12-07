import { useEffect } from "react";
import { ActivityIndicator, DeviceEventEmitter, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useRouter, useSegments } from "expo-router";

import { useSupabase } from "@/hooks/useSupabase";
import { useJob } from "@/context/JobContext";
import TopBar from "@/components/TopBar/TopBar";
import NetworkStatusBanner from "@/components/Common/NetworkStatusBanner/NetworkStatusBanner";
import OfflineQueueStatus from "@/components/Common/OfflineQueueStatus/OfflineQueueStatus";
import OfflineStorageNotice from "@/components/Common/OfflineStorageNotice/OfflineStorageNotice";
import { useOfflineStorageStatus } from "@/hooks/useOfflineStorageStatus";
import { JOB_DETAILS_SELECT } from "@/constants/queries";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { syncOfflineSubmissions } from "@/offline/syncManager";
import { createOfflineSyncHandlers } from "@/offline/handlers";
import { cleanupOrphanedOfflinePhotos } from "@/offline/photos";
import { recoverOrphanedUploads } from "@/utils/submissionRecovery";
import toCapitalize from "@/utils/capitalize";
import {
  useFonts,
  Quicksand_400Regular,
  Quicksand_500Medium,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
} from "@expo-google-fonts/quicksand";

const offlineSyncHandlers = createOfflineSyncHandlers();

export default function AppShell() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const segments = useSegments();
  const [fontsLoaded] = useFonts({
    Quicksand_400Regular,
    Quicksand_500Medium,
    Quicksand_600SemiBold,
    Quicksand_700Bold,
  });
  const { supabase, session, user, isAuthenticated, isLoading } = useSupabase();
  const {
    selectedJob,
    setSelectedJob,
    setActiveJobVariants,
    refreshAssignedJobs,
    isRestoringSelectedJob,
  } = useJob();
  const { isOnline } = useNetworkStatus();
  const { warning: storageWarning, dismissWarning } = useOfflineStorageStatus();

  useEffect(() => {
    if (!user?.id) return;

    void cleanupOrphanedOfflinePhotos(user.id).catch((error) =>
      console.warn("Unable to clean up old offline photos:", error),
    );
    if (Platform.OS === "web") {
      void recoverOrphanedUploads(supabase).catch((error) =>
        console.warn("Unable to recover old photo uploads:", error),
      );
    }

  }, [user?.id, supabase]);

  useEffect(() => {
    if (!session || !user?.id || !isOnline) return;

    const syncPendingWork = () => {
      void syncOfflineSubmissions(user.id, supabase, offlineSyncHandlers)
        .then(async (result) => {
          // Replace a temporary offline job ID after its queued report syncs.
          if (result.synced < 1 || !selectedJob) return;

          let refreshedJob: typeof selectedJob = null;
          if (selectedJob.id > 0) {
            const { data, error } = await supabase
              .from("jobs")
              .select(JOB_DETAILS_SELECT)
              .eq("id", selectedJob.id)
              .maybeSingle();
            if (error) throw error;
            refreshedJob = data as typeof selectedJob;
          } else {
            const { data, error } = await supabase
              .from("jobs")
              .select(JOB_DETAILS_SELECT)
              .eq("job_number", selectedJob.job_number)
              .maybeSingle();
            if (error) throw error;
            refreshedJob = data as typeof selectedJob;
          }
          if (!refreshedJob) return;

          const job = refreshedJob;
          setSelectedJob(job);
          const baseNumber = job.job_number.split("-")[0];
          const { data: variants, error: variantsError } = await supabase
            .from("jobs")
            .select(JOB_DETAILS_SELECT)
            .or("job_number.eq." + baseNumber + ",job_number.like." + baseNumber + "-%")
            .order("job_number", { ascending: true });
          if (variantsError) throw variantsError;

          const byId = new Map<number, typeof job>();
          for (const variant of (variants ?? []) as typeof job[]) byId.set(variant.id, variant);
          byId.set(job.id, job);
          setActiveJobVariants(Array.from(byId.values()));
          if (Platform.OS === "web" && typeof window !== "undefined") {
            window.dispatchEvent(new Event("insite:offline-sync-complete"));
          } else {
            DeviceEventEmitter.emit("insite:offline-sync-complete");
          }
        })
        .catch((error) =>
          console.warn("Insite offline synchronization could not start:", error),
        );
    };

    syncPendingWork();

    if (Platform.OS !== "web" || typeof window === "undefined") return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") syncPendingWork();
    };

    window.addEventListener("focus", syncPendingWork);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", syncPendingWork);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session, user?.id, supabase, isOnline, selectedJob, setSelectedJob, setActiveJobVariants]);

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
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Sign out failed:", error.message);
    }
  };

  if (isLoading || isRestoringSelectedJob || !fontsLoaded) {
    return (
      <View
        className="flex-1 items-center justify-center bg-[#F8F7FC]"
        style={{ paddingTop: insets.top }}
      >
        <View className="mb-4 h-14 w-14 items-center justify-center rounded-2xl bg-[#F1EEFF]">
          <ActivityIndicator size="large" color="#5141A5" />
        </View>
        <View className="h-1 w-20 overflow-hidden rounded-full bg-[#EAE4FF]" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F8F7FC]" style={{ paddingTop: insets.top }}>
      {session && (
        <>
          <TopBar
            name={toCapitalize(username)}
            role={toCapitalize(role)}
            status={isOnline ? "Online" : "Offline"}
            signout={handleSignOut}
            onRefresh={refreshAssignedJobs}
          />
          <NetworkStatusBanner isOnline={isOnline} />
          {storageWarning && (
            <OfflineStorageNotice
              message={storageWarning}
              onDismiss={dismissWarning}
            />
          )}
          <OfflineQueueStatus />
        </>
      )}

      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: "#F8F7FC" },
        }}
      />
    </View>
  );
}
