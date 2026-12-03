import { NextResponse } from "next/server";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED_ORIGINS = [
  "https://insite.woodcraftkc.com",
  "http://localhost:8081",
  "http://localhost:3000",
];

const resend = new Resend(process.env.RESEND_API_KEY);

function getCorsHeaders(request: Request) {
  const origin = request.headers.get("origin");
  const headers = new Headers();

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }

  return headers;
}

function jsonResponse(
  request: Request,
  body: Record<string, unknown>,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: getCorsHeaders(request),
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export async function OPTIONS(request: Request) {
  const headers = getCorsHeaders(request);

  if (!headers.has("Access-Control-Allow-Origin")) {
    return new NextResponse(null, { status: 403 });
  }

  return new NextResponse(null, { status: 204, headers });
}

export async function POST(request: Request) {
  try {
    const corsHeaders = getCorsHeaders(request);

    if (!corsHeaders.has("Access-Control-Allow-Origin")) {
      return jsonResponse(
        request,
        { success: false, error: "Origin not allowed" },
        403,
      );
    }

    const authHeader = request.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse(
        request,
        {
          success: false,
          error: "Unauthorized: Missing or invalid authorization header",
        },
        401,
      );
    }

    const token = authHeader.substring(7).trim();

    if (!token) {
      return jsonResponse(
        request,
        { success: false, error: "Unauthorized: Missing token" },
        401,
      );
    }

    const supabase = createAdminClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(
        request,
        { success: false, error: "Unauthorized: Invalid or expired token" },
        401,
      );
    }

    const body = await request.json();
    const reportId = Number(body.reportId);
    const jobId = Number(body.jobId);

    if (
      !Number.isSafeInteger(reportId) ||
      reportId <= 0 ||
      !Number.isSafeInteger(jobId) ||
      jobId <= 0
    ) {
      return jsonResponse(
        request,
        { success: false, error: "A valid reportId and jobId are required." },
        400,
      );
    }

    const [
      { data: report, error: reportError },
      { data: job, error: jobError },
    ] = await Promise.all([
      supabase
        .schema("insite")
        .from("flha")
        .select("id, job_id, submitted_by")
        .eq("id", reportId)
        .eq("job_id", jobId)
        .maybeSingle(),
      supabase
        .from("jobs")
        .select("id, job_number")
        .eq("id", jobId)
        .maybeSingle(),
    ]);

    if (reportError || jobError) {
      console.error(
        "[FLHA EMAIL] Report lookup failed:",
        reportError || jobError,
      );
      return jsonResponse(
        request,
        { success: false, error: "Unable to verify the FLHA report." },
        500,
      );
    }

    if (!report || !job) {
      return jsonResponse(
        request,
        {
          success: false,
          error: "The FLHA report could not be found for this job.",
        },
        404,
      );
    }

    const submitter =
      report.submitted_by ||
      user.user_metadata?.username ||
      user.email?.split("@")[0] ||
      "Unknown User";
    const jobNumber = String(job.job_number ?? jobId).replace(/[^0-9]+$/, "");
    const appUrl =
      process.env.NODE_ENV === "development"
        ? "http://localhost:3000"
        : "https://core.woodcraftkc.com";
    const reportLink = new URL("/dashboard/flha-reports", appUrl);
    reportLink.searchParams.set("jobId", String(jobId));
    reportLink.searchParams.set("fromResend", "true");
    reportLink.searchParams.set("reportId", String(reportId));

    const safeSubmitter = escapeHtml(String(submitter));
    const safeJobNumber = escapeHtml(jobNumber);
    const safeReportId = escapeHtml(String(reportId));
    const safeReportLink = escapeHtml(reportLink.toString());

    const { data, error } = await resend.emails.send({
      from: "Woodcraft KC <notifications@woodcraftkc.com>",
      to: ["marghoob@woodcraftkc.com"],
      subject: `Job #${jobNumber} - New FLHA Report`,
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f9">
    <tr><td align="center" style="padding:40px 15px;">
      <table width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr>
          <td align="center" bgcolor="#5141a5" style="padding:36px 25px;background:#5141a5;">
            <h1 style="margin:0;color:#ffffff;font-size:27px;">Field Level Hazard Assessment</h1>
            <p style="margin:12px 0 0;color:#e9e5ff;font-size:15px;">A new safety assessment is ready for review</p>
          </td>
        </tr>
        <tr><td style="padding:36px 32px;color:#334155;">
          <p style="margin:0 0 18px;color:#0f172a;font-size:17px;font-weight:bold;">Hello Safety Team,</p>
          <p style="margin:0 0 26px;color:#475569;font-size:15px;line-height:24px;">
            A field level hazard assessment has been submitted or updated in Insite.
            Open the report below to review the complete assessment.
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f3ff" style="background:#f5f3ff;border-left:4px solid #7c3aed;">
            <tr><td style="padding:20px 22px;">
              <p style="margin:0 0 6px;color:#64748b;font-size:11px;font-weight:bold;letter-spacing:1px;">JOB NUMBER</p>
              <p style="margin:0 0 18px;color:#5141a5;font-size:22px;font-weight:bold;">${safeJobNumber}</p>
              <p style="margin:0 0 6px;color:#64748b;font-size:11px;font-weight:bold;letter-spacing:1px;">SUBMITTED BY</p>
              <p style="margin:0 0 18px;color:#0f172a;font-size:15px;font-weight:bold;">${safeSubmitter}</p>
              <p style="margin:0 0 6px;color:#64748b;font-size:11px;font-weight:bold;letter-spacing:1px;">REPORT ID</p>
              <p style="margin:0;color:#0f172a;font-size:15px;font-weight:bold;">#${safeReportId}</p>
            </td></tr>
          </table>
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td align="center" style="padding:30px 0 12px;">
              <a href="${safeReportLink}" style="display:inline-block;padding:14px 30px;background:#5141a5;border-radius:7px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">OPEN FLHA REPORT</a>
            </td></tr>
          </table>
          <p style="margin:22px 0 0;color:#94a3b8;font-size:12px;text-align:center;">
            Woodcraft Kitchen Cabinets · Automated Insite Notification
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`,
    });

    if (error) {
      console.error("[FLHA EMAIL] Resend error:", error);
      return jsonResponse(
        request,
        { success: false, error: "Failed to send FLHA notification." },
        500,
      );
    }

    return jsonResponse(request, { success: true, data });
  } catch (error) {
    console.error("[FLHA EMAIL] Unexpected error:", error);
    return jsonResponse(
      request,
      {
        success: false,
        error: "An unexpected error occurred while sending the FLHA email.",
      },
      500,
    );
  }
}
