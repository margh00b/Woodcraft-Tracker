import React from "react";
import { Pressable, Text, View } from "react-native";
import type { ReportDraftStatus } from "@/hooks/useReportDraft";

type Props = {
  status: ReportDraftStatus;
  isRestoring: boolean;
  onSave: () => void;
  disabled?: boolean;
};

export function ReportDraftControls({
  status,
  isRestoring,
  onSave,
  disabled = false,
}: Props) {
  const saving = status === "saving";
  const saved = status === "saved";
  const failed = status === "error";

  const label = isRestoring
    ? "Restoring Draft..."
    : saving
      ? "Saving Report..."
      : saved
        ? "Saved Successfully ✓"
        : failed
          ? "Save Failed — Try Again"
          : "Save Report";

  const message = isRestoring
    ? "Restoring your saved progress..."
    : saving
      ? "Saving your report on this device..."
      : saved
        ? "Your report is safely saved on this device. It will continue saving automatically every 10 seconds."
        : failed
          ? "Your report could not be saved. Check your device storage and tap the button to retry."
          : "Your report is saved automatically every 10 seconds.";

  const feedbackColor = saved ? "#16803D" : failed ? "#B42318" : "#5141A5";

  return (
    <View className="mb-4">
      <Pressable
        onPress={onSave}
        disabled={disabled || isRestoring || saving}
        style={{ borderColor: feedbackColor }}
        className="items-center rounded-xl border bg-white p-3"
      >
        <Text style={{ color: feedbackColor }} className="font-bold">
          {label}
        </Text>
      </Pressable>
      <Text
        style={{ color: saved ? "#16803D" : failed ? "#B42318" : "#85849A" }}
        className="mt-2 text-center text-xs"
      >
        {message}
      </Text>
    </View>
  );
}
