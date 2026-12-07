import { showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import { useSupabase } from "@/hooks/useSupabase";
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import { useJobHydration } from "@/hooks/useJobHydration";
import { useFlhaForm } from "@/hooks/useFlhaForm";
import { DEFAULT_HAZARD_RATINGS } from "@/components/Flha/flha.constants";
import {
  HazardAssessmentGrid,
  FlhaNotesField,
  FlhaAcknowledgement,
  FlhaSubmitButton,
} from "@/components/Flha/FLHA Shared";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import { notifyFlhaReport } from "@/utils/flhaReports";
import { useOfflineDraft } from "@/hooks/useOfflineDraft";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { enqueueOfflineSubmission } from "@/offline/submissions";
import { createOfflineDraftId } from "@/offline/drafts";
import { showOfflineSaved } from "@/utils/showOfflineSaved";

interface FlhaOfflineDraft {
  hazards: Record<string, string>;
  notes: string;
  acknowledgement: boolean;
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

export default function NewFlha() {
  const router = useRouter();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const { supabase, user } = useSupabase();
  const { isOnline } = useNetworkStatus();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";
  const scrollViewRef = useRef<ScrollView>(null);
  const [notesY, setNotesY] = useState(0);

  const jobId = params.jobId ? Number(params.jobId) : undefined;
  const { selectedJob, isLoadingJob } = useJobHydration(
    Number.isNaN(jobId as number) ? undefined : jobId,
  );

  const initialDraftRef = useRef<FlhaOfflineDraft>({
    hazards: { ...DEFAULT_HAZARD_RATINGS },
    notes: "",
    acknowledgement: false,
    submissionId: Crypto.randomUUID(),
  });

  const offlineDraft = useOfflineDraft<FlhaOfflineDraft>({
    userId: user?.id,
    jobId: Number.isSafeInteger(jobId) ? jobId : selectedJob?.id,
    formType: "flha",
    initialValue: initialDraftRef.current,
    enabled: !!user?.id,
  });

  const {
    hazardRatings,
    notes,
    setNotes,
    acknowledgement,
    isSubmitting,
    setIsSubmitting,
    handleRatingChange,
    toggleAcknowledgement,
    buildHazardsPayload,
    hydrateFromRecord,
  } = useFlhaForm();

  const hasAppliedDraftRef = useRef(false);
  const skipFirstDraftSyncRef = useRef(true);

  useEffect(() => {
    if (
      !offlineDraft.isOfflineDraftEnabled ||
      offlineDraft.isRestoring ||
      hasAppliedDraftRef.current
    ) {
      return;
    }

    skipFirstDraftSyncRef.current = true;
    hydrateFromRecord({
      hazards: {
        ...offlineDraft.draft.hazards,
        notes: offlineDraft.draft.notes,
      },
      acknowledgement: offlineDraft.draft.acknowledgement,
    });
    hasAppliedDraftRef.current = true;
  }, [
    offlineDraft.isOfflineDraftEnabled,
    offlineDraft.isRestoring,
    offlineDraft.draft,
    hydrateFromRecord,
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

    offlineDraft.setDraft((current) => ({
      ...current,
      hazards: hazardRatings,
      notes,
      acknowledgement,
    }));
  }, [
    hazardRatings,
    notes,
    acknowledgement,
    offlineDraft.isOfflineDraftEnabled,
    offlineDraft.isRestoring,
    offlineDraft.setDraft,
  ]);

  const handleNotesFocus = () => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, notesY - 20),
        animated: true,
      });
    }, 150);
  };

  const handleSubmit = async () => {
    if (!selectedJob) {
      Alert.alert("Error", "Please select a valid job on the dashboard.");
      return;
    }
    if (!acknowledgement) {
      Alert.alert(
        "Required",
        "Please acknowledge the safety assessment conditions before submitting.",
      );
      return;
    }
    if (!user?.id) {
      Alert.alert("Sign in required", "Sign in before submitting this FLHA.");
      return;
    }

    const submissionId = offlineDraft.draft.submissionId || Crypto.randomUUID();
    const draftSnapshot: FlhaOfflineDraft = {
      hazards: hazardRatings,
      notes,
      acknowledgement,
      submissionId,
    };
    const submissionPayload = {
      hazards: buildHazardsPayload(),
      acknowledgement,
      submittedBy: username,
      jobNumber: selectedJob.job_number,
    };

    const saveForLater = async () => {
      await offlineDraft.flushDraft(draftSnapshot);
      await enqueueOfflineSubmission({
        id: submissionId,
        userId: user.id,
        jobId: selectedJob.id,
        formType: "flha",
        payload: submissionPayload,
        photoIds: [],
        draftId: createOfflineDraftId(user.id, selectedJob.id, "flha"),
        status: "pending",
        attempts: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      showOfflineSaved(
        "Saved on this device",
        "Your FLHA is safely queued and will be submitted automatically when your connection returns.",
        () => router.back(),
      );
    };

    try {
      setIsSubmitting(true);

      if (!isOnline || selectedJob.id < 0) {
        await saveForLater();
        return;
      }

      const { data: reportId, error } = await (
        supabase.schema("insite") as any
      ).rpc("submit_flha_report", {
        p_job_id: selectedJob.id,
        p_hazards: submissionPayload.hazards,
        p_acknowledgement: acknowledgement,
        p_submitted_by: username,
        p_idempotency_key: submissionId,
      });

      if (error) throw error;
      if (reportId == null) {
        throw new Error("The server did not return an FLHA report ID.");
      }

      await offlineDraft.discardDraft();
      invalidateFormDetailsCache(selectedJob.id, "flha");
      void notifyFlhaReport(supabase, reportId, selectedJob.id);

      showSuccessAndGoBack(
        router,
        `FLHA Assessment #${reportId} successfully logged for Job #${selectedJob.job_number}`,
      );
    } catch (error: unknown) {
      if (isNetworkFailure(error)) {
        try {
          await saveForLater();
          return;
        } catch (storageError) {
          console.error("Unable to queue FLHA for later:", storageError);
        }
      }

      const message =
        error instanceof Error
          ? error.message
          : "An unexpected error occurred.";

      Alert.alert("Submission Failed", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingJob || offlineDraft.isRestoring) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F8F7FC]">
        <ActivityIndicator size="large" color="#5141A5" />
        <Text className="mt-3 text-sm text-[#85849A]">
          {isLoadingJob ? "Loading job..." : "Restoring your saved draft..."}
        </Text>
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
          accessibilityRole="button"
        >
          <Text className="font-semibold text-[#5141A5]">← Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-[#211A48]">New FLHA Form</Text>
        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef}>
        <View className="mb-4 flex-row items-center justify-between rounded-xl border border-[#E9E6F3] bg-white px-4 py-3">
          <View className="flex-1 flex-row items-center gap-2">
            <View
              className={`h-2 w-2 rounded-full ${
                offlineDraft.saveState === "error"
                  ? "bg-rose-500"
                  : offlineDraft.saveState === "saved"
                    ? "bg-emerald-500"
                    : "bg-[#927AF2]"
              }`}
            />
            <Text className="text-xs font-semibold text-[#49475F]">
              {offlineDraft.isRestoring
                ? "Restoring your draft..."
                : offlineDraft.saveState === "error"
                  ? "Draft could not be saved"
                  : offlineDraft.saveState === "saving"
                    ? "Saving on this device..."
                    : "Draft saved on this device"}
            </Text>
          </View>
          <Text className="ml-2 text-[10px] font-bold uppercase tracking-wide text-[#85849A]">
            {isOnline ? "Online" : "Offline"}
          </Text>
        </View>

        {!selectedJob && (
          <View className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <Text className="mb-1 text-sm font-bold text-amber-800">
              No Job Selected
            </Text>
            <Text className="mb-3 text-xs text-amber-700">
              Please return to the dashboard to search and select a job before
              submitting this assessment.
            </Text>
            <Pressable
              className="self-start rounded-xl bg-amber-700 px-3 py-2"
              onPress={() => router.back()}
            >
              <Text className="text-xs font-semibold text-white">
                ← Return to Dashboard
              </Text>
            </Pressable>
          </View>
        )}

        <HazardAssessmentGrid
          hazardRatings={hazardRatings}
          onRatingChange={handleRatingChange}
        />

        <View onLayout={(e) => setNotesY(e.nativeEvent.layout.y)}>
          <FlhaNotesField
            value={notes}
            onChangeText={setNotes}
            onFocus={handleNotesFocus}
          />
        </View>

        <FlhaAcknowledgement
          checked={acknowledgement}
          onToggle={toggleAcknowledgement}
        />

        <FlhaSubmitButton
          label={isOnline ? "Submit Assessment" : "Save for Later"}
          disabled={
            !selectedJob ||
            !acknowledgement ||
            isSubmitting ||
            offlineDraft.isRestoring
          }
          isSubmitting={isSubmitting}
          onPress={handleSubmit}
        />
      </KeyboardAwareContainer>
    </View>
  );
}
