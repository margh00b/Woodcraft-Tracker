import React, { useCallback } from "react";
import { View, Text, ActivityIndicator, Pressable } from "react-native";
import { useFormDetails, FormType } from "@/hooks/useFormDetails";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface FormSubmissionsListProps {
  jobId: number;
  formType: FormType;
  itemLabel?: string;
  onSelectReport?: (reportId: number) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
}

export function FormSubmissionsList({
  jobId,
  formType,
  itemLabel = "Report",
  onSelectReport,
  emptyTitle,
  emptySubtitle,
}: FormSubmissionsListProps) {
  const insets = useSafeAreaInsets();

  const {
    forms: reports,
    isLoading,
    error,
    refetch,
  } = useFormDetails(jobId, formType, {
    autoFetch: true,
  });

  useFocusEffect(
    useCallback(() => {
      if (jobId) {
        void refetch(false);
      }
    }, [jobId, refetch]),
  );

  if (isLoading && reports.length === 0) {
    return (
      <View className="items-center justify-center p-8">
        <ActivityIndicator size="small" color="#5141A5" />
        <Text className="mt-2 text-sm text-[#85849A]">
          Loading {itemLabel.toLowerCase()}s...
        </Text>
      </View>
    );
  }

  if (error && reports.length === 0) {
    return (
      <View className="rounded-xl border border-rose-200 bg-rose-50 p-4">
        <Text className="text-sm font-semibold text-rose-700">
          Failed to load {itemLabel.toLowerCase()}s
        </Text>
        <Pressable
          onPress={() => void refetch()}
          className="mt-2 self-start rounded-lg bg-rose-600 px-3 py-1.5"
        >
          <Text className="text-sm font-medium text-white">Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (reports.length === 0) {
    return (
      <View className="items-center justify-center rounded-xl border border-[#E9E6F3] bg-white p-6 shadow-sm">
        <Text className="text-base font-semibold text-[#211A48]">
          {emptyTitle || `No ${itemLabel}s Logged`}
        </Text>
        <Text className="mt-1 text-center text-sm text-[#85849A]">
          {emptySubtitle ||
            `There are no ${itemLabel.toLowerCase()}s submitted for this job yet.`}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ marginBottom: insets.bottom + 10 }}>
      {reports.map((item) => (
        <Pressable
          key={item.localSubmissionId ?? item.id.toString()}
          onPress={() => {
            if (!item.localSubmissionId) onSelectReport?.(item.id);
          }}
          disabled={!!item.localSubmissionId}
          className="mb-3 rounded-xl border border-[#E9E6F3] bg-white p-4 shadow-sm active:bg-[#F8F7FC]"
        >
          <View className="mb-3 flex-row items-center justify-between">
            <View className="rounded-md border border-[#E9E6F3] bg-[#F5F2FF] px-2.5 py-1">
              <Text className="text-sm font-bold text-[#211A48]">
                {item.localSubmissionId ? `${itemLabel} · Offline` : `${itemLabel} #${item.id}`}
              </Text>
            </View>

            <View className="items-end">
              {item.localSubmissionId ? (
                <View
                  className={`rounded-full px-2.5 py-1 ${item.offlineStatus === "failed" ? "bg-rose-50" : "bg-amber-50"}`}
                >
                  <Text
                    className={`text-[10px] font-bold ${item.offlineStatus === "failed" ? "text-rose-700" : "text-amber-700"}`}
                  >
                    {item.offlineStatus === "failed"
                      ? "Needs attention"
                      : item.offlineStatus === "uploading" ||
                          item.offlineStatus === "submitting"
                        ? "Syncing"
                        : "Pending sync"}
                  </Text>
                </View>
              ) : (
                <>
                  <Text className="text-[10px] font-medium uppercase tracking-wider text-[#A6A3BB]">
                    Submitted By
                  </Text>
                  <Text
                    className="text-sm font-semibold text-[#211A48]"
                    numberOfLines={1}
                  >
                    {item.submitted_by || "Unknown"}
                  </Text>
                </>
              )}
            </View>
          </View>

          <View className="flex-row items-center justify-between border-t border-[#F1F1F7] pt-2">
            <View>
              <Text className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-[#A6A3BB]">
                {item.localSubmissionId ? "Saved locally" : "Created"}
              </Text>
              <Text className="text-sm font-medium text-[#68677D]">
                {item.created_at
                  ? new Date(item.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : "—"}
              </Text>
            </View>

            {Boolean(item.updated_at) && (
              <View className="items-end">
                <Text className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-[#A6A3BB]">
                  Updated
                </Text>
                <Text className="text-sm font-medium text-[#68677D]">
                  {new Date(item.updated_at!).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </Text>
              </View>
            )}
          </View>
          {item.localSubmissionId && item.offlineError ? (
            <Text className="mt-2 text-xs leading-4 text-rose-600">
              {item.offlineError}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
