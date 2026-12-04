import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { requestPersistentStorage } from "@/offline/database";

export function useOfflineStorageStatus() {
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof navigator === "undefined") return;

    let cancelled = false;

    const checkStorage = async () => {
      try {
        const [isPersistent, estimate] = await Promise.all([
          requestPersistentStorage(),
          navigator.storage?.estimate?.(),
        ]);

        if (cancelled) return;

        if (
          estimate?.quota &&
          estimate.usage != null &&
          estimate.usage / estimate.quota >= 0.85
        ) {
          setWarning(
            "Device storage is nearly full. Sync your saved reports soon to avoid running out of space.",
          );
          return;
        }

        if (!isPersistent) {
          setWarning(
            "Your browser may clear saved drafts and photos automatically. Keep Insite open until your reports are synced.",
          );
          return;
        }

        setWarning(null);
      } catch (error) {
        console.warn("Unable to check browser storage:", error);
        if (!cancelled) {
          setWarning(
            "Keep Insite open until your saved reports are synced. Browser storage could not be verified.",
          );
        }
      }
    };

    void checkStorage();

    return () => {
      cancelled = true;
    };
  }, []);

  return { warning, dismissWarning: () => setWarning(null) };
}
