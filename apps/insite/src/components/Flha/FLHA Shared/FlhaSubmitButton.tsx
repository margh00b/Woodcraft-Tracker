import React from "react";
import { Pressable, Text, ActivityIndicator } from "react-native";

interface FlhaSubmitButtonProps {
  label: string;
  disabled: boolean;
  isSubmitting: boolean;
  onPress: () => void;
}

export default function FlhaSubmitButton({
  label,
  disabled,
  isSubmitting,
  onPress,
}: FlhaSubmitButtonProps) {
  const isButtonDisabled = disabled || isSubmitting;

  return (
    <Pressable
      style={{
        paddingVertical: 15,
        paddingHorizontal: 18,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 24,
        backgroundColor: isButtonDisabled ? "#C9C7D6" : "#5141A5",
        shadowColor: "#5141A5",
        shadowOpacity: isButtonDisabled ? 0 : 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 5 },
        elevation: isButtonDisabled ? 0 : 3,
      }}
      disabled={isButtonDisabled}
      onPress={onPress}
      accessibilityRole="button"
    >
      {isSubmitting ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 16 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
