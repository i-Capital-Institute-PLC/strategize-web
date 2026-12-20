import { getAccessToken } from "@/lib/auth-utils";

export interface DriveEvidenceUpload {
  /** API-relative path stored on the logbook entry. */
  url: string;
  name: string;
  mimeType?: string | null;
  size: number;
  folderPath?: string;
}

export const EVIDENCE_FILE_PATH_PREFIX = "/logbook-evidence/files/";

export const isDriveEvidenceValue = (value: string): boolean =>
  value.startsWith(EVIDENCE_FILE_PATH_PREFIX);

/**
 * Uploads one evidence file to the corporate Google Drive
 * (Strategize / SBU-SSU / employee / KPI). Files cannot be removed afterwards,
 * and a name that already exists in that KPI folder is rejected by the server.
 */
export async function uploadLogbookEvidence(
  file: File,
  linkedKpiId: string,
): Promise<DriveEvidenceUpload> {
  const formData = new FormData();
  formData.append("linkedKpiId", linkedKpiId);
  formData.append("file", file);
  const token = getAccessToken();
  const response = await fetch("/api/logbook-evidence/upload", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const message = Array.isArray(body?.message)
      ? body?.message.join(", ")
      : body?.message;
    throw new Error(message || `File upload failed (${response.status})`);
  }
  return (await response.json()) as DriveEvidenceUpload;
}
