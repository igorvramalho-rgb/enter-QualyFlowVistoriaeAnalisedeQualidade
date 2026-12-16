import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import type { SstCompany } from "@/lib/sst";
import {
  resolveSourceValue,
  type SstDocContext,
  type SstTechnicalContext,
} from "@/lib/sst-registry";

export type SstDocCategory = Database["public"]["Tables"]["sst_doc_categories"]["Row"];
export type SstDocModel = Database["public"]["Tables"]["sst_doc_models"]["Row"];
export type SstDocument = Database["public"]["Tables"]["sst_documents"]["Row"];
export type SstDocumentVersion = Database["public"]["Tables"]["sst_document_versions"]["Row"];

export type SstFieldType = "text" | "textarea" | "date" | "number";

export interface SstFieldDefinition {
  key: string;
  label: string;
  type: SstFieldType;
  required?: boolean;
  source?: string;
}

export interface SstDocumentBundle {
  document: SstDocument;
  versions: SstDocumentVersion[];
  model: SstDocModel | null;
  category: SstDocCategory | null;
}

export const SST_APPROVAL_LABELS: Record<string, string> = {
  none: "Sem aprovação configurada",
  manager: "Aprovação por gestor SST",
  professional: "Validação profissional obrigatória",
};

export const SST_DOC_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  aprovado: "Aprovado",
};

export const SST_FIELD_SOURCES: { value: string; label: string }[] = [
  { value: "manual", label: "Preenchimento manual" },
  { value: "company.name", label: "Empresa — nome" },
  { value: "company.document", label: "Empresa — documento" },
  { value: "unit.name", label: "Unidade — nome" },
  { value: "unit.code", label: "Unidade — código" },
  { value: "unit.address", label: "Unidade — endereço" },
  { value: "worker.name", label: "Trabalhador — nome" },
  { value: "worker.registration", label: "Trabalhador — matrícula" },
  { value: "worker.function", label: "Trabalhador — função" },
  { value: "worker.position", label: "Trabalhador — cargo" },
  { value: "worker.sector", label: "Trabalhador — setor" },
  { value: "worker.environment", label: "Trabalhador — ambiente" },
  { value: "worker.activity", label: "Trabalhador — atividade" },
  { value: "worker.unit", label: "Trabalhador — unidade" },
  { value: "sector.name", label: "Setor do trabalhador" },
  { value: "position.name", label: "Cargo do trabalhador" },
  { value: "function.name", label: "Função do trabalhador" },
  { value: "environment.name", label: "Ambiente do trabalhador" },
  { value: "activity.name", label: "Atividade do trabalhador" },
  { value: "equipment.name", label: "Equipamento — nome" },
  { value: "equipment.serial", label: "Equipamento — série" },
  { value: "equipment.manufacturer", label: "Equipamento — fabricante" },
  { value: "equipment.location", label: "Equipamento — localização" },
];

const untyped = supabase as unknown as SupabaseClient;

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function parseModelFields(value: unknown): SstFieldDefinition[] {
  if (!Array.isArray(value)) return [];
  const allowedTypes: SstFieldType[] = ["text", "textarea", "date", "number"];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const key = typeof record.key === "string" ? record.key.trim() : "";
    const label = typeof record.label === "string" ? record.label.trim() : "";
    if (!key || !label) return [];
    const type = allowedTypes.includes(record.type as SstFieldType)
      ? (record.type as SstFieldType)
      : "text";
    return [
      {
        key,
        label,
        type,
        required: record.required === true,
        source: typeof record.source === "string" && record.source ? record.source : "manual",
      },
    ];
  });
}

export function docDataToRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (item === null || item === undefined) record[key] = "";
    else if (typeof item === "string") record[key] = item;
    else if (typeof item === "number" || typeof item === "boolean") record[key] = String(item);
    else record[key] = JSON.stringify(item);
  }
  return record;
}

export function docContextFrom(value: unknown): SstDocContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const id = (key: string): string | null =>
    typeof record[key] === "string" ? (record[key] as string) : null;
  return {
    unit_id: id("unit_id"),
    worker_id: id("worker_id"),
    equipment_id: id("equipment_id"),
    sector_id: id("sector_id"),
    position_id: id("position_id"),
    function_id: id("function_id"),
    environment_id: id("environment_id"),
    activity_id: id("activity_id"),
  };
}

export function contextToJson(context: SstDocContext): Json {
  return {
    unit_id: context.unit_id || null,
    worker_id: context.worker_id || null,
    equipment_id: context.equipment_id || null,
    sector_id: context.sector_id || null,
    position_id: context.position_id || null,
    function_id: context.function_id || null,
    environment_id: context.environment_id || null,
    activity_id: context.activity_id || null,
  };
}

export async function fetchDocCategories(): Promise<SstDocCategory[]> {
  const { data, error } = await supabase
    .from("sst_doc_categories")
    .select("*")
    .order("sort_order", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function fetchDocModels(companyId: string): Promise<SstDocModel[]> {
  const { data, error } = await supabase
    .from("sst_doc_models")
    .select("*")
    .or(`company_id.is.null,company_id.eq.${companyId}`)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export interface SstDocModelInput {
  companyId: string;
  categoryId: string;
  name: string;
  purpose?: string;
  fields: SstFieldDefinition[];
  applicability?: string;
  legalReferences?: string;
  responsibleName?: string;
  approvalRequirement: "none" | "manager" | "professional";
  isActive?: boolean;
  basedOnModelId?: string | null;
}

export async function createDocModel(input: SstDocModelInput): Promise<SstDocModel> {
  const { data, error } = await supabase
    .from("sst_doc_models")
    .insert({
      company_id: input.companyId,
      category_id: input.categoryId,
      name: input.name.trim(),
      purpose: clean(input.purpose),
      fields: input.fields as unknown as Json,
      applicability: clean(input.applicability),
      legal_references: clean(input.legalReferences),
      responsible_name: clean(input.responsibleName),
      approval_requirement: input.approvalRequirement,
      is_active: input.isActive ?? true,
      based_on_model_id: input.basedOnModelId ?? null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateDocModel(
  id: string,
  patch: Partial<Omit<SstDocModelInput, "companyId" | "basedOnModelId">>,
): Promise<SstDocModel> {
  const update: Database["public"]["Tables"]["sst_doc_models"]["Update"] = {};
  if (patch.categoryId !== undefined) update.category_id = patch.categoryId;
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.purpose !== undefined) update.purpose = clean(patch.purpose);
  if (patch.fields !== undefined) update.fields = patch.fields as unknown as Json;
  if (patch.applicability !== undefined) update.applicability = clean(patch.applicability);
  if (patch.legalReferences !== undefined) update.legal_references = clean(patch.legalReferences);
  if (patch.responsibleName !== undefined) update.responsible_name = clean(patch.responsibleName);
  if (patch.approvalRequirement !== undefined) update.approval_requirement = patch.approvalRequirement;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;
  const { data, error } = await supabase
    .from("sst_doc_models")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchDocuments(companyId: string): Promise<SstDocument[]> {
  const { data, error } = await supabase
    .from("sst_documents")
    .select("*")
    .eq("company_id", companyId)
    .order("updated_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function fetchDocumentBundle(id: string): Promise<SstDocumentBundle | null> {
  const { data: document, error } = await supabase
    .from("sst_documents")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  fail(error);
  if (!document) return null;

  const [{ data: versions, error: versionsError }, { data: model, error: modelError }] =
    await Promise.all([
      supabase
        .from("sst_document_versions")
        .select("*")
        .eq("document_id", id)
        .order("version", { ascending: false }),
      supabase.from("sst_doc_models").select("*").eq("id", document.model_id).maybeSingle(),
    ]);
  fail(versionsError);
  fail(modelError);

  let category: SstDocCategory | null = null;
  if (model) {
    const { data: cat, error: catError } = await supabase
      .from("sst_doc_categories")
      .select("*")
      .eq("id", model.category_id)
      .maybeSingle();
    fail(catError);
    category = cat;
  }

  return { document, versions: versions ?? [], model, category };
}

export async function createSstDocument(input: {
  companyId: string;
  unitId?: string | null;
  modelId: string;
  title: string;
  data: Record<string, string>;
  context: SstDocContext;
}): Promise<string> {
  const { data, error } = await untyped.rpc("sst_create_document", {
    p_company_id: input.companyId,
    p_unit_id: input.unitId || null,
    p_model_id: input.modelId,
    p_title: input.title,
    p_data: input.data,
    p_context: contextToJson(input.context),
    p_change_note: "Versão inicial",
  });
  fail(error);
  return data as string;
}

export async function saveSstDocument(input: {
  documentId: string;
  title: string;
  data: Record<string, string>;
  context: SstDocContext;
  changeNote?: string;
  status: "rascunho" | "em_revisao";
}): Promise<number> {
  const { data, error } = await untyped.rpc("sst_save_document_version", {
    p_document_id: input.documentId,
    p_title: input.title,
    p_data: input.data,
    p_context: contextToJson(input.context),
    p_change_note: charOrNull(input.changeNote) ?? (input.status === "em_revisao" ? "Enviado para revisão" : "Nova versão"),
    p_status: input.status,
  });
  fail(error);
  return data as number;
}

function charOrNull(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function approveSstDocument(documentId: string, note?: string): Promise<number> {
  const { data, error } = await untyped.rpc("sst_approve_document", {
    p_document_id: documentId,
    p_note: charOrNull(note),
  });
  fail(error);
  return data as number;
}

export function buildDocumentData(
  fields: SstFieldDefinition[],
  context: SstTechnicalContext,
  selected: SstDocContext,
  company: Pick<SstCompany, "name" | "document"> | null,
  saved: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const field of fields) {
    if (field.source && field.source !== "manual") {
      result[field.key] =
        resolveSourceValue(field.source, context, selected, company) || saved[field.key] || "";
    } else {
      result[field.key] = saved[field.key] ?? "";
    }
  }
  return result;
}

export function fieldSourceLabel(source?: string): string {
  return SST_FIELD_SOURCES.find((item) => item.value === source)?.label ?? "Preenchimento manual";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function buildDocumentHtml(input: {
  title: string;
  modelName: string;
  companyName: string;
  fields: SstFieldDefinition[];
  data: Record<string, string>;
  status: string;
  version: number;
  approvalRequirement: string;
}): string {
  const rows = input.fields
    .map((field) => {
      const value = input.data[field.key] ?? "";
      return `<tr><th>${escapeHtml(field.label)}</th><td>${value ? escapeHtml(value).replace(/\n/g, "<br>") : "—"}</td></tr>`;
    })
    .join("");

  const statusLabel = SST_DOC_STATUS_LABELS[input.status] ?? input.status;
  const professional = input.approvalRequirement === "professional";
  const warning = professional
    ? `<div class="warning">Documento classificado como laudo/avaliação técnica: requer validação por profissional habilitado. O sistema não registra aprovação automática.</div>`
    : input.status !== "aprovado"
      ? `<div class="warning">Situação atual: ${escapeHtml(statusLabel)}. ${
          input.approvalRequirement === "none"
            ? "Documento sem exigência de aprovação configurada."
            : "Este documento ainda não está aprovado."
        }</div>`
      : "";

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${escapeHtml(input.title)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; padding: 24px; line-height: 1.45; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .meta { color: #4b5563; font-size: 12px; margin-bottom: 18px; }
  .warning { border: 1px solid #d97706; background: #fffbeb; color: #92400e; padding: 10px 12px; font-size: 12px; margin-bottom: 16px; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 9px 10px; text-align: left; vertical-align: top; font-size: 13px; }
  th { width: 30%; background: #f3f4f6; font-weight: 600; }
  .footer { margin-top: 24px; color: #6b7280; font-size: 11px; border-top: 1px solid #e5e7eb; padding-top: 8px; }
</style>
</head>
<body>
  <h1>${escapeHtml(input.title)}</h1>
  <div class="meta">${escapeHtml(input.companyName)} • ${escapeHtml(input.modelName)} • Versão ${input.version} • ${escapeHtml(statusLabel)}</div>
  ${warning}
  <table>${rows || '<tr><td colspan="2">Modelo sem campos definidos.</td></tr>'}</table>
  <div class="footer">Gerado pelo QualyFlow SST. Os dados preenchidos devem ser revisados pela empresa e, quando aplicável, por profissional habilitado.</div>
</body>
</html>`;
}

export function printDocumentHtml(html: string): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      iframe.remove();
      return;
    }
    win.focus();
    win.print();
    window.setTimeout(() => iframe.remove(), 60000);
  };
  iframe.srcdoc = html;
}

export function downloadDocumentEditable(html: string, title: string): void {
  const blob = new Blob(["\ufeff", html], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeName = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "documento-sst";
  anchor.href = url;
  anchor.download = `${safeName}.doc`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
