"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@mantine/form";
import { useSupabase } from "@/hooks/useSupabase";
import { Tables, TablesUpdate } from "@/types/db";
import utc from "dayjs/plugin/utc";
import {
  Container,
  Paper,
  Group,
  Text,
  Switch,
  Button,
  SimpleGrid,
  Loader,
  Center,
  Divider,
  Select,
  Box,
  Timeline,
  TimelineItem,
  Grid,
  Textarea,
  Badge,
  Modal,
  Menu,
  Tooltip,
  ThemeIcon,
  ActionIcon,
  Stack,
  Collapse,
  Fieldset,
  rem,
  Table,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { DateInput } from "@mantine/dates";
import dayjs from "dayjs";
import { notifications } from "@mantine/notifications";
import {
  FaCalendarCheck,
  FaCheckCircle,
  FaCogs,
  FaCut,
  FaDoorOpen,
  FaIndustry,
  FaPaintBrush,
  FaTools,
  FaPlus,
  FaTruckLoading,
  FaBoxOpen,
  FaExclamationTriangle,
  FaClipboardList,
  FaWarehouse,
  FaChevronDown,
  FaCheck,
} from "react-icons/fa";

import CabinetSpecs from "@/components/Shared/CabinetSpecs/CabinetSpecs";
import ClientInfo from "@/components/Shared/ClientInfo/ClientInfo";
import RelatedServiceOrders from "@/components/Shared/RelatedServiceOrders/RelatedServiceOrders";
import AddBackorderModal from "../AddBOModal/AddBOModal";
import RelatedBackorders from "@/components/Shared/RelatedBO/RelatedBO";
import AddInstaller from "@/components/Installers/AddInstaller/AddInstaller";
import OrderDetails from "@/components/Shared/OrderDetails/OrderDetails";
import { useNavigationGuard } from "@/providers/NavigationGuardProvider";
import { zodResolver } from "@/utils/zodResolver/zodResolver";
import { installationSchema } from "@/zod/install.schema";
import { colors, gradients, linearGradients } from "@/theme";
import JobAttachments from "@/components/Shared/JobAttachments/JobAttachments";
import SiteVisitModal from "@/components/Sitevisits/SiteVisitModal/SiteVisitModal";
import WarehouseTrackingModal from "@/components/Shared/WarehouseTrackingModal/WarehouseTrackingModal";
import PlantActuals from "@/components/Shared/PlantActuals/PlantActuals";

dayjs.extend(utc);
type InstallationType = Tables<"installation">;
type ProductionScheduleType = Tables<"production_schedule">;

type CombinedInstallFormValues = TablesUpdate<"installation"> & {
  prod_id: number;
  ship_schedule: string | null;
  ship_status: Tables<"production_schedule">["ship_status"];
  order_type: Tables<"sales_orders">["order_type"] | null;
};

type InstallerLookup = Pick<
  Tables<"installers">,
  "installer_id" | "company_name" | "first_name" | "last_name"
>;
type JoinedCabinet = Tables<"cabinets"> & {
  door_styles: { name: string } | null | undefined;
  species: { Species: string } | null | undefined;
  colors: { Name: string } | null | undefined;
};

type JobData = Tables<"jobs"> & {
  installation: InstallationType | null;
  production_schedule: Tables<"production_schedule"> | null;
  site_visits: Tables<"site_visits">[] | null;
  warehouse_tracking: Tables<"warehouse_tracking"> | null;
  sales_orders:
    | (Tables<"sales_orders"> & {
        client: Tables<"client"> | null;
        cabinet: JoinedCabinet | null;
      })
    | null;
};
export default function InstallationEditor({ jobId }: { jobId: number }) {
  const router = useRouter();
  const { supabase, isAuthenticated } = useSupabase();
  const queryClient = useQueryClient();

  const [isBackorderPromptOpen, setIsBackorderPromptOpen] = useState(false);
  const [isAddBackorderModalOpen, setIsAddBackorderModalOpen] = useState(false);
  const [isWarehouseModalOpen, setIsWarehouseModalOpen] = useState(false);
  const [isWarehouseUncheckModalOpen, setIsWarehouseUncheckModalOpen] =
    useState(false);

  const [
    isAddInstallerOpen,
    { open: openAddInstaller, close: closeAddInstaller },
  ] = useDisclosure(false);

  const [
    siteVisitModalOpen,
    { open: openSiteVisitModal, close: closeSiteVisitModal },
  ] = useDisclosure(false);
  const [selectedVisit, setSelectedVisit] = useState<any>(null);

  const [completionModalOpen, setCompletionModalOpen] = useState(false);
  const [targetCompletionField, setTargetCompletionField] = useState<
    "installation_completed" | "inspection_completed" | null
  >(null);
  const [completionDateInput, setCompletionDateInput] = useState<Date | null>(
    new Date(),
  );
  const { data: jobData, isLoading: isJobLoading } = useQuery<JobData>({
    queryKey: ["installation-editor", jobId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select(
          `
          id,
          job_number,
          job_base_number,
          installation:installation_id (*),
          production_schedule:production_schedule (*),
          site_visits (*),
          warehouse_tracking (*),
          sales_orders:sales_orders (
            shipping_street, shipping_city, shipping_province, shipping_zip,
            shipping_client_name,
            project_name,
            shipping_phone_1,
            shipping_phone_2,
            shipping_email_1,
            shipping_email_2,
            order_type,
            delivery_type,
            comments,
            install,
            is_canopy_required,
            is_woodtop_required,
            is_custom_cab_required,
            cabinet:cabinets (
              id,
              box,
              glass,
              interior,
              drawer_box,
              glass_type,
              piece_count,
              doors_parts_only,
              handles_selected,
              handles_supplied,
              top_drawer_front,
              door_styles(name),
              species(Species),
              colors(Name)
            )
          )
        `,
        )
        .eq("id", jobId)
        .eq("is_active", true)
        .eq("in_prod", true)
        .single();
      if (error) throw error;
      return data as unknown as JobData;
    },
    enabled: isAuthenticated && !!jobId,
  });

  const { data: installers, isLoading: isInstallersLoading } = useQuery<
    InstallerLookup[]
  >({
    queryKey: ["installers-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("installers")
        .select("installer_id, company_name, first_name, last_name")
        .eq("is_active", true)
        .order("company_name");
      if (error) throw error;
      return data as InstallerLookup[];
    },
    enabled: isAuthenticated,
  });

  const installerOptions = useMemo(() => {
    return (installers || []).map((i) => {
      const namePart = `${i.first_name || ""} ${i.last_name || ""}`.trim();
      const companyPart = i.company_name || "";
      return {
        value: String(i.installer_id),
        label: [namePart, companyPart].filter(Boolean).join(" - "),
      };
    });
  }, [installers]);

  const form = useForm<CombinedInstallFormValues>({
    initialValues: {
      installer_id: null,
      installation_notes: "",
      wrap_date: null,
      wrap_completed: null,
      has_shipped: false,
      partially_shipped: false,
      installation_date: null,
      installation_completed: null,
      inspection_date: null,
      inspection_completed: null,
      legacy_ref: "",
      prod_id: 0,
      ship_schedule: null,
      ship_status: "unprocessed",
      installation_report_received: null,
      in_warehouse: null,
      trade_30days: null,
      trade_6months: null,
      site_changes: null,
      site_changes_detail: "",
      cabfinaldate: null,
      site_prep_install: null,
      order_type: null,
    },
    validate: zodResolver(installationSchema),
  });

  const { setIsDirty, navigatePush } = useNavigationGuard();
  const isDirty = form.isDirty();
  useEffect(() => {
    setIsDirty(isDirty);
    return () => setIsDirty(false);
  }, [isDirty, setIsDirty]);

  useEffect(() => {
    if (jobData) {
      const install = jobData.installation;
      const prod = jobData.production_schedule;

      if (install) {
        form.setValues({
          installer_id: install.installer_id,
          installation_notes: install.installation_notes ?? "",
          wrap_date: install.wrap_date || null,
          wrap_completed: install.wrap_completed,
          has_shipped: install.has_shipped,
          partially_shipped: install.partially_shipped || false,
          installation_date: install.installation_date || null,
          installation_completed: install.installation_completed,
          inspection_date: install.inspection_date || null,
          inspection_completed: install.inspection_completed,
          legacy_ref: install.legacy_ref ?? "",
          prod_id: prod?.prod_id || 0,
          ship_schedule: prod?.ship_schedule || null,
          ship_status: prod?.ship_status || "unprocessed",
          installation_report_received: install.installation_report_received,
          in_warehouse: install.in_warehouse,
          trade_30days: install.trade_30days,
          trade_6months: install.trade_6months,
          site_changes: install.site_changes,
          site_changes_detail: install.site_changes_detail ?? "",
          cabfinaldate: install.cabfinaldate || null,
          site_prep_install: install.site_prep_install || null,
          order_type: jobData?.sales_orders?.order_type || null,
        });
        form.resetDirty();
      }
    }
  }, [jobData]);

  const updateMutation = useMutation({
    mutationFn: async (values: CombinedInstallFormValues) => {
      if (!jobData?.installation?.installation_id) {
        throw new Error("Installation record not found for this job.");
      }
      if (!values.prod_id) {
        throw new Error("Production Schedule record not found for this job.");
      }

      const {
        prod_id,
        ship_schedule,
        ship_status,
        order_type,
        ...installValues
      } = values;
      const timestamp = new Date().toISOString();

      let finalWrapCompleted = installValues.wrap_completed;
      if (installValues.has_shipped && !installValues.partially_shipped) {
        finalWrapCompleted = finalWrapCompleted || timestamp;
      }

      const installPayload = {
        ...installValues,
        site_changes_detail: installValues.site_changes
          ? installValues.site_changes_detail
          : "",
        wrap_completed: finalWrapCompleted,
        wrap_date: installValues.wrap_date || null,
        installation_date: installValues.installation_date || null,
        inspection_date: installValues.inspection_date || null,
        cabfinaldate: installValues.cabfinaldate || null,
        installation_notes: installValues.installation_notes || null,
        legacy_ref: installValues.legacy_ref || null,
        partially_shipped: installValues.partially_shipped,
        site_prep_install: installValues.site_prep_install || null,
      };

      const { error: installError } = await supabase
        .from("installation")
        .update(installPayload as any)
        .eq("installation_id", jobData.installation.installation_id);
      if (installError) throw installError;

      const prodUpdates: Record<string, any> = {
        ship_schedule: ship_schedule || null,
        ship_status:
          ship_schedule && ship_status != "confirmed"
            ? "tentative"
            : ship_status,
      };

      const { error: prodError } = await supabase
        .from("production_schedule")
        .update(prodUpdates)
        .eq("prod_id", prod_id);
      if (prodError) throw prodError;
    },
    onSuccess: () => {
      notifications.show({
        title: "Success",
        message: "Installation updated successfully",
        color: "green",
      });
      queryClient.invalidateQueries({
        queryKey: ["installation-editor", jobId],
      });
      queryClient.invalidateQueries({
        queryKey: ["installation_schedule_list"],
      });
      queryClient.invalidateQueries({
        queryKey: ["production_schedule_list"],
      });
      queryClient.invalidateQueries({
        queryKey: ["installation_table_view"],
      });
      router.push(`/dashboard/installation/${jobId}`);
    },
    onError: (err: any) =>
      notifications.show({
        title: "Error",
        message: err.message,
        color: "red",
      }),
  });

  if (isJobLoading || isInstallersLoading || !jobData)
    return (
      <Center h="100vh">
        <Loader />
        <Text ml="md">Loading Installation Editor...</Text>
      </Center>
    );

  const cabinet = jobData.sales_orders?.cabinet;
  const shipping = jobData.sales_orders
    ? {
        shipping_client_name: jobData.sales_orders.shipping_client_name,
        project_name: jobData.sales_orders.project_name,
        shipping_phone_1: jobData.sales_orders.shipping_phone_1,
        shipping_phone_2: jobData.sales_orders.shipping_phone_2,
        shipping_email_1: jobData.sales_orders.shipping_email_1,
        shipping_email_2: jobData.sales_orders.shipping_email_2,
        shipping_street: jobData.sales_orders.shipping_street,
        shipping_city: jobData.sales_orders.shipping_city,
        shipping_province: jobData.sales_orders.shipping_province,
        shipping_zip: jobData.sales_orders.shipping_zip,
      }
    : null;
  const orderDetails = jobData?.sales_orders
    ? {
        order_type: jobData.sales_orders.order_type,
        delivery_type: jobData.sales_orders.delivery_type,
        install: jobData.sales_orders.install,
      }
    : null;
  const prodSchedule = jobData.production_schedule;
  const installRecordId = jobData.installation?.installation_id;

  if (!installRecordId) {
    return (
      <Center h="100vh">
        <Text c="red">
          Error: No installation record found for Job #{jobData.job_number}.
        </Text>
      </Center>
    );
  }

  const handleShippedChange = (isChecked: boolean) => {
    if (isChecked) {
      setIsBackorderPromptOpen(true);
    } else {
      form.setFieldValue("has_shipped", false);
      form.setFieldValue("partially_shipped", false);
    }
  };

  const handleBackorderDecision = (
    type: "complete" | "partial-with-bo" | "partial-only",
  ) => {
    setIsBackorderPromptOpen(false);

    if (type === "complete") {
      form.setFieldValue("has_shipped", true);
      form.setFieldValue("partially_shipped", false);
    } else {
      form.setFieldValue("has_shipped", false);
      form.setFieldValue("partially_shipped", true);

      if (type === "partial-with-bo") {
        setIsAddBackorderModalOpen(true);
      }
    }
  };

  const handleSubmit = (values: CombinedInstallFormValues) => {
    if (Object.keys(form.errors).length > 0) {
      notifications.show({
        title: "Validation Failed",
        message: "Please correct the highlighted fields before submitting.",
        color: "red",
      });
      return;
    }
    updateMutation.mutate(values);
  };

  const handleCompletionToggle = (
    field: "installation_completed" | "inspection_completed",
  ) => {
    const currentValue = form.values[field];

    if (currentValue) {
      form.setFieldValue(field, null);
    } else {
      setTargetCompletionField(field);
      setCompletionDateInput(new Date());
      setCompletionModalOpen(true);
    }
  };

  const confirmCompletionDate = () => {
    if (targetCompletionField && completionDateInput) {
      form.setFieldValue(
        targetCompletionField,
        dayjs(completionDateInput).toISOString(),
      );
      setCompletionModalOpen(false);
      setTargetCompletionField(null);
    }
  };

  const productionScheduledSteps: {
    key: keyof ProductionScheduleType;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: "placement_date",
      label: "Placement Date",
      icon: <FaIndustry size={12} />,
    },
    {
      key: "doors_in_schedule",
      label: "Doors In",
      icon: <FaDoorOpen size={12} />,
    },
    {
      key: "doors_out_schedule",
      label: "Doors Out",
      icon: <FaDoorOpen size={12} />,
    },
    {
      key: "cut_finish_schedule",
      label: "Cut Finish",
      icon: <FaCut size={12} />,
    },
    {
      key: "cut_melamine_schedule",
      label: "Cut Melamine",
      icon: <FaCut size={12} />,
    },
    {
      key: "paint_in_schedule",
      label: "Paint In",
      icon: <FaPaintBrush size={12} />,
    },
    {
      key: "paint_out_schedule",
      label: "Paint Out",
      icon: <FaPaintBrush size={12} />,
    },
    { key: "assembly_schedule", label: "Assembly", icon: <FaCogs size={12} /> },
  ];

  return (
    <Container
      size="100%"
      pl={10}
      w="100%"
      style={{
        paddingRight: 0,
        height: "100vh",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <form
        onSubmit={form.onSubmit(handleSubmit)}
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        <Grid gutter="xs">
          <Grid.Col span={10.2}>
            <Stack>
              <Paper p="md" radius="md" shadow="sm" mb="md" bg={"gray.1"}>
                <Paper
                  p="md"
                  radius={0}
                  shadow="sm"
                  style={{
                    borderBottom: "1px solid #e0e0e0",
                    zIndex: 10,
                    background: "white",
                  }}
                >
                  <Group justify="space-between" align="center">
                    <Group gap="md">
                      <ThemeIcon
                        size={48}
                        radius="md"
                        variant="gradient"
                        gradient={gradients.primary}
                      >
                        <FaTools size={22} />
                      </ThemeIcon>
                      <Stack gap={0}>
                        <Text fw={700} size="xl" style={{ color: "#343a40" }}>
                          Installation Job #{jobData.job_number}
                        </Text>
                        <Text size="sm" c="dimmed">
                          Status Overview
                        </Text>
                      </Stack>
                    </Group>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <Button
                          variant="light"
                          color="violet"
                          leftSection={<FaClipboardList size={15} />}
                          rightSection={<FaChevronDown size={12} />}
                        >
                          View Reports
                        </Button>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          onClick={() =>
                            navigatePush(
                              `/dashboard/flha-reports?jobId=${jobData.id}`,
                            )
                          }
                        >
                          FLHA
                        </Menu.Item>
                        <Menu.Item
                          onClick={() =>
                            navigatePush(
                              `/dashboard/markout-reports?jobId=${jobData.id}`,
                            )
                          }
                        >
                          Markouts
                        </Menu.Item>
                        <Menu.Item
                          onClick={() =>
                            navigatePush(
                              `/dashboard/inspection-reports?jobId=${jobData.id}`,
                            )
                          }
                        >
                          Inspection
                        </Menu.Item>
                        <Menu.Item
                          onClick={() =>
                            navigatePush(
                              `/dashboard/install-reports?jobId=${jobData.id}`,
                            )
                          }
                        >
                          Installation
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  </Group>
                </Paper>
                <Divider my="sm" color={colors.violet.primary} />
                <SimpleGrid cols={3}>
                  <Stack>
                    <ClientInfo shipping={shipping} />
                    <OrderDetails orderDetails={orderDetails} />
                  </Stack>

                  <CabinetSpecs cabinet={cabinet} />
                  <Paper
                    p="md"
                    radius="md"
                    shadow="xs"
                    style={{ background: "#ffffffff" }}
                  >
                    {prodSchedule && (
                      <Box>
                        <Text
                          fw={600}
                          size="lg"
                          mb="md"
                          c="#4A00E0"
                          style={{ display: "flex", alignItems: "center" }}
                        >
                          <FaCogs style={{ marginRight: 8 }} /> Production
                          Schedule
                        </Text>
                        <Stack gap="xs">
                          {productionScheduledSteps.map((step) => (
                            <Group
                              key={step.key}
                              justify="space-between"
                              wrap="nowrap"
                            >
                              <Group gap="xs" wrap="nowrap">
                                {step.icon}
                                <Text size="sm" fw={500}>
                                  {step.label}:
                                </Text>
                              </Group>
                              <Text
                                size="sm"
                                c={prodSchedule[step.key] ? "dark" : "dimmed"}
                                style={{ whiteSpace: "nowrap" }}
                              >
                                {prodSchedule[step.key]
                                  ? dayjs(
                                      prodSchedule[step.key] as string,
                                    ).format("YYYY-MM-DD")
                                  : "—"}
                              </Text>
                            </Group>
                          ))}
                        </Stack>
                      </Box>
                    )}
                  </Paper>
                </SimpleGrid>
              </Paper>
            </Stack>

            <Paper bg={"gray.1"} p="md" radius="md" mb={rem(20)}>
              <Paper p="md" radius="md" pb={30}>
                <Stack gap="sm">
                  <Group mb="md" style={{ color: "#4A00E0" }}>
                    <FaTools size={18} />
                    <Text fw={600}>Installation Schedule</Text>
                  </Group>

                  <Grid gutter="xl">
                    <Grid.Col span={{ base: 12, md: 8 }}>
                      <Group align="center" gap="xl" mb={25}>
                        {jobData?.sales_orders?.order_type === "Reno" && (
                          <Switch
                            size="md"
                            color={colors.red.primary}
                            label="Customer has been called and Site expectations are confirmed"
                            checked={!!form.values.site_prep_install}
                            onChange={(event) => {
                              const isChecked = event.currentTarget.checked;
                              form.setFieldValue(
                                "site_prep_install",
                                isChecked ? dayjs().toISOString() : null,
                              );
                            }}
                            styles={{
                              label: {
                                fontWeight: 500,
                                color: colors.red.primary,
                              },
                            }}
                          />
                        )}
                        {form.values.site_prep_install && (
                          <Text c="dimmed" size="xs">
                            {dayjs(form.values.site_prep_install).format(
                              "YYYY-MM-DD",
                            )}
                          </Text>
                        )}
                      </Group>
                      <SimpleGrid cols={2} spacing="md">
                        <Select
                          styles={{ label: { fontWeight: "bold" } }}
                          label="Assigned Installer"
                          placeholder="Select Installer"
                          data={installerOptions}
                          searchable
                          clearable
                          value={String(form.values.installer_id)}
                          onChange={(val) =>
                            form.setFieldValue(
                              "installer_id",
                              val ? Number(val) : null,
                            )
                          }
                        />
                        <DateInput
                          styles={{ label: { fontWeight: "bold" } }}
                          label="Wrap Date"
                          placeholder="Select Date"
                          clearable
                          valueFormat="YYYY-MM-DD"
                          value={
                            form.values.wrap_date
                              ? dayjs(form.values.wrap_date).toDate()
                              : null
                          }
                          onChange={(date) =>
                            form.setFieldValue(
                              "wrap_date",
                              date ? dayjs(date).format("YYYY-MM-DD") : null,
                            )
                          }
                        />

                        <DateInput
                          styles={{ label: { fontWeight: "bold" } }}
                          label="Ship Date"
                          placeholder="Select Date"
                          clearable
                          valueFormat="YYYY-MM-DD"
                          value={
                            form.values.ship_schedule
                              ? dayjs(form.values.ship_schedule).toDate()
                              : null
                          }
                          onChange={(date) =>
                            form.setFieldValue(
                              "ship_schedule",
                              date ? dayjs(date).format("YYYY-MM-DD") : null,
                            )
                          }
                        />

                        <Select
                          styles={{ label: { fontWeight: "bold" } }}
                          label="Shipping Date Status"
                          placeholder="Status"
                          data={[
                            { value: "unprocessed", label: "Unprocessed" },
                            { value: "tentative", label: "Tentative" },
                            { value: "confirmed", label: "Confirmed" },
                          ]}
                          {...form.getInputProps("ship_status")}
                          rightSection={
                            form.values.ship_status === "confirmed" ? (
                              <FaCheckCircle size={12} color="green" />
                            ) : null
                          }
                        />

                        <DateInput
                          styles={{ label: { fontWeight: "bold" } }}
                          label={
                            <Group gap="xs">
                              Installation Date
                              {form.values.installation_completed && (
                                <Badge color="green" size="xs" variant="filled">
                                  Completed
                                </Badge>
                              )}
                            </Group>
                          }
                          placeholder="Select Date"
                          clearable
                          valueFormat="YYYY-MM-DD"
                          value={
                            form.values.installation_date
                              ? dayjs(form.values.installation_date).toDate()
                              : null
                          }
                          onChange={(date) =>
                            form.setFieldValue(
                              "installation_date",
                              date ? dayjs(date).format("YYYY-MM-DD") : null,
                            )
                          }
                        />

                        <DateInput
                          styles={{ label: { fontWeight: "bold" } }}
                          label={
                            <Group gap="xs">
                              Inspection Date
                              {form.values.inspection_completed && (
                                <Badge color="green" size="xs" variant="filled">
                                  Completed
                                </Badge>
                              )}
                            </Group>
                          }
                          placeholder="Select Date"
                          clearable
                          valueFormat="YYYY-MM-DD"
                          value={
                            form.values.inspection_date
                              ? dayjs(form.values.inspection_date).toDate()
                              : null
                          }
                          onChange={(date) =>
                            form.setFieldValue(
                              "inspection_date",
                              date ? dayjs(date).format("YYYY-MM-DD") : null,
                            )
                          }
                        />

                        <DateInput
                          styles={{ label: { fontWeight: "bold" } }}
                          label="Cabinet Final Date"
                          placeholder="Select Date"
                          clearable
                          valueFormat="YYYY-MM-DD"
                          value={
                            form.values.cabfinaldate
                              ? dayjs(form.values.cabfinaldate).toDate()
                              : null
                          }
                          onChange={(date) =>
                            form.setFieldValue(
                              "cabfinaldate",
                              date ? dayjs(date).format("YYYY-MM-DD") : null,
                            )
                          }
                        />
                      </SimpleGrid>
                      {jobData.sales_orders?.comments && (
                        <Box mt={rem(20)}>
                          <Group mb={8} style={{ color: "#4A00E0" }}>
                            <FaClipboardList size={18} />
                            <Text fw={600}>Designer Notes</Text>
                          </Group>
                          <Textarea
                            minRows={3}
                            readOnly
                            variant="filled"
                            value={
                              jobData.sales_orders?.comments ||
                              "No sales notes available."
                            }
                            styles={{ input: { color: "dimmed" } }}
                          />
                        </Box>
                      )}

                      <Box mt={rem(20)}>
                        <Group mb={8} style={{ color: "#4A00E0" }}>
                          <FaCalendarCheck size={18} />
                          <Text fw={600}>Installation Notes</Text>
                        </Group>
                        <Stack>
                          <Textarea
                            minRows={10}
                            styles={{ input: { minHeight: "150px" } }}
                            placeholder="Document site conditions, issues, or specific instructions here."
                            {...form.getInputProps("installation_notes")}
                            onKeyDown={(e) => {
                              if (e.shiftKey && e.code === "Backquote") {
                                e.preventDefault();
                                const dateString =
                                  dayjs().format("~YYYY-MM-DD :\t");
                                const currentValue =
                                  form.values.installation_notes || "";
                                const needsNewline =
                                  currentValue.length > 0 &&
                                  !currentValue.endsWith("\n");
                                const newValue = needsNewline
                                  ? `${currentValue}\n${dateString}`
                                  : `${currentValue}${dateString}`;

                                form.setFieldValue(
                                  "installation_notes",
                                  newValue,
                                );
                              }
                            }}
                          />
                        </Stack>
                      </Box>
                    </Grid.Col>

                    <Grid.Col
                      span={{ base: 12, md: 4 }}
                      style={{ borderLeft: "1px solid #eee" }}
                    >
                      <Stack gap="md">
                        <Text size="sm" fw={700} c="dimmed" mb={-8}>
                          Status Updates
                        </Text>
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="Wrapped"
                            checked={!!form.values.wrap_completed}
                            onChange={(e) =>
                              form.setFieldValue(
                                "wrap_completed",
                                e.currentTarget.checked
                                  ? new Date().toISOString()
                                  : null,
                              )
                            }
                            styles={{ label: { fontWeight: 500 } }}
                          />

                          {form.values.wrap_completed ===
                            "1999-09-19T00:00:00+00:00" ||
                          "1899-12-31T00:00:00+00:00" ? (
                            <></>
                          ) : (
                            <Text c="dimmed" size="xs">
                              {dayjs
                                .utc(form.values.wrap_completed)
                                .format("YYYY-MM-DD")}
                            </Text>
                          )}
                        </Group>
                        <Divider variant="dashed" />
                        <Switch
                          size="md"
                          color={
                            form.values.partially_shipped
                              ? "orange"
                              : `${colors.violet.primary}`
                          }
                          label={
                            form.values.partially_shipped
                              ? "Shipped (Partial)"
                              : "Shipped"
                          }
                          checked={
                            form.values.has_shipped ||
                            !!form.values.partially_shipped
                          }
                          onChange={(e) =>
                            handleShippedChange(e.currentTarget.checked)
                          }
                          styles={{
                            label: {
                              fontWeight: 500,
                              color: form.values.partially_shipped
                                ? "orange"
                                : undefined,
                            },
                          }}
                        />
                        <Divider variant="dashed" />
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="Installation Completed"
                            checked={!!form.values.installation_completed}
                            onChange={() =>
                              handleCompletionToggle("installation_completed")
                            }
                            styles={{ label: { fontWeight: 500 } }}
                          />
                          {form.values.installation_completed && (
                            <Text c="dimmed" size="xs">
                              {form.values.installation_completed ===
                              "1999-09-19T00:00:00+00:00" ? (
                                <></>
                              ) : (
                                dayjs
                                  .utc(form.values.installation_completed)
                                  .format("YYYY-MM-DD")
                              )}
                            </Text>
                          )}
                        </Group>
                        <Divider variant="dashed" />
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="Installation Report Received"
                            checked={!!form.values.installation_report_received}
                            onChange={(event) => {
                              const isChecked = event.currentTarget.checked;
                              form.setFieldValue(
                                "installation_report_received",
                                isChecked ? dayjs().toISOString() : null,
                              );
                            }}
                            styles={{ label: { fontWeight: 500 } }}
                          />
                          {form.values.installation_report_received && (
                            <Text c="dimmed" size="xs">
                              {dayjs(
                                form.values.installation_report_received,
                              ).format("YYYY-MM-DD")}
                            </Text>
                          )}
                        </Group>
                        <Divider variant="dashed" />
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="In Warehouse"
                            checked={!!form.values.in_warehouse}
                            onChange={async (event) => {
                              const isChecked = event.currentTarget.checked;
                              if (isChecked) {
                                setIsWarehouseModalOpen(true);
                              } else {
                                const trackingData = jobData.warehouse_tracking;

                                if (trackingData) {
                                  setIsWarehouseUncheckModalOpen(true);
                                } else {
                                  if (
                                    confirm(
                                      "Are you sure you want to disable warehouse tracking?",
                                    )
                                  ) {
                                    form.setFieldValue("in_warehouse", null);
                                    try {
                                      const { error: deleteError } =
                                        await supabase
                                          .from("warehouse_tracking")
                                          .delete()
                                          .eq("job_id", jobId);
                                      if (deleteError) throw deleteError;

                                      const { error: updateError } =
                                        await supabase
                                          .from("installation")
                                          .update({ in_warehouse: null } as any)
                                          .eq(
                                            "installation_id",
                                            installRecordId,
                                          );
                                      if (updateError) throw updateError;

                                      notifications.show({
                                        title: "Success",
                                        message:
                                          "Removed from warehouse tracking",
                                        color: "green",
                                      });
                                      queryClient.invalidateQueries({
                                        queryKey: ["warehouse_tracking"],
                                      });
                                      queryClient.invalidateQueries({
                                        queryKey: [
                                          "installation-editor",
                                          jobId,
                                        ],
                                      });
                                    } catch (err: any) {
                                      console.error(err);
                                    }
                                  }
                                }
                              }
                            }}
                            styles={{ label: { fontWeight: 500 } }}
                          />
                          <Group gap="xs">
                            {form.values.in_warehouse && (
                              <Badge
                                color={
                                  jobData?.warehouse_tracking?.pickup_date
                                    ? "green"
                                    : "violet"
                                }
                                variant="filled"
                                size="sm"
                                leftSection={
                                  jobData?.warehouse_tracking?.pickup_date ? (
                                    <FaCheck size={10} />
                                  ) : (
                                    <FaWarehouse size={10} />
                                  )
                                }
                              >
                                {jobData?.warehouse_tracking?.pickup_date
                                  ? `Picked Up ${dayjs(
                                      jobData.warehouse_tracking.pickup_date,
                                    ).format("MM/DD")}`
                                  : `In Warehouse ${dayjs
                                      .utc(form.values.in_warehouse)
                                      .format("MM/DD")}`}
                              </Badge>
                            )}
                          </Group>
                        </Group>
                        <Divider variant="dashed" />
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="Trade day (30 days)"
                            checked={!!form.values.trade_30days}
                            onChange={(event) => {
                              const isChecked = event.currentTarget.checked;
                              form.setFieldValue(
                                "trade_30days",
                                isChecked ? dayjs().toISOString() : null,
                              );
                            }}
                            styles={{ label: { fontWeight: 500 } }}
                          />
                          {form.values.trade_30days && (
                            <Text c="dimmed" size="xs">
                              {dayjs(form.values.trade_30days).format(
                                "YYYY-MM-DD",
                              )}
                            </Text>
                          )}
                        </Group>
                        <Divider variant="dashed" />
                        <Group justify="space-between">
                          <Switch
                            size="md"
                            color={colors.violet.primary}
                            label="Trade day (6 months)"
                            checked={!!form.values.trade_6months}
                            onChange={(event) => {
                              const isChecked = event.currentTarget.checked;
                              form.setFieldValue(
                                "trade_6months",
                                isChecked ? dayjs().toISOString() : null,
                              );
                            }}
                            styles={{ label: { fontWeight: 500 } }}
                          />
                          {form.values.trade_6months && (
                            <Text c="dimmed" size="xs">
                              {dayjs(form.values.trade_6months).format(
                                "YYYY-MM-DD",
                              )}
                            </Text>
                          )}
                        </Group>
                      </Stack>
                    </Grid.Col>
                    <Stack w={"100%"} p={rem(20)}>
                      <Group>
                        <Switch
                          size="md"
                          color={colors.violet.primary}
                          label="Site Changes"
                          checked={!!form.values.site_changes}
                          onChange={(event) => {
                            const isChecked = event.currentTarget.checked;
                            form.setFieldValue(
                              "site_changes",
                              isChecked ? dayjs().toISOString() : null,
                            );
                          }}
                          styles={{ label: { fontWeight: 500 } }}
                        />
                        {form.values.site_changes && (
                          <Text c="dimmed" size="xs">
                            {dayjs(form.values.site_changes).format(
                              "YYYY-MM-DD",
                            )}
                          </Text>
                        )}
                      </Group>
                      <Collapse in={!!form.values.site_changes}>
                        <Box py={rem(20)}>
                          <Group mb={8} style={{ color: "#4A00E0" }}>
                            <FaCalendarCheck size={18} />
                            <Text fw={600}>Site Changes Detail</Text>
                          </Group>
                          <Textarea
                            minRows={10}
                            styles={{ input: { minHeight: "100px" } }}
                            placeholder="Document site changes..."
                            {...form.getInputProps("site_changes_detail")}
                          />
                        </Box>
                      </Collapse>
                      <Group mb="md">
                        <Switch
                          size="md"
                          color={colors.violet.primary}
                          label="Log Site Visit"
                          checked={siteVisitModalOpen}
                          onChange={(event) => {
                            if (event.currentTarget.checked) {
                              openSiteVisitModal();
                            } else {
                              closeSiteVisitModal();
                            }
                          }}
                          styles={{ label: { fontWeight: 500 } }}
                        />
                      </Group>
                      <JobAttachments jobId={jobId as number} full />
                    </Stack>
                  </Grid>
                </Stack>
              </Paper>
            </Paper>
            {jobId && (
              <RelatedBackorders
                jobId={String(jobId)}
                onAddBackorder={() => setIsAddBackorderModalOpen(true)}
              />
            )}

            {jobId && <RelatedServiceOrders jobId={jobId} />}

            {jobData.site_visits && jobData.site_visits.length > 0 && (
              <Paper
                p="md"
                radius="md"
                shadow="sm"
                withBorder
                bg={"gray.1"}
                mb="md"
                mt="md"
              >
                <Paper p="md" radius="md" bg={"white"}>
                  <Group mb="md">
                    <FaClipboardList size={18} color={colors.violet.primary} />
                    <Text fw={600} size="lg">
                      Existing Site Visits
                    </Text>
                  </Group>
                  <Table striped highlightOnHover withTableBorder bg="white">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Date</Table.Th>
                        <Table.Th>By</Table.Th>
                        <Table.Th>Notes</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {jobData.site_visits.map((visit) => (
                        <Table.Tr
                          key={visit.id}
                          onClick={() => {
                            setSelectedVisit(visit);
                            openSiteVisitModal();
                          }}
                          style={{ cursor: "pointer" }}
                        >
                          <Table.Td width={150}>
                            {visit.visit_date
                              ? dayjs(visit.visit_date).format("MMM D, YYYY")
                              : "No Date"}
                          </Table.Td>
                          <Table.Td width={150}>
                            {visit.created_by || "Unknown"}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" lineClamp={1} c="dimmed">
                              {visit.notes || "No notes"}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Paper>
              </Paper>
            )}
          </Grid.Col>

          <Grid.Col span={1.8} style={{ borderLeft: "1px solid #ccc" }}>
            <Box pt="md" style={{ justifyItems: "center" }}>
              <PlantActuals
                schedule={jobData.production_schedule}
                isCanopyRequired={jobData.sales_orders?.is_canopy_required}
                isWoodtopRequired={jobData.sales_orders?.is_woodtop_required}
                isCustomCabRequired={
                  jobData.sales_orders?.is_custom_cab_required
                }
              />
            </Box>
          </Grid.Col>
        </Grid>
      </form>

      <Paper
        p="md"
        bg={"gray.1"}
        style={{ position: "sticky", bottom: 0, zIndex: 10 }}
      >
        <Group justify="flex-end">
          <Button
            variant="outline"
            style={{
              background: "linear-gradient(135deg, #FF6B6B 0%, #FF3B3B 100%)",
              color: "white",
              border: "none",
            }}
            size="md"
            onClick={() => {
              const nav = (window as any).navigation;
              if (nav && "canGoBack" in nav) {
                if (nav.canGoBack) {
                  router.back();
                } else {
                  window.close();
                }
                return;
              }
            }}
          >
            Back
          </Button>
          <Button
            type="submit"
            size="md"
            color="blue"
            loading={updateMutation.isPending}
            disabled={!form.isDirty() || updateMutation.isPending}
            style={{
              background: !form.isDirty()
                ? "linear-gradient(135deg, #c6c6c6 0%, #9e9e9e 100%)"
                : "linear-gradient(135deg, #8E2DE2 0%, #4A00E0 100%)",
              color: "white",
              border: "none",
            }}
            onClick={() => form.onSubmit(handleSubmit)()}
          >
            Update Installation
          </Button>
        </Group>
      </Paper>

      <Modal
        opened={isBackorderPromptOpen}
        onClose={() => {
          setIsBackorderPromptOpen(false);
          if (!form.values.has_shipped && !form.values.partially_shipped) {
            form.setFieldValue("has_shipped", false);
          }
        }}
        withCloseButton={false}
        centered
        radius="lg"
        padding="lg"
        overlayProps={{ blur: 4, opacity: 0.55 }}
        transitionProps={{ transition: "pop", duration: 200 }}
      >
        <Stack align="center" gap="md">
          <ThemeIcon
            size={80}
            radius="100%"
            variant="gradient"
            gradient={gradients.primary}
            style={{ boxShadow: "0 4px 15px rgba(0,0,0,0.1)" }}
          >
            <FaTruckLoading size={36} color="white" />
          </ThemeIcon>
          <Stack gap={4} align="center">
            <Text size="lg" fw={700} ta="center">
              Confirm Shipment Status
            </Text>
            <Text size="sm" c="dimmed" ta="center" style={{ maxWidth: 300 }}>
              Is this a complete shipment, or are items missing?
            </Text>
          </Stack>
          <Stack w="100%" gap="sm" mt="md">
            <Button
              fullWidth
              variant="gradient"
              gradient={gradients.success}
              size="md"
              radius="md"
              leftSection={<FaCheckCircle />}
              onClick={() => handleBackorderDecision("complete")}
              styles={{ root: { transition: "transform 0.2s" } }}
            >
              Complete Shipment
            </Button>
            <SimpleGrid cols={2}>
              <Button
                variant="outline"
                color={colors.orange.primary}
                size="sm"
                radius="md"
                leftSection={<FaClipboardList />}
                style={{
                  borderColor: colors.orange.primary,
                  color: colors.orange.primary,
                  fontSize: "12px",
                }}
                onClick={() => handleBackorderDecision("partial-with-bo")}
              >
                Partial (Log Backorder)
              </Button>
              <Button
                variant="subtle"
                color="gray"
                size="sm"
                radius="md"
                leftSection={<FaExclamationTriangle />}
                style={{
                  borderColor: colors.gray.title,
                  color: colors.gray.title,
                  fontSize: "12px",
                }}
                onClick={() => handleBackorderDecision("partial-only")}
              >
                Partial (Mark Only)
              </Button>
            </SimpleGrid>
          </Stack>
          <Text
            size="xs"
            c="dimmed"
            style={{ cursor: "pointer", textDecoration: "underline" }}
            onClick={() => {
              setIsBackorderPromptOpen(false);
              form.setFieldValue("has_shipped", false);
              form.setFieldValue("partially_shipped", false);
            }}
          >
            Cancel
          </Text>
        </Stack>
      </Modal>

      {jobData && (
        <AddBackorderModal
          opened={isAddBackorderModalOpen}
          onClose={() => setIsAddBackorderModalOpen(false)}
          jobId={String(jobData.id)}
          jobNumber={jobData.job_number}
          onSuccess={() => {
            const updates: Partial<CombinedInstallFormValues> = {
              partially_shipped: true,
              has_shipped: false,
            };

            const newValues = { ...form.values, ...updates };
            form.setValues(newValues);
            updateMutation.mutate(newValues);
          }}
        />
      )}

      <Modal
        opened={completionModalOpen}
        onClose={() => setCompletionModalOpen(false)}
        title="Set Completion Date"
        centered
        size="sm"
      >
        <Stack>
          <DateInput
            styles={{
              label: {
                fontWeight: "bold",
              },
            }}
            label="Select Date"
            placeholder="Pick a date"
            value={completionDateInput}
            onChange={(date) =>
              setCompletionDateInput(date ? dayjs(date).toDate() : null)
            }
            valueFormat="YYYY-MM-DD"
            allowDeselect={false}
            data-autofocus
          />
          <Group justify="flex-end" mt="md">
            <Button
              variant="default"
              onClick={() => setCompletionModalOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={confirmCompletionDate} color="green">
              Confirm
            </Button>
          </Group>
        </Stack>
      </Modal>

      <AddInstaller
        opened={isAddInstallerOpen}
        onClose={() => {
          closeAddInstaller();
          queryClient.invalidateQueries({ queryKey: ["installers-list"] });
        }}
      />

      <SiteVisitModal
        opened={siteVisitModalOpen}
        onClose={() => {
          closeSiteVisitModal();
          setSelectedVisit(null);
          queryClient.invalidateQueries({
            queryKey: ["installation-editor", jobId],
          });
        }}
        visit={selectedVisit}
        defaultJobId={String(jobId)}
      />

      <WarehouseTrackingModal
        opened={isWarehouseModalOpen}
        onClose={() => setIsWarehouseModalOpen(false)}
        jobId={jobId}
        installationId={jobData.installation?.installation_id}
        onSuccess={() => {
          form.setFieldValue(
            "in_warehouse",
            dayjs().format("YYYY-MM-DD HH:mm"),
          );
          queryClient.invalidateQueries({
            queryKey: ["installation-editor", jobId],
          });
        }}
        initialData={jobData?.warehouse_tracking || null}
      />

      <Modal
        opened={isWarehouseUncheckModalOpen}
        onClose={() => setIsWarehouseUncheckModalOpen(false)}
        title="Update Warehouse Status"
        centered
        radius="lg"
      >
        <Stack>
          <Text size="sm">
            You are disabling the &quot;In Warehouse&quot; status. What would
            you like to do with the existing tracking record?
          </Text>
          <Group grow>
            <Button
              variant="gradient"
              gradient={gradients.primary}
              onClick={() => {
                setIsWarehouseUncheckModalOpen(false);
                setIsWarehouseModalOpen(true);
              }}
            >
              Mark as Picked Up
            </Button>
            <Button
              variant="outline"
              color="red"
              onClick={async () => {
                if (
                  confirm(
                    "This will PERMANENTLY delete the warehouse tracking data (dates, pallets, notes). Are you sure?",
                  )
                ) {
                  try {
                    const { error: deleteError } = await supabase
                      .from("warehouse_tracking")
                      .delete()
                      .eq("job_id", jobId);

                    if (deleteError) throw deleteError;

                    const { error: updateError } = await supabase
                      .from("installation")
                      .update({ in_warehouse: null } as any)
                      .eq("installation_id", installRecordId);

                    if (updateError) throw updateError;

                    form.setFieldValue("in_warehouse", null);
                    notifications.show({
                      title: "Success",
                      message: "Warehouse tracking record deleted",
                      color: "green",
                    });
                    queryClient.invalidateQueries({
                      queryKey: ["installation-editor", jobId],
                    });
                    setIsWarehouseUncheckModalOpen(false);
                  } catch (error: any) {
                    notifications.show({
                      title: "Error",
                      message: error.message,
                      color: "red",
                    });
                  }
                }
              }}
            >
              Delete Record
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  );
}
