import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useSupabase } from "@/hooks/useSupabase";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { listOfflineSubmissions } from "@/offline/submissions";
import {
  syncOfflineSubmissions,
  type OfflineSyncResult,
} from "@/offline/syncManager";
import { createOfflineSyncHandlers } from "@/offline/handlers";

const handlers = createOfflineSyncHandlers();

export function useOfflineQueueStatus() {
  const { supabase, user } = useSupabase();
  const { isOnline } = useNetworkStatus();
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [firstError, setFirstError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<OfflineSyncResult | null>(null);

  const refresh = useCallback(async () => {
    if (Platform.OS !== "web") {
      setPendingCount(0);
      setFailedCount(0);
      setFirstError(null);
      setIsSyncing(false);
      return;
    }

    if (!user?.id) {
      setPendingCount(0);
      setFailedCount(0);
      setFirstError(null);
      return;
    }

    try {
      const submissions = await listOfflineSubmissions(user.id);
      setPendingCount(submissions.length);
      const failedSubmissions = submissions.filter(
        (submission) => submission.status === "failed",
      );
      setFailedCount(failedSubmissions.length);
      setFirstError(failedSubmissions[0]?.lastError ?? null);
      const now = Date.now();
      setIsSyncing(
        isOnline &&
          submissions.some(
            (submission) =>
              (submission.status === "uploading" ||
                submission.status === "submitting") &&
              now - new Date(submission.updatedAt).getTime() < 120_000,
          ),
      );
    } catch (error) {
      console.warn("Unable to read the offline submission queue:", error);
    }
  }, [user?.id, isOnline]);

  const syncNow = useCallback(async () => {
    if (Platform.OS !== "web" || !user?.id || !isOnline || isSyncing) return;

    setIsSyncing(true);
    try {
      const result = await syncOfflineSubmissions(
        user.id,
        supabase,
        handlers,
      );
      setLastResult(result);
      await refresh();
    } catch (error) {
      console.warn("Unable to synchronize offline submissions:", error);
      await refresh();
    } finally {
      setIsSyncing(false);
    }
  }, [user?.id, isOnline, isSyncing, supabase, refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    const handleQueueChange = () => void refresh();
    window.addEventListener(
      "insite:offline-queue-updated",
      handleQueueChange,
    );
    window.addEventListener("focus", handleQueueChange);

    return () => {
      window.removeEventListener(
        "insite:offline-queue-updated",
        handleQueueChange,
      );
      window.removeEventListener("focus", handleQueueChange);
    };
  }, [refresh]);

  return {
    pendingCount,
    failedCount,
    firstError,
    isSyncing,
    lastResult,
    refresh,
    syncNow,
  };
}
