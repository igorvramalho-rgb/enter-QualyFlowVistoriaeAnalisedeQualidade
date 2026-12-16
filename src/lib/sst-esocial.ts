import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];

export type SstEsocialEvent = Tables["sst_esocial_events"]["Row"];

export const ESOCIAL_EVENT_LABELS: Record<string, string> = {
  "S-2210": "S-2210 — Comunicação de acidente de trabalho",
  "S-2220": "S-2220 — Monitoramento da saúde do trabalhador",
  "S-2240": "S-2240 — Condições ambientais do trabalho",
};

export const ESOCIAL_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente de conferência",
  em_revisao: "Em revisão",
  pronto: "Pronto para integração futura",
  exportado: "Pacote de conferência exportado",
  dispensado: "Dispensado",
};

export const ESOCIAL_SOURCE_LABELS: Record<string, string> = {
  incident: "Acidente / incidente",
  risk: "Risco ocupacional",
  ppe_movement: "Movimentação de EPI/EPC",
  training: "Treinamento",
  technical_report: "Laudo / avaliação técnica",
  manual: "Registro manual",
  other: "Outro",
};

export const ESOCIAL_SCOPE_NOTE =
  "Estrutura de organização interna. Não há transmissão oficial, assinatura digital ou geração de XML oficial do eSocial nesta etapa.";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function clean(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function fetchEsocialEvents(companyId: string): Promise<SstEsocialEvent[]> {
  const { data, error } = await supabase
    .from("sst_esocial_events")
    .select("*")
    .eq("company_id", companyId)
    .order("reference_date", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createEsocialEvent(input: {
  companyId: string;
  unitId?: string | null;
  eventType: string;
  sourceType: string;
  sourceId?: string | null;
  workerId?: string | null;
  referenceDate: string;
  summary?: string;
  notes?: string;
  preparedPayload?: Record<string, unknown>;
}): Promise<SstEsocialEvent> {
  const { data, error } = await supabase
    .from("sst_esocial_events")
    .insert({
      company_id: input.companyId,
      unit_id: input.unitId || null,
      event_type: input.eventType,
      source_type: input.sourceType,
      source_id: input.sourceId || null,
      worker_id: input.workerId || null,
      reference_date: input.referenceDate,
      summary: clean(input.summary),
      notes: clean(input.notes),
      prepared_payload: (input.preparedPayload ?? {}) as Json,
    })
    .select("*")
    .single();
  fail(error);
  return data;
}

export async function updateEsocialEvent(
  id: string,
  input: {
    status: string;
    summary?: string | null;
    notes?: string | null;
    reviewerId?: string | null;
  },
): Promise<SstEsocialEvent> {
  const { data, error } = await supabase
    .from("sst_esocial_events")
    .update({
      status: input.status,
      summary: input.summary !== undefined ? clean(input.summary) : undefined,
      notes: input.notes !== undefined ? clean(input.notes) : undefined,
      reviewed_by: input.reviewerId || null,
      reviewed_at: new Date().toISOString(),
      exported_at: input.status === "exportado" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select("*")
    .single();
  fail(error);
  return data;
}
