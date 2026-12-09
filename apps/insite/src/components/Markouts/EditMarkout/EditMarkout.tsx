import { goBackOrDashboard } from "@/utils/showSuccessAndGoBack";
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
import { KeyboardAwareContainer } from "@/components/Common/KeyboardAwareContainer/KeyboardAwareContainer";
import { PhotoPickerModal } from "@/components/Common/PhotoPicker/PhotoPicker";
import { PhotoGrid } from "../PhotoGrid";
import { MarkoutNotes } from "../MarkoutNotes";
import { usePhotoUploadPipeline } from "@/hooks/usePhotoUploadPipeline";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import type { PhotoInfo, ExistingPhoto } from "@/types/markout";
import { getErrorMessage } from "@/utils/installReports/photos";
import { useJob } from "@/context/JobContext";
import { getWebAPIUrl } from "@/utils/api";
import { showSuccessAndGoBack } from "@/utils/showSuccessAndGoBack";

interface EditMarkoutProps {
  reportId: string;
}

export default function EditMarkout({ reportId }: EditMarkoutProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const { supabase, user } = useSupabase();
  const { selectedJob, setSelectedJob } = useJob();

  const username =
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Unknown User";

  const parsedReportId = reportId ? Number(reportId) : undefined;

  const [isLoadingReport, setIsLoadingReport] = useState(true);
  const [notes, setNotes] = useState("");
  const [sitesuperEmail, setSitesuperEmail] = useState("");
  const [photos, setPhotos] = useState<ExistingPhoto[]>([]);
  const [deletedAttachmentIds, setDeletedAttachmentIds] = useState<number[]>(
    [],
  );
  const [deletedStoragePaths, setDeletedStoragePaths] = useState<string[]>([]);
  const [photoPickerTarget, setPhotoPickerTarget] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  const {
    uploadPhotos,
    commitSuccess,
    rollbackSubmission,
    isUploading,
    uploadProgress,
  } = usePhotoUploadPipeline();

  const scrollViewRef = useRef<ScrollView>(null);

  const isUpdating = isSubmitting || isUploading;
  const isBusy = isUpdating || isSendingEmail;

  useEffect(() => {
    setSitesuperEmail(selectedJob?.sales_orders?.sitesuper_email || "");
  }, [selectedJob?.id, selectedJob?.sales_orders?.sitesuper_email]);

  useEffect(() => {
    if (!parsedReportId || !Number.isFinite(parsedReportId)) {
      setIsLoadingReport(false);
      return;
    }

    let cancelled = false;

    async function loadExistingMarkout() {
      try {
        setIsLoadingReport(true);

        const { data: reportData, error: reportError } = await supabase
          .schema("insite")
          .from("markouts")
          .select("*")
          .eq("id", parsedReportId)
          .single();

        if (reportError) throw reportError;
        if (!reportData) throw new Error("Markout not found.");

        const details = reportData.details || {};

        const { data: attachmentsData, error: attachmentError } = await supabase
          .from("job_attachments")
          .select("*")
          .eq("markout_id", parsedReportId);

        if (attachmentError) throw attachmentError;

        const attachments = attachmentsData || [];

        const loadedPhotos: ExistingPhoto[] = await Promise.all(
          attachments.map(async (att) => {
            let publicUrl = att.file_url;

            if (!publicUrl || !publicUrl.startsWith("http")) {
              const { data: storageData } = supabase.storage
                .from("job_files")
                .getPublicUrl(att.file_path);

              publicUrl = storageData?.publicUrl || att.file_path;
            }

            return {
              id: att.id,
              uri: publicUrl,
              mimeType: att.file_type || "image/jpeg",
              isNew: false,
              storagePath: att.file_path,
            };
          }),
        );

        if (cancelled) return;

        setNotes(details.notes || details.note || "");
        setPhotos(loadedPhotos);
      } catch (error) {
        if (!cancelled) {
          Alert.alert("Error", getErrorMessage(error));
        }
      } finally {
        if (!cancelled) {
          setIsLoadingReport(false);
        }
      }
    }

    void loadExistingMarkout();

    return () => {
      cancelled = true;
    };
  }, [parsedReportId, supabase]);

  const handleAddPhotos = useCallback(
    (_target: string, newPhotos: PhotoInfo[]) => {
      const wrapped: ExistingPhoto[] = newPhotos.map((photo) => ({
        ...photo,
        isNew: true,
      }));

      setPhotos((previous) => [...previous, ...wrapped]);
    },
    [],
  );

  const handleRemovePhoto = useCallback(
    (photoIndex: number) => {
      const photo = photos[photoIndex];

      if (photo && !photo.isNew && photo.id !== undefined) {
        setDeletedAttachmentIds((previous) => [...previous, photo.id!]);

        if (photo.storagePath) {
          setDeletedStoragePaths((previous) => [
            ...previous,
            photo.storagePath!,
          ]);
        }
      }

      setPhotos((previous) =>
        previous.filter((_, index) => index !== photoIndex),
      );
    },
    [photos],
  );

  const handleResendEmail = async () => {
    if (isBusy || !parsedReportId) return;

    setIsSendingEmail(true);

    try {
      let {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const isExpiring =
        !session.expires_at || session.expires_at * 1000 <= Date.now() + 60_000;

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
          markoutId: parsedReportId,
          sitesuperEmail: sitesuperEmail.trim() || null,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Email could not be sent.");
      }

      Alert.alert("Success", "Markout email sent successfully.");
    } catch (error) {
      Alert.alert("Email Failed", getErrorMessage(error));
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleUpdate = async () => {
    if (isBusy || !parsedReportId || !selectedJob) return;

    setIsSubmitting(true);

    let activeSubmissionId: string | null = null;

    try {
      let formattedNewAttachments: any[] = [];

      const newPhotos = photos.filter((photo) => photo.isNew);

      if (newPhotos.length > 0) {
        const submissionId = `${parsedReportId}-${Date.now()}`;

        const { submissionId: uploadedSubmissionId, attachments } =
          await uploadPhotos(selectedJob.id, "Markout", newPhotos, {
            category: "Markout",
            defaultTag: "Markout",
            filePrefix: "markout",
            submissionId,
          });

        activeSubmissionId = uploadedSubmissionId;

        formattedNewAttachments = attachments.map((att) => ({
          ...att,
          uploaded_by: username,
        }));
      }

      if (deletedStoragePaths.length > 0) {
        const { error: storageError } = await supabase.storage
          .from("job_files")
          .remove(deletedStoragePaths);

        if (storageError) throw storageError;
      }

      const { error: updateError } = await supabase
        .schema("insite")
        .rpc("update_markout", {
          p_markout_id: parsedReportId,
          p_details: {
            notes: notes.trim() || null,
          },
          p_sitesuper_email: sitesuperEmail.trim() || null,
          p_deleted_attachment_ids: deletedAttachmentIds,
          p_new_attachments: formattedNewAttachments,
        });

      if (updateError) throw updateError;

      setSelectedJob({
        ...selectedJob,
        sales_orders: selectedJob.sales_orders
          ? {
              ...selectedJob.sales_orders,
              sitesuper_email: sitesuperEmail.trim() || null,
            }
          : selectedJob.sales_orders,
      });

      if (activeSubmissionId) {
        await commitSuccess(activeSubmissionId);
      }

      invalidateFormDetailsCache(selectedJob.id, "markouts");

      showSuccessAndGoBack(
        router,
        `Markout #${parsedReportId} was successfully updated.`,
        params.returnTo,
      );
    } catch (error) {
      if (activeSubmissionId) {
        await rollbackSubmission(activeSubmissionId);
      }

      Alert.alert("Update Failed", getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingReport) {
    return (
      <View className="flex-1 bg-[#F1F1F7] items-center justify-center">
        <ActivityIndicator size="large" color="#6654D9" />
        <Text className="mt-3 text-sm text-[#85849A]">Loading markout...</Text>
      </View>
    );
  }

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

        <Text className="text-lg font-bold text-[#17152D]">
          Edit Markout #{reportId}
        </Text>

        <View className="w-12" />
      </View>

      <KeyboardAwareContainer ref={scrollViewRef}>
        <View>
          <View className="bg-white p-4 rounded-xl border border-[#E9E8F1] mb-5 shadow-sm">
            <View className="flex-row justify-between items-center mb-1">
              <Text className="text-md font-semibold text-[#85849A] uppercase">
                Markout Photos
              </Text>

              <Text className="text-xs font-semibold text-[#85849A]">
                {photos.length} photo{photos.length === 1 ? "" : "s"}
              </Text>
            </View>

            <Text className="text-sm text-[#85849A] mb-4">
              Upload or edit photos showing all markouts.
            </Text>

            <PhotoGrid
              photos={photos}
              onAdd={() => setPhotoPickerTarget("markout")}
              onRemove={handleRemovePhoto}
              disabled={isBusy}
            />
          </View>

          <MarkoutNotes value={notes} onChange={setNotes} disabled={isBusy} />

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
              returnKeyType="done"
            />

            <Pressable
              className={`w-full py-3.5 rounded-xl items-center justify-center border border-blue-200 mt-1 mb-3 ${
                isBusy ? "bg-[#F1EEFF]" : "bg-blue-50 active:bg-blue-100"
              }`}
              onPress={handleResendEmail}
              disabled={isBusy}
            >
              {isSendingEmail ? (
                <View className="flex-row items-center">
                  <ActivityIndicator color="#2563eb" size="small" />
                  <Text className="text-blue-700 font-semibold text-base ml-2">
                    Sending Email...
                  </Text>
                </View>
              ) : (
                <Text className="text-blue-700 font-semibold text-base">
                  ↻ Resend Email
                </Text>
              )}
            </Pressable>
          </View>

          <Pressable
            className={`w-full py-4 rounded-xl items-center justify-center shadow-sm mt-2 ${
              isBusy ? "bg-slate-400" : "bg-[#5141A5] active:bg-slate-800"
            }`}
            onPress={handleUpdate}
            disabled={isBusy}
          >
            {isUpdating ? (
              <View className="flex-row items-center">
                <ActivityIndicator color="#ffffff" size="small" />
                <Text className="text-white font-bold text-base ml-2">
                  Updating ({uploadProgress.current}/{uploadProgress.total})...
                </Text>
              </View>
            ) : (
              <Text className="text-white font-bold text-base">
                Save Changes
              </Text>
            )}
          </Pressable>
        </View>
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
