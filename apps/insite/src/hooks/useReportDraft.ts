import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  clearLocalReportDraft,
  loadLocalReportDraft,
  saveLocalReportDraft,
} from "@/utils/localReportDrafts";

export type ReportDraftStatus =
  | "restoring"
  | "ready"
  | "saving"
  | "saved"
  | "error";

type UseReportDraftOptions<T> = {
  userId?: string;
  jobId?: number;
  reportType: string;
  value: T;
  onRestore: (value: T) => void;
  enabled?: boolean;
  intervalMs?: number;
};

export function useReportDraft<T>({
  userId,
  jobId,
  reportType,
  value,
  onRestore,
  enabled = true,
  intervalMs = 10000,
}: UseReportDraftOptions<T>) {
  const draftId =
    userId && Number.isSafeInteger(jobId) && (jobId ?? 0) > 0
      ? [userId, jobId, reportType, "new"].join(":")
      : null;
  const [status, setStatus] = useState<ReportDraftStatus>("restoring");
  const [isRestoring, setIsRestoring] = useState(true);
  const latestValueRef = useRef(value);
  const latestRestoreRef = useRef(onRestore);
  const readyRef = useRef(false);
  const enabledRef = useRef(enabled && !!draftId);
  const discardedRef = useRef(false);
  const activeDraftIdRef = useRef<string | null>(draftId);
  const writeRef = useRef<Promise<void>>(Promise.resolve());

  if (activeDraftIdRef.current !== draftId) {
    activeDraftIdRef.current = draftId;
    discardedRef.current = false;
  }
  latestValueRef.current = value;
  latestRestoreRef.current = onRestore;
  enabledRef.current = enabled && !!draftId && !discardedRef.current;

  const pendingSavesRef = useRef(0);
  const lastSaveFailedRef = useRef(false);

  const saveNow = useCallback(async () => {
    if (!draftId || !enabledRef.current || !readyRef.current) return;

    pendingSavesRef.current += 1;
    setStatus("saving");
    const operation = writeRef.current
      .catch(() => undefined)
      .then(() => saveLocalReportDraft(draftId, latestValueRef.current));
    writeRef.current = operation;

    try {
      await operation;
      lastSaveFailedRef.current = false;
    } catch (error) {
      lastSaveFailedRef.current = true;
      console.warn("Unable to save report draft:", error);
    } finally {
      pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
      if (pendingSavesRef.current === 0) {
        setStatus(lastSaveFailedRef.current ? "error" : "saved");
      }
    }
  }, [draftId]);

  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;
    setIsRestoring(true);
    setStatus("restoring");
    if (!draftId || !enabled) {
      readyRef.current = true;
      setIsRestoring(false);
      setStatus("ready");
      return;
    }
    void loadLocalReportDraft<T>(draftId)
      .then((saved) => {
        if (cancelled) return;
        if (saved) latestRestoreRef.current(saved.payload);
        readyRef.current = true;
        setStatus(saved ? "saved" : "ready");
      })
      .catch((error) => {
        console.warn("Unable to restore report draft:", error);
        if (!cancelled) {
          readyRef.current = true;
          setStatus("error");
        }
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });
    return () => {
      cancelled = true;
      readyRef.current = false;
    };
  }, [draftId, enabled]);

  const latestSaveRef = useRef(saveNow);
  latestSaveRef.current = saveNow;
  useEffect(() => {
    if (!draftId || !enabled || isRestoring) return;
    const interval = setInterval(() => {
      void latestSaveRef.current().catch(() => undefined);
    }, intervalMs);
    return () => clearInterval(interval);
  }, [draftId, enabled, isRestoring, intervalMs]);

  useEffect(() => {
    if (!draftId || !enabled) return;
    const saveWhenBackgrounded = () => {
      void latestSaveRef.current().catch(() => undefined);
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive")
        saveWhenBackgrounded();
    });
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("pagehide", saveWhenBackgrounded);
      return () => {
        subscription.remove();
        window.removeEventListener("pagehide", saveWhenBackgrounded);
      };
    }
    return () => subscription.remove();
  }, [draftId, enabled]);

  const discardDraft = useCallback(async () => {
    discardedRef.current = true;
    enabledRef.current = false;
    readyRef.current = false;
    await writeRef.current.catch(() => undefined);
    if (draftId) {
      try {
        await clearLocalReportDraft(draftId);
      } catch (error) {
        console.warn("Unable to remove submitted report draft:", error);
      }
    }
    setStatus("ready");
  }, [draftId]);

  return {
    draftId,
    status,
    isRestoring,
    saveNow,
    discardDraft,
    isDraftEnabled: !!draftId && enabled,
  };
}
