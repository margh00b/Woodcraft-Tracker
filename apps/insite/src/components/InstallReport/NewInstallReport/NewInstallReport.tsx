import { showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Alert,
  ActivityIndicator,
  ScrollView,
  Platform,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";

import * as Crypto from "expo-crypto";

import { useSupabase } from "@/hooks/useSupabase";
import { useJobHydration } from "@/hooks/useJobHydration";
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import {
  InstallationChecklist,
  InstallationNotes,
  OpeningCard,
  PhotoGrid,
  CustomOpeningModal,
  PhotoPickerModal,
} from "@/components/InstallReport";
import {
  clearPendingSubmission,
  recoverOrphanedUploads,
  setPendingSubmissionStatus,
  cleanupKnownUncommittedSubmission,
} from "@/utils/submissionRecovery";
import { usePhotoUploadPipeline } from "@/hooks/usePhotoUploadPipeline";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import {
  DEFAULT_OPENINGS,
  INITIAL_CHECKLIST,
  type ChecklistKey,
  type ChecklistState,
  type OpeningEntry,
  type PhotoInfo,
  type AttachmentPayload,
} from "@/types/installReport";
import {
  getErrorMessage,
  validateMandatoryOpenings,
} from "@/utils/installReports/photos";
import { getWebAPIUrl } from "@/utils/api";
import { useOfflineDraft } from "@/hooks/useOfflineDraft";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { enqueueOfflineSubmission } from "@/offline/submissions";
import { createOfflineDraftId } from "@/offline/drafts";
import { removeOfflinePhoto } from "@/offline/photos";

interface InstallOfflineDraft {
  checklist: ChecklistState;
  notes: string;
  openings: Array<Omit<OpeningEntry, "photos"> & { photoIds: string[] }>;
  genericPhotoIds: string[];
  submissionId: string;
}

function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return true;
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

function showInstallReportAlert(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    return;
  }

  Alert.alert(title, message);
}

export default function NewInstallReport() {
  const router = useRouter();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const { supabase, user } = useSupabase();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";

  const parsedJobId = params.jobId ? Number(params.jobId) : undefined;

  const validJobId =
    parsedJobId !== undefined && Number.isSafeInteger(parsedJobId) && parsedJobId !== 0
      ? parsedJobId
      : undefined;

  const { selectedJob, isLoadingJob } = useJobHydration(validJobId);
  const { isOnline } = useNetworkStatus();

  const initialDraftRef = useRef<InstallOfflineDraft>({
    checklist: INITIAL_CHECKLIST,
    notes: "",
    openings: DEFAULT_OPENINGS.map((opening) => ({
      ...opening,
      photoIds: [],
    })),
    genericPhotoIds: [],
    submissionId: Crypto.randomUUID(),
  });
  const offlineDraft = useOfflineDraft<InstallOfflineDraft>({
    userId: user?.id,
    jobId: validJobId ?? selectedJob?.id,
    formType: "install_reports",
    initialValue: initialDraftRef.current,
    enabled: !!user?.id,
  });

  const [checklist, setChecklist] = useState<ChecklistState>(INITIAL_CHECKLIST);
  const [notes, setNotes] = useState("");
  const [openings, setOpenings] = useState<OpeningEntry[]>(DEFAULT_OPENINGS);
  const [genericPhotos, setGenericPhotos] = useState<PhotoInfo[]>([]);
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [photoPickerTarget, setPhotoPickerTarget] = useState<
    string | "generic" | null
  >(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const {
    uploadPhotos,
    savePhotosOffline,
    restoreOfflinePhotos,
    isUploading,
    uploadProgress,
  } = usePhotoUploadPipeline();

  const scrollViewRef = useRef<ScrollView>(null);
  const hasAppliedDraftRef = useRef(false);
  const skipFirstDraftSyncRef = useRef(true);
  const recoveryStarted = useRef(false);
  const submissionIdRef = useRef<string | null>(null);
  const uploadedAttachmentsRef = useRef<AttachmentPayload[] | null>(null);

  useEffect(() => {
    if (
      !offlineDraft.isOfflineDraftEnabled ||
      offlineDraft.isRestoring ||
      hasAppliedDraftRef.current
    ) {
      return;
    }

    let cancelled = false;
    const restore = async () => {
      try {
        const photoIds = [
          ...offlineDraft.draft.openings.flatMap((opening) => opening.photoIds),
          ...offlineDraft.draft.genericPhotoIds,
        ];
        const restoredPhotos = await restoreOfflinePhotos(photoIds).catch(
          (error) => {
            if (!cancelled) {
              Alert.alert(
                "Photos need attention",
                `Your report details were restored, but some saved photos are unavailable. Please add those photos again. ${getErrorMessage(error)}`,
              );
            }
            return [];
          },
        );
        if (cancelled) return;

        const photoById = new Map(
          restoredPhotos.map((photo) => [photo.offlineId, photo]),
        );
        setChecklist(offlineDraft.draft.checklist);
        setNotes(offlineDraft.draft.notes);
        setOpenings(
          offlineDraft.draft.openings.map(({ photoIds: ids, ...opening }) => ({
            ...opening,
            photos: ids
              .map((id) => photoById.get(id))
              .filter(
                (photo): photo is (typeof restoredPhotos)[number] => !!photo,
              ),
          })),
        );
        setGenericPhotos(
          offlineDraft.draft.genericPhotoIds
            .map((id) => photoById.get(id))
            .filter(
              (photo): photo is (typeof restoredPhotos)[number] => !!photo,
            ),
        );
        hasAppliedDraftRef.current = true;
        skipFirstDraftSyncRef.current = true;
      } catch (error) {
        if (!cancelled) {
          console.error("Unable to restore installation draft:", error);
          hasAppliedDraftRef.current = true;
          setChecklist(offlineDraft.draft.checklist);
          setNotes(offlineDraft.draft.notes);
          setOpenings(
            offlineDraft.draft.openings.map(
              ({ photoIds: _photoIds, ...opening }) => ({
                ...opening,
                photos: [],
              }),
            ),
          );
          setGenericPhotos([]);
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
  ]);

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

    offlineDraft.setDraft({
      checklist,
      notes,
      openings: openings.map(({ photos, ...opening }) => ({
        ...opening,
        photoIds: photos
          .map((photo) => photo.offlineId)
          .filter((id): id is string => !!id),
      })),
      genericPhotoIds: genericPhotos
        .map((photo) => photo.offlineId)
        .filter((id): id is string => !!id),
      submissionId: offlineDraft.draft.submissionId,
    });
  }, [
    checklist,
    notes,
    openings,
    genericPhotos,
    offlineDraft.isOfflineDraftEnabled,
    offlineDraft.isRestoring,
    offlineDraft.draft.submissionId,
    offlineDraft.setDraft,
  ]);

  useEffect(() => {
    if (recoveryStarted.current || !isOnline) return;

    recoveryStarted.current = true;

    recoverOrphanedUploads(supabase).catch((error) => {
      console.warn("Install report recovery could not complete:", error);
      recoveryStarted.current = false;
    });
  }, [supabase, isOnline]);

  const toggleChecklist = (key: ChecklistKey) => {
    setChecklist((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  };

  const updateMeasurement = (id: string, value: string) => {
    setOpenings((previous) =>
      previous.map((opening) =>
        opening.id === id ? { ...opening, measurement: value } : opening,
      ),
    );
  };

  const removeLocalPhoto = (photo: PhotoInfo) => {
    if (photo.offlineId) {
      void removeOfflinePhoto(photo.offlineId).catch((error) =>
        console.warn("Unable to remove saved installation photo:", error),
      );
    }
    if (Platform.OS === "web" && photo.uri.startsWith("blob:")) {
      URL.revokeObjectURL(photo.uri);
    }
  };

  const appendPhotos = useCallback(
    async (targetId: string, newPhotos: PhotoInfo[]) => {
      if (!selectedJob) return;

      const opening = openings.find((item) => item.id === targetId);
      const tag =
        targetId === "generic"
          ? "General Installation"
          : (opening?.tag ?? "Installation");

      try {
        const saved = await savePhotosOffline(
          selectedJob.id,
          newPhotos.map((photo) => ({ ...photo, tag })),
          {
            category: "Installation",
            defaultTag: tag,
            filePrefix: "installation",
            submissionId: offlineDraft.draft.submissionId,
          },
        );

        if (targetId === "generic") {
          const nextGenericPhotos = [...genericPhotos, ...saved.photos];
          await offlineDraft.flushDraft({
            checklist,
            notes,
            openings: openings.map(({ photos: openingPhotos, ...item }) => ({
              ...item,
              photoIds: openingPhotos
                .map((photo) => photo.offlineId)
                .filter((id): id is string => !!id),
            })),
            genericPhotoIds: nextGenericPhotos
              .map((photo) => photo.offlineId)
              .filter((id): id is string => !!id),
            submissionId: offlineDraft.draft.submissionId,
          });
          setGenericPhotos(nextGenericPhotos);
          return;
        }

        const nextOpenings = openings.map((item) =>
          item.id === targetId
            ? { ...item, photos: [...item.photos, ...saved.photos] }
            : item,
        );
        await offlineDraft.flushDraft({
          checklist,
          notes,
          openings: nextOpenings.map(({ photos: openingPhotos, ...item }) => ({
            ...item,
            photoIds: openingPhotos
              .map((photo) => photo.offlineId)
              .filter((id): id is string => !!id),
          })),
          genericPhotoIds: genericPhotos
            .map((photo) => photo.offlineId)
            .filter((id): id is string => !!id),
          submissionId: offlineDraft.draft.submissionId,
        });
        setOpenings(nextOpenings);
      } catch (error) {
        showInstallReportAlert("Unable to save photos", getErrorMessage(error));
      }
    },
    [
      selectedJob?.id,
      openings,
      genericPhotos,
      checklist,
      notes,
      savePhotosOffline,
      offlineDraft.draft.submissionId,
      offlineDraft.flushDraft,
    ],
  );

  const handleRemovePhoto = (targetId: string, photoIndex: number) => {
    if (targetId === "generic") {
      const removed = genericPhotos[photoIndex];
      if (removed) removeLocalPhoto(removed);
      setGenericPhotos((previous) =>
        previous.filter((_, index) => index !== photoIndex),
      );
      return;
    }

    const opening = openings.find((item) => item.id === targetId);
    const removed = opening?.photos[photoIndex];
    if (removed) removeLocalPhoto(removed);

    setOpenings((previous) =>
      previous.map((item) =>
        item.id === targetId
          ? {
              ...item,
              photos: item.photos.filter((_, index) => index !== photoIndex),
            }
          : item,
      ),
    );
  };
  const toggleOpeningNotApplicable = (id: string) => {
    const opening = openings.find((item) => item.id === id);
    const turningOn = opening ? !opening.isNotApplicable : false;

    if (turningOn) opening?.photos.forEach(removeLocalPhoto);

    setOpenings((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              ...item,
              isNotApplicable: !item.isNotApplicable,
              photos: turningOn ? [] : item.photos,
            }
          : item,
      ),
    );
  };
  const addCustomOpening = (label: string) => {
    setOpenings((previous) => [
      ...previous,
      {
        id: Crypto.randomUUID(),
        label,
        tag: label,
        measurement: "",
        photos: [],
        isMandatory: false,
        isNotApplicable: false,
      },
    ]);

    setCustomModalVisible(false);
  };

  const removeCustomOpening = (id: string) => {
    const removeOpening = () => {
      openings
        .find((opening) => opening.id === id)
        ?.photos.forEach(removeLocalPhoto);
      setOpenings((previous) =>
        previous.filter((opening) => opening.id !== id),
      );
    };

    if (Platform.OS === "web") {
      if (
        typeof window !== "undefined" &&
        window.confirm("Remove this opening?")
      ) {
        removeOpening();
      }
      return;
    }

    Alert.alert(
      "Remove Opening",
      "Are you sure you want to remove this opening?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: removeOpening },
      ],
    );
  };

  const handleSubmit = async () => {
    if (isSubmitting || offlineDraft.isRestoring) return;

    if (!selectedJob) {
      showInstallReportAlert(
        "Error",
        "Please select a valid job on the dashboard.",
      );
      return;
    }
    if (!user?.id) {
      showInstallReportAlert(
        "Sign in required",
        "Sign in before submitting this report.",
      );
      return;
    }

    const invalidOpenings = validateMandatoryOpenings(openings);
    if (invalidOpenings.length > 0) {
      showInstallReportAlert(
        "Missing Information",
        `Please provide a numeric measurement and at least one photo for:\n\n• ${invalidOpenings.join("\n• ")}`,
      );
      return;
    }

    const rawTasks = [
      ...openings
        .filter((opening) => !opening.isNotApplicable)
        .flatMap((opening) =>
          opening.photos.map((photo) => ({ ...photo, tag: opening.tag })),
        ),
      ...genericPhotos.map((photo) => ({
        ...photo,
        tag: "General Installation",
      })),
    ];

    const measurements = openings.reduce<Record<string, string>>(
      (result, opening) => {
        if (!opening.isNotApplicable) {
          result[opening.tag] = opening.measurement.trim();
        }
        return result;
      },
      {},
    );
    const notApplicableOpenings = openings
      .filter((opening) => opening.isNotApplicable)
      .map((opening) => opening.tag);
    const details = {
      ...checklist,
      notes: notes.trim() || null,
      measurements,
      notApplicableOpenings,
    };

    const submissionId =
      offlineDraft.draft.submissionId ||
      submissionIdRef.current ||
      Crypto.randomUUID();
    submissionIdRef.current = submissionId;

    const photoIds = rawTasks
      .map((photo) => photo.offlineId)
      .filter((id): id is string => !!id);
    if (photoIds.length !== rawTasks.length) {
      showInstallReportAlert("Photos not saved", "One or more photos are not stored for offline use. Remove and add those photos again before saving the report.");
      return;
    }
    const draftSnapshot: InstallOfflineDraft = {
      checklist,
      notes,
      openings: openings.map(({ photos, ...opening }) => ({
        ...opening,
        photoIds: photos
          .map((photo) => photo.offlineId)
          .filter((id): id is string => !!id),
      })),
      genericPhotoIds: genericPhotos
        .map((photo) => photo.offlineId)
        .filter((id): id is string => !!id),
      submissionId,
    };

    const saveForLater = async () => {
      await offlineDraft.flushDraft(draftSnapshot);
      await enqueueOfflineSubmission({
        id: submissionId,
        userId: user.id,
        jobId: selectedJob.id,
        formType: "install_reports",
        payload: {
          details,
          submittedBy: username,
          jobNumber: selectedJob.job_number,
        },
        photoIds,
        draftId: createOfflineDraftId(
          user.id,
          selectedJob.id,
          "install_reports",
        ),
        status: "pending",
        attempts: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      showInstallReportAlert(
        "Saved on this device",
        "Your installation report and photos are queued. They will be submitted when your connection returns.",
      );
      router.back();
    };

    let rpcStarted = false;
    setIsSubmitting(true);

    try {
      if (!isOnline || selectedJob.id < 0) {
        await saveForLater();
        return;
      }

      let attachments = uploadedAttachmentsRef.current;
      if (!attachments) {
        const upload = await uploadPhotos(
          selectedJob.id,
          "Installation",
          rawTasks,
          {
            category: "Installation",
            defaultTag: "Installation",
            filePrefix: "installation",
            submissionId,
            concurrency: 3,
          },
        );
        attachments = upload.attachments;
        uploadedAttachmentsRef.current = attachments;
      }

      rpcStarted = true;
      const { data: reportId, error: rpcError } = await supabase
        .schema("insite")
        .rpc("submit_install_report", {
          p_job_id: selectedJob.id,
          p_details: details,
          p_submitted_by: username,
          p_idempotency_key: submissionId,
          p_attachments: attachments,
        });

      if (rpcError) {
        await setPendingSubmissionStatus(submissionId, "unknown");
        throw rpcError;
      }
      if (reportId == null) {
        await setPendingSubmissionStatus(submissionId, "unknown");
        throw new Error("The server returned no installation report ID.");
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.access_token) {
          void fetch(`${getWebAPIUrl()}/api/emails/installReport`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              reportId: String(reportId),
              jobId: String(selectedJob.id),
              jobNumber: String(selectedJob.job_number),
            }),
          }).catch((emailError) =>
            console.warn("Background installation email failed:", emailError),
          );
        }
      } catch (emailError) {
        console.warn(
          "Could not construct installation email request:",
          emailError,
        );
      }

      await clearPendingSubmission(submissionId).catch((cleanupError) =>
        console.warn(
          "Installation report saved, but upload recovery cleanup failed:",
          cleanupError,
        ),
      );
      for (const photo of [
        ...genericPhotos,
        ...openings.flatMap((opening) => opening.photos),
      ]) {
        removeLocalPhoto(photo);
      }
      await offlineDraft.discardDraft();
      submissionIdRef.current = null;
      uploadedAttachmentsRef.current = null;
      invalidateFormDetailsCache(selectedJob.id, "install_reports");

      showSuccessAndGoBack(
        router,
        `Installation report #${reportId} was saved with ${rawTasks.length} photo(s).`,
      );
    } catch (error) {
      if (!rpcStarted) {
        try {
          await cleanupKnownUncommittedSubmission(supabase, submissionId);
        } catch (cleanupError) {
          console.warn(
            "Installation upload cleanup could not be verified:",
            cleanupError,
          );
        }
      } else {
        await setPendingSubmissionStatus(submissionId, "unknown").catch(
          (recoveryError) =>
            console.warn(
              "Installation upload recovery status could not be updated:",
              recoveryError,
            ),
        );
      }

      if (isNetworkFailure(error)) {
        try {
          await saveForLater();
          return;
        } catch (queueError) {
          console.warn("Unable to queue installation report:", queueError);
        }
      }

      showInstallReportAlert("Submission Failed", getErrorMessage(error));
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
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E9E6F3]">
        <Pressable
          className="px-3 py-1.5 rounded-lg bg-[#F1EEFF] border border-[#E9E6F3]"
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/");
            }
          }}
          disabled={isBusy}
        >
          <Text className="text-[#5141A5] font-medium text-md">← Back</Text>
        </Pressable>

        <Text className="text-lg font-bold text-[#211A48]">
          New Install Report
        </Text>

        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef} enabled={!customModalVisible}>
        <View className="mb-4 flex-row items-center justify-between rounded-xl border border-[#E9E6F3] bg-white px-4 py-3">
          <View className="flex-1 flex-row items-center gap-2">
            <View
              className={`h-2 w-2 rounded-full ${
                offlineDraft.saveState === "error"
                  ? "bg-rose-500"
                  : offlineDraft.saveState === "saving"
                    ? "bg-[#927AF2]"
                    : "bg-emerald-500"
              }`}
            />
            <Text className="text-xs font-semibold text-[#49475F]">
              {offlineDraft.isRestoring
                ? "Restoring your draft..."
                : offlineDraft.saveState === "error"
                  ? "Draft could not be saved"
                  : offlineDraft.saveState === "saving"
                    ? "Saving on this device..."
                    : "Draft autosave is ready"}
            </Text>
          </View>
          <Text className="ml-2 text-[10px] font-bold uppercase tracking-wide text-[#85849A]">
            {isOnline ? "Online" : "Offline"}
          </Text>
        </View>
        {!selectedJob ? (
          <View className="bg-amber-50 border border-amber-200 p-4 rounded-xl mb-5 shadow-sm">
            <Text className="text-sm font-bold text-amber-800 mb-1">
              No Job Selected
            </Text>

            <Text className="text-sm text-amber-700">
              Please return to the dashboard and select a job before creating a
              report.
            </Text>

            <Pressable
              className="bg-amber-600 py-2 px-3 rounded-lg self-start mt-3"
              onPress={() => router.back()}
            >
              <Text className="text-xs font-semibold text-white">
                ← Return to Dashboard
              </Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <InstallationChecklist
              value={checklist}
              onChange={toggleChecklist}
            />

            <InstallationNotes value={notes} onChange={setNotes} />

            <View className="mb-2">
              <View className="flex-row justify-between items-center mb-3 px-1">
                <Text className="text-md font-semibold text-[#85849A] uppercase">
                  Openings & Measurements
                </Text>

                <Text className="text-xs font-bold text-rose-500">
                  * Required
                </Text>
              </View>

              {openings.map((opening) => (
                <OpeningCard
                  key={opening.id}
                  opening={opening}
                  onMeasurementChange={(value) =>
                    updateMeasurement(opening.id, value)
                  }
                  onAddPhotos={() => setPhotoPickerTarget(opening.id)}
                  onRemovePhoto={(index) =>
                    handleRemovePhoto(opening.id, index)
                  }
                  onRemoveOpening={
                    DEFAULT_OPENINGS.some((item) => item.id === opening.id)
                      ? undefined
                      : () => removeCustomOpening(opening.id)
                  }
                  disabled={isBusy}
                  isNotApplicable={opening.isNotApplicable}
                  onToggleNotApplicable={() =>
                    toggleOpeningNotApplicable(opening.id)
                  }
                />
              ))}

              <Pressable
                onPress={() => setCustomModalVisible(true)}
                disabled={isBusy}
                className="bg-[#F5F2FF] border border-[#D5C9FF] p-3 rounded-lg items-center mb-6"
              >
                <Text className="text-[#5141A5] font-bold text-sm">
                  + Add Opening / Area
                </Text>
              </Pressable>
            </View>

            <View className="bg-white p-4 rounded-xl border border-[#E9E6F3] mb-5 shadow-sm">
              <Text className="text-md font-semibold text-[#85849A] uppercase mb-3">
                Installation Photos
              </Text>

              <Text className="text-xs text-[#85849A] mb-3">
                Upload overall site conditions, completed overviews, or extra
                context photos here.
              </Text>

              <PhotoGrid
                photos={genericPhotos}
                onAdd={() => setPhotoPickerTarget("generic")}
                onRemove={(index) => handleRemovePhoto("generic", index)}
                disabled={isBusy}
              />
            </View>

            {isUploading && uploadProgress.total > 0 && (
              <Text className="text-xs text-[#85849A] text-center mb-3">
                Uploaded {uploadProgress.current} of {uploadProgress.total}{" "}
                photos
              </Text>
            )}

            <Pressable
              className={`p-4 rounded-xl items-center mb-6 ${
                !isBusy ? "bg-[#5141A5] active:bg-[#403285]" : "bg-[#A6A0D4]"
              }`}
              disabled={isBusy}
              onPress={() => void handleSubmit()}
            >
              {isBusy ? (
                <View className="flex-row items-center gap-2">
                  <ActivityIndicator color="#ffffff" size="small" />
                  <Text className="text-white font-semibold">
                    {isUploading
                      ? `Processing photos (${uploadProgress.current}/${uploadProgress.total})...`
                      : offlineDraft.isRestoring
                        ? "Restoring draft..."
                        : "Saving report..."}
                  </Text>
                </View>
              ) : (
                <Text className="text-white font-bold text-lg">
                  {isOnline ? "Submit Final Report" : "Save for Later"}
                </Text>
              )}
            </Pressable>
          </View>
        )}
      </KeyboardAwareContainer>

      <CustomOpeningModal
        visible={customModalVisible}
        onClose={() => setCustomModalVisible(false)}
        onAdd={addCustomOpening}
      />

      <PhotoPickerModal
        target={photoPickerTarget}
        onClose={() => setPhotoPickerTarget(null)}
        openings={openings}
        onAddPhotos={appendPhotos}
      />
    </View>
  );
}
