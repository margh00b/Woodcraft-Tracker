import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { supabase } from "@/lib/supabase";

let sharedOnlineStatus = false;
const networkStatusListeners = new Set<(online: boolean) => void>();

function publishNetworkStatus(online: boolean) {
  sharedOnlineStatus = online;
  networkStatusListeners.forEach((listener) => listener(online));
}

export function markNetworkOffline() {
  publishNetworkStatus(false);
}

function readInitialOnlineStatus(): boolean {
  // Wait for the connectivity probe before enabling Supabase-backed queries.
  return false;
}

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(readInitialOnlineStatus);

  useEffect(() => {
    const listener = (online: boolean) => setIsOnline(online);
    networkStatusListeners.add(listener);
    setIsOnline(sharedOnlineStatus);

    let cancelled = false;
    let checking = false;
    let interval: ReturnType<typeof setInterval> | undefined;

    const checkConnection = async () => {
      if (checking || (Platform.OS === "web" && typeof navigator !== "undefined" && !navigator.onLine)) {
        if (!cancelled) publishNetworkStatus(false);
        return;
      }

      checking = true;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);

      try {
        // navigator.onLine only reports whether the device has a network
        // interface. Verify that Supabase itself can be reached before
        // allowing job searches, attachment loads, or queued report syncs.
        const response = await fetch(`${supabase.supabaseUrl}/rest/v1/`, {
          method: "HEAD",
          headers: { apikey: supabase.supabaseKey },
          signal: controller.signal,
        });
        if (!cancelled) publishNetworkStatus(response.ok);
      } catch {
        if (!cancelled) publishNetworkStatus(false);
      } finally {
        clearTimeout(timeout);
        checking = false;
      }
    };

    if (Platform.OS === "web") {
      if (typeof window === "undefined") return;
      const handleOnline = () => void checkConnection();
      const handleOffline = () => publishNetworkStatus(false);

      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
      void checkConnection();
      interval = setInterval(() => void checkConnection(), 10_000);

      return () => {
        cancelled = true;
        networkStatusListeners.delete(listener);
        if (interval) clearInterval(interval);
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }

    void checkConnection();
    interval = setInterval(() => void checkConnection(), 10_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void checkConnection();
    });

    return () => {
      cancelled = true;
      networkStatusListeners.delete(listener);
      if (interval) clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return { isOnline };
}
