import { supabase } from "@/integrations/supabase/client";

/**
 * Qualy Action — planos de ação (5W2H) e radar de reincidência do Qualy Auditor.
 *
 * O radar usa apenas o que está registrado nas FV/OS (itens marcados como
 * "Não Conforme"). Nenhum resultado é inferido ou inventado pelo sistema.
 */

export type ActionStatus = "aberta" | "em_andamento" | "concluida" | "cancelada";
export type ActionPriority = "baixa" | "media" | "alta" | "critica";

export const ACTION_STATUS: Record<ActionStatus, string> = {
  aberta: "Aberta",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

export const ACTION_STATUS_ORDER: ActionStatus[] = [
  "aberta",
  "em_andamento",
  "concluida",
  "cancelada",
];

export const ACTION_PRIORITY: Record<ActionPriority, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  critica: "Crítica",
};

export const ACTION_PRIORITY_ORDER: ActionPriority[] = ["baixa", "media", "alta", "critica"];

export interface ActionPlan {
  id: string;
  cycle_id: string | null;
  case_id: string | null;
  item_code: string | null;
  item_description: string | null;
  title: string;
  problem: string | null;
  root_cause: string | null;
  what: string | null;
  why: string | null;
  place: string | null;
  who: string | null;
  how: string | null;
  cost: string | null;
  priority: ActionPriority;
  status: ActionStatus;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  evidence: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActionInput {
  cycle_id: string | null;
  case_id: string | null;
  item_code: string | null;
  item_description: string | null;
  title: string;
  problem: string | null;
  root_cause: string | null;
  what: string | null;
  why: string | null;
  place: string | null;
  who: string | null;
  how: string | null;
  cost: string | null;
  priority: ActionPriority;
  status: ActionStatus;
  start_date: string | null;
  due_date: string | null;
  evidence: string | null;
  completed_at?: string | null;
}

export interface RecurrenceItem {
  key: string;
  code: string;
  description: string;
  occurrences: number;
  documents: number;
  addresses: number;
  municipalities: number;
  cycles: number;
  recurrence: boolean;
}

export interface RecurrenceHotspot {
  address: string;
  municipality: string;
  items: number;
  documents: number;
  addresses: number;
}

export interface RecurrenceData {
  totalNonConforming: number;
  documents: number;
  cases: number;
  addresses: number;
  municipalities: Record<string, number>;
  items: RecurrenceItem[];
  hotspots: RecurrenceHotspot[];
}

function fail(error: unknown): never {
  throw error instanceof Error
    ? error
    : new Error(
        typeof error === "object" && error && "message" in error
          ? String((error as { message?: unknown }).message)
          : String(error),
      );
}

export async function fetchActionPlans(): Promise<ActionPlan[]> {
  const { data, error } = await supabase
    .from("qa_actions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) fail(error);
  return (data ?? []) as unknown as ActionPlan[];
}

export async function createActionPlan(input: ActionInput): Promise<ActionPlan> {
  const { data, error } = await supabase
    .from("qa_actions")
    .insert(input as never)
    .select("*")
    .single();
  if (error) fail(error);
  return data as unknown as ActionPlan;
}

export async function updateActionPlan(
  id: string,
  patch: Partial<ActionInput>,
): Promise<ActionPlan> {
  const { data, error } = await supabase
    .from("qa_actions")
    .update(patch as never)
    .eq("id", id)
    .select("*")
    .single();
  if (error) fail(error);
  return data as unknown as ActionPlan;
}

export async function deleteActionPlan(id: string): Promise<void> {
  const { data, error } = await supabase.from("qa_actions").delete().eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw new Error("A exclusão de ações é permitida apenas ao gestor.");
  }
}

/* --------------------------------------------------------------- radar */

const PAGE = 1000;

async function fetchAllRows<T>(
  load: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 60000; from += PAGE) {
    const { data, error } = await load(from, from + PAGE - 1);
    if (error) fail(error);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) {
      break;
    }
  }
  return rows;
}

interface RawItem {
  code: string | null;
  description: string | null;
  document_id: string | null;
}

interface RawCase {
  id: string;
  document_id: string | null;
  address: string | null;
  municipality: string | null;
  locality: string | null;
  cycle_id: string | null;
  fac: string | null;
  os: string | null;
}

function limparTexto(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function chaveItem(code: string, description: string): string {
  return `${code.toUpperCase()}::${description.toLowerCase()}`;
}

export async function fetchRecurrence(): Promise<RecurrenceData> {
  const [itens, casos] = await Promise.all([
    fetchAllRows<RawItem>((from, to) =>
      supabase
        .from("qa_document_items")
        .select("code, description, document_id")
        .eq("original_result", "Não Conforme")
        .range(from, to),
    ),
    fetchAllRows<RawCase>((from, to) =>
      supabase
        .from("qa_cases")
        .select("id, document_id, address, municipality, locality, cycle_id, fac, os")
        .range(from, to),
    ),
  ]);

  const casosPorDocumento = new Map<string, RawCase[]>();
  for (const caso of casos) {
    if (!caso.document_id) continue;
    const lista = casosPorDocumento.get(caso.document_id);
    if (lista) {
      lista.push(caso);
    } else {
      casosPorDocumento.set(caso.document_id, [caso]);
    }
  }

  interface Accumulator {
    code: string;
    description: string;
    occurrences: number;
    documents: Set<string>;
    addresses: Set<string>;
    municipalities: Set<string>;
    cycles: Set<string>;
  }

  const grupos = new Map<string, Accumulator>();
  const documentosNc = new Set<string>();
  const casosNc = new Set<string>();
  const enderecosNc = new Set<string>();
  const municipiosNc = new Map<string, number>();

  interface HotspotAccumulator {
    address: string;
    municipality: string;
    items: number;
    documents: Set<string>;
    cases: Set<string>;
  }
  const hotspots = new Map<string, HotspotAccumulator>();

  for (const item of itens) {
    const code = limparTexto(item.code);
    const description = limparTexto(item.description);
    if (!code && !description) continue;

    if (item.document_id) documentosNc.add(item.document_id);

    const chave = chaveItem(code, description);
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = {
        code,
        description,
        occurrences: 0,
        documents: new Set(),
        addresses: new Set(),
        municipalities: new Set(),
        cycles: new Set(),
      };
      grupos.set(chave, grupo);
    }
    grupo.occurrences += 1;
    if (item.document_id) grupo.documents.add(item.document_id);

    const casosDoDoc = item.document_id ? casosPorDocumento.get(item.document_id) ?? [] : [];
    for (const caso of casosDoDoc) {
      casosNc.add(caso.id);
      if (caso.cycle_id) grupo.cycles.add(caso.cycle_id);
      const endereco = limparTexto(caso.address);
      const municipio = limparTexto(caso.municipality) || limparTexto(caso.locality);
      if (endereco) {
        grupo.addresses.add(endereco);
        enderecosNc.add(endereco);
        if (municipio) {
          grupo.municipalities.add(municipio);
          municipiosNc.set(municipio, (municipiosNc.get(municipio) ?? 0) + 1);
        }
        const chaveEndereco = `${endereco}::${municipio}`;
        let ponto = hotspots.get(chaveEndereco);
        if (!ponto) {
          ponto = { address: endereco, municipality: municipio, items: 0, documents: new Set(), cases: new Set() };
          hotspots.set(chaveEndereco, ponto);
        }
        ponto.items += 1;
        if (item.document_id) ponto.documents.add(item.document_id);
        ponto.cases.add(caso.id);
      }
    }
  }

  const items: RecurrenceItem[] = Array.from(grupos.entries())
    .map(([key, grupo]) => ({
      key,
      code: grupo.code,
      description: grupo.description,
      occurrences: grupo.occurrences,
      documents: grupo.documents.size,
      addresses: grupo.addresses.size,
      municipalities: grupo.municipalities.size,
      cycles: grupo.cycles.size,
      recurrence: grupo.documents.size > 1 || grupo.addresses.size > 1,
    }))
    .sort((a, b) => b.occurrences - a.occurrences || b.addresses - a.addresses);

  const hotspotsList: RecurrenceHotspot[] = Array.from(hotspots.values())
    .map((ponto) => ({
      address: ponto.address,
      municipality: ponto.municipality,
      items: ponto.items,
      documents: ponto.documents.size,
      addresses: ponto.documents.size,
    }))
    .sort((a, b) => b.items - a.items)
    .slice(0, 10);

  return {
    totalNonConforming: itens.length,
    documents: documentosNc.size,
    cases: casosNc.size,
    addresses: enderecosNc.size,
    municipalities: Object.fromEntries(municipiosNc),
    items,
    hotspots: hotspotsList,
  };
}
