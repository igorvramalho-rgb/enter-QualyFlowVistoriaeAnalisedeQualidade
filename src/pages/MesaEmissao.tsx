import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileOutput,
  FileText,
  FolderOpen,
  Loader2,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ANALYSIS_STATUS,
  CELLS,
  daysSince,
  fetchCases,
  fetchReportsQueue,
  type AuditorReport,
  type CaseRow,
} from "@/lib/auditor";
import { fetchReports } from "@/lib/cloud";
import {
  analisarProntidao,
  buscarNaMesa,
  indexarDraftsPorCaso,
  type ProntidaoRelatorio,
} from "@/lib/emission-desk";
import { formatDateTimeBR } from "@/lib/fields";
import { draftLabel, type ReportDraft } from "@/lib/report-document";
import { getTemplate } from "@/lib/report-templates";
import { cn } from "@/lib/utils";

const CURRENT_DRAFT_KEY = "qualyflow:current-draft:v1";
const LIMITE_FILA = 12;

function tituloCaso(caso: CaseRow): string {
  const partes: string[] = [];
  if (caso.os) partes.push(`OS ${caso.os}`);
  if (caso.fac) partes.push(`FAC ${caso.fac}`);
  return partes.length > 0 ? partes.join(" · ") : caso.fileName || "FV/OS sem número";
}

function atualizadoTexto(iso: string): string {
  const dias = daysSince(iso);
  if (dias === null) return "sem data de atualização";
  if (dias === 0) return "atualizado hoje";
  if (dias === 1) return "atualizado há 1 dia";
  return `atualizado há ${dias} dias`;
}

function BarraProntidao({ pct }: { pct: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/50">
      <div
        className={cn(
          "h-full rounded-full transition-all",
          pct >= 100 ? "bg-success" : pct >= 60 ? "bg-primary" : "bg-warning",
        )}
        style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

function CartaoRascunho({
  prontidao,
  caso,
  onAbrir,
}: {
  prontidao: ProntidaoRelatorio;
  caso?: CaseRow;
  onAbrir: (draftId: string) => void;
}) {
  const { draft } = prontidao;
  const template = getTemplate(draft.templateId);
  const faltas = [...prontidao.camposFaltando, ...prontidao.fotosFaltando];
  const completo = prontidao.pct >= 100;

  return (
    <article className="rounded-xl border border-glass-border/40 bg-glass/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {draftLabel(draft.templateId, draft.values) || draft.name}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {template.shortTitle} · {prontidao.fotosPreenchidas}/{prontidao.fotosPrevistas} foto(s)
            {completo ? " · pronto para emissão" : ""}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
            completo
              ? "border-success/50 bg-success/10 text-success"
              : "border-warning/50 bg-warning/10 text-foreground",
          )}
        >
          {prontidao.pct}%
        </span>
      </div>

      <div className="mt-2">
        <BarraProntidao pct={prontidao.pct} />
      </div>

      {!completo && faltas.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {faltas.slice(0, 4).map((falta, indice) => (
            <span
              key={`${falta}-${indice}`}
              className="max-w-full truncate rounded-md border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] text-foreground"
              title={falta}
            >
              {falta}
            </span>
          ))}
          {faltas.length > 4 && (
            <span className="rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
              +{faltas.length - 4}
            </span>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground">
          {formatDateTimeBR(draft.updatedAt)}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {caso && (
            <Link
              to={`/auditor/caso/${caso.id}`}
              className="inline-flex items-center gap-1 rounded-md border border-border/60 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
            >
              <FileText className="h-3 w-3" />
              Ver FV/OS
            </Link>
          )}
          <Button type="button" variant="glass" size="sm" onClick={() => onAbrir(draft.id)}>
            <FolderOpen className="h-3.5 w-3.5" />
            Abrir no Emissor
          </Button>
        </div>
      </div>
    </article>
  );
}

interface FilaItem {
  tipo: "sem_relatorio" | "rascunho_resposta";
  caso: CaseRow | null;
  report?: AuditorReport;
}

/** Mesa de Emissão — fila, busca operacional e prontidão dos relatórios. */
export default function MesaEmissao() {
  const navigate = useNavigate();

  const [casos, setCasos] = useState<CaseRow[]>([]);
  const [rascunhos, setRascunhos] = useState<ReportDraft[]>([]);
  const [relatorios, setRelatorios] = useState<AuditorReport[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [termo, setTermo] = useState("");
  const [mostrarTodos, setMostrarTodos] = useState(false);

  const carregar = useCallback(async (forcar = false) => {
    setCarregando(true);
    setErro(null);
    try {
      const [listaCasos, listaRascunhos, listaRelatorios] = await Promise.all([
        fetchCases({ force: forcar }),
        fetchReports(),
        fetchReportsQueue(),
      ]);
      setCasos(listaCasos);
      setRascunhos(listaRascunhos);
      setRelatorios(listaRelatorios);
    } catch (problema) {
      setErro(
        problema instanceof Error
          ? problema.message
          : "Não foi possível carregar a mesa de emissão.",
      );
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const abrirNoEmissor = useCallback(
    (draftId: string) => {
      try {
        window.localStorage.setItem(CURRENT_DRAFT_KEY, draftId);
      } catch {
        /* armazenamento indisponível: o Emissor abre o último rascunho */
      }
      navigate("/emissor");
    },
    [navigate],
  );

  const casoPorId = useMemo(() => new Map(casos.map((caso) => [caso.id, caso])), [casos]);

  const relatorioPorCaso = useMemo(
    () => new Map(relatorios.map((report) => [report.caseId, report])),
    [relatorios],
  );

  const prontidoes = useMemo(() => rascunhos.map(analisarProntidao), [rascunhos]);

  const draftsPorCaso = useMemo(
    () => indexarDraftsPorCaso(rascunhos, casos),
    [rascunhos, casos],
  );

  const casoDoDraft = useMemo(() => {
    const mapa = new Map<string, CaseRow>();
    for (const [casoId, drafts] of draftsPorCaso.entries()) {
      const caso = casoPorId.get(casoId);
      if (!caso) continue;
      for (const draft of drafts) {
        if (!mapa.has(draft.id)) {
          mapa.set(draft.id, caso);
        }
      }
    }
    return mapa;
  }, [draftsPorCaso, casoPorId]);

  const semRelatorio = useMemo(
    () =>
      casos.filter((caso) => {
        const jaResolvido = caso.cell === "respondidos" || caso.cell === "rpa";
        const precisaResposta =
          caso.status === "aguardando_relatorio" ||
          (caso.outcome === "nao_conforme" && !jaResolvido);
        return precisaResposta && !relatorioPorCaso.has(caso.id);
      }),
    [casos, relatorioPorCaso],
  );

  const rascunhosResposta = useMemo(
    () =>
      relatorios
        .filter((report) => report.status !== "enviado")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [relatorios],
  );

  const fila = useMemo(() => {
    const itens: FilaItem[] = [];
    for (const caso of semRelatorio) {
      itens.push({ tipo: "sem_relatorio", caso });
    }
    for (const report of rascunhosResposta) {
      itens.push({
        tipo: "rascunho_resposta",
        caso: casoPorId.get(report.caseId) ?? null,
        report,
      });
    }
    return itens;
  }, [semRelatorio, rascunhosResposta, casoPorId]);

  const busca = useMemo(
    () => buscarNaMesa(termo, casos, rascunhos),
    [termo, casos, rascunhos],
  );

  const incompletos = prontidoes.filter((item) => item.pct < 100).length;
  const buscaAtiva = termo.trim().length >= 2;
  const semResultados = busca.casos.length === 0 && busca.rascunhos.length === 0;
  const filaVisivel = mostrarTodos ? fila : fila.slice(0, LIMITE_FILA);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={FileOutput}
        title="Mesa de Emissão"
        description="Rotina de emissão em um só lugar: encontre FV/OS e rascunhos pela busca, veja o que falta emitir e confira a prontidão de cada relatório antes de imprimir."
        chips={[
          { icon: Search, label: "Busca operacional" },
          { icon: Printer, label: "Fila de emissão" },
        ]}
        actions={
          <>
            <Button
              type="button"
              variant="glass"
              size="sm"
              onClick={() => void carregar(true)}
              disabled={carregando}
            >
              {carregando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Atualizar
            </Button>
            <Button type="button" variant="glow" size="sm" onClick={() => navigate("/emissor")}>
              <Printer className="h-3.5 w-3.5" />
              Abrir Emissor
            </Button>
          </>
        }
      />

      {erro && (
        <Card className="border-destructive/40 p-3 text-xs text-destructive">
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {erro}
          </span>
        </Card>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Não conformes sem relatório
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground">{semRelatorio.length}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">FV/OS aguardando resposta</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Respostas em rascunho
          </p>
          <p className="mt-1 text-xl font-semibold text-warning">{rascunhosResposta.length}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">no Qualy Auditor</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Rascunhos no Emissor
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground">{rascunhos.length}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">salvos na nuvem</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Rascunhos incompletos
          </p>
          <p
            className={cn(
              "mt-1 text-xl font-semibold",
              incompletos > 0 ? "text-destructive" : "text-success",
            )}
          >
            {incompletos}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">campos ou fotos faltando</p>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Busca operacional</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Digite FAC, OS, protocolo, endereço ou nome do arquivo para localizar a FV/OS no
              Auditor e o rascunho correspondente no Emissor.
            </p>
          </div>
          {buscaAtiva && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setTermo("")}>
              Limpar busca
            </Button>
          )}
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={termo}
            onChange={(event) => setTermo(event.target.value)}
            placeholder="Ex.: 2641328919, 69730, RUA SERVILHA…"
            className="h-10 pl-9 text-sm"
          />
        </div>

        {buscaAtiva && (
          <div className="mt-3 space-y-2">
            {semResultados ? (
              <p className="rounded-lg border border-border/50 bg-background/40 px-3 py-3 text-xs text-muted-foreground">
                Nenhuma FV/OS ou rascunho encontrado para “{termo.trim()}”.
              </p>
            ) : (
              <>
                {busca.casos.map((caso) => {
                  const draftsVinculados = draftsPorCaso.get(caso.id) ?? [];
                  return (
                    <div
                      key={caso.id}
                      className="rounded-lg border border-border/50 bg-background/40 px-3 py-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            {tituloCaso(caso)}
                          </p>
                          <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                            {caso.address || "Endereço não informado"}
                            {caso.municipality ? ` · ${caso.municipality}` : ""}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <span className="rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {CELLS[caso.cell]?.label ?? caso.cell}
                            </span>
                            <span className="rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {ANALYSIS_STATUS[caso.status] ?? caso.status}
                            </span>
                            {draftsVinculados.length > 0 && (
                              <span className="rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] text-foreground">
                                {draftsVinculados.length} rascunho(s) no Emissor
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {draftsVinculados[0] && (
                            <Button
                              type="button"
                              variant="glass"
                              size="sm"
                              onClick={() => abrirNoEmissor(draftsVinculados[0].id)}
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Abrir rascunho
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="glass"
                            size="sm"
                            onClick={() => navigate(`/auditor/caso/${caso.id}`)}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Tratativa
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {busca.rascunhos.map((draft) => {
                  const prontidao = analisarProntidao(draft);
                  return (
                    <div
                      key={draft.id}
                      className="rounded-lg border border-border/50 bg-background/40 px-3 py-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {draftLabel(draft.templateId, draft.values) || draft.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {getTemplate(draft.templateId).shortTitle} ·{" "}
                            {prontidao.fotosPreenchidas}/{prontidao.fotosPrevistas} foto(s) ·{" "}
                            {prontidao.pct}% pronto
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="glass"
                          size="sm"
                          onClick={() => abrirNoEmissor(draft.id)}
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Abrir no Emissor
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Fila de emissão</h2>
              <p className="mt-0.5 max-w-xl text-[11px] text-muted-foreground">
                FV/OS não conformes sem relatório de resposta e relatórios de resposta ainda em
                rascunho, como estão registrados hoje no Qualy Auditor.
              </p>
            </div>
            <span className="rounded-full bg-muted/50 px-2 py-0.5 text-[10px] text-muted-foreground">
              {fila.length} item(ns)
            </span>
          </div>

          {carregando ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando fila…
            </p>
          ) : fila.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              Nada pendente na fila de emissão.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {filaVisivel.map((item) => {
                const caso = item.caso;
                if (item.tipo === "sem_relatorio") {
                  if (!caso) return null;
                  const draftsVinculados = draftsPorCaso.get(caso.id) ?? [];
                  return (
                    <article
                      key={`sem-${caso.id}`}
                      className="rounded-lg border border-border/50 bg-background/40 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            {tituloCaso(caso)}
                          </p>
                          <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                            {caso.address || "Endereço não informado"}
                            {caso.municipality ? ` · ${caso.municipality}` : ""}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="rounded-md border border-warning/50 bg-warning/10 px-1.5 py-0.5 text-[10px] text-foreground">
                              Sem relatório de resposta
                            </span>
                            <span className="rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {CELLS[caso.cell]?.label ?? caso.cell}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {atualizadoTexto(caso.updatedAt)}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {draftsVinculados[0] && (
                            <Button
                              type="button"
                              variant="glass"
                              size="sm"
                              onClick={() => abrirNoEmissor(draftsVinculados[0].id)}
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Rascunho Pós 60
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="glass"
                            size="sm"
                            onClick={() => navigate(`/auditor/relatorio/${caso.id}`)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Relatório de resposta
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                }

                const report = item.report;
                if (!report) return null;
                return (
                  <article
                    key={`resp-${report.id}`}
                    className="rounded-lg border border-border/50 bg-background/40 p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">
                          {caso ? tituloCaso(caso) : "FV/OS não localizada no ciclo atual"}
                        </p>
                        {caso && (
                          <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                            {caso.address || "Endereço não informado"}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] text-foreground">
                            Relatório de resposta em rascunho
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {atualizadoTexto(report.updatedAt)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {caso && (
                          <Button
                            type="button"
                            variant="glass"
                            size="sm"
                            onClick={() => navigate(`/auditor/relatorio/${caso.id}`)}
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                            Continuar relatório
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}

              {fila.length > LIMITE_FILA && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setMostrarTodos((valor) => !valor)}
                >
                  {mostrarTodos
                    ? "Mostrar menos"
                    : `Mostrar todos (${fila.length})`}
                </Button>
              )}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Prontidão dos rascunhos do Emissor
              </h2>
              <p className="mt-0.5 max-w-xl text-[11px] text-muted-foreground">
                Campos de identificação e fotos previstas em cada modelo, conferidos nos rascunhos
                salvos na nuvem. O percentual é só um apoio de conferência — não bloqueia a emissão.
              </p>
            </div>
            <span className="rounded-full bg-muted/50 px-2 py-0.5 text-[10px] text-muted-foreground">
              {prontidoes.length} rascunho(s)
            </span>
          </div>

          {carregando ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando rascunhos…
            </p>
          ) : prontidoes.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-border/60 px-3 py-4 text-xs text-muted-foreground">
              Nenhum relatório salvo no Emissor ainda. Ao salvar um rascunho, ele aparece aqui com o
              que falta para a emissão.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {prontidoes.map((prontidao) => (
                <CartaoRascunho
                  key={prontidao.draft.id}
                  prontidao={prontidao}
                  caso={casoDoDraft.get(prontidao.draft.id)}
                  onAbrir={abrirNoEmissor}
                />
              ))}
            </div>
          )}
        </Card>
      </div>

      {!carregando && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold text-foreground">Atalhos da rotina</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="glass" size="sm" onClick={() => navigate("/emissor")}>
              <Printer className="h-3.5 w-3.5" />
              Novo relatório no Emissor
            </Button>
            <Button type="button" variant="glass" size="sm" onClick={() => navigate("/auditor")}>
              <FileText className="h-3.5 w-3.5" />
              Qualy Auditor
            </Button>
            <Button type="button" variant="glass" size="sm" onClick={() => navigate("/auditor/bi")}>
              <ArrowRight className="h-3.5 w-3.5" />
              Painel BI
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
