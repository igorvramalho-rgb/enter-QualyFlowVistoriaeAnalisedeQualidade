import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];

export type SstLegalNorm = Tables["sst_legal_norms"]["Row"];
export type SstLegalVersion = Tables["sst_legal_versions"]["Row"];
export type SstLegalLink = Tables["sst_legal_links"]["Row"];
export type SstLegalImpact = Tables["sst_legal_impacts"]["Row"];

export const LEGAL_STATUS_LABELS: Record<string, string> = {
  vigente: "Vigente na fonte oficial",
  alterada: "Alterada",
  revogada: "Revogada",
};

export const IMPACT_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente de análise",
  em_revisao: "Em revisão humana",
  revisado: "Revisado",
  dispensado: "Dispensado com justificativa",
};

export const LEGAL_ENTITY_LABELS: Record<string, string> = {
  document: "Documento SST",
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

export async function fetchLegalNorms(): Promise<SstLegalNorm[]> {
  const { data, error } = await supabase
    .from("sst_legal_norms")
    .select("*")
    .order("code", { ascending: true });
  fail(error);
  return data ?? [];
}

export async function updateLegalNormStatus(id: string, status: string): Promise<SstLegalNorm> {
  const { data, error } = await supabase
    .from("sst_legal_norms")
    .update({ status })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchLegalVersions(): Promise<SstLegalVersion[]> {
  const { data, error } = await supabase
    .from("sst_legal_versions")
    .select("*")
    .order("consulted_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createLegalVersion(input: {
  normId: string;
  versionLabel: string;
  publishedAt?: string | null;
  effectiveAt?: string | null;
  sourceUrl: string;
  consultedAt: string;
  changeSummary?: string;
  isCurrent?: boolean;
}): Promise<SstLegalVersion> {
  const { data, error } = await supabase
    .from("sst_legal_versions")
    .insert({
      norm_id: input.normId,
      version_label: input.versionLabel.trim(),
      published_at: input.publishedAt || null,
      effective_at: input.effectiveAt || null,
      source_url: input.sourceUrl.trim(),
      consulted_at: input.consultedAt,
      change_summary: clean(input.changeSummary),
      is_current: input.isCurrent ?? true,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function fetchLegalLinks(companyId: string): Promise<SstLegalLink[]> {
  const { data, error } = await supabase
    .from("sst_legal_links")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createLegalLink(input: {
  companyId: string;
  normId: string;
  entityType: string;
  entityId: string;
}): Promise<SstLegalLink> {
  const { data, error } = await supabase
    .from("sst_legal_links")
    .insert({
      company_id: input.companyId,
      norm_id: input.normId,
      entity_type: input.entityType,
      entity_id: input.entityId,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function deleteLegalLink(id: string): Promise<void> {
  const { error } = await supabase.from("sst_legal_links").delete().eq("id", id);
  fail(error);
}

export async function fetchLegalImpacts(companyId: string): Promise<SstLegalImpact[]> {
  const { data, error } = await supabase
    .from("sst_legal_impacts")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function reviewLegalImpact(
  id: string,
  input: { status: string; reviewNotes?: string; reviewerId?: string | null },
): Promise<SstLegalImpact> {
  if (input.status === "dispensado" && !input.reviewNotes?.trim()) {
    throw new Error("Informe a justificativa para dispensar o impacto.");
  }
  const { data, error } = await supabase
    .from("sst_legal_impacts")
    .update({
      status: input.status,
      review_notes: clean(input.reviewNotes),
      reviewed_by: input.reviewerId || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}
