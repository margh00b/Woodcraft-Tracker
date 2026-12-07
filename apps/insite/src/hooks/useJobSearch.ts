import { useState, useCallback, useRef, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSupabase } from "./useSupabase";
import { JobOption } from "@/context/JobContext";
import { JOB_DETAILS_SELECT } from "@/constants/queries";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

export type { JobOption };

export interface UseJobSearchOptions {
  limit?: number;
  debounceMs?: number;
  minLength?: number;
}

export interface UseJobSearchReturn {
  searchJobs: (searchTerm: string, limit?: number) => Promise<JobOption[]>;
  isSearching: boolean;
  error: Error | null;
  jobs: JobOption[];
  reset: () => void;
  searchCachedJobs: (searchTerm: string, limit?: number) => Promise<JobOption[]>;
}

export function useJobSearch(
  query?: string,
  options: UseJobSearchOptions = {},
): UseJobSearchReturn {
  const { limit = 10, debounceMs = 300, minLength = 5 } = options;
  const { supabase, user } = useSupabase();
  const { isOnline } = useNetworkStatus();
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const latestRequestId = useRef(0);

  const reset = useCallback(() => {
    latestRequestId.current += 1;

    setIsSearching((prev) => (prev ? false : prev));
    setError((prev) => (prev !== null ? null : prev));
    setJobs((prev) => (prev.length > 0 ? [] : prev));
  }, []);
  const searchJobs = useCallback(
    async (searchTerm: string, searchLimit = limit): Promise<JobOption[]> => {
      const cleanTerm = searchTerm.trim();
      if (!cleanTerm) {
        setJobs([]);
        return [];
      }

      const requestId = ++latestRequestId.current;
      setIsSearching(true);
      setError(null);

      try {
        if (!isOnline) {
          const cacheKey = user?.id ? `insite:job-search-cache:${user.id}` : null;
          const raw = cacheKey ? await AsyncStorage.getItem(cacheKey) : null;
          const cached = raw ? (JSON.parse(raw) as JobOption[]) : [];
          const cleanLower = cleanTerm.toLowerCase();
          const results = Array.isArray(cached)
            ? cached
                .filter((job) => job.job_number.toLowerCase().includes(cleanLower))
                .sort((a, b) => a.job_number.localeCompare(b.job_number))
                .slice(0, searchLimit)
            : [];
          if (requestId === latestRequestId.current) setJobs(results);
          return results;
        }

        const { data, error: queryError } = await supabase
          .from("jobs")
          .select(JOB_DETAILS_SELECT)
          .ilike("job_number", `%${cleanTerm}%`)
          .order("job_number", { ascending: true })
          .limit(searchLimit);

        if (queryError) {
          throw queryError;
        }

        if (requestId !== latestRequestId.current) {
          return [];
        }

        const results = (data as JobOption[]) || [];
        setJobs(results);

        // Cache successful searches for offline selection on this device.
        if (user?.id && results.length > 0) {
          const cacheKey = `insite:job-search-cache:${user.id}`;
          void AsyncStorage.getItem(cacheKey)
            .then((raw) => {
              const cached = raw ? (JSON.parse(raw) as JobOption[]) : [];
              const byId = new Map<number, JobOption>();
              for (const job of cached) byId.set(job.id, job);
              for (const job of results) byId.set(job.id, job);
              return AsyncStorage.setItem(
                cacheKey,
                JSON.stringify(Array.from(byId.values()).slice(-300)),
              );
            })
            .catch((cacheError) =>
              console.warn("Unable to cache searched jobs for offline use:", cacheError),
            );
        }
        return results;
      } catch (err: any) {
        if (requestId === latestRequestId.current) {
          const fetchError =
            err instanceof Error ? err : new Error(String(err));
          setError(fetchError);
          setJobs([]);
          throw fetchError;
        }
        return [];
      } finally {
        if (requestId === latestRequestId.current) {
          setIsSearching(false);
        }
      }
    },
    [supabase, limit, user?.id, isOnline],
  );

  const searchCachedJobs = useCallback(
    async (searchTerm: string, searchLimit = limit): Promise<JobOption[]> => {
      if (!user?.id) return [];
      const raw = await AsyncStorage.getItem(`insite:job-search-cache:${user.id}`);
      if (!raw) return [];
      const cached = JSON.parse(raw) as JobOption[];
      const cleanTerm = searchTerm.trim().toLowerCase();
      if (!cleanTerm || !Array.isArray(cached)) return [];
      return cached
        .filter((job) => job.job_number.toLowerCase().includes(cleanTerm))
        .sort((a, b) => a.job_number.localeCompare(b.job_number))
        .slice(0, searchLimit);
    },
    [limit, user?.id],
  );

  useEffect(() => {
    if (query === undefined) {
      return;
    }

    const cleanInput = query.trim();

    if (cleanInput.length < minLength) {
      if (jobs.length > 0 || isSearching || error !== null) {
        reset();
      }
      return;
    }

    const timer = setTimeout(() => {
      searchJobs(cleanInput).catch(() => {});
    }, debounceMs);

    return () => {
      clearTimeout(timer);
    };
  }, [
    query,
    minLength,
    debounceMs,
    searchJobs,
    reset,
    jobs.length,
    isSearching,
    error,
  ]);

  return {
    searchJobs,
    isSearching,
    error,
    jobs,
    reset,
    searchCachedJobs,
  };
}
