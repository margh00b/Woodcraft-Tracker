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
  installation?: { inspection_date?: string | null; inspection_completed?: string | null } | { inspection_date?: string | null; inspection_completed?: string | null }[] | null;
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
  assignedJobsTab: MarkoutTab;
  setAssignedJobsTab: (tab: MarkoutTab) => void;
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
  const role = user?.app_metadata?.role;
  const canLoadAssignedJobs = role === "installer" || role === "markouts" || role === "inspection";

  const [selectedJob, setSelectedJobState] = useState<JobOption | null>(null);
  const [activeJobVariants, setActiveJobVariants] = useState<JobOption[]>([]);
  const [isRestoringSelectedJob, setIsRestoringSelectedJob] = useState(true);
  const selectionStorageKey = user?.id ? `insite:selected-job:${user.id}` : null;
  const previousUserIdRef = useRef<string | null>(null);
  const setSelectedJob = useCallback((job: JobOption | null) => {
    setSelectedJobState(job);
    if (!selectionStorageKey) return;
    const operation = job ? AsyncStorage.setItem(selectionStorageKey, String(job.id)) : AsyncStorage.removeItem(selectionStorageKey);
    void operation.catch((error) => console.warn("Unable to persist selected job:", error));
  }, [selectionStorageKey]);

  useEffect(() => {
    let cancelled = false;
    if (isAuthLoading) return;
    if (!user || !selectionStorageKey) {
      if (previousUserIdRef.current) void AsyncStorage.removeItem(`insite:selected-job:${previousUserIdRef.current}`);
      previousUserIdRef.current = null;
      setSelectedJobState(null);
      setActiveJobVariants([]);
      setIsRestoringSelectedJob(false);
      return;
    }
    if (previousUserIdRef.current !== user.id) {
      if (previousUserIdRef.current) void AsyncStorage.removeItem(`insite:selected-job:${previousUserIdRef.current}`);
      setSelectedJobState(null);
      setActiveJobVariants([]);
    }
    previousUserIdRef.current = user.id;
    setIsRestoringSelectedJob(true);
    const restore = async () => {
      try {
        const savedId = await AsyncStorage.getItem(selectionStorageKey);
        if (!savedId) return;
        const jobId = Number(savedId);
        if (!Number.isSafeInteger(jobId) || jobId <= 0) {
          await AsyncStorage.removeItem(selectionStorageKey);
          return;
        }
        const { data, error } = await supabase.from("jobs").select(JOB_DETAILS_SELECT).eq("id", jobId).maybeSingle();
        if (error) throw error;
        if (cancelled) return;
        if (!data) {
          await AsyncStorage.removeItem(selectionStorageKey);
          setSelectedJobState(null);
          setActiveJobVariants([]);
          return;
        }
        const restoredJob = data as JobOption;
        setSelectedJobState(restoredJob);
        setActiveJobVariants([restoredJob]);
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
          console.error("Failed to restore selected job:", error);
          setSelectedJobState(null);
          setActiveJobVariants([]);
        }
      } finally {
        if (!cancelled) setIsRestoringSelectedJob(false);
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [isAuthLoading, user?.id, selectionStorageKey, supabase]);
  const [searchResultJob, setSearchResultJob] = useState<JobOption | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [matchingJobs, setMatchingJobs] = useState<JobOption[]>([]);
  const [assignedJobs, setAssignedJobs] = useState<JobOption[]>([]);
  const [isAssignedJobsLoading, setIsAssignedJobsLoading] = useState(true);
  const [isLoadingMoreAssignedJobs, setIsLoadingMoreAssignedJobs] = useState(false);
  const [hasMoreAssignedJobs, setHasMoreAssignedJobs] = useState(false);
  const [assignedJobsError, setAssignedJobsError] = useState<string | null>(null);
  const [assignedJobsTab, setAssignedJobsTab] = useState<MarkoutTab>("Today");
  const [assignedJobsOffset, setAssignedJobsOffset] = useState(0);

  const refreshAssignedJobs = useCallback(async (tab: MarkoutTab = "Today") => {
    if (isAuthLoading) return;
    setAssignedJobsTab(tab);
    setAssignedJobsOffset(0);
    if (!user || !canLoadAssignedJobs) {
      setAssignedJobs([]);
      setHasMoreAssignedJobs(false);
      setAssignedJobsError(null);
      setIsAssignedJobsLoading(false);
      return;
    }

    setIsAssignedJobsLoading(true);
    setAssignedJobsError(null);
    try {
      const page = await useAssignedJobs(supabase, user, { markoutTab: tab, offset: 0 });
      setAssignedJobs(page.jobs);
      setHasMoreAssignedJobs(page.hasMore);
    } catch (error) {
      console.error("Failed to load assigned jobs:", error);
      setAssignedJobsError(
        error instanceof Error ? error.message : "Unable to load assigned jobs.",
      );
    } finally {
      setIsAssignedJobsLoading(false);
    }
  }, [supabase, user, isAuthLoading, canLoadAssignedJobs]);

  const loadMoreAssignedJobs = useCallback(async () => {
    if ((role !== "markouts" && role !== "inspection") || !user || isLoadingMoreAssignedJobs || !hasMoreAssignedJobs) return;
    setIsLoadingMoreAssignedJobs(true);
    setAssignedJobsError(null);
    const nextOffset = assignedJobsOffset + 30;
    try {
      const page = await useAssignedJobs(supabase, user, {
        markoutTab: assignedJobsTab,
        offset: nextOffset,
      });
      setAssignedJobs((current) => [...current, ...page.jobs]);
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
  }, [role, user, isLoadingMoreAssignedJobs, hasMoreAssignedJobs, assignedJobsOffset, supabase, assignedJobsTab]);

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
        refreshAssignedJobs, assignedJobsTab, setAssignedJobsTab, loadMoreAssignedJobs, hasMoreAssignedJobs,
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
