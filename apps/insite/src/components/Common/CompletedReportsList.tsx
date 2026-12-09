import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSupabase } from "@/hooks/useSupabase";
import type { FormType } from "@/hooks/useFormDetails";

type Period = "today" | "week" | "all";

type CompletedReport = {
  id: number;
  job_id: number;
  submitted_by: string;
  created_at: string;
  updated_at: string | null;
  form_type: FormType;
  job_number?: string | number | null;
};

type JobLabel = {
  base: string;
  suffixes: string[];
};

const REPORT_TYPES: { type: FormType; label: string; route: string }[] = [
  { type: "inspection_reports", label: "Inspection", route: "/inspection-reports" },
  { type: "install_reports", label: "Installation", route: "/install-reports" },
  { type: "markouts", label: "Markout", route: "/markouts" },
  { type: "flha", label: "FLHA", route: "/flha" },
];

function getStart(period: Exclude<Period, "all">) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === "week") {
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  }
  return date.toISOString();
}

function getReportLabel(type: FormType) {
  return REPORT_TYPES.find((item) => item.type === type)?.label ?? "Report";
}

export function CompletedReportsList() {
  const { supabase, user } = useSupabase();
  const router = useRouter();
  const username =
    user?.user_metadata?.username || user?.email?.split("@")[0] || "";
  const [period, setPeriod] = useState<Period>("today");
  const [reports, setReports] = useState<CompletedReport[]>([]);
  const [jobLabels, setJobLabels] = useState<Record<number, JobLabel>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!username) {
      setReports([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const loadType = async (formType: FormType): Promise<CompletedReport[]> => {
        const pageSize = 500;
        let offset = 0;
        const rows: CompletedReport[] = [];

        while (true) {
          let query = supabase
            .schema("insite")
            .from(formType)
            .select("id, job_id, submitted_by, created_at, updated_at")
            .eq("submitted_by", username)
            .order("created_at", { ascending: false });

          if (period !== "all") {
            query = query.gte("created_at", getStart(period));
          }

          const { data, error: queryError } = await query.range(
            offset,
            offset + pageSize - 1,
          );
          if (queryError) throw queryError;

          const page = (data ?? []).map((row) => ({
            ...row,
            form_type: formType,
          })) as CompletedReport[];

          rows.push(...page);
          if (page.length < pageSize) break;
          offset += pageSize;
        }

        return rows;
      };

      const results = await Promise.all(
        REPORT_TYPES.map(({ type }) => loadType(type)),
      );
      const combined = results
        .flat()
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime(),
        );

      const jobIds = [...new Set(combined.map((report) => report.job_id))];
      const labelsByJobId: Record<number, JobLabel> = {};

      if (jobIds.length > 0) {
        const { data: reportJobs, error: jobsError } = await supabase
          .from("jobs")
          .select("id, job_number, job_base_number, job_suffix")
          .in("id", jobIds);

        if (jobsError) throw jobsError;

        const baseNumbers = [
          ...new Set(
            (reportJobs ?? [])
              .map((job) => job.job_base_number)
              .filter((value): value is string => Boolean(value)),
          ),
        ];

        const { data: variants, error: variantsError } =
          baseNumbers.length > 0
            ? await supabase
                .from("jobs")
                .select("id, job_number, job_base_number, job_suffix")
                .in("job_base_number", baseNumbers)
            : { data: [], error: null };

        if (variantsError) throw variantsError;

        const suffixesByBase = new Map<string, string[]>();
        (variants ?? []).forEach((job) => {
          if (!job.job_base_number || !job.job_suffix) return;
          const current = suffixesByBase.get(job.job_base_number) ?? [];
          current.push(job.job_suffix);
          suffixesByBase.set(job.job_base_number, current);
        });

        (reportJobs ?? []).forEach((job) => {
          const base = job.job_base_number || String(job.job_number ?? job.id);
          labelsByJobId[job.id] = {
            base,
            suffixes: [...new Set(suffixesByBase.get(base) ?? [])].sort(),
          };
        });
      }

      setJobLabels(labelsByJobId);
      setReports(combined);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to load your completed reports.",
      );
    } finally {
      setLoading(false);
    }
  }, [supabase, username, period]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openReport = (report: CompletedReport) => {
    const route = REPORT_TYPES.find(
      (item) => item.type === report.form_type,
    )?.route;
    if (route) router.push(`${route}/${report.id}?returnTo=%2F` as never);
  };

  return (
    <View>
      <View className="mb-4 flex-row rounded-xl border border-[#E9E8F1] bg-white p-1">
        {(["today", "week", "all"] as Period[]).map((value) => (
          <Pressable
            key={value}
            onPress={() => setPeriod(value)}
            className={`flex-1 items-center rounded-lg py-2 ${
              period === value ? "bg-[#5141A5]" : "bg-white"
            }`}
          >
            <Text
              className={`text-sm font-semibold ${
                period === value ? "text-white" : "text-[#68677D]"
              }`}
            >
              {value === "week" ? "This Week" : value === "all" ? "All" : "Today"}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View className="items-center rounded-xl bg-white py-8">
          <ActivityIndicator color="#6654D9" />
          <Text className="mt-2 text-sm text-[#85849A]">
            Loading your completed reports...
          </Text>
        </View>
      ) : error ? (
        <View className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <Text className="text-sm text-rose-700">{error}</Text>
          <Pressable onPress={() => void load()}>
            <Text className="mt-2 font-semibold text-rose-700">Retry</Text>
          </Pressable>
        </View>
      ) : reports.length === 0 ? (
        <View className="items-center rounded-xl border border-[#E9E8F1] bg-white p-6">
          <Text className="font-semibold text-[#302D4B]">
            No completed reports
          </Text>
          <Text className="mt-1 text-center text-sm text-[#85849A]">
            Reports you submit will appear here, regardless of which job they belong to.
          </Text>
        </View>
      ) : (
        <View>
          {reports.map((report) => (
            <Pressable
              key={`${report.form_type}-${report.id}`}
              onPress={() => openReport(report)}
              className="mb-3 rounded-xl border border-[#E9E8F1] bg-white p-4 active:bg-[#F1EEFF]"
            >
              <View className="flex-row items-center justify-between">
                <Text className="font-bold text-[#302D4B]">
                  {getReportLabel(report.form_type)} #{report.id}
                </Text>
                <Text className="text-xs font-semibold text-emerald-700">
                  Completed
                </Text>
              </View>
              <View className="mt-2 flex-row flex-wrap items-center gap-2">
                <View className="rounded-md border border-slate-900 bg-[#5141A5] px-2.5 py-1">
                  <Text className="text-xs font-bold text-white">
                    #{jobLabels[report.job_id]?.base ?? report.job_number ?? report.job_id}
                  </Text>
                </View>
                {(jobLabels[report.job_id]?.suffixes.length ?? 0) > 0 && (
                  <View className="rounded border border-[#E9E8F1] bg-[#F1EEFF] px-2 py-1">
                    <Text className="text-xs font-semibold text-[#68677D]">
                      - {jobLabels[report.job_id]?.suffixes?.join(", ")}
                    </Text>
                  </View>
                )}
              </View>
              <Text className="mt-1 text-xs text-[#85849A]">
                {new Date(report.created_at).toLocaleString()}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
