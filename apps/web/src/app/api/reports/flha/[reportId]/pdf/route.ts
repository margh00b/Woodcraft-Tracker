import React from "react";
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { FlhaReportPdf } from "@/documents/FlhaReportPdf";
import type { InsiteReport } from "@/hooks/useInsiteReports";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const ALLOWED_ORIGINS = [
  "https://insite.woodcraftkc.com",
  "http://localhost:8081",
  "http://localhost:3000",
];

function getCorsHeaders(request: Request) {
  const origin = request.headers.get("origin");
  const headers = new Headers();

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }

  return headers;
}

function jsonError(request: Request, error: string, status: number) {
  return NextResponse.json(
    { success: false, error },
    { status, headers: getCorsHeaders(request) },
  );
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return new NextResponse(null, { status: 403 });
  }

  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ reportId: string }> },
) {
  try {
    const origin = request.headers.get("origin");

    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return jsonError(request, "Origin not allowed.", 403);
    }

    const authHeader = request.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonError(request, "Unauthorized: Missing access token.", 401);
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return jsonError(request, "Unauthorized: Missing access token.", 401);
    }

    const { reportId: reportIdParam } = await params;
    const reportId = Number(reportIdParam);
    const jobIdParam = new URL(request.url).searchParams.get("jobId");
    const jobId = jobIdParam ? Number(jobIdParam) : null;

    if (
      !Number.isSafeInteger(reportId) ||
      reportId <= 0 ||
      (jobId !== null && (!Number.isSafeInteger(jobId) || jobId <= 0))
    ) {
      return jsonError(request, "A valid report ID is required.", 400);
    }

    const supabase = createAdminClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return jsonError(
        request,
        "Unauthorized: Invalid or expired access token.",
        401,
      );
    }

    const { data: report, error: reportError } = await supabase
      .schema("insite")
      .from("flha")
      .select(
        "id, job_id, hazards, acknowledgement, submitted_by, created_at, updated_at",
      )
      .eq("id", reportId)
      .maybeSingle();

    if (reportError) {
      console.error("[FLHA PDF] Report lookup failed:", reportError);
      return jsonError(request, "Unable to load the FLHA report.", 500);
    }

    if (!report || (jobId !== null && report.job_id !== jobId)) {
      return jsonError(
        request,
        "The requested FLHA report was not found.",
        404,
      );
    }

    const { data: job, error: jobError } = await supabase
      .from("jobs")
      .select("id, job_number")
      .eq("id", report.job_id)
      .maybeSingle();

    if (jobError) {
      console.error("[FLHA PDF] Job lookup failed:", jobError);
      return jsonError(request, "Unable to load the job details.", 500);
    }

    if (!job) {
      return jsonError(
        request,
        "The job for this FLHA report was not found.",
        404,
      );
    }

    const { data: addressRow, error: addressError } = await supabase
      .from("installation_table_view")
      .select("site_address")
      .eq("job_number", job.job_number)
      .limit(1)
      .maybeSingle();

    if (addressError) {
      console.error("[FLHA PDF] Address lookup failed:", addressError);
      return jsonError(request, "Unable to load the job address.", 500);
    }

    const hazards =
      report.hazards && typeof report.hazards === "object"
        ? report.hazards
        : {};

    const pdfReport: InsiteReport = {
      id: report.id,
      job_id: report.job_id,
      details: {
        ...hazards,
        acknowledgement: report.acknowledgement,
      },
      submitted_by: report.submitted_by,
      created_at: report.created_at,
      updated_at: report.updated_at,
      job_number: job.job_number == null ? null : String(job.job_number),
      address: addressRow?.site_address ?? null,
      attachment_count: 0,
    };
    const pdfElement = React.createElement(FlhaReportPdf, {
      report: pdfReport,
    });

    const pdf = await renderToBuffer(pdfElement);

    const jobNumber = String(job.job_number ?? report.job_id).replace(
      /[^a-zA-Z0-9-]/g,
      "",
    );
    const filename = `FLHA-Job-${jobNumber}-Report-${report.id}.pdf`;
    const headers = getCorsHeaders(request);

    headers.set("Content-Type", "application/pdf");
    headers.set("Content-Disposition", `inline; filename="${filename}"`);
    headers.set("Cache-Control", "private, no-store");
    headers.set("Content-Length", String(pdf.length));
    return new Response(new Uint8Array(pdf), {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error("[FLHA PDF] Unexpected error:", error);
    return jsonError(
      request,
      "An unexpected error occurred while generating the PDF.",
      500,
    );
  }
}
