import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { useJob } from "@/context/JobContext";
import { useJobSearch } from "@/hooks/useJobSearch";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

export default function JobSearchBar() {
  const { searchJobs, isSearching, reset } = useJobSearch();
  const { isOnline } = useNetworkStatus();
  const {
    searchResultJob,
    setSearchResultJob,
    searchQuery,
    setSearchQuery,
    matchingJobs,
    setMatchingJobs,
    clearJobState,
  } = useJob();

  const [jobNumberInput, setJobNumberInput] = useState(searchQuery);
  const [hasSearched, setHasSearched] = useState(matchingJobs.length > 0);

  useEffect(() => {
    const cleanInput = jobNumberInput.trim();

    if (cleanInput.length < 5) {
      if (
        matchingJobs.length > 0 ||
        searchResultJob !== null ||
        searchQuery !== ""
      ) {
        reset();
        clearJobState();
      }
      setHasSearched(false);
      return;
    }

    if (!isOnline) {
      setHasSearched(true);
      return;
    }

    if (cleanInput === searchQuery) {
      setHasSearched(true);
      return;
    }

    setHasSearched(false);

    const timer = setTimeout(async () => {
      try {
        const results = await searchJobs(cleanInput);
        setMatchingJobs(results);
        setSearchResultJob(results.length > 0 ? results[0] : null);
        setSearchQuery(cleanInput);
        setHasSearched(true);
      } catch {
        setMatchingJobs([]);
        setSearchResultJob(null);
        setSearchQuery(cleanInput);
        setHasSearched(true);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [jobNumberInput, isOnline]);

  const cleanLength = jobNumberInput.trim().length;

  const handleClearJob = () => {
    reset();
    setJobNumberInput("");
    clearJobState();
    setHasSearched(false);
  };

  return (
    <View className="mb-6 rounded-[20px] border border-[#E9E6F3] bg-white p-4 shadow-sm">
      <View className="mb-3 flex-row items-center justify-between">
        <Text className="text-sm font-bold uppercase tracking-wider text-[#49475F]">
          Job Number
        </Text>

        {(searchResultJob || jobNumberInput.length > 0) && (
          <Pressable
            onPress={handleClearJob}
            hitSlop={8}
            className="rounded-md px-2 py-1 active:bg-rose-50"
          >
            <Text className="text-sm font-semibold text-rose-600">Clear</Text>
          </Pressable>
        )}
      </View>

      <TextInput
        className="h-12 rounded-xl border border-[#E9E6F3] bg-[#F8F7FC] px-3 text-base font-semibold text-[#211A48]"
        placeholder="Enter job number..."
        placeholderTextColor="#A6A3BB"
        keyboardType="number-pad"
        returnKeyType="search"
        value={jobNumberInput}
        onChangeText={(text) => {
          setJobNumberInput(text);
          setHasSearched(false);
        }}
      />

      <View className="mt-3">
        {cleanLength > 0 && cleanLength < 5 && (
          <Text className="text-sm text-[#85849A]">
            Enter at least 5 digits ({cleanLength}/5)
          </Text>
        )}

        {isSearching && (
          <View className="flex-row items-center py-1">
            <ActivityIndicator size="small" color="#5141A5" />
            <Text className="ml-2 text-sm text-[#85849A]">
              Searching jobs...
            </Text>
          </View>
        )}

        {!isSearching &&
          hasSearched &&
          cleanLength >= 5 &&
          matchingJobs.length === 0 &&
          isOnline && (
            <View className="flex-row items-start rounded-lg border border-rose-200 bg-rose-50 p-3">
              <Text className="mr-2 text-sm font-bold text-rose-600">!</Text>
              <Text className="flex-1 text-sm text-rose-700">
                No job found for "{jobNumberInput.trim()}".
              </Text>
            </View>
          )}

        {!isOnline && cleanLength >= 5 && (
          <View className="flex-row items-start rounded-xl border border-amber-200 bg-amber-50 p-3">
            <Text className="mr-2 text-sm font-bold text-amber-700">!</Text>
            <Text className="flex-1 text-sm text-amber-800">
              Job search needs an internet connection. You can still open a job already saved on this device.
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
