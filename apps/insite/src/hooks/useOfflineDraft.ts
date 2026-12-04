import { Platform } from "react-native";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  createOfflineDraftId,
  readOfflineDraft,
  removeOfflineDraft,
  saveOfflineDraft,
} from "@/offline/drafts";

export type OfflineDraftSaveState = "restoring" | "saved" | "saving" | "error";

interface UseOfflineDraftOptions<T> {
  userId?: string;
  jobId?: number;
  formType: string;
  recordId?: string | number;
  initialValue: T;
  enabled?: boolean;
  debounceMs?: number;
}

export function useOfflineDraft<T>({
  userId,
  jobId,
  formType,
  recordId,
  initialValue,
  enabled = true,
  debounceMs = 400,
}: UseOfflineDraftOptions<T>) {
  const [draft, setDraftState] = useState<T>(initialValue);
  const [isRestoring, setIsRestoring] = useState(true);
  const [saveState, setSaveState] =
    useState<OfflineDraftSaveState>("restoring");

  const initialValueRef = useRef(initialValue);
  const draftRef = useRef(draft);
  const hydratedRef = useRef(false);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  initialValueRef.current = initialValue;
  draftRef.current = draft;

  const canPersist =
    Platform.OS === "web" &&
    enabled &&
    !!userId &&
    Number.isSafeInteger(jobId) &&
    (jobId ?? 0) > 0;

  const draftId =
    canPersist && userId && jobId
      ? createOfflineDraftId(userId, jobId, formType, recordId)
      : null;

  const setDraft: Dispatch<SetStateAction<T>> = useCallback((nextValue) => {
    setDraftState((current) => {
      const resolved =
        typeof nextValue === "function"
          ? (nextValue as (previous: T) => T)(current)
          : nextValue;
      draftRef.current = resolved;
      return resolved;
    });
  }, []);

  const persistDraft = useCallback(async (nextPayload?: T) => {
    if (!canPersist || !draftId || !userId || !jobId || !hydratedRef.current) {
      return;
    }

    if (nextPayload !== undefined) {
      draftRef.current = nextPayload;
    }

    const payload = draftRef.current;
    setSaveState("saving");

    const operation = writeChainRef.current
      .catch(() => undefined)
      .then(() =>
        saveOfflineDraft({
          id: draftId,
          userId,
          jobId,
          formType,
          payload,
          updatedAt: new Date().toISOString(),
        }),
      );

    writeChainRef.current = operation;
    try {
      await operation;
      setSaveState("saved");
    } catch (error) {
      console.error("Unable to save Insite draft locally:", error);
      setSaveState("error");
      throw error;
    }
  }, [canPersist, draftId, userId, jobId, formType]);

  useEffect(() => {
    let cancelled = false;
    hydratedRef.current = false;

    if (!canPersist || !draftId) {
      setIsRestoring(false);
      setSaveState("saved");
      return;
    }

    setIsRestoring(true);
    setSaveState("restoring");

    const restore = async () => {
      try {
        const saved = await readOfflineDraft<T>(draftId);
        if (cancelled) return;

        if (saved) {
          draftRef.current = saved.payload;
          setDraftState(saved.payload);
        } else {
          draftRef.current = initialValueRef.current;
          setDraftState(initialValueRef.current);
        }

        hydratedRef.current = true;
        setSaveState("saved");
      } catch (error) {
        console.error("Unable to restore Insite draft:", error);
        if (!cancelled) setSaveState("error");
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    };

    void restore();

    return () => {
      cancelled = true;
      hydratedRef.current = false;
    };
  }, [canPersist, draftId]);

  useEffect(() => {
    if (!canPersist || !draftId || !hydratedRef.current || isRestoring) return;

    const timeout = setTimeout(() => {
      void persistDraft().catch(() => undefined);
    }, debounceMs);

    return () => clearTimeout(timeout);
  }, [draft, canPersist, draftId, isRestoring, debounceMs, persistDraft]);

  useEffect(() => {
    if (typeof window === "undefined" || !canPersist) return;

    const saveBeforePageExit = () => {
      void persistDraft().catch(() => undefined);
    };

    window.addEventListener("pagehide", saveBeforePageExit);
    return () => window.removeEventListener("pagehide", saveBeforePageExit);
  }, [canPersist, persistDraft]);

  const discardDraft = useCallback(async () => {
    if (!draftId) return;

    try {
      await removeOfflineDraft(draftId);
    } catch (error) {
      // A server-confirmed submission must not be reported as failed because
      // local cleanup could not complete. The stale draft is safe to retry/remove.
      console.warn("Unable to remove the completed local draft:", error);
      setSaveState("error");
      return;
    }

    hydratedRef.current = false;
    setDraftState(initialValueRef.current);
    draftRef.current = initialValueRef.current;
    setSaveState("saved");
  }, [draftId]);

  return {
    draft,
    setDraft,
    isRestoring,
    saveState,
    flushDraft: persistDraft,
    discardDraft,
    isOfflineDraftEnabled: canPersist,
  };
}
