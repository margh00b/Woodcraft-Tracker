"use client";

import { useQuery } from "@tanstack/react-query";
import type { PaginationState } from "@tanstack/react-table";
import dayjs from "dayjs";
import { useSupabase } from "@/hooks/useSupabase";

export type InsiteReportType =
  | "install_reports"
  | "markouts"
  | "flha"
  | "inspection_reports";

export type InsiteReport = {
  id: number;
  job_id: number;
  details: Record<string, unknown>;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
  job_number: string | null;
  address: string | null;
  attachment_count: number;
  status?: InsiteReportStatus;
};

export type InsiteReportStatus = "unprocessed" | "reviewed";

export type InsiteReportFilters = {
  jobNumber: string;
  address: string;
  installer: string;
  createdFrom: string;
  createdTo: string;
  status: "all" | InsiteReportStatus;
};

export const emptyInsiteReportFilters: InsiteReportFilters = {
  jobNumber: "",
  address: "",
  installer: "",
  createdFrom: "",
  createdTo: "",
  status: "all",
};

const attachmentColumns: Record<InsiteReportType, string | null> = {
  install_reports: "install_report_id",
  markouts: "markout_id",
  flha: null,
  inspection_reports: "inspection_report_id",
};

type UseInsiteReportsParams = {
  type: InsiteReportType;
  jobId: number | null;
  pagination: PaginationState;
  filters: InsiteReportFilters;
};

export function useInsiteReports({
  type,
  jobId,
  pagination,
  filters,
}: UseInsiteReportsParams) {
  const { supabase, isAuthenticated, isLoading: isAuthLoading } = useSupabase();

  return useQuery({
    queryKey: ["insite-reports", type, jobId, pagination, filters],
    queryFn: async () => {
      const attachmentColumn = attachmentColumns[type];
      let matchingJobIds: number[] | null = null;

      if (filters.address.trim()) {
        const searchAddress = filters.address.trim();

        const { data: salesOrders, error: salesOrdersError } = await supabase
          .from("sales_orders")
          .select("id")
          .or(
            [
              `shipping_street.ilike.%${searchAddress}%`,
              `shipping_city.ilike.%${searchAddress}%`,
              `shipping_province.ilike.%${searchAddress}%`,
            ].join(","),
          )
          .limit(5000);

        if (salesOrdersError) throw salesOrdersError;

        const salesOrderIds = (salesOrders ?? []).map((order) => order.id);

        if (!salesOrderIds.length) {
          return { reports: [] as InsiteReport[], count: 0 };
        }

        const { data: jobs, error: jobsError } = await supabase
          .from("jobs")
          .select("id")
          .in("sales_order_id", salesOrderIds);

        if (jobsError) throw jobsError;

        matchingJobIds = (jobs ?? []).map((job) => job.id);

        if (!matchingJobIds.length) {
          return { reports: [] as InsiteReport[], count: 0 };
        }
      }

      if (filters.jobNumber.trim()) {
        const { data, error } = await supabase
          .from("jobs")
          .select("id")
          .ilike("job_number", `%${filters.jobNumber.trim()}%`)
          .limit(5000);

        if (error) throw error;

        const ids = (data ?? []).map((job) => job.id);

        matchingJobIds =
          matchingJobIds === null
            ? ids
            : matchingJobIds.filter((id) => ids.includes(id));

        if (!matchingJobIds.length) {
          return { reports: [] as InsiteReport[], count: 0 };
        }
      }

      let query = (supabase.schema("insite") as any)
        .from(type)
        .select(
          type === "flha"
            ? "id, job_id, hazards, acknowledgement, submitted_by, created_at, updated_at"
            : type === "install_reports" || type === "inspection_reports"
              ? "id, job_id, details, submitted_by, created_at, updated_at, status"
              : "id, job_id, details, submitted_by, created_at, updated_at",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (jobId !== null) {
        query = query.eq("job_id", jobId);
      }

      if (matchingJobIds !== null) {
        query = query.in("job_id", matchingJobIds);
      }

      if (
        filters.status !== "all" &&
        (type === "install_reports" || type === "inspection_reports")
      ) {
        query = query.eq("status", filters.status);
      }

      if (filters.installer.trim()) {
        query = query.ilike("submitted_by", `%${filters.installer.trim()}%`);
      }

      if (filters.createdFrom) {
        query = query.gte(
          "created_at",
          dayjs(filters.createdFrom).startOf("day").toISOString(),
        );
      }

      if (filters.createdTo) {
        query = query.lt(
          "created_at",
          dayjs(filters.createdTo).add(1, "day").startOf("day").toISOString(),
        );
      }

      const from = pagination.pageIndex * pagination.pageSize;
      const to = from + pagination.pageSize - 1;

      const { data: rows, error, count } = await query.range(from, to);

      if (error) throw error;

      if (!rows?.length) {
        return {
          reports: [] as InsiteReport[],
          count: count ?? 0,
        };
      }

      const jobIds = [
        ...new Set(rows.map((report: { job_id: number }) => report.job_id)),
      ];
      const reportIds = rows.map((report: { id: number }) => report.id);

      const [{ data: jobs, error: jobsError }, attachmentResult] =
        await Promise.all([
          supabase
            .from("jobs")
            .select("id, job_number, sales_order_id")
            .in("id", jobIds),
          attachmentColumn
            ? supabase
                .from("job_attachments")
                .select(attachmentColumn)
                .in(attachmentColumn, reportIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
      if (jobsError) throw jobsError;
      if (attachmentResult.error) throw attachmentResult.error;

      const jobNumberById = new Map(
        (jobs ?? []).map((job) => [job.id, job.job_number]),
      );

      const salesOrderIds = [
        ...new Set(
          (jobs ?? [])
            .map((job) => job.sales_order_id)
            .filter((id): id is number => id != null),
        ),
      ];

      const { data: salesOrders, error: salesOrdersError } =
        salesOrderIds.length
          ? await supabase
              .from("sales_orders")
              .select("id, shipping_street, shipping_city, shipping_province")
              .in("id", salesOrderIds)
          : { data: [], error: null };

      if (salesOrdersError) throw salesOrdersError;

      const addressBySalesOrderId = new Map(
        (salesOrders ?? []).map((order) => {
          const address = [
            order.shipping_street,
            order.shipping_city,
            order.shipping_province,
          ]
            .filter(Boolean)
            .join(", ");

          return [order.id, address || null];
        }),
      );

      const addressByJobId = new Map(
        (jobs ?? []).map((job) => [
          job.id,
          job.sales_order_id == null
            ? null
            : (addressBySalesOrderId.get(job.sales_order_id) ?? null),
        ]),
      );
      const attachmentCounts = new Map<number, number>();

      if (attachmentColumn) {
        for (const row of attachmentResult.data ?? []) {
          const id = (row as Record<string, number>)[attachmentColumn];

          if (id != null) {
            attachmentCounts.set(id, (attachmentCounts.get(id) ?? 0) + 1);
          }
        }
      }

      return {
        reports: rows.map((report: any) => {
          const jobNumber = jobNumberById.get(report.job_id) ?? null;

          const reportDetails =
            type === "flha"
              ? {
                  ...(report.hazards && typeof report.hazards === "object"
                    ? report.hazards
                    : {}),
                  acknowledgement: report.acknowledgement,
                }
              : report.details;

          return {
            ...report,
            details: reportDetails ?? {},
            job_number: jobNumber == null ? null : String(jobNumber),
            address: addressByJobId.get(report.job_id) ?? null,
            attachment_count: attachmentCounts.get(report.id) ?? 0,
            status: report.status === "reviewed" ? "reviewed" : "unprocessed",
          } as InsiteReport;
        }),
        count: count ?? 0,
      };
    },
    enabled: !isAuthLoading && isAuthenticated,
    placeholderData: (previousData) => previousData,
    staleTime: 5000,
  });
}
