import type { CaseRow } from "@/lib/auditor";
import {
  includedSlots,
  type ReportDraft,
} from "@/lib/report-document";
import { getTemplate } from "@/lib/report-templates";

/**
 * Mesa de Emissão — lógica de prontidão dos rascunhos e busca operacional.
 *
 * Tudo é calculado a partir do que já está salvo no Emissor (qualyflow_reports)
 * e no Qualy Auditor (qa_cases/qa_reports). Nada é inventado ou preenchido
 * automaticamente.
 */

/** Campos de identificação que precisam estar preenchidos em cada modelo. */
export const CAMPOS_ESSENCIAIS: Record<string, string[]> = {
  sgz_156: ["endereco", "dataVistoria", "protocoloSgz", "os"],
  pos_60_passeio: ["os", "fac", "endereco", "data"],
  pos_60_via: ["os", "fac", "endereco", "data"],
  fiscalizar_pendencias: ["protocolo", "os", "endereco", "dataFiscalizacao"],
};

export interface ProntidaoRelatorio {
  draft: ReportDraft;
  pct: number;
  fotosPreenchidas: number;
  fotosPrevistas: number;
  fotosFaltando: string[];
  camposFaltando: string[];
}

function temFoto(draft: ReportDraft, slotId: string): boolean {
  const entry = draft.photos?.[slotId];
  return Boolean(entry?.path || entry?.dataUrl);
}

export function analisarProntidao(draft: ReportDraft): ProntidaoRelatorio {
  const template = getTemplate(draft.templateId);
  const idsEssenciais = CAMPOS_ESSENCIAIS[draft.templateId] ?? template.fields.map((field) => field.id);

  const camposFaltando = idsEssenciais
    .filter((id) => !(draft.values?.[id] ?? "").trim())
    .map((id) => template.fields.find((field) => field.id === id)?.label ?? id);

  const slotsQueEntram = includedSlots(draft.templateId, draft.photos ?? {});
  const fotosFaltando = slotsQueEntram
    .filter((slot) => !temFoto(draft, slot.id))
    .map((slot) => slot.caption);
  const fotosPreenchidas = slotsQueEntram.filter((slot) => temFoto(draft, slot.id)).length;

  const total = idsEssenciais.length + slotsQueEntram.length;
  const ok = idsEssenciais.length - camposFaltando.length + fotosPreenchidas;
  const pct = total > 0 ? Math.round((ok / total) * 100) : 100;

  return {
    draft,
    pct,
    fotosPreenchidas,
    fotosPrevistas: slotsQueEntram.length,
    fotosFaltando,
    camposFaltando,
  };
}

function somenteDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

/** Chaves de identificação de um rascunho (FAC, OS, protocolo). */
export function chavesDoDraft(draft: ReportDraft): string[] {
  const valores = draft.values ?? {};
  const brutos = [valores.fac, valores.os, valores.protocoloSgz, valores.protocolo];
  const chaves = new Set<string>();
  for (const bruto of brutos) {
    const texto = (bruto ?? "").trim().toLowerCase();
    if (texto.length >= 3) {
      chaves.add(texto);
    }
    const digitos = somenteDigitos(texto);
    if (digitos.length >= 4) {
      chaves.add(digitos);
    }
  }
  return Array.from(chaves);
}

function chavesDoCaso(caso: CaseRow): string[] {
  const chaves = new Set<string>();
  for (const bruto of [caso.fac, caso.os]) {
    const texto = (bruto ?? "").trim().toLowerCase();
    if (texto.length >= 3) {
      chaves.add(texto);
    }
    const digitos = somenteDigitos(texto);
    if (digitos.length >= 4) {
      chaves.add(digitos);
    }
  }
  return Array.from(chaves);
}

/** Rascunhos do Emissor que citam a mesma FAC/OS de cada FV/OS do Auditor. */
export function indexarDraftsPorCaso(
  drafts: ReportDraft[],
  casos: CaseRow[],
): Map<string, ReportDraft[]> {
  const porChave = new Map<string, ReportDraft[]>();
  for (const draft of drafts) {
    for (const chave of chavesDoDraft(draft)) {
      const lista = porChave.get(chave);
      if (lista) {
        lista.push(draft);
      } else {
        porChave.set(chave, [draft]);
      }
    }
  }

  const resultado = new Map<string, ReportDraft[]>();
  for (const caso of casos) {
    const encontrados = new Map<string, ReportDraft>();
    for (const chave of chavesDoCaso(caso)) {
      for (const draft of porChave.get(chave) ?? []) {
        encontrados.set(draft.id, draft);
      }
    }
    if (encontrados.size > 0) {
      resultado.set(caso.id, Array.from(encontrados.values()));
    }
  }
  return resultado;
}

export interface ResultadoBusca {
  casos: CaseRow[];
  rascunhos: ReportDraft[];
}

/** Busca operacional por FAC, OS, endereço, arquivo ou conteúdo do rascunho. */
export function buscarNaMesa(
  termo: string,
  casos: CaseRow[],
  drafts: ReportDraft[],
  limite = 8,
): ResultadoBusca {
  const bruto = termo.trim().toLowerCase();
  if (bruto.length < 2) {
    return { casos: [], rascunhos: [] };
  }
  const digitos = somenteDigitos(bruto);

  const casosEncontrados = casos.filter((caso) => {
    const campos = [caso.fac, caso.os, caso.address, caso.municipality, caso.locality, caso.fileName, caso.motive];
    const texto = campos.map((valor) => (valor ?? "").toLowerCase()).join(" ");
    if (texto.includes(bruto)) {
      return true;
    }
    if (digitos.length >= 3) {
      const facOs = `${somenteDigitos(caso.fac)} ${somenteDigitos(caso.os)}`;
      return facOs.includes(digitos);
    }
    return false;
  });

  const rascunhosEncontrados = drafts.filter((draft) => {
    const template = getTemplate(draft.templateId);
    const valores = Object.values(draft.values ?? {}).join(" ");
    const texto = [draft.name, template.title, template.shortTitle, valores].join(" ").toLowerCase();
    if (texto.includes(bruto)) {
      return true;
    }
    if (digitos.length >= 3) {
      return chavesDoDraft(draft).some((chave) => chave.includes(digitos));
    }
    return false;
  });

  return {
    casos: casosEncontrados.slice(0, limite),
    rascunhos: rascunhosEncontrados.slice(0, limite),
  };
}
