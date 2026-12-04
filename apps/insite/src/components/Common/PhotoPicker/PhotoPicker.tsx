import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { PhotoInfo, PhotoTarget } from "@/types/installReport";
import {
  createPhotoInfo,
  getErrorMessage,
} from "@/utils/installReports/photos";

type PhotoPickerModalProps = {
  target: PhotoTarget;
  onClose: () => void;
  onAddPhotos: (target: string, photos: PhotoInfo[]) => void;
  openings: { id: string; label: string }[];
};

export function PhotoPickerModal({
  target,
  onClose,
  onAddPhotos,
  openings,
}: PhotoPickerModalProps) {
  const [isPicking, setIsPicking] = useState(false);
  const [showPhotoOptions, setShowPhotoOptions] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [continueCapturing, setContinueCapturing] = useState<
    ((takeAnother: boolean) => void) | null
  >(null);

  const handleTakePhoto = async () => {
    if (!target || isPicking) return;

    const currentTarget = target;
    const capturedPhotos: PhotoInfo[] = [];

    setIsPicking(true);
    onClose();

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Camera permission is required to capture photos.",
        );
        return;
      }

      while (true) {
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 1,
        });

        if (result.canceled || !result.assets[0]) break;

        const asset = result.assets[0];
        capturedPhotos.push(createPhotoInfo(asset.uri, asset.mimeType));

        const takeAnother = await new Promise<boolean>((resolve) => {
          setCapturedCount(capturedPhotos.length);
          setContinueCapturing(() => resolve);
          setShowPhotoOptions(true);
        });

        if (!takeAnother) break;
      }

      if (capturedPhotos.length > 0) {
        onAddPhotos(currentTarget, capturedPhotos);
      }
    } catch (error) {
      Alert.alert("Photo Error", getErrorMessage(error));
    } finally {
      setShowPhotoOptions(false);
      setContinueCapturing(null);
      setIsPicking(false);
    }
  };

  const handleChoosePhotos = async () => {
    if (!target || isPicking) return;

    const currentTarget = target;
    setIsPicking(true);

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 1,
        allowsMultipleSelection: true,
        selectionLimit: 0,
      });

      if (!result.canceled) {
        onAddPhotos(
          currentTarget,
          result.assets.map((asset) =>
            createPhotoInfo(asset.uri, asset.mimeType),
          ),
        );
      }

      onClose();
    } catch (error) {
      Alert.alert("Photo Error", getErrorMessage(error));
    } finally {
      setIsPicking(false);
    }
  };

  const handlePhotoChoice = (takeAnother: boolean) => {
    setShowPhotoOptions(false);
    continueCapturing?.(takeAnother);
    setContinueCapturing(null);
  };

  const targetLabel =
    target === "generic"
      ? "the overall installation or site conditions"
      : (openings.find((opening) => opening.id === target)?.label ??
        "this opening");

  return (
    <>
      <Modal
        visible={target !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isPicking) onClose();
        }}
      >
        <View className="flex-1 justify-end bg-black/40">
          <Pressable
            className="flex-1"
            onPress={() => {
              if (!isPicking) onClose();
            }}
          />

          <View className="rounded-t-3xl bg-white px-5 pt-3 pb-8">
            <View className="self-center h-1.5 w-12 rounded-full bg-[#A6A0D4] mb-5" />

            <Text className="text-xl font-bold text-[#211A48]">Add Photos</Text>

            <Text className="text-sm text-[#85849A] mt-1 mb-5">
              Add photos for {targetLabel}.
            </Text>

            <Pressable
              disabled={isPicking || !target}
              onPress={() => void handleTakePhoto()}
              className="flex-row items-center rounded-2xl border border-[#E9E6F3] bg-[#F8F7FC] p-4 mb-3 active:bg-[#F1EEFF]"
            >
              <View className="h-12 w-12 items-center justify-center rounded-xl bg-[#5141A5]">
                <Text className="text-2xl text-white">📷</Text>
              </View>

              <View className="flex-1 ml-4">
                <Text className="text-base font-semibold text-[#211A48]">
                  Take Photo
                </Text>
                <Text className="text-sm text-[#85849A] mt-1">
                  Take several photos, one at a time.
                </Text>
              </View>

              <Text className="text-xl text-[#A6A3BB]">›</Text>
            </Pressable>

            <Pressable
              disabled={isPicking || !target}
              onPress={() => void handleChoosePhotos()}
              className="flex-row items-center rounded-2xl border border-[#E9E6F3] bg-[#F8F7FC] p-4 active:bg-[#F1EEFF]"
            >
              <View className="h-12 w-12 items-center justify-center rounded-xl bg-[#F1EEFF]">
                <Text className="text-2xl">🖼️</Text>
              </View>

              <View className="flex-1 ml-4">
                <Text className="text-base font-semibold text-[#211A48]">
                  Choose from Library
                </Text>
                <Text className="text-sm text-[#85849A] mt-1">
                  Select multiple photos in one go.
                </Text>
              </View>

              <Text className="text-xl text-[#A6A3BB]">›</Text>
            </Pressable>

            {isPicking && (
              <View className="flex-row items-center justify-center mt-5">
                <ActivityIndicator />
                <Text className="ml-2 text-sm text-[#85849A]">
                  Opening photo picker...
                </Text>
              </View>
            )}

            <Pressable
              disabled={isPicking}
              onPress={onClose}
              className="items-center py-4 mt-2"
            >
              <Text className="text-base font-semibold text-[#68677D]">
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPhotoOptions}
        transparent
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View className="flex-1 justify-center items-center bg-black/50 px-6">
          <View className="w-full rounded-3xl bg-white p-6">
            <View className="flex-row justify-center gap-3">
              <Text className="text-xl font-bold text-[#211A48]">
                Photo captured
              </Text>
              <Text className=" text-xl text-emerald-700">✓</Text>
            </View>

            <Text className="text-sm text-[#85849A] mt-2 mb-6">
              {capturedCount} {capturedCount === 1 ? "photo" : "photos"}{" "}
              captured. Would you like to take another?
            </Text>

            <Pressable
              onPress={() => handlePhotoChoice(true)}
              className="rounded-xl bg-[#5141A5] py-4 items-center"
            >
              <Text className="text-base font-semibold text-white">
                Take Another Photo
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handlePhotoChoice(false)}
              className="rounded-xl bg-[#F1EEFF] py-4 items-center mt-3"
            >
              <Text className="text-base font-semibold text-[#49475F]">
                Done
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
