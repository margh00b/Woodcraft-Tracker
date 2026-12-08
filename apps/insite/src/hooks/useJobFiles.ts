import { useState, useEffect, useCallback, useRef } from "react";
import { DeviceEventEmitter, Platform } from "react-native";
import { JobOption } from "@/context/JobContext";
import { useSupabase } from "./useSupabase";
import { markNetworkOffline, useNetworkStatus } from "./useNetworkStatus";

const resolvedVariantIdsByJob = new Map<string, number[]>();

export interface JobAttachment {
  id: string | number;
  job_id: number;
  file_name: string;
  file_path: string;
  file_url?: string;
  category?: string;
  created_at?: string;
  [key: string]: any;
}

export function useJobFiles(
  selectedJob: JobOption | null,
  category?: string | null,
  bucketName: string = "job_files",
) {
  const { supabase } = useSupabase();
  const { isOnline } = useNetworkStatus();
  const [files, setFiles] = useState<JobAttachment[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const lastLoadedKey = useRef<string | null>(null);
  const requestId = useRef(0);
  const inFlightKey = useRef<string | null>(null);


  const fetchJobFiles = useCallback(async (force = false) => {
    const browserIsOffline =
      Platform.OS === "web" &&
      typeof navigator !== "undefined" &&
      navigator.onLine === false;

    if (
      !selectedJob ||
      !Number.isSafeInteger(selectedJob.id) ||
      selectedJob.id <= 0 ||
      !isOnline ||
      browserIsOffline
    ) {
      setFiles([]);
      setLoading(false);
      setError(null);
      return;
    }

    const loadKey = String(selectedJob.id) + ":" + selectedJob.job_number + ":" + (category ?? "") + ":" + bucketName;
    if (inFlightKey.current === loadKey) return;
    if (!force && lastLoadedKey.current === loadKey) return;

    const currentRequest = ++requestId.current;
    inFlightKey.current = loadKey;
    setLoading(true);
    setError(null);

    try {
      let targetJobIds: number[] = [selectedJob.id];

      if (selectedJob.job_number) {
        const baseJobNumber = selectedJob.job_number.split("-")[0].trim();
        const variantCacheKey = String(selectedJob.id) + ":" + baseJobNumber;
        const cachedVariantIds = resolvedVariantIdsByJob.get(variantCacheKey);

        if (cachedVariantIds) {
          targetJobIds = cachedVariantIds.length ? cachedVariantIds : targetJobIds;
        } else if (baseJobNumber) {
          const { data: variants, error: variantError } = await supabase
            .from("jobs")
            .select("id")
            .or("job_number.eq." + baseJobNumber + ",job_number.like." + baseJobNumber + "-%");

          if (currentRequest !== requestId.current || !isOnline || selectedJob.id <= 0) return;
          if (!variantError && variants) {
            const resolvedIds = variants
              .map((variant) => variant.id)
              .filter((id): id is number => Number.isSafeInteger(id) && id > 0);
            resolvedVariantIdsByJob.set(variantCacheKey, resolvedIds);
            if (resolvedIds.length > 0) targetJobIds = resolvedIds;
          }
        }
      }

      // Never send temporary offline IDs to job_attachments. This second
      // guard also protects against a job changing while variants are loading.
      if (
        !isOnline ||
        targetJobIds.length === 0 ||
        targetJobIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
      ) {
        setFiles([]);
        return;
      }

      let query = supabase
        .from("job_attachments")
        .select("*")
        .in("job_id", targetJobIds);

      if (category) {
        query = query.eq("category", category);
      }

      const { data, error: fetchError } = await query.order("created_at", {
        ascending: false,
      });

      if (fetchError) {
        throw fetchError;
      }

      const formattedFiles: JobAttachment[] = (data || []).map((file) => {
        let publicUrl = file.file_url;

        if (!publicUrl || !publicUrl.startsWith("http")) {
          const path = file.file_path || file.file_url;
          if (path) {
            const { data: storageData } = supabase.storage
              .from(bucketName)
              .getPublicUrl(path);

            publicUrl = storageData?.publicUrl;
          }
        }

        return {
          ...file,
          file_url: publicUrl,
        };
      });

      if (currentRequest !== requestId.current) return;
      setFiles(formattedFiles);
      lastLoadedKey.current = loadKey;
    } catch (err: any) {
      if (currentRequest === requestId.current) {
        const message = String(err?.message ?? err ?? "");
        const isNetworkFailure =
          err instanceof TypeError ||
          /failed to fetch|network request failed|load failed|networkerror/i.test(message);

        if (isNetworkFailure) {
          markNetworkOffline();
          setFiles([]);
          setError(null);
        } else {
          console.error("Error fetching job attachments:", err);
          setError(message || "Failed to load job attachments");
        }
      }
    } finally {
      if (currentRequest === requestId.current) {
        inFlightKey.current = null;
        setLoading(false);
      }
    }
  }, [
    selectedJob?.id,
    selectedJob?.job_number,
    category,
    bucketName,
    supabase,
    isOnline,
  ]);

  useEffect(() => {
    void fetchJobFiles();
    return () => {
      requestId.current += 1;
      inFlightKey.current = null;
    };
  }, [fetchJobFiles]);

  useEffect(() => {
    if (Platform.OS === "web") {
      if (typeof window === "undefined") return;
      const handleSyncComplete = () => void fetchJobFiles(true);
      window.addEventListener("insite:offline-sync-complete", handleSyncComplete);
      return () =>
        window.removeEventListener("insite:offline-sync-complete", handleSyncComplete);
    }

    const subscription = DeviceEventEmitter.addListener(
      "insite:offline-sync-complete",
      () => void fetchJobFiles(true),
    );
    return () => subscription.remove();
  }, [fetchJobFiles]);

  return {
    files,
    loading,
    error,
    refetch: fetchJobFiles,
  };
}
