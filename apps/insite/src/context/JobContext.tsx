import AsyncStorage from "@react-native-async-storage/async-storage";
import { JOB_DETAILS_SELECT } from "@/constants/queries";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  ReactNode,
} from "react";
import { useSupabase } from "@/hooks/useSupabase";
import { useAssignedJobs, type MarkoutTab } from "@/hooks/useAssignedJobs";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

export interface JobOption {
  id: number;
  job_number: string;
  job_base_number: string;
  job_suffix: string | null;
  sales_orders?: {
    shipping_client_name?: string;
    shipping_street?: string;
    shipping_city?: string;
    sitesuper_email?: string | null;
    markout_date?: string | null;
    second_markout_date?: string | null;
  } | null;
  installation?: { inspection_date?: string | null } | { inspection_date?: string | null }[] | null;
}

interface JobContextType {
  selectedJob: JobOption | null;
  setSelectedJob: (job: JobOption | null) => void;
  activeJobVariants: JobOption[];
  setActiveJobVariants: (jobs: JobOption[]) => void;
  searchResultJob: JobOption | null;
  setSearchResultJob: (job: JobOption | null) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  matchingJobs: JobOption[];
  setMatchingJobs: (jobs: JobOption[]) => void;
  assignedJobs: JobOption[];
  setAssignedJobs: (jobs: JobOption[]) => void;
  refreshAssignedJobs: (tab?: MarkoutTab) => Promise<void>;
  loadMoreAssignedJobs: () => Promise<void>;
  hasMoreAssignedJobs: boolean;
  isLoadingMoreAssignedJobs: boolean;
  isAssignedJobsLoading: boolean;
  assignedJobsError: string | null;
  clearJobState: () => void;
  isRestoringSelectedJob: boolean;
}

const JobContext = createContext<JobContextType | undefined>(undefined);

export function JobProvider({ children }: { children: ReactNode }) {
  const { supabase, user, isLoading: isAuthLoading } = useSupabase();
  const { isOnline } = useNetworkStatus();
  const role = user?.app_metadata?.role;
  const canLoadAssignedJobs = role === "installer" || role === "markouts" || role === "inspection";

  const [selectedJob, setSelectedJobState] = useState<JobOption | null>(null);
  const [activeJobVariants, setActiveJobVariants] = useState<JobOption[]>([]);
  const [isRestoringSelectedJob, setIsRestoringSelectedJob] = useState(true);
  const selectionStorageKey = user?.id ? `insite:selected-job:${user.id}` : null;
  const selectionDataStorageKey = user?.id ? `insite:selected-job-data:${user.id}` : null;
  const previousUserIdRef = useRef<string | null>(null);
  const setSelectedJob = useCallback((job: JobOption | null) => {
    setSelectedJobState(job);
    if (!selectionStorageKey || !selectionDataStorageKey) return;

    const operation = job
      ? Promise.all([
          AsyncStorage.setItem(selectionStorageKey, String(job.id)),
          AsyncStorage.setItem(selectionDataStorageKey, JSON.stringify(job)),
        ])
      : Promise.all([
          AsyncStorage.removeItem(selectionStorageKey),
          AsyncStorage.removeItem(selectionDataStorageKey),
        ]);

    void operation.catch((error) =>
      console.warn("Unable to persist selected job:", error),
    );
  }, [selectionStorageKey, selectionDataStorageKey]);

  useEffect(() => {
    let cancelled = false;
    if (isAuthLoading) return;
    if (!user || !selectionStorageKey) {
      if (previousUserIdRef.current) {
        void AsyncStorage.multiRemove([
          `insite:selected-job:${previousUserIdRef.current}`,
          `insite:selected-job-data:${previousUserIdRef.current}`,
        ]);
      }
      previousUserIdRef.current = null;
      setSelectedJobState(null);
      setActiveJobVariants([]);
      setIsRestoringSelectedJob(false);
      return;
    }
    if (previousUserIdRef.current !== user.id) {
      if (previousUserIdRef.current) {
        void AsyncStorage.multiRemove([
          `insite:selected-job:${previousUserIdRef.current}`,
          `insite:selected-job-data:${previousUserIdRef.current}`,
        ]);
      }
      setSelectedJobState(null);
      setActiveJobVariants([]);
    }
    previousUserIdRef.current = user.id;
    setIsRestoringSelectedJob(true);
    const restore = async () => {
      let cachedJob: JobOption | null = null;

      try {
        const [savedId, cachedJobJson] = await Promise.all([
          AsyncStorage.getItem(selectionStorageKey),
          selectionDataStorageKey
            ? AsyncStorage.getItem(selectionDataStorageKey)
            : Promise.resolve(null),
        ]);

        if (cachedJobJson) {
          try {
            const parsed = JSON.parse(cachedJobJson) as JobOption;
            if (parsed && Number.isSafeInteger(parsed.id)) {
              cachedJob = parsed;
            }
          } catch {
            cachedJob = null;
          }
        }

        if (!savedId) return;
        const jobId = Number(savedId);
        if (!Number.isSafeInteger(jobId) || jobId === 0) {
          await AsyncStorage.multiRemove([
            selectionStorageKey,
            ...(selectionDataStorageKey ? [selectionDataStorageKey] : []),
          ]);
          return;
        }

        if (cachedJob?.id !== jobId) cachedJob = null;
        if (cachedJob) {
          setSelectedJobState(cachedJob);
          setActiveJobVariants([cachedJob]);
        }
        // Do not wait for a Supabase request while offline.
        if (!isOnline) return;
        // A negative ID identifies a locally entered job awaiting server verification.
        if (jobId < 0) {
          if (cachedJob) {
            setSelectedJobState(cachedJob);
            setActiveJobVariants([cachedJob]);
          } else {
            await AsyncStorage.multiRemove([selectionStorageKey, ...(selectionDataStorageKey ? [selectionDataStorageKey] : [])]);
          }
          return;
        }

        const { data, error } = await supabase
          .from("jobs")
          .select(JOB_DETAILS_SELECT)
          .eq("id", jobId)
          .maybeSingle();
        if (error) throw error;
        if (cancelled) return;
        if (!data) {
          await AsyncStorage.multiRemove([
            selectionStorageKey,
            ...(selectionDataStorageKey ? [selectionDataStorageKey] : []),
          ]);
          setSelectedJobState(null);
          setActiveJobVariants([]);
          return;
        }
        const restoredJob = data as JobOption;
        setSelectedJobState(restoredJob);
        setActiveJobVariants([restoredJob]);
        if (selectionDataStorageKey) {
          void AsyncStorage.setItem(
            selectionDataStorageKey,
            JSON.stringify(restoredJob),
          );
        }
        const baseNumber = restoredJob.job_number.split("-")[0];
        const { data: variants, error: variantsError } = await supabase.from("jobs").select(JOB_DETAILS_SELECT).or(`job_number.eq.${baseNumber},job_number.like.${baseNumber}-%`).order("job_number", { ascending: true });
        if (!variantsError && !cancelled && variants) {
          const byId = new Map<number, JobOption>();
          for (const variant of variants as JobOption[]) byId.set(variant.id, variant);
          byId.set(restoredJob.id, restoredJob);
          setActiveJobVariants(Array.from(byId.values()));
        }
      } catch (error) {
        if (!cancelled) {
          console.warn("Unable to refresh the selected job from the server:", error);

          if (cachedJob) {
            setSelectedJobState(cachedJob);
            setActiveJobVariants([cachedJob]);
          } else {
            setSelectedJobState(null);
            setActiveJobVariants([]);
          }
        }
      } finally {
        if (!cancelled) setIsRestoringSelectedJob(false);
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [isAuthLoading, user?.id, selectionStorageKey, selectionDataStorageKey, supabase, isOnline]);
  const [searchResultJob, setSearchResultJob] = useState<JobOption | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [matchingJobs, setMatchingJobs] = useState<JobOption[]>([]);
  const [assignedJobs, setAssignedJobs] = useState<JobOption[]>([]);
  const [isAssignedJobsLoading, setIsAssignedJobsLoading] = useState(true);
  const [isLoadingMoreAssignedJobs, setIsLoadingMoreAssignedJobs] = useState(false);
  const [hasMoreAssignedJobs, setHasMoreAssignedJobs] = useState(false);
  const [assignedJobsError, setAssignedJobsError] = useState<string | null>(null);
  const [markoutTab, setMarkoutTab] = useState<MarkoutTab>("Today");
  const [assignedJobsOffset, setAssignedJobsOffset] = useState(0);

  const refreshAssignedJobs = useCallback(async (tab: MarkoutTab = "Today") => {
    if (isAuthLoading) return;
    setMarkoutTab(tab);
    setAssignedJobsOffset(0);
    if (!user || !canLoadAssignedJobs) {
      setAssignedJobs([]);
      setHasMoreAssignedJobs(false);
      setAssignedJobsError(null);
      setIsAssignedJobsLoading(false);
      return;
    }

    const cacheKey = `insite:assigned-jobs:${user.id}:${tab}`;
    let hasCachedJobs = false;

    try {
      const cachedJson = await AsyncStorage.getItem(cacheKey);
      if (cachedJson) {
        const cached = JSON.parse(cachedJson) as {
          jobs?: JobOption[];
          hasMore?: boolean;
        };
        if (Array.isArray(cached.jobs)) {
          setAssignedJobs(cached.jobs);
          setHasMoreAssignedJobs(!!cached.hasMore);
          hasCachedJobs = true;
        }
      }
    } catch (cacheError) {
      console.warn("Unable to restore cached assigned jobs:", cacheError);
    }

    // Do not issue a request that is guaranteed to fail while offline.
    // Keep the last successful list visible instead of replacing it with an error state.
    if (!isOnline) {
      setIsAssignedJobsLoading(false);
      setAssignedJobsError(
        hasCachedJobs ? null : "No saved job list is available offline yet.",
      );
      return;
    }

    setIsAssignedJobsLoading(!hasCachedJobs);
    setAssignedJobsError(null);
    try {
      const page = await useAssignedJobs(supabase, user, { markoutTab: tab, offset: 0 });
      setAssignedJobs(page.jobs);
      setHasMoreAssignedJobs(page.hasMore);
      void AsyncStorage.setItem(
        cacheKey,
        JSON.stringify({ jobs: page.jobs, hasMore: page.hasMore }),
      );
    } catch (error) {
      console.error("Failed to load assigned jobs:", error);
      setAssignedJobsError(
        error instanceof Error ? error.message : "Unable to load assigned jobs.",
      );
    } finally {
      setIsAssignedJobsLoading(false);
    }
  }, [supabase, user, isAuthLoading, canLoadAssignedJobs, isOnline]);

  const loadMoreAssignedJobs = useCallback(async () => {
    if ((role !== "markouts" && role !== "inspection") || !user || isLoadingMoreAssignedJobs || !hasMoreAssignedJobs) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setAssignedJobsError("You are offline. The jobs already saved on this device are still available.");
      return;
    }
    setIsLoadingMoreAssignedJobs(true);
    setAssignedJobsError(null);
    const nextOffset = assignedJobsOffset + 30;
    try {
      const page = await useAssignedJobs(supabase, user, {
        markoutTab,
        offset: nextOffset,
      });
      setAssignedJobs((current) => {
        const nextJobs = [...current, ...page.jobs];
        void AsyncStorage.setItem(
          `insite:assigned-jobs:${user.id}:${markoutTab}`,
          JSON.stringify({ jobs: nextJobs, hasMore: page.hasMore }),
        );
        return nextJobs;
      });
      setAssignedJobsOffset(nextOffset);
      setHasMoreAssignedJobs(page.hasMore);
    } catch (error) {
      console.error("Failed to load more scheduled jobs:", error);
      setAssignedJobsError(
        error instanceof Error ? error.message : "Unable to load more markouts.",
      );
    } finally {
      setIsLoadingMoreAssignedJobs(false);
    }
  }, [role, user, isLoadingMoreAssignedJobs, hasMoreAssignedJobs, assignedJobsOffset, supabase, markoutTab]);

  useEffect(() => {
    void refreshAssignedJobs();
  }, [refreshAssignedJobs]);

  const clearJobState = () => {
    setSearchResultJob(null);
    setSearchQuery("");
    setMatchingJobs([]);
  };

  return (
    <JobContext.Provider
      value={{
        selectedJob, setSelectedJob, activeJobVariants, setActiveJobVariants,
        searchResultJob, setSearchResultJob, searchQuery, setSearchQuery,
        matchingJobs, setMatchingJobs, assignedJobs, setAssignedJobs,
        refreshAssignedJobs, loadMoreAssignedJobs, hasMoreAssignedJobs,
        isLoadingMoreAssignedJobs, isAssignedJobsLoading, assignedJobsError, clearJobState,
        isRestoringSelectedJob,
      }}
    >
      {children}
    </JobContext.Provider>
  );
}

export function useJob() {
  const context = useContext(JobContext);
  if (!context) throw new Error("useJob must be used within a JobProvider");
  return context;
}
