import {
  deleteOfflineRecord,
  getOfflineRecord,
  getOfflineRecordsByUser,
  putOfflineRecord,
  type OfflineDraft,
} from "./database";

export function createOfflineDraftId(
  userId: string,
  jobId: number,
  formType: string,
  recordId?: string | number,
): string {
  return recordId == null
    ? `draft:${userId}:${jobId}:${formType}`
    : `draft:${userId}:${jobId}:${formType}:${recordId}`;
}

export async function saveOfflineDraft<T>(
  draft: OfflineDraft<T>,
): Promise<void> {
  await putOfflineRecord("drafts", draft);
}

export async function readOfflineDraft<T>(
  id: string,
): Promise<OfflineDraft<T> | null> {
  return getOfflineRecord<OfflineDraft<T>>("drafts", id);
}

export async function listOfflineDrafts(
  userId: string,
): Promise<OfflineDraft[]> {
  const drafts = await getOfflineRecordsByUser<OfflineDraft>("drafts", userId);
  return drafts.sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function removeOfflineDraft(id: string): Promise<void> {
  await deleteOfflineRecord("drafts", id);
}
