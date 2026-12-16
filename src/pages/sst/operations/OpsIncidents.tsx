import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Pencil, Plus } from "lucide-react";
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
import type { SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import {
  INCIDENT_STATUS_LABELS,
  INCIDENT_TYPE_LABELS,
  createIncident,
  fetchIncidents,
  updateIncident,
  type SstIncident,
} from "@/lib/sst-operations";
import { QuickActionDialog } from "@/pages/sst/operations/QuickActionDialog";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm";
const TEXTAREA_CLASS =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function localDateTime(value: string | null): string {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

interface IncidentForm {
  id: string | null;
  type: string;
  occurredAt: string;
  workerId: string;
  unitId: string;
  location: string;
  description: string;
  severity: string;
  immediateActions: string;
  status: string;
  investigationMethod: string;
  findings: string;
  rootCauses: string;
  contributingFactors: string;
  investigatedBy: string;
}

const EMPTY_INCIDENT: IncidentForm = {
  id: null,
  type: "incidente",
  occurredAt: localDateTime(new Date().toISOString()),
  workerId: "",
  unitId: "",
  location: "",
  description: "",
  severity: "media",
  immediateActions: "",
  status: "aberto",
  investigationMethod: "",
  findings: "",
  rootCauses: "",
  contributingFactors: "",
  investigatedBy: "",
};

export function OpsIncidents({
  companyId,
  units,
  technicalContext,
  canOperate,
  canManage,
  refreshKey,
}: {
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canOperate: boolean;
  canManage: boolean;
  refreshKey: number;
}) {
  const [incidents, setIncidents] = useState<SstIncident[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<IncidentForm>(EMPTY_INCIDENT);
  const [saving, setSaving] = useState(false);
  const [actionOrigin, setActionOrigin] = useState<{ id: string; title: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setIncidents(await fetchIncidents(companyId));
    } catch (error) {
      toast.error("Não foi possível carregar acidentes e incidentes", {
        description: errorMessage(error),
      });
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const openForm = (incident?: SstIncident) => {
    setForm(
      incident
        ? {
            id: incident.id,
            type: incident.incident_type,
            occurredAt: localDateTime(incident.occurred_at),
            workerId: incident.worker_id ?? "",
            unitId: incident.unit_id ?? "",
            location: incident.location ?? "",
            description: incident.description,
            severity: incident.severity,
            immediateActions: incident.immediate_actions ?? "",
            status: incident.status,
            investigationMethod: incident.investigation_method ?? "",
            findings: incident.findings ?? "",
            rootCauses: incident.root_causes ?? "",
            contributingFactors: incident.contributing_factors ?? "",
            investigatedBy: incident.investigated_by_name ?? "",
          }
        : { ...EMPTY_INCIDENT },
    );
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.description.trim()) {
      toast.warning("Informe a descrição do evento.");
      return;
    }
    const occurredAt = form.occurredAt ? new Date(form.occurredAt).toISOString() : null;
    if (!occurredAt) {
      toast.warning("Informe a data e hora do evento.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        await updateIncident(form.id, {
          status: form.status,
          immediateActions: form.immediateActions,
          investigationMethod: form.investigationMethod,
          findings: form.findings,
          rootCauses: form.rootCauses,
          contributingFactors: form.contributingFactors,
          investigatedByName: form.investigatedBy,
          closedAt: form.status === "concluido" ? new Date().toISOString() : null,
        });
        toast.success("Registro atualizado");
      } else {
        await createIncident({
          companyId,
          incidentType: form.type,
          occurredAt,
          workerId: form.workerId || null,
          unitId: form.unitId || null,
          location: form.location,
          description: form.description,
          severity: form.severity,
          immediateActions: form.immediateActions,
        });
        toast.success("Acidente/incidente registrado");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o registro", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Acidentes, incidentes e quase acidentes</p>
          <p className="text-xs text-muted-foreground">
            Registro, investigação, causas e ações corretivas integradas ao plano de ação.
          </p>
        </div>
        {canOperate && (
          <Button type="button" variant="glow" onClick={() => openForm()}>
            <Plus className="h-4 w-4" />
            Novo registro
          </Button>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando registros...
        </Card>
      ) : incidents.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Nenhum acidente ou incidente registrado.
        </Card>
      ) : (
        <div className="space-y-3">
          {incidents.map((incident) => {
            const worker = technicalContext.workers.find((item) => item.id === incident.worker_id);
            const unit = units.find((item) => item.id === incident.unit_id);
            return (
              <Card key={incident.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <p className="text-sm font-semibold text-foreground">
                        {INCIDENT_TYPE_LABELS[incident.incident_type] ?? incident.incident_type}
                      </p>
                      <Badge variant={incident.status === "concluido" ? "default" : "outline"}>
                        {INCIDENT_STATUS_LABELS[incident.status] ?? incident.status}
                      </Badge>
                      <Badge variant={incident.severity === "critica" ? "destructive" : "secondary"}>
                        {incident.severity}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {new Date(incident.occurred_at).toLocaleString("pt-BR")}
                      {unit ? ` • ${unit.name}` : ""}
                      {worker ? ` • ${worker.name}` : ""}
                      {incident.location ? ` • ${incident.location}` : ""}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">{incident.description}</p>
                    {incident.root_causes && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Causas: {incident.root_causes}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canOperate && (
                      <Button type="button" size="sm" variant="glass" onClick={() => openForm(incident)}>
                        <Pencil className="h-3.5 w-3.5" />
                        {incident.status === "aberto" ? "Investigar" : "Editar"}
                      </Button>
                    )}
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="glass"
                        onClick={() => setActionOrigin({ id: incident.id, title: incident.description.slice(0, 80) })}
                      >
                        Criar ação
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Investigar / editar registro" : "Novo acidente ou incidente"}</DialogTitle>
            <DialogDescription>
              Registro operacional da empresa. Não há conclusão automática de causas ou responsabilidades.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="incident-type">Tipo</Label>
                <select id="incident-type" className={SELECT_CLASS} value={form.type} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                  <option value="acidente">Acidente</option>
                  <option value="incidente">Incidente</option>
                  <option value="quase_acidente">Quase acidente</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-date">Data e hora</Label>
                <Input id="incident-date" type="datetime-local" value={form.occurredAt} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, occurredAt: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-unit">Unidade</Label>
                <select id="incident-unit" className={SELECT_CLASS} value={form.unitId} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-worker">Trabalhador</Label>
                <select id="incident-worker" className={SELECT_CLASS} value={form.workerId} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, workerId: event.target.value })}>
                  <option value="">Não informado</option>
                  {technicalContext.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-location">Local</Label>
                <Input id="incident-location" value={form.location} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, location: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-severity">Severidade</Label>
                <select id="incident-severity" className={SELECT_CLASS} value={form.severity} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, severity: event.target.value })}>
                  <option value="baixa">Baixa</option>
                  <option value="media">Média</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Crítica</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="incident-description">Descrição</Label>
              <textarea id="incident-description" className={TEXTAREA_CLASS} value={form.description} disabled={Boolean(form.id)} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="incident-immediate">Ações imediatas</Label>
              <textarea id="incident-immediate" className={TEXTAREA_CLASS} value={form.immediateActions} onChange={(event) => setForm({ ...form, immediateActions: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="incident-status">Situação</Label>
                <select id="incident-status" className={SELECT_CLASS} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                  <option value="aberto">Aberto</option>
                  <option value="em_investigacao">Em investigação</option>
                  <option value="concluido">Concluído</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-investigator">Investigador</Label>
                <Input id="incident-investigator" value={form.investigatedBy} onChange={(event) => setForm({ ...form, investigatedBy: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="incident-method">Método de investigação</Label>
              <Input id="incident-method" value={form.investigationMethod} onChange={(event) => setForm({ ...form, investigationMethod: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="incident-findings">Achados</Label>
                <textarea id="incident-findings" className={TEXTAREA_CLASS} value={form.findings} onChange={(event) => setForm({ ...form, findings: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-causes">Causas raiz</Label>
                <textarea id="incident-causes" className={TEXTAREA_CLASS} value={form.rootCauses} onChange={(event) => setForm({ ...form, rootCauses: event.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="incident-factors">Fatores contribuintes</Label>
              <textarea id="incident-factors" className={TEXTAREA_CLASS} value={form.contributingFactors} onChange={(event) => setForm({ ...form, contributingFactors: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickActionDialog
        open={actionOrigin !== null}
        onOpenChange={(open) => { if (!open) setActionOrigin(null); }}
        companyId={companyId}
        defaults={actionOrigin ? { originType: "incident", originId: actionOrigin.id, title: `Ação corretiva: ${actionOrigin.title}` } : null}
        onSaved={() => void load()}
      />
    </div>
  );
}
