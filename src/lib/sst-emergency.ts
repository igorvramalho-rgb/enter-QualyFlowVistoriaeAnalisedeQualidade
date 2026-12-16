import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];

export type SstEmergencyPlan = Tables["sst_emergency_plans"]["Row"];
export type SstEmergencyBrigade = Tables["sst_emergency_brigades"]["Row"];
export type SstEmergencyBrigadeMember = Tables["sst_emergency_brigade_members"]["Row"];
export type SstEmergencyDrill = Tables["sst_emergency_drills"]["Row"];
export type SstFireEquipment = Tables["sst_fire_equipment"]["Row"];
export type SstFireInspection = Tables["sst_fire_equipment_inspections"]["Row"];
export type SstEmergencyOccurrence = Tables["sst_emergency_occurrences"]["Row"];

export const EMERGENCY_PLAN_STATUS: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  vigente: "Vigente",
  arquivado: "Arquivado",
};

export const FIRE_EQUIPMENT_LABELS: Record<string, string> = {
  extintor: "Extintor",
  hidrante: "Hidrante",
  alarme: "Alarme",
  iluminacao: "Iluminação de emergência",
  rota_fuga: "Rota de fuga",
  sinalizacao: "Sinalização",
  outro: "Outro",
};

export const DRILL_STATUS: Record<string, string> = {
  planejado: "Planejado",
  realizado: "Realizado",
  cancelado: "Cancelado",
};

export const OCCURRENCE_STATUS: Record<string, string> = {
  aberto: "Aberto",
  em_tratamento: "Em tratamento",
  encerrado: "Encerrado",
};

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function fetchEmergencyPlans(companyId: string): Promise<SstEmergencyPlan[]> {
  const { data, error } = await supabase
    .from("sst_emergency_plans")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function saveEmergencyPlan(input: {
  id?: string | null;
  companyId: string;
  unitId?: string | null;
  title: string;
  revision?: string;
  description?: string;
  scope?: string;
  activationCriteria?: string;
  emergencyResources?: string;
  responsibleName?: string;
  status: string;
  effectiveDate?: string | null;
  reviewDate?: string | null;
}): Promise<SstEmergencyPlan> {
  const payload = {
    company_id: input.companyId,
    unit_id: input.unitId || null,
    title: input.title.trim(),
    revision: clean(input.revision),
    description: clean(input.description),
    scope: clean(input.scope),
    activation_criteria: clean(input.activationCriteria),
    emergency_resources: clean(input.emergencyResources),
    responsible_name: clean(input.responsibleName),
    status: input.status,
    effective_date: input.effectiveDate || null,
    review_date: input.reviewDate || null,
  };
  if (input.id) {
    const { data, error } = await supabase
      .from("sst_emergency_plans")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .single();
    fail(error);
    return data;
  }
  const { data, error } = await supabase
    .from("sst_emergency_plans")
    .insert(payload)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchBrigades(companyId: string): Promise<SstEmergencyBrigade[]> {
  const { data, error } = await supabase
    .from("sst_emergency_brigades")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function saveBrigade(input: {
  id?: string | null;
  companyId: string;
  unitId?: string | null;
  name: string;
  coordinatorName?: string;
  contact?: string;
  status: string;
  notes?: string;
}): Promise<SstEmergencyBrigade> {
  const payload = {
    company_id: input.companyId,
    unit_id: input.unitId || null,
    name: input.name.trim(),
    coordinator_name: clean(input.coordinatorName),
    contact: clean(input.contact),
    status: input.status,
    notes: clean(input.notes),
  };
  if (input.id) {
    const { data, error } = await supabase
      .from("sst_emergency_brigades")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .single();
    fail(error);
    return data;
  }
  const { data, error } = await supabase
    .from("sst_emergency_brigades")
    .insert(payload)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchBrigadeMembers(companyId: string): Promise<SstEmergencyBrigadeMember[]> {
  const { data, error } = await supabase
    .from("sst_emergency_brigade_members")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function addBrigadeMember(input: {
  companyId: string;
  brigadeId: string;
  workerId: string;
  role?: string;
  trainingValidUntil?: string | null;
}): Promise<SstEmergencyBrigadeMember> {
  const { data, error } = await supabase
    .from("sst_emergency_brigade_members")
    .insert({
      company_id: input.companyId,
      brigade_id: input.brigadeId,
      worker_id: input.workerId,
      role: clean(input.role),
      training_valid_until: input.trainingValidUntil || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateBrigadeMember(
  id: string,
  patch: Partial<{ role: string | null; trainingValidUntil: string | null; active: boolean }>,
): Promise<SstEmergencyBrigadeMember> {
  const update: Tables["sst_emergency_brigade_members"]["Update"] = {};
  if (patch.role !== undefined) update.role = clean(patch.role);
  if (patch.trainingValidUntil !== undefined) update.training_valid_until = patch.trainingValidUntil;
  if (patch.active !== undefined) update.active = patch.active;
  const { data, error } = await supabase
    .from("sst_emergency_brigade_members")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchDrills(companyId: string): Promise<SstEmergencyDrill[]> {
  const { data, error } = await supabase
    .from("sst_emergency_drills")
    .select("*")
    .eq("company_id", companyId)
    .order("scheduled_at", { ascending: false, nullsFirst: false });
  fail(error);
  return data ?? [];
}

export async function saveDrill(input: {
  id?: string | null;
  companyId: string;
  unitId?: string | null;
  title: string;
  scheduledAt?: string | null;
  performedAt?: string | null;
  participantsCount?: number | null;
  scenario?: string;
  evaluation?: string;
  status: string;
  notes?: string;
}): Promise<SstEmergencyDrill> {
  const payload = {
    company_id: input.companyId,
    unit_id: input.unitId || null,
    title: input.title.trim(),
    scheduled_at: input.scheduledAt || null,
    performed_at: input.performedAt || null,
    participants_count: input.participantsCount ?? null,
    scenario: clean(input.scenario),
    evaluation: clean(input.evaluation),
    status: input.status,
    notes: clean(input.notes),
  };
  if (input.id) {
    const { data, error } = await supabase
      .from("sst_emergency_drills")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .single();
    fail(error);
    return data;
  }
  const { data, error } = await supabase
    .from("sst_emergency_drills")
    .insert(payload)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchFireEquipment(companyId: string): Promise<SstFireEquipment[]> {
  const { data, error } = await supabase
    .from("sst_fire_equipment")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function saveFireEquipment(input: {
  id?: string | null;
  companyId: string;
  unitId?: string | null;
  equipmentType: string;
  name: string;
  code?: string;
  location?: string;
  description?: string;
  inspectionDueAt?: string | null;
  status: string;
  notes?: string;
}): Promise<SstFireEquipment> {
  const payload = {
    company_id: input.companyId,
    unit_id: input.unitId || null,
    equipment_type: input.equipmentType,
    name: input.name.trim(),
    code: clean(input.code),
    location: clean(input.location),
    description: clean(input.description),
    inspection_due_at: input.inspectionDueAt || null,
    status: input.status,
    notes: clean(input.notes),
  };
  if (input.id) {
    const { data, error } = await supabase
      .from("sst_fire_equipment")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .single();
    fail(error);
    return data;
  }
  const { data, error } = await supabase
    .from("sst_fire_equipment")
    .insert(payload)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateFireEquipmentDue(
  equipmentId: string,
  nextDueAt: string | null,
): Promise<void> {
  const { error } = await supabase
    .from("sst_fire_equipment")
    .update({ inspection_due_at: nextDueAt || null })
    .eq("id", equipmentId);
  fail(error);
}

export async function fetchFireInspections(companyId: string): Promise<SstFireInspection[]> {
  const { data, error } = await supabase
    .from("sst_fire_equipment_inspections")
    .select("*")
    .eq("company_id", companyId)
    .order("inspected_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createFireInspection(input: {
  companyId: string;
  equipmentId: string;
  inspectedAt: string;
  inspectorName?: string;
  result: string;
  notes?: string;
  nextDueAt?: string | null;
}): Promise<SstFireInspection> {
  const { data, error } = await supabase
    .from("sst_fire_equipment_inspections")
    .insert({
      company_id: input.companyId,
      equipment_id: input.equipmentId,
      inspected_at: input.inspectedAt,
      inspector_name: clean(input.inspectorName),
      result: input.result,
      notes: clean(input.notes),
      next_due_at: input.nextDueAt || null,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchEmergencyOccurrences(companyId: string): Promise<SstEmergencyOccurrence[]> {
  const { data, error } = await supabase
    .from("sst_emergency_occurrences")
    .select("*")
    .eq("company_id", companyId)
    .order("occurred_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createEmergencyOccurrence(input: {
  companyId: string;
  unitId?: string | null;
  occurrenceType: string;
  occurredAt: string;
  description: string;
  actions?: string;
  notes?: string;
}): Promise<SstEmergencyOccurrence> {
  const { data, error } = await supabase
    .from("sst_emergency_occurrences")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      occurrence_type: input.occurrenceType,
      occurred_at: input.occurredAt,
      description: input.description.trim(),
      actions: clean(input.actions),
      notes: clean(input.notes),
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateEmergencyOccurrenceStatus(
  id: string,
  status: string,
): Promise<SstEmergencyOccurrence> {
  const { data, error } = await supabase
    .from("sst_emergency_occurrences")
    .update({ status })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}
