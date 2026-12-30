import { supabase } from "@/integrations/supabase/client";
import type { CellKey } from "@/lib/auditor";

/**
 * Limpeza controlada do banco do Qualy Auditor.
 *
 * O operador escolhe o **ciclo** e a **célula** que deseja apagar (qualquer
 * combinação). Apaga apenas as tabelas `qa_*`; Analista, Emissor e
 * configurações nunca são tocados.
 *
 * Toda exclusão passa por uma única transação no servidor (`qa_clear_scope`):
 * as linhas são copiadas para a lixeira (`qa_archive`) na mesma transação antes
 * de sair, e podem ser restauradas depois pelo gestor. Como é uma chamada RPC,
 * também não entra na fila do modo contingência para ser reenviada depois.
 */

export interface ResetScope {
  /** null/undefined = todos os ciclos. */
  cycleId?: string | null;
  /** null/undefined = todas as células. */
  cell?: CellKey | null;
}

export interface AuditorTotals {
  documents: number;
  items: number;
  cases: number;
  events: number;
  redo: number;
  reports: number;
}

export interface ClearResult {
  batchId: string;
  removed: number;
  archived: Record<string, number>;
}

export interface TrashBatch {
  batch_id: string;
  deleted_at: string;
  deleted_by: string | null;
  total: number;
  pending: number;
  tables: Record<string, number>;
}

export interface RestoreResult {
  batchId: string;
  restored: number;
  skipped: number;
  tables: Record<string, number>;
}

function fail(error: unknown): never {
  throw error instanceof Error ? error : new Error(String(error));
}

const untyped = supabase as unknown as {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};

async function contar(tabela: "qa_documents" | "qa_document_items" | "qa_cases" | "qa_case_events" | "qa_redo" | "qa_reports") {
  const { count, error } = await supabase.from(tabela).select("*", { count: "exact", head: true });
  if (error) {
    fail(error);
  }
  return count ?? 0;
}

export async function fetchAuditorTotals(): Promise<AuditorTotals> {
  const [documents, items, cases, events, redo, reports] = await Promise.all([
    contar("qa_documents"),
    contar("qa_document_items"),
    contar("qa_cases"),
    contar("qa_case_events"),
    contar("qa_redo"),
    contar("qa_reports"),
  ]);
  return { documents, items, cases, events, redo, reports };
}

/** Quantas FV/OS existem na combinação escolhida (ciclo × célula). */
export async function fetchScopeTotal(scope: ResetScope): Promise<number> {
  let consulta = supabase.from("qa_cases").select("*", { count: "exact", head: true });

  if (scope.cycleId) {
    consulta = consulta.eq("cycle_id", scope.cycleId);
  }
  if (scope.cell) {
    consulta = consulta.eq("cell", scope.cell);
  }

  const { count, error } = await consulta;
  if (error) {
    fail(error);
  }
  return count ?? 0;
}

/** Apaga apenas a combinação escolhida, guardando tudo na lixeira antes. */
export async function clearScope(scope: ResetScope): Promise<ClearResult> {
  const { data, error } = await untyped.rpc("qa_clear_scope", {
    p_cycle_id: scope.cycleId ?? null,
    p_cell: scope.cell ?? null,
  });

  if (error) {
    fail(error.message ? new Error(error.message) : error);
  }

  const payload = (data ?? {}) as { batchId?: string; removed?: number; archived?: Record<string, number> };
  const result: ClearResult = {
    batchId: payload.batchId ?? "",
    removed: payload.removed ?? 0,
    archived: payload.archived ?? {},
  };

  if (result.removed === 0) {
    return result;
  }

  const restante = await fetchScopeTotal(scope);
  if (restante > 0) {
    throw new Error("Os registros não foram apagados. A exclusão é permitida apenas ao gestor.");
  }

  return result;
}

/** Lotes de exclusão guardados na lixeira, do mais recente para o mais antigo. */
export async function fetchTrashBatches(limit = 30): Promise<TrashBatch[]> {
  const { data, error } = await untyped.rpc("qa_trash_batches", { p_limit: limit });
  if (error) {
    fail(error.message ? new Error(error.message) : error);
  }
  return Array.isArray(data) ? (data as TrashBatch[]) : [];
}

/** Devolve ao Qualy Auditor as linhas de um lote de exclusão. */
export async function restoreBatch(batchId: string): Promise<RestoreResult> {
  const { data, error } = await untyped.rpc("qa_restore_batch", { p_batch_id: batchId });
  if (error) {
    fail(error.message ? new Error(error.message) : error);
  }
  const payload = (data ?? {}) as { restored?: number; skipped?: number; tables?: Record<string, number> };
  return {
    batchId,
    restored: payload.restored ?? 0,
    skipped: payload.skipped ?? 0,
    tables: payload.tables ?? {},
  };
}

/** Mantido para compatibilidade: limpa todo o módulo (com cópia na lixeira). */
export async function clearAuditorDatabase(): Promise<void> {
  await clearScope({});
}
