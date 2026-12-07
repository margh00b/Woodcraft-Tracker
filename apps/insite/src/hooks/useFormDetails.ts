import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useCallback, useRef, useEffect } from "react";
import { Platform } from "react-native";
import { useSupabase } from "./useSupabase";

export type FormType = "flha" | "install_reports" | "markouts" | "inspection_reports";

export interface FormSubmissionMeta {
  id: number;
  job_id: number;
  submitted_by: string;
  created_at: string;
  updated_at: string;
  form_type: FormType;
  started_at?: string;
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
      const isFresh = cached && Date.now() - cached.timestamp < staleTime;

      if (!force && isFresh) {
        setForms(cached.data);
        setIsLoading(false);
        return cached.data;
      }

      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false) {
        setIsLoading(false);
        if (!cached) {
          setError(new Error("You are offline and no saved reports are available on this device yet."));
          setForms([]);
          return [];
        }
        setForms(cached.data);
        return cached.data;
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
        setForms(formattedResults);
        return formattedResults;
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
          if (cached) {
            setForms(cached.data);
            return cached.data;
          }
          setForms([]);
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

  return {
    forms,
    isLoading,
    error,
    fetchFormDetails,
    refetch,
    reset,
  };
}
