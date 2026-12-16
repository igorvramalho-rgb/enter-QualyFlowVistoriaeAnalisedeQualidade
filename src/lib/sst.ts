import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type SstRole = "sst_admin" | "sst_manager" | "sst_technician" | "sst_viewer";

export const SST_ROLE_LABELS: Record<SstRole, string> = {
  sst_admin: "Administrador SST",
  sst_manager: "Gestor SST",
  sst_technician: "Técnico SST",
  sst_viewer: "Consulta SST",
};

export const SST_ROLE_OPTIONS: SstRole[] = [
  "sst_admin",
  "sst_manager",
  "sst_technician",
  "sst_viewer",
];

export type SstCompany = Database["public"]["Tables"]["core_companies"]["Row"];
export type SstUnit = Database["public"]["Tables"]["core_units"]["Row"];
export type SstCompanyStatus = "ativa" | "inativa";
export type SstMemberStatus = "ativo" | "inativo";
export type SstMember =
  Database["public"]["Functions"]["core_sst_admin_list_members"]["Returns"][number];
export type SstProfileOption =
  Database["public"]["Functions"]["core_sst_admin_list_profiles"]["Returns"][number];

export interface MySstRole {
  company_id: string;
  role: SstRole;
  status: string;
}

function fail(error: { message: string } | null): void {
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchMySstRoles(userId: string): Promise<MySstRole[]> {
  const { data, error } = await supabase
    .from("core_module_roles")
    .select("company_id, role, status")
    .eq("user_id", userId)
    .eq("module", "sst")
    .eq("status", "ativo");

  fail(error);
  return (data ?? []).map((row) => ({
    company_id: row.company_id,
    role: row.role as SstRole,
    status: row.status,
  }));
}

export async function fetchSstCompanies(): Promise<SstCompany[]> {
  const { data, error } = await supabase
    .from("core_companies")
    .select("*")
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createSstCompany(input: {
  name: string;
  document?: string;
  status: SstCompanyStatus;
}): Promise<SstCompany> {
  const { data, error } = await supabase
    .from("core_companies")
    .insert({
      name: input.name.trim(),
      document: input.document?.trim() || null,
      status: input.status,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateSstCompany(
  id: string,
  patch: { name: string; document?: string; status: SstCompanyStatus },
): Promise<SstCompany> {
  const { data, error } = await supabase
    .from("core_companies")
    .update({
      name: patch.name.trim(),
      document: patch.document?.trim() || null,
      status: patch.status,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchSstUnits(companyId: string): Promise<SstUnit[]> {
  const { data, error } = await supabase
    .from("core_units")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function createSstUnit(input: {
  companyId: string;
  name: string;
  code?: string;
  address?: string;
  status: SstCompanyStatus;
}): Promise<SstUnit> {
  const { data, error } = await supabase
    .from("core_units")
    .insert({
      company_id: input.companyId,
      name: input.name.trim(),
      code: input.code?.trim() || null,
      address: input.address?.trim() || null,
      status: input.status,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateSstUnit(
  id: string,
  patch: { name: string; code?: string; address?: string; status: SstCompanyStatus },
): Promise<SstUnit> {
  const { data, error } = await supabase
    .from("core_units")
    .update({
      name: patch.name.trim(),
      code: patch.code?.trim() || null,
      address: patch.address?.trim() || null,
      status: patch.status,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchSstMembers(companyId: string): Promise<SstMember[]> {
  const { data, error } = await supabase.rpc("core_sst_admin_list_members", {
    p_company_id: companyId,
  });
  fail(error);
  return data ?? [];
}

export async function fetchSstProfiles(): Promise<SstProfileOption[]> {
  const { data, error } = await supabase.rpc("core_sst_admin_list_profiles");
  fail(error);
  return data ?? [];
}

export async function assignSstMember(input: {
  companyId: string;
  userId: string;
  role: SstRole;
  status: SstMemberStatus;
}): Promise<void> {
  const { error } = await supabase.rpc("core_sst_assign_member", {
    p_company_id: input.companyId,
    p_user_id: input.userId,
    p_role: input.role,
    p_status: input.status,
  });
  fail(error);
}

export async function removeSstMember(companyId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("core_sst_remove_member", {
    p_company_id: companyId,
    p_user_id: userId,
  });
  fail(error);
}
