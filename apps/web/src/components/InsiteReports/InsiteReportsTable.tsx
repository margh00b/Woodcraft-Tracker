"use client";

import {
  Accordion,
  Alert,
  Badge,
  Box,
  Button,
  Center,
  Divider,
  Flex,
  Grid,
  Group,
  Loader,
  Pagination,
  Paper,
  ScrollArea,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
  rem,
} from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import type { PaginationState } from "@tanstack/react-table";
import { TbEye, TbFilterOff, TbPhoto, TbSearch } from "react-icons/tb";
import type {
  InsiteReport,
  InsiteReportFilters,
  InsiteReportStatus,
  InsiteReportType,
} from "@/hooks/useInsiteReports";
import { useSupabase } from "@/hooks/useSupabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatDate } from "@/utils/installationReportUtils";

type InsiteReportsTableProps = {
  reportLabel: string;
  jobId: number | null;
  reports: InsiteReport[];
  total: number;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  filters: InsiteReportFilters;
  onFiltersChange: (filters: InsiteReportFilters) => void;
  pagination: PaginationState;
  onPaginationChange: (pagination: PaginationState) => void;
  onSelectReport: (report: InsiteReport) => void;
  showAttachments?: boolean;
  reportType?: InsiteReportType;
};

export default function InsiteReportsTable({
  reportLabel,
  jobId,
  reports,
  total,
  isLoading,
  isError,
  error,
  isFetching,
  filters,
  onFiltersChange,
  pagination,
  onPaginationChange,
  onSelectReport,
  showAttachments = true,
  reportType,
}: InsiteReportsTableProps) {
  const { supabase } = useSupabase();
  const queryClient = useQueryClient();
  const [statusError, setStatusError] = useState<string | null>(null);

  const hasReviewStatus =
    reportType === "install_reports" || reportType === "inspection_reports";

  const updateStatus = useMutation({
    mutationFn: async ({
      reportId,
      status,
    }: {
      reportId: number;
      status: InsiteReportStatus;
    }) => {
      if (!hasReviewStatus || !reportType) {
        throw new Error("Review status is not available for this report type.");
      }

      const { error } = await (supabase.schema("insite") as any)
        .from(reportType)
        .update({ status })
        .eq("id", reportId);

      if (error) throw error;
    },

    onSuccess: async () => {
      setStatusError(null);

      if (reportType) {
        await queryClient.invalidateQueries({
          queryKey: ["insite-reports", reportType],
        });
      }
    },

    onError: (error) => {
      setStatusError(
        error instanceof Error
          ? error.message
          : "Unable to update report status.",
      );
    },
  });

  const pageCount = Math.max(1, Math.ceil(total / pagination.pageSize));

  const hasFilters = Object.entries(filters).some(([key, value]) =>
    key === "status" ? value !== "all" : Boolean(value),
  );

  const normalizedReportLabel =
    reportLabel.toLowerCase() === "installation report"
      ? "Installation Report"
      : reportLabel;

  const updateFilter = (key: keyof InsiteReportFilters, value: string) => {
    onFiltersChange({ ...filters, [key]: value });
    onPaginationChange({ ...pagination, pageIndex: 0 });
  };

  const clearFilters = () => {
    onFiltersChange({
      jobNumber: "",
      address: "",
      installer: "",
      createdFrom: "",
      createdTo: "",
      status: "all",
    });

    onPaginationChange({ ...pagination, pageIndex: 0 });
  };

  const handleDateRangeChange = (from: string | null, to: string | null) => {
    onFiltersChange({
      ...filters,
      createdFrom: from ?? "",
      createdTo: to ?? "",
    });

    onPaginationChange({ ...pagination, pageIndex: 0 });
  };

  return (
    <Box
      style={{
        display: "flex",
        flexDirection: "column",

        height: "100%",
        minHeight: 0,
        position: "relative",
      }}
      fz="xs"
    >
      {/* Page heading */}
      <Stack gap={6}>
        {/* Search filters */}
        <Accordion variant="contained" radius="md" mb="xs">
          <Accordion.Item value="search-filters" w="100%">
            <Accordion.Control
              icon={<TbSearch size={14} />}
              style={{ fontSize: 13 }}
              styles={{
                label: {
                  padding: 6,
                },
              }}
            >
              Search Filters
            </Accordion.Control>

            <Accordion.Panel
              styles={{
                content: {
                  padding: 8,
                },
              }}
            >
              {jobId === null ? (
                <Stack gap="sm">
                  <Grid columns={12} gutter="sm">
                    <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                      <TextInput
                        size="xs"
                        label="Job Number"
                        placeholder="Search job number"
                        leftSection={<TbSearch size={14} />}
                        value={filters.jobNumber}
                        onChange={(event) =>
                          updateFilter("jobNumber", event.currentTarget.value)
                        }
                      />
                    </Grid.Col>

                    <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                      <TextInput
                        size="xs"
                        label="Site Address"
                        placeholder="Street or city"
                        value={filters.address}
                        onChange={(event) =>
                          updateFilter("address", event.currentTarget.value)
                        }
                      />
                    </Grid.Col>

                    <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                      <TextInput
                        size="xs"
                        label="Submitted By"
                        placeholder="Name"
                        value={filters.installer}
                        onChange={(event) =>
                          updateFilter("installer", event.currentTarget.value)
                        }
                      />
                    </Grid.Col>

                    {hasReviewStatus && (
                      <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                        <Select
                          size="xs"
                          label="Review Status"
                          value={filters.status}
                          data={[
                            {
                              value: "all",
                              label: "All statuses",
                            },
                            {
                              value: "unprocessed",
                              label: "Unprocessed",
                            },
                            {
                              value: "reviewed",
                              label: "Reviewed",
                            },
                          ]}
                          onChange={(value) =>
                            updateFilter("status", value ?? "all")
                          }
                          allowDeselect={false}
                        />
                      </Grid.Col>
                    )}

                    <Grid.Col span={{ base: 12, sm: 6, md: 4 }}>
                      <DatePickerInput
                        size="xs"
                        type="range"
                        allowSingleDateInRange
                        label="Submission Date"
                        placeholder="Filter by range"
                        clearable
                        value={[
                          filters.createdFrom
                            ? new Date(`${filters.createdFrom}T12:00:00`)
                            : null,
                          filters.createdTo
                            ? new Date(`${filters.createdTo}T12:00:00`)
                            : null,
                        ]}
                        onChange={([from, to]) =>
                          handleDateRangeChange(from, to)
                        }
                        valueFormat="YYYY-MM-DD"
                      />
                    </Grid.Col>
                  </Grid>

                  <Divider variant="dashed" />

                  <Group justify="space-between" align="center">
                    <Text size="xs" c="dimmed">
                      {hasFilters
                        ? "Showing matching submissions"
                        : "Showing the most recent submissions"}
                    </Text>

                    <Button
                      size="xs"
                      variant="default"
                      leftSection={<TbFilterOff size={13} />}
                      onClick={clearFilters}
                      disabled={!hasFilters}
                    >
                      Clear filters
                    </Button>
                  </Group>
                </Stack>
              ) : hasReviewStatus ? (
                <Group justify="flex-end">
                  <Select
                    size="xs"
                    w={200}
                    label="Review Status"
                    value={filters.status}
                    data={[
                      {
                        value: "all",
                        label: "All statuses",
                      },
                      {
                        value: "unprocessed",
                        label: "Unprocessed",
                      },
                      {
                        value: "reviewed",
                        label: "Reviewed",
                      },
                    ]}
                    onChange={(value) => updateFilter("status", value ?? "all")}
                    allowDeselect={false}
                  />
                </Group>
              ) : (
                <Text size="xs" c="dimmed">
                  No additional filters are available for this report.
                </Text>
              )}
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      </Stack>

      {/* Status update error */}
      {statusError && (
        <Alert
          color="red"
          title="Status update failed"
          mb="xs"
          withCloseButton
          onClose={() => setStatusError(null)}
        >
          {statusError}
        </Alert>
      )}

      {/* Reports table */}
      <Paper
        withBorder
        radius="lg"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {isLoading ? (
          <Center style={{ flex: 1, minHeight: 220 }}>
            <Stack align="center" gap="sm">
              <Loader color="violet" />

              <Text size="sm" c="dimmed">
                Loading {normalizedReportLabel.toLowerCase()}s...
              </Text>
            </Stack>
          </Center>
        ) : isError ? (
          <Center p="xl" style={{ flex: 1 }}>
            <Alert
              color="red"
              title={`Unable to load ${normalizedReportLabel.toLowerCase()}s`}
              maw={600}
            >
              {error instanceof Error
                ? error.message
                : "An unexpected error occurred."}
            </Alert>
          </Center>
        ) : reports.length === 0 ? (
          <Center style={{ flex: 1, minHeight: 260 }} p="xl">
            <Stack align="center" gap="sm">
              <ThemeIcon size={48} radius="xl" color="gray" variant="light">
                <TbSearch size={20} />
              </ThemeIcon>

              <Text fw={600}>
                {hasFilters
                  ? "No matching submissions"
                  : `No ${normalizedReportLabel.toLowerCase()}s found`}
              </Text>

              <Text size="sm" c="dimmed" ta="center" maw={380}>
                {hasFilters
                  ? "Try changing or clearing your filters."
                  : `Submitted Insite ${normalizedReportLabel.toLowerCase()}s will appear here.`}
              </Text>

              {hasFilters && (
                <Button
                  size="xs"
                  variant="light"
                  color="violet"
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              )}
            </Stack>
          </Center>
        ) : (
          <ScrollArea
            style={{
              flex: 1,
              minHeight: 0,
            }}
            type="auto"
          >
            <Table
              striped
              highlightOnHover
              stickyHeader
              withColumnBorders
              layout="fixed"
              miw={850}
              styles={{
                thead: {
                  background: "var(--mantine-color-gray-0)",
                },
                th: {
                  padding: `${rem(10)} ${rem(12)}`,
                  borderBottom: "1px solid var(--mantine-color-gray-3)",
                  textAlign: "center",
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  fontSize: rem(12),
                },
                td: {
                  padding: `${rem(10)} ${rem(12)}`,
                  borderBottom: "1px solid var(--mantine-color-gray-2)",
                  textAlign: "center",
                  verticalAlign: "middle",
                  fontSize: rem(12),
                },
              }}
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={110}>Job #</Table.Th>
                  <Table.Th>Site Address</Table.Th>
                  <Table.Th w={160}>Submitted</Table.Th>
                  <Table.Th w={170}>Submitted By</Table.Th>

                  {hasReviewStatus && (
                    <Table.Th w={150}>Review Status</Table.Th>
                  )}

                  {showAttachments && <Table.Th w={110}>Attachments</Table.Th>}

                  <Table.Th w={100}>Action</Table.Th>
                </Table.Tr>
              </Table.Thead>

              <Table.Tbody>
                {reports.map((report) => (
                  <Table.Tr key={report.id}>
                    <Table.Td>
                      <Badge
                        variant="light"
                        color="violet"
                        radius="sm"
                        size="sm"
                      >
                        {report.job_number?.split("-")[0] ?? report.job_id}
                      </Badge>
                    </Table.Td>

                    <Table.Td>
                      <Tooltip
                        label={report.address || "No address available"}
                        openDelay={400}
                      >
                        <Text size="xs" truncate="end" w="100%">
                          {report.address || "—"}
                        </Text>
                      </Tooltip>
                    </Table.Td>

                    <Table.Td>
                      <Text size="xs">{formatDate(report.created_at)}</Text>
                    </Table.Td>

                    <Table.Td>
                      <Text size="xs" fw={500} truncate="end">
                        {report.submitted_by || "—"}
                      </Text>
                    </Table.Td>

                    {hasReviewStatus && (
                      <Table.Td>
                        <Select
                          size="xs"
                          w={135}
                          mx="auto"
                          value={report.status}
                          data={[
                            {
                              value: "unprocessed",
                              label: "Unprocessed",
                            },
                            {
                              value: "reviewed",
                              label: "Reviewed",
                            },
                          ]}
                          disabled={updateStatus.isPending}
                          onChange={(value) => {
                            if (
                              value === "unprocessed" ||
                              value === "reviewed"
                            ) {
                              updateStatus.mutate({
                                reportId: report.id,
                                status: value,
                              });
                            }
                          }}
                          allowDeselect={false}
                        />
                      </Table.Td>
                    )}

                    {showAttachments && (
                      <Table.Td>
                        <Badge
                          variant="light"
                          color={report.attachment_count ? "blue" : "gray"}
                          radius="sm"
                          size="sm"
                          leftSection={
                            report.attachment_count ? (
                              <TbPhoto size={11} />
                            ) : undefined
                          }
                        >
                          {report.attachment_count}
                        </Badge>
                      </Table.Td>
                    )}

                    <Table.Td>
                      <Tooltip
                        label={`View ${normalizedReportLabel.toLowerCase()} details`}
                      >
                        <Button
                          size="xs"
                          radius="md"
                          variant="light"
                          color="violet"
                          leftSection={<TbEye size={14} />}
                          onClick={() => onSelectReport(report)}
                        >
                          View
                        </Button>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
        )}

        {/* Pagination footer */}
        <Divider />

        <Flex
          justify="space-between"
          align="center"
          wrap="wrap"
          gap="sm"
          p="md"
        >
          <Text size="xs" c="dimmed">
            {total === 0
              ? `No ${normalizedReportLabel.toLowerCase()}s`
              : `Showing ${
                  pagination.pageIndex * pagination.pageSize + 1
                }–${Math.min(
                  (pagination.pageIndex + 1) * pagination.pageSize,
                  total,
                )} of ${total} ${normalizedReportLabel.toLowerCase()}s`}
          </Text>
          <Badge variant="light" color="violet" radius="sm" size="lg">
            {total}{" "}
            {total === 1
              ? normalizedReportLabel.toLowerCase()
              : `${normalizedReportLabel.toLowerCase()}s`}
          </Badge>
          <Group gap="sm">
            {isFetching && !isLoading && <Loader size="xs" color="violet" />}

            <Pagination
              size="sm"
              radius="md"
              color="violet"
              withEdges
              total={pageCount}
              value={pagination.pageIndex + 1}
              onChange={(page) =>
                onPaginationChange({
                  ...pagination,
                  pageIndex: page - 1,
                })
              }
              disabled={isFetching || total === 0}
            />
          </Group>
        </Flex>
      </Paper>
    </Box>
  );
}
