import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ListTodo,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Repeat,
  Target,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import { useActiveCycle, useCycles } from "@/lib/cycles";
import {
  ACTION_PRIORITY,
  ACTION_PRIORITY_ORDER,
  ACTION_STATUS,
  ACTION_STATUS_ORDER,
  createActionPlan,
  deleteActionPlan,
  fetchActionPlans,
  fetchRecurrence,
  updateActionPlan,
  type ActionPlan,
  type ActionPriority,
  type ActionStatus,
  type RecurrenceData,
} from "@/lib/qa-actions";
import { cn } from "@/lib/utils";

interface FormState {
  cycle_id: string;
  title: string;
  item_code: string;
  item_description: string;
  problem: string;
  root_cause: string;
  what: string;
  why: string;
  place: string;
  who: string;
  how: string;
  cost: string;
  priority: ActionPriority;
  status: ActionStatus;
  start_date: string;
  due_date: string;
  evidence: string;
}

function hojeISO(): string {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function vazio(ciclo?: string | null): FormState {
  return {
    cycle_id: ciclo ?? "",
    title: "",
    item_code: "",
    item_description: "",
    problem: "",
    root_cause: "",
    what: "",
    why: "",
    place: "",
    who: "",
    how: "",
    cost: "",
    priority: "media",
    status: "aberta",
    start_date: hojeISO(),
    due_date: "",
    evidence: "",
  };
}

function daAcao(acao: ActionPlan): FormState {
  return {
    cycle_id: acao.cycle_id ?? "",
    title: acao.title ?? "",
    item_code: acao.item_code ?? "",
    item_description: acao.item_description ?? "",
    problem: acao.problem ?? "",
    root_cause: acao.root_cause ?? "",
    what: acao.what ?? "",
    why: acao.why ?? "",
    place: acao.place ?? "",
    who: acao.who ?? "",
    how: acao.how ?? "",
    cost: acao.cost ?? "",
    priority: acao.priority,
    status: acao.status,
    start_date: acao.start_date ?? "",
    due_date: acao.due_date ?? "",
    evidence: acao.evidence ?? "",
  };
}

function opcional(valor: string): string | null {
  const texto = valor.trim();
  return texto ? texto : null;
}

function dataBR(valor: string | null): string {
  if (!valor) return "";
  const data = new Date(`${valor}T00:00:00`);
  if (Number.isNaN(data.getTime())) return valor;
  return data.toLocaleDateString("pt-BR");
}

function vencida(acao: ActionPlan): boolean {
  if (!acao.due_date) return false;
  if (acao.status === "concluida" || acao.status === "cancelada") return false;
  return acao.due_date < hojeISO();
}

const PRIORITY_TONE: Record<ActionPriority, string> = {
  baixa: "border-border/60 bg-muted/40 text-muted-foreground",
  media: "border-primary/40 bg-primary/10 text-foreground",
  alta: "border-warning/50 bg-warning/15 text-foreground",
  critica: "border-destructive/60 bg-destructive/15 text-foreground",
};

const STATUS_TONE: Record<ActionStatus, string> = {
  aberta: "text-primary",
  em_andamento: "text-warning",
  concluida: "text-success",
  cancelada: "text-muted-foreground",
};

const inputClass =
  "h-9 w-full rounded-md border border-input bg-background/70 px-2 text-xs text-foreground";
const areaClass =
  "min-h-[68px] w-full rounded-md border border-input bg-background/70 px-2 py-1.5 text-xs text-foreground";

/** Qualy Action — radar de reincidência e planos de ação (5W2H). */
export default function QualyAction() {
  const { profile } = useAuth();
  const ciclos = useCycles();
  const cicloAtivo = useActiveCycle();
  const isGestor = profile?.role === "gestor" && profile?.status === "ativo";

  const [tab, setTab] = useState<"acoes" | "radar">("acoes");
  const [acoes, setAcoes] = useState<ActionPlan[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [radar, setRadar] = useState<RecurrenceData | null>(null);
  const [radarErro, setRadarErro] = useState<string | null>(null);
  const [carregandoRadar, setCarregandoRadar] = useState(false);
  const [busca, setBusca] = useState("");
  const [radarBusca, setRadarBusca] = useState("");
  const [dialogo, setDialogo] = useState(false);
  const [editando, setEditando] = useState<ActionPlan | null>(null);
  const [form, setForm] = useState<FormState>(() => vazio());
  const [salvando, setSalvando] = useState(false);
  const [mudando, setMudando] = useState<string | null>(null);

  const nomeDoCiclo = useMemo(
    () => new Map(ciclos.map((ciclo) => [ciclo.id, ciclo.name])),
    [ciclos],
  );

  const carregarAcoes = useCallback(async () => {
    setCarregando(true);
    try {
      setAcoes(await fetchActionPlans());
    } catch (problema) {
      toast.error("Não foi possível carregar as ações", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setCarregando(false);
    }
  }, []);

  const carregarRadar = useCallback(async () => {
    setCarregandoRadar(true);
    setRadarErro(null);
    try {
      setRadar(await fetchRecurrence());
    } catch (problema) {
      setRadarErro(
        problema instanceof Error ? problema.message : "Não foi possível calcular o radar.",
      );
    } finally {
      setCarregandoRadar(false);
    }
  }, []);

  useEffect(() => {
    void carregarAcoes();
  }, [carregarAcoes]);

  useEffect(() => {
    if (tab === "radar" && !radar && !carregandoRadar) {
      void carregarRadar();
    }
  }, [tab, radar, carregandoRadar, carregarRadar]);

  const abrirNova = (prefill?: { code?: string; description?: string }) => {
    setEditando(null);
    const base = vazio(cicloAtivo);
    if (prefill) {
      base.item_code = prefill.code ?? "";
      base.item_description = prefill.description ?? "";
      base.title = prefill.code ? `Ação corretiva — item ${prefill.code}` : "";
    }
    setForm(base);
    setDialogo(true);
  };

  const abrirEdicao = (acao: ActionPlan) => {
    setEditando(acao);
    setForm(daAcao(acao));
    setDialogo(true);
  };

  const salvar = async () => {
    const titulo = form.title.trim();
    if (!titulo) {
      toast.error("Informe o título da ação.");
      return;
    }
    setSalvando(true);
    try {
      const payload = {
        cycle_id: opcional(form.cycle_id),
        case_id: editando?.case_id ?? null,
        item_code: opcional(form.item_code),
        item_description: opcional(form.item_description),
        title: titulo,
        problem: opcional(form.problem),
        root_cause: opcional(form.root_cause),
        what: opcional(form.what),
        why: opcional(form.why),
        place: opcional(form.place),
        who: opcional(form.who),
        how: opcional(form.how),
        cost: opcional(form.cost),
        priority: form.priority,
        status: form.status,
        start_date: opcional(form.start_date),
        due_date: opcional(form.due_date),
        evidence: opcional(form.evidence),
        completed_at: form.status === "concluida" ? new Date().toISOString() : null,
      };

      if (editando) {
        const atualizada = await updateActionPlan(editando.id, payload);
        setAcoes((prev) => prev.map((item) => (item.id === atualizada.id ? atualizada : item)));
        toast.success("Ação atualizada");
      } else {
        const criada = await createActionPlan(payload);
        setAcoes((prev) => [criada, ...prev]);
        toast.success("Ação criada");
      }
      setDialogo(false);
    } catch (problema) {
      toast.error("Não foi possível salvar a ação", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setSalvando(false);
    }
  };

  const mudarStatus = async (acao: ActionPlan, status: ActionStatus) => {
    setMudando(acao.id);
    try {
      const atualizada = await updateActionPlan(acao.id, {
        status,
        completed_at: status === "concluida" ? new Date().toISOString() : null,
      });
      setAcoes((prev) => prev.map((item) => (item.id === atualizada.id ? atualizada : item)));
    } catch (problema) {
      toast.error("Não foi possível mudar a situação", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setMudando(null);
    }
  };

  const excluir = async (acao: ActionPlan) => {
    if (
      !window.confirm(
        `Excluir a ação "${acao.title}"? Ela fica guardada na Lixeira do Qualy Auditor e pode ser restaurada pelo gestor.`,
      )
    ) {
      return;
    }
    setMudando(acao.id);
    try {
      await deleteActionPlan(acao.id);
      setAcoes((prev) => prev.filter((item) => item.id !== acao.id));
      toast.success("Ação excluída", { description: "Guardada na Lixeira do Qualy Auditor." });
    } catch (problema) {
      toast.error("Não foi possível excluir", {
        description: problema instanceof Error ? problema.message : undefined,
      });
    } finally {
      setMudando(null);
    }
  };

  const estatisticas = useMemo(() => {
    const abertas = acoes.filter((a) => a.status === "aberta").length;
    const andamento = acoes.filter((a) => a.status === "em_andamento").length;
    const concluidas = acoes.filter((a) => a.status === "concluida").length;
    const atrasadas = acoes.filter(vencida).length;
    return { abertas, andamento, concluidas, atrasadas, total: acoes.length };
  }, [acoes]);

  const acoesFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return acoes;
    return acoes.filter((acao) =>
      [acao.title, acao.item_code, acao.item_description, acao.who, acao.place, acao.problem]
        .filter(Boolean)
        .some((valor) => String(valor).toLowerCase().includes(termo)),
    );
  }, [acoes, busca]);

  const porStatus = useMemo(() => {
    const mapa: Record<ActionStatus, ActionPlan[]> = {
      aberta: [],
      em_andamento: [],
      concluida: [],
      cancelada: [],
    };
    for (const acao of acoesFiltradas) {
      mapa[acao.status].push(acao);
    }
    return mapa;
  }, [acoesFiltradas]);

  const radarItens = useMemo(() => {
    if (!radar) return [];
    const termo = radarBusca.trim().toLowerCase();
    const lista = termo
      ? radar.items.filter((item) =>
          `${item.code} ${item.description}`.toLowerCase().includes(termo),
        )
      : radar.items;
    return lista.slice(0, 60);
  }, [radar, radarBusca]);

  const recarregar = () => {
    void carregarAcoes();
    if (tab === "radar" || radar) {
      void carregarRadar();
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={ListTodo}
        title="Qualy Action"
        description="Radar de reincidência dos itens não conformes do Qualy Auditor e planos de ação 5W2H com responsável, prazo e acompanhamento."
        chips={[
          { icon: Radar, label: "Radar de reincidência" },
          { icon: Target, label: "Planos de ação 5W2H" },
        ]}
        actions={
          <>
            <Button
              type="button"
              variant="glass"
              size="sm"
              onClick={recarregar}
              disabled={carregando || carregandoRadar}
            >
              {carregando || carregandoRadar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Atualizar
            </Button>
            <Button type="button" variant="glow" size="sm" onClick={() => abrirNova()}>
              <Plus className="h-3.5 w-3.5" />
              Nova ação
            </Button>
          </>
        }
      />

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Ações abertas</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{estatisticas.abertas}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">aguardando início</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Em andamento</p>
          <p className="mt-1 text-xl font-semibold text-warning">{estatisticas.andamento}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">em execução</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Vencidas</p>
          <p
            className={cn(
              "mt-1 text-xl font-semibold",
              estatisticas.atrasadas > 0 ? "text-destructive" : "text-foreground",
            )}
          >
            {estatisticas.atrasadas}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">prazo ultrapassado</p>
        </div>
        <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Concluídas</p>
          <p className="mt-1 text-xl font-semibold text-success">{estatisticas.concluidas}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            de {estatisticas.total} ação(ões)
          </p>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant={tab === "acoes" ? "default" : "ghost"}
              size="sm"
              onClick={() => setTab("acoes")}
            >
              <ListTodo className="h-3.5 w-3.5" />
              Planos de ação
            </Button>
            <Button
              type="button"
              variant={tab === "radar" ? "default" : "ghost"}
              size="sm"
              onClick={() => setTab("radar")}
            >
              <Radar className="h-3.5 w-3.5" />
              Radar de reincidência
            </Button>
          </div>

          {tab === "acoes" ? (
            <Input
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Buscar ação, responsável, item…"
              className="h-9 w-full text-xs sm:w-64"
            />
          ) : (
            <Input
              value={radarBusca}
              onChange={(event) => setRadarBusca(event.target.value)}
              placeholder="Filtrar por item ou descrição…"
              className="h-9 w-full text-xs sm:w-64"
            />
          )}
        </div>
      </Card>

      {tab === "acoes" && (
        <>
          {carregando ? (
            <Card className="flex items-center gap-2 p-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando planos de ação…
            </Card>
          ) : acoes.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm font-semibold text-foreground">Nenhuma ação registrada</p>
              <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                Crie uma ação manualmente ou abra o Radar de reincidência e clique em “Criar ação”
                em um item não conforme para preencher o item automaticamente.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="glow" size="sm" onClick={() => abrirNova()}>
                  <Plus className="h-3.5 w-3.5" />
                  Nova ação
                </Button>
                <Button type="button" variant="glass" size="sm" onClick={() => setTab("radar")}>
                  <Radar className="h-3.5 w-3.5" />
                  Abrir radar
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-4">
              {ACTION_STATUS_ORDER.map((status) => (
                <section
                  key={status}
                  className="rounded-xl border border-glass-border/40 bg-glass/20 p-2"
                >
                  <header className="flex items-center justify-between px-1 py-1.5">
                    <h2 className={cn("text-xs font-semibold", STATUS_TONE[status])}>
                      {ACTION_STATUS[status]}
                    </h2>
                    <span className="rounded-full bg-muted/50 px-2 py-0.5 text-[10px] text-muted-foreground">
                      {porStatus[status].length}
                    </span>
                  </header>

                  <div className="space-y-2">
                    {porStatus[status].length === 0 && (
                      <p className="px-1 py-3 text-[11px] text-muted-foreground">
                        Nenhuma ação nesta etapa.
                      </p>
                    )}

                    {porStatus[status].map((acao) => (
                      <article
                        key={acao.id}
                        className={cn(
                          "rounded-lg border bg-background/50 p-3",
                          vencida(acao) ? "border-destructive/50" : "border-border/60",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-semibold leading-snug text-foreground">
                            {acao.title}
                          </h3>
                          <span
                            className={cn(
                              "shrink-0 rounded-full border px-2 py-0.5 text-[10px]",
                              PRIORITY_TONE[acao.priority],
                            )}
                          >
                            {ACTION_PRIORITY[acao.priority]}
                          </span>
                        </div>

                        {(acao.item_code || acao.item_description) && (
                          <p className="mt-1.5 break-words text-[10px] text-muted-foreground">
                            {acao.item_code ? `Item ${acao.item_code}` : "Item"}
                            {acao.item_description ? ` · ${acao.item_description}` : ""}
                          </p>
                        )}

                        {acao.who && (
                          <p className="mt-1 text-[11px] text-foreground">
                            <span className="text-muted-foreground">Responsável:</span> {acao.who}
                          </p>
                        )}

                        {acao.place && (
                          <p className="mt-0.5 flex items-start gap-1 text-[10px] text-muted-foreground">
                            <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                            <span className="break-words">{acao.place}</span>
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                          {acao.due_date && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5",
                                vencida(acao)
                                  ? "bg-destructive/15 text-destructive"
                                  : "bg-muted/40 text-muted-foreground",
                              )}
                            >
                              <CalendarClock className="h-3 w-3" />
                              {vencida(acao) ? "Vencida em " : "Prazo "}
                              {dataBR(acao.due_date)}
                            </span>
                          )}
                          {acao.cycle_id && nomeDoCiclo.get(acao.cycle_id) && (
                            <span className="rounded-full bg-muted/40 px-1.5 py-0.5 text-muted-foreground">
                              {nomeDoCiclo.get(acao.cycle_id)}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex items-center gap-1.5">
                          <select
                            value={acao.status}
                            onChange={(event) =>
                              void mudarStatus(acao, event.target.value as ActionStatus)
                            }
                            disabled={mudando === acao.id}
                            aria-label={`Situação da ação ${acao.title}`}
                            className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background/70 px-1.5 text-[11px] text-foreground"
                          >
                            {ACTION_STATUS_ORDER.map((valor) => (
                              <option key={valor} value={valor}>
                                {ACTION_STATUS[valor]}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => abrirEdicao(acao)}
                            aria-label={`Editar ação ${acao.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {isGestor && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              disabled={mudando === acao.id}
                              onClick={() => void excluir(acao)}
                              aria-label={`Excluir ação ${acao.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>

                        {acao.case_id && (
                          <Link
                            to={`/auditor/caso/${acao.case_id}`}
                            className="mt-2 inline-block text-[10px] font-medium text-primary hover:underline"
                          >
                            Abrir FV/OS vinculada
                          </Link>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "radar" && (
        <div className="space-y-3">
          {carregandoRadar ? (
            <Card className="flex items-center gap-2 p-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Calculando o radar a partir das FV/OS…
            </Card>
          ) : radarErro ? (
            <Card className="border-destructive/40 p-4 text-xs text-destructive">{radarErro}</Card>
          ) : radar ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Itens não conformes
                  </p>
                  <p className="mt-1 text-xl font-semibold text-foreground">
                    {radar.totalNonConforming}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    marcados como “Não Conforme”
                  </p>
                </div>
                <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    FV/OS com não conformidade
                  </p>
                  <p className="mt-1 text-xl font-semibold text-foreground">{radar.cases}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {radar.documents} documento(s)
                  </p>
                </div>
                <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Endereços afetados
                  </p>
                  <p className="mt-1 text-xl font-semibold text-foreground">{radar.addresses}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">com ao menos um item</p>
                </div>
                <div className="rounded-xl border border-glass-border/40 bg-glass/30 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Itens reincidentes
                  </p>
                  <p className="mt-1 text-xl font-semibold text-foreground">
                    {radar.items.filter((item) => item.recurrence).length}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    em mais de uma FV/OS ou endereço
                  </p>
                </div>
              </div>

              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Itens não conformes mais recorrentes
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-[11px] text-muted-foreground">
                      Contagem direta dos itens registrados como “Não Conforme” nas FV/OS. O mesmo
                      item pode aparecer em descrições diferentes conforme o PDF de origem — a
                      contagem agrupa por código + descrição exatos.
                    </p>
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {radar.items.length} grupo(s) · exibindo até 60
                  </span>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border/60 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="py-2 pr-2 font-medium">#</th>
                        <th className="py-2 pr-3 font-medium">Item</th>
                        <th className="py-2 pr-3 text-right font-medium">Ocorrências</th>
                        <th className="py-2 pr-3 text-right font-medium">FV/OS</th>
                        <th className="py-2 pr-3 text-right font-medium">Endereços</th>
                        <th className="py-2 pr-3 text-right font-medium">Ciclos</th>
                        <th className="py-2 font-medium">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {radarItens.map((item, indice) => (
                        <tr key={item.key} className="border-b border-border/30 align-top">
                          <td className="py-2 pr-2 text-muted-foreground">{indice + 1}</td>
                          <td className="max-w-[420px] py-2 pr-3">
                            <p className="font-medium text-foreground">
                              {item.code ? `Item ${item.code}` : "Sem código"}
                              {item.recurrence && (
                                <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-warning/50 bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                                  <Repeat className="h-3 w-3" />
                                  Reincidente
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                              {item.description || "Sem descrição"}
                            </p>
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold text-foreground">
                            {item.occurrences}
                          </td>
                          <td className="py-2 pr-3 text-right text-muted-foreground">
                            {item.documents}
                          </td>
                          <td className="py-2 pr-3 text-right text-muted-foreground">
                            {item.addresses}
                          </td>
                          <td className="py-2 pr-3 text-right text-muted-foreground">
                            {item.cycles}
                          </td>
                          <td className="py-2">
                            <Button
                              type="button"
                              variant="glass"
                              size="sm"
                              onClick={() =>
                                abrirNova({ code: item.code, description: item.description })
                              }
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Criar ação
                            </Button>
                          </td>
                        </tr>
                      ))}
                      {radarItens.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-4 text-center text-muted-foreground">
                            Nenhum item não conforme encontrado para o filtro.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid gap-3 lg:grid-cols-2">
                <Card className="p-4">
                  <h2 className="text-sm font-semibold text-foreground">
                    Endereços com mais itens não conformes
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Soma dos itens “Não Conforme” por endereço registrado na FV/OS.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {radar.hotspots.map((ponto, indice) => (
                      <li
                        key={`${ponto.address}-${ponto.municipality}`}
                        className="flex items-start justify-between gap-3 rounded-lg border border-border/50 bg-background/40 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground">
                            {indice + 1}. {ponto.address}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {ponto.municipality || "Município não informado"} ·{" "}
                            {ponto.documents} FV/OS
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                          {ponto.items}
                        </span>
                      </li>
                    ))}
                    {radar.hotspots.length === 0 && (
                      <li className="text-[11px] text-muted-foreground">
                        Nenhum endereço com não conformidade registrada.
                      </li>
                    )}
                  </ul>
                </Card>

                <Card className="p-4">
                  <h2 className="text-sm font-semibold text-foreground">Por município</h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Distribuição dos itens não conformes por município da FV/OS.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {Object.entries(radar.municipalities)
                      .sort((a, b) => b[1] - a[1])
                      .map(([municipio, total]) => (
                        <li
                          key={municipio}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-background/40 px-3 py-2 text-xs"
                        >
                          <span className="text-foreground">{municipio}</span>
                          <span className="rounded-full bg-muted/50 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                            {total}
                          </span>
                        </li>
                      ))}
                    {Object.keys(radar.municipalities).length === 0 && (
                      <li className="text-[11px] text-muted-foreground">
                        Nenhum município informado nas FV/OS com não conformidade.
                      </li>
                    )}
                  </ul>
                  <p className="mt-3 flex items-start gap-1.5 text-[10px] text-muted-foreground">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    O radar é um retrato dos registros atuais; não substitui análise técnica nem
                    cria obrigações automaticamente.
                  </p>
                </Card>
              </div>
            </>
          ) : null}
        </div>
      )}

      <Dialog open={dialogo} onOpenChange={setDialogo}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editando ? "Editar ação" : "Nova ação"}</DialogTitle>
            <DialogDescription>
              Plano de ação 5W2H. Preencha o que já está definido — os campos ficam em branco até
              serem registrados por você.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <label className="block text-[11px] text-muted-foreground">
              Título *
              <Input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="Ex.: Reduzir reincidência do item 1.11"
                className="mt-0.5 h-9 text-xs"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-[11px] text-muted-foreground">
                Ciclo
                <select
                  value={form.cycle_id}
                  onChange={(event) => setForm({ ...form, cycle_id: event.target.value })}
                  className={`mt-0.5 ${inputClass}`}
                >
                  <option value="">Sem ciclo</option>
                  {ciclos.map((ciclo) => (
                    <option key={ciclo.id} value={ciclo.id}>
                      {ciclo.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] text-muted-foreground">
                Responsável (quem)
                <Input
                  value={form.who}
                  onChange={(event) => setForm({ ...form, who: event.target.value })}
                  placeholder="Nome ou equipe"
                  className="mt-0.5 h-9 text-xs"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-[11px] text-muted-foreground">
                Item (código)
                <Input
                  value={form.item_code}
                  onChange={(event) => setForm({ ...form, item_code: event.target.value })}
                  placeholder="Ex.: 1.11"
                  className="mt-0.5 h-9 text-xs"
                />
              </label>
              <label className="block text-[11px] text-muted-foreground sm:col-span-2">
                Descrição do item
                <Input
                  value={form.item_description}
                  onChange={(event) =>
                    setForm({ ...form, item_description: event.target.value })
                  }
                  placeholder="Descrição do item não conforme"
                  className="mt-0.5 h-9 text-xs"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-[11px] text-muted-foreground">
                Problema
                <Textarea
                  value={form.problem}
                  onChange={(event) => setForm({ ...form, problem: event.target.value })}
                  className={`mt-0.5 ${areaClass}`}
                />
              </label>
              <label className="block text-[11px] text-muted-foreground">
                Causa raiz
                <Textarea
                  value={form.root_cause}
                  onChange={(event) => setForm({ ...form, root_cause: event.target.value })}
                  className={`mt-0.5 ${areaClass}`}
                />
              </label>
            </div>

            <div className="rounded-lg border border-border/50 bg-background/30 p-3">
              <p className="text-[11px] font-semibold text-foreground">5W2H</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block text-[11px] text-muted-foreground">
                  O quê (what)
                  <Textarea
                    value={form.what}
                    onChange={(event) => setForm({ ...form, what: event.target.value })}
                    className={`mt-0.5 ${areaClass}`}
                  />
                </label>
                <label className="block text-[11px] text-muted-foreground">
                  Por quê (why)
                  <Textarea
                    value={form.why}
                    onChange={(event) => setForm({ ...form, why: event.target.value })}
                    className={`mt-0.5 ${areaClass}`}
                  />
                </label>
                <label className="block text-[11px] text-muted-foreground">
                  Onde (where)
                  <Input
                    value={form.place}
                    onChange={(event) => setForm({ ...form, place: event.target.value })}
                    placeholder="Endereço, trecho, local"
                    className="mt-0.5 h-9 text-xs"
                  />
                </label>
                <label className="block text-[11px] text-muted-foreground">
                  Como (how)
                  <Input
                    value={form.how}
                    onChange={(event) => setForm({ ...form, how: event.target.value })}
                    placeholder="Método ou providência"
                    className="mt-0.5 h-9 text-xs"
                  />
                </label>
                <label className="block text-[11px] text-muted-foreground">
                  Quanto custa (how much)
                  <Input
                    value={form.cost}
                    onChange={(event) => setForm({ ...form, cost: event.target.value })}
                    placeholder="Valor estimado ou recurso"
                    className="mt-0.5 h-9 text-xs"
                  />
                </label>
                <label className="block text-[11px] text-muted-foreground">
                  Evidência / observação
                  <Input
                    value={form.evidence}
                    onChange={(event) => setForm({ ...form, evidence: event.target.value })}
                    placeholder="Referência de comprovação"
                    className="mt-0.5 h-9 text-xs"
                  />
                </label>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-[11px] text-muted-foreground">
                Prioridade
                <select
                  value={form.priority}
                  onChange={(event) =>
                    setForm({ ...form, priority: event.target.value as ActionPriority })
                  }
                  className={`mt-0.5 ${inputClass}`}
                >
                  {ACTION_PRIORITY_ORDER.map((valor) => (
                    <option key={valor} value={valor}>
                      {ACTION_PRIORITY[valor]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] text-muted-foreground">
                Situação
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm({ ...form, status: event.target.value as ActionStatus })
                  }
                  className={`mt-0.5 ${inputClass}`}
                >
                  {ACTION_STATUS_ORDER.map((valor) => (
                    <option key={valor} value={valor}>
                      {ACTION_STATUS[valor]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] text-muted-foreground">
                Início
                <Input
                  type="date"
                  value={form.start_date}
                  onChange={(event) => setForm({ ...form, start_date: event.target.value })}
                  className="mt-0.5 h-9 text-xs"
                />
              </label>
            </div>

            <label className="block max-w-xs text-[11px] text-muted-foreground">
              Prazo
              <Input
                type="date"
                value={form.due_date}
                onChange={(event) => setForm({ ...form, due_date: event.target.value })}
                className="mt-0.5 h-9 text-xs"
              />
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogo(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button type="button" variant="glow" onClick={() => void salvar()} disabled={salvando}>
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {editando ? "Salvar alterações" : "Criar ação"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
