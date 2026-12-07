import { DeviceEventEmitter } from "react-native";
import {
  deleteOfflineRecord,
  getOfflineRecordsByUser,
  getOfflineRecord,
  putOfflineRecord,
  type OfflineSubmission,
  type OfflineQueueStatus,
} from "./database";

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("insite:offline-queue-updated"));
  } else {
    DeviceEventEmitter.emit("insite:offline-queue-updated");
  }
}

export async function enqueueOfflineSubmission<T>(
  submission: OfflineSubmission<T>,
): Promise<void> {
  const existing = await getOfflineRecord<OfflineSubmission>(
    "submissions",
    submission.id,
  );

  if (existing) {
    await putOfflineRecord("submissions", {
      ...existing,
      ...submission,
      status: existing.status === "failed" ? "pending" : existing.status,
      attempts: existing.attempts,
      lastError: undefined,
      updatedAt: new Date().toISOString(),
    });
    notifyQueueChanged();
    return;
  }

  await putOfflineRecord("submissions", submission);
  notifyQueueChanged();
}

export async function listOfflineSubmissions(
  userId: string,
): Promise<OfflineSubmission[]> {
  const submissions =
    await getOfflineRecordsByUser<OfflineSubmission>("submissions", userId);

  return submissions.sort(
    (a, b) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export async function updateOfflineSubmission(
  id: string,
  patch: Partial<
    Pick<
      OfflineSubmission,
      "status" | "attempts" | "updatedAt" | "lastError"
    >
  >,
): Promise<void> {
  const current = await getOfflineRecord<OfflineSubmission>(
    "submissions",
    id,
  );
  if (!current) {
    throw new Error("The queued submission could not be found on this device.");
  }

  await putOfflineRecord("submissions", {
    ...current,
    ...patch,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  });
  notifyQueueChanged();
}

export async function setOfflineSubmissionStatus(
  id: string,
  status: OfflineQueueStatus,
  lastError?: string,
): Promise<void> {
  await updateOfflineSubmission(id, {
    status,
    lastError,
    updatedAt: new Date().toISOString(),
  });
}

export async function removeOfflineSubmission(id: string): Promise<void> {
  await deleteOfflineRecord("submissions", id);
  notifyQueueChanged();
}
