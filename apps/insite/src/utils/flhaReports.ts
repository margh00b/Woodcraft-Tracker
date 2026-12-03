import { Linking } from "react-native";
import { getWebAPIUrl } from "@/utils/api";

export function getFlhaReportUrl(reportId: string | number, jobId: string | number) {
  const baseUrl = getWebAPIUrl().replace(/\/$/, "");
  const params = new URLSearchParams({
    jobId: String(jobId),
    fromResend: "true",
    reportId: String(reportId),
  });

  return `${baseUrl}/dashboard/flha-reports?${params.toString()}`;
}

export async function openFlhaReportPdf(
  reportId: string | number,
  jobId: string | number,
) {
  await Linking.openURL(getFlhaReportUrl(reportId, jobId));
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
