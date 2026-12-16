import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { fetchSstUnits, type SstCompany, type SstUnit } from "@/lib/sst";

export type SstWorker = Database["public"]["Tables"]["sst_workers"]["Row"];
export type SstWorkerInsert = Database["public"]["Tables"]["sst_workers"]["Insert"];
export type SstWorkerUpdate = Database["public"]["Tables"]["sst_workers"]["Update"];

export type SstSimpleTable =
  | "sst_sectors"
  | "sst_positions"
  | "sst_functions"
  | "sst_environments"
  | "sst_activities"
  | "sst_equipment";

export interface SstSimpleItem {
  id: string;
  company_id: string;
  unit_id: string | null;
  name: string;
  code: string | null;
  description: string | null;
  status: string;
  manufacturer?: string | null;
  serial?: string | null;
  location?: string | null;
  item_kind?: string;
  ca_number?: string | null;
  ca_valid_until?: string | null;
}

export interface SstSimpleInput {
  companyId: string;
  unitId?: string | null;
  name: string;
  code?: string | null;
  description?: string | null;
  status: "ativo" | "inativo";
  manufacturer?: string | null;
  serial?: string | null;
  location?: string | null;
  itemKind?: string;
  caNumber?: string | null;
  caValidUntil?: string | null;
}

export interface SstDocContext {
  unit_id?: string | null;
  worker_id?: string | null;
  equipment_id?: string | null;
  sector_id?: string | null;
  position_id?: string | null;
  function_id?: string | null;
  environment_id?: string | null;
  activity_id?: string | null;
}

export interface SstTechnicalContext {
  units: SstUnit[];
  workers: SstWorker[];
  sectors: SstSimpleItem[];
  positions: SstSimpleItem[];
  functions: SstSimpleItem[];
  environments: SstSimpleItem[];
  activities: SstSimpleItem[];
  equipment: SstSimpleItem[];
}

const untyped = supabase as unknown as SupabaseClient;

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function fetchSimpleItems(
  table: SstSimpleTable,
  companyId: string,
): Promise<SstSimpleItem[]> {
  const { data, error } = await untyped
    .from(table)
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return (data ?? []) as SstSimpleItem[];
}

export async function createSimpleItem(
  table: SstSimpleTable,
  input: SstSimpleInput,
): Promise<SstSimpleItem> {
  const row: Record<string, unknown> = {
    company_id: input.companyId,
    unit_id: input.unitId || null,
    name: input.name.trim(),
    code: clean(input.code),
    description: clean(input.description),
    status: input.status,
  };
  if (table === "sst_equipment") {
    row.manufacturer = clean(input.manufacturer);
    row.serial = clean(input.serial);
    row.location = clean(input.location);
    row.item_kind = input.itemKind || "equipamento";
    row.ca_number = clean(input.caNumber);
    row.ca_valid_until = input.caValidUntil || null;
  }
  const { data, error } = await untyped.from(table).insert(row).select("*").single();
  fail(error);
  return data as SstSimpleItem;
}

export async function updateSimpleItem(
  table: SstSimpleTable,
  id: string,
  input: Omit<SstSimpleInput, "companyId">,
): Promise<SstSimpleItem> {
  const patch: Record<string, unknown> = {
    unit_id: input.unitId || null,
    name: input.name.trim(),
    code: clean(input.code),
    description: clean(input.description),
    status: input.status,
  };
  if (table === "sst_equipment") {
    patch.manufacturer = clean(input.manufacturer);
    patch.serial = clean(input.serial);
    patch.location = clean(input.location);
    patch.item_kind = input.itemKind || "equipamento";
    patch.ca_number = clean(input.caNumber);
    patch.ca_valid_until = input.caValidUntil || null;
  }
  const { data, error } = await untyped.from(table).update(patch).eq("id", id).select("*").single();
  fail(error);
  return data as SstSimpleItem;
}

export async function fetchWorkers(companyId: string): Promise<SstWorker[]> {
  const { data, error } = await supabase
    .from("sst_workers")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createWorker(input: SstWorkerInsert): Promise<SstWorker> {
  const { data, error } = await supabase
    .from("sst_workers")
    .insert({ ...input, name: input.name.trim() })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateWorker(id: string, patch: SstWorkerUpdate): Promise<SstWorker> {
  if (typeof patch.name === "string") {
    patch = { ...patch, name: patch.name.trim() };
  }
  const { data, error } = await supabase
    .from("sst_workers")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchTechnicalContext(companyId: string): Promise<SstTechnicalContext> {
  const [
    units,
    workers,
    sectors,
    positions,
    functions,
    environments,
    activities,
    equipment,
  ] = await Promise.all([
    fetchSstUnits(companyId),
    fetchWorkers(companyId),
    fetchSimpleItems("sst_sectors", companyId),
    fetchSimpleItems("sst_positions", companyId),
    fetchSimpleItems("sst_functions", companyId),
    fetchSimpleItems("sst_environments", companyId),
    fetchSimpleItems("sst_activities", companyId),
    fetchSimpleItems("sst_equipment", companyId),
  ]);
  return { units, workers, sectors, positions, functions, environments, activities, equipment };
}

export const EMPTY_TECHNICAL_CONTEXT: SstTechnicalContext = {
  units: [],
  workers: [],
  sectors: [],
  positions: [],
  functions: [],
  environments: [],
  activities: [],
  equipment: [],
};

function byId<T extends { id: string }>(items: T[], id: string | null | undefined): T | null {
  if (!id) return null;
  return items.find((item) => item.id === id) ?? null;
}

export function resolveSourceValue(
  source: string,
  context: SstTechnicalContext,
  selected: SstDocContext,
  company?: Pick<SstCompany, "name" | "document"> | null,
): string {
  const worker = byId(context.workers, selected.worker_id);
  const equipment = byId(context.equipment, selected.equipment_id);
  const unit =
    byId(context.units, selected.unit_id) ?? byId(context.units, worker?.unit_id);
  const sector =
    byId(context.sectors, selected.sector_id) ?? byId(context.sectors, worker?.sector_id);
  const position =
    byId(context.positions, selected.position_id) ?? byId(context.positions, worker?.position_id);
  const fn =
    byId(context.functions, selected.function_id) ?? byId(context.functions, worker?.function_id);
  const environment =
    byId(context.environments, selected.environment_id) ??
    byId(context.environments, worker?.environment_id);
  const activity =
    byId(context.activities, selected.activity_id) ?? byId(context.activities, worker?.activity_id);

  switch (source) {
    case "company.name":
      return company?.name ?? "";
    case "company.document":
      return company?.document ?? "";
    case "unit.name":
      return unit?.name ?? "";
    case "unit.code":
      return unit?.code ?? "";
    case "unit.address":
      return unit?.address ?? "";
    case "worker.name":
      return worker?.name ?? "";
    case "worker.registration":
      return worker?.registration ?? "";
    case "worker.function":
      return byId(context.functions, worker?.function_id)?.name ?? "";
    case "worker.position":
      return byId(context.positions, worker?.position_id)?.name ?? "";
    case "worker.sector":
      return byId(context.sectors, worker?.sector_id)?.name ?? "";
    case "worker.environment":
      return byId(context.environments, worker?.environment_id)?.name ?? "";
    case "worker.activity":
      return byId(context.activities, worker?.activity_id)?.name ?? "";
    case "worker.unit":
      return byId(context.units, worker?.unit_id)?.name ?? "";
    case "sector.name":
      return sector?.name ?? "";
    case "position.name":
      return position?.name ?? "";
    case "function.name":
      return fn?.name ?? "";
    case "environment.name":
      return environment?.name ?? "";
    case "activity.name":
      return activity?.name ?? "";
    case "equipment.name":
      return equipment?.name ?? "";
    case "equipment.serial":
      return equipment?.serial ?? "";
    case "equipment.manufacturer":
      return equipment?.manufacturer ?? "";
    case "equipment.location":
      return equipment?.location ?? "";
    default:
      return "";
  }
}
