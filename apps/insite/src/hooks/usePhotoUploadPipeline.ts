import { useState, useCallback } from "react";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useSupabase } from "./useSupabase";
import {
  createPendingSubmission,
  setPendingSubmissionStatus,
  clearPendingSubmission,
  cleanupKnownUncommittedSubmission,
  uploadTasksConcurrently,
} from "@/utils/submissionRecovery";
import type { PhotoInfo, AttachmentPayload } from "@/types/markout";
import { saveOfflinePhoto, readOfflinePhoto, removeOfflinePhoto } from "@/offline/photos";
import { Platform } from "react-native";

export type UploadablePhoto = PhotoInfo & {
  tag?: string;
};

export type SavedOfflinePhoto = UploadablePhoto & { offlineId: string };

export interface PhotoUploadOptions {
  category?: string;
  defaultTag?: string;
  filePrefix?: string;
  submissionId?: string;
  concurrency?: number;
}

export function usePhotoUploadPipeline() {
  const { supabase, user } = useSupabase();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({
    current: 0,
    total: 0,
  });

  const uploadPhotos = useCallback(
    async (
      jobId: number,
      subfolder: string,
      photos: UploadablePhoto[],
      options: PhotoUploadOptions = {},
    ): Promise<{ submissionId: string; attachments: AttachmentPayload[] }> => {
      const submissionId = options.submissionId ?? Crypto.randomUUID();
      const concurrency = options.concurrency ?? 3;
      const category = options.category ?? subfolder;
      const defaultTag = options.defaultTag ?? subfolder;
      const filePrefix = options.filePrefix ?? subfolder.toLowerCase();
      const safeJobId = String(jobId);

      const tasks = photos.map((photo, index) => {
        const tag = photo.tag || defaultTag;
        // Every image is re-encoded as JPEG below, regardless of its source type.
        const extension = "jpg";
        const cleanTag =
          tag.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "photo";
        const fileName = `${filePrefix}_${cleanTag}_${submissionId}_${index}.${extension}`;
        return {
          uri: photo.uri,
          mimeType: photo.mimeType,
          offlineId: photo.offlineId,
          tag,
          index,
          fileName,
          storagePath: `${safeJobId}/${subfolder}/${submissionId}/${fileName}`,
        };
      });

      setIsUploading(true);
      setUploadProgress({ current: 0, total: tasks.length });

      try {
        await createPendingSubmission(
          submissionId,
          tasks.map((task) => task.storagePath),
        );

        const attachments = await uploadTasksConcurrently(
          tasks,
          concurrency,
          async (task) => {
            let fileSize: number;
            let bytes: Uint8Array;

            if (task.offlineId) {
              const storedPhoto = await readOfflinePhoto(task.offlineId);
              if (
                !storedPhoto ||
                storedPhoto.userId !== user?.id ||
                storedPhoto.jobId !== jobId
              ) {
                throw new Error(
                  `Photo #${task.index + 1} is no longer available on this device.`,
                );
              }
              fileSize = storedPhoto.size;
              bytes = Platform.OS === "web" ? new Uint8Array(await storedPhoto.blob!.arrayBuffer()) : await new File(storedPhoto.fileUri!).bytes();
            } else {
              const context = ImageManipulator.manipulate(task.uri);
              context.resize({ width: 1280 });
              const image = await context.renderAsync();
              const manipResult = await image.saveAsync({
                compress: 0.7,
                format: SaveFormat.JPEG,
              });

              if (Platform.OS === "web") {
                const response = await fetch(manipResult.uri);

                if (!response.ok) {
                  throw new Error(
                    `Photo #${task.index + 1} could not be processed.`,
                  );
                }

                const blob = await response.blob();
                fileSize = blob.size;
                bytes = new Uint8Array(await blob.arrayBuffer());
              } else {
                const localFile = new File(manipResult.uri);
                fileSize = localFile.size;
                bytes = await localFile.bytes();
              }
            }

            if (!Number.isFinite(fileSize) || fileSize <= 0) {
              throw new Error(
                `Photo #${task.index + 1} is empty or unreadable.`,
              );
            }

            if (fileSize > 5 * 1024 * 1024) {
              throw new Error(
                `Photo #${task.index + 1} exceeds the 5MB size limit.`,
              );
            }

            const { error: uploadError } = await supabase.storage
              .from("job_files")
              .upload(task.storagePath, bytes, {
                contentType: "image/jpeg",
                upsert: false,
              });

            if (uploadError) {
              throw new Error(
                `Failed to upload photo for ${task.tag}: ${uploadError.message}`,
              );
            }

            setUploadProgress((previous) => ({
              ...previous,
              current: previous.current + 1,
            }));

            const attachment: AttachmentPayload = {
              file_name: task.fileName,
              file_path: task.storagePath,
              file_type: "image/jpeg",
              file_size: fileSize,
              category,
              file_tag: task.tag,
            };

            return attachment;
          },
        );

        await setPendingSubmissionStatus(submissionId, "committing");
        return { submissionId, attachments };
      } catch (error) {
        await cleanupKnownUncommittedSubmission(supabase, submissionId);
        throw error;
      } finally {
        setIsUploading(false);
      }
    },
    [supabase, user?.id],
  );


  const savePhotosOffline = useCallback(
    async (
      jobId: number,
      photos: UploadablePhoto[],
      options: PhotoUploadOptions = {},
    ): Promise<{ submissionId: string; photos: SavedOfflinePhoto[] }> => {
      if (!user?.id) {
        throw new Error("Sign in before saving photos for offline use.");
      }

      const submissionId = options.submissionId ?? Crypto.randomUUID();
      const category = options.category ?? "Report";
      const defaultTag = options.defaultTag ?? category;
      const filePrefix = options.filePrefix ?? category.toLowerCase();
      const savedPhotos: SavedOfflinePhoto[] = [];

      setIsUploading(true);
      setUploadProgress({ current: 0, total: photos.length });

      try {
        for (let index = 0; index < photos.length; index += 1) {
          const photo = photos[index];
          const tag = photo.tag || defaultTag;
          const cleanTag =
            tag.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "photo";
          const fileName = `${filePrefix}_${cleanTag}_${submissionId}_${index}.jpg`;

          let processedUri = photo.uri;
          if (Platform.OS === "web") {
            try {
              const context = ImageManipulator.manipulate(photo.uri);
              context.resize({ width: 1280 });
              const image = await context.renderAsync();
              const result = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
              processedUri = result.uri;
            } catch (error) {
              console.warn("Photo compression failed; saving the original local photo:", error);
            }
          } else {
            const context = ImageManipulator.manipulate(photo.uri);
            context.resize({ width: 1280 });
            const image = await context.renderAsync();
            const result = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
            processedUri = result.uri;
          }
          const offlineId = Crypto.randomUUID();
          let blob: Blob | undefined;
          let fileUri: string | undefined;
          let size = 0;
          if (Platform.OS === "web") {
            const response = await fetch(processedUri);
            if (!response.ok) throw new Error(`Photo #${index + 1} could not be read from local storage.`);
            blob = await response.blob();
            size = blob.size;
          } else {
            const directory = new Directory(Paths.document, "insite-offline-photos");
            directory.create({ idempotent: true, intermediates: true });
            const destination = new File(directory, fileName);
            if (destination.exists) destination.delete();
            new File(processedUri).copy(destination);
            fileUri = destination.uri;
            size = destination.size;
          }
          if (!Number.isFinite(size) || size <= 0) throw new Error(`Photo #${index + 1} is empty or unreadable.`);
          if (size > 5 * 1024 * 1024) {
            if (fileUri) { const savedFile = new File(fileUri); if (savedFile.exists) savedFile.delete(); }
            throw new Error(`Photo #${index + 1} exceeds the 5MB size limit.`);
          }
          await saveOfflinePhoto({
            id: offlineId, userId: user.id, jobId, blob, fileUri,
            mimeType: "image/jpeg", fileName, category, tag, size,
            createdAt: new Date().toISOString(),
          });
          savedPhotos.push({
            uri: Platform.OS === "web" ? URL.createObjectURL(blob!) : fileUri!,
            mimeType: "image/jpeg", tag, offlineId,
          });
          setUploadProgress({ current: index + 1, total: photos.length });
        }

        return { submissionId, photos: savedPhotos };
      } catch (error) {
        await Promise.all(
          savedPhotos.map(async (photo) => {
            await removeOfflinePhoto(photo.offlineId);
            if (Platform.OS === "web") URL.revokeObjectURL(photo.uri);
          }),
        );
        throw error;
      } finally {
        setIsUploading(false);
      }
    },
    [user?.id],
  );

  const restoreOfflinePhotos = useCallback(
    async (photoIds: string[]): Promise<SavedOfflinePhoto[]> => {
      if (!user?.id) {
        throw new Error("Sign in to restore saved photos.");
      }

      const restored = await Promise.all(
        photoIds.map(async (photoId) => {
          const photo = await readOfflinePhoto(photoId);
          if (!photo || photo.userId !== user.id) {
            throw new Error("A saved photo is missing from this device.");
          }

          return {
            uri: Platform.OS === "web" ? URL.createObjectURL(photo.blob!) : photo.fileUri!,
            mimeType: photo.mimeType,
            tag: photo.tag,
            offlineId: photo.id,
          };
        }),
      );

      return restored;
    },
    [user?.id],
  );

  const removeSavedOfflinePhoto = useCallback(async (photo: SavedOfflinePhoto) => {
    await removeOfflinePhoto(photo.offlineId);
    if (Platform.OS === "web" && photo.uri.startsWith("blob:")) {
      URL.revokeObjectURL(photo.uri);
    }
  }, []);

  const commitSuccess = useCallback(async (submissionId: string) => {
    try {
      await clearPendingSubmission(submissionId);
    } catch (error) {
      console.warn(
        "Report was submitted, but its local upload recovery record could not be cleared:",
        error,
      );
    }
  }, []);

  const rollbackSubmission = useCallback(
    async (submissionId: string) => {
      await cleanupKnownUncommittedSubmission(supabase, submissionId);
    },
    [supabase],
  );

  return {
    uploadPhotos,
    savePhotosOffline,
    restoreOfflinePhotos,
    removeSavedOfflinePhoto,
    commitSuccess,
    rollbackSubmission,
    isUploading,
    uploadProgress,
  };
}
