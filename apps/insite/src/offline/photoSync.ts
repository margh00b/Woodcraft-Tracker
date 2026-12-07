import { Platform } from "react-native";
import { File } from "expo-file-system";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttachmentPayload } from "@/types/markout";
import type { OfflineSubmission } from "@/offline/database";
import { readOfflinePhoto } from "@/offline/photos";
import {
  createPendingSubmission,
  setPendingSubmissionStatus,
} from "@/utils/submissionRecovery";

export async function uploadQueuedPhotos(
  submission: OfflineSubmission,
  supabase: SupabaseClient,
  verifiedJobId: number = submission.jobId,
): Promise<AttachmentPayload[]> {
  const attachments: AttachmentPayload[] = [];
  const photos = await Promise.all(
    submission.photoIds.map(async (photoId) => {
      const photo = await readOfflinePhoto(photoId);
      if (
        !photo ||
        photo.userId !== submission.userId ||
        photo.jobId !== submission.jobId
      ) {
        throw new Error(
          "A photo needed by this submission is missing from this device. Keep the draft and add the photo again.",
        );
      }
      if (photo.size <= 0 || photo.size > 5 * 1024 * 1024) {
        throw new Error(
          `${photo.fileName} is empty or exceeds the 5MB photo limit.`,
        );
      }
      return photo;
    }),
  );

  const storagePaths = photos.map((photo, index) => {
    const category = photo.category || submission.formType;
    const tag = photo.tag || category;
    const cleanTag = tag.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "photo";
    const fileName = `${category.toLowerCase()}_${cleanTag}_${submission.id}_${index}.jpg`;
    return `${verifiedJobId}/${category}/${submission.id}/${fileName}`;
  });

  await createPendingSubmission(submission.id, storagePaths);

  for (let index = 0; index < photos.length; index += 1) {
    const photo = photos[index];
    const category = photo.category || submission.formType;
    const tag = photo.tag || category;
    const cleanTag =
      tag.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "photo";
    const fileName = `${category.toLowerCase()}_${cleanTag}_${submission.id}_${index}.jpg`;
    const storagePath = storagePaths[index];
    if (Platform.OS === "web" && !(photo.blob instanceof Blob)) {
      throw new Error(`The saved photo ${photo.fileName} is missing its local image data. Your report remains queued; add the photo again and retry.`);
    }
    if (Platform.OS !== "web" && !photo.fileUri) {
      throw new Error(`The saved photo ${photo.fileName} is missing its local file. Your report remains queued; add the photo again and retry.`);
    }
    const bytes = Platform.OS === "web"
      ? new Uint8Array(await photo.blob!.arrayBuffer())
      : await new File(photo.fileUri!).bytes();

    const { error } = await supabase.storage
      .from("job_files")
      .upload(storagePath, bytes, {
        contentType: photo.mimeType || "image/jpeg",
        upsert: true,
      });

    if (error) {
      throw new Error(
        `Unable to upload ${photo.fileName}: ${error.message}`,
      );
    }

    attachments.push({
      file_name: fileName,
      file_path: storagePath,
      file_type: photo.mimeType || "image/jpeg",
      file_size: photo.size,
      category,
      file_tag: tag,
    });
  }

  await setPendingSubmissionStatus(submission.id, "committing");
  return attachments;
}
