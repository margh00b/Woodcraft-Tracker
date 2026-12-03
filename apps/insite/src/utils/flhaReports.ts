import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { encode } from "base64-arraybuffer";
import { Platform } from "react-native";
import { getWebAPIUrl } from "@/utils/api";

export async function openFlhaReportPdf(
  supabase: any,
  reportId: string | number,
  jobId: string | number,
) {
  // Open a browser tab immediately so mobile browsers do not block the
  // PDF tab after the authenticated request finishes.
  const pdfWindow =
    Platform.OS === "web" && typeof window !== "undefined"
      ? window.open("", "_blank")
      : null;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    const baseUrl = getWebAPIUrl().replace(/\/$/, "");
    const response = await fetch(
      `${baseUrl}/api/reports/flha/${encodeURIComponent(String(reportId))}/pdf?jobId=${encodeURIComponent(String(jobId))}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      },
    );

    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || "Unable to generate the FLHA PDF.");
    }

    const pdfBlob = await response.blob();

    if (Platform.OS === "web") {
      const objectUrl = URL.createObjectURL(pdfBlob);

      if (pdfWindow) {
        pdfWindow.location.href = objectUrl;
      } else {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `FLHA-Report-${reportId}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      // Keep the URL alive long enough for the browser's PDF viewer to load it.
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      return;
    }

    if (!FileSystem.cacheDirectory) {
      throw new Error("The device does not have a writable cache directory.");
    }

    const fileUri = `${FileSystem.cacheDirectory}FLHA-Report-${reportId}.pdf`;
    const pdfBase64 = encode(await pdfBlob.arrayBuffer());

    await FileSystem.writeAsStringAsync(fileUri, pdfBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const canShare = await Sharing.isAvailableAsync();

    if (!canShare) {
      throw new Error("No PDF sharing or viewing app is available on this device.");
    }

    await Sharing.shareAsync(fileUri, {
      mimeType: "application/pdf",
      dialogTitle: "Open FLHA Assessment PDF",
      UTI: "com.adobe.pdf",
    });
  } catch (error) {
    pdfWindow?.close();
    throw error;
  }
}

export async function notifyFlhaReport(
  supabase: any,
  reportId: string | number,
  jobId: string | number,
) {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error("No valid session found for FLHA email notification.");
    }

    const response = await fetch(`${getWebAPIUrl()}/api/emails/flhaReport`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        reportId: String(reportId),
        jobId: String(jobId),
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "Unable to send FLHA notification.");
    }

    return result;
  } catch (error) {
    console.warn("FLHA email notification failed:", error);
    return null;
  }
}
