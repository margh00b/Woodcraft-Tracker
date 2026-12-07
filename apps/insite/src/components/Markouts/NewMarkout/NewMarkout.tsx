import { showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Alert,
  ActivityIndicator,
  ScrollView,
  TextInput,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import { useSupabase } from "@/hooks/useSupabase";
import { useJob } from "@/context/JobContext";
import { useJobHydration } from "@/hooks/useJobHydration";
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import { PhotoPickerModal } from "@/components/Common/PhotoPicker/PhotoPicker";
import { PhotoGrid } from "../PhotoGrid";
import { MarkoutNotes } from "../MarkoutNotes";
import {
  usePhotoUploadPipeline,
  type SavedOfflinePhoto,
} from "@/hooks/usePhotoUploadPipeline";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import type { PhotoInfo, AttachmentPayload } from "@/types/markout";
import { getErrorMessage } from "@/utils/installReports/photos";
import { getWebAPIUrl } from "@/utils/api";
import { useOfflineDraft } from "@/hooks/useOfflineDraft";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { enqueueOfflineSubmission } from "@/offline/submissions";
import { createOfflineDraftId } from "@/offline/drafts";
import { setPendingSubmissionStatus } from "@/utils/submissionRecovery";
import { generateUUID } from "@/utils/uuid";
import { showOfflineSaved } from "@/utils/showOfflineSaved";

interface MarkoutOfflineDraft {
  notes: string;
  sitesuperEmail: string;
  photoIds: string[];
  submissionId: string;
}

function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  return (
    error instanceof TypeError ||
    /failed to fetch|network|offline|connection|timed? ?out/i.test(message)
  );
}

export default function NewMarkout() {
  const router = useRouter();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const { supabase, user } = useSupabase();
  const { isOnline } = useNetworkStatus();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";

  const parsedJobId = params.jobId ? Number(params.jobId) : undefined;
  const validJobId =
    parsedJobId !== undefined && Number.isSafeInteger(parsedJobId) && parsedJobId !== 0
      ? parsedJobId
      : undefined;

  const { setSelectedJob } = useJob();
  const { selectedJob: hydratedJob, isLoadingJob } =
    useJobHydration(validJobId);
  const selectedJob = hydratedJob?.id === validJobId ? hydratedJob : null;

  const [notes, setNotes] = useState("");
  const [sitesuperEmail, setSitesuperEmail] = useState(
    selectedJob?.sales_orders?.sitesuper_email || "",
  );
  const [photos, setPhotos] = useState<SavedOfflinePhoto[]>([]);
  const [photoPickerTarget, setPhotoPickerTarget] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const initialDraftRef = useRef<MarkoutOfflineDraft>({
    notes: "",
    sitesuperEmail: selectedJob?.sales_orders?.sitesuper_email || "",
    photoIds: [],
    submissionId: generateUUID(),
  });

  const offlineDraft = useOfflineDraft<MarkoutOfflineDraft>({
    userId: user?.id,
    jobId: validJobId ?? selectedJob?.id,
    formType: "markouts",
    initialValue: initialDraftRef.current,
    enabled: !!user?.id,
  });

  const {
    uploadPhotos,
    savePhotosOffline,
    restoreOfflinePhotos,
    removeSavedOfflinePhoto,
    commitSuccess,
    rollbackSubmission,
    isUploading,
    uploadProgress,
  } = usePhotoUploadPipeline();

  const scrollViewRef = useRef<ScrollView>(null);
  const uploadedAttachmentsRef = useRef<AttachmentPayload[] | null>(null);
  const hasAppliedDraftRef = useRef(false);
  const skipFirstDraftSyncRef = useRef(true);

  useEffect(() => {
    if (
      !selectedJob ||
      !offlineDraft.isOfflineDraftEnabled ||
      offlineDraft.isRestoring ||
      hasAppliedDraftRef.current
    ) {
      return;
    }

    let cancelled = false;
    const restore = async () => {
      try {
        const restoredPhotos = await restoreOfflinePhotos(
          offlineDraft.draft.photoIds,
        ).catch((error) => {
          if (!cancelled) {
            Alert.alert(
              "Photos need attention",
              `Your markout details were restored, but some saved photos are unavailable. Please add those photos again. ${getErrorMessage(error)}`,
            );
          }
          return [];
        });
        if (cancelled) return;

        setNotes(offlineDraft.draft.notes);
        setSitesuperEmail(
          offlineDraft.draft.sitesuperEmail ||
            selectedJob.sales_orders?.sitesuper_email ||
            "",
        );
        setPhotos(restoredPhotos);
        hasAppliedDraftRef.current = true;
        skipFirstDraftSyncRef.current = true;
      } catch (error) {
        if (!cancelled) {
          console.error("Unable to restore markout draft:", error);
          setNotes(offlineDraft.draft.notes);
          setSitesuperEmail(offlineDraft.draft.sitesuperEmail);
          setPhotos([]);
          hasAppliedDraftRef.current = true;
          skipFirstDraftSyncRef.current = true;
        }
      }
    };

    void restore();
    return () => {
      cancelled = true;
    };
  }, [
    offlineDraft.isOfflineDraftEnabled,
    offlineDraft.isRestoring,
    offlineDraft.draft,
    restoreOfflinePhotos,
    selectedJob?.id,
    selectedJob?.sales_orders?.sitesuper_email,
  ]);

  useEffect(() => {
    if (!selectedJob || hasAppliedDraftRef.current) return;
    setSitesuperEmail(selectedJob.sales_orders?.sitesuper_email || "");
  }, [selectedJob?.id, selectedJob?.sales_orders?.sitesuper_email]);

  useEffect(() => {
    if (
      !offlineDraft.isOfflineDraftEnabled ||
      offlineDraft.isRestoring ||
      !hasAppliedDraftRef.current
    ) {
      return;
    }

    if (skipFirstDraftSyncRef.current) {
      skipFirstDraftSyncRef.current = false;
      return;
    }

    offlineDraft.setDraft((current) => ({
      ...current,
      notes,
      sitesuperEmail,
      photoIds: photos
        .map((photo) => photo.offlineId)
        .filter((id): id is string => !!id),
    }));
  }, [
    notes,
    sitesuperEmail,
    photos,
    offlineDraft.isOfflineDraftEnabled,
    offlineDraft.isRestoring,
    offlineDraft.setDraft,
  ]);

  const handleAddPhotos = useCallback(
    async (_target: string, newPhotos: PhotoInfo[]) => {
      if (!selectedJob) return;

      try {
        const saved = await savePhotosOffline(
          selectedJob.id,
          newPhotos.map((photo) => ({ ...photo, tag: "Markout" })),
          {
            category: "Markout",
            defaultTag: "Markout",
            filePrefix: "markout",
            submissionId: offlineDraft.draft.submissionId,
          },
        );
        const nextPhotos = [...photos, ...saved.photos];
        await offlineDraft.flushDraft({
          ...offlineDraft.draft,
          notes,
          sitesuperEmail,
          photoIds: nextPhotos
            .map((photo) => photo.offlineId)
            .filter((id): id is string => !!id),
        });
        setPhotos(nextPhotos);
      } catch (error) {
        Alert.alert("Unable to save photos", getErrorMessage(error));
      }
    },
    [
      selectedJob?.id,
      savePhotosOffline,
      offlineDraft.draft,
      offlineDraft.flushDraft,
      photos,
      notes,
      sitesuperEmail,
    ],
  );

  const handleRemovePhoto = useCallback(
    (photoIndex: number) => {
      const removed = photos[photoIndex];
      if (removed) {
        void removeSavedOfflinePhoto(removed).catch((error) =>
          console.warn("Unable to remove saved photo:", error),
        );
      }
      setPhotos((previous) =>
        previous.filter((_, index) => index !== photoIndex),
      );
    },
    [photos, removeSavedOfflinePhoto],
  );

  const handleSubmit = async () => {
    if (isSubmitting || isUploading) return;

    if (!selectedJob) {
      Alert.alert("Error", "Please select a valid job before submitting.");
      return;
    }

    if (photos.length === 0) {
      Alert.alert(
        "Photos Required",
        "Please upload at least one photo for this markout.",
      );
      return;
    }

    if (!user?.id) {
      Alert.alert(
        "Sign in required",
        "Sign in before submitting this markout.",
      );
      return;
    }

    const submissionId = offlineDraft.draft.submissionId || Crypto.randomUUID();
    const photoIds = photos
      .map((photo) => photo.offlineId)
      .filter((id): id is string => !!id);
    if (photoIds.length !== photos.length) {
      showOfflineSaved("Photos not saved", "One or more photos are not stored for offline use. Remove and add those photos again before saving the report.", () => {});
      return;
    }
    const draftSnapshot: MarkoutOfflineDraft = {
      notes,
      sitesuperEmail,
      photoIds,
      submissionId,
    };
    const submissionPayload = {
      notes: notes.trim() || null,
      sitesuperEmail: sitesuperEmail.trim() || null,
      submittedBy: username,
      jobNumber: selectedJob.job_number,
    };

    const saveForLater = async () => {
      await offlineDraft.flushDraft(draftSnapshot);
      await enqueueOfflineSubmission({
        id: submissionId,
        userId: user.id,
        jobId: selectedJob.id,
        formType: "markouts",
        payload: submissionPayload,
        photoIds,
        draftId: createOfflineDraftId(user.id, selectedJob.id, "markouts"),
        status: "pending",
        attempts: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      showOfflineSaved(
        "Saved on this device",
        "Your markout and photos are queued. They will be submitted when your connection returns.",
        () => router.back(),
      );
    };

    setIsSubmitting(true);
    let activeSubmissionId: string | null = submissionId;
    let rpcStarted = false;

    try {
      if (!isOnline || selectedJob.id < 0) {
        await saveForLater();
        return;
      }

      let attachments = uploadedAttachmentsRef.current;
      if (!attachments) {
        const upload = await uploadPhotos(
          selectedJob.id,
          "Markout",
          photos.map((photo) => ({ ...photo, tag: "Markout" })),
          {
            defaultTag: "Markout",
            category: "Markout",
            submissionId,
          },
        );
        attachments = upload.attachments;
        uploadedAttachmentsRef.current = attachments;
      }

      rpcStarted = true;
      const { data: markoutId, error: rpcError } = await supabase
        .schema("insite")
        .rpc("submit_markout", {
          p_job_id: selectedJob.id,
          p_details: { notes: submissionPayload.notes },
          p_sitesuper_email: submissionPayload.sitesuperEmail,
          p_submitted_by: username,
          p_idempotency_key: submissionId,
          p_attachments: attachments,
        });

      if (rpcError) throw rpcError;
      if (markoutId == null) {
        throw new Error("Markout was not confirmed by the server.");
      }

      setSelectedJob({
        ...selectedJob,
        sales_orders: selectedJob.sales_orders
          ? {
              ...selectedJob.sales_orders,
              sitesuper_email: sitesuperEmail.trim() || null,
            }
          : selectedJob.sales_orders,
      });

      await commitSuccess(submissionId);
      await Promise.all(
        photos.map((photo) =>
          removeSavedOfflinePhoto(photo).catch((cleanupError) =>
            console.warn(
              "Markout was submitted, but a local photo could not be removed:",
              cleanupError,
            ),
          ),
        ),
      );
      await offlineDraft.discardDraft();
      activeSubmissionId = null;
      uploadedAttachmentsRef.current = null;
      invalidateFormDetailsCache(selectedJob.id, "markouts");

      let emailWarning: string | null = null;

      try {
        let {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session) {
          throw new Error("Your session has expired. Please sign in again.");
        }

        const isExpiring =
          !session.expires_at ||
          session.expires_at * 1000 <= Date.now() + 60_000;

        if (isExpiring) {
          const { data, error } = await supabase.auth.refreshSession();
          if (error || !data.session) {
            throw new Error("Your session has expired. Please sign in again.");
          }
          session = data.session;
        }

        const response = await fetch(`${getWebAPIUrl()}/api/emails/markouts`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            markoutId,
            sitesuperEmail: sitesuperEmail.trim() || null,
          }),
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Email could not be sent.");
        }
      } catch (error) {
        emailWarning =
          error instanceof Error ? error.message : "Email could not be sent.";
        console.error("Markout email notification failed:", error);
      }

      showSuccessAndGoBack(
        router,
        emailWarning
          ? `Markout was submitted successfully, but the email could not be sent.\n\n${emailWarning}`
          : "Markout Submitted! Email has been sent to Site Super and Designer",
      );
    } catch (error) {
      if (activeSubmissionId && !rpcStarted) {
        await rollbackSubmission(activeSubmissionId);
      } else if (activeSubmissionId && rpcStarted) {
        await setPendingSubmissionStatus(activeSubmissionId, "unknown").catch(
          (recoveryError) =>
            console.warn(
              "Unable to mark markout upload for recovery:",
              recoveryError,
            ),
        );
      }

      if (isNetworkFailure(error)) {
        try {
          await saveForLater();
          return;
        } catch (queueError) {
          console.warn("Unable to queue markout:", queueError);
        }
      }

      Alert.alert("Submission Failed", getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBusy = isSubmitting || isUploading || offlineDraft.isRestoring;

  if (isLoadingJob) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F8F7FC]">
        <ActivityIndicator size="large" color="#5141A5" />
        <Text className="mt-3 text-sm text-[#85849A]">Loading job...</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F8F7FC]">
      <View className="flex-row items-center justify-between border-b border-[#E9E6F3] bg-white px-5 py-4">
        <Pressable
          className="rounded-xl border border-[#E4DFFF] bg-[#F5F2FF] px-3 py-2"
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/");
            }
          }}
          disabled={isBusy}
        >
          <Text className="font-semibold text-[#5141A5]">← Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-[#211A48]">New Markout</Text>
        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef}>
        <View className="mb-4 flex-row items-center justify-between rounded-xl border border-[#E9E6F3] bg-white px-4 py-3">
          <Text className="text-xs font-semibold text-[#49475F]">
            {offlineDraft.isRestoring
              ? "Restoring your draft..."
              : offlineDraft.saveState === "error"
                ? "Draft could not be saved"
                : offlineDraft.saveState === "saving"
                  ? "Saving on this device..."
                  : "Draft autosave is ready"}
          </Text>
          <Text className="text-[10px] font-bold uppercase tracking-wide text-[#85849A]">
            {isOnline ? "Online" : "Offline"}
          </Text>
        </View>

        <View className="mb-5 rounded-2xl border border-[#E9E6F3] bg-white p-4 shadow-sm">
          <View className="mb-5 flex-row items-center justify-between">
            <Text className="text-xs font-bold uppercase tracking-[1.5px] text-[#85849A]">
              Markout Photos
            </Text>
            <Text className="text-xs font-semibold text-[#85849A]">
              {photos.length} photo{photos.length === 1 ? "" : "s"}
            </Text>
            <Pressable
              onPress={() => {
                photos.forEach(
                  (photo) =>
                    void removeSavedOfflinePhoto(photo).catch((error) =>
                      console.warn("Unable to remove saved photo:", error),
                    ),
                );
                setPhotos([]);
              }}
              hitSlop={8}
              className="px-2 active:bg-rose-50"
              disabled={isBusy}
            >
              <Text className="text-sm font-semibold text-rose-600">
                Remove All
              </Text>
            </Pressable>
          </View>

          <PhotoGrid
            photos={photos}
            onAdd={() => setPhotoPickerTarget("markout")}
            onRemove={handleRemovePhoto}
            disabled={isBusy}
          />
        </View>

        <MarkoutNotes value={notes} onChange={setNotes} disabled={isBusy} />

        <View className="mb-5 rounded-2xl border border-[#E9E6F3] bg-white p-4 shadow-sm">
          <Text className="mb-2 text-xs font-bold uppercase tracking-[1.5px] text-[#85849A]">
            Site Supervisor Email
          </Text>
          <Text className="mb-3 text-xs text-[#85849A]">
            If left blank, the site supervisor will not receive an email.
          </Text>

          <TextInput
            className="rounded-xl border border-[#E9E6F3] bg-[#F8F7FC] p-3 text-sm text-[#211A48]"
            placeholder="Site supervisor email..."
            placeholderTextColor="#A6A3BB"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isBusy}
            value={sitesuperEmail}
            onChangeText={setSitesuperEmail}
          />
        </View>

        <Pressable
          className={`mt-2 w-full items-center justify-center rounded-xl py-4 shadow-sm ${
            isBusy ? "bg-[#A6A0D4]" : "bg-[#5141A5] active:bg-[#403285]"
          }`}
          onPress={handleSubmit}
          disabled={isBusy}
        >
          {isBusy ? (
            <View className="flex-row items-center">
              <ActivityIndicator color="#ffffff" size="small" />
              <Text className="ml-2 text-base font-bold text-white">
                {isUploading
                  ? `Processing photos (${uploadProgress.current}/${uploadProgress.total})...`
                  : "Saving markout..."}
              </Text>
            </View>
          ) : (
            <Text className="text-base font-bold text-white">
              {isOnline ? "Submit Markout" : "Save for Later"}
            </Text>
          )}
        </Pressable>
      </KeyboardAwareContainer>

      <PhotoPickerModal
        target={photoPickerTarget}
        onClose={() => setPhotoPickerTarget(null)}
        onAddPhotos={handleAddPhotos}
        openings={[{ id: "markout", label: "Markout" }]}
      />
    </View>
  );
}
