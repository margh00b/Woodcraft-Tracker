import { goBackOrDashboard, showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";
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
import { useSupabase } from "@/hooks/useSupabase";
import { useJob } from "@/context/JobContext";
import { useJobHydration } from "@/hooks/useJobHydration";
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import { PhotoPickerModal } from "@/components/Common/PhotoPicker/PhotoPicker";
import { PhotoGrid } from "../PhotoGrid";
import { MarkoutNotes } from "../MarkoutNotes";
import { usePhotoUploadPipeline } from "@/hooks/usePhotoUploadPipeline";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import type { PhotoInfo } from "@/types/markout";
import { getErrorMessage } from "@/utils/installReports/photos";
import { getWebAPIUrl } from "@/utils/api";
import { useReportDraft } from "@/hooks/useReportDraft";
import { ReportDraftControls } from "@/components/Common/ReportDraftControls";

export default function NewMarkout() {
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

  const { setSelectedJob } = useJob();
  const { selectedJob: hydratedJob, isLoadingJob } = useJobHydration(validJobId);
  const selectedJob = hydratedJob?.id === validJobId ? hydratedJob : null;

  const [notes, setNotes] = useState("");
  const [sitesuperEmail, setSitesuperEmail] = useState(
    selectedJob?.sales_orders?.sitesuper_email || "",
  );
  useEffect(() => {
    if (!draftRestoredRef.current) setSitesuperEmail(selectedJob?.sales_orders?.sitesuper_email || "");
  }, [selectedJob?.id, selectedJob?.sales_orders?.sitesuper_email]);
  const [photos, setPhotos] = useState<PhotoInfo[]>([]);
  const [photoPickerTarget, setPhotoPickerTarget] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    uploadPhotos,
    commitSuccess,
    rollbackSubmission,
    isUploading,
    uploadProgress,
  } = usePhotoUploadPipeline();

  const scrollViewRef = useRef<ScrollView>(null);
  const draftRestoredRef = useRef(false);
  const restoreDraft = useCallback((saved: { notes: string; sitesuperEmail: string; photos: PhotoInfo[] }) => {
    draftRestoredRef.current = true;
    setNotes(saved.notes);
    setSitesuperEmail(saved.sitesuperEmail);
    setPhotos(saved.photos);
  }, []);
  const reportDraft = useReportDraft({
    userId: user?.id,
    jobId: validJobId,
    reportType: "markouts",
    value: { notes, sitesuperEmail, photos },
    onRestore: restoreDraft,
    enabled: !!validJobId,
  });

  const handleAddPhotos = useCallback(
    (_target: string, newPhotos: PhotoInfo[]) => {
      setPhotos((previous) => [...previous, ...newPhotos]);
    },
    [],
  );

  const handleRemovePhoto = useCallback((photoIndex: number) => {
    setPhotos((previous) =>
      previous.filter((_, index) => index !== photoIndex),
    );
  }, []);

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

    setIsSubmitting(true);
    let activeSubmissionId: string | null = null;

    try {
      const { submissionId, attachments } = await uploadPhotos(
        selectedJob.id,
        "Markout",
        photos.map((photo) => ({ ...photo, tag: "Markout" })),
        { defaultTag: "Markout", category: "Markout" },
      );

      activeSubmissionId = submissionId;

      const { data: markoutId, error: rpcError } = await supabase
        .schema("insite")
        .rpc("submit_markout", {
          p_job_id: selectedJob.id,
          p_details: {
            notes: notes.trim() || null,
          },
          p_sitesuper_email: sitesuperEmail?.trim() || null,
          p_submitted_by: username,
          p_idempotency_key: submissionId,
          p_attachments: attachments,
        });

      if (rpcError) {
        throw new Error(`Server failed to submit markout: ${rpcError.message}`);
      }

      if (markoutId == null) {
        throw new Error("Markout was not saved by the server. Please verify.");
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
      await reportDraft.discardDraft();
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

      showSuccessAndGoBack(router, emailWarning ? `Markout was submitted successfully, but the email could not be sent.\n\n${emailWarning}` : "Markout Submitted! Email has been sent to Site Super and Designer", params.returnTo);
    } catch (error) {
      if (activeSubmissionId) {
        await rollbackSubmission(activeSubmissionId);
      }
      Alert.alert("Submission Failed", getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBusy = isSubmitting || isUploading;
  if (isLoadingJob || reportDraft.isRestoring) return <View className="flex-1 items-center justify-center bg-[#F1F1F7]"><ActivityIndicator size="large" color="#6654D9" /><Text className="mt-3 text-sm text-[#85849A]">Loading job...</Text></View>;
  return (
    <View className="flex-1 bg-[#F1F1F7]">
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E9E8F1]">
        <Pressable
          className="px-3 py-1.5 rounded-lg bg-[#F1EEFF] border border-[#E9E8F1]"
          onPress={() => goBackOrDashboard(router, params.returnTo)}
          disabled={isBusy}
        >
          <Text className="text-[#5141A5] font-medium text-md">← Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-[#17152D]">New Markout</Text>
        <View className="w-12" />
      </View>
      <KeyboardAwareContainer ref={scrollViewRef}>
        <View className="bg-white p-4 rounded-xl border border-[#E9E8F1] mb-5 shadow-sm">
          <View className="flex-row justify-between items-center mb-5">
            <Text className="text-md font-semibold text-[#85849A] uppercase">
              Markout Photos
            </Text>

            <Text className="text-xs font-semibold text-[#85849A]">
              {photos.length} photo{photos.length === 1 ? "" : "s"}
            </Text>
            <Pressable
              onPress={() => setPhotos([])}
              hitSlop={8}
              className="px-2 active:bg-rose-50"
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

        <MarkoutNotes value={notes} onChange={setNotes} disabled={!selectedJob || isBusy} />
        <View className="bg-white p-4 rounded-xl border border-[#E9E8F1] mb-5 shadow-sm">
          <Text className="text-md font-semibold text-[#85849A] uppercase mb-2">
            Site Supervisor Email
          </Text>
          <Text className="text-xs text-[#85849A] mb-2">
            (If left blank, it will not be emailed to the site supervisor)
          </Text>

          <TextInput
            className="bg-[#F1F1F7] border border-[#E9E8F1] rounded-lg p-3 text-[#17152D] text-sm"
            placeholder="Site supervisor email..."
            placeholderTextColor="#94a3b8"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isBusy}
            value={sitesuperEmail}
            onChangeText={setSitesuperEmail}
          />
        </View>
        <ReportDraftControls status={reportDraft.status} isRestoring={reportDraft.isRestoring} onSave={() => void reportDraft.saveNow()} disabled={isBusy} />
        <Pressable
          className={`w-full py-4 rounded-xl items-center justify-center shadow-sm mt-2 ${
            isBusy ? "bg-slate-400" : "bg-[#5141A5] active:bg-slate-800"
          }`}
          onPress={handleSubmit}
          disabled={isBusy || reportDraft.isRestoring}
        >
          {isBusy ? (
            <View className="flex-row items-center">
              <ActivityIndicator color="#ffffff" size="small" />
              <Text className="text-white font-bold text-base ml-2">
                Uploading ({uploadProgress.current}/{uploadProgress.total})...
              </Text>
            </View>
          ) : (
            <Text className="text-white font-bold text-base">
              Submit Markout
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
