import React from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { useJob } from "@/context/JobContext";
import ActiveJobCard from "@/components/Common/ActiveJobCard/ActiveJobCard";

export default function InstallReportLayout() {
  const { selectedJob, activeJobVariants } = useJob();

  return (
    <View className="flex-1 bg-[#F8F7FC]">
      {selectedJob && (
        <View className="px-5 pt-3 pb-1 bg-[#F8F7FC]">
          <ActiveJobCard
            job={selectedJob}
            relatedJobs={activeJobVariants}
            variant="compact"
          />
        </View>
      )}
      <View className="flex-1">
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "slide_from_right",
            contentStyle: { backgroundColor: "#F8F7FC" },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="new" />
          <Stack.Screen name="[id]" />
        </Stack>
      </View>
    </View>
  );
}
