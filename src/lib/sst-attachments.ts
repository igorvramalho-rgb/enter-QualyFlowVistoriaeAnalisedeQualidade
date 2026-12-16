import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type SstAttachment = Database["public"]["Tables"]["sst_attachments"]["Row"];
export type AttachmentEntityType =
  | "technical_report"
  | "document"
  | "emergency_plan"
  | "emergency_drill"
  | "fire_equipment"
  | "legal_norm"
  | "inspection"
  | "incident"
  | "other";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const safeSegment = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80);

export async function fetchAttachments(
  companyId: string,
  entityType: AttachmentEntityType,
  entityId: string,
): Promise<SstAttachment[]> {
  const { data, error } = await supabase
    .from("sst_attachments")
    .select("*")
    .eq("company_id", companyId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function uploadSstAttachment(input: {
  companyId: string;
  entityType: AttachmentEntityType;
  entityId: string;
  file: File;
  label?: string;
}): Promise<SstAttachment> {
  const path = `${input.companyId}/anexos/${input.entityType}/${input.entityId}/${crypto.randomUUID()}-${safeSegment(input.file.name)}`;
  const { error: uploadError } = await supabase.storage
    .from("qualyflow-sst")
    .upload(path, input.file, {
      upsert: false,
      contentType: input.file.type || "application/octet-stream",
    });
  fail(uploadError);
  const { data, error } = await supabase
    .from("sst_attachments")
    .insert({
      company_id: input.companyId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      storage_path: path,
      file_name: input.file.name,
      mime_type: input.file.type || null,
      size_bytes: input.file.size,
      label: input.label?.trim() || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function attachmentUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("qualyflow-sst")
    .createSignedUrl(path, 3600);
  if (error) return null;
  return data?.signedUrl ?? null;
}
