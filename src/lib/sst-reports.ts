import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];

export type SstTechnicalReport = Tables["sst_technical_reports"]["Row"];
export type SstDocumentControl = Tables["sst_document_controls"]["Row"];
export type SstDocumentLink = Tables["sst_document_links"]["Row"];

export const REPORT_TYPE_LABELS: Record<string, string> = {
  ltcat: "LTCAT",
  insalubridade: "Insalubridade",
  periculosidade: "Periculosidade",
  avaliacao_ambiental: "Avaliação ambiental",
  ruido: "Ruído",
  calor: "Calor",
  quimicos: "Agentes químicos",
  biologicos: "Agentes biológicos",
  ergonomia_aep: "Ergonomia — AEP",
  ergonomia_aet: "Ergonomia — AET",
  outro: "Outro",
};

export const REPORT_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  aguardando_validacao: "Aguardando validação profissional",
  validado: "Validado com responsabilidade registrada",
  arquivado: "Arquivado",
};

export const DOCUMENT_ENTITY_LABELS: Record<string, string> = {
  technical_report: "Laudo / avaliação técnica",
  emergency_plan: "Plano de emergência",
  inspection: "Inspeção",
  incident: "Acidente / incidente",
  risk: "Risco",
  pgr_plan: "PGR",
  training: "Treinamento",
  other: "Outro",
};

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function fetchTechnicalReports(companyId: string): Promise<SstTechnicalReport[]> {
  const { data, error } = await supabase
    .from("sst_technical_reports")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export interface TechnicalReportInput {
  companyId: string;
  unitId?: string | null;
  reportType: string;
  title: string;
  objective?: string;
  scope?: string;
  methodology?: string;
  instruments?: string;
  measurementConditions?: string;
  measurements?: string;
  limitations?: string;
  resultsSummary?: string;
  conclusions?: string;
  technicalNotes?: string;
  technicalData?: Record<string, unknown>;
  responsibleName?: string;
  professionalBody?: string;
  professionalRegistration?: string;
  issuedAt?: string | null;
  validUntil?: string | null;
  status: string;
}

export async function createTechnicalReport(input: TechnicalReportInput): Promise<SstTechnicalReport> {
  const { data, error } = await supabase
    .from("sst_technical_reports")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      report_type: input.reportType,
      title: input.title.trim(),
      objective: clean(input.objective),
      scope: clean(input.scope),
      methodology: clean(input.methodology),
      instruments: clean(input.instruments),
      measurement_conditions: clean(input.measurementConditions),
      measurements: clean(input.measurements),
      limitations: clean(input.limitations),
      results_summary: clean(input.resultsSummary),
      conclusions: clean(input.conclusions),
      technical_notes: clean(input.technicalNotes),
      technical_data: (input.technicalData ?? {}) as Json,
      responsible_name: clean(input.responsibleName),
      professional_body: clean(input.professionalBody),
      professional_registration: clean(input.professionalRegistration),
      issued_at: input.issuedAt || null,
      valid_until: input.validUntil || null,
      status: input.status,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateTechnicalReport(
  id: string,
  patch: Partial<{
    unitId: string | null;
    reportType: string;
    title: string;
    objective: string | null;
    scope: string | null;
    methodology: string | null;
    instruments: string | null;
    measurementConditions: string | null;
    measurements: string | null;
    limitations: string | null;
    resultsSummary: string | null;
    conclusions: string | null;
    technicalNotes: string | null;
    technicalData: Record<string, unknown>;
    responsibleName: string | null;
    professionalBody: string | null;
    professionalRegistration: string | null;
    issuedAt: string | null;
    validUntil: string | null;
    status: string;
  }>,
): Promise<SstTechnicalReport> {
  const update: Tables["sst_technical_reports"]["Update"] = {};
  if (patch.unitId !== undefined) update.unit_id = patch.unitId;
  if (patch.reportType !== undefined) update.report_type = patch.reportType;
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.objective !== undefined) update.objective = clean(patch.objective);
  if (patch.scope !== undefined) update.scope = clean(patch.scope);
  if (patch.methodology !== undefined) update.methodology = clean(patch.methodology);
  if (patch.instruments !== undefined) update.instruments = clean(patch.instruments);
  if (patch.measurementConditions !== undefined) update.measurement_conditions = clean(patch.measurementConditions);
  if (patch.measurements !== undefined) update.measurements = clean(patch.measurements);
  if (patch.limitations !== undefined) update.limitations = clean(patch.limitations);
  if (patch.resultsSummary !== undefined) update.results_summary = clean(patch.resultsSummary);
  if (patch.conclusions !== undefined) update.conclusions = clean(patch.conclusions);
  if (patch.technicalNotes !== undefined) update.technical_notes = clean(patch.technicalNotes);
  if (patch.technicalData !== undefined) update.technical_data = patch.technicalData as Json;
  if (patch.responsibleName !== undefined) update.responsible_name = clean(patch.responsibleName);
  if (patch.professionalBody !== undefined) update.professional_body = clean(patch.professionalBody);
  if (patch.professionalRegistration !== undefined) update.professional_registration = clean(patch.professionalRegistration);
  if (patch.issuedAt !== undefined) update.issued_at = patch.issuedAt;
  if (patch.validUntil !== undefined) update.valid_until = patch.validUntil;
  if (patch.status !== undefined) update.status = patch.status;
  const { data, error } = await supabase
    .from("sst_technical_reports")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function validateTechnicalReport(
  id: string,
  input: {
    validatorName: string;
    validatorBody: string;
    validatorRegistration: string;
    validatorNote?: string;
    userId?: string | null;
  },
): Promise<SstTechnicalReport> {
  if (!input.validatorName.trim() || !input.validatorBody.trim() || !input.validatorRegistration.trim()) {
    throw new Error("Informe nome, conselho/classe e registro do profissional responsável.");
  }
  const { data, error } = await supabase
    .from("sst_technical_reports")
    .update({
      status: "validado",
      validator_name: input.validatorName.trim(),
      validator_body: input.validatorBody.trim(),
      validator_registration: input.validatorRegistration.trim(),
      validator_note: clean(input.validatorNote),
      validated_at: new Date().toISOString(),
      validated_by: input.userId || null,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function reopenTechnicalReport(id: string): Promise<SstTechnicalReport> {
  const { data, error } = await supabase
    .from("sst_technical_reports")
    .update({
      status: "em_revisao",
      validator_name: null,
      validator_body: null,
      validator_registration: null,
      validator_note: null,
      validated_at: null,
      validated_by: null,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchDocumentControls(companyId: string): Promise<SstDocumentControl[]> {
  const { data, error } = await supabase
    .from("sst_document_controls")
    .select("*")
    .eq("company_id", companyId)
    .order("expires_at", { ascending: true, nullsFirst: false });
  fail(error);
  return data ?? [];
}

export async function upsertDocumentControl(input: {
  documentId: string;
  companyId: string;
  expiresAt?: string | null;
  reviewDueAt?: string | null;
  notes?: string | null;
  userId?: string | null;
}): Promise<SstDocumentControl> {
  const { data, error } = await supabase
    .from("sst_document_controls")
    .upsert({
      document_id: input.documentId,
      company_id: input.companyId,
      expires_at: input.expiresAt || null,
      review_due_at: input.reviewDueAt || null,
      notes: clean(input.notes),
      updated_by: input.userId || null,
    }, { onConflict: "document_id" })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchDocumentLinks(companyId: string): Promise<SstDocumentLink[]> {
  const { data, error } = await supabase
    .from("sst_document_links")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createDocumentLink(input: {
  companyId: string;
  documentId: string;
  entityType: string;
  entityId: string;
}): Promise<SstDocumentLink> {
  const { data, error } = await supabase
    .from("sst_document_links")
    .insert({
      company_id: input.companyId,
      document_id: input.documentId,
      entity_type: input.entityType,
      entity_id: input.entityId,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function deleteDocumentLink(id: string): Promise<void> {
  const { error } = await supabase.from("sst_document_links").delete().eq("id", id);
  fail(error);
}
