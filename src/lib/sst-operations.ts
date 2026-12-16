import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];

export type SstPgrPlan = Tables["sst_pgr_plans"]["Row"];
export type SstRisk = Tables["sst_risks"]["Row"];
export type SstActionPlan = Tables["sst_action_plans"]["Row"];
export type SstPpeMovement = Tables["sst_ppe_movements"]["Row"];
export type SstEquipment = Tables["sst_equipment"]["Row"];
export type SstChecklistTemplate = Tables["sst_checklist_templates"]["Row"];
export type SstInspection = Tables["sst_inspections"]["Row"];
export type SstInspectionItem = Tables["sst_inspection_items"]["Row"];
export type SstInspectionPhoto = Tables["sst_inspection_photos"]["Row"];
export type SstNonconformity = Tables["sst_nonconformities"]["Row"];
export type SstWorkAuthorization = Tables["sst_work_authorizations"]["Row"];
export type SstAuthorizationRisk = Tables["sst_authorization_risks"]["Row"];
export type SstTraining = Tables["sst_trainings"]["Row"];
export type SstTrainingParticipant = Tables["sst_training_participants"]["Row"];
export type SstIncident = Tables["sst_incidents"]["Row"];
export type SstWorker = Tables["sst_workers"]["Row"];

export interface ChecklistItemDefinition {
  key: string;
  label: string;
}

export const PGR_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  vigente: "Vigente",
  arquivado: "Arquivado",
};

export const RISK_STATUS_LABELS: Record<string, string> = {
  identificado: "Identificado",
  em_avaliacao: "Em avaliação",
  controlado: "Controlado",
  arquivado: "Arquivado",
};

export const RISK_CLASS_LABELS: Record<string, string> = {
  baixo: "Baixo",
  moderado: "Moderado",
  alto: "Alto",
  critico: "Crítico",
};

export const ACTION_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

export const INSPECTION_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  concluida: "Concluída",
};

export const ITEM_RESULT_LABELS: Record<string, string> = {
  pendente: "Pendente",
  conforme: "Conforme",
  nao_conforme: "Não conforme",
  na: "Não aplicável",
};

export const NC_STATUS_LABELS: Record<string, string> = {
  aberta: "Aberta",
  em_andamento: "Em andamento",
  resolvida: "Resolvida",
  cancelada: "Cancelada",
};

export const AUTHORIZATION_KIND_LABELS: Record<string, string> = {
  apr: "APR",
  ast: "AST",
  pt: "PT",
};

export const AUTHORIZATION_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  aprovada: "Aprovada",
  encerrada: "Encerrada",
  cancelada: "Cancelada",
};

export const TRAINING_STATUS_LABELS: Record<string, string> = {
  planejado: "Planejado",
  realizado: "Realizado",
  cancelado: "Cancelado",
};

export const PARTICIPANT_RESULT_LABELS: Record<string, string> = {
  pendente: "Pendente",
  concluido: "Concluído",
  ausente: "Ausente",
};

export const INCIDENT_TYPE_LABELS: Record<string, string> = {
  acidente: "Acidente",
  incidente: "Incidente",
  quase_acidente: "Quase acidente",
};

export const INCIDENT_STATUS_LABELS: Record<string, string> = {
  aberto: "Aberto",
  em_investigacao: "Em investigação",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function parseChecklistItems(value: unknown): ChecklistItemDefinition[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const label = typeof record.label === "string" ? record.label.trim() : "";
    if (!label) return [];
    const key = typeof record.key === "string" && record.key.trim()
      ? record.key.trim()
      : `item_${index + 1}`;
    return [{ key, label }];
  });
}

export async function fetchPgrPlans(companyId: string): Promise<SstPgrPlan[]> {
  const { data, error } = await supabase
    .from("sst_pgr_plans")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createPgrPlan(input: {
  companyId: string;
  unitId?: string | null;
  title: string;
  revision?: string;
  status: string;
  responsibleName?: string;
  notes?: string;
}): Promise<SstPgrPlan> {
  const { data, error } = await supabase
    .from("sst_pgr_plans")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      title: input.title.trim(),
      revision: clean(input.revision),
      status: input.status,
      responsible_name: clean(input.responsibleName),
      notes: clean(input.notes),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updatePgrPlan(
  id: string,
  patch: Partial<{
    unitId: string | null;
    title: string;
    revision: string | null;
    status: string;
    responsibleName: string | null;
    notes: string | null;
  }>,
): Promise<SstPgrPlan> {
  const update: Tables["sst_pgr_plans"]["Update"] = {};
  if (patch.unitId !== undefined) update.unit_id = patch.unitId;
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.revision !== undefined) update.revision = clean(patch.revision);
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.responsibleName !== undefined) update.responsible_name = clean(patch.responsibleName);
  if (patch.notes !== undefined) update.notes = clean(patch.notes);
  const { data, error } = await supabase
    .from("sst_pgr_plans")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchRisks(companyId: string): Promise<SstRisk[]> {
  const { data, error } = await supabase
    .from("sst_risks")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createRisk(input: {
  companyId: string;
  pgrPlanId?: string | null;
  unitId?: string | null;
  sectorId?: string | null;
  functionId?: string | null;
  activityId?: string | null;
  environmentId?: string | null;
  hazard: string;
  description?: string;
  exposure?: string;
  severity?: number | null;
  probability?: number | null;
  classification?: string | null;
  existingControls?: string;
  controlMeasures?: string;
  residualClassification?: string | null;
  status: string;
  reviewDate?: string | null;
}): Promise<SstRisk> {
  const { data, error } = await supabase
    .from("sst_risks")
    .insert({
      company_id: input.companyId,
      pgr_plan_id: input.pgrPlanId || null,
      unit_id: input.unitId || null,
      sector_id: input.sectorId || null,
      function_id: input.functionId || null,
      activity_id: input.activityId || null,
      environment_id: input.environmentId || null,
      hazard: input.hazard.trim(),
      description: clean(input.description),
      exposure: clean(input.exposure),
      severity: input.severity ?? null,
      probability: input.probability ?? null,
      classification: input.classification || null,
      existing_controls: clean(input.existingControls),
      control_measures: clean(input.controlMeasures),
      residual_classification: input.residualClassification || null,
      status: input.status,
      review_date: input.reviewDate || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateRisk(
  id: string,
  patch: Partial<{
    pgrPlanId: string | null;
    unitId: string | null;
    sectorId: string | null;
    functionId: string | null;
    activityId: string | null;
    environmentId: string | null;
    hazard: string;
    description: string | null;
    exposure: string | null;
    severity: number | null;
    probability: number | null;
    classification: string | null;
    existingControls: string | null;
    controlMeasures: string | null;
    residualClassification: string | null;
    status: string;
    reviewDate: string | null;
  }>,
): Promise<SstRisk> {
  const update: Tables["sst_risks"]["Update"] = {};
  if (patch.pgrPlanId !== undefined) update.pgr_plan_id = patch.pgrPlanId;
  if (patch.unitId !== undefined) update.unit_id = patch.unitId;
  if (patch.sectorId !== undefined) update.sector_id = patch.sectorId;
  if (patch.functionId !== undefined) update.function_id = patch.functionId;
  if (patch.activityId !== undefined) update.activity_id = patch.activityId;
  if (patch.environmentId !== undefined) update.environment_id = patch.environmentId;
  if (patch.hazard !== undefined) update.hazard = patch.hazard.trim();
  if (patch.description !== undefined) update.description = clean(patch.description);
  if (patch.exposure !== undefined) update.exposure = clean(patch.exposure);
  if (patch.severity !== undefined) update.severity = patch.severity;
  if (patch.probability !== undefined) update.probability = patch.probability;
  if (patch.classification !== undefined) update.classification = patch.classification;
  if (patch.existingControls !== undefined) update.existing_controls = clean(patch.existingControls);
  if (patch.controlMeasures !== undefined) update.control_measures = clean(patch.controlMeasures);
  if (patch.residualClassification !== undefined) update.residual_classification = patch.residualClassification;
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.reviewDate !== undefined) update.review_date = patch.reviewDate;
  const { data, error } = await supabase
    .from("sst_risks")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchActionPlans(companyId: string): Promise<SstActionPlan[]> {
  const { data, error } = await supabase
    .from("sst_action_plans")
    .select("*")
    .eq("company_id", companyId)
    .order("due_date", { ascending: true, nullsFirst: false });
  fail(error);
  return data ?? [];
}

export async function createActionPlan(input: {
  companyId: string;
  unitId?: string | null;
  pgrPlanId?: string | null;
  originType: string;
  originId?: string | null;
  title: string;
  description?: string;
  responsibleName?: string;
  dueDate?: string | null;
  priority: string;
  status?: string;
}): Promise<SstActionPlan> {
  const { data, error } = await supabase
    .from("sst_action_plans")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      pgr_plan_id: input.pgrPlanId || null,
      origin_type: input.originType,
      origin_id: input.originId || null,
      title: input.title.trim(),
      description: clean(input.description),
      responsible_name: clean(input.responsibleName),
      due_date: input.dueDate || null,
      priority: input.priority,
      status: input.status || "pendente",
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateActionPlanStatus(
  id: string,
  status: string,
): Promise<SstActionPlan> {
  const { data, error } = await supabase
    .from("sst_action_plans")
    .update({
      status,
      completed_at: status === "concluida" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchPpeItems(companyId: string): Promise<SstEquipment[]> {
  const { data, error } = await supabase
    .from("sst_equipment")
    .select("*")
    .eq("company_id", companyId)
    .in("item_kind", ["epi", "epc"])
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createPpeItem(input: {
  companyId: string;
  unitId?: string | null;
  name: string;
  itemKind: "epi" | "epc";
  caNumber?: string;
  caValidUntil?: string | null;
  manufacturer?: string;
  code?: string;
  notes?: string;
}): Promise<SstEquipment> {
  const { data, error } = await supabase
    .from("sst_equipment")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      name: input.name.trim(),
      item_kind: input.itemKind,
      ca_number: clean(input.caNumber),
      ca_valid_until: input.caValidUntil || null,
      manufacturer: clean(input.manufacturer),
      code: clean(input.code),
      description: clean(input.notes),
      status: "ativo",
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchPpeMovements(companyId: string): Promise<SstPpeMovement[]> {
  const { data, error } = await supabase
    .from("sst_ppe_movements")
    .select("*")
    .eq("company_id", companyId)
    .order("movement_date", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createPpeMovement(input: {
  companyId: string;
  equipmentId: string;
  workerId?: string | null;
  movementType: string;
  movementDate: string;
  quantity: number;
  reason?: string;
  notes?: string;
}): Promise<SstPpeMovement> {
  const { data, error } = await supabase
    .from("sst_ppe_movements")
    .insert({
      company_id: input.companyId,
      equipment_id: input.equipmentId,
      worker_id: input.workerId || null,
      movement_type: input.movementType,
      movement_date: input.movementDate,
      quantity: input.quantity,
      reason: clean(input.reason),
      notes: clean(input.notes),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchChecklistTemplates(companyId: string): Promise<SstChecklistTemplate[]> {
  const { data, error } = await supabase
    .from("sst_checklist_templates")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createChecklistTemplate(input: {
  companyId: string;
  name: string;
  description?: string;
  items: ChecklistItemDefinition[];
}): Promise<SstChecklistTemplate> {
  const { data, error } = await supabase
    .from("sst_checklist_templates")
    .insert({
      company_id: input.companyId,
      name: input.name.trim(),
      description: clean(input.description),
      items: input.items,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateChecklistTemplate(
  id: string,
  patch: { name: string; description?: string; items: ChecklistItemDefinition[]; isActive: boolean },
): Promise<SstChecklistTemplate> {
  const { data, error } = await supabase
    .from("sst_checklist_templates")
    .update({
      name: patch.name.trim(),
      description: clean(patch.description),
      items: patch.items,
      is_active: patch.isActive,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchInspections(companyId: string): Promise<SstInspection[]> {
  const { data, error } = await supabase
    .from("sst_inspections")
    .select("*")
    .eq("company_id", companyId)
    .order("inspection_date", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createInspection(input: {
  companyId: string;
  unitId?: string | null;
  templateId?: string | null;
  title: string;
  inspectorName?: string;
  inspectionDate: string;
  notes?: string;
  items: ChecklistItemDefinition[];
}): Promise<SstInspection> {
  const { data, error } = await supabase
    .from("sst_inspections")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      template_id: input.templateId || null,
      title: input.title.trim(),
      inspector_name: clean(input.inspectorName),
      inspection_date: input.inspectionDate,
      notes: clean(input.notes),
    })
    .select("*")
    .single();
  fail(error);
  if (input.items.length > 0) {
    const rows = input.items.map((item, index) => ({
      company_id: input.companyId,
      inspection_id: data.id,
      position: index,
      label: item.label,
    }));
    const { error: itemError } = await supabase.from("sst_inspection_items").insert(rows);
    fail(itemError);
  }
  return data;
}

export async function updateInspection(
  id: string,
  patch: { status?: string; notes?: string | null; inspector_name?: string | null },
): Promise<SstInspection> {
  const update: Tables["sst_inspections"]["Update"] = {};
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.notes !== undefined) update.notes = clean(patch.notes);
  if (patch.inspector_name !== undefined) update.inspector_name = clean(patch.inspector_name);
  const { data, error } = await supabase
    .from("sst_inspections")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchInspectionItems(inspectionId: string): Promise<SstInspectionItem[]> {
  const { data, error } = await supabase
    .from("sst_inspection_items")
    .select("*")
    .eq("inspection_id", inspectionId)
    .order("position", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function updateInspectionItem(
  id: string,
  patch: { result: string; notes?: string | null },
): Promise<SstInspectionItem> {
  const { data, error } = await supabase
    .from("sst_inspection_items")
    .update({ result: patch.result, notes: clean(patch.notes) })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchInspectionPhotos(inspectionId: string): Promise<SstInspectionPhoto[]> {
  const { data, error } = await supabase
    .from("sst_inspection_photos")
    .select("*")
    .eq("inspection_id", inspectionId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function uploadInspectionPhoto(input: {
  companyId: string;
  inspectionId: string;
  inspectionItemId?: string | null;
  file: File;
}): Promise<SstInspectionPhoto> {
  const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80);
  const path = `${input.companyId}/inspecoes/${input.inspectionId}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from("qualyflow-sst")
    .upload(path, input.file, { upsert: false, contentType: input.file.type });
  fail(uploadError);
  const { data, error } = await supabase
    .from("sst_inspection_photos")
    .insert({
      company_id: input.companyId,
      inspection_id: input.inspectionId,
      inspection_item_id: input.inspectionItemId || null,
      storage_path: path,
      file_name: input.file.name,
      mime_type: input.file.type || null,
      size_bytes: input.file.size,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function inspectionPhotoUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("qualyflow-sst")
    .createSignedUrl(path, 3600);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export async function fetchNonconformities(companyId: string): Promise<SstNonconformity[]> {
  const { data, error } = await supabase
    .from("sst_nonconformities")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createNonconformity(input: {
  companyId: string;
  unitId?: string | null;
  inspectionId?: string | null;
  inspectionItemId?: string | null;
  title: string;
  description?: string;
  severity: string;
  responsibleName?: string;
  dueDate?: string | null;
}): Promise<SstNonconformity> {
  const { data, error } = await supabase
    .from("sst_nonconformities")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      inspection_id: input.inspectionId || null,
      inspection_item_id: input.inspectionItemId || null,
      title: input.title.trim(),
      description: clean(input.description),
      severity: input.severity,
      responsible_name: clean(input.responsibleName),
      due_date: input.dueDate || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateNonconformityStatus(
  id: string,
  status: string,
): Promise<SstNonconformity> {
  const { data, error } = await supabase
    .from("sst_nonconformities")
    .update({ status })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchWorkAuthorizations(companyId: string): Promise<SstWorkAuthorization[]> {
  const { data, error } = await supabase
    .from("sst_work_authorizations")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createWorkAuthorization(input: {
  companyId: string;
  unitId?: string | null;
  kind: string;
  title: string;
  workDescription?: string;
  area?: string;
  startAt?: string | null;
  endAt?: string | null;
  responsibleName?: string;
  team?: string;
  risksSummary?: string;
  controls?: string;
  ppe?: string;
}): Promise<SstWorkAuthorization> {
  const { data, error } = await supabase
    .from("sst_work_authorizations")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      kind: input.kind,
      title: input.title.trim(),
      work_description: clean(input.workDescription),
      area: clean(input.area),
      start_at: input.startAt || null,
      end_at: input.endAt || null,
      responsible_name: clean(input.responsibleName),
      team: clean(input.team),
      risks_summary: clean(input.risksSummary),
      controls: clean(input.controls),
      ppe: clean(input.ppe),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateWorkAuthorization(
  id: string,
  patch: Partial<{
    unitId: string | null;
    kind: string;
    title: string;
    status: string;
    approvedBy: string | null;
    approvedAt: string | null;
    workDescription: string | null;
    area: string | null;
    startAt: string | null;
    endAt: string | null;
    responsibleName: string | null;
    team: string | null;
    risksSummary: string | null;
    controls: string | null;
    ppe: string | null;
  }>,
): Promise<SstWorkAuthorization> {
  const update: Tables["sst_work_authorizations"]["Update"] = {};
  if (patch.unitId !== undefined) update.unit_id = patch.unitId;
  if (patch.kind !== undefined) update.kind = patch.kind;
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.approvedBy !== undefined) update.approved_by = patch.approvedBy;
  if (patch.approvedAt !== undefined) update.approved_at = patch.approvedAt;
  if (patch.workDescription !== undefined) update.work_description = clean(patch.workDescription);
  if (patch.area !== undefined) update.area = clean(patch.area);
  if (patch.startAt !== undefined) update.start_at = patch.startAt;
  if (patch.endAt !== undefined) update.end_at = patch.endAt;
  if (patch.responsibleName !== undefined) update.responsible_name = clean(patch.responsibleName);
  if (patch.team !== undefined) update.team = clean(patch.team);
  if (patch.risksSummary !== undefined) update.risks_summary = clean(patch.risksSummary);
  if (patch.controls !== undefined) update.controls = clean(patch.controls);
  if (patch.ppe !== undefined) update.ppe = clean(patch.ppe);
  const { data, error } = await supabase
    .from("sst_work_authorizations")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchAuthorizationRisks(
  authorizationId: string,
): Promise<SstAuthorizationRisk[]> {
  const { data, error } = await supabase
    .from("sst_authorization_risks")
    .select("*")
    .eq("authorization_id", authorizationId);
  fail(error);
  return data ?? [];
}

export async function replaceAuthorizationRisks(
  authorizationId: string,
  companyId: string,
  riskIds: string[],
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("sst_authorization_risks")
    .delete()
    .eq("authorization_id", authorizationId)
    .eq("company_id", companyId);
  fail(deleteError);
  if (riskIds.length > 0) {
    const { error } = await supabase.from("sst_authorization_risks").insert(
      riskIds.map((riskId) => ({
        authorization_id: authorizationId,
        company_id: companyId,
        risk_id: riskId,
      })),
    );
    fail(error);
  }
}

export async function fetchTrainings(companyId: string): Promise<SstTraining[]> {
  const { data, error } = await supabase
    .from("sst_trainings")
    .select("*")
    .eq("company_id", companyId)
    .order("training_date", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createTraining(input: {
  companyId: string;
  unitId?: string | null;
  title: string;
  instructorName?: string;
  trainingDate: string;
  workloadHours?: number | null;
  validUntil?: string | null;
  status: string;
  notes?: string;
}): Promise<SstTraining> {
  const { data, error } = await supabase
    .from("sst_trainings")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      title: input.title.trim(),
      instructor_name: clean(input.instructorName),
      training_date: input.trainingDate,
      workload_hours: input.workloadHours ?? null,
      valid_until: input.validUntil || null,
      status: input.status,
      notes: clean(input.notes),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateTraining(
  id: string,
  patch: Partial<{
    unitId: string | null;
    title: string;
    instructorName: string | null;
    trainingDate: string;
    workloadHours: number | null;
    validUntil: string | null;
    status: string;
    notes: string | null;
  }>,
): Promise<SstTraining> {
  const update: Tables["sst_trainings"]["Update"] = {};
  if (patch.unitId !== undefined) update.unit_id = patch.unitId;
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.instructorName !== undefined) update.instructor_name = clean(patch.instructorName);
  if (patch.trainingDate !== undefined) update.training_date = patch.trainingDate;
  if (patch.workloadHours !== undefined) update.workload_hours = patch.workloadHours;
  if (patch.validUntil !== undefined) update.valid_until = patch.validUntil;
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.notes !== undefined) update.notes = clean(patch.notes);
  const { data, error } = await supabase
    .from("sst_trainings")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchCompanyTrainingParticipants(
  companyId: string,
): Promise<SstTrainingParticipant[]> {
  const { data, error } = await supabase
    .from("sst_training_participants")
    .select("*")
    .eq("company_id", companyId)
    .not("valid_until", "is", null)
    .order("valid_until", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function fetchTrainingParticipants(
  trainingId: string,
): Promise<SstTrainingParticipant[]> {
  const { data, error } = await supabase
    .from("sst_training_participants")
    .select("*")
    .eq("training_id", trainingId)
    .order("created_at", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function addTrainingParticipant(input: {
  companyId: string;
  trainingId: string;
  workerId: string;
  validUntil?: string | null;
}): Promise<SstTrainingParticipant> {
  const { data, error } = await supabase
    .from("sst_training_participants")
    .insert({
      company_id: input.companyId,
      training_id: input.trainingId,
      worker_id: input.workerId,
      valid_until: input.validUntil || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateTrainingParticipant(
  id: string,
  patch: Partial<{
    result: string;
    certificateCode: string | null;
    certificateIssuedAt: string | null;
    validUntil: string | null;
  }>,
): Promise<SstTrainingParticipant> {
  const update: Tables["sst_training_participants"]["Update"] = {};
  if (patch.result !== undefined) update.result = patch.result;
  if (patch.certificateCode !== undefined) update.certificate_code = clean(patch.certificateCode);
  if (patch.certificateIssuedAt !== undefined) update.certificate_issued_at = patch.certificateIssuedAt;
  if (patch.validUntil !== undefined) update.valid_until = patch.validUntil;
  const { data, error } = await supabase
    .from("sst_training_participants")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchIncidents(companyId: string): Promise<SstIncident[]> {
  const { data, error } = await supabase
    .from("sst_incidents")
    .select("*")
    .eq("company_id", companyId)
    .order("occurred_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createIncident(input: {
  companyId: string;
  unitId?: string | null;
  workerId?: string | null;
  incidentType: string;
  occurredAt: string;
  location?: string;
  description: string;
  severity: string;
  immediateActions?: string;
}): Promise<SstIncident> {
  const { data, error } = await supabase
    .from("sst_incidents")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      worker_id: input.workerId || null,
      incident_type: input.incidentType,
      occurred_at: input.occurredAt,
      location: clean(input.location),
      description: input.description.trim(),
      severity: input.severity,
      immediate_actions: clean(input.immediateActions),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateIncident(
  id: string,
  patch: Partial<{
    status: string;
    investigationMethod: string | null;
    findings: string | null;
    rootCauses: string | null;
    contributingFactors: string | null;
    investigatedByName: string | null;
    immediateActions: string | null;
    closedAt: string | null;
  }>,
): Promise<SstIncident> {
  const update: Tables["sst_incidents"]["Update"] = {};
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.investigationMethod !== undefined) update.investigation_method = clean(patch.investigationMethod);
  if (patch.findings !== undefined) update.findings = clean(patch.findings);
  if (patch.rootCauses !== undefined) update.root_causes = clean(patch.rootCauses);
  if (patch.contributingFactors !== undefined) update.contributing_factors = clean(patch.contributingFactors);
  if (patch.investigatedByName !== undefined) update.investigated_by_name = clean(patch.investigatedByName);
  if (patch.immediateActions !== undefined) update.immediate_actions = clean(patch.immediateActions);
  if (patch.closedAt !== undefined) update.closed_at = patch.closedAt;
  const { data, error } = await supabase
    .from("sst_incidents")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}
