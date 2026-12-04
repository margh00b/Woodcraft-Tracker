import React from "react";
import { View, Text, Pressable } from "react-native";
import {
  HAZARD_CATEGORIES,
  RATINGS,
  HazardRating,
} from "@/components/Flha/flha.constants";

interface HazardAssessmentGridProps {
  hazardRatings: Record<string, HazardRating>;
  onRatingChange: (categoryKey: string, rating: HazardRating) => void;
}

const ratingPalette: Record<
  HazardRating,
  { background: string; border: string; text: string; selected: string }
> = {
  acceptable: {
    background: "#ECFDF5",
    border: "#A7F3D0",
    text: "#047857",
    selected: "#059669",
  },
  low: {
    background: "#EFF6FF",
    border: "#BFDBFE",
    text: "#1D4ED8",
    selected: "#2563EB",
  },
  medium: {
    background: "#FFFBEB",
    border: "#FDE68A",
    text: "#B45309",
    selected: "#D97706",
  },
  high: {
    background: "#FFF1F2",
    border: "#FECDD3",
    text: "#BE123C",
    selected: "#E11D48",
  },
  "n/a": {
    background: "#F4F4F8",
    border: "#DDDCE7",
    text: "#626176",
    selected: "#626176",
  },
};

export default function HazardAssessmentGrid({
  hazardRatings,
  onRatingChange,
}: HazardAssessmentGridProps) {
  return (
    <View className="mb-5">
      <View className="mb-3 px-1">
        <Text className="text-base font-bold text-[#211A48]">
          Hazard assessments
        </Text>
        <Text className="mt-1 text-xs text-[#85849A]">
          Select one rating for each site hazard category.
        </Text>
      </View>

      {HAZARD_CATEGORIES.map((category) => {
        const currentVal = hazardRatings[category.key];
        return (
          <View
            key={category.key}
            className="bg-white p-4 rounded-2xl border border-[#E9E6F3] mb-3"
            style={{
              shadowColor: "#29234D",
              shadowOpacity: 0.045,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 3 },
              elevation: 1,
            }}
          >
            <Text className="text-sm font-bold text-[#211A48] mb-3">
              {category.label}
            </Text>
            <View className="flex-row gap-1.5 justify-between">
              {RATINGS.map((rating) => {
                const selected = currentVal === rating.value;
                const palette = ratingPalette[rating.value];
                return (
                  <Pressable
                    key={rating.value}
                    onPress={() => onRatingChange(category.key, rating.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${category.label}: ${rating.label}`}
                    style={{
                      flex: 1,
                      minHeight: 38,
                      paddingHorizontal: 2,
                      paddingVertical: 8,
                      borderRadius: 9,
                      borderWidth: 1,
                      borderColor: selected ? palette.selected : palette.border,
                      backgroundColor: selected
                        ? palette.selected
                        : palette.background,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "700",
                        color: selected ? "#FFFFFF" : palette.text,
                      }}
                    >
                      {rating.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}
