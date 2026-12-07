import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useEffect } from "react";
import { Platform } from "react-native";
import { useSupabase } from "./useSupabase";
import type { FormType } from "./useFormDetails";

export interface FormRecordBase<T = Record<string, any>> {
  id: number;
  job_id: number;
  details: T;
  submitted_by?: string;
  created_at: string;
  updated_at?: string;
  idempotency_key?: string;
}

export function useFormRecord<T = Record<string, any>>(
  formType: FormType,
  recordId?: string | number,
) {
  const { supabase, user } = useSupabase();
  const [data, setData] = useState<FormRecordBase<T> | null>(null);
  const [isLoading, setIsLoading] = useState(!!recordId);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!recordId) {
      setData(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;
    const cacheKey = user?.id
      ? `insite:form-record:${user.id}:${formType}:${recordId}`
      : null;
    setIsLoading(true);
    setError(null);

    async function fetchRecord() {
      let cachedRecord: FormRecordBase<T> | null = null;

      try {
        if (cacheKey) {
          const saved = await AsyncStorage.getItem(cacheKey);
          if (saved) {
            cachedRecord = JSON.parse(saved) as FormRecordBase<T>;
            if (isMounted) setData(cachedRecord);
          }
        }

        const offline =
          Platform.OS === "web" &&
          typeof navigator !== "undefined" &&
          navigator.onLine === false;

        if (offline) {
          if (!cachedRecord && isMounted) {
            setError(new Error("This report has not been saved on this device yet."));
          }
          return;
        }

        const { data: record, error: fetchError } = await supabase
          .schema("insite")
          .from(formType)
          .select("*")
          .eq("id", recordId)
          .single();

        if (fetchError) throw fetchError;

        const nextRecord = record as FormRecordBase<T>;
        if (cacheKey) {
          void AsyncStorage.setItem(cacheKey, JSON.stringify(nextRecord)).catch(
            (storageError) =>
              console.warn("Unable to save report details for offline use:", storageError),
          );
        }
        if (isMounted) setData(nextRecord);
      } catch (err: unknown) {
        if (isMounted) {
          const fetchError =
            err instanceof Error
              ? err
              : new Error(
                  err && typeof err === "object"
                    ? JSON.stringify(err)
                    : String(err),
                );
          setError(fetchError);
          if (cachedRecord) setData(cachedRecord);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void fetchRecord();

    return () => {
      isMounted = false;
    };
  }, [formType, recordId, supabase, user?.id]);

  return { data, isLoading, error };
}
