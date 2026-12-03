import React from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import FlhaList from "@/components/Flha/FlhaList/FlhaList";
import { useJob } from "@/context/JobContext";

export default function FlhaScreen() {
  const router = useRouter();
  const { selectedJob } = useJob();

  const handleCreateNew = () => {
    if (!selectedJob) return;
    router.push({
      pathname: "/flha/new",
      params: { jobId: String(selectedJob.id) },
    });
  };

  return (
    <View className="flex-1 bg-[#F1F1F7]">
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E9E8F1]">
        <Pressable
          className="px-3 py-2 rounded-xl bg-[#F1EEFF] border border-[#E4DFFF]"
          onPress={() => router.back()}
        >
          <Text className="text-[#5141A5] font-semibold">← Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-[#17152D]">FLHA Forms</Text>
        <View className="w-12" />
      </View>

      <ScrollView
        className="flex-1 px-5 pt-4"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 30 }}
      >
        <View className="mb-5 rounded-2xl border border-[#DDD7FF] bg-white p-4">
          <Text className="text-lg font-bold text-[#302D4B]">
            Field Level Hazard Assessments
          </Text>
          <Text className="mt-1 text-sm leading-5 text-[#77758D]">
            Review previous submissions or create a new site safety assessment.
          </Text>
        </View>

        {!selectedJob && (
          <View className="bg-amber-50 border border-amber-200 p-4 rounded-2xl mb-5">
            <Text className="text-sm font-bold text-amber-800 mb-1">
              No Job Selected
            </Text>
            <Text className="text-xs text-amber-700 mb-3">
              Please select a job from the dashboard to view or create
              assessments.
            </Text>
            <Pressable
              style={{ backgroundColor: "#B45309", padding: 10, borderRadius: 10, alignSelf: "flex-start" }}
              onPress={() => router.replace("/")}
            >
              <Text className="text-xs font-semibold text-white">
                ← Return to Dashboard
              </Text>
            </Pressable>
          </View>
        )}

        <View className="flex-row justify-between items-center mb-4">
          <Text className="text-sm font-bold text-[#85849A] uppercase tracking-wider">
            Past submissions
          </Text>
          {selectedJob && (
            <Pressable
              onPress={handleCreateNew}
              style={{
                backgroundColor: "#5141A5",
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderRadius: 12,
                shadowColor: "#5141A5",
                shadowOpacity: 0.16,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 },
                elevation: 2,
              }}
            >
              <Text className="text-white text-sm font-bold">+ New form</Text>
            </Pressable>
          )}
        </View>

        {selectedJob && (
          <FlhaList
            jobId={selectedJob.id}
            onSelectFlha={(flhaId) => router.push(`/flha/${flhaId}`)}
          />
        )}
      </ScrollView>
    </View>
  );
}
