import { supabase } from "@/integrations/supabase/client";
import { CELLS, STATUS_BY_CELL, invalidateAuditorCache, type CellKey } from "@/lib/auditor";
import { PHOTO_BUCKET } from "@/lib/photo-storage";

/**
 * Registro de tentativas duplicadas na importação.
 * O log não guarda o PDF: ele aponta qual arquivo já existia na base para que o
 * operador apague o repetido no computador e limpe o registro aqui.
 */

export interface DuplicateUpload {
  id: string;
  fileName: string;
  existingFileName: string;
  existingCell: string;
  cycleId: string | null;
  cycleName: string;
  existingDocumentId: string | null;
  fingerprint: string;
  fac: string;
  os: string;
  origin: "base" | "lote" | "arquivo";
  createdAt: string;
  existingImportedAt: string | null;
}

function rotuloCelula(valor: string): string {
  if (!valor) {
    return "—";
  }
  return CELLS[valor as CellKey]?.label ?? valor;
}

function paraRegistro(row: {
  id: string;
  file_name: string;
  existing_file_name: string;
  existing_cell: string;
  existing_cycle_id: string | null;
  existing_cycle_name: string;
  existing_document_id: string | null;
  fingerprint: string;
  fac: string;
  os: string;
  origin: string;
  created_at: string;
  existing_imported_at: string | null;
}): DuplicateUpload {
  return {
    id: row.id,
    fileName: row.file_name,
    existingFileName: row.existing_file_name,
    existingCell: row.existing_cell,
    cycleId: row.existing_cycle_id,
    cycleName: row.existing_cycle_name,
    existingDocumentId: row.existing_document_id,
    fingerprint: row.fingerprint,
    fac: row.fac,
    os: row.os,
    origin: row.origin === "lote" || row.origin === "arquivo" ? row.origin : "base",
    createdAt: row.created_at,
    existingImportedAt: row.existing_imported_at,
  };
}

export async function fetchDuplicateUploads(): Promise<DuplicateUpload[]> {
  const { data, error } = await supabase
    .from("qa_duplicate_uploads")
    .select(
      "id, file_name, existing_file_name, existing_cell, existing_cycle_id, existing_cycle_name, existing_document_id, fingerprint, fac, os, origin, created_at, existing_imported_at",
    )
    .order("created_at", { ascending: false })
    .limit(5000);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map(paraRegistro);
}

export async function countDuplicateUploads(): Promise<number> {
  const { count, error } = await supabase
    .from("qa_duplicate_uploads")
    .select("id", { count: "exact", head: true });

  if (error) {
    return 0;
  }
  return count ?? 0;
}

export interface DuplicateCleanupResult {
  logs: number;
  documents: number;
  files: number;
  preserved: number;
}

interface DuplicateRowLite {
  id: string;
  existing_document_id: string | null;
  fac: string;
  os: string;
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const partes: T[][] = [];
  for (let indice = 0; indice < items.length; indice += size) {
    partes.push(items.slice(indice, indice + size));
  }
  return partes;
};

const digitos = (valor: string) => (valor ?? "").replace(/\D/g, "");

async function fetchDuplicateRows(ids?: string[]): Promise<DuplicateRowLite[]> {
  const rows: DuplicateRowLite[] = [];

  if (ids && ids.length > 0) {
    for (const lote of chunk(ids, 100)) {
      const { data, error } = await supabase
        .from("qa_duplicate_uploads")
        .select("id, existing_document_id, fac, os")
        .in("id", lote);
      if (error) {
        throw new Error(error.message);
      }
      rows.push(...((data ?? []) as DuplicateRowLite[]));
    }
    return rows;
  }

  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase
      .from("qa_duplicate_uploads")
      .select("id, existing_document_id, fac, os")
      .order("id", { ascending: true })
      .range(inicio, inicio + 999);
    if (error) {
      throw new Error(error.message);
    }
    const lote = (data ?? []) as DuplicateRowLite[];
    rows.push(...lote);
    if (lote.length < 1000) {
      break;
    }
  }
  return rows;
}

async function deleteByIds(ids: string[]): Promise<void> {
  for (const lote of chunk(ids, 100)) {
    const { error } = await supabase.from("qa_duplicate_uploads").delete().in("id", lote);
    if (error) {
      throw new Error(error.message);
    }
  }
}

/**
 * Apaga os registros escolhidos e, de verdade, os PDFs/documentos que ficaram
 * sem nenhuma tratativa. Documentos ligados a uma FV/OS com tratativa são
 * preservados: o PDF deles é o arquivo válido do serviço.
 */
async function cleanupDuplicateRows(rows: DuplicateRowLite[]): Promise<DuplicateCleanupResult> {
  if (rows.length === 0) {
    return { logs: 0, documents: 0, files: 0, preserved: 0 };
  }

  const documentos = Array.from(
    new Set(rows.map((row) => row.existing_document_id).filter((id): id is string => Boolean(id))),
  );

  const comTratativa = new Set<string>();
  for (const lote of chunk(documentos, 100)) {
    const { data, error } = await supabase
      .from("qa_cases")
      .select("document_id")
      .in("document_id", lote);
    if (error) {
      throw new Error(error.message);
    }
    for (const caso of (data ?? []) as { document_id: string | null }[]) {
      if (caso.document_id) {
        comTratativa.add(caso.document_id);
      }
    }
  }

  const orfaos = documentos.filter((id) => !comTratativa.has(id));
  const arquivos: { id: string; pdf_path: string }[] = [];

  for (const lote of chunk(orfaos, 100)) {
    const { data, error } = await supabase
      .from("qa_documents")
      .select("id, pdf_path")
      .in("id", lote);
    if (error) {
      throw new Error(error.message);
    }
    arquivos.push(...((data ?? []) as { id: string; pdf_path: string }[]));
  }

  const caminhos = arquivos
    .map((documento) => documento.pdf_path)
    .filter((caminho) => Boolean(caminho) && !/^https?:|^data:|^blob:/.test(caminho));

  // Primeiro remove os arquivos do armazenamento. Se a remoção falhar, nada
  // no banco é apagado, para não perder o caminho do PDF.
  for (const lote of chunk(Array.from(new Set(caminhos)), 100)) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(lote);
    if (error) {
      throw new Error(`Não foi possível apagar os PDFs: ${error.message}`);
    }
  }

  for (const lote of chunk(orfaos, 100)) {
    const { error } = await supabase.from("qa_documents").delete().in("id", lote);
    if (error) {
      throw new Error(error.message);
    }
  }

  await deleteByIds(rows.map((row) => row.id));

  invalidateAuditorCache();
  window.dispatchEvent(new Event("qualyflow:refresh"));

  return {
    logs: rows.length,
    documents: orfaos.length,
    files: new Set(caminhos).size,
    preserved: documentos.length - orfaos.length,
  };
}

/** Apaga os registros de duplicidade e os PDFs sem tratativa vinculados. */
export async function deleteDuplicateUploads(ids?: string[]): Promise<DuplicateCleanupResult> {
  const rows = await fetchDuplicateRows(ids);
  return cleanupDuplicateRows(rows);
}

/** Apaga só os duplicados desta importação (mesmos documentos/FV+OS). */
export async function deleteDuplicateUploadsForDetails(
  items: { existingDocumentId: string | null; fac: string; os: string }[],
): Promise<DuplicateCleanupResult> {
  if (items.length === 0) {
    return { logs: 0, documents: 0, files: 0, preserved: 0 };
  }

  const porDocumento = new Set(
    items.map((item) => item.existingDocumentId).filter((id): id is string => Boolean(id)),
  );
  const porIdentidade = new Set(
    items
      .filter((item) => item.fac || item.os)
      .map((item) => `${digitos(item.fac)}|${digitos(item.os)}`),
  );

  const rows = await fetchDuplicateRows();
  const alvos = rows.filter((row) => {
    if (row.existing_document_id && porDocumento.has(row.existing_document_id)) {
      return true;
    }
    return porIdentidade.has(`${digitos(row.fac)}|${digitos(row.os)}`);
  });

  return cleanupDuplicateRows(alvos);
}

const dataBR = (valor: string | null) => {
  if (!valor) {
    return "";
  }
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? "" : data.toLocaleDateString("pt-BR");
};

export interface DuplicateMigration {
  caseId: string;
  fromCycleId: string | null;
  toCycleId: string;
  alreadyThere: boolean;
  created: boolean;
}

/**
 * Move a tratativa do arquivo já existente para outro ciclo.
 * A célula, os dados e o histórico são mantidos; muda apenas o ciclo.
 * Se o documento existir sem tratativa, a tratativa é criada no ciclo escolhido.
 */
export async function migrateDuplicateCase(params: {
  documentId: string | null;
  fac?: string;
  os?: string;
  fromCell?: string;
  toCycleId: string;
}): Promise<DuplicateMigration> {
  const documentId = params.documentId || null;
  const fac = (params.fac ?? "").trim();
  const os = (params.os ?? "").trim();
  const toCycleId = params.toCycleId;

  if (!toCycleId) {
    throw new Error("Escolha o ciclo de destino.");
  }
  if (!documentId && !fac && !os) {
    throw new Error("Não foi possível identificar o documento existente.");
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

  let caso: { id: string; cycle_id: string | null; cell: string | null } | null = null;

  if (documentId) {
    const { data, error } = await supabase
      .from("qa_cases")
      .select("id, cycle_id, cell")
      .eq("document_id", documentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new Error(error.message);
    }
    caso = data;
  }

  if (!caso && (fac || os)) {
    const { data, error } = await supabase
      .from("qa_cases")
      .select("id, cycle_id, cell")
      .eq("fac", fac)
      .eq("os", os)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new Error(error.message);
    }
    caso = data;
  }

  let created = false;

  if (!caso) {
    if (!documentId) {
      throw new Error("Não foi possível localizar a tratativa ou o documento existente.");
    }

    const { data: documento, error: documentoError } = await supabase
      .from("qa_documents")
      .select("id, file_name, cell, fields")
      .eq("id", documentId)
      .maybeSingle();
    if (documentoError) {
      throw new Error(documentoError.message);
    }
    if (!documento) {
      throw new Error("O documento existente não foi encontrado na base.");
    }

    const celulaCandidata = (params.fromCell || documento.cell || "nao_avaliado") as CellKey;
    const celula: CellKey = CELLS[celulaCandidata] ? celulaCandidata : "nao_avaliado";
    const campos = (documento.fields ?? {}) as Record<string, string>;
    const facFinal = (String(campos.fac ?? "").trim() || fac).trim();
    const osFinal = (String(campos.os ?? "").trim() || os).trim();
    const situacao = STATUS_BY_CELL[celula];
    const resultado =
      celula === "refazer" ? "nao_conforme" : celula === "respondidos" ? "conforme" : "pendente";

    const { data: criado, error: casoError } = await supabase
      .from("qa_cases")
      .insert({
        document_id: documentId,
        fac: facFinal,
        os: osFinal,
        address: String(campos.endereco ?? "").trim(),
        municipality: String(campos.municipio ?? "").trim(),
        locality: String(campos.localidade ?? "").trim(),
        service_type: String(campos.servico ?? "").trim(),
        contractor: String(campos.contratada ?? "").trim(),
        analysis_status: situacao,
        outcome: resultado,
        cell: celula,
        cycle_id: toCycleId,
      })
      .select("id")
      .single();
    if (casoError) {
      throw new Error(casoError.message);
    }

    caso = { id: criado.id, cycle_id: toCycleId, cell: celula };
    created = true;
  }

  if (!created && caso.cycle_id === toCycleId) {
    return { caseId: caso.id, fromCycleId: caso.cycle_id, toCycleId, alreadyThere: true, created: false };
  }

  const fromCycleId = created ? null : caso.cycle_id;

  if (!created) {
    const { error: updateError } = await supabase
      .from("qa_cases")
      .update({ cycle_id: toCycleId, updated_at: new Date().toISOString() })
      .eq("id", caso.id);
    if (updateError) {
      throw new Error(updateError.message);
    }
  }

  const { error: eventError } = await supabase.from("qa_case_events").insert({
    case_id: caso.id,
    event_type: "migracao_ciclo",
    payload: { fromCycleId, toCycleId, documentId, created } as never,
  });
  if (eventError) {
    console.warn("Tratativa migrada, mas o evento não foi registrado", eventError.message);
  }

  // O arquivo deixou de ser um duplicado pendente ao entrar no ciclo escolhido.
  const limpeza = documentId
    ? supabase.from("qa_duplicate_uploads").delete().eq("existing_document_id", documentId)
    : fac && os
      ? supabase.from("qa_duplicate_uploads").delete().eq("fac", fac).eq("os", os)
      : null;
  if (limpeza) {
    const { error: logError } = await limpeza;
    if (logError) {
      console.warn("Não foi possível limpar o registro de duplicados", logError.message);
    }
  }

  invalidateAuditorCache();
  window.dispatchEvent(new Event("qualyflow:refresh"));

  return { caseId: caso.id, fromCycleId, toCycleId, alreadyThere: false, created };
}

/** Planilha para localizar e apagar os repetidos no computador. */
export async function buildDuplicatesWorkbook(rows: DuplicateUpload[]): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Qualy Auditor";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Duplicados", {
    properties: { defaultRowHeight: 16, tabColor: { argb: "FFB91C1C" } },
  });

  sheet.columns = [
    { header: "Arquivo duplicado", key: "fileName", width: 46 },
    { header: "Já existia como", key: "existingFileName", width: 46 },
    { header: "Origem", key: "origin", width: 16 },
    { header: "FV", key: "fac", width: 12 },
    { header: "OS", key: "os", width: 16 },
    { header: "Ciclo", key: "cycle", width: 28 },
    { header: "Módulo / célula", key: "cell", width: 30 },
    { header: "Documento importado em", key: "importedAt", width: 22 },
    { header: "Duplicado detectado em", key: "createdAt", width: 24 },
  ];

  sheet.getRow(1).height = 22;
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1F3A" } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });

  rows.forEach((row, indice) => {
    const linha = sheet.addRow({
      fileName: row.fileName,
      existingFileName: row.existingFileName || "—",
      origin:
        row.origin === "lote"
          ? "Mesma FV/OS no lote"
          : row.origin === "arquivo"
            ? "Mesmo arquivo já guardado"
            : "Mesma FV/OS na base",
      fac: row.fac,
      os: row.os,
      cycle: row.cycleName || "—",
      cell: rotuloCelula(row.existingCell),
      importedAt: dataBR(row.existingImportedAt),
      createdAt: dataBR(row.createdAt),
    });

    linha.eachCell((cell) => {
      cell.font = { size: 10, color: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "middle" };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8F0" } } };
      if (indice % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    });
  });

  sheet.autoFilter = { from: "A1", to: `I${Math.max(1, rows.length + 1)}` };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  sheet.addRow([]);
  const nota = sheet.addRow([
    "Duplicado = mesmo FV e mesma OS (ou o mesmo arquivo já guardado). Nenhum documento, FV/OS ou célula foi alterado.",
  ]);
  nota.font = { italic: true, size: 9, color: { argb: "FF64748B" } };

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
