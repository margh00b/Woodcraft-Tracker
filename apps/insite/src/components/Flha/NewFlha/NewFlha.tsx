import { goBackOrDashboard, showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
import React, { useCallback, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, Alert, ActivityIndicator } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSupabase } from "@/hooks/useSupabase";
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import { useJobHydration } from "@/hooks/useJobHydration";
import { useFlhaForm } from "@/hooks/useFlhaForm";
import {
  HazardAssessmentGrid,
  FlhaNotesField,
  FlhaAcknowledgement,
  FlhaSubmitButton,
} from "@/components/Flha/FLHA Shared";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import { notifyFlhaReport } from "@/utils/flhaReports";
import { useReportDraft } from "@/hooks/useReportDraft";
import { ReportDraftControls } from "@/components/Common/ReportDraftControls";

export default function NewFlha() {
  const router = useRouter();
  const params = useLocalSearchParams<{ jobId?: string; returnTo?: string }>();
  const { supabase, user } = useSupabase();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";
  const scrollViewRef = useRef<ScrollView>(null);
  const [notesY, setNotesY] = useState(0);

  const jobId = params.jobId ? Number(params.jobId) : undefined;
  const { selectedJob } = useJobHydration(
    isNaN(jobId as number) ? undefined : jobId,
  );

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

  const restoreDraft = useCallback((saved: {
    hazardRatings: typeof hazardRatings;
    notes: string;
    acknowledgement: boolean;
  }) => {
    hydrateFromRecord({
      hazards: { ...saved.hazardRatings, notes: saved.notes },
      acknowledgement: saved.acknowledgement,
    });
  }, [hydrateFromRecord]);
  const reportDraft = useReportDraft({
    userId: user?.id,
    jobId: selectedJob?.id,
    reportType: "flha",
    value: { hazardRatings, notes, acknowledgement },
    onRestore: restoreDraft,
    enabled: !!selectedJob?.id,
  });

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

    try {
      setIsSubmitting(true);

      const payload = {
        job_id: selectedJob.id,
        hazards: buildHazardsPayload(),
        acknowledgement,
        submitted_by: username,
      };

      const { data: insertedRecord, error } = await supabase
        .schema("insite")
        .from("flha")
        .insert([payload])
        .select("id")
        .single();

      if (error) throw error;

      await reportDraft.discardDraft();
      invalidateFormDetailsCache(selectedJob.id, "flha");
      void notifyFlhaReport(supabase, insertedRecord.id, selectedJob.id);

      showSuccessAndGoBack(
        router,
        `FLHA Assessment #${insertedRecord.id} successfully logged for Job #${selectedJob.job_number}`,
        params.returnTo,
      );
    } catch (err: any) {
      Alert.alert(
        "Submission Failed",
        err.message || "An unexpected error occurred.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (reportDraft.isRestoring) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F1F1F7]">
        <ActivityIndicator size="large" color="#6654D9" />
        <Text className="mt-3 text-sm text-[#85849A]">Restoring your saved report...</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F1F1F7]">
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E9E8F1]">
        <Pressable
          className="px-3 py-2 rounded-xl bg-[#F1EEFF] border border-[#E4DFFF]"
          onPress={() => goBackOrDashboard(router, params.returnTo)}
        >
          <Text className="text-[#5141A5] font-semibold">← Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-[#17152D]">New FLHA Form</Text>
        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef}>
        {!selectedJob && (
          <View className="bg-amber-50 border border-amber-200 p-4 rounded-2xl mb-5">
            <Text className="text-sm font-bold text-amber-800 mb-1">
              No Job Selected
            </Text>
            <Text className="text-xs text-amber-700 mb-3">
              Please return to the dashboard to search and select a job before
              submitting this assessment.
            </Text>
            <Pressable
              style={{ backgroundColor: "#B45309", padding: 10, borderRadius: 10, alignSelf: "flex-start" }}
              onPress={() => goBackOrDashboard(router, params.returnTo)}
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

        <ReportDraftControls status={reportDraft.status} isRestoring={reportDraft.isRestoring} onSave={() => void reportDraft.saveNow()} disabled={!selectedJob || isSubmitting} />
        <FlhaSubmitButton
          label="Submit Assessment"
          disabled={!selectedJob || !acknowledgement || reportDraft.isRestoring}
          isSubmitting={isSubmitting}
          onPress={handleSubmit}
        />
      </KeyboardAwareContainer>
    </View>
  );
}
