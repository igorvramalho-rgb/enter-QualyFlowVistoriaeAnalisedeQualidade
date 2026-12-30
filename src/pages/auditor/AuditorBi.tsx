import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AuditorShell } from "@/components/auditor/auditor-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import {
  ANALYSIS_ORDER,
  ANALYSIS_STATUS,
  AUDITOR_SIGNATURE,
  CELLS,
  CELL_KEYS,
  REDO_STATUS,
  cachedCases,
  fetchAuditorCounts,
  fetchDocumentAddressSources,
  type AuditorCounts,
  fetchCases,
  fetchRedoQueue,
  fetchReportsQueue,
  type AnalysisStatus,
  type AuditorRedo,
  type AuditorReport,
  type CaseRow,
  type CellKey,
} from "@/lib/auditor";
import { savePdfBlob } from "@/lib/report-export";
import { buildAuditorWorkbook } from "@/lib/auditor-bi-excel";
import { buildAddressIndex } from "@/lib/address-index";
import { useActiveCycle, useCycles } from "@/lib/cycles";
import { fetchCycleComparison, type CycleStat } from "@/lib/cycle-compare";
import { buildBiPdf, type BiCell } from "@/lib/auditor-bi-pdf";
import { downloadCsv } from "@/lib/csv";
import { formatDateBR } from "@/lib/fields";

interface Filters {
  from: string;
  to: string;
  locality: string;
  service: string;
  status: string;
}

const EMPTY: Filters = { from: "", to: "", locality: "", service: "", status: "" };

function kpisBase(total: number, parte: number): number {
  if (total === 0) return 0;
  return Math.round((parte / total) * 100);
}

function monthKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Células disponíveis no recorte do relatório; "não executado" fica fora do PDF por regra do modelo. */
const REPORT_CELL_KEYS = CELL_KEYS.filter((key) => key !== "nao_executado");

interface BiReportKpis {
  recebidas: number;
  analisadas: number;
  aguardando: number;
  fiscalizacao: number;
  relatorios: number;
  refazerTotal: number;
  refazerPendentes: number;
  corrigidos: number;
  devolucoes: number;
  encerradas: number;
}

interface BiReportSnapshot {
  cells: BiCell[];
  motivos: { motivo: string; total: number }[];
  unicas: number;
  resumo: string;
  conclusao: string;
  kpis: BiReportKpis;
}

/**
 * Calcula os mesmos indicadores do painel para o recorte escolhido no diálogo
 * do relatório. Não altera os gráficos nem os filtros da tela.
 */
function buildBiReportSnapshot(
  cases: CaseRow[],
  redo: AuditorRedo[],
  reports: AuditorReport[],
  selectedCells: CellKey[] | null,
): BiReportSnapshot {
  const base = selectedCells
    ? cases.filter((row) => selectedCells.includes(row.cell))
    : cases;
  const cellKeys = selectedCells ?? CELL_KEYS;
  const totalBase = base.length;

  const cells: BiCell[] = cellKeys.map((key) => {
    const daCelula = base.filter((row) => row.cell === key);
    const devolucoes = daCelula.reduce((total, row) => total + row.returnedCount, 0);
    const pct = totalBase > 0 ? Math.round((daCelula.length / totalBase) * 100) : 0;

    const servicos = new Map<string, number>();
    daCelula.forEach((row) => {
      const nome = row.serviceType || "Não informado";
      servicos.set(nome, (servicos.get(nome) ?? 0) + 1);
    });
    const topServicos = Array.from(servicos.entries())
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    const frase =
      daCelula.length === 0
        ? "Sem registros nesta célula no recorte."
        : `${daCelula.length} FV/OS (${pct}% do total)${
            devolucoes > 0 ? ` e ${devolucoes} devolução(ões) da AlphaGeos` : ""
          }. Serviço predominante: ${topServicos[0]?.nome ?? "não informado"}.`;

    return {
      key,
      label: CELLS[key].label,
      total: daCelula.length,
      devolucoes,
      pct,
      servicos: topServicos.map((servico) => servico.nome),
      analise: frase,
    };
  });

  const motivosMap = new Map<string, number>();
  base
    .filter((row) => row.cell === "nao_avaliado")
    .forEach((row) => {
      const motivo = (row.motive || "Não informado").trim();
      motivosMap.set(motivo, (motivosMap.get(motivo) ?? 0) + 1);
    });
  const motivos = Array.from(motivosMap.entries())
    .map(([motivo, total]) => ({ motivo, total }))
    .sort((a, b) => b.total - a.total);

  const unicas = new Set(base.map((row) => `${row.fac}|${row.os}`)).size;
  const valor = (key: string) => cells.find((cell) => cell.key === key)?.total ?? 0;
  const porStatus = (status: AnalysisStatus) => base.filter((row) => row.status === status).length;
  const devolucoes = base.reduce((total, row) => total + row.returnedCount, 0);
  const refazerPendentes = redo.filter((row) => row.status !== "encerrado").length;
  const motivoTop = motivos[0];

  const kpis: BiReportKpis = {
    recebidas: totalBase,
    analisadas: base.filter((row) => row.status !== "aguardando_analise").length,
    aguardando: porStatus("aguardando_analise"),
    fiscalizacao:
      porStatus("encaminhado_fiscalizacao") + porStatus("aguardando_retorno_fiscal"),
    relatorios: reports.filter((row) => row.status === "enviado").length,
    refazerTotal: redo.length,
    refazerPendentes,
    corrigidos: redo.filter(
      (row) => row.status === "corrigido_fotos" || row.status === "encerrado",
    ).length,
    devolucoes,
    encerradas: porStatus("encerrado"),
  };
  const naoAvaliadosTexto =
    valor("nao_avaliado") > 0
      ? ` Há ${valor("nao_avaliado")} serviço(s) não avaliado(s)${
          motivoTop
            ? `, sendo o motivo mais frequente "${motivoTop.motivo}" (${motivoTop.total})`
            : ""
        }.`
      : "";

  const selecionadasTexto = selectedCells
    ? selectedCells
        .map((key) => `${CELLS[key].label} (${valor(key)})`)
        .join(", ")
    : "";

  const resumo = selectedCells
    ? `No recorte selecionado, foram avaliadas ${unicas} FV/OS: ${selecionadasTexto}.`
    : `Foram avaliadas ${unicas} FV/OS: ${valor("fiscalizacao")} em fiscalização, ${valor(
        "refazer",
      )} em refazer, ${valor("respondidos")} executados, ${valor("rpa")} em defesa técnica, ${valor(
        "nao_avaliado",
      )} em análise (não avaliados) e ${valor("nao_executado")} não executado(s).`;

  const conclusao =
    totalBase === 0
      ? "Não há dados suficientes no recorte para conclusão gerencial."
      : selectedCells
        ? `No recorte selecionado, foram tratadas ${unicas} FV/OS.${naoAvaliadosTexto} Restam ${refazerPendentes} pendência(s) de correção e ${devolucoes} devolução(ões) da AlphaGeos a tratar. Recomenda-se acompanhamento semanal até a zeragem das pendências.`
        : `Foram tratadas ${unicas} FV/OS no período. As células Em fiscalização (${valor(
            "fiscalizacao",
          )}) e Refazer (${valor("refazer")}) concentram as ações em andamento.${naoAvaliadosTexto} Restam ${refazerPendentes} pendência(s) de correção e ${devolucoes} devolução(ões) da AlphaGeos a tratar. Recomenda-se acompanhamento semanal até a zeragem das pendências.`;

  return { cells, motivos, unicas, resumo, conclusao, kpis };
}

export default function AuditorBi() {
  const ciclo = useActiveCycle();
  const ciclos = useCycles();
  const [cases, setCases] = useState<CaseRow[]>(() => cachedCases() ?? []);
  const [redo, setRedo] = useState<AuditorRedo[]>([]);
  const [reports, setReports] = useState<AuditorReport[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [totais, setTotais] = useState<AuditorCounts | null>(null);
  const [comparativo, setComparativo] = useState<CycleStat[]>([]);
  const [medicaoInicio, setMedicaoInicio] = useState("2026-10-15");
  const [pdfPronto, setPdfPronto] = useState<{ url: string; nome: string } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<"pdf" | "excel">("pdf");
  const [reportMode, setReportMode] = useState<"completo" | "filtros">("filtros");
  const [reportCells, setReportCells] = useState<Set<CellKey>>(
    () => new Set(REPORT_CELL_KEYS),
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [listaCasos, listaRedo, listaRelatorios, contagens] = await Promise.all([
        fetchCases({ cycleId: ciclo }),
        fetchRedoQueue(),
        fetchReportsQueue(),
        fetchAuditorCounts(true, ciclo),
      ]);
      setCases(listaCasos);
      setRedo(listaRedo);
      setReports(listaRelatorios);
      setTotais(contagens);
    } catch (problem) {
      toast.error("Falha ao carregar o painel", {
        description: problem instanceof Error ? problem.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [ciclo]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetchCycleComparison().then(setComparativo).catch(() => setComparativo([]));
  }, [ciclo, cases.length]);

  const filtrados = useMemo(() => {
    const from = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : null;
    const to = filters.to ? new Date(`${filters.to}T23:59:59`).getTime() : null;

    return cases.filter((row) => {
      const created = new Date(row.updatedAt).getTime();
      if (from && created < from) return false;
      if (to && created > to) return false;
      if (filters.locality && row.locality !== filters.locality) return false;
      if (filters.service && row.serviceType !== filters.service) return false;
      if (filters.status && row.status !== filters.status) return false;
      return true;
    });
  }, [cases, filters]);

  const ids = useMemo(() => new Set(filtrados.map((row) => row.id)), [filtrados]);
  const redoFiltrado = useMemo(() => redo.filter((row) => ids.has(row.caseId)), [redo, ids]);
  const reportsFiltrados = useMemo(
    () => reports.filter((row) => ids.has(row.caseId)),
    [reports, ids],
  );

  const kpis = useMemo(() => {
    const porStatus = (status: AnalysisStatus) => filtrados.filter((row) => row.status === status).length;
    const pendentes = redoFiltrado.filter((row) => row.status !== "encerrado");
    return {
      recebidas: filtrados.length,
      analisadas: filtrados.filter((row) => row.status !== "aguardando_analise").length,
      aguardando: porStatus("aguardando_analise"),
      fiscalizacao: porStatus("encaminhado_fiscalizacao") + porStatus("aguardando_retorno_fiscal"),
      relatorios: reportsFiltrados.filter((row) => row.status === "enviado").length,
      refazerTotal: redoFiltrado.length,
      refazerPendentes: pendentes.length,
      corrigidos: redoFiltrado.filter((row) => row.status === "corrigido_fotos" || row.status === "encerrado").length,
      devolucoes: filtrados.reduce((total, row) => total + row.returnedCount, 0),
      encerradas: porStatus("encerrado"),
    };
  }, [filtrados, redoFiltrado, reportsFiltrados]);

  const evolucao = useMemo(() => {
    const map = new Map<string, number>();
    filtrados.forEach((row) => {
      const key = monthKey(row.updatedAt);
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mes, total]) => ({ mes, total }));
  }, [filtrados]);

  const pendentesVsConcluidos = [
    { nome: "Pendentes", total: kpis.refazerPendentes },
    { nome: "Corrigidos", total: kpis.corrigidos },
  ];

  const porServico = useMemo(() => {
    const map = new Map<string, number>();
    filtrados.forEach((row) => {
      const key = row.serviceType || "Não informado";
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([nome, total]) => ({ nome: nome.slice(0, 22), total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [filtrados]);

  const porCelula = CELL_KEYS.map((key) => {
    const daCelula = filtrados.filter((row) => row.cell === key);
    const devolucoes = daCelula.reduce((total, row) => total + row.returnedCount, 0);
    const pct = kpisBase(filtrados.length, daCelula.length);

    const servicos = new Map<string, number>();
    daCelula.forEach((row) => {
      const nome = row.serviceType || "Não informado";
      servicos.set(nome, (servicos.get(nome) ?? 0) + 1);
    });
    const topServicos = Array.from(servicos.entries())
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    const frase =
      daCelula.length === 0
        ? `Sem registros nesta célula no período.`
        : `${daCelula.length} FV/OS (${pct}% do total)${
            devolucoes > 0 ? ` e ${devolucoes} devolução(ões) da AlphaGeos` : ""
          }. Serviço predominante: ${topServicos[0]?.nome ?? "não informado"}.`;

    return {
      key,
      nome: CELLS[key].label,
      short: CELLS[key].short,
      total: daCelula.length,
      devolucoes,
      pct,
      topServicos,
      frase,
    };
  });

  // Devolutivas = Executados + Defesa Técnica + E.F (as células seguem separadas).
  const devolutivas = porCelula
    .filter((item) => item.key === "sae" || item.key === "respondidos" || item.key === "rpa")
    .reduce((soma, item) => soma + item.total, 0);

  const motivos = useMemo(() => {
    const mapa = new Map<string, number>();
    filtrados
      .filter((row) => row.cell === "nao_avaliado")
      .forEach((row) => {
        const motivo = (row.motive || "Não informado").trim();
        mapa.set(motivo, (mapa.get(motivo) ?? 0) + 1);
      });
    return Array.from(mapa.entries())
      .map(([motivo, total]) => ({ motivo, total }))
      .sort((a, b) => b.total - a.total);
  }, [filtrados]);

  const unicas = new Set(filtrados.map((row) => `${row.fac}|${row.os}`)).size;
  const temDados = filtrados.length > 0;

  const conclusao = useMemo(() => {
    if (kpis.recebidas === 0) {
      return "Não há dados suficientes no período para conclusão gerencial.";
    }
    const fiscalizacao = porCelula.find((item) => item.key === "fiscalizacao")?.total ?? 0;
    const refazer = porCelula.find((item) => item.key === "refazer")?.total ?? 0;
    const naoAvaliados = porCelula.find((item) => item.key === "nao_avaliado")?.total ?? 0;
    const motivoTop = motivos[0];

    return `Foram tratadas ${unicas} FV/OS no período. As células Em fiscalização (${fiscalizacao}) e Refazer (${refazer}) concentram as ações em andamento.${
      naoAvaliados > 0
        ? ` Há ${naoAvaliados} serviço(s) não avaliado(s)${motivoTop ? `, sendo o motivo mais frequente "${motivoTop.motivo}" (${motivoTop.total})` : ""}.`
        : ""
    } Restam ${kpis.refazerPendentes} pendência(s) de correção e ${kpis.devolucoes} devolução(ões) da AlphaGeos a tratar. Recomenda-se acompanhamento semanal até a zeragem das pendências.`;
  }, [kpis, porCelula, motivos, unicas]);

  const hoje = formatDateBR(new Date());
  const periodoLabel = filters.from && filters.to
    ? `${formatDateBR(filters.from)} a ${formatDateBR(filters.to)}`
    : filters.from
      ? `a partir de ${formatDateBR(filters.from)}`
      : filters.to
        ? `até ${formatDateBR(filters.to)}`
        : `até ${hoje}`;

  const medicaoLabel = medicaoInicio ? formatDateBR(medicaoInicio) : "não informada";

  const cicloAtivoRegistro = ciclos.find((item) => item.id === ciclo) ?? null;
  const cicloLabel = cicloAtivoRegistro?.name ?? (ciclo ? "Ciclo não identificado" : "Todos os ciclos");
  const cicloPeriodo =
    cicloAtivoRegistro && (cicloAtivoRegistro.startDate || cicloAtivoRegistro.endDate)
      ? `${cicloAtivoRegistro.startDate ? formatDateBR(cicloAtivoRegistro.startDate) : "?"} a ${
          cicloAtivoRegistro.endDate ? formatDateBR(cicloAtivoRegistro.endDate) : "?"
        }`
      : "";

  const exportarCsv = () => {
    downloadCsv(
      `qualy-auditor-bi-${new Date().toISOString().slice(0, 10)}.csv`,
      ["FV", "OS", "Endereço", "Município", "Localidade", "Serviço", "Célula", "Situação", "Resultado", "Devoluções"],
      filtrados.map((row) => [
        row.fac,
        row.os,
        row.address,
        row.municipality,
        row.locality,
        row.serviceType,
        CELLS[row.cell]?.label ?? row.cell,
        ANALYSIS_STATUS[row.status],
        row.outcome,
        String(row.returnedCount),
      ]),
    );
  };

  const gerarExcel = async (selectedCells: CellKey[] | null) => {
    const reportCases = selectedCells
      ? filtrados.filter((row) => selectedCells.includes(row.cell))
      : cases;

    if (reportCases.length === 0) {
      toast.warning("Nenhuma FV/OS no recorte selecionado", {
        description: "Ajuste os filtros ou marque outra célula para gerar a planilha.",
      });
      return;
    }

    setBusy(true);
    try {
      const reportIds = new Set(reportCases.map((row) => row.id));
      const reportRedo = redo.filter((row) => reportIds.has(row.caseId));
      const reportReports = reports.filter((row) => reportIds.has(row.caseId));
      const snapshot = buildBiReportSnapshot(reportCases, reportRedo, reportReports, selectedCells);

      const emissao = new Date();
      const stamp = `${String(emissao.getDate()).padStart(2, "0")}-${String(
        emissao.getMonth() + 1,
      ).padStart(2, "0")}-${emissao.getFullYear()}`;

      // O endereço complementar é opcional: sem nuvem o Excel sai com os dados da tela.
      let documentos: Awaited<ReturnType<typeof fetchDocumentAddressSources>> = [];
      try {
        documentos = await fetchDocumentAddressSources();
      } catch {
        documentos = [];
      }

      const enderecos = buildAddressIndex({
        cases: reportCases,
        documents: documentos,
        reports: reportReports,
      });

      const blob = await buildAuditorWorkbook({
        enderecos,
        leitura: snapshot.resumo,
        periodo: selectedCells ? periodoLabel : "Ciclo completo",
        medicao: medicaoLabel,
        emitidoEm: emissao.toLocaleString("pt-BR"),
        kpis: snapshot.kpis,
        cells: snapshot.cells.map((cell) => ({
          key: cell.key as CellKey,
          label: cell.label,
          total: cell.total,
          devolucoes: cell.devolucoes,
          pct: cell.pct,
        })),
        cases: reportCases,
        redo: reportRedo,
        reports: reportReports,
        comparativo,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `TRATATIVA_POS60_${stamp}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success("Excel gerado", {
        description: selectedCells
          ? "Planilha gerada com o recorte escolhido — sem uso de nuvem."
          : "Planilha completa do ciclo — sem uso de nuvem.",
      });
    } catch (problem) {
      toast.error("Falha ao gerar o Excel", {
        description: problem instanceof Error ? problem.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const gerarPdf = async (selectedCells: CellKey[] | null) => {
    const reportCases = selectedCells
      ? filtrados.filter((row) => selectedCells.includes(row.cell))
      : cases;

    if (reportCases.length === 0) {
      toast.warning("Nenhuma FV/OS no recorte selecionado", {
        description: "Ajuste os filtros ou marque outra célula para gerar o relatório.",
      });
      return;
    }

    setBusy(true);
    try {
      const reportIds = new Set(reportCases.map((row) => row.id));
      const reportRedo = redo.filter((row) => reportIds.has(row.caseId));
      const reportReports = reports.filter((row) => reportIds.has(row.caseId));
      const snapshot = buildBiReportSnapshot(reportCases, reportRedo, reportReports, selectedCells);

      const doc = buildBiPdf({
        periodo: selectedCells ? periodoLabel : "Ciclo completo",
        ciclo: cicloLabel,
        cicloPeriodo,
        totalUnicas: snapshot.unicas,
        cells: snapshot.cells,
        motivos: snapshot.motivos,
        resumo: snapshot.resumo,
        conclusao: snapshot.conclusao,
        medicaoInicio: medicaoLabel,
        emitidoEm: new Date().toLocaleString("pt-BR"),
      });

      const blob = doc.output("blob");
      const emissao = new Date();
      const stamp = `${String(emissao.getDate()).padStart(2, "0")}-${String(
        emissao.getMonth() + 1,
      ).padStart(2, "0")}-${emissao.getFullYear()}`;
      const nome = `TRATATIVA_POS60_${stamp}.pdf`;

      // Prévia sempre disponível: se o download for bloqueado (iframe/antivírus),
      // o PDF continua acessível pelo painel abaixo.
      setPdfPronto((anterior) => {
        if (anterior) {
          URL.revokeObjectURL(anterior.url);
        }
        return { url: URL.createObjectURL(blob), nome };
      });

      const resultado = await savePdfBlob(blob, nome);

      if (resultado === "cancelled") {
        toast.info("Download cancelado", { description: "O PDF segue disponível na prévia." });
      } else {
        toast.success("Relatório gerado", {
          description: `${nome} — use a prévia se o download não abrir.`,
        });
      }
    } catch (problem) {
      toast.error("Falha ao gerar o PDF", {
        description: problem instanceof Error ? problem.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const abrirDialogoExportacao = (target: "pdf" | "excel") => {
    setExportTarget(target);
    setReportMode("filtros");
    setReportCells(new Set(REPORT_CELL_KEYS));
    setReportOpen(true);
  };

  const alternarCelulaRelatorio = (key: CellKey, marcada: boolean) => {
    setReportCells((anterior) => {
      const proximo = new Set(anterior);
      if (marcada) {
        proximo.add(key);
      } else {
        proximo.delete(key);
      }
      return proximo;
    });
  };

  const gerarArquivoEscolhido = async () => {
    if (reportMode === "filtros" && reportCells.size === 0) {
      toast.warning("Selecione ao menos uma célula para o arquivo.");
      return;
    }
    const selecionadas = reportMode === "filtros" ? Array.from(reportCells) : null;
    setReportOpen(false);
    if (exportTarget === "excel") {
      await gerarExcel(selecionadas);
    } else {
      await gerarPdf(selecionadas);
    }
  };

  const locais = Array.from(new Set(cases.map((row) => row.locality).filter(Boolean)));
  const servicos = Array.from(new Set(cases.map((row) => row.serviceType).filter(Boolean)));

  const filtrosPainel = [
    filters.from || filters.to ? `Período: ${periodoLabel}` : "",
    filters.locality ? `Localidade: ${filters.locality}` : "",
    filters.service ? `Serviço: ${filters.service}` : "",
    filters.status ? `Situação: ${ANALYSIS_STATUS[filters.status as AnalysisStatus]}` : "",
  ].filter(Boolean);

  const reportPreviewCount =
    reportMode === "completo"
      ? cases.length
      : filtrados.filter((row) => reportCells.has(row.cell)).length;

  return (
    <AuditorShell>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Painel gerencial</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="glass" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Atualizar
          </Button>
          <Button type="button" variant="glass" size="sm" onClick={exportarCsv} disabled={busy || filtrados.length === 0}>
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="glass"
            size="sm"
            onClick={() => abrirDialogoExportacao("excel")}
            disabled={busy || loading || cases.length === 0}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button
            type="button"
            variant="glow"
            size="sm"
            onClick={() => abrirDialogoExportacao("pdf")}
            disabled={busy || loading || cases.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Relatório PDF
          </Button>
        </div>
      </div>

      <Card className="p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            De
            <Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} className="mt-0.5 h-8 text-xs" />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Até
            <Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} className="mt-0.5 h-8 text-xs" />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Localidade
            <select value={filters.locality} onChange={(event) => setFilters({ ...filters, locality: event.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-input bg-background/70 px-2 text-xs">
              <option value="">todas</option>
              {locais.map((local) => (
                <option key={local} value={local}>{local}</option>
              ))}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Serviço
            <select value={filters.service} onChange={(event) => setFilters({ ...filters, service: event.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-input bg-background/70 px-2 text-xs">
              <option value="">todos</option>
              {servicos.map((servico) => (
                <option key={servico} value={servico}>{servico}</option>
              ))}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Medição iniciada em
            <Input
              type="date"
              value={medicaoInicio}
              onChange={(event) => setMedicaoInicio(event.target.value)}
              className="mt-0.5 h-8 text-xs"
            />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Situação
            <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-input bg-background/70 px-2 text-xs">
              <option value="">todas</option>
              {ANALYSIS_ORDER.map((status) => (
                <option key={status} value={status}>{ANALYSIS_STATUS[status]}</option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      {pdfPronto && (
        <Card className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">PDF pronto</h3>
              <p className="text-[11px] text-muted-foreground">
                {pdfPronto.nome} — se o download não iniciar, use os botões ou salve pelo visualizador abaixo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="glow" size="sm">
                <a href={pdfPronto.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  Abrir PDF
                </a>
              </Button>
              <Button asChild variant="glass" size="sm">
                <a href={pdfPronto.url} download={pdfPronto.nome}>
                  <Download className="h-4 w-4" />
                  Baixar
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  URL.revokeObjectURL(pdfPronto.url);
                  setPdfPronto(null);
                }}
              >
                Fechar
              </Button>
            </div>
          </div>
          <iframe
            title="Prévia do relatório PDF do Painel BI"
            src={pdfPronto.url}
            className="mt-3 h-[70vh] w-full rounded-lg border border-border"
          />
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["FV/OS recebidas", kpis.recebidas],
          ["Analisadas", kpis.analisadas],
          ["Aguardando análise", kpis.aguardando],
          ["Em fiscalização", kpis.fiscalizacao],
          ["Relatórios enviados", kpis.relatorios],
          ["Devolutivas (Executados + Defesa Técnica + E.F)", devolutivas],
          ["Devoluções", kpis.devolucoes],
          ["FV/OS únicas", unicas],
          ["Documentos", totais?.documents ?? 0],
          ["Movimentações", totais?.events ?? 0],
        ].map(([label, valor]) => (
          <div key={String(label)} className="auditor-tile rounded-xl px-3 py-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="auditor-num text-xl font-semibold text-foreground">{valor}</p>
          </div>
        ))}
      </div>

      {comparativo.length > 0 && (
        <Card className="p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">Comparativo entre ciclos</h3>
            <span className="text-[10px] text-muted-foreground">
              evolução de um período para o outro
            </span>
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-border/60 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Ciclo</th>
                  <th className="py-1.5 pr-3 font-medium">Período</th>
                  <th className="py-1.5 pr-3 text-right font-medium">FV/OS</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Devoluções</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Variação</th>
                </tr>
              </thead>
              <tbody>
                {comparativo.map((linha, indice) => {
                  const anterior = indice > 0 ? comparativo[indice - 1] : null;
                  const delta = anterior ? linha.casos - anterior.casos : 0;
                  const ativo = linha.id === ciclo;

                  return (
                    <tr
                      key={linha.id}
                      className={`border-b border-border/30 ${ativo ? "bg-primary/5 font-medium" : ""}`}
                    >
                      <td className="py-1.5 pr-3 text-foreground">
                        {linha.name}
                        {ativo && <span className="ml-1 text-[9px] text-primary">(atual)</span>}
                      </td>
                      <td className="py-1.5 pr-3 text-muted-foreground">
                        {linha.startDate ? `${formatDateBR(linha.startDate)} – ${formatDateBR(linha.endDate)}` : "—"}
                      </td>
                      <td className="py-1.5 pr-3 text-right text-foreground">{linha.casos}</td>
                      <td className="py-1.5 pr-3 text-right text-foreground">{linha.devolucoes}</td>
                      <td className="py-1.5 pr-3 text-right">
                        {!anterior ? (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        ) : delta === 0 ? (
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <Minus className="h-3 w-3" /> 0
                          </span>
                        ) : delta > 0 ? (
                          <span className="inline-flex items-center gap-1 text-success">
                            <TrendingUp className="h-3 w-3" /> +{delta}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-destructive">
                            <TrendingDown className="h-3 w-3" /> {delta}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card className="p-3">
        <h3 className="text-xs font-semibold text-foreground">Análise por célula</h3>
        <div className="mt-2 space-y-1.5">
          {porCelula.map((item) => (
            <div key={item.key} className="flex items-center gap-2">
              <span className="w-44 shrink-0 truncate text-[11px] text-foreground">{item.nome}</span>
              <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-[hsl(var(--auditor-navy-mid))]"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
              <span className="auditor-num w-10 text-right text-[11px] font-semibold text-foreground">
                {item.total}
              </span>
              <span className="w-10 text-right text-[10px] text-muted-foreground">{item.pct}%</span>
            </div>
          ))}
        </div>
      </Card>

      {!temDados ? (
        <Card className="p-6 text-center text-xs text-muted-foreground">
          Nenhuma FV/OS no período selecionado. Os indicadores aparecem quando houver registros —
          nada é preenchido com número fictício.
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card className="p-3">
            <h3 className="text-xs font-semibold text-foreground">Distribuição por célula</h3>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={porCelula}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="nome" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="total" fill="hsl(var(--auditor-navy-mid))" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-3">
            <h3 className="text-xs font-semibold text-foreground">Evolução mensal</h3>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={evolucao}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="total" stroke="hsl(var(--primary))" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-3">
            <h3 className="text-xs font-semibold text-foreground">Serviços a refazer</h3>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pendentesVsConcluidos}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="nome" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="total" fill="hsl(var(--warning))" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-3">
            <h3 className="text-xs font-semibold text-foreground">Tipos de serviço</h3>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={porServico} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="nome" type="category" width={110} tick={{ fontSize: 9 }} />
                  <Tooltip />
                  <Bar dataKey="total" fill="hsl(var(--primary))" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {exportTarget === "excel" ? "Gerar planilha BI" : "Gerar relatório BI"}
            </DialogTitle>
            <DialogDescription>
              Escolha o alcance do arquivo. O painel e os filtros atuais não serão alterados.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setReportMode("completo")}
              className={`w-full rounded-lg border p-3 text-left transition ${
                reportMode === "completo"
                  ? "border-primary bg-primary/5"
                  : "border-border/70 hover:bg-glass/30"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span
                  className={`h-3.5 w-3.5 rounded-full border ${
                    reportMode === "completo" ? "border-primary bg-primary" : "border-muted-foreground"
                  }`}
                />
                {exportTarget === "excel" ? "Planilha completa" : "Relatório completo"}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Todas as {cases.length} FV/OS do ciclo ativo, sem os filtros do painel.
              </span>
            </button>

            <button
              type="button"
              onClick={() => setReportMode("filtros")}
              className={`w-full rounded-lg border p-3 text-left transition ${
                reportMode === "filtros"
                  ? "border-primary bg-primary/5"
                  : "border-border/70 hover:bg-glass/30"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span
                  className={`h-3.5 w-3.5 rounded-full border ${
                    reportMode === "filtros" ? "border-primary bg-primary" : "border-muted-foreground"
                  }`}
                />
                Somente filtros selecionados
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {filtrados.length} FV/OS nos filtros atuais do painel. Escolha as células abaixo.
              </span>
            </button>

            {reportMode === "filtros" && (
              <div className="space-y-3 rounded-lg border border-border/70 bg-glass/20 p-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Filtros do painel
                  </p>
                  <p className="mt-1 text-xs text-foreground">
                    {filtrosPainel.length > 0
                      ? filtrosPainel.join(" • ")
                      : "Nenhum filtro de período, localidade, serviço ou situação aplicado."}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Células do arquivo
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {REPORT_CELL_KEYS.map((key) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 rounded-md border border-border/50 px-2 py-1.5 text-xs text-foreground"
                      >
                        <Checkbox
                          checked={reportCells.has(key)}
                          onCheckedChange={(value) => alternarCelulaRelatorio(key, value === true)}
                        />
                        <span>{CELLS[key].label}</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    Não executado permanece fora das células deste arquivo, como no modelo atual.
                  </p>
                </div>

                <p className="text-xs font-medium text-foreground">
                  {reportPreviewCount} FV/OS no recorte escolhido.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setReportOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="glow"
              onClick={() => void gerarArquivoEscolhido()}
              disabled={busy || reportPreviewCount === 0}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : exportTarget === "excel" ? (
                <FileSpreadsheet className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {exportTarget === "excel" ? "Gerar Excel" : "Gerar PDF"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuditorShell>
  );
}
