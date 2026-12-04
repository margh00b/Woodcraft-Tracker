import { listOfflineDrafts } from "@/offline/drafts";
import { listOfflineSubmissions } from "@/offline/submissions";
import {
  deleteOfflineRecord,
  getOfflineRecord,
  getOfflineRecordsByUser,
  putOfflineRecord,
  type OfflinePhoto,
} from "./database";

export async function saveOfflinePhoto(
  photo: OfflinePhoto,
): Promise<void> {
  if (!(photo.blob instanceof Blob) || photo.blob.size === 0) {
    throw new Error("The selected photo could not be saved for offline use.");
  }

  await putOfflineRecord("photos", photo);
}

export async function readOfflinePhoto(
  id: string,
): Promise<OfflinePhoto | null> {
  return getOfflineRecord<OfflinePhoto>("photos", id);
}

export async function listOfflinePhotos(
  userId: string,
): Promise<OfflinePhoto[]> {
  return getOfflineRecordsByUser<OfflinePhoto>("photos", userId);
}

export async function removeOfflinePhoto(id: string): Promise<void> {
  await deleteOfflineRecord("photos", id);
}


function collectPhotoIds(value: unknown, result: Set<string>): void {
  if (!value || typeof value !== "object") return;

  if (Array.isArray(value)) {
    value.forEach((item) => collectPhotoIds(item, result));
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (
      (key === "photoIds" || key === "genericPhotoIds") &&
      Array.isArray(child)
    ) {
      child.forEach((id) => {
        if (typeof id === "string") result.add(id);
      });
    } else {
      collectPhotoIds(child, result);
    }
  }
}

export async function cleanupOrphanedOfflinePhotos(
  userId: string,
  minimumAgeMs = 24 * 60 * 60 * 1000,
): Promise<number> {
  const [photos, drafts, submissions] = await Promise.all([
    listOfflinePhotos(userId),
    listOfflineDrafts(userId),
    listOfflineSubmissions(userId),
  ]);

  const referencedIds = new Set<string>();
  drafts.forEach((draft) => collectPhotoIds(draft.payload, referencedIds));
  submissions.forEach((submission) =>
    submission.photoIds.forEach((id) => referencedIds.add(id)),
  );

  const cutoff = Date.now() - minimumAgeMs;
  const orphaned = photos.filter(
    (photo) =>
      !referencedIds.has(photo.id) &&
      new Date(photo.createdAt).getTime() < cutoff,
  );

  await Promise.all(orphaned.map((photo) => removeOfflinePhoto(photo.id)));
  return orphaned.length;
}
