import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "@/hooks/useSupabase";
import {
  PaginationState,
  ColumnFiltersState,
  SortingState,
} from "@tanstack/react-table";
import dayjs from "dayjs";
import { Views } from "@/types/db";

type PlantProductionViewRow = Views<"plant_production_view">;

interface UsePlantTableParams {
  pagination: PaginationState;
  columnFilters: ColumnFiltersState;
  sorting: SortingState;
}

export function useProductionScheduleTable({
  pagination,
  columnFilters,
  sorting,
}: UsePlantTableParams) {
  const { supabase, isAuthenticated } = useSupabase();

  const applyFilters = (query: any) => {
    const showPrior = Boolean(
      columnFilters.find((f) => f.id === "show_prior")?.value,
    );
    const hasDateRange = columnFilters.some(
      (f) =>
        f.id === "wrap_date_range" &&
        Array.isArray(f.value) &&
        f.value[0] &&
        f.value[1],
    );

    // Default: cap past dates to 1 year ago (while keeping null/unscheduled dates) unless "Show Prior" is enabled
    if (!showPrior && !hasDateRange) {
      const oneYearAgo = dayjs().subtract(1, "year").format("YYYY-MM-DD");
      query = query.or(`wrap_date.gte.${oneYearAgo},wrap_date.is.null`);
    }

    columnFilters.forEach(({ id, value }) => {
      if (id === "show_prior") return;

      if (id === "wrap_date_range" && Array.isArray(value)) {
        const [start, end] = value;
        if (start && end) {
          if (!showPrior) {
            query = query.gte("wrap_date", dayjs(start).format("YYYY-MM-DD"));
          }
          query = query.lte("wrap_date", dayjs(end).format("YYYY-MM-DD"));
        }
        return;
      }

      const valStr = String(value || "").trim();
      if (!valStr) return;

      switch (id) {
        case "job_number":
          query = query.ilike("job_number", `%${valStr}%`);
          break;
        case "client":
          query = query.ilike("client_name", `%${valStr}%`);
          break;
        case "address":
          query = query.or(
            `shipping_street.ilike.%${valStr}%,shipping_city.ilike.%${valStr}%`,
          );
          break;
      }
    });

    return query;
  };

  return useQuery({
    queryKey: ["plant_production_table", pagination, columnFilters, sorting],
    queryFn: async () => {
      const baseDateQuery = applyFilters(
        supabase.from("plant_production_view").select("wrap_date"),
      );

      const { data: dateRows, error: dateError } = await baseDateQuery;
      if (dateError) throw new Error(dateError.message);

      const uniqueDates: (string | null)[] = Array.from(
        new Set<string | null>(
          (dateRows ?? []).map(
            (r: { wrap_date: string | null }) => r.wrap_date,
          ),
        ),
      ).sort((a, b) => {
        if (a === null) return -1;
        if (b === null) return 1;
        return a.localeCompare(b);
      });

      const from = pagination.pageIndex * pagination.pageSize;
      const targetDates = uniqueDates.slice(from, from + pagination.pageSize);

      if (targetDates.length === 0) {
        return { data: [], count: 0 };
      }

      const nonNullDates = targetDates.filter((d): d is string => d !== null);
      const hasNullDate = targetDates.includes(null);

      let jobQuery = applyFilters(
        supabase.from("plant_production_view").select("*"),
      );

      if (hasNullDate && nonNullDates.length > 0) {
        jobQuery = jobQuery.or(
          `wrap_date.is.null,wrap_date.in.(${nonNullDates.join(",")})`,
        );
      } else if (hasNullDate) {
        jobQuery = jobQuery.is("wrap_date", null);
      } else {
        jobQuery = jobQuery.in("wrap_date", nonNullDates);
      }

      const sortField = sorting.length > 0 ? sorting[0].id : "wrap_date";
      const sortAsc = sorting.length > 0 ? !sorting[0].desc : true;

      jobQuery = jobQuery
        .order(sortField, { ascending: sortAsc })
        .order("job_number", { ascending: true });

      const { data: jobs, error: jobError } = await jobQuery;
      if (jobError) throw new Error(jobError.message);

      return {
        data: jobs as PlantProductionViewRow[],
        count: uniqueDates.length,
      };
    },
    enabled: isAuthenticated,
    placeholderData: (previousData) => previousData,
  });
}
