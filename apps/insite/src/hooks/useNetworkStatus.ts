import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { supabase } from "@/lib/supabase";

function readInitialOnlineStatus(): boolean {
  if (Platform.OS !== "web") return false;
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(readInitialOnlineStatus);

  useEffect(() => {
    if (Platform.OS === "web") {
      if (typeof window === "undefined") return;

      const handleOnline = () => setIsOnline(true);
      const handleOffline = () => setIsOnline(false);

      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
      setIsOnline(readInitialOnlineStatus());

      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }

    let cancelled = false;
    let checking = false;

    const checkConnection = async () => {
      if (checking) return;
      checking = true;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1200);

      try {
        // A HEAD request to Supabase's REST endpoint verifies connectivity
        // without downloading job data or requiring an authenticated session.
        await fetch(`${supabase.supabaseUrl}/rest/v1/`, {
          method: "HEAD",
          headers: { apikey: supabase.supabaseKey },
          signal: controller.signal,
        });
        if (!cancelled) setIsOnline(true);
      } catch {
        if (!cancelled) setIsOnline(false);
      } finally {
        clearTimeout(timeout);
        checking = false;
      }
    };

    void checkConnection();
    const interval = setInterval(() => void checkConnection(), 15_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void checkConnection();
    });

    return () => {
      cancelled = true;
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return { isOnline };
}
