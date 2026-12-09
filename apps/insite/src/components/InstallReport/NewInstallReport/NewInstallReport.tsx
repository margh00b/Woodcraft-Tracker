import { goBackOrDashboard, showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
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
} from "@/types/installReport";
import {
  getErrorMessage,
  validateMandatoryOpenings,
} from "@/utils/installReports/photos";
import { getWebAPIUrl } from "@/utils/api";
import { useReportDraft } from "@/hooks/useReportDraft";
import { ReportDraftControls } from "@/components/Common/ReportDraftControls";

function showInstallReportAlert(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    return;
  }

  Alert.alert(title, message);
}

export default function NewInstallReport() {
  const router = useRouter();
  const params = useLocalSearchParams<{ jobId?: string; returnTo?: string }>();
  const { supabase, user } = useSupabase();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";

  const parsedJobId = params.jobId ? Number(params.jobId) : undefined;

  const validJobId =
    parsedJobId !== undefined && Number.isFinite(parsedJobId) && parsedJobId > 0
      ? parsedJobId
      : undefined;

  const { selectedJob, isLoadingJob } = useJobHydration(validJobId);

  const [checklist, setChecklist] = useState<ChecklistState>(INITIAL_CHECKLIST);
  const [notes, setNotes] = useState("");
  const [openings, setOpenings] = useState<OpeningEntry[]>(DEFAULT_OPENINGS);
  const [genericPhotos, setGenericPhotos] = useState<PhotoInfo[]>([]);
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [photoPickerTarget, setPhotoPickerTarget] = useState<
    string | "generic" | null
  >(null);
  const restoreDraft = useCallback((saved: {
    checklist: ChecklistState;
    notes: string;
    openings: OpeningEntry[];
    genericPhotos: PhotoInfo[];
  }) => {
    setChecklist(saved.checklist);
    setNotes(saved.notes);
    setOpenings(saved.openings);
    setGenericPhotos(saved.genericPhotos);
  }, []);
  const reportDraft = useReportDraft({
    userId: user?.id,
    jobId: validJobId,
    reportType: "install_reports",
    value: { checklist, notes, openings, genericPhotos },
    onRestore: restoreDraft,
    enabled: !!validJobId,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { uploadPhotos, isUploading, uploadProgress } =
    usePhotoUploadPipeline();

  const scrollViewRef = useRef<ScrollView>(null);
  const recoveryStarted = useRef(false);
  const submissionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (recoveryStarted.current) return;

    recoveryStarted.current = true;

    recoverOrphanedUploads(supabase).catch((error) => {
      console.warn("Install report recovery could not complete:", error);
    });
  }, [supabase]);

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

  const appendPhotos = useCallback(
    (targetId: string, newPhotos: PhotoInfo[]) => {
      if (targetId === "generic") {
        setGenericPhotos((previous) => [...previous, ...newPhotos]);
        return;
      }

      setOpenings((previous) =>
        previous.map((opening) =>
          opening.id === targetId
            ? {
                ...opening,
                photos: [...opening.photos, ...newPhotos],
              }
            : opening,
        ),
      );
    },
    [],
  );

  const handleRemovePhoto = (targetId: string, photoIndex: number) => {
    if (targetId === "generic") {
      setGenericPhotos((previous) =>
        previous.filter((_, index) => index !== photoIndex),
      );
      return;
    }

    setOpenings((previous) =>
      previous.map((opening) =>
        opening.id === targetId
          ? {
              ...opening,
              photos: opening.photos.filter((_, index) => index !== photoIndex),
            }
          : opening,
      ),
    );
  };
  const toggleOpeningNotApplicable = useCallback((id: string) => {
    setOpenings((previous) =>
      previous.map((opening) =>
        opening.id === id
          ? {
              ...opening,
              isNotApplicable: !opening.isNotApplicable,
            }
          : opening,
      ),
    );
  }, []);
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
    const removeOpening = () =>
      setOpenings((previous) =>
        previous.filter((opening) => opening.id !== id),
      );

    if (Platform.OS === "web") {
      if (
        typeof window !== "undefined" &&
        window.confirm("Remove this opening?")
      ) {
        removeOpening();
      }
      return;
    }

    Alert.alert("Remove Opening", "Are you sure you want to remove this opening?", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: removeOpening },
    ]);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;

    if (!selectedJob) {
      showInstallReportAlert("Error", "Please select a valid job on the dashboard.");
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
          opening.photos.map((photo) => ({
            ...photo,
            tag: opening.tag,
          })),
        ),
      ...genericPhotos.map((photo) => ({
        ...photo,
        tag: "General Installation",
      })),
    ];

    const submissionId = submissionIdRef.current ?? Crypto.randomUUID();

    submissionIdRef.current = submissionId;

    let rpcStarted = false;

    setIsSubmitting(true);

    try {
      const { attachments } = await uploadPhotos(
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

      rpcStarted = true;

      const { data: reportId, error: rpcError } = await supabase
        .schema("insite")
        .rpc("submit_install_report", {
          p_job_id: selectedJob.id,
          p_details: {
            ...checklist,
            notes: notes.trim() || null,
            measurements,
            notApplicableOpenings,
          },
          p_submitted_by: username,
          p_idempotency_key: submissionId,
          p_attachments: attachments,
        });

      if (rpcError) {
        await setPendingSubmissionStatus(submissionId, "unknown");

        throw new Error(
          `The server did not confirm the report result. Your uploaded photos have been retained for safety. Retry by checking the report status first. Details: ${rpcError.message}`,
        );
      }

      if (reportId == null) {
        await setPendingSubmissionStatus(submissionId, "unknown");
        throw new Error(
          "The server returned no report ID. Uploaded photos were retained for safety.",
        );
      }

      try {
        const apiUrl = getWebAPIUrl();

        const requestHeaders = new Headers();
        requestHeaders.append("Content-Type", "application/json");

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          throw new Error("No valid session found for email trigger.");
        }
        requestHeaders.append(
          "Authorization",
          `Bearer ${session.access_token}`,
        );

        fetch(`${apiUrl}/api/emails/installReport`, {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify({
            reportId: String(reportId),
            jobId: String(selectedJob.id),
            jobNumber: String(selectedJob.job_number),
          }),
        })
          .then((res) => res.json())
          .then((data) => console.log("Email trigger response:", data))
          .catch((err) => {
            console.warn("Background email trigger failed:", err);
          });
      } catch (emailError) {
        console.warn("Could not construct email request:", emailError);
      }
      // -------------------------------

      await clearPendingSubmission(submissionId);
      await reportDraft.discardDraft();

      submissionIdRef.current = null;
      invalidateFormDetailsCache(selectedJob.id, "install_reports");

      showSuccessAndGoBack(
        router,
        `Installation report #${reportId} was saved with ${rawTasks.length} photo(s).`,
        params.returnTo,
      );
    } catch (error) {
      const message = getErrorMessage(error);

      if (!rpcStarted) {
        try {
          const cleaned = await cleanupKnownUncommittedSubmission(
            supabase,
            submissionId,
          );

          if (!cleaned) {
            showInstallReportAlert(
              "Submission Failed",
              `${message}\n\nSome uploaded files could not be cleaned up. Recovery information has been retained.`,
            );
            return;
          }
        } catch (cleanupError) {
          showInstallReportAlert(
            "Submission Failed",
            `${message}\n\nCleanup could not be verified: ${getErrorMessage(cleanupError)}. Recovery information has been retained.`,
          );
          return;
        }
      }

      showInstallReportAlert("Submission Failed", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingJob || reportDraft.isRestoring) return <View className="flex-1 items-center justify-center bg-[#F1F1F7]"><ActivityIndicator size="large" color="#6654D9" /><Text className="mt-3 text-sm text-[#85849A]">Loading job...</Text></View>;

  return (
    <View className="flex-1 bg-[#F1F1F7]">
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E9E8F1]">
        <Pressable
          className="px-3 py-1.5 rounded-lg bg-[#F1EEFF] border border-[#E9E8F1]"
          onPress={() => goBackOrDashboard(router, params.returnTo)}
          disabled={isSubmitting}
        >
          <Text className="text-[#5141A5] font-medium text-md">← Back</Text>
        </Pressable>

        <Text className="text-lg font-bold text-[#17152D]">
          New Install Report
        </Text>

        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef} enabled={!customModalVisible}>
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
              onPress={() => goBackOrDashboard(router, params.returnTo)}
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
                  disabled={isSubmitting}
                  isNotApplicable={opening.isNotApplicable}
                  onToggleNotApplicable={() =>
                    toggleOpeningNotApplicable(opening.id)
                  }
                />
              ))}

              <Pressable
                onPress={() => setCustomModalVisible(true)}
                disabled={isSubmitting}
                className="bg-indigo-50 border border-indigo-200 p-3 rounded-lg items-center mb-6"
              >
                <Text className="text-indigo-700 font-bold text-sm">
                  + Add Opening / Area
                </Text>
              </Pressable>
            </View>

            <View className="bg-white p-4 rounded-xl border border-[#E9E8F1] mb-5 shadow-sm">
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
                disabled={isSubmitting}
              />
            </View>

            {isUploading && uploadProgress.total > 0 && (
              <Text className="text-xs text-[#85849A] text-center mb-3">
                Uploaded {uploadProgress.current} of {uploadProgress.total}{" "}
                photos
              </Text>
            )}

            <ReportDraftControls status={reportDraft.status} isRestoring={reportDraft.isRestoring} onSave={() => void reportDraft.saveNow()} disabled={!selectedJob || isSubmitting || isUploading} />
            <Pressable
              className={`p-4 rounded-xl items-center mb-6 ${
                !isSubmitting
                  ? "bg-[#5141A5] active:bg-slate-800"
                  : "bg-slate-300"
              }`}
              disabled={isSubmitting || reportDraft.isRestoring}
              onPress={() => void handleSubmit()}
            >
              {isSubmitting ? (
                <View className="flex-row items-center gap-2">
                  <ActivityIndicator color="#ffffff" size="small" />
                  <Text className="text-white font-semibold">
                    Submitting...
                  </Text>
                </View>
              ) : (
                <Text className="text-white font-bold text-lg">
                  Submit Final Report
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
