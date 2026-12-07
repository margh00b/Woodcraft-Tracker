import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useCallback, useRef, useEffect } from "react";
import { DeviceEventEmitter, Platform } from "react-native";
import { useSupabase } from "./useSupabase";
import { listOfflineSubmissions } from "@/offline/submissions";

export type FormType = "flha" | "install_reports" | "markouts" | "inspection_reports";

export interface FormSubmissionMeta {
  id: number;
  job_id: number;
  submitted_by: string;
  created_at: string;
  updated_at: string;
  form_type: FormType;
  started_at?: string;
  localSubmissionId?: string;
  offlineStatus?: "pending" | "uploading" | "submitting" | "failed";
  offlineError?: string;
}

export interface UseFormDetailsOptions {
  limit?: number;
  autoFetch?: boolean;
  staleTime?: number;
}

const formCache = new Map<
  string,
  { data: FormSubmissionMeta[]; timestamp: number }
>();

export function invalidateFormDetailsCache(
  jobId?: number,
  formType: FormType = "flha",
) {
  if (jobId) {
    const suffix = `:${formType}_${jobId}`;
    for (const key of formCache.keys()) {
      if (key.endsWith(suffix)) formCache.delete(key);
    }
  } else {
    formCache.clear();
  }
}

export function useFormDetails(
  jobId?: number,
  formType: FormType = "flha",
  options: UseFormDetailsOptions = {},
) {
  const limit = options.limit ?? 20;
  const autoFetch = options.autoFetch ?? true;
  const staleTime = options.staleTime ?? 60000;

  const { supabase, user } = useSupabase();
  const userId = user?.id ?? "signed-out";
  const cacheKey = jobId ? `${userId}:${formType}_${jobId}` : "";
  const initialCached = cacheKey ? formCache.get(cacheKey) : undefined;

  const [isLoading, setIsLoading] = useState(!initialCached && !!jobId);
  const [error, setError] = useState<Error | null>(null);
  const [forms, setForms] = useState<FormSubmissionMeta[]>(
    initialCached?.data || [],
  );

  const latestRequestId = useRef(0);
  const fetchRef =
    useRef<
      (
        id: number,
        type?: FormType,
        force?: boolean,
      ) => Promise<FormSubmissionMeta[]>
    >(null);

  const reset = useCallback(() => {
    latestRequestId.current += 1;
    setIsLoading(false);
    setError(null);
    setForms([]);
  }, []);

  const fetchFormDetails = useCallback(
    async (
      targetJobId: number,
      targetFormType: FormType = formType,
      force = false,
    ): Promise<FormSubmissionMeta[]> => {
      if (!targetJobId) {
        setForms([]);
        return [];
      }

      const key = `${userId}:${targetFormType}_${targetJobId}`;
      const persistentKey = `insite:form-details:${key}`;
      let cached = formCache.get(key);

      // Restore the last successful list before attempting any network request.
      if (!cached) {
        try {
          const saved = await AsyncStorage.getItem(persistentKey);
          if (saved) {
            const parsed = JSON.parse(saved) as FormSubmissionMeta[];
            if (Array.isArray(parsed)) {
              cached = { data: parsed, timestamp: 0 };
              formCache.set(key, cached);
              setForms(parsed);
            }
          }
        } catch (storageError) {
          console.warn("Unable to restore cached form details:", storageError);
        }
      }
      const getVisibleReports = async (serverReports: FormSubmissionMeta[]) => {
        const queued = await listOfflineSubmissions(userId).catch((queueError) => {
          console.warn("Unable to read pending reports for this list:", queueError);
          return [];
        });
        const pendingReports: FormSubmissionMeta[] = queued
          .filter(
            (submission) =>
              submission.jobId === targetJobId &&
              submission.formType === targetFormType,
          )
          .map((submission, index) => ({
            id: -(Date.parse(submission.createdAt) + index + 1),
            job_id: submission.jobId,
            submitted_by:
              (submission.payload as { submittedBy?: string })?.submittedBy ||
              "You",
            created_at: submission.createdAt,
            updated_at: submission.updatedAt || submission.createdAt,
            form_type: targetFormType,
            localSubmissionId: submission.id,
            offlineStatus: submission.status,
            offlineError: submission.lastError,
          }));

        return [...pendingReports, ...serverReports].sort(
          (a, b) =>
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime(),
        );
      };

      // Locally entered jobs have no server ID. Show their queued reports
      // directly from device storage without querying Supabase with a placeholder.
      if (targetJobId < 0) {
        const visibleReports = await getVisibleReports([]);
        setForms(visibleReports);
        setError(null);
        setIsLoading(false);
        return visibleReports;
      }

      const isFresh = cached && Date.now() - cached.timestamp < staleTime;

      if (!force && isFresh) {
        const visibleReports = await getVisibleReports(cached.data);
        setForms(visibleReports);
        setIsLoading(false);
        return visibleReports;
      }

      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false) {
        const visibleReports = await getVisibleReports(cached?.data ?? []);
        if (!cached && visibleReports.length === 0) {
          setError(new Error("You are offline and no saved reports are available on this device yet."));
          setForms([]);
          return [];
        }
        setForms(visibleReports);
        return visibleReports;
      }

      const requestId = ++latestRequestId.current;
      if (!cached || cached.data.length === 0) {
        setIsLoading(true);
      }
      setError(null);

      try {
        const { data, error: queryError } = await (
          supabase.schema("insite") as any
        )
          .from(targetFormType)
          .select(
            targetFormType === "inspection_reports"
              ? "id, job_id, submitted_by, created_at, updated_at, started_at"
              : "id, job_id, submitted_by, created_at, updated_at",
          )
          .eq("job_id", targetJobId)
          .order("created_at", { ascending: false })
          .limit(limit);

        if (queryError) throw queryError;

        if (requestId !== latestRequestId.current) return [];

        const rows = (data ?? []) as Array<{
          id: number;
          job_id: number;
          submitted_by: string | null;
          created_at: string;
          updated_at: string | null;
          started_at?: string;
        }>;
        const formattedResults: FormSubmissionMeta[] = rows.map(
          (row) => ({
            id: row.id,
            job_id: row.job_id,
            submitted_by: row.submitted_by || "Unknown",
            created_at: row.created_at,
            updated_at: row.updated_at || row.created_at,
            form_type: targetFormType,
            ...(targetFormType === "inspection_reports" && "started_at" in row
              ? { started_at: row.started_at }
              : {}),
          }),
        );

        const nextCache = { data: formattedResults, timestamp: Date.now() };
        formCache.set(key, nextCache);
        // Persist only the user's own report metadata; never cache auth or API responses.
        void AsyncStorage.setItem(persistentKey, JSON.stringify(formattedResults)).catch((storageError) =>
          console.warn("Unable to persist cached form details:", storageError),
        );
        const visibleReports = await getVisibleReports(formattedResults);
        setForms(visibleReports);
        return visibleReports;
      } catch (err: any) {
        if (requestId === latestRequestId.current) {
          const details =
            err && typeof err === "object"
              ? JSON.stringify(err)
              : String(err);
          const fetchError =
            err instanceof Error
              ? err
              : new Error(details || "Unable to load reports.");
          setError(fetchError);
          const visibleReports = await getVisibleReports(cached?.data ?? []);
          setForms(visibleReports);
          if (visibleReports.length > 0) return visibleReports;
          throw fetchError;
        }
        return [];
      } finally {
        if (requestId === latestRequestId.current) {
          setIsLoading(false);
        }
      }
    },
    [supabase, userId, formType, limit, staleTime],
  );

  fetchRef.current = fetchFormDetails;

  const refetch = useCallback(
    (force = false) => {
      if (jobId) {
        return (
          fetchRef.current?.(jobId, formType, force) ?? Promise.resolve([])
        );
      }
      return Promise.resolve([]);
    },
    [jobId, formType],
  );

  useEffect(() => {
    if (!autoFetch || !jobId) return;

    fetchRef.current?.(jobId)?.catch(() => {});
  }, [jobId, autoFetch]);

  useEffect(() => {
    if (!jobId) return;
    const refreshPendingReports = () => {
      fetchRef.current?.(jobId, formType, true)?.catch(() => {});
    };

    if (Platform.OS !== "web") {
      const subscription = DeviceEventEmitter.addListener(
        "insite:offline-queue-updated",
        refreshPendingReports,
      );
      return () => subscription.remove();
    }
    if (typeof window === "undefined") return;
    window.addEventListener("insite:offline-queue-updated", refreshPendingReports);
    return () =>
      window.removeEventListener(
        "insite:offline-queue-updated",
        refreshPendingReports,
      );
  }, [jobId, formType]);

  return {
    forms,
    isLoading,
    error,
    fetchFormDetails,
    refetch,
    reset,
  };
}
