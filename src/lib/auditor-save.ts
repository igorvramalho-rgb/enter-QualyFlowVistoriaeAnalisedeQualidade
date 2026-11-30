import { supabase } from "@/integrations/supabase/client";
import { PHOTO_BUCKET } from "@/lib/photo-storage";
import { extractAuditorDocument, AUDITOR_FIELDS } from "@/lib/auditor-pdf";
import type { AuditorExtraction, AuditorItem } from "@/lib/auditor-pdf";
import { STATUS_BY_CELL, type AnalysisStatus, type CaseOutcome, type CellKey } from "@/lib/auditor";
import { getActiveCycleId, getCycles } from "@/lib/cycles";
import { deriveNumbersFromFileName } from "@/lib/fields";


/** N/A nunca vira conformidade nem não conformidade confirmada. */
const OUTCOME_BY_CELL: Record<CellKey, CaseOutcome> = {
  fiscalizacao: "pendente",
  refazer: "nao_conforme",
  respondidos: "conforme",
  rpa: "pendente",
  sae: "pendente",
  nao_avaliado: "pendente",
  nao_executado: "pendente",
};

/**
 * Persistência do Qualy Auditor.
 *
 * Ordem segura: o documento é registrado **antes** do upload do PDF. Assim,
 * qualquer falha deixa uma linha identificável (`upload_status = "pendente"`)
 * com nome do arquivo e fingerprint — nunca um arquivo anônimo no bucket.
 */

const AUDITOR_PREFIX = "qualyflow/auditor";
const SIGNED_TTL_SECONDS = 60 * 60 * 12;

export interface ExistingDocument {
  id: string;
  fileName: string;
  importedAt: string;
  uploadStatus: string;
  fingerprint: string;
}

function fail(error: unknown): never {
  throw error instanceof Error ? error : new Error(String(error));
}

export function originalPdfPath(documentId: string): string {
  return `${AUDITOR_PREFIX}/${documentId}/original.pdf`;
}

/** Fingerprints já registrados — deduplicação em lote com uma única consulta. */
export async function fetchAllFingerprints(): Promise<Set<string>> {
  const digitais = new Set<string>();
  const PASSO = 1000;

  for (let inicio = 0; ; inicio += PASSO) {
    const { data, error } = await supabase
      .from("qa_documents")
      .select("fingerprint")
      .range(inicio, inicio + PASSO - 1);
    if (error) {
      fail(error);
    }
    const linhas = data ?? [];
    linhas.forEach((row) => digitais.add(String(row.fingerprint)));
    if (linhas.length < PASSO) {
      return digitais;
    }
  }
}

/** Identidade (FV|OS) de todas as tratativas, sem teto de linhas. */
async function fetchCaseIdentityMap(): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const PASSO = 1000;

  for (let inicio = 0; ; inicio += PASSO) {
    const { data, error } = await supabase
      .from("qa_cases")
      .select("id, fac, os")
      .range(inicio, inicio + PASSO - 1);
    if (error) {
      fail(error);
    }
    const linhas = data ?? [];
    linhas.forEach((row) => mapa.set(`${row.fac}|${row.os}`, row.id));
    if (linhas.length < PASSO) {
      return mapa;
    }
  }
}

export async function findDocumentByFingerprint(
  fingerprint: string,
): Promise<ExistingDocument | null> {
  const { data, error } = await supabase
    .from("qa_documents")
    .select("id, file_name, imported_at, upload_status, fingerprint")
    .eq("fingerprint", fingerprint)
    .maybeSingle();

  if (error) {
    fail(error);
  }

  return data
    ? {
        id: data.id,
        fileName: data.file_name,
        importedAt: data.imported_at,
        uploadStatus: data.upload_status ?? "concluido",
        fingerprint: data.fingerprint,
      }
    : null;
}

async function upload(documentId: string, file: File): Promise<string> {
  const path = originalPdfPath(documentId);
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    fail(error);
  }
  return path;
}

export async function signedPdfUrl(path: string): Promise<string | null> {
  if (!path) {
    return null;
  }
  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, SIGNED_TTL_SECONDS);
  if (error) {
    return null;
  }
  return data?.signedUrl ?? null;
}

/** FV/OS vêm da extração; quando faltam, o nome do arquivo costuma trazê-las. */
export function resolveIdentity(
  fields: Record<string, string>,
  fileName: string,
): { fac: string; os: string } {
  const doNome = deriveNumbersFromFileName(fileName);
  return {
    fac: (fields.fac || doNome.fac || "").trim(),
    os: (fields.os || doNome.os || "").trim(),
  };
}

/**
 * Garante que o documento tenha uma tratativa e que ela esteja na célula pedida.
 * Sem isso, documento sem FV/OS ficava fora de todas as células.
 */
async function ensureCase(params: {
  documentId: string;
  fields: Record<string, string>;
  fileName: string;
  cell: CellKey;
  mapa: Map<string, string>;
  /** Ciclo de tratativa (Pós 60 por período). */
  cycleId?: string | null;
}): Promise<string | null> {
  const { fac, os } = resolveIdentity(params.fields, params.fileName);
  const chave = fac || os ? `${fac}|${os}` : `doc:${params.documentId}`;

  let existente = params.mapa.get(chave);

  if (!existente) {
    const consulta = supabase.from("qa_cases").select("id");
    const { data: achado } = fac || os
      ? await consulta.eq("fac", fac).eq("os", os).maybeSingle()
      : await consulta.eq("document_id", params.documentId).maybeSingle();

    if (achado?.id) {
      existente = achado.id;
      params.mapa.set(chave, achado.id);
    }
  }

  if (existente) {
    // Reimportação: além de religar o documento, completa o que estiver vazio
    // na tratativa (endereço, serviço, município, localidade, contratada).
    const { data: atual } = await supabase
      .from("qa_cases")
      .select("fac, os, address, municipality, locality, service_type, contractor, cycle_id")
      .eq("id", existente)
      .maybeSingle();

    const patch: Record<string, string> = {
      document_id: params.documentId,
      cell: params.cell,
      analysis_status: STATUS_BY_CELL[params.cell],
      updated_at: new Date().toISOString(),
    };

    const completar = (campo: string, atualValor: string | null, novoValor: string) => {
      if (!(atualValor ?? "").trim() && novoValor.trim()) {
        patch[campo] = novoValor.trim();
      }
    };

    if (atual?.cycle_id === null && params.cycleId) {
      patch.cycle_id = params.cycleId;
    }

    if (atual) {
      completar("fac", atual.fac, params.fields.fac ?? "");
      completar("os", atual.os, params.fields.os ?? "");
      completar("address", atual.address, params.fields.endereco ?? "");
      completar("municipality", atual.municipality, params.fields.municipio ?? "");
      completar("locality", atual.locality, params.fields.localidade ?? "");
      completar("service_type", atual.service_type, params.fields.servico ?? "");
      completar("contractor", atual.contractor, params.fields.contratada ?? "");
    }

    await supabase.from("qa_cases").update(patch as never).eq("id", existente);
    return existente;
  }

  const { data, error } = await supabase
    .from("qa_cases")
    .insert({
      document_id: params.documentId,
      fac,
      os,
      address: (params.fields.endereco ?? "").trim(),
      municipality: (params.fields.municipio ?? "").trim(),
      locality: (params.fields.localidade ?? "").trim(),
      service_type: (params.fields.servico ?? "").trim(),
      contractor: (params.fields.contratada ?? "").trim(),
      analysis_status: STATUS_BY_CELL[params.cell],
      outcome: OUTCOME_BY_CELL[params.cell],
      cell: params.cell,
      cycle_id: params.cycleId ?? null,
    })
    .select("id")
    .single();

  if (error) {
    fail(error);
  }

  const caseId = data?.id ?? null;
  if (caseId) {
    params.mapa.set(chave, caseId);
  }
  return caseId;
}

export interface ConfirmInput {
  extraction: AuditorExtraction;
  file: File;
  fields: Record<string, string>;
  items: AuditorItem[];
  /** Célula escolhida manualmente no momento da importação. */
  cell: CellKey;
  /** Ciclo de tratativa. */
  cycleId?: string | null;
}

export interface ConfirmResult {
  documentId: string;
  caseId: string | null;
  uploadOk: boolean;
  uploadError: string;
}

export async function confirmAuditorDocument(input: ConfirmInput): Promise<ConfirmResult> {
  const { extraction, file, fields, items, cell } = input;
  const documentId = crypto.randomUUID();

  // 1) Registro primeiro (identificável mesmo se o upload falhar).
  const { error: documentError } = await supabase.from("qa_documents").insert({
    id: documentId,
    fingerprint: extraction.fingerprint,
    file_name: extraction.fileName,
    pdf_path: "",
    pages: extraction.pages,
    fields,
    confidence: {},
    snippet: "",
    source: extraction.usedOcr ? "texto+ocr" : extraction.textAvailable ? "texto" : "sem-texto",
    text_available: extraction.textAvailable,
    upload_status: "pendente",
    upload_error: "",
    cell,
  });

  if (documentError) {
    fail(documentError);
  }

  // 2) Upload do PDF original.
  let uploadOk = true;
  let uploadError = "";
  try {
    const path = await upload(documentId, file);
    await supabase
      .from("qa_documents")
      .update({ pdf_path: path, upload_status: "concluido", upload_error: "" })
      .eq("id", documentId);
  } catch (problem) {
    uploadOk = false;
    uploadError = problem instanceof Error ? problem.message : "Falha no envio do PDF";
    await supabase
      .from("qa_documents")
      .update({ upload_status: "pendente", upload_error: uploadError })
      .eq("id", documentId);
  }

  // 3) Etapas avaliadas (classificação original intocada).
  if (items.length > 0) {
    const { error: itemsError } = await supabase.from("qa_document_items").insert(
      items.map((item) => ({
        document_id: documentId,
        code: item.code,
        description: item.description,
        original_result: item.originalResult,
        complement: item.complement,
        page_number: item.page,
      })),
    );
    if (itemsError) {
      fail(itemsError);
    }
  }

  // 4) Tratativa: garante uma por FV/OS (ou por documento, sem FV/OS).
  const caseId = await ensureCase({
    documentId,
    fields,
    fileName: extraction.fileName,
    cell,
    mapa: new Map<string, string>(),
    cycleId: input.cycleId ?? getActiveCycleId(),
  });

  if (caseId) {
    await supabase.from("qa_case_events").insert({
      case_id: caseId,
      event_type: "recebimento",
      payload: {
        documentId,
        fileName: extraction.fileName,
        pages: extraction.pages,
        uploadOk,
      } as never,
    });
  }

  return { documentId, caseId, uploadOk, uploadError };
}

/** Retoma o upload de um documento registrado que ficou pendente. */
export async function retryPendingUpload(
  documentId: string,
  fingerprint: string,
  file: File,
): Promise<{ ok: boolean; message: string }> {
  try {
    const path = await upload(documentId, file);
    const { error } = await supabase
      .from("qa_documents")
      .update({ pdf_path: path, upload_status: "concluido", upload_error: "", fingerprint })
      .eq("id", documentId);
    if (error) {
      fail(error);
    }
    return { ok: true, message: "PDF enviado e vínculo concluído." };
  } catch (problem) {
    const message = problem instanceof Error ? problem.message : "Falha no envio";
    await supabase
      .from("qa_documents")
      .update({ upload_status: "pendente", upload_error: message })
      .eq("id", documentId);
    return { ok: false, message };
  }
}

/* ------------------------------------------------------- importação em lote */

export interface BatchProgress {
  done: number;
  total: number;
  name: string;
}

export interface BatchFalha {
  fileName: string;
  error: string;
}

export interface BatchDuplicate {
  fileName: string;
  existingFileName: string;
  existingCell: string;
  existingCycleId: string | null;
  existingCycleName: string;
  existingDocumentId: string | null;
  fac: string;
  os: string;
  origin: "base" | "lote" | "arquivo";
}

export interface BatchResult {
  registrados: number;
  duplicados: number;
  movidos: number;
  falhas: number;
  pendentes: number;
  primeiroErro: string;
  /** Até 100 arquivos que não entraram, com o motivo. */
  falhasDetalhe: BatchFalha[];
  /** Duplicados deste lote, com o local exato do arquivo já existente. */
  duplicadosDetalhe: BatchDuplicate[];
}

const CONCURRENCY = 3;

/**
 * Identidade do serviço: mesma FV **e** mesma OS = arquivo duplicado.
 * Compara apenas dígitos, para ignorar formatação (FV 47387 = 047387).
 */
function chaveIdentidade(fac: string, os: string): string {
  const digitos = (valor: string) => valor.replace(/\D/g, "");
  return `${digitos(fac)}|${digitos(os)}`;
}

/** Erros que valem uma nova tentativa (rede instável, nuvem pausada, timeout). */
const TRANSITORIO = /fetch|network|rede|timeout|timed out|tempor|429|500|502|503|504|jwt|conex/i;

function pareceTransitorio(mensagem: string): boolean {
  return TRANSITORIO.test(mensagem);
}

/**
 * Importa vários PDFs. Cada arquivo é concluído de ponta a ponta (documento,
 * PDF, etapas, tratativa e evento) dentro do próprio try: uma falha em um
 * arquivo nunca interrompe os demais.
 */
export async function importAuditorBatch(params: {
  files: File[];
  cell: CellKey;
  ocr: boolean;
  cycleId?: string | null;
  onProgress?: (progress: BatchProgress) => void;
  shouldCancel?: () => boolean;
}): Promise<BatchResult> {
  const { files, cell, ocr, onProgress, shouldCancel } = params;
  // Sem ciclo informado, usa o selecionado na tela (mesmo após recarregar a página).
  const cycleId = params.cycleId ?? getActiveCycleId();

  const resultado: BatchResult = {
    registrados: 0,
    duplicados: 0,
    movidos: 0,
    falhas: 0,
    pendentes: 0,
    primeiroErro: "",
    falhasDetalhe: [],
    duplicadosDetalhe: [],
  };

  const [fingerprints, mapaCasos] = await Promise.all([fetchAllFingerprints(), fetchCaseIdentityMap()]);

  const vistos = new Set(fingerprints);
  const presentesNaBase = new Set(fingerprints);

  // Mesma FV + mesma OS já tratada = duplicado (regra pedida pelo usuário).
  const mapaPorIdentidade = new Map<string, string>();
  for (const [chave, caseId] of mapaCasos) {
    const [fac, os] = chave.split("|");
    const identidade = chaveIdentidade(fac ?? "", os ?? "");
    if (!identidade.startsWith("|") && !identidade.endsWith("|")) {
      mapaPorIdentidade.set(identidade, caseId);
    }
  }
  const identidadesDaBase = new Set(mapaPorIdentidade.keys());

  /** Arquivo deste lote que introduziu cada identidade (repetidos no lote). */
  const origemNoLote = new Map<string, string>();
  const identidadesEmAndamento = new Set<string>();
  const identidadePorArquivo = new Map<File, string>();
  /** Tentativas duplicadas: registradas para a aba Duplicados, sem mexer na célula. */
  const duplicadosLote: {
    fingerprint: string;
    file_name: string;
    existing_document_id: string | null;
    existing_file_name: string;
    existing_cell: string;
    existing_cycle_id: string | null;
    existing_cycle_name: string;
    existing_imported_at: string | null;
    fac: string;
    os: string;
    origin: "base" | "lote" | "arquivo";
  }[] = [];
  /** Fingerprint de cada arquivo, para desfazer a marca quando o arquivo falha. */
  const marcas = new Map<File, string>();
  let concluidos = 0;

  const registrar = async (file: File): Promise<void> => {
    const extraction = await extractAuditorDocument(file, { ocr });
    marcas.set(file, extraction.fingerprint);
    const fields = Object.fromEntries(
      AUDITOR_FIELDS.map(({ key }) => [key, extraction.fields[key].value]),
    );

    // FV/OS vêm do PDF; se o texto não trouxer, o nome do arquivo resolve.
    const doNome = deriveNumbersFromFileName(file.name);
    const fac = extraction.fields.fac.value || doNome.fac || "";
    const os = extraction.fields.os.value || doNome.os || "";
    const identidade = chaveIdentidade(fac, os);
    const identidadeValida = !identidade.startsWith("|") && !identidade.endsWith("|");
    identidadePorArquivo.set(file, identidadeValida ? identidade : "");

    const duplicadoPorIdentidade =
      identidadeValida && (mapaPorIdentidade.has(identidade) || identidadesEmAndamento.has(identidade));
    const duplicadoPorArquivo = vistos.has(extraction.fingerprint);

    // Duplicado = mesma FV e mesma OS (ou o mesmo arquivo já guardado).
    // Não é migrado para a célula; entra para o log da aba Duplicados.
    if (duplicadoPorIdentidade || duplicadoPorArquivo) {
      let existenteNome = "";
      let existenteCelula = "";
      let existenteCicloId: string | null = null;
      let existenteImportado: string | null = null;
      let existenteDocumento: string | null = null;

      if (duplicadoPorIdentidade) {
        const caseId = mapaPorIdentidade.get(identidade);
        if (caseId) {
          const { data } = await supabase
            .from("qa_cases")
            .select("cell, cycle_id, document_id, qa_documents(file_name, imported_at)")
            .eq("id", caseId)
            .maybeSingle();

          if (data) {
            existenteCelula = data.cell ?? "";
            existenteCicloId = data.cycle_id ?? null;
            existenteDocumento = data.document_id ?? null;
            const documento = (data as {
              qa_documents?: { file_name?: string; imported_at?: string } | null;
            }).qa_documents;
            existenteNome = documento?.file_name ?? "";
            existenteImportado = documento?.imported_at ?? null;
          }
        }
        if (!existenteNome) {
          existenteNome = origemNoLote.get(identidade) ?? "";
        }
      } else {
        const { data: existente } = await supabase
          .from("qa_documents")
          .select("id, file_name, cell, imported_at")
          .eq("fingerprint", extraction.fingerprint)
          .maybeSingle();

        existenteDocumento = existente?.id ?? null;
        existenteNome = existente?.file_name ?? origemNoLote.get(identidade) ?? "";
        existenteCelula = existente?.cell ?? "";
        existenteImportado = existente?.imported_at ?? null;

        if (existente?.id) {
          const { data: caso } = await supabase
            .from("qa_cases")
            .select("cell, cycle_id")
            .eq("document_id", existente.id)
            .limit(1)
            .maybeSingle();

          if (caso) {
            existenteCelula = existenteCelula || (caso.cell ?? "");
            existenteCicloId = caso.cycle_id ?? null;
          }
        }
      }

      const cicloExistente = existenteCicloId
        ? getCycles().find((ciclo) => ciclo.id === existenteCicloId)?.name ?? ""
        : "";

      const origem: BatchDuplicate["origin"] = duplicadoPorIdentidade
        ? identidadesDaBase.has(identidade)
          ? "base"
          : "lote"
        : presentesNaBase.has(extraction.fingerprint)
          ? "base"
          : "arquivo";

      duplicadosLote.push({
        fingerprint: extraction.fingerprint,
        file_name: file.name,
        existing_document_id: existenteDocumento,
        existing_file_name: existenteNome,
        existing_cell: existenteCelula,
        existing_cycle_id: existenteCicloId,
        existing_cycle_name: cicloExistente,
        existing_imported_at: existenteImportado,
        fac,
        os,
        origin: origem,
      });
      resultado.duplicados += 1;
      resultado.duplicadosDetalhe.push({
        fileName: file.name,
        existingFileName: existenteNome,
        existingCell: existenteCelula,
        existingCycleId: existenteCicloId,
        existingCycleName: cicloExistente,
        existingDocumentId: existenteDocumento,
        fac,
        os,
        origin: origem,
      });
      return;
    }

    vistos.add(extraction.fingerprint);
    if (identidadeValida) {
      identidadesEmAndamento.add(identidade);
      origemNoLote.set(identidade, file.name);
    }

    const documentId = crypto.randomUUID();
    const { error: docError } = await supabase.from("qa_documents").insert({
      id: documentId,
      fingerprint: extraction.fingerprint,
      file_name: extraction.fileName,
      pdf_path: "",
      pages: extraction.pages,
      fields,
      confidence: {},
      snippet: "",
      source: extraction.usedOcr ? "texto+ocr" : extraction.textAvailable ? "texto" : "sem-texto",
      text_available: extraction.textAvailable,
      upload_status: "pendente",
      upload_error: "",
      cell,
    });

    if (docError) {
      throw new Error(`registro do documento: ${docError.message}`);
    }

    let uploadOk = true;
    try {
      const path = await upload(documentId, file);
      await supabase
        .from("qa_documents")
        .update({ pdf_path: path, upload_status: "concluido" })
        .eq("id", documentId);
    } catch {
      uploadOk = false;
    }

    if (extraction.items.length > 0) {
      const { error: itensError } = await supabase.from("qa_document_items").insert(
        extraction.items.map((item) => ({
          document_id: documentId,
          code: item.code,
          description: item.description,
          original_result: item.originalResult,
          complement: item.complement,
          page_number: item.page,
        })),
      );
      if (itensError) {
        throw new Error(`etapas avaliadas: ${itensError.message}`);
      }
    }

    const caseId = await ensureCase({
      documentId,
      fields,
      fileName: extraction.fileName,
      cell,
      mapa: mapaCasos,
      cycleId,
    });

    if (caseId) {
      if (identidadeValida) {
        identidadesEmAndamento.delete(identidade);
        mapaPorIdentidade.set(identidade, caseId);
        mapaCasos.set(`${fields.fac}|${fields.os}`, caseId);
      }
      await supabase.from("qa_case_events").insert({
        case_id: caseId,
        event_type: "recebimento",
        payload: { documentId, fileName: extraction.fileName, pages: extraction.pages } as never,
      });
    }

    resultado.registrados += 1;
    if (!uploadOk) resultado.pendentes += 1;
  };

  const processar = async (entrada: File[]): Promise<File[]> => {
    const fila = [...entrada];
    const paraRepetir: File[] = [];

    const trabalhar = async (): Promise<void> => {
      for (;;) {
        if (shouldCancel?.()) {
          return;
        }
        const file = fila.shift();
        if (!file) {
          return;
        }
        try {
          await registrar(file);
        } catch (problem) {
          const mensagem = problem instanceof Error ? problem.message : "erro desconhecido";

          // O arquivo não pode continuar marcado como "já visto": se ele falhou
          // antes de gravar, a nova tentativa precisa registrá-lo de verdade.
          const marca = marcas.get(file);
          if (marca) {
            vistos.delete(marca);
          }
          const identidade = identidadePorArquivo.get(file);
          if (identidade) {
            identidadesEmAndamento.delete(identidade);
            if (origemNoLote.get(identidade) === file.name) {
              origemNoLote.delete(identidade);
            }
          }

          resultado.falhas += 1;
          if (!resultado.primeiroErro) {
            resultado.primeiroErro = `${file.name}: ${mensagem}`;
          }
          if (resultado.falhasDetalhe.length < 100) {
            resultado.falhasDetalhe.push({ fileName: file.name, error: mensagem });
          }
          if (pareceTransitorio(mensagem)) {
            paraRepetir.push(file);
          }
        } finally {
          concluidos = Math.min(files.length, concluidos + 1);
          onProgress?.({ done: concluidos, total: files.length, name: file.name });
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, fila.length) }, () => trabalhar()));
    return paraRepetir;
  };

  // Uma oscilação de rede não pode custar 125 arquivos: repete as falhas
  // temporárias antes de devolver o resultado.
  let restantes = await processar(files);

  for (let rodada = 1; rodada <= 2 && restantes.length > 0 && !shouldCancel?.(); rodada += 1) {
    await new Promise((resolver) => setTimeout(resolver, 700 * rodada));
    resultado.falhas = 0;
    resultado.falhasDetalhe = [];
    resultado.primeiroErro = "";
    restantes = await processar(restantes);
  }

  // Log de duplicados (best-effort): nunca derruba a importação.
  if (duplicadosLote.length > 0) {
    const batchId = crypto.randomUUID();
    for (let indice = 0; indice < duplicadosLote.length; indice += 100) {
      const lote = duplicadosLote
        .slice(indice, indice + 100)
        .map((item) => ({ ...item, batch_id: batchId }));
      await supabase.from("qa_duplicate_uploads").insert(lote as never);
    }
  }

  return resultado;
}
