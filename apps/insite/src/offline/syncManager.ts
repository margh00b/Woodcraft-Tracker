import { Platform } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  removeOfflineDraft,
} from "@/offline/drafts";
import { removeOfflinePhoto } from "@/offline/photos";
import {
  listOfflineSubmissions,
  removeOfflineSubmission,
  setOfflineSubmissionStatus,
  updateOfflineSubmission,
} from "@/offline/submissions";
import type { OfflineSubmission } from "@/offline/database";
import { clearPendingSubmission } from "@/utils/submissionRecovery";

export type OfflineSyncHandler = (
  submission: OfflineSubmission<any>,
  supabase: SupabaseClient,
) => Promise<void>;

export type OfflineSyncHandlers = Record<string, OfflineSyncHandler>;

export interface OfflineSyncResult {
  synced: number;
  failed: number;
  skipped: boolean;
}

const activeSyncs = new Map<string, Promise<OfflineSyncResult>>();

function deviceIsOffline(): boolean {
  return Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false;
}

export function syncOfflineSubmissions(
  userId: string,
  supabase: SupabaseClient,
  handlers: OfflineSyncHandlers,
): Promise<OfflineSyncResult> {
  const existingSync = activeSyncs.get(userId);
  if (existingSync) return existingSync;

  const activeSync = (async () => {
    const result: OfflineSyncResult = {
      synced: 0,
      failed: 0,
      skipped: false,
    };

    if (deviceIsOffline()) {
      result.skipped = true;
      return result;
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session || session.user.id !== userId) {
      result.skipped = true;
      return result;
    }

    const submissions = await listOfflineSubmissions(userId);

    for (const submission of submissions) {
      if (browserIsOffline()) {
        result.skipped = true;
        break;
      }

      if (submission.userId !== userId) continue;

      const {
        data: { session: currentSession },
        error: currentSessionError,
      } = await supabase.auth.getSession();

      if (
        currentSessionError ||
        !currentSession ||
        currentSession.user.id !== userId
      ) {
        result.skipped = true;
        break;
      }

      const handler = handlers[submission.formType];
      if (!handler) {
        await setOfflineSubmissionStatus(
          submission.id,
          "failed",
          `No offline sync handler is configured for ${submission.formType}.`,
        );
        result.failed += 1;
        continue;
      }

      try {
        await updateOfflineSubmission(submission.id, {
          status: "uploading",
          attempts: submission.attempts + 1,
          lastError: undefined,
          updatedAt: new Date().toISOString(),
        });
        await handler(submission, supabase);

        // The server has confirmed the report. Local cleanup must never turn
        // that success into a failed submission or trigger a duplicate insert.
        await clearPendingSubmission(submission.id).catch((error) =>
          console.warn("Unable to clear the local upload recovery record:", error),
        );

        for (const photoId of submission.photoIds) {
          await removeOfflinePhoto(photoId).catch((error) =>
            console.warn("Unable to remove a synced local photo:", error),
          );
        }

        if (submission.draftId) {
          await removeOfflineDraft(submission.draftId).catch((error) =>
            console.warn("Unable to remove a synced local draft:", error),
          );
        }

        await removeOfflineSubmission(submission.id);
        result.synced += 1;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "The submission could not be synchronized.";

        await setOfflineSubmissionStatus(
          submission.id,
          "failed",
          message,
        );
        result.failed += 1;
        console.warn(
          `Unable to sync queued ${submission.formType} submission:`,
          error,
        );
      }
    }

    return result;
  })();

  activeSyncs.set(userId, activeSync);
  const clearActiveSync = () => {
    if (activeSyncs.get(userId) === activeSync) {
      activeSyncs.delete(userId);
    }
  };
  void activeSync.then(clearActiveSync, clearActiveSync);

  return activeSync;
}
