import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "@/hooks/useSupabase";
import {
  PaginationState,
  ColumnFiltersState,
  SortingState,
} from "@tanstack/react-table";
import dayjs from "dayjs";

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
  return useQuery({
    queryKey: ["plant_production_table", pagination, columnFilters, sorting],
    queryFn: async () => {
      let query = supabase
        .from("plant_production_view")
        .select(
          "wrap_date, job_number, cabinet_box, client_name, shipping_street, shipping_city",
        );
      const showPrior = Boolean(
        columnFilters.find((f) => f.id === "show_prior")?.value,
      );
      const hasDateRange = columnFilters.some(
        (f) =>
          f.id === "wrap_date_range" &&
          Array.isArray(f.value) &&
          (f.value[0] || f.value[1]),
      );

      if (!showPrior && !hasDateRange) {
        query = query.or(
          `wrap_date.gte.${dayjs().subtract(1, "year").format("YYYY-MM-DD")},wrap_date.is.null`,
        );
      }

      for (const { id, value } of columnFilters) {
        if (id === "show_prior") continue;
        if (id === "wrap_date_range" && Array.isArray(value)) {
          const [start, end] = value;
          if (start && !showPrior) {
            query = query.gte("wrap_date", dayjs(start).format("YYYY-MM-DD"));
          }
          if (end) {
            query = query.lte("wrap_date", dayjs(end).format("YYYY-MM-DD"));
          }
          continue;
        }
        const term = String(value || "").trim();
        if (!term) continue;
        if (id === "job_number") query = query.ilike("job_number", `%${term}%`);
        if (id === "client") query = query.ilike("client_name", `%${term}%`);
        if (id === "address")
          query = query.or(
            `shipping_street.ilike.%${term}%,shipping_city.ilike.%${term}%`,
          );
      }
      const { data: rows, error } = await query;
      if (error) throw new Error(error.message);
      const groups = new Map<
        string,
        { date: string; boxes: number; jobs: Set<string> }
      >();
      for (const row of rows || []) {
        const date = row.wrap_date || "Unscheduled";
        const group = groups.get(date) || {
          date,
          boxes: 0,
          jobs: new Set<string>(),
        };
        group.boxes += row.cabinet_box || 0;
        group.jobs.add((row.job_number || "").split("-")[0].trim());
        groups.set(date, group);
      }
      const allGroups = Array.from(groups.values())
        .map((group) => ({
          date: group.date,
          count: group.jobs.size,
          boxes: group.boxes,
        }))
        .sort((a, b) => {
          if (a.date === "Unscheduled") return -1;
          if (b.date === "Unscheduled") return 1;
          return a.date.localeCompare(b.date);
        });
      const from = pagination.pageIndex * pagination.pageSize;
      return {
        groups: allGroups.slice(from, from + pagination.pageSize),
        count: allGroups.length,
        data: [],
      };
    },
    enabled: isAuthenticated,
    placeholderData: (previousData) => previousData,
  });
}
