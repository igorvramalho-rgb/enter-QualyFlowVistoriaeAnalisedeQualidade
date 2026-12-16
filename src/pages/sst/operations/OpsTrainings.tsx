import { useCallback, useEffect, useState } from "react";
import { Award, Loader2, Pencil, Plus, Printer } from "lucide-react";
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
import type { SstCompany, SstUnit } from "@/lib/sst";
import type { SstTechnicalContext } from "@/lib/sst-registry";
import { printDocumentHtml } from "@/lib/sst-docs";
import {
  PARTICIPANT_RESULT_LABELS,
  TRAINING_STATUS_LABELS,
  addTrainingParticipant,
  createTraining,
  fetchCompanyTrainingParticipants,
  fetchTrainingParticipants,
  fetchTrainings,
  updateTraining,
  updateTrainingParticipant,
  type SstTraining,
  type SstTrainingParticipant,
} from "@/lib/sst-operations";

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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function recertificationBadge(validUntil: string | null): string | null {
  if (!validUntil) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const valid = new Date(`${validUntil}T12:00:00`);
  const days = Math.round((valid.getTime() - today.getTime()) / 86400000);
  if (days < 0) return "Reciclagem vencida";
  if (days <= 90) return "Reciclagem próxima";
  return null;
}

interface TrainingForm {
  id: string | null;
  title: string;
  instructor: string;
  date: string;
  workload: string;
  validUntil: string;
  status: string;
  unitId: string;
  notes: string;
}

const EMPTY_TRAINING: TrainingForm = {
  id: null,
  title: "",
  instructor: "",
  date: new Date().toISOString().slice(0, 10),
  workload: "",
  validUntil: "",
  status: "planejado",
  unitId: "",
  notes: "",
};

export function OpsTrainings({
  company,
  companyId,
  units,
  technicalContext,
  canManage,
  refreshKey,
}: {
  company: SstCompany | null;
  companyId: string;
  units: SstUnit[];
  technicalContext: SstTechnicalContext;
  canManage: boolean;
  refreshKey: number;
}) {
  const [trainings, setTrainings] = useState<SstTraining[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [participants, setParticipants] = useState<SstTrainingParticipant[]>([]);
  const [allParticipants, setAllParticipants] = useState<SstTrainingParticipant[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TrainingForm>(EMPTY_TRAINING);
  const [saving, setSaving] = useState(false);
  const [participantOpen, setParticipantOpen] = useState(false);
  const [participantWorkerId, setParticipantWorkerId] = useState("");
  const [participantValidUntil, setParticipantValidUntil] = useState("");
  const [busyParticipantId, setBusyParticipantId] = useState<string | null>(null);

  const selected = trainings.find((training) => training.id === selectedId) ?? null;
  const recertAlerts = allParticipants
    .filter((participant) => {
      const training = trainings.find((item) => item.id === participant.training_id);
      return training?.status !== "cancelado" && Boolean(recertificationBadge(participant.valid_until));
    })
    .sort((a, b) => (a.valid_until ?? "").localeCompare(b.valid_until ?? ""))
    .slice(0, 12);

  const loadAllParticipants = useCallback(async () => {
    try {
      setAllParticipants(await fetchCompanyTrainingParticipants(companyId));
    } catch (error) {
      toast.error("Não foi possível carregar as reciclagens", {
        description: errorMessage(error),
      });
    }
  }, [companyId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows] = await Promise.all([
        fetchTrainings(companyId),
        loadAllParticipants(),
      ]);
      setTrainings(rows);
      setSelectedId((current) => {
        return current && rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? "");
      });
    } catch (error) {
      toast.error("Não foi possível carregar os treinamentos", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId, loadAllParticipants]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const loadParticipants = useCallback(async (trainingId: string) => {
    try {
      setParticipants(await fetchTrainingParticipants(trainingId));
    } catch (error) {
      toast.error("Não foi possível carregar os participantes", { description: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    if (selectedId) void loadParticipants(selectedId);
    else setParticipants([]);
  }, [selectedId, loadParticipants, refreshKey]);

  const openTraining = (training?: SstTraining) => {
    setForm(
      training
        ? {
            id: training.id,
            title: training.title,
            instructor: training.instructor_name ?? "",
            date: training.training_date,
            workload: training.workload_hours ? String(training.workload_hours) : "",
            validUntil: training.valid_until ?? "",
            status: training.status,
            unitId: training.unit_id ?? "",
            notes: training.notes ?? "",
          }
        : { ...EMPTY_TRAINING },
    );
    setDialogOpen(true);
  };

  const saveTraining = async () => {
    if (!form.title.trim()) {
      toast.warning("Informe o título do treinamento.");
      return;
    }
    const workload = form.workload ? Number(form.workload) : null;
    if (workload !== null && (!Number.isFinite(workload) || workload < 0)) {
      toast.warning("Informe uma carga horária válida.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        await updateTraining(form.id, {
          title: form.title,
          instructorName: form.instructor,
          trainingDate: form.date,
          workloadHours: workload,
          validUntil: form.validUntil || null,
          status: form.status,
          unitId: form.unitId || null,
          notes: form.notes,
        });
        toast.success("Treinamento atualizado");
      } else {
        const created = await createTraining({
          companyId,
          title: form.title,
          instructorName: form.instructor,
          trainingDate: form.date,
          workloadHours: workload,
          validUntil: form.validUntil || null,
          status: form.status,
          unitId: form.unitId || null,
          notes: form.notes,
        });
        toast.success("Treinamento criado");
        setSelectedId(created.id);
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error("Falha ao salvar o treinamento", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const addParticipant = async () => {
    if (!selected) return;
    if (!participantWorkerId) {
      toast.warning("Selecione um trabalhador.");
      return;
    }
    setSaving(true);
    try {
      await addTrainingParticipant({
        companyId,
        trainingId: selected.id,
        workerId: participantWorkerId,
        validUntil: participantValidUntil || selected.valid_until || null,
      });
      toast.success("Participante adicionado");
      setParticipantOpen(false);
      await Promise.all([loadParticipants(selected.id), loadAllParticipants()]);
    } catch (error) {
      toast.error("Falha ao adicionar participante", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const updateParticipant = async (
    participant: SstTrainingParticipant,
    patch: { result?: string; certificate?: boolean },
  ) => {
    setBusyParticipantId(participant.id);
    try {
      if (patch.certificate) {
        const code = `SST-TRN-${Date.now().toString(36).toUpperCase()}`;
        const updated = await updateTrainingParticipant(participant.id, {
          result: "concluido",
          certificateCode: code,
          certificateIssuedAt: new Date().toISOString(),
          validUntil: participant.valid_until ?? selected?.valid_until ?? null,
        });
        setParticipants((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        setAllParticipants((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        toast.success("Certificado registrado");
      } else if (patch.result !== undefined) {
        const updated = await updateTrainingParticipant(participant.id, {
          result: patch.result,
        });
        setParticipants((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        setAllParticipants((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
      }
    } catch (error) {
      toast.error("Falha ao atualizar o participante", { description: errorMessage(error) });
    } finally {
      setBusyParticipantId(null);
    }
  };

  const updateParticipantValidity = async (
    participant: SstTrainingParticipant,
    validUntil: string,
  ) => {
    setBusyParticipantId(participant.id);
    try {
      const updated = await updateTrainingParticipant(participant.id, {
        validUntil: validUntil || null,
      });
      setParticipants((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setAllParticipants((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success("Validade atualizada");
    } catch (error) {
      toast.error("Falha ao atualizar a validade", { description: errorMessage(error) });
    } finally {
      setBusyParticipantId(null);
    }
  };

  const printCertificate = (participant: SstTrainingParticipant) => {
    if (!selected || !company) return;
    const worker = technicalContext.workers.find((item) => item.id === participant.worker_id);
    const code = participant.certificate_code ?? "Certificado ainda não emitido";
    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Certificado de participação</title>
<style>
@page { size: A4 landscape; margin: 16mm; }
body { font-family: Arial, Helvetica, sans-serif; color: #111827; padding: 24px; }
.frame { border: 2px solid #0f766e; padding: 36px; min-height: 460px; text-align: center; }
h1 { color: #0f766e; letter-spacing: 2px; margin: 0 0 8px; font-size: 26px; }
h2 { font-size: 22px; margin: 28px 0 8px; }
p { font-size: 14px; line-height: 1.6; }
.meta { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; text-align: left; font-size: 12px; }
.code { margin-top: 24px; font-size: 11px; color: #4b5563; }
</style></head><body>
<div class="frame">
  <h1>CERTIFICADO DE PARTICIPAÇÃO</h1>
  <p>${escapeHtml(company.name)}</p>
  <h2>${escapeHtml(worker?.name ?? "Trabalhador")}</h2>
  <p>Participou do treinamento <strong>${escapeHtml(selected.title)}</strong>, com carga horária de ${selected.workload_hours ?? "—"} hora(s), realizado em ${escapeHtml(dateLabel(selected.training_date))}.</p>
  <p>Instrutor: ${escapeHtml(selected.instructor_name ?? "—")}</p>
  <div class="meta">
    <div><strong>Validade:</strong> ${escapeHtml(dateLabel(participant.valid_until ?? selected.valid_until))}</div>
    <div><strong>Situação:</strong> ${escapeHtml(PARTICIPANT_RESULT_LABELS[participant.result] ?? participant.result)}</div>
  </div>
  <p class="code">Código do certificado: ${escapeHtml(code)}<br>Documento de registro de participação emitido pela empresa.</p>
</div>
</body></html>`;
    printDocumentHtml(html);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">Treinamentos e reciclagens</p>
          <p className="text-xs text-muted-foreground">
            Registro de participantes, certificados e validade por trabalhador.
          </p>
        </div>
        {canManage && (
          <Button type="button" variant="glow" onClick={() => openTraining()}>
            <Plus className="h-4 w-4" />
            Novo treinamento
          </Button>
        )}
      </div>

      {recertAlerts.length > 0 && (
        <Card className="border-amber-400/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">Reciclagens a acompanhar</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Participantes com validade vencida ou nos próximos 90 dias.
              </p>
            </div>
            <Badge variant="destructive">{recertAlerts.length}</Badge>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {recertAlerts.map((participant) => {
              const training = trainings.find((item) => item.id === participant.training_id);
              const worker = technicalContext.workers.find((item) => item.id === participant.worker_id);
              return (
                <button
                  key={participant.id}
                  type="button"
                  className="rounded-lg border border-border/60 px-3 py-2 text-left text-xs transition-colors hover:border-primary/60"
                  onClick={() => setSelectedId(participant.training_id)}
                >
                  <span className="block font-medium text-foreground">{worker?.name ?? "Trabalhador"}</span>
                  <span className="text-muted-foreground">
                    {training?.title ?? "Treinamento"} • {dateLabel(participant.valid_until)}
                  </span>
                  <span className="mt-1 block text-destructive">
                    {recertificationBadge(participant.valid_until)}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-2">
          {loading ? (
            <Card className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
            </Card>
          ) : trainings.length === 0 ? (
            <Card className="p-4 text-sm text-muted-foreground">
              Nenhum treinamento registrado.
            </Card>
          ) : (
            trainings.map((training) => (
              <button
                key={training.id}
                type="button"
                className={`w-full rounded-xl border p-3 text-left transition-colors ${
                  training.id === selectedId
                    ? "border-primary bg-primary/5"
                    : "border-border/60 bg-glass/20 hover:border-primary/50"
                }`}
                onClick={() => setSelectedId(training.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{training.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {dateLabel(training.training_date)}
                      {training.workload_hours ? ` • ${training.workload_hours}h` : ""}
                    </p>
                  </div>
                  <Badge variant={training.status === "realizado" ? "default" : "outline"}>
                    {TRAINING_STATUS_LABELS[training.status] ?? training.status}
                  </Badge>
                </div>
              </button>
            ))
          )}
        </div>

        <Card className="p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">Selecione um treinamento.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-foreground">{selected.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dateLabel(selected.training_date)}
                    {selected.instructor_name ? ` • ${selected.instructor_name}` : ""}
                    {selected.valid_until ? ` • validade ${dateLabel(selected.valid_until)}` : ""}
                  </p>
                </div>
                {canManage && (
                  <Button type="button" size="sm" variant="glass" onClick={() => openTraining(selected)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{participants.length} participante(s).</p>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="glow"
                    onClick={() => {
                      setParticipantWorkerId("");
                      setParticipantValidUntil(selected.valid_until ?? "");
                      setParticipantOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Participante
                  </Button>
                )}
              </div>
              {participants.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum participante vinculado.</p>
              ) : (
                <div className="space-y-2">
                  {participants.map((participant) => {
                    const worker = technicalContext.workers.find((item) => item.id === participant.worker_id);
                    const recert = recertificationBadge(participant.valid_until);
                    return (
                      <div key={participant.id} className="rounded-lg border border-border/60 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-foreground">
                              {worker?.name ?? "Trabalhador"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {PARTICIPANT_RESULT_LABELS[participant.result] ?? participant.result}
                              {participant.valid_until ? ` • validade ${dateLabel(participant.valid_until)}` : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {recert && <Badge variant="destructive">{recert}</Badge>}
                            {canManage && (
                              <>
                                <select
                                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                                  value={participant.result}
                                  disabled={busyParticipantId === participant.id}
                                  onChange={(event) =>
                                    void updateParticipant(participant, { result: event.target.value })
                                  }
                                >
                                  <option value="pendente">Pendente</option>
                                  <option value="concluido">Concluído</option>
                                  <option value="ausente">Ausente</option>
                                </select>
                                <Input
                                  type="date"
                                  className="h-8 w-36 text-xs"
                                  value={participant.valid_until ?? ""}
                                  disabled={busyParticipantId === participant.id}
                                  aria-label="Validade do participante"
                                  onChange={(event) =>
                                    void updateParticipantValidity(participant, event.target.value)
                                  }
                                />
                              </>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {canManage && !participant.certificate_code && (
                            <Button
                              type="button"
                              size="sm"
                              variant="glass"
                              onClick={() => void updateParticipant(participant, { certificate: true })}
                              disabled={busyParticipantId === participant.id}
                            >
                              <Award className="h-3.5 w-3.5" />
                              Gerar certificado
                            </Button>
                          )}
                          {participant.certificate_code && (
                            <>
                              <Badge variant="secondary">{participant.certificate_code}</Badge>
                              <Button type="button" size="sm" variant="glass" onClick={() => printCertificate(participant)}>
                                <Printer className="h-3.5 w-3.5" />
                                Imprimir certificado
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar treinamento" : "Novo treinamento"}</DialogTitle>
            <DialogDescription>
              Registro operacional; a validade e a reciclagem são definidas pela empresa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="training-title">Título</Label>
              <Input id="training-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="training-date">Data</Label>
                <Input id="training-date" type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="training-workload">Carga horária</Label>
                <Input id="training-workload" type="number" min="0" step="0.5" value={form.workload} onChange={(event) => setForm({ ...form, workload: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="training-instructor">Instrutor</Label>
                <Input id="training-instructor" value={form.instructor} onChange={(event) => setForm({ ...form, instructor: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="training-valid">Validade</Label>
                <Input id="training-valid" type="date" value={form.validUntil} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="training-unit">Unidade</Label>
                <select id="training-unit" className={SELECT_CLASS} value={form.unitId} onChange={(event) => setForm({ ...form, unitId: event.target.value })}>
                  <option value="">Empresa</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="training-status">Situação</Label>
                <select id="training-status" className={SELECT_CLASS} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                  <option value="planejado">Planejado</option>
                  <option value="realizado">Realizado</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="training-notes">Observações</Label>
              <textarea id="training-notes" className={TEXTAREA_CLASS} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void saveTraining()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={participantOpen} onOpenChange={setParticipantOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar participante</DialogTitle>
            <DialogDescription>O trabalhador precisa estar cadastrado na empresa.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="participant-worker">Trabalhador</Label>
              <select id="participant-worker" className={SELECT_CLASS} value={participantWorkerId} onChange={(event) => setParticipantWorkerId(event.target.value)}>
                <option value="">Selecione...</option>
                {technicalContext.workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="participant-valid">Validade individual</Label>
              <Input id="participant-valid" type="date" value={participantValidUntil} onChange={(event) => setParticipantValidUntil(event.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="glass" onClick={() => setParticipantOpen(false)}>Cancelar</Button>
            <Button type="button" variant="glow" onClick={() => void addParticipant()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
