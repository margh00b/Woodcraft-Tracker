import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { useJob, type JobOption } from "@/context/JobContext";
import { useJobSearch } from "@/hooks/useJobSearch";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

export default function JobSearchBar() {
  const { searchJobs, searchCachedJobs, isSearching, reset } = useJobSearch();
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
      let cancelled = false;
      setHasSearched(false);
      searchCachedJobs(cleanInput)
        .then((results) => {
          if (cancelled) return;
          setMatchingJobs(results);
          setSearchResultJob(results.length > 0 ? results[0] : null);
          setSearchQuery(cleanInput);
          setHasSearched(true);
        })
        .catch((error) => {
          console.warn("Unable to search saved jobs offline:", error);
          if (cancelled) return;
          setMatchingJobs([]);
          setSearchResultJob(null);
          setSearchQuery(cleanInput);
          setHasSearched(true);
        });
      return () => {
        cancelled = true;
      };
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
  }, [jobNumberInput, isOnline, searchCachedJobs]);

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
        keyboardType="default"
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

        {!isOnline && cleanLength >= 5 && hasSearched && (
          <View className={`flex-row items-start rounded-xl border p-3 ${matchingJobs.length > 0 ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
            <Text className={`mr-2 text-sm font-bold ${matchingJobs.length > 0 ? "text-emerald-700" : "text-amber-700"}`}>
              {matchingJobs.length > 0 ? "✓" : "!"}
            </Text>
            <Text className={`flex-1 text-sm ${matchingJobs.length > 0 ? "text-emerald-800" : "text-amber-800"}`}>
              {matchingJobs.length > 0 && matchingJobs[0].id > 0
                ? "Found a previously searched job saved on this device. Select it below to continue offline."
                : matchingJobs.length > 0
                  ? "This job number was entered manually and has not been verified. Select it below to continue; it will be checked when you reconnect."
                  : "This number has not been verified on this device. You can still create the report now; it will be checked when you reconnect."}
            </Text>
          </View>
        )}
        {!isOnline && hasSearched && cleanLength >= 5 && matchingJobs.length === 0 && (
          <Pressable
            className="mt-3 items-center rounded-xl bg-[#5141A5] px-4 py-3"
            onPress={() => {
              const jobNumber = jobNumberInput.trim().toUpperCase();
              const [job_base_number, ...suffixParts] = jobNumber.split("-");
              const offlineJob: JobOption = {
                id: -Date.now(),
                job_number: jobNumber,
                job_base_number,
                job_suffix: suffixParts.length ? suffixParts.join("-") : null,
              };
              setMatchingJobs([offlineJob]);
              setSearchResultJob(offlineJob);
              // Clear the last search term so reconnecting triggers a real server lookup.
              setSearchQuery("");
            }}
          >
            <Text className="font-semibold text-white">Use this job number offline</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
