import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfflineSubmission } from "@/offline/database";
import { invalidateFormDetailsCache } from "@/hooks/useFormDetails";
import { notifyFlhaReport } from "@/utils/flhaReports";
import { uploadQueuedPhotos } from "@/offline/photoSync";
import { getWebAPIUrl } from "@/utils/api";
import type { OfflineSyncHandlers } from "@/offline/syncManager";

interface QueuedFlhaPayload {
  hazards: Record<string, unknown>;
  acknowledgement: boolean;
  submittedBy: string;
}

interface QueuedInstallPayload {
  details: Record<string, unknown>;
  submittedBy: string;
  jobNumber: string;
}

interface QueuedInspectionPayload {
  details: Record<string, unknown>;
  submittedBy: string;
  startedAt: string;
}

interface QueuedMarkoutPayload {
  notes: string | null;
  sitesuperEmail: string | null;
  submittedBy: string;
}

async function assertQueueOwner(
  supabase: SupabaseClient,
  submission: OfflineSubmission,
): Promise<void> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session || session.user.id !== submission.userId) {
    throw new Error(
      "Sign in with the account that saved this report before synchronizing it.",
    );
  }
}

async function findExistingReport(
  supabase: SupabaseClient,
  table: string,
  idempotencyKey: string,
): Promise<number | null> {
  const schema = supabase.schema("insite") as any;
  const { data, error } = await schema
    .from(table)
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (error) throw error;
  return data?.id ?? null;
}

async function sendBestEffortEmail(
  supabase: SupabaseClient,
  path: string,
  payload: Record<string, string | null>,
): Promise<void> {
  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      console.warn("Offline report saved, but no session was available for its email notification.");
      return;
    }

    const response = await fetch(`${getWebAPIUrl()}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.warn(
        `Report was saved, but its email notification failed: ${response.status}`,
      );
    }
  } catch (error) {
    console.warn("Report was saved, but its email notification could not be sent:", error);
  }
}

export function createOfflineSyncHandlers(): OfflineSyncHandlers {
  return {
    flha: async (
      submission: OfflineSubmission<QueuedFlhaPayload>,
      supabase: SupabaseClient,
    ) => {
      await assertQueueOwner(supabase, submission);
      if (!submission.payload.acknowledgement) {
        throw new Error("The FLHA safety acknowledgement is required.");
      }

      const existingId = await findExistingReport(
        supabase,
        "flha",
        submission.id,
      );

      let reportId = existingId;
      if (reportId == null) {
        const { data, error } = await (
          supabase.schema("insite") as any
        ).rpc("submit_flha_report", {
          p_job_id: submission.jobId,
          p_hazards: submission.payload.hazards,
          p_acknowledgement: submission.payload.acknowledgement,
          p_submitted_by: submission.payload.submittedBy,
          p_idempotency_key: submission.id,
        });

        if (error) throw error;
        if (data == null) {
          throw new Error("The server did not confirm the FLHA submission.");
        }
        reportId = data;
      }

      invalidateFormDetailsCache(submission.jobId, "flha");
      if (existingId == null && reportId != null) {
        void notifyFlhaReport(supabase, reportId, submission.jobId);
      }
    },

    install_reports: async (
      submission: OfflineSubmission<QueuedInstallPayload>,
      supabase: SupabaseClient,
    ) => {
      await assertQueueOwner(supabase, submission);
      let reportId = await findExistingReport(
        supabase,
        "install_reports",
        submission.id,
      );
      const shouldSendEmail = reportId == null;

      if (reportId == null) {
        const attachments = await uploadQueuedPhotos(submission, supabase);
        await assertQueueOwner(supabase, submission);
        const { data, error } = await supabase
          .schema("insite")
          .rpc("submit_install_report", {
            p_job_id: submission.jobId,
            p_details: submission.payload.details,
            p_submitted_by: submission.payload.submittedBy,
            p_idempotency_key: submission.id,
            p_attachments: attachments,
          });

        if (error) throw error;
        if (data == null) {
          throw new Error("The server did not confirm the installation report.");
        }
        reportId = data;
      }

      invalidateFormDetailsCache(submission.jobId, "install_reports");
      if (shouldSendEmail) {
        await sendBestEffortEmail(supabase, "/api/emails/installReport", {
          reportId: String(reportId),
          jobId: String(submission.jobId),
          jobNumber: submission.payload.jobNumber,
        });
      }
    },

    inspection_reports: async (
      submission: OfflineSubmission<QueuedInspectionPayload>,
      supabase: SupabaseClient,
    ) => {
      await assertQueueOwner(supabase, submission);
      const existingId = await findExistingReport(
        supabase,
        "inspection_reports",
        submission.id,
      );

      if (existingId == null) {
        const attachments = await uploadQueuedPhotos(submission, supabase);
        await assertQueueOwner(supabase, submission);
        const { data, error } = await supabase
          .schema("insite")
          .rpc("submit_inspection_report", {
            p_job_id: submission.jobId,
            p_details: submission.payload.details,
            p_submitted_by: submission.payload.submittedBy,
            p_idempotency_key: submission.id,
            p_started_at: submission.payload.startedAt,
            p_attachments: attachments,
          });

        if (error) throw error;
        if (data == null) {
          throw new Error("The server did not confirm the inspection report.");
        }
      }

      invalidateFormDetailsCache(submission.jobId, "inspection_reports");
    },

    markouts: async (
      submission: OfflineSubmission<QueuedMarkoutPayload>,
      supabase: SupabaseClient,
    ) => {
      await assertQueueOwner(supabase, submission);
      let reportId = await findExistingReport(
        supabase,
        "markouts",
        submission.id,
      );
      const shouldSendEmail = reportId == null;

      if (reportId == null) {
        const attachments = await uploadQueuedPhotos(submission, supabase);
        await assertQueueOwner(supabase, submission);
        const { data, error } = await supabase
          .schema("insite")
          .rpc("submit_markout", {
            p_job_id: submission.jobId,
            p_details: { notes: submission.payload.notes },
            p_sitesuper_email: submission.payload.sitesuperEmail,
            p_submitted_by: submission.payload.submittedBy,
            p_idempotency_key: submission.id,
            p_attachments: attachments,
          });

        if (error) throw error;
        if (data == null) {
          throw new Error("The server did not confirm the markout.");
        }
        reportId = data;
      }

      invalidateFormDetailsCache(submission.jobId, "markouts");
      if (shouldSendEmail) {
        await sendBestEffortEmail(supabase, "/api/emails/markouts", {
          markoutId: String(reportId),
          sitesuperEmail: submission.payload.sitesuperEmail,
        });
      }
    },
  };
}
