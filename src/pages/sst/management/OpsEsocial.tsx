import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileJson, Loader2, Plus, Search, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/hooks/auth-context";
import { downloadCsv } from "@/lib/csv";
import type { SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import {
  ESOCIAL_EVENT_LABELS,
  ESOCIAL_SCOPE_NOTE,
  ESOCIAL_SOURCE_LABELS,
  ESOCIAL_STATUS_LABELS,
  createEsocialEvent,
  fetchEsocialEvents,
  updateEsocialEvent,
  type SstEsocialEvent,
} from "@/lib/sst-esocial";
import {
  fetchIncidents,
  fetchRisks,
  fetchTrainings,
  type SstIncident,
  type SstRisk,
  type SstTraining,
} from "@/lib/sst-operations";
import { fetchTechnicalReports, type SstTechnicalReport } from "@/lib/sst-reports";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function dateLabel(value: string | null): string {
  return value ? new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR") : "—";
}

const SOURCE_OPTIONS: Record<string, string[]> = {
  "S-2210": ["incident", "manual"],
  "S-2220": ["manual"],
  "S-2240": ["risk", "technical_report", "manual"],
};

export function OpsEsocial({
  companyId,
  units,
  technicalContext,
  canManage,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  refreshKey: number;
}) {
  const { profile } = useAuth();
  const [events, setEvents] = useState<SstEsocialEvent[]>([]);
  const [incidents, setIncidents] = useState<SstIncident[]>([]);
  const [risks, setRisks] = useState<SstRisk[]>([]);
  const [trainings, setTrainings] = useState<SstTraining[]>([]);
  const [reports, setReports] = useState<SstTechnicalReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [eventType, setEventType] = useState("S-2210");
  const [sourceType, setSourceType] = useState("incident");
  const [sourceId, setSourceId] = useState("");
  const [workerId, setWorkerId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [referenceDate, setReferenceDate] = useState(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState("");
  const [notes, setNotes] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eventRows, incidentRows, riskRows, trainingRows, reportRows] = await Promise.all([
        fetchEsocialEvents(companyId),
        fetchIncidents(companyId),
        fetchRisks(companyId),
        fetchTrainings(companyId),
        fetchTechnicalReports(companyId),
      ]);
      setEvents(eventRows);
      setIncidents(incidentRows);
      setRisks(riskRows);
      setTrainings(trainingRows);
      setReports(reportRows);
    } catch (error) {
      toast.error("Não foi possível carregar a organização eSocial", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter((event) => {
      if (eventFilter && event.event_type !== eventFilter) return false;
      if (statusFilter && event.status !== statusFilter) return false;
      if (!needle) return true;
      return `${event.event_type} ${event.summary ?? ""} ${event.notes ?? ""}`.toLowerCase().includes(needle);
    });
  }, [events, eventFilter, statusFilter, search]);

  const workerName = (id: string | null) =>
    technicalContext.workers.find((worker) => worker.id === id)?.name ?? "—";

  const sourceOptions = (type: string) => {
    if (type === "incident") {
      return incidents.map((row) => ({
        id: row.id,
        label: `${new Date(row.occurred_at).toLocaleDateString("pt-BR")} — ${row.description.slice(0, 90)}`,
      }));
    }
    if (type === "risk") return risks.map((row) => ({ id: row.id, label: `${row.hazard} — ${row.status}` }));
    if (type === "training") return trainings.map((row) => ({ id: row.id, label: row.title }));
    if (type === "technical_report") return reports.map((row) => ({ id: row.id, label: row.title }));
    return [];
  };

  const resetDialog = () => {
    setEventType("S-2210");
    setSourceType("incident");
    setSourceId("");
    setWorkerId("");
    setUnitId("");
    setReferenceDate(new Date().toISOString().slice(0, 10));
    setSummary("");
    setNotes("");
  };

  const chooseSource = (type: string, id: string) => {
    setSourceId(id);
    if (type === "incident") {
      const incident = incidents.find((row) => row.id === id);
      if (incident) {
        setWorkerId(incident.worker_id ?? "");
        setUnitId(incident.unit_id ?? "");
        setReferenceDate(incident.occurred_at.slice(0, 10));
        setSummary(`Acidente/incidente: ${incident.description}`);
      }
    }
    if (type === "risk") {
      const risk = risks.find((row) => row.id === id);
      if (risk) {
        setUnitId(risk.unit_id ?? "");
        setReferenceDate(risk.review_date ?? new Date().toISOString().slice(0, 10));
        setSummary(`Risco ocupacional: ${risk.hazard}`);
      }
    }
    if (type === "technical_report") {
      const report = reports.find((row) => row.id === id);
      if (report) {
        setUnitId(report.unit_id ?? "");
        setReferenceDate(report.issued_at ?? new Date().toISOString().slice(0, 10));
        setSummary(`Laudo/avaliação: ${report.title}`);
      }
    }
  };

  const changeEventType = (value: string) => {
    setEventType(value);
    const allowed = SOURCE_OPTIONS[value] ?? ["manual"];
    setSourceType(allowed[0] ?? "manual");
    setSourceId("");
  };

  const save = async () => {
    if (sourceType !== "manual" && !sourceId) {
      toast.warning("Selecione o registro de origem ou use registro manual.");
      return;
    }
    if (!summary.trim()) {
      toast.warning("Informe um resumo para conferência.");
      return;
    }
    setSaving(true);
    try {
      await createEsocialEvent({
        companyId,
        unitId: unitId || null,
        eventType,
        sourceType,
        sourceId: sourceId || null,
        workerId: workerId || null,
        referenceDate,
        summary,
        notes,
        preparedPayload: {
          finalidade: "conferencia_interna",
          versao: "preparatoria-sem-transmissao",
          origem: sourceType,
          origem_id: sourceId || null,
          observacao: "Pacote de organização de dados. Não é XML oficial nem transmissão ao eSocial.",
        },
      });
      toast.success("Evento preparado para organização interna");
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao preparar o evento", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (event: SstEsocialEvent, status: string) => {
    setBusyId(event.id);
    try {
      await updateEsocialEvent(event.id, {
        status,
        reviewerId: profile?.userId,
      });
      toast.success("Situação atualizada");
      await load();
    } catch (error) {
      toast.error("Falha ao atualizar o evento", { description: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  const exportConference = () => {
    downloadCsv(
      `esocial-sst-conferencia-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Evento",
        "Situação",
        "Origem",
        "Data de referência",
        "Trabalhador",
        "Unidade",
        "Resumo",
        "Observações",
        "Escopo",
      ],
      events.map((event) => [
        event.event_type,
        ESOCIAL_STATUS_LABELS[event.status] ?? event.status,
        ESOCIAL_SOURCE_LABELS[event.source_type] ?? event.source_type,
        event.reference_date,
        workerName(event.worker_id),
        units.find((unit) => unit.id === event.unit_id)?.name ?? "Empresa",
        event.summary ?? "",
        event.notes ?? "",
        "Conferência interna; sem transmissão oficial",
      ]),
    );
    toast.success("Arquivo de conferência exportado", {
      description: "Não é XML oficial do eSocial.",
    });
  };

  const counts = useMemo(
    () => ({
      pending: events.filter((event) => event.status === "pendente").length,
      ready: events.filter((event) => event.status === "pronto").length,
    }),
    [events],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Organização preparatória eSocial SST</p>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground">{ESOCIAL_SCOPE_NOTE}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="glass" onClick={exportConference} disabled={events.length === 0}>
            <Download className="h-4 w-4" /> Exportar conferência
          </Button>
          {canManage && (
            <Button
              type="button"
              variant="glow"
              onClick={() => {
                resetDialog();
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Preparar evento
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Pendentes</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{counts.pending}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Prontos para conferência</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{counts.ready}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Eventos organizados</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{events.length}</p>
        </Card>
      </div>

      <Card className="border-amber-400/30 p-3 text-xs text-muted-foreground">
        <span className="inline-flex items-start gap-1.5">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          S-2220 depende de dados do serviço de saúde ocupacional e não é preenchido automaticamente aqui. Use o registro manual para organizar a conferência, sem prontuário ou conclusão médica.
        </span>
      </Card>

      <Card className="p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="relative text-[10px] uppercase tracking-wide text-muted-foreground">
            Pesquisar
            <Search className="pointer-events-none absolute left-2.5 top-7 h-3.5 w-3.5 text-muted-foreground" />
            <Input className="mt-0.5 h-9 pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Resumo ou observação" />
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Evento
            <select className={`${SELECT_CLASS} mt-0.5`} value={eventFilter} onChange={(event) => setEventFilter(event.target.value)}>
              <option value="">Todos</option>
              {Object.entries(ESOCIAL_EVENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Situação
            <select className={`${SELECT_CLASS} mt-0.5`} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">Todas</option>
              {Object.entries(ESOCIAL_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
      </Card>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando eventos...
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhum evento preparado. Organize um evento a partir de acidente, risco ou laudo quando aplicável.
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((event) => (
            <Card key={event.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{event.event_type}</Badge>
                    <Badge variant={event.status === "pronto" ? "default" : "outline"}>
                      {ESOCIAL_STATUS_LABELS[event.status] ?? event.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {ESOCIAL_SOURCE_LABELS[event.source_type] ?? event.source_type}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-foreground">{event.summary || "Sem resumo"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ref. {dateLabel(event.reference_date)}
                    {event.worker_id ? ` • ${workerName(event.worker_id)}` : ""}
                    {event.unit_id ? ` • ${units.find((unit) => unit.id === event.unit_id)?.name ?? ""}` : ""}
                  </p>
                  {event.notes && <p className="mt-1 text-xs text-muted-foreground">{event.notes}</p>}
                </div>
                {canManage && (
                  <select
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    value={event.status}
                    disabled={busyId === event.id}
                    onChange={(eventTarget) => void changeStatus(event, eventTarget.target.value)}
                  >
                    <option value="pendente">Pendente</option>
                    <option value="em_revisao">Em revisão</option>
                    <option value="pronto">Pronto para conferência</option>
                    <option value="exportado">Exportado para conferência</option>
                    <option value="dispensado">Dispensado</option>
                  </select>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preparar evento para conferência</DialogTitle>
            <DialogDescription>
              Os dados ficam organizados internamente. Não há envio ao eSocial nem geração de XML oficial.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Evento</Label>
              <select className={SELECT_CLASS} value={eventType} onChange={(event) => changeEventType(event.target.value)}>
                {Object.entries(ESOCIAL_EVENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Origem</Label>
                <select className={SELECT_CLASS} value={sourceType} onChange={(event) => { setSourceType(event.target.value); setSourceId(""); }}>
                  {(SOURCE_OPTIONS[eventType] ?? ["manual"]).map((key) => <option key={key} value={key}>{ESOCIAL_SOURCE_LABELS[key] ?? key}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Data de referência</Label>
                <Input type="date" value={referenceDate} onChange={(event) => setReferenceDate(event.target.value)} />
              </div>
            </div>
            {sourceType !== "manual" ? (
              <div className="space-y-1.5">
                <Label>Registro de origem</Label>
                <select className={SELECT_CLASS} value={sourceId} onChange={(event) => chooseSource(sourceType, event.target.value)}>
                  <option value="">Selecione...</option>
                  {sourceOptions(sourceType).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </div>
            ) : (
              <div className="rounded-md border border-border/60 p-2 text-xs text-muted-foreground">
                Registro manual: organize os dados que já existem na empresa. S-2220 exige dados do serviço de saúde ocupacional e não é suprido pelo sistema.
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Trabalhador</Label>
                <select className={SELECT_CLASS} value={workerId} onChange={(event) => setWorkerId(event.target.value)}>
                  <option value="">Não informado</option>
                  {technicalContext.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Unidade</Label>
                <select className={SELECT_CLASS} value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Resumo para conferência</Label>
              <textarea className={TEXTAREA_CLASS} value={summary} onChange={(event) => setSummary(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Observações internas</Label>
              <textarea className={TEXTAREA_CLASS} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Preparar evento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
