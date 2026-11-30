import { supabase } from "@/integrations/supabase/client";
import { CELLS, STATUS_BY_CELL, invalidateAuditorCache, type CellKey } from "@/lib/auditor";

export interface DuplicateMigrationItem {
  documentId: string | null;
  fac: string;
  os: string;
  fromCell?: string;
  label?: string;
}

export interface DuplicateMigrationBatchResult {
  migrated: number;
  created: number;
  alreadyThere: number;
  failed: number;
  resolved: string[];
  errors: { label: string; message: string }[];
}

interface CasoMigracao {
  id: string;
  document_id: string | null;
  fac: string;
  os: string;
  cycle_id: string | null;
  cell: string | null;
}

interface DocumentoMigracao {
  id: string;
  file_name: string;
  cell: string;
  fields: unknown;
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const partes: T[][] = [];
  for (let indice = 0; indice < items.length; indice += size) {
    partes.push(items.slice(indice, indice + size));
  }
  return partes;
};

const digitos = (valor: string) => (valor ?? "").replace(/\D/g, "");

const chaveItem = (item: DuplicateMigrationItem): string =>
  item.documentId ??
  (item.fac || item.os ? `${digitos(item.fac)}|${digitos(item.os)}` : "");

const rotuloItem = (item: DuplicateMigrationItem): string =>
  item.label ||
  (item.fac || item.os
    ? `FV/OS ${[item.fac, item.os].filter(Boolean).join(" / ")}`
    : item.documentId || "duplicado");

async function fetchCasosMigracao(): Promise<CasoMigracao[]> {
  const rows: CasoMigracao[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase
      .from("qa_cases")
      .select("id, document_id, fac, os, cycle_id, cell")
      .order("id", { ascending: true })
      .range(inicio, inicio + 999);
    if (error) {
      throw new Error(error.message);
    }
    const lote = (data ?? []) as CasoMigracao[];
    rows.push(...lote);
    if (lote.length < 1000) {
      break;
    }
  }
  return rows;
}

async function fetchDocumentosMigracao(ids: string[]): Promise<Map<string, DocumentoMigracao>> {
  const map = new Map<string, DocumentoMigracao>();
  for (const lote of chunk(Array.from(new Set(ids)), 100)) {
    const { data, error } = await supabase
      .from("qa_documents")
      .select("id, file_name, cell, fields")
      .in("id", lote);
    if (error) {
      throw new Error(error.message);
    }
    for (const documento of (data ?? []) as DocumentoMigracao[]) {
      map.set(documento.id, documento);
    }
  }
  return map;
}

/**
 * Migra vários duplicados para o mesmo ciclo. As tratativas existentes mantêm
 * célula, situação, dados e histórico: só o cycle_id muda. Documentos sem
 * tratativa ganham uma tratativa no ciclo escolhido, na célula em que estavam.
 */
export async function migrateDuplicateCases(
  items: DuplicateMigrationItem[],
  toCycleId: string,
): Promise<DuplicateMigrationBatchResult> {
  const resultado: DuplicateMigrationBatchResult = {
    migrated: 0,
    created: 0,
    alreadyThere: 0,
    failed: 0,
    resolved: [],
    errors: [],
  };

  if (!toCycleId) {
    throw new Error("Escolha o ciclo de destino.");
  }
  if (items.length === 0) {
    return resultado;
  }

  const { data: ciclo, error: cicloError } = await supabase
    .from("qa_cycles")
    .select("id")
    .eq("id", toCycleId)
    .maybeSingle();
  if (cicloError) {
    throw new Error(cicloError.message);
  }
  if (!ciclo) {
    throw new Error("O ciclo de destino não existe mais. Atualize a página e escolha outro.");
  }

  const unicos = new Map<string, DuplicateMigrationItem>();
  for (const item of items) {
    const chave = chaveItem(item);
    if (!chave) {
      resultado.failed += 1;
      resultado.errors.push({
        label: rotuloItem(item),
        message: "Não foi possível identificar o documento nem a FV/OS.",
      });
      continue;
    }
    if (!unicos.has(chave)) {
      unicos.set(chave, item);
    }
  }

  const casos = await fetchCasosMigracao();
  const porDocumento = new Map<string, CasoMigracao>();
  const porIdentidade = new Map<string, CasoMigracao>();
  for (const caso of casos) {
    if (caso.document_id && !porDocumento.has(caso.document_id)) {
      porDocumento.set(caso.document_id, caso);
    }
    const identidade = `${digitos(caso.fac)}|${digitos(caso.os)}`;
    if (identidade !== "|" && !porIdentidade.has(identidade)) {
      porIdentidade.set(identidade, caso);
    }
  }

  const mover = new Map<
    string,
    { caso: CasoMigracao; itens: DuplicateMigrationItem[]; chaves: string[] }
  >();
  const criar = new Map<string, { item: DuplicateMigrationItem; chave: string }>();

  for (const [chave, item] of unicos) {
    const identidade = `${digitos(item.fac)}|${digitos(item.os)}`;
    const caso =
      (item.documentId ? porDocumento.get(item.documentId) : undefined) ??
      (identidade !== "|" ? porIdentidade.get(identidade) : undefined);

    if (caso) {
      if (caso.cycle_id === toCycleId) {
        resultado.alreadyThere += 1;
        resultado.resolved.push(chave);
        continue;
      }
      const atual = mover.get(caso.id);
      if (atual) {
        atual.itens.push(item);
        atual.chaves.push(chave);
      } else {
        mover.set(caso.id, { caso, itens: [item], chaves: [chave] });
      }
      continue;
    }

    if (!item.documentId) {
      resultado.failed += 1;
      resultado.errors.push({
        label: rotuloItem(item),
        message: "A tratativa existente não foi encontrada.",
      });
      continue;
    }
    criar.set(item.documentId, { item, chave });
  }

  const eventos: {
    case_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }[] = [];
  const documentosLimpar = new Set<string>();
  const identidadesLimpar: { fac: string; os: string }[] = [];

  const moverLista = Array.from(mover.values());
  for (const lote of chunk(moverLista, 100)) {
    const ids = lote.map((entrada) => entrada.caso.id);
    const { error } = await supabase
      .from("qa_cases")
      .update({ cycle_id: toCycleId, updated_at: new Date().toISOString() })
      .in("id", ids);
    if (error) {
      for (const entrada of lote) {
        for (const item of entrada.itens) {
          resultado.failed += 1;
          resultado.errors.push({ label: rotuloItem(item), message: error.message });
        }
      }
      continue;
    }
    resultado.migrated += lote.length;
    for (const entrada of lote) {
      resultado.resolved.push(...entrada.chaves);
      for (const item of entrada.itens) {
        if (item.documentId) {
          documentosLimpar.add(item.documentId);
        } else if (item.fac || item.os) {
          identidadesLimpar.push({ fac: item.fac, os: item.os });
        }
      }
      eventos.push({
        case_id: entrada.caso.id,
        event_type: "migracao_ciclo",
        payload: {
          fromCycleId: entrada.caso.cycle_id,
          toCycleId,
          documentId: entrada.itens[0]?.documentId ?? null,
          created: false,
        },
      });
    }
  }

  const criarLista = Array.from(criar.entries());
  if (criarLista.length > 0) {
    const documentos = await fetchDocumentosMigracao(criarLista.map(([id]) => id));
    const linhas: Record<string, unknown>[] = [];
    const criados: { id: string; item: DuplicateMigrationItem; chave: string }[] = [];

    for (const [documentId, entrada] of criarLista) {
      const documento = documentos.get(documentId);
      if (!documento) {
        resultado.failed += 1;
        resultado.errors.push({
          label: rotuloItem(entrada.item),
          message: "O documento existente não foi encontrado na base.",
        });
        continue;
      }

      const celulaCandidata = (entrada.item.fromCell || documento.cell || "nao_avaliado") as CellKey;
      const celula: CellKey = CELLS[celulaCandidata] ? celulaCandidata : "nao_avaliado";
      const campos = (documento.fields ?? {}) as Record<string, string>;
      const facFinal = (String(campos.fac ?? "").trim() || entrada.item.fac).trim();
      const osFinal = (String(campos.os ?? "").trim() || entrada.item.os).trim();
      const situacao = STATUS_BY_CELL[celula];
      const desfecho =
        celula === "refazer" ? "nao_conforme" : celula === "respondidos" ? "conforme" : "pendente";
      const id = crypto.randomUUID();

      linhas.push({
        id,
        document_id: documentId,
        fac: facFinal,
        os: osFinal,
        address: String(campos.endereco ?? "").trim(),
        municipality: String(campos.municipio ?? "").trim(),
        locality: String(campos.localidade ?? "").trim(),
        service_type: String(campos.servico ?? "").trim(),
        contractor: String(campos.contratada ?? "").trim(),
        analysis_status: situacao,
        outcome: desfecho,
        cell: celula,
        cycle_id: toCycleId,
      });
      criados.push({ id, item: entrada.item, chave: entrada.chave });
    }

    for (const lote of chunk(linhas, 100)) {
      const { error } = await supabase.from("qa_cases").insert(lote as never);
      const idsLote = new Set(lote.map((linha) => String(linha.id)));
      const doLote = criados.filter((entrada) => idsLote.has(entrada.id));
      if (error) {
        for (const criado of doLote) {
          resultado.failed += 1;
          resultado.errors.push({ label: rotuloItem(criado.item), message: error.message });
        }
        continue;
      }
      for (const criado of doLote) {
        resultado.created += 1;
        resultado.resolved.push(criado.chave);
        if (criado.item.documentId) {
          documentosLimpar.add(criado.item.documentId);
        }
        eventos.push({
          case_id: criado.id,
          event_type: "migracao_ciclo",
          payload: {
            fromCycleId: null,
            toCycleId,
            documentId: criado.item.documentId,
            created: true,
          },
        });
      }
    }
  }

  for (const lote of chunk(eventos, 100)) {
    const { error } = await supabase.from("qa_case_events").insert(lote as never);
    if (error) {
      console.warn("Tratativas migradas, mas alguns eventos não foram registrados", error.message);
    }
  }

  const docsLimpar = Array.from(documentosLimpar).filter(Boolean);
  for (const lote of chunk(docsLimpar, 100)) {
    const { error } = await supabase
      .from("qa_duplicate_uploads")
      .delete()
      .in("existing_document_id", lote);
    if (error) {
      console.warn("Não foi possível limpar parte do registro de duplicados", error.message);
    }
  }

  for (const identidade of identidadesLimpar) {
    const { error } = await supabase
      .from("qa_duplicate_uploads")
      .delete()
      .eq("fac", identidade.fac)
      .eq("os", identidade.os);
    if (error) {
      console.warn("Não foi possível limpar o registro do duplicado", error.message);
    }
  }

  invalidateAuditorCache();
  window.dispatchEvent(new Event("qualyflow:refresh"));
  return resultado;
}
