import React from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import dayjs from "dayjs";
import type { InsiteReport } from "@/hooks/useInsiteReports";
import type { InsiteReportAttachment } from "@/components/InsiteReports/InsiteReportModal";

const styles = StyleSheet.create({
  page: {
    paddingTop: 34,
    paddingBottom: 42,
    paddingHorizontal: 38,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: "#263445",
  },
  eyebrow: {
    fontSize: 8,
    color: "#738094",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 6,
  },
  title: {
    fontSize: 19,
    fontFamily: "Helvetica-Bold",
    color: "#1e293b",
    marginBottom: 5,
  },
  subtitle: { fontSize: 9, color: "#64748b", marginBottom: 16 },
  meta: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#dce2e9",
    marginBottom: 18,
  },
  metaCell: { flex: 1, padding: 9 },
  metaLabel: {
    fontSize: 7,
    color: "#738094",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  metaValue: { fontSize: 9, fontFamily: "Helvetica-Bold" },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: "#344256",
    borderBottomWidth: 1,
    borderBottomColor: "#d7dee7",
    paddingBottom: 6,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#e8ecf1",
  },
  label: { width: "36%", color: "#64748b", paddingRight: 10 },
  value: { flex: 1 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photoItem: {
    width: "31%",
    borderWidth: 1,
    borderColor: "#dce2e9",
    padding: 5,
    marginBottom: 8,
  },
  photo: { width: "100%", height: 145, objectFit: "contain" },
  caption: { fontSize: 7, color: "#536174", marginTop: 4 },
  areaCard: { borderWidth: 1, borderColor: "#dce2e9", borderRadius: 3, padding: 9, marginBottom: 9 },
  areaHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 7 },
  areaTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: "#344256" },
  status: { fontSize: 7, fontFamily: "Helvetica-Bold", color: "#536174" },
  note: { padding: 8, backgroundColor: "#f7f9fc", borderWidth: 0.5, borderColor: "#e1e6ed" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photoCard: { width: "31%", borderWidth: 1, borderColor: "#dce2e9", padding: 5, marginBottom: 8 },
  photoImage: { width: "100%", height: 135, objectFit: "contain" },
  photoCaption: { fontSize: 7, color: "#536174", marginTop: 4 },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 38,
    right: 38,
    borderTopWidth: 0.5,
    borderTopColor: "#dce2e9",
    paddingTop: 5,
    fontSize: 7,
    color: "#8792a2",
  },
});

function InspectionArea({ area, index }: { area: unknown; index: number }) {
  if (!area || typeof area !== "object" || Array.isArray(area)) return null;
  const item = area as Record<string, unknown>;
  const name = typeof item.name === "string" && item.name.trim() ? item.name : `Inspection Area ${index + 1}`;
  const notApplicable = item.is_na === true;
  const notes = typeof item.notes === "string" ? item.notes.trim() : "";
  return (
    <View style={styles.areaCard} wrap={false}>
      <View style={styles.areaHeader}>
        <Text style={styles.areaTitle}>{name}</Text>
        <Text style={styles.status}>{notApplicable ? "NOT APPLICABLE" : "INSPECTED"}</Text>
      </View>
      {notApplicable ? <Text>This area was marked as not applicable.</Text> : (
        <View style={styles.note}>
          <Text style={styles.metaLabel}>INSPECTION NOTES</Text>
          <Text>{notes || "No notes recorded."}</Text>
        </View>
      )}
    </View>
  );
}
export function InspectionReportPdf({
  report,
  attachments,
}: {
  report: InsiteReport;
  attachments: InsiteReportAttachment[];
}) {
  const imageAttachments = attachments.filter((file) =>
    file.file_type?.startsWith("image/"),
  );

  return (
    <Document
      title={`Inspection Report - Job #${report.job_number ?? report.job_id}`}
      author="Woodcraft Kitchen Cabinets"
      subject="Inspection Report"
    >
      <Page size="LETTER" style={styles.page} wrap>
        <Text style={styles.eyebrow}>Woodcraft Kitchen Cabinets</Text>
        <Text style={styles.title}>
          Inspection Report - Job #{report.job_number ?? report.job_id}
        </Text>
        <Text style={styles.subtitle}>
          {report.address || "Address unavailable"}
        </Text>
        <View style={styles.meta}>
          <View style={styles.metaCell}>
            <Text style={styles.metaLabel}>Submitted</Text>
            <Text style={styles.metaValue}>
              {dayjs(report.created_at).format("MMM D, YYYY h:mm A")}
            </Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLabel}>Submitted by</Text>
            <Text style={styles.metaValue}>{report.submitted_by || "—"}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLabel}>Report ID</Text>
            <Text style={styles.metaValue}>#{report.id}</Text>
          </View>
        </View>

        <View>
          <Text style={styles.sectionTitle}>Inspection Areas</Text>
          {Array.isArray(report.details?.areas) && report.details.areas.length > 0 ? (
            report.details.areas.map((area, index) => <InspectionArea key={index} area={area} index={index} />)
          ) : <Text>No inspection areas were recorded.</Text>}
        </View>

        {imageAttachments.length > 0 && (
          <View style={{ marginTop: 14 }}>
            <Text style={styles.sectionTitle}>Inspection Photos</Text>
            <View style={styles.photoGrid}>
              {imageAttachments.map((file) => (
                <View key={file.id} style={styles.photoCard} wrap={false}>
                  <Image src={file.signedUrl} style={styles.photoImage} />
                  <Text style={styles.photoCaption}>{file.file_tag || file.file_name}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) =>
            `WCKC  •  Inspection Report #${report.id}    Page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}
